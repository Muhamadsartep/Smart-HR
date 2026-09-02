/**
 * Core Business Logic for Hospital HR System
 */

export const GRACE_PERIOD_MINUTES = 10;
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
 * Calculate attendance status and hours for a given shift.
 *
 * Clock-in rules:
 * - Arrivals within GRACE_PERIOD_MINUTES (15 min) of shift start = On Time
 * - Arrivals more than GRACE_PERIOD_MINUTES late = "Late" status (no financial penalty per hospital policy)
 * - Arrivals before shift start = "Early"
 *
 * Clock-out / early-departure rules:
 * - Comparison is done strictly on HH:mm — seconds are completely ignored.
 * - EARLY_LEAVE_GRACE_MINUTES (5 min): any clock-out within 5 minutes before the
 *   scheduled shift end is treated as a full, completed shift (NOT Early Departure).
 *   e.g. shift ends 17:00 → punches at 16:55, 16:56 … 16:59, 17:00 all → COMPLETED.
 * - Clock-outs earlier than (shiftEnd − 5 min) → EARLY_LEAVE.
 *
 * Total hours worked is always calculated from exact timestamps (seconds included).
 *
 * Shift duration:
 * - 10H shifts (Night / Long): 60-minute break deducted from worked hours
 * - 8H shifts (Day): no break deduction
 */
