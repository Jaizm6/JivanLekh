import { appLog, logAppReload } from './appLog';

export const SYNC_LOCK_STUCK_MS = 5 * 60 * 1000; // 5 minutes
export const SCHEDULED_BACKUP_STUCK_MS = 10 * 60 * 1000; // 10 minutes
export const AUTOSAVE_BACKOFF_MS = [2_000, 10_000, 60_000] as const;
export const STARTUP_CRASH_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
export const STARTUP_CRASH_THRESHOLD = 3;

export const STARTUP_CRASHES_STORAGE_KEY = 'jivanlekh_startup_crashes_v1';
export const SAFE_MODE_STORAGE_KEY = 'jivanlekh_safe_mode_v1';
export const SW_HEAL_RELOAD_SESSION_KEY = 'jivanlekh_sw_healed_once_v1';

export const HEAVY_BLOCK_TYPES = new Set<string>([
  'sketch',
  'canvas',
  'mindmap',
  'network',
  'chart',
  'mermaid',
  'video',
  'voice',
  'pdf',
  'table',
  'tabs',
  'embed',
  'include',
  'math',
]);

export type HealerId =
  | 'sync_lock_stuck'
  | 'autosave_failed'
  | 'snapshot_store_unavailable'
  | 'scheduled_backup_stuck'
  | 'stale_sw_or_asset'
  | 'block_render_crash'
  | 'corrupted_derived_caches'
  | 'startup_crash_safe_mode';

export interface HealerOutcome {
  healerId: HealerId;
  executed: boolean;
  succeeded: boolean;
  reason: 'healed' | 'failed' | 'cooldown' | 'max_attempts' | 'missing_handler';
  attempts: number;
  maxAttempts: number;
}

export interface HealerDefinition {
  id: HealerId;
  signature: string;
  maxAttempts: number;
  cooldownMs: number | ((attemptIndex: number) => number);
  action: (context?: Record<string, unknown>) => Promise<boolean> | boolean;
}

interface HealerState {
  attempts: number;
  lastRunAt: number;
  lastOutcome: HealerOutcome | null;
}

export interface SelfHealHandlers {
  releaseSyncLock?: () => boolean | void;
  retryAutosave?: () => boolean | Promise<boolean>;
  showAutosaveFailureBanner?: () => void;
  clearSnapshotStoreLock?: () => boolean | void;
  retrySnapshotStore?: () => boolean | Promise<boolean>;
  resetScheduledBackupFlag?: () => boolean | void;
  reloadAppOnce?: () => void;
  clearDerivedCaches?: () => boolean | void;
  rebuildDerivedCaches?: () => boolean | void;
  onSafeModeChange?: (active: boolean) => void;
}

const healers = new Map<HealerId, HealerDefinition>();
const healerStates = new Map<HealerId, HealerState>();
const safeModeListeners = new Set<(active: boolean) => void>();
let registeredHandlers: SelfHealHandlers = {};
let autosaveRetryTimer: ReturnType<typeof setTimeout> | null = null;
let nowProvider: () => number = () => Date.now();

export function setSelfHealClockForTests(fn: (() => number) | null): void {
  nowProvider = fn ?? (() => Date.now());
}

export function registerSelfHealHandlers(handlers: SelfHealHandlers): void {
  registeredHandlers = { ...registeredHandlers, ...handlers };
}

export function isHeavyBlockDisabledInSafeMode(blockType: string): boolean {
  return isSafeModeActive() && HEAVY_BLOCK_TYPES.has(blockType);
}

export function isSafeModeActive(): boolean {
  try {
    return (
      typeof localStorage !== 'undefined' &&
      localStorage.getItem(SAFE_MODE_STORAGE_KEY) === '1'
    );
  } catch {
    return false;
  }
}

