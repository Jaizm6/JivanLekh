/**
 * Shared, zero-dependency, pure & cached DD-MM-YYYY date formatter and parser.
 *
 * Permanent app rule: every user-facing date (UI, exports, filenames, logs,
 * diagnostics, reports, BUILD_LOG) uses DD-MM-YYYY with dashes (e.g. 22-12-2026).
 * Machine formats (ISO timestamps, JSON keys, sync manifests) stay untouched.
 */

export type TimeFormatMode = '12h' | '24h';
export type ListDateStyle = 'DD-MON' | 'DD-MM';

export const DEFAULT_LIST_DATE_STYLE: ListDateStyle = 'DD-MON';

export function normalizeListDateStyle(value: unknown): ListDateStyle {
  return value === 'DD-MM' ? 'DD-MM' : 'DD-MON';
}

export interface ParsedUserDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  iso: string; // YYYY-MM-DD (storage/machine format)
  formatted: string; // DD-MM-YYYY (display format)
}

export interface FormatTimeOptions {
  seconds?: boolean;
  timeFormat?: TimeFormatMode;
}

export interface FormatDateTimeOptions extends FormatTimeOptions {
  separator?: string;
}

export interface FormatDateRelativeOptions extends FormatTimeOptions {
  includeTime?: boolean;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const WEEKDAY_SHORT_UPPER = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
const WEEKDAY_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const MAX_CACHE_ENTRIES = 2000;
const formatCache = new Map<string, string>();
let currentTimeFormat: TimeFormatMode = '12h';

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function pad3(n: number): string {
  if (n < 10) return `00${n}`;
  if (n < 100) return `0${n}`;
  return String(n);
}

function cacheSet(key: string, value: string): string {
  if (formatCache.size >= MAX_CACHE_ENTRIES) {
    // Evict oldest ~25% to keep bounded memory and O(1) amortized writes
    let drop = Math.floor(MAX_CACHE_ENTRIES / 4);
    for (const k of formatCache.keys()) {
      formatCache.delete(k);
      if (--drop <= 0) break;
    }
  }
  formatCache.set(key, value);
  return value;
}

/** Updates the global time display format (12h/24h) from user settings. */
export function setAppTimeFormat(mode: TimeFormatMode): void {
  const next: TimeFormatMode = mode === '24h' ? '24h' : '12h';
  if (next !== currentTimeFormat) {
    currentTimeFormat = next;
  }
}

/** Returns the active time display format (12h/24h). */
export function getAppTimeFormat(): TimeFormatMode {
  return currentTimeFormat;
}

/** Clears internal formatting cache (used by tests or timezone resets). */
export function clearDateFormatCache(): void {
  formatCache.clear();
}

/**
 * Parses a Date, epoch ms, YYYY-MM-DD local date, DD-MM-YYYY user date, or ISO
 * timestamp into a valid local Date. Returns null for invalid/empty inputs.
 */
export function toValidDate(
  input: Date | string | number | null | undefined
): Date | null {
  if (input === null || input === undefined || input === '') return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    const d = new Date(input);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Date-only YYYY-MM-DD: construct in local timezone so it never shifts a day
  const isoOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoOnly) {
    const y = Number(isoOnly[1]);
    const m = Number(isoOnly[2]);
    const d = Number(isoOnly[3]);
    const check = new Date(Date.UTC(y, m - 1, d));
    if (
      check.getUTCFullYear() !== y ||
      check.getUTCMonth() !== m - 1 ||
      check.getUTCDate() !== d
    ) {
      return null;
    }
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }

