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
  normalizeBackupPassword,
  stripDeviceOnlySettings,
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
    settings: stripDeviceOnlySettings(workspace.settings),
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
    if (!passphrase || (!normalizeBackupPassword(passphrase) && !passphrase)) {
      throw new BackupImportError(
        'PASSWORD_REQUIRED',
        'This snapshot is encrypted. Enter its password to unlock.'
      );
    }
    try {
      rawJson = await decryptBackupPayload(snapshot.encryptedEnvelope, passphrase);
    } catch {
      throw new BackupImportError(
        'WRONG_PASSWORD',
        'Wrong password for this encrypted backup file.'
      );
    }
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
  const normalized = normalizeBackupPassword(passphrase);
  if (!normalized) {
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
  const envelope = await encryptBackupPayload(plaintextJson, normalized);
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
// 5. IMPORT PIPELINE (Parsing, Decryption, Validation, Preview)
// ============================================================================

export const MAX_SUPPORTED_BACKUP_FORMAT_VERSION = 2;
export const MAX_SUPPORTED_WORKSPACE_SCHEMA_VERSION = 2;

export type BackupImportErrorCode =
  | 'EMPTY_FILE'
  | 'INVALID_JSON'
  | 'WRONG_FORMAT'
  | 'NEWER_VERSION'
  | 'PASSWORD_REQUIRED'
  | 'WRONG_PASSWORD';

export class BackupImportError extends Error {
  readonly code: BackupImportErrorCode;

  constructor(code: BackupImportErrorCode, message: string) {
    super(message);
    this.name = 'BackupImportError';
    this.code = code;
  }
}

export interface WorkspaceBackupCounts {
  notes: number;
  notebooks: number;
  tags: number;
  workspaces: number;
  attachments: number;
}

export interface WorkspaceBackupPreview {
  workspace: JivanlekhWorkspaceData;
  counts: WorkspaceBackupCounts;
  format: string;
  version: number;
  createdAt?: string;
  filename: string;
  encrypted: boolean;
}

export function computeWorkspaceCounts(
  workspace: JivanlekhWorkspaceData
): WorkspaceBackupCounts {
  return {
    notes: Array.isArray(workspace.notes) ? workspace.notes.length : 0,
    notebooks: Array.isArray(workspace.notebooks)
      ? workspace.notebooks.length
      : 0,
    tags: Array.isArray(workspace.tags) ? workspace.tags.length : 0,
    workspaces: Array.isArray(workspace.workspaces)
      ? workspace.workspaces.length
      : 0,
    attachments: Array.isArray(workspace.attachments)
      ? workspace.attachments.length
      : 0,
  };
}

export function formatBackupPreviewCounts(counts: WorkspaceBackupCounts): string {
  const parts = [
    `${counts.notes} ${counts.notes === 1 ? 'note' : 'notes'}`,
    `${counts.notebooks} ${counts.notebooks === 1 ? 'notebook' : 'notebooks'}`,
    `${counts.tags} ${counts.tags === 1 ? 'tag' : 'tags'}`,
    `${counts.workspaces} ${counts.workspaces === 1 ? 'workspace' : 'workspaces'}`,
  ];
  return parts.join(', ');
}

function isEncryptedBackupObject(parsed: Record<string, unknown>): boolean {
  const fmt = typeof parsed.format === 'string' ? parsed.format : '';
  return (
    fmt === JIVANLEKH_ENCRYPTED_BACKUP_FORMAT_V2 ||
    fmt === JIVANLEKH_ENCRYPTED_BACKUP_FORMAT_V1 ||
    /^jivanlekh-encrypted-backup-v\d+$/i.test(fmt) ||
    Boolean(parsed.envelope && typeof parsed.envelope === 'object') ||
    Boolean(parsed.ciphertext && parsed.salt && (parsed.nonce || parsed.iv))
  );
}

function assertSupportedBackupVersion(parsed: Record<string, unknown>): void {
  const fmt = typeof parsed.format === 'string' ? parsed.format : '';
  const fmtMatch = /^jivanlekh-(?:encrypted-)?backup-v(\d+)$/i.exec(fmt);
  const fmtVersion = fmtMatch ? Number(fmtMatch[1]) : null;
  const numericVersion =
    typeof parsed.version === 'number' && Number.isFinite(parsed.version)
      ? parsed.version
      : null;

  const isJivanlekhDoc =
    Boolean(fmtMatch) ||
    (parsed.workspace && typeof parsed.workspace === 'object');

  const detectedVersion = Math.max(
    fmtVersion ?? 0,
    isJivanlekhDoc && numericVersion !== null ? numericVersion : 0
  );

  if (detectedVersion > MAX_SUPPORTED_BACKUP_FORMAT_VERSION) {
    throw new BackupImportError(
      'NEWER_VERSION',
      `Newer app version needed: this backup uses format v${detectedVersion}, which is newer than this app supports (v${MAX_SUPPORTED_BACKUP_FORMAT_VERSION}). Update JivanLekh and try again.`
    );
  }
}

/**
 * Quick non-throwing detector used by the multi-format Importer so that any
 * JivanLekh backup JSON file (plaintext v1/v2, raw workspace, or encrypted)
 * is routed into the backup preview + Merge/Replace flow instead of being
 * misparsed by external note-app JSON branches.
 */
export function detectJivanlekhBackupPayload(rawText: string): {
  isJivanlekhBackup: boolean;
  encrypted: boolean;
  format?: string;
} {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('{')) {
    return { isJivanlekhBackup: false, encrypted: false };
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { isJivanlekhBackup: false, encrypted: false };
    }
    const obj = parsed as Record<string, unknown>;
    const fmt = typeof obj.format === 'string' ? obj.format : '';
    if (/^jivanlekh-(?:encrypted-)?backup-v\d+$/i.test(fmt)) {
      return {
        isJivanlekhBackup: true,
        encrypted: isEncryptedBackupObject(obj),
        format: fmt,
      };
    }
    if (isEncryptedBackupObject(obj)) {
      return {
        isJivanlekhBackup: true,
        encrypted: true,
        format: fmt || JIVANLEKH_ENCRYPTED_BACKUP_FORMAT_V2,
      };
    }
    if (
      obj.workspace &&
      typeof obj.workspace === 'object' &&
      !Array.isArray(obj.workspace)
    ) {
      const ws = obj.workspace as Record<string, unknown>;
      if (Array.isArray(ws.notes) && Array.isArray(ws.notebooks)) {
        return {
          isJivanlekhBackup: true,
          encrypted: false,
          format: fmt || JIVANLEKH_BACKUP_FORMAT_V2,
        };
      }
    }
    if (
      Array.isArray(obj.notes) &&
      Array.isArray(obj.notebooks) &&
      obj.settings &&
      typeof obj.settings === 'object'
    ) {
      return {
        isJivanlekhBackup: true,
        encrypted: false,
        format: 'jivanlekh-workspace-raw',
      };
    }
    return { isJivanlekhBackup: false, encrypted: false };
  } catch {
    return { isJivanlekhBackup: false, encrypted: false };
  }
}

