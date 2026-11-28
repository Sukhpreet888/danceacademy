import { z } from "zod";
import { audit } from "../audit";
import { assertPerm, assertWrite, buildOrgCtx, can, SYSTEM_ACTOR, type OrgCtx } from "../context";
import { asPlatform, isExclusionViolation, isUniqueViolation, type Tx } from "../db";
import { badRequest, conflict, forbidden, notFound } from "../errors";
import { rateLimit } from "../rate-limit";
import { shortRef } from "../crypto";
import { memberRecipients, notify, staffWithPermission, type Recipient } from "../notify/enqueue";
import { addDaysStr, localRangeToUtc, todayStr, zonedToUtc } from "../tz";
import { findConflicts } from "./schedule";
import { createStudentTx, enrolSchema, enrolStudentTx } from "./students";
import { fmtDate, fmtTime } from "@/lib/utils";

const ACTIVE = ["PENDING", "CONFIRMED", "RESCHEDULED"] as const;

export interface DemoSlot {
  sessionId: string;
  startsAt: Date;
  endsAt: Date;
  seatsLeft: number;
}

/** Bookable demo slots = upcoming scheduled classes of the batch with free demo seats and batch capacity. */
export async function demoSlotsTx(tx: Tx, org: { id: string; timezone: string }, batchId: string) {
  const settings = await tx.organisationSettings.findUnique({ where: { organisationId: org.id } });
  const batch = await tx.batch.findFirst({
    where: { id: batchId, deletedAt: null, demoAvailable: true, status: { in: ["UPCOMING", "ACTIVE"] }, service: { demoAvailable: true, status: "ACTIVE" } },
    include: { _count: { select: { enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } } } } } },
  });
  if (!batch || !settings?.demoBookingEnabled) return [];
  const today = todayStr(org.timezone);
  const range = localRangeToUtc(today, addDaysStr(today, settings.demoLeadDays), org.timezone);
  const earliest = new Date(Date.now() + 2 * 3_600_000); // at least 2h notice
  const sessions = await tx.classSession.findMany({
    where: { batchId, status: "SCHEDULED", startsAt: { gte: earliest > range.gte ? earliest : range.gte, lt: range.lt } },
    include: { _count: { select: { demoBookings: { where: { status: { in: [...ACTIVE] } } } } } },
    orderBy: { startsAt: "asc" },
    take: 40,
  });
  const out: DemoSlot[] = [];
  for (const s of sessions) {
    const seatsLeft = Math.min(batch.demoSeatsPerSession - s._count.demoBookings, batch.capacity - batch._count.enrolments - s._count.demoBookings);
    if (seatsLeft > 0) out.push({ sessionId: s.id, startsAt: s.startsAt, endsAt: s.endsAt, seatsLeft });
  }
  return out;
}

export const publicBookingSchema = z.object({
  batchId: z.string().uuid(),
  sessionId: z.string().uuid("Choose a date & time"),
  studentName: z.string().trim().min(2, "Enter the student's name").max(100),
  guardianName: z.string().trim().max(100).optional().or(z.literal("")),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid phone number"),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  message: z.string().trim().max(1000).optional().or(z.literal("")),
  website: z.string().max(0).optional(), // honeypot
});

const normPhone = (p: string) => p.replace(/[^\d+]/g, "");

