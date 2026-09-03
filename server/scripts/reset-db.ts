/**
 * reset-db.ts
 *
 * Clears operational HR data so the next module can start from a clean slate.
 * Keeps Tenant, Role, PermissionGroup, Department, SystemSettings, and the
 * main Admin employee(s).
 *
 * Run from the server/ directory:
 *   npx tsx scripts/reset-db.ts
 */

import prisma from '../src/prisma.js';

const ADMIN_EMAILS = ['admin@admin.com', 'admin@gmc.com'];
const ADMIN_ROLE_NAMES = ['SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN'];

async function main() {
  console.log('Starting safe database reset…');

  const admins = await prisma.employee.findMany({
    where: {
      OR: [
        { role: { isTenantAdmin: true } },
        { role: { name: { in: ADMIN_ROLE_NAMES } } },
        { email: { in: ADMIN_EMAILS } },
      ],
    },
    select: { id: true, email: true, firstName: true, lastName: true },
  });

  if (admins.length === 0) {
    throw new Error('Aborting: no admin employee found. Refusing to delete staff.');
  }

  const keepIds = admins.map(a => a.id);
  console.log(`Keeping ${admins.length} admin user(s):`);
  for (const a of admins) {
    console.log(`  - ${a.email} (${a.firstName} ${a.lastName})`);
  }

  const counts: Record<string, number> = {};

  const run = async (label: string, fn: () => Promise<{ count: number }>) => {
    const { count } = await fn();
    counts[label] = count;
    console.log(`  deleted ${count} ${label}`);
  };

  await prisma.$transaction(async (tx) => {
    // Child tables first so FKs do not block the wipe.
    await run('AttendanceBreak', () => tx.attendanceBreak.deleteMany());
    await run('ShiftSwap', () => tx.shiftSwap.deleteMany());
    await run('VehicleAssignment', () => tx.vehicleAssignment.deleteMany());
    await run('VehicleExpense', () => tx.vehicleExpense.deleteMany());
    await run('Payroll', () => tx.payroll.deleteMany());
    await run('Bonus', () => tx.bonus.deleteMany());
    await run('SalaryIncrease', () => tx.salaryIncrease.deleteMany());
    await run('RecurringDeduction', () => tx.recurringDeduction.deleteMany());
    await run('Attendance', () => tx.attendance.deleteMany());
    await run('Leave', () => tx.leave.deleteMany());
    await run('Shift', () => tx.shift.deleteMany());
    await run('Candidate', () => tx.candidate.deleteMany());

    // Remaining employee-owned rows that would block deleting non-admin staff.
    await run('Announcement (non-admin senders)', () =>
      tx.announcement.deleteMany({ where: { senderId: { notIn: keepIds } } }));
    await run('AuditLog (unlinked from non-admins)', () =>
      tx.auditLog.updateMany({ where: { userId: { notIn: keepIds } }, data: { userId: null } }));
    await run('Document (non-admin)', () =>
      tx.document.deleteMany({ where: { employeeId: { notIn: keepIds } } }));
    await run('License (non-admin)', () =>
      tx.license.deleteMany({ where: { employeeId: { notIn: keepIds } } }));
    await run('PerformanceReview (non-admin)', () =>
      tx.performanceReview.deleteMany({ where: { employeeId: { notIn: keepIds } } }));

    await run('Employee (non-admin)', () =>
      tx.employee.deleteMany({ where: { id: { notIn: keepIds } } }));
  }, { timeout: 120_000 });

  const remaining = await prisma.employee.count();
  console.log('\nReset complete.');
  console.log(`Employees remaining: ${remaining}`);
  console.log('Preserved: Tenant, Role, PermissionGroup, Department, SystemSettings.');
}

main()
  .catch((err) => {
    console.error('Reset failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
