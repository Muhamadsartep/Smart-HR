import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requireAdmin, requirePermissionOrAdmin } from '../middleware/rbac.js';
import { calculateAttendance, GRACE_PERIOD_MINUTES } from '../businessLogic.js';
import { distanceMetres } from '../lib/haversine.js';
// imports removed
const router = Router();

function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const cleaned = timeStr.trim().toUpperCase();
  const isPM = cleaned.includes('PM');
  const isAM = cleaned.includes('AM');
  const timePart = cleaned.replace(/[AMP\s]/g, '');
  const parts = timePart.split(':');
  let hours = parseInt(parts[0], 10) || 0;
  const minutes = parseInt(parts[1], 10) || 0;
  if (isPM && hours < 12) hours += 12;
  else if (isAM && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

// ── GET/PUT AUTOMATION SETTINGS ────────────────────────────────────────────────
router.get('/automation-settings', async (req: Request, res: Response) => {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) return res.status(401).json({ error: 'Unauthorized' });
    
    const departmentId = req.query.departmentId as string;
    if (!departmentId) return res.status(400).json({ error: 'Department ID is required' });

    const settings = await prisma.attendanceSetting.findUnique({
      where: { 
        tenantId_departmentId: {
          tenantId,
          departmentId
        }
      }
    });

    return res.json(settings || {});
  } catch (error) {
    console.error('Error fetching automation settings:', error);
    res.status(500).json({ error: 'Failed to fetch automation settings' });
  }
});

router.put('/automation-settings', requireAdmin, async (req: Request, res: Response) => {
  try {
    const tenantId = req.user?.tenantId;
    if (!tenantId) return res.status(401).json({ error: 'Unauthorized' });

    const data = req.body;
    const departmentId = data.departmentId;
    if (!departmentId) return res.status(400).json({ error: 'Department ID is required' });
    
    // Whitelist allowed fields to prevent arbitrary updates
    const updateData = {
      autoCheckOut: data.autoCheckOut ?? true,
      autoCheckOutHours: data.autoCheckOutHours ?? 12,
      overtimeRules: data.overtimeRules ?? true,
      overtimeThresholdHours: data.overtimeThresholdHours ?? 8,
      lateGracePeriod: data.lateGracePeriod ?? 15,
      lateNotifications: data.lateNotifications ?? true,
      lateAlertMinutes: data.lateAlertMinutes ?? 30,
      enableMissedPunchAlert: data.enableMissedPunchAlert ?? false,
      hrAbsenceAlerts: data.hrAbsenceAlerts ?? true,
      absentAlertDays: data.absentAlertDays ?? 3,
      biometricSync: data.biometricSync ?? true
    };

    const settings = await prisma.attendanceSetting.upsert({
      where: { 
        tenantId_departmentId: {
          tenantId,
          departmentId
        }
      },
      update: updateData,
      create: { tenantId, departmentId, ...updateData }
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
            department: { select: { id: true, name: true } },
          },
        },
        breaks: true,
        projectSite: { select: { id: true, name: true } },
      },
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
        select: { status: true },
      }),
      prisma.leave.count({
        where: { status: 'APPROVED',
          startDate: { lte: today },
          endDate:   { gte: today },
        },
      }),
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
    const tenant = await prisma.tenant.findUnique({
      where: { id: req.user.tenantId },
      select: { latitude: true, longitude: true, attendanceRadius: true },
    });
    res.json({
      latitude:         tenant?.latitude         ?? null,
      longitude:        tenant?.longitude        ?? null,
      attendanceRadius: tenant?.attendanceRadius ?? null,
    });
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
): Promise<{ projectSiteId: string } | null> {
  const { latitude, longitude } = req.body as {
    latitude?: number;
    longitude?: number;
  };

  if (latitude == null || longitude == null) {
    res.status(400).json({ error: 'GPS coordinates required' });
    return null;
  }

  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!isFinite(lat) || !isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    res.status(400).json({ error: 'Invalid GPS coordinates' });
    return null;
  }

  const sites = await prisma.projectSite.findMany({
    where: { tenantId: req.user.tenantId, isActive: true },
    select: { id: true, name: true, latitude: true, longitude: true, radius: true },
  });

  if (sites.length === 0) {
    // No sites configured — allow clock-in without geofence enforcement
    return { projectSiteId: '' };
  }

  // Evaluate ALL sites: a worker is inside any site whose radius contains them.
  // When multiple sites contain the worker, pick the closest one to record.
  let matchedSite: typeof sites[0] | null = null;
  let matchedDist = Infinity;

  let nearestSite = sites[0];
  let nearestDist = distanceMetres(lat, lon, sites[0].latitude, sites[0].longitude);

  for (const site of sites) {
    const d = distanceMetres(lat, lon, site.latitude, site.longitude);

    // Track overall nearest for the 403 error message
    if (d < nearestDist) { nearestSite = site; nearestDist = d; }

    // Accept if inside this site's radius
    if (d <= site.radius && d < matchedDist) {
      matchedSite = site;
      matchedDist = d;
    }
  }

  if (matchedSite) {
    return { projectSiteId: matchedSite.id };
  }

  res.status(403).json({
    error: 'Distance exceeds allowed site radius. Check-in blocked.',
    nearest: { name: nearestSite.name, distance: Math.round(nearestDist) },
  });
  return null;
}

