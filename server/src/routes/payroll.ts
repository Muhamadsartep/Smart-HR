import { Prisma } from '@prisma/client';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import prisma from '../prisma.js';
import { calculatePayroll, departmentGetsHazardPay, summarizeAttendanceForPayroll, countLeaveWeekdays, attendanceRulesFromSetting, resolveEffectivePayrollCycle, OVERTIME_RATE } from '../businessLogic.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';
import { serverNow } from '../lib/serverClock.js';
import { recalculatePayrollMonth } from '../lib/recalculatePayrollMonth.js';
import { snapshotPayrollHistory, snapshotActorFromRequest } from '../lib/snapshotPayrollHistory.js';
import { requireStrictAdmin, isStrictAdmin, isDeptHead, requirePermissionOrAdmin } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';
import { auditMiddleware } from '../middleware/audit.js';
import {
  calculatePayrollSchema, processAllPayrollSchema, recalculatePayrollSchema, updatePayrollStatusSchema, updatePayrollSchema } from '../schemas/index.js';

const router = Router();

/** Calendar Y-M-D in Asia/Baghdad so the cutoff matches hospital local time. */
function baghdadYmd(d = new Date()) {
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit' }).format(d).split('-').map(Number);
  return { year, month, day };
}

const LOCKED_PAYROLL_ERROR = 'مووچەی ئەم مانگە داخراوە و ناتوانرێت دەستکاری بکرێت';

function baghdadMonthBounds(periodYear: number, periodMonth: number): { periodStart: Date; periodEnd: Date } {
  const mm = String(periodMonth).padStart(2, '0');
  const lastDay = new Date(Date.UTC(periodYear, periodMonth, 0)).getUTCDate();
  return {
    periodStart: new Date(`${periodYear}-${mm}-01T00:00:00.000Z`),
    periodEnd:   new Date(`${periodYear}-${mm}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`),
  };
}

/** Payroll may be saved/processed only on or after the last day of the target month. */
function isPayrollWindowOpen(periodMonth: number, periodYear: number, now = new Date()): boolean {
  const { year, month, day } = baghdadYmd(now);
  if (year > periodYear) return true;
  if (year < periodYear) return false;
  if (month > periodMonth) return true;
  if (month < periodMonth) return false;
  const lastDay = new Date(Date.UTC(periodYear, periodMonth, 0)).getUTCDate();
  return day >= lastDay;
}

function rejectIfPayrollTooEarly(res: Response, periodMonth: number, periodYear: number) {
  if (isPayrollWindowOpen(periodMonth, periodYear)) return false;
  const lastDay = new Date(Date.UTC(periodYear, periodMonth, 0)).getUTCDate();
  res.status(400).json({
    error: `Payroll cannot be processed before the ${lastDay}th of the selected month.`,
    code: 'PAYROLL_TOO_EARLY',
    earliestDate: `${periodYear}-${String(periodMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}` });
  return true;
}

// Audit every payroll mutation (CREATE / UPDATE / DELETE).
router.use(auditMiddleware('Payroll'));

// ── Strict linear status state machine ───────────────────────────────────────
const ALLOWED_STATUS_TRANSITIONS: Record<string, string[]> = {
  READY:         ['REVIEW_NEEDED'],
  REVIEW_NEEDED: ['APPROVED'],
  APPROVED:      ['PROCESSED'],
  PROCESSED:     [] };

// ── PAYROLL IS SUPER_ADMIN ONLY ───────────────────────────────────────────────
// HR_MANAGER is explicitly excluded from ALL payroll routes — both reading
// and writing. Only SUPER_ADMIN / ADMIN / TENANT_ADMIN may access financial data.
//
// Employees may read their OWN payslips; department heads may read their
// department's payslips. Any write action (calculate, process, adjust status,
// manual update) requires SUPER_ADMIN.

