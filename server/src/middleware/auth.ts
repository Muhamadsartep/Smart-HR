import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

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

// ── Core auth middleware — verify JWT, attach req.user ────────────────────────
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;

  if (!auth?.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Missing or invalid Authorization header. Expected: Bearer <token>',
    });
  }

  try {
    const payload = jwt.verify(auth.slice(7), JWT_SECRET!) as any;

    if (!payload.tenantId) {
      return res.status(401).json({
        error: 'Token is missing tenant context. Please log in again.',
      });
    }

    req.user = {
      id:            payload.sub,
      tenantId:      payload.tenantId,
      email:         payload.email,
      name:          payload.name,
      roleName:      payload.roleName  ?? '',
      roleId:        payload.roleId    ?? '',
      isTenantAdmin: payload.isTenantAdmin ?? false,
      departmentId:  payload.departmentId,
      allowedPages:  payload.allowedPages  ?? [],
      permissions:   payload.permissions  ?? [],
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
