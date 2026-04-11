import React from 'react';
import { Navigate } from 'react-router-dom';
import { useTenant } from '../contexts/TenantContext';
import { useAuth } from '../contexts/AuthContext';
import { normaliseFeatureKeys } from '../config/featurePermissions';

interface FeatureGuardProps {
  feature: string;
  children: React.ReactNode;
}

/**
 * Renders children only if the current tenant has the given feature enabled.
 *
 * Platform admins always bypass feature checks.
 * Tenant admins (and ADMIN/SUPER_ADMIN roles) also bypass — they inherit
 * access to every module the tenant is subscribed to.
 *
 * Feature keys are normalised from Gen-1/Gen-2 to Gen-3 underscore format
 * so that legacy keys like 'staff', 'attendance', 'leave' still work when
 * the DB stores 'staff_list', 'attendance_log', etc.
 *
 * If the tenant hasn't loaded yet, renders nothing (avoids flash).
 * If the feature is disabled, redirects to /not-subscribed.
 */
export default function FeatureGuard({ feature, children }: FeatureGuardProps) {
  const { tenant } = useTenant();
  const { user } = useAuth();

  // Platform admins bypass all feature gates
  if (user?.isPlatformAdmin) return <>{children}</>;

  // Tenant admins and admin-role users see every module the tenant subscribes to
  if (
    user?.isTenantAdmin ||
    user?.roleName === 'ADMIN' ||
    user?.roleName === 'SUPER_ADMIN' ||
    (user as any)?.role === 'SUPER_ADMIN'
  ) {
    // Still wait for tenant to load before allowing access
    if (!tenant) return null;
    // Even admins are blocked from features the Super Admin has disabled
    const enabled = normaliseFeatureKeys(tenant.enabledFeatures ?? []);
    const normalised = normaliseFeatureKeys([feature]);
    const anyEnabled = [...normalised].some(k => enabled.has(k));
    if (!anyEnabled) return <Navigate to="/not-subscribed" replace />;
    return <>{children}</>;
  }

  // While the tenant is still loading, render nothing to avoid flicker
  if (!tenant) return null;

  // Normalise both the stored features and the requested feature key so that
  // Gen-1 ('staff'), Gen-2 ('leave-dashboard') and Gen-3 ('staff_list') all
  // resolve correctly regardless of which format the DB or App.tsx uses.
  const enabledNorm = normaliseFeatureKeys(tenant.enabledFeatures ?? []);
  const featureNorm = normaliseFeatureKeys([feature]);
  const anyEnabled = [...featureNorm].some(k => enabledNorm.has(k));

  if (!anyEnabled) return <Navigate to="/not-subscribed" replace />;

  return <>{children}</>;
}
