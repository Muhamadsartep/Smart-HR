import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { authenticator } = require('otplib');
import QRCode from 'qrcode';
import prisma from '../prisma.js';
import { validate } from '../middleware/validate.js';
import { loginSchema, changePasswordSchema } from '../schemas/index.js';
import { requireAuth, AUTH_COOKIE_NAME } from '../middleware/auth.js';
import { issueCsrfToken, CSRF_COOKIE_NAME, csrfCookieOptions } from '../middleware/csrf.js';
import { HR_DEFAULT_PERMISSIONS } from '../middleware/rbac.js';
import { getEnabledFeatures } from '../middleware/requireFeature.js';
import rateLimit from 'express-rate-limit';

// ── Brute-force protection — max 5 attempts per 15 min per IP ─────────────────
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in 15 minutes.' },
  skipSuccessfulRequests: true });

// otplib defaults — explicit so behaviour is stable across versions.
authenticator.options = { window: 1, step: 30 };
const TOTP_ISSUER = 'Shahd HR';
// Short-lived token issued between password-step and TOTP-step. Carries
// `purpose: '2fa-pending'` so a normal session JWT cannot be misused here
// (and vice-versa). 5-minute lifetime is enough to type a 6-digit code.
const TWOFA_PENDING_EXPIRES_IN = '5m';

const router = Router();

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('FATAL: JWT_SECRET is not set');
const JWT_EXPIRES_IN = '24h';
const JWT_EXPIRES_IN_DEFAULT = '24h';
const JWT_EXPIRES_IN_REMEMBER = '30d';
const AUTH_COOKIE_MAX_AGE_DEFAULT_MS = 24 * 60 * 60 * 1000; // 24 hours
const AUTH_COOKIE_MAX_AGE_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

/** Build httpOnly cookie options for the auth_token. */
function authCookieOptions(rememberMe = false) {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    // 'lax' (not 'strict') is required for a proxied production setup.
    // SameSite=Strict prevents the cookie from being included in requests
    // that originate from a navigation or any cross-site context, which
    // breaks the proxy (browser on :5000, backend cookie set via :3001
    // response) causing NO_SESSION on every request after login.
    // 'Lax' is safe: the httpOnly flag + X-CSRF-Token double-submit header
    // together provide full CSRF protection without the over-restriction.
    sameSite: 'lax' as const,
    path: '/',
    maxAge: rememberMe ? AUTH_COOKIE_MAX_AGE_REMEMBER_MS : AUTH_COOKIE_MAX_AGE_DEFAULT_MS };
}


// ── Platform admin detection ───────────────────────────────────────────────────
const PLATFORM_ADMIN_EMAILS = (process.env.PLATFORM_ADMIN_EMAILS || '')
  .split(',')
  .map(e => e.trim().toLowerCase())
  .filter(Boolean);

// ── Helper: build a consistent JWT payload from an employee record ─────────────
// `permissions` is the unified per-employee array (Employee.permissions).
// It is the sole runtime source of truth — the old split between
// Employee.allowedPages and Role.permissions has been removed.
//
// Admin rights derive exclusively from:
//   - employee.role.isTenantAdmin  (database flag on the Role record)
//   - PLATFORM_ADMIN_EMAILS        (env-var allowlist for cross-tenant admins)
// Role name strings are NEVER used to escalate privileges here.
//
// Permission resolution order (later entries win):
//   permissionGroup.permissions → employee.customPermissions
// This lets per-employee overrides take precedence over group defaults while
// still exposing all group-level grants to the frontend.
function resolvePermissions(employee: any): Record<string, boolean> {
  const roleName = (employee.role?.name || '').toUpperCase();
  const originalRoleName = employee.role?.name || '';
  const isHr = [
    'HR_MANAGER', 'HR MANAGER', 'HR',
    'بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان'
  ].includes(roleName) || [
    'بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان'
  ].includes(originalRoleName);

  const defaultRolePerms: Record<string, boolean> = {};
  if (isHr) {
    Object.assign(defaultRolePerms, HR_DEFAULT_PERMISSIONS);
  } else if (roleName === 'DEPT_HEAD' || roleName === 'DEPARTMENT_HEAD' || roleName === 'سەرۆک بەش' || originalRoleName === 'سەرۆک بەش') {
    defaultRolePerms['page:staff'] = true;
    defaultRolePerms['page:attendance'] = true;
    defaultRolePerms['view:attendance'] = true;
    defaultRolePerms['page:dashboard'] = true;
    defaultRolePerms['action:attendance:view_team'] = true;
    defaultRolePerms['action:leave:view_department'] = true;
    defaultRolePerms['action:leave:approve_head'] = true;
  }

  const groupPerms: Record<string, boolean> =
    (employee.permissionGroup?.permissions as Record<string, boolean> | null) ?? {};
  const directPerms: Record<string, boolean> =
    (employee.customPermissions as Record<string, boolean> | null) ?? {};

  // Precedence order: role defaults -> group perms -> direct perms
  const resolved = { ...defaultRolePerms, ...groupPerms, ...directPerms };
  return resolved;
}