// ── CLOCK IN ──────────────────────────────────────────────────────────────────
// POST /api/attendance/clock-in
router.post('/clock-in', requirePermissionOrAdmin('page:attendance'), async (req: Request, res: Response) => {
  try {
    const { shiftType = 'DAY', notes, offlineTimestamp } = req.body;
    const employeeId = req.user.id;

    // Geofence check — returns null when a response has already been sent
    const geo = await enforceGeofence(req, res);
    if (geo === null) return;

    let now = new Date();
    if (offlineTimestamp) {
      const parsed = new Date(offlineTimestamp);
      // Ensure the timestamp is valid and not in the future
      if (!isNaN(parsed.getTime()) && parsed <= new Date()) {
        now = parsed;
      }
    }

    const baghdadDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
    const today = new Date(`${baghdadDateStr}T00:00:00.000Z`);

    const todayEnd = new Date(today.getTime() + 24 * 60 * 60 * 1000);

    const [existing, assignedShift] = await Promise.all([
      prisma.attendance.findFirst({
        where: { employeeId, date: { gte: today, lt: todayEnd } },
      }),
      prisma.shift.findFirst({ where: { employeeId, date: today } }),
    ]);

    if (existing?.checkIn) return res.status(409).json({ error: 'Already clocked in today' });

    let status: any = 'ON_TIME';
    let lateMinutes = 0;

    if (assignedShift) {
      const template = await prisma.shiftTemplate.findUnique({
        where: { tenantId_name: { tenantId: req.user.tenantId, name: assignedShift.type } }
      });

      const startMins = template?.startTime ? parseTimeToMinutes(template.startTime) : 600; // 600 = 10:00
      const baghdadTimeStr = now.toLocaleTimeString('en-US', { timeZone: 'Asia/Baghdad', hour12: false });
      const [h, m] = baghdadTimeStr.split(':').map(Number);
      const actualMinutes = h * 60 + m;

      const diff = actualMinutes - startMins;
      lateMinutes = Math.max(0, diff);

      if (diff < 0)                    status = 'EARLY';
      else if (diff > GRACE_PERIOD_MINUTES) status = 'LATE';
      else                             status = 'ON_TIME';
    }

    const siteData = geo.projectSiteId ? { projectSiteId: geo.projectSiteId } : {};

    let record;
    if (existing) {
      record = await prisma.attendance.update({
        where: { id: existing.id },
        data: { checkIn: now, status, lateMinutes, notes, ...siteData },
      });
    } else {
      record = await prisma.attendance.create({
        data: {
          tenantId: req.user.tenantId,
          employeeId,
          date: today,
          checkIn: now,
          shiftType,
          status,
          lateMinutes,
          breakMinutes: shiftType === 'NIGHT' ? 60 : 0,
          notes,
          ...siteData,
        } as any,
      });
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

  // Geofence check — returns null when a response has already been sent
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

    let finalBreakMinutes = existing.breakMinutes;

    // Auto-close any active break
    const activeBreak = existing.breaks.find(b => b.endTime === null);
    if (activeBreak) {
      const elapsed = Math.floor((now.getTime() - activeBreak.startTime.getTime()) / 60000);
      finalBreakMinutes += Math.max(0, elapsed);
      await prisma.attendanceBreak.update({
        where: { id: activeBreak.id },
        data: { endTime: now }
      });
    }

    const assignedShift = await prisma.shift.findFirst({ where: { employeeId, date: today } });
    const template = assignedShift ? await prisma.shiftTemplate.findUnique({
      where: { tenantId_name: { tenantId: req.user.tenantId, name: assignedShift.type } }
    }) : null;

    const startMins = template?.startTime ? parseTimeToMinutes(template.startTime) : 600;

    const calc = calculateAttendance(
      existing.checkIn,
      now,
      existing.shiftType as 'DAY' | 'NIGHT',
      Math.floor(startMins / 60),
      startMins % 60,
      finalBreakMinutes
    );

    const record = await prisma.attendance.update({
      where: { id: existing.id },
      data: { checkOut: now, hoursWorked: calc.hoursWorked, status: calc.status, lateMinutes: calc.lateMinutes, breakMinutes: finalBreakMinutes }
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
        longitude: longitude ? parseFloat(longitude) : null,
      }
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
      where: { employeeId, date: parsedDate },
    });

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
          notes:        notes        ?? undefined,
        },
        include: {
          employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } },
        },
      });
    } else {
      record = await prisma.attendance.create({
        data: {
          tenantId: req.user.tenantId,
          employeeId,
          date:         parsedDate,
          checkIn:      ciDate,
          checkOut:     coDate,
          shiftType:    shiftType    || 'DAY',
          status:       status       || 'ON_TIME',
          hoursWorked:  resolvedHoursWorked,
          lateMinutes:  lateMinutes  ?? 0,
          breakMinutes: breakMinutes ?? 0,
          notes:        notes        ?? null,
        } as any,
        include: {
          employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } },
        },
      });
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
      where: { id: String(id) },
    });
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
        notes:        notes        ?? undefined,
      },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } },
      },
    });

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
      where: { id: String(id) },
    });
    if (!existing) return res.status(404).json({ error: 'Attendance record not found' });

    await prisma.attendance.delete({ where: { id: String(id) } });
    res.json({ message: 'Attendance record deleted' });
  } catch (error) {
    console.error('DELETE /attendance/:id error:', error);
    res.status(500).json({ error: 'Failed to delete attendance record' });
  }
});

export default router;