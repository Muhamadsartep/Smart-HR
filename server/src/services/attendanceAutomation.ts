import * as cron from 'node-cron';
import { AttendanceStatus } from '@prisma/client';
import prisma from '../prisma.js';
import {
  baghdadDateKey,
  baghdadDayStart,
  rosterDayFilter,
  parseTimeOfDay,
  isOffShiftType,
  resolveTemplateWindow,
  computeDeductibleBreakMinutes,
} from '../businessLogic.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';

export const DEFAULT_GRACE_PERIOD_HOURS = 1;

export const DEFAULT_AUTOMATION_SETTINGS = {
  autoCheckOut: true,
  autoCheckOutHours: 1,
  gracePeriodHours: DEFAULT_GRACE_PERIOD_HOURS,
};

export const AUTO_CHECKOUT_SCHEDULE_NOTE = 'Auto-checkout applied based on shift schedule.';
export const AUTO_CHECKOUT_HALF_DAY_NOTE = 'Auto-checkout (half-day deducted): missing checkout.';
export const FLAGGED_MISSING_CHECKOUT_NOTE = 'FLAGGED_FOR_HR: missing checkout.';

export interface AutoCheckOutOptions {
  /** Configurable grace period in hours after scheduled shift end before auto-checkout triggers (default: 1) */
  gracePeriodHours?: number;
  /** Optional reference/current time override (useful for simulations and testing) */
  currentTime?: Date;
}

export interface ShiftScheduleWindow {
  templateName: string;
  startTime: string;
  endTime: string;
  scheduledStart: Date;
  scheduledEnd: Date;
  isRestDay: boolean;
}

/**
 * Resolves the start and end Date instances for a shift given a base calendar date,
 * the actual check-in time, and HH:mm start/end time strings.
 */
export function resolveShiftWindowAbsolute(
  baseDate: Date,
  checkIn: Date,
  startTimeStr: string,
  endTimeStr: string,
): { scheduledStart: Date; scheduledEnd: Date } {
  const BAGHDAD_OFFSET = '+03:00';
  const pad2 = (n: number) => String(n).padStart(2, '0');

  const startMins = parseTimeOfDay(startTimeStr) ?? (8 * 60);
  const endMins = parseTimeOfDay(endTimeStr) ?? ((startMins + 8 * 60) % (24 * 60));

  const startHour = Math.floor(startMins / 60);
  const startMinute = startMins % 60;
  const endHour = Math.floor(endMins / 60);
  const endMinute = endMins % 60;

  const dateKey = baghdadDateKey(baseDate);
  let scheduledStart = new Date(`${dateKey}T${pad2(startHour)}:${pad2(startMinute)}:00.000${BAGHDAD_OFFSET}`);
  let scheduledEnd = new Date(`${dateKey}T${pad2(endHour)}:${pad2(endMinute)}:00.000${BAGHDAD_OFFSET}`);

  // A 24-hour shift has startTime === endTime (e.g. "08:00"–"08:00").
  // We detect it before the generic overnight wrap so we always produce
  // exactly +24 h, never 0 h.
  const is24HourShift = startMins === endMins;

  // Handle overnight shifts where end time wraps past midnight (includes 24-hour shifts)
  if (scheduledEnd.getTime() <= scheduledStart.getTime()) {
    scheduledEnd = new Date(scheduledEnd.getTime() + 24 * 60 * 60 * 1000);
  }

  // Edge case: employee clocked in for an overnight/24-h shift after midnight (e.g. 00:30)
  // but baseDate was recorded as the post-midnight date.
  //
  // Skip this correction for 24-hour shifts: their scheduledEnd is already
  // scheduledStart + 24 h, so the check-in will always fall within the window
  // and sliding the whole window by ±24 h would be wrong.
  if (!is24HourShift) {
    if (checkIn.getTime() < scheduledStart.getTime() - 12 * 3600 * 1000) {
      scheduledStart = new Date(scheduledStart.getTime() - 24 * 60 * 60 * 1000);
      scheduledEnd = new Date(scheduledEnd.getTime() - 24 * 60 * 60 * 1000);
    } else if (checkIn.getTime() > scheduledEnd.getTime() + 12 * 3600 * 1000) {
      scheduledStart = new Date(scheduledStart.getTime() + 24 * 60 * 60 * 1000);
      scheduledEnd = new Date(scheduledEnd.getTime() + 24 * 60 * 60 * 1000);
    }
  }

  return { scheduledStart, scheduledEnd };
}

