import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requirePermissionOrAdmin, isHrManager } from '../middleware/rbac.js';

const router = Router();

// ── LIST ──────────────────────────────────────────────────────────────────────
// GET /api/project-sites[?all=true]
// All authenticated users can list active sites for their own tenant.
// Admins/HR can pass ?all=true to include deactivated sites.
router.get('/', async (req: Request, res: Response) => {
  try {
    const tenantId = req.user.tenantId;
    const showAll = req.query.all === 'true' && (req.user.isTenantAdmin || isHrManager(req));
    const sites = await prisma.projectSite.findMany({
      where: showAll
        ? { tenantId }
        : { tenantId, isActive: true },
      orderBy: { name: 'asc' },
    });
    res.json(sites);
  } catch (error) {
    console.error('GET /project-sites error:', error);
    res.status(500).json({ error: 'Failed to fetch project sites' });
  }
});

// ── GET ONE ───────────────────────────────────────────────────────────────────
// GET /api/project-sites/:id
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const siteId = req.params.id as string;
    const site = await prisma.projectSite.findFirst({
      where: { id: siteId, tenantId: req.user.tenantId },
    });
    if (!site) return res.status(404).json({ error: 'Project site not found' });
    res.json(site);
  } catch (error) {
    console.error('GET /project-sites/:id error:', error);
    res.status(500).json({ error: 'Failed to fetch project site' });
  }
});

// ── CREATE ────────────────────────────────────────────────────────────────────
// POST /api/project-sites   (admin / HR only)
router.post('/', requirePermissionOrAdmin('page:attendance'), async (req: Request, res: Response) => {
  try {
    const { name, latitude, longitude, radius } = req.body as {
      name?: string;
      latitude?: number;
      longitude?: number;
      radius?: number;
    };

    if (!name || latitude == null || longitude == null || radius == null) {
      return res.status(400).json({ error: 'name, latitude, longitude, and radius are required' });
    }
    if (typeof latitude !== 'number' || latitude < -90 || latitude > 90) {
      return res.status(400).json({ error: 'latitude must be a number between -90 and 90' });
    }
    if (typeof longitude !== 'number' || longitude < -180 || longitude > 180) {
      return res.status(400).json({ error: 'longitude must be a number between -180 and 180' });
    }
    if (typeof radius !== 'number' || radius <= 0 || radius > 50_000) {
      return res.status(400).json({ error: 'radius must be a positive number ≤ 50 000 metres' });
    }

    const site = await prisma.projectSite.create({
      data: {
        tenantId: req.user.tenantId,
        name: name.trim(),
        latitude,
        longitude,
        radius,
      },
    });

    res.status(201).json(site);
  } catch (error) {
    console.error('POST /project-sites error:', error);
    res.status(500).json({ error: 'Failed to create project site' });
  }
});

// ── UPDATE ────────────────────────────────────────────────────────────────────
// PUT /api/project-sites/:id   (admin / HR only)
router.put('/:id', requirePermissionOrAdmin('page:attendance'), async (req: Request, res: Response) => {
  try {
    const siteId = req.params.id as string;
    const { name, latitude, longitude, radius, isActive } = req.body as {
      name?: string;
      latitude?: number;
      longitude?: number;
      radius?: number;
      isActive?: boolean;
    };

    // Tenant-scoped existence check — prevents cross-tenant updates
    const existing = await prisma.projectSite.findFirst({
      where: { id: siteId, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: 'Project site not found' });

    if (latitude != null && (typeof latitude !== 'number' || latitude < -90 || latitude > 90)) {
      return res.status(400).json({ error: 'latitude must be a number between -90 and 90' });
    }
    if (longitude != null && (typeof longitude !== 'number' || longitude < -180 || longitude > 180)) {
      return res.status(400).json({ error: 'longitude must be a number between -180 and 180' });
    }
    if (radius != null && (typeof radius !== 'number' || radius <= 0 || radius > 50_000)) {
      return res.status(400).json({ error: 'radius must be a positive number ≤ 50 000 metres' });
    }

    const site = await prisma.projectSite.update({
      where: { id: siteId },
      data: {
        ...(name      != null ? { name: name.trim() } : {}),
        ...(latitude  != null ? { latitude }          : {}),
        ...(longitude != null ? { longitude }         : {}),
        ...(radius    != null ? { radius }            : {}),
        ...(isActive  != null ? { isActive }          : {}),
      },
    });

    res.json(site);
  } catch (error) {
    console.error('PUT /project-sites/:id error:', error);
    res.status(500).json({ error: 'Failed to update project site' });
  }
});

// ── DELETE (soft) ─────────────────────────────────────────────────────────────
// DELETE /api/project-sites/:id   (admin only)
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const siteId = req.params.id as string;
    if (!req.user?.isTenantAdmin && !req.user?.isPlatformAdmin) {
      return res.status(403).json({ error: 'Admin access required' });
    }

    // Tenant-scoped existence check — prevents cross-tenant deactivation
    const existing = await prisma.projectSite.findFirst({
      where: { id: siteId, tenantId: req.user.tenantId },
    });
    if (!existing) return res.status(404).json({ error: 'Project site not found' });

    const site = await prisma.projectSite.update({
      where: { id: siteId },
      data: { isActive: false },
    });

    res.json({ message: 'Project site deactivated', site });
  } catch (error) {
    console.error('DELETE /project-sites/:id error:', error);
    res.status(500).json({ error: 'Failed to deactivate project site' });
  }
});

export default router;
