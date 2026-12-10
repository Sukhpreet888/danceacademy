/* QR payments.
 * - Teachers pay their subscription to the platform's UPI QR, then upload a screenshot; a Super Admin
 *   approves it, which marks the period PAID (and credits the referring affiliate's 20%).
 * - Teachers can add their own UPI QR; students who join a class pay it directly and upload a screenshot,
 *   and the teacher confirms. Those fees are "paid via teacher": the teacher already holds the money and
 *   owes the platform its share, which is deducted from their balance. */
import { z } from "zod";
import type { BillingInterval } from "@prisma/client";
import { asPlatform, withScope, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, badRequest, conflict, notFound } from "../errors";
import { rateLimit } from "../rate-limit";
import { notify } from "../notify/enqueue";
import type { Actor } from "../context";
import { MARKET, PLANS } from "@/lib/marketplace";
import { formatMoney } from "@/lib/utils";
import { PROOF_URL } from "../storage";
import { syncAffiliateCommission } from "../affiliates/service";
import { assertSuper, currentSubscription, periodEnd, requireTeacher } from "./service";

// ───────────────────────── Platform QR (teacher subscriptions) ─────────────────────────
export interface PayTo { qrUrl: string; upiId: string; payee: string }
export const PLATFORM_PAY_DEFAULT: PayTo = { qrUrl: "/pay/batchwise-qr.jpg", upiId: "sukhpreet08@ptaxis", payee: "SUKHPREET KAUR" };
const SETTING_KEY = "payments";

export async function platformPayTo(): Promise<PayTo> {
  const s = await asPlatform((tx) => tx.platformSetting.findUnique({ where: { key: SETTING_KEY } }));
  const v = (s?.value ?? {}) as Partial<PayTo>;
  return { qrUrl: v.qrUrl || PLATFORM_PAY_DEFAULT.qrUrl, upiId: v.upiId || PLATFORM_PAY_DEFAULT.upiId, payee: v.payee || PLATFORM_PAY_DEFAULT.payee };
}

