import React from 'react';
import { Navigate } from 'react-router-dom';
import { useTenant } from '../contexts/TenantContext';
import { useAuth } from '../contexts/AuthContext';

interface FeatureGuardProps {
  feature: string;
  children: React.ReactNode;
}

/**
 * Renders children only if the current tenant has the given feature enabled.
 * Platform admins always bypass feature checks.
 * If the tenant hasn't loaded yet, renders nothing (avoids flash).
 * If the feature is disabled, redirects to /not-subscribed.
 */
export default function FeatureGuard({ feature, children }: FeatureGuardProps) {
  const { tenant } = useTenant();
  const { user } = useAuth();

  // Platform admins can access all features regardless of tenant settings
  if (user?.isPlatformAdmin) return <>{children}</>;

  // While the tenant is still loading, render nothing to avoid flicker
  if (!tenant) return null;

  const enabled = tenant.enabledFeatures?.includes(feature) ?? false;
  if (!enabled) return <Navigate to="/not-subscribed" replace />;

  return <>{children}</>;
}
