import { Router, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import prisma from '../prisma.js';
import { requireAdmin } from '../middleware/rbac.js';
import { generateBackupPayload, TABLES, modelKeyFor } from '../lib/backupCore.js';
import { BACKUPS_DIR } from '../services/backupScheduler.js';

const router = Router();

// In-memory upload — backups are JSON, capped at 50 MB.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== 'application/json' && !file.originalname.toLowerCase().endsWith('.json')) {
      return cb(new Error('Only .json backup files are allowed'));
    }
    cb(null, true);
  },
});

/**
 * GET /api/backup/export — full tenant data export as a downloadable JSON.
 * ADMIN only.
 */
router.get('/export', requireAdmin, async (req: Request, res: Response) => {
  try {
    const payload = await generateBackupPayload(req.user.tenantId, req.user.email);
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="HR_Backup_${date}.json"`);
    return res.status(200).send(JSON.stringify(payload, null, 2));
  } catch (err) {
    console.error('[backup/export]', err);
    return res.status(500).json({ error: 'Failed to export backup' });
  }
});

/**
 * GET /api/backup/list — list all saved backup files (manual + auto-generated).
 * ADMIN only.
 */
router.get('/list', requireAdmin, (_req: Request, res: Response) => {
  try {
    if (!fs.existsSync(BACKUPS_DIR)) {
      return res.status(200).json({ backups: [] });
    }

    const files = fs.readdirSync(BACKUPS_DIR)
      .filter(f => f.endsWith('.json'))
      .map(filename => {
        const filePath = path.join(BACKUPS_DIR, filename);
        const stat = fs.statSync(filePath);
        const isAuto = filename.startsWith('auto_');
        return {
          filename,
          type: isAuto ? 'auto' : 'manual',
          sizeBytes: stat.size,
          createdAt: stat.birthtime.toISOString(),
          modifiedAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime());

    return res.status(200).json({ backups: files });
  } catch (err) {
    console.error('[backup/list]', err);
    return res.status(500).json({ error: 'Failed to list backups' });
  }
});

/**
 * GET /api/backup/download/:filename — download a specific saved backup file.
 * ADMIN only. Sanitizes filename to prevent path traversal.
 */
router.get('/download/:filename', requireAdmin, (req: Request, res: Response) => {
  try {
    const { filename } = req.params;
    const safeFilename = path.basename(String(filename));
    if (!safeFilename.endsWith('.json')) {
      return res.status(400).json({ error: 'Invalid file type' });
    }

    const filePath = path.join(BACKUPS_DIR, safeFilename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Backup file not found' });
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    return res.sendFile(filePath, { root: '/' });
  } catch (err) {
    console.error('[backup/download]', err);
    return res.status(500).json({ error: 'Failed to download backup' });
  }
});

// Schema: { meta?: {...}, data: { tableName: row[] } }
const importSchema = z.object({
  meta: z.object({ version: z.number().optional() }).passthrough().optional(),
  data: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

/**
 * POST /api/backup/import — wipes the current tenant data and bulk-restores
 * from the uploaded JSON. ADMIN only. Wrapped in a single transaction.
 */
router.post(
  '/import',
  requireAdmin,
  upload.single('backup'),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No backup file uploaded (field name: "backup")' });
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(req.file.buffer.toString('utf-8'));
      } catch {
        return res.status(400).json({ error: 'Uploaded file is not valid JSON' });
      }

      const result = importSchema.safeParse(parsed);
      if (!result.success) {
        return res.status(400).json({
          error: 'Backup file structure is invalid',
          details: result.error.issues.slice(0, 5),
        });
      }
      const { data } = result.data;

      // Force every row to belong to the importing admin's tenant — never trust the file.
      const tenantId = req.user.tenantId;
      const counts: Record<string, number> = {};

      // Clear in REVERSE dependency order, then insert in forward order.
      // All inside one transaction so a failure rolls back the wipe.
      await prisma.$transaction(async (tx) => {
        for (const t of [...TABLES].reverse()) {
          await (tx as any)[modelKeyFor(t)].deleteMany({ where: { tenantId } });
        }

        for (const t of TABLES) {
          const rows = (data[t] ?? []).map((row: any) => ({ ...row, tenantId }));
          if (rows.length === 0) { counts[t] = 0; continue; }
          const r = await (tx as any)[modelKeyFor(t)].createMany({
            data: rows,
            skipDuplicates: true,
          });
          counts[t] = r.count ?? rows.length;
        }
      }, { timeout: 60_000, maxWait: 10_000 });

      return res.status(200).json({
        success: true,
        message: 'Backup restored successfully',
        counts,
      });
    } catch (err: any) {
      console.error('[backup/import]', err);
      return res.status(500).json({
        error: 'Failed to restore backup',
        detail: err?.message ?? String(err),
      });
    }
  },
);

export default router;
