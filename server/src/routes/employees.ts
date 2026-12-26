import { Router, Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import cache, { CacheKeys } from '../lib/cache.js';
import prisma from '../prisma.js';
import { filterAllowedPages } from '../config/featurePermissions.js';
import { isStrictAdmin, isHrManager, isDeptHead, requireAdmin, requireSelfOrAdmin, requirePermissionOrAdmin } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';
import { auditMiddleware } from '../middleware/audit.js';
import { createEmployeeSchema, updateEmployeeSchema } from '../schemas/index.js';
import {
  checkGlobalEnrollIdAvailable,
  getNextEnrollId,
  queueAutoSyncForNewEmployee,
  upsertUsbTemplateAndSync,
} from '../lib/biometricSync.js';

const router = Router();

// Attach the audit layer for ALL non-GET requests on /employees.
// Runs after global auth (so req.user is populated) and alongside RBAC
// without altering existing handler logic.
router.use(auditMiddleware('Employee'));
// ── Avatar upload ─────────────────────────────────────────────────────────────
const avatarsDir = path.join(__dirname, '../../uploads/avatars');
if (!fs.existsSync(avatarsDir)) fs.mkdirSync(avatarsDir, { recursive: true });

const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const uploadAvatar = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, avatarsDir),
    filename:    (_req,  file, cb) => {
      cb(null, `avatar_${randomUUID()}${path.extname(file.originalname)}`);
    } }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_AVATAR_MIMES.has(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPEG, PNG, and WebP images are allowed'));
  } });

// ── GET all employees ─────────────────────────────────────────────────────────
const SHARED_MANAGEMENT_PAGES = [
  'page:departments', 'page:staff', 'page:attendance', 'page:payroll', 
  'page:leaves', 'page:performance', 'page:roster', 'page:shifts', 
  'page:recruitment', 'page:compliance', 'page:reports', 'page:accounting', 'page:shift-swaps'
];

