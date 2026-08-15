import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requireAdmin } from '../middleware/rbac.js';
import cache, { CacheKeys, CacheTTL } from '../lib/cache.js';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  try {
    const cacheKey = CacheKeys.departments();

    const cached = cache.get(cacheKey);
    if (cached) return res.json(cached);
    const departments = await prisma.department.findMany({
      include: {
        _count: { select: { employees: true } },
        employees: {
          where: { isActive: true },
          select: {
            id: true, firstName: true, lastName: true,
            jobTitle: true, avatar: true, email: true, status: true,
            role: { select: { id: true, name: true } },
          },
          orderBy: { firstName: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });

    cache.set(cacheKey, departments, CacheTTL.DEPARTMENTS);
    res.json(departments);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch departments' });
  }
});

router.get('/:id', async (req: Request, res: Response) => {
  try {
    const dept = await prisma.department.findFirst({
      where: { id: String(req.params.id) },
      include: {
        _count: { select: { employees: true } },
        employees: {
          where: { isActive: true },
          select: {
            id: true, firstName: true, lastName: true,
            jobTitle: true, avatar: true, email: true, status: true,
            role: { select: { id: true, name: true } },
          },
          orderBy: { firstName: 'asc' },
        },
      },
    });
    if (!dept) return res.status(404).json({ error: 'Department not found' });
    res.json(dept);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch department' });
  }
});

router.post('/', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { name, code, headId } = req.body;
    if (!name || !code) return res.status(400).json({ error: 'Name and code required' });
    const dept = await prisma.department.create({ data: { name, code, headId } as any });
    cache.invalidate(CacheKeys.departments());
    res.status(201).json(dept);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Department name or code already exists in this organisation' });
    }
    res.status(500).json({ error: 'Failed to create department' });
  }
});

router.put('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { name, code, headId } = req.body;
    const dept = await prisma.department.update({
      where: { id: String(req.params.id) },
      data:  { name, code, headId },
    });
    cache.invalidate(CacheKeys.departments());
    res.json(dept);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update department' });
  }
});

router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    await prisma.department.delete({ where: { id: String(req.params.id) } });
    cache.invalidate(CacheKeys.departments());
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete department' });
  }
});

export default router;