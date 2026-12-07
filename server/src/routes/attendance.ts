import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requirePermissionOrAdmin, isDeptHead, isStrictAdmin } from '../middleware/rbac.js';
import {
  calculateAttendance,
  resolveCombinedAttendanceStatus,
  graceThresholdMinutes,
  GRACE_PERIOD_MINUTES,
  resolveTemplateWindow,
  baghdadWallMinutes,
  baghdadDayStart,
  baghdadDateKey,
  addBaghdadDays,
  rosterDayFilter,
  isBaghdadFriday,
  isOffShiftType,
  attendanceRulesFromSetting,
  computeDeductibleBreakMinutes,
} from '../businessLogic.js';
import { distanceMetres } from '../lib/haversine.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';
import { serverNow, stripClientTimestamps, resolvePunchTime } from '../lib/serverClock.js';
import {
  getEmployeeShiftSchedule,
  getShiftCutoffTime,
  autoCloseAttendanceRecord,
  closeIfOverdue,
  AUTO_CHECKOUT_SCHEDULE_NOTE,
  DEFAULT_GRACE_PERIOD_HOURS,
} from '../services/attendanceAutomation.js';

const router = Router();

type ShiftTemplateRow = { name: string; startTime: string; endTime: string };

async function resolveShiftWindow(employeeId: string, day: Date): Promise<{
  assignedShift: { type: string } | null;
  template: ShiftTemplateRow | null;
  /** The roster assigns a rest day (OFF, or a template whose start equals its end). */
  restDayRoster: boolean;
  /**
   * No working window could be read for this day: no roster row at all, a row
   * pointing at a template that no longer exists, or unreadable times. There is
   * no schedule to be late against, so the day cannot be scored for lateness.
   */
  unscheduled: boolean;
  /** The rostered start/end, in minutes past local midnight. Null when unscheduled or a rest day. */
  startMins: number | null;
  endMins: number | null;
  graceMinutes: number;
  weekendOverride: boolean;
  excludeFridays: boolean;
  allowedBreakMinutes: number;
  deductExcessBreakOnly: boolean;
}> {
  await ensureAttendanceSettingColumns();
  // Match the Baghdad calendar day, not a single Date instant. The Shifts page
  // used to persist local midnight (`YYYY-MM-DDT00:00+03:00` → 21:00 UTC the
  // previous day); an equality check against `baghdadDayStart` then missed the
  // working template and the punch fell through to overtime.
  const assignedShift = await prisma.shift.findFirst({
    where: { employeeId, date: rosterDayFilter(day) },
  });
  const template = assignedShift
    ? await prisma.shiftTemplate.findFirst({ where: { name: assignedShift.type } })
    : null;

  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { departmentId: true },
  });
  let setting = null;
  if (employee?.departmentId) {
    setting = await prisma.attendanceSetting.findUnique({
      where: { departmentId: employee.departmentId },
    });
  }
  const rules = attendanceRulesFromSetting(setting);

  const resolution = resolveTemplateWindow(template, assignedShift?.type);
  const weekendOverride = rules.fridayRestDayExclusion
    && isBaghdadFriday(day)
    && !!assignedShift
    && !isOffShiftType(assignedShift.type);

  return {
    assignedShift,
    template: template as ShiftTemplateRow | null,
    restDayRoster: resolution.kind === 'rest',
    unscheduled: resolution.kind === 'none',
    startMins: resolution.kind === 'window' ? resolution.startMins : null,
    endMins: resolution.kind === 'window' ? resolution.endMins : null,
    graceMinutes: rules.graceMinutes,
    weekendOverride,
    excludeFridays: rules.fridayRestDayExclusion,
    allowedBreakMinutes: rules.allowedBreakMinutes,
    deductExcessBreakOnly: rules.deductExcessBreakOnly,
  };
}

/** Paid time on a rest day: everything between the punches, minus breaks. */
function overtimeHours(checkIn: Date, checkOut: Date, breakMinutes: number): number {
  const rawHours = (checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60);
  const worked = Math.min(Math.max(0, rawHours - breakMinutes / 60), 24);
  return parseFloat(worked.toFixed(2));
}

function attendanceShiftType(templateName?: string | null, requested?: string): 'DAY' | 'NIGHT' {
  const name = (templateName || requested || 'DAY').toUpperCase();
  return name.includes('NIGHT') ? 'NIGHT' : 'DAY';
}

const DEFAULT_AUTOMATION_SETTINGS = {
  autoCheckOut: true,
  autoCheckOutHours: 1,
  overtimeRules: true,
  overtimeThresholdHours: 8,
  lateGracePeriod: GRACE_PERIOD_MINUTES,
  lateNotifications: true,
  lateAlertMinutes: 30,
  enableMissedPunchAlert: false,
  hrAbsenceAlerts: true,
  absentAlertDays: 3,
  biometricSync: true,
  lateDeductionsEnabled: true,
  earlyLeavePenaltiesEnabled: true,
  fridayRestDayExclusion: true,
  allowedBreakMinutes: 0,
  deductExcessBreakOnly: false,
};

function parseBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 1 || value === '1') return true;
  if (value === 'false' || value === 0 || value === '0') return false;
  return fallback;
}

function parseIntClamped(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(String(value), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function toAutomationPayload(data: any) {
  return {
    autoCheckOut: parseBool(data.autoCheckOut, true),
    autoCheckOutHours: parseIntClamped(data.autoCheckOutHours, 1, 1, 24),
    overtimeRules: parseBool(data.overtimeRules, true),
    overtimeThresholdHours: parseIntClamped(data.overtimeThresholdHours, 8, 1, 24),
    lateGracePeriod: parseIntClamped(data.lateGracePeriod, GRACE_PERIOD_MINUTES, 0, 180),
    lateNotifications: parseBool(data.lateNotifications, true),
    lateAlertMinutes: parseIntClamped(data.lateAlertMinutes, 30, 1, 480),
    enableMissedPunchAlert: parseBool(data.enableMissedPunchAlert, false),
    hrAbsenceAlerts: parseBool(data.hrAbsenceAlerts, true),
    absentAlertDays: parseIntClamped(data.absentAlertDays, 3, 1, 31),
    biometricSync: parseBool(data.biometricSync, true),
    lateDeductionsEnabled: parseBool(data.lateDeductionsEnabled, true),
    earlyLeavePenaltiesEnabled: parseBool(data.earlyLeavePenaltiesEnabled, true),
    fridayRestDayExclusion: parseBool(data.fridayRestDayExclusion, true),
    allowedBreakMinutes: parseIntClamped(data.allowedBreakMinutes, 0, 0, 240),
    deductExcessBreakOnly: parseBool(data.deductExcessBreakOnly, false),
  };
}

// ── GET/PUT AUTOMATION SETTINGS ────────────────────────────────────────────────
router.get('/automation-settings', requirePermissionOrAdmin(['page:attendance-automation', 'page:attendance']), async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const departmentId = req.query.departmentId as string;
    if (!departmentId) return res.status(400).json({ error: 'Department ID is required' });

    const settings = await prisma.attendanceSetting.findUnique({
      where: { departmentId }
    });

    return res.json(settings ? { ...DEFAULT_AUTOMATION_SETTINGS, ...settings } : { ...DEFAULT_AUTOMATION_SETTINGS, departmentId });
  } catch (error) {
    console.error('Error fetching automation settings:', error);
    res.status(500).json({ error: 'Failed to fetch automation settings' });
  }
});

