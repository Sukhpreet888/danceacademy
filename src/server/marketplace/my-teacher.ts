import { z } from "zod";
import { randomBytes } from "node:crypto";
import { asPlatform, withScope, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, badRequest, conflict, notFound } from "../errors";
import { notify } from "../notify/enqueue";
import { rateLimit } from "../rate-limit";
import type { Actor } from "../context";
import { MARKET } from "@/lib/marketplace";
import { CLASS_DAYS, DEMOS, STUDENT_JOIN_EARLY_MIN, classTimeName, demoWhen, nextSlotStart, slotName } from "@/lib/tutoring";
import { formatMoney } from "@/lib/utils";
import { currentSubscription, requireTeacher, subscriptionActive } from "./service";
import { demoDone } from "./demos";
import { feeProofSchema, ownProof } from "./payments";
import { SESSION_RULES } from "./sessions";
import { slotLinkAt } from "./tutoring";
import { classRoomName, ensureRoom, joinToken, videoEnabled } from "../video/daily";

/** How many weeks of classes (Monday to Friday) are kept ready ahead, and how long a class lasts. */
export const WEEKLY = { weeksAhead: 4, durationMin: 60 } as const;

const ROOM_HOST = "https://meet.jit.si";
/** One room per teacher + weekly slot: all of the teacher's students at that time are one batch. */
export const batchRoomUrl = (batchCode: string) => `${ROOM_HOST}/NexoraTutors-batch-${batchCode}`;

function needUser(actor: Actor) {
  if (!actor.userId) throw new AppError("Please sign in", "UNAUTHENTICATED");
  return actor.userId;
}

const classEnded = (c: { startsAt: Date }, now: Date) => c.startsAt.getTime() + WEEKLY.durationMin * 60_000 <= now.getTime();

/**
 * Keeps the next 4 weeks of classes (Monday to Friday at the student's time) ready for a student, and marks classes that ended unpaid
 * (no payment and no screenshot) as missed — they aren't charged.
 */
export async function ensureClasses(tx: Tx, link: { id: string; studentUserId: string; teacherId: string; teacherUserId: string; subject: string; weekday: number; startHour: number }, now = new Date()) {
  await tx.tutorClass.updateMany({
    where: { linkId: link.id, classStatus: "SCHEDULED", status: "DUE", proofSubmittedAt: null, startsAt: { lte: new Date(now.getTime() - WEEKLY.durationMin * 60_000) } },
    data: { classStatus: "MISSED" },
  });
  const rows = Array.from({ length: WEEKLY.weeksAhead }, (_, w) => CLASS_DAYS.map((day) => ({
    linkId: link.id, studentUserId: link.studentUserId, teacherId: link.teacherId, teacherUserId: link.teacherUserId, subject: link.subject,
    startsAt: nextSlotStart(day, link.startHour, now, 0, w),
    price: MARKET.classPrice, platformShare: MARKET.platformShare, teacherShare: MARKET.teacherShare,
  }))).flat();
  await tx.tutorClass.createMany({ data: rows, skipDuplicates: true });
}

/** Daily cron: top up classes for every student with a teacher. */
export async function ensureAllClasses(now = new Date()) {
  return asPlatform(async (tx) => {
    const links = await tx.studentTeacher.findMany();
    for (const l of links) await ensureClasses(tx, l, now);
    return { students: links.length };
  });
}

// ───────────────────────── Choosing the teacher ─────────────────────────

/** A teacher's batch is everyone they teach at that hour (classes run Monday to Friday). */
async function placesLeft(tx: Tx, t: { id: string; batchSize: number | null }, startHour: number) {
  const taken = await tx.studentTeacher.count({ where: { teacherId: t.id, startHour } });
  return Math.max(0, (t.batchSize ?? 1) - taken);
}

export type TeacherChoice = { id: string; slug: string; displayName: string; headline: string | null; demoAt: Date; available: boolean; full: boolean; firstClass: Date };

/**
 * What the student sees after their demos: their chosen teacher (if any), or — once all 3 demos are done —
 * the teachers they had demos with, to choose from.
 */
