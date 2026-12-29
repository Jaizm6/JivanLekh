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
export const ISSUE_RING_STORE_NAME = 'issue_events';
export const APP_LOG_MAX_BYTES = 3 * 1024 * 1024; // 3 MB
export const APP_LOG_MAX_ENTRIES = 5_000;
export const ISSUE_RING_MAX_EVENTS = 500;
export const ISSUE_RING_MAX_BYTES = 200 * 1024; // 200 KB
const APP_LOG_MAX_MESSAGE_LENGTH = 240;
const APP_LOG_FLUSH_DELAY_MS = 200;
const APP_LOG_MAX_BATCH_SIZE = 100;

export type IssueEventKind =
  | 'error'
  | 'warn'
  | 'slow'
  | 'breadcrumb'
  | 'anomaly'
  | 'paste'
  | 'mark';

export interface IssueEventContext {
  page?: string;
  viewMode?: string;
  skin?: string;
  mode?: string;
}

export interface IssuePasteMeta {
  formats: string[];
  sizeKb: number;
  lineCounts: Record<string, number>;
  blocksCreated: number;
  parseMs: number;
  renderMs: number;
  commits?: number;
  contentUpdates?: number;
  rootRenders?: number;
  layoutShift?: number;
  cancelled?: boolean;
  source?: string;
}

export interface IssueEvent {
  id: number;
  ts: number;
  kind: IssueEventKind;
  code: string;
  msg: string;
  ms?: number;
  budgetMs?: number;
  fields?: AppLogNumericFields;
  paste?: IssuePasteMeta;
  ctx?: IssueEventContext;
  attached?: IssueEvent[];
}

export interface IssueRingStats {
  count: number;
  bytes: number;
  maxEvents: number;
  maxBytes: number;
}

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
let appLogResetEpoch = 0;
const nativeSetTimeoutFn: ((cb: () => void, ms: number) => unknown) | null =
  typeof globalThis !== 'undefined' && typeof globalThis.setTimeout === 'function'
    ? globalThis.setTimeout.bind(globalThis)
    : null;
let longTaskObserver: PerformanceObserver | null = null;
let clsObserver: PerformanceObserver | null = null;
let recentClsScore = 0;
const listeners = new Set<() => void>();
const customSensitiveValues = new Set<string>();

// Fast in-memory issue ring buffer (zero JSON.stringify / IDB / React state on hot path)
let issueEvents: IssueEvent[] = [];
let issueBytes = 0;
let nextIssueId = 1;
let issueDirty = false;
let issueClearRequested = false;
let issueDbLoaded = false;
let issueIdleHandle: { kind: 'idle' | 'timeout'; handle: number } | null = null;
let currentIssueContext: IssueEventContext = {};
let latestMarkedMoment: IssueEvent | null = null;

export type PerfAction =
  | 'typing'
  | 'typing-debounced-work'
  | 'paste'
  | 'scroll'
  | 'backup'
  | 'open note'
  | 'autosave'
  | 'autosave-serialize'
  | 'autosave-write';

export type PerfCategory =
  | 'render'
  | 'parse'
  | 'serialize'
  | 'crypto'
  | 'storage';

const LAST_RELOAD_REASON_KEY = 'jl_last_reload_reason_v1';
let appStartLoggedInSession = false;
let activePerfContext: {
  action: PerfAction;
  category?: PerfCategory;
  expiresAt: number;
} | null = null;

export function beginPerfContext(
  action: PerfAction,
  category?: PerfCategory,
  ttlMs = 1500
): void {
  activePerfContext = {
    action,
    category,
    expiresAt: Date.now() + Math.max(100, ttlMs),
  };
}

export function clearPerfContext(): void {
  activePerfContext = null;
}

export function getActivePerfContext(now = Date.now()): {
  action?: PerfAction;
  category?: PerfCategory;
} {
  if (activePerfContext && now <= activePerfContext.expiresAt) {
    return {
      action: activePerfContext.action,
      category: activePerfContext.category,
    };
  }
  return {};
}

function inferPerfActionFromBreadcrumb(raw: string): PerfAction | null {
  const low = raw.toLowerCase();
  if (low.includes('paste')) return 'paste';
  if (low.includes('backup')) return 'backup';
  if (low.includes('scroll')) return 'scroll';
  if (low.includes('open note')) return 'open note';
  if (low.includes('typing') || low.includes('convert to') || low.includes('insert block')) {
    return 'typing';
  }
  return null;
}

