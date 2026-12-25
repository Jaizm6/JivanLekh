/**
 * JivanOS External Intake v1 integration (Transport C: one-way URL handoff).
 * Follows docs/INTEGRATIONS_JIVANOS.md exactly. Dynamically imported when needed
 * so the main bundle stays under budget.
 */

import { stripInlineFormatting } from './inlineRichText';
import {
  isValidLinkId,
  LINK_MARKER_FAST_CHAR,
  parseIncomingNoteLink,
  stripLinkMarkers,
  type ParsedIncomingNoteLink,
} from './linkMarker';

export const JIVANOS_MAX_QUERY_LENGTH = 4096;
export const JIVANOS_MAX_TITLE_LENGTH = 200;
export const JIVANOS_MAX_NOTES_LENGTH = 5000;
export const JIVANOS_MAX_SOURCE_TITLE_LENGTH = 160;
export const JIVANOS_MAX_SOURCE_URL_LENGTH = 1024;
export const JIVANOS_MAX_CHECKLIST_ITEMS = 50;
export const JIVANOS_MAX_CHECKLIST_ITEM_LENGTH = 300;
export const JIVANOS_MAX_IDEMPOTENCY_KEY_LENGTH = 320;
export const JIVANOS_MAX_REF_ID_LENGTH = 128;

export const JIVANOS_ALLOWED_RETURN_ORIGINS = new Set<string>([
  'https://jivanlekh.app',
  'https://www.jivanlekh.app',
  'https://jivanlekh.web.app',
  'https://jivanlekh.firebaseapp.com',
  'http://localhost:3001',
  'http://localhost:5173',
  'http://localhost:5174',
]);

export type JivanosErrorCode =
  | 'UNSUPPORTED_VERSION'
  | 'INVALID_PAYLOAD'
  | 'MISSING_TITLE'
  | 'INVALID_SOURCE'
  | 'INVALID_URL'
  | 'INVALID_RETURN_URL'
  | 'INVALID_IDEMPOTENCY_KEY'
  | 'INVALID_DUE'
  | 'INVALID_CHECKLIST'
  | 'UNSAFE_CONTENT'
  | 'URL_TOO_LONG'
  | 'MALFORMED_ENCODING'
  | 'NOT_FOUND';

export type JivanosPriority = 'high' | 'medium' | 'low' | 'P1' | 'P2' | 'P3' | 'P4';

export type JivanosQuadrant =
  | 'urgent_important'
  | 'not_urgent_important'
  | 'urgent_not_important'
  | 'not_urgent_not_important'
  | 'neither';

export type JivanosReminderType = 'none' | 'notification' | 'alarm';
export type JivanosReminderTiming =
  | 'on_time'
  | '5m'
  | '10m'
  | '15m'
  | '30m'
  | '1h'
  | '1d';

export interface JivanosDuePayload {
  date?: string; // YYYY-MM-DD
  time?: string; // HH:mm
  start?: string; // HH:mm
  end?: string; // HH:mm
  isAllDay?: boolean;
}

export interface JivanosSourcePayload {
  v: 1;
  app: 'jivanlekh';
  kind: 'note';
  refId: string;
  subRefId?: string;
  title: string;
  url: string;
}

export interface JivanosCreatePayloadV1 {
  v: 1;
  idempotencyKey: string;
  title: string;
  notes?: string;
  due?: JivanosDuePayload;
  priority?: JivanosPriority;
  quadrant?: JivanosQuadrant;
  reminders?: {
    type: JivanosReminderType;
    timing: JivanosReminderTiming;
  };
  checklist?: string[];
  source: JivanosSourcePayload;
}

export interface JivanosBuildPayloadInput {
  noteId: string;
  linkId: string;
  noteTitle: string;
  title: string;
  notes?: string;
  dueDate?: string;
  dueTime?: string;
  start?: string;
  end?: string;
  isAllDay?: boolean;
  priority?: JivanosPriority;
  quadrant?: JivanosQuadrant;
  reminderType?: JivanosReminderType;
  reminderTiming?: JivanosReminderTiming;
  checklist?: string[];
  currentOrigin?: string;
  idempotencyKey?: string;
}

