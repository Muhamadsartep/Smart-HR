/**
 * Authoritative mapping of role-permissions and page-keys to their
 * parent feature module. A `null` value means the permission/page is a
 * system-level item that is always available regardless of subscribed modules.
 *
 * Keep this in sync with:
 *   - AVAILABLE_PERMISSIONS in server/src/routes/roles.ts
 *   - PAGE_REGISTRY in src/config/pages.ts
 *   - featureKey tags on sidebar menu items in src/components/Sidebar.tsx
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
  'shifts:view':                 'attendance',
  'shifts:manage':               'attendance',
  'attendance:view':             'attendance',
  'attendance:manage':           'attendance',
  'roster:view':                 'attendance',
  'leave:view':                  'leave',
  'leave:request':               'leave',
  'leave:approve':               'leave',
  'payroll:view':                'payroll',
  'payroll:manage':              'payroll',
  'access-control:manage':       null,
  'roles:manage':                null,
};

export const PAGE_FEATURE_MAP: Record<string, string | null> = {
  'dashboard':               'dashboard',
  'profile':                 null,
  'announcements':           'announcements',
  'staff':                   'staff',
  'departments':             'departments',
  'recruitment':             'recruitment',
  'compliance':              'compliance',
  'orgchart':                'orgchart',
  'performance':             'performance',
  'attendance':              'attendance',
  'attendance-automation':   'attendance',
  'shifts':                  'attendance',
  'roster':                  'attendance',
  'leave':                   'leave',
  'leave-dashboard':         'leave',
  'leave-analytics':         'leave',
  'payroll':                 'payroll',
  'payroll-adjustments':     'payroll',
  'accounting':              'accounting',
  'reports':                 'reports',
  'settings':                null,
  'permissions':             null,
  'access-control':          null,
};

/**
 * Given a list of enabled feature keys, return the set of permissions
 * that are allowed. Permissions with `null` feature are always included.
 */
export function getAllowedPermissions(enabledFeatures: string[]): Set<string> {
  const featureSet = new Set(enabledFeatures);
  return new Set(
    Object.entries(PERMISSION_FEATURE_MAP)
      .filter(([, feature]) => feature === null || featureSet.has(feature))
      .map(([perm]) => perm)
  );
}

/**
 * Given a list of enabled feature keys, return the set of page keys
 * that are allowed. Pages with `null` feature are always included.
 */
export function getAllowedPages(enabledFeatures: string[]): Set<string> {
  const featureSet = new Set(enabledFeatures);
  return new Set(
    Object.entries(PAGE_FEATURE_MAP)
      .filter(([, feature]) => feature === null || featureSet.has(feature))
      .map(([page]) => page)
  );
}
