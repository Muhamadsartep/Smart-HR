import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requirePermissionOrAdmin, isDeptHead, isStrictAdmin, isHrManager } from '../middleware/rbac.js';
import { requirePermission } from '../middleware/auth.js';
import { isBaghdadFriday, isOffShiftType, attendanceRulesFromSetting, baghdadDayStart, addBaghdadDays } from '../businessLogic.js';

const router = Router();

const EMPLOYEE_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  jobTitle: true,
  department: { select: { id: true, name: true } } };

// ── GET /api/shifts ───────────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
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
      if (gte) where.date.gte = baghdadDayStart(gte);
      if (lteRaw) where.date.lt = addBaghdadDays(baghdadDayStart(lteRaw), 1);
    } else if (weekStart) {
      const start = parseDate(weekStart);
      if (!start) return res.status(400).json({ error: 'Invalid weekStart' });
      const weekBegin = baghdadDayStart(start);
      where.date = { gte: weekBegin, lt: addBaghdadDays(weekBegin, 7) };
    }
    if (isDeptHead(req)) {
      where.employee = { departmentId: req.user.departmentId };
      if (employeeId) where.employeeId = employeeId;
    } else {
      if (employeeId)     where.employeeId     = employeeId;
      if (departmentId)   where.employee       = { departmentId };
    }
    if (approvalStatus) where.approvalStatus = approvalStatus;

    // Pagination query parameters
    const page = req.query.page ? Math.max(1, parseInt(String(req.query.page), 10) || 1) : undefined;
    const limit = req.query.limit
      ? Math.min(Math.max(1, parseInt(String(req.query.limit), 10) || 20), 200)
      : (page !== undefined ? 20 : undefined);
    const offset = page !== undefined && limit !== undefined
      ? (page - 1) * limit
      : (req.query.skip ? Math.max(0, parseInt(String(req.query.skip), 10) || 0) : (req.query.offset ? Math.max(0, parseInt(String(req.query.offset), 10) || 0) : undefined));

    const [shifts, total] = await Promise.all([
      prisma.shift.findMany({
        where,
        include: { employee: { select: EMPLOYEE_SELECT } },
        orderBy: { date: 'asc' },
        ...(limit !== undefined ? { take: limit, skip: offset ?? 0 } : {}),
      }),
      prisma.shift.count({ where }),
    ]);

    const uniqueTypes = [...new Set(shifts.map((s: any) => s.type))];
    const templates = await prisma.shiftTemplate.findMany({ where: { name: { in: uniqueTypes } } });
    const templateMap: Record<string, any> = {};
    for (const tpl of templates) templateMap[tpl.name] = tpl;
    const enriched = shifts.map((s: any) => ({ ...s, template: templateMap[s.type] ?? null }));

    res.setHeader('X-Total-Count', String(total));
    if (limit !== undefined) {
      res.setHeader('X-Limit', String(limit));
      res.setHeader('X-Offset', String(offset ?? 0));
    }

    if (req.query.format === 'paginated') {
      return res.json({
        data: enriched,
        totalCount: total,
        page: page || 1,
        totalPages: limit ? Math.ceil(total / limit) : 1,
      });
    }

    res.json(enriched);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch shifts' });
  }
});

