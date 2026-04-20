import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { User, UserRole } from '../types';
import { authApi, primeCsrfToken } from '../services/api';

/**
 * AuthContext — cookie-based session.
 *
 * The JWT lives in an httpOnly cookie set by the backend; JavaScript can never
 * read it. To know whether a session exists we hit `GET /api/auth/me` on boot.
 * No tokens or user data are persisted in localStorage anymore.
 */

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

function userFromPayload(u: any): User {
  const roleName = u.roleName ?? u.role ?? '';
  return {
    id: u.id,
    tenantId: u.tenantId ?? '',
    email: u.email,
    name: u.name,
    role: mapRoleNameToEnum(roleName),
    roleName,
    departmentId: u.departmentId,
    avatar: u.avatar,
    annualLeaveBalance: u.annualLeaveBalance,
    sickLeaveBalance: u.sickLeaveBalance,
    allowedPages: u.allowedPages ?? [],
    permissions: u.permissions ?? [],
  };
}

interface AuthContextType {
  user: User | null;
  /** Kept for compatibility — always null. JWT is now an httpOnly cookie. */
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Re-fetches /me to pick up server-side changes (e.g. avatar, role). */
  updateSession: () => Promise<void>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  // Boot: prime the CSRF cookie, then attempt to restore the session.
  useEffect(() => {
    (async () => {
      try {
        await primeCsrfToken();
      } catch {/* non-fatal */}
      try {
        const { user: u } = await authApi.me();
        setUser(userFromPayload(u));
      } catch {
        // 401 / no cookie → user is not logged in. Silent.
        setUser(null);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const login = async (email: string, password: string) => {
    // Make sure we have a CSRF cookie BEFORE attempting login? Login itself
    // is exempt from CSRF, but priming now means the next mutating request
    // (which will use the rotated token set by /login) succeeds.
    const { user: u } = await authApi.login({ email, password });
    setUser(userFromPayload(u));
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      /* even if the server call fails, drop local state */
    }
    setUser(null);
    // Re-prime CSRF for the post-logout login screen
    try { await primeCsrfToken(); } catch {/* noop */}
  };

  const updateSession = async () => {
    try {
      const { user: u } = await authApi.me();
      setUser(userFromPayload(u));
    } catch {
      setUser(null);
    }
  };

  if (!ready) return null;

  return (
    <AuthContext.Provider
      value={{ user, token: null, login, logout, updateSession, isAuthenticated: !!user }}
    >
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
