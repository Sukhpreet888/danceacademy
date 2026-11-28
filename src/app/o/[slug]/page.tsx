import Link from "next/link";
import { BookOpen, CalendarCheck2, CalendarDays, GraduationCap, Layers, Users, Wallet, AlertCircle, CalendarClock, UserCheck } from "lucide-react";
import { getOrgCtx } from "@/server/web/session";
import { orgDashboard, staffDashboard } from "@/server/queries/dashboard";
import { isStaffMode } from "@/server/web/nav";
import { canManage, sessionLite, type SP } from "@/server/web/present";
import { EmptyState, PageHeader, Section, StatCard, StatusBadge } from "@/components/app/page";
import { DateRange, FilterSelect } from "@/components/app/filters";
import { BarSeries } from "@/components/app/charts";
import { SessionActions } from "@/components/org/session-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtDate, fmtDateTime, fmtDay, fmtDays, fmtHHmm, fmtTime, formatMoney, humanize } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params;
  const sp = await searchParams;
  const ctx = await getOrgCtx(slug);
  const tz = ctx.org.timezone;
  const base = `/o/${slug}`;
  const greeting = `Good ${Number(fmtDate(new Date(), tz, "H")) < 12 ? "morning" : Number(fmtDate(new Date(), tz, "H")) < 17 ? "afternoon" : "evening"}, ${ctx.actor.name.split(" ")[0]}`;

  if (isStaffMode(ctx)) {
    const d = await staffDashboard(ctx);
    return (
      <>
        <PageHeader title={greeting} description={`${fmtDate(new Date(), tz, "EEEE, d MMMM")} · here's your teaching day`} actions={<Button asChild variant="outline"><Link href={`${base}/calendar`}><CalendarDays /> My calendar</Link></Button>} />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="My batches" value={d.batches.length} icon={<Layers />} href={`${base}/batches`} />
          <StatCard label="My students" value={d.students} icon={<GraduationCap />} href={`${base}/students`} />
          <StatCard label="Classes today" value={d.todays.filter((s) => s.status !== "CANCELLED" && s.status !== "RESCHEDULED").length} icon={<CalendarDays />} />
          <StatCard label="Attendance to mark" value={d.pendingAttendance.length} tone={d.pendingAttendance.length ? "amber" : "default"} icon={<UserCheck />} href={`${base}/attendance`} />
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <Section title="Today's classes" className="lg:col-span-2" flush>
            {d.todays.length === 0 ? <EmptyState title="No classes today" description="Enjoy the breather." /> : (
              <ul className="divide-y">
                {d.todays.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                    <div className="w-20 shrink-0 text-sm font-semibold tabular-nums">{fmtTime(s.startsAt, tz)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{s.batch.name}</div>
                      <div className="text-xs text-muted-foreground">{fmtTime(s.startsAt, tz)}–{fmtTime(s.endsAt, tz)} · {s.location ?? (s.meetingUrl ? "Online" : "—")}{s._count.demoBookings ? ` · ${s._count.demoBookings} demo` : ""}</div>
                    </div>
                    <StatusBadge status={s.status} />
                    <SessionActions slug={slug} s={sessionLite(s, tz)} canManage={canManage(ctx, s)} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Upcoming demo classes" flush actions={<Link href={`${base}/demos`} className="text-xs text-primary hover:underline">All</Link>}>
            {d.demos.length === 0 ? <EmptyState title="No demos assigned" /> : (
              <ul className="divide-y">
                {d.demos.map((b) => (
                  <li key={b.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{b.studentName}</span><StatusBadge status={b.status} /></div>
                    <div className="text-xs text-muted-foreground">{b.batch.name} · {fmtDateTime(b.slotStart, tz)}</div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="My batches" className="lg:col-span-2" flush>
            {d.batches.length === 0 ? <EmptyState title="You haven't been assigned to a batch yet" description="Ask your organisation admin to assign you." /> : (
              <ul className="divide-y">
                {d.batches.map((b) => (
                  <li key={b.id}>
                    <Link href={`${base}/batches/${b.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/40">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium">{b.name}</div>
                        <div className="text-xs text-muted-foreground">{b.service.name} · {b.schedules.map((x) => `${fmtDays(x.daysOfWeek)} ${fmtHHmm(x.startTime)}`).join("; ") || "No schedule"}</div>
                      </div>
                      <span className="text-xs text-muted-foreground">{b._count.enrolments}/{b.capacity}</span>
                      <StatusBadge status={b.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Needs attendance" flush>
            {d.pendingAttendance.length === 0 ? <EmptyState title="All caught up" /> : (
              <ul className="divide-y">
                {d.pendingAttendance.map((s) => (
                  <li key={s.id}><Link href={`${base}/attendance/${s.id}`} className="block px-5 py-3 hover:bg-muted/40"><div className="text-sm font-medium">{s.batch.name}</div><div className="text-xs text-muted-foreground">{fmtDateTime(s.startsAt, tz)}</div></Link></li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </>
    );
  }

  const [d, filters] = await Promise.all([
    orgDashboard(ctx, { serviceId: sp.service, batchId: sp.batch, staffId: sp.staff, from: sp.from, to: sp.to }),
    ctx.db((tx) => Promise.all([
      tx.service.findMany({ where: { deletedAt: null, status: { not: "ARCHIVED" } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      tx.batch.findMany({ where: { deletedAt: null, status: { in: ["ACTIVE", "UPCOMING"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      tx.organisationMember.findMany({ where: { status: "ACTIVE" }, include: { user: { select: { name: true } } } }),
    ])),
  ]);
  const [services, batches, staff] = filters;
  const fees = ctx.perms.has("fees.view");
  const rangeLabel = `${fmtDay(new Date(d.range.from + "T00:00:00Z"), "d MMM")} – ${fmtDay(new Date(d.range.to + "T00:00:00Z"), "d MMM")}`;
  return (
    <>
      <PageHeader title={greeting} description={`${fmtDate(new Date(), tz, "EEEE, d MMMM yyyy")} · ${ctx.org.name}`} />
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <FilterSelect param="service" placeholder="All services" options={services.map((s) => ({ value: s.id, label: s.name }))} />
        <FilterSelect param="batch" placeholder="All batches" options={batches.map((s) => ({ value: s.id, label: s.name }))} />
        <FilterSelect param="staff" placeholder="All staff" options={staff.map((m) => ({ value: m.id, label: m.user.name }))} />
        <DateRange />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Total students" value={d.cards.totalStudents} icon={<GraduationCap />} href={`${base}/students`} />
        <StatCard label="Active students" value={d.cards.activeStudents} icon={<UserCheck />} href={`${base}/students?status=ACTIVE`} />
        <StatCard label="Services" value={d.cards.totalServices} icon={<BookOpen />} href={`${base}/services`} />
        <StatCard label="Active batches" value={d.cards.activeBatches} icon={<Layers />} href={`${base}/batches`} />
        <StatCard label="Staff" value={d.cards.totalStaff} icon={<Users />} href={`${base}/staff`} />
        <StatCard label="Today's classes" value={d.cards.todaysClasses} icon={<CalendarDays />} href={`${base}/calendar?view=day`} />
        <StatCard label="Today's demos" value={d.cards.todaysDemos} icon={<CalendarCheck2 />} href={`${base}/demos`} />
        {fees && <StatCard label="Collected" value={formatMoney(d.cards.collected)} hint={rangeLabel} tone="green" icon={<Wallet />} href={`${base}/fees?tab=payments`} />}
        {fees && <StatCard label="Outstanding fees" value={formatMoney(d.cards.outstanding)} tone="red" icon={<AlertCircle />} href={`${base}/fees`} />}
        {fees && <StatCard label="Due in 7 days" value={formatMoney(d.cards.upcomingDueAmount)} hint={`${d.cards.upcomingDueCount} invoice${d.cards.upcomingDueCount === 1 ? "" : "s"}`} tone="amber" icon={<CalendarClock />} href={`${base}/fees?status=PENDING`} />}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Section title="Today's schedule" className="xl:col-span-2" flush actions={<Link href={`${base}/calendar?view=day`} className="text-xs text-primary hover:underline">Open calendar</Link>}>
          {d.todaySchedule.length === 0 ? <EmptyState title="No classes scheduled today" /> : (
            <ul className="divide-y">
              {d.todaySchedule.map((s) => (
                <li key={s.id} className="flex items-center gap-3 px-5 py-2.5">
                  <div className="w-16 shrink-0 text-sm font-semibold tabular-nums">{fmtTime(s.startsAt, tz)}</div>
                  <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: s.instructor?.calendarColor ?? "#94a3b8" }} />
                  <div className="min-w-0 flex-1">
                    <div className={`truncate text-sm font-medium ${s.status === "CANCELLED" || s.status === "RESCHEDULED" ? "text-muted-foreground line-through" : ""}`}>{s.batch.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{s.batch.service.name} · {s.instructor?.user.name ?? "Unassigned"} · {fmtTime(s.startsAt, tz)}–{fmtTime(s.endsAt, tz)}</div>
                  </div>
                  <StatusBadge status={s.status} />
                  <SessionActions slug={slug} s={sessionLite(s, tz)} canManage={canManage(ctx, s)} />
                </li>
              ))}
            </ul>
          )}
        </Section>
        {fees ? (
          <Section title="Monthly collections" description="Net of refunds, last 6 months">
            {d.months.length ? <BarSeries data={d.months.map((m) => ({ month: fmtDay(new Date(m.month + "-01T00:00:00Z"), "MMM"), amount: m.amount / 100 }))} x="month" y="amount" format="money" height={200} /> : <EmptyState title="No payments yet" />}
          </Section>
        ) : <div />}

        <Section title="Upcoming classes" description="Next 7 days" flush>
          {d.upcoming.length === 0 ? <EmptyState title="Nothing scheduled" /> : (
            <ul className="divide-y">
              {d.upcoming.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                  <div className="min-w-0"><div className="truncate font-medium">{s.batch.name}</div><div className="text-xs text-muted-foreground">{s.instructor?.user.name ?? "Unassigned"}</div></div>
                  <div className="shrink-0 text-right text-xs text-muted-foreground">{fmtDate(s.startsAt, tz, "EEE d MMM")}<br />{fmtTime(s.startsAt, tz)}</div>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Recent demo bookings" flush actions={<Link href={`${base}/demos`} className="text-xs text-primary hover:underline">View all</Link>}>
          {d.recentDemos.length === 0 ? <EmptyState title="No demo bookings yet" description={`Share /demo/${slug} to start collecting bookings.`} /> : (
            <ul className="divide-y">
              {d.recentDemos.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                  <div className="min-w-0"><div className="truncate text-sm font-medium">{b.studentName}</div><div className="truncate text-xs text-muted-foreground">{b.batch.name} · {fmtDateTime(b.slotStart, tz)}</div></div>
                  <StatusBadge status={b.status} />
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Recently cancelled classes" flush>
          {d.cancelled.length === 0 ? <EmptyState title="No cancellations" /> : (
            <ul className="divide-y">
              {d.cancelled.map((s) => (
                <li key={s.id} className="px-5 py-2.5">
                  <div className="text-sm font-medium">{s.batch.name}</div>
                  <div className="text-xs text-muted-foreground">{fmtDateTime(s.startsAt, tz)} · {s.cancellationReason}</div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {fees && (
          <Section title="Recent payments" flush actions={<Link href={`${base}/fees?tab=payments`} className="text-xs text-primary hover:underline">Ledger</Link>}>
            {d.recentPayments.length === 0 ? <EmptyState title="No payments yet" /> : (
              <ul className="divide-y">
                {d.recentPayments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <div className="min-w-0"><div className="truncate text-sm font-medium">{p.student.fullName}</div><div className="truncate text-xs text-muted-foreground">{p.enrolment.batch.name} · {humanize(p.method)} · {fmtDate(p.paidAt, tz, "d MMM")}</div></div>
                    <span className={`text-sm font-semibold tabular-nums ${p.type === "REFUND" ? "text-purple-600" : ""}`}>{p.type === "REFUND" ? "−" : ""}{formatMoney(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
        {fees && (
          <Section title="Pending fee collections" description="Overdue invoices" flush actions={<Link href={`${base}/fees?status=OVERDUE`} className="text-xs text-primary hover:underline">All overdue</Link>}>
            {d.overdue.length === 0 ? <EmptyState title="Nothing overdue 🎉" /> : (
              <ul className="divide-y">
                {d.overdue.map((i) => (
                  <li key={i.id}>
                    <Link href={`${base}/students/${i.studentId}?tab=fees`} className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-muted/40">
                      <div className="min-w-0"><div className="truncate text-sm font-medium">{i.student.fullName}</div><div className="truncate text-xs text-muted-foreground">{i.enrolment.batch.name} · due {fmtDay(i.dueDate, "d MMM")}</div></div>
                      <span className="text-sm font-semibold tabular-nums text-red-600">{formatMoney(i.total - i.amountPaid)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
        {d.activity.length > 0 && (
          <Section title="Staff activity" flush>
            <ul className="divide-y">
              {d.activity.map((a) => (
                <li key={a.id} className="px-5 py-2.5">
                  <div className="line-clamp-2 text-sm"><span className="font-medium">{a.actorName}</span> <span className="text-muted-foreground">{a.summary ?? a.action}</span></div>
                  <div className="text-[11px] text-muted-foreground">{fmtDateTime(a.createdAt, tz)}</div>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
      {fees && d.upcomingDue.length > 0 && (
        <Section title="Upcoming fee due dates" className="mt-6" flush>
          <ul className="divide-y">
            {d.upcomingDue.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <span className="truncate"><b className="font-medium">{i.student.fullName}</b> <span className="text-muted-foreground">· {i.enrolment.batch.name}</span></span>
                <span className="flex items-center gap-3"><Badge tone="amber">{fmtDay(i.dueDate, "EEE d MMM")}</Badge><span className="font-semibold tabular-nums">{formatMoney(i.total - i.amountPaid)}</span></span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
