import Link from "next/link";
import { requireSuperAdmin } from "@/server/web/session";
import { asPlatform } from "@/server/db";
import { currentSubscription, subscriptionActive, teacherBalance } from "@/server/marketplace/service";
import { userNames } from "@/server/marketplace/pages";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge, TabLinks } from "@/components/app/page";
import { ChargeMenu, SubscriptionMenu, TeacherMenu } from "@/components/market/admin-actions";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { fmtDate, fmtDateTime, formatMoney } from "@/lib/utils";
import { ReviewDemoFeeButtons, ReviewProofButtons } from "@/components/market/payments";
import { Badge } from "@/components/ui/badge";
import { MARKET, PLANS } from "@/lib/marketplace";
import { formatPhone, slotName } from "@/lib/tutoring";
import { demoDone } from "@/server/marketplace/demos";

export const metadata = { title: "Marketplace" };

type Tab = "approvals" | "teachers" | "students" | "fees" | "subscriptions" | "payouts";

export default async function MarketplaceAdmin({ searchParams }: { searchParams: Promise<{ tab?: string; status?: string }> }) {
  await requireSuperAdmin();
  const sp = await searchParams;
  const pendingCount = await asPlatform(async (tx) => (await tx.teacherSubscription.count({ where: { status: "DUE", proofSubmittedAt: { not: null } } })) + (await tx.studentPreference.count({ where: { feeStatus: "DUE", feeProofSubmittedAt: { not: null } } })));
  const tab = (["approvals", "teachers", "students", "fees", "subscriptions", "payouts"].includes(sp.tab ?? "") ? sp.tab : pendingCount ? "approvals" : "teachers") as Tab;
  const status = ["DUE", "PAID", "WAIVED", "REFUNDED"].includes(sp.status ?? "") ? sp.status as "DUE" | "PAID" | "WAIVED" | "REFUNDED" : undefined;

  const data = await asPlatform(async (tx) => {
    const [feeAgg, subAgg, payoutAgg, teachers] = await Promise.all([
      tx.postEnrollment.groupBy({ by: ["status"], _sum: { price: true, platformShare: true, teacherShare: true }, _count: true }),
      tx.teacherSubscription.groupBy({ by: ["status"], _sum: { amount: true }, _count: true }),
      tx.teacherPayout.aggregate({ _sum: { amount: true } }),
      tx.teacherProfile.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { posts: true } }, affiliate: { select: { code: true, status: true, user: { select: { name: true } } } } } }),
    ]);
    const now = new Date();
    const rows = [];
    for (const t of teachers) {
      const sub = await currentSubscription(tx, t, now);
      rows.push({ t, sub, active: subscriptionActive(sub, now), bal: await teacherBalance(tx, t.id) });
    }
    return { feeAgg, subAgg, paidOut: payoutAgg._sum.amount ?? 0, rows };
  });
  const fee = (s: string) => data.feeAgg.find((f) => f.status === s);
  const paidFees = fee("PAID");
  const subPaid = data.subAgg.find((s) => s.status === "PAID")?._sum.amount ?? 0;
  const subDue = data.subAgg.find((s) => s.status === "DUE")?._sum.amount ?? 0;
  const platformFromFees = paidFees?._sum.platformShare ?? 0;
  const teacherEarned = paidFees?._sum.teacherShare ?? 0;

  return (
    <>
      <PageHeader title="Teacher marketplace" description="Teacher subscriptions (₹200/month or ₹2,000/year) and class fees (₹100 per student, all to the teacher; fees before 17 Dec had a ₹30 platform share). Teachers pay subscriptions to your UPI QR and upload a screenshot for you to approve; students can pay teachers' own QRs directly." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Platform revenue (collected)" value={formatMoney(subPaid + platformFromFees)} hint={`${formatMoney(subPaid)} subscriptions + ${formatMoney(platformFromFees)} class-fee share`} tone="green" />
        <StatCard label="Outstanding to platform" value={formatMoney(subDue + (fee("DUE")?._sum.platformShare ?? 0))} hint={`${formatMoney(subDue)} subscriptions + ${formatMoney(fee("DUE")?._sum.platformShare ?? 0)} fee share`} tone="amber" />
        <StatCard label="Class fees collected" value={formatMoney(paidFees?._sum.price ?? 0)} hint={`${paidFees?._count ?? 0} paid · ${fee("DUE")?._count ?? 0} due (${formatMoney(fee("DUE")?._sum.price ?? 0)})`} />
        <StatCard label="Owed to teachers (net)" value={formatMoney(data.rows.reduce((a, r) => a + r.bal.balance, 0))} hint={`${formatMoney(teacherEarned)} fees earned − ${formatMoney(data.paidOut)} paid out − ${formatMoney(data.rows.reduce((a, r) => a + r.bal.platformFeeOwed, 0))} platform share of fees paid to teachers' QRs`} tone="blue" />
      </div>
      <div className="mt-6">
        <TabLinks base="/admin" current={tab} tabs={[
          { key: "approvals", label: "Payment approvals", count: pendingCount },
          { key: "teachers", label: "Teachers", count: data.rows.length },
          { key: "students", label: "Students" },
          { key: "fees", label: "Class fees" },
          { key: "subscriptions", label: "Subscriptions" },
          { key: "payouts", label: "Payouts" },
        ]} />
      </div>
      <div className="mt-4">
        {tab === "approvals" && <Approvals />}
        {tab === "teachers" && <Teachers rows={data.rows} />}
        {tab === "students" && <Students />}
        {tab === "fees" && <Fees status={status} />}
        {tab === "subscriptions" && <Subscriptions />}
        {tab === "payouts" && <Payouts />}
      </div>
    </>
  );
}

