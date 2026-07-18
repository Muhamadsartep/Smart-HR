import { Request, Response, NextFunction } from 'express';

// ── Shared role-detection helpers ─────────────────────────────────────────────

function getRoleName(req: Request): string {
  return (req.user?.roleName || req.user?.role || '').toUpperCase();
}

/**
 * Returns true for SUPER_ADMIN / ADMIN / TENANT_ADMIN / HR_MANAGER roles
 * and for users flagged as tenant- or platform-admins.
 *
 * HR_MANAGER is elevated to full administrative privileges — they bypass ALL
 * department-level scoping and have unrestricted access to every resource
 * (payroll, shifts, leaves, employee records, etc.) exactly like ADMIN.
 */
export function isStrictAdmin(req: Request): boolean {
  const u = req.user;
  if (!u) return false;
  const r = getRoleName(req);
  return (
    u.isTenantAdmin   === true ||
    u.isPlatformAdmin === true ||
    r === 'ADMIN'       ||
    r === 'SUPER_ADMIN' ||
    r === 'TENANT_ADMIN' ||
    r === 'HR_MANAGER'  ||
    r === 'HR'
  );
}

/**
 * Returns true when the authenticated user is an HR Manager.
 * Kept for backward compatibility — isStrictAdmin() already returns true
 * for HR_MANAGER, so this is now functionally equivalent to isStrictAdmin.
 */
export function isHrManager(req: Request): boolean {
  return isStrictAdmin(req);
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

  return res.status(403).json({
    error: 'Forbidden: this action requires ADMIN or HR_MANAGER privileges.',
  });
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
    return res.status(403).json({
      error: 'Forbidden: this action requires ADMIN or HR_MANAGER privileges.',
    });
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
        error: 'Forbidden: you may only access your own data.',
      });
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

    return res.status(403).json({
      error: `Forbidden: this action requires one of the following roles: ${allowedRoles.join(', ')}`,
    });
  };
}

/**
 * Convenience middleware: passes admins, HR managers, AND department heads.
 * Used on shift / schedule / leave write routes.
 */
export const requireAdminOrDeptHead = requireRole([
  'HR_MANAGER', 'HR', 'DEPT_HEAD', 'DEPARTMENT_HEAD',
]);
