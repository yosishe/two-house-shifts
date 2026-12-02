import { describe, expect, it } from "vitest";
import { candidatesFor, isHardToSwap } from "./candidates";
import { buildDemo } from "./demo";

const s = buildDemo();
const month = "2026-12";
const ctx = { month, settings: s.settings, employees: s.employees, constraints: s.constraints, assignments: s.schedules[month] };
const list = s.schedules[month];

describe("replacement candidates", () => {
  const a = list.find((x) => x.shift === "night" && x.date === "2026-12-10")!;
  const res = candidatesFor({ date: a.date, shift: a.shift, house: a.house, replacing: a }, ctx);

  it("never offers someone an absolute rule blocks, and counts them instead", () => {
    const young = new Set(s.employees.filter((e) => e.role !== "staff").map((e) => e.id));
    expect(res.candidates.some((c) => young.has(c.emp.id))).toBe(false);
    expect(res.candidates.some((c) => c.emp.id === a.empId)).toBe(false);
    const sameNight = list.filter((x) => x.date === a.date && x.shift === "night" && x.empId !== a.empId).map((x) => x.empId);
    for (const id of sameNight) expect(res.candidates.some((c) => c.emp.id === id)).toBe(false);
    expect(res.blocked).toBeGreaterThan(0);
  });

  it("gives every candidate a reason, best fits first", () => {
    expect(res.candidates.length).toBeGreaterThan(0);
    for (const c of res.candidates) expect(c.pros.length + c.cons.length).toBeGreaterThan(0);
    const firstWarn = res.candidates.findIndex((c) => c.verdict === "warn");
    if (firstWarn > 0) expect(res.candidates.slice(firstWarn).every((c) => c.verdict === "warn")).toBe(true);
  });

  it("names the conflicts of a candidate (e.g. a morning after this night)", () => {
    const withMorning = res.candidates.find((c) => list.some((x) => x.empId === c.emp.id && x.date === "2026-12-11" && x.shift === "morning"));
    if (withMorning) expect(withMorning.cons.join(" ")).toContain("בוקר");
  });

  it("marks some seats as hard to swap, not all", () => {
    const seats = list.filter((x) => x.shift !== "standby" && !x.overlap);
    const hard = seats.filter((x) => isHardToSwap(x, ctx)).length;
    expect(hard).toBeGreaterThan(0);
    expect(hard).toBeLessThan(seats.length / 2);
  });
});
