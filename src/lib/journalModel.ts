import type {
  JournalEntryType,
  NoteColorId,
  NoteItem,
  OpsStatus,
} from '../types/jivanlekh';
import {
  formatDate,
  formatDateRelative,
  formatTime,
  formatWeekdayLong,
  toValidDate,
} from './dateFormat';
import { stripLinkMarkers } from './linkMarker';

export const JOURNAL_ENTRY_TYPES: readonly JournalEntryType[] = [
  'journal',
  'quick',
  'ops',
];

export const OPS_STATUSES: readonly OpsStatus[] = [
  'Done',
  'Failed',
  'Rolled back',
  'Info',
];

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Returns the `MM-DD` lookup keys for "On This Day".
 * On 28-02 in a non-leap year, also includes `02-29` so leap-day entries appear.
 */
export function getOnThisDayLookupKeys(dateKey: string): {
  year: number;
  monthDayKeys: string[];
} | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateKey || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const mm = m[2];
  const dd = m[3];
  const monthDayKeys = [`${mm}-${dd}`];
  if (mm === '02' && dd === '28' && !isLeapYear(year)) {
    monthDayKeys.push('02-29');
  }
  return { year, monthDayKeys };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Returns the device's LOCAL calendar day as an internal `YYYY-MM-DD` key.
 * Never uses UTC (`toISOString().slice(0, 10)`). Handles midnight, DST transitions,
 * and changed device timezones accurately.
 */
export function computeLocalDateKey(
  input: Date | string | number = new Date()
): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
  }
  const d =
    input instanceof Date
      ? input
      : typeof input === 'number'
        ? new Date(input)
        : toValidDate(input);
  if (!d || Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/**
 * Returns the device's LOCAL wall-clock time as internal `HH:mm` (24-hour).
 */
export function computeLocalTimeHHmm(
  input: Date | string | number = new Date()
): string {
  const d =
    input instanceof Date
      ? input
      : typeof input === 'number'
        ? new Date(input)
        : toValidDate(input);
  if (!d || Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  }
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * Strictly parses a local wall-clock time string (`H:mm` or `HH:mm`, 24-hour).
 */
export function parseLocalTimeHHmm(raw: string): {
  hours: number;
  minutes: number;
  normalized: string;
} | null {
  if (typeof raw !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return { hours, minutes, normalized: `${pad2(hours)}:${pad2(minutes)}` };
}

/**
 * Combines a local `dateKey` (`YYYY-MM-DD`) and local `time` (`HH:mm`) into a
 * local `Date` object. Safely handles DST gaps/folds using the JS local Date constructor.
 */
export function combineLocalDateKeyAndTime(
  dateKey: string,
  timeHHmm: string
): Date | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateKey || '').trim());
  const tm = parseLocalTimeHHmm(timeHHmm || '00:00');
  if (!dm || !tm) return null;
  const y = Number(dm[1]);
  const mo = Number(dm[2]);
  const d = Number(dm[3]);
  const check = new Date(y, mo - 1, d, tm.hours, tm.minutes, 0, 0);
  if (
    check.getFullYear() !== y ||
    check.getMonth() !== mo - 1 ||
    check.getDate() !== d
  ) {
    return null;
  }
  return check;
}

/**
 * Moves a journal entry to a new local dateKey and/or local time (HH:mm).
 * Returns null if dateKey or time is invalid.
 */
