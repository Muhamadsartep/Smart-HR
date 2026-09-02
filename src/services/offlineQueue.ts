/**
 * IndexedDB-backed offline queue for clock-in / clock-out actions.
 *
 * Workers in areas with no connectivity have their actions persisted here
 * and flushed automatically once the device reconnects.
 *
 * DB name  : hris-db
 * Store    : offline-queue
 * Key path : id (auto-increment integer)
 */

const DB_NAME    = 'hris-db';
const STORE_NAME = 'offline-queue';
const DB_VERSION = 1;

export type ActionType = 'clock-in' | 'clock-out' | 'pause' | 'resume';

export interface QueueEntry {
  id?:       number;                   // assigned by IndexedDB on insert
  userId:    string;                   // the employee who queued the action
  type:      ActionType;
  payload:   Record<string, unknown>;  // verbatim body sent to the API
  timestamp: number;                   // Date.now() at enqueue time
}

// Module-level cache to avoid reopening on every call
let _db: IDBDatabase | null = null;

function openDB(): Promise<IDBDatabase> {
  if (_db) return Promise.resolve(_db);

  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
      }
    };

    req.onsuccess = (event) => {
      _db = (event.target as IDBOpenDBRequest).result;
      // Clear the cached reference if the connection closes unexpectedly
      _db!.onclose = () => { _db = null; };
      resolve(_db!);
    };

    req.onerror = () => reject(req.error);
  });
}

/** Persist a new action to the queue. Same user+type is merged so reconnect cannot double-punch. */
export async function enqueue(
  entry: Omit<QueueEntry, 'id' | 'timestamp'>,
): Promise<void> {
  if (!entry.userId) throw new Error('offlineQueue.enqueue: userId is required');
  const db = await openDB();
  const existing = (await dequeueAll()).filter(
    e => e.userId === entry.userId && e.type === entry.type,
  );

  if (existing.length > 0) {
    const keepFirst = entry.type === 'clock-in';
    const target = keepFirst ? existing[0] : existing[existing.length - 1];
    const extras = keepFirst ? existing.slice(1) : existing.slice(0, -1);
    for (const extra of extras) {
      if (extra.id != null) await remove(extra.id);
    }
    return new Promise((resolve, reject) => {
      const tx    = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const merged: QueueEntry = {
        ...target,
        payload: { ...target.payload, ...entry.payload },
        timestamp: keepFirst ? target.timestamp : Date.now(),
      };
      const req = store.put(merged);
      req.onsuccess = () => resolve();
      req.onerror   = () => reject(req.error);
    });
  }

  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req   = store.add({ ...entry, timestamp: Date.now() });
    req.onsuccess = () => resolve();
    req.onerror   = () => reject(req.error);
  });
}

/** Return all queued entries in insertion order (oldest first). */
export async function dequeueAll(): Promise<QueueEntry[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req   = store.getAll();
    req.onsuccess = () => resolve(req.result as QueueEntry[]);
    req.onerror   = () => reject(req.error);
  });
}

/** Remove a specific entry by its auto-increment id. */
export async function remove(id: number): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req   = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror   = () => reject(req.error);
  });
}

/** Return the count of pending queued actions. */
export async function count(): Promise<number> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx    = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req   = store.count();
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}
