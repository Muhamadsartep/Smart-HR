/**
 * End-to-End Integration Tests for 24-Hour Shifts (startTime === endTime, e.g. "08:00"–"08:00")
 *
 * Verifies:
 * 1. Creating and assigning a 24-hour shift template (e.g. 08:00 to 08:00).
 * 2. Clock-in at Day 1 08:00 AM:
 *    - Recognised as a valid working window, NOT a rest day or overtime.
 *    - Status scored as ON_TIME with lateMinutes = 0.
 * 3. Clock-out at Day 2 08:00 AM (24 hours later):
 *    - Matches yesterday's open attendance record.
 *    - Calculates hoursWorked as 24 hours.
 *    - Resolves status as COMPLETED with 0 early leave.
 * 4. 24-hour shift with breaks:
 *    - Accurately deducts break minutes (e.g. 24h - 1h break = 23h worked).
 * 5. Next-day auto-close protection:
 *    - Live 24-hour shift from yesterday is NOT prematurely closed while within
 *      its shift window and grace period.
 */

import path from 'path';
import dotenv from 'dotenv';
// Load server/.env whether run from workspace root or server/ folder
dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config();
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../app.js';
import prisma from '../prisma.js';
import { baghdadDayStart } from '../businessLogic.js';
import { runAutoCheckOutCheck, AUTO_CHECKOUT_SCHEDULE_NOTE } from '../services/attendanceAutomation.js';

const TEST_TEMPLATE_NAME = '__TEST_24H_SHIFT__';
const TEST_EMP_CODE = '__TEST_24H_EMP__';
const TEST_EMP_EMAIL = 'shift24h.test@gmc-kalar.invalid';

// Simulated coordinates matching an active hospital site
const SITE_LOCATION = { latitude: 34.633452, longitude: 45.318005 };

// Time simulation harness
const RealDate = global.Date;
let simulatedNow: Date | null = null;

function setSimulatedTime(dateStr: string | null) {
  if (dateStr === null) {
    simulatedNow = null;
  } else {
    simulatedNow = new RealDate(dateStr);
  }
}

class MockDate extends RealDate {
  constructor(...args: any[]) {
    if (args.length === 0 && simulatedNow !== null) {
      super(simulatedNow.getTime());
    } else {
      // @ts-ignore
      super(...args);
    }
  }

  static now() {
    return simulatedNow !== null ? simulatedNow.getTime() : RealDate.now();
  }
}

let testEmployeeId = '';
let testDepartmentId = '';
let authToken = '';

async function setupTestEmployeeAndTemplate() {
  // Ensure MockDate is installed
  global.Date = MockDate as any;

  // Cleanup any leftover data from previous runs
  await cleanupTestData();

  // Find a valid department
  const department = await prisma.department.findFirst({ select: { id: true } });
  if (!department) throw new Error('No department found in database');
  testDepartmentId = department.id;

  // Find or create admin role
  let role = await prisma.role.findFirst({ where: { isTenantAdmin: true }, select: { id: true, name: true } });
  if (!role) {
    role = await prisma.role.create({
      data: { name: '__TEST_24H_ROLE__', isTenantAdmin: true, permissions: [] },
      select: { id: true, name: true },
    });
  }

  // Create test employee
  const employee = await prisma.employee.create({
    data: {
      employeeId: TEST_EMP_CODE,
      firstName: '24Hour',
      lastName: 'ShiftTester',
      email: TEST_EMP_EMAIL,
      jobTitle: '24h Shift Automation Tester',
      departmentId: department.id,
      joiningDate: new Date('2026-01-01'),
      roleId: role.id,
      passwordHash: 'test_hash',
      isActive: true,
    },
    select: { id: true, email: true, firstName: true, lastName: true, departmentId: true },
  });
  testEmployeeId = employee.id;

  // Issue valid JWT auth token
  authToken = jwt.sign(
    {
      sub: employee.id,
      email: employee.email,
      name: `${employee.firstName} ${employee.lastName}`,
      roleName: role.name,
      roleId: role.id,
      isTenantAdmin: true,
      isPlatformAdmin: false,
      departmentId: employee.departmentId,
    },
    process.env.JWT_SECRET || '821621a10b0299e64a1495d47159037c10608452f40347047dd7bdf8cc065a583a4db8d04727444d904070503238be97621f5141ec753535783d758461b70e3c',
    { expiresIn: '24h' },
  );

  // Create 24-hour shift template (08:00 to 08:00)
  await prisma.shiftTemplate.create({
    data: {
      name: TEST_TEMPLATE_NAME,
      label: '24-Hour Duty Shift',
      startTime: '08:00',
      endTime: '08:00',
      color: '#6366f1',
      bgColor: '#eef2ff',
    },
  });
}

