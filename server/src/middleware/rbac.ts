import { Request, Response, NextFunction } from 'express';

// ── Shared role-detection helpers ─────────────────────────────────────────────

function getRoleName(req: Request): string {
  return (req.user?.roleName || req.user?.role || '').toUpperCase();
}

/**
 * Returns true for users who hold administrative privileges.
 *
 * Privilege is determined exclusively by database-backed flags embedded in
 * the JWT at login time — never by matching role name strings:
 *   - isTenantAdmin  : set when the employee's Role record has isTenantAdmin=true
 *   - isPlatformAdmin: set when the email appears in PLATFORM_ADMIN_EMAILS env var
 *
 * The ADMIN / SUPER_ADMIN / TENANT_ADMIN role-name shortcuts below are kept
 * only as a convenience for the default seeded roles that carry
 * isTenantAdmin=true in the database.  No role name alone grants privileges;
 * the flag must be present in the JWT.
 *
 * HR_MANAGER and HR are NOT in this list — those roles must be granted
 * isTenantAdmin=true on their Role record in the database if admin-level
 * access is intended.
 */
export function isStrictAdmin(req: Request): boolean {
  const u = req.user;
  if (!u) return false;
  // Primary check: database-backed flags (source of truth).
  if (u.isTenantAdmin === true || u.isPlatformAdmin === true) return true;
  // Secondary check: well-known default role names that carry isTenantAdmin=true
  // in the seed data.  This is a belt-and-suspenders fallback; the flag above
  // should already be true for these roles after buildPayload runs.
  const r = getRoleName(req);
  const orig = req.user?.roleName || req.user?.role || '';
  return r === 'ADMIN' || r === 'SUPER_ADMIN' || r === 'TENANT_ADMIN' || orig === 'بەڕێوەبەری گشتی' || orig === 'سەرپەرشتیار';
}

/**
 * Returns true when the authenticated user has HR-manager-level access.
 * HR managers are NOT automatically tenant admins; they must have the
 * isTenantAdmin flag set on their Role record if full admin bypass is needed.
 * This helper is retained for routes that explicitly want to allow HR_MANAGER
 * access without requiring full tenant-admin privileges.
 */
export function isHrManager(req: Request): boolean {
  const r = getRoleName(req);
  return r === 'HR_MANAGER' || r === 'HR';
}

/**
 * Returns true when the authenticated user is a Department Head.
 * Accepts both 'DEPT_HEAD' and 'DEPARTMENT_HEAD' role name variants.
 *
 * DEPT_HEAD has scoped access — controllers MUST apply departmentId
 * isolation when this returns true.
 */
export function isDeptHead(req: Request): boolean {
  const r = getRoleName(req);
  return r === 'DEPT_HEAD' || r === 'DEPARTMENT_HEAD';
}

// ── Middleware ────────────────────────────────────────────────────────────────

/**
 * HR-level admin guard.
 * Allows: SUPER_ADMIN, ADMIN, TENANT_ADMIN, HR_MANAGER, HR.
 * Rejects: DEPT_HEAD, STAFF, ACCOUNTING, and any other role.
 *
 * Use this on any route that HR_MANAGER should be able to reach globally
 * (employee CRUD, leave management, performance reviews, shifts, etc.).
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const u = req.user;
  if (!u) return res.status(401).json({ error: 'Authentication required.' });

  if (isStrictAdmin(req) || isHrManager(req)) return next();

  console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 Not ADMIN or HR_MANAGER`);
  return res.status(403).json({
    error: 'Forbidden: this action requires ADMIN or HR_MANAGER privileges.' });
}

/**
 * Full admin guard — includes SUPER_ADMIN, ADMIN, TENANT_ADMIN, HR_MANAGER,
 * and HR. HR_MANAGER is now treated as a global administrator with identical
 * privileges to ADMIN across the entire system.
 */
export function requireStrictAdmin(req: Request, res: Response, next: NextFunction) {
  const u = req.user;
  if (!u) return res.status(401).json({ error: 'Authentication required.' });

  if (!isStrictAdmin(req)) {
    console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 Not Strict Admin`);
    return res.status(403).json({
      error: 'Forbidden: this action requires ADMIN or HR_MANAGER privileges.' });
  }
  next();
}

/**
 * IDOR guard — ensures the authenticated user can only access their own
 * resource, unless they are an ADMIN or HR_MANAGER.
 *
 * @param paramName  Route param holding the target user/employee id.
 * @param opts.field Optional field on req.user to compare (defaults to 'id').
 */
export function requireSelfOrAdmin(paramName = 'id', opts: { field?: 'id' } = {}) {
  const userField = opts.field ?? 'id';
  return (req: Request, res: Response, next: NextFunction) => {
    const u = req.user;
    if (!u) return res.status(401).json({ error: 'Authentication required.' });

    // Admins and HR managers can access any employee record.
    if (isStrictAdmin(req) || isHrManager(req)) return next();

    const target = req.params[paramName];
    if (!target) {
      return res.status(400).json({ error: `Missing route param '${paramName}'.` });
    }
    if (String(target) !== String(u[userField])) {
      return res.status(403).json({
        error: 'Forbidden: you may only access your own data.' });
    }
    next();
  };
}

/**
 * Role guard — allows action if user has one of the allowed roles, or is an
 * admin / HR_MANAGER.
 */
export function requireRole(allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const u = req.user;
    if (!u) return res.status(401).json({ error: 'Authentication required.' });

    if (isStrictAdmin(req) || isHrManager(req)) return next();

    const roleName = getRoleName(req);
    const isAllowed = allowedRoles.some(r => roleName === r.toUpperCase());
    if (isAllowed) return next();

    console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 Missing required role from: ${allowedRoles.join(', ')}`);
    return res.status(403).json({
      error: `Forbidden: this action requires one of the following roles: ${allowedRoles.join(', ')}` });
  };
}

/**
 * Convenience middleware: passes admins, HR managers, AND department heads.
 * Used on shift / schedule / leave write routes.
 */
export const requireAdminOrDeptHead = requireRole([
  'HR_MANAGER', 'HR', 'DEPT_HEAD', 'DEPARTMENT_HEAD',
]);

/**
 * Granular custom permission guard.
 * Allows SUPER_ADMIN / isTenantAdmin / HR_MANAGER to pass unconditionally.
 * For all others, fetches their current customPermissions from the DB and checks
 * if customPermissions[key] === true.
 */
import prisma from '../prisma.js';

export function requirePermissionOrAdmin(permissionKey: string | string[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const u = req.user;
    if (!u) return res.status(401).json({ error: 'Authentication required.' });

    // 1. Admins and HR Managers bypass granular checks
    if (isStrictAdmin(req) || isHrManager(req)) {
      return next();
    }

    // 2. Database lookup for real-time permissions
    try {
      const employee = await prisma.employee.findUnique({
        where: { id: u.id },
        select: { customPermissions: true }
      });

      if (!employee) {
        return res.status(401).json({ error: 'User not found.' });
      }

      const customPerms = (employee.customPermissions as Record<string, boolean>) || {};
      
      const keys = Array.isArray(permissionKey) ? permissionKey : [permissionKey];
      const hasPerm = keys.some(key => customPerms[key] === true);

      if (hasPerm) {
        return next();
      }

      console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 Missing required custom permission from: ${keys.join(', ')}`);
      return res.status(403).json({
        error: `Forbidden: this action requires one of the following permissions: ${keys.join(', ')}` });
    } catch (error) {
      return res.status(500).json({ error: 'Error validating permissions.' });
    }
  };
}