// ── GET payroll records ───────────────────────────────────────────────────────
router.get('/', requirePermissionOrAdmin('page:payroll'), async (req: Request, res: Response) => {
  try {
    const { month, year, department, status, employeeId } = req.query;
    const baghdadNow = baghdadYmd(new Date());
    const where: any = {
      periodMonth: month ? parseInt(month as string) : baghdadNow.month,
      periodYear:  year  ? parseInt(year  as string) : baghdadNow.year };
    if (employeeId) where.employeeId = employeeId as string;
    if (status)     where.status     = (status as string).toUpperCase();
    if (department) where.employee   = { departmentId: department as string };

    // ── IDOR / least-privilege scope ─────────────────────────────────────────
    // SUPER_ADMIN / ADMIN / TENANT_ADMIN → unrestricted
    // HR_MANAGER                         → own payslip only (no cross-org access)
    // DEPT_HEAD                          → own department only
    // STAFF / ACCOUNTING                 → own payslip only
    const strictAdmin = isStrictAdmin(req);
    const deptHead    = isDeptHead(req);

    if (!strictAdmin) {
      if (deptHead) {
        where.employee = { departmentId: req.user.departmentId };
      } else {
        // HR_MANAGER falls here — can only see their own payslip
        where.employeeId = req.user.id;
      }
    }

    // Never surface archived / inactive employees or test fixtures on the payroll list
    where.employee = {
      ...(where.employee || {}),
      isActive: true,
      status: 'ACTIVE',
      NOT: [
        { firstName: { equals: 'Jest', mode: 'insensitive' } },
        { lastName: { equals: 'Fixture', mode: 'insensitive' } },
        { email: { contains: 'jest.fixture', mode: 'insensitive' } },
        { employeeId: { contains: 'JEST', mode: 'insensitive' } },
        { jobTitle: { contains: 'automated test', mode: 'insensitive' } },
      ],
    };

    const limit  = req.query.limit  ? Math.min(parseInt(req.query.limit  as string, 10), 500) : 500;
    const offset = req.query.offset ? Math.max(parseInt(req.query.offset as string, 10), 0)   : 0;

    const records = await prisma.payroll.findMany({
      where,
      select: {
        id: true, periodMonth: true, periodYear: true, baseSalary: true,
        overtimeHours: true, grossPay: true, netPay: true,
        taxDeduction: true, insuranceDeduction: true, otherDeductions: true,
        otherAllowances: true, overtimePay: true, nightShiftAllowance: true,
        hazardAllowance: true, totalLateMinutes: true, latePenalty: true,
        absentDays: true, absencePenalty: true,
        isDeductionForgiven: true, originalAbsencePenalty: true, originalLatePenalty: true,
        status: true, processedAt: true, notes: true,
        createdAt: true, employeeId: true,
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeId: true,
            jobTitle: true, avatar: true,
            department: { select: { id: true, name: true } } } } },
      orderBy: { createdAt: 'desc' },
      take:  limit,
      skip:  offset });

    // Inject unprocessed employees only for the current Baghdad calendar month
    const isCurrentPeriod =
      where.periodMonth === baghdadNow.month && where.periodYear === baghdadNow.year;
    if ((strictAdmin || deptHead) && !employeeId && isCurrentPeriod) {
      const activeEmployees = await prisma.employee.findMany({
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
          ...(deptHead ? { departmentId: req.user.departmentId } : {}) },
        include: { department: true } });
      const existingIds = new Set(records.map(r => r.employeeId));
      for (const emp of activeEmployees) {
        if (!existingIds.has(emp.id)) {
          records.push({
            id: `unprocessed-${emp.id}`,
            periodMonth: where.periodMonth,
            periodYear:  where.periodYear,
            baseSalary:  emp.baseSalary,
            overtimeHours: 0, grossPay: emp.baseSalary, netPay: emp.baseSalary,
            taxDeduction: 0, insuranceDeduction: 0, otherDeductions: 0,
            otherAllowances: 0, overtimePay: 0, nightShiftAllowance: 0,
            hazardAllowance: 0, totalLateMinutes: 0, latePenalty: 0,
            absentDays: 0, absencePenalty: 0, status: 'UNPROCESSED',
            processedAt: null, notes: null, createdAt: new Date(),
            employeeId: emp.id,
            employee: {
              id: emp.id, firstName: emp.firstName, lastName: emp.lastName,
              employeeId: emp.employeeId, jobTitle: emp.jobTitle, avatar: emp.avatar,
              department: emp.department ? { id: emp.department.id, name: emp.department.name } : null } } as any);
        }
      }
    }

    await ensureAttendanceSettingColumns();
    const allCycleSettings = await prisma.attendanceSetting.findMany({});
    const primaryCycleSetting =
      allCycleSettings.find((s) => s.payrollCycleMode === 'CUSTOM') || allCycleSettings[0] || null;
    const cycle = resolveEffectivePayrollCycle(where.periodYear as number, where.periodMonth as number, primaryCycleSetting);
    const startMonth = cycle.queryStart;
    const endMonth = cycle.queryEnd;

    const hourlyLeaves = await prisma.leave.groupBy({
      by: ['employeeId'],
      where: {
        type: 'HOURLY',
        status: 'APPROVED',
        startDate: { gte: startMonth, lte: endMonth }
      },
      _sum: { durationHours: true }
    });
    const hourlyLeaveMap = new Map(hourlyLeaves.map(h => [h.employeeId, Number(h._sum.durationHours || 0)]));

    records.forEach((r: any) => {
      r.totalHourlyLeaveHours = hourlyLeaveMap.get(r.employeeId) || 0;
    });

    const totalBase       = records.reduce((s, r) => s + Number(r.baseSalary), 0);
    const totalGross      = records.reduce((s, r) => s + Number(r.grossPay), 0);
    const totalNet        = records.reduce((s, r) => s + Number(r.netPay), 0);
    const totalDeductions = records.reduce((s, r) =>
      s + Number(r.taxDeduction) + Number(r.insuranceDeduction) + Number(r.otherDeductions) + Number(r.latePenalty || 0) + Number(r.absencePenalty || 0), 0);

    res.json({
      records,
      summary: { totalBase, totalGross, totalNet, totalDeductions, count: records.length },
      cycleConfig: {
        mode: cycle.mode,
        startDay: cycle.startDay,
        endDay: cycle.endDay,
        startKey: cycle.startKey,
        endKey: cycle.endKey,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch payroll' });
  }
});

// ── GET latest active payroll period ──────────────────────────────────────────
router.get('/latest-period', async (req: Request, res: Response) => {
  try {
    const now = new Date();
    // Find the latest unprocessed payroll record
    const latestUnprocessed = await prisma.payroll.findFirst({
      where: { status: { not: 'PROCESSED' } },
      orderBy: [ { periodYear: 'asc' }, { periodMonth: 'asc' } ] });

    if (latestUnprocessed) {
      return res.json({ periodMonth: latestUnprocessed.periodMonth, periodYear: latestUnprocessed.periodYear });
    }

    // If all are processed, check the absolute latest record
    const latest = await prisma.payroll.findFirst({
      where: {  },
      orderBy: [ { periodYear: 'desc' }, { periodMonth: 'desc' } ] });

    if (latest) {
      let m = latest.periodMonth;
      let y = latest.periodYear;
      if (latest.status === 'PROCESSED') {
        m = m === 12 ? 1 : m + 1;
        y = m === 1 ? y + 1 : y;
      }
      return res.json({ periodMonth: m, periodYear: y });
    }

    // Default to current month
    return res.json({ periodMonth: now.getMonth() + 1, periodYear: now.getFullYear() });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to get latest period' });
  }
});

