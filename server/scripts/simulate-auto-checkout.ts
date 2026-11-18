import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config();

import prisma from '../src/prisma.js';
import { baghdadDayStart } from '../src/businessLogic.js';
import { runAutoCheckOutCheck, AUTO_CHECKOUT_SCHEDULE_NOTE } from '../src/services/attendanceAutomation.js';

const EMPLOYEE_CODE = 'EMP-980629';
const SIMULATION_DATE_STR = '2026-11-10';

async function runAutoCheckoutSimulation() {
  console.log('════════════════════════════════════════════════════════════════');
  console.log('   AUTO-CHECKOUT LIVE SIMULATION & BADGE VERIFICATION TOOL      ');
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

    // Ensure department autoCheckOut is enabled with 1-hour grace
    if (employee.departmentId) {
      await prisma.attendanceSetting.upsert({
        where: { departmentId: employee.departmentId },
        update: { autoCheckOut: true, autoCheckOutHours: 1 },
        create: { departmentId: employee.departmentId, autoCheckOut: true, autoCheckOutHours: 1 },
      });
      console.log('⚙️ Department auto-checkout setting confirmed (Enabled, 1h grace).');
    }

    // 2. Ensure a standard morning shift exists on 2026-11-10 (08:00 - 16:00)
    let template = await prisma.shiftTemplate.findFirst({
      where: {
        OR: [{ name: 'MORNING' }, { name: 'DAY' }, { name: 'Morning' }],
      },
    });

    if (!template) {
      template = await prisma.shiftTemplate.create({
        data: {
          name: 'MORNING',
          label: 'Morning Shift (08:00 - 16:00)',
          startTime: '08:00',
          endTime: '16:00',
          color: '#f59e0b',
          bgColor: '#fef3c7',
        },
      });
    }

    const simDate = baghdadDayStart(new Date(`${SIMULATION_DATE_STR}T00:00:00+03:00`));

    // Upsert shift on the roster for 2026-11-10
    await prisma.shift.upsert({
      where: {
        employeeId_date: {
          employeeId: employee.id,
          date: simDate,
        },
      },
      update: {
        type: template.name,
        approvalStatus: 'APPROVED',
      },
      create: {
        employeeId: employee.id,
        date: simDate,
        type: template.name,
        approvalStatus: 'APPROVED',
      },
    });

    console.log(`📋 Shift Roster on ${SIMULATION_DATE_STR}: ${template.name} (${template.startTime} -> ${template.endTime})`);

    // 3. Clear any existing attendance record for 2026-11-10
    await prisma.attendance.deleteMany({
      where: {
        employeeId: employee.id,
        date: {
          gte: simDate,
          lt: new Date(simDate.getTime() + 24 * 3600 * 1000),
        },
      },
    });

    // 4. Step 1: Clock-In at 08:00 AM (2026-11-10T08:00:00+03:00 / 05:00:00 UTC)
    const checkInTime = new Date('2026-11-10T08:00:00.000+03:00');
    const openRecord = await prisma.attendance.create({
      data: {
        employeeId: employee.id,
        date: simDate,
        checkIn: checkInTime,
        checkOut: null, // Employee forgot to punch out!
        status: 'ON_TIME',
        shiftType: 'DAY',
        lateMinutes: 0,
        earlyLeaveMinutes: 0,
        hoursWorked: 0,
        notes: null,
      },
    });

    console.log('\n────────────────────────────────────────────────────────────────');
    console.log(' STEP 1: CLOCKED IN AT 08:00 AM (Check-Out is NULL / Active)');
    console.log('────────────────────────────────────────────────────────────────');
    console.log(`   Attendance ID: ${openRecord.id}`);
    console.log(`   Check-In:      ${openRecord.checkIn?.toISOString()} (Local: 08:00 AM)`);
    console.log(`   Check-Out:     ${openRecord.checkOut} (Forgotten clock-out)`);
    console.log(`   Initial Status:${openRecord.status}`);

    // 5. Step 2: Trigger runAutoCheckOutCheck 1 hour after shift end
    // Shift scheduled end: 16:00 (04:00 PM) + 1 hour grace = 17:00 (05:00 PM).
    // Simulated time: 17:05 PM (2026-11-10T17:05:00+03:00 / 14:05:00 UTC)
    const simulatedEvaluationTime = new Date('2026-11-10T17:05:00.000+03:00');
    console.log('\n────────────────────────────────────────────────────────────────');
    console.log(' STEP 2: RUN AUTO-CHECKOUT CRON (Simulated at 05:05 PM / 17:05)');
    console.log('         (1 hour and 5 minutes after scheduled shift end 16:00)');
    console.log('────────────────────────────────────────────────────────────────');

    const closedCount = await runAutoCheckOutCheck({
      currentTime: simulatedEvaluationTime,
      gracePeriodHours: 1,
    });

    console.log(`   Auto-closed count: ${closedCount} shift(s).`);

    // 6. Step 3: Verify the updated record in DB
    const finalRecord = await prisma.attendance.findUnique({
      where: { id: openRecord.id },
      include: { employee: true },
    });

    console.log('\n────────────────────────────────────────────────────────────────');
    console.log(' STEP 3: DATABASE VERIFICATION & BADGE MATCHING');
    console.log('────────────────────────────────────────────────────────────────');
    console.log(`   Record ID:        ${finalRecord?.id}`);
    console.log(`   Employee:         ${finalRecord?.employee.firstName} ${finalRecord?.employee.lastName}`);
    console.log(`   Check-In:         ${finalRecord?.checkIn?.toISOString()}`);
    console.log(`   Check-Out:        ${finalRecord?.checkOut?.toISOString()} (Strictly scheduled end 16:00)`);
    console.log(`   Status:           ${finalRecord?.status}`);
    console.log(`   Hours Worked:     ${finalRecord?.hoursWorked}h`);
    console.log(`   Notes:            "${finalRecord?.notes}"`);

    const hasExpectedNote = finalRecord?.notes?.includes(AUTO_CHECKOUT_SCHEDULE_NOTE);
    console.log(`   Notes has auto-checkout tag: ${hasExpectedNote ? '✅ YES' : '❌ NO'}`);
    console.log(`   UI Badge text will be:       ${hasExpectedNote ? '✅ "بەسمەی کۆتایی نەکردووە"' : '❌ "تەواوکراو"'}`);

    if (closedCount > 0 && hasExpectedNote && finalRecord?.status === 'COMPLETED') {
      console.log('\n🎉 SIMULATION SUCCESSFUL!');
      console.log('   The attendance record is now updated in the database for 2026-11-10.');
      console.log('   In the Attendance UI, this row will now display:');
      console.log('   🔶 Amber/Orange badge: "بەسمەی کۆتایی نەکردووە"');
      console.log('   ⚠️ Warning icon next to the Check-Out time (04:00 PM).');
    } else {
      console.error('❌ Simulation verification failed.');
      process.exit(1);
    }
  } catch (error) {
    console.error('❌ Simulation error:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runAutoCheckoutSimulation();
