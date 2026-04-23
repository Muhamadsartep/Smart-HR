import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant';
import prisma from '../prisma';
import { requireAdmin } from '../middleware/rbac';
import { calculateAttendance, GRACE_PERIOD_MINUTES } from '../businessLogic';
import { haversineDistance } from '../utils/geo';
import cache, { CacheKeys, CacheTTL } from '../lib/cache';

const router = Router();

// ── Hardcoded GMC geofence fallback ──────────────────────────────────────────
// Used when the tenant has not yet configured their own GPS coordinates in the
// Tenant Settings page. Coordinates are for Garmyan Medical Centre, Kalar.
// These values are NEVER used to override a configured tenant geofence.
const GMC_LAT           = 34.6295;
const GMC_LNG           = 45.3155;
const MAX_RADIUS_METERS = 100;

// ── GET attendance records with filters ───────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, date, startDate, endDate, status, department } = req.query;
    const rawLimit = req.query.limit as string | undefined;
    const limit  = rawLimit ? Math.min(parseInt(rawLimit) || 100, 500) : undefined;
    const offset = Math.max(parseInt(req.query.offset as string) || 0,  0);

    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;
    if (status)     where.status     = status as string;
    if (date) {
      const parsedDate = new Date(date as string);
      if (!isNaN(parsedDate.getTime())) where.date = parsedDate;
    } else if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate as string);
      if (endDate)   where.date.lte = new Date(endDate as string);
    }
    if (department) where.employee = { departmentId: department as string };

    const [records, total] = await Promise.all([
      db.attendance.findMany({
        where,
        select: {
          id: true, date: true, checkIn: true, checkOut: true, status: true,
          shiftType: true, hoursWorked: true, lateMinutes: true,
          breakMinutes: true, notes: true, employeeId: true,
          employee: {
            select: {
              id: true, firstName: true, lastName: true, employeeId: true,
              jobTitle: true, avatar: true,
              department: { select: { name: true } },
            },
          },
        },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        ...(limit != null ? { take: limit, skip: offset } : {}),
      }),
      db.attendance.count({ where }),
    ]);

    res.setHeader('X-Total-Count', String(total));
    res.json(records);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch attendance records' });
  }
});

// ── GET /history — last 7 days for a specific employee ────────────────────────
router.get('/history', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId } = req.query;
    if (!employeeId) return res.status(400).json({ error: 'employeeId required' });

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const records = await db.attendance.findMany({
      where: {
        employeeId: employeeId as string,
        date: { gte: sevenDaysAgo },
      },
      orderBy: { date: 'desc' },
    });

    res.json(records);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch attendance history' });
  }
});

// ── GET stats for today ───────────────────────────────────────────────────────
router.get('/stats/today', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [present, late, absent, onLeave] = await Promise.all([
      db.attendance.count({ where: { date: today, status: 'ON_TIME' } }),
      db.attendance.count({ where: { date: today, status: 'LATE' } }),
      db.attendance.count({ where: { date: today, status: 'ABSENT' } }),
      db.leave.count({
        where: {
          startDate: { lte: today },
          endDate:   { gte: today },
          status: 'APPROVED',
        },
      }),
    ]);

    res.json({ present: present + late, late, absent, onLeave });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch today stats' });
  }
});

// ── GET geofence settings for the authenticated tenant ────────────────────────
router.get('/geofence', async (req: Request, res: Response) => {
  try {
    const cacheKey = CacheKeys.geofence(req.user.tenantId);
    const cached = cache.get(cacheKey);
    if (cached) return res.json(cached);

    const tenant = await prisma.tenant.findUnique({
      where: { id: req.user.tenantId },
      select: { latitude: true, longitude: true, attendanceRadius: true },
    });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

    cache.set(cacheKey, tenant, CacheTTL.GEOFENCE);
    res.json(tenant);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch geofence settings' });
  }
});

