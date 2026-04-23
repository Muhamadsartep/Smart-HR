import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant';
import cache from '../lib/cache';
import prisma from '../prisma';
import { requireAdmin } from '../middleware/rbac';
import { auditMiddleware } from '../middleware/audit';

const router = Router();

// Audit every leave mutation (CREATE / UPDATE / DELETE).
router.use(auditMiddleware('Leave'));

// ── Strict approval ladder ────────────────────────────────────────────────────
// Mirrors the ShiftSwap pattern. No status may be skipped; no backward
// transitions are allowed. Terminal states (APPROVED / REJECTED) are final.
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  PENDING_HEAD: ['PENDING_HR', 'REJECTED'],
  PENDING_HR:   ['APPROVED',   'REJECTED'],
  APPROVED:     [],
  REJECTED:     [],
};

// Leave types that consume named balance fields on Employee.
// MATERNITY, EMERGENCY, UNPAID do not reduce a named quota.
const DEDUCTIBLE_TYPES: Record<string, 'annualLeaveBalance' | 'sickLeaveBalance'> = {
  ANNUAL: 'annualLeaveBalance',
  SICK:   'sickLeaveBalance',
};

function daysBetween(start: Date, end: Date): number {
  return Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1);
}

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
      days:      daysBetween(new Date(l.startDate), new Date(l.endDate)),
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
// Returns the actual stored balance fields from the Employee record (the
// live truth after all approved deductions) plus calculated taken/remaining.
router.get('/balance/:employeeId', async (req: Request, res: Response) => {
  try {
    const employee = await prisma.employee.findFirst({
      where: { id: req.params.employeeId, tenantId: req.user.tenantId },
      select: { annualLeaveBalance: true, sickLeaveBalance: true },
    });
    if (!employee) return res.status(404).json({ error: 'Employee not found' });

    res.json({
      employeeId: req.params.employeeId,
      annualLeaveBalance: employee.annualLeaveBalance,
      sickLeaveBalance:   employee.sickLeaveBalance,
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

    const start = new Date(startDate);
    const end   = new Date(endDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return res.status(400).json({ error: 'Invalid startDate or endDate' });
    }
    if (end < start) {
      return res.status(400).json({ error: 'endDate must be on or after startDate' });
    }

    const leave = await db.leave.create({
      data: {
        employeeId,
        type,
        startDate: start,
        endDate:   end,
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
//
// Strict approval ladder:
//   PENDING_HEAD → PENDING_HR → APPROVED
//   Any non-terminal step may transition to REJECTED. No skipping allowed.
//
// On the FINAL APPROVED transition:
//   Uses prisma.$transaction to atomically:
//     a) Mark the leave APPROVED (only if still PENDING_HR — guards races).
//     b) Calculate calendar days covered.
//     c) Deduct from annualLeaveBalance (ANNUAL) or sickLeaveBalance (SICK).
//        Returns 400 if the balance would go negative; rolls back the tx.
//   MATERNITY / EMERGENCY / UNPAID are approved without a balance deduction.
router.patch('/:id/status', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { status, approvedById, comments } = req.body;

    if (!status) return res.status(400).json({ error: 'Status required' });

    // Fetch current leave row
    const leave = await db.leave.findFirst({ where: { id: req.params.id } });
    if (!leave) return res.status(404).json({ error: 'Leave request not found' });

    // ── Enforce the approval ladder ──────────────────────────────────────
    const allowed = ALLOWED_TRANSITIONS[leave.status] ?? [];
    if (!allowed.includes(status)) {
      return res.status(409).json({
        error: `Invalid transition: cannot move from ${leave.status} to ${status}.`,
        currentStatus: leave.status,
        allowedNext:   allowed,
      });
    }

    // ── Final approval — atomic balance deduction ────────────────────────
    if (status === 'APPROVED') {
      const balanceField = DEDUCTIBLE_TYPES[leave.type as string] ?? null;
      const days = daysBetween(new Date(leave.startDate), new Date(leave.endDate));

      const updated = await prisma.$transaction(async (tx) => {
        // a) Stamp APPROVED — but ONLY if the row is still PENDING_HR.
        //    Using updateMany lets us assert the precondition inside the tx;
        //    if a concurrent request already moved it, count === 0 → throw.
        const stamp = await tx.leave.updateMany({
          where: { id: leave.id, status: 'PENDING_HR' },
          data:  { status: 'APPROVED', approvedById: approvedById ?? null, comments: comments ?? null },
        });
        if (stamp.count !== 1) throw new Error('STALE_LEAVE_STATE');

        // b) + c) Deduct balance (ANNUAL / SICK only)
        if (balanceField) {
          const emp = await tx.employee.findUnique({
            where:  { id: leave.employeeId },
            select: { [balanceField]: true },
          });
          if (!emp) throw new Error('EMPLOYEE_NOT_FOUND');

          const currentBalance = (emp as any)[balanceField] as number;
          if (currentBalance < days) {
            // Insufficient balance — rollback the transaction
            throw new Error(`INSUFFICIENT_BALANCE:${currentBalance}:${days}`);
          }

          await tx.employee.update({
            where: { id: leave.employeeId },
            data:  { [balanceField]: { decrement: days } },
          });
        }

        return tx.leave.findFirst({
          where: { id: leave.id },
          include: {
            employee: {
              select: {
                id: true, firstName: true, lastName: true, employeeId: true,
                jobTitle: true, avatar: true,
                department: { select: { name: true } },
                annualLeaveBalance: true,
                sickLeaveBalance:   true,
              },
            },
          },
        });
      });

      cache.invalidatePrefix(`leave-analytics:${req.user.tenantId}`);
      cache.invalidate(`dashboard:${req.user.tenantId}`);
      return res.json(updated);
    }

    // ── Non-final transitions (advance ladder or reject) ─────────────────
    const updated = await db.leave.update({
      where: { id: req.params.id },
      data:  { status, approvedById: approvedById ?? null, comments: comments ?? null },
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
    res.json(updated);
  } catch (error: any) {
    // ── Race condition: concurrent approver already moved the row ─────────
    if (error?.message === 'STALE_LEAVE_STATE') {
      return res.status(409).json({
        error: 'This request was already updated by someone else. Please refresh.',
      });
    }
    // ── Insufficient leave balance — transaction rolled back ──────────────
    if (error?.message?.startsWith('INSUFFICIENT_BALANCE:')) {
      const [, current, required] = error.message.split(':');
      return res.status(400).json({
        error: `Insufficient leave balance. Employee has ${current} day(s) remaining but ${required} day(s) are required.`,
        code:  'INSUFFICIENT_BALANCE',
        currentBalance: parseInt(current),
        requiredDays:   parseInt(required),
      });
    }
    if (error?.message === 'EMPLOYEE_NOT_FOUND') {
      return res.status(404).json({ error: 'Employee record not found during balance deduction.' });
    }
    console.error('[leaves] patch status error:', error);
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