function notifySafeMode(active: boolean): void {
  registeredHandlers.onSafeModeChange?.(active);
  safeModeListeners.forEach((cb) => {
    try {
      cb(active);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function subscribeSafeMode(cb: (active: boolean) => void): () => void {
  safeModeListeners.add(cb);
  return () => {
    safeModeListeners.delete(cb);
  };
}

export function enterSafeMode(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SAFE_MODE_STORAGE_KEY, '1');
    }
  } catch (err) {
    appLog.warn(
      'selfHeal',
      'SAFE_MODE_PERSIST_FAIL',
      err instanceof Error ? err.message : 'Unable to persist safe mode flag'
    );
  }
  appLog.warn(
    'selfHeal',
    'SAFE_MODE_ENTERED',
    'Safe mode enabled after repeated startup crashes'
  );
  notifySafeMode(true);
}

export function exitSafeMode(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SAFE_MODE_STORAGE_KEY);
      localStorage.removeItem(STARTUP_CRASHES_STORAGE_KEY);
    }
  } catch (err) {
    appLog.warn(
      'selfHeal',
      'SAFE_MODE_CLEAR_FAIL',
      err instanceof Error ? err.message : 'Unable to clear safe mode flag'
    );
  }
  healerStates.delete('startup_crash_safe_mode');
  appLog.info('selfHeal', 'SAFE_MODE_EXITED', 'User exited safe mode');
  notifySafeMode(false);
}

function readCrashTimestamps(): number[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STARTUP_CRASHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (n): n is number => typeof n === 'number' && Number.isFinite(n)
    );
  } catch {
    return [];
  }
}

export function recordStartupCrash(timestamp?: number): {
  safeMode: boolean;
  crashCount: number;
} {
  const now = timestamp ?? nowProvider();
  const recent = readCrashTimestamps().filter(
    (ts) => now - ts <= STARTUP_CRASH_WINDOW_MS && ts <= now + 5_000
  );
  recent.push(now);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STARTUP_CRASHES_STORAGE_KEY, JSON.stringify(recent));
    }
  } catch (err) {
    appLog.warn(
      'selfHeal',
      'CRASH_LOG_PERSIST_FAIL',
      err instanceof Error ? err.message : 'Unable to persist crash counter'
    );
  }

  appLog.warn(
    'selfHeal',
    'STARTUP_CRASH_RECORDED',
    'Startup crash recorded',
    { crashCount: recent.length }
  );

  if (recent.length >= STARTUP_CRASH_THRESHOLD) {
    enterSafeMode();
    return { safeMode: true, crashCount: recent.length };
  }
  return { safeMode: isSafeModeActive(), crashCount: recent.length };
}

function getOrCreateHealerState(id: HealerId): HealerState {
  let state = healerStates.get(id);
  if (!state) {
    state = { attempts: 0, lastRunAt: 0, lastOutcome: null };
    healerStates.set(id, state);
  }
  return state;
}

export function registerHealer(def: HealerDefinition): void {
  healers.set(def.id, def);
}

export async function triggerSelfHeal(
  id: HealerId,
  context?: Record<string, unknown>
): Promise<HealerOutcome> {
  const def = healers.get(id);
  if (!def) {
    return {
      healerId: id,
      executed: false,
      succeeded: false,
      reason: 'missing_handler',
      attempts: 0,
      maxAttempts: 0,
    };
  }

  const state = getOrCreateHealerState(id);
  const now = nowProvider();

  if (state.attempts >= def.maxAttempts) {
    const outcome: HealerOutcome = {
      healerId: id,
      executed: false,
      succeeded: false,
      reason: 'max_attempts',
      attempts: state.attempts,
      maxAttempts: def.maxAttempts,
    };
    state.lastOutcome = outcome;
    appLog.warn(
      'selfHeal',
      'HEALER_MAX_ATTEMPTS',
      `Healer ${id} reached max attempts`,
      { attempts: state.attempts, maxAttempts: def.maxAttempts }
    );
    return outcome;
  }

  const cooldownMs =
    typeof def.cooldownMs === 'function'
      ? def.cooldownMs(state.attempts)
      : def.cooldownMs;

  if (state.lastRunAt > 0 && now - state.lastRunAt < cooldownMs) {
    const outcome: HealerOutcome = {
      healerId: id,
      executed: false,
      succeeded: false,
      reason: 'cooldown',
      attempts: state.attempts,
      maxAttempts: def.maxAttempts,
    };
    state.lastOutcome = outcome;
    appLog.debug('selfHeal', 'HEALER_COOLDOWN', `Healer ${id} in cooldown`, {
      remainingMs: cooldownMs - (now - state.lastRunAt),
      attempts: state.attempts,
    });
    return outcome;
  }

  state.attempts += 1;
  state.lastRunAt = now;

  try {
    const ok = await def.action(context);
    const outcome: HealerOutcome = {
      healerId: id,
      executed: true,
      succeeded: Boolean(ok),
      reason: ok ? 'healed' : 'failed',
      attempts: state.attempts,
      maxAttempts: def.maxAttempts,
    };
    state.lastOutcome = outcome;
    appLog[ok ? 'info' : 'warn'](
      'selfHeal',
      ok ? 'HEALER_SUCCEEDED' : 'HEALER_FAILED',
      `Healer ${id} ${ok ? 'succeeded' : 'did not recover'}`,
      { attempts: state.attempts, maxAttempts: def.maxAttempts }
    );
    return outcome;
  } catch (err) {
    const outcome: HealerOutcome = {
      healerId: id,
      executed: true,
      succeeded: false,
      reason: 'failed',
      attempts: state.attempts,
      maxAttempts: def.maxAttempts,
    };
    state.lastOutcome = outcome;
    appLog.error(
      'selfHeal',
      'HEALER_ERROR',
      err instanceof Error ? err.message : `Healer ${id} threw`,
      { attempts: state.attempts, maxAttempts: def.maxAttempts }
    );
    return outcome;
  }
}

