/** The demo state: pseudonymous employees with real patterns, invented constraints, December proposed by the engine. */
import seed from "../data/seed.json";
import { addMonths } from "./calendar";
import { propose, scaledTarget } from "./engine";
import { demoSubmissions } from "./submissions";
import { defaultHours, defaultRules } from "./rules";
import { defaultStandard } from "./standard";
import type { Assignment, Constraint, Employee, MonthKey, Settings, SwapRequest } from "./types";

export interface AppState {
  version: 1;
  settings: Settings;
  employees: Employee[];
  constraints: Constraint[];
  schedules: Record<MonthKey, Assignment[]>;
  swaps: SwapRequest[];
  /** "today" for the demo. */
  today: string;
}

export const DEMO_TODAY = "2026-12-03";
export const DEMO_MONTH: MonthKey = "2026-12";

export function defaultSettings(): Settings {
  return { standard: defaultStandard(), hours: defaultHours(), rules: defaultRules() };
}

/** The roster has no shift-lead mark in recent months, so the demo marks the most experienced staff (editable in the employees screen). */
export const DEMO_LEADS = 10;

export function seedEmployees(): Employee[] {
  const emps = (seed.employees as unknown as Employee[]).map((e) => ({ ...e, active: true, lead: false }));
  const leads = emps
    .filter((e) => e.role === "staff" && !e.isNew && !e.trainee)
    .sort((a, b) => scaledTarget(b, "2026-12") - scaledTarget(a, "2026-12") || a.id.localeCompare(b.id))
    .slice(0, DEMO_LEADS)
    .map((e) => e.id);
  return emps.map((e) => ({ ...e, lead: leads.includes(e.id) }));
}

/** Invented submissions and marks (see submissions.ts). Kept under the old name for the tests and callers. */
export function demoConstraints(employees: Employee[], month: MonthKey, salt = 7): Constraint[] {
  return demoSubmissions(employees, month, salt);
}

export function buildDemo(): AppState {
  const settings = defaultSettings();
  const employees = seedEmployees();
  const constraints = [...demoConstraints(employees, DEMO_MONTH), ...demoConstraints(employees, addMonths(DEMO_MONTH, 1))];
  const dec = propose({ month: DEMO_MONTH, settings, employees, constraints, current: [], mode: "fresh", seed: 3 });
  // two open seats left on purpose, so the dashboard and the swap screen have something to show
  const drop = dec.assignments.filter((a) => a.shift === "evening" && a.date === "2026-12-26" && a.house === "tavor" && !a.overlap && employees.find((e) => e.id === a.empId)?.role === "staff").slice(0, 1);
  const dropNight = dec.assignments.filter((a) => a.shift === "night" && a.date === "2026-12-25" && !a.backup).slice(0, 1);
  const gone = new Set([...drop, ...dropNight].map((a) => a.id));
  const assignments = dec.assignments.filter((a) => !gone.has(a.id));
  const swapFrom = assignments.find((a) => a.date === "2026-12-10" && a.shift === "night" && !a.backup);
  const swapFrom2 = assignments.find((a) => a.date === "2026-12-17" && a.shift === "evening" && a.house === "arbel");
  const swaps: SwapRequest[] = [swapFrom, swapFrom2]
    .filter((a): a is Assignment => !!a)
    .map((a, i) => ({ id: `s${i + 1}`, assignmentId: a.id, empId: a.empId, createdAt: DEMO_TODAY, status: "open" as const, note: i === 0 ? "אירוע משפחתי" : "בחינה בלימודים" }));
  return { version: 1, settings, employees, constraints, schedules: { [DEMO_MONTH]: assignments }, swaps, today: DEMO_TODAY };
}