export async function myTeacher(userId: string, requestId?: string | null, now = new Date()) {
  return asPlatform(async (tx) => {
    const reqs = await tx.studentPreference.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
    const pref = (requestId ? reqs.find((r) => r.id === requestId) : undefined) ?? reqs[0] ?? null;
    if (!pref) return { link: null, upcoming: [], past: [], choices: [] as TeacherChoice[] };
    const link = await tx.studentTeacher.findFirst({ where: { studentUserId: userId, subject: pref.subject }, include: { teacher: { select: { displayName: true, slug: true, headline: true, paymentQrUrl: true, paymentUpi: true } } } });
    if (link) {
      await ensureClasses(tx, link, now);
      const classes = await tx.tutorClass.findMany({ where: { linkId: link.id }, orderBy: { startsAt: "asc" } });
      return {
        link,
        upcoming: classes.filter((c) => c.classStatus === "SCHEDULED" && !classEnded(c, now)),
        past: classes.filter((c) => c.classStatus !== "SCHEDULED" || classEnded(c, now)).reverse().slice(0, 8),
        choices: [] as TeacherChoice[],
      };
    }
    const demos = await tx.demoBooking.findMany({ where: { studentUserId: userId, status: "BOOKED", subject: pref.subject }, include: { teacher: true }, orderBy: { startsAt: "asc" } });
    const done = demos.filter((d) => demoDone(d, now));
    if (done.length < DEMOS.perStudent) return { link: null, upcoming: [], past: [], choices: [] as TeacherChoice[] };
    const choices: TeacherChoice[] = [];
    for (const d of done) {
      const t = d.teacher;
      if (choices.some((c) => c.id === t.id)) continue;
      const available = t.status === "ACTIVE" && subscriptionActive(await currentSubscription(tx, t, now), now);
      const left = await placesLeft(tx, t, pref.startHour);
      choices.push({ id: t.id, slug: t.slug, displayName: t.displayName, headline: t.headline, demoAt: d.startsAt, available: available && left > 0, full: left === 0, firstClass: new Date(Math.min(...CLASS_DAYS.map((d) => nextSlotStart(d, pref.startHour, now, 0).getTime()))) });
    }
    return { link: null, upcoming: [], past: [], choices };
  });
}

/** After all 3 demos, the student chooses one of those teachers for good. Classes are Monday to Friday at the student's time. */
export async function chooseTeacher(actor: Actor, raw: unknown, now = new Date()) {
  const userId = needUser(actor);
  const { teacherId, requestId } = z.object({ teacherId: z.string().uuid(), requestId: z.string().uuid().optional() }).parse(raw);
  return asPlatform(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"choose:" + userId}))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"batch:" + teacherId}))`;
    const reqs = await tx.studentPreference.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
    const pref = (requestId ? reqs.find((r) => r.id === requestId) : undefined) ?? reqs[0] ?? null;
    if (pref && await tx.studentTeacher.findFirst({ where: { studentUserId: userId, subject: pref.subject } })) throw conflict(`You've already chosen your ${pref.subject} teacher. The choice is final.`);
    const demos = pref ? await tx.demoBooking.findMany({ where: { studentUserId: userId, status: "BOOKED", subject: pref.subject } }) : [];
    const done = demos.filter((d) => demoDone(d, now));
    if (!pref || done.length < DEMOS.perStudent) throw badRequest("You can choose your teacher once all 3 demo classes are done.");
    if (!done.some((d) => d.teacherId === teacherId)) throw badRequest("Choose one of the teachers you had a demo with.");
    const t = await tx.teacherProfile.findUniqueOrThrow({ where: { id: teacherId } });
    if (t.status !== "ACTIVE" || !subscriptionActive(await currentSubscription(tx, t, now), now)) throw badRequest("This teacher isn't taking students right now. Choose another one.");
    if ((await placesLeft(tx, t, pref.startHour)) === 0) throw badRequest("This teacher's batch at your time is full. Choose another one.");
    const sameBatch = await tx.studentTeacher.findFirst({ where: { teacherId, startHour: pref.startHour }, select: { batchCode: true } });
    const link = await tx.studentTeacher.create({
      data: {
        studentUserId: userId, teacherId, teacherUserId: t.userId, subject: pref.subject, board: pref.board, grade: pref.grade,
        weekday: pref.weekday, startHour: pref.startHour, batchCode: sameBatch?.batchCode ?? randomBytes(9).toString("base64url"),
      },
    });
    await ensureClasses(tx, link, now);
    const student = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    const teacherUser = await tx.user.findUniqueOrThrow({ where: { id: t.userId }, select: { id: true, name: true, email: true } });
    await notify(tx, {
      templateKey: "message", dedupeKey: `teacher-chosen:${link.id}`,
      vars: { title: `${student.name} chose you as their teacher`, message: `${student.name} (${pref.subject}, ${pref.grade ? `Class ${pref.grade}, ` : ""}${pref.board}) will take classes with you ${classTimeName(pref.startHour)} (IST), Monday to Friday. They pay you ${formatMoney(MARKET.classPrice)} before each class; confirm it on your dashboard.` },
      recipients: [{ type: "USER", key: teacherUser.id, name: teacherUser.name, email: teacherUser.email, userId: teacherUser.id }],
      related: { type: "student_teacher", id: link.id },
    });
    await audit(tx, actor, { action: "student.choose_teacher", entityType: "student_teacher", entityId: link.id, summary: `${student.name} chose ${t.displayName} for ${pref.subject} (${slotName(pref.weekday, pref.startHour)})` });
    return link;
  });
}