router.put('/automation-settings', requirePermissionOrAdmin(['page:attendance-automation', 'page:attendance']), async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const data = req.body;
    let departmentId = data.departmentId as string | undefined;
    if (!departmentId) return res.status(400).json({ error: 'Department ID is required' });

    if (isDeptHead(req)) {
      departmentId = req.user.departmentId;
      if (!departmentId) return res.status(403).json({ error: 'Department head has no department assigned' });
    }

    const updateData = toAutomationPayload(data);
    const applyToAll = parseBool(data.applyToAll, false) && !isDeptHead(req);

    if (applyToAll) {
      const departments = await prisma.department.findMany({ select: { id: true } });
      const saved = await prisma.$transaction(
        departments.map((dept) =>
          prisma.attendanceSetting.upsert({
            where: { departmentId: dept.id },
            update: updateData,
            create: { departmentId: dept.id, ...updateData },
          })
        )
      );
      const current = saved.find(s => s.departmentId === departmentId) || saved[0];
      return res.json({ ...current, appliedToAll: true, count: saved.length });
    }

    const settings = await prisma.attendanceSetting.upsert({
      where: { departmentId },
      update: updateData,
      create: { departmentId, ...updateData },
    });

    res.json(settings);
  } catch (error) {
    console.error('Error saving automation settings:', error);
    res.status(500).json({ error: 'Failed to save automation settings' });
  }
});

// ── ACTIVE SESSION ────────────────────────────────────────────────────────────
// GET /api/attendance/active-session?employeeId=
// Lightweight endpoint: returns the single open record for today (checkIn set,
// checkOut null) or { record: null } when the employee is not clocked in.
// Used by the frontend on mount to restore button state without fetching the
// full paginated attendance list.
router.get('/active-session', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const { employeeId } = req.query as Record<string, string>;
    if (!employeeId) return res.status(400).json({ error: 'employeeId is required' });

    // IDOR guard — non-admins may only query their own active session.
    const isAdmin     = req.user.isTenantAdmin || req.user.isPlatformAdmin;
    const isHrManager = (req.user.roleName || '').toUpperCase() === 'HR_MANAGER';
    if (!isAdmin && !isHrManager && employeeId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you may only view your own active session' });
    }

    // Query the user's currently active/open attendance record, regardless of date
    const record = await prisma.attendance.findFirst({
      where: {
        employeeId,
        checkIn:  { not: null },
        checkOut: null,
      },
      orderBy: { checkIn: 'desc' },
      select: {
        id:           true,
        employeeId:   true,
        date:         true,
        checkIn:      true,
        checkOut:     true,
        status:       true,
        shiftType:    true,
        breakMinutes: true,
        notes:        true,
        employee: {
          select: { departmentId: true },
        },
        breaks: {
          select: { id: true, startTime: true, endTime: true },
        },
      },
    });

    if (!record || !record.checkIn) {
      return res.json({ record: null });
    }

    const result = await closeIfOverdue(record, serverNow());
    if (result.closed) {
      // Overdue shift from yesterday/past: auto-close immediately and return { record: null }
      return res.json({ record: null });
    }

    return res.json({ record });
  } catch (error) {
    console.error('GET /attendance/active-session error:', error);
    res.status(500).json({ error: 'Failed to fetch active session' });
  }
});

