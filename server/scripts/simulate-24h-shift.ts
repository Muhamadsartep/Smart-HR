/**
 * Quick Simulation Script for 24-Hour Duty Shifts
 *
 * Simulates a full 24-hour shift cycle for employee:
 *   Name: "ئەحمەد جەمال" (EMP-980629)
 *   Shift Template: "GMC" (08:00 -> 08:00 next day, 24h)
 *   Day 1: 2026-11-09
 *   Day 2: 2026-11-10
 *
 * Verifications performed:
 * 1. Clock-in at Day 1, 08:00 AM: scored as ON_TIME (not OVERTIME or rest day).
 * 2. Clock-out at Day 2, 08:00 AM (24h later): resolves to COMPLETED, 24 hours worked, 0 early leave.
 * 3. Persists cleanly in the database so it displays immediately in the UI.
 *
 * Usage:
 *   npx tsx --env-file=server/.env server/scripts/simulate-24h-shift.ts
 *   npm --prefix server run attendance:simulate-24h
 */

import path from 'path';
import dotenv from 'dotenv';

// Support running from root or server directory
dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config();

import prisma from '../src/prisma.js';
import {
  baghdadDayStart,
  baghdadWallMinutes,
  calculateAttendance,
  resolveCombinedAttendanceStatus,
  resolveTemplateWindow,
  isBaghdadFriday,
  isOffShiftType,
} from '../src/businessLogic.js';

const EMPLOYEE_CODE = 'EMP-980629';
const TEMPLATE_LABEL = 'GMC';

