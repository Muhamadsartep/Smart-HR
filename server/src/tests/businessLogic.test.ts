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

import { calculatePayroll, countExpectedWorkingDays, countExpectedWorkingDaysBetween, calculateAttendance, GRACE_PERIOD_MINUTES, isBaghdadFriday, penalizableLateMinutes, parseTimeOfDay, resolveTemplateWindow, baghdadWallMinutes, baghdadDayStart, rosterDayFilter, addBaghdadDays, ATTENDANCE_TIMEZONE, DEFAULT_SHIFT_START_MINUTES, summarizeAttendanceForPayroll, resolvePayrollCycleBounds, clampDayOfMonth, computeDeductibleBreakMinutes, attendanceRulesFromSetting } from '../businessLogic.js';

const TEST_MONTH = 9;
const TEST_YEAR = 2026;

/** Isolated penalty calculation — mirrors the formula in businessLogic exactly (divided by expected days). */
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

  it('check-in at shift start + 15 min is ON_TIME and bills nothing', () => {
    const checkIn = new Date(`${day}T08:15:00.000+03:00`);
    const calc = calculateAttendance(checkIn, null, 'DAY', 8, 0);
    expect(calc.status).toBe('ON_TIME');
    expect(calc.lateMinutes).toBe(0);
    expect(calc.penalizableLateMinutes).toBe(0);
    expect(GRACE_PERIOD_MINUTES).toBe(15);
  });

  it('check-in at shift start + 16 min is LATE and bills the full 16 minutes', () => {
    const checkIn = new Date(`${day}T08:16:00.000+03:00`);
    const calc = calculateAttendance(checkIn, null, 'DAY', 8, 0);
    expect(calc.status).toBe('LATE');
    expect(calc.lateMinutes).toBe(16);
    expect(calc.penalizableLateMinutes).toBe(16);
  });

  it('clock-out 10 min early still COMPLETED and keeps scheduled hours', () => {
    const calc = calculateAttendance(start, new Date(`${day}T15:50:00.000+03:00`), 'DAY', 8, 0, 0, 16, 0);
    expect(calc.status).toBe('COMPLETED');
    expect(calc.earlyLeaveMinutes).toBe(0);
    expect(calc.hoursWorked).toBe(8);
  });

  it('clock-out 30 min early is EARLY_LEAVE and bills the full 30 minutes', () => {
    const calc = calculateAttendance(start, new Date(`${day}T15:30:00.000+03:00`), 'DAY', 8, 0, 0, 16, 0);
    expect(calc.status).toBe('EARLY_LEAVE');
    expect(calc.earlyLeaveMinutes).toBe(30);
    expect(calc.hoursWorked).toBe(7.5);
  });

  it('a late arrival plus an early leave bills the exact missing minutes on each side', () => {
    const lateIn = new Date(`${day}T08:20:00.000+03:00`);
    const earlyOut = new Date(`${day}T15:30:00.000+03:00`);
    const calc = calculateAttendance(lateIn, earlyOut, 'DAY', 8, 0, 0, 16, 0);
    expect(calc.lateMinutes).toBe(20);
    expect(calc.earlyLeaveMinutes).toBe(30);
    expect(calc.lateMinutes + calc.earlyLeaveMinutes).toBe(50);
    expect(calc.status).toBe('LATE_AND_EARLY_LEAVE');
  });

  it('clock-out on time after a late arrival keeps LATE rather than overwriting to COMPLETED', () => {
    const lateIn = new Date(`${day}T08:20:00.000+03:00`);
    const calc = calculateAttendance(lateIn, end, 'DAY', 8, 0, 0, 16, 0);
    expect(calc.lateMinutes).toBe(20);
    expect(calc.earlyLeaveMinutes).toBe(0);
    expect(calc.status).toBe('LATE');
  });

  it('overnight night shift uses template endTime the next morning', () => {
    const nightIn = new Date(`${day}T20:00:00.000+03:00`);
    const nightOut = new Date(`2026-09-03T08:00:00.000+03:00`);
    const calc = calculateAttendance(nightIn, nightOut, 'NIGHT', 20, 0, 60, 8, 0);
    expect(calc.status).toBe('COMPLETED');
    expect(calc.hoursWorked).toBe(11); // 12h window minus 60 min break
  });
});

