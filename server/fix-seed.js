const fs = require('fs');

let content = fs.readFileSync('src/seed.ts', 'utf8');

// 1. Add tenant and role creation at the beginning
const tenantCreation = `
  console.log('🏢 Creating tenant...');
  const tenant = await prisma.tenant.create({
    data: {
      name: 'GMC Hospital',
      slug: 'gmc',
      isActive: true,
    }
  });

  console.log('🔑 Creating roles...');
  const roles = ['SUPER_ADMIN', 'HR_MANAGER', 'DEPT_HEAD', 'STAFF'].map(name => ({
    name,
    tenantId: tenant.id,
    permissions: [],
  }));
  await prisma.role.createMany({ data: roles });

  console.log('🏥 Creating departments...');
`;
content = content.replace("  console.log('🏥 Creating departments...');", tenantCreation);

// 2. Add tenantId: tenant.id to all prisma.*.create({ data: {
content = content.replace(/data:\s*\{/g, 'data: {\n      tenantId: tenant.id,');

// 3. Fix role: 'SUPER_ADMIN' -> role: { connect: { tenantId_name: { tenantId: tenant.id, name: 'SUPER_ADMIN' } } }
content = content.replace(/role:\s*'([^']+)'/g, "role: { connect: { tenantId_name: { tenantId: tenant.id, name: '$1' } } }");

// 4. Also fix targetDepartmentId missing in announcements. Wait, the error was:
// 'senderId' are incompatible, type 'string' is not assignable to type 'never'.
// This is because the Announcement model has:
// senderId String
// sender Employee @relation(...)
// If you provide senderId, it's fine. Wait, prisma might require `sender: { connect: { id: admin.id } }` or just `senderId: admin.id`.
// Actually, Prisma create takes either `senderId: string` or `sender: { connect: ... }` on the `UncheckedCreateInput`, but if `tenantId` is missing, it falls back to `CreateInput` which expects `sender: { connect: ... }` and doesn't allow `senderId` directly if `tenantId` is missing (causing the weird never error). 
// By adding `tenantId: tenant.id`, the `UncheckedCreateInput` should become valid and allow `senderId`, `employeeId`, etc directly!

fs.writeFileSync('src/seed.ts', content);
console.log('Fixed seed.ts');
