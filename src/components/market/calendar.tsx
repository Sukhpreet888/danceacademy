"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarPlus, ChevronLeft, ChevronRight, Clock, ExternalLink, Pencil, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ActionButton, FormDialog, type Field, type Values } from "@/components/app/form";
import { cn } from "@/lib/utils";
import { readTimetable, timetableDefaults, timetableFields } from "./timetable";
import { StudentsButton } from "./students";
import { cancelSessionAction, scheduleSessionsAction, updateSessionAction } from "@/server/actions/market";
import type { CalendarSession } from "@/server/marketplace/sessions";

const EARLY = { TEACHER: 60, STUDENT: 15 } as const;
const LATE = 30;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const time = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const toLocalInput = (d: Date) => `${dayKey(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
/** datetime-local values carry no time zone: convert in the browser so the server stores the right instant. */
const withIso = (v: Values) => ({ ...v, startsAt: v.startsAt ? new Date(String(v.startsAt)).toISOString() : "" });

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  return now;
}

function sessionFields(posts?: { id: string; title: string }[]): Field[] {
  return [
    ...(posts
      ? [{ name: "postId", label: "Class", type: "select" as const, required: true, span: 2 as const, options: posts.map((p) => ({ value: p.id, label: p.title })) }, ...timetableFields()]
      : [{ name: "startsAt", label: "Starts", type: "datetime" as const, required: true }, { name: "durationMin", label: "Length (minutes)", type: "number" as const, required: true, min: 15, max: 480, step: 15 }]),
    { name: "meetingUrl", label: "Your own meeting link (optional)", type: "url", span: 2, placeholder: "https://zoom.us/j/… or https://meet.google.com/…", help: "Leave empty to use the built-in Nexora Tutors video room — nothing to install, works in the browser." },
    { name: "notes", label: "Note for students (optional)", type: "textarea", span: 2, placeholder: "Topic, what to keep ready…" },
  ];
}

export function ScheduleButton({ posts }: { posts: { id: string; title: string }[] }) {
  if (!posts.length) return <Button asChild><Link href="/t/posts?new=1"><CalendarPlus className="size-4" /> Create a class first</Link></Button>;
  return (
    <FormDialog
      wide title="Schedule live classes" description="Pick the start date, time and the weekdays the class runs. Students in the class see every session in their calendar and get a notification."
      trigger={<Button><CalendarPlus className="size-4" /> Schedule class</Button>}
      fields={sessionFields(posts)}
      initial={{ postId: posts[0]!.id, ...timetableDefaults() }}
      action={async (v) => {
        const tt = readTimetable(v);
        if (!tt) return { ok: false, error: "Choose the first class date." };
        if ("error" in tt) return { ok: false, error: tt.error };
        return scheduleSessionsAction({ postId: v.postId, starts: tt.starts, durationMin: v.durationMin, meetingUrl: v.meetingUrl, notes: v.notes });
      }}
      submitLabel="Schedule"
    />
  );
}

function SessionCard({ s, viewer, now }: { s: CalendarSession; viewer: "TEACHER" | "STUDENT"; now: number }) {
  const start = new Date(s.startsAt);
  const end = new Date(start.getTime() + s.durationMin * 60_000);
  const opens = start.getTime() - (s.earlyMin ?? EARLY[viewer]) * 60_000;
  const closes = end.getTime() + LATE * 60_000;
  const cancelled = s.status === "CANCELLED";
  const live = !cancelled && now >= start.getTime() && now <= end.getTime();
  const canJoin = !cancelled && now >= opens && now <= closes;
  const over = now > closes;
  return (
    <div className={cn("rounded-lg border p-3", cancelled && "opacity-60", live && "border-emerald-400 bg-emerald-50/50 dark:bg-emerald-500/5")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className={cn("truncate font-medium", cancelled && "line-through")}>{s.classTitle}</div>
          <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Clock className="size-3" /> {start.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })} · {time(start)}–{time(end)}
          </div>
          {viewer === "STUDENT" && <div className="text-xs text-muted-foreground">with {s.teacherName}</div>}
        </div>
        {cancelled ? <Badge tone="red">Cancelled</Badge> : live ? <Badge tone="green" dot>Live now</Badge> : over ? <Badge>Ended</Badge> : null}
      </div>
      {s.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{s.notes}</p>}
      {!cancelled && !over && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canJoin ? (
            <Button asChild size="sm"><a href={s.joinHref} target="_blank" rel="noopener"><Video className="size-4" /> {viewer === "TEACHER" ? "Start class" : "Join class"}{s.external && <ExternalLink className="size-3" />}</a></Button>
          ) : (
            <span className="basis-full text-xs text-muted-foreground">Join opens at {time(new Date(opens))}{new Date(opens).toDateString() !== new Date(now).toDateString() ? `, ${new Date(opens).toLocaleDateString([], { day: "numeric", month: "short" })}` : ""}</span>
          )}
          {viewer === "TEACHER" && s.kind !== "session" && <Button asChild variant="ghost" size="sm"><Link href="/t">Manage on dashboard</Link></Button>}
          {viewer === "TEACHER" && s.kind === "session" && (
            <>
              <FormDialog
                wide title="Edit session" description="If you change the time, students are notified."
                trigger={<Button variant="ghost" size="sm"><Pencil className="size-3.5" /> Edit</Button>}
                fields={sessionFields()}
                initial={{ startsAt: toLocalInput(start), durationMin: s.durationMin, meetingUrl: s.meetingUrl ?? "", notes: s.notes ?? "" }}
                action={(v) => updateSessionAction(s.id, withIso(v))}
              />
              <StudentsButton postId={s.postId} />
              <ActionButton size="sm" variant="ghost" action={() => cancelSessionAction(s.id)} confirm="Cancel this session? Students who joined the class will be notified.">Cancel</ActionButton>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function ClassCalendar({ month, sessions, upcoming, viewer, basePath }: {
  /** "YYYY-MM" shown in the grid. */
  month: string;
  sessions: CalendarSession[];
  upcoming: CalendarSession[];
  viewer: "TEACHER" | "STUDENT";
  basePath: string;
}) {
  const now = useNow();
  // Times are shown in the viewer's own time zone, so render only in the browser (the server's zone may differ).
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(y, m - 1, 1);
  const gridStart = new Date(first); gridStart.setDate(1 - ((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(gridStart); d.setDate(gridStart.getDate() + i); return d; });
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarSession[]>();
    for (const s of sessions) { const k = dayKey(new Date(s.startsAt)); map.set(k, [...(map.get(k) ?? []), s]); }
    return map;
  }, [sessions]);
  const todayKey = dayKey(new Date(now));
  const [selected, setSelected] = useState(() => todayKey.startsWith(month) ? todayKey : dayKey(first));
  const prev = new Date(y, m - 2, 1), next = new Date(y, m, 1);
  const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const selectedSessions = byDay.get(selected) ?? [];
  const weeks = days[35]!.getMonth() !== m - 1 ? 5 : 6;
  if (!ready) return <div className="h-[560px] animate-pulse rounded-xl border bg-muted/30" />;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="self-start overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="font-semibold">{first.toLocaleDateString([], { month: "long", year: "numeric" })}</div>
          <div className="flex items-center gap-1">
            <Button asChild variant="ghost" size="icon" aria-label="Previous month"><Link href={`${basePath}?m=${ym(prev)}`}><ChevronLeft className="size-4" /></Link></Button>
            <Button asChild variant="outline" size="sm"><Link href={basePath}>Today</Link></Button>
            <Button asChild variant="ghost" size="icon" aria-label="Next month"><Link href={`${basePath}?m=${ym(next)}`}><ChevronRight className="size-4" /></Link></Button>
          </div>
        </div>
        <div className="grid grid-cols-7 border-b bg-muted/30 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {WEEKDAYS.map((d) => <div key={d} className="py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {days.slice(0, weeks * 7).map((d) => {
            const k = dayKey(d);
            const list = byDay.get(k) ?? [];
            const inMonth = d.getMonth() === m - 1;
            return (
              <button key={k} type="button" onClick={() => setSelected(k)}
                className={cn("flex min-h-[84px] flex-col gap-1 border-b border-r p-1.5 text-left transition-colors hover:bg-muted/40 sm:min-h-[100px]", !inMonth && "bg-muted/20 text-muted-foreground", selected === k && "bg-primary/5 ring-2 ring-inset ring-primary/40")}>
                <span className={cn("flex size-6 items-center justify-center rounded-full text-xs", k === todayKey && "bg-primary font-semibold text-primary-foreground")}>{d.getDate()}</span>
                {list.slice(0, 3).map((s) => (
                  <span key={s.id} className={cn("truncate rounded px-1 py-0.5 text-[11px] leading-tight", s.status === "CANCELLED" ? "bg-muted text-muted-foreground line-through" : "bg-primary/10 text-primary")}>
                    <span className="hidden sm:inline">{time(new Date(s.startsAt))} </span>{s.classTitle}
                  </span>
                ))}
                {list.length > 3 && <span className="text-[11px] text-muted-foreground">+{list.length - 3} more</span>}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <div>
          <div className="mb-2 text-sm font-semibold">{new Date(`${selected}T00:00`).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</div>
          {selectedSessions.length ? <div className="flex flex-col gap-2">{selectedSessions.map((s) => <SessionCard key={s.id} s={s} viewer={viewer} now={now} />)}</div>
            : <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">No classes this day.</p>}
        </div>
        <div>
          <div className="mb-2 text-sm font-semibold">Coming up</div>
          {upcoming.length ? <div className="flex flex-col gap-2">{upcoming.map((s) => <SessionCard key={s.id} s={s} viewer={viewer} now={now} />)}</div>
            : <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
                {viewer === "TEACHER" ? "Nothing scheduled. Schedule a live class and students who joined will see it here." : "No live classes scheduled yet. When your teachers schedule one, it appears here."}
              </p>}
        </div>
      </div>
    </div>
  );
}
