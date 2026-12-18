import { appLog } from './appLog';

export interface StorageWriteResult {
  ok: boolean;
  error?: string;
  quotaExceeded?: boolean;
  bytesWritten: number;
}

export interface StorageFailureEvent {
  label: string;
  message: string;
  quotaExceeded?: boolean;
  timestamp: number;
}

export type StorageErrorMap = Record<string, StorageWriteResult>;
export type StorageFailureListener = (event: StorageFailureEvent) => void;
export type StorageFailureClearListener = (label: string) => void;

const STORAGE_FAILURE_DEDUPE_MS = 5_000;

const listeners = new Set<StorageFailureListener>();
const clearListeners = new Set<StorageFailureClearListener>();
const lastNotifiedByKey = new Map<string, number>();

export function resetStorageFailureDedupeForTests(): void {
  lastNotifiedByKey.clear();
}

export function setStorageErrorEntry(
  map: StorageErrorMap,
  label: string,
  result: StorageWriteResult
): StorageErrorMap {
  return { ...map, [label]: result };
}

export function clearStorageErrorEntry(
  map: StorageErrorMap,
  label: string
): StorageErrorMap {
  if (!(label in map)) return map;
  const next = { ...map };
  delete next[label];
  return next;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (err instanceof DOMException) {
    return (
      err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err.code === 22 ||
      err.code === 1014
    );
  }
  if (err instanceof Error) {
    return /quota/i.test(err.message);
  }
  return false;
}

/**
 * Writes a string to localStorage and immediately reads it back to confirm
 * persistence succeeded cleanly without silent truncation or quota failure.
 */
export function writeLocalStorageVerified(
  key: string,
  value: string
): StorageWriteResult {
  try {
    localStorage.setItem(key, value);
    const readBack = localStorage.getItem(key);
    if (readBack !== value) {
      return {
        ok: false,
        quotaExceeded: false,
        error:
          'Storage verification failed: written data could not be read back cleanly.',
        bytesWritten: 0,
      };
    }
    return {
      ok: true,
      bytesWritten: value.length,
    };
  } catch (err) {
    const quotaExceeded = isQuotaExceededError(err);
    return {
      ok: false,
      quotaExceeded,
      error: quotaExceeded
        ? 'Browser local storage quota exceeded.'
        : err instanceof Error
          ? err.message
          : 'Failed to write to local storage.',
      bytesWritten: 0,
    };
  }
}

export function reportStorageFailure(
  label: string,
  message: string,
  options?: { quotaExceeded?: boolean }
): void {
  const now = Date.now();
  const dedupeKey = `${label}\0${message}`;
  const prev = lastNotifiedByKey.get(dedupeKey);
  if (prev !== undefined && now - prev < STORAGE_FAILURE_DEDUPE_MS) {
    return;
  }
  lastNotifiedByKey.set(dedupeKey, now);

  appLog.error('storage', 'STORAGE_FAILURE', `${label}: ${message}`, {
    quotaExceeded: options?.quotaExceeded ? 1 : 0,
  });

  const event: StorageFailureEvent = {
    label,
    message,
    quotaExceeded: options?.quotaExceeded,
    timestamp: now,
  };
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // Never let a listener failure crash storage callers
    }
  }
}

export function clearStorageFailure(label: string): void {
  const prefix = `${label}\0`;
  for (const key of Array.from(lastNotifiedByKey.keys())) {
    if (key.startsWith(prefix)) {
      lastNotifiedByKey.delete(key);
    }
  }
  for (const listener of clearListeners) {
    try {
      listener(label);
    } catch {
      // Never let a listener failure crash storage callers
    }
  }
}

export function subscribeStorageFailures(
  cb: StorageFailureListener
): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function subscribeStorageFailureClears(
  cb: StorageFailureClearListener
): () => void {
  clearListeners.add(cb);
  return () => {
    clearListeners.delete(cb);
  };
}
