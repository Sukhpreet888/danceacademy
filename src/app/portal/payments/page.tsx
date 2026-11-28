import { Download } from "lucide-react";
import { portalData } from "@/server/queries/portal";
import { EmptyState, PageHeader, Section } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDateTime, formatMoney, humanize } from "@/lib/utils";

export const metadata = { title: "Payment history" };

export default async function PortalPayments() {
  const p = await portalData();
  const payments = p.enrolments.flatMap((e) => e.payments.filter((x) => x.status === "COMPLETED").map((x) => ({ ...x, batch: e.batch.name }))).sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime());
  return (
    <>
      <PageHeader title="Payment history" description="Download a receipt for any payment." />
      <Section flush>
        {payments.length === 0 ? <EmptyState title="No payments yet" /> : (
          <Table>
            <THead><TR><TH>Date</TH><TH>Receipt</TH><TH>Course</TH><TH>Method</TH><TH className="text-right">Amount</TH><TH /></TR></THead>
            <TBody>{payments.map((x) => (
              <TR key={x.id}>
                <TD className="whitespace-nowrap text-xs">{fmtDateTime(x.paidAt, p.tz)}</TD>
                <TD className="font-mono text-xs">{x.receiptNumber}{x.type === "REFUND" && <Badge tone="purple" className="ml-1.5">Refund</Badge>}</TD>
                <TD className="text-sm">{x.batch}</TD>
                <TD className="text-xs">{humanize(x.method)}</TD>
                <TD className="text-right font-medium tabular-nums">{x.type === "REFUND" ? "−" : ""}{formatMoney(x.amount)}</TD>
                <TD className="text-right"><Button asChild size="sm" variant="ghost"><a href={`/api/portal/receipt/${x.id}`}><Download /> Receipt</a></Button></TD>
              </TR>
            ))}</TBody>
          </Table>
        )}
      </Section>
    </>
  );
}
