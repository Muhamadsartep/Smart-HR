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

const TEST_PLATE = '__TEST_ST_BUS_01__';
const TEST_ROUTE_CODE = '__TEST_ST_R01__';
const TEST_EMP_EMAIL = 'school.transport.test@gmc-kalar.invalid';

let testEmpId = '';
let testVehicleId = '';
let authToken = '';
const csrfToken = 'test-csrf-st-123';

async function cleanup() {
  await prisma.driverReward.deleteMany({ where: { driverEmployeeId: testEmpId || '__none__' } });
  await prisma.bonus.deleteMany({ where: { employeeId: testEmpId || '__none__' } });
  await prisma.schoolRoute.deleteMany({ where: { code: TEST_ROUTE_CODE } });
  await prisma.vehicle.deleteMany({ where: { plateNumber: TEST_PLATE } });
  const emp = await prisma.employee.findUnique({ where: { email: TEST_EMP_EMAIL }, select: { id: true } });
  if (emp) await prisma.employee.delete({ where: { id: emp.id } });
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

    // Log location & boarding
    const locRes = await request(app)
      .post(`/api/school-transport/trips/${tripId}/location`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ latitude: 34.6350, longitude: 45.3280, speed: 38 });
    expect(locRes.status).toBe(201);

    const boardRes = await request(app)
      .post(`/api/school-transport/trips/${tripId}/boarding`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ studentId: studentRes.body.id, eventType: 'BOARDED' });
    expect(boardRes.status).toBe(201);

    // End trip
    const endRes = await request(app)
      .post(`/api/school-transport/trips/${tripId}/end`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ endLat: 34.6400, endLng: 45.3320 });
    expect(endRes.status).toBe(200);
    expect(endRes.body.status).toBe('COMPLETED');
    expect(endRes.body.distanceKm).toBeGreaterThan(0);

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
    expect(histRes.body.trips[0].locationLogs.length).toBe(2);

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
});
