/**
 * Shared visibility-aware ticker (PART 2B).
 * Ensures the clock card and any periodic UI consumers share ONE timer per
 * cadence (1s or 1m), pause completely when the document is hidden, refresh
 * immediately when returning to the foreground, and leave zero dangling timers.
 */

type TickListener = (now: Date) => void;

const secondListeners = new Set<TickListener>();
const minuteListeners = new Set<TickListener>();

let secondTimerId: ReturnType<typeof setTimeout> | null = null;
let minuteTimerId: ReturnType<typeof setTimeout> | null = null;
let visibilityBound = false;

function isDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

function clearSecondTimer(): void {
  if (secondTimerId !== null) {
    clearTimeout(secondTimerId);
    secondTimerId = null;
  }
}

function clearMinuteTimer(): void {
  if (minuteTimerId !== null) {
    clearTimeout(minuteTimerId);
    minuteTimerId = null;
  }
}

function emit(listeners: Set<TickListener>): void {
  const now = new Date();
  listeners.forEach((fn) => fn(now));
}

function scheduleNextSecond(): void {
  clearSecondTimer();
  if (secondListeners.size === 0 || isDocumentHidden()) return;
  const msUntilNext = 1000 - (Date.now() % 1000);
  secondTimerId = setTimeout(() => {
    secondTimerId = null;
    if (secondListeners.size === 0 || isDocumentHidden()) return;
    emit(secondListeners);
    scheduleNextSecond();
  }, Math.max(16, msUntilNext));
}

function scheduleNextMinute(): void {
  clearMinuteTimer();
  if (minuteListeners.size === 0 || isDocumentHidden()) return;
  const now = new Date();
  const msUntilNext =
    (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 20;
  minuteTimerId = setTimeout(() => {
    minuteTimerId = null;
    if (minuteListeners.size === 0 || isDocumentHidden()) return;
    emit(minuteListeners);
    scheduleNextMinute();
  }, Math.max(50, msUntilNext));
}

function onVisibilityChange(): void {
  if (isDocumentHidden()) {
    clearSecondTimer();
    clearMinuteTimer();
    return;
  }
  if (secondListeners.size > 0) {
    emit(secondListeners);
    scheduleNextSecond();
  }
  if (minuteListeners.size > 0) {
    emit(minuteListeners);
    scheduleNextMinute();
  }
}

function ensureVisibilityListener(): void {
  if (visibilityBound || typeof document === 'undefined') return;
  document.addEventListener('visibilitychange', onVisibilityChange);
  visibilityBound = true;
}

function maybeReleaseVisibilityListener(): void {
  if (!visibilityBound || typeof document === 'undefined') return;
  if (secondListeners.size === 0 && minuteListeners.size === 0) {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    visibilityBound = false;
  }
}

export function subscribeSharedTicker(
  cadence: 'second' | 'minute',
  listener: TickListener
): () => void {
  ensureVisibilityListener();
  const bucket = cadence === 'second' ? secondListeners : minuteListeners;
  bucket.add(listener);

  if (cadence === 'second' && secondTimerId === null && !isDocumentHidden()) {
    scheduleNextSecond();
  } else if (cadence === 'minute' && minuteTimerId === null && !isDocumentHidden()) {
    scheduleNextMinute();
  }

  return () => {
    bucket.delete(listener);
    if (cadence === 'second' && secondListeners.size === 0) {
      clearSecondTimer();
    } else if (cadence === 'minute' && minuteListeners.size === 0) {
      clearMinuteTimer();
    }
    maybeReleaseVisibilityListener();
  };
}

export function getSharedTickerCounts(): {
  secondListeners: number;
  minuteListeners: number;
  secondActive: boolean;
  minuteActive: boolean;
} {
  return {
    secondListeners: secondListeners.size,
    minuteListeners: minuteListeners.size,
    secondActive: secondTimerId !== null,
    minuteActive: minuteTimerId !== null,
  };
}
