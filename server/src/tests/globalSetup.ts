/**
 * Jest global setup — runs once before all test suites.
 *
 * Two jobs:
 *
 * 1. Decide whether the integration suites can run at all, and publish the
 *    answer as DB_AVAILABLE. The old probe only asked whether the "Employee"
 *    table existed, which succeeds against a schema-only database and let 36
 *    misleading failures through. Readiness now means the data the suites
 *    actually read is present.
 *
 * 2. Create the account those suites log in as. Credentials are never
 *    hardcoded: the password is random per run, handed to the workers through
 *    the environment, and the account is destroyed in globalTeardown.
 */
import 'dotenv/config';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
// @ts-ignore
import { FIXTURE, FIXTURE_ENV } from './fixtureNames';
// @ts-ignore
import { fixtureClient, removeFixture } from './fixtureDb';

export default async function globalSetup(): Promise<void> {
  const prisma = fixtureClient();
  try {
    // A test account carries tenant-admin rights. Never build one against a
    // production database, whatever DATABASE_URL happens to be pointing at.
    if (process.env.NODE_ENV === 'production') {
      throw new Error('refusing to seed a test account with NODE_ENV=production');
    }

    // Throws P2021 when the schema is missing, returns null when it is bare.
    const department = await prisma.department.findFirst({ select: { id: true } });
    if (!department) throw new Error('no departments — database has no seed data');

    await removeFixture(prisma);

    const password = crypto.randomBytes(24).toString('base64url');
    const role = await prisma.role.create({
      data: { name: FIXTURE.roleName, isTenantAdmin: true, permissions: [] },
      select: { id: true },
    });
    const employee = await prisma.employee.create({
      data: {
        employeeId:   FIXTURE.employeeCode,
        firstName:    'Jest',
        lastName:     'Fixture',
        email:        FIXTURE.email,
        jobTitle:     'Automated test account',
        departmentId: department.id,
        joiningDate:  new Date(),
        roleId:       role.id,
        passwordHash: await bcrypt.hash(password, 10),
        isActive:     true,
      },
      select: { id: true },
    });

    process.env[FIXTURE_ENV.email]      = FIXTURE.email;
    process.env[FIXTURE_ENV.password]   = password;
    process.env[FIXTURE_ENV.employeeId] = employee.id;
    process.env[FIXTURE_ENV.available]  = 'true';
  } catch (err) {
    process.env[FIXTURE_ENV.available] = 'false';
    // eslint-disable-next-line no-console
    console.warn(
      `\n⚠️  Integration tests skipped — ${(err as Error).message}.` +
      '\n   Apply migrations and seed the database to run them.\n',
    );
  } finally {
    await prisma.$disconnect();
  }
}
