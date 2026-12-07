/**
 * Core Business Logic for Hospital HR System
 */

export const GRACE_PERIOD_MINUTES = 15;
export const EARLY_LEAVE_GRACE_MINUTES = 15;
export const OVERTIME_RATE = 1.5;
// Hospital policy update: income tax and social insurance are no longer
// auto-deducted from payroll. Constants kept (zeroed) so existing call
// sites and historical payroll columns remain valid.
export const TAX_RATE = 0;
export const INSURANCE_RATE = 0;
export const NIGHT_SHIFT_ALLOWANCE_RATE = 0.15; // 15% of base for night shift
export const HAZARD_ALLOWANCE_RATE = 0.10;      // 10% of base for hazard pay
export const HOURLY_OVERTIME_DIVISOR = 160;     // Monthly hours = 20 days * 8 hours

/**
 * The single timezone every attendance and payroll wall-clock read resolves in.
 *
 * Deliberately pinned rather than taken from the host's TZ: a container that
 * boots in UTC would silently shift every shift boundary by three hours and
 * re-create the very miscalculation this constant exists to prevent. Iraq has
 * observed no DST since 2008, so the fixed offset below stays in step with it.
 */
export const ATTENDANCE_TIMEZONE = 'Asia/Baghdad';
const BAGHDAD_OFFSET = '+03:00';

/** Start of the working day used when a roster carries no usable shift window. */
export const DEFAULT_SHIFT_START_MINUTES = 8 * 60;

const TIME_OF_DAY_RE = /^(\d{1,2}):(\d{2})(?::\d{2})?$/;

/**
 * Parse "HH:mm", "H:mm", or "h:mm AM/PM" into minutes from midnight.
 *
 * Returns null for missing or malformed values instead of falling back to 0 —
 * a silent midnight fallback makes every punch look like a full day of lateness.
 */
export function parseTimeOfDay(timeStr: string | null | undefined): number | null {
  if (typeof timeStr !== 'string') return null;
  const cleaned = timeStr.trim().toUpperCase();
  if (!cleaned) return null;

  const meridiem = /\b(AM|PM)\b/.exec(cleaned)?.[1] ?? null;
  const match = TIME_OF_DAY_RE.exec(cleaned.replace(/\s*(AM|PM)\s*$/, '').trim());
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (minutes > 59) return null;

  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'PM' && hours < 12) hours += 12;
    if (meridiem === 'AM' && hours === 12) hours = 0;
  } else if (hours > 24) {
    return null;
  }
  if (hours === 24) {
    if (minutes !== 0) return null;
    hours = 0;
  }

  return hours * 60 + minutes;
}

export type ShiftWindow = { startMins: number; endMins: number | null };

/**
 * What a roster template says about a day.
 *
 * `rest` and `none` both mean "no working window", but they are not the same
 * thing: `rest` is a deliberate day off, so showing up is voluntary overtime,
 * while `none` is missing or unreadable roster data that still needs a default
 * to score against.
 */
export type ShiftWindowResolution =
  | ({ kind: 'window' } & ShiftWindow)
  | { kind: 'rest' }
  | { kind: 'none' };

/**
 * Resolve a roster template into a real working window.
 *
 * Only an explicit `OFF` shift type (or a template whose own name is `OFF`)
 * is treated as a rest day.  A template whose `startTime` equals `endTime`
 * (e.g. "08:00"–"08:00") is a 24-hour shift: `shiftWindowAbs` and
 * `resolveShiftWindowAbsolute` both add +24 h when `end <= start`, so the
 * window is correctly computed without any special-casing here.
 */
export function resolveTemplateWindow(
  template: { name?: string | null; startTime?: string | null; endTime?: string | null } | null | undefined,
  shiftTypeName?: string | null,
): ShiftWindowResolution {
  if (isOffShiftType(shiftTypeName) || isOffShiftType(template?.name)) return { kind: 'rest' };
  if (!template) return { kind: 'none' };

  const startMins = parseTimeOfDay(template.startTime);
  if (startMins == null) return { kind: 'none' };

  const endMins = parseTimeOfDay(template.endTime);

  return { kind: 'window', startMins, endMins };
}

/** Duration in minutes, wrapping overnight shifts (e.g. 20:00 → 08:00 = 12h). */
export function shiftDurationMinutes(startMins: number, endMins: number): number {
  if (endMins <= startMins) return (24 * 60 - startMins) + endMins;
  return endMins - startMins;
}

export function isOffShiftType(type?: string | null): boolean {
  const upper = (type || '').trim().toUpperCase();
  return upper === 'OFF' || upper.includes('OFF');
}

/** Friday in Asia/Baghdad (Jum'a). */
export function isBaghdadFriday(date: Date): boolean {
  const weekday = date.toLocaleDateString('en-US', { timeZone: ATTENDANCE_TIMEZONE, weekday: 'short' });
  return weekday === 'Fri';
}

/** The "YYYY-MM-DD" Baghdad calendar day an instant falls on. */
export function baghdadDateKey(date: Date): string {
  return date.toLocaleDateString('en-CA', { timeZone: ATTENDANCE_TIMEZONE });
}

/**
 * The stored day marker for the Baghdad calendar day an instant falls on.
 *
 * Attendance rows key their `date` column to UTC midnight of the local calendar
 * day. Everything that reads or writes that column must go through here so a
 * punch and its roster row can never land on different days.
 */
export function baghdadDayStart(date: Date): Date {
  return new Date(`${baghdadDateKey(date)}T00:00:00.000Z`);
}

/**
 * Inclusive start / exclusive end for a single Baghdad calendar day.
 *
 * Roster and attendance `@db.Date` rows must be matched by this window, not by
 * exact Date equality: a value written as local midnight (`…T00:00+03:00`) is
 * 21:00 UTC the day before, and an equality check against UTC midnight misses it.
 */