// ── Immutable payroll run history ─────────────────────────────────────────────
router.get('/history', requirePermissionOrAdmin('page:payroll'), async (req: Request, res: Response) => {
  try {
    const month = req.query.month ? parseInt(String(req.query.month), 10) : undefined;
    const year = req.query.year ? parseInt(String(req.query.year), 10) : undefined;
    const where: Record<string, unknown> = {};
    if (Number.isInteger(month) && month! >= 1 && month! <= 12) where.periodMonth = month;
    if (Number.isInteger(year) && year! >= 2000) where.periodYear = year;

    const runs = await prisma.payrollHistory.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        periodMonth: true,
        periodYear: true,

        employeeCount: true,
        totalNet: true,
        totalBase: true,
        totalLatePenalty: true,
        totalDeductions: true,
        createdByName: true,
        createdAt: true,
      },
    });
    res.json({ records: runs });
  } catch (error) {
    console.error('[Payroll History List Error]:', error);
    res.status(500).json({ error: 'Failed to fetch payroll history' });
  }
});

router.get('/history/:id', requirePermissionOrAdmin('page:payroll'), async (req: Request, res: Response) => {
  try {
    const run = await prisma.payrollHistory.findFirst({
      where: { id: String(req.params.id) },
      include: { items: { orderBy: { lastName: 'asc' } } },
    });
    if (!run) return res.status(404).json({ error: 'Payroll history run not found' });
    res.json(run);
  } catch (error) {
    console.error('[Payroll History Detail Error]:', error);
    res.status(500).json({ error: 'Failed to fetch payroll history run' });
  }
});

// ── GET single payroll record (IDOR-protected) ────────────────────────────────
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const record = await prisma.payroll.findFirst({
      where: { id: String(req.params.id) },
      include: { employee: { include: { department: true } } } });
    if (!record) return res.status(404).json({ error: 'Payroll record not found' });

    // IDOR guard: SUPER_ADMIN unrestricted; HR_MANAGER sees OWN payslip only;
    // DEPT_HEAD sees their department's payslips; STAFF sees own only.
    const strictAdmin = isStrictAdmin(req);
    const deptHead    = isDeptHead(req);

    if (!strictAdmin) {
      if (deptHead) {
        if (!record.employee || record.employee.departmentId !== req.user.departmentId) {
          return res.status(403).json({ error: 'Forbidden: you may only access payslips for employees in your department.' });
        }
      } else if (record.employeeId !== req.user.id) {
        // HR_MANAGER and STAFF both fall here — own payslip only
        return res.status(403).json({ error: 'Forbidden: you may only access your own payslip.' });
      }
    }

    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch payroll record' });
  }
});