function Teachers({ rows }: { rows: { t: { id: string; displayName: string; slug: string; status: string; createdAt: Date; _count: { posts: number }; affiliate: { code: string; status: string; user: { name: string } } | null }; sub: { status: string; periodEnd: Date }; active: boolean; bal: { earned: number; paidOut: number; balance: number; pending: number; collectedDirect: number; platformFeeOwed: number } }[] }) {
  if (!rows.length) return <EmptyState title="No teachers yet" description="Teachers sign up at /signup/teacher." />;
  return (
    <Section flush>
      <Table>
        <THead><TR><TH>Teacher</TH><TH>Status</TH><TH>Subscription</TH><TH className="text-right">Earned</TH><TH className="text-right">Paid out</TH><TH className="text-right">Balance</TH><TH /></TR></THead>
        <TBody>{rows.map(({ t, sub, active, bal }) => (
          <TR key={t.id}>
            <TD><div className="font-medium">{t.displayName}</div><div className="text-xs text-muted-foreground">{t._count.posts} posts · joined {fmtDate(t.createdAt)}</div>{t.affiliate && <div className="text-[11px] text-violet-700 dark:text-violet-300">Referred by {t.affiliate.user.name} ({t.affiliate.code}){t.affiliate.status !== "APPROVED" && ` · affiliate ${t.affiliate.status.toLowerCase()}`}</div>}</TD>
            <TD><StatusBadge status={t.status} /></TD>
            <TD><StatusBadge status={sub.status} />{!active && <div className="text-[11px] text-red-600">Past grace period</div>}<div className="text-[11px] text-muted-foreground">until {fmtDate(sub.periodEnd)}</div></TD>
            <TD className="text-right">{formatMoney(bal.earned)}{bal.collectedDirect > 0 && <div className="text-[11px] text-muted-foreground">+{formatMoney(bal.collectedDirect)} paid to their QR</div>}{bal.pending > 0 && <div className="text-[11px] text-muted-foreground">+{formatMoney(bal.pending)} pending</div>}</TD>
            <TD className="text-right">{formatMoney(bal.paidOut)}</TD>
            <TD className="text-right font-semibold">{formatMoney(bal.balance)}</TD>
            <TD><TeacherMenu id={t.id} name={t.displayName} status={t.status} balanceRupees={bal.balance / 100} /></TD>
          </TR>
        ))}</TBody>
      </Table>
    </Section>
  );
}

