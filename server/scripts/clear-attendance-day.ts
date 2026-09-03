/**
 * Delete every `Attendance` record for a single day so the check-in flow can be
 * re-tested from a clean slate. Employees, shift templates and rosters are left
 * untouched — only the punch records for that one day go.
 *
 * Attached `AttendanceBreak` rows cascade on delete, so they need no handling.
 *
 * Usage:
 *   npx tsx scripts/clear-attendance-day.ts                    # today, dry run
 *   npx tsx scripts/clear-attendance-day.ts --apply            # today, delete
 *   npx tsx scripts/clear-attendance-day.ts --date=2026-09-03 --apply
 */
import prisma from '../src/prisma.js';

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

function fmtTime(value: Date | null): string {
  if (!value) return '—';
  return value.toLocaleTimeString('en-GB', { timeZone: 'Asia/Baghdad', hour12: false });
}

async function main() {
  const { apply, dateStr } = parseArgs();

  const day = new Date(`${dateStr}T00:00:00.000Z`);
  const dayEnd = new Date(day.getTime() + 24 * 60 * 60 * 1000);
  const where = { date: { gte: day, lt: dayEnd } };

  const records = await prisma.attendance.findMany({
    where,
    include: {
      employee: { select: { employeeId: true, firstName: true, lastName: true } },
      _count: { select: { breaks: true } },
    },
    orderBy: { checkIn: 'asc' },
  });

  console.log(`\nAttendance records on ${dateStr}: ${records.length}`);
  if (records.length === 0) {
    console.log('Nothing to delete — the day is already clear.\n');
    return;
  }

  const breakCount = records.reduce((sum, r) => sum + r._count.breaks, 0);
  console.log(`Attached breaks (cascade-deleted): ${breakCount}\n`);

  for (const r of records) {
    const who = `${r.employee.employeeId} ${r.employee.firstName} ${r.employee.lastName}`;
    const flags = [r.isOfflineRecord ? 'offline' : null].filter(Boolean).join(' ');
    console.log(
      `  ${who.padEnd(34)} ${r.status.padEnd(11)} ` +
      `in ${fmtTime(r.checkIn)}  out ${fmtTime(r.checkOut)}  ` +
      `late ${String(r.lateMinutes).padStart(3)}m ${flags}`
    );
  }

  if (!apply) {
    console.log(`\nDRY RUN — nothing deleted. Re-run with --apply to delete these ${records.length} records.\n`);
    return;
  }

  const result = await prisma.attendance.deleteMany({ where });
  const remaining = await prisma.attendance.count({ where });

  console.log(`\nDeleted ${result.count} attendance record(s) for ${dateStr}.`);
  console.log(`Remaining for ${dateStr}: ${remaining}`);

  const [employees, templates] = await Promise.all([
    prisma.employee.count(),
    prisma.shiftTemplate.count(),
  ]);
  console.log(`Untouched: ${employees} employees, ${templates} shift templates.\n`);
}

main()
  .catch(err => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
