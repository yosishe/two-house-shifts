import { useEffect, type ReactNode } from "react";
import { addMonths, monthLabel } from "../domain/calendar";
import { useStore } from "./store";

export function MonthNav() {
  const { month, setMonth } = useStore();
  return (
    <div className="monthnav" aria-label="בחירת חודש">
      <button className="btn sm" onClick={() => setMonth(addMonths(month, -1))} aria-label="החודש הקודם">
        ›
      </button>
      <b>{monthLabel(month)}</b>
      <button className="btn sm" onClick={() => setMonth(addMonths(month, 1))} aria-label="החודש הבא">
        ‹
      </button>
    </div>
  );
}

export function Head({ kick, title, children }: { kick?: string; title: string; children?: ReactNode }) {
  return (
    <div className="head">
      <div>
        {kick && <div className="kick">{kick}</div>}
        <h1>{title}</h1>
      </div>
      <div className="row">{children}</div>
    </div>
  );
}

export function Drawer({ title, sub, onClose, children }: { title: string; sub?: ReactNode; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <div className="row">
            <h2>{title}</h2>
            <span className="spacer" />
            <button className="x" onClick={onClose} aria-label="סגירה">
              ×
            </button>
          </div>
          {sub && <div className="small muted">{sub}</div>}
        </header>
        <div className="body">{children}</div>
      </aside>
    </>
  );
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange?: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button className={`sw ${on ? "on" : ""}`} role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange?.(!on)} />;
}

export const Ask = () => <span className="ask">לוודא</span>;

export function Note({ children }: { children: ReactNode }) {
  return (
    <div className="note">
      <b className="lbl">מהסידור שלך</b>
      {children}
    </div>
  );
}
