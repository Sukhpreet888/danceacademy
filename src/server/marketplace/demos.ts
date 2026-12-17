import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import type { TeacherProfile } from "@prisma/client";
import { asPlatform, withScope, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, badRequest, notFound } from "../errors";
import { notify } from "../notify/enqueue";
import type { Actor } from "../context";
import { currentSubscription, subscriptionActive } from "./service";
import { subjectList } from "./tutoring";
import { SESSION_RULES } from "./sessions";
import { BOARDS, DEMOS, SLOT_HOURS, STUDENT_JOIN_EARLY_MIN, demoWhen, istSlot, nextSlotStart, slotName } from "@/lib/tutoring";

const ROOM_HOST = "https://meet.jit.si";
export const demoRoomUrl = (d: { roomCode: string }) => `${ROOM_HOST}/NexoraTutors-demo-${d.roomCode}`;

function needUser(actor: Actor) {
  if (!actor.userId) throw new AppError("Please sign in", "UNAUTHENTICATED");
  return actor.userId;
}

// ───────────────────────── Student's subject, board and time ─────────────────────────

export const preferenceSchema = z.object({
  subject: z.string().trim().min(1, "Choose a subject").max(60),
  board: z.string().trim().min(1, "Choose a board"),
  grade: z.coerce.number({ invalid_type_error: "Choose your class" }).int().min(1, "Choose your class").max(12, "Choose your class"),
  weekday: z.coerce.number().int().min(0).max(6, "Choose a day"),
  startHour: z.coerce.number().int(),
});

export async function studentPreference(userId: string) {
  return asPlatform((tx) => tx.studentPreference.findUnique({ where: { userId } }));
}

/**
 * Saves the student's subject, class, board and weekly slot.
 * The subject can be changed until a teacher is chosen (not while a demo is booked); each subject has its own 3 demos.
 * Once a subject's 3 demos are done, its class, board and time are fixed (the chosen teacher's classes are at that time).
 */
export async function setStudentPreference(actor: Actor, raw: unknown) {
  const userId = needUser(actor);
  const i = preferenceSchema.parse(raw);
  const subjects = await subjectList();
  const subject = subjects.find((s) => s.toLowerCase() === i.subject.toLowerCase());
  if (!subject) throw badRequest("Choose a subject from the list.", { subject: "Choose a subject from the list" });
  if (!(BOARDS as readonly string[]).includes(i.board)) throw badRequest("Choose a board from the list.", { board: "Choose a board" });
  if (!(SLOT_HOURS as readonly number[]).includes(i.startHour)) throw badRequest("Choose a time between 6 am and 10 pm.", { startHour: "Choose a time" });
  return asPlatform(async (tx) => {
    const existing = await tx.studentPreference.findUnique({ where: { userId } });
    const chosen = await tx.studentTeacher.findUnique({ where: { studentUserId: userId }, select: { subject: true } });
    const booked = await tx.demoBooking.findMany({ where: { studentUserId: userId, status: "BOOKED" }, select: { subject: true, board: true, grade: true, startsAt: true }, orderBy: { startsAt: "asc" } });
    if (existing && existing.subject !== subject) {
      if (chosen) throw badRequest(`You've chosen your ${chosen.subject} teacher, so your subject can't be changed now.`, { subject: "Can't be changed" });
      if (booked.some((d) => !demoDone(d))) throw badRequest("You have a demo class booked. Cancel it first (before it starts), then change your subject.", { subject: "Cancel your booked demo first" });
    }
    if (chosen && (existing?.board !== i.board || existing?.weekday !== i.weekday || existing?.startHour !== i.startHour || (existing?.grade !== null && existing?.grade !== i.grade))) {
      throw badRequest("You've chosen your teacher, so your class, board and time can't be changed now.");
    }
    // A subject whose 3 demos are done keeps the class, board and time of those demos.
    const done = booked.filter((d) => d.subject === subject && demoDone(d));
    if (!chosen && done.length >= DEMOS.perStudent) {
      const last = done[done.length - 1];
      const slot = istSlot(last.startsAt);
      if (last.board !== i.board || slot.weekday !== i.weekday || slot.startHour !== i.startHour || (last.grade !== null && last.grade !== i.grade)) {
        throw badRequest(`Your ${subject} demos are done, so keep ${last.grade ? `Class ${last.grade}, ` : ""}${last.board}, ${slotName(slot.weekday, slot.startHour)} for ${subject}.`);
      }
    }
    const data = { subject, board: i.board, grade: i.grade, weekday: i.weekday, startHour: i.startHour };
    const pref = await tx.studentPreference.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    await audit(tx, actor, { action: existing ? "student.preference.update" : "student.preference.set", entityType: "user", entityId: userId, summary: `${subject} · Class ${i.grade} · ${i.board} · ${slotName(i.weekday, i.startHour)}` });
    return pref;
  });
}

