import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import prisma from '../prisma';

const router = Router();

const JWT_SECRET    = process.env.JWT_SECRET   || 'hospital-hr-dev-secret-2024';
const JWT_EXPIRES_IN = '8h';

// ── Avatar upload multer config ──────────────────────────────────────────────
const avatarsDir = path.join(__dirname, '../../../uploads/avatars');
if (!fs.existsSync(avatarsDir)) fs.mkdirSync(avatarsDir, { recursive: true });

const avatarStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, avatarsDir),
  filename:    (_req,  file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `avatar_${Date.now()}${ext}`);
  },
});

const uploadAvatar = multer({
  storage: avatarStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  },
});

// GET all employees — active by default; ?archived=true for deactivated
router.get('/', async (req: Request, res: Response) => {
  try {
    const { search, department, status, role, archived } = req.query;

    const where: any = {
      isActive: archived === 'true' ? false : true,
    };
    if (search) {
      where.OR = [
        { firstName: { contains: search as string, mode: 'insensitive' } },
        { lastName: { contains: search as string, mode: 'insensitive' } },
        { email: { contains: search as string, mode: 'insensitive' } },
        { employeeId: { contains: search as string, mode: 'insensitive' } },
      ];
    }
    if (department) where.departmentId = department as string;
    if (status) where.status = status as string;
    if (role) where.role = role as string;

    const employees = await prisma.employee.findMany({
      where,
      select: {
        id: true, firstName: true, lastName: true, email: true,
        phone: true, gender: true, role: true, jobTitle: true,
        employmentType: true, status: true, isActive: true,
        departmentId: true, joiningDate: true, baseSalary: true,
        employeeId: true, experience: true, avatar: true,
        annualLeaveBalance: true, sickLeaveBalance: true,
        allowedPages: true,
        licenseNumber: true, issuingAuthority: true, licenseExpiryDate: true,
        department: { select: { id: true, name: true } },
      },
      orderBy: { firstName: 'asc' },
    });

    res.json(employees);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch employees' });
  }
});

// GET single employee
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const employee = await prisma.employee.findUnique({
      where: { id: req.params.id },
      include: { department: true }
    });
    if (!employee) return res.status(404).json({ error: 'Employee not found' });
    res.json(employee);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch employee' });
  }
});

// POST create employee
router.post('/', async (req: Request, res: Response) => {
  try {
    const {
      firstName, lastName, email, phone, gender, address,
      role, jobTitle, employmentType, status,
      departmentId, joiningDate, baseSalary,
      licenseNumber, issuingAuthority, licenseExpiryDate,
      employeeId, experience,
      annualLeaveBalance, sickLeaveBalance
    } = req.body;

    if (!firstName || !lastName || !email || !departmentId || !joiningDate || !baseSalary || !jobTitle) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // Auto-generate employeeId if not provided
    const empId = employeeId || `EMP-${Date.now().toString().slice(-6)}`;

    // Hash password if provided
    const passwordHash = req.body.password
      ? await bcrypt.hash(req.body.password, 12)
      : undefined;

    const employee = await prisma.employee.create({
      data: {
        firstName, lastName, email, phone, gender, address,
        role: role || 'STAFF',
        jobTitle,
        employmentType: employmentType || 'FULL_TIME',
        status: status || 'ACTIVE',
        departmentId,
        joiningDate: new Date(joiningDate),
        baseSalary: parseFloat(baseSalary),
        licenseNumber, issuingAuthority,
        licenseExpiryDate: licenseExpiryDate ? new Date(licenseExpiryDate) : null,
        employeeId: empId,
        experience: experience || 0,
        annualLeaveBalance: annualLeaveBalance !== undefined ? parseInt(annualLeaveBalance) : 14,
        sickLeaveBalance: sickLeaveBalance !== undefined ? parseInt(sickLeaveBalance) : 7,
        passwordHash,
      },
      include: { department: true }
    });

    res.status(201).json(employee);
  } catch (error: any) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'Employee with this email or ID already exists' });
    console.error(error);
    res.status(500).json({ error: 'Failed to create employee' });
  }
});

// PUT update employee
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const {
      firstName, lastName, email, phone, gender, address,
      role, jobTitle, employmentType, status,
      departmentId, baseSalary, experience
    } = req.body;

    const employee = await prisma.employee.update({
      where: { id: req.params.id },
      data: {
        firstName, lastName, email, phone, gender, address,
        role, jobTitle, employmentType, status, departmentId,
        baseSalary: baseSalary ? parseFloat(baseSalary) : undefined,
        experience
      },
      include: { department: true }
    });

    res.json(employee);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update employee' });
  }
});

// PATCH archive (deactivate) employee — keeps all payroll/leave history
router.patch('/:id/archive', async (req: Request, res: Response) => {
  try {
    const employee = await prisma.employee.update({
      where: { id: req.params.id },
      data: { isActive: false },
      include: { department: { select: { id: true, name: true } } },
    });
    res.json({ success: true, employee });
  } catch (error) {
    res.status(500).json({ error: 'Failed to archive employee' });
  }
});

