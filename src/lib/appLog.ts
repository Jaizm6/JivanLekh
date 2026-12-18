export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type AppLogNumericFields = Record<string, number>;

export interface AppLogEntry {
  id: number;
  time: number;
  level: LogLevel;
  module: string;
  code: string;
  message: string;
  fields?: AppLogNumericFields;
}

export interface AppLogFilter {
  level?: LogLevel | 'all';
  module?: string | 'all';
  limit?: number;
}

export interface AppLogStats {
  count: number;
  bytes: number;
  maxBytes: number;
  maxEntries: number;
}

export const APP_LOG_DB_NAME = 'jivanlekh_applog_db_v1';
export const APP_LOG_STORE_NAME = 'entries';
export const APP_LOG_MAX_BYTES = 3 * 1024 * 1024; // 3 MB
export const APP_LOG_MAX_ENTRIES = 5_000;
const APP_LOG_MAX_MESSAGE_LENGTH = 240;
const APP_LOG_FLUSH_DELAY_MS = 200;
const APP_LOG_MAX_BATCH_SIZE = 100;

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

let memoryEntries: AppLogEntry[] = [];
let memoryBytes = 0;
let nextEntryId = 1;
let pendingWriteQueue: AppLogEntry[] = [];
let pendingDeleteIds: number[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushInFlight: Promise<void> | null = null;
let clearRequested = false;
let dbLoaded = false;
let longTaskObserver: PerformanceObserver | null = null;
const listeners = new Set<() => void>();
const customSensitiveValues = new Set<string>();

const encoder = new TextEncoder();

function estimateEntryBytes(entry: AppLogEntry): number {
  return encoder.encode(JSON.stringify(entry)).length;
}

function notifyListeners(): void {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Listener errors must never disrupt logging
    }
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Registers literal sensitive strings (e.g., fixture values or active secrets)
 * that must always be scrubbed if they ever appear in a log message.
 */
export function registerLogRedactionValues(values: string[]): void {
  for (const raw of values) {
    const cleaned = raw.trim();
    if (cleaned.length >= 3) {
      customSensitiveValues.add(cleaned);
    }
  }
}

export function clearLogRedactionValues(): void {
  customSensitiveValues.clear();
}

/**
 * Scrubs sensitive data from any text before it enters the log buffer or report:
 * emails, URLs with query strings/hashes, file names/paths, tokens/keys/passphrases,
 * note titles/content/tag key-value pairs, hashtags, and registered sensitive literals.
 */
export function redactLogText(input: unknown): string {
  if (input === null || input === undefined) return '';
  let text =
    typeof input === 'string'
      ? input
      : input instanceof Error
        ? `${input.name}: ${input.message}`
        : String(input);

  // Normalize whitespace to single-line short messages
  text = text.replace(/[\r\n\t]+/g, ' ').trim();
  if (!text) return '';

  // 1. Scrub any explicitly registered literal sensitive strings first
  if (customSensitiveValues.size > 0) {
    for (const secret of customSensitiveValues) {
      if (secret.length < 3) continue;
      const rx = new RegExp(escapeRegExp(secret), 'gi');
      text = text.replace(rx, '[redacted]');
    }
  }

  // 2. Strip URL query strings and fragments (keep scheme/host/path safe or mask)
  text = text.replace(
    /(https?:\/\/[^\s?#"'<>]+)[?#][^\s"'<>]*/gi,
    '$1?[redacted]'
  );

  // 3. E-mail addresses
  text = text.replace(
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    '[email]'
  );

  // 4. Bearer & known token formats
  text = text.replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, 'Bearer [redacted]');
  text = text.replace(
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g,
    '[token]'
  );
  text = text.replace(
    /\b(?:ya29\.[A-Za-z0-9_\-.]+|AIza[0-9A-Za-z_\-]{16,}|ghp_[A-Za-z0-9]{16,}|gho_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9_\-]{12,}|sl\.[A-Za-z0-9_\-.]{12,}|xox[baprs]-[A-Za-z0-9\-]{12,})\b/g,
    '[token]'
  );

  // 5. Sensitive key=value / key: value pairs (passphrases, tokens, keys, titles, content, tags, filenames)
  text = text.replace(
    /\b(passphrase|password|passwd|pwd|pin|token|access_token|refresh_token|id_token|api[_-]?key|secret|client_secret|authorization|master[_-]?key|sync[_-]?key|private[_-]?key|key|salt|iv|nonce|ciphertext|title|note[_-]?title|content|body|note[_-]?content|tags?|filename|file[_-]?name)\s*[:=]\s*(?:"[^"]*"|'[^']*'|\S+)/gi,
    '$1=[redacted]'
  );

  // 6. Hashtags
  text = text.replace(/(^|\s)#[A-Za-z0-9_-]{1,64}\b/g, '$1[tag]');

  // 7. File paths (Windows / Unix) and file names with common extensions
  text = text.replace(
    /(?:[A-Za-z]:\\(?:[^\\/:*?"<>|\s]+\\)*[^\\/:*?"<>|\s]+|\/(?:Users|home|storage|data|sdcard|tmp|var|mnt|Documents)\/[^\s"'<>]+)/g,
    '[file]'
  );
  text = text.replace(
    /\b[A-Za-z0-9._-]+\.(?:json|md|markdown|txt|pdf|zip|png|jpe?g|webp|gif|svg|mp3|wav|m4a|ogg|mp4|webm|csv|tsv|html?|xml|jivanlekh|bak|enc|key|pem|p12|jks|keystore|log|db|sqlite3?|docx?|xlsx?)\b/gi,
    '[file]'
  );

  // 8. Long opaque hex/base64-like tokens (>= 24 chars containing digits/symbols or mixed case)
  text = text.replace(/\b[A-Za-z0-9+/=_-]{24,}\b/g, (match) => {
    const hasDigit = /\d/.test(match);
    const hasUpper = /[A-Z]/.test(match);
    const hasLower = /[a-z]/.test(match);
    const hasSym = /[+/=_-]/.test(match);
    if ((hasDigit && (hasUpper || hasLower)) || (hasSym && (hasDigit || hasUpper))) {
      return '[redacted]';
    }
    return match;
  });

  if (text.length > APP_LOG_MAX_MESSAGE_LENGTH) {
    text = text.slice(0, APP_LOG_MAX_MESSAGE_LENGTH);
  }
  return text;
}

function sanitizeIdentifier(raw: string, fallback: string, maxLen: number): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeNumericFields(
  fields?: Record<string, unknown>
): AppLogNumericFields | undefined {
  if (!fields) return undefined;
  const out: AppLogNumericFields = {};
  let count = 0;
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      const safeKey = sanitizeIdentifier(k, 'metric', 32);
      out[safeKey] = Math.round(v * 1000) / 1000;
      count += 1;
      if (count >= 16) break;
    }
  }
  return count > 0 ? out : undefined;
}

function enforceMemoryLimits(): number[] {
  const droppedIds: number[] = [];
  while (
    memoryEntries.length > APP_LOG_MAX_ENTRIES ||
    memoryBytes > APP_LOG_MAX_BYTES
  ) {
    const oldest = memoryEntries.shift();
    if (!oldest) break;
    memoryBytes = Math.max(0, memoryBytes - estimateEntryBytes(oldest));
    droppedIds.push(oldest.id);
  }
  return droppedIds;
}

function openAppLogDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  return new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const req = indexedDB.open(APP_LOG_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(APP_LOG_STORE_NAME)) {
          db.createObjectStore(APP_LOG_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error || new Error('Failed to open appLog database'));
    } catch (err) {
      reject(err);
    }
  });
}

