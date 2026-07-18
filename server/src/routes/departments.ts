import { Router, Request, Response } from 'express';
import { requireAdmin } from '../middleware/rbac.js';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';
import cache, { CacheKeys, CacheTTL } from '../lib/cache.js';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.user;
    const cacheKey = CacheKeys.departments(tenantId);

    const cached = cache.get(cacheKey);
    if (cached) return res.json(cached);

    const db = createTenantPrisma(tenantId);
    const departments = await db.department.findMany({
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
    const db = createTenantPrisma(req.user.tenantId);
    const dept = await db.department.findFirst({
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
    const db = createTenantPrisma(req.user.tenantId);
    const { name, code, headId } = req.body;
    if (!name || !code) return res.status(400).json({ error: 'Name and code required' });
    const dept = await db.department.create({ data: { name, code, headId } as any });
    cache.invalidate(CacheKeys.departments(req.user.tenantId));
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
    const db = createTenantPrisma(req.user.tenantId);
    const { name, code, headId } = req.body;
    const dept = await db.department.update({
      where: { id: String(req.params.id) },
      data:  { name, code, headId },
    });
    cache.invalidate(CacheKeys.departments(req.user.tenantId));
    res.json(dept);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update department' });
  }
});

router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.department.delete({ where: { id: String(req.params.id) } });
    cache.invalidate(CacheKeys.departments(req.user.tenantId));
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete department' });
  }
});

export default router;