router.get('/', requirePermissionOrAdmin(SHARED_MANAGEMENT_PAGES), async (req: Request, res: Response) => {
  try {
    const { search, department, status, roleId, archived } = req.query;

    const page = req.query.page ? Math.max(1, parseInt(String(req.query.page), 10) || 1) : undefined;
    const rawLimit = req.query.limit ?? req.query.take;
    const isAll = req.query.all === 'true' || rawLimit === 'all' || rawLimit === '-1';
    const limit = isAll
      ? undefined
      : rawLimit !== undefined
        ? Math.min(Math.max(1, parseInt(String(rawLimit), 10) || 20), 5000)
        : (page !== undefined ? 12 : undefined);
    const offset = page !== undefined && limit !== undefined
      ? (page - 1) * limit
      : (req.query.skip ? Math.max(0, parseInt(String(req.query.skip), 10) || 0) : (req.query.offset ? Math.max(0, parseInt(String(req.query.offset), 10) || 0) : undefined));

    const where: any = {
      isActive: archived === 'true' ? false : { not: false } };
    if (search) {
      where.OR = [
        { firstName: { contains: search as string, mode: 'insensitive' } },
        { lastName:  { contains: search as string, mode: 'insensitive' } },
        { email:     { contains: search as string, mode: 'insensitive' } },
        { employeeId:{ contains: search as string, mode: 'insensitive' } },
        { biometricEnrollId: { contains: search as string, mode: 'insensitive' } },
      ];
    }
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      where.departmentId = req.user.departmentId;
    } else if (department) {
      where.departmentId = department as string;
    }
    if (status)     where.status       = (status as string).toUpperCase() as any;
    if (roleId)     where.roleId       = roleId as string;

    const [employees, total] = await Promise.all([
      prisma.employee.findMany({
        where,
        select: {
          id: true, firstName: true, lastName: true, email: true,
          phone: true, gender: true, jobTitle: true,
          employmentType: true, status: true, isActive: true,
          departmentId: true, joiningDate: true, baseSalary: true,
          employeeId: true, biometricEnrollId: true, experience: true, avatar: true,
          annualLeaveBalance: true, sickLeaveBalance: true,
          permissions: true,
          permissionGroupId: true, customPermissions: true,
          licenseNumber: true, issuingAuthority: true, licenseExpiryDate: true,
          role:       { select: { id: true, name: true, permissions: true, isTenantAdmin: true } },
          department: { select: { id: true, name: true } } },
        orderBy: { firstName: 'asc' },
        ...(limit !== undefined ? { take: limit } : {}),
        ...(offset !== undefined ? { skip: offset } : {}) }),
      prisma.employee.count({ where }),
    ]);

    res.setHeader('X-Total-Count', String(total));
    res.setHeader('X-Limit',       String(limit || 0));
    res.setHeader('X-Offset',      String(offset ?? 0));
    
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
const SAFE_EMPLOYEE_SELECT = {
  id: true,
  employeeId: true,
  biometricEnrollId: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  gender: true,
  address: true,
  avatar: true,
  roleId: true,
  jobTitle: true,
  employmentType: true,
  status: true,
  departmentId: true,
  joiningDate: true,
  baseSalary: true,
  licenseNumber: true,
  issuingAuthority: true,
  licenseExpiryDate: true,
  experience: true,
  annualLeaveBalance: true,
  sickLeaveBalance: true,
  isActive: true,
  isAttendanceExempt: true,
  canDriveFleet: true,
  mustChangePassword: true,
  twoFactorEnabled: true,
  permissions: true,
  customPermissions: true,
  permissionGroupId: true,
  createdAt: true,
  updatedAt: true,
  role:       { select: { id: true, name: true, permissions: true, isTenantAdmin: true } },
  department: { select: { id: true, name: true } },
} as const;

router.get(
  '/:id',
  (req: Request, res: Response, next: NextFunction) => {
    if (
      req.user.id === String(req.params.id) ||
      isStrictAdmin(req) ||
      isHrManager(req) ||
      isDeptHead(req)
    ) {
      return next();
    }
    return requirePermissionOrAdmin('page:staff')(req, res, next);
  },
  async (req: Request, res: Response) => {
    try {
      const targetId = String(req.params.id);
      const employee = await prisma.employee.findFirst({
        where: { id: targetId },
        select: SAFE_EMPLOYEE_SELECT,
      });
      if (!employee) return res.status(404).json({ error: 'Employee not found' });

      if (
        req.user.id !== employee.id &&
        !isStrictAdmin(req) &&
        !isHrManager(req) &&
        isDeptHead(req) &&
        employee.departmentId !== req.user.departmentId
      ) {
        return res.status(403).json({ error: 'Forbidden: You only have access to your own department.' });
      }
      res.json(employee);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch employee' });
    }
  }
);

// ── POST create employee ──────────────────────────────────────────────────────
router.post(
  '/',
  (req: Request, res: Response, next: NextFunction) => {
    if (isStrictAdmin(req) || isHrManager(req)) return next();
    return requirePermissionOrAdmin('action:staff:create')(req, res, next);
  },
  validate(createEmployeeSchema),
  async (req: Request, res: Response) => {
  try {
    const {
      firstName, lastName, email, phone, gender, address,
      roleId, jobTitle, employmentType, status,
      departmentId, joiningDate, baseSalary,
      licenseNumber, issuingAuthority, licenseExpiryDate,
      employeeId, experience,
      annualLeaveBalance, sickLeaveBalance,
      avatar, isAttendanceExempt, canDriveFleet, biometricEnrollId,
      usbTemplateBase64, fingerIndex, cardNo, fpVersion, autoSyncBiometrics } = req.body;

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
          where: { name: roleName.toUpperCase() } });
        resolvedRoleId = found?.id;
      }
      // Fall back to the tenant default role
      if (!resolvedRoleId) {
        const defaultRole = await prisma.role.findFirst({
          where: { isDefault: true } });
        resolvedRoleId = defaultRole?.id;
      }
    }

    // Validate date fields before they reach Prisma
    const parsedJoiningDate = new Date(joiningDate);
    if (isNaN(parsedJoiningDate.getTime())) {
      return res.status(400).json({ error: 'Invalid joiningDate — must be a valid ISO date string' });
    }
    const parsedLicenseExpiry = licenseExpiryDate ? new Date(licenseExpiryDate) : null;
    if (licenseExpiryDate && parsedLicenseExpiry && isNaN(parsedLicenseExpiry.getTime())) {
      return res.status(400).json({ error: 'Invalid licenseExpiryDate — must be a valid ISO date string' });
    }

    const empId = employeeId || `EMP-${Date.now().toString().slice(-6)}`;
    const passwordHash = req.body.password
      ? await bcrypt.hash(req.body.password, 12)
      : undefined;

    const salary = baseSalary !== undefined && baseSalary !== null && baseSalary !== ''
      ? parseFloat(baseSalary)
      : 0;
    if (isNaN(salary)) {
      return res.status(400).json({ error: 'Invalid baseSalary — must be a number' });
    }

    const hasUsbPayload =
      (typeof usbTemplateBase64 === 'string' && usbTemplateBase64.trim() !== '') ||
      (typeof cardNo === 'string' && cardNo.trim() !== '');

    let cleanBiometricEnrollId =
      typeof biometricEnrollId === 'string' && biometricEnrollId.trim() !== ''
        ? biometricEnrollId.trim()
        : null;

    if (!cleanBiometricEnrollId && hasUsbPayload) {
      cleanBiometricEnrollId = await getNextEnrollId('employee');
    }

    if (cleanBiometricEnrollId) {
      const avail = await checkGlobalEnrollIdAvailable(cleanBiometricEnrollId);
      if ('conflictType' in avail) {
        return res.status(409).json({
          error: `ئەم Enroll ID=${cleanBiometricEnrollId} پێشتر بۆ ${avail.conflictType === 'STUDENT' ? 'خوێندکار' : 'کارمەند'} (${avail.conflictName}) بەکارهێنراوە.`,
          code: 'DUPLICATE_ENROLL_ID',
        });
      }
    }

    const employee = await (prisma.employee as any).create({
      data: {

        firstName, lastName,
        email: email.toLowerCase().trim(),
        phone, gender, address,
        role: resolvedRoleId ? { connect: { id: resolvedRoleId } } : undefined,
        jobTitle,
        employmentType: employmentType || 'FULL_TIME',
        status:         status         || 'ACTIVE',
        department: { connect: { id: departmentId } },
        joiningDate:    parsedJoiningDate,
        baseSalary:     salary,
        licenseNumber, issuingAuthority,
        licenseExpiryDate: parsedLicenseExpiry,
        employeeId:    empId,
        biometricEnrollId: cleanBiometricEnrollId,
        experience:    experience ?? 0,
        annualLeaveBalance: annualLeaveBalance !== undefined ? parseInt(annualLeaveBalance) : 14,
        sickLeaveBalance:   sickLeaveBalance   !== undefined ? parseInt(sickLeaveBalance)   : 7,
        avatar:        avatar || null,
        passwordHash,
        isAttendanceExempt: isAttendanceExempt === true,
        canDriveFleet: canDriveFleet === true,
        // Force the new hire to set their own password on first login.
        // The /login route checks this flag and returns a 15-min temp token
        // (no auth cookie) so a session cannot be established until the
        // password has been changed.
        mustChangePassword: true },
      include: {
        role:       { select: { id: true, name: true, permissions: true } },
        department: true } });

    cache.invalidate(CacheKeys.departments());

    // Auto-save USB template (if captured during create) & queue ADMS sync
    if (cleanBiometricEnrollId) {
      try {
        const hasUsbData =
          (typeof usbTemplateBase64 === 'string' && usbTemplateBase64.trim() !== '') ||
          (typeof cardNo === 'string' && cardNo.trim() !== '');
        if (hasUsbData) {
          await upsertUsbTemplateAndSync({
            enrollId: cleanBiometricEnrollId,
            employeeId: employee.id,
            displayName: `${employee.firstName} ${employee.lastName}`,
            templateBase64: usbTemplateBase64,
            fingerIndex,
            version: fpVersion || '10.0',
            cardNo,
            autoSync: autoSyncBiometrics !== false,
            createdByUserId: req.user?.id ?? null,
          });
        } else if (autoSyncBiometrics !== false) {
          await queueAutoSyncForNewEmployee({
            employeeId: employee.id,
            enrollId: cleanBiometricEnrollId,
            displayName: `${employee.firstName} ${employee.lastName}`,
            createdByUserId: req.user?.id ?? null,
          });
        }
      } catch (syncErr) {
        console.warn('[POST /employees] Biometric auto-sync queue skipped:', syncErr);
      }
    }

    res.status(201).json(employee);
  } catch (error: any) {
    // Unique constraint violation — identify the offending field(s)
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const fields: string[] = (error.meta?.target as string[] | undefined) ?? [];
      if (fields.some(f => f.toLowerCase().includes('email'))) {
        return res.status(409).json({ error: 'Email already in use — please use a different email address' });
      }
      if (fields.some(f => f.toLowerCase().includes('employeeid'))) {
        return res.status(409).json({ error: 'Employee ID already in use — please use a different employee ID' });
      }
      if (fields.some(f => f.toLowerCase().includes('biometricenrollid'))) {
        return res.status(409).json({ error: 'Biometric Enroll ID already in use — please use a different ID' });
      }
      return res.status(409).json({ error: 'A field conflicts with an existing record — check email or employee ID' });
    }
    // Value too long for a column
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2000') {
      return res.status(400).json({ error: `Value too long for field: ${error.meta?.column_name ?? 'unknown'}` });
    }
    // Validation error from Prisma (missing required field, wrong type, etc.)
    if (error instanceof Prisma.PrismaClientValidationError) {
      console.error('[POST /employees] Prisma validation error:', error.message);
      return res.status(400).json({ error: 'Invalid data — check all required fields and their types' });
    }
    console.error('[POST /employees] Unexpected error:', error);
    res.status(500).json({ error: 'Failed to create employee' });
  }
});

