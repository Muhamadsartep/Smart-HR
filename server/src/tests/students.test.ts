import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config();

import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../app.js';
import prisma from '../prisma.js';
import { ensureSchoolTransportSchema } from '../lib/ensureSchoolTransport.js';
import { ensureStudentsSchema } from '../lib/ensureStudents.js';

const TEST_ROUTE_CODE = '__TEST_STU_R01__';
const TEST_ADMIN_EMAIL = 'students.admin.test@gmc-kalar.invalid';
const TEST_DRIVER_EMAIL = 'students.driver.test@gmc-kalar.invalid';
const csrfToken = 'test-csrf-stu-123';

let adminToken = '';
let driverToken = '';
let testRouteId = '';
let testStopId = '';
let testClassId = '';
let testStudentId = '';

const JWT_SECRET =
  process.env.JWT_SECRET ||
  '821621a10b0299e64a1495d47159037c10608452f40347047dd7bdf8cc065a583a4db8d04727444d904070503238be97621f5141ec753535783d758461b70e3c';

async function cleanup() {
  if (testStudentId) {
    await prisma.studentPassenger.deleteMany({ where: { studentId: testStudentId } });
    await prisma.student.deleteMany({ where: { id: testStudentId } });
  }
  await prisma.student.deleteMany({ where: { studentCode: '__TEST_STU_001__' } });
  await prisma.schoolClass.deleteMany({ where: { academicYear: '__2099-TEST__' } });
  await prisma.schoolRoute.deleteMany({ where: { code: TEST_ROUTE_CODE } });
  for (const em of [TEST_ADMIN_EMAIL, TEST_DRIVER_EMAIL]) {
    const emp = await prisma.employee.findUnique({ where: { email: em }, select: { id: true } });
    if (emp) await prisma.employee.delete({ where: { id: emp.id } });
  }
  await prisma.department.deleteMany({ where: { code: '__TEST_STU_DEPT__' } });
}

