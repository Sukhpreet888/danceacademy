import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgCtx } from "@/server/web/session";
import { canManage, sessionLite } from "@/server/web/present";
import { can } from "@/server/context";
import { EmptyState, KV, PageHeader, Section, StatusBadge } from "@/components/app/page";
import { AttendanceSheet } from "@/components/org/attendance-sheet";
import { SessionActions } from "@/components/org/session-actions";
import { Button } from "@/components/ui/button";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/utils";

export default async function SessionPage({ params }: { params: Promise<{ slug: string; sessionId: string }> }) {
  const { slug, sessionId } = await params;
  const ctx = await getOrgCtx(slug);
  const tz = ctx.org.timezone;
  const s = await ctx.db((tx) => tx.classSession.findFirst({
    where: { id: sessionId },
    include: {
      batch: { include: { service: true, staff: true, enrolments: { where: { status: { in: ["ACTIVE", "ON_HOLD", "COMPLETED"] } }, include: { student: true }, orderBy: { student: { fullName: "asc" } } } } },
      instructor: { include: { user: true } }, attendance: true, rescheduledFrom: true, rescheduledTo: true,
      demoBookings: { where: { status: { not: "CANCELLED" } } },
    },
  }));
  if (!s) notFound();
  const mine = ctx.assignedBatchIds === null || ctx.assignedBatchIds.includes(s.batchId) || s.instructorId === ctx.member?.id;
  if (!mine && !can(ctx, "attendance.view_all")) notFound();
  const att = new Map(s.attendance.map((a) => [a.studentId, a.status]));
  const editable = !ctx.readOnly && (s.status === "SCHEDULED" || s.status === "COMPLETED") && s.startsAt.getTime() <= Date.now() + 15 * 60_000 && (can(ctx, "attendance.view_all") || (can(ctx, "attendance.mark") && mine));
  const canceller = s.cancelledById ? await ctx.db((tx) => tx.auditLog.findFirst({ where: { entityId: s.id, action: "session.cancel" }, select: { actorName: true } })) : null;
  return (
    <>
      <PageHeader
        back={{ href: `/o/${slug}/batches/${s.batchId}?tab=schedule`, label: s.batch.name }}
        title={<span className="flex items-center gap-3">{s.batch.name} <StatusBadge status={s.status} /></span>}
        description={`${fmtDate(s.startsAt, tz, "EEEE, d MMMM yyyy")} · ${fmtTime(s.startsAt, tz)}–${fmtTime(s.endsAt, tz)}`}
        actions={<SessionActions slug={slug} s={sessionLite(s, tz)} canManage={canManage(ctx, s)} trigger={<Button variant="outline" size="sm">Class actions</Button>} />}
      />
      {s.status === "CANCELLED" && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          <b>Cancelled</b>{s.cancelledAt && <> on {fmtDateTime(s.cancelledAt, tz)}</>}{canceller && <> by {canceller.actorName}</>}. Reason: {s.cancellationReason}.{s.cancellationMessage && <> Message: “{s.cancellationMessage}”.</>}{s.replacementPlanned && " A replacement class is planned."}
          {s.rescheduledTo && <> Replacement: <Link className="underline" href={`/o/${slug}/attendance/${s.rescheduledTo.id}`}>{fmtDateTime(s.rescheduledTo.startsAt, tz)}</Link>.</>}
        </div>
      )}
      {s.status === "RESCHEDULED" && s.rescheduledTo && (
        <div className="mb-6 rounded-lg border border-purple-200 bg-purple-50 p-4 text-sm text-purple-900 dark:border-purple-500/30 dark:bg-purple-500/10 dark:text-purple-200">
          This class was rescheduled to <Link className="font-medium underline" href={`/o/${slug}/attendance/${s.rescheduledTo.id}`}>{fmtDateTime(s.rescheduledTo.startsAt, tz)}</Link>{s.rescheduleReason ? ` — ${s.rescheduleReason}` : ""}.
        </div>
      )}
      {s.rescheduledFrom && <div className="mb-6 rounded-lg border bg-muted/40 p-3 text-sm">Rescheduled from <Link className="underline" href={`/o/${slug}/attendance/${s.rescheduledFrom.id}`}>{fmtDateTime(s.rescheduledFrom.startsAt, tz)}</Link>.</div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Section title="Attendance" description={editable ? "Saving marks the class as completed." : s.startsAt > new Date() ? "Attendance opens 15 minutes before class." : undefined} flush>
          {s.batch.enrolments.length === 0 ? <EmptyState title="No students enrolled" /> : (
            <AttendanceSheet slug={slug} sessionId={s.id} editable={editable} students={s.batch.enrolments.map((e) => ({ id: e.studentId, name: e.student.fullName, photo: e.student.photoUrl, status: (att.get(e.studentId) ?? null) as never }))} />
          )}
        </Section>
        <div className="flex flex-col gap-4">
          <Section title="Class details">
            <KV cols={1} items={[
              ["Service", s.batch.service.name], ["Instructor", s.instructor?.user.name ?? "Unassigned"],
              ["Location", s.location ?? "—"], ...(s.meetingUrl ? [["Meeting link", <a key="m" href={s.meetingUrl} className="break-all text-primary hover:underline" target="_blank" rel="noreferrer">{s.meetingUrl}</a>] as [string, React.ReactNode]] : []),
              ["Generated from", s.scheduleId ? "Recurring schedule" : "One-off / rescheduled"],
            ]} />
          </Section>
          {s.demoBookings.length > 0 && (
            <Section title="Demo visitors">
              <ul className="flex flex-col gap-2 text-sm">{s.demoBookings.map((d) => <li key={d.id} className="flex justify-between"><span>{d.studentName}</span><StatusBadge status={d.status} /></li>)}</ul>
            </Section>
          )}
        </div>
      </div>
    </>
  );
}