// ── PUT update employee ───────────────────────────────────────────────────────
router.put(
  '/:id',
  requireSelfOrAdmin('id'),
  (req: Request, res: Response, next: NextFunction) => {
    if (isStrictAdmin(req) || isHrManager(req)) return next();
    return requirePermissionOrAdmin('page:staff')(req, res, next);
  },
  validate(updateEmployeeSchema),
  async (req: Request, res: Response) => {
  try {
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await prisma.employee.findUnique({ where: { id: String(req.params.id) } });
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
    const isAdmin = isStrictAdmin(req) || isHrManager(req);

    let {
      firstName, lastName, email, phone, gender, address,
      roleId, jobTitle, employmentType, status,
      departmentId, baseSalary, experience, password, permissionGroupId,
      isAttendanceExempt, canDriveFleet, biometricEnrollId,
      usbTemplateBase64, fingerIndex, cardNo, fpVersion, autoSyncBiometrics
    } = req.body;

    if (!isAdmin) {
      roleId = undefined;
      status = undefined;
      departmentId = undefined;
      baseSalary = undefined;
      jobTitle = undefined;
      employmentType = undefined;
      experience = undefined;
      permissionGroupId = undefined;
      isAttendanceExempt = undefined; // only admins may change exemption status
      canDriveFleet = undefined;
      biometricEnrollId = undefined;
    }

    const cleanBiometricEnrollId =
      biometricEnrollId === undefined
        ? undefined
        : (typeof biometricEnrollId === 'string' && biometricEnrollId.trim() !== ''
            ? biometricEnrollId.trim()
            : null);

    if (cleanBiometricEnrollId) {
      const avail = await checkGlobalEnrollIdAvailable(cleanBiometricEnrollId, {
        employeeId: String(req.params.id),
      });
      if ('conflictType' in avail) {
        return res.status(409).json({
          error: `ئەم Enroll ID=${cleanBiometricEnrollId} پێشتر بۆ ${avail.conflictType === 'STUDENT' ? 'خوێندکار' : 'کارمەند'} (${avail.conflictName}) بەکارهێنراوە.`,
          code: 'DUPLICATE_ENROLL_ID',
        });
      }
    }

    // Hash the password if provided (10 rounds as per security requirement)
    let passwordHash: string | undefined = undefined;
    if (password && password.trim() !== '') {
      passwordHash = await bcrypt.hash(password, 10);
    }

    const employee = await prisma.employee.update({
      where: { id: String(req.params.id) },
      data: {
        firstName, lastName,
        email: email ? email.toLowerCase().trim() : undefined,
        role: roleId ? { connect: { id: roleId } } : undefined,
        jobTitle, employmentType, status,
        department: departmentId ? { connect: { id: departmentId } } : undefined,
        baseSalary: baseSalary !== undefined ? parseFloat(baseSalary) : undefined,
        experience,
        passwordHash,
        permissionGroup: permissionGroupId === null ? { disconnect: true } : (permissionGroupId ? { connect: { id: permissionGroupId } } : undefined),
        ...(permissionGroupId === null && { customPermissions: {} }), // Reset custom permissions when group is removed
        ...(isAttendanceExempt !== undefined && { isAttendanceExempt: Boolean(isAttendanceExempt) }),
        ...(canDriveFleet !== undefined && { canDriveFleet: Boolean(canDriveFleet) }),
        ...(cleanBiometricEnrollId !== undefined && { biometricEnrollId: cleanBiometricEnrollId }),
      },
      include: {
        role:       { select: { id: true, name: true, permissions: true } },
        department: true } });

    cache.invalidate(CacheKeys.departments());

    if (
      isAdmin &&
      employee.biometricEnrollId &&
      ((typeof usbTemplateBase64 === 'string' && usbTemplateBase64.trim() !== '') ||
        (typeof cardNo === 'string' && cardNo.trim() !== ''))
    ) {
      try {
        await upsertUsbTemplateAndSync({
          enrollId: employee.biometricEnrollId,
          employeeId: employee.id,
          displayName: `${employee.firstName} ${employee.lastName}`,
          templateBase64: usbTemplateBase64,
          fingerIndex,
          version: fpVersion || '10.0',
          cardNo,
          autoSync: autoSyncBiometrics !== false,
          createdByUserId: req.user?.id ?? null,
        });
      } catch (syncErr) {
        console.warn('[PUT /employees/:id] Biometric sync skipped:', syncErr);
      }
    }

    res.json(employee);
  } catch (error: any) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') {
        return res.status(404).json({ error: 'Employee not found' });
      }
      if (error.code === 'P2002') {
        const fields: string[] = (error.meta?.target as string[] | undefined) ?? [];
        if (fields.some(f => f.toLowerCase().includes('email'))) {
          return res.status(409).json({ error: 'Email already in use — please use a different email address' });
        }
        if (fields.some(f => f.toLowerCase().includes('biometricenrollid'))) {
          return res.status(409).json({ error: 'Biometric Enroll ID already in use — please use a different ID' });
        }
        return res.status(409).json({ error: 'A field conflicts with an existing record' });
      }
    }
    if (error instanceof Prisma.PrismaClientValidationError) {
      return res.status(400).json({ error: 'Invalid data — check all fields and their types' });
    }
    console.error('[PUT /employees/:id] Unexpected error:', error);
    res.status(500).json({ error: 'Failed to update employee' });
  }
});

