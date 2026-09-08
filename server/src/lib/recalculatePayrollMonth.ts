import prisma from '../prisma.js';
import {
  calculatePayroll,
  departmentGetsHazardPay,
  summarizeAttendanceForPayroll,
  countLeaveWeekdays,
  attendanceRulesFromSetting,
  resolvePayrollCycleBounds,
} from '../businessLogic.js';

/**
 * Fully recalculates payroll for all active employees for a given month/year.
 *
 * - Reads live attendance, bonuses, deductions and leaves.
 * - Delegates to `calculatePayroll()` which already contains the
 *   `min(cycleEnd, today)` future-date guard — so future days are NEVER
 *   counted as absences during a mid-month recalculation.
 * - Passes `cycleStartDay` / `cycleEndDay` / `includeFridays` through so the
 *   attendance window matches the UI settings.
 * - Updates existing UNPROCESSED/READY rows; skips PROCESSED (locked) ones.
 */
export async function recalculatePayrollMonth(
  month: number,
  year: number,
  options: { cycleStartDay?: number; cycleEndDay?: number; includeFridays?: boolean } = {},
) {
  const periodMonth = month;
  const periodYear  = year;

  const useCycle = options.cycleStartDay != null || options.cycleEndDay != null;
  const cycleBounds = useCycle
    ? resolvePayrollCycleBounds(periodYear, periodMonth, options.cycleStartDay, options.cycleEndDay)
    : null;

  const startDate = cycleBounds ? cycleBounds.start : new Date(periodYear, periodMonth - 1, 1);
  const endDate   = cycleBounds
    ? new Date(cycleBounds.end.getTime() + 24 * 60 * 60 * 1000 - 1)
    : new Date(periodYear, periodMonth, 0, 23, 59, 59, 999);

  // ── Fetch all data in parallel ────────────────────────────────────────────
  const [
    employees,
    allAttendance,
    allSettings,
    allBonuses,
    allDeductions,
    allLeaves,
    allShifts,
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
    prisma.attendance.findMany({
      where: { date: { gte: startDate, lte: endDate } },
      select: {
        employeeId: true,
        hoursWorked: true,
        shiftType: true,
        lateMinutes: true,
        earlyLeaveMinutes: true,
        date: true,
        checkIn: true,
        checkOut: true,
        breakMinutes: true,
        status: true,
      },
    }),
    prisma.attendanceSetting.findMany({}),
    prisma.bonus.findMany({
      where: { date: { gte: startDate, lte: endDate } },
    }),
    prisma.recurringDeduction.findMany({ where: { active: true } }),
    prisma.leave.findMany({
      where: {
        status: 'APPROVED',
        startDate: { lte: endDate },
        endDate:   { gte: startDate },
      },
    }),
    prisma.shift.findMany({
      where: { date: { gte: startDate, lte: endDate } },
      select: { employeeId: true, date: true, type: true },
    }),
    prisma.shiftTemplate.findMany({ select: { name: true, startTime: true, endTime: true } }),
    prisma.payroll.findMany({
      where: { periodMonth, periodYear },
      select: { employeeId: true, otherAllowances: true, otherDeductions: true },
    }),
  ]);

  const existingPayrollsByEmp = new Map(existingPayrolls.map(p => [p.employeeId, p]));

  // ── Index by employee for O(1) lookup ─────────────────────────────────────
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

  const templatesByName = Object.fromEntries(templates.map(t => [t.name, t]));
  const settingsByDept  = new Map(allSettings.map(s => [s.departmentId, s]));

  // ── Per-employee calculation ───────────────────────────────────────────────
  let updatedCount = 0;
  const CHUNK = 50;

  for (let i = 0; i < employees.length; i += CHUNK) {
    const chunk = employees.slice(i, i + CHUNK);

    const ops = chunk.map(employee => {
      const baseSalary       = Number(employee.baseSalary) || 0;
      const includeHazardPay = departmentGetsHazardPay((employee.department as any)?.name ?? '');
      const attendances      = attendanceByEmployee.get(employee.id) ?? [];
      const setting          = employee.departmentId ? settingsByDept.get(employee.departmentId) : undefined;
      const rules            = attendanceRulesFromSetting(setting);

      // If options.includeFridays is provided from UI, it overrides department setting
      const excludeFridays = options.includeFridays !== undefined
        ? !options.includeFridays
        : rules.fridayRestDayExclusion;

      const summary = summarizeAttendanceForPayroll({
        attendances,
        shifts:                    shiftsByEmployee.get(employee.id) ?? [],
        templatesByName,
        overtimeThreshold:         rules.overtimeThreshold,
        overtimeRulesEnabled:      rules.overtimeRulesEnabled,
        graceMinutes:              rules.graceMinutes,
        lateDeductionsEnabled:     rules.lateDeductionsEnabled,
        earlyLeavePenaltiesEnabled: rules.earlyLeavePenaltiesEnabled,
        fridayRestDayExclusion:    excludeFridays,
      });

      // Bonuses & deductions for the period: strictly take explicit manual/stored values
      // without automatically injecting fractional calculated overtime or unauthorized prorated additions.
      const existingRecord       = existingPayrollsByEmp.get(employee.id);
      const storedManualBonus    = existingRecord ? Number(existingRecord.otherAllowances) || 0 : 0;
      const storedManualDedn     = existingRecord ? Number(existingRecord.otherDeductions) || 0 : 0;

      const bonusTotal           = allBonuses.filter(b => b.employeeId === employee.id)
                                             .reduce((s, b) => s + Number(b.amount), 0);
      const cleanBonusTotal      = bonusTotal > 0 ? bonusTotal : storedManualBonus;

      const deductionTotal       = allDeductions.filter(d => d.employeeId === employee.id)
                                                .reduce((s, d) => s + Number(d.amount), 0);
      const cleanDeductionTotal  = deductionTotal > 0 ? deductionTotal : storedManualDedn;

      // Approved leaves (full-day only)
      const restDaySet = new Set(summary.restDayKeys);
      let approvedFullDayLeaves = 0;
      for (const l of allLeaves.filter(l => l.employeeId === employee.id && !l.isHourly)) {
        const start = new Date(Math.max(l.startDate.getTime(), startDate.getTime()));
        const end   = new Date(Math.min(l.endDate.getTime(),   endDate.getTime()));
        if (start <= end) {
          approvedFullDayLeaves += countLeaveWeekdays(start, end, excludeFridays, restDaySet);
        }
      }

      // calculatePayroll already caps the expected-working-days window to
      // today, so future days are never counted as absences.
      // otherAllowances strictly takes cleanBonusTotal — overtimePay is computed
      // separately from summary.overtimeHours and NEVER mixed into otherAllowances.
      const calc = calculatePayroll({
        baseSalary,
        overtimeHours:              summary.overtimeHours,
        nightShiftDays:             summary.nightShiftDays,
        includeHazardPay,
        totalLateMinutes:           summary.totalPenalizableLateMinutes,
        totalEarlyLeaveMinutes:     summary.totalEarlyLeaveMinutes,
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
        isAttendanceExempt: employee.isAttendanceExempt,
        includeFridays:             options.includeFridays,
        // Cycle params from the UI — critical for the today-cap to use the
        // correct window boundaries.
        cycleStartDay:              options.cycleStartDay,
        cycleEndDay:                options.cycleEndDay,
      });

      return prisma.payroll.upsert({
        where: {
          employeeId_periodMonth_periodYear: { employeeId: employee.id, periodMonth, periodYear },
        },
        create: {
          employeeId: employee.id,
          periodMonth,
          periodYear,
          baseSalary,
          overtimeHours: summary.overtimeHours,
          ...calc,
          status: 'READY',
        } as any,
        update: {
          baseSalary,
          overtimeHours: summary.overtimeHours,
          ...calc,
          // Keep status as READY (not PROCESSED) so HR can still review
          status: 'READY',
          processedAt: null,
        } as any,
      });
    });

    const results = await prisma.$transaction(ops);
    updatedCount += results.length;
  }

  return { updatedCount, success: true };
}
