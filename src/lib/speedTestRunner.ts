/**
 * Lazy-loaded isolated browser speed test runner (PART 1C).
 * - Creates strictly synthetic in-memory scratch data (never touches user notes,
 *   journal, storage, IndexedDB, sync, or backups).
 * - Uses the REAL BlockEditor, paste pipeline, search Worker, NoteList,
 *   JournalView, and scheduled-backup serializer.
 * - Cleans up every DOM node, React root, Worker, observer, and reference in
 *   finally blocks (including on cancel or error).
 */

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  BlockEditor,
  type BlockEditorHandle,
} from '../components/BlockEditor';
import { NoteList, type NoteSortOrder } from '../components/NoteList';
import { JournalView } from '../components/JournalView';
import type {
  JivanlekhWorkspaceData,
  NoteItem,
} from '../types/jivanlekh';
import { beginPerfContext, setIssueRecordingSuppressed } from './appLog';
import { prepareBackupPayloadOffThread } from './backupWorkerClient';
import { buildMetadataIndex, upsertNoteInMetadataIndex } from './metadataIndex';
import {
  countLinesFast,
  countWordsFast,
  stripHeavyBlockPayloadsFast,
} from './mobileSpeedProfile';
import { cancelWorkerPaste } from './pasteWorkerClient';
import { createSearchWorkerClient } from './searchWorkerClient';
import {
  createInitialWorkspaceData,
  serializeSealedWorkspacePayload,
} from './storage';
import { writeLocalStorageVerified } from './storageErrors';
import {
  classifyPhoneSpeedStatus,
  classifySpeedStatus,
  SPEED_TEST_SCENARIO_LABELS,
  type SpeedTestReport,
  type SpeedTestRunMetrics,
  type SpeedTestScenarioId,
  type SpeedTestScenarioResult,
} from './speedTestTypes';

export class SpeedTestCancelledError extends Error {
  constructor() {
    super('Speed test cancelled.');
    this.name = 'SpeedTestCancelledError';
  }
}

export interface SpeedTestProgress {
  index: number; // 1-based
  total: number;
  scenarioId: SpeedTestScenarioId;
  label: string;
  phase: 'cold' | 'warm';
  elapsedMs: number;
}

export interface RunSpeedTestOptions {
  signal?: AbortSignal;
  perfLite?: boolean;
  onProgress?: (progress: SpeedTestProgress) => void;
  /** Optional override for unit tests to verify error cleanup paths. */
  onBeforeScenario?: (scenarioId: SpeedTestScenarioId) => void;
  /** Optional override for smaller synthetic counts in fast unit tests. */
  syntheticListCount?: number;
  syntheticJournalCount?: number;
}

const TOTAL_SCENARIOS = 8;
const AUTOSAVE_SCRATCH_STORAGE_KEY = 'jivanlekh_selftest_autosave_tmp_v1';

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new SpeedTestCancelledError();
  }
}

function yieldMacrotask(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function waitDoubleRaf(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => resolve());
      });
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function readJsHeapUsedBytes(): number | null {
  try {
    if (typeof performance !== 'undefined') {
      const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
      if (mem && typeof mem.usedJSHeapSize === 'number' && Number.isFinite(mem.usedJSHeapSize)) {
        return mem.usedJSHeapSize;
      }
    }
  } catch {
    // Restricted performance.memory
  }
  return null;
}

function readDeviceHardware(): { cpuCores: number | null; deviceMemoryGb: number | null } {
  if (typeof navigator === 'undefined') {
    return { cpuCores: null, deviceMemoryGb: null };
  }
  const nav = navigator as unknown as {
    hardwareConcurrency?: number;
    deviceMemory?: number;
  };
  return {
    cpuCores:
      typeof nav.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency)
        ? nav.hardwareConcurrency
        : null,
    deviceMemoryGb:
      typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
        ? nav.deviceMemory
        : null,
  };
}

interface TaskObserverHandle {
  stop: () => {
    longTaskCount: number;
    longTaskMaxMs: number;
    longTaskTotalMs: number;
    inputDelayMs: number | null;
  };
}

