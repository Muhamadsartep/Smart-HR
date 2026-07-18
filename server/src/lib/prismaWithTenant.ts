import prisma from '../prisma.js';

/**
 * Models that carry a tenantId and must be scoped.
 * The Tenant and Role models themselves are excluded — they are platform-level.
 */
const TENANT_SCOPED_MODELS = new Set([
  'Department',
  'Employee',
  'Attendance',
  'Leave',
  'Payroll',
  'Bonus',
  'RecurringDeduction',
  'SalaryIncrease',
  'Candidate',
  'Document',
  'Announcement',
  'Shift',
  'ShiftSwap',
  'ShiftTemplate',
  'PerformanceReview',
  'License',
  'Role',
  'AuditLog',
]);

const WRITE_OPS   = new Set(['update', 'updateMany', 'delete', 'deleteMany']);
const READ_OPS    = new Set(['findMany', 'findFirst', 'findFirstOrThrow', 'count', 'aggregate', 'groupBy']);
const CREATE_OPS  = new Set(['create', 'createMany']);

/**
 * Returns a Prisma extended client that automatically injects
 *   { tenantId }  into every read, write, and create operation
 * for all tenant-scoped models.
 *
 * The extension is lightweight — it reuses the underlying connection
 * pool of the singleton `prisma` instance. Safe to call per-request.
 *
 * Usage in a route:
 *   const db = createTenantPrisma(req.user.tenantId);
 *   const employees = await db.employee.findMany({ where: { isActive: true } });
 *   // ↑ automatically becomes WHERE tenantId = ? AND isActive = true
 */
export function createTenantPrisma(tenantId: string) {
  if (!tenantId) {
    throw new Error(
      'createTenantPrisma called without a tenantId. ' +
      'This is a programmer error — ensure requireAuth middleware runs first.'
    );
  }

  return prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }: any) {

          // ── Skip non-tenant models (Tenant itself, etc.) ──────────────
          if (!TENANT_SCOPED_MODELS.has(model)) {
            return query(args);
          }

          // ── Inject tenantId into SELECT / aggregate operations ─────────
          if (READ_OPS.has(operation)) {
            args = {
              ...args,
              where: { ...(args.where ?? {}), tenantId },
            };
          }

          // ── Inject tenantId into single CREATE ────────────────────────
          if (operation === 'create') {
            args = {
              ...args,
              data: { ...(args.data ?? {}), tenantId },
            };
          }

          // ── Inject tenantId into batch CREATE ─────────────────────────
          if (operation === 'createMany') {
            const rows = Array.isArray(args.data)
              ? args.data.map((row: any) => ({ ...row, tenantId }))
              : { ...(args.data ?? {}), tenantId };
            args = { ...args, data: rows };
          }

          // ── Inject tenantId into WHERE for all mutations ───────────────
          // This prevents one tenant from mutating another tenant's records
          // even if a bug passes the wrong ID.
          if (WRITE_OPS.has(operation)) {
            args = {
              ...args,
              where: { ...(args.where ?? {}), tenantId },
            };
          }

          // ── Upsert: inject into create data only ──────────────────────
          // The `where` for upsert must match the composite unique index
          // (which includes tenantId). Callers must supply tenantId in the
          // where object themselves. We only auto-inject into create.
          if (operation === 'upsert') {
            args = {
              ...args,
              create: { ...(args.create ?? {}), tenantId },
            };
          }

          // ── findUnique safety note ────────────────────────────────────
          // Prisma's findUnique enforces that WHERE must exactly match the
          // unique index — adding tenantId is only safe when it's part of
          // the composite unique. Use findFirst instead of findUnique for
          // lookups that are NOT on a composite unique including tenantId.

          return query(args);
        },
      },
    },
  });
}

// Convenience type export
export type TenantPrisma = ReturnType<typeof createTenantPrisma>;
