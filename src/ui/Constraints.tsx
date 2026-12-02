import { useState } from "react";
import { addDays, formatDDMM, HEBREW_WEEKDAY_NAMES, ltr, monthDates, monthOf, weekdayOf, weekKey } from "../domain/calendar";
import type { AppState } from "../domain/demo";
import type { Constraint, ConstraintLevel, Employee, ISODate, WorkShift } from "../domain/types";
import { Drawer, MonthNav } from "./common";
import { useStore } from "./store";

export const LEVEL_NAME: Record<ConstraintLevel, string> = { cannot: "לא יכול/ה", preferNot: "מעדיף/ה שלא", prefer: "מבקש/ת" };
export const LEVEL_MARK: Record<ConstraintLevel, string> = { cannot: "✕", preferNot: "–", prefer: "★" };
export const SHIFT_WORD: Record<WorkShift | "day", string> = { day: "כל היום", morning: "בוקר", evening: "ערב", night: "לילה" };
const LEVEL_CLASS: Record<ConstraintLevel, string> = { cannot: "lv-cannot", preferNot: "lv-preferNot", prefer: "lv-prefer" };
const NEXT: (ConstraintLevel | null)[] = [null, "cannot", "preferNot", "prefer"];

/** Cycles a whole-day constraint (used by the phone calendar): none → cannot → prefer not → prefer → none. */
export function cycleConstraint(s: AppState, empId: string, date: ISODate): AppState {
  const cur = s.constraints.find((c) => c.empId === empId && c.date === date);
  const level = NEXT[(NEXT.indexOf(cur?.level ?? null) + 1) % NEXT.length];
  const rest = s.constraints.filter((c) => c !== cur);
  if (!level) return { ...s, constraints: rest };
  const c: Constraint = { id: `c-${empId}-${date}`, empId, date, shift: cur?.shift ?? "day", level };
  return { ...s, constraints: [...rest, c] };
}

/** Adds or replaces one constraint (one per employee, date and shift). */
export function saveConstraint(s: AppState, c: Omit<Constraint, "id">, replacing?: string): AppState {
  const rest = s.constraints.filter((x) => x.id !== replacing && !(x.empId === c.empId && x.date === c.date && x.shift === c.shift));
  return { ...s, constraints: [...rest, { ...c, id: `c-${c.empId}-${c.date}-${c.shift}` }] };
}

/** Active employees who have not marked anything for the month. */
export function notSubmitted(s: AppState, month: string): Employee[] {
  const has = new Set(s.constraints.filter((c) => c.date.startsWith(month)).map((c) => c.empId));
  return s.employees.filter((e) => e.role !== "mgmt" && e.active !== false && !has.has(e.id)).sort((a, b) => a.name.localeCompare(b.name, "he"));
}

/** Lines a month cell shows before "+N". */
const MONTH_LINES = 3;

type Draft = { id?: string; empId: string; date: ISODate; shift: WorkShift | "day"; level: ConstraintLevel };

