import { Router, Request, Response } from 'express';
import { requireAdmin } from '../middleware/rbac.js';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';

const router = Router();

function computeStatus(expiryDate: Date): 'Active' | 'Expiring Soon' | 'Expired' {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const expiry = new Date(expiryDate);
  expiry.setHours(0, 0, 0, 0);
  const daysLeft = Math.ceil((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (daysLeft < 0)  return 'Expired';
  if (daysLeft <= 30) return 'Expiring Soon';
  return 'Active';
}

const EMPLOYEE_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  jobTitle: true,
  department: { select: { id: true, name: true } },
};

// ── GET /api/licenses ─────────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const licenses = await db.license.findMany({
      include: { employee: { select: EMPLOYEE_SELECT } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(licenses.map(l => ({ ...l, status: computeStatus(l.expiryDate) })));
  } catch {
    res.status(500).json({ error: 'Failed to fetch licenses' });
  }
});

// ── POST /api/licenses ────────────────────────────────────────────────────────
router.post('/', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { employeeId, licenseType, licenseNumber, issuingAuthority, issueDate, expiryDate, notes, documentUrl } = req.body;

    if (!employeeId || !licenseType || !licenseNumber || !issueDate || !expiryDate) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const license = await db.license.create({
      data: {
        employeeId,
        licenseType,
        licenseNumber,
        issuingAuthority: issuingAuthority || null,
        issueDate:        new Date(issueDate),
        expiryDate:       new Date(expiryDate),
        notes:            notes       || null,
        documentUrl:      documentUrl || null,
      } as any,
      include: { employee: { select: EMPLOYEE_SELECT } },
    });

    res.status(201).json({ ...license, status: computeStatus(license.expiryDate) });
  } catch {
    res.status(500).json({ error: 'Failed to create license' });
  }
});

// ── DELETE /api/licenses/:id ──────────────────────────────────────────────────
router.delete('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    await db.license.delete({ where: { id: String(req.params.id) } });
    res.json({ message: 'License deleted' });
  } catch {
    res.status(500).json({ error: 'Failed to delete license' });
  }
});

export default router;
