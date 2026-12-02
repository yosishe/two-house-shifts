import { describe, expect, it } from "vitest";
import { buildDemo, defaultSettings, demoConstraints, seedEmployees } from "./demo";
import { propose } from "./engine";
import { violations } from "./rules";
import { counts, monthSlots } from "./standard";
import type { Assignment } from "./types";

const month = "2027-01";
const employees = seedEmployees();
const empMap = new Map(employees.map((e) => [e.id, e]));
const constraints = demoConstraints(employees, month);

function run(settings = defaultSettings(), current: Assignment[] = [], mode: "fill" | "fresh" = "fresh", seed = 1) {
  return propose({ month, settings, employees, constraints, current, mode, seed });
}

describe("engine", () => {
  const settings = defaultSettings();
  const t0 = Date.now();
  const res = run(settings);
  const ms = Date.now() - t0;

  // Timing is checked on a developer machine only: shared CI runners are slower and noisy.
  it.skipIf(!!process.env.CI)("runs in the browser budget", () => {
    expect(ms).toBeLessThan(4000);
  });

  it("never breaks an absolute rule", () => {
    expect(violations(res.assignments, empMap, settings, constraints)).toEqual([]);
  });

  it("fills (almost) the whole standard, and explains every empty seat", () => {
    const slots = monthSlots(settings, month).filter((s) => s.shift !== "standby");
    const need = slots.reduce((s, x) => s + x.need, 0);
    const missing = res.unfilled.reduce((s, u) => s + u.missing, 0);
    expect(missing / need).toBeLessThan(0.03);
    for (const u of res.unfilled) expect(u.reason.length).toBeGreaterThan(5);
  });

  it("never over-staffs a counted seat", () => {
    for (const s of monthSlots(settings, month)) {
      const here = res.assignments.filter((a) => a.date === s.date && a.shift === s.shift && (a.house ?? null) === s.house);
      const counted = here.filter((a) => counts(a, empMap.get(a.empId), settings)).length;
      if (s.shift !== "standby") expect(counted).toBeLessThanOrEqual(s.need);
    }
  });

  it("young staff never work nights", () => {
    const young = new Set(employees.filter((e) => e.role === "young").map((e) => e.id));
    expect(res.assignments.filter((a) => a.shift === "night" && young.has(a.empId))).toEqual([]);
  });

  it("one person is in one house per shift", () => {
    const seen = new Set<string>();
    for (const a of res.assignments) {
      const k = `${a.date}|${a.shift}|${a.empId}`;
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
  });

  it("each staffed night has exactly one backup", () => {
    const nights = new Map<string, Assignment[]>();
    for (const a of res.assignments.filter((x) => x.shift === "night" && !x.overlap)) nights.set(a.date, [...(nights.get(a.date) ?? []), a]);
    for (const crew of nights.values()) expect(crew.filter((a) => a.backup).length).toBe(1);
  });

  it("the on-call row is management only, every day", () => {
    const sb = res.assignments.filter((a) => a.shift === "standby");
    expect(sb.length).toBe(31);
    for (const a of sb) expect(empMap.get(a.empId)?.role).toBe("mgmt");
  });

  it("trainees are placed on top of the standard, never counted", () => {
    const trainees = new Set(employees.filter((e) => e.trainee).map((e) => e.id));
    const theirs = res.assignments.filter((a) => trainees.has(a.empId));
    expect(theirs.length).toBeGreaterThan(0);
    for (const a of theirs) expect(a.overlap).toBe(true);
  });

  it("never puts two shifts back to back (evening+night, night+next morning)", () => {
    const has = (e: string, d: string, s: string) => res.assignments.some((a) => a.empId === e && a.date === d && a.shift === s);
    for (const a of res.assignments.filter((x) => x.shift === "night")) {
      expect(has(a.empId, a.date, "evening")).toBe(false);
      const next = new Date(Date.parse(a.date) + 86400000).toISOString().slice(0, 10);
      expect(has(a.empId, next, "morning")).toBe(false);
    }
  });

  it("is deterministic for a seed", () => {
    const again = run(settings);
    expect(again.assignments.map((a) => a.id)).toEqual(res.assignments.map((a) => a.id));
  });

  it("follows each person's house: most day shifts of a one-house employee are in that house", () => {
    for (const e of employees.filter((x) => x.house !== "both" && x.role === "staff" && !x.trainee)) {
      const day = res.assignments.filter((a) => a.empId === e.id && a.house);
      if (day.length < 4) continue;
      expect(day.filter((a) => a.house === e.house).length / day.length).toBeGreaterThan(0.7);
    }
  });

  it("keeps hand-made placements in fresh mode, and everything in fill mode", () => {
    const manual = { ...res.assignments.find((a) => a.shift === "morning")!, manual: true };
    const fresh = run(settings, [manual], "fresh", 5);
    expect(fresh.assignments.some((a) => a.id === manual.id)).toBe(true);
    const partial = res.assignments.filter((_, i) => i % 3 !== 0);
    const filled = run(settings, partial, "fill", 9);
    const ids = new Set(filled.assignments.map((a) => a.id));
    for (const a of partial) expect(ids.has(a.id)).toBe(true);
    expect(filled.added).toBeGreaterThan(0);
  });
});

describe("rules to verify (off by default)", () => {
  it("are respected once turned on", () => {
    const s = defaultSettings();
    s.rules.maxOneNightWeek = true;
    s.rules.noConsecutiveNights = true;
    s.rules.newNoNight = true;
    s.rules.maxSixDays = true;
    const res = run(s, [], "fresh", 2);
    expect(violations(res.assignments, empMap, s, constraints)).toEqual([]);
    const fresh = new Set(employees.filter((e) => e.isNew).map((e) => e.id));
    expect(res.assignments.filter((a) => a.shift === "night" && fresh.has(a.empId))).toEqual([]);
  });

  it("young staff fill counted seats only when 'young staff count' is on", () => {
    const s = defaultSettings();
    s.rules.youngCounts = true;
    const res = run(s, [], "fresh", 4);
    expect(violations(res.assignments, empMap, s, constraints)).toEqual([]);
  });
});

describe("demo", () => {
  it("builds December with a couple of open seats and open swap requests", () => {
    const d = buildDemo();
    expect(d.schedules["2026-12"].length).toBeGreaterThan(450);
    expect(d.swaps.length).toBe(2);
  });
});
