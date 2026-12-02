import { describe, expect, it } from "vitest";
import { buildDemo } from "../domain/demo";
import { notSubmitted, saveConstraint } from "./Constraints";

describe("constraints screen helpers", () => {
  const s = buildDemo();
  it("lists who has not submitted for the month (the demo leaves a few out)", () => {
    const miss = notSubmitted(s, "2027-01");
    expect(miss.length).toBeGreaterThan(0);
    expect(miss.every((e) => e.role !== "mgmt")).toBe(true);
  });
  it("saves one constraint per employee, day and shift; editing replaces it", () => {
    const e = s.employees.find((x) => x.role === "staff")!;
    const a = saveConstraint(s, { empId: e.id, date: "2027-01-12", shift: "evening", level: "cannot" });
    const b = saveConstraint(a, { empId: e.id, date: "2027-01-12", shift: "evening", level: "preferNot" });
    const mine = b.constraints.filter((c) => c.empId === e.id && c.date === "2027-01-12" && c.shift === "evening");
    expect(mine.map((c) => `${c.shift}:${c.level}`)).toEqual(["evening:preferNot"]);
    const c = saveConstraint(b, { empId: e.id, date: "2027-01-12", shift: "morning", level: "cannot" });
    expect(c.constraints.filter((x) => x.empId === e.id && x.date === "2027-01-12" && (x.shift === "evening" || x.shift === "morning")).length).toBe(2);
    const moved = saveConstraint(c, { empId: e.id, date: "2027-01-13", shift: "morning", level: "cannot" }, `c-${e.id}-2027-01-12-morning`);
    expect(moved.constraints.some((x) => x.id === `c-${e.id}-2027-01-12-morning`)).toBe(false);
    expect(moved.constraints.some((x) => x.id === `c-${e.id}-2027-01-13-morning`)).toBe(true);
  });
});
