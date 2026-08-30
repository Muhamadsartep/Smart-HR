/**
 * Tiny pub/sub store for the "session expired" signal.
 *
 * Lives outside React so the fetch wrapper in api.ts can fire it without
 * importing AuthContext (which would create a circular dependency).
 *
 * AuthContext subscribes on mount and clears local state + redirects to
 * /login whenever the store fires — but only when a user is currently
 * logged in (the boot-time GET /api/auth/me 401 is ignored because there
 * is no active session yet at that point).
 */
type Listener = () => void;

let fired = false;
const listeners = new Set<Listener>();
const forbiddenListeners = new Set<Listener>();

export const sessionStore = {
  /**
   * Signal that the server returned 401 on an authenticated request.
   * De-bounced: only the first call per page-load propagates to listeners;
   * subsequent 401s (e.g. concurrent inflight requests) are silently dropped
   * so AuthContext doesn't try to navigate multiple times.
   */
  signalExpired: () => {
    if (fired) return;
    fired = true;
    listeners.forEach(l => { try { l(); } catch { /* noop */ } });
  },

  /**
   * Signal that the server returned 403 Forbidden.
   * Used to trigger a background session refresh without logging the user out.
   */
  signalForbidden: () => {
    forbiddenListeners.forEach(l => { try { l(); } catch { /* noop */ } });
  },

  /** Reset the de-bounce flag — called by AuthContext after a successful login. */
  reset: () => {
    fired = false;
  },

  subscribe: (l: Listener) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },

  subscribeForbidden: (l: Listener) => {
    forbiddenListeners.add(l);
    return () => forbiddenListeners.delete(l);
  },
};
