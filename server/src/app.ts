import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import 'dotenv/config';
import path from 'path';

import { requireAuth } from './middleware/auth.js';
import { enforceDriverIsolation } from './middleware/rbac.js';
import { csrfProtection, issueCsrfToken } from './middleware/csrf.js';
import { apiLimiter, loginLimiter, sensitiveAuthLimiter, recoveryLimiter } from './middleware/rateLimit.js';

import departmentRoutes from './routes/departments.js';
import employeeRoutes from './routes/employees.js';
import attendanceRoutes from './routes/attendance.js';
import payrollRoutes from './routes/payroll.js';
import leaveRoutes from './routes/leaves.js';
import payrollAdjustmentsRoutes from './routes/payrollAdjustments.js';
import authRoutes from './routes/auth.js';
import documentRoutes from './routes/documents.js';
import candidateRoutes from './routes/candidates.js';
import shiftsRoutes from './routes/shifts.js';
import performanceRoutes from './routes/performance.js';
import reportsRoutes from './routes/reports.js';
import announcementsRoutes from './routes/announcements.js';
import dashboardRoutes from './routes/dashboard.js';
import licensesRoutes from './routes/licenses.js';
import shiftTypesRoutes from './routes/shiftTypes.js';
import shiftSwapsRoutes from './routes/shiftSwaps.js';
import systemRoutes from './routes/system.js';
import { maintenanceGuard } from './middleware/maintenance.js';
import rolesRoutes from './routes/roles.js';
import backupRoutes from './routes/backup.js';
import auditLogsRoutes from './routes/audit-logs.js';
import projectSitesRoutes from './routes/projectSites.js';
import permissionGroupsRoutes from './routes/permissionGroups.js';
import settingsRoutes from './routes/settings.js';
import vehiclesRoutes from './routes/vehicles.js';
import inventoryRoutes from './routes/inventory.js';
import iclockRoutes from './routes/iclock.js';
import biometricRoutes from './routes/biometric.js';
import schoolTransportRoutes from './routes/schoolTransport.js';
import studentAttendanceRoutes from './routes/studentAttendance.js';
import studentsRoutes from './routes/students.js';
import parentPortalRoutes from './routes/parentPortal.js';
import overtimeRoutes from './routes/overtime.js';
import { requireFeature } from './middleware/requireFeature.js';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);


const app = express();
// Trust the platform proxy so rate-limit sees the real client IP (must be before any middleware)
app.set('trust proxy', 1);

// ── Security headers (helmet) ────────────────────────────────────────────────
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false, // SPA + uploads — we set CSP at the proxy/CDN
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: { maxAge: 15552000, includeSubDomains: true, preload: false } }));


const allowedOrigins = [
  'https://gmc-kalar.com',
  'https://www.gmc-kalar.com',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'capacitor://localhost',
  'http://localhost',
  'https://localhost', // Capacitor Android with androidScheme: 'https'
];

// Production domains and subdomains (e.g. gmc-kalar.com, www.gmc-kalar.com)
const DOMAIN_RE = /^https?:\/\/([a-z0-9-]+\.)*gmc-kalar\.com(:[0-9]+)?$/i;

// Localhost and loopback on any port
const LOCALHOST_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

// Match private LAN IP ranges (10.x, 192.168.x, 172.16-31.x) on any port
// so Android/iOS devices on the same Wi-Fi network are never CORS-blocked.
const LAN_IP_RE = /^https?:\/\/(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)\d+\.\d+(:\d+)?$/;

app.use(cors({ 
  origin: (origin, callback) => {
    // 1. Allow requests with no origin (e.g., mobile apps, Postman, curl)
    if (!origin) {
      return callback(null, true);
    }
    // 2. In development mode, allow all origins to streamline local development & testing
    if (process.env.NODE_ENV !== 'production') {
      return callback(null, true);
    }
    // 3. In production, allow explicit origins, production domain/subdomains, localhost/loopback, or LAN IPs
    if (
      allowedOrigins.includes(origin) ||
      DOMAIN_RE.test(origin) ||
      LOCALHOST_RE.test(origin) ||
      LAN_IP_RE.test(origin)
    ) {
      return callback(null, true);
    }
    callback(new Error('Not allowed by CORS'));
  }, 
  credentials: true 
}));
app.use(compression());
app.use(cookieParser()); // populates req.cookies — required by auth + CSRF
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// ── ZKTeco ADMS Push Endpoints (unauthenticated, no CSRF) ────────────────────
app.use('/iclock', iclockRoutes);

