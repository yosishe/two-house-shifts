import { useMemo, useState } from "react";
import { formatDDMM, hebrewWeekday } from "../domain/calendar";
import { candidatesFor, HARD_TO_SWAP, shiftTitle } from "../domain/candidates";
import { assignmentId, byOrder } from "../domain/engine";
import type { Assignment, SwapRequest } from "../domain/types";
import { Head, MonthNav, Note } from "./common";
import { SeatPanel, type SeatTarget } from "./SeatPanel";
import { monthAssignments, setMonthAssignments, useCtx, useStore } from "./store";

export function Swaps() {
  const { state, update, month, empMap, toast } = useStore();
  const ctx = useCtx();
  const list = monthAssignments(state, month);
  const [seat, setSeat] = useState<SeatTarget | null>(null);
  const open = state.swaps.filter((s) => s.status === "open" && list.some((a) => a.id === s.assignmentId));
  const done = state.swaps.filter((s) => s.status === "done").slice(-5).reverse();

  const hard = useMemo(() => {
    const out: { a: Assignment; good: number }[] = [];
    for (const a of list) {
      if (a.shift === "standby" || a.overlap || a.date < state.today) continue;
      const good = candidatesFor({ date: a.date, shift: a.shift, house: a.house, replacing: a }, ctx).candidates.filter((c) => c.fit).length;
      if (good <= HARD_TO_SWAP) out.push({ a, good });
    }
    return out.sort((x, y) => x.good - y.good || x.a.date.localeCompare(y.a.date));
  }, [list, ctx, state.today]);

  const approve = (req: SwapRequest, a: Assignment, empId: string) => {
    const fresh: Assignment = { ...a, id: assignmentId(a.date, a.shift, empId), empId, manual: true };
    update((s) => ({
      ...setMonthAssignments(s, month, [...monthAssignments(s, month).filter((x) => x.id !== a.id), fresh].sort(byOrder)),
      swaps: s.swaps.map((x) => (x.id === req.id ? { ...x, status: "done" as const, note: `${x.note ?? ""}` } : x)),
    }));
    toast(`${empMap.get(empId)?.name} במקום ${empMap.get(a.empId)?.name}. הבקשה נסגרה.`);
  };
  const decline = (req: SwapRequest) => update((s) => ({ ...s, swaps: s.swaps.map((x) => (x.id === req.id ? { ...x, status: "cancelled" as const } : x)) }));

  return (
    <div className="wrap">
      <Head kick="בקשות מהעובדים, ומי יכול להחליף בכל משמרת" title="החלפות">
        <MonthNav />
      </Head>
      <div className="grid g21">
        <div className="grid">
          {open.length === 0 && (
            <div className="card">
              <h2>אין בקשות פתוחות</h2>
              <div className="muted small">עובד מבקש החלפה מהטלפון, והבקשה מופיעה כאן עם הצעת מחליפים.</div>
            </div>
          )}
          {open.map((req) => {
            const a = list.find((x) => x.id === req.assignmentId)!;
            const cands = candidatesFor({ date: a.date, shift: a.shift, house: a.house, replacing: a }, ctx).candidates.slice(0, 3);
            return (
              <div className="card" key={req.id}>
                <div className="row">
                  <h2 style={{ margin: 0 }}>{empMap.get(req.empId)?.name} מבקש/ת החלפה</h2>
                  <span className="spacer" />
                  <button className="btn sm" onClick={() => decline(req)}>
                    דחה
                  </button>
                </div>
                <div className="muted small" style={{ marginBottom: 10 }}>
                  {shiftTitle(a.shift, a.house)} · יום {hebrewWeekday(a.date)}׳ {formatDDMM(a.date)}
                  {req.note ? ` · "${req.note}"` : ""}
                </div>
                <div className="grid">
                  {cands.map((c, i) => (
                    <div key={c.emp.id} className={`cand ${i === 0 && c.verdict === "good" ? "top" : ""}`}>
                      <div className="row">
                        <b>{c.emp.name}</b>
                        {c.verdict === "good" ? <span className="pill p-ok">מתאים/ה</span> : <span className="pill p-warn">עם הסתייגות</span>}
                        <span className="spacer" />
                        <button className={`btn sm ${i === 0 ? "pri" : ""}`} onClick={() => approve(req, a, c.emp.id)}>
                          אשר החלפה
                        </button>
                      </div>
                      <div className="why">
                        {c.pros.map((p) => (
                          <span key={p} className="p">
                            {p}
                          </span>
                        ))}
                        {c.cons.map((p) => (
                          <span key={p} className="c">
                            {p}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                  <button className="btn ghost" onClick={() => setSeat({ date: a.date, shift: a.shift, house: a.house, assignment: a })}>
                    כל המחליפים
                  </button>
                </div>
              </div>
            );
          })}
          {done.length > 0 && (
            <div className="card">
              <h2>נסגרו לאחרונה</h2>
              <div className="list">
                {done.map((s) => (
                  <div className="li" key={s.id}>
                    <span>{empMap.get(s.empId)?.name} · הוחלף/ה</span>
                    <span className="pill p-ok">בוצע</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="card">
          <h2>קשה להחליף</h2>
          <div className="small muted" style={{ marginBottom: 8 }}>
            משמרות מהיום והלאה שרק {HARD_TO_SWAP} עובדים או פחות יכולים לקחת בלי הסתייגות, ושזה גם סוג המשמרת והבית שלהם. כדאי לדעת מראש.
          </div>
          <div className="list">
            {hard.slice(0, 12).map(({ a, good }) => (
              <div className="li" key={a.id}>
                <div>
                  {empMap.get(a.empId)?.name}
                  <div className="sub">
                    {shiftTitle(a.shift, a.house)} · {hebrewWeekday(a.date)}׳ {formatDDMM(a.date)}
                  </div>
                </div>
                <button className="btn sm" onClick={() => setSeat({ date: a.date, shift: a.shift, house: a.house, assignment: a })}>
                  {good === 0 ? "אין מחליף מתאים" : good === 1 ? "מחליף/ה אחד/ת" : `${good} מחליפים`}
                </button>
              </div>
            ))}
            {hard.length === 0 && <div className="li sub">אין משמרות כאלה החודש.</div>}
            {hard.length > 12 && <div className="li sub">ועוד {hard.length - 12}</div>}
          </div>
        </div>
      </div>
      <Note>המחליפים מסודרים לפי ההתאמה לדפוס הקבוע של כל עובד: הבית, סוג המשמרת, הימים הקבועים, כמה משמרות כבר יש לו החודש והאילוצים שסימן.</Note>
      {seat && <SeatPanel target={seat} onClose={() => setSeat(null)} />}
    </div>
  );
}
