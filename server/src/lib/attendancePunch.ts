import prisma from '../prisma.js';
import {
  attendanceRulesFromSetting,
  baghdadWallMinutes,
  calculateAttendance,
  computeDeductibleBreakMinutes,
  graceThresholdMinutes,
  isBaghdadFriday,
  isOffShiftType,
  resolveCombinedAttendanceStatus,
  resolveTemplateWindow,
  rosterDayFilter,
  GraceMode,
  MissingCheckoutPolicy,
  MultiPunchMode,
  OvertimeMode,
} from '../businessLogic.js';
import { ensureAttendanceSettingColumns } from './ensureAttendanceSettings.js';

export type ShiftTemplateRow = { name: string; startTime: string; endTime: string };

export interface ResolvedShiftWindow {
  assignedShift: { type: string } | null;
  template: ShiftTemplateRow | null;
  /** The roster assigns a rest day (OFF). */
  restDayRoster: boolean;
  /** No working window could be read for this day. */
  unscheduled: boolean;
  /** The rostered start/end, in minutes past local midnight. Null when unscheduled or a rest day. */
  startMins: number | null;
  endMins: number | null;
  graceMinutes: number;
  graceMode: GraceMode;
  weekendOverride: boolean;
  excludeFridays: boolean;
  allowedBreakMinutes: number;
  deductExcessBreakOnly: boolean;
  multiPunchMode: MultiPunchMode;
  missingCheckoutPolicy: MissingCheckoutPolicy;
  overtimeMode: OvertimeMode;
}

export async function resolveShiftWindow(employeeId: string, day: Date): Promise<ResolvedShiftWindow> {
  await ensureAttendanceSettingColumns();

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
  const setting = employee?.departmentId
    ? await prisma.attendanceSetting.findUnique({
        where: { departmentId: employee.departmentId },
      })
    : null;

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
    graceMode: rules.graceMode,
    weekendOverride,
    excludeFridays: rules.fridayRestDayExclusion,
    allowedBreakMinutes: rules.allowedBreakMinutes,
    deductExcessBreakOnly: rules.deductExcessBreakOnly,
    multiPunchMode: rules.multiPunchMode,
    missingCheckoutPolicy: rules.missingCheckoutPolicy,
    overtimeMode: rules.overtimeMode,
  };
}

/** Paid time on a rest day: everything between the punches, minus deductible breaks. */
export function overtimeHours(checkIn: Date, checkOut: Date, breakMinutes: number): number {
  const rawHours = (checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60);
  const worked = Math.min(Math.max(0, rawHours - breakMinutes / 60), 24);
  return parseFloat(worked.toFixed(2));
}

export function attendanceShiftType(templateName?: string | null, requested?: string): 'DAY' | 'NIGHT' {
  const name = (templateName || requested || 'DAY').toUpperCase();
  return name.includes('NIGHT') ? 'NIGHT' : 'DAY';
}

export function computeClockInDetails(params: {
  now: Date;
  window: ResolvedShiftWindow;
  requestedShiftType?: string;
  baseNotes?: string[];
}): {
  resolvedShiftType: 'DAY' | 'NIGHT';
  status: 'EARLY' | 'ON_TIME' | 'LATE' | 'OVERTIME';
  lateMinutes: number;
  mergedNotes: string | null;
} {
  const { now, window, requestedShiftType, baseNotes = [] } = params;
  const friday = isBaghdadFriday(now);
  const treatAsWeekendOt = window.excludeFridays && friday && !window.weekendOverride;
  const treatUnscheduledAsOt = window.unscheduled && window.overtimeMode === 'AUTO_FROM_PUNCH';
  const restDay = window.restDayRoster || treatUnscheduledAsOt || (treatAsWeekendOt && window.overtimeMode === 'AUTO_FROM_PUNCH');

  const resolvedShiftType = attendanceShiftType(window.template?.name, requestedShiftType);

  let status: 'EARLY' | 'ON_TIME' | 'LATE' | 'OVERTIME' = 'ON_TIME';
  let lateMinutes = 0;
  const noteParts = [...baseNotes].filter(Boolean);
  if (treatAsWeekendOt) noteParts.push('friday-overtime-override');
  if (window.restDayRoster) noteParts.push('rest-day-overtime');
  if (window.unscheduled) noteParts.push(window.overtimeMode === 'AUTO_FROM_PUNCH' ? 'no-roster-overtime' : 'unscheduled-shift');

  const scheduledStart = restDay ? null : window.startMins;
  if (restDay) {
    status = 'OVERTIME';
    lateMinutes = 0;
  } else if (scheduledStart == null) {
    // Unscheduled weekday under APPROVAL_ONLY: treat as normal shift (no 1.5x auto-overtime).
    status = 'ON_TIME';
    lateMinutes = 0;
  } else {
    const diff = baghdadWallMinutes(now) - scheduledStart;
    lateMinutes = graceThresholdMinutes(diff, window.graceMinutes, window.graceMode);
    if (diff < 0) status = 'EARLY';
    else if (lateMinutes > 0) status = 'LATE';
    else status = 'ON_TIME';
  }

  return {
    resolvedShiftType,
    status,
    lateMinutes,
    mergedNotes: noteParts.join('; ') || null,
  };
}

