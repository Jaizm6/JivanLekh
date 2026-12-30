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
      'Select your .enex or .zip file(s) below — notebooks, tags, checklists, timestamps, and embedded <resource> images/attachments are imported locally.',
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
      'Checklists, note colors, pins, labels (tags), trashed notes, and bundled image/audio attachments are restored locally. Missing files are reported by note title.',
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
      'Select the .jex archive or .zip/.md files below — nested notebooks ("Parent / Child"), tags, dates, to-dos, images, and attachments from resources/ are imported locally. Encrypted or missing items are reported by note title.',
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

export interface ParsedImportedAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  isImage: boolean;
  sourceRef?: string;
}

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
  sourceId?: string | null;
  plannedId?: string;
  attachments?: ParsedImportedAttachment[];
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

export interface ImportPreviewCounts {
  notes: number;
  notebooks: number;
  tags: number;
  images: number;
  files: number;
  encryptedSkipped: number;
  missingMedia: number;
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
  counts: ImportPreviewCounts;
}

export interface RecentImportBatch {
  batchId: string;
  importedAt: string;
  noteCount: number;
  editedCount: number;
  notebookCount: number;
  tagCount: number;
  attachmentCount: number;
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

interface ArchiveAssetEntry {
  archiveName: string;
  path: string;
  name: string;
  ext: string;
  getBytes: () => Promise<Uint8Array>;
}

interface VirtualFile {
  path: string;
  name: string;
  ext: string;
  getText: () => Promise<string>;
  getBytes: () => Promise<Uint8Array>;
  archiveName?: string;
  isBinaryAsset?: boolean;
  mdzMeta?: {
    title?: string;
    archiveTitle?: string;
    notebook?: string;
    tags?: string[];
    createdAt?: string;
    updatedAt?: string;
    isEntry?: boolean;
  };
  archiveAssetPaths?: Set<string>;
  archiveAssets?: Map<string, ArchiveAssetEntry>;
  usedAssetPaths?: Set<string>;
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

function isSafeNoteLinkUrl(rawUrl: string): boolean {
  const cleaned = rawUrl.replace(/[\u0000-\u0020\u007f]+/g, '');
  if (!cleaned || isDangerousProtocolUrl(cleaned)) return false;
  return /^(https?:\/\/|mailto:|tel:|note:\/\/|attachment:|#)/i.test(cleaned);
}

/** Strips `<script>`, dangerous tags, `on*`/`style`/`class`/`data-*`/`js*` attributes, and unsafe URLs from HTML. */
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
  // Strip event handlers, style, class, data-*, and js* attributes on remaining tags
  out = out.replace(
    /\s+(?:on|data-|js)[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
    ''
  );
  out = out.replace(
    /\s+(?:style|class)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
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

const HTML_BLOCK_TAG_NAMES = new Set([
  'div', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'blockquote', 'pre', 'figure', 'figcaption', 'section',
  'article', 'header', 'footer', 'details', 'summary', 'dl', 'dt', 'dd',
  'hr',
]);

const HTML_INLINE_TAG_NAMES = new Set([
  'strong', 'b', 'em', 'i', 's', 'del', 'strike', 'mark', 'code',
  'a', 'img', 'span', 'sub', 'sup', 'u', 'font', 'center', 'small',
]);

const HTML_VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'wbr', 'col', 'source']);

/** Protects fenced code blocks and inline code spans from HTML conversion and escape cleanup. */
function protectCodeSegments(
  input: string,
  options?: { protectMath?: boolean }
): { masked: string; restore: (text: string) => string } {
  const tokens: string[] = [];
  const stash = (raw: string): string => {
    const idx = tokens.length;
    tokens.push(raw);
    return `\u0000JLCODE${idx}\u0000`;
  };

  let masked = input;
  // 1. Fenced code blocks (``` or ~~~)
  masked = masked.replace(
    /(^|\n)([ \t]{0,3})(```|~~~)[^\n]*\n[\s\S]*?(?:\n[ \t]{0,3}\3[^\n]*(?=\n|$)|$)/g,
    (m, lead: string) => `${lead}${stash(m.slice(lead.length))}`
  );
  // 2. Inline code spans (handles multi-backtick spans)
  masked = masked.replace(/(`+)([^`\n][\s\S]*?)\1/g, (m) => stash(m));
  // 3. Optional math protection when removing stray escapes
  if (options?.protectMath) {
    masked = masked.replace(/\$\$[\s\S]*?\$\$/g, (m) => stash(m));
    masked = masked.replace(/(?<!\$)\$(?!\s|\$)([^\n$]+?)(?<!\s)\$(?!\$)/g, (m) => stash(m));
  }

  return {
    masked,
    restore: (text: string) => {
      let out = text;
      for (let pass = 0; pass < 3 && out.includes('\u0000JLCODE'); pass++) {
        out = out.replace(/\u0000JLCODE(\d+)\u0000/g, (_m, i: string) => tokens[Number(i)] ?? '');
      }
      return out;
    },
  };
}

/** Finds and converts embedded block/inline HTML inside Markdown into clean JivanLekh Markdown. */
function convertEmbeddedHtmlInMarkdown(segment: string): {
  text: string;
  htmlBlocksFixed: number;
} {
  if (!segment.includes('<')) return { text: segment, htmlBlocksFixed: 0 };

  let out = '';
  let pos = 0;
  let htmlBlocksFixed = 0;
  const openTagRx = /<([a-zA-Z][a-zA-Z0-9]*)(?=[\s/>])[^>]*>/g;

  const isInsideMarkdownTableLine = (idx: number): boolean => {
    const lineStart = segment.lastIndexOf('\n', idx - 1) + 1;
    const lineEnd = segment.indexOf('\n', idx);
    const line = segment.slice(lineStart, lineEnd >= 0 ? lineEnd : segment.length);
    return /^\s*\|/.test(line);
  };

  while (pos < segment.length) {
    openTagRx.lastIndex = pos;
    const match = openTagRx.exec(segment);
    if (!match || match.index === undefined) {
      out += segment.slice(pos);
      break;
    }

    const startIdx = match.index;
    const tag = match[1].toLowerCase();
    const isBlock = HTML_BLOCK_TAG_NAMES.has(tag);
    const isInline = HTML_INLINE_TAG_NAMES.has(tag);

    // Keep bare <br> inside Markdown table rows intact so cell line breaks stay clean
    if (tag === 'br' && isInsideMarkdownTableLine(startIdx)) {
      out += segment.slice(pos, startIdx) + '<br>';
      pos = startIdx + match[0].length;
      continue;
    }

    // Keep standalone bare <u>...</u> (strip any attributes on it)
    if (tag === 'u' && /^<u>$/i.test(match[0])) {
      out += segment.slice(pos, startIdx) + match[0];
      pos = startIdx + match[0].length;
      continue;
    }

    if (!isBlock && !isInline && tag !== 'br') {
      out += segment.slice(pos, startIdx + match[0].length);
      pos = startIdx + match[0].length;
      continue;
    }

    // Handle void tags (<img>, <hr>, <br>)
    if (HTML_VOID_TAGS.has(tag) || /\/>\s*$/.test(match[0])) {
      out += segment.slice(pos, startIdx);
      if (tag === 'br') {
        out += '\n';
      } else {
        const converted = htmlToJivanlekhMarkdown(match[0], { skipSanitizePass: true }).markdown;
        out += isBlock ? `\n\n${converted}\n\n` : converted;
      }
      htmlBlocksFixed += 1;
      pos = startIdx + match[0].length;
      continue;
    }

    // Find matching closing tag honoring nesting depth
    let depth = 1;
    let scanPos = startIdx + match[0].length;
    const tagScanRx = new RegExp(`<(\\/)?${tag}(?=[\\s/>])[^>]*>`, 'gi');
    tagScanRx.lastIndex = scanPos;
    let endIdx = -1;
    let innerMatch: RegExpExecArray | null;
    while ((innerMatch = tagScanRx.exec(segment)) !== null) {
      const isClosing = Boolean(innerMatch[1]);
      const isSelfClosing = /\/>\s*$/.test(innerMatch[0]);
      if (isClosing) {
        depth -= 1;
        if (depth === 0) {
          endIdx = innerMatch.index + innerMatch[0].length;
          break;
        }
      } else if (!isSelfClosing) {
        depth += 1;
      }
    }

    if (endIdx < 0) {
      // Unclosed tag — emit as-is and advance (attribute sanitizer will clean it)
      out += segment.slice(pos, startIdx + match[0].length);
      pos = startIdx + match[0].length;
      continue;
    }

    const chunk = segment.slice(startIdx, endIdx);
    const converted = htmlToJivanlekhMarkdown(chunk, { skipSanitizePass: true }).markdown;
    const prefix = segment.slice(pos, startIdx);
    out += prefix;
    if (isBlock) {
      const needsLead = prefix.length > 0 && !/\n\n$/.test(out) && !/^\s*$/.test(out);
      const lead = needsLead ? (out.endsWith('\n') ? '\n' : '\n\n') : '';
      const afterChar = segment[endIdx];
      const trail = afterChar && afterChar !== '\n' ? '\n\n' : '';
      out += `${lead}${converted}${trail}`;
    } else {
      out += converted;
    }
    htmlBlocksFixed += 1;
    pos = endIdx;
  }

  return { text: out, htmlBlocksFixed };
}

/** Removes stray Markdown backslash escapes (such as `1\.` or `\[x\]`) outside code/math, preserving table `\|`. */
function unescapeStrayMarkdownEscapes(text: string): {
  text: string;
  escapesFixed: number;
} {
  if (!text.includes('\\')) return { text, escapesFixed: 0 };
  let escapesFixed = 0;
  const lines = text.split('\n');
  const outLines = lines.map((line) => {
    const isTableLine = /^\s*\|/.test(line);
    // Fix `1\.` -> `1.`, `2\)` -> `2)`
    let next = line.replace(/(?<!\\)(\d+)\\([.)])/g, (_m, num: string, punct: string) => {
      escapesFixed += 1;
      return `${num}${punct}`;
    });
    // Fix stray escaped punctuation (`\[`, `\]`, `\(`, `\)`, `\-`, `\_`, `\~`, `\#`, `\+`)
    // Never touch `\|` inside table rows so column delimiters stay intact
    next = next.replace(
      isTableLine ? /(?<!\\)\\([[\]()\-_~#+*])/g : /(?<!\\)\\([[\]()\-_~#+*|])/g,
      (_m, ch: string) => {
        escapesFixed += 1;
        return ch;
      }
    );
    return next;
  });
  return { text: outLines.join('\n'), escapesFixed };
}

function sanitizeImportedMarkdownWithStats(markdown: string): {
  markdown: string;
  htmlBlocksFixed: number;
  escapesFixed: number;
} {
  if (!markdown) return { markdown: '', htmlBlocksFixed: 0, escapesFixed: 0 };
  const codeGuard = protectCodeSegments(markdown, { protectMath: true });
  let out = codeGuard.masked;

  // Remove paired script/style/iframe/object/embed tags outside code
  out = out.replace(
    /<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    ''
  );
  out = out.replace(/<\/?(script|style|iframe|object|embed)\b[^>]*>/gi, '');

  // Convert embedded HTML blocks & inline HTML tags (outside code) to normal Markdown blocks
  const htmlConv = convertEmbeddedHtmlInMarkdown(out);
  out = htmlConv.text;

  // Strip on*/style/class/data-*/js* attributes on any remaining HTML tags (e.g., <u>)
  out = out.replace(/<([a-zA-Z][a-zA-Z0-9:-]*)(\s[^>]*?)?>/g, (full, tag: string, attrs?: string) => {
    if (!attrs) return full;
    let cleanedAttrs = attrs.replace(
      /\s+(?:on|data-|js)[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
      ''
    );
    cleanedAttrs = cleanedAttrs.replace(
      /\s+(?:style|class)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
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
  // Neutralize bare javascript:/vbscript: protocol lines outside code
  out = out.replace(/\b(javascript|vbscript)\s*:/gi, '');

  // Clean stray Markdown escapes such as `1\.` outside code/math
  const escConv = unescapeStrayMarkdownEscapes(out);
  out = escConv.text.replace(/\n{3,}/g, '\n\n');

  return {
    markdown: codeGuard.restore(out),
    htmlBlocksFixed: htmlConv.htmlBlocksFixed,
    escapesFixed: escConv.escapesFixed,
  };
}

/** Strips `<script>`, `style`/`class`/`data-*`/`js*`/`on*` attrs, converts embedded HTML blocks to Markdown, removes stray escapes, and leaves code blocks untouched. */
export function sanitizeImportedMarkdown(markdown: string): string {
  return sanitizeImportedMarkdownWithStats(markdown).markdown;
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

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  '3gp': 'audio/3gpp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  zip: 'application/zip',
};

function guessMimeType(filename: string, fallback?: string): string {
  if (fallback && fallback.includes('/')) return fallback.split(';')[0].trim().toLowerCase();
  const extMatch = /\.([^.]+)$/.exec(filename.toLowerCase());
  const ext = extMatch ? extMatch[1] : '';
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

function isImageMimeOrName(mimeType: string, filename: string): boolean {
  if (mimeType.toLowerCase().startsWith('image/')) return true;
  const extMatch = /\.([^.]+)$/.exec(filename.toLowerCase());
  return Boolean(extMatch && IMAGE_EXTS.has(extMatch[1]));
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    const sub = bytes.subarray(i, Math.min(i + chunk, bytes.length));
    for (let j = 0; j < sub.length; j++) {
      binary += String.fromCharCode(sub[j]);
    }
  }
  return btoa(binary);
}

function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  return `data:${mimeType || 'application/octet-stream'};base64,${bytesToBase64(bytes)}`;
}

function base64ToBytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function safeDecodeUri(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function makeDeterministicAttachmentId(seed: string): string {
  const digest = sha256(new TextEncoder().encode(seed));
  let hex = '';
  for (let i = 0; i < 8; i++) {
    hex += digest[i].toString(16).padStart(2, '0');
  }
  return `att_imp_${hex}`;
}

/** Pure-TS RFC 1321 MD5 hex helper for matching Evernote `<en-media hash="...">` resources. */
function md5Hex(input: Uint8Array): string {
  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const k = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }
  const origLen = input.length;
  const paddedLen = (((origLen + 8) >> 6) + 1) << 6;
  const buf = new Uint8Array(paddedLen);
  buf.set(input, 0);
  buf[origLen] = 0x80;
  const bitLen = origLen * 8;
  const dv = new DataView(buf.buffer);
  dv.setUint32(paddedLen - 8, bitLen >>> 0, true);
  dv.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < paddedLen; offset += 64) {
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i++) {
      let f = 0;
      let g = 0;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const word = dv.getUint32(offset + g * 4, true);
      const sum = (a + f + k[i] + word) >>> 0;
      const rot = s[i];
      const temp = d;
      d = c;
      c = b;
      b = (b + (((sum << rot) | (sum >>> (32 - rot))) >>> 0)) >>> 0;
      a = temp;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  const out = new Uint8Array(16);
  const outDv = new DataView(out.buffer);
  outDv.setUint32(0, a0, true);
  outDv.setUint32(4, b0, true);
  outDv.setUint32(8, c0, true);
  outDv.setUint32(12, d0, true);
  let hex = '';
  for (let i = 0; i < 16; i++) hex += out[i].toString(16).padStart(2, '0');
  return hex;
}

function resolveArchiveAsset(
  assets: Map<string, ArchiveAssetEntry> | undefined,
  notePath: string,
  rawRef: string
): ArchiveAssetEntry | null {
  if (!assets || assets.size === 0) return null;
  const decodedRef = safeDecodeUri(rawRef.split(/[?#]/)[0].replace(/\\/g, '/').trim());
  if (!decodedRef || /^https?:\/\//i.test(decodedRef) || /^data:/i.test(decodedRef) || /^attachment:/i.test(decodedRef)) {
    return null;
  }
  const relResolved = resolveRelativeArchivePath(notePath, decodedRef);
  if (relResolved) {
    const exact = assets.get(relResolved.toLowerCase());
    if (exact) return exact;
  }
  const direct = assets.get(decodedRef.replace(/^\.\//, '').toLowerCase());
  if (direct) return direct;

  // Unique basename fallback (handles Notion sibling folders & Obsidian [[image.png]])
  const targetName = (decodedRef.split('/').pop() || decodedRef).toLowerCase();
  if (!targetName) return null;
  const matches: ArchiveAssetEntry[] = [];
  for (const entry of assets.values()) {
    if (entry.name.toLowerCase() === targetName) matches.push(entry);
  }
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    const noteDir = notePath.split('/').slice(0, -1).join('/').toLowerCase();
    const sameSubtree = matches.find((m) => noteDir && m.path.toLowerCase().startsWith(noteDir));
    if (sameSubtree) return sameSubtree;
    return matches[0];
  }
  return null;
}

async function attachAssetToNote(
  asset: ArchiveAssetEntry,
  noteSeedKey: string,
  attachments: ParsedImportedAttachment[],
  usedAssetPaths: Set<string> | undefined,
  preferredFilename?: string,
  preferredMime?: string,
  sourceRef?: string
): Promise<ParsedImportedAttachment> {
  const existing = attachments.find(
    (a) => a.sourceRef && sourceRef && a.sourceRef === sourceRef
  );
  if (existing) {
    usedAssetPaths?.add(asset.path.toLowerCase());
    return existing;
  }
  const existingByPath = attachments.find(
    (a) => a.sourceRef === `path:${asset.path.toLowerCase()}`
  );
  if (existingByPath) {
    usedAssetPaths?.add(asset.path.toLowerCase());
    return existingByPath;
  }
  const bytes = await asset.getBytes();
  const filename = preferredFilename || asset.name;
  const mimeType = guessMimeType(filename, preferredMime);
  const att: ParsedImportedAttachment = {
    id: makeDeterministicAttachmentId(`${noteSeedKey}:${sourceRef || asset.path.toLowerCase()}`),
    filename,
    mimeType,
    size: bytes.byteLength,
    dataUrl: bytesToDataUrl(bytes, mimeType),
    isImage: isImageMimeOrName(mimeType, filename),
    sourceRef: sourceRef || `path:${asset.path.toLowerCase()}`,
  };
  attachments.push(att);
  usedAssetPaths?.add(asset.path.toLowerCase());
  return att;
}

async function rewriteMarkdownLocalMedia(
  markdown: string,
  notePath: string,
  noteTitle: string,
  sourceFileName: string,
  assets: Map<string, ArchiveAssetEntry> | undefined,
  usedAssetPaths: Set<string> | undefined,
  attachments: ParsedImportedAttachment[],
  lossReport: ImportLossReport,
  warnings: string[],
  noteSeedKey: string
): Promise<{ markdown: string; missingCount: number }> {
  let out = markdown;
  let missingCount = 0;
  const missingNames: string[] = [];

  // 1. Standard Markdown images/links: ![alt](path) and [label](path)
  const linkRx = /(!?)\[([^\]]*)\]\(([^)\s]+(?:\s+[^)]+)?)\)/g;
  const matches = Array.from(out.matchAll(linkRx));
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i];
    const full = m[0];
    const bang = m[1];
    const label = m[2];
    const rawTarget = m[3].trim();
    const urlPart = rawTarget.replace(/^<|>$/g, '').split(/\s+/)[0] || '';
    if (
      !urlPart ||
      /^https?:\/\//i.test(urlPart) ||
      /^mailto:/i.test(urlPart) ||
      /^tel:/i.test(urlPart) ||
      /^note:\/\//i.test(urlPart) ||
      /^attachment:/i.test(urlPart) ||
      /^#/i.test(urlPart) ||
      /^:\//i.test(urlPart) ||
      /^data:/i.test(urlPart)
    ) {
      continue;
    }

    const decoded = safeDecodeUri(urlPart);
    const extMatch = /\.([^.?#]+)(?:[?#]|$)/.exec(decoded.toLowerCase());
    const ext = extMatch ? extMatch[1] : '';
    const looksLikeMedia =
      Boolean(bang) ||
      IMAGE_EXTS.has(ext) ||
      ATTACHMENT_EXTS.has(ext) ||
      /(^|\/)(assets|resources|media|files|attachments)\//i.test(decoded);

    if (!looksLikeMedia) continue;

    const asset = resolveArchiveAsset(assets, notePath, urlPart);
    if (asset) {
      const att = await attachAssetToNote(asset, noteSeedKey, attachments, usedAssetPaths);
      const replacement = `${att.isImage ? '!' : ''}[${label || att.filename}](attachment:${att.id})`;
      const idx = m.index ?? -1;
      if (idx >= 0) {
        out = out.slice(0, idx) + replacement + out.slice(idx + full.length);
      }
    } else {
      missingCount += 1;
      missingNames.push(decoded.split('/').pop() || decoded);
      if (IMAGE_EXTS.has(ext) || bang) {
        recordFileLoss(lossReport, sourceFileName, {
          images: 1,
          note: `${noteTitle}: missing image ${decoded.split('/').pop() || decoded}`,
        });
      } else {
        recordFileLoss(lossReport, sourceFileName, {
          attachments: 1,
          note: `${noteTitle}: missing file ${decoded.split('/').pop() || decoded}`,
        });
      }
    }
  }

  // 2. Obsidian wiki-embeds: ![[file.png]] or ![[file.pdf|Alias]]
  const wikiRx = /!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
  const wikiMatches = Array.from(out.matchAll(wikiRx));
  for (let i = wikiMatches.length - 1; i >= 0; i--) {
    const m = wikiMatches[i];
    const full = m[0];
    const ref = m[1].trim();
    const alias = m[2]?.trim();
    const asset = resolveArchiveAsset(assets, notePath, ref);
    const idx = m.index ?? -1;
    if (idx < 0) continue;
    if (asset) {
      const att = await attachAssetToNote(asset, noteSeedKey, attachments, usedAssetPaths);
      const replacement = `${att.isImage ? '!' : ''}[${alias || att.filename}](attachment:${att.id})`;
      out = out.slice(0, idx) + replacement + out.slice(idx + full.length);
    } else {
      const extMatch = /\.([^.]+)$/.exec(ref.toLowerCase());
      const isImg = Boolean(extMatch && IMAGE_EXTS.has(extMatch[1]));
      missingCount += 1;
      missingNames.push(ref);
      recordFileLoss(lossReport, sourceFileName, {
        ...(isImg ? { images: 1 } : { attachments: 1 }),
        note: `${noteTitle}: missing embed ${ref}`,
      });
    }
  }

  if (missingNames.length > 0) {
    warnings.push(
      `Note "${noteTitle}": missing ${missingNames.length} media item(s) (${missingNames.slice(0, 4).join(', ')}${missingNames.length > 4 ? '…' : ''}).`
    );
  }

  return { markdown: out, missingCount };
}

/** Lightweight POSIX TAR reader (used for .jex archives) with GNU LongLink & PAX UTF-8 support. */
function extractTarEntries(
  buffer: ArrayBuffer,
  archiveName: string,
  lossReport: ImportLossReport,
  warnings: string[]
): { entries: VirtualFile[]; assets: Map<string, ArchiveAssetEntry>; usedAssetPaths: Set<string> } {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');
  const entries: VirtualFile[] = [];
  const assets = new Map<string, ArchiveAssetEntry>();
  const usedAssetPaths = new Set<string>();
  let offset = 0;
  let pendingLongName: string | null = null;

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
    const sizeStr = decoder
      .decode(header.subarray(124, 136))
      .replace(/\0.*$/, '')
      .trim();
    const size = sizeStr ? parseInt(sizeStr, 8) : 0;
    const typeFlag = String.fromCharCode(header[156] || 48);

    offset += 512;
    const paddedSize = Math.ceil(Math.max(0, size) / 512) * 512;

    if (offset + size > bytes.length) {
      break;
    }

    // GNU LongLink filename extension
    if (typeFlag === 'L') {
      pendingLongName = decoder.decode(bytes.subarray(offset, offset + size)).replace(/\0.*$/, '');
      offset += paddedSize;
      continue;
    }
    // PAX extended header (supports UTF-8 paths)
    if (typeFlag === 'x') {
      const paxText = decoder.decode(bytes.subarray(offset, offset + size));
      const pathMatch = /^\d+ path=(.+)$/m.exec(paxText);
      if (pathMatch) {
        pendingLongName = pathMatch[1].trim();
      }
      offset += paddedSize;
      continue;
    }

    const rawFullPath = pendingLongName ?? (rawPrefix ? `${rawPrefix}/${rawName}` : rawName);
    pendingLongName = null;

    if (
      size >= 0 &&
      (typeFlag === '0' || typeFlag === '\0' || header[156] === 0)
    ) {
      const safePath = normalizeSafeArchiveEntryPath(rawFullPath);
      if (!safePath) {
        warnings.push(`Skipped unsafe path "${rawFullPath}" inside ${archiveName}.`);
        recordFileLoss(lossReport, archiveName, {
          unsupportedFiles: 1,
          note: 'Unsafe path traversal entry skipped',
        });
        offset += paddedSize;
        continue;
      }

      const slice = bytes.slice(offset, offset + size);
      const name = safePath.split('/').pop() || safePath;
      const extMatch = /\.([^.]+)$/.exec(name.toLowerCase());
      const ext = extMatch ? extMatch[1] : '';
      const isJoplinResourcePath = /(^|\/)resources\//i.test(safePath);

      if (isJoplinResourcePath) {
        assets.set(safePath.toLowerCase(), {
          archiveName,
          path: safePath,
          name,
          ext,
          getBytes: async () => slice,
        });
        entries.push({
          path: safePath,
          name,
          ext,
          archiveName,
          isBinaryAsset: true,
          archiveAssets: assets,
          usedAssetPaths,
          getText: async () => decoder.decode(slice),
          getBytes: async () => slice,
        });
      } else if (!SUPPORTED_TEXT_EXTS.has(ext)) {
        if (IMAGE_EXTS.has(ext) || ATTACHMENT_EXTS.has(ext)) {
          assets.set(safePath.toLowerCase(), {
            archiveName,
            path: safePath,
            name,
            ext,
            getBytes: async () => slice,
          });
        } else {
          classifyUnsupportedExt(ext, archiveName, lossReport, warnings);
        }
      } else {
        entries.push({
          path: safePath,
          name,
          ext,
          archiveName,
          archiveAssets: assets,
          usedAssetPaths,
          getText: async () => decoder.decode(slice),
          getBytes: async () => slice,
        });
      }
    }

    offset += paddedSize;
  }

  return { entries, assets, usedAssetPaths };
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

interface ArchiveRegistry {
  archiveName: string;
  assets: Map<string, ArchiveAssetEntry>;
  usedAssetPaths: Set<string>;
}

async function flattenUploadedFiles(
  files: FileList | File[],
  providerId: ImportProviderId,
  lossReport: ImportLossReport
): Promise<{
  virtualFiles: VirtualFile[];
  archiveRegistries: ArchiveRegistry[];
  warnings: string[];
}> {
  const virtualFiles: VirtualFile[] = [];
  const archiveRegistries: ArchiveRegistry[] = [];
  const looseAssets = new Map<string, ArchiveAssetEntry>();
  const looseUsedAssetPaths = new Set<string>();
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
          createdAt?: string;
          updatedAt?: string;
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
                createdAt:
                  typeof (parsedManifest.createdAt ?? parsedManifest.created) === 'string'
                    ? String(parsedManifest.createdAt ?? parsedManifest.created)
                    : undefined,
                updatedAt:
                  typeof (parsedManifest.updatedAt ?? parsedManifest.updated) === 'string'
                    ? String(parsedManifest.updatedAt ?? parsedManifest.updated)
                    : undefined,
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
        const archiveAssets = new Map<string, ArchiveAssetEntry>();
        const usedAssetPaths = new Set<string>();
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

          if (SUPPORTED_TEXT_EXTS.has(ext) && !(/(^|\/)resources\//i.test(safePath) && providerId === 'jex_archive')) {
            const isEntry =
              mdzManifest.isMdz && safePath.toLowerCase() === entryLookupPath;
            pendingVirtuals.push({
              path: safePath,
              name,
              ext,
              archiveName: file.name,
              getText: () => entry.async('string'),
              getBytes: () => entry.async('uint8array'),
              archiveAssetPaths,
              archiveAssets,
              usedAssetPaths,
              ...(mdzManifest.isMdz
                ? {
                    mdzMeta: {
                      ...(isEntry && mdzManifest.title ? { title: mdzManifest.title } : {}),
                      ...(isEntry ? { archiveTitle: baseNameWithoutExt(file.name) } : {}),
                      ...(mdzManifest.notebook ? { notebook: mdzManifest.notebook } : {}),
                      ...(isEntry && mdzManifest.tags ? { tags: mdzManifest.tags } : {}),
                      ...(isEntry && mdzManifest.createdAt ? { createdAt: mdzManifest.createdAt } : {}),
                      ...(isEntry && mdzManifest.updatedAt ? { updatedAt: mdzManifest.updatedAt } : {}),
                      isEntry,
                    },
                  }
                : {}),
            });
          } else if (
            IMAGE_EXTS.has(ext) ||
            ATTACHMENT_EXTS.has(ext) ||
            ext === '3gp' ||
            /(^|\/)(resources|assets)\//i.test(safePath)
          ) {
            archiveAssetPaths.add(safePath.toLowerCase());
            archiveAssets.set(safePath.toLowerCase(), {
              archiveName: file.name,
              path: safePath,
              name,
              ext,
              getBytes: () => entry.async('uint8array'),
            });
            if (providerId === 'jex_archive' && /(^|\/)resources\//i.test(safePath)) {
              pendingVirtuals.push({
                path: safePath,
                name,
                ext,
                archiveName: file.name,
                isBinaryAsset: true,
                archiveAssetPaths,
                archiveAssets,
                usedAssetPaths,
                getText: () => entry.async('string'),
                getBytes: () => entry.async('uint8array'),
              });
            }
          } else {
            archiveAssetPaths.add(safePath.toLowerCase());
            classifyUnsupportedExt(ext, file.name, lossReport, warnings);
          }
        }

        if (archiveAssets.size > 0) {
          archiveRegistries.push({ archiveName: file.name, assets: archiveAssets, usedAssetPaths });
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
        const tarRes = extractTarEntries(buf, file.name, lossReport, warnings);
        if (tarRes.entries.length === 0) {
          warnings.push(`No readable entries found inside ${file.name}.`);
        }
        if (tarRes.assets.size > 0) {
          archiveRegistries.push({
            archiveName: file.name,
            assets: tarRes.assets,
            usedAssetPaths: tarRes.usedAssetPaths,
          });
        }
        virtualFiles.push(...tarRes.entries);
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
      if (IMAGE_EXTS.has(ext) || ATTACHMENT_EXTS.has(ext) || ext === '3gp') {
        const safeRel = normalizeSafeArchiveEntryPath(relPath) || file.name;
        looseAssets.set(safeRel.toLowerCase(), {
          archiveName: file.name,
          path: safeRel,
          name: file.name,
          ext,
          getBytes: async () => new Uint8Array(await file.arrayBuffer()),
        });
      } else {
        classifyUnsupportedExt(ext, file.name, lossReport, warnings);
      }
      continue;
    }

    virtualFiles.push({
      path: relPath,
      name: file.name,
      ext,
      archiveName: file.name,
      archiveAssets: looseAssets,
      usedAssetPaths: looseUsedAssetPaths,
      getText: () => file.text(),
      getBytes: async () => new Uint8Array(await file.arrayBuffer()),
    });
  }

  if (looseAssets.size > 0) {
    archiveRegistries.push({
      archiveName: 'Selected folder files',
      assets: looseAssets,
      usedAssetPaths: looseUsedAssetPaths,
    });
  }

  return { virtualFiles, archiveRegistries, warnings };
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
export function htmlToJivanlekhMarkdown(
  html: string,
  options?: { skipSanitizePass?: boolean }
): {
  titleFromDoc: string | null;
  markdown: string;
} {
  // Normalize XML self-closing ENML <en-todo .../> before text/html parsing
  // Extract highlight info from inline style BEFORE sanitizeImportedHtml strips `style`
  const preNormalized = html
    .replace(/<(script|style|iframe|object|embed|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(script|style|iframe|object|embed|noscript|template|meta|link)\b[^>]*>/gi, '')
    .replace(/<en-todo\b([^>]*?)\/>/gi, '<en-todo$1></en-todo>');

  if (typeof DOMParser === 'undefined') {
    const cleanText = sanitizeImportedHtml(preNormalized).replace(/<[^>]+>/g, '').trim();
    return {
      titleFromDoc: null,
      markdown: options?.skipSanitizePass ? cleanText : sanitizeImportedMarkdown(cleanText),
    };
  }

  const doc = new DOMParser().parseFromString(preNormalized, 'text/html');
  const titleFromDoc =
    doc.querySelector('title')?.textContent?.trim() ||
    null;

  // Remove unsafe / non-content elements
  doc
    .querySelectorAll('script, style, iframe, object, embed, noscript, template, meta, link')
    .forEach((el) => el.remove());

  // Remember elements with inline background highlight before stripping `style`
  const highlightedSpans = new WeakSet<Element>();
  doc.querySelectorAll('span[style]').forEach((el) => {
    const bg = (el as HTMLElement).style?.backgroundColor;
    if (bg && bg !== 'transparent') {
      highlightedSpans.add(el);
    }
  });

  // Strip event handlers, style, class, data-*, js*, & unsafe URLs on every remaining element
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const attrName = attr.name.toLowerCase();
      if (
        attrName.startsWith('on') ||
        attrName.startsWith('data-') ||
        attrName.startsWith('js') ||
        attrName === 'style' ||
        attrName === 'class'
      ) {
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
      if (href && isSafeNoteLinkUrl(href)) {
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
    if (tag === 'span' && highlightedSpans.has(el)) {
      return inner.trim() ? `==${inner.trim()}==` : '';
    }
    if (tag === 'p' || tag === 'div') {
      return inner.trim() ? `${inner.trim()}\n` : '';
    }
    if (tag === 'li') {
      return inner.trim() ? `• ${inner.trim()}\n` : '';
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

      if (tag === 'details') {
        const summaryEl = Array.from(el.children).find((c) => c.tagName.toLowerCase() === 'summary');
        const summaryText = summaryEl
          ? Array.from(summaryEl.childNodes).map(serializeInline).join('').trim()
          : '';
        if (summaryText) out.push(`**${summaryText}**`);
        const restChildren = Array.from(el.children).filter((c) => c !== summaryEl);
        for (const rc of restChildren) {
          if (rc.tagName.toLowerCase() === 'p' || rc.tagName.toLowerCase() === 'div') {
            out.push(...serializeBlocks(rc));
          } else {
            const tmp = doc.createElement('div');
            tmp.appendChild(rc.cloneNode(true));
            out.push(...serializeBlocks(tmp));
          }
        }
        continue;
      }

      if (tag === 'table') {
        // Collect ONLY direct rows (thead / tbody / tfoot / direct tr) so nested tables never scramble rows
        const directRows: HTMLElement[] = [];
        for (const tChild of Array.from(el.children)) {
          const tTag = tChild.tagName.toLowerCase();
          if (tTag === 'tr') {
            directRows.push(tChild as HTMLElement);
          } else if (tTag === 'thead' || tTag === 'tbody' || tTag === 'tfoot') {
            for (const sChild of Array.from(tChild.children)) {
              if (sChild.tagName.toLowerCase() === 'tr') {
                directRows.push(sChild as HTMLElement);
              }
            }
          }
        }

        // Expand colspan / rowspan into a rectangular grid so merged cells never shift columns
        const grid: string[][] = [];
        let maxCols = 0;
        directRows.forEach((tr, rIdx) => {
          if (!grid[rIdx]) grid[rIdx] = [];
          let cIdx = 0;
          const cells = Array.from(tr.children).filter((c) =>
            ['th', 'td'].includes(c.tagName.toLowerCase())
          ) as HTMLElement[];

          for (const cell of cells) {
            while (grid[rIdx][cIdx] !== undefined) cIdx += 1;
            const colspanRaw = parseInt(cell.getAttribute('colspan') || '1', 10);
            const rowspanRaw = parseInt(cell.getAttribute('rowspan') || '1', 10);
            const colspan = Number.isFinite(colspanRaw) && colspanRaw > 0 ? Math.min(colspanRaw, 20) : 1;
            const rowspan = Number.isFinite(rowspanRaw) && rowspanRaw > 0 ? Math.min(rowspanRaw, 50) : 1;

            const cellText = Array.from(cell.childNodes)
              .map(serializeInline)
              .join('')
              .replace(/\|/g, '\\|')
              .replace(/\r?\n/g, '<br>')
              .replace(/[ \t]+/g, ' ')
              .replace(/(?:\s*<br>\s*){2,}/gi, '<br>')
              .replace(/^(?:\s*<br>\s*)+|(?:\s*<br>\s*)+$/gi, '')
              .trim();

            grid[rIdx][cIdx] = cellText;
            for (let dr = 0; dr < rowspan; dr++) {
              if (!grid[rIdx + dr]) grid[rIdx + dr] = [];
              for (let dc = 0; dc < colspan; dc++) {
                if (dr === 0 && dc === 0) continue;
                grid[rIdx + dr][cIdx + dc] = '';
              }
            }
            cIdx += colspan;
            if (cIdx > maxCols) maxCols = cIdx;
          }
        });

        const nonEmptyRows = grid.filter((r) => r.length > 0);
        if (nonEmptyRows.length > 0 && maxCols > 0) {
          const pad = (r: string[]) =>
            Array.from({ length: maxCols }, (_, i) => r[i] ?? '').join(' | ');
          const mdRows = [
            `| ${pad(nonEmptyRows[0])} |`,
            `| ${Array.from({ length: maxCols }, () => '---').join(' | ')} |`,
            ...nonEmptyRows.slice(1).map((r) => `| ${pad(r)} |`),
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
          'details',
          'figure',
          'section',
          'article',
          'hr',
        ].includes(c.tagName.toLowerCase())
      );
      if (hasBlockChildren) {
        out.push(...serializeBlocks(el));
      } else if (HTML_INLINE_TAG_NAMES.has(tag)) {
        const inlineTxt = serializeInline(el).trim();
        if (inlineTxt) {
          out.push(inlineTxt);
        }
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
    markdown: options?.skipSanitizePass
      ? rawMarkdown
      : sanitizeImportedMarkdown(rawMarkdown),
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
    } else if (key === 'created' || key === 'date' || key === 'date_created' || key === 'created_at') createdAt = val;
    else if (key === 'updated' || key === 'modified' || key === 'date_updated' || key === 'updated_at' || key === 'lastmod') updatedAt = val;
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

function extractHtmlMetadata(html: string): {
  createdAt?: string;
  updatedAt?: string;
  tags: string[];
} {
  if (!html || typeof DOMParser === 'undefined') return { tags: [] };
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let createdAt: string | undefined;
  let updatedAt: string | undefined;
  const tagSet = new Set<string>();
  doc.querySelectorAll('meta').forEach((m) => {
    const name = (m.getAttribute('name') || m.getAttribute('property') || '').trim().toLowerCase();
    const content = (m.getAttribute('content') || '').trim();
    if (!content) return;
    if (!createdAt && (name === 'created' || name === 'date' || name === 'dcterms.created' || name === 'article:published_time')) {
      createdAt = content;
    } else if (!updatedAt && (name === 'updated' || name === 'modified' || name === 'dcterms.modified' || name === 'article:modified_time')) {
      updatedAt = content;
    } else if (name === 'keywords' || name === 'tags' || name === 'article:tag') {
      content.split(/[,;]+/).forEach((t) => {
        const norm = normalizeTag(t);
        if (norm) tagSet.add(norm);
      });
    }
  });
  return { createdAt, updatedAt, tags: Array.from(tagSet) };
}

function extractInlineDataImagesFromHtml(
  html: string,
  noteSeedKey: string,
  attachments: ParsedImportedAttachment[]
): string {
  if (!html || !/data:image\//i.test(html)) return html;
  return html.replace(
    /<img\b([^>]*?)\bsrc\s*=\s*(?:"(data:image\/[^"]+)"|'(data:image\/[^']+)')([^>]*)>/gi,
    (full, before: string, dq: string | undefined, sq: string | undefined, after: string) => {
      const dataUrl = dq ?? sq ?? '';
      const headerMatch = /^data:(image\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([\s\S]+)$/i.exec(dataUrl);
      if (!headerMatch) return full;
      const mimeType = headerMatch[1].toLowerCase();
      if (mimeType === 'image/svg+xml') return full;
      try {
        const bytes = base64ToBytes(headerMatch[2]);
        const ext = mimeType === 'image/jpeg' ? 'jpg' : mimeType.split('/')[1]?.split('+')[0] || 'png';
        const altMatch = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(`${before} ${after}`);
        const alt = (altMatch?.[1] ?? altMatch?.[2] ?? '').trim();
        const filename = alt ? (alt.includes('.') ? alt : `${alt}.${ext}`) : `image-${attachments.length + 1}.${ext}`;
        const attId = makeDeterministicAttachmentId(`${noteSeedKey}:inline:${md5Hex(bytes)}`);
        if (!attachments.some((a) => a.id === attId)) {
          attachments.push({
            id: attId,
            filename,
            mimeType,
            size: bytes.byteLength,
            dataUrl,
            isImage: true,
            sourceRef: `inline:${attId}`,
          });
        }
        return `<img${before} src="attachment:${attId}"${after}>`;
      } catch {
        return full;
      }
    }
  );
}

function parseEnexArchive(
  xmlText: string,
  fileName: string,
  nowIso: string,
  lossReport: ImportLossReport,
  warnings: string[]
): { notes: ParsedImportedNote[]; encryptedSkipped: number; missingMedia: number } {
  if (typeof DOMParser === 'undefined') return { notes: [], encryptedSkipped: 0, missingMedia: 0 };
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const parserErr = doc.querySelector('parsererror');
  if (parserErr) {
    warnings.push(`Could not parse ENEX XML in ${fileName}.`);
    recordFileLoss(lossReport, fileName, {
      unsupportedFiles: 1,
      note: 'Invalid ENEX XML',
    });
    return { notes: [], encryptedSkipped: 0, missingMedia: 0 };
  }

  const noteNodes = Array.from(doc.querySelectorAll('note'));
  const defaultNotebook = baseNameWithoutExt(fileName);
  let encryptedSkipped = 0;
  let missingMedia = 0;

  const parsed: ParsedImportedNote[] = noteNodes.map((node, noteIdx) => {
    const title = node.querySelector('title')?.textContent?.trim() || 'Imported Note';
    const rawContent = node.querySelector('content')?.textContent || '';
    const createdAt = safeIsoDate(node.querySelector('created')?.textContent, nowIso);
    const updatedAt = safeIsoDate(node.querySelector('updated')?.textContent, createdAt);
    const noteSeedKey = `enex:${title}:${createdAt}:${noteIdx}`;
    const noteAttachments: ParsedImportedAttachment[] = [];
    const resourceByHash = new Map<string, ParsedImportedAttachment>();
    const unreferencedResources: ParsedImportedAttachment[] = [];
    let noteFailedResources = 0;

    // Detect encrypted blocks (<en-crypt>) inside Evernote content
    if (/<en-crypt\b/i.test(rawContent)) {
      encryptedSkipped += 1;
      warnings.push(`Note "${title}": contains encrypted Evernote content that cannot be decrypted locally.`);
      recordFileLoss(lossReport, fileName, {
        unsupportedFiles: 1,
        note: `${title}: encrypted content skipped`,
      });
    }

    // Parse & store embedded <resource> items (base64)
    const resourceNodes = Array.from(node.querySelectorAll('resource'));
    resourceNodes.forEach((resNode, rIdx) => {
      const dataEl = resNode.querySelector('data');
      const b64 = dataEl?.textContent?.replace(/\s+/g, '') || '';
      const rawMime = resNode.querySelector('mime')?.textContent?.trim() || '';
      const rawFileName =
        resNode.querySelector('resource-attributes > file-name')?.textContent?.trim() ||
        resNode.querySelector('file-name')?.textContent?.trim() ||
        '';

      if (!b64) {
        noteFailedResources += 1;
        recordFileLoss(lossReport, fileName, {
          attachments: 1,
          note: `${title}: empty ENEX <resource>`,
        });
        return;
      }

      try {
        const bytes = base64ToBytes(b64);
        const hash = md5Hex(bytes).toLowerCase();
        const mimeType = guessMimeType(rawFileName || 'file', rawMime || undefined);
        const ext =
          mimeType === 'image/jpeg'
            ? 'jpg'
            : Object.entries(MIME_BY_EXT).find(([, v]) => v === mimeType)?.[0] || 'bin';
        const filename = rawFileName || `resource-${rIdx + 1}.${ext}`;
        const isImg = isImageMimeOrName(mimeType, filename);
        const att: ParsedImportedAttachment = {
          id: makeDeterministicAttachmentId(`${noteSeedKey}:${hash}:${rIdx}`),
          filename,
          mimeType,
          size: bytes.byteLength,
          dataUrl: bytesToDataUrl(bytes, mimeType),
          isImage: isImg,
          sourceRef: `enex:${hash}`,
        };
        noteAttachments.push(att);
        resourceByHash.set(hash, att);
        unreferencedResources.push(att);
      } catch {
        noteFailedResources += 1;
        recordFileLoss(lossReport, fileName, {
          attachments: 1,
          note: `${title}: unreadable ENEX <resource>`,
        });
      }
    });

    if (noteFailedResources > 0) {
      missingMedia += noteFailedResources;
      warnings.push(`Note "${title}": ${noteFailedResources} ENEX resource(s) could not be decoded.`);
    }

    // Replace <en-media hash="..."> tags with markdown attachment links
    const usedHashes = new Set<string>();
    const contentWithMedia = rawContent.replace(
      /<en-media\b([^>]*?)\/?>(?:<\/en-media>)?/gi,
      (_full, attrs: string) => {
        const hashMatch = /\bhash\s*=\s*["']([a-f0-9]+)["']/i.exec(attrs);
        const hash = hashMatch?.[1]?.toLowerCase() || '';
        const matched = hash ? resourceByHash.get(hash) : undefined;
        if (matched) {
          usedHashes.add(hash);
          const tag = matched.isImage
            ? `<p>![${matched.filename}](attachment:${matched.id})</p>`
            : `<p>[${matched.filename}](attachment:${matched.id})</p>`;
          return tag;
        }
        missingMedia += 1;
        warnings.push(`Note "${title}": missing embedded Evernote media (hash ${hash.slice(0, 8) || 'unknown'}).`);
        recordFileLoss(lossReport, fileName, {
          attachments: 1,
          note: `${title}: missing <en-media> resource`,
        });
        return `<p>[Missing Evernote attachment]</p>`;
      }
    );

    const contentWithInlineImgs = extractInlineDataImagesFromHtml(
      contentWithMedia,
      noteSeedKey,
      noteAttachments
    );

    const htmlLosses = countHtmlEmbeddedLosses(contentWithInlineImgs);
    const nonAttachedImgs = (() => {
      if (typeof DOMParser === 'undefined') return 0;
      const d = new DOMParser().parseFromString(contentWithInlineImgs, 'text/html');
      return Array.from(d.querySelectorAll('img')).filter((img) => {
        const s = (img.getAttribute('src') || '').trim();
        return s && !/^attachment:/i.test(s);
      }).length;
    })();
    if (nonAttachedImgs || htmlLosses.drawings) {
      recordFileLoss(lossReport, fileName, {
        images: nonAttachedImgs,
        drawings: htmlLosses.drawings,
      });
    }

    const { markdown } = htmlToJivanlekhMarkdown(contentWithInlineImgs);

    // Append any <resource> that wasn't referenced via <en-media>
    const extraLinks: string[] = [];
    for (const att of unreferencedResources) {
      const h = att.sourceRef?.replace(/^enex:/, '') || '';
      if (!usedHashes.has(h)) {
        extraLinks.push(
          att.isImage
            ? `![${att.filename}](attachment:${att.id})`
            : `[${att.filename}](attachment:${att.id})`
        );
      }
    }

    const tags = Array.from(node.querySelectorAll('tag'))
      .map((t) => normalizeTag(t.textContent || ''))
      .filter(Boolean);
    const sourceUrl = node.querySelector('note-attributes > source-url')?.textContent?.trim();
    const safeSource =
      sourceUrl && isSafeExternalUrl(sourceUrl) && !isDangerousProtocolUrl(sourceUrl)
        ? sourceUrl
        : null;
    const parts = [markdown];
    if (extraLinks.length > 0) parts.push(extraLinks.join('\n\n'));
    if (safeSource) parts.push(`> Source: [${safeSource}](${safeSource})`);
    const content = sanitizeImportedMarkdown(parts.filter(Boolean).join('\n\n').trim());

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
      sourceId: `enex:${defaultNotebook}:${title}:${createdAt}`,
      attachments: noteAttachments.length > 0 ? noteAttachments : undefined,
    };
  });

  return { notes: parsed, encryptedSkipped, missingMedia };
}

/** Splits a Joplin raw export text into body + metadata map strictly from the trailing metadata block. */
function splitJoplinRawItem(text: string): {
  title: string;
  body: string;
  meta: Record<string, string>;
} | null {
  const normalized = text.replace(/\r\n/g, '\n');

  // Case 1: entire file is a metadata block (e.g., blank-titled type 6 note-tag link)
  let rawBody = '';
  let metaText = '';
  const leadingTrimmed = normalized.replace(/^\n+/, '');
  if (/^id:\s*[a-f0-9-]{8,}\n/i.test(leadingTrimmed)) {
    metaText = leadingTrimmed;
  } else {
    // Search backward for the final blank-line-separated `id:` metadata block that contains `type_:`
    const re = /\n\nid:\s*([a-f0-9-]{8,})\n([\s\S]+)$/gi;
    let lastMatch: RegExpExecArray | null = null;
    let m: RegExpExecArray | null;
    while ((m = re.exec(normalized)) !== null) {
      if (/\ntype_:\s*\d+/m.test(`\n${m[2]}`)) {
        lastMatch = m;
      }
      // Avoid infinite loops
      if (m.index === re.lastIndex) re.lastIndex++;
    }
    if (!lastMatch) return null;
    rawBody = normalized.slice(0, lastMatch.index);
    metaText = `id: ${lastMatch[1]}\n${lastMatch[2]}`;
  }

  const meta: Record<string, string> = {};
  for (const ln of metaText.split('\n')) {
    const kv = /^([a-zA-Z0-9_]+):\s*(.*)$/.exec(ln);
    if (kv) meta[kv[1].trim()] = kv[2].trim();
  }
  // Must have explicit `id` and numeric `type_`
  if (!meta.id || !meta.type_ || !/^\d+$/.test(meta.type_)) {
    return null;
  }

  const firstNewline = rawBody.indexOf('\n');
  const titleLine =
    firstNewline >= 0 ? rawBody.slice(0, firstNewline).trim() : rawBody.trim();
  const bodyPart =
    firstNewline >= 0 ? rawBody.slice(firstNewline + 1) : '';

  return {
    title: titleLine,
    body: bodyPart.replace(/^\n+/, '').replace(/\s+$/, ''),
    meta,
  };
}

async function parseJexFiles(
  files: VirtualFile[],
  nowIso: string,
  lossReport: ImportLossReport,
  warnings: string[]
): Promise<{ notes: ParsedImportedNote[]; encryptedSkipped: number; missingMedia: number }> {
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
    deletedAt: string | null;
    encrypted: boolean;
    mime?: string;
    fileExtension?: string;
    filename?: string;
    size?: number;
    noteId?: string;
    tagId?: string;
    sourceFile: string;
    sourcePath: string;
    archiveName: string;
    archiveAssets?: Map<string, ArchiveAssetEntry>;
    usedAssetPaths?: Set<string>;
  }

  const items: JexRawItem[] = [];
  const fallbackMdFiles: VirtualFile[] = [];
  const resourceBinById = new Map<string, ArchiveAssetEntry>();

  // Index binary assets in resources/ by their Joplin 32-hex ID (filename without ext)
  for (const f of files) {
    if (f.isBinaryAsset || /(^|\/)resources\//i.test(f.path)) {
      const idKey = f.name.replace(/\.[^.]+$/, '').toLowerCase();
      if (f.archiveAssets) {
        const entry = f.archiveAssets.get(f.path.toLowerCase());
        if (entry && idKey) {
          resourceBinById.set(idKey, entry);
        }
      }
      continue;
    }
    if (f.ext !== 'md' && f.ext !== 'markdown' && f.ext !== 'txt') continue;
    const text = await f.getText();

    const split = splitJoplinRawItem(text);
    if (!split) {
      // Never convert metadata-only files into garbage notes
      if (/^id:\s*[a-f0-9-]{8,}/im.test(text) && /^type_:\s*\d+/im.test(text)) {
        continue;
      }
      fallbackMdFiles.push(f);
      continue;
    }

    const { title: titleLine, body: bodyPart, meta } = split;
    const itemType = Number(meta.type_);
    const isEncrypted =
      meta.encryption_applied === '1' ||
      Boolean(meta.encryption_cipher_text && meta.encryption_cipher_text.length > 0);
    const deletedRaw = meta.deleted_time;
    const hasDeleted = Boolean(deletedRaw && deletedRaw !== '0' && deletedRaw !== '');
    const createdIso = safeIsoDate(meta.user_created_time || meta.created_time, nowIso);
    const updatedIso = safeIsoDate(meta.user_updated_time || meta.updated_time, createdIso);

    items.push({
      id: meta.id.toLowerCase(),
      type: itemType,
      title: titleLine,
      body: bodyPart,
      parentId: (meta.parent_id || '').toLowerCase(),
      isTodo: meta.is_todo === '1',
      todoCompleted: Boolean(meta.todo_completed && meta.todo_completed !== '0'),
      created: createdIso,
      updated: updatedIso,
      deletedAt: hasDeleted ? safeIsoDate(deletedRaw, updatedIso) : null,
      encrypted: isEncrypted,
      mime: meta.mime || undefined,
      fileExtension: meta.file_extension || undefined,
      filename: meta.filename || undefined,
      size: meta.size ? Number(meta.size) : undefined,
      noteId: meta.note_id ? meta.note_id.toLowerCase() : undefined,
      tagId: meta.tag_id ? meta.tag_id.toLowerCase() : undefined,
      sourceFile: f.name,
      sourcePath: f.path,
      archiveName: f.archiveName || f.name,
      archiveAssets: f.archiveAssets,
      usedAssetPaths: f.usedAssetPaths,
    });
  }

  // Strictly separate records by Joplin `type_`:
  // 1 = note, 2 = notebook/folder, 4 = resource, 5 = tag, 6 = note-tag link
  const notesById = new Map<string, JexRawItem>();
  const plannedNoteIdByJoplinId = new Map<string, string>();
  const folders = new Map<string, { title: string; parentId: string }>();
  const tagsById = new Map<string, string>();
  const resourcesById = new Map<string, JexRawItem>();
  const noteTags = new Map<string, string[]>();

  for (const it of items) {
    if (it.type === 1) {
      notesById.set(it.id, it);
      const safeId = `jl_jex_${it.id.replace(/[^a-z0-9_-]/gi, '')}`;
      plannedNoteIdByJoplinId.set(it.id, safeId);
    } else if (it.type === 2 && !it.deletedAt) {
      folders.set(it.id, { title: it.title.trim(), parentId: it.parentId });
    } else if (it.type === 5 && !it.deletedAt) {
      const tagName = normalizeTag(it.title);
      if (tagName) tagsById.set(it.id, tagName);
    } else if (it.type === 4) {
      resourcesById.set(it.id, it);
    }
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
    if (it.type === 6 && it.noteId && it.tagId && !it.deletedAt) {
      const t = tagsById.get(it.tagId);
      if (t) {
        const arr = noteTags.get(it.noteId) ?? [];
        if (!arr.includes(t)) arr.push(t);
        noteTags.set(it.noteId, arr);
      }
    }
  }

  let encryptedSkipped = 0;
  let missingMedia = 0;
  const parsed: ParsedImportedNote[] = [];

  for (const it of items) {
    if (it.type !== 1) continue;
    const noteTitle = it.title.trim() || baseNameWithoutExt(it.sourceFile) || 'Imported Note';

    if (it.encrypted) {
      encryptedSkipped += 1;
      warnings.push(`Note "${noteTitle}": encrypted in Joplin and skipped (cannot decrypt locally).`);
      recordFileLoss(lossReport, it.archiveName, {
        unsupportedFiles: 1,
        note: `${noteTitle}: encrypted Joplin note`,
      });
      continue;
    }

    const noteAttachments: ParsedImportedAttachment[] = [];
    let bodyContent = it.isTodo
      ? `- [${it.todoCompleted ? 'x' : ' '}] ${noteTitle}${it.body ? `\n\n${it.body}` : ''}`
      : it.body;

    // Rewrite Joplin `:/<id>` links: note (type_ 1) -> note://<id>, resource (type_ 4) -> attachment:<id>
    const resolveAndAttachJoplinRef = async (
      resIdRaw: string,
      label: string,
      isBang: boolean,
      anchor: string = ''
    ): Promise<string> => {
      const resId = resIdRaw.toLowerCase();

      // 1. Internal note link (type_ === 1) — never report as missing resource
      const targetNote = notesById.get(resId);
      if (targetNote) {
        const targetTitle =
          label.trim() ||
          targetNote.title.trim() ||
          baseNameWithoutExt(targetNote.sourceFile) ||
          'Linked Note';
        if (targetNote.encrypted) {
          return `[${targetTitle} (encrypted note)]`;
        }
        const plannedTargetId = plannedNoteIdByJoplinId.get(resId);
        if (plannedTargetId) {
          return `[${targetTitle}](note://${plannedTargetId}${anchor || ''})`;
        }
      }

      // 2. Resource link (type_ === 4)
      const meta = resourcesById.get(resId);
      const asset = resourceBinById.get(resId);
      const displayLabel = label.trim() || meta?.filename || meta?.title || resId;

      if (meta?.encrypted) {
        missingMedia += 1;
        warnings.push(`Note "${noteTitle}": resource "${displayLabel}" is encrypted in Joplin and could not be imported.`);
        recordFileLoss(lossReport, it.archiveName, {
          ...(isBang ? { images: 1 } : { attachments: 1 }),
          note: `${noteTitle}: encrypted resource ${displayLabel}`,
        });
        return `[Encrypted resource: ${displayLabel}]`;
      }

      if (!asset) {
        missingMedia += 1;
        warnings.push(`Note "${noteTitle}": missing resource "${displayLabel}" (id ${resId.slice(0, 8)}).`);
        recordFileLoss(lossReport, it.archiveName, {
          ...(isBang ? { images: 1 } : { attachments: 1 }),
          note: `${noteTitle}: missing resource ${displayLabel}`,
        });
        return `[Missing resource: ${displayLabel}]`;
      }

      const extFromMeta = meta?.fileExtension ? `.${meta.fileExtension.replace(/^\./, '')}` : '';
      let preferredName = meta?.filename || meta?.title || asset.name;
      if (!preferredName.includes('.') && extFromMeta) {
        preferredName = `${preferredName}${extFromMeta}`;
      } else if (!preferredName.includes('.') && asset.ext) {
        preferredName = `${preferredName}.${asset.ext}`;
      }
      const att = await attachAssetToNote(
        asset,
        `joplin:${it.id}`,
        noteAttachments,
        it.usedAssetPaths,
        preferredName,
        meta?.mime,
        `joplin:${resId}`
      );
      return `${att.isImage || isBang ? '!' : ''}[${displayLabel || att.filename}](attachment:${att.id})`;
    };

    // Protect code blocks while rewriting :/id links so code examples stay untouched
    const codeGuard = protectCodeSegments(bodyContent);
    let workingBody = codeGuard.masked;

    // Markdown links/images pointing to :/id or :/id#anchor
    const mdResRx = /(!?)\[([^\]]*)\]\(:\/([a-f0-9-]{8,})(#[^)\s"]+)?(?:\s+"[^"]*")?\)/gi;
    const mdMatches = Array.from(workingBody.matchAll(mdResRx));
    for (let i = mdMatches.length - 1; i >= 0; i--) {
      const m = mdMatches[i];
      const repl = await resolveAndAttachJoplinRef(m[3], m[2], Boolean(m[1]), m[4] || '');
      const idx = m.index ?? -1;
      if (idx >= 0) {
        workingBody = workingBody.slice(0, idx) + repl + workingBody.slice(idx + m[0].length);
      }
    }

    // HTML <img src=":/id"> and <a href=":/id#anchor">
    const htmlImgRx = /<img\b([^>]*?)\bsrc\s*=\s*["']:\/([a-f0-9-]{8,})["']([^>]*)>/gi;
    const imgMatches = Array.from(workingBody.matchAll(htmlImgRx));
    for (let i = imgMatches.length - 1; i >= 0; i--) {
      const m = imgMatches[i];
      const altMatch = /\balt\s*=\s*["']([^"']*)["']/i.exec(`${m[1]} ${m[3]}`);
      const repl = await resolveAndAttachJoplinRef(m[2], altMatch?.[1] || '', true);
      const idx = m.index ?? -1;
      if (idx >= 0) {
        workingBody = workingBody.slice(0, idx) + repl + workingBody.slice(idx + m[0].length);
      }
    }

    const htmlLinkRx = /<a\b([^>]*?)\bhref\s*=\s*["']:\/([a-f0-9-]{8,})(#[^"']*)?["']([^>]*)>([\s\S]*?)<\/a>/gi;
    const aMatches = Array.from(workingBody.matchAll(htmlLinkRx));
    for (let i = aMatches.length - 1; i >= 0; i--) {
      const m = aMatches[i];
      const label = (m[5] || '').replace(/<[^>]+>/g, '').trim();
      const repl = await resolveAndAttachJoplinRef(m[2], label, false, m[3] || '');
      const idx = m.index ?? -1;
      if (idx >= 0) {
        workingBody = workingBody.slice(0, idx) + repl + workingBody.slice(idx + m[0].length);
      }
    }
    bodyContent = codeGuard.restore(workingBody);

    // Also rewrite any standard relative media refs if present
    const localMedia = await rewriteMarkdownLocalMedia(
      bodyContent,
      it.sourcePath,
      noteTitle,
      it.archiveName,
      it.archiveAssets,
      it.usedAssetPaths,
      noteAttachments,
      lossReport,
      warnings,
      `joplin:${it.id}`
    );
    missingMedia += localMedia.missingCount;

    const sanitized = sanitizeImportedMarkdown(localMedia.markdown);
    parsed.push({
      title: noteTitle,
      content: sanitized,
      notebookName: resolveFolderPath(it.parentId) ?? 'Imported',
      tags: noteTags.get(it.id) ?? [],
      pinned: false,
      favorite: false,
      color: null,
      createdAt: it.created,
      updatedAt: it.updated,
      deletedAt: it.deletedAt,
      sourceId: `joplin:${it.id}`,
      plannedId: plannedNoteIdByJoplinId.get(it.id),
      attachments: noteAttachments.length > 0 ? noteAttachments : undefined,
    });
  }

  // Also handle plain MD export with frontmatter
  for (const f of fallbackMdFiles) {
    const text = await f.getText();
    const fm = parseFrontmatter(text);
    const firstH1 = /^#\s+(.+)$/m.exec(fm.body.trim());
    const noteTitle = stripNotionIdSuffix(
      fm.title || firstH1?.[1]?.trim() || baseNameWithoutExt(f.name)
    );
    const noteAttachments: ParsedImportedAttachment[] = [];
    const localMedia = await rewriteMarkdownLocalMedia(
      fm.body.trim(),
      f.path,
      noteTitle,
      f.archiveName || f.name,
      f.archiveAssets,
      f.usedAssetPaths,
      noteAttachments,
      lossReport,
      warnings,
      `jexmd:${f.path}`
    );
    missingMedia += localMedia.missingCount;
    const sanitized = sanitizeImportedMarkdown(localMedia.markdown);
    parsed.push({
      title: noteTitle,
      content: sanitized,
      notebookName: fm.notebook ? stripNotionIdSuffix(fm.notebook) : folderToNotebookName(f.path) || 'Imported',
      tags: Array.from(new Set([...fm.tags, ...extractInlineHashtags(sanitized)])),
      pinned: fm.pinned ?? false,
      favorite: fm.favorite ?? false,
      color: fm.color ?? null,
      createdAt: safeIsoDate(fm.createdAt, nowIso),
      updatedAt: safeIsoDate(fm.updatedAt, nowIso),
      deletedAt: null,
      sourceId: `jexmd:${f.path}`,
      attachments: noteAttachments.length > 0 ? noteAttachments : undefined,
    });
  }

  return { notes: parsed, encryptedSkipped, missingMedia };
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
  const { virtualFiles, archiveRegistries, warnings } = await flattenUploadedFiles(
    fileList,
    providerId,
    lossReport
  );
  const notes: ParsedImportedNote[] = [];
  let skippedNotesCount = 0;
  let encryptedSkipped = 0;
  let missingMedia = 0;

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
      counts: {
        notes: 0,
        notebooks: 0,
        tags: 0,
        images: 0,
        files: 0,
        encryptedSkipped: 0,
        missingMedia: 0,
      },
    };
  }

  if (providerId === 'jex_archive') {
    const jexResult = await parseJexFiles(virtualFiles, nowIso, lossReport, warnings);
    notes.push(...jexResult.notes);
    encryptedSkipped += jexResult.encryptedSkipped;
    missingMedia += jexResult.missingMedia;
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
      let infoCreatedAt: string | undefined;
      let infoUpdatedAt: string | undefined;
      if (infoFile) {
        try {
          const info = JSON.parse(await infoFile.getText()) as Record<string, unknown>;
          if (typeof info.title === 'string' && info.title.trim()) {
            title = info.title.trim();
          }
          if (Array.isArray(info.tags)) {
            for (const rawTag of info.tags) {
              const tName =
                typeof rawTag === 'string'
                  ? normalizeTag(rawTag)
                  : rawTag && typeof rawTag === 'object' && 'name' in rawTag
                    ? normalizeTag(String((rawTag as { name?: unknown }).name || ''))
                    : '';
              if (tName) tags.push(tName);
            }
          }
          const cRaw = info.created ?? info.creationDate ?? info.createdAt;
          const uRaw = info.updated ?? info.modificationDate ?? info.updatedAt;
          if (cRaw !== undefined) infoCreatedAt = String(cRaw);
          if (uRaw !== undefined) infoUpdatedAt = String(uRaw);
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
      const cleanTitle = stripNotionIdSuffix(title);
      const noteAttachments: ParsedImportedAttachment[] = [];
      const noteSeedKey = `textbundle:${dir || textFile.path}`;
      const localMedia = await rewriteMarkdownLocalMedia(
        fm.body.trim(),
        textFile.path,
        cleanTitle,
        textFile.archiveName || textFile.name,
        textFile.archiveAssets,
        textFile.usedAssetPaths,
        noteAttachments,
        lossReport,
        warnings,
        noteSeedKey
      );
      missingMedia += localMedia.missingCount;
      let bodyOut = localMedia.markdown;

      // Attach any remaining unreferenced files inside this bundle's assets/ folder
      if (textFile.archiveAssets && textFile.archiveAssets.size > 0) {
        const assetPrefix = `${dir ? `${dir}/` : ''}assets/`.toLowerCase();
        const extraLinks: string[] = [];
        for (const [assetKey, asset] of textFile.archiveAssets.entries()) {
          if (!assetKey.startsWith(assetPrefix)) continue;
          if (textFile.usedAssetPaths?.has(assetKey)) continue;
          const att = await attachAssetToNote(
            asset,
            noteSeedKey,
            noteAttachments,
            textFile.usedAssetPaths
          );
          extraLinks.push(`${att.isImage ? '!' : ''}[${att.filename}](attachment:${att.id})`);
        }
        if (extraLinks.length > 0) {
          bodyOut = [bodyOut.trim(), extraLinks.join('\n')].filter(Boolean).join('\n\n');
        }
      }

      const sanitized = sanitizeImportedMarkdown(bodyOut);
      tags.push(...fm.tags, ...extractInlineHashtags(sanitized));
      const createdAt = safeIsoDate(fm.createdAt ?? infoCreatedAt, nowIso);
      const updatedAt = safeIsoDate(fm.updatedAt ?? infoUpdatedAt, createdAt);

      notes.push({
        title: cleanTitle,
        content: sanitized,
        notebookName: fm.notebook ? stripNotionIdSuffix(fm.notebook) : 'TextBundle',
        tags: Array.from(new Set(tags)),
        pinned: false,
        favorite: false,
        color: null,
        createdAt,
        updatedAt,
        deletedAt: null,
        sourceId: noteSeedKey,
        attachments: noteAttachments.length > 0 ? noteAttachments : undefined,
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
        const enexResult = parseEnexArchive(text, f.name, nowIso, lossReport, warnings);
        notes.push(...enexResult.notes);
        encryptedSkipped += enexResult.encryptedSkipped;
        missingMedia += enexResult.missingMedia;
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
          const noteTitle = String(dataObj.title || '').trim() || baseNameWithoutExt(f.name);
          const noteSeedKey = `keep:${f.path}`;
          const noteAttachments: ParsedImportedAttachment[] = [];
          const attLinks: string[] = [];

          if (Array.isArray(dataObj.attachments) && dataObj.attachments.length > 0) {
            let missingImages = 0;
            let missingOther = 0;
            const missingNames: string[] = [];
            for (const rawAtt of dataObj.attachments) {
              const attObj = rawAtt as { filePath?: string; mimetype?: string } | null;
              const rawPath = String(attObj?.filePath || '').trim();
              const mime = String(attObj?.mimetype || '').toLowerCase();
              const asset = rawPath ? resolveArchiveAsset(f.archiveAssets, f.path, rawPath) : null;
              if (asset) {
                const stored = await attachAssetToNote(
                  asset,
                  noteSeedKey,
                  noteAttachments,
                  f.usedAssetPaths,
                  undefined,
                  mime || undefined
                );
                attLinks.push(`${stored.isImage ? '!' : ''}[${stored.filename}](attachment:${stored.id})`);
              } else {
                missingMedia += 1;
                if (mime.startsWith('image/') || isImageMimeOrName(mime, rawPath)) {
                  missingImages += 1;
                } else {
                  missingOther += 1;
                }
                missingNames.push(rawPath || mime || 'unknown attachment');
              }
            }
            if (missingImages || missingOther) {
              recordFileLoss(lossReport, f.name, {
                images: missingImages,
                attachments: missingOther,
                note: `${noteTitle}: missing Keep attachment(s): ${missingNames.join(', ')}`,
              });
              warnings.push(
                `Note "${noteTitle}": missing ${missingImages + missingOther} Keep attachment(s) (${missingNames.join(', ')}).`
              );
            }
          }

          const content = sanitizeImportedMarkdown(
            [String(dataObj.textContent || '').trim(), checklistMd, attLinks.join('\n')]
              .filter(Boolean)
              .join('\n\n')
          );

          const labels: string[] = Array.isArray(dataObj.labels)
            ? dataObj.labels
                .map((l: { name?: string }) => normalizeTag(String(l?.name || '')))
                .filter(Boolean)
            : [];
          const createdAt = safeIsoDate(dataObj.createdTimestampUsec, nowIso);
          const updatedAt = safeIsoDate(dataObj.userEditedTimestampUsec, createdAt);
          notes.push({
            title: noteTitle,
            content,
            notebookName: dataObj.isArchived ? 'Archived Notes' : 'Takeout Notes',
            tags: labels,
            pinned: Boolean(dataObj.isPinned),
            favorite: false,
            color: mapExternalColor(dataObj.color),
            createdAt,
            updatedAt,
            deletedAt: dataObj.isTrashed ? updatedAt : null,
            sourceId: noteSeedKey,
            attachments: noteAttachments.length > 0 ? noteAttachments : undefined,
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
        const htmlMeta = extractHtmlMetadata(text);
        const noteSeedKey = `html:${f.path}`;
        const noteAttachments: ParsedImportedAttachment[] = [];
        const htmlWithInlineExtracted = extractInlineDataImagesFromHtml(
          text,
          noteSeedKey,
          noteAttachments
        );
        const htmlLosses = countHtmlEmbeddedLosses(htmlWithInlineExtracted);
        if (htmlLosses.drawings > 0) {
          recordFileLoss(lossReport, f.name, {
            drawings: htmlLosses.drawings,
            note: 'Embedded SVG/canvas drawing not copied',
          });
        }
        const { titleFromDoc, markdown } = htmlToJivanlekhMarkdown(htmlWithInlineExtracted);
        const noteTitle =
          titleFromDoc && titleFromDoc.toLowerCase() !== 'document'
            ? stripNotionIdSuffix(titleFromDoc)
            : baseNameWithoutExt(f.name);
        const localMedia = await rewriteMarkdownLocalMedia(
          markdown,
          f.path,
          noteTitle,
          f.archiveName || f.name,
          f.archiveAssets,
          f.usedAssetPaths,
          noteAttachments,
          lossReport,
          warnings,
          noteSeedKey
        );
        missingMedia += localMedia.missingCount;
        const finalMarkdown = sanitizeImportedMarkdown(localMedia.markdown);
        const createdAt = safeIsoDate(htmlMeta.createdAt, nowIso);
        const updatedAt = safeIsoDate(htmlMeta.updatedAt, createdAt);
        notes.push({
          title: noteTitle,
          content: finalMarkdown,
          notebookName:
            folderToNotebookName(f.path) ||
            (providerId === 'html' ? null : provider.name),
          tags: Array.from(new Set([...htmlMeta.tags, ...extractInlineHashtags(finalMarkdown)])),
          pinned: false,
          favorite: false,
          color: null,
          createdAt,
          updatedAt,
          deletedAt: null,
          sourceId: noteSeedKey,
          attachments: noteAttachments.length > 0 ? noteAttachments : undefined,
        });
        continue;
      }

      // Markdown / Text (.md, .markdown, .txt, .text) & MDZip / Notion entries
      const fm = parseFrontmatter(text);
      const bodyWithEmbeds =
        providerId === 'vault_canvas'
          ? fm.body.replace(/!\[\[([^\]]+)\]\]/g, '[Attachment: $1]')
          : fm.body;
      const firstH1 = /^#\s+(.+)$/m.exec(bodyWithEmbeds);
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
      const noteSeedKey = `md:${f.path}`;
      const noteAttachments: ParsedImportedAttachment[] = [];
      const localMedia = await rewriteMarkdownLocalMedia(
        bodyWithEmbeds,
        f.path,
        title,
        f.archiveName || f.name,
        f.archiveAssets,
        f.usedAssetPaths,
        noteAttachments,
        lossReport,
        warnings,
        noteSeedKey
      );
      missingMedia += localMedia.missingCount;
      const bodyCleaned = sanitizeImportedMarkdown(localMedia.markdown);
      const mergedTags = Array.from(
        new Set([
          ...fm.tags,
          ...(f.mdzMeta?.tags ?? []),
          ...extractInlineHashtags(bodyCleaned),
        ])
      );
      const createdAt = safeIsoDate(fm.createdAt ?? f.mdzMeta?.createdAt, nowIso);
      const updatedAt = safeIsoDate(fm.updatedAt ?? f.mdzMeta?.updatedAt, createdAt);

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
        createdAt,
        updatedAt,
        deletedAt: null,
        sourceId: noteSeedKey,
        attachments: noteAttachments.length > 0 ? noteAttachments : undefined,
      });
    }
  }

  // Record ONLY unreferenced/unused binary assets from archives into lossReport
  for (const reg of archiveRegistries) {
    for (const [assetKey, asset] of reg.assets.entries()) {
      if (reg.usedAssetPaths.has(assetKey)) continue;
      if (IMAGE_EXTS.has(asset.ext)) {
        recordFileLoss(lossReport, reg.archiveName, {
          images: 1,
          note: `Unreferenced image not imported: ${asset.path}`,
        });
      } else {
        recordFileLoss(lossReport, reg.archiveName, {
          attachments: 1,
          note: `Unreferenced attachment not imported: ${asset.path}`,
        });
      }
    }
  }

  const notebookSet = new Set<string>();
  const tagSet = new Set<string>();
  let imagesCount = 0;
  let filesCount = 0;
  for (const n of notes) {
    if (n.notebookName) notebookSet.add(n.notebookName);
    for (const t of n.tags) tagSet.add(t);
    for (const att of n.attachments ?? []) {
      if (att.isImage) imagesCount += 1;
      else filesCount += 1;
    }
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
    counts: {
      notes: notes.length,
      notebooks: notebookSet.size,
      tags: tagSet.size,
      images: imagesCount,
      files: filesCount,
      encryptedSkipped,
      missingMedia,
    },
  };
}

/** Deterministic SHA-256 hex content hash (normalized line endings and attachment IDs). */
export function computeImportedNoteHash(content: string): string {
  const normalized = content
    .replace(/\r\n/g, '\n')
    .replace(/attachment:[a-zA-Z0-9_-]+/g, 'attachment:REF');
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

/** Splits incoming parsed notes into unique notes and exact duplicates against active workspace notes (and within the same batch). */
export function partitionDuplicateNotes(
  incoming: ParsedImportedNote[],
  existing: NoteItem[]
): DuplicatePartitionResult {
  const existingKeys = new Set<string>();
  const existingSourceIds = new Set<string>();
  for (const n of existing) {
    if (n.deletedAt || n.unreadable) continue;
    existingKeys.add(buildNoteDedupeKey(n));
    if (n.importedSourceId) existingSourceIds.add(n.importedSourceId);
  }

  const uniqueNotes: ParsedImportedNote[] = [];
  const duplicateNotes: ParsedImportedNote[] = [];
  for (const note of incoming) {
    const key = buildNoteDedupeKey(note);
    const hasSourceMatch = Boolean(note.sourceId && existingSourceIds.has(note.sourceId));
    if (existingKeys.has(key) || hasSourceMatch) {
      duplicateNotes.push(note);
    } else {
      uniqueNotes.push(note);
      existingKeys.add(key);
      if (note.sourceId) existingSourceIds.add(note.sourceId);
    }
  }

  return {
    uniqueNotes,
    duplicateNotes,
    duplicateCount: duplicateNotes.length,
  };
}

/** Counts active notes in an import batch that were edited after import. */
export function getBatchEditedNotesCount(notes: NoteItem[], batchId: string): number {
  let edited = 0;
  for (const n of notes) {
    if (n.deletedAt || n.importBatchId !== batchId) continue;
    if (n.importedContentHash) {
      const currentHash = computeImportedNoteHash(`${n.title}\u0000${n.content}`);
      if (currentHash !== n.importedContentHash) edited += 1;
    } else if (n.importedAt && n.updatedAt && n.updatedAt > n.importedAt) {
      edited += 1;
    }
  }
  return edited;
}

/** Returns import batches from active notes imported within the last 7 days. */
export function getRecentImportBatches(
  notes: NoteItem[],
  nowMs: number = Date.now(),
  extras?: {
    notebooks?: { id: string; importBatchId?: string | null; deletedAt?: string | null }[];
    tags?: { id: string; importBatchId?: string | null; deletedAt?: string | null }[];
    attachments?: { id: string; importBatchId?: string | null; deletedAt?: string | null }[];
  }
): RecentImportBatch[] {
  const byBatch = new Map<
    string,
    { importedAt: string; importedMs: number; noteCount: number; editedCount: number }
  >();

  for (const n of notes) {
    if (n.deletedAt || !n.importBatchId) continue;
    const ts = n.importedAt || n.createdAt;
    const ms = new Date(ts).getTime();
    if (!Number.isFinite(ms)) continue;
    if (nowMs - ms > IMPORT_BATCH_UNDO_WINDOW_MS) continue;

    const isEdited = n.importedContentHash
      ? computeImportedNoteHash(`${n.title}\u0000${n.content}`) !== n.importedContentHash
      : Boolean(n.importedAt && n.updatedAt && n.updatedAt > n.importedAt);

    const existing = byBatch.get(n.importBatchId);
    if (existing) {
      existing.noteCount += 1;
      if (isEdited) existing.editedCount += 1;
      if (ms > existing.importedMs) {
        existing.importedMs = ms;
        existing.importedAt = ts;
      }
    } else {
      byBatch.set(n.importBatchId, {
        importedAt: ts,
        importedMs: ms,
        noteCount: 1,
        editedCount: isEdited ? 1 : 0,
      });
    }
  }

  const nbCounts = new Map<string, number>();
  for (const nb of extras?.notebooks ?? []) {
    if (!nb.deletedAt && nb.importBatchId) {
      nbCounts.set(nb.importBatchId, (nbCounts.get(nb.importBatchId) ?? 0) + 1);
    }
  }
  const tagCounts = new Map<string, number>();
  for (const t of extras?.tags ?? []) {
    if (!t.deletedAt && t.importBatchId) {
      tagCounts.set(t.importBatchId, (tagCounts.get(t.importBatchId) ?? 0) + 1);
    }
  }
  const attCounts = new Map<string, number>();
  for (const a of extras?.attachments ?? []) {
    if (!a.deletedAt && a.importBatchId) {
      attCounts.set(a.importBatchId, (attCounts.get(a.importBatchId) ?? 0) + 1);
    }
  }

  return Array.from(byBatch.entries())
    .map(([batchId, info]) => ({
      batchId,
      importedAt: info.importedAt,
      noteCount: info.noteCount,
      editedCount: info.editedCount,
      notebookCount: nbCounts.get(batchId) ?? 0,
      tagCount: tagCounts.get(batchId) ?? 0,
      attachmentCount: attCounts.get(batchId) ?? 0,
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
  imagesCount?: number;
  filesCount?: number;
  safetySnapshotFilename?: string;
  safetyWarning?: string;
  error?: string;
}

export interface UndoImportBatchResult {
  ok: boolean;
  undoneCount: number;
  editedCount?: number;
  notebooksRemoved?: number;
  tagsRemoved?: number;
  attachmentsRemoved?: number;
  error?: string;
}

export interface RepairImportedNotePreviewItem {
  noteId: string;
  title: string;
  before: string;
  after: string;
  htmlBlocksFixed: number;
  escapesFixed: number;
  noteLinksFixed: number;
}

export interface ImportRepairPreview {
  totalImportedChecked: number;
  itemsToRepair: RepairImportedNotePreviewItem[];
  skippedEditedCount: number;
  skippedEditedTitles: string[];
}

export interface RepairImportedNotesResult {
  ok: boolean;
  repairedCount: number;
  safetySnapshotFilename?: string;
  safetyWarning?: string;
  error?: string;
}

/** Previews HTML-in-Markdown cleanup, stray escape removal, and Joplin :/id note-link repair for unedited imported notes. */
export function previewImportedNotesRepair(notes: NoteItem[]): ImportRepairPreview {
  const joplinIdToNoteId = new Map<string, string>();
  const joplinIdToTitle = new Map<string, string>();
  for (const n of notes) {
    if (n.deletedAt || !n.importedSourceId) continue;
    if (n.importedSourceId.startsWith('joplin:')) {
      const jId = n.importedSourceId.slice('joplin:'.length).toLowerCase();
      if (jId) {
        joplinIdToNoteId.set(jId, n.id);
        joplinIdToTitle.set(jId, n.title || 'Linked Note');
      }
    }
  }

  let totalImportedChecked = 0;
  let skippedEditedCount = 0;
  const skippedEditedTitles: string[] = [];
  const itemsToRepair: RepairImportedNotePreviewItem[] = [];

  for (const n of notes) {
    if (n.deletedAt || n.unreadable || !n.importBatchId) continue;
    totalImportedChecked += 1;

    const isEdited = n.importedContentHash
      ? computeImportedNoteHash(`${n.title}\u0000${n.content}`) !== n.importedContentHash
      : Boolean(n.importedAt && n.updatedAt && n.updatedAt > n.importedAt);

    if (isEdited) {
      skippedEditedCount += 1;
      skippedEditedTitles.push(n.title || 'Untitled Note');
      continue;
    }

    const codeGuard = protectCodeSegments(n.content || '');
    let working = codeGuard.masked;
    let noteLinksFixed = 0;

    if (joplinIdToNoteId.size > 0) {
      working = working.replace(
        /\[([^\]]*)\]\(:\/([a-f0-9-]{8,})(#[^)\s"]+)?(?:\s+"[^"]*")?\)/gi,
        (full, label: string, rawId: string, anchor?: string) => {
          const id = rawId.toLowerCase();
          const targetId = joplinIdToNoteId.get(id);
          if (!targetId) return full;
          noteLinksFixed += 1;
          const linkText = label.trim() || joplinIdToTitle.get(id) || 'Linked Note';
          return `[${linkText}](note://${targetId}${anchor || ''})`;
        }
      );
      working = working.replace(
        /<a\b([^>]*?)\bhref\s*=\s*["']:\/([a-f0-9-]{8,})(#[^"']*)?["']([^>]*)>([\s\S]*?)<\/a>/gi,
        (full, _a1: string, rawId: string, anchor: string | undefined, _a2: string, rawLabel: string) => {
          const id = rawId.toLowerCase();
          const targetId = joplinIdToNoteId.get(id);
          if (!targetId) return full;
          noteLinksFixed += 1;
          const linkText = rawLabel.replace(/<[^>]+>/g, '').trim() || joplinIdToTitle.get(id) || 'Linked Note';
          return `[${linkText}](note://${targetId}${anchor || ''})`;
        }
      );
    }

    const restoredBeforeSanitize = codeGuard.restore(working);
    const cleaned = sanitizeImportedMarkdownWithStats(restoredBeforeSanitize);
    if (cleaned.markdown !== n.content) {
      itemsToRepair.push({
        noteId: n.id,
        title: n.title || 'Untitled Note',
        before: n.content,
        after: cleaned.markdown,
        htmlBlocksFixed: cleaned.htmlBlocksFixed,
        escapesFixed: cleaned.escapesFixed,
        noteLinksFixed,
      });
    }
  }

  return {
    totalImportedChecked,
    itemsToRepair,
    skippedEditedCount,
    skippedEditedTitles,
  };
}
