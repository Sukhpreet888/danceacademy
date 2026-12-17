/* Live class sessions: teachers schedule them for a class, students who joined see them in their calendar
 * and join the video room (built-in Jitsi room, or the teacher's own Zoom / Meet link). */
import { z } from "zod";
import { randomBytes } from "node:crypto";
import type { ClassSession, MarketPost } from "@prisma/client";
import { asPlatform, withScope, type Tx } from "../db";
import { AppError, badRequest, notFound } from "../errors";
import { notify } from "../notify/enqueue";
import { audit } from "../audit";
import type { Actor } from "../context";
import { requireTeacher } from "./service";
import { DEMOS, STUDENT_JOIN_EARLY_MIN } from "@/lib/tutoring";

export const SESSION_RULES = {
  /** Students can enter this many minutes before the start… */
  studentEarlyMin: 15,
  /** …the teacher a little earlier, to set up. */
  teacherEarlyMin: 60,
  /** The room stays open this long after the scheduled end. */
  lateMin: 30,
  maxRepeatWeeks: 26,
  timeZone: "Asia/Kolkata",
} as const;

const ROOM_HOST = "https://meet.jit.si";
export const roomUrl = (s: Pick<ClassSession, "roomCode">) => `${ROOM_HOST}/NexoraTutors-${s.roomCode}`;

const urlField = z.string().trim().max(500).optional().or(z.literal(""))
  .refine((v) => !v || /^https:\/\/[^\s]+$/i.test(v), "Paste a full https:// meeting link (Zoom, Google Meet…)");
const startField = z.string().min(1, "Choose a date and time").refine((v) => !Number.isNaN(Date.parse(v)), "Choose a valid date and time");

const durationField = z.coerce.number().int().min(15, "At least 15 minutes").max(480, "At most 8 hours");
const notesField = z.string().trim().max(500).optional().or(z.literal(""));

/** A timetable: the exact start times (worked out in the teacher's browser from date, time and weekdays). */
export const timetableSchema = z.object({
  starts: z.array(startField).min(1, "Pick at least one class date").max(200, "That's more than 200 classes — choose fewer weeks"),
  durationMin: durationField,
  meetingUrl: urlField,
  notes: notesField,
});
export const scheduleSchema = timetableSchema.extend({ postId: z.string().uuid("Choose a class") });
export const sessionEditSchema = z.object({ startsAt: startField, durationMin: durationField, meetingUrl: urlField, notes: notesField });

/** Check a timetable before anything is saved (e.g. before creating the class it belongs to). */
export function checkTimetable(raw: unknown) {
  const i = timetableSchema.parse(raw);
  const starts = [...new Set(i.starts.map((v) => new Date(v).getTime()))].sort((a, b) => a - b).map((t) => new Date(t));
  if (starts[0]!.getTime() < Date.now() - 5 * 60_000) throw badRequest("The first class is in the past — choose a later start date or time.", { startsAt: "In the past" });
  return { ...i, starts };
}

const whenLabel = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: SESSION_RULES.timeZone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(d);

async function joinedStudents(tx: Tx, postId: string) {
  const rows = await tx.postEnrollment.findMany({ where: { postId, status: { not: "REFUNDED" } }, select: { studentUserId: true } });
  if (!rows.length) return [];
  const users = await tx.user.findMany({ where: { id: { in: rows.map((r) => r.studentUserId) } }, select: { id: true, name: true } });
  return users;
}

async function tellStudents(tx: Tx, post: Pick<MarketPost, "id" | "title">, key: string, title: string, message: string, relatedId: string) {
  const students = await joinedStudents(tx, post.id);
  if (!students.length) return 0;
  return notify(tx, {
    templateKey: "message", channels: ["IN_APP"], dedupeKey: `${key}:${Date.now()}`,
    vars: { title, message },
    recipients: students.map((u) => ({ type: "USER" as const, key: u.id, name: u.name, userId: u.id })),
    related: { type: "class_session", id: relatedId },
  });
}