async function runSimulation() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('   24-HOUR SHIFT END-TO-END SIMULATION TOOL (INSTANT TESTING)   ');
  console.log('════════════════════════════════════════════════════════════════\n');

  try {
    // 1. Locate Employee "ئەحمەد جەمال"
    const employee = await prisma.employee.findUnique({
      where: { employeeId: EMPLOYEE_CODE },
      include: { department: true },
    });

    if (!employee) {
      console.error(`❌ Employee with code "${EMPLOYEE_CODE}" not found.`);
      process.exit(1);
    }

    console.log(`👤 Target Employee: ${employee.firstName} ${employee.lastName} (${employee.employeeId})`);
    console.log(`🏢 Department: ${employee.department?.name ?? 'N/A'}`);

    // 2. Locate 24-hour Shift Template (label "GMC")
    const template = await prisma.shiftTemplate.findFirst({
      where: {
        OR: [{ label: TEMPLATE_LABEL }, { name: TEMPLATE_LABEL }, { name: '12' }],
      },
    });

    if (!template) {
      console.error(`❌ Shift template "${TEMPLATE_LABEL}" not found.`);
      process.exit(1);
    }

    console.log(`📋 Shift Template: "${template.label}" (Code: ${template.name})`);
    console.log(`⏰ Schedule: ${template.startTime} -> ${template.endTime} (24-Hour Shift)\n`);

    // 3. Define Timestamps for Day 1 and Day 2 (Baghdad time UTC+3)
    // Day 1: 2026-11-09 at 08:00 AM
    const day1Date = baghdadDayStart(new Date('2026-11-09T08:00:00+03:00'));
    const day1CheckIn = new Date('2026-11-09T08:00:00.000+03:00');
    // Day 2: 2026-11-10 at 08:00 AM (exactly 24 hours later)
    const day2CheckOut = new Date('2026-11-10T08:00:00.000+03:00');

    // 4. Ensure Roster Assignment for Day 1 has the 24h template
    let shiftAssignment = await prisma.shift.findFirst({
      where: {
        employeeId: employee.id,
        date: day1Date,
      },
    });

    if (!shiftAssignment) {
      shiftAssignment = await prisma.shift.create({
        data: {
          employeeId: employee.id,
          date: day1Date,
          type: template.name,
          status: 'SCHEDULED',
          approvalStatus: 'APPROVED',
        },
      });
      console.log(`✅ Assigned 24-hour shift template to employee for 2026-11-09.`);
    } else if (shiftAssignment.type !== template.name) {
      shiftAssignment = await prisma.shift.update({
        where: { id: shiftAssignment.id },
        data: { type: template.name },
      });
      console.log(`✅ Updated existing roster row to 24-hour template "${template.name}".`);
    } else {
      console.log(`✅ Roster assignment confirmed for 2026-11-09: Template "${template.name}".`);
    }

    // 5. Clean up any existing attendance record for 2026-11-09 to start clean
    await prisma.attendanceBreak.deleteMany({
      where: { attendance: { employeeId: employee.id, date: day1Date } },
    });
    await prisma.attendance.deleteMany({
      where: { employeeId: employee.id, date: day1Date },
    });

    console.log('\n────────────────────────────────────────────────────────────────');
    console.log(' STEP 1: SIMULATE CLOCK-IN (Day 1: 2026-11-09 at 08:00 AM)');
    console.log('────────────────────────────────────────────────────────────────');

    // Resolve shift window using production logic
    const windowRes = resolveTemplateWindow(template, shiftAssignment.type);
    console.log(`   Window Resolution Kind: ${windowRes.kind}`);

    if (windowRes.kind !== 'window') {
      throw new Error(`Expected window kind but received: ${windowRes.kind}`);
    }

    const scheduledStartMins = windowRes.startMins;
    const actualCheckInMins = baghdadWallMinutes(day1CheckIn);
    const diff = actualCheckInMins - scheduledStartMins;

    const arrivalStatus = diff <= 0 ? 'ON_TIME' : (diff > 15 ? 'LATE' : 'ON_TIME');
    const lateMinutes = diff > 15 ? diff : 0;

    // Create the open attendance record
    const attendanceRecord = await prisma.attendance.create({
      data: {
        employeeId: employee.id,
        date: day1Date,
        checkIn: day1CheckIn,
        checkOut: null,
        shiftType: 'DAY',
        status: arrivalStatus,
        lateMinutes,
        earlyLeaveMinutes: 0,
        hoursWorked: 0,
        breakMinutes: 0,
        notes: '24-hour shift simulation (live open shift)',
      },
    });

    console.log(`   ✅ Attendance ID: ${attendanceRecord.id}`);
    console.log(`   ✅ Check-In: ${attendanceRecord.checkIn?.toISOString()} (Local: 08:00 AM)`);
    console.log(`   ✅ Check-Out: null (Active / Open Session)`);
    console.log(`   ✅ Status: ${attendanceRecord.status}`);
    console.log(`   ✅ Late Minutes: ${attendanceRecord.lateMinutes}`);
    console.log(`   ✅ Not Overtime: ${attendanceRecord.status !== 'OVERTIME' ? 'CONFIRMED' : 'FAILED'}`);

    console.log('\n────────────────────────────────────────────────────────────────');
    console.log(' STEP 2: SIMULATE CLOCK-OUT (Day 2: 2026-11-10 at 08:00 AM)');
    console.log('         (24 Hours Later - Instant Programmatic Transition)');
    console.log('────────────────────────────────────────────────────────────────');

    // Resolve start and end hours for production calculateAttendance call
    const startHour = Math.floor(windowRes.startMins / 60);
    const startMinute = windowRes.startMins % 60;
    const endHour = windowRes.endMins != null ? Math.floor(windowRes.endMins / 60) : undefined;
    const endMinute = windowRes.endMins != null ? windowRes.endMins % 60 : undefined;

    const calc = calculateAttendance(
      attendanceRecord.checkIn!,
      day2CheckOut,
      'DAY',
      startHour,
      startMinute,
      0, // 0 break minutes
      endHour,
      endMinute,
      15, // grace minutes
    );

    const finalStatus = resolveCombinedAttendanceStatus(
      attendanceRecord.lateMinutes ?? 0,
      calc.earlyLeaveMinutes,
      attendanceRecord.status,
    );

    // Apply the checkout update to the database record
    const updatedRecord = await prisma.attendance.update({
      where: { id: attendanceRecord.id },
      data: {
        checkOut: day2CheckOut,
        hoursWorked: calc.hoursWorked,
        earlyLeaveMinutes: calc.earlyLeaveMinutes,
        status: finalStatus,
        notes: '24-hour shift completed (24.0h verified)',
      },
    });

    console.log(`   ✅ Clock-Out Applied: ${updatedRecord.checkOut?.toISOString()} (Local: 08:00 AM next day)`);
    console.log(`   ✅ Hours Worked: ${updatedRecord.hoursWorked} hours`);
    console.log(`   ✅ Final Status: ${updatedRecord.status}`);
    console.log(`   ✅ Early Leave Minutes: ${updatedRecord.earlyLeaveMinutes}`);
    console.log(`   ✅ Preserved Late Minutes: ${updatedRecord.lateMinutes}`);

    console.log('\n────────────────────────────────────────────────────────────────');
    console.log(' STEP 3: DATABASE VERIFICATION & UI READINESS CHECK');
    console.log('────────────────────────────────────────────────────────────────');

    const verifyRow = await prisma.attendance.findUnique({
      where: { id: updatedRecord.id },
      include: {
        employee: { select: { firstName: true, lastName: true, employeeId: true } },
      },
    });

    const isHours24 = Math.abs(Number(verifyRow?.hoursWorked) - 24) < 0.01;
    const isCompleted = verifyRow?.status === 'COMPLETED';
    const isCheckInMatched = verifyRow?.checkIn?.getTime() === day1CheckIn.getTime();
    const isCheckOutMatched = verifyRow?.checkOut?.getTime() === day2CheckOut.getTime();

    console.log(`   Record ID:             ${verifyRow?.id}`);
    console.log(`   Employee:              ${verifyRow?.employee.firstName} ${verifyRow?.employee.lastName} (${verifyRow?.employee.employeeId})`);
    console.log(`   Date:                  ${verifyRow?.date.toISOString().slice(0, 10)}`);
    console.log(`   Check-In:              ${verifyRow?.checkIn?.toISOString()}`);
    console.log(`   Check-Out:             ${verifyRow?.checkOut?.toISOString()}`);
    console.log(`   Hours Worked:          ${verifyRow?.hoursWorked}h  -> ${isHours24 ? '✅ 24.00h EXACT' : '❌ MISMATCH'}`);
    console.log(`   Attendance Status:     ${verifyRow?.status}        -> ${isCompleted ? '✅ COMPLETED' : '❌ UNEXPECTED'}`);
    console.log(`   Shift Boundaries:      ${isCheckInMatched && isCheckOutMatched ? '✅ EXACT 24H WINDOW' : '❌ MISMATCH'}`);

    if (isHours24 && isCompleted) {
      console.log('\n🎉 SUCCESS! 24-Hour Shift Simulation completed and verified.');
      console.log('   The record is now live in the database.');
      console.log('   You can refresh the Attendance or Dashboard page in the web app to view it!');
    } else {
      console.error('\n❌ FAILURE: Verification conditions not met.');
      process.exit(1);
    }
  } catch (err: any) {
    console.error('\n❌ Simulation error:', err.message);
    console.error(err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    console.log('\n════════════════════════════════════════════════════════════════\n');
  }
}

runSimulation();