// ── PATCH archive employee ────────────────────────────────────────────────────
router.patch('/:id/archive', requirePermissionOrAdmin('action:staff:delete'), async (req: Request, res: Response) => {
  try {
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await prisma.employee.findUnique({ where: { id: String(req.params.id) } });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot archive employees from other departments.' });
      }
    }
    const employee = await prisma.employee.update({
      where: { id: String(req.params.id) },
      data:  { isActive: false },
      include: { department: { select: { id: true, name: true } } } });
    cache.invalidate(CacheKeys.departments());
    res.json({ success: true, employee });
  } catch (error) {
    res.status(500).json({ error: 'Failed to archive employee' });
  }
});

// ── PATCH restore employee ────────────────────────────────────────────────────
router.patch('/:id/restore', requirePermissionOrAdmin('action:staff:delete'), async (req: Request, res: Response) => {
  try {
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await prisma.employee.findUnique({ where: { id: String(req.params.id) } });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot restore employees from other departments.' });
      }
    }
    const employee = await prisma.employee.update({
      where: { id: String(req.params.id) },
      data:  { isActive: true },
      include: { department: { select: { id: true, name: true } } } });
    cache.invalidate(CacheKeys.departments());
    res.json({ success: true, employee });
  } catch (error) {
    res.status(500).json({ error: 'Failed to restore employee' });
  }
});

