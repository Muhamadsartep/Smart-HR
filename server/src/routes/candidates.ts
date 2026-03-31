import { Router, Request, Response } from 'express';
import prisma from '../prisma';

const router = Router();

// ── GET /api/candidates ──────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const { status, departmentId } = req.query;
    const where: any = {};
    if (status) where.status = status as string;
    if (departmentId) where.appliedDepartmentId = departmentId as string;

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

// ── GET /api/candidates/:id ──────────────────────────────────────────────────
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const candidate = await prisma.candidate.findUnique({
      where: { id: req.params.id as string },
      include: { department: { select: { id: true, name: true } } },
    });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });
    res.json(candidate);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch candidate' });
  }
});

// ── POST /api/candidates ─────────────────────────────────────────────────────
router.post('/', async (req: Request, res: Response) => {
  try {
    const { firstName, lastName, email, phone, cvUrl, cvFileName, appliedDepartmentId, notes } = req.body;
    if (!firstName || !lastName || !email || !appliedDepartmentId) {
      return res.status(400).json({ error: 'firstName, lastName, email, and appliedDepartmentId are required' });
    }

    const candidate = await prisma.candidate.create({
      data: { firstName, lastName, email, phone, cvUrl: cvUrl || '', cvFileName, appliedDepartmentId, notes },
      include: { department: { select: { id: true, name: true } } },
    });
    res.status(201).json(candidate);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'A candidate with this email already exists' });
    }
    console.error(error);
    res.status(500).json({ error: 'Failed to create candidate' });
  }
});

// ── PATCH /api/candidates/:id/status ────────────────────────────────────────
router.patch('/:id/status', async (req: Request, res: Response) => {
  try {
    const { status, probationEndDate, notes } = req.body;
    const validStatuses = ['APPLIED', 'INTERVIEW', 'PROBATION', 'HIRED', 'REJECTED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }

    const data: any = { status };
    if (probationEndDate) data.probationEndDate = new Date(probationEndDate);
    if (notes !== undefined) data.notes = notes;

    const candidate = await prisma.candidate.update({
      where: { id: req.params.id as string },
      data,
      include: { department: { select: { id: true, name: true } } },
    });
    res.json(candidate);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update candidate status' });
  }
});

// ── POST /api/candidates/:id/hire ────────────────────────────────────────────
// Creates an Employee from the candidate data and marks candidate as HIRED
router.post('/:id/hire', async (req: Request, res: Response) => {
  try {
    const candidate = await prisma.candidate.findUnique({
      where: { id: req.params.id as string },
    });
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });
    if (candidate.status === 'HIRED') {
      return res.status(400).json({ error: 'Candidate is already hired' });
    }

    const { jobTitle = 'Staff', baseSalary = 0, role = 'STAFF' } = req.body;

    // Generate a unique employee ID
    const count = await prisma.employee.count();
    let employeeId = `EMP-${String(count + 1).padStart(4, '0')}`;
    // Ensure uniqueness
    let suffix = count + 1;
    while (await prisma.employee.findUnique({ where: { employeeId } })) {
      suffix++;
      employeeId = `EMP-${String(suffix).padStart(4, '0')}`;
    }

    const [employee] = await prisma.$transaction([
      prisma.employee.create({
        data: {
          employeeId,
          firstName: candidate.firstName,
          lastName: candidate.lastName,
          email: candidate.email,
          phone: candidate.phone ?? undefined,
          jobTitle,
          role,
          departmentId: candidate.appliedDepartmentId,
          joiningDate: new Date(),
          baseSalary: parseFloat(String(baseSalary)),
          status: 'ACTIVE',
        },
      }),
      prisma.candidate.update({
        where: { id: candidate.id },
        data: { status: 'HIRED' },
      }),
    ]);

    res.status(201).json({ employee, message: `${candidate.firstName} ${candidate.lastName} successfully hired as ${employeeId}` });
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'An employee with this email already exists' });
    }
    console.error('Hire error:', error);
    res.status(500).json({ error: 'Failed to hire candidate' });
  }
});

// ── DELETE /api/candidates/:id ───────────────────────────────────────────────
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    await prisma.candidate.delete({ where: { id: req.params.id as string } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete candidate' });
  }
});

export default router;
