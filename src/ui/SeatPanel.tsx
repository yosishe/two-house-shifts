import { useMemo, useState } from "react";
import { formatDDMM, HEBREW_WEEKDAY_NAMES, ltr, weekdayOf } from "../domain/calendar";
import { candidatesFor, shiftTitle } from "../domain/candidates";
import { assignmentId, byOrder } from "../domain/engine";
import { hoursFor } from "../domain/rules";
import type { Assignment, House, ISODate, ShiftKind } from "../domain/types";
import { Drawer, Switch } from "./common";
import { monthAssignments, setMonthAssignments, useCtx, useStore } from "./store";

export interface SeatTarget {
  date: ISODate;
  shift: ShiftKind;
  house: House | null;
  assignment?: Assignment;
}

export const ROLE_NAME = { staff: "צוות", young: "צוות צעיר", mgmt: "הנהלה" } as const;

export function SeatPanel({ target, onClose, onDone }: { target: SeatTarget; onClose: () => void; onDone?: (empId: string) => void }) {
  const { state, update, month, empMap, toast } = useStore();
  const ctx = useCtx();
  const a = target.assignment ? monthAssignments(state, month).find((x) => x.id === target.assignment!.id) : undefined;
  const list = useMemo(() => candidatesFor({ date: target.date, shift: target.shift, house: target.house, replacing: a }, ctx), [target, a, ctx]);
  const [showAll, setShowAll] = useState(false);
  const emp = a ? empMap.get(a.empId) : undefined;
  const usual = hoursFor(state.settings, target.date, target.shift);

  const save = (fn: (l: Assignment[]) => Assignment[]) => update((s) => setMonthAssignments(s, month, fn(monthAssignments(s, month)).sort(byOrder)));
  const patch = (p: Partial<Assignment>) => a && save((l) => l.map((x) => (x.id === a.id ? { ...x, ...p, manual: true } : x)));
  const assign = (empId: string) => {
    const name = empMap.get(empId)?.name ?? "";
    const fresh: Assignment = {
      id: assignmentId(target.date, target.shift, empId),
      date: target.date,
      shift: target.shift,
      house: target.house,
      empId,
      manual: true,
      backup: a?.backup,
      overlap: a?.overlap,
    };
    save((l) => [...l.filter((x) => x.id !== a?.id), fresh]);
    toast(a ? `${name} במקום ${emp?.name}` : `${name} שובץ/ה`);
    onDone?.(empId);
    onClose();
  };
  const remove = () => {
    if (!a) return;
    save((l) => l.filter((x) => x.id !== a.id));
    toast(`${emp?.name} הוסר/ה מהמשמרת`);
    onClose();
  };

  const shown = showAll ? list.candidates : list.candidates.slice(0, 6);
  const blockedText = Object.entries(list.blockedBy)
    .sort((x, y) => y[1] - x[1])
    .map(([k, v]) => `${v} ${k}`)
    .join(" · ");

  return (
    <Drawer
      title={shiftTitle(target.shift, target.house)}
      sub={`יום ${HEBREW_WEEKDAY_NAMES[weekdayOf(target.date)]} ${formatDDMM(target.date)} · שעות רגילות ${ltr(`${usual.start}–${usual.end}`)}`}
      onClose={onClose}
    >
      {a && emp && (
        <div className="card">
          <div className="row">
            <h3 style={{ margin: 0 }}>{emp.name}</h3>
            <span className="pill p-mut">{ROLE_NAME[emp.role]}</span>
            <span className="spacer" />
            <button className="btn sm" onClick={remove}>
              הסר
            </button>
          </div>
          {target.shift !== "standby" && (
            <div style={{ marginTop: 8 }}>
              {target.shift === "night" && (
                <div className="tgl">
                  <span>גיבוי בלילה הזה</span>
                  <Switch on={!!a.backup} label="גיבוי" onChange={(v) => patch({ backup: v })} />
                </div>
              )}
              <div className="tgl">
                <span>חפיפה (נוסף על התקן)</span>
                <Switch on={!!a.overlap} label="חפיפה" onChange={(v) => patch({ overlap: v })} />
              </div>
              <div className="tgl">
                <span>שעות אחרות מהרגיל</span>
                <div className="row">
                  <label className="field">
                    מ-
                    <input type="time" value={a.start ?? ""} onChange={(e) => patch({ start: e.target.value || undefined })} />
                  </label>
                  <label className="field">
                    עד
                    <input type="time" value={a.end ?? ""} onChange={(e) => patch({ end: e.target.value || undefined })} />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <div>
        <h3>{a ? "מי יכול להחליף" : "מי יכול למלא"}</h3>
        <div className="small muted">מסודרים לפי ההתאמה לדפוס של כל עובד. ליד כל אחד הסיבה.</div>
      </div>
      {list.candidates.length === 0 && <div className="note">אין אף עובד שיכול לקחת את המשמרת בלי לשבור כלל.</div>}
      {shown.map((c, i) => (
        <div key={c.emp.id} className={`cand ${i === 0 && c.verdict === "good" ? "top" : ""}`}>
          <div className="row">
            <b>{c.emp.name}</b>
            {c.verdict === "good" ? <span className="pill p-ok">מתאים/ה</span> : <span className="pill p-warn">אפשר, עם הסתייגות</span>}
            <span className="spacer" />
            <button className={`btn sm ${i === 0 ? "pri" : ""}`} onClick={() => assign(c.emp.id)}>
              {a ? "החלף" : "שבץ"}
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
      {list.candidates.length > 6 && (
        <button className="btn ghost" onClick={() => setShowAll(!showAll)}>
          {showAll ? "פחות" : `עוד ${list.candidates.length - 6}`}
        </button>
      )}
      {list.blocked > 0 && (
        <div className="small muted">
          לא מוצגים {list.blocked}: {blockedText}
        </div>
      )}
    </Drawer>
  );
}
