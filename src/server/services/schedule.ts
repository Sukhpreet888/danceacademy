import { z } from "zod";
import type { ClassSchedule, ClassSession, Prisma } from "@prisma/client";
import { audit } from "../audit";
import { assertPerm, assertWrite, can, type OrgCtx } from "../context";
import { isExclusionViolation, type Tx } from "../db";
import { badRequest, conflict, forbidden, notFound } from "../errors";
import { addDaysStr, dateOnly, dayStr, dowOf, eachDay, localDateStr, localRangeToUtc, todayStr, zonedToUtc } from "../tz";
import { batchAudience, memberRecipients, notify, orgNotifyGuardians, type Recipient } from "../notify/enqueue";
import { fmtDate, fmtDays, fmtHHmm, fmtTime } from "@/lib/utils";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm");
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const scheduleInputSchema = z
  .object({
    daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Pick at least one day"),
    startTime: hhmm,
    endTime: hhmm,
    effectiveFrom: ymd,
    effectiveUntil: ymd.optional().or(z.literal("")),
    instructorId: z.string().uuid().optional().or(z.literal("")),
    location: z.string().trim().max(200).optional().or(z.literal("")),
    meetingUrl: z.string().trim().url().max(500).optional().or(z.literal("")),
  })
  .refine((v) => v.endTime > v.startTime, { path: ["endTime"], message: "End time must be after start time" })
  .refine((v) => !v.effectiveUntil || v.effectiveUntil >= v.effectiveFrom, { path: ["effectiveUntil"], message: "Must be after start" });
export type ScheduleInput = z.infer<typeof scheduleInputSchema>;

interface Slot { date: string; startsAt: Date; endsAt: Date }

/** Sessions/demos that would clash with the given slots for an instructor and/or batch. */
export async function findConflicts(
  tx: Tx,
  opts: { instructorId?: string | null; batchId?: string | null; slots: { startsAt: Date; endsAt: Date }[]; excludeSessionIds?: string[]; excludeDemoIds?: string[] },
) {
  if (!opts.slots.length) return [];
  const min = new Date(Math.min(...opts.slots.map((s) => s.startsAt.getTime())));
  const max = new Date(Math.max(...opts.slots.map((s) => s.endsAt.getTime())));
  const or: Prisma.ClassSessionWhereInput[] = [];
  if (opts.instructorId) or.push({ instructorId: opts.instructorId });
  if (opts.batchId) or.push({ batchId: opts.batchId });
  if (!or.length) return [];
  const sessions = await tx.classSession.findMany({
    where: { status: "SCHEDULED", OR: or, startsAt: { lt: max }, endsAt: { gt: min }, id: { notIn: opts.excludeSessionIds ?? [] } },
    include: { batch: { select: { name: true } } },
  });
  const demos = opts.instructorId
    ? await tx.demoBooking.findMany({
        where: { assignedStaffId: opts.instructorId, sessionId: null, status: { in: ["PENDING", "CONFIRMED", "RESCHEDULED"] }, slotStart: { lt: max }, slotEnd: { gt: min }, id: { notIn: opts.excludeDemoIds ?? [] } },
      })
    : [];
  const unavailable = opts.instructorId
    ? await tx.calendarEvent.findMany({ where: { type: "STAFF_UNAVAILABLE", memberId: opts.instructorId, startsAt: { lt: max }, endsAt: { gt: min } } })
    : [];
  const out: { slot: { startsAt: Date; endsAt: Date }; reason: string }[] = [];
  for (const slot of opts.slots) {
    const overlaps = (a: Date, b: Date) => a < slot.endsAt && b > slot.startsAt;
    const s = sessions.find((x) => overlaps(x.startsAt, x.endsAt));
    if (s) { out.push({ slot, reason: `${s.instructorId === opts.instructorId && s.batchId !== opts.batchId ? "Instructor already teaching" : "Batch already has a class"}: ${s.batch.name}` }); continue; }
    const d = demos.find((x) => overlaps(x.slotStart, x.slotEnd));
    if (d) { out.push({ slot, reason: `Instructor has a demo with ${d.studentName}` }); continue; }
    const u = unavailable.find((x) => overlaps(x.startsAt, x.endsAt));
    if (u) out.push({ slot, reason: `Instructor unavailable: ${u.title}` });
  }
  return out;
}

