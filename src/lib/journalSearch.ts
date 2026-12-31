/**
 * Incremental search index covering both normal notes and journal entries.
 *
 * Updates in O(tokens of one note) on edits/Quick Log saves instead of rescanning
 * the whole workspace. Vaulted/locked note bodies are NEVER indexed or searched.
 * Exposes a Web Worker wrapper that falls back cleanly to the in-process index
 * when Workers are unavailable (e.g. jsdom).
 */

import type { NoteItem } from '../types/jivanlekh';
import { formatDate } from './dateFormat';
import { resolveNoteDateKey } from './journalModel';
import { stripLinkMarkers } from './linkMarker';

interface IndexedDoc {
  id: string;
  kind: 'note' | 'journal';
  titleLower: string;
  bodyLower: string; // Always empty for locked/unreadable notes
  tagsLower: string;
  dateLower: string; // Both internal YYYY-MM-DD and display DD-MM-YYYY
  entryTypeLower: string;
  opsLower: string; // device, ticket, status (empty when locked)
  deleted: boolean;
}

export interface SearchBatchOptions {
  batchSize?: number;
  signal?: AbortSignal;
  shouldPause?: () => boolean;
  onProgress?: (indexed: number, total: number) => void;
  yieldFn?: () => Promise<void>;
}

export interface IncrementalSearchIndex {
  docs: Map<string, IndexedDoc>;
  /** Build or update a single note incrementally in O(1) relative to workspace size. */
  upsert(note: NoteItem): void;
  /** Remove a note from the index. */
  remove(noteId: string): void;
  /** Bulk replace/sync from a notes array (reuses cached docs for unchanged NoteItem refs). */
  rebuild(notes: readonly NoteItem[]): void;
  /** Yielding background rebuild so large workspaces paint the list first without stalling. */
  rebuildInBatches(
    notes: readonly NoteItem[],
    opts?: SearchBatchOptions
  ): Promise<boolean>;
  /** Search IDs matching `query` (optionally restricted to kind). */
  search(query: string, opts?: { kind?: 'all' | 'note' | 'journal' }): Set<string>;
}

let SEARCH_DOC_CACHE = new WeakMap<NoteItem, { tzSignature: string; doc: IndexedDoc }>();

function getTzSignature(): string {
  const offset = new Date().getTimezoneOffset();
  const tzEnv =
    typeof process !== 'undefined' && process.env?.TZ ? process.env.TZ : '';
  return `${offset}|${tzEnv}`;
}

export function clearSearchDocCache(): void {
  SEARCH_DOC_CACHE = new WeakMap<NoteItem, { tzSignature: string; doc: IndexedDoc }>();
}

function toIndexedDoc(note: NoteItem): IndexedDoc {
  const tzSignature = getTzSignature();
  const cached = SEARCH_DOC_CACHE.get(note);
  if (cached && cached.tzSignature === tzSignature) {
    return cached.doc;
  }
  const kind = note.kind === 'journal' ? 'journal' : 'note';
  const locked = Boolean(note.locked || note.unreadable);
  const dateKey = resolveNoteDateKey(note);
  const displayDate = formatDate(dateKey);
  const doc: IndexedDoc = {
    id: note.id,
    kind,
    titleLower: (note.title || '').toLowerCase(),
    bodyLower: locked ? '' : stripLinkMarkers(note.content || '').toLowerCase(),
    tagsLower: Array.isArray(note.tags) ? note.tags.join(' ').toLowerCase() : '',
    dateLower: `${dateKey} ${displayDate}`.toLowerCase(),
    entryTypeLower: kind === 'journal' ? (note.entryType ?? 'journal') : '',
    opsLower:
      kind === 'journal' && !locked
        ? [note.opsDevice, note.opsTicket, note.opsStatus].filter(Boolean).join(' ').toLowerCase()
        : '',
    deleted: Boolean(note.deletedAt),
  };
  SEARCH_DOC_CACHE.set(note, { tzSignature, doc });
  return doc;
}

