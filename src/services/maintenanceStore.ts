// Tiny pub/sub store for the global maintenance flag.
// Lives outside React so the fetch wrapper in api.ts can flip it without
// importing any React-only code (and risk a circular dep with AuthContext).
type Listener = (on: boolean) => void;

let on = false;
const listeners = new Set<Listener>();

export const maintenanceStore = {
  get: () => on,
  set: (v: boolean) => {
    if (on === v) return;
    on = v;
    listeners.forEach(l => { try { l(v); } catch { /* noop */ } });
  },
  subscribe: (l: Listener) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
