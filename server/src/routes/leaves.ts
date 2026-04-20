import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant';
import cache from '../lib/cache';
import { requireAdmin } from '../middleware/rbac';
import { auditMiddleware } from '../middleware/audit';

const router = Router();

// Audit every leave mutation (CREATE / UPDATE / DELETE).
router.use(auditMiddleware('Leave'));

// ── GET leave requests — RBAC + date-range filtering ─────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, status, type, startDate, endDate, departmentId } = req.query;

    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;
    if (status)     where.status     = status as string;
    if (type)       where.type       = type as string;

    // True date-range overlap: leave overlaps [startDate, endDate] iff
    //   leave.startDate <= endDate  AND  leave.endDate >= startDate
    if (startDate || endDate) {
      const rangeStart = startDate ? new Date(startDate as string) : null;
      let rangeEnd: Date | null = null;
      if (endDate) {
        rangeEnd = new Date(endDate as string);
        rangeEnd.setHours(23, 59, 59, 999);
      }
      if ((startDate && isNaN(rangeStart!.getTime())) ||
          (endDate   && isNaN(rangeEnd!.getTime()))) {
        return res.status(400).json({ error: 'Invalid startDate or endDate' });
      }
      if (rangeEnd)   where.startDate = { lte: rangeEnd };
      if (rangeStart) where.endDate   = { gte: rangeStart };
    }

    // ── Permission-based scoping ──────────────────────────────────────────
    const { user } = req;
    const canViewAll = user.isTenantAdmin || user.permissions.includes('leave:view_all');
    const isDeptHead = user.permissions.includes('leave:view_department');

    if (isDeptHead && !canViewAll) {
      where.employee = { departmentId: user.departmentId };
    } else if (canViewAll) {
      if (departmentId) where.employee = { departmentId: departmentId as string };
    } else {
      // Regular employee — own leaves only
      where.employeeId = user.id;
    }

    const rawLimit = req.query.limit as string | undefined;
    const limit  = rawLimit ? Math.min(parseInt(rawLimit) || 100, 500) : undefined;
    const offset = Math.max(parseInt(req.query.offset as string) || 0,  0);

    const [leaves, total] = await Promise.all([
      db.leave.findMany({
        where,
        select: {
          id: true, type: true, startDate: true, endDate: true, reason: true,
          status: true, comments: true, createdAt: true, employeeId: true,
          employee: {
            select: {
              id: true, firstName: true, lastName: true, employeeId: true,
              jobTitle: true, avatar: true,
              department: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        ...(limit != null ? { take: limit, skip: offset } : {}),
      }),
      db.leave.count({ where }),
    ]);

    res.setHeader('X-Total-Count', String(total));
    res.json(leaves);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch leave requests' });
  }
});

// ── GET leave stats ───────────────────────────────────────────────────────────
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayEnd = new Date(today);
    todayEnd.setHours(23, 59, 59, 999);

    const [pending, approved, rejected, onLeaveToday] = await Promise.all([
      db.leave.count({ where: { status: { in: ['PENDING_HEAD', 'PENDING_HR'] } } }),
      db.leave.count({ where: { status: 'APPROVED' } }),
      db.leave.count({ where: { status: 'REJECTED' } }),
      db.leave.count({
        where: {
          status: 'APPROVED',
          startDate: { lte: todayEnd },
          endDate:   { gte: today },
        },
      }),
    ]);

    res.json({ pending, approved, rejected, onLeaveToday });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch leave stats' });
  }
});

