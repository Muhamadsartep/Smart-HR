import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../prisma.js';

// Re-evaluated once at startup from the live env-var.  Any email in this set
// is treated as a platform admin regardless of what the JWT claim says, so
// a token issued before PLATFORM_ADMIN_EMAILS was configured still works.
const PLATFORM_ADMIN_SET = new Set(
  (process.env.PLATFORM_ADMIN_EMAILS || '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean)
);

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
  tenantId: string;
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
}

// ── Extend Express Request so TypeScript knows req.user exists ────────────────
declare global {
  namespace Express {
    interface Request {
      user: AuthUser;
    }
  }
}

// ── Lightweight tenant-active cache (avoids DB hit on every request) ──────────
const tenantActiveCache = new Map<string, { isActive: boolean; expiresAt: number }>();
const CACHE_TTL_MS = 60_000;

async function isTenantActive(tenantId: string): Promise<boolean> {
  const cached = tenantActiveCache.get(tenantId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.isActive;
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { isActive: true },
  });

  const isActive = tenant?.isActive ?? false;
  tenantActiveCache.set(tenantId, { isActive, expiresAt: Date.now() + CACHE_TTL_MS });
  return isActive;
}

export function invalidateTenantCache(tenantId: string) {
  tenantActiveCache.delete(tenantId);
}

/** Cookie name used for the httpOnly JWT. Exported so /logout can clear it. */
export const AUTH_COOKIE_NAME = 'auth_token';

// ── Core auth middleware — verify JWT from cookie, attach req.user ───────────
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = (req as any).cookies?.[AUTH_COOKIE_NAME] as string | undefined;

  if (!token) {
    return res.status(401).json({
      error: 'Not authenticated. Please log in.',
      code: 'NO_SESSION',
    });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET!) as any;

    if (!payload.tenantId && !payload.isPlatformAdmin) {
      return res.status(401).json({
        error: 'Token is missing tenant context. Please log in again.',
      });
    }

    const isPlatformAdmin =
      payload.isPlatformAdmin === true ||
      PLATFORM_ADMIN_SET.has((payload.email ?? '').toLowerCase());

    if (!isPlatformAdmin) {
      const active = await isTenantActive(payload.tenantId);
      if (!active) {
        return res.status(403).json({
          error: 'Your organisation has been suspended. Contact support.',
        });
      }
    }

    req.user = {
      id:              payload.sub,
      tenantId:        payload.tenantId,
      email:           payload.email,
      name:            payload.name,
      roleName:        payload.roleName      ?? '',
      roleId:          payload.roleId        ?? '',
      role:            payload.roleName      ?? '',
      isTenantAdmin:   payload.isTenantAdmin  ?? false,
      isPlatformAdmin,
      departmentId:    payload.departmentId,
      // Unified permission array read from the JWT claim (written at login/me).
      permissions:     payload.permissions    ?? [],
    };

    next();
  } catch (err: any) {
    const message = err?.name === 'TokenExpiredError'
      ? 'Token has expired. Please log in again.'
      : 'Invalid token. Please log in again.';
    return res.status(401).json({ error: message });
  }
}

// ── Guard: only the tenant admin (first user / owner) ────────────────────────
export function requireTenantAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user?.isTenantAdmin) {
    return res.status(403).json({
      error: 'Forbidden: this action requires tenant administrator privileges.',
    });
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
//
// Usage:
//   router.post('/', requirePermission('action:shifts:create'), handler);
//   router.get('/',  requirePermission('page:shifts'),          handler);
export function requirePermission(requiredPermission: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const u = req.user;
    if (!u) return res.status(401).json({ error: 'Not authenticated.' });

    // Rule 1 — SUPER_ADMIN bypasses all permission checks
    const roleName = (u.roleName || u.role || '').toUpperCase();
    if (roleName === 'SUPER_ADMIN') return next();

    // Rule 2 & 3 — tenant/platform admins bypass
    if (u.isTenantAdmin || u.isPlatformAdmin) return next();

    // Rule 4 — explicit permission check
    if (Array.isArray(u.permissions) && u.permissions.includes(requiredPermission)) {
      return next();
    }

    // Rule 5 — deny
    return res.status(403).json({
      error: `Forbidden: '${requiredPermission}' permission required.`,
      code:  'PERMISSION_DENIED',
    });
  };
}
