/**
 * Submissions (הגשות): which shifts each employee said they can do, and the marks on top
 * (prefer / prefer not / cannot). One record per employee, date and shift; a whole-day record
 * covers all three shifts of that day.
 */
import { monthDates, weekdayOf } from "./calendar";
import { mulberry32, scaledTarget } from "./engine";
import type { Assignment, Constraint, ConstraintLevel, Employee, ISODate, MonthKey, WorkShift } from "./types";

export const WORK_SHIFTS: WorkShift[] = ["morning", "evening", "night"];

/** The mark an employee has for one shift, or null when they said nothing about it. */
export function markFor(cons: Constraint[], empId: string, date: ISODate, shift: WorkShift): ConstraintLevel | null {
  let day: ConstraintLevel | null = null;
  for (const c of cons) {
    if (c.empId !== empId || c.date !== date) continue;
    if (c.shift === shift) return c.level;
    if (c.shift === "day") day = c.level;
  }
  return day;
}

/** Sets (or clears, with null) the mark of one shift; a whole-day record on that date is split into shifts first. */
export function setShiftMark(cons: Constraint[], empId: string, date: ISODate, shift: WorkShift, level: ConstraintLevel | null): Constraint[] {
  const day = cons.find((c) => c.empId === empId && c.date === date && c.shift === "day");
  let out = cons;
  if (day) {
    out = out.filter((c) => c !== day);
    for (const s of WORK_SHIFTS) {
      if (!out.some((c) => c.empId === empId && c.date === date && c.shift === s)) out = [...out, { id: `c-${empId}-${date}-${s}`, empId, date, shift: s, level: day.level }];
    }
  }
  out = out.filter((c) => !(c.empId === empId && c.date === date && c.shift === shift));
  if (level) out = [...out, { id: `c-${empId}-${date}-${shift}`, empId, date, shift, level }];
  return out;
}

export interface Counts {
  morning: number;
  evening: number;
  night: number;
  weekend: number;
  total: number;
}

const zero = (): Counts => ({ morning: 0, evening: 0, night: 0, weekend: 0, total: 0 });
const bump = (k: Counts, date: ISODate, shift: WorkShift) => {
  if (weekdayOf(date) >= 5) k.weekend++;
  else k[shift]++;
  k.total++;
};

/** Shifts submitted in the month: Sun–Thu morning / evening / night, and Fri–Sat shifts as "weekend". */
export function submittedCounts(cons: Constraint[], empId: string, month: MonthKey): Counts {
  const k = zero();
  for (const date of monthDates(month)) {
    for (const s of WORK_SHIFTS) {
      const m = markFor(cons, empId, date, s);
      if (m === "can" || m === "prefer" || m === "preferNot") bump(k, date, s);
    }
  }
  return k;
}

/** The same split for what the employee is assigned. */
export function assignedCounts(list: Assignment[], empId: string, month: MonthKey): Counts {
  const k = zero();
  for (const a of list) if (a.empId === empId && a.shift !== "standby" && a.date.startsWith(month)) bump(k, a.date, a.shift as WorkShift);
  return k;
}

export function hasSubmitted(cons: Constraint[], empId: string, month: MonthKey): boolean {
  return cons.some((c) => c.empId === empId && c.date.startsWith(month) && (c.level === "can" || c.level === "prefer"));
}

/**
 * Invented submissions that follow each person's real pattern: about 2.3× their usual number of shifts,
 * weighted by their morning / evening / night mix, their fixed days and how often they work weekends.
 * About one in ten has not submitted yet. A few "prefer", "prefer not" and whole-day "cannot" marks on top.
 */
export function demoSubmissions(employees: Employee[], month: MonthKey, salt = 7): Constraint[] {
  const rand = mulberry32(salt + Number(month.replace("-", "")));
  const dates = monthDates(month);
  const out: Constraint[] = [];
  for (const e of employees) {
    if (e.role === "mgmt") continue;
    if (rand() < 0.1) continue;
    const want = Math.min(dates.length * 2, Math.round(scaledTarget(e, month) * 2.3) + 2);
    const pool: { date: ISODate; shift: WorkShift; w: number }[] = [];
    for (const date of dates) {
      const dow = weekdayOf(date);
      for (const shift of WORK_SHIFTS) {
        if (shift === "night" && (e.role === "young" || e.mix.night < 0.05)) continue;
        let w = e.mix[shift] + 0.08;
        if (e.fixed.some((f) => f.dow === dow && f.shift === shift)) w *= 5;
        if (dow >= 5) w *= 0.25 + e.weekendsPerMonth / 3;
        pool.push({ date, shift, w });
      }
    }
    const picked: typeof pool = [];
    while (picked.length < want && pool.length) {
      const total = pool.reduce((s, p) => s + p.w, 0);
      let r = rand() * total;
      let i = 0;
      while (i < pool.length - 1 && r > pool[i].w) r -= pool[i++].w;
      picked.push(pool.splice(i, 1)[0]);
    }
    const used = new Set<string>();
    for (const p of picked) {
      const r = rand();
      const level: ConstraintLevel = r < 0.15 ? "prefer" : r < 0.24 ? "preferNot" : "can";
      out.push({ id: `c-${e.id}-${p.date}-${p.shift}`, empId: e.id, date: p.date, shift: p.shift, level });
      used.add(p.date);
    }
    const free = dates.filter((d) => !used.has(d));
    const nCannot = 1 + Math.floor(rand() * 2);
    for (let i = 0; i < nCannot && free.length; i++) {
      const d = free.splice(Math.floor(rand() * free.length), 1)[0];
      out.push({ id: `c-${e.id}-${d}-day`, empId: e.id, date: d, shift: "day", level: "cannot" });
    }
  }
  return out;
}
