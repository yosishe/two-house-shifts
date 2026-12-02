import { useMemo, useState } from "react";
import { formatDDMM, hebrewWeekday, ltr, monthDates, monthLabel, weekdayOf, weekKey } from "../domain/calendar";
import { isHardToSwap } from "../domain/candidates";
import { propose } from "../domain/engine";
import { hoursLabel } from "../domain/rules";
import { counts, HOUSE_NAME, needFor } from "../domain/standard";
import type { Assignment, House, ISODate, ShiftKind } from "../domain/types";
import { Head, MonthNav } from "./common";
import { SeatPanel, type SeatTarget } from "./SeatPanel";
import { monthAssignments, neighborAssignments, setMonthAssignments, useCtx, useStore } from "./store";

const COLS: { shift: ShiftKind; house: House | null; cls: string }[] = [
  { shift: "morning", house: "arbel", cls: "ua" },
  { shift: "morning", house: "tavor", cls: "ut" },
  { shift: "evening", house: "arbel", cls: "ua" },
  { shift: "evening", house: "tavor", cls: "ut" },
  { shift: "night", house: null, cls: "un" },
  { shift: "standby", house: null, cls: "" },
];

export function weeksOf(month: string): ISODate[][] {
  const out = new Map<string, ISODate[]>();
  for (const d of monthDates(month)) out.set(weekKey(d), [...(out.get(weekKey(d)) ?? []), d]);
  return [...out.values()];
}

