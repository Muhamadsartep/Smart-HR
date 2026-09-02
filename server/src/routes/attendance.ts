import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requirePermissionOrAdmin, isDeptHead } from '../middleware/rbac.js';
import {
  calculateAttendance,
  GRACE_PERIOD_MINUTES,
  parseTimeToMinutes,
  isBaghdadFriday,
  isOffShiftType,
  attendanceRulesFromSetting,
} from '../businessLogic.js';
import { distanceMetres } from '../lib/haversine.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';

const router = Router();

type ShiftTemplateRow = { name: string; startTime: string; endTime: string };

async function resolveShiftWindow(employeeId: string, day: Date): Promise<{
  assignedShift: { type: string } | null;
  template: ShiftTemplateRow | null;
  startMins: number;
  endMins: number | null;
  graceMinutes: number;
  weekendOverride: boolean;
  excludeFridays: boolean;
}> {
  await ensureAttendanceSettingColumns();
  const assignedShift = await prisma.shift.findFirst({ where: { employeeId, date: day } });
  const template = assignedShift
    ? await prisma.shiftTemplate.findUnique({ where: { name: assignedShift.type } })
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

  const startMins = template?.startTime ? parseTimeToMinutes(template.startTime) : 8 * 60;
  const endMins = template?.endTime ? parseTimeToMinutes(template.endTime) : null;
  const weekendOverride = rules.fridayRestDayExclusion
    && isBaghdadFriday(day)
    && !!assignedShift
    && !isOffShiftType(assignedShift.type);

  return {
    assignedShift,
    template: template as ShiftTemplateRow | null,
    startMins,
    endMins,
    graceMinutes: rules.graceMinutes,
    weekendOverride,
    excludeFridays: rules.fridayRestDayExclusion,
  };
}

function attendanceShiftType(templateName?: string | null, requested?: string): 'DAY' | 'NIGHT' {
  const name = (templateName || requested || 'DAY').toUpperCase();
  return name.includes('NIGHT') ? 'NIGHT' : 'DAY';
}

