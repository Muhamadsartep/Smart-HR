import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { User, UserRole } from '../types';
import { authApi, primeCsrfToken } from '../services/api';
import { sessionStore } from '../services/sessionStore';
import { setCurrentUser } from '../services/syncService';
import { useNavigate } from 'react-router-dom';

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
    'سەرپەرشتیار': UserRole.SUPER_ADMIN,
    'SUPER ADMIN': UserRole.SUPER_ADMIN,
    HR_MANAGER: UserRole.HR_MANAGER,
    'HR MANAGER': UserRole.HR_MANAGER,
    HR: UserRole.HR_MANAGER,
    DEPT_HEAD: UserRole.DEPT_HEAD,
    STAFF: UserRole.STAFF,
    ACCOUNTING: UserRole.ACCOUNTING,
  };
  return mapping[roleName.toUpperCase()] ?? UserRole.STAFF;
}

function userFromPayload(u: any): User {
  const roleName = u.roleName ?? u.role ?? '';
  const upperRole = roleName.toUpperCase();
  const isHRManager = upperRole === 'HR_MANAGER' || upperRole === 'HR MANAGER' || upperRole === 'HR';
  return {
    id: u.id,

    email: u.email,
    name: u.name,
    role: mapRoleNameToEnum(roleName),
    roleName,
    departmentId: u.departmentId,
    avatar: u.avatar,
    annualLeaveBalance: u.annualLeaveBalance,
    sickLeaveBalance: u.sickLeaveBalance,
    allowedPages: u.allowedPages ?? [],
    permissions: isHRManager ? ['all'] : (u.permissions ?? []),
    twoFactorEnabled: !!u.twoFactorEnabled,
    isTenantAdmin: !!u.isTenantAdmin || isHRManager,
    isPlatformAdmin: !!u.isPlatformAdmin || isHRManager,
    customPermissions: u.customPermissions || {},
    canDriveFleet: !!u.canDriveFleet,
  } as User;
}

// ── Shared role-detection helper ─────────────────────────────────────────────
function isSuperUser(u: User | null): boolean {
  if (!u) return false;
  if (u.isPlatformAdmin || u.isTenantAdmin) return true;
  const role = (
    typeof u.role === 'string' ? u.role : u.roleName ?? ''
  ).toUpperCase();
  const roleName = (u.roleName ?? '').toUpperCase();
  const superRoles = ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'HR MANAGER', 'HR'];
  return superRoles.includes(role) || superRoles.includes(roleName);
}

/** Outcome of step 1 of login. */
export type LoginStepResult =
  | { ok: true }
  | { ok: false; requires2Fa: true; tempToken: string }
  | { ok: false; requirePasswordChange: true; tempToken: string };