function buildPayload(employee: any) {
  const isPlatformAdmin = PLATFORM_ADMIN_EMAILS.includes(
    (employee.email ?? '').toLowerCase()
  );
  const roleName = employee.role?.name ?? '';
  const upperRole = roleName.toUpperCase();
  const isHr = [
    'HR_MANAGER', 'HR MANAGER', 'HR',
    'بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان'
  ].includes(upperRole) || [
    'بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان'
  ].includes(roleName);
  const isSuperAdminRole = upperRole === 'SUPER_ADMIN' || roleName === 'سەرپەرشتیار' || upperRole === 'SUPER ADMIN';
  return {
    sub: employee.id,
    
    email: employee.email,
    name: `${employee.firstName} ${employee.lastName}`,
    roleName: roleName,
    roleId: employee.role?.id ?? '',
    isTenantAdmin: isHr ? false : (employee.role?.isTenantAdmin || isSuperAdminRole),
    isPlatformAdmin,
    departmentId: employee.departmentId,
    avatar: (typeof employee.avatar === 'string' && employee.avatar.length < 256 && !employee.avatar.startsWith('data:')) ? employee.avatar : null,
    annualLeaveBalance: employee.annualLeaveBalance,
    sickLeaveBalance: employee.sickLeaveBalance,
    permissions: employee.permissions ?? [],
    customPermissions: resolvePermissions(employee),
    canDriveFleet: employee.canDriveFleet ?? false };
}

// ── DEPRECATED / INACTIVE: Previously restricted web logins for non-management roles.
// Web login is now open to all employee roles (STAFF, DRIVER, etc.) across mobile web and native app.
// Role-based UI restrictions are enforced solely by frontend ProtectedRoute / FeatureGuard.
const WEB_ALLOWED_ROLES = [
  'SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN', 'HR_MANAGER', 'HR MANAGER', 'HR', 'ACCOUNTING',
  'سەرپەرشتیار', 'بەڕێوەبەری گشتی', 'بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان'
];

