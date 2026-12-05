import type {
  BackupDestinationId,
  BackupSnapshotRecord,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  ProviderConnectionState,
} from '../types/jivanlekh';
import {
  clearGoogleAccessToken,
  getGoogleAccessToken,
} from './googleAuth';
import {
  deserializeWorkspaceFromSync,
  encryptBackupPayload,
  formatBackupFilename,
  serializeWorkspaceForSync,
  sha256Hex,
} from './cryptoBackup';
import {
  serializeEncryptedBackupFile,
  serializeWorkspaceBackupManifest,
} from './backupExportImport';
import {
  getProviderName,
  listBackupSnapshotsForDestination,
  MAX_ROTATING_SNAPSHOTS,
  saveRotatingSnapshotsForDestination,
} from './providerCatalog';
import {
  loadLocalDirectoryHandle,
  readFileFromDirectoryHandle,
  writeFileToDirectoryHandle,
} from './localFolderStore';

export {
  downloadSnapshotAsFile,
  extractWorkspaceFromSnapshot,
  getProviderName,
  listBackupSnapshotsForDestination,
  MAX_ROTATING_SNAPSHOTS,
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
    return 'Google authorization expired — click Sync or Backup to re-authorize.';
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
    throw new Error(
      'Google authorization expired — click Sync to sign in with Google.'
    );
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
    throw new Error(
      'Google authorization expired — click Sync to sign in with Google.'
    );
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
    throw new Error(
      'Google authorization expired — click Backup to re-authorize Google.'
    );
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

function readLocalRemoteMirrorRaw(
  providerId: ConcreteProviderId
): string | null {
  try {
    return localStorage.getItem(`${REMOTE_VAULT_PREFIX}${providerId}`);
  } catch {
    return null;
  }
}

function writeLocalRemoteMirrorRaw(
  providerId: ConcreteProviderId,
  rawText: string
): void {
  localStorage.setItem(`${REMOTE_VAULT_PREFIX}${providerId}`, rawText);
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
    // path/not_found on first sync is normal
    return null;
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

export async function pullWorkspaceFromProvider(
  provider: ProviderConnectionState,
  _localFallback: JivanlekhWorkspaceData,
  syncPassphrase?: string
): Promise<JivanlekhWorkspaceData | null> {
  if (!provider.connected) return null;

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
    if (dirHandle) {
      rawText = await readFileFromDirectoryHandle(
        dirHandle,
        'jivanlekh-sync.json'
      );
    }
    if (!rawText) {
      rawText = readLocalRemoteMirrorRaw('local_folder');
    }
  } else {
    rawText = readLocalRemoteMirrorRaw(provider.id);
  }

  if (!rawText) return null;
  const decoded = await deserializeWorkspaceFromSync(rawText, syncPassphrase);
  if (decoded) {
    writeLocalRemoteMirrorRaw(provider.id, rawText);
  }
  return decoded;
}

export async function pushWorkspaceToProvider(
  provider: ProviderConnectionState,
  data: JivanlekhWorkspaceData,
  syncPassphrase?: string
): Promise<void> {
  if (!provider.connected) {
    throw new Error(`${getProviderName(provider.id)} is not connected.`);
  }

  const serializedPayload = await serializeWorkspaceForSync(
    data,
    syncPassphrase
  );

  if (provider.id === 'jivanlekh_cloud') {
    const token = resolveGoogleToken(provider);
    await tryGoogleAppDataPush(
      token,
      'jivanlekh-cloud-sync.json',
      serializedPayload
    );
    writeLocalRemoteMirrorRaw('jivanlekh_cloud', serializedPayload);
    return;
  }

  if (provider.id === 'gdrive') {
    const token = resolveGoogleToken(provider);
    await tryGoogleAppDataPush(
      token,
      'jivanlekh-sync.json',
      serializedPayload
    );
    writeLocalRemoteMirrorRaw('gdrive', serializedPayload);
    return;
  }

  if (provider.id === 'dropbox') {
    await tryDropboxUploadPath(
      provider.credentials?.accessToken,
      '/jivanlekh-sync.json',
      serializedPayload
    );
    writeLocalRemoteMirrorRaw('dropbox', serializedPayload);
    return;
  }

  if (provider.id === 'webdav') {
    await tryWebDavPutFile(
      provider.credentials?.webdavUrl,
      provider.credentials?.username,
      provider.credentials?.password,
      'jivanlekh-sync.json',
      serializedPayload
    );
    writeLocalRemoteMirrorRaw('webdav', serializedPayload);
    return;
  }

  if (provider.id === 'local_folder') {
    const dirHandle = await loadLocalDirectoryHandle('sync_local_folder');
    if (dirHandle) {
      await writeFileToDirectoryHandle(
        dirHandle,
        'jivanlekh-sync.json',
        serializedPayload
      );
    }
    writeLocalRemoteMirrorRaw('local_folder', serializedPayload);
    return;
  }

  writeLocalRemoteMirrorRaw(provider.id, serializedPayload);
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
    settings: data.settings,
  });
  return sha256Hex(canonical);
}

export async function createBackupSnapshotForDestination(
  destinationId: BackupDestinationId,
  data: JivanlekhWorkspaceData,
  options: {
    encryptionEnabled?: boolean;
    encryptionPassword?: string;
    providerState?: ProviderConnectionState;
  }
): Promise<BackupSnapshotRecord> {
  const now = new Date();
  const filename = formatBackupFilename(now);
  const { plaintextJson, itemCount } = serializeWorkspaceBackupManifest(
    data,
    destinationId,
    now
  );
  const contentHash = await computeWorkspaceHash(data);

  let record: BackupSnapshotRecord;
  let uploadText: string;

  if (options.encryptionEnabled && options.encryptionPassword) {
    const envelope = await encryptBackupPayload(
      plaintextJson,
      options.encryptionPassword
    );
    uploadText = serializeEncryptedBackupFile(
      envelope,
      filename,
      now.toISOString()
    );
    record = {
      id: `snap_${destinationId}_${now.getTime()}`,
      destinationId,
      filename,
      createdAt: now.toISOString(),
      contentHash,
      encrypted: true,
      itemCount,
      sizeBytes: new Blob([uploadText]).size,
      encryptedEnvelope: envelope,
    };
  } else {
    uploadText = plaintextJson;
    record = {
      id: `snap_${destinationId}_${now.getTime()}`,
      destinationId,
      filename,
      createdAt: now.toISOString(),
      contentHash,
      encrypted: false,
      itemCount,
      sizeBytes: new Blob([plaintextJson]).size,
      payloadJson: plaintextJson,
    };
  }

  // Push remotely FIRST before recording success so failures surface honestly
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
    if (dirHandle) {
      await writeFileToDirectoryHandle(dirHandle, record.filename, uploadText);
    }
  } else if (destinationId === 'local_device') {
    const dirHandle = await loadLocalDirectoryHandle('backup_local_device');
    if (dirHandle) {
      await writeFileToDirectoryHandle(dirHandle, record.filename, uploadText);
    }
  }

  const existing = listBackupSnapshotsForDestination(destinationId);
  saveRotatingSnapshotsForDestination(destinationId, [record, ...existing]);

  return record;
}