async function holidayDates(tx: Tx, orgId: string, tz: string, from: string, to: string) {
  const range = localRangeToUtc(from, to, tz);
  const hs = await tx.calendarEvent.findMany({ where: { organisationId: orgId, type: "HOLIDAY", startsAt: { lt: range.lt }, endsAt: { gt: range.gte } } });
  const set = new Set<string>();
  for (const h of hs) {
    const a = localDateStr(h.startsAt, tz);
    const b = localDateStr(new Date(h.endsAt.getTime() - 1), tz);
    for (const d of eachDay(a, b)) set.add(d);
  }
  return set;
}

/**
 * Materialise class sessions for a recurring schedule up to `until` (inclusive).
 * Idempotent: (scheduleId, date) is unique so re-running never duplicates.
 * strict → reject when any generated class conflicts; skip → leave conflicting dates out.
 */
export async function generateSessions(
  tx: Tx,
  org: { id: string; timezone: string },
  schedule: ClassSchedule,
  until: string,
  mode: "strict" | "skip" = "strict",
) {
  const batch = await tx.batch.findUniqueOrThrow({ where: { id: schedule.batchId } });
  if (!schedule.isActive || !["UPCOMING", "ACTIVE"].includes(batch.status)) return { created: 0, skipped: [] as Slot[] };
  const startCandidates = [dayStr(schedule.effectiveFrom), dayStr(batch.startDate)];
  if (schedule.generatedUntil) startCandidates.push(addDaysStr(dayStr(schedule.generatedUntil), 1));
  const from = startCandidates.sort().at(-1)!;
  const endCandidates = [until];
  if (schedule.effectiveUntil) endCandidates.push(dayStr(schedule.effectiveUntil));
  if (batch.endDate) endCandidates.push(dayStr(batch.endDate));
  const to = endCandidates.sort()[0]!;
  if (from > to) return { created: 0, skipped: [] };

  if (schedule.instructorId) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${schedule.instructorId}))`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${schedule.batchId}))`;

  const holidays = await holidayDates(tx, org.id, org.timezone, from, to);
  const existing = new Set(
    (await tx.classSession.findMany({ where: { scheduleId: schedule.id, date: { gte: dateOnly(from), lte: dateOnly(to) } }, select: { date: true } })).map((s) => dayStr(s.date)),
  );
  const slots: Slot[] = [];
  for (const d of eachDay(from, to)) {
    if (!schedule.daysOfWeek.includes(dowOf(d)) || holidays.has(d) || existing.has(d)) continue;
    slots.push({ date: d, startsAt: zonedToUtc(d, schedule.startTime, org.timezone), endsAt: zonedToUtc(d, schedule.endTime, org.timezone) });
  }
  const conflicts = await findConflicts(tx, { instructorId: schedule.instructorId, batchId: schedule.batchId, slots });
  if (conflicts.length && mode === "strict") {
    const list = conflicts.slice(0, 4).map((c) => `${fmtDate(c.slot.startsAt, org.timezone, "EEE d MMM")} — ${c.reason}`).join("; ");
    throw conflict(`Schedule conflicts on ${conflicts.length} date(s): ${list}${conflicts.length > 4 ? "…" : ""}`);
  }
  const bad = new Set(conflicts.map((c) => c.slot.startsAt.getTime()));
  const good = slots.filter((s) => !bad.has(s.startsAt.getTime()));
  const res = await tx.classSession.createMany({
    data: good.map((s) => ({
      organisationId: org.id, batchId: schedule.batchId, scheduleId: schedule.id, instructorId: schedule.instructorId,
      date: dateOnly(s.date), startsAt: s.startsAt, endsAt: s.endsAt,
      location: schedule.location ?? batch.location, meetingUrl: schedule.meetingUrl ?? batch.meetingUrl,
    })),
    skipDuplicates: true,
  });
  await tx.classSchedule.update({ where: { id: schedule.id }, data: { generatedUntil: dateOnly(to) } });
  return { created: res.count, skipped: slots.filter((s) => bad.has(s.startsAt.getTime())) };
}

