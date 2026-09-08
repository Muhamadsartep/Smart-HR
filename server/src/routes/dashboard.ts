import { Prisma } from '@prisma/client';
import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import cache from '../lib/cache.js';
import { isBaghdadFriday } from '../businessLogic.js';

const router = Router();

const DASHBOARD_TTL = 10_000;

// ── Role helpers ─────────────────────────────────────────────────────────────
// Mirrors the same logic used in employees.ts and other routes for consistency.
function resolveAccess(user: Express.Request['user']): {
  isSuperAdmin: boolean;
  isHRManager: boolean;
  isDeptHead: boolean;
  departmentId: string | null;
} {
  const role = (user.role || user.roleName || '').toUpperCase();
  const isSuperAdmin =
    user.isTenantAdmin ||
    user.isPlatformAdmin ||
    role === 'SUPER_ADMIN' ||
    role === 'ADMIN';
  const isHRManager =
    !isSuperAdmin &&
    (role === 'HR_MANAGER' || role === 'HR MANAGER' || role === 'HR');
  const isDeptHead =
    !isSuperAdmin &&
    !isHRManager &&
    (role === 'DEPARTMENT_HEAD' || role === 'DEPT_HEAD');
  return {
    isSuperAdmin,
    isHRManager,
    isDeptHead,
    departmentId: user.departmentId ?? null,
  };
}

router.get('/stats', async (req: Request, res: Response) => {
  try {
    const { isSuperAdmin, isHRManager, isDeptHead, departmentId } = resolveAccess(req.user);

    // ── Security gate: DEPT_HEAD without a departmentId must never see global data ──
    if (isDeptHead && !departmentId) {
      return res.status(403).json({
        error: 'Forbidden: Department head account has no department assigned. Contact your administrator.',
      });
    }

    // ── Per-role cache key prevents cross-role cache poisoning ──────────────────
    // Global admins share one key; dept heads each get their own scoped key.
    const cacheKey = isDeptHead
      ? `dashboard-stats-dept-${departmentId}`
      : 'dashboard-stats-global';

    const cached = cache.get(cacheKey);
    if (cached) return res.json(cached);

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

    // ── Build scoped where-clauses ───────────────────────────────────────────
    // Dept heads see only their department. Super-admins and HR managers see all.
    const deptFilter = isDeptHead ? departmentId : null;

    const empWhere: any = { isActive: true, status: 'ACTIVE' };
    if (deptFilter) empWhere.departmentId = deptFilter;

    const shiftWhere: any = { date: { gte: today, lt: tomorrow }, status: 'SCHEDULED' };
    if (deptFilter) shiftWhere.employee = { departmentId: deptFilter };

    const leaveWhere: any = { status: { in: ['PENDING_HEAD', 'PENDING_HR'] } };
    if (deptFilter) leaveWhere.employee = { departmentId: deptFilter };

    const licenseWhere: any = {
      isActive: true,
      licenseExpiryDate: { gte: today, lte: thirtyDaysFromNow } };
    if (deptFilter) licenseWhere.departmentId = deptFilter;

    const todayShiftsWhere: any = { date: { gte: today, lt: tomorrow }, status: 'SCHEDULED' };
    if (deptFilter) todayShiftsWhere.employee = { departmentId: deptFilter };

    const todayAttendanceWhere: any = { date: { gte: today, lt: tomorrow } };
    if (deptFilter) todayAttendanceWhere.employee = { departmentId: deptFilter };

    const recentLeavesWhere: any = { status: { in: ['PENDING_HEAD', 'PENDING_HR'] } };
    if (deptFilter) recentLeavesWhere.employee = { departmentId: deptFilter };

    const expiringEmployeesWhere: any = {
      isActive: true,
      licenseExpiryDate: { gte: today, lte: thirtyDaysFromNow } };
    if (deptFilter) expiringEmployeesWhere.departmentId = deptFilter;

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
      prisma.employee.count({ where: empWhere }),

      prisma.shift.count({ where: shiftWhere }),

      prisma.leave.count({ where: leaveWhere }),

      prisma.employee.count({ where: licenseWhere }),

      // ── Today's scheduled shifts (the real "Current Shift Roster" data) ──
      prisma.shift.findMany({
        where: todayShiftsWhere,
        select: {
          id: true, date: true, type: true, employeeId: true,
          employee: {
            select: {
              firstName: true, lastName: true, avatar: true, jobTitle: true,
              department: { select: { name: true } } } } },
        orderBy: { date: 'asc' },
        take: 50 }),

      prisma.attendance.findMany({
        where: todayAttendanceWhere,
        select: {
          id: true, date: true, checkIn: true, checkOut: true, status: true, shiftType: true,
          employeeId: true,
          employee: {
            select: {
              firstName: true, lastName: true, avatar: true, jobTitle: true,
              department: { select: { name: true } } } } },
        orderBy: { checkIn: 'desc' },
        take: 50 }),

      prisma.leave.findMany({
        where: recentLeavesWhere,
        select: {
          id: true, type: true, startDate: true, endDate: true, reason: true,
          status: true, createdAt: true,
          employee: {
            select: {
              firstName: true, lastName: true, avatar: true, jobTitle: true,
              department: { select: { name: true } } } } },
        orderBy: { createdAt: 'desc' },
        take: 5 }),

      prisma.employee.findMany({
        where: expiringEmployeesWhere,
        select: {
          firstName: true, lastName: true, avatar: true, jobTitle: true,
          licenseExpiryDate: true,
          department: { select: { name: true } } },
        orderBy: { licenseExpiryDate: 'asc' },
        take: 5 }),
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
        avatar:     e.avatar || '' };
    });

    // Fetch all shift templates for the tenant to resolve startTime/endTime
    const templates = await prisma.shiftTemplate.findMany();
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
        endTime:   tpl?.endTime   || (s.type === 'NIGHT' ? '07:00' : '16:00') };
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
        endTime:   tpl?.endTime   || (a.shiftType === 'NIGHT' ? '07:00' : '16:00') } as any);
    }

    const result = {
      totalActiveEmployees,
      todayShiftsCount,
      pendingLeavesCount,
      expiringLicensesCount,
      roster,
      alerts,
      recentLeaves };

    cache.set(cacheKey, result, DASHBOARD_TTL);
    res.json(result);
  } catch (error) {
    console.error('Dashboard stats error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard stats' });
  }
});

