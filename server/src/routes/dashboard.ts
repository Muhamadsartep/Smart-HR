import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant';
import cache from '../lib/cache';

const router = Router();

const DASHBOARD_TTL = 10_000;

router.get('/stats', async (req: Request, res: Response) => {
  try {
    const tenantId = req.user.tenantId;
    const cacheKey = `dashboard:${tenantId}`;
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
      db.employee.count({ where: { isActive: true, status: 'ACTIVE' } }),

      db.shift.count({ where: { date: { gte: today, lt: tomorrow }, status: 'SCHEDULED' } }),

      db.leave.count({ where: { status: { in: ['PENDING_HEAD', 'PENDING_HR'] } } }),

      db.employee.count({
        where: {
          isActive: true,
          licenseExpiryDate: { gte: today, lte: thirtyDaysFromNow },
        },
      }),

      // ── Today's scheduled shifts (the real "Current Shift Roster" data) ──
      db.shift.findMany({
        where: { date: { gte: today, lt: tomorrow }, status: 'SCHEDULED' },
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
        where: { date: { gte: today, lt: tomorrow } },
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
        where: { status: { in: ['PENDING_HEAD', 'PENDING_HR'] } },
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
        where: {
          isActive: true,
          licenseExpiryDate: { gte: today, lte: thirtyDaysFromNow },
        },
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
      return {
        id:        s.id,
        date:      s.date,
        shiftType: s.type,                   // RosterRow reads `shiftType`
        status:    att?.status || 'SCHEDULED',
        checkIn:   att?.checkIn  || null,
        checkOut:  att?.checkOut || null,
        employee:  s.employee,
      };
    });
    // Walk-ins / attendance without a scheduled shift still belong on the table
    for (const a of todayAttendance) {
      if (a.employeeId && seenEmployees.has(a.employeeId)) continue;
      roster.push({
        id:        a.id,
        date:      a.date,
        shiftType: a.shiftType,
        status:    a.status,
        checkIn:   a.checkIn,
        checkOut:  a.checkOut,
        employee:  a.employee,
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