function startTaskObserver(): TaskObserverHandle {
  let longTaskCount = 0;
  let longTaskMaxMs = 0;
  let longTaskTotalMs = 0;
  let maxInputDelayMs: number | null = null;
  const observers: PerformanceObserver[] = [];

  if (typeof PerformanceObserver !== 'undefined') {
    try {
      const supported =
        (PerformanceObserver as unknown as { supportedEntryTypes?: string[] })
          .supportedEntryTypes ?? [];
      if (supported.includes('longtask')) {
        const ltObs = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const dur = entry.duration;
            if (typeof dur === 'number' && Number.isFinite(dur)) {
              longTaskCount += 1;
              longTaskTotalMs += dur;
              if (dur > longTaskMaxMs) longTaskMaxMs = dur;
            }
          }
        });
        ltObs.observe({ entryTypes: ['longtask'] });
        observers.push(ltObs);
      }
      if (supported.includes('event')) {
        const evObs = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const evEntry = entry as PerformanceEntry & {
              processingStart?: number;
            };
            if (typeof evEntry.processingStart === 'number') {
              const delay = Math.max(0, evEntry.processingStart - evEntry.startTime);
              if (Number.isFinite(delay) && (maxInputDelayMs === null || delay > maxInputDelayMs)) {
                maxInputDelayMs = delay;
              }
            }
          }
        });
        evObs.observe({ entryTypes: ['event'] });
        observers.push(evObs);
      }
    } catch {
      // Unsupported entry types in this browser/runtime
    }
  }

  return {
    stop: () => {
      for (const obs of observers) {
        try {
          if (typeof obs.takeRecords === 'function') {
            for (const entry of obs.takeRecords()) {
              if (entry.entryType === 'longtask' && Number.isFinite(entry.duration)) {
                longTaskCount += 1;
                longTaskTotalMs += entry.duration;
                if (entry.duration > longTaskMaxMs) longTaskMaxMs = entry.duration;
              }
            }
          }
        } catch {
          // Ignore takeRecords failure
        }
        try {
          obs.disconnect();
        } catch {
          // Ignore disconnect failure
        }
      }
      observers.length = 0;
      return {
        longTaskCount,
        longTaskMaxMs: Math.round(longTaskMaxMs * 10) / 10,
        longTaskTotalMs: Math.round(longTaskTotalMs * 10) / 10,
        inputDelayMs:
          maxInputDelayMs !== null ? Math.round(maxInputDelayMs * 10) / 10 : null,
      };
    },
  };
}

/**
 * Generates a synthetic mixed Markdown fixture containing checklists, bullets,
 * numbered lists, headings, fenced code blocks, and links.
 */
export function buildMixedPasteFixture(targetBytes: number): string {
  const chunks: string[] = [];
  let bytes = 0;
  let i = 1;
  while (bytes < targetBytes) {
    let block: string;
    const mod = i % 6;
    if (mod === 1) {
      block = `## Section heading ${i}`;
    } else if (mod === 2) {
      block = `- [ ] Checklist item ${i} verify [ref-${i}](https://example.com/${i})`;
    } else if (mod === 3) {
      block = `- Bullet point ${i} with synthetic benchmark text`;
    } else if (mod === 4) {
      block = `1. Numbered step ${i} for benchmark sequence`;
    } else if (mod === 5) {
      block = `\`\`\`js\nconst item${i} = ${i} * 2;\n\`\`\``;
    } else {
      block = `Paragraph ${i} with inline link [doc-${i}](https://example.com/doc/${i}) and notes.`;
    }
    chunks.push(block);
    bytes += block.length + 1;
    i += 1;
  }
  return chunks.join('\n');
}

function buildScratchNote60Kb(): string {
  return buildMixedPasteFixture(60 * 1024);
}

