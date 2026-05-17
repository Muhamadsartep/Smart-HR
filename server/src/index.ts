import 'dotenv/config';
import app from './app';
import { startBackupScheduler } from './services/backupScheduler';

const PORT = process.env.PORT || 3001;

app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`✅ HRIS API server running on http://0.0.0.0:${PORT}`);
  startBackupScheduler();
});
