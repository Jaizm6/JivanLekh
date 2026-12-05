import type {
  BackupDestinationId,
  BackupSnapshotRecord,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
} from '../types/jivanlekh';
import {
  downloadBackupSnapshotFile,
  extractWorkspaceFromBackupSnapshot,
  parseImportedWorkspaceBackup,
} from './backupExportImport';

export interface ProviderMeta {
  id: ConcreteProviderId;
  name: string;
  subtitle: string;
  badge?: string;
  advanced?: boolean;
}

export const PROVIDER_CATALOG: ProviderMeta[] = [
  {
    id: 'jivanlekh_cloud',
    name: 'Jivanlekh Cloud',
    subtitle: 'Google OAuth encrypted appDataFolder sync & Pro account',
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
    subtitle: 'Zero-knowledge MEGA cloud drive',
  },
  {
    id: 's3',
    name: 'S3 / MinIO',
    subtitle: 'Custom S3-compatible object bucket',
    badge: 'Advanced',
    advanced: true,
  },
];

export const MAX_ROTATING_SNAPSHOTS = 5;
const SNAPSHOTS_KEY_PREFIX = 'jivanlekh_snapshots_v1_';

export function getProviderName(id: BackupDestinationId | 'none'): string {
  if (id === 'none') return 'None';
  if (id === 'local_device') return 'Local Device';
  return PROVIDER_CATALOG.find((p) => p.id === id)?.name ?? id;
}

export function listBackupSnapshotsForDestination(
  destinationId: BackupDestinationId
): BackupSnapshotRecord[] {
  try {
    const raw = localStorage.getItem(`${SNAPSHOTS_KEY_PREFIX}${destinationId}`);
    if (!raw) return [];
    const list = JSON.parse(raw) as BackupSnapshotRecord[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveRotatingSnapshotsForDestination(
  destinationId: BackupDestinationId,
  records: BackupSnapshotRecord[]
): BackupSnapshotRecord[] {
  const sorted = [...records].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
  const rotated = sorted.slice(0, MAX_ROTATING_SNAPSHOTS);
  localStorage.setItem(
    `${SNAPSHOTS_KEY_PREFIX}${destinationId}`,
    JSON.stringify(rotated)
  );
  return rotated;
}

export async function extractWorkspaceFromSnapshot(
  snapshot: BackupSnapshotRecord,
  password?: string
): Promise<JivanlekhWorkspaceData> {
  return extractWorkspaceFromBackupSnapshot(snapshot, password);
}

export function downloadSnapshotAsFile(snapshot: BackupSnapshotRecord): void {
  downloadBackupSnapshotFile(snapshot);
}

export async function parseImportedBackupFile(
  fileText: string,
  password?: string
): Promise<JivanlekhWorkspaceData> {
  return parseImportedWorkspaceBackup(fileText, password);
}