// ── GET ALL ───────────────────────────────────────────────────────────────────
// GET /api/attendance[?employeeId=&date=&startDate=&endDate=&status=&department=&offlineOnly=&limit=&offset=]
router.get('/', requirePermissionOrAdmin('view:attendance'), async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const { employeeId, date, startDate, endDate, status, department, offlineOnly } = req.query as Record<string, string>;

    // Validate date range parameters before passing them to Prisma
    if (date && isNaN(Date.parse(date))) {
      return res.status(400).json({ error: 'Invalid date parameter' });
    }
    if (startDate && isNaN(Date.parse(startDate))) {
      return res.status(400).json({ error: 'Invalid startDate parameter' });
    }
    if (endDate && isNaN(Date.parse(endDate))) {
      return res.status(400).json({ error: 'Invalid endDate parameter' });
    }

    // Pagination
    const limit  = req.query.limit  ? Math.min(parseInt(req.query.limit  as string, 10), 500) : 100;
    const offset = req.query.offset ? Math.max(parseInt(req.query.offset as string, 10), 0)   : 0;

    const where: any = {};
    if (employeeId) where.employeeId = employeeId;

    const upperStatus = status ? status.toUpperCase() : null;
    if (upperStatus && upperStatus !== 'ALL') {
      if (upperStatus === 'ON_LEAVE') {
        // 'ON_LEAVE' is not an AttendanceStatus Prisma enum. Real attendance rows never have 'ON_LEAVE',
        // so query with an impossible condition so Prisma safely returns 0 rows without failing.
        where.id = '__no_db_attendance_has_on_leave__';
      } else if (upperStatus === 'PRESENT') {
        // 'PRESENT' is a virtual aggregate matching every physical clock-in status (isPresentStatus).
        // Do NOT pass 'PRESENT' directly to Prisma since it is not an AttendanceStatus enum value.
        where.status = {
          in: ['EARLY', 'ON_TIME', 'LATE', 'EARLY_LEAVE', 'LATE_AND_EARLY_LEAVE', 'COMPLETED', 'OVERTIME'],
        };
      } else {
        where.status = upperStatus;
      }
    }

    const isOffline = parseBool(offlineOnly, false);
    if (isOffline) where.isOfflineRecord = true;

    // Filter by department via employee relation
    let deptFilter: string | undefined = undefined;
    if (isDeptHead(req)) {
      deptFilter = req.user.departmentId;
      where.employee = { departmentId: deptFilter };
    } else if (department) {
      deptFilter = department;
      where.employee = { departmentId: deptFilter };
    }

    // Resolve date bounds
    let targetDays: Date[] = [];
    if (date) {
      const dayStart = baghdadDayStart(new Date(date));
      const dayEnd = addBaghdadDays(dayStart, 1);
      where.date = { gte: dayStart, lt: dayEnd };
      targetDays = [dayStart];
    } else if (startDate || endDate) {
      const sDay = startDate ? baghdadDayStart(new Date(startDate)) : null;
      const eDay = endDate ? baghdadDayStart(new Date(endDate)) : null;

      if (sDay && eDay) {
        const [startDay, endDay] = sDay <= eDay ? [sDay, eDay] : [eDay, sDay];
        where.date = { gte: startDay, lt: addBaghdadDays(endDay, 1) };
        const diffDays = Math.round((endDay.getTime() - startDay.getTime()) / (24 * 60 * 60 * 1000)) + 1;
        if (diffDays <= 31) {
          for (let d = new Date(startDay); d <= endDay; d = addBaghdadDays(d, 1)) {
            targetDays.push(new Date(d));
          }
        }
      } else if (sDay) {
        where.date = { gte: sDay };
        targetDays = [sDay];
      } else if (eDay) {
        where.date = { lt: addBaghdadDays(eDay, 1) };
        targetDays = [eDay];
      }
    }

    // If targetDays is empty (e.g. unbounded date query across all history), offlineOnly is true,
    // or filtering for PRESENT (which excludes virtual ABSENT/ON_LEAVE rows):
    // Return DB records directly with standard DB pagination.
    if (targetDays.length === 0 || isOffline || upperStatus === 'PRESENT') {
      const [records, total] = await Promise.all([
        prisma.attendance.findMany({
          where,
          include: {
            employee: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                employeeId: true,
                jobTitle: true,
                avatar: true,
                department: { select: { id: true, name: true } },
              },
            },
            breaks: true,
            projectSite: { select: { id: true, name: true } },
          },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          take: limit,
          skip: offset,
        }),
        prisma.attendance.count({ where }),
      ]);

      res.setHeader('X-Total-Count', String(total));
      res.setHeader('X-Limit',       String(limit));
      res.setHeader('X-Offset',      String(offset));
      return res.json(records);
    }

    // ── Generate Virtual Rows for Unclocked Active Employees ───────────────
    const [realRecords, activeEmployees, existingAttendances, rangeShifts, rangeLeaves] = await Promise.all([
      prisma.attendance.findMany({
        where,
        include: {
          employee: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              employeeId: true,
              jobTitle: true,
              avatar: true,
              department: { select: { id: true, name: true } },
            },
          },
          breaks: true,
          projectSite: { select: { id: true, name: true } },
        },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      }),
      prisma.employee.findMany({
        where: {
          isActive: true,
          status: { not: 'SUSPENDED' },
          ...(employeeId ? { id: employeeId } : {}),
          ...(deptFilter ? { departmentId: deptFilter } : {}),
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          employeeId: true,
          jobTitle: true,
          avatar: true,
          departmentId: true,
          department: { select: { id: true, name: true } },
        },
      }),
      // Find all employees who have an attendance record on any day in targetDays
      // (regardless of status filter, so we know they were present / clocked in)
      prisma.attendance.findMany({
        where: {
          date: { gte: targetDays[0], lt: addBaghdadDays(targetDays[targetDays.length - 1], 1) },
          ...(employeeId ? { employeeId } : {}),
          ...(deptFilter ? { employee: { departmentId: deptFilter } } : {}),
        },
        select: { employeeId: true, date: true },
      }),
      prisma.shift.findMany({
        where: {
          date: { gte: targetDays[0], lt: addBaghdadDays(targetDays[targetDays.length - 1], 1) },
          approvalStatus: 'APPROVED',
          ...(employeeId ? { employeeId } : {}),
          ...(deptFilter ? { employee: { departmentId: deptFilter } } : {}),
        },
        select: { employeeId: true, date: true, type: true },
      }),
      prisma.leave.findMany({
        where: {
          status: 'APPROVED',
          startDate: { lte: targetDays[targetDays.length - 1] },
          endDate: { gte: targetDays[0] },
          ...(employeeId ? { employeeId } : {}),
          ...(deptFilter ? { employee: { departmentId: deptFilter } } : {}),
        },
        select: { id: true, employeeId: true, startDate: true, endDate: true, type: true, reason: true },
      }),
    ]);

    const existingKeySet = new Set(
      existingAttendances.map(a => `${a.employeeId}_${baghdadDateKey(a.date)}`)
    );

    const shiftMap = new Map<string, string>();
    for (const s of rangeShifts) {
      shiftMap.set(`${s.employeeId}_${baghdadDateKey(s.date)}`, s.type);
    }

    const virtualRows: any[] = [];

    for (const day of targetDays) {
      const dayKey = baghdadDateKey(day);
      const isFriday = isBaghdadFriday(day);

      for (const emp of activeEmployees) {
        // Skip if employee already clocked in / has attendance on this day
        if (existingKeySet.has(`${emp.id}_${dayKey}`)) {
          continue;
        }

        const rosterShiftType = shiftMap.get(`${emp.id}_${dayKey}`);
        const hasRosterShift = rosterShiftType !== undefined;

        // If explicitly rostered OFF, this is their scheduled rest day, not absent
        if (hasRosterShift && isOffShiftType(rosterShiftType)) {
          continue;
        }

        // If no shift in roster and it's Friday, Friday is rest day by default
        if (!hasRosterShift && isFriday) {
          continue;
        }

        // Check if employee has an approved leave for this date
        const hasApprovedLeave = rangeLeaves.some(l => {
          if (l.employeeId !== emp.id) return false;
          const startKey = baghdadDateKey(l.startDate);
          const endKey = baghdadDateKey(l.endDate);
          return startKey <= dayKey && endKey >= dayKey;
        });

        const virtualStatus = hasApprovedLeave ? 'ON_LEAVE' : 'ABSENT';

        // Filter by status if specified in query
        if (upperStatus && upperStatus !== 'ALL' && upperStatus !== virtualStatus) {
          continue;
        }

        virtualRows.push({
          id: `virtual-${virtualStatus.toLowerCase()}-${emp.id}-${dayKey}`,
          employeeId: emp.id,
          date: day,
          checkIn: null,
          checkOut: null,
          shiftType: rosterShiftType || 'DAY',
          status: virtualStatus,
          hoursWorked: null,
          breakMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          notes: virtualStatus === 'ON_LEAVE' ? 'مۆڵەتی پەسەندکراو' : null,
          isOfflineRecord: false,
          createdAt: day,
          updatedAt: day,
          employee: {
            id: emp.id,
            firstName: emp.firstName,
            lastName: emp.lastName,
            employeeId: emp.employeeId,
            jobTitle: emp.jobTitle,
            avatar: emp.avatar,
            department: emp.department ? { id: emp.department.id, name: emp.department.name } : null,
          },
          breaks: [],
          projectSite: null,
        });
      }
    }

    // Combine real and virtual records
    const combined = [...realRecords, ...virtualRows];

    // Sort by date descending, then employee name
    combined.sort((a, b) => {
      const dateDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
      if (dateDiff !== 0) return dateDiff;
      const nameA = a.employee?.firstName || '';
      const nameB = b.employee?.firstName || '';
      return nameA.localeCompare(nameB);
    });

    const total = combined.length;
    const pagedRecords = combined.slice(offset, offset + limit);

    res.setHeader('X-Total-Count', String(total));
    res.setHeader('X-Limit',       String(limit));
    res.setHeader('X-Offset',      String(offset));
    return res.json(pagedRecords);
  } catch (error) {
    console.error('GET /attendance error:', error);
    res.status(500).json({ error: 'Failed to fetch attendance records' });
  }
});

