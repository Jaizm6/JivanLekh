// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  DecodedImageCache,
  clearThumbnailCache,
  getCachedThumbnailDataUrl,
  getThumbnailCacheStats,
} from '../imageMemoryBudget';
import {
  evictAttachmentMemoryCache,
  getAttachmentData,
  getAttachmentMemoryCacheStats,
  putAttachmentData,
  resetAttachmentStoreForTests,
  setAttachmentMemoryBudgetForTests,
} from '../attachmentStore';
import {
  clearNoteMetadataCache,
  extractNoteMetadata,
} from '../metadataIndex';
import {
  buildSearchMatchSnippet,
  clearSearchDocCache,
  createIncrementalSearchIndex,
  getCachedSearchText,
} from '../journalSearch';
import {
  resetWorkspaceIdbForTests,
  setActiveStorageEngine,
  writeWorkspaceToIdbAsync,
} from '../workspaceIdb';
import {
  CURRENT_WORKSPACE_SCHEMA_VERSION,
  createInitialWorkspaceData,
  resetWorkspaceSerializeCache,
  saveWorkspaceData,
} from '../storage';
import type { JivanlekhWorkspaceData, NoteItem } from '../../types/jivanlekh';
import { NoteList } from '../../components/NoteList';

function makeNote(id: string, overrides: Partial<NoteItem> = {}): NoteItem {
  const iso = '2026-12-30T10:00:00.000Z';
  return {
    id,
    title: `Note ${id}`,
    content: `Sample body for ${id} with searchable keyword alpha_token.`,
    notebookId: 'nb_1',
    tags: ['perf'],
    pinned: false,
    favorite: false,
    locked: false,
    kind: 'note',
    dateKey: '2026-12-30',
    createdAt: iso,
    updatedAt: iso,
    deletedAt: null,
    ...overrides,
  };
}

function makeFakeImg(width: number, height: number, src: string): HTMLImageElement {
  const img = document.createElement('img');
  Object.defineProperty(img, 'naturalWidth', { value: width, configurable: true });
  Object.defineProperty(img, 'naturalHeight', { value: height, configurable: true });
  img.setAttribute('src', src);
  return img;
}

