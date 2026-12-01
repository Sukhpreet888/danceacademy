import type { Notification } from "@prisma/client";
import { asPlatform } from "../db";
import { getAdapter } from "./adapters";

/**
 * Deliver queued notifications. Safe to run concurrently: rows are claimed with
 * FOR UPDATE SKIP LOCKED. Failures retry with exponential backoff up to maxAttempts.
 */
export async function processNotificationQueue(limit = 50, opts: { newestFirst?: boolean } = {}) {
  // Recover rows stuck in SENDING (crashed worker) after 10 minutes.
  await asPlatform((tx) => tx.$executeRaw`
    UPDATE notifications SET status = 'QUEUED', "updatedAt" = (now() AT TIME ZONE 'UTC')
    WHERE status = 'SENDING' AND "updatedAt" < (now() AT TIME ZONE 'UTC') - interval '10 minutes'`);

  const claimed = await asPlatform((tx) => tx.$queryRaw<Notification[]>`
    UPDATE notifications SET status = 'SENDING', attempts = attempts + 1, "updatedAt" = (now() AT TIME ZONE 'UTC')
    WHERE id IN (
      SELECT id FROM notifications
      WHERE status = 'QUEUED' AND channel <> 'IN_APP' AND "nextAttemptAt" <= (now() AT TIME ZONE 'UTC')
      ORDER BY CASE WHEN ${!!opts.newestFirst} THEN "createdAt" END DESC NULLS LAST, "nextAttemptAt" LIMIT ${limit}
      FOR UPDATE SKIP LOCKED)
    RETURNING *`);

  let sent = 0, failed = 0, skipped = 0;
  for (const n of claimed) {
    const skipReason = await stillRelevant(n);
    if (skipReason) {
      await asPlatform((tx) => tx.notification.update({ where: { id: n.id }, data: { status: "SKIPPED", lastError: skipReason, ...scrub(n) } }));
      skipped++;
      continue;
    }
    try {
      const adapter = getAdapter(n.channel);
      const res = await adapter.send({ channel: n.channel, to: n.toAddress!, subject: n.subject, body: n.body });
      await asPlatform((tx) => tx.notification.update({
        where: { id: n.id },
        data: { status: "SENT", sentAt: new Date(), provider: res.provider, providerMessageId: res.providerMessageId ?? null, lastError: null, ...scrub(n) },
      }));
      sent++;
    } catch (e) {
      const final = n.attempts >= n.maxAttempts;
      const backoffMin = Math.min(2 ** n.attempts, 60);
      await asPlatform((tx) => tx.notification.update({
        where: { id: n.id },
        data: {
          status: final ? "FAILED" : "QUEUED",
          ...(final ? scrub(n) : {}),
          lastError: String((e as Error).message ?? e).slice(0, 500),
          nextAttemptAt: new Date(Date.now() + backoffMin * 60_000),
        },
      }));
      failed++;
    }
  }
  return { claimed: claimed.length, sent, failed, skipped };
}

/** Messages that carry a password are scrubbed from the outbox once they reach a final state. */
function scrub(n: Notification) {
  const d = n.data as { redactPassword?: boolean } | null;
  return d?.redactPassword ? { body: n.body.replace(/^(Password: ).+$/m, "$1•••••••• (removed after sending)") } : {};
}

/** Last-moment validation: never deliver a class reminder for a class that is no longer scheduled, etc. */
/** Seeded demo accounts use these domains; some may be real, so never email them. Override with EMAIL_BLOCKED_DOMAINS. */
export const DEFAULT_BLOCKED = "example.com,example.org,brightacademy.in,rhythmdance.in,linguahub.in,codesprout.in,batchwise.app";
export const blockedDomains = () => new Set((process.env.EMAIL_BLOCKED_DOMAINS ?? DEFAULT_BLOCKED).split(",").map((d) => d.trim().toLowerCase()).filter(Boolean));
const STALE_MS = 48 * 3_600_000;

async function stillRelevant(n: Notification): Promise<string | null> {
  if (n.channel === "EMAIL" && n.toAddress) {
    const domain = n.toAddress.split("@")[1]?.toLowerCase() ?? "";
    if (blockedDomains().has(domain)) return `Demo/blocked domain (${domain})`;
  }
  // Late messages do more harm than good (e.g. a "class tomorrow" reminder days later).
  if (Date.now() - n.createdAt.getTime() > STALE_MS && n.templateKey !== "auth.password_reset") return "Stale: queued more than 48 hours ago";
  if (!n.relatedId) return null;
  if (n.templateKey === "class.reminder") {
    const s = await asPlatform((tx) => tx.classSession.findUnique({ where: { id: n.relatedId! }, select: { status: true, startsAt: true } }));
    if (!s || s.status !== "SCHEDULED") return "Class is no longer scheduled";
    if (s.startsAt < new Date()) return "Class already started";
  }
  if (n.templateKey.startsWith("fee.reminder")) {
    const inv = await asPlatform((tx) => tx.feeInvoice.findUnique({ where: { id: n.relatedId! }, select: { status: true } }));
    if (!inv || inv.status === "PAID" || inv.status === "VOID") return "Invoice already settled";
  }
  if (n.templateKey === "demo.reminder") {
    const d = await asPlatform((tx) => tx.demoBooking.findUnique({ where: { id: n.relatedId! }, select: { status: true } }));
    if (!d || !["PENDING", "CONFIRMED", "RESCHEDULED"].includes(d.status)) return "Demo no longer active";
  }
  return null;
}

export function isBlockedEmail(address: string) {
  return blockedDomains().has(address.split("@")[1]?.toLowerCase() ?? "");
}