const qrUrl = z.string().trim().max(500).refine((u) => /^\/api\/files\/img\/[\w/.-]+$/.test(u) || /^\/pay\/[\w.-]+$/.test(u) || /^https:\/\/[^\s"'<>]+$/.test(u), "Upload the QR image");
const upiId = z.string().trim().max(100).regex(/^[\w.\-]{2,}@[a-zA-Z][\w.]*$/, "Enter a UPI ID like name@bank");

export const platformPaySchema = z.object({ qrUrl, upiId: upiId.optional().or(z.literal("")), payee: z.string().trim().max(100).optional().or(z.literal("")) });

export async function setPlatformPayTo(actor: Actor, raw: unknown) {
  assertSuper(actor);
  const i = platformPaySchema.parse(raw);
  return asPlatform(async (tx) => {
    const value = { qrUrl: i.qrUrl, upiId: i.upiId || "", payee: i.payee || "" };
    await tx.platformSetting.upsert({ where: { key: SETTING_KEY }, update: { value }, create: { key: SETTING_KEY, value } });
    await audit(tx, actor, { action: "platform.payments", entityType: "platform_setting", entityId: SETTING_KEY, summary: "Updated the subscription payment QR", after: value });
  });
}

/** "upi://pay?…" link that opens a UPI app on phones with the amount filled in. */
export function upiLink(to: { upiId: string; payee: string }, amountPaise: number, note: string) {
  if (!to.upiId) return null;
  const q = new URLSearchParams({ pa: to.upiId, pn: to.payee || "Batchwise", am: (amountPaise / 100).toFixed(2), cu: "INR", tn: note.slice(0, 50) });
  return `upi://pay?${q.toString()}`;
}

// ───────────────────────── Teacher pays the subscription ─────────────────────────
const proofFields = {
  proofUrl: z.string().trim().regex(PROOF_URL, "Upload a screenshot of the payment"),
  proofRef: z.string().trim().max(60).optional().or(z.literal("")),
};
export const subscriptionProofSchema = z.object({ ...proofFields, plan: z.enum(["MONTHLY", "YEARLY"]) });
export const feeProofSchema = z.object(proofFields);

/** The screenshot must be one this user uploaded (checked where the uploader is recorded). */
async function ownProof(tx: Tx, url: string, userId: string) {
  const f = await tx.storedFile.findUnique({ where: { key: url.replace("/api/files/", "") }, select: { uploadedById: true } });
  if (f && f.uploadedById && f.uploadedById !== userId) throw badRequest("Upload your own screenshot.", { proofUrl: "Upload your screenshot" });
}

const RENEW_EARLY_DAYS = 7;

/** The period the teacher is paying for: the current one if unpaid, else the next one when renewal is near. */
export async function periodToPay(tx: Tx, teacherId: string, now = new Date()) {
  const teacher = await tx.teacherProfile.findUniqueOrThrow({ where: { id: teacherId } });
  const cur = await currentSubscription(tx, teacher, now);
  if (cur.status === "DUE") return { teacher, sub: cur, renewal: false };
  if (cur.periodEnd.getTime() - now.getTime() <= RENEW_EARLY_DAYS * 86_400_000) {
    const next = await currentSubscription(tx, teacher, cur.periodEnd);
    if (next.status === "DUE") return { teacher, sub: next, renewal: true };
  }
  return { teacher, sub: null, renewal: false, paidUntil: cur.periodEnd };
}

export async function submitSubscriptionProof(actor: Actor, raw: unknown) {
  const t = await requireTeacher(actor);
  const i = subscriptionProofSchema.parse(raw);
  await rateLimit(`subproof:${actor.userId}`, 10, 86_400);
  return asPlatform(async (tx) => {
    await ownProof(tx, i.proofUrl, t.userId);
    const { sub } = await periodToPay(tx, t.id);
    if (!sub) throw conflict("Your subscription is already paid. You can pay for the next period in the last week before it ends.");
    const interval = i.plan as BillingInterval;
    const data = {
      proofUrl: i.proofUrl, proofRef: i.proofRef || null, proofSubmittedAt: new Date(), reviewNote: null,
      ...(sub.interval !== interval ? { interval, amount: PLANS[interval].price, periodEnd: periodEnd(sub.periodStart, interval) } : {}),
    };
    const updated = await tx.teacherSubscription.update({ where: { id: sub.id }, data });
    if (t.billingInterval !== interval) await tx.teacherProfile.update({ where: { id: t.id }, data: { billingInterval: interval } });
    const admins = await tx.user.findMany({ where: { isSuperAdmin: true, status: "ACTIVE" }, select: { id: true, name: true } });
    if (admins.length) await notify(tx, {
      templateKey: "message", channels: ["IN_APP"], dedupeKey: `subproof:${sub.id}:${Date.now()}`,
      vars: { title: `Subscription payment to approve — ${t.displayName}`, message: `${t.displayName} uploaded a payment screenshot for ${formatMoney(updated.amount)} (${PLANS[interval].label.toLowerCase()}). Review it in Marketplace → Approvals.` },
      recipients: admins.map((a) => ({ type: "USER" as const, key: a.id, name: a.name, userId: a.id })),
      related: { type: "teacher_subscription", id: sub.id },
    });
    await audit(tx, actor, { action: "subscription.proof", entityType: "teacher_subscription", entityId: sub.id, summary: `${t.displayName} submitted a ${formatMoney(updated.amount)} subscription payment for approval` });
    return { amount: updated.amount };
  });
}

/** Super Admin approves (→ PAID, affiliate credited) or rejects a teacher's payment screenshot. */
export async function reviewSubscriptionProof(actor: Actor, subId: string, approve: boolean, note?: string) {
  assertSuper(actor);
  const reason = (note ?? "").trim().slice(0, 300);
  if (!approve && !reason) throw badRequest("Say why it was rejected so the teacher can fix it.", { note: "Required" });
  return asPlatform(async (tx) => {
    const s = await tx.teacherSubscription.findUnique({ where: { id: subId }, include: { teacher: { include: { affiliate: { select: { status: true } } } } } });
    if (!s) throw notFound("Subscription");
    if (!s.proofSubmittedAt) throw conflict("There's no payment waiting for approval on this subscription.");
    if (approve) {
      await tx.teacherSubscription.update({ where: { id: subId }, data: { status: "PAID", paidAt: new Date(), markedById: actor.userId, proofSubmittedAt: null, reviewNote: null, note: s.proofRef ? `UPI ref ${s.proofRef}` : s.note } });
      const c = await syncAffiliateCommission(tx, subId);
      await notify(tx, {
        templateKey: "message", channels: ["IN_APP"], dedupeKey: `subproof-ok:${subId}`,
        vars: { title: "Your subscription is active", message: `Payment of ${formatMoney(s.amount)} approved. Your ${PLANS[s.interval].label.toLowerCase()} plan runs until ${s.periodEnd.toDateString()}.` },
        recipients: [{ type: "USER", key: s.teacherUserId, name: s.teacher.displayName, userId: s.teacherUserId }],
        related: { type: "teacher_subscription", id: subId },
      });
      await audit(tx, actor, { action: "subscription.approve", entityType: "teacher_subscription", entityId: subId, summary: `Approved ${s.teacher.displayName}'s ${formatMoney(s.amount)} subscription payment${c ? ` (affiliate earns ${formatMoney(c.amount)})` : ""}` });
      return { commission: c?.amount ?? 0 };
    }
    await tx.teacherSubscription.update({ where: { id: subId }, data: { proofSubmittedAt: null, reviewNote: reason } });
    await notify(tx, {
      templateKey: "message", channels: ["IN_APP"], dedupeKey: `subproof-no:${subId}:${Date.now()}`,
      vars: { title: "Subscription payment not approved", message: `Your payment screenshot couldn't be approved: ${reason}. Please upload it again from Earnings & billing.` },
      recipients: [{ type: "USER", key: s.teacherUserId, name: s.teacher.displayName, userId: s.teacherUserId }],
      related: { type: "teacher_subscription", id: subId },
    });
    await audit(tx, actor, { action: "subscription.reject", entityType: "teacher_subscription", entityId: subId, summary: `Rejected ${s.teacher.displayName}'s subscription payment: ${reason}` });
    return { commission: 0 };
  });
}

// ───────────────────────── Teacher's own QR (class fees) ─────────────────────────
export const teacherQrSchema = z.object({ paymentQrUrl: qrUrl.optional().or(z.literal("")), paymentUpi: upiId.optional().or(z.literal("")) });

export async function setTeacherQr(actor: Actor, raw: unknown) {
  const t = await requireTeacher(actor);
  const i = teacherQrSchema.parse(raw);
  if (!i.paymentQrUrl && i.paymentUpi) throw badRequest("Upload your QR image too.", { paymentQrUrl: "Upload your QR" });
  return withScope({ userId: actor.userId }, async (tx) => {
    await tx.teacherProfile.update({ where: { id: t.id }, data: { paymentQrUrl: i.paymentQrUrl || null, paymentUpi: i.paymentUpi || null } });
    await audit(tx, actor, { action: "teacher.payment_qr", entityType: "teacher", entityId: t.id, summary: i.paymentQrUrl ? `${t.displayName} set a payment QR for class fees` : `${t.displayName} removed their payment QR` });
  });
}

/** Student uploads the screenshot of paying the teacher's QR for a class they joined. */
export async function submitFeeProof(actor: Actor, enrollmentId: string, raw: unknown) {
  if (!actor.userId) throw new AppError("Please sign in", "UNAUTHENTICATED");
  const uid = actor.userId;
  const i = feeProofSchema.parse(raw);
  await rateLimit(`feeproof:${uid}`, 20, 86_400);
  return asPlatform(async (tx) => {
    const e = await tx.postEnrollment.findFirst({ where: { id: enrollmentId, studentUserId: uid }, include: { post: { include: { teacher: true } } } });
    if (!e) throw notFound("Class");
    if (e.status !== "DUE") throw conflict("This class fee is already settled.");
    if (!e.post.teacher.paymentQrUrl) throw badRequest("This teacher hasn't added a payment QR. Pay them as agreed.");
    await ownProof(tx, i.proofUrl, uid);
    await tx.postEnrollment.update({ where: { id: e.id }, data: { proofUrl: i.proofUrl, proofRef: i.proofRef || null, proofSubmittedAt: new Date() } });
    const student = await tx.user.findUnique({ where: { id: uid }, select: { name: true } });
    await notify(tx, {
      templateKey: "message", channels: ["IN_APP"], dedupeKey: `feeproof:${e.id}:${Date.now()}`,
      vars: { title: `Payment to confirm — ${student?.name ?? "a student"}`, message: `${student?.name ?? "A student"} says they paid ${formatMoney(e.price)} for "${e.post.title}" and uploaded a screenshot. Confirm it from My posts → Students.` },
      recipients: [{ type: "USER", key: e.teacherUserId, name: e.post.teacher.displayName, userId: e.teacherUserId }],
      related: { type: "post_enrollment", id: e.id },
    });
    await audit(tx, actor, { action: "fee.proof", entityType: "post_enrollment", entityId: e.id, summary: `Uploaded payment for "${e.post.title}" (${formatMoney(e.price)})` });
  });
}

/** Teacher confirms a student paid their QR (with or without a screenshot), or sends the screenshot back. */
export async function confirmFeePayment(actor: Actor, enrollmentId: string, ok: boolean) {
  const t = await requireTeacher(actor);
  return asPlatform(async (tx) => {
    const e = await tx.postEnrollment.findFirst({ where: { id: enrollmentId, teacherId: t.id }, include: { post: { select: { title: true } } } });
    if (!e) throw notFound("Student");
    if (e.status !== "DUE") throw conflict("This fee is already settled.");
    if (!ok && !e.proofSubmittedAt) throw badRequest("There's no screenshot to reject.");
    await tx.postEnrollment.update({
      where: { id: e.id },
      data: ok ? { status: "PAID", paidVia: "TEACHER", paidAt: new Date(), markedById: actor.userId, proofSubmittedAt: null } : { proofSubmittedAt: null },
    });
    await notify(tx, {
      templateKey: "message", channels: ["IN_APP"], dedupeKey: `fee-${ok ? "ok" : "no"}:${e.id}:${Date.now()}`,
      vars: ok
        ? { title: "Payment confirmed", message: `${t.displayName} confirmed your ${formatMoney(e.price)} payment for "${e.post.title}". You're all set.` }
        : { title: "Payment not confirmed", message: `${t.displayName} couldn't find your payment for "${e.post.title}". Check the screenshot and upload it again from My classes, or message the teacher.` },
      recipients: [{ type: "USER", key: e.studentUserId, name: "Student", userId: e.studentUserId }],
      related: { type: "post_enrollment", id: e.id },
    });
    await audit(tx, actor, { action: ok ? "fee.confirm" : "fee.reject", entityType: "post_enrollment", entityId: e.id, summary: `${ok ? "Confirmed" : "Rejected"} a ${formatMoney(e.price)} payment for "${e.post.title}"` });
  });
}

/** Everything the teacher's billing UI needs to pay (or renew) their subscription by QR. */
export async function subscriptionPayView(teacherId: string) {
  const to = await platformPayTo();
  const r = await asPlatform((tx) => periodToPay(tx, teacherId));
  const plans = (Object.keys(PLANS) as BillingInterval[]).map((k) => ({ value: k, label: PLANS[k].label, amountLabel: formatMoney(PLANS[k].price) }));
  const upiHrefs = Object.fromEntries((Object.keys(PLANS) as BillingInterval[]).map((k) => [k, upiLink(to, PLANS[k].price, `Batchwise ${PLANS[k].label} plan`)]));
  const sub = r.sub;
  return {
    to, plans, upiHrefs, plan: r.teacher.billingInterval,
    due: sub ? { id: sub.id, amount: sub.amount, interval: sub.interval, periodStart: sub.periodStart, periodEnd: sub.periodEnd, renewal: r.renewal } : null,
    awaiting: sub?.proofSubmittedAt ? { at: sub.proofSubmittedAt, proofUrl: sub.proofUrl, ref: sub.proofRef } : null,
    rejected: sub && !sub.proofSubmittedAt ? sub.reviewNote : null,
    paidUntil: "paidUntil" in r ? r.paidUntil ?? null : null,
  };
}
