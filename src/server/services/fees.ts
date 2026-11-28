import { z } from "zod";
import type { FeePlanType, InvoiceItemKind, InvoiceStatus, Prisma } from "@prisma/client";
import { audit } from "../audit";
import { assertPerm, assertWrite, type OrgCtx } from "../context";
import type { Tx } from "../db";
import { badRequest, conflict, notFound } from "../errors";
import { addMonthsStr, dateOnly, dayStr, todayStr } from "../tz";
import { formatMoney, humanize, toPaise, fmtDay } from "@/lib/utils";
import { notify, studentAudience, orgNotifyGuardians } from "../notify/enqueue";

// ───────────── Sequences ─────────────
export async function nextNumber(tx: Tx, orgId: string, kind: "invoice" | "receipt" | "student") {
  const col = kind === "invoice" ? "nextInvoiceSeq" : kind === "receipt" ? "nextReceiptSeq" : "nextStudentSeq";
  // Row-locking UPDATE ... RETURNING guarantees gap-free, unique numbers under concurrency.
  const rows = await tx.$queryRawUnsafe<{ seq: number; prefix: string }[]>(
    `UPDATE organisation_settings SET "${col}" = "${col}" + 1 WHERE "organisationId" = $1::uuid
     RETURNING "${col}" - 1 AS seq, ${kind === "invoice" ? `"invoicePrefix"` : kind === "receipt" ? `"receiptPrefix"` : `"studentIdPrefix"`} AS prefix`,
    orgId,
  );
  const r = rows[0];
  if (!r) throw new Error("Organisation settings missing");
  const year = new Date().getFullYear().toString().slice(2);
  return kind === "student" ? `${r.prefix}-${String(r.seq).padStart(4, "0")}` : `${r.prefix}-${year}-${String(r.seq).padStart(5, "0")}`;
}

// ───────────── Instalment planning ─────────────
export interface PlannedInvoice {
  instalmentNo: number;
  dueDate: string;
  items: { kind: InvoiceItemKind; description: string; amount: number }[];
}

/** Split `total` into `n` integer parts; remainder goes on the last part so the sum is exact. */
function split(total: number, n: number) {
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - base * (n - 1) : base));
}

export function planInvoices(opts: {
  planType: FeePlanType;
  totalFee: number;
  registrationFee: number;
  discount: number;
  scholarship: number;
  instalmentCount: number;
  firstDueDate: string;
  custom?: { dueDate: string; amount: number }[];
  label: string;
}): PlannedInvoice[] {
  const { totalFee, registrationFee, discount, scholarship } = opts;
  if (discount + scholarship > totalFee + registrationFee) throw badRequest("Discount and scholarship exceed the fee");
  let parts: { dueDate: string; amount: number }[];
  if (opts.planType === "CUSTOM") {
    if (!opts.custom?.length) throw badRequest("Add at least one instalment");
    const sum = opts.custom.reduce((a, c) => a + c.amount, 0);
    if (sum !== totalFee) throw badRequest(`Custom instalments add up to ${formatMoney(sum)}, but the course fee is ${formatMoney(totalFee)}`);
    parts = [...opts.custom].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  } else {
    const n = opts.planType === "ONE_TIME" ? 1 : Math.max(1, opts.instalmentCount);
    const step = opts.planType === "QUARTERLY" ? 3 : 1;
    parts = split(totalFee, n).map((amount, i) => ({ dueDate: addMonthsStr(opts.firstDueDate, i * step), amount }));
  }
  const n = parts.length;
  const discShares = split(discount, n);
  const schShares = split(scholarship, n);
  const kindLabel = opts.planType === "MONTHLY" ? "Monthly fee" : opts.planType === "QUARTERLY" ? "Quarterly fee" : n === 1 ? "Course fee" : "Instalment";
  return parts.map((p, i) => {
    const items: PlannedInvoice["items"] = [
      { kind: "COURSE_FEE", description: n === 1 ? `Course fee — ${opts.label}` : `${kindLabel} ${i + 1}/${n} — ${opts.label}`, amount: p.amount },
    ];
    if (i === 0 && registrationFee > 0) items.push({ kind: "REGISTRATION_FEE", description: "Registration fee", amount: registrationFee });
    if (discShares[i]! > 0) items.push({ kind: "DISCOUNT", description: "Discount", amount: -discShares[i]! });
    if (schShares[i]! > 0) items.push({ kind: "SCHOLARSHIP", description: "Scholarship", amount: -schShares[i]! });
    // If a discount share exceeds an instalment (e.g. heavily discounted first part), it is clamped so totals stay ≥ 0;
    // the remainder carries to the next instalment.
    return { instalmentNo: i + 1, dueDate: p.dueDate, items };
  }).reduce<PlannedInvoice[]>((acc, inv, idx, arr) => {
    const total = inv.items.reduce((a, x) => a + x.amount, 0);
    if (total < 0 && idx < arr.length - 1) {
      const carry = -total;
      inv.items.push({ kind: "OTHER", description: "Discount carried to next instalment", amount: carry });
      arr[idx + 1]!.items.push({ kind: "DISCOUNT", description: "Discount carried forward", amount: -carry });
    }
    acc.push(inv);
    return acc;
  }, []);
}

