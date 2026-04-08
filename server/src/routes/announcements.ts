import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import prisma from '../prisma';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || 'hospital-hr-dev-secret-2024';

// ── Multer config ──────────────────────────────────────────────────────────
const uploadsDir = path.join(__dirname, '../../../uploads/announcements');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename:    (_req,  file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `ann_${Date.now()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  },
});

// ── Auth helper ────────────────────────────────────────────────────────────
function getUser(req: Request): { sub: string; role: string; departmentId?: string } | null {
  try {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) return null;
    return jwt.verify(auth.slice(7), JWT_SECRET) as any;
  } catch { return null; }
}

const ANNOUNCE_ROLES = ['SUPER_ADMIN', 'HR_MANAGER', 'ACCOUNTING'];

// ── GET /api/announcements/history ────────────────────────────────────────
router.get('/history', async (req: Request, res: Response) => {
  try {
    const user = getUser(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const history = await prisma.announcement.findMany({
      where: { senderId: user.sub },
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

// ── GET /api/announcements ────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const user = getUser(req);

    let where: any = {};
    if (user?.role === 'SUPER_ADMIN') {
      where = {};
    } else if (user?.departmentId) {
      where = {
        OR: [
          { targetDepartmentId: null },
          { targetDepartmentId: user.departmentId },
        ],
      };
    } else {
      where = { targetDepartmentId: null };
    }

    const announcements = await prisma.announcement.findMany({
      where,
      include: {
        sender: { select: { firstName: true, lastName: true, jobTitle: true, role: true, avatar: true } },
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

// ── POST /api/announcements (multipart/form-data) ─────────────────────────
router.post('/', upload.single('image'), async (req: Request, res: Response) => {
  try {
    const user = getUser(req);
    if (!user || !ANNOUNCE_ROLES.includes(user.role)) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(403).json({ error: 'Only Admins, HR Managers, and Accounting can post announcements' });
    }

    const { title, content, targetDepartmentId } = req.body;
    if (!title?.trim() || !content?.trim()) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'Title and content are required' });
    }

    const imageUrl = req.file ? `/uploads/announcements/${req.file.filename}` : null;

    const announcement = await prisma.announcement.create({
      data: {
        senderId: user.sub,
        title: title.trim(),
        content: content.trim(),
        imageUrl,
        targetDepartmentId: targetDepartmentId || null,
      },
      include: {
        sender: { select: { firstName: true, lastName: true, jobTitle: true, role: true, avatar: true } },
        targetDepartment: { select: { name: true } },
      },
    });
    res.status(201).json(announcement);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create announcement' });
  }
});

// ── DELETE /api/announcements/:id ─────────────────────────────────────────
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const user = getUser(req);
    if (!user || !ANNOUNCE_ROLES.includes(user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const existing = await prisma.announcement.findUnique({ where: { id: req.params.id } });
    if (existing?.imageUrl) {
      const filePath = path.join(__dirname, '../../../', existing.imageUrl);
      fs.unlink(filePath, () => {});
    }

    await prisma.announcement.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete announcement' });
  }
});

export default router;
