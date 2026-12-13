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
  serializeEncryptedBackupFile,
  serializeWorkspaceBackupManifest,
} from './backupExportImport';
import {
  getProviderName,
  isProviderComingSoon,
  isSecondaryBackupOnlyProvider,
  listBackupSnapshotsForDestination,
  MAX_ROTATING_SNAPSHOTS,
  saveRotatingSnapshotsForDestination,
} from './providerCatalog';
import {
  loadLocalDirectoryHandle,
  readFileFromDirectoryHandle,
  writeFileToDirectoryHandle,
} from './localFolderStore';
import {
  getSnapshotStore,
  type SnapshotContentPayload,
} from './snapshotStore';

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

async function writeRemoteVaultMeta(
  providerId: ConcreteProviderId,
  rawPayloadText: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const hash = await sha256Hex(rawPayloadText);
    const meta: RemoteVaultMeta = {
      hash,
      timestamp: new Date().toISOString(),
    };
    localStorage.setItem(
      `${REMOTE_VAULT_PREFIX}${providerId}`,
      JSON.stringify(meta)
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to store remote sync metadata.',
    };
  }
}

/**
 * Cleans up legacy bloated full-workspace copies under jivanlekh_remote_vault_v1_*
 * (replacing real provider mirrors with { hash, timestamp } and removing fake MEGA/S3 mirrors).
 */
export async function compactLegacyRemoteVaultMirrors(): Promise<void> {
  const realProviders: ConcreteProviderId[] = [
    'jivanlekh_cloud',
    'gdrive',
    'dropbox',
    'webdav',
    'local_folder',
  ];
  const secondaryProviders: ConcreteProviderId[] = ['mega', 's3'];

  for (const id of secondaryProviders) {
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

function formatSyncArchiveFilename(
  syncBaseName: 'jivanlekh-sync' | 'jivanlekh-cloud-sync',
  now = new Date()
): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  return `${syncBaseName}.replaced-${stamp}.json`;
}

function isSyncArchiveFilename(
  name: string,
  syncBaseName: 'jivanlekh-sync' | 'jivanlekh-cloud-sync'
): boolean {
  return (
    name.startsWith(`${syncBaseName}.replaced-`) && name.endsWith('.json')
  );
}

async function tryGoogleAppDataArchive(
  accessToken: string | null,
  syncBaseName: 'jivanlekh-sync' | 'jivanlekh-cloud-sync'
): Promise<RemoteSyncArchiveResult> {
  if (!accessToken) {
    throw new Error('Google login expired, tap to reconnect');
  }
  const syncFilename = `${syncBaseName}.json`;
  const q = encodeURIComponent(`name='${syncFilename}'`);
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
  if (!existingId) {
    return { archived: false, archiveName: null };
  }

  const archiveName = formatSyncArchiveFilename(syncBaseName);
  const renameRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${existingId}?fields=id,name`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: archiveName }),
    }
  );
  if (!renameRes.ok) {
    throw new Error(await parseDriveError(renameRes));
  }

  // Keep only the 3 newest archives per provider and delete older ones
  try {
    const archiveQ = encodeURIComponent(
      `name contains '${syncBaseName}.replaced-'`
    );
    const archivesRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${archiveQ}&orderBy=createdTime%20desc&fields=files(id,name,createdTime)`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (archivesRes.ok) {
      const archivesJson = (await archivesRes.json()) as {
        files?: { id: string; name: string }[];
      };
      const sorted = (archivesJson.files ?? [])
        .filter((f) => isSyncArchiveFilename(f.name, syncBaseName))
        .sort((a, b) => b.name.localeCompare(a.name));
      const stale = sorted.slice(MAX_REPLACED_SYNC_ARCHIVES);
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
    // Non-fatal cleanup of older archives
  }

  return { archived: true, archiveName };
}

async function tryDropboxArchiveSyncFile(
  accessToken: string | undefined
): Promise<RemoteSyncArchiveResult> {
  if (!accessToken) {
    throw new Error('Dropbox access token is missing. Reconnect Dropbox.');
  }

  const metaRes = await fetch(
    'https://api.dropboxapi.com/2/files/get_metadata',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ path: '/jivanlekh-sync.json' }),
    }
  );
  if (metaRes.status === 409) {
    const errText = await metaRes.text().catch(() => '');
    if (errText.includes('not_found')) {
      return { archived: false, archiveName: null };
    }
    throw new Error(
      `Dropbox metadata check failed (HTTP 409): ${errText.slice(0, 120)}`
    );
  }
  if (!metaRes.ok) {
    throw new Error(
      metaRes.status === 401
        ? 'Dropbox access token expired — reconnect Dropbox.'
        : `Dropbox metadata check failed (HTTP ${metaRes.status}).`
    );
  }

  const archiveName = formatSyncArchiveFilename('jivanlekh-sync');
  const moveRes = await fetch('https://api.dropboxapi.com/2/files/move_v2', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from_path: '/jivanlekh-sync.json',
      to_path: `/backups/${archiveName}`,
      autorename: false,
    }),
  });
  if (!moveRes.ok) {
    const errText = await moveRes.text().catch(() => '');
    throw new Error(
      moveRes.status === 401
        ? 'Dropbox access token expired — reconnect Dropbox.'
        : `Dropbox archive move failed (HTTP ${moveRes.status}): ${errText.slice(0, 120)}`
    );
  }

  // Keep only the 3 newest sync archives in /backups/ and delete older ones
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
        }>;
      };
      const sorted = (listJson.entries ?? [])
        .filter(
          (entry) =>
            entry['.tag'] === 'file' &&
            isSyncArchiveFilename(entry.name, 'jivanlekh-sync')
        )
        .sort((a, b) => b.name.localeCompare(a.name));
      const stale = sorted.slice(MAX_REPLACED_SYNC_ARCHIVES);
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
    // Non-fatal cleanup of older archives
  }

  return { archived: true, archiveName: `/backups/${archiveName}` };
}

