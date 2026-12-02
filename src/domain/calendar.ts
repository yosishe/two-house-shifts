/**
 * Calendar helpers. Dates are ISO `YYYY-MM-DD` strings handled in UTC (no DST). Week = Sunday..Saturday.
 * Adapted from the shift-system calendar module (code only).
 */
import type { ISODate, MonthKey } from "./types";

const MS_PER_DAY = 86_400_000;
export const HEBREW_WEEKDAYS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"] as const;
export const HEBREW_WEEKDAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"] as const;
export const HEBREW_MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];

const toUTC = (date: ISODate): number => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUTC = (ms: number): ISODate => new Date(ms).toISOString().slice(0, 10);

export function daysSinceEpoch(date: ISODate): number {
  return Math.round(toUTC(date) / MS_PER_DAY);
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUTC(toUTC(date) + days * MS_PER_DAY);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: ISODate): number {
  return new Date(toUTC(date)).getUTCDay();
}

export function isWeekend(date: ISODate): boolean {
  return weekdayOf(date) >= 5;
}

export function monthDates(month: MonthKey): ISODate[] {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

export function monthOf(date: ISODate): MonthKey {
  return date.slice(0, 7);
}

export function addMonths(month: MonthKey, n: number): MonthKey {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

export function monthLabel(month: MonthKey): string {
  const [y, m] = month.split("-").map(Number);
  return `${HEBREW_MONTHS[m - 1]} ${y}`;
}

/** Wraps a left-to-right run (a time or date range) so it never flips inside Hebrew text. */
export const ltr = (s: string) => `\u2066${s}\u2069`;

export function formatDDMM(date: ISODate): string {
  return `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}`;
}

export function hebrewWeekday(date: ISODate): string {
  return HEBREW_WEEKDAYS[weekdayOf(date)];
}

/** Key of the Sunday that starts the week of `date`. */
export function weekKey(date: ISODate): ISODate {
  return addDays(date, -weekdayOf(date));
}

/** Key of the weekend (the Saturday) a Friday or Saturday belongs to. */
export function weekendKey(date: ISODate): ISODate | null {
  const d = weekdayOf(date);
  if (d === 5) return addDays(date, 1);
  if (d === 6) return date;
  return null;
}
