import { formatDDMM, hebrewWeekday, monthDates, weekdayOf } from "../domain/calendar";
import type { AppState } from "../domain/demo";
import type { Constraint, ConstraintLevel, ISODate } from "../domain/types";
import { Head, MonthNav } from "./common";
import { useStore } from "./store";

export const LEVEL_NAME: Record<ConstraintLevel, string> = { cannot: "לא יכול/ה", preferNot: "מעדיף/ה שלא", prefer: "מבקש/ת" };
export const LEVEL_MARK: Record<ConstraintLevel, string> = { cannot: "✕", preferNot: "–", prefer: "★" };
const SHIFT_MARK = { day: "", morning: "ב", evening: "ע", night: "ל" } as const;
const NEXT: (ConstraintLevel | null)[] = [null, "cannot", "preferNot", "prefer"];

/** Cycles a whole-day constraint: none → cannot → prefer not → prefer → none. */
export function cycleConstraint(s: AppState, empId: string, date: ISODate): AppState {
  const cur = s.constraints.find((c) => c.empId === empId && c.date === date);
  const level = NEXT[(NEXT.indexOf(cur?.level ?? null) + 1) % NEXT.length];
  const rest = s.constraints.filter((c) => c !== cur);
  if (!level) return { ...s, constraints: rest };
  const c: Constraint = { id: `c-${empId}-${date}`, empId, date, shift: cur?.shift ?? "day", level };
  return { ...s, constraints: [...rest, c] };
}

export function Constraints() {
  const { state, update, month } = useStore();
  const dates = monthDates(month);
  const emps = state.employees.filter((e) => e.role !== "mgmt" && e.active !== false).sort((a, b) => a.name.localeCompare(b.name, "he"));
  const mine = state.constraints.filter((c) => c.date.startsWith(month));
  const count = (l: ConstraintLevel) => mine.filter((c) => c.level === l).length;
  return (
    <div className="wrap">
      <Head kick="לחיצה על תא: לא יכול/ה ← מעדיף/ה שלא ← מבקש/ת ← ריק. העובדים מסמנים גם מהטלפון." title="אילוצים">
        <MonthNav />
      </Head>
      <div className="row">
        <span className="pill p-bad">
          {LEVEL_MARK.cannot} {LEVEL_NAME.cannot} · {count("cannot")}
        </span>
        <span className="pill p-warn">
          {LEVEL_MARK.preferNot} {LEVEL_NAME.preferNot} · {count("preferNot")}
        </span>
        <span className="pill p-ok">
          {LEVEL_MARK.prefer} {LEVEL_NAME.prefer} · {count("prefer")}
        </span>
        <span className="small muted">אות ליד הסימן: רק לבוקר (ב), ערב (ע) או לילה (ל). "לא יכול/ה" מחייב את המנוע, השאר הוא העדפה.</span>
      </div>
      <div className="tbl-wrap">
        <table className="cgrid">
          <thead>
            <tr>
              <th className="nm">עובד/ת</th>
              {dates.map((d) => (
                <th key={d} className={weekdayOf(d) >= 5 ? "we" : ""}>
                  {hebrewWeekday(d)}
                  <div>{Number(d.slice(8))}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {emps.map((e) => (
              <tr key={e.id}>
                <td className="nm">{e.name}</td>
                {dates.map((d) => {
                  const c = mine.find((x) => x.empId === e.id && x.date === d);
                  return (
                    <td key={d} className={weekdayOf(d) >= 5 ? "we" : ""}>
                      <button
                        className={c ? `mk-${c.level}` : ""}
                        onClick={() => update((s) => cycleConstraint(s, e.id, d))}
                        aria-label={`${e.name} ${formatDDMM(d)}: ${c ? LEVEL_NAME[c.level] : "אין אילוץ"}`}
                        title={c ? `${LEVEL_NAME[c.level]}${c.shift !== "day" ? ` (${SHIFT_MARK[c.shift]})` : ""}` : undefined}
                      >
                        {c ? `${LEVEL_MARK[c.level]}${SHIFT_MARK[c.shift]}` : ""}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