export function resolveJournalDateTimePatch(
  nextDateKey: string,
  nextTimeHHmm: string
): {
  dateKey: string;
  dayDate: string;
  time: string;
  updatedAt: string;
} | null {
  const parsedTime = parseLocalTimeHHmm(nextTimeHHmm);
  if (!parsedTime) return null;
  const dt = combineLocalDateKeyAndTime(nextDateKey, parsedTime.normalized);
  if (!dt) return null;
  const resolvedKey = computeLocalDateKey(dt);
  const resolvedTime = computeLocalTimeHHmm(dt);
  return {
    dateKey: resolvedKey,
    dayDate: resolvedKey,
    time: resolvedTime,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Shifts a journal entry's local time by `deltaMinutes`. Crossing midnight or DST
 * boundaries automatically moves `dateKey` to the previous or next local calendar day.
 */
export function adjustEntryTimeByMinutes(
  dateKey: string,
  timeHHmm: string,
  deltaMinutes: number
): { dateKey: string; time: string } | null {
  const base = combineLocalDateKeyAndTime(dateKey, timeHHmm);
  if (!base) return null;
  const shifted = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    base.getHours(),
    base.getMinutes() + deltaMinutes,
    0,
    0
  );
  return {
    dateKey: computeLocalDateKey(shifted),
    time: computeLocalTimeHHmm(shifted),
  };
}

export function isJournalNote(note: Pick<NoteItem, 'kind'>): boolean {
  return note.kind === 'journal';
}

export function resolveNoteDateKey(
  note: Pick<NoteItem, 'dateKey' | 'dayDate' | 'createdAt' | 'updatedAt'>
): string {
  if (note.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(note.dateKey)) {
    return note.dateKey;
  }
  if (note.dayDate && /^\d{4}-\d{2}-\d{2}$/.test(note.dayDate)) {
    return note.dayDate;
  }
  return computeLocalDateKey(note.createdAt || note.updatedAt);
}

export function resolveNoteTimeHHmm(
  note: Pick<NoteItem, 'time' | 'createdAt' | 'updatedAt'>
): string {
  const parsed = note.time ? parseLocalTimeHHmm(note.time) : null;
  if (parsed) return parsed.normalized;
  return computeLocalTimeHHmm(note.createdAt || note.updatedAt);
}

/**
 * Extracts a short single-line title / first-line display label from content.
 * Never reveals content for locked or unreadable notes.
 */
export function deriveEntryHeadline(
  title: string,
  content: string,
  locked?: boolean,
  unreadable?: boolean
): string {
  const cleanTitle = (title || '').trim();
  if (unreadable) return cleanTitle || 'Unreadable Encrypted Entry';
  if (locked) return cleanTitle || 'Vaulted journal entry';
  if (cleanTitle) return cleanTitle;
  const text = content || '';
  if (!text) return 'Untitled entry';
  // Scan only up to the first 300 chars to avoid allocating on huge notes
  const slice = text.length > 300 ? text.slice(0, 300) : text;
  const lines = slice.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const ln = stripLinkMarkers(lines[i])
      .replace(/^#+\s*/, '')
      .replace(/^[-*]\s+(\[[ xX]\]\s+)?/, '')
      .trim();
    if (ln) return ln.length > 90 ? `${ln.slice(0, 90)}…` : ln;
  }
  return 'Untitled entry';
}

export interface CreateJournalEntryOptions {
  title?: string;
  content?: string;
  entryType?: JournalEntryType;
  dateKey?: string;
  time?: string;
  tags?: string[];
  notebookId?: string | null;
  workspaceId?: string | null;
  color?: NoteColorId | null;
  locked?: boolean;
  opsDevice?: string | null;
  opsTicket?: string | null;
  opsStatus?: OpsStatus | null;
  now?: Date;
}

/**
 * Builds a new `kind: 'journal'` NoteItem using local dateKey and time.
 * Pure & O(1) — suitable for instant Quick Log (< 50 ms) without opening the editor.
 */
export function createJournalNoteItem(opts: CreateJournalEntryOptions = {}): NoteItem {
  const now = opts.now ?? new Date();
  const nowIso = now.toISOString();
  const dateKey = opts.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(opts.dateKey)
    ? opts.dateKey
    : computeLocalDateKey(now);
  const parsedTime = opts.time ? parseLocalTimeHHmm(opts.time) : null;
  const time = parsedTime ? parsedTime.normalized : computeLocalTimeHHmm(now);
  const entryType: JournalEntryType = opts.entryType ?? 'journal';
  const tags = Array.isArray(opts.tags)
    ? Array.from(new Set(opts.tags.map((t) => t.trim().replace(/^#+/, '')).filter(Boolean)))
    : [];

  const rand = Math.random().toString(36).slice(2, 7);
  const id = `note_j_${dateKey}_${now.getTime().toString(36)}_${rand}`;

  return {
    id,
    title: opts.title ?? '',
    content: opts.content ?? '',
    notebookId: opts.notebookId ?? null,
    workspaceId: opts.workspaceId ?? null,
    kind: 'journal',
    dateKey,
    dayDate: dateKey,
    time,
    entryType,
    opsDevice: entryType === 'ops' ? (opts.opsDevice?.trim() || null) : null,
    opsTicket: entryType === 'ops' ? (opts.opsTicket?.trim() || null) : null,
    opsStatus: entryType === 'ops' ? (opts.opsStatus ?? 'Info') : null,
    tags,
    pinned: false,
    favorite: false,
    color: opts.color ?? (entryType === 'quick' ? 'blue' : entryType === 'ops' ? 'orange' : 'green'),
    locked: Boolean(opts.locked),
    createdAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
  };
}

/**
 * Formats a journal day group header strictly using shared DD-MM-YYYY formatters.
 * Relative words (`Today`, `Yesterday`) appear beside the full date, never instead of it.
 */
export function formatJournalDayHeader(
  dateKey: string,
  now: Date = new Date()
): {
  dateText: string;
  weekday: string;
  fullLabel: string;
  relativeWord: 'Today' | 'Yesterday' | null;
} {
  const dateText = formatDate(dateKey);
  const weekday = formatWeekdayLong(dateKey);
  const rel = formatDateRelative(dateKey, now);
  const relativeWord = rel.startsWith('Today · ')
    ? 'Today'
    : rel.startsWith('Yesterday · ')
      ? 'Yesterday'
      : null;
  const fullLabel = relativeWord
    ? `${relativeWord} · ${dateText}`
    : dateText;
  return { dateText, weekday, fullLabel, relativeWord };
}

/**
 * Formats a journal entry's local time respecting the user's 12h/24h preference.
 */
export function formatJournalEntryTime(
  timeHHmm: string | null | undefined,
  fallbackIso: string
): string {
  const parsed = timeHHmm ? parseLocalTimeHHmm(timeHHmm) : null;
  if (parsed) {
    const tmp = new Date(2026, 0, 1, parsed.hours, parsed.minutes, 0, 0);
    return formatTime(tmp);
  }
  return formatTime(fallbackIso);
}

/**
 * Formats a compact entry type label for UI badges & accessibility.
 */
export function getJournalEntryTypeLabel(
  entryType: JournalEntryType | null | undefined
): string {
  if (entryType === 'quick') return 'Quick';
  if (entryType === 'ops') return 'Ops';
  return 'Journal';
}
