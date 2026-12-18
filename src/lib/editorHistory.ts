export const HISTORY_TYPING_IDLE_MS = 800;
export const HISTORY_MAX_BYTES = 8 * 1024 * 1024; // ~8 MB cap across all undo/redo steps
export const HISTORY_DEFAULT_MAX_STEPS = 40;
export const HISTORY_LARGE_NOTE_THRESHOLD_BYTES = 100 * 1024; // 100 KB
export const HISTORY_LARGE_NOTE_MAX_STEPS = 12;
export const HISTORY_HUGE_NOTE_THRESHOLD_BYTES = 500 * 1024; // 500 KB
export const HISTORY_HUGE_NOTE_MAX_STEPS = 6;

export interface NoteHistoryEntry {
  past: string[];
  future: string[];
  lastTypingAt: number | null;
  activeSessionBaseline: string | null;
  totalBytes: number;
}

export interface EditorHistoryStore {
  byNoteId: Record<string, NoteHistoryEntry>;
  totalBytes: number;
}

export interface RecordHistoryOptions {
  structural?: boolean;
  lastInputAt?: number;
  hadIdleGap800?: boolean;
  replaceLastHistoryStep?: boolean;
  now?: number;
}

export function estimateStringBytes(str: string): number {
  return str.length * 2;
}

export function getMaxStepsForNoteSize(noteBytes: number): number {
  if (noteBytes > HISTORY_HUGE_NOTE_THRESHOLD_BYTES) {
    return HISTORY_HUGE_NOTE_MAX_STEPS;
  }
  if (noteBytes > HISTORY_LARGE_NOTE_THRESHOLD_BYTES) {
    return HISTORY_LARGE_NOTE_MAX_STEPS;
  }
  return HISTORY_DEFAULT_MAX_STEPS;
}

export function createEditorHistoryStore(): EditorHistoryStore {
  return {
    byNoteId: {},
    totalBytes: 0,
  };
}

function getOrCreateEntry(
  store: EditorHistoryStore,
  noteId: string
): NoteHistoryEntry {
  let entry = store.byNoteId[noteId];
  if (!entry) {
    entry = {
      past: [],
      future: [],
      lastTypingAt: null,
      activeSessionBaseline: null,
      totalBytes: 0,
    };
    store.byNoteId[noteId] = entry;
  }
  return entry;
}

function dropOldestStepFromEntry(
  store: EditorHistoryStore,
  entry: NoteHistoryEntry
): boolean {
  if (entry.past.length > 0) {
    const removed = entry.past.shift()!;
    const bytes = estimateStringBytes(removed);
    entry.totalBytes = Math.max(0, entry.totalBytes - bytes);
    store.totalBytes = Math.max(0, store.totalBytes - bytes);
    return true;
  }
  if (entry.future.length > 0) {
    const removed = entry.future.pop()!;
    const bytes = estimateStringBytes(removed);
    entry.totalBytes = Math.max(0, entry.totalBytes - bytes);
    store.totalBytes = Math.max(0, store.totalBytes - bytes);
    return true;
  }
  return false;
}

function enforceCaps(
  store: EditorHistoryStore,
  activeNoteId: string,
  referenceBody: string
): void {
  const entry = store.byNoteId[activeNoteId];
  if (entry) {
    let maxBodyBytes = estimateStringBytes(referenceBody);
    for (const s of entry.past) {
      const b = estimateStringBytes(s);
      if (b > maxBodyBytes) maxBodyBytes = b;
    }
    const maxSteps = getMaxStepsForNoteSize(maxBodyBytes);
    while (entry.past.length > maxSteps) {
      const removed = entry.past.shift()!;
      const bytes = estimateStringBytes(removed);
      entry.totalBytes = Math.max(0, entry.totalBytes - bytes);
      store.totalBytes = Math.max(0, store.totalBytes - bytes);
    }
    while (entry.future.length > maxSteps) {
      const removed = entry.future.pop()!;
      const bytes = estimateStringBytes(removed);
      entry.totalBytes = Math.max(0, entry.totalBytes - bytes);
      store.totalBytes = Math.max(0, store.totalBytes - bytes);
    }
  }

  // Enforce ~8 MB global cap across all notes, dropping oldest steps from other notes first
  while (store.totalBytes > HISTORY_MAX_BYTES) {
    let dropped = false;
    for (const [id, otherEntry] of Object.entries(store.byNoteId)) {
      if (id === activeNoteId) continue;
      if (dropOldestStepFromEntry(store, otherEntry)) {
        dropped = true;
        break;
      }
    }
    if (!dropped) {
      if (!entry || !dropOldestStepFromEntry(store, entry)) {
        break;
      }
    }
  }
}

