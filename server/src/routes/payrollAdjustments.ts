import { Router, Request, Response } from 'express';
import prisma from '../prisma';
import { createTenantPrisma } from '../lib/prismaWithTenant';

const router = Router();

// ─── BONUSES ──────────────────────────────────────────────────────────────────

router.get('/bonuses', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId } = req.query;
    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;

    const bonuses = await db.bonus.findMany({
      where,
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } },
      },
      orderBy: { date: 'desc' },
    });
    res.json(bonuses);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch bonuses' });
  }
});

router.post('/bonuses', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, amount, reason, date } = req.body;
    if (!employeeId || !amount || !reason || !date) {
      return res.status(400).json({ error: 'Missing required fields: employeeId, amount, reason, date' });
    }
    const bonus = await db.bonus.create({
      data: { employeeId, amount: parseFloat(amount), reason, date: new Date(date) },
    });
    res.status(201).json(bonus);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create bonus' });
  }
});

router.delete('/bonuses/:id', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.bonus.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete bonus' });
  }
});

// ─── RECURRING DEDUCTIONS ─────────────────────────────────────────────────────

router.get('/deductions', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId } = req.query;
    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;

    const deductions = await db.recurringDeduction.findMany({
      where,
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(deductions);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch deductions' });
  }
});

router.post('/deductions', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, name, amount } = req.body;
    if (!employeeId || !name || !amount) {
      return res.status(400).json({ error: 'Missing required fields: employeeId, name, amount' });
    }
    const deduction = await db.recurringDeduction.create({
      data: { employeeId, name, amount: parseFloat(amount), active: true },
    });
    res.status(201).json(deduction);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create deduction' });
  }
});

router.patch('/deductions/:id/toggle', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const existing = await db.recurringDeduction.findFirst({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Deduction not found' });

    const updated = await db.recurringDeduction.update({
      where: { id: req.params.id },
      data:  { active: !existing.active },
    });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Failed to toggle deduction' });
  }
});

router.delete('/deductions/:id', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.recurringDeduction.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete deduction' });
  }
});

// ─── SALARY INCREASES ─────────────────────────────────────────────────────────

router.get('/salary-increases', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId } = req.query;
    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;

    const increases = await db.salaryIncrease.findMany({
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

router.post('/salary-increases', async (req: Request, res: Response) => {
  try {
    const { employeeId, oldSalary, newSalary, effectiveDate, reason } = req.body;
    if (!employeeId || !oldSalary || !newSalary || !effectiveDate || !reason) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const newSalaryNum = parseFloat(newSalary);
    const tenantId     = req.user.tenantId;

    // Use a transaction — both operations must succeed together
    const [increase] = await prisma.$transaction([
      prisma.salaryIncrease.create({
        data: {
          tenantId,
          employeeId,
          oldSalary: parseFloat(oldSalary),
          newSalary: newSalaryNum,
          effectiveDate: new Date(effectiveDate),
          reason,
        },
      }),
      prisma.employee.update({
        where: { id: employeeId },
        data:  { baseSalary: newSalaryNum },
      }),
    ]);

    res.status(201).json(increase);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create salary increase' });
  }
});

router.delete('/salary-increases/:id', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.salaryIncrease.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete salary increase' });
  }
});

export default router;
