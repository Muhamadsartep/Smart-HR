export function isAdminUser(user: any): boolean {
  if (!user) return false;
  const role = (typeof user.role === 'string' ? user.role : user.role?.name ?? '').toUpperCase();
  const roleName = (user.roleName ?? '').toUpperCase();
  const origRole = (user?.roleName ?? '') || (typeof user.role === 'string' ? user.role : user?.role?.name ?? '');

  // HR roles are strictly excluded from admin privileges
  const isHr =
    role === 'HR_MANAGER' ||
    role === 'HR' ||
    roleName === 'HR_MANAGER' ||
    roleName === 'HR' ||
    origRole === 'سەرچاوە مرۆییەکان' ||
    origRole === 'بەڕێوەبەری سەرچاوە مرۆییەکان';
  if (isHr) return false;

  if (user.isPlatformAdmin || user.isTenantAdmin) return true;
  const adminRoles = ['ADMIN', 'SUPER_ADMIN', 'TENANT_ADMIN', 'بەڕێوەبەری گشتی', 'سەرپەرشتیار'];
  return (
    adminRoles.includes(role) ||
    adminRoles.includes(roleName) ||
    origRole === 'بەڕێوەبەری گشتی' ||
    origRole === 'سەرپەرشتیار'
  );
}
