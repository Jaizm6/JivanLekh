import type {
  BackupDestinationId,
  BackupSnapshotRecord,
  BackupSnapshotResult,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  ProviderConnectionState,
  RemoteVaultMeta,
  SyncKeyCheckValue,
} from '../types/jivanlekh';
import {
  clearGoogleAccessToken,
  getGoogleAccessToken,
} from './googleAuth';
import {
  assertSyncKeyVerifiedForPush,
  deserializeWorkspaceFromSync,
  encryptBackupPayload,
  formatBackupFilename,
  normalizeBackupPassword,
  serializeWorkspaceForSync,
  sha256Hex,
  stripDeviceOnlySettings,
  type SyncDeserializeResult,
} from './cryptoBackup';
import {
  formatFilenamePreciseStamp,
  sortByTimestampDesc,
} from './dateFormat';
import {
  serializeEncryptedBackupFile,
  serializeWorkspaceBackupManifest,
} from './backupExportImport';
import {
  cacheAttachmentMetadataPayloads,
  hydrateWorkspaceAttachments,
} from './attachmentStore';
import {
  getProviderName,
  isProviderComingSoon,
  isSecondaryBackupOnlyProvider,
  listBackupSnapshotsForDestination,
  MAX_ROTATING_SNAPSHOTS,
  saveRotatingSnapshotsUnlocked,
  waitForLegacySnapshotMigration,
  withSnapshotListLock,
} from './providerCatalog';
import {
  loadLocalDirectoryHandle,
  readFileFromDirectoryHandle,
  writeFileToDirectoryHandle,
} from './localFolderStore';
import { measure, measureAsync } from './perf';
import {
  getSnapshotStore,
  type SnapshotContentPayload,
} from './snapshotStore';
import {
  clearStorageFailure,
  isQuotaExceededError,
  reportStorageFailure,
  type StorageWriteResult,
  writeLocalStorageVerified,
} from './storageErrors';

export {
  downloadSnapshotAsFile,
  extractWorkspaceFromSnapshot,
  getProviderName,
  hasConnectedPrimaryProvider,
  isProviderComingSoon,
  isSecondaryBackupOnlyProvider,
  listBackupSnapshotsForDestination,
  MAX_ROTATING_SNAPSHOTS,
  migrateLegacySnapshotsToStore,
  parseImportedBackupFile,
  PROVIDER_CATALOG,
  type ProviderMeta,
} from './providerCatalog';

const REMOTE_VAULT_PREFIX = 'jivanlekh_remote_vault_v1_';

// ============================================================================
// GOOGLE DRIVE (Direct User-Owned Google OAuth appDataFolder + Backups Folder)
// ============================================================================

function resolveGoogleToken(provider?: ProviderConnectionState): string | null {
  return getGoogleAccessToken() || provider?.credentials?.accessToken || null;
}

async function parseDriveError(res: Response): Promise<string> {
  if (res.status === 401) {
    clearGoogleAccessToken();
    return 'Google login expired, tap to reconnect';
  }
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    if (json?.error?.message) {
      return `Google Drive error (${res.status}): ${json.error.message}`;
    }
  } catch {
    // ignore JSON parse errors
  }
  return `Google Drive request failed (HTTP ${res.status}).`;
}

async function uploadMultipartDriveFile(
  accessToken: string,
  metadata: Record<string, unknown>,
  content: string,
  existingFileId?: string
): Promise<string> {
  if (existingFileId) {
    const res = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: content,
      }
    );
    if (!res.ok) {
      throw new Error(await parseDriveError(res));
    }
    const json = (await res.json()) as { id?: string };
    return json.id || existingFileId;
  }

  const boundary = 'jivanlekh_boundary_' + Date.now();
  const metaJson = JSON.stringify(metadata);
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaJson}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
  const res = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipart,
    }
  );
  if (!res.ok) {
    throw new Error(await parseDriveError(res));
  }
  const json = (await res.json()) as { id: string };
  return json.id;
}

