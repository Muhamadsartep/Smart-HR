import 'dotenv/config';
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

import prisma from '../src/prisma.js';
import { ensureAttendanceSettingColumns } from '../src/lib/ensureAttendanceSettings.js';
import { recalculatePayrollMonth } from '../src/lib/recalculatePayrollMonth.js';
import {
  attendanceRulesFromSetting,
  calculatePayroll,
  computeDeductibleBreakMinutes,
  graceThresholdMinutes,
  isBaghdadFriday,
} from '../src/businessLogic.js';

const TAG = '[TEST_SEED]';
const SEED_DEVICE_SN = 'TEST_SEED_SN';
const SEED_TEMPLATE_NAME = 'TEST_SEED_DAY_08_16';
const YEAR = 2026;
const MONTH = 12;

function baghdadInstant(dateKey: string, hhmm: string): Date {
  return new Date(`${dateKey}T${hhmm}:00.000+03:00`);
}

function dayDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

function getWorkingDaysDec2026UpToToday(maxDay = 24): string[] {
  const days: string[] = [];
  for (let d = 1; d <= maxDay; d++) {
    const key = `${YEAR}-${String(MONTH).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const noon = baghdadInstant(key, '12:00');
    if (!isBaghdadFriday(noon)) days.push(key);
  }
  return days;
}

async function cleanTestSeedData(): Promise<void> {
  const [rawRes, otRes, bonusRes, dedRes, leaveRes, attRes, shiftRes] = await Promise.all([
    prisma.biometricRawPunch.deleteMany({ where: { deviceSn: SEED_DEVICE_SN } }),
    prisma.overtimeRequest.deleteMany({ where: { reason: { contains: TAG } } }),
    prisma.bonus.deleteMany({ where: { reason: { contains: TAG } } }),
    prisma.recurringDeduction.deleteMany({ where: { name: { contains: TAG } } }),
    prisma.leave.deleteMany({ where: { reason: { contains: TAG } } }),
    prisma.attendance.deleteMany({ where: { notes: { contains: TAG } } }),
    prisma.shift.deleteMany({ where: { type: SEED_TEMPLATE_NAME } }),
  ]);
  await prisma.shiftTemplate.deleteMany({ where: { name: SEED_TEMPLATE_NAME } });

  console.log(
    `Cleaned ${TAG} rows → punches:${rawRes.count}, overtime:${otRes.count}, bonuses:${bonusRes.count}, deductions:${dedRes.count}, leaves:${leaveRes.count}, attendance:${attRes.count}, shifts:${shiftRes.count}`,
  );
}

async function upsertSeedAttendance(params: {
  employeeId: string;
  dateKey: string;
  checkInHhmm: string;
  checkOutHhmm: string | null;
  breakMinutes?: number;
  excessBreakMinutes?: number;
  hoursWorked?: number;
  lateMinutes?: number;
  earlyLeaveMinutes?: number;
  status: string;
  noteSuffix: string;
}) {
  const dt = dayDate(params.dateKey);
  const existing = await prisma.attendance.findUnique({
    where: { employeeId_date: { employeeId: params.employeeId, date: dt } },
    select: { id: true, notes: true },
  });
  // Never overwrite real non-seed attendance rows
  if (existing && !(existing.notes || '').includes(TAG)) {
    return false;
  }

  const data: any = {
    checkIn: baghdadInstant(params.dateKey, params.checkInHhmm),
    checkOut: params.checkOutHhmm ? baghdadInstant(params.dateKey, params.checkOutHhmm) : null,
    shiftType: 'DAY',
    status: params.status,
    hoursWorked: params.hoursWorked ?? 0,
    breakMinutes: params.breakMinutes ?? 0,
    excessBreakMinutes: params.excessBreakMinutes ?? 0,
    lateMinutes: params.lateMinutes ?? 0,
    earlyLeaveMinutes: params.earlyLeaveMinutes ?? 0,
    notes: `${TAG} ${params.noteSuffix}`,
    isOfflineRecord: false,
  };

  if (existing) {
    await prisma.attendance.update({ where: { id: existing.id }, data });
  } else {
    await prisma.attendance.create({
      data: {
        employeeId: params.employeeId,
        date: dt,
        ...data,
      },
    });
  }
  return true;
}

async function upsertSeedShift(employeeId: string, dateKey: string) {
  const dt = dayDate(dateKey);
  const existing = await prisma.shift.findFirst({
    where: { employeeId, date: dt },
    select: { id: true, type: true },
  });
  if (!existing) {
    await prisma.shift.create({
      data: {
        employeeId,
        date: dt,
        type: SEED_TEMPLATE_NAME,
        approvalStatus: 'APPROVED',
      },
    });
  }
}

async function insertRawPunches(
  employeeId: string,
  enrollId: string,
  dateKey: string,
  times: string[],
) {
  const data = times.map((hhmm, idx) => ({
    deviceSn: SEED_DEVICE_SN,
    enrollId,
    punchTime: baghdadInstant(dateKey, hhmm),
    inOutState: idx % 2 === 0 ? 0 : 1,
    verifyMode: 1,
    processed: true,
    employeeId,
    error: null,
  }));
  await prisma.biometricRawPunch.createMany({ data, skipDuplicates: true });
}

async function main() {
  const isClean = process.argv.includes('--clean');
  await ensureAttendanceSettingColumns();

  console.log(`\n=== Smart-HR Payroll Test Seed (${YEAR}-${String(MONTH).padStart(2, '0')}) ===`);
  await cleanTestSeedData();

  if (isClean) {
    console.log('Recalculating 2026-12 payroll after cleanup...');
    const res = await recalculatePayrollMonth(MONTH, YEAR);
    console.log(`Done. Recalculated ${res.updatedCount} payroll rows.`);
    return;
  }

  // Ensure a clean 08:00-16:00 ShiftTemplate for seeded shifts
  await prisma.shiftTemplate.upsert({
    where: { name: SEED_TEMPLATE_NAME },
    update: { label: '[TEST_SEED] Day 08:00-16:00', startTime: '08:00', endTime: '16:00' },
    create: {
      name: SEED_TEMPLATE_NAME,
      label: '[TEST_SEED] Day 08:00-16:00',
      startTime: '08:00',
      endTime: '16:00',
    },
  });

  // Read up to 7 active non-fixture employees (preferring any exempt employee for slot 6)
  const allActive = await prisma.employee.findMany({
    where: {
      isActive: true,
      status: 'ACTIVE',
      NOT: [
        { firstName: { equals: 'Jest', mode: 'insensitive' } },
        { lastName: { equals: 'Fixture', mode: 'insensitive' } },
        { email: { contains: 'jest.fixture', mode: 'insensitive' } },
        { employeeId: { contains: 'JEST', mode: 'insensitive' } },
        { jobTitle: { contains: 'automated test', mode: 'insensitive' } },
      ],
    },
    orderBy: [{ createdAt: 'asc' }],
    select: {
      id: true,
      employeeId: true,
      biometricEnrollId: true,
      firstName: true,
      lastName: true,
      baseSalary: true,
      departmentId: true,
      isAttendanceExempt: true,
      department: { select: { name: true } },
    },
  });

  if (allActive.length === 0) {
    console.error('No active employees found in PostgreSQL.');
    return;
  }

  const exemptEmp = allActive.find((e) => e.isAttendanceExempt);
  const nonExempt = allActive.filter((e) => e.id !== exemptEmp?.id);

  // Pick up to 7 slots cleanly
  const slot1 = nonExempt[0];
  const slot2 = nonExempt[1];
  const slot3 = nonExempt[2];
  const slot4 = nonExempt[3];
  const slot5 = nonExempt[4];
  const slot6 = exemptEmp || undefined;
  const slot7 = nonExempt[5];

  const adminUser =
    allActive.find((e) => !e.isAttendanceExempt) || allActive[0];

  const deptSettings = await prisma.attendanceSetting.findMany({});
  const settingsByDept = new Map(deptSettings.map((s) => [s.departmentId, s]));

  const workingDays = getWorkingDaysDec2026UpToToday(24);
  console.log(
    `Found ${allActive.length} active employee(s). Seeding ${workingDays.length} working days (${workingDays[0]} → ${workingDays[workingDays.length - 1]}, skipping Fridays).`,
  );

  const scenarioMap = new Map<string, string>();
  const rulesFor = (emp: { departmentId: string }) =>
    attendanceRulesFromSetting(settingsByDept.get(emp.departmentId));

  // ── Slot 1: Normal + Approved Overtime (3h @ 1.5x, 2h @ 2.0x) + Bonus (50,000 IQD)
  if (slot1) {
    scenarioMap.set(slot1.id, 'Normal + Approved OT (3h@1.5x, 2h@2x) + 50k Bonus');
    for (const day of workingDays) {
      await upsertSeedShift(slot1.id, day);
      await upsertSeedAttendance({
        employeeId: slot1.id,
        dateKey: day,
        checkInHhmm: '08:00',
        checkOutHhmm: '16:00',
        hoursWorked: 8,
        status: 'COMPLETED',
        noteSuffix: 'Slot1 Normal',
      });
    }
    await prisma.overtimeRequest.createMany({
      data: [
        {
          employeeId: slot1.id,
          date: dayDate('2026-12-10'),
          hours: 3,
          rateMultiplier: 1.5,
          reason: `${TAG} زیادەکاری ئاسایی (٣ کاتژمێر)`,
          status: 'APPROVED',
          requestedById: adminUser.id,
          approvedById: adminUser.id,
          approvedAt: new Date(),
        },
        {
          employeeId: slot1.id,
          date: dayDate('2026-12-17'),
          hours: 2,
          rateMultiplier: 2.0,
          reason: `${TAG} زیادەکاری پشوو (٢ کاتژمێر × ٢)`,
          status: 'APPROVED',
          requestedById: adminUser.id,
          approvedById: adminUser.id,
          approvedAt: new Date(),
        },
      ],
    });
    await prisma.bonus.create({
      data: {
        employeeId: slot1.id,
        amount: 50000,
        reason: `${TAG} پاداشتی کارکردنی باش`,
        date: dayDate('2026-12-20'),
        periodMonth: MONTH,
        periodYear: YEAR,
      },
    });
  }

  // ── Slot 2: Late + Early Leave
  if (slot2) {
    const r = rulesFor(slot2);
    scenarioMap.set(slot2.id, `Late (25-40m) + Early Leave (30m) [${r.graceMode}, g=${r.graceMinutes}m]`);
    const latePlan: Record<string, { in: string; out: string; rawLate: number; rawEarly: number }> = {
      '2026-12-07': { in: '08:25', out: '15:30', rawLate: 25, rawEarly: 30 },
      '2026-12-08': { in: '08:30', out: '15:30', rawLate: 30, rawEarly: 30 },
      '2026-12-14': { in: '08:35', out: '15:30', rawLate: 35, rawEarly: 30 },
      '2026-12-15': { in: '08:40', out: '15:30', rawLate: 40, rawEarly: 30 },
    };
    for (const day of workingDays) {
      await upsertSeedShift(slot2.id, day);
      const p = latePlan[day];
      if (p) {
        const late = graceThresholdMinutes(p.rawLate, r.graceMinutes, r.graceMode);
        const early = graceThresholdMinutes(p.rawEarly, r.graceMinutes, r.graceMode);
        const workedH = parseFloat(((480 - p.rawLate - p.rawEarly) / 60).toFixed(2));
        await upsertSeedAttendance({
          employeeId: slot2.id,
          dateKey: day,
          checkInHhmm: p.in,
          checkOutHhmm: p.out,
          hoursWorked: workedH,
          lateMinutes: late,
          earlyLeaveMinutes: early,
          status: late > 0 && early > 0 ? 'LATE_AND_EARLY_LEAVE' : late > 0 ? 'LATE' : 'EARLY_LEAVE',
          noteSuffix: `Slot2 Late=${p.rawLate}m Early=${p.rawEarly}m`,
        });
      } else {
        await upsertSeedAttendance({
          employeeId: slot2.id,
          dateKey: day,
          checkInHhmm: '08:00',
          checkOutHhmm: '16:00',
          hoursWorked: 8,
          status: 'COMPLETED',
          noteSuffix: 'Slot2 Normal',
        });
      }
    }
  }

  // ── Slot 3: Multi-Punch (4 punches = 45m break; 6 punches = 95m break -> 35m excess)
  if (slot3) {
    const r = rulesFor(slot3);
    const enrollId = slot3.biometricEnrollId || `SEED_${slot3.employeeId}`;
    scenarioMap.set(slot3.id, `Multi-Punch 4 (45m=0 exc) & 6 (95m->35m exc) [allow=${r.allowedBreakMinutes}m]`);
    const days4 = new Set(['2026-12-01', '2026-12-02', '2026-12-03']);
    const days6 = new Set(['2026-12-06', '2026-12-07', '2026-12-08']);
    for (const day of workingDays) {
      await upsertSeedShift(slot3.id, day);
      if (days4.has(day)) {
        const times = ['08:00', '12:00', '12:45', '16:00'];
        const { excessBreakMinutes, deductibleBreakMinutes } = computeDeductibleBreakMinutes(45, {
          allowedBreakMinutes: r.allowedBreakMinutes,
          deductExcessBreakOnly: true,
          multiPunchMode: 'FIRST_LAST_WITH_BREAKS',
        });
        await upsertSeedAttendance({
          employeeId: slot3.id,
          dateKey: day,
          checkInHhmm: '08:00',
          checkOutHhmm: '16:00',
          breakMinutes: 45,
          excessBreakMinutes,
          hoursWorked: parseFloat((8 - deductibleBreakMinutes / 60).toFixed(2)),
          status: 'COMPLETED',
          noteSuffix: 'Slot3 4-Punch 45m Break',
        });
        await insertRawPunches(slot3.id, enrollId, day, times);
      } else if (days6.has(day)) {
        // 10:00->10:35 (35m) + 12:30->13:30 (60m) = 95m total break
        const times = ['08:00', '10:00', '10:35', '12:30', '13:30', '16:00'];
        const { excessBreakMinutes, deductibleBreakMinutes } = computeDeductibleBreakMinutes(95, {
          allowedBreakMinutes: r.allowedBreakMinutes,
          deductExcessBreakOnly: true,
          multiPunchMode: 'FIRST_LAST_WITH_BREAKS',
        });
        await upsertSeedAttendance({
          employeeId: slot3.id,
          dateKey: day,
          checkInHhmm: '08:00',
          checkOutHhmm: '16:00',
          breakMinutes: 95,
          excessBreakMinutes,
          hoursWorked: parseFloat((8 - deductibleBreakMinutes / 60).toFixed(2)),
          status: 'COMPLETED',
          noteSuffix: 'Slot3 6-Punch 95m Break',
        });
        await insertRawPunches(slot3.id, enrollId, day, times);
      } else {
        await upsertSeedAttendance({
          employeeId: slot3.id,
          dateKey: day,
          checkInHhmm: '08:00',
          checkOutHhmm: '16:00',
          hoursWorked: 8,
          status: 'COMPLETED',
          noteSuffix: 'Slot3 Normal',
        });
        await insertRawPunches(slot3.id, enrollId, day, ['08:00', '16:00']);
      }
    }
  }

  // ── Slot 4: 3 Absent Days + Manual Deduction (25,000 IQD)
  if (slot4) {
    scenarioMap.set(slot4.id, '3 Absent Days + 25k Manual Deduction');
    const absentSet = new Set(['2026-12-14', '2026-12-15', '2026-12-16']);
    for (const day of workingDays) {
      await upsertSeedShift(slot4.id, day);
      if (absentSet.has(day)) continue;
      await upsertSeedAttendance({
        employeeId: slot4.id,
        dateKey: day,
        checkInHhmm: '08:00',
        checkOutHhmm: '16:00',
        hoursWorked: 8,
        status: 'COMPLETED',
        noteSuffix: 'Slot4 Normal',
      });
    }
    await prisma.recurringDeduction.create({
      data: {
        employeeId: slot4.id,
        name: `${TAG} لێبڕینی تاقیکاری`,
        amount: 25000,
        active: true,
        periodMonth: MONTH,
        periodYear: YEAR,
      },
    });
  }

  // ── Slot 5: Pending Overtime (4h @ 1.5x) + 1 Missing Check-Out
  if (slot5) {
    scenarioMap.set(slot5.id, 'Pending OT (4h@1.5x) + 1 Missing Checkout');
    for (const day of workingDays) {
      await upsertSeedShift(slot5.id, day);
      if (day === '2026-12-23') {
        await upsertSeedAttendance({
          employeeId: slot5.id,
          dateKey: day,
          checkInHhmm: '08:00',
          checkOutHhmm: null,
          hoursWorked: 0,
          status: 'ON_TIME',
          noteSuffix: 'Slot5 Missing Checkout',
        });
      } else {
        await upsertSeedAttendance({
          employeeId: slot5.id,
          dateKey: day,
          checkInHhmm: '08:00',
          checkOutHhmm: '16:00',
          hoursWorked: 8,
          status: 'COMPLETED',
          noteSuffix: 'Slot5 Normal',
        });
      }
    }
    await prisma.overtimeRequest.create({
      data: {
        employeeId: slot5.id,
        date: dayDate('2026-12-22'),
        hours: 4,
        rateMultiplier: 1.5,
        reason: `${TAG} داواکاری زیادەکاری بۆ تاقیکردنەوەی پەسەندکردن`,
        status: 'PENDING',
        requestedById: adminUser.id,
      },
    });
  }

  // ── Slot 6: Attendance Exempt (0 punches -> 100% baseSalary)
  if (slot6) {
    scenarioMap.set(slot6.id, 'Attendance Exempt (0 punches -> 100% base)');
    // Intentionally 0 attendance records
  }

  // ── Slot 7: Unpaid Leave (2 days) + Hourly Leave (2h)
  if (slot7) {
    scenarioMap.set(slot7.id, '2d Unpaid Leave + 2h Hourly Leave');
    const unpaidSet = new Set(['2026-12-20', '2026-12-21']);
    for (const day of workingDays) {
      await upsertSeedShift(slot7.id, day);
      if (unpaidSet.has(day)) continue;
      await upsertSeedAttendance({
        employeeId: slot7.id,
        dateKey: day,
        checkInHhmm: '08:00',
        checkOutHhmm: '16:00',
        hoursWorked: 8,
        status: 'COMPLETED',
        noteSuffix: 'Slot7 Normal',
      });
    }
    await prisma.leave.createMany({
      data: [
        {
          employeeId: slot7.id,
          type: 'UNPAID',
          startDate: dayDate('2026-12-20'),
          endDate: dayDate('2026-12-21'),
          isHourly: false,
          reason: `${TAG} مۆڵەتی بێمووچە (٢ ڕۆژ)`,
          status: 'APPROVED',
          approvedById: adminUser.id,
        },
        {
          employeeId: slot7.id,
          type: 'HOURLY',
          startDate: dayDate('2026-12-13'),
          endDate: dayDate('2026-12-13'),
          isHourly: true,
          startTime: '08:00',
          endTime: '10:00',
          durationHours: 2,
          reason: `${TAG} مۆڵەتی کاتژمێری (٢ کاتژمێر)`,
          status: 'APPROVED',
          approvedById: adminUser.id,
        },
      ],
    });
  }

  // Recalculate 2026-12 payroll directly
  console.log('\nRunning recalculatePayrollMonth(12, 2026)...');
  const recalcRes = await recalculatePayrollMonth(MONTH, YEAR);
  console.log(
    `Updated ${recalcRes.updatedCount} payroll rows | Cycle: ${recalcRes.cycleConfig.mode} (${recalcRes.cycleConfig.startKey} → ${recalcRes.cycleConfig.endKey})\n`,
  );

  const payrollRows = await prisma.payroll.findMany({
    where: { periodMonth: MONTH, periodYear: YEAR },
    include: {
      employee: {
        select: { id: true, firstName: true, lastName: true, baseSalary: true, isAttendanceExempt: true },
      },
    },
  });

  const attCounts = await prisma.attendance.groupBy({
    by: ['employeeId'],
    where: {
      date: {
        gte: new Date(`${recalcRes.cycleConfig.startKey}T00:00:00.000Z`),
        lte: new Date(`${recalcRes.cycleConfig.endKey}T23:59:59.999Z`),
      },
    },
    _count: { id: true },
  });
  const attCountMap = new Map(attCounts.map((c) => [c.employeeId, c._count.id]));

  const seededIds = [...scenarioMap.keys()];
  const summaryRows = payrollRows
    .filter((p) => seededIds.includes(p.employeeId))
    .map((p) => ({
      name: `${p.employee.firstName} ${p.employee.lastName}`,
      scenario: scenarioMap.get(p.employeeId) || '',
      baseSalary: Number(p.baseSalary),
      workedDays: attCountMap.get(p.employeeId) ?? 0,
      absentDays: p.absentDays,
      lateMin: p.totalLateMinutes,
      latePenalty: Number(p.latePenalty),
      otHours: Number(p.overtimeHours),
      otPay: Number(p.overtimePay),
      bonuses: Number(p.otherAllowances),
      deductions: Number(p.otherDeductions),
      netPay: Number(p.netPay),
    }));

  if (!slot6) {
    // Pure in-memory verification of isAttendanceExempt = true with 0 punches
    const exemptCheck = calculatePayroll({
      baseSalary: 1_000_000,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      uniqueAttendanceDays: 0,
      periodMonth: MONTH,
      periodYear: YEAR,
      isAttendanceExempt: true,
    });
    summaryRows.push({
      name: '[DRY-RUN EXEMPT]',
      scenario: 'Exempt check (0 punches -> 100% base)',
      baseSalary: 1_000_000,
      workedDays: 0,
      absentDays: exemptCheck.absentDays,
      lateMin: exemptCheck.totalLateMinutes,
      latePenalty: exemptCheck.latePenalty,
      otHours: 0,
      otPay: 0,
      bonuses: 0,
      deductions: 0,
      netPay: exemptCheck.netPay,
    });
  }

  console.table(summaryRows);
  console.log('\nTo revert all [TEST_SEED] records anytime, run:');
  console.log('  npx tsx server/scripts/seedPayrollTest.ts --clean\n');
}

main()
  .catch((err) => {
    console.error('seedPayrollTest error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
