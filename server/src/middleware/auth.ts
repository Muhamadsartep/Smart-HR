import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../prisma.js';

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error(
    'FATAL: JWT_SECRET environment variable is not set. ' +
    'The server will not start without a secure secret.'
  );
}

// ── Authenticated user shape attached to every protected request ──────────────
export interface AuthUser {
  id: string;
  
  email: string;
  name: string;
  roleName: string;
  roleId: string;
  role: string;
  isTenantAdmin: boolean;
  isPlatformAdmin: boolean;
  departmentId?: string;
  /** Unified permission set: `page:*` + `action:*` strings. Source of truth. */
  permissions: string[];
  customPermissions: Record<string, boolean>;
  canDriveFleet?: boolean;
}

// ── Extend Express Request so TypeScript knows req.user exists ────────────────
declare global {
  namespace Express {
    interface Request {
      user: AuthUser;
    }
  }
}

/** Cookie name used for the httpOnly JWT. Exported so /logout can clear it. */
export const AUTH_COOKIE_NAME = 'auth_token';

// ── Core auth middleware — verify JWT from cookie, attach req.user ───────────
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  let token = (req as any).cookies?.[AUTH_COOKIE_NAME] as string | undefined;
  
  // Fallback for Capacitor / Native Mobile Apps where cookies are unreliable
  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 401 Missing authentication token`);
    return res.status(401).json({
      error: 'Not authenticated. Please log in.',
      code: 'NO_SESSION' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET!) as any;

    req.user = {
      id:              payload.sub,
      
      email:           payload.email,
      name:            payload.name,
      roleName:        payload.roleName         ?? '',
      roleId:          payload.roleId           ?? '',
      role:            payload.roleName         ?? '',
      isTenantAdmin:   payload.isTenantAdmin    ?? false,
      isPlatformAdmin: payload.isPlatformAdmin   ?? false,
      departmentId:    payload.departmentId,
      permissions:     payload.permissions       ?? [],
      customPermissions: payload.customPermissions ?? {},
      canDriveFleet:   payload.canDriveFleet     ?? false };

    next();
  } catch (err: any) {
    // Clear the invalid token so the client is forced to log out cleanly
    res.clearCookie(AUTH_COOKIE_NAME);
    const message = err?.name === 'TokenExpiredError'
      ? 'Token has expired. Please log in again.'
      : 'Invalid token. Please log in again.';
    console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 401 ${message} (${err?.message})`);
    return res.status(401).json({ error: message, code: 'INVALID_TOKEN' });
  }
}

// ── Guard: only the tenant admin (first user / owner) ────────────────────────
export function requireTenantAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user?.isTenantAdmin) {
    console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 Missing tenant administrator privileges`);
    return res.status(403).json({
      error: 'Forbidden: this action requires tenant administrator privileges.' });
  }
  next();
}

// ── requirePermission — strict string-based permission gate ──────────────────
//
// Rules (first match wins):
//   1. SUPER_ADMIN role        → always bypass (unconditional access)
//   2. isTenantAdmin flag      → bypass (tenant owner)
//   3. isPlatformAdmin flag    → bypass (cross-tenant platform admin)
//   4. permissions includes(p) → pass
//   5. everything else         → 403 Forbidden, no exceptions
export function requirePermission(requiredPermission: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const u = req.user;
    if (!u) return res.status(401).json({ error: 'Not authenticated.' });

    try {
      // Query DB for real-time permissions instead of relying on JWT payload
      const employee = await prisma.employee.findUnique({
        where: { id: u.id },
        select: {
          isActive: true,
          permissions: true,
          customPermissions: true,
          role: { select: { name: true, isTenantAdmin: true } }
        }
      });

      if (!employee || !employee.isActive) {
        return res.status(401).json({ error: 'User is inactive or not found.' });
      }

      // 1. SUPER_ADMIN / ADMIN role -> bypass
      const roleName = (employee.role?.name || '').toUpperCase();
      const originalRoleName = employee.role?.name || '';
      if (
        roleName === 'SUPER_ADMIN' ||
        roleName === 'ADMIN' ||
        roleName === 'SUPER ADMIN' ||
        originalRoleName === 'سەرپەرشتیار' ||
        originalRoleName === 'بەڕێوەبەری گشتی'
      ) {
        return next();
      }

      // 2. Tenant/Platform Admin flag -> bypass
      if (employee.role?.isTenantAdmin || u.isPlatformAdmin) {
        return next();
      }

      // 3. customPermissions object -> pass
      const customPerms = (employee.customPermissions as Record<string, boolean>) || {};
      if (customPerms[requiredPermission] === true) {
        return next();
      }

      // 4. standard permissions array -> pass
      const permissions = (employee.permissions as string[]) || [];
      if (permissions.includes(requiredPermission) || permissions.includes('*') || permissions.includes('all')) {
        return next();
      }

      // 5. Everything else -> 403 Forbidden
      console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 Missing required permission: ${requiredPermission}`);
      return res.status(403).json({
        error: `Forbidden: '${requiredPermission}' permission required.`,
        code:  'PERMISSION_DENIED' });
    } catch (err) {
      console.error('requirePermission db check error:', err);
      return res.status(500).json({ error: 'Internal server error checking permissions.' });
    }
  };
}