// ── HISTORY ───────────────────────────────────────────────────────────────────
// GET /api/attendance/history?employeeId=
router.get('/history', async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.query as Record<string, string>;
    if (!employeeId) return res.status(400).json({ error: 'employeeId is required' });

    // IDOR guard: non-admins and non-HR-managers may only view their own history
    const isAdmin     = req.user.isTenantAdmin || req.user.isPlatformAdmin;
    const isHrManager = (req.user.roleName || '').toUpperCase() === 'HR_MANAGER';
    if (!isAdmin && !isHrManager) {
      if (isDeptHead(req)) {
        const targetEmp = await prisma.employee.findUnique({
          where: { id: employeeId },
          select: { departmentId: true }
        });
        if (!targetEmp || targetEmp.departmentId !== req.user.departmentId) {
          return res.status(403).json({ error: 'Forbidden: you may only view attendance history for your department' });
        }
      } else if (employeeId !== req.user.id) {
        return res.status(403).json({ error: 'Forbidden: you may only view your own attendance history' });
      }
    }

    const records = await prisma.attendance.findMany({
      where: { employeeId },
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeId: true,
            jobTitle: true,
            avatar: true,
            department: { select: { id: true, name: true } } } },
        breaks: true,
        projectSite: { select: { id: true, name: true } } },
      orderBy: { date: 'desc' },
      take: 90, // last 90 days of history
    });

    res.json(records);
  } catch (error) {
    console.error('GET /attendance/history error:', error);
    res.status(500).json({ error: 'Failed to fetch attendance history' });
  }
});

// ── TODAY STATS ───────────────────────────────────────────────────────────────
// GET /api/attendance/stats/today
router.get('/stats/today', async (req: Request, res: Response) => {
  try {
    const today = baghdadDayStart(serverNow());
    const isFriday = isBaghdadFriday(today);

    const [records, onLeaveCount, activeEmployees, todayShifts] = await Promise.all([
      prisma.attendance.findMany({
        where: { date: today },
        select: { status: true, employeeId: true } }),
      prisma.leave.count({
        where: { status: 'APPROVED',
          startDate: { lte: today },
          endDate:   { gte: today } } }),
      prisma.employee.findMany({
        where: { isActive: true, status: { not: 'SUSPENDED' } },
        select: { id: true } }),
      prisma.shift.findMany({
        where: { date: today, approvalStatus: 'APPROVED' },
        select: { employeeId: true, type: true } }),
    ]);

    const shiftMap = new Map(todayShifts.map(s => [s.employeeId, s.type]));
    let scheduledToWorkCount = 0;
    for (const emp of activeEmployees) {
      const shiftType = shiftMap.get(emp.id);
      if (shiftType !== undefined) {
        if (!isOffShiftType(shiftType)) scheduledToWorkCount++;
      } else if (!isFriday) {
        scheduledToWorkCount++;
      }
    }

    const stats = { present: 0, late: 0, absent: 0, onLeave: onLeaveCount };
    for (const r of records) {
      if (r.status === 'ABSENT')    { stats.absent++;  continue; }
      if (r.status === 'DAY_OFF')   continue;
      if (r.status === 'LATE' || r.status === 'LATE_AND_EARLY_LEAVE') { stats.late++; stats.present++; }
      else                          { stats.present++; }
    }

    // Unclocked employees who are scheduled to work and not on approved leave count as absent
    const unclockedAbsent = Math.max(0, scheduledToWorkCount - stats.present - onLeaveCount);
    stats.absent += unclockedAbsent;

    res.json(stats);
  } catch (error) {
    console.error('GET /attendance/stats/today error:', error);
    res.status(500).json({ error: 'Failed to fetch today stats' });
  }
});

// ── GEOFENCE ─────────────────────────────────────────────────────────────────
// GET /api/attendance/geofence
router.get('/geofence', async (req: Request, res: Response) => {
  try {
    const tenant: any = null;
    res.json({
      latitude:         tenant?.latitude         ?? null,
      longitude:        tenant?.longitude        ?? null,
      attendanceRadius: tenant?.attendanceRadius ?? null });
  } catch (error) {
    console.error('GET /attendance/geofence error:', error);
    res.status(500).json({ error: 'Failed to fetch geofence settings' });
  }
});

// ── GEOFENCE HELPERS ──────────────────────────────────────────────────────────
//
// enforceGeofence       – used for CLOCK-IN (and pause/resume).
//   • Requires valid GPS coords from every user.
//   • The ONLY bypass is isAttendanceExempt === true on the employee record.
//     HR Managers / Dept Heads / even Admins punching their OWN attendance must
//     be inside the geofence unless that flag is explicitly set on their profile.
//   • Offline-sync flushes still bypass radius (punch was already timestamped).
//
// enforceGeofenceCheckOut – used for CLOCK-OUT only.
//   • If GPS coords are missing or clearly unavailable (null / 0,0 sentinel),
//     clock-out is allowed without a geofence check so nobody gets stuck.
//   • If valid coords ARE provided, the same site-radius check applies.

async function isEmployeeAttendanceExempt(employeeId: string): Promise<boolean> {
  try {
    const emp = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: { isAttendanceExempt: true },
    });
    return emp?.isAttendanceExempt === true;
  } catch {
    return false;
  }
}

/** Shared site-radius check. Returns matched site id, empty string (no sites),
 *  or null when the response has already been sent (rejected). */
async function checkSiteRadius(
  lat: number,
  lon: number,
  res: Response,
  isOfflineSync: boolean,
): Promise<{ projectSiteId: string; offlineBypass?: boolean } | null> {
  const sites = await prisma.projectSite.findMany({
    where: { isActive: true },
    select: { id: true, name: true, latitude: true, longitude: true, radius: true },
  });

  if (sites.length === 0) return { projectSiteId: '' };

  let matchedSite: typeof sites[0] | null = null;
  let matchedDist = Infinity;
  let nearestSite = sites[0];
  let nearestDist = distanceMetres(lat, lon, sites[0].latitude, sites[0].longitude);

  for (const site of sites) {
    const d = distanceMetres(lat, lon, site.latitude, site.longitude);
    if (d < nearestDist) { nearestSite = site; nearestDist = d; }
    if (d <= site.radius && d < matchedDist) { matchedSite = site; matchedDist = d; }
  }

  if (matchedSite) return { projectSiteId: matchedSite.id };

  // Offline flush: keep the punch even if the worker has since left the geofence.
  if (isOfflineSync) return { projectSiteId: '', offlineBypass: true };

  res.status(400).json({
    error: 'تۆ لە دەرەوەی بازنەی کارکردنیت، ناتوانیت ئامادەبوون تۆمار بکەیت',
    nearest: { name: nearestSite.name, distance: Math.round(nearestDist) },
  });
  return null;
}

/**
 * Clock-IN geofence enforcement.
 * Every user — including HR_MANAGER, DEPT_HEAD, and even isTenantAdmin — must
 * be inside an active project-site radius, UNLESS their own employee record has
 * isAttendanceExempt === true (the "Attendance Exempt / لێخۆشبوون لە پەنجەمۆر" toggle).
 */
