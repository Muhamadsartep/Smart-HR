import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const router = Router();
const prisma = new PrismaClient();

const EMPLOYEE_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  jobTitle: true,
  department: { select: { id: true, name: true } },
};

// GET /api/shifts
router.get('/', async (req: Request, res: Response) => {
  try {
    const { weekStart, employeeId, departmentId, approvalStatus } = req.query;
    const where: any = {};

    if (weekStart) {
      const start = new Date(weekStart as string);
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      where.date = { gte: start, lte: end };
    }
    if (employeeId) where.employeeId = employeeId;
    if (departmentId) where.employee = { departmentId };
    if (approvalStatus) where.approvalStatus = approvalStatus;

    const shifts = await prisma.shift.findMany({
      where,
      include: { employee: { select: EMPLOYEE_SELECT } },
      orderBy: { date: 'asc' },
    });

    // Enrich each shift with its ShiftTemplate (for real label, startTime, endTime, color)
    const uniqueTypes = [...new Set(shifts.map((s: any) => s.type))];
    const templates = await prisma.shiftTemplate.findMany({ where: { name: { in: uniqueTypes } } });
    const templateMap: Record<string, any> = {};
    for (const tpl of templates) templateMap[tpl.name] = tpl;
    const enriched = shifts.map((s: any) => ({ ...s, template: templateMap[s.type] ?? null }));

    res.json(enriched);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch shifts' });
  }
});

// GET /api/shifts/colleagues?departmentId=xxx&excludeEmployeeId=xxx
// Returns upcoming shifts for all employees in a department, excluding the caller
router.get('/colleagues', async (req: Request, res: Response) => {
  try {
    const { departmentId, excludeEmployeeId } = req.query;
    if (!departmentId) return res.status(400).json({ error: 'departmentId is required' });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sevenDaysLater = new Date(today);
    sevenDaysLater.setDate(sevenDaysLater.getDate() + 14); // 2-week window

    // Find all employees in the department (excluding self)
    const empWhere: any = { departmentId: departmentId as string, isActive: true };
    if (excludeEmployeeId) empWhere.id = { not: excludeEmployeeId as string };

    const employees = await prisma.employee.findMany({
      where: empWhere,
      select: { id: true, firstName: true, lastName: true, jobTitle: true },
    });

    const employeeIds = employees.map((e: any) => e.id);
    if (employeeIds.length === 0) return res.json([]);

    const shifts = await prisma.shift.findMany({
      where: {
        employeeId: { in: employeeIds },
        date: { gte: today, lt: sevenDaysLater },
        approvalStatus: 'APPROVED',
      },
      include: {
        employee: { select: { firstName: true, lastName: true, jobTitle: true } },
      },
      orderBy: [{ date: 'asc' }, { employeeId: 'asc' }],
    });

    // Enrich with template data for times/colors
    const uniqueTypes = [...new Set(shifts.map((s: any) => s.type))];
    const templates = await prisma.shiftTemplate.findMany({ where: { name: { in: uniqueTypes } } });
    const templateMap: Record<string, any> = {};
    for (const t of templates) templateMap[t.name] = t;

    const enriched = shifts.map((s: any) => ({ ...s, template: templateMap[s.type] ?? null }));
    res.json(enriched);
  } catch (error) {
    console.error('Colleagues shifts error:', error);
    res.status(500).json({ error: 'Failed to fetch colleagues shifts' });
  }
});

// GET /api/shifts/upcoming?employeeId=xxx
// Returns the next approved non-OFF shift for a staff member, enriched with ShiftTemplate data
router.get('/upcoming', async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.query;
    if (!employeeId) return res.status(400).json({ error: 'employeeId is required' });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sevenDaysLater = new Date(today);
    sevenDaysLater.setDate(sevenDaysLater.getDate() + 7);

    const shift = await prisma.shift.findFirst({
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

    // Enrich with ShiftTemplate for start/end times and color
    const template = await prisma.shiftTemplate.findUnique({
      where: { name: shift.type },
    });

    res.json({ shift, template });
  } catch (error) {
    console.error('Upcoming shift error:', error);
    res.status(500).json({ error: 'Failed to fetch upcoming shift' });
  }
});

// POST /api/shifts  (upsert)
router.post('/', async (req: Request, res: Response) => {
  try {
    const { employeeId, date, type, status, approvalStatus } = req.body;
    if (!employeeId || !date || !type) {
      return res.status(400).json({ error: 'employeeId, date, and type are required' });
    }

    const resolvedApproval = approvalStatus ?? 'APPROVED';

    const shift = await prisma.shift.upsert({
      where: { employeeId_date: { employeeId, date: new Date(date) } },
      update: { type, status: status || 'SCHEDULED', approvalStatus: resolvedApproval },
      create: { employeeId, date: new Date(date), type, status: status || 'SCHEDULED', approvalStatus: resolvedApproval },
      include: { employee: { select: EMPLOYEE_SELECT } },
    });
    res.status(201).json(shift);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create/update shift' });
  }
});

// PUT /api/shifts/:id/approve
router.put('/:id/approve', async (req: Request, res: Response) => {
  try {
    const shift = await prisma.shift.update({
      where: { id: req.params.id },
      data: { approvalStatus: 'APPROVED' },
      include: { employee: { select: EMPLOYEE_SELECT } },
    });
    res.json(shift);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to approve shift' });
  }
});

// PUT /api/shifts/:id/reject
router.put('/:id/reject', async (req: Request, res: Response) => {
  try {
    const shift = await prisma.shift.update({
      where: { id: req.params.id },
      data: { approvalStatus: 'REJECTED' },
      include: { employee: { select: EMPLOYEE_SELECT } },
    });
    res.json(shift);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to reject shift' });
  }
});

// PUT /api/shifts/:id
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { type, status, approvalStatus } = req.body;
    const shift = await prisma.shift.update({
      where: { id },
      data: { type, status, approvalStatus },
    });
    res.json(shift);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update shift' });
  }
});

// DELETE /api/shifts/:id
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    await prisma.shift.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete shift' });
  }
});

export default router;
