import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

interface FeatureGuardProps {
  feature: string;
  children: React.ReactNode;
}

export default function FeatureGuard({ feature, children }: FeatureGuardProps) {
  const { user } = useAuth();
  const enabled = user?.enabledFeatures;
  if (Array.isArray(enabled) && !enabled.includes(feature)) {
    return <Navigate to="/not-subscribed" replace />;
  }
  return <>{children}</>;
}
