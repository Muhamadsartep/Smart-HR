import React from 'react';

interface FeatureGuardProps {
  feature: string;
  children: React.ReactNode;
}

export default function FeatureGuard({ children }: FeatureGuardProps) {
  return <>{children}</>;
}