// ───────────────────────── Weekly classes: payment, cancelling, joining ─────────────────────────

/** Student uploads the screenshot of paying the teacher's QR for one class (before the class). */
export async function submitClassProof(actor: Actor, classId: string, raw: unknown, now = new Date()) {
  const uid = needUser(actor);
  const i = feeProofSchema.parse(raw);
  await rateLimit(`classproof:${uid}`, 30, 86_400);
  return asPlatform(async (tx) => {
    const c = await tx.tutorClass.findFirst({ where: { id: classId, studentUserId: uid }, include: { link: { include: { teacher: true } } } });
    if (!c) throw notFound("Class");
    if (c.status !== "DUE") throw conflict("This class is already paid.");
    if (c.classStatus !== "SCHEDULED" || classEnded(c, now)) throw badRequest("This class is over or cancelled, so there's nothing to pay.");
    if (!c.link.teacher.paymentQrUrl) throw badRequest("Your teacher hasn't added a payment QR yet. Pay them as agreed.");
    await ownProof(tx, i.proofUrl, uid);
    await tx.tutorClass.update({ where: { id: c.id }, data: { proofUrl: i.proofUrl, proofRef: i.proofRef || null, proofSubmittedAt: new Date() } });
    const student = await tx.user.findUniqueOrThrow({ where: { id: uid }, select: { name: true } });
    await notify(tx, {
      templateKey: "message", channels: ["IN_APP"], dedupeKey: `classproof:${c.id}:${Date.now()}`,
      vars: { title: `Payment to confirm — ${student.name}`, message: `${student.name} paid ${formatMoney(c.price)} for the class on ${demoWhen(c.startsAt)} and uploaded a screenshot. Confirm it on your dashboard.` },
      recipients: [{ type: "USER", key: c.teacherUserId, name: c.link.teacher.displayName, userId: c.teacherUserId }],
      related: { type: "tutor_class", id: c.id },
    });
    await audit(tx, actor, { action: "class.proof", entityType: "tutor_class", entityId: c.id, summary: `Paid ${formatMoney(c.price)} for ${demoWhen(c.startsAt)}` });
  });
}

/** Teacher confirms the student paid (with or without a screenshot), or sends the screenshot back. */
export async function confirmClassPayment(actor: Actor, classId: string, ok: boolean) {
  const t = await requireTeacher(actor);
  return asPlatform(async (tx) => {
    const c = await tx.tutorClass.findFirst({ where: { id: classId, teacherId: t.id } });
    if (!c) throw notFound("Class");
    if (c.status !== "DUE") throw conflict("This class is already paid.");
    if (c.classStatus === "CANCELLED") throw badRequest("This class was cancelled.");
    if (!ok && !c.proofSubmittedAt) throw badRequest("There's no screenshot to reject.");
    await tx.tutorClass.update({
      where: { id: c.id },
      data: ok
        ? { status: "PAID", paidVia: "TEACHER", paidAt: new Date(), markedById: actor.userId, classStatus: "SCHEDULED" }
        : { proofSubmittedAt: null, proofUrl: null, proofRef: null },
    });
    await notify(tx, {
      templateKey: "message", channels: ["IN_APP"], dedupeKey: `class-${ok ? "ok" : "no"}:${c.id}:${Date.now()}`,
      vars: ok
        ? { title: "Payment confirmed", message: `${t.displayName} confirmed your ${formatMoney(c.price)} for the class on ${demoWhen(c.startsAt)}.` }
        : { title: "Payment not confirmed", message: `${t.displayName} couldn't find your payment for the class on ${demoWhen(c.startsAt)}. Check it and upload the screenshot again.` },
      recipients: [{ type: "USER", key: c.studentUserId, name: "Student", userId: c.studentUserId }],
      related: { type: "tutor_class", id: c.id },
    });
    await audit(tx, actor, { action: ok ? "class.confirm" : "class.reject", entityType: "tutor_class", entityId: c.id, summary: `${ok ? "Confirmed" : "Rejected"} ${formatMoney(c.price)} for ${demoWhen(c.startsAt)}` });
  });
}

