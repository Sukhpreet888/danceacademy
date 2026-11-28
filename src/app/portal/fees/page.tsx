import { portalData } from "@/server/queries/portal";
import { EmptyState, PageHeader, Section, StatusBadge } from "@/components/app/page";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDay, formatMoney, humanize } from "@/lib/utils";

export const metadata = { title: "My fees" };

export default async function PortalFees() {
  const p = await portalData();
  return (
    <>
      <PageHeader title="My fees" description="Fee details for each course. Please contact your organisation to make a payment." />
      {p.enrolments.length === 0 && <Section><EmptyState title="No fees yet" /></Section>}
      <div className="flex flex-col gap-6">
        {p.enrolments.map((e) => (
          <Section key={e.id} title={<span className="flex items-center gap-2">{e.batch.name}<StatusBadge status={e.summary.status} /></span>} description={`${e.batch.service.name} · ${humanize(e.planType)}`} flush>
            <div className="grid grid-cols-2 gap-px border-b bg-border text-sm sm:grid-cols-5">
              {([["Course fee", e.totalFee + e.registrationFee], ["Discount & scholarship", e.discount + e.scholarship], ["Final payable", e.summary.finalPayable], ["Paid", e.summary.amountPaid], ["Outstanding", e.summary.outstanding]] as [string, number][]).map(([k, v]) => (
                <div key={k} className="bg-card px-5 py-3"><div className="text-xs text-muted-foreground">{k}</div><div className={`font-semibold tabular-nums ${k === "Outstanding" && v ? "text-red-600" : ""}`}>{formatMoney(v)}</div></div>
              ))}
            </div>
            <Table>
              <THead><TR><TH>Instalment</TH><TH>Due date</TH><TH className="text-right">Amount</TH><TH className="text-right">Paid</TH><TH className="text-right">Balance</TH><TH>Status</TH></TR></THead>
              <TBody>{e.invoices.filter((i) => !i.voidedAt).map((i) => (
                <TR key={i.id}><TD className="text-sm">{i.items.find((x) => x.kind === "COURSE_FEE")?.description ?? i.number}<div className="font-mono text-[10px] text-muted-foreground">{i.number}</div></TD><TD className="text-xs">{fmtDay(i.dueDate)}</TD><TD className="text-right tabular-nums">{formatMoney(i.total)}</TD><TD className="text-right tabular-nums">{formatMoney(i.amountPaid)}</TD><TD className="text-right font-medium tabular-nums">{formatMoney(Math.max(0, i.total - i.amountPaid))}</TD><TD><StatusBadge status={i.status} /></TD></TR>
              ))}</TBody>
            </Table>
          </Section>
        ))}
      </div>
    </>
  );
}
