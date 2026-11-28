import { z } from "zod";
import { audit } from "../audit";
import { assertPerm, assertPlanLimit, assertWrite, type OrgCtx } from "../context";
import { isUniqueViolation, type Tx } from "../db";
import { badRequest, conflict, notFound } from "../errors";
import { slugify, toPaise } from "@/lib/utils";
import { dateOnly, todayStr } from "../tz";
import { createSchedule, scheduleInputSchema } from "./schedule";
import { memberRecipients, notify } from "../notify/enqueue";

const opt = (s: z.ZodTypeAny) => s.optional().or(z.literal("")).transform((v) => (v === "" ? undefined : v));

// ───────────── Services ─────────────
export const serviceSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(3000).optional().or(z.literal("")),
  category: z.string().trim().max(60).optional().or(z.literal("")),
  durationValue: opt(z.coerce.number().int().min(1).max(1000)),
  durationUnit: z.enum(["WEEKS", "MONTHS", "HOURS", "SESSIONS"]).optional().or(z.literal("")),
  imageUrl: z.string().trim().max(500).optional().or(z.literal("")),
  priceFrom: opt(z.coerce.number().min(0).max(10_000_000)),
  pricingNote: z.string().trim().max(200).optional().or(z.literal("")),
  demoAvailable: z.boolean().default(true),
  status: z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]).default("ACTIVE"),
});

export async function upsertService(ctx: OrgCtx, id: string | null, raw: unknown) {
  assertPerm(ctx, "services.manage");
  assertWrite(ctx);
  const i = serviceSchema.parse(raw);
  const data = {
    name: i.name, description: i.description || null, category: i.category || null,
    durationValue: (i.durationValue as number | undefined) ?? null, durationUnit: i.durationUnit || null,
    imageUrl: i.imageUrl || null, priceFrom: i.priceFrom != null ? toPaise(i.priceFrom as number) : null,
    pricingNote: i.pricingNote || null, demoAvailable: i.demoAvailable, status: i.status,
  };
  return ctx.db(async (tx) => {
    if (id) {
      const before = await tx.service.findFirst({ where: { id, deletedAt: null } });
      if (!before) throw notFound("Service");
      const s = await tx.service.update({ where: { id }, data });
      await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "service.update", entityType: "service", entityId: id, summary: `Updated service ${s.name}`, before: { status: before.status, name: before.name }, after: { status: s.status, name: s.name } });
      return s;
    }
    const base = slugify(i.name) || "service";
    let slug = base;
    for (let n = 2; await tx.service.findFirst({ where: { organisationId: ctx.org.id, slug }, select: { id: true } }); n++) slug = `${base}-${n}`;
    const s = await tx.service.create({ data: { ...data, organisationId: ctx.org.id, slug } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "service.create", entityType: "service", entityId: s.id, summary: `Created service ${s.name}` });
    return s;
  });
}

export async function archiveService(ctx: OrgCtx, id: string) {
  assertPerm(ctx, "services.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const s = await tx.service.findFirst({ where: { id, deletedAt: null }, include: { batches: { where: { status: { in: ["ACTIVE", "UPCOMING"] }, deletedAt: null }, select: { id: true } } } });
    if (!s) throw notFound("Service");
    if (s.batches.length) throw conflict(`This service has ${s.batches.length} active/upcoming batch(es). Complete or archive them first.`);
    await tx.service.update({ where: { id }, data: { status: "ARCHIVED" } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "service.archive", entityType: "service", entityId: id, summary: `Archived service ${s.name}` });
  });
}

