import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../prisma.js';
import { requireStrictAdmin, isStrictAdmin } from '../middleware/rbac.js';
import { calculatePayroll, departmentGetsHazardPay, summarizeAttendanceForPayroll, attendanceRulesFromSetting } from '../businessLogic.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';
import { validate } from '../middleware/validate.js';
import { createBonusSchema, createDeductionSchema, createSalaryIncreaseSchema } from '../schemas/index.js';

/** Parse a date and extract the payroll period (month 1–12, year). */
function periodFromDate(input?: string | Date) {
  const date = input ? new Date(input) : new Date();
  if (Number.isNaN(date.getTime())) {
    throw new Error('INVALID_DATE');
  }
  // Prefer YYYY-MM from the original string (e.g. "2026-09-02" → month "09") so
  // UTC midnight parsing cannot shift the calendar month in local timezones.
  const iso = typeof input === 'string' ? input : date.toISOString();
  const match = iso.match(/^(\d{4})-(\d{2})/);
  const periodYear = match ? parseInt(match[1], 10) : date.getFullYear();
  const periodMonth = match ? parseInt(match[2], 10) : date.getMonth() + 1;
  return { date, periodMonth, periodYear };
}

async function syncActivePayroll(employeeId: string, dateStr?: string | Date, tx: Prisma.TransactionClient = prisma) {
  await ensureAttendanceSettingColumns();

  // Derive the payroll period from the ISO date string prefix ("YYYY-MM") so
  // UTC midnight parsing never shifts the calendar month — same Baghdad-safe
  // logic as periodFromDate() above.
  const isoStr = typeof dateStr === 'string'
    ? dateStr
    : dateStr instanceof Date
      ? dateStr.toISOString()
      : new Date().toISOString();
  const isoMatch = isoStr.match(/^(\d{4})-(\d{2})/);
  const periodYear  = isoMatch ? parseInt(isoMatch[1], 10) : new Date().getFullYear();
  const periodMonth = isoMatch ? parseInt(isoMatch[2], 10) : new Date().getMonth() + 1;

  const payroll = await tx.payroll.findFirst({
    where: { employeeId, periodMonth, periodYear },
    include: { employee: { include: { department: true } } }
  });

  if (!payroll || payroll.status === 'PROCESSED') return;

  // Calendar-month bounds for attendance and shift queries only.
  // Bonus and deduction queries use periodMonth/periodYear (the authoritative
  // indexed fields) so a Sep-30 record tagged to September never leaks into Oct.
  const calMonthStart = new Date(`${periodYear}-${String(periodMonth).padStart(2, '0')}-01T00:00:00.000Z`);
  const lastDay = new Date(periodYear, periodMonth, 0).getDate();
  const calMonthEnd = new Date(
    `${periodYear}-${String(periodMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}T23:59:59.999Z`,
  );

  const [monthBonuses, activeDeductions, attendances, shifts, templates, deptSetting] = await Promise.all([
    // Bonus: period-tagged, not date-range, to prevent cross-month leaks.
    tx.bonus.findMany({
      where: { employeeId, periodMonth, periodYear },
    }),
    // RecurringDeduction: period-tagged, not createdAt-range.
    tx.recurringDeduction.findMany({
      where: { employeeId, active: true, periodMonth, periodYear },
    }),
    tx.attendance.findMany({
      where: { employeeId, date: { gte: calMonthStart, lte: calMonthEnd } },
      select: { lateMinutes: true, earlyLeaveMinutes: true, date: true, hoursWorked: true, shiftType: true, checkIn: true, checkOut: true, breakMinutes: true, status: true },
    }),
    tx.shift.findMany({
      where: { employeeId, date: { gte: calMonthStart, lte: calMonthEnd } },
      select: { date: true, type: true },
    }),
    tx.shiftTemplate.findMany({ select: { name: true, startTime: true, endTime: true } }),
    payroll.employee.departmentId
      ? tx.attendanceSetting.findUnique({ where: { departmentId: payroll.employee.departmentId } })
      : Promise.resolve(null),
  ]);
  const totalBonuses = monthBonuses.reduce((sum, b) => sum + Number(b.amount), 0);
  const totalDeductions = activeDeductions.reduce((sum, d) => sum + Number(d.amount), 0);

  const rules = attendanceRulesFromSetting(deptSetting);
  const summary = summarizeAttendanceForPayroll({
    attendances,
    shifts,
    templatesByName: Object.fromEntries(templates.map(t => [t.name, t])),
    overtimeThreshold: rules.overtimeThreshold,
    overtimeRulesEnabled: rules.overtimeRulesEnabled,
    graceMinutes: rules.graceMinutes,
    lateDeductionsEnabled: rules.lateDeductionsEnabled,
    earlyLeavePenaltiesEnabled: rules.earlyLeavePenaltiesEnabled,
    fridayRestDayExclusion: rules.fridayRestDayExclusion,
  });

  const baseSalary = Number(payroll.employee.baseSalary);
  const includeHazardPay = departmentGetsHazardPay((payroll.employee.department as any)?.name || '');

  const calc = calculatePayroll({
    baseSalary,
    overtimeHours: summary.overtimeHours || Number(payroll.overtimeHours),
    nightShiftDays: summary.nightShiftDays,
    includeHazardPay,
    otherAllowances: totalBonuses > 0 ? totalBonuses : Number(payroll.otherAllowances) || 0,
    otherDeductions: totalDeductions > 0 ? totalDeductions : Number(payroll.otherDeductions) || 0,
    totalLateMinutes: summary.totalPenalizableLateMinutes,
    totalEarlyLeaveMinutes: summary.totalEarlyLeaveMinutes,
    periodMonth,
    periodYear,
    uniqueAttendanceDays: summary.uniqueAttendanceDays,
    fridayOverrideDays: summary.fridayOverrideCount,
    fridayOverrideDateKeys: summary.fridayOverrideKeys,
    restDayKeys: summary.restDayKeys,
    excludeFridays: rules.fridayRestDayExclusion,
    isAttendanceExempt: payroll.employee.isAttendanceExempt,
  });

  const existingNightAllowance = Number(payroll.nightShiftAllowance);
  if (existingNightAllowance !== calc.nightShiftAllowance) {
    const delta = existingNightAllowance - calc.nightShiftAllowance;
    calc.nightShiftAllowance = existingNightAllowance;
    calc.grossPay += delta;
    calc.netPay += delta;
  }

  await tx.payroll.update({
    where: { id: payroll.id },
    data: {
      baseSalary,
      otherAllowances: calc.otherAllowances,
      otherDeductions: calc.otherDeductions,
      grossPay: calc.grossPay,
      taxDeduction: calc.taxDeduction,
      insuranceDeduction: calc.insuranceDeduction,
      netPay: calc.netPay,
      latePenalty: calc.latePenalty,
      totalLateMinutes: calc.totalLateMinutes,
    }
  });
}

