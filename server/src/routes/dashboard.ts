import { EmployeeStatus } from '@prisma/client';
import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';
import cache from '../lib/cache.js';

const router = Router();

const DASHBOARD_TTL = 10_000;

router.get('/stats', async (req: Request, res: Response) => {
  try {
    const tenantId = req.user.tenantId;
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    const deptId = isDeptHead ? req.user.departmentId : null;
    const cacheKey = `dashboard:${tenantId}:${deptId || 'all'}`;
    const cached = cache.get(cacheKey);
    if (cached) return res.json(cached);

    const db = createTenantPrisma(tenantId);

    // ── Today's bounds. Shifts/attendance dates are stored at UTC midnight,
    //    so we anchor "today" to UTC midnight too. This avoids the timezone
    //    mismatch where the server's local-midnight differs from the date
    //    column's UTC-midnight, which previously hid today's shifts.
    const now = new Date();
    const today = new Date(Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0
    ));
    const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
    const thirtyDaysFromNow = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

    const empWhere: any = { isActive: true, status: EmployeeStatus.ACTIVE };
    if (isDeptHead && deptId) empWhere.departmentId = deptId;

    const shiftWhere: any = { date: { gte: today, lt: tomorrow }, status: 'SCHEDULED' };
    if (isDeptHead && deptId) shiftWhere.employee = { departmentId: deptId };

    const leaveWhere: any = { status: { in: ['PENDING_HEAD', 'PENDING_HR'] } };
    if (isDeptHead && deptId) leaveWhere.employee = { departmentId: deptId };

    const licenseWhere: any = {
      isActive: true,
      licenseExpiryDate: { gte: today, lte: thirtyDaysFromNow },
    };
    if (isDeptHead && deptId) licenseWhere.departmentId = deptId;

    const todayShiftsWhere: any = { date: { gte: today, lt: tomorrow }, status: 'SCHEDULED' };
    if (isDeptHead && deptId) todayShiftsWhere.employee = { departmentId: deptId };

    const todayAttendanceWhere: any = { date: { gte: today, lt: tomorrow } };
    if (isDeptHead && deptId) todayAttendanceWhere.employee = { departmentId: deptId };

    const recentLeavesWhere: any = { status: { in: ['PENDING_HEAD', 'PENDING_HR'] } };
    if (isDeptHead && deptId) recentLeavesWhere.employee = { departmentId: deptId };

    const expiringEmployeesWhere: any = {
      isActive: true,
      licenseExpiryDate: { gte: today, lte: thirtyDaysFromNow },
    };
    if (isDeptHead && deptId) expiringEmployeesWhere.departmentId = deptId;

    const [
      totalActiveEmployees,
      todayShiftsCount,
      pendingLeavesCount,
      expiringLicensesCount,
      todayShifts,
      todayAttendance,
      recentLeaves,
      expiringEmployees,
    ] = await Promise.all([
      db.employee.count({ where: empWhere }),

      db.shift.count({ where: shiftWhere }),

      db.leave.count({ where: leaveWhere }),

      db.employee.count({ where: licenseWhere }),

      // ── Today's scheduled shifts (the real "Current Shift Roster" data) ──
      db.shift.findMany({
        where: todayShiftsWhere,
        select: {
          id: true, date: true, type: true, employeeId: true,
          employee: {
            select: {
              firstName: true, lastName: true, avatar: true, jobTitle: true,
              department: { select: { name: true } },
            },
          },
        },
        orderBy: { date: 'asc' },
        take: 50,
      }),

      db.attendance.findMany({
        where: todayAttendanceWhere,
        select: {
          id: true, date: true, checkIn: true, checkOut: true, status: true, shiftType: true,
          employeeId: true,
          employee: {
            select: {
              firstName: true, lastName: true, avatar: true, jobTitle: true,
              department: { select: { name: true } },
            },
          },
        },
        orderBy: { checkIn: 'desc' },
        take: 50,
      }),

      db.leave.findMany({
        where: recentLeavesWhere,
        select: {
          id: true, type: true, startDate: true, endDate: true, reason: true,
          status: true, createdAt: true,
          employee: {
            select: {
              firstName: true, lastName: true, avatar: true, jobTitle: true,
              department: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),

      db.employee.findMany({
        where: expiringEmployeesWhere,
        select: {
          firstName: true, lastName: true, avatar: true, jobTitle: true,
          licenseExpiryDate: true,
          department: { select: { name: true } },
        },
        orderBy: { licenseExpiryDate: 'asc' },
        take: 5,
      }),
    ]);

    const alerts = expiringEmployees.map(e => {
      const daysLeft = Math.ceil(
        ((e.licenseExpiryDate as Date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
      );
      return {
        name:       `${e.firstName} ${e.lastName}`,
        jobTitle:   e.jobTitle,
        department: (e.department as any)?.name || '',
        type:       daysLeft <= 7 ? 'URGENT'  : 'WARNING',
        typeCode:   daysLeft <= 7 ? 'error'   : 'warning',
        message:    `مۆڵەت بەسەردەچێت لە ${daysLeft} ڕۆژدا`,
        daysLeft,
        avatar:     e.avatar || '',
      };
    });

    // Fetch all shift templates for the tenant to resolve startTime/endTime
    const templates = await db.shiftTemplate.findMany({ where: { tenantId } });
    const templateMap = new Map<string, typeof templates[number]>();
    for (const t of templates) {
      templateMap.set(t.name, t);
    }

    // ── Merge today's scheduled shifts with attendance status ────────────
    // One row per scheduled shift. If the employee already clocked in today,
    // we layer their attendance status (ON_TIME/LATE/etc.) on top so the
    // dashboard reflects live duty state. Otherwise it shows as SCHEDULED.
    const attendanceByEmp = new Map<string, typeof todayAttendance[number]>();
    for (const a of todayAttendance) {
      if (a.employeeId) attendanceByEmp.set(a.employeeId, a);
    }
    const seenEmployees = new Set<string>();
    const roster = todayShifts.map(s => {
      if (s.employeeId) seenEmployees.add(s.employeeId);
      const att = s.employeeId ? attendanceByEmp.get(s.employeeId) : undefined;
      const tpl = templateMap.get(s.type);
      return {
        id:        s.id,
        date:      s.date,
        shiftType: s.type,                   // RosterRow reads `shiftType`
        status:    att?.status || 'SCHEDULED',
        checkIn:   att?.checkIn  || null,
        checkOut:  att?.checkOut || null,
        employee:  s.employee,
        startTime: tpl?.startTime || (s.type === 'NIGHT' ? '19:00' : '08:00'),
        endTime:   tpl?.endTime   || (s.type === 'NIGHT' ? '07:00' : '16:00'),
      };
    });
    // Walk-ins / attendance without a scheduled shift still belong on the table
    for (const a of todayAttendance) {
      if (a.employeeId && seenEmployees.has(a.employeeId)) continue;
      const tpl = templateMap.get(a.shiftType);
      roster.push({
        id:        a.id,
        date:      a.date,
        shiftType: a.shiftType,
        status:    a.status,
        checkIn:   a.checkIn,
        checkOut:  a.checkOut,
        employee:  a.employee,
        startTime: tpl?.startTime || (a.shiftType === 'NIGHT' ? '19:00' : '08:00'),
        endTime:   tpl?.endTime   || (a.shiftType === 'NIGHT' ? '07:00' : '16:00'),
      } as any);
    }

    const result = {
      totalActiveEmployees,
      todayShiftsCount,
      pendingLeavesCount,
      expiringLicensesCount,
      roster,
      alerts,
      recentLeaves,
    };

    cache.set(cacheKey, result, DASHBOARD_TTL);
    res.json(result);
  } catch (error) {
    console.error('Dashboard stats error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard stats' });
  }
});

export default router;
