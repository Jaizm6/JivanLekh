import type { JivanlekhWorkspaceData } from '../types/jivanlekh';
import type { StorageWriteResult } from './storageErrors';
import { appLog, beginPerfContext } from './appLog';
import { getTypingPauseProfile } from './mobileSpeedProfile';

const isSecondaryTabActive = (): boolean =>
  typeof globalThis !== 'undefined' &&
  Boolean((globalThis as { __jlSecondaryTab?: boolean }).__jlSecondaryTab);

export const AUTOSAVE_QUIET_MS = 600;
export const AUTOSAVE_MAX_WAIT_MS = 3000;
export const MOBILE_AUTOSAVE_QUIET_MS = 1200;
export const MOBILE_AUTOSAVE_MAX_WAIT_MS = 5000;

export interface WorkspaceFlushOptions {
  spoolForClose?: boolean;
}

export interface WorkspaceAutosaveOptions {
  debounceMs?: number;
  maxWaitMs?: number;
  beforeFlush?: () => void;
  saveFn: (
    data: JivanlekhWorkspaceData,
    opts?: WorkspaceFlushOptions
  ) => StorageWriteResult;
  onResult?: (res: StorageWriteResult) => void;
}

export interface WorkspaceAutosaveController {
  schedule: (data: JivanlekhWorkspaceData) => void;
  flush: (opts?: WorkspaceFlushOptions) => StorageWriteResult | null;
  hasPending: () => boolean;
  dispose: () => void;
}

/**
 * Coalesces workspace saves to at most once per `debounceMs` of quiet (default 600 ms),
 * bounded by `maxWaitMs` (default 3 s) during continuous typing.
 * Never drops a pending save: calling `flush()` synchronously persists the latest
 * queued workspace state and clears all pending timers.
 */
export function createWorkspaceAutosaveController(
  options: WorkspaceAutosaveOptions
): WorkspaceAutosaveController {
  const profile = getTypingPauseProfile();
  const debounceMs = options.debounceMs ?? profile.autosaveQuietMs;
  const maxWaitMs = options.maxWaitMs ?? profile.autosaveMaxWaitMs;
  const { beforeFlush, saveFn, onResult } = options;

  let pendingData: JivanlekhWorkspaceData | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let maxWaitTimer: ReturnType<typeof setTimeout> | null = null;
  let idleHandle: number | null = null;

  const clearTimers = () => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (maxWaitTimer !== null) {
      clearTimeout(maxWaitTimer);
      maxWaitTimer = null;
    }
    if (
      idleHandle !== null &&
      typeof window !== 'undefined' &&
      typeof window.cancelIdleCallback === 'function'
    ) {
      window.cancelIdleCallback(idleHandle);
      idleHandle = null;
    }
  };

  const flush = (flushOpts?: WorkspaceFlushOptions): StorageWriteResult | null => {
    beforeFlush?.();
    clearTimers();
    if (!pendingData) {
      return null;
    }
    if (isSecondaryTabActive()) {
      return null;
    }
    const dataToSave = pendingData;
    pendingData = null;
    beginPerfContext('autosave-serialize', 'serialize', 1500);
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    const res = saveFn(dataToSave, flushOpts);
    const t1 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    const durationMs = Math.round((t1 - t0) * 10) / 10;
    appLog[res.ok ? 'info' : 'warn'](
      'autosave',
      'AUTOSAVE_FLUSH',
      res.ok ? 'Autosave flushed' : res.error || 'Autosave flush failed',
      {
        ok: res.ok ? 1 : 0,
        bytesWritten: res.bytesWritten,
        durationMs,
        quotaExceeded: res.quotaExceeded ? 1 : 0,
      }
    );
    onResult?.(res);
    return res;
  };

  const scheduleIdleFlush = () => {
    if (
      typeof window !== 'undefined' &&
      typeof window.requestIdleCallback === 'function'
    ) {
      idleHandle = window.requestIdleCallback(
        () => {
          idleHandle = null;
          flush();
        },
        { timeout: 1200 }
      );
      return;
    }
    flush();
  };

  const schedule = (data: JivanlekhWorkspaceData) => {
    if (isSecondaryTabActive()) {
      return;
    }
    pendingData = data;
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      scheduleIdleFlush();
    }, debounceMs);

    if (maxWaitTimer === null) {
      maxWaitTimer = setTimeout(() => {
        flush();
      }, maxWaitMs);
    }
  };

  const hasPending = () => pendingData !== null;

  const dispose = () => {
    flush();
  };

  return {
    schedule,
    flush,
    hasPending,
    dispose,
  };
}

