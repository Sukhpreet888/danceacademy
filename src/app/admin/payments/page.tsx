import { asPlatform } from "@/server/db";
import type { SP } from "@/server/web/present";
import { PageHeader, Section, StatCard } from "@/components/app/page";
import { BarSeries } from "@/components/app/charts";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatMoney, humanize } from "@/lib/utils";

export const metadata = { title: "Payments" };

export default async function AdminPayments({ searchParams }: { searchParams: SP }) {
  await searchParams;
  const data = await asPlatform(async (tx) => {
    const [byOrg, byMethod, monthly, outstanding] = await Promise.all([
      tx.$queryRaw<{ name: string; payments: bigint; net: bigint; refunds: bigint }[]>`
        SELECT o.name, count(*) FILTER (WHERE p.type='PAYMENT') payments, coalesce(sum(CASE WHEN p.type='PAYMENT' THEN p.amount ELSE -p.amount END),0)::bigint net, coalesce(sum(p.amount) FILTER (WHERE p.type='REFUND'),0)::bigint refunds
        FROM organisations o LEFT JOIN payments p ON p."organisationId" = o.id AND p.status = 'COMPLETED' WHERE o."deletedAt" IS NULL AND o.status = 'ACTIVE' GROUP BY o.name ORDER BY net DESC`,
      tx.payment.groupBy({ by: ["method"], where: { status: "COMPLETED", type: "PAYMENT" }, _sum: { amount: true }, _count: true }),
      tx.$queryRaw<{ m: string; amount: bigint }[]>`SELECT to_char(date_trunc('month', "paidAt"), 'YYYY-MM') m, sum(CASE WHEN type='PAYMENT' THEN amount ELSE -amount END)::bigint amount FROM payments WHERE status='COMPLETED' AND "paidAt" >= (now() AT TIME ZONE 'UTC') - interval '12 months' GROUP BY 1 ORDER BY 1`,
      tx.$queryRaw<{ name: string; outstanding: bigint; overdue: bigint }[]>`
        SELECT o.name, coalesce(sum(i.total - i."amountPaid"),0)::bigint outstanding, coalesce(sum(i.total - i."amountPaid") FILTER (WHERE i.status='OVERDUE'),0)::bigint overdue
        FROM organisations o JOIN fee_invoices i ON i."organisationId" = o.id AND i."voidedAt" IS NULL AND i.status IN ('PENDING','PARTIALLY_PAID','OVERDUE') WHERE o."deletedAt" IS NULL GROUP BY o.name ORDER BY overdue DESC`,
    ]);
    return { byOrg, byMethod, monthly, outstanding };
  });
  const total = data.byOrg.reduce((a, o) => a + Number(o.net), 0);
  const out = data.outstanding.reduce((a, o) => a + Number(o.outstanding), 0);
  const overdue = data.outstanding.reduce((a, o) => a + Number(o.overdue), 0);
  return (
    <>
      <PageHeader title="Payment statistics" description="Fees recorded by organisations across the platform (aggregated)." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Net collected" value={formatMoney(total)} tone="green" />
        <StatCard label="Outstanding" value={formatMoney(out)} tone="amber" />
        <StatCard label="Overdue" value={formatMoney(overdue)} tone="red" />
        <StatCard label="Payments recorded" value={data.byOrg.reduce((a, o) => a + Number(o.payments), 0)} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="Monthly collections" className="lg:col-span-2"><BarSeries data={data.monthly.map((m) => ({ month: m.m, amount: Number(m.amount) / 100 }))} x="month" y="amount" format="money" /></Section>
        <Section title="By payment method" flush><Table><TBody>{data.byMethod.map((m) => <TR key={m.method}><TD>{humanize(m.method)}</TD><TD className="text-right text-xs text-muted-foreground">{m._count}</TD><TD className="text-right font-medium tabular-nums">{formatMoney(m._sum.amount ?? 0)}</TD></TR>)}</TBody></Table></Section>
        <Section title="By organisation" className="lg:col-span-2" flush>
          <Table><THead><TR><TH>Organisation</TH><TH className="text-right">Payments</TH><TH className="text-right">Refunds</TH><TH className="text-right">Net</TH></TR></THead>
            <TBody>{data.byOrg.map((o) => <TR key={o.name}><TD className="font-medium">{o.name}</TD><TD className="text-right tabular-nums">{Number(o.payments)}</TD><TD className="text-right tabular-nums">{formatMoney(Number(o.refunds))}</TD><TD className="text-right font-medium tabular-nums">{formatMoney(Number(o.net))}</TD></TR>)}</TBody></Table>
        </Section>
        <Section title="Outstanding by organisation" flush>
          <Table><TBody>{data.outstanding.map((o) => <TR key={o.name}><TD className="text-sm">{o.name}</TD><TD className="text-right text-xs tabular-nums">{formatMoney(Number(o.outstanding))}<div className="text-red-600">{formatMoney(Number(o.overdue))} overdue</div></TD></TR>)}</TBody></Table>
        </Section>
      </div>
    </>
  );
}
