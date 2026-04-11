import { Request, Response, NextFunction } from 'express';

const PLATFORM_ADMIN_EMAILS = (process.env.PLATFORM_ADMIN_EMAILS || '')
  .split(',')
  .map(e => e.trim().toLowerCase())
  .filter(Boolean);

if (PLATFORM_ADMIN_EMAILS.length === 0) {
  console.warn(
    '⚠️  PLATFORM_ADMIN_EMAILS is not set. ' +
    'No one will be able to access super-admin endpoints. ' +
    'Set it to a comma-separated list of emails.'
  );
}

/**
 * Re-evaluate whether the caller is a platform admin at request time.
 * We check both the JWT claim (isPlatformAdmin) AND the current
 * PLATFORM_ADMIN_EMAILS env-var so that a stale token issued before the
 * env-var was configured still grants access correctly.
 */
export function isCallerPlatformAdmin(user: any): boolean {
  if (!user) return false;
  if (user.isPlatformAdmin === true) return true;
  return PLATFORM_ADMIN_EMAILS.includes((user.email ?? '').toLowerCase());
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (!isCallerPlatformAdmin(req.user)) {
    return res.status(403).json({ error: 'Platform admin access required.' });
  }
  return next();
}
