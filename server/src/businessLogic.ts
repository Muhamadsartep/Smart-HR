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

export type GraceMode = 'CLIFF' | 'EXCESS_ONLY';
export type PayrollCycleMode = 'CALENDAR' | 'CUSTOM';
export type MultiPunchMode = 'FIRST_LAST_WITH_BREAKS' | 'FIRST_LAST_ONLY';
export type MissingCheckoutPolicy = 'AUTO_CLOSE_NO_PENALTY' | 'HALF_DAY_DEDUCT' | 'FLAG_FOR_HR';
export type OvertimeMode = 'APPROVAL_ONLY' | 'AUTO_FROM_PUNCH';

/**
 * Resolves the authoritative payroll cycle window from AttendanceSetting fields.
 * - `CALENDAR`: strictly day 1 → last day of the period month.
 * - `CUSTOM`: uses `payrollCycleStartDay` → `payrollCycleEndDay` (wraps to previous month when start > end).
 */
export function resolveEffectivePayrollCycle(
  periodYear: number,
  periodMonth: number,
  setting?: {
    payrollCycleMode?: string | null;
    payrollCycleStartDay?: number | null;
    payrollCycleEndDay?: number | null;
  } | null,
): {
  mode: PayrollCycleMode;
  startDay: number;
  endDay: number;
  start: Date;
  end: Date;
  startKey: string;
  endKey: string;
  queryStart: Date;
  queryEnd: Date;
} {
  const mode: PayrollCycleMode = setting?.payrollCycleMode === 'CUSTOM' ? 'CUSTOM' : 'CALENDAR';
  const lastDayOfMonth = new Date(Date.UTC(periodYear, periodMonth, 0)).getUTCDate();

  if (mode === 'CUSTOM') {
    const startDay = Math.min(28, Math.max(1, Math.round(Number(setting?.payrollCycleStartDay) || 26)));
    const endDay = Math.min(31, Math.max(1, Math.round(Number(setting?.payrollCycleEndDay) || 25)));
    const bounds = resolvePayrollCycleBounds(periodYear, periodMonth, startDay, endDay);
    return {
      mode,
      startDay,
      endDay,
      start: bounds.start,
      end: bounds.end,
      startKey: bounds.startKey,
      endKey: bounds.endKey,
      queryStart: new Date(`${bounds.startKey}T00:00:00.000Z`),
      queryEnd: new Date(`${bounds.endKey}T23:59:59.999Z`),
    };
  }

  const startKey = isoDay(periodYear, periodMonth, 1);
  const endKey = isoDay(periodYear, periodMonth, lastDayOfMonth);
  return {
    mode: 'CALENDAR',
    startDay: 1,
    endDay: lastDayOfMonth,
    start: new Date(`${startKey}T00:00:00.000Z`),
    end: new Date(`${endKey}T00:00:00.000Z`),
    startKey,
    endKey,
    queryStart: new Date(`${startKey}T00:00:00.000Z`),
    queryEnd: new Date(`${endKey}T23:59:59.999Z`),
  };
}

/**
 * Resolve a grace-window penalty:
 * - Inside grace (`missedMinutes <= grace`) → 0 (forgiven).
 * - `CLIFF` (default): bills the full miss (`missedMinutes`).
 * - `EXCESS_ONLY`: bills only the minutes beyond grace (`missedMinutes - grace`).
 */
export function graceThresholdMinutes(
  missedMinutes: number,
  grace = GRACE_PERIOD_MINUTES,
  graceMode: GraceMode = 'CLIFF',
): number {
  if (!Number.isFinite(missedMinutes) || missedMinutes <= 0) return 0;
  const gate = Number.isFinite(grace) ? Math.max(0, grace) : GRACE_PERIOD_MINUTES;
  if (missedMinutes <= gate) return 0;
  return graceMode === 'EXCESS_ONLY' ? missedMinutes - gate : missedMinutes;
}

