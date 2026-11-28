import { prisma } from "./db";
import { AppError } from "./errors";

/** Fixed-window rate limiter backed by Postgres (works across instances). */
export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limits (key, "windowStart", count)
    VALUES (${key}, (now() AT TIME ZONE 'UTC'), 1)
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limits."windowStart" < (now() AT TIME ZONE 'UTC') - make_interval(secs => ${windowSeconds}) THEN 1 ELSE rate_limits.count + 1 END,
      "windowStart" = CASE WHEN rate_limits."windowStart" < (now() AT TIME ZONE 'UTC') - make_interval(secs => ${windowSeconds}) THEN (now() AT TIME ZONE 'UTC') ELSE rate_limits."windowStart" END
    RETURNING count`;
  if ((rows[0]?.count ?? 0) > limit) {
    throw new AppError("Too many requests. Please wait a few minutes and try again.", "RATE_LIMITED");
  }
}
