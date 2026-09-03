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
  'OVERTIME',     // voluntary work on a rest day
]);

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
  return isPresentStatus(status) && status !== 'LATE';
}
