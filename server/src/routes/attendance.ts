import { Router, Request, Response } from 'express';
import prisma from '../prisma';
import { calculateAttendance, GRACE_PERIOD_MINUTES } from '../businessLogic';

const router = Router();

// GET attendance records with filters
router.get('/', async (req: Request, res: Response) => {
  try {
    const { employeeId, date, startDate, endDate, status, department } = req.query;

    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;
    if (status) where.status = status as string;
    if (date) {
      const d = new Date(date as string);
      where.date = d;
    } else if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate as string);
      if (endDate) where.date.lte = new Date(endDate as string);
    }

    if (department) {
      where.employee = { departmentId: department as string };
    }

    const records = await prisma.attendance.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeId: true,
            jobTitle: true, avatar: true,
            department: { select: { name: true } }
          }
        }
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }]
    });

    res.json(records);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch attendance records' });
  }
});

// GET /history — last 7 days for a specific employee (mobile rolling log)
router.get('/history', async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.query;
    if (!employeeId) return res.status(400).json({ error: 'employeeId required' });

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const records = await prisma.attendance.findMany({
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

// GET attendance stats for today
router.get('/stats/today', async (req: Request, res: Response) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const [present, late, absent, onLeave] = await Promise.all([
      prisma.attendance.count({ where: { date: today, status: 'ON_TIME' } }),
      prisma.attendance.count({ where: { date: today, status: 'LATE' } }),
      prisma.attendance.count({ where: { date: today, status: 'ABSENT' } }),
      prisma.leave.count({
        where: {
          startDate: { lte: today },
          endDate: { gte: today },
          status: 'APPROVED'
        }
      })
    ]);

    res.json({ present: present + late, late, absent, onLeave });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch today stats' });
  }
});

// POST clock in
router.post('/clock-in', async (req: Request, res: Response) => {
  try {
    const { employeeId, shiftType = 'DAY', notes } = req.body;
    if (!employeeId) return res.status(400).json({ error: 'employeeId required' });

    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    // Check if already clocked in today
    const existing = await prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId, date: today } }
    });

    if (existing && existing.checkIn) {
      return res.status(409).json({ error: 'Already clocked in today', record: existing });
    }

    // Determine shift start time for grace period calc
    const shiftStartHour = shiftType === 'NIGHT' ? 20 : 8;
    const shiftStart = new Date(now);
    shiftStart.setHours(shiftStartHour, 0, 0, 0);

    const lateMs = now.getTime() - shiftStart.getTime();
    const lateMinutes = Math.max(0, Math.floor(lateMs / 60000));
    const status = lateMinutes > GRACE_PERIOD_MINUTES ? 'LATE' : 'ON_TIME';

    const record = await prisma.attendance.upsert({
      where: { employeeId_date: { employeeId, date: today } },
      create: {
        employeeId,
        date: today,
        checkIn: now,
        shiftType,
        status,
        lateMinutes,
        breakMinutes: shiftType === 'NIGHT' ? 60 : 0,
        notes
      },
      update: {
        checkIn: now,
        shiftType,
        status,
        lateMinutes,
        breakMinutes: shiftType === 'NIGHT' ? 60 : 0,
        notes
      },
      include: { employee: { select: { firstName: true, lastName: true } } }
    });

    res.status(201).json({
      message: `Clock-in recorded. Status: ${status}. ${lateMinutes > GRACE_PERIOD_MINUTES ? `Late by ${lateMinutes} minutes.` : 'On time!'}`,
      record
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to record clock-in' });
  }
});

// POST clock out
router.post('/clock-out', async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.body;
    if (!employeeId) return res.status(400).json({ error: 'employeeId required' });

    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    const existing = await prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId, date: today } }
    });

    if (!existing || !existing.checkIn) {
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

    const record = await prisma.attendance.update({
      where: { id: existing.id },
      data: {
        checkOut: now,
        hoursWorked,
        breakMinutes,
      },
      include: { employee: { select: { firstName: true, lastName: true } } }
    });

    res.json({
      message: `Clock-out recorded. Total hours worked: ${hoursWorked}h`,
      record
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to record clock-out' });
  }
});

// POST manual attendance record
router.post('/', async (req: Request, res: Response) => {
  try {
    const { employeeId, date, checkIn, checkOut, shiftType = 'DAY', status, notes } = req.body;
    if (!employeeId || !date) return res.status(400).json({ error: 'employeeId and date required' });

    const recordDate = new Date(date);
    recordDate.setHours(0, 0, 0, 0);

    const checkInDate = checkIn ? new Date(checkIn) : null;
    const checkOutDate = checkOut ? new Date(checkOut) : null;

    let hoursWorked = null;
    let lateMinutes = 0;
    let breakMinutes = shiftType === 'NIGHT' ? 60 : 0;
    let computedStatus = status || 'ABSENT';

    if (checkInDate) {
      const calc = calculateAttendance(checkInDate, checkOutDate, shiftType as 'DAY' | 'NIGHT');
      hoursWorked = calc.hoursWorked;
      lateMinutes = calc.lateMinutes;
      breakMinutes = calc.breakMinutes;
      if (!status) computedStatus = calc.status;
    }

    const record = await prisma.attendance.upsert({
      where: { employeeId_date: { employeeId, date: recordDate } },
      create: {
        employeeId, date: recordDate, checkIn: checkInDate, checkOut: checkOutDate,
        shiftType, status: computedStatus, hoursWorked, lateMinutes, breakMinutes, notes
      },
      update: {
        checkIn: checkInDate, checkOut: checkOutDate,
        shiftType, status: computedStatus, hoursWorked, lateMinutes, breakMinutes, notes
      },
      include: { employee: { select: { firstName: true, lastName: true } } }
    });

    res.status(201).json(record);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to save attendance record' });
  }
});

// PUT update attendance
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { checkIn, checkOut, status, notes } = req.body;
    const existing = await prisma.attendance.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Record not found' });

    const checkInDate = checkIn ? new Date(checkIn) : existing.checkIn;
    const checkOutDate = checkOut ? new Date(checkOut) : existing.checkOut;

    let hoursWorked = existing.hoursWorked;
    if (checkInDate && checkOutDate) {
      const calc = calculateAttendance(checkInDate, checkOutDate, existing.shiftType as 'DAY' | 'NIGHT');
      hoursWorked = calc.hoursWorked;
    }

    const record = await prisma.attendance.update({
      where: { id: req.params.id },
      data: { checkIn: checkInDate, checkOut: checkOutDate, status, notes, hoursWorked },
      include: { employee: { select: { firstName: true, lastName: true } } }
    });

    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update attendance' });
  }
});

// DELETE attendance
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    await prisma.attendance.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete attendance record' });
  }
});

export default router;
