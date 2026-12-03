import type { Field, Values } from "@/components/app/form";
import { occurrences, timetableLabel } from "@/lib/schedule";

const WEEK_OPTIONS = [1, 2, 4, 6, 8, 10, 12, 16, 20, 26].map((n) => ({ value: String(n), label: n === 1 ? "1 week" : `${n} weeks` }));

/** Date + time + weekdays + number of weeks → the class times shown in the calendar. */
export function timetableFields(opts: { optional?: boolean } = {}): Field[] {
  const on = (v: Values) => !opts.optional || !!v.startDate;
  return [
    { name: "startDate", label: opts.optional ? "First class on (optional)" : "First class on", type: "date", required: !opts.optional,
      help: opts.optional ? "Add a timetable and the classes appear in your and your students' calendars." : undefined },
    { name: "time", label: "Time", type: "time", required: !opts.optional, when: on },
    { name: "days", label: "Every", type: "days", span: 2, when: on, help: "Pick the weekdays this class runs. Leave empty for a single class on the first date." },
    { name: "weeks", label: "For", type: "select", options: WEEK_OPTIONS, when: (v) => on(v) && Array.isArray(v.days) && v.days.length > 0 },
    { name: "durationMin", label: "Length (minutes)", type: "number", min: 15, max: 480, step: 15, required: !opts.optional, when: on },
  ];
}

export const timetableDefaults = () => {
  const d = new Date(); d.setDate(d.getDate() + 1);
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { startDate: ymd, time: "19:00", days: [] as number[], weeks: "8", durationMin: 60 };
};

/** Turn the form values into start times (in the teacher's own time zone) — or an error to show. */
export function readTimetable(v: Values): { starts: string[]; label: string } | { error: string } | null {
  if (!v.startDate) return null;
  if (!v.time) return { error: "Choose a time for the class." };
  const days = (Array.isArray(v.days) ? v.days : []).map(Number);
  const list = occurrences(String(v.startDate), String(v.time), days, Number(v.weeks) || 1);
  if (!list.length) return { error: "None of the chosen weekdays fall in that period — pick more weeks or other days." };
  return { starts: list.map((d) => d.toISOString()), label: timetableLabel(list[0]!, days) };
}
