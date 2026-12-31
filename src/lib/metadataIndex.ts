/**
 * Minimal in-memory metadata index (created in PART 8B because Part 2B has not
 * produced a shared metadata index yet — logged in docs/BUILD_LOG.md).
 *
 * Strictly stores lightweight per-note metadata (kind, dateKey, time, entryType,
 * title, tags, notebookId, lock state, timestamps). Never stores full note bodies.
 * Calendar dots and the Journal page read from this index in O(1)/one pass.
 */

import type {
  JournalEntryType,
  JournalMoodId,
  NoteColorId,
  NoteItem,
  NoteKind,
  OpsStatus,
} from '../types/jivanlekh';
import { isValidJournalMood } from './journalMood';
import {
  deriveEntryHeadline,
  getOnThisDayLookupKeys,
  resolveNoteDateKey,
  resolveNoteTimeHHmm,
} from './journalModel';
import { normalizeTagKey } from './taxonomyUtils';
import { stripLinkMarkers } from './linkMarker';

export interface NoteMetadataRecord {
  id: string;
  title: string;
  headline: string;
  kind: NoteKind;
  dateKey: string;
  time: string;
  entryType: JournalEntryType | null;
  mood: JournalMoodId | null;
  opsDevice: string | null;
  opsTicket: string | null;
  opsStatus: OpsStatus | null;
  tags: readonly string[];
  tagKeys: readonly string[];
  notebookId: string | null;
  workspaceId: string | null;
  pinned: boolean;
  favorite: boolean;
  /** Alias for favorite so list/search consumers can read starred directly. */
  starred: boolean;
  locked: boolean;
  unreadable: boolean;
  /** Bounded plain-text snippet (strictly empty when vaulted/locked/unreadable). */
  snippet: string;
  /** Approximate UTF-8 byte length of the note body (0 when vaulted/unreadable). */
  size: number;
  color: NoteColorId | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface CalendarDotBucket {
  notesCount: number;
  journalCount: number;
  mood?: JournalMoodId | null;
}

export interface OnThisDayEntry {
  id: string;
  dateKey: string;
  time: string;
  year: number;
  entryType: JournalEntryType;
  locked: boolean;
  /** Strictly "Vaulted entry" when locked; never exposes plaintext title or body. */
  label: string;
  opsDevice: string | null;
  opsStatus: OpsStatus | null;
}

export interface OnThisDayYearGroup {
  year: number;
  entries: OnThisDayEntry[];
}

export interface MetadataIndex {
  byId: Map<string, NoteMetadataRecord>;
  /** Active (non-trashed) journal entry IDs sorted newest dateKey + time first. */
  journalIds: string[];
  /** Active journal entry IDs grouped by local dateKey (newest time first). */
  journalByDateKey: Map<string, string[]>;
  /** Active journal entry IDs grouped by `MM-DD` for instant O(1) "On This Day" lookup. */
  journalByMonthDay: Map<string, string[]>;
  /** Sorted unique dateKeys descending (newest day first). */
  journalDateKeysDesc: string[];
  /** Tag counts across active journal entries (lowercase key). */
  journalTagCounts: Map<string, number>;
  /** Canonical tag display names across active journal entries. */
  journalTagDisplay: Map<string, string>;
  /** Calendar dot counts per local dateKey computed in one metadata pass (no body scan). */
  calendarDotsByDate: Map<string, CalendarDotBucket>;
}

interface CachedMetadataEntry {
  tzSignature: string;
  index: MetadataIndex;
}

const INDEX_CACHE = new WeakMap<readonly NoteItem[], CachedMetadataEntry>();
let NOTE_META_CACHE = new WeakMap<
  NoteItem,
  { tzSignature: string; record: NoteMetadataRecord }
>();

export function clearNoteMetadataCache(): void {
  NOTE_META_CACHE = new WeakMap<
    NoteItem,
    { tzSignature: string; record: NoteMetadataRecord }
  >();
}

function getCurrentTzSignature(): string {
  const offset = new Date().getTimezoneOffset();
  const tzEnv =
    typeof process !== 'undefined' && process.env?.TZ ? process.env.TZ : '';
  return `${offset}|${tzEnv}`;
}

function compareJournalMetaDesc(
  a: NoteMetadataRecord,
  b: NoteMetadataRecord
): number {
  if (a.dateKey !== b.dateKey) {
    return a.dateKey > b.dateKey ? -1 : 1;
  }
  if (a.time !== b.time) {
    return a.time > b.time ? -1 : 1;
  }
  if (a.createdAt !== b.createdAt) {
    return a.createdAt > b.createdAt ? -1 : 1;
  }
  return a.id > b.id ? -1 : 1;
}

function compareJournalRecordsInDayDesc(
  a: NoteMetadataRecord,
  b: NoteMetadataRecord
): number {
  if (a.time !== b.time) {
    return a.time > b.time ? -1 : 1;
  }
  if (a.createdAt !== b.createdAt) {
    return a.createdAt > b.createdAt ? -1 : 1;
  }
  return a.id > b.id ? -1 : 1;
}

/**
 * Extracts a lightweight metadata record from a note.
 * For `kind === 'journal'`, `headline` is derived without retaining `note.content`.
 * For vaulted/locked or unreadable notes, `note.content` is NEVER read.
 */
export function extractNoteMetadata(note: NoteItem): NoteMetadataRecord {
  const tzSignature = getCurrentTzSignature();
  const cached = NOTE_META_CACHE.get(note);
  if (cached && cached.tzSignature === tzSignature) {
    return cached.record;
  }
  const kind: NoteKind = note.kind === 'journal' ? 'journal' : 'note';
  const locked = Boolean(note.locked);
  const unreadable = Boolean(note.unreadable);
  const rawTags = Array.isArray(note.tags) ? note.tags : [];
  const tagKeys: string[] = [];
  for (let i = 0; i < rawTags.length; i++) {
    const k = normalizeTagKey(rawTags[i]);
    if (k && !tagKeys.includes(k)) tagKeys.push(k);
  }
  const dateKey = resolveNoteDateKey(note);
  const time = resolveNoteTimeHHmm(note);

  const record: NoteMetadataRecord = {
    id: note.id,
    title: note.title || '',
    headline:
      locked
        ? stripLinkMarkers(note.title?.trim() || '') || 'Vaulted journal entry'
        : unreadable
          ? stripLinkMarkers(note.title?.trim() || '') || 'Unreadable Encrypted Entry'
          : note.title?.trim()
            ? stripLinkMarkers(note.title.trim())
            : kind === 'journal'
              ? deriveEntryHeadline('', note.content, false, false)
              : 'Untitled Note',
    kind,
    dateKey,
    time,
    entryType: kind === 'journal' ? (note.entryType ?? 'journal') : null,
    mood:
      kind === 'journal' && !locked && !unreadable && isValidJournalMood(note.mood)
        ? note.mood
        : null,
    opsDevice:
      kind === 'journal' && !locked && !unreadable
        ? (note.opsDevice?.trim() || null)
        : null,
    opsTicket:
      kind === 'journal' && !locked && !unreadable
        ? (note.opsTicket?.trim() || null)
        : null,
    opsStatus:
      kind === 'journal' && !locked && !unreadable
        ? (note.opsStatus ?? null)
        : null,
    tags: rawTags,
    tagKeys,
    notebookId: note.notebookId ?? null,
    workspaceId: note.workspaceId ?? null,
    pinned: Boolean(note.pinned),
    favorite: Boolean(note.favorite),
    starred: Boolean(note.favorite),
    locked,
    unreadable,
    snippet:
      locked || unreadable || kind === 'journal'
        ? ''
        : typeof note.content === 'string' && note.content.length > 0
          ? stripLinkMarkers(note.content.slice(0, 220))
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 120)
          : '',
    size:
      locked || unreadable
        ? 0
        : typeof note.content === 'string'
          ? stripLinkMarkers(note.content).length
          : 0,
    color: note.color ?? null,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    deletedAt: note.deletedAt ?? null,
  };
  NOTE_META_CACHE.set(note, { tzSignature, record });
  return record;
}

