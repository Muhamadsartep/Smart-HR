import { Prisma } from '@prisma/client';
import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { calculatePayroll, departmentGetsHazardPay } from '../businessLogic.js';
import { requireStrictAdmin, isStrictAdmin, isDeptHead, requirePermissionOrAdmin } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';
import { auditMiddleware } from '../middleware/audit.js';
import {
  calculatePayrollSchema, processAllPayrollSchema, updatePayrollStatusSchema, updatePayrollSchema,
} from '../schemas/index.js';

const router = Router();

// Audit every payroll mutation (CREATE / UPDATE / DELETE).
router.use(auditMiddleware('Payroll'));

// ── Strict linear status state machine ───────────────────────────────────────
const ALLOWED_STATUS_TRANSITIONS: Record<string, string[]> = {
  READY:         ['REVIEW_NEEDED'],
  REVIEW_NEEDED: ['APPROVED'],
  APPROVED:      ['PROCESSED'],
  PROCESSED:     [],
};

// ── PAYROLL IS SUPER_ADMIN ONLY ───────────────────────────────────────────────
// HR_MANAGER is explicitly excluded from ALL payroll routes — both reading
// and writing. Only SUPER_ADMIN / ADMIN / TENANT_ADMIN may access financial data.
//
// Employees may read their OWN payslips; department heads may read their
// department's payslips. Any write action (calculate, process, adjust status,
// manual update) requires SUPER_ADMIN.