const VALID_REF_ID_RE = /^[a-zA-Z0-9._:@/-]+$/;
const VALID_ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const FORBIDDEN_CTRL_SINGLE_LINE_RE = /[\x00-\x1F\x7F]/;
const FORBIDDEN_CTRL_NOTES_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;
const UNSAFE_HTML_TAG_RE = /<script\b|<\/?[a-z][a-z0-9]*(?:\s[^>]*)?\/?>/i;

const VALID_PRIORITIES = new Set<string>(['high', 'medium', 'low', 'P1', 'P2', 'P3', 'P4']);
const VALID_QUADRANTS = new Set<string>([
  'urgent_important',
  'not_urgent_important',
  'urgent_not_important',
  'not_urgent_not_important',
  'neither',
]);
const VALID_REMINDER_TYPES = new Set<string>(['none', 'notification', 'alarm']);
const VALID_REMINDER_TIMINGS = new Set<string>([
  'on_time',
  '5m',
  '10m',
  '15m',
  '30m',
  '1h',
  '1d',
]);

export function hasUnsafeContent(text: string, allowNewlinesAndTabs: boolean): boolean {
  if (!text) return false;
  if (UNSAFE_HTML_TAG_RE.test(text)) return true;
  return allowNewlinesAndTabs
    ? FORBIDDEN_CTRL_NOTES_RE.test(text)
    : FORBIDDEN_CTRL_SINGLE_LINE_RE.test(text);
}

