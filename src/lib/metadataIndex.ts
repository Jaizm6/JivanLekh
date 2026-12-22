/**
 * Minimal in-memory metadata index (created in PART 8B because Part 2B has not
 * produced a shared metadata index yet — logged in docs/BUILD_LOG.md).
 *
 * Strictly stores lightweight per-note metadata (kind, dateKey, time, entryType,
 * title, tags, notebookId, lock state, timestamps). Never stores full note bodies.
 * Calendar dots and the Journal page read from this index in O(1)/one pass.
 */

import type { JournalEntryType, NoteColorId, NoteItem, NoteKind } from '../types/jivanlekh';
import {
  deriveEntryHeadline,
  resolveNoteDateKey,
  resolveNoteTimeHHmm,
} from './journalModel';
import { normalizeTagKey } from './taxonomyUtils';

export interface NoteMetadataRecord {
  id: string;
  title: string;
  headline: string;
  kind: NoteKind;
  dateKey: string;
  time: string;
  entryType: JournalEntryType | null;
  tags: readonly string[];
  tagKeys: readonly string[];
  notebookId: string | null;
  workspaceId: string | null;
  pinned: boolean;
  favorite: boolean;
  locked: boolean;
  unreadable: boolean;
  color: NoteColorId | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface CalendarDotBucket {
  notesCount: number;
  journalCount: number;
}

export interface MetadataIndex {
  byId: Map<string, NoteMetadataRecord>;
  /** Active (non-trashed) journal entry IDs sorted newest dateKey + time first. */
  journalIds: string[];
  /** Active journal entry IDs grouped by local dateKey (newest time first). */
  journalByDateKey: Map<string, string[]>;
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

  return {
    id: note.id,
    title: note.title || '',
    headline:
      locked
        ? note.title?.trim() || 'Vaulted journal entry'
        : unreadable
          ? note.title?.trim() || 'Unreadable Encrypted Entry'
          : note.title?.trim()
            ? note.title.trim()
            : kind === 'journal'
              ? deriveEntryHeadline('', note.content, false, false)
              : 'Untitled Note',
    kind,
    dateKey,
    time,
    entryType: kind === 'journal' ? (note.entryType ?? 'journal') : null,
    tags: rawTags,
    tagKeys,
    notebookId: note.notebookId ?? null,
    workspaceId: note.workspaceId ?? null,
    pinned: Boolean(note.pinned),
    favorite: Boolean(note.favorite),
    locked,
    unreadable,
    color: note.color ?? null,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
    deletedAt: note.deletedAt ?? null,
  };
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
    if (dot) {
      dot.notesCount += 1;
      if (rec.kind === 'journal') dot.journalCount += 1;
    } else {
      calendarDotsByDate.set(dotKey, {
        notesCount: 1,
        journalCount: rec.kind === 'journal' ? 1 : 0,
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
    if (rec.dateKey !== prevDay) {
      journalDateKeysDesc.push(rec.dateKey);
      prevDay = rec.dateKey;
    }
  }

  return {
    byId,
    journalIds,
    journalByDateKey,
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
        });
      }
    }
  }
  if (!newRec.deletedAt) {
    const dot = calendarDotsByDate.get(newRec.dateKey);
    if (dot) {
      calendarDotsByDate.set(newRec.dateKey, {
        notesCount: dot.notesCount + 1,
        journalCount: dot.journalCount + (newRec.kind === 'journal' ? 1 : 0),
      });
    } else {
      calendarDotsByDate.set(newRec.dateKey, {
        notesCount: 1,
        journalCount: newRec.kind === 'journal' ? 1 : 0,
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
        const hitTitle = rec.title.toLowerCase().includes(q);
        const hitTag = rec.tagKeys.some((k) => k.includes(q));
        const hitType = (rec.entryType ?? 'journal').includes(q);
        const hitDate = dateKey.includes(q);
        if (!hitHeadline && !hitTitle && !hitTag && !hitType && !hitDate) continue;
      }
      entries.push(rec);
    }

    if (entries.length > 0) {
      groups.push({ dateKey, entries });
    }
  }

  return groups;
}