// ── Calculate individual payroll ──────────────────────────────────────────────
router.post('/calculate', requirePermissionOrAdmin('action:payroll:edit'), validate(calculatePayrollSchema), async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const {
      employeeId, month, year,
      overtimeHours = 0, nightShiftDays = 0,
      otherAllowances = 0, otherDeductions = 0 } = req.body;

    if (!employeeId) return res.status(400).json({ error: 'employeeId required' });

    const baghdadNow = baghdadYmd(new Date());
    const periodMonth = month || baghdadNow.month;
    const periodYear  = year  || baghdadNow.year;
    if (rejectIfPayrollTooEarly(res, periodMonth, periodYear)) return;

    const employee = await prisma.employee.findFirst({
      where: { id: employeeId, isActive: true, status: 'ACTIVE' },
      include: { department: true } });
    if (!employee) return res.status(404).json({ error: 'Employee not found' });

    const toNum = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
    const baseSalary = toNum(employee.baseSalary);
    const includeHazardPay = departmentGetsHazardPay((employee.department as any)?.name || '');

    const deptSetting = employee.departmentId
      ? await prisma.attendanceSetting.findUnique({ where: { departmentId: employee.departmentId } })
      : await prisma.attendanceSetting.findFirst({});
    const cycle = resolveEffectivePayrollCycle(periodYear, periodMonth, deptSetting);
    const periodStart = cycle.queryStart;
    const periodEnd = cycle.queryEnd;

    const [attendanceRecords, leaveRecords, shiftRecords, approvedOtRecords, templates, bonusRecords, deductionRecords, existingPayroll] = await Promise.all([
      prisma.attendance.findMany({
        where: { employeeId, date: { gte: periodStart, lte: periodEnd } },
        select: { lateMinutes: true, earlyLeaveMinutes: true, excessBreakMinutes: true, date: true, hoursWorked: true, shiftType: true, checkIn: true, checkOut: true, breakMinutes: true, status: true, isEarlyLeaveApproved: true } }),
      prisma.leave.findMany({
        where: {
          employeeId,
          status: 'APPROVED',
          isHourly: false,
          type: { not: 'UNPAID' },
          startDate: { lte: periodEnd },
          endDate: { gte: periodStart } },
        select: { startDate: true, endDate: true, type: true } }),
      prisma.shift.findMany({
        where: { employeeId, date: { gte: periodStart, lte: periodEnd } },
        select: { date: true, type: true } }),
      prisma.overtimeRequest.findMany({
        where: { employeeId, status: 'APPROVED', date: { gte: periodStart, lte: periodEnd } },
        select: { hours: true, rateMultiplier: true } }),
      prisma.shiftTemplate.findMany({ select: { name: true, startTime: true, endTime: true } }),
      prisma.bonus.findMany({
        where: cycle.mode === 'CUSTOM'
          ? { employeeId, OR: [{ periodMonth, periodYear }, { date: { gte: periodStart, lte: periodEnd } }] }
          : { employeeId, periodMonth, periodYear } }),
      prisma.recurringDeduction.findMany({
        where: { employeeId, active: true, periodMonth, periodYear } }),
      prisma.payroll.findFirst({
        where: { employeeId, periodMonth, periodYear },
        select: { status: true, otherAllowances: true, otherDeductions: true } }),
    ]);

    if (existingPayroll?.status === 'PROCESSED') {
      return res.status(400).json({ error: LOCKED_PAYROLL_ERROR });
    }

    const rules = attendanceRulesFromSetting(deptSetting);
    const templatesByName = Object.fromEntries(templates.map(t => [t.name, t]));
    const summary = summarizeAttendanceForPayroll({
      attendances: attendanceRecords,
      shifts: shiftRecords,
      templatesByName,
      overtimeThreshold: rules.overtimeThreshold,
      overtimeRulesEnabled: rules.overtimeRulesEnabled,
      overtimeMode: rules.overtimeMode,
      graceMinutes: rules.graceMinutes,
      graceMode: rules.graceMode,
      lateDeductionsEnabled: rules.lateDeductionsEnabled,
      earlyLeavePenaltiesEnabled: rules.earlyLeavePenaltiesEnabled,
      fridayRestDayExclusion: rules.fridayRestDayExclusion,
      allowedBreakMinutes: rules.allowedBreakMinutes,
      deductExcessBreakOnly: rules.deductExcessBreakOnly,
      multiPunchMode: rules.multiPunchMode,
    });

    const restDaySet = new Set(summary.restDayKeys);
    let approvedFullDayLeaves = 0;
    for (const l of leaveRecords) {
      const start = new Date(Math.max(l.startDate.getTime(), periodStart.getTime()));
      const end = new Date(Math.min(l.endDate.getTime(), periodEnd.getTime()));
      if (start <= end) approvedFullDayLeaves += countLeaveWeekdays(start, end, rules.fridayRestDayExclusion, restDaySet);
    }

    // Strictly take explicit manual value entered or stored for the employee,
    // without automatically injecting fractional calculated overtime or unauthorized additions.
    const storedBonusTotal = bonusRecords.reduce((sum, b) => sum + Number(b.amount), 0);
    const resolvedOtherAllowances = req.body.otherAllowances !== undefined
      ? toNum(req.body.otherAllowances)
      : storedBonusTotal;

    const storedDeductionTotal = deductionRecords.reduce((sum, d) => sum + Number(d.amount), 0);
    const resolvedOtherDeductions = req.body.otherDeductions !== undefined
      ? toNum(req.body.otherDeductions)
      : storedDeductionTotal;

    // ── In-progress shift params ────────────────────────────────────────────────────────────
    // Detect whether today already has a clock-in so businessLogic can decide
    // whether to apply a provisional late penalty instead of a full absence day.
    const todayBaghdad = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(serverNow());
    const todayRecord  = attendanceRecords.find(r =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date(r.date)) === todayBaghdad
    );
    const todayHasClockIn = Boolean(todayRecord?.checkIn);

    // Resolve today's shift template to get shift start/end wall-clock minutes.
    const todayShiftRow = shiftRecords.find(s =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date(s.date)) === todayBaghdad
    );
    const todayTemplate = todayShiftRow ? templatesByName[todayShiftRow.type] : undefined;
    let todayShiftStartMins: number | undefined;
    let todayShiftEndMins:   number | undefined;
    if (todayTemplate?.startTime && todayTemplate?.endTime) {
      const parseTime = (t: string) => {
        const [h, m] = t.split(':').map(Number);
        return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : undefined;
      };
      todayShiftStartMins = parseTime(todayTemplate.startTime);
      todayShiftEndMins   = parseTime(todayTemplate.endTime);
    }

    const approvedOtHours = approvedOtRecords.reduce((s, r) => s + (Number(r.hours) || 0), 0);
    const approvedOtWeighted = approvedOtRecords.reduce(
      (s, r) => s + (Number(r.hours) || 0) * (Number(r.rateMultiplier) || OVERTIME_RATE),
      0,
    );
    const autoOtHours = rules.overtimeMode === 'AUTO_FROM_PUNCH' ? summary.overtimeHours : 0;
    const resolvedOvertimeHours = req.body.overtimeHours !== undefined
      ? toNum(overtimeHours)
      : parseFloat((approvedOtHours + autoOtHours).toFixed(2));
    const resolvedWeightedOvertimeHours = req.body.overtimeHours !== undefined
      ? toNum(overtimeHours) * OVERTIME_RATE
      : approvedOtWeighted + autoOtHours * OVERTIME_RATE;

    const calc = calculatePayroll({
      baseSalary,
      overtimeHours:    resolvedOvertimeHours,
      weightedOvertimeHours: resolvedWeightedOvertimeHours,
      nightShiftDays:   toNum(nightShiftDays) || summary.nightShiftDays,
      includeHazardPay,
      otherAllowances:  resolvedOtherAllowances,
      otherDeductions:  resolvedOtherDeductions,
      totalLateMinutes: summary.totalPenalizableLateMinutes,
      totalEarlyLeaveMinutes: summary.totalEarlyLeaveMinutes,
      shortfallDayFraction: summary.shortfallDayFraction,
      shiftDurationMinutes: summary.averageShiftDurationMinutes,
      periodMonth,
      periodYear,
      uniqueAttendanceDays: summary.uniqueAttendanceDays,
      approvedFullDayLeaves,
      fridayOverrideDays: summary.fridayOverrideCount,
      fridayOverrideDateKeys: summary.fridayOverrideKeys,
      restDayKeys: summary.restDayKeys,
      excludeFridays: rules.fridayRestDayExclusion,
      isAttendanceExempt: employee.isAttendanceExempt,
      cycleMode: cycle.mode,
      cycleStartDay: cycle.startDay,
      cycleEndDay: cycle.endDay,
      // In-progress shift: prevents premature full-day absence for today
      todayHasClockIn,
      todayShiftStartMins,
      todayShiftEndMins,
    });

    const { lateMinutes: _discardLate, ...dbCalc } = calc;

    const payroll = await prisma.payroll.upsert({
      where: {
        employeeId_periodMonth_periodYear: { employeeId, periodMonth, periodYear } },
      create: {
        employeeId, periodMonth, periodYear,
        baseSalary, overtimeHours: resolvedOvertimeHours,
        ...dbCalc, status: 'READY' } as any,
      update: {
        baseSalary, overtimeHours: resolvedOvertimeHours,
        ...dbCalc, status: 'READY', processedAt: null } as any,
      include: { employee: { include: { department: true } } } });

    res.status(201).json({ message: 'Payroll calculated successfully', payroll });
  } catch (error) {
    console.error('[Payroll Process Error]:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to calculate payroll' });
  }
});

