import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config();

import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../app.js';
import prisma from '../prisma.js';
import { ensureSchoolTransportSchema, DEFAULT_ENABLED_FEATURES } from '../lib/ensureSchoolTransport.js';
import { invalidateFeatureCache } from '../middleware/requireFeature.js';
import { checkStaleActiveTrips, cleanupOldTransportLogs, getTripOffRouteHits } from '../routes/schoolTransport.js';

const TEST_PLATE = '__TEST_ST_BUS_01__';
const TEST_ROUTE_CODE = '__TEST_ST_R01__';
const TEST_EMP_EMAIL = 'school.transport.test@gmc-kalar.invalid';
const TEST_DRIVER_EMAIL = 'school.driver.only@gmc-kalar.invalid';
const TEST_OTHER_DRIVER_EMAIL = 'school.driver.other@gmc-kalar.invalid';

let testEmpId = '';
let testDriverId = '';
let testOtherDriverId = '';
let testVehicleId = '';
let authToken = '';
let driverToken = '';
let otherDriverToken = '';
const csrfToken = 'test-csrf-st-123';

async function cleanup() {
  const existingVehicle = await prisma.vehicle.findUnique({ where: { plateNumber: TEST_PLATE }, select: { id: true } });
  if (existingVehicle) {
    await prisma.transportAlert.deleteMany({ where: { vehicleId: existingVehicle.id } });
  }
  await prisma.driverReward.deleteMany({ where: { driverEmployeeId: testEmpId || '__none__' } });
  await prisma.bonus.deleteMany({ where: { employeeId: testEmpId || '__none__' } });
  await prisma.schoolRoute.deleteMany({ where: { code: TEST_ROUTE_CODE } });
  await prisma.vehicle.deleteMany({ where: { plateNumber: TEST_PLATE } });
  for (const em of [TEST_EMP_EMAIL, TEST_DRIVER_EMAIL, TEST_OTHER_DRIVER_EMAIL]) {
    const emp = await prisma.employee.findUnique({ where: { email: em }, select: { id: true } });
    if (emp) await prisma.employee.delete({ where: { id: emp.id } });
  }
  await prisma.department.deleteMany({ where: { code: '__TEST_ST_DEPT__' } });
  await prisma.role.deleteMany({ where: { name: '__TEST_ST_ROLE__' } });
}