/**
 * Builds the full in-memory metadata index in ONE pass over `notes`.
 */
export function buildMetadataIndex(notes: readonly NoteItem[]): MetadataIndex {
  const byId = new Map<string, NoteMetadataRecord>();
  const journalRecords: NoteMetadataRecord[] = [];
  const journalByDateKey = new Map<string, string[]>();
  const journalTagCounts = new Map<string, number>();
  const journalTagDisplay = new Map<string, string>();
  const calendarDotsByDate = new Map<string, CalendarDotBucket>();

  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    const rec = extractNoteMetadata(note);
    byId.set(rec.id, rec);

    if (rec.deletedAt) continue;

    // One-pass calendar dots — strictly metadata, zero body scan
    const dotKey = rec.kind === 'journal' ? rec.dateKey : resolveNoteDateKey({
      dateKey: note.dateKey,
      dayDate: note.dayDate,
      createdAt: note.updatedAt || note.createdAt,
      updatedAt: note.updatedAt,
    });
    const dot = calendarDotsByDate.get(dotKey);
    const entryMood = rec.kind === 'journal' ? rec.mood : null;
    if (dot) {
      dot.notesCount += 1;
      if (rec.kind === 'journal') dot.journalCount += 1;
      if (entryMood && !dot.mood) dot.mood = entryMood;
    } else {
      calendarDotsByDate.set(dotKey, {
        notesCount: 1,
        journalCount: rec.kind === 'journal' ? 1 : 0,
        ...(entryMood ? { mood: entryMood } : {}),
      });
    }

    if (rec.kind === 'journal') {
      journalRecords.push(rec);
      for (let t = 0; t < rec.tags.length; t++) {
        const display = rec.tags[t].trim().replace(/^#+/, '');
        const key = display.toLowerCase();
        if (!key) continue;
        if (!journalTagDisplay.has(key)) journalTagDisplay.set(key, display);
        journalTagCounts.set(key, (journalTagCounts.get(key) ?? 0) + 1);
      }
    }
  }

  journalRecords.sort(compareJournalMetaDesc);
  const journalIds: string[] = new Array(journalRecords.length);
  const journalByMonthDay = new Map<string, string[]>();
  const journalDateKeysDesc: string[] = [];
  let prevDay = '';

  for (let i = 0; i < journalRecords.length; i++) {
    const rec = journalRecords[i];
    journalIds[i] = rec.id;
    let bucket = journalByDateKey.get(rec.dateKey);
    if (!bucket) {
      bucket = [];
      journalByDateKey.set(rec.dateKey, bucket);
    }
    bucket.push(rec.id);
    const mdKey = rec.dateKey.slice(5, 10);
    if (mdKey.length === 5) {
      let mdBucket = journalByMonthDay.get(mdKey);
      if (!mdBucket) {
        mdBucket = [];
        journalByMonthDay.set(mdKey, mdBucket);
      }
      mdBucket.push(rec.id);
    }
    if (rec.dateKey !== prevDay) {
      journalDateKeysDesc.push(rec.dateKey);
      prevDay = rec.dateKey;
    }
  }

  return {
    byId,
    journalIds,
    journalByDateKey,
    journalByMonthDay,
    journalDateKeysDesc,
    journalTagCounts,
    journalTagDisplay,
    calendarDotsByDate,
  };
}

