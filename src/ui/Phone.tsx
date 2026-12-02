import { useState } from "react";
import { addMonths, formatDDMM, ltr, HEBREW_WEEKDAY_NAMES, HEBREW_WEEKDAYS, hebrewWeekday, monthDates, monthLabel, weekdayOf } from "../domain/calendar";
import { hoursFor, hoursLabel } from "../domain/rules";
import { HOUSE_NAME, SHIFT_NAME } from "../domain/standard";
import type { Assignment, ConstraintLevel } from "../domain/types";

const CYCLE: (ConstraintLevel | null)[] = [null, "can", "prefer", "preferNot", "cannot"];
const nextMark = (m: ConstraintLevel | null) => CYCLE[(CYCLE.indexOf(m) + 1) % CYCLE.length];
import { markFor, setShiftMark, submittedCounts, WORK_SHIFTS } from "../domain/submissions";
import { LEVEL_CLASS, LEVEL_NAME } from "./Constraints";
import { useStore } from "./store";

type Tab = "shifts" | "cons" | "swaps";

export function Phone() {
  const { state, update, toast } = useStore();
  const workers = state.employees.filter((e) => e.role !== "mgmt" && e.active !== false).sort((a, b) => a.name.localeCompare(b.name, "he"));
  const [empId, setEmpId] = useState(() => {
    const busy = workers.find((e) => e.role === "staff" && !e.trainee && e.fixed.length > 1 && e.mix.night > 0.1);
    return (busy ?? workers[0]).id;
  });
  const [tab, setTab] = useState<Tab>("shifts");
  const emp = state.employees.find((e) => e.id === empId)!;
  const curMonth = state.today.slice(0, 7);
  const planMonth = addMonths(curMonth, 1);
  const mine = Object.values(state.schedules)
    .flat()
    .filter((a) => a.empId === empId && a.date >= state.today)
    .sort((a, b) => a.date.localeCompare(b.date) || order(a) - order(b));
  const next = mine[0];
  const reqs = state.swaps.filter((s) => s.empId === empId);
  const asked = new Set(reqs.filter((r) => r.status === "open").map((r) => r.assignmentId));
  const requestSwap = (a: Assignment) => {
    update((s) => ({ ...s, swaps: [...s.swaps, { id: `s${Date.now()}`, assignmentId: a.id, empId, createdAt: s.today, status: "open" }] }));
    toast("הבקשה נשלחה למנהלת");
  };
  const place = (a: Assignment) => (a.house ? `${SHIFT_NAME[a.shift]} · ${HOUSE_NAME[a.house]}` : a.shift === "night" ? "לילה · כל המרכז" : SHIFT_NAME[a.shift]);
  const hours = (a: Assignment) => {
    const h = hoursFor(state.settings, a.date, a.shift);
    return hoursLabel(state.settings, a) || ltr(`${h.start}–${h.end}`);
  };
  const dates = monthDates(planMonth);
  const sub = submittedCounts(state.constraints, empId, planMonth);

  return (
    <div className="phone-page">
      <div className="ctl">
        <a className="btn sm" href="#/">
          → למסך המנהלת
        </a>
        <label className="field" style={{ flexDirection: "row", alignItems: "center" }}>
          מציג כ:
          <select value={empId} onChange={(e) => setEmpId(e.target.value)}>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="phone">
        <div>
          <div className="small muted">שלום,</div>
          <h2>{emp.name}</h2>
        </div>
        {next ? (
          <div className="next">
            <div className="s">המשמרת הבאה</div>
            <div className="t">
              {place(next)}
              {next.backup ? " · גיבוי" : ""}
            </div>
            <div className="s">
              יום {HEBREW_WEEKDAY_NAMES[weekdayOf(next.date)]} {formatDDMM(next.date)} · {hours(next)}
            </div>
          </div>
        ) : (
          <div className="card small muted">אין משמרות קרובות.</div>
        )}
        <div className="seg" role="tablist">
          {(
            [
              ["shifts", "המשמרות הקרובות"],
              ["cons", "אילוצים"],
              ["swaps", "החלפות"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)} role="tab" aria-selected={tab === k}>
              {l}
            </button>
          ))}
        </div>

        {tab === "shifts" && (
          <div className="card">
            {mine.slice(0, 14).map((a) => (
              <div className="ph-sh" key={a.id}>
                <div>
                  <b>
                    {hebrewWeekday(a.date)}׳ {formatDDMM(a.date)}
                  </b>{" "}
                  · {place(a)}
                  <div className="small muted">
                    {hours(a)}
                    {a.backup ? " · גיבוי" : ""}
                    {a.overlap ? " · חפיפה" : ""}
                  </div>
                </div>
                {asked.has(a.id) ? (
                  <span className="pill p-warn">נשלחה בקשה</span>
                ) : (
                  <button className="btn sm" onClick={() => requestSwap(a)}>
                    בקש החלפה
                  </button>
                )}
              </div>
            ))}
            {mine.length === 0 && <div className="small muted">אין משמרות בסידור.</div>}
          </div>
        )}

        {tab === "cons" && (
          <div className="card">
            <h3 style={{ margin: "0 0 4px" }}>הגשה ל{monthLabel(planMonth)}</h3>
            <div className="small muted" style={{ marginBottom: 6 }}>
              לחיצה על משמרת מחליפה: יכול/ה ← מעדיף/ה ← מעדיף/ה שלא ← לא יכול/ה ← ריק.
            </div>
            <div className="small" style={{ marginBottom: 10 }}>
              <b>הגשת {sub.total} משמרות:</b> בוקר אמצ״ש {sub.morning} · ערב אמצ״ש {sub.evening} · לילה אמצ״ש {sub.night} · סופ״ש {sub.weekend}
            </div>
            {dates.map((d) => (
              <div key={d} className={`subday ${weekdayOf(d) >= 5 ? "we" : ""}`}>
                <b>
                  {HEBREW_WEEKDAYS[weekdayOf(d)]}׳ {formatDDMM(d)}
                </b>
                <div className="subbtns">
                  {WORK_SHIFTS.map((sh) => {
                    const m = markFor(state.constraints, empId, d, sh);
                    const off = sh === "night" && emp.role === "young";
                    return (
                      <button
                        key={sh}
                        className={m ? LEVEL_CLASS[m] : ""}
                        disabled={off}
                        onClick={() => update((s) => ({ ...s, constraints: setShiftMark(s.constraints, empId, d, sh, nextMark(m)) }))}
                        aria-label={`${formatDDMM(d)} ${SHIFT_NAME[sh]}: ${m ? LEVEL_NAME[m] : "לא הוגש"}`}
                      >
                        <span>{SHIFT_NAME[sh]}</span>
                        <small>{off ? "—" : m ? LEVEL_NAME[m] : "לא הוגש"}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "swaps" && (
          <div className="card">
            {reqs.length === 0 && <div className="small muted">לא ביקשת החלפות. אפשר לבקש מהרשימה "המשמרות הקרובות".</div>}
            {reqs.map((r) => {
              const a = Object.values(state.schedules)
                .flat()
                .find((x) => x.id === r.assignmentId);
              return (
                <div className="ph-sh" key={r.id}>
                  <div>
                    {a ? `${hebrewWeekday(a.date)}׳ ${formatDDMM(a.date)} · ${place(a)}` : "משמרת שהוחלפה"}
                    {r.note && <div className="small muted">{r.note}</div>}
                  </div>
                  <span className={`pill ${r.status === "open" ? "p-warn" : r.status === "done" ? "p-ok" : "p-mut"}`}>
                    {r.status === "open" ? "ממתינה" : r.status === "done" ? "אושרה" : "נדחתה"}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

const order = (a: Assignment) => ({ morning: 0, evening: 1, night: 2, standby: 3 })[a.shift];