// ── POST clock in ─────────────────────────────────────────────────────────────
router.post('/clock-in', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { shiftType = 'DAY', notes, userLatitude, userLongitude } = req.body;
    let { employeeId } = req.body;

    if (!req.user.isTenantAdmin) {
      employeeId = req.user.id;
    }
    if (!employeeId) return res.status(400).json({ error: 'employeeId required' });

    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    // Fetch geofence settings (cached) and today's record in parallel
    const geofenceCacheKey = CacheKeys.geofence(req.user.tenantId);
    const cachedGeofence = cache.get<{ latitude: number | null; longitude: number | null; attendanceRadius: number | null }>(geofenceCacheKey);

    const [tenant, existing] = await Promise.all([
      cachedGeofence
        ? Promise.resolve(cachedGeofence)
        : prisma.tenant.findUnique({
            where: { id: req.user.tenantId },
            select: { latitude: true, longitude: true, attendanceRadius: true },
          }).then(t => {
            if (t) cache.set(geofenceCacheKey, t, CacheTTL.GEOFENCE);
            return t;
          }),
      db.attendance.findFirst({ where: { employeeId, date: today } }),
    ]);

    // ── Strict geofence validation — ALWAYS enforced ─────────────────────────
    // Uses the tenant-configured GPS centre + radius when available, and falls
    // back to the hardcoded GMC coordinates when the tenant hasn't set them yet.
    // Coordinates are REQUIRED in every clock-in request — no bypass is possible.
    if (userLatitude == null || userLongitude == null) {
      return res.status(400).json({
        error: 'پێویستە شوێنگەی GPS بنێریت. تکایە ڕێگە بە لۆکەیشن بدەیت لە تەلەفۆنەکەت.',
      });
    }

    const lat = Number(userLatitude);
    const lon = Number(userLongitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
        !Number.isFinite(lon) || lon < -180 || lon > 180) {
      return res.status(400).json({ error: 'شوێنگەی نێردراو هەڵەیە.' });
    }

    // Effective geofence: prefer tenant-configured values, fall back to GMC defaults.
    const effectiveLat    = (tenant?.latitude    != null) ? tenant.latitude    : GMC_LAT;
    const effectiveLon    = (tenant?.longitude   != null) ? tenant.longitude   : GMC_LNG;
    const effectiveRadius = (tenant?.attendanceRadius != null) ? tenant.attendanceRadius : MAX_RADIUS_METERS;

    const distance = haversineDistance(lat, lon, effectiveLat, effectiveLon);
    if (distance > effectiveRadius) {
      return res.status(403).json({
        error: 'ناتوانیت دەوام دەستپێبکەیت. تۆ لە دەرەوەی نەخۆشخانەیت!',
        distance: Math.round(distance),
        radius:   effectiveRadius,
      });
    }

    if (existing?.checkIn) {
      return res.status(409).json({ error: 'Already clocked in today', record: existing });
    }

    const shiftStartHour = shiftType === 'NIGHT' ? 20 : 8;
    const shiftStart = new Date(now);
    shiftStart.setHours(shiftStartHour, 0, 0, 0);

    const lateMs = now.getTime() - shiftStart.getTime();
    const lateMinutes = Math.max(0, Math.floor(lateMs / 60000));
    const status = lateMinutes > GRACE_PERIOD_MINUTES ? 'LATE' : 'ON_TIME';

    // upsert requires explicit tenantId in where because it's part of compound unique
    const record = await db.attendance.upsert({
      where: {
        tenantId_employeeId_date: {
          tenantId: req.user.tenantId, employeeId, date: today,
        },
      },
      create: {
        employeeId,
        date:         today,
        checkIn:      now,
        shiftType,
        status,
        lateMinutes,
        breakMinutes: shiftType === 'NIGHT' ? 60 : 0,
        notes,
      },
      update: {
        checkIn: now,
        shiftType,
        status,
        lateMinutes,
        breakMinutes: shiftType === 'NIGHT' ? 60 : 0,
        notes,
      },
      include: { employee: { select: { firstName: true, lastName: true } } },
    });

    res.status(201).json({
      message: `Clock-in recorded. Status: ${status}. ${lateMinutes > GRACE_PERIOD_MINUTES ? `Late by ${lateMinutes} minutes.` : 'On time!'}`,
      record,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to record clock-in' });
  }
});