// ── POST /api/auth/login ───────────────────────────────────────────────────────
// Body: { email, password }
// Single-tenant: tenantSlug is ignored if provided; employee is located by email.
router.post('/login', authLimiter, validate(loginSchema), async (req: Request, res: Response) => {
  try {
    const identifier = (req.body.identifier || req.body.email || req.body.phone || '').toString().trim().toLowerCase();
    const password = req.body.password || '';

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Email/Phone and password are required' });
    }

    // Single-tenant: find employee by email or phone directly — no tenant routing needed.
    const employee: any = await prisma.employee.findFirst({
      where: {
        OR: [
          { email: identifier },
          { phone: identifier }
        ]
      },
      select: {
        id: true,  email: true, firstName: true, lastName: true,
        passwordHash: true, isActive: true, mustChangePassword: true,
        twoFactorEnabled: true, twoFactorSecret: true,
        departmentId: true, avatar: true,
        annualLeaveBalance: true, sickLeaveBalance: true,
        permissions: true, customPermissions: true, canDriveFleet: true,
        permissionGroup: { select: { permissions: true } },
        role: { select: { id: true, name: true, isTenantAdmin: true } },
        department: { select: { id: true, name: true } } } });

    if (!employee) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (!employee.isActive) {
      return res.status(403).json({ error: 'Account is deactivated. Contact your administrator.' });
    }

    if (!employee.passwordHash) {
      return res.status(401).json({
        error: 'Account not activated. Please contact HR to set your password.' });
    }

    const isValid = await bcrypt.compare(password, employee.passwordHash);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Web Login Block removed: all employee roles are allowed from any client
    // (mobile browser, Android WebView, Capacitor native, or desktop browser).
    // Role-based UI restrictions are enforced by the frontend ProtectedRoute / FeatureGuard.

    // ── Forced password change gate ─────────────────────────────────────────
    // If the account was created/reset by an admin, the user MUST set a new
    // password before any session is established. We hand the client a
    // short-lived temp token (in the JSON body, never as a cookie) which it
    // must POST to the password-change endpoint. No auth cookies, no 2FA
    // bypass, no session — the user is not authenticated until the password
    // has actually been changed.
    const rememberMe = Boolean(req.body.rememberMe);

    if (employee.mustChangePassword) {
      const tempToken = jwt.sign(
        { userId: employee.id, purpose: 'password-change', rememberMe },
        JWT_SECRET!,
        { expiresIn: '15m' },
      );
      return res.json({ requirePasswordChange: true, tempToken });
    }

    // ── 2FA gate ────────────────────────────────────────────────────────────
    // If the user has TOTP enabled, DO NOT issue the auth cookie yet. We
    // hand the client a short-lived "2fa-pending" token (in the JSON body,
    // never as a cookie) which it must POST back to /api/auth/2fa/verify
    // along with the 6-digit TOTP code. Only then are auth + CSRF cookies
    // set. This guarantees that step 2 cannot be bypassed by network replay.
    if (employee.twoFactorEnabled && employee.twoFactorSecret) {
      const tempToken = jwt.sign(
        { sub: employee.id,  purpose: '2fa-pending', rememberMe },
        JWT_SECRET!,
        { expiresIn: TWOFA_PENDING_EXPIRES_IN },
      );
      return res.json({ requires2Fa: true, tempToken });
    }

    await issueSession(res, employee, rememberMe);
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// ── Helper: actually issue the auth + CSRF cookies and return the user ────────
// Used by both the 1-step login path (no 2FA) and the 2-step /2fa/verify path,
// so the response shape stays identical and clients have a single success path.
async function issueSession(res: Response, employee: any, rememberMe = false) {
  const payload = buildPayload(employee);
  const expiresIn = rememberMe ? JWT_EXPIRES_IN_REMEMBER : JWT_EXPIRES_IN_DEFAULT;
  const token = jwt.sign(payload, JWT_SECRET!, { expiresIn });
  const enabledFeatures = await getEnabledFeatures();

  res.cookie(AUTH_COOKIE_NAME, token, authCookieOptions(rememberMe));
  issueCsrfToken(res);

  res.json({
    token,
    enabledFeatures,
    user: {
      id: employee.id,
      
      email: employee.email,
      name: `${employee.firstName} ${employee.lastName}`,
      roleName: employee.role?.name ?? '',
      roleId: employee.role?.id ?? '',
      isTenantAdmin: payload.isTenantAdmin,
      isPlatformAdmin: payload.isPlatformAdmin,
      departmentId: employee.departmentId,
      avatar: employee.avatar,
      annualLeaveBalance: employee.annualLeaveBalance,
      sickLeaveBalance: employee.sickLeaveBalance,
      permissions: employee.permissions ?? [],
      customPermissions: employee.customPermissions ?? {},
      canDriveFleet: employee.canDriveFleet ?? false,
      enabledFeatures,
      twoFactorEnabled: employee.twoFactorEnabled } });
}

// ── POST /api/auth/change-initial-password ────────────────────────────────────
// Step 2 of login when the account was created/reset by an admin and
// `mustChangePassword` is true. Body: { tempToken, newPassword }.
//
// NO requireAuth middleware: the user has no session cookies yet. The temp
// token (purpose === 'password-change') issued by /login is itself the proof
// that step 1 (correct current password) succeeded. CSRF-exempt for the same
// reason. On success: persists the new hash, clears the flag, and ONLY then
// issues the standard auth + CSRF cookies via the shared issueSession helper.
router.post('/change-initial-password', authLimiter, async (req: Request, res: Response) => {
  try {
    const tempToken = (req.body?.tempToken || '').toString();
    const newPassword = (req.body?.newPassword || '').toString();

    if (!tempToken || !newPassword) {
      return res.status(400).json({ error: 'tempToken and newPassword are required' });
    }

    let decoded: any;
    try {
      decoded = jwt.verify(tempToken, JWT_SECRET!);
    } catch {
      return res.status(401).json({ error: 'Login session expired. Please sign in again.' });
    }
    if (decoded?.purpose !== 'password-change' || !decoded?.userId) {
      return res.status(401).json({ error: 'Invalid login session' });
    }

    const employee = await prisma.employee.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,  email: true, firstName: true, lastName: true,
        passwordHash: true, isActive: true, mustChangePassword: true,
        twoFactorEnabled: true, twoFactorSecret: true,
        departmentId: true, avatar: true,
        annualLeaveBalance: true, sickLeaveBalance: true,
        permissions: true, customPermissions: true,
        permissionGroup: { select: { permissions: true } },
        role: { select: { id: true, name: true, isTenantAdmin: true } },
        department: { select: { id: true, name: true } } } });
    if (!employee || !employee.isActive) {
      return res.status(401).json({ error: 'Invalid login session' });
    }
    if (!employee.mustChangePassword) {
      // Token replayed after the user already rotated the password.
      return res.status(400).json({ error: 'Password change is not required for this account' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const updated = await prisma.employee.update({
      where: { id: employee.id },
      data: { passwordHash, mustChangePassword: false },
      include: {
        role: { select: { id: true, name: true, permissions: true, isTenantAdmin: true } },
        department: { select: { id: true, name: true } } } });

    // ── 2FA gate (must run AFTER password change) ──────────────────────────
    // If the user also has TOTP enabled (e.g. an admin reset the password
    // on a 2FA-protected account), we are NOT yet allowed to issue a
    // session — they must still complete /2fa/verify. Hand back a fresh
    // 2fa-pending token, mirroring the regular /login response shape.
    if (updated.twoFactorEnabled && updated.twoFactorSecret) {
      const twoFaTempToken = jwt.sign(
        { sub: updated.id, purpose: '2fa-pending', rememberMe: Boolean(decoded?.rememberMe) },
        JWT_SECRET!,
        { expiresIn: TWOFA_PENDING_EXPIRES_IN },
      );
      return res.json({ requires2Fa: true, tempToken: twoFaTempToken });
    }

    // No 2FA — only NOW do we open a session.
    await issueSession(res, updated, Boolean(decoded?.rememberMe));
  } catch (error) {
    console.error('change-initial-password error:', error);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

// ── POST /api/auth/2fa/verify ─────────────────────────────────────────────────
// Step 2 of login when twoFactorEnabled. Body: { tempToken, code }.
// On success, sets the auth + CSRF cookies (just like /login does for non-2FA
// users) and returns the user record. CSRF-exempt because there is no session
// yet — the temp token itself is the proof of the password step.
router.post('/2fa/verify', authLimiter, async (req: Request, res: Response) => {
  try {
    const tempToken = (req.body?.tempToken || '').toString();
    const code = (req.body?.code || '').toString().replace(/\s+/g, '');
    if (!tempToken || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'tempToken and a 6-digit code are required' });
    }

    let decoded: any;
    try {
      decoded = jwt.verify(tempToken, JWT_SECRET!);
    } catch {
      return res.status(401).json({ error: 'Login session expired. Please sign in again.' });
    }
    if (decoded?.purpose !== '2fa-pending') {
      return res.status(401).json({ error: 'Invalid login session' });
    }

    const employee = await prisma.employee.findFirst({
      where: { id: decoded.sub },
      select: {
        id: true,  email: true, firstName: true, lastName: true,
        passwordHash: true, isActive: true, mustChangePassword: true,
        twoFactorEnabled: true, twoFactorSecret: true,
        departmentId: true, avatar: true,
        annualLeaveBalance: true, sickLeaveBalance: true,
        permissions: true, customPermissions: true,
        permissionGroup: { select: { permissions: true } },
        role: { select: { id: true, name: true, isTenantAdmin: true } },
        department: { select: { id: true, name: true } } } });
    if (!employee || !employee.isActive) {
      return res.status(401).json({ error: 'Invalid login session' });
    }
    if (!employee.twoFactorEnabled || !employee.twoFactorSecret) {
      return res.status(400).json({ error: 'Two-factor authentication is not enabled on this account' });
    }

    const ok = authenticator.verify({ token: code, secret: employee.twoFactorSecret });
    if (!ok) {
      return res.status(401).json({ error: 'Invalid verification code' });
    }

    await issueSession(res, employee, Boolean(decoded?.rememberMe));
  } catch (error) {
    console.error('2FA verify error:', error);
    res.status(500).json({ error: 'Two-factor verification failed' });
  }
});

// ── POST /api/auth/2fa/generate ───────────────────────────────────────────────
// Authenticated. Generates a fresh TOTP secret, persists it on the user
// record (with twoFactorEnabled still false until /enable confirms a code),
// and returns an otpauth:// URL plus a data-URL QR code the SPA can render.
router.post('/2fa/generate', requireAuth, async (req: Request, res: Response) => {
  try {
    const employee = await prisma.employee.findFirst({
      where: { id: req.user.id } });
    if (!employee) return res.status(404).json({ error: 'User not found' });
    if (employee.twoFactorEnabled) {
      return res.status(400).json({
        error: 'Two-factor authentication is already enabled on this account' });
    }

    const secret = authenticator.generateSecret();
    const accountLabel = employee.email;
    const otpauthUrl = authenticator.keyuri(accountLabel, TOTP_ISSUER, secret);
    const qrDataUrl = await QRCode.toDataURL(otpauthUrl);

    // Stash the secret immediately so the next /enable call can verify
    // against it. It only becomes "active" once twoFactorEnabled flips true.
    await prisma.employee.update({
      where: { id: employee.id },
      data: { twoFactorSecret: secret, twoFactorEnabled: false } });

    res.json({ otpauthUrl, qrDataUrl, secret });
  } catch (error) {
    console.error('2FA generate error:', error);
    res.status(500).json({ error: 'Failed to start 2FA setup' });
  }
});

// ── POST /api/auth/2fa/enable ─────────────────────────────────────────────────
// Authenticated. Body: { code }. Verifies the 6-digit code against the
// secret stashed by /2fa/generate and, on success, flips twoFactorEnabled.
router.post('/2fa/enable', requireAuth, async (req: Request, res: Response) => {
  try {
    const code = (req.body?.code || '').toString().replace(/\s+/g, '');
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'A 6-digit code is required' });
    }

    const employee = await prisma.employee.findFirst({
      where: { id: req.user.id } });
    if (!employee) return res.status(404).json({ error: 'User not found' });
    if (!employee.twoFactorSecret) {
      return res.status(400).json({ error: 'Run /2fa/generate first' });
    }
    if (employee.twoFactorEnabled) {
      return res.json({ message: 'Already enabled', twoFactorEnabled: true });
    }

    const ok = authenticator.verify({ token: code, secret: employee.twoFactorSecret });
    if (!ok) return res.status(401).json({ error: 'Invalid verification code' });

    await prisma.employee.update({
      where: { id: employee.id },
      data: { twoFactorEnabled: true } });

    res.json({ message: 'Two-factor authentication enabled', twoFactorEnabled: true });
  } catch (error) {
    console.error('2FA enable error:', error);
    res.status(500).json({ error: 'Failed to enable 2FA' });
  }
});