describe('parseTimeOfDay — never silently falls back to midnight', () => {
  it('parses 24-hour and 12-hour clock strings', () => {
    expect(parseTimeOfDay('08:00')).toBe(480);
    expect(parseTimeOfDay('8:05')).toBe(485);
    expect(parseTimeOfDay('20:30')).toBe(1230);
    expect(parseTimeOfDay('08:00:00')).toBe(480);
    expect(parseTimeOfDay(' 8:00 AM ')).toBe(480);
    expect(parseTimeOfDay('8:00 PM')).toBe(1200);
    expect(parseTimeOfDay('12:00 AM')).toBe(0);
    expect(parseTimeOfDay('12:00 PM')).toBe(720);
    expect(parseTimeOfDay('00:00')).toBe(0);
    expect(parseTimeOfDay('24:00')).toBe(0);
  });

  it('returns null instead of 0 for missing or malformed values', () => {
    for (const bad of [null, undefined, '', '   ', 'morning', '08', '8:0:', '25:00', '08:75', '2026-09-03T08:00:00Z']) {
      expect(parseTimeOfDay(bad as any)).toBeNull();
    }
  });
});

describe('resolveTemplateWindow — rest days are distinct from missing data', () => {
  it('resolves a real template', () => {
    expect(resolveTemplateWindow({ startTime: '08:00', endTime: '16:00' }, '1'))
      .toEqual({ kind: 'window', startMins: 480, endMins: 960 });
  });

  it('reports the OFF roster type as a rest day', () => {
    expect(resolveTemplateWindow({ startTime: '00:00', endTime: '00:00' }, 'OFF'))
      .toEqual({ kind: 'rest' });
  });

  it('reports a zero-length 00:00–00:00 placeholder as a rest day', () => {
    expect(resolveTemplateWindow({ startTime: '00:00', endTime: '00:00' }, 'CUSTOM'))
      .toEqual({ kind: 'rest' });
  });

  it('reports any start == end template as a rest day, not just midnight', () => {
    expect(resolveTemplateWindow({ startTime: '08:00', endTime: '08:00' }, 'CUSTOM'))
      .toEqual({ kind: 'rest' });
  });

  it('separates unreadable roster data from a deliberate day off', () => {
    expect(resolveTemplateWindow({ startTime: 'n/a', endTime: '16:00' }, '1')).toEqual({ kind: 'none' });
    expect(resolveTemplateWindow(null, undefined)).toEqual({ kind: 'none' });
  });

  it('a rest day never falls back to the 08:00 default', () => {
    const window = resolveTemplateWindow({ startTime: '00:00', endTime: '00:00' }, 'OFF');
    expect(window.kind).toBe('rest');
    // The caller must not reach for DEFAULT_SHIFT_START_MINUTES here; a rest-day
    // punch is overtime, so there is nothing to be late against.
    expect(DEFAULT_SHIFT_START_MINUTES).toBe(480);
  });

  it('missing roster data still yields a default to score against', () => {
    const window = resolveTemplateWindow(null, undefined);
    const startMins = window.kind === 'window' ? window.startMins : DEFAULT_SHIFT_START_MINUTES;
    const checkIn = new Date('2026-09-03T10:34:09.000+03:00');
    expect(baghdadWallMinutes(checkIn) - startMins).toBe(154);
  });
});

describe('baghdadWallMinutes', () => {
  it('reads Baghdad local time, not the host timezone', () => {
    expect(baghdadWallMinutes(new Date('2026-09-03T10:34:09.000+03:00'))).toBe(634);
    expect(baghdadWallMinutes(new Date('2026-09-03T07:34:09.000Z'))).toBe(634);
  });

  it('reports midnight as 0, never 1440', () => {
    expect(baghdadWallMinutes(new Date('2026-09-03T00:00:00.000+03:00'))).toBe(0);
    expect(baghdadWallMinutes(new Date('2026-09-03T00:20:00.000+03:00'))).toBe(20);
  });

  it('is pinned to the business timezone regardless of the host TZ', () => {
    const original = process.env.TZ;
    try {
      process.env.TZ = 'UTC';
      expect(ATTENDANCE_TIMEZONE).toBe('Asia/Baghdad');
      expect(baghdadWallMinutes(new Date('2026-09-03T07:34:09.000Z'))).toBe(634);
    } finally {
      process.env.TZ = original;
    }
  });
});

