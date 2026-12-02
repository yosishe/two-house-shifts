import { useState } from "react";
import { addMonths, formatDDMM, ltr, HEBREW_WEEKDAY_NAMES, HEBREW_WEEKDAYS, hebrewWeekday, monthDates, monthLabel, weekdayOf } from "../domain/calendar";
import { hoursFor, hoursLabel } from "../domain/rules";
import { HOUSE_NAME, SHIFT_NAME } from "../domain/standard";
import type { Assignment } from "../domain/types";
import { cycleConstraint, LEVEL_MARK, LEVEL_NAME } from "./Constraints";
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
  const lead = weekdayOf(dates[0]);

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
            <div className="row" style={{ marginBottom: 8 }}>
              <h3 style={{ margin: 0 }}>אילוצים ל{monthLabel(planMonth)}</h3>
            </div>
            <div className="small muted" style={{ marginBottom: 8 }}>
              לחיצה על יום: {LEVEL_MARK.cannot} {LEVEL_NAME.cannot} ← {LEVEL_MARK.preferNot} {LEVEL_NAME.preferNot} ← {LEVEL_MARK.prefer} {LEVEL_NAME.prefer}
            </div>
            <div className="cal">
              {HEBREW_WEEKDAYS.map((d) => (
                <span key={d} className="h">
                  {d}
                </span>
              ))}
              {Array.from({ length: lead }, (_, i) => (
                <span key={`x${i}`} />
              ))}
              {dates.map((d) => {
                const c = state.constraints.find((x) => x.empId === empId && x.date === d);
                return (
                  <button
                    key={d}
                    className={c ? `mk-${c.level}` : ""}
                    onClick={() => update((s) => cycleConstraint(s, empId, d))}
                    aria-label={`${formatDDMM(d)}: ${c ? LEVEL_NAME[c.level] : "פנוי/ה"}`}
                  >
                    {c ? LEVEL_MARK[c.level] : Number(d.slice(8))}
                  </button>
                );
              })}
            </div>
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
