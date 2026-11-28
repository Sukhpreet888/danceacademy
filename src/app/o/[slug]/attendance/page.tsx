import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { getOrgCtx } from "@/server/web/session";
import { orgOptions } from "@/server/queries/options";
import { addDaysStr, localRangeToUtc, todayStr } from "@/server/tz";
import type { SP } from "@/server/web/present";
import { EmptyState, PageHeader, StatusBadge } from "@/components/app/page";
import { FilterSelect, Toolbar } from "@/components/app/filters";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtDate, fmtTime, pct } from "@/lib/utils";

export const metadata = { title: "Attendance" };

export default async function AttendancePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  const tz = ctx.org.timezone;
  const today = todayStr(tz);
  const days = Number(sp.days ?? 7);
  const range = localRangeToUtc(addDaysStr(today, -days), today, tz);
  const where: Prisma.ClassSessionWhereInput = {
    startsAt: { gte: range.gte, lt: new Date(Date.now() + 15 * 60_000) },
    status: { in: ["SCHEDULED", "COMPLETED"] },
    ...(sp.batch ? { batchId: sp.batch } : {}),
    ...(ctx.assignedBatchIds && !ctx.perms.has("attendance.view_all") ? { OR: [{ batchId: { in: ctx.assignedBatchIds } }, { instructorId: ctx.member?.id ?? "-" }] } : {}),
    ...(sp.pending ? { attendance: { none: {} } } : {}),
  };
  const [sessions, opts] = await Promise.all([
    ctx.db((tx) => tx.classSession.findMany({
      where, orderBy: { startsAt: "desc" }, take: 100,
      include: { batch: { include: { _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } } }, instructor: { include: { user: true } }, attendance: { select: { status: true } } },
    })),
    orgOptions(ctx),
  ]);
  return (
    <>
      <PageHeader title="Attendance" description="Mark attendance for recent classes and review attendance rates." actions={ctx.perms.has("reports.view") && <Button asChild variant="outline" size="sm"><Link href={`/o/${slug}/reports?tab=attendance`}>Attendance report</Link></Button>} />
      <Card>
        <Toolbar>
          <FilterSelect param="batch" placeholder="All batches" options={opts.batchOpts.filter((b) => !ctx.assignedBatchIds || ctx.assignedBatchIds.includes(b.value) || ctx.perms.has("attendance.view_all")).map((b) => ({ value: b.value, label: b.label }))} />
          <FilterSelect param="days" placeholder="Last 7 days" options={[{ value: "1", label: "Today & yesterday" }, { value: "30", label: "Last 30 days" }, { value: "90", label: "Last 90 days" }]} />
          <FilterSelect param="pending" placeholder="All classes" options={[{ value: "1", label: "Not yet marked" }]} />
        </Toolbar>
        {sessions.length === 0 ? <EmptyState icon={<ClipboardCheck />} title="No classes in this period" /> : (
          <Table>
            <THead><TR><TH>Class</TH><TH>When</TH><TH>Instructor</TH><TH>Marked</TH><TH className="text-right">Present</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {sessions.map((s) => {
                const present = s.attendance.filter((a) => a.status === "PRESENT" || a.status === "LATE").length;
                const marked = s.attendance.length > 0;
                return (
                  <TR key={s.id}>
                    <TD className="font-medium">{s.batch.name}</TD>
                    <TD className="whitespace-nowrap text-xs">{fmtDate(s.startsAt, tz, "EEE d MMM")} · {fmtTime(s.startsAt, tz)}</TD>
                    <TD className="text-xs">{s.instructor?.user.name ?? "—"}</TD>
                    <TD className="text-xs">{marked ? `${s.attendance.length}/${s.batch._count.enrolments}` : <span className="font-medium text-amber-600">Not marked</span>}</TD>
                    <TD className="text-right tabular-nums">{marked ? `${pct(present, s.attendance.length)}%` : "—"}</TD>
                    <TD><StatusBadge status={s.status} /></TD>
                    <TD className="text-right"><Button asChild size="sm" variant={marked ? "ghost" : "outline"}><Link href={`/o/${slug}/attendance/${s.id}`}>{marked ? "View" : "Mark"}</Link></Button></TD>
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