export function logAppReload(reason: string): void {
  const safeReason = sanitizeIdentifier(reason, 'unknown', 60);
  try {
    localStorage.setItem(
      LAST_RELOAD_REASON_KEY,
      JSON.stringify({ reason: safeReason, at: Date.now() })
    );
  } catch {
    // Ignore storage unavailability during reload
  }
  appLog.warn('app', 'APP_RELOAD', `Reload reason: ${safeReason}`);
  void flushAppLog();
}

const encoder = new TextEncoder();

function estimateIssueEventBytes(ev: IssueEvent): number {
  let bytes = 96 + ev.code.length + ev.msg.length * 2;
  if (ev.fields) bytes += 64;
  if (ev.paste) bytes += 160;
  if (ev.ctx) bytes += 64;
  if (ev.attached) {
    for (let i = 0; i < ev.attached.length; i += 1) {
      bytes += 96 + ev.attached[i].code.length + ev.attached[i].msg.length * 2;
    }
  }
  return bytes;
}

function enforceIssueLimits(): void {
  while (
    issueEvents.length > ISSUE_RING_MAX_EVENTS ||
    issueBytes > ISSUE_RING_MAX_BYTES
  ) {
    const oldest = issueEvents.shift();
    if (!oldest) break;
    issueBytes = Math.max(0, issueBytes - estimateIssueEventBytes(oldest));
  }
}

function scheduleIssueIdlePersist(): void {
  if (issueIdleHandle !== null || typeof window === 'undefined') return;
  const run = () => {
    issueIdleHandle = null;
    if (issueDirty || issueClearRequested) {
      void flushIssueEvents();
    }
  };
  if (typeof window.requestIdleCallback === 'function') {
    issueIdleHandle = {
      kind: 'idle',
      handle: window.requestIdleCallback(run, { timeout: 2500 }),
    };
  } else {
    issueIdleHandle = {
      kind: 'timeout',
      handle: window.setTimeout(run, 1500),
    };
  }
}

export function setIssueContext(ctx: IssueEventContext): void {
  try {
    currentIssueContext = { ...currentIssueContext, ...ctx };
  } catch {
    // Logging never throws
  }
}

let issueRecordingSuppressed = false;

export function setIssueRecordingSuppressed(suppressed: boolean): void {
  issueRecordingSuppressed = Boolean(suppressed);
}

export function recordIssueEvent(
  kind: IssueEventKind,
  code: string,
  msg: string,
  opts?: {
    ms?: number;
    budgetMs?: number;
    fields?: Record<string, unknown>;
    paste?: IssuePasteMeta;
    attachLastMs?: number;
    skipRedact?: boolean;
  }
): IssueEvent | null {
  if (issueRecordingSuppressed) return null;
  try {
    const ts = Date.now();
    const safeMsg = opts?.skipRedact
      ? msg.slice(0, 180)
      : redactLogText(msg).slice(0, 180);
    const safeCode = sanitizeIdentifier(code, kind.toUpperCase(), 60);
    const safeFields = sanitizeNumericFields(opts?.fields);
    const attached =
      opts?.attachLastMs && opts.attachLastMs > 0
        ? issueEvents
            .filter((e) => e.ts >= ts - opts.attachLastMs!)
            .slice(-60)
            .map((e) => ({
              id: e.id,
              ts: e.ts,
              kind: e.kind,
              code: e.code,
              msg: e.msg,
              ...(e.ms !== undefined ? { ms: e.ms } : {}),
              ...(e.budgetMs !== undefined ? { budgetMs: e.budgetMs } : {}),
            }))
        : undefined;
    const ev: IssueEvent = {
      id: nextIssueId++,
      ts,
      kind,
      code: safeCode,
      msg: safeMsg,
      ...(typeof opts?.ms === 'number' && Number.isFinite(opts.ms)
        ? { ms: Math.round(opts.ms * 100) / 100 }
        : {}),
      ...(typeof opts?.budgetMs === 'number' && Number.isFinite(opts.budgetMs)
        ? { budgetMs: opts.budgetMs }
        : {}),
      ...(safeFields ? { fields: safeFields } : {}),
      ...(opts?.paste ? { paste: opts.paste } : {}),
      ...(currentIssueContext.page || currentIssueContext.skin
        ? { ctx: { ...currentIssueContext } }
        : {}),
      ...(attached ? { attached } : {}),
    };
    issueEvents.push(ev);
    issueBytes += estimateIssueEventBytes(ev);
    enforceIssueLimits();
    if (kind === 'mark') {
      latestMarkedMoment = ev;
    }
    issueDirty = true;
    scheduleIssueIdlePersist();
    return ev;
  } catch {
    return null;
  }
}

