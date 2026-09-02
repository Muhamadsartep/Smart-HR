import { Router, Request, Response } from 'express';
import cache from '../lib/cache.js';
import prisma from '../prisma.js';
import { requireAdmin, requireAdminOrDeptHead, isDeptHead, isStrictAdmin, requirePermissionOrAdmin } from '../middleware/rbac.js';
import { auditMiddleware } from '../middleware/audit.js';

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
router.get('/', requirePermissionOrAdmin(['page:leave-dashboard', 'page:leave']), async (req: Request, res: Response) => {
  try {
    const { employeeId, status, type, startDate, endDate, departmentId } = req.query;

    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;
    if (status)     where.status     = (status as string).toUpperCase();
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

    // Dept heads see their own department's leaves by default
    const user = req.user;
    const userRoleName = (user.roleName || '').toUpperCase();
    const isHrOrAdmin =
      user.isTenantAdmin ||
      user.isPlatformAdmin ||
      userRoleName === 'SUPER_ADMIN' ||
      userRoleName === 'HR_MANAGER' ||
      userRoleName === 'ADMIN' ||
      // New unified permission key
      user.permissions?.includes('action:leave:view_all') ||
      // Legacy key (pre-migration JWTs still in circulation)
      user.permissions?.includes('leave:view_all');

    if (isDeptHead(req)) {
      // If an explicit departmentId filter was passed, honour it only when it
      // matches the requester's own department (prevents cross-dept reads).
      const effectiveDeptId = departmentId && departmentId === req.user.departmentId
        ? departmentId as string
        : req.user.departmentId;
      if (!effectiveDeptId) {
        // DEPT_HEAD with no department assigned — return own leaves only
        where.employeeId = user.id;
      } else {
        where.employee = { departmentId: effectiveDeptId };
      }
    } else if (isHrOrAdmin) {
      if (departmentId) where.employee = { departmentId: departmentId as string };
    } else {
      // Regular employee — own leaves only
      where.employeeId = user.id;
    }

    const rawLimit = req.query.limit as string | undefined;
    const limit  = rawLimit ? Math.min(parseInt(rawLimit) || 100, 500) : undefined;
    const offset = Math.max(parseInt(req.query.offset as string) || 0,  0);

    const [leaves, total] = await Promise.all([
      prisma.leave.findMany({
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
      prisma.leave.count({ where }),
    ]);

    res.setHeader('X-Total-Count', String(total));
    res.json(leaves);
  } catch (error) {
    console.error('[leaves] GET / error:', error);
    res.status(500).json({ error: 'Failed to fetch leave requests' });
  }
});

// ── GET leave stats ───────────────────────────────────────────────────────────
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayEnd = new Date(today);
    todayEnd.setHours(23, 59, 59, 999);

    const { user } = req;
    // DEPT_HEAD is now treated as a global manager to prevent empty states
    // when user.departmentId is null.
    const baseWhere: any = {};

    const [pending, approved, rejected, onLeaveToday] = await Promise.all([
      prisma.leave.count({ where: { ...baseWhere, status: { in: ['PENDING_HEAD', 'PENDING_HR'] } } }),
      prisma.leave.count({ where: { ...baseWhere, status: 'APPROVED' } }),
      prisma.leave.count({ where: { ...baseWhere, status: 'REJECTED' } }),
      prisma.leave.count({
        where: {
          ...baseWhere,
          status: 'APPROVED',
          startDate: { lte: todayEnd },
          endDate:   { gte: today },
        },
      }),
    ]);

    res.json({ pending, approved, rejected, onLeaveToday });
  } catch (error) {
    console.error('[leaves] GET /stats error:', error);
    res.status(500).json({ error: 'Failed to fetch leave stats' });
  }
});

