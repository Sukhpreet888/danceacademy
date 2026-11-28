import type { Prisma } from "@prisma/client";
import type { OrgCtx } from "../context";
import { addDaysStr, dowOf, localDateStr, localRangeToUtc, localTimeStr, todayStr } from "../tz";
import { canManage, sessionLite } from "../web/present";
import type { CalEvent } from "@/components/app/calendar";

export type CalView = "day" | "week" | "month" | "agenda";

export function calendarRange(view: CalView, anchor: string) {
  if (view === "day") return { from: anchor, to: anchor };
  if (view === "agenda") return { from: anchor, to: addDaysStr(anchor, 13) };
  const monday = (d: string) => addDaysStr(d, -((dowOf(d) + 6) % 7));
  if (view === "week") { const f = monday(anchor); return { from: f, to: addDaysStr(f, 6) }; }
  const first = anchor.slice(0, 8) + "01";
  const f = monday(first);
  const nextMonth = new Date(`${first}T00:00:00Z`); nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const last = addDaysStr(nextMonth.toISOString().slice(0, 10), -1);
  const t = addDaysStr(monday(last), 6);
  return { from: f, to: t };
}

const local = (d: Date, tz: string) => `${localDateStr(d, tz)}T${localTimeStr(d, tz)}`;

export async function orgCalendar(ctx: OrgCtx, view: CalView, anchor: string, f: { batchId?: string; staffId?: string; types?: string[] }) {
  const tz = ctx.org.timezone;
  const { from, to } = calendarRange(view, anchor);
  const range = localRangeToUtc(from, to, tz);
  const staffOnly = ctx.assignedBatchIds !== null;
  const memberId = ctx.member?.id;
  const sessionWhere: Prisma.ClassSessionWhereInput = {
    startsAt: range,
    ...(f.batchId ? { batchId: f.batchId } : {}),
    ...(f.staffId ? { instructorId: f.staffId } : {}),
    ...(staffOnly ? { OR: [{ batchId: { in: ctx.assignedBatchIds! } }, ...(memberId ? [{ instructorId: memberId }] : [])] } : {}),
  };
  const [sessions, demos, events] = await ctx.db((tx) => Promise.all([
    tx.classSession.findMany({ where: sessionWhere, include: { batch: { include: { service: true } }, instructor: { include: { user: true } }, _count: { select: { demoBookings: { where: { status: { in: ["PENDING", "CONFIRMED", "RESCHEDULED"] } } }, attendance: true } } }, orderBy: { startsAt: "asc" } }),
    tx.demoBooking.findMany({
      where: {
        slotStart: range, status: { not: "CANCELLED" },
        ...(f.batchId ? { batchId: f.batchId } : {}),
        ...(f.staffId ? { assignedStaffId: f.staffId } : {}),
        ...(staffOnly ? { OR: [{ batchId: { in: ctx.assignedBatchIds! } }, { assignedStaffId: memberId ?? "-" }] } : {}),
      },
      include: { batch: true, assignedStaff: { include: { user: true } } },
    }),
    tx.calendarEvent.findMany({ where: { startsAt: { lt: range.lt }, endsAt: { gt: range.gte }, ...(f.staffId ? { OR: [{ memberId: f.staffId }, { memberId: null }] } : {}) }, include: { member: { include: { user: true } } } }),
  ]));
  const out: CalEvent[] = [];
  for (const s of sessions) {
    const kind = s.status === "CANCELLED" ? "cancelled" : s.status === "RESCHEDULED" ? "rescheduled" : "class";
    out.push({
      id: s.id, kind, status: s.status, title: s.batch.name, start: local(s.startsAt, tz), end: local(s.endsAt, tz),
      sub: `${s.instructor?.user.name ?? "Unassigned"}${s.location ? ` · ${s.location}` : s.meetingUrl ? " · Online" : ""}`,
      color: s.instructor?.calendarColor ?? "#6366f1",
      details: [
        ["Service", s.batch.service.name], ["Instructor", s.instructor?.user.name ?? "Unassigned"],
        ["Where", s.location ?? s.meetingUrl ?? "—"], ["Demo visitors", String(s._count.demoBookings)],
        ...(s.cancellationReason ? [["Cancellation reason", s.cancellationReason] as [string, string]] : []),
        ...(s.rescheduleReason ? [["Reschedule reason", s.rescheduleReason] as [string, string]] : []),
      ],
      session: sessionLite(s, tz), canManage: canManage(ctx, s),
      href: `/o/${ctx.org.slug}/attendance/${s.id}`,
    });
  }
  for (const d of demos) {
    out.push({
      id: d.id, kind: "demo", status: d.status, title: `Demo: ${d.studentName}`, start: local(d.slotStart, tz), end: local(d.slotEnd, tz),
      sub: `${d.batch.name}${d.assignedStaff ? ` · ${d.assignedStaff.user.name}` : ""}`, color: "#f59e0b",
      details: [["Batch", d.batch.name], ["Phone", d.phone], ["Status", d.status], ["Reference", d.reference], ["Staff", d.assignedStaff?.user.name ?? "—"]],
      href: `/o/${ctx.org.slug}/demos?q=${d.reference}&when=all`,
    });
  }
  for (const e of events) {
    if (staffOnly && e.type === "STAFF_UNAVAILABLE" && e.memberId !== memberId) continue;
    out.push({
      id: e.id, kind: e.type === "HOLIDAY" ? "holiday" : e.type === "EVENT" ? "event" : "unavailable", title: e.type === "STAFF_UNAVAILABLE" ? `${e.member?.user.name ?? "Staff"} unavailable` : e.title,
      sub: e.type === "STAFF_UNAVAILABLE" ? e.title : e.description ?? undefined, start: local(e.startsAt, tz), end: local(new Date(e.endsAt.getTime() - (e.allDay ? 60_000 : 0)), tz), allDay: e.allDay,
      color: e.type === "HOLIDAY" ? "#ef4444" : e.type === "EVENT" ? "#0ea5e9" : "#94a3b8",
      details: [["Type", e.type.replace("_", " ").toLowerCase()], ...(e.description ? [["Notes", e.description] as [string, string]] : [])],
      deletable: !ctx.readOnly && (ctx.perms.has("calendar.manage") || (e.memberId !== null && e.memberId === memberId)),
    });
  }
  return { events: out, from, to, today: todayStr(tz) };
}
