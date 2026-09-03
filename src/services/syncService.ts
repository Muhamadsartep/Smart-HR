/**
 * Background sync service.
 *
 * Flushes the IndexedDB offline queue to the backend when:
 *   1. The app comes back online  ('online' event)
 *   2. The app starts up while already online  (startSyncService)
 *   3. The browser Background Sync API fires   (Chrome / Android)
 *
 * Flush strategy (oldest-first, one at a time):
 *   success  → remove from queue, show success toast
 *   4xx ≠ 401 → remove from queue (non-retryable), show error toast
 *   401      → stop flushing (global session interceptor redirects to login)
 *   network  → stop flushing, retry on next 'online' event
 */
import { toast } from 'sonner';
import { dequeueAll, remove, type QueueEntry } from './offlineQueue';
import { attendanceApi, primeCsrfToken } from './api';

// Set by AuthContext whenever the authenticated user changes.
// flushQueue only processes entries belonging to this user.
let _currentUserId: string | null = null;

// Incremented on every auth state change. Each flush snapshots the epoch at
// start and aborts if the epoch changes mid-flight, preventing a session
// change from causing one user's entry to be submitted under another's session.
let _authEpoch = 0;

/** Read the current auth epoch — used by foreground GPS callbacks to detect mid-flight session changes. */
export function getAuthEpoch(): number { return _authEpoch; }

/** Call from AuthContext on every user state change (login / logout / boot). */
export function setCurrentUser(userId: string | null): void {
  _currentUserId = userId;
  _authEpoch++;                                  // invalidate any in-progress flush
  if (userId && navigator.onLine) void flushQueue();
}

let _flushing = false;

/**
 * Rebuild a queued punch for submission.
 *
 * A worker in a network dead zone must not be marked late for the minutes the
 * connection took to come back, so the tap time recorded at enqueue is sent as
 * `offlineTimestamp`. The backend accepts it only alongside `offlineSync`, only
 * within its own sanity bounds, and flags the row for HR review either way.
 */
function asDeferredPunch(entry: QueueEntry): Record<string, unknown> {
  const { offlineTimestamp: _stale, ...rest } = entry.payload ?? {};
  return {
    ...rest,
    offlineSync: true,
    offlineTimestamp: new Date(entry.timestamp).toISOString(),
  };
}

async function flushQueue(): Promise<void> {
  if (_flushing) return;
  // No authenticated user — nothing safe to flush
  if (!_currentUserId) return;
  _flushing = true;

  // Snapshot both identity and epoch so mid-flight auth changes are detectable
  const userId = _currentUserId;
  const epoch  = _authEpoch;

  try {
    // Re-prime the CSRF cookie — it may have expired while offline.
    // Do this before reading the queue so auth is valid for every entry.
    try { await primeCsrfToken(); } catch { /* non-fatal */ }

    // Abort immediately if auth changed during the async CSRF call
    if (_currentUserId !== userId || _authEpoch !== epoch) return;

    const allEntries = await dequeueAll();
    // Only flush entries that belong to the currently authenticated user.
    // Entries from other users (shared device) remain in the queue until
    // the matching user logs back in.
    const entries = allEntries.filter(e => e.userId === userId);
    if (entries.length === 0) return;

    for (const entry of entries) {
      // Re-validate auth identity before every submission — a logout/login
      // that happens during the loop would otherwise submit under the wrong session.
      if (_currentUserId !== userId || _authEpoch !== epoch) break;

      try {
        const payload = asDeferredPunch(entry);
        if (entry.type === 'clock-in') {
          await attendanceApi.clockIn(payload as any);
        } else if (entry.type === 'pause') {
          await attendanceApi.pause(payload as any);
        } else if (entry.type === 'resume') {
          await attendanceApi.resume(payload as any);
        } else {
          await attendanceApi.clockOut(payload as any);
        }

        // Re-check epoch after the async API call before touching the queue
        if (_currentUserId !== userId || _authEpoch !== epoch) break;

        await remove(entry.id!);
        toast.success('Offline action synced ✓');
      } catch (err: any) {
        if (err?.status === 401) {
          break;
        }
        // Duplicate punch: the server already has this clock-in/out. Treat as synced.
        if (err?.status === 409) {
          if (_currentUserId === userId && _authEpoch === epoch) {
            await remove(entry.id!);
          }
          toast.success('Offline action already on server ✓');
          continue;
        }
        if (err?.status && err.status >= 400 && err.status < 500) {
          if (_currentUserId === userId && _authEpoch === epoch) {
            await remove(entry.id!);
          }
          toast.error(
            `Sync failed (${entry.type}): ${err.rawMessage || err.message || 'Server error'}`,
          );
        } else {
          break;
        }
      }
    }
  } finally {
    _flushing = false;
  }
}

let _started = false;

/**
 * Call once at app boot (inside App component's useEffect).
 * Safe to call multiple times — subsequent calls are no-ops.
 */
export function startSyncService(): void {
  if (_started) return;
  _started = true;

  window.addEventListener('online', () => { void flushQueue(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) void flushQueue();
  });
  window.setInterval(() => {
    if (navigator.onLine) void flushQueue();
  }, 60_000);

  if (navigator.onLine) void flushQueue();
}

/** Manual flush — used after login or from the attendance screen. */
export function flushOfflineQueue(): Promise<void> {
  return flushQueue();
}
