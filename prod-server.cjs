'use strict';

/**
 * prod-server.cjs — Production Proxy + Static File Server
 *
 * REQUEST ROUTING (in order):
 *   1. /api/*      → proxy  → http://127.0.0.1:3001  (Node backend)
 *   2. /uploads/*  → proxy  → http://127.0.0.1:3001  (Node backend)
 *   3. /static/*   → serve  → ./dist/                (Vite build assets, hashed filenames)
 *   4. <file.ext>  → serve  → ./dist/                (any file that exists in dist/)
 *   5. *           → serve  → ./dist/index.html       (React Router SPA fallback)
 *
 * npm install express http-proxy-middleware
 */

const express                   = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const path                      = require('path');
const http                      = require('http');
const fs                        = require('fs');

// ─── Configuration ─────────────────────────────────────────────────────────────
const BACKEND_HOST = process.env.BACKEND_HOST || '127.0.0.1'; // IPv4 explicit — avoids ::1 mismatch on Windows
const BACKEND_PORT = parseInt(process.env.BACKEND_PORT || '3001', 10);
const LISTEN_PORT  = parseInt(process.env.PORT         || '5000', 10);
const DIST_DIR     = path.join(__dirname, 'dist');
const INDEX_HTML   = path.join(DIST_DIR, 'index.html');
const BACKEND_URL  = `http://${BACKEND_HOST}:${BACKEND_PORT}`;

const RETRY_DELAY_MS = 2000;  // wait 2 s between backend probes
const MAX_RETRIES    = 15;    // probe up to 15 × 2 s = 30 s before giving up

// ─── Boot checks ───────────────────────────────────────────────────────────────
console.log('');
console.log('╔══════════════════════════════════════════════════════════╗');
console.log('║              prod-server.cjs — startup                  ║');
console.log('╚══════════════════════════════════════════════════════════╝');
console.log(`[config] Listening port  : ${LISTEN_PORT}`);
console.log(`[config] Backend target  : ${BACKEND_URL}`);
console.log(`[config] Static dist dir : ${DIST_DIR}`);

// Warn loudly if dist/ or index.html is missing — this is the #1 cause of 502s
// when the error actually comes from "file not found" rather than the proxy.
if (!fs.existsSync(DIST_DIR)) {
  console.error('');
  console.error('╔══════════════════════════════════════════════════════════╗');
  console.error('║  ❌  FATAL: ./dist directory does not exist!             ║');
  console.error('║      Run "npm run build" before starting this server.    ║');
  console.error('╚══════════════════════════════════════════════════════════╝');
  console.error('');
  process.exit(1);
}

if (!fs.existsSync(INDEX_HTML)) {
  console.error('');
  console.error('╔══════════════════════════════════════════════════════════╗');
  console.error('║  ❌  FATAL: dist/index.html not found!                   ║');
  console.error('║      The Vite build may have failed. Re-run npm build.   ║');
  console.error('╚══════════════════════════════════════════════════════════╝');
  console.error('');
  process.exit(1);
}

console.log('[config] ✅ dist/ directory found');
console.log('[config] ✅ dist/index.html found');

// ─── Backend readiness probe ───────────────────────────────────────────────────
/**
 * Returns true if the backend responds to a HEAD /, false otherwise.
 * Never throws.
 */
function probeBackend() {
  return new Promise((resolve) => {
    const req = http.request(
      { host: BACKEND_HOST, port: BACKEND_PORT, path: '/', method: 'HEAD', timeout: 1500 },
      () => resolve(true)
    );
    req.on('error',   () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.end();
  });
}

/**
 * Poll the backend until it is reachable or MAX_RETRIES is exhausted.
 * The server does NOT start listening until this resolves.
 */
async function waitForBackend() {
  console.log('');
  console.log(`[backend] Waiting for ${BACKEND_URL} to become ready…`);

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const ok = await probeBackend();
    if (ok) {
      console.log(`[backend] ✅ Reachable on attempt ${attempt}/${MAX_RETRIES}`);
      return true;
    }
    console.log(`[backend] ⏳ Not ready yet — attempt ${attempt}/${MAX_RETRIES} (retrying in ${RETRY_DELAY_MS}ms)`);
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
  }

  console.warn(`[backend] ⚠️  Backend still unreachable after ${MAX_RETRIES} attempts.`);
  console.warn(`[backend]     Server will start anyway — API requests will return 503 until backend is up.`);
  return false;
}

// ─── Express app ───────────────────────────────────────────────────────────────
const app = express();