/** Teacher schedules one or more sessions (a weekly timetable is a list of start times). */
export async function scheduleSessions(actor: Actor, raw: unknown) {
  const t = await requireTeacher(actor);
  const postId = scheduleSchema.shape.postId.parse((raw as { postId?: unknown } | null)?.postId);
  const i = checkTimetable(raw);
  const start = i.starts[0]!;
  return asPlatform(async (tx) => {
    const post = await tx.marketPost.findFirst({ where: { id: postId, teacherId: t.id } });
    if (!post) throw notFound("Class");
    if (post.status === "ARCHIVED") throw badRequest("This class is archived.");
    const rows = i.starts.map((startsAt) => ({
      postId: post.id, teacherId: t.id, teacherUserId: t.userId, durationMin: i.durationMin, startsAt,
      roomCode: randomBytes(12).toString("base64url").replace(/[-_]/g, "x"),
      meetingUrl: i.meetingUrl || null, notes: i.notes || null,
    }));
    await tx.classSession.createMany({ data: rows });
    const first = await tx.classSession.findFirstOrThrow({ where: { roomCode: rows[0]!.roomCode } });
    await tellStudents(tx, post, `session-new:${first.id}`, `Live class scheduled: ${post.title}`,
      rows.length > 1 ? `${rows.length} classes, starting ${whenLabel(start)}. They're in your calendar.` : `${whenLabel(start)}. It's in your calendar.`, first.id);
    await audit(tx, actor, { action: "session.schedule", entityType: "class_session", entityId: first.id, summary: `${t.displayName}: ${rows.length} session(s) for "${post.title}" from ${whenLabel(start)}` });
    return { count: rows.length };
  });
}

async function ownSession(tx: Tx, teacherId: string, id: string) {
  const s = await tx.classSession.findFirst({ where: { id, teacherId }, include: { post: true } });
  if (!s) throw notFound("Session");
  return s;
}

export async function updateSession(actor: Actor, id: string, raw: unknown) {
  const t = await requireTeacher(actor);
  const i = sessionEditSchema.parse(raw);
  const start = new Date(i.startsAt);
  return asPlatform(async (tx) => {
    const s = await ownSession(tx, t.id, id);
    if (s.status === "CANCELLED") throw badRequest("This session was cancelled.");
    const moved = s.startsAt.getTime() !== start.getTime();
    if (moved && start.getTime() < Date.now() - 5 * 60_000) throw badRequest("Choose a time in the future", { startsAt: "In the past" });
    await tx.classSession.update({ where: { id }, data: { startsAt: start, durationMin: i.durationMin, meetingUrl: i.meetingUrl || null, notes: i.notes || null } });
    if (moved) await tellStudents(tx, s.post, `session-moved:${id}`, `Class time changed: ${s.post.title}`, `Now ${whenLabel(start)} (was ${whenLabel(s.startsAt)}).`, id);
  });
}

export async function cancelSession(actor: Actor, id: string) {
  const t = await requireTeacher(actor);
  return asPlatform(async (tx) => {
    const s = await ownSession(tx, t.id, id);
    if (s.status === "CANCELLED") return;
    await tx.classSession.update({ where: { id }, data: { status: "CANCELLED" } });
    if (s.startsAt.getTime() + s.durationMin * 60_000 > Date.now())
      await tellStudents(tx, s.post, `session-cancel:${id}`, `Class cancelled: ${s.post.title}`, `The session on ${whenLabel(s.startsAt)} is cancelled.`, id);
  });
}

export interface CalendarSession {
  id: string; postId: string; classTitle: string; teacherName: string;
  startsAt: string; durationMin: number; status: "SCHEDULED" | "CANCELLED";
  notes: string | null; meetingUrl: string | null; external: boolean;
  /** "session" = a class post's session; "demo" and "weekly" = the 1-to-1 tutoring flow (managed on the dashboard). */
  kind: "session" | "demo" | "weekly";
  /** Where Join / Start class goes (it checks the time and sends the viewer to the teacher's Zoom link or the built-in room). */
  joinHref: string;
  /** Minutes before the start that Join opens for this viewer. */
  earlyMin: number;
}

