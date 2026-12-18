"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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

type Pref = { id?: string; subject: string; board: string; grade: number | null; weekday: number; startHour: number };
/** The student's other subjects' weekly times (a new or changed subject can't use them). */
type Taken = { subject: string; weekday: number; startHour: number }[];

const ALL_STEPS = ["subject", "grade", "board", "weekday", "startHour"] as const;
type StepKey = (typeof ALL_STEPS)[number];
const STEP_TITLE: Record<StepKey, string> = {
  subject: "Which subject do you want to learn?",
  grade: "Which class are you in?",
  board: "Which board is your school?",
  weekday: "Which day suits you for your demo classes?",
  startHour: "What time? Your regular classes will be at this time, Monday to Friday. (IST)",
};

/**
 * One question per screen: subject → class → board → day → time → check and confirm.
 * Adding a subject asks all five; changing one skips the subject (it's fixed — a new subject is a new request).
 */
export function PreferencePicker({ subjects, initial, onDone, taken = [], feeLabel }: { subjects: string[]; initial: Pref | null; onDone?: () => void; taken?: Taken; feeLabel?: string }) {
  const router = useRouter();
  const editing = !!initial?.id;
  const steps: readonly StepKey[] = editing ? ALL_STEPS.slice(1) : ALL_STEPS;
  const [v, setV] = useState<Partial<Pref>>(initial ? { ...initial, grade: initial.grade ?? undefined } : {});
  const [step, setStep] = useState<number>(0);
  const top = useRef<HTMLDivElement>(null);
  const { exec, pending, error } = useAction(setStudentPreferenceAction, {
    onSuccess: (data) => { onDone?.(); if (!editing && data && typeof data === "object" && "id" in data) router.push(`/learn?s=${(data as { id: string }).id}`); },
  });
  const ready = v.subject && v.grade && v.board && v.weekday !== undefined && v.startHour !== undefined;
  const review = step === steps.length;
  const clash = (_d: number | undefined, h: number) => taken.find((t) => t.startHour === h); // classes run Mon–Fri, so a time is taken on every day

  const go = (n: number) => {
    setStep(n);
    requestAnimationFrame(() => { const el = top.current; if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: "smooth", block: "start" }); });
  };
  const pick = <K extends StepKey>(key: K, value: Pref[K]) => { setV((cur) => ({ ...cur, [key]: value })); go(step + 1); };
  const has = (key: StepKey) => v[key] !== undefined && v[key] !== null && v[key] !== "";

  const options: Record<StepKey, React.ReactNode> = {
    subject: subjects.length === 0 ? <p className="text-sm text-muted-foreground">You've added every subject on the list.</p>
      : <div className="flex flex-wrap gap-2">{subjects.map((x) => <Chip key={x} on={v.subject === x} onClick={() => pick("subject", x)}>{x}</Chip>)}</div>,
    grade: <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">{GRADES.map((g) => <Chip key={g} on={v.grade === g} onClick={() => pick("grade", g)}>{gradeLabel(g)}</Chip>)}</div>,
    board: <div className="flex flex-wrap gap-2">{BOARDS.map((x) => <Chip key={x} on={v.board === x} onClick={() => pick("board", x)}>{x}</Chip>)}</div>,
    weekday: <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{WEEKDAYS.map((d) => <Chip key={d} on={v.weekday === d} onClick={() => pick("weekday", d)}>{WEEKDAY_LONG[d]}</Chip>)}</div>,
    startHour: <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">{SLOT_HOURS.map((h) => { const c = clash(v.weekday, h); return <Chip key={h} on={v.startHour === h} disabled={!!c} onClick={() => pick("startHour", h)}>{slotLabel(h)}{c && <span className="block text-[10px]">{c.subject}</span>}</Chip>; })}</div>,
  };
  const summary: { key: StepKey; label: string; value: string }[] = [
    { key: "subject", label: "Subject", value: v.subject ?? "" },
    { key: "grade", label: "Class", value: v.grade ? gradeLabel(v.grade) : "" },
    { key: "board", label: "Board", value: v.board ?? "" },
    { key: "weekday", label: "Day", value: v.weekday !== undefined ? WEEKDAY_LONG[v.weekday] : "" },
    { key: "startHour", label: "Time (IST)", value: v.startHour !== undefined ? slotLabel(v.startHour) : "" },
  ];

  return (
    <div ref={top} className="flex flex-col gap-5 scroll-mt-20" data-testid="pref-wizard" data-step={review ? "review" : steps[step]}>
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
          <span>{review ? "Check and confirm" : `Step ${step + 1} of ${steps.length}`}</span>
          {onDone && <button type="button" className="hover:underline" onClick={onDone}>Cancel</button>}
        </div>
        <div className="flex gap-1">{steps.map((k, n) => <span key={k} className={cn("h-1.5 flex-1 rounded-full", n < step || review ? "bg-primary" : n === step ? "bg-primary/50" : "bg-muted")} />)}</div>
      </div>

      {!review ? (
        <div>
          {editing && <div className="mb-1 text-xs font-medium text-muted-foreground">{initial!.subject}</div>}
          <h3 className="mb-3 text-lg font-semibold">{STEP_TITLE[steps[step]]}</h3>
          {options[steps[step]]}
          {steps[step] === "subject" && <p className="mt-3 text-xs text-muted-foreground">Each subject has its own 3 demo classes{feeLabel ? ` (${feeLabel})` : ""}, its own teacher and its own time. The subject can't be changed later — to learn another subject, add it as a new subject.</p>}
          {steps[step] === "startHour" && taken.length > 0 && <p className="mt-3 text-xs text-muted-foreground">Greyed-out times are taken by your other subjects (classes run Monday to Friday).</p>}
        </div>
      ) : (
        <div>
          <h3 className="mb-3 text-lg font-semibold">Is this right?</h3>
          <dl className="divide-y rounded-lg border">
            {summary.map((r) => (
              <div key={r.key} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <dt className="w-24 text-muted-foreground">{r.label}</dt>
                <dd className="flex-1 font-medium">{r.value || "—"}</dd>
                {steps.includes(r.key) ? <button type="button" className="text-xs text-primary hover:underline" onClick={() => go(steps.indexOf(r.key))}>Change</button> : <span className="text-[11px] text-muted-foreground">Fixed</span>}
              </div>
            ))}
          </dl>
          {!editing && feeLabel && <p className="mt-3 text-xs text-muted-foreground">Next you'll pay {feeLabel} for your 3 {v.subject} demo classes. Once the team approves it, you can book them.</p>}
        </div>
      )}

      {error && <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</div>}
      <div className="flex gap-2">
        {step > 0 && <Button variant="outline" onClick={() => go(step - 1)}>Back</Button>}
        {!review && has(steps[step]) && <Button variant="ghost" onClick={() => go(step + 1)}>Next</Button>}
        {review && <Button disabled={!ready} loading={pending} onClick={() => exec({ ...v, id: initial?.id ?? "" } as Record<string, unknown>)}>{editing ? "Save" : "Show me teachers"}</Button>}
      </div>
    </div>
  );
}

/** "Change class, board or time" toggle around the picker (the subject itself is fixed). */
export function ChangePreference({ subjects, initial, taken }: { subjects: string[]; initial: Pref & { id: string }; taken?: Taken }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button variant="outline" size="sm" onClick={() => setOpen(true)}>Change class, board or time</Button>;
  return <div className="mt-4 w-full rounded-lg border p-4"><PreferencePicker subjects={subjects} initial={initial} taken={taken} onDone={() => setOpen(false)} /></div>;
}

export function BookDemoButton({ teacherId, teacher, when, requestId }: { teacherId: string; teacher: string; when: string; requestId: string }) {
  return <ActionButton variant="default" action={() => bookDemoAction(teacherId, requestId)} confirm={`Book a demo class with ${teacher} on ${when} (IST)? It counts as one of your 3 demos once it has happened.`}>Book demo</ActionButton>;
}

export function CancelDemoButton({ id, who }: { id: string; who: "student" | "teacher" }) {
  return <ActionButton variant="ghost" action={() => cancelDemoAction(id)} confirm={who === "student" ? "Cancel this demo? It won't count as one of your 3, and you can book another teacher." : "Cancel this demo? The student will be told and can book another teacher."}>Cancel</ActionButton>;
}

export function ChooseTeacherButton({ teacherId, teacher, slot, requestId }: { teacherId: string; teacher: string; slot: string; requestId: string }) {
  return <ActionButton variant="default" action={() => chooseTeacherAction(teacherId, requestId)} confirm={`Choose ${teacher} as your teacher? Classes are ${slot} (IST), Monday to Friday, ₹100 each, paid before each class. This choice is final.`}>Choose {teacher.split(" ")[0]}</ActionButton>;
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
