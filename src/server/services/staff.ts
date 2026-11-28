import { z } from "zod";
import { audit } from "../audit";
import { assertPerm, assertPlanLimit, assertWrite, type OrgCtx } from "../context";
import { asPlatform } from "../db";
import { badRequest, conflict, notFound } from "../errors";
import { createToken, hashPassword, hashToken } from "../crypto";
import { notify } from "../notify/enqueue";
import { ALL_PERMISSIONS, type PermissionKey } from "@/lib/permissions";
import { passwordSchema } from "./auth";
import { slugify } from "@/lib/utils";

export const inviteSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  roleId: z.string().uuid("Choose a role"),
  title: z.string().trim().max(80).optional().or(z.literal("")),
});

export async function inviteStaff(ctx: OrgCtx, raw: unknown) {
  assertPerm(ctx, "staff.manage");
  assertWrite(ctx);
  const i = inviteSchema.parse(raw);
  return ctx.db(async (tx) => {
    await assertPlanLimit(tx, ctx, "staff");
    const role = await tx.role.findFirst({ where: { id: i.roleId } });
    if (!role) throw badRequest("Role not found", { roleId: "Invalid" });
    const existingUser = await tx.user.findUnique({ where: { email: i.email } });
    if (existingUser) {
      const m = await tx.organisationMember.findFirst({ where: { userId: existingUser.id } });
      if (m && m.status !== "DEACTIVATED") throw conflict("This person is already a member of your organisation.");
    }
    await tx.invitation.updateMany({ where: { email: i.email, kind: "STAFF", acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    const { token, hash } = createToken();
    const inv = await tx.invitation.create({
      data: { organisationId: ctx.org.id, kind: "STAFF", email: i.email, name: i.name, phone: i.phone || null, roleId: role.id, tokenHash: hash, invitedById: ctx.actor.userId, expiresAt: new Date(Date.now() + 7 * 86_400_000) },
    });
    const link = `${process.env.APP_URL ?? ""}/invite/${token}`;
    await notify(tx, {
      orgId: ctx.org.id, templateKey: "staff.invite", channels: i.phone ? ["EMAIL", "SMS"] : ["EMAIL"], dedupeKey: `invite:${hash}`,
      vars: { org: ctx.org.name, role: role.name, inviter: ctx.actor.name, link },
      recipients: [{ type: "USER", key: i.email, name: i.name, email: i.email, phone: i.phone || null }],
    });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "staff.invite", entityType: "invitation", entityId: inv.id, summary: `Invited ${i.name} <${i.email}> as ${role.name}` });
    return { invitation: inv, link };
  });
}

export async function revokeInvitation(ctx: OrgCtx, id: string) {
  assertPerm(ctx, "staff.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    await tx.invitation.update({ where: { id }, data: { revokedAt: new Date() } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "staff.invite.revoke", entityType: "invitation", entityId: id, summary: "Revoked invitation" });
  });
}

export async function getInvitation(token: string) {
  return asPlatform(async (tx) => {
    const inv = await tx.invitation.findUnique({ where: { tokenHash: hashToken(token) }, include: { organisation: true, role: true } });
    if (!inv || inv.revokedAt || inv.acceptedAt || inv.expiresAt < new Date()) return null;
    const user = await tx.user.findUnique({ where: { email: inv.email } });
    return { inv, hasAccount: !!user?.passwordHash };
  });
}

/** Accept a staff or student invitation, creating the user account when needed. */
export async function acceptInvitation(token: string, raw: { name?: string; password?: string }) {
  return asPlatform(async (tx) => {
    const inv = await tx.invitation.findUnique({ where: { tokenHash: hashToken(token) }, include: { organisation: true } });
    if (!inv || inv.revokedAt || inv.acceptedAt || inv.expiresAt < new Date()) throw badRequest("This invitation is invalid or has expired.");
    let user = await tx.user.findUnique({ where: { email: inv.email } });
    if (!user || !user.passwordHash) {
      const pw = passwordSchema.safeParse(raw.password ?? "");
      if (!pw.success) throw badRequest(pw.error.issues[0]!.message, { password: pw.error.issues[0]!.message });
      const name = (raw.name ?? inv.name ?? "").trim();
      if (name.length < 2) throw badRequest("Enter your name", { name: "Required" });
      const passwordHash = await hashPassword(pw.data);
      user = user
        ? await tx.user.update({ where: { id: user.id }, data: { passwordHash, name } })
        : await tx.user.create({ data: { email: inv.email, name, phone: inv.phone, passwordHash } });
    }
    if (inv.kind === "STAFF") {
      await tx.organisationMember.upsert({
        where: { organisationId_userId: { organisationId: inv.organisationId, userId: user.id } },
        update: { status: "ACTIVE", roleId: inv.roleId!, deactivatedAt: null, joinedAt: new Date() },
        create: { organisationId: inv.organisationId, userId: user.id, roleId: inv.roleId!, phone: inv.phone, status: "ACTIVE", joinedAt: new Date() },
      });
    } else if (inv.studentId) {
      const s = await tx.student.findUnique({ where: { id: inv.studentId } });
      if (!s || s.deletedAt) throw badRequest("Student record no longer exists");
      if (s.userId && s.userId !== user.id) throw conflict("This student record is already linked to another account.");
      await tx.student.update({ where: { id: s.id }, data: { userId: user.id } });
    }
    await tx.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
    await audit(tx, { userId: user.id, name: user.name }, { orgId: inv.organisationId, action: "invitation.accept", entityType: "invitation", entityId: inv.id, summary: `${user.name} accepted ${inv.kind.toLowerCase()} invitation` });
    return { user, kind: inv.kind, orgSlug: inv.organisation.slug };
  });
}

