/**
 * Server-side authoritative mapping of permissions and page-keys to
 * their parent feature module.  Must be kept in sync with the frontend
 * copy at src/config/featurePermissions.ts.
 *
 * A `null` value = system-level item, always available regardless of
 * which modules the tenant has subscribed.
 *
 * ── Key format evolution ─────────────────────────────────────────────────────
 * Gen 1 (group keys)  : 'staff', 'attendance', 'leave'
 * Gen 2 (hyphen keys) : 'roster', 'leave-dashboard', 'attendance-automation'
 * Gen 3 (current)     : 'staff_add', 'staff_list', 'attendance_log',
 *                        'attendance_auto', 'schedules', 'leave_dashboard',
 *                        'leave_requests', 'personal_details', 'access_control'
 *
 * filterAllowedPermissions / filterAllowedPages normalise the enabledFeatures
 * list before matching so all three generations are handled transparently.
 */

export const PERMISSION_FEATURE_MAP: Record<string, string | null> = {
  'dashboard:view':              'dashboard',
  // Staff
  'staff:view':                  'staff_list',
  'staff:create':                'staff_add',
  'staff:edit':                  'staff_list',
  'staff:delete':                'staff_list',
  // Departments / Recruitment / Compliance / Org / Performance
  'departments:view':            'departments',
  'departments:manage':          'departments',
  'recruitment:view':            'recruitment',
  'recruitment:manage':          'recruitment',
  'compliance:view':             'compliance',
  'compliance:manage':           'compliance',
  'orgchart:view':               'orgchart',
  'performance:view':            'performance',
  'performance:manage':          'performance',
  // Announcements / Accounting / Reports
  'announcements:view':          'announcements',
  'announcements:create':        'announcements',
  'announcements:delete':        'announcements',
  'accounting:view':             'accounting',
  'reports:view':                'reports',
  // Attendance (individual Gen-3 keys)
  'shifts:view':                 'shifts',
  'shifts:manage':               'shifts',
  'attendance:view':             'attendance_log',
  'attendance:manage':           'attendance_log',
  'roster:view':                 'schedules',
  // Leave (individual Gen-3 keys)
  'leave:view':                  'leave_dashboard',
  'leave:request':               'leave_requests',
  'leave:approve':               'leave_dashboard',
  // Payroll
  'payroll:view':                'payroll',
  'payroll:manage':              'payroll',
  // System — always available
  'access-control:manage':       null,
  'roles:manage':                null };

export const PAGE_FEATURE_MAP: Record<string, string | null> = {
  // ── Always available ───────────────────────────────────────────────────────
  'profile':             null,
  'settings':            null,
  'permissions':         null,
  'access-control':      null,
  'biometric':           null,

  // ── Gated by feature key ──────────────────────────────────────────────────
  'dashboard':               'dashboard',
  // Staff — both sub-pages share the list pageKey
  'staff':                   'staff_list',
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
  'leave-analytics':         'leave_dashboard',
  // Payroll
  'payroll':                 'payroll',
  'payroll-adjustments':     'payroll',
  'fleet':                   'fleet',
  'school-transport':        'school-transport' };

// ── Internal helpers ──────────────────────────────────────────────────────────

/**
 * Normalise any mix of Gen-1 / Gen-2 / Gen-3 feature keys into the current
 * underscore-format Set so all filtering logic works against a single format.
 */
function normaliseFeatureKeys(features: string[]): Set<string> {
  const s = new Set(features);

  // Gen-1 group key expansion (only when no individual sub-keys present)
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

  // Gen-2 hyphen → underscore rename
  const RENAME: Record<string, string> = {
    'roster':                'schedules',
    'leave-dashboard':       'leave_dashboard',
    'attendance-automation': 'attendance_auto',
    'access-control':        'access_control',
    'profile':               'personal_details' };
  Object.entries(RENAME).forEach(([old, next]) => {
    if (s.has(old)) s.add(next);
  });

  return s;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Returns the subset of `requestedPerms` allowed by the tenant's enabled
 * features.  Permissions mapped to `null` are always allowed.
 * If `enabledFeatures` is empty, ALL permissions are allowed (unset tenant).
 */
export function filterAllowedPermissions(
  requestedPerms: string[],
  enabledFeatures: string[],
): string[] {
  // No features configured yet → allow everything (backward compat)
  if (!enabledFeatures.length) return requestedPerms;

  const featureSet = normaliseFeatureKeys(enabledFeatures);
  return requestedPerms.filter(p => {
    const feature = PERMISSION_FEATURE_MAP[p];
    return feature === null || feature === undefined || featureSet.has(feature);
  });
}

/**
 * Returns the subset of `requestedPages` allowed by the tenant's enabled
 * features.  Pages mapped to `null` are always allowed.
 * If `enabledFeatures` is empty, ALL pages are allowed (unset tenant).
 */
export function filterAllowedPages(
  requestedPages: string[],
  enabledFeatures: string[],
): string[] {
  // No features configured yet → allow everything (backward compat)
  if (!enabledFeatures.length) return requestedPages;

  const featureSet = normaliseFeatureKeys(enabledFeatures);
  return requestedPages.filter(p => {
    const feature = PAGE_FEATURE_MAP[p];
    return feature === null || feature === undefined || featureSet.has(feature);
  });
}
