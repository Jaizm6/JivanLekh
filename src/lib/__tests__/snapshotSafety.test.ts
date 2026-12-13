import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BackupSnapshotRecord,
  JivanlekhWorkspaceData,
  NoteItem,
} from '../../types/jivanlekh';
import {
  createPreImportSafetySnapshot,
  extractWorkspaceFromSafetySnapshot,
  listBackupSnapshotsForDestination,
  listSafetySnapshots,
  migrateLegacySnapshotsToStore,
  SAFETY_SNAPSHOTS_KEY,
  saveRotatingSnapshotsUnlocked,
  waitForLegacySnapshotMigration,
  withSnapshotListLock,
} from '../providerCatalog';
import {
  IndexedDbSnapshotStore,
  setSnapshotIdbTimeoutMs,
  setSnapshotStore,
  SNAPSHOT_IDB_TIMEOUT_MS,
  type SnapshotContentPayload,
  type SnapshotStore,
} from '../snapshotStore';

const SNAPSHOTS_MIGRATED_FLAG_KEY = 'jivanlekh_snapshots_migrated_v1';
const LOCAL_DEVICE_SNAPSHOTS_KEY = 'jivanlekh_snapshots_v1_local_device';
const GDRIVE_SNAPSHOTS_KEY = 'jivanlekh_snapshots_v1_gdrive';

function makeNote(
  id: string,
  title: string,
  content: string,
  tags: string[] = [],
  deletedAt: string | null = null
): NoteItem {
  const now = new Date('2025-05-01T10:00:00.000Z').toISOString();
  return {
    id,
    title,
    content,
    notebookId: null,
    tags,
    pinned: false,
    createdAt: now,
    updatedAt: now,
    deletedAt,
  };
}

function makeWorkspace(notes: NoteItem[]): JivanlekhWorkspaceData {
  return {
    schemaVersion: 1,
    notes,
    notebooks: [],
    workspaces: [],
    tags: [],
    shortcuts: [],
    attachments: [],
    reminders: [],
    settings: {
      id: 'settings_default',
      theme: 'light',
      autoPurgeDays: 30,
      updatedAt: new Date('2025-05-01T10:00:00.000Z').toISOString(),
    },
    conflicts: [],
  };
}

function deleteSnapshotDatabase(): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase('jivanlekh_snapshots_db_v1');
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