// ───────────────────────── Matching teachers ─────────────────────────

/** Order that looks random but stays the same for a student for the whole day (IST), so the list doesn't jump around on every visit. */
function dailyShuffle<T extends { id: string }>(items: T[], seed: string, now: Date) {
  const day = new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const key = (id: string) => createHash("sha256").update(`${seed}:${day}:${id}`).digest("hex");
  return [...items].sort((a, b) => (key(a.id) < key(b.id) ? -1 : 1));
}

/** Teachers who teach the subject, for the board, at the time — active and with a paid-up (or in-grace) subscription. */
async function eligibleTeachers(tx: Tx, pref: { subject: string; board: string; grade: number | null; weekday: number; startHour: number }, excludeUserId: string, now: Date) {
  if (pref.grade === null) return [];
  const list = await tx.teacherProfile.findMany({
    where: { status: "ACTIVE", boards: { has: pref.board }, grades: { has: pref.grade }, userId: { not: excludeUserId }, slots: { some: { weekday: pref.weekday, startHour: pref.startHour } } },
  });
  const subject = pref.subject.toLowerCase();
  const out: TeacherProfile[] = [];
  for (const t of list) {
    if (!t.subjects.some((s) => s.toLowerCase() === subject)) continue;
    if (!subscriptionActive(await currentSubscription(tx, t, now), now)) continue;
    out.push(t);
  }
  return out;
}

/**
 * The next demo time with a free place in the teacher's batch that doesn't clash with the student's other demos
 * (all of a student's demos are in their one weekly slot, so they fall in different weeks). Looks up to 6 weeks ahead.
 */
async function nextOpenStart(tx: Tx, t: TeacherProfile, pref: { weekday: number; startHour: number }, now: Date, busy: Set<number>) {
  const cap = t.batchSize ?? 1;
  for (let w = 0; w < 6; w++) {
    const startsAt = nextSlotStart(pref.weekday, pref.startHour, now, undefined, w);
    if (busy.has(startsAt.getTime())) continue;
    const taken = await tx.demoBooking.count({ where: { teacherId: t.id, startsAt, status: "BOOKED" } });
    if (taken < cap) return { startsAt, placesLeft: cap - taken };
  }
  return null;
}

export type DemoState = "none" | "upcoming" | "done";

/** Up to 5 matching teachers for the student, each with their next free demo time and whether a demo with them is booked or done. */
export async function matchingTeachers(userId: string, now = new Date()) {
  const pref = await studentPreference(userId);
  if (!pref) return { pref: null, teachers: [] };
  return asPlatform(async (tx) => {
    const eligible = dailyShuffle(await eligibleTeachers(tx, pref, userId, now), userId, now);
    const all = await tx.demoBooking.findMany({ where: { studentUserId: userId, status: "BOOKED" }, select: { teacherId: true, startsAt: true, subject: true } });
    const busy = new Set(all.map((m) => m.startsAt.getTime()));
    const mine = all.filter((m) => m.subject === pref.subject);
    const state = (id: string): DemoState => {
      const b = mine.find((m) => m.teacherId === id);
      return !b ? "none" : demoDone(b, now) ? "done" : "upcoming";
    };
    // Teachers the student already had or booked a demo with stay on the list first.
    const ordered = [...eligible.filter((t) => state(t.id) !== "none"), ...eligible.filter((t) => state(t.id) === "none")];
    const teachers = [];
    for (const t of ordered) {
      if (teachers.length >= DEMOS.teachersShown) break;
      const open = state(t.id) === "none" ? await nextOpenStart(tx, t, pref, now, busy) : null;
      if (state(t.id) === "none" && !open) continue; // fully booked for the next few weeks
      teachers.push({
        id: t.id, slug: t.slug, displayName: t.displayName, headline: t.headline,
        subjects: t.subjects, boards: t.boards, grades: t.grades, batchSize: t.batchSize, demo: state(t.id),
        nextStart: open?.startsAt ?? null, placesLeft: open?.placesLeft ?? null,
      });
    }
    return { pref, teachers };
  });
}

