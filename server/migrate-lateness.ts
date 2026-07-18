import { PrismaClient } from '@prisma/client';
import { GRACE_PERIOD_MINUTES } from './src/businessLogic';

const prisma = new PrismaClient();

async function run() {
  console.log('Starting lateness migration...');
  
  const records = await prisma.attendance.findMany({
    where: {
      OR: [
        { status: 'LATE' },
        { lateMinutes: { gt: 0 } }
      ]
    },
  });

  console.log(`Found ${records.length} records to evaluate.`);
  let fixedCount = 0;

  for (const record of records) {
    if (!record.checkIn) continue;

    const assignedShift = await prisma.shift.findFirst({
      where: {
        tenantId: record.tenantId,
        employeeId: record.employeeId,
        date: record.date
      }
    });

    let shiftStartHour = record.shiftType === 'NIGHT' ? 20 : 8;
    let shiftStartMinute = 0;

    if (assignedShift) {
      const template = await prisma.shiftTemplate.findUnique({
        where: { tenantId_name: { tenantId: record.tenantId, name: assignedShift.type } }
      });
      if (template && template.startTime) {
        const [hh, mm] = template.startTime.split(':');
        shiftStartHour = parseInt(hh, 10) || shiftStartHour;
        shiftStartMinute = parseInt(mm, 10) || 0;
      }
    }

    const checkIn = new Date(record.checkIn);
    const baghdadDateStr = checkIn.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
    const shiftStart = new Date(`${baghdadDateStr}T${shiftStartHour.toString().padStart(2, '0')}:${shiftStartMinute.toString().padStart(2, '0')}:00.000+03:00`);

    const lateMs = checkIn.getTime() - shiftStart.getTime();
    const lateMinutes = Math.max(0, Math.floor(lateMs / 60000));
    const status = lateMinutes > GRACE_PERIOD_MINUTES ? 'LATE' : 'ON_TIME';

    if (status === 'ON_TIME' && (record.status === 'LATE' || record.lateMinutes > 0)) {
      await prisma.attendance.update({
        where: { id: record.id },
        data: { status: 'ON_TIME', lateMinutes: 0 } // Assuming 0 for ON_TIME to clean it up completely
      });
      fixedCount++;
      console.log(`Fixed record ${record.id} for employee ${record.employeeId} on ${record.date.toISOString()} (was ${record.lateMinutes}m late)`);
    } else if (status === 'LATE' && lateMinutes !== record.lateMinutes) {
       // Also fix records that are still LATE but with wrong minute count
       await prisma.attendance.update({
        where: { id: record.id },
        data: { lateMinutes }
      });
      fixedCount++;
      console.log(`Updated record ${record.id} lateMinutes from ${record.lateMinutes} to ${lateMinutes}`);
    }
  }
  
  console.log(`Migration complete. Fixed/Updated ${fixedCount} records.`);
  process.exit(0);
}

run().catch(console.error);