// ── GET leave analytics ───────────────────────────────────────────────────────
router.get('/analytics', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const year = parseInt(req.query.year as string) || new Date().getFullYear();

    const cacheKey = `leave-analytics:${req.user.tenantId}:${year}`;
    const cached = cache.get(cacheKey);
    if (cached) return res.json(cached);

    const startOfYear = new Date(`${year}-01-01T00:00:00.000Z`);
    const endOfYear   = new Date(`${year}-12-31T23:59:59.999Z`);

    const leaves = await db.leave.findMany({
      where: { startDate: { gte: startOfYear, lte: endOfYear } },
      select: {
        id: true, type: true, startDate: true, endDate: true, reason: true,
        status: true,
        employee: {
          select: {
            firstName: true, lastName: true, jobTitle: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: { startDate: 'asc' },
    });

    const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

    const monthlyTrends = MONTHS.map((month, idx) => {
      const inMonth = leaves.filter(l => new Date(l.startDate).getMonth() === idx);
      return {
        month,
        SICK:      inMonth.filter(l => l.type === 'SICK').length,
        ANNUAL:    inMonth.filter(l => l.type === 'ANNUAL').length,
        MATERNITY: inMonth.filter(l => l.type === 'MATERNITY').length,
        EMERGENCY: inMonth.filter(l => l.type === 'EMERGENCY').length,
        UNPAID:    inMonth.filter(l => l.type === 'UNPAID').length,
      };
    });

    const deptMap: Record<string, number> = {};
    leaves.forEach(l => {
      const dept = l.employee?.department?.name || 'Other';
      deptMap[dept] = (deptMap[dept] || 0) + 1;
    });
    const departmentLeaves = Object.entries(deptMap)
      .map(([dept, total]) => ({ dept, total }))
      .sort((a, b) => b.total - a.total);

    const typeMap: Record<string, number> = {};
    leaves.forEach(l => { typeMap[l.type] = (typeMap[l.type] || 0) + 1; });
    const typeBreakdown = Object.entries(typeMap).map(([name, value]) => ({ name, value }));

    const detailedRecords = leaves.slice(-50).reverse().map(l => ({
      id:        l.id,
      name:      `${l.employee.firstName} ${l.employee.lastName}`,
      role:      l.employee.jobTitle,
      dept:      l.employee?.department?.name || 'N/A',
      type:      l.type,
      startDate: l.startDate,
      endDate:   l.endDate,
      days:      Math.ceil((new Date(l.endDate).getTime() - new Date(l.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1,
      status:    l.status,
      reason:    l.reason,
    }));

    const result = { year, monthlyTrends, departmentLeaves, typeBreakdown, detailedRecords };
    cache.set(cacheKey, result, 15_000);
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch leave analytics' });
  }
});

// ── GET leave balance for an employee ────────────────────────────────────────
router.get('/balance/:employeeId', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const year = new Date().getFullYear();
    const startOfYear = new Date(`${year}-01-01T00:00:00.000Z`);

    const approvedLeaves = await db.leave.findMany({
      where: {
        employeeId: req.params.employeeId,
        status:     'APPROVED',
        startDate:  { gte: startOfYear },
      },
    });

    const daysBetween = (start: Date, end: Date) =>
      Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1);

    const taken: Record<string, number> = {};
    approvedLeaves.forEach(l => {
      const days = daysBetween(new Date(l.startDate), new Date(l.endDate));
      taken[l.type] = (taken[l.type] || 0) + days;
    });

    const ENTITLEMENT: Record<string, number> = {
      ANNUAL: 21, SICK: 14, MATERNITY: 90, EMERGENCY: 5, UNPAID: 0,
    };

    const balances = Object.entries(ENTITLEMENT).map(([type, total]) => ({
      type,
      total,
      taken:     taken[type] || 0,
      remaining: Math.max(0, total - (taken[type] || 0)),
    }));

    const totalEntitlement = Object.values(ENTITLEMENT).reduce((a, b) => a + b, 0);
    const totalTaken       = Object.values(taken).reduce((a, b) => a + b, 0);

    res.json({
      employeeId: req.params.employeeId,
      year,
      totalEntitlement,
      totalTaken,
      totalRemaining: Math.max(0, totalEntitlement - totalTaken),
      balances,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch leave balance' });
  }
});

// ── POST create leave request ─────────────────────────────────────────────────
router.post('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const u = req.user;
    const role = (u.roleName || '').toUpperCase();
    const isAdmin = u.isTenantAdmin || u.isPlatformAdmin
      || role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'TENANT_ADMIN';

    // SECURITY: non-admins may only file leave for themselves; admins may file on behalf of anyone.
    const employeeId = isAdmin && req.body.employeeId ? req.body.employeeId : u.id;
    const { type, startDate, endDate, reason } = req.body;

    if (!type || !startDate || !endDate || !reason) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const leave = await db.leave.create({
      data: {
        employeeId,
        type,
        startDate: new Date(startDate),
        endDate:   new Date(endDate),
        reason,
        status: 'PENDING_HEAD',
      },
      include: {
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeId: true,
            jobTitle: true, avatar: true,
            department: { select: { name: true } },
          },
        },
      },
    });

    cache.invalidatePrefix(`leave-analytics:${req.user.tenantId}`);
    cache.invalidate(`dashboard:${req.user.tenantId}`);
    res.status(201).json(leave);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create leave request' });
  }
});

// ── PATCH update leave status (approve / reject) ──────────────────────────────
router.patch('/:id/status', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { status, approvedById, comments } = req.body;

    if (!status) return res.status(400).json({ error: 'Status required' });

    const validStatuses = ['PENDING_HEAD', 'PENDING_HR', 'APPROVED', 'REJECTED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const leave = await db.leave.update({
      where: { id: req.params.id },
      data:  { status, approvedById, comments },
      include: {
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeId: true,
            jobTitle: true, avatar: true,
            department: { select: { name: true } },
          },
        },
      },
    });

    cache.invalidatePrefix(`leave-analytics:${req.user.tenantId}`);
    cache.invalidate(`dashboard:${req.user.tenantId}`);
    res.json(leave);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update leave status' });
  }
});

// ── DELETE leave request ──────────────────────────────────────────────────────
router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.leave.delete({ where: { id: req.params.id } });
    cache.invalidatePrefix(`leave-analytics:${req.user.tenantId}`);
    cache.invalidate(`dashboard:${req.user.tenantId}`);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete leave request' });
  }
});

export default router;
