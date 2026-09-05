/**
 * Integration Tests — /api/attendance punch endpoints
 *
 * These cover the rules that decide whether someone is paid correctly and
 * whether a punch can be forged, which unit tests on their own cannot prove
 * end to end:
 *
 *   - the server clock is the only authority for an online punch
 *   - an offline flush may carry the device's tap time, but only within bounds
 *   - turning up on a rostered day off is overtime, never lateness
 *   - the geofence blocks a remote punch, and only a queue flush may skip it
 *
 * The suite owns one throwaway employee (see globalSetup) and one project
 * site, and clears that employee's roster and punches between tests.
 */

import app from '../app.js';
import prisma from '../prisma.js';
import {
  attendanceRulesFromSetting,
  baghdadDateKey,
  baghdadDayStart,
  baghdadWallMinutes,
  graceThresholdMinutes,
} from '../businessLogic.js';
import { FIXTURE } from './fixtureNames.js';
import { login, mutate, type Session } from './session.js';

const DB_AVAILABLE = process.env.DB_AVAILABLE === 'true';
const describeDb = DB_AVAILABLE ? describe : describe.skip;

const HOUR = 60 * 60 * 1000;

/** Somewhere in the Kalar area; the exact point only has to be self-consistent. */
const SITE = { latitude: 34.6289, longitude: 45.3219, radius: 1000 };
/** Null Island — guaranteed to sit outside any real configured site. */
const OFF_SITE = { latitude: 0, longitude: 0 };

let session: Session;
let employeeId = '';
let siteId = '';
let graceMinutes = 15;