/** Sessions visible to the viewer (RLS-scoped): as teacher, their own; as student, classes they joined. */
export async function calendarFor(actor: Actor, as: "TEACHER" | "STUDENT", from: Date, to: Date): Promise<CalendarSession[]> {
  const userId = actor.userId;
  if (!userId) throw new AppError("Please sign in", "UNAUTHENTICATED");
  const rows = await withScope({ userId }, (tx) => tx.classSession.findMany({
    where: { startsAt: { gte: from, lt: to }, teacherUserId: as === "TEACHER" ? userId : { not: userId } },
    include: { post: { select: { title: true, teacher: { select: { displayName: true, meetingUrl: true } } } } },
    orderBy: { startsAt: "asc" }, take: 1000,
  }));
  const sessions: CalendarSession[] = rows.map((s) => ({
    id: s.id, postId: s.postId, classTitle: s.post.title, teacherName: s.post.teacher.displayName,
    startsAt: s.startsAt.toISOString(), durationMin: s.durationMin, status: s.status, notes: s.notes,
    meetingUrl: as === "TEACHER" ? s.meetingUrl : null, external: !!(s.meetingUrl ?? s.post.teacher.meetingUrl),
    kind: "session", joinHref: `/meet/${s.id}`,
    earlyMin: as === "TEACHER" ? SESSION_RULES.teacherEarlyMin : SESSION_RULES.studentEarlyMin,
  }));
  const all = [...sessions, ...(await tutoringCalendar(userId, as, from, to))];
  return all.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Demo classes and weekly classes in the viewer's calendar (teacher: theirs; student: their own). Always filtered by the viewer's id. */
async function tutoringCalendar(userId: string, as: "TEACHER" | "STUDENT", from: Date, to: Date): Promise<CalendarSession[]> {
  const who = as === "TEACHER" ? { teacherUserId: userId } : { studentUserId: userId };
  const early = as === "TEACHER" ? SESSION_RULES.teacherEarlyMin : STUDENT_JOIN_EARLY_MIN;
  return asPlatform(async (tx) => {
    const demos = await tx.demoBooking.findMany({
      where: { ...who, startsAt: { gte: from, lt: to } },
      include: { teacher: { select: { displayName: true, meetingUrl: true } }, student: { select: { name: true } } },
    });
    const weekly = await tx.tutorClass.findMany({
      where: { ...who, startsAt: { gte: from, lt: to }, classStatus: { not: "MISSED" } },
      include: { link: { select: { student: { select: { name: true } }, teacher: { select: { displayName: true, meetingUrl: true } } } } },
    });
    return [
      ...demos.map((d): CalendarSession => ({
        id: d.id, postId: "", classTitle: as === "TEACHER" ? `${d.subject} demo · ${d.student.name}` : `${d.subject} demo class`,
        teacherName: d.teacher.displayName, startsAt: d.startsAt.toISOString(), durationMin: DEMOS.durationMin,
        status: d.status === "CANCELLED" ? "CANCELLED" : "SCHEDULED",
        notes: `Free demo${d.grade ? ` · Class ${d.grade}` : ""} · ${d.board}`,
        meetingUrl: null, external: !!d.teacher.meetingUrl, kind: "demo", joinHref: `/meet/demo/${d.id}`, earlyMin: early,
      })),
      ...weekly.map((c): CalendarSession => {
        const paid = c.status === "PAID" || c.status === "WAIVED";
        return {
          id: c.id, postId: "", classTitle: as === "TEACHER" ? `${c.subject} class · ${c.link.student.name}` : `${c.subject} class`,
          teacherName: c.link.teacher.displayName, startsAt: c.startsAt.toISOString(), durationMin: DEMOS.durationMin,
          status: c.classStatus === "CANCELLED" ? "CANCELLED" : "SCHEDULED",
          notes: paid ? "Paid" : c.proofSubmittedAt ? (as === "TEACHER" ? "Payment screenshot sent — confirm it on your dashboard" : "Payment screenshot sent") : (as === "TEACHER" ? "Not paid yet" : "Pay ₹100 on your home page before the class to join"),
          meetingUrl: null, external: !!c.link.teacher.meetingUrl, kind: "weekly", joinHref: `/meet/class/${c.id}`, earlyMin: early,
        };
      }),
    ];
  });
}

export function joinWindow(s: Pick<ClassSession, "startsAt" | "durationMin">, role: "TEACHER" | "STUDENT") {
  const opens = new Date(s.startsAt.getTime() - (role === "TEACHER" ? SESSION_RULES.teacherEarlyMin : SESSION_RULES.studentEarlyMin) * 60_000);
  const closes = new Date(s.startsAt.getTime() + (s.durationMin + SESSION_RULES.lateMin) * 60_000);
  return { opens, closes };
}

/** Where the viewer goes when they press Join — or why they can't yet. */
export async function joinSession(actor: Actor & { name?: string }, id: string) {
  if (!actor.userId) throw new AppError("Please sign in", "UNAUTHENTICATED");
  const s = await withScope({ userId: actor.userId }, (tx) => tx.classSession.findFirst({ where: { id }, include: { post: { select: { title: true, teacher: { select: { meetingUrl: true } } } } } }));
  if (!s) throw notFound("Session");
  const role = s.teacherUserId === actor.userId ? "TEACHER" : "STUDENT";
  if (s.status === "CANCELLED") return { ok: false as const, reason: "cancelled" as const, session: s, role };
  const { opens, closes } = joinWindow(s, role);
  const now = Date.now();
  if (now < opens.getTime()) return { ok: false as const, reason: "early" as const, opens, session: s, role };
  if (now > closes.getTime()) return { ok: false as const, reason: "ended" as const, session: s, role };
  // A link set on the class itself wins; then the teacher's own link for all classes; else the built-in room.
  const ownLink = s.meetingUrl ?? s.post.teacher.meetingUrl;
  if (ownLink) return { ok: true as const, url: ownLink, session: s, role };
  const name = (actor.name ?? (role === "TEACHER" ? "Teacher" : "Student")).replace(/"/g, "");
  const hash = [
    `userInfo.displayName="${name}${role === "TEACHER" ? " (teacher)" : ""}"`,
    `config.subject="${s.post.title.replace(/"/g, "")}"`,
  ].map((p) => encodeURIComponent(p).replace(/%3D/, "=")).join("&");
  return { ok: true as const, url: `${roomUrl(s)}#${hash}`, session: s, role };
}

/** The month shown in a calendar (?m=YYYY-MM, default this month) and a generous fetch range around it. */
export function monthRange(m?: string | string[]) {
  const v = typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : null;
  const now = new Date();
  const month = v ?? new Intl.DateTimeFormat("en-CA", { timeZone: SESSION_RULES.timeZone, year: "numeric", month: "2-digit" }).format(now).slice(0, 7);
  const [y, mo] = month.split("-").map(Number) as [number, number];
  // Grid shows up to 6 weeks and viewers may be in any time zone: fetch a week either side.
  return { month, from: new Date(Date.UTC(y, mo - 1, 1) - 8 * 86_400_000), to: new Date(Date.UTC(y, mo, 1) + 15 * 86_400_000) };
}

export async function upcomingFor(actor: Actor, as: "TEACHER" | "STUDENT", limit = 6) {
  const from = new Date(Date.now() - 90 * 60_000);
  const list = await calendarFor(actor, as, from, new Date(Date.now() + 120 * 86_400_000));
  return list.filter((s) => s.status === "SCHEDULED" && new Date(s.startsAt).getTime() + (s.durationMin + SESSION_RULES.lateMin) * 60_000 > Date.now()).slice(0, limit);
}