// PATCH restore (re-activate) archived employee
router.patch('/:id/restore', async (req: Request, res: Response) => {
  try {
    const employee = await prisma.employee.update({
      where: { id: req.params.id },
      data: { isActive: true },
      include: { department: { select: { id: true, name: true } } },
    });
    res.json({ success: true, employee });
  } catch (error) {
    res.status(500).json({ error: 'Failed to restore employee' });
  }
});

// PATCH update avatar — re-issues JWT with updated avatar so session persists across refreshes
router.patch('/:id/avatar', uploadAvatar.single('avatar'), async (req: Request, res: Response) => {
  try {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(401).json({ error: 'Unauthorized' });
    }

    let caller: any;
    try {
      caller = jwt.verify(auth.slice(7), JWT_SECRET);
    } catch {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(401).json({ error: 'Invalid token' });
    }

    const { id } = req.params;
    const isOwner = (caller as any).sub === id;
    const isAdmin = ['SUPER_ADMIN', 'HR_MANAGER'].includes((caller as any).role);
    if (!isOwner && !isAdmin) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(403).json({ error: 'Forbidden' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const avatarUrl = `/uploads/avatars/${req.file.filename}`;

    const employee = await prisma.employee.update({
      where: { id },
      data: { avatar: avatarUrl },
    });

    const payload = {
      sub:               employee.id,
      email:             employee.email,
      role:              employee.role,
      name:              `${employee.firstName} ${employee.lastName}`,
      departmentId:      employee.departmentId,
      avatar:            avatarUrl,
      annualLeaveBalance: employee.annualLeaveBalance,
      sickLeaveBalance:  employee.sickLeaveBalance,
    };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

    res.json({ avatarUrl, token });
  } catch (error) {
    if (req.file) fs.unlink(req.file.path, () => {});
    res.status(500).json({ error: 'Failed to upload avatar' });
  }
});

// PATCH /:id/role — SUPER_ADMIN only: change an employee's system role
router.patch('/:id/role', async (req: Request, res: Response) => {
  try {
    // ── Authenticate ────────────────────────────────────────────────────
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    let caller: any;
    try {
      caller = jwt.verify(auth.slice(7), JWT_SECRET);
    } catch {
      return res.status(401).json({ error: 'Invalid token' });
    }

    // ── Authorise: SUPER_ADMIN only ─────────────────────────────────────
    if ((caller as any).role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Forbidden: only SUPER_ADMIN may change roles' });
    }

    // ── Validate payload ────────────────────────────────────────────────
    const VALID_ROLES = ['SUPER_ADMIN', 'HR_MANAGER', 'DEPT_HEAD', 'STAFF', 'ACCOUNTING'];
    const { role } = req.body as { role: string };
    if (!role || !VALID_ROLES.includes(role)) {
      return res.status(400).json({ error: `role must be one of: ${VALID_ROLES.join(', ')}` });
    }

    // ── Prevent self-demotion ───────────────────────────────────────────
    if ((caller as any).sub === req.params.id && role !== 'SUPER_ADMIN') {
      return res.status(400).json({ error: 'Cannot change your own role away from SUPER_ADMIN' });
    }

    // ── Update ──────────────────────────────────────────────────────────
    const employee = await prisma.employee.update({
      where: { id: req.params.id },
      data:  { role: role as any },
      select: { id: true, firstName: true, lastName: true, email: true, role: true, jobTitle: true,
                department: { select: { name: true } } },
    });

    res.json({ success: true, employee });
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Employee not found' });
    res.status(500).json({ error: 'Failed to update role' });
  }
});

// PATCH /api/employees/:id/page-access — SUPER_ADMIN only
router.patch('/:id/page-access', async (req: Request, res: Response) => {
  try {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    let caller: any;
    try {
      caller = jwt.verify(auth.slice(7), JWT_SECRET);
    } catch {
      return res.status(401).json({ error: 'Invalid token' });
    }
    if ((caller as any).role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Forbidden: only SUPER_ADMIN may update page access' });
    }
    const { allowedPages } = req.body as { allowedPages: string[] };
    if (!Array.isArray(allowedPages)) {
      return res.status(400).json({ error: 'allowedPages must be an array of strings' });
    }
    const employee = await prisma.employee.update({
      where: { id: req.params.id },
      data: { allowedPages },
      select: { id: true, firstName: true, lastName: true, email: true, role: true, allowedPages: true },
    });
    res.json({ success: true, employee });
  } catch (error: any) {
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Employee not found' });
    res.status(500).json({ error: 'Failed to update page access' });
  }
});

// DELETE employee
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    await prisma.employee.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete employee' });
  }
});

export default router;