async function ensureVisibleDriveBackupFolder(
  accessToken: string
): Promise<string | null> {
  try {
    const q = encodeURIComponent(
      "name='Jivanlekh Backups' and mimeType='application/vnd.google-apps.folder' and trashed=false"
    );
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!listRes.ok) return null;
    const listJson = (await listRes.json()) as {
      files?: { id: string; name: string }[];
    };
    if (listJson.files && listJson.files.length > 0) {
      return listJson.files[0].id;
    }

    const createRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?fields=id`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Jivanlekh Backups',
          mimeType: 'application/vnd.google-apps.folder',
        }),
      }
    );
    if (!createRes.ok) return null;
    const created = (await createRes.json()) as { id?: string };
    return created.id ?? null;
  } catch {
    return null;
  }
}

async function tryGoogleAppDataPush(
  accessToken: string | null,
  filename: string,
  serializedBody: string
): Promise<void> {
  if (!accessToken) {
    throw new Error('Google login expired, tap to reconnect');
  }
  const q = encodeURIComponent(`name='${filename}'`);
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!listRes.ok) {
    throw new Error(await parseDriveError(listRes));
  }
  const listJson = (await listRes.json()) as {
    files?: { id: string; name: string }[];
  };
  const existingId = listJson.files?.[0]?.id;
  await uploadMultipartDriveFile(
    accessToken,
    {
      name: filename,
      parents: ['appDataFolder'],
    },
    serializedBody,
    existingId
  );
}

async function tryGoogleAppDataPull(
  accessToken: string | null,
  filename: string
): Promise<string | null> {
  if (!accessToken) {
    throw new Error('Google login expired, tap to reconnect');
  }
  const q = encodeURIComponent(`name='${filename}'`);
  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!listRes.ok) {
    throw new Error(await parseDriveError(listRes));
  }
  const listJson = (await listRes.json()) as {
    files?: { id: string }[];
  };
  const fileId = listJson.files?.[0]?.id;
  if (!fileId) return null;
  const fileRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!fileRes.ok) {
    throw new Error(await parseDriveError(fileRes));
  }
  return await fileRes.text();
}

async function uploadGoogleDriveBackupSnapshot(
  accessToken: string | null,
  filename: string,
  content: string,
  includeVisibleFolder: boolean,
  appPropertyKey: 'jivanlekhBackup' | 'jivanlekhCloudBackup'
): Promise<void> {
  if (!accessToken) {
    throw new Error('Google login expired, tap to reconnect');
  }

  // 1. Always save into appDataFolder (private encrypted/app storage)
  await uploadMultipartDriveFile(
    accessToken,
    {
      name: filename,
      parents: ['appDataFolder'],
      appProperties: { [appPropertyKey]: 'true' },
    },
    content
  );

  // 2. Also save into visible "Jivanlekh Backups" folder in My Drive if requested
  if (includeVisibleFolder) {
    const folderId = await ensureVisibleDriveBackupFolder(accessToken);
    if (folderId) {
      await uploadMultipartDriveFile(
        accessToken,
        {
          name: filename,
          parents: [folderId],
        },
        content
      );
    }
  }

  // 3. Rotate old appDataFolder backups beyond MAX_ROTATING_SNAPSHOTS (5)
  try {
    const q = encodeURIComponent(
      `appProperties has { key='${appPropertyKey}' and value='true' }`
    );
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&orderBy=createdTime%20desc&fields=files(id,name,createdTime)`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (listRes.ok) {
      const listJson = (await listRes.json()) as {
        files?: { id: string }[];
      };
      const stale = (listJson.files ?? []).slice(MAX_ROTATING_SNAPSHOTS);
      await Promise.all(
        stale.map((f) =>
          fetch(`https://www.googleapis.com/drive/v3/files/${f.id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${accessToken}` },
          })
        )
      );
    }
  } catch {
    // Non-fatal cleanup
  }
}

// ============================================================================
// DROPBOX & WEBDAV & LOCAL MIRROR
// ============================================================================

