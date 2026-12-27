import React, { createContext, useContext, useState, useEffect, useRef, ReactNode, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { UserRole } from '../types';
import { documentsApi, shiftSwapsApi, announcementsApi } from '../services/api';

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
  readAnnouncementIds: Set<string>;
  isAnnouncementRead: (id: string) => boolean;
  markAnnouncementAsRead: (id: string) => void;
  markAllAnnouncementsAsRead: () => void;
  refreshAnnouncements: () => Promise<void>;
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

const LS_READ_NOTIFS = 'shahd_read_notifications';

function getLocalReadIds(): Set<string> {
  try {
    const raw = localStorage.getItem(LS_READ_NOTIFS);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch {}
  return new Set();
}

function saveLocalReadIds(ids: Set<string>) {
  try {
    localStorage.setItem(LS_READ_NOTIFS, JSON.stringify(Array.from(ids)));
  } catch {}
}

export const NotificationProvider: React.FC<NotificationProviderProps> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [readAnnouncementIds, setReadAnnouncementIds] = useState<Set<string>>(() => getLocalReadIds());

  const fetchedRef = useRef(false);

  const isDriverUser =
    user?.role === UserRole.DRIVER ||
    (user?.roleName || '').toUpperCase() === 'DRIVER' ||
    user?.roleName === 'شۆفێر';
  const isPortalRoute =
    location.pathname.startsWith('/driver') ||
    location.pathname.startsWith('/parent') ||
    (typeof window !== 'undefined' &&
      (window.location.pathname.startsWith('/driver') ||
        window.location.pathname.startsWith('/parent')));
  const skipHrRequests = !isAuthenticated || !user || isDriverUser || isPortalRoute;

  // ── Fetch announcements as notifications ──────────────────────────────────
  const fetchAnnouncements = useCallback(async () => {
    if (skipHrRequests) return;
    try {
      const announcements = await announcementsApi.getAll();
      const localReads = getLocalReadIds();

      setReadAnnouncementIds(prev => {
        const next = new Set(prev);
        announcements.forEach(a => {
          if (a.isRead) {
            next.add(a.id);
            next.add(`ann-${a.id}`);
          }
        });
        saveLocalReadIds(next);
        return next;
      });

      const annNotifs: Notification[] = announcements.map(ann => {
        const isRead = !!ann.isRead || localReads.has(`ann-${ann.id}`) || localReads.has(ann.id);
        return {
          id: `ann-${ann.id}`,
          title: ann.title,
          message: ann.content.length > 90 ? `${ann.content.slice(0, 90)}...` : ann.content,
          type: 'info',
          timestamp: new Date(ann.createdAt),
          read: isRead,
          link: '/announcements',
        };
      });

      setNotifications(prev => {
        const nonAnn = prev.filter(n => !n.id.startsWith('ann-'));
        return [...annNotifs, ...nonAnn];
      });
    } catch (err) {
      console.error('Failed to fetch announcements for notifications:', err);
    }
  }, [skipHrRequests]);

  useEffect(() => {
    if (skipHrRequests) {
      fetchedRef.current = false;
      setNotifications([]);
      return;
    }
    fetchAnnouncements();
    const interval = setInterval(fetchAnnouncements, 45_000);
    return () => clearInterval(interval);
  }, [skipHrRequests, fetchAnnouncements]);

  // ── Fetch expiry notifications ─────────────────────────────────────────────
  useEffect(() => {
    if (skipHrRequests) {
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

        const localReads = getLocalReadIds();
        const expiryNotifs: Notification[] = expiring.map(emp => ({
          id: `expiry-${emp.id}`,
          title: emp.daysLeft <= 7 ? '🚨 License Expiring Critically' : '⚠️ License Expiring Soon',
          message: `${emp.firstName} ${emp.lastName} (${emp.jobTitle}) — ${emp.department.name} — expires in ${emp.daysLeft} day${emp.daysLeft !== 1 ? 's' : ''}`,
          type: emp.daysLeft <= 7 ? 'error' : 'warning',
          timestamp: new Date(),
          read: localReads.has(`expiry-${emp.id}`),
          link: '/staff',
        }));

        setNotifications(prev => {
          const existingIds = new Set(prev.map(n => n.id));
          const fresh = expiryNotifs.filter(n => !existingIds.has(n.id));
          return [...fresh, ...prev];
        });
      } catch {}
    };

    fetchExpiryNotifications();
  }, [skipHrRequests]);

  // ── Shift-swap status change notifications (poll every 30s) ────────────────
  const swapStatusRef = useRef<Record<string, string>>({});

  useEffect(() => {
    if (skipHrRequests || !user?.id) return;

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
      } catch {}
    };

    checkSwaps();
    const interval = setInterval(checkSwaps, 30_000);
    return () => clearInterval(interval);
  }, [skipHrRequests, user?.id]);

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

  // ── Mark single notification as read (Instant 0ms UI update) ───────────────
  const markAsRead = (id: string) => {
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)));

    const rawAnnId = id.startsWith('ann-') ? id.replace('ann-', '') : id;
    setReadAnnouncementIds(prev => {
      const next = new Set(prev);
      next.add(id);
      next.add(rawAnnId);
      saveLocalReadIds(next);
      return next;
    });

    if (!skipHrRequests && (id.startsWith('ann-') || !id.includes('-'))) {
      announcementsApi.markAsRead(rawAnnId).catch(() => {});
    }
  };

  // ── Mark all notifications as read (Instant 0ms UI update) ──────────────────
  const markAllAsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));

    setReadAnnouncementIds(prev => {
      const next = new Set(prev);
      notifications.forEach(n => {
        next.add(n.id);
        if (n.id.startsWith('ann-')) next.add(n.id.replace('ann-', ''));
      });
      saveLocalReadIds(next);
      return next;
    });

    if (!skipHrRequests) {
      announcementsApi.markAllAsRead().catch(() => {});
    }
  };

  // ── Announcement specific helpers for Announcements page ────────────────────
  const isAnnouncementRead = (id: string): boolean => {
    return readAnnouncementIds.has(id) || readAnnouncementIds.has(`ann-${id}`);
  };

  const markAnnouncementAsRead = (id: string) => {
    markAsRead(`ann-${id}`);
  };

  const markAllAnnouncementsAsRead = () => {
    markAllAsRead();
  };

  const clearNotification = (id: string) =>
    setNotifications(prev => prev.filter(n => n.id !== id));

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        addNotification,
        markAsRead,
        markAllAsRead,
        clearNotification,
        readAnnouncementIds,
        isAnnouncementRead,
        markAnnouncementAsRead,
        markAllAnnouncementsAsRead,
        refreshAnnouncements: fetchAnnouncements,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};
