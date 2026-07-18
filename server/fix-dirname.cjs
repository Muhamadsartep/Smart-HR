const fs = require('fs');

const dirnameCode = `import { fileURLToPath } from 'url';
import { dirname } from 'path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
`;

function addDirname(filepath) {
  let content = fs.readFileSync(filepath, 'utf8');
  if (!content.includes('fileURLToPath(import.meta.url)')) {
    // We need to inject the code right after the last import statement
    const lines = content.split('\n');
    let lastImportIndex = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startsWith('import ')) {
        lastImportIndex = i;
      }
    }
    lines.splice(lastImportIndex + 1, 0, dirnameCode);
    fs.writeFileSync(filepath, lines.join('\n'));
    console.log('Fixed __dirname in', filepath);
  }
}

addDirname('src/services/backupScheduler.ts');
addDirname('src/routes/employees.ts');
addDirname('src/routes/announcements.ts');
addDirname('src/app.ts');
