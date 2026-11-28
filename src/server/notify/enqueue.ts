import type { NotificationCategory, NotificationChannel, Prisma, RecipientType } from "@prisma/client";
import type { Tx } from "../db";
import { defaultFor, renderTemplate } from "./templates";
import type { PermissionKey } from "@/lib/permissions";

export interface Recipient {
  type: RecipientType;
  /** stable identity for dedupe (e.g. student id, guardian id, member id, phone) */
  key: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  userId?: string | null;
  studentId?: string | null;
  memberId?: string | null;
}

export interface NotifyInput {
  orgId: string | null;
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

  let channels = input.channels;
  if (!channels) {
    if (input.orgId) {
      const s = await tx.organisationSettings.findUnique({ where: { organisationId: input.orgId }, select: { reminderChannels: true } });
      channels = Array.from(new Set<NotificationChannel>([...(s?.reminderChannels ?? ["EMAIL"]), "IN_APP"]));
    } else channels = ["EMAIL", "IN_APP"];
  }

  const overrides = await tx.notificationTemplate.findMany({
    where: { key: input.templateKey, isActive: true, OR: [{ organisationId: input.orgId ?? undefined }, { organisationId: null }] },
  });
  const pick = (ch: NotificationChannel) =>
    overrides.find((o) => o.channel === ch && o.organisationId === input.orgId && input.orgId) ??
    overrides.find((o) => o.channel === ch && o.organisationId === null) ??
    defaultFor(input.templateKey, ch)!;

  // Opt-outs apply to non-essential categories only.
  const optedOut = new Set<string>();
  const studentIds = input.recipients.map((r) => r.studentId).filter(Boolean) as string[];
  if (category !== "ESSENTIAL" && studentIds.length) {
    const prefs = await tx.notificationPreference.findMany({ where: { studentId: { in: studentIds }, category, optedIn: false } });
    prefs.forEach((p) => optedOut.add(`${p.studentId}:${p.channel}`));
  }

  const now = new Date();
  const rows: Prisma.NotificationCreateManyInput[] = [];
  const seen = new Set<string>();
  for (const r of input.recipients) {
    for (const ch of channels) {
      const to =
        ch === "EMAIL" ? r.email : ch === "SMS" || ch === "WHATSAPP" ? r.phone : r.userId || r.studentId || r.memberId ? "inbox" : null;
      if (!to) continue;
      if (r.studentId && r.type !== "GUARDIAN" && optedOut.has(`${r.studentId}:${ch}`)) continue;
      const dedupeKey = `${input.dedupeKey}:${r.type}:${r.key}:${ch}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const t = pick(ch);
      const vars = { name: r.name, ...input.vars };
      const inApp = ch === "IN_APP";
      rows.push({
        organisationId: input.orgId,
        channel: ch,
        category,
        status: inApp ? "SENT" : "QUEUED",
        sentAt: inApp ? now : null,
        provider: inApp ? "in_app" : null,
        templateKey: input.templateKey,
        recipientType: r.type,
        recipientUserId: r.userId ?? null,
        studentId: r.studentId ?? null,
        recipientMemberId: r.memberId ?? null,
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

/** Students actively enrolled in a batch, plus guardians when enabled. */
export async function batchAudience(tx: Tx, batchId: string, opts: { guardians: boolean }): Promise<Recipient[]> {
  const enrolments = await tx.enrolment.findMany({
    where: { batchId, status: "ACTIVE" },
    include: { student: { include: { guardians: true } } },
  });
  const out: Recipient[] = [];
  for (const e of enrolments) {
    const s = e.student;
    if (s.deletedAt) continue;
    out.push({ type: "STUDENT", key: s.id, name: s.fullName, email: s.email, phone: s.phone, userId: s.userId, studentId: s.id });
    if (opts.guardians) {
      for (const g of s.guardians.filter((g) => g.receivesNotifications)) {
        out.push({ type: "GUARDIAN", key: g.id, name: g.name, email: g.email, phone: g.phone, studentId: s.id });
      }
    }
  }
  return out;
}

export async function studentAudience(tx: Tx, studentId: string, opts: { guardians: boolean }): Promise<Recipient[]> {
  const s = await tx.student.findUnique({ where: { id: studentId }, include: { guardians: true } });
  if (!s) return [];
  const out: Recipient[] = [{ type: "STUDENT", key: s.id, name: s.fullName, email: s.email, phone: s.phone, userId: s.userId, studentId: s.id }];
  if (opts.guardians) {
    for (const g of s.guardians.filter((g) => g.receivesNotifications)) {
      out.push({ type: "GUARDIAN", key: g.id, name: g.name, email: g.email, phone: g.phone, studentId: s.id });
    }
  }
  return out;
}

export async function memberRecipients(tx: Tx, memberIds: string[]): Promise<Recipient[]> {
  if (!memberIds.length) return [];
  const members = await tx.organisationMember.findMany({ where: { id: { in: memberIds }, status: "ACTIVE" }, include: { user: true } });
  return members.map((m) => ({ type: "STAFF" as const, key: m.id, name: m.user.name, email: m.user.email, phone: m.phone ?? m.user.phone, userId: m.userId, memberId: m.id }));
}

/** Active staff whose role grants a permission (e.g. everyone who handles demos). */
export async function staffWithPermission(tx: Tx, orgId: string, perm: PermissionKey): Promise<Recipient[]> {
  const members = await tx.organisationMember.findMany({
    where: { organisationId: orgId, status: "ACTIVE", role: { permissions: { some: { permissionKey: perm } } } },
    include: { user: true },
  });
  return members.map((m) => ({ type: "STAFF" as const, key: m.id, name: m.user.name, email: m.user.email, phone: m.phone, userId: m.userId, memberId: m.id }));
}

export async function orgNotifyGuardians(tx: Tx, orgId: string) {
  const s = await tx.organisationSettings.findUnique({ where: { organisationId: orgId }, select: { notifyGuardians: true } });
  return s?.notifyGuardians ?? true;
}
