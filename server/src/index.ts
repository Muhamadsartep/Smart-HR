import 'dotenv/config';
import http from 'http';
import app from './app.js';
import { startBackupScheduler } from './services/backupScheduler.js';

if (!process.env.PLATFORM_ADMIN_EMAILS) {
  console.warn("⚠️ Warning: PLATFORM_ADMIN_EMAILS is not set in environment.");
}

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 5000;

const server = http.createServer({ maxHeaderSize: 65536 }, app);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ HRIS API server running on http://0.0.0.0:${PORT}`);
  startBackupScheduler();
});
