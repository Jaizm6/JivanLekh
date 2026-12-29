import { sha256 } from '@noble/hashes/sha2.js';
import type { NoteColorId, NoteItem } from '../types/jivanlekh';
import { unsealNoteFromStorage } from './cryptoXChaCha';

export type ImportProviderId =
  | 'jivanlekh_backup'
  | 'enex_archive'
  | 'markdown'
  | 'mdzip'
  | 'text'
  | 'html'
  | 'takeout_archive'
  | 'json_notes'
  | 'html_notebook'
  | 'jex_archive'
  | 'textbundle'
  | 'pages_archive'
  | 'workspace_html'
  | 'checklist_backup'
  | 'rich_markdown'
  | 'vault_canvas'
  | 'encrypted_backup'
  | 'ink_notes';

export interface ImportProviderMeta {
  id: ImportProviderId;
  name: string;
  accept: string;
  extensionsLabel: string;
  instructions: string[];
  supportsZip: boolean;
  experimental?: boolean;
}

export const IMPORT_CHUNK_SIZE = 50;
export const IMPORT_QUOTA_WARNING_RATIO = 0.7;
export const IMPORT_BATCH_UNDO_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Detects Android browsers and Capacitor Android WebView where overly strict
 * extension-only `accept` attributes cause ACTION_GET_CONTENT to gray out
 * `.json` / `.md` files and where `webkitdirectory` is not supported.
 */
export function isAndroidEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (
    window as unknown as { Capacitor?: { getPlatform?: () => string } }
  ).Capacitor;
  if (cap?.getPlatform?.() === 'android') return true;
  if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)) {
    return true;
  }
  return false;
}

const BASE_SAFE_ACCEPT_TOKENS = [
  '.json',
  'application/json',
  'text/plain',
  '.zip',
  'application/zip',
  '.md',
  '.mdz',
  'text/markdown',
];

/**
 * Builds an `accept` filter that includes `.json`, `application/json`,
 * `text/plain`, `.zip`, `.md`, the provider's specific tokens, and a wildcard
 * fallback on Android WebView so valid backup files are never grayed out.
 */
export function buildSafeFileAccept(baseAccept?: string): string {
  const tokens = new Set<string>(BASE_SAFE_ACCEPT_TOKENS);
  if (baseAccept) {
    for (const part of baseAccept.split(',')) {
      const trimmed = part.trim();
      if (trimmed) tokens.add(trimmed);
    }
  }
  if (isAndroidEnvironment()) {
    tokens.add('*/*');
  }
  return Array.from(tokens).join(',');
}

export const IMPORT_PROVIDERS: ImportProviderMeta[] = [
  {
    id: 'jivanlekh_backup',
    name: 'JivanLekh Backup (.json)',
    accept: '.json,application/json,text/plain,.jlbackup,.zip',
    extensionsLabel: '.json (jivanlekh-backup-v2, encrypted)',
    supportsZip: false,
    instructions: [
      'Select any JivanLekh backup or export file (.json or .jlbackup.json).',
      'You will see a preview of its notes, notebooks, tags, and workspaces and choose whether to merge or replace — a safety snapshot of your current data is saved first.',
    ],
  },
  {
    id: 'enex_archive',
    name: 'ENEX Archive (.enex)',
    accept: '.enex,.zip',
    extensionsLabel: '.enex, .zip',
    supportsZip: true,
    instructions: [
      'Export your notebook or selected notes in ENEX format (.enex), or bundle multiple .enex files in a .zip.',
      'Select your .enex or .zip file(s) below — notebooks, tags, checklists, and timestamps are preserved. Embedded <resource> attachments are counted in the preview and not copied.',
    ],
  },
  {
    id: 'markdown',
    name: 'Markdown (.md)',
    accept: '.md,.markdown,.mdz,.txt,.zip',
    extensionsLabel: '.md, .markdown, .mdz, .zip',
    supportsZip: true,
    instructions: [
      'Select one or more .md / .markdown files, .mdz (MDZip) documents, or a .zip archive containing folders of Markdown notes.',
      'YAML frontmatter tags & folder hierarchy will automatically map to JivanLekh tags and notebooks.',
    ],
  },
  {
    id: 'mdzip',
    name: 'MDZip Document (.mdz)',
    accept: '.mdz,.zip,.md,.markdown',
    extensionsLabel: '.mdz, .zip',
    supportsZip: true,
    instructions: [
      'Select one or more .mdz (MDZip) archives exported from JivanLekh or other MDZip-compatible tools.',
      'Markdown notes, YAML frontmatter, tags, and notebook folders are imported locally; bundled images/diagrams are reported in the preview.',
    ],
  },
  {
    id: 'text',
    name: 'Plain Text (.txt)',
    accept: '.txt,.text,.zip',
    extensionsLabel: '.txt, .zip',
    supportsZip: true,
    instructions: [
      'Select one or more .txt files or a .zip folder of plain text notes.',
      'Folder names inside a .zip automatically become Notebooks.',
    ],
  },
  {
    id: 'html',
    name: 'HTML Notes (.html)',
    accept: '.html,.htm,.zip',
    extensionsLabel: '.html, .htm, .zip',
    supportsZip: true,
    instructions: [
      'Select .html / .htm note files or a .zip archive of exported web notes.',
      'Headings, nested lists, checklists, tables, blockquotes, code blocks, links, and formatting are converted to clean Markdown.',
    ],
  },
  {
    id: 'takeout_archive',
    name: 'Takeout Archive (.json / .zip)',
    accept: '.zip,.json,.html',
    extensionsLabel: '.zip (Takeout), .json, .html',
    supportsZip: true,
    instructions: [
      'Select a Takeout .zip archive or individual exported .json / .html note files.',
      'Checklists, note colors, pins, labels (tags), and trashed notes are automatically restored. Image/audio attachments are reported as skipped.',
    ],
  },
  {
    id: 'json_notes',
    name: 'JSON Notes (.json / .zip)',
    accept: '.zip,.json,.txt',
    extensionsLabel: '.zip, .json',
    supportsZip: true,
    instructions: [
      'Export your notes archive as a .zip or notes.json file.',
      'Select the exported .zip or notes.json file below — pins, tags, and trashed state are preserved.',
    ],
  },
  {
    id: 'html_notebook',
    name: 'HTML Notebook (.zip)',
    accept: '.zip,.html,.htm',
    extensionsLabel: '.zip, .html',
    supportsZip: true,
    instructions: [
      'Export your notebooks as an HTML (.zip) archive.',
      'Upload the downloaded .zip file; each notebook folder maps to a JivanLekh Notebook with checklists intact.',
    ],
  },
  {
    id: 'jex_archive',
    name: 'JEX Archive (.jex)',
    accept: '.jex,.zip,.md,.markdown',
    extensionsLabel: '.jex, .zip, .md',
    supportsZip: true,
    instructions: [
      'Export your notes as a JEX (.jex) tar archive or Markdown + Front Matter (.md / .zip).',
      'Select the .jex archive or .zip/.md files below — nested notebooks ("Parent / Child"), tags, and to-dos are reconstructed locally. Binary resources are reported in the preview.',
    ],
  },
  {
    id: 'textbundle',
    name: 'TextBundle (.textpack)',
    accept: '.textpack,.textbundle,.zip,.md',
    extensionsLabel: '.textpack, .textbundle, .zip',
    supportsZip: true,
    instructions: [
      'Select a .textpack archive or zipped .textbundle package.',
      'Reads info.json metadata alongside text.markdown / text.md / text.txt.',
    ],
  },
  {
    id: 'pages_archive',
    name: 'Pages Archive (.zip)',
    accept: '.zip,.md,.html,.htm',
    extensionsLabel: '.zip, .md, .html',
    supportsZip: true,
    instructions: [
      'Export all pages as a Markdown or HTML .zip archive (including Notion exports).',
      'Trailing 32-hex Notion IDs are stripped from file and folder names. CSV database tables are skipped with a warning.',
    ],
  },
  {
    id: 'workspace_html',
    name: 'Workspace HTML (.zip)',
    accept: '.zip,.html,.htm',
    extensionsLabel: '.zip, .html',
    supportsZip: true,
    instructions: [
      'Export your workspace or folders as an HTML (.zip) archive.',
      'Select the .zip or exported .html files below — nested folders become Notebooks.',
    ],
  },
  {
    id: 'checklist_backup',
    name: 'Checklist Backup (.json / .txt)',
    accept: '.txt,.json,.backup,.zip',
    extensionsLabel: '.txt, .json, .zip',
    supportsZip: true,
    instructions: [
      'Export or share notes as .txt or decrypted JSON / .zip.',
      'Checklist items ([V] / [ ]) and note colors automatically map to JivanLekh checklists and colors.',
    ],
  },
  {
    id: 'rich_markdown',
    name: 'Rich Markdown (.zip)',
    accept: '.zip,.md,.markdown,.html,.htm,.json',
    extensionsLabel: '.zip, .md, .html, .json',
    supportsZip: true,
    instructions: [
      'Export your notes as Markdown, HTML, or JSON .zip.',
      'Select the .zip or exported files — notebooks, categories, highlights, and code blocks are preserved.',
    ],
  },
  {
    id: 'vault_canvas',
    name: 'Vault & Canvas (.zip / .canvas)',
    accept: '.zip,.md,.markdown,.canvas',
    extensionsLabel: '.zip (Vault), .md, .canvas',
    supportsZip: true,
    instructions: [
      'Compress your markdown vault folder into a .zip file (or select multiple .md / .canvas files).',
      'Folder hierarchy becomes Notebooks, YAML frontmatter & #tags are imported, and [[wikilinks]] stay readable.',
    ],
  },
  {
    id: 'encrypted_backup',
    name: 'Notesnook Backup (.nnbackup / .json) — Experimental',
    accept: '.nnbackup,.json,.zip',
    extensionsLabel: '.nnbackup, .json, .zip (experimental)',
    supportsZip: true,
    experimental: true,
    instructions: [
      'Experimental: only unencrypted Notesnook exports or decrypted JSON archives can be parsed.',
      'Password-encrypted .nnbackup archives cannot be decrypted locally and will be reported as unsupported. Verify imported notes against your original export.',
    ],
  },
  {
    id: 'ink_notes',
    name: 'Handwriting & Ink (.xopp, SVG)',
    accept: '.xopp,.svg,.xml,.zip',
    extensionsLabel: '.xopp, .svg, .zip',
    supportsZip: true,
    instructions: [
      'Select vector handwriting documents (.xopp gzip-compressed XML or .svg ink drawings).',
      'Files without readable vector strokes are skipped with a warning instead of creating placeholder drawings.',
    ],
  },
];

export interface ParsedImportedNote {
  title: string;
  content: string;
  notebookName: string | null;
  tags: string[];
  pinned: boolean;
  favorite: boolean;
  color: NoteColorId | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ImportFileLoss {
  fileName: string;
  images: number;
  attachments: number;
  drawings: number;
  unsupportedFiles: number;
  notes: string[];
}

export interface ImportLossReport {
  images: number;
  attachments: number;
  drawings: number;
  unsupportedFiles: number;
  perFile: ImportFileLoss[];
}

export interface NotesImportParseResult {
  provider: ImportProviderMeta;
  notes: ParsedImportedNote[];
  notebooks: string[];
  tags: string[];
  warnings: string[];
  filesProcessed: number;
  skippedNotesCount: number;
  lossReport: ImportLossReport;
}

export interface RecentImportBatch {
  batchId: string;
  importedAt: string;
  noteCount: number;
}

export interface DuplicatePartitionResult {
  uniqueNotes: ParsedImportedNote[];
  duplicateNotes: ParsedImportedNote[];
  duplicateCount: number;
}

export interface ImportQuotaImpact {
  incomingBytes: number;
  remainingBytes: number | null;
  quotaBytes: number | null;
  fractionOfRemaining: number | null;
  exceedsWarningThreshold: boolean;
  exceedsRemaining: boolean;
  source: 'estimate' | 'localStorage-fallback' | 'unknown';
}

interface VirtualFile {
  path: string;
  name: string;
  ext: string;
  getText: () => Promise<string>;
  getBytes: () => Promise<Uint8Array>;
  mdzMeta?: {
    title?: string;
    archiveTitle?: string;
    notebook?: string;
    tags?: string[];
    isEntry?: boolean;
  };
  archiveAssetPaths?: Set<string>;
}

const VALID_NOTE_COLORS = new Set<NoteColorId>([
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'gray',
]);

const IMAGE_EXTS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'ico',
  'avif',
  'heic',
  'heif',
  'tif',
  'tiff',
]);

