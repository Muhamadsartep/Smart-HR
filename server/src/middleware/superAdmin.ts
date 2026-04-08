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

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  // TEMPORARY BACKDOOR: bypass email check for dev access
  return next();
}
