import { UserRole } from '../types';

export interface PageEntry {
  key: string;
  labelKu: string;
  paths: string[];
  roles: UserRole[];
  group: string;
}

export const PAGE_REGISTRY: PageEntry[] = [
  // ── گشتی ──────────────────────────────────────────────────────────────────
  {
    key: 'dashboard',
    labelKu: 'داشبۆرد',
    paths: ['/'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF, UserRole.ACCOUNTING],
    group: 'گشتی',
  },
  {
    key: 'profile',
    labelKu: 'پرۆفایلی کەسی',
    paths: ['/profile'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
    group: 'گشتی',
  },
  {
    key: 'announcements',
    labelKu: 'ئاگادارییەکان',
    paths: ['/announcements'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF, UserRole.ACCOUNTING],
    group: 'گشتی',
  },

  // ── چاودێری کارمەندان ───────────────────────────────────────────────────
  {
    key: 'staff',
    labelKu: 'لیستی کارمەندان',
    paths: ['/staff', '/staff/add'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
    group: 'چاودێری کارمەندان',
  },
  {
    key: 'departments',
    labelKu: 'بەشەکان',
    paths: ['/departments'],
    roles: [UserRole.SUPER_ADMIN],
    group: 'چاودێری کارمەندان',
  },
  {
    key: 'recruitment',
    labelKu: 'دامەزراندنی کارمەند',
    paths: ['/recruitment'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
    group: 'چاودێری کارمەندان',
  },
  {
    key: 'compliance',
    labelKu: 'مەرجەکان و مۆڵەتنامەکان',
    paths: ['/compliance'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD],
    group: 'چاودێری کارمەندان',
  },
  {
    key: 'orgchart',
    labelKu: 'چارتی ئۆرگانی',
    paths: ['/org-chart'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD],
    group: 'چاودێری کارمەندان',
  },
  {
    key: 'performance',
    labelKu: 'ئەنجام و کاراییەکان',
    paths: ['/performance'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
    group: 'چاودێری کارمەندان',
  },

  // ── کارپێکردنەکان ────────────────────────────────────────────────────────
  {
    key: 'attendance',
    labelKu: 'ئامادەبوون و دەوام',
    paths: ['/attendance'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
    group: 'کارپێکردنەکان',
  },
  {
    key: 'attendance-automation',
    labelKu: 'ئۆتۆماسیۆنی ئامادەبوون',
    paths: ['/attendance/automation'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
    group: 'کارپێکردنەکان',
  },
  {
    key: 'biometric',
    labelKu: 'ئامێرەکانی پەنجەمۆر',
    paths: ['/biometric', '/biometric-history'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
    group: 'کارپێکردنەکان',
  },
  {
    key: 'shifts',
    labelKu: 'بەڕێوەبردنی شەفتەکان',
    paths: ['/shifts'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD],
    group: 'کارپێکردنەکان',
  },
  {
    key: 'fleet',
    labelKu: 'بەڕێوەبردنی ئۆتۆمبێلەکان',
    paths: ['/fleet'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
    group: 'کارپێکردنەکان',
  },
  {
    key: 'school-transport',
    labelKu: 'پاسی مەکتەب',
    paths: ['/school-transport'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
    group: 'کارپێکردنەکان',
  },
  {
    key: 'students',
    labelKu: 'خوێندکاران و قستەکان',
    paths: ['/students'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.ACCOUNTING],
    group: 'کارپێکردنەکان',
  },
  {
    key: 'student_attendance',
    labelKu: 'ئامادەبوونی خوێندکاران',
    paths: ['/student-attendance'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.ACCOUNTING],
    group: 'کارپێکردنەکان',
  },
  {
    key: 'shift-swaps',
    labelKu: 'گۆڕینەوەی شفتەکان',
    paths: ['/shift-swaps'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
    group: 'کارپێکردنەکان',
  },
  {
    key: 'inventory',
    labelKu: 'جەرد و کۆگا',
    paths: ['/inventory'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER], // By default admins only, but can be granted
    group: 'کارپێکردنەکان',
  },
  {
    key: 'roster',
    labelKu: 'خشتەی شەفتەکان',
    paths: ['/roster'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
    group: 'کارپێکردنەکان',
  },

  // ── مۆڵەتەکان ────────────────────────────────────────────────────────────
  {
    key: 'leave',
    labelKu: 'داواکارییەکانی مۆڵەت',
    paths: ['/leave'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
    group: 'مۆڵەتەکان',
  },
  {
    key: 'leave-dashboard',
    labelKu: 'داشبۆردی مۆڵەتەکان',
    paths: ['/leave-dashboard'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
    group: 'مۆڵەتەکان',
  },
  {
    key: 'leave-analytics',
    labelKu: 'شیکاری مۆڵەتەکان',
    paths: ['/leave-analytics'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD],
    group: 'مۆڵەتەکان',
  },

  // ── دارایی ────────────────────────────────────────────────────────────────
  {
    key: 'payroll',
    labelKu: 'مووچە و ژمێریاری',
    paths: ['/payroll'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.STAFF, UserRole.ACCOUNTING],
    group: 'دارایی',
  },
  {
    key: 'overtime',
    labelKu: 'زیادەکاری (Overtime)',
    paths: ['/overtime'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD],
    group: 'دارایی',
  },
  {
    key: 'payroll-adjustments',
    labelKu: 'گۆڕانکاری مووچەکان',
    paths: ['/payroll/adjustments'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
    group: 'دارایی',
  },
  {
    key: 'accounting',
    labelKu: 'سەنتەری ژمێرداری',
    paths: ['/accounting-messages'],
    roles: [UserRole.SUPER_ADMIN, UserRole.ACCOUNTING],
    group: 'دارایی',
  },

  // ── ئامار و ڕاپۆرت ────────────────────────────────────────────────────────
  {
    key: 'reports',
    labelKu: 'ڕاپۆرتەکان و شیکاری',
    paths: ['/reports', '/reports/daily-punches'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
    group: 'ئامار و ڕاپۆرت',
  },

  // ── سیستەم ───────────────────────────────────────────────────────────────
  {
    key: 'settings',
    labelKu: 'ڕێکخستنەکان',
    paths: ['/settings'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF],
    group: 'سیستەم',
  },
  {
    key: 'print-settings',
    labelKu: 'ڕێکخستنی چاپکردن',
    paths: ['/settings/print'],
    roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER],
    group: 'سیستەم',
  },
  {
    key: 'user-management',
    labelKu: 'بەڕێوەبردنی بەکارهێنەران',
    paths: ['/user-management'],
    roles: [UserRole.SUPER_ADMIN],
    group: 'سیستەم',
  },
  {
    key: 'system-backup',
    labelKu: 'باکئەپ و پاراستن',
    paths: ['/system-backup'],
    roles: [UserRole.SUPER_ADMIN],
    group: 'سیستەم',
  },
  {
    key: 'audit-logs',
    labelKu: 'تۆماری چالاکی',
    paths: ['/audit-logs'],
    roles: [UserRole.SUPER_ADMIN],
    group: 'سیستەم',
  },
  {
    key: 'project-sites',
    labelKu: 'شوێنەکانی پرۆژە',
    paths: ['/project-sites'],
    roles: [UserRole.SUPER_ADMIN],
    group: 'کارپێکردنەکان',
  },
];

export const PAGE_GROUPS = Array.from(new Set(PAGE_REGISTRY.map(p => p.group)));

export function getDefaultPagesForRole(role: UserRole): string[] {
  return PAGE_REGISTRY.filter(p => p.roles.includes(role)).map(p => p.key);
}

export function hasPageAccess(
  allowedPages: string[] | undefined | null,
  role: UserRole,
  pageKey: string,
): boolean {
  if (role === UserRole.SUPER_ADMIN) return true;

  // Normalise to lowercase so PascalCase keys saved by the Permissions UI
  // ("Dashboard", "StaffDirectory", "Attendance") match the PAGE_REGISTRY
  // lowercase keys ("dashboard", "staff", "attendance") and vice-versa.
  const normalizedPageKey = pageKey.toLowerCase();

  if (!allowedPages || !Array.isArray(allowedPages) || allowedPages.length === 0) {
    // No per-employee overrides saved → fall back to the role's default pages.
    return PAGE_REGISTRY
      .filter(p => p.roles && Array.isArray(p.roles) && p.roles.includes(role))
      .some(p => p.key.toLowerCase() === normalizedPageKey);
  }

  // Per-employee override list exists → check it (case-insensitively).
  return allowedPages.some(p => p.toLowerCase() === normalizedPageKey);
}