// ── GET leave analytics ───────────────────────────────────────────────────────
router.get('/analytics', async (req: Request, res: Response) => {
  try {
    const year = parseInt(req.query.year as string) || new Date().getFullYear();

    const { user } = req;
    const isAdmin = user.isTenantAdmin || user.isPlatformAdmin ||
      ['SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN', 'HR_MANAGER'].includes((user.roleName || '').toUpperCase());

    // Department heads may only see analytics scoped to their own department
    const deptId = (!isAdmin && isDeptHead(req)) ? (user.departmentId ?? null) : null;

    const cacheKey = `leave-analytics:${year}:${deptId || 'all'}`;
    const cached = cache.get(cacheKey);
    if (cached) return res.json(cached);

    const startOfYear = new Date(`${year}-01-01T00:00:00.000Z`);
    const endOfYear   = new Date(`${year}-12-31T23:59:59.999Z`);

    const where: any = { startDate: { gte: startOfYear, lte: endOfYear } };
    if (deptId) where.employee = { departmentId: deptId };

    const leaves = await prisma.leave.findMany({
      where,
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
      where: { id: String(req.params.employeeId) },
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

// ── Create leave request ──────────────────────────────────────────────────────
router.post('/', requirePermissionOrAdmin('page:leave'), async (req: Request, res: Response) => {
  try {
    const u = req.user;
    const isAdmin = isStrictAdmin(req); // true for ADMIN, SUPER_ADMIN, TENANT_ADMIN, HR_MANAGER

    // SECURITY: non-admins may only file leave for themselves;
    // admins/dept-heads may file on behalf of others, but DEPT_HEADs are
    // strictly restricted to employees in their own department.
    let employeeId = u.id;
    if ((isAdmin || isDeptHead(req)) && req.body.employeeId) {
      employeeId = req.body.employeeId;

      // ── Department isolation for DEPT_HEAD ────────────────────────────
      if (isDeptHead(req) && !isAdmin) {
        const targetEmp = await prisma.employee.findUnique({
          where:  { id: employeeId },
          select: { departmentId: true },
        });
        if (!targetEmp) {
          return res.status(404).json({ error: 'Target employee not found' });
        }
        if (targetEmp.departmentId !== u.departmentId) {
          return res.status(403).json({
            error: 'Forbidden: You may only file leave on behalf of employees in your own department.',
          });
        }
      }
    }
    const { type, startDate, endDate, reason, isHourly, startTime, endTime, durationHours } = req.body;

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

    const leave = await prisma.leave.create({
      data: {
        tenantId:  u.tenantId,
        employeeId,
        type,
        startDate: start,
        endDate:   end,
        isHourly:  Boolean(isHourly),
        startTime: isHourly ? startTime : null,
        endTime:   isHourly ? endTime : null,
        durationHours: (isHourly && durationHours) ? parseFloat(durationHours.toString()) : null,
        reason,
        status: 'PENDING_HEAD',
      } as any,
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

    cache.invalidatePrefix('leave-analytics:');
    cache.invalidate('dashboard');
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
router.patch('/:id/status', requirePermissionOrAdmin(['action:leave:approve_hr', 'action:leave:approve_head']), async (req: Request, res: Response) => {
  try {
    const { status, approvedById, comments } = req.body;

    if (!status) return res.status(400).json({ error: 'Status required' });

    // Fetch current leave row — include the employee's role so we can check
    // if the requester is a DEPT_HEAD trying to approve another DEPT_HEAD's leave.
    const leave = await prisma.leave.findFirst({
      where: { id: String(req.params.id) },
      include: {
        employee: {
          include: { role: true },
        },
      },
    });
    if (!leave) return res.status(404).json({ error: 'Leave request not found' });

    // ── RBAC / Permissions Check ──────────────────────────────────────────
    const u = req.user;
    const isAdmin = isStrictAdmin(req); // true for ADMIN, SUPER_ADMIN, TENANT_ADMIN, HR_MANAGER

    const isHeadRole = isDeptHead(req);

    if (!isAdmin && !isHeadRole) {
      return res.status(403).json({ error: 'Forbidden: this action requires admin or department head privileges.' });
    }

    // ── DEPT_HEAD cannot approve/reject another DEPT_HEAD's leave ─────────
    // Only ADMIN / HR_MANAGER (isStrictAdmin) may act on a DEPT_HEAD's request.
    // This prevents peer-level approvals between department heads.
    if (!isAdmin && isHeadRole) {
      const targetRoleName = ((leave.employee as any).role?.name || '').toUpperCase();
      const isDeptHeadLeave = targetRoleName === 'DEPT_HEAD' || targetRoleName === 'DEPARTMENT_HEAD';
      if (isDeptHeadLeave) {
        return res.status(403).json({
          error: 'Forbidden: Only ADMIN or HR_MANAGER can approve or reject a Department Head\'s leave request.',
        });
      }
    }

    // ── Department isolation for DEPT_HEAD ───────────────────────────────
    // A department head may only approve/reject leaves for employees in
    // their own department. Admins are exempt from this check.
    if (isHeadRole && !isAdmin) {
      if (!u.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Your account has no department assigned.' });
      }
      if (leave.employee.departmentId !== u.departmentId) {
        return res.status(403).json({
          error: 'Forbidden: You may only approve or reject leave requests for employees in your own department.',
        });
      }
    }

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
        // Hourly leaves are strictly zero-deduction
        if (balanceField && !leave.isHourly) {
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

      cache.invalidatePrefix('leave-analytics:');
      cache.invalidate('dashboard');
      return res.json(updated);
    }

    // ── Non-final transitions (advance ladder or reject) ─────────────────
    const updated = await prisma.leave.update({
      where: { id: String(req.params.id) },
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

    cache.invalidatePrefix('leave-analytics:');
    cache.invalidate('dashboard');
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
router.delete('/:id', requirePermissionOrAdmin('page:leave'), async (req: Request, res: Response) => {
  try {
    const leave = await prisma.leave.findFirst({ where: { id: String(req.params.id) } });
    if (!leave) return res.status(404).json({ error: 'Leave request not found' });

    if (leave.status === 'APPROVED') {
      return res.status(400).json({
        error: 'Cannot delete an approved leave request. Reverse or adjust the leave balance manually instead.',
      });
    }

    await prisma.leave.delete({ where: { id: String(req.params.id) } });
    cache.invalidatePrefix('leave-analytics:');
    cache.invalidate('dashboard');
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete leave request' });
  }
});

export default router;
