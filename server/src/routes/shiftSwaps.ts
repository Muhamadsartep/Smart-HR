import { Router, Request, Response } from 'express';
import prisma from '../prisma';

const router = Router();

// POST /api/shift-swaps  — submit a swap request
router.post('/', async (req: Request, res: Response) => {
  try {
    const { requesterId, targetEmployeeId, requestedShiftId, reason } = req.body;

    if (!requesterId || !targetEmployeeId || !requestedShiftId) {
      return res.status(400).json({ error: 'requesterId, targetEmployeeId, and requestedShiftId are required' });
    }

    // Validate that the requestedShift belongs to the requester
    const shift = await prisma.shift.findUnique({ where: { id: requestedShiftId } });
    if (!shift) return res.status(404).json({ error: 'Shift not found' });
    if (shift.employeeId !== requesterId) {
      return res.status(403).json({ error: 'This shift does not belong to the requester' });
    }

    // Validate target employee exists
    const target = await prisma.employee.findUnique({ where: { id: targetEmployeeId } });
    if (!target) return res.status(404).json({ error: 'Target employee not found' });

    const swapRequest = await prisma.shiftSwap.create({
      data: {
        requesterId,
        targetEmployeeId,
        requestedShiftId,
        reason: reason || null,
        status: 'PENDING',
      },
      include: {
        requester:     { select: { firstName: true, lastName: true } },
        targetEmployee: { select: { firstName: true, lastName: true } },
      },
    });

    res.status(201).json(swapRequest);
  } catch (error) {
    console.error('Shift swap creation error:', error);
    res.status(500).json({ error: 'Failed to create shift swap request' });
  }
});

// GET /api/shift-swaps  — list all swap requests (HR/Admin view)
router.get('/', async (_req: Request, res: Response) => {
  try {
    const swaps = await prisma.shiftSwap.findMany({
      include: {
        requester:      { select: { firstName: true, lastName: true, department: { select: { name: true } } } },
        targetEmployee: { select: { firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(swaps);
  } catch (error) {
    console.error('Shift swap list error:', error);
    res.status(500).json({ error: 'Failed to fetch shift swap requests' });
  }
});

export default router;
