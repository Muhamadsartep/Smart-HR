import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import 'dotenv/config';
import path from 'path';

import { requireAuth } from './middleware/auth';
import { csrfProtection, issueCsrfToken } from './middleware/csrf';
import { apiLimiter, loginLimiter, sensitiveAuthLimiter, recoveryLimiter } from './middleware/rateLimit';

import departmentRoutes from './routes/departments';
import employeeRoutes from './routes/employees';
import attendanceRoutes from './routes/attendance';
import payrollRoutes from './routes/payroll';
import leaveRoutes from './routes/leaves';
import payrollAdjustmentsRoutes from './routes/payrollAdjustments';
import authRoutes from './routes/auth';
import documentRoutes from './routes/documents';
import candidateRoutes from './routes/candidates';
import shiftsRoutes from './routes/shifts';
import performanceRoutes from './routes/performance';
import reportsRoutes from './routes/reports';
import announcementsRoutes from './routes/announcements';
import dashboardRoutes from './routes/dashboard';
import licensesRoutes from './routes/licenses';
import shiftTypesRoutes from './routes/shiftTypes';
import shiftSwapsRoutes from './routes/shiftSwaps';
import superAdminRoutes from './routes/super-admin';
import systemRoutes from './routes/system';
import { maintenanceGuard } from './middleware/maintenance';
import tenantSettingsRoutes from './routes/tenant-settings';
import rolesRoutes from './routes/roles';
import backupRoutes from './routes/backup';
import auditLogsRoutes from './routes/audit-logs';

const app = express();

// ── Security headers (helmet) ────────────────────────────────────────────────
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false, // SPA + uploads — we set CSP at the proxy/CDN
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  hsts: { maxAge: 15552000, includeSubDomains: true, preload: false },
}));

// Trust the platform proxy so rate-limit sees the real client IP
app.set('trust proxy', 1);

app.use(cors({ origin: ['http://localhost:5000', 'http://10.0.0.2:5000'], credentials: true }));
app.use(compression());
app.use(cookieParser()); // populates req.cookies — required by auth + CSRF
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

app.use('/uploads', express.static(path.join(__dirname, '../../uploads')));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── CSRF token issuance ──────────────────────────────────────────────────────
// Public so the SPA can prime the cookie before login. Sets/refreshes the
// non-httpOnly csrf_token cookie that the client must echo via X-CSRF-Token.
// We DO NOT return the token in the JSON body — it lives in the cookie only,
// so a cross-origin attacker (even with credentials) cannot read it from the
// response (Same-Origin Policy blocks reading cross-origin response bodies
// only when the response is opaque, but echoing the value is needless leakage).
app.get('/api/csrf-token', (_req, res) => {
  issueCsrfToken(res);
  res.json({ ok: true });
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
app.use('/api/tenant', tenantSettingsRoutes);

// ── All routes below require a valid JWT with tenantId ────────────────────────
app.use('/api', apiLimiter);
app.use('/api', requireAuth);

// ── Platform super-admin (requires JWT + PLATFORM_ADMIN_EMAILS match) ────────
app.use('/api/super-admin', superAdminRoutes);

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

app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} not found` });
});

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

export default app;
