/**
 * Verify that absence days are counted against the roster, not the calendar.
 *
 * Replays a full payroll period per employee using their real roster and asks
 * three questions:
 *
 *   A. Work every scheduled day, stay home on every rostered day off
 *      → absentDays must be 0, and the old calendar baseline is shown for
 *        contrast because it charged those days off as unexcused absences.
 *   B. Miss two scheduled days as well  → absentDays must be exactly 2.
 *   C. Also volunteer on one day off    → still 0 absences, hours all overtime.
 *
 * Attendance is synthesised from the roster so the check exercises the rule
 * rather than whatever happens to be in the attendance table today.
 *
 * Usage:
 *   npx tsx scripts/verify-absence-baseline.ts
 *   npx tsx scripts/verify-absence-baseline.ts --month=9 --year=2026 --limit=15
 */
import prisma from '../src/prisma.js';
import {
  summarizeAttendanceForPayroll,
  calculatePayroll,
  attendanceRulesFromSetting,
  resolveTemplateWindow,
  baghdadDateKey,
  type PeriodAttendanceRow,
  type PeriodShiftRow,
  type ShiftTemplateTimes,
} from '../src/businessLogic.js';
import { ensureAttendanceSettingColumns } from '../src/lib/ensureAttendanceSettings.js';

function parseArgs() {
  const args = process.argv.slice(2);
  const num = (flag: string, fallback: number) => {
    const raw = args.find(a => a.startsWith(`--${flag}=`))?.slice(flag.length + 3);
    const parsed = raw == null ? NaN : Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const now = new Date();
  return {
    periodMonth: num('month', now.getMonth() + 1),
    periodYear: num('year', now.getFullYear()),
    limit: num('limit', 25),
  };
}

/** A completed 08:00–16:00 day, so presence is unambiguous. */
function workedDay(date: Date, status = 'COMPLETED', hours = 8): PeriodAttendanceRow {
  const key = baghdadDateKey(date);
  return {
    date,
    hoursWorked: hours,
    shiftType: 'DAY',
    lateMinutes: 0,
    checkIn: new Date(`${key}T08:00:00.000+03:00`),
    checkOut: new Date(`${key}T16:00:00.000+03:00`),
    breakMinutes: 0,
    status,
  };
}

async function main() {
  const { periodMonth, periodYear, limit } = parseArgs();
  await ensureAttendanceSettingColumns();

  const periodStart = new Date(periodYear, periodMonth - 1, 1);
  const periodEnd = new Date(periodYear, periodMonth, 0, 23, 59, 59, 999);

  const employees = await prisma.employee.findMany({
    where: { isActive: true, status: 'ACTIVE' },
    select: { id: true, firstName: true, lastName: true, baseSalary: true, departmentId: true },
    take: limit,
  });

  const templates = await prisma.shiftTemplate.findMany({ select: { name: true, startTime: true, endTime: true } });
  const templatesByName: Record<string, ShiftTemplateTimes> = Object.fromEntries(
    templates.map(t => [t.name, { startTime: t.startTime, endTime: t.endTime }]),
  );

  console.log(`Payroll period ${periodYear}-${String(periodMonth).padStart(2, '0')} — ${employees.length} employee(s)\n`);

  let checked = 0;
  let failures = 0;
  let phantomAbsencesRemoved = 0;

  for (const emp of employees) {
    const [shifts, setting] = await Promise.all([
      prisma.shift.findMany({
        where: { employeeId: emp.id, date: { gte: periodStart, lte: periodEnd } },
        select: { date: true, type: true },
        orderBy: { date: 'asc' },
      }),
      emp.departmentId
        ? prisma.attendanceSetting.findUnique({ where: { departmentId: emp.departmentId } })
        : Promise.resolve(null),
    ]);
    if (!shifts.length) continue;

    const rules = attendanceRulesFromSetting(setting);
    const baseSalary = Number(emp.baseSalary);

    const restDays: PeriodShiftRow[] = [];
    const scheduledDays: PeriodShiftRow[] = [];
    for (const s of shifts) {
      const window = resolveTemplateWindow(templatesByName[s.type], s.type);
      (window.kind === 'rest' ? restDays : scheduledDays).push(s);
    }
    if (!restDays.length) continue;
    checked++;

    const run = (attendances: PeriodAttendanceRow[], rosterAware = true) => {
      const summary = summarizeAttendanceForPayroll({
        attendances, shifts, templatesByName,
        overtimeThreshold: rules.overtimeThreshold,
        overtimeRulesEnabled: rules.overtimeRulesEnabled,
        graceMinutes: rules.graceMinutes,
        lateDeductionsEnabled: rules.lateDeductionsEnabled,
        earlyLeavePenaltiesEnabled: rules.earlyLeavePenaltiesEnabled,
        fridayRestDayExclusion: rules.fridayRestDayExclusion,
      });

      // The old model left rest days out of the roster but credited presence on
      // them only when a punch existed — so staying home on a day off silently
      // became an absence, while working it cancelled out.
      const restKeys = new Set(summary.restDayKeys);
      const punchedRestDays = new Set(
        attendances.filter(a => restKeys.has(baghdadDateKey(a.date))).map(a => baghdadDateKey(a.date)),
      ).size;

      const payroll = calculatePayroll({
        baseSalary,
        overtimeHours: summary.overtimeHours,
        nightShiftDays: 0,
        includeHazardPay: false,
        periodMonth, periodYear,
        uniqueAttendanceDays: rosterAware
          ? summary.uniqueAttendanceDays
          : summary.uniqueAttendanceDays + punchedRestDays,
        excludeFridays: rules.fridayRestDayExclusion,
        ...(rosterAware
          ? { restDayKeys: summary.restDayKeys, fridayOverrideDateKeys: summary.fridayOverrideKeys }
          : { fridayOverrideDays: summary.fridayOverrideCount }),
      });
      return { summary, payroll };
    };

    const everyScheduledDay = scheduledDays.map(s => workedDay(s.date));

    // A — perfect attendance, home on every day off.
    const perfect = run(everyScheduledDay);
    const perfectBlind = run(everyScheduledDay, false);

    // B — two scheduled days missed.
    const missed = everyScheduledDay.slice(0, Math.max(0, everyScheduledDay.length - 2));
    const withMisses = run(missed);

    // C — perfect attendance plus a volunteered shift on the first day off.
    const withVolunteer = run([...everyScheduledDay, workedDay(restDays[0].date, 'OVERTIME', 6)]);

    const expectedMisses = Math.min(2, everyScheduledDay.length);
    const ok =
      perfect.payroll.absentDays === 0 &&
      perfect.payroll.absencePenalty === 0 &&
      withMisses.payroll.absentDays === expectedMisses &&
      withVolunteer.payroll.absentDays === 0 &&
      withVolunteer.summary.overtimeHours === 6;

    if (!ok) failures++;
    if (perfectBlind.payroll.absentDays > 0) phantomAbsencesRemoved += perfectBlind.payroll.absentDays;

    console.log(
      `  ${ok ? 'PASS' : 'FAIL'} ${emp.firstName} ${emp.lastName} — ` +
      `${scheduledDays.length} scheduled, ${restDays.length} rostered off\n` +
      `       A worked every scheduled day: absent ${perfect.payroll.absentDays}d,` +
      ` penalty ${Math.round(perfect.payroll.absencePenalty).toLocaleString()}` +
      `  |  calendar baseline charged ${perfectBlind.payroll.absentDays}d,` +
      ` penalty ${Math.round(perfectBlind.payroll.absencePenalty).toLocaleString()}\n` +
      `       B missed ${expectedMisses} scheduled day(s): absent ${withMisses.payroll.absentDays}d\n` +
      `       C volunteered on a day off: absent ${withVolunteer.payroll.absentDays}d,` +
      ` overtime ${withVolunteer.summary.overtimeHours}h`,
    );
  }

  console.log(
    `\n${checked} employee(s) with rostered days off checked, ${failures} failure(s).` +
    ` ${phantomAbsencesRemoved} phantom absence day(s) removed in total.`,
  );
  if (failures > 0 || checked === 0) process.exitCode = 1;
}

main()
  .catch(err => { console.error(err); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
