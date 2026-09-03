/**
 * Punch-time authority for self-service attendance routes.
 *
 * The server clock is the default and the only thing a live punch may use, so
 * winding a phone back to 07:59 cannot erase real lateness. The one exception is
 * a queue flush: a worker in a network dead zone must not be billed for the
 * minutes their connection took to return, so `offlineSync` punches may carry
 * the device's tap time. That concession is bounded, and every record it
 * produces is flagged for HR review.
 */
import type { Request, Response, NextFunction } from 'express';

/** The authoritative timestamp for a punch. */
export function serverNow(): Date {
  return new Date();
}

/** Oldest tap time a queue flush may claim. Anything staler is rejected. */
export const OFFLINE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Slack for a device clock that runs slightly fast.
 *
 * Without it a phone a few seconds ahead would have its punch rejected and, on
 * a 4xx, dropped from the queue entirely. A minute of drift is worth far less
 * than a lost punch.
 */
export const OFFLINE_FUTURE_SKEW_MS = 60 * 1000;

/**
 * Time-bearing fields a device might try to smuggle into a punch.
 *
 * The manual HR endpoints legitimately accept all of these as supervisor
 * corrections, so this scrubbing applies only to the punch routes.
 */
export const CLIENT_TIME_FIELDS = [
  'offlineTimestamp',
  'timestamp',
  'clientTime',
  'localTime',
  'now',
  'date',
  'checkIn',
  'checkOut',
  'lateMinutes',
] as const;

/**
 * Drop caller-supplied time before a punch handler can read it.
 *
 * `offlineTimestamp` is the sole survivor, and only when `offlineSync` is also
 * set — a live punch that sends a tap time still has it discarded.
 */
export function stripClientTimestamps(req: Request, _res: Response, next: NextFunction): void {
  const body = req.body;
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const record = body as Record<string, unknown>;
    const isOfflineFlush = record.offlineSync === true;
    for (const field of CLIENT_TIME_FIELDS) {
      if (field === 'offlineTimestamp' && isOfflineFlush) continue;
      delete record[field];
    }
  }
  next();
}

export type PunchTime =
  | { kind: 'ok'; at: Date; isOfflineRecord: boolean }
  | { kind: 'invalid'; error: string };

/**
 * Decide when a punch happened.
 *
 * Live punches get `serverNow()`. A flush may supply its tap time, which is
 * accepted only if it parses, is not in the future, and is under a day old —
 * bounds that stop a tampered clock from backdating a punch to any shift start
 * it likes. A flush that omits the tap time falls back to server time rather
 * than 4xx, because syncService drops 4xx entries and the punch would be lost.
 */
export function resolvePunchTime(body: unknown): PunchTime {
  const now = serverNow();
  const record = (body ?? {}) as Record<string, unknown>;

  if (record.offlineSync !== true) {
    return { kind: 'ok', at: now, isOfflineRecord: false };
  }

  const raw = record.offlineTimestamp;
  if (raw == null || raw === '') {
    return { kind: 'ok', at: now, isOfflineRecord: true };
  }
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    return { kind: 'invalid', error: 'offlineTimestamp must be an ISO date string' };
  }

  const tapped = new Date(raw);
  if (Number.isNaN(tapped.getTime())) {
    return { kind: 'invalid', error: 'offlineTimestamp is not a valid date' };
  }
  if (tapped.getTime() > now.getTime() + OFFLINE_FUTURE_SKEW_MS) {
    return { kind: 'invalid', error: 'offlineTimestamp cannot be in the future' };
  }
  if (now.getTime() - tapped.getTime() > OFFLINE_MAX_AGE_MS) {
    return { kind: 'invalid', error: 'offlineTimestamp is older than 24 hours' };
  }

  return { kind: 'ok', at: tapped, isOfflineRecord: true };
}
