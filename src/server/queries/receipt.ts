import type { Tx } from "../db";
import { summarise } from "../services/fees";
import { todayStr } from "../tz";

export async function loadReceipt(tx: Tx, paymentId: string, tz: string) {
  const p = await tx.payment.findFirst({
    where: { id: paymentId },
    include: {
      student: { include: { guardians: { take: 1 } } },
      enrolment: { include: { batch: { include: { service: true } }, invoices: { include: { items: true } }, payments: true } },
      allocations: { include: { invoice: true } },
      refundOf: true,
    },
  });
  if (!p) return null;
  const org = await tx.organisation.findUniqueOrThrow({ where: { id: p.organisationId } });
  const summary = summarise(p.enrolment, p.enrolment.invoices, p.enrolment.payments, todayStr(tz));
  return { p, org, summary, tz };
}
export type ReceiptData = NonNullable<Awaited<ReturnType<typeof loadReceipt>>>;
