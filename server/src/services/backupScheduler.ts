import cron from 'node-cron';
import fs from 'fs';
import path from 'path';
import prisma from '../prisma.js';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const archiver = require('archiver');
import { generateBackupPayload, TABLES } from '../lib/backupCore.js';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);


export async function getBackupsDir(): Promise<string> {
  const row = await prisma.systemSettings.findUnique({ where: { id: 'global' } });
  const dbPath = row?.backupDirectoryPath?.trim();
  if (dbPath) {
    return path.resolve(dbPath);
  }
  return path.resolve(__dirname, '../../backups');
}

async function ensureBackupsDirExists() {
  const dir = await getBackupsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

async function cleanupOldBackups() {
  const dir = await ensureBackupsDirExists();
  const row = await prisma.systemSettings.findUnique({ where: { id: 'global' } });
  const retentionDays = row?.retentionDays ?? 30;
  const RETENTION_MS = retentionDays * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const files = fs.readdirSync(dir);
  let deleted = 0;
  for (const file of files) {
    if (!file.endsWith('.zip')) continue;
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (now - stat.mtimeMs > RETENTION_MS) {
      fs.unlinkSync(filePath);
      deleted++;
      console.log(`[backup-scheduler] Deleted old backup: ${file}`);
    }
  }
  if (deleted > 0) {
    console.log(`[backup-scheduler] Cleanup complete — removed ${deleted} file(s) older than ${retentionDays} days.`);
  }
}

async function runScheduledBackup() {
  console.log('[backup-scheduler] Starting scheduled backup run…');
  const dir = await ensureBackupsDirExists();

  try {
    const tenants = await prisma.tenant.findMany({ where: { isActive: true } });

    const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

    for (const tenant of tenants) {
      try {
        const payload = await generateBackupPayload(tenant.id, 'scheduled');
        const date = new Date().toISOString().replace(/[:.]/g, '-');
        const slug = tenant.slug.replace(/[^a-zA-Z0-9-_]/g, '_');
        const filename = `auto_${slug}_${date}.zip`;
        const filePath = path.join(dir, filename);

        const output = fs.createWriteStream(filePath);
        const archive = archiver('zip', { zlib: { level: 9 } });
        
        archive.pipe(output);
        
        // Append JSON database dump
        archive.append(JSON.stringify(payload, null, 2), { name: 'database.json' });
        
        // Append uploads directory if it exists
        if (fs.existsSync(UPLOADS_DIR)) {
          archive.directory(UPLOADS_DIR, 'uploads');
        }

        await new Promise((resolve, reject) => {
          output.on('close', () => resolve(true));
          archive.on('error', reject);
          archive.finalize();
        });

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

let currentTask: cron.ScheduledTask | null = null;

export async function startBackupScheduler() {
  await ensureBackupsDirExists().catch(console.error);
  
  const row = await prisma.systemSettings.findUnique({ where: { id: 'global' } });
  const backupTime = row?.backupTime || '00:00';
  const [hour, minute] = backupTime.split(':');

  if (currentTask) {
    currentTask.stop();
  }

  currentTask = cron.schedule(`${minute} ${hour} * * *`, runScheduledBackup, {
    timezone: 'Asia/Baghdad',
  });

  let utcHour = parseInt(hour, 10) - 3;
  if (utcHour < 0) utcHour += 24;
  const utcTimeStr = `${utcHour.toString().padStart(2, '0')}:${minute}`;

  console.log(`[backup-scheduler] Automated Backup Scheduled!`);
  console.log(`  -> Execution Time (Baghdad): ${backupTime} (UTC+3)`);
  console.log(`  -> Execution Time (UTC):     ${utcTimeStr} (UTC)`);
}

export function reloadBackupScheduler() {
  startBackupScheduler().catch(console.error);
}
