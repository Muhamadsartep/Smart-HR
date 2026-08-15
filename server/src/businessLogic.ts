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
  shiftStartMinute: number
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
  const breakMinutes = shiftType === 'NIGHT' ? 60 : 0;

  let hoursWorked = 0;
  if (checkOut) {
    const rawMs = checkOut.getTime() - checkIn.getTime();
    const rawHours = rawMs / (1000 * 60 * 60);
    // Subtract break time for 10-hour shifts; clamp to [0, 24] — a single
    // attendance record can never legitimately exceed one calendar day.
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

/**
 * Calculate monthly payroll for an employee.
 *
 * Formula:
 *   Gross = BaseSalary + OvertimePay (1.5x) + NightShiftAllowance + HazardAllowance + OtherAllowances
 *   Deductions = Tax + Insurance + OtherDeductions + LatePenalty
 *   Net = Gross - Deductions
 *
 * Late-penalty formula (field-service policy):
 *   perMinuteWage = baseSalary / 30 / 8 / 60   (standard 8-hour day, 30-day month)
 *   latePenalty   = Math.round(totalLateMinutes * perMinuteWage)
 *   Integer IQD — no floating-point drift.
 */
export function calculatePayroll(params: {
  baseSalary: number;
  overtimeHours: number;
  nightShiftDays: number;
  includeHazardPay: boolean;
  otherAllowances?: number;
  otherDeductions?: number;
  totalLateMinutes?: number;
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
  netPay: number;
} {
  const {
    baseSalary,
    overtimeHours,
    nightShiftDays,
    includeHazardPay,
    otherAllowances = 0,
    otherDeductions = 0,
    totalLateMinutes = 0,
  } = params;

  // Hourly rate for overtime
  const hourlyRate = baseSalary / HOURLY_OVERTIME_DIVISOR;
  const overtimePay = parseFloat((overtimeHours * hourlyRate * OVERTIME_RATE).toFixed(2));

  // Night shift allowance: 15% of daily base per night shift day
  const dailyBase = baseSalary / 22; // 22 working days/month
  const nightShiftAllowance = parseFloat((nightShiftDays * dailyBase * NIGHT_SHIFT_ALLOWANCE_RATE).toFixed(2));

  // Hazard pay (for ICU, Emergency, etc.)
  const hazardAllowance = includeHazardPay
    ? parseFloat((baseSalary * HAZARD_ALLOWANCE_RATE).toFixed(2))
    : 0;

  const grossPay = parseFloat(
    (baseSalary + overtimePay + nightShiftAllowance + hazardAllowance + otherAllowances).toFixed(2)
  );

  // Late-arrival penalty — rounded to whole IQD, no floating-point drift
  // perMinuteWage = monthly salary ÷ 30 days ÷ 8 hours ÷ 60 minutes
  const perMinuteWage = baseSalary / 30 / 8 / 60;
  const latePenalty = Math.round(totalLateMinutes * perMinuteWage);

  const taxDeduction = parseFloat((grossPay * TAX_RATE).toFixed(2));
  const insuranceDeduction = parseFloat((baseSalary * INSURANCE_RATE).toFixed(2));
  const totalDeductions = taxDeduction + insuranceDeduction + otherDeductions + latePenalty;
  const netPay = parseFloat((grossPay - totalDeductions).toFixed(2));

  return {
    overtimePay,
    nightShiftAllowance,
    hazardAllowance,
    otherAllowances,
    grossPay,
    taxDeduction,
    insuranceDeduction,
    otherDeductions,
    totalLateMinutes,
    latePenalty,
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
