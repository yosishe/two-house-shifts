/**
 * The rules. "Known" rules come straight from the roster and are always on.
 * "To verify" rules are patterns the roster suggests but does not settle: they start off and the manager turns them on.
 * Modelled on the shift-system rule catalogue (hard rules with Hebrew messages, checked per placement).
 */
import { addDays, ltr, weekdayOf, weekKey } from "./calendar";
import { SHIFT_NAME, HOUSE_NAME } from "./standard";
import type { Assignment, Constraint, Employee, House, HHMM, ISODate, RuleId, Settings, ShiftHours, ShiftKind } from "./types";

export interface RuleDef {
  id: RuleId;
  status: "known" | "verify";
  title: string;
  detail: string;
}

export const RULES: RuleDef[] = [
  { id: "youngNoNight", status: "known", title: "צוות צעיר לא עובד בלילה", detail: "בגיליון אין אף לילה של צוות צעיר." },
  { id: "oneHousePerShift", status: "known", title: "באותה משמרת עובד נמצא בבית אחד בלבד", detail: "בין ימים שונים עוברים בין הבתים בחופשיות." },
  { id: "overlapExtra", status: "known", title: "עובד בחפיפה נוסף על התקן", detail: "חפיפה לא נספרת. בלילה עם חפיפה יש 4 אנשים." },
  { id: "nightBackup", status: "known", title: "בלילה 3 עובדים לכל המרכז, אחד מהם גיבוי", detail: "הגיבוי הוא תפקיד בתוך הלילה, לא סוג עובד." },
  { id: "standbyNotCounted", status: "known", title: "כוננות של ההנהלה לא נספרת בתקן", detail: "שורה נפרדת, רק אנשי הנהלה." },
  { id: "fridayNightTen", status: "known", title: "לילה בשישי נגמר ב-10:00", detail: "ולא ב-07:00 כמו בשאר הימים." },
  { id: "hoursOnlyWhenDifferent", status: "known", title: "שעות נכתבות רק כשהן שונות מהרגיל", detail: "כמו בגיליון: תא בלי שעה הוא שעות רגילות." },
  { id: "maxOneNightWeek", status: "verify", title: "עד לילה אחד בשבוע לעובד", detail: "רוב השבועות עם לילה אחד, אבל יש גם שניים." },
  { id: "noConsecutiveNights", status: "verify", title: "לא שני לילות ברצף", detail: "בדרך כלל לילה אחד, אבל קרה 35 פעמים." },
  { id: "noMorningAfterNight", status: "verify", title: "לא בוקר אחרי לילה", detail: "קרה 8 פעמים בלבד בארבעה חודשים." },
  { id: "newNoNight", status: "verify", title: "עובד חדש לא עושה לילה", detail: "7 מתוך 16 חדשים עשו לילה כבר בחודש הראשון." },
  { id: "maxSixDays", status: "verify", title: "עד 6 ימי עבודה בשבוע", detail: "רוב העובדים עד 5 ברצף, שניים הגיעו ל-7." },
  { id: "youngCounts", status: "verify", title: "צוות צעיר נספר בתקן", detail: "בגיליון הם נראים כתוספת בערבי שני ורביעי." },
  { id: "sameWeekendPerson", status: "verify", title: "אותו עובד בשישי ובשבת", detail: "בכחצי מסופי השבוע. המנוע ינסה, לא יחייב." },
];

export const RULE_BY_ID = Object.fromEntries(RULES.map((r) => [r.id, r])) as Record<RuleId, RuleDef>;

export function defaultRules(): Record<RuleId, boolean> {
  return Object.fromEntries(RULES.map((r) => [r.id, r.status === "known"])) as Record<RuleId, boolean>;
}

/** The usual hours (to verify with the manager, except the Friday night end which is known). */
export function defaultHours(): Settings["hours"] {
  return {
    morning: { start: "07:00", end: "15:00" },
    evening: { start: "14:30", end: "22:00" },
    night: { start: "22:00", end: "07:00" },
    fridayNight: { start: "22:00", end: "10:00" },
    standby: { start: "07:00", end: "07:00" },
  };
}

export function hoursFor(settings: Settings, date: ISODate, shift: ShiftKind): ShiftHours {
  if (shift === "night" && weekdayOf(date) === 5) {
    return settings.rules.fridayNightTen ? settings.hours.fridayNight : settings.hours.night;
  }
  return settings.hours[shift];
}

/** Text for a cell, or "" when the hours are the usual ones (the roster writes hours only when they differ). */
export function hoursLabel(settings: Settings, a: Pick<Assignment, "date" | "shift" | "start" | "end">): string {
  const h = hoursFor(settings, a.date, a.shift);
  const s = a.start && a.start !== h.start ? a.start : null;
  const e = a.end && a.end !== h.end ? a.end : null;
  if (!settings.rules.hoursOnlyWhenDifferent) {
    return ltr(`${s ?? h.start}–${e ?? h.end}`);
  }
  if (s && e) return ltr(`${s}–${e}`);
  if (s) return `מ-${short(s)}`;
  if (e) return `עד ${short(e)}`;
  return "";
}

const short = (t: HHMM) => (t.endsWith(":00") ? String(Number(t.slice(0, 2))) : t);

export type Severity = "absolute" | "warn" | "info";

export interface Issue {
  rule: RuleId | "constraint" | "submission" | "role" | "adjacent" | "load" | "pattern";
  severity: Severity;
  message: string;
}

