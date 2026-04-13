import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { documentsApi, shiftSwapsApi } from '../services/api';

export type NotificationType = 'info' | 'warning' | 'success' | 'error';

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  timestamp: Date;
  read: boolean;
  link?: string;
}

interface NotificationContextType {
  notifications: Notification[];
  unreadCount: number;
  addNotification: (notification: Omit<Notification, 'id' | 'timestamp' | 'read'>) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearNotification: (id: string) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotifications must be used within a NotificationProvider');
  return context;
};

interface NotificationProviderProps {
  children: ReactNode;
}

export const NotificationProvider: React.FC<NotificationProviderProps> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([
    {
      id: 'sys-1',
      title: 'Policy Update',
      message: 'The remote work policy has been updated. Please review the changes.',
      type: 'info',
      timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2),
      read: false,
      link: '/compliance',
    },
    {
      id: 'sys-2',
      title: 'Payroll Processed',
      message: 'February payroll has been successfully processed.',
      type: 'success',
      timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24),
      read: true,
      link: '/payroll',
    },
  ]);

  const fetchedRef = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) {
      fetchedRef.current = false;
      setNotifications(prev => prev.filter(n => !n.id.startsWith('expiry-')));
      return;
    }
    if (fetchedRef.current) return;
    fetchedRef.current = true;

    const fetchExpiryNotifications = async () => {
      try {
        const expiring = await documentsApi.getExpiring(30);

        if (expiring.length === 0) return;

        const expiryNotifs: Notification[] = expiring.map(emp => ({
          id: `expiry-${emp.id}`,
          title: emp.daysLeft <= 7 ? '🚨 License Expiring Critically' : '⚠️ License Expiring Soon',
          message: `${emp.firstName} ${emp.lastName} (${emp.jobTitle}) — ${emp.department.name} — expires in ${emp.daysLeft} day${emp.daysLeft !== 1 ? 's' : ''}`,
          type: emp.daysLeft <= 7 ? 'error' : 'warning',
          timestamp: new Date(),
          read: false,
          link: '/staff',
        }));

        setNotifications(prev => {
          const existingIds = new Set(prev.map(n => n.id));
          const fresh = expiryNotifs.filter(n => !existingIds.has(n.id));
          return [...fresh, ...prev];
        });
      } catch {
      }
    };

    fetchExpiryNotifications();
  }, [isAuthenticated]);

  // ── Shift-swap status change notifications (poll every 30s) ─────
  const swapStatusRef = useRef<Record<string, string>>({});

  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;

    const STATUS_LABELS: Record<string, { title: string; message: string; type: NotificationType }> = {
      PENDING_DEPT_HEAD: {
        title: 'هاوکارەکەت پەسەندی کرد',
        message: 'داواکاری گۆڕینەوەی شفتەکەت بۆ سەرپەرشتی بەشەکەت نێردرا.',
        type: 'info',
      },
      PENDING_HR: {
        title: 'سەرپەرشتی بەش پەسەندی کرد',
        message: 'داواکاری گۆڕینەوەی شفتەکەت بۆ بەشی کارمەندان نێردرا.',
        type: 'info',
      },
      APPROVED: {
        title: '✅ داواکاری گۆڕینەوەی شفت پەسەندکرا',
        message: 'داواکاری گۆڕینەوەی شفتەکەت کۆتایی پەسەندکرا.',
        type: 'success',
      },
      REJECTED: {
        title: '❌ داواکاری گۆڕینەوەی شفت ڕەتکرایەوە',
        message: 'داواکاری گۆڕینەوەی شفتەکەت ڕەتکرایەوە.',
        type: 'error',
      },
    };

    const checkSwaps = async () => {
      try {
        const swaps: any[] = await shiftSwapsApi.getAll();
        const mySwaps = swaps.filter(s => String(s.requesterId) === String(user.id));

        mySwaps.forEach(swap => {
          const prev = swapStatusRef.current[swap.id];
          const curr = swap.status;

          if (prev !== undefined && prev !== curr && STATUS_LABELS[curr]) {
            const { title, message, type } = STATUS_LABELS[curr];
            setNotifications(existing => {
              const notifId = `swap-${swap.id}-${curr}`;
              if (existing.some(n => n.id === notifId)) return existing;
              return [
                {
                  id: notifId,
                  title,
                  message,
                  type,
                  timestamp: new Date(),
                  read: false,
                  link: '/shift-swaps',
                },
                ...existing,
              ];
            });
          }

          swapStatusRef.current[swap.id] = curr;
        });
      } catch {
      }
    };

    checkSwaps();
    const interval = setInterval(checkSwaps, 30_000);
    return () => clearInterval(interval);
  }, [isAuthenticated, user?.id]);

  const unreadCount = notifications.filter(n => !n.read).length;

  const addNotification = (notification: Omit<Notification, 'id' | 'timestamp' | 'read'>) => {
    setNotifications(prev => [
      {
        ...notification,
        id: Math.random().toString(36).substr(2, 9),
        timestamp: new Date(),
        read: false,
      },
      ...prev,
    ]);
  };

  const markAsRead = (id: string) =>
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)));

  const markAllAsRead = () =>
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));

  const clearNotification = (id: string) =>
    setNotifications(prev => prev.filter(n => n.id !== id));

  return (
    <NotificationContext.Provider value={{ notifications, unreadCount, addNotification, markAsRead, markAllAsRead, clearNotification }}>
      {children}
    </NotificationContext.Provider>
  );
};