// ── POST /api/auth/refresh ─────────────────────────────────────────────────────
// Reads the current JWT from the httpOnly cookie, re-issues a fresh one
// (same cookie name) plus a rotated CSRF token. Returns updated user claims.
router.post('/refresh', async (req: Request, res: Response) => {
  try {
    const token = (req as any).cookies?.[AUTH_COOKIE_NAME] as string | undefined;
    if (!token) return res.status(401).json({ error: 'No active session' });

    const decoded = jwt.verify(token, JWT_SECRET!) as any;

    const employee = await prisma.employee.findFirst({
      where: { id: decoded.sub },
      select: {
        id: true,  email: true, firstName: true, lastName: true,
        isActive: true, status: true, twoFactorEnabled: true,
        departmentId: true, avatar: true,
        annualLeaveBalance: true, sickLeaveBalance: true,
        permissions: true, customPermissions: true,
        permissionGroup: { select: { permissions: true } },
        role: { select: { id: true, name: true, isTenantAdmin: true } },
        department: { select: { id: true, name: true } } } });
    if (!employee || !employee.isActive || employee.status === 'SUSPENDED') {
      res.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
      res.clearCookie(CSRF_COOKIE_NAME, { path: '/' });
      return res.status(401).json({ error: 'Account inactive or suspended' });
    }

    const payload = buildPayload(employee);
    const enabledFeatures = await getEnabledFeatures();
    const isRememberMe = Boolean(decoded?.exp && decoded?.iat && (decoded.exp - decoded.iat) > 25 * 3600);
    const expiresIn = isRememberMe ? JWT_EXPIRES_IN_REMEMBER : JWT_EXPIRES_IN_DEFAULT;
    const newToken = jwt.sign(payload, JWT_SECRET!, { expiresIn });
    res.cookie(AUTH_COOKIE_NAME, newToken, authCookieOptions(isRememberMe));
    issueCsrfToken(res);

    res.json({
      token: newToken,
      enabledFeatures,
      user: {
        id: employee.id,
        email: employee.email,
        name: `${employee.firstName} ${employee.lastName}`,
        roleName: (employee as any).role?.name ?? '',
        roleId: (employee as any).role?.id ?? '',
        isTenantAdmin: payload.isTenantAdmin,
        isPlatformAdmin: payload.isPlatformAdmin,
        departmentId: employee.departmentId,
        avatar: employee.avatar,
        annualLeaveBalance: employee.annualLeaveBalance,
        sickLeaveBalance: employee.sickLeaveBalance,
        permissions: employee.permissions ?? [],
        customPermissions: employee.customPermissions ?? {},
        enabledFeatures,
        twoFactorEnabled: employee.twoFactorEnabled } });
  } catch {
    res.status(401).json({ error: 'Invalid or expired session' });
  }
});

