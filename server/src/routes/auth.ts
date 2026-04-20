import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../prisma';
import { validate } from '../middleware/validate';
import { loginSchema, changePasswordSchema } from '../schemas';
import { requireAuth, AUTH_COOKIE_NAME } from '../middleware/auth';
import { issueCsrfToken, CSRF_COOKIE_NAME, csrfCookieOptions } from '../middleware/csrf';

const router = Router();

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('FATAL: JWT_SECRET is not set');
const JWT_EXPIRES_IN = '8h';
const AUTH_COOKIE_MAX_AGE_MS = 8 * 60 * 60 * 1000; // mirrors JWT_EXPIRES_IN

/** Build httpOnly cookie options for the auth_token. */
function authCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'strict' as const,
    path: '/',
    maxAge: AUTH_COOKIE_MAX_AGE_MS,
  };
}

// ── Platform admin detection ───────────────────────────────────────────────────
const PLATFORM_ADMIN_EMAILS = (process.env.PLATFORM_ADMIN_EMAILS || '')
  .split(',')
  .map(e => e.trim().toLowerCase())
  .filter(Boolean);

// ── Helper: build a consistent JWT payload from an employee record ─────────────
function buildPayload(employee: any) {
  const isPlatformAdmin = PLATFORM_ADMIN_EMAILS.includes(
    (employee.email ?? '').toLowerCase()
  );
  return {
    sub:               employee.id,
    tenantId:          employee.tenantId,
    email:             employee.email,
    name:              `${employee.firstName} ${employee.lastName}`,
    roleName:          employee.role?.name    ?? '',
    roleId:            employee.role?.id      ?? '',
    isTenantAdmin:     employee.isTenantAdmin || (employee.role?.isTenantAdmin ?? false),
    isPlatformAdmin,
    departmentId:      employee.departmentId,
    avatar:            employee.avatar,
    annualLeaveBalance: employee.annualLeaveBalance,
    sickLeaveBalance:  employee.sickLeaveBalance,
    allowedPages:      employee.allowedPages  ?? [],
    permissions:       employee.role?.permissions ?? [],
  };
}