export async function createInvoices(tx: Tx, ctx: OrgCtx, enrolment: { id: string; studentId: string }, planned: PlannedInvoice[]) {
  const issue = dateOnly(todayStr(ctx.org.timezone));
  for (const p of planned) {
    const number = await nextNumber(tx, ctx.org.id, "invoice");
    await tx.feeInvoice.create({
      data: {
        organisationId: ctx.org.id, enrolmentId: enrolment.id, studentId: enrolment.studentId, number, instalmentNo: p.instalmentNo,
        issueDate: issue, dueDate: dateOnly(p.dueDate),
        items: { create: p.items.map((it) => ({ ...it, organisationId: ctx.org.id })) },
      },
    });
  }
  await reallocate(tx, enrolment.id, ctx.org.timezone);
}

// ───────────── Ledger allocation ─────────────
/**
 * Deterministically recompute allocations for an enrolment from the ledger:
 * net value of each completed payment (minus its refunds) is applied FIFO to invoices by due date.
 * Invoice totals/amountPaid/status are derived caches refreshed here, inside the caller's transaction.
 */
export async function reallocate(tx: Tx, enrolmentId: string, tz: string) {
  const [invoices, payments] = await Promise.all([
    tx.feeInvoice.findMany({ where: { enrolmentId, voidedAt: null }, include: { items: true }, orderBy: [{ dueDate: "asc" }, { instalmentNo: "asc" }] }),
    tx.payment.findMany({ where: { enrolmentId, status: "COMPLETED" }, orderBy: [{ paidAt: "asc" }, { createdAt: "asc" }] }),
  ]);
  const refunds = new Map<string, number>();
  for (const p of payments.filter((p) => p.type === "REFUND")) refunds.set(p.refundOfId!, (refunds.get(p.refundOfId!) ?? 0) + p.amount);
  const credits = payments.filter((p) => p.type === "PAYMENT").map((p) => ({ id: p.id, left: Math.max(0, p.amount - (refunds.get(p.id) ?? 0)) }));

  await tx.paymentAllocation.deleteMany({ where: { invoiceId: { in: invoices.map((i) => i.id) } } });
  const allocs: Prisma.PaymentAllocationCreateManyInput[] = [];
  const today = todayStr(tz);
  let ci = 0;
  for (const inv of invoices) {
    const total = Math.max(0, inv.items.reduce((a, it) => a + it.amount, 0));
    let paid = 0;
    while (paid < total && ci < credits.length) {
      const c = credits[ci]!;
      const take = Math.min(c.left, total - paid);
      if (take > 0) {
        allocs.push({ organisationId: inv.organisationId, paymentId: c.id, invoiceId: inv.id, amount: take });
        paid += take;
        c.left -= take;
      }
      if (c.left === 0) ci++;
    }
    const status: InvoiceStatus = paid >= total ? "PAID" : dayStr(inv.dueDate) < today ? "OVERDUE" : paid > 0 ? "PARTIALLY_PAID" : "PENDING";
    if (inv.total !== total || inv.amountPaid !== paid || inv.status !== status) {
      await tx.feeInvoice.update({ where: { id: inv.id }, data: { total, amountPaid: paid, status } });
    }
  }
  if (allocs.length) await tx.paymentAllocation.createMany({ data: allocs });
}

export type EnrolmentPaymentStatus = "PAID" | "PARTIALLY_PAID" | "PENDING" | "OVERDUE" | "REFUNDED";

