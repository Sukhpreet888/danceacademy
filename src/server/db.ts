import { PrismaClient, Prisma } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { __prisma?: PrismaClient };
export const prisma =
  globalForPrisma.__prisma ??
  new PrismaClient({ log: process.env.PRISMA_LOG ? ["query", "warn", "error"] : process.env.PRISMA_QUIET ? [] : ["warn", "error"] });
if (process.env.NODE_ENV !== "production") globalForPrisma.__prisma = prisma;

export type Tx = Prisma.TransactionClient;

/** Row Level Security context applied to a transaction. */
export interface DbScope {
  orgId?: string | null;
  userId?: string | null;
  studentId?: string | null;
  /** Platform scope (super admin & background jobs): bypasses tenant policies. */
  platform?: boolean;
}

/**
 * Run `fn` in a transaction whose RLS context is set with `set_config(..., is_local=true)`.
 * Every tenant query MUST go through here; the runtime DB role sees nothing otherwise.
 */
export async function withScope<T>(
  scope: DbScope,
  fn: (tx: Tx) => Promise<T>,
  opts: { isolationLevel?: Prisma.TransactionIsolationLevel; timeout?: number } = {},
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT
        set_config('app.org_id', ${scope.orgId ?? ""}, true),
        set_config('app.user_id', ${scope.userId ?? ""}, true),
        set_config('app.student_id', ${scope.studentId ?? ""}, true),
        set_config('app.platform', ${scope.platform ? "on" : "off"}, true)`;
      return fn(tx);
    },
    { maxWait: 10_000, timeout: opts.timeout ?? 20_000, isolationLevel: opts.isolationLevel },
  );
}

export const asPlatform = <T>(fn: (tx: Tx) => Promise<T>, opts?: { timeout?: number }) => withScope({ platform: true }, fn, opts);

/** Postgres error code helpers (constraint violations surfaced as friendly errors). */
export function pgCode(e: unknown): string | undefined {
  const any = e as { code?: string; meta?: { code?: string; message?: string }; message?: string };
  if (any?.meta?.code) return any.meta.code;
  const m = /code: "?([0-9A-Z]{5})"?/.exec(any?.message ?? "") ?? /SqlState\(E([0-9A-Z]{5})\)/.exec(any?.message ?? "");
  if (m) return m[1];
  if (any?.code === "P2002") return "23505";
  return undefined;
}
export function isExclusionViolation(e: unknown) {
  return pgCode(e) === "23P01" || /23P01|conflicting key value violates exclusion constraint/.test(String((e as Error)?.message));
}
export function isUniqueViolation(e: unknown) {
  return pgCode(e) === "23505" || (e as { code?: string })?.code === "P2002";
}
