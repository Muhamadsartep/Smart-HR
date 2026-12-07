import prisma from '../prisma.js';
import { ensureAttendanceSettingColumns } from './ensureAttendanceSettings.js';
import {
  calculatePayroll,
  departmentGetsHazardPay,
  summarizeAttendanceForPayroll,
  countLeaveWeekdays,
  attendanceRulesFromSetting,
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
  await ensureAttendanceSettingColumns();
  const periodMonth = month;
  const periodYear  = year;

  // ── Query bounds: ALWAYS the strict calendar month ────────────────────────
  //
  // CRITICAL: DB queries for attendance, bonuses, deductions, shifts and leaves
  // must use the exact calendar month boundaries (day 1 → last day of month),
  // completely ignoring cycleStartDay/cycleEndDay.
  //
  // Reason: a cycle window of Sep 26 → Oct 25 would make `startDate` fall on
  // Sep 26, pulling in Sep 26-30 attendance, a Sep 30 bonus, and Sep deductions
  // into October's payroll. Calendar-month scoping is the only correct anchor.
  //
  // cycleStartDay/cycleEndDay are still forwarded to calculatePayroll() below
  // so the daily-rate denominator and mid-month today-cap use the right window.
  const queryStart = new Date(`${periodYear}-${String(periodMonth).padStart(2, '0')}-01T00:00:00.000Z`);
  const lastDayOfMonth = new Date(Date.UTC(periodYear, periodMonth, 0)).getUTCDate();
  const queryEnd = new Date(
    `${periodYear}-${String(periodMonth).padStart(2, '0')}-${String(lastDayOfMonth).padStart(2, '0')}T23:59:59.999Z`,
  );
  // Aliases used by leave clamping logic below (preserved for readability).
  const startDate = queryStart;
  const endDate   = queryEnd;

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
    // Attendance: strict calendar-month date range.
    prisma.attendance.findMany({
      where: { date: { gte: queryStart, lte: queryEnd } },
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
    // Bonus: filter by periodMonth/periodYear — the schema's authoritative
    // indexed fields. A bonus.date on Sep 30 with periodMonth=10 belongs to
    // October; using the date range would incorrectly exclude or include it.
    prisma.bonus.findMany({
      where: { periodMonth, periodYear },
    }),
    // RecurringDeduction: filter by periodMonth/periodYear — NOT createdAt.
    // createdAt is the row-creation timestamp and has no semantic relationship
    // to the payroll period the deduction targets.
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
    // Shifts: strict calendar-month date range.
    prisma.shift.findMany({
      where: { date: { gte: queryStart, lte: queryEnd } },
      select: { employeeId: true, date: true, type: true },
    }),
    prisma.shiftTemplate.findMany({ select: { name: true, startTime: true, endTime: true } }),
    prisma.payroll.findMany({
      where: { periodMonth, periodYear },
      select: { employeeId: true, status: true, otherAllowances: true, otherDeductions: true, isDeductionForgiven: true },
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
        allowedBreakMinutes:       rules.allowedBreakMinutes,
        deductExcessBreakOnly:     rules.deductExcessBreakOnly,
      });

      // Bonuses & deductions for the period: take ONLY period-scoped DB records.
      // We do NOT fall back to the previously stored payroll values because:
      //  1. Those values may belong to a different (prior) month's adjustments.
      //  2. The queries above are now date-filtered to [startDate, endDate] so
      //     period-specific bonuses/deductions are already complete.
      const bonusTotal          = allBonuses.filter(b => b.employeeId === employee.id)
                                             .reduce((s, b) => s + Number(b.amount), 0);
      const cleanBonusTotal     = bonusTotal;

      const deductionTotal      = allDeductions.filter(d => d.employeeId === employee.id)
                                               .reduce((s, d) => s + Number(d.amount), 0);
      const cleanDeductionTotal = deductionTotal;

      // Approved paid leaves (full-day only; UNPAID leaves must never credit +dailyRate)
      const restDaySet = new Set(summary.restDayKeys);
      let approvedFullDayLeaves = 0;
      for (const l of allLeaves.filter(l => l.employeeId === employee.id && !l.isHourly && l.type !== 'UNPAID')) {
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

      // Look up the existing payroll row solely to check if deductions were forgiven by HR.
      // We deliberately do NOT use existingRecord.otherAllowances / otherDeductions here —
      // period-scoped bonus and deduction totals come exclusively from the DB queries above.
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
          overtimeHours: summary.overtimeHours,
          ...dbCalc,
          absencePenalty: finalAbsencePenalty,
          latePenalty: finalLatePenalty,
          otherDeductions: finalOtherDeductions,
          netPay: finalNetPay,
          status: 'READY',
        } as any,
        update: {
          baseSalary,
          overtimeHours: summary.overtimeHours,
          ...dbCalc,
          absencePenalty: finalAbsencePenalty,
          latePenalty: finalLatePenalty,
          otherDeductions: finalOtherDeductions,
          netPay: finalNetPay,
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