describe('snapshot sealing, migration, lock, rotation, and timeout', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    setSnapshotIdbTimeoutMs(SNAPSHOT_IDB_TIMEOUT_MS);
    setSnapshotStore(new IndexedDbSnapshotStore());
    await deleteSnapshotDatabase();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    setSnapshotIdbTimeoutMs(SNAPSHOT_IDB_TIMEOUT_MS);
    setSnapshotStore(new IndexedDbSnapshotStore());
  });

  it('1. safety round trip: seals all notes at rest and restores exact title, content, and tags', async () => {
    const longContent = Array.from(
      { length: 40 },
      (_, idx) => `Paragraph ${idx + 1}: sensitive private journal entry line with detail alpha-zeta.`
    ).join('\n');

    const emptyNote = makeNote('note_empty', '', '', []);
    const taggedNote = makeNote(
      'note_tagged',
      'Secret Project Roadmap',
      'Confidential milestone notes and launch checklist.',
      ['work', 'secret-tag', 'roadmap']
    );
    const longNote = makeNote(
      'note_long',
      'Long Confidential Journal',
      longContent,
      ['journal']
    );

    const workspace = makeWorkspace([emptyNote, taggedNote, longNote]);

    const created = await createPreImportSafetySnapshot(workspace);
    expect(created.ok).toBe(true);
    expect(created.blocked).toBeUndefined();

    const safetyList = listSafetySnapshots();
    expect(safetyList).toHaveLength(1);
    const snap = safetyList[0];

    const store = new IndexedDbSnapshotStore();
    const rawStored = await store.get(snap.id);
    expect(rawStored).not.toBeNull();
    expect(typeof rawStored?.payloadJson).toBe('string');

    const rawString = rawStored!.payloadJson!;
    expect(rawString).not.toContain('Secret Project Roadmap');
    expect(rawString).not.toContain('Confidential milestone notes');
    expect(rawString).not.toContain('Long Confidential Journal');
    expect(rawString).not.toContain('sensitive private journal entry');
    expect(rawString).not.toContain('secret-tag');

    // Restore through the exact function RestoreSnapshotModal uses
    const restored = await extractWorkspaceFromSafetySnapshot(snap);
    expect(restored.notes).toHaveLength(3);

    const restoredById = new Map(restored.notes.map((n) => [n.id, n]));
    expect(restoredById.get('note_empty')?.title).toBe('');
    expect(restoredById.get('note_empty')?.content).toBe('');
    expect(restoredById.get('note_empty')?.tags).toEqual([]);

    expect(restoredById.get('note_tagged')?.title).toBe('Secret Project Roadmap');
    expect(restoredById.get('note_tagged')?.content).toBe(
      'Confidential milestone notes and launch checklist.'
    );
    expect(restoredById.get('note_tagged')?.tags).toEqual([
      'work',
      'secret-tag',
      'roadmap',
    ]);

    expect(restoredById.get('note_long')?.title).toBe('Long Confidential Journal');
    expect(restoredById.get('note_long')?.content).toBe(longContent);
    expect(restoredById.get('note_long')?.tags).toEqual(['journal']);
  });

  it('2. legacy migration: migrates no-id records, counts null entries, re-seals plaintext safety_* records, and aborts cleanly on failure', async () => {
    const regularPayloadJson = JSON.stringify(
      {
        format: 'jivanlekh-backup-v2',
        version: 2,
        createdAt: '2025-01-10T08:00:00.000Z',
        destinationId: 'local_device',
        algorithm: 'NONE',
        itemCounts: { notes: 1, notebooks: 0, tags: 0, attachments: 0, workspaces: 0 },
        workspace: makeWorkspace([
          makeNote('reg_n1', 'Regular Backup Note', 'Should stay exact regular payload'),
        ]),
      },
      null,
      2
    );

    const legacySafetyPayloadJson = JSON.stringify(
      {
        format: 'jivanlekh-backup-v2',
        version: 2,
        createdAt: '2025-01-11T09:00:00.000Z',
        destinationId: 'local_device',
        algorithm: 'NONE',
        itemCounts: { notes: 2, notebooks: 0, tags: 0, attachments: 0, workspaces: 0 },
        workspace: makeWorkspace([
          makeNote('safe_n1', 'Legacy Plaintext Safety Title', 'Unsealed safety body text', ['private']),
          makeNote(
            'safe_n2_deleted',
            'Deleted Legacy Title',
            'Deleted body',
            [],
            '2025-01-11T08:00:00.000Z'
          ),
        ]),
      },
      null,
      2
    );

    const noIdRecord: Record<string, unknown> = {
      destinationId: 'local_device',
      filename: 'Jivanlekh-backup-2025-01-10-0800.json',
      createdAt: '2025-01-10T08:00:00.000Z',
      contentHash: 'hash_noid',
      encrypted: false,
      itemCount: 1,
      sizeBytes: regularPayloadJson.length,
      payloadJson: regularPayloadJson,
    };

    const legacySafetyRecord: BackupSnapshotRecord = {
      id: 'safety_1736586000000_legacy1',
      destinationId: 'local_device',
      filename: 'Jivanlekh-safety-before-import-2025-01-11-0900.json',
      createdAt: '2025-01-11T09:00:00.000Z',
      contentHash: 'hash_safety',
      encrypted: false,
      itemCount: 2,
      sizeBytes: legacySafetyPayloadJson.length,
      payloadJson: legacySafetyPayloadJson,
    };

    const seededLocalList = [noIdRecord, null, legacySafetyRecord];

    // Failure case first: make store.put throw for one record and assert localStorage is byte-for-byte unchanged
    const rawSeed = JSON.stringify(seededLocalList);
    localStorage.setItem(LOCAL_DEVICE_SNAPSHOTS_KEY, rawSeed);

    const backingStore = new IndexedDbSnapshotStore();
    const throwingStore: SnapshotStore = {
      isAvailable: () => backingStore.isAvailable(),
      get: (id) => backingStore.get(id),
      delete: (id) => backingStore.delete(id),
      async put(id, content) {
        if (id === legacySafetyRecord.id) {
          throw new Error('Simulated IndexedDB write error');
        }
        return backingStore.put(id, content);
      },
    };
    setSnapshotStore(throwingStore);

    await migrateLegacySnapshotsToStore();

    expect(localStorage.getItem(LOCAL_DEVICE_SNAPSHOTS_KEY)).toBe(rawSeed);
    expect(localStorage.getItem(SAFETY_SNAPSHOTS_KEY)).toBeNull();
    expect(localStorage.getItem(SNAPSHOTS_MIGRATED_FLAG_KEY)).toBeNull();

    // Success case with real IndexedDB store
    setSnapshotStore(backingStore);
    const result = await migrateLegacySnapshotsToStore();
    expect(result.droppedMalformedCount).toBe(1);

    // Regular backup list: null dropped, safety_* moved out, no-id assigned legacy_* id & inline payload stripped
    const migratedLocalList = listBackupSnapshotsForDestination('local_device');
    expect(migratedLocalList).toHaveLength(1);
    const migratedRegular = migratedLocalList[0];
    expect(migratedRegular.id.startsWith('legacy_local_device_')).toBe(true);
    expect(migratedRegular.payloadJson).toBeUndefined();

    // Regular backup payload in IndexedDB equals original exactly (never touched/re-sealed)
    const regularStored = await backingStore.get(migratedRegular.id);
    expect(regularStored?.payloadJson).toBe(regularPayloadJson);

    // Safety record moved to jivanlekh_safety_snapshots_v1 and re-sealed at rest
    const safetyList = listSafetySnapshots();
    expect(safetyList).toHaveLength(1);
    expect(safetyList[0].id).toBe(legacySafetyRecord.id);

    const resealedStored = await backingStore.get(legacySafetyRecord.id);
    expect(resealedStored?.payloadJson).toBeDefined();
    expect(resealedStored!.payloadJson!).not.toContain('Legacy Plaintext Safety Title');
    expect(resealedStored!.payloadJson!).not.toContain('Unsealed safety body text');
    expect(resealedStored!.payloadJson!).not.toContain('Deleted Legacy Title');

    const restoredSafety = await extractWorkspaceFromSafetySnapshot(safetyList[0]);
    expect(restoredSafety.notes.filter((n) => !n.deletedAt)).toHaveLength(1);
    expect(restoredSafety.notes.find((n) => n.id === 'safe_n1')?.title).toBe(
      'Legacy Plaintext Safety Title'
    );
    expect(restoredSafety.notes.find((n) => n.id === 'safe_n1')?.content).toBe(
      'Unsealed safety body text'
    );

    const migratedFlagRaw = localStorage.getItem(SNAPSHOTS_MIGRATED_FLAG_KEY);
    expect(migratedFlagRaw).not.toBeNull();
    expect(JSON.parse(migratedFlagRaw!).local_device).toBe(true);

    // Re-running migration skips already-sealed safety payloads and regular backups
    const putSpy = vi.spyOn(backingStore, 'put');
    await migrateLegacySnapshotsToStore();
    expect(putSpy).not.toHaveBeenCalled();
  });

  it('0. missing test: re-seals plaintext safety_x already stored in IndexedDB when only metadata is in local_device list', async () => {
    const store = new IndexedDbSnapshotStore();
    setSnapshotStore(store);
    const plaintextTitle = 'Direct IDB Plaintext Safety Title';
    const plaintextContent = 'Direct IDB unsealed body text that must be sealed';
    const plaintextSafetyManifest = JSON.stringify(
      {
        format: 'jivanlekh-backup-v2',
        version: 2,
        createdAt: '2025-01-12T09:00:00.000Z',
        destinationId: 'local_device',
        algorithm: 'NONE',
        itemCounts: { notes: 1, notebooks: 0, tags: 0, attachments: 0, workspaces: 0 },
        workspace: makeWorkspace([
          makeNote('n_idb_1', plaintextTitle, plaintextContent, ['idb-tag']),
        ]),
      },
      null,
      2
    );

    await store.put('safety_x', { payloadJson: plaintextSafetyManifest });
    const metaOnlyRecord: BackupSnapshotRecord = {
      id: 'safety_x',
      destinationId: 'local_device',
      filename: 'Jivanlekh-safety-before-import-2025-01-12-0900.json',
      createdAt: '2025-01-12T09:00:00.000Z',
      contentHash: 'hash_safety_x',
      encrypted: false,
      itemCount: 1,
      sizeBytes: plaintextSafetyManifest.length,
    };
    localStorage.setItem(
      LOCAL_DEVICE_SNAPSHOTS_KEY,
      JSON.stringify([metaOnlyRecord])
    );

    await migrateLegacySnapshotsToStore();

    expect(listBackupSnapshotsForDestination('local_device')).toEqual([]);
    const safetyList = listSafetySnapshots();
    expect(safetyList).toHaveLength(1);
    expect(safetyList[0].id).toBe('safety_x');

    const storedAfter = await store.get('safety_x');
    expect(storedAfter?.payloadJson).toBeDefined();
    expect(storedAfter!.payloadJson!).not.toContain(plaintextTitle);
    expect(storedAfter!.payloadJson!).not.toContain(plaintextContent);

    const restored = await extractWorkspaceFromSafetySnapshot(safetyList[0]);
    expect(restored.notes).toHaveLength(1);
    expect(restored.notes[0].title).toBe(plaintextTitle);
    expect(restored.notes[0].content).toBe(plaintextContent);
    expect(restored.notes[0].tags).toEqual(['idb-tag']);

    const putSpy = vi.spyOn(store, 'put');
    await migrateLegacySnapshotsToStore();
    expect(putSpy).not.toHaveBeenCalled();
  });

  it('3. lock: concurrent backup-style writes and migration resolve within 5s with both snapshots preserved', async () => {
    const legacyGdrivePayload = JSON.stringify({
      format: 'jivanlekh-backup-v2',
      version: 2,
      createdAt: '2025-02-01T00:00:00.000Z',
      destinationId: 'gdrive',
      algorithm: 'NONE',
      itemCounts: { notes: 0, notebooks: 0, tags: 0, attachments: 0, workspaces: 0 },
      workspace: makeWorkspace([]),
    });

    localStorage.setItem(
      GDRIVE_SNAPSHOTS_KEY,
      JSON.stringify([
        {
          id: 'snap_gdrive_legacy',
          destinationId: 'gdrive',
          filename: 'Jivanlekh-backup-2025-02-01-0000.json',
          createdAt: '2025-02-01T00:00:00.000Z',
          contentHash: 'hash_legacy',
          encrypted: false,
          itemCount: 0,
          sizeBytes: legacyGdrivePayload.length,
          payloadJson: legacyGdrivePayload,
        },
      ])
    );

    const store = new IndexedDbSnapshotStore();

    const makeLockedBackupWrite = async (
      snapId: string,
      createdAt: string,
      noteTitle: string
    ) => {
      const payloadJson = JSON.stringify({
        format: 'jivanlekh-backup-v2',
        version: 2,
        createdAt,
        destinationId: 'gdrive',
        algorithm: 'NONE',
        itemCounts: { notes: 1, notebooks: 0, tags: 0, attachments: 0, workspaces: 0 },
        workspace: makeWorkspace([makeNote(`n_${snapId}`, noteTitle, 'Body')]),
      });
      const rec: BackupSnapshotRecord = {
        id: snapId,
        destinationId: 'gdrive',
        filename: `Jivanlekh-backup-${snapId}.json`,
        createdAt,
        contentHash: `hash_${snapId}`,
        encrypted: false,
        itemCount: 1,
        sizeBytes: payloadJson.length,
      };
      await waitForLegacySnapshotMigration();
      await withSnapshotListLock(async () => {
        await store.put(rec.id, { payloadJson });
        const existing = listBackupSnapshotsForDestination('gdrive');
        const res = await saveRotatingSnapshotsUnlocked('gdrive', [rec, ...existing]);
        expect(res.ok).toBe(true);
      });
    };

    const migrationPromise = migrateLegacySnapshotsToStore();
    const writeA = makeLockedBackupWrite(
      'snap_gdrive_concurrent_a',
      '2025-02-02T10:00:00.000Z',
      'Concurrent Note A'
    );
    const writeB = makeLockedBackupWrite(
      'snap_gdrive_concurrent_b',
      '2025-02-02T11:00:00.000Z',
      'Concurrent Note B'
    );

    await Promise.race([
      Promise.all([migrationPromise, writeA, writeB]),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Concurrent lock test exceeded 5s')), 5000)
      ),
    ]);

    const finalList = listBackupSnapshotsForDestination('gdrive');
    const ids = finalList.map((r) => r.id);
    expect(ids).toContain('snap_gdrive_concurrent_a');
    expect(ids).toContain('snap_gdrive_concurrent_b');
    expect(ids).toContain('snap_gdrive_legacy');
  });

  it('4. rotation: 6 regular backups keep 5, 4 safety copies keep 3, evicted payloads deleted, lists independent', async () => {
    const store = new IndexedDbSnapshotStore();

    // Create 6 regular backups for local_device
    for (let i = 1; i <= 6; i++) {
      const id = `snap_reg_${i}`;
      const createdAt = new Date(Date.UTC(2025, 3, i, 12, 0, 0)).toISOString();
      const payloadJson = JSON.stringify({ reg: i });
      const rec: BackupSnapshotRecord = {
        id,
        destinationId: 'local_device',
        filename: `Jivanlekh-backup-2025-04-0${i}-1200.json`,
        createdAt,
        contentHash: `hash_${i}`,
        encrypted: false,
        itemCount: 0,
        sizeBytes: payloadJson.length,
      };
      await withSnapshotListLock(async () => {
        await store.put(id, { payloadJson });
        const existing = listBackupSnapshotsForDestination('local_device');
        const saved = await saveRotatingSnapshotsUnlocked('local_device', [
          rec,
          ...existing,
        ]);
        expect(saved.ok).toBe(true);
      });
    }

    // Create 4 safety copies (newest 3 kept)
    const createdSafetyIds: string[] = [];
    for (let i = 1; i <= 4; i++) {
      if (i > 1) {
        await new Promise((resolve) => setTimeout(resolve, 15));
      }
      const ws = makeWorkspace([
        makeNote(`safe_${i}`, `Safety Title ${i}`, `Safety Content ${i}`),
      ]);
      const res = await createPreImportSafetySnapshot(ws);
      expect(res.ok).toBe(true);
      const currentSafety = listSafetySnapshots();
      expect(currentSafety.length).toBeGreaterThan(0);
      createdSafetyIds.push(currentSafety[0].id);
    }

    const regularList = listBackupSnapshotsForDestination('local_device');
    expect(regularList).toHaveLength(5);
    expect(regularList.map((r) => r.id)).toEqual([
      'snap_reg_6',
      'snap_reg_5',
      'snap_reg_4',
      'snap_reg_3',
      'snap_reg_2',
    ]);
    // Evicted regular backup payload #1 was deleted from IndexedDB
    expect(await store.get('snap_reg_1')).toBeNull();
    expect(await store.get('snap_reg_6')).not.toBeNull();

    // Check safety snapshots list kept 3 newest and deleted evicted #1 from IndexedDB
    const safetyList = listSafetySnapshots();
    expect(safetyList).toHaveLength(3);
    expect(safetyList.map((s) => s.id)).toEqual([
      createdSafetyIds[3],
      createdSafetyIds[2],
      createdSafetyIds[1],
    ]);
    expect(await store.get(createdSafetyIds[0])).toBeNull();

    // Ensure regular list still has 5 items and safety list still has 3 items (independent lists)
    expect(listBackupSnapshotsForDestination('local_device')).toHaveLength(5);

    // Verify only the 3 surviving safety snapshot payloads exist in IndexedDB
    const rawSafetyIds = safetyList.map((s) => s.id);
    for (const id of rawSafetyIds) {
      expect(await store.get(id)).not.toBeNull();
    }

    // Read all IDB keys directly to confirm the evicted 1st safety copy payload is gone
    const allIdbKeys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const req = indexedDB.open('jivanlekh_snapshots_db_v1', 1);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('snapshot_contents', 'readonly');
        const keysReq = tx.objectStore('snapshot_contents').getAllKeys();
        keysReq.onsuccess = () => {
          db.close();
          resolve(keysReq.result);
        };
        keysReq.onerror = () => {
          db.close();
          reject(keysReq.error);
        };
      };
      req.onerror = () => reject(req.error);
    });

    const safetyKeysInIdb = allIdbKeys.filter(
      (k) => typeof k === 'string' && k.startsWith('safety_')
    );
    expect(safetyKeysInIdb).toHaveLength(3);
    expect(new Set(safetyKeysInIdb)).toEqual(new Set(rawSafetyIds));
  });

  it('5. timeout: hanging put rejects within shortened timeout and leaves withSnapshotListLock free afterwards', async () => {
    setSnapshotIdbTimeoutMs(60);

    // Stub indexedDB where open succeeds, but put transaction never completes
    const fakeTx = {
      oncomplete: null as null | (() => void),
      onerror: null as null | (() => void),
      onabort: null as null | (() => void),
      error: null,
      objectStore: () => ({
        put: () => {
          // Intentionally never fires oncomplete/onerror/onabort
          return {};
        },
      }),
      abort: () => {
        // Intentionally hang on abort as well to verify timer-based rejection settles the promise
      },
    };
    const fakeDb = {
      objectStoreNames: { contains: () => true },
      transaction: () => fakeTx,
      close: () => {},
    };
    const hangingIndexedDb = {
      open: () => {
        const req: {
          result: typeof fakeDb;
          onsuccess: null | (() => void);
          onerror: null | (() => void);
          onupgradeneeded: null | (() => void);
        } = {
          result: fakeDb,
          onsuccess: null,
          onerror: null,
          onupgradeneeded: null,
        };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    };

    vi.stubGlobal('indexedDB', hangingIndexedDb);

    const store = new IndexedDbSnapshotStore();
    const content: SnapshotContentPayload = { payloadJson: '{"hang":true}' };

    const startedAt = Date.now();
    await expect(
      withSnapshotListLock(() => store.put('snap_hang_test', content))
    ).rejects.toThrow(/timed out/i);
    const elapsedMs = Date.now() - startedAt;
    expect(elapsedMs).toBeLessThan(1000);

    // withSnapshotListLock must be free afterwards
    let ranNext = false;
    await Promise.race([
      withSnapshotListLock(async () => {
        ranNext = true;
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Lock stayed wedged after timeout')), 500)
      ),
    ]);
    expect(ranNext).toBe(true);
  });
});
