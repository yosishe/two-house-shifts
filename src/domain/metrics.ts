/** Numbers for the dashboard: seats filled against the standard, holes, and each employee's nights and weekends. */
import { weekendKey } from "./calendar";
import { scaledTarget } from "./engine";
import { counts, monthSlots } from "./standard";
import type { Assignment, Employee, MonthKey, Settings, Slot } from "./types";

export interface SlotFill {
  slot: Slot;
  have: number;
  extra: number;
}

export function slotFills(month: MonthKey, settings: Settings, assignments: Assignment[], emps: Map<string, Employee>): SlotFill[] {
  const by = new Map<string, Assignment[]>();
  for (const a of assignments) {
    const k = `${a.date}|${a.shift}|${a.house ?? "all"}`;
    by.set(k, [...(by.get(k) ?? []), a]);
  }
  return monthSlots(settings, month).map((slot) => {
    const list = by.get(slot.key) ?? [];
    const have = slot.shift === "standby" ? list.length : list.filter((a) => counts(a, emps.get(a.empId), settings)).length;
    return { slot, have, extra: list.length - have };
  });
}

export interface Load {
  emp: Employee;
  shifts: number;
  target: number;
  nights: number;
  weekends: number;
  backups: number;
}

export function loads(month: MonthKey, assignments: Assignment[], employees: Employee[]): Load[] {
  return employees
    .filter((e) => e.role !== "mgmt" && e.active !== false)
    .map((emp) => {
      const mine = assignments.filter((a) => a.empId === emp.id && a.shift !== "standby" && a.date.startsWith(month));
      return {
        emp,
        shifts: mine.length,
        target: scaledTarget(emp, month),
        nights: mine.filter((a) => a.shift === "night").length,
        weekends: new Set(mine.map((a) => weekendKey(a.date)).filter(Boolean)).size,
        backups: mine.filter((a) => a.backup).length,
      };
    });
}

export function summary(fills: SlotFill[]) {
  const seats = fills.filter((f) => f.slot.shift !== "standby");
  const need = seats.reduce((s, f) => s + f.slot.need, 0);
  const have = seats.reduce((s, f) => s + Math.min(f.have, f.slot.need), 0);
  const holes = seats.filter((f) => f.have < f.slot.need);
  const standbyEmpty = fills.filter((f) => f.slot.shift === "standby" && f.have === 0).length;
  return { need, have, holes, missing: need - have, standbyEmpty };
}
