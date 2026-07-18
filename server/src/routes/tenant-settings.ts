import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requireAuth, requireTenantAdmin } from '../middleware/auth.js';
import cache from '../lib/cache.js';

const router = Router();

// ── GET /api/tenant/branding?slug=xxx — PUBLIC (no JWT needed) ────────────────
// NOTE: Caching is intentionally DISABLED for this endpoint.
// enabledFeatures can be changed at any time by the Super Admin and the
// Sidebar depends on always receiving the current value.  The TenantContext
// polls this endpoint every 30 s; keeping it cache-free costs one tiny DB
// query per poll cycle but guarantees instant propagation of feature changes.
router.get('/branding', async (req: Request, res: Response) => {
  try {
    const slug =
      (req.query.slug as string) ||
      (req.headers['x-tenant-slug'] as string);

    let tenant;

    if (slug) {
      tenant = await prisma.tenant.findUnique({
        where: { slug: slug.toLowerCase() },
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          primaryColor: true,
          accentColor: true,
          industry: true,
          isActive: true,
          enabledFeatures: true,
        },
      });
    } else {
      tenant = await prisma.tenant.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          primaryColor: true,
          accentColor: true,
          industry: true,
          isActive: true,
          enabledFeatures: true,
        },
      });
    }

    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }

    if (!tenant.isActive) {
      return res.status(403).json({ error: 'This organisation has been suspended. Contact support.' });
    }

    const payload = {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      logoUrl: tenant.logoUrl,
      primaryColor: tenant.primaryColor,
      accentColor: tenant.accentColor,
      industry: tenant.industry,
      enabledFeatures: tenant.enabledFeatures ?? [],
    };

    // Set no-store so HTTP-level proxies also bypass their caches
    res.set('Cache-Control', 'no-store');
    res.json(payload);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch tenant branding' });
  }
});

// ── PUT /api/tenant/branding — requires auth + tenant admin ───────────────────
router.put('/branding', requireAuth, requireTenantAdmin, async (req: Request, res: Response) => {
  try {
    const { logoUrl, primaryColor, accentColor, industry, name } = req.body;

    const tenant = await prisma.tenant.update({
      where: { id: req.user.tenantId },
      data: {
        ...(logoUrl      !== undefined && { logoUrl }),
        ...(primaryColor !== undefined && { primaryColor }),
        ...(accentColor  !== undefined && { accentColor }),
        ...(industry     !== undefined && { industry }),
        ...(name         !== undefined && { name }),
      },
      select: {
        id: true,
        name: true,
        slug: true,
        logoUrl: true,
        primaryColor: true,
        accentColor: true,
        industry: true,
      },
    });

    cache.invalidate(`branding:${tenant.id}`);
    cache.invalidate(`branding:${tenant.slug}`);

    res.json(tenant);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update branding' });
  }
});

// ── GET /api/tenant/geofence — requires auth + tenant admin ──────────────────
router.get('/geofence', requireAuth, requireTenantAdmin, async (req: Request, res: Response) => {
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: req.user.tenantId },
      select: { latitude: true, longitude: true, attendanceRadius: true },
    });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
    res.json(tenant);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch geofence settings' });
  }
});

// ── PUT /api/tenant/geofence — requires auth + tenant admin ──────────────────
router.put('/geofence', requireAuth, requireTenantAdmin, async (req: Request, res: Response) => {
  try {
    const { latitude, longitude, attendanceRadius } = req.body;

    if (latitude != null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) {
      return res.status(400).json({ error: 'Invalid latitude (must be -90 to 90)' });
    }
    if (longitude != null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
      return res.status(400).json({ error: 'Invalid longitude (must be -180 to 180)' });
    }
    if (attendanceRadius != null && (!Number.isFinite(attendanceRadius) || attendanceRadius < 10 || attendanceRadius > 10000)) {
      return res.status(400).json({ error: 'Invalid radius (must be 10-10000 meters)' });
    }

    const tenant = await prisma.tenant.update({
      where: { id: req.user.tenantId },
      data: {
        ...(latitude         !== undefined && { latitude }),
        ...(longitude        !== undefined && { longitude }),
        ...(attendanceRadius !== undefined && { attendanceRadius: Math.round(attendanceRadius) }),
      },
      select: { latitude: true, longitude: true, attendanceRadius: true },
    });

    res.json(tenant);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update geofence settings' });
  }
});

export default router;