// ── PATCH avatar — re-issues JWT so avatar persists in session ────────────────
router.patch('/:id/avatar', uploadAvatar.single('avatar'), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await prisma.employee.findUnique({ where: { id } });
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
    const isAuthorized = req.user.isTenantAdmin || ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'HR', 'HR MANAGER', 'سەرپەرشتیار', 'بەڕێوەبەری گشتی', 'بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان'].includes((req.user.roleName || '').toUpperCase()) || ['سەرپەرشتیار', 'بەڕێوەبەری گشتی', 'بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان'].includes(req.user.roleName || '');
    if (!isOwner && !isAuthorized && !isDeptHead) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(403).json({ error: 'Forbidden: You do not have permission to change this avatar' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const avatarUrl = `/api/uploads/avatars/${req.file.filename}`;

    await prisma.employee.update({
      where: { id },
      data:  { avatar: avatarUrl } });

    // Cookie-based auth: no JWT in the response. Clients should call
    // /api/auth/me afterwards if they need refreshed claims.
    res.json({ avatarUrl });
  } catch (error) {
    if (req.file) fs.unlink(req.file.path, () => {});
    res.status(500).json({ error: 'Failed to upload avatar' });
  }
});

// ── PATCH role — tenant admin only ────────────────────────────────────────────
router.patch('/:id/role', requirePermissionOrAdmin('action:roles:manage'), async (req: Request, res: Response) => {
  try {
    const isAuthorized =
      isStrictAdmin(req) ||
      req.user.isTenantAdmin ||
      req.user.isPlatformAdmin ||
      ['SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN', 'سەرپەرشتیار', 'بەڕێوەبەری گشتی'].includes((req.user.roleName || '').toUpperCase()) ||
      ['سەرپەرشتیار', 'بەڕێوەبەری گشتی'].includes(req.user.roleName || '') ||
      req.user.customPermissions?.['action:roles:manage'] === true;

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
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await prisma.employee.findUnique({ where: { id: String(req.params.id) } });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot modify employees from other departments.' });
      }
    }

    // Resolve role: by ID first, otherwise by name (case-insensitive)
    const role = roleId
      ? await prisma.role.findFirst({ where: { id: roleId } })
      : await prisma.role.findFirst({
          where: { name: roleNameInput!.toUpperCase() } });

    if (!role) {
      return res.status(404).json({
        error: roleId
          ? 'Role not found in this organisation'
          : `Role "${roleNameInput}" not found in this organisation` });
    }

    const upperName = (role.name || '').toUpperCase();
    const isHrRole = ['HR_MANAGER', 'HR MANAGER', 'HR', 'سەرچاوە مرۆییەکان', 'بەڕێوەبەری سەرچاوە مرۆییەکان'].includes(upperName) ||
      ['سەرچاوە مرۆییەکان', 'بەڕێوەبەری سەرچاوە مرۆییەکان'].includes(role.name || '');

    if (isHrRole && role.isTenantAdmin) {
      await prisma.role.update({
        where: { id: role.id },
        data: { isTenantAdmin: false }
      });
      role.isTenantAdmin = false;
    }

    const employee = await (prisma.employee as any).update({
      where: { id: String(req.params.id) },
      data:  { role: { connect: { id: role.id } } },
      select: {
        id: true, firstName: true, lastName: true, email: true, jobTitle: true,
        role: { select: { id: true, name: true } },
        department: { select: { name: true } } } });

    res.json({
      success:  true,
      employee: { ...employee, role: employee.role?.name ?? null } });
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Employee not found' });
    console.error('PATCH /employees/:id/role failed:', error);
    res.status(500).json({ error: error?.message || 'Failed to update role' });
  }
});

