import { Prisma } from '@prisma/client';
import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { requirePermissionOrAdmin } from '../middleware/rbac.js';
import prisma from '../prisma.js';

const router = Router();

// ── Kanban status state machine ───────────────────────────────────────────────
const CANDIDATE_STATUS_TRANSITIONS: Record<string, string[]> = {
  APPLIED:    ['INTERVIEW', 'REJECTED'],
  INTERVIEW:  ['PROBATION', 'REJECTED'],
  PROBATION:  ['HIRED',     'REJECTED'],
  HIRED:      [],
  REJECTED:   [],
};

// ── GET /api/candidates ───────────────────────────────────────────────────────
router.get('/', requirePermissionOrAdmin('page:recruitment'), async (req: Request, res: Response) => {
  try {
    const { status, departmentId } = req.query;
    const where: any = {};
    if (status)       where.status               = status as string;
    if (departmentId) where.appliedDepartmentId  = departmentId as string;

    const candidates = await prisma.candidate.findMany({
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
router.get('/:id', requirePermissionOrAdmin('page:recruitment'), async (req: Request, res: Response) => {
  try {
    const candidate = await prisma.candidate.findFirst({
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
router.post('/', requirePermissionOrAdmin('page:recruitment'), async (req: Request, res: Response) => {
  try {
    const { firstName, lastName, email, phone, cvUrl, cvFileName, appliedDepartmentId, notes } = req.body;
    if (!firstName || !lastName || !email || !appliedDepartmentId) {
      return res.status(400).json({ error: 'firstName, lastName, email, and appliedDepartmentId are required' });
    }

    const candidate = await prisma.candidate.create({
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
router.patch('/:id/status', requirePermissionOrAdmin('page:recruitment'), async (req: Request, res: Response) => {
  try {
    const { status, probationEndDate, notes } = req.body;

    const candidate = await prisma.candidate.findFirst({ where: { id: String(req.params.id) } });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });

    const allowed = CANDIDATE_STATUS_TRANSITIONS[candidate.status] ?? [];
    if (!allowed.includes(status)) {
      return res.status(400).json({
        error:         `Invalid transition: cannot move from ${candidate.status} to ${status}.`,
        currentStatus: candidate.status,
        allowedNext:   allowed,
      });
    }

    const data: any = { status };
    if (probationEndDate) data.probationEndDate = new Date(probationEndDate);
    if (notes !== undefined) data.notes = notes;

    const updated = await prisma.candidate.update({
      where: { id: String(req.params.id) },
      data,
      include: { department: { select: { id: true, name: true } } },
    });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update candidate status' });
  }
});

// ── POST /api/candidates/:id/hire ─────────────────────────────────────────────
router.post('/:id/hire', requirePermissionOrAdmin('page:recruitment'), async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.user;

    const candidate = await prisma.candidate.findFirst({ where: { id: String(req.params.id) } });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });
    if (candidate.status === 'HIRED') {
      return res.status(400).json({ error: 'Candidate is already hired' });
    }

    const { jobTitle = 'Staff', baseSalary = 0, roleId } = req.body;
    if (!roleId) return res.status(400).json({ error: 'roleId is required to hire a candidate' });

    // Race-condition-safe employee ID: UUID-derived, no count-based sequencing
    const employeeId = `EMP-${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;

    // Default password = first name + last 4 digits of UUID suffix, hashed
    const defaultPassword = `${candidate.firstName.toLowerCase()}${employeeId.slice(-4)}`;
    const passwordHash = await bcrypt.hash(defaultPassword, 12);

    const [employee] = await prisma.$transaction([
      prisma.employee.create({
        data: {
          tenantId:           req.user.tenantId,
          employeeId,
          firstName:          candidate.firstName,
          lastName:           candidate.lastName,
          email:              candidate.email,
          phone:              candidate.phone ?? undefined,
          jobTitle,
          roleId,
          departmentId:       candidate.appliedDepartmentId,
          joiningDate:        new Date(),
          baseSalary:         parseFloat(String(baseSalary)),
          status:             'ACTIVE',
          passwordHash,
          mustChangePassword: true,
          annualLeaveBalance: 14,
          sickLeaveBalance:   7,
        } as any,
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
router.delete('/:id', requirePermissionOrAdmin('page:recruitment'), async (req: Request, res: Response) => {
  try {
    await prisma.candidate.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete candidate' });
  }
});

export default router;
