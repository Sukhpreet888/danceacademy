"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, CalendarX2, CalendarClock, ExternalLink, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { cn, DAY_NAMES, humanize, statusTone } from "@/lib/utils";
import { CancelDialog, RescheduleDialog, type SessionLite } from "@/components/org/session-actions";
import { ActionButton } from "./form";
import { deleteEventAction } from "@/server/actions/org";

export type CalKind = "class" | "cancelled" | "rescheduled" | "demo" | "holiday" | "event" | "unavailable";
export interface CalEvent {
  id: string;
  kind: CalKind;
  status?: string;
  title: string;
  sub?: string;
  /** local wall-clock 'yyyy-MM-ddTHH:mm' in the organisation timezone */
  start: string;
  end: string;
  allDay?: boolean;
  color: string;
  details?: [string, string][];
  session?: SessionLite;
  canManage?: boolean;
  href?: string;
  deletable?: boolean;
  org?: string;
}

const KIND_STYLE: Record<CalKind, { label: string; cls: string }> = {
  class: { label: "Class", cls: "" },
  cancelled: { label: "Cancelled", cls: "line-through opacity-70 bg-[repeating-linear-gradient(135deg,transparent,transparent_4px,rgba(239,68,68,0.10)_4px,rgba(239,68,68,0.10)_8px)]" },
  rescheduled: { label: "Rescheduled (original)", cls: "line-through opacity-60 border-dashed" },
  demo: { label: "Demo class", cls: "" },
  holiday: { label: "Holiday", cls: "" },
  event: { label: "Organisation event", cls: "" },
  unavailable: { label: "Staff unavailable", cls: "opacity-80" },
};

