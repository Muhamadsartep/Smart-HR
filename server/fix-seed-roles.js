const fs = require('fs');

let content = fs.readFileSync('src/seed.ts', 'utf8');

const roleMapInsertion = `
  await prisma.role.createMany({ data: roles });
  const dbRoles = await prisma.role.findMany({ where: { tenantId: tenant.id } });
  const roleMap = Object.fromEntries(dbRoles.map(r => [r.name, r.id]));
`;
content = content.replace("  await prisma.role.createMany({ data: roles });", roleMapInsertion);

content = content.replace(/role: \{ connect: \{ tenantId_name: \{ tenantId: tenant\.id, name: '([^']+)' \} \} \}/g, "roleId: roleMap['$1']");

fs.writeFileSync('src/seed.ts', content);
console.log('Fixed role relationships in seed.ts');
