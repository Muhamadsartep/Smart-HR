import prisma from '../prisma.js';
import { resolveTemplateWindow, calculatePayroll, calculateAttendance } from '../businessLogic.js';
import { calculatePayroll as wrapperCalculatePayroll } from '../utils/payrollCalculator.js';
import { distanceMetres } from '../lib/haversine.js';

// Replicate the enforceGeofence logic directly for testing since it depends on express req/res
async function testGeofence(lat: number, lon: number, offlineSync = false) {
  if (offlineSync) return { projectSiteId: '', offlineBypass: true };
  const sites = await prisma.projectSite.findMany({ where: { isActive: true } });
  if (sites.length === 0) return { projectSiteId: '' };
  
  let matchedSite = null;
  let matchedDist = Infinity;
  for (const site of sites) {
    const d = distanceMetres(lat, lon, site.latitude, site.longitude);
    if (d <= site.radius && d < matchedDist) {
      matchedSite = site;
      matchedDist = d;
    }
  }
  return matchedSite ? { projectSiteId: matchedSite.id } : null;
}

async function runTests() {
  console.log('--- STARTING CORE INTEGRATION VERIFICATION ---');
  let passed = 0;
  let failed = 0;
  const results: string[] = [];

  function assert(condition: boolean, msg: string) {
    if (condition) {
      passed++;
      results.push(`✅ PASS: ${msg}`);
    } else {
      failed++;
      results.push(`❌ FAIL: ${msg}`);
      console.error(`Assertion failed: ${msg}`);
    }
  }

  try {
    // 1. Shift Resolution
    console.log('\n--- Testing Shift Resolution ---');
    const dayShift = resolveTemplateWindow({ startTime: '08:00', endTime: '16:00' }, 'DAY');
    assert(dayShift.kind === 'window' && dayShift.startMins === 480 && dayShift.endMins === 960, 'Day shift correctly resolved to 08:00-16:00');
    
    const nightShift = resolveTemplateWindow({ startTime: '20:00', endTime: '04:00' }, 'NIGHT');
    assert(nightShift.kind === 'window' && nightShift.startMins === 1200 && nightShift.endMins === 240, 'Night shift correctly resolved to 20:00-04:00');

    const offShift = resolveTemplateWindow({ startTime: '00:00', endTime: '00:00' }, 'OFF');
    assert(offShift.kind === 'rest', 'OFF shift correctly resolved to rest day');

    // 2. Payroll & Lateness
    console.log('\n--- Testing Payroll Math ---');
    const baseSalary = 1000000;
    
    const payrollNormal = wrapperCalculatePayroll({
      baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      otherAllowances: 0,
      otherDeductions: 0,
      totalLateMinutes: 60, // 1 hour late
      totalEarlyLeaveMinutes: 0,
      periodMonth: 10,
      periodYear: 2026,
      approvedFullDayLeaves: 0,
      fridayOverrideDays: 0,
      excludeFridays: true
    });
    
    assert(payrollNormal.totalLateMinutes === 60, 'Lateness tracked correctly');
    assert(payrollNormal.latePenalty > 0, `Lateness penalty computed: ${payrollNormal.latePenalty}`);
    
    const payrollOvertime = wrapperCalculatePayroll({
      baseSalary,
      overtimeHours: 10,
      nightShiftDays: 5,
      includeHazardPay: false,
      otherAllowances: 0,
      otherDeductions: 0,
      totalLateMinutes: 0,
      periodMonth: 10,
      periodYear: 2026,
    });
    
    assert(payrollOvertime.overtimePay > 0, `Overtime pay computed: ${payrollOvertime.overtimePay}`);
    assert(payrollOvertime.nightShiftAllowance > 0, `Night shift allowance computed: ${payrollOvertime.nightShiftAllowance}`);
    
    // 3. Leave Management override
    console.log('\n--- Testing Leave Management ---');
    // If a user has approved leaves, it should offset absences.
    const payrollWithLeave = wrapperCalculatePayroll({
      baseSalary,
      overtimeHours: 0,
      nightShiftDays: 0,
      includeHazardPay: false,
      totalLateMinutes: 0,
      periodMonth: 10, // Oct 2026 has 31 days. Fridays = 5. Working days = 26.
      periodYear: 2026,
      uniqueAttendanceDays: 20, // Missed 6 days
      approvedFullDayLeaves: 6, // But has 6 days leave
      excludeFridays: true
    });
    assert(payrollWithLeave.absentDays === 0, 'Approved leaves completely offset absences');
    assert(payrollWithLeave.absencePenalty === 0, 'No absence penalty applied due to leaves');

    // 4. Geofencing (requires DB)
    console.log('\n--- Testing Geofencing Integration ---');
    const activeSites = await prisma.projectSite.findMany({ where: { isActive: true } });
    if (activeSites.length > 0) {
      const site = activeSites[0];
      // Test inside
      const inside = await testGeofence(site.latitude, site.longitude);
      assert(inside !== null && inside.projectSiteId === site.id, 'Coordinates exactly on site are approved');
      
      // Test outside (offset lat by 1 degree, which is ~111km)
      const outside = await testGeofence(site.latitude + 1, site.longitude);
      assert(outside === null, 'Coordinates outside geofence radius are rejected');
      
      // Test offline sync bypass
      const offlineBypass = await testGeofence(site.latitude + 1, site.longitude, true);
      assert(offlineBypass !== null && offlineBypass.offlineBypass === true, 'Offline sync bypasses radius check');
    } else {
      results.push('⚠️ SKIP: No active project sites in DB to test geofence');
    }

  } catch (error: any) {
    failed++;
    results.push(`❌ FATAL ERROR: ${error.message}`);
    console.error(error);
  } finally {
    console.log('\n--- RESULTS ---');
    results.forEach(r => console.log(r));
    console.log(`\nTotal Passed: ${passed}`);
    console.log(`Total Failed: ${failed}`);
    process.exit(failed > 0 ? 1 : 0);
  }
}

runTests();
