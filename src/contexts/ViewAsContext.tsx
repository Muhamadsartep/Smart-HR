import React, { createContext, useContext, useState, ReactNode, useCallback } from 'react';
import { User } from '../types';
import { useAuth } from './AuthContext';

interface ViewAsContextType {
  viewAsUser: User | null;
  isViewAsMode: boolean;
  setViewAs: (user: User) => void;
  clearViewAs: () => void;
}

const ViewAsContext = createContext<ViewAsContextType | undefined>(undefined);

export function ViewAsProvider({ children }: { children: ReactNode }) {
  const [viewAsUser, setViewAsState] = useState<User | null>(null);

  const setViewAs = useCallback((user: User) => {
    setViewAsState(user);
  }, []);

  const clearViewAs = useCallback(() => {
    setViewAsState(null);
  }, []);

  return (
    <ViewAsContext.Provider
      value={{
        viewAsUser,
        isViewAsMode: viewAsUser !== null,
        setViewAs,
        clearViewAs,
      }}
    >
      {children}
    </ViewAsContext.Provider>
  );
}

export function useViewAs() {
  const ctx = useContext(ViewAsContext);
  if (!ctx) throw new Error('useViewAs must be used within ViewAsProvider');
  return ctx;
}

export function useEffectiveUser(): User | null {
  const { user } = useAuth();
  const { viewAsUser } = useViewAs();
  return viewAsUser ?? user;
}