async function horizonFor(tx: Tx, orgId: string, tz: string) {
  const s = await tx.organisationSettings.findUnique({ where: { organisationId: orgId }, select: { sessionHorizonDays: true } });
  return addDaysStr(todayStr(tz), s?.sessionHorizonDays ?? 90);
}

export async function createSchedule(tx: Tx, ctx: OrgCtx, batchId: string, i: ScheduleInput) {
  const batch = await tx.batch.findFirst({ where: { id: batchId, deletedAt: null } });
  if (!batch) throw notFound("Batch");
  let instructorId = i.instructorId || null;
  if (!instructorId) instructorId = (await tx.batchStaff.findFirst({ where: { batchId, isPrimary: true } }))?.memberId ?? null;
  const schedule = await tx.classSchedule.create({
    data: {
      organisationId: ctx.org.id, batchId, daysOfWeek: [...new Set(i.daysOfWeek)].sort(), startTime: i.startTime, endTime: i.endTime,
      effectiveFrom: dateOnly(i.effectiveFrom), effectiveUntil: i.effectiveUntil ? dateOnly(i.effectiveUntil) : null,
      instructorId, location: i.location || null, meetingUrl: i.meetingUrl || null,
    },
  });
  const r = await generateSessions(tx, ctx.org, schedule, await horizonFor(tx, ctx.org.id, ctx.org.timezone), "strict");
  await audit(tx, ctx.actor, {
    orgId: ctx.org.id, action: "schedule.create", entityType: "class_schedule", entityId: schedule.id,
    summary: `Recurring schedule for ${batch.name}: ${fmtDays(schedule.daysOfWeek)} ${fmtHHmm(i.startTime)}–${fmtHHmm(i.endTime)} (${r.created} classes generated)`,
    after: { daysOfWeek: schedule.daysOfWeek, startTime: i.startTime, endTime: i.endTime },
  });
  return { schedule, created: r.created };
}

export async function addSchedule(ctx: OrgCtx, batchId: string, raw: unknown) {
  assertPerm(ctx, "batches.manage");
  assertWrite(ctx);
  const i = scheduleInputSchema.parse(raw);
  return ctx.db((tx) => createSchedule(tx, ctx, batchId, i), { timeout: 30_000 });
}

/**
 * Change a recurring schedule from a date onwards. Future untouched sessions are removed and regenerated;
 * sessions already cancelled/rescheduled/completed or with attendance are kept as history.
 */
export async function updateSchedule(ctx: OrgCtx, scheduleId: string, raw: unknown) {
  assertPerm(ctx, "batches.manage");
  assertWrite(ctx);
  const i = scheduleInputSchema.parse(raw);
  return ctx.db(async (tx) => {
    const before = await tx.classSchedule.findFirst({ where: { id: scheduleId }, include: { batch: true } });
    if (!before) throw notFound("Schedule");
    const fromStr = [todayStr(ctx.org.timezone), i.effectiveFrom].sort().at(-1)!;
    const removable = await tx.classSession.findMany({
      where: { scheduleId, status: "SCHEDULED", date: { gte: dateOnly(fromStr) }, attendance: { none: {} }, demoBookings: { none: { status: { in: ["PENDING", "CONFIRMED", "RESCHEDULED"] } } } },
      select: { id: true },
    });
    await tx.classSession.deleteMany({ where: { id: { in: removable.map((r) => r.id) } } });
    const updated = await tx.classSchedule.update({
      where: { id: scheduleId },
      data: {
        daysOfWeek: [...new Set(i.daysOfWeek)].sort(), startTime: i.startTime, endTime: i.endTime, effectiveFrom: dateOnly(i.effectiveFrom),
        effectiveUntil: i.effectiveUntil ? dateOnly(i.effectiveUntil) : null, instructorId: i.instructorId || before.instructorId,
        location: i.location || null, meetingUrl: i.meetingUrl || null, generatedUntil: dateOnly(addDaysStr(fromStr, -1)),
      },
    });
    const r = await generateSessions(tx, ctx.org, updated, await horizonFor(tx, ctx.org.id, ctx.org.timezone), "strict");
    await audit(tx, ctx.actor, {
      orgId: ctx.org.id, action: "schedule.update", entityType: "class_schedule", entityId: scheduleId,
      summary: `Updated recurring schedule for ${before.batch.name} from ${fromStr} (${r.created} classes regenerated)`,
      before: { daysOfWeek: before.daysOfWeek, startTime: before.startTime, endTime: before.endTime },
      after: { daysOfWeek: updated.daysOfWeek, startTime: updated.startTime, endTime: updated.endTime },
    });
    return updated;
  }, { timeout: 30_000 });
}

