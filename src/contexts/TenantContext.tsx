import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { TenantBranding } from '../types';

interface TenantContextType {
  tenant: TenantBranding | null;
  tenantSlug: string | null;
  loading: boolean;
  error: string | null;
  resolveTenant: (slug: string) => Promise<TenantBranding | null>;
  refreshTenant: () => Promise<void>;
  clearTenant: () => void;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

function injectTenantCSSVars(branding: TenantBranding | null) {
  const root = document.documentElement;
  if (branding) {
    root.style.setProperty('--tenant-primary', branding.primaryColor);
    root.style.setProperty('--tenant-accent', branding.accentColor);
    root.style.setProperty('--tenant-name', `"${branding.name}"`);
  } else {
    root.style.setProperty('--tenant-primary', '#111827');
    root.style.setProperty('--tenant-accent', '#3B82F6');
    root.style.setProperty('--tenant-name', '""');
  }
}

async function fetchBranding(slug?: string): Promise<TenantBranding | null> {
  try {
    const url = slug
      ? `/api/tenant/branding?slug=${encodeURIComponent(slug)}`
      : '/api/tenant/branding';
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export function TenantProvider({ children }: { children: ReactNode }) {
  const [tenant, setTenant] = useState<TenantBranding | null>(null);
  const [tenantSlug, setTenantSlug] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const resolveTenant = useCallback(async (slug: string): Promise<TenantBranding | null> => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/tenant/branding?slug=${encodeURIComponent(slug)}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = data.error || 'Organisation not found';
        setError(msg);
        setTenant(null);
        setTenantSlug(null);
        return null;
      }
      const branding: TenantBranding = await res.json();
      setTenant(branding);
      setTenantSlug(slug);
      injectTenantCSSVars(branding);
      return branding;
    } catch {
      setError('Failed to connect to server');
      setTenant(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshTenant = useCallback(async (): Promise<void> => {
    const slug = tenantSlug;
    const branding = await fetchBranding(slug || undefined);
    if (branding) {
      setTenant(branding);
      setTenantSlug(branding.slug);
      injectTenantCSSVars(branding);
    }
  }, [tenantSlug]);

  const clearTenant = useCallback(() => {
    setTenant(null);
    setTenantSlug(null);
    setError(null);
    injectTenantCSSVars(null);
  }, []);

  useEffect(() => {
    const loadDefault = async () => {
      setLoading(true);
      const branding = await fetchBranding();
      if (branding) {
        setTenant(branding);
        setTenantSlug(branding.slug);
        injectTenantCSSVars(branding);
      }
      setLoading(false);
    };
    loadDefault();
  }, []);

  useEffect(() => {
    const handleFocus = () => { refreshTenant(); };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [refreshTenant]);

  useEffect(() => {
    const id = setInterval(() => { refreshTenant(); }, 30_000);
    return () => clearInterval(id);
  }, [refreshTenant]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'branding_updated') refreshTenant();
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [refreshTenant]);

  useEffect(() => {
    injectTenantCSSVars(tenant);
  }, [tenant]);

  return (
    <TenantContext.Provider value={{ tenant, tenantSlug, loading, error, resolveTenant, refreshTenant, clearTenant }}>
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('useTenant must be used within TenantProvider');
  return ctx;
}
