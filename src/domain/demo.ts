/** The demo state: pseudonymous employees with real patterns, invented constraints, December proposed by the engine. */
import seed from "../data/seed.json";
import { addMonths, monthDates } from "./calendar";
import { mulberry32, propose } from "./engine";
import { defaultHours, defaultRules } from "./rules";
import { defaultStandard } from "./standard";
import type { Assignment, Constraint, Employee, MonthKey, Settings, SwapRequest, WorkShift } from "./types";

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

export function seedEmployees(): Employee[] {
  return (seed.employees as unknown as Employee[]).map((e) => ({ ...e, active: true }));
}

/** Invented constraints: a few "cannot" and "prefer not" days per person, and some requests. */
export function demoConstraints(employees: Employee[], month: MonthKey, salt = 7): Constraint[] {
  const rand = mulberry32(salt + Number(month.replace("-", "")));
  const dates = monthDates(month);
  const out: Constraint[] = [];
  const kinds: (WorkShift | "day")[] = ["day", "day", "morning", "evening", "night"];
  for (const e of employees) {
    if (e.role === "mgmt") continue;
    // about one in ten has not submitted yet
    if (rand() < 0.1) continue;
    const n = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < n; i++) {
      const date = dates[Math.floor(rand() * dates.length)];
      const r = rand();
      const level = r < 0.55 ? "cannot" : r < 0.85 ? "preferNot" : "prefer";
      const shift = level === "prefer" ? (e.fixed[0]?.shift ?? "evening") : kinds[Math.floor(rand() * kinds.length)];
      if (out.some((c) => c.empId === e.id && c.date === date)) continue;
      out.push({ id: `c-${e.id}-${date}`, empId: e.id, date, shift: e.role === "young" && shift === "night" ? "day" : shift, level });
    }
  }
  return out;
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
