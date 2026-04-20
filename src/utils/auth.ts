export function isAdminUser(user: any): boolean {
  if (!user) return false;
  if (user.isPlatformAdmin || user.isTenantAdmin) return true;
  const role = (typeof user.role === 'string' ? user.role : user.role?.name ?? '').toUpperCase();
  const roleName = (user.roleName ?? '').toUpperCase();
  const adminRoles = ['ADMIN', 'SUPER_ADMIN', 'TENANT_ADMIN'];
  return adminRoles.includes(role) || adminRoles.includes(roleName);
}
