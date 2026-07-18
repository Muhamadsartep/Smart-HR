import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../prisma.js';
import { requireSuperAdmin, isCallerPlatformAdmin } from '../middleware/superAdmin.js';
import { invalidateTenantCache } from '../middleware/auth.js';
import cache from '../lib/cache.js';

const router = Router();

router.use(requireSuperAdmin);

const ALL_PERMISSIONS = [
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

const DEFAULT_ROLES: { name: string; permissions: string[]; isTenantAdmin: boolean; isDefault: boolean }[] = [
  {
    name: 'ADMIN',
    permissions: ALL_PERMISSIONS,
    isTenantAdmin: true,
    isDefault: false,
  },
  {
    name: 'HR_MANAGER',
    permissions: [
      'dashboard:view',
      'staff:view', 'staff:create', 'staff:edit',
      'recruitment:view', 'recruitment:manage',
      'compliance:view', 'compliance:manage',
      'orgchart:view',
      'performance:view', 'performance:manage',
      'announcements:view', 'announcements:create',
      'reports:view',
      'shifts:view', 'shifts:manage',
      'attendance:view', 'attendance:manage',
      'roster:view',
      'leave:view', 'leave:approve',
      'payroll:view', 'payroll:manage',
    ],
    isTenantAdmin: false,
    isDefault: false,
  },
  {
    name: 'DEPT_HEAD',
    permissions: [
      'dashboard:view',
      'staff:view',
      'compliance:view',
      'orgchart:view',
      'announcements:view',
      'shifts:view',
      'attendance:view',
      'roster:view',
      'leave:view', 'leave:approve',
      'performance:view',
    ],
    isTenantAdmin: false,
    isDefault: false,
  },
  {
    name: 'STAFF',
    permissions: [
      'dashboard:view',
      'announcements:view',
      'attendance:view',
      'roster:view',
      'leave:view', 'leave:request',
      'payroll:view',
    ],
    isTenantAdmin: false,
    isDefault: true,
  },
];

type RoleDef = typeof DEFAULT_ROLES[number];

const STAFF_ROLE: RoleDef = DEFAULT_ROLES.find(r => r.name === 'STAFF')!;

const INDUSTRY_ROLES: Record<string, RoleDef[]> = {
  healthcare: [
    ...DEFAULT_ROLES,
    { name: 'DOCTOR', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'NURSE', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'PHARMACIST', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
  ],
  education: [
    ...DEFAULT_ROLES,
    { name: 'PRINCIPAL', permissions: DEFAULT_ROLES.find(r => r.name === 'DEPT_HEAD')!.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'TEACHER', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'COUNSELOR', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
  ],
  technology: [
    ...DEFAULT_ROLES,
    { name: 'ENGINEERING_LEAD', permissions: DEFAULT_ROLES.find(r => r.name === 'DEPT_HEAD')!.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'DEVELOPER', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'QA_ENGINEER', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
  ],
  retail: [
    ...DEFAULT_ROLES,
    { name: 'STORE_MANAGER', permissions: DEFAULT_ROLES.find(r => r.name === 'DEPT_HEAD')!.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'CASHIER', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'WAREHOUSE_STAFF', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
  ],
  manufacturing: [
    ...DEFAULT_ROLES,
    { name: 'PLANT_MANAGER', permissions: DEFAULT_ROLES.find(r => r.name === 'DEPT_HEAD')!.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'TECHNICIAN', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'QUALITY_INSPECTOR', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
  ],
  hospitality: [
    ...DEFAULT_ROLES,
    { name: 'FRONT_DESK', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'HOUSEKEEPING', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
    { name: 'CHEF', permissions: STAFF_ROLE.permissions, isTenantAdmin: false, isDefault: false },
  ],
};

// ── POST /api/super-admin/tenants — register a new tenant ─────────────────────
router.get('/industries', (_req: Request, res: Response) => {
  const industries = Object.keys(INDUSTRY_ROLES).map(key => ({
    value: key,
    label: key.charAt(0).toUpperCase() + key.slice(1),
    extraRoles: INDUSTRY_ROLES[key]
      .filter(r => !DEFAULT_ROLES.some(dr => dr.name === r.name))
      .map(r => r.name),
  }));
  res.json(industries);
});

router.post('/tenants', async (req: Request, res: Response) => {
  try {
    const {
      name,
      slug,
      industry,
      primaryColor,
      accentColor,
      adminEmail,
      adminPassword,
      adminFirstName,
      adminLastName,
      latitude,
      longitude,
      attendanceRadius,
    } = req.body;

    if (!name || !slug || !adminEmail || !adminPassword || !adminFirstName || !adminLastName) {
      return res.status(400).json({
        error: 'Required: name, slug, adminEmail, adminPassword, adminFirstName, adminLastName',
      });
    }

    const safeSlug = slug.toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!safeSlug || safeSlug.length < 2) {
      return res.status(400).json({ error: 'Slug must be at least 2 lowercase alphanumeric characters' });
    }

    const existingTenant = await prisma.tenant.findUnique({ where: { slug: safeSlug } });
    if (existingTenant) {
      return res.status(409).json({ error: `Tenant with slug "${safeSlug}" already exists` });
    }

    const result = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name,
          slug: safeSlug,
          industry: industry || null,
          primaryColor: primaryColor || '#111827',
          accentColor: accentColor || '#3B82F6',
          ...(latitude   !== undefined && latitude   !== '' && { latitude:   parseFloat(latitude)   }),
          ...(longitude  !== undefined && longitude  !== '' && { longitude:  parseFloat(longitude)  }),
          ...(attendanceRadius !== undefined && attendanceRadius !== '' && { attendanceRadius: parseInt(attendanceRadius, 10) }),
        },
      });

      const industryKey = (industry || '').toLowerCase();
      const rolesToSeed = INDUSTRY_ROLES[industryKey] || DEFAULT_ROLES;

      const createdRoles: Record<string, string> = {};
      for (const r of rolesToSeed) {
        const role = await tx.role.create({
          data: { tenantId: tenant.id, ...r },
        });
        createdRoles[r.name] = role.id;
      }

      const adminDept = await tx.department.create({
        data: {
          tenantId: tenant.id,
          name: 'General Administration',
          code: 'ADMIN',
        },
      });

      const passwordHash = await bcrypt.hash(adminPassword, 10);
      const admin = await tx.employee.create({
        data: {
          tenantId: tenant.id,
          employeeId: 'EMP-0001',
          firstName: adminFirstName,
          lastName: adminLastName,
          email: adminEmail.toLowerCase(),
          jobTitle: 'Administrator',
          roleId: createdRoles['ADMIN'],
          departmentId: adminDept.id,
          joiningDate: new Date(),
          baseSalary: 0,
          passwordHash,
        },
      });

      return { tenant, admin, rolesCreated: Object.keys(createdRoles).length };
    });

    res.status(201).json({
      message: `Tenant "${result.tenant.name}" created with ${result.rolesCreated} default roles`,
      tenant: {
        id: result.tenant.id,
        name: result.tenant.name,
        slug: result.tenant.slug,
        industry: result.tenant.industry,
      },
      admin: {
        id: result.admin.id,
        email: result.admin.email,
        name: `${result.admin.firstName} ${result.admin.lastName}`,
      },
    });
  } catch (error: any) {
    console.error('Create tenant error:', error);
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'The slug or admin email is already in use. Please choose a different slug or email.' });
    }
    res.status(500).json({ error: error.message || 'Failed to create tenant' });
  }
});

