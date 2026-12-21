import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requireAdmin } from '../middleware/rbac.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';

const router = Router();

router.use(requireAdmin);

// ── GET /api/biometric/devices ───────────────────────────────────────────────
router.get('/devices', async (_req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const devices = await prisma.biometricDevice.findMany({
      orderBy: [{ lastSeenAt: 'desc' }, { createdAt: 'desc' }],
    });
    res.json(devices);
  } catch (error) {
    console.error('GET /api/biometric/devices error:', error);
    res.status(500).json({ error: 'Failed to fetch biometric devices' });
  }
});

// ── PATCH /api/biometric/devices/:id ─────────────────────────────────────────
router.patch('/devices/:id', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const id = String(req.params.id);
    const { name, location, isActive } = req.body as {
      name?: string;
      location?: string | null;
      isActive?: boolean;
    };

    const existing = await prisma.biometricDevice.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Biometric device not found' });
    }

    const updateData: { name?: string; location?: string | null; isActive?: boolean } = {};
    if (name !== undefined) {
      const trimmed = String(name).trim();
      if (!trimmed) {
        return res.status(400).json({ error: 'Device name cannot be empty' });
      }
      updateData.name = trimmed;
    }
    if (location !== undefined) {
      updateData.location = location === null || String(location).trim() === ''
        ? null
        : String(location).trim();
    }
    if (isActive !== undefined) {
      updateData.isActive = Boolean(isActive);
    }

    const updated = await prisma.biometricDevice.update({
      where: { id },
      data: updateData,
    });
    res.json(updated);
  } catch (error) {
    console.error('PATCH /api/biometric/devices/:id error:', error);
    res.status(500).json({ error: 'Failed to update biometric device' });
  }
});

// ── GET /api/biometric/punches ───────────────────────────────────────────────
router.get('/punches', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();
    const deviceSn = typeof req.query.deviceSn === 'string' ? req.query.deviceSn.trim() : '';
    const processedParam = typeof req.query.processed === 'string' ? req.query.processed.trim().toLowerCase() : '';

    const where: any = {};
    if (deviceSn) where.deviceSn = deviceSn;
    if (processedParam === 'true') where.processed = true;
    else if (processedParam === 'false') where.processed = false;

    const punches = await prisma.biometricRawPunch.findMany({
      where,
      orderBy: [{ punchTime: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });

    const empIds = Array.from(
      new Set(punches.map(p => p.employeeId).filter((id): id is string => Boolean(id))),
    );
    const employees = empIds.length > 0
      ? await prisma.employee.findMany({
          where: { id: { in: empIds } },
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            biometricEnrollId: true,
            department: { select: { id: true, name: true } },
          },
        })
      : [];
    const empMap = new Map(employees.map(e => [e.id, e]));

    const enriched = punches.map(p => ({
      ...p,
      employee: p.employeeId ? empMap.get(p.employeeId) ?? null : null,
    }));

    res.json(enriched);
  } catch (error) {
    console.error('GET /api/biometric/punches error:', error);
    res.status(500).json({ error: 'Failed to fetch biometric punches' });
  }
});

export default router;
