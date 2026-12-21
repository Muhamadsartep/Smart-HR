/**
 * End-to-End Integration Tests for ZKTeco ADMS Push (/iclock/*) & Admin Biometric API (/api/biometric/*)
 */

import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config();

import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../app.js';
import prisma from '../prisma.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';

const TEST_SN = '__TEST_ZK_SN_001__';
const TEST_EMP_CODE = '__TEST_BIO_EMP__';
const TEST_EMP_EMAIL = 'biometric.test@gmc-kalar.invalid';
const TEST_ENROLL_ID = '900101';
const TEST_TEMPLATE_NAME = '__TEST_BIO_DAY_SHIFT__';
const TEST_DEPT_CODE = '__TEST_BIO_DEPT__';

let testEmployeeId = '';
let testDepartmentId = '';
let authToken = '';

async function cleanupTestData() {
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
  await prisma.biometricRawPunch.deleteMany({ where: { deviceSn: TEST_SN } });
  await prisma.biometricDevice.deleteMany({ where: { serialNumber: TEST_SN } });
  await prisma.shiftTemplate.deleteMany({ where: { name: TEST_TEMPLATE_NAME } });
  await prisma.department.deleteMany({ where: { code: TEST_DEPT_CODE } });
  await prisma.role.deleteMany({ where: { name: '__TEST_BIO_ROLE__' } });
}