export async function deactivateSchedule(ctx: OrgCtx, scheduleId: string) {
  assertPerm(ctx, "batches.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const s = await tx.classSchedule.findFirst({ where: { id: scheduleId }, include: { batch: true } });
    if (!s) throw notFound("Schedule");
    const today = todayStr(ctx.org.timezone);
    await tx.classSession.deleteMany({ where: { scheduleId, status: "SCHEDULED", date: { gte: dateOnly(today) }, attendance: { none: {} }, demoBookings: { none: {} } } });
    await tx.classSchedule.update({ where: { id: scheduleId }, data: { isActive: false, effectiveUntil: dateOnly(addDaysStr(today, -1)) } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "schedule.deactivate", entityType: "class_schedule", entityId: scheduleId, summary: `Stopped recurring schedule for ${s.batch.name}` });
  });
}

// ───────────── Session-level actions ─────────────

async function loadSession(tx: Tx, id: string) {
  const s = await tx.classSession.findFirst({
    where: { id },
    include: { batch: { include: { service: true, staff: true } }, instructor: { include: { user: true } } },
  });
  if (!s) throw notFound("Class");
  return s;
}

export function canManageSession(ctx: OrgCtx, s: { instructorId: string | null; batch: { staff: { memberId: string }[] } }) {
  if (can(ctx, "sessions.manage_all")) return true;
  if (!can(ctx, "sessions.manage_own") || !ctx.member) return false;
  return s.instructorId === ctx.member.id || s.batch.staff.some((b) => b.memberId === ctx.member!.id);
}

function staffRecipientsFor(tx: Tx, s: { instructorId: string | null; batch: { staff: { memberId: string }[] } }) {
  return memberRecipients(tx, [...new Set([...(s.instructorId ? [s.instructorId] : []), ...s.batch.staff.map((b) => b.memberId)])]);
}

export const cancelSchema = z.object({
  reason: z.string().trim().min(3, "Please give a reason").max(300),
  message: z.string().trim().max(1000).optional().or(z.literal("")),
  replacementPlanned: z.boolean().default(false),
});

