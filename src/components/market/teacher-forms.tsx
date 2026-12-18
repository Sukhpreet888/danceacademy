"use client";
import { useState } from "react";
import { InlineForm, type Field } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/app/use-action";
import { setSlotLinkAction, setTeacherSlotsAction, updateMeetingLinkAction, updateTeacherProfileAction, updateTeachingAction } from "@/server/actions/market";
import { GRADES, gradeLabel, BOARDS, MAX_BATCH_SIZE, SLOT_HOURS, WEEKDAYS, WEEKDAY_SHORT, slotKey, slotLabel, type Slot } from "@/lib/tutoring";
import { cn } from "@/lib/utils";

const fields: Field[] = [
  { name: "displayName", label: "Display name", required: true, span: 2 },
  { name: "headline", label: "Headline", span: 2, placeholder: "Maths teacher, 10 years of CBSE board experience" },
  { name: "bio", label: "About you", type: "textarea", span: 2 },
];

export function TeacherProfileForm({ initial }: { initial: Record<string, string> }) {
  return <InlineForm fields={fields} initial={initial} action={updateTeacherProfileAction} />;
}

/** The teacher's one video link (e.g. Zoom) for all their classes. */
export function MeetingLinkForm({ initial }: { initial: string | null }) {
  const linkFields: Field[] = [
    { name: "meetingUrl", label: "Your Zoom link", span: 2, placeholder: "https://us05web.zoom.us/j/1234567890?pwd=…", help: "Students get this link when they press Join (5 minutes before the class). Leave empty to use the built-in video room." },
  ];
  return <InlineForm fields={linkFields} initial={{ meetingUrl: initial ?? "" }} action={updateMeetingLinkAction} />;
}

/** Subjects (from the platform list), boards and batch size. */
export function TeachingForm({ initial, subjectOptions }: { initial: { subjects: string[]; boards: string[]; grades: number[]; batchSize: number | null }; subjectOptions: string[] }) {
  const teachingFields: Field[] = [
    { name: "subjects", label: "Subjects you teach", type: "multi", options: subjectOptions.map((s) => ({ value: s, label: s })), help: "Students choose one subject; you're shown to students who pick any of these." },
    { name: "grades", label: "Classes you teach", type: "multi", options: GRADES.map((g) => ({ value: String(g), label: gradeLabel(g) })), help: "You're shown to students in these classes." },
    { name: "boards", label: "Boards", type: "multi", options: BOARDS.map((b) => ({ value: b, label: b })) },
    { name: "batchSize", label: "Students per batch", type: "number", min: 1, max: MAX_BATCH_SIZE, help: "The most students you teach together in one batch. Shown to students." },
  ];
  return <InlineForm fields={teachingFields} initial={{ subjects: initial.subjects, grades: initial.grades.map(String), boards: initial.boards, batchSize: initial.batchSize ?? "" }} action={updateTeachingAction} />;
}

/** Weekly grid of 1-hour slots (Indian time). Tap to toggle, then save. */
export function AvailabilityGrid({ initial }: { initial: Slot[] }) {
  const [picked, setPicked] = useState(() => new Set(initial.map(slotKey)));
  const [dirty, setDirty] = useState(false);
  const { exec, pending } = useAction(setTeacherSlotsAction, { onSuccess: () => setDirty(false) });
  const toggle = (k: string) => { const n = new Set(picked); if (n.has(k)) n.delete(k); else n.add(k); setPicked(n); setDirty(true); };
  const toggleRow = (h: number) => {
    const keys = WEEKDAYS.map((d) => `${d}-${h}`);
    const allOn = keys.every((k) => picked.has(k));
    const n = new Set(picked); keys.forEach((k) => (allOn ? n.delete(k) : n.add(k))); setPicked(n); setDirty(true);
  };
  const save = () => exec([...picked].map((k) => { const [weekday, startHour] = k.split("-").map(Number); return { weekday: weekday!, startHour: startHour! }; }));
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-separate border-spacing-1 text-xs">
          <thead>
            <tr>
              <th className="w-24 text-left font-medium text-muted-foreground">Time (IST)</th>
              {WEEKDAYS.map((d) => <th key={d} className="font-medium text-muted-foreground">{WEEKDAY_SHORT[d]}</th>)}
            </tr>
          </thead>
          <tbody>
            {SLOT_HOURS.map((h) => (
              <tr key={h}>
                <td><button type="button" onClick={() => toggleRow(h)} className="whitespace-nowrap text-left text-muted-foreground hover:text-foreground" title="Tick or clear this time on every day">{slotLabel(h)}</button></td>
                {WEEKDAYS.map((d) => {
                  const k = `${d}-${h}`, on = picked.has(k);
                  return (
                    <td key={k}>
                      <button type="button" aria-pressed={on} aria-label={`${WEEKDAY_SHORT[d]} ${slotLabel(h)}`} onClick={() => toggle(k)}
                        className={cn("h-7 w-full rounded-md border transition-colors", on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent")}>
                        {on ? "✓" : ""}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{picked.size} slot{picked.size === 1 ? "" : "s"} a week. Tap a time on the left to tick it on every day.</p>
        <Button onClick={save} loading={pending} disabled={!dirty}>Save time slots</Button>
      </div>
    </div>
  );
}

/** One meeting link per ticked time slot (e.g. Mon 5–6 pm). Join for demos and classes in that slot opens it. */
export function SlotLinks({ slots }: { slots: (Slot & { meetingUrl: string | null })[] }) {
  const order = (s: Slot) => WEEKDAYS.indexOf(s.weekday as (typeof WEEKDAYS)[number]) * 100 + s.startHour;
  const sorted = [...slots].sort((a, b) => order(a) - order(b));
  if (!sorted.length) return <p className="text-sm text-muted-foreground">Tick your time slots above first; then you can add a meeting link for each one.</p>;
  return <div className="flex flex-col divide-y">{sorted.map((s) => <SlotLinkRow key={slotKey(s)} slot={s} />)}</div>;
}

function SlotLinkRow({ slot }: { slot: Slot & { meetingUrl: string | null } }) {
  const [v, setV] = useState(slot.meetingUrl ?? "");
  const { exec, pending, fieldErrors } = useAction(setSlotLinkAction);
  const changed = v.trim() !== (slot.meetingUrl ?? "");
  return (
    <form className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-3" data-testid="slot-link" onSubmit={(e) => { e.preventDefault(); exec(slot.weekday, slot.startHour, { meetingUrl: v.trim() }); }}>
      <div className="w-36 shrink-0 pt-2 text-sm font-medium">{WEEKDAY_SHORT[slot.weekday]} {slotLabel(slot.startHour)}</div>
      <div className="flex-1">
        <input aria-label={`Meeting link for ${WEEKDAY_SHORT[slot.weekday]} ${slotLabel(slot.startHour)}`} value={v} onChange={(e) => setV(e.target.value)} placeholder="https://zoom.us/j/… (empty = default room)"
          className="h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        {fieldErrors.meetingUrl && <p className="mt-1 text-xs text-red-600">{fieldErrors.meetingUrl}</p>}
      </div>
      <Button type="submit" size="sm" variant={changed ? "default" : "outline"} disabled={pending || !changed}>Save</Button>
    </form>
  );
}
