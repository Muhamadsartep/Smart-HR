import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const GRACE_PERIOD_MINUTES = 15;

// Helper to parse "HH:MM [AM/PM]" or "HH:MM" into minutes from midnight
function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const cleaned = timeStr.trim().toUpperCase();
  const isPM = cleaned.includes('PM');
  const isAM = cleaned.includes('AM');
  const timePart = cleaned.replace(/[AMP\s]/g, '');
  const parts = timePart.split(':');
  let hours = parseInt(parts[0], 10) || 0;
  const minutes = parseInt(parts[1], 10) || 0;
  if (isPM && hours < 12) {
    hours += 12;
  } else if (isAM && hours === 12) {
    hours = 0;
  }
  return hours * 60 + minutes;
}

async function run() {
  console.log('Fetching all late attendance records...');
  const records = await prisma.attendance.findMany({
    where: { status: 'LATE' },
  });

  console.log(`Found ${records.length} records with status = 'LATE'.`);
  let updatedCount = 0;

  for (const record of records) {
    if (!record.checkIn) continue;

    // Look up assigned shift
    const assignedShift = await prisma.shift.findFirst({
      where: {
        tenantId: record.tenantId,
        employeeId: record.employeeId,
        date: record.date,
      },
    });

    let shiftStartTimeMinutes: number | null = null;

    if (assignedShift) {
      const template = await prisma.shiftTemplate.findUnique({
        where: {
          tenantId_name: {
            tenantId: record.tenantId,
            name: assignedShift.type,
          },
        },
      });
      if (template && template.startTime) {
        shiftStartTimeMinutes = parseTimeToMinutes(template.startTime);
      }
    }

    // Get check-in time in Baghdad timezone
    const checkIn = new Date(record.checkIn);
    const baghdadTimeStr = checkIn.toLocaleTimeString('en-US', {
      timeZone: 'Asia/Baghdad',
      hour12: false,
    });
    const [checkInH, checkInM] = baghdadTimeStr.split(':').map(Number);
    const actualCheckInMinutes = checkInH * 60 + checkInM;

    let targetStatus = 'ON_TIME';
    let targetLateMinutes = 0;

    if (shiftStartTimeMinutes !== null) {
      const calculatedLateMinutes = actualCheckInMinutes - shiftStartTimeMinutes;
      const correctLateMinutes = Math.max(0, calculatedLateMinutes);

      if (calculatedLateMinutes <= 0) {
        targetStatus = 'ON_TIME';
        targetLateMinutes = 0;
      } else if (correctLateMinutes <= GRACE_PERIOD_MINUTES) {
        targetStatus = 'ON_TIME';
        targetLateMinutes = correctLateMinutes;
      } else {
        targetStatus = 'LATE';
        targetLateMinutes = correctLateMinutes;
      }
      console.log(`Record ID: ${record.id}, Employee: ${record.employeeId}, Date: ${record.date.toISOString().split('T')[0]}, Check-in: ${baghdadTimeStr}, Shift Start: ${Math.floor(shiftStartTimeMinutes/60)}:${(shiftStartTimeMinutes%60).toString().padStart(2, '0')}, Calc Late: ${calculatedLateMinutes}m, Existing Late: ${record.lateMinutes}m, Target Status: ${targetStatus}`);
    } else {
      targetStatus = 'ON_TIME';
      targetLateMinutes = 0;
      console.log(`Record ID: ${record.id}, Employee: ${record.employeeId}, Date: ${record.date.toISOString().split('T')[0]}, Check-in: ${baghdadTimeStr}, Shift: NONE, Target Status: ${targetStatus}`);
    }

    // Check if we actually need to update the record
    if (record.status !== targetStatus || record.lateMinutes !== targetLateMinutes) {
      await prisma.attendance.update({
        where: { id: record.id },
        data: {
          status: targetStatus as any,
          lateMinutes: targetLateMinutes,
        },
      });
      updatedCount++;
      console.log(
        `Updated record ID ${record.id} (Employee: ${record.employeeId}, Date: ${record.date.toISOString().split('T')[0]}): Status: ${record.status} -> ${targetStatus}, lateMinutes: ${record.lateMinutes} -> ${targetLateMinutes}`
      );
    }
  }

  console.log(`Recalculation complete. Updated ${updatedCount} attendance records.`);
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