async function Fees({ status }: { status?: "DUE" | "PAID" | "WAIVED" | "REFUNDED" }) {
  const rows = await asPlatform((tx) => tx.postEnrollment.findMany({ where: status ? { status } : {}, include: { post: { select: { title: true, teacher: { select: { displayName: true } } } } }, orderBy: { createdAt: "desc" }, take: 300 }));
  const names = await userNames(rows.map((r) => r.studentUserId));
  return (
    <Section flush actions={<div className="flex gap-2 text-xs">{["", "DUE", "PAID", "WAIVED", "REFUNDED"].map((s) => <Link key={s} href={`/admin?tab=fees${s ? `&status=${s}` : ""}`} className={(status ?? "") === s ? "font-semibold text-primary" : "text-muted-foreground hover:text-foreground"}>{s || "All"}</Link>)}</div>} title="Class fees">
      {rows.length === 0 ? <EmptyState title="No class fees" /> : (
        <Table>
          <THead><TR><TH>Date</TH><TH>Student</TH><TH>Class · Teacher</TH><TH className="text-right">Fee</TH><TH className="text-right">Platform fee</TH><TH className="text-right">Teacher</TH><TH>Status</TH><TH /></TR></THead>
          <TBody>{rows.map((r) => (
            <TR key={r.id}>
              <TD>{fmtDate(r.createdAt)}</TD><TD>{names.get(r.studentUserId) ?? "—"}</TD>
              <TD><div className="max-w-[240px] truncate">{r.post.title}</div><div className="text-xs text-muted-foreground">{r.post.teacher.displayName}</div></TD>
              <TD className="text-right">{formatMoney(r.price)}</TD><TD className="text-right">{formatMoney(r.platformShare)}</TD><TD className="text-right">{formatMoney(r.teacherShare)}</TD>
              <TD><StatusBadge status={r.status} />{r.paidAt && <div className="text-[11px] text-muted-foreground">{fmtDate(r.paidAt)}{r.paidVia === "TEACHER" ? " · to teacher's QR" : ""}</div>}{r.status === "DUE" && r.proofSubmittedAt && <div className="text-[11px] text-blue-700">Screenshot sent to teacher</div>}</TD>
              <TD><ChargeMenu id={r.id} status={r.status} /></TD>
            </TR>
          ))}</TBody>
        </Table>
      )}
    </Section>
  );
}

async function Approvals() {
  return <><DemoFeeApprovals /><SubscriptionApprovals /></>;
}

/** Students' ₹99 payments for a subject's demo classes, waiting for approval. */
async function DemoFeeApprovals() {
  const rows = await asPlatform((tx) => tx.studentPreference.findMany({
    where: { feeStatus: "DUE", feeProofSubmittedAt: { not: null } },
    include: { user: { select: { name: true, email: true } } },
    orderBy: { feeProofSubmittedAt: "asc" }, take: 200,
  }));
  if (rows.length === 0) return null;
  return (
    <Section flush title="Demo payments to approve" description="Students paid the Nexora Tutors QR for a subject's 3 demo classes and uploaded a screenshot. Check the money arrived in your UPI app, then approve so they can book demos." className="mb-6">
      <Table>
        <THead><TR><TH>Student</TH><TH>Subject</TH><TH className="text-right">Amount</TH><TH>Screenshot</TH><TH /></TR></THead>
        <TBody>{rows.map((p) => (
          <TR key={p.id} data-testid="demo-fee-row">
            <TD><div className="font-medium">{p.user.name}</div><div className="text-xs text-muted-foreground">{p.user.email} · sent {fmtDateTime(p.feeProofSubmittedAt!)}</div></TD>
            <TD>{p.subject}<div className="text-xs text-muted-foreground">{p.grade ? `Class ${p.grade} · ` : ""}{p.board} · {slotName(p.weekday, p.startHour)}</div></TD>
            <TD className="text-right font-semibold">{formatMoney(p.feeAmount)}</TD>
            <TD>
              {p.feeProofUrl && <a href={p.feeProofUrl} target="_blank" rel="noreferrer" className="block w-fit">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.feeProofUrl} alt="Payment screenshot" className="h-20 w-14 rounded border object-cover hover:opacity-80" />
              </a>}
              {p.feeProofRef && <div className="mt-1 font-mono text-[11px] text-muted-foreground">Ref {p.feeProofRef}</div>}
            </TD>
            <TD><ReviewDemoFeeButtons id={p.id} student={p.user.name} subject={p.subject} amountLabel={formatMoney(p.feeAmount)} /></TD>
          </TR>
        ))}</TBody>
      </Table>
    </Section>
  );
}