/** Teacher cancels one upcoming class (e.g. a holiday) that the student hasn't paid for yet. */
export async function cancelTutorClass(actor: Actor, classId: string, now = new Date()) {
  const t = await requireTeacher(actor);
  return asPlatform(async (tx) => {
    const c = await tx.tutorClass.findFirst({ where: { id: classId, teacherId: t.id } });
    if (!c) throw notFound("Class");
    if (c.classStatus !== "SCHEDULED") return c;
    if (c.startsAt <= now) throw badRequest("This class has already started.");
    if (c.status !== "DUE" || c.proofSubmittedAt) throw badRequest("The student has already paid for this class, so it can't be cancelled here.");
    const out = await tx.tutorClass.update({ where: { id: c.id }, data: { classStatus: "CANCELLED" } });
    await notify(tx, {
      templateKey: "message", dedupeKey: `class-cancel:${c.id}`,
      vars: { title: "Class cancelled", message: `${t.displayName} cancelled the class on ${demoWhen(c.startsAt)} (IST). Nothing to pay for it.` },
      recipients: [{ type: "USER", key: c.studentUserId, name: "Student", userId: c.studentUserId }],
      related: { type: "tutor_class", id: c.id },
    });
    await audit(tx, actor, { action: "class.cancel", entityType: "tutor_class", entityId: c.id, summary: `Cancelled the class on ${demoWhen(c.startsAt)}` });
    return out;
  });
}

/** The student can join once they've paid (or uploaded the screenshot); the teacher any time in the window. */
export async function joinTutorClass(actor: Actor & { name?: string }, id: string, now = new Date()) {
  const userId = needUser(actor);
  const c = await withScope({ userId }, (tx) => tx.tutorClass.findFirst({ where: { id }, include: { link: { select: { batchCode: true, teacher: { select: { meetingUrl: true } } } } } }));
  if (!c) throw notFound("Class");
  const role = c.teacherUserId === userId ? "TEACHER" : "STUDENT";
  if (c.classStatus === "CANCELLED") return { ok: false as const, reason: "cancelled" as const, cls: c, role };
  if (role === "STUDENT" && c.status === "DUE" && !c.proofSubmittedAt) return { ok: false as const, reason: "unpaid" as const, cls: c, role };
  const opens = new Date(c.startsAt.getTime() - (role === "TEACHER" ? SESSION_RULES.teacherEarlyMin : STUDENT_JOIN_EARLY_MIN) * 60_000);
  const closes = new Date(c.startsAt.getTime() + WEEKLY.durationMin * 60_000); // the class ends at 60 minutes
  if (now < opens) return { ok: false as const, reason: "early" as const, opens, cls: c, role };
  if (now >= closes) return { ok: false as const, reason: "ended" as const, cls: c, role };
  // 1. The teacher's own link for this day and time slot.
  const slotLink = await asPlatform((tx) => slotLinkAt(tx, c.teacherId, c.startsAt));
  if (slotLink) return { ok: true as const, url: slotLink, cls: c, role };
  // 2. The Nexora class room (recorded, ends by itself), once switched on.
  if (videoEnabled()) {
    const name = classRoomName(c.link.batchCode, c.startsAt);
    const url = await ensureRoom(name, new Date(c.startsAt.getTime() - SESSION_RULES.teacherEarlyMin * 60_000), closes);
    const token = await joinToken(name, { userName: `${actor.name ?? (role === "TEACHER" ? "Teacher" : "Student")}${role === "TEACHER" ? " (teacher)" : ""}`, teacher: role === "TEACHER", endsAt: closes });
    return { ok: true as const, url, room: { url, token, endsAt: closes }, cls: c, role };
  }
  if (c.link.teacher.meetingUrl) return { ok: true as const, url: c.link.teacher.meetingUrl, cls: c, role };
  const name = (actor.name ?? (role === "TEACHER" ? "Teacher" : "Student")).replace(/"/g, "");
  const hash = [`userInfo.displayName="${name}${role === "TEACHER" ? " (teacher)" : ""}"`, `config.subject="${c.subject} class"`]
    .map((p) => encodeURIComponent(p).replace(/%3D/, "=")).join("&");
  return { ok: true as const, url: `${batchRoomUrl(c.link.batchCode)}#${hash}`, cls: c, role };
}

/** The teacher's weekly students and their classes for the next 4 weeks (plus payments waiting to be confirmed). */
export async function teacherWeekly(actor: Actor, now = new Date()) {
  const t = await requireTeacher(actor);
  return asPlatform(async (tx) => {
    const links = await tx.studentTeacher.findMany({ where: { teacherId: t.id }, include: { student: { select: { name: true } } }, orderBy: { createdAt: "asc" } });
    for (const l of links) await ensureClasses(tx, l, now);
    const classes = await tx.tutorClass.findMany({
      where: { teacherId: t.id, OR: [{ startsAt: { gte: new Date(now.getTime() - WEEKLY.durationMin * 60_000) }, classStatus: "SCHEDULED" }, { status: "DUE", proofSubmittedAt: { not: null } }] },
      orderBy: { startsAt: "asc" }, take: 200,
    });
    const names = new Map(links.map((l) => [l.studentUserId, l.student.name]));
    return { links, classes: classes.map((c) => ({ ...c, studentName: names.get(c.studentUserId) ?? "Student" })) };
  });
}
