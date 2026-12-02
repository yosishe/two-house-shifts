/** Dates are ISO `YYYY-MM-DD`; months `YYYY-MM`; times `HH:MM`. Week = Sunday (0) .. Saturday (6). */
export type ISODate = string;
export type MonthKey = string;
export type HHMM = string;

export type House = "arbel" | "tavor";
/** morning and evening are per house; night and standby are one row for the whole center. */
export type ShiftKind = "morning" | "evening" | "night" | "standby";
export type WorkShift = "morning" | "evening" | "night";

export type Role = "staff" | "young" | "mgmt";
export type HomeHouse = House | "both";

export interface FixedDay {
  dow: number;
  shift: WorkShift;
}

export interface Employee {
  id: string;
  name: string;
  role: Role;
  house: HomeHouse;
  /** Usual shifts per month (from the real pattern). */
  target: number;
  mix: Record<WorkShift, number>;
  fixed: FixedDay[];
  nightsPerMonth: number;
  weekendsPerMonth: number;
  /** Has done the night "גיבוי" role. */
  backup: boolean;
  /** In overlap (חפיפה): placed on top of the standard, never counted. */
  trainee: boolean;
  /** Joined recently (for the "new employee, no nights" rule to verify). */
  isNew: boolean;
  /** Management on-call days (0..6). */
  standbyDays: number[];
  /** Can lead a shift (אחראי/ת משמרת). */
  lead?: boolean;
  active?: boolean;
}

export interface Assignment {
  id: string;
  date: ISODate;
  shift: ShiftKind;
  /** null for night and standby. */
  house: House | null;
  empId: string;
  /** Night role "גיבוי". */
  backup?: boolean;
  /** Overlap (חפיפה): on top of the standard. */
  overlap?: boolean;
  /** Only when different from the usual hours. */
  start?: HHMM;
  end?: HHMM;
  /** Set by hand: the engine keeps it. */
  manual?: boolean;
}

/** "can" = the employee submitted the shift (הגשה); the others are marks on top of that. */
export type ConstraintLevel = "can" | "prefer" | "preferNot" | "cannot";

export interface Constraint {
  id: string;
  empId: string;
  date: ISODate;
  /** "day" = the whole day. */
  shift: WorkShift | "day";
  level: ConstraintLevel;
}

export type RuleId =
  | "youngNoNight"
  | "oneHousePerShift"
  | "overlapExtra"
  | "fridayNightTen"
  | "hoursOnlyWhenDifferent"
  | "nightBackup"
  | "standbyNotCounted"
  | "maxOneNightWeek"
  | "noConsecutiveNights"
  | "noMorningAfterNight"
  | "newNoNight"
  | "maxSixDays"
  | "youngCounts"
  | "sameWeekendPerson";

export interface Standard {
  /** [house][dow] seats */
  morning: Record<House, number[]>;
  evening: Record<House, number[]>;
  night: number[];
}

export interface ShiftHours {
  start: HHMM;
  end: HHMM;
}

export interface Settings {
  standard: Standard;
  hours: {
    morning: ShiftHours;
    evening: ShiftHours;
    night: ShiftHours;
    fridayNight: ShiftHours;
    standby: ShiftHours;
  };
  rules: Record<RuleId, boolean>;
}

export interface SwapRequest {
  id: string;
  assignmentId: string;
  empId: string;
  createdAt: string;
  status: "open" | "done" | "cancelled";
  note?: string;
}

export interface Slot {
  key: string;
  date: ISODate;
  shift: ShiftKind;
  house: House | null;
  /** Seats in the standard (0 for standby rows that are not counted). */
  need: number;
}

export interface Unfilled {
  slotKey: string;
  date: ISODate;
  shift: ShiftKind;
  house: House | null;
  missing: number;
  reason: string;
}