export async function verifyDropboxToken(
  accessToken: string
): Promise<{ email?: string; name?: string }> {
  const token = accessToken.trim();
  if (!token) throw new Error('Dropbox access token is required.');
  const res = await fetch(
    'https://api.dropboxapi.com/2/users/get_current_account',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  if (!res.ok) {
    throw new Error(
      res.status === 401
        ? 'Invalid or expired Dropbox access token.'
        : `Dropbox verification failed (HTTP ${res.status}).`
    );
  }
  const json = (await res.json()) as {
    email?: string;
    name?: { display_name?: string };
  };
  return { email: json.email, name: json.name?.display_name };
}

export function readRemoteVaultMeta(
  providerId: ConcreteProviderId
): RemoteVaultMeta | null {
  try {
    const raw = localStorage.getItem(`${REMOTE_VAULT_PREFIX}${providerId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RemoteVaultMeta>;
    if (
      typeof parsed?.hash === 'string' &&
      typeof parsed?.timestamp === 'string' &&
      Object.keys(parsed).length === 2
    ) {
      return { hash: parsed.hash, timestamp: parsed.timestamp };
    }
    return null;
  } catch {
    return null;
  }
}

const REMOTE_VAULT_META_FAILURE_LABEL = 'Remote sync metadata';
const REMOTE_VAULT_META_DEDUPE_MS = 60_000;
const lastRemoteMetaFailureByLabel = new Map<string, number>();

export function resetRemoteVaultMetaFailureDedupeForTests(): void {
  lastRemoteMetaFailureByLabel.clear();
}

function reportRemoteVaultMetaFailure(res: StorageWriteResult): void {
  const label = REMOTE_VAULT_META_FAILURE_LABEL;
  const now = Date.now();
  const lastReportedAt = lastRemoteMetaFailureByLabel.get(label);
  if (
    lastReportedAt !== undefined &&
    now - lastReportedAt < REMOTE_VAULT_META_DEDUPE_MS
  ) {
    return;
  }
  lastRemoteMetaFailureByLabel.set(label, now);
  reportStorageFailure(
    label,
    res.error || 'Failed to store remote sync metadata.',
    { quotaExceeded: res.quotaExceeded }
  );
}

function handleRemoteVaultMetaResult(res: StorageWriteResult): void {
  if (res.ok) {
    lastRemoteMetaFailureByLabel.delete(REMOTE_VAULT_META_FAILURE_LABEL);
    clearStorageFailure(REMOTE_VAULT_META_FAILURE_LABEL);
  } else {
    reportRemoteVaultMetaFailure(res);
  }
}

export async function writeRemoteVaultMeta(
  providerId: ConcreteProviderId,
  rawPayloadText: string
): Promise<StorageWriteResult> {
  try {
    const hash = await sha256Hex(rawPayloadText);
    const meta: RemoteVaultMeta = {
      hash,
      timestamp: new Date().toISOString(),
    };
    return writeLocalStorageVerified(
      `${REMOTE_VAULT_PREFIX}${providerId}`,
      JSON.stringify(meta)
    );
  } catch (err) {
    return {
      ok: false,
      quotaExceeded: isQuotaExceededError(err),
      error:
        err instanceof Error
          ? err.message
          : 'Failed to store remote sync metadata.',
      bytesWritten: 0,
    };
  }
}

/**
 * Cleans up legacy bloated full-workspace copies under jivanlekh_remote_vault_v1_*
 * (replacing real provider mirrors with { hash, timestamp } and removing fake MEGA/S3 mirrors).
 */
export async function compactLegacyRemoteVaultMirrors(): Promise<void> {
  const realProviders: ConcreteProviderId[] = [
    'gdrive',
    'dropbox',
    'webdav',
    'local_folder',
  ];
  const secondaryOrRetiredProviders: string[] = ['jivanlekh_cloud', 'mega', 's3'];

  for (const id of secondaryOrRetiredProviders) {
    try {
      localStorage.removeItem(`${REMOTE_VAULT_PREFIX}${id}`);
    } catch {
      // Ignore cleanup errors
    }
  }

  for (const id of realProviders) {
    const key = `${REMOTE_VAULT_PREFIX}${id}`;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      if (readRemoteVaultMeta(id)) continue;
      const hash = await sha256Hex(raw);
      const compact: RemoteVaultMeta = {
        hash,
        timestamp: new Date().toISOString(),
      };
      localStorage.setItem(key, JSON.stringify(compact));
    } catch {
      try {
        localStorage.removeItem(key);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

async function tryDropboxUploadPath(
  accessToken: string | undefined,
  dropboxPath: string,
  payloadString: string
): Promise<void> {
  if (!accessToken) {
    throw new Error('Dropbox access token is missing. Reconnect Dropbox.');
  }
  const res = await fetch('https://content.dropboxapi.com/2/files/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/octet-stream',
      'Dropbox-API-Arg': JSON.stringify({
        path: dropboxPath,
        mode: 'overwrite',
        autorename: false,
        mute: true,
      }),
    },
    body: payloadString,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      res.status === 401
        ? 'Dropbox access token expired — reconnect Dropbox.'
        : `Dropbox upload failed (HTTP ${res.status}): ${errText.slice(0, 120)}`
    );
  }
}

async function tryDropboxPull(
  accessToken: string | undefined
): Promise<string | null> {
  if (!accessToken) {
    throw new Error('Dropbox access token is missing. Reconnect Dropbox.');
  }
  const res = await fetch('https://content.dropboxapi.com/2/files/download', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Dropbox-API-Arg': JSON.stringify({ path: '/jivanlekh-sync.json' }),
    },
  });
  if (res.status === 409) {
    const errText = await res.text().catch(() => '');
    if (errText.includes('not_found')) {
      // Genuine file-not-found on first sync
      return null;
    }
    throw new Error(
      `Dropbox download failed (HTTP 409): ${errText.slice(0, 120)}`
    );
  }
  if (!res.ok) {
    throw new Error(
      res.status === 401
        ? 'Dropbox access token expired — reconnect Dropbox.'
        : `Dropbox download failed (HTTP ${res.status}).`
    );
  }
  return await res.text();
}

async function tryWebDavPutFile(
  baseUrl: string | undefined,
  username: string | undefined,
  password: string | undefined,
  filename: string,
  body: string
): Promise<void> {
  if (!baseUrl) {
    throw new Error('WebDAV URL is missing. Reconnect WebDAV.');
  }
  const targetUrl = baseUrl.endsWith('.json')
    ? baseUrl
    : `${baseUrl.replace(/\/$/, '')}/${filename}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (username) {
    headers.Authorization = `Basic ${btoa(`${username}:${password ?? ''}`)}`;
  }
  const res = await fetch(targetUrl, {
    method: 'PUT',
    headers,
    body,
  });
  if (!res.ok) {
    throw new Error(`WebDAV upload failed (HTTP ${res.status}).`);
  }
}

async function tryWebDavPull(
  url: string | undefined,
  username: string | undefined,
  password: string | undefined
): Promise<string | null> {
  if (!url) {
    throw new Error('WebDAV URL is missing. Reconnect WebDAV.');
  }
  const targetUrl = url.endsWith('.json')
    ? url
    : `${url.replace(/\/$/, '')}/jivanlekh-sync.json`;
  const headers: Record<string, string> = {};
  if (username) {
    headers.Authorization = `Basic ${btoa(`${username}:${password ?? ''}`)}`;
  }
  const res = await fetch(targetUrl, { method: 'GET', headers });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`WebDAV download failed (HTTP ${res.status}).`);
  }
  return await res.text();
}

const MAX_REPLACED_SYNC_ARCHIVES = 3;

export interface RemoteSyncArchiveResult {
  archived: boolean;
  archiveName: string | null;
}

export function formatSyncArchiveFilename(
  syncBaseName: 'jivanlekh-sync',
  now = new Date()
): string {
  const stamp = formatFilenamePreciseStamp(now);
  return `${syncBaseName}.replaced-${stamp}.json`;
}

export function isSyncArchiveFilename(
  name: string,
  syncBaseName: 'jivanlekh-sync'
): boolean {
  if (!name.startsWith(`${syncBaseName}.replaced-`) || !name.endsWith('.json')) {
    return false;
  }
  const stamp = name.slice(`${syncBaseName}.replaced-`.length, -'.json'.length);
  // Recognize both new DD-MM-YYYY-HHmmss-SSS and legacy ISO YYYY-MM-DDTHH-mm-ss-SSSZ stamps
  return (
    /^\d{2}-\d{2}-\d{4}-\d{6}-\d{3}$/.test(stamp) ||
    /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/i.test(stamp)
  );
}

/** Picks stale archives beyond keepCount using metadata timestamps (never filenames). */
export function selectStaleArchivesByTimestamp<T>(
  items: readonly T[],
  getTimestampMs: (item: T) => number,
  keepCount: number = MAX_REPLACED_SYNC_ARCHIVES
): T[] {
  return sortByTimestampDesc(items, getTimestampMs).slice(keepCount);
}

async function tryGoogleDriveSyncArchive(
  accessToken: string | null,
  syncBaseName: 'jivanlekh-sync'
): Promise<RemoteSyncArchiveResult> {
  if (!accessToken) {
    throw new Error('Google login expired, tap to reconnect');
  }
  const syncFilename = `${syncBaseName}.json`;
  const rawText = await tryGoogleAppDataPull(accessToken, syncFilename);
  if (rawText === null) {
    return { archived: false, archiveName: null };
  }

  const folderId = await ensureVisibleDriveBackupFolder(accessToken);
  if (!folderId) {
    throw new Error(
      'Could not access the "Jivanlekh Backups" folder in Google Drive.'
    );
  }

  const archiveFilename = formatSyncArchiveFilename(syncBaseName);
  await uploadMultipartDriveFile(
    accessToken,
    {
      name: archiveFilename,
      parents: [folderId],
    },
    rawText
  );

  // Best-effort retention of the 3 newest archives matching the archive naming pattern
  try {
    const q = encodeURIComponent(
      `'${folderId}' in parents and name contains '${syncBaseName}.replaced-' and trashed=false`
    );
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?spaces=drive&q=${q}&orderBy=createdTime%20desc&fields=files(id,name,createdTime,modifiedTime)`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (listRes.ok) {
      const listJson = (await listRes.json()) as {
        files?: {
          id: string;
          name: string;
          createdTime?: string;
          modifiedTime?: string;
        }[];
      };
      const matched = (listJson.files ?? []).filter((f) =>
        isSyncArchiveFilename(f.name, syncBaseName)
      );
      const stale = selectStaleArchivesByTimestamp(matched, (f) =>
        Date.parse(f.createdTime || f.modifiedTime || '')
      );
      await Promise.all(
        stale.map((f) =>
          fetch(`https://www.googleapis.com/drive/v3/files/${f.id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${accessToken}` },
          })
        )
      );
    }
  } catch {
    // Non-fatal archive cleanup
  }

  return {
    archived: true,
    archiveName: `Jivanlekh Backups/${archiveFilename}`,
  };
}

