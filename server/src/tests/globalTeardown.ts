/**
 * Jest global teardown — destroys the fixture account and every row the
 * suites created. An admin-capable login must not outlive the test run.
 */
import 'dotenv/config';
// @ts-ignore
import { fixtureClient, removeFixture } from './fixtureDb';

export default async function globalTeardown(): Promise<void> {
  const prisma = fixtureClient();
  try {
    await removeFixture(prisma);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(`\n⚠️  Failed to remove test fixtures: ${(err as Error).message}\n`);
  } finally {
    await prisma.$disconnect();
  }
}