const router = Router();

// Every mutation in this router (bonuses / deductions / salary increases) is
// strictly limited to SUPER_ADMIN — HR_MANAGER is explicitly excluded because
// these operations directly affect employee compensation.
router.use((req, res, next) => {
  if (req.method === 'GET') return next();
  return requireStrictAdmin(req, res, next);
});

/**
 * GET-side guard: GET routes expose sensitive compensation data.
 * SUPER_ADMIN / ADMIN / TENANT_ADMIN → unrestricted (all employees).
 * Everyone else (including HR_MANAGER) → own records only.
 */
router.use((req, _res, next) => {
  if (req.method !== 'GET') return next();
  if (!isStrictAdmin(req)) {
    // HR_MANAGER, DEPT_HEAD, STAFF, ACCOUNTING all fall here —
    // coerce to their own records only.
    (req.query as any).employeeId = req.user.id;
  }
  next();
});

// ─── BONUSES ──────────────────────────────────────────────────────────────────

router.get('/bonuses', async (req: Request, res: Response) => {
  try {
    const { employeeId, month, year, startDate, endDate } = req.query;
    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;

    // Always filter by periodMonth/periodYear (the authoritative period tags on Bonus).
    // When the caller passes a date range, extract the period from the start date's
    // ISO prefix. This keeps bonus display in sync with payroll calculation scoping.
    if (startDate) {
      const m = startDate ? parseInt((startDate as string).slice(5, 7), 10) : NaN;
      const y = startDate ? parseInt((startDate as string).slice(0, 4), 10) : NaN;
      if (!isNaN(m) && !isNaN(y)) { where.periodMonth = m; where.periodYear = y; }
    } else if (month && year) {
      const m = parseInt(month as string, 10);
      const y = parseInt(year as string, 10);
      if (!isNaN(m) && !isNaN(y)) { where.periodMonth = m; where.periodYear = y; }
    } else {
      // Default: current calendar month in Asia/Baghdad
      const now = new Date(new Date().toLocaleString('en-CA', { timeZone: 'Asia/Baghdad' }));
      where.periodMonth = now.getMonth() + 1;
      where.periodYear  = now.getFullYear();
    }

    const bonuses = await prisma.bonus.findMany({
      where,
      include: {
        employee: { include: { department: true } } },
      orderBy: { date: 'desc' } });
    res.json(bonuses);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch bonuses' });
  }
});