function parseRawWorkspaceObject(
  obj: Record<string, unknown>,
  filename: string,
  encrypted: boolean
): WorkspaceBackupPreview {
  assertSupportedBackupVersion(obj);

  const fmt = typeof obj.format === 'string' ? obj.format : '';
  if (
    fmt === JIVANLEKH_BACKUP_FORMAT_V2 &&
    typeof obj.algorithm === 'string' &&
    obj.algorithm.toUpperCase() !== 'NONE' &&
    !obj.envelope
  ) {
    throw new BackupImportError(
      'WRONG_FORMAT',
      `Wrong format: unsupported backup algorithm "${obj.algorithm}".`
    );
  }

  const candidateRaw =
    obj.workspace && typeof obj.workspace === 'object' && !Array.isArray(obj.workspace)
      ? (obj.workspace as Record<string, unknown>)
      : obj;

  const schemaVersion = candidateRaw.schemaVersion;
  if (
    typeof schemaVersion === 'number' &&
    Number.isFinite(schemaVersion) &&
    schemaVersion > MAX_SUPPORTED_WORKSPACE_SCHEMA_VERSION
  ) {
    throw new BackupImportError(
      'NEWER_VERSION',
      `Newer app version needed: this backup uses workspace schema v${schemaVersion}, which is newer than this app supports (v${MAX_SUPPORTED_WORKSPACE_SCHEMA_VERSION}). Update JivanLekh and try again.`
    );
  }

  const candidate = candidateRaw as unknown as JivanlekhWorkspaceData;
  if (
    !candidate ||
    !Array.isArray(candidate.notes) ||
    !Array.isArray(candidate.notebooks)
  ) {
    throw new BackupImportError(
      'WRONG_FORMAT',
      'Wrong format: this file is not a valid JivanLekh backup (missing notes or notebooks).'
    );
  }

  const normalized = normalizeAndUnsealWorkspace(candidate);
  const counts = computeWorkspaceCounts(normalized);

  return {
    workspace: normalized,
    counts,
    format: fmt || JIVANLEKH_BACKUP_FORMAT_V2,
    version:
      typeof obj.version === 'number' && Number.isFinite(obj.version)
        ? obj.version
        : 2,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : undefined,
    filename,
    encrypted,
  };
}

