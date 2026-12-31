/**
 * Centralized Android hardware/gesture back button & browser/PWA popstate handler.
 *
 * - Supports Capacitor `@capacitor/app` `backButton` event in native Android builds.
 * - Supports `window.popstate` for Android Chrome / WebView / PWA back gestures
 *   via a single lightweight sentinel entry pushed only when navigating deeper
 *   than the root Notes view.
 * - LIFO handler registry lets modals, Zen/fullscreen overlays, and editors
 *   consume Back before falling through to navigation or double-back-to-exit.
 */

export interface CapBackAppLike {
  addListener: (
    eventName: 'backButton',
    listenerFunc: (info?: { canGoBack?: boolean }) => void
  ) =>
    | Promise<{ remove: () => Promise<void> | void }>
    | { remove: () => Promise<void> | void };
  exitApp?: () => Promise<void> | void;
}

type BackHandler = () => boolean;

const backHandlerStack: BackHandler[] = [];

/**
 * Register a high-priority LIFO back interceptor.
 * Return `true` from the handler to consume the Back press.
 */
export function registerBackHandler(handler: BackHandler): () => void {
  backHandlerStack.push(handler);
  return () => {
    const idx = backHandlerStack.lastIndexOf(handler);
    if (idx !== -1) backHandlerStack.splice(idx, 1);
  };
}

/** Run registered LIFO handlers from newest to oldest. Returns true if consumed. */
export function runRegisteredBackHandlers(): boolean {
  for (let i = backHandlerStack.length - 1; i >= 0; i -= 1) {
    const fn = backHandlerStack[i];
    try {
      if (fn()) return true;
    } catch {
      // Never let a single misbehaving overlay trap the Android back button
    }
  }
  return false;
}

/**
 * Dispatch an Escape keydown event if an accessible modal dialog or known
 * fullscreen overlay is currently mounted in the DOM.
 */
export function tryDismissOpenDomOverlay(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return false;
  }
  const hasModal = Boolean(
    document.querySelector(
      '[role="dialog"][aria-modal="true"], [data-back-dismissable="true"], [data-testid="canvas-fullscreen"], [data-zen-active="true"]'
    )
  );
  if (!hasModal) return false;

  const ev = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    cancelable: true,
  });
  window.dispatchEvent(ev);
  return true;
}

export function isCapacitorNativeRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (
    window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean };
    }
  ).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export const DOUBLE_BACK_EXIT_WINDOW_MS = 2000;
const GUARD_STATE_KEY = '__jlBackGuard';

export interface AndroidBackControllerOptions {
  /** Return true if Back was handled inside the app (closed overlay / went back). */
  onBack: () => boolean;
  /** Return true when the app is NOT at its root screen (needs a popstate sentinel). */
  canGoBack: () => boolean;
  /** Show a brief message like "Press back again to exit" on native Android root. */
  onExitHint?: (msg: string) => void;
  /** Optional Capacitor App override for unit tests. */
  capAppOverride?: CapBackAppLike;
  /** Force enable/disable web popstate guard (defaults to true in browser). */
  enablePopstate?: boolean;
  /** Optional clock override for deterministic tests. */
  now?: () => number;
}

export interface AndroidBackControllerHandle {
  /** Keep the single popstate sentinel synced whenever navigation depth changes. */
  syncDepth: () => void;
  /** Programmatically trigger the back flow (used by tests & native bridges). */
  triggerBack: () => void;
  /** Clean up all listeners. */
  dispose: () => void;
}

