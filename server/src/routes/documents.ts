import { Prisma } from '@prisma/client';
import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requirePermissionOrAdmin } from '../middleware/rbac.js';

const router = Router();

// ── GET /api/documents/expiring?days=30 ───────────────────────────────────────
router.get('/expiring', async (req: Request, res: Response) => {
  try {
    const days   = parseInt(req.query.days as string) || 30;
    const today  = new Date();
    today.setHours(0, 0, 0, 0);
    const cutoff = new Date(today.getTime() + days * 24 * 60 * 60 * 1000);

    const expiring = await prisma.employee.findMany({
      where: {
        licenseExpiryDate: { gte: today, lte: cutoff },
        status: 'ACTIVE',
      },
      select: {
        id: true, firstName: true, lastName: true,
        jobTitle: true, email: true, avatar: true,
        licenseExpiryDate: true,
        department: { select: { name: true } },
      },
      orderBy: { licenseExpiryDate: 'asc' },
    });

    const result = expiring.map(e => {
      const expiryDate = new Date(e.licenseExpiryDate!);
      const daysLeft = Math.ceil((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      return { ...e, daysLeft, licenseExpiryDate: e.licenseExpiryDate?.toISOString() };
    });

    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch expiring licenses' });
  }
});

// ── GET /api/documents?employeeId=... ─────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.query;
    const docs = await prisma.document.findMany({
      where: employeeId ? { employeeId: employeeId as string } : undefined,
      orderBy: { uploadedAt: 'desc' },
    });
    res.json(docs);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch documents' });
  }
});

// ── POST /api/documents ───────────────────────────────────────────────────────
router.post('/', requirePermissionOrAdmin('page:compliance'), async (req: Request, res: Response) => {
  try {
    const { employeeId, documentType, fileName, fileUrl, expiryDate } = req.body;
    if (!employeeId || !documentType || !fileName || !fileUrl) {
      return res.status(400).json({ error: 'employeeId, documentType, fileName and fileUrl are required' });
    }

    const doc = await prisma.document.create({
      data: {
        documentType, fileName, fileUrl,
        expiryDate: expiryDate ? new Date(expiryDate) : undefined,
        employee: { connect: { id: employeeId } },
        tenant: { connect: { id: req.user.tenantId } },
      },
    });
    res.status(201).json(doc);
  } catch (error: any) {
    console.error('[POST /documents] Error:', error);
    res.status(500).json({ error: error.message || 'Failed to create document' });
  }
});

// ── DELETE /api/documents/:id ─────────────────────────────────────────────────
router.delete('/:id', requirePermissionOrAdmin('page:compliance'), async (req: Request, res: Response) => {
  try {
    await prisma.document.delete({ where: { id: String(req.params.id) } });
    res.json({ message: 'Document deleted' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete document' });
  }
});

export default router;
