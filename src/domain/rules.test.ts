import { describe, expect, it } from "vitest";
import { defaultSettings } from "./demo";
import { checkPlacement, hoursFor, hoursLabel, isBlocked } from "./rules";
import { counts, monthSlots, needFor } from "./standard";
import type { Assignment, Employee } from "./types";

const emp = (p: Partial<Employee> = {}): Employee => ({
  id: "x", name: "בדיקה", role: "staff", house: "both", target: 15, mix: { morning: 0.3, evening: 0.4, night: 0.3 },
  fixed: [], nightsPerMonth: 4, weekendsPerMonth: 2, backup: true, trainee: false, isNew: false, standbyDays: [], ...p,
});
const at = (date: string, shift: Assignment["shift"], house: Assignment["house"] = null, p: Partial<Assignment> = {}): Assignment => ({ id: `${date}|${shift}|x`, date, shift, house, empId: "x", ...p });
const ctx = (own: Assignment[] = [], s = defaultSettings()) => ({ settings: s, own, constraints: [] });

describe("the standard", () => {
  const s = defaultSettings();
  it("morning: 3 per house, 2 on Tuesday and Thursday", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((d) => needFor(s, `2027-01-${String(3 + d).padStart(2, "0")}`, "morning", "arbel"))).toEqual([3, 3, 2, 3, 2, 3, 3]);
  });
  it("evening: 4 per house, 5 on Monday and Wednesday, 3 on Friday and Saturday", () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((d) => needFor(s, `2027-01-${String(3 + d).padStart(2, "0")}`, "evening", "tavor"))).toEqual([4, 5, 4, 5, 4, 3, 3]);
  });
  it("night: 3 for the whole center; on-call: one row, not a house", () => {
    const slots = monthSlots(s, "2027-01").filter((x) => x.date === "2027-01-05");
    expect(slots.map((x) => `${x.shift}:${x.house ?? "all"}:${x.need}`)).toEqual([
      "morning:arbel:2", "morning:tavor:2", "evening:arbel:4", "evening:tavor:4", "night:all:3", "standby:all:1",
    ]);
  });
  it("overlap, young staff and on-call do not count; young staff count once the rule is turned on", () => {
    expect(counts(at("2027-01-05", "evening", "arbel", { overlap: true }), emp(), s)).toBe(false);
    expect(counts(at("2027-01-05", "evening", "arbel"), emp({ role: "young" }), s)).toBe(false);
    expect(counts(at("2027-01-05", "standby"), emp({ role: "mgmt" }), s)).toBe(false);
    const on = defaultSettings();
    on.rules.youngCounts = true;
    expect(counts(at("2027-01-05", "evening", "arbel"), emp({ role: "young" }), on)).toBe(true);
  });
});