describe('ZKTeco ADMS Push (/iclock/*) & Biometric Management API', () => {
  beforeAll(async () => {
    await ensureAttendanceSettingColumns();
    await cleanupTestData();

    const dept = await prisma.department.create({
      data: { name: 'Biometric Test Dept', code: TEST_DEPT_CODE },
      select: { id: true },
    });
    testDepartmentId = dept.id;

    await prisma.attendanceSetting.upsert({
      where: { departmentId: testDepartmentId },
      update: { allowedBreakMinutes: 30, deductExcessBreakOnly: true },
      create: { departmentId: testDepartmentId, allowedBreakMinutes: 30, deductExcessBreakOnly: true },
    });

    let role = await prisma.role.findFirst({ where: { isTenantAdmin: true }, select: { id: true, name: true } });
    if (!role) {
      role = await prisma.role.create({
        data: { name: '__TEST_BIO_ROLE__', isTenantAdmin: true, permissions: [] },
        select: { id: true, name: true },
      });
    }

    const emp = await prisma.employee.create({
      data: {
        employeeId: TEST_EMP_CODE,
        biometricEnrollId: TEST_ENROLL_ID,
        firstName: 'Biometric',
        lastName: 'Tester',
        email: TEST_EMP_EMAIL,
        jobTitle: 'ADMS Tester',
        departmentId: testDepartmentId,
        joiningDate: new Date('2026-01-01'),
        roleId: role.id,
        passwordHash: 'test_hash',
        isActive: true,
      },
      select: { id: true, email: true, firstName: true, lastName: true, departmentId: true },
    });
    testEmployeeId = emp.id;

    await prisma.shiftTemplate.create({
      data: {
        name: TEST_TEMPLATE_NAME,
        label: 'Day 08:00-16:00',
        startTime: '08:00',
        endTime: '16:00',
      },
    });
    await prisma.shift.create({
      data: {
        employeeId: testEmployeeId,
        date: new Date('2026-12-21T00:00:00.000Z'),
        type: TEST_TEMPLATE_NAME,
        approvalStatus: 'APPROVED',
      },
    });

    authToken = jwt.sign(
      {
        sub: emp.id,
        email: emp.email,
        name: `${emp.firstName} ${emp.lastName}`,
        roleName: role.name,
        roleId: role.id,
        isTenantAdmin: true,
        isPlatformAdmin: false,
        departmentId: emp.departmentId,
      },
      process.env.JWT_SECRET || '821621a10b0299e64a1495d47159037c10608452f40347047dd7bdf8cc065a583a4db8d04727444d904070503238be97621f5141ec753535783d758461b70e3c',
      { expiresIn: '24h' },
    );
  });

  afterAll(async () => {
    await cleanupTestData();
    await prisma.$disconnect();
  });

  it('GET /iclock/cdata registers device and returns ADMS config', async () => {
    const res = await request(app).get(`/iclock/cdata?SN=${TEST_SN}&options=all`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    expect(res.text).toContain('TimeZone=3');
    expect(res.text).toContain('Realtime=1');
    expect(res.text).toContain('Delay=10');
    expect(res.text).toContain('ErrorDelay=30');
    expect(res.text).toContain('TransInterval=1');
    expect(res.text).toContain('Encrypt=None');

    const device = await prisma.biometricDevice.findUnique({ where: { serialNumber: TEST_SN } });
    expect(device).not.toBeNull();
    expect(device?.name).toBe(`ZKTeco ${TEST_SN}`);
    expect(device?.isActive).toBe(true);
    expect(device?.lastSeenAt).not.toBeNull();
  });

  it('GET /iclock/getrequest updates heartbeat and returns OK', async () => {
    const res = await request(app).get(`/iclock/getrequest?SN=${TEST_SN}`);
    expect(res.status).toBe(200);
    expect(res.text).toBe('OK');
  });

  it('POST /iclock/cdata records unmapped enrollId, pairs clock-in/cooldown/clock-out in Baghdad time', async () => {
    const payload = [
      `999999\t2026-12-21 08:00:00\t0\t1`,
      `${TEST_ENROLL_ID}\t2026-12-21 08:05:00\t0\t1`,
      `${TEST_ENROLL_ID}\t2026-12-21 08:05:30\t0\t1`, // within 60s cooldown
    ].join('\n');

    const res = await request(app)
      .post(`/iclock/cdata?SN=${TEST_SN}&table=ATTLOG`)
      .set('Content-Type', 'text/plain')
      .send(payload);

    expect(res.status).toBe(200);
    expect(res.text).toBe('OK: 1');

    // Unmapped punch logged with error
    const unmapped = await prisma.biometricRawPunch.findFirst({
      where: { deviceSn: TEST_SN, enrollId: '999999' },
    });
    expect(unmapped?.processed).toBe(false);
    expect(unmapped?.error).toBe('UNMAPPED_ENROLL_ID');

    // Cooldown punch logged with DUPLICATE_COOLDOWN
    const cooldownPunch = await prisma.biometricRawPunch.findFirst({
      where: {
        deviceSn: TEST_SN,
        enrollId: TEST_ENROLL_ID,
        punchTime: new Date('2026-12-21T08:05:30+03:00'),
      },
    });
    expect(cooldownPunch?.processed).toBe(true);
    expect(cooldownPunch?.error).toBe('DUPLICATE_COOLDOWN');

    // Attendance row created with Baghdad time & breakMinutes=0
    const att = await prisma.attendance.findUnique({
      where: {
        employeeId_date: {
          employeeId: testEmployeeId,
          date: new Date('2026-12-21T00:00:00.000Z'),
        },
      },
    });
    expect(att).not.toBeNull();
    expect(att?.checkIn?.toISOString()).toBe(new Date('2026-12-21T08:05:00+03:00').toISOString());
    expect(att?.checkOut).toBeNull();
    expect(att?.breakMinutes).toBe(0);
    expect(att?.excessBreakMinutes).toBe(0);
    expect(att?.status).toBe('ON_TIME');

    // Simulate 50m break recorded on the attendance row, then push clock-out at 16:00
    await prisma.attendance.update({
      where: { id: att!.id },
      data: { breakMinutes: 50 },
    });

    const outRes = await request(app)
      .post(`/iclock/cdata?SN=${TEST_SN}&table=ATTLOG`)
      .set('Content-Type', 'text/plain')
      .send(`${TEST_ENROLL_ID}\t2026-12-21 16:00:00\t1\t1`);

    expect(outRes.status).toBe(200);
    expect(outRes.text).toBe('OK: 1');

    const closedAtt = await prisma.attendance.findUnique({ where: { id: att!.id } });
    expect(closedAtt?.checkOut?.toISOString()).toBe(new Date('2026-12-21T16:00:00+03:00').toISOString());
    // Department allowed 30m break with deductExcessBreakOnly=true -> 50m total = 20m excess deducted
    expect(closedAtt?.excessBreakMinutes).toBe(20);
    expect(Number(closedAtt?.hoursWorked)).toBeCloseTo(7.67, 2);

    // Re-pushing exact same batch is deduplicated cleanly
    const dupRes = await request(app)
      .post(`/iclock/cdata?SN=${TEST_SN}&table=ATTLOG`)
      .set('Content-Type', 'text/plain')
      .send(`${TEST_ENROLL_ID}\t2026-12-21 16:00:00\t1\t1`);
    expect(dupRes.status).toBe(200);
    expect(dupRes.text).toBe('OK: 0');
  });

  it('Admin /api/biometric endpoints list/update devices and list punches', async () => {
    const devRes = await request(app)
      .get('/api/biometric/devices')
      .set('Authorization', `Bearer ${authToken}`);
    expect(devRes.status).toBe(200);
    const dev = devRes.body.find((d: any) => d.serialNumber === TEST_SN);
    expect(dev).toBeDefined();

    const csrfToken = 'test-csrf-token-123';
    const patchRes = await request(app)
      .patch(`/api/biometric/devices/${dev.id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Main Gate FaceID', location: 'Reception', isActive: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.name).toBe('Main Gate FaceID');
    expect(patchRes.body.location).toBe('Reception');
    expect(patchRes.body.isActive).toBe(false);

    // Inactive device returns OK without processing punches
    const inactivePush = await request(app)
      .post(`/iclock/cdata?SN=${TEST_SN}&table=ATTLOG`)
      .set('Content-Type', 'text/plain')
      .send(`${TEST_ENROLL_ID}\t2026-12-22 08:00:00\t0\t1`);
    expect(inactivePush.status).toBe(200);
    expect(inactivePush.text).toBe('OK');

    const punchesRes = await request(app)
      .get(`/api/biometric/punches?deviceSn=${TEST_SN}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(punchesRes.status).toBe(200);
    expect(Array.isArray(punchesRes.body)).toBe(true);
    expect(punchesRes.body.length).toBe(4);
  });
});
