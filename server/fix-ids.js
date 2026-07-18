const fs = require('fs');
const path = require('path');

function processDir(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      processDir(fullPath);
    } else if (fullPath.endsWith('.ts')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      
      // Replace id: req.params.id with id: String(req.params.id)
      content = content.replace(/id:\s*req\.params\.id/g, 'id: String(req.params.id)');
      // Replace tenantId: req.params.id
      content = content.replace(/tenantId:\s*req\.params\.id/g, 'tenantId: String(req.params.id)');
      // Replace id: id with id: String(id)
      // We look for where: { id } and replace with where: { id: String(id) }
      content = content.replace(/where:\s*{\s*id\s*}/g, 'where: { id: String(id) }');
      content = content.replace(/where:\s*{\s*id,\s*/g, 'where: { id: String(id), ');
      
      fs.writeFileSync(fullPath, content);
    }
  }
}

processDir(path.join(__dirname, 'src', 'routes'));
console.log('Done replacement.');