// ── Bulk status update (Submit / Process) ───────────────────────────────────
router.post(['/process-all', '/submit-for-approval'], requirePermissionOrAdmin('action:payroll:edit'), validate(processAllPayrollSchema), async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const { month, year } = req.body;
    const baghdadNow = baghdadYmd(new Date());
    const periodMonth = month || baghdadNow.month;
    const periodYear  = year  || baghdadNow.year;
    if (rejectIfPayrollTooEarly(res, periodMonth, periodYear)) return;

    const allSettings = await prisma.attendanceSetting.findMany({});
    const primaryCycleSetting =
      allSettings.find((s) => s.payrollCycleMode === 'CUSTOM') || allSettings[0] || null;
    const cycle = resolveEffectivePayrollCycle(periodYear, periodMonth, primaryCycleSetting);
    const startDate = cycle.queryStart;
    const endDate = cycle.queryEnd;

    const [employees, allAttendance, allBonuses, allDeductions, allLeaves, allShifts, allOvertimeRequests, templates, existingPayrolls] = await Promise.all([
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
          id: true, baseSalary: true, departmentId: true, isAttendanceExempt: true,
          department: { select: { name: true } } } }),
      prisma.attendance.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        select: { employeeId: true, hoursWorked: true, shiftType: true, lateMinutes: true, earlyLeaveMinutes: true, excessBreakMinutes: true, date: true, checkIn: true, checkOut: true, breakMinutes: true, status: true, isEarlyLeaveApproved: true } }),
      prisma.bonus.findMany({
        where: cycle.mode === 'CUSTOM'
          ? { OR: [{ periodMonth, periodYear }, { date: { gte: startDate, lte: endDate } }] }
          : { periodMonth, periodYear } }),
      prisma.recurringDeduction.findMany({
        where: { active: true, periodMonth, periodYear } }),
      prisma.leave.findMany({
        where: { 
          status: 'APPROVED',
          isHourly: false,
          type: { not: 'UNPAID' },
          startDate: { lte: endDate },
          endDate: { gte: startDate }
        } }),
      prisma.shift.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        select: { employeeId: true, date: true, type: true } }),
      prisma.overtimeRequest.findMany({
        where: { status: 'APPROVED', date: { gte: startDate, lte: endDate } },
        select: { employeeId: true, hours: true, rateMultiplier: true } }),
      prisma.shiftTemplate.findMany({ select: { name: true, startTime: true, endTime: true } }),
      prisma.payroll.findMany({
        where: { periodMonth, periodYear },
        select: { employeeId: true, status: true, otherAllowances: true, otherDeductions: true } }),
    ]);

    const existingPayrollsByEmp = new Map(existingPayrolls.map(p => [p.employeeId, p]));

    const attendanceByEmployee = new Map<string, typeof allAttendance>();
    for (const a of allAttendance) {
      const list = attendanceByEmployee.get(a.employeeId) || [];
      list.push(a);
      attendanceByEmployee.set(a.employeeId, list);
    }

    const shiftsByEmployee = new Map<string, typeof allShifts>();
    for (const s of allShifts) {
      const list = shiftsByEmployee.get(s.employeeId) || [];
      list.push(s);
      shiftsByEmployee.set(s.employeeId, list);
    }

    const templatesByName = Object.fromEntries(templates.map(t => [t.name, t]));
    
    const settingsByDept = new Map(allSettings.map(s => [s.departmentId, s]));

    const unprocessedEmployees = employees.filter(
      e => existingPayrollsByEmp.get(e.id)?.status !== 'PROCESSED'
    );
    if (unprocessedEmployees.length === 0 && existingPayrolls.some(p => p.status === 'PROCESSED')) {
      return res.status(400).json({ error: LOCKED_PAYROLL_ERROR });
    }

    // Process in chunks of 50 to prevent DB connection pool exhaustion
    const CHUNK_SIZE = 50;
    const results: any[] = [];
    for (let i = 0; i < unprocessedEmployees.length; i += CHUNK_SIZE) {
      const chunk = unprocessedEmployees.slice(i, i + CHUNK_SIZE);
      const operations = chunk.map((employee) => {
        const baseSalary       = Number(employee.baseSalary);
        const includeHazardPay = departmentGetsHazardPay((employee.department as any)?.name);
        const attendances      = attendanceByEmployee.get(employee.id) || [];
        const setting          = employee.departmentId ? settingsByDept.get(employee.departmentId) : undefined;
        
        const rules = attendanceRulesFromSetting(setting);

        const summary = summarizeAttendanceForPayroll({
          attendances,
          shifts: shiftsByEmployee.get(employee.id) || [],
          templatesByName,
          overtimeThreshold: rules.overtimeThreshold,
          overtimeRulesEnabled: rules.overtimeRulesEnabled,
          overtimeMode: rules.overtimeMode,
          graceMinutes: rules.graceMinutes,
          graceMode: rules.graceMode,
          lateDeductionsEnabled: rules.lateDeductionsEnabled,
          earlyLeavePenaltiesEnabled: rules.earlyLeavePenaltiesEnabled,
          fridayRestDayExclusion: rules.fridayRestDayExclusion,
          allowedBreakMinutes: rules.allowedBreakMinutes,
          deductExcessBreakOnly: rules.deductExcessBreakOnly,
          multiPunchMode: rules.multiPunchMode,
        });

        const empApprovedOt = allOvertimeRequests.filter(o => o.employeeId === employee.id);
        const approvedOtHours = empApprovedOt.reduce((s, o) => s + (Number(o.hours) || 0), 0);
        const approvedOtWeighted = empApprovedOt.reduce(
          (s, o) => s + (Number(o.hours) || 0) * (Number(o.rateMultiplier) || OVERTIME_RATE),
          0,
        );
        const autoOtHours = rules.overtimeMode === 'AUTO_FROM_PUNCH' ? summary.overtimeHours : 0;
        const overtimeHours = parseFloat((approvedOtHours + autoOtHours).toFixed(2));
        const weightedOvertimeHours = approvedOtWeighted + autoOtHours * OVERTIME_RATE;
        const nightShiftDays = summary.nightShiftDays;
        const totalLateMinutes = summary.totalPenalizableLateMinutes;

        // 2. Dynamic Bonuses & Deductions: strictly assign computed period totals
        // (including 0 when the last bonus or deduction has been removed/disabled).
        const employeeBonuses = allBonuses.filter(b => b.employeeId === employee.id);
        const otherAllowances = employeeBonuses.reduce((sum, b) => sum + Number(b.amount), 0);

        const employeeDeductions = allDeductions.filter(d => d.employeeId === employee.id);
        const otherDeductions = employeeDeductions.reduce((sum, d) => sum + Number(d.amount), 0);

        // 3. Absence & Leave — Fridays, rostered days off, and UNPAID leaves excluded
        const employeeLeaves = allLeaves.filter(l => l.employeeId === employee.id && !l.isHourly && l.type !== 'UNPAID');
        const restDaySet = new Set(summary.restDayKeys);
        let approvedFullDayLeaves = 0;
        
        employeeLeaves.forEach(l => {
          const start = new Date(Math.max(l.startDate.getTime(), startDate.getTime()));
          const end = new Date(Math.min(l.endDate.getTime(), endDate.getTime()));
          if (start <= end) approvedFullDayLeaves += countLeaveWeekdays(start, end, rules.fridayRestDayExclusion, restDaySet);
        });

        const calc = calculatePayroll({ 
          baseSalary, overtimeHours, weightedOvertimeHours, nightShiftDays, includeHazardPay, 
          totalLateMinutes, totalEarlyLeaveMinutes: summary.totalEarlyLeaveMinutes,
          shortfallDayFraction: summary.shortfallDayFraction,
          shiftDurationMinutes: summary.averageShiftDurationMinutes,
          otherAllowances, otherDeductions, 
          periodMonth, periodYear,
          uniqueAttendanceDays: summary.uniqueAttendanceDays,
          approvedFullDayLeaves,
          fridayOverrideDays: summary.fridayOverrideCount,
          fridayOverrideDateKeys: summary.fridayOverrideKeys,
          restDayKeys: summary.restDayKeys,
          excludeFridays: rules.fridayRestDayExclusion,
          isAttendanceExempt: employee.isAttendanceExempt,
          cycleMode: cycle.mode,
          cycleStartDay: cycle.startDay,
          cycleEndDay: cycle.endDay,
        });

        const { lateMinutes: _discardLate, ...dbCalc } = calc;

        return prisma.payroll.upsert({
          where: {
            employeeId_periodMonth_periodYear: { employeeId: employee.id, periodMonth, periodYear } },
          create: {
            employeeId: employee.id, periodMonth, periodYear,
            baseSalary, overtimeHours, ...dbCalc, status: 'PROCESSED', processedAt: new Date(),
            isDeductionForgiven: false, originalLatePenalty: null, originalAbsencePenalty: null, forgivenByAdminId: null } as any,
          update: {
            baseSalary, overtimeHours, ...dbCalc, status: 'PROCESSED', processedAt: new Date(),
            isDeductionForgiven: false, originalLatePenalty: null, originalAbsencePenalty: null, forgivenByAdminId: null } as any });
      });
      const chunkResults = await prisma.$transaction(operations);
      results.push(...chunkResults);
    }

    const actor = await snapshotActorFromRequest(req);
    const history = await snapshotPayrollHistory(periodMonth, periodYear, actor);

    res.json({
      message:  `Payroll processed for ${results.length} employees`,
      count:    results.length,
      totalNet: results.reduce((s, r) => s + Number(r.netPay), 0),
      historyId: history.id });
  } catch (error) {
    console.error('[Payroll Process Error]:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to process payroll' });
  }
});

