import { Router, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { createTenantPrisma } from '../lib/prismaWithTenant';
import prisma from '../prisma';
import { requireAdmin } from '../middleware/rbac';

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

// Tables included in the backup. Order matters for restore (parents first).
// Each entry maps a JSON key to a Prisma model accessor.
const TABLES = [
  'departments',
  'roles',
  'employees',
  'attendance',
  'leaves',
  'payroll',
  'bonuses',
  'recurringDeductions',
  'salaryIncreases',
  'shiftTemplates',
  'shifts',
  'shiftSwaps',
  'candidates',
  'documents',
  'announcements',
  'performanceReviews',
  'licenses',
] as const;
type TableName = typeof TABLES[number];

// Map JSON key → prisma model accessor
function model(db: ReturnType<typeof createTenantPrisma>, name: TableName): any {
  switch (name) {
    case 'departments':         return db.department;
    case 'roles':               return db.role;
    case 'employees':           return db.employee;
    case 'attendance':          return db.attendance;
    case 'leaves':              return db.leave;
    case 'payroll':             return db.payroll;
    case 'bonuses':             return db.bonus;
    case 'recurringDeductions': return db.recurringDeduction;
    case 'salaryIncreases':     return db.salaryIncrease;
    case 'shiftTemplates':      return db.shiftTemplate;
    case 'shifts':              return db.shift;
    case 'shiftSwaps':          return db.shiftSwap;
    case 'candidates':          return db.candidate;
    case 'documents':           return db.document;
    case 'announcements':       return db.announcement;
    case 'performanceReviews':  return db.performanceReview;
    case 'licenses':            return db.license;
  }
}

/**
 * GET /api/backup/export — full tenant data export as a downloadable JSON.
 * ADMIN only.
 */
router.get('/export', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const data: Record<string, unknown[]> = {};

    for (const t of TABLES) {
      data[t] = await model(db, t).findMany();
    }

    const payload = {
      meta: {
        version: 1,
        tenantId: req.user.tenantId,
        exportedAt: new Date().toISOString(),
        exportedBy: req.user.email,
        counts: Object.fromEntries(TABLES.map(t => [t, (data[t] as unknown[]).length])),
      },
      data,
    };

    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="HR_Backup_${date}.json"`);
    return res.status(200).send(JSON.stringify(payload, null, 2));
  } catch (err) {
    console.error('[backup/export]', err);
    return res.status(500).json({ error: 'Failed to export backup' });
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

// Map JSON-key → Prisma client model accessor key (camelCase)
function modelKeyFor(t: TableName): string {
  switch (t) {
    case 'departments':         return 'department';
    case 'roles':               return 'role';
    case 'employees':           return 'employee';
    case 'attendance':          return 'attendance';
    case 'leaves':              return 'leave';
    case 'payroll':             return 'payroll';
    case 'bonuses':             return 'bonus';
    case 'recurringDeductions': return 'recurringDeduction';
    case 'salaryIncreases':     return 'salaryIncrease';
    case 'shiftTemplates':      return 'shiftTemplate';
    case 'shifts':              return 'shift';
    case 'shiftSwaps':          return 'shiftSwap';
    case 'candidates':          return 'candidate';
    case 'documents':           return 'document';
    case 'announcements':       return 'announcement';
    case 'performanceReviews':  return 'performanceReview';
    case 'licenses':            return 'license';
  }
}

export default router;