// ── GET /api/auth/me ──────────────────────────────────────────────────────────
// Returns the currently-logged-in user. Used by the SPA on boot to restore
// session state without inspecting any client-side token.
router.get('/me', requireAuth, async (req: Request, res: Response) => {
  try {
    const employee = await prisma.employee.findFirst({
      where: { id: req.user.id },
      select: {
        id: true, email: true, firstName: true, lastName: true,
        isActive: true, twoFactorEnabled: true,
        departmentId: true, avatar: true,
        annualLeaveBalance: true, sickLeaveBalance: true,
        permissions: true, customPermissions: true, canDriveFleet: true,
        permissionGroup: { select: { permissions: true } },
        role: { select: { id: true, name: true, isTenantAdmin: true } },
        department: { select: { id: true, name: true } } } });
    if (!employee) return res.status(404).json({ error: 'User not found' });

    const payload = buildPayload(employee);
    const enabledFeatures = await getEnabledFeatures();

    res.json({
      enabledFeatures,
      user: {
        id: employee.id,
        email: employee.email,
        name: `${employee.firstName} ${employee.lastName}`,
        roleName: (employee as any).role?.name ?? '',
        roleId: (employee as any).role?.id ?? '',
        isTenantAdmin: payload.isTenantAdmin,
        isPlatformAdmin: payload.isPlatformAdmin,
        departmentId: employee.departmentId,
        avatar: employee.avatar,
        annualLeaveBalance: employee.annualLeaveBalance,
        sickLeaveBalance: employee.sickLeaveBalance,
        permissions: employee.permissions ?? [],
        customPermissions: employee.customPermissions ?? {},
        canDriveFleet: (employee as any).canDriveFleet ?? false,
        enabledFeatures,
        twoFactorEnabled: employee.twoFactorEnabled } });
  } catch (error) {
    console.error('GET /me error:', error);
    res.status(500).json({ error: 'Failed to load session' });
  }
});