/**
 * Fetches the corresponding employee's active shift schedule (start and end times)
 * for a specific attendance record.
 */
export async function getEmployeeShiftSchedule(record: {
  employeeId: string;
  date: Date;
  checkIn: Date | null;
  shiftType?: string | null;
}): Promise<ShiftScheduleWindow> {
  const checkIn = record.checkIn ? new Date(record.checkIn) : new Date();
  const shiftDate = record.date ? new Date(record.date) : checkIn;
  const dayStart = baghdadDayStart(shiftDate);

  // 1. Look up assigned shift on the roster for this employee and date
  const assignedShift = await prisma.shift.findFirst({
    where: {
      employeeId: record.employeeId,
      OR: [
        { date: rosterDayFilter(shiftDate) },
        {
          date: {
            gte: new Date(dayStart.getTime() - 4 * 3600 * 1000),
            lt: new Date(dayStart.getTime() + 28 * 3600 * 1000),
          },
        },
      ],
    },
    orderBy: { date: 'desc' },
  });

  let template: { name: string; startTime: string; endTime: string } | null = null;
  let isRest = false;

  if (assignedShift) {
    if (isOffShiftType(assignedShift.type)) {
      isRest = true;
    } else {
      template = await prisma.shiftTemplate.findFirst({
        where: { name: assignedShift.type },
        select: { name: true, startTime: true, endTime: true },
      });
      if (template) {
        const windowRes = resolveTemplateWindow(template, assignedShift.type);
        if (windowRes.kind === 'rest') {
          isRest = true;
        }
      }
    }
  }

  // 2. Fallback to template matching shiftType if no assigned shift was found
  if (!template && !isRest) {
    const isNight = (record.shiftType || '').toUpperCase() === 'NIGHT';
    template = await prisma.shiftTemplate.findFirst({
      where: {
        OR: [
          { name: isNight ? 'NIGHT' : 'MORNING' },
          { name: isNight ? 'NIGHT' : 'DAY' },
        ],
      },
      select: { name: true, startTime: true, endTime: true },
    });
  }

  // 3. Fallback to default template in DB
  if (!template && !isRest) {
    template = await prisma.shiftTemplate.findFirst({
      where: { isDefault: true, NOT: { name: 'OFF' } },
      select: { name: true, startTime: true, endTime: true },
    });
  }

  // 4. Default schedule fallback if database has no templates
  const isNightShift = (record.shiftType || '').toUpperCase() === 'NIGHT';
  const defaultStartTime = isNightShift ? '20:00' : '08:00';
  const defaultEndTime = isNightShift ? '08:00' : '16:00';

  const finalStartTime = template?.startTime || defaultStartTime;
  const finalEndTime = template?.endTime || defaultEndTime;
  const finalName = isRest ? 'OFF' : (template?.name || (isNightShift ? 'NIGHT' : 'DAY'));

  // Calculate absolute start and end times in Baghdad timezone
  const { scheduledStart, scheduledEnd } = resolveShiftWindowAbsolute(
    shiftDate,
    checkIn,
    finalStartTime,
    finalEndTime,
  );

  return {
    templateName: finalName,
    startTime: finalStartTime,
    endTime: finalEndTime,
    scheduledStart,
    scheduledEnd,
    isRestDay: isRest,
  };
}

/**
 * Calculates the shift window, expected shift end, and the grace-period cutoff time
 * for an attendance record, taking into account department settings or custom grace periods.
 */
