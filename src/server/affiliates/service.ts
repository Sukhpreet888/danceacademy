import { z } from "zod";
import { randomBytes } from "node:crypto";
import type { TeacherProfile } from "@prisma/client";
import { asPlatform, isUniqueViolation, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, conflict, forbidden, notFound } from "../errors";
import { notify } from "../notify/enqueue";
import type { Actor } from "../context";
import { MARKET } from "@/lib/marketplace";
import { formatMoney } from "@/lib/utils";

export const REF_COOKIE = "bw_ref";

function assertSuper(actor: Actor) {
  if (!actor.isSuperAdmin) throw forbidden("Super Admin access required");
}

// ───────────────────────── Applying ─────────────────────────
export const affiliateApplySchema = z.object({
  pitch: z.string().trim().min(10, "Tell us in a sentence or two how you'll find teachers").max(1000),
  website: z.string().trim().max(200).optional().or(z.literal("")),
  payoutDetails: z.string().trim().min(3, "Add a UPI ID or bank details for payouts").max(300),
});

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
function newCode() {
  return Array.from(randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** Anyone signed in can apply. Re-applying after a rejection puts the application back in review. */
export async function applyAffiliate(actor: Actor, raw: unknown) {
  if (!actor.userId) throw new AppError("Please sign in", "UNAUTHENTICATED");
  const userId = actor.userId;
  const i = affiliateApplySchema.parse(raw);
  const data = { pitch: i.pitch, website: i.website || null, payoutDetails: i.payoutDetails };
  return asPlatform(async (tx) => {
    const existing = await tx.affiliate.findUnique({ where: { userId } });
    if (existing) {
      if (existing.status === "SUSPENDED") throw forbidden("Your affiliate account is suspended. Contact support.");
      const a = await tx.affiliate.update({ where: { id: existing.id }, data: { ...data, ...(existing.status === "REJECTED" ? { status: "PENDING", reviewNote: null } : {}) } });
      await audit(tx, actor, { action: "affiliate.update", entityType: "affiliate", entityId: a.id, summary: `${actor.name} updated their affiliate details` });
      return a;
    }
    for (let attempt = 0; ; attempt++) {
      try {
        const a = await tx.affiliate.create({ data: { userId, code: newCode(), ...data } });
        await audit(tx, actor, { action: "affiliate.apply", entityType: "affiliate", entityId: a.id, summary: `${actor.name} applied to be an affiliate` });
        return a;
      } catch (e) {
        if (!isUniqueViolation(e) || attempt > 3) throw e;
      }
    }
  });
}

export async function setAffiliateStatus(actor: Actor, id: string, status: "APPROVED" | "REJECTED" | "SUSPENDED", note?: string) {
  assertSuper(actor);
  return asPlatform(async (tx) => {
    const a = await tx.affiliate.findUnique({ where: { id }, include: { user: true } });
    if (!a) throw notFound("Affiliate");
    if (a.status === status) return a;
    const updated = await tx.affiliate.update({
      where: { id },
      data: { status, reviewNote: note?.trim() || null, reviewedById: actor.userId, ...(status === "APPROVED" && !a.approvedAt ? { approvedAt: new Date() } : {}) },
    });
    await audit(tx, actor, { action: "affiliate.status", entityType: "affiliate", entityId: id, summary: `${a.user.name}: affiliate ${a.status} → ${status}`, before: { status: a.status }, after: { status, note } });
    const msg = status === "APPROVED" ? "You're approved! Share your referral link to start earning." : status === "REJECTED" ? `Your application wasn't approved.${note ? ` ${note}` : ""}` : "Your affiliate account has been suspended.";
    await notify(tx, {
      templateKey: "message", channels: ["IN_APP", "EMAIL"], dedupeKey: `affiliate-status:${id}:${status}:${Date.now()}`,
      vars: { title: "Affiliate programme update", message: msg },
      recipients: [{ type: "USER", key: a.userId, name: a.user.name, email: a.user.email, userId: a.userId }],
      related: { type: "affiliate", id },
    });
    return updated;
  });
}

// ───────────────────────── Referrals & commission ─────────────────────────
/** Normalise a referral code from a cookie/URL. */
export function cleanRefCode(code: string | null | undefined) {
  const c = (code ?? "").trim().toLowerCase();
  return /^[a-z0-9]{4,32}$/.test(c) ? c : null;
}

/**
 * Link a new teacher to the affiliate whose link they used. Only approved affiliates earn,
 * and nobody can refer themselves. Never changes an existing attribution.
 */
export async function attributeReferral(tx: Tx, teacher: TeacherProfile, ref: string | null | undefined): Promise<TeacherProfile> {
  const code = cleanRefCode(ref);
  if (!code || teacher.affiliateId) return teacher;
  const a = await tx.affiliate.findUnique({ where: { code } });
  if (!a || a.status !== "APPROVED" || a.userId === teacher.userId) return teacher;
  const t = await tx.teacherProfile.update({ where: { id: teacher.id }, data: { affiliateId: a.id, referredAt: new Date() } });
  await tx.auditLog.createMany({ data: { actorUserId: teacher.userId, actorName: teacher.displayName, action: "affiliate.referral", entityType: "teacher", entityId: teacher.id, summary: `${teacher.displayName} joined via affiliate ${a.code}` } });
  return t;
}

/** Commission window: subscription periods that start within 12 months of the referral. */
export function inCommissionWindow(referredAt: Date, periodStart: Date) {
  const end = new Date(referredAt);
  end.setUTCMonth(end.getUTCMonth() + MARKET.affiliateMonths);
  return periodStart < end;
}

/**
 * Keep the commission row in step with a subscription's payment status:
 * PAID (by a referred teacher, inside the 12-month window, approved affiliate) → commission;
 * anything else → no commission. Idempotent.
 */
export async function syncAffiliateCommission(tx: Tx, subscriptionId: string) {
  const sub = await tx.teacherSubscription.findUnique({ where: { id: subscriptionId }, include: { teacher: { include: { affiliate: true } }, commission: true } });
  if (!sub) return null;
  const a = sub.teacher.affiliate;
  const qualifies = sub.status === "PAID" && !!a && a.status === "APPROVED" && !!sub.teacher.referredAt && inCommissionWindow(sub.teacher.referredAt, sub.periodStart);
  if (!qualifies) {
    if (sub.commission) await tx.affiliateCommission.delete({ where: { id: sub.commission.id } });
    return null;
  }
  if (sub.commission) return sub.commission;
  const amount = Math.round((sub.amount * MARKET.affiliateRateBps) / 10_000);
  const c = await tx.affiliateCommission.create({
    data: { affiliateId: a!.id, affiliateUserId: a!.userId, teacherId: sub.teacherId, subscriptionId: sub.id, baseAmount: sub.amount, rateBps: MARKET.affiliateRateBps, amount },
  });
  await notify(tx, {
    templateKey: "message", channels: ["IN_APP"], dedupeKey: `affiliate-commission:${c.id}`,
    vars: { title: `You earned ${formatMoney(amount)}`, message: `${sub.teacher.displayName} paid their subscription. Your ${MARKET.affiliateRateBps / 100}% commission is ${formatMoney(amount)}.` },
    recipients: [{ type: "USER", key: a!.userId, name: "Affiliate", userId: a!.userId }],
    related: { type: "affiliate_commission", id: c.id },
  });
  return c;
}

// ───────────────────────── Balances & payouts ─────────────────────────
export async function affiliateBalance(tx: Tx, affiliateId: string) {
  const [earned, paid] = await Promise.all([
    tx.affiliateCommission.aggregate({ where: { affiliateId }, _sum: { amount: true } }),
    tx.affiliatePayout.aggregate({ where: { affiliateId }, _sum: { amount: true } }),
  ]);
  const e = earned._sum.amount ?? 0, p = paid._sum.amount ?? 0;
  return { earned: e, paidOut: p, balance: e - p };
}

export const affiliatePayoutSchema = z.object({
  amount: z.coerce.number().positive("Enter an amount"),
  method: z.string().trim().max(40).optional().or(z.literal("")),
  reference: z.string().trim().max(120).optional().or(z.literal("")),
  note: z.string().trim().max(300).optional().or(z.literal("")),
});

export async function recordAffiliatePayout(actor: Actor, affiliateId: string, raw: unknown) {
  assertSuper(actor);
  const i = affiliatePayoutSchema.parse(raw);
  const amount = Math.round(i.amount * 100);
  return asPlatform(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"affpayout:" + affiliateId}))`;
    const a = await tx.affiliate.findUnique({ where: { id: affiliateId }, include: { user: true } });
    if (!a) throw notFound("Affiliate");
    const bal = await affiliateBalance(tx, affiliateId);
    if (amount > bal.balance) throw conflict(`That's more than the ${formatMoney(bal.balance)} owed.`);
    const p = await tx.affiliatePayout.create({ data: { affiliateId, affiliateUserId: a.userId, amount, method: i.method || null, reference: i.reference || null, note: i.note || null, recordedById: actor.userId } });
    await audit(tx, actor, { action: "affiliate.payout", entityType: "affiliate_payout", entityId: p.id, summary: `Paid ${formatMoney(amount)} to affiliate ${a.user.name}` });
    return p;
  });
}

/** Everything the affiliate dashboard shows, for the signed-in user (null when they haven't applied). */
export async function affiliateDashboard(userId: string) {
  return asPlatform(async (tx) => {
    const a = await tx.affiliate.findUnique({ where: { userId } });
    if (!a) return null;
    const [teachers, commissions, payouts, balance] = await Promise.all([
      tx.teacherProfile.findMany({ where: { affiliateId: a.id }, orderBy: { referredAt: "desc" }, select: { id: true, displayName: true, referredAt: true, billingInterval: true } }),
      tx.affiliateCommission.findMany({ where: { affiliateId: a.id }, orderBy: { createdAt: "desc" }, take: 100, include: { subscription: { select: { periodStart: true, periodEnd: true, interval: true, teacher: { select: { displayName: true } } } } } }),
      tx.affiliatePayout.findMany({ where: { affiliateId: a.id }, orderBy: { paidAt: "desc" }, take: 100 }),
      affiliateBalance(tx, a.id),
    ]);
    return { affiliate: a, teachers, commissions, payouts, balance };
  });
}