export function attachAndroidBackController(
  opts: AndroidBackControllerOptions
): AndroidBackControllerHandle {
  let disposed = false;
  let removeCapListener: (() => void) | null = null;
  let capExitApp: (() => Promise<void> | void) | null = null;
  let lastRootBackAt = 0;
  let hasSentinel = false;
  const getNow = opts.now ?? (() => Date.now());
  const usePopstate =
    opts.enablePopstate !== false &&
    typeof window !== 'undefined' &&
    typeof window.history?.pushState === 'function';

  const hasDeepLinkQuery = (): boolean => {
    try {
      const search = window.location?.search ?? '';
      return search.includes('note=') || search.includes('block=');
    } catch {
      return false;
    }
  };

  const pushSentinelIfNeeded = () => {
    if (!usePopstate || disposed || hasSentinel) return;
    try {
      const curState =
        window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {};
      if ((curState as Record<string, unknown>)[GUARD_STATE_KEY]) {
        hasSentinel = true;
        return;
      }
      window.history.pushState(
        { ...curState, [GUARD_STATE_KEY]: true },
        '',
        window.location.href
      );
      hasSentinel = true;
    } catch {
      // Ignore SecurityError in sandboxed iframes / tests
    }
  };

  const syncDepth = () => {
    if (!usePopstate || disposed) return;
    const deeper = opts.canGoBack();
    if (deeper && !hasSentinel) {
      pushSentinelIfNeeded();
    }
  };

  const triggerBack = () => {
    if (disposed) return;

    // 1. LIFO overlays registered by components
    if (runRegisteredBackHandlers()) {
      lastRootBackAt = 0;
      syncDepth();
      return;
    }

    // 2. App-level priority chain (drawer, modals, editor, dock page, history)
    if (opts.onBack()) {
      lastRootBackAt = 0;
      syncDepth();
      return;
    }

    // 3. Truly at root screen -> double-back-to-exit on native Android
    if (capExitApp || opts.capAppOverride?.exitApp || isCapacitorNativeRuntime()) {
      const nowMs = getNow();
      if (nowMs - lastRootBackAt <= DOUBLE_BACK_EXIT_WINDOW_MS) {
        lastRootBackAt = 0;
        if (capExitApp) {
          void capExitApp();
        } else if (opts.capAppOverride?.exitApp) {
          void opts.capAppOverride.exitApp();
        } else {
          void import('@capacitor/app')
            .then(({ App }) => App.exitApp())
            .catch(() => {});
        }
        return;
      }
      lastRootBackAt = nowMs;
      opts.onExitHint?.('Press back again to exit');
      if (opts.canGoBack()) {
        pushSentinelIfNeeded();
      }
    }
  };

  const onPopState = () => {
    if (disposed) return;
    if (hasDeepLinkQuery()) return;
    hasSentinel = false;

    const handled = runRegisteredBackHandlers() || opts.onBack();
    if (handled) {
      lastRootBackAt = 0;
      if (opts.canGoBack()) {
        pushSentinelIfNeeded();
      }
    } else if (isCapacitorNativeRuntime() || capExitApp) {
      // At root on native WebView
      const nowMs = getNow();
      if (nowMs - lastRootBackAt <= DOUBLE_BACK_EXIT_WINDOW_MS) {
        lastRootBackAt = 0;
        if (capExitApp) void capExitApp();
      } else {
        lastRootBackAt = nowMs;
        opts.onExitHint?.('Press back again to exit');
        pushSentinelIfNeeded();
      }
    }
  };

  const bindCap = (app: CapBackAppLike) => {
    if (typeof app.exitApp === 'function') {
      capExitApp = () => app.exitApp?.();
    }
    const res = app.addListener('backButton', () => {
      triggerBack();
    });
    const setRemove = (h?: { remove?: () => Promise<void> | void }) => {
      if (disposed) {
        void h?.remove?.();
      } else if (h?.remove) {
        removeCapListener = () => {
          void h.remove?.();
        };
      }
    };
    if (res && typeof (res as Promise<unknown>).then === 'function') {
      void (res as Promise<{ remove: () => Promise<void> | void }>).then(
        setRemove
      );
    } else {
      setRemove(res as { remove?: () => Promise<void> | void });
    }
  };

  if (opts.capAppOverride) {
    bindCap(opts.capAppOverride);
  } else if (isCapacitorNativeRuntime()) {
    void import('@capacitor/app')
      .then(({ App }) => {
        if (!disposed) bindCap(App as unknown as CapBackAppLike);
      })
      .catch(() => {});
  }

  if (usePopstate) {
    window.addEventListener('popstate', onPopState);
    syncDepth();
  }

  return {
    syncDepth,
    triggerBack,
    dispose: () => {
      disposed = true;
      removeCapListener?.();
      removeCapListener = null;
      if (usePopstate) {
        window.removeEventListener('popstate', onPopState);
      }
    },
  };
}