// ── GET /api/shifts/colleagues ────────────────────────────────────────────────
router.get('/colleagues', async (req: Request, res: Response) => {
  try {
    const { departmentId, excludeEmployeeId } = req.query;
    const deptId = isDeptHead(req) ? req.user.departmentId : (departmentId as string);
    if (!deptId) return res.status(400).json({ error: 'departmentId is required' });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sevenDaysLater = new Date(today);
    sevenDaysLater.setDate(sevenDaysLater.getDate() + 14);

    const empWhere: any = { departmentId: deptId, isActive: true };
    if (excludeEmployeeId) empWhere.id = { not: excludeEmployeeId as string };

    const employees = await prisma.employee.findMany({
      where: empWhere,
      select: { id: true, firstName: true, lastName: true, jobTitle: true } });

    const employeeIds = employees.map((e: any) => e.id);
    if (employeeIds.length === 0) return res.json([]);

    const shifts = await prisma.shift.findMany({
      where: {
        employeeId: { in: employeeIds },
        date: { gte: today, lt: sevenDaysLater },
        approvalStatus: 'APPROVED',
        NOT: { type: 'OFF' } },
      include: {
        employee: { select: { firstName: true, lastName: true, jobTitle: true } } },
      orderBy: [{ date: 'asc' }, { employeeId: 'asc' }] });

    const uniqueTypes = [...new Set(shifts.map((s: any) => s.type))];
    const templates = await prisma.shiftTemplate.findMany({ where: { name: { in: uniqueTypes } } });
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
    const { employeeId } = req.query;
    if (!employeeId) return res.status(400).json({ error: 'employeeId is required' });

    const isAdmin = isStrictAdmin(req) || isHrManager(req);
    const deptHead = isDeptHead(req);

    if (!isAdmin && !deptHead) {
      // Regular employees may only view their own upcoming shifts
      if ((employeeId as string) !== req.user.id) {
        return res.status(403).json({ error: 'Forbidden: you may only view your own upcoming shifts.' });
      }
    } else if (!isAdmin && deptHead) {
      const emp = await prisma.employee.findUnique({ where: { id: employeeId as string } });
      if (!emp || emp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Employee belongs to a different department.' });
      }
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const sevenDaysLater = new Date(today);
    sevenDaysLater.setDate(sevenDaysLater.getDate() + 7);

    const shift = await prisma.shift.findFirst({
      where: {
        employeeId: employeeId as string,
        date: { gte: today, lt: sevenDaysLater },
        approvalStatus: 'APPROVED',
        NOT: { type: 'OFF' } },
      include: {
        employee: {
          select: {
            firstName: true,
            lastName: true,
            department: { select: { id: true, name: true } } } } },
      orderBy: { date: 'asc' } });

    if (!shift) return res.json(null);

    const template = await prisma.shiftTemplate.findFirst({ where: { name: shift.type } });
    res.json({ shift, template });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch upcoming shift' });
  }
});

// ── POST /api/shifts (upsert) ────────────────────────────────────────────────────
router.post('/', requirePermissionOrAdmin('page:shifts'), async (req: Request, res: Response) => {
  try {
    const { employeeId, date, type, status, approvalStatus } = req.body;
    if (isDeptHead(req)) {
      const emp = await prisma.employee.findUnique({ where: { id: employeeId } });
      if (!emp || emp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Employee belongs to a different department.' });
      }
    }
    if (!employeeId || !date || !type) {
      return res.status(400).json({ error: 'employeeId, date, and type are required' });
    }

    const resolvedApproval = approvalStatus ?? 'APPROVED';
    const parsedDate = new Date(date);
    if (isNaN(parsedDate.getTime())) {
      return res.status(400).json({ error: 'Invalid date' });
    }
    // Same day marker attendance uses on punch-in, so a Shifts-page edit is
    // visible to the very next clock-in.
    const resolvedDate = baghdadDayStart(parsedDate);

    const shift = await prisma.shift.upsert({
      where: {
        employeeId_date: {
          employeeId: employeeId,
          date: resolvedDate }
      },
      update: {
        type,
        status: status || 'SCHEDULED',
        approvalStatus: resolvedApproval
      },
      create: {
        employeeId: employeeId,
        date: resolvedDate,
        type,
        status: status || 'SCHEDULED',
        approvalStatus: resolvedApproval
      },
      include: { employee: { select: EMPLOYEE_SELECT } }
    });

    res.status(201).json(shift);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create/update shift' });
  }
});

// ── POST /api/shifts/bulk ─────────────────────────────────────────────────────────
router.post('/bulk', requirePermissionOrAdmin('page:shifts'), async (req: Request, res: Response) => {
  try {
    const { startDate, endDate, departmentId, departmentIds, type, includeFridays, employeeIds, excludedDays } = req.body;
    if (!startDate || !endDate || !type) {
      return res.status(400).json({ error: 'startDate, endDate, and type are required' });
    }

    const resolvedStart = new Date(startDate);
    const resolvedEnd = new Date(endDate);
    if (isNaN(resolvedStart.getTime()) || isNaN(resolvedEnd.getTime())) {
      return res.status(400).json({ error: 'Invalid startDate or endDate' });
    }

    const empWhere: any = { isActive: true };

    if (employeeIds && Array.isArray(employeeIds) && employeeIds.length > 0) {
      empWhere.id = { in: employeeIds };
      if (isDeptHead(req)) {
        empWhere.departmentId = req.user.departmentId;
      }
    } else {
      if (isDeptHead(req)) {
        empWhere.departmentId = req.user.departmentId;
      } else if (departmentIds && Array.isArray(departmentIds) && departmentIds.length > 0) {
        empWhere.departmentId = { in: departmentIds };
      } else if (departmentId) {
        empWhere.departmentId = departmentId;
      }
    }

    const employees = await prisma.employee.findMany({ where: empWhere, select: { id: true } });
    const targetEmployeeIds = employees.map((e: any) => e.id);

    if (targetEmployeeIds.length === 0) {
      return res.status(404).json({ error: 'No active employees found for the given criteria.' });
    }

    const isAdmin = isStrictAdmin(req) || isHrManager(req);
    const approvalStatus = !isAdmin && isDeptHead(req) ? 'PENDING_HR' : 'APPROVED';

    // Build upsert operations
    const upsertOperations: any[] = [];
    let currentDate = baghdadDayStart(resolvedStart);
    const endDateOnly = baghdadDayStart(resolvedEnd);

    const settingDeptId = isDeptHead(req)
      ? req.user.departmentId
      : (departmentId as string | undefined)
        || (Array.isArray(departmentIds) && departmentIds[0]);
    const deptSetting = settingDeptId
      ? await prisma.attendanceSetting.findUnique({ where: { departmentId: settingDeptId } })
      : null;
    const excludeFridays = attendanceRulesFromSetting(deptSetting).fridayRestDayExclusion;

    while (currentDate <= endDateOnly) {
      if (Array.isArray(excludedDays) && excludedDays.includes(currentDate.getDay())) {
        currentDate = addBaghdadDays(currentDate, 1);
        continue;
      }

      const friday = isBaghdadFriday(currentDate);
      const dayType = (excludeFridays && friday && !includeFridays && !isOffShiftType(type)) ? 'OFF' : type;
      for (const empId of targetEmployeeIds) {
        const shiftDate = new Date(currentDate);
        upsertOperations.push(
          prisma.shift.upsert({
            where: {
              employeeId_date: {
                employeeId: empId,
                date: shiftDate } },
            update: {
              type: dayType,
              status: 'SCHEDULED',
              approvalStatus },
            create: {
              employeeId: empId,
              date: shiftDate,
              type: dayType,
              status: 'SCHEDULED',
              approvalStatus } })
        );
      }
      currentDate = addBaghdadDays(currentDate, 1);
    }

    // Execute all upserts safely inside a transaction
    await prisma.$transaction(upsertOperations);

    res.status(201).json({ success: true, count: upsertOperations.length });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to bulk assign shifts' });
  }
});

// ── POST /api/shifts/requests/bulk-approve ─────────────────────────────────────────────────────────
router.post(['/requests/bulk-approve', '/bulk-approve'], requirePermission('MANAGE_SHIFTS'), async (req: Request, res: Response) => {
  try {
    const { shiftIds } = req.body;
    if (!Array.isArray(shiftIds) || shiftIds.length === 0) {
      return res.status(400).json({ error: 'shiftIds array is required' });
    }

    if (isDeptHead(req)) {
      // Find all shifts and check if they belong to the dept head's department
      const targetShifts = await prisma.shift.findMany({
        where: { id: { in: shiftIds } },
        include: { employee: true }
      });
      const invalidShifts = targetShifts.filter(s => s.employee.departmentId !== req.user.departmentId);
      if (invalidShifts.length > 0) {
        return res.status(403).json({ error: 'Forbidden: Some shifts belong to a different department.' });
      }
    }

    await prisma.shift.updateMany({
      where: { id: { in: shiftIds } },
      data: { approvalStatus: 'APPROVED' }
    });

    res.json({ success: true, count: shiftIds.length });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to bulk approve shifts' });
  }
});

// ── PUT /api/shifts/:id/approve ────────────────────────────────────────────────
router.put('/:id/approve', requirePermission('MANAGE_SHIFTS'), async (req: Request, res: Response) => {
  try {
    if (isDeptHead(req)) {
      const targetShift = await prisma.shift.findUnique({
        where: { id: String(req.params.id) },
        include: { employee: true }
      });
      if (!targetShift) return res.status(404).json({ error: 'Shift not found' });
      if (targetShift.employee.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Shift belongs to a different department.' });
      }
    }
    const shift = await prisma.shift.update({
      where: { id: String(req.params.id) },
      data:  { approvalStatus: 'APPROVED' },
      include: { employee: { select: EMPLOYEE_SELECT } } });
    res.json(shift);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to approve shift' });
  }
});

// ── PUT /api/shifts/:id/reject ────────────────────────────────────────────────────
router.put('/:id/reject', requirePermission('MANAGE_SHIFTS'), async (req: Request, res: Response) => {
  try {
    if (isDeptHead(req)) {
      const targetShift = await prisma.shift.findUnique({
        where: { id: String(req.params.id) },
        include: { employee: true }
      });
      if (!targetShift) return res.status(404).json({ error: 'Shift not found' });
      if (targetShift.employee.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Shift belongs to a different department.' });
      }
    }
    const shift = await prisma.shift.update({
      where: { id: String(req.params.id) },
      data:  { approvalStatus: 'REJECTED' },
      include: { employee: { select: EMPLOYEE_SELECT } } });
    res.json(shift);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to reject shift' });
  }
});

// ── PUT /api/shifts/:id ────────────────────────────────────────────────────────────
router.put('/:id', requirePermissionOrAdmin('page:shifts'), async (req: Request, res: Response) => {
  try {
    const { type, status, approvalStatus } = req.body;
    if (isDeptHead(req)) {
      const targetShift = await prisma.shift.findUnique({
        where: { id: String(req.params.id) },
        include: { employee: true }
      });
      if (!targetShift) return res.status(404).json({ error: 'Shift not found' });
      if (targetShift.employee.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Shift belongs to a different department.' });
      }
    }
    const shift = await prisma.shift.update({
      where: { id: String(req.params.id) },
      data:  { type, status, approvalStatus } });
    res.json(shift);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update shift' });
  }
});

// ── DELETE /api/shifts/:id ────────────────────────────────────────────────────────────
router.delete('/:id', requirePermissionOrAdmin('page:shifts'), async (req: Request, res: Response) => {
  try {
    if (isDeptHead(req)) {
      const targetShift = await prisma.shift.findUnique({
        where: { id: String(req.params.id) },
        include: { employee: true }
      });
      if (!targetShift) return res.status(404).json({ error: 'Shift not found' });
      if (targetShift.employee.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Shift belongs to a different department.' });
      }
    }
    await prisma.shift.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete shift' });
  }
});

export default router;
