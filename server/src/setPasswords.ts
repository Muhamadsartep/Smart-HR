/**
 * One-time script to set initial demo passwords for seeded employees.
 * Run: cd server && npx tsx src/setPasswords.ts
 */
import bcrypt from 'bcryptjs';
import prisma from './prisma.js';

const DEMO_PASSWORDS: Record<string, string> = {
  'admin@medicore.com':            'admin123',
  'sarah.jenkins@hospital.org':   'hr123',
  'james.lee@medicore.com':       'dept123',
  'mark.wilson@hospital.org':     'staff123',
};

async function setPasswords() {
  console.log('Setting demo passwords...');
  for (const [email, password] of Object.entries(DEMO_PASSWORDS)) {
    try {
      const hash = await bcrypt.hash(password, 12);
      const empRecord = await prisma.employee.findFirst({ where: { email } });
      if (!empRecord) throw new Error('P2025');
      const emp = await prisma.employee.update({
        where: { id: empRecord.id },
        data: { passwordHash: hash }
      });
      console.log(`  ✓ ${emp.firstName} ${emp.lastName} <${email}> → password: ${password}`);
    } catch (err: any) {
      if (err.message === 'P2025' || err.code === 'P2025') {
        console.log(`  ⚠ Not found: ${email} (skipped)`);
      } else {
        throw err;
      }
    }
  }
  console.log('Done!');
}

setPasswords()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