  // User DD-MM-YYYY / DD/MM/YYYY / DD.MM.YYYY
  const userParsed = parseUserDate(trimmed);
  if (userParsed) {
    return new Date(userParsed.year, userParsed.month - 1, userParsed.day, 0, 0, 0, 0);
  }

  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

function makeCacheKey(
  kind: string,
  input: Date | string | number,
  extra: string
): string | null {
  if (input instanceof Date) {
    const ms = input.getTime();
    if (Number.isNaN(ms)) return null;
    return `${kind}|${ms}|${input.getTimezoneOffset()}|${extra}`;
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    const d = new Date(input);
    if (Number.isNaN(d.getTime())) return null;
    return `${kind}|${input}|${d.getTimezoneOffset()}|${extra}`;
  }
  const d = toValidDate(input);
  if (!d) return null;
  return `${kind}|${input}|${d.getTimezoneOffset()}|${extra}`;
}

function formatDateFromObj(d: Date): string {
  return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
}

function formatTimeFromObj(
  d: Date,
  mode: TimeFormatMode,
  seconds: boolean
): string {
  const h24 = d.getHours();
  const min = pad2(d.getMinutes());
  const sec = seconds ? `:${pad2(d.getSeconds())}` : '';
  if (mode === '24h') {
    return `${pad2(h24)}:${min}${sec}`;
  }
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const period = h24 >= 12 ? 'PM' : 'AM';
  return `${pad2(h12)}:${min}${sec} ${period}`;
}

/**
 * Formats any valid date input as `DD-MM-YYYY` (e.g. `22-12-2026`).
 * Pure and cached for repeated calls (e.g. virtualized note list rows).
 */
export function formatDate(
  input: Date | string | number | null | undefined
): string {
  if (input === null || input === undefined || input === '') return '—';
  const key = makeCacheKey('d', input, '');
  if (key === null) return '—';
  const cached = formatCache.get(key);
  if (cached !== undefined) return cached;
  const d = toValidDate(input);
  if (!d) return '—';
  return cacheSet(key, formatDateFromObj(d));
}

/**
 * Formats a date compactly for note list rows ONLY (`DD-MON` or `DD-MM`, e.g. `21-Dec` or `21-12`).
 * When the date's year differs from `now`'s year, appends `-{YYYY}` (`21-Dec-2025` / `21-12-2025`).
 * Pure and cached; never uses Intl / toLocaleDateString.
 */
export function formatDateShort(
  input: Date | string | number | null | undefined,
  style: ListDateStyle = DEFAULT_LIST_DATE_STYLE,
  now: Date = new Date()
): string {
  if (input === null || input === undefined || input === '') return '—';
  const resolvedStyle: ListDateStyle = style === 'DD-MM' ? 'DD-MM' : 'DD-MON';
  const currentYear = now.getFullYear();
  const key = makeCacheKey('ds', input, `${resolvedStyle}|${currentYear}`);
  if (key === null) return '—';
  const cached = formatCache.get(key);
  if (cached !== undefined) return cached;
  const d = toValidDate(input);
  if (!d) return '—';
  const dd = pad2(d.getDate());
  const mid =
    resolvedStyle === 'DD-MM' ? pad2(d.getMonth() + 1) : MONTH_SHORT[d.getMonth()];
  const base = `${dd}-${mid}`;
  const out = d.getFullYear() !== currentYear ? `${base}-${d.getFullYear()}` : base;
  return cacheSet(key, out);
}

/**
 * Formats time according to the user's 12h/24h setting (default `getAppTimeFormat()`).
 * Uses pure arithmetic — never Intl / toLocaleTimeString.
 */
export function formatTime(
  input: Date | string | number | null | undefined,
  options?: FormatTimeOptions
): string {
  if (input === null || input === undefined || input === '') return '—';
  const mode = options?.timeFormat ?? currentTimeFormat;
  const seconds = Boolean(options?.seconds);
  const key = makeCacheKey('t', input, `${mode}|${seconds ? 's' : ''}`);
  if (key === null) return '—';
  const cached = formatCache.get(key);
  if (cached !== undefined) return cached;
  const d = toValidDate(input);
  if (!d) return '—';
  return cacheSet(key, formatTimeFromObj(d, mode, seconds));
}

/**
 * Formats a date and time as `DD-MM-YYYY hh:mm AM/PM` (12h) or `DD-MM-YYYY HH:MM` (24h).
 */
export function formatDateTime(
  input: Date | string | number | null | undefined,
  options?: FormatDateTimeOptions
): string {
  if (input === null || input === undefined || input === '') return '—';
  const mode = options?.timeFormat ?? currentTimeFormat;
  const seconds = Boolean(options?.seconds);
  const sep = options?.separator ?? ' ';
  const key = makeCacheKey('dt', input, `${mode}|${seconds ? 's' : ''}|${sep}`);
  if (key === null) return '—';
  const cached = formatCache.get(key);
  if (cached !== undefined) return cached;
  const d = toValidDate(input);
  if (!d) return '—';
  const out = `${formatDateFromObj(d)}${sep}${formatTimeFromObj(d, mode, seconds)}`;
  return cacheSet(key, out);
}

/**
 * Formats a date with optional relative label next to the full DD-MM-YYYY date.
 * Relative words (`Today`, `Yesterday`) NEVER replace the full date.
 */
export function formatDateRelative(
  input: Date | string | number | null | undefined,
  now: Date = new Date(),
  options?: FormatDateRelativeOptions
): string {
  if (input === null || input === undefined || input === '') return '—';
  const d = toValidDate(input);
  if (!d) return '—';
  const mode = options?.timeFormat ?? currentTimeFormat;
  const seconds = Boolean(options?.seconds);
  const includeTime = Boolean(options?.includeTime);
  const todayStamp = formatDateFromObj(now);
  const key = makeCacheKey(
    'rel',
    input,
    `${todayStamp}|${includeTime ? 'it' : ''}|${mode}|${seconds ? 's' : ''}`
  );
  if (key !== null) {
    const cached = formatCache.get(key);
    if (cached !== undefined) return cached;
  }

  // Use UTC calendar day diff to stay DST-safe across 23h/25h days
  const targetUtc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const nowUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dayDiff = Math.round((nowUtc - targetUtc) / 86_400_000);

  const base = includeTime
    ? `${formatDateFromObj(d)} ${formatTimeFromObj(d, mode, seconds)}`
    : formatDateFromObj(d);

  const out =
    dayDiff === 0
      ? `Today · ${base}`
      : dayDiff === 1
        ? `Yesterday · ${base}`
        : base;

  return key !== null ? cacheSet(key, out) : out;
}

export function formatWeekdayShort(
  input: Date | string | number | null | undefined
): string {
  const d = toValidDate(input);
  return d ? WEEKDAY_SHORT[d.getDay()] : '';
}

export function formatWeekdayShortUpper(
  input: Date | string | number | null | undefined
): string {
  const d = toValidDate(input);
  return d ? WEEKDAY_SHORT_UPPER[d.getDay()] : '';
}

export function formatWeekdayLong(
  input: Date | string | number | null | undefined
): string {
  const d = toValidDate(input);
  return d ? WEEKDAY_LONG[d.getDay()] : '';
}

export function formatDateWithWeekday(
  input: Date | string | number | null | undefined
): string {
  const d = toValidDate(input);
  if (!d) return '—';
  return `${WEEKDAY_SHORT[d.getDay()]} ${formatDateFromObj(d)}`;
}

/**
 * Parses user-entered date strings strictly in day-first order.
 * Accepts `DD-MM-YYYY`, `DD/MM/YYYY`, or `DD.MM.YYYY` (single- or two-digit day/month,
 * 4-digit year, matching separator). Rejects impossible dates (e.g. `29-02-2025`,
 * `32-01-2026`, `02/30/2026`) and NEVER swaps day and month.
 */
export function parseUserDate(raw: string): ParsedUserDate | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/.exec(trimmed);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[3]);
  const year = Number(match[4]);

  if (year < 1000 || year > 9999) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  const dd = pad2(day);
  const mm = pad2(month);
  const yyyy = String(year);
  return {
    year,
    month,
    day,
    iso: `${yyyy}-${mm}-${dd}`,
    formatted: `${dd}-${mm}-${yyyy}`,
  };
}

