import prisma from '../prisma.js';
import { ensureAttendanceSettingColumns } from './ensureAttendanceSettings.js';
import {
  calculatePayroll,
  departmentGetsHazardPay,
  summarizeAttendanceForPayroll,
  countLeaveWeekdays,
  attendanceRulesFromSetting,
  resolveEffectivePayrollCycle,
  OVERTIME_RATE,
} from '../businessLogic.js';

/**
 * Fully recalculates payroll for all active employees for a given month/year.
 *
 * - Reads `payrollCycleMode` / `payrollCycleStartDay` / `payrollCycleEndDay`
 *   directly from `AttendanceSetting` in PostgreSQL (CALENDAR or CUSTOM).
 * - Uses that exact cycle window across ALL DB queries (attendance, shifts,
 *   leaves, bonuses) so e.g. a 26→25 custom cycle really queries prevMonth-26..currMonth-25.
 * - Passes `graceMode`, `overtimeMode`, `multiPunchMode`, `shortfallDayFraction`,
 *   and `averageShiftDurationMinutes` through to `calculatePayroll()`.
 * - Updates existing UNPROCESSED/READY rows; skips PROCESSED (locked) ones.
 */
export async function recalculatePayrollMonth(
  month: number,
  year: number,
  options: { cycleStartDay?: number; cycleEndDay?: number; includeFridays?: boolean } = {},
) {
  await ensureAttendanceSettingColumns();
  const periodMonth = month;
  const periodYear  = year;

  // Read settings first so the DB cycle config governs ALL queries below.
  const allSettings = await prisma.attendanceSetting.findMany({});
  const primaryCycleSetting =
    allSettings.find((s) => s.payrollCycleMode === 'CUSTOM') || allSettings[0] || null;

  const cycleSettingForWindow =
    options.cycleStartDay != null || options.cycleEndDay != null
      ? {
          payrollCycleMode: 'CUSTOM',
          payrollCycleStartDay: options.cycleStartDay ?? primaryCycleSetting?.payrollCycleStartDay ?? 26,
          payrollCycleEndDay: options.cycleEndDay ?? primaryCycleSetting?.payrollCycleEndDay ?? 25,
        }
      : primaryCycleSetting;

  const cycle = resolveEffectivePayrollCycle(periodYear, periodMonth, cycleSettingForWindow);
  const queryStart = cycle.queryStart;
  const queryEnd   = cycle.queryEnd;
  const startDate  = queryStart;
  const endDate    = queryEnd;

  // ── Fetch all data in parallel ────────────────────────────────────────────
  const [
    employees,
    allAttendance,
    allBonuses,
    allDeductions,
    allLeaves,
    allShifts,
    allOvertimeRequests,
    templates,
    existingPayrolls,
  ] = await Promise.all([
    prisma.employee.findMany({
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
      select: {
        id: true,
        baseSalary: true,
        departmentId: true,
        isAttendanceExempt: true,
        department: { select: { name: true } },
      },
    }),
    // Attendance: exact resolved cycle window (CALENDAR or CUSTOM)
    prisma.attendance.findMany({
      where: { date: { gte: queryStart, lte: queryEnd } },
      select: {
        employeeId: true,
        hoursWorked: true,
        shiftType: true,
        lateMinutes: true,
        earlyLeaveMinutes: true,
        excessBreakMinutes: true,
        date: true,
        checkIn: true,
        checkOut: true,
        breakMinutes: true,
        status: true,
        isEarlyLeaveApproved: true,
      },
    }),
    // Bonus: include period-tagged bonuses (and date-window matches for CUSTOM cycles)
    prisma.bonus.findMany({
      where:
        cycle.mode === 'CUSTOM'
          ? {
              OR: [
                { periodMonth, periodYear },
                { date: { gte: queryStart, lte: queryEnd } },
              ],
            }
          : { periodMonth, periodYear },
    }),
    // RecurringDeduction: authoritative periodMonth/periodYear fields
    prisma.recurringDeduction.findMany({
      where: { active: true, periodMonth, periodYear },
    }),
    prisma.leave.findMany({
      where: {
        status: 'APPROVED',
        isHourly: false,
        type: { not: 'UNPAID' },
        startDate: { lte: queryEnd },
        endDate:   { gte: queryStart },
      },
    }),
    // Shifts: exact resolved cycle window
    prisma.shift.findMany({
      where: { date: { gte: queryStart, lte: queryEnd } },
      select: { employeeId: true, date: true, type: true },
    }),
    // Approved OvertimeRequest entries within the active cycle window
    prisma.overtimeRequest.findMany({
      where: {
        status: 'APPROVED',
        date: { gte: queryStart, lte: queryEnd },
      },
      select: { employeeId: true, hours: true, rateMultiplier: true },
    }),
    prisma.shiftTemplate.findMany({ select: { name: true, startTime: true, endTime: true } }),
    prisma.payroll.findMany({
      where: { periodMonth, periodYear },
      select: { employeeId: true, status: true, otherAllowances: true, otherDeductions: true, isDeductionForgiven: true },
    }),
  ]);

  const existingPayrollsByEmp = new Map(existingPayrolls.map(p => [p.employeeId, p]));

  const attendanceByEmployee = new Map<string, typeof allAttendance>();
  for (const a of allAttendance) {
    const list = attendanceByEmployee.get(a.employeeId) ?? [];
    list.push(a);
    attendanceByEmployee.set(a.employeeId, list);
  }

  const shiftsByEmployee = new Map<string, typeof allShifts>();
  for (const s of allShifts) {
    const list = shiftsByEmployee.get(s.employeeId) ?? [];
    list.push(s);
    shiftsByEmployee.set(s.employeeId, list);
  }

  const overtimeByEmployee = new Map<string, { hours: number; weighted: number }>();
  for (const ot of allOvertimeRequests) {
    const h = Number(ot.hours) || 0;
    const mult = Number(ot.rateMultiplier) || OVERTIME_RATE;
    const prev = overtimeByEmployee.get(ot.employeeId) ?? { hours: 0, weighted: 0 };
    overtimeByEmployee.set(ot.employeeId, {
      hours: prev.hours + h,
      weighted: prev.weighted + h * mult,
    });
  }

  const templatesByName = Object.fromEntries(templates.map(t => [t.name, t]));
  const settingsByDept  = new Map(allSettings.map(s => [s.departmentId, s]));

  let updatedCount = 0;
  const CHUNK = 50;

  for (let i = 0; i < employees.length; i += CHUNK) {
    const chunk = employees
      .slice(i, i + CHUNK)
      .filter(employee => existingPayrollsByEmp.get(employee.id)?.status !== 'PROCESSED');
    if (chunk.length === 0) continue;

    const ops = chunk.map(employee => {
      const baseSalary       = Number(employee.baseSalary) || 0;
      const includeHazardPay = departmentGetsHazardPay((employee.department as any)?.name ?? '');
      const attendances      = attendanceByEmployee.get(employee.id) ?? [];
      const setting          = employee.departmentId ? settingsByDept.get(employee.departmentId) : undefined;
      const rules            = attendanceRulesFromSetting(setting);

      const excludeFridays = options.includeFridays !== undefined
        ? !options.includeFridays
        : rules.fridayRestDayExclusion;

      const summary = summarizeAttendanceForPayroll({
        attendances,
        shifts:                    shiftsByEmployee.get(employee.id) ?? [],
        templatesByName,
        overtimeThreshold:         rules.overtimeThreshold,
        overtimeRulesEnabled:      rules.overtimeRulesEnabled,
        overtimeMode:              rules.overtimeMode,
        graceMinutes:              rules.graceMinutes,
        graceMode:                 rules.graceMode,
        lateDeductionsEnabled:     rules.lateDeductionsEnabled,
        earlyLeavePenaltiesEnabled: rules.earlyLeavePenaltiesEnabled,
        fridayRestDayExclusion:    excludeFridays,
        allowedBreakMinutes:       rules.allowedBreakMinutes,
        deductExcessBreakOnly:     rules.deductExcessBreakOnly,
        multiPunchMode:            rules.multiPunchMode,
      });

      const cleanBonusTotal     = allBonuses.filter(b => b.employeeId === employee.id)
                                            .reduce((s, b) => s + Number(b.amount), 0);
      const cleanDeductionTotal = allDeductions.filter(d => d.employeeId === employee.id)
                                               .reduce((s, d) => s + Number(d.amount), 0);

      const restDaySet = new Set(summary.restDayKeys);
      let approvedFullDayLeaves = 0;
      for (const l of allLeaves.filter(l => l.employeeId === employee.id && !l.isHourly && l.type !== 'UNPAID')) {
        const start = new Date(Math.max(l.startDate.getTime(), startDate.getTime()));
        const end   = new Date(Math.min(l.endDate.getTime(),   endDate.getTime()));
        if (start <= end) {
          approvedFullDayLeaves += countLeaveWeekdays(start, end, excludeFridays, restDaySet);
        }
      }

      const approvedOt = overtimeByEmployee.get(employee.id) ?? { hours: 0, weighted: 0 };
      const finalOvertimeHours = parseFloat(
        (rules.overtimeMode === 'AUTO_FROM_PUNCH'
          ? approvedOt.hours + summary.overtimeHours
          : approvedOt.hours
        ).toFixed(2),
      );
      const finalWeightedOvertimeHours =
        rules.overtimeMode === 'AUTO_FROM_PUNCH'
          ? approvedOt.weighted + summary.overtimeHours * OVERTIME_RATE
          : approvedOt.weighted;

      const calc = calculatePayroll({
        baseSalary,
        overtimeHours:              finalOvertimeHours,
        weightedOvertimeHours:      finalWeightedOvertimeHours,
        nightShiftDays:             summary.nightShiftDays,
        includeHazardPay,
        totalLateMinutes:           summary.totalPenalizableLateMinutes,
        totalEarlyLeaveMinutes:     summary.totalEarlyLeaveMinutes,
        shortfallDayFraction:       summary.shortfallDayFraction,
        shiftDurationMinutes:       summary.averageShiftDurationMinutes,
        otherAllowances:            cleanBonusTotal,
        otherDeductions:            cleanDeductionTotal,
        periodMonth,
        periodYear,
        uniqueAttendanceDays:       summary.uniqueAttendanceDays,
        approvedFullDayLeaves,
        fridayOverrideDays:         summary.fridayOverrideCount,
        fridayOverrideDateKeys:     summary.fridayOverrideKeys,
        restDayKeys:                summary.restDayKeys,
        excludeFridays,
        isAttendanceExempt:         employee.isAttendanceExempt,
        includeFridays:             options.includeFridays,
        cycleMode:                  cycle.mode,
        cycleStartDay:              cycle.startDay,
        cycleEndDay:                cycle.endDay,
      });

      const existingRecord = existingPayrollsByEmp.get(employee.id);
      const isForgiven = Boolean(existingRecord?.isDeductionForgiven);
      const finalAbsencePenalty = isForgiven ? 0 : calc.absencePenalty;
      const finalLatePenalty    = isForgiven ? 0 : calc.latePenalty;
      const finalOtherDeductions = isForgiven ? 0 : calc.otherDeductions;
      const finalNetPay = isForgiven
        ? Math.max(0, Number((calc.grossPay - calc.taxDeduction - calc.insuranceDeduction).toFixed(2)))
        : calc.netPay;

      const { lateMinutes: _discardLate, ...dbCalc } = calc;

      return prisma.payroll.upsert({
        where: {
          employeeId_periodMonth_periodYear: { employeeId: employee.id, periodMonth, periodYear },
        },
        create: {
          employeeId: employee.id,
          periodMonth,
          periodYear,
          baseSalary,
          overtimeHours: finalOvertimeHours,
          ...dbCalc,
          absencePenalty: finalAbsencePenalty,
          latePenalty: finalLatePenalty,
          otherDeductions: finalOtherDeductions,
          netPay: finalNetPay,
          status: 'READY',
        } as any,
        update: {
          baseSalary,
          overtimeHours: finalOvertimeHours,
          ...dbCalc,
          absencePenalty: finalAbsencePenalty,
          latePenalty: finalLatePenalty,
          otherDeductions: finalOtherDeductions,
          netPay: finalNetPay,
          status: 'READY',
          processedAt: null,
        } as any,
      });
    });

    const results = await prisma.$transaction(ops);
    updatedCount += results.length;
  }

  return {
    updatedCount,
    success: true,
    cycleConfig: {
      mode: cycle.mode,
      startDay: cycle.startDay,
      endDay: cycle.endDay,
      startKey: cycle.startKey,
      endKey: cycle.endKey,
    },
  };
}
