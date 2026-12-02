import { HEBREW_WEEKDAYS } from "../domain/calendar";
import { RULES } from "../domain/rules";
import { defaultStandard, HOUSE_NAME } from "../domain/standard";
import type { House, Settings as S, ShiftHours } from "../domain/types";
import { Ask, Head, Note, Switch } from "./common";
import { useStore } from "./store";

type Row = { label: string; get: (s: S) => number[]; key: "morning" | "evening" | "night"; house?: House };
const ROWS: Row[] = [
  { label: `בוקר · ${HOUSE_NAME.arbel}`, key: "morning", house: "arbel", get: (s) => s.standard.morning.arbel },
  { label: `בוקר · ${HOUSE_NAME.tavor}`, key: "morning", house: "tavor", get: (s) => s.standard.morning.tavor },
  { label: `ערב · ${HOUSE_NAME.arbel}`, key: "evening", house: "arbel", get: (s) => s.standard.evening.arbel },
  { label: `ערב · ${HOUSE_NAME.tavor}`, key: "evening", house: "tavor", get: (s) => s.standard.evening.tavor },
  { label: "לילה · כל המרכז", key: "night", get: (s) => s.standard.night },
];
const HOURS: { k: keyof S["hours"]; label: string; known?: "end" }[] = [
  { k: "morning", label: "בוקר" },
  { k: "evening", label: "ערב" },
  { k: "night", label: "לילה" },
  { k: "fridayNight", label: "לילה בשישי", known: "end" },
];

export function Settings() {
  const { state, update, reset, toast } = useStore();
  const st = state.settings;
  const def = defaultStandard();
  const setSeat = (r: Row, dow: number, v: number) =>
    update((s) => {
      const standard = structuredClone(s.settings.standard);
      if (r.key === "night") standard.night[dow] = v;
      else standard[r.key][r.house!][dow] = v;
      return { ...s, settings: { ...s.settings, standard } };
    });
  const setHours = (k: keyof S["hours"], p: Partial<ShiftHours>) => update((s) => ({ ...s, settings: { ...s.settings, hours: { ...s.settings.hours, [k]: { ...s.settings.hours[k], ...p } } } }));
  const setRule = (id: (typeof RULES)[number]["id"], v: boolean) => update((s) => ({ ...s, settings: { ...s.settings, rules: { ...s.settings.rules, [id]: v } } }));

  return (
    <div className="wrap">
      <Head kick="מה שמסומן לוודא נלמד מהגיליון ועוד לא אושר" title="הגדרות" />
      <div className="card">
        <h2>תקן לפי בית ויום</h2>
        <div className="tbl-wrap">
          <table className="std">
            <thead>
              <tr>
                <th />
                {HEBREW_WEEKDAYS.map((d) => (
                  <th key={d} className="num">
                    {d}׳
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.label}>
                  <td style={{ whiteSpace: "nowrap" }}>{r.label}</td>
                  {r.get(st).map((v, dow) => (
                    <td key={dow} className="num">
                      <input
                        type="number"
                        min={0}
                        max={9}
                        value={v}
                        className={v !== r.get({ ...st, standard: def })[dow] ? "diff" : ""}
                        onChange={(e) => setSeat(r, dow, Math.max(0, Math.min(9, Number(e.target.value))))}
                        aria-label={`${r.label} יום ${HEBREW_WEEKDAYS[dow]}׳`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note>
          בוקר: 3 בכל בית, ובשלישי ובחמישי 2. ערב: 4 בכל בית, בשני וברביעי 5, ובשישי ובשבת 3. לילה: 3 לכל המרכז, אחד מהם גיבוי. חפיפה וצוות צעיר נוספים על התקן.
        </Note>
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>כללים</h2>
          <div className="small muted" style={{ marginBottom: 6 }}>
            ידוע: רואים בגיליון כמעט בלי יוצא מן הכלל, ולכן תמיד פעיל. לוודא: דפוס שצריך לשאול עליו, כבוי עד שתאשרי.
          </div>
          {RULES.map((r) => (
            <div className="rule" key={r.id}>
              <div>
                <div>
                  {r.title} {r.status === "verify" ? <Ask /> : <span className="pill p-ok">ידוע</span>}
                </div>
                <div className="small muted">{r.detail}</div>
              </div>
              <Switch on={st.rules[r.id]} label={r.title} disabled={r.status === "known"} onChange={(v) => setRule(r.id, v)} />
            </div>
          ))}
        </div>
        <div className="grid" style={{ alignContent: "start" }}>
          <div className="card">
            <h2>שעות רגילות</h2>
            <div className="small muted" style={{ marginBottom: 8 }}>
              בסידור כותבים שעה רק כשהיא שונה מאלה.
            </div>
            {HOURS.map((h) => (
              <div className="tgl" key={h.k}>
                <span>
                  {h.label} {h.known ? <span className="pill p-ok">סיום ידוע</span> : <Ask />}
                </span>
                <div className="row">
                  <label className="field">
                    מ-
                    <input type="time" value={st.hours[h.k].start} onChange={(e) => setHours(h.k, { start: e.target.value })} />
                  </label>
                  <label className="field">
                    עד
                    <input type="time" value={st.hours[h.k].end} onChange={(e) => setHours(h.k, { end: e.target.value })} />
                  </label>
                </div>
              </div>
            ))}
          </div>
          <div className="card">
            <h2>נתוני ההדגמה</h2>
            <div className="small muted" style={{ marginBottom: 10 }}>
              הכול נשמר רק בדפדפן הזה. השמות בדויים, הדפוסים מהסידור האמיתי.
            </div>
            <button
              className="btn"
              onClick={() => {
                if (confirm("להחזיר את ההדגמה למצב ההתחלתי? כל השינויים יימחקו.")) {
                  reset();
                  toast("ההדגמה חזרה למצב ההתחלתי");
                }
              }}
            >
              איפוס ההדגמה
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
