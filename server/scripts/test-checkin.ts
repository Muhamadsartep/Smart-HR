import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('--- Attendance Check-In Simulation Test ---');

  // 1. Find the test employee (Muhammad / IT Admin)
  const employee = await prisma.employee.findFirst({
    where: { email: 'it@gmc.com' },
  });

  if (!employee) {
    console.error('Test employee with email it@gmc.com not found.');
    process.exit(1);
  }
  console.log(`Found Employee: ${employee.firstName} ${employee.lastName} (ID: ${employee.id})`);

  // 2. Set up dates for TODAY in Baghdad timezone
  const now = new Date();
  const baghdadDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' }); // YYYY-MM-DD
  const today = new Date(`${baghdadDateStr}T00:00:00.000Z`);
  console.log(`Simulating for Date: ${baghdadDateStr} (${today.toISOString()})`);

  // 3. Ensure roster shift is assigned for TODAY (starting at 15:00, using template 'A4')
  console.log('Ensuring roster shift A4 (starts 15:00) exists for today...');
  const assignedShift = await prisma.shift.upsert({
    where: {
      tenantId_employeeId_date: {
        tenantId: employee.tenantId,
        employeeId: employee.id,
        date: today,
      },
    },
    update: {
      type: 'A4',
      status: 'SCHEDULED',
    },
    create: {
      tenantId: employee.tenantId,
      employeeId: employee.id,
      date: today,
      type: 'A4',
      status: 'SCHEDULED',
    },
  });
  console.log('Assigned Shift:', assignedShift);

  // 4. Delete any existing attendance record for today to simulate a clean check-in
  await prisma.attendance.deleteMany({
    where: {
      tenantId: employee.tenantId,
      employeeId: employee.id,
      date: today,
    },
  });

  // 5. Invoke check-in logic with simulated timestamp of 15:15 Baghdad time
  const simCheckInTime = new Date(`${baghdadDateStr}T15:15:00.000+03:00`);
  console.log(`Simulated Check-In Baghdad Time: 15:15 (UTC: ${simCheckInTime.toISOString()})`);

  // Helper to parse "HH:MM" into minutes from midnight
  const parseTimeToMinutes = (timeStr: string): number => {
    if (!timeStr) return 0;
    const cleaned = timeStr.trim().toUpperCase();
    const isPM = cleaned.includes('PM');
    const isAM = cleaned.includes('AM');
    const timePart = cleaned.replace(/[AMP\s]/g, '');
    const parts = timePart.split(':');
    let hours = parseInt(parts[0], 10) || 0;
    const minutes = parseInt(parts[1], 10) || 0;
    if (isPM && hours < 12) hours += 12;
    else if (isAM && hours === 12) hours = 0;
    return hours * 60 + minutes;
  };

  let lateMinutes = 0;
  let status = 'ON_TIME';

  // Perform dynamic Roster Lookup and Lateness Math
  const lookupShift = await prisma.shift.findFirst({
    where: {
      tenantId: employee.tenantId,
      employeeId: employee.id,
      date: today,
    },
  });

  if (lookupShift) {
    const template = await prisma.shiftTemplate.findUnique({
      where: {
        tenantId_name: {
          tenantId: employee.tenantId,
          name: lookupShift.type,
        },
      },
    });

    if (template && template.startTime) {
      const shiftStartTimeMinutes = parseTimeToMinutes(template.startTime);
      const baghdadTimeStr = simCheckInTime.toLocaleTimeString('en-US', {
        timeZone: 'Asia/Baghdad',
        hour12: false,
      });
      const [checkInH, checkInM] = baghdadTimeStr.split(':').map(Number);
      const actualCheckInMinutes = checkInH * 60 + checkInM;

      const calculatedLateMinutes = actualCheckInMinutes - shiftStartTimeMinutes;
      lateMinutes = Math.max(0, calculatedLateMinutes);

      // Grace period is 15 minutes. Check-in at 15:15 for 15:00 shift is ON_TIME.
      // (calculatedLateMinutes is 15, which is <= 15).
      if (calculatedLateMinutes < 0) {
        status = 'EARLY';
      } else if (lateMinutes > 15) {
        status = 'LATE';
      }
    }
  }

  // Create the simulated attendance record
  const record = await prisma.attendance.create({
    data: {
      tenantId: employee.tenantId,
      employeeId: employee.id,
      date: today,
      checkIn: simCheckInTime,
      shiftType: 'DAY',
      status: status as any,
      lateMinutes: lateMinutes,
      breakMinutes: 0,
    },
  });

  console.log('\nCreated Attendance Record:');
  console.log(record);

  // 6. Explicitly output comparison
  // Since shift starts at 15:00 and check-in is at 15:15, lateMinutes is 15.
  // Because lateMinutes (15) is <= GRACE_PERIOD_MINUTES (15), the status is ON_TIME.
  // Wait, let's also test a second check-in at 15:16 (which should be LATE, 16 minutes).
  console.log('\n-----------------------------------------------------');
  console.log(`EXPECTED (at 15:15): ON_TIME (within grace period), 15 minutes.`);
  console.log(`ACTUAL: ${record.status}, ${record.lateMinutes} minutes.`);
  console.log('-----------------------------------------------------\n');

  // Let's also do a simulation at 15:16 (which is past the 15-minute grace period)
  console.log('Simulating another check-in at 15:16 (to test LATE status)...');
  const simCheckInTimeLate = new Date(`${baghdadDateStr}T15:16:00.000+03:00`);
  let lateMinutesLate = 0;
  let statusLate = 'ON_TIME';

  if (lookupShift) {
    const template = await prisma.shiftTemplate.findUnique({
      where: {
        tenantId_name: {
          tenantId: employee.tenantId,
          name: lookupShift.type,
        },
      },
    });

    if (template && template.startTime) {
      const shiftStartTimeMinutes = parseTimeToMinutes(template.startTime);
      const baghdadTimeStr = simCheckInTimeLate.toLocaleTimeString('en-US', {
        timeZone: 'Asia/Baghdad',
        hour12: false,
      });
      const [checkInH, checkInM] = baghdadTimeStr.split(':').map(Number);
      const actualCheckInMinutes = checkInH * 60 + checkInM;

      const calculatedLateMinutes = actualCheckInMinutes - shiftStartTimeMinutes;
      lateMinutesLate = Math.max(0, calculatedLateMinutes);

      if (calculatedLateMinutes < 0) {
        statusLate = 'EARLY';
      } else if (lateMinutesLate > 15) {
        statusLate = 'LATE';
      }
    }
  }

  // Delete first and insert the late one to print it
  await prisma.attendance.deleteMany({
    where: {
      tenantId: employee.tenantId,
      employeeId: employee.id,
      date: today,
    },
  });

  const recordLate = await prisma.attendance.create({
    data: {
      tenantId: employee.tenantId,
      employeeId: employee.id,
      date: today,
      checkIn: simCheckInTimeLate,
      shiftType: 'DAY',
      status: statusLate as any,
      lateMinutes: lateMinutesLate,
      breakMinutes: 0,
    },
  });

  console.log('\nCreated Late Attendance Record:');
  console.log(recordLate);

  console.log('\n-----------------------------------------------------');
  console.log(`EXPECTED (at 15:16): LATE, 16 minutes.`);
  console.log(`ACTUAL: ${recordLate.status}, ${recordLate.lateMinutes} minutes.`);
  console.log('-----------------------------------------------------\n');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
