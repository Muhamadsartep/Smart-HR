import { EmployeeStatus } from '@prisma/client';
import { Router, Request, Response } from 'express';
import { requireAdmin } from '../middleware/rbac.js';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';

const router = Router();

// ── GET /api/documents/expiring?days=30 ───────────────────────────────────────
router.get('/expiring', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const days   = parseInt(req.query.days as string) || 30;
    const today  = new Date();
    today.setHours(0, 0, 0, 0);
    const cutoff = new Date(today.getTime() + days * 24 * 60 * 60 * 1000);

    const expiring = await db.employee.findMany({
      where: {
        licenseExpiryDate: { gte: today, lte: cutoff },
        status: EmployeeStatus.ACTIVE,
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
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId } = req.query;
    const docs = await db.document.findMany({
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
router.post('/', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, documentType, fileName, fileUrl, expiryDate } = req.body;
    if (!employeeId || !documentType || !fileName || !fileUrl) {
      return res.status(400).json({ error: 'employeeId, documentType, fileName and fileUrl are required' });
    }

    const doc = await db.document.create({
      data: {
        employeeId, documentType, fileName, fileUrl,
        expiryDate: expiryDate ? new Date(expiryDate) : undefined,
      } as any,
    });
    res.status(201).json(doc);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create document' });
  }
});

// ── DELETE /api/documents/:id ─────────────────────────────────────────────────
router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.document.delete({ where: { id: String(req.params.id) } });
    res.json({ message: 'Document deleted' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete document' });
  }
});

export default router;
