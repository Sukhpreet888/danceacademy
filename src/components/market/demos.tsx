"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/app/form";
import { useAction } from "@/components/app/use-action";
import { bookDemoAction, cancelDemoAction, cancelTutorClassAction, chooseTeacherAction, setStudentPreferenceAction } from "@/server/actions/market";
import { BOARDS, GRADES, SLOT_HOURS, WEEKDAYS, WEEKDAY_LONG, gradeLabel, slotLabel } from "@/lib/tutoring";
import { cn } from "@/lib/utils";

function Chip({ on, onClick, children, disabled }: { on: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} aria-pressed={on}
      className={cn("rounded-lg border px-3 py-2 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent")}>
      {children}
    </button>
  );
}

function StepTitle({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2 text-sm font-medium">
      <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{n}</span>
      {children}
    </div>
  );
}

type Pref = { subject: string; board: string; grade: number | null; weekday: number; startHour: number };

/** Subject → class → board → day and time. Each subject has its own 3 demos. */
export function PreferencePicker({ subjects, initial, onDone }: { subjects: string[]; initial: Pref | null; onDone?: () => void }) {
  const [v, setV] = useState<Partial<Pref>>(initial ? { ...initial, grade: initial.grade ?? undefined } : {});
  const editing = !!initial;
  const { exec, pending, error } = useAction(setStudentPreferenceAction, { onSuccess: () => onDone?.() });
  const ready = v.subject && v.grade && v.board && v.weekday !== undefined && v.startHour !== undefined;
  const switching = editing && v.subject !== initial.subject;
  return (
    <div className="flex flex-col gap-5">
      <div>
        <StepTitle n={1}>Subject</StepTitle>
        <div className="flex flex-wrap gap-2">{subjects.map((s) => <Chip key={s} on={v.subject === s} onClick={() => setV({ ...v, subject: s })}>{s}</Chip>)}</div>
        <p className="mt-2 text-xs text-muted-foreground">
          {switching
            ? `You'll switch from ${initial.subject} to ${v.subject}. ${v.subject} has its own 3 free demo classes; your ${initial.subject} demos stay counted if you switch back.`
            : "You learn one subject at a time, with 3 free demo classes for each subject. You can change the subject until you choose your teacher."}
        </p>
      </div>
      <div>
        <StepTitle n={2}>Your class</StepTitle>
        <div className="flex flex-wrap gap-2">{GRADES.map((g) => <Chip key={g} on={v.grade === g} onClick={() => setV({ ...v, grade: g })}>{gradeLabel(g)}</Chip>)}</div>
      </div>
      <div>
        <StepTitle n={3}>Board</StepTitle>
        <div className="flex flex-wrap gap-2">{BOARDS.map((b) => <Chip key={b} on={v.board === b} onClick={() => setV({ ...v, board: b })}>{b}</Chip>)}</div>
      </div>
      <div>
        <StepTitle n={4}>Day and time (IST)</StepTitle>
        <div className="flex flex-wrap gap-2">{WEEKDAYS.map((d) => <Chip key={d} on={v.weekday === d} onClick={() => setV({ ...v, weekday: d })}>{WEEKDAY_LONG[d]}</Chip>)}</div>
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {SLOT_HOURS.map((h) => <Chip key={h} on={v.startHour === h} onClick={() => setV({ ...v, startHour: h })}>{slotLabel(h)}</Chip>)}
        </div>
      </div>
      {error && <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</div>}
      <div className="flex gap-2">
        <Button disabled={!ready} loading={pending} onClick={() => exec(v as Record<string, unknown>)}>{editing ? "Save changes" : "Show me teachers"}</Button>
        {editing && onDone && <Button variant="ghost" onClick={onDone}>Cancel</Button>}
      </div>
    </div>
  );
}

/** "Change subject, class, board or time" toggle around the picker. */
export function ChangePreference({ subjects, initial, label }: { subjects: string[]; initial: Pref; label?: string }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button variant="outline" size="sm" onClick={() => setOpen(true)}>{label ?? "Change subject, class, board or time"}</Button>;
  return <div className="mt-4 w-full rounded-lg border p-4"><PreferencePicker subjects={subjects} initial={initial} onDone={() => setOpen(false)} /></div>;
}

export function BookDemoButton({ teacherId, teacher, when }: { teacherId: string; teacher: string; when: string }) {
  return <ActionButton variant="default" action={() => bookDemoAction(teacherId)} confirm={`Book a free demo class with ${teacher} on ${when} (IST)? It counts as one of your 3 demos once it has happened.`}>Book demo</ActionButton>;
}

export function CancelDemoButton({ id, who }: { id: string; who: "student" | "teacher" }) {
  return <ActionButton variant="ghost" action={() => cancelDemoAction(id)} confirm={who === "student" ? "Cancel this demo? It won't count as one of your 3, and you can book another teacher." : "Cancel this demo? The student will be told and can book another teacher."}>Cancel</ActionButton>;
}

export function ChooseTeacherButton({ teacherId, teacher, slot }: { teacherId: string; teacher: string; slot: string }) {
  return <ActionButton variant="default" action={() => chooseTeacherAction(teacherId)} confirm={`Choose ${teacher} as your teacher? Classes are every ${slot} (IST), ₹100 each, paid before the class. This choice is final.`}>Choose {teacher.split(" ")[0]}</ActionButton>;
}

export function CancelClassButton({ id }: { id: string }) {
  return <ActionButton variant="ghost" action={() => cancelTutorClassAction(id)} confirm="Cancel this class? The student is told and pays nothing for it.">Cancel</ActionButton>;
}
