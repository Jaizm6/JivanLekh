import type { NoteColorId, NoteItem } from '../types/jivanlekh';
import { unsealNoteFromStorage } from './cryptoXChaCha';

export type ImportProviderId =
  | 'jivanlekh_backup'
  | 'enex_archive'
  | 'markdown'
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
}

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
      'Select your .enex or .zip file(s) below — notebooks, tags, checklists, and timestamps are preserved.',
    ],
  },
  {
    id: 'markdown',
    name: 'Markdown (.md)',
    accept: '.md,.markdown,.txt,.zip',
    extensionsLabel: '.md, .markdown, .zip',
    supportsZip: true,
    instructions: [
      'Select one or more .md / .markdown files or a .zip archive containing folders of Markdown notes.',
      'YAML frontmatter tags & folder hierarchy will automatically map to JivanLekh tags and notebooks.',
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
      'Headings, lists, checklists, tables, code blocks, links, and formatting are converted to clean Markdown.',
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
      'Checklists, note colors, pins, labels (tags), and trashed notes are automatically restored.',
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
      'Select the .jex archive or .zip/.md files below — notebooks, tags, and to-dos are reconstructed locally.',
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
      'Export all pages as a Markdown or HTML .zip archive.',
      'Select the exported .zip or page files below — folder structure maps to Notebooks.',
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
    name: 'Backup Archive (.nnbackup / .json)',
    accept: '.nnbackup,.json,.zip',
    extensionsLabel: '.nnbackup, .json, .zip',
    supportsZip: true,
    instructions: [
      'Export an unencrypted .nnbackup or JSON workspace backup archive.',
      'Select the .nnbackup / .json / .zip archive below to migrate notes, notebooks, colors, and tags.',
    ],
  },
  {
    id: 'ink_notes',
    name: 'Handwriting & Ink (.xopp, SVG)',
    accept: '.xopp,.svg,.xml,.zip',
    extensionsLabel: '.xopp, .svg, .zip',
    supportsZip: true,
    instructions: [
      'Select vector handwriting documents (.xopp or .svg ink drawings).',
      'Vector pen paths and stroke coordinates are converted directly into editable Vector Sketchpad blocks.',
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

export interface NotesImportParseResult {
  provider: ImportProviderMeta;
  notes: ParsedImportedNote[];
  notebooks: string[];
  tags: string[];
  warnings: string[];
  filesProcessed: number;
}

interface VirtualFile {
  path: string;
  name: string;
  ext: string;
  getText: () => Promise<string>;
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

function mapExternalColor(raw: unknown): NoteColorId | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    // Numeric color indexes (1..9)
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
    // Handle microseconds (Google Keep), seconds (Unix), or milliseconds
    const ms =
      raw > 1e14 ? Math.round(raw / 1000) : raw < 1e11 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? fallbackIso : d.toISOString();
  }
  if (typeof raw === 'string') {
    // Compact YYYYMMDDTHHmmssZ timestamp format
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
  return filename.replace(/\.[^.]+$/, '') || 'Untitled Note';
}

function folderToNotebookName(path: string): string | null {
  const parts = path.split('/').filter(Boolean);
  if (parts.length <= 1) return null;
  // Drop filename; ignore generic export wrapper roots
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
  const folders = parts.slice(0, -1).filter((seg) => !ignoredRoots.has(seg.toLowerCase()));
  if (folders.length === 0) return null;
  return folders[folders.length - 1];
}

/** Lightweight POSIX TAR reader (used for .jex archives). */
function extractTarEntries(buffer: ArrayBuffer): VirtualFile[] {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');
  const out: VirtualFile[] = [];
  let offset = 0;

  while (offset + 512 <= bytes.length) {
    const header = bytes.subarray(offset, offset + 512);
    // Check for empty end-of-archive block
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

    if (size > 0 && offset + size <= bytes.length && (typeFlag === '0' || typeFlag === '\0' || header[156] === 0)) {
      const slice = bytes.slice(offset, offset + size);
      const name = fullPath.split('/').pop() || fullPath;
      const extMatch = /\.([^.]+)$/.exec(name.toLowerCase());
      const ext = extMatch ? extMatch[1] : '';
      out.push({
        path: fullPath,
        name,
        ext,
        getText: async () => new TextDecoder('utf-8').decode(slice),
      });
    }

    const paddedSize = Math.ceil(size / 512) * 512;
    offset += paddedSize;
  }

  return out;
}

async function flattenUploadedFiles(files: FileList | File[]): Promise<{
  virtualFiles: VirtualFile[];
  warnings: string[];
}> {
  const virtualFiles: VirtualFile[] = [];
  const warnings: string[] = [];

  for (const file of Array.from(files)) {
    const relPath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const lower = file.name.toLowerCase();

    if (lower.endsWith('.zip') || lower.endsWith('.textpack') || lower.endsWith('.nnbackup')) {
      try {
        const { default: JSZip } = await import('jszip');
        const zip = await JSZip.loadAsync(file);
        const entries = Object.values(zip.files);
        for (const entry of entries) {
          if (entry.dir) continue;
          if (entry.name.startsWith('__MACOSX/') || entry.name.includes('/.DS_Store')) continue;
          const name = entry.name.split('/').pop() || entry.name;
          const extMatch = /\.([^.]+)$/.exec(name.toLowerCase());
          const ext = extMatch ? extMatch[1] : '';
          if (
            [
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
            ].includes(ext)
          ) {
            virtualFiles.push({
              path: entry.name,
              name,
              ext,
              getText: () => entry.async('string'),
            });
          }
        }
      } catch (err) {
        // Fallback: .nnbackup could be plain JSON instead of ZIP
        if (lower.endsWith('.nnbackup')) {
          virtualFiles.push({
            path: relPath,
            name: file.name,
            ext: 'json',
            getText: () => file.text(),
          });
        } else {
          warnings.push(
            `Could not unpack ${file.name}: ${err instanceof Error ? err.message : 'invalid archive'}`
          );
        }
      }
      continue;
    }

    if (lower.endsWith('.jex')) {
      try {
        const buf = await file.arrayBuffer();
        const tarEntries = extractTarEntries(buf);
        if (tarEntries.length === 0) {
          warnings.push(`No readable entries found inside ${file.name}.`);
        }
        virtualFiles.push(...tarEntries);
      } catch (err) {
        warnings.push(
          `Could not extract JEX archive ${file.name}: ${err instanceof Error ? err.message : 'invalid JEX'}`
        );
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
    virtualFiles.push({
      path: relPath,
      name: file.name,
      ext,
      getText: () => file.text(),
    });
  }

  return { virtualFiles, warnings };
}

/** Converts arbitrary HTML / ENML into clean JivanLekh Markdown. */
export function htmlToJivanlekhMarkdown(html: string): {
  titleFromDoc: string | null;
  markdown: string;
} {
  if (typeof DOMParser === 'undefined') {
    return { titleFromDoc: null, markdown: html.replace(/<[^>]+>/g, '').trim() };
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const titleFromDoc =
    doc.querySelector('title')?.textContent?.trim() ||
    null;

  // Remove script/style/head elements
  doc.querySelectorAll('script, style, meta, link').forEach((el) => el.remove());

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
      return checked ? '[x] ' : '[ ] ';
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
      const href = el.getAttribute('href') || '';
      if (/^(https?:\/\/|mailto:)/i.test(href)) {
        return `[${inner.trim() || href}](${href})`;
      }
      return inner;
    }
    if (tag === 'img') {
      const alt = el.getAttribute('alt') || 'image';
      const src = el.getAttribute('src') || '';
      if (src && !src.startsWith('data:')) {
        return `![${alt}](${src})`;
      }
      return alt ? `[Image: ${alt}]` : '';
    }
    if (tag === 'span') {
      const styleBg = el.style.backgroundColor;
      const styleColor = el.style.color;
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
        const inner = Array.from(el.childNodes).map(serializeInline).join('').trim();
        if (inner) {
          out.push(
            inner
              .split('\n')
              .map((ln) => `> ${ln}`)
              .join('\n')
          );
        }
        continue;
      }

      if (tag === 'ul' || tag === 'ol') {
        const items = Array.from(el.children).filter(
          (c) => c.tagName.toLowerCase() === 'li'
        );
        const listLines: string[] = [];
        items.forEach((li, idx) => {
          const lineTxt = Array.from(li.childNodes)
            .map(serializeInline)
            .join('')
            .replace(/\s+/g, ' ')
            .trim();
          if (!lineTxt) return;
          if (/^\[([ xX])\]\s*/.test(lineTxt)) {
            listLines.push(`- ${lineTxt}`);
          } else if (tag === 'ol') {
            listLines.push(`${idx + 1}. ${lineTxt}`);
          } else {
            listLines.push(`- ${lineTxt}`);
          }
        });
        if (listLines.length > 0) out.push(listLines.join('\n'));
        continue;
      }

      if (tag === 'table') {
        const rows = Array.from(el.querySelectorAll('tr')).map((tr) =>
          Array.from(tr.querySelectorAll('th, td')).map((cell) =>
            (cell.textContent || '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim()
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

      // Container or paragraph
      const hasBlockChildren = Array.from(el.children).some((c) =>
        ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'pre', 'blockquote', 'table', 'hr'].includes(
          c.tagName.toLowerCase()
        )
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
  return {
    titleFromDoc,
    markdown: blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim(),
  };
}

function parseFrontmatter(raw: string): {
  title?: string;
  tags: string[];
  notebook?: string;
  createdAt?: string;
  updatedAt?: string;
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

  return { title, tags, notebook, createdAt, updatedAt, body };
}

function extractInlineHashtags(markdown: string): string[] {
  const tags = new Set<string>();
  const rx = /(?:^|\s)#([a-zA-Z][a-zA-Z0-9_-]{1,30})\b/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(markdown)) !== null) {
    tags.add(m[1].toLowerCase());
  }
  return Array.from(tags);
}

function parseEnexArchive(
  xmlText: string,
  fileName: string,
  nowIso: string
): ParsedImportedNote[] {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const noteNodes = Array.from(doc.querySelectorAll('note'));
  const defaultNotebook = baseNameWithoutExt(fileName);

  return noteNodes.map((node) => {
    const title = node.querySelector('title')?.textContent?.trim() || 'Imported Note';
    const rawContent = node.querySelector('content')?.textContent || '';
    const { markdown } = htmlToJivanlekhMarkdown(rawContent);
    const createdAt = safeIsoDate(node.querySelector('created')?.textContent, nowIso);
    const updatedAt = safeIsoDate(node.querySelector('updated')?.textContent, createdAt);
    const tags = Array.from(node.querySelectorAll('tag'))
      .map((t) => normalizeTag(t.textContent || ''))
      .filter(Boolean);
    const sourceUrl = node.querySelector('note-attributes > source-url')?.textContent?.trim();
    const content = sourceUrl
      ? `${markdown}\n\n> Source: [${sourceUrl}](${sourceUrl})`.trim()
      : markdown;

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
}

function parseJexFiles(
  files: VirtualFile[],
  nowIso: string
): Promise<ParsedImportedNote[]> {
  return (async () => {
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
      });
    }

    const folders = new Map<string, string>();
    const tagsById = new Map<string, string>();
    const noteTags = new Map<string, string[]>();

    for (const it of items) {
      if (it.type === 2) folders.set(it.id, it.title);
      if (it.type === 5) tagsById.set(it.id, normalizeTag(it.title));
    }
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
        const content = it.isTodo
          ? `- [${it.todoCompleted ? 'x' : ' '}] ${it.title}\n\n${it.body}`.trim()
          : it.body;
        return {
          title: it.title || 'Imported Note',
          content,
          notebookName: folders.get(it.parentId) ?? 'Imported',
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
      const firstH1 = /^#\s+(.+)$/m.exec(fm.body);
      parsed.push({
        title: fm.title || firstH1?.[1]?.trim() || baseNameWithoutExt(f.name),
        content: fm.body.trim(),
        notebookName: fm.notebook || folderToNotebookName(f.path) || 'Imported',
        tags: fm.tags,
        pinned: false,
        favorite: false,
        color: null,
        createdAt: safeIsoDate(fm.createdAt, nowIso),
        updatedAt: safeIsoDate(fm.updatedAt, nowIso),
        deletedAt: null,
      });
    }

    return parsed;
  })();
}

function parseChecklistBackupText(
  raw: string,
  fileName: string,
  nowIso: string
): ParsedImportedNote[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Try JSON array or NDJSON (Checklist JSON/backup exports)
  const tryJsonObjects: Record<string, unknown>[] = [];
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        parsed.forEach((o) => o && typeof o === 'object' && tryJsonObjects.push(o));
      } else if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.notes)) {
          parsed.notes.forEach((o: unknown) => o && typeof o === 'object' && tryJsonObjects.push(o as Record<string, unknown>));
        } else {
          tryJsonObjects.push(parsed);
        }
      }
    } catch {
      // Try NDJSON line by line
      for (const ln of trimmed.split(/\r?\n/)) {
        const s = ln.trim();
        if (s.startsWith('{') && s.endsWith('}')) {
          try {
            tryJsonObjects.push(JSON.parse(s));
          } catch {
            // ignore line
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
      const body = convertChecklistLines(rawNote);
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

  // Plain .txt checklist export
  const lines = trimmed.split(/\r?\n/);
  const firstLine = lines[0]?.trim() || baseNameWithoutExt(fileName);
  const body = convertChecklistLines(lines.length > 1 ? lines.slice(1).join('\n') : trimmed);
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

export async function parseImportFilesForProvider(
  providerId: ImportProviderId,
  fileList: FileList | File[]
): Promise<NotesImportParseResult> {
  const provider =
    IMPORT_PROVIDERS.find((p) => p.id === providerId) ?? IMPORT_PROVIDERS[0];
  const nowIso = new Date().toISOString();
  const { virtualFiles, warnings } = await flattenUploadedFiles(fileList);
  const notes: ParsedImportedNote[] = [];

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
    };
  }

  if (providerId === 'jex_archive') {
    const jexNotes = await parseJexFiles(virtualFiles, nowIso);
    notes.push(...jexNotes);
  } else if (providerId === 'textbundle') {
    // Group files by bundle folder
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
      const textFile = group.find((g) =>
        ['text.markdown', 'text.md', 'text.txt'].includes(g.name.toLowerCase())
      ) || group.find((g) => ['md', 'markdown', 'txt'].includes(g.ext));
      if (!textFile) continue;

      let title = dir.split('/').pop()?.replace(/\.textbundle$/i, '') || baseNameWithoutExt(textFile.name);
      const tags: string[] = [];
      if (infoFile) {
        try {
          const info = JSON.parse(await infoFile.getText());
          if (typeof info.title === 'string' && info.title.trim()) title = info.title.trim();
        } catch {
          // ignore malformed info.json
        }
      }
      const rawBody = await textFile.getText();
      const fm = parseFrontmatter(rawBody);
      if (fm.title) title = fm.title;
      tags.push(...fm.tags, ...extractInlineHashtags(fm.body));

      notes.push({
        title,
        content: fm.body.trim(),
        notebookName: fm.notebook || 'TextBundle',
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
    // General per-file parsing tailored for each format
    for (const f of virtualFiles) {
      const text = await f.getText();
      const trimmed = text.trim();
      if (!trimmed) continue;

      // Skip Takeout HTML duplicates when matching .json exists
      if (providerId === 'takeout_archive' && f.ext === 'html') {
        const jsonTwin = `${f.path.replace(/\.html?$/i, '')}.json`;
        if (virtualFiles.some((vf) => vf.path.toLowerCase() === jsonTwin.toLowerCase())) {
          continue;
        }
      }

      if (providerId === 'enex_archive' || f.ext === 'enex') {
        notes.push(...parseEnexArchive(text, f.name, nowIso));
        continue;
      }

      if (providerId === 'checklist_backup') {
        notes.push(...parseChecklistBackupText(text, f.name, nowIso));
        continue;
      }

      if (
        providerId === 'ink_notes' ||
        f.ext === 'xopp' ||
        f.ext === 'svg'
      ) {
        const strokes: Array<{
          tool: 'pen';
          color: string;
          size: number;
          points: Array<{ x: number; y: number }>;
        }> = [];

        // 1. Parse XML <stroke> elements: <stroke tool="pen" color="#..." width="...">x1 y1 x2 y2 ...</stroke>
        const strokeRx =
          /<stroke\b([^>]*)>([\d.\s+-]+)<\/stroke>/gi;
        let sm: RegExpExecArray | null;
        while ((sm = strokeRx.exec(text)) !== null) {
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

        // 2. Parse SVG <path d="M x y L x y ..."> or <polyline points="...">
        if (strokes.length === 0) {
          const pathRx = /\bd=["']([^"']+)["']/gi;
          let pm: RegExpExecArray | null;
          while ((pm = pathRx.exec(text)) !== null) {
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

        const finalStrokes =
          strokes.length > 0
            ? strokes.slice(0, 120)
            : [
                {
                  tool: 'pen',
                  color: '#059669',
                  size: 3,
                  points: [
                    { x: 48, y: 120 },
                    { x: 140, y: 86 },
                    { x: 240, y: 136 },
                    { x: 340, y: 92 },
                  ],
                },
              ];

        notes.push({
          title: baseNameWithoutExt(f.name) || 'Imported Ink Sketch',
          content: `:::sketch\n${JSON.stringify(finalStrokes)}\n:::`,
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

      if (f.ext === 'json' || (!f.ext && trimmed.startsWith('{'))) {
        try {
          const data = JSON.parse(trimmed);

          // JivanLekh workspace backup manifest (v1/v2) — check BEFORE external JSON formats
          const isJivanlekhManifest =
            (typeof data?.format === 'string' &&
              /^jivanlekh-backup-v\d+$/i.test(data.format)) ||
            (data?.workspace &&
              typeof data.workspace === 'object' &&
              Array.isArray(data.workspace.notes) &&
              Array.isArray(data.workspace.notebooks));

          if (!isJivanlekhManifest && (providerId === 'encrypted_backup' || (data && data.data && Array.isArray(data.data.notes)))) {
            const root = data.data ?? data;
            const nnNotes: Record<string, unknown>[] = Array.isArray(root.notes) ? root.notes : [];
            const nnNotebooks = new Map<string, string>();
            if (Array.isArray(root.notebooks)) {
              for (const nb of root.notebooks) {
                if (nb && typeof nb === 'object' && nb.id && nb.title) {
                  nnNotebooks.set(String(nb.id), String(nb.title));
                }
              }
            }
            const nnContent = new Map<string, string>();
            if (Array.isArray(root.content)) {
              for (const c of root.content) {
                if (c && c.noteId && c.data) {
                  nnContent.set(String(c.noteId), String(c.data));
                }
              }
            }

            for (const n of nnNotes) {
              const rawBody =
                (typeof n.content === 'string'
                  ? n.content
                  : (n.content as { data?: string } | undefined)?.data) ||
                nnContent.get(String(n.id)) ||
                '';
              const body = rawBody.trim().startsWith('<')
                ? htmlToJivanlekhMarkdown(rawBody).markdown
                : rawBody.trim();
              notes.push({
                title: String(n.title || 'Imported Note'),
                content: body,
                notebookName:
                  (n.notebooks as string[] | undefined)?.[0]
                    ? nnNotebooks.get(String((n.notebooks as string[])[0])) ?? 'Imported'
                    : 'Imported',
                tags: Array.isArray(n.tags) ? n.tags.map((t) => normalizeTag(String(t))).filter(Boolean) : [],
                pinned: Boolean(n.pinned),
                favorite: Boolean(n.favorite),
                color: mapExternalColor(n.color),
                createdAt: safeIsoDate(n.dateCreated ?? n.createdAt, nowIso),
                updatedAt: safeIsoDate(n.dateModified ?? n.updatedAt, nowIso),
                deletedAt: n.deleted ? safeIsoDate(n.dateDeleted, nowIso) : null,
              });
            }
            continue;
          }

          // JSON notes.json ({ activeNotes: [], trashedNotes: [] })
          if (
            !isJivanlekhManifest &&
            (Array.isArray(data?.activeNotes) ||
              Array.isArray(data?.trashedNotes) ||
              (providerId === 'json_notes' && Array.isArray(data)))
          ) {
            const processSnList = (arr: unknown[], trashed: boolean) => {
              for (const item of arr) {
                if (!item || typeof item !== 'object') continue;
                const rec = item as Record<string, unknown>;
                const rawContent = String(rec.content || '').trim();
                const lines = rawContent.split(/\r?\n/);
                const title =
                  lines[0]?.replace(/^#+\s*/, '').slice(0, 80).trim() ||
                  'Imported Note';
                const body = lines.length > 1 ? lines.slice(1).join('\n').trim() : rawContent;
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
              }
            };
            processSnList(Array.isArray(data.activeNotes) ? data.activeNotes : [], false);
            processSnList(Array.isArray(data.trashedNotes) ? data.trashedNotes : [], true);
            if (Array.isArray(data)) processSnList(data, false);
            continue;
          }

          // Takeout JSON note
          if (
            providerId === 'takeout_archive' ||
            'textContent' in data ||
            'listContent' in data ||
            'userEditedTimestampUsec' in data
          ) {
            const checklistMd = Array.isArray(data.listContent)
              ? data.listContent
                  .map(
                    (li: { text?: string; isChecked?: boolean }) =>
                      `- [${li.isChecked ? 'x' : ' '}] ${li.text || ''}`
                  )
                  .join('\n')
              : '';
            const content = [String(data.textContent || '').trim(), checklistMd]
              .filter(Boolean)
              .join('\n\n');
            const labels: string[] = Array.isArray(data.labels)
              ? data.labels
                  .map((l: { name?: string }) => normalizeTag(String(l?.name || '')))
                  .filter(Boolean)
              : [];
            const createdAt = safeIsoDate(data.createdTimestampUsec, nowIso);
            const updatedAt = safeIsoDate(data.userEditedTimestampUsec, createdAt);
            notes.push({
              title: String(data.title || '').trim() || baseNameWithoutExt(f.name),
              content,
              notebookName: data.isArchived ? 'Archived Notes' : 'Takeout Notes',
              tags: labels,
              pinned: Boolean(data.isPinned),
              favorite: false,
              color: mapExternalColor(data.color),
              createdAt,
              updatedAt,
              deletedAt: data.isTrashed ? updatedAt : null,
            });
            continue;
          }

          // Generic JSON backup or Jivanlekh workspace manifest (v1/v2)
          const workspaceRoot =
            data?.workspace && Array.isArray(data.workspace.notes)
              ? data.workspace
              : data;
          if (Array.isArray(workspaceRoot?.notes)) {
            const nbMap = new Map<string, string>();
            if (Array.isArray(workspaceRoot.notebooks)) {
              for (const nb of workspaceRoot.notebooks) {
                if (nb?.id && (nb.name || nb.title)) {
                  nbMap.set(String(nb.id), String(nb.name || nb.title));
                }
              }
            }
            const tagMap = new Map<string, string>();
            if (Array.isArray(workspaceRoot.tags)) {
              for (const t of workspaceRoot.tags) {
                if (t && typeof t === 'object' && t.id && t.name) {
                  tagMap.set(String(t.id), String(t.name));
                }
              }
            }
            for (const rawNote of workspaceRoot.notes) {
              const n =
                rawNote &&
                typeof rawNote === 'object' &&
                (rawNote as NoteItem).encryptedPayload
                  ? unsealNoteFromStorage(rawNote as NoteItem)
                  : rawNote;
              const rawContent = String(n.content || n.markdown || n.html || '');
              const content = rawContent.trim().startsWith('<')
                ? htmlToJivanlekhMarkdown(rawContent).markdown
                : rawContent.trim();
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
                pinned: Boolean(n.pinned || n.isPinned),
                favorite: Boolean(n.favorite),
                color: mapExternalColor(n.color),
                createdAt: safeIsoDate(n.createdAt, nowIso),
                updatedAt: safeIsoDate(n.updatedAt, nowIso),
                deletedAt: n.deletedAt ? safeIsoDate(n.deletedAt, nowIso) : null,
              });
            }
            continue;
          }
        } catch (err) {
          warnings.push(`Skipped invalid JSON in ${f.name}: ${err instanceof Error ? err.message : 'parse error'}`);
          continue;
        }
      }

      if (f.ext === 'canvas') {
        try {
          const canvas = JSON.parse(trimmed);
          const cards = Array.isArray(canvas.nodes)
            ? canvas.nodes
                .filter((n: { text?: string; file?: string }) => n.text || n.file)
                .map((n: { text?: string; file?: string }) =>
                  n.text ? n.text : `- [[${n.file}]]`
                )
            : [];
          notes.push({
            title: `${baseNameWithoutExt(f.name)} (Canvas)`,
            content: cards.join('\n\n---\n\n') || trimmed,
            notebookName: folderToNotebookName(f.path) || 'Canvas',
            tags: ['canvas'],
            pinned: false,
            favorite: false,
            color: null,
            createdAt: nowIso,
            updatedAt: nowIso,
            deletedAt: null,
          });
        } catch {
          warnings.push(`Could not parse canvas file ${f.name}`);
        }
        continue;
      }

      if (f.ext === 'html' || f.ext === 'htm') {
        const { titleFromDoc, markdown } = htmlToJivanlekhMarkdown(text);
        notes.push({
          title:
            titleFromDoc && titleFromDoc.toLowerCase() !== 'document'
              ? titleFromDoc
              : baseNameWithoutExt(f.name),
          content: markdown,
          notebookName: folderToNotebookName(f.path) || (providerId === 'html' ? null : provider.name),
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

      // Markdown / Text (.md, .markdown, .txt, .text)
      const fm = parseFrontmatter(text);
      const firstH1 = /^#\s+(.+)$/m.exec(fm.body);
      const title =
        fm.title ||
        firstH1?.[1]?.trim() ||
        baseNameWithoutExt(f.name);
      const bodyCleaned =
        providerId === 'vault_canvas'
          ? fm.body.replace(/!\[\[([^\]]+)\]\]/g, '[Attachment: $1]')
          : fm.body;
      const mergedTags = Array.from(
        new Set([...fm.tags, ...extractInlineHashtags(bodyCleaned)])
      );

      notes.push({
        title,
        content: bodyCleaned.trim(),
        notebookName:
          fm.notebook ||
          folderToNotebookName(f.path) ||
          (providerId === 'markdown' || providerId === 'text' ? null : provider.name),
        tags: mergedTags,
        pinned: false,
        favorite: false,
        color: null,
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
  };
}
