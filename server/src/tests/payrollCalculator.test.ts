import { calculatePayroll, resolveCleanAllowance } from '../utils/payrollCalculator.js';

describe('PayrollCalculator — Allowance and Overtime Separation', () => {
  const basePeriod = {
    periodMonth: 9,
    periodYear: 2026,
    uniqueAttendanceDays: 22,
    excludeFridays: true,
  };

  it('strictly takes the explicit manual value entered for otherAllowances without overtime mixing', () => {
    const result = calculatePayroll({
      baseSalary: 1_000_000,
      overtimeHours: 10, // 10 hours overtime
      nightShiftDays: 2,
      includeHazardPay: true,
      otherAllowances: 75_000, // explicit manual bonus entered
      otherDeductions: 15_000,
      ...basePeriod,
    });

    // otherAllowances must strictly equal the exact manual bonus entered
    expect(result.otherAllowances).toBe(75_000);

    // overtimePay must be computed and isolated in its own field
    expect(result.overtimePay).toBeGreaterThan(0);
    // Hourly rate = 1,000,000 / 160 = 6250. 10 hrs * 6250 * 1.5 = 93750
    expect(result.overtimePay).toBe(93_750);

    // otherAllowances must NOT include overtimePay
    expect(result.otherAllowances).not.toBe(75_000 + result.overtimePay);
  });

  it('keeps otherAllowances strictly 0 when no manual bonus is provided, even with fractional overtime', () => {
    const result = calculatePayroll({
      baseSalary: 800_000,
      overtimeHours: 3.75, // Fractional overtime hours
      nightShiftDays: 0,
      includeHazardPay: false,
      otherAllowances: 0, // No manual bonus
      otherDeductions: 0,
      ...basePeriod,
    });

    // otherAllowances must remain strictly 0
    expect(result.otherAllowances).toBe(0);

    // overtimePay is computed in its own field
    expect(result.overtimePay).toBeGreaterThan(0);
    // 800,000 / 160 * 1.5 * 3.75 = 5000 * 1.5 * 3.75 = 28125
    expect(result.overtimePay).toBe(28_125);
  });

  it('leaves otherAllowances as 0 when undefined in params, without overtime contamination', () => {
    const result = calculatePayroll({
      baseSalary: 1_200_000,
      overtimeHours: 5,
      nightShiftDays: 1,
      includeHazardPay: false,
      ...basePeriod,
    });

    expect(result.otherAllowances).toBe(0);
    expect(result.overtimePay).toBeGreaterThan(0);
  });

  it('properly credits overtimePay into grossPay and netPay while keeping otherAllowances clean', () => {
    const baseSalary = 1_000_000;
    const manualBonus = 50_000;
    const overtimeHours = 8;

    const result = calculatePayroll({
      baseSalary,
      overtimeHours,
      nightShiftDays: 0,
      includeHazardPay: false,
      otherAllowances: manualBonus,
      otherDeductions: 0,
      totalLateMinutes: 0,
      ...basePeriod,
    });

    expect(result.otherAllowances).toBe(50_000);
    expect(result.overtimePay).toBe(75_000); // 1,000,000 / 160 * 1.5 * 8

    // Gross pay includes base + manual bonus + overtimePay
    expect(result.grossPay).toBe(baseSalary + manualBonus + result.overtimePay);

    // Net pay includes base + manual bonus + overtimePay (no deductions/penalties)
    expect(result.netPay).toBe(baseSalary + manualBonus + result.overtimePay);
  });

  describe('resolveCleanAllowance helper', () => {
    it('prefers explicit manual input when provided', () => {
      const resolved = resolveCleanAllowance(60_000, 40_000, 30_000);
      expect(resolved).toBe(60_000);
    });

    it('falls back to stored bonus total if manual input is undefined', () => {
      const resolved = resolveCleanAllowance(undefined, 40_000, 30_000);
      expect(resolved).toBe(40_000);
    });

    it('falls back to existing record allowance if manual input and stored bonuses are not present', () => {
      const resolved = resolveCleanAllowance(undefined, 0, 30_000);
      expect(resolved).toBe(30_000);
    });

    it('returns 0 when no explicit or stored allowance exists', () => {
      const resolved = resolveCleanAllowance(undefined, 0, 0);
      expect(resolved).toBe(0);
    });

    it('allows explicit 0 to override existing stored allowance', () => {
      const resolved = resolveCleanAllowance(0, 50_000, 30_000);
      expect(resolved).toBe(0);
    });
  });

  describe('Attendance Exemption (isAttendanceExempt)', () => {
    it('bypasses all absence and late penalties when isAttendanceExempt is true', () => {
      const result = calculatePayroll({
        baseSalary: 1_000_000,
        overtimeHours: 0,
        nightShiftDays: 0,
        includeHazardPay: false,
        totalLateMinutes: 120,
        totalEarlyLeaveMinutes: 60,
        isAttendanceExempt: true,
        periodMonth: 9,
        periodYear: 2026,
        uniqueAttendanceDays: 10,
        excludeFridays: true,
      });
      expect(result.totalLateMinutes).toBe(0);
      expect(result.latePenalty).toBe(0);
      expect(result.absentDays).toBe(0);
      expect(result.absencePenalty).toBe(0);
      expect(result.netPay).toBeGreaterThan(950_000);
    });

    it('applies penalties normally when isAttendanceExempt is false or undefined', () => {
      const result = calculatePayroll({
        baseSalary: 1_000_000,
        overtimeHours: 0,
        nightShiftDays: 0,
        includeHazardPay: false,
        totalLateMinutes: 120,
        totalEarlyLeaveMinutes: 60,
        isAttendanceExempt: false,
        periodMonth: 9,
        periodYear: 2026,
        uniqueAttendanceDays: 10,
        excludeFridays: true,
        asOfDate: new Date('2026-09-30T12:00:00Z'),
      });
      expect(result.totalLateMinutes).toBe(180);
      expect(result.latePenalty).toBeGreaterThan(0);
      expect(result.absentDays).toBeGreaterThan(0);
      expect(result.absencePenalty).toBeGreaterThan(0);
    });
  });
});
