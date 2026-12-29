import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JivanlekhWorkspaceData, NoteItem } from '../../types/jivanlekh';
import { beginPerfContext, getActivePerfContext } from '../appLog';
import { buildMetadataIndex, upsertNoteInMetadataIndex } from '../metadataIndex';
import {
  countLinesFast,
  countWordsFast,
  DESKTOP_TYPING_PAUSE_MS,
  getTypingPauseProfile,
  isMobileSpeedProfile,
  MOBILE_TYPING_PAUSE_MS,
  stripHeavyBlockPayloadsFast,
} from '../mobileSpeedProfile';
import { classifyPhoneSpeedStatus } from '../speedTestTypes';
import {
  createInitialWorkspaceData,
  getWorkspaceSerializeCacheStats,
  resetWorkspaceSerializeCache,
  saveWorkspaceData,
  serializeSealedWorkspacePayload,
} from '../storage';
import { writeLocalStorageVerified } from '../storageErrors';
import {
  attachAutosaveLifecycleListeners,
  createWorkspaceAutosaveController,
} from '../workspaceAutosave';

function makeSynthetic1MbWorkspace(noteCount = 13): JivanlekhWorkspaceData {
  const base = createInitialWorkspaceData();
  const baseMs = Date.UTC(2026, 11, 28, 9, 0, 0);
  const perNoteTarget = Math.floor((1024 * 1024) / noteCount);
  const chunk =
    '## Section Heading\n- [ ] Checklist item verify\nParagraph text with Devanagari हिंदी and English words.\n';
  const body = chunk.repeat(Math.ceil(perNoteTarget / chunk.length)).slice(0, perNoteTarget);

  const notes: NoteItem[] = Array.from({ length: noteCount }, (_, i) => {
    const iso = new Date(baseMs - i * 60_000).toISOString();
    return {
      id: `p2g-note-${i}`,
      title: `Note ${i}`,
      content: `${body}\n#id-${i}`,
      notebookId: null,
      kind: 'note',
      dateKey: '2026-12-28',
      time: null,
      entryType: null,
      tags: ['perf', i % 2 === 0 ? 'alpha' : 'beta'],
      pinned: i === 0,
      favorite: i % 3 === 0,
      createdAt: iso,
      updatedAt: iso,
      deletedAt: null,
    };
  });

  return {
    ...base,
    notes,
  };
}