/** Cancel ONE class session. The batch and its recurring schedule are untouched. */
export async function cancelSession(ctx: OrgCtx, sessionId: string, raw: unknown) {
  assertWrite(ctx);
  const i = cancelSchema.parse(raw);
  return ctx.db(async (tx) => {
    const s = await loadSession(tx, sessionId);
    if (!canManageSession(ctx, s)) throw forbidden("You can only cancel classes for batches you teach.");
    if (s.status !== "SCHEDULED") throw conflict(`This class is already ${s.status.toLowerCase()}.`);
    if (s.endsAt < new Date()) throw conflict("This class has already ended.");
    const updated = await tx.classSession.update({
      where: { id: s.id },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancelledById: ctx.actor.userId, cancellationReason: i.reason, cancellationMessage: i.message || null, replacementPlanned: i.replacementPlanned },
    });
    // Pending reminders for this class must never go out.
    await tx.notification.updateMany({ where: { relatedId: s.id, templateKey: "class.reminder", status: "QUEUED" }, data: { status: "SKIPPED", lastError: "Class cancelled" } });

    const tz = ctx.org.timezone;
    const vars = {
      batch: s.batch.name, service: s.batch.service.name, date: fmtDate(s.startsAt, tz, "d MMMM"), time: fmtTime(s.startsAt, tz),
      reason: i.reason, org: ctx.org.name,
      replacement: i.replacementPlanned ? "Your organisation will inform you about the replacement class. " : "",
      message: i.message ? `\n\nMessage: ${i.message}` : "",
    };
    const guardians = await orgNotifyGuardians(tx, ctx.org.id);
    const students = await batchAudience(tx, s.batchId, { guardians });
    const demos = await tx.demoBooking.findMany({ where: { sessionId: s.id, status: { in: ["PENDING", "CONFIRMED", "RESCHEDULED"] } } });
    const leads: Recipient[] = demos.map((d) => ({ type: "LEAD", key: d.id, name: d.studentName, email: d.email, phone: d.phone, studentId: d.studentId }));
    const staff = await staffRecipientsFor(tx, s);
    const queued = await notify(tx, {
      orgId: ctx.org.id, templateKey: "class.cancelled", dedupeKey: `session-cancel:${s.id}`, vars,
      recipients: [...students, ...leads, ...staff], related: { type: "class_session", id: s.id },
    });
    await audit(tx, ctx.actor, {
      orgId: ctx.org.id, action: "session.cancel", entityType: "class_session", entityId: s.id,
      summary: `Cancelled ${s.batch.name} class on ${fmtDate(s.startsAt, tz, "d MMM yyyy, h:mm a")}: ${i.reason}`,
      before: { status: s.status }, after: { status: "CANCELLED", reason: i.reason, replacementPlanned: i.replacementPlanned },
      meta: { notified: queued, students: students.filter((r) => r.type === "STUDENT").length },
    });
    return { session: updated, notified: queued, students: students.filter((r) => r.type === "STUDENT").length };
  });
}

export const rescheduleSchema = z
  .object({
    date: ymd,
    startTime: hhmm,
    endTime: hhmm,
    reason: z.string().trim().max(300).optional().or(z.literal("")),
    instructorId: z.string().uuid().optional().or(z.literal("")),
    location: z.string().trim().max(200).optional().or(z.literal("")),
  })
  .refine((v) => v.endTime > v.startTime, { path: ["endTime"], message: "End time must be after start time" });

/**
 * Reschedule ONE class: the original record is kept (status RESCHEDULED) and linked to a new session.
 * Conflicts for the instructor and batch are rejected (also enforced by DB exclusion constraints).
 */
