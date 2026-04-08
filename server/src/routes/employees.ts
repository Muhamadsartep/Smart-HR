import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../prisma';

const router = Router();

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
