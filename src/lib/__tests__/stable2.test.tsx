// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsView } from '../../components/SettingsView';
import {
  inspectWorkspaceBackupFile,
  serializeWorkspaceBackupManifest,
} from '../backupExportImport';
import { parseImportFilesForProvider } from '../notesImporter';
import {
  createInitialWorkspaceData,
  getActiveStorageEngine,
  getLatestWorkspaceRecoveryIdb,
  loadBackupRules,
  loadProviderStates,
  loadSyncRules,
  loadWorkspaceDataAsync,
  readWorkspaceRawFromIdb,
  resetWorkspaceSerializeCache,
  saveWorkspaceData,
  saveWorkspaceDataAsync,
  startFreshWorkspaceAsync,
  WORKSPACE_STORAGE_KEY,
} from '../storage';
import {
  resetStorageFailureDedupeForTests,
  subscribeStorageFailures,
} from '../storageErrors';
import { mergeBackupIntoWorkspace } from '../syncMerge';
import { BUILT_IN_LIGHT_THEMES } from '../themePresets';
import {
  attachAutosaveLifecycleListeners,
  createWorkspaceAutosaveController,
} from '../workspaceAutosave';
import {
  PENDING_CLOSE_DELTA_KEY,
  requestPersistentStorage,
  resetWorkspaceIdbForTests,
  WORKSPACE_IDB_META_STORE,
  WORKSPACE_IDB_NAME,
  WORKSPACE_IDB_NOTES_STORE,
} from '../workspaceIdb';
import type { JivanlekhWorkspaceData, NoteItem } from '../../types/jivanlekh';

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: query.includes('min-width: 768px'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

async function deleteWorkspaceDatabase(): Promise<void> {
  resetWorkspaceIdbForTests();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(WORKSPACE_IDB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

function makeFile(content: string, name: string, type = 'text/plain'): File {
  const bytes = new TextEncoder().encode(content);
  const f = new File([bytes], name, { type });
  if (typeof f.text !== 'function') {
    Object.defineProperty(f, 'text', {
      value: async () => content,
    });
  }
  if (typeof f.arrayBuffer !== 'function') {
    Object.defineProperty(f, 'arrayBuffer', {
      value: async () => bytes.buffer.slice(0),
    });
  }
  return f;
}

describe('STABLE-2 — IndexedDB workspace migration, safety, and scale', () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  beforeEach(async () => {
    vi.restoreAllMocks();
    localStorage.clear();
    resetStorageFailureDedupeForTests();
    resetWorkspaceSerializeCache();
    await deleteWorkspaceDatabase();
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    vi.restoreAllMocks();
    localStorage.clear();
    resetWorkspaceSerializeCache();
    await deleteWorkspaceDatabase();
  });

  it('1. automatically migrates legacy localStorage workspace to IndexedDB, verifies counts and content, and deletes legacy key only after completion', async () => {
    const seed = createInitialWorkspaceData();
    seed.settings = {
      ...seed.settings,
      theme: 'dark',
      themePresetId: 'dark-default',
      editorFontSize: 18,
    };
    seed.notes.push({
      id: 'note_hindi_locked_mig',
      title: 'हिन्दी सुरक्षित नोट',
      content: 'यह निजी सामग्री है — 29-12-2026',
      notebookId: 'nb_journal',
      tags: ['privacy'],
      pinned: true,
      favorite: true,
      locked: true,
      color: 'blue',
      createdAt: '2026-12-29T08:00:00.000Z',
      updatedAt: '2026-12-29T09:00:00.000Z',
      deletedAt: null,
    });
    // Write sealed legacy data directly to localStorage
    const legacySave = saveWorkspaceData(seed, { storageKey: WORKSPACE_STORAGE_KEY });
    expect(legacySave.ok).toBe(true);
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).not.toBeNull();
    resetWorkspaceSerializeCache();

    const loaded = await loadWorkspaceDataAsync();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    expect(loaded.storageEngine).toBe('indexeddb');
    expect(getActiveStorageEngine()).toBe('indexeddb');
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBeNull();
    expect(loaded.data.notes.length).toBe(seed.notes.length);
    expect(loaded.data.notebooks.length).toBe(seed.notebooks.length);
    expect(loaded.data.tags.length).toBe(seed.tags.length);
    expect(loaded.data.settings.editorFontSize).toBe(18);
    expect(loaded.data.settings.theme).toBe('dark');

    const hindiNote = loaded.data.notes.find((n) => n.id === 'note_hindi_locked_mig');
    expect(hindiNote?.title).toBe('हिन्दी सुरक्षित नोट');
    expect(hindiNote?.content).toBe('यह निजी सामग्री है — 29-12-2026');
    expect(hindiNote?.locked).toBe(true);

    const rawIdb = await readWorkspaceRawFromIdb();
    expect(rawIdb.migration?.status).toBe('completed');
    expect(rawIdb.notes.length).toBe(seed.notes.length);
    for (const sealed of rawIdb.notes) {
      expect(sealed.encryptedPayload?.alg).toBe('XCHACHA20-POLY1305');
      expect(sealed.content).toBe('');
    }

    // Subsequent reload reads cleanly from IndexedDB
    resetWorkspaceSerializeCache();
    const reloaded = await loadWorkspaceDataAsync();
    expect(reloaded.ok).toBe(true);
    if (!reloaded.ok) return;
    expect(reloaded.storageEngine).toBe('indexeddb');
    expect(reloaded.data.notes.length).toBe(seed.notes.length);
    expect(reloaded.data.notes.find((n) => n.id === 'note_hindi_locked_mig')?.content).toBe(
      'यह निजी सामग्री है — 29-12-2026'
    );
  });

  it('2. recovers cleanly from interrupted migration without losing or deleting legacy localStorage data', async () => {
    const seed = createInitialWorkspaceData();
    seed.notes.push({
      id: 'note_interrupt_guard',
      title: 'Interrupt Safe Note',
      content: 'Must survive interrupted migration on 29-12-2026',
      notebookId: 'nb_general',
      tags: ['sync'],
      pinned: false,
      favorite: false,
      color: null,
      createdAt: '2026-12-29T08:00:00.000Z',
      updatedAt: '2026-12-29T08:30:00.000Z',
      deletedAt: null,
    });
    expect(saveWorkspaceData(seed, { storageKey: WORKSPACE_STORAGE_KEY }).ok).toBe(true);
    const originalRaw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    expect(originalRaw).not.toBeNull();
    resetWorkspaceSerializeCache();

    // Interrupt immediately after marking migration in_progress
    const interrupted1 = await loadWorkspaceDataAsync({
      __testInterruptAfterStage: 'in_progress',
    });
    expect(interrupted1.ok).toBe(true);
    if (interrupted1.ok) {
      expect(interrupted1.storageEngine).toBe('localStorage');
      expect(interrupted1.migrationFailed).toBe(true);
      expect(interrupted1.migrationNotice).toMatch(/interrupted/i);
    }
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe(originalRaw);

    // Interrupt after writing IDB stores but before marking migration completed
    const interrupted2 = await loadWorkspaceDataAsync({
      __testInterruptAfterStage: 'before_complete',
    });
    expect(interrupted2.ok).toBe(true);
    if (interrupted2.ok) {
      expect(interrupted2.storageEngine).toBe('localStorage');
      expect(interrupted2.migrationFailed).toBe(true);
    }
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe(originalRaw);

    // Next normal boot resumes and finishes verified migration cleanly
    resetWorkspaceSerializeCache();
    const completed = await loadWorkspaceDataAsync();
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;
    expect(completed.storageEngine).toBe('indexeddb');
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBeNull();
    expect(completed.data.notes.length).toBe(seed.notes.length);
    expect(
      completed.data.notes.find((n) => n.id === 'note_interrupt_guard')?.content
    ).toBe('Must survive interrupted migration on 29-12-2026');
  });

  it('3. keeps localStorage active and alerts user if verification fails or IndexedDB cannot open', async () => {
    const seed = createInitialWorkspaceData();
    expect(saveWorkspaceData(seed, { storageKey: WORKSPACE_STORAGE_KEY }).ok).toBe(true);
    const originalRaw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    const failureEvents: Array<{ label: string; message: string }> = [];
    const unsub = subscribeStorageFailures((f) => {
      failureEvents.push({ label: f.label, message: f.message });
    });

    try {
      // (a) Read-back verification mismatch aborts migration and keeps legacy store
      const mismatchRes = await loadWorkspaceDataAsync({
        __testForceVerificationMismatch: true,
      });
      expect(mismatchRes.ok).toBe(true);
      if (mismatchRes.ok) {
        expect(mismatchRes.storageEngine).toBe('localStorage');
        expect(mismatchRes.migrationFailed).toBe(true);
        expect(mismatchRes.migrationNotice).toMatch(/localStorage/i);
      }
      expect(getActiveStorageEngine()).toBe('localStorage');
      expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe(originalRaw);
      expect(failureEvents.some((e) => e.label === 'IndexedDB Migration')).toBe(true);

      // (b) IDB open error keeps using localStorage and notifies user
      resetStorageFailureDedupeForTests();
      resetWorkspaceIdbForTests();
      const openSpy = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
        throw new Error('Blocked by private browsing');
      });
      const openFailRes = await loadWorkspaceDataAsync();
      openSpy.mockRestore();
      expect(openFailRes.ok).toBe(true);
      if (openFailRes.ok) {
        expect(openFailRes.storageEngine).toBe('localStorage');
        expect(openFailRes.migrationFailed).toBe(true);
      }
      expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe(originalRaw);
    } finally {
      unsub();
    }
  });

  it('4. handles full storage (QuotaExceededError) during migration and active IDB writes without corrupting saved notes', async () => {
    const seed = createInitialWorkspaceData();
    seed.notes.push({
      id: 'note_quota_safe',
      title: 'Safe Existing Note',
      content: 'Original safe body before quota error',
      notebookId: 'nb_general',
      tags: [],
      pinned: false,
      favorite: false,
      color: null,
      createdAt: '2026-12-29T08:00:00.000Z',
      updatedAt: '2026-12-29T08:15:00.000Z',
      deletedAt: null,
    });
    expect(saveWorkspaceData(seed, { storageKey: WORKSPACE_STORAGE_KEY }).ok).toBe(true);
    const originalRaw = localStorage.getItem(WORKSPACE_STORAGE_KEY);

    const quotaEvents: Array<{ quotaExceeded: boolean; label: string }> = [];
    const unsub = subscribeStorageFailures((f) => {
      quotaEvents.push({ quotaExceeded: Boolean(f.quotaExceeded), label: f.label });
    });

    try {
      // (a) Simulate QuotaExceededError during migration IDB write
      const putSpy = vi
        .spyOn(IDBObjectStore.prototype, 'put')
        .mockImplementation(function (this: IDBObjectStore, value: unknown) {
          if (this.name === WORKSPACE_IDB_NOTES_STORE) {
            throw new DOMException('Quota exceeded', 'QuotaExceededError');
          }
          return IDBObjectStore.prototype.put.call(this, value);
        });
      // Prevent recursion by mocking on the native descriptor cleanly
      putSpy.mockRestore();

      const origPut = IDBObjectStore.prototype.put;
      const quotaPutSpy = vi
        .spyOn(IDBObjectStore.prototype, 'put')
        .mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
          if (this.name === WORKSPACE_IDB_NOTES_STORE) {
            throw new DOMException('Disk space exhausted', 'QuotaExceededError');
          }
          return origPut.call(this, value, key);
        });

      const migQuotaRes = await loadWorkspaceDataAsync();
      quotaPutSpy.mockRestore();

      expect(migQuotaRes.ok).toBe(true);
      if (migQuotaRes.ok) {
        expect(migQuotaRes.storageEngine).toBe('localStorage');
        expect(migQuotaRes.migrationFailed).toBe(true);
      }
      expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe(originalRaw);
      expect(quotaEvents.some((e) => e.quotaExceeded)).toBe(true);

      // (b) Now complete migration cleanly, then simulate QuotaExceededError on a new edit
      await deleteWorkspaceDatabase();
      resetStorageFailureDedupeForTests();
      const migOk = await loadWorkspaceDataAsync();
      expect(migOk.ok).toBe(true);
      if (!migOk.ok) return;
      expect(migOk.storageEngine).toBe('indexeddb');

      const edited: JivanlekhWorkspaceData = {
        ...migOk.data,
        notes: migOk.data.notes.map((n) =>
          n.id === 'note_quota_safe'
            ? { ...n, content: 'Edited body that hits full storage' }
            : n
        ),
      };

      const failPutSpy = vi
        .spyOn(IDBObjectStore.prototype, 'put')
        .mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
          if (this.name === WORKSPACE_IDB_NOTES_STORE || this.name === WORKSPACE_IDB_META_STORE) {
            throw new DOMException('IndexedDB quota exceeded', 'QuotaExceededError');
          }
          return origPut.call(this, value, key);
        });

      const writeFail = await saveWorkspaceDataAsync(edited);
      failPutSpy.mockRestore();

      expect(writeFail.ok).toBe(false);
      expect(writeFail.quotaExceeded).toBe(true);

      // Reload IDB and verify existing note body was NOT lost or corrupted
      resetWorkspaceSerializeCache();
      const afterQuota = await loadWorkspaceDataAsync();
      expect(afterQuota.ok).toBe(true);
      if (!afterQuota.ok) return;
      expect(
        afterQuota.data.notes.find((n) => n.id === 'note_quota_safe')?.content
      ).toBe('Original safe body before quota error');
    } finally {
      unsub();
    }
  });

  it(
    '5. handles 5,000 notes and > 20 MB of UTF-8 text in IndexedDB plus fast incremental updates',
    async () => {
      const boot = await loadWorkspaceDataAsync();
      expect(boot.ok).toBe(true);
      if (!boot.ok) return;

      // 5,000 notes x ~4,400 UTF-8 bytes = ~22 MB of plain note text (> 20 MB threshold)
      const fillerChunk =
        'JivanLekh 29-12-2026 IndexedDB scale verification — हिन्दी और English text block. '.repeat(
          48
        ); // ~4.4 KB
      const baseTs = '2026-12-29T06:00:00.000Z';
      const massiveNotes: NoteItem[] = new Array(5000);
      let totalTextBytes = 0;
      const encoder = new TextEncoder();

      for (let i = 0; i < 5000; i++) {
        const content = `Note #${i}\n${fillerChunk}`;
        totalTextBytes += encoder.encode(content).length;
        massiveNotes[i] = {
          id: `note_scale_${i}`,
          title: `Scale Note ${i}`,
          content,
          notebookId: i % 2 === 0 ? 'nb_journal' : 'nb_general',
          tags: i % 10 === 0 ? ['sync'] : [],
          pinned: i === 0,
          favorite: i === 4999,
          color: null,
          createdAt: baseTs,
          updatedAt: baseTs,
          deletedAt: null,
        };
      }
      expect(totalTextBytes).toBeGreaterThan(20 * 1024 * 1024);

      const bigWorkspace: JivanlekhWorkspaceData = {
        ...boot.data,
        notes: massiveNotes,
      };

      const saveRes = await saveWorkspaceDataAsync(bigWorkspace, {
        forceAllNotes: true,
        verifyFullContent: false,
      });
      expect(saveRes.ok).toBe(true);
      expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBeNull();

      // Incremental single-note edit should only write the 1 dirty note, not all 22+ MB
      const updatedOne: JivanlekhWorkspaceData = {
        ...bigWorkspace,
        notes: bigWorkspace.notes.map((n, idx) =>
          idx === 2500
            ? { ...n, title: 'Updated Middle Scale Note', updatedAt: '2026-12-29T10:00:00.000Z' }
            : n
        ),
      };
      const incRes = await saveWorkspaceDataAsync(updatedOne);
      expect(incRes.ok).toBe(true);
      expect(incRes.bytesWritten).toBeLessThan(200_000);

      // Clear all in-memory caches and reload 5,000 notes (> 20 MB) cleanly from IndexedDB
      resetWorkspaceSerializeCache();
      const reloaded = await loadWorkspaceDataAsync();
      expect(reloaded.ok).toBe(true);
      if (!reloaded.ok) return;

      expect(reloaded.storageEngine).toBe('indexeddb');
      expect(reloaded.data.notes.length).toBe(5000);
      let reloadedBytes = 0;
      for (const n of reloaded.data.notes) {
        reloadedBytes += encoder.encode(n.content).length;
      }
      expect(reloadedBytes).toBeGreaterThan(20 * 1024 * 1024);
      expect(reloaded.data.notes[0].id).toBe('note_scale_0');
      expect(reloaded.data.notes[2500].title).toBe('Updated Middle Scale Note');
      expect(reloaded.data.notes[4999].favorite).toBe(true);
    },
    30_000
  );

  it('6. preserves edits across tab close/background via lifecycle flush and pending close-delta recovery', async () => {
    const boot = await loadWorkspaceDataAsync();
    expect(boot.ok).toBe(true);
    if (!boot.ok) return;

    const controller = createWorkspaceAutosaveController({
      debounceMs: 600,
      maxWaitMs: 3000,
      saveFn: (d, flushOpts) =>
        saveWorkspaceData(d, { spoolForClose: flushOpts?.spoolForClose }),
    });
    const detach = attachAutosaveLifecycleListeners(controller);

    const editedWorkspace: JivanlekhWorkspaceData = {
      ...boot.data,
      notes: [
        {
          id: 'note_close_safety',
          title: 'Last Second Note',
          content: 'Written right before tab closed on 29-12-2026',
          notebookId: 'nb_general',
          tags: ['mobile'],
          pinned: false,
          favorite: false,
          color: null,
          createdAt: '2026-12-29T09:00:00.000Z',
          updatedAt: '2026-12-29T09:59:00.000Z',
          deletedAt: null,
        },
        ...boot.data.notes,
      ],
    };

    // Simulate closing tab right after queueing an unsaved edit:
    // keep cachedDb write from completing by aborting tx or re-injecting close spool, OR normal pagehide flush
    controller.schedule(editedWorkspace);
    window.dispatchEvent(new Event('pagehide'));

    // Also explicitly test pending-close-delta recovery: overwrite IDB back to old note count while spool exists
    await new Promise((r) => setTimeout(r, 40));
    const afterNormalFlush = await loadWorkspaceDataAsync();
    expect(afterNormalFlush.ok).toBe(true);
    if (afterNormalFlush.ok) {
      expect(
        afterNormalFlush.data.notes.some((n) => n.id === 'note_close_safety')
      ).toBe(true);
    }

    // Now simulate tab dying AFTER spool was written to localStorage BEFORE IDB tx finished
    const crashNote: NoteItem = {
      id: 'note_crashed_mid_close',
      title: 'Recovered From Close Spool',
      content: 'Spool delta rescued this note cleanly',
      notebookId: 'nb_general',
      tags: [],
      pinned: false,
      favorite: false,
      color: null,
      createdAt: '2026-12-29T10:00:00.000Z',
      updatedAt: '2026-12-29T10:05:00.000Z',
      deletedAt: null,
    };
    const rawCurrent = await readWorkspaceRawFromIdb();
    expect(rawCurrent.meta).toBeDefined();
    localStorage.setItem(
      PENDING_CLOSE_DELTA_KEY,
      JSON.stringify({
        v: 1,
        savedAtMs: Date.now(),
        metaRecord: {
          ...rawCurrent.meta!,
          noteOrder: [crashNote.id, ...(rawCurrent.meta!.noteOrder ?? [])],
          updatedAt: Date.now(),
        },
        dirtyNotes: [crashNote],
        deletedIds: [],
      })
    );
    detach();
    controller.dispose();

    resetWorkspaceSerializeCache();
    const recoveredLoad = await loadWorkspaceDataAsync();
    expect(recoveredLoad.ok).toBe(true);
    if (!recoveredLoad.ok) return;
    expect(localStorage.getItem(PENDING_CLOSE_DELTA_KEY)).toBeNull();
    expect(
      recoveredLoad.data.notes.find((n) => n.id === 'note_crashed_mid_close')?.content
    ).toBe('Spool delta rescued this note cleanly');
  });

  it('7. keeps IDB recovery slots, backup/restore, import, and sync merge working', async () => {
    const boot = await loadWorkspaceDataAsync();
    expect(boot.ok).toBe(true);
    if (!boot.ok) return;

    // Seed an extra note & take a full backup manifest
    const sourceWs: JivanlekhWorkspaceData = {
      ...boot.data,
      notes: [
        {
          id: 'note_backup_target',
          title: 'Backup Target Note',
          content: 'Full backup Hindi पाठ + English text 29-12-2026',
          notebookId: 'nb_journal',
          tags: ['privacy'],
          pinned: true,
          favorite: false,
          color: 'green',
          createdAt: '2026-12-29T07:00:00.000Z',
          updatedAt: '2026-12-29T07:30:00.000Z',
          deletedAt: null,
        },
        ...boot.data.notes,
      ],
    };
    expect((await saveWorkspaceDataAsync(sourceWs)).ok).toBe(true);

    const serialized = serializeWorkspaceBackupManifest(sourceWs);
    const inspected = await inspectWorkspaceBackupFile(serialized.plaintextJson);
    expect(inspected.workspace.notes.length).toBe(sourceWs.notes.length);

    // Clear workspace fresh and restore backup into IDB without losing newer local notes
    await startFreshWorkspaceAsync();
    const freshLoaded = await loadWorkspaceDataAsync();
    expect(freshLoaded.ok).toBe(true);
    if (!freshLoaded.ok) return;

    // Create a newer local version of the same note ID — sync/restore LWW must preserve newer timestamp
    const newerLocalNote: NoteItem = {
      ...sourceWs.notes[0],
      content: 'Newer local edit 29-12-2026 — must NOT be overwritten',
      updatedAt: '2026-12-29T12:00:00.000Z',
    };
    const mergedWs = mergeBackupIntoWorkspace(
      { ...freshLoaded.data, notes: [newerLocalNote, ...freshLoaded.data.notes] },
      inspected.workspace
    );
    expect(
      mergedWs.notes.find((n) => n.id === 'note_backup_target')?.content
    ).toBe('Newer local edit 29-12-2026 — must NOT be overwritten');

    // Also test Markdown import saves cleanly into IDB
    const imported = await parseImportFilesForProvider('markdown', [
      makeFile('# Imported Note\n\nनमस्ते from IDB', 'imported.md', 'text/markdown'),
    ]);
    expect(imported.notes.length).toBe(1);
    const withImport: JivanlekhWorkspaceData = {
      ...mergedWs,
      notes: [
        {
          id: 'note_imported_idb',
          title: imported.notes[0].title,
          content: imported.notes[0].content,
          notebookId: 'nb_general',
          tags: [],
          pinned: false,
          favorite: false,
          color: null,
          createdAt: '2026-12-29T12:10:00.000Z',
          updatedAt: '2026-12-29T12:10:00.000Z',
          deletedAt: null,
        },
        ...mergedWs.notes,
      ],
    };
    expect((await saveWorkspaceDataAsync(withImport)).ok).toBe(true);
    resetWorkspaceSerializeCache();
    const afterImportReload = await loadWorkspaceDataAsync();
    expect(afterImportReload.ok).toBe(true);
    if (!afterImportReload.ok) return;
    expect(
      afterImportReload.data.notes.find((n) => n.id === 'note_imported_idb')?.content
    ).toContain('नमस्ते from IDB');

    // Test IDB recovery slot creation when IDB meta payload becomes structurally invalid
    const rawIdb = await readWorkspaceRawFromIdb();
    const openedReq = indexedDB.open(WORKSPACE_IDB_NAME);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      openedReq.onsuccess = () => resolve(openedReq.result);
      openedReq.onerror = () => reject(openedReq.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(WORKSPACE_IDB_META_STORE, 'readwrite');
      tx.objectStore(WORKSPACE_IDB_META_STORE).put({
        ...rawIdb.meta!,
        notebooks: 'CORRUPTED_NOT_ARRAY',
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    resetWorkspaceIdbForTests();

    const corruptLoad = await loadWorkspaceDataAsync();
    expect(corruptLoad.ok).toBe(false);
    if (!corruptLoad.ok) {
      expect(corruptLoad.recoveryKey).toMatch(/^idb_recovery_/);
      expect(corruptLoad.rawData).toContain('CORRUPTED_NOT_ARRAY');
    }
    const idbRec = await getLatestWorkspaceRecoveryIdb();
    expect(idbRec?.rawData).toContain('CORRUPTED_NOT_ARRAY');
  });

  it('8. requests persistent storage and displays persistence status plus space used in Settings', async () => {
    let persistedValue = false;
    const persistSpy = vi.fn(async () => {
      persistedValue = true;
      return true;
    });
    const persistedSpy = vi.fn(async () => persistedValue);
    const estimateSpy = vi.fn(async () => ({
      usage: 512 * 1024,
      quota: 500 * 1024 * 1024,
    }));

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        persisted: persistedSpy,
        persist: persistSpy,
        estimate: estimateSpy,
      },
    });

    // Check Not granted -> Allow -> Granted via SettingsView UI
    const loaded = await loadWorkspaceDataAsync();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    container = document.createElement('div');
    document.body.appendChild(container);

    await act(async () => {
      root = createRoot(container!);
      root.render(
        <SettingsView
          workspace={loaded.data}
          settings={loaded.data.settings}
          activePalette={BUILT_IN_LIGHT_THEMES[0]}
          syncRules={loadSyncRules()}
          backupRules={loadBackupRules()}
          providers={loadProviderStates()}
          activeSubSection="backup_sync"
          onChangeSubSection={() => {}}
          onUpdateSettings={() => {}}
          onSelectThemePalette={() => {}}
          onOpenSyncBackupHub={() => {}}
          onOpenSyncRules={() => {}}
          onOpenBackupRules={() => {}}
          onBackupLocalNow={() => {}}
          onImportWorkspace={async () => ({})}
          onImportMarkdownFiles={() => ({ added: 0, errors: [] })}
          onImportParsedNotes={async () => ({
            ok: true,
            notesCount: 0,
            notebooksCreated: 0,
            tagsCreated: 0,
          })}
          onUndoImportBatch={async () => ({ ok: true, undoneCount: 0 })}
          onLockAppNow={() => {}}
        />
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });

    const spaceUsedEl = container.querySelector('[data-testid="storage-space-used"]');
    expect(spaceUsedEl?.textContent).toMatch(/512(\.0)? KB|500(\.00)? MB/);

    const statusBefore = container.querySelector(
      '[data-testid="persistent-storage-status"]'
    );
    expect(statusBefore?.textContent?.trim()).toBe('Not granted');

    const allowBtn = container.querySelector(
      '[data-testid="request-persistent-storage-btn"]'
    ) as HTMLButtonElement | null;
    expect(allowBtn).not.toBeNull();

    await act(async () => {
      allowBtn!.click();
      await new Promise((r) => setTimeout(r, 40));
    });

    expect(persistSpy).toHaveBeenCalledTimes(1);
    expect(
      container
        .querySelector('[data-testid="persistent-storage-status"]')
        ?.textContent?.trim()
    ).toBe('Granted');

    // Direct helper check for unsupported environment
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: undefined,
    });
    expect(await requestPersistentStorage()).toBe('unsupported');
  });
});