// ── POST clock out ────────────────────────────────────────────────────────────
router.post('/clock-out', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    let { employeeId } = req.body;

    if (!req.user.isTenantAdmin) {
      employeeId = req.user.id;
    }
    if (!employeeId) return res.status(400).json({ error: 'employeeId required' });

    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    const existing = await db.attendance.findFirst({
      where: { employeeId, date: today },
    });

    if (!existing?.checkIn) {
      return res.status(400).json({ error: 'No clock-in record found for today' });
    }
    if (existing.checkOut) {
      return res.status(409).json({ error: 'Already clocked out today' });
    }

    const { hoursWorked, breakMinutes } = calculateAttendance(
      existing.checkIn,
      now,
      existing.shiftType as 'DAY' | 'NIGHT'
    );

    const record = await db.attendance.update({
      where: { id: existing.id },
      data:  { checkOut: now, hoursWorked, breakMinutes },
      include: { employee: { select: { firstName: true, lastName: true } } },
    });

    res.json({
      message: `Clock-out recorded. Total hours worked: ${hoursWorked}h`,
      record,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to record clock-out' });
  }
});

// ── POST manual attendance record ─────────────────────────────────────────────
router.post('/', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, date, checkIn, checkOut, shiftType = 'DAY', status, notes } = req.body;
    if (!employeeId || !date) return res.status(400).json({ error: 'employeeId and date required' });

    const recordDate = new Date(date);
    recordDate.setHours(0, 0, 0, 0);

    const checkInDate  = checkIn  ? new Date(checkIn)  : null;
    const checkOutDate = checkOut ? new Date(checkOut) : null;

    let hoursWorked    = null;
    let lateMinutes    = 0;
    let breakMinutes   = shiftType === 'NIGHT' ? 60 : 0;
    let computedStatus = status || 'ABSENT';

    if (checkInDate) {
      const calc = calculateAttendance(checkInDate, checkOutDate, shiftType as 'DAY' | 'NIGHT');
      hoursWorked    = calc.hoursWorked;
      lateMinutes    = calc.lateMinutes;
      breakMinutes   = calc.breakMinutes;
      if (!status)   computedStatus = calc.status;
    }

    const record = await db.attendance.upsert({
      where: {
        tenantId_employeeId_date: {
          tenantId: req.user.tenantId, employeeId, date: recordDate,
        },
      },
      create: {
        employeeId, date: recordDate, checkIn: checkInDate, checkOut: checkOutDate,
        shiftType, status: computedStatus, hoursWorked, lateMinutes, breakMinutes, notes,
      },
      update: {
        checkIn: checkInDate, checkOut: checkOutDate,
        shiftType, status: computedStatus, hoursWorked, lateMinutes, breakMinutes, notes,
      },
      include: { employee: { select: { firstName: true, lastName: true } } },
    });

    res.status(201).json(record);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to save attendance record' });
  }
});

// ── PUT update attendance record ──────────────────────────────────────────────
router.put('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { checkIn, checkOut, status, notes } = req.body;

    const existing = await db.attendance.findFirst({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Record not found' });

    const checkInDate  = checkIn  ? new Date(checkIn)  : existing.checkIn;
    const checkOutDate = checkOut ? new Date(checkOut) : existing.checkOut;

    let hoursWorked = existing.hoursWorked;
    if (checkInDate && checkOutDate) {
      const calc = calculateAttendance(checkInDate, checkOutDate, existing.shiftType as 'DAY' | 'NIGHT');
      hoursWorked = calc.hoursWorked;
    }

    const record = await db.attendance.update({
      where: { id: req.params.id },
      data:  { checkIn: checkInDate, checkOut: checkOutDate, status, notes, hoursWorked },
      include: { employee: { select: { firstName: true, lastName: true } } },
    });

    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update attendance' });
  }
});

// ── DELETE attendance record ──────────────────────────────────────────────────
router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.attendance.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete attendance record' });
  }
});

export default router;
