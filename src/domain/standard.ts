/**
 * The standard (תקן) and the slots of a month.
 * Morning and evening are staffed per house; the night is one crew for the whole center (one seat is "גיבוי");
 * the management on-call row (כוננות) has one seat and is never counted in the standard.
 */
import { monthDates, weekdayOf } from "./calendar";
import type { Assignment, Employee, House, ISODate, MonthKey, Settings, ShiftKind, Slot } from "./types";

export const HOUSES: House[] = ["arbel", "tavor"];
export const HOUSE_NAME: Record<House, string> = { arbel: "ארבל", tavor: "תבור" };
export const SHIFT_NAME: Record<ShiftKind, string> = { morning: "בוקר", evening: "ערב", night: "לילה", standby: "כוננות" };

//                         Sun Mon Tue Wed Thu Fri Sat
const MORNING = /* house */ [3, 3, 2, 3, 2, 3, 3];
const EVENING = /* house */ [4, 5, 4, 5, 4, 3, 3];
const NIGHT = /* center */ [3, 3, 3, 3, 3, 3, 3];

export function defaultStandard(): Settings["standard"] {
  return {
    morning: { arbel: [...MORNING], tavor: [...MORNING] },
    evening: { arbel: [...EVENING], tavor: [...EVENING] },
    night: [...NIGHT],
  };
}

export function slotKey(date: ISODate, shift: ShiftKind, house: House | null): string {
  return `${date}|${shift}|${house ?? "all"}`;
}

export function needFor(settings: Settings, date: ISODate, shift: ShiftKind, house: House | null): number {
  const dow = weekdayOf(date);
  if (shift === "standby") return 1;
  if (shift === "night") return settings.standard.night[dow];
  return settings.standard[shift][house as House][dow];
}

/** Every slot of the month in display order: per day morning ×2, evening ×2, night, standby. */
export function monthSlots(settings: Settings, month: MonthKey): Slot[] {
  const out: Slot[] = [];
  for (const date of monthDates(month)) {
    for (const shift of ["morning", "evening"] as const) {
      for (const house of HOUSES) out.push({ key: slotKey(date, shift, house), date, shift, house, need: needFor(settings, date, shift, house) });
    }
    out.push({ key: slotKey(date, "night", null), date, shift: "night", house: null, need: needFor(settings, date, "night", null) });
    out.push({ key: slotKey(date, "standby", null), date, shift: "standby", house: null, need: 1 });
  }
  return out;
}

/**
 * Does this placement count toward the standard?
 * Overlap (חפיפה) never counts; young staff count only when the "to verify" rule says so; the on-call row is not a standard row.
 */
export function counts(a: Assignment, emp: Employee | undefined, settings: Settings): boolean {
  if (a.shift === "standby") return false;
  if (a.overlap) return false;
  if (emp?.role === "young" && !settings.rules.youngCounts) return false;
  return true;
}

export function countedIn(slotAssignments: Assignment[], emps: Map<string, Employee>, settings: Settings): number {
  return slotAssignments.filter((a) => counts(a, emps.get(a.empId), settings)).length;
}
