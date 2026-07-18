const fs = require('fs');

const seedPath = 'src/seed.ts';
let content = fs.readFileSync(seedPath, 'utf8');

// A very simple way to wrap `await prisma.*.create` or `update` or `delete` in try-catch without breaking AST
// It's safer to just wrap the body of the loops.
// Let's replace 'await prisma.' with 'try { await prisma.' and append '} catch (e) { console.warn("Failed operation", e.message); }'
// BUT prisma is used for findMany too, which shouldn't fail or if it does we want to know.
// The user says "if a single record fails to seed or update, the entire server process doesn't exit".

const parts = content.split('\n');
for (let i = 0; i < parts.length; i++) {
  const line = parts[i];
  if (line.match(/^\s*await prisma\.[a-zA-Z]+\.(create|update)Many\(/)) {
    parts[i] = line.replace(/(^\s*)(await prisma.*)/, '$1try { $2 } catch(e) { console.warn("Operation failed", e.message); }');
  } else if (line.match(/^\s*await prisma\.[a-zA-Z]+\.(create|update)\(\{/)) {
    // If it's a multiline create/update, we wrap it
    let j = i;
    let brackets = 0;
    let foundStart = false;
    while (j < parts.length) {
      if (parts[j].includes('{')) { brackets += (parts[j].match(/\{/g) || []).length; foundStart = true; }
      if (parts[j].includes('}')) { brackets -= (parts[j].match(/\}/g) || []).length; }
      if (foundStart && brackets === 0) {
        // We found the end of the object
        // Wait, it could be "});"
        if (parts[j].includes('});')) {
            const indent = line.match(/^\s*/)[0];
            parts[i] = indent + 'try {\n' + parts[i];
            parts[j] = parts[j].replace('});', '});\n' + indent + '} catch(e) { console.warn("Failed seed record", e.message || e); }');
        }
        break;
      }
      j++;
    }
  }
}

fs.writeFileSync(seedPath, parts.join('\n'));
console.log('Wrapped Prisma operations in seed.ts');
