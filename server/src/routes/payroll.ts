import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant';
import { calculatePayroll, departmentGetsHazardPay } from '../businessLogic';
import { requireAdmin } from '../middleware/rbac';
import { validate } from '../middleware/validate';
import { auditMiddleware } from '../middleware/audit';
import {
  calculatePayrollSchema, processAllPayrollSchema, updatePayrollStatusSchema,
} from '../schemas';

const router = Router();

// Audit every payroll mutation (CREATE / UPDATE / DELETE).
router.use(auditMiddleware('Payroll'));

// ── GET payroll records ───────────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { month, year, department, status, employeeId } = req.query;
    const now = new Date();

    const where: any = {
      periodMonth: month ? parseInt(month as string) : now.getMonth() + 1,
      periodYear:  year  ? parseInt(year  as string) : now.getFullYear(),
    };
    if (employeeId) where.employeeId = employeeId as string;
    if (status)     where.status     = status as string;
    if (department) where.employee   = { departmentId: department as string };

    // IDOR / least-privilege: non-admins may only ever see their OWN payroll rows,
    // regardless of any filter the client supplied.
    {
      const u = req.user;
      const role = (u.roleName || '').toUpperCase();
      const isAdmin = u.isTenantAdmin || u.isPlatformAdmin
        || role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'TENANT_ADMIN';
      if (!isAdmin) where.employeeId = u.id;
    }

    const records = await db.payroll.findMany({
      where,
      select: {
        id: true, periodMonth: true, periodYear: true, baseSalary: true,
        overtimeHours: true, grossPay: true, netPay: true,
        taxDeduction: true, insuranceDeduction: true, otherDeductions: true,
        otherAllowances: true, overtimePay: true, nightShiftAllowance: true,
        hazardAllowance: true, status: true, processedAt: true, notes: true,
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
    });

    const totalBase       = records.reduce((s, r) => s + Number(r.baseSalary), 0);
    const totalGross      = records.reduce((s, r) => s + Number(r.grossPay), 0);
    const totalNet        = records.reduce((s, r) => s + Number(r.netPay), 0);
    const totalDeductions = records.reduce((s, r) =>
      s + Number(r.taxDeduction) + Number(r.insuranceDeduction) + Number(r.otherDeductions), 0);

    res.json({ records, summary: { totalBase, totalGross, totalNet, totalDeductions, count: records.length } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch payroll' });
  }
});

// ── GET single payroll record (IDOR-protected) ────────────────────────────────
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const record = await db.payroll.findFirst({
      where: { id: req.params.id },
      include: { employee: { include: { department: true } } },
    });
    if (!record) return res.status(404).json({ error: 'Payroll record not found' });

    // IDOR guard: non-admins may only read their OWN payslips.
    const u = req.user;
    const role = (u.roleName || '').toUpperCase();
    const isAdmin = u.isTenantAdmin || u.isPlatformAdmin
      || role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'TENANT_ADMIN';
    if (!isAdmin && record.employeeId !== u.id) {
      return res.status(403).json({ error: 'Forbidden: you may only access your own payslip.' });
    }

    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch payroll record' });
  }
});

// ── POST calculate payroll for a specific employee-month ──────────────────────
router.post('/calculate', requireAdmin, validate(calculatePayrollSchema), async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const {
      employeeId, month, year,
      overtimeHours = 0, nightShiftDays = 0,
      otherAllowances = 0, otherDeductions = 0,
    } = req.body;

    if (!employeeId) return res.status(400).json({ error: 'employeeId required' });

    const now = new Date();
    const periodMonth = month || now.getMonth() + 1;
    const periodYear  = year  || now.getFullYear();

    const employee = await db.employee.findFirst({
      where: { id: employeeId },
      include: { department: true },
    });
    if (!employee) return res.status(404).json({ error: 'Employee not found' });

    const baseSalary      = Number(employee.baseSalary);
    const includeHazardPay = departmentGetsHazardPay((employee.department as any).name);

    const calc = calculatePayroll({
      baseSalary,
      overtimeHours:  parseFloat(overtimeHours),
      nightShiftDays: parseInt(nightShiftDays),
      includeHazardPay,
      otherAllowances: parseFloat(otherAllowances),
      otherDeductions: parseFloat(otherDeductions),
    });

    const payroll = await db.payroll.upsert({
      where: {
        tenantId_employeeId_periodMonth_periodYear: {
          tenantId: req.user.tenantId, employeeId, periodMonth, periodYear,
        },
      },
      create: {
        employeeId, periodMonth, periodYear,
        baseSalary, overtimeHours: parseFloat(overtimeHours),
        ...calc, status: 'READY',
      },
      update: {
        baseSalary, overtimeHours: parseFloat(overtimeHours),
        ...calc, status: 'READY', processedAt: null,
      },
      include: { employee: { include: { department: true } } },
    });

    res.status(201).json({ message: 'Payroll calculated successfully', payroll });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to calculate payroll' });
  }
});