// ── GET payroll records ───────────────────────────────────────────────────────
router.get('/', requirePermissionOrAdmin('page:payroll'), async (req: Request, res: Response) => {
  try {
    const { month, year, department, status, employeeId } = req.query;
    const now = new Date();

    const where: any = {
      tenantId: req.user.tenantId,
      periodMonth: month ? parseInt(month as string) : now.getMonth() + 1,
      periodYear:  year  ? parseInt(year  as string) : now.getFullYear(),
    };
    if (employeeId) where.employeeId = employeeId as string;
    if (status)     where.status     = (status as string).toUpperCase();
    if (department) where.employee   = { departmentId: department as string };

    // ── IDOR / least-privilege scope ─────────────────────────────────────────
    // SUPER_ADMIN / ADMIN / TENANT_ADMIN → unrestricted
    // HR_MANAGER                         → own payslip only (no cross-org access)
    // DEPT_HEAD                          → own department only
    // STAFF / ACCOUNTING                 → own payslip only
    const strictAdmin = isStrictAdmin(req);
    const deptHead    = isDeptHead(req);

    if (!strictAdmin) {
      if (deptHead) {
        where.employee = { departmentId: req.user.departmentId };
      } else {
        // HR_MANAGER falls here — can only see their own payslip
        where.employeeId = req.user.id;
      }
    }

    // Never surface archived / inactive employees on the payroll list
    where.employee = {
      ...(where.employee || {}),
      isActive: true,
      status: 'ACTIVE',
    };

    const limit  = req.query.limit  ? Math.min(parseInt(req.query.limit  as string, 10), 500) : 100;
    const offset = req.query.offset ? Math.max(parseInt(req.query.offset as string, 10), 0)   : 0;

    const records = await prisma.payroll.findMany({
      where,
      select: {
        id: true, periodMonth: true, periodYear: true, baseSalary: true,
        overtimeHours: true, grossPay: true, netPay: true,
        taxDeduction: true, insuranceDeduction: true, otherDeductions: true,
        otherAllowances: true, overtimePay: true, nightShiftAllowance: true,
        hazardAllowance: true, totalLateMinutes: true, latePenalty: true,
        absentDays: true, absencePenalty: true,
        status: true, processedAt: true, notes: true,
        createdAt: true, employeeId: true,
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeId: true,
            jobTitle: true, avatar: true,
            department: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take:  limit,
      skip:  offset,
    });

    // Inject "unprocessed" active employees so admins/dept-heads see the full
    // list before payroll has been processed for the period.
    if ((strictAdmin || deptHead) && !employeeId) {
      const activeEmployees = await prisma.employee.findMany({
        where: {
          tenantId: req.user.tenantId,
          isActive: true,
          status: 'ACTIVE',
          ...(deptHead ? { departmentId: req.user.departmentId } : {}),
        },
        include: { department: true },
      });
      const existingIds = new Set(records.map(r => r.employeeId));
      for (const emp of activeEmployees) {
        if (!existingIds.has(emp.id)) {
          records.push({
            id: `unprocessed-${emp.id}`,
            periodMonth: where.periodMonth,
            periodYear:  where.periodYear,
            baseSalary:  emp.baseSalary,
            overtimeHours: 0, grossPay: emp.baseSalary, netPay: emp.baseSalary,
            taxDeduction: 0, insuranceDeduction: 0, otherDeductions: 0,
            otherAllowances: 0, overtimePay: 0, nightShiftAllowance: 0,
            hazardAllowance: 0, totalLateMinutes: 0, latePenalty: 0,
            absentDays: 0, absencePenalty: 0, status: 'UNPROCESSED',
            processedAt: null, notes: null, createdAt: now,
            employeeId: emp.id,
            employee: {
              id: emp.id, firstName: emp.firstName, lastName: emp.lastName,
              employeeId: emp.employeeId, jobTitle: emp.jobTitle, avatar: emp.avatar,
              department: emp.department ? { id: emp.department.id, name: emp.department.name } : null,
            },
          } as any);
        }
      }
    }

    const totalBase       = records.reduce((s, r) => s + Number(r.baseSalary), 0);
    const totalGross      = records.reduce((s, r) => s + Number(r.grossPay), 0);
    const totalNet        = records.reduce((s, r) => s + Number(r.netPay), 0);
    const totalDeductions = records.reduce((s, r) =>
      s + Number(r.taxDeduction) + Number(r.insuranceDeduction) + Number(r.otherDeductions) + Number(r.latePenalty || 0), 0);

    res.json({ records, summary: { totalBase, totalGross, totalNet, totalDeductions, count: records.length } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch payroll' });
  }
});

// ── GET latest active payroll period ──────────────────────────────────────────
router.get('/latest-period', async (req: Request, res: Response) => {
  try {
    const now = new Date();
    // Find the latest unprocessed payroll record
    const latestUnprocessed = await prisma.payroll.findFirst({
      where: { tenantId: req.user.tenantId, status: { not: 'PROCESSED' } },
      orderBy: [ { periodYear: 'asc' }, { periodMonth: 'asc' } ],
    });

    if (latestUnprocessed) {
      return res.json({ periodMonth: latestUnprocessed.periodMonth, periodYear: latestUnprocessed.periodYear });
    }

    // If all are processed, check the absolute latest record
    const latest = await prisma.payroll.findFirst({
      where: { tenantId: req.user.tenantId },
      orderBy: [ { periodYear: 'desc' }, { periodMonth: 'desc' } ],
    });

    if (latest) {
      let m = latest.periodMonth;
      let y = latest.periodYear;
      if (latest.status === 'PROCESSED') {
        m = m === 12 ? 1 : m + 1;
        y = m === 1 ? y + 1 : y;
      }
      return res.json({ periodMonth: m, periodYear: y });
    }

    // Default to current month
    return res.json({ periodMonth: now.getMonth() + 1, periodYear: now.getFullYear() });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to get latest period' });
  }
});

// ── GET single payroll record (IDOR-protected) ────────────────────────────────
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const record = await prisma.payroll.findFirst({
      where: { id: String(req.params.id) },
      include: { employee: { include: { department: true } } },
    });
    if (!record) return res.status(404).json({ error: 'Payroll record not found' });

    // IDOR guard: SUPER_ADMIN unrestricted; HR_MANAGER sees OWN payslip only;
    // DEPT_HEAD sees their department's payslips; STAFF sees own only.
    const strictAdmin = isStrictAdmin(req);
    const deptHead    = isDeptHead(req);

    if (!strictAdmin) {
      if (deptHead) {
        if (!record.employee || record.employee.departmentId !== req.user.departmentId) {
          return res.status(403).json({ error: 'Forbidden: you may only access payslips for employees in your department.' });
        }
      } else if (record.employeeId !== req.user.id) {
        // HR_MANAGER and STAFF both fall here — own payslip only
        return res.status(403).json({ error: 'Forbidden: you may only access your own payslip.' });
      }
    }

    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch payroll record' });
  }
});