function buildScratchNotes(count: number, kind: 'note' | 'journal'): NoteItem[] {
  const baseMs = Date.UTC(2026, 11, 25, 10, 0, 0);
  const out: NoteItem[] = new Array(count);
  const tagsPool = ['bench', 'alpha', 'ops', 'review', 'draft'];
  for (let i = 0; i < count; i += 1) {
    const dayOffset = Math.floor(i / (kind === 'journal' ? 8 : 5));
    const d = new Date(baseMs - dayOffset * 86_400_000 - (i % 50) * 60_000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dateKey = `${yyyy}-${mm}-${dd}`;
    const iso = d.toISOString();
    out[i] = {
      id: `st-${kind}-${i}`,
      title: `${kind === 'journal' ? 'Journal' : 'Note'} ${i} ${tagsPool[i % tagsPool.length]}`,
      content:
        i % 4 === 0
          ? `- [ ] Task ${i}\n- [x] Done ${i}\n₹${100 + (i % 900)}`
          : `Synthetic ${kind} body ${i} keyword_${i % 25} for speed benchmark.`,
      notebookId: null,
      kind,
      dateKey,
      time: kind === 'journal' ? `${String(i % 24).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}` : null,
      entryType: kind === 'journal' ? (i % 3 === 0 ? 'ops' : i % 3 === 1 ? 'quick' : 'journal') : null,
      tags: [tagsPool[i % tagsPool.length]],
      pinned: kind === 'note' && i < 3,
      favorite: kind === 'note' && i % 20 === 0,
      createdAt: iso,
      updatedAt: iso,
      deletedAt: null,
    };
  }
  return out;
}

function buildSyntheticPasteEvent(plainText: string): Event {
  const evt = new Event('paste', { bubbles: true, cancelable: true }) as Event & {
    clipboardData: {
      getData: (type: string) => string;
      types: string[];
      items: never[];
      files: never[];
    };
  };
  evt.clipboardData = {
    getData: (type: string) => (type === 'text/plain' ? plainText : ''),
    types: ['text/plain'],
    items: [],
    files: [],
  };
  return evt;
}

function createScratchHost(): { host: HTMLDivElement; headerSlot: HTMLDivElement; root: Root; cleanup: () => void } {
  const host = document.createElement('div');
  host.setAttribute('data-speed-test-scratch', 'true');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = '400px';
  host.style.height = '700px';
  host.style.overflow = 'hidden';
  host.style.visibility = 'hidden';
  host.style.pointerEvents = 'none';

  const headerSlot = document.createElement('div');
  const mountNode = document.createElement('div');
  mountNode.style.width = '400px';
  mountNode.style.height = '650px';
  host.appendChild(headerSlot);
  host.appendChild(mountNode);
  document.body.appendChild(host);

  const root = createRoot(mountNode);

  return {
    host,
    headerSlot,
    root,
    cleanup: () => {
      try {
        root.unmount();
      } catch {
        // Ignore unmount error during teardown
      }
      try {
        host.remove();
      } catch {
        // Ignore remove error during teardown
      }
    },
  };
}

async function measureSingleRun(
  fn: () => Promise<void>,
  signal?: AbortSignal
): Promise<SpeedTestRunMetrics> {
  assertNotAborted(signal);
  await yieldMacrotask();
  assertNotAborted(signal);

  const observer = startTaskObserver();
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    await fn();
    await waitDoubleRaf();
  } finally {
    // Observer stopped right after measurement below
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const taskStats = observer.stop();
  const paintMs = Math.max(0, Math.round((t1 - t0) * 10) / 10);
  return {
    paintMs,
    longTaskCount: taskStats.longTaskCount,
    longTaskMaxMs: taskStats.longTaskMaxMs,
    longTaskTotalMs: taskStats.longTaskTotalMs,
    inputDelayMs: taskStats.inputDelayMs,
    heapUsedBytes: readJsHeapUsedBytes(),
  };
}

async function runPasteScenario(
  targetBytes: number,
  signal?: AbortSignal
): Promise<void> {
  const fixture = buildMixedPasteFixture(targetBytes);
  const scratch = createScratchHost();
  const editorRef = React.createRef<BlockEditorHandle>();
  let latestMarkdown = '';
  const commitRef: { resolve: (() => void) | null } = { resolve: null };

  try {
    const commitPromise = new Promise<void>((resolve) => {
      commitRef.resolve = resolve;
    });

    scratch.root.render(
      React.createElement(BlockEditor, {
        ref: editorRef,
        noteId: `st-paste-${targetBytes}`,
        markdown: '',
        onChangeMarkdown: (md: string) => {
          latestMarkdown = md;
          if (md.length >= Math.min(fixture.length * 0.5, 4096)) {
            commitRef.resolve?.();
            commitRef.resolve = null;
          }
        },
      })
    );

    await waitDoubleRaf();
    assertNotAborted(signal);

    const target = scratch.host.querySelector<HTMLDivElement>('[data-rich-block="true"]');
    if (target) {
      target.click();
      await yieldMacrotask();
      target.dispatchEvent(buildSyntheticPasteEvent(fixture));
    } else if (editorRef.current?.importMarkdown) {
      editorRef.current.importMarkdown(fixture);
      commitRef.resolve?.();
      commitRef.resolve = null;
    }

    // Wait for paste staging + single commit (bounded so test never hangs)
    await Promise.race([
      commitPromise,
      new Promise<void>((resolve) => setTimeout(resolve, 4000)),
    ]);

    editorRef.current?.flush();
    assertNotAborted(signal);
    void latestMarkdown.length;
  } finally {
    cancelWorkerPaste();
    commitRef.resolve = null;
    scratch.cleanup();
  }
}

async function runEdit60KbScenario(signal?: AbortSignal): Promise<void> {
  const initialMd = buildScratchNote60Kb();
  const scratch = createScratchHost();
  const editorRef = React.createRef<BlockEditorHandle>();
  let latestMd = initialMd;

  try {
    scratch.root.render(
      React.createElement(BlockEditor, {
        ref: editorRef,
        noteId: 'st-edit-60kb',
        markdown: initialMd,
        onChangeMarkdown: (md: string) => {
          latestMd = md;
        },
      })
    );

    await waitDoubleRaf();
    assertNotAborted(signal);

    const firstEditable = scratch.host.querySelector<HTMLDivElement>('[data-rich-block="true"]');
    if (firstEditable) {
      firstEditable.focus();
      firstEditable.click();
      await yieldMacrotask();

      // 1) Type 200 characters
      for (let i = 0; i < 200; i += 1) {
        if (i % 50 === 0) assertNotAborted(signal);
        const ch = String.fromCharCode(97 + (i % 26));
        if (editorRef.current) {
          editorRef.current.insertTextAtCursor(ch);
        } else {
          firstEditable.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch }));
        }
      }
      await yieldMacrotask();

      // 2) Press Enter 20 times
      for (let i = 0; i < 20; i += 1) {
        firstEditable.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
        );
      }
      await yieldMacrotask();
      assertNotAborted(signal);
    }

    // 3) Toggle 20 checklist items
    const checkboxes = scratch.host.querySelectorAll<HTMLElement>(
      'input[type="checkbox"], [role="checkbox"], [data-todo-toggle="true"]'
    );
    const toggleCount = Math.min(20, checkboxes.length);
    for (let i = 0; i < toggleCount; i += 1) {
      checkboxes[i].click();
    }
    await yieldMacrotask();
    assertNotAborted(signal);

    // 4) Delete a selection
    const editableAfter = scratch.host.querySelector<HTMLDivElement>('[data-rich-block="true"]');
    if (editableAfter) {
      if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
        try {
          const range = document.createRange();
          range.selectNodeContents(editableAfter);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        } catch {
          // Ignore selection errors in restricted environments
        }
      }
      editableAfter.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true })
      );
      if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          // Ignore
        }
      }
    }

    editorRef.current?.flush();
    void latestMd.length;
  } finally {
    scratch.cleanup();
  }
}

