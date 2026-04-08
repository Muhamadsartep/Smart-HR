/**
 * Multi-tenant seed for Garmyan Medical City HRIS
 *
 * Creates:
 *   - 1 Tenant (Garmyan Medical City)
 *   - 5 Roles (Admin, HR Manager, Department Head, Doctor, Staff)
 *   - 8 Departments
 *   - 10 Employees (including the admin login)
 *   - 4 Shift Templates (seeded per-tenant)
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding multi-tenant database...');

  // ── 1. Tenant ───────────────────────────────────────────────────────────────
  const tenant = await prisma.tenant.upsert({
    where:  { slug: 'gmc' },
    update: {
      latitude:         34.623994,
      longitude:        45.299989,
      attendanceRadius: 100,
    },
    create: {
      name:             'Garmyan Medical City',
      slug:             'gmc',
      isActive:         true,
      latitude:         34.623994,
      longitude:        45.299989,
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
      name: 'DOCTOR',
      permissions: [
        'dashboard:view',
        'staff:view',
        'announcements:view',
        'attendance:view',
        'roster:view',
        'leave:view', 'leave:request',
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

  // ── 3. Departments ───────────────────────────────────────────────────────────
  const DEPARTMENTS = [
    { name: 'Administration',     code: 'ADMIN' },
    { name: 'Human Resources',    code: 'HR' },
    { name: 'Internal Medicine',  code: 'INT-MED' },
    { name: 'Surgery',            code: 'SURG' },
    { name: 'Emergency',          code: 'EMRG' },
    { name: 'Pediatrics',         code: 'PED' },
    { name: 'Radiology',          code: 'RAD' },
    { name: 'Laboratory',         code: 'LAB' },
  ];

  const deptIds: Record<string, string> = {};
  for (const d of DEPARTMENTS) {
    const dept = await prisma.department.upsert({
      where:  { tenantId_code: { tenantId, code: d.code } },
      update: { name: d.name },
      create: { tenantId, name: d.name, code: d.code },
    });
    deptIds[d.code] = dept.id;
    console.log(`✅ Dept: ${dept.name}`);
  }

  // ── 4. Shift Templates ───────────────────────────────────────────────────────
  const SHIFT_TEMPLATES = [
    { name: 'MORNING', label: 'بەیانی',      startTime: '08:00', endTime: '20:00', color: '#f59e0b', bgColor: '#fef3c7', isDefault: true },
    { name: 'EVENING', label: 'ئێوارەی',     startTime: '14:00', endTime: '22:00', color: '#2b7cee', bgColor: '#dbeafe', isDefault: true },
    { name: 'NIGHT',   label: 'شەوانە',      startTime: '20:00', endTime: '08:00', color: '#8b5cf6', bgColor: '#ede9fe', isDefault: true },
    { name: 'OFF',     label: 'دەوامنەکردن', startTime: '00:00', endTime: '00:00', color: '#94a3b8', bgColor: '#f1f5f9', isDefault: true },
  ];
  for (const tpl of SHIFT_TEMPLATES) {
    const existing = await prisma.shiftTemplate.findFirst({
      where: { tenantId, name: tpl.name },
    });
    if (!existing) {
      await prisma.shiftTemplate.create({ data: { tenantId, ...tpl } });
    }
  }
  console.log('✅ Shift templates seeded');

  // ── 5. Employees ──────────────────────────────────────────────────────────────
  const PASSWORD_HASH = await bcrypt.hash('password123', 10);

  const EMPLOYEES = [
    {
      employeeId:   'EMP-0001',
      firstName:    'Admin',
      lastName:     'GMC',
      email:        'admin@gmc.com',
      jobTitle:     'System Administrator',
      roleKey:      'ADMIN',
      deptCode:     'ADMIN',
      baseSalary:   2_500_000,
      isTenantAdmin: true,
    },
    {
      employeeId: 'EMP-0002',
      firstName:  'Sara',
      lastName:   'Ahmed',
      email:      'sara.hr@gmc.com',
      jobTitle:   'HR Manager',
      roleKey:    'HR_MANAGER',
      deptCode:   'HR',
      baseSalary: 1_800_000,
    },
    {
      employeeId: 'EMP-0003',
      firstName:  'Dr. Karwan',
      lastName:   'Omar',
      email:      'karwan.omar@gmc.com',
      jobTitle:   'Head of Internal Medicine',
      roleKey:    'DEPT_HEAD',
      deptCode:   'INT-MED',
      baseSalary: 3_200_000,
    },
    {
      employeeId: 'EMP-0004',
      firstName:  'Dr. Shno',
      lastName:   'Ibrahim',
      email:      'shno.ibrahim@gmc.com',
      jobTitle:   'Surgeon',
      roleKey:    'DOCTOR',
      deptCode:   'SURG',
      baseSalary: 3_500_000,
    },
    {
      employeeId: 'EMP-0005',
      firstName:  'Ava',
      lastName:   'Hassan',
      email:      'ava.hassan@gmc.com',
      jobTitle:   'Emergency Nurse',
      roleKey:    'STAFF',
      deptCode:   'EMRG',
      baseSalary: 1_200_000,
    },
    {
      employeeId: 'EMP-0006',
      firstName:  'Dina',
      lastName:   'Rashid',
      email:      'dina.rashid@gmc.com',
      jobTitle:   'Radiologist',
      roleKey:    'DOCTOR',
      deptCode:   'RAD',
      baseSalary: 2_800_000,
    },
    {
      employeeId: 'EMP-0007',
      firstName:  'Soran',
      lastName:   'Jalal',
      email:      'soran.jalal@gmc.com',
      jobTitle:   'Lab Technician',
      roleKey:    'STAFF',
      deptCode:   'LAB',
      baseSalary: 900_000,
    },
    {
      employeeId: 'EMP-0008',
      firstName:  'Narin',
      lastName:   'Ali',
      email:      'narin.ali@gmc.com',
      jobTitle:   'Pediatrician',
      roleKey:    'DOCTOR',
      deptCode:   'PED',
      baseSalary: 2_600_000,
    },
  ];

  for (const emp of EMPLOYEES) {
    const employee = await prisma.employee.upsert({
      where:  { tenantId_employeeId: { tenantId, employeeId: emp.employeeId } },
      update: {},
      create: {
        tenantId,
        employeeId:    emp.employeeId,
        firstName:     emp.firstName,
        lastName:      emp.lastName,
        email:         emp.email,
        jobTitle:      emp.jobTitle,
        roleId:        createdRoles[emp.roleKey],
        departmentId:  deptIds[emp.deptCode],
        joiningDate:   new Date('2023-01-01'),
        baseSalary:    emp.baseSalary,
        status:        'ACTIVE',
        isActive:      true,
        isTenantAdmin: emp.isTenantAdmin ?? false,
        passwordHash:  PASSWORD_HASH,
        annualLeaveBalance: 14,
        sickLeaveBalance:   7,
        allowedPages: [],
      },
    });
    console.log(`✅ Employee: ${employee.firstName} ${employee.lastName} (${employee.email})`);
  }

  console.log('\n🎉 Seed complete!');
  console.log('   Login: admin@gmc.com / password123');
  console.log('   Tenant slug: gmc');
}

main()
  .catch(e => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