export function resetHealerState(id: HealerId): void {
  healerStates.delete(id);
  if (id === 'autosave_failed' && autosaveRetryTimer !== null) {
    clearTimeout(autosaveRetryTimer);
    autosaveRetryTimer = null;
  }
}

/**
 * Call whenever autosave succeeds to reset the retry backoff cycle cleanly.
 */
export function recordAutosaveSuccess(): void {
  resetHealerState('autosave_failed');
}

/**
 * Schedules autosave retry with 2s / 10s / 60s backoff; after max attempts,
 * triggers the visible autosave failure banner without modifying user notes.
 */
export async function handleAutosaveFailureWithBackoff(): Promise<HealerOutcome> {
  const state = getOrCreateHealerState('autosave_failed');
  if (state.attempts >= AUTOSAVE_BACKOFF_MS.length) {
    registeredHandlers.showAutosaveFailureBanner?.();
  }
  return triggerSelfHeal('autosave_failed');
}

export function getAutosaveBackoffDelayMs(attemptIndex: number): number {
  const idx = Math.max(0, Math.min(AUTOSAVE_BACKOFF_MS.length - 1, attemptIndex));
  return AUTOSAVE_BACKOFF_MS[idx];
}

export function scheduleAutosaveRetryTimer(
  onRetry: () => Promise<boolean> | boolean
): number | null {
  const state = getOrCreateHealerState('autosave_failed');
  if (state.attempts >= AUTOSAVE_BACKOFF_MS.length) {
    registeredHandlers.showAutosaveFailureBanner?.();
    return null;
  }
  const delayMs = getAutosaveBackoffDelayMs(state.attempts);
  if (autosaveRetryTimer !== null) {
    clearTimeout(autosaveRetryTimer);
  }
  appLog.warn(
    'selfHeal',
    'AUTOSAVE_RETRY_SCHEDULED',
    'Autosave retry scheduled with backoff',
    { delayMs, attempt: state.attempts + 1 }
  );
  autosaveRetryTimer = setTimeout(() => {
    autosaveRetryTimer = null;
    void (async () => {
      const prevHandler = registeredHandlers.retryAutosave;
      registeredHandlers.retryAutosave = onRetry;
      try {
        await handleAutosaveFailureWithBackoff();
      } finally {
        registeredHandlers.retryAutosave = prevHandler;
      }
    })();
  }, delayMs);
  return delayMs;
}

export function getHealerRegistryStatus(): Array<{
  id: HealerId;
  signature: string;
  attempts: number;
  maxAttempts: number;
  lastOutcome: HealerOutcome | null;
}> {
  const out: Array<{
    id: HealerId;
    signature: string;
    attempts: number;
    maxAttempts: number;
    lastOutcome: HealerOutcome | null;
  }> = [];
  for (const [id, def] of healers.entries()) {
    const state = healerStates.get(id);
    out.push({
      id,
      signature: def.signature,
      attempts: state?.attempts ?? 0,
      maxAttempts: def.maxAttempts,
      lastOutcome: state?.lastOutcome ?? null,
    });
  }
  return out;
}

