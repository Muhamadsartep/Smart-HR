import prisma from '../prisma.js';

export async function snapshotActorFromRequest(req: any) {
  if (!req.user) return 'System';
  return `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim() || 'Admin';
}

export async function snapshotPayrollHistory(periodMonth: number, periodYear: number, createdByName: string) {
  const records = await prisma.payroll.findMany({
    where: { periodMonth, periodYear },
    include: { employee: { include: { department: true } } },
  });

  if (records.length === 0) {
    throw new Error('No payroll records found for this period to snapshot.');
  }

  const toNum = (v: any) => Number(v) || 0;

  const totalNet = records.reduce((sum, r) => sum + toNum(r.netPay), 0);
  const totalBase = records.reduce((sum, r) => sum + toNum(r.baseSalary), 0);
  const totalLatePenalty = records.reduce((sum, r) => sum + toNum(r.latePenalty), 0);
  const totalDeductions = records.reduce((sum, r) => sum + toNum(r.taxDeduction) + toNum(r.insuranceDeduction) + toNum(r.otherDeductions) + toNum(r.absencePenalty) + toNum(r.latePenalty), 0);

  const itemsData = records.map(r => ({
    employeeId: r.employeeId,
    firstName: r.employee.firstName || '',
    lastName: r.employee.lastName || '',
    departmentName: r.employee.department?.name || '-',
    jobTitle: r.employee.jobTitle || 'Staff',
    baseSalary: r.baseSalary,
    absentDays: r.absentDays,
    absencePenalty: r.absencePenalty,
    overtimeHours: r.overtimeHours,
    overtimePay: r.overtimePay,
    nightShiftAllowance: r.nightShiftAllowance,
    hazardAllowance: r.hazardAllowance,
    otherAllowances: r.otherAllowances,
    taxDeduction: r.taxDeduction,
    insuranceDeduction: r.insuranceDeduction,
    otherDeductions: r.otherDeductions,
    latePenalty: r.latePenalty,
    totalLateMinutes: r.totalLateMinutes,
    grossPay: r.grossPay,
    netPay: r.netPay,
    notes: r.notes,
    status: r.status,
  }));

  const history = await prisma.payrollHistory.upsert({
    where: { periodMonth_periodYear: { periodMonth, periodYear } },
    update: {
      status: 'PROCESSED',
      totalNet,
      totalBase,
      totalLatePenalty,
      totalDeductions,
      employeeCount: records.length,
      createdByName,
      items: {
        deleteMany: {},
        create: itemsData,
      }
    },
    create: {
      periodMonth,
      periodYear,
      status: 'PROCESSED',
      totalNet,
      totalBase,
      totalLatePenalty,
      totalDeductions,
      employeeCount: records.length,
      createdByName,
      items: {
        create: itemsData,
      }
    }
  });

  return history;
}
