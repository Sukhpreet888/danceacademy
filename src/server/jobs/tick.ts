import { asPlatform, prisma } from "../db";
import { processNotificationQueue } from "../notify/dispatcher";
import { purgeStaleSignupCodes } from "../marketplace/student-signup";
import { ensureAllClasses } from "../marketplace/my-teacher";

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

/**
 * One scheduler tick. Guarded by a Postgres advisory lock so overlapping runners (worker + cron endpoint,
 * or several instances) never process the same work concurrently.
 */
export async function runTick() {
  const lock = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_lock(424242) AS ok`;
  if (!lock[0]?.ok) return { skipped: true };
  try {
    const out: Record<string, unknown> = {};
    out.queue = await recorded("notification-queue", () => processNotificationQueue(200));
    out.weeklyClasses = await recorded("weekly-classes", () => ensureAllClasses());
    out.signupCodes = await recorded("signup-code-cleanup", async () => ({ removed: (await purgeStaleSignupCodes()).count }));
    return out;
  } finally {
    await prisma.$queryRaw`SELECT pg_advisory_unlock(424242) AS ok`;
  }
}