// ───────────── Batches ─────────────
export const batchSchema = z
  .object({
    serviceId: z.string().uuid("Choose a service"),
    name: z.string().trim().min(2).max(100),
    code: z.string().trim().max(30).optional().or(z.literal("")),
    description: z.string().trim().max(2000).optional().or(z.literal("")),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Required"),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
    capacity: z.coerce.number().int().min(1).max(10000),
    fee: z.coerce.number().min(0).max(10_000_000),
    feePlanId: z.string().uuid().optional().or(z.literal("")),
    deliveryMode: z.enum(["OFFLINE", "ONLINE", "HYBRID"]),
    location: z.string().trim().max(200).optional().or(z.literal("")),
    meetingUrl: z.string().trim().url().max(500).optional().or(z.literal("")),
    demoAvailable: z.boolean().default(true),
    demoSeatsPerSession: z.coerce.number().int().min(0).max(50).default(2),
    status: z.enum(["UPCOMING", "ACTIVE", "COMPLETED", "CANCELLED", "ARCHIVED"]).default("UPCOMING"),
    primaryInstructorId: z.string().uuid().optional().or(z.literal("")),
    // Optional initial recurring schedule (create only)
    scheduleDays: z.array(z.number().int().min(0).max(6)).optional(),
    scheduleStart: z.string().optional().or(z.literal("")),
    scheduleEnd: z.string().optional().or(z.literal("")),
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, { path: ["endDate"], message: "End date must be after start date" })
  .refine((v) => v.deliveryMode === "OFFLINE" || !!v.meetingUrl || true, {});

export async function upsertBatch(ctx: OrgCtx, id: string | null, raw: unknown) {
  assertPerm(ctx, "batches.manage");
  assertWrite(ctx);
  const i = batchSchema.parse(raw);
  const data = {
    serviceId: i.serviceId, name: i.name, code: i.code || null, description: i.description || null,
    startDate: dateOnly(i.startDate), endDate: i.endDate ? dateOnly(i.endDate) : null, capacity: i.capacity,
    fee: toPaise(i.fee), feePlanId: i.feePlanId || null, deliveryMode: i.deliveryMode, location: i.location || null,
    meetingUrl: i.meetingUrl || null, demoAvailable: i.demoAvailable, demoSeatsPerSession: i.demoSeatsPerSession, status: i.status,
  };
  return ctx.db(async (tx) => {
    const service = await tx.service.findFirst({ where: { id: i.serviceId, deletedAt: null } });
    if (!service) throw badRequest("Service not found", { serviceId: "Invalid" });
    if (id) {
      const before = await tx.batch.findFirst({ where: { id, deletedAt: null }, include: { _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } } });
      if (!before) throw notFound("Batch");
      if (i.capacity < before._count.enrolments) throw badRequest(`Capacity cannot be below the ${before._count.enrolments} enrolled students`, { capacity: "Too low" });
      const b = await tx.batch.update({ where: { id }, data });
      if (i.primaryInstructorId) await setBatchStaff(tx, ctx, id, i.primaryInstructorId, true);
      await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "batch.update", entityType: "batch", entityId: id, summary: `Updated batch ${b.name}`, before: { status: before.status, capacity: before.capacity, fee: before.fee }, after: { status: b.status, capacity: b.capacity, fee: b.fee } });
      return b;
    }
    await assertPlanLimit(tx, ctx, "batches");
    const b = await tx.batch.create({ data: { ...data, organisationId: ctx.org.id } });
    if (i.primaryInstructorId) await setBatchStaff(tx, ctx, b.id, i.primaryInstructorId, true);
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "batch.create", entityType: "batch", entityId: b.id, summary: `Created batch ${b.name} (${service.name})` });
    if (i.scheduleDays?.length && i.scheduleStart && i.scheduleEnd) {
      await createSchedule(tx, ctx, b.id, scheduleInputSchema.parse({
        daysOfWeek: i.scheduleDays, startTime: i.scheduleStart, endTime: i.scheduleEnd,
        effectiveFrom: i.startDate, effectiveUntil: i.endDate || "", instructorId: i.primaryInstructorId || "",
      }));
    }
    return b;
  }, { timeout: 30_000 });
}

