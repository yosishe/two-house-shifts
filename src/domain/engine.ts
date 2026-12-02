/**
 * The scheduling engine: proposes a month that keeps every known rule (and every "to verify" rule that is turned on).
 * Same approach as the shift-system solver, much smaller:
 *  0. keep what must stay (everything in "fill" mode, only hand-made placements in "fresh" mode);
 *  1. management on-call by each manager's usual days;
 *  2. young staff on their usual evenings (on top of the standard unless "young staff count" is on);
 *  3. most-constrained-slot-first greedy fill of the standard seats, scored against each employee's real pattern;
 *  4. seeded simulated annealing (replace / swap / fill) over hard-feasible states only;
 *  5. trainees (חפיפה) on top of the standard, one "גיבוי" per night;
 *  6. a Hebrew reason for every seat it leaves empty.
 * It never places a placement with an absolute issue, and never one that puts two shifts back to back
 * (evening + night, night + next morning) — those are left for the manager to decide by hand.
 */
import { addDays, monthDates, weekKey, weekdayOf, weekendKey } from "./calendar";
import { checkPlacement, type Issue } from "./rules";
import { HOUSE_NAME, SHIFT_NAME, counts, monthSlots } from "./standard";
import type { Assignment, Constraint, Employee, House, ISODate, MonthKey, Settings, Slot, Unfilled, WorkShift } from "./types";

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ProposeInput {
  month: MonthKey;
  settings: Settings;
  employees: Employee[];
  constraints: Constraint[];
  /** This month's current schedule. */
  current: Assignment[];
  /** Assignments of the weeks around the month (for back-to-back and weekly checks). */
  neighbors?: Assignment[];
  /** fill = keep everything and fill the holes; fresh = keep only hand-made placements. */
  mode: "fill" | "fresh";
  seed?: number;
  iterations?: number;
}

export interface ProposeResult {
  assignments: Assignment[];
  unfilled: Unfilled[];
  added: number;
}

export const assignmentId = (date: ISODate, shift: string, empId: string) => `${date}|${shift}|${empId}`;

/** Load above the usual by more than this is never proposed. */
export const OVER_CAP = 3;

export function scaledTarget(emp: Employee, month: MonthKey): number {
  return Math.round((emp.target * monthDates(month).length) / 30.44);
}

/** Cost of one employee's month against their own real pattern. Lower is better. */
export function employeeCost(emp: Employee, own: Assignment[], month: MonthKey, settings: Settings, cons: Constraint[]): number {
  const mine = own.filter((a) => a.shift !== "standby" && a.date.startsWith(month));
  if (emp.role === "mgmt") return 0;
  const T = scaledTarget(emp, month);
  const n = mine.length;
  let c = 4 * (n - T) ** 2;
  if (n > T + 1) c += 25 * (n - T - 1) ** 2;
  const kind: Record<WorkShift, number> = { morning: 0, evening: 0, night: 0 };
  const weekends = new Set<string>();
  const wkNights = new Map<string, number>();
  const byDate = new Map<ISODate, Set<string>>();
  const fixed = new Set(emp.fixed.map((f) => `${f.dow}|${f.shift}`));
  for (const a of mine) {
    const s = a.shift as WorkShift;
    kind[s]++;
    const we = weekendKey(a.date);
    if (we) weekends.add(we);
    if (s === "night") wkNights.set(weekKey(a.date), (wkNights.get(weekKey(a.date)) ?? 0) + 1);
    if (a.house && emp.house !== "both" && a.house !== emp.house) c += 12;
    if (fixed.has(`${weekdayOf(a.date)}|${s}`)) c -= 5;
    if (!byDate.has(a.date)) byDate.set(a.date, new Set());
    byDate.get(a.date)!.add(s);
  }
  for (const k of ["morning", "evening", "night"] as const) c += 1.5 * (kind[k] - T * emp.mix[k]) ** 2;
  const scale = monthDates(month).length / 30.44;
  c += 2 * (kind.night - emp.nightsPerMonth * scale) ** 2;
  c += 3 * (weekends.size - emp.weekendsPerMonth * scale) ** 2;
  for (const v of wkNights.values()) if (v > 1) c += 8 * (v - 1);
  for (const [d, set] of byDate) {
    if (set.has("night") && byDate.get(addDays(d, 1))?.has("night")) c += 10;
    if (set.has("morning") && set.has("evening")) c += weekdayOf(d) >= 5 ? 1 : 6;
    if (set.has("morning") && set.has("night")) c += 3;
  }
  if (settings.rules.sameWeekendPerson) {
    for (const we of weekends) {
      const fri = byDate.has(addDays(we, -1));
      const sat = byDate.has(we);
      if (fri !== sat) c += 4;
    }
  }
  for (const k of cons) {
    if (k.empId !== emp.id) continue;
    const hit = mine.some((a) => a.date === k.date && (k.shift === "day" || k.shift === a.shift));
    if (hit && k.level === "preferNot") c += 15;
    if (hit && k.level === "prefer") c -= 6;
  }
  return c;
}

