/**
 * Transparent proxy: listens on port 24678 (mapped to external port 80 by Replit)
 * and forwards all HTTP + WebSocket traffic to Vite on port 5000.
 * This makes https://domain.replit.dev/ (no port) work as the standard webview URL.
 */
import http from 'http';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

const TARGET_PORT = 5000;
const PROXY_PORT = 24678;

function forwardRequest(req, res) {
  const options = {
    hostname: '127.0.0.1',
    port: TARGET_PORT,
    path: req.url,
    method: req.method,
    headers: { ...req.headers, host: `localhost:${TARGET_PORT}` },
  };

  const proxy = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res, { end: true });
  });

  proxy.on('error', (err) => {
    console.error('[proxy] upstream error:', err.message);
    if (!res.headersSent) res.writeHead(502).end('Bad Gateway');
  });

  req.pipe(proxy, { end: true });
}

const server = http.createServer(forwardRequest);

// WebSocket (HMR) proxy
server.on('upgrade', (req, socket, head) => {
  const options = {
    hostname: '127.0.0.1',
    port: TARGET_PORT,
    path: req.url,
    method: req.method,
    headers: req.headers,
  };

  const proxyReq = http.request(options);
  proxyReq.on('upgrade', (proxyRes, proxySocket, proxyHead) => {
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\n` +
      Object.entries(proxyRes.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') +
      '\r\n\r\n'
    );
    proxySocket.pipe(socket);
    socket.pipe(proxySocket);
  });
  proxyReq.on('error', () => socket.destroy());
  proxyReq.end();
});

server.listen(PROXY_PORT, '0.0.0.0', () => {
  console.log(`[proxy] port ${PROXY_PORT} → localhost:${TARGET_PORT} (external port 80)`);
});
