import Link from "next/link";
import { Layers } from "lucide-react";
import { getOrgCtx } from "@/server/web/session";
import { batchScope } from "@/server/context";
import { orgOptions } from "@/server/queries/options";
import type { SP } from "@/server/web/present";
import { EmptyState, Meter, PageHeader, StatusBadge } from "@/components/app/page";
import { FilterSelect, SearchInput, Toolbar } from "@/components/app/filters";
import { BatchDialog } from "@/components/org/dialogs";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Avatar } from "@/components/ui/avatar";
import { fmtDay, fmtDays, fmtHHmm, formatMoney, humanize } from "@/lib/utils";

export const metadata = { title: "Batches" };

export default async function BatchesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  const manage = ctx.perms.has("batches.manage") && !ctx.readOnly;
  const [batches, opts] = await Promise.all([
    ctx.db((tx) =>
      tx.batch.findMany({
        where: {
          deletedAt: null, ...batchScope(ctx),
          ...(sp.service ? { serviceId: sp.service } : {}),
          ...(sp.status ? { status: sp.status as never } : { status: { in: ["UPCOMING", "ACTIVE"] } }),
          ...(sp.staff ? { staff: { some: { memberId: sp.staff } } } : {}),
          ...(sp.q ? { OR: [{ name: { contains: sp.q, mode: "insensitive" } }, { code: { contains: sp.q, mode: "insensitive" } }] } : {}),
        },
        include: {
          service: true, schedules: { where: { isActive: true } },
          staff: { include: { member: { include: { user: true } } }, orderBy: { isPrimary: "desc" } },
          _count: { select: { enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD"] } } } } },
        },
        orderBy: [{ status: "asc" }, { startDate: "asc" }],
      }),
    ),
    orgOptions(ctx),
  ]);
  return (
    <>
      <PageHeader
        title={ctx.assignedBatchIds ? "My batches" : "Batches"}
        description={ctx.assignedBatchIds ? "Batches you are assigned to teach." : "Each batch belongs to a service and has its own schedule, capacity and fee."}
        actions={manage && <BatchDialog slug={slug} services={opts.services} staff={opts.instructors} feePlans={opts.feePlans} initial={sp.service ? { serviceId: sp.service, status: "UPCOMING", deliveryMode: "OFFLINE", demoAvailable: true, demoSeatsPerSession: 2, capacity: 15, startDate: new Date().toISOString().slice(0, 10), scheduleDays: [] } : undefined} />}
      />
      <Card>
        <Toolbar>
          <SearchInput placeholder="Search batches…" />
          {!ctx.assignedBatchIds && <FilterSelect param="service" placeholder="All services" options={opts.services} />}
          <FilterSelect param="status" placeholder="Upcoming & active" options={["UPCOMING", "ACTIVE", "COMPLETED", "CANCELLED", "ARCHIVED"].map((s) => ({ value: s, label: humanize(s) }))} />
          {!ctx.assignedBatchIds && <FilterSelect param="staff" placeholder="Any staff" options={opts.staff} />}
        </Toolbar>
        {batches.length === 0 ? (
          <EmptyState icon={<Layers />} title="No batches found" description={manage ? "Create a batch under one of your services." : undefined} action={manage && <BatchDialog slug={slug} services={opts.services} staff={opts.instructors} feePlans={opts.feePlans} />} />
        ) : (
          <Table>
            <THead><TR><TH>Batch</TH><TH>Schedule</TH><TH>Instructor</TH><TH>Dates</TH><TH className="w-40">Occupancy</TH><TH>Fee</TH><TH>Status</TH></TR></THead>
            <TBody>
              {batches.map((b) => {
                const primary = b.staff.find((s) => s.isPrimary) ?? b.staff[0];
                return (
                  <TR key={b.id}>
                    <TD>
                      <Link href={`/o/${slug}/batches/${b.id}`} className="font-medium hover:underline">{b.name}</Link>
                      <div className="text-xs text-muted-foreground">{b.service.name}{b.code ? ` · ${b.code}` : ""} · {humanize(b.deliveryMode)}</div>
                    </TD>
                    <TD className="text-xs">{b.schedules.length ? b.schedules.map((s) => <div key={s.id}>{fmtDays(s.daysOfWeek)} · {fmtHHmm(s.startTime)}–{fmtHHmm(s.endTime)}</div>) : <span className="text-muted-foreground">No schedule</span>}</TD>
                    <TD>{primary ? <span className="flex items-center gap-2 text-sm"><Avatar name={primary.member.user.name} className="size-6 text-[10px]" color={primary.member.calendarColor} />{primary.member.user.name}{b.staff.length > 1 && <span className="text-xs text-muted-foreground">+{b.staff.length - 1}</span>}</span> : <span className="text-xs text-muted-foreground">Unassigned</span>}</TD>
                    <TD className="whitespace-nowrap text-xs">{fmtDay(b.startDate, "d MMM")} – {b.endDate ? fmtDay(b.endDate, "d MMM yy") : "open"}</TD>
                    <TD><div className="mb-1 text-xs tabular-nums">{b._count.enrolments}/{b.capacity}</div><Meter value={b._count.enrolments} max={b.capacity} /></TD>
                    <TD className="tabular-nums">{formatMoney(b.fee)}</TD>
                    <TD><StatusBadge status={b.status} /></TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