const forgiveDeductionsSchema = z.object({
  departmentIds: z.union([z.array(z.string()), z.literal('ALL')]),
  adminId: z.string(),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000),
});

// ── POST forgive deductions ───────────────────────────────────────────────────
router.post('/forgive', requirePermissionOrAdmin('action:payroll:edit'), validate(forgiveDeductionsSchema), async (req: Request, res: Response) => {
  try {
    const { departmentIds, adminId, month, year } = req.body;
    
    // 1. Generate/recalculate the payroll records for the month if they don't exist in the database yet.
    let existingRecords = await prisma.payroll.findMany({
      where: { periodMonth: month, periodYear: year }
    });

    if (existingRecords.length === 0) {
      await recalculatePayrollMonth(month, year, {});
      
      // 2. Explicitly INSERT those records into the database (e.g., as 'REVIEW_NEEDED') so they are permanently persisted.
      await prisma.payroll.updateMany({
        where: { periodMonth: month, periodYear: year },
        data: { status: 'REVIEW_NEEDED' }
      });
      
      existingRecords = await prisma.payroll.findMany({
        where: { periodMonth: month, periodYear: year }
      });
    }

    let recordsToUpdate = existingRecords;
    
    if (departmentIds !== 'ALL' && departmentIds.length > 0) {
      recordsToUpdate = await prisma.payroll.findMany({
        where: { 
          periodMonth: month, 
          periodYear: year,
          employee: { departmentId: { in: departmentIds } }
        }
      });
    }

    if (recordsToUpdate.length === 0) {
      return res.json({ message: 'No eligible records found to forgive.', count: 0 });
    }

    if (recordsToUpdate.some(r => r.status === 'PROCESSED')) {
      return res.status(400).json({ error: LOCKED_PAYROLL_ERROR });
    }

    // 3. Perform an explicit UPDATE query on the database for the selected departments (or all) 
    // to set latePenalty = 0, absencePenalty = 0, and otherDeductions = 0.
    // 4. Recalculate the netPay for those specific records and save the changes to the DB.
    const operations = recordsToUpdate.map(record => {
      const originalAbsencePenalty = Number(record.absencePenalty || 0);
      const originalLatePenalty = Number(record.latePenalty || 0);
      const originalOtherDeductions = Number(record.otherDeductions || 0);
      
      const amountToRestore = originalAbsencePenalty + originalLatePenalty + originalOtherDeductions;
      const newNetPay = Number(record.netPay) + amountToRestore;

      return prisma.payroll.update({
        where: { id: record.id },
        data: {
          absencePenalty: 0,
          latePenalty: 0,
          otherDeductions: 0,
          netPay: newNetPay,
          isDeductionForgiven: true,
          originalAbsencePenalty,
          originalLatePenalty,
          forgivenByAdminId: adminId
        }
      });
    });

    await prisma.$transaction(operations);

    res.json({ message: 'Deductions successfully forgiven and persisted to database.', count: recordsToUpdate.length });
  } catch (error) {
    console.error('Error forgiving deductions:', error);
    res.status(500).json({ error: 'Failed to forgive deductions' });
  }
});