describe('Students, Classes & Tuition Installments API', () => {
  beforeAll(async () => {
    await ensureSchoolTransportSchema();
    await ensureStudentsSchema();
    await cleanup();

    const dept = await prisma.department.create({
      data: { name: 'Students Test Dept', code: '__TEST_STU_DEPT__' },
      select: { id: true },
    });

    const adminRole = await prisma.role.upsert({
      where: { name: 'SUPER_ADMIN' },
      update: {},
      create: { name: 'SUPER_ADMIN', isTenantAdmin: true, permissions: ['*'] },
      select: { id: true, name: true },
    });

    const driverRole = await prisma.role.upsert({
      where: { name: 'DRIVER' },
      update: {},
      create: { name: 'DRIVER', isTenantAdmin: false, permissions: ['page:school-transport'] },
      select: { id: true, name: true },
    });

    const adminEmp = await prisma.employee.create({
      data: {
        employeeId: '__TEST_STU_ADM__',
        firstName: 'School',
        lastName: 'Admin',
        email: TEST_ADMIN_EMAIL,
        jobTitle: 'Admin',
        departmentId: dept.id,
        joiningDate: new Date('2026-01-01'),
        roleId: adminRole.id,
        passwordHash: 'test_hash',
        isActive: true,
      },
      select: { id: true, email: true, firstName: true, lastName: true, departmentId: true },
    });

    const driverEmp = await prisma.employee.create({
      data: {
        employeeId: '__TEST_STU_DRV__',
        firstName: 'Bus',
        lastName: 'Driver',
        email: TEST_DRIVER_EMAIL,
        jobTitle: 'Driver',
        departmentId: dept.id,
        joiningDate: new Date('2026-01-01'),
        roleId: driverRole.id,
        passwordHash: 'test_hash',
        isActive: true,
      },
      select: { id: true, email: true, firstName: true, lastName: true, departmentId: true },
    });

    adminToken = jwt.sign(
      {
        sub: adminEmp.id,
        email: adminEmp.email,
        name: 'School Admin',
        roleName: adminRole.name,
        roleId: adminRole.id,
        isTenantAdmin: true,
        isPlatformAdmin: false,
        departmentId: adminEmp.departmentId,
      },
      JWT_SECRET,
      { expiresIn: '24h' },
    );

    driverToken = jwt.sign(
      {
        sub: driverEmp.id,
        email: driverEmp.email,
        name: 'Bus Driver',
        roleName: 'DRIVER',
        roleId: driverRole.id,
        isTenantAdmin: false,
        isPlatformAdmin: false,
        departmentId: driverEmp.departmentId,
        permissions: ['page:school-transport'],
        customPermissions: {},
      },
      JWT_SECRET,
      { expiresIn: '24h' },
    );

    const route = await prisma.schoolRoute.create({
      data: { name: 'Students Sync Route', code: TEST_ROUTE_CODE },
      select: { id: true },
    });
    testRouteId = route.id;

    const stop = await prisma.busStop.create({
      data: { routeId: testRouteId, name: 'Stop One', latitude: 34.62, longitude: 45.32, orderIndex: 1 },
      select: { id: true },
    });
    testStopId = stop.id;
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('blocks DRIVER role with 403 on all /api/students endpoints', async () => {
    for (const ep of ['/api/students', '/api/students/classes', '/api/students/finance/summary']) {
      const r = await request(app).get(ep).set('Authorization', `Bearer ${driverToken}`);
      expect(r.status).toBe(403);
    }
  });

  it('creates class, counts assigned students, and blocks deleting non-empty class', async () => {
    const clsRes = await request(app)
      .post('/api/students/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'پۆلی ١',
        section: 'A',
        academicYear: '__2099-TEST__',
        capacity: 25,
        homeroomTeacher: 'Mamosta Ahmad',
      });
    expect(clsRes.status).toBe(201);
    testClassId = clsRes.body.id;

    const stuRes = await request(app)
      .post('/api/students')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({
        studentCode: '__TEST_STU_001__',
        fullName: 'Sara Karim',
        classId: testClassId,
        guardianName: 'Karim Ali',
        guardianPhone: '07701112233',
        routeId: testRouteId,
        stopId: testStopId,
      });
    expect(stuRes.status).toBe(201);
    testStudentId = stuRes.body.id;

    // Verify automatic sync to StudentPassenger
    const passenger = await prisma.studentPassenger.findUnique({ where: { studentId: testStudentId } });
    expect(passenger).toBeTruthy();
    expect(passenger?.routeId).toBe(testRouteId);
    expect(passenger?.stopId).toBe(testStopId);
    expect(passenger?.studentName).toBe('Sara Karim');

    // Verify class count = 1
    const classesList = await request(app)
      .get('/api/students/classes?academicYear=__2099-TEST__')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(classesList.status).toBe(200);
    const createdCls = classesList.body.find((c: any) => c.id === testClassId);
    expect(createdCls.totalStudents).toBe(1);

    // Deleting non-empty class must return 409
    const delCls = await request(app)
      .delete(`/api/students/classes/${testClassId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(delCls.status).toBe(409);
  });

  it('generates exact fee plan installments, supports partial/full pay, and rejects overpayment', async () => {
    const planRes = await request(app)
      .post(`/api/students/${testStudentId}/fee-plan`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({
        academicYear: '__2099-TEST__',
        tuitionAmount: 1000,
        transportFee: 200,
        discountAmount: 200,
        installmentCount: 3,
        firstDueDate: new Date(Date.now() + 7 * 86400_000).toISOString(),
      });
    expect(planRes.status).toBe(201);
    expect(planRes.body.feePlan.netTotal).toBe(1000);
    expect(planRes.body.installments.length).toBe(3);

    const sum = planRes.body.installments.reduce((acc: number, i: any) => acc + i.amount, 0);
    expect(Number(sum.toFixed(2))).toBe(1000);

    const firstInst = planRes.body.installments[0];

    // Partial payment
    const partialRes = await request(app)
      .post(`/api/students/installments/${firstInst.id}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ amount: 100, paymentMethod: 'CASH', receiptNumber: 'RCP-001' });
    expect(partialRes.status).toBe(201);
    expect(partialRes.body.installment.status).toBe('PARTIAL');
    expect(partialRes.body.installment.paidAmount).toBe(100);

    // Overpayment rejected
    const overRes = await request(app)
      .post(`/api/students/installments/${firstInst.id}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ amount: 9999, paymentMethod: 'CASH' });
    expect(overRes.status).toBe(400);

    // Full remaining payment completes installment
    const rem = Number((firstInst.amount - 100).toFixed(2));
    const fullRes = await request(app)
      .post(`/api/students/installments/${firstInst.id}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ amount: rem, paymentMethod: 'TRANSFER', receiptNumber: 'RCP-002' });
    expect(fullRes.status).toBe(201);
    expect(fullRes.body.installment.status).toBe('PAID');
    expect(fullRes.body.installment.remaining).toBe(0);
  });

  it('removes StudentPassenger cleanly when bus route is cleared on student update', async () => {
    const updRes = await request(app)
      .put(`/api/students/${testStudentId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken)
      .send({ routeId: null, stopId: null });
    expect(updRes.status).toBe(200);
    const passenger = await prisma.studentPassenger.findUnique({ where: { studentId: testStudentId } });
    expect(passenger).toBeNull();
  });
});
