import { Router, Request, Response } from 'express';
import { requireAdmin } from '../middleware/rbac.js';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';

const router = Router();

/**
 * GET /api/audit-logs
 * Returns the most recent 100 audit-log entries for the caller's tenant.
 * Admin-only — enforced by `requireAdmin`.
 *
 * Each row includes the linked employee's first/last name + email when the
 * actor still exists; otherwise we fall back to the snapshotted `userEmail`.
 */
router.get('/', requireAdmin, async (req: Request, res: Response) => {
  try {
    const tenantId = req.user.tenantId;
    const db = createTenantPrisma(tenantId);

    // Defense-in-depth: createTenantPrisma now scopes AuditLog automatically,
    // but we also include the explicit tenantId filter so a future regression
    // in the wrapper cannot leak cross-tenant audit trails.
    const logs = await db.auditLog.findMany({
      where:   { tenantId },
      orderBy: { createdAt: 'desc' },
      take:    100,
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });

    const shaped = logs.map((l) => {
      const fullName = l.user
        ? `${l.user.firstName ?? ''} ${l.user.lastName ?? ''}`.trim()
        : '';
      return {
        id:         l.id,
        createdAt:  l.createdAt,
        action:     l.action,
        entityName: l.entityName,
        entityId:   l.entityId,
        ipAddress:  l.ipAddress,
        method:     l.method,
        path:       l.path,
        statusCode: l.statusCode,
        userId:     l.userId,
        userEmail:  l.user?.email ?? l.userEmail ?? null,
        userName:   fullName || null,
      };
    });

    res.json(shaped);
  } catch (err: any) {
    console.error('[audit-logs] list failed:', err?.message || err);
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

export default router;
