import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import { requireAdmin } from '../middleware/rbac.js';
import fs from 'fs';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);


const router = Router();

// ── Multer config ──────────────────────────────────────────────────────────────
const uploadsDir = path.join(__dirname, '../../../uploads/announcements');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename:    (_req,  file, cb) => {
      cb(null, `ann_${Date.now()}${path.extname(file.originalname)}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  },
});

// ── GET /api/announcements/history ────────────────────────────────────────────
router.get('/history', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const history = await db.announcement.findMany({
      where: { senderId: req.user.id },
      include: { targetDepartment: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json(history);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

// ── GET /api/announcements ────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { user } = req;

    let innerWhere: any = {};
    if (user.isTenantAdmin || user.permissions.includes('announcement:view_all')) {
      innerWhere = {};
    } else if (user.departmentId) {
      innerWhere = {
        OR: [
          { targetDepartmentId: null },
          { targetDepartmentId: user.departmentId },
        ],
      };
    } else {
      innerWhere = { targetDepartmentId: null };
    }

    const announcements = await db.announcement.findMany({
      where: innerWhere,
      include: {
        sender: {
          select: {
            firstName: true, lastName: true, jobTitle: true, avatar: true,
            role: { select: { name: true } },
          },
        },
        targetDepartment: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    res.json(announcements);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch announcements' });
  }
});

// ── POST /api/announcements ───────────────────────────────────────────────────
router.post('/', requireAdmin, upload.single('image'), async (req: Request, res: Response) => {
  try {
    const { user } = req;
    const canPost = user.isTenantAdmin || user.permissions.includes('announcement:create');
    if (!canPost) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(403).json({ error: 'You do not have permission to post announcements' });
    }

    const { title, content, targetDepartmentId } = req.body;
    if (!title?.trim() || !content?.trim()) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'Title and content are required' });
    }

    const imageUrl = req.file ? `/uploads/announcements/${req.file.filename}` : null;
    const db = createTenantPrisma(user.tenantId);

    const announcement = await db.announcement.create({
      data: {
        senderId: user.id,
        title:    title.trim(),
        content:  content.trim(),
        imageUrl,
        targetDepartmentId: targetDepartmentId || null,
      } as any,
      include: {
        sender: {
          select: {
            firstName: true, lastName: true, jobTitle: true, avatar: true,
            role: { select: { name: true } },
          },
        },
        targetDepartment: { select: { name: true } },
      },
    });

    res.status(201).json(announcement);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create announcement' });
  }
});

// ── DELETE /api/announcements/:id ─────────────────────────────────────────────
router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { user } = req;
    const canDelete = user.isTenantAdmin || user.permissions.includes('announcement:delete');
    if (!canDelete) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const db = createTenantPrisma(user.tenantId);
    const existing = await db.announcement.findFirst({ where: { id: String(req.params.id) } });
    if (existing?.imageUrl) {
      const filePath = path.join(__dirname, '../../../', existing.imageUrl);
      fs.unlink(filePath, () => {});
    }

    await db.announcement.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete announcement' });
  }
});

export default router;
