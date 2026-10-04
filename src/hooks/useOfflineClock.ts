/**
 * Offline-aware clock-in / clock-out hook.
 *
 * Tries the live API first. On a network failure (ApiError status 0 or
 * navigator.onLine === false) the action is saved to IndexedDB and will
 * be auto-synced by syncService when connectivity returns.
 *
 * Server-side errors (4xx / 5xx) are re-thrown so the caller can surface
 * them to the user immediately — they are not queued.
 *
 * A live punch sends no clock reading — the server stamps it. The tap time of a
 * queued punch is preserved by offlineQueue and attached by syncService at flush
 * time, so a network dead zone never reads as lateness.
 */
import { attendanceApi } from '../services/api';
import { enqueue } from '../services/offlineQueue';
import { useAuth } from '../contexts/AuthContext';

export type ClockStatus = 'synced' | 'queued';

export interface ClockResult {
  status:  ClockStatus;
  message: string;
  record?: any;
}

export interface ClockInOptions {
  latitude:   number;
  longitude:  number;
  shiftType?: 'DAY' | 'NIGHT';
  notes?:     string;
}

export interface ClockOutOptions {
  latitude?:  number;
  longitude?: number;
}

export function useOfflineClock() {
  const { user } = useAuth();

  // ── Clock In ───────────────────────────────────────────────────────────────
  const clockIn = async (options: ClockInOptions): Promise<ClockResult> => {
    if (!user?.id) throw new Error('Not authenticated');

    const payload: Record<string, unknown> = {
      employeeId: user.id,
      latitude:   options.latitude,
      longitude:  options.longitude,
    };
    if (options.shiftType) payload.shiftType = options.shiftType;
    if (options.notes)     payload.notes     = options.notes;

    try {
      const result = await attendanceApi.clockIn(payload as any);
      return {
        status:  'synced',
        message: result.message ?? 'Clock-in recorded',
        record:  result.record,
      };
    } catch (err: any) {
      // Status 0 = fetch rejected (offline / DNS / timeout)
      if (err?.status === 0 || !navigator.onLine) {
        await enqueue({ type: 'clock-in', userId: user.id, payload });
        return { status: 'queued', message: 'Saved offline — will sync when connected' };
      }
      throw err; // 4xx / 5xx — surface to the caller
    }
  };

  // ── Clock Out ──────────────────────────────────────────────────────────────
  const clockOut = async (options: ClockOutOptions = {}): Promise<ClockResult> => {
    if (!user?.id) throw new Error('Not authenticated');

    const payload: Record<string, unknown> = {
      employeeId: user.id,
      ...(options.latitude != null ? { latitude: options.latitude } : {}),
      ...(options.longitude != null ? { longitude: options.longitude } : {}),
    };

    try {
      const result = await attendanceApi.clockOut(payload as any);
      return {
        status:  'synced',
        message: result.message ?? 'Clock-out recorded',
        record:  result.record,
      };
    } catch (err: any) {
      if (err?.status === 0 || !navigator.onLine) {
        await enqueue({ type: 'clock-out', userId: user.id, payload });
        return { status: 'queued', message: 'Saved offline — will sync when connected' };
      }
      throw err;
    }
  };

  // ── Pause ──────────────────────────────────────────────────────────────
  const pause = async (options: ClockOutOptions): Promise<ClockResult> => {
    if (!user?.id) throw new Error('Not authenticated');

    const payload: Record<string, unknown> = {
      employeeId: user.id,
      latitude:   options.latitude,
      longitude:  options.longitude,
    };

    try {
      const result = await attendanceApi.pause(payload as any);
      return {
        status:  'synced',
        message: result.message ?? 'Break started',
        record:  result.record,
      };
    } catch (err: any) {
      if (err?.status === 0 || !navigator.onLine) {
        await enqueue({ type: 'pause', userId: user.id, payload });
        return { status: 'queued', message: 'Saved offline — will sync when connected' };
      }
      throw err;
    }
  };

  // ── Resume ─────────────────────────────────────────────────────────────
  const resume = async (options: ClockOutOptions): Promise<ClockResult> => {
    if (!user?.id) throw new Error('Not authenticated');

    const payload: Record<string, unknown> = {
      employeeId: user.id,
      latitude:   options.latitude,
      longitude:  options.longitude,
    };

    try {
      const result = await attendanceApi.resume(payload as any);
      return {
        status:  'synced',
        message: result.message ?? 'Break ended',
        record:  result.record,
      };
    } catch (err: any) {
      if (err?.status === 0 || !navigator.onLine) {
        await enqueue({ type: 'resume', userId: user.id, payload });
        return { status: 'queued', message: 'Saved offline — will sync when connected' };
      }
      throw err;
    }
  };

  return { clockIn, clockOut, pause, resume };
}