// ── PUT permissions — tenant admin only ───────────────────────────────────────
router.put('/:id/permissions', requirePermissionOrAdmin('action:roles:manage'), async (req: Request, res: Response) => {
  try {
    const canUpdatePerms =
      isStrictAdmin(req) ||
      req.user.isTenantAdmin ||
      req.user.isPlatformAdmin ||
      req.user.customPermissions?.['action:roles:manage'] === true;

    if (!canUpdatePerms) {
      return res.status(403).json({ error: 'Forbidden: only administrators may update permissions' });
    }

    const { customPermissions } = req.body as { customPermissions: Record<string, boolean> };
    if (!customPermissions || typeof customPermissions !== 'object' || Array.isArray(customPermissions)) {
      return res.status(400).json({ error: 'customPermissions must be a JSON object' });
    }

    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await prisma.employee.findUnique({ where: { id: String(req.params.id) } });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot modify employees from other departments.' });
      }
    }
    
    // We no longer filter by enabledFeatures on save, since we're saving the full JSON map
    // The UI will simply not render toggles for disabled features.

    const employee = await prisma.employee.update({
      where: { id: String(req.params.id) },
      data:  { customPermissions },
      select: {
        id: true, firstName: true, lastName: true, email: true,
        customPermissions: true,
        role: { select: { id: true, name: true } } } });

    res.json({ success: true, employee });
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Employee not found' });
    res.status(500).json({ error: 'Failed to update permissions' });
  }
});

// ── DELETE employee ───────────────────────────────────────────────────────────
router.delete('/:id', requirePermissionOrAdmin('action:staff:delete'), async (req: Request, res: Response) => {
  try {
    const isDeptHead = (req.user.role || '').toUpperCase() === 'DEPARTMENT_HEAD' || (req.user.role || '').toUpperCase() === 'DEPT_HEAD';
    if (isDeptHead) {
      const targetEmp = await prisma.employee.findUnique({ where: { id: String(req.params.id) } });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: You cannot delete employees from other departments.' });
      }
    }
    try {
      await prisma.employee.delete({ where: { id: String(req.params.id) } });
    } catch (deleteError: any) {
      if (deleteError.code === 'P2003') {
        return res.status(409).json({ error: 'Cannot delete employee with existing associated records' });
      }
      throw deleteError;
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete employee' });
  }
});

export default router;
