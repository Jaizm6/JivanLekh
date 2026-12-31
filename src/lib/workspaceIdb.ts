import type {
  AttachmentMeta,
  JivanlekhWorkspaceData,
  NotebookItem,
  NoteItem,
  ReminderItem,
  ShortcutItem,
  SyncConflictRecord,
  TagItem,
  WorkspaceSettings,
  WorkspaceSpaceItem,
} from '../types/jivanlekh';
import { appLog } from './appLog';
import {
  clearStorageFailure,
  isQuotaExceededError,
  reportStorageFailure,
  type StorageWriteResult,
} from './storageErrors';

export const WORKSPACE_IDB_NAME = 'jivanlekh_workspace_db_v1';
export const WORKSPACE_IDB_VERSION = 1;
export const WORKSPACE_IDB_META_STORE = 'meta';
export const WORKSPACE_IDB_NOTES_STORE = 'notes';
export const WORKSPACE_IDB_RECOVERY_STORE = 'recovery';

export const PENDING_CLOSE_DELTA_KEY = 'jivanlekh_pending_close_delta_v1';
export const ACTIVE_STORE_PREF_KEY = 'jivanlekh_storage_engine_v1';

const MAX_IDB_RECOVERY_COPIES = 2;
const MAX_PENDING_DELTA_CHARS = 3_500_000;
const IDB_OP_TIMEOUT_MS = 12_000;

export type WorkspaceStorageEngine = 'indexeddb' | 'localStorage';

export interface WorkspaceIdbMetaRecord {
  id: 'primary';
  schemaVersion: number;
  workspaces: WorkspaceSpaceItem[];
  notebooks: NotebookItem[];
  tags: TagItem[];
  shortcuts: ShortcutItem[];
  attachments: AttachmentMeta[];
  reminders: ReminderItem[];
  settings: WorkspaceSettings;
  conflicts: SyncConflictRecord[];
  noteOrder: string[];
  updatedAt: number;
}

export interface WorkspaceIdbMigrationState {
  id: 'migration_v1';
  status: 'in_progress' | 'completed' | 'failed';
  startedAt: number;
  completedAt?: number;
  expectedCounts?: {
    notes: number;
    notebooks: number;
    tags: number;
    workspaces: number;
  };
  error?: string;
}

export interface WorkspaceIdbRecoveryRecord {
  id: string;
  ts: number;
  reason: string;
  rawData: string;
}

export interface PendingCloseDeltaPayload {
  v: 1;
  savedAtMs: number;
  metaRecord: WorkspaceIdbMetaRecord;
  dirtyNotes: NoteItem[];
  deletedIds: string[];
}

export type PersistentStorageGrantState = 'granted' | 'not-granted' | 'unsupported';

export interface StorageUsageReport {
  engine: WorkspaceStorageEngine;
  persistentState: PersistentStorageGrantState;
  idbNotesBytes: number;
  idbMetaBytes: number;
  idbTotalBytes: number;
  localStorageUsedBytes: number;
  browserUsageBytes: number | null;
  browserQuotaBytes: number | null;
  totalSpaceUsedBytes: number;
}

let cachedDb: IDBDatabase | null = null;
let lastCommittedMetaJson: string | null = null;
const lastCommittedNoteRefById = new Map<string, NoteItem>();
let activeStorageEngine: WorkspaceStorageEngine = 'localStorage';
let serializedNoteSizeCache = new WeakMap<NoteItem, number>();

export function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && Boolean(indexedDB);
}

export function getActiveStorageEngine(): WorkspaceStorageEngine {
  return activeStorageEngine;
}

export function setActiveStorageEngine(engine: WorkspaceStorageEngine): void {
  activeStorageEngine = engine;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ACTIVE_STORE_PREF_KEY, engine);
    }
  } catch {
    // Ignore preference persistence errors
  }
}

export function resetWorkspaceIdbForTests(): void {
  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {
      // ignore close errors
    }
    cachedDb = null;
  }
  lastCommittedMetaJson = null;
  lastCommittedNoteRefById.clear();
  activeStorageEngine = 'localStorage';
  serializedNoteSizeCache = new WeakMap<NoteItem, number>();
}

