import { describe, expect, it } from "vitest";
import { defaultSettings, demoConstraints, seedEmployees } from "./demo";
import { propose } from "./engine";
import { checkPlacement } from "./rules";
import { assignedCounts, markFor, setShiftMark, submittedCounts } from "./submissions";
import type { Constraint } from "./types";

const c = (date: string, shift: Constraint["shift"], level: Constraint["level"], empId = "x"): Constraint => ({ id: `${empId}-${date}-${shift}`, empId, date, shift, level });

describe("submissions", () => {
  it("a shift mark wins over a whole-day mark", () => {
    const cons = [c("2027-01-05", "day", "cannot"), c("2027-01-05", "night", "can")];
    expect(markFor(cons, "x", "2027-01-05", "night")).toBe("can");
    expect(markFor(cons, "x", "2027-01-05", "morning")).toBe("cannot");
    expect(markFor(cons, "x", "2027-01-06", "morning")).toBe(null);
  });

  it("setting one shift splits a whole-day mark into shifts; clearing removes only that shift", () => {
    let cons = [c("2027-01-05", "day", "preferNot")];
    cons = setShiftMark(cons, "x", "2027-01-05", "evening", "can");
    expect(["morning", "evening", "night"].map((s) => markFor(cons, "x", "2027-01-05", s as "morning"))).toEqual(["preferNot", "can", "preferNot"]);
    cons = setShiftMark(cons, "x", "2027-01-05", "night", null);
    expect(markFor(cons, "x", "2027-01-05", "night")).toBe(null);
    expect(cons.length).toBe(2);
  });

  it("counts submitted shifts as weekday morning / evening / night and weekend (Fri–Sat)", () => {
    // 2027-01-05 is a Tuesday, 2027-01-08 a Friday, 2027-01-09 a Saturday
    const cons = [c("2027-01-05", "morning", "can"), c("2027-01-05", "night", "prefer"), c("2027-01-06", "evening", "preferNot"), c("2027-01-08", "night", "can"), c("2027-01-09", "day", "can"), c("2027-01-07", "day", "cannot")];
    expect(submittedCounts(cons, "x", "2027-01")).toEqual({ morning: 1, evening: 1, night: 1, weekend: 4, total: 7 });
    const list = [{ id: "a", date: "2027-01-05", shift: "morning" as const, house: "arbel" as const, empId: "x" }, { id: "b", date: "2027-01-09", shift: "evening" as const, house: "tavor" as const, empId: "x" }];
    expect(assignedCounts(list, "x", "2027-01")).toEqual({ morning: 1, evening: 0, night: 0, weekend: 1, total: 2 });
  });

  it("once someone submitted for the month, a shift they did not submit is a warning, not a block", () => {
    const emp = seedEmployees().find((e) => e.role === "staff")!;
    const cons = [c("2027-01-05", "morning", "can", emp.id)];
    const ctx = { settings: defaultSettings(), own: [], constraints: cons };
    const i = checkPlacement(emp, "2027-01-06", "evening", "arbel", ctx);
    expect(i.some((x) => x.rule === "submission" && x.severity === "warn")).toBe(true);
    expect(checkPlacement(emp, "2027-01-05", "morning", "arbel", ctx).some((x) => x.rule === "submission")).toBe(false);
    // nobody who has not submitted at all gets the warning
    expect(checkPlacement(emp, "2027-01-06", "evening", "arbel", { ...ctx, constraints: [] }).length).toBe(0);
  });

  it("the engine only places people on shifts they submitted (or people who have not submitted at all)", () => {
    const employees = seedEmployees();
    const month = "2027-01";
    const constraints = demoConstraints(employees, month);
    const res = propose({ month, settings: defaultSettings(), employees, constraints, current: [], mode: "fresh", seed: 2 });
    const submitted = new Set(constraints.filter((x) => x.level === "can" || x.level === "prefer").map((x) => x.empId));
    for (const a of res.assignments) {
      if (a.shift === "standby" || !submitted.has(a.empId)) continue;
      const m = markFor(constraints, a.empId, a.date, a.shift as "morning");
      // "prefer not" is still a submitted shift: allowed, at a cost
      expect(m === "can" || m === "prefer" || m === "preferNot").toBe(true);
    }
  });

  it("demo leads: about ten experienced staff", () => {
    const leads = seedEmployees().filter((e) => e.lead);
    expect(leads.length).toBe(10);
    for (const e of leads) expect(e.role === "staff" && !e.isNew && !e.trainee).toBe(true);
  });
});
