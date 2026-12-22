// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTagMetadataIndex, queryTagAutocomplete } from '../tagIndex';
import { clearDateFormatCache, formatDate } from '../dateFormat';
import { createJournalNoteItem } from '../journalModel';
import { buildMetadataIndex, getFilteredJournalDayGroups } from '../metadataIndex';
import { JournalView } from '../../components/JournalView';
import type { NotebookItem, NoteItem, TagItem } from '../../types/jivanlekh';
import { measureMedianMs } from './helpers/measureMedian';

function makePerfNote(overrides: Partial<NoteItem>): NoteItem {
  return {
    id: overrides.id ?? 'n_1',
    title: overrides.title ?? '',
    content: overrides.content ?? '',
    notebookId: overrides.notebookId ?? null,
    tags: overrides.tags ?? [],
    pinned: false,
    createdAt: overrides.createdAt ?? '2026-12-22T10:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-12-22T10:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

describe('PART 8A3 — Serial timing budgets (warm-up + median of 5 runs)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    clearDateFormatCache();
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

  it('indexes 5,000 notes & tags from metadata only in < 30 ms (median of 5)', () => {
    let contentGetterCalls = 0;
    const notes: NoteItem[] = [];
    const tags: TagItem[] = [];
    for (let i = 0; i < 5000; i += 1) {
      const note = makePerfNote({
        id: `perf_${i}`,
        tags: [`tag${i % 120}`, `cat${i % 30}`],
        updatedAt: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T10:00:00.000Z`,
      });
      Object.defineProperty(note, 'content', {
        get() {
          contentGetterCalls += 1;
          return 'should never be read';
        },
        enumerable: true,
      });
      notes.push(note);
      tags.push({
        id: `tg_${i}`,
        name: `Tag${i}`,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        deletedAt: null,
      });
    }

    const medianMs = measureMedianMs(() => {
      const index = buildTagMetadataIndex(tags, notes);
      const res = queryTagAutocomplete(index, '#tag1', [], 6);
      expect(res.suggestions.length).toBeLessThanOrEqual(6);
      expect(res.suggestions[0].key.startsWith('tag1')).toBe(true);
    }, 5);

    expect(contentGetterCalls).toBe(0);
    expect(medianMs).toBeLessThan(30);
  });

  it('caches repeated DD-MM-YYYY formatDate lookups in < 250 ms (median of 5)', () => {
    const inputs = Array.from(
      { length: 200 },
      (_, i) => new Date(2026, 0, 1 + (i % 30), 10, i % 60).toISOString()
    );
    const medianMs = measureMedianMs(() => {
      for (let round = 0; round < 20; round += 1) {
        for (const s of inputs) {
          const out = formatDate(s);
          if (!/^\d{2}-\d{2}-\d{4}$/.test(out)) {
            throw new Error(`bad output: ${out}`);
          }
        }
      }
    }, 5);

    expect(medianMs).toBeLessThan(250);
  });

  it('creates a Quick Log journal entry in < 50 ms (median of 5)', () => {
    const medianMs = measureMedianMs(() => {
      const entry = createJournalNoteItem({
        content: 'Deployed build 42',
        tags: ['ops', 'release'],
        entryType: 'quick',
      });
      expect(entry.kind).toBe('journal');
    }, 5);

    expect(medianMs).toBeLessThan(50);
  });

  it('opens 5,000 journal entries from metadata index in < 100 ms (median of 5)', () => {
    const notebooks: NotebookItem[] = [
      {
        id: 'nb_j',
        name: 'Daily',
        description: '',
        iconColor: 'green',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        deletedAt: null,
      },
    ];
    const entries: NoteItem[] = Array.from({ length: 5000 }, (_, i) => {
      const dayOffset = Math.floor(i / 5);
      const d = new Date(2026, 11, 22 - dayOffset);
      const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return makePerfNote({
        id: `j5k_${i}`,
        title: i === 0 ? '' : `Entry ${i}`,
        content: i === 0 ? 'SECRET' : '',
        kind: 'journal',
        dateKey,
        dayDate: dateKey,
        time: `${String(9 + (i % 10)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}`,
        entryType: i % 3 === 0 ? 'quick' : i % 3 === 1 ? 'ops' : 'journal',
        tags: i % 2 === 0 ? ['work'] : ['life'],
        notebookId: 'nb_j',
        locked: i === 0,
      });
    });

    const medianMs = measureMedianMs(() => {
      const index = buildMetadataIndex(entries);
      expect(getFilteredJournalDayGroups(index).length).toBe(1000);
      act(() => {
        root.render(
          <JournalView
            notes={entries}
            notebooks={notebooks}
            metadataIndex={index}
            onOpenEntry={vi.fn()}
            onCreateEntry={vi.fn()}
            onOpenQuickLog={vi.fn()}
            onBack={vi.fn()}
          />
        );
      });
      // Unmount inside same iteration to measure fresh open cleanly
      act(() => {
        root.unmount();
      });
      root = createRoot(container);
    }, 5);

    expect(medianMs).toBeLessThan(100);
  });
});