export async function getShiftCutoffTime(
  record: {
    employeeId: string;
    date: Date;
    checkIn: Date | null;
    shiftType?: string | null;
    departmentId?: string | null;
  },
  options?: { gracePeriodHours?: number }
): Promise<{
  schedule: ShiftScheduleWindow;
  expectedShiftEnd: Date;
  cutoffTime: Date;
  graceHours: number;
  isOverdue: (now?: Date) => boolean;
}> {
  const checkInTime = record.checkIn ? new Date(record.checkIn) : new Date(record.date);
  const schedule = await getEmployeeShiftSchedule({
    employeeId: record.employeeId,
    date: record.date,
    checkIn: checkInTime,
    shiftType: record.shiftType,
  });

  let deptId = record.departmentId;
  if (!deptId) {
    const emp = await prisma.employee.findUnique({
      where: { id: record.employeeId },
      select: { departmentId: true },
    });
    deptId = emp?.departmentId;
  }

  const envGrace = process.env.AUTO_CHECKOUT_GRACE_HOURS ? parseFloat(process.env.AUTO_CHECKOUT_GRACE_HOURS) : NaN;
  const defaultGrace = !isNaN(envGrace) && envGrace > 0 ? envGrace : DEFAULT_GRACE_PERIOD_HOURS;

  let graceHours = defaultGrace;
  if (options?.gracePeriodHours != null && options.gracePeriodHours > 0) {
    graceHours = options.gracePeriodHours;
  } else if (deptId) {
    const setting = await prisma.attendanceSetting.findUnique({
      where: { departmentId: deptId },
    });
    if (setting?.autoCheckOutHours != null && setting.autoCheckOutHours > 0) {
      graceHours = setting.autoCheckOutHours;
    }
  }

  const expectedShiftEnd = schedule.isRestDay
    ? new Date(checkInTime.getTime() + (graceHours || 8) * 3600 * 1000)
    : schedule.scheduledEnd;

  const cutoffTime = new Date(expectedShiftEnd.getTime() + graceHours * 60 * 60 * 1000);

  return {
    schedule,
    expectedShiftEnd,
    cutoffTime,
    graceHours,
    isOverdue: (refTime: Date = new Date()) => refTime.getTime() >= cutoffTime.getTime(),
  };
}

/**
 * Automatically closes an open attendance record strictly at its scheduled end time,
 * terminating any active breaks, computing hoursWorked, and setting status to COMPLETED
 * (preserving LATE if applicable), with the canonical AUTO_CHECKOUT_SCHEDULE_NOTE.
 */
