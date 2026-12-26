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
  await prisma.deviceCommand.deleteMany({ where: { deviceSn: TEST_SN } });
  await prisma.employeeBiometric.deleteMany({ where: { enrollId: TEST_ENROLL_ID } });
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

  it('GET /iclock/cdata registers device, saves normalized IP, and returns ADMS config', async () => {
    const res = await request(app)
      .get(`/iclock/cdata?SN=${TEST_SN}&options=all`)
      .set('X-Forwarded-For', '::ffff:192.168.1.55, 10.0.0.1');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    expect(res.text).toContain('TimeZone=3');
    expect(res.text).toContain('OPERLOGStamp=0');
    expect(res.text).toContain('ATTPHOTOStamp=0');
    expect(res.text).toContain('BIOPHOTOStamp=0');
    expect(res.text).toContain('BIODATAStamp=0');
    expect(res.text).toContain('BioPhoto\tBioData');
    expect(res.text).toContain('Realtime=1');
    expect(res.text).toContain('Delay=10');
    expect(res.text).toContain('ErrorDelay=30');
    expect(res.text).toContain('TransInterval=1');
    expect(res.text).toContain('Encrypt=None');

    const device = await prisma.biometricDevice.findUnique({ where: { serialNumber: TEST_SN } });
    expect(device).not.toBeNull();
    expect(device?.name).toBe(`ZKTeco ${TEST_SN}`);
    expect(device?.ipAddress).toBe('192.168.1.55');
    expect(device?.isActive).toBe(true);
    expect(device?.lastSeenAt).not.toBeNull();

    const listRes = await request(app)
      .get('/api/biometric/devices')
      .set('Authorization', `Bearer ${authToken}`);
    expect(listRes.status).toBe(200);
    const listed = listRes.body.find((d: any) => d.serialNumber === TEST_SN);
    expect(listed?.ipAddress).toBe('192.168.1.55');
  });

  it('GET /iclock/getrequest updates heartbeat and latest normalized IP and returns OK', async () => {
    const res = await request(app)
      .get(`/iclock/getrequest?SN=${TEST_SN}`)
      .set('X-Forwarded-For', '192.168.1.77:54321');
    expect(res.status).toBe(200);
    expect(res.text).toBe('OK');

    const device = await prisma.biometricDevice.findUnique({ where: { serialNumber: TEST_SN } });
    expect(device?.ipAddress).toBe('192.168.1.77');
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

  it('parses OPERLOG / BIODATA / USERPIC into EmployeeBiometric and dispatches + ACKs DeviceCommand queue', async () => {
    const csrfToken = 'test-csrf-bio-cmd';
    await prisma.biometricDevice.update({
      where: { serialNumber: TEST_SN },
      data: { isActive: true },
    });

    // 1. OPERLOG with USER + FP + FACE
    const operlogBody = [
      `USER PIN=${TEST_ENROLL_ID}\tName=Biometric Tester\tPri=0\tPasswd=\tCard=123456\tGrp=1`,
      `FP PIN=${TEST_ENROLL_ID}\tFID=0\tSize=16\tValid=1\tTMP=FP_SAMPLE_DATA_0`,
      `FACE PIN=${TEST_ENROLL_ID}\tFID=0\tSize=16\tValid=1\tTMP=FACE_SAMPLE_V1`,
    ].join('\n');
    const operRes = await request(app)
      .post(`/iclock/cdata?SN=${TEST_SN}&table=OPERLOG`)
      .set('Content-Type', 'text/plain')
      .send(operlogBody);
    expect(operRes.status).toBe(200);
    expect(operRes.text).toBe('OK: 3');

    // 2. BIODATA (Type=9 face template)
    const bioRes = await request(app)
      .post(`/iclock/cdata?SN=${TEST_SN}&table=BIODATA`)
      .set('Content-Type', 'text/plain')
      .send(`Pin=${TEST_ENROLL_ID}\tNo=0\tIndex=0\tValid=1\tDuress=0\tType=9\tMajorVer=58\tMinorVer=12\tFormat=0\tTmp=FACE_V2_TEMPLATE`);
    expect(bioRes.status).toBe(200);
    expect(bioRes.text).toBe('OK: 1');

    // 3. USERPIC
    const picRes = await request(app)
      .post(`/iclock/cdata?SN=${TEST_SN}&table=USERPIC`)
      .set('Content-Type', 'text/plain')
      .send(`PIN=${TEST_ENROLL_ID}\tFileName=${TEST_ENROLL_ID}.jpg\tSize=12\tContent=YWJjZGVmMTIz`);
    expect(picRes.status).toBe(200);
    expect(picRes.text).toBe('OK: 1');

    // 3b. BIOPHOTO (Visible Light Face Verify=15 photo + VL face flags)
    const bioPhotoPush = await request(app)
      .post(`/iclock/cdata?SN=${TEST_SN}&table=BIOPHOTO`)
      .set('Content-Type', 'text/plain')
      .send(`BIOPHOTO PIN=${TEST_ENROLL_ID}\tNo=0\tIndex=0\tValid=1\tDuress=0\tType=9\tMajorVer=58\tMinorVer=0\tFormat=0\tContent=VmxGYWNlQmFzZTY0`);
    expect(bioPhotoPush.status).toBe(200);
    expect(bioPhotoPush.text).toBe('OK: 1');

    const storedBio = await prisma.employeeBiometric.findUnique({ where: { enrollId: TEST_ENROLL_ID } });
    expect(storedBio?.hasFingerprint).toBe(true);
    expect(storedBio?.fingerprintCount).toBe(1);
    expect(storedBio?.hasFace).toBe(true);
    expect(storedBio?.hasVlFace).toBe(true);
    expect(storedBio?.vlFaceVersion).toBe('58.0');
    expect(storedBio?.faceTemplate).toBe('FACE_V2_TEMPLATE');
    expect(storedBio?.userPicBase64).toBe('VmxGYWNlQmFzZTY0');
    expect(storedBio?.userPicRegisteredAt).not.toBeNull();

    // 4. CLEAR_DATA MUST be blocked without confirmClearData: true
    const blockedClear = await request(app)
      .post('/api/biometric/devices/command')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ deviceSns: [TEST_SN], action: 'CLEAR_DATA' });
    expect(blockedClear.status).toBe(400);

    // 5. Queue bulk user sync + SYNC_TIME
    const syncRes = await request(app)
      .post('/api/biometric/sync-users')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ deviceSns: [TEST_SN], enrollIds: [TEST_ENROLL_ID], includeBiometrics: true });
    expect(syncRes.status).toBe(201);
    expect(syncRes.body.queuedCount).toBeGreaterThanOrEqual(4);

    const timeRes = await request(app)
      .post('/api/biometric/devices/command')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ deviceSns: [TEST_SN], action: 'SYNC_TIME' });
    expect(timeRes.status).toBe(201);

    // 6. GET /iclock/getrequest dispatches C:<seq>:<cmd> and marks SENT
    const getReqRes = await request(app).get(`/iclock/getrequest?SN=${TEST_SN}`);
    expect(getReqRes.status).toBe(200);
    expect(getReqRes.text).toMatch(/^C:\d+:/m);
    const firstLine = getReqRes.text.trim().split('\n')[0];
    const match = /^C:(\d+):/.exec(firstLine);
    expect(match).not.toBeNull();
    const dispatchedSeq = Number(match![1]);

    const sentCmd = await prisma.deviceCommand.findUnique({ where: { seq: dispatchedSeq } });
    expect(sentCmd?.status).toBe('SENT');

    // 7. POST /iclock/devicecmd records ACK_OK (Return=0)
    const ackRes = await request(app)
      .post(`/iclock/devicecmd?SN=${TEST_SN}`)
      .set('Content-Type', 'text/plain')
      .send(`ID=${dispatchedSeq}&Return=0&CMD=DATA\n`);
    expect(ackRes.status).toBe(200);
    expect(ackRes.text).toBe('OK');

    const ackedCmd = await prisma.deviceCommand.findUnique({ where: { seq: dispatchedSeq } });
    expect(ackedCmd?.status).toBe('ACK_OK');
    expect(ackedCmd?.returnCode).toBe(0);

    // 8. Strict enrollId ownership guard: block sync-users (409) when biometric row belongs to another employeeId
    await prisma.employeeBiometric.update({
      where: { enrollId: TEST_ENROLL_ID },
      data: { employeeId: '__FOREIGN_EMP_ID__' },
    });
    const conflictSync = await request(app)
      .post('/api/biometric/sync-users')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ deviceSns: [TEST_SN], enrollIds: [TEST_ENROLL_ID], includeBiometrics: true });
    expect(conflictSync.status).toBe(409);
    expect(conflictSync.body.code).toBe('ENROLL_ID_CONFLICT');
    // Restore binding for cleanup
    await prisma.employeeBiometric.update({
      where: { enrollId: TEST_ENROLL_ID },
      data: { employeeId: testEmployeeId },
    });

    // 9. Delete user across devices
    const delUserRes = await request(app)
      .post('/api/biometric/delete-user')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ enrollId: TEST_ENROLL_ID, deviceSns: [TEST_SN] });
    expect(delUserRes.status).toBe(201);
    expect(delUserRes.body.queuedCount).toBe(1);

    // 10. BioTime endpoints: DATA_QUERY (ATTLOG + USERINFO + BIODATA Type=9 + USERPIC), UPLOAD_TRANSACTION, bio-photos, device counts, clear-pending
    const queryRes = await request(app)
      .post('/api/biometric/devices/command')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ deviceSns: [TEST_SN], action: 'DATA_QUERY' });
    expect(queryRes.status).toBe(201);
    expect(queryRes.body.queuedCount).toBe(4);
    expect(queryRes.body.commandText).toContain('DATA QUERY ATTLOG');
    expect(queryRes.body.commandText).toContain('DATA QUERY USERINFO');
    expect(queryRes.body.commandText).toContain('DATA QUERY BIODATA Type=9');
    expect(queryRes.body.commandText).toContain('DATA QUERY USERPIC');

    const uploadRes = await request(app)
      .post('/api/biometric/devices/command')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ deviceSns: [TEST_SN], action: 'UPLOAD_TRANSACTION' });
    expect(uploadRes.status).toBe(201);

    const devicesWithStats = await request(app)
      .get('/api/biometric/devices')
      .set('Authorization', `Bearer ${authToken}`);
    expect(devicesWithStats.status).toBe(200);
    const statDev = devicesWithStats.body.find((d: any) => d.serialNumber === TEST_SN);
    expect(statDev.pendingCmdQty).toBeGreaterThanOrEqual(2);
    expect(statDev.totalCmdQty).toBeGreaterThanOrEqual(3);

    const bioPhotosRes = await request(app)
      .get('/api/biometric/bio-photos')
      .set('Authorization', `Bearer ${authToken}`);
    expect(bioPhotosRes.status).toBe(200);
    const photoRow = bioPhotosRes.body.find((p: any) => p.enrollId === TEST_ENROLL_ID);
    expect(photoRow?.bioPhotoDataUrl).toMatch(/^data:image\/jpeg;base64,/);
    expect(photoRow?.deviceName).toBe('Main Gate FaceID');

    const cmdsRes = await request(app)
      .get(`/api/biometric/commands?deviceSn=${TEST_SN}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(cmdsRes.status).toBe(200);
    expect(cmdsRes.body[0]?.deviceName).toBe('Main Gate FaceID');

    const logsRes = await request(app)
      .get(`/api/biometric/logs?deviceSn=${TEST_SN}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body[0]?.deviceName).toBe('Main Gate FaceID');

    const empBiosRes = await request(app)
      .get('/api/biometric/employee-biometrics')
      .set('Authorization', `Bearer ${authToken}`);
    expect(empBiosRes.status).toBe(200);
    const empBioRow = empBiosRes.body.find((b: any) => b.enrollId === TEST_ENROLL_ID);
    expect(empBioRow?.deviceName).toBe('Main Gate FaceID');

    const clearPendingRes = await request(app)
      .post('/api/biometric/commands/clear-pending')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ deviceSns: [TEST_SN] });
    expect(clearPendingRes.status).toBe(200);
    expect(clearPendingRes.body.deletedCount).toBeGreaterThanOrEqual(2);
  });
});
