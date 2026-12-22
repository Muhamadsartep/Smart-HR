import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { User, UserRole } from '../types';
import { getDefaultPagesForRole } from '../config/pages';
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
    'بەڕێوەبەری گشتی': UserRole.SUPER_ADMIN,
    'SUPER ADMIN': UserRole.SUPER_ADMIN,
    HR_MANAGER: UserRole.HR_MANAGER,
    'HR MANAGER': UserRole.HR_MANAGER,
    HR: UserRole.HR_MANAGER,
    'بەڕێوەبەری سەرچاوە مرۆییەکان': UserRole.HR_MANAGER,
    'سەرچاوە مرۆییەکان': UserRole.HR_MANAGER,
    DEPT_HEAD: UserRole.DEPT_HEAD,
    STAFF: UserRole.STAFF,
    ACCOUNTING: UserRole.ACCOUNTING,
    DRIVER: UserRole.DRIVER,
    'شۆفێر': UserRole.DRIVER,
  };
  return mapping[roleName.toUpperCase()] ?? mapping[roleName] ?? UserRole.STAFF;
}

function userFromPayload(u: any): User {
  const roleName = u.roleName ?? u.role ?? '';
  const upperRole = roleName.toUpperCase();
  const isHRManager =
    upperRole === 'HR_MANAGER' ||
    upperRole === 'HR MANAGER' ||
    upperRole === 'HR' ||
    roleName === 'بەڕێوەبەری سەرچاوە مرۆییەکان' ||
    roleName === 'سەرچاوە مرۆییەکان';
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
    permissions: u.permissions ?? [],
    twoFactorEnabled: !!u.twoFactorEnabled,
    isTenantAdmin: isHRManager ? false : !!u.isTenantAdmin,
    isPlatformAdmin: isHRManager ? false : !!u.isPlatformAdmin,
    customPermissions: u.customPermissions || {},
    canDriveFleet: !!u.canDriveFleet,
    enabledFeatures: Array.isArray(u.enabledFeatures) ? u.enabledFeatures : undefined,
  } as User;
}

// ── Shared role-detection helper ─────────────────────────────────────────────
function isSuperUser(u: User | null): boolean {
  if (!u) return false;
  const role = (
    typeof u.role === 'string' ? u.role : u?.role?.name ?? u?.roleName ?? ''
  ).toUpperCase();
  const roleName = (u?.roleName ?? '').toUpperCase();
  const origRole = (u?.roleName ?? '') || (typeof u.role === 'string' ? u.role : u?.role?.name ?? '');

  // HR roles are strictly excluded from superuser privileges
  const isHr =
    role === 'HR_MANAGER' ||
    role === 'HR' ||
    roleName === 'HR_MANAGER' ||
    roleName === 'HR' ||
    origRole === 'سەرچاوە مرۆییەکان' ||
    origRole === 'بەڕێوەبەری سەرچاوە مرۆییەکان';
  if (isHr) return false;

  if (u.isPlatformAdmin || u.isTenantAdmin) return true;
  const superRoles = ['SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN', 'بەڕێوەبەری گشتی', 'سەرپەرشتیار'];
  return (
    superRoles.includes(role) ||
    superRoles.includes(roleName) ||
    origRole === 'بەڕێوەبەری گشتی' ||
    origRole === 'سەرپەرشتیار'
  );
}

function persistToken(token: string, rememberMe: boolean) {
  if (rememberMe) {
    localStorage.setItem('auth_token', token);
    sessionStorage.removeItem('auth_token');
  } else {
    sessionStorage.setItem('auth_token', token);
    localStorage.removeItem('auth_token');
  }
}

