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
import { formatDate, formatFilenameDateStamp } from './dateFormat';
import { stripLinkMarkers } from './linkMarker';
import {
  attachCachedAttachmentPayloadsSync,
  cacheAttachmentMetadataPayloads,
  hydrateWorkspaceAttachments,
} from './attachmentStore';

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

  const attachments = Array.isArray(rawWorkspace.attachments)
    ? rawWorkspace.attachments
    : [];
  cacheAttachmentMetadataPayloads(attachments);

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
    attachments,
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
  const withAttachments = attachCachedAttachmentPayloadsSync(workspace);
  const cleanNotes = withAttachments.notes.map((n) => {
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
    ...withAttachments,
    notes: cleanNotes,
    settings: stripDeviceOnlySettings(withAttachments.settings),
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
  now: Date = new Date(),
  compact = false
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

  const plaintextJson = compact
    ? JSON.stringify(manifest)
    : JSON.stringify(manifest, null, 2);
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
  const dateStamp = formatFilenameDateStamp(now);
  const filename = `JivanLekh-export-${dateStamp}.json`;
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
 * Exports the entire workspace after hydrating all IndexedDB-offloaded drawings, images,
 * and attachments into the `.json` backup file (`jivanlekh-backup-v2`).
 */
export async function exportWorkspaceAsJsonFileFull(
  workspace: JivanlekhWorkspaceData
): Promise<string> {
  const hydrated = await hydrateWorkspaceAttachments(workspace);
  return exportWorkspaceAsJsonFile(hydrated);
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
  const hydrated = await hydrateWorkspaceAttachments(workspace);
  const now = new Date();
  const dateStamp = formatFilenameDateStamp(now);
  const filename = `JivanLekh-encrypted-${dateStamp}.jlbackup.json`;
  const { plaintextJson } = serializeWorkspaceBackupManifest(
    hydrated,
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
  const dateStamp = formatFilenameDateStamp(new Date());
  const filename = `JivanLekh-notes-${dateStamp}.md`;
  const bundle = notes
    .filter((n) => !n.locked && !n.deletedAt && !n.unreadable)
    .map((n) => {
      try {
        const unsealed = n.encryptedPayload ? unsealNoteFromStorage(n) : n;
        const cleanTitle = stripLinkMarkers(unsealed.title || '') || 'Untitled Note';
        return `# ${cleanTitle}\n\n${stripLinkMarkers(unsealed.content)}`;
      } catch {
        const cleanTitle = stripLinkMarkers(n.title || '') || 'Unreadable Note';
        return `# ${cleanTitle}\n\n[Encrypted note could not be decrypted]`;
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
  lines.push(
    `title: ${JSON.stringify(stripLinkMarkers(note.title || '') || 'Untitled Note')}`
  );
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

  const body = stripLinkMarkers(note.content || '');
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

  const dateStamp = formatFilenameDateStamp(new Date());
  const filename = `JivanLekh-markdown-archive-${dateStamp}.zip`;
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  triggerBlobDownload(blob, filename);
  return filename;
}

export interface MdzManifest {
  format: 'mdzip';
  version: '1.0';
  entry: string;
  mode: 'single' | 'project';
  title: string;
  generator: 'JivanLekh';
  createdAt: string;
  notesCount: number;
  notebook?: string;
  tags?: string[];
  assets?: string[];
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const normalized = b64.replace(/\s+/g, '');
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function extractEmbeddedRasterImagesToZip(
  zip: JSZip,
  markdown: string,
  relativePrefix: string,
  counterStart = 1
): { markdown: string; extractedPaths: string[]; nextCounter: number } {
  if (!markdown || !markdown.includes('data:image/')) {
    return { markdown, extractedPaths: [], nextCounter: counterStart };
  }
  let counter = counterStart;
  const extractedPaths: string[] = [];
  const dataImgRx =
    /(!\[[^\]]*\]\()\s*data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)\s*\)/gi;

  const rewritten = markdown.replace(
    dataImgRx,
    (full, prefix: string, rawExt: string, b64: string) => {
      try {
        const bytes = decodeBase64ToBytes(b64);
        if (bytes.length === 0) return full;
        const ext = rawExt.toLowerCase() === 'jpeg' ? 'jpg' : rawExt.toLowerCase();
        const assetPath = `images/image-${counter}.${ext}`;
        counter += 1;
        zip.file(assetPath, bytes);
        extractedPaths.push(assetPath);
        return `${prefix}${relativePrefix}${assetPath})`;
      } catch {
        return full;
      }
    }
  );

  return { markdown: rewritten, extractedPaths, nextCounter: counter };
}

function sanitizeMdzDownloadSlug(title: string, fallback = 'note'): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || fallback;
}

/**
 * Builds an MDZip (`.mdz`) archive for a single note containing `index.md`,
 * `manifest.json`, and any extracted inline raster images under `images/`.
 */
export async function buildNoteMdzArchive(
  note: NoteItem,
  options?: {
    notebookName?: string;
    tagNames?: string[];
    liveBodyOverride?: string;
  }
): Promise<{
  blob: Blob;
  filename: string;
  extractedImages: number;
  manifest: MdzManifest;
}> {
  if (note.locked || note.unreadable) {
    throw new Error('Vaulted or unreadable notes cannot be exported to an unencrypted .mdz archive.');
  }
  const cleanNote = note.encryptedPayload ? unsealNoteFromStorage(note) : note;
  const noteTitle = cleanNote.title?.trim() || 'Untitled Note';
  const notebookName = sanitizePathSegment(
    options?.notebookName || 'General',
    'General'
  );
  const tagNames = (options?.tagNames ?? cleanNote.tags ?? []).filter(Boolean);
  const rawBody = options?.liveBodyOverride ?? cleanNote.content ?? '';

  const zip = new JSZip();
  const { markdown: bodyWithAssetLinks, extractedPaths } =
    extractEmbeddedRasterImagesToZip(zip, rawBody, './', 1);

  const noteForFrontmatter: NoteItem = {
    ...cleanNote,
    title: noteTitle,
    content: bodyWithAssetLinks,
  };
  const indexMd = formatNoteWithFrontmatter(noteForFrontmatter, notebookName, tagNames);
  zip.file('index.md', indexMd);

  const manifest: MdzManifest = {
    format: 'mdzip',
    version: '1.0',
    entry: 'index.md',
    mode: 'single',
    title: noteTitle,
    generator: 'JivanLekh',
    createdAt: new Date().toISOString(),
    notesCount: 1,
    notebook: notebookName,
    ...(tagNames.length > 0 ? { tags: tagNames } : {}),
    ...(extractedPaths.length > 0 ? { assets: extractedPaths } : {}),
  };
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  const filename = `${sanitizeMdzDownloadSlug(noteTitle, 'note')}.mdz`;
  return {
    blob,
    filename,
    extractedImages: extractedPaths.length,
    manifest,
  };
}

/**
 * Exports a single unlocked note as an `.mdz` (MDZip) archive download.
 */
export async function exportNoteAsMdzFile(
  note: NoteItem,
  options?: {
    notebookName?: string;
    tagNames?: string[];
    liveBodyOverride?: string;
  }
): Promise<string> {
  const { blob, filename } = await buildNoteMdzArchive(note, options);
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * Builds an MDZip (`.mdz`) archive containing all unlocked active notes,
 * a root `index.md` catalog, `manifest.json`, and extracted `images/` assets.
 */
export async function buildWorkspaceMdzArchive(
  workspace: JivanlekhWorkspaceData
): Promise<{
  blob: Blob;
  filename: string;
  notesCount: number;
  extractedImages: number;
  manifest: MdzManifest;
}> {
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

  const usedPaths = new Set<string>(['index.md', 'manifest.json']);
  const activeNotes = cleanWorkspace.notes.filter(
    (n) => !n.deletedAt && !n.locked && !n.unreadable
  );

  const catalogByNotebook = new Map<string, Array<{ title: string; path: string }>>();
  const allExtractedPaths: string[] = [];
  let imageCounter = 1;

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

    const depth = Math.max(0, candidatePath.split('/').length - 1);
    const relPrefix = depth > 0 ? '../'.repeat(depth) : './';
    const { markdown: bodyWithAssetLinks, extractedPaths, nextCounter } =
      extractEmbeddedRasterImagesToZip(
        zip,
        note.content || '',
        relPrefix,
        imageCounter
      );
    imageCounter = nextCounter;
    allExtractedPaths.push(...extractedPaths);

    const resolvedTags = (note.tags || [])
      .map((tId) => tagMap.get(tId) || tId)
      .filter(Boolean);

    const mdContent = formatNoteWithFrontmatter(
      { ...note, content: bodyWithAssetLinks },
      nbName,
      resolvedTags
    );
    zip.file(candidatePath, mdContent);

    const group = catalogByNotebook.get(nbName) ?? [];
    group.push({ title: note.title || 'Untitled Note', path: candidatePath });
    catalogByNotebook.set(nbName, group);
  }

  const indexLines: string[] = [
    '# JivanLekh Notes Export',
    '',
    `Exported ${activeNotes.length} unlocked note${activeNotes.length === 1 ? '' : 's'} on ${formatDate(new Date())}.`,
    '',
  ];
  for (const [nbName, entries] of catalogByNotebook.entries()) {
    indexLines.push(`## ${nbName}`, '');
    for (const entry of entries) {
      indexLines.push(`- [${entry.title}](./${encodeURI(entry.path)})`);
    }
    indexLines.push('');
  }
  zip.file('index.md', indexLines.join('\n'));

  const nowIso = new Date().toISOString();
  const manifest: MdzManifest = {
    format: 'mdzip',
    version: '1.0',
    entry: 'index.md',
    mode: 'project',
    title: 'JivanLekh Notes Export',
    generator: 'JivanLekh',
    createdAt: nowIso,
    notesCount: activeNotes.length,
    ...(allExtractedPaths.length > 0 ? { assets: allExtractedPaths } : {}),
  };
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const dateStamp = formatFilenameDateStamp(new Date(nowIso));
  const filename = `JivanLekh-notes-${dateStamp}.mdz`;
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    blob,
    filename,
    notesCount: activeNotes.length,
    extractedImages: allExtractedPaths.length,
    manifest,
  };
}

/**
 * Exports all unlocked workspace notes as an `.mdz` (MDZip) archive download.
 */
export async function exportWorkspaceAsMdzFile(
  workspace: JivanlekhWorkspaceData
): Promise<string> {
  const { blob, filename } = await buildWorkspaceMdzArchive(workspace);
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

