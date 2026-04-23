/**
 * Tiny reference-counted pub/sub store for the global loading overlay.
 *
 * Lives outside React so api helpers and non-component code can flip it
 * without importing any React-only code (avoids circular deps with contexts).
 *
 * Reference-counted: nested show/hide pairs resolve correctly.
 *   loadingStore.show()  count: 0→1 → fires listeners(true)
 *   loadingStore.show()  count: 1→2 → noop (still visible)
 *   loadingStore.hide()  count: 2→1 → noop (still visible)
 *   loadingStore.hide()  count: 1→0 → fires listeners(false)
 */
type Listener = (loading: boolean) => void;

let count = 0;
const listeners = new Set<Listener>();

function notify() {
  const on = count > 0;
  listeners.forEach(l => { try { l(on); } catch { /* noop */ } });
}

export const loadingStore = {
  /** Increment the counter — overlay becomes visible. */
  show: () => {
    count++;
    notify();
  },
  /** Decrement the counter — overlay hides when it reaches zero. */
  hide: () => {
    count = Math.max(0, count - 1);
    notify();
  },
  /** Force-reset to zero (use in error recovery to avoid stuck overlays). */
  reset: () => {
    if (count === 0) return;
    count = 0;
    notify();
  },
  /** Current visibility state. */
  get: () => count > 0,
  /** Subscribe to visibility changes. Returns an unsubscribe function. */
  subscribe: (l: Listener): (() => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

/**
 * Convenience wrapper: shows the overlay for the duration of `fn`,
 * hides it when `fn` resolves or rejects.
 *
 * Usage:
 *   const result = await withLoading(() => api.createEmployee(data));
 */
export async function withLoading<T>(fn: () => Promise<T>): Promise<T> {
  loadingStore.show();
  try {
    return await fn();
  } finally {
    loadingStore.hide();
  }
}
