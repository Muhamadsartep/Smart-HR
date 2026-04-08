import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant';

const router = Router();

// ── POST /api/shift-swaps ─────────────────────────────────────────────────────
router.post('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { requesterId, targetEmployeeId, requestedShiftId, reason } = req.body;

    if (!requesterId || !targetEmployeeId || !requestedShiftId) {
      return res.status(400).json({ error: 'requesterId, targetEmployeeId, and requestedShiftId are required' });
    }

    const shift = await db.shift.findFirst({ where: { id: requestedShiftId } });
    if (!shift) return res.status(404).json({ error: 'Shift not found' });
    if (shift.employeeId !== requesterId) {
      return res.status(403).json({ error: 'This shift does not belong to the requester' });
    }

    const target = await db.employee.findFirst({ where: { id: targetEmployeeId } });
    if (!target) return res.status(404).json({ error: 'Target employee not found' });

    const swapRequest = await db.shiftSwap.create({
      data: {
        requesterId,
        targetEmployeeId,
        requestedShiftId,
        reason: reason || null,
        status: 'PENDING',
      },
      include: {
        requester:      { select: { firstName: true, lastName: true } },
        targetEmployee: { select: { firstName: true, lastName: true } },
      },
    });

    res.status(201).json(swapRequest);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create shift swap request' });
  }
});

// ── GET /api/shift-swaps ──────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const swaps = await db.shiftSwap.findMany({
      include: {
        requester:      { select: { firstName: true, lastName: true, department: { select: { name: true } } } },
        targetEmployee: { select: { firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(swaps);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch shift swap requests' });
  }
});

export default router;
