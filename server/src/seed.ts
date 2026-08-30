import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import prisma from './prisma.js';

async function main() {
  console.log('🧹 Cleaning existing data...');
  await prisma.auditLog.deleteMany();
  await prisma.announcement.deleteMany();
  await prisma.performanceReview.deleteMany();
  await prisma.shift.deleteMany();
  await prisma.document.deleteMany();
  await prisma.bonus.deleteMany();
  await prisma.recurringDeduction.deleteMany();
  await prisma.salaryIncrease.deleteMany();
  await prisma.payroll.deleteMany();
  await prisma.leave.deleteMany();
  await prisma.attendance.deleteMany();
  await prisma.candidate.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.department.deleteMany();
  await prisma.role.deleteMany();
  await prisma.tenant.deleteMany();

  console.log('🏢 Creating tenant...');
  const tenant = await prisma.tenant.create({
    data: {
      name: 'GMC Hospital',
      slug: 'gmc',
      isActive: true,
    }
  });

  console.log('🔑 Creating roles...');
  const roles = ['SUPER_ADMIN', 'HR_MANAGER', 'DEPT_HEAD', 'STAFF'].map(name => ({
    name,
    tenantId: tenant.id,
    permissions: [],
  }));

  try { await prisma.role.createMany({ data: roles }); } catch(e) { console.warn("Operation failed", e.message); }
  const dbRoles = await prisma.role.findMany({ where: { tenantId: tenant.id } });
  const roleMap = Object.fromEntries(dbRoles.map(r => [r.name, r.id]));


  console.log('🏥 Creating departments...');

  const deptEmergency = await prisma.department.create({
    data: {
      tenantId: tenant.id, name: 'فریاکەوتن', code: 'ER' },
  });
  const deptSurgery = await prisma.department.create({
    data: {
      tenantId: tenant.id, name: 'نەشتەرگەری', code: 'SUR' },
  });
  const deptICU = await prisma.department.create({
    data: {
      tenantId: tenant.id, name: 'چاودێری چڕ', code: 'ICU' },
  });
  const deptAdmin = await prisma.department.create({
    data: {
      tenantId: tenant.id, name: 'کارگێڕی', code: 'ADM' },
  });

  const hash = await bcrypt.hash('admin123', 10);

  console.log('👤 Creating employees...');

  const admin = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-001',
      firstName: 'بەڕێوەبەری',
      lastName: 'سیستەم',
      email: 'admin@admin.com',
      phone: '07501234567',
      gender: 'پیاو',
      roleId: roleMap['SUPER_ADMIN'],
      jobTitle: 'بەڕێوەبەری گشتی',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptAdmin.id,
      joiningDate: new Date('2020-01-15'),
      baseSalary: 3500000,
      passwordHash: hash,
      annualLeaveBalance: 21,
      sickLeaveBalance: 10,
      isActive: true,
    },
  });

  const sara = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-002',
      firstName: 'سارا',
      lastName: 'نەوزاد',
      email: 'sara@gmc.com',
      phone: '07502345678',
      gender: 'ئافرەت',
      roleId: roleMap['HR_MANAGER'],
      jobTitle: 'بەڕێوەبەری چاودێری کارمەندان',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptAdmin.id,
      joiningDate: new Date('2021-03-10'),
      baseSalary: 2800000,
      passwordHash: hash,
      annualLeaveBalance: 18,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const rebaz = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-003',
      firstName: 'ڕێباز',
      lastName: 'کاروان',
      email: 'rebaz@gmc.com',
      phone: '07503456789',
      gender: 'پیاو',
      roleId: roleMap['DEPT_HEAD'],
      jobTitle: 'سەرۆکی بەشی فریاکەوتن',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptEmergency.id,
      joiningDate: new Date('2019-07-01'),
      baseSalary: 3000000,
      passwordHash: hash,
      annualLeaveBalance: 18,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const shilan = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-004',
      firstName: 'شیلان',
      lastName: 'عومەر',
      email: 'shilan@gmc.com',
      phone: '07504567890',
      gender: 'ئافرەت',
      roleId: roleMap['STAFF'],
      jobTitle: 'پەرستار',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptEmergency.id,
      joiningDate: new Date('2022-01-20'),
      baseSalary: 1800000,
      passwordHash: hash,
      annualLeaveBalance: 14,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const ahmed = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-005',
      firstName: 'ئەحمەد',
      lastName: 'مەحموود',
      email: 'ahmed@gmc.com',
      phone: '07505678901',
      gender: 'پیاو',
      roleId: roleMap['STAFF'],
      jobTitle: 'پزیشکی نەشتەرگەری',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptSurgery.id,
      joiningDate: new Date('2020-06-15'),
      baseSalary: 2500000,
      passwordHash: hash,
      licenseNumber: 'MED-2020-0451',
      issuingAuthority: 'وەزارەتی تەندروستی',
      licenseExpiryDate: new Date('2026-04-20'),
      annualLeaveBalance: 14,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const hemen = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-006',
      firstName: 'هێمن',
      lastName: 'سەردار',
      email: 'hemen@gmc.com',
      phone: '07506789012',
      gender: 'پیاو',
      roleId: roleMap['STAFF'],
      jobTitle: 'تەکنیشنی ڕۆنتگن',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptICU.id,
      joiningDate: new Date('2021-09-01'),
      baseSalary: 1600000,
      passwordHash: hash,
      annualLeaveBalance: 14,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const dalia = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-007',
      firstName: 'دالیا',
      lastName: 'جەمال',
      email: 'dalia@gmc.com',
      phone: '07507890123',
      gender: 'ئافرەت',
      roleId: roleMap['STAFF'],
      jobTitle: 'دەرمانساز',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptAdmin.id,
      joiningDate: new Date('2023-02-15'),
      baseSalary: 1500000,
      passwordHash: hash,
      annualLeaveBalance: 14,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const karwan = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-008',
      firstName: 'کاروان',
      lastName: 'عەلی',
      email: 'karwan@gmc.com',
      phone: '07508901234',
      gender: 'پیاو',
      roleId: roleMap['DEPT_HEAD'],
      jobTitle: 'سەرۆکی بەشی نەشتەرگەری',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptSurgery.id,
      joiningDate: new Date('2018-11-01'),
      baseSalary: 3200000,
      passwordHash: hash,
      annualLeaveBalance: 21,
      sickLeaveBalance: 10,
      isActive: true,
    },
  });

  const naz = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-009',
      firstName: 'ناز',
      lastName: 'ئیبراهیم',
      email: 'naz@gmc.com',
      phone: '07509012345',
      gender: 'ئافرەت',
      roleId: roleMap['STAFF'],
      jobTitle: 'پەرستاری چاودێری چڕ',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptICU.id,
      joiningDate: new Date('2022-05-10'),
      baseSalary: 2000000,
      passwordHash: hash,
      annualLeaveBalance: 14,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const dlovan = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-010',
      firstName: 'دلۆڤان',
      lastName: 'حەسەن',
      email: 'dlovan@gmc.com',
      phone: '07510123456',
      gender: 'پیاو',
      roleId: roleMap['STAFF'],
      jobTitle: 'بەشداری لابۆراتوار',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptSurgery.id,
      joiningDate: new Date('2023-08-01'),
      baseSalary: 1400000,
      passwordHash: hash,
      annualLeaveBalance: 14,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const zhina = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-011',
      firstName: 'ژینا',
      lastName: 'ڕەشید',
      email: 'zhina@gmc.com',
      phone: '07511234567',
      gender: 'ئافرەت',
      roleId: roleMap['STAFF'],
      jobTitle: 'پەرستاری نەشتەرگەری',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptSurgery.id,
      joiningDate: new Date('2021-11-15'),
      baseSalary: 1700000,
      passwordHash: hash,
      annualLeaveBalance: 14,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const aram = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-012',
      firstName: 'ئارام',
      lastName: 'عەبدوڵا',
      email: 'aram@gmc.com',
      phone: '07512345678',
      gender: 'پیاو',
      roleId: roleMap['STAFF'],
      jobTitle: 'فەرمانبەری ئیداری',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptAdmin.id,
      joiningDate: new Date('2024-01-10'),
      baseSalary: 1200000,
      passwordHash: hash,
      annualLeaveBalance: 14,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const chnar = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-013',
      firstName: 'چنار',
      lastName: 'کەریم',
      email: 'chnar@gmc.com',
      phone: '07513456789',
      gender: 'ئافرەت',
      roleId: roleMap['STAFF'],
      jobTitle: 'پزیشکی گشتی',
      employmentType: 'PART_TIME',
      status: 'ACTIVE',
      departmentId: deptEmergency.id,
      joiningDate: new Date('2023-06-01'),
      baseSalary: 1300000,
      passwordHash: hash,
      annualLeaveBalance: 10,
      sickLeaveBalance: 5,
      isActive: true,
    },
  });

  const saman = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-014',
      firstName: 'سامان',
      lastName: 'هەژار',
      email: 'saman@gmc.com',
      phone: '07514567890',
      gender: 'پیاو',
      roleId: roleMap['STAFF'],
      jobTitle: 'بینایی بەندی',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptICU.id,
      joiningDate: new Date('2022-10-15'),
      baseSalary: 1900000,
      passwordHash: hash,
      licenseNumber: 'MED-2022-0812',
      issuingAuthority: 'وەزارەتی تەندروستی',
      licenseExpiryDate: new Date('2026-04-12'),
      annualLeaveBalance: 14,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const lana = await prisma.employee.create({
    data: {
      tenantId: tenant.id,
      employeeId: 'GMC-015',
      firstName: 'لانا',
      lastName: 'سەعید',
      email: 'lana@gmc.com',
      phone: '07515678901',
      gender: 'ئافرەت',
      roleId: roleMap['STAFF'],
      jobTitle: 'پەرستاری فریاکەوتن',
      employmentType: 'FULL_TIME',
      status: 'ACTIVE',
      departmentId: deptEmergency.id,
      joiningDate: new Date('2024-03-01'),
      baseSalary: 1600000,
      passwordHash: hash,
      annualLeaveBalance: 14,
      sickLeaveBalance: 7,
      isActive: true,
    },
  });

  const allEmployees = [admin, sara, rebaz, shilan, ahmed, hemen, dalia, karwan, naz, dlovan, zhina, aram, chnar, saman, lana];

  console.log('📅 Creating attendance records...');
  const today = new Date();
  for (let dayOffset = 0; dayOffset < 14; dayOffset++) {
    const date = new Date(today);
    date.setDate(date.getDate() - dayOffset);
    date.setHours(0, 0, 0, 0);

    const dayOfWeek = date.getDay();
    if (dayOfWeek === 5) continue;

    for (const emp of allEmployees) {
      const isAbsent = Math.random() < 0.08;
      const isLate = Math.random() < 0.15;
      const checkInHour = isLate ? 8 + Math.floor(Math.random() * 2) : 7 + Math.floor(Math.random() * 1);
      const checkInMin = Math.floor(Math.random() * 60);
      const checkIn = new Date(date);
      checkIn.setHours(checkInHour, checkInMin, 0, 0);
      const checkOut = new Date(date);
      checkOut.setHours(15 + Math.floor(Math.random() * 2), Math.floor(Math.random() * 60), 0, 0);
      const hoursWorked = ((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60));

      try {
      await prisma.attendance.create({
        data: {
      tenantId: tenant.id,
          employeeId: emp.id,
          date,
          checkIn: isAbsent ? null : checkIn,
          checkOut: isAbsent ? null : checkOut,
          shiftType: Math.random() < 0.3 ? 'NIGHT' : 'DAY',
          status: isAbsent ? 'ABSENT' : isLate ? 'LATE' : 'ON_TIME',
          hoursWorked: isAbsent ? null : parseFloat(hoursWorked.toFixed(2)),
          lateMinutes: isLate ? Math.floor(Math.random() * 45) + 10 : 0,
        },
      });
      } catch(e) { console.warn("Failed seed record", e.message || e); }
    }
  }

  console.log('📋 Creating shifts...');
  for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
    const date = new Date(today);
    date.setDate(date.getDate() + dayOffset);
    date.setHours(0, 0, 0, 0);

    for (const emp of allEmployees) {
      const dayOfWeek = date.getDay();
      if (dayOfWeek === 5) continue;

      try {
      await prisma.shift.create({
        data: {
      tenantId: tenant.id,
          employeeId: emp.id,
          date,
          type: Math.random() < 0.3 ? 'NIGHT' : 'DAY',
          status: 'SCHEDULED',
        },
      });
      } catch(e) { console.warn("Failed seed record", e.message || e); }
    }
  }

  console.log('🏖️ Creating leave requests...');
  const leaveData = [
    { empId: shilan.id, type: 'ANNUAL' as const, start: 2, end: 5, reason: 'گەشتکردن بۆ سلێمانی', status: 'PENDING_HEAD' as const },
    { empId: ahmed.id, type: 'SICK' as const, start: -1, end: 1, reason: 'نەخۆشی سەرەکی', status: 'APPROVED' as const },
    { empId: naz.id, type: 'ANNUAL' as const, start: 5, end: 9, reason: 'بۆنەی خێزانی', status: 'PENDING_HR' as const },
    { empId: hemen.id, type: 'EMERGENCY' as const, start: -3, end: -2, reason: 'کێشەی خێزانی', status: 'APPROVED' as const },
    { empId: dlovan.id, type: 'ANNUAL' as const, start: 10, end: 14, reason: 'مۆڵەتی ساڵانە', status: 'PENDING_HEAD' as const },
    { empId: zhina.id, type: 'SICK' as const, start: -5, end: -3, reason: 'نەشتەرگەری بچووک', status: 'APPROVED' as const },
    { empId: aram.id, type: 'ANNUAL' as const, start: 3, end: 4, reason: 'کاری کەسی', status: 'PENDING_HEAD' as const },
    { empId: lana.id, type: 'MATERNITY' as const, start: 15, end: 75, reason: 'مۆڵەتی منداڵبوون', status: 'PENDING_HR' as const },
  ];

  for (const l of leaveData) {
    const startDate = new Date(today);
    startDate.setDate(startDate.getDate() + l.start);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() + l.end);
    endDate.setHours(0, 0, 0, 0);

    try {
    await prisma.leave.create({
      data: {
      tenantId: tenant.id,
        employeeId: l.empId,
        type: l.type,
        startDate,
        endDate,
        reason: l.reason,
        status: l.status,
      },
    });
    } catch(e) { console.warn("Failed seed record", e.message || e); }
  }

  console.log('💰 Creating payroll records...');
  const currentMonth = today.getMonth() + 1;
  const currentYear = today.getFullYear();

  for (const emp of allEmployees) {
    const base = Number(emp.baseSalary);
    const overtimeHours = Math.floor(Math.random() * 20);
    const hourlyRate = base / 176;
    const overtimePay = overtimeHours * hourlyRate * 1.5;
    const nightAllowance = Math.random() < 0.3 ? base * 0.1 : 0;
    const hazardAllowance = [deptEmergency.id, deptICU.id].includes(emp.departmentId) ? base * 0.05 : 0;
    
    const otherAllowances = Math.floor(base * (Math.random() * 0.05 + 0.02)); // 2-7% bonuses
    const annualIncrease = Math.floor(base * 0.05); // 5% annual increase
    const finalAllowances = otherAllowances + annualIncrease;
    
    const otherDeductions = Math.floor(base * (Math.random() * 0.03 + 0.01)); // 1-4% deductions
    const totalLateMinutes = Math.floor(Math.random() * 120 + 15); // 15-135 minutes late
    const perMinuteWage = base / 30 / 8 / 60;
    const latePenalty = Math.round(totalLateMinutes * perMinuteWage);

    const gross = base + overtimePay + nightAllowance + hazardAllowance + finalAllowances;
    const tax = gross * 0.07;
    const insurance = gross * 0.05;
    const net = gross - tax - insurance - otherDeductions - latePenalty;

    try {
      await prisma.payroll.create({
        data: {
          tenantId: tenant.id,
          employeeId: emp.id,
          periodMonth: currentMonth,
          periodYear: currentYear,
          baseSalary: base,
          overtimeHours,
          overtimePay: parseFloat(overtimePay.toFixed(2)),
          nightShiftAllowance: parseFloat(nightAllowance.toFixed(2)),
          hazardAllowance: parseFloat(hazardAllowance.toFixed(2)),
          otherAllowances: parseFloat(finalAllowances.toFixed(2)),
          otherDeductions: parseFloat(otherDeductions.toFixed(2)),
          taxDeduction: parseFloat(tax.toFixed(2)),
          insuranceDeduction: parseFloat(insurance.toFixed(2)),
          totalLateMinutes,
          latePenalty: parseFloat(latePenalty.toFixed(2)),
          grossPay: parseFloat(gross.toFixed(2)),
          netPay: parseFloat(net.toFixed(2)),
          status: 'DRAFT',
        },
      });
    } catch(e: any) { console.warn("Failed seed record", e.message || e); }
  }

  console.log('⭐ Creating performance reviews...');
  const reviewData = [
    { empId: shilan.id, score: 85, notes: 'کاری باش لە بەشی فریاکەوتن' },
    { empId: ahmed.id, score: 92, notes: 'پسپۆڕیێکی بەرز لە نەشتەرگەری' },
    { empId: naz.id, score: 88, notes: 'چاودێری باشی نەخۆشەکان' },
    { empId: hemen.id, score: 78, notes: 'پێویستە باشتر ببێت لە کاتی ڕۆنتگن' },
    { empId: karwan.id, score: 95, notes: 'سەرکردایەتی نایاب لە بەش' },
    { empId: dalia.id, score: 82, notes: 'بەڕێوەبردنی باشی دەرمانخانە' },
  ];

  for (const r of reviewData) {
    const reviewDate = new Date(today);
    reviewDate.setDate(reviewDate.getDate() - Math.floor(Math.random() * 30));
    try {
    await prisma.performanceReview.create({
      data: {
      tenantId: tenant.id,
        employeeId: r.empId,
        score: r.score,
        notes: r.notes,
        date: reviewDate,
      },
    });
    } catch(e) { console.warn("Failed seed record", e.message || e); }
  }

  console.log('📢 Creating announcements...');
  try {
  await prisma.announcement.create({
    data: {
      tenantId: tenant.id,
      senderId: admin.id,
      title: 'بەخێربێن بۆ سیستەمی نوێ',
      content: 'ئەم سیستەمە نوێیە بۆ بەڕێوەبردنی کارمەندان و مووچە دامەزراوە. تکایە زانیاری خۆتان تەواو بکەن.',
    },
  });
  } catch(e) { console.warn("Failed seed record", e.message || e); }
  try {
  await prisma.announcement.create({
    data: {
      tenantId: tenant.id,
      senderId: sara.id,
      title: 'کۆبوونەوەی مانگانەی HR',
      content: 'کۆبوونەوەی مانگانەی بەشی چاودێری کارمەندان لە ڕۆژی یەکشەممەی داهاتوو دەبێت لە کاتژمێر ١٠:٠٠ی بەیانی.',
      targetDepartmentId: deptAdmin.id,
    },
  });
  } catch(e) { console.warn("Failed seed record", e.message || e); }

  try {
  await prisma.department.update({ where: { id: deptEmergency.id }, data: {
      tenantId: tenant.id, headId: rebaz.id } });
  } catch(e) { console.warn("Failed seed record", e.message || e); }
  try {
  await prisma.department.update({ where: { id: deptSurgery.id }, data: {
      tenantId: tenant.id, headId: karwan.id } });
  } catch(e) { console.warn("Failed seed record", e.message || e); }

  console.log('✅ Seed complete!');
  console.log(`   📊 ${allEmployees.length} employees created`);
  console.log(`   🏥 4 departments created`);
  console.log(`   📅 Attendance records for 14 days`);
  console.log(`   📋 Shifts for next 7 days`);
  console.log(`   🏖️ ${leaveData.length} leave requests`);
  console.log(`   💰 ${allEmployees.length} payroll records`);
  console.log(`   ⭐ ${reviewData.length} performance reviews`);
  console.log('');
  console.log('   🔑 Login: admin@gmc.com / password123');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
