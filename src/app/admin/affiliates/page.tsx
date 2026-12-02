import { asPlatform } from "@/server/db";
import { affiliateBalance } from "@/server/affiliates/service";
import type { SP } from "@/server/web/present";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge, TabLinks } from "@/components/app/page";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { AffiliateReview } from "@/components/market/affiliate";
import { MARKET } from "@/lib/marketplace";
import { fmtDate, formatMoney } from "@/lib/utils";

export const metadata = { title: "Affiliates" };

export default async function AdminAffiliatesPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const tab = (["PENDING", "APPROVED", "REJECTED", "SUSPENDED"].includes(sp.tab ?? "") ? sp.tab : "PENDING") as "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
  const { rows, counts, totals, recent } = await asPlatform(async (tx) => {
    const [list, grouped, earned, paid, recent] = await Promise.all([
      tx.affiliate.findMany({ where: { status: tab }, orderBy: { createdAt: "desc" }, take: 200, include: { user: { select: { name: true, email: true } }, _count: { select: { teachers: true } } } }),
      tx.affiliate.groupBy({ by: ["status"], _count: true }),
      tx.affiliateCommission.aggregate({ _sum: { amount: true } }),
      tx.affiliatePayout.aggregate({ _sum: { amount: true } }),
      tx.affiliateCommission.findMany({ orderBy: { createdAt: "desc" }, take: 20, include: { affiliate: { include: { user: { select: { name: true } } } }, subscription: { select: { teacher: { select: { displayName: true } } } } } }),
    ]);
    const rows = await Promise.all(list.map(async (a) => ({ a, bal: await affiliateBalance(tx, a.id) })));
    return { rows, counts: Object.fromEntries(grouped.map((g) => [g.status, g._count])) as Record<string, number>, totals: { earned: earned._sum.amount ?? 0, paid: paid._sum.amount ?? 0 }, recent };
  });
  return (
    <>
      <PageHeader title="Affiliates" description={`Approved affiliates earn ${MARKET.affiliateRateBps / 100}% of each paid subscription from every teacher they referred, for as long as the teacher subscribes. Commission is created when you mark a subscription paid.`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Pending applications" value={counts.PENDING ?? 0} tone={(counts.PENDING ?? 0) > 0 ? "amber" : "default"} href="/admin/affiliates?tab=PENDING" />
        <StatCard label="Approved affiliates" value={counts.APPROVED ?? 0} href="/admin/affiliates?tab=APPROVED" />
        <StatCard label="Commission earned" value={formatMoney(totals.earned)} />
        <StatCard label="Owed to affiliates" value={formatMoney(totals.earned - totals.paid)} tone="blue" hint={`${formatMoney(totals.paid)} paid out`} />
      </div>
      <div className="mt-6">
        <TabLinks base="/admin/affiliates" current={tab} tabs={[
          { key: "PENDING", label: "Pending", count: counts.PENDING ?? 0 },
          { key: "APPROVED", label: "Approved", count: counts.APPROVED ?? 0 },
          { key: "REJECTED", label: "Rejected", count: counts.REJECTED ?? 0 },
          { key: "SUSPENDED", label: "Suspended", count: counts.SUSPENDED ?? 0 },
        ]} />
      </div>
      <Section className="mt-4" flush>
        {rows.length === 0 ? <EmptyState title="Nothing here" /> : (
          <Table>
            <THead><TR><TH>Affiliate</TH><TH>How they&apos;ll promote</TH><TH>Payout details</TH><TH>Code</TH><TH className="text-right">Teachers</TH><TH className="text-right">Earned</TH><TH className="text-right">Owed</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>{rows.map(({ a, bal }) => (
              <TR key={a.id}>
                <TD><div className="font-medium">{a.user.name}</div><div className="text-xs text-muted-foreground">{a.user.email} · applied {fmtDate(a.createdAt)}</div></TD>
                <TD className="max-w-[260px] text-xs">{a.pitch}{a.website && <div className="mt-1 break-all text-muted-foreground">{a.website}</div>}</TD>
                <TD className="max-w-[160px] break-all text-xs">{a.payoutDetails ?? "—"}</TD>
                <TD className="font-mono text-xs">{a.code}</TD>
                <TD className="text-right">{a._count.teachers}</TD>
                <TD className="text-right">{formatMoney(bal.earned)}</TD>
                <TD className="text-right font-medium">{formatMoney(bal.balance)}</TD>
                <TD><StatusBadge status={a.status} /></TD>
                <TD><AffiliateReview id={a.id} status={a.status} name={a.user.name} balanceRupees={bal.balance / 100} /></TD>
              </TR>
            ))}</TBody>
          </Table>
        )}
      </Section>
      <Section title="Recent commission" className="mt-6" flush>
        {recent.length === 0 ? <EmptyState title="No commission yet" /> : (
          <Table>
            <THead><TR><TH>Date</TH><TH>Affiliate</TH><TH>Teacher</TH><TH className="text-right">Payment</TH><TH className="text-right">Commission</TH></TR></THead>
            <TBody>{recent.map((c) => <TR key={c.id}><TD>{fmtDate(c.createdAt)}</TD><TD>{c.affiliate.user.name}</TD><TD>{c.subscription.teacher.displayName}</TD><TD className="text-right">{formatMoney(c.baseAmount)}</TD><TD className="text-right font-medium">{formatMoney(c.amount)}</TD></TR>)}</TBody>
          </Table>
        )}
      </Section>
    </>
  );
}
