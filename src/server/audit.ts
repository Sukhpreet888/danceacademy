import type { Prisma } from "@prisma/client";
import type { Tx } from "./db";

export interface AuditActor {
  userId: string | null;
  name: string;
  ip?: string | null;
  userAgent?: string | null;
  supportMode?: boolean;
}

export async function audit(
  tx: Tx,
  actor: AuditActor,
  entry: {
    orgId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    summary?: string;
    before?: unknown;
    after?: unknown;
    meta?: unknown;
  },
) {
  // createMany issues no RETURNING, so append-only writers (who may not be allowed to read
  // audit rows back under RLS, e.g. teachers or students) can still record entries.
  await tx.auditLog.createMany({
    data: {
      organisationId: entry.orgId,
      actorUserId: actor.userId,
      actorName: actor.name,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      summary: entry.summary,
      before: (entry.before ?? undefined) as Prisma.InputJsonValue | undefined,
      after: (entry.after ?? undefined) as Prisma.InputJsonValue | undefined,
      meta: (entry.meta ?? undefined) as Prisma.InputJsonValue | undefined,
      ip: actor.ip ?? null,
      userAgent: actor.userAgent?.slice(0, 300) ?? null,
      supportMode: actor.supportMode ?? false,
    },
  });
}
