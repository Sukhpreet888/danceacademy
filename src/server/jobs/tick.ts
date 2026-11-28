import { asPlatform, prisma, withScope } from "../db";
import { processNotificationQueue } from "../notify/dispatcher";
import { runClassReminders, runFeeReminders } from "./reminders";
import { extendAllSchedules } from "../services/schedule";
import { applyOverdueAndLateFees } from "../services/fees";

async function recorded<T>(job: string, fn: () => Promise<T>) {
  const run = await asPlatform((tx) => tx.jobRun.create({ data: { job } }));
  try {
    const detail = await fn();
    await asPlatform((tx) => tx.jobRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), ok: true, detail: detail as never } }));
    return detail;
  } catch (e) {
    await asPlatform((tx) => tx.jobRun.update({ where: { id: run.id }, data: { finishedAt: new Date(), ok: false, detail: { error: String((e as Error).message) } } }));
    throw e;
  }
}

/** Daily maintenance: extend recurring sessions, mark overdue invoices, apply late fees. */
export async function runMaintenance() {
  const orgs = await asPlatform((tx) => tx.organisation.findMany({ where: { status: "ACTIVE", deletedAt: null }, select: { id: true, timezone: true } }));
  let sessions = 0, overdue = 0, lateFees = 0;
  for (const org of orgs) {
    await withScope({ orgId: org.id }, async (tx) => {
      sessions += await extendAllSchedules(tx, org);
      const r = await applyOverdueAndLateFees(tx, org);
      overdue += r.overdue; lateFees += r.lateFees;
    }, { timeout: 120_000 });
  }
  return { sessions, overdue, lateFees };
}

/**
 * One scheduler tick. Guarded by a Postgres advisory lock so overlapping runners (worker + cron endpoint,
 * or several instances) never process the same work concurrently.
 */
export async function runTick(opts: { maintenance?: boolean } = {}) {
  const lock = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_lock(424242) AS ok`;
  if (!lock[0]?.ok) return { skipped: true };
  try {
    const out: Record<string, unknown> = {};
    if (opts.maintenance) out.maintenance = await recorded("maintenance", runMaintenance);
    out.classReminders = await recorded("class-reminders", () => runClassReminders());
    out.feeReminders = await recorded("fee-reminders", () => runFeeReminders());
    out.queue = await processNotificationQueue(200);
    return out;
  } finally {
    await prisma.$queryRaw`SELECT pg_advisory_unlock(424242) AS ok`;
  }
}