/** Public demo booking (no login). Rate-limited, capacity-checked under a row lock, de-duplicated. */
export async function createPublicDemoBooking(orgSlug: string, raw: unknown, meta: { ip?: string }) {
  const i = publicBookingSchema.parse(raw);
  if (i.website) throw badRequest("Invalid submission");
  const phone = normPhone(i.phone);
  await rateLimit(`demo:ip:${meta.ip ?? "unknown"}`, 10, 60 * 60);
  await rateLimit(`demo:phone:${phone}`, 5, 24 * 60 * 60);
  const org = await asPlatform((tx) => tx.organisation.findFirst({ where: { slug: orgSlug, status: "ACTIVE", deletedAt: null } }));
  if (!org) throw notFound("Organisation");
  const ctx = await buildOrgCtx({ id: org.id }, { ...SYSTEM_ACTOR, name: "Public booking", ip: meta.ip }, { system: true });
  return ctx.db(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM class_sessions WHERE id = ${i.sessionId}::uuid AND "batchId" = ${i.batchId}::uuid FOR UPDATE`;
    if (!locked.length) throw badRequest("That time slot is no longer available", { sessionId: "Unavailable" });
    const slots = await demoSlotsTx(tx, ctx.org, i.batchId);
    const slot = slots.find((s) => s.sessionId === i.sessionId);
    if (!slot) throw conflict("Sorry — that slot just filled up. Please pick another time.");
    const session = await tx.classSession.findUniqueOrThrow({ where: { id: i.sessionId }, include: { batch: { include: { service: true, staff: true } } } });
    const assignedStaffId = session.instructorId ?? session.batch.staff.find((s) => s.isPrimary)?.memberId ?? null;

    // Link to an existing student/lead with the same phone, or create a lead record.
    let student = await tx.student.findFirst({ where: { phone, deletedAt: null, fullName: { equals: i.studentName, mode: "insensitive" } } });
    if (!student) {
      student = await createStudentTx(tx, ctx, {
        fullName: i.studentName, phone, email: i.email || "", guardianName: i.guardianName || "", guardianPhone: i.guardianName ? phone : "",
      } as never, "DEMO_REQUESTED");
    }
    let booking;
    try {
      booking = await tx.demoBooking.create({
        data: {
          organisationId: org.id, serviceId: session.batch.serviceId, batchId: session.batchId, sessionId: session.id, assignedStaffId,
          studentId: student.id, reference: shortRef("DM"), studentName: i.studentName, guardianName: i.guardianName || null, phone,
          email: i.email || null, message: i.message || null, slotStart: session.startsAt, slotEnd: session.endsAt, status: "PENDING", source: "PUBLIC", ip: meta.ip,
        },
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("You already have an upcoming demo booked for this batch. We'll be in touch!");
      throw e;
    }
    await notifyBooking(tx, ctx, booking.id, "new");
    await audit(tx, ctx.actor, { orgId: org.id, action: "demo.book", entityType: "demo_booking", entityId: booking.id, summary: `Demo booked by ${i.studentName} for ${session.batch.name} on ${fmtDate(session.startsAt, org.timezone, "d MMM, h:mm a")}` });
    return { booking, org, session };
  });
}

async function notifyBooking(tx: Tx, ctx: OrgCtx, id: string, kind: "new" | "confirmed" | "rescheduled" | "cancelled") {
  const b = await tx.demoBooking.findUniqueOrThrow({ where: { id }, include: { batch: true, service: true, session: true } });
  const tz = ctx.org.timezone;
  const lead: Recipient = { type: "LEAD", key: b.id, name: b.studentName, email: b.email, phone: b.phone, studentId: b.studentId };
  const where = b.batch.deliveryMode === "ONLINE" ? (b.session?.meetingUrl ?? b.batch.meetingUrl ? `Join online: ${b.session?.meetingUrl ?? b.batch.meetingUrl}` : "Online class") : b.session?.location ?? b.batch.location ? `Venue: ${b.session?.location ?? b.batch.location}` : "";
  const vars = { service: b.service.name, batch: b.batch.name, date: fmtDate(b.slotStart, tz, "EEE, d MMM"), time: fmtTime(b.slotStart, tz), ref: b.reference, where, org: ctx.org.name, reason: b.cancelReason ? `Reason: ${b.cancelReason}` : "" };
  const stamp = b.updatedAt.getTime();
  if (kind === "new") {
    await notify(tx, { orgId: ctx.org.id, templateKey: "demo.booking.received", dedupeKey: `demo-new-lead:${b.id}`, vars, recipients: [lead], related: { type: "demo_booking", id: b.id } });
    const staff = await staffWithPermission(tx, ctx.org.id, "demos.manage");
    const assigned = b.assignedStaffId ? await memberRecipients(tx, [b.assignedStaffId]) : [];
    const all = [...new Map([...staff, ...assigned].map((r) => [r.key, r])).values()];
    await notify(tx, { orgId: ctx.org.id, templateKey: "demo.booking.new", channels: ["EMAIL", "IN_APP"], dedupeKey: `demo-new-staff:${b.id}`, vars: { ...vars, student: b.studentName, phone: b.phone }, recipients: all, related: { type: "demo_booking", id: b.id } });
    // Schedule a reminder 24h before (or ASAP if sooner); skipped automatically if the demo is no longer active.
    const remindAt = new Date(Math.max(Date.now(), b.slotStart.getTime() - 24 * 3_600_000));
    await notify(tx, { orgId: ctx.org.id, templateKey: "demo.reminder", dedupeKey: `demo-reminder:${b.id}:${b.slotStart.getTime()}`, vars: { ...vars, when: "tomorrow" }, recipients: [lead], related: { type: "demo_booking", id: b.id }, sendAt: remindAt, channels: (await tx.organisationSettings.findUnique({ where: { organisationId: ctx.org.id } }))?.reminderChannels.filter((c) => c !== "IN_APP") });
    return;
  }
  const key = kind === "confirmed" ? "demo.confirmed" : kind === "rescheduled" ? "demo.rescheduled" : "demo.cancelled";
  await notify(tx, { orgId: ctx.org.id, templateKey: key, dedupeKey: `demo-${kind}:${b.id}:${stamp}`, vars, recipients: [lead], related: { type: "demo_booking", id: b.id } });
  if (b.assignedStaffId && kind !== "confirmed") {
    await notify(tx, {
      orgId: ctx.org.id, templateKey: "staff.assigned", channels: ["IN_APP", "EMAIL"], dedupeKey: `demo-${kind}-staff:${b.id}:${stamp}`,
      vars: { title: `Demo ${kind}: ${b.studentName}`, message: `${b.studentName}'s demo for ${b.batch.name} is now ${kind} — ${vars.date} ${vars.time}.` },
      recipients: await memberRecipients(tx, [b.assignedStaffId]), related: { type: "demo_booking", id: b.id },
    });
  }
  if (kind === "rescheduled") {
    const remindAt = new Date(Math.max(Date.now(), b.slotStart.getTime() - 24 * 3_600_000));
    await notify(tx, { orgId: ctx.org.id, templateKey: "demo.reminder", dedupeKey: `demo-reminder:${b.id}:${b.slotStart.getTime()}`, vars: { ...vars, when: "coming up" }, recipients: [lead], related: { type: "demo_booking", id: b.id }, sendAt: remindAt, channels: ["EMAIL", "SMS", "WHATSAPP"] });
  }
}