const DEFAULT_AUTOMATION_SETTINGS = {
  autoCheckOut: true,
  autoCheckOutHours: 12,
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
    autoCheckOutHours: parseIntClamped(data.autoCheckOutHours, 12, 1, 24),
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

// ── GET ALL ───────────────────────────────────────────────────────────────────
// GET /api/attendance[?employeeId=&date=&startDate=&endDate=&status=&department=&limit=&offset=]
router.get('/', requirePermissionOrAdmin('page:attendance'), async (req: Request, res: Response) => {
  try {
    const { employeeId, date, startDate, endDate, status, department } = req.query as Record<string, string>;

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
    if (status)     where.status = status.toUpperCase();

    if (date) {
      where.date = new Date(date);
    } else if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate);
      if (endDate)   where.date.lte = new Date(endDate);
    }

    // Filter by department via the employee relation
    if (department) {
      where.employee = { departmentId: department };
    }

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
              department: { select: { id: true, name: true } } } },
          breaks: true,
          projectSite: { select: { id: true, name: true } } },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: limit,
        skip: offset }),
      prisma.attendance.count({ where }),
    ]);

    res.setHeader('X-Total-Count', String(total));
    res.setHeader('X-Limit',       String(limit));
    res.setHeader('X-Offset',      String(offset));
    res.json(records);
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
    if (!isAdmin && !isHrManager && employeeId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden: you may only view your own attendance history' });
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

    const baghdadDateStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
    const today = new Date(`${baghdadDateStr}T00:00:00.000Z`);

    const [records, onLeaveCount] = await Promise.all([
      prisma.attendance.findMany({
        where: { date: today },
        select: { status: true } }),
      prisma.leave.count({
        where: { status: 'APPROVED',
          startDate: { lte: today },
          endDate:   { gte: today } } }),
    ]);

    const stats = { present: 0, late: 0, absent: 0, onLeave: onLeaveCount };
    for (const r of records) {
      if (r.status === 'ABSENT')    { stats.absent++;  continue; }
      if (r.status === 'DAY_OFF')   continue;
      if (r.status === 'LATE')      { stats.late++;    stats.present++; }
      else                          { stats.present++; }
    }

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

// ── GEOFENCE HELPER ───────────────────────────────────────────────────────────
// Checks worker coords against all active ProjectSites for the tenant.
// Returns the matched site id on success, or throws with a Response already sent.
async function enforceGeofence(
  req: Request,
  res: Response,
): Promise<{ projectSiteId: string; offlineBypass?: boolean } | null> {
  const { latitude, longitude, offlineTimestamp } = req.body as {
    latitude?: number;
    longitude?: number;
    offlineTimestamp?: string;
  };
  const isOfflineSync = Boolean(offlineTimestamp);

  if (latitude == null || longitude == null) {
    // Offline punches must never be dropped for missing GPS at flush time.
    if (isOfflineSync) return { projectSiteId: '', offlineBypass: true };
    res.status(400).json({ error: 'GPS coordinates required' });
    return null;
  }

  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!isFinite(lat) || !isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    if (isOfflineSync) return { projectSiteId: '', offlineBypass: true };
    res.status(400).json({ error: 'Invalid GPS coordinates' });
    return null;
  }

  const sites = await prisma.projectSite.findMany({
    where: { isActive: true },
    select: { id: true, name: true, latitude: true, longitude: true, radius: true } });

  if (sites.length === 0) {
    return { projectSiteId: '' };
  }

  let matchedSite: typeof sites[0] | null = null;
  let matchedDist = Infinity;

  let nearestSite = sites[0];
  let nearestDist = distanceMetres(lat, lon, sites[0].latitude, sites[0].longitude);

  for (const site of sites) {
    const d = distanceMetres(lat, lon, site.latitude, site.longitude);
    if (d < nearestDist) { nearestSite = site; nearestDist = d; }
    if (d <= site.radius && d < matchedDist) {
      matchedSite = site;
      matchedDist = d;
    }
  }

  if (matchedSite) {
    return { projectSiteId: matchedSite.id };
  }

  // Offline flush: keep the punch even if the worker has since left the geofence.
  if (isOfflineSync) {
    return { projectSiteId: '', offlineBypass: true };
  }

  res.status(403).json({
    error: 'Distance exceeds allowed site radius. Check-in blocked.',
    nearest: { name: nearestSite.name, distance: Math.round(nearestDist) } });
  return null;
}