export function rosterDayFilter(day: Date): { gte: Date; lt: Date } {
  const start = baghdadDayStart(day);
  return { gte: start, lt: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

/** Advance `day` by N Baghdad calendar days (Iraq has no DST, so 24h steps are safe). */
export function addBaghdadDays(day: Date, days: number): Date {
  return new Date(baghdadDayStart(day).getTime() + days * 24 * 60 * 60 * 1000);
}

/** Default payroll cycle: 26th of the previous month → 25th of the selected month. */
export const DEFAULT_PAYROLL_CYCLE_START_DAY = 26;
export const DEFAULT_PAYROLL_CYCLE_END_DAY = 25;

function isoDay(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Clamp a day-of-month onto a real calendar day (Feb 31 → 28/29). */
export function clampDayOfMonth(year: number, month: number, day: number): number {
  const last = new Date(year, month, 0).getDate();
  return Math.min(Math.max(1, Math.round(day) || 1), last);
}

/**
 * Resolve the inclusive Baghdad cycle window for a payroll period.
 *
 * When start day is after end day (26 → 25) the window starts in the previous
 * month. When start ≤ end (1 → 30) both ends fall in the selected month.
 */
export function resolvePayrollCycleBounds(
  periodYear: number,
  periodMonth: number,
  cycleStartDay = DEFAULT_PAYROLL_CYCLE_START_DAY,
  cycleEndDay = DEFAULT_PAYROLL_CYCLE_END_DAY,
): { start: Date; end: Date; startKey: string; endKey: string } {
  const rawStart = Math.min(31, Math.max(1, Math.round(Number(cycleStartDay)) || DEFAULT_PAYROLL_CYCLE_START_DAY));
  const rawEnd = Math.min(31, Math.max(1, Math.round(Number(cycleEndDay)) || DEFAULT_PAYROLL_CYCLE_END_DAY));

  let startYear = periodYear;
  let startMonth = periodMonth;
  if (rawStart > rawEnd) {
    startMonth -= 1;
    if (startMonth < 1) {
      startMonth = 12;
      startYear -= 1;
    }
  }

  const startDay = clampDayOfMonth(startYear, startMonth, rawStart);
  const endDay = clampDayOfMonth(periodYear, periodMonth, rawEnd);
  const startKey = isoDay(startYear, startMonth, startDay);
  const endKey = isoDay(periodYear, periodMonth, endDay);
  return {
    start: new Date(`${startKey}T00:00:00.000Z`),
    end: new Date(`${endKey}T00:00:00.000Z`),
    startKey,
    endKey,
  };
}

/**
 * Strip time components to 0 (midnight) before comparing or iterating calendar dates.
 * Handles both local time and UTC 23:59:59 timestamps without rolling over into the next day.
 */
export function stripTimeToZero(d: Date): Date {
  const copy = new Date(d);
  if (copy.getUTCHours() === 23) {
    copy.setUTCHours(0, 0, 0, 0);
  }
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** Inclusive start / exclusive end for Prisma `@db.Date` queries over a cycle. */
export function payrollCycleDateFilter(start: Date, end: Date): { gte: Date; lt: Date } {
  return { gte: baghdadDayStart(stripTimeToZero(start)), lt: addBaghdadDays(stripTimeToZero(end), 1) };
}

/**
 * Expected working days between two inclusive Baghdad calendar dates.
 * Fridays are skipped when `excludeFridays` is true, unless overridden.
 */
export function countExpectedWorkingDaysBetween(
  start: Date,
  end: Date,
  fridayOverrideKeys?: Set<string>,
  excludeFridays = true,
  rosteredOffKeys?: Set<string>,
): number {
  let expected = 0;
  const cleanStart = stripTimeToZero(start);
  const cleanEnd = stripTimeToZero(end);

  let cursor = baghdadDayStart(cleanStart);
  const last = baghdadDayStart(cleanEnd);
  if (cursor.getTime() > last.getTime()) return 0;

  while (cursor.getTime() <= last.getTime()) {
    const iso = baghdadDateKey(cursor);
    if (!rosteredOffKeys?.has(iso)) {
      if (excludeFridays && isBaghdadFriday(cursor)) {
        if (fridayOverrideKeys?.has(iso)) expected++;
      } else {
        expected++;
      }
    }
    cursor = addBaghdadDays(cursor, 1);
  }
  return Math.max(0, expected);
}

/**
 * Friday is a weekly rest day unless a working (non-OFF) roster shift is assigned.
 * That assigned shift is the overtime / weekend-work override.
 */
export function isRestDay(date: Date, shiftType?: string | null): boolean {
  if (!isBaghdadFriday(date)) return false;
  return !shiftType || isOffShiftType(shiftType);
}

/**
 * Calendar days in a month the employee was actually expected to work.
 *
 * Fridays are skipped unless a working shift overrides them, and any date the
 * roster assigns as a day off is skipped outright. Without that second rule the
 * baseline is roster-blind: an employee correctly staying home on an assigned
 * OFF weekday shows up as an unexcused absence and is docked for it.
 *
 * @param rosteredOffKeys `YYYY-MM-DD` (Baghdad) dates the roster marks as off.
 */
export function countExpectedWorkingDays(
  periodYear: number,
  periodMonth: number,
  fridayOverrideKeys?: Set<string>,
  excludeFridays = true,
  rosteredOffKeys?: Set<string>,
): number {
  const totalDays = new Date(periodYear, periodMonth, 0).getDate();
  const start = new Date(`${isoDay(periodYear, periodMonth, 1)}T00:00:00.000Z`);
  const end = new Date(`${isoDay(periodYear, periodMonth, totalDays)}T00:00:00.000Z`);
  return countExpectedWorkingDaysBetween(start, end, fridayOverrideKeys, excludeFridays, rosteredOffKeys);
}

/**
 * Count approved-leave weekdays, skipping Fridays and rostered days off.
 *
 * Leave spent on a day that was never expected must not consume leave credit,
 * or the employee is charged twice for one day away.
 */
export function countLeaveWeekdays(
  start: Date,
  end: Date,
  excludeFridays = true,
  rosteredOffKeys?: Set<string>,
): number {
  let count = 0;
  const cursor = new Date(start);
  cursor.setHours(12, 0, 0, 0);
  const last = new Date(end);
  last.setHours(12, 0, 0, 0);
  while (cursor <= last) {
    const restingByRoster = rosteredOffKeys?.has(baghdadDateKey(cursor)) ?? false;
    if (!restingByRoster && (!excludeFridays || !isBaghdadFriday(cursor))) count++;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

/**
 * Grace is a threshold, not a discount.
 *
 * Inside the window the miss is forgiven entirely. Once the window is
 * exceeded the billed minutes are the full miss (`actual − scheduled`),
 * never `miss − grace`.
 */
export function graceThresholdMinutes(missedMinutes: number, grace = GRACE_PERIOD_MINUTES): number {
  if (!Number.isFinite(missedMinutes) || missedMinutes <= 0) return 0;
  const gate = Number.isFinite(grace) ? Math.max(0, grace) : GRACE_PERIOD_MINUTES;
  return missedMinutes <= gate ? 0 : missedMinutes;
}

/** @deprecated Use {@link graceThresholdMinutes}. Kept as the payroll alias. */
export function penalizableLateMinutes(lateMinutes: number, grace = GRACE_PERIOD_MINUTES): number {
  return graceThresholdMinutes(lateMinutes, grace);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

const BAGHDAD_WALL_TIME_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: ATTENDANCE_TIMEZONE,
  hourCycle: 'h23',
  hour: '2-digit',
  minute: '2-digit',
});

/**
 * Minutes from midnight of an instant as read off a Baghdad wall clock.
 *
 * Pinned to the h23 hour cycle: h24 locales report midnight as "24:00", which
 * would push an after-midnight punch a full day past its shift start.
 */
export function baghdadWallMinutes(date: Date): number {
  const parts = BAGHDAD_WALL_TIME_FMT.formatToParts(date);
  const hours = Number(parts.find(p => p.type === 'hour')?.value ?? NaN);
  const minutes = Number(parts.find(p => p.type === 'minute')?.value ?? NaN);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    throw new RangeError(`Cannot read Baghdad wall time from ${date.toISOString()}`);
  }
  return (hours % 24) * 60 + minutes;
}

function shiftWindowAbs(
  checkIn: Date,
  startHour: number,
  startMinute: number,
  endHour: number,
  endMinute: number,
): { start: Date; end: Date } {
  const dateStr = baghdadDateKey(checkIn);
  const start = new Date(`${dateStr}T${pad2(startHour)}:${pad2(startMinute)}:00.000${BAGHDAD_OFFSET}`);
  let end = new Date(`${dateStr}T${pad2(endHour)}:${pad2(endMinute)}:00.000${BAGHDAD_OFFSET}`);
  if (end.getTime() <= start.getTime()) {
    end = new Date(end.getTime() + 24 * 60 * 60 * 1000);
  }
  return { start, end };
}

export type AttendanceArrivalStatus = 'ON_TIME' | 'EARLY' | 'LATE';
export type AttendanceCalcStatus =
  | AttendanceArrivalStatus
  | 'EARLY_LEAVE'
  | 'LATE_AND_EARLY_LEAVE'
  | 'COMPLETED';

export type BreakAllowanceSetting = {
  allowedBreakMinutes?: number | null;
  deductExcessBreakOnly?: boolean | null;
};

/**
 * Computes excess break minutes beyond the department allowance and the
 * break minutes that should actually be deducted from worked hours.
 */
export function computeDeductibleBreakMinutes(
  totalBreakMinutes: number,
  setting?: BreakAllowanceSetting | null,
): { excessBreakMinutes: number; deductibleBreakMinutes: number } {
  const safeTotal = Math.max(0, Number.isFinite(totalBreakMinutes) ? totalBreakMinutes : 0);
  const allowed = Math.max(0, Number(setting?.allowedBreakMinutes ?? 0) || 0);
  const excessBreakMinutes = Math.max(0, safeTotal - allowed);
  const deductibleBreakMinutes = setting?.deductExcessBreakOnly ? excessBreakMinutes : safeTotal;
  return { excessBreakMinutes, deductibleBreakMinutes };
}

export type AttendanceCalc = {
  status: AttendanceCalcStatus;
  hoursWorked: number;
  lateMinutes: number;
  breakMinutes: number;
  excessBreakMinutes: number;
  earlyLeaveMinutes: number;
  penalizableLateMinutes: number;
};

/**
 * Arrival lateness and early leave are independent. Clock-out may add an
 * early-leave score; it must never invent a new late score or hide one that
 * clock-in already stored. When both are present the status names both.
 */
export function resolveCombinedAttendanceStatus(
  lateMinutes: number,
  earlyLeaveMinutes: number,
  arrivalStatus: string = 'ON_TIME',
): AttendanceCalcStatus | 'OVERTIME' | string {
  const late = Math.max(0, lateMinutes);
  const early = Math.max(0, earlyLeaveMinutes);
  if (arrivalStatus === 'OVERTIME') return 'OVERTIME';
  if (late > 0 && early > 0) return 'LATE_AND_EARLY_LEAVE';
  if (early > 0) return 'EARLY_LEAVE';
  if (arrivalStatus === 'LATE') return 'LATE';
  if (arrivalStatus === 'EARLY' || arrivalStatus === 'ON_TIME') return 'COMPLETED';
  return arrivalStatus || 'COMPLETED';
}

/**
 * Match a punch pair against an assigned ShiftTemplate window.
 *
 * Clock-in:
 *  - within grace of start → ON_TIME, lateMinutes = 0
 *  - earlier → EARLY
 *  - later than grace → LATE, lateMinutes = actual − start (full miss)
 *
 * Clock-out:
 *  - compared to template endTime (overnight-safe via absolute Baghdad timestamps)
 *  - within grace of end → COMPLETED, earlyLeaveMinutes = 0, payable hours
 *    are not reduced below the scheduled duration
 *  - earlier than that → EARLY_LEAVE, earlyLeaveMinutes = end − actual (full miss)
 *
 * Hours are exact (checkOut − checkIn − breaks), then lifted to scheduled
 * duration when the checkout sits inside the early-leave grace window.
 */
export function calculateAttendance(
  checkIn: Date,
  checkOut: Date | null,
  shiftType: 'DAY' | 'NIGHT',
  shiftStartHour: number,
  shiftStartMinute: number,
  breakMinutes: number = 0,
  shiftEndHour?: number,
  shiftEndMinute?: number,
  graceMinutes: number = GRACE_PERIOD_MINUTES,
  breakSetting?: BreakAllowanceSetting | null,
): AttendanceCalc {
  const { excessBreakMinutes, deductibleBreakMinutes } = computeDeductibleBreakMinutes(breakMinutes, breakSetting);
  const startMins = shiftStartHour * 60 + shiftStartMinute;
  const defaultDurationH = shiftType === 'NIGHT' ? 10 : 8;
  const endMins = (shiftEndHour != null && shiftEndMinute != null)
    ? shiftEndHour * 60 + shiftEndMinute
    : (startMins + defaultDurationH * 60) % (24 * 60);
  const resolvedEndHour = Math.floor(endMins / 60);
  const resolvedEndMinute = endMins % 60;

  const actualCheckInMinutes = baghdadWallMinutes(checkIn);
  const calculatedLateMinutes = actualCheckInMinutes - startMins;
  const lateMinutes = graceThresholdMinutes(calculatedLateMinutes, graceMinutes);

  let arrivalStatus: AttendanceArrivalStatus = 'ON_TIME';
  if (calculatedLateMinutes < 0) arrivalStatus = 'EARLY';
  else if (lateMinutes > 0) arrivalStatus = 'LATE';

  const penalizableLate = lateMinutes;
  let hoursWorked = 0;
  let earlyLeaveMinutes = 0;
  let status: AttendanceCalc['status'] = arrivalStatus;

  if (checkOut) {
    const rawHours = (checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60);
    const actualHours = Math.min(Math.max(0, rawHours - (deductibleBreakMinutes / 60)), 24);

    const { start: shiftStartAbs, end: shiftEndAbs } = shiftWindowAbs(
      checkIn, shiftStartHour, shiftStartMinute, resolvedEndHour, resolvedEndMinute,
    );
    const scheduledHours = Math.min(
      24,
      Math.max(0, (shiftEndAbs.getTime() - shiftStartAbs.getTime()) / (1000 * 60 * 60) - (deductibleBreakMinutes / 60)),
    );

    const minutesBeforeEnd = Math.round((shiftEndAbs.getTime() - checkOut.getTime()) / 60000);
    earlyLeaveMinutes = graceThresholdMinutes(minutesBeforeEnd, graceMinutes);

    if (earlyLeaveMinutes === 0) {
      hoursWorked = Math.max(actualHours, scheduledHours);
    } else {
      hoursWorked = actualHours;
    }
    status = resolveCombinedAttendanceStatus(lateMinutes, earlyLeaveMinutes, arrivalStatus) as AttendanceCalcStatus;
  }

  return {
    status,
    hoursWorked: parseFloat(hoursWorked.toFixed(2)),
    lateMinutes,
    breakMinutes,
    excessBreakMinutes,
    earlyLeaveMinutes,
    penalizableLateMinutes: penalizableLate,
  };
}

/** Coerce Prisma Decimals / strings / null to a finite number (never NaN). */
function n(value: unknown): number {
  const x = Number(value);
  return Number.isFinite(x) ? x : 0;
}

/** Round currency values to nearest integer (standard for IQD). */
export function roundCurrency(value: number): number {
  return Math.round(n(value));
}

/**
 * Calculate monthly payroll for an employee.
 *
 * Annual increases are NOT added here — `employee.baseSalary` already
 * reflects every past increase applied to the contract.
 *
 *   Net Pay = Base Salary + Bonuses + Allowances
 *             − Deductions − Absence Penalty − Late Penalty − Taxes
 *
 * Allowances = overtime pay + night-shift allowance + hazard allowance.
 * Bonuses    = otherAllowances (period bonuses).
 *
 * Time-shortfall penalty: monthly `lateMinutes + earlyLeaveMinutes` converted
 * to hours and billed at the employee's hourly wage
 * (`baseSalary / (expectedWorkingDays × 8)`). Grace is applied per punch when
 * those minute fields are written — never against the monthly sum.
 */
export function calculatePayroll(params: {
  baseSalary: number;
  overtimeHours: number;
  nightShiftDays: number;
  includeHazardPay: boolean;
  otherAllowances?: number;
  otherDeductions?: number;
  totalLateMinutes?: number;
  totalEarlyLeaveMinutes?: number;
  periodMonth?: number;
  periodYear?: number;
  uniqueAttendanceDays?: number;
  approvedFullDayLeaves?: number;
  fridayOverrideDays?: number;
  /** Exact Friday-override dates. Preferred over the `fridayOverrideDays` count. */
  fridayOverrideDateKeys?: string[];
  /** `YYYY-MM-DD` dates the roster assigns off, excluded from expected days. */
  restDayKeys?: string[];
  excludeFridays?: boolean;
  /** When true, Fridays count as expected work; when false, Fridays are rest days. Takes precedence over excludeFridays if provided. */
  includeFridays?: boolean;
  /** Day-of-month the cycle starts (previous month when greater than `cycleEndDay`). */
  cycleStartDay?: number;
  /** Day-of-month the cycle ends in the selected period month. */
  cycleEndDay?: number;
  /** Optional reference date for mid-month calculation capping (defaults to current date). */
  asOfDate?: Date;
  isAttendanceExempt?: boolean;
  /**
   * Whether today's record already has a clock-in.
   * When true the in-progress-shift adjustment is bypassed — the attendance
   * row already carries the correct lateMinutes from the punch.
   */
  todayHasClockIn?: boolean;
  /**
   * Today's scheduled shift start in Baghdad wall-clock minutes past midnight
   * (e.g. 08:00 → 480). Required for the in-progress late penalty.
   */
  todayShiftStartMins?: number;
  /**
   * Today's scheduled shift end in Baghdad wall-clock minutes past midnight
   * (e.g. 17:00 → 1020). Required to decide whether the shift has finished.
   */
  todayShiftEndMins?: number;
}): {
  overtimePay: number;
  nightShiftAllowance: number;
  hazardAllowance: number;
  otherAllowances: number;
  grossPay: number;
  taxDeduction: number;
  insuranceDeduction: number;
  otherDeductions: number;
  totalLateMinutes: number;
  lateMinutes: number;
  latePenalty: number;
  absentDays: number;
  absencePenalty: number;
  netPay: number;
} {
  const baseSalary = n(params.baseSalary);
  const overtimeHours = n(params.overtimeHours);
  const nightShiftDays = n(params.nightShiftDays);
  const bonuses = n(params.otherAllowances);
  const deductions = n(params.otherDeductions);
  const totalLateMinutes = n(params.totalLateMinutes);
  const totalEarlyLeaveMinutes = n(params.totalEarlyLeaveMinutes);
  const periodMonth = n(params.periodMonth) || new Date().getMonth() + 1;
  const periodYear = n(params.periodYear) || new Date().getFullYear();
  const approvedFullDayLeaves = n(params.approvedFullDayLeaves);

  const restDayKeys = new Set(params.restDayKeys ?? []);

  // Exact dates when the caller has them. The count-based fallback only knows
  // how many Fridays were overridden, so it tags the earliest ones in the month
  // — fine for a total, but it can collide with a specific rostered day off.
  const fridayOverrideKeys = new Set<string>();
  if (params.fridayOverrideDateKeys?.length) {
    for (const key of params.fridayOverrideDateKeys) fridayOverrideKeys.add(key);
  } else {
    const overrideCount = Math.max(0, Math.round(n(params.fridayOverrideDays)));
    if (overrideCount > 0) {
      const totalDays = new Date(periodYear, periodMonth, 0).getDate();
      let tagged = 0;
      for (let day = 1; day <= totalDays && tagged < overrideCount; day++) {
        const iso = `${periodYear}-${String(periodMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const noon = new Date(`${iso}T12:00:00.000${BAGHDAD_OFFSET}`);
        if (isBaghdadFriday(noon) && !restDayKeys.has(iso)) {
          fridayOverrideKeys.add(iso);
          tagged++;
        }
      }
    }
  }

  const excludeFridays = params.includeFridays !== undefined
    ? !params.includeFridays
    : params.excludeFridays !== false;
  const useCycle = params.cycleStartDay != null || params.cycleEndDay != null;
  const cycle = useCycle
    ? resolvePayrollCycleBounds(periodYear, periodMonth, params.cycleStartDay, params.cycleEndDay)
    : null;
  const overrideKeys = excludeFridays ? fridayOverrideKeys : undefined;

  // ── Two separate working-day counts ───────────────────────────────────────
  //
  // totalCycleDays   — total contracted period used as the denominator for
  //                    daily rate (dailyBase) and hourly wage. If excludeFridays
  //                    is true, the number of Fridays in that cycle is subtracted
  //                    from totalCycleDays so the daily rate is divided by ~26
  //                    instead of 30.
  //
  // elapsedWorkingDays — working days within the cycle window capped at TODAY,
  //                    ensuring future days are not penalized as absences.
  //
  const now = params.asOfDate ?? new Date();
  const isCurrentMonth = periodYear === now.getFullYear() && periodMonth === (now.getMonth() + 1);

  // Exact calendar days in the payroll month — used as the daily-rate denominator
  // so the rate is always proportional to the real month length (28–31 days).
  const daysInMonth = new Date(periodYear, periodMonth, 0).getDate();

  const cycleStart = cycle
    ? cycle.start
    : new Date(`${isoDay(periodYear, periodMonth, 1)}T00:00:00.000Z`);
  const totalDays  = daysInMonth;
  const cycleEnd   = cycle
    ? cycle.end
    : new Date(`${isoDay(periodYear, periodMonth, totalDays)}T00:00:00.000Z`);

  // Strip time components before taking the difference to prevent overcounting if cycleEnd is 23:59:59
  const cleanCycleStart = stripTimeToZero(cycleStart);
  const cleanCycleEnd = stripTimeToZero(cycleEnd);

  // If the cycle spans the exact calendar month (or when no custom cycle bounds are provided),
  // raw calendar days is strictly daysInMonth. Otherwise, calculate days between stripped dates.
  // CRITICAL: A month calculation must NEVER exceed daysInMonth (e.g. 30 days in September).
  const isExactCalendarMonth = !cycle || (cycle.startKey === isoDay(periodYear, periodMonth, 1) && cycle.endKey === isoDay(periodYear, periodMonth, daysInMonth));
  const rawCalendarDays = Math.min(
    daysInMonth,
    isExactCalendarMonth
      ? daysInMonth
      : Math.max(1, Math.round((cleanCycleEnd.getTime() - cleanCycleStart.getTime()) / (24 * 60 * 60 * 1000)) + 1)
  );

  let cycleFridays = 0;
  let cursor = baghdadDayStart(cleanCycleStart);
  const cycleEndMs = baghdadDayStart(cleanCycleEnd).getTime();
  while (cursor.getTime() <= cycleEndMs) {
    if (isBaghdadFriday(cursor)) cycleFridays++;
    cursor = addBaghdadDays(cursor, 1);
  }

  const totalCycleDays = Math.min(
    daysInMonth,
    Math.max(1, excludeFridays ? rawCalendarDays - cycleFridays : rawCalendarDays)
  );

  // ── Elapsed-days window ────────────────────────────────────────────────────
  //
  // SCOPE RULE: elapsed-day counts for absence purposes must be anchored to the
  // START of periodMonth (day 1), not to cleanCycleStart which may fall in the
  // previous calendar month when cycleStartDay > cycleEndDay (e.g. 26 → 25).
  //
  // The cross-month window (Aug 26 → Oct 25) is only used for the daily-rate
  // denominator (totalCycleDays). Absence scoring must never charge an employee
  // for days that belong to the prior calendar month.
  //
  // effectiveCycleEnd: cap to today when mid-month, never past the cycle end.
  const todayDate = Math.min(now.getDate(), daysInMonth);
  const todayCycleEnd = new Date(`${isoDay(periodYear, periodMonth, todayDate)}T00:00:00.000Z`);
  const effectiveCycleEnd = isCurrentMonth
    ? new Date(Math.min(todayCycleEnd.getTime(), cleanCycleEnd.getTime()))
    : cleanCycleEnd;

  // elapsedStart: always the first day of the period month so prior-month days
  // (Sep 26-30 in a cycle running Aug 26 → Oct 25) are never counted.
  const periodMonthStart = new Date(`${isoDay(periodYear, periodMonth, 1)}T00:00:00.000Z`);
  // For a non-current month the elapsed window is the full calendar month
  // (or the portion of the cycle inside this month, whichever is smaller).
  const elapsedStart = periodMonthStart;
  const elapsedEnd   = isCurrentMonth ? effectiveCycleEnd : cleanCycleEnd;
  // Clamp elapsedEnd to within the period month so it never trails into next month.
  const periodMonthEnd = new Date(`${isoDay(periodYear, periodMonth, daysInMonth)}T00:00:00.000Z`);
  const clampedElapsedEnd = new Date(Math.min(elapsedEnd.getTime(), periodMonthEnd.getTime()));

  const rawElapsedWorkingDays = clampedElapsedEnd.getTime() < elapsedStart.getTime()
    ? 0
    : countExpectedWorkingDaysBetween(elapsedStart, clampedElapsedEnd, overrideKeys, excludeFridays, restDayKeys);
  const elapsedWorkingDays = Math.min(rawElapsedWorkingDays, totalCycleDays, daysInMonth);
  // ─────────────────────────────────────────────────────────────────────────

  // Missing attendance data must NOT be treated as "zero days worked" —
  // that used to set absencePenalty ≈ baseSalary and wipe net pay down
  // to (bonuses − deductions). Omit uniqueAttendanceDays → assume present.
  const attendanceProvided =
    params.uniqueAttendanceDays !== undefined && params.uniqueAttendanceDays !== null;

  // workedDays strictly represents the number of distinct days the employee actually checked in
  const workedDays = attendanceProvided
    ? n(params.uniqueAttendanceDays)
    : elapsedWorkingDays;

  // ── expectedDaysToDate ────────────────────────────────────────────────────
  //
  // This is the number of days the employee was EXPECTED to work up to today
  // (or up to the end of the period for a completed month).
  //
  // Calendar-days cap: strictly the days elapsed inside the current period month
  // (not the cross-month cycle window).
  // CRITICAL: Neither elapsedCalendarDays nor expectedDaysToDate may ever exceed daysInMonth.
  //
  // For excludeFridays=true: count working days (Mon-Thu, Sat-Sun) from day 1
  //   of periodMonth up to today (or last day if complete). elapsedWorkingDays
  //   was already computed using elapsedStart=periodMonth day 1, so it is correct.
  //
  // For excludeFridays=false: count all calendar days elapsed this period month.
  const elapsedCalendarDays = Math.min(
    daysInMonth,
    isCurrentMonth ? Math.min(now.getDate(), daysInMonth) : daysInMonth
  );
  const expectedDaysToDate = Math.min(
    daysInMonth,
    excludeFridays ? elapsedWorkingDays : elapsedCalendarDays
  );

  // Absence = expectedDaysToDate - workedDays (and approved leaves so they aren't penalized for HR-approved time off).
  // CRITICAL: absentDays must never exceed expectedDaysToDate or daysInMonth.
  let absentDays = params.isAttendanceExempt
    ? 0
    : Math.min(
        expectedDaysToDate,
        daysInMonth,
        Math.max(0, expectedDaysToDate - workedDays - approvedFullDayLeaves)
      );

  // ── In-progress shift adjustment ────────────────────────────────────────────────
  // Problem: when payroll is viewed mid-day for the current month, an employee
  // who hasn't clocked in yet (but whose shift is still ongoing) gets charged
  // a full-day absence even though the shift window hasn't closed.
  //
  // Fix: if today is inside the current period, the shift is still in progress,
  // and there is no clock-in, remove today from absentDays and instead bill
  // a provisional late penalty for the elapsed time since shift start.
  // Once the shift end time passes (or the employee clocks in), standard rules
  // take over.
  let provisionalLateMinutes = 0;
  if (
    !params.isAttendanceExempt &&
    isCurrentMonth &&
    !params.todayHasClockIn &&
    params.todayShiftStartMins != null &&
    params.todayShiftEndMins   != null
  ) {
    const nowWallMins = baghdadWallMinutes(now);
    const shiftStillOngoing = nowWallMins < params.todayShiftEndMins;

    if (shiftStillOngoing) {
      // Shift hasn't ended — do NOT count today as an absent day yet.
      // Charge only the elapsed late minutes so far (capped at 0 if still before
      // shift start, which handles overnight runs and grace windows).
      if (absentDays > 0) absentDays -= 1; // un-count today
      const elapsedSinceStart = Math.max(0, nowWallMins - params.todayShiftStartMins);
      provisionalLateMinutes = elapsedSinceStart;
    }
    // If shiftStillOngoing is false: shift has ended with no clock-in → treat
    // as a full absent day (standard behaviour, absentDays unchanged).
  }

  // ── Rates ─────────────────────────────────────────────────────────────────
  //
  // dailyRate  — baseSalary ÷ exact calendar days of the month (28‒31).
  //              This is the canonical per-day deduction unit used for absence
  //              and night-shift calculations.
  //
  // hourlyWage — baseSalary ÷ scheduled hours (totalCycleDays × 8), which
  //              excludes Fridays/rest days so overtime billing reflects actual contracted hours.
  const dailyRate      = baseSalary / Math.max(1, daysInMonth);
  // Keep the old alias so downstream references inside this function still compile.
  const dailyBase      = dailyRate;
  const scheduledHours = Math.max(1, totalCycleDays) * 8;
  const hourlyWage     = baseSalary / scheduledHours;

  const hourlyRate = baseSalary / HOURLY_OVERTIME_DIVISOR;
  const overtimePay = n((overtimeHours * hourlyRate * OVERTIME_RATE).toFixed(2));

  const nightShiftAllowance = n((nightShiftDays * dailyBase * NIGHT_SHIFT_ALLOWANCE_RATE).toFixed(2));

  const hazardAllowance = params.includeHazardPay
    ? n((baseSalary * HAZARD_ALLOWANCE_RATE).toFixed(2))
    : 0;

  const allowances = overtimePay + nightShiftAllowance + hazardAllowance;

  // ── Strict Pay-Per-Minute Daily Earnings & Partial Day Logic ───────────────
  // For any day an employee clocks in, their exact daily earnings are:
  // (actualWorkedMinutes / shiftDurationMinutes) * dailyRate
  const timeShortfallMinutes = params.isAttendanceExempt ? 0 : (totalLateMinutes + totalEarlyLeaveMinutes + provisionalLateMinutes);
  const shiftDurationMinutes = 8 * 60; // Standard 8-hour shift = 480 minutes

  // Across all worked days, the partial day shortfall cannot exceed workedDays * dailyRate,
  // and total shortfall minutes cannot exceed workedDays * shiftDurationMinutes.
  const maxAllowedMinutes = workedDays > 0 ? workedDays * shiftDurationMinutes : 0;
  const effectiveTimeShortfallMinutes = Math.min(timeShortfallMinutes, maxAllowedMinutes);

  const rawPartialDayShortfall = (effectiveTimeShortfallMinutes / shiftDurationMinutes) * dailyRate;
  const maxAllowedShortfall = Math.max(0, workedDays * dailyRate);
  const partialDayShortfall = params.isAttendanceExempt ? 0 : Math.min(rawPartialDayShortfall, maxAllowedShortfall);
  const latePenalty = params.isAttendanceExempt ? 0 : roundCurrency(partialDayShortfall);
  const absencePenalty = params.isAttendanceExempt ? 0 : Math.round(absentDays * dailyBase);

  // Exact daily earnings for all days the employee clocked in:
  const totalWorkedDaysEarnings = Math.max(0, (workedDays * dailyRate) - partialDayShortfall);

  // Paid non-working days (paid rest days / Fridays outside expected working window) + approved full-day leaves
  const paidRestDays = Math.max(0, daysInMonth - expectedDaysToDate);
  const paidNonWorkingDaysEarnings = (paidRestDays + approvedFullDayLeaves) * dailyRate;

  // Total earned base salary for the month
  const earnedBaseSalary = Math.max(
    0,
    Math.min(baseSalary, totalWorkedDaysEarnings + paidNonWorkingDaysEarnings)
  );

  const taxDeduction = n(((baseSalary + bonuses + allowances) * TAX_RATE).toFixed(2));
  const insuranceDeduction = n((baseSalary * INSURANCE_RATE).toFixed(2));
  const taxes = taxDeduction + insuranceDeduction;

  const grossPay = n((baseSalary + bonuses + allowances).toFixed(2));
  // Net pay is clamped to zero — deductions can never push the salary below 0.
  // CRITICAL: latePenalty is EXCLUDED from the netPay subtraction formula because
  // partialDayShortfall is already proportionally deducted inside earnedBaseSalary (pay-per-minute model).
  // This ensures the employee is strictly deducted ONLY ONCE in netPay.
  const netPay = Math.max(
    0,
    n((earnedBaseSalary + bonuses + allowances - deductions - taxes).toFixed(2)),
  );

  return {
    overtimePay,
    nightShiftAllowance,
    hazardAllowance,
    // otherAllowances strictly takes the explicit manual value entered or stored,
    // keeping overtimePay isolated in its own dedicated field.
    otherAllowances: bonuses,
    grossPay,
    taxDeduction,
    insuranceDeduction,
    otherDeductions: deductions,
    totalLateMinutes: effectiveTimeShortfallMinutes,
    lateMinutes: effectiveTimeShortfallMinutes,
    // Returned as roundCurrency(partialDayShortfall) so the UI table displays
    // the exact IQD amount and minutes lost in the 'پاشەکەوتی دواکەوتن' column.
    latePenalty,
    absentDays,
    absencePenalty,
    netPay };
}

export type PeriodAttendanceRow = {
  date: Date;
  hoursWorked?: unknown;
  lateMinutes?: number | null;
  earlyLeaveMinutes?: number | null;
  shiftType?: string | null;
  checkIn?: Date | null;
  checkOut?: Date | null;
  breakMinutes?: number | null;
  status?: string | null;
  isEarlyLeaveApproved?: boolean;
};

export type PeriodShiftRow = { date: Date; type: string };
export type ShiftTemplateTimes = { startTime: string; endTime: string };

export type AttendanceSettingRules = {
  graceMinutes: number;
  overtimeRulesEnabled: boolean;
  overtimeThreshold: number;
  lateDeductionsEnabled: boolean;
  earlyLeavePenaltiesEnabled: boolean;
  fridayRestDayExclusion: boolean;
  allowedBreakMinutes: number;
  deductExcessBreakOnly: boolean;
};

export function attendanceRulesFromSetting(setting?: {
  lateGracePeriod?: number | null;
  overtimeRules?: boolean | null;
  overtimeThresholdHours?: number | null;
  lateDeductionsEnabled?: boolean | null;
  earlyLeavePenaltiesEnabled?: boolean | null;
  fridayRestDayExclusion?: boolean | null;
  allowedBreakMinutes?: number | null;
  deductExcessBreakOnly?: boolean | null;
} | null): AttendanceSettingRules {
  const graceRaw = setting?.lateGracePeriod;
  const graceMinutes = graceRaw != null && Number.isFinite(Number(graceRaw))
    ? Math.max(0, Math.min(180, Number(graceRaw)))
    : GRACE_PERIOD_MINUTES;
  const breakRaw = setting?.allowedBreakMinutes;
  const allowedBreakMinutes = breakRaw != null && Number.isFinite(Number(breakRaw))
    ? Math.max(0, Math.min(240, Math.round(Number(breakRaw))))
    : 0;
  return {
    graceMinutes,
    overtimeRulesEnabled: setting?.overtimeRules !== false,
    overtimeThreshold: setting?.overtimeThresholdHours ?? 8,
    lateDeductionsEnabled: setting?.lateDeductionsEnabled !== false,
    earlyLeavePenaltiesEnabled: setting?.earlyLeavePenaltiesEnabled !== false,
    fridayRestDayExclusion: setting?.fridayRestDayExclusion !== false,
    allowedBreakMinutes,
    deductExcessBreakOnly: setting?.deductExcessBreakOnly === true,
  };
}

/**
 * Daily / weekly payroll aggregation:
 *  - skip Fridays unless a working roster shift (weekend override) is assigned
 *  - unscheduled Friday hours become overtime, not presence credit
 *  - a rest-day shift is owed in full: no threshold, no lateness, no early leave
 *  - late / early-leave minutes come from the Attendance row (already
 *    grace-thresholded at punch time); both are summed for the month
 *
 * `restDayKeys` is the set of dates that fall outside the expected-work
 * baseline. It must be handed to {@link calculatePayroll} so the same days are
 * removed from both sides of the absence subtraction.
 */
export function summarizeAttendanceForPayroll(params: {
  attendances: PeriodAttendanceRow[];
  shifts: PeriodShiftRow[];
  templatesByName: Record<string, ShiftTemplateTimes>;
  overtimeThreshold: number;
  overtimeRulesEnabled: boolean;
  graceMinutes?: number;
  lateDeductionsEnabled?: boolean;
  earlyLeavePenaltiesEnabled?: boolean;
  fridayRestDayExclusion?: boolean;
  /** When set with Friday exclusion, Fridays never count as presence or expected work. */
  strictFridayExclusion?: boolean;
  allowedBreakMinutes?: number;
  deductExcessBreakOnly?: boolean;
}): {
  uniqueAttendanceDays: number;
  fridayOverrideCount: number;
  /** Exact Friday-override dates, for an accurate expected-days baseline. */
  fridayOverrideKeys: string[];
  /** Dates the employee was not expected to work: rostered off, or worked as overtime. */
  restDayKeys: string[];
  overtimeHours: number;
  totalPenalizableLateMinutes: number;
  totalEarlyLeaveMinutes: number;
  nightShiftDays: number;
} {
  const grace = params.graceMinutes ?? GRACE_PERIOD_MINUTES;
  const excludeFridays = params.fridayRestDayExclusion !== false;
  const strictFridayExclusion = params.strictFridayExclusion === true && excludeFridays;
  const billLate = params.lateDeductionsEnabled !== false;
  const billEarly = params.earlyLeavePenaltiesEnabled !== false;
  const shiftByDate = new Map<string, string>();
  const fridayOverrideKeys = new Set<string>();
  // Days outside the expected-work baseline. Seeded from the roster so a day
  // off the employee never turned up for is still recognised as not-expected.
  const restDayKeys = new Set<string>();
  for (const s of params.shifts) {
    const key = baghdadDateKey(s.date);
    shiftByDate.set(key, s.type);
    if (resolveTemplateWindow(params.templatesByName[s.type], s.type).kind === 'rest') {
      restDayKeys.add(key);
      continue;
    }
    if (excludeFridays && !strictFridayExclusion && isBaghdadFriday(s.date)) {
      fridayOverrideKeys.add(key);
    }
  }

  const presenceKeys = new Set<string>();
  let overtimeHours = 0;
  let totalPenalizableLateMinutes = 0;
  let totalEarlyLeaveMinutes = 0;
  let nightShiftDays = 0;

  for (const a of params.attendances) {
    const key = baghdadDateKey(a.date);
    const rosterType = shiftByDate.get(key);
    const friday = isBaghdadFriday(a.date);
    const override = fridayOverrideKeys.has(key);
    const { deductibleBreakMinutes } = computeDeductibleBreakMinutes(a.breakMinutes ?? 0, {
      allowedBreakMinutes: params.allowedBreakMinutes,
      deductExcessBreakOnly: params.deductExcessBreakOnly,
    });
    const hours = a.hoursWorked != null
      ? Number(a.hoursWorked || 0)
      : (a.checkIn && a.checkOut
          ? Math.max(0, (a.checkOut.getTime() - a.checkIn.getTime()) / 3600000 - deductibleBreakMinutes / 60)
          : 0);
    const present = Boolean(a.checkIn) || (hours > 0 && a.status !== 'ABSENT' && a.status !== 'DAY_OFF');

    const template = rosterType ? params.templatesByName[rosterType] : undefined;
    const window = resolveTemplateWindow(template, rosterType);

    // Voluntary work on a day off. The roster is checked alongside the status so
    // records written before OVERTIME existed are still paid correctly.
    const fridayRest = excludeFridays && friday && (strictFridayExclusion || !override);
    const restDay = fridayRest || a.status === 'OVERTIME' || window.kind === 'rest';

    if (restDay) {
      // Nothing was scheduled, so there is no shift to work off before overtime
      // starts and no start time to be late against. The day is dropped from the
      // presence tally because it is also dropped from the expected-days
      // baseline — counting it on one side only would hide a real absence.
      restDayKeys.add(key);
      if (params.overtimeRulesEnabled && hours > 0) overtimeHours += hours;
      continue;
    }

    if (present) presenceKeys.add(key);
    if (a.shiftType === 'NIGHT') nightShiftDays++;

    if (params.overtimeRulesEnabled && hours > params.overtimeThreshold) {
      overtimeHours += hours - params.overtimeThreshold;
    }

    let dayLate = 0;
    if (billLate) {
      // Stored lateMinutes is already 0 inside grace. Re-apply the threshold
      // so older rows that recorded the raw miss are not billed for it.
      dayLate = graceThresholdMinutes(a.lateMinutes ?? 0, grace);
    }

    let dayEarly = 0;
    if (billEarly) {
      if (a.isEarlyLeaveApproved) {
        // If HR approved the early leave, do not accumulate its penalty.
      } else {
        const storedEarly = a.earlyLeaveMinutes;
        if (storedEarly != null && storedEarly > 0) {
          dayEarly = storedEarly;
        } else if (a.checkIn && a.checkOut && window.kind === 'window' && window.endMins != null) {
          // Rows written before earlyLeaveMinutes existed: derive from the punches.
          const { startMins, endMins } = window;
          const calc = calculateAttendance(
            a.checkIn,
            a.checkOut,
            (a.shiftType === 'NIGHT' ? 'NIGHT' : 'DAY'),
            Math.floor(startMins / 60),
            startMins % 60,
            deductibleBreakMinutes,
            Math.floor(endMins / 60),
            endMins % 60,
            grace,
          );
          dayEarly = calc.earlyLeaveMinutes;
        }
      }
    }

    // Actual worked minutes on this day
    const actualWorkedMinutes = a.checkIn && a.checkOut
      ? Math.max(0, Math.round((a.checkOut.getTime() - a.checkIn.getTime()) / 60000) - deductibleBreakMinutes)
      : (hours > 0 ? Math.round(hours * 60) : 0);

    // For any single attended day, total unworked minutes (lateMinutes + earlyLeaveMinutes)
    // must never exceed the shift duration (480 minutes minus actual worked minutes, clamped at [0, 480]).
    const shiftMinutes = 480;
    const maxUnworkedMinutes = Math.max(0, Math.min(shiftMinutes, shiftMinutes - actualWorkedMinutes));

    if (dayLate + dayEarly > maxUnworkedMinutes) {
      if (dayLate >= maxUnworkedMinutes) {
        dayLate = maxUnworkedMinutes;
        dayEarly = 0;
      } else {
        dayEarly = maxUnworkedMinutes - dayLate;
      }
    }

    totalPenalizableLateMinutes += dayLate;
    totalEarlyLeaveMinutes += dayEarly;
  }

  return {
    uniqueAttendanceDays: presenceKeys.size,
    fridayOverrideCount: fridayOverrideKeys.size,
    fridayOverrideKeys: [...fridayOverrideKeys],
    restDayKeys: [...restDayKeys],
    overtimeHours: parseFloat(overtimeHours.toFixed(2)),
    totalPenalizableLateMinutes,
    totalEarlyLeaveMinutes,
    nightShiftDays,
  };
}

export const HAZARD_DEPARTMENTS = ['Emergency', 'ICU', 'Pediatrics', 'Surgery'];
export function departmentGetsHazardPay(deptName: string): boolean {
  return HAZARD_DEPARTMENTS.some(d => deptName.toLowerCase().includes(d.toLowerCase()));
}
