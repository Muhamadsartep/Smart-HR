import { Router, Request, Response } from 'express';
import { createTenantPrisma } from '../lib/prismaWithTenant.js';

const router = Router();

router.get('/hr', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const [employees, departments] = await Promise.all([
      db.employee.findMany({
        include: { department: { select: { name: true } } },
        orderBy: { firstName: 'asc' },
      }),
      db.department.findMany({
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

router.get('/payroll', async (req: Request, res: Response) => {
  try {
    const db = createTenantPrisma(req.user.tenantId);
    const { month, year } = req.query;
    const now = new Date();
    const m = month ? parseInt(month as string) : now.getMonth() + 1;
    const y = year  ? parseInt(year  as string) : now.getFullYear();

    const records = await db.payroll.findMany({
      where: { periodMonth: m, periodYear: y },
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

export default router;
