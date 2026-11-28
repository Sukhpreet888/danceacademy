import { z } from "zod";
import type { OrgStatus } from "@prisma/client";
import { asPlatform, isUniqueViolation, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, badRequest, forbidden, notFound } from "../errors";
import type { Actor } from "../context";
import { SYSTEM_ROLES, PERMISSIONS } from "@/lib/permissions";
import { hashPassword, createToken } from "../crypto";
import { notify } from "../notify/enqueue";
import { slugify } from "@/lib/utils";

export const RESERVED_SLUGS = new Set(["admin", "api", "app", "login", "register", "demo", "organisation", "portal", "o", "www", "support", "invite", "reset-password", "forgot-password"]);

export function assertSuperAdmin(actor: Actor) {
  if (!actor.isSuperAdmin) throw forbidden("Super Admin access required");
}

export async function ensurePermissionCatalogue(tx: Tx) {
  for (const [key, p] of Object.entries(PERMISSIONS)) {
    await tx.permission.upsert({ where: { key }, update: { group: p.group, label: p.label }, create: { key, group: p.group, label: p.label } });
  }
}

/** Creates settings + the five system roles for a new organisation. Returns roles by key. */
export async function bootstrapOrganisation(tx: Tx, orgId: string) {
  await ensurePermissionCatalogue(tx);
  await tx.organisationSettings.upsert({ where: { organisationId: orgId }, update: {}, create: { organisationId: orgId } });
  const roles: Record<string, string> = {};
  for (const [key, def] of Object.entries(SYSTEM_ROLES)) {
    const role = await tx.role.upsert({
      where: { organisationId_key: { organisationId: orgId, key } },
      update: {},
      create: { organisationId: orgId, key, name: def.name, description: def.description, isSystem: true },
    });
    await tx.rolePermission.createMany({
      data: def.permissions.map((p) => ({ organisationId: orgId, roleId: role.id, permissionKey: p })),
      skipDuplicates: true,
    });
    roles[key] = role.id;
  }
  return roles;
}

const slugSchema = z.string().trim().toLowerCase().min(3).max(50).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes");

export const orgCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: slugSchema.optional().or(z.literal("")),
  email: z.string().trim().email(),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  planId: z.string().uuid().optional().or(z.literal("")),
  adminName: z.string().trim().min(2).max(100),
  adminEmail: z.string().trim().email(),
  adminPassword: z.string().min(8).max(100).optional().or(z.literal("")),
});

async function uniqueSlug(tx: Tx, base: string) {
  let slug = slugify(base) || "org";
  if (RESERVED_SLUGS.has(slug)) slug = `${slug}-academy`;
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? slug : `${slug}-${i + 1}`;
    if (!(await tx.organisation.findUnique({ where: { slug: candidate }, select: { id: true } }))) return candidate;
  }
  return `${slug}-${Date.now().toString(36)}`;
}

