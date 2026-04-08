import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../prisma';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'hospital-hr-dev-secret-2024';

function extractCaller(req: Request): { sub: string; role: string; departmentId?: string } | null {
  try {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) return null;
    return jwt.verify(auth.slice(7), JWT_SECRET) as any;
  } catch {
    return null;
  }
}

// GET leave requests — with RBAC + date-range + department filtering
router.get('/', async (req: Request, res: Response) => {
  try {
    const { employeeId, status, type, startDate, endDate, departmentId } = req.query;
    const caller = extractCaller(req);

    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;
    if (status)     where.status     = status as string;
    if (type)       where.type       = type as string;

    // ── Date-range filter (on leave.startDate) ──────────────────────────
    if (startDate || endDate) {
      where.startDate = {};
      if (startDate) {
        where.startDate.gte = new Date(startDate as string);
      }
      if (endDate) {
        const endDt = new Date(endDate as string);
        endDt.setHours(23, 59, 59, 999);
        where.startDate.lte = endDt;
      }
    }

    // ── RBAC: department scoping ─────────────────────────────────────────
    if (caller?.role === 'DEPT_HEAD') {
      // DEPT_HEAD: ALWAYS restricted to their own department — ignore any requested departmentId
      where.employee = { departmentId: caller.departmentId };
    } else if (
      caller?.role === 'HR_MANAGER' ||
      caller?.role === 'SUPER_ADMIN' ||
      caller?.role === 'ACCOUNTING'
    ) {
      // Admins: optional department filter
      if (departmentId) {
        where.employee = { departmentId: departmentId as string };
      }
    } else if (caller) {
      // STAFF: only their own leaves
      where.employeeId = caller.sub;
    }

    const leaves = await prisma.leave.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeId: true,
            jobTitle: true, avatar: true,
            department: { select: { id: true, name: true } }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(leaves);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch leave requests' });
  }
});

// GET leave stats
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayEnd = new Date(today);
    todayEnd.setHours(23, 59, 59, 999);

    const [pending, approved, rejected, onLeaveToday] = await Promise.all([
      prisma.leave.count({ where: { status: { in: ['PENDING_HEAD', 'PENDING_HR'] } } }),
      prisma.leave.count({ where: { status: 'APPROVED' } }),
      prisma.leave.count({ where: { status: 'REJECTED' } }),
      prisma.leave.count({
        where: {
          status: 'APPROVED',
          startDate: { lte: todayEnd },
          endDate: { gte: today }
        }
      })
    ]);
    res.json({ pending, approved, rejected, onLeaveToday });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch leave stats' });
  }
});

// GET leave analytics — chart data aggregated by month and department
router.get('/analytics', async (req: Request, res: Response) => {
  try {
    const year = parseInt(req.query.year as string) || new Date().getFullYear();
    const startOfYear = new Date(`${year}-01-01T00:00:00.000Z`);
    const endOfYear = new Date(`${year}-12-31T23:59:59.999Z`);

    const leaves = await prisma.leave.findMany({
      where: { startDate: { gte: startOfYear, lte: endOfYear } },
      include: {
        employee: {
          select: {
            firstName: true, lastName: true, jobTitle: true,
            department: { select: { name: true } }
          }
        }
      },
      orderBy: { startDate: 'asc' }
    });

    const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

    // Monthly breakdown by leave type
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

    // Department breakdown (count of leave requests)
    const deptMap: Record<string, number> = {};
    leaves.forEach(l => {
      const dept = l.employee?.department?.name || 'Other';
      deptMap[dept] = (deptMap[dept] || 0) + 1;
    });
    const departmentLeaves = Object.entries(deptMap)
      .map(([dept, total]) => ({ dept, total }))
      .sort((a, b) => b.total - a.total);

    // Type breakdown for pie chart
    const typeMap: Record<string, number> = {};
    leaves.forEach(l => { typeMap[l.type] = (typeMap[l.type] || 0) + 1; });
    const typeBreakdown = Object.entries(typeMap).map(([name, value]) => ({ name, value }));

    // Detailed records (most recent 50)
    const detailedRecords = leaves.slice(-50).reverse().map(l => ({
      id: l.id,
      name: `${l.employee.firstName} ${l.employee.lastName}`,
      role: l.employee.jobTitle,
      dept: l.employee?.department?.name || 'N/A',
      type: l.type,
      startDate: l.startDate,
      endDate: l.endDate,
      days: Math.ceil((new Date(l.endDate).getTime() - new Date(l.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1,
      status: l.status,
      reason: l.reason,
    }));

    res.json({ year, monthlyTrends, departmentLeaves, typeBreakdown, detailedRecords });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch leave analytics' });
  }
});

// GET leave balance for an employee
router.get('/balance/:employeeId', async (req: Request, res: Response) => {
  try {
    const year = new Date().getFullYear();
    const startOfYear = new Date(`${year}-01-01T00:00:00.000Z`);

    const approvedLeaves = await prisma.leave.findMany({
      where: {
        employeeId: req.params.employeeId,
        status: 'APPROVED',
        startDate: { gte: startOfYear }
      }
    });

    const daysBetween = (start: Date, end: Date) =>
      Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1);

    const taken: Record<string, number> = {};
    approvedLeaves.forEach(l => {
      const days = daysBetween(new Date(l.startDate), new Date(l.endDate));
      taken[l.type] = (taken[l.type] || 0) + days;
    });

    const ENTITLEMENT: Record<string, number> = {
      ANNUAL: 21, SICK: 14, MATERNITY: 90, EMERGENCY: 5, UNPAID: 0
    };

    const balances = Object.entries(ENTITLEMENT).map(([type, total]) => ({
      type,
      total,
      taken: taken[type] || 0,
      remaining: Math.max(0, total - (taken[type] || 0))
    }));

    const totalEntitlement = Object.values(ENTITLEMENT).reduce((a, b) => a + b, 0);
    const totalTaken = Object.values(taken).reduce((a, b) => a + b, 0);

    res.json({
      employeeId: req.params.employeeId,
      year,
      totalEntitlement,
      totalTaken,
      totalRemaining: Math.max(0, totalEntitlement - totalTaken),
      balances
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch leave balance' });
  }
});

// POST create leave request
router.post('/', async (req: Request, res: Response) => {
  try {
    const { employeeId, type, startDate, endDate, reason } = req.body;
    if (!employeeId || !type || !startDate || !endDate || !reason) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const leave = await prisma.leave.create({
      data: {
        employeeId,
        type,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        reason,
        status: 'PENDING_HEAD'
      },
      include: {
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeId: true,
            jobTitle: true, avatar: true,
            department: { select: { name: true } }
          }
        }
      }
    });

    res.status(201).json(leave);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create leave request' });
  }
});

// PATCH update leave status (approve/reject)
router.patch('/:id/status', async (req: Request, res: Response) => {
  try {
    const { status, approvedById, comments } = req.body;
    if (!status) return res.status(400).json({ error: 'Status required' });

    const validStatuses = ['PENDING_HEAD', 'PENDING_HR', 'APPROVED', 'REJECTED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const leave = await prisma.leave.update({
      where: { id: req.params.id },
      data: { status, approvedById, comments },
      include: {
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeId: true,
            jobTitle: true, avatar: true,
            department: { select: { name: true } }
          }
        }
      }
    });

    res.json(leave);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update leave status' });
  }
});

// DELETE leave request
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    await prisma.leave.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete leave request' });
  }
});

export default router;
