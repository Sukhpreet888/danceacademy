import { z } from "zod";
import { asPlatform, type Tx } from "../db";
import { audit } from "../audit";
import { badRequest, notFound } from "../errors";
import type { Actor } from "../context";
import { GRADES, BOARDS, DEFAULT_SUBJECTS, MAX_BATCH_SIZE, SLOT_HOURS, istSlot, slotKey, slotName, type Slot } from "@/lib/tutoring";
import { assertSuper, requireTeacher } from "./service";

// ───────────────────────── Subject list (Super Admin can edit) ─────────────────────────
const SUBJECTS_KEY = "subjects";

export async function subjectList(): Promise<string[]> {
  const s = await asPlatform((tx) => tx.platformSetting.findUnique({ where: { key: SUBJECTS_KEY } }));
  const v = s?.value;
  return Array.isArray(v) && v.length && v.every((x) => typeof x === "string") ? (v as string[]) : [...DEFAULT_SUBJECTS];
}

/** "Maths, Science\nHindi" → ["Maths", "Science", "Hindi"] (trimmed, de-duplicated ignoring case). */
export function parseSubjectList(text: string) {
  const out: string[] = [];
  for (const raw of text.split(/[\n,]/)) {
    const s = raw.trim().replace(/\s+/g, " ");
    if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  return out;
}

export async function setSubjectList(actor: Actor, raw: unknown) {
  assertSuper(actor);
  const { subjects } = z.object({ subjects: z.string().max(4000) }).parse(raw);
  const list = parseSubjectList(subjects);
  if (!list.length) throw badRequest("Add at least one subject.", { subjects: "Required" });
  if (list.length > 60) throw badRequest("Keep the list to 60 subjects or fewer.", { subjects: "Too many" });
  if (list.some((s) => s.length > 40)) throw badRequest("Keep each subject under 40 characters.", { subjects: "Too long" });
  await asPlatform(async (tx) => {
    await tx.platformSetting.upsert({ where: { key: SUBJECTS_KEY }, update: { value: list }, create: { key: SUBJECTS_KEY, value: list } });
    await audit(tx, actor, { action: "platform.subjects", entityType: "platform_setting", entityId: null, summary: `Subject list updated (${list.length} subjects)`, after: { subjects: list } });
  });
  return list;
}

// ───────────────────────── Teacher teaching details ─────────────────────────
const strList = z.union([z.array(z.string()), z.string()]).optional()
  .transform((v) => (Array.isArray(v) ? v : (v ?? "").split(",")).map((s) => s.trim()).filter(Boolean));

export const teachingSchema = z.object({
  subjects: strList,
  boards: strList,
  grades: z.union([z.array(z.union([z.string(), z.number()])), z.string()]).optional()
    .transform((v) => (Array.isArray(v) ? v.map(String) : (v ?? "").split(",")).map((x) => x.trim()).filter(Boolean)),
  batchSize: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : Number(v)), z.number().nullable())
    .refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= MAX_BATCH_SIZE), `Enter a number from 1 to ${MAX_BATCH_SIZE}`),
});

/** Teacher saves the subjects and boards they teach and their batch size. Subjects come from the platform list
 *  (subjects already on the profile from before the list existed are kept if still ticked). */
export async function updateTeaching(actor: Actor, raw: unknown) {
  const t = await requireTeacher(actor);
  const parsed = teachingSchema.safeParse(raw);
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? "Check the form", { batchSize: parsed.error.issues[0]?.message ?? "Invalid" });
  const i = parsed.data;
  const allowed = new Set([...(await subjectList()), ...t.subjects]);
  const subjects = [...new Set(i.subjects)].filter((s) => allowed.has(s));
  if (subjects.length !== new Set(i.subjects).size) throw badRequest("Choose subjects from the list.", { subjects: "Choose from the list" });
  if (subjects.length > 10) throw badRequest("Choose up to 10 subjects.", { subjects: "Up to 10" });
  const boards = [...new Set(i.boards)];
  if (boards.some((b) => !(BOARDS as readonly string[]).includes(b))) throw badRequest("Choose boards from the list.", { boards: "Choose from the list" });
  const grades = [...new Set(i.grades.map(Number))].sort((a, b) => a - b);
  if (grades.some((g) => !(GRADES as readonly number[]).includes(g))) throw badRequest("Choose classes from 1 to 12.", { grades: "Choose from the list" });
  return asPlatform(async (tx) => {
    const updated = await tx.teacherProfile.update({ where: { id: t.id }, data: { subjects, boards, grades, batchSize: i.batchSize } });
    await audit(tx, actor, { action: "teacher.teaching", entityType: "teacher", entityId: t.id, summary: `${t.displayName} updated subjects, classes, boards and batch size`, after: { subjects, boards, grades, batchSize: i.batchSize } });
    return updated;
  });
}

// ───────────────────────── Teacher's video link ─────────────────────────
export const meetingLinkSchema = z.object({
  meetingUrl: z.string().trim().max(500).optional().or(z.literal(""))
    .refine((v) => !v || /^https:\/\/[^\s]+$/i.test(v), "Paste your full Zoom link, starting with https://"),
});

