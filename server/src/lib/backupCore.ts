import prisma from '../prisma.js';

export const TABLES = [
  'departments',
  'roles',
  'employees',
  'attendance',
  'leaves',
  'payroll',
  'bonuses',
  'recurringDeductions',
  'salaryIncreases',
  'shiftTemplates',
  'shifts',
  'shiftSwaps',
  'candidates',
  'documents',
  'announcements',
  'performanceReviews',
  'licenses',
] as const;

export type TableName = typeof TABLES[number];

function getModel(name: TableName): any {
  switch (name) {
    case 'departments':         return (prisma as any).department;
    case 'roles':               return (prisma as any).role;
    case 'employees':           return (prisma as any).employee;
    case 'attendance':          return (prisma as any).attendance;
    case 'leaves':              return (prisma as any).leave;
    case 'payroll':             return (prisma as any).payroll;
    case 'bonuses':             return (prisma as any).bonus;
    case 'recurringDeductions': return (prisma as any).recurringDeduction;
    case 'salaryIncreases':     return (prisma as any).salaryIncrease;
    case 'shiftTemplates':      return (prisma as any).shiftTemplate;
    case 'shifts':              return (prisma as any).shift;
    case 'shiftSwaps':          return (prisma as any).shiftSwap;
    case 'candidates':          return (prisma as any).candidate;
    case 'documents':           return (prisma as any).document;
    case 'announcements':       return (prisma as any).announcement;
    case 'performanceReviews':  return (prisma as any).performanceReview;
    case 'licenses':            return (prisma as any).license;
  }
}

export async function generateBackupPayload(
  tenantId: string,
  exportedBy: string,
): Promise<object> {
  const data: Record<string, unknown[]> = {};

  for (const t of TABLES) {
    data[t] = await getModel(t).findMany({ where: { tenantId } });
  }

  return {
    meta: {
      version: 1,
      tenantId,
      exportedAt: new Date().toISOString(),
      exportedBy,
      counts: Object.fromEntries(TABLES.map(t => [t, (data[t] as unknown[]).length])),
    },
    data,
  };
}

export function modelKeyFor(t: TableName): string {
  switch (t) {
    case 'departments':         return 'department';
    case 'roles':               return 'role';
    case 'employees':           return 'employee';
    case 'attendance':          return 'attendance';
    case 'leaves':              return 'leave';
    case 'payroll':             return 'payroll';
    case 'bonuses':             return 'bonus';
    case 'recurringDeductions': return 'recurringDeduction';
    case 'salaryIncreases':     return 'salaryIncrease';
    case 'shiftTemplates':      return 'shiftTemplate';
    case 'shifts':              return 'shift';
    case 'shiftSwaps':          return 'shiftSwap';
    case 'candidates':          return 'candidate';
    case 'documents':           return 'document';
    case 'announcements':       return 'announcement';
    case 'performanceReviews':  return 'performanceReview';
    case 'licenses':            return 'license';
  }
}
