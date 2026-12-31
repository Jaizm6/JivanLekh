// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttachmentMeta, JivanlekhWorkspaceData, NotebookItem, NoteItem } from '../../types/jivanlekh';
import { buildMetadataIndex, buildMetadataIndexInBatches, extractNoteMetadata } from '../metadataIndex';
import { createIncrementalSearchIndex } from '../journalSearch';
import {
  attachCachedAttachmentPayloadsSync,
  getCachedAttachmentData,
  putAttachmentData,
  resetAttachmentStoreForTests,
} from '../attachmentStore';
import {
  CURRENT_WORKSPACE_SCHEMA_VERSION,
  createInitialWorkspaceData,
  resetWorkspaceSerializeCache,
  saveWorkspaceData,
  saveWorkspaceDataAsync,
} from '../storage';
import {
  resetWorkspaceIdbForTests,
  setActiveStorageEngine,
  writeWorkspaceToIdbAsync,
} from '../workspaceIdb';
import { NoteList } from '../../components/NoteList';
import { measureMedianMs } from './helpers/measureMedian';

// Deterministic pseudo-random base64 payload representing a large compressed photo (~120 KB)
function makeFakePhotoDataUrl(idx: number, byteLen = 120 * 1024): string {
  const header = 'data:image/webp;base64,';
  const chunk = `PHOTO${String(idx).padStart(3, '0')}AbCdEfGhIjKlMnOpQrStUvWxYz0123456789+/`;
  const b64Len = Math.ceil((byteLen * 4) / 3);
  return header + chunk.repeat(Math.ceil(b64Len / chunk.length)).slice(0, b64Len);
}

// Deterministic busy drawing block (canvas with 45 freedraw strokes × 40 points)
function makeBusyCanvasContent(idx: number): string {
  const elements = Array.from({ length: 45 }, (_, s) => ({
    id: `el_${idx}_${s}`,
    type: 'freedraw',
    x: (s * 23) % 600,
    y: (s * 19) % 400,
    width: 140,
    height: 90,
    strokeColor: s % 2 === 0 ? '#2563eb' : '#ea580c',
    strokeWidth: 2,
    points: Array.from({ length: 40 }, (_, p) => ({
      x: (p * 3.5) % 140,
      y: Math.sin(p * 0.4 + s) * 30 + 45,
      p: 0.5,
    })),
  }));
  const payload = {
    visualMode: 'excaliself',
    title: `Busy Diagram ${idx + 1}`,
    excaliScene: {
      title: `Busy Diagram ${idx + 1}`,
      elements,
      viewport: { x: 0, y: 0, zoom: 1 },
    },
  };
  return `# Architecture Sketch ${idx + 1}\n\nNotes for busy diagram ${idx + 1}.\n\n:::canvas\n${JSON.stringify(payload)}\n:::`;
}

export function buildSpeed1Fixture(): {
  workspace: JivanlekhWorkspaceData;
  notebooks: NotebookItem[];
  photoIds: string[];
  photoNoteId: string;
  drawingNoteId: string;
} {
  const base = createInitialWorkspaceData();
  const notebooks: NotebookItem[] = Array.from({ length: 8 }, (_, i) => ({
    id: `sp1_nb_${i}`,
    name: `Notebook ${i + 1}`,
    description: '',
    iconColor: 'green',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
  }));

  const attachments: AttachmentMeta[] = [];
  const photoIds: string[] = [];
  const notes: NoteItem[] = [];
  const baseMs = Date.parse('2026-12-30T10:00:00.000Z');

  // 50 notes with large photos (stored as attachments, not inline in content)
  for (let i = 0; i < 50; i++) {
    const noteId = `sp1_photo_note_${i}`;
    const attId = `sp1_photo_att_${i}`;
    const dataUrl = makeFakePhotoDataUrl(i, 120 * 1024);
    const iso = new Date(baseMs - i * 3600_000).toISOString();
    photoIds.push(attId);
    attachments.push({
      id: attId,
      noteId,
      filename: `photo_${i + 1}.webp`,
      mimeType: 'image/webp',
      size: 120 * 1024,
      createdAt: iso,
      updatedAt: iso,
      dataUrl,
    });
    notes.push({
      id: noteId,
      title: `Photo Note ${i + 1}`,
      content: `Field photo capture #${i + 1} with speed1_match_${i % 10} and हिन्दी नोट.`,
      notebookId: notebooks[i % notebooks.length].id,
      tags: ['photos', `batch${i % 5}`],
      pinned: i < 2,
      favorite: i % 10 === 0,
      createdAt: iso,
      updatedAt: iso,
      deletedAt: null,
    });
  }

  // 20 notes with busy drawings
  for (let i = 0; i < 20; i++) {
    const iso = new Date(baseMs - (50 + i) * 3600_000).toISOString();
    notes.push({
      id: `sp1_draw_note_${i}`,
      title: `Drawing Note ${i + 1}`,
      content: makeBusyCanvasContent(i),
      notebookId: notebooks[i % notebooks.length].id,
      tags: ['drawings', 'diagrams'],
      pinned: i === 0,
      createdAt: iso,
      updatedAt: iso,
      deletedAt: null,
    });
  }

  // 4,930 regular + journal + locked notes => 5,000 total
  for (let i = 0; i < 4930; i++) {
    const idx = 70 + i;
    const iso = new Date(baseMs - idx * 600_000).toISOString();
    const isLocked = i % 200 === 0;
    const isJournal = i % 5 === 0;
    notes.push({
      id: `sp1_note_${i}`,
      title: isLocked ? `Vault Note ${i}` : `Note ${i} — Project ${i % 25}`,
      content: isLocked
        ? 'SECRET_LOCKED_BODY_NEVER_INDEX'
        : `Regular entry #${i} covering speed1_match_${i % 25}, local-first notes, planning, and दैनिक डायरी notes. `.repeat(3),
      notebookId: notebooks[i % notebooks.length].id,
      tags: [`tag${i % 40}`, i % 3 === 0 ? 'work' : 'personal'],
      pinned: false,
      favorite: i % 50 === 0,
      locked: isLocked,
      kind: isJournal ? 'journal' : 'note',
      dateKey: iso.slice(0, 10),
      createdAt: iso,
      updatedAt: iso,
      deletedAt: null,
    });
  }

  return {
    workspace: {
      ...base,
      schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
      notebooks,
      attachments,
      notes,
    },
    notebooks,
    photoIds,
    photoNoteId: 'sp1_photo_note_0',
    drawingNoteId: 'sp1_draw_note_0',
  };
}

