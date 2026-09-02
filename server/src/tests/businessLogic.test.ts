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

import { calculatePayroll } from '../businessLogic.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Isolated penalty calculation — mirrors the formula in businessLogic exactly. */
function expectedPenalty(baseSalary: number, lateMinutes: number): number {
  return Math.round((baseSalary / 30 / 8 / 60) * lateMinutes);
}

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
      includeHazardPay: false,
      totalLateMinutes: LATE_MINUTES,
    });
    expect(latePenalty).toBe(expectedPenalty(workerA.baseSalary, LATE_MINUTES));
  });

  it('Worker B penalty equals Math.round((1000000 / 30 / 8 / 60) * 50)', () => {
    const { latePenalty } = calculatePayroll({
      baseSalary:    workerB.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      totalLateMinutes: LATE_MINUTES,
    });
    expect(latePenalty).toBe(expectedPenalty(workerB.baseSalary, LATE_MINUTES));
  });

  it('Worker B penalty is exactly double Worker A penalty for the same late minutes', () => {
    const penaltyA = calculatePayroll({
      baseSalary:    workerA.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      totalLateMinutes: LATE_MINUTES,
    }).latePenalty;

    const penaltyB = calculatePayroll({
      baseSalary:    workerB.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      totalLateMinutes: LATE_MINUTES,
    }).latePenalty;

    // Strict double — same late minutes, double the salary ⇒ double the penalty
    expect(penaltyB).toBe(penaltyA * 2);
  });

  it('penalty is 0 when employee has no late minutes', () => {
    const { latePenalty } = calculatePayroll({
      baseSalary:    workerA.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      totalLateMinutes: 0,
    });
    expect(latePenalty).toBe(0);
  });

  it('penalty is 0 when totalLateMinutes is omitted (defaults to 0)', () => {
    const { latePenalty } = calculatePayroll({
      baseSalary:    workerA.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
    });
    expect(latePenalty).toBe(0);
  });

  it('penalty is a whole integer — no floating-point drift (Math.round applied)', () => {
    // Use a salary that produces a non-terminating per-minute wage
    const oddSalary = 777_777;
    const { latePenalty } = calculatePayroll({
      baseSalary:    oddSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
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
      includeHazardPay: false,
      totalLateMinutes: LATE_MINUTES,
    });

    const resultB = calculatePayroll({
      baseSalary:    workerB.baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      totalLateMinutes: LATE_MINUTES,
    });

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
      includeHazardPay: false, totalLateMinutes: 10,
    }).latePenalty;
    const minutes30 = calculatePayroll({
      baseSalary: salary, overtimeHours: 0, nightShiftDays: 0,
      includeHazardPay: false, totalLateMinutes: 30,
    }).latePenalty;
    const minutes60 = calculatePayroll({
      baseSalary: salary, overtimeHours: 0, nightShiftDays: 0,
      includeHazardPay: false, totalLateMinutes: 60,
    }).latePenalty;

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
      includeHazardPay: false,
      otherAllowances: 50_000,
      otherDeductions: 10_000,
      totalLateMinutes: 0,
    });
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
      includeHazardPay: false,
      otherAllowances: 0,
      otherDeductions: 0,
    });
    expect(withIncreaseAlreadyInBase.netPay).toBe(500_000);
  });
});
