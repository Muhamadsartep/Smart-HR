/**
 * Database plumbing shared by globalSetup and globalTeardown.
 *
 * Jest runs both hooks as CommonJS outside the module mapper, so this file
 * builds its own Prisma client rather than importing the app's ESM singleton,
 * and imports siblings without a `.js` suffix.
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
// @ts-ignore
import { FIXTURE } from './fixtureNames';

export function fixtureClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString:
      process.env.DATABASE_URL || 'postgresql://postgres:123456@localhost:5432/erp_db',
  });
  return new PrismaClient({ adapter, log: [] });
}

/**
 * Delete every row the suite owns, child-first.
 *
 * Runs at setup as well as teardown: a run killed mid-flight leaves the
 * fixture behind, and the next run must not trip over the unique email.
 */
export async function removeFixture(prisma: PrismaClient): Promise<void> {
  const employee = await prisma.employee.findUnique({
    where: { email: FIXTURE.email },
    select: { id: true },
  });

  if (employee) {
    await prisma.payroll.deleteMany({ where: { employeeId: employee.id } });
    await prisma.attendance.deleteMany({ where: { employeeId: employee.id } });
    await prisma.shift.deleteMany({ where: { employeeId: employee.id } });
    await prisma.employee.delete({ where: { id: employee.id } });
  }

  await prisma.projectSite.deleteMany({ where: { name: FIXTURE.siteName } });
  await prisma.shiftTemplate.deleteMany({
    where: { name: { in: [FIXTURE.shiftTemplate, FIXTURE.offTemplate] } },
  });
  await prisma.role.deleteMany({ where: { name: FIXTURE.roleName } });
}
