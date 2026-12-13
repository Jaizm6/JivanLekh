import type {
  BackupDestinationId,
  BackupSnapshotRecord,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  ProviderConnectionState,
} from '../types/jivanlekh';
import {
  BackupImportError,
  detectJivanlekhBackupPayload,
  downloadBackupSnapshotFile,
  extractWorkspaceFromBackupSnapshot,
  formatBackupPreviewCounts,
  inspectWorkspaceBackupFile,
  parseImportedWorkspaceBackup,
  serializeWorkspaceBackupManifest,
  type WorkspaceBackupPreview,
} from './backupExportImport';
import { sha256Hex } from './cryptoBackup';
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
    id: 'jivanlekh_cloud',
    name: 'Jivanlekh Cloud',
    subtitle: 'Google OAuth appDataFolder sync & Pro account',
    badge: 'Cloud',
  },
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
const SNAPSHOTS_KEY_PREFIX = 'jivanlekh_snapshots_v1_';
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

export function getProviderName(id: BackupDestinationId | 'none'): string {
  if (id === 'none') return 'None';
  if (id === 'local_device') return 'Local Device';
  return PROVIDER_CATALOG.find((p) => p.id === id)?.name ?? id;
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

export function listBackupSnapshotsForDestination(
  destinationId: BackupDestinationId
): BackupSnapshotRecord[] {
  try {
    const raw = localStorage.getItem(`${SNAPSHOTS_KEY_PREFIX}${destinationId}`);
    if (!raw) return [];
    const list = JSON.parse(raw) as BackupSnapshotRecord[];
    return Array.isArray(list) ? list.map(toSnapshotMetadataOnly) : [];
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

export async function extractWorkspaceFromSnapshot(
  snapshot: BackupSnapshotRecord,
  password?: string
): Promise<JivanlekhWorkspaceData> {
  const hydrated = await hydrateSnapshotWithContent(snapshot);
  return extractWorkspaceFromBackupSnapshot(hydrated, password);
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
 * Automatically creates a safety snapshot of the current workspace before an
 * import/replace operation. Stores the payload in IndexedDB SnapshotStore and
 * metadata in local_device rotating snapshots so it can be restored anytime
 * from Sync & Backup -> Local Device Backups -> Restore.
 */
export async function createPreImportSafetySnapshot(
  currentWorkspace: JivanlekhWorkspaceData
): Promise<{ ok: boolean; filename: string; warning?: string }> {
  const now = new Date();
  const filename = formatSafetySnapshotFilename(now);
  try {
    const { plaintextJson, itemCount } = serializeWorkspaceBackupManifest(
      currentWorkspace,
      'local_device',
      now
    );
    const contentHash = await sha256Hex(plaintextJson);
    const sizeBytes = new TextEncoder().encode(plaintextJson).length;
    const record: BackupSnapshotRecord = {
      id: `safety_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      destinationId: 'local_device',
      filename,
      createdAt: now.toISOString(),
      contentHash,
      encrypted: false,
      itemCount,
      sizeBytes,
    };

    await waitForLegacySnapshotMigration();
    return await withSnapshotListLock(async () => {
      const store = getSnapshotStore();
      await store.put(record.id, { payloadJson: plaintextJson });
      const existing = listBackupSnapshotsForDestination('local_device');
      const saved = await saveRotatingSnapshotsUnlocked('local_device', [
        record,
        ...existing,
      ]);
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

export interface LegacySnapshotMigrationResult {
  droppedMalformedCount: number;
}

/**
 * Migrates any pre-existing snapshot records that stored full payloadJson or
 * encryptedEnvelope inside localStorage into the active SnapshotStore (IndexedDB),
 * verifying every record via store.get() before removing inline payloads from
 * localStorage and setting jivanlekh_snapshots_migrated_v1 per destination.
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
    ];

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
            r && typeof r === 'object' && !Array.isArray(r) && typeof r.id === 'string'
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

      if (!hasInlinePayload && destDroppedCount === 0) {
        if (migratedFlags[dest]) continue;
        continue;
      }

      let allVerified = true;
      for (const rec of updatedList) {
        if (
          rec.payloadJson === undefined &&
          rec.encryptedEnvelope === undefined
        ) {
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
        } catch {
          allVerified = false;
          break;
        }
      }

      if (!allVerified) {
        // Leave localStorage untouched and do NOT set migration flag so next start retries
        continue;
      }

      try {
        const metaOnly = updatedList.map(toSnapshotMetadataOnly);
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

      droppedMalformedCount += destDroppedCount;
      markDestinationMigrated(dest);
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