async function enforceGeofence(
  req: Request,
  res: Response,
): Promise<{ projectSiteId: string; offlineBypass?: boolean } | null> {
  const { latitude, longitude, offlineSync } = req.body as {
    latitude?: number;
    longitude?: number;
    offlineSync?: boolean;
  };

  const isOfflineSync = offlineSync === true;

  // Check the employee's own attendanceExempt flag — this is the ONLY way to
  // bypass the geofence for a self-punch, regardless of role.
  const exempt = await isEmployeeAttendanceExempt(req.user.id);
  if (exempt) {
    return { projectSiteId: '', offlineBypass: true };
  }

  if (latitude == null || longitude == null) {
    if (isOfflineSync) return { projectSiteId: '', offlineBypass: true };
    res.status(400).json({ error: 'پێویستە شوێنی جوگرافی (GPS) دیاری بکرێت' });
    return null;
  }

  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!isFinite(lat) || !isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    if (isOfflineSync) return { projectSiteId: '', offlineBypass: true };
    res.status(400).json({ error: 'Invalid GPS coordinates' });
    return null;
  }

  return checkSiteRadius(lat, lon, res, isOfflineSync);
}

/**
 * Clock-OUT geofence enforcement — intentionally lenient.
 * Clock-out is an exit action; an employee who already clocked in must never be trapped
 * unable to clock out due to missing coords, desktop lack of GPS, or having stepped outside.
 * Rules:
 *  - Missing coords (null / undefined) → bypass.
 *  - Sentinel 0,0 coords (desktop fallback) → bypass.
 *  - attendanceExempt === true → bypass.
 *  - Offline sync → always bypass.
 *  - Valid coordinates provided → attribute to project site if within radius,
 *    and allow checkout without site attribution if outside (never block).
 */
async function enforceGeofenceCheckOut(
  req: Request,
  res: Response,
): Promise<{ projectSiteId: string; offlineBypass?: boolean } | null> {
  const { latitude, longitude, offlineSync } = req.body as {
    latitude?: number;
    longitude?: number;
    offlineSync?: boolean;
  };

  const isOfflineSync = offlineSync === true;
  if (isOfflineSync) return { projectSiteId: '', offlineBypass: true };

  // attendanceExempt → bypass.
  const exempt = await isEmployeeAttendanceExempt(req.user.id);
  if (exempt) return { projectSiteId: '', offlineBypass: true };

  // Missing coords or 0,0 sentinel → desktop / GPS unavailable → allow clock-out without blocking!
  if (latitude == null || longitude == null) {
    return { projectSiteId: '', offlineBypass: true };
  }
  const lat = Number(latitude);
  const lon = Number(longitude);
  // 0,0 is the sentinel sent when GPS hardware is absent.
  if (!isFinite(lat) || !isFinite(lon) || (lat === 0 && lon === 0)) {
    return { projectSiteId: '', offlineBypass: true };
  }
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return { projectSiteId: '', offlineBypass: true }; // bad coords — allow, don't block
  }

  const sites = await prisma.projectSite.findMany({
    where: { isActive: true },
    select: { id: true, name: true, latitude: true, longitude: true, radius: true },
  });

  if (sites.length === 0) return { projectSiteId: '' };

  let matchedSite: typeof sites[0] | null = null;
  let matchedDist = Infinity;

  for (const site of sites) {
    const d = distanceMetres(lat, lon, site.latitude, site.longitude);
    if (d <= site.radius && d < matchedDist) {
      matchedSite = site;
      matchedDist = d;
    }
  }

  if (matchedSite) return { projectSiteId: matchedSite.id };

  // If outside site radius on clock-out, allow clock-out without site attribution so user is never trapped.
  return { projectSiteId: '', offlineBypass: true };
}

// ── CLOCK IN ──────────────────────────────────────────────────────────────────
// POST /api/attendance/clock-in
router.post('/clock-in', stripClientTimestamps, async (req: Request, res: Response) => {
  try {
    const { shiftType = 'DAY', notes } = req.body;
    const employeeId = req.user.id;

    const geo = await enforceGeofence(req, res);
    if (geo === null) return;

    const punch = resolvePunchTime(req.body);
    if (punch.kind === 'invalid') return res.status(400).json({ error: punch.error });
    const now = punch.at;

    const today = baghdadDayStart(now);
    const todayEnd = new Date(today.getTime() + 24 * 60 * 60 * 1000);

    const [existing, window] = await Promise.all([
      prisma.attendance.findFirst({
        where: { employeeId, date: { gte: today, lt: todayEnd } } }),
      resolveShiftWindow(employeeId, today),
    ]);

    const friday = isBaghdadFriday(now);
    const treatAsWeekendOt = window.excludeFridays && friday && !window.weekendOverride;
    // Turning up on an assigned day off is voluntary work, never lateness. So is
    // turning up on a day the roster says nothing about — inventing a default
    // start time there would bill the worker for lateness against a shift that
    // was never scheduled.
    const restDay = window.restDayRoster || window.unscheduled || treatAsWeekendOt;

    const resolvedShiftType = attendanceShiftType(window.template?.name, shiftType);

    let status: any = 'ON_TIME';
    let lateMinutes = 0;
    let noteParts = [notes].filter(Boolean) as string[];
    if (punch.isOfflineRecord) noteParts.push('offline-sync');
    if (treatAsWeekendOt) noteParts.push('friday-overtime-override');
    if (window.restDayRoster) noteParts.push('rest-day-overtime');
    if (window.unscheduled) noteParts.push('no-roster-overtime');

    // Lateness is only ever measured against the start time the roster actually
    // carries for today, so editing the shift changes the rule immediately.
    const scheduledStart = restDay ? null : window.startMins;

    if (scheduledStart == null) {
      status = 'OVERTIME';
      lateMinutes = 0;
    } else {
      const diff = baghdadWallMinutes(now) - scheduledStart;
      // Grace is a gate: arrive inside it and lateness is 0; miss it and the
      // billed minutes are the full gap from shift start, not gap − grace.
      lateMinutes = graceThresholdMinutes(diff, window.graceMinutes);
      if (diff < 0) status = 'EARLY';
      else if (lateMinutes > 0) status = 'LATE';
      else status = 'ON_TIME';
    }

    const siteData = geo.projectSiteId ? { projectSiteId: geo.projectSiteId } : {};
    const mergedNotes = noteParts.join('; ') || null;

    // If the employee has an unclosed shift from a previous day, auto-close it before starting a new one
    const openPastShift = await prisma.attendance.findFirst({
      where: {
        employeeId,
        date: { lt: today },
        checkIn: { not: null },
        checkOut: null,
      },
      orderBy: { checkIn: 'desc' },
      include: {
        breaks: true,
        employee: { select: { departmentId: true } },
      },
    });
    if (openPastShift && openPastShift.checkIn) {
      await closeIfOverdue(openPastShift, now);
    }

    // The first punch of the day stands. A later flush cannot rewrite it.
    if (existing?.checkIn) {
      return res.status(409).json({ error: 'Already clocked in today', record: existing });
    }

    let record;
    if (existing) {
      record = await prisma.attendance.update({
        where: { id: existing.id },
        data: {
          checkIn: now,
          status,
          lateMinutes,
          breakMinutes: 0,
          excessBreakMinutes: 0,
          notes: mergedNotes,
          shiftType: resolvedShiftType,
          isOfflineRecord: punch.isOfflineRecord,
          ...siteData } });
    } else {
      try {
        record = await prisma.attendance.create({
          data: {
            employeeId,
            date: today,
            checkIn: now,
            shiftType: resolvedShiftType,
            status,
            lateMinutes,
            breakMinutes: 0,
            excessBreakMinutes: 0,
            notes: mergedNotes,
            isOfflineRecord: punch.isOfflineRecord,
            ...siteData } as any });
      } catch (createErr: any) {
        if (createErr?.code === 'P2002') {
          const dup = await prisma.attendance.findUnique({
            where: { employeeId_date: { employeeId, date: today } },
          });
          return res.status(409).json({ error: 'Already clocked in today', record: dup });
        }
        throw createErr;
      }
    }

    res.status(201).json({ message: 'Clock-in recorded.', record });
  } catch (error) {
    console.error('POST /attendance/clock-in error:', error);
    res.status(500).json({ error: 'Failed to record clock-in' });
  }
});

