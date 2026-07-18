/**
 * ecosystem.config.cjs  —  PM2 process definitions
 *
 * ARCHITECTURE
 * ─────────────────────────────────────────────────────
 *  PM2 manages two processes:
 *
 *  1. gmc-backend   — Node/Express API server  → :3001
 *  2. gmc-proxy     — prod-server.cjs          → :5000
 *                     (serves dist/ statically + proxies /api → :3001)
 *
 *  There is NO separate Vite preview process.
 *  The frontend is served as pre-built static files from dist/ by gmc-proxy.
 *  Run `npm run build` once before starting PM2 to populate dist/.
 * ─────────────────────────────────────────────────────
 */

module.exports = {
  apps: [
    {
      name:    'gmc-backend',
      cwd:     './server',
      script:  'start_backend.js',
      watch:   false,
      // Ensure the backend binds to IPv4 explicitly (avoids ::1 vs 127.0.0.1 mismatch)
      env: {
        HOST: '127.0.0.1',
        PORT: '3001',
        NODE_ENV: 'production',
      },
    },
    {
      name:    'gmc-proxy',
      cwd:     './',
      script:  'prod-server.cjs',
      watch:   false,
      env: {
        NODE_ENV:     'production',
        PORT:         '5000',
        BACKEND_HOST: '127.0.0.1',
        BACKEND_PORT: '3001',
      },
    },
  ],
};