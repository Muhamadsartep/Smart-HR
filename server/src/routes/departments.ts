import { Router, Request, Response } from 'express';
import prisma from '../prisma';

const router = Router();

router.get('/', async (req: Request, res: Response) => {
  try {
    const departments = await prisma.department.findMany({
      include: {
        _count: { select: { employees: true } },
        employees: {
          where: { isActive: true },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
            role: true,
            avatar: true,
            email: true,
            status: true,
          },
          orderBy: { firstName: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
    res.json(departments);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch departments' });
  }
});

router.get('/:id', async (req: Request, res: Response) => {
  try {
    const dept = await prisma.department.findUnique({
      where: { id: req.params.id },
      include: {
        _count: { select: { employees: true } },
        employees: {
          where: { isActive: true },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
            role: true,
            avatar: true,
            email: true,
            status: true,
          },
          orderBy: { firstName: 'asc' },
        },
      },
    });
    if (!dept) return res.status(404).json({ error: 'Department not found' });
    res.json(dept);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch department' });
  }
});

router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, code, headId } = req.body;
    if (!name || !code) return res.status(400).json({ error: 'Name and code required' });
    const dept = await prisma.department.create({ data: { name, code, headId } });
    res.status(201).json(dept);
  } catch (error: any) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'Department name or code already exists' });
    res.status(500).json({ error: 'Failed to create department' });
  }
});

router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { name, code, headId } = req.body;
    const dept = await prisma.department.update({
      where: { id: req.params.id },
      data: { name, code, headId }
    });
    res.json(dept);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update department' });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  try {
    await prisma.department.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete department' });
  }
});

export default router;
