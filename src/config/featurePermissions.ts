/**
 * Authoritative mapping of role-permissions and page-keys to their
 * parent feature module.  A `null` value means the item is always
 * available regardless of which modules are subscribed.
 *
 * ── Key format (Gen 3, current) ─────────────────────────────────────────────
 * All feature keys use underscore_format to avoid ambiguity with the legacy
 * hyphen keys that were used in Gen 2.  The Sidebar and SuperAdminDashboard
 * normalise older formats at runtime so existing tenant data never breaks.
 *
 *   Gen 1 (group keys)  : 'staff', 'attendance', 'leave'
 *   Gen 2 (hyphen keys) : 'roster', 'leave-dashboard', 'attendance-automation'
 *   Gen 3 (current)     : 'staff_add', 'staff_list', 'attendance_log',
 *                          'attendance_auto', 'schedules', 'leave_dashboard',
 *                          'leave_requests', 'personal_details', 'access_control'
 *
 * Keep in sync with:
 *   - MODULE_GROUPS  in src/pages/SuperAdminDashboard.tsx
 *   - featureKey tags in src/components/Sidebar.tsx
 *   - AVAILABLE_PERMISSIONS in server/src/routes/roles.ts
 */

export const PERMISSION_FEATURE_MAP: Record<string, string | null> = {
  'dashboard:view':              'dashboard',
  // Staff
  'staff:view':                  'staff_list',
  'staff:create':                'staff_add',
  'staff:edit':                  'staff_list',
  'staff:delete':                'staff_list',
  // Departments
  'departments:view':            'departments',
  'departments:manage':          'departments',
  // Recruitment
  'recruitment:view':            'recruitment',
  'recruitment:manage':          'recruitment',
  // Compliance
  'compliance:view':             'compliance',
  'compliance:manage':           'compliance',
  // Org chart / Performance / Announcements / Accounting / Reports
  'orgchart:view':               'orgchart',
  'performance:view':            'performance',
  'performance:manage':          'performance',
  'announcements:view':          'announcements',
  'announcements:create':        'announcements',
  'announcements:delete':        'announcements',
  'accounting:view':             'accounting',
  'reports:view':                'reports',
  // Attendance (individual keys)
  'shifts:view':                 'shifts',
  'shifts:manage':               'shifts',
  'attendance:view':             'attendance_log',
  'attendance:manage':           'attendance_log',
  'roster:view':                 'schedules',
  // Leave (individual keys)
  'leave:view':                  'leave_dashboard',
  'leave:request':               'leave_requests',
  'leave:approve':               'leave_dashboard',
  // Payroll
  'payroll:view':                'payroll',
  'payroll:manage':              'payroll',
  // System — always available
  'access-control:manage':       null,
  'roles:manage':                null,
};

export const PAGE_FEATURE_MAP: Record<string, string | null> = {
  // ── Always visible (system pages) ───────────────────────────────────────
  'profile':             null,   // legacy pageKey, now controlled by personal_details
  'settings':            null,   // legacy — featureKey 'settings' controls sidebar item
  'permissions':         null,
  'access-control':      null,
  'biometric':           null,

  // ── Gated by individual module key ──────────────────────────────────────
  'dashboard':               'dashboard',
  // Staff
  'staff':                   'staff_list',   // both add+list share this pageKey
  // HR modules
  'departments':             'departments',
  'recruitment':             'recruitment',
  'compliance':              'compliance',
  'orgchart':                'orgchart',
  'performance':             'performance',
  'announcements':           'announcements',
  'reports':                 'reports',
  'accounting':              'accounting',
  // Attendance (4 individual keys)
  'shifts':                  'shifts',
  'attendance':              'attendance_log',
  'attendance-automation':   'attendance_auto',
  'roster':                  'schedules',
  // Leave (2 individual keys)
  'leave-dashboard':         'leave_dashboard',
  'leave':                   'leave_requests',
  // Payroll
  'payroll':                 'payroll',
  'payroll-adjustments':     'payroll',
  'fleet':                   'fleet',
  'school-transport':        'school-transport',
};

/**
 * Given a list of enabled feature keys (any generation), return the set of
 * permissions that are allowed.  Permissions with `null` feature are always
 * included.
 */
export function getAllowedPermissions(enabledFeatures: string[]): Set<string> {
  const expanded = normaliseFeatureKeys(enabledFeatures);
  return new Set(
    Object.entries(PERMISSION_FEATURE_MAP)
      .filter(([, feature]) => feature === null || expanded.has(feature))
      .map(([perm]) => perm)
  );
}

/**
 * Given a list of enabled feature keys (any generation), return the set of
 * page keys that are allowed.  Pages with `null` feature are always included.
 */
export function getAllowedPages(enabledFeatures: string[]): Set<string> {
  const expanded = normaliseFeatureKeys(enabledFeatures);
  return new Set(
    Object.entries(PAGE_FEATURE_MAP)
      .filter(([, feature]) => feature === null || expanded.has(feature))
      .map(([page]) => page)
  );
}

/**
 * Normalise any mix of Gen-1/Gen-2/Gen-3 feature keys into the current
 * underscore-format set so filtering logic only needs to check one format.
 */
export function normaliseFeatureKeys(features: string[]): Set<string> {
  const s = new Set(features);

  // Gen-1 group key expansion (only when no individual sub-keys exist)
  if (s.has('staff') && !s.has('staff_add') && !s.has('staff_list')) {
    s.add('staff_add'); s.add('staff_list');
  }
  if (s.has('attendance') &&
      !s.has('attendance_log') && !s.has('shifts') &&
      !s.has('schedules')     && !s.has('attendance_auto')) {
    s.add('shifts'); s.add('attendance_log');
    s.add('attendance_auto'); s.add('schedules');
  }
  if (s.has('leave') && !s.has('leave_dashboard') && !s.has('leave_requests')) {
    s.add('leave_dashboard'); s.add('leave_requests');
  }

  // Gen-2 hyphen → underscore renaming
  const RENAME: Record<string, string> = {
    'roster':                'schedules',
    'leave-dashboard':       'leave_dashboard',
    'attendance-automation': 'attendance_auto',
    'access-control':        'access_control',
    'profile':               'personal_details',
  };
  Object.entries(RENAME).forEach(([old, next]) => {
    if (s.has(old)) s.add(next);
  });

  return s;
}