export function Schedule({ focus }: { focus?: string }) {
  const { state, update, month, empMap, toast } = useStore();
  const ctx = useCtx();
  const list = monthAssignments(state, month);
  const weeks = weeksOf(month);
  const todayWeek = weeks.findIndex((w) => w.includes(focus ?? state.today));
  const [week, setWeek] = useState<number | "all">(todayWeek >= 0 ? todayWeek : 0);
  const [seat, setSeat] = useState<SeatTarget | null>(null);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const days = week === "all" ? monthDates(month) : (weeks[week] ?? weeks[0]);

  const by = useMemo(() => {
    const m = new Map<string, Assignment[]>();
    for (const a of list) {
      const k = `${a.date}|${a.shift}|${a.house ?? "all"}`;
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return m;
  }, [list]);

  const hard = useMemo(() => {
    const s = new Set<string>();
    for (const a of list) if (days.includes(a.date) && a.shift !== "standby" && !a.overlap && isHardToSwap(a, ctx)) s.add(a.id);
    return s;
  }, [list, days, ctx]);

  const run = (mode: "fill" | "fresh") => {
    setMenu(false);
    setBusy(true);
    setTimeout(() => {
      const res = propose({
        month,
        settings: state.settings,
        employees: state.employees,
        constraints: state.constraints,
        current: list,
        neighbors: neighborAssignments(state, month),
        mode,
        seed: Date.now() % 100000,
      });
      update((s) => setMonthAssignments(s, month, res.assignments));
      const miss = res.unfilled.reduce((n, u) => n + u.missing, 0);
      toast(`המנוע שיבץ ${res.added} משמרות. ${miss ? `נשארו ${miss} מקומות פנויים, הסיבה ליד כל אחד בלוח הבקרה.` : "התקן מלא."}`);
      setBusy(false);
    }, 30);
  };

  const filled = list.length > 0;

  return (
    <div className="wrap">
      <Head kick="לחיצה על שם: החלפה, שעות או גיבוי. לחיצה על מקום פנוי: מי יכול למלא." title={`סידור ${monthLabel(month)}`}>
        <MonthNav />
        <div className="menu">
          <button className="btn pri" onClick={() => setMenu(!menu)} aria-expanded={menu} disabled={busy}>
            {busy ? "המנוע עובד…" : "הצעת המנוע"}
          </button>
          {menu && (
            <div className="pop">
              <button onClick={() => run("fill")}>
                <b>השלם את החסר</b>
                <small>משאיר את כל מה שכבר בסידור וממלא רק מקומות פנויים</small>
              </button>
              <button onClick={() => run("fresh")}>
                <b>סידור חדש לחודש</b>
                <small>בונה מחדש. שומר רק שינויים שעשית ביד</small>
              </button>
            </div>
          )}
        </div>
      </Head>

      <div className="row">
        <div className="weeks" role="tablist" aria-label="שבוע">
          {weeks.map((w, i) => (
            <button key={w[0]} className={week === i ? "on" : ""} onClick={() => setWeek(i)} role="tab" aria-selected={week === i}>
              {ltr(`${formatDDMM(w[0])}–${formatDDMM(w[w.length - 1])}`)}
            </button>
          ))}
          <button className={week === "all" ? "on" : ""} onClick={() => setWeek("all")} role="tab" aria-selected={week === "all"}>
            כל החודש
          </button>
        </div>
        <span className="spacer" />
        <div className="legend">
          <span className="chip" style={{ width: "auto" }}>
            שם <span className="tg bk">גיבוי</span>
          </span>
          <span className="chip extra" style={{ width: "auto" }}>
            שם <span className="tg ovl">חפיפה</span>
          </span>
          <span className="chip" style={{ width: "auto" }}>
            <span className="hard" /> קשה להחליף
          </span>
          <span>שעה מופיעה רק כשהיא שונה מהרגיל</span>
        </div>
      </div>

      {!filled && (
        <div className="card row">
          <div>
            <h2 style={{ margin: 0 }}>החודש עוד ריק</h2>
            <div className="muted small">המנוע יציע סידור שעומד בתקן ובכללים, לפי הדפוס של כל עובד. אחר כך משנים בלחיצה.</div>
          </div>
          <span className="spacer" />
          <button className="btn pri" onClick={() => run("fresh")} disabled={busy}>
            {busy ? "המנוע עובד…" : "הצע סידור לחודש"}
          </button>
        </div>
      )}

      <div className="tbl-wrap">
        <table className="sched">
          <thead>
            <tr>
              <th rowSpan={2}>יום</th>
              <th colSpan={2} className="grp">
                בוקר
              </th>
              <th colSpan={2} className="grp">
                ערב
              </th>
              <th rowSpan={2} className="grp">
                לילה
                <div className="small muted">כל המרכז</div>
              </th>
              <th rowSpan={2} className="grp">
                כוננות
                <div className="small muted">הנהלה, לא בתקן</div>
              </th>
            </tr>
            <tr>
              <th className="grp u-a">{HOUSE_NAME.arbel}</th>
              <th className="grp u-t">{HOUSE_NAME.tavor}</th>
              <th className="grp u-a">{HOUSE_NAME.arbel}</th>
              <th className="grp u-t">{HOUSE_NAME.tavor}</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d} className={weekdayOf(d) >= 5 ? "we" : ""}>
                <td className={`day ${d === state.today ? "today" : ""}`}>
                  {hebrewWeekday(d)}׳<small>{formatDDMM(d)}</small>
                </td>
                {COLS.map((c) => {
                  const here = by.get(`${d}|${c.shift}|${c.house ?? "all"}`) ?? [];
                  const need = needFor(state.settings, d, c.shift, c.house);
                  const have = c.shift === "standby" ? here.length : here.filter((a) => counts(a, empMap.get(a.empId), state.settings)).length;
                  const missing = Math.max(0, need - have);
                  return (
                    <td key={c.shift + c.house} className={c.cls}>
                      {here.map((a) => {
                        const e = empMap.get(a.empId);
                        const hl = hoursLabel(state.settings, a);
                        const extra = !counts(a, e, state.settings) && c.shift !== "standby";
                        return (
                          <button
                            key={a.id}
                            className={`chip ${extra ? "extra" : ""} ${c.shift === "standby" ? "kon" : ""} ${seat?.assignment?.id === a.id ? "sel" : ""}`}
                            onClick={() => setSeat({ date: d, shift: c.shift, house: c.house, assignment: a })}
                            title={hard.has(a.id) ? "קשה להחליף: מעט מאוד עובדים מתאימים" : undefined}
                          >
                            <span className="nm">{e?.name ?? "?"}</span>
                            {hard.has(a.id) && <span className="hard" aria-label="קשה להחליף" />}
                            {e?.lead && <span className="tg lead">אחמ״ש</span>}
                            {a.backup && <span className="tg bk">גיבוי</span>}
                            {a.overlap && <span className="tg ovl">חפיפה</span>}
                            {e?.role === "young" && <span className="tg yg">צעיר</span>}
                            {hl && <span className="tg hr">{hl}</span>}
                          </button>
                        );
                      })}
                      {Array.from({ length: missing }, (_, i) => (
                        <button key={i} className="chip miss" onClick={() => setSeat({ date: d, shift: c.shift, house: c.house })}>
                          + חסר
                        </button>
                      ))}
                      {c.shift !== "standby" && (
                        <div className="cellfoot">
                          <span />
                          <span className={`cnt ${have < need ? "c-miss" : "c-ok"}`}>
                            {have}/{need}
                          </span>
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {seat && <SeatPanel target={seat} onClose={() => setSeat(null)} />}
    </div>
  );
}
