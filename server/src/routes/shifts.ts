import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant';
import { requireAdmin } from '../middleware/rbac';

const router = Router();

const EMPLOYEE_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  jobTitle: true,
  department: { select: { id: true, name: true } },
};

// ── GET /api/shifts ───────────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { weekStart, startDate, endDate, employeeId, departmentId, approvalStatus } = req.query;
    const where: any = {};

    // Date filter precedence: explicit startDate/endDate range > legacy weekStart
    const parseDate = (v: unknown): Date | null => {
      if (typeof v !== 'string' || !v.trim()) return null;
      const d = new Date(v);
      return isNaN(d.getTime()) ? null : d;
    };

    if (startDate || endDate) {
      const gte = parseDate(startDate);
      const lteRaw = parseDate(endDate);
      if ((startDate && !gte) || (endDate && !lteRaw)) {
        return res.status(400).json({ error: 'Invalid startDate or endDate' });
      }
      where.date = {};
      if (gte) where.date.gte = gte;
      if (lteRaw) {
        lteRaw.setHours(23, 59, 59, 999);
        where.date.lte = lteRaw;
      }
    } else if (weekStart) {
      const start = parseDate(weekStart);
      if (!start) return res.status(400).json({ error: 'Invalid weekStart' });
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      where.date = { gte: start, lte: end };
    }
    if (employeeId)     where.employeeId     = employeeId;
    if (departmentId)   where.employee       = { departmentId };
    if (approvalStatus) where.approvalStatus = approvalStatus;

    const shifts = await db.shift.findMany({
      where,
      include: { employee: { select: EMPLOYEE_SELECT } },
      orderBy: { date: 'asc' },
    });

    const uniqueTypes = [...new Set(shifts.map((s: any) => s.type))];
    const templates = await db.shiftTemplate.findMany({ where: { name: { in: uniqueTypes } } });
    const templateMap: Record<string, any> = {};
    for (const tpl of templates) templateMap[tpl.name] = tpl;
    const enriched = shifts.map((s: any) => ({ ...s, template: templateMap[s.type] ?? null }));

    res.json(enriched);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch shifts' });
  }
});

// ── GET /api/shifts/colleagues ────────────────────────────────────────────────
router.get('/colleagues', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { departmentId, excludeEmployeeId } = req.query;
    if (!departmentId) return res.status(400).json({ error: 'departmentId is required' });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sevenDaysLater = new Date(today);
    sevenDaysLater.setDate(sevenDaysLater.getDate() + 14);

    const empWhere: any = { departmentId: departmentId as string, isActive: true };
    if (excludeEmployeeId) empWhere.id = { not: excludeEmployeeId as string };

    const employees = await db.employee.findMany({
      where: empWhere,
      select: { id: true, firstName: true, lastName: true, jobTitle: true },
    });

    const employeeIds = employees.map((e: any) => e.id);
    if (employeeIds.length === 0) return res.json([]);

    const shifts = await db.shift.findMany({
      where: {
        employeeId: { in: employeeIds },
        date: { gte: today, lt: sevenDaysLater },
        approvalStatus: 'APPROVED',
        NOT: { type: 'OFF' },
      },
      include: {
        employee: { select: { firstName: true, lastName: true, jobTitle: true } },
      },
      orderBy: [{ date: 'asc' }, { employeeId: 'asc' }],
    });

    const uniqueTypes = [...new Set(shifts.map((s: any) => s.type))];
    const templates = await db.shiftTemplate.findMany({ where: { name: { in: uniqueTypes } } });
    const templateMap: Record<string, any> = {};
    for (const t of templates) templateMap[t.name] = t;

    res.json(shifts.map((s: any) => ({ ...s, template: templateMap[s.type] ?? null })));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch colleagues shifts' });
  }
});

// ── GET /api/shifts/upcoming?employeeId=xxx ────────────────────────────────────
router.get('/upcoming', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId } = req.query;
    if (!employeeId) return res.status(400).json({ error: 'employeeId is required' });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sevenDaysLater = new Date(today);
    sevenDaysLater.setDate(sevenDaysLater.getDate() + 7);

    const shift = await db.shift.findFirst({
      where: {
        employeeId: employeeId as string,
        date: { gte: today, lt: sevenDaysLater },
        approvalStatus: 'APPROVED',
        NOT: { type: 'OFF' },
      },
      include: {
        employee: {
          select: {
            firstName: true,
            lastName: true,
            department: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { date: 'asc' },
    });

    if (!shift) return res.json(null);

    const template = await db.shiftTemplate.findFirst({ where: { name: shift.type } });
    res.json({ shift, template });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch upcoming shift' });
  }
});

// ── POST /api/shifts (upsert) ─────────────────────────────────────────────────
router.post('/', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, date, type, status, approvalStatus } = req.body;
    if (!employeeId || !date || !type) {
      return res.status(400).json({ error: 'employeeId, date, and type are required' });
    }

    const resolvedApproval = approvalStatus ?? 'APPROVED';
    const resolvedDate     = new Date(date);

    const shift = await db.shift.upsert({
      where: {
        tenantId_employeeId_date: {
          tenantId: req.user.tenantId, employeeId, date: resolvedDate,
        },
      },
      update: { type, status: status || 'SCHEDULED', approvalStatus: resolvedApproval },
      create: { employeeId, date: resolvedDate, type, status: status || 'SCHEDULED', approvalStatus: resolvedApproval },
      include: { employee: { select: EMPLOYEE_SELECT } },
    });

    res.status(201).json(shift);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create/update shift' });
  }
});

// ── PUT /api/shifts/:id/approve ───────────────────────────────────────────────
router.put('/:id/approve', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const shift = await db.shift.update({
      where: { id: req.params.id },
      data:  { approvalStatus: 'APPROVED' },
      include: { employee: { select: EMPLOYEE_SELECT } },
    });
    res.json(shift);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to approve shift' });
  }
});

// ── PUT /api/shifts/:id/reject ────────────────────────────────────────────────
router.put('/:id/reject', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const shift = await db.shift.update({
      where: { id: req.params.id },
      data:  { approvalStatus: 'REJECTED' },
      include: { employee: { select: EMPLOYEE_SELECT } },
    });
    res.json(shift);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to reject shift' });
  }
});

// ── PUT /api/shifts/:id ───────────────────────────────────────────────────────
router.put('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { type, status, approvalStatus } = req.body;
    const shift = await db.shift.update({
      where: { id: req.params.id },
      data:  { type, status, approvalStatus },
    });
    res.json(shift);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update shift' });
  }
});

// ── DELETE /api/shifts/:id ────────────────────────────────────────────────────
router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.shift.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete shift' });
  }
});

export default router;