async function loadDemo(tx: Tx, ctx: OrgCtx, id: string) {
  const b = await tx.demoBooking.findFirst({ where: { id }, include: { batch: true } });
  if (!b) throw notFound("Demo booking");
  const own = ctx.member && b.assignedStaffId === ctx.member.id;
  if (!can(ctx, "demos.manage") && !own) throw forbidden();
  return b;
}

export async function confirmDemo(ctx: OrgCtx, id: string) {
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const b = await loadDemo(tx, ctx, id);
    if (!["PENDING", "RESCHEDULED"].includes(b.status)) throw conflict(`This demo is ${b.status.toLowerCase()}.`);
    await tx.demoBooking.update({ where: { id }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
    if (b.studentId) await tx.student.updateMany({ where: { id: b.studentId, status: { in: ["DEMO_REQUESTED"] } }, data: { status: "DEMO_SCHEDULED" } });
    await notifyBooking(tx, ctx, id, "confirmed");
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "demo.confirm", entityType: "demo_booking", entityId: id, summary: `Confirmed demo for ${b.studentName}`, before: { status: b.status }, after: { status: "CONFIRMED" } });
  });
}

export const demoRescheduleSchema = z.union([
  z.object({ mode: z.literal("session"), sessionId: z.string().uuid() }),
  z.object({ mode: z.literal("custom"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), startTime: z.string().regex(/^\d{2}:\d{2}$/), endTime: z.string().regex(/^\d{2}:\d{2}$/), staffId: z.string().uuid().optional().or(z.literal("")) }),
]);