// ── Calculate individual payroll ──────────────────────────────────────────────
router.post('/calculate', requirePermissionOrAdmin('action:payroll:edit'), validate(calculatePayrollSchema), async (req: Request, res: Response) => {
  try {
    const {
      employeeId, month, year,
      overtimeHours = 0, nightShiftDays = 0,
      otherAllowances = 0, otherDeductions = 0,
    } = req.body;

    if (!employeeId) return res.status(400).json({ error: 'employeeId required' });

    const now = new Date();
    const periodMonth = month || now.getMonth() + 1;
    const periodYear  = year  || now.getFullYear();

    const employee = await prisma.employee.findFirst({
      where: { id: employeeId, isActive: true, status: 'ACTIVE' },
      include: { department: true },
    });
    if (!employee) return res.status(404).json({ error: 'Employee not found' });

    const toNum = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
    const baseSalary = toNum(employee.baseSalary);
    const includeHazardPay = departmentGetsHazardPay((employee.department as any)?.name || '');

    const periodStart = new Date(periodYear, periodMonth - 1, 1);
    const periodEnd   = new Date(periodYear, periodMonth, 0, 23, 59, 59, 999);

    const [attendanceRecords, leaveRecords] = await Promise.all([
      prisma.attendance.findMany({
        where: { employeeId, date: { gte: periodStart, lte: periodEnd } },
        select: { lateMinutes: true, date: true },
      }),
      prisma.leave.findMany({
        where: {
          employeeId,
          status: 'APPROVED',
          isHourly: false,
          startDate: { lte: periodEnd },
          endDate: { gte: periodStart },
        },
        select: { startDate: true, endDate: true },
      }),
    ]);

    const totalLateMinutes = attendanceRecords.reduce((s, a) => s + toNum(a.lateMinutes), 0);
    const uniqueAttendanceDays = new Set(
      attendanceRecords.map(a => a.date.toISOString().split('T')[0])
    ).size;

    let approvedFullDayLeaves = 0;
    for (const l of leaveRecords) {
      const start = new Date(Math.max(l.startDate.getTime(), periodStart.getTime()));
      const end = new Date(Math.min(l.endDate.getTime(), periodEnd.getTime()));
      if (start <= end) {
        approvedFullDayLeaves += Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      }
    }

    const calc = calculatePayroll({
      baseSalary,
      overtimeHours:    toNum(overtimeHours),
      nightShiftDays:   toNum(nightShiftDays),
      includeHazardPay,
      otherAllowances:  toNum(otherAllowances),
      otherDeductions:  toNum(otherDeductions),
      totalLateMinutes,
      periodMonth,
      periodYear,
      uniqueAttendanceDays,
      approvedFullDayLeaves,
    });

    const payroll = await prisma.payroll.upsert({
      where: {
        tenantId_employeeId_periodMonth_periodYear: { tenantId: req.user.tenantId, employeeId, periodMonth, periodYear },
      },
      create: {
        tenantId: req.user.tenantId,
        employeeId, periodMonth, periodYear,
        baseSalary, overtimeHours: toNum(overtimeHours),
        ...calc, status: 'READY',
      } as any,
      update: {
        baseSalary, overtimeHours: toNum(overtimeHours),
        ...calc, status: 'READY', processedAt: null,
      } as any,
      include: { employee: { include: { department: true } } },
    });

    res.status(201).json({ message: 'Payroll calculated successfully', payroll });
  } catch (error) {
    console.error('[Payroll Process Error]:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to calculate payroll' });
  }
});

