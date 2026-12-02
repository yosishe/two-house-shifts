import { useEffect, useMemo, useState } from "react";
import { addDays, formatDDMM, HEBREW_WEEKDAY_NAMES, ltr, monthDates, monthOf, weekdayOf, weekKey } from "../domain/calendar";
import { assignmentId, byOrder, scaledTarget } from "../domain/engine";
import type { AppState } from "../domain/demo";
import { checkPlacement } from "../domain/rules";
import { counts, HOUSE_NAME, needFor, SHIFT_NAME } from "../domain/standard";
import { assignedCounts, hasSubmitted, markFor, setShiftMark, submittedCounts, type Counts } from "../domain/submissions";
import type { Assignment, Constraint, ConstraintLevel, Employee, House, ISODate, WorkShift } from "../domain/types";
import { Drawer, MonthNav } from "./common";
import { monthAssignments, setMonthAssignments, useStore } from "./store";

export const LEVEL_NAME: Record<ConstraintLevel, string> = { can: "יכול/ה", prefer: "מעדיף/ה", preferNot: "מעדיף/ה שלא", cannot: "לא יכול/ה" };
export const SHIFT_WORD: Record<WorkShift | "day", string> = { day: "כל היום", morning: "בוקר", evening: "ערב", night: "לילה" };
export const LEVEL_CLASS: Record<ConstraintLevel, string> = { can: "lv-can", prefer: "lv-prefer", preferNot: "lv-preferNot", cannot: "lv-cannot" };

/** Adds or replaces one constraint (one per employee, day and shift). */
export function saveConstraint(s: AppState, c: Omit<Constraint, "id">, replacing?: string): AppState {
  const rest = s.constraints.filter((x) => x.id !== replacing && !(x.empId === c.empId && x.date === c.date && x.shift === c.shift));
  return { ...s, constraints: [...rest, { ...c, id: `c-${c.empId}-${c.date}-${c.shift}` }] };
}

/** Active employees who have not submitted any shift for the month. */
export function notSubmitted(s: AppState, month: string): Employee[] {
  return s.employees
    .filter((e) => e.role !== "mgmt" && e.active !== false && !hasSubmitted(s.constraints, e.id, month))
    .sort((a, b) => a.name.localeCompare(b.name, "he"));
}

const ROWS: { house: House | null; shift: WorkShift }[] = [
  { house: "arbel", shift: "morning" },
  { house: "arbel", shift: "evening" },
  { house: "tavor", shift: "morning" },
  { house: "tavor", shift: "evening" },
  { house: null, shift: "night" },
];
const SECTIONS: { title: string; rows: typeof ROWS }[] = [
  { title: HOUSE_NAME.arbel, rows: ROWS.slice(0, 2) },
  { title: HOUSE_NAME.tavor, rows: ROWS.slice(2, 4) },
  { title: "לילה · כל המרכז", rows: ROWS.slice(4) },
];
const RANK: Record<ConstraintLevel, number> = { prefer: 0, can: 1, preferNot: 2, cannot: 3 };
const SHOWN = 6;

type Target = { empId: string; date: ISODate; shift: WorkShift; house: House | null; assigned?: Assignment };
type Draft = { id?: string; empId: string; date: ISODate; shift: WorkShift | "day"; level: ConstraintLevel };

function useNarrow(px = 860) {
  const q = `(max-width:${px}px)`;
  const [n, setN] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setN(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [q]);
  return n;
}

