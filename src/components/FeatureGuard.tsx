import React from 'react';
import { Navigate } from 'react-router-dom';
import { useTenant } from '../contexts/TenantContext';
import { useAuth } from '../contexts/AuthContext';
import { normaliseFeatureKeys } from '../config/featurePermissions';
import { isAdminUser } from '../utils/auth';

interface FeatureGuardProps {
  feature: string;
  children: React.ReactNode;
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
