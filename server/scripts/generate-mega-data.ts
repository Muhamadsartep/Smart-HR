/**
 * generate-mega-data.ts
 *
 * Generates 5 years of historical HR data for both GMC and Shyaw tenants.
 *
 * Run from the server/ directory:
 *   npx tsx scripts/generate-mega-data.ts
 */

import { PrismaClient, AttendanceStatus, LeaveType, LeaveStatus, PayrollStatus, EmploymentType, EmployeeStatus } from '@prisma/client';
import { faker } from '@faker-js/faker';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

const EMPLOYEES_PER_TENANT = 200;
const MONTHS_BACK         = 60;   // 5 years of payroll
const ATTENDANCE_CHUNK    = 2000; // rows per createMany call
const EMPLOYEE_BATCH_SIZE = 20;   // employees processed per attendance loop iteration

const KURDISH_FIRST_MALE = [
  'Soran','Rekawt','Aram','Dashty','Shvan','Kazhaw','Sarko','Kawa','Peshawa','Diyar',
  'Azad','Rawezh','Hawre','Rauf','Sardar','Alan','Niyaz','Dana','Baran','Karwan',
  'Zanko','Rasan','Baxtyar','Saman','Hiwa','Dlshad','Lawan','Karzan','Shaho','Zayar',
  'Tara','Roshna','Barez','Loran','Shkar','Haval','Rewan','Sherwn','Wrya','Siyar',
];

const KURDISH_FIRST_FEMALE = [
  'Shilan','Awat','Snur','Zhian','Pary','Rozhin','Kaya','Donya','Bnar','Hana',
  'Naz','Shno','Rola','Dilnya','Hanar','Shanga','Nwar','Lana','Daman','Shno',
  'Zhino','Runak','Avan','Tara','Lara','Saya','Ranya','Narin','Shene','Hevi',
  'Sherin','Yara','Koma','Dara','Ronya','Gona','Nali','Shilan','Parwin','Rezan',
];

const KURDISH_LAST = [
  'Aziz','Abdulla','Qadir','Rahim','Karim','Hassan','Ahmed','Salih','Rashid','Mahmud',
  'Jalal','Othman','Ibrahim','Mustafa','Ali','Omar','Ismail','Khalid','Hama','Nawzad',
  'Bakr','Mawlud','Fatah','Barzani','Talabani','Salihi','Karkuki','Hawrami','Sulaimani','Babani',
];

const HOSPITAL_JOB_TITLES = [
  'Physician','Specialist Doctor','Resident Doctor','Nurse','Senior Nurse','Charge Nurse',
  'Lab Technician','Radiology Technician','Pharmacist','Pharmacy Technician',
  'Medical Secretary','Ward Clerk','Receptionist','Billing Officer','HR Officer',
  'IT Support Specialist','Maintenance Technician','Security Officer','Cleaner','Driver',
  'Physical Therapist','Nutritionist','Social Worker','Medical Coder','Quality Auditor',
];

const LEAVE_REASONS = [
  'Annual leave','Family emergency','Medical appointment','Personal matter',
  'Sick leave due to flu','Post-surgery recovery','Maternity leave','Paternity support',
  'Urgent travel','Child care responsibility',
];

const BONUS_REASONS = [
  'Outstanding performance','Ramadan bonus','Eid bonus','End-of-year bonus',
  'Exceptional patient care','Project completion award','Long-service recognition',
];

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function rnd(arr: readonly string[]): string {
  return arr[Math.floor(Math.random() * arr.length)];
}

function rndInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function rndBool(trueProbability = 0.5): boolean {
  return Math.random() < trueProbability;
}