async function tryWebDavArchiveSyncFile(
  baseUrl: string | undefined,
  username: string | undefined,
  password: string | undefined
): Promise<RemoteSyncArchiveResult> {
  if (!baseUrl) {
    throw new Error('WebDAV URL is missing. Reconnect WebDAV.');
  }
  const sourceUrl = baseUrl.endsWith('.json')
    ? baseUrl
    : `${baseUrl.replace(/\/$/, '')}/jivanlekh-sync.json`;
  const lastSlash = sourceUrl.lastIndexOf('/');
  const dirUrl =
    lastSlash > 0 ? sourceUrl.slice(0, lastSlash) : baseUrl.replace(/\/$/, '');

  const authHeaders: Record<string, string> = {};
  if (username) {
    authHeaders.Authorization = `Basic ${btoa(`${username}:${password ?? ''}`)}`;
  }

  let checkRes = await fetch(sourceUrl, { method: 'HEAD', headers: authHeaders });
  if (checkRes.status === 405) {
    checkRes = await fetch(sourceUrl, { method: 'GET', headers: authHeaders });
  }
  if (checkRes.status === 404) {
    return { archived: false, archiveName: null };
  }
  if (!checkRes.ok) {
    throw new Error(`WebDAV file check failed (HTTP ${checkRes.status}).`);
  }

  const archiveName = formatSyncArchiveFilename('jivanlekh-sync');
  const destUrl = `${dirUrl}/${archiveName}`;
  const moveRes = await fetch(sourceUrl, {
    method: 'MOVE',
    headers: {
      ...authHeaders,
      Destination: destUrl,
      Overwrite: 'T',
    },
  });
  if (!moveRes.ok) {
    throw new Error(`WebDAV archive MOVE failed (HTTP ${moveRes.status}).`);
  }

  // Keep only the 3 newest archives and delete older ones via PROPFIND + DELETE
  try {
    const propRes = await fetch(`${dirUrl}/`, {
      method: 'PROPFIND',
      headers: {
        ...authHeaders,
        Depth: '1',
      },
    });
    if (propRes.ok) {
      const xml = await propRes.text();
      const matches = Array.from(
        xml.matchAll(/<(?:[a-zA-Z0-9_-]+:)?href>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?href>/gi)
      );
      const names = new Set<string>();
      for (const m of matches) {
        try {
          const decoded = decodeURIComponent(m[1]);
          const part = decoded.split('/').filter(Boolean).pop();
          if (part && isSyncArchiveFilename(part, 'jivanlekh-sync')) {
            names.add(part);
          }
        } catch {
          // Ignore malformed href
        }
      }
      const sorted = Array.from(names).sort((a, b) => b.localeCompare(a));
      const stale = sorted.slice(MAX_REPLACED_SYNC_ARCHIVES);
      await Promise.all(
        stale.map((oldName) =>
          fetch(`${dirUrl}/${oldName}`, {
            method: 'DELETE',
            headers: authHeaders,
          })
        )
      );
    }
  } catch {
    // Non-fatal cleanup of older archives
  }

  return { archived: true, archiveName };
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

  const archiveName = formatSyncArchiveFilename('jivanlekh-sync');
  await writeFileToDirectoryHandle(dirHandle, archiveName, existingText);

  // Keep only the 3 newest archives in the folder and delete older ones
  try {
    const ops = dirHandle as DirectoryHandleArchiveOps;
    if (ops.values && ops.removeEntry) {
      const archiveNames: string[] = [];
      for await (const entry of ops.values()) {
        if (
          entry.kind === 'file' &&
          isSyncArchiveFilename(entry.name, 'jivanlekh-sync')
        ) {
          archiveNames.push(entry.name);
        }
      }
      const sorted = archiveNames.sort((a, b) => b.localeCompare(a));
      const stale = sorted.slice(MAX_REPLACED_SYNC_ARCHIVES);
      for (const oldName of stale) {
        await ops.removeEntry(oldName);
      }
    }
  } catch {
    // Non-fatal cleanup of older archives
  }

  return { archived: true, archiveName };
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

  if (provider.id === 'jivanlekh_cloud') {
    return await tryGoogleAppDataArchive(
      resolveGoogleToken(provider),
      'jivanlekh-cloud-sync'
    );
  }
  if (provider.id === 'gdrive') {
    return await tryGoogleAppDataArchive(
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

  if (provider.id === 'jivanlekh_cloud') {
    const token = resolveGoogleToken(provider);
    rawText = await tryGoogleAppDataPull(token, 'jivanlekh-cloud-sync.json');
  } else if (provider.id === 'gdrive') {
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
  await writeRemoteVaultMeta(provider.id, rawText);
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

  const {
    serialized: serializedPayload,
    syncSaltUsed,
    syncKeyCheckUsed,
  } = await serializeWorkspaceForSync(data, options);

  if (provider.id === 'jivanlekh_cloud') {
    const token = resolveGoogleToken(provider);
    await tryGoogleAppDataPush(
      token,
      'jivanlekh-cloud-sync.json',
      serializedPayload
    );
    await writeRemoteVaultMeta('jivanlekh_cloud', serializedPayload);
    return { syncSaltUsed, syncKeyCheckUsed };
  }

  if (provider.id === 'gdrive') {
    const token = resolveGoogleToken(provider);
    await tryGoogleAppDataPush(
      token,
      'jivanlekh-sync.json',
      serializedPayload
    );
    await writeRemoteVaultMeta('gdrive', serializedPayload);
    return { syncSaltUsed, syncKeyCheckUsed };
  }

  if (provider.id === 'dropbox') {
    await tryDropboxUploadPath(
      provider.credentials?.accessToken,
      '/jivanlekh-sync.json',
      serializedPayload
    );
    await writeRemoteVaultMeta('dropbox', serializedPayload);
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
    await writeRemoteVaultMeta('webdav', serializedPayload);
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
    await writeRemoteVaultMeta('local_folder', serializedPayload);
    return { syncSaltUsed, syncKeyCheckUsed };
  }

  throw new Error(`${getProviderName(provider.id)} push is not supported.`);
}

export async function computeWorkspaceHash(
  data: JivanlekhWorkspaceData
): Promise<string> {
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
}

export async function createBackupSnapshotForDestination(
  destinationId: BackupDestinationId,
  data: JivanlekhWorkspaceData,
  options: {
    encryptionEnabled?: boolean;
    encryptionPassword?: string;
    encryptionRequired: boolean;
    providerState?: ProviderConnectionState;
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
  const { plaintextJson, itemCount } = serializeWorkspaceBackupManifest(
    data,
    destinationId,
    now
  );
  const contentHash = await computeWorkspaceHash(data);

  let record: BackupSnapshotRecord;
  let snapshotContent: SnapshotContentPayload;
  let uploadText: string;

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

  // Push to real destination FIRST; any failure throws so nothing pretends to succeed
  if (destinationId === 'jivanlekh_cloud') {
    const token = resolveGoogleToken(options.providerState);
    await uploadGoogleDriveBackupSnapshot(
      token,
      record.filename,
      uploadText,
      false,
      'jivanlekhCloudBackup'
    );
  } else if (destinationId === 'gdrive') {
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
    await store.put(record.id, snapshotContent);
    const existing = listBackupSnapshotsForDestination(destinationId);
    const metaResult = saveRotatingSnapshotsForDestination(destinationId, [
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
  } catch (err) {
    snapshotStorageWarning = `Uploaded to ${getProviderName(
      destinationId
    )}, but local snapshot history could not be saved: ${
      err instanceof Error ? err.message : 'IndexedDB write failed'
    }`;
  }

  return { record, snapshotStorageWarning };
}