/** A placement the engine may make on its own: no absolute issue and no back-to-back warning. */
export function engineAllows(issues: Issue[]): boolean {
  return !issues.some((i) => i.severity === "absolute" || (i.severity === "warn" && (i.rule === "adjacent" || i.rule === "submission")));
}

export function propose(input: ProposeInput): ProposeResult {
  const { month, settings, constraints, mode } = input;
  const rand = mulberry32(input.seed ?? 1);
  const emps = input.employees.filter((e) => e.active !== false);
  const empMap = new Map(input.employees.map((e) => [e.id, e]));
  const consBy = new Map<string, Constraint[]>();
  for (const c of constraints) consBy.set(c.empId, [...(consBy.get(c.empId) ?? []), c]);
  const consOf = (id: string) => consBy.get(id) ?? [];

  const kept = input.current.filter((a) => mode === "fill" || a.manual).map((a) => ({ ...a }));
  const own = new Map<string, Assignment[]>(input.employees.map((e) => [e.id, []]));
  for (const a of [...(input.neighbors ?? []), ...kept]) own.get(a.empId)?.push(a);
  const slots = monthSlots(settings, month);
  const bySlot = new Map<string, Assignment[]>(slots.map((s) => [s.key, []]));
  const keyOf = (a: Assignment) => `${a.date}|${a.shift}|${a.house ?? "all"}`;
  for (const a of kept) bySlot.get(keyOf(a))?.push(a);
  const added: Assignment[] = [];

  const issuesFor = (e: Employee, s: Slot, without?: Assignment) =>
    checkPlacement(e, s.date, s.shift, s.house, { settings, own: without ? own.get(e.id)!.filter((a) => a !== without) : own.get(e.id)!, constraints: consOf(e.id) });
  const countOf = (s: Slot) => bySlot.get(s.key)!.filter((a) => counts(a, empMap.get(a.empId), settings)).length;
  const monthCount = (id: string) => own.get(id)!.filter((a) => a.shift !== "standby" && a.date.startsWith(month)).length;
  const underCap = (e: Employee) => monthCount(e.id) < scaledTarget(e, month) + OVER_CAP;
  const cost = (e: Employee, list = own.get(e.id)!) => employeeCost(e, list, month, settings, consOf(e.id));

  const place = (e: Employee, s: Slot, extra: Partial<Assignment> = {}) => {
    const a: Assignment = { id: assignmentId(s.date, s.shift, e.id), date: s.date, shift: s.shift, house: s.house, empId: e.id, ...extra };
    own.get(e.id)!.push(a);
    bySlot.get(s.key)!.push(a);
    added.push(a);
    return a;
  };
  const unplace = (a: Assignment) => {
    own.set(a.empId, own.get(a.empId)!.filter((b) => b !== a));
    bySlot.set(keyOf(a), bySlot.get(keyOf(a))!.filter((b) => b !== a));
    added.splice(added.indexOf(a), 1);
  };
  const deltaAdd = (e: Employee, s: Slot) => {
    const probe: Assignment = { id: "probe", date: s.date, shift: s.shift, house: s.house, empId: e.id };
    const list = own.get(e.id)!;
    return cost(e, [...list, probe]) - cost(e, list);
  };

  // 1. management on-call
  const mgmt = emps.filter((e) => e.role === "mgmt");
  const sbCount = new Map(mgmt.map((e) => [e.id, 0]));
  let prev: string | null = null;
  for (const s of slots.filter((x) => x.shift === "standby")) {
    if (bySlot.get(s.key)!.length) {
      prev = bySlot.get(s.key)![0].empId;
      continue;
    }
    const dow = weekdayOf(s.date);
    const ok = mgmt.filter((e) => engineAllows(issuesFor(e, s)));
    const usual = ok.filter((e) => e.standbyDays.includes(dow));
    const pool = usual.length ? usual : ok;
    if (!pool.length) continue;
    pool.sort((a, b) => (a.id === prev ? -1 : 0) - (b.id === prev ? -1 : 0) || sbCount.get(a.id)! - sbCount.get(b.id)! || rand() - 0.5);
    // Sun–Wed: the same person; Thu–Sat: a rotation.
    const pick = dow >= 4 ? [...pool].sort((a, b) => sbCount.get(a.id)! - sbCount.get(b.id)! || rand() - 0.5)[0] : pool[0];
    place(pick, s);
    sbCount.set(pick.id, sbCount.get(pick.id)! + 1);
    prev = pick.id;
  }

  // 2. young staff on their usual shifts (never nights)
  const daySlots = slots.filter((s) => s.shift === "morning" || s.shift === "evening");
  for (const e of emps.filter((x) => x.role === "young")) {
    const T = scaledTarget(e, month);
    const cands = daySlots
      .filter((s) => e.house === "both" || s.house === e.house)
      .map((s) => ({ s, d: deltaAdd(e, s) + rand() }))
      .sort((a, b) => a.d - b.d);
    for (const { s } of cands) {
      if (monthCount(e.id) >= T) break;
      if (engineAllows(issuesFor(e, s)) && deltaAdd(e, s) < 0) place(e, s);
    }
  }

  // 3. greedy fill of the standard, most constrained slot first
  const workers = emps.filter((e) => e.role === "staff" && !e.trainee);
  const workSlots = slots.filter((s) => s.shift !== "standby");
  const freedom = new Map(workSlots.map((s) => [s.key, workers.filter((e) => engineAllows(issuesFor(e, s))).length]));
  const order = [...workSlots].sort((a, b) => freedom.get(a.key)! / Math.max(1, a.need) - freedom.get(b.key)! / Math.max(1, b.need) || rand() - 0.5);
  const fillSlot = (s: Slot) => {
    while (countOf(s) < s.need) {
      let best: Employee | null = null;
      let bestD = Infinity;
      for (const e of workers) {
        if (!underCap(e) || !engineAllows(issuesFor(e, s))) continue;
        const d = deltaAdd(e, s) + rand() * 0.5;
        if (d < bestD) {
          bestD = d;
          best = e;
        }
      }
      if (!best) return;
      place(best, s);
    }
  };
  for (const s of order) fillSlot(s);

  // 4. annealing over the placements the engine made (kept ones never move)
  const movable = () => added.filter((a) => a.shift !== "standby" && empMap.get(a.empId)?.role === "staff" && !a.overlap);
  const iters = input.iterations ?? 14000;
  const slotOf = new Map(slots.map((s) => [s.key, s]));
  let temp = 6;
  const cool = Math.pow(0.02 / temp, 1 / iters);
  for (let i = 0; i < iters; i++, temp *= cool) {
    const mv = movable();
    if (!mv.length) break;
    const p = mv[Math.floor(rand() * mv.length)];
    const s = slotOf.get(keyOf(p))!;
    const X = empMap.get(p.empId)!;
    if (rand() < 0.6) {
      // replace X by Y in this seat
      const Y = workers[Math.floor(rand() * workers.length)];
      if (Y.id === X.id || !underCap(Y) || !engineAllows(issuesFor(Y, s))) continue;
      const xBefore = cost(X);
      const xAfter = cost(X, own.get(X.id)!.filter((a) => a !== p));
      const d = xAfter - xBefore + deltaAdd(Y, s);
      if (d < 0 || rand() < Math.exp(-d / temp)) {
        unplace(p);
        place(Y, s);
      }
    } else {
      // swap X(p in s) with Y(q in t)
      const q = mv[Math.floor(rand() * mv.length)];
      if (q === p || q.empId === p.empId) continue;
      const t = slotOf.get(keyOf(q))!;
      const Y = empMap.get(q.empId)!;
      const xList = own.get(X.id)!.filter((a) => a !== p);
      const yList = own.get(Y.id)!.filter((a) => a !== q);
      const ix = checkPlacement(X, t.date, t.shift, t.house, { settings, own: xList, constraints: consOf(X.id) });
      const iy = checkPlacement(Y, s.date, s.shift, s.house, { settings, own: yList, constraints: consOf(Y.id) });
      if (!engineAllows(ix) || !engineAllows(iy)) continue;
      const px: Assignment = { ...q, empId: X.id };
      const py: Assignment = { ...p, empId: Y.id };
      const d = cost(X, [...xList, px]) + cost(Y, [...yList, py]) - cost(X) - cost(Y);
      if (d < 0 || rand() < Math.exp(-d / temp)) {
        unplace(p);
        unplace(q);
        place(X, t);
        place(Y, s);
      }
    }
  }
  for (const s of order) fillSlot(s);

  // 5a. trainees on top of the standard
  for (const e of emps.filter((x) => x.role === "staff" && x.trainee)) {
    const T = scaledTarget(e, month);
    const cands = workSlots
      .filter((s) => s.shift !== "night" || !settings.rules.newNoNight || !e.isNew)
      .map((s) => ({ s, d: deltaAdd(e, s) + rand() }))
      .sort((a, b) => a.d - b.d);
    for (const { s } of cands) {
      if (monthCount(e.id) >= T) break;
      if (engineAllows(issuesFor(e, s)) && countOf(s) > 0) place(e, s, { overlap: true });
    }
  }

  // 5b. one backup per night
  const backups = new Map<string, number>();
  for (const s of slots.filter((x) => x.shift === "night")) {
    const crew = bySlot.get(s.key)!.filter((a) => !a.overlap);
    if (!crew.length || crew.some((a) => a.backup)) continue;
    const pick = [...crew].sort(
      (a, b) =>
        Number(empMap.get(b.empId)?.backup) - Number(empMap.get(a.empId)?.backup) || (backups.get(a.empId) ?? 0) - (backups.get(b.empId) ?? 0)
    )[0];
    if (added.includes(pick)) {
      pick.backup = true;
      backups.set(pick.empId, (backups.get(pick.empId) ?? 0) + 1);
    }
  }

  // 6. reasons for what stays empty
  const unfilled: Unfilled[] = [];
  for (const s of workSlots) {
    const missing = s.need - countOf(s);
    if (missing > 0) unfilled.push({ slotKey: s.key, date: s.date, shift: s.shift, house: s.house, missing, reason: emptyReason(s, workers, issuesFor, underCap) });
  }

  return { assignments: [...kept, ...added].sort(byOrder), unfilled, added: added.length };
}