async function tryDropboxArchiveSyncFile(
  accessToken: string | undefined
): Promise<RemoteSyncArchiveResult> {
  const rawText = await tryDropboxPull(accessToken);
  if (rawText === null) {
    return { archived: false, archiveName: null };
  }

  const archiveFilename = formatSyncArchiveFilename('jivanlekh-sync');
  const archivePath = `/backups/${archiveFilename}`;
  await tryDropboxUploadPath(accessToken, archivePath, rawText);

  // Best-effort retention of the 3 newest archives in /backups/ matching the archive naming pattern
  try {
    const listRes = await fetch(
      'https://api.dropboxapi.com/2/files/list_folder',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ path: '/backups' }),
      }
    );
    if (listRes.ok) {
      const listJson = (await listRes.json()) as {
        entries?: Array<{
          '.tag'?: string;
          name: string;
          path_lower?: string;
          server_modified?: string;
          client_modified?: string;
        }>;
      };
      const matched = (listJson.entries ?? []).filter(
        (entry) =>
          entry['.tag'] === 'file' &&
          isSyncArchiveFilename(entry.name, 'jivanlekh-sync')
      );
      const stale = selectStaleArchivesByTimestamp(matched, (entry) =>
        Date.parse(entry.server_modified || entry.client_modified || '')
      );
      await Promise.all(
        stale.map((entry) =>
          fetch('https://api.dropboxapi.com/2/files/delete_v2', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              path: entry.path_lower || `/backups/${entry.name}`,
            }),
          })
        )
      );
    }
  } catch {
    // Non-fatal archive cleanup
  }

  return { archived: true, archiveName: archivePath };
}

