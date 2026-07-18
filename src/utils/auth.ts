export function isAdminUser(user: any): boolean {
  if (!user) return false;
  if (user.isPlatformAdmin || user.isTenantAdmin) return true;
  const role = (typeof user.role === 'string' ? user.role : user.role?.name ?? '').toUpperCase();
  const roleName = (user.roleName ?? '').toUpperCase();
  // HR_MANAGER is elevated to full admin \u2014 same privileges as ADMIN across all UI guards.
  const adminRoles = ['ADMIN', 'SUPER_ADMIN', 'TENANT_ADMIN', 'HR_MANAGER', 'HR'];
  return adminRoles.includes(role) || adminRoles.includes(roleName);
}