// ── CLOCK OUT ─────────────────────────────────────────────────────────────────
// POST /api/attendance/clock-out & /api/attendance/check-out
router.post(['/clock-out', '/check-out'], stripClientTimestamps, async (req: Request, res: Response) => {
  if (!req.user?.id) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  // Clock-out uses the lenient geofence helper — never blocks an already-clocked-in user.
  const geo = await enforceGeofenceCheckOut(req, res);
  if (geo === null) return;

  try {
    const employeeId = req.user.id;

    const punch = resolvePunchTime(req.body);
    if (punch.kind === 'invalid') return res.status(400).json({ error: punch.error });
    const now = punch.at;
    const today = baghdadDayStart(now);

    // Query the user's currently active/open attendance record, regardless of creation date
    let existing = null;
    if (req.body?.attendanceId) {
      existing = await prisma.attendance.findFirst({
        where: { id: String(req.body.attendanceId), employeeId },
        include: { breaks: true, employee: { select: { departmentId: true } } }
      });
    }

    if (!existing || existing.checkOut !== null) {
      existing = await prisma.attendance.findFirst({
        where: {
          employeeId,
          checkIn: { not: null },
          checkOut: null,
        },
        orderBy: { checkIn: 'desc' },
        include: { breaks: true, employee: { select: { departmentId: true } } }
      });
    }

    if (!existing) {
      // Check if there is an already closed record for today or recent (repeat flush / duplicate click / auto-closed)
      const recentClosed = req.body?.attendanceId
        ? await prisma.attendance.findFirst({
            where: { id: String(req.body.attendanceId), employeeId, checkOut: { not: null } },
          })
        : await prisma.attendance.findFirst({
            where: { employeeId, checkOut: { not: null } },
            orderBy: { checkIn: 'desc' },
          });

      if (recentClosed?.notes?.includes(AUTO_CHECKOUT_SCHEDULE_NOTE)) {
        return res.status(400).json({
          error: 'Your previous shift was already closed based on schedule. Please clock in for today.',
          autoClosed: true,
          record: recentClosed,
        });
      }

      if (recentClosed && recentClosed.date.getTime() === today.getTime()) {
        return res.json({ message: 'Clock-out already recorded.', record: recentClosed, conflict: 'kept-earlier' });
      }
      return res.status(400).json({ error: 'No active clock-in record found' });
    }

    if (!existing.checkIn) {
      return res.status(400).json({ error: 'No clock-in record' });
    }

    // A repeat flush of an already-closed record must not re-stamp the checkout.
    if (existing.checkOut) {
      return res.json({ message: 'Clock-out already recorded.', record: existing, conflict: 'kept-earlier' });
    }

    // Check if the open record has already expired past its shift schedule cutoff
    const result = await closeIfOverdue(existing, now);
    if (result.closed) {
      // Shift is expired past its scheduled end + grace period. Auto-close it cleanly at scheduledEnd!
      return res.status(400).json({
        error: 'Your previous shift was already closed based on schedule. Please clock in for today.',
        autoClosed: true,
        record: result.record,
      });
    }

    let finalBreakMinutes = existing.breakMinutes;

    const activeBreak = existing.breaks.find(b => b.endTime === null);
    if (activeBreak) {
      const elapsed = Math.floor((now.getTime() - activeBreak.startTime.getTime()) / 60000);
      finalBreakMinutes += Math.max(0, elapsed);
      await prisma.attendanceBreak.update({
        where: { id: activeBreak.id },
        data: { endTime: now }
      });
    }

    // Resolve shift window based on the date the shift actually started (existing.date)
    const shiftDate = existing.date || today;
    const window = await resolveShiftWindow(employeeId, shiftDate);
    const { excessBreakMinutes, deductibleBreakMinutes } = computeDeductibleBreakMinutes(finalBreakMinutes, window);
    const friday = isBaghdadFriday(shiftDate);
    const fridayRestDay = friday && window.excludeFridays && !window.weekendOverride;
    const restDay = window.restDayRoster || window.unscheduled || fridayRestDay;
    const scheduledStart = restDay ? null : window.startMins;

    // With no scheduled window there is nothing to measure against, so hours are
    // simply the time on site and neither lateness nor early leave can apply.
    // Clock-in already scored arrival. Re-using that lateMinutes value is the
    // only way a late punch survives an early clock-out — calculateAttendance
    // used to replace the whole row with EARLY_LEAVE and a fresh late score.
    const preservedLate = existing.lateMinutes ?? 0;

    const closing = scheduledStart == null
      ? {
          hoursWorked: overtimeHours(existing.checkIn, now, deductibleBreakMinutes),
          status: 'OVERTIME' as const,
          lateMinutes: preservedLate,
          earlyLeaveMinutes: 0,
        }
      : (() => {
          const startMins = scheduledStart;
          const endMins = window.endMins;
          const calc = calculateAttendance(
            existing.checkIn,
            now,
            existing.shiftType as 'DAY' | 'NIGHT',
            Math.floor(startMins / 60),
            startMins % 60,
            deductibleBreakMinutes,
            endMins != null ? Math.floor(endMins / 60) : undefined,
            endMins != null ? endMins % 60 : undefined,
            window.graceMinutes,
          );
          const earlyLeaveMinutes = calc.earlyLeaveMinutes;
          return {
            hoursWorked: calc.hoursWorked,
            earlyLeaveMinutes,
            lateMinutes: preservedLate,
            status: resolveCombinedAttendanceStatus(preservedLate, earlyLeaveMinutes, existing.status),
          };
        })();

    const record = await prisma.attendance.update({
      where: { id: existing.id },
      data: {
        checkOut: now,
        ...closing,
        breakMinutes: finalBreakMinutes,
        excessBreakMinutes,
        ...(punch.isOfflineRecord ? { isOfflineRecord: true } : {}),
      } as any
    });

    res.json({ message: 'Clock-out recorded.', record });
  } catch (error) {
    console.error('POST /attendance/clock-out error:', error);
    res.status(500).json({ error: 'Failed to record clock-out' });
  }
});