/** Move a demo to another class of the batch, or a 1:1 custom slot (staff double-booking prevented). */
export async function rescheduleDemo(ctx: OrgCtx, id: string, raw: unknown) {
  assertWrite(ctx);
  const i = demoRescheduleSchema.parse(raw);
  return ctx.db(async (tx) => {
    const b = await loadDemo(tx, ctx, id);
    if (!ACTIVE.includes(b.status as never)) throw conflict(`This demo is ${b.status.toLowerCase()}.`);
    let data;
    if (i.mode === "session") {
      await tx.$queryRaw`SELECT id FROM class_sessions WHERE id = ${i.sessionId}::uuid FOR UPDATE`;
      const slots = await demoSlotsTx(tx, ctx.org, b.batchId);
      const slot = slots.find((s) => s.sessionId === i.sessionId);
      const sameSlot = b.sessionId === i.sessionId;
      if (!slot && !sameSlot) throw conflict("That class has no demo seats left.");
      const s = await tx.classSession.findUniqueOrThrow({ where: { id: i.sessionId } });
      data = { sessionId: s.id, slotStart: s.startsAt, slotEnd: s.endsAt, assignedStaffId: s.instructorId ?? b.assignedStaffId };
    } else {
      if (i.endTime <= i.startTime) throw badRequest("End time must be after start time");
      const slotStart = zonedToUtc(i.date, i.startTime, ctx.org.timezone);
      const slotEnd = zonedToUtc(i.date, i.endTime, ctx.org.timezone);
      if (slotStart < new Date()) throw badRequest("Pick a future time");
      const staffId = i.staffId || b.assignedStaffId;
      if (!staffId) throw badRequest("Assign a staff member for a custom demo slot", { staffId: "Required" });
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${staffId}))`;
      const c = await findConflicts(tx, { instructorId: staffId, slots: [{ startsAt: slotStart, endsAt: slotEnd }], excludeDemoIds: [b.id] });
      if (c.length) throw conflict(`Staff is not available: ${c[0]!.reason}`);
      data = { sessionId: null, slotStart, slotEnd, assignedStaffId: staffId };
    }
    try {
      await tx.demoBooking.update({ where: { id }, data: { ...data, status: "RESCHEDULED" } });
    } catch (e) {
      if (isExclusionViolation(e)) throw conflict("That staff member already has a demo at this time.");
      throw e;
    }
    await notifyBooking(tx, ctx, id, "rescheduled");
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "demo.reschedule", entityType: "demo_booking", entityId: id, summary: `Rescheduled demo for ${b.studentName} to ${fmtDate(data.slotStart, ctx.org.timezone, "d MMM, h:mm a")}`, before: { slotStart: b.slotStart, sessionId: b.sessionId }, after: data });
  });
}

export async function setDemoOutcome(ctx: OrgCtx, id: string, outcome: "COMPLETED" | "NO_SHOW" | "CANCELLED", reason?: string) {
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const b = await loadDemo(tx, ctx, id);
    if (!ACTIVE.includes(b.status as never)) throw conflict(`This demo is already ${b.status.toLowerCase()}.`);
    if (outcome !== "CANCELLED" && b.slotStart > new Date()) throw conflict("You can mark attendance once the demo has started.");
    await tx.demoBooking.update({
      where: { id },
      data: { status: outcome, ...(outcome === "COMPLETED" ? { completedAt: new Date() } : {}), ...(outcome === "CANCELLED" ? { cancelledAt: new Date(), cancelReason: reason ?? null } : {}) },
    });
    if (b.studentId && outcome === "COMPLETED") await tx.student.updateMany({ where: { id: b.studentId, status: { in: ["DEMO_REQUESTED", "DEMO_SCHEDULED"] } }, data: { status: "DEMO_ATTENDED" } });
    if (outcome === "CANCELLED") await notifyBooking(tx, ctx, id, "cancelled");
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: `demo.${outcome.toLowerCase()}`, entityType: "demo_booking", entityId: id, summary: `Demo for ${b.studentName}: ${outcome === "COMPLETED" ? "attended" : outcome === "NO_SHOW" ? "no-show" : "cancelled"}`, before: { status: b.status }, after: { status: outcome } });
  });
}

/** Convert an attended demo into a real enrolment (with fee invoices). */
export async function convertDemo(ctx: OrgCtx, id: string, raw: unknown) {
  assertPerm(ctx, "students.manage", "demos.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const b = await tx.demoBooking.findFirst({ where: { id } });
    if (!b) throw notFound("Demo booking");
    if (b.convertedEnrolmentId) throw conflict("This demo has already been converted.");
    if (!["COMPLETED", "CONFIRMED", "RESCHEDULED", "PENDING"].includes(b.status)) throw conflict(`A ${b.status.toLowerCase().replace("_", "-")} demo can't be converted.`);
    let studentId = b.studentId;
    if (!studentId) {
      const s = await createStudentTx(tx, ctx, { fullName: b.studentName, phone: b.phone, email: b.email ?? "", guardianName: b.guardianName ?? "" } as never, "ENROLLED");
      studentId = s.id;
    }
    const input = enrolSchema.parse({ ...(raw as object), studentId });
    const enrolment = await enrolStudentTx(tx, ctx, input, b.id);
    await tx.demoBooking.update({ where: { id }, data: { convertedEnrolmentId: enrolment.id, status: b.status === "COMPLETED" ? "COMPLETED" : "COMPLETED", completedAt: b.completedAt ?? new Date() } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "demo.convert", entityType: "demo_booking", entityId: id, summary: `Converted demo of ${b.studentName} into an enrolment`, after: { enrolmentId: enrolment.id } });
    return { enrolment, studentId };
  }, { timeout: 30_000 });
}

