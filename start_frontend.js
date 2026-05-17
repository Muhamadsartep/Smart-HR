import { execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

try {
  execSync('npm run dev -- --host', { 
    cwd: __dirname,
    stdio: 'inherit',
    shell: true
  });
} catch (e) {
  console.error(e);
  process.exit(1);
}