async function tryWebDavArchiveSyncFile(
  baseUrl: string | undefined,
  username: string | undefined,
  password: string | undefined
): Promise<RemoteSyncArchiveResult> {
  const rawText = await tryWebDavPull(baseUrl, username, password);
  if (rawText === null) {
    return { archived: false, archiveName: null };
  }
  if (!baseUrl) {
    throw new Error('WebDAV URL is missing. Reconnect WebDAV.');
  }

  const dirUrl = baseUrl.endsWith('.json')
    ? baseUrl.slice(0, Math.max(0, baseUrl.lastIndexOf('/'))) ||
      baseUrl.replace(/\/$/, '')
    : baseUrl.replace(/\/$/, '');

  const archiveFilename = formatSyncArchiveFilename('jivanlekh-sync');
  await tryWebDavPutFile(dirUrl, username, password, archiveFilename, rawText);

  let folderLabel = 'WebDAV folder';
  try {
    const pathname = new URL(dirUrl).pathname.replace(/\/$/, '');
    if (pathname) {
      folderLabel = pathname;
    }
  } catch {
    folderLabel = dirUrl;
  }

  return {
    archived: true,
    archiveName: `${folderLabel}/${archiveFilename}`,
  };
}

type DirectoryHandleArchiveOps = FileSystemDirectoryHandle & {
  values?: () => AsyncIterable<FileSystemHandle>;
  removeEntry?: (name: string) => Promise<void>;
};

async function tryLocalFolderArchiveSyncFile(): Promise<RemoteSyncArchiveResult> {
  const dirHandle = await loadLocalDirectoryHandle('sync_local_folder');
  if (!dirHandle) {
    throw new Error(
      'No sync folder chosen. Reconnect Local / Syncthing folder and browse to select a folder.'
    );
  }
  const existingText = await readFileFromDirectoryHandle(
    dirHandle,
    'jivanlekh-sync.json'
  );
  if (existingText === null) {
    return { archived: false, archiveName: null };
  }

  const archiveFilename = formatSyncArchiveFilename('jivanlekh-sync');
  await writeFileToDirectoryHandle(dirHandle, archiveFilename, existingText);

  // Best-effort retention of the 3 newest archives matching the archive naming pattern
  try {
    const ops = dirHandle as DirectoryHandleArchiveOps;
    if (ops.values && ops.removeEntry) {
      const archiveEntries: Array<{ name: string; modifiedMs: number }> = [];
      for await (const entry of ops.values()) {
        if (
          entry.kind === 'file' &&
          isSyncArchiveFilename(entry.name, 'jivanlekh-sync')
        ) {
          let modifiedMs = 0;
          try {
            const file = await (entry as FileSystemFileHandle).getFile();
            modifiedMs = Number.isFinite(file.lastModified)
              ? file.lastModified
              : 0;
          } catch {
            modifiedMs = 0;
          }
          archiveEntries.push({ name: entry.name, modifiedMs });
        }
      }
      const stale = selectStaleArchivesByTimestamp(
        archiveEntries,
        (e) => e.modifiedMs
      );
      for (const oldEntry of stale) {
        await ops.removeEntry(oldEntry.name);
      }
    }
  } catch {
    // Non-fatal archive cleanup
  }

  return {
    archived: true,
    archiveName: `${dirHandle.name}/${archiveFilename}`,
  };
}

export async function archiveRemoteSyncFileIfExists(
  provider: ProviderConnectionState
): Promise<RemoteSyncArchiveResult> {
  if (!provider.connected) {
    throw new Error(`${getProviderName(provider.id)} is not connected.`);
  }
  if (
    isSecondaryBackupOnlyProvider(provider.id) ||
    isProviderComingSoon(provider.id)
  ) {
    throw new Error(
      `${getProviderName(provider.id)} is secondary backup only and does not support sync.`
    );
  }

  if (provider.id === 'gdrive') {
    return await tryGoogleDriveSyncArchive(
      resolveGoogleToken(provider),
      'jivanlekh-sync'
    );
  }
  if (provider.id === 'dropbox') {
    return await tryDropboxArchiveSyncFile(provider.credentials?.accessToken);
  }
  if (provider.id === 'webdav') {
    return await tryWebDavArchiveSyncFile(
      provider.credentials?.webdavUrl,
      provider.credentials?.username,
      provider.credentials?.password
    );
  }
  if (provider.id === 'local_folder') {
    return await tryLocalFolderArchiveSyncFile();
  }

  throw new Error(`${getProviderName(provider.id)} archive is not supported.`);
}

/**
 * Read-only pull of the legacy Jivanlekh Cloud sync file (`jivanlekh-cloud-sync.json`)
 * from Google Drive appDataFolder using the existing pull transport.
 * Never deletes or modifies the remote file.
 */
export async function pullLegacyJivanlekhCloudSync(
  accessToken: string | null,
  syncPassphrase?: string,
  options?: {
    ignoreCachedKey?: boolean;
    preserveCacheOnError?: boolean;
  }
): Promise<SyncDeserializeResult | null> {
  const token = accessToken || getGoogleAccessToken() || null;
  const rawText = await tryGoogleAppDataPull(token, 'jivanlekh-cloud-sync.json');
  if (rawText === null) return null;
  return await deserializeWorkspaceFromSync(rawText, syncPassphrase, options);
}