/** Super Admin creates an (active) organisation with its first admin. */
export async function createOrganisation(actor: Actor, raw: unknown) {
  assertSuperAdmin(actor);
  const input = orgCreateSchema.parse(raw);
  return asPlatform(async (tx) => {
    if (input.slug && RESERVED_SLUGS.has(input.slug)) throw badRequest("That URL is reserved", { slug: "Reserved" });
    const slug = input.slug || (await uniqueSlug(tx, input.name));
    const defaultPlan = input.planId || (await tx.plan.findFirst({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }))?.id;
    let org;
    try {
      org = await tx.organisation.create({
        data: {
          name: input.name, slug, email: input.email, phone: input.phone || null, city: input.city || null,
          status: "ACTIVE", approvedAt: new Date(), approvedById: actor.userId, planId: defaultPlan ?? null,
          subscriptionStatus: "TRIAL", trialEndsAt: new Date(Date.now() + 30 * 86_400_000),
        },
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw badRequest("That URL is already taken", { slug: "Taken" });
      throw e;
    }
    const roles = await bootstrapOrganisation(tx, org.id);
    const { user, inviteLink } = await upsertAdminUser(tx, org.id, roles.ORG_ADMIN!, input.adminName, input.adminEmail, input.adminPassword || null, org.name, actor.name);
    await audit(tx, actor, { orgId: org.id, action: "organisation.create", entityType: "organisation", entityId: org.id, summary: `Created organisation ${org.name}`, after: { slug, adminEmail: user.email } });
    return { org, inviteLink };
  });
}

async function upsertAdminUser(tx: Tx, orgId: string, roleId: string, name: string, email: string, password: string | null, orgName: string, inviter: string) {
  let user = await tx.user.findUnique({ where: { email } });
  if (!user) {
    user = await tx.user.create({ data: { email, name, passwordHash: password ? await hashPassword(password) : null } });
  }
  await tx.organisationMember.upsert({
    where: { organisationId_userId: { organisationId: orgId, userId: user.id } },
    update: { roleId, status: "ACTIVE" },
    create: { organisationId: orgId, userId: user.id, roleId, status: "ACTIVE", joinedAt: new Date(), title: "Administrator" },
  });
  let inviteLink: string | null = null;
  if (!user.passwordHash) {
    const { token, hash } = createToken();
    await tx.invitation.create({ data: { organisationId: orgId, kind: "STAFF", email, name, roleId, tokenHash: hash, expiresAt: new Date(Date.now() + 7 * 86_400_000) } });
    inviteLink = `${process.env.APP_URL ?? ""}/invite/${token}`;
    await notify(tx, {
      orgId, templateKey: "staff.invite", channels: ["EMAIL"], dedupeKey: `invite:${hash}`,
      vars: { org: orgName, role: "Organisation Admin", inviter, link: inviteLink },
      recipients: [{ type: "USER", key: user.id, name, email, userId: user.id }],
    });
  }
  return { user, inviteLink };
}

export const orgRegisterSchema = z.object({
  orgName: z.string().trim().min(2).max(120),
  slug: slugSchema,
  orgEmail: z.string().trim().email(),
  phone: z.string().trim().min(6).max(20),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  category: z.string().trim().max(80).optional().or(z.literal("")),
  adminName: z.string().trim().min(2).max(100),
  adminEmail: z.string().trim().email(),
  password: z.string().min(8, "At least 8 characters").max(100),
});

/** Public self-registration → PENDING until a Super Admin approves. */
export async function registerOrganisation(raw: unknown, meta: { ip?: string }) {
  const input = orgRegisterSchema.parse(raw);
  if (RESERVED_SLUGS.has(input.slug)) throw badRequest("That URL is reserved", { slug: "Reserved" });
  return asPlatform(async (tx) => {
    const existing = await tx.user.findUnique({ where: { email: input.adminEmail } });
    if (existing) throw badRequest("An account with this email already exists. Sign in instead.", { adminEmail: "Already registered" });
    let org;
    try {
      org = await tx.organisation.create({
        data: { name: input.orgName, slug: input.slug, email: input.orgEmail, phone: input.phone, city: input.city || null, description: input.category ? `${input.category}` : null, status: "PENDING" },
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw badRequest("That URL is already taken", { slug: "Taken" });
      throw e;
    }
    const roles = await bootstrapOrganisation(tx, org.id);
    const user = await tx.user.create({ data: { email: input.adminEmail, name: input.adminName, phone: input.phone, passwordHash: await hashPassword(input.password) } });
    await tx.organisationMember.create({ data: { organisationId: org.id, userId: user.id, roleId: roles.ORG_ADMIN!, status: "ACTIVE", joinedAt: new Date(), title: "Founder" } });
    const admins = await tx.user.findMany({ where: { isSuperAdmin: true, status: "ACTIVE" } });
    await notify(tx, {
      orgId: null, templateKey: "org.registration", dedupeKey: `org-reg:${org.id}`, channels: ["EMAIL", "IN_APP"],
      vars: { org: org.name, email: input.orgEmail },
      recipients: admins.map((a) => ({ type: "USER" as const, key: a.id, name: a.name, email: a.email, userId: a.id })),
      related: { type: "organisation", id: org.id },
    });
    await audit(tx, { userId: user.id, name: user.name, ip: meta.ip }, { orgId: org.id, action: "organisation.register", entityType: "organisation", entityId: org.id, summary: `${org.name} registered (pending approval)` });
    return { org, user };
  });
}

export async function setOrganisationStatus(actor: Actor, orgId: string, status: OrgStatus, reason?: string) {
  assertSuperAdmin(actor);
  return asPlatform(async (tx) => {
    const before = await tx.organisation.findUnique({ where: { id: orgId } });
    if (!before || before.deletedAt) throw notFound("Organisation");
    const org = await tx.organisation.update({
      where: { id: orgId },
      data: {
        status,
        ...(status === "ACTIVE" && !before.approvedAt ? { approvedAt: new Date(), approvedById: actor.userId, trialEndsAt: new Date(Date.now() + 30 * 86_400_000) } : {}),
        ...(status === "REJECTED" ? { rejectionReason: reason ?? null } : {}),
        ...(status === "SUSPENDED" ? { suspendedReason: reason ?? null } : {}),
        ...(status === "ACTIVE" ? { suspendedReason: null } : {}),
        ...(status === "ACTIVE" && !before.planId ? { planId: (await tx.plan.findFirst({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }))?.id } : {}),
      },
    });
    if (before.status === "PENDING" && (status === "ACTIVE" || status === "REJECTED")) {
      const admins = await tx.organisationMember.findMany({ where: { organisationId: orgId, role: { key: "ORG_ADMIN" } }, include: { user: true } });
      await notify(tx, {
        orgId, templateKey: status === "ACTIVE" ? "org.approved" : "org.rejected", channels: ["EMAIL", "IN_APP"],
        dedupeKey: `org-status:${orgId}:${status}`,
        vars: { org: org.name, reason: reason ?? "", link: `${process.env.APP_URL ?? ""}/login` },
        recipients: admins.map((m) => ({ type: "USER" as const, key: m.userId, name: m.user.name, email: m.user.email, userId: m.userId })),
      });
    }
    const action = { ACTIVE: before.status === "PENDING" ? "organisation.approve" : "organisation.activate", REJECTED: "organisation.reject", SUSPENDED: "organisation.suspend", PENDING: "organisation.pending" }[status];
    await audit(tx, actor, { orgId, action, entityType: "organisation", entityId: orgId, summary: `${org.name}: ${before.status} → ${status}${reason ? ` (${reason})` : ""}`, before: { status: before.status }, after: { status } });
    return org;
  });
}

export async function deleteOrganisation(actor: Actor, orgId: string) {
  assertSuperAdmin(actor);
  return asPlatform(async (tx) => {
    const org = await tx.organisation.findUnique({ where: { id: orgId } });
    if (!org || org.deletedAt) throw notFound("Organisation");
    // Soft delete: financial & academic history must be preserved. Free the slug for reuse.
    await tx.organisation.update({ where: { id: orgId }, data: { deletedAt: new Date(), status: "SUSPENDED", slug: `${org.slug}--deleted-${Date.now().toString(36)}` } });
    await tx.authSession.updateMany({ where: { supportOrgId: orgId }, data: { supportOrgId: null, supportMode: null } });
    await audit(tx, actor, { orgId, action: "organisation.delete", entityType: "organisation", entityId: orgId, summary: `Deleted organisation ${org.name}` });
  });
}

export const orgAdminUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  planId: z.string().uuid().optional().or(z.literal("")),
  subscriptionStatus: z.enum(["TRIAL", "ACTIVE", "PAST_DUE", "CANCELLED"]),
  renewsAt: z.string().optional().or(z.literal("")),
});

export async function adminUpdateOrganisation(actor: Actor, orgId: string, raw: unknown) {
  assertSuperAdmin(actor);
  const input = orgAdminUpdateSchema.parse(raw);
  return asPlatform(async (tx) => {
    const before = await tx.organisation.findUnique({ where: { id: orgId } });
    if (!before) throw notFound("Organisation");
    const org = await tx.organisation.update({
      where: { id: orgId },
      data: {
        name: input.name, email: input.email || null, phone: input.phone || null, planId: input.planId || null,
        subscriptionStatus: input.subscriptionStatus, renewsAt: input.renewsAt ? new Date(input.renewsAt) : null,
      },
    });
    await audit(tx, actor, {
      orgId, action: "organisation.update", entityType: "organisation", entityId: orgId, summary: `Updated ${org.name} (plan/subscription)`,
      before: { planId: before.planId, subscriptionStatus: before.subscriptionStatus }, after: { planId: org.planId, subscriptionStatus: org.subscriptionStatus },
    });
    return org;
  });
}

export const planSchema = z.object({
  code: z.string().trim().min(2).max(30).regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  priceMonthly: z.coerce.number().min(0),
  maxStudents: z.coerce.number().int().min(1),
  maxStaff: z.coerce.number().int().min(1),
  maxBatches: z.coerce.number().int().min(1),
  features: z.string().optional(),
  isActive: z.boolean().default(true),
});

export async function upsertPlan(actor: Actor, id: string | null, raw: unknown) {
  assertSuperAdmin(actor);
  const i = planSchema.parse(raw);
  const data = {
    code: i.code, name: i.name, description: i.description || null, priceMonthly: Math.round(i.priceMonthly * 100),
    maxStudents: i.maxStudents, maxStaff: i.maxStaff, maxBatches: i.maxBatches, isActive: i.isActive,
    features: (i.features ?? "").split("\n").map((s) => s.trim()).filter(Boolean),
  };
  return asPlatform(async (tx) => {
    const plan = id ? await tx.plan.update({ where: { id }, data }) : await tx.plan.create({ data });
    await audit(tx, actor, { orgId: null, action: id ? "plan.update" : "plan.create", entityType: "plan", entityId: plan.id, summary: `${id ? "Updated" : "Created"} plan ${plan.name}` });
    return plan;
  });
}

/** Super Admin support access: switches the current session into an audited support context. */
export async function startSupportSession(actor: Actor, sessionId: string, orgId: string, mode: "READ_ONLY" | "SUPPORT", reason: string) {
  assertSuperAdmin(actor);
  if (reason.trim().length < 5) throw badRequest("Please give a reason for accessing this organisation", { reason: "Required" });
  return asPlatform(async (tx) => {
    const org = await tx.organisation.findUnique({ where: { id: orgId } });
    if (!org || org.deletedAt) throw notFound("Organisation");
    await tx.authSession.update({ where: { id: sessionId }, data: { supportOrgId: orgId, supportMode: mode } });
    await audit(tx, { ...actor, supportMode: true }, { orgId, action: "support.start", entityType: "organisation", entityId: orgId, summary: `Super Admin entered ${mode === "READ_ONLY" ? "read-only" : "support"} mode: ${reason}`, meta: { mode, reason } });
    return org;
  });
}

export async function endSupportSession(actor: Actor, sessionId: string) {
  return asPlatform(async (tx) => {
    const s = await tx.authSession.findUnique({ where: { id: sessionId } });
    if (!s?.supportOrgId) return;
    await tx.authSession.update({ where: { id: sessionId }, data: { supportOrgId: null, supportMode: null } });
    await audit(tx, { ...actor, supportMode: true }, { orgId: s.supportOrgId, action: "support.end", entityType: "organisation", entityId: s.supportOrgId, summary: "Super Admin left support mode" });
  });
}

export const announcementSchema = z.object({
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(3).max(4000),
  audience: z.enum(["ORG_ADMINS", "ALL_STAFF", "STUDENTS", "EVERYONE"]),
  expiresAt: z.string().optional().or(z.literal("")),
});

export async function createPlatformAnnouncement(actor: Actor, raw: unknown) {
  assertSuperAdmin(actor);
  const i = announcementSchema.parse(raw);
  return asPlatform(async (tx) => {
    const a = await tx.announcement.create({ data: { organisationId: null, title: i.title, body: i.body, audience: i.audience, expiresAt: i.expiresAt ? new Date(i.expiresAt) : null, createdById: actor.userId } });
    await audit(tx, actor, { orgId: null, action: "announcement.create", entityType: "announcement", entityId: a.id, summary: `Platform announcement: ${a.title}` });
    return a;
  });
}

export async function deleteAnnouncement(actor: Actor, id: string) {
  assertSuperAdmin(actor);
  return asPlatform(async (tx) => {
    const a = await tx.announcement.delete({ where: { id } });
    await audit(tx, actor, { orgId: a.organisationId, action: "announcement.delete", entityType: "announcement", entityId: id, summary: `Deleted announcement ${a.title}` });
  });
}

export const templateSchema = z.object({
  key: z.string(),
  channel: z.enum(["EMAIL", "SMS", "WHATSAPP", "IN_APP"]),
  subject: z.string().max(200).optional().or(z.literal("")),
  body: z.string().min(3).max(4000),
  isActive: z.boolean().default(true),
});

/** Upsert a template override. orgId null = platform default (Super Admin only). */
export async function upsertTemplate(tx: Tx, actor: Actor, orgId: string | null, raw: unknown) {
  const i = templateSchema.parse(raw);
  const existing = await tx.notificationTemplate.findFirst({ where: { organisationId: orgId, key: i.key, channel: i.channel } });
  const { DEFAULT_TEMPLATES } = await import("../notify/templates");
  const def = DEFAULT_TEMPLATES[i.key];
  if (!def) throw badRequest("Unknown template");
  const data = { subject: i.subject || null, body: i.body, isActive: i.isActive, name: def.name };
  const t = existing
    ? await tx.notificationTemplate.update({ where: { id: existing.id }, data })
    : await tx.notificationTemplate.create({ data: { ...data, organisationId: orgId, key: i.key, channel: i.channel } });
  await audit(tx, actor, { orgId, action: "template.update", entityType: "notification_template", entityId: t.id, summary: `Updated template ${i.key} (${i.channel})` });
  return t;
}

export async function resetTemplate(tx: Tx, actor: Actor, orgId: string | null, key: string, channel: string) {
  await tx.notificationTemplate.deleteMany({ where: { organisationId: orgId, key, channel: channel as never } });
  await audit(tx, actor, { orgId, action: "template.reset", entityType: "notification_template", summary: `Reset template ${key} (${channel}) to default` });
}

export async function setPlatformSetting(actor: Actor, key: string, value: unknown) {
  assertSuperAdmin(actor);
  return asPlatform(async (tx) => {
    await tx.platformSetting.upsert({ where: { key }, update: { value: value as never }, create: { key, value: value as never } });
    await audit(tx, actor, { orgId: null, action: "platform.setting", entityType: "platform_setting", entityId: null, summary: `Updated platform setting ${key}`, after: { key, value } });
  });
}

export { AppError };