const ATTACHMENT_EXTS = new Set([
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'mp3',
  'wav',
  'ogg',
  'm4a',
  'mp4',
  'mov',
  'webm',
  'aac',
  'flac',
  'bin',
  'dat',
  '7z',
  'rar',
  'tar',
  'gz',
  'eml',
  'ics',
  'vcf',
  'zip',
]);

const DRAWING_EXTS = new Set(['sketch', 'excalidraw', 'drawio', 'ink', 'xopp', 'svg']);

const SUPPORTED_TEXT_EXTS = new Set([
  'md',
  'markdown',
  'txt',
  'text',
  'html',
  'htm',
  'json',
  'enex',
  'canvas',
  'xml',
  'svg',
  'xopp',
]);

export function createEmptyLossReport(): ImportLossReport {
  return {
    images: 0,
    attachments: 0,
    drawings: 0,
    unsupportedFiles: 0,
    perFile: [],
  };
}

function recordFileLoss(
  report: ImportLossReport,
  fileName: string,
  delta: {
    images?: number;
    attachments?: number;
    drawings?: number;
    unsupportedFiles?: number;
    note?: string;
  }
): void {
  const images = delta.images ?? 0;
  const attachments = delta.attachments ?? 0;
  const drawings = delta.drawings ?? 0;
  const unsupportedFiles = delta.unsupportedFiles ?? 0;
  if (!images && !attachments && !drawings && !unsupportedFiles && !delta.note) {
    return;
  }

  report.images += images;
  report.attachments += attachments;
  report.drawings += drawings;
  report.unsupportedFiles += unsupportedFiles;

  let entry = report.perFile.find((f) => f.fileName === fileName);
  if (!entry) {
    entry = {
      fileName,
      images: 0,
      attachments: 0,
      drawings: 0,
      unsupportedFiles: 0,
      notes: [],
    };
    report.perFile.push(entry);
  }
  entry.images += images;
  entry.attachments += attachments;
  entry.drawings += drawings;
  entry.unsupportedFiles += unsupportedFiles;
  if (delta.note && !entry.notes.includes(delta.note)) {
    entry.notes.push(delta.note);
  }
}

export function hasLossReportItems(report: ImportLossReport | undefined | null): boolean {
  if (!report) return false;
  return (
    report.images > 0 ||
    report.attachments > 0 ||
    report.drawings > 0 ||
    report.unsupportedFiles > 0 ||
    report.perFile.length > 0
  );
}

/** Strips a trailing Notion export ID suffix (` <32 hex chars>`). */
export function stripNotionIdSuffix(name: string): string {
  return name.replace(/\s+[0-9a-f]{32}$/i, '').trim();
}

function mapExternalColor(raw: unknown): NoteColorId | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    const idxMap: Record<number, NoteColorId> = {
      1: 'red',
      2: 'orange',
      3: 'yellow',
      4: 'green',
      5: 'blue',
      6: 'purple',
      7: 'gray',
      8: 'gray',
      9: 'orange',
    };
    return idxMap[raw] ?? null;
  }
  const val = String(raw).trim().toLowerCase();
  if (!val || val === 'default' || val === 'white' || val === 'none') return null;
  if (VALID_NOTE_COLORS.has(val as NoteColorId)) return val as NoteColorId;
  if (val.includes('red') || val.includes('pink') || val.includes('rose')) return 'red';
  if (val.includes('orange') || val.includes('brown') || val.includes('amber')) return 'orange';
  if (val.includes('yellow')) return 'yellow';
  if (val.includes('green') || val.includes('mint')) return 'green';
  if (val.includes('blue') || val.includes('teal') || val.includes('cerulean') || val.includes('cyan')) return 'blue';
  if (val.includes('purple') || val.includes('violet') || val.includes('lavender')) return 'purple';
  if (val.includes('gray') || val.includes('grey') || val.includes('slate')) return 'gray';
  return null;
}

function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '-')
    .toLowerCase();
}

function safeIsoDate(raw: unknown, fallbackIso: string): string {
  if (raw === null || raw === undefined || raw === '') return fallbackIso;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms =
      raw > 1e14 ? Math.round(raw / 1000) : raw < 1e11 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? fallbackIso : d.toISOString();
  }
  if (typeof raw === 'string') {
    const enMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/i.exec(
      raw.trim()
    );
    if (enMatch) {
      const iso = `${enMatch[1]}-${enMatch[2]}-${enMatch[3]}T${enMatch[4]}:${enMatch[5]}:${enMatch[6]}Z`;
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? fallbackIso : d.toISOString();
  }
  return fallbackIso;
}

function baseNameWithoutExt(path: string): string {
  const filename = path.split('/').pop() || path;
  const withoutExt = filename.replace(/\.[^.]+$/, '');
  const cleaned = stripNotionIdSuffix(withoutExt);
  return cleaned || 'Untitled Note';
}

function folderToNotebookName(path: string): string | null {
  const parts = path.split('/').filter(Boolean);
  if (parts.length <= 1) return null;
  const ignoredRoots = new Set([
    'takeout',
    'keep',
    'notes',
    'export',
    'notebooks',
    'pages',
    'archive',
    'backup',
  ]);
  const folders = parts
    .slice(0, -1)
    .map((seg) => stripNotionIdSuffix(seg))
    .filter((seg) => Boolean(seg) && !ignoredRoots.has(seg.toLowerCase()));
  if (folders.length === 0) return null;
  return folders.join(' / ');
}

function isSafeExternalUrl(rawUrl: string): boolean {
  const cleaned = rawUrl.replace(/[\u0000-\u0020\u007f]+/g, '');
  if (!cleaned) return false;
  return /^(https?:\/\/|mailto:)/i.test(cleaned);
}

function isDangerousProtocolUrl(rawUrl: string): boolean {
  const cleaned = rawUrl.replace(/[\u0000-\u0020\u007f]+/g, '').toLowerCase();
  return (
    cleaned.startsWith('javascript:') ||
    cleaned.startsWith('vbscript:') ||
    cleaned.startsWith('data:text/html') ||
    cleaned.startsWith('data:image/svg+xml')
  );
}

/** Strips `<script>`, dangerous tags, `on*=` attributes, and `javascript:`/`vbscript:` URLs from HTML. */
export function sanitizeImportedHtml(html: string): string {
  if (!html) return '';
  let out = html;
  // Remove paired dangerous blocks
  out = out.replace(
    /<(script|style|iframe|object|embed|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    ''
  );
  // Remove standalone/unclosed dangerous tags
  out = out.replace(
    /<\/?(script|style|iframe|object|embed|noscript|template|meta|link)\b[^>]*>/gi,
    ''
  );
  // Strip inline event handler attributes on remaining tags
  out = out.replace(
    /\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
    ''
  );
  // Neutralize dangerous href/src/xlink:href/formaction URLs
  out = out.replace(
    /\s+(href|src|xlink:href|formaction)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (match, attr: string, dq?: string, sq?: string, bare?: string) => {
      const value = dq ?? sq ?? bare ?? '';
      if (isDangerousProtocolUrl(value)) {
        return '';
      }
      return match;
    }
  );
  return out;
}

/** Strips `<script>`, `on*=` attributes inside raw HTML tags, and `javascript:`/`vbscript:` URLs from Markdown. */
export function sanitizeImportedMarkdown(markdown: string): string {
  if (!markdown) return '';
  let out = markdown;
  // Remove paired script/style/iframe/object/embed tags (including nested/unclosed script tags)
  out = out.replace(
    /<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    ''
  );
  out = out.replace(/<\/?(script|style|iframe|object|embed)\b[^>]*>/gi, '');
  // Strip on*= attributes inside HTML tags
  out = out.replace(/<([a-zA-Z][a-zA-Z0-9:-]*)(\s[^>]*?)?>/g, (full, tag: string, attrs?: string) => {
    if (!attrs) return full;
    let cleanedAttrs = attrs.replace(
      /\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
      ''
    );
    cleanedAttrs = cleanedAttrs.replace(
      /\s+(href|src|xlink:href|formaction)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      (attrMatch, _attrName: string, dq?: string, sq?: string, bare?: string) => {
        const value = dq ?? sq ?? bare ?? '';
        return isDangerousProtocolUrl(value) ? '' : attrMatch;
      }
    );
    return `<${tag}${cleanedAttrs}>`;
  });
  // Neutralize dangerous URLs inside Markdown links/images: [label](javascript:...)
  out = out.replace(
    /(!?\[[^\]]*\]\()\s*([^)]+?)\s*\)/g,
    (full, prefix: string, rawTarget: string) => {
      const targetUrl = rawTarget.replace(/^<|>$/g, '').trim();
      const firstToken = targetUrl.split(/\s+/)[0] || '';
      if (isDangerousProtocolUrl(firstToken)) {
        return prefix.startsWith('!') ? '' : full.slice(1, full.indexOf(']('));
      }
      return full;
    }
  );
  // Neutralize bare javascript:/vbscript: protocol lines
  out = out.replace(/\b(javascript|vbscript)\s*:/gi, '');
  return out;
}

function classifyUnsupportedExt(
  ext: string,
  fileName: string,
  lossReport: ImportLossReport,
  warnings: string[]
): void {
  const lowerExt = ext.toLowerCase();
  if (lowerExt === 'csv') {
    recordFileLoss(lossReport, fileName, {
      unsupportedFiles: 1,
      note: 'CSV database table skipped',
    });
    warnings.push(
      `Skipped Notion CSV ${fileName}: CSV database tables are not imported.`
    );
    return;
  }
  if (IMAGE_EXTS.has(lowerExt)) {
    recordFileLoss(lossReport, fileName, {
      images: 1,
      note: 'Image file not imported',
    });
    return;
  }
  if (DRAWING_EXTS.has(lowerExt)) {
    recordFileLoss(lossReport, fileName, {
      drawings: 1,
      note: 'Drawing file skipped',
    });
    return;
  }
  if (ATTACHMENT_EXTS.has(lowerExt)) {
    recordFileLoss(lossReport, fileName, {
      attachments: 1,
      note: 'Binary attachment not imported',
    });
    return;
  }
  recordFileLoss(lossReport, fileName, {
    unsupportedFiles: 1,
    note: `Unsupported file type (.${lowerExt || 'unknown'})`,
  });
}