describe('School Transport & DB-backed Feature Flags', () => {
  beforeAll(async () => {
    await ensureSchoolTransportSchema();
    await cleanup();

    await prisma.systemSettings.upsert({
      where: { id: 'global' },
      update: { enabledFeatures: DEFAULT_ENABLED_FEATURES },
      create: { id: 'global', enabledFeatures: DEFAULT_ENABLED_FEATURES },
    });
    invalidateFeatureCache();

    const dept = await prisma.department.create({
      data: { name: 'School Transport Test Dept', code: '__TEST_ST_DEPT__' },
      select: { id: true },
    });

    let role = await prisma.role.findFirst({ where: { isTenantAdmin: true }, select: { id: true, name: true } });
    if (!role) {
      role = await prisma.role.create({
        data: { name: '__TEST_ST_ROLE__', isTenantAdmin: true, permissions: [] },
        select: { id: true, name: true },
      });
    }

    const emp = await prisma.employee.create({
      data: {
        employeeId: '__TEST_ST_EMP__',
        firstName: 'Bus',
        lastName: 'Driver',
        email: TEST_EMP_EMAIL,
        jobTitle: 'School Bus Driver',
        departmentId: dept.id,
        joiningDate: new Date('2026-01-01'),
        roleId: role.id,
        passwordHash: 'test_hash',
        isActive: true,
        canDriveFleet: true,
      },
      select: { id: true, email: true, firstName: true, lastName: true, departmentId: true },
    });
    testEmpId = emp.id;

    const vehicle = await prisma.vehicle.create({
      data: { plateNumber: TEST_PLATE, model: 'Mercedes Sprinter', year: 2024, status: 'AVAILABLE' },
      select: { id: true },
    });
    testVehicleId = vehicle.id;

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
        canDriveFleet: true,
      },
      process.env.JWT_SECRET || '821621a10b0299e64a1495d47159037c10608452f40347047dd7bdf8cc065a583a4db8d04727444d904070503238be97621f5141ec753535783d758461b70e3c',
      { expiresIn: '24h' },
    );

    // Ensure DRIVER role row exists and create two isolated DRIVER accounts
    const driverRole = await prisma.role.upsert({
      where: { name: 'DRIVER' },
      update: {},
      create: { name: 'DRIVER', permissions: ['page:school-transport'], isTenantAdmin: false },
      select: { id: true, name: true },
    });

    const d1 = await prisma.employee.create({
      data: {
        employeeId: '__TEST_ST_DRV1__',
        firstName: 'Isolated',
        lastName: 'Driver1',
        email: TEST_DRIVER_EMAIL,
        jobTitle: 'Bus Driver',
        departmentId: dept.id,
        joiningDate: new Date('2026-01-01'),
        roleId: driverRole.id,
        passwordHash: 'test_hash',
        isActive: true,
        canDriveFleet: true,
      },
      select: { id: true, email: true, firstName: true, lastName: true, departmentId: true },
    });
    testDriverId = d1.id;

    const d2 = await prisma.employee.create({
      data: {
        employeeId: '__TEST_ST_DRV2__',
        firstName: 'Other',
        lastName: 'Driver2',
        email: TEST_OTHER_DRIVER_EMAIL,
        jobTitle: 'Bus Driver',
        departmentId: dept.id,
        joiningDate: new Date('2026-01-01'),
        roleId: driverRole.id,
        passwordHash: 'test_hash',
        isActive: true,
        canDriveFleet: true,
      },
      select: { id: true, email: true, firstName: true, lastName: true, departmentId: true },
    });
    testOtherDriverId = d2.id;

    const secret = process.env.JWT_SECRET || '821621a10b0299e64a1495d47159037c10608452f40347047dd7bdf8cc065a583a4db8d04727444d904070503238be97621f5141ec753535783d758461b70e3c';
    driverToken = jwt.sign(
      {
        sub: d1.id, email: d1.email, name: `${d1.firstName} ${d1.lastName}`,
        roleName: 'DRIVER', roleId: driverRole.id, isTenantAdmin: false, isPlatformAdmin: false,
        departmentId: d1.departmentId, permissions: ['page:school-transport'], customPermissions: {}, canDriveFleet: true,
      },
      secret, { expiresIn: '24h' },
    );
    otherDriverToken = jwt.sign(
      {
        sub: d2.id, email: d2.email, name: `${d2.firstName} ${d2.lastName}`,
        roleName: 'DRIVER', roleId: driverRole.id, isTenantAdmin: false, isPlatformAdmin: false,
        departmentId: d2.departmentId, permissions: ['page:school-transport'], customPermissions: {}, canDriveFleet: true,
      },
      secret, { expiresIn: '24h' },
    );
  });

  afterAll(async () => {
    await prisma.systemSettings.upsert({
      where: { id: 'global' },
      update: { enabledFeatures: DEFAULT_ENABLED_FEATURES },
      create: { id: 'global', enabledFeatures: DEFAULT_ENABLED_FEATURES },
    });
    invalidateFeatureCache();
    await cleanup();
    await prisma.$disconnect();
  });

  it('exposes enabledFeatures via /api/auth/me and /api/settings', async () => {
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${authToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.enabledFeatures).toContain('school-transport');

    const settingsRes = await request(app)
      .get('/api/settings')
      .set('Authorization', `Bearer ${authToken}`);
    expect(settingsRes.status).toBe(200);
    expect(settingsRes.body.enabledFeatures).toContain('school-transport');
  });

  it('creates route, stop, student, runs full trip lifecycle, logs history & awards reward', async () => {
    const routeRes = await request(app)
      .post('/api/school-transport/routes')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Kalar Morning Line',
        code: TEST_ROUTE_CODE,
        vehicleId: testVehicleId,
        driverEmployeeId: testEmpId,
      });
    expect(routeRes.status).toBe(201);
    const routeId = routeRes.body.id;

    const stopRes = await request(app)
      .post(`/api/school-transport/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Central Square', latitude: 34.6289, longitude: 45.3219, orderIndex: 1, scheduledTime: '07:30' });
    expect(stopRes.status).toBe(201);

    const studentRes = await request(app)
      .post('/api/school-transport/students')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ routeId, stopId: stopRes.body.id, studentName: 'Zana Ali', guardianPhone: '07701234567' });
    expect(studentRes.status).toBe(201);

    // Start trip
    const startRes = await request(app)
      .post('/api/school-transport/trips/start')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ vehicleId: testVehicleId, routeId, startLat: 34.6289, startLng: 45.3219 });
    expect(startRes.status).toBe(201);
    const tripId = startRes.body.id;

    // Bus shows activeTrip on /buses
    const busesActive = await request(app)
      .get('/api/school-transport/buses')
      .set('Authorization', `Bearer ${authToken}`);
    expect(busesActive.status).toBe(200);
    const activeBus = busesActive.body.find((b: any) => b.id === testVehicleId);
    expect(activeBus.activeTrip?.id).toBe(tripId);

    // Log locations (two valid points + one impossible teleport jump >140 km/h) & boarding
    const t0 = new Date(Date.now() - 120_000).toISOString();
    const t1 = new Date(Date.now() - 60_000).toISOString();
    const tJump = new Date(Date.now() - 55_000).toISOString();
    const locRes = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6289, longitude: 45.3219, speed: 30, accuracy: 12, timestamp: t0 });
    expect(locRes.status).toBe(201);

    const locRes2 = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6350, longitude: 45.3280, speed: 38, accuracy: 12, timestamp: t1 });
    expect(locRes2.status).toBe(201);

    // Teleport jump (~50km in 5s = >36,000 km/h) must NOT inflate distanceKm
    const jumpRes = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 35.1000, longitude: 45.8000, speed: 40, accuracy: 15, timestamp: tJump });
    expect(jumpRes.status).toBe(201);

    const boardRes = await request(app)
      .post(`/api/school-transport/trips/${tripId}/boarding`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ studentId: studentRes.body.id, eventType: 'BOARDED' });
    expect(boardRes.status).toBe(201);

    // End trip (also verify distant endLat/endLng does NOT inflate distanceKm)
    const endRes = await request(app)
      .post(`/api/school-transport/trips/${tripId}/end`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ endLat: 34.6400, endLng: 45.3320 });
    expect(endRes.status).toBe(200);
    expect(endRes.body.status).toBe('COMPLETED');
    // Distance between (34.6289,45.3219) and (34.6350,45.3280) is ~0.88 km (teleport jump ignored)
    expect(endRes.body.distanceKm).toBeGreaterThan(0.5);
    expect(endRes.body.distanceKm).toBeLessThan(2);

    // Location update on completed trip is rejected (and never updates vehicle)
    const deadLocRes = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.65, longitude: 45.35 });
    expect(deadLocRes.status).toBe(400);

    // Exact history
    const histRes = await request(app)
      .get(`/api/school-transport/history?vehicleId=${testVehicleId}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.trips.length).toBe(1);
    expect(histRes.body.trips[0].boardedCount).toBe(1);
    expect(histRes.body.trips[0].locationLogs.length).toBe(4);

    // Award driver reward + sync to payroll Bonus
    const rewardRes = await request(app)
      .post('/api/school-transport/rewards')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({
        driverEmployeeId: testEmpId,
        tripId,
        amount: 25000,
        reason: 'Safe on-time morning run',
        syncToPayrollBonus: true,
      });
    expect(rewardRes.status).toBe(201);
    expect(rewardRes.body.amount).toBe(25000);

    const rewardsList = await request(app)
      .get(`/api/school-transport/rewards?driverEmployeeId=${testEmpId}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(rewardsList.status).toBe(200);
    expect(rewardsList.body.rewards.length).toBe(1);
  });

  it('enforces accuracy>65 ignore, older offline timestamp guard, 2-hit OFF_ROUTE, 3m SIGNAL_LOST, auto-start GPS & P2002 conflict', async () => {
    const route = await prisma.schoolRoute.findUnique({ where: { code: TEST_ROUTE_CODE }, include: { stops: true } });
    expect(route).toBeTruthy();

    // Ensure route has 2 stops (required for OFF_ROUTE corridor check)
    if (route!.stops.length < 2) {
      const stop2 = await request(app)
        .post(`/api/school-transport/routes/${route!.id}/stops`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Cookie', [`csrf_token=${csrfToken}`])
        .set('X-CSRF-Token', csrfToken)
        .send({ name: 'School Gate', latitude: 34.6305, longitude: 45.3235, radiusMeters: 150, orderIndex: 2, scheduledTime: '07:45' });
      expect(stop2.status).toBe(201);
    }

    // Update stop radiusMeters via API
    const updStop = await request(app)
      .put(`/api/school-transport/stops/${route!.stops[0].id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ radiusMeters: 180 });
    expect(updStop.status).toBe(200);
    expect(updStop.body.radiusMeters).toBe(180);

    // Start a fresh active trip near stop 1
    const startRes = await request(app)
      .post('/api/school-transport/trips/start')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ vehicleId: testVehicleId, routeId: route!.id, startLat: 34.6289, startLng: 45.3219 });
    expect(startRes.status).toBe(201);
    const tripId = startRes.body.id;

    // Duplicate manual start on same vehicle returns 409 (DB partial unique index + precheck)
    const dupStart = await request(app)
      .post('/api/school-transport/trips/start')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ vehicleId: testVehicleId, routeId: route!.id });
    expect(dupStart.status).toBe(409);

    // Direct DB insert also blocked by partial unique index (P2002)
    await expect(
      prisma.transportTrip.create({
        data: { vehicleId: testVehicleId, routeId: route!.id, status: 'ACTIVE' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    // 1. Low accuracy (>100m) is ignored cleanly; 85m is accepted for logging (but skipped by OFF_ROUTE's 50m threshold)
    const lowAcc = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6800, longitude: 45.3800, accuracy: 120 });
    expect(lowAcc.status).toBe(200);
    expect(lowAcc.body).toEqual({ ignored: true, reason: 'LOW_ACCURACY' });

    const midAcc = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6291, longitude: 45.3221, accuracy: 85 });
    expect(midAcc.status).toBe(201);
    expect(midAcc.body.accuracy).toBe(85);

    // 2. Older offline timestamp does NOT overwrite newer Vehicle position
    const newerTime = new Date(Date.now() + 2_000).toISOString();
    const olderTime = new Date(Date.now() - 60_000).toISOString();
    await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6295, longitude: 45.3225, accuracy: 12, speedKmh: 20, timestamp: newerTime });
    await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6288, longitude: 45.3218, accuracy: 12, speedKmh: 15, timestamp: olderTime });
    const vehAfterOffline = await prisma.vehicle.findUnique({ where: { id: testVehicleId } });
    expect(vehAfterOffline?.currentLatitude).toBeCloseTo(34.6295, 4);

    // 3. 2-hit consecutive OFF_ROUTE detection
    const offHit1 = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6500, longitude: 45.3500, accuracy: 15 });
    expect(offHit1.status).toBe(201);
    const afterHit1 = await prisma.transportAlert.count({ where: { tripId, type: 'OFF_ROUTE' } });
    expect(afterHit1).toBe(0);

    const offHit2 = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6520, longitude: 45.3520, accuracy: 15 });
    expect(offHit2.status).toBe(201);
    const afterHit2 = await prisma.transportAlert.count({ where: { tripId, type: 'OFF_ROUTE' } });
    expect(afterHit2).toBe(1);

    // 3rd off-route fix respects 3-minute cooldown
    await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6540, longitude: 45.3540, accuracy: 15 });
    const afterHit3 = await prisma.transportAlert.count({ where: { tripId, type: 'OFF_ROUTE' } });
    expect(afterHit3).toBe(1);

    // 4. SIGNAL_LOST (3m threshold) & concurrent mutex safety
    const fourMinAgo = new Date(Date.now() - 4 * 60 * 1000);
    await prisma.transportLocationLog.updateMany({
      where: { tripId },
      data: { recordedAt: fourMinAgo },
    });
    const [staleA, staleB] = await Promise.all([
      checkStaleActiveTrips(),
      checkStaleActiveTrips(),
    ]);
    expect(staleA + staleB).toBeGreaterThanOrEqual(1);

    const alertsRes = await request(app)
      .get(`/api/school-transport/alerts?vehicleId=${testVehicleId}`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(alertsRes.status).toBe(200);
    const offAlerts = alertsRes.body.alerts.filter((a: any) => a.type === 'OFF_ROUTE' && a.tripId === tripId);
    const lostAlerts = alertsRes.body.alerts.filter((a: any) => a.type === 'SIGNAL_LOST' && a.tripId === tripId);
    expect(offAlerts.length).toBe(1);
    expect(lostAlerts.length).toBe(1);
    expect(lostAlerts[0].severity).toBe('CRITICAL');
    expect(lostAlerts[0].resolvedAt).toBeNull();

    // New valid location near stop auto-resolves both SIGNAL_LOST and OFF_ROUTE
    const backRes = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6290, longitude: 45.3220, accuracy: 10 });
    expect(backRes.status).toBe(201);

    const afterRes = await request(app)
      .get(`/api/school-transport/alerts?vehicleId=${testVehicleId}&type=SIGNAL_LOST`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(afterRes.status).toBe(200);
    const resolvedLost = afterRes.body.alerts.find((a: any) => a.tripId === tripId);
    expect(resolvedLost.resolvedAt).not.toBeNull();

    // Mark single alert as read & read-all
    const readOne = await request(app)
      .patch(`/api/school-transport/alerts/${offAlerts[0].id}/read`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(readOne.status).toBe(200);
    expect(readOne.body.isRead).toBe(true);

    const readAll = await request(app)
      .patch('/api/school-transport/alerts/read-all')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(readAll.status).toBe(200);

    // Close trip cleanly & assert in-memory OFF_ROUTE hits map is cleared
    const endRes2 = await request(app)
      .post(`/api/school-transport/trips/${tripId}/end`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ endLat: 34.6290, endLng: 45.3220 });
    expect(endRes2.status).toBe(200);
    expect(endRes2.body.status).toBe('COMPLETED');
    expect(endRes2.body.distanceKm).toBeGreaterThan(0);
    expect(getTripOffRouteHits(tripId)).toBe(0);

    // 5. Auto-Start GPS Tests: compute current Baghdad HH:mm & weekday so test is deterministic
    const nowBaghdad = new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Baghdad',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(nowBaghdad);
    const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const todayIdx = dayMap[parts.find((p) => p.type === 'weekday')?.value ?? 'Sun'];
    const otherDayIdx = (todayIdx + 1) % 7;

    // 5a. Low accuracy ping (120m) is ignored
    const pingLowAcc = await request(app)
      .post('/api/school-transport/driver/ping')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ routeId: route!.id, latitude: 34.6289, longitude: 45.3219, accuracy: 120 });
    expect(pingLowAcc.status).toBe(200);
    expect(pingLowAcc.body.status).toBe('IGNORED_LOW_ACCURACY');

    // 5b. Outside shift window does NOT auto-start
    await request(app)
      .put(`/api/school-transport/routes/${route!.id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({
        autoStartEnabled: true,
        shiftStart: '00:00',
        shiftEnd: '23:59',
        shiftDays: [otherDayIdx],
        startMinDistanceMeters: 40,
        startMinSpeedKmh: 8,
      });
    const outWinRes = await request(app)
      .post('/api/school-transport/driver/ping')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ routeId: route!.id, latitude: 34.6289, longitude: 45.3219, accuracy: 10, speedKmh: 30 });
    expect(outWinRes.status).toBe(200);
    expect(outWinRes.body.status).toBe('OUTSIDE_SHIFT_WINDOW');

    // 5c. Inside shift window: 10m stationary drift does NOT auto-start
    await request(app)
      .put(`/api/school-transport/routes/${route!.id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({
        autoStartEnabled: true,
        shiftStart: '00:00',
        shiftEnd: '23:59',
        shiftDays: [todayIdx],
        startMinDistanceMeters: 40,
        startMinSpeedKmh: 8,
      });
    const armRes = await request(app)
      .post('/api/school-transport/driver/ping')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ routeId: route!.id, latitude: 34.6289, longitude: 45.3219, accuracy: 10, speedKmh: 0 });
    expect(armRes.body.status).toBe('ARMED');

    // ~10m north drift (0.00009 deg ~ 10m)
    const driftRes = await request(app)
      .post('/api/school-transport/driver/ping')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ routeId: route!.id, latitude: 34.62899, longitude: 45.3219, accuracy: 10, speedKmh: 1 });
    expect(driftRes.body.status).toBe('STATIONARY');

    // 5d. 2 consecutive moving fixes auto-start trip with startedVia = AUTO_GPS
    const mov1 = await request(app)
      .post('/api/school-transport/driver/ping')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ routeId: route!.id, latitude: 34.6295, longitude: 45.3219, accuracy: 10, speedKmh: 25 });
    expect(mov1.body.status).toBe('MOTION_DETECTED');
    expect(mov1.body.motionHits).toBe(1);

    const mov2 = await request(app)
      .post('/api/school-transport/driver/ping')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ routeId: route!.id, latitude: 34.6301, longitude: 45.3219, accuracy: 10, speedKmh: 28 });
    expect(mov2.body.status).toBe('AUTO_STARTED');
    expect(mov2.body.tripId).toBeTruthy();
    const autoTripId = mov2.body.tripId;

    const autoTripRow = await prisma.transportTrip.findUnique({ where: { id: autoTripId } });
    expect(autoTripRow?.startedVia).toBe('AUTO_GPS');

    // Subsequent ping attaches to the same trip
    const mov3 = await request(app)
      .post('/api/school-transport/driver/ping')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ routeId: route!.id, latitude: 34.6308, longitude: 45.3225, accuracy: 10, speedKmh: 30 });
    expect(mov3.body.status).toBe('LOGGED');
    expect(mov3.body.tripId).toBe(autoTripId);

    // Clean close auto-started trip
    await request(app)
      .post(`/api/school-transport/trips/${autoTripId}/end`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ endLat: 34.6308, endLng: 45.3225 });
  });

  it('verifies CSRF token + POST /trips/start flow, <2-stop OFF_ROUTE skip, and retention cleanup', async () => {
    // 1. Real CSRF double-submit flow via cookie jar
    const agent = request.agent(app);
    const csrfRes = await agent
      .get('/api/csrf-token')
      .set('Authorization', `Bearer ${authToken}`);
    expect(csrfRes.status).toBe(200);
    const issuedToken = csrfRes.body.csrfToken || csrfRes.body.token;
    expect(issuedToken).toBeTruthy();

    const oneStopRoute = await prisma.schoolRoute.create({
      data: {
        name: 'Single Stop Test Route',
        code: '__TEST_ST_1STOP__',
        vehicleId: testVehicleId,
        driverEmployeeId: testEmpId,
        stops: {
          create: { name: 'Only Stop', latitude: 34.6289, longitude: 45.3219, radiusMeters: 150, orderIndex: 1 },
        },
      },
      include: { stops: true },
    });

    try {
      const startCsrfRes = await agent
        .post('/api/school-transport/trips/start')
        .set('Authorization', `Bearer ${authToken}`)
        .set('X-CSRF-Token', issuedToken)
        .send({ vehicleId: testVehicleId, routeId: oneStopRoute.id, startLat: 34.6289, startLng: 45.3219 });
      expect(startCsrfRes.status).toBe(201);
      const tId = startCsrfRes.body.id;

      // < 2 stops skips OFF_ROUTE even after 2 consecutive far fixes
      await agent
        .post(`/api/school-transport/trips/${tId}/location`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('X-CSRF-Token', issuedToken)
        .send({ latitude: 34.6600, longitude: 45.3600, accuracy: 10 });
      await agent
        .post(`/api/school-transport/trips/${tId}/location`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('X-CSRF-Token', issuedToken)
        .send({ latitude: 34.6620, longitude: 45.3620, accuracy: 10 });
      expect(await prisma.transportAlert.count({ where: { tripId: tId, type: 'OFF_ROUTE' } })).toBe(0);

      // Retention cleanup deletes logs >45d and resolved alerts >90d, keeping recent & unresolved
      const oldLogDate = new Date(Date.now() - 50 * 24 * 60 * 60 * 1000);
      const oldAlertDate = new Date(Date.now() - 95 * 24 * 60 * 60 * 1000);
      const oldLog = await prisma.transportLocationLog.create({
        data: { tripId: tId, vehicleId: testVehicleId, latitude: 34.62, longitude: 45.32, recordedAt: oldLogDate },
      });
      const oldResolvedAlert = await prisma.transportAlert.create({
        data: {
          tripId: tId, routeId: oneStopRoute.id, vehicleId: testVehicleId,
          type: 'OFF_ROUTE', severity: 'WARNING', message: 'old resolved',
          createdAt: oldAlertDate, resolvedAt: oldAlertDate,
        },
      });
      const oldUnresolvedAlert = await prisma.transportAlert.create({
        data: {
          tripId: tId, routeId: oneStopRoute.id, vehicleId: testVehicleId,
          type: 'SIGNAL_LOST', severity: 'CRITICAL', message: 'old unresolved',
          createdAt: oldAlertDate, resolvedAt: null,
        },
      });

      const cleanupRes = await cleanupOldTransportLogs();
      expect(cleanupRes.deletedLogs).toBeGreaterThanOrEqual(1);
      expect(cleanupRes.deletedAlerts).toBeGreaterThanOrEqual(1);
      expect(await prisma.transportLocationLog.findUnique({ where: { id: oldLog.id } })).toBeNull();
      expect(await prisma.transportAlert.findUnique({ where: { id: oldResolvedAlert.id } })).toBeNull();
      expect(await prisma.transportAlert.findUnique({ where: { id: oldUnresolvedAlert.id } })).not.toBeNull();

      await agent
        .post(`/api/school-transport/trips/${tId}/end`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('X-CSRF-Token', issuedToken)
        .send({});
    } finally {
      await prisma.transportAlert.deleteMany({ where: { routeId: oneStopRoute.id } });
      await prisma.schoolRoute.delete({ where: { id: oneStopRoute.id } });
    }
  });

  it('requireFeature blocks /api/school-transport when school-transport is disabled', async () => {
    const withoutTransport = DEFAULT_ENABLED_FEATURES.filter(f => f !== 'school-transport');
    const toggleOff = await request(app)
      .put('/api/settings/features')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ enabledFeatures: withoutTransport });
    expect(toggleOff.status).toBe(200);

    const blocked = await request(app)
      .get('/api/school-transport/buses')
      .set('Authorization', `Bearer ${authToken}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('FEATURE_DISABLED');

    // Re-enable
    const toggleOn = await request(app)
      .put('/api/settings/features')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ enabledFeatures: DEFAULT_ENABLED_FEATURES });
    expect(toggleOn.status).toBe(200);
  });

  it('isolates DRIVER role strictly to /driver endpoints and supports boarding upsert toggling', async () => {
    // 1. DRIVER is allowed GET /api/settings/features, blocked (403) from HR/admin routes
    const featRes = await request(app)
      .get('/api/settings/features')
      .set('Authorization', `Bearer ${driverToken}`);
    expect(featRes.status).toBe(200);

    for (const hrPath of ['/api/leaves', '/api/payroll', '/api/employees', '/api/attendance', '/api/settings']) {
      const blocked = await request(app)
        .get(hrPath)
        .set('Authorization', `Bearer ${driverToken}`);
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe('DRIVER_RESTRICTED');
    }

    // 2. Assign route to driver 1 and fetch /driver/me
    const route = await prisma.schoolRoute.findUnique({ where: { code: TEST_ROUTE_CODE }, include: { passengers: true, stops: true } });
    expect(route).toBeTruthy();
    await prisma.schoolRoute.update({
      where: { id: route!.id },
      data: { driverEmployeeId: testDriverId },
    });
    const student = route!.passengers[0];
    expect(student).toBeTruthy();

    const meRes = await request(app)
      .get('/api/school-transport/driver/me')
      .set('Authorization', `Bearer ${driverToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.primaryRoute?.id).toBe(route!.id);
    expect(meRes.body.vehicle?.id).toBe(testVehicleId);

    // 3. Driver 1 starts own trip, pings GPS, toggles student BOARDED -> ABSENT -> DROPPED_OFF
    const startRes = await request(app)
      .post('/api/school-transport/trips/start')
      .set('Authorization', `Bearer ${driverToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ vehicleId: testVehicleId, routeId: route!.id, startLat: 34.6289, startLng: 45.3219 });
    expect(startRes.status).toBe(201);
    const tripId = startRes.body.id;

    const pingRes = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${driverToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6292, longitude: 45.3222, accuracy: 10 });
    expect(pingRes.status).toBe(201);

    const b1 = await request(app)
      .post(`/api/school-transport/trips/${tripId}/boarding`)
      .set('Authorization', `Bearer ${driverToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ studentId: student.id, status: 'BOARDED', busStopId: route!.stops[0]?.id });
    expect(b1.status).toBe(201);
    expect(b1.body.eventType).toBe('BOARDED');

    // Toggle mistake on same trip (upsert — no duplicate row)
    const b2 = await request(app)
      .post(`/api/school-transport/trips/${tripId}/boarding`)
      .set('Authorization', `Bearer ${driverToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ studentId: student.id, status: 'ABSENT' });
    expect(b2.status).toBe(201);
    expect(b2.body.eventType).toBe('ABSENT');

    const b3 = await request(app)
      .post(`/api/school-transport/trips/${tripId}/boarding`)
      .set('Authorization', `Bearer ${driverToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ studentId: student.id, status: 'DROPPED_OFF' });
    expect(b3.status).toBe(201);
    expect(b3.body.eventType).toBe('DROPPED_OFF');

    const logCount = await prisma.transportBoardingLog.count({ where: { tripId, studentId: student.id } });
    expect(logCount).toBe(1);

    // 4. Other driver gets 403 trying to mutate Driver 1's trip
    const otherLoc = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${otherDriverToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.63, longitude: 45.33, accuracy: 10 });
    expect(otherLoc.status).toBe(403);

    const otherBoard = await request(app)
      .post(`/api/school-transport/trips/${tripId}/boarding`)
      .set('Authorization', `Bearer ${otherDriverToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ studentId: student.id, status: 'BOARDED' });
    expect(otherBoard.status).toBe(403);

    const otherEnd = await request(app)
      .post(`/api/school-transport/trips/${tripId}/end`)
      .set('Authorization', `Bearer ${otherDriverToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({});
    expect(otherEnd.status).toBe(403);

    // 5. Driver 1 ends own trip cleanly & boardingCounts appear in /buses and /history
    const endRes = await request(app)
      .post(`/api/school-transport/trips/${tripId}/end`)
      .set('Authorization', `Bearer ${driverToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ endLat: 34.6295, endLng: 45.3226 });
    expect(endRes.status).toBe(200);

    const histRes = await request(app)
      .get(`/api/school-transport/history?vehicleId=${testVehicleId}`)
      .set('Authorization', `Bearer ${authToken}`);
    const row = histRes.body.trips.find((t: any) => t.id === tripId);
    expect(row?.boardingCounts?.droppedOff).toBe(1);
    expect(row?.boardingCounts?.pending).toBe(0);

    // 6. GET /trips/:id/details returns route stops, locationLogs, boardingLogs, students & boardingCounts
    const detailsRes = await request(app)
      .get(`/api/school-transport/trips/${tripId}/details`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(detailsRes.status).toBe(200);
    expect(detailsRes.body.route?.stops?.length).toBeGreaterThanOrEqual(1);
    expect(detailsRes.body.locationLogs?.length).toBeGreaterThanOrEqual(1);
    expect(detailsRes.body.boardingLogs?.length).toBe(1);
    expect(detailsRes.body.boardingLogs[0].status).toBe('DROPPED_OFF');
    expect(detailsRes.body.boardingCounts?.droppedOff).toBe(1);
    expect(detailsRes.body.students?.length).toBeGreaterThanOrEqual(1);

    // Driver 1 can view own trip details, Driver 2 gets 403
    const ownDetails = await request(app)
      .get(`/api/school-transport/trips/${tripId}/details`)
      .set('Authorization', `Bearer ${driverToken}`);
    expect(ownDetails.status).toBe(200);

    const otherDetails = await request(app)
      .get(`/api/school-transport/trips/${tripId}/details`)
      .set('Authorization', `Bearer ${otherDriverToken}`);
    expect(otherDetails.status).toBe(403);
  });
});