describe('SPEED-1 optimizations', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    resetWorkspaceSerializeCache();
    resetWorkspaceIdbForTests();
    resetAttachmentStoreForTests();
    clearNoteMetadataCache();
    clearSearchDocCache();
    clearThumbnailCache();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    setAttachmentMemoryBudgetForTests();
    resetWorkspaceIdbForTests();
    resetAttachmentStoreForTests();
    clearThumbnailCache();
  });

  it('DecodedImageCache enforces byte/entry LRU bounds and releases offscreen bitmaps', () => {
    // 100x100 RGBA = 40,000 bytes each; maxBytes = 90,000 allows 2 images max
    const cache = new DecodedImageCache({ maxBytes: 90_000, maxEntries: 4 });
    const imgA = makeFakeImg(100, 100, 'data:image/png;base64,AAA');
    const imgB = makeFakeImg(100, 100, 'data:image/png;base64,BBB');
    const imgC = makeFakeImg(100, 100, 'data:image/png;base64,CCC');

    cache.set('a', imgA);
    cache.set('b', imgB);
    // Touch 'a' so 'b' becomes LRU
    expect(cache.get('a')).toBe(imgA);
    cache.set('c', imgC);

    expect(cache.get('b')).toBeUndefined();
    expect(imgB.getAttribute('src')).toBe('');
    expect(cache.get('a')).toBe(imgA);
    expect(cache.get('c')).toBe(imgC);
    expect(cache.getStats().entries).toBe(2);
    expect(cache.getStats().bytes).toBeLessThanOrEqual(90_000);

    const released = cache.releaseOffscreen(new Set(['c']));
    expect(released).toBe(1);
    expect(imgA.getAttribute('src')).toBe('');
    expect(cache.get('c')).toBe(imgC);

    cache.clear();
    expect(imgC.getAttribute('src')).toBe('');
    expect(cache.getStats().entries).toBe(0);
    expect(cache.getStats().bytes).toBe(0);

    // Thumbnail cache helper starts empty
    expect(getCachedThumbnailDataUrl('missing', 64)).toBeUndefined();
    expect(getThumbnailCacheStats().entries).toBe(0);
  });

  it('attachmentStore caps in-memory cache and transparently reloads evicted payloads from IndexedDB', async () => {
    setAttachmentMemoryBudgetForTests({ maxBytes: 500, maxEntries: 2 });
    const p1 = `data:image/png;base64,${'A'.repeat(200)}`;
    const p2 = `data:image/png;base64,${'B'.repeat(200)}`;
    const p3 = `data:image/png;base64,${'C'.repeat(200)}`;

    await putAttachmentData('att_1', p1);
    await putAttachmentData('att_2', p2);
    await putAttachmentData('att_3', p3);

    const stats = getAttachmentMemoryCacheStats();
    expect(stats.entries).toBeLessThanOrEqual(2);
    expect(stats.bytes).toBeLessThanOrEqual(500);
    expect(stats.evictions).toBeGreaterThanOrEqual(1);

    // Evict everything from RAM and verify IndexedDB still serves every payload safely
    evictAttachmentMemoryCache();
    expect(getAttachmentMemoryCacheStats().entries).toBe(0);
    expect(await getAttachmentData('att_1')).toBe(p1);
    expect(await getAttachmentData('att_2')).toBe(p2);
    expect(await getAttachmentData('att_3')).toBe(p3);
  });

  it('caches per-NoteItem metadata and search text, and redacts locked note bodies', () => {
    const n1 = makeNote('m1', { content: 'First line\n\nSecond   line with targetword here.' });
    const mA = extractNoteMetadata(n1);
    const mB = extractNoteMetadata(n1);
    expect(mA).toBe(mB);

    const updated = { ...n1, title: 'Renamed m1' };
    const mC = extractNoteMetadata(updated);
    expect(mC).not.toBe(mA);
    expect(mC.title).toBe('Renamed m1');

    expect(getCachedSearchText(n1)).toContain('targetword');
    expect(buildSearchMatchSnippet(n1, 'targetword')).toContain('targetword');
    expect(buildSearchMatchSnippet(n1, 'second line')).toContain('Second line');

    const locked = makeNote('locked_1', {
      locked: true,
      content: 'TOP_SECRET_NEVER_EXPOSED',
    });
    expect(getCachedSearchText(locked)).toBe('');
    expect(buildSearchMatchSnippet(locked, 'TOP_SECRET')).toBe('');
    expect(extractNoteMetadata(locked).snippet).toBe('');
  });

  it('skips unchanged writes in both IndexedDB and localStorage paths while re-writing on change or clear', async () => {
    setActiveStorageEngine('indexeddb');
    const base = createInitialWorkspaceData();
    const ws: JivanlekhWorkspaceData = {
      ...base,
      schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
      notes: [makeNote('s1'), makeNote('s2')],
    };

    const firstIdb = await writeWorkspaceToIdbAsync(ws, { forceAllNotes: true });
    expect(firstIdb.ok).toBe(true);
    expect(firstIdb.bytesWritten).toBeGreaterThan(0);

    const unchangedIdb = await writeWorkspaceToIdbAsync(ws);
    expect(unchangedIdb.ok).toBe(true);
    expect(unchangedIdb.bytesWritten).toBe(0);

    const changedWs: JivanlekhWorkspaceData = {
      ...ws,
      notes: [{ ...ws.notes[0], title: 'Edited s1' }, ws.notes[1]],
    };
    const changedIdb = await writeWorkspaceToIdbAsync(changedWs);
    expect(changedIdb.ok).toBe(true);
    expect(changedIdb.bytesWritten).toBeGreaterThan(0);

    // LocalStorage path
    const key = 'speed1_ls_skip_test';
    const ls1 = saveWorkspaceData(ws, { storageKey: key });
    expect(ls1.ok).toBe(true);
    expect(ls1.bytesWritten).toBeGreaterThan(0);

    const lsUnchanged = saveWorkspaceData(ws, { storageKey: key });
    expect(lsUnchanged.ok).toBe(true);
    expect(lsUnchanged.bytesWritten).toBe(0);

    // If storage was cleared externally, save MUST write again safely
    localStorage.removeItem(key);
    const lsAfterClear = saveWorkspaceData(ws, { storageKey: key });
    expect(lsAfterClear.ok).toBe(true);
    expect(lsAfterClear.bytesWritten).toBeGreaterThan(0);
    expect(localStorage.getItem(key)).not.toBeNull();
  });

  it('rebuildInBatches indexes all notes and honors AbortSignal', async () => {
    const notes = Array.from({ length: 250 }, (_, i) => makeNote(`b_${i}`));
    const idx = createIncrementalSearchIndex();
    const progressCalls: number[] = [];

    const ok = await idx.rebuildInBatches(notes, {
      batchSize: 50,
      yieldFn: async () => {},
      onProgress: (done) => progressCalls.push(done),
    });
    expect(ok).toBe(true);
    expect(idx.docs.size).toBe(250);
    expect(progressCalls.length).toBe(5);
    expect(idx.search('b_249').has('b_249')).toBe(true);

    const controller = new AbortController();
    const aborted = await idx.rebuildInBatches(notes, {
      batchSize: 50,
      signal: controller.signal,
      yieldFn: async () => {
        controller.abort();
      },
    });
    expect(aborted).toBe(false);
  });

  it('windows NoteList DOM rows for 500 notes while keeping accurate total count', () => {
    const notes = Array.from({ length: 500 }, (_, i) => makeNote(`w_${i}`));
    const iso = '2026-12-30T10:00:00.000Z';
    const notebooks = [
      { id: 'nb_1', name: 'Work', description: '', parentId: null, createdAt: iso, updatedAt: iso },
    ];
    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          contextKind="all_notes"
          notes={notes}
          notebooks={notebooks}
          tags={[]}
          selectedNoteId="w_0"
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onTogglePinNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
          sortBy="updated"
          sortDirection="desc"
          onSortChange={vi.fn()}
          onSortDirectionChange={vi.fn()}
          compact={false}
          onToggleCompact={vi.fn()}
        />
      );
    });

    const mountedRows = container.querySelectorAll('[data-testid="note-row-inner"]').length;
    expect(mountedRows).toBeGreaterThan(0);
    expect(mountedRows).toBeLessThan(80);
    expect(container.textContent).toContain('500');
  });
});
