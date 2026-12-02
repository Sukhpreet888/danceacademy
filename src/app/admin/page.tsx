import Link from "next/link";
import { requireSuperAdmin } from "@/server/web/session";
import { asPlatform } from "@/server/db";
import { chatsUsed, currentSubscription, subscriptionActive, teacherBalance } from "@/server/marketplace/service";
import { userNames } from "@/server/marketplace/pages";
import { aiConfigured } from "@/server/marketplace/ai";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge, TabLinks } from "@/components/app/page";
import { ChargeMenu, SubscriptionMenu, TeacherMenu } from "@/components/market/admin-actions";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { fmtDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "Marketplace" };

type Tab = "teachers" | "fees" | "subscriptions" | "payouts";

export default async function MarketplaceAdmin({ searchParams }: { searchParams: Promise<{ tab?: string; status?: string }> }) {
  await requireSuperAdmin();
  const sp = await searchParams;
  const tab = (["teachers", "fees", "subscriptions", "payouts"].includes(sp.tab ?? "") ? sp.tab : "teachers") as Tab;
  const status = ["DUE", "PAID", "WAIVED", "REFUNDED"].includes(sp.status ?? "") ? sp.status as "DUE" | "PAID" | "WAIVED" | "REFUNDED" : undefined;

  const data = await asPlatform(async (tx) => {
    const [feeAgg, subAgg, payoutAgg, teachers] = await Promise.all([
      tx.postEnrollment.groupBy({ by: ["status"], _sum: { price: true, platformShare: true, teacherShare: true }, _count: true }),
      tx.teacherSubscription.groupBy({ by: ["status"], _sum: { amount: true }, _count: true }),
      tx.teacherPayout.aggregate({ _sum: { amount: true } }),
      tx.teacherProfile.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { posts: true } } } }),
    ]);
    const now = new Date();
    const rows = [];
    for (const t of teachers) {
      const sub = await currentSubscription(tx, t, now);
      const used = await chatsUsed(tx, sub, now);
      rows.push({ t, sub, used, active: subscriptionActive(sub, now), bal: await teacherBalance(tx, t.id) });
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
      <PageHeader title="Teacher marketplace" description="Teacher subscriptions (₹200/month or ₹2,000/year · 200 AI chats a month) and class fees (₹100 per student: ₹30 platform, ₹70 teacher). Payments are tracked here and marked paid manually." />
      {!aiConfigured() && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <b>The class assistant is off:</b> no Claude API key is set. In Vercel, open the project → Settings → Environment Variables, add <code>ANTHROPIC_API_KEY</code> (from console.anthropic.com → API keys) for Production, then redeploy. Until then, students&apos; questions go to teachers.
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Platform revenue (collected)" value={formatMoney(subPaid + platformFromFees)} hint={`${formatMoney(subPaid)} subscriptions + ${formatMoney(platformFromFees)} class-fee share`} tone="green" />
        <StatCard label="Outstanding to platform" value={formatMoney(subDue + (fee("DUE")?._sum.platformShare ?? 0))} hint={`${formatMoney(subDue)} subscriptions + ${formatMoney(fee("DUE")?._sum.platformShare ?? 0)} fee share`} tone="amber" />
        <StatCard label="Class fees collected" value={formatMoney(paidFees?._sum.price ?? 0)} hint={`${paidFees?._count ?? 0} paid · ${fee("DUE")?._count ?? 0} due (${formatMoney(fee("DUE")?._sum.price ?? 0)})`} />
        <StatCard label="Owed to teachers" value={formatMoney(teacherEarned - data.paidOut)} hint={`${formatMoney(teacherEarned)} earned (70%) − ${formatMoney(data.paidOut)} paid out`} tone="blue" />
      </div>
      <div className="mt-6">
        <TabLinks base="/admin" current={tab} tabs={[
          { key: "teachers", label: "Teachers", count: data.rows.length },
          { key: "fees", label: "Class fees" },
          { key: "subscriptions", label: "Subscriptions" },
          { key: "payouts", label: "Payouts" },
        ]} />
      </div>
      <div className="mt-4">
        {tab === "teachers" && <Teachers rows={data.rows} />}
        {tab === "fees" && <Fees status={status} />}
        {tab === "subscriptions" && <Subscriptions />}
        {tab === "payouts" && <Payouts />}
      </div>
    </>
  );
}