// ── GET /api/super-admin/tenants — list all tenants ───────────────────────────
router.get('/tenants', async (_req: Request, res: Response) => {
  try {
    const tenants = await prisma.tenant.findMany({
      include: {
        _count: { select: { employees: true, departments: true, roles: true } },
        employees: {
          where: { role: { isTenantAdmin: true } },
          select: { id: true, email: true, firstName: true, lastName: true },
          take: 1,
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(tenants.map(t => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      isActive: t.isActive,
      industry: t.industry,
      primaryColor: t.primaryColor,
      accentColor: t.accentColor,
      logoUrl: t.logoUrl,
      latitude: t.latitude,
      longitude: t.longitude,
      attendanceRadius: t.attendanceRadius,
      enabledFeatures: t.enabledFeatures,
      createdAt: t.createdAt,
      counts: t._count,
      adminEmail: t.employees[0]?.email ?? null,
      adminId: t.employees[0]?.id ?? null,
    })));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch tenants' });
  }
});

// ── GET /api/super-admin/tenants/:id — single tenant detail ───────────────────
router.get('/tenants/:id', async (req: Request, res: Response) => {
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: String(req.params.id) },
      include: {
        _count: { select: { employees: true, departments: true, roles: true } },
        roles: { select: { id: true, name: true, isTenantAdmin: true, isDefault: true } },
        departments: { select: { id: true, name: true, code: true } },
      },
    });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });
    res.json(tenant);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch tenant' });
  }
});