/** Teacher saves the one video link (e.g. Zoom) used for all their demos and classes. Empty = the built-in video room. */
export async function updateMeetingLink(actor: Actor, raw: unknown) {
  const t = await requireTeacher(actor);
  const parsed = meetingLinkSchema.safeParse(raw);
  if (!parsed.success) { const m = parsed.error.issues[0]?.message ?? "Check the link"; throw badRequest(m, { meetingUrl: m }); }
  const meetingUrl = parsed.data.meetingUrl || null;
  return asPlatform(async (tx) => {
    const updated = await tx.teacherProfile.update({ where: { id: t.id }, data: { meetingUrl } });
    await audit(tx, actor, { action: "teacher.meeting_link", entityType: "teacher", entityId: t.id, summary: meetingUrl ? `${t.displayName} set their class video link` : `${t.displayName} removed their class video link` });
    return updated;
  });
}

// ───────────────────────── Weekly availability ─────────────────────────
const slotSchema = z.object({ weekday: z.coerce.number().int().min(0).max(6), startHour: z.coerce.number().int() });

/** Replace the teacher's weekly 1-hour slots. */
export async function setTeacherSlots(actor: Actor, raw: unknown) {
  const t = await requireTeacher(actor);
  const parsed = z.object({ slots: z.array(slotSchema).max(7 * SLOT_HOURS.length) }).safeParse(raw);
  if (!parsed.success) throw badRequest("Those time slots aren't valid.");
  const slots = parsed.data.slots;
  if (slots.some((s) => !SLOT_HOURS.includes(s.startHour))) throw badRequest("Choose slots between 6 am and midnight.");
  const unique = [...new Map(slots.map((s) => [slotKey(s), s])).values()];
  return asPlatform(async (tx) => {
    // Keep each slot's meeting link when the slot stays ticked.
    const links = new Map((await tx.teacherSlot.findMany({ where: { teacherId: t.id, meetingUrl: { not: null } } })).map((s) => [slotKey(s), s.meetingUrl]));
    await tx.teacherSlot.deleteMany({ where: { teacherId: t.id } });
    if (unique.length) await tx.teacherSlot.createMany({ data: unique.map((s) => ({ teacherId: t.id, teacherUserId: t.userId, weekday: s.weekday, startHour: s.startHour, meetingUrl: links.get(slotKey(s)) ?? null })) });
    await audit(tx, actor, { action: "teacher.slots", entityType: "teacher", entityId: t.id, summary: `${t.displayName} set ${unique.length} weekly time slot${unique.length === 1 ? "" : "s"}` });
    return { count: unique.length };
  });
}

/** Set or clear the teacher's own meeting link for one of their time slots. */
export async function setSlotLink(actor: Actor, raw: unknown) {
  const t = await requireTeacher(actor);
  const parsed = slotSchema.extend({ meetingUrl: meetingLinkSchema.shape.meetingUrl }).safeParse(raw);
  if (!parsed.success) { const m = parsed.error.issues[0]?.message ?? "Check the link"; throw badRequest(m, { meetingUrl: m }); }
  const { weekday, startHour } = parsed.data;
  const meetingUrl = parsed.data.meetingUrl || null;
  return asPlatform(async (tx) => {
    const slot = await tx.teacherSlot.findFirst({ where: { teacherId: t.id, weekday, startHour } });
    if (!slot) throw badRequest("Tick this time slot first, then add its link.");
    await tx.teacherSlot.update({ where: { id: slot.id }, data: { meetingUrl } });
    await audit(tx, actor, { action: "teacher.slot_link", entityType: "teacher", entityId: t.id, summary: `${t.displayName} ${meetingUrl ? "set" : "removed"} the meeting link for ${slotName(weekday, startHour)}` });
    return { ok: true };
  });
}

/** The teacher's own link for the slot a demo or class falls in, if they set one. */
export async function slotLinkAt(tx: Tx, teacherId: string, startsAt: Date): Promise<string | null> {
  const { weekday, startHour } = istSlot(startsAt);
  return (await tx.teacherSlot.findFirst({ where: { teacherId, weekday, startHour }, select: { meetingUrl: true } }))?.meetingUrl ?? null;
}

/** The teacher's slots with their links (for the Profile page). */
export async function teacherSlotLinks(teacherId: string) {
  return asPlatform((tx) => tx.teacherSlot.findMany({ where: { teacherId }, orderBy: [{ weekday: "asc" }, { startHour: "asc" }], select: { weekday: true, startHour: true, meetingUrl: true } }));
}

export async function teacherSlots(teacherId: string): Promise<Slot[]> {
  const rows = await asPlatform((tx) => tx.teacherSlot.findMany({ where: { teacherId }, orderBy: [{ weekday: "asc" }, { startHour: "asc" }], select: { weekday: true, startHour: true } }));
  return rows;
}

/** What a teacher still has to fill in before students can match with them. */
export function profileGaps(t: { subjects: string[]; boards: string[]; grades: number[]; batchSize: number | null }, slotCount: number) {
  const gaps: string[] = [];
  if (!t.subjects.length) gaps.push("subjects");
  if (!t.grades.length) gaps.push("classes");
  if (!t.boards.length) gaps.push("boards");
  if (!t.batchSize) gaps.push("batch size");
  if (!slotCount) gaps.push("time slots");
  return gaps;
}

// ───────────────────────── Public teacher page ─────────────────────────
export async function publicTeacher(slug: string) {
  const t = await asPlatform((tx) => tx.teacherProfile.findFirst({
    where: { slug, status: "ACTIVE" },
    include: {
      slots: { orderBy: [{ weekday: "asc" }, { startHour: "asc" }], select: { weekday: true, startHour: true } },
    },
  }));
  if (!t) throw notFound("Teacher");
  return {
    displayName: t.displayName, headline: t.headline, bio: t.bio,
    subjects: t.subjects, boards: t.boards, grades: t.grades, batchSize: t.batchSize, slots: t.slots,
  };
}
