/**
 * Unit Tests — serverClock.ts
 *
 * The server clock is the sole authority for punch times. These tests pin the
 * guarantee that nothing a device sends can influence when a punch is recorded.
 */
import type { Request, Response, NextFunction } from 'express';
import {
  serverNow,
  stripClientTimestamps,
  resolvePunchTime,
  CLIENT_TIME_FIELDS,
  OFFLINE_MAX_AGE_MS,
} from '../lib/serverClock.js';

function run(body: unknown): any {
  const req = { body } as Request;
  let nextCalls = 0;
  const next = (() => { nextCalls++; }) as NextFunction;
  stripClientTimestamps(req, {} as Response, next);
  expect(nextCalls).toBe(1);
  return req.body;
}

describe('stripClientTimestamps', () => {
  it('removes every client-supplied time field from a punch', () => {
    const body = run({
      employeeId: 'emp-1',
      latitude: 33.3,
      longitude: 44.4,
      offlineTimestamp: '2026-09-03T05:00:00.000Z',
      timestamp: '2026-09-03T05:00:00.000Z',
      clientTime: '07:59',
      localTime: '07:59',
      now: 123,
      date: '2026-09-03',
      checkIn: '2026-09-03T07:59:00.000Z',
      checkOut: '2026-09-03T16:00:00.000Z',
      lateMinutes: 0,
    });

    for (const field of CLIENT_TIME_FIELDS) {
      expect(body).not.toHaveProperty(field);
    }
  });

  it('a live punch claiming 07:59 for a 10:34 arrival keeps nothing it sent', () => {
    const body = run({ offlineTimestamp: '2026-09-03T04:59:00.000Z', lateMinutes: 0 });
    expect(Object.keys(body)).toEqual([]);
  });

  it('keeps offlineTimestamp only when offlineSync is set', () => {
    const flush = run({ offlineSync: true, offlineTimestamp: '2026-09-03T05:00:00.000Z' });
    expect(flush).toEqual({ offlineSync: true, offlineTimestamp: '2026-09-03T05:00:00.000Z' });

    const spoofed = run({ offlineSync: false, offlineTimestamp: '2026-09-03T05:00:00.000Z' });
    expect(spoofed).toEqual({ offlineSync: false });

    const truthy = run({ offlineSync: 'true', offlineTimestamp: '2026-09-03T05:00:00.000Z' });
    expect(truthy).toEqual({ offlineSync: 'true' });
  });

  it('preserves the legitimate punch fields', () => {
    const body = run({
      employeeId: 'emp-1',
      shiftType: 'DAY',
      notes: 'gate B',
      latitude: 33.3,
      longitude: 44.4,
      timestamp: '2026-09-03T05:00:00.000Z',
    });
    expect(body).toEqual({
      employeeId: 'emp-1',
      shiftType: 'DAY',
      notes: 'gate B',
      latitude: 33.3,
      longitude: 44.4,
    });
  });

  it('tolerates a missing or non-object body', () => {
    expect(() => run(undefined)).not.toThrow();
    expect(() => run(null)).not.toThrow();
    expect(() => run('raw')).not.toThrow();
  });
});

describe('serverNow', () => {
  it('reports the current server instant, ignoring all inputs', () => {
    const before = Date.now();
    const now = serverNow().getTime();
    const after = Date.now();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(after);
  });
});

describe('resolvePunchTime', () => {
  const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();

  it('uses the server clock for a live punch and does not flag it', () => {
    const before = Date.now();
    const result = resolvePunchTime({ employeeId: 'emp-1' });
    if (result.kind === 'invalid') throw new Error(result.error);
    expect(result.isOfflineRecord).toBe(false);
    expect(result.at.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('ignores a tap time when offlineSync is absent', () => {
    const before = Date.now();
    const result = resolvePunchTime({ offlineTimestamp: iso(3 * 60 * 60 * 1000) });
    if (result.kind === 'invalid') throw new Error(result.error);
    expect(result.isOfflineRecord).toBe(false);
    expect(result.at.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('accepts a recent tap time on a flush and flags the record', () => {
    const tapped = iso(40 * 60 * 1000);
    const result = resolvePunchTime({ offlineSync: true, offlineTimestamp: tapped });
    if (result.kind === 'invalid') throw new Error(result.error);
    expect(result.at.toISOString()).toBe(tapped);
    expect(result.isOfflineRecord).toBe(true);
  });

  it('rejects a tap time in the future', () => {
    const result = resolvePunchTime({
      offlineSync: true,
      offlineTimestamp: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
    expect(result).toEqual({ kind: 'invalid', error: 'offlineTimestamp cannot be in the future' });
  });

  it('rejects a tap time older than 24 hours', () => {
    const result = resolvePunchTime({
      offlineSync: true,
      offlineTimestamp: iso(OFFLINE_MAX_AGE_MS + 60 * 1000),
    });
    expect(result).toEqual({ kind: 'invalid', error: 'offlineTimestamp is older than 24 hours' });
  });

  it('accepts a tap time just inside the 24-hour bound', () => {
    const result = resolvePunchTime({
      offlineSync: true,
      offlineTimestamp: iso(OFFLINE_MAX_AGE_MS - 60 * 1000),
    });
    expect(result.kind).toBe('ok');
  });

  it('rejects an unparseable tap time', () => {
    const result = resolvePunchTime({ offlineSync: true, offlineTimestamp: 'yesterday morning' });
    expect(result).toEqual({ kind: 'invalid', error: 'offlineTimestamp is not a valid date' });
  });

  it('falls back to server time when a flush omits the tap time, still flagged', () => {
    const result = resolvePunchTime({ offlineSync: true });
    if (result.kind === 'invalid') throw new Error(result.error);
    expect(result.isOfflineRecord).toBe(true);
  });

  it('tolerates a device clock a few seconds fast', () => {
    const result = resolvePunchTime({
      offlineSync: true,
      offlineTimestamp: new Date(Date.now() + 5_000).toISOString(),
    });
    expect(result.kind).toBe('ok');
  });
});
