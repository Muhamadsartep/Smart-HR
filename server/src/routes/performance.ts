import { Router, Request, Response } from 'express';
import { requireAdmin } from '../middleware/rbac';
import { createTenantPrisma } from '../lib/prismaWithTenant';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const reviews = await db.performanceReview.findMany({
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

router.get('/employee/:employeeId', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const reviews = await db.performanceReview.findMany({
      where: { employeeId: req.params.employeeId },
      orderBy: { date: 'desc' },
    });
    res.json(reviews);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch reviews' });
  }
});

router.post('/', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, score, notes, date } = req.body;

    if (!employeeId || score === undefined || !notes) {
      return res.status(400).json({ error: 'employeeId, score, and notes are required' });
    }
    if (score < 1 || score > 100) {
      return res.status(400).json({ error: 'Score must be between 1 and 100' });
    }

    const review = await db.performanceReview.create({
      data: {
        employeeId,
        score: parseInt(score),
        notes,
        date: date ? new Date(date) : new Date(),
      },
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

router.put('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { score, notes, date } = req.body;
    const review = await db.performanceReview.update({
      where: { id: req.params.id },
      data:  { score: parseInt(score), notes, date: date ? new Date(date) : undefined },
    });
    res.json(review);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update review' });
  }
});

router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.performanceReview.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete review' });
  }
});

export default router;
