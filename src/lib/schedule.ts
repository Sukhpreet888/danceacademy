/** Weekly timetable helpers, run in the browser so dates use the teacher's own time zone. */
export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Every class time from `startDate` (YYYY-MM-DD) at `time` (HH:MM) on the chosen weekdays (0 = Sunday) for `weeks` weeks.
 *  With no weekdays chosen, just the start date. */
export function occurrences(startDate: string, time: string, days: number[], weeks: number): Date[] {
  const [y, m, d] = startDate.split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return [];
  if (!days.length) return [new Date(y, m - 1, d, hh, mm)];
  const out: Date[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const day = new Date(y, m - 1, d + i, hh, mm);
    if (days.includes(day.getDay())) out.push(day);
  }
  return out;
}

/** "Mon, Wed & Fri · 7:00 pm, from 8 Dec" — used to fill a class post's "When" line. */
export function timetableLabel(first: Date, days: number[]) {
  const order = [1, 2, 3, 4, 5, 6, 0].filter((x) => days.includes(x)).map((x) => DAY_SHORT[x]!);
  const list = order.length > 1 ? `${order.slice(0, -1).join(", ")} & ${order.at(-1)}` : order[0] ?? first.toLocaleDateString("en-IN", { weekday: "short" });
  const t = first.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const from = first.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return days.length ? `${list} · ${t}, from ${from}` : `${list} ${from} · ${t}`;
}
