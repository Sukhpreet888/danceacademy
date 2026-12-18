import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import type { StudentPreference, TeacherProfile } from "@prisma/client";
import { asPlatform, withScope, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, badRequest, conflict, notFound } from "../errors";
import { rateLimit } from "../rate-limit";
import { feeProofSchema, ownProof } from "./payments";
import { MARKET } from "@/lib/marketplace";
import { formatMoney } from "@/lib/utils";
import { notify } from "../notify/enqueue";
import type { Actor } from "../context";
import { assertSuper, currentSubscription, subscriptionActive } from "./service";
import { slotLinkAt, subjectList } from "./tutoring";
import { SESSION_RULES } from "./sessions";
import { demoRoomName, ensureRoom, joinToken, videoEnabled } from "../video/daily";
import { BOARDS, DEMOS, SLOT_HOURS, STUDENT_JOIN_EARLY_MIN, demoTime, nextSlotStart, slotLabel, slotName } from "@/lib/tutoring";

const ROOM_HOST = "https://meet.jit.si";
export const demoRoomUrl = (d: { roomCode: string }) => `${ROOM_HOST}/NexoraTutors-demo-${d.roomCode}`;

function needUser(actor: Actor) {
  if (!actor.userId) throw new AppError("Please sign in", "UNAUTHENTICATED");
  return actor.userId;
}

// ───────────────────────── Student's subject, board and time ─────────────────────────

export const preferenceSchema = z.object({
  /** Set to change an existing subject request's class, board or time; left out to add a new subject. */
  id: z.string().uuid().optional().or(z.literal("")),
  subject: z.string().trim().min(1, "Choose a subject").max(60),
  board: z.string().trim().min(1, "Choose a board"),
  grade: z.coerce.number({ invalid_type_error: "Choose your class" }).int().min(1, "Choose your class").max(12, "Choose your class"),
  weekday: z.coerce.number().int().min(0).max(6, "Choose a day"),
  startHour: z.coerce.number().int(),
});

type Pref = StudentPreference;

/** All of a student's subject requests, oldest first. */
export async function studentRequests(userId: string) {
  return asPlatform((tx) => tx.studentPreference.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }));
}

/** One subject request (by id), or the student's first one. */
export async function studentPreference(userId: string, id?: string | null) {
  const list = await studentRequests(userId);
  return (id ? list.find((r) => r.id === id) : undefined) ?? list[0] ?? null;
}

/** The ₹99 for this subject's demos is paid (or waived), so demos can be booked. */
export const demoFeePaid = (p: Pick<Pref, "feeStatus">) => p.feeStatus === "PAID" || p.feeStatus === "WAIVED";

/**
 * Adds a subject request (subject, class, board, weekly slot) or changes an existing one's class, board or time.
 * The subject of a request can't be changed: a new subject is a new request with its own ₹99, 3 demos and teacher.
 * A request's class, board and time are fixed once its 3 demos are done or its teacher is chosen.
 * Each subject needs its own time of day: classes run Monday to Friday, so two subjects at one hour would clash.
 */