export async function setBatchStatus(ctx: OrgCtx, id: string, status: "UPCOMING" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "ARCHIVED") {
  assertPerm(ctx, "batches.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const b = await tx.batch.findFirst({ where: { id, deletedAt: null } });
    if (!b) throw notFound("Batch");
    await tx.batch.update({ where: { id }, data: { status } });
    if (status === "CANCELLED" || status === "ARCHIVED" || status === "COMPLETED") {
      // Ending a batch stops future classes; the history of past classes is preserved.
      const today = todayStr(ctx.org.timezone);
      await tx.classSchedule.updateMany({ where: { batchId: id }, data: { isActive: false } });
      if (status !== "COMPLETED") {
        await tx.classSession.updateMany({ where: { batchId: id, status: "SCHEDULED", date: { gte: dateOnly(today) } }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelledById: ctx.actor.userId, cancellationReason: `Batch ${status.toLowerCase()}` } });
      }
    }
    if (status === "ACTIVE") {
      await tx.student.updateMany({ where: { status: "ENROLLED", enrolments: { some: { batchId: id, status: "ACTIVE" } } }, data: { status: "ACTIVE" } });
    }
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "batch.status", entityType: "batch", entityId: id, summary: `Batch ${b.name}: ${b.status} → ${status}`, before: { status: b.status }, after: { status } });
  });
}

async function setBatchStaff(tx: Tx, ctx: OrgCtx, batchId: string, memberId: string, isPrimary: boolean) {
  const m = await tx.organisationMember.findFirst({ where: { id: memberId, status: "ACTIVE" } });
  if (!m) throw badRequest("Staff member not found or inactive");
  if (isPrimary) await tx.batchStaff.updateMany({ where: { batchId, isPrimary: true, memberId: { not: memberId } }, data: { isPrimary: false } });
  await tx.batchStaff.upsert({
    where: { batchId_memberId: { batchId, memberId } },
    update: { isPrimary },
    create: { organisationId: ctx.org.id, batchId, memberId, isPrimary },
  });
}

export async function assignStaffToBatch(ctx: OrgCtx, batchId: string, memberId: string, isPrimary: boolean) {
  assertPerm(ctx, "batches.manage", "staff.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const b = await tx.batch.findFirst({ where: { id: batchId, deletedAt: null } });
    if (!b) throw notFound("Batch");
    await setBatchStaff(tx, ctx, batchId, memberId, isPrimary);
    await notify(tx, {
      orgId: ctx.org.id, templateKey: "staff.assigned", channels: ["EMAIL", "IN_APP"], dedupeKey: `assign:${batchId}:${memberId}:${isPrimary}:${Date.now()}`,
      vars: { title: `You've been assigned to ${b.name}`, message: `You are now ${isPrimary ? "the primary instructor" : "a staff member"} for the batch ${b.name}.` },
      recipients: await memberRecipients(tx, [memberId]), related: { type: "batch", id: batchId },
    });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "batch.staff.assign", entityType: "batch", entityId: batchId, summary: `Assigned staff to ${b.name}${isPrimary ? " (primary)" : ""}`, meta: { memberId, isPrimary } });
  });
}

export async function removeStaffFromBatch(ctx: OrgCtx, batchId: string, memberId: string) {
  assertPerm(ctx, "batches.manage", "staff.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    await tx.batchStaff.deleteMany({ where: { batchId, memberId } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "batch.staff.remove", entityType: "batch", entityId: batchId, summary: "Removed staff from batch", meta: { memberId } });
  });
}

// ───────────── Fee plans ─────────────
export const feePlanSchema = z.object({
  name: z.string().trim().min(2).max(80),
  type: z.enum(["ONE_TIME", "MONTHLY", "QUARTERLY", "CUSTOM"]),
  instalmentCount: z.coerce.number().int().min(1).max(60),
  registrationFee: z.coerce.number().min(0).max(1_000_000),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  isActive: z.boolean().default(true),
});

export async function upsertFeePlan(ctx: OrgCtx, id: string | null, raw: unknown) {
  assertPerm(ctx, "fees.manage");
  assertWrite(ctx);
  const i = feePlanSchema.parse(raw);
  const data = { name: i.name, type: i.type, instalmentCount: i.type === "ONE_TIME" ? 1 : i.instalmentCount, registrationFee: toPaise(i.registrationFee), description: i.description || null, isActive: i.isActive };
  return ctx.db(async (tx) => {
    const p = id ? await tx.feePlan.update({ where: { id }, data }) : await tx.feePlan.create({ data: { ...data, organisationId: ctx.org.id } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: id ? "feeplan.update" : "feeplan.create", entityType: "fee_plan", entityId: p.id, summary: `${id ? "Updated" : "Created"} fee plan ${p.name}` });
    return p;
  });
}