function Teachers({ rows }: { rows: { t: { id: string; displayName: string; slug: string; status: string; createdAt: Date; _count: { posts: number } }; sub: { status: string; periodEnd: Date; chatQuota: number }; used: number; active: boolean; bal: { earned: number; paidOut: number; balance: number; pending: number } }[] }) {
  if (!rows.length) return <EmptyState title="No teachers yet" description="Teachers sign up at /signup/teacher." />;
  return (
    <Section flush>
      <Table>
        <THead><TR><TH>Teacher</TH><TH>Status</TH><TH>This month</TH><TH>AI chats</TH><TH className="text-right">Earned (70%)</TH><TH className="text-right">Paid out</TH><TH className="text-right">Balance</TH><TH /></TR></THead>
        <TBody>{rows.map(({ t, sub, used, active, bal }) => (
          <TR key={t.id}>
            <TD><div className="font-medium">{t.displayName}</div><div className="text-xs text-muted-foreground">{t._count.posts} posts · joined {fmtDate(t.createdAt)}</div></TD>
            <TD><StatusBadge status={t.status} /></TD>
            <TD><StatusBadge status={sub.status} />{!active && <div className="text-[11px] text-red-600">AI paused</div>}<div className="text-[11px] text-muted-foreground">until {fmtDate(sub.periodEnd)}</div></TD>
            <TD>{used} / {sub.chatQuota}</TD>
            <TD className="text-right">{formatMoney(bal.earned)}{bal.pending > 0 && <div className="text-[11px] text-muted-foreground">+{formatMoney(bal.pending)} pending</div>}</TD>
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
          <THead><TR><TH>Date</TH><TH>Student</TH><TH>Class · Teacher</TH><TH className="text-right">Fee</TH><TH className="text-right">Platform 30%</TH><TH className="text-right">Teacher 70%</TH><TH>Status</TH><TH /></TR></THead>
          <TBody>{rows.map((r) => (
            <TR key={r.id}>
              <TD>{fmtDate(r.createdAt)}</TD><TD>{names.get(r.studentUserId) ?? "—"}</TD>
              <TD><div className="max-w-[240px] truncate">{r.post.title}</div><div className="text-xs text-muted-foreground">{r.post.teacher.displayName}</div></TD>
              <TD className="text-right">{formatMoney(r.price)}</TD><TD className="text-right">{formatMoney(r.platformShare)}</TD><TD className="text-right">{formatMoney(r.teacherShare)}</TD>
              <TD><StatusBadge status={r.status} />{r.paidAt && <div className="text-[11px] text-muted-foreground">{fmtDate(r.paidAt)}</div>}</TD>
              <TD><ChargeMenu id={r.id} status={r.status} /></TD>
            </TR>
          ))}</TBody>
        </Table>
      )}
    </Section>
  );
}

async function Subscriptions() {
  const rows = await asPlatform((tx) => tx.teacherSubscription.findMany({ include: { teacher: { select: { displayName: true } } }, orderBy: { periodStart: "desc" }, take: 300 }));
  return (
    <Section flush title="Subscriptions">
      {rows.length === 0 ? <EmptyState title="No subscriptions" /> : (
        <Table>
          <THead><TR><TH>Teacher</TH><TH>Period</TH><TH>Plan</TH><TH className="text-right">Amount</TH><TH>Chats / month</TH><TH>Status</TH><TH /></TR></THead>
          <TBody>{rows.map((s) => (
            <TR key={s.id}><TD>{s.teacher.displayName}</TD><TD>{fmtDate(s.periodStart)} – {fmtDate(s.periodEnd)}</TD><TD>{s.interval === "YEARLY" ? "Yearly" : "Monthly"}</TD><TD className="text-right">{formatMoney(s.amount)}</TD><TD>{s.chatQuota}</TD>
              <TD><StatusBadge status={s.status} />{s.paidAt && <div className="text-[11px] text-muted-foreground">{fmtDate(s.paidAt)}</div>}</TD><TD><SubscriptionMenu id={s.id} status={s.status} /></TD></TR>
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
