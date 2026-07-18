import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';
import { requireAdmin } from '../middleware/rbac.js';
import { calculateAttendance, GRACE_PERIOD_MINUTES } from '../businessLogic.js';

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

// ── GET ALL ───────────────────────────────────────────────────────────────────
// GET /api/attendance[?employeeId=&date=&startDate=&endDate=&status=&department=]
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, date, startDate, endDate, status, department } = req.query as Record<string, string>;

    const where: any = { tenantId: req.user.tenantId };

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

    const records = await db.attendance.findMany({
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
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    });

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
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId } = req.query as Record<string, string>;
    if (!employeeId) return res.status(400).json({ error: 'employeeId is required' });

    const records = await db.attendance.findMany({
      where: { tenantId: req.user.tenantId, employeeId },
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
    const db = createTenantPrisma(req.user.tenantId);

    const baghdadDateStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
    const today = new Date(`${baghdadDateStr}T00:00:00.000Z`);

    const [records, onLeaveCount] = await Promise.all([
      db.attendance.findMany({
        where: { tenantId: req.user.tenantId, date: today },
        select: { status: true },
      }),
      db.leave.count({
        where: {
          tenantId: req.user.tenantId,
          status: 'APPROVED',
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
    const db = createTenantPrisma(req.user.tenantId);
    const tenant = await db.tenant.findUnique({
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

// ── CLOCK IN ──────────────────────────────────────────────────────────────────
// POST /api/attendance/clock-in
router.post('/clock-in', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { shiftType = 'DAY', notes } = req.body;
    const employeeId = req.user.id;

    const now = new Date();
    const baghdadDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
    const today = new Date(`${baghdadDateStr}T00:00:00.000Z`);

    const [existing, assignedShift] = await Promise.all([
      db.attendance.findFirst({ where: { employeeId, date: today } }),
      db.shift.findFirst({ where: { tenantId: req.user.tenantId, employeeId, date: today } }),
    ]);

    if (existing?.checkIn) return res.status(409).json({ error: 'Already clocked in' });

    let status: any = 'ON_TIME';
    let lateMinutes = 0;

    if (assignedShift) {
      const template = await db.shiftTemplate.findUnique({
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

    let record;
    if (existing) {
      record = await db.attendance.update({
        where: { id: existing.id },
        data: { checkIn: now, status, lateMinutes, notes },
      });
    } else {
      record = await db.attendance.create({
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
        },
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
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const employeeId = req.user.id;
    const now = new Date();
    const baghdadDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
    const today = new Date(`${baghdadDateStr}T00:00:00.000Z`);

    const existing = await db.attendance.findFirst({ where: { employeeId, date: today } });
    if (!existing?.checkIn) return res.status(400).json({ error: 'No clock-in record' });

    const assignedShift = await db.shift.findFirst({ where: { tenantId: req.user.tenantId, employeeId, date: today } });
    const template = assignedShift ? await db.shiftTemplate.findUnique({
      where: { tenantId_name: { tenantId: req.user.tenantId, name: assignedShift.type } }
    }) : null;

    const startMins = template?.startTime ? parseTimeToMinutes(template.startTime) : 600;

    const calc = calculateAttendance(
      existing.checkIn,
      now,
      existing.shiftType as 'DAY' | 'NIGHT',
      Math.floor(startMins / 60),
      startMins % 60
    );

    const record = await db.attendance.update({
      where: { id: existing.id },
      data: { checkOut: now, hoursWorked: calc.hoursWorked, status: calc.status, lateMinutes: calc.lateMinutes }
    });

    res.json({ message: 'Clock-out recorded.', record });
  } catch (error) {
    console.error('POST /attendance/clock-out error:', error);
    res.status(500).json({ error: 'Failed to record clock-out' });
  }
});

// ── CREATE (admin manual entry) ───────────────────────────────────────────────
// POST /api/attendance
router.post('/', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, date, checkIn, checkOut, shiftType, status, hoursWorked, lateMinutes, breakMinutes, notes } = req.body;

    if (!employeeId || !date) {
      return res.status(400).json({ error: 'employeeId and date are required' });
    }

    const parsedDate = new Date(date);

    const existing = await db.attendance.findFirst({
      where: { tenantId: req.user.tenantId, employeeId, date: parsedDate },
    });

    let record;
    if (existing) {
      record = await db.attendance.update({
        where: { id: existing.id },
        data: {
          checkIn:      checkIn  ? new Date(checkIn)  : undefined,
          checkOut:     checkOut ? new Date(checkOut) : undefined,
          shiftType:    shiftType    || undefined,
          status:       status       || undefined,
          hoursWorked:  hoursWorked  ?? undefined,
          lateMinutes:  lateMinutes  ?? undefined,
          breakMinutes: breakMinutes ?? undefined,
          notes:        notes        ?? undefined,
        },
        include: {
          employee: { select: { id: true, firstName: true, lastName: true, employeeId: true } },
        },
      });
    } else {
      record = await db.attendance.create({
        data: {
          tenantId:     req.user.tenantId,
          employeeId,
          date:         parsedDate,
          checkIn:      checkIn  ? new Date(checkIn)  : null,
          checkOut:     checkOut ? new Date(checkOut) : null,
          shiftType:    shiftType    || 'DAY',
          status:       status       || 'ON_TIME',
          hoursWorked:  hoursWorked  ?? null,
          lateMinutes:  lateMinutes  ?? 0,
          breakMinutes: breakMinutes ?? 0,
          notes:        notes        ?? null,
        },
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
router.put('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { id } = req.params;

    // Ensure the record belongs to this tenant before mutating
    const existing = await db.attendance.findFirst({
      where: { id: String(id), tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: 'Attendance record not found' });

    const { checkIn, checkOut, shiftType, status, hoursWorked, lateMinutes, breakMinutes, notes } = req.body;

    const updated = await db.attendance.update({
      where: { id: String(id) },
      data: {
        checkIn:      checkIn  ? new Date(checkIn)  : undefined,
        checkOut:     checkOut ? new Date(checkOut) : undefined,
        shiftType:    shiftType    || undefined,
        status:       status       || undefined,
        hoursWorked:  hoursWorked  ?? undefined,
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
router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { id } = req.params;

    const existing = await db.attendance.findFirst({
      where: { id: String(id), tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: 'Attendance record not found' });

    await db.attendance.delete({ where: { id: String(id) } });
    res.json({ message: 'Attendance record deleted' });
  } catch (error) {
    console.error('DELETE /attendance/:id error:', error);
    res.status(500).json({ error: 'Failed to delete attendance record' });
  }
});

export default router;