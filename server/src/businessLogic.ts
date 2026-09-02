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

const BAGHDAD_OFFSET = '+03:00';

/** Parse "HH:mm", "H:mm", or "h:mm AM/PM" into minutes from midnight. */
export function parseTimeToMinutes(timeStr: string | null | undefined): number {
  if (!timeStr) return 0;
  const cleaned = timeStr.trim().toUpperCase();
  const isPM = cleaned.includes('PM');
  const isAM = cleaned.includes('AM');
  const timePart = cleaned.replace(/[AMP\s]/g, '');
  const parts = timePart.split(':');
  let hours = parseInt(parts[0], 10) || 0;
  const minutes = parseInt(parts[1], 10) || 0;
  if (isPM && hours < 12) hours += 12;
  else if (isAM && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

/** Duration in minutes, wrapping overnight shifts (e.g. 20:00 → 08:00 = 12h). */
export function shiftDurationMinutes(startMins: number, endMins: number): number {
  if (endMins <= startMins) return (24 * 60 - startMins) + endMins;
  return endMins - startMins;
}

export function isOffShiftType(type?: string | null): boolean {
  return (type || '').toUpperCase() === 'OFF';
}

/** Friday in Asia/Baghdad (Jum'a). */
export function isBaghdadFriday(date: Date): boolean {
  const weekday = date.toLocaleDateString('en-US', { timeZone: 'Asia/Baghdad', weekday: 'short' });
  return weekday === 'Fri';
}

export function baghdadDateKey(date: Date): string {
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
}

/**
 * Friday is a weekly rest day unless a working (non-OFF) roster shift is assigned.
 * That assigned shift is the overtime / weekend-work override.
 */
export function isRestDay(date: Date, shiftType?: string | null): boolean {
  if (!isBaghdadFriday(date)) return false;
  return !shiftType || isOffShiftType(shiftType);
}

/** Calendar days in a month that are expected working days (skip Fridays unless overridden). */
export function countExpectedWorkingDays(
  periodYear: number,
  periodMonth: number,
  fridayOverrideKeys?: Set<string>,
  excludeFridays = true,
): number {
  const totalDays = new Date(periodYear, periodMonth, 0).getDate();
  if (!excludeFridays) return Math.max(1, totalDays);
  let expected = 0;
  for (let day = 1; day <= totalDays; day++) {
    const iso = `${periodYear}-${String(periodMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const noon = new Date(`${iso}T12:00:00.000${BAGHDAD_OFFSET}`);
    if (isBaghdadFriday(noon)) {
      if (fridayOverrideKeys?.has(iso)) expected++;
      continue;
    }
    expected++;
  }
  return Math.max(1, expected);
}

/** Count approved-leave weekdays, optionally skipping Fridays. */
export function countLeaveWeekdays(start: Date, end: Date, excludeFridays = true): number {
  let count = 0;
  const cursor = new Date(start);
  cursor.setHours(12, 0, 0, 0);
  const last = new Date(end);
  last.setHours(12, 0, 0, 0);
  while (cursor <= last) {
    if (!excludeFridays || !isBaghdadFriday(cursor)) count++;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

export function penalizableLateMinutes(lateMinutes: number, grace = GRACE_PERIOD_MINUTES): number {
  return Math.max(0, lateMinutes - grace);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function baghdadWallMinutes(date: Date): number {
  const str = date.toLocaleTimeString('en-US', { timeZone: 'Asia/Baghdad', hour12: false });
  const [h, m] = str.split(':').map(Number);
  return h * 60 + m;
}

function shiftWindowAbs(
  checkIn: Date,
  startHour: number,
  startMinute: number,
  endHour: number,
  endMinute: number,
): { start: Date; end: Date } {
  const dateStr = checkIn.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
  const start = new Date(`${dateStr}T${pad2(startHour)}:${pad2(startMinute)}:00.000${BAGHDAD_OFFSET}`);
  let end = new Date(`${dateStr}T${pad2(endHour)}:${pad2(endMinute)}:00.000${BAGHDAD_OFFSET}`);
  if (end.getTime() <= start.getTime()) {
    end = new Date(end.getTime() + 24 * 60 * 60 * 1000);
  }
  return { start, end };
}

export type AttendanceCalc = {
  status: 'ON_TIME' | 'EARLY' | 'LATE' | 'EARLY_LEAVE' | 'COMPLETED';
  hoursWorked: number;
  lateMinutes: number;
  breakMinutes: number;
  earlyLeaveMinutes: number;
  penalizableLateMinutes: number;
};

/**
 * Match a punch pair against an assigned ShiftTemplate window.
 *
 * Clock-in:
 *  - within GRACE_PERIOD_MINUTES of start → ON_TIME (rights protected)
 *  - earlier → EARLY; later than grace → LATE
 *
 * Clock-out:
 *  - compared to template endTime (overnight-safe via absolute Baghdad timestamps)
 *  - within EARLY_LEAVE_GRACE_MINUTES of end → COMPLETED and payable hours
 *    are not reduced below the scheduled duration (legitimate hours kept)
 *  - earlier than that → EARLY_LEAVE; only minutes beyond grace are penalized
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
): AttendanceCalc {
  const startMins = shiftStartHour * 60 + shiftStartMinute;
  const defaultDurationH = shiftType === 'NIGHT' ? 10 : 8;
  const endMins = (shiftEndHour != null && shiftEndMinute != null)
    ? shiftEndHour * 60 + shiftEndMinute
    : (startMins + defaultDurationH * 60) % (24 * 60);
  const resolvedEndHour = Math.floor(endMins / 60);
  const resolvedEndMinute = endMins % 60;

  const actualCheckInMinutes = baghdadWallMinutes(checkIn);
  const calculatedLateMinutes = actualCheckInMinutes - startMins;
  const lateMinutes = Math.max(0, calculatedLateMinutes);

  let status: AttendanceCalc['status'] = 'ON_TIME';
  if (calculatedLateMinutes < 0) status = 'EARLY';
  else if (lateMinutes > graceMinutes) status = 'LATE';
  else status = 'ON_TIME';

  const penalizableLate = penalizableLateMinutes(lateMinutes, graceMinutes);
  let hoursWorked = 0;
  let earlyLeaveMinutes = 0;

  if (checkOut) {
    const rawHours = (checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60);
    const actualHours = Math.min(Math.max(0, rawHours - (breakMinutes / 60)), 24);

    const { start: shiftStartAbs, end: shiftEndAbs } = shiftWindowAbs(
      checkIn, shiftStartHour, shiftStartMinute, resolvedEndHour, resolvedEndMinute,
    );
    const scheduledHours = Math.min(
      24,
      Math.max(0, (shiftEndAbs.getTime() - shiftStartAbs.getTime()) / (1000 * 60 * 60) - (breakMinutes / 60)),
    );

    const minutesBeforeEnd = Math.round((shiftEndAbs.getTime() - checkOut.getTime()) / 60000);

    if (minutesBeforeEnd <= graceMinutes) {
      status = 'COMPLETED';
      earlyLeaveMinutes = 0;
      hoursWorked = Math.max(actualHours, scheduledHours);
    } else {
      status = 'EARLY_LEAVE';
      earlyLeaveMinutes = Math.max(0, minutesBeforeEnd - graceMinutes);
      hoursWorked = actualHours;
    }
  }

  return {
    status,
    hoursWorked: parseFloat(hoursWorked.toFixed(2)),
    lateMinutes,
    breakMinutes,
    earlyLeaveMinutes,
    penalizableLateMinutes: penalizableLate,
  };
}

/** Coerce Prisma Decimals / strings / null to a finite number (never NaN). */
function n(value: unknown): number {
  const x = Number(value);
  return Number.isFinite(x) ? x : 0;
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
 * Late penalty uses minutes *beyond* the 15-minute grace window, plus
 * early-departure minutes beyond grace. Fridays are excluded from expected
 * working days unless `fridayOverrideDays` is supplied.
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
  excludeFridays?: boolean;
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

  const fridayOverrideKeys = new Set<string>();
  const overrideCount = Math.max(0, Math.round(n(params.fridayOverrideDays)));
  if (overrideCount > 0) {
    const totalDays = new Date(periodYear, periodMonth, 0).getDate();
    let tagged = 0;
    for (let day = 1; day <= totalDays && tagged < overrideCount; day++) {
      const iso = `${periodYear}-${String(periodMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const noon = new Date(`${iso}T12:00:00.000${BAGHDAD_OFFSET}`);
      if (isBaghdadFriday(noon)) {
        fridayOverrideKeys.add(iso);
        tagged++;
      }
    }
  }

  const expectedWorkingDays = countExpectedWorkingDays(
    periodYear,
    periodMonth,
    params.excludeFridays === false ? undefined : fridayOverrideKeys,
    params.excludeFridays !== false,
  );

  // Missing attendance data must NOT be treated as "zero days worked" —
  // that used to set absencePenalty ≈ baseSalary and wipe net pay down
  // to (bonuses − deductions). Omit uniqueAttendanceDays → assume present.
  const attendanceProvided =
    params.uniqueAttendanceDays !== undefined && params.uniqueAttendanceDays !== null;
  const uniqueAttendanceDays = attendanceProvided
    ? n(params.uniqueAttendanceDays)
    : expectedWorkingDays;

  const absentDays = Math.max(0, expectedWorkingDays - uniqueAttendanceDays - approvedFullDayLeaves);

  const hourlyRate = baseSalary / HOURLY_OVERTIME_DIVISOR;
  const overtimePay = n((overtimeHours * hourlyRate * OVERTIME_RATE).toFixed(2));

  const dailyBase = baseSalary / expectedWorkingDays;
  const nightShiftAllowance = n((nightShiftDays * dailyBase * NIGHT_SHIFT_ALLOWANCE_RATE).toFixed(2));

  const hazardAllowance = params.includeHazardPay
    ? n((baseSalary * HAZARD_ALLOWANCE_RATE).toFixed(2))
    : 0;

  const allowances = overtimePay + nightShiftAllowance + hazardAllowance;

  // Callers must pass per-day minutes already beyond the 15-minute grace window.
  // Grace is applied per punch — never against the monthly sum.
  const timeShortfallMinutes = totalLateMinutes + totalEarlyLeaveMinutes;
  const latePenalty = Math.round(timeShortfallMinutes * (baseSalary / expectedWorkingDays / 8 / 60));
  const absencePenalty = Math.round(absentDays * dailyBase);

  const taxDeduction = n(((baseSalary + bonuses + allowances) * TAX_RATE).toFixed(2));
  const insuranceDeduction = n((baseSalary * INSURANCE_RATE).toFixed(2));
  const taxes = taxDeduction + insuranceDeduction;

  const grossPay = n((baseSalary + bonuses + allowances).toFixed(2));
  const netPay = n((
    baseSalary + bonuses + allowances - deductions - absencePenalty - latePenalty - taxes
  ).toFixed(2));

  return {
    overtimePay,
    nightShiftAllowance,
    hazardAllowance,
    otherAllowances: bonuses,
    grossPay,
    taxDeduction,
    insuranceDeduction,
    otherDeductions: deductions,
    totalLateMinutes: timeShortfallMinutes,
    latePenalty,
    absentDays,
    absencePenalty,
    netPay };
}

export type PeriodAttendanceRow = {
  date: Date;
  hoursWorked?: unknown;
  lateMinutes?: number | null;
  shiftType?: string | null;
  checkIn?: Date | null;
  checkOut?: Date | null;
  breakMinutes?: number | null;
  status?: string | null;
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
};

export function attendanceRulesFromSetting(setting?: {
  lateGracePeriod?: number | null;
  overtimeRules?: boolean | null;
  overtimeThresholdHours?: number | null;
  lateDeductionsEnabled?: boolean | null;
  earlyLeavePenaltiesEnabled?: boolean | null;
  fridayRestDayExclusion?: boolean | null;
} | null): AttendanceSettingRules {
  const graceRaw = setting?.lateGracePeriod;
  const graceMinutes = graceRaw != null && Number.isFinite(Number(graceRaw))
    ? Math.max(0, Math.min(180, Number(graceRaw)))
    : GRACE_PERIOD_MINUTES;
  return {
    graceMinutes,
    overtimeRulesEnabled: setting?.overtimeRules !== false,
    overtimeThreshold: setting?.overtimeThresholdHours ?? 8,
    lateDeductionsEnabled: setting?.lateDeductionsEnabled !== false,
    earlyLeavePenaltiesEnabled: setting?.earlyLeavePenaltiesEnabled !== false,
    fridayRestDayExclusion: setting?.fridayRestDayExclusion !== false,
  };
}

/**
 * Daily / weekly payroll aggregation:
 *  - skip Fridays unless a working roster shift (weekend override) is assigned
 *  - unscheduled Friday hours become overtime, not presence credit
 *  - late / early-leave minutes are billed only beyond the per-day grace window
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
}): {
  uniqueAttendanceDays: number;
  fridayOverrideCount: number;
  overtimeHours: number;
  totalPenalizableLateMinutes: number;
  totalEarlyLeaveMinutes: number;
  nightShiftDays: number;
} {
  const grace = params.graceMinutes ?? GRACE_PERIOD_MINUTES;
  const excludeFridays = params.fridayRestDayExclusion !== false;
  const billLate = params.lateDeductionsEnabled !== false;
  const billEarly = params.earlyLeavePenaltiesEnabled !== false;
  const shiftByDate = new Map<string, string>();
  const fridayOverrideKeys = new Set<string>();
  for (const s of params.shifts) {
    const key = baghdadDateKey(s.date);
    shiftByDate.set(key, s.type);
    if (excludeFridays && isBaghdadFriday(s.date) && !isOffShiftType(s.type)) {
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
    const hours = Number(a.hoursWorked || 0);
    const present = Boolean(a.checkIn) || (hours > 0 && a.status !== 'ABSENT' && a.status !== 'DAY_OFF');

    if (excludeFridays && friday && !override) {
      if (params.overtimeRulesEnabled && hours > 0) overtimeHours += hours;
      continue;
    }

    if (present) presenceKeys.add(key);
    if (a.shiftType === 'NIGHT') nightShiftDays++;

    if (params.overtimeRulesEnabled && hours > params.overtimeThreshold) {
      overtimeHours += hours - params.overtimeThreshold;
    }

    if (billLate) {
      totalPenalizableLateMinutes += penalizableLateMinutes(a.lateMinutes ?? 0, grace);
    }

    const template = rosterType ? params.templatesByName[rosterType] : undefined;
    if (billEarly && a.checkIn && a.checkOut && template?.startTime && template?.endTime) {
      const startMins = parseTimeToMinutes(template.startTime);
      const endMins = parseTimeToMinutes(template.endTime);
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
      );
      totalEarlyLeaveMinutes += calc.earlyLeaveMinutes;
    }
  }

  return {
    uniqueAttendanceDays: presenceKeys.size,
    fridayOverrideCount: fridayOverrideKeys.size,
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
