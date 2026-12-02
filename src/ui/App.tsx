import { useEffect, useState } from "react";
import { Constraints } from "./Constraints";
import { Dashboard } from "./Dashboard";
import { Employees } from "./Employees";
import { Phone } from "./Phone";
import { Schedule } from "./Schedule";
import { Settings } from "./Settings";
import { useStore } from "./store";
import { Swaps } from "./Swaps";

const NAV = [
  ["", "לוח בקרה"],
  ["schedule", "סידור חודשי"],
  ["employees", "עובדים"],
  ["constraints", "אילוצים"],
  ["swaps", "החלפות"],
  ["settings", "הגדרות"],
] as const;

const read = () => window.location.hash.replace(/^#\/?/, "");

export function App() {
  const [route, setRoute] = useState(read);
  const { state } = useStore();
  useEffect(() => {
    const f = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  const go = (r: string) => {
    window.location.hash = `/${r}`;
  };
  const [page, arg] = route.split("/");
  const openSwaps = state.swaps.filter((s) => s.status === "open").length;

  if (page === "phone") return <Phone />;

  return (
    <>
      <div className="demo">הדגמה · השמות בדויים, הדפוסים נלמדו מסידור אמיתי · השינויים נשמרים רק בדפדפן הזה</div>
      <div className="shell">
        <nav className="rail" aria-label="ניווט">
          <div className="logo">
            <b>מ</b>
            <div>
              <div className="t">משמרות</div>
              <div className="s">ארבל ותבור</div>
            </div>
          </div>
          {NAV.map(([r, label]) => (
            <button key={r} className={page === r ? "on" : ""} onClick={() => go(r)} aria-current={page === r ? "page" : undefined}>
              {label}
              {r === "swaps" && openSwaps > 0 && <span className="new">{openSwaps}</span>}
            </button>
          ))}
          <button onClick={() => go("phone")}>
            תצוגת עובד בטלפון <span className="new">טלפון</span>
          </button>
          <div className="sp" />
        </nav>
        <main>
          {page === "" && <Dashboard go={go} />}
          {page === "schedule" && <Schedule key={arg ?? "x"} focus={arg} />}
          {page === "employees" && <Employees />}
          {page === "constraints" && <Constraints />}
          {page === "swaps" && <Swaps />}
          {page === "settings" && <Settings />}
        </main>
      </div>
    </>
  );
}
