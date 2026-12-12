import JSZip from 'jszip';
import {
  BackupDestinationId,
  BackupSnapshotRecord,
  JivanlekhWorkspaceData,
  NoteItem,
} from '../types/jivanlekh';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  type EncryptedEnvelope as EncryptedBackupEnvelope,
} from './cryptoBackup';
import {
  stripUnreadableNoteFields,
  unsealNoteFromStorage,
} from './cryptoXChaCha';

// ============================================================================
// 1. CANONICAL SCHEMAS & TYPES
// ============================================================================

export const JIVANLEKH_BACKUP_FORMAT_V1 = 'jivanlekh-backup-v1';
export const JIVANLEKH_BACKUP_FORMAT_V2 = 'jivanlekh-backup-v2';
export const JIVANLEKH_ENCRYPTED_BACKUP_FORMAT_V1 = 'jivanlekh-encrypted-backup-v1';
export const JIVANLEKH_ENCRYPTED_BACKUP_FORMAT_V2 = 'jivanlekh-encrypted-backup-v2';

export interface WorkspaceBackupManifest {
  format: typeof JIVANLEKH_BACKUP_FORMAT_V2 | typeof JIVANLEKH_BACKUP_FORMAT_V1;
  version: 2;
  createdAt: string;
  destinationId?: BackupDestinationId | 'manual_export';
  algorithm: 'NONE';
  itemCounts: {
    notes: number;
    notebooks: number;
    tags: number;
    attachments: number;
    workspaces: number;
  };
  workspace: JivanlekhWorkspaceData;
}

export interface EncryptedWorkspaceBackupFile {
  format:
    | typeof JIVANLEKH_ENCRYPTED_BACKUP_FORMAT_V2
    | typeof JIVANLEKH_ENCRYPTED_BACKUP_FORMAT_V1;
  version: 2;
  filename: string;
  createdAt: string;
  algorithm: 'XCHACHA20-POLY1305' | 'AES-256-GCM';
  envelope: EncryptedBackupEnvelope;
}

// ============================================================================
// 2. WORKSPACE SANITIZATION & NOTE UNSEALING
// ============================================================================

/**
 * Ensures any note that was exported directly from local storage with an
 * `encryptedPayload` (XChaCha20-Poly1305 device-sealed note) is transparently
 * unsealed into plaintext in-memory fields, and strips transient storage fields.
 */
export function normalizeAndUnsealWorkspace(
  rawWorkspace: JivanlekhWorkspaceData
): JivanlekhWorkspaceData {
  const rawNotes = Array.isArray(rawWorkspace.notes) ? rawWorkspace.notes : [];
  const notes: NoteItem[] = rawNotes.map((note) => {
    if (note && typeof note === 'object' && note.encryptedPayload) {
      try {
        return stripUnreadableNoteFields(unsealNoteFromStorage(note));
      } catch {
        return stripUnreadableNoteFields({ ...note, unreadable: true });
      }
    }
    return stripUnreadableNoteFields(note);
  });

  return {
    ...rawWorkspace,
    workspaces: Array.isArray(rawWorkspace.workspaces)
      ? rawWorkspace.workspaces
      : [],
    notebooks: Array.isArray(rawWorkspace.notebooks)
      ? rawWorkspace.notebooks
      : [],
    notes,
    tags: Array.isArray(rawWorkspace.tags) ? rawWorkspace.tags : [],
    attachments: Array.isArray(rawWorkspace.attachments)
      ? rawWorkspace.attachments
      : [],
  };
}

/**
 * Prepares a clean copy of the in-memory workspace for export or backup
 * (ensuring all notes are unsealed before the whole backup payload is serialized
 * or encrypted with XChaCha20-Poly1305). Unreadable notes preserve only their
 * original encrypted payload with runtime flags stripped.
 */
export function prepareWorkspaceForBackupOrExport(
  workspace: JivanlekhWorkspaceData
): JivanlekhWorkspaceData {
  const cleanNotes = workspace.notes.map((n) => {
    if (n.unreadable) {
      return stripUnreadableNoteFields(n);
    }
    try {
      const unsealed = n.encryptedPayload ? unsealNoteFromStorage(n) : n;
      const clean = stripUnreadableNoteFields(unsealed);
      if (!clean.encryptedPayload) return clean;
      const copy = { ...clean };
      delete copy.encryptedPayload;
      return copy;
    } catch {
      return stripUnreadableNoteFields({ ...n, unreadable: true });
    }
  });

  return {
    ...workspace,
    notes: cleanNotes,
  };
}

