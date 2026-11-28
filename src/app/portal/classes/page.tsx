import { portalData } from "@/server/queries/portal";
import type { SP } from "@/server/web/present";
import { EmptyState, PageHeader, Section, StatusBadge, TabLinks } from "@/components/app/page";
import { fmtDate, fmtDays, fmtHHmm, fmtTime } from "@/lib/utils";

export const metadata = { title: "My classes" };

export default async function PortalClasses({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const tab = sp.tab ?? "upcoming";
  const p = await portalData();
  const tz = p.tz;
  const batchIds = p.enrolments.map((e) => e.batchId);
  const sessions = await p.db((tx) => tx.classSession.findMany({
    where: {
      batchId: { in: batchIds },
      ...(tab === "upcoming" ? { startsAt: { gte: new Date() }, status: "SCHEDULED" } : tab === "changes" ? { status: { in: ["CANCELLED", "RESCHEDULED"] } } : { startsAt: { lt: new Date() }, status: { in: ["COMPLETED", "SCHEDULED"] } }),
    },
    include: { batch: true, rescheduledTo: true, rescheduledFrom: true, instructor: { include: { user: { select: { name: true } } } }, attendance: { where: { studentId: p.student.id } } },
    orderBy: { startsAt: tab === "past" ? "desc" : "asc" }, take: 80,
  }));
  return (
    <>
      <PageHeader title="My classes" description="Your schedule across all enrolled batches." />
      <div className="mb-6 grid gap-3 md:grid-cols-2">
        {p.enrolments.filter((e) => e.status === "ACTIVE" || e.status === "ON_HOLD").map((e) => (
          <div key={e.id} className="rounded-lg border bg-card p-4">
            <div className="flex items-center justify-between"><span className="font-medium">{e.batch.name}</span><StatusBadge status={e.status} /></div>
            <div className="mt-1 text-sm text-muted-foreground">{e.batch.schedules.map((s) => `${fmtDays(s.daysOfWeek)} · ${fmtHHmm(s.startTime)}–${fmtHHmm(s.endTime)}`).join("; ") || "Schedule to be announced"}</div>
            <div className="mt-1 text-xs text-muted-foreground">{e.batch.deliveryMode === "ONLINE" ? "Online" : e.batch.location} · {e.batch.staff[0]?.member.user.name ?? ""}</div>
          </div>
        ))}
      </div>
      <TabLinks base="/portal/classes" current={tab} tabs={[{ key: "upcoming", label: "Upcoming" }, { key: "changes", label: "Cancelled & rescheduled" }, { key: "past", label: "Past & attendance" }]} />
      <Section flush>
        {sessions.length === 0 ? <EmptyState title="Nothing to show" /> : (
          <ul className="divide-y">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="w-36 shrink-0"><div className={`text-sm font-medium ${s.status === "CANCELLED" || s.status === "RESCHEDULED" ? "line-through text-muted-foreground" : ""}`}>{fmtDate(s.startsAt, tz, "EEE, d MMM")}</div><div className="text-xs text-muted-foreground">{fmtTime(s.startsAt, tz)}–{fmtTime(s.endsAt, tz)}</div></div>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="font-medium">{s.batch.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {s.instructor?.user.name}{s.meetingUrl && s.status === "SCHEDULED" && <> · <a href={s.meetingUrl} className="text-primary hover:underline" target="_blank" rel="noreferrer">Join online</a></>}{s.location && ` · ${s.location}`}
                    {s.cancellationReason && ` · Reason: ${s.cancellationReason}`}
                    {s.rescheduledTo && <> · Moved to <b>{fmtDate(s.rescheduledTo.startsAt, tz, "EEE d MMM, h:mm a")}</b></>}
                    {s.rescheduledFrom && <> · Rescheduled from {fmtDate(s.rescheduledFrom.startsAt, tz, "d MMM, h:mm a")}</>}
                  </div>
                </div>
                {s.attendance[0] ? <StatusBadge status={s.attendance[0].status} /> : <StatusBadge status={s.status} />}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
