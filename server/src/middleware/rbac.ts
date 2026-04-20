import { Request, Response, NextFunction } from 'express';

/**
 * Strict ADMIN guard.
 * Allows: tenant admins, platform admins, or users whose role name is 'ADMIN'/'SUPER_ADMIN'.
 * Rejects everyone else with 403.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const u = req.user;
  if (!u) return res.status(401).json({ error: 'Authentication required.' });

  const roleName = (u.roleName || '').toUpperCase();
  const isAdmin =
    u.isTenantAdmin === true ||
    u.isPlatformAdmin === true ||
    roleName === 'ADMIN' ||
    roleName === 'SUPER_ADMIN' ||
    roleName === 'TENANT_ADMIN';

  if (!isAdmin) {
    return res.status(403).json({
      error: 'Forbidden: this action requires ADMIN privileges.',
    });
  }
  next();
}

/**
 * IDOR guard — ensures the authenticated user can only access their own resource,
 * unless they are an ADMIN.
 *
 * @param paramName  Route param holding the target user/employee id (e.g. 'id', 'employeeId').
 * @param opts.field Optional field on req.user to compare (defaults to 'id').
 */
export function requireSelfOrAdmin(paramName = 'id', opts: { field?: 'id' } = {}) {
  const userField = opts.field ?? 'id';
  return (req: Request, res: Response, next: NextFunction) => {
    const u = req.user;
    if (!u) return res.status(401).json({ error: 'Authentication required.' });

    const roleName = (u.roleName || '').toUpperCase();
    const isAdmin =
      u.isTenantAdmin === true ||
      u.isPlatformAdmin === true ||
      roleName === 'ADMIN' ||
      roleName === 'SUPER_ADMIN' ||
      roleName === 'TENANT_ADMIN';
    if (isAdmin) return next();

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
