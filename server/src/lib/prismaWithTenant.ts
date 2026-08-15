/**
 * Single-tenant stub.
 *
 * createTenantPrisma now simply returns the global prisma client unchanged.
 * The multi-tenant query extension has been removed; all tenant-scoping
 * middleware and per-request client creation has been neutralized.
 *
 * Kept as a re-export so existing route imports compile without changes.
 */
import prisma from '../prisma.js';

export function createTenantPrisma(_tenantId?: string) {
  return prisma;
}

export type TenantPrisma = typeof prisma;
