import 'dotenv/config';
import app from './app';
import { startBackupScheduler } from './services/backupScheduler';

const PORT = process.env.PORT || 3001;

app.listen(PORT, () => {
  console.log(`✅ HRIS API server running on http://localhost:${PORT}`);
  startBackupScheduler();
});