export function recordBreadcrumb(action: string, source?: string): void {
  const inferred = inferPerfActionFromBreadcrumb(action);
  if (inferred) {
    beginPerfContext(inferred, undefined, 2000);
  }
  recordIssueEvent('breadcrumb', source ? `UI_${source}` : 'UI_ACTION', action, {
    skipRedact: false,
  });
}

export function recordSlowAction(
  action: string,
  durationMs: number,
  budgetMs?: number
): void {
  if (!Number.isFinite(durationMs)) return;
  recordIssueEvent('slow', `SLOW_${action.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`, action, {
    ms: durationMs,
    budgetMs,
    skipRedact: true,
  });
}

export function recordAnomaly(
  code: string,
  message: string,
  fields?: Record<string, number>
): void {
  recordIssueEvent('anomaly', code, message, { fields });
}

export function getRecentLayoutShiftScore(): number {
  return Math.round(recentClsScore * 10000) / 10000;
}

export function recordPasteEvent(info: {
  formats: string[];
  sizeBytes: number;
  lineCounts: Record<string, number>;
  blocksCreated: number;
  parseMs: number;
  renderMs?: number;
  commits?: number;
  contentUpdates?: number;
  rootRenders?: number;
  layoutShift?: number;
  cancelled?: boolean;
  source?: string;
}): void {
  const safeFormats = info.formats
    .filter((f) => f === 'text/plain' || f === 'text/html' || f.startsWith('application/x-jivanlekh'))
    .slice(0, 4);
  const safeSource = info.source
    ? sanitizeIdentifier(info.source, 'paste', 48)
    : undefined;
  const sizeKb = Math.round((info.sizeBytes / 1024) * 100) / 100;
  const lineTotal = info.lineCounts.total ?? 0;
  recordIssueEvent(
    'paste',
    'PASTE_IN_NOTE',
    `Paste ${sizeKb}KB${safeSource ? ` src=${safeSource}` : ''} lines=${lineTotal} (${safeFormats.join(',') || 'unknown'}) -> ${info.blocksCreated} blocks`,
    {
      ms: Math.round((info.parseMs + (info.renderMs ?? 0)) * 100) / 100,
      paste: {
        formats: safeFormats,
        sizeKb,
        lineCounts: info.lineCounts,
        blocksCreated: info.blocksCreated,
        parseMs: Math.round(info.parseMs * 100) / 100,
        renderMs: Math.round((info.renderMs ?? 0) * 100) / 100,
        ...(safeSource ? { source: safeSource } : {}),
        ...(info.commits !== undefined ? { commits: info.commits } : {}),
        ...(info.contentUpdates !== undefined ? { contentUpdates: info.contentUpdates } : {}),
        ...(info.rootRenders !== undefined ? { rootRenders: info.rootRenders } : {}),
        ...(info.layoutShift !== undefined ? { layoutShift: Math.round(info.layoutShift * 10000) / 10000 } : {}),
        ...(info.cancelled ? { cancelled: true } : {}),
      },
      skipRedact: true,
    }
  );
}

export function recordMarkedMoment(userNote: string): IssueEvent | null {
  return recordIssueEvent(
    'mark',
    'MARKED_MOMENT',
    userNote.trim() || 'User marked this moment',
    { attachLastMs: 60_000 }
  );
}

export function getIssueEvents(limit?: number): IssueEvent[] {
  if (typeof limit === 'number' && limit > 0 && issueEvents.length > limit) {
    return issueEvents.slice(issueEvents.length - limit);
  }
  return [...issueEvents];
}

export function getLatestMarkedMoment(): IssueEvent | null {
  return latestMarkedMoment;
}

export function getIssueRingStats(): IssueRingStats {
  return {
    count: issueEvents.length,
    bytes: issueBytes,
    maxEvents: ISSUE_RING_MAX_EVENTS,
    maxBytes: ISSUE_RING_MAX_BYTES,
  };
}

