/**
 * Canonical answer to "did this person turn up today?".
 *
 * Every status except an outright absence, an untouched day off, and a shift
 * that has not started yet. Presence tallies were previously written as ad-hoc
 * status lists in each view, which is how OVERTIME — a real person on site,
 * working a rest day — ended up counted in none of them.
 */
const PRESENT_STATUSES = new Set([
  'PRESENT',      // legacy label still emitted by the dashboard roster
  'ON_TIME',
  'EARLY',
  'LATE',
  'COMPLETED',
  'EARLY_LEAVE',
  'LATE_AND_EARLY_LEAVE',
  'OVERTIME',     // voluntary work on a rest day
]);

const LATE_STATUSES = new Set(['LATE', 'LATE_AND_EARLY_LEAVE']);

/** Arrived after the rostered start — including a late arrival who also left early. */
export function isLateStatus(status?: string | null): boolean {
  return !!status && LATE_STATUSES.has(status);
}

/** Minutes billed on the HR deductions column: arrival lateness plus early leave. */
export function penaltyMinutes(lateMinutes?: number | null, earlyLeaveMinutes?: number | null, isEarlyLeaveApproved?: boolean): number {
  return Math.max(0, Number(lateMinutes) || 0) + (isEarlyLeaveApproved ? 0 : Math.max(0, Number(earlyLeaveMinutes) || 0));
}

/** True when the status means the employee was physically at work. */
export function isPresentStatus(status?: string | null): boolean {
  return !!status && PRESENT_STATUSES.has(status);
}

/**
 * Present, but not late.
 *
 * For views that show "present" and "late" as separate buckets and would
 * double-count someone who appears in both.
 */
export function isPresentOnTimeStatus(status?: string | null): boolean {
  return isPresentStatus(status) && !isLateStatus(status);
}
