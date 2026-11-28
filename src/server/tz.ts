import { fromZonedTime, formatInTimeZone } from "date-fns-tz";

/** 'yyyy-MM-dd' + 'HH:mm' in an IANA zone → UTC instant */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  return fromZonedTime(`${date}T${time}:00`, tz);
}
export function localDateStr(d: Date, tz: string) {
  return formatInTimeZone(d, tz, "yyyy-MM-dd");
}
export function localTimeStr(d: Date, tz: string) {
  return formatInTimeZone(d, tz, "HH:mm");
}
export function todayStr(tz: string, now = new Date()) {
  return localDateStr(now, tz);
}
/** @db.Date value from 'yyyy-MM-dd' */
export function dateOnly(s: string): Date {
  return new Date(`${s}T00:00:00.000Z`);
}
/** @db.Date value → 'yyyy-MM-dd' */
export function dayStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}
export function addDaysStr(s: string, n: number): string {
  const d = dateOnly(s);
  d.setUTCDate(d.getUTCDate() + n);
  return dayStr(d);
}
export function addMonthsStr(s: string, n: number): string {
  const d = dateOnly(s);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return dayStr(d);
}
export function dowOf(s: string) {
  return dateOnly(s).getUTCDay();
}
export function diffDays(a: string, b: string) {
  return Math.round((dateOnly(a).getTime() - dateOnly(b).getTime()) / 86_400_000);
}
export function* eachDay(from: string, to: string) {
  for (let d = from; d <= to; d = addDaysStr(d, 1)) yield d;
}
/** Start/end UTC instants for a local-date range [from, to] inclusive. */
export function localRangeToUtc(from: string, to: string, tz: string) {
  return { gte: zonedToUtc(from, "00:00", tz), lt: zonedToUtc(addDaysStr(to, 1), "00:00", tz) };
}
