import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../prisma.js';
import { requireStrictAdmin, isStrictAdmin } from '../middleware/rbac.js';
import { calculatePayroll, departmentGetsHazardPay } from '../businessLogic.js';
import { validate } from '../middleware/validate.js';
import { createBonusSchema, createDeductionSchema, createSalaryIncreaseSchema } from '../schemas/index.js';

async function syncActivePayroll(employeeId: string, dateStr?: string | Date, tx: Prisma.TransactionClient = prisma) {
  const date = dateStr ? new Date(dateStr) : new Date();
  const periodMonth = date.getMonth() + 1;
  const periodYear = date.getFullYear();

  const payroll = await tx.payroll.findFirst({
    where: { employeeId, periodMonth, periodYear },
    include: { employee: { include: { department: true } } }
  });

  if (!payroll || payroll.status === 'PROCESSED') return;

  const startDate = new Date(periodYear, periodMonth - 1, 1);
  const endDate = new Date(periodYear, periodMonth, 0, 23, 59, 59, 999);
  
  const monthBonuses = await tx.bonus.findMany({
    where: { employeeId, date: { gte: startDate, lte: endDate } }
  });
  const totalBonuses = monthBonuses.reduce((sum, b) => sum + Number(b.amount), 0);

  const activeDeductions = await tx.recurringDeduction.findMany({
    where: { 
      employeeId, 
      active: true,
      createdAt: { gte: startDate, lte: endDate }
    }
  });
  const totalDeductions = activeDeductions.reduce((sum, d) => sum + Number(d.amount), 0);

  const baseSalary = Number(payroll.employee.baseSalary);
  const includeHazardPay = departmentGetsHazardPay((payroll.employee.department as any)?.name || '');

  const calc = calculatePayroll({
    baseSalary,
    overtimeHours: Number(payroll.overtimeHours),
    nightShiftDays: 0,
    includeHazardPay,
    otherAllowances: totalBonuses,
    otherDeductions: totalDeductions,
    totalLateMinutes: payroll.totalLateMinutes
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
      latePenalty: calc.latePenalty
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

    // Explicit date range takes priority over month/year
    if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate as string);
      if (endDate)   where.date.lte = new Date(endDate as string);
    } else if (month && year) {
      const m = parseInt(month as string, 10);
      const y = parseInt(year as string, 10);
      if (!isNaN(m) && !isNaN(y)) {
        where.date = {
          gte: new Date(y, m - 1, 1),
          lte: new Date(y, m, 0, 23, 59, 59, 999),
        };
      }
    }

    const bonuses = await prisma.bonus.findMany({
      where,
      include: {
        employee: { include: { department: true } },
      },
      orderBy: { date: 'desc' },
    });
    res.json(bonuses);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch bonuses' });
  }
});

router.post('/bonuses', validate(createBonusSchema), async (req: Request, res: Response) => {
  try {
    const { employeeId, amount, reason, date } = req.body;
    const result = await prisma.$transaction(async (tx) => {
      const bonus = await tx.bonus.create({
        data: { 
          employee: { connect: { id: employeeId } }, 
          tenant: { connect: { id: req.user.tenantId } },
          amount: parseFloat(amount), 
          reason, 
          date: new Date(date) 
        } as any,
      });
      await syncActivePayroll(employeeId, date, tx);
      return bonus;
    });
    res.status(201).json(result);
  } catch (error) {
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

    // Explicit date range takes priority over month/year
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate)   where.createdAt.lte = new Date(endDate as string);
    } else if (month && year) {
      const m = parseInt(month as string, 10);
      const y = parseInt(year as string, 10);
      if (!isNaN(m) && !isNaN(y)) {
        where.createdAt = {
          gte: new Date(y, m - 1, 1),
          lte: new Date(y, m, 0, 23, 59, 59, 999),
        };
      }
    }

    const deductions = await prisma.recurringDeduction.findMany({
      where,
      include: {
        employee: { include: { department: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(deductions);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch deductions' });
  }
});

router.post('/deductions', validate(createDeductionSchema), async (req: Request, res: Response) => {
  try {
    const { employeeId, name, amount } = req.body;
    const result = await prisma.$transaction(async (tx) => {
      const deduction = await tx.recurringDeduction.create({
        data: { 
          employee: { connect: { id: employeeId } },
          tenant: { connect: { id: req.user.tenantId } },
          name, 
          amount: parseFloat(amount), 
          active: true 
        } as any,
      });
      await syncActivePayroll(employeeId, undefined, tx);
      return deduction;
    });
    res.status(201).json(result);
  } catch (error) {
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
        data:  { active: !existing.active },
      });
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
        employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } },
      },
      orderBy: { effectiveDate: 'desc' },
    });
    res.json(increases);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch salary increases' });
  }
});

router.post('/salary-increases', validate(createSalaryIncreaseSchema), async (req: Request, res: Response) => {
  try {
    const { employeeId, oldSalary, newSalary, effectiveDate, reason } = req.body;
    const newSalaryNum = parseFloat(newSalary);

    const result = await prisma.$transaction(async (tx) => {
      // Verify the employee belongs to this tenant
      const employee = await tx.employee.findFirst({ where: { id: employeeId } });
      if (!employee) throw new Error('NOT_FOUND');

      const increase = await tx.salaryIncrease.create({
        data: {
          employee: { connect: { id: employeeId } },
          tenant: { connect: { id: req.user.tenantId } },
          oldSalary: parseFloat(oldSalary),
          newSalary: newSalaryNum,
          effectiveDate: new Date(effectiveDate),
          reason,
        } as any,
      });

      await tx.employee.update({
        where: { id: employeeId },
        data:  { baseSalary: newSalaryNum },
      });

      await syncActivePayroll(employeeId, effectiveDate, tx);
      return increase;
    });

    res.status(201).json(result);
  } catch (error: any) {
    if (error.message === 'NOT_FOUND') return res.status(404).json({ error: 'Employee not found' });
    console.error(error);
    res.status(500).json({ error: 'Failed to create salary increase' });
  }
});

router.delete('/salary-increases/:id', async (req: Request, res: Response) => {
  try {
    const result = await prisma.$transaction(async (tx) => {
      // Tenant-scoped lookup
      const increase = await tx.salaryIncrease.findFirst({
        where: { id: String(req.params.id) },
      });
      if (!increase) throw new Error('NOT_FOUND');

      // Salary log integrity: only the most recent increase per employee can be reverted.
      const latest = await tx.salaryIncrease.findFirst({
        where: { employeeId: increase.employeeId },
        orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
      });
      
      if (!latest || latest.id !== increase.id) {
        throw new Error('NOT_LATEST');
      }

      // Atomically revert employee.baseSalary and delete the increase row
      await tx.employee.update({
        where: { id: increase.employeeId },
        data:  { baseSalary: increase.oldSalary },
      });
      
      await tx.salaryIncrease.delete({ where: { id: increase.id } });
      await syncActivePayroll(increase.employeeId, increase.effectiveDate, tx);

      return {
        success: true,
        revertedTo: increase.oldSalary,
        employeeId: increase.employeeId,
      };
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
