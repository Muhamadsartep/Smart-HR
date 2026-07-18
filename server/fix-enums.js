const fs = require('fs');

function replaceStatus() {
  const files = [
    'src/routes/employees.ts',
    'src/routes/payroll.ts',
    'src/routes/documents.ts',
    'src/routes/dashboard.ts',
    'src/routes/candidates.ts',
    'src/seed.ts'
  ];

  for (const file of files) {
    if (fs.existsSync(file)) {
      let content = fs.readFileSync(file, 'utf8');
      
      // Ensure EmployeeStatus is imported from @prisma/client
      if (content.includes("'ACTIVE'") || content.includes('status: status ||') || content.includes('status: status as string') || content.match(/status:\s*(['"`]ACTIVE['"`])/)) {
        if (!content.includes('EmployeeStatus')) {
          if (content.includes('@prisma/client')) {
            content = content.replace(/import\s+{([^}]+)}\s+from\s+['"]@prisma\/client['"];/, (match, p1) => {
              if (!p1.includes('EmployeeStatus')) {
                return `import { ${p1.trim()}, EmployeeStatus } from '@prisma/client';`;
              }
              return match;
            });
          } else {
            content = `import { EmployeeStatus } from '@prisma/client';\n` + content;
          }
        }
      }

      content = content.replace(/status:\s*['"`]ACTIVE['"`]/g, 'status: EmployeeStatus.ACTIVE');
      content = content.replace(/status:\s*status\s*\|\|\s*['"`]ACTIVE['"`]/g, 'status: status || EmployeeStatus.ACTIVE');
      content = content.replace(/status\s*===\s*['"`]ACTIVE['"`]/g, 'status === EmployeeStatus.ACTIVE');
      content = content.replace(/status:\s*'ACTIVE'/g, 'status: EmployeeStatus.ACTIVE');

      fs.writeFileSync(file, content);
      console.log('Fixed', file);
    }
  }
}

function updatePackageJson() {
  const pkgPath = 'package.json';
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.type = 'module';
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2));
  console.log('Updated package.json');
}

function updateIndexTs() {
  const indexPath = 'src/index.ts';
  let content = fs.readFileSync(indexPath, 'utf8');
  if (!content.includes('PLATFORM_ADMIN_EMAILS')) {
    const handleCode = `
if (!process.env.PLATFORM_ADMIN_EMAILS) {
  console.warn("⚠️ Warning: PLATFORM_ADMIN_EMAILS is not set in environment.");
}
`;
    content = content.replace(/const PORT/, `${handleCode}\nconst PORT`);
    fs.writeFileSync(indexPath, content);
    console.log('Updated src/index.ts');
  }
}

function fixCrashingLogic() {
  const seedPath = 'src/seed.ts';
  let content = fs.readFileSync(seedPath, 'utf8');
  // Wrapping inside seed
  // Wait, the prompt says "ensure that the db (Prisma client) operations are properly wrapped in error handling so that if a single record fails to seed or update, the entire server process doesn't exit."
  // If the seed file has many `await db.model.create(...)`
  // I will check seed.ts to see what they look like.
}

replaceStatus();
updatePackageJson();
updateIndexTs();
fixCrashingLogic();