// ── POST process payroll for all active employees (bulk) ──────────────────────
router.post('/process-all', requireAdmin, validate(processAllPayrollSchema), async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { month, year } = req.body;
    const now = new Date();
    const periodMonth = month || now.getMonth() + 1;
    const periodYear  = year  || now.getFullYear();

    const startDate = new Date(periodYear, periodMonth - 1, 1);
    const endDate   = new Date(periodYear, periodMonth, 0);

    const [employees, allAttendance] = await Promise.all([
      db.employee.findMany({
        where: { status: 'ACTIVE' },
        select: {
          id: true, baseSalary: true,
          department: { select: { name: true } },
        },
      }),
      db.attendance.findMany({
        where: { date: { gte: startDate, lte: endDate } },
        select: { employeeId: true, hoursWorked: true, shiftType: true },
      }),
    ]);

    const attendanceByEmployee = new Map<string, typeof allAttendance>();
    for (const a of allAttendance) {
      const list = attendanceByEmployee.get(a.employeeId) || [];
      list.push(a);
      attendanceByEmployee.set(a.employeeId, list);
    }

    const results = await Promise.all(
      employees.map(async (employee) => {
        const baseSalary       = Number(employee.baseSalary);
        const includeHazardPay = departmentGetsHazardPay((employee.department as any)?.name);
        const attendances      = attendanceByEmployee.get(employee.id) || [];

        const totalHoursWorked = attendances.reduce((s, a) => s + Number(a.hoursWorked || 0), 0);
        const overtimeHours    = Math.max(0, totalHoursWorked - 160);
        const nightShiftDays   = attendances.filter(a => a.shiftType === 'NIGHT').length;

        const calc = calculatePayroll({ baseSalary, overtimeHours, nightShiftDays, includeHazardPay });

        return db.payroll.upsert({
          where: {
            tenantId_employeeId_periodMonth_periodYear: {
              tenantId: req.user.tenantId, employeeId: employee.id, periodMonth, periodYear,
            },
          },
          create: {
            employeeId: employee.id, periodMonth, periodYear,
            baseSalary, overtimeHours, ...calc, status: 'READY',
          },
          update: {
            baseSalary, overtimeHours, ...calc, status: 'READY', processedAt: null,
          },
        });
      })
    );

    res.json({
      message:  `Payroll processed for ${results.length} employees`,
      count:    results.length,
      totalNet: results.reduce((s, r) => s + Number(r.netPay), 0),
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to process payroll' });
  }
});

// ── PATCH update payroll status ───────────────────────────────────────────────
router.patch('/:id/status', requireAdmin, validate(updatePayrollStatusSchema), async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { status } = req.body;
    const record = await db.payroll.update({
      where: { id: req.params.id },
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

// ── PUT update payroll record (manual adjustments) ────────────────────────────
router.put('/:id', requireAdmin, async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { overtimeHours, nightShiftDays, otherAllowances, otherDeductions, notes } = req.body;

    const existing = await db.payroll.findFirst({
      where: { id: req.params.id },
      include: { employee: { include: { department: true } } },
    });
    if (!existing) return res.status(404).json({ error: 'Record not found' });

    const baseSalary       = Number(existing.baseSalary);
    const includeHazardPay = departmentGetsHazardPay((existing.employee as any).department.name);

    const calc = calculatePayroll({
      baseSalary,
      overtimeHours:  overtimeHours  !== undefined ? parseFloat(overtimeHours)  : Number(existing.overtimeHours),
      nightShiftDays: nightShiftDays !== undefined ? parseInt(nightShiftDays)   : 0,
      includeHazardPay,
      otherAllowances: otherAllowances !== undefined ? parseFloat(otherAllowances) : Number(existing.otherAllowances),
      otherDeductions: otherDeductions !== undefined ? parseFloat(otherDeductions) : Number(existing.otherDeductions),
    });

    const record = await db.payroll.update({
      where: { id: req.params.id },
      data: {
        overtimeHours: overtimeHours !== undefined ? parseFloat(overtimeHours) : undefined,
        ...calc, notes, status: 'READY',
      },
      include: { employee: { include: { department: true } } },
    });

    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update payroll' });
  }
});

export default router;
