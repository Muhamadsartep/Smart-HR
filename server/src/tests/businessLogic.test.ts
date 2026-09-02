/**
 * Unit Tests — calculatePayroll (businessLogic.ts)
 *
 * Focus: verifying that the late-arrival penalty scales strictly and
 * proportionally with each employee's individual base salary.
 *
 * Formula under test:
 *   perMinuteWage = baseSalary / 30 / 8 / 60   (standard 8-hour day, 30-day month)
 *   latePenalty   = Math.round(totalLateMinutes * perMinuteWage)
 */

import { calculatePayroll, countExpectedWorkingDays, calculateAttendance, GRACE_PERIOD_MINUTES, isBaghdadFriday, penalizableLateMinutes } from '../businessLogic.js';

const TEST_MONTH = 9;
const TEST_YEAR = 2026;

/** Isolated penalty calculation — mirrors the formula in businessLogic exactly. */
function expectedPenalty(baseSalary: number, lateMinutes: number): number {
  const days = countExpectedWorkingDays(TEST_YEAR, TEST_MONTH);
  return Math.round((baseSalary / days / 8 / 60) * lateMinutes);
}

const period = { periodMonth: TEST_MONTH, periodYear: TEST_YEAR };

// ─── Late-penalty proportionality tests ──────────────────────────────────────

describe('calculatePayroll — late-penalty proportionality', () => {
  const LATE_MINUTES = 50;

  const workerA = { baseSalary: 500_000, label: 'Worker A (500,000 IQD)' };
  const workerB = { baseSalary: 1_000_000, label: 'Worker B (1,000,000 IQD)' };

  it('Worker A penalty equals Math.round((500000 / 30 / 8 / 60) * 50)', () => {
    const { latePenalty } = calculatePayroll({
      baseSalary:    workerA.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false, ...period,
      totalLateMinutes: LATE_MINUTES });
    expect(latePenalty).toBe(expectedPenalty(workerA.baseSalary, LATE_MINUTES));
  });

  it('Worker B penalty equals Math.round((1000000 / 30 / 8 / 60) * 50)', () => {
    const { latePenalty } = calculatePayroll({
      baseSalary:    workerB.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false, ...period,
      totalLateMinutes: LATE_MINUTES });
    expect(latePenalty).toBe(expectedPenalty(workerB.baseSalary, LATE_MINUTES));
  });

  it('Worker B penalty is exactly double Worker A penalty for the same late minutes', () => {
    const penaltyA = calculatePayroll({
      baseSalary:    workerA.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false, ...period,
      totalLateMinutes: LATE_MINUTES }).latePenalty;

    const penaltyB = calculatePayroll({
      baseSalary:    workerB.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false, ...period,
      totalLateMinutes: LATE_MINUTES }).latePenalty;

    // Strict double — same late minutes, double the salary ⇒ double the penalty
    expect(penaltyB).toBe(penaltyA * 2);
  });

  it('penalty is 0 when employee has no late minutes', () => {
    const { latePenalty } = calculatePayroll({
      baseSalary:    workerA.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false, ...period,
      totalLateMinutes: 0 });
    expect(latePenalty).toBe(0);
  });

  it('penalty is 0 when totalLateMinutes is omitted (defaults to 0)', () => {
    const { latePenalty } = calculatePayroll({
      baseSalary:    workerA.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false });
    expect(latePenalty).toBe(0);
  });

  it('penalty is a whole integer — no floating-point drift (Math.round applied)', () => {
    // Use a salary that produces a non-terminating per-minute wage
    const oddSalary = 777_777;
    const { latePenalty } = calculatePayroll({
      baseSalary:    oddSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false, ...period,
      totalLateMinutes: 37, // arbitrary non-round minutes
    });
    expect(Number.isInteger(latePenalty)).toBe(true);
    expect(latePenalty).toBe(expectedPenalty(oddSalary, 37));
  });

  it('penalty is deducted from netPay — lower salary yields lower deduction', () => {
    const resultA = calculatePayroll({
      baseSalary:    workerA.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false, ...period,
      totalLateMinutes: LATE_MINUTES });

    const resultB = calculatePayroll({
      baseSalary:    workerB.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false, ...period,
      totalLateMinutes: LATE_MINUTES });

    // Both workers lose the same *fraction* of their salary;
    // in absolute terms B loses more, so B's latePenalty > A's.
    expect(resultB.latePenalty).toBeGreaterThan(resultA.latePenalty);

    // And the deduction reduces netPay correctly for each
    const expectedNetA = resultA.grossPay - resultA.latePenalty;
    const expectedNetB = resultB.grossPay - resultB.latePenalty;
    expect(resultA.netPay).toBeCloseTo(expectedNetA, 1);
    expect(resultB.netPay).toBeCloseTo(expectedNetB, 1);
  });

  it('penalty scales proportionally with late minutes for the same salary', () => {
    const salary = 600_000;
    const minutes10 = calculatePayroll({
      baseSalary: salary, overtimeHours: 0, nightShiftDays: 0,
      includeHazardPay: false, ...period, totalLateMinutes: 10 }).latePenalty;
    const minutes30 = calculatePayroll({
      baseSalary: salary, overtimeHours: 0, nightShiftDays: 0,
      includeHazardPay: false, ...period, totalLateMinutes: 30 }).latePenalty;
    const minutes60 = calculatePayroll({
      baseSalary: salary, overtimeHours: 0, nightShiftDays: 0,
      includeHazardPay: false, ...period, totalLateMinutes: 60 }).latePenalty;

    // Each is independently computed as Math.round(perMinuteWage * lateMinutes).
    // Math.round is applied once per call (not accumulated), so the ratio is
    // proportional within ±1 IQD of rounding error — verified against the
    // expected formula directly.
    expect(minutes10).toBe(expectedPenalty(salary, 10));
    expect(minutes30).toBe(expectedPenalty(salary, 30));
    expect(minutes60).toBe(expectedPenalty(salary, 60));

    // Monotonicity: more minutes → larger or equal penalty
    expect(minutes30).toBeGreaterThanOrEqual(minutes10);
    expect(minutes60).toBeGreaterThanOrEqual(minutes30);
  });
});