function registerBuiltInHealers(): void {
  healers.clear();

  registerHealer({
    id: 'sync_lock_stuck',
    signature: 'Sync lock held > 5 min',
    maxAttempts: 5,
    cooldownMs: 60_000,
    action: () => {
      if (!registeredHandlers.releaseSyncLock) return false;
      const res = registeredHandlers.releaseSyncLock();
      return res !== false;
    },
  });

  registerHealer({
    id: 'autosave_failed',
    signature: 'Autosave write failed',
    maxAttempts: AUTOSAVE_BACKOFF_MS.length,
    cooldownMs: (attemptIndex) => getAutosaveBackoffDelayMs(attemptIndex),
    action: async () => {
      if (!registeredHandlers.retryAutosave) return false;
      const ok = await registeredHandlers.retryAutosave();
      if (ok) {
        healerStates.delete('autosave_failed');
        return true;
      }
      const state = getOrCreateHealerState('autosave_failed');
      if (state.attempts >= AUTOSAVE_BACKOFF_MS.length) {
        registeredHandlers.showAutosaveFailureBanner?.();
      }
      return false;
    },
  });

  registerHealer({
    id: 'snapshot_store_unavailable',
    signature: 'Snapshot IndexedDB store unavailable or locked',
    maxAttempts: 1,
    cooldownMs: 30_000,
    action: async () => {
      if (!registeredHandlers.clearSnapshotStoreLock) return false;
      registeredHandlers.clearSnapshotStoreLock();
      if (registeredHandlers.retrySnapshotStore) {
        return Boolean(await registeredHandlers.retrySnapshotStore());
      }
      return true;
    },
  });

  registerHealer({
    id: 'scheduled_backup_stuck',
    signature: 'Scheduled backup lock stuck',
    maxAttempts: 3,
    cooldownMs: 60_000,
    action: () => {
      if (!registeredHandlers.resetScheduledBackupFlag) return false;
      const res = registeredHandlers.resetScheduledBackupFlag();
      return res !== false;
    },
  });

  registerHealer({
    id: 'stale_sw_or_asset',
    signature: 'Stale service worker or asset load failure',
    maxAttempts: 1,
    cooldownMs: 60_000,
    action: async () => {
      if (typeof window === 'undefined') return false;
      try {
        if ('serviceWorker' in navigator && navigator.serviceWorker?.getRegistrations) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
        }
        if ('caches' in window && caches?.keys) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
        }
      } catch (err) {
        appLog.warn(
          'selfHeal',
          'SW_UNREGISTER_FAIL',
          err instanceof Error ? err.message : 'Unable to unregister service worker'
        );
      }

      let alreadyReloaded = false;
      try {
        alreadyReloaded =
          sessionStorage.getItem(SW_HEAL_RELOAD_SESSION_KEY) === '1';
        if (!alreadyReloaded) {
          sessionStorage.setItem(SW_HEAL_RELOAD_SESSION_KEY, '1');
        }
      } catch {
        // Proceed with single attempt if sessionStorage is unavailable
      }

      if (!alreadyReloaded) {
        logAppReload('stale_sw_or_asset');
        if (registeredHandlers.reloadAppOnce) {
          registeredHandlers.reloadAppOnce();
        } else if (typeof window.location?.reload === 'function') {
          window.location.reload();
        }
      }
      return true;
    },
  });

  registerHealer({
    id: 'block_render_crash',
    signature: 'Block component render crash',
    maxAttempts: 10,
    cooldownMs: 0,
    action: () => {
      // Safe fallback placeholder preserves raw block text in BlockErrorBoundary
      return true;
    },
  });

  registerHealer({
    id: 'corrupted_derived_caches',
    signature: 'Corrupted preview, progress, or hash derived cache',
    maxAttempts: 3,
    cooldownMs: 10_000,
    action: () => {
      if (!registeredHandlers.clearDerivedCaches) return false;
      const cleared = registeredHandlers.clearDerivedCaches();
      if (cleared === false) return false;
      registeredHandlers.rebuildDerivedCaches?.();
      return true;
    },
  });

  registerHealer({
    id: 'startup_crash_safe_mode',
    signature: '3 startup crashes within 5 minutes',
    maxAttempts: 1,
    cooldownMs: 0,
    action: () => {
      enterSafeMode();
      return true;
    },
  });
}

registerBuiltInHealers();

export function resetSelfHealForTests(): void {
  if (autosaveRetryTimer !== null) {
    clearTimeout(autosaveRetryTimer);
    autosaveRetryTimer = null;
  }
  healerStates.clear();
  registeredHandlers = {};
  safeModeListeners.clear();
  nowProvider = () => Date.now();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STARTUP_CRASHES_STORAGE_KEY);
      localStorage.removeItem(SAFE_MODE_STORAGE_KEY);
    }
  } catch {
    // Ignore test cleanup errors
  }
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(SW_HEAL_RELOAD_SESSION_KEY);
    }
  } catch {
    // Ignore test cleanup errors
  }
  registerBuiltInHealers();
}