async function runNoteListScenario(
  notes: NoteItem[],
  signal?: AbortSignal
): Promise<void> {
  const scratch = createScratchHost();
  const metadataIndex = buildMetadataIndex(notes);
  const searchClient = createSearchWorkerClient();
  const noop = () => {};

  const renderList = (opts: {
    sortBy: NoteSortOrder;
    compact: boolean;
    searchQuery: string;
  }) => {
    scratch.root.render(
      React.createElement(NoteList, {
        heading: 'Speed test notes',
        notes,
        notebooks: [],
        selectedNoteId: null,
        sortBy: opts.sortBy,
        compact: opts.compact,
        searchQuery: opts.searchQuery,
        metadataIndex,
        headerSlotEl: scratch.headerSlot,
        onToggleCompact: noop,
        onSortChange: noop,
        onSelectNote: noop,
        onCreateNote: noop,
        onSoftDeleteNote: noop,
      })
    );
  };

  try {
    renderList({ sortBy: 'updated', compact: true, searchQuery: '' });
    await waitDoubleRaf();
    assertNotAborted(signal);

    // Scroll through list
    const scroller = scratch.host.querySelector<HTMLElement>(
      '[data-note-list-scroll="true"], .overflow-y-auto'
    );
    if (scroller) {
      for (let step = 1; step <= 6; step += 1) {
        scroller.scrollTop = step * 1800;
        scroller.dispatchEvent(new Event('scroll', { bubbles: false }));
      }
      await waitDoubleRaf();
    }
    assertNotAborted(signal);

    // Real search Worker sync + search
    searchClient.syncDiff(notes);
    await searchClient.search('keyword_7', { kind: 'note' });
    renderList({ sortBy: 'updated', compact: true, searchQuery: 'keyword_7' });
    await waitDoubleRaf();
    assertNotAborted(signal);

    // Sort change
    renderList({ sortBy: 'title', compact: true, searchQuery: '' });
    await waitDoubleRaf();
    assertNotAborted(signal);

    // Switch Compact -> Brief -> Compact
    renderList({ sortBy: 'title', compact: false, searchQuery: '' });
    await waitDoubleRaf();
    renderList({ sortBy: 'updated', compact: true, searchQuery: '' });
    await waitDoubleRaf();
  } finally {
    searchClient.dispose();
    scratch.cleanup();
  }
}