describe("known rules", () => {
  it("young staff never work nights", () => {
    expect(isBlocked(checkPlacement(emp({ role: "young" }), "2027-01-05", "night", null, ctx()))).toBe(true);
    expect(isBlocked(checkPlacement(emp({ role: "young" }), "2027-01-05", "evening", "arbel", ctx()))).toBe(false);
  });
  it("one house per shift", () => {
    const i = checkPlacement(emp(), "2027-01-05", "morning", "tavor", ctx([at("2027-01-05", "morning", "arbel")]));
    expect(isBlocked(i)).toBe(true);
    expect(i[0].message).toContain("ארבל");
    // a different shift the same day is a long day, allowed
    expect(isBlocked(checkPlacement(emp(), "2027-01-05", "evening", "tavor", ctx([at("2027-01-05", "morning", "arbel")])))).toBe(false);
  });
  it("on-call is management only, and management only does on-call", () => {
    expect(isBlocked(checkPlacement(emp(), "2027-01-05", "standby", null, ctx()))).toBe(true);
    expect(isBlocked(checkPlacement(emp({ role: "mgmt" }), "2027-01-05", "morning", "arbel", ctx()))).toBe(true);
    expect(isBlocked(checkPlacement(emp({ role: "mgmt" }), "2027-01-05", "standby", null, ctx()))).toBe(false);
  });
  it("a 'cannot' constraint blocks, 'prefer not' only warns", () => {
    const c = (level: "cannot" | "preferNot") => ({ settings: defaultSettings(), own: [], constraints: [{ id: "c", empId: "x", date: "2027-01-05", shift: "day" as const, level }] });
    expect(isBlocked(checkPlacement(emp(), "2027-01-05", "night", null, c("cannot")))).toBe(true);
    const w = checkPlacement(emp(), "2027-01-05", "night", null, c("preferNot"));
    expect(isBlocked(w)).toBe(false);
    expect(w.some((i) => i.severity === "warn")).toBe(true);
  });
  it("Friday night ends at 10:00", () => {
    const s = defaultSettings();
    expect(hoursFor(s, "2027-01-08", "night")).toEqual({ start: "22:00", end: "10:00" });
    expect(hoursFor(s, "2027-01-07", "night").end).toBe("07:00");
  });
  it("hours are written only when they differ from the usual", () => {
    const s = defaultSettings();
    expect(hoursLabel(s, at("2027-01-05", "evening", "arbel"))).toBe("");
    expect(hoursLabel(s, at("2027-01-05", "evening", "arbel", { start: "14:30" }))).toBe("");
    expect(hoursLabel(s, at("2027-01-05", "evening", "arbel", { end: "17:00" }))).toBe("עד 17");
    expect(hoursLabel(s, at("2027-01-05", "morning", "arbel", { start: "08:30" }))).toBe("מ-08:30");
    expect(hoursLabel(s, at("2027-01-08", "night", null, { end: "10:00" }))).toBe("");
  });
});

describe("rules to verify", () => {
  const on = (k: keyof ReturnType<typeof defaultSettings>["rules"]) => {
    const s = defaultSettings();
    s.rules[k] = true;
    return s;
  };
  it("start off", () => {
    const s = defaultSettings();
    for (const k of ["maxOneNightWeek", "noConsecutiveNights", "noMorningAfterNight", "newNoNight", "maxSixDays", "youngCounts", "sameWeekendPerson"] as const) expect(s.rules[k]).toBe(false);
  });
  it("two nights in a row: a warning-free 'allowed' when off, blocked when on", () => {
    const own = [at("2027-01-04", "night")];
    expect(isBlocked(checkPlacement(emp(), "2027-01-05", "night", null, ctx(own)))).toBe(false);
    expect(isBlocked(checkPlacement(emp(), "2027-01-05", "night", null, ctx(own, on("noConsecutiveNights"))))).toBe(true);
  });
  it("one night a week", () => {
    const own = [at("2027-01-03", "night")];
    expect(isBlocked(checkPlacement(emp(), "2027-01-07", "night", null, ctx(own, on("maxOneNightWeek"))))).toBe(true);
    expect(isBlocked(checkPlacement(emp(), "2027-01-10", "night", null, ctx(own, on("maxOneNightWeek"))))).toBe(false);
  });
  it("morning after night: a warning when off, blocked when on", () => {
    const own = [at("2027-01-04", "night")];
    const off = checkPlacement(emp(), "2027-01-05", "morning", "arbel", ctx(own));
    expect(isBlocked(off)).toBe(false);
    expect(off.some((i) => i.severity === "warn")).toBe(true);
    expect(isBlocked(checkPlacement(emp(), "2027-01-05", "morning", "arbel", ctx(own, on("noMorningAfterNight"))))).toBe(true);
  });
  it("new employee, no nights", () => {
    expect(isBlocked(checkPlacement(emp({ isNew: true }), "2027-01-05", "night", null, ctx([], on("newNoNight"))))).toBe(true);
    expect(isBlocked(checkPlacement(emp({ isNew: true }), "2027-01-05", "night", null, ctx()))).toBe(false);
  });
  it("at most 6 work days a week", () => {
    const own = ["03", "04", "05", "06", "07", "08"].map((d) => at(`2027-01-${d}`, "evening", "arbel"));
    expect(isBlocked(checkPlacement(emp(), "2027-01-09", "morning", "arbel", ctx(own, on("maxSixDays"))))).toBe(true);
    expect(isBlocked(checkPlacement(emp(), "2027-01-09", "morning", "arbel", ctx(own)))).toBe(false);
  });
});