export async function autoCloseAttendanceRecord(
  record: {
    id: string;
    employeeId: string;
    date: Date;
    checkIn: Date | null;
    shiftType?: string | null;
    status: string;
    breakMinutes?: number | null;
    notes?: string | null;
    breaks?: Array<{ id: string; startTime: Date; endTime: Date | null }>;
    employee?: { departmentId: string | null } | null;
  },
  schedule?: ShiftScheduleWindow
): Promise<any> {
  await ensureAttendanceSettingColumns();
  const checkInTime = record.checkIn ? new Date(record.checkIn) : new Date(record.date);

  const resolvedSchedule = schedule ?? await getEmployeeShiftSchedule({
    employeeId: record.employeeId,
    date: record.date,
    checkIn: checkInTime,
    shiftType: record.shiftType,
  });

  const expectedShiftEnd = resolvedSchedule.isRestDay
    ? new Date(checkInTime.getTime() + 8 * 3600 * 1000)
    : resolvedSchedule.scheduledEnd;

  const checkOutTime = expectedShiftEnd.getTime() > checkInTime.getTime()
    ? expectedShiftEnd
    : checkInTime;

  // Fetch breaks if not included in the record
  let breaks = record.breaks;
  if (!breaks) {
    breaks = await prisma.attendanceBreak.findMany({
      where: { attendanceId: record.id },
    });
  }

  // Close any active/unclosed breaks and calculate total break minutes
  let finalBreakMinutes = record.breakMinutes || 0;
  for (const b of breaks) {
    if (b.endTime === null) {
      const breakEnd = checkOutTime > b.startTime ? checkOutTime : b.startTime;
      const elapsedBreak = Math.floor((breakEnd.getTime() - b.startTime.getTime()) / 60000);
      finalBreakMinutes += Math.max(0, elapsedBreak);
      await prisma.attendanceBreak.update({
        where: { id: b.id },
        data: { endTime: breakEnd },
      });
    }
  }

  let deptId = record.employee?.departmentId;
  if (!deptId) {
    const emp = await prisma.employee.findUnique({
      where: { id: record.employeeId },
      select: { departmentId: true },
    });
    deptId = emp?.departmentId;
  }
  const setting = deptId
    ? await prisma.attendanceSetting.findUnique({ where: { departmentId: deptId } })
    : null;
  const policy = setting?.missingCheckoutPolicy || 'AUTO_CLOSE_NO_PENALTY';
  const currentNotes = record.notes ? record.notes.trim() : '';

  if (policy === 'FLAG_FOR_HR') {
    const flaggedNotes = currentNotes.includes(FLAGGED_MISSING_CHECKOUT_NOTE)
      ? currentNotes
      : (currentNotes ? `${currentNotes}; ${FLAGGED_MISSING_CHECKOUT_NOTE}` : FLAGGED_MISSING_CHECKOUT_NOTE);
    if (flaggedNotes !== currentNotes) {
      return prisma.attendance.update({
        where: { id: record.id },
        data: { notes: flaggedNotes },
      });
    }
    return record;
  }

  const { excessBreakMinutes, deductibleBreakMinutes } = computeDeductibleBreakMinutes(
    finalBreakMinutes,
    setting,
  );

  // Calculate hours worked strictly up to scheduled end time, minus deductible breaks
  const rawHours = Math.max(0, (checkOutTime.getTime() - checkInTime.getTime()) / (1000 * 60 * 60));
  const scheduledShiftMinutes = Math.max(
    60,
    Math.min(1440, Math.round((resolvedSchedule.scheduledEnd.getTime() - resolvedSchedule.scheduledStart.getTime()) / 60000)),
  );
  const fullWorked = Math.max(0, rawHours - deductibleBreakMinutes / 60);
  const isHalfDay = policy === 'HALF_DAY_DEDUCT';
  const hoursWorked = parseFloat((isHalfDay ? fullWorked / 2 : fullWorked).toFixed(2));
  const earlyLeaveMinutes = isHalfDay ? Math.round(scheduledShiftMinutes / 2) : 0;

  // Resolve final status: preserve LATE arrival if applicable, otherwise COMPLETED
  let finalStatus: AttendanceStatus = AttendanceStatus.COMPLETED;
  if (isHalfDay) {
    finalStatus = (record.status === AttendanceStatus.LATE || (record.status as string) === 'LATE')
      ? AttendanceStatus.LATE_AND_EARLY_LEAVE
      : AttendanceStatus.EARLY_LEAVE;
  } else if (record.status === AttendanceStatus.LATE || (record.status as string) === 'LATE') {
    finalStatus = AttendanceStatus.LATE;
  }

  const noteToAdd = isHalfDay ? AUTO_CHECKOUT_HALF_DAY_NOTE : AUTO_CHECKOUT_SCHEDULE_NOTE;
  const updatedNotes = currentNotes.includes(noteToAdd)
    ? currentNotes
    : (currentNotes ? `${currentNotes}; ${noteToAdd}` : noteToAdd);

  const updatedRecord = await prisma.attendance.update({
    where: { id: record.id },
    data: {
      checkOut: checkOutTime,
      hoursWorked,
      breakMinutes: finalBreakMinutes,
      excessBreakMinutes,
      earlyLeaveMinutes,
      status: finalStatus,
      notes: updatedNotes,
    },
  });

  return updatedRecord;
}

/**
 * Shared helper that checks whether an open attendance record is overdue past its
 * scheduled end plus grace period, and if overdue, automatically closes it strictly
 * at its scheduled end.
 *
 * Used uniformly across active-session, clock-in, clock-out, and the periodic cron runner.
 */
