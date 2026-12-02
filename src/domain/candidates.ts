/**
 * Who could take a seat, and why (modelled on the shift-system candidate evaluation, R3):
 * every active employee is evaluated for the seat; the ones an absolute rule blocks are only counted,
 * the rest are ranked by how well the seat fits their own pattern, each with short Hebrew reasons.
 */
import { weekdayOf, weekendKey } from "./calendar";
import { employeeCost, engineAllows, scaledTarget } from "./engine";
import { checkPlacement, type Issue } from "./rules";
import { HOUSE_NAME, SHIFT_NAME } from "./standard";
import type { Assignment, Constraint, Employee, House, ISODate, MonthKey, Settings, ShiftKind, WorkShift } from "./types";

export type Verdict = "good" | "warn";

export interface Candidate {
  emp: Employee;
  verdict: Verdict;
  /** Lower = better fit. */
  score: number;
  /** Clean and in the person's own pattern (the shift kind is a big part of their month, the house is theirs). */
  fit: boolean;
  pros: string[];
  cons: string[];
}

export interface CandidateList {
  candidates: Candidate[];
  blocked: number;
  blockedBy: Record<string, number>;
}

export interface SeatQuery {
  date: ISODate;
  shift: ShiftKind;
  house: House | null;
  /** The placement being replaced, if any. */
  replacing?: Assignment;
}

export interface Ctx {
  month: MonthKey;
  settings: Settings;
  employees: Employee[];
  constraints: Constraint[];
  /** All assignments the checks should see (this month and its neighbours). */
  assignments: Assignment[];
}

const KIND: Record<WorkShift, string> = { morning: "בבקרים", evening: "בערבים", night: "בלילות" };

export function candidatesFor(q: SeatQuery, ctx: Ctx): CandidateList {
  const { settings, constraints, month } = ctx;
  const out: Candidate[] = [];
  const blockedBy: Record<string, number> = {};
  let blocked = 0;
  const byEmp = groupByEmp(ctx);
  for (const emp of ctx.employees) {
    if (emp.active === false) continue;
    if (q.replacing && emp.id === q.replacing.empId) continue;
    if ((q.shift === "standby") !== (emp.role === "mgmt")) continue;
    const own = (byEmp.get(emp.id) ?? []).filter((a) => a !== q.replacing && a.id !== q.replacing?.id);
    const cons = constraints.filter((c) => c.empId === emp.id);
    const issues = checkPlacement(emp, q.date, q.shift, q.house, { settings, own, constraints: cons });
    const abs = issues.find((i) => i.severity === "absolute");
    if (abs) {
      blocked++;
      blockedBy[abs.message] = (blockedBy[abs.message] ?? 0) + 1;
      continue;
    }
    const probe: Assignment = { id: "probe", date: q.date, shift: q.shift, house: q.house, empId: emp.id };
    const delta = employeeCost(emp, [...own, probe], month, settings, cons) - employeeCost(emp, own, month, settings, cons);
    const { pros, cons: minus } = reasons(emp, q, own, issues, month, constraints);
    const verdict: Verdict = engineAllows(issues) && !issues.some((i) => i.severity === "warn") && minus.length === 0 ? "good" : "warn";
    const fit =
      verdict === "good" && (q.shift === "standby" || (emp.mix[q.shift as WorkShift] >= FIT_SHARE && (!q.house || emp.house === "both" || emp.house === q.house)));
    out.push({ emp, verdict, fit, score: delta, pros, cons: minus });
  }
  out.sort((a, b) => (a.verdict === b.verdict ? 0 : a.verdict === "good" ? -1 : 1) || a.score - b.score);
  return { candidates: out, blocked, blockedBy };
}

const groupCache = new WeakMap<Assignment[], Map<string, Assignment[]>>();
function groupByEmp(ctx: Ctx): Map<string, Assignment[]> {
  const hit = groupCache.get(ctx.assignments);
  if (hit) return hit;
  const m = new Map<string, Assignment[]>();
  for (const a of ctx.assignments) {
    const l = m.get(a.empId);
    if (l) l.push(a);
    else m.set(a.empId, [a]);
  }
  groupCache.set(ctx.assignments, m);
  return m;
}

function reasons(emp: Employee, q: SeatQuery, own: Assignment[], issues: Issue[], month: MonthKey, constraints: Constraint[]) {
  const pros: string[] = [];
  const cons: string[] = [];
  const mine = own.filter((a) => a.shift !== "standby" && a.date.startsWith(month));
  if (q.shift === "standby") {
    if (emp.standbyDays.includes(weekdayOf(q.date))) pros.push("כונן/ת בדרך כלל ביום הזה");
    return { pros, cons: issues.filter((i) => i.severity !== "info").map((i) => i.message) };
  }
  const s = q.shift as WorkShift;
  if (constraints.some((c) => c.empId === emp.id && c.date === q.date && c.level === "prefer" && (c.shift === "day" || c.shift === s))) pros.push("ביקש/ה את המשמרת");
  if (emp.fixed.some((f) => f.dow === weekdayOf(q.date) && f.shift === s)) pros.push("יום קבוע שלו/ה");
  if (emp.mix[s] >= 0.4) pros.push(`עובד/ת בעיקר ${KIND[s]}`);
  if (q.house && emp.house === q.house) pros.push(`הבית הקבוע: ${HOUSE_NAME[q.house]}`);
  const T = scaledTarget(emp, month);
  const n = mine.length;
  if (n < T) pros.push(`${n} מתוך ${T} משמרות החודש`);
  else if (n >= T + 2) cons.push(`כבר ${n} משמרות, בדרך כלל ${T}`);
  if (s === "night" && emp.backup) pros.push("עושה גם גיבוי");
  if (s === "night" && emp.mix.night < 0.1) cons.push("כמעט לא עושה לילות");
  if (q.house && emp.house !== "both" && emp.house !== q.house) cons.push(`בדרך כלל ב${HOUSE_NAME[emp.house as House]}`);
  const we = weekendKey(q.date);
  if (we) {
    const wks = new Set(mine.map((a) => weekendKey(a.date)).filter(Boolean));
    if (!wks.has(we) && wks.size >= Math.ceil(emp.weekendsPerMonth) + 1) cons.push(`כבר ${wks.size} סופי שבוע`);
  }
  if (s === "night") {
    const nights = mine.filter((a) => a.shift === "night").length;
    if (nights >= Math.ceil(emp.nightsPerMonth) + 1) cons.push(`כבר ${nights} לילות`);
  }
  for (const i of issues) if (i.severity !== "absolute") (i.severity === "info" ? pros : cons).push(i.message);
  if (!pros.length) pros.push("פנוי/ה, בלי אילוץ ביום הזה");
  return { pros: pros.slice(0, 4), cons };
}

/** A seat is hard to swap when at most this many employees fit it cleanly and in their own pattern. */
export const HARD_TO_SWAP = 2;
/** The shift kind must be at least this share of the person's month to count as "their" shift. */
export const FIT_SHARE = 0.3;

export function isHardToSwap(a: Assignment, ctx: Ctx): boolean {
  const list = candidatesFor({ date: a.date, shift: a.shift, house: a.house, replacing: a }, ctx);
  return list.candidates.filter((c) => c.fit).length <= HARD_TO_SWAP;
}

export function shiftTitle(shift: ShiftKind, house: House | null): string {
  return house ? `${SHIFT_NAME[shift]} · ${HOUSE_NAME[house]}` : SHIFT_NAME[shift];
}
