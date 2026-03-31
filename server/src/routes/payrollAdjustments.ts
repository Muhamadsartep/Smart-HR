import { Router, Request, Response } from 'express';
import prisma from '../prisma';

const router = Router();

// ─────────────────────────────────────────────────
// BONUSES
// ─────────────────────────────────────────────────

router.get('/bonuses', async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.query;
    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;

    const bonuses = await prisma.bonus.findMany({
      where,
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } }
      },
      orderBy: { date: 'desc' }
    });
    res.json(bonuses);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch bonuses' });
  }
});

router.post('/bonuses', async (req: Request, res: Response) => {
  try {
    const { employeeId, amount, reason, date } = req.body;
    if (!employeeId || !amount || !reason || !date) {
      return res.status(400).json({ error: 'Missing required fields: employeeId, amount, reason, date' });
    }
    const bonus = await prisma.bonus.create({
      data: {
        employeeId,
        amount: parseFloat(amount),
        reason,
        date: new Date(date),
      }
    });
    res.status(201).json(bonus);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create bonus' });
  }
});

router.delete('/bonuses/:id', async (req: Request, res: Response) => {
  try {
    await prisma.bonus.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete bonus' });
  }
});

// ─────────────────────────────────────────────────
// RECURRING DEDUCTIONS
// ─────────────────────────────────────────────────

router.get('/deductions', async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.query;
    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;

    const deductions = await prisma.recurringDeduction.findMany({
      where,
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(deductions);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch deductions' });
  }
});

router.post('/deductions', async (req: Request, res: Response) => {
  try {
    const { employeeId, name, amount } = req.body;
    if (!employeeId || !name || !amount) {
      return res.status(400).json({ error: 'Missing required fields: employeeId, name, amount' });
    }
    const deduction = await prisma.recurringDeduction.create({
      data: {
        employeeId,
        name,
        amount: parseFloat(amount),
        active: true,
      }
    });
    res.status(201).json(deduction);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create deduction' });
  }
});

router.patch('/deductions/:id/toggle', async (req: Request, res: Response) => {
  try {
    const existing = await prisma.recurringDeduction.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Deduction not found' });

    const updated = await prisma.recurringDeduction.update({
      where: { id: req.params.id },
      data: { active: !existing.active }
    });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Failed to toggle deduction' });
  }
});

router.delete('/deductions/:id', async (req: Request, res: Response) => {
  try {
    await prisma.recurringDeduction.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete deduction' });
  }
});

// ─────────────────────────────────────────────────
// SALARY INCREASES
// ─────────────────────────────────────────────────

router.get('/salary-increases', async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.query;
    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;

    const increases = await prisma.salaryIncrease.findMany({
      where,
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } }
      },
      orderBy: { effectiveDate: 'desc' }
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

    // Record the increase and update employee base salary in one transaction
    const [increase] = await prisma.$transaction([
      prisma.salaryIncrease.create({
        data: {
          employeeId,
          oldSalary: parseFloat(oldSalary),
          newSalary: newSalaryNum,
          effectiveDate: new Date(effectiveDate),
          reason,
        }
      }),
      prisma.employee.update({
        where: { id: employeeId },
        data: { baseSalary: newSalaryNum }
      })
    ]);

    res.status(201).json(increase);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create salary increase' });
  }
});

router.delete('/salary-increases/:id', async (req: Request, res: Response) => {
  try {
    await prisma.salaryIncrease.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete salary increase' });
  }
});

export default router;
