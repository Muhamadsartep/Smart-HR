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

async function fetchBranding(slug: string): Promise<TenantBranding | null> {
  try {
    const res = await fetch(`/api/tenant/branding?slug=${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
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

  /**
   * Silently re-fetch the current tenant's branding (including enabledFeatures)
   * without resetting state. Called on window focus and periodically so that
   * changes made in the Super Admin panel are reflected without a full page reload.
   */
  const refreshTenant = useCallback(async (): Promise<void> => {
    const slug = localStorage.getItem(TENANT_SLUG_KEY);
    if (!slug) return;
    const branding = await fetchBranding(slug);
    if (branding) {
      setTenant(branding);
      injectTenantCSSVars(branding);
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
    if (!tenant) {
      const stored = localStorage.getItem(TENANT_SLUG_KEY);
      if (stored) {
        resolveTenant(stored);
      }
    }
  }, [tenant]);

  // Re-fetch branding silently on window focus so Super Admin changes propagate
  useEffect(() => {
    const handleFocus = () => { refreshTenant(); };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [refreshTenant]);

  // Poll every 10 seconds — fast enough to feel immediate for in-session testing
  // without hammering the DB.  The branding endpoint has no server-side cache so
  // every poll is guaranteed to return the latest enabledFeatures from the DB.
  useEffect(() => {
    const id = setInterval(() => { refreshTenant(); }, 10_000);
    return () => clearInterval(id);
  }, [refreshTenant]);

  // Cross-tab / same-origin signal: when the Super Admin saves a tenant, it
  // writes a localStorage key `branding_updated`.  Any tab listening here will
  // immediately call refreshTenant() without waiting for the next poll cycle.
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
