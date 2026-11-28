import Link from "next/link";
import { CalendarDays, Wallet, AlertCircle, Megaphone } from "lucide-react";
import { portalData } from "@/server/queries/portal";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { Badge } from "@/components/ui/badge";
import { fmtDate, fmtDay, fmtDays, fmtHHmm, fmtTime, formatMoney } from "@/lib/utils";

export const metadata = { title: "My dashboard" };

export default async function PortalHome() {
  const p = await portalData();
  const batchIds = p.enrolments.filter((e) => e.status === "ACTIVE" || e.status === "ON_HOLD").map((e) => e.batchId);
  const [upcoming, changes, announcements] = await p.db((tx) => Promise.all([
    tx.classSession.findMany({ where: { batchId: { in: batchIds }, startsAt: { gte: new Date() }, status: "SCHEDULED" }, include: { batch: true }, orderBy: { startsAt: "asc" }, take: 6 }),
    tx.classSession.findMany({ where: { batchId: { in: batchIds }, status: { in: ["CANCELLED", "RESCHEDULED"] }, startsAt: { gte: new Date(Date.now() - 2 * 86_400_000) } }, include: { batch: true, rescheduledTo: true }, orderBy: { startsAt: "asc" }, take: 5 }),
    tx.announcement.findMany({ where: { OR: [{ organisationId: p.org.id }, { organisationId: null }], audience: { in: ["STUDENTS", "EVERYONE"] } }, orderBy: { publishedAt: "desc" }, take: 3 }),
  ]));
  const outstanding = p.enrolments.reduce((a, e) => a + e.summary.outstanding, 0);
  const overdue = p.enrolments.reduce((a, e) => a + e.summary.overdueAmount, 0);
  const next = p.enrolments.map((e) => e.summary.nextDue).filter(Boolean).sort((a, b) => a!.date.getTime() - b!.date.getTime())[0];
  const tz = p.tz;
  return (
    <>
      <PageHeader title={`Hi ${p.student.fullName.split(" ")[0]} 👋`} description={`${p.org.name} · Student ID ${p.student.studentCode}`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Enrolled batches" value={batchIds.length} icon={<CalendarDays />} href="/portal/classes" />
        <StatCard label="Next class" value={upcoming[0] ? fmtDate(upcoming[0].startsAt, tz, "EEE d MMM") : "—"} hint={upcoming[0] ? `${fmtTime(upcoming[0].startsAt, tz)} · ${upcoming[0].batch.name}` : undefined} />
        <StatCard label="Fees outstanding" value={formatMoney(outstanding)} tone={overdue ? "red" : outstanding ? "amber" : "green"} icon={<Wallet />} href="/portal/fees" hint={overdue ? `${formatMoney(overdue)} overdue` : undefined} />
        <StatCard label="Next payment due" value={next ? fmtDay(next.date, "d MMM") : "—"} hint={next ? formatMoney(next.amount) : "All paid up"} />
      </div>
      {changes.length > 0 && (
        <Section title="Schedule changes" className="mt-6" flush>
          <ul className="divide-y">
            {changes.map((s) => (
              <li key={s.id} className="flex items-start gap-3 px-5 py-3">
                <AlertCircle className={`mt-0.5 size-4 shrink-0 ${s.status === "CANCELLED" ? "text-red-500" : "text-purple-500"}`} />
                <div className="text-sm">
                  <b>{s.batch.name}</b> on {fmtDate(s.startsAt, tz, "EEE d MMM")} at {fmtTime(s.startsAt, tz)} was {s.status === "CANCELLED" ? "cancelled" : "rescheduled"}.
                  {s.cancellationReason && <span className="text-muted-foreground"> Reason: {s.cancellationReason}.</span>}
                  {s.rescheduledTo && <span> New time: <b>{fmtDate(s.rescheduledTo.startsAt, tz, "EEE d MMM, h:mm a")}</b>.</span>}
                  {s.status === "CANCELLED" && s.replacementPlanned && !s.rescheduledTo && <span className="text-muted-foreground"> A replacement class will be announced.</span>}
                </div>
                <StatusBadge status={s.status} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Upcoming classes" flush actions={<Link href="/portal/classes" className="text-xs text-primary hover:underline">Full schedule</Link>}>
          {upcoming.length === 0 ? <EmptyState title="No upcoming classes" /> : (
            <ul className="divide-y">{upcoming.map((s) => <li key={s.id} className="flex items-center justify-between px-5 py-2.5"><span className="text-sm font-medium">{s.batch.name}</span><span className="text-xs text-muted-foreground">{fmtDate(s.startsAt, tz, "EEE d MMM")} · {fmtTime(s.startsAt, tz)}</span></li>)}</ul>
          )}
        </Section>
        <Section title="My courses" flush>
          {p.enrolments.length === 0 ? <EmptyState title="Not enrolled yet" /> : (
            <ul className="divide-y">
              {p.enrolments.map((e) => (
                <li key={e.id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{e.batch.name}</span><StatusBadge status={e.status} /></div>
                  <div className="text-xs text-muted-foreground">{e.batch.service.name} · {e.batch.schedules.map((s) => `${fmtDays(s.daysOfWeek)} ${fmtHHmm(s.startTime)}`).join("; ")} · {e.batch.staff[0]?.member.user.name ?? ""}</div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      {announcements.length > 0 && (
        <Section title="Announcements" className="mt-6" flush>
          <ul className="divide-y">{announcements.map((a) => <li key={a.id} className="flex gap-3 px-5 py-3"><Megaphone className="mt-0.5 size-4 shrink-0 text-primary" /><div><div className="text-sm font-medium">{a.title} {!a.organisationId && <Badge>Platform</Badge>}</div><p className="text-sm text-muted-foreground">{a.body}</p></div></li>)}</ul>
        </Section>
      )}
    </>
  );
}
