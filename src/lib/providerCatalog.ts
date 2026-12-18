import type {
  BackupDestinationId,
  BackupSnapshotRecord,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  NoteItem,
  ProviderConnectionState,
} from '../types/jivanlekh';
import {
  BackupImportError,
  detectJivanlekhBackupPayload,
  downloadBackupSnapshotFile,
  extractWorkspaceFromBackupSnapshot,
  formatBackupPreviewCounts,
  inspectWorkspaceBackupFile,
  JIVANLEKH_BACKUP_FORMAT_V2,
  parseImportedWorkspaceBackup,
  type WorkspaceBackupManifest,
  type WorkspaceBackupPreview,
} from './backupExportImport';
import { sha256Hex, stripDeviceOnlySettings } from './cryptoBackup';
import {
  getOrCreateSessionMasterKey,
  sealNoteForStorage,
  stripUnreadableNoteFields,
  unsealNoteFromStorage,
} from './cryptoXChaCha';
import { getSnapshotStore, type SnapshotContentPayload } from './snapshotStore';

export {
  BackupImportError,
  detectJivanlekhBackupPayload,
  formatBackupPreviewCounts,
  inspectWorkspaceBackupFile,
  type WorkspaceBackupPreview,
};

export interface ProviderMeta {
  id: ConcreteProviderId;
  name: string;
  subtitle: string;
  badge?: string;
  advanced?: boolean;
  secondaryBackupOnly?: boolean;
  comingSoon?: boolean;
}

export const PROVIDER_CATALOG: ProviderMeta[] = [
  {
    id: 'gdrive',
    name: 'Google Drive',
    subtitle: 'OAuth appDataFolder sync + Drive Backups folder',
    badge: 'OAuth',
  },
  {
    id: 'dropbox',
    name: 'Dropbox',
    subtitle: 'App folder JSON sync & rotating snapshots',
  },
  {
    id: 'webdav',
    name: 'WebDAV / Nextcloud',
    subtitle: 'Self-hosted Nextcloud, OwnCloud, or Koofr',
  },
  {
    id: 'local_folder',
    name: 'Local / Syncthing folder',
    subtitle: 'Sync to a device folder for Syncthing or P2P',
  },
  {
    id: 'mega',
    name: 'MEGA',
    subtitle: 'Secondary backup to MEGA cloud drive',
    badge: 'Coming soon',
    secondaryBackupOnly: true,
    comingSoon: true,
  },
  {
    id: 's3',
    name: 'S3 / MinIO',
    subtitle: 'Secondary backup to S3-compatible object bucket',
    badge: 'Coming soon',
    advanced: true,
    secondaryBackupOnly: true,
    comingSoon: true,
  },
];

export const MAX_ROTATING_SNAPSHOTS = 5;
export const MAX_SAFETY_SNAPSHOTS = 3;
const SNAPSHOTS_KEY_PREFIX = 'jivanlekh_snapshots_v1_';
export const SAFETY_SNAPSHOTS_KEY = 'jivanlekh_safety_snapshots_v1';
const SNAPSHOTS_MIGRATED_FLAG_KEY = 'jivanlekh_snapshots_migrated_v1';

let snapshotListLockTail: Promise<void> = Promise.resolve();
let activeMigrationPromise: Promise<LegacySnapshotMigrationResult> | null = null;

/**
 * Serializes all reads/writes to per-destination snapshot lists in localStorage
 * and paired SnapshotStore (IndexedDB) updates/evictions.
 */
