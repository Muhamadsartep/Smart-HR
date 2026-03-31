import { Router, Request, Response } from 'express';
import prisma from '../prisma';
import { calculatePayroll, departmentGetsHazardPay } from '../businessLogic';

const router = Router();

// GET payroll records
router.get('/', async (req: Request, res: Response) => {
  try {
    const { month, year, department, status, employeeId } = req.query;
    const now = new Date();

    const where: any = {
      periodMonth: month ? parseInt(month as string) : now.getMonth() + 1,
      periodYear: year ? parseInt(year as string) : now.getFullYear(),
    };
    if (employeeId) where.employeeId = employeeId as string;
    if (status) where.status = status as string;
    if (department) {
      where.employee = { departmentId: department as string };
    }

    const records = await prisma.payroll.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true, firstName: true, lastName: true, employeeId: true,
            jobTitle: true, avatar: true,
            department: { select: { id: true, name: true } }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    // Summary totals
    const totalBase = records.reduce((s, r) => s + Number(r.baseSalary), 0);
    const totalGross = records.reduce((s, r) => s + Number(r.grossPay), 0);
    const totalNet = records.reduce((s, r) => s + Number(r.netPay), 0);
    const totalDeductions = records.reduce((s, r) => s + Number(r.taxDeduction) + Number(r.insuranceDeduction) + Number(r.otherDeductions), 0);

    res.json({ records, summary: { totalBase, totalGross, totalNet, totalDeductions, count: records.length } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch payroll' });
  }
});

// GET single payroll record
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const record = await prisma.payroll.findUnique({
      where: { id: req.params.id },
      include: { employee: { include: { department: true } } }
    });
    if (!record) return res.status(404).json({ error: 'Payroll record not found' });
    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch payroll record' });
  }
});

// POST process payroll for a specific employee-month
router.post('/calculate', async (req: Request, res: Response) => {
  try {
    const { employeeId, month, year, overtimeHours = 0, nightShiftDays = 0, otherAllowances = 0, otherDeductions = 0 } = req.body;
    if (!employeeId) return res.status(400).json({ error: 'employeeId required' });

    const now = new Date();
    const periodMonth = month || now.getMonth() + 1;
    const periodYear = year || now.getFullYear();

    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
      include: { department: true }
    });
    if (!employee) return res.status(404).json({ error: 'Employee not found' });

    const baseSalary = Number(employee.baseSalary);
    const includeHazardPay = departmentGetsHazardPay(employee.department.name);

    const calc = calculatePayroll({
      baseSalary,
      overtimeHours: parseFloat(overtimeHours),
      nightShiftDays: parseInt(nightShiftDays),
      includeHazardPay,
      otherAllowances: parseFloat(otherAllowances),
      otherDeductions: parseFloat(otherDeductions),
    });

    const payroll = await prisma.payroll.upsert({
      where: { employeeId_periodMonth_periodYear: { employeeId, periodMonth, periodYear } },
      create: {
        employeeId,
        periodMonth,
        periodYear,
        baseSalary,
        overtimeHours: parseFloat(overtimeHours),
        ...calc,
        status: 'READY',
      },
      update: {
        baseSalary,
        overtimeHours: parseFloat(overtimeHours),
        ...calc,
        status: 'READY',
        processedAt: null,
      },
      include: { employee: { include: { department: true } } }
    });

    res.status(201).json({ message: 'Payroll calculated successfully', payroll });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to calculate payroll' });
  }
});

// POST process payroll for all employees (bulk)
router.post('/process-all', async (req: Request, res: Response) => {
  try {
    const { month, year } = req.body;
    const now = new Date();
    const periodMonth = month || now.getMonth() + 1;
    const periodYear = year || now.getFullYear();

    const employees = await prisma.employee.findMany({
      where: { status: 'ACTIVE' },
      include: { department: true }
    });

    const results = [];
    for (const employee of employees) {
      const baseSalary = Number(employee.baseSalary);
      const includeHazardPay = departmentGetsHazardPay(employee.department.name);

      // Get actual overtime from attendance for the month
      const startDate = new Date(periodYear, periodMonth - 1, 1);
      const endDate = new Date(periodYear, periodMonth, 0);

      const attendances = await prisma.attendance.findMany({
        where: {
          employeeId: employee.id,
          date: { gte: startDate, lte: endDate }
        }
      });

      const totalHoursWorked = attendances.reduce((s, a) => s + Number(a.hoursWorked || 0), 0);
      const expectedMonthlyHours = 160;
      const overtimeHours = Math.max(0, totalHoursWorked - expectedMonthlyHours);
      const nightShiftDays = attendances.filter(a => a.shiftType === 'NIGHT').length;

      const calc = calculatePayroll({
        baseSalary,
        overtimeHours,
        nightShiftDays,
        includeHazardPay,
      });

      const payroll = await prisma.payroll.upsert({
        where: { employeeId_periodMonth_periodYear: { employeeId: employee.id, periodMonth, periodYear } },
        create: {
          employeeId: employee.id,
          periodMonth, periodYear,
          baseSalary,
          overtimeHours,
          ...calc,
          status: 'READY',
        },
        update: {
          baseSalary, overtimeHours, ...calc,
          status: 'READY',
          processedAt: null,
        }
      });

      results.push(payroll);
    }

    res.json({
      message: `Payroll processed for ${results.length} employees`,
      count: results.length,
      totalNet: results.reduce((s, r) => s + Number(r.netPay), 0),
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to process payroll' });
  }
});

// PATCH approve / update payroll status
router.patch('/:id/status', async (req: Request, res: Response) => {
  try {
    const { status } = req.body;
    const record = await prisma.payroll.update({
      where: { id: req.params.id },
      data: {
        status,
        processedAt: status === 'PROCESSED' ? new Date() : undefined,
      },
      include: { employee: true }
    });
    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update payroll status' });
  }
});

// PUT update payroll record (adjustments)
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { overtimeHours, nightShiftDays, otherAllowances, otherDeductions, notes } = req.body;

    const existing = await prisma.payroll.findUnique({
      where: { id: req.params.id },
      include: { employee: { include: { department: true } } }
    });
    if (!existing) return res.status(404).json({ error: 'Record not found' });

    const baseSalary = Number(existing.baseSalary);
    const includeHazardPay = departmentGetsHazardPay(existing.employee.department.name);

    const calc = calculatePayroll({
      baseSalary,
      overtimeHours: overtimeHours !== undefined ? parseFloat(overtimeHours) : Number(existing.overtimeHours),
      nightShiftDays: nightShiftDays !== undefined ? parseInt(nightShiftDays) : 0,
      includeHazardPay,
      otherAllowances: otherAllowances !== undefined ? parseFloat(otherAllowances) : Number(existing.otherAllowances),
      otherDeductions: otherDeductions !== undefined ? parseFloat(otherDeductions) : Number(existing.otherDeductions),
    });

    const record = await prisma.payroll.update({
      where: { id: req.params.id },
      data: {
        overtimeHours: overtimeHours !== undefined ? parseFloat(overtimeHours) : undefined,
        ...calc,
        notes,
        status: 'READY',
      },
      include: { employee: { include: { department: true } } }
    });

    res.json(record);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update payroll' });
  }
});

export default router;
