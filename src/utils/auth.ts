export function isAdminUser(user: any): boolean {
  if (!user) return false;
  if (user.isPlatformAdmin === true) return true;
  if (user.isTenantAdmin === true) return true;
  const role = (typeof user.role === 'string' ? user.role : user.role?.name ?? '').toUpperCase();
  const roleName = (user.roleName ?? '').toUpperCase();
  return role === 'ADMIN' || role === 'SUPER_ADMIN' ||
         roleName === 'ADMIN' || roleName === 'SUPER_ADMIN';
}