/** @deprecated Use {@link graceThresholdMinutes}. Kept as the payroll alias. */
export function penalizableLateMinutes(
  lateMinutes: number,
  grace = GRACE_PERIOD_MINUTES,
  graceMode: GraceMode = 'CLIFF',
): number {
  return graceThresholdMinutes(lateMinutes, grace, graceMode);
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
  multiPunchMode?: string | null;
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
  const excessOnly =
    setting?.deductExcessBreakOnly === true ||
    setting?.multiPunchMode === 'FIRST_LAST_WITH_BREAKS';
  const deductibleBreakMinutes = excessOnly ? excessBreakMinutes : safeTotal;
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
  graceMode: GraceMode = 'CLIFF',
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
  const lateMinutes = graceThresholdMinutes(calculatedLateMinutes, graceMinutes, graceMode);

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
    earlyLeaveMinutes = graceThresholdMinutes(minutesBeforeEnd, graceMinutes, graceMode);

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
  /** Optional weighted overtime hours (`sum(hours * rateMultiplier)`) for exact per-request multipliers. */
  weightedOvertimeHours?: number;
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
  /** `CALENDAR` (1st→last day of month) or `CUSTOM` (e.g. 26th prev month→25th curr month). */
  cycleMode?: PayrollCycleMode;
  /** Weighted shortfall fraction `sum(dayShortfallMinutes / dayShiftDurationMinutes)` for variable shift lengths. */
  shortfallDayFraction?: number;
  /** Employee's typical scheduled shift duration in minutes (fallback 480). */
  shiftDurationMinutes?: number;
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
  const isCustomCycle =
    params.cycleMode === 'CUSTOM' ||
    (params.cycleMode == null && (params.cycleStartDay != null || params.cycleEndDay != null));
  const cycle = isCustomCycle
    ? resolvePayrollCycleBounds(periodYear, periodMonth, params.cycleStartDay, params.cycleEndDay)
    : null;
  const overrideKeys = excludeFridays ? fridayOverrideKeys : undefined;

  // Always read the current calendar day in Asia/Baghdad (never host OS TZ).
  const now = params.asOfDate ?? new Date();
  const todayBaghdadKey = baghdadDateKey(now);
  const [bYear, bMonth, bDay] = todayBaghdadKey.split('-').map(Number);
  const todayBaghdadDate = new Date(`${todayBaghdadKey}T00:00:00.000Z`);

  const daysInMonth = new Date(periodYear, periodMonth, 0).getDate();

  const cycleStart = cycle
    ? cycle.start
    : new Date(`${isoDay(periodYear, periodMonth, 1)}T00:00:00.000Z`);
  const cycleEnd = cycle
    ? cycle.end
    : new Date(`${isoDay(periodYear, periodMonth, daysInMonth)}T00:00:00.000Z`);

  const cleanCycleStart = baghdadDayStart(stripTimeToZero(cycleStart));
  const cleanCycleEnd = baghdadDayStart(stripTimeToZero(cycleEnd));
  const cycleStartKey = baghdadDateKey(cleanCycleStart);
  const cycleEndKey = baghdadDateKey(cleanCycleEnd);

  // Use real length of the resolved cycle (strictly `daysInMonth` for CALENDAR mode).
  const rawCalendarDays = cycle
    ? Math.max(1, Math.round((cleanCycleEnd.getTime() - cleanCycleStart.getTime()) / (24 * 60 * 60 * 1000)) + 1)
    : daysInMonth;

  // Active cycle check in Baghdad time
  const isCurrentCycle = cycle
    ? todayBaghdadKey >= cycleStartKey && todayBaghdadKey <= cycleEndKey
    : periodYear === bYear && periodMonth === bMonth;
  const isFutureCycle = todayBaghdadKey < cycleStartKey;

  let cycleFridays = 0;
  let cursor = cleanCycleStart;
  const cycleEndMs = cleanCycleEnd.getTime();
  while (cursor.getTime() <= cycleEndMs) {
    if (isBaghdadFriday(cursor)) cycleFridays++;
    cursor = addBaghdadDays(cursor, 1);
  }

  const totalCycleDays = Math.max(1, excludeFridays ? rawCalendarDays - cycleFridays : rawCalendarDays);

  // Elapsed window: for CUSTOM mode, strictly spans [cycleStart, min(today, cycleEnd)].
  // For CALENDAR mode, strictly spans [1st of month, min(today, last day of month)].
  const elapsedStart = cleanCycleStart;
  const clampedElapsedEnd = isFutureCycle
    ? addBaghdadDays(elapsedStart, -1)
    : isCurrentCycle
      ? new Date(Math.min(todayBaghdadDate.getTime(), cleanCycleEnd.getTime()))
      : cleanCycleEnd;

  // Compute expectedDaysToDate skipping rostered OFF days (`restDayKeys`) REGARDLESS of `excludeFridays`.
  const expectedDaysToDate = clampedElapsedEnd.getTime() < elapsedStart.getTime()
    ? 0
    : countExpectedWorkingDaysBetween(elapsedStart, clampedElapsedEnd, overrideKeys, excludeFridays, restDayKeys);

  const attendanceProvided =
    params.uniqueAttendanceDays !== undefined && params.uniqueAttendanceDays !== null;

  // Exempt employees are always treated as having worked every expected day so
  // earnedBaseSalary stays equal to full baseSalary even with 0 punches.
  const workedDays = params.isAttendanceExempt
    ? expectedDaysToDate
    : attendanceProvided
      ? n(params.uniqueAttendanceDays)
      : expectedDaysToDate;

  let absentDays = params.isAttendanceExempt
    ? 0
    : Math.min(
        expectedDaysToDate,
        Math.max(0, expectedDaysToDate - workedDays - approvedFullDayLeaves),
      );

  let provisionalLateMinutes = 0;
  if (
    !params.isAttendanceExempt &&
    isCurrentCycle &&
    !params.todayHasClockIn &&
    params.todayShiftStartMins != null &&
    params.todayShiftEndMins != null
  ) {
    const nowWallMins = baghdadWallMinutes(now);
    const shiftStillOngoing = nowWallMins < params.todayShiftEndMins;

    if (shiftStillOngoing) {
      if (absentDays > 0) absentDays -= 1;
      const elapsedSinceStart = Math.max(0, nowWallMins - params.todayShiftStartMins);
      provisionalLateMinutes = elapsedSinceStart;
    }
  }

  // Keep reference to bDay for clarity (suppresses unused lint if strict)
  void bDay;

  // Rates: dailyRate is strictly baseSalary ÷ real calendar days of the active cycle.
  const dailyRate      = baseSalary / Math.max(1, rawCalendarDays);
  const dailyBase      = dailyRate;
  const scheduledHours = Math.max(1, totalCycleDays) * 8;
  void scheduledHours;

  const hourlyRate = baseSalary / HOURLY_OVERTIME_DIVISOR;
  const overtimePay =
    params.weightedOvertimeHours != null && Number.isFinite(params.weightedOvertimeHours)
      ? n((Math.max(0, params.weightedOvertimeHours) * hourlyRate).toFixed(2))
      : n((overtimeHours * hourlyRate * OVERTIME_RATE).toFixed(2));

  const nightShiftAllowance = n((nightShiftDays * dailyBase * NIGHT_SHIFT_ALLOWANCE_RATE).toFixed(2));

  const hazardAllowance = params.includeHazardPay
    ? n((baseSalary * HAZARD_ALLOWANCE_RATE).toFixed(2))
    : 0;

  const allowances = overtimePay + nightShiftAllowance + hazardAllowance;

  // Pay-per-minute daily shortfall using employee's actual scheduled shift duration (fallback 480 min)
  const shiftDurationMinutes =
    params.shiftDurationMinutes != null && Number.isFinite(params.shiftDurationMinutes) && params.shiftDurationMinutes > 0
      ? params.shiftDurationMinutes
      : 8 * 60;

  const timeShortfallMinutes = params.isAttendanceExempt
    ? 0
    : totalLateMinutes + totalEarlyLeaveMinutes + provisionalLateMinutes;

  const maxAllowedMinutes = workedDays > 0 ? workedDays * shiftDurationMinutes : 0;
  const effectiveTimeShortfallMinutes = Math.min(timeShortfallMinutes, maxAllowedMinutes);

  const hasWeightedFraction =
    params.shortfallDayFraction != null && Number.isFinite(params.shortfallDayFraction);
  const rawPartialDayShortfall = hasWeightedFraction
    ? (Math.max(0, params.shortfallDayFraction!) + provisionalLateMinutes / shiftDurationMinutes) * dailyRate
    : (effectiveTimeShortfallMinutes / shiftDurationMinutes) * dailyRate;

  const maxAllowedShortfall = Math.max(0, workedDays * dailyRate);
  const partialDayShortfall = params.isAttendanceExempt
    ? 0
    : Math.min(rawPartialDayShortfall, maxAllowedShortfall);
  const latePenalty = params.isAttendanceExempt ? 0 : roundCurrency(partialDayShortfall);
  const absencePenalty = params.isAttendanceExempt ? 0 : Math.round(absentDays * dailyBase);

  const totalWorkedDaysEarnings = Math.max(0, workedDays * dailyRate - partialDayShortfall);
  const paidRestDays = Math.max(0, rawCalendarDays - expectedDaysToDate);
  const paidNonWorkingDaysEarnings = (paidRestDays + (params.isAttendanceExempt ? 0 : approvedFullDayLeaves)) * dailyRate;

  const earnedBaseSalary = params.isAttendanceExempt
    ? baseSalary
    : Math.max(0, Math.min(baseSalary, totalWorkedDaysEarnings + paidNonWorkingDaysEarnings));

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
  excessBreakMinutes?: number | null;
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
  graceMode: GraceMode;
  overtimeRulesEnabled: boolean;
  overtimeThreshold: number;
  overtimeMode: OvertimeMode;
  lateDeductionsEnabled: boolean;
  earlyLeavePenaltiesEnabled: boolean;
  fridayRestDayExclusion: boolean;
  allowedBreakMinutes: number;
  deductExcessBreakOnly: boolean;
  multiPunchMode: MultiPunchMode;
  missingCheckoutPolicy: MissingCheckoutPolicy;
  payrollCycleMode: PayrollCycleMode;
  payrollCycleStartDay: number;
  payrollCycleEndDay: number;
};