/** Lightweight POSIX TAR reader (used for .jex archives). */
function extractTarEntries(
  buffer: ArrayBuffer,
  archiveName: string,
  lossReport: ImportLossReport,
  warnings: string[]
): VirtualFile[] {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');
  const out: VirtualFile[] = [];
  let offset = 0;

  while (offset + 512 <= bytes.length) {
    const header = bytes.subarray(offset, offset + 512);
    let empty = true;
    for (let i = 0; i < 512; i++) {
      if (header[i] !== 0) {
        empty = false;
        break;
      }
    }
    if (empty) break;

    const rawName = decoder.decode(header.subarray(0, 100)).replace(/\0.*$/, '');
    const rawPrefix = decoder.decode(header.subarray(345, 500)).replace(/\0.*$/, '');
    const fullPath = rawPrefix ? `${rawPrefix}/${rawName}` : rawName;

    const sizeStr = decoder
      .decode(header.subarray(124, 136))
      .replace(/\0.*$/, '')
      .trim();
    const size = sizeStr ? parseInt(sizeStr, 8) : 0;
    const typeFlag = String.fromCharCode(header[156] || 48);

    offset += 512;

    if (
      size > 0 &&
      offset + size <= bytes.length &&
      (typeFlag === '0' || typeFlag === '\0' || header[156] === 0)
    ) {
      const slice = bytes.slice(offset, offset + size);
      const name = fullPath.split('/').pop() || fullPath;
      const extMatch = /\.([^.]+)$/.exec(name.toLowerCase());
      const ext = extMatch ? extMatch[1] : '';
      const isJoplinResourcePath = /(^|\/)resources\//i.test(fullPath);

      if (isJoplinResourcePath) {
        if (IMAGE_EXTS.has(ext)) {
          recordFileLoss(lossReport, archiveName, {
            images: 1,
            note: 'Joplin image resource not imported',
          });
        } else {
          recordFileLoss(lossReport, archiveName, {
            attachments: 1,
            note: 'Joplin resource file not imported',
          });
        }
      } else if (!SUPPORTED_TEXT_EXTS.has(ext)) {
        classifyUnsupportedExt(ext, archiveName, lossReport, warnings);
      } else {
        out.push({
          path: fullPath,
          name,
          ext,
          getText: async () => new TextDecoder('utf-8').decode(slice),
          getBytes: async () => slice,
        });
      }
    }

    const paddedSize = Math.ceil(size / 512) * 512;
    offset += paddedSize;
  }

  return out;
}

async function decompressGzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This environment does not support gzip decompression (DecompressionStream).');
  }
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const writePromise = writer.write(safeBytes).then(() => writer.close());
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.length;
    }
  }
  await writePromise;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

async function readXoppXmlText(file: VirtualFile): Promise<string> {
  const bytes = await file.getBytes();
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (isGzip) {
    const plainBytes = await decompressGzipBytes(bytes);
    return new TextDecoder('utf-8').decode(plainBytes);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function normalizeSafeArchiveEntryPath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    return null;
  }
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '..' || seg === '\0')) {
    return null;
  }
  return segments.filter(Boolean).join('/');
}