// ───────────────────────── Demo bookings ─────────────────────────

export const demoDone = (d: { startsAt: Date }, now = new Date()) => d.startsAt.getTime() + DEMOS.durationMin * 60_000 <= now.getTime();

/** The student's demos: done ones count against the 3; upcoming ones are held. */
export async function demoSummary(userId: string, now = new Date()) {
  const pref = await studentPreference(userId);
  const rows = await withScope({ userId }, (tx) => tx.demoBooking.findMany({
    where: { studentUserId: userId, status: "BOOKED", ...(pref ? { subject: pref.subject } : {}) }, orderBy: { startsAt: "asc" },
    include: { teacher: { select: { displayName: true, slug: true } } },
  }));
  const done = rows.filter((r) => demoDone(r, now));
  const upcoming = rows.filter((r) => !demoDone(r, now));
  return { done, upcoming, left: Math.max(0, DEMOS.perStudent - done.length), canBook: rows.length < DEMOS.perStudent };
}

/** Books a demo with one of the student's matching teachers at the teacher's next free time in the student's slot. */
export async function bookDemo(actor: Actor, raw: unknown, now = new Date()) {
  const userId = needUser(actor);
  const { teacherId } = z.object({ teacherId: z.string().uuid() }).parse(raw);
  const pref = await studentPreference(userId);
  if (!pref) throw badRequest("Choose your subject, class, board and time first.");
  if (pref.grade === null) throw badRequest("Choose your class first.");
  return asPlatform(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"demo-student:" + userId}))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"demo-teacher:" + teacherId}))`;
    const all = await tx.demoBooking.findMany({ where: { studentUserId: userId, status: "BOOKED" } });
    if (all.some((m) => m.subject !== pref.subject && !demoDone(m, now))) throw badRequest("You have a demo booked for another subject. Cancel it first.");
    const mine = all.filter((m) => m.subject === pref.subject);
    if (mine.length >= DEMOS.perStudent) {
      throw badRequest(mine.every((m) => demoDone(m, now)) ? `You've used all 3 demo classes for ${pref.subject}.` : "You already have 3 demos booked. You can cancel one before it starts to book another.");
    }
    if (mine.some((m) => m.teacherId === teacherId)) throw badRequest("You already have a demo with this teacher.");
    const teacher = (await eligibleTeachers(tx, pref, userId, now)).find((t) => t.id === teacherId);
    if (!teacher) throw badRequest("This teacher isn't available for your subject, board and time any more.");
    const open = await nextOpenStart(tx, teacher, pref, now, new Set(all.map((m) => m.startsAt.getTime())));
    if (!open) throw badRequest("This teacher's batch is full for the next few weeks. Try another teacher.");
    const student = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    const booking = await tx.demoBooking.create({
      data: {
        studentUserId: userId, teacherId, teacherUserId: teacher.userId, subject: pref.subject, board: pref.board, grade: pref.grade,
        startsAt: open.startsAt, roomCode: randomBytes(9).toString("base64url"),
      },
    });
    await audit(tx, actor, { action: "demo.book", entityType: "demo", entityId: booking.id, summary: `${student.name} booked a ${pref.subject} demo with ${teacher.displayName}, ${demoWhen(open.startsAt)}` });
    const teacherUser = await tx.user.findUniqueOrThrow({ where: { id: teacher.userId }, select: { id: true, name: true, email: true } });
    await notify(tx, {
      templateKey: "message", dedupeKey: `demo-booked:${booking.id}`,
      vars: { title: `New demo class: ${pref.subject}`, message: `${student.name} (Class ${pref.grade}, ${pref.board}) booked a free demo with you on ${demoWhen(open.startsAt)} (IST). It's on your dashboard, with the video room link.` },
      recipients: [{ type: "USER", key: teacherUser.id, name: teacherUser.name, email: teacherUser.email, userId: teacherUser.id }],
      related: { type: "demo", id: booking.id },
    });
    return booking;
  });
}