/**
 * Returns a WeakMap-cached MetadataIndex for the given `notes` array reference.
 */
export function getCachedMetadataIndex(notes: readonly NoteItem[]): MetadataIndex {
  const tzSignature = getCurrentTzSignature();
  const hit = INDEX_CACHE.get(notes);
  if (hit && hit.tzSignature === tzSignature) return hit.index;
  const built = buildMetadataIndex(notes);
  INDEX_CACHE.set(notes, { tzSignature, index: built });
  return built;
}

export const METADATA_INDEX_BATCH_SIZE = 6;

export interface BatchIndexOptions {
  batchSize?: number;
  /** Return true to pause indexing while the user opens or navigates to a note. */
  shouldPause?: () => boolean;
  /** Optional AbortSignal to cancel background indexing cleanly. */
  signal?: AbortSignal;
  /** Optional progress callback invoked after each batch. */
  onProgress?: (indexedCount: number, totalCount: number) => void;
  /** Optional yield implementation (defaults to macrotask yield). */
  yieldFn?: () => Promise<void>;
}

/**
 * Builds the MetadataIndex in small yielding batches (~6 notes by default) so the
 * main thread never stalls on large workspaces. Pauses whenever `shouldPause()`
 * returns true and exits cleanly when `signal` aborts.
 */
