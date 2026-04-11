/**
 * Authoritative mapping of role-permissions and page-keys to their
 * parent feature module. A `null` value means the permission/page is a
 * system-level item that is always available regardless of subscribed modules.
 *
 * Keep this in sync with:
 *   - AVAILABLE_PERMISSIONS in server/src/routes/roles.ts
 *   - PAGE_REGISTRY in src/config/pages.ts
 *   - featureKey tags on sidebar menu items in src/components/Sidebar.tsx
 *
 * ── Per-page feature keys (17 granular keys) ─────────────────────────────
 * Each sidebar item now has its own individual featureKey so Super Admin has
 * absolute micro-control over which pages a tenant's users can access.
 *
 * Backward-compat aliases (stored in old tenant enabledFeatures):
 *   'attendance' → implies shifts, attendance, attendance-automation, roster
 *   'leave'      → implies leave-dashboard, leave
 * These are handled in Sidebar.tsx's LEGACY_ALIASES map.
 */

export const PERMISSION_FEATURE_MAP: Record<string, string | null> = {
  'dashboard:view':              'dashboard',
  'staff:view':                  'staff',
  'staff:create':                'staff',
  'staff:edit':                  'staff',
  'staff:delete':                'staff',
  'departments:view':            'departments',
  'departments:manage':          'departments',
  'recruitment:view':            'recruitment',
  'recruitment:manage':          'recruitment',
  'compliance:view':             'compliance',
  'compliance:manage':           'compliance',
  'orgchart:view':               'orgchart',
  'performance:view':            'performance',
  'performance:manage':          'performance',
  'announcements:view':          'announcements',
  'announcements:create':        'announcements',
  'announcements:delete':        'announcements',
  'accounting:view':             'accounting',
  'reports:view':                'reports',
  // Attendance split into individual page-level keys
  'shifts:view':                 'shifts',
  'shifts:manage':               'shifts',
  'attendance:view':             'attendance',
  'attendance:manage':           'attendance',
  'roster:view':                 'roster',
  // Leave split into individual page-level keys
  'leave:view':                  'leave-dashboard',
  'leave:request':               'leave',
  'leave:approve':               'leave-dashboard',
  // Payroll
  'payroll:view':                'payroll',
  'payroll:manage':              'payroll',
  // System-level (always available, not gated by module)
  'access-control:manage':       null,
  'roles:manage':                null,
};

export const PAGE_FEATURE_MAP: Record<string, string | null> = {
  // ── Always visible (system pages) ───────────────────────────────────────
  'profile':                 null,
  'settings':                null,
  'permissions':             null,
  'access-control':          null,
  // ── Gated by individual module key ──────────────────────────────────────
  'dashboard':               'dashboard',
  'staff':                   'staff',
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
  'attendance':              'attendance',
  'attendance-automation':   'attendance-automation',
  'roster':                  'roster',
  // Leave (2 individual keys)
  'leave-dashboard':         'leave-dashboard',
  'leave':                   'leave',
  // payroll/adjustments share the payroll module key
  'payroll':                 'payroll',
  'payroll-adjustments':     'payroll',
};

/**
 * Given a list of enabled feature keys, return the set of permissions
 * that are allowed. Permissions with `null` feature are always included.
 *
 * Also handles legacy group keys: a tenant with 'attendance' in their
 * enabledFeatures implicitly gets all four attendance sub-keys;
 * similarly 'leave' implies both 'leave-dashboard' and 'leave'.
 */
export function getAllowedPermissions(enabledFeatures: string[]): Set<string> {
  const expanded = expandLegacyKeys(enabledFeatures);
  return new Set(
    Object.entries(PERMISSION_FEATURE_MAP)
      .filter(([, feature]) => feature === null || expanded.has(feature))
      .map(([perm]) => perm)
  );
}

/**
 * Given a list of enabled feature keys, return the set of page keys
 * that are allowed. Pages with `null` feature are always included.
 */
export function getAllowedPages(enabledFeatures: string[]): Set<string> {
  const expanded = expandLegacyKeys(enabledFeatures);
  return new Set(
    Object.entries(PAGE_FEATURE_MAP)
      .filter(([, feature]) => feature === null || expanded.has(feature))
      .map(([page]) => page)
  );
}

/**
 * Expand legacy group keys into their individual sub-keys so existing
 * tenants whose enabledFeatures was saved before the per-page split
 * continue to work correctly.
 */
function expandLegacyKeys(features: string[]): Set<string> {
  const set = new Set(features);
  if (set.has('attendance')) {
    set.add('shifts');
    set.add('attendance-automation');
    set.add('roster');
  }
  if (set.has('leave')) {
    set.add('leave-dashboard');
  }
  return set;
}
