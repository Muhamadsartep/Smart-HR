import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';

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

  // On mount, fetch expiring licenses and inject as notifications
  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;

    const fetchExpiryNotifications = async () => {
      try {
        const res = await fetch('/api/documents/expiring?days=30');
        if (!res.ok) return;
        const expiring: Array<{
          id: string; firstName: string; lastName: string;
          jobTitle: string; daysLeft: number; department: { name: string };
        }> = await res.json();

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
        // Silent fail — backend may not be ready yet
      }
    };

    fetchExpiryNotifications();
  }, []);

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
