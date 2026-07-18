import { EmployeeStatus } from '@prisma/client';
import { Router, Request, Response } from 'express';
import { requireAdmin } from '../middleware/rbac.js';
import prisma from '../prisma.js';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';

const router = Router();

// ── GET /api/candidates ───────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { status, departmentId } = req.query;
    const where: any = {};
    if (status)       where.status               = status as string;
    if (departmentId) where.appliedDepartmentId  = departmentId as string;

    const candidates = await db.candidate.findMany({
      where,
      include: { department: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(candidates);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch candidates' });
  }
});

// ── GET /api/candidates/:id ───────────────────────────────────────────────────
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const candidate = await db.candidate.findFirst({
      where: { id: String(req.params.id) },
      include: { department: { select: { id: true, name: true } } },
    });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });
    res.json(candidate);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch candidate' });
  }
});

// ── POST /api/candidates ──────────────────────────────────────────────────────
router.post('/', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { firstName, lastName, email, phone, cvUrl, cvFileName, appliedDepartmentId, notes } = req.body;
    if (!firstName || !lastName || !email || !appliedDepartmentId) {
      return res.status(400).json({ error: 'firstName, lastName, email, and appliedDepartmentId are required' });
    }

    const candidate = await db.candidate.create({
      data: { firstName, lastName, email, phone, cvUrl: cvUrl || '', cvFileName, appliedDepartmentId, notes } as any,
      include: { department: { select: { id: true, name: true } } },
    });
    res.status(201).json(candidate);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'A candidate with this email already exists in this organisation' });
    }
    console.error(error);
    res.status(500).json({ error: 'Failed to create candidate' });
  }
});

// ── PATCH /api/candidates/:id/status ─────────────────────────────────────────
router.patch('/:id/status', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { status, probationEndDate, notes } = req.body;
    const validStatuses = ['APPLIED', 'INTERVIEW', 'PROBATION', 'HIRED', 'REJECTED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }

    const data: any = { status };
    if (probationEndDate) data.probationEndDate = new Date(probationEndDate);
    if (notes !== undefined) data.notes = notes;

    const candidate = await db.candidate.update({
      where: { id: String(req.params.id) },
      data,
      include: { department: { select: { id: true, name: true } } },
    });
    res.json(candidate);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update candidate status' });
  }
});

// ── POST /api/candidates/:id/hire ─────────────────────────────────────────────
router.post('/:id/hire', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { tenantId } = req.user;

    const candidate = await db.candidate.findFirst({ where: { id: String(req.params.id) } });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });
    if (candidate.status === 'HIRED') {
      return res.status(400).json({ error: 'Candidate is already hired' });
    }

    const { jobTitle = 'Staff', baseSalary = 0, roleId } = req.body;
    if (!roleId) return res.status(400).json({ error: 'roleId is required to hire a candidate' });

    // Generate unique employee ID within this tenant
    const count = await db.employee.count();
    let empNum = count + 1;
    let employeeId = `EMP-${String(empNum).padStart(4, '0')}`;
    while (await db.employee.findFirst({ where: { employeeId } })) {
      empNum++;
      employeeId = `EMP-${String(empNum).padStart(4, '0')}`;
    }

    const [employee] = await prisma.$transaction([
      prisma.employee.create({
        data: {
          tenantId,
          employeeId,
          firstName:    candidate.firstName,
          lastName:     candidate.lastName,
          email:        candidate.email,
          phone:        candidate.phone ?? undefined,
          jobTitle,
          roleId,
          departmentId: candidate.appliedDepartmentId,
          joiningDate:  new Date(),
          baseSalary:   parseFloat(String(baseSalary)),
          status: EmployeeStatus.ACTIVE,
        },
      }),
      prisma.candidate.update({
        where: { id: candidate.id },
        data:  { status: 'HIRED' },
      }),
    ]);

    res.status(201).json({
      employee,
      message: `${candidate.firstName} ${candidate.lastName} successfully hired as ${employeeId}`,
    });
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'An employee with this email already exists in this organisation' });
    }
    console.error('Hire error:', error);
    res.status(500).json({ error: 'Failed to hire candidate' });
  }
});

// ── DELETE /api/candidates/:id ────────────────────────────────────────────────
router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.candidate.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete candidate' });
  }
});

export default router;
