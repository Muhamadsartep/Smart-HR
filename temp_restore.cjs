const fs = require('fs');
const file = 'c:/Users/Administrator/.gemini/antigravity/scratch/GMC-HR/src/pages/AddEmployee.tsx';
let content = fs.readFileSync(file, 'utf8');
const startMarker = 'return <div className="p-10 text-2xl text-red-600">TESTING RENDER</div>;\n}\n/*\n';
const startIdx = content.indexOf(startMarker);
if (startIdx > -1) {
  let newContent = content.substring(0, startIdx) + content.substring(startIdx + startMarker.length);
  const endMarker = '\n*/\n';
  const endIdx = newContent.lastIndexOf(endMarker);
  if (endIdx > -1) {
    newContent = newContent.substring(0, endIdx) + newContent.substring(endIdx + endMarker.length);
    newContent = newContent.replace(/\*\\\//g, '*/');
    fs.writeFileSync(file, newContent);
    console.log('Restored');
  } else {
    console.log('End marker not found');
  }
} else {
  console.log('Start marker not found');
}
