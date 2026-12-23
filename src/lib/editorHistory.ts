export const HISTORY_TYPING_IDLE_MS = 800;
export const HISTORY_MAX_BYTES = 8 * 1024 * 1024; // ~8 MB cap across all undo/redo steps
export const HISTORY_DEFAULT_MAX_STEPS = 40;
export const HISTORY_LARGE_NOTE_THRESHOLD_BYTES = 100 * 1024; // 100 KB
export const HISTORY_LARGE_NOTE_MAX_STEPS = 12;
export const HISTORY_HUGE_NOTE_THRESHOLD_BYTES = 500 * 1024; // 500 KB
export const HISTORY_HUGE_NOTE_MAX_STEPS = 6;

/**
 * Compact prefix/suffix diff patch between two note bodies (PART 2B).
 * Editing 1 character inside a 100 KB note stores ~2 bytes instead of a full
 * 200 KB snapshot, while reconstructing exact Markdown deterministically on
 * undo/redo. Falls back to full string only if the patch itself is larger.
 */
export interface TextDiffPatch {
  prefixLen: number;
  removedLen: number;
  insertedLen: number;
  removed: string;
  inserted: string;
}

export interface HistoryPatchStep {
  patch: TextDiffPatch;
  bytes: number;
}

export interface NoteHistoryEntry {
  past: HistoryPatchStep[];
  future: HistoryPatchStep[];
  lastTypingAt: number | null;
  activeSessionBaseline: string | null;
  /** Remembered max body size seen so large-note step caps match original rules. */
  maxBodyBytes: number;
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

export function computeTextPatch(prev: string, next: string): TextDiffPatch {
  const prevLen = prev.length;
  const nextLen = next.length;
  const minLen = prevLen < nextLen ? prevLen : nextLen;

  let prefixLen = 0;
  while (prefixLen < minLen && prev.charCodeAt(prefixLen) === next.charCodeAt(prefixLen)) {
    prefixLen += 1;
  }

  let prevEnd = prevLen;
  let nextEnd = nextLen;
  while (
    prevEnd > prefixLen &&
    nextEnd > prefixLen &&
    prev.charCodeAt(prevEnd - 1) === next.charCodeAt(nextEnd - 1)
  ) {
    prevEnd -= 1;
    nextEnd -= 1;
  }

  return {
    prefixLen,
    removedLen: prevEnd - prefixLen,
    insertedLen: nextEnd - prefixLen,
    removed: prev.slice(prefixLen, prevEnd),
    inserted: next.slice(prefixLen, nextEnd),
  };
}

export function applyPatchForward(base: string, patch: TextDiffPatch): string {
  return (
    base.slice(0, patch.prefixLen) +
    patch.inserted +
    base.slice(patch.prefixLen + patch.removedLen)
  );
}

export function applyPatchBackward(current: string, patch: TextDiffPatch): string {
  return (
    current.slice(0, patch.prefixLen) +
    patch.removed +
    current.slice(patch.prefixLen + patch.insertedLen)
  );
}

function estimatePatchBytes(patch: TextDiffPatch): number {
  // Small fixed overhead + only changed slice bytes (never full untouched body)
  return 24 + (patch.removed.length + patch.inserted.length) * 2;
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
      maxBodyBytes: 0,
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
    entry.totalBytes = Math.max(0, entry.totalBytes - removed.bytes);
    store.totalBytes = Math.max(0, store.totalBytes - removed.bytes);
    return true;
  }
  if (entry.future.length > 0) {
    const removed = entry.future.pop()!;
    entry.totalBytes = Math.max(0, entry.totalBytes - removed.bytes);
    store.totalBytes = Math.max(0, store.totalBytes - removed.bytes);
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
    const refBytes = estimateStringBytes(referenceBody);
    if (refBytes > entry.maxBodyBytes) entry.maxBodyBytes = refBytes;
    const maxSteps = getMaxStepsForNoteSize(entry.maxBodyBytes);
    while (entry.past.length > maxSteps) {
      const removed = entry.past.shift()!;
      entry.totalBytes = Math.max(0, entry.totalBytes - removed.bytes);
      store.totalBytes = Math.max(0, store.totalBytes - removed.bytes);
    }
    while (entry.future.length > maxSteps) {
      const removed = entry.future.pop()!;
      entry.totalBytes = Math.max(0, entry.totalBytes - removed.bytes);
      store.totalBytes = Math.max(0, store.totalBytes - removed.bytes);
    }
  }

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

