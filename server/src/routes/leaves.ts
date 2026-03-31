import { Router, Request, Response } from 'express';
import prisma from '../prisma';

const router = Router();

// GET leave requests
router.get('/', async (req: Request, res: Response) => {
  try {
    const { employeeId, status, type } = req.query;

    const where: any = {};
    if (employeeId) where.employeeId = employeeId as string;
    if (status) where.status = status as string;
    if (type) where.type = type as string;

    const leaves = await prisma.leave.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeId: true,
            jobTitle: true, avatar: true,
            department: { select: { name: true } }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(leaves);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch leave requests' });
  }
});

// GET leave stats
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const [pending, approved, rejected, onLeaveToday] = await Promise.all([
      prisma.leave.count({ where: { status: { in: ['PENDING_HEAD', 'PENDING_HR'] } } }),
      prisma.leave.count({ where: { status: 'APPROVED' } }),
      prisma.leave.count({ where: { status: 'REJECTED' } }),
      prisma.leave.count({
        where: {
          status: 'APPROVED',
          startDate: { lte: new Date() },
          endDate: { gte: new Date() }
        }
      })
    ]);
    res.json({ pending, approved, rejected, onLeaveToday });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch leave stats' });
  }
});

// POST create leave request
router.post('/', async (req: Request, res: Response) => {
  try {
    const { employeeId, type, startDate, endDate, reason } = req.body;
    if (!employeeId || !type || !startDate || !endDate || !reason) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const leave = await prisma.leave.create({
      data: {
        employeeId,
        type,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        reason,
        status: 'PENDING_HEAD'
      },
      include: {
        employee: {
          select: {
            id: true, firstName: true, lastName: true,
            department: { select: { name: true } }
          }
        }
      }
    });

    res.status(201).json(leave);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create leave request' });
  }
});

// PATCH update leave status (approve/reject)
router.patch('/:id/status', async (req: Request, res: Response) => {
  try {
    const { status, approvedById, comments } = req.body;
    if (!status) return res.status(400).json({ error: 'Status required' });

    const validStatuses = ['PENDING_HEAD', 'PENDING_HR', 'APPROVED', 'REJECTED'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const leave = await prisma.leave.update({
      where: { id: req.params.id },
      data: { status, approvedById, comments },
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true }
        }
      }
    });

    res.json(leave);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update leave status' });
  }
});

// DELETE leave request
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    await prisma.leave.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete leave request' });
  }
});

export default router;
