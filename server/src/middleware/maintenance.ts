import { Request, Response, NextFunction } from 'express';
import prisma from '../prisma.js';

// In-memory cache of the maintenance flag so the kill-switch can run on the
// hot path without a DB round-trip per request. Refreshed every 5s, plus
// invalidated immediately whenever the toggle endpoint mutates the row.
let cached = { value: false, expiresAt: 0 };
const TTL_MS = 5_000;

async function readFlag(): Promise<boolean> {
  const row = await prisma.systemSettings.findUnique({ where: { id: 'global' } });
  return row?.isMaintenanceMode === true;
}

export async function getMaintenanceMode(): Promise<boolean> {
  const now = Date.now();
  if (now < cached.expiresAt) return cached.value;
  try {
    const v = await readFlag();
    cached = { value: v, expiresAt: now + TTL_MS };
    return v;
  } catch {
    // If the DB is briefly unreachable, fall back to the last known value
    // rather than blocking traffic — fail-open is the safer default for
    // maintenance state (the worst case is a stale "open" for a few seconds).
    return cached.value;
  }
}

/** Force the cache to refresh on the next read. Call after a toggle write. */
export function invalidateMaintenanceCache() {
  cached = { value: cached.value, expiresAt: 0 };
}

/**
 * Paths that MUST keep working when maintenance mode is on, otherwise the
 * Super Admin would lock themselves out and have no way back in.
 *
 *   - /api/auth/login                    → can sign in as super admin
 *   - /api/auth/2fa/verify               → step 2 of login
 *   - /api/auth/change-initial-password  → step 2 of login (forced rotate)
 *   - /api/auth/super-admin-recovery     → break-glass key recovery
 *   - /api/auth/me                       → frontend "am I logged in?" probe
 *   - /api/auth/logout                   → must still be able to sign out
 *   - /api/csrf-token                    → frontend bootstrap
 *   - /api/system/maintenance            → the toggle itself (read + write)
 */
const EXEMPT_PREFIXES = [
  '/api/auth/login',
  '/api/auth/2fa/verify',
  '/api/auth/change-initial-password',
  '/api/auth/super-admin-recovery',
  '/api/auth/me',
  '/api/auth/logout',
  '/api/csrf-token',
  '/api/system/maintenance',
];

function isExempt(p: string): boolean {
  return EXEMPT_PREFIXES.some(prefix => p === prefix || p.startsWith(prefix + '/'));
}

/**
 * Global kill-switch middleware. Returns 503 + `{ maintenance: true }` for
 * every API request when maintenance mode is on, EXCEPT exempt routes
 * (login, recovery, the toggle itself, and the public maintenance read).
 *
 * Note: this middleware runs BEFORE `requireAuth`, so we cannot inspect
 * `req.user` here. That's intentional — the kill switch is meant to be a
 * "freeze EVERYONE" button. Super admins keep access by signing into the
 * dedicated /super-admin portal; the login + toggle endpoints are exempt
 * so they can never lock themselves out.
 */
export async function maintenanceGuard(req: Request, res: Response, next: NextFunction) {
  const path = req.path.startsWith('/api') ? req.path : '/api' + req.path;

  if (isExempt(path)) return next();

  const on = await getMaintenanceMode();
  if (!on) return next();

  return res.status(503).json({
    maintenance: true,
    error: 'System is under maintenance',
  });
}
