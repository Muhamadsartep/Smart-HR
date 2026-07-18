const fs = require('fs');
const path = 'server/src/app.ts';
let content = fs.readFileSync(path, 'utf8');

const target = `app.use((req, res) => {
  res.status(404).json({ error: \`Route \${req.method} \${req.path} not found\` });
});`;

const replacement = `app.use('/api', (req, res) => {
  res.status(404).json({ error: \`API Route \${req.method} \${req.path} not found\` });
});

// \u2500\u2500 SPA Serving & Routing Fallback \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
const distPath = path.join(__dirname, '../../../dist');

app.use(express.static(distPath, {
  setHeaders: (res, filePath) => {
    if (filePath.match(/\\.(js|css|woff|woff2|ttf|eot|png|jpg|jpeg|gif|ico|svg)$/)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (filePath.match(/(index\\.html|sw\\.js|version\\.json|workbox-.*\\.js)$/)) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      res.setHeader('Expires', '0');
    }
  }
}));

app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(distPath, 'index.html'));
});`;

// Try both CRLF and LF just in case
let replaced = content.replace(target, replacement);
if (replaced === content) {
    replaced = content.replace(target.replace(/\n/g, '\r\n'), replacement);
}

fs.writeFileSync(path, replaced);
console.log(replaced !== content ? 'Success' : 'Failed');
