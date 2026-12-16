import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JivanlekhWorkspaceData, NoteItem } from '../../types/jivanlekh';
import {
  CURRENT_WORKSPACE_SCHEMA_VERSION,
  WORKSPACE_STORAGE_KEY,
  createInitialWorkspaceData,
  saveWorkspaceData,
  serializeSealedWorkspacePayload,
} from '../storage';
import {
  getOrCreateSessionMasterKey,
  sealNoteForStorage,
  stripUnreadableNoteFields,
} from '../cryptoXChaCha';
import {
  attachAutosaveLifecycleListeners,
  createWorkspaceAutosaveController,
} from '../workspaceAutosave';
import {
  clearStorageFailure,
  resetStorageFailureDedupeForTests,
  setStorageErrorEntry,
  subscribeStorageFailures,
  type StorageErrorMap,
  type StorageFailureEvent,
} from '../storageErrors';
import {
  computeWorkspaceChangeSignature,
  computeWorkspaceHash,
} from '../providers';
import {
  clearNoteProgressIdleCacheForTests,
  extractNoteProgress,
  getNoteProgressForList,
} from '../expenseParser';
import {
  clearPerfDiagnostics,
  getPerfDiagnosticsSnapshot,
  isPerfEnabled,
  measure,
  setPerfEnabled,
} from '../perf';
import { buildNotePreviewSnippet } from '../../components/NoteList';
import { buildSyntheticWorkspace } from './syntheticWorkspaceFixture';

