import React from 'react';
import { useAuth } from '../contexts/AuthContext';

export function usePermission(key: string): boolean {
  const { hasPermission } = useAuth();
  return hasPermission(key);
}

export function useCanSeeMenu(key: string): boolean {
  const { canSeeMenu } = useAuth();
  return canSeeMenu(key);
}

interface PermissionGateProps {
  permission: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export function PermissionGate({ permission, children, fallback = null }: PermissionGateProps) {
  const { hasPermission } = useAuth();
  if (hasPermission(permission)) {
    return <>{children}</>;
  }
  return <>{fallback}</>;
}