async function runJournalScenario(
  entries: NoteItem[],
  signal?: AbortSignal
): Promise<void> {
  const scratch = createScratchHost();
  const metadataIndex = buildMetadataIndex(entries);
  const noop = () => {};

  try {
    scratch.root.render(
      React.createElement(JournalView, {
        notes: entries,
        notebooks: [],
        metadataIndex,
        headerSlotEl: scratch.headerSlot,
        onOpenEntry: noop,
        onCreateEntry: noop,
        onOpenQuickLog: noop,
        onBack: noop,
      })
    );
    await waitDoubleRaf();
    assertNotAborted(signal);

    const scroller = scratch.host.querySelector<HTMLElement>(
      '[data-testid="journal-scroll-container"], .overflow-y-auto'
    );
    if (scroller) {
      for (let step = 1; step <= 6; step += 1) {
        scroller.scrollTop = step * 2000;
        scroller.dispatchEvent(new Event('scroll', { bubbles: false }));
      }
      await waitDoubleRaf();
    }
  } finally {
    scratch.cleanup();
  }
}

async function runBackupSerializeScenario(
  workspace: JivanlekhWorkspaceData,
  signal?: AbortSignal
): Promise<void> {
  assertNotAborted(signal);
  const prepared = await prepareBackupPayloadOffThread({
    workspace,
    destinationId: 'local_device',
    filename: 'scratch-speed-test.json',
    now: new Date(Date.UTC(2026, 11, 25, 10, 0, 0)),
    shouldEncrypt: false,
    compact: true,
    workerFactory: () => null, // Measure deterministic serialization without spawning extra persistent workers
  });
  void prepared.sizeBytes;
  assertNotAborted(signal);
}