// ── PUT /api/super-admin/tenants/:id — update tenant metadata + admin creds ────
router.put('/tenants/:id', async (req: Request, res: Response) => {
  try {
    const existing = await prisma.tenant.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) return res.status(404).json({ error: 'Tenant not found' });

    const {
      name, slug, industry, primaryColor, accentColor, logoUrl,
      latitude, longitude, attendanceRadius,
      enabledFeatures,
      adminEmail, adminPassword,
    } = req.body;

    if (slug !== undefined && slug !== existing.slug) {
      const safeSlug = slug.toLowerCase().replace(/[^a-z0-9-]/g, '');
      if (!safeSlug || safeSlug.length < 2) {
        return res.status(400).json({ error: 'Slug must be at least 2 lowercase alphanumeric characters' });
      }
      const conflict = await prisma.tenant.findUnique({ where: { slug: safeSlug } });
      if (conflict) return res.status(409).json({ error: `Slug "${safeSlug}" is already taken` });
      req.body.slug = safeSlug;
    }

    // Validate new admin email uniqueness (across all tenants) if changing it
    if (adminEmail) {
      const emailConflict = await prisma.employee.findFirst({
        where: { email: adminEmail.toLowerCase(), tenantId: { not: String(req.params.id) } },
      });
      if (emailConflict) {
        return res.status(400).json({ error: 'That email address is already in use by another tenant.' });
      }
    }

    const [tenant] = await prisma.$transaction(async (tx) => {
      const updatedTenant = await tx.tenant.update({
        where: { id: String(req.params.id) },
        data: {
          ...(name             !== undefined && { name }),
          ...(req.body.slug    !== undefined && { slug: req.body.slug }),
          ...(industry         !== undefined && { industry }),
          ...(primaryColor     !== undefined && { primaryColor }),
          ...(accentColor      !== undefined && { accentColor }),
          ...(logoUrl          !== undefined && { logoUrl }),
          ...(latitude         !== undefined && latitude  !== '' && { latitude:         parseFloat(latitude) }),
          ...(longitude        !== undefined && longitude !== '' && { longitude:        parseFloat(longitude) }),
          ...(attendanceRadius !== undefined && attendanceRadius !== '' && { attendanceRadius: parseInt(attendanceRadius, 10) }),
          ...(latitude  === '' && { latitude:  null }),
          ...(longitude === '' && { longitude: null }),
          ...(Array.isArray(enabledFeatures) && { enabledFeatures }),
        },
      });

      // Update admin credentials if provided
      if (adminEmail || adminPassword) {
        const adminUser = await tx.employee.findFirst({
          where: { tenantId: String(req.params.id), role: { isTenantAdmin: true } },
        });
        if (adminUser) {
          const credUpdate: any = {};
          if (adminEmail) credUpdate.email = adminEmail.toLowerCase();
          if (adminPassword) {
            credUpdate.passwordHash = await bcrypt.hash(adminPassword, 10);
          }
          await tx.employee.update({ where: { id: adminUser.id }, data: credUpdate });
        }
      }

      return [updatedTenant];
    });

    // Aggressively clear ALL possible cache keys for this tenant.
    // Use both the PRE-UPDATE slug (existing.slug) and the new slug so a
    // slug-change never leaves a stale entry behind.
    invalidateTenantCache(tenant.id);
    cache.invalidate(`branding:${existing.slug}`);   // old slug (pre-update)
    cache.invalidate(`branding:${tenant.slug}`);     // new slug (post-update)
    cache.invalidate(`branding:${tenant.id}`);       // id-keyed entry
    cache.invalidate(`tenant:${tenant.id}`);
    cache.invalidatePrefix(`roles:${tenant.id}`);
    res.json(tenant);
  } catch (error: any) {
    console.error('Update tenant error:', error);
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'That email or slug is already in use.' });
    }
    res.status(500).json({ error: error.message || 'Failed to update tenant' });
  }
});

