import 'dotenv/config';
import http from 'http';
import app from './app.js';
import { startBackupScheduler } from './services/backupScheduler.js';
import { startAttendanceAutomation } from './services/attendanceAutomation.js';
import { ensureAttendanceSettingColumns } from './lib/ensureAttendanceSettings.js';
import { ensureSchoolTransportSchema } from './lib/ensureSchoolTransport.js';
import { ensureStudentsSchema } from './lib/ensureStudents.js';
import { startSchoolTransportAlertsMonitor } from './routes/schoolTransport.js';
import prisma from './prisma.js';

if (!process.env.PLATFORM_ADMIN_EMAILS) {
  console.warn("⚠️ Warning: PLATFORM_ADMIN_EMAILS is not set in environment.");
}

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 5000;

const server = http.createServer({ maxHeaderSize: 65536 }, app);

server.listen(PORT, '0.0.0.0', async () => {
  console.log(`✅ HRIS API server running on http://0.0.0.0:${PORT}`);
  await ensureAttendanceSettingColumns();
  await ensureSchoolTransportSchema();
  await ensureStudentsSchema();
  startBackupScheduler();
  startAttendanceAutomation();
  startSchoolTransportAlertsMonitor();
  try {
    const res = await prisma.role.updateMany({
      where: {
        name: { in: ['HR_MANAGER', 'HR MANAGER', 'HR', 'سەرچاوە مرۆییەکان', 'بەڕێوەبەری سەرچاوە مرۆییەکان'] },
        isTenantAdmin: true,
      },
      data: { isTenantAdmin: false },
    });
    if (res.count > 0) {
      console.log(`🔒 Revoked isTenantAdmin from ${res.count} HR role(s) in database.`);
    }
  } catch (err) {
    console.error('Failed to sanitize HR role flags:', err);
  }
});