export function recordHistoryEdit(
  store: EditorHistoryStore,
  noteId: string,
  prevBody: string,
  nextBody: string,
  opts: RecordHistoryOptions = {}
): void {
  if (prevBody === nextBody) return;
  const entry = getOrCreateEntry(store, noteId);
  const now = opts.now ?? Date.now();
  const inputTs = opts.lastInputAt ?? now;

  if (opts.replaceLastHistoryStep) {
    // Replace current post-paste state without adding a second paste step
    let clearedFutureBytes = 0;
    for (const s of entry.future) clearedFutureBytes += estimateStringBytes(s);
    entry.future = [];
    entry.totalBytes = Math.max(0, entry.totalBytes - clearedFutureBytes);
    store.totalBytes = Math.max(0, store.totalBytes - clearedFutureBytes);
    entry.lastTypingAt = null;
    entry.activeSessionBaseline = null;
    enforceCaps(store, noteId, nextBody);
    return;
  }

  // Clear redo stack on any new edit
  if (entry.future.length > 0) {
    let clearedBytes = 0;
    for (const s of entry.future) clearedBytes += estimateStringBytes(s);
    entry.future = [];
    entry.totalBytes = Math.max(0, entry.totalBytes - clearedBytes);
    store.totalBytes = Math.max(0, store.totalBytes - clearedBytes);
  }

  if (opts.structural) {
    const addedBytes = estimateStringBytes(prevBody);
    entry.past.push(prevBody);
    entry.totalBytes += addedBytes;
    store.totalBytes += addedBytes;
    entry.lastTypingAt = null;
    entry.activeSessionBaseline = null;
    enforceCaps(store, noteId, nextBody);
    return;
  }

  const withinTypingWindow =
    !opts.hadIdleGap800 &&
    entry.lastTypingAt !== null &&
    entry.past.length > 0 &&
    inputTs - entry.lastTypingAt < HISTORY_TYPING_IDLE_MS;

  if (withinTypingWindow) {
    entry.lastTypingAt = inputTs;
    return;
  }

  const addedBytes = estimateStringBytes(prevBody);
  entry.past.push(prevBody);
  entry.totalBytes += addedBytes;
  store.totalBytes += addedBytes;
  entry.lastTypingAt = inputTs;
  entry.activeSessionBaseline = prevBody;
  enforceCaps(store, noteId, nextBody);
}

export function undoHistoryStep(
  store: EditorHistoryStore,
  noteId: string,
  currentBody: string
): string | null {
  const entry = store.byNoteId[noteId];
  if (!entry || entry.past.length === 0) return null;
  const previous = entry.past.pop()!;
  const removedBytes = estimateStringBytes(previous);
  const addedBytes = estimateStringBytes(currentBody);
  entry.future.unshift(currentBody);
  entry.totalBytes = Math.max(0, entry.totalBytes - removedBytes) + addedBytes;
  store.totalBytes = Math.max(0, store.totalBytes - removedBytes) + addedBytes;
  entry.lastTypingAt = null;
  entry.activeSessionBaseline = null;
  enforceCaps(store, noteId, previous);
  return previous;
}

export function redoHistoryStep(
  store: EditorHistoryStore,
  noteId: string,
  currentBody: string
): string | null {
  const entry = store.byNoteId[noteId];
  if (!entry || entry.future.length === 0) return null;
  const nextVal = entry.future.shift()!;
  const removedBytes = estimateStringBytes(nextVal);
  const addedBytes = estimateStringBytes(currentBody);
  entry.past.push(currentBody);
  entry.totalBytes = Math.max(0, entry.totalBytes - removedBytes) + addedBytes;
  store.totalBytes = Math.max(0, store.totalBytes - removedBytes) + addedBytes;
  entry.lastTypingAt = null;
  entry.activeSessionBaseline = null;
  enforceCaps(store, noteId, nextVal);
  return nextVal;
}

export function getHistoryAvailability(
  store: EditorHistoryStore,
  noteId: string | null | undefined
): { canUndo: boolean; canRedo: boolean; pastCount: number; futureCount: number } {
  if (!noteId) {
    return { canUndo: false, canRedo: false, pastCount: 0, futureCount: 0 };
  }
  const entry = store.byNoteId[noteId];
  if (!entry) {
    return { canUndo: false, canRedo: false, pastCount: 0, futureCount: 0 };
  }
  return {
    canUndo: entry.past.length > 0,
    canRedo: entry.future.length > 0,
    pastCount: entry.past.length,
    futureCount: entry.future.length,
  };
}