router.post('/bonuses', validate(createBonusSchema), async (req: Request, res: Response) => {
  try {
    const { employeeId, amount, reason, date } = req.body;
    if (!employeeId || amount == null || !reason || !date) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const numericAmount = parseFloat(amount);
    if (!Number.isFinite(numericAmount)) {
      return res.status(400).json({ error: 'Invalid amount' });
    }
    const { date: parsedDate, periodMonth, periodYear } = periodFromDate(date);

    const result = await prisma.$transaction(async (tx) => {
      const bonus = await tx.bonus.create({
        data: {
          employee: { connect: { id: employeeId } },
          amount: numericAmount,
          reason,
          date: parsedDate,
          periodMonth,
          periodYear,
        }
      });
      await syncActivePayroll(employeeId, parsedDate, tx);
      return bonus;
    });
    res.status(201).json(result);
  } catch (error: any) {
    if (error?.message === 'INVALID_DATE') return res.status(400).json({ error: 'Invalid date' });
    console.error(error);
    res.status(500).json({ error: 'Failed to create bonus' });
  }
});

router.delete('/bonuses/:id', async (req: Request, res: Response) => {
  try {
    await prisma.$transaction(async (tx) => {
      const bonus = await tx.bonus.findUnique({ where: { id: String(req.params.id) } });
      if (bonus) {
        await tx.bonus.delete({ where: { id: String(req.params.id) } });
        await syncActivePayroll(bonus.employeeId, bonus.date, tx);
      }
    });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete bonus' });
  }
});

// ─── RECURRING DEDUCTIONS ─────────────────────────────────────────────────────

router.get('/deductions', async (req: Request, res: Response) => {
  try {
    const { employeeId, month, year, startDate, endDate } = req.query;
    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;

    // Always filter by periodMonth/periodYear (the authoritative period tags).
    // Never filter by createdAt — that is the DB row creation timestamp, not
    // the payroll period the deduction belongs to.
    if (startDate) {
      const m = startDate ? parseInt((startDate as string).slice(5, 7), 10) : NaN;
      const y = startDate ? parseInt((startDate as string).slice(0, 4), 10) : NaN;
      if (!isNaN(m) && !isNaN(y)) { where.periodMonth = m; where.periodYear = y; }
    } else if (month && year) {
      const m = parseInt(month as string, 10);
      const y = parseInt(year as string, 10);
      if (!isNaN(m) && !isNaN(y)) { where.periodMonth = m; where.periodYear = y; }
    } else {
      // Default: current calendar month in Asia/Baghdad
      const now = new Date(new Date().toLocaleString('en-CA', { timeZone: 'Asia/Baghdad' }));
      where.periodMonth = now.getMonth() + 1;
      where.periodYear  = now.getFullYear();
    }

    const deductions = await prisma.recurringDeduction.findMany({
      where,
      include: {
        employee: { include: { department: true } } },
      orderBy: { createdAt: 'desc' } });
    res.json(deductions);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch deductions' });
  }
});

router.post('/deductions', validate(createDeductionSchema), async (req: Request, res: Response) => {
  try {
    const { employeeId, name, amount, date } = req.body;
    if (!employeeId || !name || amount == null || !date) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    const numericAmount = parseFloat(amount);
    if (!Number.isFinite(numericAmount)) {
      return res.status(400).json({ error: 'Invalid amount' });
    }
    const { date: parsedDate, periodMonth, periodYear } = periodFromDate(date);

    const result = await prisma.$transaction(async (tx) => {
      const deduction = await tx.recurringDeduction.create({
        data: {
          employee: { connect: { id: employeeId } },
          name,
          amount: numericAmount,
          active: true,
          periodMonth,
          periodYear,
          createdAt: new Date(date),
        }
      });
      await syncActivePayroll(employeeId, parsedDate, tx);
      return deduction;
    });
    res.status(201).json(result);
  } catch (error: any) {
    if (error?.message === 'INVALID_DATE') return res.status(400).json({ error: 'Invalid date' });
    console.error(error);
    res.status(500).json({ error: 'Failed to create deduction' });
  }
});

