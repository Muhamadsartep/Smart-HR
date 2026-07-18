import { Router, Request, Response } from 'express';
import { requireAdmin, requireAdminOrDeptHead, isDeptHead } from '../middleware/rbac.js';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';

const router = Router();

// ── GET /api/performance ──────────────────────────────────────────────────────
// Admins see all reviews. DEPT_HEADs see only their department's reviews.
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);

    const where: any = {};
    if (isDeptHead(req)) {
      // Restrict to own department only
      if (!req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Your account has no department assigned.' });
      }
      where.employee = { departmentId: req.user.departmentId };
    }

    const reviews = await db.performanceReview.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true, firstName: true, lastName: true, jobTitle: true, avatar: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: { date: 'desc' },
    });
    res.json(reviews);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch reviews' });
  }
});

// ── GET /api/performance/employee/:employeeId ─────────────────────────────────
// DEPT_HEADs may only fetch reviews for employees in their own department.
router.get('/employee/:employeeId', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);

    // Department isolation: verify the target employee is in this dept head's dept
    if (isDeptHead(req)) {
      if (!req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Your account has no department assigned.' });
      }
      const targetEmp = await db.employee.findUnique({
        where:  { id: String(req.params.employeeId) },
        select: { departmentId: true },
      });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({
          error: 'Forbidden: You may only view performance reviews for employees in your own department.',
        });
      }
    }

    const reviews = await db.performanceReview.findMany({
      where: { employeeId: String(req.params.employeeId) },
      orderBy: { date: 'desc' },
    });
    res.json(reviews);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch reviews' });
  }
});

// ── POST /api/performance ─────────────────────────────────────────────────────
// Admins and DEPT_HEADs may create reviews.
// DEPT_HEADs are strictly limited to employees in their own department.
router.post('/', requireAdminOrDeptHead, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, score, notes, date } = req.body;

    if (!employeeId || score === undefined || !notes) {
      return res.status(400).json({ error: 'employeeId, score, and notes are required' });
    }
    if (score < 1 || score > 100) {
      return res.status(400).json({ error: 'Score must be between 1 and 100' });
    }

    // ── Department isolation for DEPT_HEAD ────────────────────────────────
    if (isDeptHead(req)) {
      if (!req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Your account has no department assigned.' });
      }
      const targetEmp = await db.employee.findUnique({
        where:  { id: employeeId },
        select: { departmentId: true },
      });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({
          error: 'Forbidden: You may only create performance reviews for employees in your own department.',
        });
      }
    }

    const review = await db.performanceReview.create({
      data: {
        employeeId,
        score: parseInt(score),
        notes,
        date: date ? new Date(date) : new Date(),
      } as any,
      include: {
        employee: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    res.status(201).json(review);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create review' });
  }
});

// ── PUT /api/performance/:id ──────────────────────────────────────────────────
// Admins and DEPT_HEADs may update reviews.
// DEPT_HEADs are strictly limited to reviews that belong to their own department.
router.put('/:id', requireAdminOrDeptHead, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { score, notes, date } = req.body;

    // ── Department isolation for DEPT_HEAD ────────────────────────────────
    if (isDeptHead(req)) {
      if (!req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Your account has no department assigned.' });
      }
      const existing = await db.performanceReview.findUnique({
        where:  { id: String(req.params.id) },
        select: { employee: { select: { departmentId: true } } },
      });
      if (!existing) return res.status(404).json({ error: 'Review not found' });
      if (existing.employee.departmentId !== req.user.departmentId) {
        return res.status(403).json({
          error: 'Forbidden: You may only update performance reviews for employees in your own department.',
        });
      }
    }

    const review = await db.performanceReview.update({
      where: { id: String(req.params.id) },
      data:  { score: parseInt(score), notes, date: date ? new Date(date) : undefined },
    });
    res.json(review);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update review' });
  }
});

// ── DELETE /api/performance/:id ───────────────────────────────────────────────
// Deletion remains admin-only — department heads cannot delete reviews.
router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.performanceReview.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete review' });
  }
});

export default router;
