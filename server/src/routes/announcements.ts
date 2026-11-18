import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import multer from 'multer';
import path from 'path';
import { requireAdmin, requirePermissionOrAdmin } from '../middleware/rbac.js';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);


const router = Router();

// ── Multer config ──────────────────────────────────────────────────────────────
const uploadsDir = path.join(__dirname, '../../uploads/announcements');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename:    (_req,  file, cb) => {
      cb(null, `ann_${Date.now()}${path.extname(file.originalname)}`);
    } }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files are allowed'));
  } });

// ── Read store helpers ────────────────────────────────────────────────────────
const readFilePath = path.join(uploadsDir, 'announcement_reads.json');

function getReadMap(): Record<string, string[]> {
  try {
    if (fs.existsSync(readFilePath)) {
      const data = fs.readFileSync(readFilePath, 'utf8');
      return JSON.parse(data);
    }
  } catch (err) {
    console.error('Error reading announcement_reads.json:', err);
  }
  return {};
}

function saveReadMap(map: Record<string, string[]>) {
  try {
    fs.writeFileSync(readFilePath, JSON.stringify(map, null, 2), 'utf8');
  } catch (err) {
    console.error('Error writing announcement_reads.json:', err);
  }
}

function getUserReadIds(userId: string): string[] {
  const map = getReadMap();
  return map[userId] || [];
}

function markAnnouncementRead(userId: string, announcementId: string) {
  const map = getReadMap();
  const list = new Set(map[userId] || []);
  list.add(announcementId);
  map[userId] = Array.from(list);
  saveReadMap(map);
}

function markAllAnnouncementsRead(userId: string, announcementIds: string[]) {
  const map = getReadMap();
  const list = new Set(map[userId] || []);
  announcementIds.forEach(id => list.add(id));
  map[userId] = Array.from(list);
  saveReadMap(map);
}

// ── GET /api/announcements/history ────────────────────────────────────────────
router.get('/history', async (req: Request, res: Response) => {
  try {
    const history = await prisma.announcement.findMany({
      where: { senderId: req.user.id },
      include: { targetDepartment: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100 });
    res.json(history);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

// ── GET /api/announcements/read-status ────────────────────────────────────────
router.get('/read-status', async (req: Request, res: Response) => {
  try {
    const { user } = req;
    const readIds = getUserReadIds(user.id);
    const readSet = new Set(readIds);

    const canViewAll = user.isTenantAdmin || (user.permissions && user.permissions.includes('announcement:view_all'));
    let innerWhere: any = {};
    if (!canViewAll) {
      if (user.departmentId) {
        innerWhere.OR = [
          { targetDepartmentId: null },
          { targetDepartmentId: user.departmentId },
          { senderId: user.id },
        ];
      } else {
        innerWhere.OR = [
          { targetDepartmentId: null },
          { senderId: user.id },
        ];
      }
    }

    const allPermitted = await prisma.announcement.findMany({
      where: innerWhere,
      select: { id: true },
    });

    const unreadCount = allPermitted.filter(a => !readSet.has(a.id)).length;
    res.json({ readIds, unreadCount });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch read status' });
  }
});

// ── POST /api/announcements/mark-all-read ─────────────────────────────────────
router.post('/mark-all-read', async (req: Request, res: Response) => {
  try {
    const { user } = req;
    const canViewAll = user.isTenantAdmin || (user.permissions && user.permissions.includes('announcement:view_all'));
    let innerWhere: any = {};
    if (!canViewAll) {
      if (user.departmentId) {
        innerWhere.OR = [
          { targetDepartmentId: null },
          { targetDepartmentId: user.departmentId },
          { senderId: user.id },
        ];
      } else {
        innerWhere.OR = [
          { targetDepartmentId: null },
          { senderId: user.id },
        ];
      }
    }

    const allPermitted = await prisma.announcement.findMany({
      where: innerWhere,
      select: { id: true },
    });

    markAllAnnouncementsRead(user.id, allPermitted.map(a => a.id));
    res.json({ success: true, unreadCount: 0 });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to mark all announcements as read' });
  }
});

// ── POST /api/announcements/:id/read ──────────────────────────────────────────
router.post('/:id/read', async (req: Request, res: Response) => {
  try {
    const { user } = req;
    const annId = String(req.params.id);
    markAnnouncementRead(user.id, annId);
    res.json({ success: true, id: annId });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to mark announcement as read' });
  }
});

// ── GET /api/announcements ────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const { user } = req;
    const { department, date, search, q, readStatus, limit } = req.query as {
      department?: string;
      date?: string;
      search?: string;
      q?: string;
      readStatus?: string;
      limit?: string;
    };

    const searchTerm = (search || q || '').trim();
    const canViewAll = user.isTenantAdmin || (user.permissions && user.permissions.includes('announcement:view_all'));

    const whereConditions: any[] = [];

    // 1. Base access permissions
    if (!canViewAll) {
      if (user.departmentId) {
        whereConditions.push({
          OR: [
            { targetDepartmentId: null },
            { targetDepartmentId: user.departmentId },
            { senderId: user.id },
          ],
        });
      } else {
        whereConditions.push({
          OR: [
            { targetDepartmentId: null },
            { senderId: user.id },
          ],
        });
      }
    }

    // 2. Department filter
    if (department && department !== 'all') {
      if (department === 'broadcast') {
        whereConditions.push({ targetDepartmentId: null });
      } else {
        whereConditions.push({
          OR: [
            { targetDepartmentId: department },
            { targetDepartment: { name: { equals: department, mode: 'insensitive' } } },
          ],
        });
      }
    }

    // 3. Search term filter
    if (searchTerm) {
      whereConditions.push({
        OR: [
          { title: { contains: searchTerm, mode: 'insensitive' } },
          { content: { contains: searchTerm, mode: 'insensitive' } },
          { sender: { firstName: { contains: searchTerm, mode: 'insensitive' } } },
          { sender: { lastName: { contains: searchTerm, mode: 'insensitive' } } },
        ],
      });
    }

    // 4. Date filter
    if (date && date !== 'all') {
      const now = new Date();
      if (date === 'today') {
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        whereConditions.push({ createdAt: { gte: startOfToday } });
      } else if (date === 'yesterday') {
        const startOfYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0);
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        whereConditions.push({ createdAt: { gte: startOfYesterday, lt: startOfToday } });
      } else if (date === 'week') {
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        whereConditions.push({ createdAt: { gte: weekAgo } });
      } else if (date === 'month') {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
        whereConditions.push({ createdAt: { gte: startOfMonth } });
      } else {
        const parsed = new Date(date);
        if (!isNaN(parsed.getTime())) {
          const startOfDay = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 0, 0, 0, 0);
          const endOfDay = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate() + 1, 0, 0, 0, 0);
          whereConditions.push({ createdAt: { gte: startOfDay, lt: endOfDay } });
        }
      }
    }

    // 5. Read status filter
    const userReadIds = new Set(getUserReadIds(user.id));
    if (readStatus === 'read') {
      whereConditions.push({ id: { in: Array.from(userReadIds) } });
    } else if (readStatus === 'unread') {
      whereConditions.push({ id: { notIn: Array.from(userReadIds) } });
    }

    const finalWhere = whereConditions.length > 0 ? { AND: whereConditions } : {};
    const takeLimit = limit ? Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500) : 100;

    const announcements = await prisma.announcement.findMany({
      where: finalWhere,
      include: {
        sender: {
          select: {
            firstName: true,
            lastName: true,
            jobTitle: true,
            avatar: true,
            role: { select: { name: true } },
          },
        },
        targetDepartment: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: takeLimit,
    });

    const enriched = announcements.map(ann => ({
      ...ann,
      isRead: userReadIds.has(ann.id),
    }));

    res.json(enriched);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch announcements' });
  }
});