// ── POST /api/auth/login ───────────────────────────────────────────────────────
// Body: { email, password, tenantSlug }
// Platform admins may omit tenantSlug — they are located by email across all tenants.
router.post('/login', validate(loginSchema), async (req: Request, res: Response) => {
  try {
    const rawSlug  = (req.body.tenantSlug || '').toString().trim();
    const email    = (req.body.email    || '').toString().trim().toLowerCase();
    const password =  req.body.password || '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const isPlatformAdminEmail = PLATFORM_ADMIN_EMAILS.includes(email);

    let tenant = rawSlug
      ? await prisma.tenant.findUnique({ where: { slug: rawSlug } })
      : await prisma.tenant.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'asc' } });

    let employee: any = null;

    if (tenant) {
      if (!tenant.isActive)
        return res.status(403).json({ error: 'Organisation account is suspended' });
      employee = await prisma.employee.findFirst({
        where:   { tenantId: tenant.id, email },
        include: {
          role:       { select: { id: true, name: true, permissions: true, isTenantAdmin: true } },
          department: { select: { id: true, name: true } },
        },
      });
    }

    if (!employee && isPlatformAdminEmail) {
      employee = await prisma.employee.findFirst({
        where:   { email },
        include: {
          role:       { select: { id: true, name: true, permissions: true, isTenantAdmin: true } },
          department: { select: { id: true, name: true } },
        },
      });
    }

    if (!employee) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (!employee.isActive) {
      return res.status(403).json({ error: 'Account is deactivated. Contact your administrator.' });
    }

    if (!employee.passwordHash) {
      return res.status(401).json({
        error: 'Account not activated. Please contact HR to set your password.',
      });
    }

    const isValid = await bcrypt.compare(password, employee.passwordHash);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const payload = buildPayload(employee);
    const token = jwt.sign(payload, JWT_SECRET!, { expiresIn: JWT_EXPIRES_IN });

    // ── Set the JWT in an httpOnly, SameSite=Strict cookie ───────────────────
    // The token is no longer returned in the JSON body — it is invisible to
    // any JavaScript running on the page, eliminating XSS-token theft.
    res.cookie(AUTH_COOKIE_NAME, token, authCookieOptions());
    // Issue a fresh CSRF token cookie that the SPA will echo via X-CSRF-Token.
    issueCsrfToken(res);

    res.json({
      user: {
        id:                employee.id,
        tenantId:          employee.tenantId,
        email:             employee.email,
        name:              `${employee.firstName} ${employee.lastName}`,
        roleName:          employee.role?.name    ?? '',
        roleId:            employee.role?.id      ?? '',
        isTenantAdmin:     employee.isTenantAdmin,
        isPlatformAdmin:   payload.isPlatformAdmin, // expose so frontend doesn't rely on JWT decode
        departmentId:      employee.departmentId,
        avatar:            employee.avatar,
        annualLeaveBalance: employee.annualLeaveBalance,
        sickLeaveBalance:  employee.sickLeaveBalance,
        allowedPages:      employee.allowedPages  ?? [],
        permissions:       employee.role?.permissions ?? [],
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed. Please try again.' });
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
      where: { id: decoded.sub, tenantId: decoded.tenantId },
      include: {
        role:       { select: { id: true, name: true, permissions: true, isTenantAdmin: true } },
        department: { select: { id: true, name: true } },
      },
    });
    if (!employee) return res.status(401).json({ error: 'User not found' });

    const payload = buildPayload(employee);
    const newToken = jwt.sign(payload, JWT_SECRET!, { expiresIn: JWT_EXPIRES_IN });
    res.cookie(AUTH_COOKIE_NAME, newToken, authCookieOptions());
    issueCsrfToken(res);

    res.json({
      user: {
        id:                 employee.id,
        tenantId:           employee.tenantId,
        email:              employee.email,
        name:               `${employee.firstName} ${employee.lastName}`,
        roleName:           employee.role?.name ?? '',
        roleId:             employee.role?.id   ?? '',
        isTenantAdmin:      employee.isTenantAdmin,
        isPlatformAdmin:    payload.isPlatformAdmin,
        departmentId:       employee.departmentId,
        avatar:             employee.avatar,
        annualLeaveBalance: employee.annualLeaveBalance,
        sickLeaveBalance:   employee.sickLeaveBalance,
        allowedPages:       employee.allowedPages    ?? [],
        permissions:        employee.role?.permissions ?? [],
      },
    });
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
      where: { id: req.user.id, tenantId: req.user.tenantId },
      include: {
        role:       { select: { id: true, name: true, permissions: true, isTenantAdmin: true } },
        department: { select: { id: true, name: true } },
      },
    });
    if (!employee) return res.status(404).json({ error: 'User not found' });

    res.json({
      user: {
        id:                 employee.id,
        tenantId:           employee.tenantId,
        email:              employee.email,
        name:               `${employee.firstName} ${employee.lastName}`,
        roleName:           employee.role?.name ?? '',
        roleId:             employee.role?.id   ?? '',
        isTenantAdmin:      employee.isTenantAdmin,
        isPlatformAdmin:    req.user.isPlatformAdmin,
        departmentId:       employee.departmentId,
        avatar:             employee.avatar,
        annualLeaveBalance: employee.annualLeaveBalance,
        sickLeaveBalance:   employee.sickLeaveBalance,
        allowedPages:       employee.allowedPages    ?? [],
        permissions:        employee.role?.permissions ?? [],
      },
    });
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
  const isProd = process.env.NODE_ENV === 'production';
  const baseClear = {
    path: '/',
    sameSite: 'strict' as const,
    secure: isProd,
  };
  res.clearCookie(AUTH_COOKIE_NAME, { ...baseClear, httpOnly: true });
  res.clearCookie(CSRF_COOKIE_NAME, { ...baseClear, httpOnly: false });
  res.json({ message: 'Logged out' });
});

// ── POST /api/auth/change-password ────────────────────────────────────────────
router.post('/change-password', validate(changePasswordSchema), async (req: Request, res: Response) => {
  try {
    const { employeeId, currentPassword, newPassword } = req.body;
    if (!employeeId || !currentPassword || !newPassword) {
      return res.status(400).json({ error: 'employeeId, currentPassword, and newPassword are required' });
    }

    const employee = await prisma.employee.findUnique({ where: { id: employeeId } });
    if (!employee) return res.status(404).json({ error: 'Employee not found' });

    if (!employee.passwordHash) {
      return res.status(400).json({ error: 'No password set on this account' });
    }

    const isValid = await bcrypt.compare(currentPassword, employee.passwordHash);
    if (!isValid) return res.status(401).json({ error: 'Current password is incorrect' });

    const hash = await bcrypt.hash(newPassword, 12);
    await prisma.employee.update({ where: { id: employeeId }, data: { passwordHash: hash } });

    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

export default router;