interface CapacitorAppPluginLike {
  addListener?: (
    eventName: string,
    cb: (state: { isActive?: boolean }) => void
  ) => Promise<{ remove: () => void }> | { remove: () => void };
}

interface NativeQuitBridgeLike {
  onBeforeQuit?: (cb: () => void) => () => void;
}

/**
 * Wires immediate flush listeners for browser, Capacitor mobile, and Electron desktop
 * lifecycle events. Primary documented hooks are `visibilitychange` (hidden) and
 * `pagehide` (plus `beforeunload` and WebView `pause`). Capacitor `appStateChange`
 * only activates when `@capacitor/app` is installed in the native shell (it is not
 * bundled in this app), and Electron `before-quit` activates when the preload bridge exists.
 */
export function attachAutosaveLifecycleListeners(
  controller: WorkspaceAutosaveController,
  win: Window = window,
  doc: Document = document
): () => void {
  const onFlush = () => {
    controller.flush({ spoolForClose: true });
  };

  const onVisibilityChange = () => {
    if (doc.visibilityState === 'hidden') {
      controller.flush({ spoolForClose: true });
    }
  };

  win.addEventListener('pagehide', onFlush);
  win.addEventListener('beforeunload', onFlush);
  doc.addEventListener('visibilitychange', onVisibilityChange);
  // Cordova / Capacitor WebView pause event
  doc.addEventListener('pause', onFlush);

  // Capacitor @capacitor/app plugin (if present in native WebView)
  let capRemove: (() => void) | null = null;
  let disposed = false;
  try {
    const capApp = (
      win as unknown as {
        Capacitor?: { Plugins?: { App?: CapacitorAppPluginLike } };
      }
    ).Capacitor?.Plugins?.App;
    if (capApp && typeof capApp.addListener === 'function') {
      const handleOrPromise = capApp.addListener('appStateChange', (state) => {
        if (state && state.isActive === false) {
          controller.flush({ spoolForClose: true });
        }
      });
      if (handleOrPromise && typeof (handleOrPromise as Promise<{ remove: () => void }>).then === 'function') {
        void (handleOrPromise as Promise<{ remove: () => void }>).then((h) => {
          if (disposed) {
            h?.remove?.();
          } else {
            capRemove = () => h?.remove?.();
          }
        });
      } else if (handleOrPromise && typeof (handleOrPromise as { remove: () => void }).remove === 'function') {
        capRemove = () => (handleOrPromise as { remove: () => void }).remove();
      }
    }
  } catch {
    // Ignore when Capacitor App plugin is absent
  }

  // Electron preload before-quit IPC signal
  let offElectronQuit: (() => void) | null = null;
  try {
    const bridge = (win as unknown as { JivanOSBridge?: NativeQuitBridgeLike })
      .JivanOSBridge;
    if (bridge && typeof bridge.onBeforeQuit === 'function') {
      offElectronQuit = bridge.onBeforeQuit(onFlush);
    }
  } catch {
    // Ignore when Electron preload bridge is absent
  }

  return () => {
    disposed = true;
    controller.flush();
    win.removeEventListener('pagehide', onFlush);
    win.removeEventListener('beforeunload', onFlush);
    doc.removeEventListener('visibilitychange', onVisibilityChange);
    doc.removeEventListener('pause', onFlush);
    if (capRemove) {
      try {
        capRemove();
      } catch {
        // Ignore cleanup errors
      }
    }
    if (offElectronQuit) {
      try {
        offElectronQuit();
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}