// ── CLOCK IN ──────────────────────────────────────────────────────────────────
// POST /api/attendance/clock-in
router.post('/clock-in', requirePermissionOrAdmin('page:attendance'), async (req: Request, res: Response) => {
  try {
    const { shiftType = 'DAY', notes, offlineTimestamp } = req.body;
    const employeeId = req.user.id;

    const geo = await enforceGeofence(req, res);
    if (geo === null) return;

    let now = new Date();
    if (offlineTimestamp) {
      const parsed = new Date(offlineTimestamp);
      if (!isNaN(parsed.getTime()) && parsed <= new Date()) {
        now = parsed;
      }
    }

    const baghdadDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
    const today = new Date(`${baghdadDateStr}T00:00:00.000Z`);
    const todayEnd = new Date(today.getTime() + 24 * 60 * 60 * 1000);

    const [existing, window] = await Promise.all([
      prisma.attendance.findFirst({
        where: { employeeId, date: { gte: today, lt: todayEnd } } }),
      resolveShiftWindow(employeeId, today),
    ]);

    const friday = isBaghdadFriday(now);
    const treatAsWeekendOt = window.excludeFridays && friday && !window.weekendOverride;

    const resolvedShiftType = attendanceShiftType(window.template?.name, shiftType);

    let status: any = 'ON_TIME';
    let lateMinutes = 0;
    let noteParts = [notes].filter(Boolean) as string[];
    if (geo.offlineBypass) noteParts.push('offline-sync');
    if (treatAsWeekendOt) noteParts.push('friday-overtime-override');

    // Rest-day Friday with no roster override: do not score lateness against a default start.
    const matchAgainstTemplate = window.template && (!friday || !window.excludeFridays || window.weekendOverride);

    if (matchAgainstTemplate) {
      const baghdadTimeStr = now.toLocaleTimeString('en-US', { timeZone: 'Asia/Baghdad', hour12: false });
      const [h, m] = baghdadTimeStr.split(':').map(Number);
      const actualMinutes = h * 60 + m;
      const diff = actualMinutes - window.startMins;
      lateMinutes = Math.max(0, diff);
      if (diff < 0) status = 'EARLY';
      else if (diff > window.graceMinutes) status = 'LATE';
      else status = 'ON_TIME';
    }

    const siteData = geo.projectSiteId ? { projectSiteId: geo.projectSiteId } : {};
    const mergedNotes = noteParts.join('; ') || null;

    if (existing?.checkIn) {
      // Conflict: keep the earlier punch so a delayed offline sync cannot make the worker "later".
      if (now < existing.checkIn) {
        const record = await prisma.attendance.update({
          where: { id: existing.id },
          data: { checkIn: now, status, lateMinutes, notes: mergedNotes, ...siteData },
        });
        return res.json({ message: 'Clock-in merged (earlier offline punch kept).', record, conflict: 'merged' });
      }
      return res.status(409).json({ error: 'Already clocked in today', record: existing });
    }

    let record;
    if (existing) {
      record = await prisma.attendance.update({
        where: { id: existing.id },
        data: { checkIn: now, status, lateMinutes, notes: mergedNotes, shiftType: resolvedShiftType, ...siteData } });
    } else {
      record = await prisma.attendance.create({
        data: {
          employeeId,
          date: today,
          checkIn: now,
          shiftType: resolvedShiftType,
          status,
          lateMinutes,
          breakMinutes: resolvedShiftType === 'NIGHT' ? 60 : 0,
          notes: mergedNotes,
          ...siteData } as any });
    }

    res.status(201).json({ message: 'Clock-in recorded.', record });
  } catch (error) {
    console.error('POST /attendance/clock-in error:', error);
    res.status(500).json({ error: 'Failed to record clock-in' });
  }
});