describe('PART 2G — Phone typing and autosave cost', () => {
  const TEST_STORAGE_KEY = 'jivanlekh_test_part2g_ws_v1';

  beforeEach(() => {
    window.localStorage.clear();
    resetWorkspaceSerializeCache();
    vi.useRealTimers();
  });

  afterEach(() => {
    window.localStorage.removeItem(TEST_STORAGE_KEY);
    resetWorkspaceSerializeCache();
    vi.useRealTimers();
  });

  it('produces byte-for-byte identical output to JSON.stringify including same-length edits', () => {
    const ws = makeSynthetic1MbWorkspace(13);
    const coldIncremental = serializeSealedWorkspacePayload(ws);
    expect(coldIncremental).toBe(JSON.stringify(ws));

    // Edit 1 note with exact SAME title length and same updatedAt (guards against hash/length collisions)
    const editedNotes = ws.notes.slice();
    editedNotes[5] = {
      ...editedNotes[5],
      title: 'Note X',
    };
    const wsEdited: JivanlekhWorkspaceData = { ...ws, notes: editedNotes };
    const warmIncremental = serializeSealedWorkspacePayload(wsEdited);
    expect(warmIncremental).toBe(JSON.stringify(wsEdited));
  });

  it('does not re-serialize unchanged notes (spy count verification)', () => {
    const ws = makeSynthetic1MbWorkspace(13);
    const stringifySpy = vi.fn((note: NoteItem) => JSON.stringify(note));

    // Cold save: all 13 notes serialized once
    const first = serializeSealedWorkspacePayload(ws, { stringifyNote: stringifySpy });
    expect(first).toBe(JSON.stringify(ws));
    expect(stringifySpy).toHaveBeenCalledTimes(13);

    // Edit only 1 note: only 1 note serialized
    stringifySpy.mockClear();
    const notesAfterEdit = ws.notes.slice();
    notesAfterEdit[3] = {
      ...notesAfterEdit[3],
      title: 'Edited note 3',
      updatedAt: '2026-12-28T10:00:00.000Z',
    };
    const wsAfterEdit: JivanlekhWorkspaceData = { ...ws, notes: notesAfterEdit };
    const second = serializeSealedWorkspacePayload(wsAfterEdit, { stringifyNote: stringifySpy });
    expect(second).toBe(JSON.stringify(wsAfterEdit));
    expect(stringifySpy).toHaveBeenCalledTimes(1);

    // Save unchanged again: 0 notes serialized
    stringifySpy.mockClear();
    const third = serializeSealedWorkspacePayload(wsAfterEdit, { stringifyNote: stringifySpy });
    expect(third).toBe(second);
    expect(stringifySpy).toHaveBeenCalledTimes(0);
  });

  it('saveWorkspaceData reuses cached sealed note JSON across incremental saves', () => {
    const ws = makeSynthetic1MbWorkspace(5);
    const stringifySpy = vi.fn((note: NoteItem) => JSON.stringify(note));

    const r1 = saveWorkspaceData(ws, {
      storageKey: TEST_STORAGE_KEY,
      stringifyNote: stringifySpy,
    });
    expect(r1.ok).toBe(true);
    expect(stringifySpy).toHaveBeenCalledTimes(5);

    stringifySpy.mockClear();
    const editedNotes = ws.notes.slice();
    editedNotes[1] = {
      ...editedNotes[1],
      content: `${editedNotes[1].content}\nupdated`,
      updatedAt: '2026-12-28T10:05:00.000Z',
    };
    const wsEdited: JivanlekhWorkspaceData = { ...ws, notes: editedNotes };

    const r2 = saveWorkspaceData(wsEdited, {
      storageKey: TEST_STORAGE_KEY,
      stringifyNote: stringifySpy,
    });
    expect(r2.ok).toBe(true);
    expect(stringifySpy).toHaveBeenCalledTimes(1);

    const stats = getWorkspaceSerializeCacheStats();
    expect(stats.entries).toBe(5);
    expect(stats.hits).toBeGreaterThanOrEqual(4);
  });

  it('flushes pending autosave immediately on visibilitychange (hidden) and pagehide', () => {
    vi.useFakeTimers();
    const ws = makeSynthetic1MbWorkspace(2);
    const controller = createWorkspaceAutosaveController({
      debounceMs: MOBILE_TYPING_PAUSE_MS,
      maxWaitMs: 5000,
      saveFn: (data) => writeLocalStorageVerified(TEST_STORAGE_KEY, JSON.stringify(data)),
    });
    const detach = attachAutosaveLifecycleListeners(controller, window, document);

    try {
      controller.schedule(ws);
      expect(controller.hasPending()).toBe(true);

      // Simulate tab hidden
      const origVis = Object.getOwnPropertyDescriptor(document, 'visibilityState');
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
      if (origVis) {
        Object.defineProperty(document, 'visibilityState', origVis);
      } else {
        delete (document as unknown as Record<string, unknown>).visibilityState;
      }

      expect(controller.hasPending()).toBe(false);
      expect(window.localStorage.getItem(TEST_STORAGE_KEY)).toBe(JSON.stringify(ws));

      // Schedule another edit and flush via pagehide
      const edited = {
        ...ws,
        notes: [{ ...ws.notes[0], title: 'Saved on pagehide' }, ws.notes[1]],
      };
      controller.schedule(edited);
      expect(controller.hasPending()).toBe(true);
      window.dispatchEvent(new Event('pagehide'));
      expect(controller.hasPending()).toBe(false);
      expect(window.localStorage.getItem(TEST_STORAGE_KEY)).toBe(JSON.stringify(edited));
    } finally {
      detach();
    }
  });

  it('uses a longer typing and autosave pause on the mobile speed profile', () => {
    const mobile = getTypingPauseProfile({ isMobile: true });
    const desktop = getTypingPauseProfile({ isMobile: false });

    expect(mobile.isMobile).toBe(true);
    expect(mobile.pauseMs).toBe(MOBILE_TYPING_PAUSE_MS);
    expect(mobile.pauseMs).toBeGreaterThanOrEqual(1200);
    expect(mobile.autosaveQuietMs).toBeGreaterThanOrEqual(1200);
    expect(mobile.editorDebounceMs).toBeGreaterThan(desktop.editorDebounceMs);
    expect(mobile.idleSliceBudgetMs).toBeLessThan(desktop.idleSliceBudgetMs);

    expect(desktop.isMobile).toBe(false);
    expect(desktop.pauseMs).toBe(DESKTOP_TYPING_PAUSE_MS);
    expect(desktop.autosaveQuietMs).toBe(DESKTOP_TYPING_PAUSE_MS);

    const origWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    const origUa = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
      expect(isMobileSpeedProfile()).toBe(true);

      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
      Object.defineProperty(navigator, 'userAgent', {
        configurable: true,
        value: 'Mozilla/5.0 (Linux; Android 14)',
      });
      expect(isMobileSpeedProfile()).toBe(true);
    } finally {
      if (origWidth) Object.defineProperty(window, 'innerWidth', origWidth);
      if (origUa) Object.defineProperty(navigator, 'userAgent', origUa);
    }
  });

  it('keeps fast 60 KB typing-pause derived work accurate and under 50 ms budget', () => {
    const sampleChunk =
      '## Heading\nSome English text and हिंदी शब्द\n:::sketch\n{"strokes":[1,2,3]}\n:::\n:::mermaid\ngraph TD;A-->B;\n:::\n';
    const body60kb = sampleChunk.repeat(Math.ceil((60 * 1024) / sampleChunk.length));
    const ws = makeSynthetic1MbWorkspace(13);
    const metaIndex = buildMetadataIndex(ws.notes);

    const t0 = performance.now();
    const stripped = stripHeavyBlockPayloadsFast(body60kb);
    const words = countWordsFast(stripped);
    const lines = countLinesFast(body60kb);
    const updatedMeta = upsertNoteInMetadataIndex(metaIndex, {
      ...ws.notes[0],
      content: body60kb,
      updatedAt: '2026-12-28T10:15:00.000Z',
    });
    const elapsedMs = performance.now() - t0;

    // Accuracy parity checks
    const legacyWords = stripped.trim() ? stripped.trim().split(/\s+/).length : 0;
    expect(words).toBe(legacyWords);
    expect(lines).toBe(body60kb.split('\n').length);
    expect(stripped).not.toContain('{"strokes":[1,2,3]}');
    expect(stripped).not.toContain('graph TD;A-->B;');
    expect(updatedMeta.byId.get(ws.notes[0].id)?.id).toBe(ws.notes[0].id);

    // Budget proxy (generous CI guard? Prompt specifies target < 50ms)
    expect(elapsedMs).toBeLessThan(50);
  });

  it('classifies phone speed thresholds and records 1B diagnostics labels', () => {
    expect(classifyPhoneSpeedStatus(0)).toBe('green');
    expect(classifyPhoneSpeedStatus(49.9)).toBe('green');
    expect(classifyPhoneSpeedStatus(50)).toBe('amber');
    expect(classifyPhoneSpeedStatus(100)).toBe('amber');
    expect(classifyPhoneSpeedStatus(100.1)).toBe('red');

    beginPerfContext('typing-debounced-work', 'render', 1200);
    expect(getActivePerfContext().action).toBe('typing-debounced-work');
    expect(getActivePerfContext().category).toBe('render');

    beginPerfContext('autosave-serialize', 'serialize', 1500);
    expect(getActivePerfContext().action).toBe('autosave-serialize');
    expect(getActivePerfContext().category).toBe('serialize');

    beginPerfContext('autosave-write', 'storage', 1500);
    expect(getActivePerfContext().action).toBe('autosave-write');
    expect(getActivePerfContext().category).toBe('storage');
  });
});
