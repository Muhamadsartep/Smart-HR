/**
 * Jest global setup — runs once before all test suites.
 *
 * Probes the database for the Employee table. If the probe fails (empty DB,
 * no schema migrations applied, or no connection), it sets DB_AVAILABLE=false
 * so api.test.ts can skip every integration test cleanly instead of producing
 * 38 misleading failures.
 */
import { PrismaClient } from '@prisma/client';

export default async function globalSetup(): Promise<void> {
  const prisma = new PrismaClient({ log: [] });
  try {
    // A lightweight existence check — throws P2021 when the table is missing.
    await prisma.$queryRawUnsafe(
      `SELECT 1 FROM "Employee" LIMIT 1`
    );
    process.env.DB_AVAILABLE = 'true';
  } catch {
    process.env.DB_AVAILABLE = 'false';
    // eslint-disable-next-line no-console
    console.warn(
      '\n⚠️  Database not available (table "Employee" not found).' +
      '\n   Integration tests in api.test.ts will be skipped.\n'
    );
  } finally {
    await prisma.$disconnect();
  }
}