// ── CLOCK OUT ─────────────────────────────────────────────────────────────────
// POST /api/attendance/clock-out
router.post('/clock-out', async (req: Request, res: Response) => {
  if (!req.user?.id) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const geo = await enforceGeofence(req, res);
  if (geo === null) return;

  try {
    const { offlineTimestamp } = req.body;
    const employeeId = req.user.id;
    let now = new Date();

    if (offlineTimestamp) {
      const parsed = new Date(offlineTimestamp);
      if (!isNaN(parsed.getTime()) && parsed <= new Date()) {
        now = parsed;
      }
    }
    const baghdadDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
    const today = new Date(`${baghdadDateStr}T00:00:00.000Z`);

    const existing = await prisma.attendance.findFirst({
      where: { employeeId, date: today },
      include: { breaks: true }
    });
    if (!existing?.checkIn) return res.status(400).json({ error: 'No clock-in record' });

    // Conflict: keep the later punch so a delayed sync cannot cut legitimate hours.
    if (existing.checkOut && now <= existing.checkOut) {
      return res.json({ message: 'Clock-out already recorded.', record: existing, conflict: 'kept-later' });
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

    const window = await resolveShiftWindow(employeeId, today);
    const friday = isBaghdadFriday(now);
    const matchAgainstTemplate = window.template && (!friday || !window.excludeFridays || window.weekendOverride);

    const startMins = matchAgainstTemplate ? window.startMins : 8 * 60;
    const endMins = matchAgainstTemplate ? window.endMins : null;

    const calc = calculateAttendance(
      existing.checkIn,
      now,
      existing.shiftType as 'DAY' | 'NIGHT',
      Math.floor(startMins / 60),
      startMins % 60,
      finalBreakMinutes,
      endMins != null ? Math.floor(endMins / 60) : undefined,
      endMins != null ? endMins % 60 : undefined,
      window.graceMinutes,
    );

    const record = await prisma.attendance.update({
      where: { id: existing.id },
      data: {
        checkOut: now,
        hoursWorked: calc.hoursWorked,
        status: calc.status,
        lateMinutes: calc.lateMinutes,
        breakMinutes: finalBreakMinutes,
      }
    });

    res.json({ message: 'Clock-out recorded.', record });
  } catch (error) {
    console.error('POST /attendance/clock-out error:', error);
    res.status(500).json({ error: 'Failed to record clock-out' });
  }
});

// ── PAUSE / BREAK ─────────────────────────────────────────────────────────────
// POST /api/attendance/pause
router.post('/pause', async (req: Request, res: Response) => {
  if (!req.user?.id) return res.status(401).json({ error: 'Authentication required' });

  // Optional: Enforce Geofence on pause too
  const geo = await enforceGeofence(req, res);
  if (geo === null) return;

  try {
    const { offlineTimestamp, latitude, longitude } = req.body;
    const employeeId = req.user.id;
    let now = new Date();
    
    if (offlineTimestamp) {
      const parsed = new Date(offlineTimestamp);
      if (!isNaN(parsed.getTime()) && parsed <= new Date()) {
        now = parsed;
      }
    }
    const baghdadDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
    const today = new Date(`${baghdadDateStr}T00:00:00.000Z`);

    const existing = await prisma.attendance.findFirst({ 
      where: { employeeId, date: today },
      include: { breaks: true } 
    });
    
    if (!existing?.checkIn) return res.status(400).json({ error: 'No clock-in record' });
    if (existing.checkOut) return res.status(400).json({ error: 'Already clocked out' });

    const activeBreak = existing.breaks.find(b => b.endTime === null);
    if (activeBreak) return res.status(409).json({ error: 'Already on a break' });

    await prisma.attendanceBreak.create({
      data: {
        attendanceId: existing.id,
        startTime: now,
        latitude: latitude ? parseFloat(latitude) : null,
        longitude: longitude ? parseFloat(longitude) : null }
    });

    res.json({ message: 'Break started.' });
  } catch (error) {
    console.error('POST /attendance/pause error:', error);
    res.status(500).json({ error: 'Failed to start break' });
  }
});

// ── RESUME ───────────────────────────────────────────────────────────────────
// POST /api/attendance/resume
router.post('/resume', async (req: Request, res: Response) => {
  if (!req.user?.id) return res.status(401).json({ error: 'Authentication required' });

  // Optional: Enforce Geofence on resume too
  const geo = await enforceGeofence(req, res);
  if (geo === null) return;

  try {
    const { offlineTimestamp } = req.body;
    const employeeId = req.user.id;
    let now = new Date();
    
    if (offlineTimestamp) {
      const parsed = new Date(offlineTimestamp);
      if (!isNaN(parsed.getTime()) && parsed <= new Date()) {
        now = parsed;
      }
    }
    const baghdadDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
    const today = new Date(`${baghdadDateStr}T00:00:00.000Z`);

    const existing = await prisma.attendance.findFirst({ 
      where: { employeeId, date: today },
      include: { breaks: true } 
    });
    
    if (!existing?.checkIn) return res.status(400).json({ error: 'No clock-in record' });
    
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
        data: { breakMinutes: newTotalBreaks }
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
    const { employeeId, date, checkIn, checkOut, shiftType, status, hoursWorked, lateMinutes, breakMinutes, notes } = req.body;

    if (!employeeId || !date) {
      return res.status(400).json({ error: 'employeeId and date are required' });
    }

    const parsedDate = new Date(date);

    // Derive hoursWorked from timestamps when both are present — this is always
    // more accurate than a manually-entered value and prevents data corruption.
    // Fall back to the provided hoursWorked, clamped to a realistic [0, 24] range.
    const ciDate = checkIn  ? new Date(checkIn)  : null;
    const coDate = checkOut ? new Date(checkOut) : null;
    let resolvedHoursWorked: number | null = null;
    if (ciDate && coDate && coDate > ciDate) {
      const rawHours = (coDate.getTime() - ciDate.getTime()) / (1000 * 60 * 60);
      resolvedHoursWorked = parseFloat(Math.min(rawHours, 24).toFixed(2));
    } else if (hoursWorked !== undefined && hoursWorked !== null) {
      const parsed = parseFloat(String(hoursWorked));
      resolvedHoursWorked = isFinite(parsed) ? parseFloat(Math.min(Math.max(parsed, 0), 24).toFixed(2)) : null;
    }

    const existing = await prisma.attendance.findFirst({
      where: { employeeId, date: parsedDate } });

    let record;
    if (existing) {
      record = await prisma.attendance.update({
        where: { id: existing.id },
        data: {
          checkIn:      ciDate ?? undefined,
          checkOut:     coDate ?? undefined,
          shiftType:    shiftType    || undefined,
          status:       status       || undefined,
          hoursWorked:  resolvedHoursWorked ?? undefined,
          lateMinutes:  lateMinutes  ?? undefined,
          breakMinutes: breakMinutes ?? undefined,
          notes:        notes        ?? undefined },
        include: {
          employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } } } });
    } else {
      record = await prisma.attendance.create({
        data: {
          employeeId,
          date:         parsedDate,
          checkIn:      ciDate,
          checkOut:     coDate,
          shiftType:    shiftType    || 'DAY',
          status:       status       || 'ON_TIME',
          hoursWorked:  resolvedHoursWorked,
          lateMinutes:  lateMinutes  ?? 0,
          breakMinutes: breakMinutes ?? 0,
          notes:        notes        ?? null } as any,
        include: {
          employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } } } });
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
    const { id } = req.params;

    // Ensure the record belongs to this tenant before mutating
    const existing = await prisma.attendance.findFirst({
      where: { id: String(id) } });
    if (!existing) return res.status(404).json({ error: 'Attendance record not found' });

    const { checkIn, checkOut, shiftType, status, hoursWorked, lateMinutes, breakMinutes, notes } = req.body;

    // If both checkIn and checkOut are provided, always recalculate hoursWorked
    // from the actual timestamps so manual edits can't introduce absurd values.
    let resolvedHoursWorked: number | undefined = undefined;
    if (hoursWorked !== undefined && hoursWorked !== null) {
      const parsed = parseFloat(String(hoursWorked));
      // Clamp to a realistic single-day maximum; reject negative / NaN / overflow
      resolvedHoursWorked = isFinite(parsed) ? Math.min(Math.max(parsed, 0), 24) : undefined;
    }

    // If the caller is updating timestamps, re-derive hoursWorked from them
    // so the stored value always matches reality.
    const ciDate = checkIn  ? new Date(checkIn)  : (existing.checkIn  ?? undefined);
    const coDate = checkOut ? new Date(checkOut) : (existing.checkOut ?? undefined);
    if (ciDate && coDate && coDate > ciDate) {
      const rawHours = (coDate.getTime() - ciDate.getTime()) / (1000 * 60 * 60);
      resolvedHoursWorked = parseFloat(Math.min(rawHours, 24).toFixed(2));
    }

    const updated = await prisma.attendance.update({
      where: { id: String(id) },
      data: {
        checkIn:      checkIn  ? new Date(checkIn)  : undefined,
        checkOut:     checkOut ? new Date(checkOut) : undefined,
        shiftType:    shiftType    || undefined,
        status:       status       || undefined,
        hoursWorked:  resolvedHoursWorked ?? undefined,
        lateMinutes:  lateMinutes  ?? undefined,
        breakMinutes: breakMinutes ?? undefined,
        notes:        notes        ?? undefined },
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

export default router;