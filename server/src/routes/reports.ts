import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requirePermissionOrAdmin, isStrictAdmin, isHrManager, isDeptHead } from '../middleware/rbac.js';
import { ensureAttendanceSettingColumns } from '../lib/ensureAttendanceSettings.js';
import {
  attendanceRulesFromSetting,
  baghdadDateKey,
  resolveEffectivePayrollCycle,
  resolveTemplateWindow,
  shiftDurationMinutes,
} from '../businessLogic.js';

const router = Router();

// Existing HR endpoint
router.get('/hr', requirePermissionOrAdmin('page:reports'), async (req: Request, res: Response) => {
  try {

    const [employees, departments] = await Promise.all([
      prisma.employee.findMany({
        where: { },
        include: { department: { select: { name: true } } },
        orderBy: { firstName: 'asc' } }),
      prisma.department.findMany({
        where: { },
        include: { _count: { select: { employees: true } } },
        orderBy: { name: 'asc' } }),
    ]);

    res.json({
      employees: employees.map(e => ({
        id:             e.id,
        employeeId:     e.employeeId,
        fullName:       `${e.firstName} ${e.lastName}`,
        email:          e.email,
        phone:          e.phone,
        jobTitle:       e.jobTitle,
        department:     (e.department as any).name,
        status:         e.status,
        employmentType: e.employmentType,
        joiningDate:    e.joiningDate,
        gender:         (e as any).gender ?? null })),
      departments: (departments as any[]).map(d => ({
        name:          d.name,
        code:          d.code,
        employeeCount: d._count.employees })),
      summary: {
        total:    employees.length,
        active:   employees.filter(e => e.status === 'ACTIVE').length,
        onLeave:  employees.filter(e => e.status === 'ON_LEAVE').length,
        fullTime: employees.filter(e => e.employmentType === 'FULL_TIME').length,
        partTime: employees.filter(e => e.employmentType === 'PART_TIME').length } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to generate HR report' });
  }
});

// Existing Payroll endpoint
router.get('/payroll', requirePermissionOrAdmin('page:reports'), async (req: Request, res: Response) => {
  try {

    const { month, year } = req.query;
    const now = new Date();
    const m = month ? parseInt(month as string) : now.getMonth() + 1;
    const y = year  ? parseInt(year  as string) : now.getFullYear();

    const records = await prisma.payroll.findMany({
      where: { periodMonth: m, periodYear: y },
      include: {
        employee: {
          select: {
            firstName: true, lastName: true, jobTitle: true,
            department: { select: { name: true } } } } },
      orderBy: { employee: { firstName: 'asc' } } });

    const summary = {
      totalGross:     records.reduce((sum, r) => sum + Number(r.grossPay), 0),
      totalNet:       records.reduce((sum, r) => sum + Number(r.netPay), 0),
      totalTax:       records.reduce((sum, r) => sum + Number(r.taxDeduction), 0),
      totalInsurance: records.reduce((sum, r) => sum + Number(r.insuranceDeduction), 0),
      count:          records.length };

    res.json({
      month: m,
      year:  y,
      records: records.map(r => ({
        employeeId:        r.employeeId,
        fullName:          `${(r.employee as any).firstName} ${(r.employee as any).lastName}`,
        jobTitle:          (r.employee as any).jobTitle,
        department:        (r.employee as any).department.name,
        baseSalary:        Number(r.baseSalary),
        overtimePay:       Number(r.overtimePay),
        grossPay:          Number(r.grossPay),
        taxDeduction:      Number(r.taxDeduction),
        insuranceDeduction: Number(r.insuranceDeduction),
        netPay:            Number(r.netPay),
        status:            r.status })),
      summary });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to generate payroll report' });
  }
});

// New advanced reports endpoint
router.get('/advanced', requirePermissionOrAdmin('page:reports'), async (req: Request, res: Response) => {
  try {
    const type = parseInt(req.query.type as string || '10');
    const month = parseInt(req.query.month as string || String(new Date().getMonth() + 1));
    const year = parseInt(req.query.year as string || String(new Date().getFullYear()));
    const departmentId = req.query.departmentId as string | undefined;

    let data: any[] = [];
    let summary: any = {};

    const empFilter = departmentId ? { departmentId } : {};
    const empIds = departmentId ? (await prisma.employee.findMany({ where: { departmentId }, select: { id: true } })).map(e => e.id) : null;
    const relFilter = empIds ? { employeeId: { in: empIds } } : {};

    switch (type) {
      case 1: { // Top Deductions
        const records = await prisma.payroll.findMany({
          where: { periodMonth: month, periodYear: year, ...relFilter },
          include: { employee: { select: { firstName: true, lastName: true, department: { select: { name: true } } } } } });
        
        data = records.map(r => ({
          employeeName: `${r.employee.firstName} ${r.employee.lastName}`,
          department: r.employee.department?.name || 'Unknown',
          baseSalary: Number(r.baseSalary),
          otherDeductions: Number(r.otherDeductions),
          latePenalty: Number(r.latePenalty),
          totalDeductions: Number(r.otherDeductions) + Number(r.latePenalty)
        })).sort((a, b) => b.totalDeductions - a.totalDeductions).slice(0, 50);
        break;
      }
      case 2: { // Top Late Arrivals
        const records = await prisma.attendance.groupBy({
          by: ['employeeId'],
          where: { 
            
            date: { gte: new Date(year, month - 1, 1), lt: new Date(year, month, 1) },
            lateMinutes: { gt: 0 },
            ...relFilter
          },
          _sum: { lateMinutes: true },
          orderBy: { _sum: { lateMinutes: 'desc' } },
          take: 50 });
        
        const emps = await prisma.employee.findMany({
          where: { id: { in: records.map(r => r.employeeId) } },
          include: { department: { select: { name: true } } }
        });
        
        data = records.map(r => {
          const e = emps.find(emp => emp.id === r.employeeId);
          return {
            employeeName: e ? `${e.firstName} ${e.lastName}` : 'Unknown',
            department: e?.department?.name || 'Unknown',
            lateMinutes: r._sum.lateMinutes || 0,
            lateHours: ((r._sum.lateMinutes || 0) / 60).toFixed(1)
          }
        });
        break;
      }
      case 3: { // Highest Bonuses
        const records = await prisma.payroll.findMany({
          where: { periodMonth: month, periodYear: year, ...relFilter },
          include: { employee: { select: { firstName: true, lastName: true, department: { select: { name: true } } } } },
          orderBy: { otherAllowances: 'desc' },
          take: 50 });
        
        data = records.map(r => ({
          employeeName: `${r.employee.firstName} ${r.employee.lastName}`,
          department: r.employee.department?.name || 'Unknown',
          baseSalary: Number(r.baseSalary),
          bonuses: Number(r.otherAllowances),
          netPay: Number(r.netPay)
        })).sort((a, b) => b.bonuses - a.bonuses);
        break;
      }
      case 4: { // Highest Net Salaries
        const records = await prisma.payroll.findMany({
          where: { periodMonth: month, periodYear: year, ...relFilter },
          include: { employee: { select: { firstName: true, lastName: true, department: { select: { name: true } } } } },
          orderBy: { netPay: 'desc' },
          take: 50 });
        
        data = records.map(r => ({
          employeeName: `${r.employee.firstName} ${r.employee.lastName}`,
          department: r.employee.department?.name || 'Unknown',
          grossPay: Number(r.grossPay),
          netPay: Number(r.netPay)
        }));
        break;
      }
      case 5: { // Most Leaves Taken
        const whereFilter: any = { 

          status: 'APPROVED',
          startDate: { gte: new Date(year, month - 1, 1), lt: new Date(year, month, 1) },
          ...relFilter
        };

        const records = await (prisma.leave.groupBy as any)({
          by: ['employeeId'],
          where: whereFilter,
          _sum: { days: true },
          orderBy: { _sum: { days: 'desc' } },
          take: 50 });
        
        const emps = await prisma.employee.findMany({
          where: { id: { in: records.map(r => r.employeeId) } },
          include: { department: { select: { name: true } } }
        });
        
        data = records.map(r => {
          const e = emps.find(emp => emp.id === r.employeeId);
          return {
            employeeName: e ? `${e.firstName} ${e.lastName}` : 'Unknown',
            department: e?.department?.name || 'Unknown',
            daysTaken: r._sum.days || 0
          }
        });
        break;
      }
      case 6: { // Department Payroll Costs
        const records = await prisma.payroll.findMany({
          where: { periodMonth: month, periodYear: year, ...relFilter },
          include: { employee: { select: { department: { select: { name: true } } } } }
        });
        
        const deptMap = new Map<string, { count: number, gross: number, net: number }>();
        for (const r of records) {
          const dept = r.employee?.department?.name || 'Unknown';
          const current = deptMap.get(dept) || { count: 0, gross: 0, net: 0 };
          current.count += 1;
          current.gross += Number(r.grossPay);
          current.net += Number(r.netPay);
          deptMap.set(dept, current);
        }
        
        data = Array.from(deptMap.entries()).map(([dept, stats]) => ({
          department: dept,
          employeeCount: stats.count,
          totalGross: stats.gross,
          totalNet: stats.net
        })).sort((a, b) => b.totalNet - a.totalNet);
        break;
      }
      case 7: { // Newly Hired
        const records = await prisma.employee.findMany({
          where: { joiningDate: { gte: new Date(year, month - 1, 1), lt: new Date(year, month, 1) }, ...empFilter },
          include: { department: { select: { name: true } } },
          orderBy: { joiningDate: 'desc' }
        });
        
        data = records.map(r => ({
          employeeName: `${r.firstName} ${r.lastName}`,
          department: r.department?.name || 'Unknown',
          jobTitle: r.jobTitle,
          joiningDate: r.joiningDate
        }));
        break;
      }
      case 8: { // Inactive/Terminated
        const records = await prisma.employee.findMany({
          where: { status: { not: 'ACTIVE' }, ...empFilter },
          include: { department: { select: { name: true } } },
          orderBy: { firstName: 'asc' }
        });
        
        data = records.map(r => ({
          employeeName: `${r.firstName} ${r.lastName}`,
          department: r.department?.name || 'Unknown',
          status: r.status,
          joiningDate: r.joiningDate
        }));
        break;
      }
      case 9: { // Contract Types
        const records = await prisma.employee.groupBy({
          by: ['employmentType'],
          where: { status: 'ACTIVE', ...empFilter },
          _count: { id: true }
        });
        
        data = records.map(r => ({
          contractType: r.employmentType,
          employeeCount: r._count.id
        })).sort((a, b) => b.employeeCount - a.employeeCount);
        break;
      }
      case 10: { // General Payroll Summary
        const records = await prisma.payroll.findMany({
          where: { periodMonth: month, periodYear: year, ...relFilter },
          include: { employee: { select: { firstName: true, lastName: true, department: { select: { name: true } } } } },
          orderBy: { employee: { firstName: 'asc' } }
        });
        
        summary = {
          totalGross: records.reduce((sum, r) => sum + Number(r.grossPay), 0),
          totalNet: records.reduce((sum, r) => sum + Number(r.netPay), 0),
          totalTax: records.reduce((sum, r) => sum + Number(r.taxDeduction), 0),
          totalInsurance: records.reduce((sum, r) => sum + Number(r.insuranceDeduction), 0),
          count: records.length };
        
        data = records.map(r => ({
          employeeName: `${r.employee.firstName} ${r.employee.lastName}`,
          department: r.employee.department?.name || 'Unknown',
          baseSalary: Number(r.baseSalary),
          netPay: Number(r.netPay),
          status: r.status
        }));
        break;
      }
    }

    res.json({ data, summary, type, month, year });
  } catch (error) {
    console.error('Advanced report error:', error);
    res.status(500).json({ error: 'Failed to generate advanced report' });
  }
});

// ── GET /api/reports/daily-punches ───────────────────────────────────────────
// Daily Punch & Break Breakdown Report (multi-punch intervals, allowed vs
// excess break minutes, late/early leave, and estimated IQD deduction).
router.get('/daily-punches', async (req: Request, res: Response) => {
  try {
    await ensureAttendanceSettingColumns();

    const hrOrAdmin = isStrictAdmin(req) || isHrManager(req);
    const deptHead = isDeptHead(req);
    const scope: 'ALL' | 'DEPT' | 'SELF' = hrOrAdmin ? 'ALL' : deptHead ? 'DEPT' : 'SELF';

    const nowBaghdadParts = baghdadDateKey(new Date()).split('-').map(Number);
    const monthParam = req.query.month ? parseInt(String(req.query.month), 10) : nowBaghdadParts[1];
    const yearParam = req.query.year ? parseInt(String(req.query.year), 10) : nowBaghdadParts[0];
    const month = Number.isFinite(monthParam) && monthParam >= 1 && monthParam <= 12 ? monthParam : nowBaghdadParts[1];
    const year = Number.isFinite(yearParam) && yearParam >= 2000 && yearParam <= 2100 ? yearParam : nowBaghdadParts[0];

    const employeeIdParam = req.query.employeeId ? String(req.query.employeeId).trim() : '';
    const departmentIdParam = req.query.departmentId ? String(req.query.departmentId).trim() : '';
    const onlyMultiPunch = req.query.onlyMultiPunch === 'true' || req.query.onlyMultiPunch === '1';
    const onlyExcessBreak = req.query.onlyExcessBreak === 'true' || req.query.onlyExcessBreak === '1';

    const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
    const rawStartDate = req.query.startDate ? String(req.query.startDate).trim() : '';
    const rawEndDate = req.query.endDate ? String(req.query.endDate).trim() : '';
    const hasCustomStart = ISO_DATE_RE.test(rawStartDate);
    const hasCustomEnd = ISO_DATE_RE.test(rawEndDate);
    const hasCustomRange = hasCustomStart || hasCustomEnd;

    const allFlag = req.query.all === 'true' || req.query.all === '1';
    const pageRaw = parseInt(String(req.query.page ?? '1'), 10);
    const limitRaw = parseInt(String(req.query.limit ?? '25'), 10);
    const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
    const limit = Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.min(100, limitRaw) : 25;

    const allSettings = await prisma.attendanceSetting.findMany({});
    const primaryCycleSetting =
      allSettings.find((s) => s.payrollCycleMode === 'CUSTOM') || allSettings[0] || null;
    const settingsByDept = new Map(allSettings.map((s) => [s.departmentId, s]));

    let rangeStartKey: string;
    let rangeEndKey: string;
    let cycle: ReturnType<typeof resolveEffectivePayrollCycle>;

    if (hasCustomRange) {
      let sKey = hasCustomStart ? rawStartDate : rawEndDate;
      let eKey = hasCustomEnd ? rawEndDate : rawStartDate;
      if (eKey < sKey) {
        const tmp = sKey;
        sKey = eKey;
        eKey = tmp;
      }
      rangeStartKey = sKey;
      rangeEndKey = eKey;
      const [eYear, eMonth] = eKey.split('-').map(Number);
      cycle = resolveEffectivePayrollCycle(eYear, eMonth, primaryCycleSetting);
    } else {
      cycle = resolveEffectivePayrollCycle(year, month, primaryCycleSetting);
      rangeStartKey = cycle.startKey;
      rangeEndKey = cycle.endKey;
    }

    const queryStart = new Date(`${rangeStartKey}T00:00:00.000Z`);
    const queryEnd = new Date(`${rangeEndKey}T23:59:59.999Z`);

    const cycleDaysCount = Math.max(
      1,
      Math.round((cycle.end.getTime() - cycle.start.getTime()) / (24 * 60 * 60 * 1000)) + 1,
    );

    const empWhere: any = { isActive: true };
    if (scope === 'SELF') {
      empWhere.id = req.user.id;
    } else if (scope === 'DEPT') {
      if (!req.user.departmentId) {
        return res.status(403).json({ error: 'هیچ بەشێک بۆ ئەم بەڕێوەبەرە دیاری نەکراوە' });
      }
      empWhere.departmentId = req.user.departmentId;
      if (employeeIdParam) empWhere.id = employeeIdParam;
    } else {
      if (departmentIdParam) empWhere.departmentId = departmentIdParam;
      if (employeeIdParam) empWhere.id = employeeIdParam;
    }

    const employees = await prisma.employee.findMany({
      where: empWhere,
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        jobTitle: true,
        baseSalary: true,
        departmentId: true,
        isAttendanceExempt: true,
        department: { select: { id: true, name: true } },
      },
      orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
    });

    if (employees.length === 0) {
      return res.json({
        rows: [],
        summary: {
          totalRows: 0,
          totalPunches: 0,
          totalBreakMinutes: 0,
          totalExcessBreakMinutes: 0,
          totalLateMinutes: 0,
          totalEarlyLeaveMinutes: 0,
          totalDeductionIqd: 0,
          totalBreakDeductionIqd: 0,
        },
        pagination: {
          page: 1,
          limit,
          total: 0,
          totalPages: 1,
        },
        cycleConfig: {
          mode: hasCustomRange ? 'CUSTOM' : cycle.mode,
          startDay: cycle.startDay,
          endDay: cycle.endDay,
          startKey: rangeStartKey,
          endKey: rangeEndKey,
        },
        permissions: { scope },
      });
    }

    const empIds = employees.map((e) => e.id);
    const empById = new Map(employees.map((e) => [e.id, e]));

    // Exact Baghdad +03:00 instant window covering [rangeStartKey 00:00, rangeEndKey 23:59:59.999]
    const rawRangeStart = new Date(`${rangeStartKey}T00:00:00.000+03:00`);
    const rawRangeEnd = new Date(new Date(`${rangeEndKey}T00:00:00.000+03:00`).getTime() + 24 * 60 * 60 * 1000);

    const [rawPunches, attendances, shifts, templates] = await Promise.all([
      prisma.biometricRawPunch.findMany({
        where: {
          employeeId: { in: empIds },
          processed: true,
          error: null,
          punchTime: { gte: rawRangeStart, lt: rawRangeEnd },
        },
        orderBy: [{ punchTime: 'asc' }],
        select: { employeeId: true, punchTime: true, deviceSn: true },
      }),
      prisma.attendance.findMany({
        where: {
          employeeId: { in: empIds },
          date: { gte: queryStart, lte: queryEnd },
        },
        select: {
          id: true,
          employeeId: true,
          date: true,
          checkIn: true,
          checkOut: true,
          breakMinutes: true,
          excessBreakMinutes: true,
          lateMinutes: true,
          earlyLeaveMinutes: true,
          hoursWorked: true,
          status: true,
          notes: true,
        },
      }),
      prisma.shift.findMany({
        where: {
          employeeId: { in: empIds },
          date: { gte: queryStart, lte: queryEnd },
        },
        select: { employeeId: true, date: true, type: true },
      }),
      prisma.shiftTemplate.findMany({
        select: { name: true, startTime: true, endTime: true },
      }),
    ]);

    const templatesByName = Object.fromEntries(templates.map((t) => [t.name, t]));
    const shiftByKey = new Map<string, string>();
    for (const s of shifts) {
      shiftByKey.set(`${s.employeeId}|${baghdadDateKey(s.date)}`, s.type);
    }

    const rawByKey = new Map<string, Date[]>();
    for (const p of rawPunches) {
      if (!p.employeeId) continue;
      const key = `${p.employeeId}|${baghdadDateKey(p.punchTime)}`;
      const list = rawByKey.get(key) ?? [];
      list.push(p.punchTime);
      rawByKey.set(key, list);
    }

    const attByKey = new Map<string, (typeof attendances)[number]>();
    for (const a of attendances) {
      attByKey.set(`${a.employeeId}|${baghdadDateKey(a.date)}`, a);
    }

    const allKeys = new Set<string>([...rawByKey.keys(), ...attByKey.keys()]);
    const COOLDOWN_MS = 60_000;

    type BreakInterval = { outTime: string; inTime: string; minutes: number };
    const rows: Array<{
      id: string;
      employeeId: string;
      employeeCode: string;
      employeeName: string;
      departmentId: string;
      departmentName: string;
      date: string;
      punchCount: number;
      checkIn: string | null;
      checkOut: string | null;
      allPunches: string[];
      breaks: BreakInterval[];
      totalBreakMinutes: number;
      allowedBreakMinutes: number;
      excessBreakMinutes: number;
      lateMinutes: number;
      earlyLeaveMinutes: number;
      graceMinutes: number;
      graceMode: string;
      shiftDurationMinutes: number;
      breakDeductionIqd: number;
      estimatedDeductionIqd: number;
      status: string;
      source: 'BIOMETRIC' | 'ATTENDANCE';
    }> = [];

    for (const key of allKeys) {
      const [empId, dateKey] = key.split('|');
      const emp = empById.get(empId);
      if (!emp) continue;

      const att = attByKey.get(key);
      const rawTimes = rawByKey.get(key) ?? [];
      const rules = attendanceRulesFromSetting(settingsByDept.get(emp.departmentId));

      // Deduplicate raw punches within 60s cooldown
      const dedupedRaw: Date[] = [];
      for (const dt of rawTimes) {
        const prev = dedupedRaw[dedupedRaw.length - 1];
        if (!prev || dt.getTime() - prev.getTime() > COOLDOWN_MS) {
          dedupedRaw.push(dt);
        }
      }

      const usingRaw = dedupedRaw.length > 0;
      const punches: Date[] = usingRaw
        ? dedupedRaw
        : [att?.checkIn, att?.checkOut].filter((d): d is Date => Boolean(d));

      if (punches.length === 0) continue;

      const punchCount = punches.length;
      const checkIn = punches[0];
      const checkOut = punchCount >= 2 ? punches[punchCount - 1] : null;

      const breaks: BreakInterval[] = [];
      if (usingRaw && punches.length >= 4) {
        for (let i = 1; i + 1 < punches.length - 1; i += 2) {
          const outDt = punches[i];
          const inDt = punches[i + 1];
          if (inDt.getTime() > outDt.getTime()) {
            breaks.push({
              outTime: outDt.toISOString(),
              inTime: inDt.toISOString(),
              minutes: Math.max(0, Math.round((inDt.getTime() - outDt.getTime()) / 60000)),
            });
          }
        }
      }

      const pairBreakMinutes = breaks.reduce((s, b) => s + b.minutes, 0);
      const totalBreakMinutes =
        breaks.length > 0 ? pairBreakMinutes : Math.max(0, att?.breakMinutes ?? 0);
      const allowedBreakMinutes = rules.allowedBreakMinutes;
      const excessBreakMinutes = Math.max(0, totalBreakMinutes - allowedBreakMinutes);

      const lateMinutes = Math.max(0, att?.lateMinutes ?? 0);
      const earlyLeaveMinutes = Math.max(0, att?.earlyLeaveMinutes ?? 0);

      const shiftType = shiftByKey.get(key);
      const windowRes = resolveTemplateWindow(
        shiftType ? templatesByName[shiftType] : undefined,
        shiftType,
      );
      const shiftDurMin =
        windowRes.kind === 'window' && windowRes.endMins != null
          ? Math.max(60, Math.min(1440, shiftDurationMinutes(windowRes.startMins, windowRes.endMins)))
          : 480;

      const dailyRate = (Number(emp.baseSalary) || 0) / cycleDaysCount;
      const breakDeductionIqd = emp.isAttendanceExempt
        ? 0
        : Math.round((Math.min(shiftDurMin, excessBreakMinutes) / shiftDurMin) * dailyRate);
      const totalBilledMin = Math.min(shiftDurMin, excessBreakMinutes + lateMinutes + earlyLeaveMinutes);
      const estimatedDeductionIqd = emp.isAttendanceExempt
        ? 0
        : Math.round((totalBilledMin / shiftDurMin) * dailyRate);

      if (onlyMultiPunch && punchCount < 3) continue;
      if (onlyExcessBreak && excessBreakMinutes <= 0) continue;

      rows.push({
        id: key,
        employeeId: emp.id,
        employeeCode: emp.employeeId,
        employeeName: `${emp.firstName} ${emp.lastName}`,
        departmentId: emp.departmentId,
        departmentName: emp.department?.name || '—',
        date: dateKey,
        punchCount,
        checkIn: checkIn ? checkIn.toISOString() : null,
        checkOut: checkOut ? checkOut.toISOString() : null,
        allPunches: punches.map((p) => p.toISOString()),
        breaks,
        totalBreakMinutes,
        allowedBreakMinutes,
        excessBreakMinutes,
        lateMinutes,
        earlyLeaveMinutes,
        graceMinutes: rules.graceMinutes,
        graceMode: rules.graceMode,
        shiftDurationMinutes: shiftDurMin,
        breakDeductionIqd,
        estimatedDeductionIqd,
        status: att?.status || (checkOut ? 'COMPLETED' : 'ON_TIME'),
        source: usingRaw ? 'BIOMETRIC' : 'ATTENDANCE',
      });
    }

    rows.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return a.employeeName.localeCompare(b.employeeName);
    });

    const summary = {
      totalRows: rows.length,
      totalPunches: rows.reduce((s, r) => s + r.punchCount, 0),
      totalBreakMinutes: rows.reduce((s, r) => s + r.totalBreakMinutes, 0),
      totalExcessBreakMinutes: rows.reduce((s, r) => s + r.excessBreakMinutes, 0),
      totalLateMinutes: rows.reduce((s, r) => s + r.lateMinutes, 0),
      totalEarlyLeaveMinutes: rows.reduce((s, r) => s + r.earlyLeaveMinutes, 0),
      totalDeductionIqd: rows.reduce((s, r) => s + r.estimatedDeductionIqd, 0),
      totalBreakDeductionIqd: rows.reduce((s, r) => s + r.breakDeductionIqd, 0),
    };

    const total = rows.length;
    const totalPages = allFlag ? 1 : Math.max(1, Math.ceil(total / limit));
    const safePage = allFlag ? 1 : Math.min(page, totalPages);
    const pagedRows = allFlag ? rows : rows.slice((safePage - 1) * limit, safePage * limit);

    res.json({
      rows: pagedRows,
      summary,
      pagination: {
        page: safePage,
        limit: allFlag ? (total || limit) : limit,
        total,
        totalPages,
      },
      cycleConfig: {
        mode: hasCustomRange ? 'CUSTOM' : cycle.mode,
        startDay: cycle.startDay,
        endDay: cycle.endDay,
        startKey: rangeStartKey,
        endKey: rangeEndKey,
      },
      permissions: { scope },
    });
  } catch (error) {
    console.error('GET /api/reports/daily-punches error:', error);
    res.status(500).json({ error: 'هەڵەیەک ڕوویدا لە دروستکردنی ڕاپۆرتی وردەکاریی پەنجەمۆر و پشوو' });
  }
});

export default router;
