import type { Prisma } from "@prisma/client";
import { asPlatform } from "@/server/db";
import type { SP } from "@/server/web/present";
import { EmptyState, PageHeader, Pagination, StatCard, StatusBadge } from "@/components/app/page";
import { FilterSelect, SearchInput, Toolbar } from "@/components/app/filters";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDateTime, humanize, pct } from "@/lib/utils";

export const metadata = { title: "Demo bookings" };

export default async function AdminDemos({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? 1));
  const where: Prisma.DemoBookingWhereInput = { ...(sp.status ? { status: sp.status as never } : {}), ...(sp.org ? { organisationId: sp.org } : {}), ...(sp.q ? { OR: [{ studentName: { contains: sp.q, mode: "insensitive" } }, { reference: { contains: sp.q, mode: "insensitive" } }] } : {}) };
  const [rows, total, stats, orgs, converted] = await asPlatform((tx) => Promise.all([
    tx.demoBooking.findMany({ where, include: { organisation: true, batch: true, service: true }, orderBy: { createdAt: "desc" }, skip: (page - 1) * 40, take: 40 }),
    tx.demoBooking.count({ where }),
    tx.demoBooking.groupBy({ by: ["status"], _count: true }),
    tx.organisation.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    tx.demoBooking.count({ where: { convertedEnrolmentId: { not: null } } }),
  ]));
  const c = (s: string) => stats.find((x) => x.status === s)?._count ?? 0;
  const all = stats.reduce((a, s) => a + s._count, 0);
  return (
    <>
      <PageHeader title="Demo bookings" description="Platform-wide demo activity. Contact details are visible only to platform admins and the organisation." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="All bookings" value={all} />
        <StatCard label="Pending" value={c("PENDING")} tone="amber" />
        <StatCard label="Attendance rate" value={`${pct(c("COMPLETED"), c("COMPLETED") + c("NO_SHOW"))}%`} />
        <StatCard label="Converted" value={`${pct(converted, all)}%`} hint={`${converted} enrolments`} tone="green" />
      </div>
      <Card>
        <Toolbar>
          <SearchInput placeholder="Name or reference…" />
          <FilterSelect param="org" placeholder="All organisations" options={orgs.map((o) => ({ value: o.id, label: o.name }))} />
          <FilterSelect param="status" placeholder="All statuses" options={["PENDING", "CONFIRMED", "RESCHEDULED", "COMPLETED", "NO_SHOW", "CANCELLED"].map((s) => ({ value: s, label: humanize(s) }))} />
        </Toolbar>
        {rows.length === 0 ? <EmptyState title="No demo bookings" /> : (
          <Table>
            <THead><TR><TH>Organisation</TH><TH>Visitor</TH><TH>Course</TH><TH>Slot</TH><TH>Booked</TH><TH>Status</TH></TR></THead>
            <TBody>{rows.map((d) => <TR key={d.id}><TD className="font-medium">{d.organisation.name}</TD><TD className="text-sm">{d.studentName}<div className="font-mono text-[10px] text-muted-foreground">{d.reference}</div></TD><TD className="text-xs">{d.service.name}<div className="text-muted-foreground">{d.batch.name}</div></TD><TD className="whitespace-nowrap text-xs">{fmtDateTime(d.slotStart, d.organisation.timezone)}</TD><TD className="whitespace-nowrap text-xs">{fmtDateTime(d.createdAt)}</TD><TD><StatusBadge status={d.status} /></TD></TR>)}</TBody>
          </Table>
        )}
        <Pagination page={page} pageSize={40} total={total} href={(p) => `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v)) as Record<string, string>, page: String(p) })}`} />
      </Card>
    </>
  );
}
