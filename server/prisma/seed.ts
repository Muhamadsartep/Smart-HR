/**
 * Single-tenant seed for Kalar HR
 *
 * Creates:
 *   - 1 Tenant  (Main System)
 *   - 5 Roles   (ADMIN, HR_MANAGER, DEPT_HEAD, ACCOUNTING, STAFF)
 *   - 1 Department (Administration)
 *   - 4 Shift Templates
 *   - 1 Admin Employee  →  admin@admin.com / password
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // ── 1. Tenant ───────────────────────────────────────────────────────────────
  const tenant = await prisma.tenant.upsert({
    where:  { slug: 'main' },
    update: {
      name:             'Main System',
      isActive:         true,
      attendanceRadius: 100,
    },
    create: {
      name:             'Main System',
      slug:             'main',
      isActive:         true,
      attendanceRadius: 100,
    },
  });
  console.log(`✅ Tenant: ${tenant.name} (${tenant.id})`);

  const tenantId = tenant.id;

  // ── 2. Roles ─────────────────────────────────────────────────────────────────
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

  const ROLES: { name: string; permissions: string[]; isTenantAdmin: boolean; isDefault: boolean }[] = [
    {
      name:          'ADMIN',
      permissions:   ALL_PERMISSIONS,
      isTenantAdmin: true,
      isDefault:     false,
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
      isDefault:     false,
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
      isDefault:     false,
    },
    {
      name: 'ACCOUNTING',
      permissions: [
        'dashboard:view',
        'staff:view',
        'announcements:view',
        'attendance:view',
        'roster:view',
        'leave:view', 'leave:request',
        'payroll:view', 'payroll:manage',
        'accounting:view',
      ],
      isTenantAdmin: false,
      isDefault:     false,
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
      isDefault:     true,
    },
  ];

  const createdRoles: Record<string, string> = {};
  for (const roleData of ROLES) {
    const role = await prisma.role.upsert({
      where:  { tenantId_name: { tenantId, name: roleData.name } },
      update: { permissions: roleData.permissions, isTenantAdmin: roleData.isTenantAdmin },
      create: { tenantId, ...roleData },
    });
    createdRoles[roleData.name] = role.id;
    console.log(`✅ Role: ${role.name}`);
  }

  // ── 3. Department ────────────────────────────────────────────────────────────
  const adminDept = await prisma.department.upsert({
    where:  { tenantId_code: { tenantId, code: 'ADMIN' } },
    update: { name: 'Administration' },
    create: { tenantId, name: 'Administration', code: 'ADMIN' },
  });
  console.log(`✅ Department: ${adminDept.name}`);

  // ── 4. Shift Templates ───────────────────────────────────────────────────────
  const SHIFT_TEMPLATES = [
    { name: 'MORNING', label: 'بەیانی',      startTime: '08:00', endTime: '20:00', color: '#f59e0b', bgColor: '#fef3c7', isDefault: true },
    { name: 'EVENING', label: 'ئێوارەی',     startTime: '14:00', endTime: '22:00', color: '#2b7cee', bgColor: '#dbeafe', isDefault: true },
    { name: 'NIGHT',   label: 'شەوانە',      startTime: '20:00', endTime: '08:00', color: '#8b5cf6', bgColor: '#ede9fe', isDefault: true },
    { name: 'OFF',     label: 'دەوامنەکردن', startTime: '00:00', endTime: '00:00', color: '#94a3b8', bgColor: '#f1f5f9', isDefault: true },
  ];
  for (const tpl of SHIFT_TEMPLATES) {
    const existing = await prisma.shiftTemplate.findFirst({ where: { tenantId, name: tpl.name } });
    if (!existing) {
      await prisma.shiftTemplate.create({ data: { tenantId, ...tpl } });
    }
  }
  console.log('✅ Shift templates seeded');

  // ── 5. Admin Employee ────────────────────────────────────────────────────────
  const PASSWORD_HASH = await bcrypt.hash('password', 10);

  const admin = await prisma.employee.upsert({
    where:  { tenantId_employeeId: { tenantId, employeeId: 'EMP-0001' } },
    update: {
      email:        'admin@admin.com',
      passwordHash: PASSWORD_HASH,
      roleId:       createdRoles['ADMIN'],
      isTenantAdmin: true,
    },
    create: {
      tenantId,
      employeeId:         'EMP-0001',
      firstName:          'System',
      lastName:           'Admin',
      email:              'admin@admin.com',
      jobTitle:           'System Administrator',
      roleId:             createdRoles['ADMIN'],
      departmentId:       adminDept.id,
      joiningDate:        new Date('2024-01-01'),
      baseSalary:         0,
      status:             'ACTIVE',
      isActive:           true,
      isTenantAdmin:      true,
      passwordHash:       PASSWORD_HASH,
      annualLeaveBalance: 30,
      sickLeaveBalance:   15,
      allowedPages:       [],
    },
  });
  console.log(`✅ Admin: ${admin.firstName} ${admin.lastName} (${admin.email})`);

  console.log('\n🎉 Seed complete!');
  console.log('   Login: admin@admin.com / password');
}

main()
  .catch(e => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
