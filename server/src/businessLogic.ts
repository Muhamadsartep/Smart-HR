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
 * Rules:
 * - Grace period: 10 minutes. Arrivals within 10 min = On Time
 * - 11+ minutes late = "Late" status. Penalty duration = full lateness (but NO financial deduction per hospital policy)
 * - 10H shifts (Night shift / Long shift): 60 minute break deducted from worked hours
 * - 8H shifts (Day shift): No break deduction
 */
export function calculateAttendance(
  checkIn: Date,
  checkOut: Date | null,
  shiftType: 'DAY' | 'NIGHT',
  shiftStartHour: number = shiftType === 'DAY' ? 8 : 20
): {
  status: 'ON_TIME' | 'LATE' | 'EARLY_LEAVE';
  hoursWorked: number;
  lateMinutes: number;
  breakMinutes: number;
} {
  const shiftStart = new Date(checkIn);
  shiftStart.setHours(shiftStartHour, 0, 0, 0);

  const lateMs = checkIn.getTime() - shiftStart.getTime();
  const lateMinutes = Math.max(0, Math.floor(lateMs / 60000));

  let status: 'ON_TIME' | 'LATE' | 'EARLY_LEAVE' = 'ON_TIME';
  if (lateMinutes > GRACE_PERIOD_MINUTES) {
    status = 'LATE';
  }

  // Expected shift duration
  const expectedHours = shiftType === 'NIGHT' ? 10 : 8;
  const breakMinutes = shiftType === 'NIGHT' ? 60 : 0;

  let hoursWorked = 0;
  if (checkOut) {
    const rawMs = checkOut.getTime() - checkIn.getTime();
    const rawHours = rawMs / (1000 * 60 * 60);
    // Subtract break time for 10-hour shifts
    hoursWorked = Math.max(0, rawHours - (breakMinutes / 60));
  }

  return { status, hoursWorked: parseFloat(hoursWorked.toFixed(2)), lateMinutes, breakMinutes };
}

/**
 * Calculate monthly payroll for an employee.
 * 
 * Formula:
 *   Gross = BaseSalary + OvertimePay (1.5x) + NightShiftAllowance + HazardAllowance + OtherAllowances
 *   Deductions = Tax (7%) + Insurance (5%) + OtherDeductions
 *   Net = Gross - Deductions
 * 
 * NO late penalties per hospital policy.
 */
export function calculatePayroll(params: {
  baseSalary: number;
  overtimeHours: number;
  nightShiftDays: number;
  includeHazardPay: boolean;
  otherAllowances?: number;
  otherDeductions?: number;
}): {
  overtimePay: number;
  nightShiftAllowance: number;
  hazardAllowance: number;
  otherAllowances: number;
  grossPay: number;
  taxDeduction: number;
  insuranceDeduction: number;
  otherDeductions: number;
  netPay: number;
} {
  const {
    baseSalary,
    overtimeHours,
    nightShiftDays,
    includeHazardPay,
    otherAllowances = 0,
    otherDeductions = 0,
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

  const taxDeduction = parseFloat((grossPay * TAX_RATE).toFixed(2));
  const insuranceDeduction = parseFloat((baseSalary * INSURANCE_RATE).toFixed(2));
  const totalDeductions = taxDeduction + insuranceDeduction + otherDeductions;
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
