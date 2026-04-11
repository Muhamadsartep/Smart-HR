import React from 'react';
import { Navigate } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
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
  const { tenant, loading, error } = useTenant();
  const { user } = useAuth();

  if (!tenant && loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '40vh' }}>
        <CircularProgress size={28} sx={{ color: '#9CA3AF' }} />
      </Box>
    );
  }

  if (!tenant && (error || !loading)) {
    return <Navigate to="/login" replace />;
  }

  if (!tenant) return null;

  if (!isFeatureEnabled(tenant, feature)) return <Navigate to="/not-subscribed" replace />;

  return <>{children}</>;
}