export async function flushIssueEvents(): Promise<void> {
  if (issueIdleHandle !== null) {
    if (
      issueIdleHandle.kind === 'idle' &&
      typeof window !== 'undefined' &&
      typeof window.cancelIdleCallback === 'function'
    ) {
      window.cancelIdleCallback(issueIdleHandle.handle);
    } else if (typeof window !== 'undefined') {
      window.clearTimeout(issueIdleHandle.handle);
    }
    issueIdleHandle = null;
  }
  if (!issueDirty && !issueClearRequested) return;
  const doClear = issueClearRequested;
  issueClearRequested = false;
  issueDirty = false;
  let db: IDBDatabase | null = null;
  try {
    db = await openAppLogDb();
    if (!db.objectStoreNames.contains(ISSUE_RING_STORE_NAME)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(ISSUE_RING_STORE_NAME, 'readwrite');
      const store = tx.objectStore(ISSUE_RING_STORE_NAME);
      store.clear();
      if (!doClear) {
        const snapshot = issueEvents.slice(-ISSUE_RING_MAX_EVENTS);
        for (let i = 0; i < snapshot.length; i += 1) {
          store.put(snapshot[i]);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to persist issue events'));
      tx.onabort = () => reject(tx.error || new Error('Issue event persist aborted'));
    });
  } catch {
    // Keep ring buffer in memory
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close error
    }
  }
}

export async function loadIssueEventsFromDb(): Promise<IssueEvent[]> {
  if (issueDbLoaded) return getIssueEvents();
  let db: IDBDatabase | null = null;
  try {
    db = await openAppLogDb();
    if (!db.objectStoreNames.contains(ISSUE_RING_STORE_NAME)) {
      issueDbLoaded = true;
      return getIssueEvents();
    }
    const stored = await new Promise<IssueEvent[]>((resolve, reject) => {
      const tx = db!.transaction(ISSUE_RING_STORE_NAME, 'readonly');
      const req = tx.objectStore(ISSUE_RING_STORE_NAME).getAll();
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? (req.result as IssueEvent[]) : []);
      req.onerror = () => reject(req.error || new Error('Failed to load issue events'));
    });
    const byId = new Map<number, IssueEvent>();
    let maxId = 0;
    for (const item of stored) {
      if (item && typeof item.id === 'number') {
        byId.set(item.id, item);
        if (item.id > maxId) maxId = item.id;
      }
    }
    for (const item of issueEvents) {
      byId.set(item.id, item);
      if (item.id > maxId) maxId = item.id;
    }
    issueEvents = Array.from(byId.values()).sort((a, b) => a.id - b.id);
    issueBytes = issueEvents.reduce((s, e) => s + estimateIssueEventBytes(e), 0);
    enforceIssueLimits();
    if (maxId >= nextIssueId) nextIssueId = maxId + 1;
    const lastMark = [...issueEvents].reverse().find((e) => e.kind === 'mark') ?? null;
    if (lastMark) latestMarkedMoment = lastMark;
    issueDbLoaded = true;
  } catch {
    issueDbLoaded = true;
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close error
    }
  }
  return getIssueEvents();
}

