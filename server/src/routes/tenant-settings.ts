import { Router, Request, Response } from 'express';
import prisma from '../prisma';
import { requireAuth, requireTenantAdmin } from '../middleware/auth';

const router = Router();

// ── GET /api/tenant/branding?slug=xxx — PUBLIC (no JWT needed) ────────────────
router.get('/branding', async (req: Request, res: Response) => {
  try {
    const slug =
      (req.query.slug as string) ||
      (req.headers['x-tenant-slug'] as string);

    if (!slug) {
      return res.status(400).json({ error: 'Tenant slug is required (query param or x-tenant-slug header)' });
    }

    const tenant = await prisma.tenant.findUnique({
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
      },
    });

    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }

    if (!tenant.isActive) {
      return res.status(403).json({ error: 'This organisation has been suspended. Contact support.' });
    }

    res.json({
      name: tenant.name,
      slug: tenant.slug,
      logoUrl: tenant.logoUrl,
      primaryColor: tenant.primaryColor,
      accentColor: tenant.accentColor,
      industry: tenant.industry,
    });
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

    res.json(tenant);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to update branding' });
  }
});

export default router;
