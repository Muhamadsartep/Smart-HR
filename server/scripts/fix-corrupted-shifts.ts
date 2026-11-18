import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config();

import prisma from '../src/prisma.js';
import {
  getEmployeeShiftSchedule,
  AUTO_CHECKOUT_SCHEDULE_NOTE,
} from '../src/services/attendanceAutomation.js';
import { baghdadDateKey } from '../src/businessLogic.js';

interface CorruptedShiftReport {
  id: string;
  employeeName: string;
  employeeCode: string;
  department: string;
  shiftDate: string;
  templateName: string;
  scheduledWindow: string;
  originalCheckIn: string;
  originalCheckOut: string;
  originalHoursWorked: number | null;
  fixedCheckOut: string;
  fixedHoursWorked: number;
}

async function fixCorruptedShifts() {
  console.log('════════════════════════════════════════════════════════════════════');
  console.log('   SCANNING & FIXING CORRUPTED NEXT-DAY CLOCK-OUT ATTENDANCE ROWS   ');
  console.log('════════════════════════════════════════════════════════════════════\n');

  // Query attendance records with checkIn and checkOut populated
  const records = await prisma.attendance.findMany({
    where: {
      checkIn: { not: null },
      checkOut: { not: null },
    },
    include: {
      employee: {
        include: {
          department: true,
        },
      },
      breaks: true,
    },
    orderBy: {
      date: 'desc',
    },
  });

  console.log(`🔎 Total completed attendance records in database: ${records.length}`);

  const corruptedList: CorruptedShiftReport[] = [];

  for (const record of records) {
    if (!record.checkIn || !record.checkOut || !record.employee) continue;

    const checkIn = new Date(record.checkIn);
    const checkOut = new Date(record.checkOut);

    // 1. Resolve the employee's shift schedule for this record
    const schedule = await getEmployeeShiftSchedule({
      employeeId: record.employeeId,
      date: record.date,
      checkIn,
      shiftType: record.shiftType,
    });

    // 2. Identify if this is a legitimate 24-hour shift
    // In our system, 24-hour shifts have startTime === endTime (e.g. 08:00 to 08:00)
    // or scheduled duration is >= 23 hours.
    const scheduledDurationMs = schedule.scheduledEnd.getTime() - schedule.scheduledStart.getTime();
    const scheduledDurationHours = scheduledDurationMs / (1000 * 60 * 60);
    const is24HourShift =
      schedule.startTime === schedule.endTime ||
      scheduledDurationHours >= 23 ||
      schedule.templateName.toUpperCase().includes('24');

    if (is24HourShift) {
      // Legitimate 24-hour shift — skip unless it exceeded 26+ hours (next-day runaway on a 24h shift)
      const actualDurationHours = (checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60);
      if (actualDurationHours < 26) {
        continue;
      }
    }

    // 3. Detect corruption criteria:
    // a) hoursWorked is suspiciously high for a standard shift (> 14 hours)
    // b) OR checkOut is significantly later than scheduledEnd (> 2.0 hours past scheduledEnd)
    const rawActualHours = (checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60);
    const recordedHours = Number(record.hoursWorked ?? rawActualHours);
    const msPastScheduledEnd = checkOut.getTime() - schedule.scheduledEnd.getTime();
    const hoursPastScheduledEnd = msPastScheduledEnd / (1000 * 60 * 60);

    const isSuspiciousHours = recordedHours > 14;
    const isSignificantlyOverdue = hoursPastScheduledEnd > 2.0;

    // Skip records that have already been fixed and had auto-checkout applied
    const alreadyFixed = record.notes?.includes(AUTO_CHECKOUT_SCHEDULE_NOTE) && recordedHours <= 14;
    if (alreadyFixed) {
      continue;
    }

    // Check if the record is corrupted
    if (isSuspiciousHours || isSignificantlyOverdue) {
      // 4. Calculate the clamped checkOut strictly at scheduledEnd
      const expectedShiftEnd = schedule.isRestDay
        ? new Date(checkIn.getTime() + 8 * 3600 * 1000)
        : schedule.scheduledEnd;

      const clampedCheckOut =
        expectedShiftEnd.getTime() > checkIn.getTime() ? expectedShiftEnd : checkIn;

      // Close open breaks if any, clamping break end to clampedCheckOut
      let totalBreakMinutes = record.breakMinutes || 0;
      for (const b of record.breaks) {
        if (b.endTime === null) {
          const breakEnd = clampedCheckOut > b.startTime ? clampedCheckOut : b.startTime;
          const elapsed = Math.floor((breakEnd.getTime() - b.startTime.getTime()) / 60000);
          totalBreakMinutes += Math.max(0, elapsed);
          await prisma.attendanceBreak.update({
            where: { id: b.id },
            data: { endTime: breakEnd },
          });
        }
      }

      // Recalculate hours worked cleanly up to scheduledEnd
      const clampedRawHours = Math.max(
        0,
        (clampedCheckOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60)
      );
      const netHoursWorked = Math.max(0, clampedRawHours - totalBreakMinutes / 60);
      const fixedHoursWorked = parseFloat(netHoursWorked.toFixed(2));

      // Append standard auto-checkout note
      const currentNotes = record.notes ? record.notes.trim() : '';
      const updatedNotes = currentNotes.includes(AUTO_CHECKOUT_SCHEDULE_NOTE)
        ? currentNotes
        : (currentNotes
            ? `${currentNotes}; ${AUTO_CHECKOUT_SCHEDULE_NOTE}`
            : AUTO_CHECKOUT_SCHEDULE_NOTE);

      // Apply the fix in the database
      await prisma.attendance.update({
        where: { id: record.id },
        data: {
          checkOut: clampedCheckOut,
          hoursWorked: fixedHoursWorked,
          breakMinutes: totalBreakMinutes,
          earlyLeaveMinutes: 0,
          status: 'COMPLETED',
          notes: updatedNotes,
        },
      });

      corruptedList.push({
        id: record.id,
        employeeName: `${record.employee.firstName} ${record.employee.lastName}`,
        employeeCode: record.employee.employeeId,
        department: record.employee.department?.name || 'N/A',
        shiftDate: baghdadDateKey(record.date),
        templateName: schedule.templateName,
        scheduledWindow: `${schedule.startTime} - ${schedule.endTime}`,
        originalCheckIn: checkIn.toISOString(),
        originalCheckOut: checkOut.toISOString(),
        originalHoursWorked: record.hoursWorked ? Number(record.hoursWorked) : null,
        fixedCheckOut: clampedCheckOut.toISOString(),
        fixedHoursWorked,
      });
    }
  }

  console.log('\n════════════════════════════════════════════════════════════════════');
  console.log(`   SCAN COMPLETE: Found and Fixed ${corruptedList.length} Corrupted Record(s)   `);
  console.log('════════════════════════════════════════════════════════════════════\n');

  if (corruptedList.length === 0) {
    console.log('✅ No corrupted attendance records found. All shift records are clean!');
  } else {
    for (let i = 0; i < corruptedList.length; i++) {
      const item = corruptedList[i];
      console.log(`[#${i + 1}] 👤 Employee: ${item.employeeName} (${item.employeeCode})`);
      console.log(`    🏢 Department: ${item.department}`);
      console.log(`    📅 Shift Date: ${item.shiftDate}`);
      console.log(`    🕒 Schedule:   ${item.scheduledWindow} (${item.templateName})`);
      console.log(`    ❌ BEFORE Fix: checkOut = ${item.originalCheckOut} | hoursWorked = ${item.originalHoursWorked} hrs`);
      console.log(`    ✅ AFTER Fix:  checkOut = ${item.fixedCheckOut} | hoursWorked = ${item.fixedHoursWorked} hrs (COMPLETED)`);
      console.log(`    🏷️  Notes:      "${AUTO_CHECKOUT_SCHEDULE_NOTE}" (Triggers orange warning badge)`);
      console.log('    ────────────────────────────────────────────────────────────────');
    }
  }

  await prisma.$disconnect();
}

fixCorruptedShifts().catch((err) => {
  console.error('Fatal error running fix-corrupted-shifts:', err);
  process.exit(1);
});
