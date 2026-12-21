import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getDefaultPagesForRole } from '../config/pages';
import AccessDenied from '../pages/AccessDenied';

interface ProtectedRouteProps {
  children: React.ReactNode;

  /**
   * Unified permission key (`page:*` or `action:*`).
   * Takes precedence over the legacy `pageKey` / `permission` props.
   */
  permissionKey?: string;

  /**
   * Legacy page-access key (pre-migration). Maps to `page:<pageKey>` in the
   * unified permission system. App.tsx uses this on every route.
   * e.g. pageKey="shifts"  →  checks user.permissions.includes('page:shifts')
   */
  pageKey?: string;

  /**
   * Legacy action permission (pre-migration). Maps to `action:<permission>`.
   * e.g. permission="shifts:view"  →  checks user.permissions.includes('action:shifts:view')
   * Used by App.tsx as a secondary guard alongside pageKey.
   */
  permission?: string;

  /**
   * When true, ONLY SUPER_ADMIN / tenant / platform admins may access
   * the route, regardless of permissions array.
   */
  adminOnly?: boolean;

  /**
   * List of specific role names that are allowed to access this route, bypassing the permissions array.
   */
  allowedRoles?: string[];
}

// ── Evaluate whether the user is a super / tenant / platform admin ────────────
// Mirrors requirePermission() bypass logic on the backend exactly.
function isSuperUser(user: any): boolean {
  if (!user) return false;
  const role = (
    typeof user.role === 'string' ? user.role : user?.role?.name ?? user?.roleName ?? ''
  ).toUpperCase();
  const roleName = (user?.roleName ?? '').toUpperCase();
  const origRole = (user?.roleName ?? '') || (typeof user.role === 'string' ? user.role : user?.role?.name ?? '');

  // HR roles are strictly excluded from superuser privileges
  const isHr =
    role === 'HR_MANAGER' ||
    role === 'HR' ||
    roleName === 'HR_MANAGER' ||
    roleName === 'HR' ||
    origRole === 'سەرچاوە مرۆییەکان' ||
    origRole === 'بەڕێوەبەری سەرچاوە مرۆییەکان';
  if (isHr) return false;

  if (user.isPlatformAdmin || user.isTenantAdmin) return true;
  const superRoles = ['SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN', 'بەڕێوەبەری گشتی', 'سەرپەرشتیار'];
  return (
    superRoles.includes(role) ||
    superRoles.includes(roleName) ||
    origRole === 'بەڕێوەبەری گشتی' ||
    origRole === 'سەرپەرشتیار'
  );
}

/**
 * Route guard — evaluation order (first match wins):
 *
 * 1. Not authenticated               → /login
 * 2. adminOnly                       → isSuperUser? pass : 403
 * 3. SUPER_ADMIN / tenant/platform admin → always pass
 * 4. permissionKey present           → user.customPermissions[permissionKey]
 * 5. pageKey present                 → user.customPermissions['page:<pageKey>']
 *    (permission prop adds a secondary action check that is also satisfied by
 *    SUPER_ADMIN and ignored when user already cleared the pageKey check)
 * 6. No guard prop                   → open authenticated route → pass
 */
export default function ProtectedRoute({
  children,
  permissionKey,
  pageKey,
  permission,
  adminOnly,
  allowedRoles,
}: ProtectedRouteProps) {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();

  // ── 1. Must be authenticated ─────────────────────────────────────────────────
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // ── 2. Explicit allowedRoles bypass (HIGHEST PRIORITY) ─────────────────────
  if (allowedRoles && allowedRoles.length > 0) {
    const u = user as any;
    const role1 = typeof u.role === 'string' ? u.role : u.role?.name;
    const role2 = u.roleName;
    const currentRole = (role1 || role2 || '').toUpperCase();
    
    if (allowedRoles.map(r => r.toUpperCase()).includes(currentRole)) {
      return <>{children}</>;
    }
  }

  // ── 3. Admin-only routes ─────────────────────────────────────────────────────
  if (adminOnly) {
    return isSuperUser(user) ? <>{children}</> : <AccessDenied />;
  }

  // ── 4. SUPER_ADMIN / tenant / platform admin — unrestricted ─────────────────
  if (isSuperUser(user)) {
    return <>{children}</>;
  }

  const perms = user.customPermissions || {};

  // ── 5. Explicit unified permissionKey ────────────────────────────────────────
  if (permissionKey) {
    if (perms[permissionKey] === true) return <>{children}</>;
    if (perms[permissionKey] === false) return <AccessDenied />;
    if (permissionKey.startsWith('page:')) {
      const pageKeyFromPerm = permissionKey.replace('page:', '');
      const defaultPages = getDefaultPagesForRole(user.role);
      if (defaultPages.includes(pageKeyFromPerm)) return <>{children}</>;
    }
    return <AccessDenied />;
  }

  // ── 6. Legacy pageKey → maps to 'page:<pageKey>' ─────────────────────────────
  if (pageKey) {
    if (pageKey === 'school-transport' && (user as any).canDriveFleet === true) {
      return <>{children}</>;
    }
    const key = `page:${pageKey}`;
    if (perms[key] === true) return <>{children}</>;
    if (perms[key] === false) return <AccessDenied />;
    const defaultPages = getDefaultPagesForRole(user.role);
    if (defaultPages.includes(pageKey)) return <>{children}</>;
    return <AccessDenied />;
  }

  // ── 7. No guard prop — open authenticated route ───────────────────────────────
  return <>{children}</>;
}
