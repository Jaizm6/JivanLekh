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
import { getSnapshotStore } from './snapshotStore';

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

export function saveRotatingSnapshotsForDestination(
  destinationId: BackupDestinationId,
  records: BackupSnapshotRecord[]
): SaveRotatingSnapshotsResult {
  const metadataRecords = records.map(toSnapshotMetadataOnly);
  const sorted = [...metadataRecords].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
  const rotated = sorted.slice(0, MAX_ROTATING_SNAPSHOTS);
  const evictedIds = sorted.slice(MAX_ROTATING_SNAPSHOTS).map((r) => r.id);

  try {
    const key = `${SNAPSHOTS_KEY_PREFIX}${destinationId}`;
    const serialized = JSON.stringify(rotated);
    localStorage.setItem(key, serialized);
    if (localStorage.getItem(key) !== serialized) {
      return {
        ok: false,
        rotated,
        evictedIds,
        error: 'Snapshot metadata verification failed after writing.',
      };
    }
  } catch (err) {
    return {
      ok: false,
      rotated,
      evictedIds,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to save snapshot metadata to browser storage.',
    };
  }

  // Best-effort cleanup of evicted snapshot payloads from SnapshotStore
  const store = getSnapshotStore();
  for (const evictedId of evictedIds) {
    void store.delete(evictedId).catch(() => {
      // Ignore cleanup errors for evicted entries
    });
  }

  return { ok: true, rotated, evictedIds };
}

async function hydrateSnapshotWithContent(
  snapshot: BackupSnapshotRecord
): Promise<BackupSnapshotRecord> {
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

    await getSnapshotStore().put(record.id, { payloadJson: plaintextJson });
    const existing = listBackupSnapshotsForDestination('local_device');
    const saved = saveRotatingSnapshotsForDestination('local_device', [
      record,
      ...existing,
    ]);
    if (!saved.ok) {
      return {
        ok: false,
        filename,
        warning:
          saved.error ||
          'Safety snapshot could not be recorded in local browser storage.',
      };
    }
    return { ok: true, filename };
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

/**
 * Migrates any pre-existing snapshot records that stored full payloadJson or
 * encryptedEnvelope inside localStorage into the active SnapshotStore (IndexedDB),
 * rewriting localStorage with metadata only.
 */
export async function migrateLegacySnapshotsToStore(): Promise<void> {
  const destinations: BackupDestinationId[] = [
    'local_device',
    ...PROVIDER_CATALOG.map((p) => p.id),
  ];
  const store = getSnapshotStore();

  for (const dest of destinations) {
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
      (r) => Boolean(r?.payloadJson) || Boolean(r?.encryptedEnvelope)
    );
    if (!hasInlinePayload) continue;

    let allMoved = true;
    for (const rec of list) {
      if (!rec?.id) continue;
      if (rec.payloadJson || rec.encryptedEnvelope) {
        try {
          await store.put(rec.id, {
            payloadJson: rec.payloadJson,
            encryptedEnvelope: rec.encryptedEnvelope,
          });
        } catch {
          allMoved = false;
        }
      }
    }

    if (allMoved) {
      try {
        const metaOnly = list.map(toSnapshotMetadataOnly);
        localStorage.setItem(key, JSON.stringify(metaOnly));
      } catch {
        // Ignore storage errors during background cleanup
      }
    }
  }
}
