---
name: Single-tenant conversion
description: What changed when the app was converted from multi-tenant to single-tenant; what to preserve and what not to re-add.
---

## What was done

- `prismaWithTenant.ts` — `createTenantPrisma()` now simply returns the global `prisma` client. The Prisma query extension that auto-injected `tenantId` was removed. The function signature is kept so all route imports compile unchanged.
- `middleware/auth.ts` — removed `tenantActiveCache`, `isTenantActive`, `invalidateTenantCache`. `requireAuth` no longer checks tenant active status.
- `routes/auth.ts` login — removed `tenantSlug` requirement. Employees are now looked up by email only (single-tenant, no disambiguation needed). The Zod schema still accepts `tenantSlug` as optional for backward-compatible clients but ignores it.
- `lib/cache.ts` — `CacheKeys.*` helpers changed signature to `(_tenantId?: string)` returning fixed strings (`'departments'`, `'roles'`, `'geofence'`).
- All route files — replaced `createTenantPrisma(req.user.tenantId)` with direct `prisma` import; removed `tenantId:` from `findMany` where filters. Kept `tenantId` in: create/upsert data fields (schema still requires it), composite unique index lookups (`tenantId_employeeId_date`, `tenantId_employeeId_periodMonth_periodYear`, etc.), and backup import/export.
- `routes/roles.ts` — removed `getTenantEnabledFeatures` helper and the feature-gate permission-blocking logic.
- `routes/super-admin.ts` — removed `invalidateTenantCache` import and calls.

## What must NOT be reverted

- The Prisma **schema** still has `tenantId` columns on all models — do NOT remove them without a migration.
- Composite unique index names (e.g. `tenantId_employeeId_date`) are schema-generated; the value `req.user.tenantId` must still be supplied in upsert where clauses.
- `tenantId` must stay in `create` data for models where it is a non-nullable DB column (Attendance, Shift, Employee, etc.).

**Why:** The DB schema was left intact; only the routing and middleware layers were stripped. The tenantId column values remain valid for the single existing tenant.

**How to apply:** If a new create/upsert fails with a Prisma type error saying `tenantId` is missing, add `tenantId: req.user.tenantId` to the data object with `as any`.
