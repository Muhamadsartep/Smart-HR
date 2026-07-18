import fs from 'fs';
import path from 'path';

function walkDir(dir, callback) {
  fs.readdirSync(dir).forEach(f => {
    let dirPath = path.join(dir, f);
    let isDirectory = fs.statSync(dirPath).isDirectory();
    isDirectory ? walkDir(dirPath, callback) : callback(path.join(dir, f));
  });
}

function resolveImport(currentFilePath, importPath) {
  if (!importPath.startsWith('.')) return importPath; // Not relative
  if (importPath.endsWith('.js') || importPath.endsWith('.cjs') || importPath.endsWith('.mjs')) return importPath; // Already has extension

  const dir = path.dirname(currentFilePath);
  const targetAbsPath = path.resolve(dir, importPath);

  // Check if it's a directory
  if (fs.existsSync(targetAbsPath) && fs.statSync(targetAbsPath).isDirectory()) {
    // If there's an index.ts inside it
    if (fs.existsSync(path.join(targetAbsPath, 'index.ts'))) {
      if (importPath.endsWith('/')) return importPath + 'index.js';
      return importPath + '/index.js';
    }
  }

  // Check if it's a file with .ts extension
  if (fs.existsSync(targetAbsPath + '.ts')) {
    return importPath + '.js';
  }

  return importPath; // Return unchanged if we couldn't resolve it (could be missing or something)
}

function processFiles() {
  const rootDir = path.resolve('./server/src');
  let count = 0;

  walkDir(rootDir, (filePath) => {
    if (!filePath.endsWith('.ts')) return;

    let content = fs.readFileSync(filePath, 'utf8');
    let original = content;

    // Regex to match import/export statements
    // Matches: import { X } from './Y';
    // Matches: export * from './Y';
    // Matches: import X from './Y';
    const importRegex = /(import|export)\s+(?:[^'"]+\s+from\s+)?['"]([^'"]+)['"]/g;

    content = content.replace(importRegex, (match, type, importPath) => {
      // We only care about relative imports
      if (!importPath.startsWith('.')) return match;
      
      const newImportPath = resolveImport(filePath, importPath);
      if (newImportPath !== importPath) {
        return match.replace(/['"]([^'"]+)['"]/, `'${newImportPath}'`);
      }
      return match;
    });

    if (content !== original) {
      fs.writeFileSync(filePath, content, 'utf8');
      console.log(`Updated ${filePath.replace(rootDir, '')}`);
      count++;
    }
  });
  
  console.log(`Successfully updated imports in ${count} files.`);
}

processFiles();
