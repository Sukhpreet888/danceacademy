import type { NotificationCategory, NotificationChannel, Prisma, RecipientType } from "@prisma/client";
import type { Tx } from "../db";
import { defaultFor, renderTemplate } from "./templates";

export interface Recipient {
  type: RecipientType;
  /** stable identity for dedupe (e.g. user id) */
  key: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  userId?: string | null;
}

export interface NotifyInput {
  templateKey: string;
  vars: Record<string, string | number | null | undefined>;
  recipients: Recipient[];
  /** idempotency key for this logical event — duplicates are silently ignored */
  dedupeKey: string;
  channels?: NotificationChannel[];
  category?: NotificationCategory;
  related?: { type: string; id: string };
  data?: Prisma.InputJsonValue;
  /** delay delivery (e.g. scheduled reminders) */
  sendAt?: Date;
}

/**
 * Queue a notification for every recipient × channel inside the caller's transaction (outbox pattern).
 * Delivery happens in the background worker; IN_APP messages are delivered immediately.
 * Returns the number of newly queued messages (duplicates are skipped via the unique dedupeKey).
 */
export async function notify(tx: Tx, input: NotifyInput): Promise<number> {
  const def = defaultFor(input.templateKey, "EMAIL");
  if (!def) throw new Error(`Unknown template ${input.templateKey}`);
  const category = input.category ?? def.category;

  const channels = input.channels ?? ["EMAIL", "IN_APP"];
  const pick = (ch: NotificationChannel) => defaultFor(input.templateKey, ch)!;

  const now = new Date();
  const rows: Prisma.NotificationCreateManyInput[] = [];
  const seen = new Set<string>();
  for (const r of input.recipients) {
    for (const ch of channels) {
      const to =
        ch === "EMAIL" ? r.email : ch === "SMS" || ch === "WHATSAPP" ? r.phone : r.userId ? "inbox" : null;
      if (!to) continue;
      const dedupeKey = `${input.dedupeKey}:${r.type}:${r.key}:${ch}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const t = pick(ch);
      const vars = { name: r.name, ...input.vars };
      const inApp = ch === "IN_APP";
      rows.push({
        channel: ch,
        category,
        status: inApp ? "SENT" : "QUEUED",
        sentAt: inApp ? now : null,
        provider: inApp ? "in_app" : null,
        templateKey: input.templateKey,
        recipientType: r.type,
        recipientUserId: r.userId ?? null,
        recipientName: r.name,
        toAddress: inApp ? null : to,
        subject: t.subject ? renderTemplate(t.subject, vars) : null,
        body: renderTemplate(t.body, vars),
        data: input.data,
        dedupeKey,
        nextAttemptAt: input.sendAt ?? now,
        relatedType: input.related?.type,
        relatedId: input.related?.id,
      });
    }
  }
  if (!rows.length) return 0;
  const res = await tx.notification.createMany({ data: rows, skipDuplicates: true });
  return res.count;
}