function hhmm(totalMinutes: number): string {
  const m = ((totalMinutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Put the fixture employee on a roster for today. */
async function roster(templateName: string): Promise<void> {
  await prisma.shift.create({
    data: { employeeId, date: baghdadDayStart(new Date()), type: templateName },
  });
}

function clockIn(body: Record<string, unknown>) {
  return mutate(session, 'post', '/api/attendance/clock-in').send(body);
}

function clockOut(body: Record<string, unknown>) {
  return mutate(session, 'post', '/api/attendance/clock-out').send(body);
}

beforeAll(async () => {
  if (!DB_AVAILABLE) return;
  session = await login(app);
  employeeId = session.employeeId;

  const site = await prisma.projectSite.create({
    data: { name: FIXTURE.siteName, ...SITE, isActive: true },
    select: { id: true },
  });
  siteId = site.id;

  await prisma.shiftTemplate.create({
    data: {
      name: FIXTURE.offTemplate,
      label: 'Jest rest day',
      startTime: '00:00',
      endTime: '00:00',
    },
  });

  // The department may carry its own grace period; read it rather than assume.
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { departmentId: true },
  });
  const setting = employee?.departmentId
    ? await prisma.attendanceSetting.findUnique({
        where: { departmentId: employee.departmentId },
      })
    : null;
  graceMinutes = attendanceRulesFromSetting(setting).graceMinutes;
});

afterAll(async () => {
  if (!DB_AVAILABLE) return;
  await prisma.attendance.deleteMany({ where: { employeeId } });
  await prisma.shift.deleteMany({ where: { employeeId } });
  await prisma.shiftTemplate.deleteMany({
    where: { name: { in: [FIXTURE.shiftTemplate, FIXTURE.offTemplate] } },
  });
  if (siteId) await prisma.projectSite.deleteMany({ where: { id: siteId } });
});

beforeEach(async () => {
  if (!DB_AVAILABLE) return;
  await prisma.attendance.deleteMany({ where: { employeeId } });
  await prisma.shift.deleteMany({ where: { employeeId } });
  await prisma.shiftTemplate.deleteMany({ where: { name: FIXTURE.shiftTemplate } });
});

/**
 * Roster a working shift that started `lateBy` minutes ago, so the expected
 * lateness is known regardless of what time the suite happens to run.
 * Returns the lateness the server should record.
 */
async function rosterStartedMinutesAgo(lateBy: number): Promise<number> {
  const wall = baghdadWallMinutes(new Date());
  const applied = Math.min(lateBy, wall); // cannot start before today's midnight
  const startMins = wall - applied;

  await prisma.shiftTemplate.create({
    data: {
      name: FIXTURE.shiftTemplate,
      label: 'Jest working shift',
      startTime: hhmm(startMins),
      endTime: hhmm(startMins + 8 * 60),
    },
  });
  await roster(FIXTURE.shiftTemplate);
  return applied;
}

/** Roster a working shift that starts at an explicit wall-clock minute today. */
async function rosterStartingAt(startMins: number): Promise<void> {
  await prisma.shiftTemplate.create({
    data: {
      name: FIXTURE.shiftTemplate,
      label: 'Jest fixed-start shift',
      startTime: hhmm(startMins),
      endTime: hhmm(startMins + 8 * 60),
    },
  });
  await roster(FIXTURE.shiftTemplate);
}

// ──────────────────────────────────────────────────────────────────────────────
// Server clock authority
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Attendance — the server clock owns an online punch', () => {
  it('ignores a device timestamp when offlineSync is absent', async () => {
    const expected = await rosterStartedMinutesAgo(graceMinutes + 60);

    // A tampered client claims it punched on time, four hours ago.
    const res = await clockIn({
      ...SITE,
      offlineTimestamp: new Date(Date.now() - 4 * HOUR).toISOString(),
    });

    expect(res.status).toBe(201);
    // The forged time was stripped, so lateness is measured from server "now".
    expect(res.body.record.isOfflineRecord).toBe(false);
    expect(Math.abs(res.body.record.lateMinutes - expected)).toBeLessThanOrEqual(1);
    expect(res.body.record.status).toBe('LATE');
  });

  it('records a second clock-in as a conflict rather than moving the first', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);

    const first = await clockIn({ ...SITE });
    expect(first.status).toBe(201);

    const second = await clockIn({ ...SITE });
    expect(second.status).toBe(409);
    expect(new Date(second.body.record.checkIn).getTime()).toBe(
      new Date(first.body.record.checkIn).getTime(),
    );
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Rest-day overtime
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Attendance — working a rostered day off', () => {
  it('records OVERTIME with no lateness instead of measuring against 08:00', async () => {
    await prisma.shift.create({
      data: { employeeId, date: baghdadDayStart(new Date()), type: FIXTURE.offTemplate },
    });

    const res = await clockIn({ ...SITE });

    expect(res.status).toBe(201);
    expect(res.body.record.status).toBe('OVERTIME');
    expect(res.body.record.lateMinutes).toBe(0);
  });

  it('credits the whole shift as overtime on clock-out', async () => {
    await prisma.shift.create({
      data: { employeeId, date: baghdadDayStart(new Date()), type: FIXTURE.offTemplate },
    });

    await clockIn({ ...SITE });
    // Backdate the punch so the day has measurable duration.
    await prisma.attendance.updateMany({
      where: { employeeId },
      data: { checkIn: new Date(Date.now() - 3 * HOUR) },
    });

    const res = await clockOut({ ...SITE });

    expect(res.status).toBe(200);
    expect(res.body.record.status).toBe('OVERTIME');
    expect(res.body.record.lateMinutes).toBe(0);
    // hoursWorked is a Decimal column, so it arrives as a string.
    expect(Number(res.body.record.hoursWorked)).toBeCloseTo(3, 1);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Lateness follows the roster, not a built-in default
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Attendance — the rostered start time is the only yardstick', () => {
  const EIGHT = 8 * 60;
  const TEN = 10 * 60;

  it('scores a 10:00 shift against 10:00 rather than 08:00', async () => {
    await rosterStartingAt(TEN);

    const res = await clockIn({ ...SITE });
    expect(res.status).toBe(201);

    const wall = baghdadWallMinutes(new Date());
    const expected = graceThresholdMinutes(wall - TEN, graceMinutes);
    const ifHardcodedTo0800 = graceThresholdMinutes(wall - EIGHT, graceMinutes);

    expect(Math.abs(res.body.record.lateMinutes - expected)).toBeLessThanOrEqual(1);
    // Only meaningful when the two yardsticks actually disagree at this hour.
    if (expected !== ifHardcodedTo0800) {
      expect(res.body.record.lateMinutes).not.toBe(ifHardcodedTo0800);
    }
  });

  it('treats an arrival inside the grace window as on time', async () => {
    await rosterStartedMinutesAgo(Math.max(0, graceMinutes - 1));

    const res = await clockIn({ ...SITE });

    expect(res.status).toBe(201);
    expect(res.body.record.status).toBe('ON_TIME');
    expect(res.body.record.lateMinutes).toBe(0);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Days the roster does not cover
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Attendance — a day with no rostered shift', () => {
  it('credits work as OVERTIME instead of scoring it against a default shift', async () => {
    // beforeEach cleared every Shift row, so today is genuinely unrostered.
    const res = await clockIn({ ...SITE });

    expect(res.status).toBe(201);
    expect(res.body.record.status).toBe('OVERTIME');
    expect(res.body.record.lateMinutes).toBe(0);
  });

  it('credits the whole time on site as overtime at clock-out', async () => {
    await clockIn({ ...SITE });
    await prisma.attendance.updateMany({
      where: { employeeId },
      data: { checkIn: new Date(Date.now() - 2 * HOUR) },
    });

    const res = await clockOut({ ...SITE });

    expect(res.status).toBe(200);
    expect(res.body.record.status).toBe('OVERTIME');
    expect(res.body.record.lateMinutes).toBe(0);
    expect(Number(res.body.record.hoursWorked)).toBeCloseTo(2, 1);
  });

  it('treats a roster row whose template no longer exists as unscheduled', async () => {
    await roster('__JEST_DELETED_TEMPLATE__');

    const res = await clockIn({ ...SITE });

    expect(res.status).toBe(201);
    expect(res.body.record.status).toBe('OVERTIME');
    expect(res.body.record.lateMinutes).toBe(0);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Shifts-page edits reach the next punch with no restart or cache flush
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Attendance — roster edits apply to the very next punch', () => {
  it('honours a day reassigned from OFF to a working shift', async () => {
    await prisma.shift.create({
      data: { employeeId, date: baghdadDayStart(new Date()), type: FIXTURE.offTemplate },
    });

    // The Shifts page moves this employee onto a shift that began an hour past grace.
    const wall = baghdadWallMinutes(new Date());
    const startMins = Math.max(0, wall - (graceMinutes + 60));
    await prisma.shiftTemplate.create({
      data: {
        name: FIXTURE.shiftTemplate,
        label: 'Jest reassigned shift',
        startTime: hhmm(startMins),
        endTime: hhmm(startMins + 8 * 60),
      },
    });
    await prisma.shift.updateMany({
      where: { employeeId },
      data: { type: FIXTURE.shiftTemplate },
    });

    const res = await clockIn({ ...SITE });

    expect(res.status).toBe(201);
    // Was OVERTIME under the old roster; the edit alone flips it to LATE.
    expect(res.body.record.status).toBe('LATE');
    expect(res.body.record.lateMinutes).toBeGreaterThan(graceMinutes);
  });

  it('honours an edit to the template start time itself', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);

    // Same roster row, but the template is retimed to start right now.
    const wall = baghdadWallMinutes(new Date());
    await prisma.shiftTemplate.update({
      where: { name: FIXTURE.shiftTemplate },
      data: { startTime: hhmm(wall), endTime: hhmm(wall + 8 * 60) },
    });

    const res = await clockIn({ ...SITE });

    expect(res.status).toBe(201);
    expect(res.body.record.status).toBe('ON_TIME');
    expect(res.body.record.lateMinutes).toBeLessThanOrEqual(1);
  });

  it('honours a day reassigned from a working shift to OFF', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);

    await prisma.shift.updateMany({
      where: { employeeId },
      data: { type: FIXTURE.offTemplate },
    });

    const res = await clockIn({ ...SITE });

    expect(res.status).toBe(201);
    expect(res.body.record.status).toBe('OVERTIME');
    expect(res.body.record.lateMinutes).toBe(0);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Offline queue flush
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Attendance — offline queue flush', () => {
  it('accepts the device tap time and flags the record for HR review', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);
    const tappedAt = new Date(Date.now() - 5 * 60 * 1000);

    const res = await clockIn({
      offlineSync: true,
      offlineTimestamp: tappedAt.toISOString(),
    });

    expect(res.status).toBe(201);
    expect(res.body.record.isOfflineRecord).toBe(true);
    expect(new Date(res.body.record.checkIn).getTime()).toBe(tappedAt.getTime());
  });

  it('rejects a tap time in the future', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);

    const res = await clockIn({
      offlineSync: true,
      offlineTimestamp: new Date(Date.now() + 2 * HOUR).toISOString(),
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/future/i);
    expect(await prisma.attendance.count({ where: { employeeId } })).toBe(0);
  });

  it('rejects a tap time older than 24 hours', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);

    const res = await clockIn({
      offlineSync: true,
      offlineTimestamp: new Date(Date.now() - 25 * HOUR).toISOString(),
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/24 hours/i);
    expect(await prisma.attendance.count({ where: { employeeId } })).toBe(0);
  });

  it('rejects a tap time that is not a date', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);

    const res = await clockIn({ offlineSync: true, offlineTimestamp: 'yesterday-ish' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/valid date/i);
  });

  it('falls back to server time when the flush carries no tap time', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);

    const res = await clockIn({ offlineSync: true });

    expect(res.status).toBe(201);
    // Still flagged: the punch reached us through the queue either way.
    expect(res.body.record.isOfflineRecord).toBe(true);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Geofence
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Attendance — geofence', () => {
  it('blocks a punch taken outside every site radius', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);

    const res = await clockIn({ ...OFF_SITE });

    expect(res.status).toBe(403);
    expect(res.body).toHaveProperty('nearest');
    expect(await prisma.attendance.count({ where: { employeeId } })).toBe(0);
  });

  it('rejects a punch with no coordinates at all', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);

    const res = await clockIn({});

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/GPS/i);
  });

  it('lets a queue flush through even from outside the radius', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);

    // The worker was on site when they tapped; by flush time they had left.
    const res = await clockIn({ ...OFF_SITE, offlineSync: true });

    expect(res.status).toBe(201);
    expect(res.body.record.isOfflineRecord).toBe(true);
  });

  it('attaches the matched site to an in-radius punch', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);

    const res = await clockIn({ ...SITE });

    expect(res.status).toBe(201);
    expect(res.body.record.projectSiteId).toBe(siteId);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Listing — what HR sees
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Attendance — GET /api/attendance', () => {
  it('returns isOfflineRecord so HR can spot device-timed punches', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);
    await clockIn({ ...SITE });

    const res = await session.agent.get(`/api/attendance?employeeId=${employeeId}`);

    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body[0]).toHaveProperty('isOfflineRecord', false);
  });

  it('offlineOnly=true hides punches the server timed itself', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);
    await clockIn({ ...SITE });

    const all = await session.agent.get(`/api/attendance?employeeId=${employeeId}`);
    expect(all.body.length).toBe(1);

    const offline = await session.agent.get(
      `/api/attendance?employeeId=${employeeId}&offlineOnly=true`,
    );
    expect(offline.status).toBe(200);
    expect(offline.body.length).toBe(0);
  });

  it('offlineOnly=true keeps punches that came from the queue', async () => {
    await rosterStartedMinutesAgo(graceMinutes + 60);
    await clockIn({ offlineSync: true });

    const res = await session.agent.get(
      `/api/attendance?employeeId=${employeeId}&offlineOnly=true`,
    );

    expect(res.status).toBe(200);
    expect(res.body.length).toBe(1);
    expect(res.body[0].isOfflineRecord).toBe(true);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Late arrival survives an early clock-out
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Attendance — late minutes and early leave are independent', () => {
  it('clock-out early does not wipe clock-in lateness and combines the status', async () => {
    const expectedLate = await rosterStartedMinutesAgo(graceMinutes + 60);

    const inRes = await clockIn({ ...SITE });
    expect(inRes.status).toBe(201);
    expect(inRes.body.record.status).toBe('LATE');
    const lateAtCheckIn = inRes.body.record.lateMinutes;
    expect(Math.abs(lateAtCheckIn - expectedLate)).toBeLessThanOrEqual(1);

    const outRes = await clockOut({ ...SITE });
    expect(outRes.status).toBe(200);
    // Same late score clock-in wrote — not recalculated away, not zeroed.
    expect(outRes.body.record.lateMinutes).toBe(lateAtCheckIn);
    expect(outRes.body.record.earlyLeaveMinutes).toBeGreaterThan(0);
    expect(outRes.body.record.status).toBe('LATE_AND_EARLY_LEAVE');
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Shifts UI → next punch (no cache, calendar-day match)
// ──────────────────────────────────────────────────────────────────────────────
describeDb('Attendance — a Shifts-page morning assignment is used on the next punch', () => {
  const EIGHT = 8 * 60;

  async function createMorningTemplate() {
    await prisma.shiftTemplate.create({
      data: {
        name: FIXTURE.shiftTemplate,
        label: 'Jest morning 08-16',
        startTime: '08:00',
        endTime: '16:00',
      },
    });
  }

  it('scores against 08:00 when the roster is written as a YYYY-MM-DD date string', async () => {
    await createMorningTemplate();

    const save = await mutate(session, 'post', '/api/shifts').send({
      employeeId,
      date: baghdadDateKey(new Date()),
      type: FIXTURE.shiftTemplate,
    });
    expect(save.status).toBe(201);

    const res = await clockIn({ ...SITE });
    expect(res.status).toBe(201);
    expect(res.body.record.status).not.toBe('OVERTIME');

    const expected = graceThresholdMinutes(baghdadWallMinutes(new Date()) - EIGHT, graceMinutes);
    expect(Math.abs(res.body.record.lateMinutes - expected)).toBeLessThanOrEqual(1);
    if (expected > 0) expect(res.body.record.status).toBe('LATE');
    else expect(res.body.record.status).toBe('ON_TIME');
  });

  it('still finds the shift when the client sends Baghdad local midnight', async () => {
    await createMorningTemplate();
    const key = baghdadDateKey(new Date());

    const save = await mutate(session, 'post', '/api/shifts').send({
      employeeId,
      date: `${key}T00:00:00.000+03:00`,
      type: FIXTURE.shiftTemplate,
    });
    expect(save.status).toBe(201);

    const res = await clockIn({ ...SITE });
    expect(res.status).toBe(201);
    expect(res.body.record.status).not.toBe('OVERTIME');
    const expected = graceThresholdMinutes(baghdadWallMinutes(new Date()) - EIGHT, graceMinutes);
    expect(Math.abs(res.body.record.lateMinutes - expected)).toBeLessThanOrEqual(1);
  });

  it('does not treat a working 08:00–16:00 template as a rest day', async () => {
    await createMorningTemplate();
    await roster(FIXTURE.shiftTemplate);

    const res = await clockIn({ ...SITE });
    expect(res.status).toBe(201);
    expect(res.body.record.status).not.toBe('OVERTIME');
    expect(res.body.record.notes || '').not.toMatch(/rest-day-overtime|no-roster-overtime/);
  });
});
