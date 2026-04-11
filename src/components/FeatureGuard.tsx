import React from 'react';
import { Navigate } from 'react-router-dom';
import { useTenant } from '../contexts/TenantContext';
import { useAuth } from '../contexts/AuthContext';
import { normaliseFeatureKeys } from '../config/featurePermissions';

interface FeatureGuardProps {
  feature: string;
  children: React.ReactNode;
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

function isFeatureEnabled(tenant: any, feature: string): boolean {
  if (!tenant) return false;
  const enabledNorm = normaliseFeatureKeys(tenant.enabledFeatures ?? []);
  const featureNorm = normaliseFeatureKeys([feature]);
  return [...featureNorm].some(k => enabledNorm.has(k));
}

export default function FeatureGuard({ feature, children }: FeatureGuardProps) {
  const { tenant } = useTenant();
  const { user } = useAuth();

  if (!tenant) return null;

  if (isAdminUser(user)) {
    if (!isFeatureEnabled(tenant, feature)) return <Navigate to="/not-subscribed" replace />;
    return <>{children}</>;
  }

  if (!isFeatureEnabled(tenant, feature)) return <Navigate to="/not-subscribed" replace />;

  return <>{children}</>;
}