// ── POST /api/announcements ───────────────────────────────────────────────────
router.post('/', requirePermissionOrAdmin('page:announcements'), upload.single('image'), async (req: Request, res: Response) => {
  try {
    const { user } = req;
    const allowedRoles = ['SUPER_ADMIN', 'HR_MANAGER', 'ACCOUNTING', 'ADMIN'];
    const userRole = typeof user.role === 'string' ? user.role : (user.role as any)?.name;
    const canPost = user.isTenantAdmin || (userRole && allowedRoles.includes(userRole)) || (user.permissions && user.permissions.includes('announcement:create'));
    
    if (!canPost) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(403).json({ error: 'You do not have permission to post announcements' });
    }

    const { title, content, targetDepartmentId } = req.body;
    if (!title?.trim() || !content?.trim()) {
      if (req.file) fs.unlink(req.file.path, () => {});
      return res.status(400).json({ error: 'Title and content are required' });
    }

    const imageUrl = req.file ? `/api/uploads/announcements/${req.file.filename}` : null;

    const announcement = await prisma.announcement.create({
      data: {
        senderId: user.id,
        title:    title.trim(),
        content:  content.trim(),
        imageUrl,
        targetDepartmentId: targetDepartmentId || null },
      include: {
        sender: {
          select: {
            firstName: true, lastName: true, jobTitle: true, avatar: true,
            role: { select: { name: true } } } },
        targetDepartment: { select: { name: true } } } });

    res.status(201).json(announcement);
  } catch (error) {
    console.error('[Announcements POST Error]:', error);
    res.status(500).json({ error: 'Failed to create announcement' });
  }
});

// ── DELETE /api/announcements/:id ─────────────────────────────────────────────
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { user } = req;
    const allowedRoles = ['SUPER_ADMIN', 'HR_MANAGER', 'ADMIN'];
    const userRole = typeof user.role === 'string' ? user.role : (user.role as any)?.name;
    const canDelete = user.isTenantAdmin || (userRole && allowedRoles.includes(userRole)) || (user.permissions && user.permissions.includes('announcement:delete'));
    
    if (!canDelete) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const existing = await prisma.announcement.findFirst({ where: { id: String(req.params.id) } });
    if (existing?.imageUrl) {
      const filePath = path.join(__dirname, '../../uploads', existing.imageUrl.replace('/api/uploads/', ''));
      fs.unlink(filePath, () => {});
    }

    await prisma.announcement.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete announcement' });
  }
});

export default router;
