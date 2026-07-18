const fs = require('fs');

function fixAuth() {
  let content = fs.readFileSync('src/routes/auth.ts', 'utf8');
  // Remove isTenantAdmin: true, from employee.create
  content = content.replace(/roleId:\s*role\.id,\s*isTenantAdmin:\s*true,/, 'roleId:        role.id,');
  fs.writeFileSync('src/routes/auth.ts', content);
}

function fixBackup() {
  let content = fs.readFileSync('src/routes/backup.ts', 'utf8');
  content = content.replace(/const safeFilename = path\.basename\(filename\);/, 'const safeFilename = path.basename(String(filename));');
  fs.writeFileSync('src/routes/backup.ts', content);
}

function fixAnnouncements() {
  let content = fs.readFileSync('src/routes/announcements.ts', 'utf8');
  content = content.replace(/targetDepartmentId: targetDepartmentId \|\| null,\n\s*\},/g, 'targetDepartmentId: targetDepartmentId || null,\n      } as any,');
  fs.writeFileSync('src/routes/announcements.ts', content);
}

fixAuth();
fixBackup();
fixAnnouncements();
console.log('Fixed auth, backup, announcements');