// ── Bulk status update (Submit / Process) ───────────────────────────────────
router.post(['/process-all', '/submit-for-approval'], requirePermissionOrAdmin('action:payroll:edit'), validate(processAllPayrollSchema), async (req: Request, res: Response) => {
  try {
    const { month, year } = req.body;
    const now = new Date();
    const periodMonth = month || now.getMonth() + 1;
    const periodYear  = year  || now.getFullYear();

    const startDate = new Date(periodYear, periodMonth - 1, 1);
    const endDate   = new Date(periodYear, periodMonth, 0);

    const [employees, allAttendance, allSettings, allBonuses, allDeductions, allLeaves] = await Promise.all([
      prisma.employee.findMany({
        where: { tenantId: req.user.tenantId, isActive: true, status: 'ACTIVE' },
        select: {
          id: true, baseSalary: true, departmentId: true,
          department: { select: { name: true } },
        },
      }),
      prisma.attendance.findMany({
        where: { tenantId: req.user.tenantId, date: { gte: startDate, lte: endDate } },
        select: { employeeId: true, hoursWorked: true, shiftType: true, lateMinutes: true, date: true },
      }),
      prisma.attendanceSetting.findMany({
        where: { tenantId: req.user.tenantId },
      }),
      prisma.bonus.findMany({
        where: { tenantId: req.user.tenantId, date: { gte: startDate, lte: endDate } },
      }),
      prisma.recurringDeduction.findMany({
        where: { tenantId: req.user.tenantId, active: true },
      }),
      prisma.leave.findMany({
        where: { 
          tenantId: req.user.tenantId, 
          status: 'APPROVED',
          startDate: { lte: endDate },
          endDate: { gte: startDate }
        },
      }),
    ]);

    const attendanceByEmployee = new Map<string, typeof allAttendance>();
    for (const a of allAttendance) {
      const list = attendanceByEmployee.get(a.employeeId) || [];
      list.push(a);
      attendanceByEmployee.set(a.employeeId, list);
    }
    
    const settingsByDept = new Map(allSettings.map(s => [s.departmentId, s]));

    // Process in chunks of 50 to prevent DB connection pool exhaustion
    const CHUNK_SIZE = 50;
    const results: any[] = [];
    for (let i = 0; i < employees.length; i += CHUNK_SIZE) {
      const chunk = employees.slice(i, i + CHUNK_SIZE);
      const operations = chunk.map((employee) => {
        const baseSalary       = Number(employee.baseSalary);
        const includeHazardPay = departmentGetsHazardPay((employee.department as any)?.name);
        const attendances      = attendanceByEmployee.get(employee.id) || [];
        const setting          = employee.departmentId ? settingsByDept.get(employee.departmentId) : undefined;
        
        // 1. Dynamic Overtime Calculation
        const overtimeThreshold = setting?.overtimeThresholdHours ?? 8;
        const overtimeRulesEnabled = setting?.overtimeRules ?? true;
        
        let overtimeHours = 0;
        if (overtimeRulesEnabled) {
          attendances.forEach(a => {
            const hw = Number(a.hoursWorked || 0);
            if (hw > overtimeThreshold) {
              overtimeHours += (hw - overtimeThreshold);
            }
          });
        }

        const nightShiftDays   = attendances.filter(a => a.shiftType === 'NIGHT').length;
        const totalLateMinutes = attendances.reduce((s, a) => s + (a.lateMinutes ?? 0), 0);

        // 2. Dynamic Bonuses & Deductions
        const employeeBonuses = allBonuses.filter(b => b.employeeId === employee.id);
        const otherAllowances = employeeBonuses.reduce((sum, b) => sum + Number(b.amount), 0);

        const employeeDeductions = allDeductions.filter(d => d.employeeId === employee.id);
        const otherDeductions = employeeDeductions.reduce((sum, d) => sum + Number(d.amount), 0);

        // 3. Absence & Leave Cross-Referencing
        const employeeLeaves = allLeaves.filter(l => l.employeeId === employee.id && !l.isHourly);
        let approvedFullDayLeaves = 0;
        
        employeeLeaves.forEach(l => {
          // Calculate intersection of the leave with the current month
          const start = new Date(Math.max(l.startDate.getTime(), startDate.getTime()));
          const end = new Date(Math.min(l.endDate.getTime(), endDate.getTime()));
          if (start <= end) {
            // Days between start and end inclusive
            const days = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
            approvedFullDayLeaves += days;
          }
        });

        // To avoid duplicate counting, group unique attendance days
        const uniqueAttendanceDays = new Set(attendances.map(a => a.date.toISOString().split('T')[0])).size;

        const calc = calculatePayroll({ 
          baseSalary, overtimeHours, nightShiftDays, includeHazardPay, 
          totalLateMinutes, otherAllowances, otherDeductions, 
          periodMonth, periodYear, uniqueAttendanceDays, approvedFullDayLeaves
        });

        return prisma.payroll.upsert({
          where: {
            tenantId_employeeId_periodMonth_periodYear: { tenantId: req.user.tenantId, employeeId: employee.id, periodMonth, periodYear },
          },
          create: {
            tenantId: req.user.tenantId,
            employeeId: employee.id, periodMonth, periodYear,
            baseSalary, overtimeHours, ...calc, status: 'PROCESSED', processedAt: new Date(),
          } as any,
          update: {
            baseSalary, overtimeHours, ...calc, status: 'PROCESSED', processedAt: new Date(),
          } as any,
        });
      });
      const chunkResults = await prisma.$transaction(operations);
      results.push(...chunkResults);
    }

    res.json({
      message:  `Payroll processed for ${results.length} employees`,
      count:    results.length,
      totalNet: results.reduce((s, r) => s + Number(r.netPay), 0),
    });
  } catch (error) {
    console.error('[Payroll Process Error]:', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to process payroll' });
  }
});

// ── Update individual status ──────────────────────────────────────────────────
router.patch('/:id/status', requirePermissionOrAdmin('action:payroll:edit'), validate(updatePayrollStatusSchema), async (req: Request, res: Response) => {
  try {
    const { status } = req.body;

    const existing = await prisma.payroll.findFirst({ where: { id: String(req.params.id) } });
    if (!existing) return res.status(404).json({ error: 'Payroll record not found' });

    const allowed = ALLOWED_STATUS_TRANSITIONS[existing.status] ?? [];
    if (!allowed.includes(status)) {
      return res.status(400).json({
        error:         `Invalid status transition: cannot move from ${existing.status} to ${status}.`,
        currentStatus: existing.status,
        allowedNext:   allowed,
      });
    }

    const record = await prisma.payroll.update({
      where: { id: String(req.params.id) } as any,
      data: {
        status,
        processedAt: status === 'PROCESSED' ? new Date() : undefined,
      },
      include: { employee: true },
    });
    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update payroll status' });
  }
});

// ── Update specific payroll fields (manual adjustment) ────────────────────────
router.put('/:id', requirePermissionOrAdmin('action:payroll:edit'), validate(updatePayrollSchema), async (req: Request, res: Response) => {
  try {
    const { overtimeHours, nightShiftDays, otherAllowances, otherDeductions, notes } = req.body;

    const existing = await prisma.payroll.findFirst({
      where: { id: String(req.params.id) },
      include: { employee: { include: { department: true } } },
    });
    if (!existing) return res.status(404).json({ error: 'Record not found' });

    const baseSalary       = Number(existing.baseSalary);
    const includeHazardPay = departmentGetsHazardPay((existing.employee as any).department.name);

    // Re-query attendance late minutes for the same period so a manual
    // recalculation always reflects the latest attendance data.
    const periodStart = new Date(existing.periodYear, existing.periodMonth - 1, 1);
    const periodEnd   = new Date(existing.periodYear, existing.periodMonth, 0);
    const lateRecords = await prisma.attendance.findMany({
      where: { employeeId: existing.employeeId, date: { gte: periodStart, lte: periodEnd } },
      select: { lateMinutes: true, date: true },
    });
    const totalLateMinutes = lateRecords.reduce((s, a) => s + (a.lateMinutes ?? 0), 0);
    const uniqueAttendanceDays = new Set(
      lateRecords.map(a => a.date.toISOString().split('T')[0])
    ).size;

    const calc = calculatePayroll({
      baseSalary,
      overtimeHours:    overtimeHours   !== undefined ? parseFloat(overtimeHours)   : Number(existing.overtimeHours),
      nightShiftDays:   nightShiftDays  !== undefined ? parseInt(nightShiftDays)    : 0,
      includeHazardPay,
      otherAllowances:  otherAllowances !== undefined ? parseFloat(otherAllowances) : Number(existing.otherAllowances),
      otherDeductions:  otherDeductions !== undefined ? parseFloat(otherDeductions) : Number(existing.otherDeductions),
      totalLateMinutes,
      periodMonth: existing.periodMonth,
      periodYear: existing.periodYear,
      uniqueAttendanceDays,
    });

    // When nightShiftDays is omitted, preserve the existing allowance rather than
    // letting the 0-default silently erase it. Adjust grossPay/netPay by the delta.
    if (nightShiftDays === undefined) {
      const delta = Number(existing.nightShiftAllowance) - Number(calc.nightShiftAllowance);
      (calc as any).nightShiftAllowance = existing.nightShiftAllowance;
      (calc as any).grossPay = Number((calc as any).grossPay) + delta;
      (calc as any).netPay   = Number((calc as any).netPay)   + delta;
    }

    const updateData: any = {
      ...calc,
      status: 'READY',
    };
    if (overtimeHours   !== undefined) updateData.overtimeHours   = parseFloat(overtimeHours);
    if (notes           !== undefined) updateData.notes           = notes;

    const record = await prisma.payroll.update({
      where: { id: String(req.params.id) },
      data:  updateData,
      include: { employee: { include: { department: true } } },
    });

    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update payroll' });
  }
});

export default router;