export interface CheckContext {
  settings: Settings;
  /** Assignments of the employee (any month window), excluding the one being replaced. */
  own: Assignment[];
  constraints: Constraint[];
}

const isWork = (s: ShiftKind) => s !== "standby";

/** Everything one placement of `emp` in (date, shift, house) would cause. */
export function checkPlacement(emp: Employee, date: ISODate, shift: ShiftKind, house: House | null, ctx: CheckContext): Issue[] {
  const { settings, own, constraints } = ctx;
  const r = settings.rules;
  const issues: Issue[] = [];
  const abs = (rule: Issue["rule"], message: string) => issues.push({ rule, severity: "absolute", message });
  const warn = (rule: Issue["rule"], message: string) => issues.push({ rule, severity: "warn", message });
  const info = (rule: Issue["rule"], message: string) => issues.push({ rule, severity: "info", message });

  if (emp.active === false) abs("role", "לא פעיל/ה החודש");
  if (shift === "standby" && emp.role !== "mgmt") abs("role", "כוננות היא של ההנהלה");
  if (shift !== "standby" && emp.role === "mgmt") abs("role", "איש/ת הנהלה, בכוננות בלבד");
  if (shift === "night" && emp.role === "young") abs("youngNoNight", "צוות צעיר לא עובד בלילה");

  // Once an employee has submitted shifts for the month, a shift they did not submit is not theirs to take
  // automatically; the manager can still place them by hand (a warning, not a block).
  const month = date.slice(0, 7);
  let submittedMonth = false;
  let markedHere = false;
  for (const c of constraints) {
    if (c.empId !== emp.id) continue;
    if ((c.level === "can" || c.level === "prefer") && c.date.startsWith(month)) submittedMonth = true;
    if (c.date !== date) continue;
    if (c.shift !== "day" && c.shift !== shift) continue;
    markedHere = true;
    if (c.level === "cannot") abs("constraint", "סימן/ה שלא יכול/ה");
    if (c.level === "preferNot") warn("constraint", "מעדיף/ה שלא");
  }
  if (shift !== "standby" && submittedMonth && !markedHere) warn("submission", "לא הגיש/ה את המשמרת");

  const same = own.find((a) => a.date === date && a.shift === shift);
  if (same) {
    abs("oneHousePerShift", same.house && house && same.house !== house ? `כבר ב${SHIFT_NAME[shift]} ב${HOUSE_NAME[same.house]}` : `כבר משובץ/ת ב${SHIFT_NAME[shift]}`);
  }
  if (!isWork(shift)) return issues;

  const has = (d: ISODate, s: ShiftKind) => own.some((a) => a.date === d && a.shift === s);
  if (shift === "night") {
    if (r.noConsecutiveNights && (has(addDays(date, -1), "night") || has(addDays(date, 1), "night"))) abs("noConsecutiveNights", "לילה צמוד ללילה אחר");
    if (r.maxOneNightWeek) {
      const wk = weekKey(date);
      if (own.some((a) => a.shift === "night" && weekKey(a.date) === wk)) abs("maxOneNightWeek", "כבר יש לילה השבוע");
    }
    if (r.newNoNight && emp.isNew) abs("newNoNight", "עובד/ת חדש/ה");
    if (has(date, "evening")) warn("adjacent", "ערב ולילה ברצף, 16 שעות");
    if (has(addDays(date, 1), "morning")) {
      if (r.noMorningAfterNight) abs("noMorningAfterNight", "יש בוקר למחרת");
      else warn("adjacent", "לילה ואחריו בוקר");
    }
  }
  if (shift === "morning" && has(addDays(date, -1), "night")) {
    if (r.noMorningAfterNight) abs("noMorningAfterNight", "יוצא/ת מלילה");
    else warn("adjacent", "לילה ואחריו בוקר");
  }
  if (shift === "evening" && has(date, "night")) warn("adjacent", "ערב ולילה ברצף, 16 שעות");
  if ((shift === "morning" && has(date, "evening")) || (shift === "evening" && has(date, "morning"))) info("adjacent", "יום ארוך, בוקר וערב");

  if (r.maxSixDays) {
    const wk = weekKey(date);
    const days = new Set(own.filter((a) => isWork(a.shift) && weekKey(a.date) === wk).map((a) => a.date));
    days.add(date);
    if (days.size > 6) abs("maxSixDays", "יום שביעי בשבוע");
  }
  return issues;
}

export const isBlocked = (issues: Issue[]) => issues.some((i) => i.severity === "absolute");

/** All absolute violations in a month's schedule (used by tests and the dashboard). */
export function violations(assignments: Assignment[], emps: Map<string, Employee>, settings: Settings, constraints: Constraint[]) {
  const out: { a: Assignment; issues: Issue[] }[] = [];
  const byEmp = new Map<string, Assignment[]>();
  for (const a of assignments) byEmp.set(a.empId, [...(byEmp.get(a.empId) ?? []), a]);
  for (const a of assignments) {
    const emp = emps.get(a.empId);
    if (!emp) continue;
    const own = (byEmp.get(a.empId) ?? []).filter((b) => b.id !== a.id);
    const issues = checkPlacement(emp, a.date, a.shift, a.house, { settings, own, constraints }).filter((i) => i.severity === "absolute");
    if (issues.length) out.push({ a, issues });
  }
  return out;
}
