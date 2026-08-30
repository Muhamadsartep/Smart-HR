import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const routesDir = path.join(__dirname, 'server', 'src', 'routes');

const replacements = [
  { file: 'shiftTypes.ts', from: /requireAdmin/g, to: "requirePermissionOrAdmin('page:shifts')" },
  { file: 'shiftSwaps.ts', from: /requireAdmin/g, to: "requirePermissionOrAdmin('page:shift-swaps')" },
  { file: 'shifts.ts', from: /requireAdminOrDeptHead/g, to: "requirePermissionOrAdmin('page:shifts')" },
  { file: 'projectSites.ts', from: /requireAdmin/g, to: "requirePermissionOrAdmin('page:attendance')" },
  { file: 'performance.ts', from: /requireAdminOrDeptHead/g, to: "requirePermissionOrAdmin('page:performance')" },
  { file: 'licenses.ts', from: /requireAdmin/g, to: "requirePermissionOrAdmin('page:compliance')" },
  { file: 'documents.ts', from: /requireAdmin/g, to: "requirePermissionOrAdmin('page:compliance')" },
  { file: 'backup.ts', from: /requireAdmin/g, to: "requirePermissionOrAdmin('page:system-backup')" },
  { file: 'audit-logs.ts', from: /requireAdmin/g, to: "requirePermissionOrAdmin('page:reports')" },
];

for (const { file, from, to } of replacements) {
  const filePath = path.join(routesDir, file);
  if (!fs.existsSync(filePath)) continue;
  let content = fs.readFileSync(filePath, 'utf-8');
  content = content.replace(from, to);
  // Also need to make sure requirePermissionOrAdmin is imported if it replaced requireAdmin completely
  if (to.includes('requirePermissionOrAdmin') && !content.includes('requirePermissionOrAdmin')) {
     content = content.replace(/import \{.*\} from '\.\.\/middleware\/rbac\.js';/, (match) => {
       if (!match.includes('requirePermissionOrAdmin')) {
          return match.replace('{', '{ requirePermissionOrAdmin,');
       }
       return match;
     });
  }
  fs.writeFileSync(filePath, content, 'utf-8');
  console.log(`Updated ${file}`);
}