// ── GET /dashboard/trends ─────────────────────────────────────────────────
// Real data for the dashboard charts:
//  - weekly:      last 8 ISO weeks of attendance (present / absent / late)
//  - departments: headcount per department (total, present today, on leave today)
//  - deptRates:   attendance rate per department over the last 30 days
router.get('/trends', async (req: Request, res: Response) => {
  try {
    const { isSuperAdmin, isHRManager, isDeptHead, departmentId } = resolveAccess(req.user);

    // ── Security gate: DEPT_HEAD without a departmentId must never see global data ──
    if (isDeptHead && !departmentId) {
      return res.status(403).json({
        error: 'Forbidden: Department head account has no department assigned. Contact your administrator.',
      });
    }

    // ── Per-role cache key prevents cross-role cache poisoning ──────────────────
    const cacheKey = isDeptHead
      ? `dashboard-trends-dept-${departmentId}`
      : 'dashboard-trends-global';

    const cached = cache.get(cacheKey);
    if (cached) return res.json(cached);

    const now = new Date();
    const today = new Date(Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0
    ));
    const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
    const DAY = 24 * 60 * 60 * 1000;

    // Start of the current ISO week (Monday, UTC midnight)
    const dow = (today.getUTCDay() + 6) % 7; // 0 = Monday
    const thisWeekStart = new Date(today.getTime() - dow * DAY);
    const eightWeeksAgo = new Date(thisWeekStart.getTime() - 7 * 7 * DAY);
    const thirtyDaysAgo = new Date(today.getTime() - 30 * DAY);

    // ── Scoped where-clauses ─────────────────────────────────────────────────
    const deptFilter = isDeptHead ? departmentId : null;

    const attendanceScope: any = {};
    if (deptFilter) attendanceScope.employee = { departmentId: deptFilter };

    const deptWhere: any = {};
    if (deptFilter) deptWhere.id = deptFilter;

    const [weeklyAttendance, periodAttendance, departments, todayAttendance, activeLeaves] =
      await Promise.all([
        prisma.attendance.findMany({
          where: { ...attendanceScope, date: { gte: eightWeeksAgo, lt: tomorrow } },
          select: { date: true, status: true } }),
        prisma.attendance.findMany({
          where: { ...attendanceScope, date: { gte: thirtyDaysAgo, lt: tomorrow } },
          select: { status: true, date: true, employee: { select: { departmentId: true } } } }),
        prisma.department.findMany({
          where: deptWhere,
          select: {
            id: true, name: true,
            employees: {
              where: { isActive: true, status: 'ACTIVE' },
              select: { id: true } } },
          orderBy: { name: 'asc' } }),
        prisma.attendance.findMany({
          where: { ...attendanceScope, date: { gte: today, lt: tomorrow } },
          select: { status: true, employee: { select: { departmentId: true } } } }),
        prisma.leave.findMany({
          where: {
            status: 'APPROVED',
            startDate: { lt: tomorrow },
            endDate: { gte: today },
            ...(deptFilter ? { employee: { departmentId: deptFilter } } : {}) },
          select: { employee: { select: { departmentId: true } } } }),
      ]);

    // Present, excluding LATE — callers below bucket lateness separately.
    // OVERTIME belongs here: a rest-day shift is a person on site, and leaving
    // it out both lost them from the trend and depressed the department rate.
    const PRESENT_STATUSES = new Set(['ON_TIME', 'EARLY', 'COMPLETED', 'EARLY_LEAVE', 'OVERTIME']);

    // ── Weekly trend buckets (8 weeks, oldest first) ─────────────────────
    const weekly = Array.from({ length: 8 }, (_, i) => {
      const start = new Date(eightWeeksAgo.getTime() + i * 7 * DAY);
      return { start, week: `Wk ${i + 1}`, present: 0, absent: 0, late: 0 };
    });
    for (const a of weeklyAttendance) {
      const idx = Math.floor((new Date(a.date).getTime() - eightWeeksAgo.getTime()) / (7 * DAY));
      if (idx < 0 || idx > 7) continue;
      // Jum'a is a rest day: skip unless the worker actually punched (weekend/OT override).
      if (isBaghdadFriday(new Date(a.date)) && (a.status === 'ABSENT' || a.status === 'DAY_OFF')) continue;
      if (a.status === 'LATE' || a.status === 'LATE_AND_EARLY_LEAVE') weekly[idx].late++;
      else if (a.status === 'ABSENT') weekly[idx].absent++;
      else if (PRESENT_STATUSES.has(a.status)) weekly[idx].present++;
    }

    // ── Department headcount (total / present today / on leave today) ────
    const presentTodayByDept = new Map<string, number>();
    for (const a of todayAttendance) {
      if (a.status === 'ABSENT' || a.status === 'DAY_OFF') continue;
      const d = a.employee?.departmentId;
      if (d) presentTodayByDept.set(d, (presentTodayByDept.get(d) || 0) + 1);
    }
    const onLeaveByDept = new Map<string, number>();
    for (const l of activeLeaves) {
      const d = l.employee?.departmentId;
      if (d) onLeaveByDept.set(d, (onLeaveByDept.get(d) || 0) + 1);
    }
    const deptData = departments.map(d => ({
      dept: d.name,
      total: d.employees.length,
      present: presentTodayByDept.get(d.id) || 0,
      leave: onLeaveByDept.get(d.id) || 0 }));

    // ── Department attendance rate over last 30 days ─────────────────────
    const rateAgg = new Map<string, { present: number; total: number }>();
    for (const a of periodAttendance) {
      const d = a.employee?.departmentId;
      if (!d || a.status === 'DAY_OFF') continue;
      if (isBaghdadFriday(new Date(a.date)) && a.status === 'ABSENT') continue;
      const agg = rateAgg.get(d) || { present: 0, total: 0 };
      agg.total++;
      if (PRESENT_STATUSES.has(a.status) || a.status === 'LATE') agg.present++;
      rateAgg.set(d, agg);
    }
    const deptRates = departments.map(d => {
      const agg = rateAgg.get(d.id);
      return {
        name: d.name,
        rate: agg && agg.total > 0 ? Math.round((agg.present / agg.total) * 100) : 0 };
    });

    const result = {
      weekly: weekly.map(({ start, ...rest }) => rest),
      departments: deptData,
      deptRates };
    cache.set(cacheKey, result, DASHBOARD_TTL);
    res.json(result);
  } catch (error) {
    console.error('Dashboard trends error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard trends' });
  }
});

export default router;