  const prevBytes = estimateStringBytes(prevBody);
  const nextBytes = estimateStringBytes(nextBody);
  if (prevBytes > entry.maxBodyBytes) entry.maxBodyBytes = prevBytes;
  if (nextBytes > entry.maxBodyBytes) entry.maxBodyBytes = nextBytes;

  if (opts.replaceLastHistoryStep) {
    let clearedFutureBytes = 0;
    for (const s of entry.future) clearedFutureBytes += s.bytes;
    entry.future = [];
    entry.totalBytes = Math.max(0, entry.totalBytes - clearedFutureBytes);
    store.totalBytes = Math.max(0, store.totalBytes - clearedFutureBytes);
    if (entry.past.length > 0 && entry.activeSessionBaseline !== null) {
      const prevStep = entry.past.pop()!;
      entry.totalBytes = Math.max(0, entry.totalBytes - prevStep.bytes);
      store.totalBytes = Math.max(0, store.totalBytes - prevStep.bytes);
      const merged = computeTextPatch(entry.activeSessionBaseline, nextBody);
      const mergedBytes = estimatePatchBytes(merged);
      entry.past.push({ patch: merged, bytes: mergedBytes });
      entry.totalBytes += mergedBytes;
      store.totalBytes += mergedBytes;
    } else if (entry.past.length > 0) {
      const prevStep = entry.past.pop()!;
      entry.totalBytes = Math.max(0, entry.totalBytes - prevStep.bytes);
      store.totalBytes = Math.max(0, store.totalBytes - prevStep.bytes);
      const origPrev = applyPatchBackward(prevBody, prevStep.patch);
      const merged = computeTextPatch(origPrev, nextBody);
      const mergedBytes = estimatePatchBytes(merged);
      entry.past.push({ patch: merged, bytes: mergedBytes });
      entry.totalBytes += mergedBytes;
      store.totalBytes += mergedBytes;
    }
    entry.lastTypingAt = null;
    entry.activeSessionBaseline = null;
    enforceCaps(store, noteId, nextBody);
    return;
  }

  // Clear redo stack on any new edit
  if (entry.future.length > 0) {
    let clearedBytes = 0;
    for (const s of entry.future) clearedBytes += s.bytes;
    entry.future = [];
    entry.totalBytes = Math.max(0, entry.totalBytes - clearedBytes);
    store.totalBytes = Math.max(0, store.totalBytes - clearedBytes);
  }

  if (opts.structural) {
    const patch = computeTextPatch(prevBody, nextBody);
    const bytes = estimatePatchBytes(patch);
    entry.past.push({ patch, bytes });
    entry.totalBytes += bytes;
    store.totalBytes += bytes;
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
    // Coalesce into the active typing step using compact diff patch against session baseline
    const prevStep = entry.past.pop()!;
    entry.totalBytes = Math.max(0, entry.totalBytes - prevStep.bytes);
    store.totalBytes = Math.max(0, store.totalBytes - prevStep.bytes);
    const baseline =
      entry.activeSessionBaseline !== null
        ? entry.activeSessionBaseline
        : applyPatchBackward(prevBody, prevStep.patch);
    const patch = computeTextPatch(baseline, nextBody);
    const bytes = estimatePatchBytes(patch);
    entry.past.push({ patch, bytes });
    entry.totalBytes += bytes;
    store.totalBytes += bytes;
    entry.lastTypingAt = inputTs;
    enforceCaps(store, noteId, nextBody);
    return;
  }

  const patch = computeTextPatch(prevBody, nextBody);
  const bytes = estimatePatchBytes(patch);
  entry.past.push({ patch, bytes });
  entry.totalBytes += bytes;
  store.totalBytes += bytes;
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
  const step = entry.past.pop()!;
  const previous = applyPatchBackward(currentBody, step.patch);
  entry.future.unshift(step);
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
  const step = entry.future.shift()!;
  const nextVal = applyPatchForward(currentBody, step.patch);
  entry.past.push(step);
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
