import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { TenantBranding } from '../types';
import { getTenantSlugFromUrl } from '../utils/tenant';

const TENANT_SLUG_KEY = 'tenant_slug';

interface TenantContextType {
  tenant: TenantBranding | null;
  tenantSlug: string | null;
  loading: boolean;
  error: string | null;
  resolveTenant: (slug: string) => Promise<TenantBranding | null>;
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

export function TenantProvider({ children }: { children: ReactNode }) {
  const [tenant, setTenant] = useState<TenantBranding | null>(null);
  const [tenantSlug, setTenantSlug] = useState<string | null>(
    () => localStorage.getItem(TENANT_SLUG_KEY)
  );
  const [loading, setLoading] = useState(false);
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
        localStorage.removeItem(TENANT_SLUG_KEY);
        return null;
      }
      const branding: TenantBranding = await res.json();
      setTenant(branding);
      setTenantSlug(slug);
      localStorage.setItem(TENANT_SLUG_KEY, slug);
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

  const clearTenant = useCallback(() => {
    setTenant(null);
    setTenantSlug(null);
    setError(null);
    localStorage.removeItem(TENANT_SLUG_KEY);
    injectTenantCSSVars(null);
  }, []);

  useEffect(() => {
    const subdomainSlug = getTenantSlugFromUrl();
    if (subdomainSlug) {
      setTenantSlug(subdomainSlug);
      localStorage.setItem(TENANT_SLUG_KEY, subdomainSlug);
      resolveTenant(subdomainSlug);
    } else if (tenantSlug && !tenant) {
      resolveTenant(tenantSlug);
    }
  }, []);

  useEffect(() => {
    injectTenantCSSVars(tenant);
  }, [tenant]);

  return (
    <TenantContext.Provider value={{ tenant, tenantSlug, loading, error, resolveTenant, clearTenant }}>
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('useTenant must be used within TenantProvider');
  return ctx;
}
