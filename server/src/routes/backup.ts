import { Router, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const archiver = require('archiver');
import AdmZip from 'adm-zip';
import prisma from '../prisma.js';
import { requirePermissionOrAdmin } from '../middleware/rbac.js';
import { generateBackupPayload, TABLES, modelKeyFor } from '../lib/backupCore.js';
import { getBackupsDir } from '../services/backupScheduler.js';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const router = Router();

// In-memory upload — backups are ZIP, capped at 200 MB.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.originalname.toLowerCase().endsWith('.zip') && file.mimetype !== 'application/zip') {
      return cb(new Error('Only .zip backup files are allowed'));
    }
    cb(null, true);
  },
});

/**
 * GET /api/backup/export — full tenant data export as a downloadable ZIP.
 * ADMIN only.
 */
router.get('/export', requirePermissionOrAdmin('page:system-backup'), async (req: Request, res: Response) => {
  try {
    const payload = await generateBackupPayload(req.user.tenantId, req.user.email);
    const date = new Date().toISOString().slice(0, 10);
    const safeFilename = `HR_Backup_${date}.zip`;
    
    const targetDir = await getBackupsDir();
    try {
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      fs.accessSync(targetDir, fs.constants.W_OK);
    } catch (fsErr: any) {
      return res.status(500).json({ 
        error: fsErr instanceof Error ? fsErr.message : String(fsErr)
      });
    }
    
    const normalizedTargetDir = path.resolve(targetDir);
    const filePath = path.join(normalizedTargetDir, safeFilename);
    const output = fs.createWriteStream(filePath);
    
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    
    const archive = archiver('zip', { zlib: { level: 9 } });
    
    archive.pipe(res);
    archive.pipe(output);
    
    let isFinished = false;
    
    await new Promise<void>((resolve, reject) => {
      res.on('finish', () => {
        isFinished = true;
        resolve();
      });
      
      res.on('close', () => {
        if (!isFinished) {
          archive.abort();
          output.destroy();
          fs.unlink(filePath, () => {});
          reject(new Error('Client aborted the connection prematurely'));
        }
      });
      
      archive.on('error', reject);
      output.on('error', reject);
      
      archive.append(JSON.stringify(payload, null, 2), { name: 'database.json' });
      
      const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');
      if (fs.existsSync(UPLOADS_DIR)) {
        archive.directory(UPLOADS_DIR, 'uploads');
      }
      
      archive.finalize().catch(reject);
    });
  } catch (error: any) {
    console.error('Backup Export Error:', error);
    if (!res.headersSent) {
      return res.status(500).json({ 
        error: error instanceof Error ? error.message : String(error) 
      });
    } else {
      res.end();
    }
  }
});

/**
 * GET /api/backup/list — list all saved backup files (manual + auto-generated).
 * ADMIN only.
 */
router.get('/list', requirePermissionOrAdmin('page:system-backup'), async (_req: Request, res: Response) => {
  try {
    const backupsDir = await getBackupsDir();
    if (!fs.existsSync(backupsDir)) {
      return res.status(200).json({ backups: [] });
    }

    const files = fs.readdirSync(backupsDir)
      .filter(f => f.endsWith('.zip'))
      .map(filename => {
        const filePath = path.join(backupsDir, filename);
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
router.get('/download/:filename', requirePermissionOrAdmin('page:system-backup'), async (req: Request, res: Response) => {
  try {
    const { filename } = req.params;
    const safeFilename = path.basename(String(filename));
    if (!safeFilename.endsWith('.zip')) {
      return res.status(400).json({ error: 'Invalid file type' });
    }

    const backupsDir = await getBackupsDir();
    const filePath = path.join(backupsDir, safeFilename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Backup file not found' });
    }

    res.setHeader('Content-Type', 'application/zip');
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
  requirePermissionOrAdmin('page:system-backup'),
  upload.single('backup'),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No backup file uploaded (field name: "backup")' });
      }

      let parsed: unknown;
      try {
        const zip = new AdmZip(req.file.buffer);
        const dbEntry = zip.getEntry('database.json');
        
        if (!dbEntry) {
          return res.status(400).json({ error: 'Invalid ZIP: Missing database.json' });
        }
        
        parsed = JSON.parse(dbEntry.getData().toString('utf8'));
        
        // Also extract uploads folder if present, replacing existing uploads
        const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');
        if (fs.existsSync(UPLOADS_DIR)) {
          zip.extractEntryTo('uploads/', path.dirname(UPLOADS_DIR), true, true);
        } else {
          fs.mkdirSync(UPLOADS_DIR, { recursive: true });
          zip.extractEntryTo('uploads/', path.dirname(UPLOADS_DIR), true, true);
        }
      } catch (e: any) {
        return res.status(400).json({ error: `Failed to read ZIP backup: ${e.message}` });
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