async function cleanupTestData() {
  setSimulatedTime(null);
  const emp = await prisma.employee.findUnique({
    where: { email: TEST_EMP_EMAIL },
    select: { id: true },
  });

  if (emp) {
    await prisma.attendanceBreak.deleteMany({ where: { attendance: { employeeId: emp.id } } });
    await prisma.attendance.deleteMany({ where: { employeeId: emp.id } });
    await prisma.shift.deleteMany({ where: { employeeId: emp.id } });
    await prisma.employee.delete({ where: { id: emp.id } });
  }

  await prisma.shiftTemplate.deleteMany({ where: { name: TEST_TEMPLATE_NAME } });
  await prisma.role.deleteMany({ where: { name: '__TEST_24H_ROLE__' } });
}

if (typeof describe !== 'undefined') {
  describe('24-Hour Shifts End-to-End Integration Tests', () => {
    beforeAll(async () => {
      await setupTestEmployeeAndTemplate();
    });

    afterAll(async () => {
      await cleanupTestData();
      global.Date = RealDate;
      await prisma.$disconnect();
    });

    beforeEach(async () => {
      await prisma.attendanceBreak.deleteMany({ where: { attendance: { employeeId: testEmployeeId } } });
      await prisma.attendance.deleteMany({ where: { employeeId: testEmployeeId } });
      await prisma.shift.deleteMany({ where: { employeeId: testEmployeeId } });
      setSimulatedTime(null);
    });

    it('correctly executes a 24-hour shift (08:00 to 08:00 next day) with ON_TIME and COMPLETED statuses', async () => {
      // 1. Assign 24-hour shift on Day 1 (Monday, 2026-11-09)
      const day1Date = baghdadDayStart(new RealDate('2026-11-09T08:00:00+03:00'));
      await prisma.shift.create({
        data: {
          employeeId: testEmployeeId,
          date: day1Date,
          type: TEST_TEMPLATE_NAME,
        },
      });

      // 2. Simulate Clock-In at Day 1, 08:00 AM Baghdad time
      setSimulatedTime('2026-11-09T08:00:00.000+03:00');

      const clockInRes = await request(app)
        .post('/api/attendance/clock-in')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ ...SITE_LOCATION });

      expect(clockInRes.status).toBe(201);
      expect(clockInRes.body).toHaveProperty('record');
      const clockInRecord = clockInRes.body.record;

      // Verify it is NOT treated as a rest day or overtime
      expect(clockInRecord.status).not.toBe('OVERTIME');
      expect(clockInRecord.status).toBe('ON_TIME');
      expect(clockInRecord.lateMinutes).toBe(0);
      expect(clockInRecord.checkOut).toBeNull();
      expect(clockInRecord.notes || '').not.toMatch(/rest-day-overtime|no-roster-overtime/);

      // 3. Simulate Clock-Out at Day 2, 08:00 AM Baghdad time (exactly 24 hours later)
      setSimulatedTime('2026-11-10T08:00:00.000+03:00');

      const clockOutRes = await request(app)
        .post('/api/attendance/clock-out')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ ...SITE_LOCATION });

      expect(clockOutRes.status).toBe(200);
      expect(clockOutRes.body).toHaveProperty('record');
      const clockOutRecord = clockOutRes.body.record;

      // Must match yesterday's open attendance record
      expect(clockOutRecord.id).toBe(clockInRecord.id);

      // Must calculate hoursWorked as 24 hours
      expect(Number(clockOutRecord.hoursWorked)).toBeCloseTo(24, 1);

      // Must resolve status as COMPLETED with 0 early leave
      expect(clockOutRecord.status).toBe('COMPLETED');
      expect(clockOutRecord.earlyLeaveMinutes).toBe(0);
      expect(clockOutRecord.lateMinutes).toBe(0);
      expect(new RealDate(clockOutRecord.checkOut).getTime()).toBe(
        new RealDate('2026-11-10T08:00:00.000+03:00').getTime(),
      );
    });

    it('correctly calculates 24-hour shift hoursWorked minus breaks (e.g. 24h - 1h break = 23h worked)', async () => {
      // 1. Assign 24-hour shift on Day 1 (Monday, 2026-11-09)
      const day1Date = baghdadDayStart(new RealDate('2026-11-09T08:00:00+03:00'));
      await prisma.shift.create({
        data: {
          employeeId: testEmployeeId,
          date: day1Date,
          type: TEST_TEMPLATE_NAME,
        },
      });

      // 2. Clock-In at Day 1, 08:00 AM
      setSimulatedTime('2026-11-09T08:00:00.000+03:00');
      const inRes = await request(app)
        .post('/api/attendance/clock-in')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ ...SITE_LOCATION });

      expect(inRes.status).toBe(201);
      const attendanceId = inRes.body.record.id;

      // 3. Simulate taking a 60-minute break from 13:00 to 14:00 on Day 1
      await prisma.attendanceBreak.create({
        data: {
          attendanceId,
          startTime: new RealDate('2026-11-09T13:00:00.000+03:00'),
          endTime: new RealDate('2026-11-09T14:00:00.000+03:00'),
        },
      });
      await prisma.attendance.update({
        where: { id: attendanceId },
        data: { breakMinutes: 60 },
      });

      // 4. Clock-Out at Day 2, 08:00 AM (24 hours after start)
      setSimulatedTime('2026-11-10T08:00:00.000+03:00');
      const outRes = await request(app)
        .post('/api/attendance/clock-out')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ ...SITE_LOCATION });

      expect(outRes.status).toBe(200);
      const outRecord = outRes.body.record;

      // 24 hours elapsed - 1 hour break = 23 hours worked
      expect(Number(outRecord.hoursWorked)).toBeCloseTo(23, 1);
      expect(outRecord.breakMinutes).toBe(60);
      expect(outRecord.status).toBe('COMPLETED');
    });

    it('does NOT prematurely auto-close a live 24-hour shift on Day 2 morning before its window expires', async () => {
      // 1. Assign 24-hour shift on Day 1
      const day1Date = baghdadDayStart(new RealDate('2026-11-09T08:00:00+03:00'));
      await prisma.shift.create({
        data: {
          employeeId: testEmployeeId,
          date: day1Date,
          type: TEST_TEMPLATE_NAME,
        },
      });

      // 2. Clock-In at Day 1, 08:00 AM
      setSimulatedTime('2026-11-09T08:00:00.000+03:00');
      const inRes = await request(app)
        .post('/api/attendance/clock-in')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ ...SITE_LOCATION });
      expect(inRes.status).toBe(201);
      const attendanceId = inRes.body.record.id;

      // 3. Move clock to Day 2, 07:00 AM (23 hours into shift, 1 hour before scheduledEnd)
      // At this point scheduledEnd is 08:00 AM, plus 2h grace = 10:00 AM cutoff.
      setSimulatedTime('2026-11-10T07:00:00.000+03:00');

      // Query active session - shift must still be live and open
      const activeRes = await request(app)
        .get(`/api/attendance/active-session?employeeId=${testEmployeeId}`)
        .set('Authorization', `Bearer ${authToken}`);

      expect(activeRes.status).toBe(200);
      expect(activeRes.body.record).not.toBeNull();
      expect(activeRes.body.record.id).toBe(attendanceId);
      expect(activeRes.body.record.checkOut).toBeNull();

      // Verify database record has not been auto-closed
      const dbRecord = await prisma.attendance.findUnique({ where: { id: attendanceId } });
      expect(dbRecord?.checkOut).toBeNull();
    });

    it('auto-closes overdue 24-hour shift at scheduled end (08:00 AM) after 1-hour grace expires (09:00 AM)', async () => {
      // 1. Assign 24-hour shift on Day 1
      const day1Date = baghdadDayStart(new RealDate('2026-11-09T08:00:00+03:00'));
      await prisma.shift.create({
        data: {
          employeeId: testEmployeeId,
          date: day1Date,
          type: TEST_TEMPLATE_NAME,
        },
      });

      // 2. Clock-In at Day 1, 08:00 AM
      setSimulatedTime('2026-11-09T08:00:00.000+03:00');
      const inRes = await request(app)
        .post('/api/attendance/clock-in')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ ...SITE_LOCATION });
      expect(inRes.status).toBe(201);
      const attendanceId = inRes.body.record.id;

      // 3. At Day 2, 08:30 AM (30 min past scheduled end, within 1h grace): should NOT close
      setSimulatedTime('2026-11-10T08:30:00.000+03:00');
      const closedBeforeGrace = await runAutoCheckOutCheck();
      expect(closedBeforeGrace).toBe(0);

      const stillOpenRecord = await prisma.attendance.findUnique({ where: { id: attendanceId } });
      expect(stillOpenRecord?.checkOut).toBeNull();

      // 4. At Day 2, 09:05 AM (1h 5min past scheduled end, exceeding 1h grace): should auto-close
      setSimulatedTime('2026-11-10T09:05:00.000+03:00');
      const closedAfterGrace = await runAutoCheckOutCheck();
      expect(closedAfterGrace).toBe(1);

      const autoClosedRecord = await prisma.attendance.findUnique({ where: { id: attendanceId } });
      expect(autoClosedRecord?.checkOut).not.toBeNull();
      // Auto-checkout strictly records checkOut at scheduled end (08:00 AM), not server time (09:05 AM)
      expect(autoClosedRecord?.checkOut?.toISOString()).toBe(new RealDate('2026-11-10T08:00:00.000+03:00').toISOString());
      expect(Number(autoClosedRecord?.hoursWorked)).toBeCloseTo(24, 1);
      expect(autoClosedRecord?.status).toBe('COMPLETED');
      expect(autoClosedRecord?.notes).toContain(AUTO_CHECKOUT_SCHEDULE_NOTE);
    });

    it('persists and enforces autoCheckOutHours: 1 via automation settings endpoint', async () => {
      const res = await request(app)
        .put('/api/attendance/automation-settings')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          departmentId: testDepartmentId,
          autoCheckOut: true,
          autoCheckOutHours: 1,
        });

      expect(res.status).toBe(200);
      expect(res.body.autoCheckOutHours).toBe(1);

      const saved = await prisma.attendanceSetting.findUnique({
        where: { departmentId: testDepartmentId },
      });
      expect(saved?.autoCheckOutHours).toBe(1);
    });
  });
}

