/**
 * Incremental Web Worker search client (PART 2B).
 * - Sends ONLY changed or removed notes (never resends the whole set on edits)
 * - Searches in ~14 ms slices with yields so the Worker stays responsive
 * - Cancels superseded queries immediately when query changes
 * - Watchdog restarts a stuck Worker automatically
 * - Cleanly falls back to in-process `createIncrementalSearchIndex` when Workers
 *   are unavailable (e.g. jsdom unit tests).
 */

import type { NoteItem } from '../types/jivanlekh';
import { formatDate } from './dateFormat';
import { resolveNoteDateKey } from './journalModel';
import { createIncrementalSearchIndex } from './journalSearch';
import { stripLinkMarkers } from './linkMarker';

export interface SearchWorkerDocPayload {
  id: string;
  kind: 'note' | 'journal';
  titleLower: string;
  bodyLower: string; // Always empty for vaulted/unreadable notes
  tagsLower: string;
  dateLower: string;
  entryTypeLower: string;
  opsLower: string;
  deleted: boolean;
}

export const SEARCH_SLICE_MS = 14;
export const SEARCH_WATCHDOG_MS = 3000;

export function toSearchWorkerDoc(note: NoteItem): SearchWorkerDocPayload {
  const kind = note.kind === 'journal' ? 'journal' : 'note';
  const locked = Boolean(note.locked || note.unreadable);
  const dateKey = resolveNoteDateKey(note);
  const displayDate = formatDate(dateKey);
  return {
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
}

const SEARCH_WORKER_SOURCE = `
var docs = new Map();
var activeSearchId = 0;

function matchesDoc(doc, q, kindFilter) {
  if (doc.deleted) return false;
  if (kindFilter !== 'all' && doc.kind !== kindFilter) return false;
  return (
    doc.titleLower.indexOf(q) !== -1 ||
    doc.bodyLower.indexOf(q) !== -1 ||
    doc.tagsLower.indexOf(q) !== -1 ||
    doc.dateLower.indexOf(q) !== -1 ||
    (doc.entryTypeLower && doc.entryTypeLower.indexOf(q) !== -1) ||
    (doc.opsLower && doc.opsLower.indexOf(q) !== -1)
  );
}

self.onmessage = function(ev) {
  var msg = ev.data || {};
  if (msg.type === 'reset') {
    docs.clear();
    var all = msg.docs || [];
    for (var i = 0; i < all.length; i++) docs.set(all[i].id, all[i]);
    return;
  }
  if (msg.type === 'upsertBatch') {
    var upserts = msg.docs || [];
    for (var j = 0; j < upserts.length; j++) docs.set(upserts[j].id, upserts[j]);
    return;
  }
  if (msg.type === 'removeIds') {
    var ids = msg.ids || [];
    for (var k = 0; k < ids.length; k++) docs.delete(ids[k]);
    return;
  }
  if (msg.type === 'cancel') {
    if (activeSearchId === msg.searchId) activeSearchId = 0;
    return;
  }
  if (msg.type === 'search') {
    var searchId = msg.searchId;
    var q = (msg.query || '').trim().toLowerCase();
    var kindFilter = msg.kind || 'all';
    var sliceMs = msg.sliceMs || ${SEARCH_SLICE_MS};
    activeSearchId = searchId;
    if (!q) {
      self.postMessage({ type: 'results', searchId: searchId, ids: [] });
      return;
    }
    var values = Array.from(docs.values());
    var cursor = 0;
    var out = [];
    function runSlice() {
      if (activeSearchId !== searchId) return;
      var t0 = performance.now();
      while (cursor < values.length) {
        var doc = values[cursor++];
        if (matchesDoc(doc, q, kindFilter)) out.push(doc.id);
        if (performance.now() - t0 >= sliceMs) {
          setTimeout(runSlice, 0);
          return;
        }
      }
      if (activeSearchId === searchId) {
        self.postMessage({ type: 'results', searchId: searchId, ids: out });
      }
    }
    runSlice();
  }
};
`;

export interface SearchWorkerClient {
  /** Diff-sync notes: sends ONLY changed/added/removed records to the Worker. */
  syncDiff(notes: readonly NoteItem[]): { upserted: number; removed: number };
  /** Run an asynchronous query, canceling any previous in-flight query. */
  search(query: string, opts?: { kind?: 'all' | 'note' | 'journal' }): Promise<Set<string>>;
  /** Cancel the active query immediately. */
  cancel(): void;
  /** Number of times the watchdog restarted a stuck Worker. */
  getRestartCount(): number;
  /** Cleanly terminate the Worker and clear all cached state. */
  dispose(): void;
}

export function createSearchWorkerClient(opts?: {
  watchdogMs?: number;
  sliceMs?: number;
}): SearchWorkerClient {
  const watchdogMs = opts?.watchdogMs ?? SEARCH_WATCHDOG_MS;
  const sliceMs = opts?.sliceMs ?? SEARCH_SLICE_MS;

  const fallbackIndex = createIncrementalSearchIndex();
  const knownFingerprints = new Map<string, string>();
  const lastNotesById = new Map<string, NoteItem>();

  let worker: Worker | null = null;
  let workerUrl: string | null = null;
  let activeSearchId = 0;
  let nextSearchId = 1;
  let restartCount = 0;
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingResolve: ((ids: Set<string>) => void) | null = null;

  const clearWatchdog = () => {
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  };

  const terminateWorkerOnly = () => {
    clearWatchdog();
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // Ignore terminate errors
      }
      worker = null;
    }
    if (workerUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(workerUrl);
      } catch {
        // Ignore revoke errors
      }
      workerUrl = null;
    }
  };

  const attachWorker = (): Worker | null => {
    if (worker) return worker;
    if (
      typeof Worker === 'undefined' ||
      typeof Blob === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return null;
    }
    try {
      const blob = new Blob([SEARCH_WORKER_SOURCE], { type: 'application/javascript' });
      workerUrl = URL.createObjectURL(blob);
      const w = new Worker(workerUrl);
      w.onmessage = (ev: MessageEvent<{ type: string; searchId: number; ids: string[] }>) => {
        const msg = ev.data;
        if (msg?.type !== 'results') return;
        if (msg.searchId !== activeSearchId) return;
        clearWatchdog();
        const resolve = pendingResolve;
        pendingResolve = null;
        resolve?.(new Set(msg.ids));
      };
      w.onerror = () => {
        restartWorker();
      };
      worker = w;
      if (lastNotesById.size > 0) {
        const docs: SearchWorkerDocPayload[] = [];
        lastNotesById.forEach((n) => docs.push(toSearchWorkerDoc(n)));
        w.postMessage({ type: 'reset', docs });
      }
      return w;
    } catch {
      return null;
    }
  };

  const restartWorker = () => {
    restartCount += 1;
    terminateWorkerOnly();
    attachWorker();
  };

  const computeFingerprint = (note: NoteItem): string => {
    const locked = note.locked || note.unreadable ? 1 : 0;
    return [
      note.updatedAt,
      note.deletedAt ?? '',
      note.kind ?? 'note',
      note.dateKey ?? '',
      note.entryType ?? '',
      locked,
      note.title?.length ?? 0,
      locked ? 0 : note.content?.length ?? 0,
      Array.isArray(note.tags) ? note.tags.join(',') : '',
      note.opsDevice ?? '',
      note.opsTicket ?? '',
      note.opsStatus ?? '',
    ].join('|');
  };

  const syncDiff = (notes: readonly NoteItem[]): { upserted: number; removed: number } => {
    const seen = new Set<string>();
    const upserts: SearchWorkerDocPayload[] = [];
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      seen.add(n.id);
      const fp = computeFingerprint(n);
      if (knownFingerprints.get(n.id) !== fp) {
        knownFingerprints.set(n.id, fp);
        lastNotesById.set(n.id, n);
        fallbackIndex.upsert(n);
        upserts.push(toSearchWorkerDoc(n));
      }
    }

    const removedIds: string[] = [];
    for (const id of Array.from(knownFingerprints.keys())) {
      if (!seen.has(id)) {
        knownFingerprints.delete(id);
        lastNotesById.delete(id);
        fallbackIndex.remove(id);
        removedIds.push(id);
      }
    }

    const w = attachWorker();
    if (w) {
      if (upserts.length > 0) w.postMessage({ type: 'upsertBatch', docs: upserts });
      if (removedIds.length > 0) w.postMessage({ type: 'removeIds', ids: removedIds });
    }
    return { upserted: upserts.length, removed: removedIds.length };
  };

  const cancel = () => {
    clearWatchdog();
    const prevId = activeSearchId;
    activeSearchId = 0;
    if (prevId && worker) {
      worker.postMessage({ type: 'cancel', searchId: prevId });
    }
    if (pendingResolve) {
      const r = pendingResolve;
      pendingResolve = null;
      r(new Set());
    }
  };

  const search = (
    query: string,
    searchOpts?: { kind?: 'all' | 'note' | 'journal' }
  ): Promise<Set<string>> => {
    cancel();
    const q = query.trim();
    if (!q) return Promise.resolve(new Set());

    const w = attachWorker();
    if (!w) {
      return Promise.resolve(fallbackIndex.search(q, searchOpts));
    }

    const searchId = nextSearchId++;
    activeSearchId = searchId;
    return new Promise<Set<string>>((resolve) => {
      pendingResolve = resolve;
      watchdogTimer = setTimeout(() => {
        if (activeSearchId === searchId) {
          restartWorker();
          const fallbackRes = fallbackIndex.search(q, searchOpts);
          activeSearchId = 0;
          const r = pendingResolve;
          pendingResolve = null;
          r?.(fallbackRes);
        }
      }, watchdogMs);
      w.postMessage({
        type: 'search',
        searchId,
        query: q,
        kind: searchOpts?.kind ?? 'all',
        sliceMs,
      });
    });
  };

  const dispose = () => {
    cancel();
    terminateWorkerOnly();
    knownFingerprints.clear();
    lastNotesById.clear();
    fallbackIndex.rebuild([]);
  };

  return {
    syncDiff,
    search,
    cancel,
    getRestartCount: () => restartCount,
    dispose,
  };
}
