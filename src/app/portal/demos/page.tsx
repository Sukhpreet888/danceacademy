import Link from "next/link";
import { getPortal } from "@/server/web/session";
import { EmptyState, PageHeader, Section, StatusBadge } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Demo bookings" };

export default async function PortalDemos() {
  const p = await getPortal();
  const demos = await p.db((tx) => tx.demoBooking.findMany({ where: { studentId: p.student.id }, include: { batch: true, service: true }, orderBy: { slotStart: "desc" } }));
  return (
    <>
      <PageHeader title="Demo bookings" actions={<Button asChild size="sm"><Link href={`/demo/${p.org.slug}`}>Book another demo</Link></Button>} />
      <Section flush>
        {demos.length === 0 ? <EmptyState title="No demo bookings" /> : (
          <Table>
            <THead><TR><TH>Reference</TH><TH>Course</TH><TH>Date & time</TH><TH>Status</TH></TR></THead>
            <TBody>{demos.map((d) => <TR key={d.id}><TD className="font-mono text-xs">{d.reference}</TD><TD className="text-sm">{d.service.name}<div className="text-xs text-muted-foreground">{d.batch.name}</div></TD><TD className="text-xs">{fmtDateTime(d.slotStart, p.org.timezone)}</TD><TD><StatusBadge status={d.status} /></TD></TR>)}</TBody>
          </Table>
        )}
      </Section>
    </>
  );
}