// ============================================================================
// 3. BACKUP PIPELINE (Creation, Extraction, Snapshot Download)
// ============================================================================

/**
 * Builds the canonical JSON payload for a workspace backup snapshot.
 */
export function serializeWorkspaceBackupManifest(
  workspace: JivanlekhWorkspaceData,
  destinationId: BackupDestinationId | 'manual_export' = 'manual_export',
  now: Date = new Date()
): { manifest: WorkspaceBackupManifest; plaintextJson: string; itemCount: number } {
  const cleanWorkspace = prepareWorkspaceForBackupOrExport(workspace);
  const manifest: WorkspaceBackupManifest = {
    format: JIVANLEKH_BACKUP_FORMAT_V2,
    version: 2,
    createdAt: now.toISOString(),
    destinationId,
    algorithm: 'NONE',
    itemCounts: {
      notes: cleanWorkspace.notes.length,
      notebooks: cleanWorkspace.notebooks.length,
      tags: cleanWorkspace.tags.length,
      attachments: cleanWorkspace.attachments.length,
      workspaces: (cleanWorkspace.workspaces ?? []).length,
    },
    workspace: cleanWorkspace,
  };

  const plaintextJson = JSON.stringify(manifest, null, 2);
  const itemCount =
    cleanWorkspace.notes.length +
    cleanWorkspace.notebooks.length +
    cleanWorkspace.tags.length +
    cleanWorkspace.attachments.length;

  return { manifest, plaintextJson, itemCount };
}

/**
 * Wraps an encrypted backup envelope into the canonical v2 encrypted backup file structure.
 */
