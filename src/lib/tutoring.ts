/** Tutoring catalogue: subjects, school boards and weekly 1-hour slots (Indian time). */

/** Default subject list; the Super Admin can edit it (platform setting "subjects"). */
export const DEFAULT_SUBJECTS = [
  "Maths", "Science", "Physics", "Chemistry", "Biology", "English", "Hindi",
  "Social Studies", "Computer Science", "Accountancy", "Economics",
] as const;

export const BOARDS = ["CBSE", "ICSE", "State Board", "IB", "IGCSE"] as const;
export type Board = (typeof BOARDS)[number];

/** Start hours a teacher can offer: 6 am to 11 pm (last slot 11 pm–12 am). */
export const SLOT_HOURS = Array.from({ length: 18 }, (_, i) => i + 6);
/** Monday first, as Indian timetables are usually written. 0 = Sunday. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;
export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export const MAX_BATCH_SIZE = 100;

function hourLabel(h: number, withSuffix = true) {
  const x = h % 12 === 0 ? 12 : h % 12;
  return withSuffix ? `${x} ${h < 12 ? "am" : "pm"}` : `${x}`;
}

/** 17 → "5–6 pm"; 11 → "11 am–12 pm". */
export function slotLabel(startHour: number) {
  const end = startHour + 1;
  const sameHalf = (startHour < 12) === (end < 12) && end !== 24;
  return sameHalf ? `${hourLabel(startHour, false)}–${hourLabel(end)}` : `${hourLabel(startHour)}–${hourLabel(end % 24)}`;
}

/** "Mon 5–6 pm" */
export function slotName(weekday: number, startHour: number) {
  return `${WEEKDAY_SHORT[weekday] ?? "?"} ${slotLabel(startHour)}`;
}

/** Regular classes with the chosen teacher run Monday to Friday at the student's time. */
export const CLASS_DAYS = [1, 2, 3, 4, 5] as const;
export const classTimeName = (startHour: number) => `Mon–Fri, ${slotLabel(startHour)}`;

export type Slot = { weekday: number; startHour: number };
export const slotKey = (s: Slot) => `${s.weekday}-${s.startHour}`;

/** Indian mobile number → "+91XXXXXXXXXX", or null if it isn't one. Accepts spaces, dashes, +91, 91 or a leading 0. */
export function normalizeIndianPhone(raw: string): string | null {
  let d = raw.replace(/[\s\-().]/g, "");
  if (d.startsWith("+91")) d = d.slice(3);
  else if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : null;
}
/** "+919876543210" → "98765 43210". */
export function formatPhone(p: string | null | undefined) {
  if (!p) return "";
  const m = /^\+91(\d{5})(\d{5})$/.exec(p);
  return m ? `${m[1]} ${m[2]}` : p;
}

/** Demo classes: how many a student gets (for their one subject), how many teachers they're shown, and booking lead time. */
/** Demos last 45 minutes (from the start of the hour slot). lateBookMin: a demo can still be booked up to this many minutes after it starts (same-day bookings, join straight away). */
export const DEMOS = { perStudent: 3, teachersShown: 5, lateBookMin: 35, durationMin: 45 } as const;
/** Students can join a demo or weekly class from this many minutes before it starts (user, 17 Dec). */
/** Join opens this many minutes before a demo or class — for the student and the teacher alike. */
export const STUDENT_JOIN_EARLY_MIN = 5;
export const JOIN_EARLY_MIN = STUDENT_JOIN_EARLY_MIN;

const IST_OFFSET_MS = 330 * 60_000;
/**
 * The next start of a weekly IST slot (weekday 0 = Sunday, hour 0–23) that is at least `leadMs` from `now`.
 * `skipWeeks` moves it that many weeks later (used when a teacher's batch is already full).
 */
export function nextSlotStart(weekday: number, startHour: number, now = new Date(), leadMs = -DEMOS.lateBookMin * 60_000, skipWeeks = 0): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  for (let d = 0; d <= 7; d++) {
    if ((ist.getUTCDay() + d) % 7 !== weekday) continue;
    const t = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + d, startHour) - IST_OFFSET_MS;
    if (t >= now.getTime() + leadMs) return new Date(t + skipWeeks * 7 * 86_400_000);
  }
  // Same weekday but today's slot is (nearly) over: next week.
  const t = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 7, startHour) - IST_OFFSET_MS;
  return new Date(t + skipWeeks * 7 * 86_400_000);
}

/** The weekly slot (weekday 0 = Sunday, hour) a time falls in, in IST. */
export function istSlot(d: Date) {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return { weekday: ist.getUTCDay(), startHour: ist.getUTCHours() };
}

/** "5–5:45 pm" for a class starting on the hour that lasts `durationMin` (60 → same as slotLabel). */
export function timeRange(startHour: number, durationMin = 60) {
  if (durationMin === 60) return slotLabel(startHour);
  const end = startHour * 60 + durationMin;
  const eh = Math.floor(end / 60) % 24, em = end % 60;
  const h12 = (h: number) => (h % 12 === 0 ? 12 : h % 12);
  const half = (h: number) => (h < 12 ? "am" : "pm");
  const endLabel = `${h12(eh)}${em ? `:${String(em).padStart(2, "0")}` : ""} ${half(eh)}`;
  return half(startHour) === half(eh) ? `${h12(startHour)}–${endLabel}` : `${h12(startHour)} ${half(startHour)}–${endLabel}`;
}

/** "Tue 23 Dec, 5–6 pm" in IST (a weekly class), or with `durationMin` 45 "Tue 23 Dec, 5–5:45 pm" (a demo). */
export function demoWhen(d: Date, durationMin = 60) {
  const day = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" }).format(d);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }).format(d));
  return `${day}, ${timeRange(hour, durationMin)}`;
}
/** A demo's date and time, e.g. "Tue 23 Dec, 5–5:45 pm". */
export const demoTime = (d: Date) => demoWhen(d, DEMOS.durationMin);

/** School classes students can pick and teachers can teach. */
export const GRADES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export const gradeLabel = (g: number) => `Class ${g}`;
/** [1,2,3,6,7] → "Class 1–3, 6–7" */
export function gradeRange(grades: number[]) {
  const g = [...new Set(grades)].sort((a, b) => a - b);
  if (!g.length) return "";
  const parts: string[] = [];
  for (let i = 0; i < g.length; i++) {
    let j = i;
    while (j + 1 < g.length && g[j + 1] === g[j]! + 1) j++;
    parts.push(i === j ? `${g[i]}` : `${g[i]}–${g[j]}`);
    i = j;
  }
  return `Class ${parts.join(", ")}`;
}