/** Staff-entered booking (walk-in / phone) using the same rules as public bookings. */
export async function createStaffDemoBooking(ctx: OrgCtx, raw: unknown) {
  assertPerm(ctx, "demos.manage");
  assertWrite(ctx);
  const i = publicBookingSchema.parse(raw);
  return ctx.db(async (tx) => {
    await tx.$queryRaw`SELECT id FROM class_sessions WHERE id = ${i.sessionId}::uuid FOR UPDATE`;
    const slots = await demoSlotsTx(tx, ctx.org, i.batchId);
    if (!slots.find((s) => s.sessionId === i.sessionId)) throw conflict("That class has no demo seats left.");
    const session = await tx.classSession.findUniqueOrThrow({ where: { id: i.sessionId }, include: { batch: { include: { staff: true } } } });
    const phone = normPhone(i.phone);
    let student = await tx.student.findFirst({ where: { phone, deletedAt: null, fullName: { equals: i.studentName, mode: "insensitive" } } });
    if (!student) student = await createStudentTx(tx, ctx, { fullName: i.studentName, phone, email: i.email || "", guardianName: i.guardianName || "" } as never, "DEMO_REQUESTED");
    try {
      const booking = await tx.demoBooking.create({
        data: {
          organisationId: ctx.org.id, serviceId: session.batch.serviceId, batchId: session.batchId, sessionId: session.id,
          assignedStaffId: session.instructorId ?? session.batch.staff.find((s) => s.isPrimary)?.memberId ?? null, studentId: student.id,
          reference: shortRef("DM"), studentName: i.studentName, guardianName: i.guardianName || null, phone, email: i.email || null,
          message: i.message || null, slotStart: session.startsAt, slotEnd: session.endsAt, status: "CONFIRMED", confirmedAt: new Date(), source: "STAFF",
        },
      });
      await tx.student.updateMany({ where: { id: student.id, status: "DEMO_REQUESTED" }, data: { status: "DEMO_SCHEDULED" } });
      await notifyBooking(tx, ctx, booking.id, "confirmed");
      await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "demo.book", entityType: "demo_booking", entityId: booking.id, summary: `Staff booked demo for ${i.studentName}` });
      return booking;
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("This person already has an active demo for this batch.");
      throw e;
    }
  });
}