export function Constraints() {
  const { state, update, month, setMonth, empMap, toast } = useStore();
  const first = monthDates(month)[0];
  const [start, setStart] = useState<ISODate>(() => weekKey(monthOf(state.today) === month ? state.today : first));
  const [prefs, setPrefs] = useState(false);
  const [view, setView] = useState<"week" | "month">("week");
  const [showMissing, setShowMissing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);

  // keep the week inside the month the rest of the app is on
  const weekStart = monthOf(start) === month || monthOf(addDays(start, 6)) === month ? start : weekKey(first);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const moveWeek = (n: number) => {
    const next = addDays(weekStart, 7 * n);
    setStart(next);
    const m = monthOf(addDays(next, 3));
    if (m !== month) setMonth(m);
  };

  const shown = (c: Constraint) => prefs || c.level === "cannot";
  const weekList = state.constraints.filter((c) => days.includes(c.date) && shown(c));
  const unavailable = new Set(state.constraints.filter((c) => days.includes(c.date) && c.level === "cannot").map((c) => c.empId)).size;
  const missing = notSubmitted(state, month);
  const workers = state.employees.filter((e) => e.role !== "mgmt" && e.active !== false).sort((a, b) => a.name.localeCompare(b.name, "he"));

  const openNew = (date?: ISODate) => setDraft({ empId: workers[0]?.id ?? "", date: date ?? days.find((d) => d >= state.today) ?? days[0], shift: "day", level: "cannot" });
  const openEdit = (c: Constraint) => setDraft({ id: c.id, empId: c.empId, date: c.date, shift: c.shift, level: c.level });
  const save = () => {
    if (!draft) return;
    update((s) => saveConstraint(s, { empId: draft.empId, date: draft.date, shift: draft.shift, level: draft.level }, draft.id));
    toast(`נשמר: ${empMap.get(draft.empId)?.name} · ${LEVEL_NAME[draft.level]} · ${SHIFT_WORD[draft.shift]}`);
    setDraft(null);
  };
  const remove = () => {
    if (!draft?.id) return;
    update((s) => ({ ...s, constraints: s.constraints.filter((c) => c.id !== draft.id) }));
    toast("האילוץ נמחק");
    setDraft(null);
  };

  const Row = ({ c, showDate }: { c: Constraint; showDate?: boolean }) => (
    <button className={`crow ${LEVEL_CLASS[c.level]}`} onClick={() => openEdit(c)}>
      <b>{showDate ? `${HEBREW_WEEKDAY_NAMES[weekdayOf(c.date)]} ${formatDDMM(c.date)}` : empMap.get(c.empId)?.name}</b>
      <span>
        {LEVEL_NAME[c.level]} · {SHIFT_WORD[c.shift]}
      </span>
    </button>
  );

  return (
    <div className="wrap">
      <div className="head">
        <div>
          <div className="kick">מי לא זמין ומתי. "לא יכול/ה" מחייב את המנוע, השאר הוא העדפה. בחודש: אדום לא יכול/ה, כתום מעדיף/ה שלא, ירוק מבקש/ת.</div>
          <h1>אילוצים</h1>
        </div>
        <div className="row">
          <div className="seg2" role="tablist" aria-label="תצוגה">
            <button className={view === "week" ? "on" : ""} onClick={() => setView("week")} role="tab" aria-selected={view === "week"}>
              שבוע
            </button>
            <button className={view === "month" ? "on" : ""} onClick={() => setView("month")} role="tab" aria-selected={view === "month"}>
              חודש
            </button>
          </div>
          <button className="btn pri" onClick={() => openNew()}>
            הוספת אילוץ
          </button>
        </div>
      </div>

      <div className="card csum">
        {view === "month" && <MonthNav />}
        {view === "week" && (
          <div className="monthnav">
            <button className="btn sm" onClick={() => moveWeek(-1)} aria-label="השבוע הקודם">
              ›
            </button>
            <b>{ltr(`${formatDDMM(days[0])}–${formatDDMM(days[6])}`)}</b>
            <button className="btn sm" onClick={() => moveWeek(1)} aria-label="השבוע הבא">
              ‹
            </button>
          </div>
        )}
        <div className="small">
          {view === "week" && (
            <>
              <b>השבוע: {unavailable} לא זמינים</b> ·{" "}
            </>
          )}
          <button className="linkbtn" onClick={() => setShowMissing(!showMissing)} aria-expanded={showMissing}>
            {missing.length ? `${missing.length} עובדים עוד לא הגישו לחודש` : "כולם הגישו לחודש"}
          </button>
        </div>
        <span className="spacer" />
        <label className="chk">
          <input type="checkbox" checked={prefs} onChange={(e) => setPrefs(e.target.checked)} />
          הצג גם העדפות
        </label>
      </div>
      {showMissing && missing.length > 0 && (
        <div className="note">
          <b className="lbl">עוד לא הגישו</b>
          {missing.map((e) => e.name).join(" · ")}
        </div>
      )}

      {view === "week" ? (
        <div className="week7">
          {days.map((d) => {
            const list = weekList.filter((c) => c.date === d).sort((a, b) => a.level.localeCompare(b.level) || (empMap.get(a.empId)?.name ?? "").localeCompare(empMap.get(b.empId)?.name ?? "", "he"));
            const out = monthOf(d) !== month;
            return (
              <div key={d} className={`card dayc ${weekdayOf(d) >= 5 ? "we" : ""} ${out ? "out" : ""} ${d === state.today ? "today" : ""}`}>
                <div className="row">
                  <h3 style={{ margin: 0 }}>
                    {HEBREW_WEEKDAY_NAMES[weekdayOf(d)]} <span className="muted">{formatDDMM(d)}</span>
                  </h3>
                  <span className="spacer" />
                  <button className="btn ghost sm" onClick={() => openNew(d)} aria-label={`הוספת אילוץ ל-${formatDDMM(d)}`}>
                    +
                  </button>
                </div>
                {list.length ? list.map((c) => <Row key={c.id} c={c} />) : <div className="small muted">כולם זמינים</div>}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mcal" role="grid" aria-label="לוח חודשי">
          {HEBREW_WEEKDAY_NAMES.map((n) => (
            <div key={n} className="mh" role="columnheader">
              {n}
            </div>
          ))}
          {Array.from({ length: weekdayOf(first) }, (_, i) => (
            <div key={`x${i}`} className="mc empty" />
          ))}
          {monthDates(month).map((d) => {
            const list = state.constraints
              .filter((c) => c.date === d && shown(c))
              .sort((a, b) => a.level.localeCompare(b.level) || (empMap.get(a.empId)?.name ?? "").localeCompare(empMap.get(b.empId)?.name ?? "", "he"));
            const more = list.length - MONTH_LINES;
            return (
              <div key={d} className={`mc ${weekdayOf(d) >= 5 ? "we" : ""} ${d === state.today ? "today" : ""} ${list.length ? "" : "none"}`} role="gridcell">
                <div className="row">
                  <b>
                    {Number(d.slice(8))}
                    <span className="mday"> · {HEBREW_WEEKDAY_NAMES[weekdayOf(d)]}</span>
                  </b>
                  <span className="spacer" />
                  <button className="btn ghost sm" onClick={() => openNew(d)} aria-label={`הוספת אילוץ ל-${formatDDMM(d)}`}>
                    +
                  </button>
                </div>
                {list.slice(0, more > 0 ? MONTH_LINES - 1 : MONTH_LINES).map((c) => (
                  <button key={c.id} className={`mline ${LEVEL_CLASS[c.level]}`} onClick={() => openEdit(c)} title={`${empMap.get(c.empId)?.name} · ${LEVEL_NAME[c.level]} · ${SHIFT_WORD[c.shift]}`}>
                    {empMap.get(c.empId)?.name} · {SHIFT_WORD[c.shift]}
                  </button>
                ))}
                {more > 0 && (
                  <button className="mmore" onClick={() => { setStart(weekKey(d)); setView("week"); }}>
                    {ltr(`+${more + 1}`)}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {draft && (
        <Drawer title={draft.id ? "עריכת אילוץ" : "הוספת אילוץ"} onClose={() => setDraft(null)}>
          <label className="field">
            עובד/ת
            <select value={draft.empId} onChange={(e) => setDraft({ ...draft, empId: e.target.value })}>
              {workers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            יום
            <input type="date" value={draft.date} onChange={(e) => e.target.value && setDraft({ ...draft, date: e.target.value })} />
          </label>
          <div className="field">
            משמרת
            <div className="seg2 wide">
              {(["day", "morning", "evening", "night"] as const).map((k) => (
                <button
                  key={k}
                  className={draft.shift === k ? "on" : ""}
                  onClick={() => setDraft({ ...draft, shift: k })}
                  disabled={k === "night" && empMap.get(draft.empId)?.role === "young"}
                >
                  {SHIFT_WORD[k]}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            מה
            <div className="seg2 wide">
              {(["cannot", "preferNot", "prefer"] as const).map((k) => (
                <button key={k} className={draft.level === k ? `on ${LEVEL_CLASS[k]}` : ""} onClick={() => setDraft({ ...draft, level: k })}>
                  {LEVEL_NAME[k]}
                </button>
              ))}
            </div>
          </div>
          <div className="row">
            <button className="btn pri" onClick={save}>
              שמירה
            </button>
            {draft.id && (
              <button className="btn" onClick={remove}>
                מחיקה
              </button>
            )}
          </div>
        </Drawer>
      )}
    </div>
  );
}
