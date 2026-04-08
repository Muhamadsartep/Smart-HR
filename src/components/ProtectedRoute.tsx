import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { UserRole } from '../types';
import { hasPageAccess } from '../config/pages';
import AccessDenied from '../pages/AccessDenied';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
  pageKey?: string;
}

export default function ProtectedRoute({ children, allowedRoles, pageKey }: ProtectedRouteProps) {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && user && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  if (pageKey && user && user.role !== UserRole.SUPER_ADMIN) {
    if (!hasPageAccess(user.allowedPages, user.role, pageKey)) {
      return <AccessDenied />;
    }
  }

  return <>{children}</>;
}