function scheduleBatchFlush(): void {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushAppLog();
  }, APP_LOG_FLUSH_DELAY_MS);
}

async function performBatchPersist(): Promise<void> {
  if (
    !clearRequested &&
    pendingWriteQueue.length === 0 &&
    pendingDeleteIds.length === 0
  ) {
    return;
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openAppLogDb();
    while (
      clearRequested ||
      pendingWriteQueue.length > 0 ||
      pendingDeleteIds.length > 0
    ) {
      const shouldClear = clearRequested;
      clearRequested = false;
      const writes = shouldClear
        ? []
        : pendingWriteQueue.splice(0, APP_LOG_MAX_BATCH_SIZE);
      const deletes = shouldClear
        ? []
        : pendingDeleteIds.splice(0, APP_LOG_MAX_BATCH_SIZE * 2);

      if (shouldClear) {
        pendingWriteQueue = [];
        pendingDeleteIds = [];
      }

      await new Promise<void>((resolve, reject) => {
        const tx = db!.transaction(APP_LOG_STORE_NAME, 'readwrite');
        const store = tx.objectStore(APP_LOG_STORE_NAME);
        if (shouldClear) {
          store.clear();
        } else {
          for (const id of deletes) {
            store.delete(id);
          }
          for (const entry of writes) {
            store.put(entry);
          }
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error || new Error('Failed to persist appLog batch'));
        tx.onabort = () =>
          reject(tx.error || new Error('appLog batch transaction aborted'));
      });
    }
  } catch {
    // Do not recurse into appLog on persistence error; keep entries in memory
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close error
    }
  }
}

export function flushAppLog(): Promise<void> {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (flushInFlight) {
    return flushInFlight.then(() => {
      if (
        clearRequested ||
        pendingWriteQueue.length > 0 ||
        pendingDeleteIds.length > 0
      ) {
        return flushAppLog();
      }
    });
  }
  flushInFlight = performBatchPersist().finally(() => {
    flushInFlight = null;
  });
  return flushInFlight;
}