export async function setStudentPreference(actor: Actor, raw: unknown) {
  const userId = needUser(actor);
  const i = preferenceSchema.parse(raw);
  const subjects = await subjectList();
  const subject = subjects.find((s) => s.toLowerCase() === i.subject.toLowerCase());
  if (!subject) throw badRequest("Choose a subject from the list.", { subject: "Choose a subject from the list" });
  if (!(BOARDS as readonly string[]).includes(i.board)) throw badRequest("Choose a board from the list.", { board: "Choose a board" });
  if (!(SLOT_HOURS as readonly number[]).includes(i.startHour)) throw badRequest("Choose a time between 6 am and midnight.", { startHour: "Choose a time" });
  return asPlatform(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"requests:" + userId}))`;
    const all = await tx.studentPreference.findMany({ where: { userId } });
    const existing = i.id ? all.find((r) => r.id === i.id) : undefined;
    if (i.id && !existing) throw notFound("Subject");
    if (existing && existing.subject !== subject) throw badRequest(`The subject can't be changed. To learn ${subject}, add it as a new subject.`, { subject: "Can't be changed" });
    if (!existing && all.some((r) => r.subject === subject)) throw badRequest(`You've already added ${subject}.`, { subject: "Already added" });
    const clash = all.find((r) => r.id !== existing?.id && r.startHour === i.startHour);
    if (clash) throw badRequest(`${clash.subject} is already at ${slotLabel(i.startHour)}. Classes run Monday to Friday, so choose another time.`, { startHour: "Already taken by another subject" });
    if (existing) {
      const chosen = await tx.studentTeacher.findFirst({ where: { studentUserId: userId, subject } });
      const done = (await tx.demoBooking.findMany({ where: { studentUserId: userId, subject, status: "BOOKED" }, select: { startsAt: true } })).filter((d) => demoDone(d)).length;
      const changed = existing.board !== i.board || existing.weekday !== i.weekday || existing.startHour !== i.startHour || (existing.grade !== null && existing.grade !== i.grade);
      if ((chosen || done >= DEMOS.perStudent) && changed) {
        throw badRequest(chosen ? "You've chosen your teacher for this subject, so its class, board and time can't be changed now." : "Your demos for this subject are done, so its class, board and time can't be changed now.");
      }
    }
    const data = { board: i.board, grade: i.grade, weekday: i.weekday, startHour: i.startHour };
    const pref = existing
      ? await tx.studentPreference.update({ where: { id: existing.id }, data })
      : await tx.studentPreference.create({ data: { userId, subject, ...data, feeAmount: MARKET.demoFee, feeStatus: "DUE" } });
    await audit(tx, actor, { action: existing ? "student.preference.update" : "student.preference.add", entityType: "student_preference", entityId: pref.id, summary: `${subject} · Class ${i.grade} · ${i.board} · ${slotName(i.weekday, i.startHour)}` });
    return pref;
  });
}

// ───────────────────────── ₹99 demo payment per subject ─────────────────────────

/** Student uploads the screenshot of the ₹99 paid to the platform QR for one subject's demos. */
export async function submitDemoFeeProof(actor: Actor, id: string, raw: unknown) {
  const userId = needUser(actor);
  const i = feeProofSchema.parse(raw);
  await rateLimit(`demofee:${userId}`, 10, 86_400);
  return asPlatform(async (tx) => {
    const p = await tx.studentPreference.findFirst({ where: { id, userId } });
    if (!p) throw notFound("Subject");
    if (demoFeePaid(p)) throw conflict(`The demo classes for ${p.subject} are already paid.`);
    await ownProof(tx, i.proofUrl, userId);
    await tx.studentPreference.update({ where: { id }, data: { feeProofUrl: i.proofUrl, feeProofRef: i.proofRef || null, feeProofSubmittedAt: new Date(), feeReviewNote: null } });
    const student = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    const admins = await tx.user.findMany({ where: { isSuperAdmin: true, status: "ACTIVE" }, select: { id: true, name: true } });
    if (admins.length) await notify(tx, {
      templateKey: "message", channels: ["IN_APP"], dedupeKey: `demofee:${id}:${Date.now()}`,
      vars: { title: `Demo payment to approve — ${student.name}`, message: `${student.name} uploaded a ${formatMoney(p.feeAmount)} payment screenshot for ${p.subject} demo classes. Review it in Marketplace → Payment approvals.` },
      recipients: admins.map((a) => ({ type: "USER" as const, key: a.id, name: a.name, userId: a.id })),
      related: { type: "student_preference", id },
    });
    await audit(tx, actor, { action: "demofee.proof", entityType: "student_preference", entityId: id, summary: `${student.name} sent a ${formatMoney(p.feeAmount)} payment for ${p.subject} demos` });
  });
}

