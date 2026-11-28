import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrgCtx } from "@/server/web/session";
import { assertBatchAccess } from "@/server/context";
import { orgOptions } from "@/server/queries/options";
import { canManage, sessionLite, type SP } from "@/server/web/present";
import { summarise } from "@/server/services/fees";
import { dayStr, todayStr } from "@/server/tz";
import { EmptyState, KV, Meter, PageHeader, Section, StatusBadge, TabLinks } from "@/components/app/page";
import { BatchDialog, EnrolDialog, ScheduleDialog } from "@/components/org/dialogs";
import { AssignStaff } from "@/components/org/batch-staff";
import { SessionActions } from "@/components/org/session-actions";
import { ActionButton } from "@/components/app/form";
import { setBatchStatusAction, removeStaffAction, deactivateScheduleAction } from "@/server/actions/org";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { ChevronDown } from "lucide-react";
import { fmtDate, fmtDateTime, fmtDay, fmtDays, fmtHHmm, fmtTime, formatMoney, humanize } from "@/lib/utils";

export default async function BatchPage({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: SP }) {
  const { slug, id } = await params;
  const sp = await searchParams;
  const tab = sp.tab ?? "students";
  const ctx = await getOrgCtx(slug);
  assertBatchAccess(ctx, id);
  const tz = ctx.org.timezone;
  const today = todayStr(tz);
  const b = await ctx.db((tx) =>
    tx.batch.findFirst({
      where: { id, deletedAt: null },
      include: {
        service: true, feePlan: true,
        schedules: { orderBy: { createdAt: "asc" }, include: { instructor: { include: { user: true } } } },
        staff: { include: { member: { include: { user: true, role: true } } }, orderBy: { isPrimary: "desc" } },
        enrolments: { where: { status: { not: "CANCELLED" } }, include: { student: true, invoices: true, payments: true }, orderBy: { student: { fullName: "asc" } } },
        demoBookings: { orderBy: { slotStart: "desc" }, take: 30 },
      },
    }),
  );
  if (!b) notFound();
  const fees = ctx.perms.has("fees.view");
  const manage = ctx.perms.has("batches.manage") && !ctx.readOnly;
  const sessions = tab === "schedule" || tab === "history" ? await ctx.db((tx) =>
    tx.classSession.findMany({
      where: { batchId: id, ...(tab === "schedule" ? { endsAt: { gte: new Date() } } : { startsAt: { lt: new Date() } }) },
      include: { batch: true, instructor: { include: { user: true } }, rescheduledFrom: true, _count: { select: { attendance: true } } },
      orderBy: { startsAt: tab === "schedule" ? "asc" : "desc" }, take: 60,
    }),
  ) : [];
  const opts = manage ? await orgOptions(ctx) : null;
  // Students who can be enrolled here: not deleted and not already actively enrolled in this batch.
  const enrolable = manage && ctx.perms.has("students.manage")
    ? await ctx.db((tx) => tx.student.findMany({
        where: { deletedAt: null, status: { not: "DROPPED" }, enrolments: { none: { batchId: id, status: { in: ["ACTIVE", "ON_HOLD"] } } } },
        select: { id: true, fullName: true, studentCode: true, phone: true, email: true, userId: true },
        orderBy: { fullName: "asc" }, take: 2000,
      }))
    : [];
  const active = b.enrolments.filter((e) => e.status === "ACTIVE" || e.status === "ON_HOLD");
  const primary = b.staff.find((s) => s.isPrimary);

  return (
    <>
      <PageHeader
        back={{ href: `/o/${slug}/batches`, label: "Batches" }}
        title={<span className="flex flex-wrap items-center gap-3">{b.name} <StatusBadge status={b.status} /></span>}
        description={`${b.service.name}${b.code ? ` · ${b.code}` : ""}`}
        actions={manage && opts && (
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="sm">Status <ChevronDown /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {(["UPCOMING", "ACTIVE", "COMPLETED", "CANCELLED", "ARCHIVED"] as const).filter((s) => s !== b.status).map((s) => (
                  <DropdownMenuItem key={s} asChild>
                    <form action={async () => { "use server"; await setBatchStatusAction(slug, id, s); }}><button className="w-full text-left">Mark {humanize(s).toLowerCase()}</button></form>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <BatchDialog slug={slug} id={id} services={opts.services} staff={opts.instructors} feePlans={opts.feePlans}
              initial={{ ...b, startDate: dayStr(b.startDate), endDate: b.endDate ? dayStr(b.endDate) : "", fee: String(b.fee / 100), feePlanId: b.feePlanId ?? "", primaryInstructorId: primary?.memberId ?? "", location: b.location ?? "", meetingUrl: b.meetingUrl ?? "", code: b.code ?? "", description: b.description ?? "" }} />
            {ctx.perms.has("students.manage") && opts.batchOpts.some((x) => x.value === id) && (
              <EnrolDialog slug={slug} batches={opts.batchOpts.filter((x) => x.value === id)} title={`Enrol a student in ${b.name}`}
                students={enrolable.map((s) => ({ value: s.id, label: `${s.fullName} · ${s.studentCode}${s.phone ? ` · ${s.phone}` : ""}`, email: s.email, hasLogin: !!s.userId }))} />
            )}
          </>
        )}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <TabLinks base={`/o/${slug}/batches/${id}`} current={tab} tabs={[
            { key: "students", label: "Students", count: active.length },
            { key: "schedule", label: "Upcoming classes" },
            { key: "history", label: "Past classes" },
            { key: "staff", label: "Staff", count: b.staff.length },
            { key: "demos", label: "Demos", count: b.demoBookings.length },
          ]} />

          {tab === "students" && (
            <Section flush>
              {b.enrolments.length === 0 ? <EmptyState title="No students enrolled yet" /> : (
                <Table>
                  <THead><TR><TH>Student</TH><TH>Enrolled</TH><TH>Status</TH>{fees && <><TH className="text-right">Paid</TH><TH className="text-right">Outstanding</TH><TH>Fees</TH></>}</TR></THead>
                  <TBody>
                    {b.enrolments.map((e) => {
                      const s = summarise(e, e.invoices, e.payments, today);
                      return (
                        <TR key={e.id}>
                          <TD><Link href={`/o/${slug}/students/${e.studentId}`} className="flex items-center gap-2 font-medium hover:underline"><Avatar name={e.student.fullName} src={e.student.photoUrl} className="size-7 text-[10px]" />{e.student.fullName}</Link></TD>
                          <TD className="text-xs">{fmtDay(e.enrolledOn)}</TD>
                          <TD><StatusBadge status={e.status} /></TD>
                          {fees && <>
                            <TD className="text-right tabular-nums">{formatMoney(s.amountPaid)}</TD>
                            <TD className="text-right tabular-nums">{formatMoney(s.outstanding)}</TD>
                            <TD><StatusBadge status={s.status} /></TD>
                          </>}
                        </TR>
                      );
                    })}
                  </TBody>
                </Table>
              )}
            </Section>
          )}

          {(tab === "schedule" || tab === "history") && (
            <Section flush>
              {sessions.length === 0 ? <EmptyState title={tab === "schedule" ? "No upcoming classes" : "No past classes"} description={tab === "schedule" ? "Add a recurring schedule to generate classes." : undefined} /> : (
                <ul className="divide-y">
                  {sessions.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 px-5 py-2.5">
                      <div className="w-28 shrink-0">
                        <div className={`text-sm font-medium ${s.status === "CANCELLED" || s.status === "RESCHEDULED" ? "text-muted-foreground line-through" : ""}`}>{fmtDate(s.startsAt, tz, "EEE, d MMM")}</div>
                        <div className="text-xs text-muted-foreground">{fmtTime(s.startsAt, tz)}–{fmtTime(s.endsAt, tz)}</div>
                      </div>
                      <div className="min-w-0 flex-1 text-xs text-muted-foreground">
                        {s.instructor?.user.name ?? "Unassigned"}
                        {s.rescheduledFrom && <> · <span className="text-purple-600">moved from {fmtDate(s.rescheduledFrom.startsAt, tz, "d MMM h:mm a")}</span></>}
                        {s.cancellationReason && <> · {s.cancellationReason}</>}
                        {tab === "history" && s.status === "COMPLETED" && <> · {s._count.attendance} marked</>}
                      </div>
                      <StatusBadge status={s.status} />
                      <SessionActions slug={slug} s={sessionLite(s, tz)} canManage={canManage(ctx, s)} inline={tab === "schedule"} />
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}

          {tab === "staff" && (
            <Section flush actions={null}>
              {manage && opts && <div className="border-b p-4"><AssignStaff slug={slug} batchId={id} options={opts.staff.filter((o) => !b.staff.some((s) => s.memberId === o.value))} /></div>}
              {b.staff.length === 0 ? <EmptyState title="No staff assigned" /> : (
                <ul className="divide-y">
                  {b.staff.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                      <Avatar name={s.member.user.name} color={s.member.calendarColor} />
                      <div className="min-w-0 flex-1"><div className="text-sm font-medium">{s.member.user.name}</div><div className="text-xs text-muted-foreground">{s.member.title ?? s.member.role.name}</div></div>
                      {s.isPrimary && <Badge tone="indigo">Primary instructor</Badge>}
                      {manage && <ActionButton action={removeStaffAction.bind(null, slug, id, s.memberId)} confirm={`Remove ${s.member.user.name} from ${b.name}?`} variant="ghost" destructive>Remove</ActionButton>}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}

          {tab === "demos" && (
            <Section flush>
              {b.demoBookings.length === 0 ? <EmptyState title="No demo bookings for this batch" /> : (
                <Table>
                  <THead><TR><TH>Name</TH><TH>Phone</TH><TH>Slot</TH><TH>Status</TH></TR></THead>
                  <TBody>{b.demoBookings.map((d) => <TR key={d.id}><TD className="font-medium">{d.studentName}</TD><TD className="text-xs">{d.phone}</TD><TD className="text-xs">{fmtDateTime(d.slotStart, tz)}</TD><TD><StatusBadge status={d.status} /></TD></TR>)}</TBody>
                </Table>
              )}
            </Section>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <Section title="Batch details">
            <KV cols={1} items={[
              ["Dates", `${fmtDay(b.startDate)} – ${b.endDate ? fmtDay(b.endDate) : "open-ended"}`],
              ["Capacity", <span key="c" className="flex flex-col gap-1.5"><span>{active.length} / {b.capacity} students</span><Meter value={active.length} max={b.capacity} /></span>],
              ["Batch fee", `${formatMoney(b.fee)}${b.feePlan ? ` · ${b.feePlan.name}` : ""}`],
              ["Delivery", humanize(b.deliveryMode)],
              ...(b.location ? [["Location", b.location] as [string, string]] : []),
              ...(b.meetingUrl ? [["Meeting link", <a key="m" href={b.meetingUrl} className="break-all text-primary hover:underline" target="_blank" rel="noreferrer">{b.meetingUrl}</a>] as [string, React.ReactNode]] : []),
              ["Demo classes", b.demoAvailable ? `On · ${b.demoSeatsPerSession} seat(s) per class` : "Off"],
              ["Primary instructor", primary?.member.user.name ?? "Unassigned"],
            ]} />
            {b.description && <p className="mt-4 text-sm text-muted-foreground">{b.description}</p>}
          </Section>
          <Section title="Recurring schedule" actions={manage && opts && <ScheduleDialog slug={slug} batchId={id} staff={opts.instructors} />}>
            {b.schedules.length === 0 ? <p className="text-sm text-muted-foreground">No recurring schedule yet.</p> : (
              <ul className="flex flex-col gap-3">
                {b.schedules.map((s) => (
                  <li key={s.id} className={`rounded-md border p-3 text-sm ${s.isActive ? "" : "opacity-60"}`}>
                    <div className="font-medium">{fmtDays(s.daysOfWeek)}</div>
                    <div className="text-muted-foreground">{fmtHHmm(s.startTime)} – {fmtHHmm(s.endTime)} · {s.instructor?.user.name ?? "Batch instructor"}</div>
                    <div className="mt-1 text-xs text-muted-foreground">From {fmtDay(s.effectiveFrom)}{s.effectiveUntil ? ` until ${fmtDay(s.effectiveUntil)}` : ""}{s.generatedUntil ? ` · generated to ${fmtDay(s.generatedUntil, "d MMM")}` : ""}{!s.isActive && " · stopped"}</div>
                    {manage && opts && s.isActive && (
                      <div className="mt-2 flex gap-2">
                        <ScheduleDialog slug={slug} batchId={id} scheduleId={s.id} staff={opts.instructors} initial={{ daysOfWeek: s.daysOfWeek, startTime: s.startTime, endTime: s.endTime, effectiveFrom: today, effectiveUntil: s.effectiveUntil ? dayStr(s.effectiveUntil) : "", instructorId: s.instructorId ?? "", location: s.location ?? "" }} />
                        <ActionButton action={deactivateScheduleAction.bind(null, slug, s.id)} confirm="Stop this recurring schedule? Future classes without attendance will be removed. Past classes are kept." variant="ghost" destructive>Stop</ActionButton>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}
