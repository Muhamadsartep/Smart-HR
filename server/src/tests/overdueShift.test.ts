import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config();

import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../app.js';
import prisma from '../prisma.js';
import { baghdadDayStart } from '../businessLogic.js';
import { AUTO_CHECKOUT_SCHEDULE_NOTE } from '../services/attendanceAutomation.js';

const TEST_TEMPLATE_NAME = '__TEST_14_20_SHIFT__';
const TEST_EMP_CODE = '__TEST_OVERDUE_EMP__';
const TEST_EMP_EMAIL = 'overdue.test@gmc-kalar.invalid';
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
  global.Date = MockDate as any;

  await cleanupTestData();

  let department = await prisma.department.findFirst({ select: { id: true } });
  if (!department) throw new Error('No department found in database');
  testDepartmentId = department.id;

  // Ensure department has autoCheckOut: true, autoCheckOutHours: 1
  await prisma.attendanceSetting.upsert({
    where: { departmentId: testDepartmentId },
    update: { autoCheckOut: true, autoCheckOutHours: 1 },
    create: { departmentId: testDepartmentId, autoCheckOut: true, autoCheckOutHours: 1 },
  });

  let role = await prisma.role.findFirst({ where: { isTenantAdmin: true }, select: { id: true, name: true } });
  if (!role) {
    role = await prisma.role.create({
      data: { name: '__TEST_OVERDUE_ROLE__', isTenantAdmin: true, permissions: [] },
      select: { id: true, name: true },
    });
  }

  const employee = await prisma.employee.create({
    data: {
      employeeId: TEST_EMP_CODE,
      firstName: 'OverdueShift',
      lastName: 'Tester',
      email: TEST_EMP_EMAIL,
      jobTitle: 'Overdue Shift Tester',
      departmentId: department.id,
      joiningDate: new Date('2026-01-01'),
      roleId: role.id,
      passwordHash: 'test_hash',
      isActive: true,
    },
    select: { id: true, email: true, firstName: true, lastName: true, departmentId: true },
  });
  testEmployeeId = employee.id;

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

  // Create shift template: 14:00 - 20:00
  await prisma.shiftTemplate.create({
    data: {
      name: TEST_TEMPLATE_NAME,
      label: 'Evening Shift (14:00 - 20:00)',
      startTime: '14:00',
      endTime: '20:00',
      color: '#10b981',
      bgColor: '#d1fae5',
    },
  });

  // Assign shift on roster for yesterday 2026-11-10
  const yesterdayDate = baghdadDayStart(new RealDate('2026-11-10T00:00:00.000+03:00'));
  await prisma.shift.create({
    data: {
      employeeId: testEmployeeId,
      date: yesterdayDate,
      type: TEST_TEMPLATE_NAME,
      approvalStatus: 'APPROVED',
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
}

describe('Overdue Shift and Next-Day Active-Session Handling', () => {
  beforeAll(async () => {
    await setupTestEmployeeAndTemplate();
  });

  afterAll(async () => {
    global.Date = RealDate;
    await cleanupTestData();
    await prisma.$disconnect();
  });

  it('auto-closes yesterday unclosed shift (14:00-20:00) at 20:00 on active-session call today at 13:21 and allows clock-in today', async () => {
    // 1. Clock in yesterday (2026-11-10) at 14:00 Baghdad time
    setSimulatedTime('2026-11-10T14:00:00.000+03:00');
    const clockInYesterdayRes = await request(app)
      .post('/api/attendance/clock-in')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ ...SITE_LOCATION });

    expect(clockInYesterdayRes.status).toBe(201);
    const yesterdayRecordId = clockInYesterdayRes.body.record.id;
    expect(clockInYesterdayRes.body.record.checkOut).toBeNull();
    expect(clockInYesterdayRes.body.record.status).toBe('ON_TIME');

    // 2. Simulate opening the app TODAY (2026-11-11) at 13:21 Baghdad time (23h 21m later!)
    setSimulatedTime('2026-11-11T13:21:00.000+03:00');

    // Call GET /api/attendance/active-session
    const activeSessionRes = await request(app)
      .get(`/api/attendance/active-session?employeeId=${testEmployeeId}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(activeSessionRes.status).toBe(200);
    // Crucial check: active-session MUST return record: null so the frontend displays "Clock In"
    expect(activeSessionRes.body.record).toBeNull();

    // 3. Verify in database that yesterday's record was auto-closed strictly at scheduledEnd (20:00)
    const yesterdayRecordInDb = await prisma.attendance.findUnique({
      where: { id: yesterdayRecordId },
    });

    expect(yesterdayRecordInDb).not.toBeNull();
    expect(yesterdayRecordInDb?.checkOut).not.toBeNull();

    // Scheduled end was 20:00 Baghdad time = 17:00 UTC
    const expectedCheckOut = new RealDate('2026-11-10T20:00:00.000+03:00');
    expect(yesterdayRecordInDb?.checkOut?.toISOString()).toBe(expectedCheckOut.toISOString());

    // Verify hours worked is exactly 6.0 hours (14:00 to 20:00), NOT 23+ hours!
    expect(Number(yesterdayRecordInDb?.hoursWorked)).toBe(6);

    // Verify status and canonical auto-checkout note
    expect(yesterdayRecordInDb?.status).toBe('COMPLETED');
    expect(yesterdayRecordInDb?.notes).toContain(AUTO_CHECKOUT_SCHEDULE_NOTE);

    // 4. Employee clocks in for TODAY at 13:21 Baghdad time
    const clockInTodayRes = await request(app)
      .post('/api/attendance/clock-in')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ ...SITE_LOCATION });

    expect(clockInTodayRes.status).toBe(201);
    const todayRecordId = clockInTodayRes.body.record.id;
    expect(todayRecordId).not.toBe(yesterdayRecordId);
    expect(clockInTodayRes.body.record.checkOut).toBeNull();

    // 5. Query active-session again today — now it returns today's live session!
    const activeSessionTodayRes = await request(app)
      .get(`/api/attendance/active-session?employeeId=${testEmployeeId}`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(activeSessionTodayRes.status).toBe(200);
    expect(activeSessionTodayRes.body.record?.id).toBe(todayRecordId);
    expect(activeSessionTodayRes.body.record?.checkOut).toBeNull();
  });
});