/**
 * Returns the cached lowercased searchable body text for a note, recomputing
 * only if the NoteItem reference changed. Always empty for locked/unreadable notes.
 */
export function getCachedSearchText(note: NoteItem): string {
  return toIndexedDoc(note).bodyLower;
}

/**
 * Builds a short plain-text snippet around the first match for visible search
 * results only. Never reads locked/unreadable note bodies.
 */
export function buildSearchMatchSnippet(
  note: NoteItem,
  rawQuery: string,
  maxChars = 120
): string {
  if (note.locked || note.unreadable) return '';
  const q = rawQuery.trim().toLowerCase();
  if (!q) return '';
  const rawContent = stripLinkMarkers(note.content || '').replace(/\s+/g, ' ').trim();
  const idx = rawContent.toLowerCase().indexOf(q);
  if (idx === -1) return '';
  const half = Math.max(20, Math.floor((maxChars - q.length) / 2));
  const start = Math.max(0, idx - half);
  const end = Math.min(rawContent.length, start + maxChars);
  const slice = rawContent.slice(start, end).trim();
  const prefix = start > 0 ? '…' : '';
  const suffix = end < rawContent.length ? '…' : '';
  return `${prefix}${slice}${suffix}`;
}

export function createIncrementalSearchIndex(
  initialNotes: readonly NoteItem[] = []
): IncrementalSearchIndex {
  const docs = new Map<string, IndexedDoc>();

  const upsert = (note: NoteItem) => {
    docs.set(note.id, toIndexedDoc(note));
  };

  const remove = (noteId: string) => {
    docs.delete(noteId);
  };

  const rebuild = (notes: readonly NoteItem[]) => {
    docs.clear();
    for (let i = 0; i < notes.length; i++) {
      docs.set(notes[i].id, toIndexedDoc(notes[i]));
    }
  };

  const rebuildInBatches = async (
    notes: readonly NoteItem[],
    opts: SearchBatchOptions = {}
  ): Promise<boolean> => {
    const batchSize = Math.max(1, opts.batchSize ?? 120);
    const yieldFn =
      opts.yieldFn ?? (() => new Promise<void>((resolve) => { setTimeout(resolve, 0); }));
    const nextDocs = new Map<string, IndexedDoc>();
    let i = 0;
    while (i < notes.length) {
      if (opts.signal?.aborted) return false;
      if (opts.shouldPause?.()) {
        await yieldFn();
        continue;
      }
      const end = Math.min(notes.length, i + batchSize);
      for (; i < end; i++) {
        const doc = toIndexedDoc(notes[i]);
        nextDocs.set(doc.id, doc);
      }
      opts.onProgress?.(i, notes.length);
      if (i < notes.length) {
        await yieldFn();
      }
    }
    if (opts.signal?.aborted) return false;
    docs.clear();
    nextDocs.forEach((v, k) => docs.set(k, v));
    return true;
  };

  const search = (
    rawQuery: string,
    opts?: { kind?: 'all' | 'note' | 'journal' }
  ): Set<string> => {
    const q = rawQuery.trim().toLowerCase();
    const kindFilter = opts?.kind ?? 'all';
    const matches = new Set<string>();
    if (!q) return matches;

    for (const doc of docs.values()) {
      if (doc.deleted) continue;
      if (kindFilter !== 'all' && doc.kind !== kindFilter) continue;
      if (
        doc.titleLower.includes(q) ||
        doc.bodyLower.includes(q) ||
        doc.tagsLower.includes(q) ||
        doc.dateLower.includes(q) ||
        (doc.entryTypeLower && doc.entryTypeLower.includes(q)) ||
        (doc.opsLower && doc.opsLower.includes(q))
      ) {
        matches.add(doc.id);
      }
    }
    return matches;
  };

  if (initialNotes.length > 0) {
    rebuild(initialNotes);
  }

  return { docs, upsert, remove, rebuild, rebuildInBatches, search };
}