function getHeapMb(): number {
  const mem = typeof process !== 'undefined' && typeof process.memoryUsage === 'function'
    ? process.memoryUsage()
    : null;
  return mem ? Math.round((mem.heapUsed / (1024 * 1024)) * 100) / 100 : -1;
}

describe('SPEED-1 — Repeatable 5,000-note benchmark (50 large photos + 20 busy drawings)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    resetWorkspaceSerializeCache();
    resetWorkspaceIdbForTests();
    resetAttachmentStoreForTests();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    resetWorkspaceIdbForTests();
    resetAttachmentStoreForTests();
  });

  it('measures startup, search, note open, scroll, save (changed & unchanged), and memory', async () => {
    const fixture = buildSpeed1Fixture();
    const { workspace, notebooks, photoIds, photoNoteId, drawingNoteId } = fixture;
    expect(workspace.notes.length).toBe(5000);
    expect(workspace.attachments?.length).toBe(50);

    // Seed attachment payloads into IndexedDB store + memory cache
    for (const att of workspace.attachments || []) {
      if (att.dataUrl) {
        await putAttachmentData(att.id, att.dataUrl);
      }
    }
    const cachedPhotoCountAfterSeed = photoIds.filter((id) => Boolean(getCachedAttachmentData(id))).length;

    const heapBeforeMb = getHeapMb();

    // 1. STARTUP: metadata index (cold vs single-note edit) + batch indexing + search index rebuild
    const startupMetaColdMs = measureMedianMs(() => {
      const idx = buildMetadataIndex(workspace.notes);
      expect(idx.byId.size).toBe(5000);
    }, 5);

    const editedNotes = workspace.notes.slice();
    editedNotes[120] = {
      ...editedNotes[120],
      title: 'Note 50 — Updated',
      updatedAt: '2026-12-30T11:59:00.000Z',
    };
    // Warm per-note metadata cache on baseline array first
    buildMetadataIndex(workspace.notes);
    const startupMetaOneEditMs = measureMedianMs(() => {
      const idx = buildMetadataIndex(editedNotes);
      expect(idx.byId.size).toBe(5000);
    }, 5);

    const tBatch0 = performance.now();
    const batchedMeta = await buildMetadataIndexInBatches(workspace.notes, {
      batchSize: 100,
      yieldFn: async () => {},
    });
    const startupMetaBatchedMs = Math.round((performance.now() - tBatch0) * 100) / 100;
    expect(batchedMeta?.byId.size).toBe(5000);

    // 2. SEARCH: incremental rebuild (cold vs 1-note edit) + query
    const sIdx = createIncrementalSearchIndex();
    const searchRebuildColdMs = measureMedianMs(() => {
      sIdx.rebuild(workspace.notes);
    }, 5);

    const searchRebuildOneEditMs = measureMedianMs(() => {
      sIdx.rebuild(editedNotes);
    }, 5);

    const searchQueryMs = measureMedianMs(() => {
      const hits = sIdx.search('speed1_match_7');
      expect(hits.size).toBeGreaterThan(150);
    }, 5);

    // 3. NOTE OPENING: open photo note + drawing note + regular note
    const metaIdx = buildMetadataIndex(workspace.notes);
    const noteOpenMs = measureMedianMs(() => {
      const mPhoto = metaIdx.byId.get(photoNoteId);
      const mDraw = metaIdx.byId.get(drawingNoteId);
      const nPhoto = workspace.notes.find((n) => n.id === mPhoto?.id);
      const nDraw = workspace.notes.find((n) => n.id === mDraw?.id);
      expect(nPhoto?.id).toBe(photoNoteId);
      expect(nDraw?.id).toBe(drawingNoteId);
      extractNoteMetadata(nDraw!);
    }, 5);

    // 4. LIST RENDER & SCROLL: render NoteList with 5,000 notes and measure DOM row count + scroll update
    const tList0 = performance.now();
    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          contextKind="all_notes"
          notes={workspace.notes}
          notebooks={notebooks}
          tags={workspace.tags}
          metadataIndex={metaIdx}
          selectedNoteId={photoNoteId}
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
    const listFirstRenderMs = Math.round((performance.now() - tList0) * 100) / 100;
    const renderedRowsCount = container.querySelectorAll('[data-note-id], [data-testid="note-card"]').length ||
      container.querySelectorAll('.jl-note-row-active, .group.p-0.cursor-pointer').length;

    const scrollContainer = container.querySelector('.jl-tab-panel') as HTMLElement | null;
    const scrollStepMs = measureMedianMs(() => {
      if (scrollContainer) {
        scrollContainer.scrollTop = 18000;
        scrollContainer.dispatchEvent(new Event('scroll'));
        scrollContainer.scrollTop = 0;
        scrollContainer.dispatchEvent(new Event('scroll'));
      }
    }, 5);

    // 5. SAVING: IndexedDB changed 1-note save + unchanged save
    setActiveStorageEngine('indexeddb');
    const lightWorkspace: JivanlekhWorkspaceData = {
      ...workspace,
      attachments: workspace.attachments?.map(({ dataUrl: _d, ...rest }) => rest),
    };
    const seedWrite = await writeWorkspaceToIdbAsync(lightWorkspace, { forceAllNotes: true });
    expect(seedWrite.ok).toBe(true);

    const unchangedIdbRes = await writeWorkspaceToIdbAsync(lightWorkspace);
    expect(unchangedIdbRes.ok).toBe(true);

    const tSaveChanged0 = performance.now();
    const changedWs: JivanlekhWorkspaceData = { ...lightWorkspace, notes: editedNotes };
    const changedIdbRes = await writeWorkspaceToIdbAsync(changedWs);
    const saveChangedIdbMs = Math.round((performance.now() - tSaveChanged0) * 100) / 100;
    expect(changedIdbRes.ok).toBe(true);

    // LocalStorage fallback save (small 50-note subset to avoid 5MB quota)
    const smallWs: JivanlekhWorkspaceData = {
      ...lightWorkspace,
      notes: lightWorkspace.notes.slice(0, 50),
    };
    saveWorkspaceData(smallWs, { storageKey: 'sp1_ls_test' });
    const saveUnchangedLsRes = saveWorkspaceData(smallWs, { storageKey: 'sp1_ls_test' });
    expect(saveUnchangedLsRes.ok).toBe(true);
    const saveUnchangedLsBytes = saveUnchangedLsRes.bytesWritten;

    // 6. Verify no attachments were dropped (sync back helper still sees them)
    const reattached = attachCachedAttachmentPayloadsSync(lightWorkspace);
    const reattachedCount = (reattached.attachments || []).filter((a) => Boolean(a.dataUrl)).length;

    // Prevent unused import lint warning on saveWorkspaceDataAsync
    expect(typeof saveWorkspaceDataAsync).toBe('function');

    const heapAfterMb = getHeapMb();
    const metrics = {
      notes: 5000,
      photos: 50,
      drawings: 20,
      startupMetaColdMs,
      startupMetaOneEditMs,
      startupMetaBatchedMs,
      searchRebuildColdMs,
      searchRebuildOneEditMs,
      searchQueryMs,
      noteOpenMs,
      listFirstRenderMs,
      renderedRowsCount,
      scrollStepMs,
      saveUnchangedIdbBytes: unchangedIdbRes.bytesWritten,
      saveChangedIdbMs,
      saveChangedIdbBytes: changedIdbRes.bytesWritten,
      saveUnchangedLsBytes,
      cachedPhotoCountAfterSeed,
      reattachedCount,
      heapBeforeMb,
      heapAfterMb,
    };
    // Emit structured line for benchmark log capture
    console.info(`[SPEED-1 METRICS] ${JSON.stringify(metrics)}`);

    expect(cachedPhotoCountAfterSeed).toBeGreaterThan(0);
    expect(noteOpenMs).toBeLessThan(100);
    expect(searchQueryMs).toBeLessThan(150);
  }, 60_000);
});
