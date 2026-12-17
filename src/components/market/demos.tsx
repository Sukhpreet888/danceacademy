"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/app/form";
import { useAction } from "@/components/app/use-action";
import { bookDemoAction, cancelDemoAction, cancelTutorClassAction, chooseTeacherAction, setStudentPreferenceAction } from "@/server/actions/market";
import { BOARDS, GRADES, SLOT_HOURS, STUDENT_JOIN_EARLY_MIN, WEEKDAYS, WEEKDAY_LONG, gradeLabel, slotLabel } from "@/lib/tutoring";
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

type Pref = { subject: string; board: string; grade: number | null; weekday: number; startHour: number };

const STEPS = ["subject", "grade", "board", "weekday", "startHour"] as const;
type StepKey = (typeof STEPS)[number];
const STEP_TITLE: Record<StepKey, string> = {
  subject: "Which subject do you want to learn?",
  grade: "Which class are you in?",
  board: "Which board is your school?",
  weekday: "Which day suits you every week?",
  startHour: "What time on that day? (IST)",
};

/**
 * One question per screen: subject → class → board → day → time → check and confirm.
 * Tapping a choice moves on; Back goes to the previous screen. Each subject has its own 3 demos.
 */
export function PreferencePicker({ subjects, initial, onDone }: { subjects: string[]; initial: Pref | null; onDone?: () => void }) {
  const [v, setV] = useState<Partial<Pref>>(initial ? { ...initial, grade: initial.grade ?? undefined } : {});
  const editing = !!initial;
  // New students start at the first question; a student who only lacks a class starts there.
  const [step, setStep] = useState<number>(initial && initial.grade === null ? 1 : 0);
  const top = useRef<HTMLDivElement>(null);
  const { exec, pending, error } = useAction(setStudentPreferenceAction, { onSuccess: () => onDone?.() });
  const ready = v.subject && v.grade && v.board && v.weekday !== undefined && v.startHour !== undefined;
  const switching = editing && !!v.subject && v.subject !== initial.subject;
  const review = step === STEPS.length;

  const go = (n: number) => {
    setStep(n);
    requestAnimationFrame(() => { const el = top.current; if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: "smooth", block: "start" }); });
  };
  const pick = <K extends StepKey>(key: K, value: Pref[K]) => { setV((cur) => ({ ...cur, [key]: value })); go(step + 1); };
  const has = (key: StepKey) => v[key] !== undefined && v[key] !== null && v[key] !== "";

  const options: Record<StepKey, React.ReactNode> = {
    subject: <div className="flex flex-wrap gap-2">{subjects.map((x) => <Chip key={x} on={v.subject === x} onClick={() => pick("subject", x)}>{x}</Chip>)}</div>,
    grade: <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">{GRADES.map((g) => <Chip key={g} on={v.grade === g} onClick={() => pick("grade", g)}>{gradeLabel(g)}</Chip>)}</div>,
    board: <div className="flex flex-wrap gap-2">{BOARDS.map((x) => <Chip key={x} on={v.board === x} onClick={() => pick("board", x)}>{x}</Chip>)}</div>,
    weekday: <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{WEEKDAYS.map((d) => <Chip key={d} on={v.weekday === d} onClick={() => pick("weekday", d)}>{WEEKDAY_LONG[d]}</Chip>)}</div>,
    startHour: <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">{SLOT_HOURS.map((h) => <Chip key={h} on={v.startHour === h} onClick={() => pick("startHour", h)}>{slotLabel(h)}</Chip>)}</div>,
  };
  const summary: { key: StepKey; label: string; value: string }[] = [
    { key: "subject", label: "Subject", value: v.subject ?? "" },
    { key: "grade", label: "Class", value: v.grade ? gradeLabel(v.grade) : "" },
    { key: "board", label: "Board", value: v.board ?? "" },
    { key: "weekday", label: "Day", value: v.weekday !== undefined ? WEEKDAY_LONG[v.weekday] : "" },
    { key: "startHour", label: "Time (IST)", value: v.startHour !== undefined ? slotLabel(v.startHour) : "" },
  ];

  return (
    <div ref={top} className="flex flex-col gap-5 scroll-mt-20" data-testid="pref-wizard" data-step={review ? "review" : STEPS[step]}>
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
          <span>{review ? "Check and confirm" : `Step ${step + 1} of ${STEPS.length}`}</span>
          {editing && onDone && <button type="button" className="hover:underline" onClick={onDone}>Cancel</button>}
        </div>
        <div className="flex gap-1">{STEPS.map((k, n) => <span key={k} className={cn("h-1.5 flex-1 rounded-full", n < step || review ? "bg-primary" : n === step ? "bg-primary/50" : "bg-muted")} />)}</div>
      </div>

      {!review ? (
        <div>
          <h3 className="mb-3 text-lg font-semibold">{STEP_TITLE[STEPS[step]]}</h3>
          {options[STEPS[step]]}
          {STEPS[step] === "subject" && (
            <p className="mt-3 text-xs text-muted-foreground">
              {switching
                ? `You'll switch from ${initial.subject} to ${v.subject}. ${v.subject} has its own 3 free demo classes; your ${initial.subject} demos stay counted if you switch back.`
                : "You learn one subject at a time, with 3 free demo classes for each subject. You can change the subject until you choose your teacher."}
            </p>
          )}
        </div>
      ) : (
        <div>
          <h3 className="mb-3 text-lg font-semibold">Is this right?</h3>
          <dl className="divide-y rounded-lg border">
            {summary.map((r) => (
              <div key={r.key} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <dt className="w-24 text-muted-foreground">{r.label}</dt>
                <dd className="flex-1 font-medium">{r.value || "—"}</dd>
                <button type="button" className="text-xs text-primary hover:underline" onClick={() => go(STEPS.indexOf(r.key))}>Change</button>
              </div>
            ))}
          </dl>
          {switching && <p className="mt-3 text-xs text-muted-foreground">{v.subject} has its own 3 free demo classes.</p>}
        </div>
      )}

      {error && <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</div>}
      <div className="flex gap-2">
        {step > 0 && <Button variant="outline" onClick={() => go(step - 1)}>Back</Button>}
        {!review && has(STEPS[step]) && <Button variant="ghost" onClick={() => go(step + 1)}>Next</Button>}
        {review && <Button disabled={!ready} loading={pending} onClick={() => exec(v as Record<string, unknown>)}>{editing ? "Save" : "Show me teachers"}</Button>}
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

/** Join button for a student that only becomes active a few minutes before the class starts. */
export function StudentJoinButton({ href, startsAt, variant = "default" }: { href: string; startsAt: string; variant?: "default" | "outline" }) {
  const opens = new Date(startsAt).getTime() - STUDENT_JOIN_EARLY_MIN * 60_000;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (now >= opens) return;
    const t = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(t);
  }, [now, opens]);
  if (now < opens) {
    return (
      <span className="flex flex-col items-end">
        <Button size="sm" variant={variant} disabled title={`Opens ${STUDENT_JOIN_EARLY_MIN} minutes before the class`}>Join</Button>
        <span className="mt-0.5 text-[11px] text-muted-foreground">Opens {STUDENT_JOIN_EARLY_MIN} min before</span>
      </span>
    );
  }
  return <Button asChild size="sm" variant={variant}><a href={href} target="_blank" rel="noreferrer">Join</a></Button>;
}