// ── PAUSE / BREAK ─────────────────────────────────────────────────────────────
// POST /api/attendance/pause
router.post('/pause', stripClientTimestamps, async (req: Request, res: Response) => {
  if (!req.user?.id) return res.status(401).json({ error: 'Authentication required' });

  // Use lenient clock-out helper for pause too (exit action — don't trap the user).
  const geo = await enforceGeofenceCheckOut(req, res);
  if (geo === null) return;

  try {
    const { latitude, longitude } = req.body;
    const employeeId = req.user.id;

    const punch = resolvePunchTime(req.body);
    if (punch.kind === 'invalid') return res.status(400).json({ error: punch.error });
    const now = punch.at;
    const today = baghdadDayStart(now);

    const existing = await prisma.attendance.findFirst({ 
      where: {
        employeeId,
        checkIn: { not: null },
        checkOut: null,
      },
      orderBy: { checkIn: 'desc' },
      include: { breaks: true } 
    });
    
    if (!existing?.checkIn) return res.status(400).json({ error: 'No clock-in record' });
    if (existing.checkOut) return res.status(400).json({ error: 'Already clocked out' });

    // Reject and auto-close if shift grace cutoff has already passed
    const pauseResult = await closeIfOverdue(existing, now);
    if (pauseResult.closed) {
      return res.status(400).json({
        error: 'Your previous shift was already closed based on schedule. Please clock in for today.',
        autoClosed: true,
        record: pauseResult.record,
      });
    }

    const activeBreak = existing.breaks.find(b => b.endTime === null);
    if (activeBreak) return res.status(409).json({ error: 'Already on a break' });

    await prisma.attendanceBreak.create({
      data: {
        attendanceId: existing.id,
        startTime: now,
        latitude: latitude ? parseFloat(latitude) : null,
        longitude: longitude ? parseFloat(longitude) : null }
    });

    // The break bounds the day's paid hours, so a device-timed one is auditable.
    if (punch.isOfflineRecord) {
      await prisma.attendance.update({
        where: { id: existing.id },
        data: { isOfflineRecord: true },
      });
    }

    res.json({ message: 'Break started.' });
  } catch (error) {
    console.error('POST /attendance/pause error:', error);
    res.status(500).json({ error: 'Failed to start break' });
  }
});

// ── RESUME ───────────────────────────────────────────────────────────────────
// POST /api/attendance/resume
router.post('/resume', stripClientTimestamps, async (req: Request, res: Response) => {
  if (!req.user?.id) return res.status(401).json({ error: 'Authentication required' });

  // Use lenient helper for resume too (re-entry action; strict geofence applies at clock-in).
  const geo = await enforceGeofenceCheckOut(req, res);
  if (geo === null) return;

  try {
    const employeeId = req.user.id;

    const punch = resolvePunchTime(req.body);
    if (punch.kind === 'invalid') return res.status(400).json({ error: punch.error });
    const now = punch.at;
    const today = baghdadDayStart(now);

    const existing = await prisma.attendance.findFirst({ 
      where: {
        employeeId,
        checkIn: { not: null },
        checkOut: null,
      },
      orderBy: { checkIn: 'desc' },
      include: { breaks: true } 
    });
    
    if (!existing?.checkIn) return res.status(400).json({ error: 'No clock-in record' });

    // Reject and auto-close if shift grace cutoff has already passed
    const resumeResult = await closeIfOverdue(existing, now);
    if (resumeResult.closed) {
      return res.status(400).json({
        error: 'Your previous shift was already closed based on schedule. Please clock in for today.',
        autoClosed: true,
        record: resumeResult.record,
      });
    }
    
    const activeBreak = existing.breaks.find(b => b.endTime === null);
    if (!activeBreak) return res.status(400).json({ error: 'Not currently on a break' });

    const elapsed = Math.floor((now.getTime() - activeBreak.startTime.getTime()) / 60000);
    const newTotalBreaks = existing.breakMinutes + Math.max(0, elapsed);

    await prisma.$transaction([
      prisma.attendanceBreak.update({
        where: { id: activeBreak.id },
        data: { endTime: now }
      }),
      prisma.attendance.update({
        where: { id: existing.id },
        data: {
          breakMinutes: newTotalBreaks,
          ...(punch.isOfflineRecord ? { isOfflineRecord: true } : {}),
        }
      })
    ]);

    res.json({ message: 'Break ended.' });
  } catch (error) {
    console.error('POST /attendance/resume error:', error);
    res.status(500).json({ error: 'Failed to resume shift' });
  }
});

// ── CREATE (admin manual entry) ───────────────────────────────────────────────
// POST /api/attendance
router.post('/', requirePermissionOrAdmin('action:attendance:edit'), async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const { employeeId, date, checkIn, checkOut, shiftType, status, hoursWorked, lateMinutes, breakMinutes, notes } = req.body;

    if (!employeeId || !date) {
      return res.status(400).json({ error: 'employeeId and date are required' });
    }

    const parsedRaw = new Date(date);
    if (isNaN(parsedRaw.getTime())) {
      return res.status(400).json({ error: 'Invalid date' });
    }
    const parsedDate = baghdadDayStart(parsedRaw);

    const [existing, emp] = await Promise.all([
      prisma.attendance.findFirst({
        where: { employeeId, date: rosterDayFilter(parsedDate) },
      }),
      prisma.employee.findUnique({
        where: { id: employeeId },
        select: { departmentId: true },
      }),
    ]);

    const setting = emp?.departmentId
      ? await prisma.attendanceSetting.findUnique({ where: { departmentId: emp.departmentId } })
      : null;

    const parsedBreakMinutes = breakMinutes !== undefined && breakMinutes !== null
      ? Math.max(0, Math.round(Number(breakMinutes) || 0))
      : undefined;
    const effectiveBreakMinutes = parsedBreakMinutes ?? existing?.breakMinutes ?? 0;
    const { excessBreakMinutes, deductibleBreakMinutes } = computeDeductibleBreakMinutes(
      effectiveBreakMinutes,
      setting,
    );

    // Derive hoursWorked from timestamps when both are present — this is always
    // more accurate than a manually-entered value and prevents data corruption.
    // Fall back to the provided hoursWorked, clamped to a realistic [0, 24] range.
    const ciDate = checkIn  ? new Date(checkIn)  : (existing?.checkIn  ?? null);
    const coDate = checkOut ? new Date(checkOut) : (existing?.checkOut ?? null);
    let resolvedHoursWorked: number | null = null;
    if (ciDate && coDate && coDate > ciDate) {
      const rawHours = (coDate.getTime() - ciDate.getTime()) / (1000 * 60 * 60);
      resolvedHoursWorked = parseFloat(Math.min(Math.max(0, rawHours - deductibleBreakMinutes / 60), 24).toFixed(2));
    } else if (hoursWorked !== undefined && hoursWorked !== null) {
      const parsed = parseFloat(String(hoursWorked));
      resolvedHoursWorked = isFinite(parsed) ? parseFloat(Math.min(Math.max(parsed, 0), 24).toFixed(2)) : null;
    }

    const updatePayload = {
      checkIn:            checkIn  ? new Date(checkIn)  : undefined,
      checkOut:           checkOut ? new Date(checkOut) : undefined,
      shiftType:          shiftType    || undefined,
      status:             status       || undefined,
      hoursWorked:        resolvedHoursWorked ?? undefined,
      lateMinutes:        lateMinutes  ?? undefined,
      breakMinutes:       parsedBreakMinutes,
      excessBreakMinutes,
      notes:              notes        ?? undefined,
    };

    let record;
    if (existing) {
      record = await prisma.attendance.update({
        where: { id: existing.id },
        data: updatePayload,
        include: {
          employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } } } });
    } else {
      try {
        record = await prisma.attendance.create({
          data: {
            employeeId,
            date:               parsedDate,
            checkIn:            ciDate,
            checkOut:           coDate,
            shiftType:          shiftType    || 'DAY',
            status:             status       || 'ON_TIME',
            hoursWorked:        resolvedHoursWorked,
            lateMinutes:        lateMinutes  ?? 0,
            breakMinutes:       effectiveBreakMinutes,
            excessBreakMinutes,
            notes:              notes        ?? null } as any,
          include: {
            employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } } } });
      } catch (createErr: any) {
        if (createErr?.code === 'P2002') {
          const dup = await prisma.attendance.findUnique({
            where: { employeeId_date: { employeeId, date: parsedDate } },
          });
          if (dup) {
            record = await prisma.attendance.update({
              where: { id: dup.id },
              data: updatePayload,
              include: {
                employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } } },
            });
          } else {
            throw createErr;
          }
        } else {
          throw createErr;
        }
      }
    }

    res.status(201).json(record);
  } catch (error) {
    console.error('POST /attendance error:', error);
    res.status(500).json({ error: 'Failed to create attendance record' });
  }
});

