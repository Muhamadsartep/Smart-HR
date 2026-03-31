/**
 * Database seed script - populates initial data
 * Run with: cd server && npx tsx src/seed.ts
 */
import prisma from './prisma';

async function main() {
  console.log('🌱 Seeding database...');

  // Create Departments
  const deptData = [
    { name: 'Cardiology', code: 'CARD' },
    { name: 'Emergency', code: 'ER' },
    { name: 'Pediatrics', code: 'PEDS' },
    { name: 'ICU', code: 'ICU' },
    { name: 'Surgery', code: 'SURG' },
    { name: 'Neurology', code: 'NEURO' },
    { name: 'Pathology', code: 'PATH' },
    { name: 'Administration', code: 'ADMIN' },
  ];

  const departments: Record<string, any> = {};
  for (const d of deptData) {
    const dept = await prisma.department.upsert({
      where: { code: d.code },
      create: d,
      update: {},
    });
    departments[d.code] = dept;
    console.log(`  ✓ Department: ${dept.name}`);
  }

  // Create Employees
  const employeeData = [
    {
      employeeId: 'EMP-001',
      firstName: 'Sarah', lastName: 'Jenkins',
      email: 'sarah.jenkins@hospital.org',
      phone: '+1 (555) 234-8901',
      gender: 'female',
      role: 'HR_MANAGER' as const,
      jobTitle: 'Chief of Surgery',
      employmentType: 'FULL_TIME' as const,
      status: 'ACTIVE' as const,
      departmentCode: 'SURG',
      joiningDate: new Date('2020-03-01'),
      baseSalary: 18500,
      experience: 12,
    },
    {
      employeeId: 'EMP-002',
      firstName: 'Mark', lastName: 'Wilson',
      email: 'mark.wilson@hospital.org',
      phone: '+1 (555) 345-6789',
      gender: 'male',
      role: 'STAFF' as const,
      jobTitle: 'ER Nurse',
      employmentType: 'FULL_TIME' as const,
      status: 'ACTIVE' as const,
      departmentCode: 'ER',
      joiningDate: new Date('2021-08-15'),
      baseSalary: 7200,
      experience: 4,
    },
    {
      employeeId: 'EMP-003',
      firstName: 'Emily', lastName: 'Chen',
      email: 'emily.chen@hospital.org',
      phone: '+1 (555) 456-7890',
      gender: 'female',
      role: 'STAFF' as const,
      jobTitle: 'Pediatrician',
      employmentType: 'FULL_TIME' as const,
      status: 'ACTIVE' as const,
      departmentCode: 'PEDS',
      joiningDate: new Date('2019-05-01'),
      baseSalary: 14000,
      experience: 8,
    },
    {
      employeeId: 'EMP-004',
      firstName: 'James', lastName: 'Rodriguez',
      email: 'james.rodriguez@hospital.org',
      phone: '+1 (555) 567-8901',
      gender: 'male',
      role: 'STAFF' as const,
      jobTitle: 'ICU Technician',
      employmentType: 'FULL_TIME' as const,
      status: 'ACTIVE' as const,
      departmentCode: 'ICU',
      joiningDate: new Date('2022-01-10'),
      baseSalary: 6500,
      experience: 3,
    },
    {
      employeeId: 'EMP-005',
      firstName: 'Anita', lastName: 'Patel',
      email: 'anita.patel@hospital.org',
      phone: '+1 (555) 678-9012',
      gender: 'female',
      role: 'STAFF' as const,
      jobTitle: 'Anesthesiologist',
      employmentType: 'FULL_TIME' as const,
      status: 'ACTIVE' as const,
      departmentCode: 'SURG',
      joiningDate: new Date('2018-11-20'),
      baseSalary: 16000,
      experience: 10,
    },
    {
      employeeId: 'EMP-006',
      firstName: 'Alex', lastName: 'Rivera',
      email: 'admin@medicore.com',
      phone: '+1 (555) 789-0123',
      gender: 'male',
      role: 'SUPER_ADMIN' as const,
      jobTitle: 'System Administrator',
      employmentType: 'FULL_TIME' as const,
      status: 'ACTIVE' as const,
      departmentCode: 'ADMIN',
      joiningDate: new Date('2017-01-01'),
      baseSalary: 12000,
      experience: 9,
    },
    {
      employeeId: 'EMP-007',
      firstName: 'Dr. James', lastName: 'Lee',
      email: 'james.lee@medicore.com',
      phone: '+1 (555) 890-1234',
      gender: 'male',
      role: 'DEPT_HEAD' as const,
      jobTitle: 'Head of Cardiology',
      employmentType: 'FULL_TIME' as const,
      status: 'ACTIVE' as const,
      departmentCode: 'CARD',
      joiningDate: new Date('2015-06-15'),
      baseSalary: 20000,
      experience: 15,
    },
    {
      employeeId: 'EMP-008',
      firstName: 'Linda', lastName: 'Kim',
      email: 'linda.kim@hospital.org',
      phone: '+1 (555) 901-2345',
      gender: 'female',
      role: 'STAFF' as const,
      jobTitle: 'Neurosurgeon',
      employmentType: 'FULL_TIME' as const,
      status: 'ACTIVE' as const,
      departmentCode: 'NEURO',
      joiningDate: new Date('2016-09-01'),
      baseSalary: 22000,
      experience: 15,
    },
  ];

  const employees: Record<string, any> = {};
  for (const e of employeeData) {
    const { departmentCode, ...data } = e;
    const emp = await prisma.employee.upsert({
      where: { employeeId: data.employeeId },
      create: { ...data, departmentId: departments[departmentCode].id },
      update: {},
    });
    employees[data.employeeId] = emp;
    console.log(`  ✓ Employee: ${emp.firstName} ${emp.lastName}`);
  }

  // Create some attendance records for the past week
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let daysAgo = 6; daysAgo >= 0; daysAgo--) {
    const date = new Date(today);
    date.setDate(date.getDate() - daysAgo);

    // Skip weekends
    const dayOfWeek = date.getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) continue;

    for (const emp of Object.values(employees)) {
      const existing = await prisma.attendance.findUnique({
        where: { employeeId_date: { employeeId: emp.id, date } }
      });
      if (existing) continue;

      // Random arrival between 7:50 and 8:20
      const checkIn = new Date(date);
      const minuteOffset = Math.floor(Math.random() * 30) - 10;
      checkIn.setHours(8, minuteOffset, 0, 0);

      const shiftType = emp.jobTitle.toLowerCase().includes('night') ? 'NIGHT' : 'DAY';
      const expectedHours = shiftType === 'NIGHT' ? 10 : 8;
      const breakMinutes = shiftType === 'NIGHT' ? 60 : 0;

      const checkOut = new Date(checkIn);
      checkOut.setHours(checkIn.getHours() + expectedHours, checkIn.getMinutes(), 0, 0);

      const rawHours = (checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60);
      const hoursWorked = Math.max(0, rawHours - breakMinutes / 60);

      const lateMs = checkIn.getTime() - new Date(date.getTime() + 8 * 3600000).getTime();
      const lateMinutes = Math.max(0, Math.floor(lateMs / 60000));
      const status = lateMinutes > 10 ? 'LATE' : 'ON_TIME';

      await prisma.attendance.create({
        data: {
          employeeId: emp.id,
          date,
          checkIn,
          checkOut,
          shiftType,
          status,
          hoursWorked,
          lateMinutes,
          breakMinutes,
        }
      });
    }
  }
  console.log('  ✓ Attendance records created');

  // Create some leave requests
  const leaveData = [
    { empId: 'EMP-002', type: 'ANNUAL' as const, startDate: new Date('2026-04-10'), endDate: new Date('2026-04-15'), reason: 'Family vacation', status: 'PENDING_HEAD' as const },
    { empId: 'EMP-003', type: 'SICK' as const, startDate: new Date('2026-03-20'), endDate: new Date('2026-03-21'), reason: 'Flu', status: 'APPROVED' as const },
    { empId: 'EMP-004', type: 'EMERGENCY' as const, startDate: new Date('2026-04-01'), endDate: new Date('2026-04-02'), reason: 'Family emergency', status: 'PENDING_HR' as const },
  ];

  for (const l of leaveData) {
    const emp = employees[l.empId];
    if (!emp) continue;
    const { empId, ...data } = l;
    await prisma.leave.upsert({
      where: { id: `seed-leave-${empId}-${data.type}` },
      create: { id: `seed-leave-${empId}-${data.type}`, employeeId: emp.id, ...data },
      update: {},
    }).catch(() => {
      // ignore duplicate id error, just create without custom id
      return prisma.leave.create({ data: { employeeId: emp.id, ...data } }).catch(() => {});
    });
  }
  console.log('  ✓ Leave requests created');

  // Create payroll for current month
  const now = new Date();
  const periodMonth = now.getMonth() + 1;
  const periodYear = now.getFullYear();

  const { calculatePayroll, departmentGetsHazardPay } = await import('./businessLogic');
  
  for (const emp of Object.values(employees)) {
    const fullEmp = await prisma.employee.findUnique({
      where: { id: emp.id },
      include: { department: true }
    });
    if (!fullEmp) continue;

    const baseSalary = Number(fullEmp.baseSalary);
    const includeHazardPay = departmentGetsHazardPay(fullEmp.department.name);
    const calc = calculatePayroll({ baseSalary, overtimeHours: Math.random() * 10, nightShiftDays: 3, includeHazardPay });

    await prisma.payroll.upsert({
      where: { employeeId_periodMonth_periodYear: { employeeId: emp.id, periodMonth, periodYear } },
      create: {
        employeeId: emp.id, periodMonth, periodYear,
        baseSalary, overtimeHours: 0, ...calc, status: 'READY'
      },
      update: {}
    });
  }
  console.log('  ✓ Payroll records created');

  console.log('\n✅ Seed complete!');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
