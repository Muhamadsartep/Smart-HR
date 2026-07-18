import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';
import { requireStrictAdmin, isStrictAdmin } from '../middleware/rbac.js';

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
      data: { employeeId, amount: parseFloat(amount), reason, date: new Date(date) } as any,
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
    await db.bonus.delete({ where: { id: String(req.params.id) } });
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
      data: { employeeId, name, amount: parseFloat(amount), active: true } as any,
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
    const existing = await db.recurringDeduction.findFirst({ where: { id: String(req.params.id) } });
    if (!existing) return res.status(404).json({ error: 'Deduction not found' });

    const updated = await db.recurringDeduction.update({
      where: { id: String(req.params.id) },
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
    await db.recurringDeduction.delete({ where: { id: String(req.params.id) } });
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
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, oldSalary, newSalary, effectiveDate, reason } = req.body;
    // Use explicit null/undefined checks for numeric fields — `!oldSalary` would
    // incorrectly treat 0 as missing, blocking an employee's first salary assignment.
    if (!employeeId || oldSalary == null || newSalary == null || !effectiveDate || !reason) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Verify the employee belongs to this tenant
    const employee = await db.employee.findFirst({ where: { id: employeeId } });
    if (!employee) return res.status(404).json({ error: 'Employee not found' });

    const newSalaryNum = parseFloat(newSalary);

    // Both ops scoped to tenant by the proxy; atomic via $transaction
    const [increase] = await prisma.$transaction([
      db.salaryIncrease.create({
        data: {
          employeeId,
          oldSalary: parseFloat(oldSalary),
          newSalary: newSalaryNum,
          effectiveDate: new Date(effectiveDate),
          reason,
        } as any,
      }),
      db.employee.update({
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

    // Tenant-scoped lookup
    const increase = await db.salaryIncrease.findFirst({
      where: { id: String(req.params.id) },
    });
    if (!increase) {
      return res.status(404).json({ error: 'Salary increase not found' });
    }

    // Salary log integrity: only the most recent increase per employee can be
    // reverted. Reverting an older one would set baseSalary to an obsolete
    // value and break the chain of subsequent increases.
    const latest = await db.salaryIncrease.findFirst({
      where: { employeeId: increase.employeeId },
      orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
    });
    if (!latest || latest.id !== increase.id) {
      return res.status(400).json({
        error: 'Only the most recent salary increase can be reverted. Delete the newer entries first.',
      });
    }

    // Atomically revert employee.baseSalary and delete the increase row
    await prisma.$transaction([
      db.employee.update({
        where: { id: increase.employeeId },
        data:  { baseSalary: increase.oldSalary },
      }),
      db.salaryIncrease.delete({ where: { id: increase.id } }),
    ]);

    res.json({
      success: true,
      revertedTo: increase.oldSalary,
      employeeId: increase.employeeId,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete salary increase' });
  }
});

export default router;