function isRealIsoCalendarDate(iso: string): boolean {
  if (!VALID_ISO_DATE_RE.test(iso)) return false;
  const [yStr, mStr, dStr] = iso.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(y) || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Normalizes stored block Markdown / inline HTML into clean single-line plain text
 * suitable for pre-filling the Send Sheet title or checklist items.
 */
export function cleanBlockTextForJivanos(raw: string, allowNewlines = false): string {
  if (!raw) return '';
  const withoutMarkers = stripLinkMarkers(raw);
  const strippedInline = stripInlineFormatting(withoutMarkers)
    .replace(/<[^>]+>/g, ' ');
  if (allowNewlines) {
    return strippedInline
      .replace(/\r\n?/g, '\n')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
      .trim();
  }
  return strippedInline
    .replace(/[\x00-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateJivanosOrigin(
  raw: string | null | undefined
): { ok: true; origin: string } | { ok: false; errorCode: 'INVALID_URL'; message: string } {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return {
      ok: false,
      errorCode: 'INVALID_URL',
      message: 'Set your JivanOS address (https://... or http://localhost:...).',
    };
  }
  if (/\s/.test(trimmed)) {
    return {
      ok: false,
      errorCode: 'INVALID_URL',
      message: 'JivanOS address cannot contain spaces.',
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      errorCode: 'INVALID_URL',
      message: 'Enter a valid https:// address or http://localhost[:port].',
    };
  }
  if (parsed.username || parsed.password) {
    return {
      ok: false,
      errorCode: 'INVALID_URL',
      message: 'JivanOS address cannot include a username or password.',
    };
  }
  const isHttps = parsed.protocol === 'https:';
  const isLocalhostHttp =
    parsed.protocol === 'http:' && parsed.hostname.toLowerCase() === 'localhost';
  if (!isHttps && !isLocalhostHttp) {
    return {
      ok: false,
      errorCode: 'INVALID_URL',
      message: 'JivanOS address must use https:// (or http://localhost[:port] for local use).',
    };
  }
  if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) {
    return {
      ok: false,
      errorCode: 'INVALID_URL',
      message: 'Enter only the origin (e.g. https://jivanos.example.com), without a path or query.',
    };
  }
  return { ok: true, origin: parsed.origin };
}

export function buildIdempotencyKey(noteId: string, linkId: string): string {
  return `jivanlekh:${noteId}:${linkId}`;
}

export function buildReturnUrl(
  noteId: string,
  linkId: string,
  currentOrigin?: string
): string {
  const origin =
    currentOrigin ??
    (typeof window !== 'undefined' && window.location ? window.location.origin : '');
  const encodedNote = encodeURIComponent(noteId);
  const encodedBlock = encodeURIComponent(linkId);
  if (origin && JIVANOS_ALLOWED_RETURN_ORIGINS.has(origin)) {
    return `${origin}/?note=${encodedNote}&block=${encodedBlock}`;
  }
  return `jivanlekh://open?note=${encodedNote}&block=${encodedBlock}`;
}

export function buildSourceUrl(
  noteId: string,
  linkId: string,
  currentOrigin?: string
): string {
  const candidate = buildReturnUrl(noteId, linkId, currentOrigin);
  if (candidate.length <= JIVANOS_MAX_SOURCE_URL_LENGTH) {
    return candidate;
  }
  const fallback = `jivanlekh://open?note=${encodeURIComponent(noteId)}`;
  return fallback.slice(0, JIVANOS_MAX_SOURCE_URL_LENGTH);
}

export interface ExtractedChecklistResult {
  items: string[];
  truncatedCount: number;
}

export interface BlockLikeForChecklist {
  type: string;
  text: string;
  indent?: number;
}

export function extractNestedChecklist(
  blocks: readonly BlockLikeForChecklist[],
  parentIndex: number
): ExtractedChecklistResult {
  if (parentIndex < 0 || parentIndex >= blocks.length) {
    return { items: [], truncatedCount: 0 };
  }
  const parentIndent = blocks[parentIndex]?.indent ?? 0;
  const items: string[] = [];
  let truncatedCount = 0;

  for (let i = parentIndex + 1; i < blocks.length; i += 1) {
    const blk = blocks[i];
    if (!blk || blk.type !== 'todo') break;
    const indent = blk.indent ?? 0;
    if (indent <= parentIndent) break;

    const clean = cleanBlockTextForJivanos(blk.text, false).slice(
      0,
      JIVANOS_MAX_CHECKLIST_ITEM_LENGTH
    );
    if (!clean) continue;
    if (items.length < JIVANOS_MAX_CHECKLIST_ITEMS) {
      items.push(clean);
    } else {
      truncatedCount += 1;
    }
  }
  return { items, truncatedCount };
}

export function encodeBase64Url(input: string): string {
  let bytes: Uint8Array;
  if (typeof TextEncoder !== 'undefined') {
    bytes = new TextEncoder().encode(input);
  } else {
    bytes = Uint8Array.from(Buffer.from(input, 'utf8'));
  }

  let base64: string;
  if (typeof Buffer !== 'undefined') {
    base64 = Buffer.from(bytes).toString('base64');
  } else {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    base64 = btoa(binary);
  }
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeBase64Url(b64u: string): string {
  if (!b64u || !/^[A-Za-z0-9_-]+$/.test(b64u)) {
    throw new Error('MALFORMED_ENCODING');
  }
  const padLen = (4 - (b64u.length % 4)) % 4;
  const base64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);

  let bytes: Uint8Array;
  if (typeof Buffer !== 'undefined') {
    bytes = new Uint8Array(Buffer.from(base64, 'base64'));
  } else {
    const binary = atob(base64);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
  }
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }
  return Buffer.from(bytes).toString('utf8');
}

export function buildPayload(
  input: JivanosBuildPayloadInput
):
  | { ok: true; payload: JivanosCreatePayloadV1; kind: 'task' | 'event' }
  | { ok: false; errorCode: JivanosErrorCode; message: string } {
  const noteId = (input.noteId || '').trim();
  const linkId = (input.linkId || '').trim();
  if (!noteId || noteId.length > JIVANOS_MAX_REF_ID_LENGTH || !VALID_REF_ID_RE.test(noteId)) {
    return { ok: false, errorCode: 'INVALID_SOURCE', message: 'Invalid note identifier.' };
  }
  if (!linkId || linkId.length > JIVANOS_MAX_REF_ID_LENGTH || !VALID_REF_ID_RE.test(linkId)) {
    return { ok: false, errorCode: 'INVALID_SOURCE', message: 'Invalid block identifier.' };
  }

  const idempotencyKey = (input.idempotencyKey ?? buildIdempotencyKey(noteId, linkId)).trim();
  if (
    !idempotencyKey ||
    idempotencyKey.length > JIVANOS_MAX_IDEMPOTENCY_KEY_LENGTH ||
    !VALID_REF_ID_RE.test(idempotencyKey)
  ) {
    return {
      ok: false,
      errorCode: 'INVALID_IDEMPOTENCY_KEY',
      message: 'Invalid idempotency key for JivanOS item.',
    };
  }

  const rawTitle = (input.title || '').replace(/\r?\n/g, ' ').trim();
  if (!rawTitle) {
    return {
      ok: false,
      errorCode: 'MISSING_TITLE',
      message: 'Title is required.',
    };
  }
  if (hasUnsafeContent(rawTitle, false)) {
    return {
      ok: false,
      errorCode: 'UNSAFE_CONTENT',
      message: 'Title cannot contain HTML tags or control characters.',
    };
  }
  if (rawTitle.length > JIVANOS_MAX_TITLE_LENGTH) {
    return {
      ok: false,
      errorCode: 'INVALID_PAYLOAD',
      message: `Title must be at most ${JIVANOS_MAX_TITLE_LENGTH} characters.`,
    };
  }

  let cleanNotes: string | undefined;
  if (input.notes !== undefined && input.notes !== '') {
    const normalizedNotes = input.notes.replace(/\r\n?/g, '\n');
    if (normalizedNotes.trim().length > 0) {
      if (hasUnsafeContent(normalizedNotes, true)) {
        return {
          ok: false,
          errorCode: 'UNSAFE_CONTENT',
          message: 'Notes cannot contain HTML tags or control characters.',
        };
      }
      if (normalizedNotes.length > JIVANOS_MAX_NOTES_LENGTH) {
        return {
          ok: false,
          errorCode: 'INVALID_PAYLOAD',
          message: `Notes must be at most ${JIVANOS_MAX_NOTES_LENGTH} characters.`,
        };
      }
      cleanNotes = normalizedNotes;
    }
  }

  const dueDate = input.dueDate?.trim() || '';
  const dueTime = input.dueTime?.trim() || '';
  const start = input.start?.trim() || '';
  const end = input.end?.trim() || '';

  if (dueDate && !isRealIsoCalendarDate(dueDate)) {
    return {
      ok: false,
      errorCode: 'INVALID_DUE',
      message: 'Due date must be a valid calendar date.',
    };
  }
  if (dueTime && !VALID_HHMM_RE.test(dueTime)) {
    return {
      ok: false,
      errorCode: 'INVALID_DUE',
      message: 'Due time must be formatted as HH:mm.',
    };
  }
  if ((start && !end) || (!start && end)) {
    return {
      ok: false,
      errorCode: 'INVALID_DUE',
      message: 'Events require both a start time and an end time.',
    };
  }
  if (start && end) {
    if (!VALID_HHMM_RE.test(start) || !VALID_HHMM_RE.test(end) || end <= start) {
      return {
        ok: false,
        errorCode: 'INVALID_DUE',
        message: 'End time must be later than start time.',
      };
    }
  }

  const isEvent = Boolean(start && end);
  let due: JivanosDuePayload | undefined;
  if (dueDate || dueTime || isEvent || input.isAllDay !== undefined) {
    due = {};
    if (dueDate) due.date = dueDate;
    if (isEvent) {
      due.start = start;
      due.end = end;
    } else if (dueTime) {
      due.time = dueTime;
    }
    if (input.isAllDay !== undefined) {
      due.isAllDay = Boolean(input.isAllDay);
    }
  }

  let priority: JivanosPriority | undefined;
  let quadrant: JivanosQuadrant | undefined;
  if (isEvent) {
    if (input.priority !== undefined) {
      if (!VALID_PRIORITIES.has(input.priority)) {
        return { ok: false, errorCode: 'INVALID_PAYLOAD', message: 'Invalid event priority.' };
      }
      priority = input.priority;
    }
  } else if (input.quadrant !== undefined) {
    if (!VALID_QUADRANTS.has(input.quadrant)) {
      return { ok: false, errorCode: 'INVALID_PAYLOAD', message: 'Invalid task quadrant.' };
    }
    quadrant = input.quadrant;
  }

  let reminders: JivanosCreatePayloadV1['reminders'] | undefined;
  if (input.reminderType && input.reminderType !== 'none') {
    const timing = input.reminderTiming ?? 'on_time';
    if (!VALID_REMINDER_TYPES.has(input.reminderType) || !VALID_REMINDER_TIMINGS.has(timing)) {
      return { ok: false, errorCode: 'INVALID_PAYLOAD', message: 'Invalid reminder options.' };
    }
    reminders = { type: input.reminderType, timing };
  } else if (input.reminderType === 'none') {
    reminders = { type: 'none', timing: input.reminderTiming ?? 'on_time' };
  }

  let checklist: string[] | undefined;
  if (input.checklist && input.checklist.length > 0) {
    if (input.checklist.length > JIVANOS_MAX_CHECKLIST_ITEMS) {
      return {
        ok: false,
        errorCode: 'INVALID_CHECKLIST',
        message: `Checklist cannot exceed ${JIVANOS_MAX_CHECKLIST_ITEMS} items.`,
      };
    }
    const cleanedItems: string[] = [];
    for (const rawItem of input.checklist) {
      const itemText = rawItem.replace(/\r?\n/g, ' ').trim();
      if (!itemText) continue;
      if (hasUnsafeContent(itemText, false)) {
        return {
          ok: false,
          errorCode: 'UNSAFE_CONTENT',
          message: 'Checklist items cannot contain HTML tags or control characters.',
        };
      }
      if (itemText.length > JIVANOS_MAX_CHECKLIST_ITEM_LENGTH) {
        return {
          ok: false,
          errorCode: 'INVALID_CHECKLIST',
          message: `Each checklist item must be at most ${JIVANOS_MAX_CHECKLIST_ITEM_LENGTH} characters.`,
        };
      }
      cleanedItems.push(itemText);
    }
    if (cleanedItems.length > 0) {
      checklist = cleanedItems;
    }
  }

  const normalizedSourceTitle = cleanBlockTextForJivanos(input.noteTitle || 'Untitled Note', false)
    .slice(0, JIVANOS_MAX_SOURCE_TITLE_LENGTH) || 'Untitled Note';
  if (hasUnsafeContent(normalizedSourceTitle, false)) {
    return {
      ok: false,
      errorCode: 'UNSAFE_CONTENT',
      message: 'Note title contains unsafe characters.',
    };
  }

  const sourceUrl = buildSourceUrl(noteId, linkId, input.currentOrigin);
  if (sourceUrl.length > JIVANOS_MAX_SOURCE_URL_LENGTH) {
    return {
      ok: false,
      errorCode: 'INVALID_SOURCE',
      message: 'Source link URL exceeds maximum length.',
    };
  }

  const payload: JivanosCreatePayloadV1 = {
    v: 1,
    idempotencyKey,
    title: rawTitle,
    ...(cleanNotes !== undefined ? { notes: cleanNotes } : {}),
    ...(due ? { due } : {}),
    ...(priority ? { priority } : {}),
    ...(quadrant ? { quadrant } : {}),
    ...(reminders ? { reminders } : {}),
    ...(checklist ? { checklist } : {}),
    source: {
      v: 1,
      app: 'jivanlekh',
      kind: 'note',
      refId: noteId,
      subRefId: linkId,
      title: normalizedSourceTitle,
      url: sourceUrl,
    },
  };

  return { ok: true, payload, kind: isEvent ? 'event' : 'task' };
}

export interface EncodedHandoffResult {
  url: string;
  queryString: string;
  queryLength: number;
  exceedsLimit: boolean;
  charsOver: number;
}

export function encodeHandoffUrl(
  jivanosOrigin: string,
  payload: JivanosCreatePayloadV1,
  returnUrl: string
):
  | ({ ok: true } & EncodedHandoffResult)
  | { ok: false; errorCode: JivanosErrorCode; message: string } {
  const originCheck = validateJivanosOrigin(jivanosOrigin);
  if (!originCheck.ok) {
    return originCheck;
  }

  if (
    !returnUrl ||
    (!returnUrl.startsWith('jivanlekh://') &&
      !JIVANOS_ALLOWED_RETURN_ORIGINS.has(returnUrl.split('/?')[0]))
  ) {
    return {
      ok: false,
      errorCode: 'INVALID_RETURN_URL',
      message: 'Invalid return URL.',
    };
  }

  const encodedCreate = encodeBase64Url(JSON.stringify(payload));
  const encodedReturn = encodeURIComponent(returnUrl);
  const queryString = `create=${encodedCreate}&returnUrl=${encodedReturn}`;
  const queryLength = queryString.length;
  const exceedsLimit = queryLength > JIVANOS_MAX_QUERY_LENGTH;
  const charsOver = Math.max(0, queryLength - JIVANOS_MAX_QUERY_LENGTH);

  return {
    ok: true,
    url: `${originCheck.origin}/?${queryString}`,
    queryString,
    queryLength,
    exceedsLimit,
    charsOver,
  };
}

export function buildOpenInJivanosUrl(
  jivanosOrigin: string,
  idempotencyKey: string
): { ok: true; url: string } | { ok: false; errorCode: JivanosErrorCode; message: string } {
  const originCheck = validateJivanosOrigin(jivanosOrigin);
  if (!originCheck.ok) {
    return originCheck;
  }
  const key = (idempotencyKey || '').trim();
  if (!key || key.length > JIVANOS_MAX_IDEMPOTENCY_KEY_LENGTH || !VALID_REF_ID_RE.test(key)) {
    return {
      ok: false,
      errorCode: 'INVALID_IDEMPOTENCY_KEY',
      message: 'Invalid link key.',
    };
  }
  return {
    ok: true,
    url: `${originCheck.origin}/?open=source:${encodeURIComponent(key)}`,
  };
}

export { parseIncomingNoteLink, type ParsedIncomingNoteLink };

/**
 * Opens a validated JivanOS handoff or item URL via Electron IPC when available,
 * otherwise triggers an external safe anchor navigation (never window.open or window.alert).
 */
export async function openExternalHandoffUrl(url: string): Promise<boolean> {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const isHttps = parsed.protocol === 'https:';
  const isLocalhostHttp =
    parsed.protocol === 'http:' && parsed.hostname.toLowerCase() === 'localhost';
  if (!isHttps && !isLocalhostHttp) {
    return false;
  }

  if (typeof window !== 'undefined' && window.JivanOSBridge?.openExternalUrl) {
    return await window.JivanOSBridge.openExternalUrl(parsed.toString());
  }

  if (typeof document !== 'undefined') {
    const a = document.createElement('a');
    a.href = parsed.toString();
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  }

  return false;
}

export { isValidLinkId, LINK_MARKER_FAST_CHAR, stripLinkMarkers };