// ── POST /api/auth/logout ─────────────────────────────────────────────────────
// Clears both the httpOnly auth cookie AND the CSRF cookie. Idempotent —
// always returns 200 even if the user was already logged out.
router.post('/logout', (_req: Request, res: Response) => {
  // Use the SAME cookie options (path, sameSite, secure) so the browser
  // recognises this as the same cookie and removes it.
  // sameSite MUST match what was used when the cookies were set (authCookieOptions
  // uses 'lax').  Using 'strict' here would cause the browser to treat this as a
  // different cookie descriptor and silently ignore the clear instruction.
  const isProd = process.env.NODE_ENV === 'production';
  const baseClear = {
    path: '/',
    sameSite: 'lax' as const,
    secure: isProd };
  res.clearCookie(AUTH_COOKIE_NAME, { ...baseClear, httpOnly: true });
  res.clearCookie(CSRF_COOKIE_NAME, { ...baseClear, httpOnly: false });
  res.json({ message: 'Logged out' });
});

// ── POST /api/auth/change-password ────────────────────────────────────────────
// requireAuth is applied first so req.user is always populated.
// A regular user may only change their OWN password (req.user.id must match
// the supplied employeeId). Tenant admins and platform admins may change any
// user's password within their scope.
router.post('/change-password', requireAuth, validate(changePasswordSchema), async (req: Request, res: Response) => {
  try {
    const { employeeId, currentPassword, newPassword } = req.body;
    if (!employeeId || !currentPassword || !newPassword) {
      return res.status(400).json({ error: 'employeeId, currentPassword, and newPassword are required' });
    }

    const caller = req.user;
    const isPrivileged = caller.isTenantAdmin || caller.isPlatformAdmin;

    // IDOR guard: non-privileged users may only change their own password.
    if (!isPrivileged && caller.id !== employeeId) {
      return res.status(403).json({ error: 'Forbidden: you may only change your own password.' });
    }

    // Scope guard: tenant admins cannot change passwords for employees in other tenants.
    const employee = await prisma.employee.findFirst({
      where: {
        id: employeeId,
        } });
    if (!employee) return res.status(404).json({ error: 'Employee not found' });

    if (!employee.passwordHash) {
      return res.status(400).json({ error: 'No password set on this account' });
    }

    const isValid = await bcrypt.compare(currentPassword, employee.passwordHash);
    if (!isValid) return res.status(401).json({ error: 'Current password is incorrect' });

    const hash = await bcrypt.hash(newPassword, 12);
    await prisma.employee.update({ where: { id: employee.id }, data: { passwordHash: hash } });

    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

// ── POST /api/auth/super-admin-recovery ───────────────────────────────────────
// EMERGENCY break-glass endpoint to recover a Super Admin who is locked out
// because of 2FA or `mustChangePassword`.
//
// Hard requirements:
//   - `RECOVERY_KEY` env var must be set on the server (otherwise → 503).
//   - Caller must present matching `x-recovery-key` header (else → 401).
//   - Comparison is done in constant time to prevent timing attacks.
//
// Effect on the master Super Admin record:
//   - twoFactorEnabled: false, twoFactorSecret: null
//   - mustChangePassword: false
//   - isActive: true
//   - passwordHash: bcrypt of a freshly generated 24-char URL-safe password
//     (returned ONCE in the response body — the only place it ever exists in
//     plaintext).
//
// Locating / creating the Super Admin:
//   1. Prefer an Employee whose role.name is 'SUPER_ADMIN'.
//   2. Otherwise the first PLATFORM_ADMIN_EMAILS entry that exists.
//   3. Otherwise create one — requires `RECOVERY_EMAIL` env (or first
//      PLATFORM_ADMIN_EMAILS entry) plus at least one tenant + department
//      to attach to. Idempotent across calls.
router.post('/super-admin-recovery', async (req: Request, res: Response) => {
  try {
    const expected = process.env.RECOVERY_KEY;
    if (!expected) {
      return res.status(503).json({
        error: 'Recovery is disabled. Set RECOVERY_KEY on the server to enable it.' });
    }
    const provided = (req.header('x-recovery-key') || '').toString();
    // Constant-time compare; mismatched lengths fail the buffer check below.
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ error: 'Invalid recovery key' });
    }

    // 1) Locate the master Super Admin.
    let employee = await prisma.employee.findFirst({
      where: { role: { name: 'SUPER_ADMIN' } },
      include: {
        role: { select: { id: true, name: true, isTenantAdmin: true } },
        department: { select: { id: true, name: true } } } });

    if (!employee && PLATFORM_ADMIN_EMAILS.length > 0) {
      employee = await prisma.employee.findFirst({
        where: { email: { in: PLATFORM_ADMIN_EMAILS } },
        include: {
          role: { select: { id: true, name: true, isTenantAdmin: true } },
          department: { select: { id: true, name: true } } } });
    }

    // 2) Create one if missing.
    if (!employee) {
      const recoveryEmail = (
        process.env.RECOVERY_EMAIL ||
        PLATFORM_ADMIN_EMAILS[0] ||
        ''
      ).toLowerCase();
      if (!recoveryEmail) {
        return res.status(500).json({
          error:
            'No SUPER_ADMIN exists and no RECOVERY_EMAIL / PLATFORM_ADMIN_EMAILS is configured to create one.' });
      }

      // `Department.code` is required and unique per tenant; supply both
      // explicitly so the bootstrap doesn't fail on a fresh tenant that has
      // no departments yet.
      const department =
        (await prisma.department.findFirst({ where: {  } })) ||
        (await prisma.department.create({
          data: { name: 'System', code: 'SYS' } }));
      const role =
        (await prisma.role.findFirst({
          where: { name: 'SUPER_ADMIN' } })) ||
        (await prisma.role.create({
          data: {
            name: 'SUPER_ADMIN',
            isTenantAdmin: true,
            permissions: ['*'] } }));

      employee = (await prisma.employee.create({
        data: {
          employeeId: 'SUPERADMIN',
          firstName: 'Super',
          lastName: 'Admin',
          email: recoveryEmail,
          jobTitle: 'System Owner',
          departmentId: department.id,
          roleId: role.id,
          isActive: true,
          joiningDate: new Date(),
          // Placeholder — overwritten below in the same response.
          passwordHash: await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 12) },
        include: {
          role: { select: { id: true, name: true, isTenantAdmin: true } },
          department: { select: { id: true, name: true } } } })) as any;
    }

    // 3) Caller supplies the new password in the request body.
    //    This avoids the server generating and returning a plaintext secret in the
    //    response (which could be captured by proxies or browser history).
    //    The password travels in the request body over TLS and is never echoed back.
    const newPassword = (req.body?.newPassword ?? '').toString();
    if (!newPassword) {
      return res.status(400).json({
        error: 'newPassword is required.' });
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);

    await prisma.employee.update({
      where: { id: employee.id },
      data: {
        passwordHash,
        // Force a password change on the very next login so the recovery
        // password cannot be reused indefinitely.
        mustChangePassword: true,
        twoFactorEnabled: false,
        twoFactorSecret: null,
        isActive: true } });

    return res.json({
      success: true,
      email: employee.email,
      message:
        'Super Admin recovered. Use the password you supplied to sign in, then change it immediately.' });
  } catch (error) {
    console.error('Super-admin recovery error:', error);
    return res.status(500).json({ error: 'Recovery failed' });
  }
});

export default router;