export function Constraints() {
  const { state, update, month, setMonth, empMap, toast } = useStore();
  const narrow = useNarrow();
  const first = monthDates(month)[0];
  const [start, setStart] = useState<ISODate>(() => weekKey(monthOf(state.today) === month ? state.today : first));
  const [view, setView] = useState<"board" | "month">("board");
  const [leadsOnly, setLeadsOnly] = useState(false);
  const [showPreferNot, setShowPreferNot] = useState(false);
  const [prefs, setPrefs] = useState(false);
  const [table, setTable] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const weekStart = monthOf(start) === month || monthOf(addDays(start, 6)) === month ? start : weekKey(first);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const moveWeek = (n: number) => {
    const next = addDays(weekStart, 7 * n);
    setStart(next);
    const m = monthOf(addDays(next, 3));
    if (m !== month) setMonth(m);
  };

  const all = useMemo(() => Object.values(state.schedules).flat(), [state.schedules]);
  const bySlot = useMemo(() => {
    const m = new Map<string, Assignment[]>();
    for (const a of all) {
      const k = `${a.date}|${a.shift}|${a.house ?? "all"}`;
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return m;
  }, [all]);
  const byEmp = useMemo(() => {
    const m = new Map<string, Assignment[]>();
    for (const a of all) m.set(a.empId, [...(m.get(a.empId) ?? []), a]);
    return m;
  }, [all]);
  const workers = useMemo(
    () => state.employees.filter((e) => e.role !== "mgmt" && e.active !== false).sort((a, b) => Number(!!b.lead) - Number(!!a.lead) || a.name.localeCompare(b.name, "he")),
    [state.employees]
  );
  const missing = notSubmitted(state, month);

  const holes = days
    .filter((d) => monthOf(d) === month)
    .flatMap((d) => ROWS.map((r) => ({ d, r })))
    .reduce((n, { d, r }) => {
      const here = bySlot.get(`${d}|${r.shift}|${r.house ?? "all"}`) ?? [];
      return n + Math.max(0, needFor(state.settings, d, r.shift, r.house) - here.filter((a) => counts(a, empMap.get(a.empId), state.settings)).length);
    }, 0);

  /** Everyone who submitted this shift (or the leads only), best first; never someone already in this shift, or blocked by a rule. */
  const candidates = (date: ISODate, shift: WorkShift, house: House | null) => {
    const busy = new Set(all.filter((a) => a.date === date && a.shift === shift).map((a) => a.empId));
    const out: { e: Employee; mark: ConstraintLevel }[] = [];
    for (const e of workers) {
      if (busy.has(e.id) || (leadsOnly && !e.lead)) continue;
      const mark = markFor(state.constraints, e.id, date, shift);
      if (!mark || mark === "cannot" || (mark === "preferNot" && !showPreferNot)) continue;
      const issues = checkPlacement(e, date, shift, house, { settings: state.settings, own: byEmp.get(e.id) ?? [], constraints: state.constraints });
      if (issues.some((i) => i.severity === "absolute")) continue;
      out.push({ e, mark });
    }
    const load = (e: Employee) =>
      (byEmp.get(e.id) ?? []).filter((a) => a.date.startsWith(monthOf(date)) && a.shift !== "standby").length / Math.max(1, scaledTarget(e, monthOf(date)));
    return out.sort((a, b) => RANK[a.mark] - RANK[b.mark] || Number(!!b.e.lead) - Number(!!a.e.lead) || load(a.e) - load(b.e));
  };

  const assign = (t: Target) => {
    const m = monthOf(t.date);
    const a: Assignment = { id: assignmentId(t.date, t.shift, t.empId), date: t.date, shift: t.shift, house: t.house, empId: t.empId, manual: true };
    update((s) => setMonthAssignments(s, m, [...monthAssignments(s, m).filter((x) => x.id !== a.id), a].sort(byOrder)));
    toast(`${empMap.get(t.empId)?.name} שובץ/ה: ${SHIFT_NAME[t.shift]}${t.house ? ` ${HOUSE_NAME[t.house]}` : ""} ${formatDDMM(t.date)}`);
    setTarget(null);
  };
  const unassign = (a: Assignment) => {
    const m = monthOf(a.date);
    update((s) => setMonthAssignments(s, m, monthAssignments(s, m).filter((x) => x.id !== a.id)));
    toast(`${empMap.get(a.empId)?.name} הוסר/ה מהמשמרת`);
    setTarget(null);
  };
  const clearPreferNot = (t: Target) => {
    update((s) => ({ ...s, constraints: setShiftMark(s.constraints, t.empId, t.date, t.shift, "can") }));
    toast(`הסימון "מעדיף/ה שלא" של ${empMap.get(t.empId)?.name} בוטל`);
  };

  const cell = (date: ISODate, shift: WorkShift, house: House | null) => {
    const out = monthOf(date) !== month;
    const here = bySlot.get(`${date}|${shift}|${house ?? "all"}`) ?? [];
    const need = needFor(state.settings, date, shift, house);
    const have = here.filter((a) => counts(a, empMap.get(a.empId), state.settings)).length;
    const hasLead = here.some((a) => empMap.get(a.empId)?.lead);
    const key = `${date}|${shift}|${house}`;
    const list = out ? [] : candidates(date, shift, house);
    const more = open.has(key) ? 0 : Math.max(0, list.length - SHOWN);
    return (
      <div className={`slot ${out ? "out" : ""}`}>
        {out ? (
          <div className="small muted">לא בחודש הזה</div>
        ) : (
        <div className="slot-h">
          <span className={`cnt ${have < need ? "c-miss" : have > need ? "c-over" : "c-ok"}`} title="משובצים מתוך התקן">
            {have}/{need}
          </span>
          {here.length > 0 && <span className={`pill ${hasLead ? "p-ok" : "p-warn"}`}>{hasLead ? "יש אחמ״ש" : "אין אחמ״ש"}</span>}
        </div>
        )}
        {!out && here.map((a) => {
          const e = empMap.get(a.empId);
          return (
            <button key={a.id} className="who in" onClick={() => setTarget({ empId: a.empId, date, shift, house, assigned: a })}>
              <span className="nm">{e?.name}</span>
              {e?.lead && <span className="tg lead">אחמ״ש</span>}
              {a.overlap && <span className="tg ovl">חפיפה</span>}
            </button>
          );
        })}
        {list.slice(0, list.length - more).map(({ e, mark }) => (
          <button key={e.id} className={`who ${LEVEL_CLASS[mark]}`} onClick={() => setTarget({ empId: e.id, date, shift, house })}>
            <span className="nm">{e.name}</span>
            {e.lead && <span className="tg lead">אחמ״ש</span>}
            {mark !== "can" && <span className="mk">{LEVEL_NAME[mark]}</span>}
          </button>
        ))}
        {more > 0 && (
          <button className="mmore" onClick={() => setOpen(new Set(open).add(key))}>
            ועוד {more}
          </button>
        )}
        {!out && !here.length && !list.length && <div className="small muted">אף אחד לא הגיש</div>}
      </div>
    );
  };

  const t = target;
  const te = t ? empMap.get(t.empId) : undefined;
  const tMark = t ? markFor(state.constraints, t.empId, t.date, t.shift) : null;
  const tIssues =
    t && te && !t.assigned
      ? checkPlacement(te, t.date, t.shift, t.house, { settings: state.settings, own: byEmp.get(te.id) ?? [], constraints: state.constraints }).filter((i) => i.severity !== "absolute")
      : [];

  return (
    <div className="wrap">
      <div className="head">
        <div>
          <div className="kick">לכל שבוע: בכל משמרת כמה צריך, מי משובץ, ומי הגיש שהוא יכול. לחיצה על שם: ההגשות שלו החודש, ושיבוץ.</div>
          <h1>אילוצים והגשות</h1>
        </div>
        <div className="row">
          <div className="seg2" role="tablist" aria-label="תצוגה">
            <button className={view === "board" ? "on" : ""} onClick={() => setView("board")} role="tab" aria-selected={view === "board"}>
              שבוע לפי משמרות
            </button>
            <button className={view === "month" ? "on" : ""} onClick={() => setView("month")} role="tab" aria-selected={view === "month"}>
              חודש
            </button>
          </div>
          <button className="btn" onClick={() => setDraft({ empId: workers[0]?.id ?? "", date: days.find((d) => d >= state.today) ?? days[0], shift: "day", level: "cannot" })}>
            הוספת אילוץ
          </button>
        </div>
      </div>

      <div className="card csum">
        {view === "month" ? (
          <MonthNav />
        ) : (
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
          {view === "board" && (
            <>
              <b>{holes ? `השבוע חסרים ${holes} מקומות בתקן` : "השבוע התקן מלא"}</b> ·{" "}
            </>
          )}
          <button className="linkbtn" onClick={() => setShowMissing(!showMissing)} aria-expanded={showMissing}>
            {missing.length ? `${missing.length} עוד לא הגישו לחודש` : "כולם הגישו לחודש"}
          </button>
        </div>
        <span className="spacer" />
        {view === "board" ? (
          <>
            <label className="chk">
              <input type="checkbox" checked={leadsOnly} onChange={(e) => setLeadsOnly(e.target.checked)} />
              רק אחראי משמרת
            </label>
            <label className="chk">
              <input type="checkbox" checked={showPreferNot} onChange={(e) => setShowPreferNot(e.target.checked)} />
              הצג גם מי שמעדיף שלא
            </label>
            <button className={`btn sm ${table ? "pri" : ""}`} onClick={() => setTable(!table)} aria-expanded={table}>
              הגשות לפי מדריך
            </button>
          </>
        ) : (
          <label className="chk">
            <input type="checkbox" checked={prefs} onChange={(e) => setPrefs(e.target.checked)} />
            הצג גם העדפות
          </label>
        )}
      </div>
      {showMissing && missing.length > 0 && (
        <div className="note">
          <b className="lbl">עוד לא הגישו</b>
          {missing.map((e) => e.name).join(" · ")}
        </div>
      )}

      {view === "board" && table && <SubmitTable workers={leadsOnly ? workers.filter((w) => w.lead) : workers} month={month} cons={state.constraints} list={all} />}

      {view === "board" &&
        (narrow ? (
          <div className="grid">
            {days
              .filter((d) => monthOf(d) === month)
              .map((d) => (
                <div key={d} className={`card dayb ${d === state.today ? "today" : ""}`}>
                  <h3>
                    {HEBREW_WEEKDAY_NAMES[weekdayOf(d)]} <span className="muted">{formatDDMM(d)}</span>
                  </h3>
                  {ROWS.map((r) => (
                    <div key={r.shift + r.house} className="dayb-row">
                      <div className="dayb-l">{r.house ? `${HOUSE_NAME[r.house]} · ${SHIFT_NAME[r.shift]}` : "לילה · כל המרכז"}</div>
                      {cell(d, r.shift, r.house)}
                    </div>
                  ))}
                </div>
              ))}
          </div>
        ) : (
          <div className="tbl-wrap">
            <table className="board">
              <thead>
                <tr>
                  <th />
                  {days.map((d) => (
                    <th key={d} className={`num ${weekdayOf(d) >= 5 ? "we" : ""} ${d === state.today ? "today" : ""}`}>
                      {HEBREW_WEEKDAY_NAMES[weekdayOf(d)]}
                      <div className="small">{formatDDMM(d)}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              {SECTIONS.map((sec) => (
                <tbody key={sec.title}>
                  <tr className="hsec">
                    <th colSpan={8}>{sec.title}</th>
                  </tr>
                  {sec.rows.map((r) => (
                    <tr key={r.shift + r.house}>
                      <th className="rl">{SHIFT_NAME[r.shift]}</th>
                      {days.map((d) => (
                        <td key={d} className={`${r.house === "arbel" ? "ua" : r.house === "tavor" ? "ut" : "un"} ${weekdayOf(d) >= 5 ? "we" : ""}`}>
                          {cell(d, r.shift, r.house)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        ))}

      {view === "board" && (
        <div className="legend">
          <span className="who in">משובץ/ת</span>
          <span className="who lv-prefer">
            <span className="nm">שם</span>
            <span className="mk">מעדיף/ה</span>
          </span>
          <span className="who lv-can">יכול/ה</span>
          <span className="who lv-preferNot">
            <span className="nm">שם</span>
            <span className="mk">מעדיף/ה שלא</span>
          </span>
          <span>מי שסימן "לא יכול/ה" לא מופיע.</span>
        </div>
      )}

      {view === "month" && (
        <MonthCalendar
          prefs={prefs}
          onEdit={(c) => setDraft({ id: c.id, empId: c.empId, date: c.date, shift: c.shift, level: c.level })}
          onWeek={(d) => {
            setStart(weekKey(d));
            setView("board");
          }}
        />
      )}

      {t && te && (
        <Drawer
          title={te.name}
          sub={`${SHIFT_NAME[t.shift]}${t.house ? ` · ${HOUSE_NAME[t.house]}` : " · כל המרכז"} · יום ${HEBREW_WEEKDAY_NAMES[weekdayOf(t.date)]} ${formatDDMM(t.date)}`}
          onClose={() => setTarget(null)}
        >
          <div className="chips">
            {te.lead && <span className="pill p-brand">אחראי/ת משמרת</span>}
            {t.assigned ? <span className="pill p-ok">משובץ/ת במשמרת</span> : tMark && <span className={`pill ${tMark === "preferNot" ? "p-warn" : "p-ok"}`}>{LEVEL_NAME[tMark]}</span>}
            {te.role === "young" && <span className="pill p-mut">צוות צעיר</span>}
          </div>
          <CountsCard e={te} month={monthOf(t.date)} cons={state.constraints} list={all} />
          {tIssues.length > 0 && (
            <div className="why">
              {tIssues.map((i) => (
                <span key={i.message} className="c">
                  {i.message}
                </span>
              ))}
            </div>
          )}
          <div className="row">
            {t.assigned ? (
              <button className="btn" onClick={() => unassign(t.assigned!)}>
                הסר מהמשמרת
              </button>
            ) : (
              <button className="btn pri" onClick={() => assign(t)}>
                שבץ ל{SHIFT_NAME[t.shift]}
                {t.house ? ` ב${HOUSE_NAME[t.house]}` : ""}
              </button>
            )}
            {tMark === "preferNot" && (
              <button className="btn" onClick={() => clearPreferNot(t)}>
                בטל את הסימון "מעדיף/ה שלא"
              </button>
            )}
          </div>
        </Drawer>
      )}

      {draft && (
        <ConstraintForm
          draft={draft}
          workers={workers}
          onChange={setDraft}
          onClose={() => setDraft(null)}
          onSave={() => {
            update((s) => saveConstraint(s, { empId: draft.empId, date: draft.date, shift: draft.shift, level: draft.level }, draft.id));
            toast(`נשמר: ${empMap.get(draft.empId)?.name} · ${LEVEL_NAME[draft.level]} · ${SHIFT_WORD[draft.shift]}`);
            setDraft(null);
          }}
          onDelete={() => {
            update((s) => ({ ...s, constraints: s.constraints.filter((c) => c.id !== draft.id) }));
            toast("האילוץ נמחק");
            setDraft(null);
          }}
        />
      )}
    </div>
  );
}

const COLS: { k: keyof Counts; label: string }[] = [
  { k: "morning", label: "בוקר אמצ״ש" },
  { k: "evening", label: "ערב אמצ״ש" },
  { k: "night", label: "לילה אמצ״ש" },
  { k: "weekend", label: "סופ״ש" },
  { k: "total", label: "סה״כ" },
];

function CountsCard({ e, month, cons, list }: { e: Employee; month: string; cons: Constraint[]; list: Assignment[] }) {
  const sub = submittedCounts(cons, e.id, month);
  const asg = assignedCounts(list, e.id, month);
  return (
    <div className="card" style={{ padding: "12px 14px" }}>
      <h3>החודש</h3>
      <table className="mini">
        <thead>
          <tr>
            <th />
            {COLS.map((c) => (
              <th key={c.k} className="num">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>הגיש/ה</th>
            {COLS.map((c) => (
              <td key={c.k} className="num">
                {sub[c.k]}
              </td>
            ))}
          </tr>
          <tr>
            <th>שובץ/ה</th>
            {COLS.map((c) => (
              <td key={c.k} className="num">
                {asg[c.k]}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <div className="small muted" style={{ marginTop: 6 }}>
        בחודש רגיל בערך {scaledTarget(e, month)} משמרות
      </div>
    </div>
  );
}

function SubmitTable({ workers, month, cons, list }: { workers: Employee[]; month: string; cons: Constraint[]; list: Assignment[] }) {
  return (
    <div className="card">
      <h2>הגשות החודש לפי מדריך</h2>
      <div className="small muted" style={{ marginBottom: 8 }}>
        כמה משמרות כל מדריך הגיש שהוא יכול, ובסוגריים כמה כבר שובץ. אמצ״ש: ראשון עד חמישי. סופ״ש: שישי ושבת.
      </div>
      <div className="tbl-wrap">
        <table>
          <thead>
            <tr>
              <th>מדריך/ה</th>
              {COLS.map((c) => (
                <th key={c.k} className="num">
                  {c.label}
                </th>
              ))}
              <th className="num">בדרך כלל</th>
            </tr>
          </thead>
          <tbody>
            {workers.map((e) => {
              const s = submittedCounts(cons, e.id, month);
              const a = assignedCounts(list, e.id, month);
              return (
                <tr key={e.id}>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {e.name} {e.lead && <span className="tg lead">אחמ״ש</span>}
                  </td>
                  {COLS.map((c) => (
                    <td key={c.k} className="num">
                      {s[c.k]} <span className="muted">({a[c.k]})</span>
                    </td>
                  ))}
                  <td className="num muted">{scaledTarget(e, month)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Lines a month cell shows before "+N". */
const MONTH_LINES = 3;

function MonthCalendar({ prefs, onEdit, onWeek }: { prefs: boolean; onEdit: (c: Constraint) => void; onWeek: (d: ISODate) => void }) {
  const { state, month, empMap } = useStore();
  const first = monthDates(month)[0];
  const shown = (c: Constraint) => c.level === "cannot" || (prefs && (c.level === "preferNot" || c.level === "prefer"));
  return (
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
          .sort((a, b) => RANK[a.level] - RANK[b.level] || (empMap.get(a.empId)?.name ?? "").localeCompare(empMap.get(b.empId)?.name ?? "", "he"));
        const more = list.length - MONTH_LINES;
        return (
          <div key={d} className={`mc ${weekdayOf(d) >= 5 ? "we" : ""} ${d === state.today ? "today" : ""} ${list.length ? "" : "none"}`} role="gridcell">
            <b>
              {Number(d.slice(8))}
              <span className="mday"> · {HEBREW_WEEKDAY_NAMES[weekdayOf(d)]}</span>
            </b>
            {list.slice(0, more > 0 ? MONTH_LINES - 1 : MONTH_LINES).map((c) => (
              <button key={c.id} className={`mline ${LEVEL_CLASS[c.level]}`} onClick={() => onEdit(c)} title={`${empMap.get(c.empId)?.name} · ${LEVEL_NAME[c.level]} · ${SHIFT_WORD[c.shift]}`}>
                {empMap.get(c.empId)?.name} · {SHIFT_WORD[c.shift]}
              </button>
            ))}
            {more > 0 && (
              <button className="mmore" onClick={() => onWeek(d)}>
                {ltr(`+${more + 1}`)}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ConstraintForm({
  draft,
  workers,
  onChange,
  onClose,
  onSave,
  onDelete,
}: {
  draft: Draft;
  workers: Employee[];
  onChange: (d: Draft) => void;
  onClose: () => void;
  onSave: () => void;
  onDelete: () => void;
}) {
  const young = workers.find((w) => w.id === draft.empId)?.role === "young";
  return (
    <Drawer title={draft.id ? "עריכת אילוץ" : "הוספת אילוץ"} onClose={onClose}>
      <label className="field">
        עובד/ת
        <select value={draft.empId} onChange={(e) => onChange({ ...draft, empId: e.target.value })}>
          {workers.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        יום
        <input type="date" value={draft.date} onChange={(e) => e.target.value && onChange({ ...draft, date: e.target.value })} />
      </label>
      <div className="field">
        משמרת
        <div className="seg2 wide">
          {(["day", "morning", "evening", "night"] as const).map((k) => (
            <button key={k} className={draft.shift === k ? "on" : ""} onClick={() => onChange({ ...draft, shift: k })} disabled={k === "night" && young}>
              {SHIFT_WORD[k]}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        מה
        <div className="seg2 wide">
          {(["can", "prefer", "preferNot", "cannot"] as const).map((k) => (
            <button key={k} className={draft.level === k ? `on ${LEVEL_CLASS[k]}` : ""} onClick={() => onChange({ ...draft, level: k })}>
              {LEVEL_NAME[k]}
            </button>
          ))}
        </div>
      </div>
      <div className="row">
        <button className="btn pri" onClick={onSave}>
          שמירה
        </button>
        {draft.id && (
          <button className="btn" onClick={onDelete}>
            מחיקה
          </button>
        )}
      </div>
    </Drawer>
  );
}
