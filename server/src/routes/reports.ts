import { Router, Request, Response } from 'express';
import prisma from '../prisma.js';
import { requireAdmin, requirePermissionOrAdmin } from '../middleware/rbac.js';

const router = Router();

// Existing HR endpoint
router.get('/hr', requirePermissionOrAdmin('page:reports'), async (req: Request, res: Response) => {
  try {
    const tenantId = req.user.tenantId;
    const [employees, departments] = await Promise.all([
      prisma.employee.findMany({
        where: { tenantId },
        include: { department: { select: { name: true } } },
        orderBy: { firstName: 'asc' },
      }),
      prisma.department.findMany({
        where: { tenantId },
        include: { _count: { select: { employees: true } } },
        orderBy: { name: 'asc' },
      }),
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
        gender:         (e as any).gender ?? null,
      })),
      departments: (departments as any[]).map(d => ({
        name:          d.name,
        code:          d.code,
        employeeCount: d._count.employees,
      })),
      summary: {
        total:    employees.length,
        active:   employees.filter(e => e.status === 'ACTIVE').length,
        onLeave:  employees.filter(e => e.status === 'ON_LEAVE').length,
        fullTime: employees.filter(e => e.employmentType === 'FULL_TIME').length,
        partTime: employees.filter(e => e.employmentType === 'PART_TIME').length,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to generate HR report' });
  }
});

// Existing Payroll endpoint
router.get('/payroll', requirePermissionOrAdmin('page:reports'), async (req: Request, res: Response) => {
  try {
    const tenantId = req.user.tenantId;
    const { month, year } = req.query;
    const now = new Date();
    const m = month ? parseInt(month as string) : now.getMonth() + 1;
    const y = year  ? parseInt(year  as string) : now.getFullYear();

    const records = await prisma.payroll.findMany({
      where: { tenantId, periodMonth: m, periodYear: y },
      include: {
        employee: {
          select: {
            firstName: true, lastName: true, jobTitle: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: [{ employee: { firstName: 'asc' } }],
    });

    const summary = {
      totalGross:     records.reduce((sum, r) => sum + Number(r.grossPay), 0),
      totalNet:       records.reduce((sum, r) => sum + Number(r.netPay), 0),
      totalTax:       records.reduce((sum, r) => sum + Number(r.taxDeduction), 0),
      totalInsurance: records.reduce((sum, r) => sum + Number(r.insuranceDeduction), 0),
      count:          records.length,
    };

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
        status:            r.status,
      })),
      summary,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to generate payroll report' });
  }
});

// New advanced reports endpoint
router.get('/advanced', requirePermissionOrAdmin('page:reports'), async (req: Request, res: Response) => {
  try {
    const tenantId = req.user.tenantId;
    const type = parseInt(req.query.type as string || '10');
    const month = parseInt(req.query.month as string || String(new Date().getMonth() + 1));
    const year = parseInt(req.query.year as string || String(new Date().getFullYear()));
    const departmentId = req.query.departmentId as string | undefined;

    let data: any[] = [];
    let summary: any = {};

    const empFilter = departmentId ? { departmentId } : {};
    const empIds = departmentId ? (await prisma.employee.findMany({ where: { tenantId, departmentId }, select: { id: true } })).map(e => e.id) : null;
    const relFilter = empIds ? { employeeId: { in: empIds } } : {};

    switch (type) {
      case 1: { // Top Deductions
        const records = await prisma.payroll.findMany({
          where: { tenantId, periodMonth: month, periodYear: year, ...relFilter },
          include: { employee: { select: { firstName: true, lastName: true, department: { select: { name: true } } } } },
        });
        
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
            tenantId, 
            date: { gte: new Date(year, month - 1, 1), lt: new Date(year, month, 1) },
            lateMinutes: { gt: 0 },
            ...relFilter
          },
          _sum: { lateMinutes: true },
          orderBy: { _sum: { lateMinutes: 'desc' } },
          take: 50,
        });
        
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
          where: { tenantId, periodMonth: month, periodYear: year, ...relFilter },
          include: { employee: { select: { firstName: true, lastName: true, department: { select: { name: true } } } } },
          orderBy: { otherAllowances: 'desc' },
          take: 50,
        });
        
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
          where: { tenantId, periodMonth: month, periodYear: year, ...relFilter },
          include: { employee: { select: { firstName: true, lastName: true, department: { select: { name: true } } } } },
          orderBy: { netPay: 'desc' },
          take: 50,
        });
        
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
          tenantId, 
          status: 'APPROVED',
          startDate: { gte: new Date(year, month - 1, 1), lt: new Date(year, month, 1) },
          ...relFilter
        };

        const records = await (prisma.leave.groupBy as any)({
          by: ['employeeId'],
          where: whereFilter,
          _sum: { days: true },
          orderBy: { _sum: { days: 'desc' } },
          take: 50,
        });
        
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
          where: { tenantId, periodMonth: month, periodYear: year, ...relFilter },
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
          where: { tenantId, joiningDate: { gte: new Date(year, month - 1, 1), lt: new Date(year, month, 1) }, ...empFilter },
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
          where: { tenantId, status: { not: 'ACTIVE' }, ...empFilter },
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
          where: { tenantId, status: 'ACTIVE', ...empFilter },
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
          where: { tenantId, periodMonth: month, periodYear: year, ...relFilter },
          include: { employee: { select: { firstName: true, lastName: true, department: { select: { name: true } } } } },
          orderBy: { employee: { firstName: 'asc' } }
        });
        
        summary = {
          totalGross: records.reduce((sum, r) => sum + Number(r.grossPay), 0),
          totalNet: records.reduce((sum, r) => sum + Number(r.netPay), 0),
          totalTax: records.reduce((sum, r) => sum + Number(r.taxDeduction), 0),
          totalInsurance: records.reduce((sum, r) => sum + Number(r.insuranceDeduction), 0),
          count: records.length,
        };
        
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

export default router;
