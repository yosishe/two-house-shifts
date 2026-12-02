import { useMemo, useState } from "react";
import { formatDDMM, HEBREW_WEEKDAY_NAMES, hebrewWeekday, monthLabel, weekdayOf } from "../domain/calendar";
import { shiftTitle } from "../domain/candidates";
import { loads, slotFills, summary, type SlotFill } from "../domain/metrics";
import { violations } from "../domain/rules";
import { HOUSE_NAME, SHIFT_NAME } from "../domain/standard";
import { Head, MonthNav, Note } from "./common";
import { SeatPanel, type SeatTarget } from "./SeatPanel";
import { weeksOf } from "./Schedule";
import { monthAssignments, useStore } from "./store";

const ROWS = [
  { shift: "morning", house: "arbel", label: `בוקר · ${HOUSE_NAME.arbel}` },
  { shift: "morning", house: "tavor", label: `בוקר · ${HOUSE_NAME.tavor}` },
  { shift: "evening", house: "arbel", label: `ערב · ${HOUSE_NAME.arbel}` },
  { shift: "evening", house: "tavor", label: `ערב · ${HOUSE_NAME.tavor}` },
  { shift: "night", house: null, label: "לילה · כל המרכז" },
] as const;

export function Dashboard({ go }: { go: (route: string) => void }) {
  const { state, month, empMap } = useStore();
  const list = monthAssignments(state, month);
  const fills = useMemo(() => slotFills(month, state.settings, list, empMap), [month, state.settings, list, empMap]);
  const sum = summary(fills);
  const ld = useMemo(() => loads(month, list, state.employees), [month, list, state.employees]);
  const bad = useMemo(() => violations(list, empMap, state.settings, state.constraints), [list, empMap, state.settings, state.constraints]);
  const weeks = weeksOf(month);
  const tw = weeks.findIndex((w) => w.includes(state.today));
  const [week, setWeek] = useState(tw >= 0 ? tw : 0);
  const [seat, setSeat] = useState<SeatTarget | null>(null);
  const days = weeks[week] ?? weeks[0];
  const fillOf = (d: string, shift: string, house: string | null) => fills.find((f) => f.slot.date === d && f.slot.shift === shift && f.slot.house === house);
  const openSwaps = state.swaps.filter((s) => s.status === "open" && list.some((a) => a.id === s.assignmentId));
  const nights = list.filter((a) => a.shift === "night" && !a.overlap);
  const nightDates = new Set(nights.map((a) => a.date));
  const backupNights = new Set(nights.filter((a) => a.backup).map((a) => a.date));
  const pct = sum.need ? Math.floor((sum.have / sum.need) * 100) : 0;
  const t = new Date(state.today + "T12:00:00Z");

  const holeText = (f: SlotFill) => `${SHIFT_NAME[f.slot.shift]}${f.slot.house ? ` ב${HOUSE_NAME[f.slot.house]}` : ""} ${hebrewWeekday(f.slot.date)}׳ ${formatDDMM(f.slot.date)}: ${f.have} מתוך ${f.slot.need}`;

  return (
    <div className="wrap">
      <Head kick={`יום ${HEBREW_WEEKDAY_NAMES[weekdayOf(state.today)]}, ${t.getUTCDate()} ב${monthLabel(state.today.slice(0, 7))}`} title={`לוח בקרה · ${monthLabel(month)}`}>
        <MonthNav />
      </Head>

      {list.length === 0 ? (
        <div className="card row">
          <div>
            <h2 style={{ margin: 0 }}>אין עדיין סידור לחודש הזה</h2>
            <div className="muted small">אפשר לבקש מהמנוע הצעה במסך הסידור.</div>
          </div>
          <span className="spacer" />
          <button className="btn pri" onClick={() => go("schedule")}>
            לסידור
          </button>
        </div>
      ) : (
        <>
          <div className="kpis">
            <div className="card kpi">
              <div className={`v ${pct === 100 ? "ok" : ""}`}>{pct}%</div>
              <div className="l">
                מהתקן מאויש · {sum.have} מתוך {sum.need}
              </div>
            </div>
            <div className="card kpi">
              <div className={`v ${sum.missing ? "bad" : "ok"}`}>{sum.missing}</div>
              <div className="l">מקומות חסרים בתקן</div>
            </div>
            <div className="card kpi">
              <div className="v">
                {backupNights.size}/{nightDates.size}
              </div>
              <div className="l">לילות עם גיבוי</div>
            </div>
            <div className="card kpi">
              <div className={`v ${bad.length ? "bad" : "ok"}`}>{bad.length}</div>
              <div className="l">הפרות של כללים</div>
            </div>
          </div>

          <div className="grid g21">
            <div className="card">
              <div className="row" style={{ marginBottom: 10 }}>
                <h2 style={{ margin: 0 }}>תקן מול בפועל</h2>
                <span className="spacer" />
                <div className="weeks">
                  {weeks.map((w, i) => (
                    <button key={w[0]} className={i === week ? "on" : ""} onClick={() => setWeek(i)}>
                      {formatDDMM(w[0])}
                    </button>
                  ))}
                </div>
              </div>
              <div className="tbl-wrap">
                <table>
                  <thead>
                    <tr>
                      <th />
                      {days.map((d) => (
                        <th key={d} className="num">
                          {hebrewWeekday(d)}׳
                          <div className="small">{formatDDMM(d)}</div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ROWS.map((r) => (
                      <tr key={r.label}>
                        <td style={{ whiteSpace: "nowrap" }}>{r.label}</td>
                        {days.map((d) => {
                          const f = fillOf(d, r.shift, r.house);
                          if (!f) return <td key={d} />;
                          const cls = f.have < f.slot.need ? "c-miss" : "c-ok";
                          return (
                            <td key={d} className="num">
                              <button
                                className={`cnt link ${cls}`}
                                onClick={() => (f.have < f.slot.need ? setSeat({ date: d, shift: r.shift, house: r.house }) : go(`schedule/${d}`))}
                                aria-label={`${r.label} ${formatDDMM(d)}: ${f.have} מתוך ${f.slot.need}`}
                              >
                                {f.have}/{f.slot.need}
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

            <div className="card">
              <h2>דורש טיפול</h2>
              <div className="list">
                {sum.holes.slice(0, 5).map((f) => (
                  <div className="li" key={f.slot.key}>
                    <div>
                      <span className="dot" style={{ background: "var(--bad)" }} />
                      {holeText(f)}
                      <div className="sub">מקום פנוי בתקן</div>
                    </div>
                    <button className="btn sm" onClick={() => setSeat({ date: f.slot.date, shift: f.slot.shift, house: f.slot.house })}>
                      מי יכול
                    </button>
                  </div>
                ))}
                {sum.holes.length > 5 && <div className="li sub">ועוד {sum.holes.length - 5} מקומות</div>}
                {openSwaps.map((s) => {
                  const a = list.find((x) => x.id === s.assignmentId)!;
                  return (
                    <div className="li" key={s.id}>
                      <div>
                        <span className="dot" style={{ background: "var(--warn)" }} />
                        {empMap.get(s.empId)?.name} מבקש/ת החלפה
                        <div className="sub">
                          {shiftTitle(a.shift, a.house)} · {hebrewWeekday(a.date)}׳ {formatDDMM(a.date)}
                        </div>
                      </div>
                      <button className="btn sm" onClick={() => go("swaps")}>
                        להחלפות
                      </button>
                    </div>
                  );
                })}
                {sum.standbyEmpty > 0 && (
                  <div className="li">
                    <div>
                      <span className="dot" style={{ background: "var(--muted)" }} />
                      {sum.standbyEmpty} ימים בלי כונן/ת
                      <div className="sub">כוננות ההנהלה, לא נספרת בתקן</div>
                    </div>
                  </div>
                )}
                {!sum.holes.length && !openSwaps.length && !sum.standbyEmpty && <div className="li sub">הכול מאויש. אין בקשות פתוחות.</div>}
              </div>
            </div>
          </div>

          <div className="grid g2">
            <Bars title="לילות החודש" rows={ld.map((l) => ({ name: l.emp.name, v: l.nights, usual: l.emp.nightsPerMonth }))} foot="מסומן בכתום: יותר לילות מהרגיל אצלו/ה." />
            <Bars title="סופי שבוע בחודש" rows={ld.map((l) => ({ name: l.emp.name, v: l.weekends, usual: l.emp.weekendsPerMonth }))} foot="מסומן בכתום: יותר סופי שבוע מהרגיל אצלו/ה." />
          </div>
          <Note>
            כל בית מאויש לחוד בבוקר ובערב. הלילה משותף לכל המרכז, ואחד מהשלושה הוא גיבוי. חפיפה וצוות צעיר לא נספרים בתקן, וגם לא הכוננות של ההנהלה.
          </Note>
        </>
      )}
      {seat && <SeatPanel target={seat} onClose={() => setSeat(null)} />}
    </div>
  );
}

function Bars({ title, rows, foot }: { title: string; rows: { name: string; v: number; usual: number }[]; foot: string }) {
  const [all, setAll] = useState(false);
  const sorted = [...rows].filter((r) => r.v > 0 || r.usual > 0).sort((a, b) => b.v - a.v);
  const max = Math.max(1, ...sorted.map((r) => r.v));
  const shown = all ? sorted : sorted.slice(0, 10);
  const avg = sorted.length ? (sorted.reduce((s, r) => s + r.v, 0) / sorted.length).toFixed(1) : "0";
  return (
    <div className="card">
      <div className="row">
        <h2 style={{ margin: 0 }}>{title}</h2>
        <span className="spacer" />
        <span className="small muted">ממוצע {avg}</span>
      </div>
      <div className="bars" style={{ marginTop: 12 }}>
        {shown.map((r) => (
          <div className="bar" key={r.name}>
            <span>{r.name}</span>
            <div className="tr">
              <div className={`fl ${r.v > Math.ceil(r.usual) + 1 ? "hi" : ""}`} style={{ width: `${(r.v / max) * 100}%` }} />
            </div>
            <span className="num">{r.v}</span>
          </div>
        ))}
      </div>
      <div className="row small muted" style={{ marginTop: 10 }}>
        <span>{foot}</span>
        <span className="spacer" />
        {sorted.length > 10 && (
          <button className="btn ghost sm" onClick={() => setAll(!all)}>
            {all ? "פחות" : `כל ה-${sorted.length}`}
          </button>
        )}
      </div>
    </div>
  );
}
