/**
 * Two-tab ownership guard (PART 2D).
 * Uses Web Locks when available plus BroadcastChannel fallback so opening
 * JivanLekh in a second tab shows a calm notice instead of writing to storage
 * simultaneously.
 */

export const TAB_GUARD_CHANNEL_NAME = 'jivanlekh_tab_guard_v1';
export const TAB_GUARD_LOCK_NAME = 'jivanlekh_primary_tab_v1';

let isSecondaryTabState = false;
const tabGuardListeners = new Set<(secondary: boolean) => void>();

function setSecondaryTab(next: boolean): void {
  if (isSecondaryTabState === next) return;
  isSecondaryTabState = next;
  if (typeof globalThis !== 'undefined') {
    (globalThis as { __jlSecondaryTab?: boolean }).__jlSecondaryTab = next;
  }
  for (const listener of tabGuardListeners) {
    try {
      listener(next);
    } catch {
      // Never break tab ownership logic from a listener error
    }
  }
}

export function isSecondaryTab(): boolean {
  return isSecondaryTabState;
}

export function subscribeTabGuard(
  listener: (secondary: boolean) => void
): () => void {
  tabGuardListeners.add(listener);
  return () => {
    tabGuardListeners.delete(listener);
  };
}

export function setSecondaryTabForTests(secondary: boolean): void {
  setSecondaryTab(secondary);
}

export interface TabGuardHandle {
  isSecondary: () => boolean;
  dispose: () => void;
}

export function startTabGuard(
  onStatusChange?: (secondary: boolean) => void
): TabGuardHandle {
  if (onStatusChange) {
    tabGuardListeners.add(onStatusChange);
  }
  if (typeof window === 'undefined') {
    return {
      isSecondary: () => false,
      dispose: () => {
        if (onStatusChange) tabGuardListeners.delete(onStatusChange);
      },
    };
  }

  let disposed = false;
  const tabId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const tabCreatedAt = Date.now();
  let channel: BroadcastChannel | null = null;
  let releaseLock: (() => void) | null = null;

  const tryAcquireWebLock = () => {
    const locks = (navigator as Navigator & {
      locks?: {
        request: (
          name: string,
          opts: { ifAvailable?: boolean },
          cb: (lock: unknown) => Promise<void> | void
        ) => Promise<void>;
      };
    })?.locks;
    if (!locks || typeof locks.request !== 'function') {
      return false;
    }
    void locks
      .request(TAB_GUARD_LOCK_NAME, { ifAvailable: true }, (lock) => {
        if (disposed) return;
        if (!lock) {
          setSecondaryTab(true);
          return;
        }
        setSecondaryTab(false);
        return new Promise<void>((resolve) => {
          releaseLock = resolve;
        });
      })
      .catch(() => {
        // Fallback to BroadcastChannel if Web Locks are blocked in sandboxed frames
      });
    return true;
  };

  const hasLocks = tryAcquireWebLock();

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(TAB_GUARD_CHANNEL_NAME);
      channel.onmessage = (ev: MessageEvent) => {
        if (disposed) return;
        const msg = ev.data as {
          type?: string;
          tabId?: string;
          createdAt?: number;
        } | null;
        if (!msg || !msg.type || msg.tabId === tabId) return;

        if (msg.type === 'hello') {
          if (!isSecondaryTabState) {
            channel?.postMessage({
              type: 'owner',
              tabId,
              createdAt: tabCreatedAt,
            });
          } else if (
            typeof msg.createdAt === 'number' &&
            msg.createdAt < tabCreatedAt
          ) {
            setSecondaryTab(true);
          }
        } else if (msg.type === 'owner') {
          if (!hasLocks || isSecondaryTabState) {
            setSecondaryTab(true);
          }
        } else if (msg.type === 'bye' && isSecondaryTabState) {
          // Primary tab closed — attempt to claim ownership
          if (hasLocks) {
            tryAcquireWebLock();
          } else {
            setSecondaryTab(false);
            channel?.postMessage({
              type: 'owner',
              tabId,
              createdAt: tabCreatedAt,
            });
          }
        }
      };
      channel.postMessage({
        type: 'hello',
        tabId,
        createdAt: tabCreatedAt,
      });
    } catch {
      channel = null;
    }
  }

  const onUnload = () => {
    if (!isSecondaryTabState) {
      try {
        channel?.postMessage({ type: 'bye', tabId, createdAt: tabCreatedAt });
      } catch {
        // Ignore close race
      }
    }
    if (releaseLock) {
      releaseLock();
      releaseLock = null;
    }
  };
  window.addEventListener('pagehide', onUnload);
  window.addEventListener('beforeunload', onUnload);

  return {
    isSecondary: () => isSecondaryTabState,
    dispose: () => {
      disposed = true;
      onUnload();
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
      try {
        channel?.close();
      } catch {
        // Ignore close error
      }
      channel = null;
      if (onStatusChange) tabGuardListeners.delete(onStatusChange);
    },
  };
}