/** Super Admin approves (demos can be booked) or rejects (with a reason) a student's ₹99 screenshot. */
export async function reviewDemoFee(actor: Actor, id: string, approve: boolean, note?: string) {
  assertSuper(actor);
  const reason = (note ?? "").trim().slice(0, 300);
  if (!approve && !reason) throw badRequest("Say why it was rejected so the student can fix it.", { note: "Required" });
  return asPlatform(async (tx) => {
    const p = await tx.studentPreference.findUnique({ where: { id }, include: { user: { select: { name: true } } } });
    if (!p) throw notFound("Subject");
    if (!p.feeProofSubmittedAt) throw conflict("There's no payment waiting for approval here.");
    if (approve) {
      await tx.studentPreference.update({ where: { id }, data: { feeStatus: "PAID", feePaidAt: new Date(), feeReviewedById: actor.userId, feeProofSubmittedAt: null, feeReviewNote: null } });
    } else {
      await tx.studentPreference.update({ where: { id }, data: { feeProofSubmittedAt: null, feeReviewNote: reason, feeReviewedById: actor.userId } });
    }
    await notify(tx, {
      templateKey: "message", dedupeKey: `demofee-${approve ? "ok" : "no"}:${id}:${Date.now()}`,
      vars: approve
        ? { title: `You can book your ${p.subject} demo classes`, message: `Your ${formatMoney(p.feeAmount)} payment is approved. Book your ${DEMOS.perStudent} ${p.subject} demo classes on your home page.` }
        : { title: "Demo payment not approved", message: `Your ${p.subject} demo payment screenshot couldn't be approved: ${reason}. Please upload it again on your home page.` },
      recipients: [{ type: "USER", key: p.userId, name: p.user.name, userId: p.userId }],
      related: { type: "student_preference", id },
    });
    await audit(tx, actor, { action: approve ? "demofee.approve" : "demofee.reject", entityType: "student_preference", entityId: id, summary: approve ? `Approved ${p.user.name}'s ${formatMoney(p.feeAmount)} for ${p.subject} demos` : `Rejected ${p.user.name}'s ${p.subject} demo payment: ${reason}` });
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
export async function matchingTeachers(userId: string, requestId?: string | null, now = new Date()) {
  const pref = await studentPreference(userId, requestId);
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
    const rows = [];
    for (const t of ordered) {
      const open = state(t.id) === "none" ? await nextOpenStart(tx, t, pref, now, busy) : null;
      if (state(t.id) === "none" && !open) continue; // fully booked for the next few weeks
      rows.push({
        id: t.id, slug: t.slug, displayName: t.displayName, headline: t.headline,
        subjects: t.subjects, boards: t.boards, grades: t.grades, batchSize: t.batchSize, demo: state(t.id),
        nextStart: open?.startsAt ?? null, placesLeft: open?.placesLeft ?? null,
      });
    }
    // The student's next free date at their slot. A teacher whose batch is already booked on that date
    // gives their place on the list to the next teacher who is free then (they come back only if too few are free).
    let soonest: number | null = null;
    for (let w = 0; w < 6 && soonest === null; w++) {
      const at = nextSlotStart(pref.weekday, pref.startHour, now, undefined, w).getTime();
      if (!busy.has(at)) soonest = at;
    }
    const freeSoonest = (r: { demo: DemoState; nextStart: Date | null }) => r.demo !== "none" || r.nextStart?.getTime() === soonest;
    // Teachers the student already booked or met are always listed and don't use up the 5 places for new teachers.
    const known = rows.filter((r) => r.demo !== "none");
    const fresh = rows.filter((r) => r.demo === "none");
    const teachers = [...known, ...[...fresh.filter(freeSoonest), ...fresh.filter((r) => !freeSoonest(r))].slice(0, DEMOS.teachersShown)];
    return { pref, teachers };
  });
}

// ───────────────────────── Demo bookings ─────────────────────────

export const demoDone = (d: { startsAt: Date }, now = new Date()) => d.startsAt.getTime() + DEMOS.durationMin * 60_000 <= now.getTime();

/** The student's demos: done ones count against the 3; upcoming ones are held. */
export async function demoSummary(userId: string, requestId?: string | null, now = new Date()) {
  const pref = await studentPreference(userId, requestId);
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
  const { teacherId, requestId } = z.object({ teacherId: z.string().uuid(), requestId: z.string().uuid().optional() }).parse(raw);
  const pref = await studentPreference(userId, requestId);
  if (!pref) throw badRequest("Choose your subject, class, board and time first.");
  if (pref.grade === null) throw badRequest("Choose your class first.");
  if (!demoFeePaid(pref)) throw badRequest(pref.feeProofSubmittedAt ? `Your ${formatMoney(pref.feeAmount)} payment for ${pref.subject} demos is waiting for approval.` : `Pay ${formatMoney(pref.feeAmount)} for your ${pref.subject} demo classes first.`);
  return asPlatform(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"demo-student:" + userId}))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"demo-teacher:" + teacherId}))`;
    const all = await tx.demoBooking.findMany({ where: { studentUserId: userId, status: "BOOKED" } });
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
    await audit(tx, actor, { action: "demo.book", entityType: "demo", entityId: booking.id, summary: `${student.name} booked a ${pref.subject} demo with ${teacher.displayName}, ${demoTime(open.startsAt)}` });
    const teacherUser = await tx.user.findUniqueOrThrow({ where: { id: teacher.userId }, select: { id: true, name: true, email: true } });
    await notify(tx, {
      templateKey: "message", dedupeKey: `demo-booked:${booking.id}`,
      vars: { title: `New demo class: ${pref.subject}`, message: `${student.name} (Class ${pref.grade}, ${pref.board}) booked a demo with you on ${demoTime(open.startsAt)} (IST). It's on your dashboard, with the video room link.` },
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
          ? `${student.name} cancelled their ${d.subject} demo on ${demoTime(d.startsAt)} (IST).`
          : `${d.teacher.displayName} cancelled your ${d.subject} demo on ${demoTime(d.startsAt)} (IST). It doesn't count as one of your 3 demos — you can book another teacher.`,
      },
      recipients: [{ type: "USER", key: other.id, name: other.name, email: other.email, userId: other.id }],
      related: { type: "demo", id: d.id },
    });
    await audit(tx, actor, { action: "demo.cancel", entityType: "demo", entityId: d.id, summary: `${by === "STUDENT" ? student.name : d.teacher.displayName} cancelled the demo on ${demoTime(d.startsAt)}` });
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
  const opens = new Date(d.startsAt.getTime() - STUDENT_JOIN_EARLY_MIN * 60_000); // teacher and student: 5 minutes before
  const closes = new Date(d.startsAt.getTime() + DEMOS.durationMin * 60_000); // the demo ends at 45 minutes
  if (now < opens) return { ok: false as const, reason: "early" as const, opens, demo: d, role };
  if (now >= closes) return { ok: false as const, reason: "ended" as const, demo: d, role };
  // 1. The teacher's own link for this day and time slot.
  const slotLink = await asPlatform((tx) => slotLinkAt(tx, d.teacherId, d.startsAt));
  if (slotLink) return { ok: true as const, url: slotLink, demo: d, role };
  // 2. The Nexora class room (recorded, ends by itself), once switched on.
  if (videoEnabled()) {
    const name = demoRoomName(d.id);
    const url = await ensureRoom(name, opens, closes);
    const token = await joinToken(name, { userName: `${actor.name ?? (role === "TEACHER" ? "Teacher" : "Student")}${role === "TEACHER" ? " (teacher)" : ""}`, teacher: role === "TEACHER", endsAt: closes });
    return { ok: true as const, url, room: { url, token, endsAt: closes }, demo: d, role };
  }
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

