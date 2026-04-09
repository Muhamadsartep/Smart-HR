/**
 * Server-side authoritative mapping of permissions and page-keys to
 * their parent feature module.  Must be kept in sync with the frontend
 * copy at src/config/featurePermissions.ts.
 *
 * A `null` value = system-level item, always available.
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
 * Returns the subset of `requestedPerms` that are allowed given the
 * tenant's enabled features.  Permissions mapped to `null` are always
 * allowed.
 */
export function filterAllowedPermissions(
  requestedPerms: string[],
  enabledFeatures: string[],
): string[] {
  const featureSet = new Set(enabledFeatures);
  return requestedPerms.filter(p => {
    const feature = PERMISSION_FEATURE_MAP[p];
    return feature === null || feature === undefined || featureSet.has(feature);
  });
}

/**
 * Returns the subset of `requestedPages` that are allowed given the
 * tenant's enabled features.  Pages mapped to `null` are always allowed.
 */
export function filterAllowedPages(
  requestedPages: string[],
  enabledFeatures: string[],
): string[] {
  const featureSet = new Set(enabledFeatures);
  return requestedPages.filter(p => {
    const feature = PAGE_FEATURE_MAP[p];
    return feature === null || feature === undefined || featureSet.has(feature);
  });
}
