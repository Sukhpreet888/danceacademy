"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { useAction } from "@/components/app/use-action";
import { markAttendanceAction } from "@/server/actions/org";
import { cn } from "@/lib/utils";

type St = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";
const OPTS: { v: St; label: string; cls: string }[] = [
  { v: "PRESENT", label: "Present", cls: "bg-emerald-600 text-white border-emerald-600" },
  { v: "LATE", label: "Late", cls: "bg-amber-500 text-white border-amber-500" },
  { v: "ABSENT", label: "Absent", cls: "bg-red-600 text-white border-red-600" },
  { v: "EXCUSED", label: "Excused", cls: "bg-slate-500 text-white border-slate-500" },
];

export function AttendanceSheet({ slug, sessionId, students, editable }: { slug: string; sessionId: string; students: { id: string; name: string; photo: string | null; status: St | null }[]; editable: boolean }) {
  const [state, setState] = useState<Record<string, St>>(Object.fromEntries(students.map((s) => [s.id, s.status ?? "PRESENT"])));
  const { exec, pending } = useAction(markAttendanceAction);
  const counts = OPTS.map((o) => ({ ...o, n: Object.values(state).filter((x) => x === o.v).length }));
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
        <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">{counts.map((c) => <span key={c.v}>{c.label}: <b className="text-foreground">{c.n}</b></span>)}</div>
        {editable && <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setState(Object.fromEntries(students.map((s) => [s.id, "PRESENT"])))}>All present</Button>
          <Button size="sm" loading={pending} onClick={() => exec(slug, sessionId, { records: Object.entries(state).map(([studentId, status]) => ({ studentId, status })), markCompleted: true })}>Save attendance</Button>
        </div>}
      </div>
      <ul className="divide-y">
        {students.map((s) => (
          <li key={s.id} className="flex flex-col gap-2 px-5 py-2.5 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-2.5"><Avatar name={s.name} src={s.photo} className="size-7 text-[10px]" /><span className="text-sm font-medium">{s.name}</span></div>
            <div className="flex gap-1">
              {OPTS.map((o) => (
                <button key={o.v} disabled={!editable} onClick={() => setState({ ...state, [s.id]: o.v })} className={cn("h-7 rounded-md border px-2.5 text-xs font-medium transition disabled:cursor-default", state[s.id] === o.v ? o.cls : "text-muted-foreground hover:bg-accent")}>{o.label}</button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