export function attendanceRulesFromSetting(setting?: {
  lateGracePeriod?: number | null;
  graceMode?: string | null;
  overtimeRules?: boolean | null;
  overtimeThresholdHours?: number | null;
  overtimeMode?: string | null;
  lateDeductionsEnabled?: boolean | null;
  earlyLeavePenaltiesEnabled?: boolean | null;
  fridayRestDayExclusion?: boolean | null;
  allowedBreakMinutes?: number | null;
  deductExcessBreakOnly?: boolean | null;
  multiPunchMode?: string | null;
  missingCheckoutPolicy?: string | null;
  payrollCycleMode?: string | null;
  payrollCycleStartDay?: number | null;
  payrollCycleEndDay?: number | null;
} | null): AttendanceSettingRules {
  const graceRaw = setting?.lateGracePeriod;
  const graceMinutes = graceRaw != null && Number.isFinite(Number(graceRaw))
    ? Math.max(0, Math.min(180, Number(graceRaw)))
    : GRACE_PERIOD_MINUTES;
  const breakRaw = setting?.allowedBreakMinutes;
  const allowedBreakMinutes = breakRaw != null && Number.isFinite(Number(breakRaw))
    ? Math.max(0, Math.min(240, Math.round(Number(breakRaw))))
    : 60;
  const missingRaw = setting?.missingCheckoutPolicy;
  const missingCheckoutPolicy: MissingCheckoutPolicy =
    missingRaw === 'HALF_DAY_DEDUCT' || missingRaw === 'FLAG_FOR_HR'
      ? missingRaw
      : 'AUTO_CLOSE_NO_PENALTY';
  const startDayRaw = Number(setting?.payrollCycleStartDay);
  const endDayRaw = Number(setting?.payrollCycleEndDay);
  return {
    graceMinutes,
    graceMode: setting?.graceMode === 'EXCESS_ONLY' ? 'EXCESS_ONLY' : 'CLIFF',
    overtimeRulesEnabled: setting?.overtimeRules !== false,
    overtimeThreshold: setting?.overtimeThresholdHours ?? 8,
    overtimeMode: setting?.overtimeMode === 'AUTO_FROM_PUNCH' ? 'AUTO_FROM_PUNCH' : 'APPROVAL_ONLY',
    lateDeductionsEnabled: setting?.lateDeductionsEnabled !== false,
    earlyLeavePenaltiesEnabled: setting?.earlyLeavePenaltiesEnabled !== false,
    fridayRestDayExclusion: setting?.fridayRestDayExclusion !== false,
    allowedBreakMinutes,
    deductExcessBreakOnly: setting?.deductExcessBreakOnly === true,
    multiPunchMode: setting?.multiPunchMode === 'FIRST_LAST_ONLY' ? 'FIRST_LAST_ONLY' : 'FIRST_LAST_WITH_BREAKS',
    missingCheckoutPolicy,
    payrollCycleMode: setting?.payrollCycleMode === 'CUSTOM' ? 'CUSTOM' : 'CALENDAR',
    payrollCycleStartDay: Number.isFinite(startDayRaw) ? Math.min(28, Math.max(1, Math.round(startDayRaw))) : 1,
    payrollCycleEndDay: Number.isFinite(endDayRaw) ? Math.min(31, Math.max(1, Math.round(endDayRaw))) : 31,
  };
}

