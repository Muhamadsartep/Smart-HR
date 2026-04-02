import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const router = Router();
const prisma = new PrismaClient();

router.get('/', async (req: Request, res: Response) => {
  try {
    const { weekStart, employeeId } = req.query;
    const where: any = {};
    if (weekStart) {
      const start = new Date(weekStart as string);
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      where.date = { gte: start, lte: end };
    }
    if (employeeId) where.employeeId = employeeId;

    const shifts = await prisma.shift.findMany({
      where,
      include: { employee: { select: { id: true, firstName: true, lastName: true, jobTitle: true, department: { select: { name: true } } } } },
      orderBy: { date: 'asc' },
    });
    res.json(shifts);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch shifts' });
  }
});

router.post('/', async (req: Request, res: Response) => {
  try {
    const { employeeId, date, type, status } = req.body;
    if (!employeeId || !date || !type) {
      return res.status(400).json({ error: 'employeeId, date, and type are required' });
    }
    const shift = await prisma.shift.upsert({
      where: { employeeId_date: { employeeId, date: new Date(date) } },
      update: { type, status: status || 'SCHEDULED' },
      create: { employeeId, date: new Date(date), type, status: status || 'SCHEDULED' },
      include: { employee: { select: { id: true, firstName: true, lastName: true } } },
    });
    res.status(201).json(shift);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create/update shift' });
  }
});

router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { type, status } = req.body;
    const shift = await prisma.shift.update({
      where: { id },
      data: { type, status },
    });
    res.json(shift);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update shift' });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  try {
    await prisma.shift.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete shift' });
  }
});

export default router;