export async function pullWorkspaceFromProvider(
  provider: ProviderConnectionState,
  _localFallback: JivanlekhWorkspaceData,
  syncPassphrase?: string,
  options?: {
    ignoreCachedKey?: boolean;
    preserveCacheOnError?: boolean;
  }
): Promise<SyncDeserializeResult | null> {
  if (!provider.connected) {
    throw new Error(`${getProviderName(provider.id)} is not connected.`);
  }
  if (
    isSecondaryBackupOnlyProvider(provider.id) ||
    isProviderComingSoon(provider.id)
  ) {
    throw new Error(
      `${getProviderName(provider.id)} is secondary backup only and does not support sync.`
    );
  }

  let rawText: string | null = null;

  if (provider.id === 'gdrive') {
    const token = resolveGoogleToken(provider);
    rawText = await tryGoogleAppDataPull(token, 'jivanlekh-sync.json');
  } else if (provider.id === 'dropbox') {
    rawText = await tryDropboxPull(provider.credentials?.accessToken);
  } else if (provider.id === 'webdav') {
    rawText = await tryWebDavPull(
      provider.credentials?.webdavUrl,
      provider.credentials?.username,
      provider.credentials?.password
    );
  } else if (provider.id === 'local_folder') {
    const dirHandle = await loadLocalDirectoryHandle('sync_local_folder');
    if (!dirHandle) {
      throw new Error(
        'No sync folder chosen. Reconnect Local / Syncthing folder and browse to select a folder.'
      );
    }
    rawText = await readFileFromDirectoryHandle(
      dirHandle,
      'jivanlekh-sync.json'
    );
  } else {
    throw new Error(`${getProviderName(provider.id)} pull is not supported.`);
  }

  // Only a genuine "file not found" returns null from the transport layer.
  // An existing file with empty text ("") must reach deserializeWorkspaceFromSync and throw.
  if (rawText === null) return null;
  const decoded = await deserializeWorkspaceFromSync(
    rawText,
    syncPassphrase,
    options
  );
  cacheAttachmentMetadataPayloads(decoded.workspace.attachments);
  const metaRes = await writeRemoteVaultMeta(provider.id, rawText);
  handleRemoteVaultMetaResult(metaRes);
  return decoded;
}

export async function pushWorkspaceToProvider(
  provider: ProviderConnectionState,
  data: JivanlekhWorkspaceData,
  options?: {
    syncPassphrase?: string;
    syncSalt?: string | null;
    syncKeyCheck?: SyncKeyCheckValue | null;
    encryptionEnabled?: boolean;
  }
): Promise<{ syncSaltUsed?: string; syncKeyCheckUsed?: SyncKeyCheckValue }> {
  const shouldEncrypt =
    options?.encryptionEnabled !== undefined
      ? options.encryptionEnabled
      : Boolean((options?.syncPassphrase || '').trim());
  if (shouldEncrypt) {
    assertSyncKeyVerifiedForPush(options?.syncSalt);
  }

  if (!provider.connected) {
    throw new Error(`${getProviderName(provider.id)} is not connected.`);
  }
  if (
    isSecondaryBackupOnlyProvider(provider.id) ||
    isProviderComingSoon(provider.id)
  ) {
    throw new Error(
      `${getProviderName(provider.id)} is secondary backup only and does not support sync.`
    );
  }

  const hydratedData = await hydrateWorkspaceAttachments(data);
  const {
    serialized: serializedPayload,
    syncSaltUsed,
    syncKeyCheckUsed,
  } = await serializeWorkspaceForSync(hydratedData, options);

  if (provider.id === 'gdrive') {
    const token = resolveGoogleToken(provider);
    await tryGoogleAppDataPush(
      token,
      'jivanlekh-sync.json',
      serializedPayload
    );
    const metaRes = await writeRemoteVaultMeta('gdrive', serializedPayload);
    handleRemoteVaultMetaResult(metaRes);
    return { syncSaltUsed, syncKeyCheckUsed };
  }

  if (provider.id === 'dropbox') {
    await tryDropboxUploadPath(
      provider.credentials?.accessToken,
      '/jivanlekh-sync.json',
      serializedPayload
    );
    const metaRes = await writeRemoteVaultMeta('dropbox', serializedPayload);
    handleRemoteVaultMetaResult(metaRes);
    return { syncSaltUsed, syncKeyCheckUsed };
  }

  if (provider.id === 'webdav') {
    await tryWebDavPutFile(
      provider.credentials?.webdavUrl,
      provider.credentials?.username,
      provider.credentials?.password,
      'jivanlekh-sync.json',
      serializedPayload
    );
    const metaRes = await writeRemoteVaultMeta('webdav', serializedPayload);
    handleRemoteVaultMetaResult(metaRes);
    return { syncSaltUsed, syncKeyCheckUsed };
  }

  if (provider.id === 'local_folder') {
    const dirHandle = await loadLocalDirectoryHandle('sync_local_folder');
    if (!dirHandle) {
      throw new Error(
        'No sync folder chosen. Reconnect Local / Syncthing folder and browse to select a folder.'
      );
    }
    await writeFileToDirectoryHandle(
      dirHandle,
      'jivanlekh-sync.json',
      serializedPayload
    );
    const metaRes = await writeRemoteVaultMeta('local_folder', serializedPayload);
    handleRemoteVaultMetaResult(metaRes);
    return { syncSaltUsed, syncKeyCheckUsed };
  }

  throw new Error(`${getProviderName(provider.id)} push is not supported.`);
}

let workspaceHashCache = new WeakMap<JivanlekhWorkspaceData, Promise<string>>();

export function clearWorkspaceHashCache(): void {
  workspaceHashCache = new WeakMap<JivanlekhWorkspaceData, Promise<string>>();
}