/**
 * Daily / weekly payroll aggregation:
 *  - skip Fridays unless a working roster shift (weekend override) is assigned
 *  - unscheduled weekday punches count as normal presence (NOT 1.5x overtime)
 *  - when `overtimeMode === 'APPROVAL_ONLY'`, only explicit HR-approved `OVERTIME` rows accrue OT
 *  - `graceMode` (`CLIFF` vs `EXCESS_ONLY`) respected when deriving from raw punches
 *  - `excessBreakMinutes` beyond `allowedBreakMinutes` is added to shortfall/deductions
 *  - shortfall day fraction uses each day's actual scheduled shift duration (fallback 480m)
 */
export function summarizeAttendanceForPayroll(params: {
  attendances: PeriodAttendanceRow[];
  shifts: PeriodShiftRow[];
  templatesByName: Record<string, ShiftTemplateTimes>;
  overtimeThreshold: number;
  overtimeRulesEnabled: boolean;
  overtimeMode?: OvertimeMode;
  graceMinutes?: number;
  graceMode?: GraceMode;
  lateDeductionsEnabled?: boolean;
  earlyLeavePenaltiesEnabled?: boolean;
  fridayRestDayExclusion?: boolean;
  /** When set with Friday exclusion, Fridays never count as presence or expected work. */
  strictFridayExclusion?: boolean;
  allowedBreakMinutes?: number;
  deductExcessBreakOnly?: boolean;
  multiPunchMode?: MultiPunchMode;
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
  totalExcessBreakMinutes: number;
  shortfallDayFraction: number;
  averageShiftDurationMinutes: number;
  nightShiftDays: number;
} {
  const grace = params.graceMinutes ?? GRACE_PERIOD_MINUTES;
  const graceMode: GraceMode = params.graceMode === 'EXCESS_ONLY' ? 'EXCESS_ONLY' : 'CLIFF';
  const overtimeMode: OvertimeMode = params.overtimeMode === 'AUTO_FROM_PUNCH' ? 'AUTO_FROM_PUNCH' : 'APPROVAL_ONLY';
  const excludeFridays = params.fridayRestDayExclusion !== false;
  const strictFridayExclusion = params.strictFridayExclusion === true && excludeFridays;
  const billLate = params.lateDeductionsEnabled !== false;
  const billEarly = params.earlyLeavePenaltiesEnabled !== false;
  const breakSetting: BreakAllowanceSetting = {
    allowedBreakMinutes: params.allowedBreakMinutes,
    deductExcessBreakOnly: params.deductExcessBreakOnly,
    multiPunchMode: params.multiPunchMode,
  };
  const shiftByDate = new Map<string, string>();
  const fridayOverrideKeys = new Set<string>();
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
  let totalExcessBreakMinutes = 0;
  let shortfallDayFraction = 0;
  let shiftMinutesSum = 0;
  let shiftDaysCount = 0;
  let nightShiftDays = 0;

  for (const a of params.attendances) {
    const key = baghdadDateKey(a.date);
    const rosterType = shiftByDate.get(key);
    const friday = isBaghdadFriday(a.date);
    const override = fridayOverrideKeys.has(key);
    const { excessBreakMinutes: computedExcess, deductibleBreakMinutes } = computeDeductibleBreakMinutes(
      a.breakMinutes ?? 0,
      breakSetting,
    );
    const dayExcessBreak = a.excessBreakMinutes != null && a.excessBreakMinutes > 0
      ? a.excessBreakMinutes
      : (params.deductExcessBreakOnly === true || params.multiPunchMode === 'FIRST_LAST_WITH_BREAKS'
          ? computedExcess
          : 0);

    const hours = a.hoursWorked != null
      ? Number(a.hoursWorked || 0)
      : (a.checkIn && a.checkOut
          ? Math.max(0, (a.checkOut.getTime() - a.checkIn.getTime()) / 3600000 - deductibleBreakMinutes / 60)
          : 0);
    const present = Boolean(a.checkIn) || (hours > 0 && a.status !== 'ABSENT' && a.status !== 'DAY_OFF');

    const template = rosterType ? params.templatesByName[rosterType] : undefined;
    const window = resolveTemplateWindow(template, rosterType);

    const fridayRest = excludeFridays && friday && (strictFridayExclusion || !override);
    const restDay = fridayRest || a.status === 'OVERTIME' || window.kind === 'rest';

    if (restDay) {
      restDayKeys.add(key);
      // In APPROVAL_ONLY mode, only explicit HR-approved OVERTIME rows count.
      const approvedOt = overtimeMode === 'AUTO_FROM_PUNCH' || a.status === 'OVERTIME';
      if (params.overtimeRulesEnabled && approvedOt && hours > 0) overtimeHours += hours;
      continue;
    }

    if (present) presenceKeys.add(key);
    if (a.shiftType === 'NIGHT') nightShiftDays++;

    // Only auto-calculate overtime from hours > threshold in AUTO_FROM_PUNCH mode.
    if (overtimeMode === 'AUTO_FROM_PUNCH' && params.overtimeRulesEnabled && hours > params.overtimeThreshold) {
      overtimeHours += hours - params.overtimeThreshold;
    }

    // Determine this day's actual scheduled shift duration in minutes (fallback 480).
    const dayShiftMinutes = window.kind === 'window' && window.endMins != null
      ? Math.max(60, Math.min(1440, shiftDurationMinutes(window.startMins, window.endMins)))
      : 480;
    shiftMinutesSum += dayShiftMinutes;
    shiftDaysCount++;

    let dayLate = 0;
    if (billLate) {
      // Stored lateMinutes is already grace-adjusted at punch time. Do NOT re-subtract
      // grace here or EXCESS_ONLY rows would have grace subtracted twice.
      dayLate = Math.max(0, a.lateMinutes ?? 0);
    }

    let dayEarly = 0;
    if (billEarly) {
      if (!a.isEarlyLeaveApproved) {
        const storedEarly = a.earlyLeaveMinutes;
        if (storedEarly != null && storedEarly > 0) {
          dayEarly = storedEarly;
        } else if (a.checkIn && a.checkOut && window.kind === 'window' && window.endMins != null) {
          const { startMins, endMins } = window;
          const calc = calculateAttendance(
            a.checkIn,
            a.checkOut,
            (a.shiftType === 'NIGHT' ? 'NIGHT' : 'DAY'),
            Math.floor(startMins / 60),
            startMins % 60,
            a.breakMinutes ?? 0,
            Math.floor(endMins / 60),
            endMins % 60,
            grace,
            breakSetting,
            graceMode,
          );
          dayEarly = calc.earlyLeaveMinutes;
        }
      }
    }

    // Actual worked minutes on this day (already excluding deductible breaks)
    const actualWorkedMinutes = a.checkIn && a.checkOut
      ? Math.max(0, Math.round((a.checkOut.getTime() - a.checkIn.getTime()) / 60000) - deductibleBreakMinutes)
      : (hours > 0 ? Math.round(hours * 60) : 0);

    // Cap total unworked minutes (late + early + excessBreak) to actual shift duration.
    const maxUnworkedMinutes = Math.max(0, Math.min(dayShiftMinutes, dayShiftMinutes - actualWorkedMinutes));
    let remainingBudget = maxUnworkedMinutes;
    if (dayLate > remainingBudget) dayLate = remainingBudget;
    remainingBudget -= dayLate;
    if (dayEarly > remainingBudget) dayEarly = remainingBudget;
    remainingBudget -= dayEarly;
    const billedExcessBreak = Math.min(Math.max(0, dayExcessBreak), remainingBudget);

    totalPenalizableLateMinutes += dayLate;
    totalEarlyLeaveMinutes += dayEarly;
    totalExcessBreakMinutes += billedExcessBreak;
    shortfallDayFraction += (dayLate + dayEarly + billedExcessBreak) / dayShiftMinutes;
  }

  return {
    uniqueAttendanceDays: presenceKeys.size,
    fridayOverrideCount: fridayOverrideKeys.size,
    fridayOverrideKeys: [...fridayOverrideKeys],
    restDayKeys: [...restDayKeys],
    overtimeHours: parseFloat(overtimeHours.toFixed(2)),
    totalPenalizableLateMinutes: totalPenalizableLateMinutes + totalExcessBreakMinutes,
    totalEarlyLeaveMinutes,
    totalExcessBreakMinutes,
    shortfallDayFraction,
    averageShiftDurationMinutes: shiftDaysCount > 0 ? Math.round(shiftMinutesSum / shiftDaysCount) : 480,
    nightShiftDays,
  };
}

export const HAZARD_DEPARTMENTS = ['Emergency', 'ICU', 'Pediatrics', 'Surgery'];
export function departmentGetsHazardPay(deptName: string): boolean {
  return HAZARD_DEPARTMENTS.some(d => deptName.toLowerCase().includes(d.toLowerCase()));
}
