import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import jwt from 'jsonwebtoken';

const router = Router();
const prisma = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || 'hospital-hr-dev-secret-2024';

function getUser(req: Request): { sub: string; role: string; departmentId?: string } | null {
  try {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) return null;
    return jwt.verify(auth.slice(7), JWT_SECRET) as any;
  } catch { return null; }
}

const ANNOUNCE_ROLES = ['SUPER_ADMIN', 'HR_MANAGER'];

router.get('/', async (req: Request, res: Response) => {
  try {
    const user = getUser(req);
    const where: any = user?.departmentId
      ? { OR: [{ targetDepartmentId: null }, { targetDepartmentId: user.departmentId }] }
      : {};

    const announcements = await prisma.announcement.findMany({
      where,
      include: {
        sender: { select: { firstName: true, lastName: true, jobTitle: true, avatar: true } },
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

router.post('/', async (req: Request, res: Response) => {
  try {
    const user = getUser(req);
    if (!user || !ANNOUNCE_ROLES.includes(user.role)) {
      return res.status(403).json({ error: 'Only Admins and HR Managers can post announcements' });
    }
    const { title, content, targetDepartmentId } = req.body;
    if (!title?.trim() || !content?.trim()) {
      return res.status(400).json({ error: 'Title and content are required' });
    }
    const announcement = await prisma.announcement.create({
      data: {
        senderId: user.sub,
        title: title.trim(),
        content: content.trim(),
        targetDepartmentId: targetDepartmentId || null,
      },
      include: {
        sender: { select: { firstName: true, lastName: true, jobTitle: true, avatar: true } },
        targetDepartment: { select: { name: true } },
      },
    });
    res.status(201).json(announcement);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create announcement' });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const user = getUser(req);
    if (!user || !ANNOUNCE_ROLES.includes(user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    await prisma.announcement.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete announcement' });
  }
});

export default router;
