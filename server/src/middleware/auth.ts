import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../prisma';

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
  isTenantAdmin: boolean;
  isPlatformAdmin: boolean;
  departmentId?: string;
  allowedPages: string[];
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

// ── Core auth middleware — verify JWT, attach req.user, enforce tenant active ─
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;

  if (!auth?.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Missing or invalid Authorization header. Expected: Bearer <token>',
    });
  }

  try {
    const payload = jwt.verify(auth.slice(7), JWT_SECRET!) as any;

    if (!payload.tenantId && !payload.isPlatformAdmin) {
      return res.status(401).json({
        error: 'Token is missing tenant context. Please log in again.',
      });
    }

    // Re-evaluate isPlatformAdmin against the live env-var.  A token issued
    // before PLATFORM_ADMIN_EMAILS was configured may carry isPlatformAdmin=false
    // even for a legitimate platform admin — the email check is the tie-breaker.
    const isPlatformAdmin =
      payload.isPlatformAdmin === true ||
      PLATFORM_ADMIN_SET.has((payload.email ?? '').toLowerCase());

    // Platform admins are never blocked by their tenant's active status.
    // They must always be able to access the system to fix suspended tenants.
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
      isTenantAdmin:   payload.isTenantAdmin  ?? false,
      isPlatformAdmin,
      departmentId:    payload.departmentId,
      allowedPages:    payload.allowedPages   ?? [],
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

// ── Guard: check a specific permission key ────────────────────────────────────
export function requirePermission(permission: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.user?.isTenantAdmin) return next();
    if (req.user?.permissions?.includes(permission)) return next();
    return res.status(403).json({
      error: `Forbidden: '${permission}' permission required.`,
    });
  };
}