app.use('/api/uploads', express.static(path.join(__dirname, '../uploads')));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── CSRF token issuance ──────────────────────────────────────────────────────
// Public so the SPA can prime the cookie before login. Sets/refreshes the
// non-httpOnly csrf_token cookie that the client must echo via X-CSRF-Token.
// The token is ALSO returned in the JSON body so Capacitor native WebViews
// (where document.cookie may not reflect Set-Cookie headers due to the
// capacitor:// origin) can store it in localStorage as a fallback.
app.get('/api/csrf-token', (_req, res) => {
  const csrfToken = issueCsrfToken(res);
  res.json({ ok: true, csrfToken });
});

// ── CSRF protection — enforces double-submit on POST/PUT/PATCH/DELETE ────────
// Mounted globally (after cookie-parser) so EVERY mutating /api endpoint is
// covered. Login/refresh/csrf-token are exempt internally (see csrf.ts).
app.use('/api', csrfProtection);

// ── Public routes (no JWT required) ──────────────────────────────────────────
// Login + sensitive auth flows get strict rate limits up-front.
app.use('/api/auth/login', loginLimiter);
app.use('/api/auth/refresh', sensitiveAuthLimiter);
app.use('/api/auth/change-password', sensitiveAuthLimiter);
// 2FA verify is the second step of login. Without throttling, an attacker
// who has stolen credentials (or holds a leaked tempToken) could brute-force
// the 6-digit TOTP within the ~90s acceptance window. Treat it like /login.
app.use('/api/auth/2fa/verify', loginLimiter);
// /2fa/enable runs against the user's own freshly-generated secret while
// authenticated, but still benefits from the sensitive-auth limiter to
// stop pathological retry loops or scripted abuse.
app.use('/api/auth/2fa/enable', sensitiveAuthLimiter);
// Break-glass Super Admin recovery — VERY tight rate limit. Header-auth'd
// by RECOVERY_KEY but rate-limit by IP regardless to defeat brute force.
app.use('/api/auth/super-admin-recovery', recoveryLimiter);
// Global kill-switch — runs BEFORE auth so logged-out users hit 503 too.
// Itself short-circuits early on its exempt list (login, recovery, /system/maintenance, …).
app.use('/api', maintenanceGuard);
// /api/system/maintenance — read is public, POST is super-admin gated.
app.use('/api/system', systemRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/parent', parentPortalRoutes);

// ── All routes below require a valid JWT with tenantId ────────────────────────
app.use('/api', apiLimiter);
app.use('/api', requireAuth);
app.use('/api', enforceDriverIsolation);

app.use('/api/settings', settingsRoutes);

// ── Tenant-scoped routes ─────────────────────────────────────────────────────
app.use('/api/roles', rolesRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/payroll', payrollRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/adjustments', payrollAdjustmentsRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/candidates', candidateRoutes);
app.use('/api/shifts', shiftsRoutes);
app.use('/api/performance', performanceRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/announcements', announcementsRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/licenses', licensesRoutes);
app.use('/api/shift-types', shiftTypesRoutes);
app.use('/api/shift-swaps', shiftSwapsRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/audit-logs', auditLogsRoutes);
app.use('/api/project-sites', projectSitesRoutes);
app.use('/api/permission-groups', permissionGroupsRoutes);
app.use('/api/vehicles', vehiclesRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/biometric', biometricRoutes);
app.use('/api/school-transport', requireFeature('school-transport'), schoolTransportRoutes);
app.use('/api/students/attendance', studentAttendanceRoutes);
app.use('/api/students', studentsRoutes);
app.use('/api/overtime', overtimeRoutes);

app.use('/api', (req, res) => {
  res.status(404).json({ error: `API Route ${req.method} ${req.path} not found` });
});

// ── SPA Serving & Routing Fallback ─────────────────────────────────────────────
const distPath = path.join(__dirname, '../../dist');

app.use(express.static(distPath, {
  setHeaders: (res, filePath) => {
    if (filePath.match(/\.(js|css|woff|woff2|ttf|eot|png|jpg|jpeg|gif|ico|svg)$/)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (filePath.match(/(index\.html|sw\.js|version\.json|workbox-.*\.js)$/)) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      res.setHeader('Expires', '0');
    }
  }
}));

app.get(/.*/, (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(distPath, 'index.html'));
});

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

export default app;
