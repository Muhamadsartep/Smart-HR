import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { hasPageAccess } from '../config/pages';
import AccessDenied from '../pages/AccessDenied';

interface ProtectedRouteProps {
  children: React.ReactNode;
  permission?: string;
  pageKey?: string;
}

export default function ProtectedRoute({ children, permission, pageKey }: ProtectedRouteProps) {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Tenant admins and admin-role users bypass all permission/page-key gates —
  // feature access is controlled exclusively at the tenant level by the Super Admin.
  if (
    user.isTenantAdmin ||
    user.roleName === 'ADMIN' ||
    user.roleName === 'SUPER_ADMIN' ||
    user.role === 'SUPER_ADMIN'
  ) {
    return <>{children}</>;
  }

  if (permission && !user.permissions?.includes(permission)) {
    return <AccessDenied />;
  }

  if (pageKey && !hasPageAccess(user.allowedPages, user.role, pageKey)) {
    return <AccessDenied />;
  }

  return <>{children}</>;
}
