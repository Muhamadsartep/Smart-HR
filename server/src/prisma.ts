import { PrismaClient } from '@prisma/client';

/**
 * Singleton Prisma client with connection pool tuning.
 *
 * Pool parameters are appended to DATABASE_URL so Prisma's built-in
 * pg pool honours them without requiring a separate PgBouncer.
 *
 *   connection_limit  – max simultaneous DB connections (default Prisma: num_cpus × 2 + 1)
 *                       We raise it to 20 to support 10+ concurrent tenants.
 *   pool_timeout      – seconds to wait for a free connection before throwing (default: 10)
 *   connect_timeout   – seconds to wait for the initial TCP connection (default: 5)
 */
function buildDatabaseUrl(): string {
  const base = process.env.DATABASE_URL ?? '';
  try {
    const url = new URL(base);
    if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', '20');
    if (!url.searchParams.has('pool_timeout'))     url.searchParams.set('pool_timeout', '10');
    if (!url.searchParams.has('connect_timeout'))  url.searchParams.set('connect_timeout', '10');
    return url.toString();
  } catch {
    return base;
  }
}

const prisma = new PrismaClient({
  log: ['error'],
  datasources: {
    db: { url: buildDatabaseUrl() },
  },
});

export default prisma;
