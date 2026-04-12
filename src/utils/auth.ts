export function isAdminUser(user: any): boolean {
  if (!user) return false;
  const role = (typeof user.role === 'string' ? user.role : user.role?.name ?? '').toUpperCase();
  const roleName = (user.roleName ?? '').toUpperCase();
  return role === 'ADMIN' || role === 'SUPER_ADMIN' ||
         roleName === 'ADMIN' || roleName === 'SUPER_ADMIN';
}
