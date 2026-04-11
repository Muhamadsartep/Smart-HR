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
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const thirtyDaysFromNow = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

    const [
      totalActiveEmployees,
      todayShiftsCount,
      pendingLeavesCount,
      expiringLicensesCount,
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

      db.attendance.findMany({
        where: { date: { gte: today, lt: tomorrow } },
        select: {
          id: true, date: true, checkIn: true, checkOut: true, status: true, shiftType: true,
          employee: {
            select: {
              firstName: true, lastName: true, avatar: true, jobTitle: true,
              department: { select: { name: true } },
            },
          },
        },
        orderBy: { checkIn: 'desc' },
        take: 10,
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

    const result = {
      totalActiveEmployees,
      todayShiftsCount,
      pendingLeavesCount,
      expiringLicensesCount,
      roster:      todayAttendance,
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
