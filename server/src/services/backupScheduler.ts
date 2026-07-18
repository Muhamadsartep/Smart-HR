import cron from 'node-cron';
import fs from 'fs';
import path from 'path';
import prisma from '../prisma.js';
import { generateBackupPayload, TABLES } from '../lib/backupCore.js';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);


export const BACKUPS_DIR = path.resolve(__dirname, '../../backups');

function ensureBackupsDirExists() {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

async function cleanupOldBackups() {
  ensureBackupsDirExists();
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const files = fs.readdirSync(BACKUPS_DIR);
  let deleted = 0;
  for (const file of files) {
    if (!file.endsWith('.json')) continue;
    const filePath = path.join(BACKUPS_DIR, file);
    const stat = fs.statSync(filePath);
    if (now - stat.mtimeMs > THIRTY_DAYS_MS) {
      fs.unlinkSync(filePath);
      deleted++;
      console.log(`[backup-scheduler] Deleted old backup: ${file}`);
    }
  }
  if (deleted > 0) {
    console.log(`[backup-scheduler] Cleanup complete — removed ${deleted} file(s) older than 30 days.`);
  }
}

async function runScheduledBackup() {
  console.log('[backup-scheduler] Starting scheduled backup run…');
  ensureBackupsDirExists();

  try {
    const tenants = await prisma.tenant.findMany({ where: { isActive: true } });

    for (const tenant of tenants) {
      try {
        const payload = await generateBackupPayload(tenant.id, 'scheduled');
        const date = new Date().toISOString().replace(/[:.]/g, '-');
        const slug = tenant.slug.replace(/[^a-zA-Z0-9-_]/g, '_');
        const filename = `auto_${slug}_${date}.json`;
        const filePath = path.join(BACKUPS_DIR, filename);
        fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8');
        console.log(`[backup-scheduler] Saved backup for tenant "${tenant.slug}": ${filename}`);
      } catch (err) {
        console.error(`[backup-scheduler] Failed to back up tenant "${tenant.slug}":`, err);
      }
    }

    await cleanupOldBackups();
    console.log('[backup-scheduler] Scheduled backup run complete.');
  } catch (err) {
    console.error('[backup-scheduler] Fatal error during scheduled backup:', err);
  }
}

export function startBackupScheduler() {
  ensureBackupsDirExists();
  cron.schedule('0 2 * * *', runScheduledBackup, {
    timezone: 'UTC',
  });
  console.log('[backup-scheduler] Automatic daily backup scheduled at 02:00 UTC.');
}