describe('calculatePayroll — net pay formula (no annual increase)', () => {
  it('450,000 base + 50,000 bonus − 10,000 deduction = 490,000', () => {
    const result = calculatePayroll({
      baseSalary: 450_000,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false, ...period,
      otherAllowances: 50_000,
      otherDeductions: 10_000,
      totalLateMinutes: 0 });
    expect(result.netPay).toBe(490_000);
    expect(result.grossPay).toBe(500_000);
    expect(result.absencePenalty).toBe(0);
    expect(result.latePenalty).toBe(0);
    expect(result.taxDeduction).toBe(0);
  });

  it('does not add an annual-increase delta on top of baseSalary', () => {
    const withIncreaseAlreadyInBase = calculatePayroll({
      baseSalary: 500_000, // 450k + 50k already applied to the contract
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false, ...period,
      otherAllowances: 0,
      otherDeductions: 0 });
    expect(withIncreaseAlreadyInBase.netPay).toBe(500_000);
  });
});

describe('calculateAttendance — shift matching and 15-minute grace', () => {
  const day = '2026-09-02'; // Wednesday
  const start = new Date(`${day}T08:00:00.000+03:00`);
  const end = new Date(`${day}T16:00:00.000+03:00`);

  it('check-in at shift start + 15 min is ON_TIME', () => {
    const checkIn = new Date(`${day}T08:15:00.000+03:00`);
    const calc = calculateAttendance(checkIn, null, 'DAY', 8, 0);
    expect(calc.status).toBe('ON_TIME');
    expect(calc.lateMinutes).toBe(15);
    expect(calc.penalizableLateMinutes).toBe(0);
    expect(GRACE_PERIOD_MINUTES).toBe(15);
  });

  it('check-in at shift start + 16 min is LATE and bills 1 minute', () => {
    const checkIn = new Date(`${day}T08:16:00.000+03:00`);
    const calc = calculateAttendance(checkIn, null, 'DAY', 8, 0);
    expect(calc.status).toBe('LATE');
    expect(calc.lateMinutes).toBe(16);
    expect(calc.penalizableLateMinutes).toBe(1);
  });

  it('clock-out 10 min early still COMPLETED and keeps scheduled hours', () => {
    const calc = calculateAttendance(start, new Date(`${day}T15:50:00.000+03:00`), 'DAY', 8, 0, 0, 16, 0);
    expect(calc.status).toBe('COMPLETED');
    expect(calc.earlyLeaveMinutes).toBe(0);
    expect(calc.hoursWorked).toBe(8);
  });

  it('clock-out 30 min early is EARLY_LEAVE and bills minutes beyond grace', () => {
    const calc = calculateAttendance(start, new Date(`${day}T15:30:00.000+03:00`), 'DAY', 8, 0, 0, 16, 0);
    expect(calc.status).toBe('EARLY_LEAVE');
    expect(calc.earlyLeaveMinutes).toBe(15); // 30 - 15 grace
    expect(calc.hoursWorked).toBe(7.5);
  });

  it('overnight night shift uses template endTime the next morning', () => {
    const nightIn = new Date(`${day}T20:00:00.000+03:00`);
    const nightOut = new Date(`2026-09-03T08:00:00.000+03:00`);
    const calc = calculateAttendance(nightIn, nightOut, 'NIGHT', 20, 0, 60, 8, 0);
    expect(calc.status).toBe('COMPLETED');
    expect(calc.hoursWorked).toBe(11); // 12h window minus 60 min break
  });
});

describe('Friday rest day (Jum\'a)', () => {
  it('detects Friday in Asia/Baghdad', () => {
    expect(isBaghdadFriday(new Date('2026-09-04T12:00:00.000+03:00'))).toBe(true);
    expect(isBaghdadFriday(new Date('2026-09-02T12:00:00.000+03:00'))).toBe(false);
  });

  it('September 2026 expected working days exclude 4 Fridays', () => {
    expect(countExpectedWorkingDays(2026, 9)).toBe(26);
  });

  it('a scheduled Friday override increases expected working days by 1', () => {
    expect(countExpectedWorkingDays(2026, 9, new Set(['2026-09-04']))).toBe(27);
  });

  it('penalizableLateMinutes subtracts the 15-minute grace per punch', () => {
    expect(penalizableLateMinutes(15)).toBe(0);
    expect(penalizableLateMinutes(16)).toBe(1);
    expect(penalizableLateMinutes(0)).toBe(0);
  });
});