export function calculateAttendance(
  checkIn: Date,
  checkOut: Date | null,
  shiftType: 'DAY' | 'NIGHT',
  shiftStartHour: number,
  shiftStartMinute: number,
  breakMinutes: number = 0
): {
  status: 'ON_TIME' | 'EARLY' | 'LATE' | 'EARLY_LEAVE' | 'COMPLETED';
  hoursWorked: number;
  lateMinutes: number;
  breakMinutes: number;
} {
  const baghdadTimeStr = checkIn.toLocaleTimeString('en-US', { timeZone: 'Asia/Baghdad', hour12: false });
  const [checkInH, checkInM] = baghdadTimeStr.split(':').map(Number);
  const actualCheckInMinutes = checkInH * 60 + checkInM;

  const shiftStartTimeMinutes = shiftStartHour * 60 + shiftStartMinute;
  const calculatedLateMinutes = actualCheckInMinutes - shiftStartTimeMinutes;
  const lateMinutes = Math.max(0, calculatedLateMinutes);

  let status: 'ON_TIME' | 'EARLY' | 'LATE' | 'EARLY_LEAVE' | 'COMPLETED' = 'ON_TIME';

  if (calculatedLateMinutes < 0) {
    status = 'EARLY';
  } else if (lateMinutes > GRACE_PERIOD_MINUTES) {
    status = 'LATE';
  } else {
    status = 'ON_TIME';
  }

  // Expected shift duration
  const expectedHours = shiftType === 'NIGHT' ? 10 : 8;

  let hoursWorked = 0;
  if (checkOut) {
    const rawMs = checkOut.getTime() - checkIn.getTime();
    const rawHours = rawMs / (1000 * 60 * 60);
    // Subtract dynamically calculated break time
    hoursWorked = Math.min(Math.max(0, rawHours - (breakMinutes / 60)), 24);

    // ── Shift completion / early-departure logic ────────────────────────────
    //
    // ROOT CAUSE FIX (Timezone Mismatch):
    // ==========================================================================
    // `checkOut` arrives from the DB as a UTC Date object.
    // `shiftEnd` is built by arithmetic on a +03:00 Date, so internally it is
    // also stored as a UTC epoch — but its wall-clock Baghdad value differs from
    // what `Date.getHours()` returns on a UTC server by exactly 3 hours.
    //
    // BROKEN (before fix):
    //   checkOutMinutes = checkOut.getHours() * 60 + checkOut.getMinutes();
    //   shiftEndMinutes = shiftEnd.getHours()  * 60 + shiftEnd.getMinutes();
    // On a UTC server, a 15:02 Baghdad checkout → getHours()=12, giving 722 min.
    // A 15:00 Baghdad shift end → getHours()=12, but the *epoch* difference caused
    // shiftEnd.getHours()=12 while checkOut.getHours()=12 as well, creating an
    // apparent 0-minute delta that was still computed incorrectly once DST or
    // other skew was involved.  More critically, when the shift spans midnight
    // locally the epoch date used by getHours() is wrong entirely.
    //
    // CORRECT FIX:
    // Always extract wall-clock hours/minutes in Asia/Baghdad for BOTH timestamps.
    // This is already done for the check-in comparison above; we apply the same
    // pattern here to guarantee both sides of the comparison share the same tz.
    // ==========================================================================

    // Step 1: build the absolute shift-end timestamp.
    const baghdadDateStr = checkIn.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' }); // YYYY-MM-DD
    const shiftStartAbs = new Date(`${baghdadDateStr}T${shiftStartHour.toString().padStart(2, '0')}:${shiftStartMinute.toString().padStart(2, '0')}:00.000+03:00`);
    const shiftEnd = new Date(shiftStartAbs.getTime() + expectedHours * 60 * 60 * 1000);

    // Step 2: extract wall-clock HH:mm for BOTH timestamps in Asia/Baghdad.
    //         Using toLocaleTimeString with an explicit timeZone ensures the
    //         comparison is completely immune to the server's own UTC offset.
    const checkOutBaghdadStr = checkOut.toLocaleTimeString('en-US', { timeZone: 'Asia/Baghdad', hour12: false });
    const shiftEndBaghdadStr  = shiftEnd.toLocaleTimeString('en-US', { timeZone: 'Asia/Baghdad', hour12: false });

    const [coH, coM] = checkOutBaghdadStr.split(':').map(Number);
    const [seH, seM] = shiftEndBaghdadStr.split(':').map(Number);

    // Convert to absolute minutes from midnight (Baghdad local day) — seconds ignored.
    const checkOutMinutes = coH * 60 + coM;
    const shiftEndMinutes = seH * 60 + seM;

    // Step 3: apply a 5-minute early-departure grace period.
    //         Any clock-out at (shiftEnd − 5 min) or later is considered COMPLETED.
    const EARLY_LEAVE_GRACE_MINUTES = 5;
    const minutesBeforeEnd = shiftEndMinutes - checkOutMinutes; // positive = left early

    if (minutesBeforeEnd <= EARLY_LEAVE_GRACE_MINUTES) {
      // Within grace window (or on time / overtime) → full shift completed
      status = 'COMPLETED';
    } else {
      // Genuinely left more than 5 minutes early → EARLY_LEAVE
      // This overrides both ON_TIME and LATE check-in statuses intentionally.
      status = 'EARLY_LEAVE';
    }
  }

  return { status, hoursWorked: parseFloat(hoursWorked.toFixed(2)), lateMinutes, breakMinutes };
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
 */
export function calculatePayroll(params: {
  baseSalary: number;
  overtimeHours: number;
  nightShiftDays: number;
  includeHazardPay: boolean;
  otherAllowances?: number;
  otherDeductions?: number;
  totalLateMinutes?: number;
  periodMonth?: number;
  periodYear?: number;
  uniqueAttendanceDays?: number;
  approvedFullDayLeaves?: number;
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
  const periodMonth = n(params.periodMonth) || new Date().getMonth() + 1;
  const periodYear = n(params.periodYear) || new Date().getFullYear();
  const approvedFullDayLeaves = n(params.approvedFullDayLeaves);

  const totalDaysInMonth = new Date(periodYear, periodMonth, 0).getDate();
  let totalFridays = 0;
  for (let day = 1; day <= totalDaysInMonth; day++) {
    if (new Date(periodYear, periodMonth - 1, day).getDay() === 5) {
      totalFridays++;
    }
  }
  const expectedWorkingDays = Math.max(1, totalDaysInMonth - totalFridays);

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

  const latePenalty = Math.round(totalLateMinutes * (baseSalary / expectedWorkingDays / 8 / 60));
  const absencePenalty = Math.round(absentDays * dailyBase);

  const taxDeduction = n(( (baseSalary + bonuses + allowances) * TAX_RATE ).toFixed(2));
  const insuranceDeduction = n((baseSalary * INSURANCE_RATE).toFixed(2));
  const taxes = taxDeduction + insuranceDeduction;

  // Net Pay = Base Salary + Bonuses + Allowances − Deductions − Absence Penalty − Late Penalty − Taxes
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
    totalLateMinutes,
    latePenalty,
    absentDays,
    absencePenalty,
    netPay,
  };
}

/**
 * Determine if a department gets hazard pay.
 */
export const HAZARD_DEPARTMENTS = ['Emergency', 'ICU', 'Pediatrics', 'Surgery'];
export function departmentGetsHazardPay(deptName: string): boolean {
  return HAZARD_DEPARTMENTS.some(d => deptName.toLowerCase().includes(d.toLowerCase()));
}
