/**
 * Verify that a rest-day shift is paid as 100% overtime.
 *
 * Runs the real payroll aggregation over one day's attendance and reports, per
 * employee, how many of the hours worked reached the overtime pool. On a rest
 * day the answer must be all of them — the 8-hour threshold belongs to a
 * scheduled shift, and a day off schedules nothing.
 *
 * Usage:
 *   npx tsx scripts/verify-rest-day-overtime.ts
 *   npx tsx scripts/verify-rest-day-overtime.ts --date=2026-09-03
 */
import prisma from '../src/prisma.js';
import {
  summarizeAttendanceForPayroll,
  attendanceRulesFromSetting,
  resolveTemplateWindow,
  type PeriodAttendanceRow,
  type ShiftTemplateTimes,
} from '../src/businessLogic.js';
import { ensureAttendanceSettingColumns } from '../src/lib/ensureAttendanceSettings.js';

function parseArgs() {
  const dateArg = process.argv.slice(2).find(a => a.startsWith('--date='))?.slice('--date='.length);
  const dateStr = dateArg ?? new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`--date must be YYYY-MM-DD, got "${dateStr}"`);
  }
  return { dateStr };
}

const hhmm = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(d);

async function main() {
  const { dateStr } = parseArgs();
  await ensureAttendanceSettingColumns();

  const day = new Date(`${dateStr}T00:00:00.000Z`);
  const dayEnd = new Date(day.getTime() + 24 * 60 * 60 * 1000);

  const records = await prisma.attendance.findMany({
    where: { date: { gte: day, lt: dayEnd }, checkIn: { not: null } },
    include: { employee: { select: { firstName: true, lastName: true, departmentId: true } } },
    orderBy: { checkIn: 'asc' },
  });

  const templateRows = await prisma.shiftTemplate.findMany();
  const templatesByName: Record<string, ShiftTemplateTimes> = {};
  for (const t of templateRows) templatesByName[t.name] = { startTime: t.startTime, endTime: t.endTime };

  console.log(`${dateStr}: verifying ${records.length} record(s) with a check-in\n`);

  let restDayCount = 0;
  let failures = 0;

  for (const record of records) {
    if (!record.checkIn) continue;
    const name = `${record.employee.firstName} ${record.employee.lastName}`;

    const shift = await prisma.shift.findFirst({
      where: { employeeId: record.employeeId, date: { gte: day, lt: dayEnd } },
      select: { date: true, type: true },
    });
    const setting = record.employee.departmentId
      ? await prisma.attendanceSetting.findUnique({ where: { departmentId: record.employee.departmentId } })
      : null;
    const rules = attendanceRulesFromSetting(setting);

    const window = resolveTemplateWindow(
      shift ? templatesByName[shift.type] : undefined,
      shift?.type,
    );
    const isRestDay = record.status === 'OVERTIME' || window.kind === 'rest';
    if (!isRestDay) {
      console.log(`  --   ${name} — ${shift?.type ?? 'no roster'}, status ${record.status}: scheduled day, skipped`);
      continue;
    }
    restDayCount++;

    // Still on shift: project the clock-out to now so the rule is exercised
    // against a real duration rather than a null.
    const projected = record.hoursWorked == null || Number(record.hoursWorked) === 0;
    const checkOut = record.checkOut ?? new Date();
    const hours = projected
      ? Math.max(0, (checkOut.getTime() - record.checkIn.getTime()) / 3_600_000 - record.breakMinutes / 60)
      : Number(record.hoursWorked);

    const row: PeriodAttendanceRow = {
      date: record.date,
      hoursWorked: parseFloat(hours.toFixed(2)),
      shiftType: record.shiftType,
      lateMinutes: record.lateMinutes,
      checkIn: record.checkIn,
      checkOut: record.checkOut,
      breakMinutes: record.breakMinutes,
      status: record.status,
    };

    const summary = summarizeAttendanceForPayroll({
      attendances: [row],
      shifts: shift ? [shift] : [],
      templatesByName,
      overtimeThreshold: rules.overtimeThreshold,
      overtimeRulesEnabled: rules.overtimeRulesEnabled,
      graceMinutes: rules.graceMinutes,
      lateDeductionsEnabled: rules.lateDeductionsEnabled,
      earlyLeavePenaltiesEnabled: rules.earlyLeavePenaltiesEnabled,
      fridayRestDayExclusion: rules.fridayRestDayExclusion,
    });

    const worked = Number(row.hoursWorked);
    const credited = summary.overtimeHours;
    const oldRule = Math.max(0, worked - rules.overtimeThreshold);
    const ok =
      Math.abs(credited - worked) < 0.011 &&
      summary.totalPenalizableLateMinutes === 0 &&
      // Outside the expected-work baseline, so it is neither presence nor absence.
      summary.uniqueAttendanceDays === 0 &&
      summary.restDayKeys.length === 1;

    if (!ok) failures++;
    console.log(
      `  ${ok ? 'PASS' : 'FAIL'} ${name} — ${shift?.type ?? 'no roster'}, in ${hhmm(record.checkIn)}` +
      `${projected ? ` (still on shift, projected to ${hhmm(checkOut)})` : ''}\n` +
      `       worked ${worked.toFixed(2)}h → overtime ${credited.toFixed(2)}h` +
      ` (old ${rules.overtimeThreshold}h-threshold rule would credit ${oldRule.toFixed(2)}h)\n` +
      `       late billed ${summary.totalPenalizableLateMinutes} min, early leave ${summary.totalEarlyLeaveMinutes} min,` +
      ` outside expected days (no absence booked)`,
    );
  }

  console.log(
    `\n${restDayCount} rest-day record(s) checked, ${failures} failure(s).` +
    (failures === 0 && restDayCount > 0 ? ' Full shift duration is credited as overtime.' : ''),
  );
  if (failures > 0) process.exitCode = 1;
}

main()
  .catch(err => { console.error(err); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
