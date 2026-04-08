import { Router, Request, Response } from 'express';
import prisma from '../prisma';

const router = Router();

router.get('/stats', async (_req: Request, res: Response) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const [
      totalActiveEmployees,
      todayShiftsCount,
      pendingLeavesCount,
      expiringLicensesCount,
      todayAttendance,
      recentLeaves,
    ] = await Promise.all([
      prisma.employee.count({ where: { isActive: true, status: 'ACTIVE' } }),
      prisma.shift.count({
        where: {
          date: { gte: today, lt: tomorrow },
          status: 'SCHEDULED',
        },
      }),
      prisma.leave.count({
        where: { status: { in: ['PENDING_HEAD', 'PENDING_HR'] } },
      }),
      prisma.employee.count({
        where: {
          isActive: true,
          licenseExpiryDate: {
            gte: today,
            lte: new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000),
          },
        },
      }),
      prisma.attendance.findMany({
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
      prisma.leave.findMany({
        where: { status: { in: ['PENDING_HEAD', 'PENDING_HR'] } },
        include: {
          employee: {
            select: { firstName: true, lastName: true, avatar: true, jobTitle: true, department: { select: { name: true } } },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ]);

    const thirtyDaysFromNow = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
    const expiringEmployees = await prisma.employee.findMany({
      where: {
        isActive: true,
        licenseExpiryDate: { gte: today, lte: thirtyDaysFromNow },
      },
      select: {
        firstName: true,
        lastName: true,
        avatar: true,
        jobTitle: true,
        licenseExpiryDate: true,
        department: { select: { name: true } },
      },
      orderBy: { licenseExpiryDate: 'asc' },
      take: 5,
    });

    const alerts = expiringEmployees.map((e) => {
      const daysLeft = Math.ceil(
        ((e.licenseExpiryDate as Date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
      );
      return {
        name: `${e.firstName} ${e.lastName}`,
        jobTitle: e.jobTitle,
        department: e.department?.name || '',
        type: daysLeft <= 7 ? 'URGENT' : 'WARNING',
        typeCode: daysLeft <= 7 ? 'error' : 'warning',
        message: `مۆڵەت بەسەردەچێت لە ${daysLeft} ڕۆژدا`,
        daysLeft,
        avatar: e.avatar || '',
      };
    });

    res.json({
      totalActiveEmployees,
      todayShiftsCount,
      pendingLeavesCount,
      expiringLicensesCount,
      roster: todayAttendance,
      alerts,
      recentLeaves,
    });
  } catch (error) {
    console.error('Dashboard stats error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard stats' });
  }
});

export default router;
