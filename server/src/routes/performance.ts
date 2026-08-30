import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requireAdmin, isDeptHead, requirePermissionOrAdmin } from '../middleware/rbac.js';
import { auditMiddleware } from '../middleware/audit.js';

const router = Router();

// ── GET /api/performance ──────────────────────────────────────────────────────
// Admins see all reviews. DEPT_HEADs see only their department's reviews.
router.get('/', requirePermissionOrAdmin('page:performance'), async (req: Request, res: Response) => {
  try {

    const where: any = {};
    if (isDeptHead(req)) {
      // Restrict to own department only
      if (!req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Your account has no department assigned.' });
      }
      where.employee = { departmentId: req.user.departmentId };
    }

    const reviews = await prisma.performanceReview.findMany({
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
// Regular employees may only view their own reviews.
router.get('/employee/:employeeId', requirePermissionOrAdmin('page:performance'), async (req: Request, res: Response) => {
  try {
    const targetId  = String(req.params.employeeId);
    const isAdmin   = req.user.isTenantAdmin || req.user.isPlatformAdmin ||
      ['SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN', 'HR_MANAGER'].includes((req.user.roleName || '').toUpperCase());
    const deptHead  = isDeptHead(req);

    if (!isAdmin && !deptHead) {
      // Regular employee: can only view their own reviews
      if (targetId !== req.user.id) {
        return res.status(403).json({ error: 'Forbidden: you may only view your own performance reviews.' });
      }
    } else if (!isAdmin && deptHead) {
      // Department head: scoped to their department
      if (!req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Your account has no department assigned.' });
      }
      const targetEmp = await prisma.employee.findUnique({
        where:  { id: targetId },
        select: { departmentId: true },
      });
      if (!targetEmp) return res.status(404).json({ error: 'Employee not found' });
      if (targetEmp.departmentId !== req.user.departmentId) {
        return res.status(403).json({
          error: 'Forbidden: You may only view performance reviews for employees in your own department.',
        });
      }
    }

    const reviews = await prisma.performanceReview.findMany({
      where: { employeeId: targetId },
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
router.post('/', requirePermissionOrAdmin('page:performance'), async (req: Request, res: Response) => {
  try {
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
      const targetEmp = await prisma.employee.findUnique({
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

    const parsedScore = parseInt(score);
    const reviewDate  = date ? new Date(date) : new Date();

    // Scores > 90 trigger an automatic bonus — wrap both writes in one transaction
    // so neither can partially succeed.
    const BONUS_THRESHOLD = 90;
    const BONUS_AMOUNT    = 500; // fixed spot bonus (currency matches payroll)

    const review = await prisma.$transaction(async (tx) => {
      const created = await tx.performanceReview.create({
        data: {
          employeeId,
          score: parsedScore,
          notes,
          date: reviewDate,
        } as any,
        include: {
          employee: { select: { id: true, firstName: true, lastName: true } },
        },
      });

      if (parsedScore > BONUS_THRESHOLD) {
        await (tx.bonus as any).create({
          data: {
            tenantId:   req.user.tenantId,
            employeeId,
            amount:     BONUS_AMOUNT,
            reason:     `Performance bonus — score ${parsedScore} (review ${created.id})`,
            date:       reviewDate,
          },
        });
      }

      return created;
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
router.put('/:id', requirePermissionOrAdmin('page:performance'), async (req: Request, res: Response) => {
  try {
    const { score, notes, date } = req.body;

    // ── Department isolation for DEPT_HEAD ────────────────────────────────
    if (isDeptHead(req)) {
      if (!req.user.departmentId) {
        return res.status(403).json({ error: 'Forbidden: Your account has no department assigned.' });
      }
      const existing = await prisma.performanceReview.findUnique({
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

    const review = await prisma.performanceReview.update({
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
router.delete('/:id', requirePermissionOrAdmin('page:performance'), async (req: Request, res: Response) => {
  try {
    await prisma.performanceReview.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete review' });
  }
});

export default router;