/** Student or teacher cancels a demo before it starts. A cancelled demo doesn't count against the student's 3. */
export async function cancelDemo(actor: Actor, id: string, now = new Date()) {
  const userId = needUser(actor);
  return asPlatform(async (tx) => {
    const d = await tx.demoBooking.findUnique({ where: { id }, include: { teacher: { select: { displayName: true } } } });
    if (!d || (d.studentUserId !== userId && d.teacherUserId !== userId)) throw notFound("Demo");
    if (d.status === "CANCELLED") return d;
    if (d.startsAt <= now) throw badRequest("This demo has already started, so it can't be cancelled.");
    const by = d.studentUserId === userId ? "STUDENT" : "TEACHER";
    const out = await tx.demoBooking.update({ where: { id }, data: { status: "CANCELLED", cancelledBy: by } });
    const student = await tx.user.findUniqueOrThrow({ where: { id: d.studentUserId }, select: { id: true, name: true, email: true } });
    const teacherUser = await tx.user.findUniqueOrThrow({ where: { id: d.teacherUserId }, select: { id: true, name: true, email: true } });
    const other = by === "STUDENT" ? teacherUser : student;
    await notify(tx, {
      templateKey: "message", dedupeKey: `demo-cancelled:${d.id}`,
      vars: {
        title: "Demo class cancelled",
        message: by === "STUDENT"
          ? `${student.name} cancelled their ${d.subject} demo on ${demoWhen(d.startsAt)} (IST).`
          : `${d.teacher.displayName} cancelled your ${d.subject} demo on ${demoWhen(d.startsAt)} (IST). It doesn't count as one of your 3 demos — you can book another teacher.`,
      },
      recipients: [{ type: "USER", key: other.id, name: other.name, email: other.email, userId: other.id }],
      related: { type: "demo", id: d.id },
    });
    await audit(tx, actor, { action: "demo.cancel", entityType: "demo", entityId: d.id, summary: `${by === "STUDENT" ? student.name : d.teacher.displayName} cancelled the demo on ${demoWhen(d.startsAt)}` });
    return out;
  });
}

/** Checks the viewer may enter the demo room now (same windows as live classes) and returns its link. */
export async function joinDemo(actor: Actor & { name?: string }, id: string, now = new Date()) {
  const userId = needUser(actor);
  const d = await withScope({ userId }, (tx) => tx.demoBooking.findFirst({ where: { id }, include: { teacher: { select: { meetingUrl: true } } } }));
  if (!d) throw notFound("Demo");
  const role = d.teacherUserId === userId ? "TEACHER" : "STUDENT";
  if (d.status === "CANCELLED") return { ok: false as const, reason: "cancelled" as const, demo: d, role };
  const opens = new Date(d.startsAt.getTime() - (role === "TEACHER" ? SESSION_RULES.teacherEarlyMin : STUDENT_JOIN_EARLY_MIN) * 60_000);
  const closes = new Date(d.startsAt.getTime() + (DEMOS.durationMin + SESSION_RULES.lateMin) * 60_000);
  if (now < opens) return { ok: false as const, reason: "early" as const, opens, demo: d, role };
  if (now > closes) return { ok: false as const, reason: "ended" as const, demo: d, role };
  if (d.teacher.meetingUrl) return { ok: true as const, url: d.teacher.meetingUrl, demo: d, role };
  const name = (actor.name ?? (role === "TEACHER" ? "Teacher" : "Student")).replace(/"/g, "");
  const hash = [`userInfo.displayName="${name}${role === "TEACHER" ? " (teacher)" : ""}"`, `config.subject="${d.subject} demo"`]
    .map((p) => encodeURIComponent(p).replace(/%3D/, "=")).join("&");
  return { ok: true as const, url: `${demoRoomUrl(d)}#${hash}`, demo: d, role };
}

/** A teacher's demos: upcoming first, then the last 30 days. */
export async function teacherDemos(actor: Actor, now = new Date()) {
  const userId = needUser(actor);
  const rows = await withScope({ userId }, (tx) => tx.demoBooking.findMany({
    where: { teacherUserId: userId, startsAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
    orderBy: { startsAt: "asc" },
    include: { student: { select: { name: true } } },
  }));
  return {
    upcoming: rows.filter((r) => r.status === "BOOKED" && !demoDone(r, now)),
    past: rows.filter((r) => r.status === "CANCELLED" || demoDone(r, now)).reverse(),
  };
}

