import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { hasPageAccess } from '../config/pages';
import AccessDenied from '../pages/AccessDenied';
import { isAdminUser } from '../utils/auth';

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
