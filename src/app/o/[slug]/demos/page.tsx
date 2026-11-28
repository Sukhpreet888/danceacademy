import Link from "next/link";
import { CalendarCheck2, ExternalLink } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { getOrgCtx } from "@/server/web/session";
import { orgOptions } from "@/server/queries/options";
import { localRangeToUtc, todayStr } from "@/server/tz";
import type { SP } from "@/server/web/present";
import { EmptyState, PageHeader, Pagination, StatCard, StatusBadge } from "@/components/app/page";
import { FilterSelect, SearchInput, Toolbar } from "@/components/app/filters";
import { DemoActions, StaffBookDemo } from "@/components/org/demo-actions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDate, fmtTime, humanize, pct } from "@/lib/utils";

export const metadata = { title: "Demo bookings" };
const PAGE = 25;

export default async function DemosPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  const tz = ctx.org.timezone;
  const page = Math.max(1, Number(sp.page ?? 1));
  const scope: Prisma.DemoBookingWhereInput = ctx.perms.has("demos.view_all") ? {} : { OR: [{ batchId: { in: ctx.assignedBatchIds ?? [] } }, { assignedStaffId: ctx.member?.id ?? "-" }] };
  const today = todayStr(tz);
  const when = sp.when ?? "upcoming";
  const where: Prisma.DemoBookingWhereInput = {
    ...scope,
    ...(sp.status ? { status: sp.status as never } : {}),
    ...(sp.batch ? { batchId: sp.batch } : {}),
    ...(when === "upcoming" ? { slotStart: { gte: localRangeToUtc(today, today, tz).gte } } : when === "past" ? { slotStart: { lt: new Date() } } : {}),
    ...(sp.q ? { OR: [{ studentName: { contains: sp.q, mode: "insensitive" } }, { phone: { contains: sp.q } }, { reference: { contains: sp.q, mode: "insensitive" } }] } : {}),
  };
  const [rows, total, stats, opts] = await Promise.all([
    ctx.db((tx) => tx.demoBooking.findMany({ where, include: { batch: true, service: true, assignedStaff: { include: { user: true } } }, orderBy: { slotStart: when === "past" ? "desc" : "asc" }, skip: (page - 1) * PAGE, take: PAGE })),
    ctx.db((tx) => tx.demoBooking.count({ where })),
    ctx.db((tx) => tx.demoBooking.groupBy({ by: ["status"], where: scope, _count: true })),
    orgOptions(ctx),
  ]);
  const count = (s: string) => stats.find((x) => x.status === s)?._count ?? 0;
  const all = stats.reduce((a, x) => a + x._count, 0);
  const converted = await ctx.db((tx) => tx.demoBooking.count({ where: { ...scope, convertedEnrolmentId: { not: null } } }));
  const manage = ctx.perms.has("demos.manage") && !ctx.readOnly;
  const qs = (p: number) => { const u = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]); u.set("page", String(p)); return `?${u}`; };
  return (
    <>
      <PageHeader
        title={ctx.perms.has("demos.view_all") ? "Demo bookings" : "Demo classes"}
        description="Public and walk-in demo requests. Confirm, reschedule, record attendance and convert to enrolments."
        actions={<>
          <Button asChild variant="outline" size="sm"><a href={`/demo/${slug}`} target="_blank" rel="noreferrer">Public booking page <ExternalLink /></a></Button>
          {manage && <StaffBookDemo slug={slug} batches={opts.batchOpts.map((b) => ({ value: b.value, label: b.label }))} tz={tz} />}
        </>}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Pending confirmation" value={count("PENDING")} tone={count("PENDING") ? "amber" : "default"} />
        <StatCard label="Confirmed / rescheduled" value={count("CONFIRMED") + count("RESCHEDULED")} />
        <StatCard label="Attendance rate" value={`${pct(count("COMPLETED"), count("COMPLETED") + count("NO_SHOW"))}%`} hint={`${count("COMPLETED")} attended · ${count("NO_SHOW")} no-show`} />
        <StatCard label="Conversion rate" value={`${pct(converted, all)}%`} hint={`${converted} of ${all} enrolled`} tone="green" />
      </div>
      <Card>
        <Toolbar>
          <SearchInput placeholder="Name, phone, reference…" />
          <FilterSelect param="when" placeholder="Upcoming" options={[{ value: "past", label: "Past" }, { value: "all", label: "All dates" }]} />
          <FilterSelect param="status" placeholder="All statuses" options={["PENDING", "CONFIRMED", "RESCHEDULED", "COMPLETED", "NO_SHOW", "CANCELLED"].map((s) => ({ value: s, label: humanize(s) }))} />
          <FilterSelect param="batch" placeholder="All batches" options={opts.batchOpts.map((b) => ({ value: b.value, label: b.label }))} />
        </Toolbar>
        {rows.length === 0 ? <EmptyState icon={<CalendarCheck2 />} title="No demo bookings here" description={`Share yourplatform/demo/${slug} with prospective students.`} /> : (
          <Table>
            <THead><TR><TH>Visitor</TH><TH>Course</TH><TH>Slot</TH><TH>Staff</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {rows.map((d) => (
                <TR key={d.id}>
                  <TD>
                    <div className="font-medium">{d.studentId ? <Link href={`/o/${slug}/students/${d.studentId}`} className="hover:underline">{d.studentName}</Link> : d.studentName}</div>
                    <div className="text-xs text-muted-foreground">{d.phone}{d.email ? ` · ${d.email}` : ""}{d.guardianName ? ` · guardian ${d.guardianName}` : ""}</div>
                    {d.message && <div className="mt-0.5 line-clamp-1 max-w-xs text-xs italic text-muted-foreground">“{d.message}”</div>}
                  </TD>
                  <TD className="text-xs"><div className="font-medium">{d.batch.name}</div><div className="text-muted-foreground">{d.service.name}</div></TD>
                  <TD className="whitespace-nowrap text-xs"><div className="font-medium">{fmtDate(d.slotStart, tz, "EEE d MMM")}</div><div className="text-muted-foreground">{fmtTime(d.slotStart, tz)}–{fmtTime(d.slotEnd, tz)}{!d.sessionId && " · 1:1"}</div></TD>
                  <TD className="text-xs">{d.assignedStaff?.user.name ?? "—"}</TD>
                  <TD><div className="flex flex-col items-start gap-1"><StatusBadge status={d.status} />{d.convertedEnrolmentId && <Badge tone="green">Enrolled</Badge>}<span className="font-mono text-[10px] text-muted-foreground">{d.reference} · {d.source.toLowerCase()}</span></div></TD>
                  <TD>{!ctx.readOnly && <DemoActions slug={slug} tz={tz} staff={opts.staff} batchOpts={opts.batchOpts} canConvert={ctx.perms.has("students.manage")} d={{ id: d.id, status: d.status, batchId: d.batchId, started: d.slotStart < new Date(), converted: !!d.convertedEnrolmentId, name: d.studentName }} />}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination page={page} pageSize={PAGE} total={total} href={qs} />
      </Card>
    </>
  );
}
