/**
 * Recalculate `lateMinutes` / `status` for attendance records that were scored
 * against a placeholder 00:00 shift start.
 *
 * Usage:
 *   npx tsx scripts/recalc-late-minutes.ts            # today, dry run
 *   npx tsx scripts/recalc-late-minutes.ts --apply    # today, write changes
 *   npx tsx scripts/recalc-late-minutes.ts --date=2026-09-03 --apply
 */
import prisma from '../src/prisma.js';
import {
  calculateAttendance,
  attendanceRulesFromSetting,
  resolveTemplateWindow,
  isBaghdadFriday,
  isOffShiftType,
  rosterDayFilter,
} from '../src/businessLogic.js';
import { ensureAttendanceSettingColumns } from '../src/lib/ensureAttendanceSettings.js';

const RECALCULABLE_STATUSES = new Set(['ON_TIME', 'LATE', 'EARLY', 'EARLY_LEAVE', 'LATE_AND_EARLY_LEAVE', 'COMPLETED', 'OVERTIME']);

function parseArgs() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const dateArg = args.find(a => a.startsWith('--date='))?.slice('--date='.length);
  const dateStr = dateArg ?? new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`--date must be YYYY-MM-DD, got "${dateStr}"`);
  }
  return { apply, dateStr };
}

async function main() {
  const { apply, dateStr } = parseArgs();
  await ensureAttendanceSettingColumns();

  const day = new Date(`${dateStr}T00:00:00.000Z`);
  const dayEnd = new Date(day.getTime() + 24 * 60 * 60 * 1000);

  const records = await prisma.attendance.findMany({
    where: { date: { gte: day, lt: dayEnd }, checkIn: { not: null } },
    include: {
      breaks: true,
      employee: { select: { firstName: true, lastName: true, departmentId: true } },
    },
    orderBy: { checkIn: 'asc' },
  });

  console.log(`${dateStr}: ${records.length} attendance record(s) with a check-in`);
  if (!records.length) return;

  const settingCache = new Map<string, Awaited<ReturnType<typeof prisma.attendanceSetting.findUnique>>>();
  const templateCache = new Map<string, Awaited<ReturnType<typeof prisma.shiftTemplate.findUnique>>>();
  let changed = 0;

  for (const record of records) {
    if (!record.checkIn) continue;
    if (!RECALCULABLE_STATUSES.has(record.status)) {
      console.log(`  skip ${record.id} — status ${record.status} is set manually`);
      continue;
    }

    const departmentId = record.employee.departmentId;
    if (departmentId && !settingCache.has(departmentId)) {
      settingCache.set(
        departmentId,
        await prisma.attendanceSetting.findUnique({ where: { departmentId } }),
      );
    }
    const rules = attendanceRulesFromSetting(departmentId ? settingCache.get(departmentId) : null);

    const assignedShift = await prisma.shift.findFirst({
      where: { employeeId: record.employeeId, date: rosterDayFilter(day) },
    });
    if (assignedShift && !templateCache.has(assignedShift.type)) {
      templateCache.set(
        assignedShift.type,
        await prisma.shiftTemplate.findUnique({ where: { name: assignedShift.type } }),
      );
    }
    const template = assignedShift ? templateCache.get(assignedShift.type) : null;

    const window = resolveTemplateWindow(template, assignedShift?.type);

    const weekendOverride = rules.fridayRestDayExclusion
      && isBaghdadFriday(day)
      && !!assignedShift
      && !isOffShiftType(assignedShift.type);
    const fridayRestDay = isBaghdadFriday(day) && rules.fridayRestDayExclusion && !weekendOverride;
    // Matches the live punch path: a day off, or a day with no readable roster
    // window, is overtime. Neither may be scored against an invented start time.
    const restDay = window.kind !== 'window' || fridayRestDay;
    const startMins = window.kind === 'window' ? window.startMins : null;

    let nextLate: number;
    let nextEarly: number;
    let nextStatus: string;
    if (restDay || startMins == null) {
      // Voluntary work on a day off: paid as overtime, never scored for lateness.
      nextLate = 0;
      nextEarly = 0;
      nextStatus = 'OVERTIME';
    } else {
      const endMins = window.kind === 'window' ? window.endMins : null;
      const calc = calculateAttendance(
        record.checkIn,
        record.checkOut,
        record.shiftType as 'DAY' | 'NIGHT',
        Math.floor(startMins / 60),
        startMins % 60,
        record.breakMinutes,
        endMins != null ? Math.floor(endMins / 60) : undefined,
        endMins != null ? endMins % 60 : undefined,
        rules.graceMinutes,
      );
      nextLate = calc.lateMinutes;
      nextEarly = calc.earlyLeaveMinutes;
      nextStatus = calc.status;
    }

    const name = `${record.employee.firstName} ${record.employee.lastName}`;
    const checkInLocal = record.checkIn.toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Baghdad',
      hourCycle: 'h23',
    });
    const shiftLabel = window.kind === 'window'
      ? `${assignedShift?.type} @ ${template?.startTime}`
      : window.kind === 'rest'
        ? `${assignedShift?.type ?? 'rest'} (rest day → overtime)`
        : `${assignedShift?.type ?? 'no roster'} (no window → default ${Math.floor(startMins / 60)}:00)`;

    if (
      nextLate === record.lateMinutes
      && nextEarly === record.earlyLeaveMinutes
      && nextStatus === record.status
    ) {
      console.log(`  ok   ${name} — in ${checkInLocal}, ${shiftLabel}, ${record.lateMinutes} min ${record.status}`);
      continue;
    }

    changed++;
    console.log(
      `  FIX  ${name} — in ${checkInLocal}, ${shiftLabel}: ` +
        `${record.lateMinutes}m/${record.earlyLeaveMinutes}m ${record.status} → ${nextLate}m/${nextEarly}m ${nextStatus}`,
    );

    if (apply) {
      await prisma.attendance.update({
        where: { id: record.id },
        data: { lateMinutes: nextLate, earlyLeaveMinutes: nextEarly, status: nextStatus as any },
      });
    }
  }

  console.log(
    apply
      ? `\nUpdated ${changed} record(s).`
      : `\n${changed} record(s) would change. Re-run with --apply to write them.`,
  );
}

main()
  .catch(e => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