// ── Standalone Runner (for `npx tsx shift24h.test.ts` direct execution) ───────
async function runStandalone() {
  console.log('🚀 Running 24-Hour Shift End-to-End Automated Integration Tests...\n');
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, description: string) {
    if (condition) {
      console.log(`  ✅ PASS: ${description}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${description}`);
      failed++;
    }
  }

  try {
    await setupTestEmployeeAndTemplate();

    // ── Test Case 1: Standard 24-hour shift (08:00 to 08:00 next day) ──
    console.log('Test 1: 24-Hour Shift (08:00 Day 1 to 08:00 Day 2)');
    const day1Date = baghdadDayStart(new RealDate('2026-11-09T08:00:00+03:00'));
    await prisma.shift.create({
      data: { employeeId: testEmployeeId, date: day1Date, type: TEST_TEMPLATE_NAME },
    });

    setSimulatedTime('2026-11-09T08:00:00.000+03:00');
    const clockInRes = await request(app)
      .post('/api/attendance/clock-in')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ ...SITE_LOCATION });

    assert(clockInRes.status === 201, 'Clock-in succeeds with 201');
    assert(clockInRes.body.record.status === 'ON_TIME', 'Status is ON_TIME (not OVERTIME)');
    assert(clockInRes.body.record.status !== 'OVERTIME', 'Does NOT classify 24h shift as rest day OVERTIME');
    assert(clockInRes.body.record.lateMinutes === 0, 'Late minutes scored as 0');
    assert(clockInRes.body.record.checkOut === null, 'Check-out is null (shift is open)');

    const clockInId = clockInRes.body.record.id;

    // Clock out 24 hours later
    setSimulatedTime('2026-11-10T08:00:00.000+03:00');
    const clockOutRes = await request(app)
      .post('/api/attendance/clock-out')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ ...SITE_LOCATION });

    assert(clockOutRes.status === 200, 'Clock-out succeeds with 200');
    assert(clockOutRes.body.record.id === clockInId, 'Matches yesterday open attendance record');
    assert(Math.abs(Number(clockOutRes.body.record.hoursWorked) - 24) < 0.1, 'Calculates hoursWorked as 24 hours');
    assert(clockOutRes.body.record.status === 'COMPLETED', 'Resolves status as COMPLETED');
    assert(clockOutRes.body.record.earlyLeaveMinutes === 0, 'Early leave minutes is 0');

    // ── Test Case 2: 24-Hour Shift with 1h Break ──
    console.log('\nTest 2: 24-Hour Shift with Breaks (24h - 1h break = 23h worked)');
    await prisma.attendanceBreak.deleteMany({ where: { attendance: { employeeId: testEmployeeId } } });
    await prisma.attendance.deleteMany({ where: { employeeId: testEmployeeId } });

    setSimulatedTime('2026-11-09T08:00:00.000+03:00');
    const inRes2 = await request(app)
      .post('/api/attendance/clock-in')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ ...SITE_LOCATION });

    const attId2 = inRes2.body.record.id;
    await prisma.attendanceBreak.create({
      data: {
        attendanceId: attId2,
        startTime: new RealDate('2026-11-09T13:00:00.000+03:00'),
        endTime: new RealDate('2026-11-09T14:00:00.000+03:00'),
      },
    });
    await prisma.attendance.update({
      where: { id: attId2 },
      data: { breakMinutes: 60 },
    });

    setSimulatedTime('2026-11-10T08:00:00.000+03:00');
    const outRes2 = await request(app)
      .post('/api/attendance/clock-out')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ ...SITE_LOCATION });

    assert(Math.abs(Number(outRes2.body.record.hoursWorked) - 23) < 0.1, 'Calculates hoursWorked as 23 (24h - 1h break)');
    assert(outRes2.body.record.status === 'COMPLETED', 'Resolves status as COMPLETED with break');

    // ── Test Case 3: Live 24-hour shift auto-close guard ──
    console.log('\nTest 3: Live 24-Hour Shift Next-Day Auto-Close Guard');
    await prisma.attendanceBreak.deleteMany({ where: { attendance: { employeeId: testEmployeeId } } });
    await prisma.attendance.deleteMany({ where: { employeeId: testEmployeeId } });

    setSimulatedTime('2026-11-09T08:00:00.000+03:00');
    const inRes3 = await request(app)
      .post('/api/attendance/clock-in')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ ...SITE_LOCATION });

    const attId3 = inRes3.body.record.id;
    setSimulatedTime('2026-11-10T07:00:00.000+03:00'); // Day 2, 07:00 AM (23h in)

    const activeSessionRes = await request(app)
      .get(`/api/attendance/active-session?employeeId=${testEmployeeId}`)
      .set('Authorization', `Bearer ${authToken}`);

    assert(activeSessionRes.body.record?.id === attId3, 'Shift is still active on Day 2 morning');
    assert(activeSessionRes.body.record?.checkOut === null, 'Shift has NOT been prematurely auto-closed');

    // ── Test Case 4: 24-Hour Shift Auto-Checkout After 1h Grace ──
    console.log('\nTest 4: Auto-Checkout for 24-Hour Shift After 1h Grace');
    await prisma.attendanceBreak.deleteMany({ where: { attendance: { employeeId: testEmployeeId } } });
    await prisma.attendance.deleteMany({ where: { employeeId: testEmployeeId } });

    setSimulatedTime('2026-11-09T08:00:00.000+03:00');
    const inRes4 = await request(app)
      .post('/api/attendance/clock-in')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ ...SITE_LOCATION });

    const attId4 = inRes4.body.record.id;

    // Day 2 08:30 AM (30 min past scheduled end, inside 1h grace)
    setSimulatedTime('2026-11-10T08:30:00.000+03:00');
    const closedEarly = await runAutoCheckOutCheck();
    assert(closedEarly === 0, 'Does NOT auto-close while inside 1h grace period');

    // Day 2 09:05 AM (1h 5m past scheduled end, grace expired)
    setSimulatedTime('2026-11-10T09:05:00.000+03:00');
    const closedLate = await runAutoCheckOutCheck();
    assert(closedLate === 1, 'Auto-closes unclosed 24h shift when 1h grace expires');

    const closedRecord = await prisma.attendance.findUnique({ where: { id: attId4 } });
    assert(closedRecord?.checkOut !== null, 'Attendance record has checkOut date set');
    assert(
      closedRecord?.checkOut?.toISOString() === new RealDate('2026-11-10T08:00:00.000+03:00').toISOString(),
      'Auto-checkout sets checkOut strictly to scheduledEnd (08:00 AM), not server time'
    );
    assert(Math.abs(Number(closedRecord?.hoursWorked) - 24) < 0.1, 'Calculates exactly 24.0 hours worked');
    assert(closedRecord?.status === 'COMPLETED', 'Resolves status as COMPLETED');
    assert(closedRecord?.notes?.includes(AUTO_CHECKOUT_SCHEDULE_NOTE) === true, 'Appends standard auto-checkout schedule note');

    // ── Test Case 5: Persisting autoCheckOutHours: 1 via API ──
    console.log('\nTest 5: Persisting autoCheckOutHours: 1 via API');
    const settingsRes = await request(app)
      .put('/api/attendance/automation-settings')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        departmentId: testDepartmentId,
        autoCheckOut: true,
        autoCheckOutHours: 1,
      });

    assert(settingsRes.status === 200, 'PUT /api/attendance/automation-settings succeeds with 200');
    assert(settingsRes.body.autoCheckOutHours === 1, 'API response returns autoCheckOutHours = 1');

    const dbSetting = await prisma.attendanceSetting.findUnique({ where: { departmentId: testDepartmentId } });
    assert(dbSetting?.autoCheckOutHours === 1, 'Database setting is persisted with autoCheckOutHours = 1');

  } catch (error: any) {
    console.error('Fatal error during test:', error);
    failed++;
  } finally {
    await cleanupTestData();
    global.Date = RealDate;
    await prisma.$disconnect();

    console.log(`\n───────────────────────────────────────`);
    console.log(`Test Results: ${passed} passed, ${failed} failed`);
    console.log(`───────────────────────────────────────\n`);
    process.exit(failed > 0 ? 1 : 0);
  }
}

// Check if file is being executed directly via tsx/node
if (
  process.argv[1]?.includes('shift24h.test.ts') &&
  !process.env.JEST_WORKER_ID
) {
  runStandalone();
}