function clearPersistedTokens() {
  localStorage.removeItem('auth_token');
  sessionStorage.removeItem('auth_token');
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
   * Step 1: email + password + rememberMe. Resolves with `{ ok: true }` on full sign-in,
   * or `{ ok: false, requires2Fa: true, tempToken }` if the account has
   * 2FA enabled — caller must then invoke `verify2Fa(tempToken, code)`.
   */
  login: (identifier: string, password: string, rememberMe?: boolean) => Promise<LoginStepResult>;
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
  const rememberMeRef = useRef(false);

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
  // A 4-second hard timeout ensures that when the network is unreachable
  // (common on Android before the backend responds), `ready` is still set
  // and the user sees the Login page instead of a blank white screen.
  useEffect(() => {
    let cancelled = false;
    const BOOT_TIMEOUT_MS = 4000;

    const boot = async () => {
      const timeout = new Promise<void>((resolve) =>
        setTimeout(() => resolve(), BOOT_TIMEOUT_MS)
      );

      const attempt = (async () => {
        try {
          await primeCsrfToken();
        } catch {/* non-fatal */}
        try {
          const { user: u } = await authApi.me();
          if (!cancelled) setUser(userFromPayload(u));
        } catch {
          // 401 / no cookie / invalid token → clear both storages
          if (!cancelled) clearPersistedTokens();
          if (!cancelled) setUser(null);
        }
      })();

      // Wait for whichever finishes first — the boot attempt or the timeout.
      await Promise.race([attempt, timeout]);
      if (!cancelled) setReady(true);
    };

    boot();
    return () => { cancelled = true; };
  }, []);


  // Global 401 interceptor: when any API call returns 401 and there is an
  // active session (userRef.current !== null), the session has expired on
  // the server. Clear local state and hard-navigate to /login so the user
  // cannot remain on a protected page with a stale session.
  useEffect(() => {
    const unsub = sessionStore.subscribe(() => {
      clearPersistedTokens();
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

  const login = async (identifier: string, password: string, rememberMe = false): Promise<LoginStepResult> => {
    rememberMeRef.current = rememberMe;
    const res: any = await authApi.login({ identifier, email: identifier, phone: identifier, password, rememberMe });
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
    if (res?.token) {
      persistToken(res.token, rememberMe);
    }
    setUser(userFromPayload(res.user));
    return { ok: true };
  };

  const verify2Fa = async (tempToken: string, code: string) => {
    const res: any = await authApi.verify2Fa({ tempToken, code });
    sessionStore.reset();
    if (res?.token) {
      persistToken(res.token, rememberMeRef.current);
    }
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
    if (res?.token) {
      persistToken(res.token, rememberMeRef.current);
    }
    setUser(userFromPayload(res.user));
    return { ok: true };
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      /* even if the server call fails, drop local state */
    }
    clearPersistedTokens();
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
    if (perms[key] === false) return false;
    // Also honour the legacy flat `permissions` array (e.g. ['page:attendance', 'page:staff'])
    const permArray: string[] = (user as any).permissions ?? [];
    if (permArray.includes('*') || permArray.includes('all')) return true;
    if (permArray.includes(key)) return true;

    // Granular shift management permissions (MANAGE_SHIFTS / APPROVE_SHIFTS)
    if (key === 'MANAGE_SHIFTS' || key === 'APPROVE_SHIFTS') {
      if (perms['MANAGE_SHIFTS'] === false || perms['APPROVE_SHIFTS'] === false || perms['shifts:manage'] === false || perms['action:shifts:approve'] === false) return false;
      if (perms['MANAGE_SHIFTS'] === true || perms['APPROVE_SHIFTS'] === true || perms['shifts:manage'] === true || perms['action:shifts:approve'] === true) return true;
      if (permArray.includes('MANAGE_SHIFTS') || permArray.includes('APPROVE_SHIFTS') || permArray.includes('shifts:manage') || permArray.includes('action:shifts:approve')) return true;
      const roleUpper = (user.role || (user as any).roleName || '').toUpperCase();
      const isHr = roleUpper === 'HR' || roleUpper === 'HR_MANAGER' || roleUpper === 'HR MANAGER' || roleUpper.includes('سەرچاوە');
      if (isHr) return true;
    }
    // Fall back to default pages registered for this user's role
    if (key.startsWith('page:')) {
      const pageKey = key.replace('page:', '');
      const defaultPages = getDefaultPagesForRole(user.role);
      return defaultPages.includes(pageKey);
    }
    return false;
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
