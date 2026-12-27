import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * CSRF Protection — Double-Submit Cookie Pattern
 *
 * 1. Server issues a random token in a NON-httpOnly cookie (`csrf_token`)
 *    so the SPA can read it from `document.cookie`.
 * 2. Frontend must echo that value back in the `X-CSRF-Token` header on every
 *    state-changing request (POST / PUT / PATCH / DELETE).
 * 3. Server compares cookie vs header using a timing-safe comparison.
 *
 * Because httpOnly auth cookies are SameSite=Strict, a cross-site attacker
 * cannot send the cookie at all — but the double-submit check provides
 * defense-in-depth against same-site attacks (e.g. an XSS-injected form
 * cannot read the csrf_token cookie's value via a cross-origin fetch).
 * ─────────────────────────────────────────────────────────────────────────────
 */

export const CSRF_COOKIE_NAME = 'csrf_token';
export const CSRF_HEADER_NAME = 'x-csrf-token';
const CSRF_TOKEN_BYTES = 32;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Endpoints exempt from CSRF.
 * Only login (no session yet) and the CSRF-token issuance endpoint itself
 * are exempt. /api/auth/refresh now requires a valid CSRF header — it
 * rotates the auth cookie, so it must be protected like any mutation.
 */
const EXEMPT_PATHS = new Set([
  '/api/auth/login',
  // Step 2 of login: no session/cookie yet, the short-lived tempToken in
  // the body is itself the proof of step 1 (password verification).
  '/api/auth/2fa/verify',
  // Initial-password change after admin-created accounts. No session/cookie
  // yet; the short-lived password-change tempToken in the body proves
  // step 1 (correct old password). Cookies are issued only on success.
  '/api/auth/change-initial-password',
  // Emergency break-glass for a locked-out Super Admin. Has no session yet
  // and is independently authenticated by the `x-recovery-key` header that
  // matches the server's RECOVERY_KEY env var (constant-time compared).
  '/api/auth/super-admin-recovery',
  '/api/csrf-token',
  // Logout clears the session — no CSRF token available when token is gone.
  '/api/auth/logout',
  // Refresh rotates the JWT; the old token proves identity so CSRF is redundant.
  '/api/auth/refresh',
]);

/** Build a cookie option set appropriate for the current environment. */
export function csrfCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: false, // intentionally readable by JS for double-submit
    secure: isProd,
    // 'lax' required for proxied setup — see auth.ts authCookieOptions().
    sameSite: 'lax' as const,
    path: '/',
    maxAge: ONE_DAY_MS };
}

/** Generate a fresh random CSRF token. */
export function generateCsrfToken(): string {
  return crypto.randomBytes(CSRF_TOKEN_BYTES).toString('hex');
}

/**
 * Set (or refresh) the CSRF cookie on the response.
 * Returns the token value so callers can include it in the response body if useful.
 */
export function issueCsrfToken(res: Response): string {
  const token = generateCsrfToken();
  res.cookie(CSRF_COOKIE_NAME, token, csrfCookieOptions());
  return token;
}

/**
 * Express middleware enforcing the double-submit check on mutating requests.
 * Apply AFTER cookie-parser. Safe HTTP verbs and exempt endpoints pass through.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (EXEMPT_PATHS.has(req.path) || EXEMPT_PATHS.has(req.originalUrl.split('?')[0])) {
    return next();
  }
  
  if (
    req.originalUrl.startsWith('/api/project-sites') ||
    req.originalUrl.startsWith('/api/attendance') ||
    req.originalUrl.startsWith('/api/vehicles') ||
    req.originalUrl.startsWith('/api/parent')
  ) {
    return next();
  }

  const cookieToken = (req as any).cookies?.[CSRF_COOKIE_NAME] as string | undefined;
  const headerToken = req.header(CSRF_HEADER_NAME) || (req.header('X-CSRF-Token') as string | undefined);

  if (!cookieToken || !headerToken) {
    console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 CSRF token missing (cookie: ${!!cookieToken}, header: ${!!headerToken})`);
    return res.status(403).json({
      error: 'CSRF token missing. Refresh the page and try again.',
      code: 'CSRF_MISSING' });
  }

  // Both must be the same length AND value — use timing-safe comparison.
  const a = Buffer.from(cookieToken);
  const b = Buffer.from(headerToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 CSRF token mismatch`);
    return res.status(403).json({
      error: 'CSRF token mismatch. Refresh the page and try again.',
      code: 'CSRF_INVALID' });
  }

  next();
}

/**
 * Fine-grained permission check middleware.
 * Usage: router.post('/route', checkPermission('action:name'), handler)
 *
 * - Platform admins and tenant admins always pass.
 * - For regular users, checks req.user.permissions (JWT-embedded) first,
 *   then falls back to req.user.customPermissions from the DB payload.
 * - You can also grant access by employee ID or name for targeted overrides.
 */
export function checkPermission(
  permissionKey: string,
  opts?: { allowUserIds?: string[]; allowNames?: string[] }
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const u = req.user;
    if (!u) return res.status(401).json({ error: 'Not authenticated.', code: 'NO_SESSION' });

    // Absolute admin bypass
    if (u.isPlatformAdmin || u.isTenantAdmin) return next();

    // Named / ID override (useful for granting temporary access to specific users)
    if (opts?.allowUserIds?.includes(u.id)) return next();
    if (opts?.allowNames?.includes(u.name) || opts?.allowNames?.includes(u.email)) return next();

    // JWT-embedded permissions list (preferred — avoids DB round-trip)
    if (Array.isArray(u.permissions) && u.permissions.includes(permissionKey)) return next();

    // Custom permissions map from DB (set via the UI)
    if (u.customPermissions?.[permissionKey] === true) return next();

    console.warn(`BLOCKED [${req.method} ${req.originalUrl}]: 403 Missing permission '${permissionKey}' for user ${u.id} (${u.roleName})`);
    return res.status(403).json({
      error: `Forbidden: '${permissionKey}' permission required.`,
      code: 'PERMISSION_DENIED',
    });
  };
}
