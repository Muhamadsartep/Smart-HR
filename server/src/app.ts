import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import http from 'http';
import 'dotenv/config';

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

const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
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

// Proxy all non-API requests to the Vite frontend (port 5000).
// This is necessary because .replit maps externalPort=80 → localPort=3001 (this server),
// so the base domain URL hits Express. We forward non-API traffic to Vite transparently.
app.use((req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: `Route ${req.method} ${req.path} not found` });
  }
  const options: http.RequestOptions = {
    hostname: '127.0.0.1',
    port: 5000,
    path: req.url,
    method: req.method,
    headers: { ...req.headers, host: 'localhost:5000' },
  };
  const proxy = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode ?? 200, proxyRes.headers);
    proxyRes.pipe(res, { end: true });
  });
  proxy.on('error', () => {
    if (!res.headersSent) res.status(502).send('Frontend unavailable — start Vite on port 5000');
  });
  req.pipe(proxy, { end: true });
});

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

export default app;
