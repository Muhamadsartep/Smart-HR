import { UserRole } from '../types';

export interface PageEntry {
  key: string;
  labelKu: string;
  paths: string[];
  roles: UserRole[];
}

export const PAGE_REGISTRY: PageEntry[] = [
  {
    key: 'dashboard',
    labelKu: 'داشبۆرد',
    paths: ['/'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF, UserRole.ACCOUNTING],
  },
  {
    key: 'staff',
    labelKu: 'لیستی کارمەندان',
    paths: ['/staff', '/staff/add'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
  },
  {
    key: 'departments',
    labelKu: 'بەشەکان',
    paths: ['/departments'],
    roles: [UserRole.SUPER_ADMIN],
  },
  {
    key: 'recruitment',
    labelKu: 'دامەزراندن',
    paths: ['/recruitment'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
  },
  {
    key: 'compliance',
    labelKu: 'مەرجەکان و مۆڵەتنامەکان',
    paths: ['/compliance'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD],
  },
  {
    key: 'attendance',
    labelKu: 'ئامادەبوون',
    paths: ['/attendance', '/attendance/automation'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
  },
  {
    key: 'shifts',
    labelKu: 'شیفتەکان و خشتەکان',
    paths: ['/shifts', '/roster'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
  },
  {
    key: 'leave',
    labelKu: 'مۆڵەتەکان',
    paths: ['/leave', '/leave-dashboard', '/leave-analytics'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
  },
  {
    key: 'payroll',
    labelKu: 'مووچەکان',
    paths: ['/payroll', '/payroll/adjustments'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.STAFF, UserRole.ACCOUNTING],
  },
  {
    key: 'reports',
    labelKu: 'ڕاپۆرتەکان',
    paths: ['/reports'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
  },
  {
    key: 'orgchart',
    labelKu: 'چارتی ئۆرگانی',
    paths: ['/org-chart'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD],
  },
  {
    key: 'performance',
    labelKu: 'ئەنجامەکان',
    paths: ['/performance'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
  },
  {
    key: 'announcements',
    labelKu: 'ئاگادارییەکان',
    paths: ['/announcements'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF, UserRole.ACCOUNTING],
  },
  {
    key: 'accounting',
    labelKu: 'ژمێرداری',
    paths: ['/accounting-messages'],
    roles: [UserRole.SUPER_ADMIN, UserRole.ACCOUNTING],
  },
  {
    key: 'settings',
    labelKu: 'ڕێکخستنەکان',
    paths: ['/settings'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
  },
  {
    key: 'permissions',
    labelKu: 'دەسەڵاتەکان',
    paths: ['/permissions'],
    roles: [UserRole.SUPER_ADMIN],
  },
  {
    key: 'access-control',
    labelKu: 'کۆنتڕۆڵی دەسترسی',
    paths: ['/access-control'],
    roles: [UserRole.SUPER_ADMIN],
  },
  {
    key: 'profile',
    labelKu: 'پرۆفایل',
    paths: ['/profile'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
  },
];

export function getDefaultPagesForRole(role: UserRole): string[] {
  return PAGE_REGISTRY.filter(p => p.roles.includes(role)).map(p => p.key);
}

export function hasPageAccess(
  allowedPages: string[] | undefined | null,
  role: UserRole,
  pageKey: string,
): boolean {
  if (role === UserRole.SUPER_ADMIN) return true;
  if (!allowedPages || allowedPages.length === 0) {
    return PAGE_REGISTRY.filter(p => p.roles.includes(role)).some(p => p.key === pageKey);
  }
  return allowedPages.includes(pageKey);
}
