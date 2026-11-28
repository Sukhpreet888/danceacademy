import Link from "next/link";
import { Wallet, Receipt, Download } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { getOrgCtx } from "@/server/web/session";
import { guard, type SP } from "@/server/web/present";
import { orgOptions } from "@/server/queries/options";
import { localRangeToUtc, todayStr } from "@/server/tz";
import { EmptyState, PageHeader, Pagination, Section, StatCard, StatusBadge, TabLinks } from "@/components/app/page";
import { DateRange, FilterSelect, SearchInput, Toolbar } from "@/components/app/filters";
import { FeePlanDialog, PaymentDialog } from "@/components/org/dialogs";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDateTime, fmtDay, formatMoney, humanize } from "@/lib/utils";

export const metadata = { title: "Fees & payments" };
const PAGE = 30;

export default async function FeesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  guard(ctx, "fees.view");
  const tz = ctx.org.timezone;
  const tab = sp.tab ?? "invoices";
  const page = Math.max(1, Number(sp.page ?? 1));
  const today = todayStr(tz);
  const monthRange = localRangeToUtc(today.slice(0, 8) + "01", today, tz);
  const manage = ctx.perms.has("fees.manage") && !ctx.readOnly;

  const [summary, opts] = await Promise.all([
    ctx.db(async (tx) => {
      const [paid, refunded, out, overdue, monthPaid, monthRef] = await Promise.all([
        tx.payment.aggregate({ _sum: { amount: true }, where: { type: "PAYMENT", status: "COMPLETED" } }),
        tx.payment.aggregate({ _sum: { amount: true }, where: { type: "REFUND", status: "COMPLETED" } }),
        tx.feeInvoice.aggregate({ _sum: { total: true, amountPaid: true }, where: { voidedAt: null, status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] } } }),
        tx.feeInvoice.aggregate({ _sum: { total: true, amountPaid: true }, _count: true, where: { voidedAt: null, status: "OVERDUE" } }),
        tx.payment.aggregate({ _sum: { amount: true }, where: { type: "PAYMENT", status: "COMPLETED", paidAt: monthRange } }),
        tx.payment.aggregate({ _sum: { amount: true }, where: { type: "REFUND", status: "COMPLETED", paidAt: monthRange } }),
      ]);
      return {
        collected: (paid._sum.amount ?? 0) - (refunded._sum.amount ?? 0),
        outstanding: (out._sum.total ?? 0) - (out._sum.amountPaid ?? 0),
        overdue: (overdue._sum.total ?? 0) - (overdue._sum.amountPaid ?? 0), overdueCount: overdue._count,
        month: (monthPaid._sum.amount ?? 0) - (monthRef._sum.amount ?? 0),
      };
    }),
    orgOptions(ctx),
  ]);

  const invWhere: Prisma.FeeInvoiceWhereInput = {
    voidedAt: null,
    ...(sp.status ? { status: sp.status as never } : { status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] } }),
    ...(sp.batch ? { enrolment: { batchId: sp.batch } } : {}),
    ...(sp.q ? { OR: [{ number: { contains: sp.q, mode: "insensitive" } }, { student: { fullName: { contains: sp.q, mode: "insensitive" } } }] } : {}),
  };
  const payWhere: Prisma.PaymentWhereInput = {
    ...(sp.method ? { method: sp.method as never } : {}),
    ...(sp.batch ? { enrolment: { batchId: sp.batch } } : {}),
    ...(sp.from || sp.to ? { paidAt: localRangeToUtc(sp.from || "2000-01-01", sp.to || today, tz) } : {}),
    ...(sp.q ? { OR: [{ receiptNumber: { contains: sp.q, mode: "insensitive" } }, { reference: { contains: sp.q, mode: "insensitive" } }, { student: { fullName: { contains: sp.q, mode: "insensitive" } } }] } : {}),
  };
  const [rows, total, plans, payables] = await ctx.db((tx) => Promise.all([
    tab === "invoices" ? tx.feeInvoice.findMany({ where: invWhere, include: { student: true, enrolment: { include: { batch: true } } }, orderBy: { dueDate: "asc" }, skip: (page - 1) * PAGE, take: PAGE })
      : tab === "payments" ? tx.payment.findMany({ where: payWhere, include: { student: true, enrolment: { include: { batch: true } } }, orderBy: { paidAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE }) : Promise.resolve([]),
    tab === "invoices" ? tx.feeInvoice.count({ where: invWhere }) : tab === "payments" ? tx.payment.count({ where: payWhere }) : Promise.resolve(0),
    tab === "plans" ? tx.feePlan.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { enrolments: true, batches: true } } } }) : Promise.resolve([]),
    manage ? tx.enrolment.findMany({ where: { status: { in: ["ACTIVE", "ON_HOLD", "COMPLETED"] }, invoices: { some: { status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] }, voidedAt: null } } }, include: { student: true, batch: true, invoices: { where: { voidedAt: null } } }, take: 500, orderBy: { student: { fullName: "asc" } } }) : Promise.resolve([]),
  ]));
  const payOpts = payables.map((e) => ({ value: e.id, label: `${e.student.fullName} — ${e.batch.name}`, outstanding: e.invoices.reduce((a, i) => a + Math.max(0, i.total - i.amountPaid), 0) }));
  const qs = (p: number) => { const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]); u.set("page", String(p)); return `?${u}`; };

  return (
    <>
      <PageHeader title="Fees & payments" description="Invoices, instalments and the payment ledger. Balances are computed from recorded transactions."
        actions={<>
          {ctx.perms.has("reports.view") && <Button asChild variant="outline" size="sm"><a href={`/api/o/${slug}/export/${tab === "payments" ? "payments" : "outstanding"}?format=xlsx`}><Download /> Export</a></Button>}
          {manage && payOpts.length > 0 && <PaymentDialog slug={slug} enrolments={payOpts} />}
        </>} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Collected this month" value={formatMoney(summary.month)} tone="green" icon={<Wallet />} />
        <StatCard label="Collected all time" value={formatMoney(summary.collected)} />
        <StatCard label="Outstanding" value={formatMoney(summary.outstanding)} tone="amber" href={`/o/${slug}/fees?tab=invoices`} />
        <StatCard label="Overdue" value={formatMoney(summary.overdue)} hint={`${summary.overdueCount} invoices`} tone="red" href={`/o/${slug}/fees?tab=invoices&status=OVERDUE`} />
      </div>
      <TabLinks base={`/o/${slug}/fees`} current={tab} tabs={[{ key: "invoices", label: "Invoices & dues" }, { key: "payments", label: "Payment ledger" }, { key: "plans", label: "Fee structures" }]} />

      {tab === "invoices" && (
        <Card>
          <Toolbar>
            <SearchInput placeholder="Student or invoice no…" />
            <FilterSelect param="status" placeholder="Unpaid (all)" options={["PENDING", "PARTIALLY_PAID", "OVERDUE", "PAID"].map((s) => ({ value: s, label: humanize(s) }))} />
            <FilterSelect param="batch" placeholder="All batches" options={opts.batchOpts.map((b) => ({ value: b.value, label: b.label }))} />
          </Toolbar>
          {(rows as { id: string }[]).length === 0 ? <EmptyState title="No invoices match" /> : (
            <Table>
              <THead><TR><TH>Invoice</TH><TH>Student</TH><TH>Batch</TH><TH>Due date</TH><TH className="text-right">Total</TH><TH className="text-right">Paid</TH><TH className="text-right">Balance</TH><TH>Status</TH></TR></THead>
              <TBody>
                {(rows as Awaited<ReturnType<typeof getInvoices>>).map((i) => (
                  <TR key={i.id}>
                    <TD className="font-mono text-xs">{i.number}</TD>
                    <TD><Link href={`/o/${slug}/students/${i.studentId}?tab=fees`} className="font-medium hover:underline">{i.student.fullName}</Link></TD>
                    <TD className="text-xs">{i.enrolment.batch.name}</TD>
                    <TD className={`whitespace-nowrap text-xs ${i.status === "OVERDUE" ? "font-medium text-red-600" : ""}`}>{fmtDay(i.dueDate)}</TD>
                    <TD className="text-right tabular-nums">{formatMoney(i.total)}</TD>
                    <TD className="text-right tabular-nums">{formatMoney(i.amountPaid)}</TD>
                    <TD className="text-right font-medium tabular-nums">{formatMoney(Math.max(0, i.total - i.amountPaid))}</TD>
                    <TD><StatusBadge status={i.status} /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          <Pagination page={page} pageSize={PAGE} total={total} href={qs} />
        </Card>
      )}

      {tab === "payments" && (
        <Card>
          <Toolbar>
            <SearchInput placeholder="Receipt, reference, student…" />
            <FilterSelect param="method" placeholder="All methods" options={["CASH", "UPI", "BANK_TRANSFER", "CARD", "OTHER"].map((s) => ({ value: s, label: humanize(s) }))} />
            <FilterSelect param="batch" placeholder="All batches" options={opts.batchOpts.map((b) => ({ value: b.value, label: b.label }))} />
            <DateRange />
          </Toolbar>
          {(rows as { id: string }[]).length === 0 ? <EmptyState icon={<Receipt />} title="No payments recorded" /> : (
            <Table>
              <THead><TR><TH>Receipt</TH><TH>Date</TH><TH>Student</TH><TH>Batch</TH><TH>Method</TH><TH>Reference</TH><TH>Recorded by</TH><TH className="text-right">Amount</TH><TH /></TR></THead>
              <TBody>
                {(rows as Awaited<ReturnType<typeof getPayments>>).map((p) => (
                  <TR key={p.id} className={p.status === "VOID" ? "opacity-50" : ""}>
                    <TD className="whitespace-nowrap font-mono text-xs">{p.receiptNumber}{p.type === "REFUND" && <Badge tone="purple" className="ml-1.5">Refund</Badge>}{p.status === "VOID" && <Badge className="ml-1.5">Void</Badge>}</TD>
                    <TD className="whitespace-nowrap text-xs">{fmtDateTime(p.paidAt, tz)}</TD>
                    <TD><Link href={`/o/${slug}/students/${p.studentId}?tab=fees`} className="font-medium hover:underline">{p.student.fullName}</Link></TD>
                    <TD className="text-xs">{p.enrolment.batch.name}</TD>
                    <TD className="text-xs">{humanize(p.method)}</TD>
                    <TD className="max-w-[140px] truncate text-xs">{p.reference ?? "—"}</TD>
                    <TD className="text-xs">{p.recordedByName ?? "—"}</TD>
                    <TD className={`text-right font-medium tabular-nums ${p.type === "REFUND" ? "text-purple-600" : ""}`}>{p.type === "REFUND" ? "−" : ""}{formatMoney(p.amount)}</TD>
                    <TD><Button asChild size="sm" variant="ghost"><a href={`/o/${slug}/fees/receipt/${p.id}`} target="_blank">Receipt</a></Button></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
          <Pagination page={page} pageSize={PAGE} total={total} href={qs} />
        </Card>
      )}

      {tab === "plans" && (
        <Section title="Fee structures" description="Templates used when enrolling students. Every enrolment keeps its own fee record." actions={manage && <FeePlanDialog slug={slug} />} flush>
          {plans.length === 0 ? <EmptyState title="No fee structures yet" /> : (
            <Table>
              <THead><TR><TH>Name</TH><TH>Type</TH><TH>Instalments</TH><TH>Registration fee</TH><TH>Used by</TH><TH>Status</TH><TH /></TR></THead>
              <TBody>
                {plans.map((p) => (
                  <TR key={p.id}>
                    <TD className="font-medium">{p.name}</TD><TD>{humanize(p.type)}</TD><TD>{p.instalmentCount}</TD><TD>{formatMoney(p.registrationFee)}</TD>
                    <TD className="text-xs">{p._count.batches} batches · {p._count.enrolments} enrolments</TD>
                    <TD>{p.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}</TD>
                    <TD>{manage && <FeePlanDialog slug={slug} id={p.id} initial={{ ...p, registrationFee: String(p.registrationFee / 100), description: p.description ?? "" }} />}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Section>
      )}
    </>
  );
}

// type helpers
type Ctx = Awaited<ReturnType<typeof getOrgCtx>>;
async function getInvoices(ctx: Ctx) { return ctx.db((tx) => tx.feeInvoice.findMany({ include: { student: true, enrolment: { include: { batch: true } } } })); }
async function getPayments(ctx: Ctx) { return ctx.db((tx) => tx.payment.findMany({ include: { student: true, enrolment: { include: { batch: true } } } })); }