export async function withSnapshotListLock<T>(
  fn: () => Promise<T>
): Promise<T> {
  const prev = snapshotListLockTail;
  let release!: () => void;
  snapshotListLockTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

export function resetSnapshotListLockForHeal(): void {
  snapshotListLockTail = Promise.resolve();
}

export function waitForLegacySnapshotMigration(): Promise<void> {
  return activeMigrationPromise
    ? activeMigrationPromise.then(() => undefined)
    : Promise.resolve();
}

export function isSecondaryBackupOnlyProvider(
  id: BackupDestinationId | 'none'
): boolean {
  if (id === 'none' || id === 'local_device') return false;
  return Boolean(PROVIDER_CATALOG.find((p) => p.id === id)?.secondaryBackupOnly);
}

export function isProviderComingSoon(
  id: BackupDestinationId | 'none'
): boolean {
  if (id === 'none' || id === 'local_device') return false;
  return Boolean(PROVIDER_CATALOG.find((p) => p.id === id)?.comingSoon);
}

export function hasConnectedPrimaryProvider(
  providers: Record<ConcreteProviderId, ProviderConnectionState>
): boolean {
  return PROVIDER_CATALOG.some(
    (p) => !p.secondaryBackupOnly && !p.comingSoon && Boolean(providers[p.id]?.connected)
  );
}

export function getProviderName(id: BackupDestinationId | 'none' | string): string {
  if (id === 'none') return 'None';
  if (id === 'local_device') return 'Local Device';
  if (id === 'jivanlekh_cloud') {
    return PROVIDER_CATALOG.find((p) => p.id === 'gdrive')?.name ?? 'Google Drive';
  }
  return PROVIDER_CATALOG.find((p) => p.id === id)?.name ?? String(id);
}

export function toSnapshotMetadataOnly(
  record: BackupSnapshotRecord
): BackupSnapshotRecord {
  const {
    payloadJson: _omitPayload,
    encryptedEnvelope: _omitEnvelope,
    ...metaOnly
  } = record;
  void _omitPayload;
  void _omitEnvelope;
  return metaOnly;
}

export interface SafetySnapshotRecord extends BackupSnapshotRecord {
  noteCount?: number;
}

export function listBackupSnapshotsForDestination(
  destinationId: BackupDestinationId
): BackupSnapshotRecord[] {
  try {
    const readList = (key: string): BackupSnapshotRecord[] => {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return (parsed as BackupSnapshotRecord[])
        .filter((r) => Boolean(r) && typeof r === 'object' && !Array.isArray(r))
        .map(toSnapshotMetadataOnly);
    };
    const primary = readList(`${SNAPSHOTS_KEY_PREFIX}${destinationId}`);
    if (destinationId !== 'gdrive') {
      return primary;
    }
    const legacy = readList(`${SNAPSHOTS_KEY_PREFIX}jivanlekh_cloud`).map((r) => ({
      ...r,
      destinationId: 'gdrive' as BackupDestinationId,
    }));
    if (legacy.length === 0) return primary;
    const seen = new Set(primary.map((r) => r.id));
    return [...primary, ...legacy.filter((r) => !seen.has(r.id))].sort(
      (a, b) =>
        parseSnapshotTimestamp(b.createdAt) - parseSnapshotTimestamp(a.createdAt)
    );
  } catch {
    return [];
  }
}

export function listSafetySnapshots(): SafetySnapshotRecord[] {
  try {
    const raw = localStorage.getItem(SAFETY_SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...(parsed as SafetySnapshotRecord[])]
      .filter((r) => Boolean(r) && typeof r === 'object' && !Array.isArray(r))
      .sort(
        (a, b) =>
          parseSnapshotTimestamp(b.createdAt) - parseSnapshotTimestamp(a.createdAt)
      )
      .slice(0, MAX_SAFETY_SNAPSHOTS)
      .map((r) => toSnapshotMetadataOnly(r) as SafetySnapshotRecord);
  } catch {
    return [];
  }
}

export interface SaveRotatingSnapshotsResult {
  ok: boolean;
  rotated: BackupSnapshotRecord[];
  evictedIds: string[];
  error?: string;
}

function readRawSafetySnapshotRecords(): SafetySnapshotRecord[] {
  try {
    const raw = localStorage.getItem(SAFETY_SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SafetySnapshotRecord[]) : [];
  } catch {
    return [];
  }
}

function isSafetySnapshotRecord(rec: unknown): rec is SafetySnapshotRecord {
  return (
    Boolean(rec) &&
    typeof rec === 'object' &&
    !Array.isArray(rec) &&
    typeof (rec as BackupSnapshotRecord).id === 'string' &&
    (rec as BackupSnapshotRecord).id.startsWith('safety_')
  );
}

function readRawSnapshotRecordsForDestination(
  destinationId: BackupDestinationId
): BackupSnapshotRecord[] {
  try {
    const raw = localStorage.getItem(`${SNAPSHOTS_KEY_PREFIX}${destinationId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BackupSnapshotRecord[]) : [];
  } catch {
    return [];
  }
}

function parseSnapshotTimestamp(createdAt: unknown): number {
  if (typeof createdAt !== 'string') return 0;
  const parsed = Date.parse(createdAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Internal helper that MUST be called while holding `withSnapshotListLock`.
 * Re-reads the current list inside the lock so a concurrent write is never
 * overwritten, saves and verifies the metadata list in localStorage, and ONLY
 * then deletes evicted payloads from IndexedDB.
 */
export async function saveRotatingSnapshotsUnlocked(
  destinationId: BackupDestinationId,
  records: BackupSnapshotRecord[]
): Promise<SaveRotatingSnapshotsResult> {
  const currentList = readRawSnapshotRecordsForDestination(destinationId);
  const incomingMeta = records.map(toSnapshotMetadataOnly);

  const byId = new Map<string, BackupSnapshotRecord>();
  const noIdRecords: BackupSnapshotRecord[] = [];

  // Re-read existing entries first so concurrent writes aren't lost; preserve any
  // unmigrated inline payload on existing entries unless replaced by same id.
  for (const existingRec of currentList) {
    if (!existingRec || typeof existingRec !== 'object') continue;
    if (typeof existingRec.id === 'string' && existingRec.id.trim()) {
      byId.set(existingRec.id, existingRec);
    } else {
      noIdRecords.push(existingRec);
    }
  }

  for (const incomingRec of incomingMeta) {
    if (!incomingRec || typeof incomingRec !== 'object') continue;
    if (typeof incomingRec.id === 'string' && incomingRec.id.trim()) {
      byId.set(incomingRec.id, incomingRec);
    } else {
      noIdRecords.push(incomingRec);
    }
  }

  const merged = [...byId.values(), ...noIdRecords];
  const sorted = [...merged].sort(
    (a, b) =>
      parseSnapshotTimestamp(b.createdAt) - parseSnapshotTimestamp(a.createdAt)
  );
  const rotated = sorted.slice(0, MAX_ROTATING_SNAPSHOTS);
  const evictedIds = sorted
    .slice(MAX_ROTATING_SNAPSHOTS)
    .map((r) => r.id)
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0);

  const key = `${SNAPSHOTS_KEY_PREFIX}${destinationId}`;
  try {
    const serialized = JSON.stringify(rotated);
    localStorage.setItem(key, serialized);
    if (localStorage.getItem(key) !== serialized) {
      return {
        ok: false,
        rotated: rotated.map(toSnapshotMetadataOnly),
        evictedIds,
        error: 'Snapshot metadata verification failed after writing.',
      };
    }
  } catch (err) {
    return {
      ok: false,
      rotated: rotated.map(toSnapshotMetadataOnly),
      evictedIds,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to save snapshot metadata to browser storage.',
    };
  }

  // Delete evicted IndexedDB payloads ONLY after the new metadata list has been
  // saved and read back from localStorage.
  const store = getSnapshotStore();
  for (const evictedId of evictedIds) {
    await store.delete(evictedId).catch(() => {
      // Ignore cleanup errors for evicted entries
    });
  }

  return {
    ok: true,
    rotated: rotated.map(toSnapshotMetadataOnly),
    evictedIds,
  };
}

function writeMergedSafetySnapshotsListOnly(
  records: SafetySnapshotRecord[]
): SaveRotatingSnapshotsResult {
  const currentList = readRawSafetySnapshotRecords();
  const incomingMeta = records.map(
    (r) => toSnapshotMetadataOnly(r) as SafetySnapshotRecord
  );

  const byId = new Map<string, SafetySnapshotRecord>();
  const noIdRecords: SafetySnapshotRecord[] = [];

  for (const existingRec of currentList) {
    if (!existingRec || typeof existingRec !== 'object') continue;
    if (typeof existingRec.id === 'string' && existingRec.id.trim()) {
      byId.set(existingRec.id, existingRec);
    } else {
      noIdRecords.push(existingRec);
    }
  }

  for (const incomingRec of incomingMeta) {
    if (!incomingRec || typeof incomingRec !== 'object') continue;
    if (typeof incomingRec.id === 'string' && incomingRec.id.trim()) {
      byId.set(incomingRec.id, incomingRec);
    } else {
      noIdRecords.push(incomingRec);
    }
  }

  const merged = [...byId.values(), ...noIdRecords];
  const sorted = [...merged].sort(
    (a, b) =>
      parseSnapshotTimestamp(b.createdAt) - parseSnapshotTimestamp(a.createdAt)
  );
  const rotated = sorted.slice(0, MAX_SAFETY_SNAPSHOTS);
  const evictedIds = sorted
    .slice(MAX_SAFETY_SNAPSHOTS)
    .map((r) => r.id)
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0);

  try {
    const serialized = JSON.stringify(rotated);
    localStorage.setItem(SAFETY_SNAPSHOTS_KEY, serialized);
    if (localStorage.getItem(SAFETY_SNAPSHOTS_KEY) !== serialized) {
      return {
        ok: false,
        rotated: rotated.map(toSnapshotMetadataOnly),
        evictedIds,
        error: 'Safety snapshot metadata verification failed after writing.',
      };
    }
  } catch (err) {
    return {
      ok: false,
      rotated: rotated.map(toSnapshotMetadataOnly),
      evictedIds,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to save safety snapshot metadata to browser storage.',
    };
  }

  return {
    ok: true,
    rotated: rotated.map(toSnapshotMetadataOnly),
    evictedIds,
  };
}

/**
 * Internal helper that MUST be called while holding `withSnapshotListLock`.
 * Re-reads `jivanlekh_safety_snapshots_v1`, keeps the newest 3, verifies the
 * localStorage write, and ONLY then deletes evicted payloads from IndexedDB.
 */
export async function saveSafetySnapshotsUnlocked(
  records: SafetySnapshotRecord[]
): Promise<SaveRotatingSnapshotsResult> {
  const result = writeMergedSafetySnapshotsListOnly(records);
  if (!result.ok) {
    return result;
  }

  const store = getSnapshotStore();
  for (const evictedId of result.evictedIds) {
    await store.delete(evictedId).catch(() => {
      // Ignore cleanup errors for evicted entries
    });
  }

  return result;
}

export async function saveRotatingSnapshotsForDestination(
  destinationId: BackupDestinationId,
  records: BackupSnapshotRecord[]
): Promise<SaveRotatingSnapshotsResult> {
  return withSnapshotListLock(() =>
    saveRotatingSnapshotsUnlocked(destinationId, records)
  );
}

async function hydrateSnapshotWithContent(
  snapshot: BackupSnapshotRecord
): Promise<BackupSnapshotRecord> {
  await waitForLegacySnapshotMigration();
  if (snapshot.payloadJson || snapshot.encryptedEnvelope) {
    return snapshot;
  }
  const stored = await getSnapshotStore().get(snapshot.id);
  if (!stored) {
    throw new Error(
      `Snapshot content for "${snapshot.filename}" was not found in local IndexedDB storage. Restore from your remote backup or import a JSON file.`
    );
  }
  return {
    ...snapshot,
    payloadJson: stored.payloadJson,
    encryptedEnvelope: stored.encryptedEnvelope,
  };
}

export function sealWorkspaceForSafetySnapshot(
  workspace: JivanlekhWorkspaceData
): JivanlekhWorkspaceData {
  const masterKey = getOrCreateSessionMasterKey();
  const sealedNotes: NoteItem[] = (workspace.notes ?? []).map((note) => {
    if (note.unreadable) {
      return stripUnreadableNoteFields(note);
    }
    const sealed = stripUnreadableNoteFields(
      sealNoteForStorage(note, masterKey)
    );
    if (
      !sealed.encryptedPayload ||
      sealed.title !== '' ||
      sealed.content !== ''
    ) {
      throw new Error(`Note "${note.id}" could not be sealed at rest.`);
    }
    return sealed;
  });

  return {
    ...workspace,
    notes: sealedNotes,
    settings: stripDeviceOnlySettings(workspace.settings),
  };
}

export function unsealWorkspaceFromSafetySnapshot(
  workspace: JivanlekhWorkspaceData
): JivanlekhWorkspaceData {
  const masterKey = getOrCreateSessionMasterKey();
  const notes: NoteItem[] = (workspace.notes ?? []).map((note) => {
    if (!note || typeof note !== 'object' || !note.encryptedPayload) {
      return stripUnreadableNoteFields(note);
    }
    try {
      return stripUnreadableNoteFields(unsealNoteFromStorage(note, masterKey));
    } catch (err) {
      return {
        ...stripUnreadableNoteFields(note),
        unreadable: true,
        unreadableError:
          err instanceof Error ? err.message : 'Unable to decrypt note',
      };
    }
  });

  return {
    ...workspace,
    notes,
  };
}

export async function extractWorkspaceFromSnapshot(
  snapshot: BackupSnapshotRecord,
  password?: string
): Promise<JivanlekhWorkspaceData> {
  const hydrated = await hydrateSnapshotWithContent(snapshot);
  return extractWorkspaceFromBackupSnapshot(hydrated, password);
}

export async function extractWorkspaceFromSafetySnapshot(
  snapshot: BackupSnapshotRecord,
  password?: string
): Promise<JivanlekhWorkspaceData> {
  const hydrated = await hydrateSnapshotWithContent(snapshot);
  const extracted = await extractWorkspaceFromBackupSnapshot(hydrated, password);
  return unsealWorkspaceFromSafetySnapshot(extracted);
}

export async function downloadSnapshotAsFile(
  snapshot: BackupSnapshotRecord
): Promise<void> {
  const hydrated = await hydrateSnapshotWithContent(snapshot);
  downloadBackupSnapshotFile(hydrated);
}

export async function parseImportedBackupFile(
  fileText: string,
  password?: string
): Promise<JivanlekhWorkspaceData> {
  return parseImportedWorkspaceBackup(fileText, password);
}

function formatSafetySnapshotFilename(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  return `Jivanlekh-safety-before-import-${y}-${m}-${d}-${hh}${mm}.json`;
}

/**
 * Automatically creates a sealed safety snapshot of the current workspace before
 * an import/replace operation. Notes are sealed with the device master key via
 * sealNoteForStorage so no plaintext note text lands in IndexedDB, and metadata
 * is stored in `jivanlekh_safety_snapshots_v1` (newest 3 kept).
 * If sealing fails, nothing is saved and the import is blocked.
 */
export async function createPreImportSafetySnapshot(
  currentWorkspace: JivanlekhWorkspaceData
): Promise<{
  ok: boolean;
  blocked?: boolean;
  filename: string;
  warning?: string;
}> {
  const now = new Date();
  const filename = formatSafetySnapshotFilename(now);

  let sealedWorkspace: JivanlekhWorkspaceData;
  try {
    sealedWorkspace = sealWorkspaceForSafetySnapshot(currentWorkspace);
  } catch (sealErr) {
    const message =
      sealErr instanceof Error && sealErr.message
        ? `Import blocked: could not seal pre-import safety snapshot (${sealErr.message}).`
        : 'Import blocked: could not seal pre-import safety snapshot.';
    return {
      ok: false,
      blocked: true,
      filename,
      warning: message,
    };
  }

  try {
    const manifest: WorkspaceBackupManifest = {
      format: JIVANLEKH_BACKUP_FORMAT_V2,
      version: 2,
      createdAt: now.toISOString(),
      destinationId: 'local_device',
      algorithm: 'NONE',
      itemCounts: {
        notes: sealedWorkspace.notes.length,
        notebooks: sealedWorkspace.notebooks.length,
        tags: sealedWorkspace.tags.length,
        attachments: sealedWorkspace.attachments.length,
        workspaces: (sealedWorkspace.workspaces ?? []).length,
      },
      workspace: sealedWorkspace,
    };
    const sealedJson = JSON.stringify(manifest, null, 2);
    const contentHash = await sha256Hex(sealedJson);
    const sizeBytes = new TextEncoder().encode(sealedJson).length;
    const itemCount =
      sealedWorkspace.notes.length +
      sealedWorkspace.notebooks.length +
      sealedWorkspace.tags.length +
      sealedWorkspace.attachments.length;
    const noteCount = sealedWorkspace.notes.filter((n) => !n.deletedAt).length;

    const record: SafetySnapshotRecord = {
      id: `safety_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      destinationId: 'local_device',
      filename,
      createdAt: now.toISOString(),
      contentHash,
      encrypted: false,
      itemCount,
      noteCount,
      sizeBytes,
    };

    await waitForLegacySnapshotMigration();
    return await withSnapshotListLock(async () => {
      const store = getSnapshotStore();
      await store.put(record.id, { payloadJson: sealedJson });
      const readBack = await store.get(record.id);
      if (!readBack || readBack.payloadJson !== sealedJson) {
        await store.delete(record.id).catch(() => {});
        return {
          ok: false,
          filename,
          warning:
            'Safety snapshot payload verification failed in local IndexedDB storage.',
        };
      }
      const existing = listSafetySnapshots();
      const saved = await saveSafetySnapshotsUnlocked([record, ...existing]);
      if (!saved.ok) {
        await store.delete(record.id).catch(() => {});
        return {
          ok: false,
          filename,
          warning:
            saved.error ||
            'Safety snapshot could not be recorded in local browser storage.',
        };
      }
      return { ok: true, filename };
    });
  } catch (err) {
    return {
      ok: false,
      filename,
      warning:
        err instanceof Error
          ? `Could not create automatic safety snapshot: ${err.message}`
          : 'Could not create automatic safety snapshot.',
    };
  }
}

function readMigratedDestinationsFlag(): Partial<
  Record<BackupDestinationId, boolean>
> {
  try {
    const raw = localStorage.getItem(SNAPSHOTS_MIGRATED_FLAG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Partial<Record<BackupDestinationId, boolean>>;
    }
    return {};
  } catch {
    return {};
  }
}

function markDestinationMigrated(dest: BackupDestinationId): boolean {
  try {
    const current = readMigratedDestinationsFlag();
    const next = { ...current, [dest]: true };
    const serialized = JSON.stringify(next);
    localStorage.setItem(SNAPSHOTS_MIGRATED_FLAG_KEY, serialized);
    return localStorage.getItem(SNAPSHOTS_MIGRATED_FLAG_KEY) === serialized;
  } catch {
    return false;
  }
}

export function hasLegacySnapshotsToMigrate(): boolean {
  const destinations: BackupDestinationId[] = [
    'local_device',
    ...PROVIDER_CATALOG.map((p) => p.id),
    'jivanlekh_cloud' as BackupDestinationId,
  ];
  for (const dest of destinations) {
    const list = readRawSnapshotRecordsForDestination(dest);
    if (
      list.some(
        (r) =>
          Boolean(r) &&
          typeof r === 'object' &&
          !Array.isArray(r) &&
          (r.payloadJson !== undefined || r.encryptedEnvelope !== undefined)
      )
    ) {
      return true;
    }
    if (dest === 'local_device' && list.some((r) => isSafetySnapshotRecord(r))) {
      return true;
    }
  }
  return false;
}

function snapshotPayloadsMatch(
  original: SnapshotContentPayload,
  readBack: SnapshotContentPayload | null
): boolean {
  if (!readBack) return false;

  if (original.payloadJson !== readBack.payloadJson) {
    return false;
  }

  const origEnv =
    original.encryptedEnvelope === undefined
      ? undefined
      : JSON.stringify(original.encryptedEnvelope);
  const readEnv =
    readBack.encryptedEnvelope === undefined
      ? undefined
      : JSON.stringify(readBack.encryptedEnvelope);

  return origEnv === readEnv;
}

function isTimeoutError(err: unknown): boolean {
  return (
    err instanceof Error && err.message.toLowerCase().includes('timed out')
  );
}

function parseSafetyPayloadWorkspace(payloadJson: string): {
  parsed: Record<string, unknown>;
  isManifest: boolean;
  workspace: JivanlekhWorkspaceData;
} | null {
  try {
    const parsed = JSON.parse(payloadJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    const hasWrappedWorkspace =
      Boolean(obj.workspace) &&
      typeof obj.workspace === 'object' &&
      !Array.isArray(obj.workspace);
    const workspaceCandidate = hasWrappedWorkspace
      ? (obj.workspace as JivanlekhWorkspaceData)
      : (obj as unknown as JivanlekhWorkspaceData);
    if (!Array.isArray(workspaceCandidate.notes)) {
      return null;
    }
    return {
      parsed: obj,
      isManifest: hasWrappedWorkspace,
      workspace: workspaceCandidate,
    };
  } catch {
    return null;
  }
}

function hasReadableUnsealedNotes(workspace: JivanlekhWorkspaceData): boolean {
  return (workspace.notes ?? []).some(
    (note) =>
      Boolean(note) &&
      typeof note === 'object' &&
      !note.encryptedPayload &&
      (Boolean(note.title) ||
        Boolean(note.content) ||
        (Array.isArray(note.tags) && note.tags.length > 0))
  );
}

function countNonDeletedNotes(workspace: JivanlekhWorkspaceData): number {
  return (workspace.notes ?? []).filter(
    (note) => Boolean(note) && typeof note === 'object' && !note.deletedAt
  ).length;
}

async function resealSafetyContentIfNeeded(
  recId: string,
  candidateContent: SnapshotContentPayload,
  alreadyInIdb: boolean,
  store: ReturnType<typeof getSnapshotStore>
): Promise<{ handled: boolean; ok: boolean; timedOut: boolean }> {
  if (typeof candidateContent.payloadJson !== 'string') {
    return { handled: false, ok: true, timedOut: false };
  }

  const parsed = parseSafetyPayloadWorkspace(candidateContent.payloadJson);
  if (!parsed || !hasReadableUnsealedNotes(parsed.workspace)) {
    return { handled: false, ok: true, timedOut: false };
  }

  const origNonDeletedCount = countNonDeletedNotes(parsed.workspace);

  let sealedWorkspace: JivanlekhWorkspaceData;
  try {
    sealedWorkspace = sealWorkspaceForSafetySnapshot(parsed.workspace);
  } catch {
    return { handled: true, ok: false, timedOut: false };
  }

  const nextManifest = parsed.isManifest
    ? { ...parsed.parsed, workspace: sealedWorkspace }
    : sealedWorkspace;
  const resealedJson = JSON.stringify(nextManifest, null, 2);
  const nextContent: SnapshotContentPayload = { payloadJson: resealedJson };

  let wroteNewPayload = false;
  try {
    await store.put(recId, nextContent);
    wroteNewPayload = true;
    const readBack = await store.get(recId);
    if (!snapshotPayloadsMatch(nextContent, readBack)) {
      if (alreadyInIdb) {
        await store.put(recId, candidateContent).catch(() => {});
      }
      return { handled: true, ok: false, timedOut: false };
    }
    const parsedBack = parseSafetyPayloadWorkspace(readBack!.payloadJson!);
    if (
      !parsedBack ||
      countNonDeletedNotes(parsedBack.workspace) !== origNonDeletedCount ||
      hasReadableUnsealedNotes(parsedBack.workspace)
    ) {
      if (alreadyInIdb) {
        await store.put(recId, candidateContent).catch(() => {});
      }
      return { handled: true, ok: false, timedOut: false };
    }
    return { handled: true, ok: true, timedOut: false };
  } catch (err) {
    const timedOut = isTimeoutError(err);
    if (wroteNewPayload && alreadyInIdb && !timedOut) {
      await store.put(recId, candidateContent).catch(() => {});
    }
    return { handled: true, ok: false, timedOut };
  }
}

export interface LegacySnapshotMigrationResult {
  droppedMalformedCount: number;
}

/**
 * Migrates any pre-existing snapshot records that stored full payloadJson or
 * encryptedEnvelope inside localStorage into the active SnapshotStore (IndexedDB),
 * moves any existing `safety_*` records from `jivanlekh_snapshots_v1_local_device`
 * to `jivanlekh_safety_snapshots_v1` (re-sealing legacy plaintext safety copies
 * and verifying before removal from the old list), verifies every record via
 * store.get() before removing inline payloads from localStorage, and sets
 * jivanlekh_snapshots_migrated_v1 per destination.
 */
export function migrateLegacySnapshotsToStore(): Promise<LegacySnapshotMigrationResult> {
  if (activeMigrationPromise) {
    return activeMigrationPromise;
  }

  const runPromise = withSnapshotListLock(
    async (): Promise<LegacySnapshotMigrationResult> => {
      let droppedMalformedCount = 0;
      const store = getSnapshotStore();
      const available =
        typeof store.isAvailable === 'function'
          ? await store.isAvailable()
          : typeof indexedDB !== 'undefined';
      if (!available) {
        return { droppedMalformedCount: 0 };
      }

      const destinations: BackupDestinationId[] = [
        'local_device',
        ...PROVIDER_CATALOG.map((p) => p.id),
        'jivanlekh_cloud' as BackupDestinationId,
      ];

      let abortedByTimeout = false;

      for (const dest of destinations) {
        const migratedFlags = readMigratedDestinationsFlag();
        const key = `${SNAPSHOTS_KEY_PREFIX}${dest}`;

        let raw: string | null = null;
        try {
          raw = localStorage.getItem(key);
        } catch {
          continue;
        }
        if (!raw) continue;

        let list: BackupSnapshotRecord[];
        try {
          const parsed = JSON.parse(raw);
          if (!Array.isArray(parsed)) continue;
          list = parsed as BackupSnapshotRecord[];
        } catch {
          continue;
        }

        const hasInlinePayload = list.some(
          (r) =>
            Boolean(r) &&
            typeof r === 'object' &&
            !Array.isArray(r) &&
            (r.payloadJson !== undefined || r.encryptedEnvelope !== undefined)
        );

        const usedIds = new Set<string>(
          list
            .map((r) =>
              r &&
              typeof r === 'object' &&
              !Array.isArray(r) &&
              typeof r.id === 'string'
                ? r.id.trim()
                : ''
            )
            .filter(Boolean)
        );

        const updatedList: BackupSnapshotRecord[] = [];
        let destDroppedCount = 0;

        for (let index = 0; index < list.length; index++) {
          const rec = list[index];
          const isValidObject =
            Boolean(rec) && typeof rec === 'object' && !Array.isArray(rec);
          const hasPayload =
            isValidObject &&
            (rec.payloadJson !== undefined || rec.encryptedEnvelope !== undefined);
          if (!isValidObject && !hasPayload) {
            destDroppedCount += 1;
            continue;
          }

          let assignedId = typeof rec.id === 'string' ? rec.id.trim() : '';
          if (!assignedId) {
            const createdPart =
              typeof rec.createdAt === 'string' && rec.createdAt.trim()
                ? rec.createdAt.trim()
                : String(index);
            let candidate = `legacy_${dest}_${createdPart}`;
            if (usedIds.has(candidate)) {
              candidate = `legacy_${dest}_${createdPart}_${index}`;
              let suffix = 1;
              while (usedIds.has(candidate)) {
                candidate = `legacy_${dest}_${createdPart}_${index}_${suffix++}`;
              }
            }
            usedIds.add(candidate);
            assignedId = candidate;
          }
          updatedList.push(rec.id === assignedId ? rec : { ...rec, id: assignedId });
        }

        const safetyRecords =
          dest === 'local_device'
            ? updatedList.filter((r) => isSafetySnapshotRecord(r))
            : [];
        const remainingRecords =
          dest === 'local_device'
            ? updatedList.filter((r) => !isSafetySnapshotRecord(r))
            : updatedList;

        if (
          !hasInlinePayload &&
          destDroppedCount === 0 &&
          safetyRecords.length === 0
        ) {
          if (migratedFlags[dest]) continue;
          continue;
        }

        let allVerified = true;
        let timedOut = false;
        for (const rec of updatedList) {
          const hasInline =
            rec.payloadJson !== undefined || rec.encryptedEnvelope !== undefined;

          if (dest === 'local_device' && isSafetySnapshotRecord(rec)) {
            let candidateContent: SnapshotContentPayload | null = hasInline
              ? {
                  ...(rec.payloadJson !== undefined
                    ? { payloadJson: rec.payloadJson }
                    : {}),
                  ...(rec.encryptedEnvelope !== undefined
                    ? { encryptedEnvelope: rec.encryptedEnvelope }
                    : {}),
                }
              : null;
            let alreadyInIdb = false;

            if (!candidateContent) {
              try {
                candidateContent = await store.get(rec.id);
                alreadyInIdb = candidateContent !== null;
              } catch (err) {
                allVerified = false;
                if (isTimeoutError(err)) {
                  timedOut = true;
                }
                break;
              }
            }

            if (candidateContent) {
              const resealResult = await resealSafetyContentIfNeeded(
                rec.id,
                candidateContent,
                alreadyInIdb,
                store
              );
              if (resealResult.handled) {
                if (!resealResult.ok) {
                  allVerified = false;
                  timedOut = resealResult.timedOut;
                  break;
                }
                continue;
              }
            }
          }

          if (!hasInline) {
            continue;
          }

          const content: SnapshotContentPayload = {
            ...(rec.payloadJson !== undefined
              ? { payloadJson: rec.payloadJson }
              : {}),
            ...(rec.encryptedEnvelope !== undefined
              ? { encryptedEnvelope: rec.encryptedEnvelope }
              : {}),
          };
          try {
            await store.put(rec.id, content);
            const readBack = await store.get(rec.id);
            if (!snapshotPayloadsMatch(content, readBack)) {
              allVerified = false;
              break;
            }
          } catch (err) {
            allVerified = false;
            if (isTimeoutError(err)) {
              timedOut = true;
            }
            break;
          }
        }

        if (!allVerified) {
          // Leave localStorage lists untouched and do NOT set migration flag so next start retries
          if (timedOut) {
            abortedByTimeout = true;
            break;
          }
          continue;
        }

        if (safetyRecords.length > 0) {
          let rawSafetyBefore: string | null = null;
          try {
            rawSafetyBefore = localStorage.getItem(SAFETY_SNAPSHOTS_KEY);
          } catch {
            continue;
          }

          const safetySave = writeMergedSafetySnapshotsListOnly(safetyRecords);
          if (!safetySave.ok) {
            try {
              if (rawSafetyBefore === null) {
                localStorage.removeItem(SAFETY_SNAPSHOTS_KEY);
              } else {
                localStorage.setItem(SAFETY_SNAPSHOTS_KEY, rawSafetyBefore);
              }
            } catch {
              // Ignore rollback failure
            }
            continue;
          }

          try {
            const metaOnly = remainingRecords.map(toSnapshotMetadataOnly);
            const serialized = JSON.stringify(metaOnly);
            localStorage.setItem(key, serialized);
            if (localStorage.getItem(key) !== serialized) {
              try {
                localStorage.setItem(key, raw);
              } catch {
                // Ignore restore failure
              }
              try {
                if (rawSafetyBefore === null) {
                  localStorage.removeItem(SAFETY_SNAPSHOTS_KEY);
                } else {
                  localStorage.setItem(SAFETY_SNAPSHOTS_KEY, rawSafetyBefore);
                }
              } catch {
                // Ignore rollback failure
              }
              continue;
            }
          } catch {
            try {
              if (rawSafetyBefore === null) {
                localStorage.removeItem(SAFETY_SNAPSHOTS_KEY);
              } else {
                localStorage.setItem(SAFETY_SNAPSHOTS_KEY, rawSafetyBefore);
              }
            } catch {
              // Ignore rollback failure
            }
            continue;
          }

          for (const evictedId of safetySave.evictedIds) {
            await store.delete(evictedId).catch(() => {
              // Ignore cleanup errors for evicted entries
            });
          }
        } else {
          try {
            const metaOnly = remainingRecords.map(toSnapshotMetadataOnly);
            const serialized = JSON.stringify(metaOnly);
            localStorage.setItem(key, serialized);
            if (localStorage.getItem(key) !== serialized) {
              try {
                localStorage.setItem(key, raw);
              } catch {
                // Ignore restore failure
              }
              continue;
            }
          } catch {
            continue;
          }
        }

        droppedMalformedCount += destDroppedCount;
        markDestinationMigrated(dest);
      }

      // Also re-seal any legacy unsealed safety_* records already in jivanlekh_safety_snapshots_v1
      if (!abortedByTimeout) {
        const existingSafetyRecords = readRawSafetySnapshotRecords();
        for (const rec of existingSafetyRecords) {
          if (!isSafetySnapshotRecord(rec)) continue;
          let storedContent: SnapshotContentPayload | null = null;
          let alreadyInIdb = false;
          if (rec.payloadJson !== undefined) {
            storedContent = { payloadJson: rec.payloadJson };
          } else {
            try {
              storedContent = await store.get(rec.id);
              alreadyInIdb = storedContent !== null;
            } catch (err) {
              if (isTimeoutError(err)) {
                break;
              }
              continue;
            }
          }
          if (!storedContent) continue;
          const resealResult = await resealSafetyContentIfNeeded(
            rec.id,
            storedContent,
            alreadyInIdb,
            store
          );
          if (resealResult.timedOut) {
            break;
          }
        }
      }

      return { droppedMalformedCount };
    }
  ).finally(() => {
    if (activeMigrationPromise === runPromise) {
      activeMigrationPromise = null;
    }
  });

  activeMigrationPromise = runPromise;
  return runPromise;
}