async function runTypingDebounced60KbScenario(
  body60kb: string,
  baseNotes: NoteItem[],
  baseMetaIndex: ReturnType<typeof buildMetadataIndex>,
  revision: number,
  signal?: AbortSignal
): Promise<void> {
  assertNotAborted(signal);
  beginPerfContext('typing-debounced-work', 'render', 1200);
  const stripped = stripHeavyBlockPayloadsFast(body60kb);
  const words = countWordsFast(stripped);
  const lines = countLinesFast(body60kb);
  const target = baseNotes[0];
  if (target) {
    const edited: NoteItem = {
      ...target,
      content: `${body60kb}\nedit-${revision}`,
      updatedAt: new Date(Date.UTC(2026, 11, 28, 10, 0, revision)).toISOString(),
    };
    upsertNoteInMetadataIndex(baseMetaIndex, edited);
  }
  void words;
  void lines;
  assertNotAborted(signal);
}

async function runAutosave1MbScenario(
  workspace: JivanlekhWorkspaceData,
  editedIndex: number,
  revision: number,
  signal?: AbortSignal
): Promise<void> {
  assertNotAborted(signal);
  try {
    const notes = workspace.notes.slice();
    if (revision > 0 && notes[editedIndex]) {
      notes[editedIndex] = {
        ...notes[editedIndex],
        title: `${notes[editedIndex].title} #${revision}`,
        updatedAt: new Date(Date.UTC(2026, 11, 28, 10, 5, revision)).toISOString(),
      };
    }
    const nextWs: JivanlekhWorkspaceData = {
      ...workspace,
      notes,
    };
    beginPerfContext('autosave-serialize', 'serialize', 1500);
    const json = serializeSealedWorkspacePayload(nextWs);
    beginPerfContext('autosave-write', 'storage', 1500);
    writeLocalStorageVerified(AUTOSAVE_SCRATCH_STORAGE_KEY, json);
  } finally {
    try {
      window.localStorage.removeItem(AUTOSAVE_SCRATCH_STORAGE_KEY);
    } catch {
      // Ignore cleanup errors
    }
  }
  assertNotAborted(signal);
}

function buildScratchAutosave1MbWorkspace(): JivanlekhWorkspaceData {
  const baseWs = createInitialWorkspaceData();
  const baseMs = Date.UTC(2026, 11, 28, 9, 0, 0);
  const targetPerNote = Math.floor((1024 * 1024) / 13);
  const notes: NoteItem[] = new Array(13);
  const bodyTemplate = buildMixedPasteFixture(targetPerNote);
  for (let i = 0; i < 13; i += 1) {
    const iso = new Date(baseMs - i * 60_000).toISOString();
    notes[i] = {
      id: `st-autosave-${i}`,
      title: `Autosave bench note ${i}`,
      content: bodyTemplate,
      notebookId: null,
      kind: 'note',
      dateKey: '2026-12-28',
      time: null,
      entryType: null,
      tags: ['bench'],
      pinned: false,
      favorite: false,
      createdAt: iso,
      updatedAt: iso,
      deletedAt: null,
    };
  }
  return {
    ...baseWs,
    notes,
  };
}

/**
 * Checks whether a scheduled backup appears to be in flight right now.
 */
export function isScheduledBackupInFlight(): boolean {
  try {
    return window.localStorage.getItem('jl_scheduled_backup_inflight_v1') !== null;
  } catch {
    return false;
  }
}

/**
 * Executes the full isolated PART 1C speed test on synthetic scratch data only.
 */