describe('baghdadDayStart — punch and roster land on the same day marker', () => {
  it('maps an instant to UTC midnight of its Baghdad calendar day', () => {
    expect(baghdadDayStart(new Date('2026-09-03T10:34:09.000+03:00')).toISOString())
      .toBe('2026-09-03T00:00:00.000Z');
  });

  it('a 00:30 Baghdad punch belongs to that Baghdad day, not the previous UTC one', () => {
    // 00:30 on the 3rd in Baghdad is still 21:30 on the 2nd in UTC.
    expect(baghdadDayStart(new Date('2026-09-02T21:30:00.000Z')).toISOString())
      .toBe('2026-09-03T00:00:00.000Z');
  });

  it('a 23:30 Baghdad punch stays on the current day', () => {
    expect(baghdadDayStart(new Date('2026-09-03T20:30:00.000Z')).toISOString())
      .toBe('2026-09-03T00:00:00.000Z');
  });

  it('normalizes Baghdad local midnight to the same stored day as a date-only string', () => {
    expect(baghdadDayStart(new Date('2026-09-05T00:00:00.000+03:00')).toISOString())
      .toBe('2026-09-05T00:00:00.000Z');
    expect(baghdadDayStart(new Date('2026-09-05')).toISOString())
      .toBe('2026-09-05T00:00:00.000Z');
  });

  it('rosterDayFilter covers the whole stored calendar day and no other', () => {
    const filter = rosterDayFilter(new Date('2026-09-05T10:00:00.000+03:00'));
    expect(filter.gte.toISOString()).toBe('2026-09-05T00:00:00.000Z');
    expect(filter.lt.toISOString()).toBe('2026-09-06T00:00:00.000Z');
    expect(addBaghdadDays(filter.gte, 1).toISOString()).toBe(filter.lt.toISOString());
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

  it('grace is a threshold: inside it bills 0, past it bills the full miss', () => {
    expect(penalizableLateMinutes(15)).toBe(0);
    expect(penalizableLateMinutes(16)).toBe(16);
    expect(penalizableLateMinutes(0)).toBe(0);
  });
});

describe('summarizeAttendanceForPayroll — rest-day work is paid entirely as overtime', () => {
  // Thursday: a normal expected working day, so the Friday exclusion never fires
  // and the rest-day rule is what is actually under test.
  const THURSDAY = new Date('2026-09-03T00:00:00.000Z');
  const templatesByName = {
    OFF: { startTime: '00:00', endTime: '00:00' },
    DAY: { startTime: '08:00', endTime: '16:00' },
  };
  const base = {
    templatesByName,
    overtimeThreshold: 8,
    overtimeRulesEnabled: true,
  };

  const restDayRow = (over: Partial<Parameters<typeof summarizeAttendanceForPayroll>[0]['attendances'][number]> = {}) => ({
    date: THURSDAY,
    hoursWorked: 6,
    shiftType: 'DAY',
    lateMinutes: 0,
    checkIn: new Date('2026-09-03T07:34:00.000Z'),
    checkOut: new Date('2026-09-03T13:34:00.000Z'),
    breakMinutes: 0,
    status: 'OVERTIME',
    ...over,
  });

  it('credits the whole shift, not just the hours past the 8-hour threshold', () => {
    const summary = summarizeAttendanceForPayroll({
      ...base,
      attendances: [restDayRow()],
      shifts: [{ date: THURSDAY, type: 'OFF' }],
    });
    expect(summary.overtimeHours).toBe(6);
  });

  it('credits a long rest-day shift in full rather than only the excess', () => {
    const summary = summarizeAttendanceForPayroll({
      ...base,
      attendances: [restDayRow({ hoursWorked: 11 })],
      shifts: [{ date: THURSDAY, type: 'OFF' }],
    });
    // The old rule paid 11 - 8 = 3.
    expect(summary.overtimeHours).toBe(11);
  });

  it('reports the day as outside the expected-work baseline, not as presence', () => {
    const summary = summarizeAttendanceForPayroll({
      ...base,
      attendances: [restDayRow()],
      shifts: [{ date: THURSDAY, type: 'OFF' }],
    });
    // Dropped from both sides of the absence subtraction: out of the presence
    // tally here, and out of expected working days via restDayKeys.
    expect(summary.uniqueAttendanceDays).toBe(0);
    expect(summary.restDayKeys).toEqual(['2026-09-03']);
  });

  it('bills no lateness on a rest day even if the row still carries late minutes', () => {
    const summary = summarizeAttendanceForPayroll({
      ...base,
      attendances: [restDayRow({ lateMinutes: 154, status: 'LATE' })],
      shifts: [{ date: THURSDAY, type: 'OFF' }],
    });
    expect(summary.totalPenalizableLateMinutes).toBe(0);
    expect(summary.overtimeHours).toBe(6);
  });

  it('sums stored lateMinutes and earlyLeaveMinutes for a working day', () => {
    const summary = summarizeAttendanceForPayroll({
      ...base,
      attendances: [restDayRow({
        hoursWorked: 7,
        lateMinutes: 20,
        earlyLeaveMinutes: 30,
        status: 'LATE_AND_EARLY_LEAVE',
      })],
      shifts: [{ date: THURSDAY, type: 'DAY' }],
    });
    expect(summary.totalPenalizableLateMinutes).toBe(20);
    expect(summary.totalEarlyLeaveMinutes).toBe(30);
  });

  it('bills the combined shortfall at the employee hourly wage', () => {
    const baseSalary = 520_000;
    const days = countExpectedWorkingDays(TEST_YEAR, TEST_MONTH);
    const hourlyWage = baseSalary / (days * 8);
    const result = calculatePayroll({
      baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      ...period,
      totalLateMinutes: 20,
      totalEarlyLeaveMinutes: 30,
    });
    expect(result.totalLateMinutes).toBe(50);
    expect(result.latePenalty).toBe(Math.round((50 / 60) * hourlyWage));
  });

  it('recognises a rest day from the OVERTIME status even with no roster row', () => {
    const summary = summarizeAttendanceForPayroll({
      ...base,
      attendances: [restDayRow()],
      shifts: [],
    });
    expect(summary.overtimeHours).toBe(6);
  });

  it('leaves a scheduled day on the ordinary threshold rule', () => {
    const summary = summarizeAttendanceForPayroll({
      ...base,
      attendances: [restDayRow({ hoursWorked: 11, status: 'COMPLETED' })],
      shifts: [{ date: THURSDAY, type: 'DAY' }],
    });
    expect(summary.overtimeHours).toBe(3);
    expect(summary.uniqueAttendanceDays).toBe(1);
    expect(summary.restDayKeys).toEqual([]);
  });

  it('reports a rostered day off the employee never worked', () => {
    const summary = summarizeAttendanceForPayroll({
      ...base,
      attendances: [],
      shifts: [{ date: THURSDAY, type: 'OFF' }],
    });
    // No attendance row exists, so the roster is the only evidence this day was
    // not expected. Missing it is what produced the phantom absence.
    expect(summary.restDayKeys).toEqual(['2026-09-03']);
  });

  it('honours the overtime toggle on rest days too', () => {
    const summary = summarizeAttendanceForPayroll({
      ...base,
      overtimeRulesEnabled: false,
      attendances: [restDayRow()],
      shifts: [{ date: THURSDAY, type: 'OFF' }],
    });
    expect(summary.overtimeHours).toBe(0);
  });
});

describe('absence over a full payroll period is roster-aware', () => {
  // September 2026: 30 days, Fridays on the 4th, 11th, 18th and 25th.
  const FRIDAYS = [4, 11, 18, 25];
  const ROSTERED_OFF = [3, 10, 17, 24];
  const SCHEDULED = Array.from({ length: 30 }, (_, i) => i + 1)
    .filter(d => !FRIDAYS.includes(d) && !ROSTERED_OFF.includes(d));

  const iso = (d: number) => `2026-09-${String(d).padStart(2, '0')}`;
  const dayDate = (d: number) => new Date(`${iso(d)}T00:00:00.000Z`);

  const templatesByName = {
    OFF: { startTime: '00:00', endTime: '00:00' },
    DAY: { startTime: '08:00', endTime: '16:00' },
  };

  /** A roster row for every non-Friday: OFF on the rest days, DAY otherwise. */
  const roster = Array.from({ length: 30 }, (_, i) => i + 1)
    .filter(d => !FRIDAYS.includes(d))
    .map(d => ({ date: dayDate(d), type: ROSTERED_OFF.includes(d) ? 'OFF' : 'DAY' }));

  const workedOn = (days: number[]) => days.map(d => ({
    date: dayDate(d),
    hoursWorked: 8,
    shiftType: 'DAY',
    lateMinutes: 0,
    checkIn: new Date(`${iso(d)}T05:00:00.000Z`),
    checkOut: new Date(`${iso(d)}T13:00:00.000Z`),
    breakMinutes: 0,
    status: 'COMPLETED',
  }));

  const runPeriod = (attendedDays: number[], approvedFullDayLeaves = 0) => {
    const summary = summarizeAttendanceForPayroll({
      attendances: workedOn(attendedDays),
      shifts: roster,
      templatesByName,
      overtimeThreshold: 8,
      overtimeRulesEnabled: true,
    });
    const payroll = calculatePayroll({
      baseSalary: 1_000_000,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      periodMonth: 9,
      periodYear: 2026,
      uniqueAttendanceDays: summary.uniqueAttendanceDays,
      approvedFullDayLeaves,
      restDayKeys: summary.restDayKeys,
      fridayOverrideDateKeys: summary.fridayOverrideKeys,
      excludeFridays: true,
      asOfDate: new Date('2026-10-01T00:00:00.000Z'),
    });
    return { summary, payroll };
  };

  it('drops the 4 rostered days off from the 26 non-Friday expected days', () => {
    expect(SCHEDULED).toHaveLength(22);
    expect(countExpectedWorkingDays(2026, 9)).toBe(26);
    expect(countExpectedWorkingDays(2026, 9, undefined, true, new Set(ROSTERED_OFF.map(iso)))).toBe(22);
  });

  it('an employee who works every scheduled day owes nothing for staying home on OFF days', () => {
    const { summary, payroll } = runPeriod(SCHEDULED);
    expect(summary.uniqueAttendanceDays).toBe(22);
    expect(summary.restDayKeys.sort()).toEqual(ROSTERED_OFF.map(iso));
    expect(payroll.absentDays).toBe(0);
    expect(payroll.absencePenalty).toBe(0);
  });

  it('the roster-blind baseline would have charged those 4 days as absences', () => {
    const { summary } = runPeriod(SCHEDULED);
    const blind = calculatePayroll({
      baseSalary: 1_000_000,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      periodMonth: 9,
      periodYear: 2026,
      uniqueAttendanceDays: summary.uniqueAttendanceDays,
      excludeFridays: true,
      asOfDate: new Date('2026-10-01T00:00:00.000Z'),
    });
    expect(blind.absentDays).toBe(4);
    expect(blind.absencePenalty).toBeGreaterThan(0);
  });

  it('absentDays still increments for an unexcused miss on a scheduled day', () => {
    const { payroll } = runPeriod(SCHEDULED.filter(d => d !== 7));
    expect(payroll.absentDays).toBe(1);
    expect(payroll.absencePenalty).toBeGreaterThan(0);
  });

  it('counts every unexcused scheduled miss, and only those', () => {
    const missed = [7, 8, 14];
    const { payroll } = runPeriod(SCHEDULED.filter(d => !missed.includes(d)));
    expect(payroll.absentDays).toBe(missed.length);
  });

  it('approved leave covers a scheduled miss without over-crediting', () => {
    const { payroll } = runPeriod(SCHEDULED.filter(d => d !== 7), 1);
    expect(payroll.absentDays).toBe(0);
  });

  it('working a rostered day off adds overtime without touching the absence count', () => {
    const summary = summarizeAttendanceForPayroll({
      attendances: [
        ...workedOn(SCHEDULED),
        {
          date: dayDate(10),
          hoursWorked: 6,
          shiftType: 'DAY',
          lateMinutes: 0,
          checkIn: new Date('2026-09-10T07:34:00.000Z'),
          checkOut: new Date('2026-09-10T13:34:00.000Z'),
          breakMinutes: 0,
          status: 'OVERTIME',
        },
      ],
      shifts: roster,
      templatesByName,
      overtimeThreshold: 8,
      overtimeRulesEnabled: true,
    });
    const payroll = calculatePayroll({
      baseSalary: 1_000_000,
      overtimeHours: summary.overtimeHours,
      nightShiftDays: 0,
      includeHazardPay: false,
      periodMonth: 9,
      periodYear: 2026,
      uniqueAttendanceDays: summary.uniqueAttendanceDays,
      restDayKeys: summary.restDayKeys,
      fridayOverrideDateKeys: summary.fridayOverrideKeys,
      excludeFridays: true,
    });
    expect(summary.overtimeHours).toBe(6);
    expect(payroll.absentDays).toBe(0);
    expect(payroll.overtimePay).toBeGreaterThan(0);
  });

  it('a Friday override stays an expected working day alongside rostered days off', () => {
    const withFridayShift = [...roster, { date: dayDate(11), type: 'DAY' }];
    const summary = summarizeAttendanceForPayroll({
      attendances: workedOn([...SCHEDULED, 11]),
      shifts: withFridayShift,
      templatesByName,
      overtimeThreshold: 8,
      overtimeRulesEnabled: true,
    });
    expect(summary.fridayOverrideKeys).toEqual(['2026-09-11']);
    // 22 scheduled + the overridden Friday, and the 4 days off still excluded.
    expect(countExpectedWorkingDays(2026, 9, new Set(summary.fridayOverrideKeys), true, new Set(summary.restDayKeys)))
      .toBe(23);
    const payroll = calculatePayroll({
      baseSalary: 1_000_000,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      periodMonth: 9,
      periodYear: 2026,
      uniqueAttendanceDays: summary.uniqueAttendanceDays,
      restDayKeys: summary.restDayKeys,
      fridayOverrideDateKeys: summary.fridayOverrideKeys,
      excludeFridays: true,
    });
    expect(summary.uniqueAttendanceDays).toBe(23);
    expect(payroll.absentDays).toBe(0);
  });
});

describe('configurable payroll cycle and Friday exclusion', () => {
  it('defaults 26→25 to the previous month through the selected month', () => {
    const cycle = resolvePayrollCycleBounds(2026, 9, 26, 25);
    expect(cycle.startKey).toBe('2026-08-26');
    expect(cycle.endKey).toBe('2026-09-25');
  });

  it('wraps January start day into December of the previous year', () => {
    const cycle = resolvePayrollCycleBounds(2026, 1, 26, 25);
    expect(cycle.startKey).toBe('2025-12-26');
    expect(cycle.endKey).toBe('2026-01-25');
  });

  it('keeps start≤end inside the selected month', () => {
    const cycle = resolvePayrollCycleBounds(2026, 9, 1, 30);
    expect(cycle.startKey).toBe('2026-09-01');
    expect(cycle.endKey).toBe('2026-09-30');
  });

  it('clamps impossible days onto the last real calendar day', () => {
    expect(clampDayOfMonth(2026, 2, 31)).toBe(28);
    const cycle = resolvePayrollCycleBounds(2026, 2, 26, 31);
    expect(cycle.endKey).toBe('2026-02-28');
  });

  it('26→25 September 2026 has 26 expected days when Fridays are rest', () => {
    const cycle = resolvePayrollCycleBounds(2026, 9, 26, 25);
    expect(countExpectedWorkingDaysBetween(cycle.start, cycle.end, undefined, true)).toBe(26);
    expect(countExpectedWorkingDaysBetween(cycle.start, cycle.end, undefined, false)).toBe(31);
  });

  it('does not bill Fridays as absences when includeFridays is false', () => {
    const payroll = calculatePayroll({
      baseSalary: 1_000_000,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      periodMonth: 9,
      periodYear: 2026,
      uniqueAttendanceDays: 0,
      excludeFridays: true,
      cycleStartDay: 26,
      cycleEndDay: 25,
      asOfDate: new Date('2026-10-01T00:00:00.000Z'),
    });
    expect(payroll.absentDays).toBe(26);
  });

  it('counts Fridays as expected work when includeFridays is true', () => {
    const payroll = calculatePayroll({
      baseSalary: 1_000_000,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      periodMonth: 9,
      periodYear: 2026,
      uniqueAttendanceDays: 0,
      excludeFridays: false,
      cycleStartDay: 26,
      cycleEndDay: 25,
      asOfDate: new Date('2026-10-01T00:00:00.000Z'),
    });
    expect(payroll.absentDays).toBe(31);
  });

  it('totalCycleDays subtracts Fridays in cycle (31 - 5 = 26) when excludeFridays is true, dividing by ~26', () => {
    const payroll = calculatePayroll({
      baseSalary: 1_040_000,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      periodMonth: 9,
      periodYear: 2026,
      uniqueAttendanceDays: 0,
      excludeFridays: true, // 5 Fridays subtracted: totalCycleDays = 31 - 5 = 26
      cycleStartDay: 26,
      cycleEndDay: 25,
      asOfDate: new Date('2026-10-01T00:00:00.000Z'),
    });
    // Aug 26 to Sep 25 = 31 calendar days, 5 Fridays
    // totalCycleDays = 26
    // dailyBase = baseSalary / 26 = 1,040,000 / 26 = 40,000
    // absentDays = 26 (Fridays excluded from elapsed working days)
    // absencePenalty = 26 * 40,000 = 1,040,000
    expect(payroll.absentDays).toBe(26);
    expect(payroll.absencePenalty).toBe(1_040_000);
  });

  it('supports includeFridays parameter directly and affects elapsedWorkingDays and totalCycleDays', () => {
    const payrollWithFridays = calculatePayroll({
      baseSalary: 930_000,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      periodMonth: 9,
      periodYear: 2026,
      uniqueAttendanceDays: 0,
      includeFridays: true,
      cycleStartDay: 26,
      cycleEndDay: 25,
      asOfDate: new Date('2026-10-01T00:00:00.000Z'),
    });
    // With Fridays: totalCycleDays = 31, dailyBase = 930,000 / 31 = 30,000
    expect(payrollWithFridays.absentDays).toBe(31);
    expect(payrollWithFridays.absencePenalty).toBe(930_000); // 31 * 30,000

    const payrollWithoutFridays = calculatePayroll({
      baseSalary: 1_040_000,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      periodMonth: 9,
      periodYear: 2026,
      uniqueAttendanceDays: 0,
      includeFridays: false,
      cycleStartDay: 26,
      cycleEndDay: 25,
      asOfDate: new Date('2026-10-01T00:00:00.000Z'),
    });
    // Without Fridays: totalCycleDays = 26, dailyBase = 1,040,000 / 26 = 40,000
    expect(payrollWithoutFridays.absentDays).toBe(26);
    expect(payrollWithoutFridays.absencePenalty).toBe(1_040_000); // 26 * 40,000
  });

  it('strict Friday exclusion treats a worked Friday as overtime, not presence', () => {
    const friday = new Date('2026-09-11T00:00:00.000Z');
    const summary = summarizeAttendanceForPayroll({
      attendances: [{
        date: friday,
        hoursWorked: 8,
        shiftType: 'DAY',
        lateMinutes: 0,
        checkIn: new Date('2026-09-11T05:00:00.000Z'),
        checkOut: new Date('2026-09-11T13:00:00.000Z'),
        breakMinutes: 0,
        status: 'COMPLETED',
      }],
      shifts: [{ date: friday, type: 'DAY' }],
      templatesByName: { DAY: { startTime: '08:00', endTime: '16:00' } },
      overtimeThreshold: 8,
      overtimeRulesEnabled: true,
      fridayRestDayExclusion: true,
      strictFridayExclusion: true,
    });
    expect(summary.uniqueAttendanceDays).toBe(0);
    expect(summary.fridayOverrideKeys).toEqual([]);
    expect(summary.overtimeHours).toBe(8);
    expect(summary.restDayKeys).toContain('2026-09-11');
  });

  describe('Date math & 30-day month expected working days', () => {
    it('countExpectedWorkingDaysBetween strips time components and strictly evaluates to 26 days in September 2026', () => {
      const start = new Date(2026, 8, 1);
      const endLocal2359 = new Date(2026, 8, 30, 23, 59, 59, 999);
      const endUtc2359 = new Date('2026-09-30T23:59:59.999Z');
      const endMidnight = new Date('2026-09-30T00:00:00.000Z');

      expect(countExpectedWorkingDaysBetween(start, endLocal2359, undefined, true)).toBe(26);
      expect(countExpectedWorkingDaysBetween(start, endUtc2359, undefined, true)).toBe(26);
      expect(countExpectedWorkingDaysBetween(start, endMidnight, undefined, true)).toBe(26);
      expect(countExpectedWorkingDaysBetween(start, endLocal2359, undefined, false)).toBe(30);
    });

    it('calculatePayroll in September strictly evaluates expectedDaysToDate to 26 days when excludeFridays is true', () => {
      // 20 worked days in September (26 expected working days) => exactly 6 absent days
      const payroll = calculatePayroll({
        baseSalary: 1_000_000,
        overtimeHours: 0,
        nightShiftDays: 0,
        includeHazardPay: false,
        periodYear: 2026,
        periodMonth: 9,
        excludeFridays: true,
        uniqueAttendanceDays: 20,
        asOfDate: new Date('2026-09-30T12:00:00.000Z'),
      });
      expect(payroll.absentDays).toBe(6);
    });

    it('boundary date September 30 never overflows to 31 days with cycle 26->25', () => {
      const payroll = calculatePayroll({
        baseSalary: 1_000_000,
        overtimeHours: 0,
        nightShiftDays: 0,
        includeHazardPay: false,
        periodYear: 2026,
        periodMonth: 9,
        cycleStartDay: 26,
        cycleEndDay: 25,
        excludeFridays: true,
        uniqueAttendanceDays: 0,
        asOfDate: new Date('2026-09-30T15:41:40+03:00'),
      });
      expect(payroll.absentDays).toBeLessThanOrEqual(30);
      expect(payroll.absentDays).toBe(25);
    });

    it('boundary date September 30 with 0 worked days evaluates to exactly 26 absent days with excludeFridays=true', () => {
      const payroll = calculatePayroll({
        baseSalary: 1_000_000,
        overtimeHours: 0,
        nightShiftDays: 0,
        includeHazardPay: false,
        periodYear: 2026,
        periodMonth: 9,
        excludeFridays: true,
        uniqueAttendanceDays: 0,
        asOfDate: new Date('2026-09-30T15:41:40+03:00'),
      });
      expect(payroll.absentDays).toBe(26);
    });
  });

  describe('Per-department break allowance & excess-only break deduction', () => {
    it('computeDeductibleBreakMinutes deducts full break when deductExcessBreakOnly is false', () => {
      const res = computeDeductibleBreakMinutes(80, {
        allowedBreakMinutes: 60,
        deductExcessBreakOnly: false,
      });
      expect(res).toEqual({ excessBreakMinutes: 20, deductibleBreakMinutes: 80 });
    });

    it('computeDeductibleBreakMinutes deducts only excess break when deductExcessBreakOnly is true', () => {
      expect(
        computeDeductibleBreakMinutes(45, { allowedBreakMinutes: 60, deductExcessBreakOnly: true }),
      ).toEqual({ excessBreakMinutes: 0, deductibleBreakMinutes: 0 });

      expect(
        computeDeductibleBreakMinutes(80, { allowedBreakMinutes: 60, deductExcessBreakOnly: true }),
      ).toEqual({ excessBreakMinutes: 20, deductibleBreakMinutes: 20 });
    });

    it('attendanceRulesFromSetting clamps allowedBreakMinutes to 0–240 and defaults deductExcessBreakOnly to false', () => {
      expect(attendanceRulesFromSetting(null)).toMatchObject({
        allowedBreakMinutes: 0,
        deductExcessBreakOnly: false,
      });
      expect(attendanceRulesFromSetting({ allowedBreakMinutes: 300, deductExcessBreakOnly: true })).toMatchObject({
        allowedBreakMinutes: 240,
        deductExcessBreakOnly: true,
      });
      expect(attendanceRulesFromSetting({ allowedBreakMinutes: -10 })).toMatchObject({
        allowedBreakMinutes: 0,
        deductExcessBreakOnly: false,
      });
    });

    it('calculateAttendance deducts only excess break minutes when deductExcessBreakOnly is enabled', () => {
      const checkIn = new Date('2026-09-02T08:00:00.000+03:00');
      const checkOut = new Date('2026-09-02T16:00:00.000+03:00');
      // 8h shift, 80m total break, 60m allowed, excess-only => deduct 20m = 7.67h
      const calc = calculateAttendance(checkIn, checkOut, 'DAY', 8, 0, 80, 16, 0, 15, {
        allowedBreakMinutes: 60,
        deductExcessBreakOnly: true,
      });
      expect(calc.breakMinutes).toBe(80);
      expect(calc.excessBreakMinutes).toBe(20);
      expect(calc.hoursWorked).toBe(7.67);
    });

    it('summarizeAttendanceForPayroll uses deductibleBreakMinutes for worked minutes cap', () => {
      const wed = new Date('2026-09-02T00:00:00.000Z');
      const summary = summarizeAttendanceForPayroll({
        attendances: [{
          date: wed,
          hoursWorked: 7.67,
          shiftType: 'DAY',
          lateMinutes: 10,
          earlyLeaveMinutes: null,
          checkIn: new Date('2026-09-02T08:00:00.000+03:00'),
          checkOut: new Date('2026-09-02T16:00:00.000+03:00'),
          breakMinutes: 80,
          status: 'COMPLETED',
        }],
        shifts: [{ date: wed, type: 'DAY' }],
        templatesByName: { DAY: { startTime: '08:00', endTime: '16:00' } },
        overtimeThreshold: 8,
        overtimeRulesEnabled: true,
        allowedBreakMinutes: 60,
        deductExcessBreakOnly: true,
      });
      // Only 20m excess deducted -> actualWorkedMinutes = 460 -> maxUnworked = 20
      expect(summary.totalEarlyLeaveMinutes).toBe(0);
    });
  });
});


