import { asPlatform } from "@/server/db";
import { calendarRange, type CalView } from "@/server/queries/calendar";
import type { SP } from "@/server/web/present";
import { PageHeader } from "@/components/app/page";
import { Calendar, type CalEvent } from "@/components/app/calendar";
import { FilterSelect } from "@/components/app/filters";
import { formatInTimeZone } from "date-fns-tz";

export const metadata = { title: "Platform calendar" };
const TZ = "Asia/Kolkata";
const loc = (d: Date) => formatInTimeZone(d, TZ, "yyyy-MM-dd'T'HH:mm");

export default async function AdminCalendar({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const view = (["day", "week", "month", "agenda"].includes(sp.view ?? "") ? sp.view : "agenda") as CalView;
  const today = formatInTimeZone(new Date(), TZ, "yyyy-MM-dd");
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;
  const { from, to } = calendarRange(view, anchor);
  const gte = new Date(`${from}T00:00:00+05:30`), lt = new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86_400_000);
  const [orgs, demos, cancelled, holidays] = await asPlatform((tx) => Promise.all([
    tx.organisation.findMany({ where: { deletedAt: null, status: "ACTIVE" }, select: { id: true, name: true } }),
    tx.demoBooking.findMany({ where: { slotStart: { gte, lt }, status: { not: "CANCELLED" }, ...(sp.org ? { organisationId: sp.org } : {}) }, include: { organisation: true, batch: true } }),
    tx.classSession.findMany({ where: { startsAt: { gte, lt }, status: { in: ["CANCELLED", "RESCHEDULED"] }, ...(sp.org ? { organisationId: sp.org } : {}) }, include: { batch: { include: { organisation: true } } } }),
    tx.calendarEvent.findMany({ where: { type: { in: ["HOLIDAY", "EVENT"] }, startsAt: { lt }, endsAt: { gt: gte }, ...(sp.org ? { organisationId: sp.org } : {}) }, include: { organisation: true } }),
  ]));
  const events: CalEvent[] = [
    ...demos.map((d) => ({ id: d.id, kind: "demo" as const, status: d.status, title: `Demo · ${d.batch.name}`, org: d.organisation.name, sub: d.organisation.name, start: loc(d.slotStart), end: loc(d.slotEnd), color: "#f59e0b", details: [["Organisation", d.organisation.name], ["Batch", d.batch.name], ["Reference", d.reference]] as [string, string][] })),
    ...cancelled.map((s) => ({ id: s.id, kind: (s.status === "CANCELLED" ? "cancelled" : "rescheduled") as "cancelled" | "rescheduled", status: s.status, title: s.batch.name, org: s.batch.organisation.name, sub: s.batch.organisation.name, start: loc(s.startsAt), end: loc(s.endsAt), color: "#6366f1", details: [["Organisation", s.batch.organisation.name], ["Reason", s.cancellationReason ?? s.rescheduleReason ?? "—"]] as [string, string][] })),
    ...holidays.map((h) => ({ id: h.id, kind: (h.type === "HOLIDAY" ? "holiday" : "event") as "holiday" | "event", title: `${h.title}`, org: h.organisation.name, sub: h.organisation.name, start: loc(h.startsAt), end: loc(new Date(h.endsAt.getTime() - (h.allDay ? 60_000 : 0))), allDay: h.allDay, color: h.type === "HOLIDAY" ? "#ef4444" : "#0ea5e9" })),
  ];
  return (
    <>
      <PageHeader title="Platform calendar" description="Demos, cancellations, reschedules and holidays across all organisations (IST). Regular classes live in each organisation's calendar." />
      <Calendar events={events} view={view} anchor={anchor} from={from} to={to} today={today} filters={<FilterSelect param="org" placeholder="All organisations" options={orgs.map((o) => ({ value: o.id, label: o.name }))} className="sm:w-52" />} />
    </>
  );
}
