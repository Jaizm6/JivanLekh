// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotebookItem, NoteItem } from '../../types/jivanlekh';
import {
  buildMetadataIndex,
  buildMetadataIndexInBatches,
  getFilteredJournalDayGroups,
  METADATA_INDEX_BATCH_SIZE,
} from '../metadataIndex';
import {
  createEditorHistoryStore,
  recordHistoryEdit,
} from '../editorHistory';
import { createIncrementalSearchIndex } from '../journalSearch';
import { JournalView } from '../../components/JournalView';
import { measureMedianMs } from './helpers/measureMedian';

const RECORDED_AFTER_MAIN_BUNDLE_BYTES = 702971; // 686.5 KB UTF-8 bytes (down from 741,859 bytes / 724.5 KB)

function buildSyntheticWorkspace(): { notes: NoteItem[]; bigBody: string } {
  const bigBody = 'Hello performance world. '.repeat(4200); // ~105 KB
  const notes: NoteItem[] = Array.from({ length: 5000 }, (_, i) => {
    const dayOffset = Math.floor(i / 5);
    const d = new Date(2026, 11, 22 - dayOffset);
    const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return {
      id: `p2b_${i}`,
      title: `Note #${i}${i % 10 === 0 ? ' alpha' : ''}`,
      content: i === 0 ? bigBody : `Sample line ${i} keyword_${i % 25}`,
      notebookId: `nb_${i % 8}`,
      tags: [`t${i % 20}`, i % 3 === 0 ? 'work' : 'home'],
      pinned: i < 5,
      favorite: i % 15 === 0,
      locked: i === 1,
      kind: 'journal',
      dateKey,
      dayDate: dateKey,
      time: `${String(9 + (i % 10)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}`,
      entryType: i % 3 === 0 ? 'quick' : i % 3 === 1 ? 'ops' : 'journal',
      createdAt: d.toISOString(),
      updatedAt: d.toISOString(),
      deletedAt: null,
    };
  });
  return { notes, bigBody };
}

describe('PART 2B — Permanent serial speed & bundle budgets (warm-up + median of 5)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('keystroke patch & history update on a 100 KB note stays < 16 ms', () => {
    const { bigBody } = buildSyntheticWorkspace();
    const store = createEditorHistoryStore();
    const edited = bigBody.slice(0, 50000) + 'a' + bigBody.slice(50000);
    const medianMs = measureMedianMs(() => {
      recordHistoryEdit(store, 'big_note', bigBody, edited, { structural: true });
    }, 5);
    expect(medianMs).toBeLessThan(16);
  });

  it('opening a note among 5,000 notes from metadata index stays < 100 ms', () => {
    const { notes } = buildSyntheticWorkspace();
    const idx = buildMetadataIndex(notes);
    const medianMs = measureMedianMs(() => {
      const meta = idx.byId.get('p2b_2499');
      const found = notes.find((n) => n.id === meta?.id);
      expect(found?.id).toBe('p2b_2499');
    }, 5);
    expect(medianMs).toBeLessThan(100);
  });

  it('search in 5,000 notes stays < 150 ms', () => {
    const { notes } = buildSyntheticWorkspace();
    const sIdx = createIncrementalSearchIndex(notes);
    const medianMs = measureMedianMs(() => {
      const res = sIdx.search('keyword_7');
      expect(res.size).toBe(200);
    }, 5);
    expect(medianMs).toBeLessThan(150);
  });

  it('sort of 5,000 notes stays < 50 ms', () => {
    const { notes } = buildSyntheticWorkspace();
    const medianMs = measureMedianMs(() => {
      const sorted = [...notes].sort((a, b) =>
        a.pinned !== b.pinned
          ? a.pinned ? -1 : 1
          : b.updatedAt > a.updatedAt ? 1 : b.updatedAt < a.updatedAt ? -1 : 0
      );
      expect(sorted.length).toBe(5000);
    }, 5);
    expect(medianMs).toBeLessThan(50);
  });

  it('Journal page open with 5,000 entries stays < 100 ms', () => {
    const { notes } = buildSyntheticWorkspace();
    const notebooks: NotebookItem[] = [
      {
        id: 'nb_0',
        name: 'General',
        description: '',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        deletedAt: null,
      },
    ];
    const medianMs = measureMedianMs(() => {
      const index = buildMetadataIndex(notes);
      expect(getFilteredJournalDayGroups(index).length).toBe(1000);
      act(() => {
        root.render(
          <JournalView
            notes={notes}
            notebooks={notebooks}
            metadataIndex={index}
            onOpenEntry={vi.fn()}
            onCreateEntry={vi.fn()}
            onOpenQuickLog={vi.fn()}
            onBack={vi.fn()}
          />
        );
      });
      act(() => {
        root.unmount();
      });
      root = createRoot(container);
    }, 5);
    expect(medianMs).toBeLessThan(100);
  });

  it('background batch indexing slice stays under 50 ms (no UI long task)', async () => {
    const { notes } = buildSyntheticWorkspace();
    let maxSliceMs = 0;
    let lastTick = performance.now();
    await buildMetadataIndexInBatches(notes.slice(0, 60), {
      batchSize: METADATA_INDEX_BATCH_SIZE,
      yieldFn: () => {
        const dt = performance.now() - lastTick;
        if (dt > maxSliceMs) maxSliceMs = dt;
        lastTick = performance.now();
        return Promise.resolve();
      },
    });
    expect(maxSliceMs).toBeLessThan(50);
  });

  it('list scroll window computation over 5,000 items stays under 16.6 ms per step (no dropped frames)', () => {
    const { notes } = buildSyntheticWorkspace();
    const rowHeight = 64;
    const viewportHeight = 720;
    const medianMs = measureMedianMs(() => {
      for (let scrollTop = 0; scrollTop <= 5000 * rowHeight; scrollTop += 640) {
        const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 3);
        const end = Math.min(notes.length, start + Math.ceil(viewportHeight / rowHeight) + 6);
        const visible = notes.slice(start, end);
        if (visible.length === 0 && start < notes.length) throw new Error('empty slice');
      }
    }, 5);
    expect(medianMs).toBeLessThan(16.6);
  });

  it('main bundle index-*.js does not exceed recorded AFTER size', () => {
    const assetsDir = path.resolve(__dirname, '../../../dist/assets');
    if (!fs.existsSync(assetsDir)) return;
    const mainFile = fs.readdirSync(assetsDir).find((f) => /^index-.*\.js$/.test(f));
    expect(mainFile).toBeTruthy();
    const size = fs.statSync(path.join(assetsDir, mainFile!)).size;
    expect(size).toBeLessThanOrEqual(RECORDED_AFTER_MAIN_BUNDLE_BYTES);
  });
});
