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

function tokenToUser(token: string): User | null {
  const payload = decodeJwt(token);
  if (!payload) return null;
  // Check expiry
  if (payload.exp && Date.now() / 1000 > payload.exp) return null;
  return {
    id: payload.sub,
    email: payload.email,
    name: payload.name,
    role: payload.role as UserRole,
    departmentId: payload.departmentId,
    avatar: payload.avatar,
    annualLeaveBalance: payload.annualLeaveBalance,
    sickLeaveBalance: payload.sickLeaveBalance,
    allowedPages: payload.allowedPages ?? [],
  };
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  updateSession: (newToken: string) => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  // Restore session from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (stored) {
      const restored = tokenToUser(stored);
      if (restored) {
        setToken(stored);
        setUser(restored);
      } else {
        localStorage.removeItem(TOKEN_KEY);
      }
    }
    setReady(true);
  }, []);

  const login = async (email: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Login failed');
    }

    const { token: jwt, user: userData } = data;
    localStorage.setItem(TOKEN_KEY, jwt);
    setToken(jwt);
    setUser({
      id: userData.id,
      email: userData.email,
      name: userData.name,
      role: userData.role as UserRole,
      departmentId: userData.departmentId,
      avatar: userData.avatar,
      annualLeaveBalance: userData.annualLeaveBalance,
      sickLeaveBalance: userData.sickLeaveBalance,
      allowedPages: userData.allowedPages ?? [],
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

  // Don't render children until we've checked localStorage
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