router.patch('/deductions/:id/toggle', async (req: Request, res: Response) => {
  try {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.recurringDeduction.findFirst({ where: { id: String(req.params.id) } });
      if (!existing) throw new Error('NOT_FOUND');
      
      const deduction = await tx.recurringDeduction.update({
        where: { id: String(req.params.id) },
        data:  { active: !existing.active } });
      await syncActivePayroll(deduction.employeeId, undefined, tx);
      return deduction;
    });
    res.json(updated);
  } catch (error: any) {
    if (error.message === 'NOT_FOUND') return res.status(404).json({ error: 'Deduction not found' });
    res.status(500).json({ error: 'Failed to toggle deduction' });
  }
});

router.delete('/deductions/:id', async (req: Request, res: Response) => {
  try {
    await prisma.$transaction(async (tx) => {
      const deduction = await tx.recurringDeduction.findUnique({ where: { id: String(req.params.id) } });
      if (deduction) {
        await tx.recurringDeduction.delete({ where: { id: String(req.params.id) } });
        await syncActivePayroll(deduction.employeeId, undefined, tx);
      }
    });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete deduction' });
  }
});

// ─── SALARY INCREASES ─────────────────────────────────────────────────────────

router.get('/salary-increases', async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.query;
    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;

    const increases = await prisma.salaryIncrease.findMany({
      where,
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } } },
      orderBy: { effectiveDate: 'desc' } });
    res.json(increases);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch salary increases' });
  }
});

router.post('/salary-increases', validate(createSalaryIncreaseSchema), async (req: Request, res: Response) => {
  try {
    const { employeeId, oldSalary, newSalary, effectiveDate, reason } = req.body;
    if (!employeeId || oldSalary == null || newSalary == null || !effectiveDate || !reason) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    const numericAmount = parseFloat(newSalary);
    const parsedOldSalary = parseFloat(oldSalary);
    if (!Number.isFinite(numericAmount) || !Number.isFinite(parsedOldSalary)) {
      return res.status(400).json({ error: 'Invalid amount' });
    }
    const { date: parsedDate, periodMonth, periodYear } = periodFromDate(effectiveDate);

    const result = await prisma.$transaction(async (tx) => {
      // Verify the employee exists
      const employee = await tx.employee.findFirst({ where: { id: employeeId } });
      if (!employee) throw new Error('NOT_FOUND');

      const increase = await tx.salaryIncrease.create({
        data: {
          employee: { connect: { id: employeeId } },
          oldSalary: parsedOldSalary,
          newSalary: numericAmount,
          effectiveDate: parsedDate,
          reason,
          periodMonth,
          periodYear,
        }
      });

      await tx.employee.update({
        where: { id: employeeId },
        data:  { baseSalary: numericAmount } });

      await syncActivePayroll(employeeId, effectiveDate, tx);
      return increase;
    });

    res.status(201).json(result);
  } catch (error: any) {
    if (error.message === 'NOT_FOUND') return res.status(404).json({ error: 'Employee not found' });
    if (error.message === 'INVALID_DATE') return res.status(400).json({ error: 'Invalid date' });
    console.error(error);
    res.status(500).json({ error: 'Failed to create salary increase' });
  }
});

router.delete('/salary-increases/:id', async (req: Request, res: Response) => {
  try {
    const result = await prisma.$transaction(async (tx) => {
      // Tenant-scoped lookup
      const increase = await tx.salaryIncrease.findFirst({
        where: { id: String(req.params.id) } });
      if (!increase) throw new Error('NOT_FOUND');

      // Salary log integrity: only the most recent increase per employee can be reverted.
      const latest = await tx.salaryIncrease.findFirst({
        where: { employeeId: increase.employeeId },
        orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }] });
      
      if (!latest || latest.id !== increase.id) {
        throw new Error('NOT_LATEST');
      }

      // Atomically revert employee.baseSalary and delete the increase row
      await tx.employee.update({
        where: { id: increase.employeeId },
        data:  { baseSalary: increase.oldSalary } });
      
      await tx.salaryIncrease.delete({ where: { id: increase.id } });
      await syncActivePayroll(increase.employeeId, increase.effectiveDate, tx);

      return {
        success: true,
        revertedTo: increase.oldSalary,
        employeeId: increase.employeeId };
    });

    res.json(result);
  } catch (error: any) {
    if (error.message === 'NOT_FOUND') return res.status(404).json({ error: 'Salary increase not found' });
    if (error.message === 'NOT_LATEST') return res.status(400).json({ error: 'Only the most recent salary increase can be reverted. Delete the newer entries first.' });
    console.error(error);
    res.status(500).json({ error: 'Failed to delete salary increase' });
  }
});

export default router;
