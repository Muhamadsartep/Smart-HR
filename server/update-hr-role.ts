import prisma from './src/prisma.js';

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

async function main() {
  try {
    console.log("Updating HR_MANAGER roles...");
    
    // We update all roles named 'HR_MANAGER' or 'HR' to be a tenant admin
    // and give them all system permissions.
    const result = await prisma.role.updateMany({
      where: {
        name: {
          in: ['HR_MANAGER', 'HR'],
        },
      },
      data: {
        isTenantAdmin: true,
        permissions: ALL_PERMISSIONS,
      },
    });
    
    console.log(`Successfully updated ${result.count} roles.`);
  } catch (error) {
    console.error("Error updating roles:", error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