async function SubscriptionApprovals() {
  const rows = await asPlatform((tx) => tx.teacherSubscription.findMany({
    where: { status: "DUE", proofSubmittedAt: { not: null } },
    include: { teacher: { select: { displayName: true, affiliate: { select: { code: true, status: true, user: { select: { name: true } } } } } } },
    orderBy: { proofSubmittedAt: "asc" }, take: 200,
  }));
  return (
    <Section flush title="Subscription payments to approve" description="Teachers paid the Nexora Tutors QR and uploaded a screenshot. Check the money arrived in your UPI app, then approve to activate their subscription. Approving also credits the referring affiliate's 20%.">
      {rows.length === 0 ? <EmptyState title="Nothing to approve" description="New payment screenshots from teachers show up here." /> : (
        <Table>
          <THead><TR><TH>Teacher</TH><TH>Plan · period</TH><TH className="text-right">Amount</TH><TH>Screenshot</TH><TH>Referred by</TH><TH /></TR></THead>
          <TBody>{rows.map((s) => {
            const a = s.teacher.affiliate;
            return (
              <TR key={s.id}>
                <TD><div className="font-medium">{s.teacher.displayName}</div><div className="text-xs text-muted-foreground">Sent {fmtDateTime(s.proofSubmittedAt!)}</div></TD>
                <TD>{PLANS[s.interval].label}<div className="text-xs text-muted-foreground">{fmtDate(s.periodStart)} – {fmtDate(s.periodEnd)}</div></TD>
                <TD className="text-right font-semibold">{formatMoney(s.amount)}</TD>
                <TD>
                  {s.proofUrl && <a href={s.proofUrl} target="_blank" rel="noreferrer" className="block w-fit">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.proofUrl} alt="Payment screenshot" className="h-20 w-14 rounded border object-cover hover:opacity-80" />
                  </a>}
                  {s.proofRef && <div className="mt-1 font-mono text-[11px] text-muted-foreground">Ref {s.proofRef}</div>}
                </TD>
                <TD>{a ? <div><div className="text-sm">{a.user.name}</div><div className="text-[11px] text-muted-foreground">{a.code} · {a.status === "APPROVED" ? `earns ${formatMoney(Math.round(s.amount * MARKET.affiliateRateBps / 10_000))}` : `affiliate ${a.status.toLowerCase()} — no commission`}</div></div> : <span className="text-xs text-muted-foreground">—</span>}</TD>
                <TD><ReviewProofButtons id={s.id} teacher={s.teacher.displayName} amountLabel={formatMoney(s.amount)} /></TD>
              </TR>
            );
          })}</TBody>
        </Table>
      )}
    </Section>
  );
}

/** Student accounts (everyone who isn't a teacher or the Super Admin), newest first, with the family's phone numbers. */
async function Students() {
  const rows = await asPlatform(async (tx) => {
    const teacherIds = (await tx.teacherProfile.findMany({ select: { userId: true } })).map((t) => t.userId);
    return tx.user.findMany({
      where: { isSuperAdmin: false, id: { notIn: teacherIds } },
      select: { id: true, name: true, email: true, phone: true, parentPhone: true, emailVerifiedAt: true, status: true, createdAt: true, preferences: { orderBy: { createdAt: "asc" } }, demos: { where: { status: "BOOKED" }, select: { startsAt: true, subject: true } }, myTeachers: { select: { subject: true, teacher: { select: { displayName: true } } } } },
      orderBy: { createdAt: "desc" }, take: 500,
    });
  });
  return (
    <Section flush title="Students" description="Phone numbers are only shown here, to you.">
      {rows.length === 0 ? <EmptyState title="No students yet" description="Students sign up at /signup/student." /> : (
        <Table>
          <THead><TR><TH>Student</TH><TH>Phone</TH><TH>Parent's phone</TH><TH>Looking for</TH><TH>Demos</TH><TH>Email</TH><TH>Joined</TH></TR></THead>
          <TBody>{rows.map((u) => (
            <TR key={u.id}>
              <TD><div className="font-medium">{u.name}</div><div className="text-[11px] text-muted-foreground">{u.email}</div></TD>
              <TD className="whitespace-nowrap">{formatPhone(u.phone) || <span className="text-muted-foreground">—</span>}</TD>
              <TD className="whitespace-nowrap">{formatPhone(u.parentPhone) || <span className="text-muted-foreground">—</span>}</TD>
              <TD>{u.preferences.length ? <div className="flex flex-col gap-1.5">{u.preferences.map((p) => { const mt = u.myTeachers.find((m) => m.subject === p.subject); return (
                <div key={p.id}><div className="text-sm">{p.subject}{p.grade ? ` · Class ${p.grade}` : ""} · {p.board} <StatusBadge status={p.feeStatus} /></div><div className="text-[11px] text-muted-foreground">{slotName(p.weekday, p.startHour)}</div>{mt && <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Teacher: {mt.teacher.displayName}</div>}</div>
              ); })}</div> : <span className="text-xs text-muted-foreground">Not chosen</span>}</TD>
              <TD className="whitespace-nowrap text-sm">{(() => { const done = u.demos.filter((d) => demoDone(d)).length; const booked = u.demos.length - done; return u.demos.length ? `${done} done${booked ? ` · ${booked} booked` : ""}` : <span className="text-xs text-muted-foreground">—</span>; })()}</TD>
              <TD>{u.emailVerifiedAt ? <Badge tone="green">Confirmed</Badge> : <span className="text-xs text-muted-foreground">Not confirmed</span>}{u.status !== "ACTIVE" && <Badge tone="red" className="ml-1">Disabled</Badge>}</TD>
              <TD className="whitespace-nowrap">{fmtDate(u.createdAt)}</TD>
            </TR>
          ))}</TBody>
        </Table>
      )}
    </Section>
  );
}