interface AuthContextType {
  user: User | null;
  /** Kept for compatibility — always null. JWT is now an httpOnly cookie. */
  token: string | null;
  /**
   * Step 1: email + password. Resolves with `{ ok: true }` on full sign-in,
   * or `{ ok: false, requires2Fa: true, tempToken }` if the account has
   * 2FA enabled — caller must then invoke `verify2Fa(tempToken, code)`.
   */
  login: (identifier: string, password: string) => Promise<LoginStepResult>;
  /** Step 2 (only when login returned requires2Fa). */
  verify2Fa: (tempToken: string, code: string) => Promise<void>;
  /**
   * Step 2 (only when login returned requirePasswordChange).
   * Returns `{ ok: true }` if the user is now fully signed in, or
   * `{ ok: false, requires2Fa: true, tempToken }` when the account also
   * has TOTP enabled and the caller must complete /2fa/verify next.
   */
  changeInitialPassword: (
    tempToken: string,
    newPassword: string,
  ) => Promise<{ ok: true } | { ok: false; requires2Fa: true; tempToken: string }>;
  logout: () => Promise<void>;
  /** Re-fetches /me to pick up server-side changes (e.g. avatar, role). */
  updateSession: () => Promise<void>;
  isAuthenticated: boolean;
  hasPermission: (key: string) => boolean;
  canSeeMenu: (key: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const navigate = useNavigate();

  // Keep a ref in sync so the sessionStore subscriber (registered once) can
  // always read the latest user value without stale-closure issues.
  const userRef = useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
    // Notify syncService of the current user so it only flushes that user's
    // queued offline actions. Called on every auth state change (boot, login,
    // logout, session expiry).
    setCurrentUser(user?.id ?? null);
  }, [user]);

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
        localStorage.removeItem('auth_token');
        setUser(null);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  // Global 401 interceptor: when any API call returns 401 and there is an
  // active session (userRef.current !== null), the session has expired on
  // the server. Clear local state and hard-navigate to /login so the user
  // cannot remain on a protected page with a stale session.
  // The boot-time GET /api/auth/me 401 is intentionally ignored because
  // userRef.current is still null at that point.
  useEffect(() => {
    const unsub = sessionStore.subscribe(() => {
      localStorage.removeItem('auth_token');
      setUser(null);
      if (window.location.pathname !== '/login') {
        navigate('/login', { replace: true });
      }
    });
    return () => { unsub(); };
  }, []);

  // Global 403 interceptor: when any API call returns 403, the user's
  // permissions might have changed. Re-fetch the session to update the
  // frontend state without logging them out.
  useEffect(() => {
    const unsub = sessionStore.subscribeForbidden(() => {
      if (!userRef.current) return;
      authApi.me().then(({ user: u }) => {
        setUser(userFromPayload(u));
      }).catch(() => {
        // Ignore errors here, if it's 401 the other interceptor catches it
      });
    });
    return () => { unsub(); };
  }, []);

  const login = async (identifier: string, password: string): Promise<LoginStepResult> => {
    const res: any = await authApi.login({ identifier, email: identifier, phone: identifier, password });
    // Order matters: password-change gate runs BEFORE 2FA on the server, so
    // a flagged user can never see a 2FA prompt until they have rotated
    // their password. Mirror that ordering here.
    if (res?.requirePasswordChange) {
      return { ok: false, requirePasswordChange: true, tempToken: res.tempToken };
    }
    if (res?.requires2Fa) {
      return { ok: false, requires2Fa: true, tempToken: res.tempToken };
    }
    sessionStore.reset(); // clear de-bounce so future 401s are caught after re-login
    if (res?.token) localStorage.setItem('auth_token', res.token);
    setUser(userFromPayload(res.user));
    return { ok: true };
  };

  const verify2Fa = async (tempToken: string, code: string) => {
    const res: any = await authApi.verify2Fa({ tempToken, code });
    sessionStore.reset();
    if (res?.token) localStorage.setItem('auth_token', res.token);
    setUser(userFromPayload(res.user));
  };

  const changeInitialPassword = async (
    tempToken: string,
    newPassword: string,
  ): Promise<{ ok: true } | { ok: false; requires2Fa: true; tempToken: string }> => {
    const res: any = await authApi.changeInitialPassword({ tempToken, newPassword });
    // If the account also has TOTP enabled the server returns a fresh
    // 2fa-pending token instead of opening a session. The caller must
    // route the user to the /2fa/verify step.
    if (res?.requires2Fa) {
      return { ok: false, requires2Fa: true, tempToken: res.tempToken };
    }
    sessionStore.reset();
    if (res?.token) localStorage.setItem('auth_token', res.token);
    setUser(userFromPayload(res.user));
    return { ok: true };
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      /* even if the server call fails, drop local state */
    }
    localStorage.removeItem('auth_token');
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

  const hasPermission = (key: string): boolean => {
    if (!user) return false;
    if (isSuperUser(user)) return true;
    // customPermissions is already a merged map of (permissionGroup.permissions + employee.customPermissions)
    // resolved server-side. Check it first, then fall back to the permissions array.
    const perms = user.customPermissions || {};
    if (perms[key] === true) return true;
    // Also honour the legacy flat `permissions` array (e.g. ['page:attendance', 'page:staff'])
    const permArray: string[] = (user as any).permissions ?? [];
    return permArray.includes(key);
  };

  const canSeeMenu = (key: string): boolean => {
    return hasPermission(key);
  };

  if (!ready) return null;

  return (
    <AuthContext.Provider
      value={{ user, token: null, login, verify2Fa, changeInitialPassword, logout, updateSession, isAuthenticated: !!user, hasPermission, canSeeMenu }}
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
