import 'dotenv/config';
import http from 'http';
import app from './app.js';
import { startBackupScheduler } from './services/backupScheduler.js';

if (!process.env.PLATFORM_ADMIN_EMAILS) {
  console.warn("\u26A0\uFE0F Warning: PLATFORM_ADMIN_EMAILS is not set in environment.");
}

const PORT = process.env.PORT || 3001;

const server = http.createServer({ maxHeaderSize: 65536 }, app);

server.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`\u2705 HRIS API server running on http://0.0.0.0:${PORT}`);
  startBackupScheduler();
});