async function Subscriptions() {
  const rows = await asPlatform((tx) => tx.teacherSubscription.findMany({ include: { teacher: { select: { displayName: true, affiliate: { select: { code: true } } } }, commission: { select: { amount: true } } }, orderBy: { periodStart: "desc" }, take: 300 }));
  return (
    <Section flush title="Subscriptions">
      {rows.length === 0 ? <EmptyState title="No subscriptions" /> : (
        <Table>
          <THead><TR><TH>Teacher</TH><TH>Period</TH><TH>Plan</TH><TH className="text-right">Amount</TH><TH>Status</TH><TH /></TR></THead>
          <TBody>{rows.map((s) => (
            <TR key={s.id}><TD>{s.teacher.displayName}{s.teacher.affiliate && <div className="text-[11px] text-violet-700 dark:text-violet-300">via {s.teacher.affiliate.code}{s.commission ? ` · ${formatMoney(s.commission.amount)} commission` : ""}</div>}</TD><TD>{fmtDate(s.periodStart)} – {fmtDate(s.periodEnd)}</TD><TD>{s.interval === "YEARLY" ? "Yearly" : "Monthly"}</TD><TD className="text-right">{formatMoney(s.amount)}</TD>
              <TD><StatusBadge status={s.status} />{s.status === "DUE" && s.proofSubmittedAt && <Badge tone="blue" className="ml-1">Screenshot</Badge>}{s.paidAt && <div className="text-[11px] text-muted-foreground">{fmtDate(s.paidAt)}</div>}</TD><TD><SubscriptionMenu id={s.id} status={s.status} /></TD></TR>
          ))}</TBody>
        </Table>
      )}
    </Section>
  );
}

async function Payouts() {
  const rows = await asPlatform((tx) => tx.teacherPayout.findMany({ include: { teacher: { select: { displayName: true } } }, orderBy: { paidAt: "desc" }, take: 300 }));
  return (
    <Section flush title="Payouts to teachers">
      {rows.length === 0 ? <EmptyState title="No payouts recorded" description="Use “Pay out” on the Teachers tab after sending money." /> : (
        <Table>
          <THead><TR><TH>Date</TH><TH>Teacher</TH><TH>Method</TH><TH>Reference</TH><TH className="text-right">Amount</TH></TR></THead>
          <TBody>{rows.map((p) => <TR key={p.id}><TD>{fmtDate(p.paidAt)}</TD><TD>{p.teacher.displayName}</TD><TD>{p.method ?? "—"}</TD><TD>{p.reference ?? "—"}</TD><TD className="text-right">{formatMoney(p.amount)}</TD></TR>)}</TBody>
        </Table>
      )}
    </Section>
  );
}
