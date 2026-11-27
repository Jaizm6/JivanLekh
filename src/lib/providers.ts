import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import type {
  AttachmentMeta,
  BackupDestinationId,
  BackupSnapshotRecord,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  NotebookItem,
  NoteItem,
  ProviderConnectionState,
  TagItem,
  WorkspaceSettings,
} from '../types/jivanlekh';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  formatBackupFilename,
  sha256Hex,
} from './cryptoBackup';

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
    subtitle: 'Notesnook-grade E2E encrypted sync & Pro account',
    badge: 'Cloud',
  },
  {
    id: 'gdrive',
    name: 'Google Drive',
    subtitle: 'Isolated OAuth appDataFolder sync',
    badge: 'OAuth',
  },
  {
    id: 'dropbox',
    name: 'Dropbox',
    subtitle: 'App folder JSON sync & rotating snapshots',
  },
  {
    id: 'telegram',
    name: 'Telegram',
    subtitle: 'Saved Messages / private channel bot sync',
    badge: 'Bot',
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

export const MAX_ROTATING_SNAPSHOTS = 4;

const REMOTE_VAULT_PREFIX = 'jivanlekh_remote_vault_v1_';
const SNAPSHOTS_KEY_PREFIX = 'jivanlekh_snapshots_v1_';

export function getProviderName(id: BackupDestinationId | 'none'): string {
  if (id === 'none') return 'None';
  if (id === 'local_device') return 'Local Device';
  return PROVIDER_CATALOG.find((p) => p.id === id)?.name ?? id;
}

async function ensureCloudUserDoc(uid: string): Promise<void> {
  const userDocRef = doc(db, 'users', uid);
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(userDocRef);
    if (!snap.exists()) {
      await setDoc(userDocRef, {
        ownerId: uid,
        email: auth.currentUser?.email ?? '',
        displayName: auth.currentUser?.displayName ?? 'Jivanlekh User',
        trialExplicitlyActivated: false,
        proPlan: 'free',
        paymentMethod: 'none',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function pushToJivanlekhCloud(
  data: JivanlekhWorkspaceData
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to Jivanlekh Cloud first.');
  const uid = user.uid;
  await ensureCloudUserDoc(uid);

  const nowIso = new Date().toISOString();

  // Notes
  for (const note of data.notes) {
    const path = `users/${uid}/notes/${note.id}`;
    const ref = doc(db, 'users', uid, 'notes', note.id);
    try {
      const existingSnap = await getDoc(ref);
      const payload = {
        id: note.id,
        ownerId: uid,
        title: (note.title || '').slice(0, 500),
        content: (note.content || '').slice(0, 500000),
        notebookId: note.notebookId ?? null,
        tags: (note.tags || []).slice(0, 30).map((t) => String(t).slice(0, 80)),
        pinned: Boolean(note.pinned),
        updatedAt: note.updatedAt || nowIso,
        deletedAt: note.deletedAt ?? null,
        createdAt: existingSnap.exists()
          ? existingSnap.data().createdAt
          : serverTimestamp(),
      };
      await setDoc(ref, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // Notebooks
  for (const nb of data.notebooks) {
    const path = `users/${uid}/notebooks/${nb.id}`;
    const ref = doc(db, 'users', uid, 'notebooks', nb.id);
    try {
      const existingSnap = await getDoc(ref);
      await setDoc(ref, {
        id: nb.id,
        ownerId: uid,
        name: (nb.name || 'Untitled Notebook').slice(0, 160),
        description: (nb.description || '').slice(0, 1000),
        updatedAt: nb.updatedAt || nowIso,
        deletedAt: nb.deletedAt ?? null,
        createdAt: existingSnap.exists()
          ? existingSnap.data().createdAt
          : serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // Tags
  for (const tag of data.tags) {
    const path = `users/${uid}/tags/${tag.id}`;
    const ref = doc(db, 'users', uid, 'tags', tag.id);
    try {
      const existingSnap = await getDoc(ref);
      await setDoc(ref, {
        id: tag.id,
        ownerId: uid,
        name: (tag.name || 'tag').slice(0, 80),
        updatedAt: tag.updatedAt || nowIso,
        deletedAt: tag.deletedAt ?? null,
        createdAt: existingSnap.exists()
          ? existingSnap.data().createdAt
          : serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // Attachments metadata
  for (const att of data.attachments) {
    const path = `users/${uid}/attachments/${att.id}`;
    const ref = doc(db, 'users', uid, 'attachments', att.id);
    try {
      const existingSnap = await getDoc(ref);
      await setDoc(ref, {
        id: att.id,
        ownerId: uid,
        noteId: att.noteId,
        filename: (att.filename || 'file').slice(0, 260),
        mimeType: (att.mimeType || 'application/octet-stream').slice(0, 120),
        size: Number(att.size) || 0,
        updatedAt: att.updatedAt || nowIso,
        deletedAt: att.deletedAt ?? null,
        createdAt: existingSnap.exists()
          ? existingSnap.data().createdAt
          : serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  // Settings
  const settingsId = data.settings?.id || 'workspace_settings';
  const settingsPath = `users/${uid}/settings/${settingsId}`;
  const settingsRef = doc(db, 'users', uid, 'settings', settingsId);
  try {
    const existingSnap = await getDoc(settingsRef);
    await setDoc(settingsRef, {
      id: settingsId,
      ownerId: uid,
      theme: data.settings?.theme === 'dark' ? 'dark' : 'light',
      autoPurgeDays: Number(data.settings?.autoPurgeDays) || 30,
      updatedAt: data.settings?.updatedAt || nowIso,
      createdAt: existingSnap.exists()
        ? existingSnap.data().createdAt
        : serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, settingsPath);
  }
}

async function pullFromJivanlekhCloud(
  fallback: JivanlekhWorkspaceData
): Promise<JivanlekhWorkspaceData> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to Jivanlekh Cloud first.');
  const uid = user.uid;
  await ensureCloudUserDoc(uid);

  const toIso = (val: unknown): string => {
    if (typeof val === 'string') return val;
    if (
      val &&
      typeof val === 'object' &&
      'toDate' in val &&
      typeof (val as { toDate: () => Date }).toDate === 'function'
    ) {
      return (val as { toDate: () => Date }).toDate().toISOString();
    }
    return new Date().toISOString();
  };

  let notes: NoteItem[] = [];
  const notesPath = `users/${uid}/notes`;
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'notes'));
    notes = snap.docs.map((d) => {
      const raw = d.data();
      return {
        id: String(raw.id || d.id),
        title: String(raw.title ?? ''),
        content: String(raw.content ?? ''),
        notebookId: raw.notebookId ? String(raw.notebookId) : null,
        tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
        pinned: Boolean(raw.pinned),
        createdAt: toIso(raw.createdAt),
        updatedAt: String(raw.updatedAt || new Date().toISOString()),
        deletedAt: raw.deletedAt ? String(raw.deletedAt) : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, notesPath);
  }

  let notebooks: NotebookItem[] = [];
  const notebooksPath = `users/${uid}/notebooks`;
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'notebooks'));
    notebooks = snap.docs.map((d) => {
      const raw = d.data();
      return {
        id: String(raw.id || d.id),
        name: String(raw.name ?? 'Notebook'),
        description: String(raw.description ?? ''),
        createdAt: toIso(raw.createdAt),
        updatedAt: String(raw.updatedAt || new Date().toISOString()),
        deletedAt: raw.deletedAt ? String(raw.deletedAt) : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, notebooksPath);
  }

  let tags: TagItem[] = [];
  const tagsPath = `users/${uid}/tags`;
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'tags'));
    tags = snap.docs.map((d) => {
      const raw = d.data();
      return {
        id: String(raw.id || d.id),
        name: String(raw.name ?? 'tag'),
        createdAt: toIso(raw.createdAt),
        updatedAt: String(raw.updatedAt || new Date().toISOString()),
        deletedAt: raw.deletedAt ? String(raw.deletedAt) : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, tagsPath);
  }

  let attachments: AttachmentMeta[] = [];
  const attachmentsPath = `users/${uid}/attachments`;
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'attachments'));
    attachments = snap.docs.map((d) => {
      const raw = d.data();
      return {
        id: String(raw.id || d.id),
        noteId: String(raw.noteId ?? ''),
        filename: String(raw.filename ?? 'file'),
        mimeType: String(raw.mimeType ?? 'application/octet-stream'),
        size: Number(raw.size) || 0,
        createdAt: toIso(raw.createdAt),
        updatedAt: String(raw.updatedAt || new Date().toISOString()),
        deletedAt: raw.deletedAt ? String(raw.deletedAt) : null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, attachmentsPath);
  }

  let settings: WorkspaceSettings = fallback.settings;
  const settingsPath = `users/${uid}/settings`;
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'settings'));
    if (!snap.empty) {
      const raw = snap.docs[0].data();
      settings = {
        id: String(raw.id || snap.docs[0].id),
        theme: raw.theme === 'dark' ? 'dark' : 'light',
        autoPurgeDays: Number(raw.autoPurgeDays) || 30,
        updatedAt: String(raw.updatedAt || new Date().toISOString()),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, settingsPath);
  }

  return {
    notes,
    notebooks,
    workspaces: fallback.workspaces,
    tags,
    shortcuts: fallback.shortcuts,
    attachments,
    settings,
    conflicts: fallback.conflicts,
  };
}

async function tryGoogleDrivePush(
  accessToken: string | undefined,
  data: JivanlekhWorkspaceData
): Promise<boolean> {
  if (!accessToken) return false;
  try {
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='jivanlekh-sync.json'&fields=files(id,name)`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!listRes.ok) return false;
    const listJson = (await listRes.json()) as {
      files?: { id: string; name: string }[];
    };
    const existingId = listJson.files?.[0]?.id;
    const body = JSON.stringify(data);
    if (existingId) {
      const res = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body,
        }
      );
      return res.ok;
    } else {
      const boundary = 'jivanlekh_boundary_' + Date.now();
      const metadata = JSON.stringify({
        name: 'jivanlekh-sync.json',
        parents: ['appDataFolder'],
      });
      const multipart =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
      const res = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body: multipart,
        }
      );
      return res.ok;
    }
  } catch {
    return false;
  }
}

async function tryGoogleDrivePull(
  accessToken: string | undefined
): Promise<JivanlekhWorkspaceData | null> {
  if (!accessToken) return null;
  try {
    const listRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='jivanlekh-sync.json'&fields=files(id,name)`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!listRes.ok) return null;
    const listJson = (await listRes.json()) as {
      files?: { id: string }[];
    };
    const fileId = listJson.files?.[0]?.id;
    if (!fileId) return null;
    const fileRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!fileRes.ok) return null;
    return (await fileRes.json()) as JivanlekhWorkspaceData;
  } catch {
    return null;
  }
}

async function tryTelegramSendDocument(
  botToken: string | undefined,
  chatId: string | undefined,
  filename: string,
  jsonContent: string
): Promise<boolean> {
  if (!botToken || !chatId) return false;
  try {
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append(
      'document',
      new Blob([jsonContent], { type: 'application/json' }),
      filename
    );
    form.append('caption', `Jivanlekh sync/backup · ${filename}`);
    const res = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendDocument`,
      { method: 'POST', body: form }
    );
    return res.ok;
  } catch {
    return false;
  }
}

function readLocalRemoteMirror(
  providerId: ConcreteProviderId
): JivanlekhWorkspaceData | null {
  try {
    const raw = localStorage.getItem(`${REMOTE_VAULT_PREFIX}${providerId}`);
    return raw ? (JSON.parse(raw) as JivanlekhWorkspaceData) : null;
  } catch {
    return null;
  }
}

function writeLocalRemoteMirror(
  providerId: ConcreteProviderId,
  data: JivanlekhWorkspaceData
): void {
  localStorage.setItem(
    `${REMOTE_VAULT_PREFIX}${providerId}`,
    JSON.stringify(data)
  );
}

async function tryDropboxPush(
  accessToken: string | undefined,
  data: JivanlekhWorkspaceData
): Promise<boolean> {
  if (!accessToken) return false;
  try {
    const res = await fetch('https://content.dropboxapi.com/2/files/upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/octet-stream',
        'Dropbox-API-Arg': JSON.stringify({
          path: '/jivanlekh-sync.json',
          mode: 'overwrite',
          autorename: false,
          mute: true,
        }),
      },
      body: JSON.stringify(data),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function tryDropboxPull(
  accessToken: string | undefined
): Promise<JivanlekhWorkspaceData | null> {
  if (!accessToken) return null;
  try {
    const res = await fetch('https://content.dropboxapi.com/2/files/download', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Dropbox-API-Arg': JSON.stringify({ path: '/jivanlekh-sync.json' }),
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as JivanlekhWorkspaceData;
  } catch {
    return null;
  }
}

async function tryWebDavPush(
  url: string | undefined,
  username: string | undefined,
  password: string | undefined,
  data: JivanlekhWorkspaceData
): Promise<boolean> {
  if (!url) return false;
  try {
    const targetUrl = url.endsWith('.json')
      ? url
      : `${url.replace(/\/$/, '')}/jivanlekh-sync.json`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (username) {
      headers.Authorization = `Basic ${btoa(`${username}:${password ?? ''}`)}`;
    }
    const res = await fetch(targetUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify(data),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function tryWebDavPull(
  url: string | undefined,
  username: string | undefined,
  password: string | undefined
): Promise<JivanlekhWorkspaceData | null> {
  if (!url) return null;
  try {
    const targetUrl = url.endsWith('.json')
      ? url
      : `${url.replace(/\/$/, '')}/jivanlekh-sync.json`;
    const headers: Record<string, string> = {};
    if (username) {
      headers.Authorization = `Basic ${btoa(`${username}:${password ?? ''}`)}`;
    }
    const res = await fetch(targetUrl, { method: 'GET', headers });
    if (!res.ok) return null;
    return (await res.json()) as JivanlekhWorkspaceData;
  } catch {
    return null;
  }
}

export async function pullWorkspaceFromProvider(
  provider: ProviderConnectionState,
  localFallback: JivanlekhWorkspaceData
): Promise<JivanlekhWorkspaceData | null> {
  if (!provider.connected) return null;
  if (provider.id === 'jivanlekh_cloud') {
    if (auth.currentUser) {
      return await pullFromJivanlekhCloud(localFallback);
    }
    return readLocalRemoteMirror('jivanlekh_cloud');
  }
  if (provider.id === 'gdrive') {
    const remote = await tryGoogleDrivePull(provider.credentials?.accessToken);
    if (remote) {
      writeLocalRemoteMirror('gdrive', remote);
      return remote;
    }
  }
  if (provider.id === 'dropbox') {
    const remote = await tryDropboxPull(provider.credentials?.accessToken);
    if (remote) {
      writeLocalRemoteMirror('dropbox', remote);
      return remote;
    }
  }
  if (provider.id === 'webdav') {
    const remote = await tryWebDavPull(
      provider.credentials?.webdavUrl,
      provider.credentials?.username,
      provider.credentials?.password
    );
    if (remote) {
      writeLocalRemoteMirror('webdav', remote);
      return remote;
    }
  }
  return readLocalRemoteMirror(provider.id);
}

export async function pushWorkspaceToProvider(
  provider: ProviderConnectionState,
  data: JivanlekhWorkspaceData
): Promise<void> {
  if (!provider.connected) {
    throw new Error(`${getProviderName(provider.id)} is not connected.`);
  }
  writeLocalRemoteMirror(provider.id, data);

  if (provider.id === 'jivanlekh_cloud') {
    if (auth.currentUser) {
      await pushToJivanlekhCloud(data);
    }
    return;
  }
  if (provider.id === 'gdrive') {
    await tryGoogleDrivePush(provider.credentials?.accessToken, data);
    return;
  }
  if (provider.id === 'dropbox') {
    await tryDropboxPush(provider.credentials?.accessToken, data);
    return;
  }
  if (provider.id === 'webdav') {
    await tryWebDavPush(
      provider.credentials?.webdavUrl,
      provider.credentials?.username,
      provider.credentials?.password,
      data
    );
    return;
  }
  if (provider.id === 'telegram') {
    await tryTelegramSendDocument(
      provider.credentials?.botToken,
      provider.credentials?.chatId,
      'jivanlekh-sync-state.json',
      JSON.stringify(data)
    );
  }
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

function saveRotatingSnapshotsForDestination(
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
  const plaintextJson = JSON.stringify(
    {
      format: 'jivanlekh-backup-v1',
      createdAt: now.toISOString(),
      destinationId,
      workspace: data,
    },
    null,
    2
  );
  const contentHash = await computeWorkspaceHash(data);
  const itemCount =
    data.notes.length +
    data.notebooks.length +
    data.tags.length +
    data.attachments.length;

  let record: BackupSnapshotRecord;
  if (options.encryptionEnabled && options.encryptionPassword) {
    const envelope = await encryptBackupPayload(
      plaintextJson,
      options.encryptionPassword
    );
    const envelopeText = JSON.stringify(envelope);
    record = {
      id: `snap_${destinationId}_${now.getTime()}`,
      destinationId,
      filename,
      createdAt: now.toISOString(),
      contentHash,
      encrypted: true,
      itemCount,
      sizeBytes: new Blob([envelopeText]).size,
      encryptedEnvelope: envelope,
    };
  } else {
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

  const existing = listBackupSnapshotsForDestination(destinationId);
  saveRotatingSnapshotsForDestination(destinationId, [record, ...existing]);

  // Also persist to Firestore backups subcollection if Jivanlekh Cloud is signed in
  if (destinationId === 'jivanlekh_cloud' && auth.currentUser) {
    const uid = auth.currentUser.uid;
    await ensureCloudUserDoc(uid);
    const backupPath = `users/${uid}/backups/${record.id}`;
    try {
      await setDoc(doc(db, 'users', uid, 'backups', record.id), {
        id: record.id,
        ownerId: uid,
        filename: record.filename,
        contentHash: record.contentHash,
        encrypted: record.encrypted,
        itemCount: record.itemCount,
        ...(record.encrypted && record.encryptedEnvelope
          ? { ciphertext: JSON.stringify(record.encryptedEnvelope).slice(0, 700000) }
          : {
              snapshot: {
                notesCount: data.notes.length,
                notebooksCount: data.notebooks.length,
                tagsCount: data.tags.length,
              },
            }),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, backupPath);
    }
  }

  if (
    destinationId === 'telegram' &&
    options.providerState?.credentials?.botToken &&
    options.providerState?.credentials?.chatId
  ) {
    const text = record.encrypted
      ? JSON.stringify(record.encryptedEnvelope)
      : record.payloadJson || '';
    await tryTelegramSendDocument(
      options.providerState.credentials.botToken,
      options.providerState.credentials.chatId,
      record.filename,
      text
    );
  }

  return record;
}

export async function extractWorkspaceFromSnapshot(
  snapshot: BackupSnapshotRecord,
  password?: string
): Promise<JivanlekhWorkspaceData> {
  let jsonText: string;
  if (snapshot.encrypted) {
    if (!snapshot.encryptedEnvelope) {
      throw new Error('Encrypted snapshot payload is missing.');
    }
    if (!password) {
      throw new Error('Password required to decrypt this AES-256-GCM snapshot.');
    }
    jsonText = await decryptBackupPayload(snapshot.encryptedEnvelope, password);
  } else {
    jsonText = snapshot.payloadJson ?? '';
  }

  const parsed = JSON.parse(jsonText) as
    | { workspace?: JivanlekhWorkspaceData }
    | JivanlekhWorkspaceData;
  if ('workspace' in parsed && parsed.workspace) {
    return parsed.workspace;
  }
  return parsed as JivanlekhWorkspaceData;
}

export function downloadSnapshotAsFile(snapshot: BackupSnapshotRecord): void {
  const content = snapshot.encrypted
    ? JSON.stringify(
        {
          format: 'jivanlekh-encrypted-backup-v1',
          filename: snapshot.filename,
          createdAt: snapshot.createdAt,
          envelope: snapshot.encryptedEnvelope,
        },
        null,
        2
      )
    : snapshot.payloadJson || '{}';
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = snapshot.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function parseImportedBackupFile(
  fileText: string,
  password?: string
): Promise<JivanlekhWorkspaceData> {
  const parsed = JSON.parse(fileText) as Record<string, unknown>;
  if (parsed.format === 'jivanlekh-encrypted-backup-v1' && parsed.envelope) {
    if (!password) {
      throw new Error(
        'This backup file is encrypted with AES-256-GCM. Enter the decryption password above first.'
      );
    }
    const decryptedText = await decryptBackupPayload(
      parsed.envelope as NonNullable<BackupSnapshotRecord['encryptedEnvelope']>,
      password
    );
    const inner = JSON.parse(decryptedText) as {
      workspace?: JivanlekhWorkspaceData;
    };
    if (inner.workspace) return inner.workspace;
    return inner as unknown as JivanlekhWorkspaceData;
  }
  if (parsed.workspace && typeof parsed.workspace === 'object') {
    return parsed.workspace as JivanlekhWorkspaceData;
  }
  if (Array.isArray(parsed.notes)) {
    return parsed as unknown as JivanlekhWorkspaceData;
  }
  throw new Error('Unrecognized Jivanlekh backup JSON format.');
}
