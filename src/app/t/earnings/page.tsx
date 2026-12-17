import { getTeacherPage, teacherOverview, userNames } from "@/server/marketplace/pages";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { fmtDate, formatMoney } from "@/lib/utils";
import { PlanCards } from "@/components/market/plan-cards";
import { ChoosePlanButton } from "@/components/market/post-actions";
import { MARKET, PLANS } from "@/lib/marketplace";
import { subscriptionPayView } from "@/server/marketplace/payments";
import { PayQr, StartSubscriptionButton, TeacherQrForm } from "@/components/market/payments";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Earnings & billing" };

export default async function EarningsPage() {
  const { teacher, db } = await getTeacherPage();
  const { balance, subscription } = await teacherOverview(teacher.id);
  const sub = subscription.sub;
  const [charges, subs, payouts] = await db((tx) => Promise.all([
    tx.postEnrollment.findMany({ where: { teacherId: teacher.id }, include: { post: { select: { title: true } } }, orderBy: { createdAt: "desc" }, take: 200 }),
    tx.teacherSubscription.findMany({ where: { teacherId: teacher.id }, orderBy: { periodStart: "desc" }, take: 24 }),
    tx.teacherPayout.findMany({ where: { teacherId: teacher.id }, orderBy: { paidAt: "desc" }, take: 100 }),
  ]));
  const names = await userNames(charges.map((c) => c.studentUserId));
  const pay = await subscriptionPayView(teacher.id);
  return (
    <>
      <PageHeader title="Earnings & billing" description="Pay your subscription by UPI QR, add your own QR so students can pay you, and track class fees." />
      <SubscriptionPay pay={pay} />
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Paid to you directly" value={formatMoney(balance.collectedDirect)} hint="Students who paid your QR" tone="green" />
        <StatCard label="Earned via Nexora Tutors" value={formatMoney(balance.earned)} hint={`Your 70% of fees the platform collected · ${formatMoney(balance.paidOut)} paid out`} />
        <StatCard label="Pending (unpaid fees)" value={formatMoney(balance.pending)} tone="amber" />
        <StatCard label={balance.balance < 0 ? "You owe Nexora Tutors" : "Balance owed to you"} value={formatMoney(Math.abs(balance.balance))} hint={balance.platformFeeOwed ? `after ${formatMoney(balance.platformFeeOwed)} platform fee on direct payments` : undefined} tone={balance.balance < 0 ? "amber" : "blue"} />
      </div>
      <Section title="Your payment QR for class fees" className="mt-6" description={teacher.paymentQrUrl
        ? `Students who join your classes see this QR, pay you ${formatMoney(MARKET.classPrice)} directly and upload a screenshot. Confirm it under My posts → Students. You keep the full fee; the ${formatMoney(MARKET.platformShare)} platform share is deducted from your balance.`
        : "Required: add your UPI QR. You can't publish classes or take students until you do — students pay their class fee straight to it."}>
        <div className="flex flex-wrap items-start gap-6">
          {teacher.paymentQrUrl && <div className="w-64"><PayQr to={{ qrUrl: teacher.paymentQrUrl, upiId: teacher.paymentUpi ?? "", payee: teacher.displayName }} amountLabel={formatMoney(MARKET.classPrice)} caption="What students see" /></div>}
          <TeacherQrForm has={!!teacher.paymentQrUrl} initial={{ paymentQrUrl: teacher.paymentQrUrl ?? "", paymentUpi: teacher.paymentUpi ?? "" }} />
        </div>
      </Section>
      <Section title="Your plan" className="mt-6" description={sub.interval === teacher.billingInterval
        ? `You're on the ${PLANS[sub.interval].label.toLowerCase()} plan. Current period ${fmtDate(sub.periodStart)} – ${fmtDate(sub.periodEnd)} (${sub.status === "PAID" ? "paid" : sub.status === "WAIVED" ? "waived" : "payment due"}).`
        : `This period is on the ${PLANS[sub.interval].label.toLowerCase()} plan (already paid). You switch to ${PLANS[teacher.billingInterval].label.toLowerCase()} from ${fmtDate(sub.periodEnd)}.`}>
        <PlanCards current={teacher.billingInterval} action={(k) => <ChoosePlanButton interval={k} current={teacher.billingInterval === k} />} />
        <p className="mt-3 text-xs text-muted-foreground">Switching while the current period is unpaid changes it straight away; otherwise the new plan starts at your next renewal. Pay by UPI QR and upload the screenshot; the Nexora Tutors team approves it.</p>
      </Section>
      <Section title="Class fees" className="mt-6" flush>
        {charges.length === 0 ? <EmptyState title="No students have joined yet" /> : (
          <Table>
            <THead><TR><TH>Date</TH><TH>Student</TH><TH>Class</TH><TH className="text-right">Fee</TH><TH className="text-right">Platform 30%</TH><TH className="text-right">You 70%</TH><TH>Status</TH></TR></THead>
            <TBody>{charges.map((c) => (
              <TR key={c.id}><TD>{fmtDate(c.createdAt)}</TD><TD>{names.get(c.studentUserId) ?? "Student"}</TD><TD className="max-w-[220px] truncate">{c.post.title}</TD>
                <TD className="text-right">{formatMoney(c.price)}</TD><TD className="text-right text-muted-foreground">{formatMoney(c.platformShare)}</TD><TD className="text-right font-medium">{formatMoney(c.teacherShare)}</TD><TD><StatusBadge status={c.status} />{c.status === "PAID" && <div className="text-[11px] text-muted-foreground">{c.paidVia === "TEACHER" ? "Paid to you" : "Via Nexora Tutors"}</div>}{c.status === "DUE" && c.proofSubmittedAt && <div className="text-[11px] text-amber-700">Screenshot to check</div>}</TD></TR>
            ))}</TBody>
          </Table>
        )}
      </Section>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Subscription periods" flush>
          <Table>
            <THead><TR><TH>Period</TH><TH>Plan</TH><TH className="text-right">Amount</TH><TH>Status</TH></TR></THead>
            <TBody>{subs.map((s) => <TR key={s.id}><TD>{fmtDate(s.periodStart)} – {fmtDate(s.periodEnd)}</TD><TD>{PLANS[s.interval].label}</TD><TD className="text-right">{formatMoney(s.amount)}</TD><TD><StatusBadge status={s.status} />{s.status === "DUE" && s.proofSubmittedAt && <div className="text-[11px] text-amber-700">Awaiting approval</div>}</TD></TR>)}</TBody>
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

type PayView = Awaited<ReturnType<typeof subscriptionPayView>>;

function SubscriptionPay({ pay }: { pay: PayView }) {
  const { due, awaiting, rejected } = pay;
  const btn = (label: string, variant: "default" | "outline" = "default") => <StartSubscriptionButton to={pay.to} plan={(due?.interval ?? pay.plan) as "MONTHLY" | "YEARLY"} plans={pay.plans} upiHrefs={pay.upiHrefs} label={label} variant={variant} />;
  if (!due) return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-4 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
      <div><div className="font-semibold">Subscription active</div><div className="text-sm">Paid until {pay.paidUntil ? fmtDate(pay.paidUntil) : "—"}. You can renew in the last week before it ends.</div></div>
      <Badge tone="green" dot>Active</Badge>
    </div>
  );
  if (awaiting) return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-300 bg-blue-50 px-5 py-4 text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200">
      <div>
        <div className="font-semibold">Payment sent for approval</div>
        <div className="text-sm">You uploaded a {formatMoney(due.amount)} payment on {fmtDate(awaiting.at)}{awaiting.ref ? ` (ref ${awaiting.ref})` : ""}. Your subscription activates as soon as the Nexora Tutors team approves it.</div>
        {awaiting.proofUrl && <a href={awaiting.proofUrl} target="_blank" rel="noreferrer" className="text-xs underline">View your screenshot</a>}
      </div>
      <div className="flex items-center gap-2"><Badge tone="blue" dot>Awaiting approval</Badge>{btn("Re-upload", "outline")}</div>
    </div>
  );
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-semibold">{due.renewal ? "Renew your subscription" : "Start your subscription"}</div>
          <div className="text-sm">{formatMoney(due.amount)} for {fmtDate(due.periodStart)} – {fmtDate(due.periodEnd)} ({PLANS[due.interval].label.toLowerCase()}). Scan the Nexora Tutors QR with any UPI app, then upload the payment screenshot for approval.</div>
        </div>
        {btn(due.renewal ? "Renew subscription" : "Start subscription")}
      </div>
      {rejected && <div className="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"><b>Your last screenshot wasn&apos;t approved:</b> {rejected}</div>}
    </div>
  );
}