export function logEvent(
  level: LogLevel,
  module: string,
  code: string,
  message: string,
  fields?: Record<string, unknown>
): AppLogEntry {
  const safeFields = sanitizeNumericFields(fields);
  const entry: AppLogEntry = {
    id: nextEntryId++,
    time: Date.now(),
    level,
    module: sanitizeIdentifier(module, 'app', 40),
    code: sanitizeIdentifier(code, 'EVENT', 60),
    message: redactLogText(message),
    ...(safeFields ? { fields: safeFields } : {}),
  };

  memoryEntries.push(entry);
  memoryBytes += estimateEntryBytes(entry);
  pendingWriteQueue.push(entry);

  const droppedIds = enforceMemoryLimits();
  if (droppedIds.length > 0) {
    const droppedSet = new Set(droppedIds);
    pendingWriteQueue = pendingWriteQueue.filter((e) => !droppedSet.has(e.id));
    pendingDeleteIds.push(...droppedIds);
  }

  scheduleBatchFlush();
  notifyListeners();
  return entry;
}

export const appLog = {
  debug: (
    module: string,
    code: string,
    message: string,
    fields?: Record<string, unknown>
  ) => logEvent('debug', module, code, message, fields),
  info: (
    module: string,
    code: string,
    message: string,
    fields?: Record<string, unknown>
  ) => logEvent('info', module, code, message, fields),
  warn: (
    module: string,
    code: string,
    message: string,
    fields?: Record<string, unknown>
  ) => logEvent('warn', module, code, message, fields),
  error: (
    module: string,
    code: string,
    message: string,
    fields?: Record<string, unknown>
  ) => logEvent('error', module, code, message, fields),
};

export async function loadAppLogsFromDb(): Promise<AppLogEntry[]> {
  if (dbLoaded) {
    return getLogEntries();
  }
  let db: IDBDatabase | null = null;
  try {
    db = await openAppLogDb();
    const persisted = await new Promise<AppLogEntry[]>((resolve, reject) => {
      const tx = db!.transaction(APP_LOG_STORE_NAME, 'readonly');
      const req = tx.objectStore(APP_LOG_STORE_NAME).getAll();
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? (req.result as AppLogEntry[]) : []);
      req.onerror = () =>
        reject(req.error || new Error('Failed to load appLog entries'));
    });

    const byId = new Map<number, AppLogEntry>();
    let maxId = 0;
    for (const item of persisted) {
      if (item && typeof item.id === 'number') {
        byId.set(item.id, item);
        if (item.id > maxId) maxId = item.id;
      }
    }
    for (const item of memoryEntries) {
      byId.set(item.id, item);
      if (item.id > maxId) maxId = item.id;
    }

    memoryEntries = Array.from(byId.values()).sort((a, b) => a.id - b.id);
    memoryBytes = memoryEntries.reduce(
      (sum, e) => sum + estimateEntryBytes(e),
      0
    );
    if (maxId >= nextEntryId) {
      nextEntryId = maxId + 1;
    }
    const dropped = enforceMemoryLimits();
    if (dropped.length > 0) {
      pendingDeleteIds.push(...dropped);
      scheduleBatchFlush();
    }
    dbLoaded = true;
    notifyListeners();
  } catch {
    dbLoaded = true;
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close error
    }
  }
  return getLogEntries();
}

export function getLogEntries(filter: AppLogFilter = {}): AppLogEntry[] {
  const { level = 'all', module = 'all', limit } = filter;
  let result = memoryEntries;
  if (level !== 'all') {
    const minRank = LEVEL_RANK[level];
    result = result.filter((e) => LEVEL_RANK[e.level] >= minRank);
  }
  if (module !== 'all') {
    result = result.filter((e) => e.module === module);
  }
  if (typeof limit === 'number' && limit > 0 && result.length > limit) {
    result = result.slice(result.length - limit);
  }
  return [...result];
}

export function getLogModules(): string[] {
  const set = new Set<string>();
  for (const e of memoryEntries) {
    set.add(e.module);
  }
  return Array.from(set).sort();
}

export function getAppLogStats(): AppLogStats {
  return {
    count: memoryEntries.length,
    bytes: memoryBytes,
    maxBytes: APP_LOG_MAX_BYTES,
    maxEntries: APP_LOG_MAX_ENTRIES,
  };
}

