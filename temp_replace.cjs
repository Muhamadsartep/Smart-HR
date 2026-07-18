const fs = require('fs');
const file = 'c:/Users/Administrator/.gemini/antigravity/scratch/GMC-HR/src/pages/AddEmployee.tsx';
let content = fs.readFileSync(file, 'utf8');
const marker = 'if (isSubmitted) {';
const idx = content.indexOf(marker);
if (idx > -1) {
  const newContent = content.substring(0, idx) + '\n  return <div className="p-10 text-2xl text-red-600">TESTING RENDER</div>;\n}\n/*\n' + content.substring(idx).replace(/\*\//g, '*\\/') + '\n*/\n';
  fs.writeFileSync(file, newContent);
  console.log('Replaced');
} else {
  console.log('Marker not found');
}
