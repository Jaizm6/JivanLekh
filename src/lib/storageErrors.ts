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

export type StorageFailureListener = (event: StorageFailureEvent) => void;

const listeners = new Set<StorageFailureListener>();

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
  const event: StorageFailureEvent = {
    label,
    message,
    quotaExceeded: options?.quotaExceeded,
    timestamp: Date.now(),
  };
  for (const listener of listeners) {
    try {
      listener(event);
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
