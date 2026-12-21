import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import prisma from '../prisma.js';
import { reloadBackupScheduler } from '../services/backupScheduler.js';
import { requirePermissionOrAdmin, requireStrictAdmin } from '../middleware/rbac.js';
import { getEnabledFeatures, invalidateFeatureCache } from '../middleware/requireFeature.js';
import { ensureSchoolTransportSchema } from '../lib/ensureSchoolTransport.js';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const router = Router();

/**
 * GET /api/settings
 * Returns system-level feature flags and safe configuration for authenticated users.
 */
router.get('/', async (_req: Request, res: Response) => {
  try {
    const enabledFeatures = await getEnabledFeatures();
    return res.json({ enabledFeatures });
  } catch (err) {
    console.error('[settings/getRoot]', err);
    return res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

router.get('/features', async (_req: Request, res: Response) => {
  try {
    const enabledFeatures = await getEnabledFeatures();
    return res.json({ enabledFeatures });
  } catch (err) {
    console.error('[settings/getFeatures]', err);
    return res.status(500).json({ error: 'Failed to fetch enabled features' });
  }
});

router.put('/features', requireStrictAdmin, async (req: Request, res: Response) => {
  try {
    await ensureSchoolTransportSchema();
    const { enabledFeatures } = req.body as { enabledFeatures?: unknown };
    if (!Array.isArray(enabledFeatures) || !enabledFeatures.every(f => typeof f === 'string')) {
      return res.status(400).json({ error: 'enabledFeatures must be an array of feature keys' });
    }
    const clean = Array.from(new Set(enabledFeatures.map(f => f.trim()).filter(Boolean)));
    const row = await prisma.systemSettings.upsert({
      where: { id: 'global' },
      update: { enabledFeatures: clean, updatedBy: req.user?.email || req.user?.id },
      create: { id: 'global', enabledFeatures: clean, updatedBy: req.user?.email || req.user?.id },
    });
    invalidateFeatureCache();
    return res.json({ enabledFeatures: row.enabledFeatures });
  } catch (err) {
    console.error('[settings/putFeatures]', err);
    return res.status(500).json({ error: 'Failed to update enabled features' });
  }
});

/**
 * GET /api/settings/backup-config
 * ADMIN only.
 */
router.get('/backup-config', requirePermissionOrAdmin('page:system-backup'), async (_req: Request, res: Response) => {
  try {
    const row = await prisma.systemSettings.findUnique({ where: { id: 'global' } });
    const dir = row?.backupDirectoryPath || path.resolve(__dirname, '../../backups');
    return res.status(200).json({ 
      backupDirectoryPath: dir,
      backupTime: row?.backupTime || '00:00',
      retentionDays: row?.retentionDays ?? 30
    });
  } catch (err) {
    console.error('[settings/getBackupConfig]', err);
    return res.status(500).json({ error: 'Failed to fetch backup config' });
  }
});

/**
 * PUT /api/settings/backup-config
 * ADMIN only.
 */
router.put('/backup-config', requirePermissionOrAdmin('page:system-backup'), async (req: Request, res: Response) => {
  try {
    const { backupDirectoryPath, backupTime, retentionDays } = req.body;
    if (!backupDirectoryPath || typeof backupDirectoryPath !== 'string') {
      return res.status(400).json({ error: 'Missing or invalid backupDirectoryPath' });
    }

    // Path traversal check
    if (backupDirectoryPath.includes('..')) {
      return res.status(400).json({ error: 'Path traversal attempts are forbidden' });
    }

    let resolvedPath: string;
    try {
      resolvedPath = path.normalize(backupDirectoryPath);
      if (!path.isAbsolute(resolvedPath)) {
        return res.status(400).json({ error: 'Backup path must be an absolute path' });
      }
    } catch (e) {
      return res.status(400).json({ error: 'Invalid path format' });
    }

    // Ensure it exists
    if (!fs.existsSync(resolvedPath)) {
      try {
        fs.mkdirSync(resolvedPath, { recursive: true });
      } catch (err: any) {
        return res.status(400).json({ error: `Cannot create directory: ${err?.message}` });
      }
    }

    // Check if writable
    try {
      fs.accessSync(resolvedPath, fs.constants.W_OK);
    } catch (err) {
      return res.status(400).json({ error: 'Directory exists but is not writable' });
    }

    const row = await prisma.systemSettings.upsert({
      where: { id: 'global' },
      update: { 
        backupDirectoryPath: resolvedPath,
        backupTime: backupTime || '00:00',
        retentionDays: typeof retentionDays === 'number' ? retentionDays : 30
      },
      create: { 
        id: 'global', 
        backupDirectoryPath: resolvedPath,
        backupTime: backupTime || '00:00',
        retentionDays: typeof retentionDays === 'number' ? retentionDays : 30
      }
    });

    try {
      reloadBackupScheduler();
    } catch (e) {
      console.error('[settings/putBackupConfig] reload scheduler error:', e);
    }

    return res.status(200).json({ 
      backupDirectoryPath: row.backupDirectoryPath,
      backupTime: row.backupTime,
      retentionDays: row.retentionDays
    });
  } catch (err) {
    console.error('[settings/putBackupConfig]', err);
    return res.status(500).json({ error: 'Failed to update backup config' });
  }
});

export default router;