export const memberUpdateSchema = z.object({
  roleId: z.string().uuid(),
  title: z.string().trim().max(80).optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  bio: z.string().trim().max(1000).optional().or(z.literal("")),
  calendarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#6366f1"),
});

export async function updateMember(ctx: OrgCtx, memberId: string, raw: unknown) {
  assertPerm(ctx, "staff.manage");
  assertWrite(ctx);
  const i = memberUpdateSchema.parse(raw);
  return ctx.db(async (tx) => {
    const m = await tx.organisationMember.findFirst({ where: { id: memberId }, include: { role: true, user: true } });
    if (!m) throw notFound("Staff member");
    const role = await tx.role.findFirst({ where: { id: i.roleId } });
    if (!role) throw badRequest("Role not found");
    if (m.role.key === "ORG_ADMIN" && role.key !== "ORG_ADMIN") {
      const admins = await tx.organisationMember.count({ where: { status: "ACTIVE", role: { key: "ORG_ADMIN" } } });
      if (admins <= 1) throw conflict("The organisation needs at least one active Organisation Admin.");
    }
    await tx.organisationMember.update({ where: { id: memberId }, data: { roleId: role.id, title: i.title || null, phone: i.phone || null, bio: i.bio || null, calendarColor: i.calendarColor } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "staff.update", entityType: "organisation_member", entityId: memberId, summary: `Updated ${m.user.name}${m.roleId !== role.id ? `: role ${m.role.name} → ${role.name}` : ""}`, before: { role: m.role.key }, after: { role: role.key } });
  });
}

export async function setMemberActive(ctx: OrgCtx, memberId: string, active: boolean) {
  assertPerm(ctx, "staff.manage");
  assertWrite(ctx);
  return ctx.db(async (tx) => {
    const m = await tx.organisationMember.findFirst({ where: { id: memberId }, include: { role: true, user: true } });
    if (!m) throw notFound("Staff member");
    if (!active && m.userId === ctx.actor.userId) throw conflict("You cannot deactivate yourself.");
    if (!active && m.role.key === "ORG_ADMIN") {
      const admins = await tx.organisationMember.count({ where: { status: "ACTIVE", role: { key: "ORG_ADMIN" } } });
      if (admins <= 1) throw conflict("The organisation needs at least one active Organisation Admin.");
    }
    if (active) await assertPlanLimit(tx, ctx, "staff");
    await tx.organisationMember.update({ where: { id: memberId }, data: active ? { status: "ACTIVE", deactivatedAt: null } : { status: "DEACTIVATED", deactivatedAt: new Date() } });
    if (!active) await tx.batchStaff.deleteMany({ where: { memberId, isPrimary: false } });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: active ? "staff.reactivate" : "staff.deactivate", entityType: "organisation_member", entityId: memberId, summary: `${active ? "Reactivated" : "Deactivated"} ${m.user.name}` });
  });
}

export const roleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(200).optional().or(z.literal("")),
  permissions: z.array(z.string()).default([]),
});

export async function upsertRole(ctx: OrgCtx, id: string | null, raw: unknown) {
  assertPerm(ctx, "staff.manage");
  assertWrite(ctx);
  const i = roleSchema.parse(raw);
  const perms = i.permissions.filter((p): p is PermissionKey => (ALL_PERMISSIONS as string[]).includes(p));
  return ctx.db(async (tx) => {
    let role;
    if (id) {
      role = await tx.role.findFirst({ where: { id } });
      if (!role) throw notFound("Role");
      if (role.key === "ORG_ADMIN") throw conflict("The Organisation Admin role always has full access.");
      role = await tx.role.update({ where: { id }, data: { name: i.name, description: i.description || null } });
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
    } else {
      const key = `CUSTOM_${slugify(i.name).toUpperCase().replace(/-/g, "_")}`.slice(0, 40);
      if (await tx.role.findFirst({ where: { key } })) throw conflict("A role with that name already exists.");
      role = await tx.role.create({ data: { organisationId: ctx.org.id, key, name: i.name, description: i.description || null } });
    }
    await tx.rolePermission.createMany({ data: perms.map((p) => ({ organisationId: ctx.org.id, roleId: role.id, permissionKey: p })) });
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: id ? "role.update" : "role.create", entityType: "role", entityId: role.id, summary: `${id ? "Updated" : "Created"} role ${role.name}`, after: { permissions: perms } });
    return role;
  });
}