export async function clearIssueEvents(): Promise<void> {
  issueEvents = [];
  issueBytes = 0;
  latestMarkedMoment = null;
  issueDirty = false;
  issueClearRequested = true;
  await flushIssueEvents();
}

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
      const req = indexedDB.open(APP_LOG_DB_NAME, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(APP_LOG_STORE_NAME)) {
          db.createObjectStore(APP_LOG_STORE_NAME, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(ISSUE_RING_STORE_NAME)) {
          db.createObjectStore(ISSUE_RING_STORE_NAME, { keyPath: 'id' });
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

async function performBatchPersist(epoch: number): Promise<void> {
  if (
    epoch !== appLogResetEpoch ||
    (!clearRequested &&
      pendingWriteQueue.length === 0 &&
      pendingDeleteIds.length === 0)
  ) {
    return;
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openAppLogDb();
    if (epoch !== appLogResetEpoch) return;
    while (
      epoch === appLogResetEpoch &&
      (clearRequested ||
        pendingWriteQueue.length > 0 ||
        pendingDeleteIds.length > 0)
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
  const epoch = appLogResetEpoch;
  const run = performBatchPersist(epoch).finally(() => {
    if (flushInFlight === run) {
      flushInFlight = null;
    }
  });
  flushInFlight = run;
  return run;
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
  if (level === 'error' || level === 'warn') {
    recordIssueEvent(level, entry.code, entry.message, {
      fields: entry.fields,
      skipRedact: true,
    });
  }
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
  if (appStartLoggedInSession) {
    return;
  }
  if (
    typeof window !== 'undefined' &&
    (window as Window & { __jlAppStartLogged?: boolean }).__jlAppStartLogged
  ) {
    appStartLoggedInSession = true;
    return;
  }
  appStartLoggedInSession = true;
  if (typeof window !== 'undefined') {
    (window as Window & { __jlAppStartLogged?: boolean }).__jlAppStartLogged = true;
  }
  await loadAppLogsFromDb();
  const platform = detectAppPlatform();
  const fields: Record<string, number> = {};
  let prevReloadSuffix = '';
  try {
    const rawReload = localStorage.getItem(LAST_RELOAD_REASON_KEY);
    if (rawReload) {
      localStorage.removeItem(LAST_RELOAD_REASON_KEY);
      const parsed = JSON.parse(rawReload) as { reason?: string };
      if (parsed?.reason) {
        prevReloadSuffix = ` (after reload: ${sanitizeIdentifier(parsed.reason, 'unknown', 48)})`;
      }
    }
  } catch {
    // Ignore reload marker read failures
  }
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
    `Started v${sanitizeIdentifier(version, '0.0.0', 24)} on ${platform}${prevReloadSuffix}`,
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
      void flushIssueEvents();
    }
  };
  const onPageHide = () => {
    void flushAppLog();
    void flushIssueEvents();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);

  // Observe long tasks > 50 ms (fast ring buffer); > 200 ms also logged to appLog
  try {
    if (
      !longTaskObserver &&
      typeof PerformanceObserver !== 'undefined' &&
      (!Array.isArray(PerformanceObserver.supportedEntryTypes) ||
        PerformanceObserver.supportedEntryTypes.includes('longtask'))
    ) {
      longTaskObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const perfCtx = getActivePerfContext();
        for (const entry of entries) {
          if (entry.duration > 50) {
            const dur = Math.round(entry.duration);
            const actionLabel = perfCtx.action || 'longtask';
            const catSuffix = perfCtx.category ? ` [${perfCtx.category}]` : '';
            recordSlowAction(`${actionLabel}${catSuffix}`, dur, 50);
            appLog.warn(
              'perf',
              'LONG_TASK',
              `Long task ${dur}ms action=${actionLabel}${perfCtx.category ? ` category=${perfCtx.category}` : ''}`,
              {
                durationMs: dur,
                startTimeMs: Math.round(entry.startTime),
              }
            );
          }
        }
      });
      longTaskObserver.observe({ entryTypes: ['longtask'] });
    }
  } catch {
    longTaskObserver = null;
  }

  try {
    if (
      !clsObserver &&
      typeof PerformanceObserver !== 'undefined' &&
      (!Array.isArray(PerformanceObserver.supportedEntryTypes) ||
        PerformanceObserver.supportedEntryTypes.includes('layout-shift'))
    ) {
      clsObserver = new PerformanceObserver((list) => {
        for (const e of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
          if (!e.hadRecentInput && typeof e.value === 'number' && e.value > 0) {
            recentClsScore += e.value;
            if (e.value >= 0.02) {
              recordAnomaly('LAYOUT_SHIFT', `Unexpected layout shift ${Math.round(e.value * 1000) / 1000}`, {
                cls: Math.round(e.value * 10000) / 10000,
              });
            }
          }
        }
      });
      clsObserver.observe({ type: 'layout-shift', buffered: true });
    }
  } catch {
    clsObserver = null;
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
    if (clsObserver) {
      try {
        clsObserver.disconnect();
      } catch {
        // Ignore disconnect error
      }
      clsObserver = null;
    }
  };
}

export async function resetAppLogForTests(): Promise<void> {
  appLogResetEpoch += 1;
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
  if (issueIdleHandle !== null) {
    if (
      issueIdleHandle.kind === 'idle' &&
      typeof window !== 'undefined' &&
      typeof window.cancelIdleCallback === 'function'
    ) {
      window.cancelIdleCallback(issueIdleHandle.handle);
    } else if (typeof window !== 'undefined') {
      window.clearTimeout(issueIdleHandle.handle);
    }
    issueIdleHandle = null;
  }
  issueEvents = [];
  issueBytes = 0;
  nextIssueId = 1;
  issueDirty = false;
  issueClearRequested = false;
  issueDbLoaded = false;
  currentIssueContext = {};
  latestMarkedMoment = null;
  appStartLoggedInSession = false;
  activePerfContext = null;
  recentClsScore = 0;
  if (typeof window !== 'undefined') {
    delete (window as Window & { __jlAppStartLogged?: boolean }).__jlAppStartLogged;
  }
  if (flushInFlight) {
    const prev = flushInFlight;
    if (nativeSetTimeoutFn) {
      await Promise.race([
        prev.catch(() => undefined),
        new Promise<void>((resolve) => {
          nativeSetTimeoutFn(resolve, 25);
        }),
      ]);
    } else {
      await prev.catch(() => undefined);
    }
    if (flushInFlight === prev) {
      flushInFlight = null;
    }
  }
}