// ── POST recalculate payroll ──────────────────────────────────────────────────
// This performs a heavy attendance aggregation to derive the actual absentDays +
// lateMinutes + earlyLeaveMinutes totals. Not gated by the 28th - HR needs
// this after attendance edits, before the save window opens.
router.post('/recalculate', requirePermissionOrAdmin('action:payroll:edit'), validate(recalculatePayrollSchema), async (req: Request, res: Response) => {
  try {
    const now = new Date();
    const month = Number(req.body.month) || now.getMonth() + 1;
    const year = Number(req.body.year) || now.getFullYear();
    const cycleStartDay = req.body.cycleStartDay != null ? Number(req.body.cycleStartDay) : undefined;
    const cycleEndDay = req.body.cycleEndDay != null ? Number(req.body.cycleEndDay) : undefined;
    const includeFridays = req.body.includeFridays !== undefined
      ? (typeof req.body.includeFridays === 'string' ? req.body.includeFridays === 'true' : Boolean(req.body.includeFridays))
      : undefined;

    const result = await recalculatePayrollMonth(month, year, {
      cycleStartDay,
      cycleEndDay,
      includeFridays,
    });

    // Check if a PayrollHistory record for this month and year already exists in the database
    let historyId: string | null = null;
    let historyUpdated = false;
    const existingHistory = await prisma.payrollHistory.findUnique({
      where: {
        periodMonth_periodYear: {
          periodMonth: month,
          periodYear: year,
        },
      },
      select: { id: true, createdByName: true },
    });

    // If it exists, automatically update (upsert/refresh) that history snapshot and its associated items (PayrollHistoryItem)
    if (existingHistory) {
      const actor = (await snapshotActorFromRequest(req)) || existingHistory.createdByName || 'System';
      const history = await snapshotPayrollHistory(month, year, actor);
      historyId = history.id;
      historyUpdated = true;
    }

    res.json({
      message: `Payroll recalculated for ${result.updatedCount} employees`,
      ...result,
      historyId,
      historyUpdated,
    });
  } catch (error) {
    console.error('[Payroll Recalculate Error]:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to recalculate payroll' });
  }
});

// ── Update individual status ──────────────────────────────────────────────────
router.patch('/:id/status', requirePermissionOrAdmin('action:payroll:edit'), validate(updatePayrollStatusSchema), async (req: Request, res: Response) => {
  try {
    const { status } = req.body;

    const existing = await prisma.payroll.findFirst({ where: { id: String(req.params.id) } });
    if (!existing) return res.status(404).json({ error: 'Payroll record not found' });

    const allowed = ALLOWED_STATUS_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(status)) {
      return res.status(400).json({
        error:         `Invalid status transition: cannot move from ${existing.status} to ${status}.`,
        currentStatus: existing.status,
        allowedNext:   allowed });
    }

    const record = await prisma.payroll.update({
      where: { id: String(req.params.id) } as any,
      data: {
        status,
        processedAt: status === 'PROCESSED' ? new Date() : undefined },
      include: { employee: true } });
    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update payroll status' });
  }
});

