import { Router, Request, Response } from 'express';
import { EmployeeStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import jwt from 'jsonwebtoken';
import cache, { CacheKeys } from '../lib/cache.js';
import prisma from '../prisma.js';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';
import { filterAllowedPages } from '../config/featurePermissions.js';
import { requireAdmin, requireSelfOrAdmin } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';
import { auditMiddleware } from '../middleware/audit.js';
import { createEmployeeSchema, updateEmployeeSchema } from '../schemas/index.js';

const router = Router();

// Attach the audit layer for ALL non-GET requests on /employees.
// Runs after global auth (so req.user is populated) and alongside RBAC
// without altering existing handler logic.
router.use(auditMiddleware('Employee'));
const JWT_SECRET    = process.env.JWT_SECRET!;
const JWT_EXPIRES_IN = '8h';

// ── Avatar upload ─────────────────────────────────────────────────────────────
const avatarsDir = path.join(__dirname, '../../../uploads/avatars');
if (!fs.existsSync(avatarsDir)) fs.mkdirSync(avatarsDir, { recursive: true });

const uploadAvatar = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, avatarsDir),
    filename:    (_req,  file, cb) => {
      cb(null, `avatar_${Date.now()}${path.extname(file.originalname)}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  },
});

// ── GET all employees ─────────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { search, department, status, roleId, archived } = req.query;

    const limit  = req.query.limit ? Math.min(parseInt(req.query.limit as string), 200) : undefined;
    const offset = req.query.offset ? Math.max(parseInt(req.query.offset as string), 0) : 0;

    const where: any = {
      isActive: archived === 'true' ? false : true,
    };
    if (search) {
      where.OR = [
        { firstName: { contains: search as string, mode: 'insensitive' } },
        { lastName:  { contains: search as string, mode: 'insensitive' } },
        { email:     { contains: search as string, mode: 'insensitive' } },
        { employeeId:{ contains: search as string, mode: 'insensitive' } },
      ];
    }
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      where.departmentId = req.user.departmentId;
    } else if (department) {
      where.departmentId = department as string;
    }
    if (status)     where.status       = (status as string).toUpperCase() as EmployeeStatus;
    if (roleId)     where.roleId       = roleId as string;

    const [employees, total] = await Promise.all([
      db.employee.findMany({
        where,
        select: {
          id: true, firstName: true, lastName: true, email: true,
          phone: true, gender: true, jobTitle: true,
          employmentType: true, status: true, isActive: true,
          departmentId: true, joiningDate: true, baseSalary: true,
          employeeId: true, experience: true, avatar: true,
          annualLeaveBalance: true, sickLeaveBalance: true,
          permissions: true,
          licenseNumber: true, issuingAuthority: true, licenseExpiryDate: true,
          role:       { select: { id: true, name: true, permissions: true, isTenantAdmin: true } },
          department: { select: { id: true, name: true } },
        },
        orderBy: { firstName: 'asc' },
        take: limit,
        skip: offset,
      }),
      db.employee.count({ where }),
    ]);

    res.setHeader('X-Total-Count', String(total));
    res.setHeader('X-Limit',       String(limit || 0));
    res.setHeader('X-Offset',      String(offset));
    
    if (req.query.format === 'paginated') {
      res.json({ data: employees, totalCount: total });
    } else {
      res.json(employees);
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch employees' });
  }
});

// ── GET single employee ───────────────────────────────────────────────────────
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const employee = await db.employee.findFirst({
      where: { id: String(req.params.id) },
      include: {
        role:       { select: { id: true, name: true, permissions: true } },
        department: true,
      },
    });
    if (!employee) return res.status(404).json({ error: 'Employee not found' });
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead && employee.departmentId !== req.user.departmentId) {
      return res.status(403).json({ error: 'Forbidden: You only have access to your own department.' });
    }
    res.json(employee);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch employee' });
  }
});

// ── POST create employee ──────────────────────────────────────────────────────
router.post('/', requireAdmin, validate(createEmployeeSchema), async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const {
      firstName, lastName, email, phone, gender, address,
      roleId, jobTitle, employmentType, status,
      departmentId, joiningDate, baseSalary,
      licenseNumber, issuingAuthority, licenseExpiryDate,
      employeeId, experience,
      annualLeaveBalance, sickLeaveBalance,
      avatar,
    } = req.body;

    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead && departmentId !== req.user.departmentId) {
      return res.status(403).json({ error: 'Forbidden: You can only create employees in your own department.' });
    }
    const missing: string[] = [];
    if (!firstName)    missing.push('firstName');
    if (!lastName)     missing.push('lastName');
    if (!email)        missing.push('email');
    if (!departmentId) missing.push('departmentId');
    if (!joiningDate)  missing.push('joiningDate');
    if (!jobTitle)     missing.push('jobTitle');
    if (missing.length > 0) {
      return res.status(400).json({ error: `Missing required fields: ${missing.join(', ')}` });
    }

    // Resolve roleId: accept either an explicit UUID or a role name string
    let resolvedRoleId: string | undefined = roleId;
    if (!resolvedRoleId) {
      const roleName = req.body.role as string | undefined;
      if (roleName) {
        const found = await prisma.role.findFirst({
          where: { tenantId: req.user.tenantId, name: roleName.toUpperCase() },
        });
        resolvedRoleId = found?.id;
      }
      // Fall back to the tenant default role
      if (!resolvedRoleId) {
        const defaultRole = await prisma.role.findFirst({
          where: { tenantId: req.user.tenantId, isDefault: true },
        });
        resolvedRoleId = defaultRole?.id;
      }
    }

    const empId = employeeId || `EMP-${Date.now().toString().slice(-6)}`;
    const passwordHash = req.body.password
      ? await bcrypt.hash(req.body.password, 12)
      : undefined;

    const salary = baseSalary !== undefined && baseSalary !== null && baseSalary !== ''
      ? parseFloat(baseSalary)
      : 0;

    const employee = await (db.employee as any).create({
      data: {
        firstName, lastName,
        email: email.toLowerCase().trim(),
        phone, gender, address,
        roleId: resolvedRoleId,
        jobTitle,
        employmentType: employmentType || 'FULL_TIME',
        status:         status         || 'ACTIVE',
        departmentId,
        joiningDate:    new Date(joiningDate),
        baseSalary:     salary,
        licenseNumber, issuingAuthority,
        licenseExpiryDate: licenseExpiryDate ? new Date(licenseExpiryDate) : null,
        employeeId:    empId,
        experience:    experience ?? 0,
        annualLeaveBalance: annualLeaveBalance !== undefined ? parseInt(annualLeaveBalance) : 14,
        sickLeaveBalance:   sickLeaveBalance   !== undefined ? parseInt(sickLeaveBalance)   : 7,
        avatar:        avatar || null,
        passwordHash,
        // Force the new hire to set their own password on first login.
        // The /login route checks this flag and returns a 15-min temp token
        // (no auth cookie) so a session cannot be established until the
        // password has been changed.
        mustChangePassword: true,
      },
      include: {
        role:       { select: { id: true, name: true, permissions: true } },
        department: true,
      },
    });

    cache.invalidate(CacheKeys.departments(req.user.tenantId));
    res.status(201).json(employee);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Employee with this email or ID already exists in this organisation' });
    }
    console.error(error);
    res.status(500).json({ error: 'Failed to create employee' });
  }
});

// ── PUT update employee ───────────────────────────────────────────────────────
router.put('/:id', requireSelfOrAdmin('id'), validate(updateEmployeeSchema), async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await db.employee.findUnique({ where: { id: String(req.params.id) } });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot modify employees from other departments.' });
      }
      if (req.body.departmentId && req.body.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot assign employees to other departments.' });
      }
    }

    // Privilege-escalation guard: non-admins editing their own profile may NOT
    // change role, status, department, salary, jobTitle, employmentType, or experience.
    const u = req.user;
    const role = (u.roleName || '').toUpperCase();
    const isAdmin = u.isTenantAdmin || u.isPlatformAdmin
      || role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'TENANT_ADMIN';

    let {
      firstName, lastName, email, phone, gender, address,
      roleId, jobTitle, employmentType, status,
      departmentId, baseSalary, experience, password
    } = req.body;

    if (!isAdmin) {
      roleId = undefined;
      status = undefined;
      departmentId = undefined;
      baseSalary = undefined;
      jobTitle = undefined;
      employmentType = undefined;
      experience = undefined;
    }

    // Hash the password if provided (10 rounds as per security requirement)
    let passwordHash: string | undefined = undefined;
    if (password && password.trim() !== '') {
      passwordHash = await bcrypt.hash(password, 10);
    }

    const employee = await db.employee.update({
      where: { id: String(req.params.id) },
      data: {
        firstName, lastName,
        email: email ? email.toLowerCase().trim() : undefined,
        phone, gender, address,
        roleId, jobTitle, employmentType, status, departmentId,
        baseSalary: baseSalary ? parseFloat(baseSalary) : undefined,
        experience,
        passwordHash,
      },
      include: {
        role:       { select: { id: true, name: true, permissions: true } },
        department: true,
      },
    });

    cache.invalidate(CacheKeys.departments(req.user.tenantId));
    res.json(employee);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update employee' });
  }
});

// ── PATCH archive employee ────────────────────────────────────────────────────
router.patch('/:id/archive', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await db.employee.findUnique({ where: { id: String(req.params.id) } });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot archive employees from other departments.' });
      }
    }
    const employee = await db.employee.update({
      where: { id: String(req.params.id) },
      data:  { isActive: false },
      include: { department: { select: { id: true, name: true } } },
    });
    cache.invalidate(CacheKeys.departments(req.user.tenantId));
    res.json({ success: true, employee });
  } catch (error) {
    res.status(500).json({ error: 'Failed to archive employee' });
  }
});

// ── PATCH restore employee ────────────────────────────────────────────────────
router.patch('/:id/restore', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await db.employee.findUnique({ where: { id: String(req.params.id) } });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot restore employees from other departments.' });
      }
    }
    const employee = await db.employee.update({
      where: { id: String(req.params.id) },
      data:  { isActive: true },
      include: { department: { select: { id: true, name: true } } },
    });
    cache.invalidate(CacheKeys.departments(req.user.tenantId));
    res.json({ success: true, employee });
  } catch (error) {
    res.status(500).json({ error: 'Failed to restore employee' });
  }
});

// ── PATCH avatar — re-issues JWT so avatar persists in session ────────────────
router.patch('/:id/avatar', requireSelfOrAdmin('id'), uploadAvatar.single('avatar'), async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const id = String(req.params.id);
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await db.employee.findUnique({ where: { id } });
      if (!targetEmp) {
        if (req.file) fs.unlink(req.file.path, () => {});
        return res.status(404).json({ error: 'Employee not found' });
      }
      if (targetEmp.departmentId !== req.user.departmentId) {
        if (req.file) fs.unlink(req.file.path, () => {});
        return res.status(403).json({ error: 'Forbidden: You cannot modify employees from other departments.' });
      }
    }

    const isOwner = req.user.id === id;
    const isAdmin = req.user.isTenantAdmin;
    if (!isOwner && !isAdmin) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const avatarUrl = `/uploads/avatars/${req.file.filename}`;

    await db.employee.update({
      where: { id },
      data:  { avatar: avatarUrl },
    });

    // Cookie-based auth: no JWT in the response. Clients should call
    // /api/auth/me afterwards if they need refreshed claims.
    res.json({ avatarUrl });
  } catch (error) {
    if (req.file) fs.unlink(req.file.path, () => {});
    res.status(500).json({ error: 'Failed to upload avatar' });
  }
});

// ── PATCH role — tenant admin only ────────────────────────────────────────────
router.patch('/:id/role', requireAdmin, async (req: Request, res: Response) => {
  try {
    const isAuthorized =
      req.user.isTenantAdmin ||
      ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER'].includes(req.user.roleName);

    if (!isAuthorized) {
      return res.status(403).json({ error: 'Forbidden: only administrators may change roles' });
    }

    // Accept either an explicit roleId (UUID) or a role name string
    const { roleId, role: roleNameInput } = req.body as { roleId?: string; role?: string };
    if (!roleId && !roleNameInput) {
      return res.status(400).json({ error: 'roleId or role name is required' });
    }

    if (req.user.id === req.params.id) {
      return res.status(400).json({ error: 'You cannot change your own role' });
    }

    const db = createTenantPrisma(req.user.tenantId);
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await db.employee.findUnique({ where: { id: String(req.params.id) } });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot modify employees from other departments.' });
      }
    }

    // Resolve role: by ID first, otherwise by name (case-insensitive)
    const role = roleId
      ? await prisma.role.findFirst({ where: { id: roleId, tenantId: req.user.tenantId } })
      : await prisma.role.findFirst({
          where: { tenantId: req.user.tenantId, name: roleNameInput!.toUpperCase() },
        });

    if (!role) {
      return res.status(404).json({
        error: roleId
          ? 'Role not found in this organisation'
          : `Role "${roleNameInput}" not found in this organisation`,
      });
    }

    const employee = await (db.employee as any).update({
      where: { id: String(req.params.id) },
      data:  { roleId: role.id },
      select: {
        id: true, firstName: true, lastName: true, email: true, jobTitle: true,
        role: { select: { id: true, name: true } },
        department: { select: { name: true } },
      },
    });

    res.json({
      success:  true,
      employee: { ...employee, role: employee.role?.name ?? null },
    });
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Employee not found' });
    console.error('PATCH /employees/:id/role failed:', error);
    res.status(500).json({ error: error?.message || 'Failed to update role' });
  }
});

// ── PUT permissions — tenant admin only ───────────────────────────────────────
router.put('/:id/permissions', requireAdmin, async (req: Request, res: Response) => {
  try {
    if (!req.user.isTenantAdmin) {
      return res.status(403).json({ error: 'Forbidden: only tenant administrators may update permissions' });
    }

    const { permissions } = req.body as { permissions: string[] };
    if (!Array.isArray(permissions)) {
      return res.status(400).json({ error: 'permissions must be an array of strings' });
    }

    // ── Feature-gate: filter permissions based on disabled modules ────────────
    const tenant = await prisma.tenant.findUnique({
      where: { id: req.user.tenantId },
      select: { enabledFeatures: true },
    });
    const enabledFeatures = tenant?.enabledFeatures ?? [];

    const filteredPermissions = permissions.filter(p => {
      if (p.startsWith('page:')) {
        const pageKey = p.split(':')[1];
        const allowed = filterAllowedPages([pageKey], enabledFeatures);
        return allowed.length > 0;
      }
      return true;
    });

    const db = createTenantPrisma(req.user.tenantId);
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await db.employee.findUnique({ where: { id: String(req.params.id) } });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot modify employees from other departments.' });
      }
    }
    const employee = await db.employee.update({
      where: { id: String(req.params.id) },
      data:  { permissions: filteredPermissions },
      select: {
        id: true, firstName: true, lastName: true, email: true,
        permissions: true,
        role: { select: { id: true, name: true } },
      },
    });

    res.json({ success: true, employee });
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Employee not found' });
    res.status(500).json({ error: 'Failed to update permissions' });
  }
});

// ── DELETE employee ───────────────────────────────────────────────────────────
router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await db.employee.findUnique({ where: { id: String(req.params.id) } });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot delete employees from other departments.' });
      }
    }
    await db.employee.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete employee' });
  }
});

export default router;
