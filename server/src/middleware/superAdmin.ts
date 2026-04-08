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

  const email = req.user.email?.toLowerCase();
  if (!PLATFORM_ADMIN_EMAILS.includes(email)) {
    return res.status(403).json({
      error: 'Forbidden: platform super-admin privileges required.',
    });
  }

  next();
}
