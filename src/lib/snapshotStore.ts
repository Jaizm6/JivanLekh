import type { EncryptedVaultEnvelope } from '../types/jivanlekh';

export interface SnapshotContentPayload {
  payloadJson?: string;
  encryptedEnvelope?: EncryptedVaultEnvelope;
}

/**
 * Storage abstraction for backup snapshot payloads.
 * Browser builds default to IndexedDB; native Capacitor / Electron builds
 * can swap in a filesystem-backed implementation via setSnapshotStore().
 */
export interface SnapshotStore {
  isAvailable?(): Promise<boolean>;
  put(snapshotId: string, content: SnapshotContentPayload): Promise<void>;
  get(snapshotId: string): Promise<SnapshotContentPayload | null>;
  delete(snapshotId: string): Promise<void>;
}

const SNAPSHOT_DB_NAME = 'jivanlekh_snapshots_db_v1';
const SNAPSHOT_STORE_NAME = 'snapshot_contents';
export const SNAPSHOT_IDB_TIMEOUT_MS = 15_000;
let currentIdbTimeoutMs = SNAPSHOT_IDB_TIMEOUT_MS;

export function getSnapshotIdbTimeoutMs(): number {
  return currentIdbTimeoutMs;
}

export function setSnapshotIdbTimeoutMs(ms: number): void {
  currentIdbTimeoutMs =
    Number.isFinite(ms) && ms > 0 ? ms : SNAPSHOT_IDB_TIMEOUT_MS;
}

export function withIdbTimeout<T>(
  operationLabel: string,
  run: (
    resolve: (value: T) => void,
    reject: (reason?: unknown) => void
  ) => void,
  onTimeout?: () => void,
  timeoutMs: number = currentIdbTimeoutMs
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const effectiveTimeoutMs = Math.max(1, timeoutMs);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        onTimeout?.();
      } catch {
        // Ignore cleanup failures on timeout
      }
      const label =
        effectiveTimeoutMs >= 1000
          ? `${Math.round(effectiveTimeoutMs / 1000)} seconds`
          : `${effectiveTimeoutMs} ms`;
      reject(
        new Error(`IndexedDB ${operationLabel} timed out after ${label}.`)
      );
    }, effectiveTimeoutMs);

    const safeResolve = (value: T) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };

    const safeReject = (reason?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(reason);
    };

    try {
      run(safeResolve, safeReject);
    } catch (err) {
      safeReject(
        err instanceof Error ? err : new Error(`IndexedDB ${operationLabel} failed.`)
      );
    }
  });
}

function openSnapshotDb(
  timeoutMs: number = currentIdbTimeoutMs
): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(
      new Error('IndexedDB is unavailable in this environment.')
    );
  }
  return withIdbTimeout<IDBDatabase>(
    'open',
    (resolve, reject) => {
      const req = indexedDB.open(SNAPSHOT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SNAPSHOT_STORE_NAME)) {
          db.createObjectStore(SNAPSHOT_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error || new Error('Failed to open snapshot IndexedDB store.'));
    },
    undefined,
    timeoutMs
  );
}

export class IndexedDbSnapshotStore implements SnapshotStore {
  async isAvailable(): Promise<boolean> {
    if (typeof indexedDB === 'undefined') {
      return false;
    }
    let db: IDBDatabase | null = null;
    try {
      db = await openSnapshotDb();
      return true;
    } catch {
      return false;
    } finally {
      try {
        db?.close();
      } catch {
        // ignore close errors
      }
    }
  }

  async put(snapshotId: string, content: SnapshotContentPayload): Promise<void> {
    const deadline = Date.now() + currentIdbTimeoutMs;
    let db: IDBDatabase | null = null;
    try {
      db = await openSnapshotDb(deadline - Date.now());
      let tx: IDBTransaction | null = null;
      await withIdbTimeout<void>(
        'put',
        (resolve, reject) => {
          tx = db!.transaction(SNAPSHOT_STORE_NAME, 'readwrite');
          tx.objectStore(SNAPSHOT_STORE_NAME).put(content, snapshotId);
          tx.oncomplete = () => resolve();
          tx.onerror = () =>
            reject(tx!.error || new Error('Failed to save snapshot content to IndexedDB.'));
          tx.onabort = () =>
            reject(tx!.error || new Error('Snapshot IndexedDB write aborted.'));
        },
        () => {
          try {
            tx?.abort();
          } catch {
            // ignore abort error
          }
        },
        deadline - Date.now()
      );
    } finally {
      try {
        db?.close();
      } catch {
        // ignore close errors
      }
    }
  }

  async get(snapshotId: string): Promise<SnapshotContentPayload | null> {
    const deadline = Date.now() + currentIdbTimeoutMs;
    let db: IDBDatabase | null = null;
    try {
      db = await openSnapshotDb(deadline - Date.now());
      let tx: IDBTransaction | null = null;
      return await withIdbTimeout<SnapshotContentPayload | null>(
        'get',
        (resolve, reject) => {
          tx = db!.transaction(SNAPSHOT_STORE_NAME, 'readonly');
          const req = tx.objectStore(SNAPSHOT_STORE_NAME).get(snapshotId);
          req.onsuccess = () => {
            const val = req.result as SnapshotContentPayload | undefined;
            resolve(val ?? null);
          };
          req.onerror = () =>
            reject(req.error || new Error('Failed to read snapshot content from IndexedDB.'));
          tx.onerror = () =>
            reject(tx!.error || new Error('Failed to read snapshot content from IndexedDB.'));
          tx.onabort = () =>
            reject(tx!.error || new Error('Snapshot IndexedDB read aborted.'));
        },
        () => {
          try {
            tx?.abort();
          } catch {
            // ignore abort error
          }
        },
        deadline - Date.now()
      );
    } finally {
      try {
        db?.close();
      } catch {
        // ignore close errors
      }
    }
  }

  async delete(snapshotId: string): Promise<void> {
    const deadline = Date.now() + currentIdbTimeoutMs;
    let db: IDBDatabase | null = null;
    try {
      db = await openSnapshotDb(deadline - Date.now());
      let tx: IDBTransaction | null = null;
      await withIdbTimeout<void>(
        'delete',
        (resolve, reject) => {
          tx = db!.transaction(SNAPSHOT_STORE_NAME, 'readwrite');
          tx.objectStore(SNAPSHOT_STORE_NAME).delete(snapshotId);
          tx.oncomplete = () => resolve();
          tx.onerror = () =>
            reject(tx!.error || new Error('Failed to delete snapshot content from IndexedDB.'));
          tx.onabort = () =>
            reject(tx!.error || new Error('Snapshot IndexedDB delete aborted.'));
        },
        () => {
          try {
            tx?.abort();
          } catch {
            // ignore abort error
          }
        },
        deadline - Date.now()
      );
    } finally {
      try {
        db?.close();
      } catch {
        // ignore close errors
      }
    }
  }
}

let activeSnapshotStore: SnapshotStore = new IndexedDbSnapshotStore();

export function getSnapshotStore(): SnapshotStore {
  return activeSnapshotStore;
}

export function setSnapshotStore(store: SnapshotStore): void {
  activeSnapshotStore = store;
}