export interface FeeSummary {
  totalFee: number;
  registrationFee: number;
  discount: number;
  scholarship: number;
  lateFees: number;
  finalPayable: number;
  amountPaid: number;
  refunded: number;
  outstanding: number;
  advance: number;
  nextDue: { date: Date; amount: number } | null;
  overdueAmount: number;
  status: EnrolmentPaymentStatus;
}

/** All figures derived from invoice items and the payment ledger — never from a stored balance. */
export function summarise(
  enrolment: { totalFee: number; registrationFee: number; discount: number; scholarship: number },
  invoices: { total: number; amountPaid: number; dueDate: Date; status: InvoiceStatus; voidedAt: Date | null; items?: { kind: InvoiceItemKind; amount: number }[] }[],
  payments: { type: "PAYMENT" | "REFUND"; amount: number; status: "COMPLETED" | "VOID" }[],
  today: string,
): FeeSummary {
  const live = invoices.filter((i) => !i.voidedAt && i.status !== "VOID");
  const finalPayable = live.reduce((a, i) => a + i.total, 0);
  const gross = payments.filter((p) => p.status === "COMPLETED" && p.type === "PAYMENT").reduce((a, p) => a + p.amount, 0);
  const refunded = payments.filter((p) => p.status === "COMPLETED" && p.type === "REFUND").reduce((a, p) => a + p.amount, 0);
  const amountPaid = gross - refunded;
  const lateFees = live.flatMap((i) => i.items ?? []).filter((it) => it.kind === "LATE_FEE").reduce((a, it) => a + it.amount, 0);
  const outstanding = Math.max(0, finalPayable - amountPaid);
  const unpaid = live.filter((i) => i.amountPaid < i.total).sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  const overdueAmount = unpaid.filter((i) => dayStr(i.dueDate) < today).reduce((a, i) => a + i.total - i.amountPaid, 0);
  const next = unpaid[0];
  let status: EnrolmentPaymentStatus = outstanding === 0 ? "PAID" : overdueAmount > 0 ? "OVERDUE" : amountPaid > 0 ? "PARTIALLY_PAID" : "PENDING";
  if (refunded > 0 && gross > 0 && amountPaid === 0) status = "REFUNDED";
  return {
    totalFee: enrolment.totalFee, registrationFee: enrolment.registrationFee, discount: enrolment.discount, scholarship: enrolment.scholarship,
    lateFees, finalPayable, amountPaid, refunded, outstanding, advance: Math.max(0, amountPaid - finalPayable),
    nextDue: next ? { date: next.dueDate, amount: next.total - next.amountPaid } : null, overdueAmount, status,
  };
}

export async function enrolmentSummary(tx: Tx, enrolmentId: string, tz: string) {
  const e = await tx.enrolment.findFirst({ where: { id: enrolmentId }, include: { invoices: { include: { items: true } }, payments: true } });
  if (!e) throw notFound("Enrolment");
  return summarise(e, e.invoices, e.payments, todayStr(tz));
}

// ───────────── Payments ─────────────
export const paymentSchema = z.object({
  enrolmentId: z.string().uuid(),
  amount: z.coerce.number().positive("Enter an amount").max(10_000_000),
  method: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CARD", "OTHER"]),
  reference: z.string().trim().max(100).optional().or(z.literal("")),
  paidAt: z.string().optional().or(z.literal("")),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
  allowAdvance: z.boolean().default(true),
});

