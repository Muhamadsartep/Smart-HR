import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';
import { requireTenantAdmin } from '../middleware/auth.js';
import cache, { CacheKeys, CacheTTL } from '../lib/cache.js';
import prisma from '../prisma.js';
import { filterAllowedPermissions } from '../config/featurePermissions.js';

const router = Router();

const AVAILABLE_PERMISSIONS = [
  'dashboard:view',
  'staff:view', 'staff:create', 'staff:edit', 'staff:delete',
  'departments:view', 'departments:manage',
  'recruitment:view', 'recruitment:manage',
  'compliance:view', 'compliance:manage',
  'orgchart:view',
  'performance:view', 'performance:manage',
  'announcements:view', 'announcements:create', 'announcements:delete',
  'accounting:view',
  'reports:view',
  'shifts:view', 'shifts:manage',
  'attendance:view', 'attendance:manage',
  'roster:view',
  'leave:view', 'leave:request', 'leave:approve',
  'payroll:view', 'payroll:manage',
  'access-control:manage',
  'roles:manage',
];

// ── GET /api/roles — list all roles for the current tenant ────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.user;
    const cacheKey = CacheKeys.roles(tenantId);

    const cached = cache.get(cacheKey);
    if (cached) return res.json(cached);

    const db = createTenantPrisma(tenantId);
    const roles = await db.role.findMany({
      include: { _count: { select: { employees: true } } },
      orderBy: [{ isTenantAdmin: 'desc' }, { isDefault: 'desc' }, { name: 'asc' }],
    });

    cache.set(cacheKey, roles, CacheTTL.ROLES);
    res.json(roles);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch roles' });
  }
});

// ── GET /api/roles/permissions — returns the full permission catalogue ────────
router.get('/permissions', (_req: Request, res: Response) => {
  res.json(AVAILABLE_PERMISSIONS);
});

// ── GET /api/roles/:id ────────────────────────────────────────────────────────
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const role = await db.role.findFirst({
      where: { id: String(req.params.id) },
      include: {
        _count: { select: { employees: true } },
        employees: {
          select: { id: true, firstName: true, lastName: true, email: true, jobTitle: true },
          take: 50,
        },
      },
    });
    if (!role) return res.status(404).json({ error: 'Role not found' });
    res.json(role);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch role' });
  }
});

// ── Helper: fetch tenant's enabledFeatures from DB ───────────────────────────
async function getTenantEnabledFeatures(tenantId: string): Promise<string[]> {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { enabledFeatures: true },
  });
  return tenant?.enabledFeatures ?? [];
}

// ── POST /api/roles — create a new role (tenant admin only) ───────────────────
router.post('/', requireTenantAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { name, permissions, isTenantAdmin } = req.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Role name is required and must be a string' });
    }

    const safeName = name.trim().toUpperCase().replace(/\s+/g, '_').replace(/[^A-Z0-9_]/g, '');
    if (!safeName || safeName.length < 2) {
      return res.status(400).json({ error: 'Role name must be at least 2 valid characters (letters, numbers, underscores)' });
    }

    if (permissions !== undefined && !Array.isArray(permissions)) {
      return res.status(400).json({ error: 'permissions must be an array of strings' });
    }

    // ── Feature-gate: strip permissions for disabled modules ─────────────────
    const enabledFeatures = await getTenantEnabledFeatures(req.user.tenantId);
    const requestedPerms = (permissions || []).filter(
      (p: any) => typeof p === 'string' && AVAILABLE_PERMISSIONS.includes(p)
    );
    const allowedPerms = filterAllowedPermissions(requestedPerms, enabledFeatures);
    const blockedPerms = requestedPerms.filter((p: string) => !allowedPerms.includes(p));

    if (blockedPerms.length > 0) {
      return res.status(403).json({
        error: 'Cannot assign permissions for modules that are not subscribed by your organisation.',
        blockedPermissions: blockedPerms,
      });
    }

    const role = await db.role.create({
      data: {
        name: safeName,
        permissions: allowedPerms,
        isTenantAdmin: isTenantAdmin === true,
        isDefault: false,
      } as any,
    });

    cache.invalidate(CacheKeys.roles(req.user.tenantId));
    res.status(201).json(role);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'A role with this name already exists in your organisation' });
    }
    console.error(error);
    res.status(500).json({ error: 'Failed to create role' });
  }
});

// ── PUT /api/roles/:id — update role name / permissions (tenant admin only) ──
router.put('/:id', requireTenantAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { name, permissions, isTenantAdmin } = req.body;

    const existing = await db.role.findFirst({ where: { id: String(req.params.id) } });
    if (!existing) return res.status(404).json({ error: 'Role not found' });

    const data: any = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ error: 'Role name must be a non-empty string' });
      }
      const safeName = name.trim().toUpperCase().replace(/\s+/g, '_').replace(/[^A-Z0-9_]/g, '');
      if (!safeName || safeName.length < 2) {
        return res.status(400).json({ error: 'Invalid role name' });
      }
      data.name = safeName;
    }

    if (permissions !== undefined) {
      if (!Array.isArray(permissions)) {
        return res.status(400).json({ error: 'permissions must be an array of strings' });
      }

      // ── Feature-gate: reject any permission for a disabled module ──────────
      const enabledFeatures = await getTenantEnabledFeatures(req.user.tenantId);
      const requestedPerms = permissions.filter(
        (p: any) => typeof p === 'string' && AVAILABLE_PERMISSIONS.includes(p)
      );
      const allowedPerms = filterAllowedPermissions(requestedPerms, enabledFeatures);
      const blockedPerms = requestedPerms.filter((p: string) => !allowedPerms.includes(p));

      if (blockedPerms.length > 0) {
        return res.status(403).json({
          error: 'Cannot assign permissions for modules that are not subscribed by your organisation.',
          blockedPermissions: blockedPerms,
        });
      }

      data.permissions = allowedPerms;
    }

    if (isTenantAdmin !== undefined) {
      data.isTenantAdmin = isTenantAdmin === true;
    }

    const role = await db.role.update({
      where: { id: String(req.params.id) },
      data,
      include: { _count: { select: { employees: true } } },
    });

    cache.invalidate(CacheKeys.roles(req.user.tenantId));
    res.json(role);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'A role with this name already exists' });
    }
    res.status(500).json({ error: 'Failed to update role' });
  }
});

// ── DELETE /api/roles/:id — delete role (tenant admin only) ───────────────────
router.delete('/:id', requireTenantAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);

    const role = await db.role.findFirst({
      where: { id: String(req.params.id) },
      include: { _count: { select: { employees: true } } },
    });
    if (!role) return res.status(404).json({ error: 'Role not found' });

    if (role.isTenantAdmin) {
      return res.status(400).json({
        error: 'Cannot delete a tenant-admin role. Revoke admin privileges first.',
      });
    }

    if ((role as any)._count.employees > 0) {
      return res.status(400).json({
        error: `Cannot delete role "${role.name}" — ${(role as any)._count.employees} employee(s) are still assigned to it. Reassign them first.`,
      });
    }

    await db.role.delete({ where: { id: String(req.params.id) } });
    cache.invalidate(CacheKeys.roles(req.user.tenantId));
    res.json({ success: true, message: `Role "${role.name}" deleted` });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to delete role' });
  }
});

export default router;