function resolveRelativeArchivePath(notePath: string, relRef: string): string | null {
  const cleanRef = relRef.split(/[?#]/)[0].replace(/\\/g, '/').trim();
  if (!cleanRef || /^https?:\/\//i.test(cleanRef) || /^data:/i.test(cleanRef)) {
    return null;
  }
  const dirParts = notePath.split('/').slice(0, -1);
  const refParts = cleanRef.replace(/^\.\//, '').split('/');
  const resolved = [...dirParts];
  for (const part of refParts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (resolved.length === 0) return null;
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

async function flattenUploadedFiles(
  files: FileList | File[],
  providerId: ImportProviderId,
  lossReport: ImportLossReport
): Promise<{
  virtualFiles: VirtualFile[];
  warnings: string[];
}> {
  const virtualFiles: VirtualFile[] = [];
  const warnings: string[] = [];

  for (const file of Array.from(files)) {
    const relPath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const lower = file.name.toLowerCase();

    if (lower.endsWith('.csv')) {
      classifyUnsupportedExt('csv', file.name, lossReport, warnings);
      continue;
    }

    if (
      lower.endsWith('.zip') ||
      lower.endsWith('.mdz') ||
      lower.endsWith('.textpack') ||
      lower.endsWith('.nnbackup')
    ) {
      try {
        const { default: JSZip } = await import('jszip');
        const zip = await JSZip.loadAsync(file);
        const rawEntries = Object.values(zip.files);

        const safeEntries: Array<{
          entry: (typeof rawEntries)[number];
          safePath: string;
          name: string;
          ext: string;
        }> = [];

        for (const entry of rawEntries) {
          if (entry.dir) continue;
          if (entry.name.startsWith('__MACOSX/') || entry.name.includes('/.DS_Store')) continue;
          const safePath = normalizeSafeArchiveEntryPath(entry.name);
          if (!safePath) {
            warnings.push(
              `Skipped unsafe path "${entry.name}" inside ${file.name}.`
            );
            recordFileLoss(lossReport, file.name, {
              unsupportedFiles: 1,
              note: 'Unsafe path traversal entry skipped',
            });
            continue;
          }
          const name = safePath.split('/').pop() || safePath;
          const extMatch = /\.([^.]+)$/.exec(name.toLowerCase());
          const ext = extMatch ? extMatch[1] : '';
          safeEntries.push({ entry, safePath, name, ext });
        }

        const manifestCandidate = safeEntries.find(
          (item) => item.safePath.toLowerCase() === 'manifest.json'
        );
        let mdzManifest: {
          isMdz: boolean;
          mode?: 'single' | 'project';
          entryPath?: string;
          title?: string;
          notebook?: string;
          tags?: string[];
        } = { isMdz: lower.endsWith('.mdz') || providerId === 'mdzip' };

        let skipManifestFile = false;
        if (manifestCandidate && (lower.endsWith('.mdz') || providerId === 'mdzip' || providerId === 'markdown')) {
          try {
            const parsedManifest = JSON.parse(
              await manifestCandidate.entry.async('string')
            ) as Record<string, unknown>;
            if (
              parsedManifest &&
              typeof parsedManifest === 'object' &&
              (parsedManifest.format === 'mdzip' || lower.endsWith('.mdz') || providerId === 'mdzip')
            ) {
              skipManifestFile = true;
              const rawEntry =
                typeof parsedManifest.entry === 'string'
                  ? normalizeSafeArchiveEntryPath(parsedManifest.entry) ?? undefined
                  : undefined;
              const rawTags = Array.isArray(parsedManifest.tags)
                ? parsedManifest.tags.map((t) => normalizeTag(String(t))).filter(Boolean)
                : undefined;
              mdzManifest = {
                isMdz: true,
                mode:
                  parsedManifest.mode === 'project' || parsedManifest.mode === 'single'
                    ? parsedManifest.mode
                    : undefined,
                entryPath: rawEntry || 'index.md',
                title:
                  typeof parsedManifest.title === 'string' && parsedManifest.title.trim()
                    ? parsedManifest.title.trim()
                    : undefined,
                notebook:
                  typeof parsedManifest.notebook === 'string' && parsedManifest.notebook.trim()
                    ? parsedManifest.notebook.trim()
                    : undefined,
                tags: rawTags,
              };
            }
          } catch (manifestErr) {
            if (lower.endsWith('.mdz') || providerId === 'mdzip') {
              skipManifestFile = true;
              warnings.push(
                `Could not parse manifest.json in ${file.name}: ${
                  manifestErr instanceof Error ? manifestErr.message : 'invalid JSON'
                }`
              );
            }
          }
        }

        const entryLookupPath = (mdzManifest.entryPath || 'index.md').toLowerCase();
        const markdownEntriesCount = safeEntries.filter(
          (item) => item.ext === 'md' || item.ext === 'markdown'
        ).length;
        const skipCatalogIndex =
          mdzManifest.isMdz &&
          mdzManifest.mode === 'project' &&
          markdownEntriesCount > 1;

        const archiveAssetPaths = new Set<string>();
        const pendingVirtuals: VirtualFile[] = [];

        for (const { entry, safePath, name, ext } of safeEntries) {
          if (skipManifestFile && safePath.toLowerCase() === 'manifest.json') {
            continue;
          }
          if (skipCatalogIndex && safePath.toLowerCase() === entryLookupPath) {
            continue;
          }

          if (ext === 'csv') {
            classifyUnsupportedExt('csv', `${file.name}:${name}`, lossReport, warnings);
            continue;
          }

          if (
            (ext === 'xopp' || ext === 'svg') &&
            providerId !== 'ink_notes'
          ) {
            recordFileLoss(lossReport, `${file.name}:${name}`, {
              drawings: 1,
              note: `Skipped .${ext} outside Handwriting & Ink importer`,
            });
            archiveAssetPaths.add(safePath.toLowerCase());
            continue;
          }

          if (SUPPORTED_TEXT_EXTS.has(ext)) {
            const isEntry =
              mdzManifest.isMdz && safePath.toLowerCase() === entryLookupPath;
            pendingVirtuals.push({
              path: safePath,
              name,
              ext,
              getText: () => entry.async('string'),
              getBytes: () => entry.async('uint8array'),
              ...(mdzManifest.isMdz
                ? {
                    mdzMeta: {
                      ...(isEntry && mdzManifest.title ? { title: mdzManifest.title } : {}),
                      ...(isEntry ? { archiveTitle: baseNameWithoutExt(file.name) } : {}),
                      ...(mdzManifest.notebook ? { notebook: mdzManifest.notebook } : {}),
                      ...(isEntry && mdzManifest.tags ? { tags: mdzManifest.tags } : {}),
                      isEntry,
                    },
                    archiveAssetPaths,
                  }
                : {}),
            });
          } else {
            archiveAssetPaths.add(safePath.toLowerCase());
            classifyUnsupportedExt(ext, file.name, lossReport, warnings);
          }
        }

        virtualFiles.push(...pendingVirtuals);
      } catch (err) {
        if (lower.endsWith('.nnbackup')) {
          virtualFiles.push({
            path: relPath,
            name: file.name,
            ext: 'json',
            getText: () => file.text(),
            getBytes: async () => new Uint8Array(await file.arrayBuffer()),
          });
        } else {
          warnings.push(
            `Could not unpack ${file.name}: ${err instanceof Error ? err.message : 'invalid archive'}`
          );
          recordFileLoss(lossReport, file.name, {
            unsupportedFiles: 1,
            note: 'Corrupt or unreadable archive',
          });
        }
      }
      continue;
    }

    if (lower.endsWith('.jex')) {
      try {
        const buf = await file.arrayBuffer();
        const tarEntries = extractTarEntries(buf, file.name, lossReport, warnings);
        if (tarEntries.length === 0) {
          warnings.push(`No readable entries found inside ${file.name}.`);
        }
        virtualFiles.push(...tarEntries);
      } catch (err) {
        warnings.push(
          `Could not extract JEX archive ${file.name}: ${err instanceof Error ? err.message : 'invalid JEX'}`
        );
        recordFileLoss(lossReport, file.name, {
          unsupportedFiles: 1,
          note: 'Corrupt or unreadable JEX archive',
        });
      }
      continue;
    }

    const extMatch = /\.([^.]+)$/.exec(lower);
    let ext = extMatch ? extMatch[1] : '';
    if (!ext && file.type) {
      if (file.type.includes('json')) ext = 'json';
      else if (file.type.includes('markdown')) ext = 'md';
      else if (file.type.includes('html')) ext = 'html';
      else if (file.type.includes('plain')) ext = 'txt';
    }

    if ((ext === 'xopp' || ext === 'svg') && providerId !== 'ink_notes') {
      recordFileLoss(lossReport, file.name, {
        drawings: 1,
        note: `Skipped .${ext} outside Handwriting & Ink importer`,
      });
      warnings.push(
        `Skipped ${file.name}: select "Handwriting & Ink (.xopp, SVG)" to import .${ext} drawings.`
      );
      continue;
    }

    if (ext && !SUPPORTED_TEXT_EXTS.has(ext) && ext !== 'nnbackup' && ext !== 'backup') {
      classifyUnsupportedExt(ext, file.name, lossReport, warnings);
      continue;
    }

    virtualFiles.push({
      path: relPath,
      name: file.name,
      ext,
      getText: () => file.text(),
      getBytes: async () => new Uint8Array(await file.arrayBuffer()),
    });
  }

  return { virtualFiles, warnings };
}

function countHtmlEmbeddedLosses(html: string): {
  images: number;
  drawings: number;
} {
  if (!html || typeof DOMParser === 'undefined') {
    return { images: 0, drawings: 0 };
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const images = doc.querySelectorAll('img').length;
  const drawings = doc.querySelectorAll('svg, canvas').length;
  return { images, drawings };
}

/** Converts arbitrary HTML / ENML into sanitized, structured JivanLekh Markdown. */
export function htmlToJivanlekhMarkdown(html: string): {
  titleFromDoc: string | null;
  markdown: string;
} {
  // Normalize XML self-closing ENML <en-todo .../> before text/html parsing
  const preSanitized = sanitizeImportedHtml(html).replace(
    /<en-todo\b([^>]*?)\/>/gi,
    '<en-todo$1></en-todo>'
  );

  if (typeof DOMParser === 'undefined') {
    return {
      titleFromDoc: null,
      markdown: sanitizeImportedMarkdown(preSanitized.replace(/<[^>]+>/g, '').trim()),
    };
  }

  const doc = new DOMParser().parseFromString(preSanitized, 'text/html');
  const titleFromDoc =
    doc.querySelector('title')?.textContent?.trim() ||
    null;

  // Remove unsafe / non-content elements
  doc
    .querySelectorAll('script, style, iframe, object, embed, noscript, template, meta, link')
    .forEach((el) => el.remove());

  // Strip event handlers & unsafe URLs on every remaining element
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const attrName = attr.name.toLowerCase();
      if (attrName.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (
        (attrName === 'href' ||
          attrName === 'src' ||
          attrName === 'xlink:href' ||
          attrName === 'formaction') &&
        isDangerousProtocolUrl(attr.value)
      ) {
        el.removeAttribute(attr.name);
      }
    }
  });

  const serializeInline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '').replace(/\s+/g, ' ');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'br') return '\n';
    if (tag === 'en-todo') {
      const checked = el.getAttribute('checked') === 'true';
      const innerTodo = Array.from(el.childNodes).map(serializeInline).join('');
      return `${checked ? '[x] ' : '[ ] '}${innerTodo}`;
    }
    if (tag === 'input' && el.getAttribute('type') === 'checkbox') {
      return el.hasAttribute('checked') || (el as HTMLInputElement).checked
        ? '[x] '
        : '[ ] ';
    }

    const inner = Array.from(el.childNodes).map(serializeInline).join('');
    if (tag === 'strong' || tag === 'b') return inner.trim() ? `**${inner.trim()}**` : '';
    if (tag === 'em' || tag === 'i') return inner.trim() ? `*${inner.trim()}*` : '';
    if (tag === 'u') return inner.trim() ? `<u>${inner.trim()}</u>` : '';
    if (tag === 's' || tag === 'strike' || tag === 'del') return inner.trim() ? `~~${inner.trim()}~~` : '';
    if (tag === 'mark') return inner.trim() ? `==${inner.trim()}==` : '';
    if (tag === 'code') return inner.trim() ? `\`${inner.trim()}\`` : '';
    if (tag === 'a') {
      const href = (el.getAttribute('href') || '').trim();
      if (href && isSafeExternalUrl(href) && !isDangerousProtocolUrl(href)) {
        return `[${inner.trim() || href}](${href})`;
      }
      return inner;
    }
    if (tag === 'img') {
      const alt = el.getAttribute('alt') || 'image';
      const src = (el.getAttribute('src') || '').trim();
      if (src && !src.startsWith('data:') && !isDangerousProtocolUrl(src)) {
        return `![${alt}](${src})`;
      }
      return alt ? `[Image: ${alt}]` : '';
    }
    if (tag === 'span') {
      const styleBg = el.style?.backgroundColor;
      const styleColor = el.style?.color;
      if (styleBg && styleBg !== 'transparent') {
        return inner.trim() ? `==${inner.trim()}==` : '';
      }
      if (styleColor) {
        const mapped = mapExternalColor(styleColor);
        if (mapped && inner.trim()) {
          return `<span data-jl-color="${mapped}">${inner.trim()}</span>`;
        }
      }
    }
    return inner;
  };

  const serializeList = (listEl: HTMLElement, depth: number): string[] => {
    const tag = listEl.tagName.toLowerCase();
    const indent = '  '.repeat(depth);
    const items = Array.from(listEl.children).filter(
      (c) => c.tagName.toLowerCase() === 'li'
    ) as HTMLElement[];
    const lines: string[] = [];

    items.forEach((li, idx) => {
      const inlineParts: string[] = [];
      const nestedLists: HTMLElement[] = [];

      for (const child of Array.from(li.childNodes)) {
        if (
          child.nodeType === Node.ELEMENT_NODE &&
          ['ul', 'ol'].includes((child as HTMLElement).tagName.toLowerCase())
        ) {
          nestedLists.push(child as HTMLElement);
        } else if (
          child.nodeType === Node.ELEMENT_NODE &&
          ['p', 'div'].includes((child as HTMLElement).tagName.toLowerCase())
        ) {
          const pEl = child as HTMLElement;
          const innerNested = Array.from(pEl.children).filter((c) =>
            ['ul', 'ol'].includes(c.tagName.toLowerCase())
          ) as HTMLElement[];
          if (innerNested.length > 0) {
            for (const sub of Array.from(pEl.childNodes)) {
              if (
                sub.nodeType === Node.ELEMENT_NODE &&
                ['ul', 'ol'].includes((sub as HTMLElement).tagName.toLowerCase())
              ) {
                nestedLists.push(sub as HTMLElement);
              } else {
                inlineParts.push(serializeInline(sub));
              }
            }
          } else {
            inlineParts.push(serializeInline(pEl));
          }
        } else {
          inlineParts.push(serializeInline(child));
        }
      }

      const lineTxt = inlineParts
        .join('')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n+/g, ' ')
        .trim();

      if (lineTxt) {
        if (/^\[([ xX])\]\s*/.test(lineTxt)) {
          lines.push(`${indent}- ${lineTxt}`);
        } else if (tag === 'ol') {
          lines.push(`${indent}${idx + 1}. ${lineTxt}`);
        } else {
          lines.push(`${indent}- ${lineTxt}`);
        }
      }

      for (const nested of nestedLists) {
        lines.push(...serializeList(nested, depth + 1));
      }
    });

    return lines;
  };

  const serializeBlocks = (parent: Element): string[] => {
    const out: string[] = [];
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const txt = (child.textContent || '').trim();
        if (txt) out.push(txt);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (/^h([1-6])$/.test(tag)) {
        const lvl = Number(tag.slice(1));
        const txt = Array.from(el.childNodes).map(serializeInline).join('').trim();
        if (txt) out.push(`${'#'.repeat(lvl)} ${txt}`);
        continue;
      }

      if (tag === 'hr') {
        out.push('---');
        continue;
      }

      if (tag === 'img') {
        const mdImg = serializeInline(el).trim();
        if (mdImg) out.push(mdImg);
        continue;
      }

      if (tag === 'pre') {
        const langAttr =
          el.getAttribute('data-language') ||
          el.querySelector('code')?.className.match(/language-([\w-]+)/)?.[1] ||
          '';
        const rawCode = (el.textContent || '').replace(/\n+$/, '');
        out.push(`\`\`\`${langAttr}\n${rawCode}\n\`\`\``);
        continue;
      }

      if (tag === 'blockquote') {
        const innerBlocks = serializeBlocks(el);
        const joined =
          innerBlocks.length > 0
            ? innerBlocks.join('\n\n')
            : Array.from(el.childNodes).map(serializeInline).join('').trim();
        if (joined) {
          out.push(
            joined
              .split('\n')
              .map((ln) => (ln.trim() ? `> ${ln}` : '>'))
              .join('\n')
          );
        }
        continue;
      }

      if (tag === 'ul' || tag === 'ol') {
        const listLines = serializeList(el, 0);
        if (listLines.length > 0) out.push(listLines.join('\n'));
        continue;
      }

      if (tag === 'table') {
        const rows = Array.from(el.querySelectorAll('tr')).map((tr) =>
          Array.from(tr.querySelectorAll('th, td')).map((cell) =>
            Array.from(cell.childNodes)
              .map(serializeInline)
              .join('')
              .replace(/\|/g, '\\|')
              .replace(/\r?\n/g, '<br>')
              .replace(/[ \t]+/g, ' ')
              .trim()
          )
        );
        if (rows.length > 0 && rows[0].length > 0) {
          const cols = Math.max(...rows.map((r) => r.length));
          const pad = (r: string[]) =>
            Array.from({ length: cols }, (_, i) => r[i] ?? '').join(' | ');
          const mdRows = [
            `| ${pad(rows[0])} |`,
            `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`,
            ...rows.slice(1).map((r) => `| ${pad(r)} |`),
          ];
          out.push(mdRows.join('\n'));
        }
        continue;
      }

      const hasBlockChildren = Array.from(el.children).some((c) =>
        [
          'p',
          'div',
          'h1',
          'h2',
          'h3',
          'h4',
          'h5',
          'h6',
          'ul',
          'ol',
          'pre',
          'blockquote',
          'table',
          'hr',
        ].includes(c.tagName.toLowerCase())
      );
      if (hasBlockChildren) {
        out.push(...serializeBlocks(el));
      } else {
        const txt = Array.from(el.childNodes).map(serializeInline).join('').trim();
        if (txt) {
          if (/^\[([ xX])\]\s*/.test(txt)) {
            out.push(`- ${txt}`);
          } else {
            out.push(txt);
          }
        }
      }
    }
    return out;
  };

  const blocks = serializeBlocks(doc.body || doc.documentElement);
  const rawMarkdown = blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  return {
    titleFromDoc,
    markdown: sanitizeImportedMarkdown(rawMarkdown),
  };
}