function emptyReason(s: Slot, workers: Employee[], issuesFor: (e: Employee, s: Slot) => Issue[], underCap: (e: Employee) => boolean): string {
  const tally = new Map<string, number>();
  const bump = (k: string) => tally.set(k, (tally.get(k) ?? 0) + 1);
  for (const e of workers) {
    const is = issuesFor(e, s);
    const abs = is.find((i) => i.severity === "absolute");
    if (abs) {
      if (abs.rule === "constraint") bump("סימנו שלא יכולים");
      else if (abs.rule === "oneHousePerShift") bump("כבר במשמרת הזו");
      else bump("חסומים בכלל שהופעל");
      continue;
    }
    if (is.some((i) => i.rule === "submission")) {
      bump("לא הגישו את המשמרת");
      continue;
    }
    if (is.some((i) => i.rule === "adjacent" && i.severity === "warn")) {
      bump("צמודים ללילה או לערב");
      continue;
    }
    if (!underCap(e)) bump("הגיעו למכסה");
  }
  const parts = [...tally.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k}`);
  const where = s.house ? `${SHIFT_NAME[s.shift]} ${HOUSE_NAME[s.house as House]}` : SHIFT_NAME[s.shift];
  return parts.length ? `${where}: ${parts.join(", ")}` : `${where}: אין עובד פנוי`;
}

const ORDER = { morning: 0, evening: 1, night: 2, standby: 3 } as const;
export const byOrder = (a: Assignment, b: Assignment) =>
  a.date.localeCompare(b.date) || ORDER[a.shift] - ORDER[b.shift] || (a.house ?? "").localeCompare(b.house ?? "") || a.empId.localeCompare(b.empId);