/**
 * Parses a user-entered date + optional time string (DD-MM-YYYY [HH:mm[:ss] [AM|PM]]).
 * Never swaps day and month; rejects impossible dates and out-of-range times.
 */
export function parseUserDateTime(raw: string): Date | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/\s+/);
  const datePart = parseUserDate(parts[0]);
  if (!datePart) return null;

  if (parts.length === 1) {
    return new Date(datePart.year, datePart.month - 1, datePart.day, 0, 0, 0, 0);
  }

  const timeMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(parts[1]);
  if (!timeMatch) return null;
  let hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  const seconds = timeMatch[3] ? Number(timeMatch[3]) : 0;
  if (minutes < 0 || minutes > 59 || seconds < 0 || seconds > 59) return null;

  const period = parts[2]?.toUpperCase();
  if (period) {
    if (period !== 'AM' && period !== 'PM') return null;
    if (hours < 1 || hours > 12) return null;
    if (period === 'AM' && hours === 12) hours = 0;
    else if (period === 'PM' && hours !== 12) hours += 12;
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  return new Date(
    datePart.year,
    datePart.month - 1,
    datePart.day,
    hours,
    minutes,
    seconds,
    0
  );
}

/** Formats a stored YYYY-MM-DD value as `DD-MM-YYYY` for text input display. */
export function formatIsoToDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (m) {
    return `${m[3]}-${m[2]}-${m[1]}`;
  }
  const d = toValidDate(iso);
  return d ? formatDateFromObj(d) : '';
}