function parseFrontmatter(raw: string): {
  title?: string;
  tags: string[];
  notebook?: string;
  createdAt?: string;
  updatedAt?: string;
  pinned?: boolean;
  favorite?: boolean;
  color?: NoteColorId | null;
  body: string;
} {
  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
  if (!fmMatch) {
    return { tags: [], body: raw };
  }
  const yaml = fmMatch[1];
  const body = fmMatch[2];
  const tags: string[] = [];
  let title: string | undefined;
  let notebook: string | undefined;
  let createdAt: string | undefined;
  let updatedAt: string | undefined;
  let pinned: boolean | undefined;
  let favorite: boolean | undefined;
  let color: NoteColorId | null | undefined;

  const lines = yaml.split(/\r?\n/);
  let inTagsList = false;

  for (const line of lines) {
    if (inTagsList) {
      const item = /^\s*-\s+(.+)$/.exec(line);
      if (item) {
        const t = normalizeTag(item[1].replace(/^['"]|['"]$/g, ''));
        if (t) tags.push(t);
        continue;
      }
      inTagsList = false;
    }

    const kv = /^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    const val = kv[2].trim().replace(/^['"]|['"]$/g, '');

    if (key === 'title' && val) title = val;
    else if ((key === 'notebook' || key === 'categories' || key === 'folder') && val) {
      notebook = val.replace(/^\[|\]$/g, '').split(',')[0].trim();
    } else if (key === 'created' || key === 'date') createdAt = val;
    else if (key === 'updated' || key === 'modified') updatedAt = val;
    else if (key === 'pinned') pinned = val.toLowerCase() === 'true';
    else if (key === 'favorite') favorite = val.toLowerCase() === 'true';
    else if (key === 'color' && val) color = mapExternalColor(val);
    else if (key === 'tags' || key === 'tag') {
      if (!val) {
        inTagsList = true;
      } else {
        const cleaned = val.replace(/^\[|\]$/g, '');
        cleaned
          .split(',')
          .map((t) => normalizeTag(t.replace(/^['"]|['"]$/g, '')))
          .filter(Boolean)
          .forEach((t) => tags.push(t));
      }
    }
  }

  return { title, tags, notebook, createdAt, updatedAt, pinned, favorite, color, body };
}

/**
 * Extracts inline `#hashtags` while ignoring fenced code blocks, inline code,
 * URLs (including markdown link targets), ATX headings, and hex color codes.
 */
export function extractInlineHashtags(markdown: string): string[] {
  if (!markdown) return [];
  let stripped = markdown;
  // 1. Remove fenced code blocks (``` or ~~~)
  stripped = stripped.replace(/(^|\n)[ \t]*(```|~~~)[\s\S]*?\n[ \t]*\2[^\n]*/g, '$1 ');
  // 2. Remove inline code spans (`...`)
  stripped = stripped.replace(/`[^`\n]*`/g, ' ');
  // 3. Remove ATX headings entirely (including `# Heading` lines)
  stripped = stripped.replace(/^[ \t]*#{1,6}[ \t]+.*$/gm, '');
  // 4. Remove markdown link/image targets ](url)
  stripped = stripped.replace(/\]\([^)]*\)/g, '] ');
  // 5. Remove bare URLs
  stripped = stripped.replace(/\bhttps?:\/\/\S+/gi, ' ');
  stripped = stripped.replace(/\bwww\.\S+/gi, ' ');
  // 6. Remove CSS hex color codes (#rgb, #rgba, #rrggbb, #rrggbbaa)
  stripped = stripped.replace(/(?:^|[\s(,;:])#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?=$|[\s).,;:!?])/g, ' ');

  const tags = new Set<string>();
  const rx = /(?:^|\s)#([a-zA-Z][a-zA-Z0-9_-]{1,30})\b/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(stripped)) !== null) {
    tags.add(m[1].toLowerCase());
  }
  return Array.from(tags);
}

function countMarkdownLocalMediaLosses(
  markdown: string,
  notePath?: string,
  archiveAssetPaths?: Set<string>
): {
  images: number;
  attachments: number;
} {
  let images = 0;
  let attachments = 0;
  const mdImgRx = /!\[[^\]]*\]\(([^)]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = mdImgRx.exec(markdown)) !== null) {
    const src = m[1].trim();
    if (src && !/^https?:\/\//i.test(src) && !/^data:/i.test(src)) {
      if (notePath && archiveAssetPaths && archiveAssetPaths.size > 0) {
        const resolved = resolveRelativeArchivePath(notePath, src);
        if (resolved && archiveAssetPaths.has(resolved.toLowerCase())) {
          // Already accounted for when scanning the archive's binary entries
          continue;
        }
      }
      images += 1;
    }
  }
  const wikiEmbedRx = /!\[\[([^\]]+)\]\]/g;
  while ((m = wikiEmbedRx.exec(markdown)) !== null) {
    const ref = m[1].trim().toLowerCase();
    const extMatch = /\.([^.]+)$/.exec(ref);
    if (extMatch && IMAGE_EXTS.has(extMatch[1])) images += 1;
    else attachments += 1;
  }
  return { images, attachments };
}

function summarizeSkipReasons(reasons: Map<string, number>): string[] {
  const out: string[] = [];
  for (const [reason, count] of reasons.entries()) {
    out.push(`${count} note${count === 1 ? '' : 's'} skipped: ${reason}`);
  }
  return out;
}

function parseEnexArchive(
  xmlText: string,
  fileName: string,
  nowIso: string,
  lossReport: ImportLossReport,
  warnings: string[]
): ParsedImportedNote[] {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const parserErr = doc.querySelector('parsererror');
  if (parserErr) {
    warnings.push(`Could not parse ENEX XML in ${fileName}.`);
    recordFileLoss(lossReport, fileName, {
      unsupportedFiles: 1,
      note: 'Invalid ENEX XML',
    });
    return [];
  }

  const noteNodes = Array.from(doc.querySelectorAll('note'));
  const defaultNotebook = baseNameWithoutExt(fileName);
  let totalResources = 0;

  const parsed = noteNodes.map((node) => {
    const title = node.querySelector('title')?.textContent?.trim() || 'Imported Note';
    const rawContent = node.querySelector('content')?.textContent || '';
    const resourceCount = node.querySelectorAll('resource').length;
    totalResources += resourceCount;

    const htmlLosses = countHtmlEmbeddedLosses(rawContent);
    if (htmlLosses.images || htmlLosses.drawings) {
      recordFileLoss(lossReport, fileName, {
        images: htmlLosses.images,
        drawings: htmlLosses.drawings,
      });
    }

    const { markdown } = htmlToJivanlekhMarkdown(rawContent);
    const createdAt = safeIsoDate(node.querySelector('created')?.textContent, nowIso);
    const updatedAt = safeIsoDate(node.querySelector('updated')?.textContent, createdAt);
    const tags = Array.from(node.querySelectorAll('tag'))
      .map((t) => normalizeTag(t.textContent || ''))
      .filter(Boolean);
    const sourceUrl = node.querySelector('note-attributes > source-url')?.textContent?.trim();
    const safeSource =
      sourceUrl && isSafeExternalUrl(sourceUrl) && !isDangerousProtocolUrl(sourceUrl)
        ? sourceUrl
        : null;
    const content = sanitizeImportedMarkdown(
      safeSource ? `${markdown}\n\n> Source: [${safeSource}](${safeSource})`.trim() : markdown
    );

    return {
      title,
      content,
      notebookName: defaultNotebook || 'Imported',
      tags,
      pinned: false,
      favorite: false,
      color: null,
      createdAt,
      updatedAt,
      deletedAt: null,
    };
  });

  if (totalResources > 0) {
    recordFileLoss(lossReport, fileName, {
      attachments: totalResources,
      note: `${totalResources} ENEX <resource> attachment${totalResources === 1 ? '' : 's'} not imported`,
    });
    warnings.push(
      `${fileName}: ${totalResources} embedded ENEX resource(s) will not be imported.`
    );
  }

  return parsed;
}

async function parseJexFiles(
  files: VirtualFile[],
  nowIso: string,
  lossReport: ImportLossReport,
  warnings: string[]
): Promise<ParsedImportedNote[]> {
  interface JexRawItem {
    id: string;
    type: number;
    title: string;
    body: string;
    parentId: string;
    isTodo: boolean;
    todoCompleted: boolean;
    created: string;
    updated: string;
    noteId?: string;
    tagId?: string;
    sourceFile: string;
  }

  const items: JexRawItem[] = [];
  const fallbackMdFiles: VirtualFile[] = [];

  for (const f of files) {
    if (f.ext !== 'md' && f.ext !== 'markdown' && f.ext !== 'txt') continue;
    const text = await f.getText();

    // Raw JEX/raw-dir item ends with key: value metadata block
    const splitMatch = /\r?\n\r?\nid:\s*([a-f0-9-]{8,})\r?\n([\s\S]+)$/i.exec(text);
    if (!splitMatch) {
      fallbackMdFiles.push(f);
      continue;
    }

    const rawBody = text.slice(0, splitMatch.index);
    const metaText = `id: ${splitMatch[1]}\n${splitMatch[2]}`;
    const meta: Record<string, string> = {};
    for (const ln of metaText.split(/\r?\n/)) {
      const kv = /^([a-zA-Z0-9_]+):\s*(.*)$/.exec(ln);
      if (kv) meta[kv[1].trim()] = kv[2].trim();
    }

    const firstNewline = rawBody.indexOf('\n');
    const titleLine =
      firstNewline >= 0 ? rawBody.slice(0, firstNewline).trim() : rawBody.trim();
    const bodyPart =
      firstNewline >= 0 ? rawBody.slice(firstNewline + 1).trim() : '';

    items.push({
      id: meta.id || f.name,
      type: Number(meta.type_ || '1'),
      title: titleLine || baseNameWithoutExt(f.name),
      body: bodyPart,
      parentId: meta.parent_id || '',
      isTodo: meta.is_todo === '1',
      todoCompleted: Boolean(meta.todo_completed && meta.todo_completed !== '0'),
      created: safeIsoDate(meta.user_created_time || meta.created_time, nowIso),
      updated: safeIsoDate(meta.user_updated_time || meta.updated_time, nowIso),
      noteId: meta.note_id,
      tagId: meta.tag_id,
      sourceFile: f.name,
    });
  }

  const folders = new Map<string, { title: string; parentId: string }>();
  const tagsById = new Map<string, string>();
  const noteTags = new Map<string, string[]>();
  let resourceCount = 0;

  for (const it of items) {
    if (it.type === 2) {
      folders.set(it.id, { title: it.title.trim(), parentId: it.parentId });
    } else if (it.type === 5) {
      tagsById.set(it.id, normalizeTag(it.title));
    } else if (it.type === 4) {
      resourceCount += 1;
      recordFileLoss(lossReport, it.sourceFile, {
        attachments: 1,
        note: 'Joplin resource metadata not imported',
      });
    }
  }

  if (resourceCount > 0) {
    warnings.push(
      `${resourceCount} Joplin resource item(s) will not be imported.`
    );
  }

  const resolveFolderPath = (folderId: string): string | null => {
    if (!folderId) return null;
    const segments: string[] = [];
    const visited = new Set<string>();
    let curr: string | undefined = folderId;
    while (curr && !visited.has(curr)) {
      visited.add(curr);
      const folder = folders.get(curr);
      if (!folder) break;
      if (folder.title) segments.unshift(folder.title);
      curr = folder.parentId || undefined;
    }
    return segments.length > 0 ? segments.join(' / ') : null;
  };

  for (const it of items) {
    if (it.type === 6 && it.noteId && it.tagId) {
      const t = tagsById.get(it.tagId);
      if (t) {
        const arr = noteTags.get(it.noteId) ?? [];
        arr.push(t);
        noteTags.set(it.noteId, arr);
      }
    }
  }

  const parsed: ParsedImportedNote[] = items
    .filter((it) => it.type === 1)
    .map((it) => {
      const rawContent = it.isTodo
        ? `- [${it.todoCompleted ? 'x' : ' '}] ${it.title}\n\n${it.body}`.trim()
        : it.body;
      const sanitized = sanitizeImportedMarkdown(rawContent);
      const mediaLosses = countMarkdownLocalMediaLosses(sanitized);
      if (mediaLosses.images || mediaLosses.attachments) {
        recordFileLoss(lossReport, it.sourceFile, mediaLosses);
      }
      return {
        title: it.title || 'Imported Note',
        content: sanitized,
        notebookName: resolveFolderPath(it.parentId) ?? 'Imported',
        tags: noteTags.get(it.id) ?? [],
        pinned: false,
        favorite: false,
        color: null,
        createdAt: it.created,
        updatedAt: it.updated,
        deletedAt: null,
      };
    });

  // Also handle plain MD export with frontmatter
  for (const f of fallbackMdFiles) {
    const text = await f.getText();
    const fm = parseFrontmatter(text);
    const sanitized = sanitizeImportedMarkdown(fm.body.trim());
    const firstH1 = /^#\s+(.+)$/m.exec(sanitized);
    const mediaLosses = countMarkdownLocalMediaLosses(sanitized);
    if (mediaLosses.images || mediaLosses.attachments) {
      recordFileLoss(lossReport, f.name, mediaLosses);
    }
    parsed.push({
      title: stripNotionIdSuffix(fm.title || firstH1?.[1]?.trim() || baseNameWithoutExt(f.name)),
      content: sanitized,
      notebookName: fm.notebook ? stripNotionIdSuffix(fm.notebook) : folderToNotebookName(f.path) || 'Imported',
      tags: Array.from(new Set([...fm.tags, ...extractInlineHashtags(sanitized)])),
      pinned: false,
      favorite: false,
      color: null,
      createdAt: safeIsoDate(fm.createdAt, nowIso),
      updatedAt: safeIsoDate(fm.updatedAt, nowIso),
      deletedAt: null,
    });
  }

  return parsed;
}

function parseChecklistBackupText(
  raw: string,
  fileName: string,
  nowIso: string
): ParsedImportedNote[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const tryJsonObjects: Record<string, unknown>[] = [];
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        parsed.forEach((o) => o && typeof o === 'object' && tryJsonObjects.push(o));
      } else if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.notes)) {
          parsed.notes.forEach(
            (o: unknown) => o && typeof o === 'object' && tryJsonObjects.push(o as Record<string, unknown>)
          );
        } else {
          tryJsonObjects.push(parsed);
        }
      }
    } catch {
      for (const ln of trimmed.split(/\r?\n/)) {
        const s = ln.trim();
        if (s.startsWith('{') && s.endsWith('}')) {
          try {
            tryJsonObjects.push(JSON.parse(s));
          } catch {
            // Skip malformed NDJSON line
          }
        }
      }
    }
  }

  const convertChecklistLines = (body: string) =>
    body
      .split(/\r?\n/)
      .map((line) => {
        const done = /^\[[vVxX]\]\s*(.*)$/.exec(line.trim());
        if (done) return `- [x] ${done[1]}`;
        const todo = /^\[\s*\]\s*(.*)$/.exec(line.trim());
        if (todo) return `- [ ] ${todo[1]}`;
        return line;
      })
      .join('\n')
      .trim();

  if (tryJsonObjects.length > 0) {
    return tryJsonObjects.map((obj, idx) => {
      const rawNote = String(obj.note ?? obj.content ?? obj.text ?? '');
      const title =
        String(obj.title || '').trim() ||
        rawNote.split(/\r?\n/)[0]?.slice(0, 60).trim() ||
        `Checklist Note ${idx + 1}`;
      const body = sanitizeImportedMarkdown(convertChecklistLines(rawNote));
      const createdAt = safeIsoDate(obj.created_date ?? obj.createdAt, nowIso);
      const updatedAt = safeIsoDate(obj.modified_date ?? obj.updatedAt, createdAt);
      const deleted = Number(obj.folder_id) === 256 || Number(obj.status) === 256;
      return {
        title,
        content: body,
        notebookName: 'Checklists',
        tags: ['checklist'],
        pinned: Number(obj.importance) > 0,
        favorite: false,
        color: mapExternalColor(obj.color_index ?? obj.color),
        createdAt,
        updatedAt,
        deletedAt: deleted ? updatedAt : null,
      };
    });
  }

  const lines = trimmed.split(/\r?\n/);
  const firstLine = lines[0]?.trim() || baseNameWithoutExt(fileName);
  const body = sanitizeImportedMarkdown(
    convertChecklistLines(lines.length > 1 ? lines.slice(1).join('\n') : trimmed)
  );
  return [
    {
      title: firstLine.slice(0, 80),
      content: body,
      notebookName: 'Checklists',
      tags: ['checklist'],
      pinned: false,
      favorite: false,
      color: 'yellow',
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    },
  ];
}

function recordSkip(reasons: Map<string, number>, reason: string): number {
  reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  return 1;
}

export async function parseImportFilesForProvider(
  providerId: ImportProviderId,
  fileList: FileList | File[]
): Promise<NotesImportParseResult> {
  const provider =
    IMPORT_PROVIDERS.find((p) => p.id === providerId) ?? IMPORT_PROVIDERS[0];
  const nowIso = new Date().toISOString();
  const lossReport = createEmptyLossReport();
  const { virtualFiles, warnings } = await flattenUploadedFiles(
    fileList,
    providerId,
    lossReport
  );
  const notes: ParsedImportedNote[] = [];
  let skippedNotesCount = 0;

  if (virtualFiles.length === 0) {
    return {
      provider,
      notes: [],
      notebooks: [],
      tags: [],
      warnings:
        warnings.length > 0
          ? warnings
          : ['No supported note files were found in the selection.'],
      filesProcessed: 0,
      skippedNotesCount: 0,
      lossReport,
    };
  }

  if (providerId === 'jex_archive') {
    const jexNotes = await parseJexFiles(virtualFiles, nowIso, lossReport, warnings);
    notes.push(...jexNotes);
  } else if (providerId === 'textbundle') {
    const bundleDirs = new Map<string, VirtualFile[]>();
    for (const f of virtualFiles) {
      const idx = f.path.lastIndexOf('/');
      const dir = idx >= 0 ? f.path.slice(0, idx) : '';
      const arr = bundleDirs.get(dir) ?? [];
      arr.push(f);
      bundleDirs.set(dir, arr);
    }

    for (const [dir, group] of bundleDirs.entries()) {
      const infoFile = group.find((g) => g.name.toLowerCase() === 'info.json');
      const textFile =
        group.find((g) =>
          ['text.markdown', 'text.md', 'text.txt'].includes(g.name.toLowerCase())
        ) || group.find((g) => ['md', 'markdown', 'txt'].includes(g.ext));
      if (!textFile) continue;

      let title =
        dir.split('/').pop()?.replace(/\.textbundle$/i, '') ||
        baseNameWithoutExt(textFile.name);
      const tags: string[] = [];
      if (infoFile) {
        try {
          const info = JSON.parse(await infoFile.getText());
          if (typeof info.title === 'string' && info.title.trim()) {
            title = info.title.trim();
          }
        } catch (err) {
          warnings.push(
            `Could not parse metadata ${infoFile.name}: ${
              err instanceof Error ? err.message : 'invalid JSON'
            }`
          );
        }
      }
      const rawBody = await textFile.getText();
      const fm = parseFrontmatter(rawBody);
      if (fm.title) title = fm.title;
      const sanitized = sanitizeImportedMarkdown(fm.body.trim());
      tags.push(...fm.tags, ...extractInlineHashtags(sanitized));

      notes.push({
        title: stripNotionIdSuffix(title),
        content: sanitized,
        notebookName: fm.notebook ? stripNotionIdSuffix(fm.notebook) : 'TextBundle',
        tags: Array.from(new Set(tags)),
        pinned: false,
        favorite: false,
        color: null,
        createdAt: safeIsoDate(fm.createdAt, nowIso),
        updatedAt: safeIsoDate(fm.updatedAt, nowIso),
        deletedAt: null,
      });
    }
  } else {
    for (const f of virtualFiles) {
      // Ink / SVG / XOPP — ONLY when explicitly using the ink_notes provider
      if (providerId === 'ink_notes' && (f.ext === 'xopp' || f.ext === 'svg' || f.ext === 'xml')) {
        let inkText = '';
        try {
          inkText = f.ext === 'xopp' ? await readXoppXmlText(f) : await f.getText();
        } catch (err) {
          warnings.push(
            `Skipped ${f.name}: could not read or decompress ink file (${
              err instanceof Error ? err.message : 'read error'
            }).`
          );
          recordFileLoss(lossReport, f.name, {
            drawings: 1,
            note: 'Failed to decompress/read ink file',
          });
          continue;
        }

        const strokes: Array<{
          tool: 'pen';
          color: string;
          size: number;
          points: Array<{ x: number; y: number }>;
        }> = [];

        const strokeRx = /<stroke\b([^>]*)>([\d.\s+-]+)<\/stroke>/gi;
        let sm: RegExpExecArray | null;
        while ((sm = strokeRx.exec(inkText)) !== null) {
          const attrs = sm[1] || '';
          const coords = (sm[2] || '')
            .trim()
            .split(/\s+/)
            .map(Number)
            .filter(Number.isFinite);
          const pts: Array<{ x: number; y: number }> = [];
          for (let i = 0; i + 1 < coords.length; i += 2) {
            pts.push({
              x: Math.round(coords[i]),
              y: Math.round(coords[i + 1]),
            });
          }
          if (pts.length > 0) {
            const colorMatch = /color=["']([^"']+)["']/i.exec(attrs);
            strokes.push({
              tool: 'pen',
              color: colorMatch?.[1] || '#0f172a',
              size: 2.5,
              points: pts.slice(0, 400),
            });
          }
        }

        if (strokes.length === 0) {
          const pathRx = /\bd=["']([^"']+)["']/gi;
          let pm: RegExpExecArray | null;
          while ((pm = pathRx.exec(inkText)) !== null) {
            const nums = (pm[1].match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
            const pts: Array<{ x: number; y: number }> = [];
            for (let i = 0; i + 1 < nums.length; i += 2) {
              pts.push({
                x: Math.max(8, Math.min(760, Math.round(nums[i]))),
                y: Math.max(8, Math.min(340, Math.round(nums[i + 1]))),
              });
            }
            if (pts.length >= 2) {
              strokes.push({
                tool: 'pen',
                color: '#059669',
                size: 2.5,
                points: pts.slice(0, 400),
              });
            }
          }
        }

        if (strokes.length === 0) {
          warnings.push(`Skipped ${f.name}: no vector strokes found.`);
          recordFileLoss(lossReport, f.name, {
            drawings: 1,
            note: 'No vector strokes found',
          });
          continue;
        }

        notes.push({
          title: baseNameWithoutExt(f.name) || 'Imported Ink Sketch',
          content: `:::sketch\n${JSON.stringify(strokes.slice(0, 120))}\n:::`,
          notebookName: folderToNotebookName(f.path) || 'Handwriting & Ink',
          tags: ['ink', 'sketch'],
          pinned: false,
          favorite: false,
          color: 'purple',
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        });
        continue;
      }

      const text = await f.getText();
      const trimmed = text.trim();
      if (!trimmed) continue;

      if (providerId === 'takeout_archive' && f.ext === 'html') {
        const jsonTwin = `${f.path.replace(/\.html?$/i, '')}.json`;
        if (virtualFiles.some((vf) => vf.path.toLowerCase() === jsonTwin.toLowerCase())) {
          continue;
        }
      }

      if (providerId === 'enex_archive' || f.ext === 'enex') {
        notes.push(...parseEnexArchive(text, f.name, nowIso, lossReport, warnings));
        continue;
      }

      if (providerId === 'checklist_backup') {
        notes.push(...parseChecklistBackupText(text, f.name, nowIso));
        continue;
      }

      if (f.ext === 'json' || (!f.ext && trimmed.startsWith('{'))) {
        let data: Record<string, unknown> | unknown[];
        try {
          data = JSON.parse(trimmed);
        } catch (err) {
          warnings.push(
            `Invalid JSON in ${f.name}: ${err instanceof Error ? err.message : 'parse error'}`
          );
          recordFileLoss(lossReport, f.name, {
            unsupportedFiles: 1,
            note: 'Invalid JSON syntax',
          });
          continue;
        }

        const dataObj = !Array.isArray(data) && data && typeof data === 'object' ? data : null;
        const skipReasons = new Map<string, number>();

        // Detect encrypted Notesnook payload (no readable notes array)
        const isNotesnookEncrypted =
          providerId === 'encrypted_backup' &&
          dataObj &&
          !Array.isArray(dataObj.notes) &&
          !(
            dataObj.data &&
            typeof dataObj.data === 'object' &&
            Array.isArray((dataObj.data as Record<string, unknown>).notes)
          ) &&
          (typeof dataObj.cipher === 'string' ||
            typeof dataObj.iv === 'string' ||
            (dataObj.data &&
              typeof dataObj.data === 'object' &&
              typeof (dataObj.data as Record<string, unknown>).cipher === 'string'));

        if (isNotesnookEncrypted) {
          warnings.push(
            `Notesnook import is experimental: ${f.name} appears to be encrypted and cannot be decrypted locally. Export an unencrypted backup instead.`
          );
          recordFileLoss(lossReport, f.name, {
            unsupportedFiles: 1,
            note: 'Encrypted Notesnook backup cannot be decrypted',
          });
          continue;
        }

        const workspaceObj =
          dataObj?.workspace && typeof dataObj.workspace === 'object'
            ? (dataObj.workspace as Record<string, unknown>)
            : null;
        const isJivanlekhManifest =
          Boolean(
            dataObj &&
              typeof dataObj.format === 'string' &&
              /^jivanlekh-backup-v\d+$/i.test(dataObj.format)
          ) ||
          Boolean(
            workspaceObj &&
              Array.isArray(workspaceObj.notes) &&
              Array.isArray(workspaceObj.notebooks)
          );

        // Notesnook / generic data.notes export (experimental)
        if (
          !isJivanlekhManifest &&
          (providerId === 'encrypted_backup' ||
            (dataObj?.data &&
              typeof dataObj.data === 'object' &&
              Array.isArray((dataObj.data as Record<string, unknown>).notes)))
        ) {
          const root = (
            dataObj?.data && typeof dataObj.data === 'object' ? dataObj.data : dataObj
          ) as Record<string, unknown> | null;
          const nnNotes: unknown[] = root && Array.isArray(root.notes) ? root.notes : [];
          if (!root || !Array.isArray(root.notes)) {
            warnings.push(
              `Notesnook import is experimental: unrecognized backup structure in ${f.name}.`
            );
            recordFileLoss(lossReport, f.name, {
              unsupportedFiles: 1,
              note: 'Unrecognized Notesnook backup format',
            });
            continue;
          }

          const nnNotebooks = new Map<string, string>();
          if (Array.isArray(root.notebooks)) {
            for (const nb of root.notebooks) {
              if (nb && typeof nb === 'object') {
                const nbRec = nb as Record<string, unknown>;
                if (nbRec.id && nbRec.title) {
                  nnNotebooks.set(String(nbRec.id), String(nbRec.title));
                }
              }
            }
          }
          const nnContent = new Map<string, string>();
          if (Array.isArray(root.content)) {
            for (const c of root.content) {
              if (c && typeof c === 'object') {
                const cRec = c as Record<string, unknown>;
                if (cRec.noteId && cRec.data) {
                  nnContent.set(String(cRec.noteId), String(cRec.data));
                }
              }
            }
          }

          for (const rawN of nnNotes) {
            try {
              if (!rawN || typeof rawN !== 'object') {
                skippedNotesCount += recordSkip(skipReasons, 'invalid note entry');
                continue;
              }
              const n = rawN as Record<string, unknown>;
              if (n.encrypted || n.cipher || n.encryptedPayload) {
                skippedNotesCount += recordSkip(skipReasons, 'encrypted/undecryptable note');
                continue;
              }
              const rawBody =
                (typeof n.content === 'string'
                  ? n.content
                  : (n.content as { data?: string } | undefined)?.data) ||
                nnContent.get(String(n.id)) ||
                '';
              const body = rawBody.trim().startsWith('<')
                ? htmlToJivanlekhMarkdown(rawBody).markdown
                : sanitizeImportedMarkdown(rawBody.trim());
              notes.push({
                title: String(n.title || 'Imported Note'),
                content: body,
                notebookName:
                  (n.notebooks as string[] | undefined)?.[0]
                    ? nnNotebooks.get(String((n.notebooks as string[])[0])) ?? 'Imported'
                    : 'Imported',
                tags: Array.isArray(n.tags)
                  ? n.tags.map((t) => normalizeTag(String(t))).filter(Boolean)
                  : [],
                pinned: Boolean(n.pinned),
                favorite: Boolean(n.favorite),
                color: mapExternalColor(n.color),
                createdAt: safeIsoDate(n.dateCreated ?? n.createdAt, nowIso),
                updatedAt: safeIsoDate(n.dateModified ?? n.updatedAt, nowIso),
                deletedAt: n.deleted ? safeIsoDate(n.dateDeleted, nowIso) : null,
              });
            } catch (noteErr) {
              skippedNotesCount += recordSkip(
                skipReasons,
                noteErr instanceof Error ? noteErr.message : 'failed to parse note'
              );
            }
          }
          warnings.push(...summarizeSkipReasons(skipReasons));
          continue;
        }

        // Simplenote JSON ({ activeNotes: [], trashedNotes: [] }) or array
        if (
          !isJivanlekhManifest &&
          ((dataObj &&
            (Array.isArray(dataObj.activeNotes) || Array.isArray(dataObj.trashedNotes))) ||
            (providerId === 'json_notes' && Array.isArray(data)))
        ) {
          const processSnList = (arr: unknown[], trashed: boolean) => {
            for (const item of arr) {
              try {
                if (!item || typeof item !== 'object') {
                  skippedNotesCount += recordSkip(skipReasons, 'invalid note entry');
                  continue;
                }
                const rec = item as Record<string, unknown>;
                const explicitTitle =
                  typeof rec.title === 'string'
                    ? rec.title.replace(/^#+\s*/, '').slice(0, 120).trim()
                    : '';
                const rawContent = sanitizeImportedMarkdown(String(rec.content || '').trim());
                const lines = rawContent.split(/\r?\n/);
                const title =
                  explicitTitle ||
                  lines[0]?.replace(/^#+\s*/, '').slice(0, 80).trim() ||
                  'Imported Note';
                const body = explicitTitle
                  ? rawContent
                  : lines.length > 1
                    ? lines.slice(1).join('\n').trim()
                    : rawContent;
                notes.push({
                  title,
                  content: body,
                  notebookName: 'Imported',
                  tags: Array.isArray(rec.tags)
                    ? rec.tags.map((t) => normalizeTag(String(t))).filter(Boolean)
                    : [],
                  pinned: Boolean(rec.pinned),
                  favorite: false,
                  color: null,
                  createdAt: safeIsoDate(rec.creationDate, nowIso),
                  updatedAt: safeIsoDate(rec.lastModified, nowIso),
                  deletedAt: trashed ? nowIso : null,
                });
              } catch (noteErr) {
                skippedNotesCount += recordSkip(
                  skipReasons,
                  noteErr instanceof Error ? noteErr.message : 'failed to parse note'
                );
              }
            }
          };
          if (dataObj) {
            processSnList(Array.isArray(dataObj.activeNotes) ? dataObj.activeNotes : [], false);
            processSnList(Array.isArray(dataObj.trashedNotes) ? dataObj.trashedNotes : [], true);
          }
          if (Array.isArray(data)) processSnList(data, false);
          warnings.push(...summarizeSkipReasons(skipReasons));
          continue;
        }

        // Google Keep Takeout JSON note
        if (
          dataObj &&
          (providerId === 'takeout_archive' ||
            'textContent' in dataObj ||
            'listContent' in dataObj ||
            'userEditedTimestampUsec' in dataObj)
        ) {
          const checklistMd = Array.isArray(dataObj.listContent)
            ? dataObj.listContent
                .map(
                  (li: { text?: string; isChecked?: boolean }) =>
                    `- [${li.isChecked ? 'x' : ' '}] ${li.text || ''}`
                )
                .join('\n')
            : '';
          const content = sanitizeImportedMarkdown(
            [String(dataObj.textContent || '').trim(), checklistMd]
              .filter(Boolean)
              .join('\n\n')
          );

          if (Array.isArray(dataObj.attachments) && dataObj.attachments.length > 0) {
            let keepImages = 0;
            let keepAttachments = 0;
            for (const att of dataObj.attachments) {
              const mime = String((att as { mimetype?: string })?.mimetype || '').toLowerCase();
              if (mime.startsWith('image/')) keepImages += 1;
              else keepAttachments += 1;
            }
            recordFileLoss(lossReport, f.name, {
              images: keepImages,
              attachments: keepAttachments,
              note: 'Keep attachment(s) not imported',
            });
            warnings.push(
              `${f.name}: ${dataObj.attachments.length} Keep attachment(s) will not be imported.`
            );
          }

          const labels: string[] = Array.isArray(dataObj.labels)
            ? dataObj.labels
                .map((l: { name?: string }) => normalizeTag(String(l?.name || '')))
                .filter(Boolean)
            : [];
          const createdAt = safeIsoDate(dataObj.createdTimestampUsec, nowIso);
          const updatedAt = safeIsoDate(dataObj.userEditedTimestampUsec, createdAt);
          notes.push({
            title: String(dataObj.title || '').trim() || baseNameWithoutExt(f.name),
            content,
            notebookName: dataObj.isArchived ? 'Archived Notes' : 'Takeout Notes',
            tags: labels,
            pinned: Boolean(dataObj.isPinned),
            favorite: false,
            color: mapExternalColor(dataObj.color),
            createdAt,
            updatedAt,
            deletedAt: dataObj.isTrashed ? updatedAt : null,
          });
          continue;
        }

        // Generic JSON backup or JivanLekh workspace manifest (v1/v2) with per-note isolation
        const workspaceRoot =
          workspaceObj && Array.isArray(workspaceObj.notes)
            ? workspaceObj
            : dataObj;
        if (workspaceRoot && Array.isArray(workspaceRoot.notes)) {
          const nbMap = new Map<string, string>();
          if (Array.isArray(workspaceRoot.notebooks)) {
            for (const nb of workspaceRoot.notebooks) {
              if (nb && typeof nb === 'object') {
                const nbRec = nb as Record<string, unknown>;
                if (nbRec.id && (nbRec.name || nbRec.title)) {
                  nbMap.set(String(nbRec.id), String(nbRec.name || nbRec.title));
                }
              }
            }
          }
          const tagMap = new Map<string, string>();
          if (Array.isArray(workspaceRoot.tags)) {
            for (const t of workspaceRoot.tags) {
              if (t && typeof t === 'object') {
                const tRec = t as Record<string, unknown>;
                if (tRec.id && tRec.name) {
                  tagMap.set(String(tRec.id), String(tRec.name));
                }
              }
            }
          }

          for (const rawNote of workspaceRoot.notes) {
            try {
              if (!rawNote || typeof rawNote !== 'object') {
                skippedNotesCount += recordSkip(skipReasons, 'invalid note entry');
                continue;
              }
              const candidate = rawNote as NoteItem & Record<string, unknown>;
              const n = candidate.encryptedPayload
                ? unsealNoteFromStorage(candidate)
                : candidate;
              if (n.unreadable || n.encryptedPayload) {
                skippedNotesCount += recordSkip(skipReasons, 'undecryptable encrypted note');
                continue;
              }
              const nRecord = n as unknown as Record<string, unknown>;
              const rawContent = String(
                n.content ?? nRecord.markdown ?? nRecord.html ?? ''
              );
              const content = rawContent.trim().startsWith('<')
                ? htmlToJivanlekhMarkdown(rawContent).markdown
                : sanitizeImportedMarkdown(rawContent.trim());
              notes.push({
                title: String(n.title || baseNameWithoutExt(f.name)),
                content,
                notebookName:
                  (n.notebookId && nbMap.get(String(n.notebookId))) ||
                  folderToNotebookName(f.path) ||
                  provider.name,
                tags: Array.isArray(n.tags)
                  ? n.tags
                      .map((t: unknown) => {
                        const rawTag = String(t);
                        return normalizeTag(tagMap.get(rawTag) || rawTag);
                      })
                      .filter(Boolean)
                  : [],
                pinned: Boolean(n.pinned || nRecord.isPinned),
                favorite: Boolean(n.favorite),
                color: mapExternalColor(n.color),
                createdAt: safeIsoDate(n.createdAt, nowIso),
                updatedAt: safeIsoDate(n.updatedAt, nowIso),
                deletedAt: n.deletedAt ? safeIsoDate(n.deletedAt, nowIso) : null,
              });
            } catch (noteErr) {
              const reason =
                (rawNote as NoteItem)?.encryptedPayload
                  ? 'undecryptable encrypted note'
                  : noteErr instanceof Error
                    ? noteErr.message
                    : 'failed to read note';
              skippedNotesCount += recordSkip(skipReasons, reason);
            }
          }
          warnings.push(...summarizeSkipReasons(skipReasons));
          continue;
        }

        warnings.push(`Unrecognized JSON structure in ${f.name}.`);
        recordFileLoss(lossReport, f.name, {
          unsupportedFiles: 1,
          note: 'Unrecognized JSON format',
        });
        continue;
      }

      if (f.ext === 'canvas') {
        try {
          const canvas = JSON.parse(trimmed);
          const cards = Array.isArray(canvas.nodes)
            ? canvas.nodes
                .filter((n: { text?: string; file?: string }) => n.text || n.file)
                .map((n: { text?: string; file?: string }) =>
                  n.text ? sanitizeImportedMarkdown(n.text) : `- [[${n.file}]]`
                )
            : [];
          notes.push({
            title: `${baseNameWithoutExt(f.name)} (Canvas)`,
            content: cards.join('\n\n---\n\n') || sanitizeImportedMarkdown(trimmed),
            notebookName: folderToNotebookName(f.path) || 'Canvas',
            tags: ['canvas'],
            pinned: false,
            favorite: false,
            color: null,
            createdAt: nowIso,
            updatedAt: nowIso,
            deletedAt: null,
          });
        } catch (err) {
          warnings.push(
            `Invalid JSON in canvas file ${f.name}: ${
              err instanceof Error ? err.message : 'parse error'
            }`
          );
        }
        continue;
      }

      if (f.ext === 'html' || f.ext === 'htm') {
        const htmlLosses = countHtmlEmbeddedLosses(text);
        if (htmlLosses.images || htmlLosses.drawings) {
          recordFileLoss(lossReport, f.name, {
            images: htmlLosses.images,
            drawings: htmlLosses.drawings,
            note: 'Embedded HTML media not copied',
          });
        }
        const { titleFromDoc, markdown } = htmlToJivanlekhMarkdown(text);
        notes.push({
          title:
            titleFromDoc && titleFromDoc.toLowerCase() !== 'document'
              ? stripNotionIdSuffix(titleFromDoc)
              : baseNameWithoutExt(f.name),
          content: markdown,
          notebookName:
            folderToNotebookName(f.path) ||
            (providerId === 'html' ? null : provider.name),
          tags: extractInlineHashtags(markdown),
          pinned: false,
          favorite: false,
          color: null,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        });
        continue;
      }

      // Markdown / Text (.md, .markdown, .txt, .text) & MDZip entries
      const fm = parseFrontmatter(text);
      const bodyWithEmbeds =
        providerId === 'vault_canvas'
          ? fm.body.replace(/!\[\[([^\]]+)\]\]/g, '[Attachment: $1]')
          : fm.body;
      const bodyCleaned = sanitizeImportedMarkdown(bodyWithEmbeds);
      const mediaLosses = countMarkdownLocalMediaLosses(
        fm.body,
        f.path,
        f.archiveAssetPaths
      );
      if (mediaLosses.images || mediaLosses.attachments) {
        recordFileLoss(lossReport, f.name, {
          images: mediaLosses.images,
          attachments: mediaLosses.attachments,
          note: 'Local media reference not copied',
        });
      }
      const firstH1 = /^#\s+(.+)$/m.exec(bodyCleaned);
      const fallbackTitle =
        f.mdzMeta?.isEntry && f.mdzMeta.archiveTitle && f.name.toLowerCase() === 'index.md'
          ? f.mdzMeta.archiveTitle
          : baseNameWithoutExt(f.name);
      const title = stripNotionIdSuffix(
        fm.title ||
          (f.mdzMeta?.isEntry && f.mdzMeta.title ? f.mdzMeta.title : undefined) ||
          firstH1?.[1]?.trim() ||
          fallbackTitle
      );
      const mergedTags = Array.from(
        new Set([
          ...fm.tags,
          ...(f.mdzMeta?.tags ?? []),
          ...extractInlineHashtags(bodyCleaned),
        ])
      );

      notes.push({
        title,
        content: bodyCleaned.trim(),
        notebookName:
          (fm.notebook ? stripNotionIdSuffix(fm.notebook) : null) ||
          folderToNotebookName(f.path) ||
          (f.mdzMeta?.notebook ? stripNotionIdSuffix(f.mdzMeta.notebook) : null) ||
          (providerId === 'markdown' || providerId === 'text' || providerId === 'mdzip'
            ? null
            : provider.name),
        tags: mergedTags,
        pinned: fm.pinned ?? false,
        favorite: fm.favorite ?? false,
        color: fm.color ?? null,
        createdAt: safeIsoDate(fm.createdAt, nowIso),
        updatedAt: safeIsoDate(fm.updatedAt, nowIso),
        deletedAt: null,
      });
    }
  }

  const notebookSet = new Set<string>();
  const tagSet = new Set<string>();
  for (const n of notes) {
    if (n.notebookName) notebookSet.add(n.notebookName);
    for (const t of n.tags) tagSet.add(t);
  }

  return {
    provider,
    notes,
    notebooks: Array.from(notebookSet),
    tags: Array.from(tagSet),
    warnings,
    filesProcessed: virtualFiles.length,
    skippedNotesCount,
    lossReport,
  };
}

/** Deterministic SHA-256 hex content hash (normalized line endings). */
export function computeImportedNoteHash(content: string): string {
  const normalized = content.replace(/\r\n/g, '\n');
  const digest = sha256(new TextEncoder().encode(normalized));
  let hex = '';
  for (let i = 0; i < digest.length; i++) {
    hex += digest[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function buildNoteDedupeKey(note: {
  title: string;
  createdAt: string;
  content: string;
}): string {
  return `${note.title.trim()}\u0000${note.createdAt}\u0000${computeImportedNoteHash(note.content)}`;
}

/** Splits incoming parsed notes into unique notes and exact duplicates against active workspace notes. */
export function partitionDuplicateNotes(
  incoming: ParsedImportedNote[],
  existing: NoteItem[]
): DuplicatePartitionResult {
  const existingKeys = new Set<string>();
  for (const n of existing) {
    if (n.deletedAt || n.unreadable) continue;
    existingKeys.add(buildNoteDedupeKey(n));
  }

  const uniqueNotes: ParsedImportedNote[] = [];
  const duplicateNotes: ParsedImportedNote[] = [];
  for (const note of incoming) {
    const key = buildNoteDedupeKey(note);
    if (existingKeys.has(key)) {
      duplicateNotes.push(note);
    } else {
      uniqueNotes.push(note);
    }
  }

  return {
    uniqueNotes,
    duplicateNotes,
    duplicateCount: duplicateNotes.length,
  };
}

/** Returns import batches from active notes imported within the last 7 days. */
export function getRecentImportBatches(
  notes: NoteItem[],
  nowMs: number = Date.now()
): RecentImportBatch[] {
  const byBatch = new Map<string, { importedAt: string; importedMs: number; noteCount: number }>();

  for (const n of notes) {
    if (n.deletedAt || !n.importBatchId) continue;
    const ts = n.importedAt || n.createdAt;
    const ms = new Date(ts).getTime();
    if (!Number.isFinite(ms)) continue;
    if (nowMs - ms > IMPORT_BATCH_UNDO_WINDOW_MS) continue;

    const existing = byBatch.get(n.importBatchId);
    if (existing) {
      existing.noteCount += 1;
      if (ms > existing.importedMs) {
        existing.importedMs = ms;
        existing.importedAt = ts;
      }
    } else {
      byBatch.set(n.importBatchId, { importedAt: ts, importedMs: ms, noteCount: 1 });
    }
  }

  return Array.from(byBatch.entries())
    .map(([batchId, info]) => ({
      batchId,
      importedAt: info.importedAt,
      noteCount: info.noteCount,
    }))
    .sort((a, b) => new Date(b.importedAt).getTime() - new Date(a.importedAt).getTime());
}

/** Estimates whether importing `notes` would exceed 70% of remaining storage quota. */
export async function estimateImportQuotaImpact(
  notes: ParsedImportedNote[],
  overrideEstimate?: { quota?: number; usage?: number }
): Promise<ImportQuotaImpact> {
  const encoder = new TextEncoder();
  const incomingBytes = encoder.encode(JSON.stringify(notes)).length;

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  let source: ImportQuotaImpact['source'] = 'unknown';

  if (overrideEstimate && typeof overrideEstimate.quota === 'number') {
    quotaBytes = overrideEstimate.quota;
    usageBytes = overrideEstimate.usage ?? 0;
    source = 'estimate';
  } else if (
    typeof navigator !== 'undefined' &&
    navigator.storage &&
    typeof navigator.storage.estimate === 'function'
  ) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number' && est.quota > 0) {
        quotaBytes = est.quota;
        usageBytes = typeof est.usage === 'number' ? est.usage : 0;
        source = 'estimate';
      }
    } catch {
      // Fall through to localStorage fallback
    }
  }

  if (quotaBytes === null && typeof localStorage !== 'undefined') {
    let used = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        const val = localStorage.getItem(key) || '';
        used += (key.length + val.length) * 2;
      }
      quotaBytes = 5 * 1024 * 1024;
      usageBytes = used;
      source = 'localStorage-fallback';
    } catch {
      quotaBytes = null;
      usageBytes = null;
      source = 'unknown';
    }
  }

  if (quotaBytes === null || usageBytes === null) {
    return {
      incomingBytes,
      remainingBytes: null,
      quotaBytes: null,
      fractionOfRemaining: null,
      exceedsWarningThreshold: false,
      exceedsRemaining: false,
      source: 'unknown',
    };
  }

  const remainingBytes = Math.max(0, quotaBytes - usageBytes);
  const fractionOfRemaining =
    remainingBytes > 0 ? incomingBytes / remainingBytes : incomingBytes > 0 ? Infinity : 0;

  return {
    incomingBytes,
    remainingBytes,
    quotaBytes,
    fractionOfRemaining,
    exceedsWarningThreshold: fractionOfRemaining > IMPORT_QUOTA_WARNING_RATIO,
    exceedsRemaining: incomingBytes > remainingBytes,
    source,
  };
}

/** Processes items in chunks of `chunkSize`, yielding to the event loop between chunks. */
export async function chunkedImportRunner<T>(
  items: T[],
  onChunk: (chunk: T[], startIndex: number) => void,
  options?: {
    chunkSize?: number;
    onProgress?: (processed: number, total: number) => void;
    isCancelled?: () => boolean;
    yieldFn?: () => Promise<void>;
  }
): Promise<{ processed: number; cancelled: boolean }> {
  const chunkSize = Math.max(1, options?.chunkSize ?? IMPORT_CHUNK_SIZE);
  const yieldFn =
    options?.yieldFn ?? (() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  let processed = 0;

  for (let i = 0; i < items.length; i += chunkSize) {
    if (options?.isCancelled?.()) {
      return { processed, cancelled: true };
    }
    const chunk = items.slice(i, i + chunkSize);
    onChunk(chunk, i);
    processed += chunk.length;
    options?.onProgress?.(processed, items.length);
    if (i + chunkSize < items.length) {
      await yieldFn();
    }
  }

  return { processed, cancelled: false };
}

export interface ParsedNotesImportOptions {
  targetNotebookId: string | null;
  autoCreateNotebooks: boolean;
  preserveTags: boolean;
  extraTags?: string[];
  onProgress?: (processed: number, total: number) => void;
  isCancelled?: () => boolean;
}

export interface ParsedNotesImportResult {
  ok: boolean;
  cancelled?: boolean;
  batchId?: string;
  notesCount: number;
  notebooksCreated: number;
  tagsCreated: number;
  safetySnapshotFilename?: string;
  safetyWarning?: string;
  error?: string;
}

export interface UndoImportBatchResult {
  ok: boolean;
  undoneCount: number;
  error?: string;
}