// ───────────── Organisation profile & settings ─────────────
export const orgProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  tagline: z.string().trim().max(160).optional().or(z.literal("")),
  description: z.string().trim().max(4000).optional().or(z.literal("")),
  logoUrl: z.string().trim().max(500).optional().or(z.literal("")),
  coverUrl: z.string().trim().max(500).optional().or(z.literal("")),
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  website: z.string().trim().url().max(200).optional().or(z.literal("")),
  addressLine1: z.string().trim().max(200).optional().or(z.literal("")),
  addressLine2: z.string().trim().max(200).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  postalCode: z.string().trim().max(12).optional().or(z.literal("")),
  timezone: z.string().trim().min(3).max(60),
  offersOnline: z.boolean(),
  offersOffline: z.boolean(),
});

export async function updateOrgProfile(ctx: OrgCtx, raw: unknown) {
  assertPerm(ctx, "org.settings");
  assertWrite(ctx);
  const i = orgProfileSchema.parse(raw);
  try { new Intl.DateTimeFormat("en", { timeZone: i.timezone }); } catch { throw badRequest("Unknown timezone", { timezone: "Invalid" }); }
  const data = Object.fromEntries(Object.entries(i).map(([k, v]) => [k, v === "" ? null : v]));
  return ctx.db(async (tx) => {
    const org = await tx.organisation.update({ where: { id: ctx.org.id }, data: data as never });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "organisation.profile", entityType: "organisation", entityId: ctx.org.id, summary: "Updated organisation profile" });
    return org;
  });
}

export const orgSettingsSchema = z.object({
  classReminderOffsets: z.array(z.coerce.number().int().min(5).max(10080)).max(5),
  feeReminderDaysBefore: z.array(z.coerce.number().int().min(1).max(60)).max(5),
  feeDueTodayReminder: z.boolean(),
  overdueReminderIntervalDays: z.coerce.number().int().min(0).max(60),
  reminderChannels: z.array(z.enum(["EMAIL", "SMS", "WHATSAPP", "IN_APP"])).min(1),
  notifyGuardians: z.boolean(),
  lateFeeAmount: z.coerce.number().min(0).max(100_000),
  lateFeeGraceDays: z.coerce.number().int().min(0).max(90),
  invoicePrefix: z.string().trim().min(1).max(10).regex(/^[A-Z0-9-]+$/i),
  receiptPrefix: z.string().trim().min(1).max(10).regex(/^[A-Z0-9-]+$/i),
  demoBookingEnabled: z.boolean(),
  demoLeadDays: z.coerce.number().int().min(1).max(60),
  publicProfileEnabled: z.boolean(),
  sessionHorizonDays: z.coerce.number().int().min(14).max(365),
});

export async function updateOrgSettings(ctx: OrgCtx, raw: unknown) {
  assertPerm(ctx, "org.settings", "notifications.templates");
  assertWrite(ctx);
  const i = orgSettingsSchema.parse(raw);
  return ctx.db(async (tx) => {
    const before = await tx.organisationSettings.findUnique({ where: { organisationId: ctx.org.id } });
    const s = await tx.organisationSettings.update({
      where: { organisationId: ctx.org.id },
      data: { ...i, lateFeeAmount: toPaise(i.lateFeeAmount), classReminderOffsets: [...new Set(i.classReminderOffsets)].sort((a, b) => b - a), feeReminderDaysBefore: [...new Set(i.feeReminderDaysBefore)].sort((a, b) => b - a), reminderChannels: [...new Set([...i.reminderChannels])] },
    });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "settings.update", entityType: "organisation_settings", entityId: ctx.org.id, summary: "Updated organisation settings", before, after: s });
    return s;
  });
}

export { isUniqueViolation };