function makeWorkspaceWithNote(overrides?: Partial<NoteItem>): JivanlekhWorkspaceData {
  const base = createInitialWorkspaceData();
  const note: NoteItem = {
    id: 'note_test_1',
    title: 'Sample Note',
    content: 'Hello world from JivanLekh',
    notebookId: base.notebooks[0]?.id ?? null,
    tags: ['work'],
    pinned: false,
    createdAt: '2026-01-10T10:00:00.000Z',
    updatedAt: '2026-01-10T10:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
  return {
    ...base,
    notes: [note],
  };
}

describe('Step P1 diagnostics and optimizations', () => {
  beforeEach(() => {
    localStorage.clear();
    clearStorageFailure('workspace');
    resetStorageFailureDedupeForTests();
    clearNoteProgressIdleCacheForTests();
    clearPerfDiagnostics();
    setPerfEnabled(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    setPerfEnabled(false);
    clearStorageFailure('workspace');
    resetStorageFailureDedupeForTests();
  });

  it('2: perf.ts is off by default and only records when jl_perf === "1"', () => {
    expect(isPerfEnabled()).toBe(false);
    const out = measure('test:noop', () => 42);
    expect(out).toBe(42);
    expect(getPerfDiagnosticsSnapshot().totalRecordedTimings).toBe(0);

    setPerfEnabled(true);
    expect(localStorage.getItem('jl_perf')).toBe('1');
    measure('test:active', () => 'ok');
    const snap = getPerfDiagnosticsSnapshot();
    expect(snap.enabled).toBe(true);
    expect(snap.totalRecordedTimings).toBe(1);
    expect(snap.slowestTimings[0]?.label).toBe('test:active');
  });

  it('3a: debounced autosave coalesces rapid edits (latest state wins) and flushes immediately on pagehide', () => {
    vi.useFakeTimers();
    const savedContents: string[] = [];
    const ctrl = createWorkspaceAutosaveController({
      debounceMs: 600,
      maxWaitMs: 3000,
      saveFn: (ws) => {
        savedContents.push(ws.notes[0]?.content ?? '');
        return { ok: true, quotaExceeded: false, bytesWritten: 128 };
      },
    });
    const detach = attachAutosaveLifecycleListeners(ctrl);

    ctrl.schedule(makeWorkspaceWithNote({ content: 'first' }));
    vi.advanceTimersByTime(300);
    ctrl.schedule(makeWorkspaceWithNote({ content: 'second' }));
    vi.advanceTimersByTime(300);
    ctrl.schedule(makeWorkspaceWithNote({ content: 'latest-before-pagehide' }));
    expect(savedContents).toEqual([]);
    expect(ctrl.hasPending()).toBe(true);

    window.dispatchEvent(new Event('pagehide'));
    expect(ctrl.hasPending()).toBe(false);
    expect(savedContents).toEqual(['latest-before-pagehide']);

    // Verify steady 600 ms quiet flush and 3000 ms maxWait ceiling
    ctrl.schedule(makeWorkspaceWithNote({ content: 'quiet-1' }));
    ctrl.schedule(makeWorkspaceWithNote({ content: 'quiet-latest' }));
    vi.advanceTimersByTime(599);
    expect(savedContents).toEqual(['latest-before-pagehide']);
    vi.advanceTimersByTime(1);
    expect(savedContents).toEqual(['latest-before-pagehide', 'quiet-latest']);

    // Continuous typing every 400 ms still flushes at 3000 ms maxWait
    for (let i = 1; i <= 8; i++) {
      ctrl.schedule(makeWorkspaceWithNote({ content: `burst-${i}` }));
      vi.advanceTimersByTime(400);
    }
    expect(savedContents.length).toBeGreaterThanOrEqual(3);

    detach();
  });

  it('3a: a quota error during autosave flush still surfaces in the storage failure banner state', () => {
    getOrCreateSessionMasterKey();
    const quotaErr = new DOMException('QuotaExceededError', 'QuotaExceededError');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key: string) => {
      if (key === WORKSPACE_STORAGE_KEY) {
        throw quotaErr;
      }
    });

    const events: StorageFailureEvent[] = [];
    const unsubscribe = subscribeStorageFailures((evt) => events.push(evt));
    let bannerMap: StorageErrorMap = {};

    const ctrl = createWorkspaceAutosaveController({
      saveFn: saveWorkspaceData,
      onResult: (res) => {
        if (!res.ok) {
          bannerMap = setStorageErrorEntry(bannerMap, 'workspace', res);
        }
      },
    });
    const detach = attachAutosaveLifecycleListeners(ctrl);

    ctrl.schedule(makeWorkspaceWithNote({ content: 'trigger quota' }));
    window.dispatchEvent(new Event('pagehide'));

    expect(events.length).toBe(1);
    expect(events[0]?.label).toBe('workspace');
    expect(events[0]?.quotaExceeded).toBe(true);
    expect(bannerMap.workspace?.ok).toBe(false);
    expect(bannerMap.workspace?.quotaExceeded).toBe(true);

    unsubscribe();
    detach();
  });

  it('3b: serializeSealedWorkspacePayload produces byte-identical output to JSON.stringify', () => {
    const { workspace, note400KbId } = buildSyntheticWorkspace('local');
    const masterKey = getOrCreateSessionMasterKey();

    const buildSealed = (ws: JivanlekhWorkspaceData): JivanlekhWorkspaceData => ({
      ...ws,
      schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
      notes: ws.notes.map((n) =>
        stripUnreadableNoteFields(sealNoteForStorage(n, masterKey))
      ),
    });

    // Cold cache
    const sealedCold = buildSealed(workspace);
    const incrementalCold = serializeSealedWorkspacePayload(sealedCold);
    expect(incrementalCold).toBe(JSON.stringify(sealedCold));

    // Warm cache + single note edit (299 cached sealed notes + 1 updated)
    const editedWorkspace: JivanlekhWorkspaceData = {
      ...workspace,
      notes: workspace.notes.map((n) =>
        n.id === note400KbId
          ? {
              ...n,
              content: n.content + '!',
              updatedAt: '2026-02-01T12:00:00.000Z',
            }
          : n
      ),
    };
    const sealedEdited = buildSealed(editedWorkspace);
    const incrementalEdited = serializeSealedWorkspacePayload(sealedEdited);
    expect(incrementalEdited).toBe(JSON.stringify(sealedEdited));
  });

  it('3c: computeWorkspaceChangeSignature changes on edit, delete, and restore', async () => {
    const baseWs = makeWorkspaceWithNote();
    const sigInitial = computeWorkspaceChangeSignature(baseWs);
    expect(computeWorkspaceChangeSignature(baseWs)).toBe(sigInitial);

    // Edit content (same length) + updatedAt
    const editedWs: JivanlekhWorkspaceData = {
      ...baseWs,
      notes: [
        {
          ...baseWs.notes[0],
          content: 'Hello world from Jivanlekh',
          updatedAt: '2026-01-10T10:05:00.000Z',
        },
      ],
    };
    const sigEdited = computeWorkspaceChangeSignature(editedWs);
    expect(sigEdited).not.toBe(sigInitial);

    // Soft-delete
    const deletedWs: JivanlekhWorkspaceData = {
      ...editedWs,
      notes: [
        {
          ...editedWs.notes[0],
          deletedAt: '2026-01-10T10:10:00.000Z',
          updatedAt: '2026-01-10T10:10:00.000Z',
        },
      ],
    };
    const sigDeleted = computeWorkspaceChangeSignature(deletedWs);
    expect(sigDeleted).not.toBe(sigEdited);
    expect(sigDeleted).not.toBe(sigInitial);

    // Restore
    const restoredWs: JivanlekhWorkspaceData = {
      ...deletedWs,
      notes: [
        {
          ...deletedWs.notes[0],
          deletedAt: null,
          updatedAt: '2026-01-10T10:15:00.000Z',
        },
      ],
    };
    const sigRestored = computeWorkspaceChangeSignature(restoredWs);
    expect(sigRestored).not.toBe(sigDeleted);
    expect(sigRestored).not.toBe(sigEdited);

    // Real SHA-256 cached by workspace identity
    const h1 = await computeWorkspaceHash(baseWs);
    const h2 = await computeWorkspaceHash(baseWs);
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
  });

  it('3d: NoteList uses memoized NoteCard, DOM/CSS ProgressPill without canvas/MutationObserver, solid bars, and content-visibility', () => {
    const noteListSrc = fs.readFileSync(
      path.join(process.cwd(), 'src', 'components', 'NoteList.tsx'),
      'utf8'
    );
    expect(noteListSrc).toContain('const NoteCard = React.memo(function NoteCard');
    expect(noteListSrc).not.toMatch(/<canvas\b/i);
    expect(noteListSrc).not.toContain('MutationObserver');
    expect(noteListSrc).toContain("contentVisibility:");
    expect(noteListSrc).toContain('containIntrinsicSize:');
    expect(noteListSrc).toContain('buildNotePreviewSnippet');
  });

  it('3e: progress uses marker pre-check and computes >200 KB notes lazily on idle cached by (id, updatedAt)', () => {
    vi.useFakeTimers();
    const bigPlain = 'Plain paragraph line without tasks.\n'.repeat(8000); // > 200 KB
    expect(bigPlain.length).toBeGreaterThan(200 * 1024);
    expect(extractNoteProgress(bigPlain)).toEqual({});

    const bigChecklist = `${bigPlain}\n- [x] Done item\n- [ ] Open item`;
    const bigNote = {
      id: 'big_progress_note',
      updatedAt: '2026-01-01T00:00:00.000Z',
      content: bigChecklist,
    };

    const onReady = vi.fn();
    // First call returns immediately without blocking
    expect(getNoteProgressForList(bigNote, onReady)).toEqual({});
    expect(onReady).not.toHaveBeenCalled();

    // Flush idle callback
    vi.runAllTimers();
    expect(onReady).toHaveBeenCalledTimes(1);

    // Subsequent call for same (id, updatedAt) returns cached progress synchronously
    const cached = getNoteProgressForList(bigNote);
    expect(cached.checklist).toEqual({ checked: 1, total: 2 });

    // Small notes compute synchronously
    const smallNote = {
      id: 'small_progress_note',
      updatedAt: '2026-01-01T00:00:00.000Z',
      content: '- [x] One\n- [ ] Two',
    };
    expect(getNoteProgressForList(smallNote).checklist).toEqual({
      checked: 1,
      total: 2,
    });
  });

  it('reports post-optimization measurements across 20 runs on the synthetic 300-note workspace', async () => {
    const RUNS = 20;
    const { workspace, note400KbId } = buildSyntheticWorkspace('local');
    const masterKey = getOrCreateSessionMasterKey();
    const sealedPayload: JivanlekhWorkspaceData = {
      ...workspace,
      schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
      notes: workspace.notes.map((n) =>
        stripUnreadableNoteFields(sealNoteForStorage(n, masterKey))
      ),
    };
    // Warm sealed cache
    saveWorkspaceData(workspace);
    serializeSealedWorkspacePayload(sealedPayload);

    const summarize = (samples: number[]) => {
      const sorted = [...samples].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      const med =
        sorted.length % 2 === 0
          ? (sorted[mid - 1] + sorted[mid]) / 2
          : sorted[mid];
      return {
        medianMs: Math.round(med * 100) / 100,
        worstMs: Math.round((sorted[sorted.length - 1] ?? 0) * 100) / 100,
      };
    };

    const measureRuns = async (fn: (i: number) => void | Promise<void>) => {
      const samples: number[] = [];
      for (let i = 0; i < RUNS; i++) {
        const t0 = performance.now();
        await fn(i);
        samples.push(performance.now() - t0);
      }
      return summarize(samples);
    };

    const rows: Array<{ label: string; medianMs: number; worstMs: number }> = [];

    rows.push({
      label: 'serializeSealedWorkspacePayload (warm cache, 300 notes)',
      ...(await measureRuns(() => {
        const out = serializeSealedWorkspacePayload(sealedPayload);
        expect(out.length).toBeGreaterThan(1_000_000);
      })),
    });

    rows.push({
      label: 'saveWorkspaceData (steady state, incremental)',
      ...(await measureRuns(() => {
        expect(saveWorkspaceData(workspace).ok).toBe(true);
      })),
    });

    rows.push({
      label: 'computeWorkspaceChangeSignature (300 notes, uncached)',
      ...(await measureRuns((i) => {
        const tweaked = {
          ...workspace,
          notes: workspace.notes.map((n, idx) =>
            idx === 0 ? { ...n, updatedAt: `2026-03-01T00:00:${String(i).padStart(2, '0')}Z` } : n
          ),
        };
        expect(computeWorkspaceChangeSignature(tweaked).startsWith('sig1:')).toBe(true);
      })),
    });

    rows.push({
      label: 'computeWorkspaceHash (cached by identity)',
      ...(await measureRuns(async () => {
        expect((await computeWorkspaceHash(workspace)).length).toBe(64);
      })),
    });

    rows.push({
      label: 'extractNoteProgress (all 300 notes, indexOf fast path)',
      ...(await measureRuns(() => {
        let hits = 0;
        for (const n of workspace.notes) {
          const p = extractNoteProgress(n.content);
          if (p.checklist || p.expense) hits++;
        }
        expect(hits).toBe(20);
      })),
    });

    rows.push({
      label: 'getNoteProgressForList (initial list pass, >200KB deferred)',
      ...(await measureRuns((i) => {
        if (i === 0) clearNoteProgressIdleCacheForTests();
        let hits = 0;
        for (const n of workspace.notes) {
          const p = getNoteProgressForList(n);
          if (p.checklist || p.expense) hits++;
        }
        expect(hits).toBe(20);
      })),
    });

    rows.push({
      label: 'buildNotePreviewSnippet (optimized, all 300 notes)',
      ...(await measureRuns(() => {
        let nonEmpty = 0;
        for (const n of workspace.notes) {
          if (buildNotePreviewSnippet(n.content).length > 0) nonEmpty++;
        }
        expect(nonEmpty).toBe(300);
      })),
    });

    // Amortized autosave across 10 rapid keystrokes in 400 KB note
    const coalescedSamples: number[] = [];
    let coalescedSaveCount = 0;
    for (let i = 0; i < RUNS; i++) {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      let ws = workspace;
      const ctrl = createWorkspaceAutosaveController({
        saveFn: (d) => {
          coalescedSaveCount++;
          return saveWorkspaceData(d);
        },
      });
      const t0 = performance.now();
      for (let k = 0; k < 10; k++) {
        ws = {
          ...ws,
          notes: ws.notes.map((n) =>
            n.id === note400KbId
              ? {
                  ...n,
                  content: n.content + 'a',
                  updatedAt: `2026-04-01T00:${String(i).padStart(2, '0')}:${String(k).padStart(2, '0')}Z`,
                }
              : n
          ),
        };
        ctrl.schedule(ws);
        vi.advanceTimersByTime(100);
      }
      ctrl.flush();
      coalescedSamples.push((performance.now() - t0) / 10);
      vi.useRealTimers();
    }
    expect(coalescedSaveCount).toBe(RUNS); // 10 keystrokes coalesced into 1 save
    rows.push({
      label: '1 char typed in 400 KB note -> autosave coalesced (10 chars / 10)',
      ...summarize(coalescedSamples),
    });

    console.log(
      [
        '\n=== POST-OPTIMIZATION BENCHMARK RESULTS (20 runs) ===',
        '| Operation | Median (ms) | Worst (ms) |',
        '| --- | ---: | ---: |',
        ...rows.map((r) => `| ${r.label} | ${r.medianMs.toFixed(2)} | ${r.worstMs.toFixed(2)} |`),
        '=====================================================\n',
      ].join('\n')
    );
  }, 60_000);
});