export async function runDeviceSpeedTest(
  opts: RunSpeedTestOptions = {}
): Promise<SpeedTestReport> {
  const { signal, perfLite = false, onProgress, onBeforeScenario } = opts;
  const listCount = opts.syntheticListCount ?? 5000;
  const journalCount = opts.syntheticJournalCount ?? 5000;

  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const hw = readDeviceHardware();
  const scenarios: SpeedTestScenarioResult[] = [];

  let scratchNotes: NoteItem[] = [];
  let scratchJournal: NoteItem[] = [];
  let scratchWorkspace: JivanlekhWorkspaceData | null = null;

  setIssueRecordingSuppressed(true);
  try {
    scratchNotes = buildScratchNotes(listCount, 'note');
    scratchJournal = buildScratchNotes(journalCount, 'journal');
    const baseWs = createInitialWorkspaceData();
    scratchWorkspace = {
      ...baseWs,
      notes: scratchNotes.slice(0, Math.min(1000, scratchNotes.length)),
    };

    const scratchBody60kb = buildScratchNote60Kb();
    const scratchTypingNotes = scratchNotes.slice(0, Math.min(200, scratchNotes.length));
    const scratchTypingMeta = buildMetadataIndex(scratchTypingNotes);
    const scratchAutosave1Mb = buildScratchAutosave1MbWorkspace();

    const defs: Array<{
      id: SpeedTestScenarioId;
      phoneThreshold?: boolean;
      run: (phase: 'cold' | 'warm') => Promise<void>;
    }> = [
      { id: 'paste_20kb', run: () => runPasteScenario(20 * 1024, signal) },
      { id: 'paste_100kb', run: () => runPasteScenario(100 * 1024, signal) },
      { id: 'edit_60kb', run: () => runEdit60KbScenario(signal) },
      {
        id: 'typing_debounced_60kb',
        phoneThreshold: true,
        run: (phase) =>
          runTypingDebounced60KbScenario(
            scratchBody60kb,
            scratchTypingNotes,
            scratchTypingMeta,
            phase === 'cold' ? 1 : 2,
            signal
          ),
      },
      { id: 'list_5000', run: () => runNoteListScenario(scratchNotes, signal) },
      { id: 'journal_5000', run: () => runJournalScenario(scratchJournal, signal) },
      {
        id: 'backup_serialize',
        run: () => runBackupSerializeScenario(scratchWorkspace!, signal),
      },
      {
        id: 'autosave_1mb',
        phoneThreshold: true,
        run: (phase) =>
          runAutosave1MbScenario(
            scratchAutosave1Mb,
            0,
            phase === 'cold' ? 0 : 1,
            signal
          ),
      },
    ];

    for (let idx = 0; idx < defs.length; idx += 1) {
      const def = defs[idx];
      assertNotAborted(signal);
      onBeforeScenario?.(def.id);

      const elapsedBeforeCold =
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
      onProgress?.({
        index: idx + 1,
        total: TOTAL_SCENARIOS,
        scenarioId: def.id,
        label: SPEED_TEST_SCENARIO_LABELS[def.id],
        phase: 'cold',
        elapsedMs: elapsedBeforeCold,
      });
      const cold = await measureSingleRun(() => def.run('cold'), signal);

      assertNotAborted(signal);
      const elapsedBeforeWarm =
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
      onProgress?.({
        index: idx + 1,
        total: TOTAL_SCENARIOS,
        scenarioId: def.id,
        label: SPEED_TEST_SCENARIO_LABELS[def.id],
        phase: 'warm',
        elapsedMs: elapsedBeforeWarm,
      });
      const warm = await measureSingleRun(() => def.run('warm'), signal);

      const worstLongestTask = Math.max(cold.longTaskMaxMs, warm.longTaskMaxMs);
      scenarios.push({
        id: def.id,
        label: SPEED_TEST_SCENARIO_LABELS[def.id],
        cold,
        warm,
        status: def.phoneThreshold
          ? classifyPhoneSpeedStatus(worstLongestTask)
          : classifySpeedStatus(worstLongestTask),
      });
    }

    const totalDurationMs = Math.max(
      0,
      Math.round(
        ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt) * 10
      ) / 10
    );

    return {
      ranAt: Date.now(),
      cpuCores: hw.cpuCores,
      deviceMemoryGb: hw.deviceMemoryGb,
      perfLite,
      scenarios,
      totalDurationMs,
    };
  } finally {
    // Full cleanup on success, cancel, or error
    cancelWorkerPaste();
    try {
      document
        .querySelectorAll('[data-speed-test-scratch="true"]')
        .forEach((node) => node.remove());
    } catch {
      // Ignore cleanup errors
    }
    try {
      window.localStorage.removeItem(AUTOSAVE_SCRATCH_STORAGE_KEY);
    } catch {
      // Ignore cleanup errors
    }
    scratchNotes = [];
    scratchJournal = [];
    scratchWorkspace = null;
    setIssueRecordingSuppressed(false);
  }
}
