import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../prisma';

const router = Router();

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('FATAL: JWT_SECRET is not set');
const JWT_EXPIRES_IN = '8h';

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
router.post('/login', async (req: Request, res: Response) => {
  try {
    const rawSlug  = (req.body.tenantSlug || '').toString().trim();
    const email    = (req.body.email    || '').toString().trim().toLowerCase();
    const password =  req.body.password || '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const isPlatformAdminEmail = PLATFORM_ADMIN_EMAILS.includes(email);

    // Attempt tenant-scoped lookup first when a slug is provided.
    let tenant = rawSlug
      ? await prisma.tenant.findUnique({ where: { slug: rawSlug } })
      : null;

    // Platform admin fallback: if no slug given (or slug not found), search all tenants.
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
    } else if (isPlatformAdminEmail) {
      // No valid tenant slug — locate the platform admin employee across all tenants.
      employee = await prisma.employee.findFirst({
        where:   { email },
        include: {
          role:       { select: { id: true, name: true, permissions: true, isTenantAdmin: true } },
          department: { select: { id: true, name: true } },
        },
      });
    } else {
      // Regular user with an unrecognised or missing slug.
      if (!rawSlug)
        return res.status(400).json({ error: 'Organisation code is required' });
      return res.status(404).json({ error: 'Organisation not found' });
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

    res.json({
      token,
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
router.post('/refresh', async (req: Request, res: Response) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Token required' });

    const decoded = jwt.verify(token, JWT_SECRET!) as any;

    const employee = await prisma.employee.findFirst({
      where: { id: decoded.sub, tenantId: decoded.tenantId },
      include: {
        role: { select: { id: true, name: true, permissions: true, isTenantAdmin: true } },
      },
    });
    if (!employee) return res.status(401).json({ error: 'User not found' });

    const newToken = jwt.sign(buildPayload(employee), JWT_SECRET!, { expiresIn: JWT_EXPIRES_IN });
    res.json({ token: newToken });
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
});

// ── POST /api/auth/change-password ────────────────────────────────────────────
router.post('/change-password', async (req: Request, res: Response) => {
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