export async function closeAttendancePunch(params: {
  existing: {
    id: string;
    employeeId: string;
    date: Date;
    checkIn: Date;
    shiftType: string;
    status: string;
    lateMinutes?: number | null;
    breakMinutes: number;
    breaks?: Array<{ id: string; startTime: Date; endTime: Date | null }>;
  };
  now: Date;
  extraUpdateData?: Record<string, unknown>;
}) {
  const { existing, now, extraUpdateData = {} } = params;

  let finalBreakMinutes = existing.breakMinutes || 0;
  const breaks = existing.breaks ?? await prisma.attendanceBreak.findMany({
    where: { attendanceId: existing.id },
  });
  const activeBreak = breaks.find(b => b.endTime === null);
  if (activeBreak) {
    const elapsed = Math.floor((now.getTime() - activeBreak.startTime.getTime()) / 60000);
    finalBreakMinutes += Math.max(0, elapsed);
    await prisma.attendanceBreak.update({
      where: { id: activeBreak.id },
      data: { endTime: now },
    });
  }

  const shiftDate = existing.date;
  const window = await resolveShiftWindow(existing.employeeId, shiftDate);
  const { excessBreakMinutes, deductibleBreakMinutes } = computeDeductibleBreakMinutes(finalBreakMinutes, window);
  const friday = isBaghdadFriday(shiftDate);
  const fridayRestDay = friday && window.excludeFridays && !window.weekendOverride;
  const restDay =
    window.restDayRoster ||
    (window.unscheduled && window.overtimeMode === 'AUTO_FROM_PUNCH') ||
    (fridayRestDay && window.overtimeMode === 'AUTO_FROM_PUNCH');
  const scheduledStart = restDay ? null : window.startMins;
  const preservedLate = existing.lateMinutes ?? 0;

  const closing = restDay
    ? {
        hoursWorked: overtimeHours(existing.checkIn, now, deductibleBreakMinutes),
        status: 'OVERTIME' as const,
        lateMinutes: preservedLate,
        earlyLeaveMinutes: 0,
      }
    : scheduledStart == null
      ? {
          hoursWorked: overtimeHours(existing.checkIn, now, deductibleBreakMinutes),
          status: resolveCombinedAttendanceStatus(preservedLate, 0, existing.status === 'OVERTIME' ? 'ON_TIME' : existing.status),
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
            finalBreakMinutes,
            endMins != null ? Math.floor(endMins / 60) : undefined,
            endMins != null ? endMins % 60 : undefined,
            window.graceMinutes,
            window,
            window.graceMode,
          );
          const earlyLeaveMinutes = calc.earlyLeaveMinutes;
          return {
            hoursWorked: calc.hoursWorked,
            earlyLeaveMinutes,
            lateMinutes: preservedLate,
            status: resolveCombinedAttendanceStatus(preservedLate, earlyLeaveMinutes, existing.status),
          };
        })();

  return prisma.attendance.update({
    where: { id: existing.id },
    data: {
      checkOut: now,
      ...closing,
      breakMinutes: finalBreakMinutes,
      excessBreakMinutes,
      ...extraUpdateData,
    } as any,
  });
}
