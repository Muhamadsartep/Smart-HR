import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { requireSuperAdmin } from '../middleware/superAdmin.js';
import { getMaintenanceMode, invalidateMaintenanceCache } from '../middleware/maintenance.js';

const router = Router();

/**
 * GET /api/system/maintenance
 * Public read of the kill-switch state. Used by the frontend to render the
 * full-screen maintenance page without depending on a 503 to land first.
 */
router.get('/maintenance', async (_req: Request, res: Response) => {
  try {
    const enabled = await getMaintenanceMode();
    res.json({ enabled });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to read maintenance state' });
  }
});

/**
 * POST /api/system/maintenance
 * Super Admin ONLY. Body: { enabled: boolean }. Flips the kill-switch.
 * Persists to SystemSettings(id='global') and invalidates the in-memory cache
 * so the new value takes effect on the very next request.
 */
// `/api/system` is mounted BEFORE the global `requireAuth` (so the public
// GET above stays anonymous-readable). The POST therefore has to run
// `requireAuth` itself first to populate `req.user` for `requireSuperAdmin`.
router.post('/maintenance', requireAuth, requireSuperAdmin, async (req: Request, res: Response) => {
  try {
    const enabled = req.body?.enabled === true;
    const u = (req as any).user;
    const row = await prisma.systemSettings.upsert({
      where:  { id: 'global' },
      update: { isMaintenanceMode: enabled, updatedBy: u?.email ?? u?.sub ?? null },
      create: { id: 'global', isMaintenanceMode: enabled, updatedBy: u?.email ?? u?.sub ?? null },
    });
    invalidateMaintenanceCache();
    res.json({ enabled: row.isMaintenanceMode, updatedAt: row.updatedAt });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to toggle maintenance mode' });
  }
});

export default router;