// ── UPDATE ────────────────────────────────────────────────────────────────────
// PUT /api/attendance/:id
router.put('/:id', requirePermissionOrAdmin('action:attendance:edit'), async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const { id } = req.params;

    // Ensure the record belongs to this tenant before mutating
    const existing = await prisma.attendance.findFirst({
      where: { id: String(id) },
      include: { employee: { select: { departmentId: true } } },
    });
    if (!existing) return res.status(404).json({ error: 'Attendance record not found' });

    const { checkIn, checkOut, shiftType, status, hoursWorked, lateMinutes, breakMinutes, notes } = req.body;

    const setting = existing.employee?.departmentId
      ? await prisma.attendanceSetting.findUnique({ where: { departmentId: existing.employee.departmentId } })
      : null;

    const parsedBreakMinutes = breakMinutes !== undefined && breakMinutes !== null
      ? Math.max(0, Math.round(Number(breakMinutes) || 0))
      : undefined;
    const effectiveBreakMinutes = parsedBreakMinutes ?? existing.breakMinutes ?? 0;
    const { excessBreakMinutes, deductibleBreakMinutes } = computeDeductibleBreakMinutes(
      effectiveBreakMinutes,
      setting,
    );

    // If both checkIn and checkOut are provided, always recalculate hoursWorked
    // from the actual timestamps so manual edits can't introduce absurd values.
    let resolvedHoursWorked: number | undefined = undefined;
    if (hoursWorked !== undefined && hoursWorked !== null) {
      const parsed = parseFloat(String(hoursWorked));
      // Clamp to a realistic single-day maximum; reject negative / NaN / overflow
      resolvedHoursWorked = isFinite(parsed) ? Math.min(Math.max(parsed, 0), 24) : undefined;
    }

    // If the caller is updating timestamps (or breaks on a completed punch),
    // re-derive hoursWorked from them so the stored value always matches reality.
    const ciDate = checkIn  ? new Date(checkIn)  : (existing.checkIn  ?? undefined);
    const coDate = checkOut ? new Date(checkOut) : (existing.checkOut ?? undefined);
    if (ciDate && coDate && coDate > ciDate) {
      const rawHours = (coDate.getTime() - ciDate.getTime()) / (1000 * 60 * 60);
      resolvedHoursWorked = parseFloat(Math.min(Math.max(0, rawHours - deductibleBreakMinutes / 60), 24).toFixed(2));
    }

    const updated = await prisma.attendance.update({
      where: { id: String(id) },
      data: {
        checkIn:            checkIn  ? new Date(checkIn)  : undefined,
        checkOut:           checkOut ? new Date(checkOut) : undefined,
        shiftType:          shiftType    || undefined,
        status:             status       || undefined,
        hoursWorked:        resolvedHoursWorked ?? undefined,
        lateMinutes:        lateMinutes  ?? undefined,
        breakMinutes:       parsedBreakMinutes,
        excessBreakMinutes,
        notes:              notes        ?? undefined },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } } } });

    res.json(updated);
  } catch (error) {
    console.error('PUT /attendance/:id error:', error);
    res.status(500).json({ error: 'Failed to update attendance record' });
  }
});

// ── DELETE ────────────────────────────────────────────────────────────────────
// DELETE /api/attendance/:id
router.delete('/:id', requirePermissionOrAdmin('action:attendance:edit'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const existing = await prisma.attendance.findFirst({
      where: { id: String(id) } });
    if (!existing) return res.status(404).json({ error: 'Attendance record not found' });

    await prisma.attendance.delete({ where: { id: String(id) } });
    res.json({ message: 'Attendance record deleted' });
  } catch (error) {
    console.error('DELETE /attendance/:id error:', error);
    res.status(500).json({ error: 'Failed to delete attendance record' });
  }
});

// ── APPROVE EARLY LEAVE ───────────────────────────────────────────────────────
// POST /api/attendance/:id/approve-early-leave
router.post('/:id/approve-early-leave', requirePermissionOrAdmin('action:attendance:edit'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    const attendance = await prisma.attendance.findUnique({
      where: { id: String(id) }
    });
    
    if (!attendance) return res.status(404).json({ error: 'Attendance record not found' });
    if (attendance.isEarlyLeaveApproved) return res.status(400).json({ error: 'Early leave already approved' });
    if (!attendance.checkOut) return res.status(400).json({ error: 'No check-out time recorded' });
    
    const missedMinutes = attendance.earlyLeaveMinutes;
    if (missedMinutes <= 0) {
      return res.status(400).json({ error: 'No early leave to approve' });
    }
    
    const durationHours = parseFloat((missedMinutes / 60).toFixed(2));
    
    const updated = await prisma.$transaction(async (tx) => {
       const updatedAtt = await tx.attendance.update({
         where: { id: attendance.id },
         data: { isEarlyLeaveApproved: true }
       });
       
       await tx.leave.create({
         data: {
           employeeId: attendance.employeeId,
           type: 'HOURLY',
           startDate: attendance.date,
           endDate: attendance.date,
           isHourly: true,
           durationHours: durationHours,
           reason: 'Converted from Early Leave (Approved)',
           status: 'APPROVED',
           approvedById: req.user.id
         }
       });
       
       return updatedAtt;
    });
    
    res.json({ message: 'Early leave approved and converted to hourly leave', record: updated });
  } catch (error) {
    console.error('POST /attendance/:id/approve-early-leave error:', error);
    res.status(500).json({ error: 'Failed to approve early leave' });
  }
});

export default router;