/** Filename stamp `DD-MM-YYYY` (local time). */
export function formatFilenameDateStamp(date: Date = new Date()): string {
  return formatDateFromObj(date);
}

/** Filename stamp `DD-MM-YYYY-HHmm` (local time). */
export function formatFilenameDateTimeStamp(date: Date = new Date()): string {
  return `${formatDateFromObj(date)}-${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}

/** Filename stamp `DD-MM-YYYY-HHmmss-SSS` (local time) for unique replaced sync archives. */
export function formatFilenamePreciseStamp(date: Date = new Date()): string {
  return `${formatDateFromObj(date)}-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}-${pad3(date.getMilliseconds())}`;
}

/**
 * Recognizes both new DD-MM-YYYY and legacy YYYY-MM-DD JivanLekh backup filenames
 * (case-insensitive). Used strictly for identification, NEVER for sorting/retention.
 */
export function isRecognizedBackupFilename(filename: string): boolean {
  if (typeof filename !== 'string') return false;
  const name = filename.trim();
  return (
    /^jivanlekh-backup-\d{2}-\d{2}-\d{4}-\d{4}\.json$/i.test(name) ||
    /^jivanlekh-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json$/i.test(name) ||
    /^jivanlekh-export-\d{2}-\d{2}-\d{4}\.json$/i.test(name) ||
    /^jivanlekh-export-\d{4}-\d{2}-\d{2}\.json$/i.test(name) ||
    /^jivanlekh-encrypted-\d{2}-\d{2}-\d{4}\.jlbackup\.json$/i.test(name) ||
    /^jivanlekh-encrypted-\d{4}-\d{2}-\d{2}\.jlbackup\.json$/i.test(name) ||
    /^jivanlekh-safety-before-import-\d{2}-\d{2}-\d{4}-\d{4}\.json$/i.test(name) ||
    /^jivanlekh-safety-before-import-\d{4}-\d{2}-\d{2}-\d{4}\.json$/i.test(name)
  );
}

/**
 * Pure metadata-based descending timestamp sort for retention & picking newest.
 * Never compares filenames.
 */
export function sortByTimestampDesc<T>(
  items: readonly T[],
  getTimestampMs: (item: T) => number
): T[] {
  return [...items].sort((a, b) => {
    const ta = getTimestampMs(a);
    const tb = getTimestampMs(b);
    const na = Number.isFinite(ta) ? ta : 0;
    const nb = Number.isFinite(tb) ? tb : 0;
    return nb - na;
  });
}