const pad = (n: number) => String(n).padStart(2, "0");
function addDays(d: string, n: number) { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function addMonths(d: string, n: number) { const x = new Date(`${d.slice(0, 8)}01T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); }
const mins = (s: string) => Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16));
function fmt12(s: string) { const h = Number(s.slice(11, 13)), m = s.slice(14, 16); return `${h % 12 || 12}${m === "00" ? "" : ":" + m}${h < 12 ? "am" : "pm"}`; }
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const fmtDayLabel = (d: string) => { const x = new Date(`${d}T00:00:00Z`); return `${DAY_NAMES[x.getUTCDay()]} ${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]!.slice(0, 3)}`; };

function eventDays(e: CalEvent) {
  const out: string[] = [];
  for (let d = e.start.slice(0, 10); d <= e.end.slice(0, 10); d = addDays(d, 1)) out.push(d);
  return out;
}

export function Calendar({ events, view, anchor, from, to, today, slug, filters, legend = true }: { events: CalEvent[]; view: "day" | "week" | "month" | "agenda"; anchor: string; from: string; to: string; today: string; slug?: string; filters?: React.ReactNode; legend?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [selected, setSelected] = useState<CalEvent | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [resOpen, setResOpen] = useState(false);
  const go = (p: Record<string, string>) => { const n = new URLSearchParams(params.toString()); Object.entries(p).forEach(([k, v]) => n.set(k, v)); router.push(`${pathname}?${n}`, { scroll: false }); };
  const step = (dir: number) => go({ date: view === "month" ? addMonths(anchor, dir) : addDays(anchor, dir * (view === "day" ? 1 : view === "week" ? 7 : 14)) });
  const title = view === "month" ? `${MONTHS[Number(anchor.slice(5, 7)) - 1]} ${anchor.slice(0, 4)}` : view === "day" ? fmtDayLabel(anchor) : `${fmtDayLabel(from)} – ${fmtDayLabel(to)}`;

  const byDay = useMemo(() => {
    const m = new Map<string, CalEvent[]>();
    for (const e of events) for (const d of eventDays(e)) m.set(d, [...(m.get(d) ?? []), e]);
    for (const list of m.values()) list.sort((a, b) => Number(!a.allDay) - Number(!b.allDay) || a.start.localeCompare(b.start));
    return m;
  }, [events]);
  const days = useMemo(() => { const out: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; }, [from, to]);

  return (
    <div className="rounded-lg border bg-card shadow-card">
      <div className="flex flex-col gap-3 border-b p-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" className="size-8" onClick={() => step(-1)} aria-label="Previous"><ChevronLeft /></Button>
          <Button variant="outline" size="icon" className="size-8" onClick={() => step(1)} aria-label="Next"><ChevronRight /></Button>
          <Button variant="outline" size="sm" onClick={() => go({ date: today })}>Today</Button>
          <h2 className="ml-2 text-[15px] font-semibold">{title}</h2>
        </div>
        <div className="flex flex-1 flex-wrap items-center gap-2 sm:justify-end">
          {filters}
          <div className="inline-flex rounded-md border p-0.5">
            {(["day", "week", "month", "agenda"] as const).map((v) => (
              <button key={v} onClick={() => go({ view: v })} className={cn("rounded px-2.5 py-1 text-xs font-medium capitalize", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{v}</button>
            ))}
          </div>
        </div>
      </div>

      {view === "month" && (
        <div className="grid grid-cols-7 text-xs">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="border-b px-2 py-1.5 font-medium text-muted-foreground">{d}</div>)}
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            const inMonth = d.slice(5, 7) === anchor.slice(5, 7);
            return (
              <div key={d} className={cn("min-h-[110px] border-b border-r p-1 [&:nth-child(7n)]:border-r-0", !inMonth && "bg-muted/30")}>
                <button onClick={() => go({ view: "day", date: d })} className={cn("mb-1 flex size-6 items-center justify-center rounded-full text-[11px] font-medium hover:bg-accent", d === today && "bg-primary text-primary-foreground hover:bg-primary", !inMonth && "text-muted-foreground")}>{Number(d.slice(8))}</button>
                <div className="flex flex-col gap-0.5">
                  {list.slice(0, 4).map((e) => <Chip key={e.id + d} e={e} onClick={() => setSelected(e)} compact />)}
                  {list.length > 4 && <button onClick={() => go({ view: "day", date: d })} className="px-1 text-left text-[11px] text-muted-foreground hover:text-foreground">+{list.length - 4} more</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(view === "week" || view === "day") && <TimeGrid days={days} byDay={byDay} today={today} onSelect={setSelected} />}

      {view === "agenda" && (
        <div className="divide-y">
          {days.filter((d) => byDay.get(d)?.length).length === 0 && <div className="p-10 text-center text-sm text-muted-foreground">Nothing scheduled in this period.</div>}
          {days.filter((d) => byDay.get(d)?.length).map((d) => (
            <div key={d} className="flex flex-col gap-2 p-3 sm:flex-row sm:gap-6">
              <div className={cn("w-28 shrink-0 text-sm font-semibold", d === today && "text-primary")}>{fmtDayLabel(d)}</div>
              <div className="flex flex-1 flex-col gap-1.5">
                {byDay.get(d)!.map((e) => (
                  <button key={e.id} onClick={() => setSelected(e)} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-muted/50">
                    <span className="w-24 shrink-0 text-xs tabular-nums text-muted-foreground">{e.allDay ? "All day" : `${fmt12(e.start)} – ${fmt12(e.end)}`}</span>
                    <span className="h-4 w-1 shrink-0 rounded-full" style={{ background: e.kind === "cancelled" ? "#ef4444" : e.color }} />
                    <span className={cn("min-w-0 flex-1 truncate text-sm", (e.kind === "cancelled" || e.kind === "rescheduled") && "text-muted-foreground line-through")}>{e.title}{e.org && <span className="text-muted-foreground"> · {e.org}</span>}<span className="text-xs text-muted-foreground"> · {e.sub}</span></span>
                    {e.kind !== "class" && <Badge tone={e.kind === "cancelled" ? "red" : e.kind === "demo" ? "amber" : e.kind === "rescheduled" ? "purple" : e.kind === "holiday" ? "red" : "blue"}>{KIND_STYLE[e.kind].label}</Badge>}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {legend && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t px-3 py-2 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-indigo-500" /> Class (instructor colour)</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-red-500/60" /> Cancelled</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm border border-dashed border-purple-500" /> Rescheduled (original slot)</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-amber-500" /> Demo</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-red-500" /> Holiday</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-sky-500" /> Event</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-slate-400" /> Staff unavailable</span>
        </div>
      )}

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        {selected && (
          <DialogContent side="right">
            <DialogHeader>
              <div className="flex flex-wrap gap-1.5"><Badge tone={selected.kind === "class" ? "indigo" : selected.kind === "demo" ? "amber" : selected.kind === "cancelled" || selected.kind === "holiday" ? "red" : selected.kind === "rescheduled" ? "purple" : "blue"}>{KIND_STYLE[selected.kind].label}</Badge>{selected.status && <Badge tone={statusTone(selected.status)} dot>{humanize(selected.status)}</Badge>}</div>
              <DialogTitle className="pt-2">{selected.title}</DialogTitle>
              <DialogDescription>{fmtDayLabel(selected.start.slice(0, 10))}{selected.allDay ? " · all day" : ` · ${fmt12(selected.start)} – ${fmt12(selected.end)}`}{selected.org ? ` · ${selected.org}` : ""}</DialogDescription>
            </DialogHeader>
            {selected.details && (
              <dl className="grid gap-3 text-sm">
                {selected.details.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}
              </dl>
            )}
            <div className="mt-2 flex flex-col gap-2">
              {selected.href && <Button asChild variant="outline"><Link href={selected.href}><ExternalLink /> {selected.session ? "View class & attendance" : "Open"}</Link></Button>}
              {selected.session && selected.canManage && slug && selected.session.status === "SCHEDULED" && !selected.session.ended && (
                <>
                  <Button variant="destructive" onClick={() => setCancelOpen(true)}><CalendarX2 /> Cancel this class</Button>
                  <Button variant="outline" onClick={() => setResOpen(true)}><CalendarClock /> Reschedule this class</Button>
                  <p className="text-xs text-muted-foreground">Cancelling affects only this class — the batch&apos;s recurring schedule is unchanged.</p>
                </>
              )}
              {selected.session && selected.canManage && slug && selected.session.status === "CANCELLED" && <Button variant="outline" onClick={() => setResOpen(true)}><CalendarClock /> Schedule replacement</Button>}
              {selected.deletable && slug && <ActionButton action={deleteEventAction.bind(null, slug, selected.id)} confirm="Remove this from the calendar?" variant="ghost" destructive onDone={() => setSelected(null)}><Trash2 className="size-4" /> Remove</ActionButton>}
            </div>
          </DialogContent>
        )}
      </Dialog>
      {selected?.session && slug && (
        <>
          <CancelDialog slug={slug} s={selected.session} open={cancelOpen} onOpenChange={(o) => { setCancelOpen(o); if (!o) setSelected(null); }} />
          <RescheduleDialog slug={slug} s={selected.session} open={resOpen} onOpenChange={(o) => { setResOpen(o); if (!o) setSelected(null); }} />
        </>
      )}
    </div>
  );
}

function Chip({ e, onClick, compact }: { e: CalEvent; onClick: () => void; compact?: boolean }) {
  const bg = e.kind === "cancelled" ? "#ef4444" : e.color;
  return (
    <button onClick={onClick} className={cn("flex w-full items-center gap-1 truncate rounded px-1 py-0.5 text-left text-[11px] hover:brightness-95", KIND_STYLE[e.kind].cls, (e.allDay || e.kind === "holiday") && "text-white")} style={e.allDay || e.kind === "holiday" ? { background: bg } : { background: bg + "1f", color: "inherit" }}>
      {!e.allDay && <span className="size-1.5 shrink-0 rounded-full" style={{ background: bg }} />}
      {!e.allDay && !compact && <span className="tabular-nums text-muted-foreground">{fmt12(e.start)}</span>}
      {!e.allDay && compact && <span className="shrink-0 tabular-nums opacity-70">{fmt12(e.start)}</span>}
      <span className="truncate font-medium">{e.title}</span>
    </button>
  );
}

const HOUR_PX = 48;
function TimeGrid({ days, byDay, today, onSelect }: { days: string[]; byDay: Map<string, CalEvent[]>; today: string; onSelect: (e: CalEvent) => void }) {
  const timed = days.flatMap((d) => (byDay.get(d) ?? []).filter((e) => !e.allDay));
  const startH = Math.min(7, ...timed.map((e) => Math.floor(mins(e.start) / 60)));
  const endH = Math.max(21, ...timed.map((e) => Math.ceil(mins(e.end) / 60)));
  const hours = Array.from({ length: endH - startH }, (_, i) => startH + i);
  const allDay = days.map((d) => (byDay.get(d) ?? []).filter((e) => e.allDay));
  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: days.length > 1 ? 760 : undefined }}>
        <div className="grid border-b" style={{ gridTemplateColumns: `56px repeat(${days.length}, 1fr)` }}>
          <div />
          {days.map((d, i) => (
            <div key={d} className="border-l px-2 py-1.5">
              <div className={cn("text-xs font-medium", d === today ? "text-primary" : "text-muted-foreground")}>{fmtDayLabel(d)}</div>
              <div className="mt-1 flex flex-col gap-0.5">{allDay[i]!.map((e) => <Chip key={e.id} e={e} onClick={() => onSelect(e)} compact />)}</div>
            </div>
          ))}
        </div>
        <div className="relative grid" style={{ gridTemplateColumns: `56px repeat(${days.length}, 1fr)` }}>
          <div>{hours.map((h) => <div key={h} style={{ height: HOUR_PX }} className="relative"><span className="absolute -top-1.5 right-2 bg-card px-0.5 text-[10px] leading-none text-muted-foreground">{h % 12 || 12}{h < 12 ? "am" : "pm"}</span></div>)}</div>
          {days.map((d) => {
            const list = (byDay.get(d) ?? []).filter((e) => !e.allDay && e.start.slice(0, 10) === d);
            // greedy column layout for overlapping events
            const cols: CalEvent[][] = [];
            const pos = new Map<string, number>();
            for (const e of list) {
              let c = cols.findIndex((col) => col.every((x) => x.end <= e.start || x.start >= e.end));
              if (c === -1) { cols.push([]); c = cols.length - 1; }
              cols[c]!.push(e); pos.set(e.id, c);
            }
            const n = Math.max(1, cols.length);
            return (
              <div key={d} className={cn("relative border-l", d === today && "bg-primary/[0.03]")} style={{ height: hours.length * HOUR_PX }}>
                {hours.map((h) => <div key={h} className="border-b border-dashed border-border/70" style={{ height: HOUR_PX }} />)}
                {list.map((e) => {
                  const top = ((mins(e.start) - startH * 60) / 60) * HOUR_PX;
                  const h = Math.max(20, ((mins(e.end) - mins(e.start)) / 60) * HOUR_PX - 2);
                  const c = pos.get(e.id)!;
                  const bg = e.kind === "cancelled" ? "#ef4444" : e.color;
                  return (
                    <button key={e.id} onClick={() => onSelect(e)} title={`${e.title} — ${e.sub ?? ""}`}
                      className={cn("absolute overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-left text-[11px] leading-tight shadow-sm transition hover:z-10 hover:shadow-md", KIND_STYLE[e.kind].cls)}
                      style={{ top, height: h, left: `calc(${(c / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)`, background: bg + "22", borderColor: bg }}>
                      <div className="truncate font-semibold">{e.title}</div>
                      <div className="truncate text-muted-foreground">{fmt12(e.start)}–{fmt12(e.end)}</div>
                      {h > 44 && e.sub && <div className="truncate text-muted-foreground">{e.sub}</div>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
export { pad };