function fnv1aPair(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Fast, synchronous workspace change signature for "did anything change?" checks
 * (scheduled backups, sync skip). Scans each entity's id, updatedAt, deletedAt,
 * content length, and sanitized settings without serializing full note bodies or running SHA-256.
 */
export function computeWorkspaceChangeSignature(
  data: JivanlekhWorkspaceData
): string {
  return measure('hash:changeSignature', () => {
    const parts: string[] = [];

    const notes = data.notes;
    parts.push(`N:${notes.length}`);
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const contentLen = n.content ? n.content.length : 0;
      const titleLen = n.title ? n.title.length : 0;
      const sample =
        contentLen > 0
          ? `${n.content.charCodeAt(0)},${n.content.charCodeAt(contentLen >> 1)},${n.content.charCodeAt(contentLen - 1)}`
          : '0';
      parts.push(
        `${n.id}|${n.updatedAt}|${n.deletedAt ?? ''}|${contentLen}|${titleLen}|${sample}|${n.notebookId ?? ''}|${n.pinned ? 1 : 0}|${n.favorite ? 1 : 0}|${n.locked ? 1 : 0}|${n.color ?? ''}|${n.tags.length}:${n.tags.join(',')}`
      );
    }

    const notebooks = data.notebooks;
    parts.push(`B:${notebooks.length}`);
    for (let i = 0; i < notebooks.length; i++) {
      const nb = notebooks[i];
      parts.push(
        `${nb.id}|${nb.updatedAt}|${nb.deletedAt ?? ''}|${nb.name.length}|${nb.workspaceId ?? ''}`
      );
    }

    const workspaces = data.workspaces ?? [];
    parts.push(`W:${workspaces.length}`);
    for (let i = 0; i < workspaces.length; i++) {
      const ws = workspaces[i];
      parts.push(`${ws.id}|${ws.updatedAt}|${ws.deletedAt ?? ''}|${ws.name.length}`);
    }

    const tags = data.tags;
    parts.push(`T:${tags.length}`);
    for (let i = 0; i < tags.length; i++) {
      const t = tags[i];
      parts.push(`${t.id}|${t.updatedAt}|${t.deletedAt ?? ''}|${t.name}`);
    }

    const shortcuts = data.shortcuts;
    parts.push(`S:${shortcuts.length}`);
    for (let i = 0; i < shortcuts.length; i++) {
      const s = shortcuts[i];
      parts.push(`${s.id}|${s.updatedAt}|${s.deletedAt ?? ''}|${s.targetId}`);
    }

    const attachments = data.attachments;
    parts.push(`A:${attachments.length}`);
    for (let i = 0; i < attachments.length; i++) {
      const a = attachments[i];
      parts.push(`${a.id}|${a.updatedAt}|${a.deletedAt ?? ''}|${a.size ?? 0}`);
    }

    const reminders = data.reminders ?? [];
    parts.push(`R:${reminders.length}`);
    for (let i = 0; i < reminders.length; i++) {
      const r = reminders[i];
      parts.push(
        `${r.id}|${r.updatedAt}|${r.deletedAt ?? ''}|${r.title.length}|${r.dueAt}|${r.completed ? 1 : 0}`
      );
    }

    parts.push(`CFG:${JSON.stringify(stripDeviceOnlySettings(data.settings))}`);

    const joined = parts.join('\n');
    return `sig1:${joined.length}:${fnv1aPair(joined)}`;
  });
}

export function computeWorkspaceHash(
  data: JivanlekhWorkspaceData
): Promise<string> {
  const cached = workspaceHashCache.get(data);
  if (cached) {
    return cached;
  }
  const promise = measureAsync('hash:computeWorkspaceHash', async () => {
    const canonical = JSON.stringify({
      notes: data.notes,
      notebooks: data.notebooks,
      workspaces: data.workspaces ?? [],
      tags: data.tags,
      shortcuts: data.shortcuts,
      attachments: data.attachments,
      reminders: data.reminders ?? [],
      settings: stripDeviceOnlySettings(data.settings),
    });
    return sha256Hex(canonical);
  });
  workspaceHashCache.set(data, promise);
  return promise;
}

