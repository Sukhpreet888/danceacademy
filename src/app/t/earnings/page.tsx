import { getTeacherPage, teacherOverview, userNames } from "@/server/marketplace/pages";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { fmtDate, formatMoney } from "@/lib/utils";
import { PlanCards } from "@/components/market/plan-cards";
import { ChoosePlanButton } from "@/components/market/post-actions";
import { PLANS } from "@/lib/marketplace";

export const metadata = { title: "Earnings & billing" };

export default async function EarningsPage() {
  const { teacher, db } = await getTeacherPage();
  const { balance, quota } = await teacherOverview(teacher.id);
  const sub = quota.sub;
  const [charges, subs, payouts] = await db((tx) => Promise.all([
    tx.postEnrollment.findMany({ where: { teacherId: teacher.id }, include: { post: { select: { title: true } } }, orderBy: { createdAt: "desc" }, take: 200 }),
    tx.teacherSubscription.findMany({ where: { teacherId: teacher.id }, orderBy: { periodStart: "desc" }, take: 24 }),
    tx.teacherPayout.findMany({ where: { teacherId: teacher.id }, orderBy: { paidAt: "desc" }, take: 100 }),
  ]));
  const names = await userNames(charges.map((c) => c.studentUserId));
  return (
    <>
      <PageHeader title="Earnings & billing" description="You earn 70% of every class fee once the platform marks it paid. Payouts are recorded by the platform." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Earned (paid fees)" value={formatMoney(balance.earned)} tone="green" />
        <StatCard label="Pending (unpaid fees)" value={formatMoney(balance.pending)} tone="amber" />
        <StatCard label="Paid out to you" value={formatMoney(balance.paidOut)} />
        <StatCard label="Balance owed to you" value={formatMoney(balance.balance)} tone="blue" />
      </div>
      <Section title="Your plan" className="mt-6" description={sub.interval === teacher.billingInterval
        ? `You're on the ${PLANS[sub.interval].label.toLowerCase()} plan. Current period ${fmtDate(sub.periodStart)} – ${fmtDate(sub.periodEnd)} (${sub.status === "PAID" ? "paid" : sub.status === "WAIVED" ? "waived" : "payment due"}).`
        : `This period is on the ${PLANS[sub.interval].label.toLowerCase()} plan (already paid). You switch to ${PLANS[teacher.billingInterval].label.toLowerCase()} from ${fmtDate(sub.periodEnd)}.`}>
        <PlanCards current={teacher.billingInterval} action={(k) => <ChoosePlanButton interval={k} current={teacher.billingInterval === k} />} />
        <p className="mt-3 text-xs text-muted-foreground">Switching while the current period is unpaid changes it straight away; otherwise the new plan starts at your next renewal. Payments are made to the platform and confirmed by the Batchwise team.</p>
      </Section>
      <Section title="Class fees" className="mt-6" flush>
        {charges.length === 0 ? <EmptyState title="No students have joined yet" /> : (
          <Table>
            <THead><TR><TH>Date</TH><TH>Student</TH><TH>Class</TH><TH className="text-right">Fee</TH><TH className="text-right">Platform 30%</TH><TH className="text-right">You 70%</TH><TH>Status</TH></TR></THead>
            <TBody>{charges.map((c) => (
              <TR key={c.id}><TD>{fmtDate(c.createdAt)}</TD><TD>{names.get(c.studentUserId) ?? "Student"}</TD><TD className="max-w-[220px] truncate">{c.post.title}</TD>
                <TD className="text-right">{formatMoney(c.price)}</TD><TD className="text-right text-muted-foreground">{formatMoney(c.platformShare)}</TD><TD className="text-right font-medium">{formatMoney(c.teacherShare)}</TD><TD><StatusBadge status={c.status} /></TD></TR>
            ))}</TBody>
          </Table>
        )}
      </Section>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Subscription periods" flush>
          <Table>
            <THead><TR><TH>Period</TH><TH>Plan</TH><TH className="text-right">Amount</TH><TH>Status</TH></TR></THead>
            <TBody>{subs.map((s) => <TR key={s.id}><TD>{fmtDate(s.periodStart)} – {fmtDate(s.periodEnd)}</TD><TD>{PLANS[s.interval].label}</TD><TD className="text-right">{formatMoney(s.amount)}</TD><TD><StatusBadge status={s.status} /></TD></TR>)}</TBody>
          </Table>
        </Section>
        <Section title="Payouts" flush>
          {payouts.length === 0 ? <EmptyState title="No payouts yet" /> : (
            <Table>
              <THead><TR><TH>Date</TH><TH>Method</TH><TH>Reference</TH><TH className="text-right">Amount</TH></TR></THead>
              <TBody>{payouts.map((p) => <TR key={p.id}><TD>{fmtDate(p.paidAt)}</TD><TD>{p.method ?? "—"}</TD><TD>{p.reference ?? "—"}</TD><TD className="text-right">{formatMoney(p.amount)}</TD></TR>)}</TBody>
            </Table>
          )}
        </Section>
      </div>
    </>
  );
}
