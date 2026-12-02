import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { formatInTimeZone } from "date-fns-tz";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
}

/** Money is stored in paise (integer minor units). */
export function formatMoney(paise: number | null | undefined, currency = "INR") {
  const v = (paise ?? 0) / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: Number.isInteger(v) ? 0 : 2,
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
  }).format(v);
}
export const toPaise = (rupees: number) => Math.round(rupees * 100);
export const toRupees = (paise: number) => paise / 100;

export const DEFAULT_TZ = "Asia/Kolkata";

export function fmtDate(d: Date | string | null | undefined, tz = DEFAULT_TZ, pattern = "d MMM yyyy") {
  if (!d) return "—";
  return formatInTimeZone(typeof d === "string" ? new Date(d) : d, tz, pattern);
}
/** Dates stored as @db.Date come back as UTC midnight — format them in UTC. */
export function fmtDay(d: Date | string | null | undefined, pattern = "d MMM yyyy") {
  if (!d) return "—";
  return formatInTimeZone(typeof d === "string" ? new Date(d) : d, "UTC", pattern);
}
export function fmtTime(d: Date | string, tz = DEFAULT_TZ) {
  return formatInTimeZone(typeof d === "string" ? new Date(d) : d, tz, "h:mm a");
}
export function fmtDateTime(d: Date | string | null | undefined, tz = DEFAULT_TZ) {
  if (!d) return "—";
  return formatInTimeZone(typeof d === "string" ? new Date(d) : d, tz, "d MMM yyyy, h:mm a");
}
export function fmtHHmm(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const ap = h! >= 12 ? "PM" : "AM";
  const hh = h! % 12 === 0 ? 12 : h! % 12;
  return `${hh}:${String(m).padStart(2, "0")} ${ap}`;
}

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DAY_NAMES_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function fmtDays(days: number[]) {
  const s = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (s.join() === "1,2,3,4,5") return "Mon – Fri";
  if (s.join() === "6,0") return "Sat & Sun";
  return s.map((d) => DAY_NAMES[d]).join(", ");
}

export function humanize(s: string) {
  return s.toLowerCase().split("_").map((w, i) => (i === 0 ? w[0]!.toUpperCase() + w.slice(1) : w)).join(" ");
}

export function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 60);
}

type Tone = "gray" | "green" | "blue" | "indigo" | "amber" | "red" | "purple";
const TONES: Record<string, Tone> = {
  // statuses
  PENDING: "amber", ACTIVE: "green", SUSPENDED: "red", REJECTED: "gray", APPROVED: "green",
  TRIAL: "blue", PAST_DUE: "amber", CANCELLED: "red",
  // batch
  UPCOMING: "blue", COMPLETED: "gray", ARCHIVED: "gray", INACTIVE: "gray",
  // student
  DEMO_REQUESTED: "amber", DEMO_SCHEDULED: "blue", DEMO_ATTENDED: "purple", ENROLLED: "indigo", ON_HOLD: "amber", DROPPED: "red",
  // sessions
  SCHEDULED: "blue", RESCHEDULED: "purple",
  // demos
  CONFIRMED: "green", NO_SHOW: "red",
  // invoices
  PAID: "green", PARTIALLY_PAID: "amber", OVERDUE: "red", VOID: "gray", REFUNDED: "purple",
  // members
  INVITED: "amber", DEACTIVATED: "gray",
  // notifications
  QUEUED: "blue", SENDING: "blue", SENT: "green", FAILED: "red", SKIPPED: "gray",
  // attendance
  PRESENT: "green", ABSENT: "red", LATE: "amber", EXCUSED: "gray",
};
export function statusTone(s: string): Tone {
  return TONES[s] ?? "gray";
}

export function pct(n: number, d: number) {
  return d === 0 ? 0 : Math.round((n / d) * 100);
}