/** Record an offline payment. Appends to the ledger; balances are recomputed from it. */
export async function recordPayment(ctx: OrgCtx, raw: unknown) {
  assertPerm(ctx, "fees.manage");
  assertWrite(ctx);
  const i = paymentSchema.parse(raw);
  const amount = toPaise(i.amount);
  if ((i.method === "UPI" || i.method === "BANK_TRANSFER" || i.method === "CARD") && !i.reference) {
    throw badRequest("A transaction reference is required for this payment method", { reference: "Required" });
  }
  return ctx.db(async (tx) => {
    // Serialise concurrent payments for the same enrolment.
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM enrolments WHERE id = ${i.enrolmentId}::uuid FOR UPDATE`;
    if (!locked.length) throw notFound("Enrolment");
    const e = await tx.enrolment.findUniqueOrThrow({ where: { id: i.enrolmentId }, include: { student: true, batch: true, invoices: { include: { items: true } }, payments: true } });
    if (e.status === "CANCELLED") throw conflict("This enrolment is cancelled.");
    const before = summarise(e, e.invoices, e.payments, todayStr(ctx.org.timezone));
    if (!i.allowAdvance && amount > before.outstanding) throw badRequest(`Amount exceeds the outstanding balance of ${formatMoney(before.outstanding)}`, { amount: "Too high" });
    const paidAt = i.paidAt ? new Date(i.paidAt) : new Date();
    if (paidAt.getTime() > Date.now() + 60_000) throw badRequest("Payment date cannot be in the future", { paidAt: "In the future" });
    const receiptNumber = await nextNumber(tx, ctx.org.id, "receipt");
    const payment = await tx.payment.create({
      data: {
        organisationId: ctx.org.id, studentId: e.studentId, enrolmentId: e.id, type: "PAYMENT", amount, method: i.method,
        reference: i.reference || null, receiptNumber, paidAt, recordedById: ctx.actor.userId, recordedByName: ctx.actor.name, notes: i.notes || null,
      },
    });
    await reallocate(tx, e.id, ctx.org.timezone);
    const after = await enrolmentSummary(tx, e.id, ctx.org.timezone);
    await notify(tx, {
      orgId: ctx.org.id, templateKey: "payment.receipt", dedupeKey: `receipt:${payment.id}`,
      vars: { amount: formatMoney(amount), method: humanize(i.method), batch: e.batch.name, date: fmtDay(dateOnly(todayStr(ctx.org.timezone))), receipt: receiptNumber, outstanding: formatMoney(after.outstanding), org: ctx.org.name },
      recipients: await studentAudience(tx, e.studentId, { guardians: await orgNotifyGuardians(tx, ctx.org.id) }),
      related: { type: "payment", id: payment.id },
    });
    await audit(tx, ctx.actor, {
      orgId: ctx.org.id, action: "payment.record", entityType: "payment", entityId: payment.id,
      summary: `Recorded ${formatMoney(amount)} (${humanize(i.method)}) from ${e.student.fullName} — receipt ${receiptNumber}`,
      before: { outstanding: before.outstanding, paid: before.amountPaid }, after: { outstanding: after.outstanding, paid: after.amountPaid },
    });
    return { payment, summary: after };
  });
}

export const refundSchema = z.object({
  amount: z.coerce.number().positive().max(10_000_000),
  method: z.enum(["CASH", "UPI", "BANK_TRANSFER", "CARD", "OTHER"]),
  reference: z.string().trim().max(100).optional().or(z.literal("")),
  reason: z.string().trim().min(3).max(300),
});

export async function refundPayment(ctx: OrgCtx, paymentId: string, raw: unknown) {
  assertPerm(ctx, "fees.refund");
  assertWrite(ctx);
  const i = refundSchema.parse(raw);
  const amount = toPaise(i.amount);
  return ctx.db(async (tx) => {
    const p = await tx.payment.findFirst({ where: { id: paymentId, type: "PAYMENT", status: "COMPLETED" }, include: { refunds: { where: { status: "COMPLETED" } }, student: true } });
    if (!p) throw notFound("Payment");
    await tx.$queryRaw`SELECT id FROM enrolments WHERE id = ${p.enrolmentId}::uuid FOR UPDATE`;
    const refundable = p.amount - p.refunds.reduce((a, r) => a + r.amount, 0);
    if (amount > refundable) throw badRequest(`At most ${formatMoney(refundable)} can be refunded on this payment`, { amount: "Too high" });
    const receiptNumber = await nextNumber(tx, ctx.org.id, "receipt");
    const refund = await tx.payment.create({
      data: {
        organisationId: ctx.org.id, studentId: p.studentId, enrolmentId: p.enrolmentId, type: "REFUND", refundOfId: p.id, amount, method: i.method,
        reference: i.reference || null, receiptNumber, paidAt: new Date(), recordedById: ctx.actor.userId, recordedByName: ctx.actor.name, notes: i.reason,
      },
    });
    await reallocate(tx, p.enrolmentId, ctx.org.timezone);
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "payment.refund", entityType: "payment", entityId: refund.id, summary: `Refunded ${formatMoney(amount)} to ${p.student.fullName} against ${p.receiptNumber}: ${i.reason}` });
    return refund;
  });
}

/** Void an erroneous entry (kept in the ledger, excluded from balances). */
export async function voidPayment(ctx: OrgCtx, paymentId: string, reason: string) {
  assertPerm(ctx, "fees.refund");
  assertWrite(ctx);
  if (!reason || reason.trim().length < 3) throw badRequest("A reason is required", { reason: "Required" });
  return ctx.db(async (tx) => {
    const p = await tx.payment.findFirst({ where: { id: paymentId, status: "COMPLETED" }, include: { refunds: { where: { status: "COMPLETED" } } } });
    if (!p) throw notFound("Payment");
    if (p.refunds.length) throw conflict("Void the refunds on this payment first.");
    await tx.$queryRaw`SELECT id FROM enrolments WHERE id = ${p.enrolmentId}::uuid FOR UPDATE`;
    await tx.payment.update({ where: { id: p.id }, data: { status: "VOID", voidedAt: new Date(), voidReason: reason } });
    await reallocate(tx, p.enrolmentId, ctx.org.timezone);
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "payment.void", entityType: "payment", entityId: p.id, summary: `Voided ${p.receiptNumber} (${formatMoney(p.amount)}): ${reason}`, before: { status: "COMPLETED" }, after: { status: "VOID" } });
  });
}

export const adjustmentSchema = z.object({
  invoiceId: z.string().uuid(),
  kind: z.enum(["DISCOUNT", "SCHOLARSHIP", "LATE_FEE", "OTHER"]),
  description: z.string().trim().min(2).max(120),
  amount: z.coerce.number().positive().max(10_000_000),
});

/** Add a line item (discount/scholarship reduce, late fee/other increase) to an invoice. */
export async function addInvoiceAdjustment(ctx: OrgCtx, raw: unknown) {
  assertPerm(ctx, "fees.manage");
  assertWrite(ctx);
  const i = adjustmentSchema.parse(raw);
  return ctx.db(async (tx) => {
    const inv = await tx.feeInvoice.findFirst({ where: { id: i.invoiceId, voidedAt: null }, include: { items: true } });
    if (!inv) throw notFound("Invoice");
    const signed = ["DISCOUNT", "SCHOLARSHIP"].includes(i.kind) ? -toPaise(i.amount) : toPaise(i.amount);
    const newTotal = inv.items.reduce((a, it) => a + it.amount, 0) + signed;
    if (newTotal < 0) throw badRequest("Adjustment would make the invoice negative", { amount: "Too high" });
    await tx.invoiceItem.create({ data: { organisationId: ctx.org.id, invoiceId: inv.id, kind: i.kind, description: i.description, amount: signed } });
    if (i.kind === "DISCOUNT" || i.kind === "SCHOLARSHIP") {
      await tx.enrolment.update({ where: { id: inv.enrolmentId }, data: i.kind === "DISCOUNT" ? { discount: { increment: -signed } } : { scholarship: { increment: -signed } } });
    }
    await reallocate(tx, inv.enrolmentId, ctx.org.timezone);
    await audit(tx, ctx.actor, { orgId: ctx.org.id, action: "invoice.adjust", entityType: "fee_invoice", entityId: inv.id, summary: `${humanize(i.kind)} ${formatMoney(Math.abs(signed))} on ${inv.number}: ${i.description}` });
  });
}

/** Daily job: mark overdue invoices and apply the organisation's late fee once per invoice. */
export async function applyOverdueAndLateFees(tx: Tx, org: { id: string; timezone: string }) {
  const today = todayStr(org.timezone);
  const settings = await tx.organisationSettings.findUnique({ where: { organisationId: org.id } });
  const overdue = await tx.feeInvoice.findMany({
    where: { organisationId: org.id, voidedAt: null, status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] }, dueDate: { lt: dateOnly(today) } },
    include: { items: { where: { kind: "LATE_FEE" } } },
  });
  const touched = new Set<string>();
  let lateFees = 0;
  for (const inv of overdue) {
    if (inv.amountPaid >= inv.total) continue;
    touched.add(inv.enrolmentId);
    if (settings && settings.lateFeeAmount > 0 && inv.items.length === 0) {
      const graceEnd = new Date(inv.dueDate.getTime() + settings.lateFeeGraceDays * 86_400_000);
      if (dayStr(graceEnd) < today) {
        await tx.invoiceItem.create({ data: { organisationId: org.id, invoiceId: inv.id, kind: "LATE_FEE", description: "Late payment fee", amount: settings.lateFeeAmount } });
        lateFees++;
      }
    }
  }
  for (const id of touched) await reallocate(tx, id, org.timezone);
  return { overdue: touched.size, lateFees };
}