// ── LAYER 1: Request router logger ─────────────────────────────────────────────
// Runs before every middleware. Prints the routing DECISION for every request.
app.use((req, _res, next) => {
  const isApi     = req.url.startsWith('/api');
  const isUpload  = req.url.startsWith('/uploads');
  const isProxy   = isApi || isUpload;

  if (isProxy) {
    console.log(`[router] PROXY  ${req.method} ${req.url}  →  ${BACKEND_URL}${req.url}`);
  } else {
    console.log(`[router] STATIC ${req.method} ${req.url}  →  ${DIST_DIR}`);
  }
  next();
});

// ── LAYER 2: API proxy — /api/* and /uploads/* → backend :3001 ─────────────────
//
// CRITICAL: mount with pathFilter on '/' — do NOT use app.use('/api', proxy).
// http-proxy-middleware strips the Express mount path before forwarding,
// which would send /auth/login instead of /api/auth/login to the backend.
//
const apiProxy = createProxyMiddleware({
  target:       BACKEND_URL,
  changeOrigin: true,
  pathFilter:   (reqPath) =>
    reqPath.startsWith('/api') || reqPath.startsWith('/uploads'),

  // No pathRewrite — full path forwarded intact (e.g. /api/auth/login → /api/auth/login)
  cookieDomainRewrite: { '*': '' }, // strip Domain from Set-Cookie so browser accepts it
  autoRewrite:  true,               // rewrite Location headers in 3xx redirects
  proxyTimeout: 30_000,
  timeout:      30_000,

  on: {
    // Confirm exact upstream path after proxy rewrites
    proxyReq: (proxyReq, req) => {
      console.log(
        `[proxy ↑] ${req.method} ${req.url}  →  ${BACKEND_URL}${proxyReq.path}`
      );
    },

    // Log response status from backend
    proxyRes: (proxyRes, req) => {
      const status = proxyRes.statusCode;
      const flag   = status >= 400 ? '⚠️ ' : '✅';
      console.log(
        `[proxy ↓] ${flag} ${status}  ${req.method} ${req.url}`
      );
    },

    // Graceful error — return JSON instead of a blank 502 white-screen
    error: (err, req, res) => {
      const isConnRefused =
        err.code === 'ECONNREFUSED' ||
        err.code === 'ECONNRESET'   ||
        err.code === 'ETIMEDOUT';

      console.error(
        `[proxy ✗] ${err.code || 'ERR'}  |  ${req.method} ${req.url}` +
        `  |  target: ${BACKEND_URL}`
      );

      if (res.headersSent) return;

      res.status(isConnRefused ? 503 : 502).json({
        error: isConnRefused
          ? `Backend service (${BACKEND_URL}) is unavailable. Is the backend running?`
          : `Proxy error: ${err.message}`,
        code:   err.code   || 'UNKNOWN',
        target: BACKEND_URL,
        url:    req.url,
      });
    },
  },
});

app.use(apiProxy);

// ── LAYER 3: Static files — serve hashed assets (JS, CSS, images) from dist/ ──
// express.static returns 404 (not found) rather than calling next() when a
// file doesn't exist, ONLY if fallthrough is true (the default). We leave
// it as default so unmatched paths fall through to the SPA handler below.
app.use(
  express.static(DIST_DIR, {
    // Cache immutable hashed assets for 1 year; HTML never cached (React Router)
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else if (/\.(js|css|woff2?|ttf|eot|png|jpg|svg|ico)$/.test(filePath)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  })
);

// ── LAYER 4: SPA fallback — serve index.html for all non-file routes ───────────
// Reached only when:
//   - the request is not /api/* or /uploads/*  (handled by proxy above)
//   - the file does not exist in dist/         (handled by static above)
// This is what makes React Router client-side navigation work on hard refresh.
app.use((_req, res) => {
  console.log(`[static] SPA fallback → dist/index.html`);
  res.sendFile(INDEX_HTML);
});

// ─── Start ─────────────────────────────────────────────────────────────────────
(async () => {
  await waitForBackend();

  app.listen(LISTEN_PORT, '0.0.0.0', () => {
    console.log('');
    console.log('╔══════════════════════════════════════════════════════════╗');
    console.log('║              prod-server.cjs — ready                    ║');
    console.log('╚══════════════════════════════════════════════════════════╝');
    console.log(`[server] ✅ Listening on  http://0.0.0.0:${LISTEN_PORT}`);
    console.log(`[server]    /api/*      →  PROXY  →  ${BACKEND_URL}`);
    console.log(`[server]    /uploads/*  →  PROXY  →  ${BACKEND_URL}`);
    console.log(`[server]    *           →  STATIC →  ${DIST_DIR}`);
    console.log(`[server]    * (no file) →  SPA    →  ${INDEX_HTML}`);
    console.log('');
  });
})();