export function subscribeAppLogs(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export async function clearAppLogs(): Promise<void> {
  memoryEntries = [];
  memoryBytes = 0;
  pendingWriteQueue = [];
  pendingDeleteIds = [];
  clearRequested = true;
  notifyListeners();
  await flushAppLog();
}

export function exportAppLogsJson(limit?: number): string {
  const entries = getLogEntries({ limit });
  return JSON.stringify(
    {
      format: 'jivanlekh-applog-v1',
      exportedAt: new Date().toISOString(),
      entryCount: entries.length,
      entries,
    },
    null,
    2
  );
}

export function detectAppPlatform(): string {
  if (typeof window === 'undefined') return 'node';
  const bridge = window.JivanOSBridge;
  if (bridge?.isNativeDesktop) {
    const plat = (bridge.platform || navigator.platform || '').toLowerCase();
    if (plat.includes('win')) return 'desktop-win';
    if (plat.includes('mac')) return 'desktop-mac';
    if (plat.includes('linux')) return 'desktop-linux';
    return 'desktop';
  }
  const ua = (navigator.userAgent || '').toLowerCase();
  const hasCap = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
      .Capacitor?.isNativePlatform?.()
  );
  if (hasCap && ua.includes('android')) return 'android-native';
  if (hasCap && (ua.includes('iphone') || ua.includes('ipad'))) return 'ios-native';
  if (ua.includes('android')) return 'android-web';
  if (ua.includes('iphone') || ua.includes('ipad')) return 'ios-web';
  if (ua.includes('win')) return 'web-win';
  if (ua.includes('mac')) return 'web-mac';
  if (ua.includes('linux')) return 'web-linux';
  return 'web';
}

export async function logAppStart(version: string): Promise<void> {
  await loadAppLogsFromDb();
  const platform = detectAppPlatform();
  const fields: Record<string, number> = {};
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number' && Number.isFinite(est.quota)) {
        fields.quotaBytes = est.quota;
      }
      if (typeof est.usage === 'number' && Number.isFinite(est.usage)) {
        fields.usageBytes = est.usage;
      }
      if (fields.quotaBytes && fields.quotaBytes > 0 && fields.usageBytes !== undefined) {
        fields.percentUsed = Math.round((fields.usageBytes / fields.quotaBytes) * 100);
      }
    }
  } catch {
    // StorageManager estimate may be blocked in restricted frames
  }
  appLog.info(
    'app',
    'APP_START',
    `Started v${sanitizeIdentifier(version, '0.0.0', 24)} on ${platform}`,
    fields
  );
}

export function installGlobalAppLogHooks(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const prevOnError = window.onerror;
  const onErrorHandler: OnErrorEventHandler = (
    message,
    source,
    lineno,
    colno,
    error
  ) => {
    const msg =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : typeof message === 'string'
          ? message
          : 'Uncaught error';
    appLog.error('window', 'UNCAUGHT_ERROR', msg, {
      line: typeof lineno === 'number' ? lineno : 0,
      col: typeof colno === 'number' ? colno : 0,
    });
    if (typeof prevOnError === 'function') {
      return prevOnError(message, source, lineno, colno, error);
    }
    return false;
  };
  window.onerror = onErrorHandler;

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event?.reason;
    const msg =
      reason instanceof Error
        ? `${reason.name}: ${reason.message}`
        : typeof reason === 'string'
          ? reason
          : 'Unhandled promise rejection';
    appLog.error('window', 'UNHANDLED_REJECTION', msg);
  };
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      void flushAppLog();
    }
  };
  const onPageHide = () => {
    void flushAppLog();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);

  // Observe long tasks > 200 ms without needing jl_perf enabled
  try {
    if (
      !longTaskObserver &&
      typeof PerformanceObserver !== 'undefined' &&
      (!Array.isArray(PerformanceObserver.supportedEntryTypes) ||
        PerformanceObserver.supportedEntryTypes.includes('longtask'))
    ) {
      longTaskObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        for (const entry of entries) {
          if (entry.duration > 200) {
            appLog.warn('perf', 'LONG_TASK', 'Long task exceeded 200ms', {
              durationMs: Math.round(entry.duration),
              startTimeMs: Math.round(entry.startTime),
            });
          }
        }
      });
      longTaskObserver.observe({ entryTypes: ['longtask'] });
    }
  } catch {
    longTaskObserver = null;
  }

  return () => {
    if (window.onerror === onErrorHandler) {
      window.onerror = prevOnError;
    }
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    if (longTaskObserver) {
      try {
        longTaskObserver.disconnect();
      } catch {
        // Ignore disconnect error
      }
      longTaskObserver = null;
    }
  };
}

export async function resetAppLogForTests(): Promise<void> {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  memoryEntries = [];
  memoryBytes = 0;
  pendingWriteQueue = [];
  pendingDeleteIds = [];
  clearRequested = false;
  dbLoaded = false;
  nextEntryId = 1;
  customSensitiveValues.clear();
  listeners.clear();
  if (flushInFlight) {
    await flushInFlight.catch(() => undefined);
  }
}
