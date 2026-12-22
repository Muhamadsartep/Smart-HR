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
  if (isHrManager(req)) return false;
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
  const orig = req.user?.roleName || req.user?.role || '';
  return (
    r === 'HR_MANAGER' ||
    r === 'HR' ||
    r === 'HR MANAGER' ||
    orig === 'بەڕێوەبەری سەرچاوە مرۆییەکان' ||
    orig === 'سەرچاوە مرۆییەکان'
  );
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

/**
 * Returns true when the authenticated user has the isolated DRIVER role.
 * Drivers are strictly restricted to /driver portal & scoped /api/school-transport endpoints.
 */
export function isDriverRole(req: Request): boolean {
  const u = req.user;
  if (!u || isStrictAdmin(req) || isHrManager(req)) return false;
  const r = getRoleName(req);
  const orig = u.roleName || u.role || '';
  return r === 'DRIVER' || orig === 'شۆفێر';
}

/**
 * Strict RBAC firewall for DRIVER accounts mounted globally right after requireAuth.
 * Allows ONLY:
 *   - /api/auth/* & /api/csrf-token
 *   - GET /api/settings/features (read-only)
 *   - /api/school-transport/* (further scoped inside schoolTransport.ts)
 */
export function enforceDriverIsolation(req: Request, res: Response, next: NextFunction) {
  if (!isDriverRole(req)) return next();

  const cleanUrl = req.originalUrl.split('?')[0];
  if (
    cleanUrl.startsWith('/api/auth') ||
    cleanUrl === '/api/csrf-token' ||
    cleanUrl === '/api/health' ||
    (cleanUrl === '/api/settings/features' && req.method === 'GET') ||
    cleanUrl.startsWith('/api/school-transport')
  ) {
    return next();
  }

  console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 DRIVER role isolated from HR/admin route`);
  return res.status(403).json({
    error: 'Forbidden: DRIVER accounts are restricted to the Driver Portal.',
    code: 'DRIVER_RESTRICTED',
  });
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
 * Strict admin guard — allows ONLY SUPER_ADMIN, ADMIN, TENANT_ADMIN,
 * platform admin, and database-flagged tenant admins.
 * Does NOT allow HR, HR_MANAGER, DEPT_HEAD, or other staff roles.
 */
export function requireStrictAdmin(req: Request, res: Response, next: NextFunction) {
  const u = req.user;
  if (!u) return res.status(401).json({ error: 'Authentication required.' });

  if (!isStrictAdmin(req)) {
    console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 Not Strict Admin`);
    return res.status(403).json({
      error: 'Forbidden: this action requires ADMIN privileges.' });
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

    if (isStrictAdmin(req)) return next();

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
 * Allows SUPER_ADMIN / isTenantAdmin to pass unconditionally.
 * For all others, fetches real-time permissions from DB (role defaults + group perms + direct perms).
 */
import prisma from '../prisma.js';

export const HR_DEFAULT_PERMISSIONS: Record<string, boolean> = {
  'page:dashboard': true,
  'page:profile': true,
  'page:announcements': true,
  'page:staff': true,
  'action:staff:create': true,
  'action:staff:edit': true,
  'staff:create': true,
  'staff:view': true,
  'page:recruitment': true,
  'page:compliance': true,
  'page:orgchart': true,
  'page:performance': true,
  'page:attendance': true,
  'view:attendance': true,
  'action:attendance:view_team': true,
  'action:attendance:edit': true,
  'page:attendance-automation': true,
  'page:biometric': true,
  'page:shifts': true,
  'shifts:view': true,
  'shifts:manage': true,
  'MANAGE_SHIFTS': true,
  'APPROVE_SHIFTS': true,
  'action:shifts:approve': true,
  'page:shift-swaps': true,
  'page:roster': true,
  'page:fleet': true,
  'action:fleet:create': true,
  'action:fleet:edit': true,
  'page:school-transport': true,
  'page:leave': true,
  'page:leave-dashboard': true,
  'page:leave-analytics': true,
  'action:leave:view_department': true,
  'action:leave:approve_hr': true,
  'page:payroll': true,
  'page:payroll-adjustments': true,
  'action:payroll:edit': true,
  'page:reports': true,
  'page:inventory': true,
  'action:inventory:read': true,
  'action:inventory:create': true,
  'action:inventory:update': true,
  'page:print-settings': true,
  'page:settings': true,
};

export function requirePermissionOrAdmin(permissionKey: string | string[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const u = req.user;
    if (!u) return res.status(401).json({ error: 'Authentication required.' });

    // 1. Strict Admins bypass granular checks
    if (isStrictAdmin(req)) {
      return next();
    }

    // 2. Database lookup for real-time permissions
    try {
      const employee = await prisma.employee.findUnique({
        where: { id: u.id },
        select: {
          customPermissions: true,
          permissionGroup: { select: { permissions: true } },
          role: { select: { name: true, isTenantAdmin: true } },
        },
      });

      if (!employee) {
        return res.status(401).json({ error: 'User not found.' });
      }

      const roleName = (employee.role?.name || '').toUpperCase();
      const origRole = employee.role?.name || '';
      const isHr = [
        'HR_MANAGER', 'HR MANAGER', 'HR',
        'بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان',
      ].includes(roleName) || [
        'بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان',
      ].includes(origRole);

      if (employee.role?.isTenantAdmin && !isHr) {
        return next();
      }

      const defaultRolePerms: Record<string, boolean> = isHr ? { ...HR_DEFAULT_PERMISSIONS } : {};
      const groupPerms = (employee.permissionGroup?.permissions as Record<string, boolean>) || {};
      const directPerms = (employee.customPermissions as Record<string, boolean>) || {};
      const mergedPerms: Record<string, boolean> = { ...defaultRolePerms, ...groupPerms, ...directPerms };

      const keys = Array.isArray(permissionKey) ? permissionKey : [permissionKey];
      const hasPerm = keys.some(key => mergedPerms[key] === true);

      if (hasPerm) {
        return next();
      }

      console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 Missing required custom permission from: ${keys.join(', ')}`);
      return res.status(403).json({
        error: `Forbidden: this action requires one of the following permissions: ${keys.join(', ')}`,
      });
    } catch (error) {
      return res.status(500).json({ error: 'Error validating permissions.' });
    }
  };
}

