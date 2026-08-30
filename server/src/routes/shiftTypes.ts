import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requirePermissionOrAdmin } from '../middleware/rbac.js';

const router = Router();

const DEFAULT_TEMPLATES = [
  { name: 'MORNING', label: 'بەیانی',      startTime: '08:00', endTime: '20:00', color: '#f59e0b', bgColor: '#fef3c7', isDefault: true },
  { name: 'EVENING', label: 'ئێوارەی',     startTime: '14:00', endTime: '22:00', color: '#2b7cee', bgColor: '#dbeafe', isDefault: true },
  { name: 'NIGHT',   label: 'شەوانە',      startTime: '20:00', endTime: '08:00', color: '#8b5cf6', bgColor: '#ede9fe', isDefault: true },
  { name: 'OFF',     label: 'دەوامنەکردن', startTime: '00:00', endTime: '00:00', color: '#94a3b8', bgColor: '#f1f5f9', isDefault: true },
];

// ── GET /api/shift-types ──────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    let templates = await prisma.shiftTemplate.findMany({
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });

    // Seed defaults on first run for this tenant
    if (templates.length === 0) {
      const tenantId = (req as any).user?.tenantId;
      const dataWithTenant = DEFAULT_TEMPLATES.map(t => ({ ...t, tenantId }));
      await prisma.shiftTemplate.createMany({ data: dataWithTenant as any });
      templates = await prisma.shiftTemplate.findMany({
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      });
    }

    res.json(templates);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch shift types' });
  }
});

// ── POST /api/shift-types ─────────────────────────────────────────────────────
router.post('/', requirePermissionOrAdmin('page:shifts'), async (req: Request, res: Response) => {
  try {
    const { name, label, startTime, endTime, color, bgColor } = req.body;
    if (!name || !label || !startTime || !endTime) {
      return res.status(400).json({ error: 'name, label, startTime, endTime are required' });
    }

    const safeName = name.toUpperCase().replace(/\s+/g, '_').replace(/[^A-Z0-9_]/g, '');
    if (!safeName) {
      return res.status(400).json({ error: 'Invalid name — use letters/numbers only' });
    }

    const template = await prisma.shiftTemplate.create({
      data: {
        name:      safeName,
        label,
        startTime,
        endTime,
        color:     color   || '#6366f1',
        bgColor:   bgColor || '#eef2ff',
        isDefault: false,
      } as any,
    });
    res.status(201).json(template);
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ error: 'A shift type with this name already exists in this organisation' });
    }
    console.error(error);
    res.status(500).json({ error: 'Failed to create shift type' });
  }
});

// ── DELETE /api/shift-types/:id ───────────────────────────────────────────────
router.delete('/:id', requirePermissionOrAdmin('page:shifts'), async (req: Request, res: Response) => {
  try {
    const template = await prisma.shiftTemplate.findFirst({ where: { id: String(req.params.id) } });
    if (!template) return res.status(404).json({ error: 'Not found' });

    await prisma.shiftTemplate.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete shift type' });
  }
});

export default router;
