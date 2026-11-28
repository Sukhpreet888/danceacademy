import type { Prisma } from "@prisma/client";
import { asPlatform, withScope, type Tx } from "./db";
import { forbidden, notFound, AppError } from "./errors";
import { ALL_PERMISSIONS, type PermissionKey } from "@/lib/permissions";
import type { AuditActor } from "./audit";

export interface Actor extends AuditActor {
  userId: string | null;
  name: string;
  email?: string | null;
  isSuperAdmin: boolean;
}

export const SYSTEM_ACTOR: Actor = { userId: null, name: "System", isSuperAdmin: false };

export interface OrgInfo {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  currency: string;
  status: string;
  planId: string | null;
  logoUrl: string | null;
}

export interface OrgCtx {
  org: OrgInfo;
  actor: Actor;
  member: { id: string; roleKey: string; roleName: string } | null;
  perms: Set<PermissionKey>;
  /** null = unrestricted; otherwise batches this staff member is assigned to */
  assignedBatchIds: string[] | null;
  readOnly: boolean;
  supportMode: "READ_ONLY" | "SUPPORT" | null;
  db: <T>(fn: (tx: Tx) => Promise<T>, opts?: { timeout?: number }) => Promise<T>;
}

const ORG_SELECT = { id: true, slug: true, name: true, timezone: true, currency: true, status: true, planId: true, logoUrl: true } satisfies Prisma.OrganisationSelect;

/**
 * Build the tenant context for an actor inside an organisation.
 * - Members get their role's permissions; staff without *.view_all are scoped to assigned batches.
 * - Super admins get access only through an explicit support session (audited), read-only unless SUPPORT.
 * - `system` (background jobs / public booking) gets full permissions in that org.
 */
export async function buildOrgCtx(
  orgRef: { id?: string; slug?: string },
  actor: Actor,
  opts: { supportMode?: "READ_ONLY" | "SUPPORT" | null; system?: boolean; allowInactive?: boolean } = {},
): Promise<OrgCtx> {
  const org = await asPlatform((tx) =>
    tx.organisation.findFirst({ where: { ...(orgRef.id ? { id: orgRef.id } : { slug: orgRef.slug }), deletedAt: null }, select: ORG_SELECT }),
  );
  if (!org) throw notFound("Organisation");

  const scope = { orgId: org.id, userId: actor.userId };
  const db: OrgCtx["db"] = (fn, o) => withScope(scope, fn, o);

  if (opts.system) {
    return { org, actor, member: null, perms: new Set(ALL_PERMISSIONS), assignedBatchIds: null, readOnly: false, supportMode: null, db };
  }

  const member = actor.userId
    ? await db((tx) =>
        tx.organisationMember.findFirst({
          where: { organisationId: org.id, userId: actor.userId!, status: "ACTIVE" },
          include: { role: { include: { permissions: true } } },
        }),
      )
    : null;

  if (member) {
    if (org.status !== "ACTIVE" && !opts.allowInactive) {
      throw new AppError(org.status === "PENDING" ? "Your organisation is awaiting approval." : "This organisation is not active.", "FORBIDDEN");
    }
    const perms = new Set(member.role.permissions.map((p) => p.permissionKey as PermissionKey));
    let assigned: string[] | null = null;
    if (!perms.has("batches.view_all")) {
      const rows = await db((tx) => tx.batchStaff.findMany({ where: { memberId: member.id }, select: { batchId: true } }));
      assigned = rows.map((r) => r.batchId);
    }
    return {
      org, actor, perms, assignedBatchIds: assigned, readOnly: false, supportMode: null, db,
      member: { id: member.id, roleKey: member.role.key, roleName: member.role.name },
    };
  }

  if (actor.isSuperAdmin && opts.supportMode) {
    const readOnly = opts.supportMode === "READ_ONLY";
    return {
      org, actor: { ...actor, supportMode: true }, member: null, perms: new Set(ALL_PERMISSIONS),
      assignedBatchIds: null, readOnly, supportMode: opts.supportMode, db,
    };
  }
  throw forbidden("You are not a member of this organisation.");
}

export function can(ctx: OrgCtx, p: PermissionKey) {
  return ctx.perms.has(p);
}
export function assertPerm(ctx: OrgCtx, ...anyOf: PermissionKey[]) {
  if (!anyOf.some((p) => ctx.perms.has(p))) throw forbidden();
}
export function assertWrite(ctx: OrgCtx) {
  if (ctx.readOnly) throw forbidden("Read-only support mode: changes are disabled.");
}

/** Prisma filter restricting batches to the actor's scope. */
export function batchScope(ctx: OrgCtx): Prisma.BatchWhereInput {
  return ctx.assignedBatchIds ? { id: { in: ctx.assignedBatchIds } } : {};
}
export function canAccessBatch(ctx: OrgCtx, batchId: string) {
  return ctx.assignedBatchIds === null || ctx.assignedBatchIds.includes(batchId);
}
export function assertBatchAccess(ctx: OrgCtx, batchId: string) {
  if (!canAccessBatch(ctx, batchId)) throw forbidden("You are not assigned to this batch.");
}
/** Students visible to the actor. */
export function studentScope(ctx: OrgCtx): Prisma.StudentWhereInput {
  if (ctx.perms.has("students.view_all") || ctx.assignedBatchIds === null) return {};
  return { enrolments: { some: { batchId: { in: ctx.assignedBatchIds }, status: { in: ["ACTIVE", "ON_HOLD", "COMPLETED"] } } } };
}

/** Plan limit enforcement (max students/staff/batches). */
export async function assertPlanLimit(tx: Tx, ctx: OrgCtx, kind: "students" | "staff" | "batches") {
  if (!ctx.org.planId) return;
  const plan = await tx.plan.findUnique({ where: { id: ctx.org.planId } });
  if (!plan) return;
  const orgId = ctx.org.id;
  const count =
    kind === "students"
      ? await tx.student.count({ where: { organisationId: orgId, deletedAt: null, status: { notIn: ["DEMO_REQUESTED", "DEMO_SCHEDULED", "DEMO_ATTENDED", "DROPPED", "COMPLETED"] } } })
      : kind === "staff"
        ? await tx.organisationMember.count({ where: { organisationId: orgId, status: { not: "DEACTIVATED" } } })
        : await tx.batch.count({ where: { organisationId: orgId, deletedAt: null, status: { in: ["UPCOMING", "ACTIVE"] } } });
  const max = kind === "students" ? plan.maxStudents : kind === "staff" ? plan.maxStaff : plan.maxBatches;
  if (count >= max) throw new AppError(`Your ${plan.name} plan allows up to ${max} ${kind}. Upgrade to add more.`, "FORBIDDEN");
}