// ── PATCH /api/super-admin/tenants/:id/suspend — toggle isActive ──────────────
router.patch('/tenants/:id/suspend', async (req: Request, res: Response) => {
  try {
    const existing = await prisma.tenant.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) return res.status(404).json({ error: 'Tenant not found' });

    const tenant = await prisma.tenant.update({
      where: { id: String(req.params.id) },
      data: { isActive: !existing.isActive },
    });

    invalidateTenantCache(tenant.id);
    cache.invalidate(`branding:${tenant.id}`);
    cache.invalidate(`branding:${tenant.slug}`);
    cache.invalidate(`tenant:${tenant.id}`);

    res.json({
      message: tenant.isActive
        ? `Tenant "${tenant.name}" has been reactivated`
        : `Tenant "${tenant.name}" has been suspended`,
      tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug, isActive: tenant.isActive },
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to toggle tenant status' });
  }
});

// ── DELETE /api/super-admin/tenants/:id — full cascade delete ─────────────────
router.delete('/tenants/:id', async (req: Request, res: Response) => {
  console.log(`[DELETE /tenants] id=${req.params.id} user=${(req as any).user?.email} isPlatformAdmin=${(req as any).user?.isPlatformAdmin}`);
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: String(req.params.id) } });
    if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

    // Double-check using isCallerPlatformAdmin so stale JWTs (where the
    // isPlatformAdmin claim may be false) are still evaluated correctly
    // against the current PLATFORM_ADMIN_EMAILS env-var.
    const user = (req as any).user;
    if (!isCallerPlatformAdmin(user)) {
      return res.status(403).json({ error: 'Only platform admins can delete tenants' });
    }

    // Prevent deleting the tenant the platform admin belongs to — that would
    // lock everyone out of the system.
    if (tenant.id === user.tenantId) {
      return res.status(400).json({ error: 'You cannot delete the tenant your own account belongs to.' });
    }

    // Cascade-delete everything owned by this tenant.
    // All child models have onDelete: Cascade on their tenantId → Tenant FK,
    // so a single tenant.delete() triggers full DB-level cascade.
    await prisma.tenant.delete({ where: { id: String(req.params.id) } });

    // Purge all cache keys associated with this tenant
    cache.invalidate(`branding:${tenant.slug}`);
    cache.invalidate(`branding:${tenant.id}`);
    cache.invalidate(`tenant:${tenant.id}`);
    invalidateTenantCache(tenant.id);

    res.json({ message: `Tenant "${tenant.name}" and all its data have been permanently deleted.` });
  } catch (error: any) {
    console.error('Delete tenant error:', error);
    res.status(500).json({ error: error.message || 'Failed to delete tenant' });
  }
});

// ── GET /api/super-admin/stats — platform-wide summary ────────────────────────
router.get('/stats', async (_req: Request, res: Response) => {
  try {
    const cacheKey = 'platform:stats';
    const cached = cache.get(cacheKey);
    if (cached) return res.json(cached);

    const [tenantCount, activeCount, employeeCount] = await Promise.all([
      prisma.tenant.count(),
      prisma.tenant.count({ where: { isActive: true } }),
      prisma.employee.count({ where: { isActive: true } }),
    ]);

    const result = { tenantCount, activeCount, suspendedCount: tenantCount - activeCount, employeeCount };
    cache.set(cacheKey, result, 15_000);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch platform stats' });
  }
});

export default router;