function parseRawWorkspaceJson(rawText: string): JivanlekhWorkspaceData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new BackupImportError(
      'INVALID_JSON',
      'Wrong format: this backup file is not valid JSON.'
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BackupImportError(
      'WRONG_FORMAT',
      'Wrong format: this file is not a valid JivanLekh backup.'
    );
  }
  return parseRawWorkspaceObject(
    parsed as Record<string, unknown>,
    'snapshot.json',
    false
  ).workspace;
}

/**
 * Inspects and validates an imported JivanLekh backup file and returns its
 * normalized workspace plus item counts for the pre-import preview screen.
 * Throws typed `BackupImportError` with clear human-readable reasons on failure.
 */
export async function inspectWorkspaceBackupFile(
  fileText: string,
  filename: string = 'backup.json',
  passphrase?: string
): Promise<WorkspaceBackupPreview> {
  if (!fileText || !fileText.trim()) {
    throw new BackupImportError(
      'EMPTY_FILE',
      'The selected file is empty and contains no backup data.'
    );
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(fileText);
  } catch {
    throw new BackupImportError(
      'INVALID_JSON',
      'Wrong format: this file is not valid JSON.'
    );
  }

  if (
    !parsedUnknown ||
    typeof parsedUnknown !== 'object' ||
    Array.isArray(parsedUnknown)
  ) {
    throw new BackupImportError(
      'WRONG_FORMAT',
      'Wrong format: expected a JivanLekh JSON backup object.'
    );
  }

  const parsed = parsedUnknown as Record<string, unknown>;
  assertSupportedBackupVersion(parsed);

  if (isEncryptedBackupObject(parsed)) {
    if (!passphrase || (!normalizeBackupPassword(passphrase) && !passphrase)) {
      throw new BackupImportError(
        'PASSWORD_REQUIRED',
        'This backup file is encrypted. Enter its password to unlock and preview it.'
      );
    }
    const envelope = (parsed.envelope ?? parsed) as EncryptedBackupEnvelope;
    let decryptedText: string;
    try {
      decryptedText = await decryptBackupPayload(envelope, passphrase);
    } catch {
      throw new BackupImportError(
        'WRONG_PASSWORD',
        'Wrong password for this encrypted backup file.'
      );
    }

    let innerUnknown: unknown;
    try {
      innerUnknown = JSON.parse(decryptedText);
    } catch {
      throw new BackupImportError(
        'WRONG_FORMAT',
        'Wrong format: decrypted backup content is not valid JSON.'
      );
    }
    if (
      !innerUnknown ||
      typeof innerUnknown !== 'object' ||
      Array.isArray(innerUnknown)
    ) {
      throw new BackupImportError(
        'WRONG_FORMAT',
        'Wrong format: decrypted backup does not contain a JivanLekh workspace.'
      );
    }
    return parseRawWorkspaceObject(
      innerUnknown as Record<string, unknown>,
      filename,
      true
    );
  }

  return parseRawWorkspaceObject(parsed, filename, false);
}

/**
 * Parses an imported JivanLekh backup or workspace export file.
 * Automatically detects:
 * - `jivanlekh-encrypted-backup-v2` / `v1` (XChaCha20-Poly1305 or AES-256-GCM)
 * - Raw `EncryptedBackupEnvelope` JSON
 * - `jivanlekh-backup-v2` / `v1` manifest JSON (algorithm: "NONE")
 * - Raw `JivanlekhWorkspaceData` JSON (including notes sealed with `encryptedPayload`)
 */
export async function parseImportedWorkspaceBackup(
  fileText: string,
  passphrase?: string
): Promise<JivanlekhWorkspaceData> {
  const preview = await inspectWorkspaceBackupFile(
    fileText,
    'backup.json',
    passphrase
  );
  return preview.workspace;
}

