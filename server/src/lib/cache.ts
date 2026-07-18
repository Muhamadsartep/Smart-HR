/**
 * Lightweight in-memory TTL cache.
 *
 * Designed for data that is read frequently but changes rarely:
 *   - Department lists per tenant        (TTL: 5 min)
 *   - Role lists per tenant              (TTL: 5 min)
 *   - Tenant geofence settings           (TTL: 10 min)
 *
 * Usage:
 *   import cache from '../lib/cache.js';
 *
 *   // read
 *   const hit = cache.get<Department[]>('departments:tenantId');
 *
 *   // write
 *   cache.set('departments:tenantId', data);
 *
 *   // invalidate (e.g. after a mutation)
 *   cache.invalidate('departments:tenantId');
 *   cache.invalidatePrefix('departments:');   // wipe all department keys
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class InMemoryCache {
  private store = new Map<string, CacheEntry<unknown>>();

  /** Default TTL in milliseconds (5 minutes) */
  private readonly DEFAULT_TTL = 5 * 60 * 1000;

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key) as CacheEntry<T> | undefined;
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set<T>(key: string, value: T, ttlMs: number = this.DEFAULT_TTL): void {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  invalidate(key: string): void {
    this.store.delete(key);
  }

  /** Delete every key that starts with the given prefix */
  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) this.store.delete(key);
    }
  }

  /** Current number of live (non-expired) entries */
  size(): number {
    const now = Date.now();
    let count = 0;
    for (const entry of this.store.values()) {
      if (entry.expiresAt > now) count++;
    }
    return count;
  }
}

const cache = new InMemoryCache();
export default cache;

// ── Typed helpers for common cache keys ──────────────────────────────────────

export const CacheKeys = {
  departments: (tenantId: string) => `departments:${tenantId}`,
  roles:       (tenantId: string) => `roles:${tenantId}`,
  geofence:    (tenantId: string) => `geofence:${tenantId}`,
};

export const CacheTTL = {
  DEPARTMENTS: 5  * 60 * 1000,   // 5 min
  ROLES:       5  * 60 * 1000,   // 5 min
  GEOFENCE:    10 * 60 * 1000,   // 10 min
};