// ── Update specific payroll fields (manual adjustment) ────────────────────────
router.put('/:id', requirePermissionOrAdmin('action:payroll:edit'), validate(updatePayrollSchema), async (req: Request, res: Response) => {
  try {
    const { overtimeHours, nightShiftDays, otherAllowances, otherDeductions, notes } = req.body;

    const existing = await prisma.payroll.findFirst({
      where: { id: String(req.params.id) },
      include: { employee: { include: { department: true } } } });
    if (!existing) return res.status(404).json({ error: 'Record not found' });
    if (existing.status === 'PROCESSED') {
      return res.status(400).json({ error: LOCKED_PAYROLL_ERROR });
    }

    const baseSalary       = Number(existing.baseSalary);
    const includeHazardPay = departmentGetsHazardPay((existing.employee as any).department.name);

    // Re-query attendance using the configured DB cycle window (CALENDAR or CUSTOM).
    await ensureAttendanceSettingColumns();
    const deptSetting = existing.employee.departmentId
      ? await prisma.attendanceSetting.findUnique({ where: { departmentId: existing.employee.departmentId } })
      : await prisma.attendanceSetting.findFirst({});
    const cycle = resolveEffectivePayrollCycle(existing.periodYear, existing.periodMonth, deptSetting);
    const periodStart = cycle.queryStart;
    const periodEnd = cycle.queryEnd;

    const [lateRecords, leaveRecords, shiftRecords, templates] = await Promise.all([
      prisma.attendance.findMany({
        where: { employeeId: existing.employeeId, date: { gte: periodStart, lte: periodEnd } },
        select: { lateMinutes: true, earlyLeaveMinutes: true, excessBreakMinutes: true, date: true, hoursWorked: true, shiftType: true, checkIn: true, checkOut: true, breakMinutes: true, status: true, isEarlyLeaveApproved: true } }),
      prisma.leave.findMany({
        where: {
          employeeId: existing.employeeId,
          status: 'APPROVED',
          isHourly: false,
          type: { not: 'UNPAID' },
          startDate: { lte: periodEnd },
          endDate: { gte: periodStart },
        },
        select: { startDate: true, endDate: true },
      }),
      prisma.shift.findMany({
        where: { employeeId: existing.employeeId, date: { gte: periodStart, lte: periodEnd } },
        select: { date: true, type: true } }),
      prisma.shiftTemplate.findMany({ select: { name: true, startTime: true, endTime: true } }),
    ]);
    const rules = attendanceRulesFromSetting(deptSetting);
    const summary = summarizeAttendanceForPayroll({
      attendances: lateRecords,
      shifts: shiftRecords,
      templatesByName: Object.fromEntries(templates.map(t => [t.name, t])),
      overtimeThreshold: rules.overtimeThreshold,
      overtimeRulesEnabled: rules.overtimeRulesEnabled,
      overtimeMode: rules.overtimeMode,
      graceMinutes: rules.graceMinutes,
      graceMode: rules.graceMode,
      lateDeductionsEnabled: rules.lateDeductionsEnabled,
      earlyLeavePenaltiesEnabled: rules.earlyLeavePenaltiesEnabled,
      fridayRestDayExclusion: rules.fridayRestDayExclusion,
      allowedBreakMinutes: rules.allowedBreakMinutes,
      deductExcessBreakOnly: rules.deductExcessBreakOnly,
      multiPunchMode: rules.multiPunchMode,
    });
    const totalLateMinutes = summary.totalPenalizableLateMinutes;
    const uniqueAttendanceDays = summary.uniqueAttendanceDays;

    const restDaySet = new Set(summary.restDayKeys);
    let approvedFullDayLeaves = 0;
    for (const l of leaveRecords) {
      const start = new Date(Math.max(l.startDate.getTime(), periodStart.getTime()));
      const end = new Date(Math.min(l.endDate.getTime(), periodEnd.getTime()));
      if (start <= end) {
        approvedFullDayLeaves += countLeaveWeekdays(start, end, rules.fridayRestDayExclusion, restDaySet);
      }
    }

    const calc = calculatePayroll({
      baseSalary,
      overtimeHours:    overtimeHours   !== undefined ? parseFloat(overtimeHours)   : Number(existing.overtimeHours),
      nightShiftDays:   nightShiftDays  !== undefined ? parseInt(nightShiftDays)    : summary.nightShiftDays,
      includeHazardPay,
      otherAllowances:  otherAllowances !== undefined ? parseFloat(otherAllowances) : Number(existing.otherAllowances),
      otherDeductions:  otherDeductions !== undefined ? parseFloat(otherDeductions) : Number(existing.otherDeductions),
      totalLateMinutes,
      totalEarlyLeaveMinutes: summary.totalEarlyLeaveMinutes,
      shortfallDayFraction: summary.shortfallDayFraction,
      shiftDurationMinutes: summary.averageShiftDurationMinutes,
      periodMonth: existing.periodMonth,
      periodYear: existing.periodYear,
      uniqueAttendanceDays,
      approvedFullDayLeaves,
      fridayOverrideDays: summary.fridayOverrideCount,
      fridayOverrideDateKeys: summary.fridayOverrideKeys,
      restDayKeys: summary.restDayKeys,
      excludeFridays: rules.fridayRestDayExclusion,
      isAttendanceExempt: existing.employee.isAttendanceExempt,
      cycleMode: cycle.mode,
      cycleStartDay: cycle.startDay,
      cycleEndDay: cycle.endDay,
    });

    // When nightShiftDays is omitted, preserve the existing allowance rather than
    // letting the 0-default silently erase it. Adjust grossPay/netPay by the delta.
    if (nightShiftDays === undefined) {
      const delta = Number(existing.nightShiftAllowance) - Number(calc.nightShiftAllowance);
      (calc as any).nightShiftAllowance = existing.nightShiftAllowance;
      (calc as any).grossPay = Number((calc as any).grossPay) + delta;
      (calc as any).netPay   = Number((calc as any).netPay)   + delta;
    }

    const { lateMinutes: _discardLate, ...dbCalc } = calc;

    const updateData: any = {
      ...dbCalc,
      status: 'READY' };
    if (overtimeHours   !== undefined) updateData.overtimeHours   = parseFloat(overtimeHours);
    if (notes           !== undefined) updateData.notes           = notes;

    const record = await prisma.payroll.update({
      where: { id: String(req.params.id) },
      data:  updateData,
      include: { employee: { include: { department: true } } } });

    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update payroll' });
  }
});

export default router;