export async function createBackupSnapshotForDestination(
  destinationId: BackupDestinationId,
  data: JivanlekhWorkspaceData,
  options: {
    encryptionEnabled?: boolean;
    encryptionPassword?: string;
    encryptionRequired: boolean;
    providerState?: ProviderConnectionState;
    useWorker?: boolean;
    compact?: boolean;
  }
): Promise<BackupSnapshotResult> {
  if (isProviderComingSoon(destinationId)) {
    throw new Error(
      `${getProviderName(destinationId)} uploads are coming soon and not yet available.`
    );
  }
  if (destinationId !== 'local_device' && !options.providerState?.connected) {
    throw new Error(`${getProviderName(destinationId)} is not connected.`);
  }

  const shouldEncrypt = Boolean(options.encryptionEnabled);
  const cleanPassword = normalizeBackupPassword(options.encryptionPassword);

  if (options.encryptionRequired && (!shouldEncrypt || !cleanPassword)) {
    throw new Error('Enter your backup password to continue');
  }

  const now = new Date();
  const filename = formatBackupFilename(now);

  let record: BackupSnapshotRecord;
  let snapshotContent: SnapshotContentPayload;
  let uploadText: string;

  const hydratedData = await hydrateWorkspaceAttachments(data);

  if (options.useWorker) {
    const { prepareBackupPayloadOffThread } = await import('./backupWorkerClient');
    const prepared = await prepareBackupPayloadOffThread({
      workspace: hydratedData,
      destinationId,
      filename,
      now,
      shouldEncrypt: Boolean(shouldEncrypt && cleanPassword),
      password: cleanPassword,
      compact: options.compact ?? true,
    });
    uploadText = prepared.uploadText;
    if (shouldEncrypt && cleanPassword && prepared.encryptedEnvelope) {
      snapshotContent = { encryptedEnvelope: prepared.encryptedEnvelope };
      record = {
        id: `snap_${destinationId}_${now.getTime()}`,
        destinationId,
        filename,
        createdAt: now.toISOString(),
        contentHash: prepared.contentHash,
        encrypted: true,
        itemCount: prepared.itemCount,
        sizeBytes: prepared.sizeBytes,
      };
    } else {
      snapshotContent = { payloadJson: prepared.plaintextJson ?? prepared.uploadText };
      record = {
        id: `snap_${destinationId}_${now.getTime()}`,
        destinationId,
        filename,
        createdAt: now.toISOString(),
        contentHash: prepared.contentHash,
        encrypted: false,
        itemCount: prepared.itemCount,
        sizeBytes: prepared.sizeBytes,
      };
    }
  } else {
    const { plaintextJson, itemCount } = serializeWorkspaceBackupManifest(
      hydratedData,
      destinationId,
      now,
      Boolean(options.compact)
    );
    const contentHash = await computeWorkspaceHash(hydratedData);

    if (shouldEncrypt && cleanPassword) {
      const envelope = await encryptBackupPayload(
        plaintextJson,
        cleanPassword
      );
      uploadText = serializeEncryptedBackupFile(
        envelope,
        filename,
        now.toISOString()
      );
      snapshotContent = { encryptedEnvelope: envelope };
      record = {
        id: `snap_${destinationId}_${now.getTime()}`,
        destinationId,
        filename,
        createdAt: now.toISOString(),
        contentHash,
        encrypted: true,
        itemCount,
        sizeBytes: new Blob([uploadText]).size,
      };
    } else {
      uploadText = plaintextJson;
      snapshotContent = { payloadJson: plaintextJson };
      record = {
        id: `snap_${destinationId}_${now.getTime()}`,
        destinationId,
        filename,
        createdAt: now.toISOString(),
        contentHash,
        encrypted: false,
        itemCount,
        sizeBytes: new Blob([plaintextJson]).size,
      };
    }
  }

  // Push to real destination FIRST; any failure throws so nothing pretends to succeed
  if (destinationId === 'gdrive') {
    const token = resolveGoogleToken(options.providerState);
    await uploadGoogleDriveBackupSnapshot(
      token,
      record.filename,
      uploadText,
      true,
      'jivanlekhBackup'
    );
  } else if (destinationId === 'dropbox') {
    await tryDropboxUploadPath(
      options.providerState?.credentials?.accessToken,
      `/backups/${record.filename}`,
      uploadText
    );
  } else if (destinationId === 'webdav') {
    await tryWebDavPutFile(
      options.providerState?.credentials?.webdavUrl,
      options.providerState?.credentials?.username,
      options.providerState?.credentials?.password,
      record.filename,
      uploadText
    );
  } else if (destinationId === 'local_folder') {
    const dirHandle = await loadLocalDirectoryHandle('sync_local_folder');
    if (!dirHandle) {
      throw new Error(
        'No Local / Syncthing folder chosen. Reconnect Local / Syncthing folder and browse to select a folder.'
      );
    }
    await writeFileToDirectoryHandle(dirHandle, record.filename, uploadText);
  } else if (destinationId === 'local_device') {
    const dirHandle = await loadLocalDirectoryHandle('backup_local_device');
    if (!dirHandle) {
      throw new Error(
        'No local backup folder chosen. Open Backup Rules and pick a folder first.'
      );
    }
    await writeFileToDirectoryHandle(dirHandle, record.filename, uploadText);
  } else {
    throw new Error(
      `Unsupported backup destination: ${getProviderName(destinationId)}.`
    );
  }

  // Remote/folder write succeeded. Now save snapshot payload in SnapshotStore (IndexedDB)
  // and metadata-only record in localStorage. Failures here surface a warning instead of
  // marking the remote upload as failed.
  let snapshotStorageWarning: string | undefined;
  const store = getSnapshotStore();

  try {
    await waitForLegacySnapshotMigration();
    await withSnapshotListLock(async () => {
      await store.put(record.id, snapshotContent);
      const existing = listBackupSnapshotsForDestination(destinationId);
      const metaResult = await saveRotatingSnapshotsUnlocked(destinationId, [
        record,
        ...existing,
      ]);
      if (!metaResult.ok) {
        await store.delete(record.id).catch(() => {});
        snapshotStorageWarning = `Uploaded to ${getProviderName(
          destinationId
        )}, but local snapshot metadata could not be saved: ${
          metaResult.error || 'browser storage write failed'
        }`;
      }
    });
  } catch (err) {
    snapshotStorageWarning = `Uploaded to ${getProviderName(
      destinationId
    )}, but local snapshot history could not be saved: ${
      err instanceof Error ? err.message : 'IndexedDB write failed'
    }`;
  }

  return { record, snapshotStorageWarning };
}
