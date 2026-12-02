import { useMemo, useState } from "react";
import { HEBREW_WEEKDAYS } from "../domain/calendar";
import { loads } from "../domain/metrics";
import { HOUSE_NAME, SHIFT_NAME } from "../domain/standard";
import type { Employee, HomeHouse, Role } from "../domain/types";
import { Drawer, Head, MonthNav, Note, Switch } from "./common";
import { ROLE_NAME } from "./SeatPanel";
import { monthAssignments, useStore } from "./store";

const HOME: Record<HomeHouse, string> = { arbel: HOUSE_NAME.arbel, tavor: HOUSE_NAME.tavor, both: "שני הבתים" };

export function Mix({ e }: { e: Employee }) {
  return (
    <span className="mix" title={`בוקר ${Math.round(e.mix.morning * 100)}% · ערב ${Math.round(e.mix.evening * 100)}% · לילה ${Math.round(e.mix.night * 100)}%`}>
      <i className="m" style={{ width: `${e.mix.morning * 100}%` }} />
      <i className="e" style={{ width: `${e.mix.evening * 100}%` }} />
      <i className="n" style={{ width: `${e.mix.night * 100}%` }} />
    </span>
  );
}

export function Employees() {
  const { state, update, month } = useStore();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  const list = monthAssignments(state, month);
  const ld = useMemo(() => new Map(loads(month, list, state.employees).map((l) => [l.emp.id, l])), [month, list, state.employees]);
  const shown = state.employees.filter((e) => e.name.includes(q.trim())).sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name, "he") : a.role.localeCompare(b.role)));
  const e = state.employees.find((x) => x.id === edit);
  const patch = (p: Partial<Employee>) => update((s) => ({ ...s, employees: s.employees.map((x) => (x.id === edit ? { ...x, ...p } : x)) }));

  return (
    <div className="wrap">
      <Head kick={`${state.employees.filter((x) => x.active !== false).length} פעילים`} title="עובדים">
        <input className="search" placeholder="חיפוש שם" value={q} onChange={(ev) => setQ(ev.target.value)} aria-label="חיפוש שם" />
        <MonthNav />
      </Head>
      <div className="tbl-wrap">
        <table className="emp-tbl">
          <thead>
            <tr>
              <th>שם</th>
              <th>תפקיד</th>
              <th>בית</th>
              <th className="num">משמרות החודש</th>
              <th>בוקר · ערב · לילה</th>
              <th>ימים קבועים</th>
              <th className="num">לילות</th>
              <th className="num">סופי שבוע</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((x) => {
              const l = ld.get(x.id);
              const sb = list.filter((a) => a.empId === x.id && a.shift === "standby").length;
              return (
                <tr key={x.id} onClick={() => setEdit(x.id)} tabIndex={0} onKeyDown={(ev) => ev.key === "Enter" && setEdit(x.id)} style={{ opacity: x.active === false ? 0.5 : 1 }}>
                  <td>
                    <b>{x.name}</b>
                  </td>
                  <td>
                    <div className="chips">
                      <span className={`pill ${x.role === "mgmt" ? "p-brand" : x.role === "young" ? "p-ok" : "p-mut"}`}>{ROLE_NAME[x.role]}</span>
                      {x.lead && <span className="pill p-brand">אחמ״ש</span>}
                      {x.trainee && <span className="pill p-warn">בחפיפה</span>}
                      {x.backup && <span className="pill p-mut">גיבוי</span>}
                    </div>
                  </td>
                  <td>{HOME[x.house]}</td>
                  <td className="num">{x.role === "mgmt" ? `${sb} כוננויות` : l ? `${l.shifts} / ${l.target}` : "—"}</td>
                  <td>{x.role !== "mgmt" && <Mix e={x} />}</td>
                  <td>
                    <div className="chips">
                      {x.role === "mgmt"
                        ? x.standbyDays.map((d) => (
                            <span key={d} className="daychip">
                              {HEBREW_WEEKDAYS[d]}׳ כוננות
                            </span>
                          ))
                        : x.fixed.map((f) => (
                            <span key={f.dow + f.shift} className="daychip">
                              {HEBREW_WEEKDAYS[f.dow]}׳ {SHIFT_NAME[f.shift]}
                            </span>
                          ))}
                    </div>
                  </td>
                  <td className="num">{l ? l.nights : ""}</td>
                  <td className="num">{l ? l.weekends : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Note>הדפוס של כל עובד (בית, תמהיל משמרות, ימים קבועים, לילות וסופי שבוע) נלמד מהסידור שלך. המנוע משתדל לשמור עליו. השמות בדויים. בגיליון אין סימון של אחראי משמרת בחודשים האחרונים, ולכן בהדגמה מסומנים העובדים הוותיקים. אפשר לשנות בלחיצה על עובד.</Note>
      {e && (
        <Drawer title={e.name} sub={`${ROLE_NAME[e.role]} · ${HOME[e.house]}`} onClose={() => setEdit(null)}>
          <div className="row">
            <label className="field">
              תפקיד
              <select value={e.role} onChange={(ev) => patch({ role: ev.target.value as Role })}>
                <option value="staff">צוות</option>
                <option value="young">צוות צעיר</option>
                <option value="mgmt">הנהלה (כוננות)</option>
              </select>
            </label>
            <label className="field">
              בית
              <select value={e.house} onChange={(ev) => patch({ house: ev.target.value as HomeHouse })}>
                <option value="both">שני הבתים</option>
                <option value="arbel">{HOUSE_NAME.arbel}</option>
                <option value="tavor">{HOUSE_NAME.tavor}</option>
              </select>
            </label>
            {e.role !== "mgmt" && (
              <label className="field">
                משמרות בחודש רגיל
                <input type="number" min={0} max={31} value={e.target} onChange={(ev) => patch({ target: Number(ev.target.value) })} style={{ width: 80 }} />
              </label>
            )}
          </div>
          <div className="card">
            <div className="tgl">
              <span>פעיל/ה החודש</span>
              <Switch on={e.active !== false} label="פעיל" onChange={(v) => patch({ active: v })} />
            </div>
            {e.role === "staff" && (
              <div className="tgl">
                <span>אחראי/ת משמרת</span>
                <Switch on={!!e.lead} label="אחראי משמרת" onChange={(v) => patch({ lead: v })} />
              </div>
            )}
            <div className="tgl">
              <span>בחפיפה (נוסף על התקן)</span>
              <Switch on={e.trainee} label="בחפיפה" onChange={(v) => patch({ trainee: v })} />
            </div>
            <div className="tgl">
              <span>עושה גיבוי בלילה</span>
              <Switch on={e.backup} label="גיבוי" onChange={(v) => patch({ backup: v })} />
            </div>
            <div className="tgl">
              <span>עובד/ת חדש/ה</span>
              <Switch on={e.isNew} label="חדש" onChange={(v) => patch({ isNew: v })} />
            </div>
          </div>
          {e.role !== "mgmt" && (
            <div className="card small">
              <h3>הדפוס מהסידור</h3>
              <div className="row">
                <Mix e={e} />
                <span className="muted">
                  בוקר {Math.round(e.mix.morning * 100)}% · ערב {Math.round(e.mix.evening * 100)}% · לילה {Math.round(e.mix.night * 100)}%
                </span>
              </div>
              <div className="muted" style={{ marginTop: 6 }}>
                בערך {e.nightsPerMonth} לילות ו-{e.weekendsPerMonth} סופי שבוע בחודש
              </div>
            </div>
          )}
        </Drawer>
      )}
    </div>
  );
}
