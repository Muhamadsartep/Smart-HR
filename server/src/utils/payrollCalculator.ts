/**
 * GMC-HR Payroll Calculator Service & Utilities
 *
 * Enforces strict separation between manual allowances/bonuses and calculated overtime:
 * 1. otherAllowances / bonusTotal strictly takes the explicit manual value entered
 *    or stored for the employee, without automatically injecting fractional calculated
 *    overtime or unauthorized prorated additions.
 * 2. overtimePay is strictly tracked in its own dedicated column/field and NEVER mixed
 *    into otherAllowances or the main allowances/bonuses column.
 */

import { calculatePayroll as coreCalculatePayroll } from '../businessLogic.js';

export type PayrollCalculationParams = Parameters<typeof coreCalculatePayroll>[0];
export type PayrollCalculationResult = ReturnType<typeof coreCalculatePayroll>;

/**
 * Resolves the clean allowance/bonus value for an employee.
 * Strictly takes the explicit manual value entered or stored for the employee,
 * without automatically injecting fractional calculated overtime or unauthorized prorated additions.
 *
 * @param explicitInput Explicit value passed from manual request body (e.g. req.body.otherAllowances)
 * @param storedBonusTotal Sum of Bonus records stored in the database for the period
 * @param existingRecordAllowance Previously saved otherAllowances value from existing payroll record
 */
export function resolveCleanAllowance(
  explicitInput?: unknown,
  storedBonusTotal?: unknown,
  existingRecordAllowance?: unknown
): number {
  if (explicitInput !== undefined && explicitInput !== null) {
    const parsed = Number(explicitInput);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  if (storedBonusTotal !== undefined && storedBonusTotal !== null) {
    const parsed = Number(storedBonusTotal);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  if (existingRecordAllowance !== undefined && existingRecordAllowance !== null) {
    const parsed = Number(existingRecordAllowance);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 0;
}

/**
 * Calculate monthly payroll for an employee with strict separation of overtimePay and otherAllowances.
 */
export function calculatePayroll(params: PayrollCalculationParams): PayrollCalculationResult {
  const result = coreCalculatePayroll(params);

  // Assert and guarantee invariant: otherAllowances must strictly match the explicit manual value,
  // without automatically injecting fractional calculated overtime or unauthorized prorated additions.
  const cleanBonuses = params.otherAllowances !== undefined && params.otherAllowances !== null
    ? Number(params.otherAllowances) || 0
    : 0;

  return {
    ...result,
    otherAllowances: cleanBonuses,
  };
}
