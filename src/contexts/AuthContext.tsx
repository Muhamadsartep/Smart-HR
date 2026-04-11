import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { User, UserRole } from '../types';

const TOKEN_KEY = 'hospital_hr_token';

function decodeJwt(token: string): any {
  try {
    const payload = token.split('.')[1];
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

function mapRoleNameToEnum(roleName: string): UserRole {
  const mapping: Record<string, UserRole> = {
    ADMIN: UserRole.SUPER_ADMIN,
    SUPER_ADMIN: UserRole.SUPER_ADMIN,
    HR_MANAGER: UserRole.HR_MANAGER,
    DEPT_HEAD: UserRole.DEPT_HEAD,
    STAFF: UserRole.STAFF,
    ACCOUNTING: UserRole.ACCOUNTING,
  };
  return mapping[roleName] ?? UserRole.STAFF;
}

function tokenToUser(token: string): User | null {
  const payload = decodeJwt(token);
  if (!payload) return null;
  if (payload.exp && Date.now() / 1000 > payload.exp) return null;

  const roleName = payload.roleName ?? payload.role ?? '';

  return {
    id: payload.sub,
    tenantId: payload.tenantId ?? '',
    email: payload.email,
    name: payload.name,
    role: mapRoleNameToEnum(roleName),
    roleName: roleName,
    isTenantAdmin: payload.isTenantAdmin ?? false,
    isPlatformAdmin: payload.isPlatformAdmin ?? false,
    departmentId: payload.departmentId,
    avatar: payload.avatar,
    annualLeaveBalance: payload.annualLeaveBalance,
    sickLeaveBalance: payload.sickLeaveBalance,
    allowedPages: payload.allowedPages ?? [],
    permissions: payload.permissions ?? [],
  };
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (email: string, password: string, tenantSlug?: string) => Promise<void>;
  logout: () => void;
  updateSession: (newToken: string) => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (!stored) {
      setReady(true);
      return;
    }

    const restored = tokenToUser(stored);
    if (!restored) {
      localStorage.removeItem(TOKEN_KEY);
      setReady(true);
      return;
    }

    // Optimistically restore from the stored token so the UI renders
    // immediately, then silently refresh to get a fresh token with the
    // latest server-side claims (e.g. isPlatformAdmin after env-var change).
    setToken(stored);
    setUser(restored);
    setReady(true);

    fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: stored }),
    })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data?.token) {
          const refreshed = tokenToUser(data.token);
          if (refreshed) {
            localStorage.setItem(TOKEN_KEY, data.token);
            setToken(data.token);
            setUser(refreshed);
          }
        }
      })
      .catch(() => {/* silent — stale token is acceptable for now */});
  }, []);

  const login = async (email: string, password: string, tenantSlug?: string) => {
    const body: Record<string, string> = { email, password };
    if (tenantSlug) body.tenantSlug = tenantSlug;

    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Login failed');
    }

    const { token: jwt, user: userData } = data;
    localStorage.setItem(TOKEN_KEY, jwt);
    setToken(jwt);

    const roleName = userData.roleName ?? userData.role ?? '';

    // isPlatformAdmin is now returned explicitly in the response body so we
    // never have to rely on a potentially stale JWT claim.
    setUser({
      id: userData.id,
      tenantId: userData.tenantId ?? '',
      email: userData.email,
      name: userData.name,
      role: mapRoleNameToEnum(roleName),
      roleName: roleName,
      isTenantAdmin: userData.isTenantAdmin ?? false,
      isPlatformAdmin: userData.isPlatformAdmin ?? false,
      departmentId: userData.departmentId,
      avatar: userData.avatar,
      annualLeaveBalance: userData.annualLeaveBalance,
      sickLeaveBalance: userData.sickLeaveBalance,
      allowedPages: userData.allowedPages ?? [],
      permissions: userData.permissions ?? [],
    });
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
  };

  const updateSession = (newToken: string) => {
    const updatedUser = tokenToUser(newToken);
    if (!updatedUser) return;
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(updatedUser);
  };

  if (!ready) return null;

  return (
    <AuthContext.Provider value={{ user, token, login, logout, updateSession, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
