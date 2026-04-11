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

function isAdminUser(user: any): boolean {
  if (!user) return false;
  if (user.isPlatformAdmin === true) return true;
  if (user.isTenantAdmin === true) return true;
  const role = (typeof user.role === 'string' ? user.role : user.role?.name ?? '').toUpperCase();
  const roleName = (user.roleName ?? '').toUpperCase();
  return role === 'ADMIN' || role === 'SUPER_ADMIN' ||
         roleName === 'ADMIN' || roleName === 'SUPER_ADMIN';
}

export default function ProtectedRoute({ children, permission, pageKey }: ProtectedRouteProps) {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (isAdminUser(user)) {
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
