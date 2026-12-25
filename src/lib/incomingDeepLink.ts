import {
  parseIncomingNoteLink,
  type ParsedIncomingNoteLink,
} from './linkMarker';

export type IncomingTargetHandler = (target: ParsedIncomingNoteLink) => void;

function stripQueryParamsFromWindowLocation(): void {
  if (
    typeof window === 'undefined' ||
    !window.location ||
    typeof window.history?.replaceState !== 'function'
  ) {
    return;
  }
  try {
    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.has('note') || currentUrl.searchParams.has('block')) {
      currentUrl.searchParams.delete('note');
      currentUrl.searchParams.delete('block');
      const nextRelative = `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`;
      window.history.replaceState(window.history.state, '', nextRelative);
    }
  } catch {
    // Ignore invalid location URLs in test environments
  }
}

export function handleIncomingUrl(
  rawUrl: string | null | undefined,
  onTarget: IncomingTargetHandler,
  stripQueryFromLocation = false
): boolean {
  const parsed = parseIncomingNoteLink(rawUrl);
  if (!parsed) return false;
  if (stripQueryFromLocation) {
    stripQueryParamsFromWindowLocation();
  }
  onTarget(parsed);
  return true;
}

export function registerIncomingDeepLinks(onTarget: IncomingTargetHandler): () => void {
  if (typeof window !== 'undefined' && window.location?.search) {
    handleIncomingUrl(window.location.search, onTarget, true);
  }

  const onWebUrlEvent = () => {
    if (typeof window !== 'undefined' && window.location?.search) {
      handleIncomingUrl(window.location.search, onTarget, true);
    }
  };
  window.addEventListener('popstate', onWebUrlEvent);
  window.addEventListener('pageshow', onWebUrlEvent);
  const onVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      onWebUrlEvent();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }

  let unsubElectronIncoming: (() => void) | null = null;
  if (window.JivanOSBridge?.consumeIncomingLink) {
    void window.JivanOSBridge.consumeIncomingLink()
      .then((url) => {
        if (url) handleIncomingUrl(url, onTarget, false);
      })
      .catch(() => {
        // Ignore desktop bridge error
      });
  }
  if (window.JivanOSBridge?.onIncomingLink) {
    unsubElectronIncoming = window.JivanOSBridge.onIncomingLink((url) => {
      handleIncomingUrl(url, onTarget, false);
    });
  }

  let capListenerHandle: { remove: () => Promise<void> } | null = null;
  let cancelled = false;
  const isCapacitorNative = Boolean(
    (
      window as unknown as {
        Capacitor?: { isNativePlatform?: () => boolean };
      }
    ).Capacitor?.isNativePlatform?.()
  );
  if (isCapacitorNative) {
    void import('@capacitor/app')
      .then(async ({ App: CapApp }) => {
        if (cancelled) return;
        const launch = await CapApp.getLaunchUrl().catch(() => null);
        if (!cancelled && launch?.url) {
          handleIncomingUrl(launch.url, onTarget, false);
        }
        capListenerHandle = await CapApp.addListener('appUrlOpen', (ev) => {
          if (!cancelled && ev?.url) {
            handleIncomingUrl(ev.url, onTarget, false);
          }
        });
      })
      .catch(() => {
        // Ignore Capacitor plugin error when not running natively
      });
  }

  return () => {
    cancelled = true;
    window.removeEventListener('popstate', onWebUrlEvent);
    window.removeEventListener('pageshow', onWebUrlEvent);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
    unsubElectronIncoming?.();
    void capListenerHandle?.remove();
  };
}