export async function rescheduleSession(ctx: OrgCtx, sessionId: string, raw: unknown) {
  assertWrite(ctx);
  const i = rescheduleSchema.parse(raw);
  return ctx.db(async (tx) => {
    const s = await loadSession(tx, sessionId);
    if (!canManageSession(ctx, s)) throw forbidden("You can only reschedule classes for batches you teach.");
    if (s.status !== "SCHEDULED" && s.status !== "CANCELLED") throw conflict(`A ${s.status.toLowerCase()} class cannot be rescheduled.`);
    if (s.status === "CANCELLED" && (await tx.classSession.findFirst({ where: { rescheduledFromId: s.id } }))) throw conflict("A replacement for this class already exists.");
    const tz = ctx.org.timezone;
    const startsAt = zonedToUtc(i.date, i.startTime, tz);
    const endsAt = zonedToUtc(i.date, i.endTime, tz);
    if (startsAt < new Date()) throw badRequest("The new time must be in the future", { date: "In the past" });
    const instructorId = i.instructorId || s.instructorId;
    if (instructorId) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${instructorId}))`;
    const conflicts = await findConflicts(tx, { instructorId, batchId: s.batchId, slots: [{ startsAt, endsAt }], excludeSessionIds: [s.id] });
    if (conflicts.length) throw conflict(`Schedule conflict: ${conflicts[0]!.reason}`);

    const wasCancelled = s.status === "CANCELLED";
    await tx.classSession.update({
      where: { id: s.id },
      data: wasCancelled
        ? { rescheduleReason: i.reason || null, rescheduledAt: new Date(), rescheduledById: ctx.actor.userId }
        : { status: "RESCHEDULED", rescheduleReason: i.reason || null, rescheduledAt: new Date(), rescheduledById: ctx.actor.userId },
    });
    let created: ClassSession;
    try {
      created = await tx.classSession.create({
        data: {
          organisationId: ctx.org.id, batchId: s.batchId, scheduleId: null, instructorId, date: dateOnly(i.date), startsAt, endsAt,
          location: i.location || s.location, meetingUrl: s.meetingUrl, topic: s.topic, rescheduledFromId: s.id,
        },
      });
    } catch (e) {
      if (isExclusionViolation(e)) throw conflict("Schedule conflict: the instructor or batch already has a class at that time.");
      throw e;
    }
    await tx.notification.updateMany({ where: { relatedId: s.id, templateKey: "class.reminder", status: "QUEUED" }, data: { status: "SKIPPED", lastError: "Class rescheduled" } });
    // Demo attendees follow the class to its new time.
    const demos = await tx.demoBooking.findMany({ where: { sessionId: s.id, status: { in: ["PENDING", "CONFIRMED", "RESCHEDULED"] } } });
    if (demos.length) await tx.demoBooking.updateMany({ where: { id: { in: demos.map((d) => d.id) } }, data: { sessionId: created.id, slotStart: startsAt, slotEnd: endsAt, status: "RESCHEDULED", assignedStaffId: instructorId } });

    const vars = {
      batch: s.batch.name, org: ctx.org.name,
      oldDate: fmtDate(s.startsAt, tz, "d MMMM"), oldTime: fmtTime(s.startsAt, tz),
      newDate: fmtDate(startsAt, tz, "EEEE, d MMMM"), newTime: `${fmtTime(startsAt, tz)}–${fmtTime(endsAt, tz)}`,
      reason: i.reason ? `Reason: ${i.reason}.` : "",
    };
    const guardians = await orgNotifyGuardians(tx, ctx.org.id);
    const students = await batchAudience(tx, s.batchId, { guardians });
    const leads: Recipient[] = demos.map((d) => ({ type: "LEAD", key: d.id, name: d.studentName, email: d.email, phone: d.phone, studentId: d.studentId }));
    const staffIds = new Set([...(instructorId ? [instructorId] : []), ...(s.instructorId ? [s.instructorId] : []), ...s.batch.staff.map((b) => b.memberId)]);
    const staff = await memberRecipients(tx, [...staffIds]);
    const queued = await notify(tx, {
      orgId: ctx.org.id, templateKey: "class.rescheduled", dedupeKey: `session-reschedule:${s.id}:${created.id}`, vars,
      recipients: [...students, ...leads, ...staff], related: { type: "class_session", id: created.id },
    });
    await audit(tx, ctx.actor, {
      orgId: ctx.org.id, action: "session.reschedule", entityType: "class_session", entityId: s.id,
      summary: `Rescheduled ${s.batch.name} class from ${fmtDate(s.startsAt, tz, "d MMM, h:mm a")} to ${fmtDate(startsAt, tz, "d MMM, h:mm a")}`,
      before: { startsAt: s.startsAt, endsAt: s.endsAt, instructorId: s.instructorId, status: s.status },
      after: { sessionId: created.id, startsAt, endsAt, instructorId },
    });
    return { original: s, session: created, notified: queued };
  });
}

export async function completeSession(ctx: OrgCtx, sessionId: string, topic?: string) {
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const s = await loadSession(tx, sessionId);
    if (!canManageSession(ctx, s) && !can(ctx, "attendance.mark")) throw forbidden();
    if (s.status !== "SCHEDULED") throw conflict(`This class is ${s.status.toLowerCase()}.`);
    if (s.startsAt > new Date()) throw conflict("This class hasn't started yet.");
    await tx.classSession.update({ where: { id: s.id }, data: { status: "COMPLETED", completedAt: new Date(), topic: topic || s.topic } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "session.complete", entityType: "class_session", entityId: s.id, summary: `Marked ${s.batch.name} class completed` });
  });
}

// ───────────── Holidays, events & staff availability ─────────────
export const calendarEventSchema = z
  .object({
    type: z.enum(["HOLIDAY", "EVENT", "STAFF_UNAVAILABLE"]),
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().max(1000).optional().or(z.literal("")),
    date: ymd,
    endDate: ymd.optional().or(z.literal("")),
    allDay: z.boolean().default(true),
    startTime: hhmm.optional().or(z.literal("")),
    endTime: hhmm.optional().or(z.literal("")),
    memberId: z.string().uuid().optional().or(z.literal("")),
    cancelClasses: z.boolean().default(false),
    reason: z.string().optional(),
  })
  .refine((v) => v.allDay || (v.startTime && v.endTime && v.endTime > v.startTime), { path: ["endTime"], message: "Set a valid time range" });

export async function createCalendarEvent(ctx: OrgCtx, raw: unknown) {
  assertWrite(ctx);
  const i = calendarEventSchema.parse(raw);
  const own = i.type === "STAFF_UNAVAILABLE" && ctx.member && (!i.memberId || i.memberId === ctx.member.id);
  if (!own) assertPerm(ctx, "calendar.manage");
  const tz = ctx.org.timezone;
  const endDate = i.endDate || i.date;
  const startsAt = i.allDay ? zonedToUtc(i.date, "00:00", tz) : zonedToUtc(i.date, i.startTime!, tz);
  const endsAt = i.allDay ? zonedToUtc(addDaysStr(endDate, 1), "00:00", tz) : zonedToUtc(endDate, i.endTime!, tz);
  const result = await ctx.db(async (tx) => {
    const ev = await tx.calendarEvent.create({
      data: {
        organisationId: ctx.org.id, type: i.type, title: i.title, description: i.description || null, startsAt, endsAt, allDay: i.allDay,
        memberId: i.type === "STAFF_UNAVAILABLE" ? i.memberId || ctx.member?.id || null : null, createdById: ctx.actor.userId,
      },
    });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "calendar.event.create", entityType: "calendar_event", entityId: ev.id, summary: `${i.type === "HOLIDAY" ? "Holiday" : i.type === "EVENT" ? "Event" : "Unavailability"}: ${i.title}` });
    const affected = await tx.classSession.findMany({
      where: { status: "SCHEDULED", startsAt: { lt: endsAt }, endsAt: { gt: startsAt }, ...(i.type === "STAFF_UNAVAILABLE" ? { instructorId: ev.memberId } : {}) },
      select: { id: true },
    });
    return { ev, affected: affected.map((a) => a.id) };
  });
  let cancelled = 0;
  if (i.cancelClasses && i.type !== "EVENT" && result.affected.length) {
    for (const id of result.affected) {
      if (new Date() < endsAt) {
        try { await cancelSession(ctx, id, { reason: i.reason || (i.type === "HOLIDAY" ? `Holiday: ${i.title}` : "Instructor unavailable"), replacementPlanned: i.type !== "HOLIDAY" }); cancelled++; } catch { /* already ended etc. */ }
      }
    }
  }
  return { event: result.ev, affectedClasses: result.affected.length, cancelled };
}

export async function deleteCalendarEvent(ctx: OrgCtx, id: string) {
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const ev = await tx.calendarEvent.findFirst({ where: { id } });
    if (!ev) throw notFound("Event");
    if (!(ev.type === "STAFF_UNAVAILABLE" && ev.memberId === ctx.member?.id)) assertPerm(ctx, "calendar.manage");
    await tx.calendarEvent.delete({ where: { id } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "calendar.event.delete", entityType: "calendar_event", entityId: id, summary: `Removed ${ev.title}` });
  });
}

export async function extendAllSchedules(tx: Tx, org: { id: string; timezone: string }) {
  const until = await horizonFor(tx, org.id, org.timezone);
  const schedules = await tx.classSchedule.findMany({
    where: { organisationId: org.id, isActive: true, OR: [{ generatedUntil: null }, { generatedUntil: { lt: dateOnly(until) } }], batch: { status: { in: ["UPCOMING", "ACTIVE"] }, deletedAt: null } },
  });
  let created = 0;
  for (const s of schedules) created += (await generateSessions(tx, org, s, until, "skip")).created;
  return created;
}