export async function buildMetadataIndexInBatches(
  notes: readonly NoteItem[],
  opts: BatchIndexOptions = {}
): Promise<MetadataIndex | null> {
  const batchSize = Math.max(1, opts.batchSize ?? METADATA_INDEX_BATCH_SIZE);
  const yieldFn =
    opts.yieldFn ??
    (() => new Promise<void>((resolve) => { setTimeout(resolve, 0); }));

  const byId = new Map<string, NoteMetadataRecord>();
  const journalRecords: NoteMetadataRecord[] = [];
  const journalByDateKey = new Map<string, string[]>();
  const journalTagCounts = new Map<string, number>();
  const journalTagDisplay = new Map<string, string>();
  const calendarDotsByDate = new Map<string, CalendarDotBucket>();

  let i = 0;
  while (i < notes.length) {
    if (opts.signal?.aborted) return null;
    if (opts.shouldPause?.()) {
      await yieldFn();
      continue;
    }

    const end = Math.min(notes.length, i + batchSize);
    for (; i < end; i++) {
      const note = notes[i];
      const rec = extractNoteMetadata(note);
      byId.set(rec.id, rec);
      if (rec.deletedAt) continue;

      const dotKey =
        rec.kind === 'journal'
          ? rec.dateKey
          : resolveNoteDateKey({
              dateKey: note.dateKey,
              dayDate: note.dayDate,
              createdAt: note.updatedAt || note.createdAt,
              updatedAt: note.updatedAt,
            });
      const dot = calendarDotsByDate.get(dotKey);
      const entryMood = rec.kind === 'journal' ? rec.mood : null;
      if (dot) {
        dot.notesCount += 1;
        if (rec.kind === 'journal') dot.journalCount += 1;
        if (entryMood && !dot.mood) dot.mood = entryMood;
      } else {
        calendarDotsByDate.set(dotKey, {
          notesCount: 1,
          journalCount: rec.kind === 'journal' ? 1 : 0,
          ...(entryMood ? { mood: entryMood } : {}),
        });
      }

      if (rec.kind === 'journal') {
        journalRecords.push(rec);
        for (let t = 0; t < rec.tags.length; t++) {
          const display = rec.tags[t].trim().replace(/^#+/, '');
          const key = display.toLowerCase();
          if (!key) continue;
          if (!journalTagDisplay.has(key)) journalTagDisplay.set(key, display);
          journalTagCounts.set(key, (journalTagCounts.get(key) ?? 0) + 1);
        }
      }
    }

    opts.onProgress?.(i, notes.length);
    if (i < notes.length) {
      await yieldFn();
    }
  }

  if (opts.signal?.aborted) return null;
  journalRecords.sort(compareJournalMetaDesc);
  const journalIds: string[] = new Array(journalRecords.length);
  const journalByMonthDay = new Map<string, string[]>();
  const journalDateKeysDesc: string[] = [];
  let prevDay = '';

  for (let j = 0; j < journalRecords.length; j++) {
    const rec = journalRecords[j];
    journalIds[j] = rec.id;
    let bucket = journalByDateKey.get(rec.dateKey);
    if (!bucket) {
      bucket = [];
      journalByDateKey.set(rec.dateKey, bucket);
    }
    bucket.push(rec.id);
    const mdKey = rec.dateKey.slice(5, 10);
    if (mdKey.length === 5) {
      let mdBucket = journalByMonthDay.get(mdKey);
      if (!mdBucket) {
        mdBucket = [];
        journalByMonthDay.set(mdKey, mdBucket);
      }
      mdBucket.push(rec.id);
    }
    if (rec.dateKey !== prevDay) {
      journalDateKeysDesc.push(rec.dateKey);
      prevDay = rec.dateKey;
    }
  }

  return {
    byId,
    journalIds,
    journalByDateKey,
    journalByMonthDay,
    journalDateKeysDesc,
    journalTagCounts,
    journalTagDisplay,
    calendarDotsByDate,
  };
}

/**
 * Incrementally inserts or updates a single note inside an existing MetadataIndex
 * without re-scanning all notes (used by Quick Log for sub-50 ms saves).
 */
export function upsertNoteInMetadataIndex(
  prev: MetadataIndex,
  note: NoteItem
): MetadataIndex {
  const oldRec = prev.byId.get(note.id);
  const newRec = extractNoteMetadata(note);

  const byId = new Map(prev.byId);
  byId.set(newRec.id, newRec);

  const calendarDotsByDate = new Map(prev.calendarDotsByDate);
  if (oldRec && !oldRec.deletedAt) {
    const oldDot = calendarDotsByDate.get(oldRec.dateKey);
    if (oldDot) {
      const nextNotes = Math.max(0, oldDot.notesCount - 1);
      const nextJournal = Math.max(
        0,
        oldDot.journalCount - (oldRec.kind === 'journal' ? 1 : 0)
      );
      if (nextNotes === 0 && nextJournal === 0) {
        calendarDotsByDate.delete(oldRec.dateKey);
      } else {
        calendarDotsByDate.set(oldRec.dateKey, {
          notesCount: nextNotes,
          journalCount: nextJournal,
          ...(oldDot.mood && oldRec.mood !== oldDot.mood ? { mood: oldDot.mood } : {}),
        });
      }
    }
  }
  if (!newRec.deletedAt) {
    const dot = calendarDotsByDate.get(newRec.dateKey);
    const entryMood = newRec.kind === 'journal' ? newRec.mood : null;
    if (dot) {
      const nextMood =
        entryMood ?? (oldRec && oldRec.dateKey === newRec.dateKey && oldRec.mood === dot.mood ? null : dot.mood);
      calendarDotsByDate.set(newRec.dateKey, {
        notesCount: dot.notesCount + 1,
        journalCount: dot.journalCount + (newRec.kind === 'journal' ? 1 : 0),
        ...(nextMood ? { mood: nextMood } : {}),
      });
    } else {
      calendarDotsByDate.set(newRec.dateKey, {
        notesCount: 1,
        journalCount: newRec.kind === 'journal' ? 1 : 0,
        ...(entryMood ? { mood: entryMood } : {}),
      });
    }
  }

  // Fast path if neither old nor new is an active journal entry
  const oldIsActiveJournal = Boolean(oldRec && !oldRec.deletedAt && oldRec.kind === 'journal');
  const newIsActiveJournal = !newRec.deletedAt && newRec.kind === 'journal';
  if (!oldIsActiveJournal && !newIsActiveJournal) {
    return {
      ...prev,
      byId,
      calendarDotsByDate,
    };
  }

  const journalByDateKey = new Map(prev.journalByDateKey);
  const journalByMonthDay = new Map(prev.journalByMonthDay);
  const journalTagCounts = new Map(prev.journalTagCounts);
  const journalTagDisplay = new Map(prev.journalTagDisplay);
  const journalDateKeysDesc = [...prev.journalDateKeysDesc];

  if (oldIsActiveJournal && oldRec) {
    const oldBucket = journalByDateKey.get(oldRec.dateKey);
    if (oldBucket) {
      const filtered = oldBucket.filter((id) => id !== oldRec.id);
      if (filtered.length === 0) {
        journalByDateKey.delete(oldRec.dateKey);
        const idx = journalDateKeysDesc.indexOf(oldRec.dateKey);
        if (idx >= 0) journalDateKeysDesc.splice(idx, 1);
      } else {
        journalByDateKey.set(oldRec.dateKey, filtered);
      }
    }
    const oldMdKey = oldRec.dateKey.slice(5, 10);
    const oldMdBucket = journalByMonthDay.get(oldMdKey);
    if (oldMdBucket) {
      const filteredMd = oldMdBucket.filter((id) => id !== oldRec.id);
      if (filteredMd.length === 0) journalByMonthDay.delete(oldMdKey);
      else journalByMonthDay.set(oldMdKey, filteredMd);
    }
    for (const k of oldRec.tagKeys) {
      const c = (journalTagCounts.get(k) ?? 0) - 1;
      if (c <= 0) {
        journalTagCounts.delete(k);
        journalTagDisplay.delete(k);
      } else {
        journalTagCounts.set(k, c);
      }
    }
  }

  if (newIsActiveJournal) {
    const bucket = [...(journalByDateKey.get(newRec.dateKey) ?? []), newRec.id];
    bucket.sort((idA, idB) => {
      const ra = byId.get(idA);
      const rb = byId.get(idB);
      if (!ra || !rb) return 0;
      return compareJournalRecordsInDayDesc(ra, rb);
    });
    journalByDateKey.set(newRec.dateKey, bucket);
    const newMdKey = newRec.dateKey.slice(5, 10);
    if (newMdKey.length === 5) {
      const mdBucket = [...(journalByMonthDay.get(newMdKey) ?? []), newRec.id];
      mdBucket.sort((idA, idB) => {
        const ra = byId.get(idA);
        const rb = byId.get(idB);
        if (!ra || !rb) return 0;
        return compareJournalMetaDesc(ra, rb);
      });
      journalByMonthDay.set(newMdKey, mdBucket);
    }
    if (!journalDateKeysDesc.includes(newRec.dateKey)) {
      journalDateKeysDesc.push(newRec.dateKey);
      journalDateKeysDesc.sort((a, b) => (a > b ? -1 : a < b ? 1 : 0));
    }
    for (const raw of newRec.tags) {
      const display = raw.trim().replace(/^#+/, '');
      const k = display.toLowerCase();
      if (!k) continue;
      if (!journalTagDisplay.has(k)) journalTagDisplay.set(k, display);
      journalTagCounts.set(k, (journalTagCounts.get(k) ?? 0) + 1);
    }
  }

  const journalIds: string[] = [];
  for (let i = 0; i < journalDateKeysDesc.length; i++) {
    const ids = journalByDateKey.get(journalDateKeysDesc[i]);
    if (ids) {
      for (let j = 0; j < ids.length; j++) journalIds.push(ids[j]);
    }
  }

  return {
    byId,
    journalIds,
    journalByDateKey,
    journalByMonthDay,
    journalDateKeysDesc,
    journalTagCounts,
    journalTagDisplay,
    calendarDotsByDate,
  };
}

/**
 * Pure metadata-only helper returning whether a local dateKey has any journal entries.
 */
export function getJournalCountForDate(index: MetadataIndex, dateKey: string): number {
  return index.calendarDotsByDate.get(dateKey)?.journalCount ?? 0;
}

/**
 * Builds journal day groups strictly from metadata index without reading note bodies.
 */
export function getFilteredJournalDayGroups(
  index: MetadataIndex,
  filters?: {
    query?: string;
    entryType?: 'all' | JournalEntryType;
    tagKey?: string | null;
    fromDateKey?: string | null;
    toDateKey?: string | null;
  }
): Array<{ dateKey: string; entries: NoteMetadataRecord[] }> {
  const q = filters?.query?.trim().toLowerCase() ?? '';
  const entryType = filters?.entryType ?? 'all';
  const tagKey = filters?.tagKey ? filters.tagKey.trim().toLowerCase() : null;
  const fromKey = filters?.fromDateKey && /^\d{4}-\d{2}-\d{2}$/.test(filters.fromDateKey)
    ? filters.fromDateKey
    : null;
  const toKey = filters?.toDateKey && /^\d{4}-\d{2}-\d{2}$/.test(filters.toDateKey)
    ? filters.toDateKey
    : null;

  const groups: Array<{ dateKey: string; entries: NoteMetadataRecord[] }> = [];
  const days = index.journalDateKeysDesc;

  for (let i = 0; i < days.length; i++) {
    const dateKey = days[i];
    if (fromKey && dateKey < fromKey) continue;
    if (toKey && dateKey > toKey) continue;
    const ids = index.journalByDateKey.get(dateKey);
    if (!ids || ids.length === 0) continue;

    const entries: NoteMetadataRecord[] = [];
    for (let j = 0; j < ids.length; j++) {
      const rec = index.byId.get(ids[j]);
      if (!rec || rec.deletedAt) continue;
      if (entryType !== 'all' && rec.entryType !== entryType) continue;
      if (tagKey && !rec.tagKeys.includes(tagKey)) continue;
      if (q) {
        const hitHeadline = !rec.locked && !rec.unreadable && rec.headline.toLowerCase().includes(q);
        const hitTitle = !rec.locked && !rec.unreadable && rec.title.toLowerCase().includes(q);
        const hitTag = rec.tagKeys.some((k) => k.includes(q));
        const hitType = (rec.entryType ?? 'journal').includes(q);
        const hitDate = dateKey.includes(q);
        const hitOpsDevice = Boolean(rec.opsDevice && rec.opsDevice.toLowerCase().includes(q));
        const hitOpsTicket = Boolean(rec.opsTicket && rec.opsTicket.toLowerCase().includes(q));
        const hitOpsStatus = Boolean(rec.opsStatus && rec.opsStatus.toLowerCase().includes(q));
        if (
          !hitHeadline &&
          !hitTitle &&
          !hitTag &&
          !hitType &&
          !hitDate &&
          !hitOpsDevice &&
          !hitOpsTicket &&
          !hitOpsStatus
        ) {
          continue;
        }
      }
      entries.push(rec);
    }

    if (entries.length > 0) {
      groups.push({ dateKey, entries });
    }
  }

  return groups;
}

/**
 * Returns "On This Day" entries from earlier years grouped by year (newest first).
 * Reads exclusively from the `journalByMonthDay` metadata map (never scans note bodies).
 * Handles leap day (29-02 entries appear on 28-02 in non-leap years) and strictly
 * redacts vaulted entries to "Vaulted entry" + year until unlocked.
 */
export function getOnThisDayGroups(
  index: MetadataIndex,
  targetDateKey: string
): OnThisDayYearGroup[] {
  const lookup = getOnThisDayLookupKeys(targetDateKey);
  if (!lookup) return [];

  const seenIds = new Set<string>();
  const byYear = new Map<number, OnThisDayEntry[]>();

  for (let k = 0; k < lookup.monthDayKeys.length; k++) {
    const ids = index.journalByMonthDay.get(lookup.monthDayKeys[k]);
    if (!ids) continue;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const rec = index.byId.get(id);
      if (!rec || rec.deletedAt || rec.kind !== 'journal') continue;
      const year = Number(rec.dateKey.slice(0, 4));
      if (!Number.isFinite(year) || year >= lookup.year) continue;

      const isRedacted = rec.locked || rec.unreadable;
      const entry: OnThisDayEntry = {
        id: rec.id,
        dateKey: rec.dateKey,
        time: rec.time,
        year,
        entryType: rec.entryType ?? 'journal',
        locked: isRedacted,
        label: isRedacted ? 'Vaulted entry' : rec.headline,
        opsDevice: isRedacted ? null : rec.opsDevice,
        opsStatus: isRedacted ? null : rec.opsStatus,
      };
      const arr = byYear.get(year);
      if (arr) arr.push(entry);
      else byYear.set(year, [entry]);
    }
  }

  const yearsDesc = Array.from(byYear.keys()).sort((a, b) => b - a);
  return yearsDesc.map((year) => {
    const entries = byYear.get(year)!;
    entries.sort((a, b) => (a.time > b.time ? -1 : a.time < b.time ? 1 : 0));
    return { year, entries };
  });
}

/** O(1) count of "On This Day" entries from earlier years (for Calendar entry point). */
export function getOnThisDayCount(
  index: MetadataIndex,
  targetDateKey: string
): number {
  const lookup = getOnThisDayLookupKeys(targetDateKey);
  if (!lookup) return 0;
  let count = 0;
  const seen = new Set<string>();
  for (let k = 0; k < lookup.monthDayKeys.length; k++) {
    const ids = index.journalByMonthDay.get(lookup.monthDayKeys[k]);
    if (!ids) continue;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (seen.has(id)) continue;
      seen.add(id);
      const rec = index.byId.get(id);
      if (!rec || rec.deletedAt || rec.kind !== 'journal') continue;
      const year = Number(rec.dateKey.slice(0, 4));
      if (Number.isFinite(year) && year < lookup.year) count += 1;
    }
  }
  return count;
}