/** Returns a Date-only midnight UTC value */
function dateOnly(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** 5-year window: from 5 years ago to yesterday */
function fiveYearRange(): { start: Date; end: Date } {
  const end   = new Date();
  end.setDate(end.getDate() - 1);
  const start = new Date(end);
  start.setFullYear(start.getFullYear() - 5);
  return { start, end };
}

/** Build list of all working day Dates (skipping Fri=5 and Sat=6 in JS getDay) */
function buildWorkingDays(start: Date, end: Date): Date[] {
  const days: Date[] = [];
  const cur = new Date(start);
  while (cur <= end) {
    const dow = cur.getDay(); // 0=Sun … 6=Sat
    // In the Middle-East work week, Fri(5) and Sat(6) are the weekend
    if (dow !== 5 && dow !== 6) {
      days.push(dateOnly(cur));
    }
    cur.setDate(cur.getDate() + 1);
  }
  return days;
}

/** Chunk an array into slices of at most `size` */
function chunk<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

/** 60-month list as { month, year } pairs, newest-first order reversed to oldest→newest */
function buildMonthList(monthsBack: number): { month: number; year: number }[] {
  const result: { month: number; year: number }[] = [];
  const ref = new Date();
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
    result.push({ month: d.getMonth() + 1, year: d.getFullYear() });
  }
  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// Per-tenant seeding logic
// ─────────────────────────────────────────────────────────────────────────────

async function seedTenant(tenantId: string, tenantSlug: string) {
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`[${tenantSlug.toUpperCase()}] Starting data generation...`);
  console.log(`${'─'.repeat(60)}`);

  // ── Fetch existing roles and departments ──────────────────────────────────
  const roles = await prisma.role.findMany({ where: { tenantId } });
  if (roles.length === 0) {
    console.warn(`  ⚠️  No roles found for tenant ${tenantSlug}. Skipping.`);
    return;
  }

  const departments = await prisma.department.findMany({ where: { tenantId } });
  if (departments.length === 0) {
    console.warn(`  ⚠️  No departments found for tenant ${tenantSlug}. Skipping.`);
    return;
  }

  // Pick the "staff" role as default (lowest privilege)
  const staffRole = roles.find(r => r.name.toLowerCase().includes('staff'))
    ?? roles.find(r => r.isDefault)
    ?? roles[roles.length - 1];

  console.log(`  ✓ Roles: ${roles.map(r => r.name).join(', ')}`);
  console.log(`  ✓ Departments (${departments.length}): ${departments.map(d => d.name).join(', ')}`);

  // ── 1. Create 200 employees ───────────────────────────────────────────────
  console.log(`\n  [1/4] Creating ${EMPLOYEES_PER_TENANT} employees...`);

  const passwordHash = await bcrypt.hash('password123', 10);
  const { start: rangeStart } = fiveYearRange();

  // Check how many employees already exist to determine the ID offset
  const existingCount = await prisma.employee.count({ where: { tenantId } });

  const employeeCreateData = Array.from({ length: EMPLOYEES_PER_TENANT }, (_, idx) => {
    const isMale      = rndBool(0.55);
    const firstName   = isMale ? rnd(KURDISH_FIRST_MALE) : rnd(KURDISH_FIRST_FEMALE);
    const lastName    = rnd(KURDISH_LAST);
    const num         = existingCount + idx + 1;
    const empId       = `${tenantSlug.toUpperCase()}-${String(num).padStart(4, '0')}`;
    const email       = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${num}@${tenantSlug}.hospital.iq`;
    const dept        = departments[idx % departments.length];
    const role        = roles[idx % roles.length] ?? staffRole;
    const joiningDate = new Date(
      rangeStart.getTime() + Math.random() * (Date.now() - rangeStart.getTime())
    );
    const baseSalary  = rndInt(600_000, 1_800_000);

    return {
      tenantId,
      employeeId:     empId,
      firstName,
      lastName,
      email,
      phone:          `+9647${rndInt(700_000_000, 799_999_999)}`,
      gender:         isMale ? 'Male' : 'Female',
      roleId:         role.id,
      jobTitle:       HOSPITAL_JOB_TITLES[idx % HOSPITAL_JOB_TITLES.length],
      employmentType: rndBool(0.8) ? EmploymentType.FULL_TIME : (rndBool(0.5) ? EmploymentType.PART_TIME : EmploymentType.CONTRACT),
      status:         rndBool(0.9) ? EmployeeStatus.ACTIVE : EmployeeStatus.ON_LEAVE,
      departmentId:   dept.id,
      joiningDate:    dateOnly(joiningDate),
      baseSalary:     baseSalary,
      experience:     rndInt(0, 20),
      annualLeaveBalance: 14,
      sickLeaveBalance:   7,
      passwordHash,
      isActive: true,
    };
  });

  // Insert employees; skip on unique violations (email collision safety)
  let created: { id: string; baseSalary: any; joiningDate: Date }[] = [];
  const EMPL_CHUNK = 50;
  for (const batch of chunk(employeeCreateData, EMPL_CHUNK)) {
    await prisma.employee.createMany({ data: batch, skipDuplicates: true });
  }

  // Re-fetch so we have IDs, baseSalary, joiningDate
  created = await prisma.employee.findMany({
    where:  { tenantId },
    select: { id: true, baseSalary: true, joiningDate: true },
  });

  console.log(`  ✓ Employees in DB for tenant: ${created.length}`);

  // ── 2. Attendance: 5 years of working days ───────────────────────────────
  console.log(`\n  [2/4] Generating attendance records...`);
  const { start, end } = fiveYearRange();
  const workingDays = buildWorkingDays(start, end);
  console.log(`        Working days in range: ${workingDays.length}`);

  const attendanceStatuses: AttendanceStatus[] = [
    AttendanceStatus.ON_TIME, AttendanceStatus.ON_TIME, AttendanceStatus.ON_TIME,
    AttendanceStatus.LATE, AttendanceStatus.EARLY_LEAVE, AttendanceStatus.ABSENT,
    AttendanceStatus.DAY_OFF,
  ];

  let totalAttendance = 0;

  for (const empBatch of chunk(created, EMPLOYEE_BATCH_SIZE)) {
    const rows: {
      tenantId:    string;
      employeeId:  string;
      date:        Date;
      status:      AttendanceStatus;
      hoursWorked: number;
      lateMinutes: number;
      checkIn:     Date | null;
      checkOut:    Date | null;
    }[] = [];

    for (const emp of empBatch) {
      // Only generate attendance from the employee's joining date
      const empStart = emp.joiningDate > start ? dateOnly(emp.joiningDate) : start;
      const eligibleDays = workingDays.filter(d => d >= empStart);

      for (const day of eligibleDays) {
        const status  = rnd(attendanceStatuses) as AttendanceStatus;
        const isAbsent = status === AttendanceStatus.ABSENT || status === AttendanceStatus.DAY_OFF;

        const checkInHour  = 7 + rndInt(0, 1);
        const lateMin      = status === AttendanceStatus.LATE ? rndInt(10, 90) : 0;
        const checkInMs    = new Date(day).setUTCHours(checkInHour, lateMin, 0, 0);
        const checkOutMs   = checkInMs + rndInt(7, 9) * 3600_000;
        const hoursWorked  = isAbsent ? 0 : +((checkOutMs - checkInMs) / 3_600_000).toFixed(2);

        rows.push({
          tenantId:   tenantId,
          employeeId: emp.id,
          date:       day,
          status,
          hoursWorked,
          lateMinutes: lateMin,
          checkIn:    isAbsent ? null : new Date(checkInMs),
          checkOut:   isAbsent ? null : new Date(checkOutMs),
        });
      }
    }

    // Insert in chunks to avoid huge single transactions
    for (const c of chunk(rows, ATTENDANCE_CHUNK)) {
      await prisma.attendance.createMany({ data: c, skipDuplicates: true });
      totalAttendance += c.length;
    }
    process.stdout.write(`\r        Inserted ${totalAttendance.toLocaleString()} attendance rows...`);
  }
  console.log(`\n  ✓ Attendance: ${totalAttendance.toLocaleString()} rows`);

  // ── 3. Payroll: 60 months ────────────────────────────────────────────────
  console.log(`\n  [3/4] Generating payroll records (${MONTHS_BACK} months × ${created.length} employees)...`);
  const monthList = buildMonthList(MONTHS_BACK);

  const payrollRows: {
    tenantId:           string;
    employeeId:         string;
    periodMonth:        number;
    periodYear:         number;
    baseSalary:         number;
    overtimeHours:      number;
    overtimePay:        number;
    nightShiftAllowance: number;
    hazardAllowance:    number;
    otherAllowances:    number;
    taxDeduction:       number;
    insuranceDeduction: number;
    otherDeductions:    number;
    grossPay:           number;
    netPay:             number;
    status:             PayrollStatus;
    processedAt:        Date | null;
  }[] = [];

  for (const emp of created) {
    const base = Number(emp.baseSalary);
    for (const { month, year } of monthList) {
      const empJoin = emp.joiningDate;
      const periodStart = new Date(year, month - 1, 1);
      if (periodStart < empJoin) continue; // employee wasn't hired yet

      const overtimeHours     = rndInt(0, 20);
      const overtimePay       = overtimeHours * Math.round(base / 240);
      const nightShiftAllow   = rndBool(0.3) ? rndInt(30_000, 100_000) : 0;
      const hazardAllow       = rndBool(0.2) ? rndInt(20_000, 80_000)  : 0;
      const otherAllow        = rndBool(0.4) ? rndInt(10_000, 50_000)  : 0;
      const taxDeduction      = Math.round(base * 0.05);
      const insuranceDeduction = Math.round(base * 0.02);
      const otherDeductions   = rndBool(0.1) ? rndInt(5_000, 30_000) : 0;
      const grossPay = base + overtimePay + nightShiftAllow + hazardAllow + otherAllow;
      const netPay   = grossPay - taxDeduction - insuranceDeduction - otherDeductions;

      const isProcessed = new Date(year, month, 0) < new Date(); // month is fully past
      payrollRows.push({
        tenantId:            tenantId,
        employeeId:          emp.id,
        periodMonth:         month,
        periodYear:          year,
        baseSalary:          base,
        overtimeHours,
        overtimePay,
        nightShiftAllowance: nightShiftAllow,
        hazardAllowance:     hazardAllow,
        otherAllowances:     otherAllow,
        taxDeduction,
        insuranceDeduction,
        otherDeductions,
        grossPay,
        netPay,
        status:      isProcessed ? PayrollStatus.PROCESSED : PayrollStatus.DRAFT,
        processedAt: isProcessed ? new Date(year, month, 1) : null,
      });
    }
  }

  for (const c of chunk(payrollRows, 1000)) {
    await prisma.payroll.createMany({ data: c, skipDuplicates: true });
  }
  console.log(`  ✓ Payroll: ${payrollRows.length.toLocaleString()} rows`);

  // ── 4. Leaves & Bonuses ──────────────────────────────────────────────────
  console.log(`\n  [4/4] Generating leaves and bonuses...`);

  const leaveTypes   = Object.values(LeaveType);
  const leaveStatuses = [LeaveStatus.APPROVED, LeaveStatus.APPROVED, LeaveStatus.APPROVED, LeaveStatus.REJECTED, LeaveStatus.PENDING_HR];

  const leaveRows: {
    tenantId:   string;
    employeeId: string;
    type:       LeaveType;
    startDate:  Date;
    endDate:    Date;
    reason:     string;
    status:     LeaveStatus;
    comments:   string | null;
  }[] = [];

  const bonusRows: {
    tenantId:   string;
    employeeId: string;
    amount:     number;
    reason:     string;
    date:       Date;
  }[] = [];

  const { start: leaveStart, end: leaveEnd } = fiveYearRange();

  for (const emp of created) {
    // 3-8 leave requests per employee
    const leaveCount = rndInt(3, 8);
    for (let i = 0; i < leaveCount; i++) {
      const startDate = dateOnly(faker.date.between({ from: leaveStart, to: leaveEnd }));
      const duration  = rndInt(1, 14);
      const endDate   = new Date(startDate);
      endDate.setDate(endDate.getDate() + duration);

      leaveRows.push({
        tenantId:   tenantId,
        employeeId: emp.id,
        type:       rnd(leaveTypes) as LeaveType,
        startDate,
        endDate:    dateOnly(endDate),
        reason:     rnd(LEAVE_REASONS),
        status:     rnd(leaveStatuses) as LeaveStatus,
        comments:   rndBool(0.3) ? faker.lorem.sentence() : null,
      });
    }

    // 2-5 bonuses per employee
    const bonusCount = rndInt(2, 5);
    for (let i = 0; i < bonusCount; i++) {
      bonusRows.push({
        tenantId:   tenantId,
        employeeId: emp.id,
        amount:     rndInt(50_000, 500_000),
        reason:     rnd(BONUS_REASONS),
        date:       dateOnly(faker.date.between({ from: leaveStart, to: leaveEnd })),
      });
    }
  }

  await prisma.leave.createMany({ data: leaveRows, skipDuplicates: true });
  await prisma.bonus.createMany({ data: bonusRows, skipDuplicates: true });

  console.log(`  ✓ Leaves:  ${leaveRows.length.toLocaleString()} rows`);
  console.log(`  ✓ Bonuses: ${bonusRows.length.toLocaleString()} rows`);

  console.log(`\n  ✅ [${tenantSlug.toUpperCase()}] Done!\n`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Main entry point
// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║         Kalar HR — Mega Historical Data Generator        ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log(`\nTarget: ${EMPLOYEES_PER_TENANT} employees × 2 tenants = ${EMPLOYEES_PER_TENANT * 2} total`);
  console.log(`        ${MONTHS_BACK} months payroll | 5-year attendance | leaves + bonuses\n`);

  const SLUGS = ['gmc', 'shyaw'];
  const tenants = await prisma.tenant.findMany({
    where:  { slug: { in: SLUGS } },
    select: { id: true, slug: true, name: true },
  });

  console.log(`Found tenants: ${tenants.map(t => `${t.slug} (${t.name})`).join(', ')}`);

  for (const slug of SLUGS) {
    const tenant = tenants.find(t => t.slug === slug);
    if (!tenant) {
      console.warn(`\n⚠️  Tenant "${slug}" not found in DB — skipping.\n`);
      continue;
    }
    await seedTenant(tenant.id, tenant.slug);
  }

  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║                  All done! 🎉                            ║');
  console.log('╚══════════════════════════════════════════════════════════╝\n');
}

main()
  .catch(err => {
    console.error('\n❌ Fatal error:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