export function serializeEncryptedBackupFile(
  envelope: EncryptedBackupEnvelope,
  filename: string,
  createdAt: string = new Date().toISOString()
): string {
  const algorithm =
    envelope.alg ??
    ('algorithm' in envelope ? envelope.algorithm : undefined) ??
    'XCHACHA20-POLY1305';
  const payload: EncryptedWorkspaceBackupFile = {
    format: JIVANLEKH_ENCRYPTED_BACKUP_FORMAT_V2,
    version: 2,
    filename,
    createdAt,
    algorithm,
    envelope,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Extracts and validates `JivanlekhWorkspaceData` from a `BackupSnapshotRecord`.
 * Supports both XChaCha20-Poly1305 and legacy AES-256-GCM encrypted snapshots.
 */
export async function extractWorkspaceFromBackupSnapshot(
  snapshot: BackupSnapshotRecord,
  passphrase?: string
): Promise<JivanlekhWorkspaceData> {
  let rawJson = snapshot.payloadJson;

  if (snapshot.encrypted) {
    if (!snapshot.encryptedEnvelope) {
      throw new Error('Encrypted snapshot is missing its cryptographic envelope.');
    }
    if (!passphrase || !passphrase.trim()) {
      throw new Error(
        'Enter your backup passphrase to decrypt this XChaCha20-Poly1305 / AES-256-GCM snapshot.'
      );
    }
    rawJson = await decryptBackupPayload(snapshot.encryptedEnvelope, passphrase);
  }

  if (!rawJson) {
    throw new Error('Snapshot payload is empty.');
  }

  return parseRawWorkspaceJson(rawJson);
}

/**
 * Triggers a browser download for a `BackupSnapshotRecord`.
 */
export function downloadBackupSnapshotFile(snapshot: BackupSnapshotRecord): void {
  if (snapshot.encrypted && !snapshot.encryptedEnvelope) {
    throw new Error('Encrypted snapshot content is missing from local storage.');
  }
  if (!snapshot.encrypted && !snapshot.payloadJson) {
    throw new Error('Snapshot content is missing from local storage.');
  }
  const content = snapshot.encrypted
    ? serializeEncryptedBackupFile(
        snapshot.encryptedEnvelope!,
        snapshot.filename,
        snapshot.createdAt
      )
    : snapshot.payloadJson!;

  triggerBlobDownload(
    new Blob([content], { type: 'application/json;charset=utf-8' }),
    snapshot.filename
  );
}

// ============================================================================
// 4. EXPORT PIPELINE (JSON, Encrypted Vault Backup, Markdown Bundle, Markdown ZIP)
// ============================================================================

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Exports the entire workspace as a structured `.json` backup file (`jivanlekh-backup-v2`).
 */
export function exportWorkspaceAsJsonFile(workspace: JivanlekhWorkspaceData): string {
  const now = new Date();
  const dateStamp = now.toISOString().slice(0, 10);
  const filename = `Jivanlekh-export-${dateStamp}.json`;
  const { plaintextJson } = serializeWorkspaceBackupManifest(
    workspace,
    'manual_export',
    now
  );
  triggerBlobDownload(
    new Blob([plaintextJson], { type: 'application/json;charset=utf-8' }),
    filename
  );
  return filename;
}

/**
 * Exports the entire workspace encrypted with XChaCha20-Poly1305 using the user's passphrase.
 */
export async function exportWorkspaceAsEncryptedFile(
  workspace: JivanlekhWorkspaceData,
  passphrase: string
): Promise<string> {
  const trimmed = passphrase.trim();
  if (!trimmed) {
    throw new Error('Enter a passphrase to encrypt the XChaCha20-Poly1305 backup export.');
  }
  const now = new Date();
  const dateStamp = now.toISOString().slice(0, 10);
  const filename = `Jivanlekh-encrypted-${dateStamp}.jlbackup.json`;
  const { plaintextJson } = serializeWorkspaceBackupManifest(
    workspace,
    'manual_export',
    now
  );
  const envelope = await encryptBackupPayload(plaintextJson, trimmed);
  const fileText = serializeEncryptedBackupFile(
    envelope,
    filename,
    now.toISOString()
  );
  triggerBlobDownload(
    new Blob([fileText], { type: 'application/json;charset=utf-8' }),
    filename
  );
  return filename;
}

/**
 * Exports unlocked active notes as a single combined Markdown document (`.md`).
 */
export function exportNotesAsMarkdownBundleFile(notes: NoteItem[]): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `Jivanlekh-notes-${dateStamp}.md`;
  const bundle = notes
    .filter((n) => !n.locked && !n.deletedAt && !n.unreadable)
    .map((n) => {
      try {
        const unsealed = n.encryptedPayload ? unsealNoteFromStorage(n) : n;
        return `# ${unsealed.title || 'Untitled Note'}\n\n${unsealed.content}`;
      } catch {
        return `# ${n.title || 'Unreadable Note'}\n\n[Encrypted note could not be decrypted]`;
      }
    })
    .join('\n\n---\n\n');

  triggerBlobDownload(
    new Blob([bundle], { type: 'text/markdown;charset=utf-8' }),
    filename
  );
  return filename;
}

function sanitizePathSegment(input: string, fallback: string): string {
  const cleaned = input
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

function formatNoteWithFrontmatter(
  note: NoteItem,
  notebookName: string,
  tagNames: string[]
): string {
  const lines: string[] = ['---'];
  lines.push(`title: ${JSON.stringify(note.title || 'Untitled Note')}`);
  lines.push(`notebook: ${JSON.stringify(notebookName)}`);
  if (tagNames.length > 0) {
    lines.push(`tags: [${tagNames.map((t) => JSON.stringify(t)).join(', ')}]`);
  }
  if (note.pinned) lines.push('pinned: true');
  if (note.favorite) lines.push('favorite: true');
  if (note.color) {
    lines.push(`color: ${JSON.stringify(note.color)}`);
  }
  lines.push(`created: ${JSON.stringify(note.createdAt)}`);
  lines.push(`updated: ${JSON.stringify(note.updatedAt)}`);
  lines.push('---', '');

  const body = note.content || '';
  return `${lines.join('\n')}${body}`;
}

/**
 * Exports all unlocked notes organized into `<NotebookName>/<NoteTitle>.md` inside a `.zip`
 * archive with YAML frontmatter so it can be re-imported into JivanLekh, Obsidian, or Joplin.
 */
export async function exportWorkspaceAsMarkdownZipFile(
  workspace: JivanlekhWorkspaceData
): Promise<string> {
  const zip = new JSZip();
  const cleanWorkspace = prepareWorkspaceForBackupOrExport(workspace);

  const notebookMap = new Map<string, string>();
  for (const nb of cleanWorkspace.notebooks) {
    if (!nb.deletedAt) {
      notebookMap.set(nb.id, nb.name || 'Notebook');
    }
  }

  const tagMap = new Map<string, string>();
  for (const tag of cleanWorkspace.tags) {
    if (!tag.deletedAt) {
      tagMap.set(tag.id, tag.name);
    }
  }

  const usedPaths = new Set<string>();
  const activeNotes = cleanWorkspace.notes.filter(
    (n) => !n.deletedAt && !n.locked && !n.unreadable
  );

  for (const note of activeNotes) {
    const nbName = sanitizePathSegment(
      (note.notebookId ? notebookMap.get(note.notebookId) : undefined) || 'General',
      'General'
    );
    const baseTitle = sanitizePathSegment(
      note.title || 'Untitled Note',
      'Untitled Note'
    );

    let candidatePath = `${nbName}/${baseTitle}.md`;
    let suffix = 2;
    while (usedPaths.has(candidatePath.toLowerCase())) {
      candidatePath = `${nbName}/${baseTitle} (${suffix}).md`;
      suffix++;
    }
    usedPaths.add(candidatePath.toLowerCase());

    const resolvedTags = (note.tags || [])
      .map((tId) => tagMap.get(tId) || tId)
      .filter(Boolean);

    const mdContent = formatNoteWithFrontmatter(note, nbName, resolvedTags);
    zip.file(candidatePath, mdContent);
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `Jivanlekh-markdown-archive-${dateStamp}.zip`;
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  triggerBlobDownload(blob, filename);
  return filename;
}

// ============================================================================
// 5. IMPORT PIPELINE (Parsing, Decryption, Validation)
// ============================================================================

function parseRawWorkspaceJson(rawText: string): JivanlekhWorkspaceData {
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  const candidate = (obj.workspace ?? obj) as JivanlekhWorkspaceData;
  if (
    !candidate ||
    !Array.isArray(candidate.notes) ||
    !Array.isArray(candidate.notebooks)
  ) {
    throw new Error(
      'Invalid Jivanlekh backup structure: missing notes or notebooks array.'
    );
  }

  return normalizeAndUnsealWorkspace(candidate);
}

/**
 * Parses an imported JivanLekh backup or workspace export file.
 * Automatically detects:
 * - `jivanlekh-encrypted-backup-v2` / `v1` (XChaCha20-Poly1305 or AES-256-GCM)
 * - Raw `EncryptedBackupEnvelope` JSON
 * - `jivanlekh-backup-v2` / `v1` manifest JSON
 * - Raw `JivanlekhWorkspaceData` JSON (including notes sealed with `encryptedPayload`)
 */
export async function parseImportedWorkspaceBackup(
  fileText: string,
  passphrase?: string
): Promise<JivanlekhWorkspaceData> {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(fileText) as Record<string, unknown>;
  } catch {
    throw new Error('The selected file is not a valid JSON backup.');
  }

  const isEncryptedFormat =
    parsed.format === JIVANLEKH_ENCRYPTED_BACKUP_FORMAT_V2 ||
    parsed.format === JIVANLEKH_ENCRYPTED_BACKUP_FORMAT_V1 ||
    (parsed.envelope && typeof parsed.envelope === 'object') ||
    (parsed.ciphertext && parsed.salt && (parsed.nonce || parsed.iv));

  if (isEncryptedFormat) {
    if (!passphrase || !passphrase.trim()) {
      throw new Error(
        'This backup is encrypted (XChaCha20-Poly1305 / AES-256-GCM). Enter your backup passphrase first.'
      );
    }
    const envelope = (parsed.envelope ?? parsed) as EncryptedBackupEnvelope;
    const decryptedText = await decryptBackupPayload(envelope, passphrase);
    return parseRawWorkspaceJson(decryptedText);
  }

  return parseRawWorkspaceJson(fileText);
}
