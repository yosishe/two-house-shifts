import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { addDays, monthDates } from "../domain/calendar";
import { buildDemo, DEMO_MONTH, type AppState } from "../domain/demo";
import type { Ctx } from "../domain/candidates";
import type { Assignment, Employee, MonthKey } from "../domain/types";

const KEY = "two-house-shifts:v1";

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as AppState;
      if (s.version === 1) return s;
    }
  } catch {
    /* fall back to the demo */
  }
  return buildDemo();
}

interface Store {
  state: AppState;
  update: (fn: (s: AppState) => AppState) => void;
  reset: () => void;
  month: MonthKey;
  setMonth: (m: MonthKey) => void;
  toast: (msg: string) => void;
  empMap: Map<string, Employee>;
}

const StoreCtx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(load);
  const [month, setMonth] = useState<MonthKey>(DEMO_MONTH);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(state));
  }, [state]);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 4200);
    return () => clearTimeout(t);
  }, [msg]);
  const update = useCallback((fn: (s: AppState) => AppState) => setState((s) => fn(s)), []);
  const reset = useCallback(() => {
    localStorage.removeItem(KEY);
    setState(buildDemo());
    setMonth(DEMO_MONTH);
  }, []);
  const empMap = useMemo(() => new Map(state.employees.map((e) => [e.id, e])), [state.employees]);
  const value = useMemo(() => ({ state, update, reset, month, setMonth, toast: setMsg, empMap }), [state, update, reset, month, empMap]);
  return (
    <StoreCtx.Provider value={value}>
      {children}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </StoreCtx.Provider>
  );
}

export function useStore(): Store {
  const s = useContext(StoreCtx);
  if (!s) throw new Error("no store");
  return s;
}

export function monthAssignments(state: AppState, month: MonthKey): Assignment[] {
  return state.schedules[month] ?? [];
}

/** The week before and after the month, for back-to-back and weekly checks. */
export function neighborAssignments(state: AppState, month: MonthKey): Assignment[] {
  const dates = monthDates(month);
  const from = addDays(dates[0], -7);
  const to = addDays(dates[dates.length - 1], 7);
  return Object.entries(state.schedules)
    .filter(([m]) => m !== month)
    .flatMap(([, list]) => list)
    .filter((a) => a.date >= from && a.date <= to);
}

export function useCtx(): Ctx {
  const { state, month } = useStore();
  return useMemo(
    () => ({
      month,
      settings: state.settings,
      employees: state.employees,
      constraints: state.constraints,
      assignments: [...monthAssignments(state, month), ...neighborAssignments(state, month)],
    }),
    [state, month]
  );
}

export function setMonthAssignments(s: AppState, month: MonthKey, list: Assignment[]): AppState {
  return { ...s, schedules: { ...s.schedules, [month]: list } };
}