function estimateJsonBytes(value: unknown): number {
  try {
    return JSON.stringify(value).length;
  } catch {
    return 0;
  }
}

function getNoteByteEstimate(note: NoteItem): number {
  const cached = serializedNoteSizeCache.get(note);
  if (cached !== undefined) return cached;
  const len = estimateJsonBytes(note);
  serializedNoteSizeCache.set(note, len);
  return len;
}

function withTimeout<T>(op: () => Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Workspace IndexedDB ${label} timed out.`));
      }
    }, IDB_OP_TIMEOUT_MS);

    op().then(
      (res) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(res);
        }
      },
      (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      }
    );
  });
}

export async function getOrOpenWorkspaceDb(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    throw new Error('IndexedDB is unavailable in this browser environment.');
  }
  if (cachedDb) {
    return cachedDb;
  }
  const db = await withTimeout(
    () =>
      new Promise<IDBDatabase>((resolve, reject) => {
        let req: IDBOpenDBRequest;
        try {
          req = indexedDB.open(WORKSPACE_IDB_NAME, WORKSPACE_IDB_VERSION);
        } catch (err) {
          reject(err);
          return;
        }
        req.onupgradeneeded = () => {
          const opened = req.result;
          if (!opened.objectStoreNames.contains(WORKSPACE_IDB_META_STORE)) {
            opened.createObjectStore(WORKSPACE_IDB_META_STORE, { keyPath: 'id' });
          }
          if (!opened.objectStoreNames.contains(WORKSPACE_IDB_NOTES_STORE)) {
            opened.createObjectStore(WORKSPACE_IDB_NOTES_STORE, { keyPath: 'id' });
          }
          if (!opened.objectStoreNames.contains(WORKSPACE_IDB_RECOVERY_STORE)) {
            opened.createObjectStore(WORKSPACE_IDB_RECOVERY_STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () =>
          reject(req.error || new Error('Failed to open workspace IndexedDB.'));
        req.onblocked = () =>
          reject(new Error('Workspace IndexedDB open is blocked.'));
      }),
    'open'
  );

  db.onclose = () => {
    if (cachedDb === db) {
      cachedDb = null;
    }
  };
  db.onversionchange = () => {
    try {
      db.close();
    } catch {
      // ignore
    }
    if (cachedDb === db) {
      cachedDb = null;
    }
  };

  cachedDb = db;
  return db;
}

export function buildWorkspaceMetaRecord(
  payload: JivanlekhWorkspaceData
): WorkspaceIdbMetaRecord {
  return {
    id: 'primary',
    schemaVersion: payload.schemaVersion ?? 2,
    workspaces: payload.workspaces ?? [],
    notebooks: payload.notebooks ?? [],
    tags: payload.tags ?? [],
    shortcuts: payload.shortcuts ?? [],
    attachments: payload.attachments ?? [],
    reminders: payload.reminders ?? [],
    settings: payload.settings,
    conflicts: payload.conflicts ?? [],
    noteOrder: payload.notes.map((n) => n.id),
    updatedAt: Date.now(),
  };
}

export function assembleWorkspaceFromIdbParts(
  meta: WorkspaceIdbMetaRecord,
  notes: NoteItem[]
): JivanlekhWorkspaceData {
  const byId = new Map<string, NoteItem>();
  for (let i = 0; i < notes.length; i++) {
    byId.set(notes[i].id, notes[i]);
  }
  const orderedNotes: NoteItem[] = [];
  const seen = new Set<string>();
  const order = Array.isArray(meta.noteOrder) ? meta.noteOrder : [];
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    const match = byId.get(id);
    if (match && !seen.has(id)) {
      orderedNotes.push(match);
      seen.add(id);
    }
  }
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    if (!seen.has(n.id)) {
      orderedNotes.push(n);
      seen.add(n.id);
    }
  }

  return {
    schemaVersion: meta.schemaVersion,
    workspaces: meta.workspaces ?? [],
    notebooks: meta.notebooks ?? [],
    tags: meta.tags ?? [],
    shortcuts: meta.shortcuts ?? [],
    attachments: meta.attachments ?? [],
    reminders: meta.reminders ?? [],
    settings: meta.settings,
    conflicts: meta.conflicts ?? [],
    notes: orderedNotes,
  };
}

export function verifyWorkspaceIntegrityParts(
  expectedMeta: WorkspaceIdbMetaRecord,
  expectedNotes: NoteItem[],
  actualMeta: WorkspaceIdbMetaRecord | undefined,
  actualNotes: NoteItem[]
): { ok: true } | { ok: false; reason: string } {
  if (!actualMeta || actualMeta.id !== 'primary') {
    return { ok: false, reason: 'Primary workspace metadata record missing after read-back.' };
  }
  if (actualMeta.schemaVersion !== expectedMeta.schemaVersion) {
    return { ok: false, reason: 'Workspace schemaVersion mismatch after read-back.' };
  }
  if (actualNotes.length !== expectedNotes.length) {
    return {
      ok: false,
      reason: `Note count mismatch after read-back (${actualNotes.length} vs ${expectedNotes.length}).`,
    };
  }
  if ((actualMeta.notebooks?.length ?? 0) !== (expectedMeta.notebooks?.length ?? 0)) {
    return { ok: false, reason: 'Notebook count mismatch after read-back.' };
  }
  if ((actualMeta.tags?.length ?? 0) !== (expectedMeta.tags?.length ?? 0)) {
    return { ok: false, reason: 'Tag count mismatch after read-back.' };
  }
  if ((actualMeta.workspaces?.length ?? 0) !== (expectedMeta.workspaces?.length ?? 0)) {
    return { ok: false, reason: 'Workspace list count mismatch after read-back.' };
  }
  if ((actualMeta.reminders?.length ?? 0) !== (expectedMeta.reminders?.length ?? 0)) {
    return { ok: false, reason: 'Reminder count mismatch after read-back.' };
  }
  if ((actualMeta.attachments?.length ?? 0) !== (expectedMeta.attachments?.length ?? 0)) {
    return { ok: false, reason: 'Attachment metadata count mismatch after read-back.' };
  }
  if (JSON.stringify(actualMeta.settings) !== JSON.stringify(expectedMeta.settings)) {
    return { ok: false, reason: 'Workspace settings mismatch after read-back.' };
  }

  for (let i = 0; i < expectedMeta.notebooks.length; i++) {
    const exp = expectedMeta.notebooks[i];
    const act = actualMeta.notebooks[i];
    if (!act || act.id !== exp.id || act.name !== exp.name || act.deletedAt !== exp.deletedAt) {
      return { ok: false, reason: `Notebook mismatch at index ${i}.` };
    }
  }
  for (let i = 0; i < expectedMeta.tags.length; i++) {
    const exp = expectedMeta.tags[i];
    const act = actualMeta.tags[i];
    if (!act || act.id !== exp.id || act.name !== exp.name || act.deletedAt !== exp.deletedAt) {
      return { ok: false, reason: `Tag mismatch at index ${i}.` };
    }
  }

  const byId = new Map<string, NoteItem>();
  for (let i = 0; i < actualNotes.length; i++) {
    byId.set(actualNotes[i].id, actualNotes[i]);
  }
  if (byId.size !== expectedNotes.length) {
    return { ok: false, reason: 'Unique note ID count mismatch after read-back.' };
  }
  for (let i = 0; i < expectedNotes.length; i++) {
    const exp = expectedNotes[i];
    const act = byId.get(exp.id);
    if (!act) {
      return { ok: false, reason: `Missing note ${exp.id} after read-back.` };
    }
    if (
      act.title !== exp.title ||
      act.content !== exp.content ||
      act.updatedAt !== exp.updatedAt ||
      (act.deletedAt ?? null) !== (exp.deletedAt ?? null) ||
      Boolean(act.locked) !== Boolean(exp.locked) ||
      (act.encryptedPayload?.ciphertext ?? null) !== (exp.encryptedPayload?.ciphertext ?? null) ||
      (act.encryptedPayload?.iv ?? null) !== (exp.encryptedPayload?.iv ?? null) ||
      (act.encryptedPayload?.salt ?? null) !== (exp.encryptedPayload?.salt ?? null)
    ) {
      return { ok: false, reason: `Content mismatch on note ${exp.id} after read-back.` };
    }
  }

  return { ok: true };
}

export function primeIdbCommittedCache(sealedPayload: JivanlekhWorkspaceData): void {
  lastCommittedNoteRefById.clear();
  for (let i = 0; i < sealedPayload.notes.length; i++) {
    const n = sealedPayload.notes[i];
    lastCommittedNoteRefById.set(n.id, n);
  }
  lastCommittedMetaJson = JSON.stringify({
    ...buildWorkspaceMetaRecord(sealedPayload),
    updatedAt: 0,
  });
}

export function resetIdbCommittedCache(): void {
  lastCommittedNoteRefById.clear();
  lastCommittedMetaJson = null;
}

function clearPendingCloseDeltaSync(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PENDING_CLOSE_DELTA_KEY);
    }
  } catch {
    // ignore cleanup errors
  }
}

function spoolPendingCloseDeltaSync(
  metaRecord: WorkspaceIdbMetaRecord,
  dirtyNotes: NoteItem[],
  deletedIds: string[]
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const payload: PendingCloseDeltaPayload = {
      v: 1,
      savedAtMs: Date.now(),
      metaRecord,
      dirtyNotes,
      deletedIds,
    };
    const raw = JSON.stringify(payload);
    if (raw.length <= MAX_PENDING_DELTA_CHARS) {
      localStorage.setItem(PENDING_CLOSE_DELTA_KEY, raw);
    }
  } catch {
    // If localStorage is full, the active IDB transaction still runs cleanly
  }
}

export function readPendingCloseDeltaSync(): PendingCloseDeltaPayload | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(PENDING_CLOSE_DELTA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingCloseDeltaPayload;
    if (!parsed || parsed.v !== 1 || !parsed.metaRecord || !Array.isArray(parsed.dirtyNotes)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function computeDirtyDiff(sealedPayload: JivanlekhWorkspaceData): {
  metaRecord: WorkspaceIdbMetaRecord;
  metaChanged: boolean;
  dirtyNotes: NoteItem[];
  deletedIds: string[];
  bytesEstimate: number;
} {
  const metaRecord = buildWorkspaceMetaRecord(sealedPayload);
  const metaJson = JSON.stringify({ ...metaRecord, updatedAt: 0 });
  const metaChanged = lastCommittedMetaJson !== metaJson;

  const dirtyNotes: NoteItem[] = [];
  const liveIds = new Set<string>();
  let bytesEstimate = metaChanged ? metaJson.length : 0;

  for (let i = 0; i < sealedPayload.notes.length; i++) {
    const note = sealedPayload.notes[i];
    liveIds.add(note.id);
    const prev = lastCommittedNoteRefById.get(note.id);
    if (prev !== note) {
      dirtyNotes.push(note);
      bytesEstimate += getNoteByteEstimate(note);
    }
  }

  const deletedIds: string[] = [];
  for (const prevId of lastCommittedNoteRefById.keys()) {
    if (!liveIds.has(prevId)) {
      deletedIds.push(prevId);
    }
  }

  return {
    metaRecord,
    metaChanged,
    dirtyNotes,
    deletedIds,
    bytesEstimate,
  };
}

/**
 * Initiates an IndexedDB write synchronously when a cached DB handle is open
 * (important during pagehide/beforeunload/visibilitychange), and also spools
 * a small dirty-note close delta so sudden tab termination never drops an edit.
 */
export function startWorkspaceIdbSaveFromSyncFlush(
  sealedPayload: JivanlekhWorkspaceData,
  opts?: { spoolForClose?: boolean; onResult?: (res: StorageWriteResult) => void }
): StorageWriteResult {
  const { metaRecord, metaChanged, dirtyNotes, deletedIds, bytesEstimate } =
    computeDirtyDiff(sealedPayload);

  if (lastCommittedNoteRefById.size === 0 && sealedPayload.notes.length > 0) {
    // No committed baseline yet — every note is dirty
    for (const n of sealedPayload.notes) {
      if (!dirtyNotes.includes(n)) dirtyNotes.push(n);
    }
  }

  const needsFullRewrite = lastCommittedNoteRefById.size === 0;
  if (opts?.spoolForClose && (dirtyNotes.length > 0 || deletedIds.length > 0 || metaChanged)) {
    spoolPendingCloseDeltaSync(metaRecord, dirtyNotes, deletedIds);
  }

  if (!metaChanged && dirtyNotes.length === 0 && deletedIds.length === 0) {
    clearPendingCloseDeltaSync();
    return { ok: true, bytesWritten: 0 };
  }

  if (cachedDb) {
    try {
      const db = cachedDb;
      const tx = db.transaction(
        [WORKSPACE_IDB_META_STORE, WORKSPACE_IDB_NOTES_STORE],
        'readwrite'
      );
      const metaStore = tx.objectStore(WORKSPACE_IDB_META_STORE);
      const notesStore = tx.objectStore(WORKSPACE_IDB_NOTES_STORE);
      if (needsFullRewrite) {
        notesStore.clear();
      } else {
        for (let i = 0; i < deletedIds.length; i++) {
          notesStore.delete(deletedIds[i]);
        }
      }
      for (let i = 0; i < dirtyNotes.length; i++) {
        notesStore.put(dirtyNotes[i]);
      }
      metaStore.put(metaRecord);

      tx.oncomplete = () => {
        primeIdbCommittedCache(sealedPayload);
        clearPendingCloseDeltaSync();
        clearStorageFailure('workspace');
        opts?.onResult?.({ ok: true, bytesWritten: bytesEstimate });
      };
      const failTx = () => {
        const err = tx.error;
        const quotaExceeded = isQuotaExceededError(err);
        const msg = quotaExceeded
          ? 'Browser IndexedDB storage is full.'
          : err?.message || 'Failed to save workspace to IndexedDB.';
        resetIdbCommittedCache();
        reportStorageFailure('workspace', msg, { quotaExceeded });
        opts?.onResult?.({
          ok: false,
          quotaExceeded,
          error: msg,
          bytesWritten: 0,
        });
      };
      tx.onerror = failTx;
      tx.onabort = failTx;

      return { ok: true, bytesWritten: bytesEstimate };
    } catch (err) {
      const quotaExceeded = isQuotaExceededError(err);
      const msg =
        err instanceof Error ? err.message : 'Failed to start IndexedDB save.';
      reportStorageFailure('workspace', msg, { quotaExceeded });
      return {
        ok: false,
        quotaExceeded,
        error: msg,
        bytesWritten: 0,
      };
    }
  }

  // DB handle not yet open; kick off async open + write cleanly
  void writeWorkspaceToIdbAsync(sealedPayload).then((res) => {
    opts?.onResult?.(res);
  });
  return { ok: true, bytesWritten: bytesEstimate };
}

export async function writeWorkspaceToIdbAsync(
  sealedPayload: JivanlekhWorkspaceData,
  opts?: { forceAllNotes?: boolean; verifyFullContent?: boolean }
): Promise<StorageWriteResult> {
  try {
    const db = await getOrOpenWorkspaceDb();
    const forceAll =
      Boolean(opts?.forceAllNotes) || lastCommittedNoteRefById.size === 0;
    const metaRecord = buildWorkspaceMetaRecord(sealedPayload);
    const diff = computeDirtyDiff(sealedPayload);
    if (
      !forceAll &&
      !diff.metaChanged &&
      diff.dirtyNotes.length === 0 &&
      diff.deletedIds.length === 0
    ) {
      clearPendingCloseDeltaSync();
      return { ok: true, bytesWritten: 0 };
    }
    const notesToWrite = forceAll ? sealedPayload.notes : diff.dirtyNotes;
    const idsToDelete = forceAll ? [] : diff.deletedIds;

    let bytesWritten = estimateJsonBytes(metaRecord);
    for (let i = 0; i < notesToWrite.length; i++) {
      bytesWritten += getNoteByteEstimate(notesToWrite[i]);
    }

    await withTimeout(
      () =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(
            [WORKSPACE_IDB_META_STORE, WORKSPACE_IDB_NOTES_STORE],
            'readwrite'
          );
          const metaStore = tx.objectStore(WORKSPACE_IDB_META_STORE);
          const notesStore = tx.objectStore(WORKSPACE_IDB_NOTES_STORE);
          if (forceAll) {
            notesStore.clear();
          } else {
            for (let i = 0; i < idsToDelete.length; i++) {
              notesStore.delete(idsToDelete[i]);
            }
          }
          for (let i = 0; i < notesToWrite.length; i++) {
            notesStore.put(notesToWrite[i]);
          }
          metaStore.put(metaRecord);
          tx.oncomplete = () => resolve();
          tx.onerror = () =>
            reject(tx.error || new Error('IndexedDB workspace write failed.'));
          tx.onabort = () =>
            reject(tx.error || new Error('IndexedDB workspace write aborted.'));
        }),
      'write'
    );

    // Read-back verification in a fresh readonly transaction
    if (opts?.verifyFullContent) {
      const readBack = await readWorkspaceRawFromIdb(db);
      const check = verifyWorkspaceIntegrityParts(
        metaRecord,
        sealedPayload.notes,
        readBack.meta,
        readBack.notes
      );
      if (!check.ok) {
        throw new Error(check.reason);
      }
    } else {
      const countCheck = await withTimeout(
        () =>
          new Promise<{ metaOk: boolean; noteCount: number }>((resolve, reject) => {
            const tx = db.transaction(
              [WORKSPACE_IDB_META_STORE, WORKSPACE_IDB_NOTES_STORE],
              'readonly'
            );
            const metaReq = tx.objectStore(WORKSPACE_IDB_META_STORE).get('primary');
            const countReq = tx.objectStore(WORKSPACE_IDB_NOTES_STORE).count();
            tx.oncomplete = () =>
              resolve({
                metaOk: Boolean(metaReq.result),
                noteCount: Number(countReq.result ?? 0),
              });
            tx.onerror = () =>
              reject(tx.error || new Error('IndexedDB read-back verification failed.'));
          }),
        'verify-count'
      );
      if (!countCheck.metaOk || countCheck.noteCount !== sealedPayload.notes.length) {
        throw new Error(
          `IndexedDB verification count mismatch (${countCheck.noteCount} vs ${sealedPayload.notes.length}).`
        );
      }
    }

    primeIdbCommittedCache(sealedPayload);
    clearPendingCloseDeltaSync();
    clearStorageFailure('workspace');
    return {
      ok: true,
      bytesWritten,
    };
  } catch (err) {
    resetIdbCommittedCache();
    const quotaExceeded = isQuotaExceededError(err);
    const error = quotaExceeded
      ? 'Browser IndexedDB storage quota exceeded. Free up space or export a backup.'
      : err instanceof Error
        ? err.message
        : 'Failed to write workspace to IndexedDB.';
    reportStorageFailure('workspace', error, { quotaExceeded });
    return {
      ok: false,
      quotaExceeded,
      error,
      bytesWritten: 0,
    };
  }
}

export async function readWorkspaceRawFromIdb(
  providedDb?: IDBDatabase
): Promise<{
  meta: WorkspaceIdbMetaRecord | undefined;
  migration: WorkspaceIdbMigrationState | undefined;
  notes: NoteItem[];
}> {
  const db = providedDb ?? (await getOrOpenWorkspaceDb());
  return withTimeout(
    () =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(
          [WORKSPACE_IDB_META_STORE, WORKSPACE_IDB_NOTES_STORE],
          'readonly'
        );
        const metaStore = tx.objectStore(WORKSPACE_IDB_META_STORE);
        const notesStore = tx.objectStore(WORKSPACE_IDB_NOTES_STORE);
        const primaryReq = metaStore.get('primary');
        const migReq = metaStore.get('migration_v1');
        const notesReq = notesStore.getAll();
        tx.oncomplete = () =>
          resolve({
            meta: primaryReq.result as WorkspaceIdbMetaRecord | undefined,
            migration: migReq.result as WorkspaceIdbMigrationState | undefined,
            notes: Array.isArray(notesReq.result)
              ? (notesReq.result as NoteItem[])
              : [],
          });
        tx.onerror = () =>
          reject(tx.error || new Error('Failed to read workspace from IndexedDB.'));
      }),
    'read-raw'
  );
}

export async function setMigrationStateInIdb(
  state: WorkspaceIdbMigrationState
): Promise<void> {
  const db = await getOrOpenWorkspaceDb();
  await withTimeout(
    () =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(WORKSPACE_IDB_META_STORE, 'readwrite');
        tx.objectStore(WORKSPACE_IDB_META_STORE).put(state);
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error || new Error('Failed to record migration state in IndexedDB.'));
        tx.onabort = () =>
          reject(tx.error || new Error('Migration state write aborted.'));
      }),
    'set-migration-state'
  );
}

export async function applyPendingCloseDeltaToIdbIfPresent(): Promise<boolean> {
  const delta = readPendingCloseDeltaSync();
  if (!delta) return false;

  try {
    const db = await getOrOpenWorkspaceDb();
    const { meta, notes } = await readWorkspaceRawFromIdb(db);
    if (!meta) {
      // Only merge onto existing IDB primary record; if none yet, do not clobber legacy migration
      return false;
    }
    const existingById = new Map<string, NoteItem>();
    for (const n of notes) existingById.set(n.id, n);

    const deleteSet = new Set(delta.deletedIds || []);
    for (const delId of deleteSet) {
      existingById.delete(delId);
    }
    for (const dirty of delta.dirtyNotes) {
      const existing = existingById.get(dirty.id);
      if (!existing || Date.parse(dirty.updatedAt || '') >= Date.parse(existing.updatedAt || '')) {
        existingById.set(dirty.id, dirty);
      }
    }

    const useDeltaMeta =
      (delta.metaRecord.updatedAt || 0) >= (meta.updatedAt || 0) ? delta.metaRecord : meta;
    const mergedWorkspace = assembleWorkspaceFromIdbParts(
      useDeltaMeta,
      Array.from(existingById.values())
    );
    const writeRes = await writeWorkspaceToIdbAsync(mergedWorkspace, {
      forceAllNotes: true,
      verifyFullContent: false,
    });
    if (writeRes.ok) {
      clearPendingCloseDeltaSync();
      appLog.info(
        'storage',
        'IDB_CLOSE_DELTA_RECOVERED',
        'Recovered uncommitted tab-close delta into IndexedDB',
        { dirtyCount: delta.dirtyNotes.length, deletedCount: delta.deletedIds.length }
      );
      return true;
    }
  } catch {
    // Keep delta intact if IDB fails so it is not lost
  }
  return false;
}

export async function saveWorkspaceRecoveryIdb(
  rawData: string,
  reason: string
): Promise<{ recoveryKey: string | null; quotaExceeded: boolean }> {
  try {
    const db = await getOrOpenWorkspaceDb();
    const id = `idb_recovery_${Date.now()}`;
    const record: WorkspaceIdbRecoveryRecord = {
      id,
      ts: Date.now(),
      reason,
      rawData,
    };

    const existing = await withTimeout(
      () =>
        new Promise<WorkspaceIdbRecoveryRecord[]>((resolve, reject) => {
          const tx = db.transaction(WORKSPACE_IDB_RECOVERY_STORE, 'readonly');
          const req = tx.objectStore(WORKSPACE_IDB_RECOVERY_STORE).getAll();
          tx.oncomplete = () =>
            resolve(
              Array.isArray(req.result)
                ? (req.result as WorkspaceIdbRecoveryRecord[])
                : []
            );
          tx.onerror = () => reject(req.error || new Error('recovery list failed'));
        }),
      'recovery-list'
    );

    const sortedOldestFirst = [...existing].sort((a, b) => a.ts - b.ts);
    const toDelete = sortedOldestFirst.slice(
      0,
      Math.max(0, sortedOldestFirst.length - (MAX_IDB_RECOVERY_COPIES - 1))
    );

    await withTimeout(
      () =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(WORKSPACE_IDB_RECOVERY_STORE, 'readwrite');
          const store = tx.objectStore(WORKSPACE_IDB_RECOVERY_STORE);
          for (const old of toDelete) {
            store.delete(old.id);
          }
          store.put(record);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('recovery put failed'));
          tx.onabort = () => reject(tx.error || new Error('recovery put aborted'));
        }),
      'recovery-put'
    );

    return { recoveryKey: id, quotaExceeded: false };
  } catch (err) {
    return {
      recoveryKey: null,
      quotaExceeded: isQuotaExceededError(err),
    };
  }
}

export async function getLatestWorkspaceRecoveryIdb(): Promise<WorkspaceIdbRecoveryRecord | null> {
  try {
    if (!isIndexedDbAvailable()) return null;
    const db = await getOrOpenWorkspaceDb();
    const list = await withTimeout(
      () =>
        new Promise<WorkspaceIdbRecoveryRecord[]>((resolve, reject) => {
          const tx = db.transaction(WORKSPACE_IDB_RECOVERY_STORE, 'readonly');
          const req = tx.objectStore(WORKSPACE_IDB_RECOVERY_STORE).getAll();
          tx.oncomplete = () =>
            resolve(
              Array.isArray(req.result)
                ? (req.result as WorkspaceIdbRecoveryRecord[])
                : []
            );
          tx.onerror = () => reject(req.error || new Error('recovery get failed'));
        }),
      'recovery-get'
    );
    if (list.length === 0) return null;
    list.sort((a, b) => b.ts - a.ts);
    return list[0];
  } catch {
    return null;
  }
}

export async function getPersistentStorageStatusOnly(): Promise<PersistentStorageGrantState> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !navigator.storage ||
      typeof navigator.storage.persisted !== 'function'
    ) {
      return 'unsupported';
    }
    const already = await navigator.storage.persisted();
    return already ? 'granted' : 'not-granted';
  } catch {
    return 'unsupported';
  }
}

export async function requestPersistentStorage(): Promise<PersistentStorageGrantState> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage) {
      return 'unsupported';
    }
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return 'granted';
    }
    if (typeof navigator.storage.persist !== 'function') {
      return 'unsupported';
    }
    const granted = await navigator.storage.persist();
    return granted ? 'granted' : 'not-granted';
  } catch {
    return 'unsupported';
  }
}

export async function measureIdbAndBrowserStorageUsage(
  localStorageUsedBytes: number
): Promise<StorageUsageReport> {
  let persistentState: PersistentStorageGrantState = await getPersistentStorageStatusOnly();
  let browserUsageBytes: number | null = null;
  let browserQuotaBytes: number | null = null;

  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.estimate === 'function'
    ) {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number' && Number.isFinite(est.usage)) {
        browserUsageBytes = est.usage;
      }
      if (typeof est.quota === 'number' && Number.isFinite(est.quota) && est.quota > 0) {
        browserQuotaBytes = est.quota;
      }
    }
  } catch {
    // Ignore restricted StorageManager estimate
  }

  let idbMetaBytes = 0;
  let idbNotesBytes = 0;
  if (isIndexedDbAvailable()) {
    try {
      const raw = await readWorkspaceRawFromIdb();
      if (raw.meta) {
        idbMetaBytes = estimateJsonBytes(raw.meta);
      }
      for (let i = 0; i < raw.notes.length; i++) {
        idbNotesBytes += getNoteByteEstimate(raw.notes[i]);
      }
    } catch {
      // Ignore IDB read errors when computing diagnostics
    }
  }

  const idbTotalBytes = idbMetaBytes + idbNotesBytes;
  const totalSpaceUsedBytes = Math.max(
    browserUsageBytes ?? 0,
    idbTotalBytes + localStorageUsedBytes
  );

  if (persistentState === 'unsupported' && isIndexedDbAvailable()) {
    persistentState = await getPersistentStorageStatusOnly();
  }

  return {
    engine: activeStorageEngine,
    persistentState,
    idbNotesBytes,
    idbMetaBytes,
    idbTotalBytes,
    localStorageUsedBytes,
    browserUsageBytes,
    browserQuotaBytes,
    totalSpaceUsedBytes,
  };
}