export async function closeIfOverdue(
  record: {
    id: string;
    employeeId: string;
    date: Date;
    checkIn: Date | null;
    shiftType?: string | null;
    status: string;
    breakMinutes?: number | null;
    notes?: string | null;
    breaks?: Array<{ id: string; startTime: Date; endTime: Date | null }>;
    employee?: { departmentId: string | null } | null;
  },
  referenceTime: Date = new Date(),
  options?: { gracePeriodHours?: number; schedule?: ShiftScheduleWindow }
): Promise<{
  isOverdue: boolean;
  closed: boolean;
  schedule: ShiftScheduleWindow;
  record: any;
}> {
  if (!record.checkIn) {
    const dummySchedule = options?.schedule ?? await getEmployeeShiftSchedule({
      employeeId: record.employeeId,
      date: record.date,
      checkIn: null,
      shiftType: record.shiftType,
    });
    return { isOverdue: false, closed: false, schedule: dummySchedule, record };
  }

  const { schedule, isOverdue } = await getShiftCutoffTime(
    {
      employeeId: record.employeeId,
      date: record.date,
      checkIn: record.checkIn,
      shiftType: record.shiftType,
      departmentId: record.employee?.departmentId,
    },
    options?.gracePeriodHours ? { gracePeriodHours: options.gracePeriodHours } : undefined
  );

  if (isOverdue(referenceTime)) {
    const updatedRecord = await autoCloseAttendanceRecord(record, schedule);
    return {
      isOverdue: true,
      closed: Boolean(updatedRecord?.checkOut),
      schedule,
      record: updatedRecord,
    };
  }

  return {
    isOverdue: false,
    closed: false,
    schedule,
    record,
  };
}

/**
 * Checks all active/open attendance records and automatically closes any
 * shifts whose elapsed time exceeds their individual scheduled end time plus
 * the configurable grace period (e.g. 2 hours after expected shift end).
 *
 * Sets the checkOut time strictly to the shift's scheduled end time,
 * ensuring no unapproved overtime is logged for employees who forget to clock out.
 *
 * @returns number of records automatically checked out
 */
export async function runAutoCheckOutCheck(options?: AutoCheckOutOptions): Promise<number> {
  try {
    await ensureAttendanceSettingColumns();
    const openAttendances = await prisma.attendance.findMany({
      where: {
        checkIn: { not: null },
        checkOut: null,
      },
      include: {
        breaks: true,
        employee: {
          select: {
            id: true,
            departmentId: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    if (openAttendances.length === 0) return 0;

    const now = options?.currentTime ?? new Date();
    let closedCount = 0;

    for (const record of openAttendances) {
      try {
        const result = await closeIfOverdue(record, now, options);
        if (result.closed) {
          closedCount++;
          console.log(
            `[auto-checkout] Auto-closed open shift for ${record.employee?.firstName || ''} ${record.employee?.lastName || ''} ` +
            `(ID: ${record.id}, EmpId: ${record.employeeId}) strictly at scheduled end ${result.schedule.scheduledEnd.toISOString()} ` +
            `after grace period expired.`
          );
        }
      } catch (recordError) {
        console.error(`[auto-checkout] Error auto-closing record ${record.id}:`, recordError);
      }
    }

    return closedCount;
  } catch (error) {
    console.error('[auto-checkout] Error in runAutoCheckOutCheck:', error);
    return 0;
  }
}

let cronTask: cron.ScheduledTask | null = null;

export function startAttendanceAutomation(): void {
  // Run an immediate check on startup to clean up overdue shifts left open during server downtime
  runAutoCheckOutCheck()
    .then((count) => {
      if (count > 0) {
        console.log(`[auto-checkout] Startup check: automatically closed ${count} overdue shift(s) based on schedule.`);
      }
    })
    .catch((err) => console.error('[auto-checkout] Startup check error:', err));

  // Run periodic check every 2 minutes
  cronTask = cron.schedule('*/2 * * * *', async () => {
    try {
      const count = await runAutoCheckOutCheck();
      if (count > 0) {
        console.log(`[auto-checkout] Scheduled run: automatically closed ${count} overdue shift(s) based on schedule.`);
      }
    } catch (err) {
      console.error('[auto-checkout] Scheduled task error:', err);
    }
  });

  console.log(
    `⏱️  [auto-checkout] Attendance automation scheduler started (running every 2 minutes with ${DEFAULT_GRACE_PERIOD_HOURS}h shift grace period).`
  );
}
