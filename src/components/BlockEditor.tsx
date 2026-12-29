import React, {
  Fragment,
  Suspense,
  forwardRef,
  lazy,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Columns2,
  Copy,
  CornerLeftUp,
  Equal,
  ExternalLink,
  FileText,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  Info,
  Layers,
  LayoutGrid,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  Mic,
  Minus,
  PenTool,
  Pencil,
  Plus,
  Quote,
  Scissors,
  Sigma,
  SquareCode,
  Table2,
  Trash2,
  Type,
  Send,
  Unlink,
  Video,
  X,
  AlertCircle,
  Bookmark,
  GitBranch,
  GitFork,
  Globe,
  ListTree,
  PieChart,
  BookOpen,
  Shield,
} from 'lucide-react';
import {
  BULLET_LIST_STYLES,
  type BlockType,
  type BulletListStyle,
  CodeBlockIcon,
  HEADING_LEVEL_COLORS,
  type ListStyleOption,
  NUMBERED_LIST_STYLES,
  type NumberedListStyle,
  createDefaultCanvasPayload,
  createDefaultChartPayload,
  createDefaultExcaliselfCanvasPayload,
  createDefaultMindMapRoot,
  createDefaultNetworkPayload,
  createDefaultTabsPayload,
  detectCodeLanguage,
  looksLikeInlineMath,
  normalizeCodeLanguage,
  sanitizeSketchStrokes,
} from './blocks/blockHelpers';
import {
  type ExcaliScene,
  type UnifiedStudioStarter,
} from './blocks/excaliself/types';
import {
  convertChartPayloadToExcaliScene,
  convertMermaidBlockToExcaliScene,
  convertMindMapPayloadToExcaliScene,
  convertNetworkPayloadToExcaliScene,
  convertSketchStrokesToExcaliScene,
} from './blocks/excaliself/legacyBridge';
import { spawnCompletionBurst } from '../utils/motion';
import {
  computeSlashMenuPlacement,
  useKeyboardViewport,
} from '../lib/mobileKeyboard';
export {
  BULLET_LIST_STYLES,
  type BlockType,
  type BulletListStyle,
  CodeBlockIcon,
  HEADING_LEVEL_COLORS,
  type ListStyleOption,
  NUMBERED_LIST_STYLES,
  type NumberedListStyle,
};
import type { SketchStroke } from './blocks/SketchpadBlock';
import type { TableColAlign, TableSheetMeta } from './blocks/TableSheetBlock';
import { BlockActionMenu } from './blocks/BlockActionMenu';
import { JivanosTaskChip } from './blocks/JivanosTaskChip';
import { BlockErrorBoundary } from './ErrorBoundary';
import type { TaskLinkV1 } from '../types/jivanlekh';
import {
  ALLOWED_LINK_BLOCK_TYPES,
  attachLinkMarker,
  extractTrailingLinkMarker,
  isValidLinkId,
  stripLinkMarkers,
} from '../lib/linkMarker';
import type { ExpenseChecklistRow } from '../lib/expenseParser';
import {
  getPasteStabilityMetrics,
  measure,
  notifyPerfRender,
  recordEditorContentUpdate,
  recordEditorRootRender,
} from '../lib/perf';
import {
  beginPerfContext,
  getActivePerfContext,
  getRecentLayoutShiftScore,
  recordAnomaly,
  recordBreadcrumb,
  recordPasteEvent,
} from '../lib/appLog';
import { HEAVY_BLOCK_TYPES } from '../lib/selfHeal';
import {
  detectInputJump,
  extractBeforeInputPayload,
  isPasteOrDropInputType,
  shouldInterceptBeforeInput,
} from '../lib/pasteIntercept';
import { getTypingPauseProfile } from '../lib/mobileSpeedProfile';
import {
  ASYNC_PASTE_THRESHOLD_BYTES,
  PASTE_INSERT_CHUNK_BUDGET_MS,
  classifyPlainLine,
  hasStructuredBlockSyntaxInLines,
  htmlHasRichStructure,
  looksLikeStructuredText,
  parseClipboardPayload,
  parseClipboardPayloadAsync,
  type PasteBlock,
  type PasteParseResult,
} from '../lib/pastePipeline';

const GIGANTIC_PASTE_SINGLE_COMMIT_MAX_BLOCKS = 5000;
const PASTE_INDICATOR_DELAY_MS = 300;
const PASTE_INDICATOR_MIN_HOLD_MS = 400;

const INDENT_PADDING_CLASSES = [
  '',
  'pl-5',
  'pl-10',
  'pl-14',
  'pl-16',
  'pl-20',
  'pl-24',
  'pl-28',
  'pl-32',
] as const;

function getIndentPaddingClass(indent?: number): string {
  if (!indent || indent <= 0) return '';
  const idx = Math.min(INDENT_PADDING_CLASSES.length - 1, Math.floor(indent));
  return INDENT_PADDING_CLASSES[idx];
}

function logPasteResult(
  result: PasteParseResult,
  extra?: {
    commits?: number;
    contentUpdates?: number;
    rootRenders?: number;
    layoutShift?: number;
    cancelled?: boolean;
    source?: string;
  }
): void {
  const { stats } = result;
  if (stats.blocksCreated === 0 && stats.sizeBytes === 0 && !extra?.cancelled) return;
  recordPasteEvent({
    formats: stats.formats,
    sizeBytes: stats.sizeBytes,
    lineCounts: { ...stats.lineCounts },
    blocksCreated: stats.blocksCreated,
    parseMs: stats.parseMs,
    ...extra,
  });
  if (
    !extra?.cancelled &&
    stats.checkboxLinesFound > 0 &&
    stats.checklistItemsCreated !== stats.checkboxLinesFound
  ) {
    recordAnomaly(
      'PASTE_CHECKLIST_MISMATCH',
      `Expected ${stats.checkboxLinesFound} checklist items from paste, got ${stats.checklistItemsCreated}`,
      {
        expected: stats.checkboxLinesFound,
        actual: stats.checklistItemsCreated,
      }
    );
  }
}

function getBlockRawTextForFallback(
  b: Pick<EditorBlock, 'type' | 'text' | 'rows' | 'expenseRows' | 'strokes'>
): string {
  if (b.text && b.text.length > 0) return b.text;
  if (b.type === 'table' && b.rows) {
    try {
      return JSON.stringify(b.rows, null, 2);
    } catch {
      return '';
    }
  }
  if (b.type === 'expense' && b.expenseRows) {
    try {
      return JSON.stringify(b.expenseRows, null, 2);
    } catch {
      return '';
    }
  }
  if (b.type === 'sketch' && b.strokes) {
    try {
      return JSON.stringify(b.strokes);
    } catch {
      return '';
    }
  }
  return '';
}

function SafeModeBlockPlaceholder({
  block,
}: {
  block: Pick<EditorBlock, 'type' | 'text' | 'rows' | 'expenseRows' | 'strokes'>;
}) {
  const raw = getBlockRawTextForFallback(block);
  return (
    <div
      className="my-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/35 px-3 py-2.5 text-xs space-y-2"
      data-safe-mode-block={block.type}
    >
      <div className="font-medium text-amber-900 dark:text-amber-200">
        {block.type} block paused in Safe mode (raw content preserved).
      </div>
      {raw && (
        <pre className="max-h-40 overflow-auto rounded-lg border border-amber-200 dark:border-amber-900/70 bg-white dark:bg-slate-950 p-2 font-mono text-[11px] text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words select-text">
          {raw}
        </pre>
      )}
    </div>
  );
}

const CodeBlock = lazy(() =>
  import('./blocks/CodeBlock').then((m) => ({ default: m.CodeBlock }))
);
const ExpenseChecklistBlock = lazy(() =>
  import('./blocks/ExpenseChecklistBlock').then((m) => ({
    default: m.ExpenseChecklistBlock,
  }))
);
const VoiceMemoBlock = lazy(() =>
  import('./blocks/VoiceMemoBlock').then((m) => ({ default: m.VoiceMemoBlock }))
);
const VideoEmbedBlock = lazy(() =>
  import('./blocks/VideoEmbedBlock').then((m) => ({
    default: m.VideoEmbedBlock,
  }))
);
const BookmarkCardBlock = lazy(() =>
  import('./blocks/RichEmbedBlocks').then((m) => ({
    default: m.BookmarkCardBlock,
  }))
);
const InlineTocBlock = lazy(() =>
  import('./blocks/RichEmbedBlocks').then((m) => ({ default: m.InlineTocBlock }))
);
const NoteTransclusionBlock = lazy(() =>
  import('./blocks/RichEmbedBlocks').then((m) => ({
    default: m.NoteTransclusionBlock,
  }))
);
const PdfExternalBlock = lazy(() =>
  import('./blocks/RichEmbedBlocks').then((m) => ({
    default: m.PdfExternalBlock,
  }))
);
const UniversalEmbedBlock = lazy(() =>
  import('./blocks/RichEmbedBlocks').then((m) => ({
    default: m.UniversalEmbedBlock,
  }))
);
const LatexBlock = lazy(() =>
  import('./blocks/LatexBlock').then((m) => ({ default: m.LatexBlock }))
);
const TableSheetBlock = lazy(() =>
  import('./blocks/TableSheetBlock').then((m) => ({
    default: m.TableSheetBlock,
  }))
);
const TabsBlock = lazy(() =>
  import('./blocks/TabsBlock').then((m) => ({ default: m.TabsBlock }))
);
const CanvasBlock = lazy(() =>
  import('./blocks/CanvasBlock').then((m) => ({ default: m.CanvasBlock }))
);
const InlineMathPopover = lazy(() =>
  import('./blocks/InlineMathPopover').then((m) => ({
    default: m.InlineMathPopover,
  }))
);

const BlockLoadingFallback = (
  <div className="my-1 px-3 py-3 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 text-xs text-slate-400">
    Loading block…
  </div>
);
import {
  type EditorColorId,
  getColorByShortcutDigit,
  parseSafeEditorColorId,
} from '../lib/editorColors';
import {
  type InlineMarkKind,
  type PastedClipboardBlock,
  applyFontSizeAtSelection,
  applyHighlightColorAtSelection,
  applyInlineMarkAtSelection,
  applyTextColorAtSelection,
  buildInlineMathSpan,
  clipboardHtmlToStoredBlocks,
  domElementToStoredInlineText,
  extractFragmentClipboardPayload,
  extractNoteLinkId,
  getLinkInfoAtSelection,
  isLikelyUrl,
  markdownInlineToSafeHtml,
  mayContainInlineHtmlOrMarkup,
  normalizeUserUrl,
  readSelectionFontSize,
  readSelectionInlineColors,
  readSelectionInlineMarks,
  removeInlineMathSpan,
  removeLinkAtSelection,
  sanitizeHref,
  storedInlineTextToClipboardHtml,
  stripInlineFormatting,
  upsertInlineMathAtSelection,
  upsertLinkAtSelection,
} from '../lib/inlineRichText';

const DEFAULT_MAIN_TABLE_ROWS: string[][] = [
  ['Column 1', 'Column 2', 'Column 3'],
  ['', '', ''],
  ['', '', ''],
];

const DEFAULT_COL_TABLE_ROWS: string[][] = [
  ['Col 1', 'Col 2'],
  ['', ''],
];

const GREEK_LOWER = [
  'α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'ι', 'κ', 'λ', 'μ',
  'ν', 'ξ', 'ο', 'π', 'ρ', 'σ', 'τ', 'υ', 'φ', 'χ', 'ψ', 'ω',
];

function toAlpha(n: number, upper: boolean): string {
  let num = Math.max(1, n);
  let out = '';
  while (num > 0) {
    num -= 1;
    out = String.fromCharCode((upper ? 65 : 97) + (num % 26)) + out;
    num = Math.floor(num / 26);
  }
  return out;
}

function toRoman(n: number, upper: boolean): string {
  let num = Math.max(1, Math.min(3999, n));
  const table: [number, string][] = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let out = '';
  for (const [val, sym] of table) {
    while (num >= val) {
      out += sym;
      num -= val;
    }
  }
  return upper ? out : out.toLowerCase();
}

export function formatNumberedMarker(
  n: number,
  style: NumberedListStyle = 'decimal'
): string {
  switch (style) {
    case 'upper-alpha':
      return `${toAlpha(n, true)}.`;
    case 'lower-alpha':
      return `${toAlpha(n, false)}.`;
    case 'upper-roman':
      return `${toRoman(n, true)}.`;
    case 'lower-roman':
      return `${toRoman(n, false)}.`;
    case 'lower-greek':
      return `${n >= 1 && n <= GREEK_LOWER.length ? GREEK_LOWER[n - 1] : n}.`;
    case 'decimal':
    default:
      return `${n}.`;
  }
}

export function formatBulletMarker(style: BulletListStyle = 'disc'): string {
  const found = BULLET_LIST_STYLES.find((s) => s.id === style);
  return found ? found.symbol : '•';
}

const VALID_NUMBERED_STYLES = new Set<string>(
  NUMBERED_LIST_STYLES.map((s) => s.id)
);
const VALID_BULLET_STYLES = new Set<string>(
  BULLET_LIST_STYLES.map((s) => s.id)
);

export interface EditorBlock {
  id: string;
  type: BlockType;
  text: string;
  checked?: boolean;
  open?: boolean;
  childrenText?: string;
  calloutKind?: 'info' | 'tip' | 'warn';
  language?: string;
  rows?: string[][];
  tableMeta?: TableSheetMeta;
  listStyle?: ListStyleOption;
  listStart?: number;
  indent?: number;
  blockColor?: EditorColorId | null;
  blockBg?: EditorColorId | null;
  // JivanLekh-Next custom block fields
  expenseCurrency?: string;
  expenseRows?: ExpenseChecklistRow[];
  strokes?: SketchStroke[];
  audioDataUrl?: string;
  audioDurationSec?: number;
  columnCount?: 2 | 3 | 4 | 5;
  columnTexts?: string[];
  columnWidths?: number[];
  linkId?: string;
}

interface SlashCommandItem {
  type: BlockType;
  action?: 'send_to_jivanos';
  canvasVisualMode?: 'spatial' | 'excaliself';
  studioStarter?: UnifiedStudioStarter;
  studioGroup?: 'draw' | 'diagram';
  label: string;
  description: string;
  keywords: string[];
  section: string;
  color: string;
  isToggle?: boolean;
  isExpense?: boolean;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    type: 'h1',
    label: 'Heading 1',
    description: 'Section heading · H1',
    keywords: ['h1', 'heading 1', 'title'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[1],
    icon: Heading1,
  },
  {
    type: 'h2',
    label: 'Heading 2',
    description: 'Section heading · H2',
    keywords: ['h2', 'heading 2', 'subtitle'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[2],
    icon: Heading2,
  },
  {
    type: 'h3',
    label: 'Heading 3',
    description: 'Section heading · H3',
    keywords: ['h3', 'heading 3'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[3],
    icon: Heading3,
  },
  {
    type: 'h4',
    label: 'Heading 4',
    description: 'Section heading · H4',
    keywords: ['h4', 'heading 4'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[4],
    icon: Heading4,
  },
  {
    type: 'h5',
    label: 'Heading 5',
    description: 'Section heading · H5',
    keywords: ['h5', 'heading 5'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[5],
    icon: Heading5,
  },
  {
    type: 'h6',
    label: 'Heading 6',
    description: 'Section heading · H6',
    keywords: ['h6', 'heading 6'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[6],
    icon: Heading6,
  },
  {
    type: 'toggle_h1',
    label: 'Toggle Heading 1',
    description: 'Collapsible heading · H1',
    keywords: ['toggle h1', 'toggle1', 'collapsible 1'],
    section: 'Toggle Headings',
    color: HEADING_LEVEL_COLORS[1],
    isToggle: true,
    icon: Heading1,
  },
  {
    type: 'toggle_h2',
    label: 'Toggle Heading 2',
    description: 'Collapsible heading · H2',
    keywords: ['toggle h2', 'toggle2', 'collapsible 2'],
    section: 'Toggle Headings',
    color: HEADING_LEVEL_COLORS[2],
    isToggle: true,
    icon: Heading2,
  },
  {
    type: 'toggle_h3',
    label: 'Toggle Heading 3',
    description: 'Collapsible heading · H3',
    keywords: ['toggle h3', 'toggle3', 'collapsible 3'],
    section: 'Toggle Headings',
    color: HEADING_LEVEL_COLORS[3],
    isToggle: true,
    icon: Heading3,
  },
  {
    type: 'paragraph',
    label: 'Paragraph',
    description: 'Plain text paragraph',
    keywords: ['text', 'p', 'normal', 'paragraph'],
    section: 'Text & Lists',
    color: '#64748b',
    icon: Type,
  },
  {
    type: 'expense',
    label: 'Expense Checklist',
    description: 'Tasks & expenses with live settled totals',
    keywords: ['expense', 'expenses', 'bill', 'cost', 'budget', 'tasklist', 'rupee'],
    section: 'Text & Lists',
    color: '#2563eb',
    isExpense: true,
    icon: CheckSquare,
  },
  {
    type: 'todo',
    label: 'Checklist',
    description: 'Simple checkbox to-do item',
    keywords: ['check', 'checklist', 'todo', 'to-do'],
    section: 'Text & Lists',
    color: '#059669',
    icon: CheckSquare,
  },
  {
    type: 'bullet',
    label: 'Bulleted list',
    description: 'Simple unordered list item',
    keywords: ['bullet', 'ul', 'list'],
    section: 'Text & Lists',
    color: '#059669',
    icon: List,
  },
  {
    type: 'numbered',
    label: 'Numbered list',
    description: 'Ordered sequential list',
    keywords: ['number', 'ol', 'ordered', 'list'],
    section: 'Text & Lists',
    color: '#059669',
    icon: ListOrdered,
  },
  {
    type: 'toggle',
    label: 'Toggle list',
    description: 'Collapsible section for details',
    keywords: ['toggle', 'collapse', 'accordion', 'details'],
    section: 'Text & Lists',
    color: '#0284c7',
    icon: ChevronRight,
  },
  {
    type: 'voice',
    label: 'Voice memo',
    description: 'Record audio with waveform in this note',
    keywords: ['audio', 'voice', 'memo', 'recording', 'mic'],
    section: 'Media & Math',
    color: '#e11d48',
    icon: Mic,
  },
  {
    type: 'video',
    label: 'Embed video',
    description: 'YouTube, Vimeo, Loom, MP4, or device upload',
    keywords: ['video', 'embed', 'youtube', 'vimeo', 'loom', 'mp4', 'movie', 'clip'],
    section: 'Media & Math',
    color: '#e11d48',
    icon: Video,
  },
  {
    type: 'math',
    label: 'Math equation',
    description: 'LaTeX display equation with live KaTeX preview',
    keywords: ['math', 'equation', 'latex', 'formula', 'sigma', 'katex'],
    section: 'Media & Math',
    color: '#0284c7',
    icon: Sigma,
  },
  {
    type: 'code',
    label: 'Code block',
    description: 'Syntax-highlighted code (``` or Ctrl+Alt+Shift+C)',
    keywords: ['code', 'snippet', 'pre', 'syntax', 'programming'],
    section: 'Media & Math',
    color: '#0f766e',
    icon: CodeBlockIcon,
  },
  {
    type: 'columns',
    label: 'Multi-column layout',
    description: '2 to 5 side-by-side editable columns',
    keywords: ['columns', 'column', '2col', '3col', 'layout', 'grid'],
    section: 'Layout',
    color: '#4f46e5',
    icon: Columns2,
  },
  {
    type: 'table',
    label: 'Table',
    description: 'Inline editable rows and columns',
    keywords: ['table', 'grid', 'matrix', 'database'],
    section: 'Layout',
    color: '#0d9488',
    icon: Table2,
  },
  {
    type: 'callout',
    label: 'Callout',
    description: 'Highlight key tips or notes',
    keywords: ['callout', 'note', 'tip', 'box', 'info'],
    section: 'Layout',
    color: '#d97706',
    icon: Lightbulb,
  },
  {
    type: 'quote',
    label: 'Quote',
    description: 'Capture a quotation or excerpt',
    keywords: ['quote', 'blockquote'],
    section: 'Layout',
    color: '#64748b',
    icon: Quote,
  },
  {
    type: 'divider',
    label: 'Divider',
    description: 'Visual hairline separator',
    keywords: ['divider', 'hr', 'line', 'separator'],
    section: 'Layout',
    color: '#94a3b8',
    icon: Minus,
  },
  {
    type: 'canvas',
    canvasVisualMode: 'excaliself',
    studioStarter: 'blank',
    studioGroup: 'draw',
    label: 'Jeevan Draw',
    description: 'Whiteboard, Paint brushes, Miro Cards, Stickies & Shapes',
    keywords: [
      'draw',
      'paint',
      'sketch',
      'krita',
      'jeevan',
      'miro',
      'card',
      'excaliself',
      'excalidraw',
      'whiteboard',
      'canvas',
      'brush',
      'pencil',
      'sticky',
      'spatial',
      'art',
      'mandala',
      'wireframe',
      'board',
      'studio',
    ],
    section: 'Jeevan Draw',
    color: '#4f46e5',
    icon: PenTool,
  },
  {
    type: 'canvas',
    canvasVisualMode: 'excaliself',
    studioStarter: 'mindmap',
    studioGroup: 'diagram',
    label: 'Jeevan Draw · Diagram',
    description: 'Mind Map, Live Charts, Flowchart & Network Lab on Jeevan Draw',
    keywords: [
      'mindmap',
      'mind map',
      'xmind',
      'chart',
      'graph',
      'pie',
      'donut',
      'bar',
      'line',
      'area',
      'radar',
      'plot',
      'flowchart',
      'mermaid',
      'diagram',
      'pipeline',
      'sequence',
      'state',
      'cycle',
      'network',
      'firewall',
      'packet tracer',
      'cisco',
      'switch',
      'router',
      'vlan',
      'topology',
      'cidr',
      'ngfw',
    ],
    section: 'Jeevan Draw',
    color: '#059669',
    icon: GitFork,
  },
  {
    type: 'toc',
    label: 'Table of Contents',
    description: 'Live clickable outline of note headings',
    keywords: ['toc', 'outline', 'contents', 'index'],
    section: 'Layout',
    color: '#0284c7',
    icon: ListTree,
  },
  {
    type: 'include',
    label: 'Transclude Note',
    description: 'Live embedded preview of another note or section',
    keywords: ['include', 'transclude', 'embed note', 'clone block', 'reference'],
    section: 'Embeds & External',
    color: '#7c3aed',
    icon: BookOpen,
  },
  {
    type: 'bookmark',
    label: 'Web Bookmark',
    description: 'Clean link card with title & summary',
    keywords: ['bookmark', 'web', 'link card', 'url'],
    section: 'Embeds & External',
    color: '#4f46e5',
    icon: Bookmark,
  },
  {
    type: 'embed',
    label: 'Universal Embed',
    description: 'Figma, CodePen, Google Drive, Maps, Loom',
    keywords: ['embed', 'figma', 'codepen', 'maps', 'drive', 'iframe'],
    section: 'Embeds & External',
    color: '#0284c7',
    icon: Globe,
  },
  {
    type: 'tabs',
    label: 'Tabs Container',
    description: 'Tabbed content box (Tab 1, Tab 2, + Add Tab)',
    keywords: ['tabs', 'tabbed', 'panel', 'switch', 'container'],
    section: 'Layout',
    color: '#0284c7',
    icon: Layers,
  },
  {
    type: 'pdf',
    label: 'PDF (3rd-Party Reader)',
    description: 'Handoff PDF to external/OS reader without bloat',
    keywords: ['pdf', 'document', 'reader', 'external pdf'],
    section: 'Embeds & External',
    color: '#e11d48',
    icon: FileText,
  },
  {
    type: 'todo',
    action: 'send_to_jivanos',
    label: 'Send to JivanOS',
    description: 'Create or update a linked task in JivanOS',
    keywords: ['jivanos', 'send', 'task', 'schedule', 'calendar', 'event', 'remind'],
    section: 'Embeds & External',
    color: '#0284c7',
    icon: Send,
  },
];

function makeId(): string {
  return `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function wrapExcaliScenePayload(scene: ExcaliScene): string {
  return JSON.stringify({
    ...createDefaultCanvasPayload(),
    title: scene.title || 'Jeevan Draw',
    visualMode: 'excaliself' as const,
    excaliScene: scene,
  });
}

function splitMarkdownTableRow(rawRow: string): string[] {
  const trimmed = rawRow.trim();
  const withoutLeading = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed;
  const withoutTrailing =
    withoutLeading.endsWith('|') && !withoutLeading.endsWith('\\|')
      ? withoutLeading.slice(0, -1)
      : withoutLeading;

  const cells: string[] = [];
  let cur = '';
  let inCode = false;
  for (let idx = 0; idx < withoutTrailing.length; idx++) {
    const ch = withoutTrailing[idx];
    if (ch === '\\' && idx + 1 < withoutTrailing.length && withoutTrailing[idx + 1] === '|') {
      cur += '|';
      idx++;
      continue;
    }
    if (ch === '`') {
      inCode = !inCode;
      cur += ch;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur);

  return cells.map((cell) =>
    cell
      .replace(/(?:<br\s*\/?>\s*){2,}/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/[ \t]*\n[ \t]*/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

function isTableSeparatorLine(line: string): boolean {
  const t = line.trim();
  if (!t.includes('|') || !t.includes('-')) return false;
  const stripped = t.replace(/^\|/, '').replace(/\|$/, '');
  const cols = stripped.split('|').map((c) => c.trim());
  return cols.length >= 1 && cols.every((c) => /^:?-{2,}:?$/.test(c));
}

const PASTE_DETECT_SAMPLE_CHARS = 20 * 1024;

function looksLikeMarkdownBlockText(text: string): boolean {
  return looksLikeStructuredText(text);
}

function htmlHasSemanticRichStructure(html: string): boolean {
  return htmlHasRichStructure(html);
}

function hasMarkdownBlockSyntaxInLines(lines: string[]): boolean {
  return hasStructuredBlockSyntaxInLines(lines);
}

const blockMarkdownCache = new WeakMap<EditorBlock, string>();

export function parseMarkdownToBlocks(markdown: string): EditorBlock[] {
  return measure('editor:parseMarkdownToBlocks', () => {
  const lines = (markdown || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: EditorBlock[] = [];
  let i = 0;
  let pendingBulletStyle: BulletListStyle | undefined;
  let pendingNumberedStyle: NumberedListStyle | undefined;
  let pendingBlockColor: EditorColorId | undefined;
  let pendingBlockBg: EditorColorId | undefined;
  const seenLinkIds = new Set<string>();

  const pushBlock = (blk: EditorBlock) => {
    let processedBlk = blk;
    if (ALLOWED_LINK_BLOCK_TYPES.has(blk.type)) {
      const extracted = extractTrailingLinkMarker(blk.text);
      const cleanedText = stripLinkMarkers(extracted.text);
      let finalLinkId = extracted.linkId;
      if (finalLinkId && seenLinkIds.has(finalLinkId)) {
        finalLinkId = undefined;
      }
      if (finalLinkId) {
        seenLinkIds.add(finalLinkId);
      }
      processedBlk = {
        ...blk,
        text: cleanedText,
        ...(finalLinkId ? { linkId: finalLinkId } : {}),
      };
    }
    const withStyle: EditorBlock = {
      ...processedBlk,
      ...(pendingBlockColor ? { blockColor: pendingBlockColor } : {}),
      ...(pendingBlockBg ? { blockBg: pendingBlockBg } : {}),
    };
    pendingBlockColor = undefined;
    pendingBlockBg = undefined;
    blocks.push(withStyle);
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmedLine = line.trim();

    // Hidden block color/background comment metadata <!-- block-style:color=...;bg=... -->
    const blockStyleMatch = /^<!--\s*block-style:([^>]+?)\s*-->$/i.exec(
      trimmedLine
    );
    if (blockStyleMatch) {
      const parts = blockStyleMatch[1].split(';');
      for (const part of parts) {
        const [rawK, rawV] = part.split('=').map((s) => s.trim().toLowerCase());
        if (rawK === 'color') {
          const parsed = parseSafeEditorColorId(rawV);
          if (parsed) pendingBlockColor = parsed;
        } else if (rawK === 'bg') {
          const parsed = parseSafeEditorColorId(rawV);
          if (parsed) pendingBlockBg = parsed;
        }
      }
      i++;
      continue;
    }

    // Hidden list style comment metadata <!-- list-style:... -->
    const listStyleMatch = /^<!--\s*list-style:([a-z-]+)\s*-->$/i.exec(
      trimmedLine
    );
    if (listStyleMatch) {
      const styleToken = listStyleMatch[1].toLowerCase();
      if (VALID_BULLET_STYLES.has(styleToken)) {
        pendingBulletStyle = styleToken as BulletListStyle;
      } else if (VALID_NUMBERED_STYLES.has(styleToken)) {
        pendingNumberedStyle = styleToken as NumberedListStyle;
      }
      i++;
      continue;
    }

    // Reset active list style runs on non-matching lines (unified classifier ensures checklist wins over bullet/number)
    const isHorizontalRule = /^(?:[-*_]\s*){3,}$/.test(trimmedLine);
    const classifiedLine = classifyPlainLine(line);
    const isTodoLine = classifiedLine.kind === 'todo';
    const isBulletLine = !isHorizontalRule && classifiedLine.kind === 'bullet';
    const isNumberedLine = classifiedLine.kind === 'numbered';
    if (!isBulletLine && trimmedLine !== '') pendingBulletStyle = undefined;
    if (!isNumberedLine && trimmedLine !== '') pendingNumberedStyle = undefined;

    // Code block ```lang or ````lang or ~~~lang (strict CommonMark spec, matching Joplin / markdown-it)
    const fenceOpenMatch = /^(`{3,}|~{3,})(.*)$/.exec(trimmedLine);
    if (
      fenceOpenMatch &&
      !(fenceOpenMatch[1][0] === '`' && fenceOpenMatch[2].includes('`'))
    ) {
      const fenceChars = fenceOpenMatch[1];
      const fenceChar = fenceChars[0];
      const fenceLen = fenceChars.length;
      const rawLang = fenceOpenMatch[2].trim();
      const lang = rawLang ? normalizeCodeLanguage(rawLang) : 'auto';
      const closeFenceRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !closeFenceRe.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      pushBlock({
        id: makeId(),
        type: 'code',
        language: lang,
        text: codeLines.join('\n'),
      });
      i++;
      continue;
    }

    // Math block $$ ... $$
    if (/^\$\$/.test(line.trim())) {
      const rest = line.trim().slice(2).trim();
      if (rest.endsWith('$$') && rest.length > 2) {
        pushBlock({
          id: makeId(),
          type: 'math',
          text: rest.slice(0, -2).trim(),
        });
        i++;
        continue;
      }
      const mathLines: string[] = rest ? [rest] : [];
      i++;
      while (i < lines.length && !/^\$\$/.test(lines[i].trim())) {
        mathLines.push(lines[i]);
        i++;
      }
      pushBlock({
        id: makeId(),
        type: 'math',
        text: mathLines.join('\n').trim(),
      });
      i++;
      continue;
    }

    // Expense Checklist block :::expense ₹ ... :::
    if (/^:::expense\b/i.test(line.trim())) {
      const currency =
        line.trim().replace(/^:::expense\s*/i, '').trim() || '₹';
      const expenseRows: ExpenseChecklistRow[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        const m = /^\s*-\s+\[( |x|X)\]\s*(.*)$/.exec(lines[i]);
        if (m) {
          expenseRows.push({
            id: makeId(),
            checked: m[1].toLowerCase() === 'x',
            text: m[2] || '',
          });
        } else if (lines[i].trim()) {
          expenseRows.push({
            id: makeId(),
            checked: false,
            text: lines[i].trim(),
          });
        }
        i++;
      }
      pushBlock({
        id: makeId(),
        type: 'expense',
        text: '',
        expenseCurrency: currency,
        expenseRows:
          expenseRows.length > 0
            ? expenseRows
            : [{ id: makeId(), text: `Item - ${currency}`, checked: false }],
      });
      i++;
      continue;
    }

    // Vector Sketchpad block :::sketch ... :::
    if (/^:::sketch\b/i.test(line.trim())) {
      const rawJson: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        rawJson.push(lines[i]);
        i++;
      }
      let strokes: SketchStroke[] = [];
      try {
        const parsed = JSON.parse(rawJson.join('\n').trim() || '[]');
        strokes = sanitizeSketchStrokes(parsed);
      } catch {
        strokes = [];
      }
      pushBlock({
        id: makeId(),
        type: 'sketch',
        text: '',
        strokes,
      });
      i++;
      continue;
    }

    // Voice Memo block :::voice ... :::
    if (/^:::voice\b/i.test(line.trim())) {
      const rawJson: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        rawJson.push(lines[i]);
        i++;
      }
      let meta: { label?: string; audioDataUrl?: string; durationSec?: number } = {};
      try {
        meta = JSON.parse(rawJson.join('\n').trim() || '{}');
      } catch {
        meta = {};
      }
      pushBlock({
        id: makeId(),
        type: 'voice',
        text: meta.label || 'Voice Memo',
        audioDataUrl: meta.audioDataUrl,
        audioDurationSec: meta.durationSec,
      });
      i++;
      continue;
    }

    // Embedded Video block :::video ... :::
    if (/^:::video\b/i.test(line.trim())) {
      const rawJson: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        rawJson.push(lines[i]);
        i++;
      }
      pushBlock({
        id: makeId(),
        type: 'video',
        text: rawJson.join('\n').trim(),
      });
      i++;
      continue;
    }

    // Mind Map, Network, Chart, TOC, Bookmark, Embed, Mermaid, PDF, Include, Tabs, Canvas blocks
    const customFenceMatch = /^:::(mindmap|network|chart|toc|bookmark|embed|mermaid|pdf|include|tabs|canvas)\b/i.exec(
      line.trim()
    );
    if (customFenceMatch) {
      const blockKind = customFenceMatch[1].toLowerCase() as BlockType;
      const bodyLines: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        bodyLines.push(lines[i]);
        i++;
      }
      pushBlock({
        id: makeId(),
        type: blockKind,
        text: bodyLines.join('\n').trim(),
      });
      i++;
      continue;
    }

    // Multi-column block :::columns N [w1,w2,...] ... :::
    const colMatch =
      /^:::columns(?:\s+(\d))?(?:\s+\[([0-9.,\s]+)\])?\s*$/i.exec(line.trim());
    if (colMatch) {
      const rawCount = Number(colMatch[1] || 2);
      const count = ([2, 3, 4, 5].includes(rawCount) ? rawCount : 2) as
        | 2
        | 3
        | 4
        | 5;
      let parsedWidths: number[] | undefined;
      if (colMatch[2]) {
        const nums = colMatch[2]
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n) && n > 0);
        if (nums.length === count) {
          const sum = nums.reduce((a, b) => a + b, 0);
          if (sum > 0) {
            parsedWidths = nums.map((n) =>
              Math.round((n / sum) * 1000) / 10
            );
          }
        }
      }

      const columnsChunks: string[][] = [[]];
      let innerFenceDepth = 0;
      let inCodeFence = false;
      i++;
      while (i < lines.length) {
        const curLine = lines[i];
        const trimmed = curLine.trim();
        if (/^```/.test(trimmed)) {
          inCodeFence = !inCodeFence;
          columnsChunks[columnsChunks.length - 1].push(curLine);
          i++;
          continue;
        }
        if (!inCodeFence) {
          if (
            /^:::(?:toggle|toggle-h[123]|expense|sketch|voice|video|mindmap|network|chart|toc|bookmark|embed|mermaid|pdf|include|tabs|canvas|columns)\b/i.test(
              trimmed
            )
          ) {
            innerFenceDepth += 1;
            columnsChunks[columnsChunks.length - 1].push(curLine);
            i++;
            continue;
          }
          if (trimmed === ':::') {
            if (innerFenceDepth > 0) {
              innerFenceDepth -= 1;
              columnsChunks[columnsChunks.length - 1].push(curLine);
              i++;
              continue;
            }
            break;
          }
          if (trimmed === '|||' && innerFenceDepth === 0) {
            columnsChunks.push([]);
            i++;
            continue;
          }
        }
        columnsChunks[columnsChunks.length - 1].push(curLine);
        i++;
      }

      const columnTexts = Array.from({ length: count }, (_, idx) =>
        (columnsChunks[idx] ?? []).join('\n').trim()
      );
      pushBlock({
        id: makeId(),
        type: 'columns',
        text: '',
        columnCount: count,
        columnTexts,
        ...(parsedWidths ? { columnWidths: parsedWidths } : {}),
      });
      i++;
      continue;
    }

    // Toggle Heading :::toggle-h1|h2|h3 Title ... :::
    const thMatch = /^:::toggle-h([123])\s*(.*)$/i.exec(line.trim());
    if (thMatch) {
      const lvl = thMatch[1] as '1' | '2' | '3';
      const title = thMatch[2] || '';
      const inner: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        inner.push(lines[i]);
        i++;
      }
      pushBlock({
        id: makeId(),
        type: `toggle_h${lvl}` as BlockType,
        text: title,
        open: true,
        childrenText: inner.join('\n'),
      });
      i++;
      continue;
    }

    // Toggle block :::toggle Title ... :::
    if (/^:::toggle\s*/.test(line.trim())) {
      const title = line.trim().replace(/^:::toggle\s*/, '');
      const inner: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        inner.push(lines[i]);
        i++;
      }
      pushBlock({
        id: makeId(),
        type: 'toggle',
        text: title,
        open: true,
        childrenText: inner.join('\n'),
      });
      i++;
      continue;
    }

    // Callout block > [!INFO|TIP|WARN] Text
    const calloutMatch = /^>\s*\[!(INFO|TIP|WARN)\]\s*(.*)$/i.exec(line);
    if (calloutMatch) {
      const kind = calloutMatch[1].toLowerCase() as 'info' | 'tip' | 'warn';
      pushBlock({
        id: makeId(),
        type: 'callout',
        calloutKind: kind,
        text: calloutMatch[2] || '',
      });
      i++;
      continue;
    }

    // Table block | a | b | (supports standard tables AND multi-line cells split by <br>\n\n<br>)
    const hasFollowingSep =
      i + 1 < lines.length &&
      line.includes('|') &&
      isTableSeparatorLine(lines[i + 1]);
    if (hasFollowingSep || /^\s*\|.*\|\s*$/.test(line)) {
      if (hasFollowingSep) {
        const headerCells = splitMarkdownTableRow(line);
        const sepCells = splitMarkdownTableRow(lines[i + 1]);
        const expectedCols = Math.max(headerCells.length, sepCells.length, 1);
        const parsedRows: string[][] = [headerCells];
        i += 2;

        while (i < lines.length) {
          const rowStart = lines[i];
          const rowStartTrimmed = rowStart.trim();
          if (!rowStartTrimmed) {
            // Stop at blank line between table and next block
            break;
          }
          if (!rowStartTrimmed.startsWith('|')) {
            break;
          }
          let combinedRow = rowStart;
          i++;

          // Stitch continuation lines when a cell contains `<br>\n\n<br>` wrapping across lines
          let guard = 0;
          while (i < lines.length && guard < 24) {
            const curCells = splitMarkdownTableRow(combinedRow);
            const endsWithPipe =
              combinedRow.trimEnd().endsWith('|') &&
              !combinedRow.trimEnd().endsWith('\\|');
            if (endsWithPipe && curCells.length >= expectedCols) {
              break;
            }
            const peek = lines[i];
            const peekTrimmed = peek.trim();
            // Stop if we clearly entered a new top-level block
            if (
              /^(?:#{1,6}\s+|`{3,}|~{3,}|(?:[-*_]\s*){3,}$|:::)/.test(peekTrimmed)
            ) {
              break;
            }
            // If peek is blank, only consume it if the next non-blank line continues this broken row (not a new `| ` row or heading)
            if (peekTrimmed === '') {
              let look = i + 1;
              while (look < lines.length && lines[look].trim() === '') look++;
              if (look >= lines.length) break;
              const nextNonEmpty = lines[look].trim();
              if (
                nextNonEmpty.startsWith('|') ||
                /^(?:#{1,6}\s+|`{3,}|~{3,}|(?:[-*_]\s*){3,}$|:::)/.test(
                  nextNonEmpty
                )
              ) {
                break;
              }
              // Consume the blank line(s) as a newline separator inside the cell
              combinedRow += '\n' + lines[look];
              i = look + 1;
              guard++;
              continue;
            }
            // If peek starts a brand-new table row AND we already look mostly done, stop
            if (peekTrimmed.startsWith('|') && endsWithPipe) {
              break;
            }
            combinedRow += '\n' + peek;
            i++;
            guard++;
          }

          parsedRows.push(splitMarkdownTableRow(combinedRow));
        }

        const maxCols = Math.max(
          expectedCols,
          ...parsedRows.map((r) => r.length)
        );
        const normalizedRows = parsedRows.map((r) =>
          r.length < maxCols
            ? [...r, ...Array(maxCols - r.length).fill('')]
            : r.slice(0, maxCols)
        );
        pushBlock({
          id: makeId(),
          type: 'table',
          text: '',
          rows: normalizedRows,
        });
        continue;
      }

      const tableLines: string[] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        tableLines.push(lines[i]);
        i++;
      }
      const parsedRows = tableLines
        .filter((tl) => !isTableSeparatorLine(tl))
        .map((tl) => splitMarkdownTableRow(tl));
      if (parsedRows.length > 0) {
        const maxCols = Math.max(...parsedRows.map((r) => r.length), 1);
        const normalizedRows = parsedRows.map((r) =>
          r.length < maxCols ? [...r, ...Array(maxCols - r.length).fill('')] : r
        );
        pushBlock({
          id: makeId(),
          type: 'table',
          text: '',
          rows: normalizedRows,
        });
        continue;
      }
    }

    if (isHorizontalRule) {
      pushBlock({ id: makeId(), type: 'divider', text: '' });
      i++;
      continue;
    }

    const headingMatch = /^\s*(#{1,6})\s+(.*)$/.exec(line);
    if (headingMatch) {
      const lvl = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      pushBlock({
        id: makeId(),
        type: `h${lvl}` as BlockType,
        text: headingMatch[2],
      });
      i++;
      continue;
    }

    if (classifiedLine.kind === 'todo') {
      pushBlock({
        id: makeId(),
        type: 'todo',
        checked: Boolean(classifiedLine.checked),
        text: classifiedLine.text,
        ...(classifiedLine.indent > 0 ? { indent: classifiedLine.indent } : {}),
      });
      i++;
      continue;
    }

    if (classifiedLine.kind === 'bullet') {
      const style =
        pendingBulletStyle ??
        (classifiedLine.bulletStyle && classifiedLine.bulletStyle !== 'disc'
          ? (classifiedLine.bulletStyle as BulletListStyle)
          : undefined);
      pushBlock({
        id: makeId(),
        type: 'bullet',
        text: classifiedLine.text,
        ...(classifiedLine.indent > 0 ? { indent: classifiedLine.indent } : {}),
        ...(style ? { listStyle: style } : {}),
      });
      i++;
      continue;
    }

    if (classifiedLine.kind === 'numbered') {
      const parsedNum = classifiedLine.listStart ?? 1;
      const prevBlk = blocks[blocks.length - 1];
      const isNewNumberedRun =
        !prevBlk ||
        prevBlk.type !== 'numbered' ||
        (prevBlk.indent ?? 0) !== classifiedLine.indent;
      const style =
        pendingNumberedStyle ??
        (classifiedLine.numberedStyle && classifiedLine.numberedStyle !== 'decimal'
          ? (classifiedLine.numberedStyle as NumberedListStyle)
          : undefined);
      pushBlock({
        id: makeId(),
        type: 'numbered',
        text: classifiedLine.text,
        ...(classifiedLine.indent > 0 ? { indent: classifiedLine.indent } : {}),
        ...(style ? { listStyle: style } : {}),
        ...(isNewNumberedRun && Number.isFinite(parsedNum) && parsedNum > 1
          ? { listStart: parsedNum }
          : {}),
      });
      i++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const rawQuote = line.replace(/^\s*>\s?/, '');
      const formattedQuote = /^\s*[-*+]\s+/.test(rawQuote)
        ? `• ${rawQuote.replace(/^\s*[-*+]\s+/, '')}`
        : rawQuote;
      pushBlock({
        id: makeId(),
        type: 'quote',
        text: formattedQuote,
      });
      i++;
      continue;
    }

    if (line.trim() === '' && blocks.length > 0) {
      i++;
      continue;
    }

    pushBlock({ id: makeId(), type: 'paragraph', text: line });
    i++;
  }

  if (blocks.length === 0) {
    blocks.push({ id: makeId(), type: 'paragraph', text: '' });
  }
  for (let idx = 0; idx < blocks.length; idx += 1) {
    const blk = blocks[idx];
    if (blk.type === 'paragraph' && !blk.blockColor && !blk.blockBg && !blk.linkId) {
      blockMarkdownCache.set(blk, blk.text);
    }
  }
  return blocks;
  });
}

let lastSerializeCacheMisses = 0;

export function getLastSerializeCacheMisses(): number {
  return lastSerializeCacheMisses;
}

export const LARGE_PASTE_SYNC_CHUNK_SIZE = 24;
export const LARGE_PASTE_IDLE_CHUNK_SIZE = 24;
export const BLOCK_WINDOW_THRESHOLD = 120;
export const BLOCK_WINDOW_OVERSCAN = 15;
const DEFAULT_ESTIMATED_BLOCK_HEIGHT_PX = 44;

export function serializeBlocksToMarkdown(blocks: EditorBlock[]): string {
  return measure('editor:serializeBlocksToMarkdown', () => {
  let numCounter = 0;
  let prevNumStyle: NumberedListStyle | null = null;
  let prevBulletStyle: BulletListStyle | null = null;
  let misses = 0;
  const result = blocks
    .map((b) => {
      if (b.type !== 'numbered') {
        numCounter = 0;
        prevNumStyle = null;
      }
      if (b.type !== 'bullet') {
        prevBulletStyle = null;
      }
      const isRunIndependent = b.type !== 'numbered' && b.type !== 'bullet';
      if (isRunIndependent) {
        const cached = blockMarkdownCache.get(b);
        if (cached !== undefined) {
          return cached;
        }
      }
      misses += 1;
      const serializeBody = (): string => {
        switch (b.type) {
          case 'h1':
            return `# ${b.text}`;
          case 'h2':
            return `## ${b.text}`;
          case 'h3':
            return `### ${b.text}`;
          case 'h4':
            return `#### ${b.text}`;
          case 'h5':
            return `##### ${b.text}`;
          case 'h6':
            return `###### ${b.text}`;
          case 'toggle_h1':
            return `:::toggle-h1 ${b.text}\n${b.childrenText || ''}\n:::`;
          case 'toggle_h2':
            return `:::toggle-h2 ${b.text}\n${b.childrenText || ''}\n:::`;
          case 'toggle_h3':
            return `:::toggle-h3 ${b.text}\n${b.childrenText || ''}\n:::`;
          case 'todo': {
            const pad = b.indent && b.indent > 0 ? '  '.repeat(b.indent) : '';
            return `${pad}- [${b.checked ? 'x' : ' '}] ${b.text}`;
          }
          case 'expense': {
            const cur = b.expenseCurrency || '₹';
            const lines = (b.expenseRows || []).map(
              (r) => `- [${r.checked ? 'x' : ' '}] ${r.text}`
            );
            return `:::expense ${cur}\n${lines.join('\n')}\n:::`;
          }
          case 'bullet': {
            const pad = b.indent && b.indent > 0 ? '  '.repeat(b.indent) : '';
            const style: BulletListStyle =
              b.listStyle && VALID_BULLET_STYLES.has(b.listStyle)
                ? (b.listStyle as BulletListStyle)
                : 'disc';
            const needsHeader =
              style !== prevBulletStyle &&
              (style !== 'disc' || prevBulletStyle !== null);
            prevBulletStyle = style;
            return needsHeader
              ? `<!-- list-style:${style} -->\n${pad}- ${b.text}`
              : `${pad}- ${b.text}`;
          }
          case 'numbered': {
            const pad = b.indent && b.indent > 0 ? '  '.repeat(b.indent) : '';
            const style: NumberedListStyle =
              b.listStyle && VALID_NUMBERED_STYLES.has(b.listStyle)
                ? (b.listStyle as NumberedListStyle)
                : 'decimal';
            const styleChanged = style !== prevNumStyle;
            if (typeof b.listStart === 'number' && b.listStart > 0) {
              numCounter = b.listStart;
            } else if (styleChanged) {
              numCounter = 1;
            } else {
              numCounter += 1;
            }
            const needsHeader =
              styleChanged && (style !== 'decimal' || prevNumStyle !== null);
            prevNumStyle = style;
            return needsHeader
              ? `<!-- list-style:${style} -->\n${pad}${numCounter}. ${b.text}`
              : `${pad}${numCounter}. ${b.text}`;
          }
          case 'quote':
            return `> ${b.text}`;
          case 'callout':
            return `> [!${(b.calloutKind || 'tip').toUpperCase()}] ${b.text}`;
          case 'toggle':
            return `:::toggle ${b.text}\n${b.childrenText || ''}\n:::`;
          case 'code': {
            const langTag =
              b.language && b.language !== 'auto' ? b.language : '';
            const matches = (b.text || '').match(/`{3,}/g);
            const maxRun = matches
              ? Math.max(...matches.map((m) => m.length))
              : 0;
            const fence = '`'.repeat(Math.max(3, maxRun + 1));
            return `${fence}${langTag}\n${b.text}\n${fence}`;
          }
          case 'math':
            return `$$\n${b.text}\n$$`;
          case 'sketch':
            return `:::sketch\n${JSON.stringify(b.strokes || [])}\n:::`;
          case 'voice':
            return `:::voice\n${JSON.stringify({
              label: b.text || 'Voice Memo',
              audioDataUrl: b.audioDataUrl,
              durationSec: b.audioDurationSec || 0,
            })}\n:::`;
          case 'video':
            return `:::video\n${b.text || '{}'}\n:::`;
          case 'mindmap':
            return `:::mindmap\n${b.text || JSON.stringify(createDefaultMindMapRoot())}\n:::`;
          case 'chart':
            return `:::chart\n${b.text || createDefaultChartPayload()}\n:::`;
          case 'toc':
            return `:::toc\n:::`;
          case 'bookmark':
            return `:::bookmark\n${b.text || '{}'}\n:::`;
          case 'embed':
            return `:::embed\n${b.text || ''}\n:::`;
          case 'mermaid':
            return `:::mermaid\n${b.text || 'graph LR\n  A[Start] --> B[End]'}\n:::`;
          case 'pdf':
            return `:::pdf\n${b.text || '{"title":"Document.pdf","url":""}'}\n:::`;
          case 'include':
            return `:::include\n${b.text || '{"noteId":""}'}\n:::`;
          case 'tabs':
            return `:::tabs\n${b.text || JSON.stringify(createDefaultTabsPayload())}\n:::`;
          case 'canvas':
            return `:::canvas\n${b.text || JSON.stringify(createDefaultCanvasPayload())}\n:::`;
          case 'network':
            return `:::network\n${b.text || JSON.stringify(createDefaultNetworkPayload())}\n:::`;
          case 'columns': {
            const count = b.columnCount || 2;
            const cols = Array.from(
              { length: count },
              (_, idx) => b.columnTexts?.[idx] ?? ''
            );
            const widths = normalizeColumnWidths(count, b.columnWidths);
            const header = areColumnWidthsEqual(widths)
              ? `:::columns ${count}`
              : `:::columns ${count} [${widths.join(',')}]`;
            return `${header}\n${cols.join('\n|||\n')}\n:::`;
          }
          case 'divider':
            return `---`;
          case 'table': {
            const rows =
              b.rows && b.rows.length > 0
                ? b.rows
                : [
                    ['Column 1', 'Column 2'],
                    ['', ''],
                  ];
            const colCount = Math.max(1, ...rows.map((r) => r.length));
            const escapeCell = (val: string) =>
              (val || '')
                .replace(/\|/g, '\\|')
                .replace(/\r?\n/g, '<br>');
            const padRow = (r: string[]) =>
              Array.from({ length: colCount }, (_, idx) => escapeCell(r[idx] ?? ''));
            const header = `| ${padRow(rows[0]).join(' | ')} |`;
            const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
            const body = rows.slice(1).map((r) => `| ${padRow(r).join(' | ')} |`);
            return [header, sep, ...body].join('\n');
          }
          default:
            return b.text;
        }
      };

      let bodyStr = serializeBody();
      if (b.linkId && isValidLinkId(b.linkId) && ALLOWED_LINK_BLOCK_TYPES.has(b.type)) {
        if (bodyStr.startsWith('<!-- list-style:')) {
          const nlIdx = bodyStr.indexOf('\n');
          if (nlIdx >= 0) {
            bodyStr = `${bodyStr.slice(0, nlIdx + 1)}${attachLinkMarker(bodyStr.slice(nlIdx + 1), b.linkId)}`;
          } else {
            bodyStr = attachLinkMarker(bodyStr, b.linkId);
          }
        } else {
          bodyStr = attachLinkMarker(bodyStr, b.linkId);
        }
      }
      const styleParts: string[] = [];
      if (b.blockColor) styleParts.push(`color=${b.blockColor}`);
      if (b.blockBg) styleParts.push(`bg=${b.blockBg}`);
      const outStr = styleParts.length > 0
        ? `<!-- block-style:${styleParts.join(';')} -->\n${bodyStr}`
        : bodyStr;
      if (isRunIndependent) {
        blockMarkdownCache.set(b, outStr);
      }
      return outStr;
    })
    .join('\n\n');
  lastSerializeCacheMisses = misses;
  return result;
  });
}

interface InternalRichClipboardEntry {
  plainText: string;
  normalizedPlain: string;
  blocks?: EditorBlock[];
  inlineStoredText?: string;
  copiedAt: number;
}

let lastInternalRichClipboard: InternalRichClipboardEntry | null = null;

function normalizeClipboardPlain(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\u200B/g, '').trim();
}

function getCaretPointFromXY(
  x: number,
  y: number
): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretRangeFromPoint?: (cx: number, cy: number) => Range | null;
    caretPositionFromPoint?: (
      cx: number,
      cy: number
    ) => { offsetNode: Node; offset: number } | null;
  };
  try {
    if (typeof doc.caretRangeFromPoint === 'function') {
      const r = doc.caretRangeFromPoint(x, y);
      if (r && r.startContainer) {
        return { node: r.startContainer, offset: r.startOffset };
      }
    }
    if (typeof doc.caretPositionFromPoint === 'function') {
      const pos = doc.caretPositionFromPoint(x, y);
      if (pos && pos.offsetNode) {
        return { node: pos.offsetNode, offset: pos.offset };
      }
    }
  } catch {
    // Ignore browser point-lookup errors
  }
  return null;
}

interface RichTextBlockProps {
  blockId?: string;
  value: string;
  readOnly?: boolean;
  isEditable?: boolean;
  onRequestEdit?: (blockId?: string) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  blockRef?: (el: HTMLDivElement | null, blockId?: string) => void;
  onFocus?: (blockId?: string) => void;
  onChangeValue: (val: string, blockId?: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>, blockId?: string) => void;
  onSelectionActivity?: (el: HTMLDivElement) => void;
  onRequestInlineMath?: (el: HTMLDivElement) => void;
  onPasteStructuredBlocks?: (blocks: EditorBlock[], blockId?: string) => void;
  onPasteClipboardBlocks?: (blocks: PastedClipboardBlock[], blockId?: string) => void;
  onPasteLargePlainTextAsCodeBlock?: (text: string, blockId?: string, source?: string) => void;
  onPasteExternalPayload?: (
    payload: { plain: string; html: string },
    blockId?: string,
    source?: string
  ) => void;
  onCompositionStartProp?: () => void;
  onCompositionEndProp?: (val: string, blockId?: string) => void;
}

function insertSafeInlineIntoRange(
  el: HTMLElement,
  range: Range,
  storedText: string
): boolean {
  const sel = window.getSelection();
  if (!sel) return false;
  const html = markdownInlineToSafeHtml(storedText);
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const frag = tpl.content;
  const lastChild = frag.lastChild;
  range.deleteContents();
  range.insertNode(frag);
  if (lastChild) {
    const nextRange = document.createRange();
    nextRange.setStartAfter(lastChild);
    nextRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(nextRange);
  }
  return true;
}

const RichTextBlock = memo(function RichTextBlock({
  blockId,
  value,
  readOnly = false,
  isEditable = false,
  onRequestEdit,
  placeholder = '',
  className,
  style,
  blockRef,
  onFocus,
  onChangeValue,
  onKeyDown,
  onSelectionActivity,
  onRequestInlineMath,
  onPasteStructuredBlocks,
  onPasteClipboardBlocks,
  onPasteLargePlainTextAsCodeBlock,
  onPasteExternalPayload,
  onCompositionStartProp,
  onCompositionEndProp,
}: RichTextBlockProps) {
  const localRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string | null>(null);
  const isLocalComposingRef = useRef(false);
  const compositionStartTextRef = useRef<string | null>(null);
  const lastBeforeInputRef = useRef<{
    inputType: string;
    source: string;
    cancelled: boolean;
    preText: string;
    ts: number;
  } | null>(null);
  const pasteRouteRef = useRef<(el: HTMLDivElement, plain: string, html: string, source: string) => void>(() => {});
  const readOnlyRefLocal = useRef(readOnly);
  readOnlyRefLocal.current = readOnly;

  const restoreBlockDomText = (el: HTMLDivElement, prevText: string) => {
    if (mayContainInlineHtmlOrMarkup(prevText)) {
      el.innerHTML = markdownInlineToSafeHtml(prevText);
      el.dataset.empty =
        stripInlineFormatting(prevText).trim().length === 0 ? 'true' : 'false';
    } else {
      el.textContent = prevText;
      el.dataset.empty = prevText.trim().length === 0 ? 'true' : 'false';
    }
    lastEmittedRef.current = prevText;
  };

  pasteRouteRef.current = (
    el: HTMLDivElement,
    plain: string,
    html: string,
    source: string
  ) => {
    if (readOnlyRefLocal.current || (!plain && !html)) return;
    beginPerfContext('paste', 'parse', 3000);
    const sel = window.getSelection();
    const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;

    // Unified shared paste pipeline (Notes & Journal use the exact same path)
    const detection = measure('editor:paste:detect', () => {
      const normalizedPlain = (plain || '').replace(/\r\n?/g, '\n');
      const hasMdBlock = Boolean(plain) && looksLikeMarkdownBlockText(plain);
      const hasRichHtml = Boolean(html) && htmlHasSemanticRichStructure(html);
      const lines = normalizedPlain ? normalizedPlain.split('\n') : [];
      const isLargePlainNoMd =
        lines.length > 300 &&
        !hasMdBlock &&
        !hasRichHtml &&
        !hasMarkdownBlockSyntaxInLines(lines);
      const isMultiLine = normalizedPlain.includes('\n');
      return {
        normalizedPlain,
        hasMdBlock,
        hasRichHtml,
        lines,
        isLargePlainNoMd,
        isMultiLine,
      };
    });

    // Large plain text (> 300 lines, zero markdown/checklist/list markers) -> one code block
    if (detection.isLargePlainNoMd && onPasteLargePlainTextAsCodeBlock) {
      recordPasteEvent({
        formats: html ? ['text/plain', 'text/html'] : ['text/plain'],
        sizeBytes: (plain?.length ?? 0) + (html?.length ?? 0),
        lineCounts: { total: detection.lines.length },
        blocksCreated: 1,
        parseMs: 0,
        source,
      });
      measure('editor:paste:insert', () => {
        onPasteLargePlainTextAsCodeBlock(detection.normalizedPlain, blockId, source);
      });
      return;
    }

    // Structured paste (any rich HTML, markdown/checklist/symbol line, or multi-line plain text)
    if (
      onPasteExternalPayload &&
      (detection.hasRichHtml || detection.hasMdBlock || detection.isMultiLine)
    ) {
      onPasteExternalPayload({ plain, html }, blockId, source);
      return;
    }

    // Single-line structured/HTML fallback via the exact same pipeline
    if (detection.hasRichHtml || detection.hasMdBlock || detection.isMultiLine) {
      const res = measure('editor:paste:parse', () =>
        parseClipboardPayload({ plain, html })
      );
      logPasteResult(res, { source });
      if (
        res.blocks.length === 1 &&
        res.blocks[0].type === 'paragraph' &&
        range
      ) {
        measure('editor:paste:insert', () => {
          insertSafeInlineIntoRange(el, range, res.blocks[0].text);
          const nextVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
          lastEmittedRef.current = nextVal;
          el.dataset.empty =
            stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
          onChangeValue(nextVal, blockId);
          onSelectionActivity?.(el);
        });
        return;
      }
      if (res.blocks.length > 0 && onPasteClipboardBlocks) {
        measure('editor:paste:insert', () => {
          onPasteClipboardBlocks(
            res.blocks as unknown as PastedClipboardBlock[],
            blockId
          );
        });
        return;
      }
    }

    // Single-line styled HTML (bold/italic/link span without block structure)
    if (html && !detection.hasRichHtml && range) {
      const res = measure('editor:paste:parse', () =>
        parseClipboardPayload({ html, preferHtml: true })
      );
      if (source !== 'paste') {
        logPasteResult(res, { source });
      }
      if (res.blocks.length === 1 && res.blocks[0].type === 'paragraph') {
        measure('editor:paste:insert', () => {
          insertSafeInlineIntoRange(el, range, res.blocks[0].text);
          const nextVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
          lastEmittedRef.current = nextVal;
          el.dataset.empty =
            stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
          onChangeValue(nextVal, blockId);
          onSelectionActivity?.(el);
        });
        return;
      }
    }

    if (!plain) return;
    if (source !== 'paste') {
      recordPasteEvent({
        formats: html ? ['text/plain', 'text/html'] : ['text/plain'],
        sizeBytes: plain.length + html.length,
        lineCounts: { total: detection.lines.length || 1 },
        blocksCreated: 1,
        parseMs: 0,
        source,
      });
    }

    if (!range || !sel) {
      if (onPasteExternalPayload) {
        onPasteExternalPayload({ plain, html }, blockId, source);
      }
      return;
    }
    // Smart URL paste
    if (isLikelyUrl(plain)) {
      const safeUrl = normalizeUserUrl(plain);
      if (safeUrl) {
        measure('editor:paste:insert', () => {
          const label = range.collapsed
            ? plain.trim()
            : range.toString().replace(/\u200B/g, '').trim() || plain.trim();
          upsertLinkAtSelection(el, { href: safeUrl, text: label }, range);
          const nextVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
          lastEmittedRef.current = nextVal;
          el.dataset.empty =
            stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
          onChangeValue(nextVal, blockId);
          onSelectionActivity?.(el);
        });
        return;
      }
    }
    measure('editor:paste:insert', () => {
      range.deleteContents();
      const textNode = document.createTextNode(plain);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      const nextVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
      lastEmittedRef.current = nextVal;
      el.dataset.empty =
        stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
      onChangeValue(nextVal, blockId);
      onSelectionActivity?.(el);
    });
  };

  useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    if (lastEmittedRef.current !== value) {
      if (mayContainInlineHtmlOrMarkup(value)) {
        el.innerHTML = markdownInlineToSafeHtml(value);
        el.dataset.empty =
          stripInlineFormatting(value).trim().length === 0 ? 'true' : 'false';
      } else {
        el.textContent = value;
        el.dataset.empty = value.trim().length === 0 ? 'true' : 'false';
      }
      lastEmittedRef.current = value;
    }
  }, [value]);

  useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    const handleNativeBeforeInput = (ev: Event) => {
      if (readOnlyRefLocal.current) return;
      const inputEv = ev as InputEvent;
      const inputType = typeof inputEv.inputType === 'string' ? inputEv.inputType : '';
      const isComposing = Boolean(isLocalComposingRef.current || inputEv.isComposing);
      const payload = extractBeforeInputPayload(inputEv);
      const decision = shouldInterceptBeforeInput({
        inputType,
        plain: payload.plain,
        html: payload.html,
        isComposing,
      });
      const preText =
        lastEmittedRef.current ?? domElementToStoredInlineText(el).replace(/\u200B/g, '');
      lastBeforeInputRef.current = {
        inputType,
        source: decision.source,
        cancelled: false,
        preText,
        ts: Date.now(),
      };
      if (!decision.intercept) return;
      if (ev.cancelable) {
        ev.preventDefault();
        lastBeforeInputRef.current.cancelled = true;
        pasteRouteRef.current(el, payload.plain, payload.html, decision.source);
      }
    };
    el.addEventListener('beforeinput', handleNativeBeforeInput);
    return () => {
      el.removeEventListener('beforeinput', handleNativeBeforeInput);
    };
  }, []);

  return (
    <div
      ref={(el) => {
        localRef.current = el;
        if (el && lastEmittedRef.current === null) {
          el.dataset.empty = mayContainInlineHtmlOrMarkup(value)
            ? stripInlineFormatting(value).trim().length === 0
              ? 'true'
              : 'false'
            : value.trim().length === 0
              ? 'true'
              : 'false';
        }
        blockRef?.(el, blockId);
      }}
      data-rich-block="true"
      data-placeholder={placeholder}
      contentEditable={!readOnly && isEditable}
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-readonly={readOnly}
      style={style}
      onPointerDown={(e) => {
        const studyHost = e.currentTarget.closest(
          '[data-study-mask="true"][data-study-reveal-all="false"]'
        );
        if (studyHost && e.target instanceof Element) {
          const scopeAll = studyHost.getAttribute('data-study-scope') === 'all';
          const selector = scopeAll ? 'mark, strong, code' : 'mark';
          if (e.target.closest(selector)) {
            e.preventDefault();
          }
        }
      }}
      onClick={(e) => {
        const studyHost = e.currentTarget.closest(
          '[data-study-mask="true"][data-study-reveal-all="false"]'
        );
        if (studyHost && e.target instanceof Element) {
          const scopeAll = studyHost.getAttribute('data-study-scope') === 'all';
          const selector = scopeAll ? 'mark, strong, code' : 'mark';
          if (e.target.closest(selector)) {
            return;
          }
        }
        const clickedAnchor =
          e.target instanceof Element
            ? (e.target.closest('a') as HTMLAnchorElement | null)
            : null;
        if (clickedAnchor && e.currentTarget.contains(clickedAnchor)) {
          const liveSel = window.getSelection();
          if (!liveSel || liveSel.isCollapsed) {
            // Let editorContainerRef handle link preview bar (edit mode) or direct open (read-only)
            return;
          }
        }
        if (readOnly || isEditable) return;
        const sel = window.getSelection();
        // If user has an active non-collapsed range selection, do not interrupt it
        if (sel && !sel.isCollapsed) return;
        const el = e.currentTarget;
        const caretPt = getCaretPointFromXY(e.clientX, e.clientY);
        // Synchronously enable contentEditable & focus inside the click gesture so mobile soft keyboards open immediately
        el.contentEditable = 'true';
        el.focus();
        if (sel) {
          try {
            const nextRange = document.createRange();
            const hasOnlyFormattingPlaceholder =
              (el.textContent || '').replace(/\u200B/g, '') === '' &&
              el.childNodes.length > 0;
            if (hasOnlyFormattingPlaceholder) {
              let leaf: Node = el;
              while (leaf.lastChild) leaf = leaf.lastChild;
              if (leaf.nodeType === Node.TEXT_NODE) {
                nextRange.setStart(leaf, (leaf.textContent || '').length);
              } else {
                nextRange.selectNodeContents(leaf);
                nextRange.collapse(false);
              }
            } else if (caretPt && el.contains(caretPt.node)) {
              nextRange.setStart(caretPt.node, caretPt.offset);
            } else {
              nextRange.selectNodeContents(el);
              nextRange.collapse(false);
            }
            nextRange.collapse(true);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          } catch {
            // Keep default browser caret
          }
        }
        onRequestEdit?.(blockId);
        onFocus?.(blockId);
        onSelectionActivity?.(el);
      }}
      onFocus={(e) => {
        onFocus?.(blockId);
        onSelectionActivity?.(e.currentTarget);
      }}
      onCompositionStart={() => {
        isLocalComposingRef.current = true;
        compositionStartTextRef.current = lastEmittedRef.current ?? '';
        onCompositionStartProp?.();
      }}
      onCompositionEnd={(e) => {
        isLocalComposingRef.current = false;
        if (readOnly) return;
        const el = e.currentTarget;
        const nextVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
        const prevText = compositionStartTextRef.current ?? lastEmittedRef.current ?? '';
        compositionStartTextRef.current = null;
        const jump = detectInputJump({
          prevText,
          nextText: nextVal,
          inputType: 'insertCompositionText',
          isComposing: false,
        });
        if (jump.detected) {
          restoreBlockDomText(el, prevText);
          pasteRouteRef.current(el, jump.insertedText, '', jump.source);
          return;
        }
        lastEmittedRef.current = nextVal;
        el.dataset.empty =
          stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
        if (onCompositionEndProp) {
          onCompositionEndProp(nextVal, blockId);
        } else {
          onChangeValue(nextVal, blockId);
        }
        onSelectionActivity?.(el);
      }}
      onInput={(e) => {
        if (readOnly) return;
        measure('editor:input', () => {
        const el = e.currentTarget;
        const nativeEv = e.nativeEvent as Event & {
          inputType?: string;
          isComposing?: boolean;
        };
        const pendingBefore = lastBeforeInputRef.current;
        const freshBefore =
          pendingBefore && Date.now() - pendingBefore.ts < 1500 ? pendingBefore : null;
        lastBeforeInputRef.current = null;
        const effectiveInputType =
          (typeof nativeEv.inputType === 'string' && nativeEv.inputType) ||
          freshBefore?.inputType ||
          undefined;
        const isComposing = Boolean(isLocalComposingRef.current || nativeEv.isComposing);
        const prevText = freshBefore ? freshBefore.preText : (lastEmittedRef.current ?? '');
        const rawTextContent = el.textContent || '';
        const shouldCheckJump =
          !isComposing &&
          (isPasteOrDropInputType(effectiveInputType) ||
            rawTextContent.length - prevText.length > 64 ||
            rawTextContent.length > 682 ||
            rawTextContent.includes('\n'));
        if (shouldCheckJump && !(freshBefore?.cancelled)) {
          const candidateVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
          const jump = detectInputJump({
            prevText,
            nextText: candidateVal,
            inputType: effectiveInputType,
            isComposing,
          });
          if (jump.detected) {
            restoreBlockDomText(el, prevText);
            pasteRouteRef.current(el, jump.insertedText, '', jump.source);
            return;
          }
        }
        const sel = window.getSelection();

        // When user types a closing backtick ` inside a non-empty <code> pill, strip the ` and step outside <code>
        if (
          sel &&
          sel.isCollapsed &&
          sel.anchorNode &&
          sel.anchorNode.nodeType === Node.TEXT_NODE
        ) {
          const activeCodeEl = sel.anchorNode.parentElement?.closest('code');
          if (activeCodeEl && el.contains(activeCodeEl)) {
            const tNode = sel.anchorNode as Text;
            if (tNode.data.includes('`')) {
              const beforeTick = tNode.data.replace(/`/g, '');
              tNode.data = beforeTick;
              const visibleCode = (activeCodeEl.textContent || '').replace(
                /\u200B/g,
                ''
              );
              const parent = activeCodeEl.parentNode;
              if (parent) {
                const exitNode = document.createTextNode('\u200B');
                parent.insertBefore(exitNode, activeCodeEl.nextSibling);
                if (!visibleCode) {
                  activeCodeEl.remove();
                }
                const r = document.createRange();
                r.setStart(exitNode, 1);
                r.collapse(true);
                sel.removeAllRanges();
                sel.addRange(r);
              }
            }
          }
        }

        // On real user input/deletion (Backspace/Delete), remove any <code> pill whose visible text became empty
        if (e.nativeEvent instanceof InputEvent) {
          el.querySelectorAll('code').forEach((codeNode) => {
            const visible = (codeNode.textContent || '').replace(/\u200B/g, '');
            if (visible.length === 0) {
              const parent = codeNode.parentNode;
              if (parent) {
                const exitText = document.createTextNode('\u200B');
                parent.insertBefore(exitText, codeNode);
                codeNode.remove();
                if (sel && document.activeElement === el) {
                  const r = document.createRange();
                  r.setStart(exitText, 1);
                  r.collapse(true);
                  sel.removeAllRanges();
                  sel.addRange(r);
                }
              }
            }
          });
        }

        // Live `inline code` conversion when closing single backtick is typed
        if (
          sel &&
          sel.isCollapsed &&
          sel.anchorNode &&
          sel.anchorNode.nodeType === Node.TEXT_NODE &&
          !sel.anchorNode.parentElement?.closest('code')
        ) {
          const textNode = sel.anchorNode as Text;
          const offset = sel.anchorOffset;
          const beforeCaret = textNode.data.slice(0, offset);
          const match = /(^|[^`])`([^`\n]+)`$/.exec(beforeCaret);
          if (match) {
            const fullMatchLen = match[0].length - match[1].length;
            const codeStart = offset - fullMatchLen;
            const codeText = match[2];
            const prefixText = textNode.data.slice(0, codeStart);
            const suffixText = textNode.data.slice(offset);

            const codeEl = document.createElement('code');
            codeEl.textContent = codeText;
            const afterTextNode = document.createTextNode(
              suffixText || '\u200B'
            );
            const parent = textNode.parentNode;
            if (parent) {
              if (prefixText) {
                parent.insertBefore(
                  document.createTextNode(prefixText),
                  textNode
                );
              }
              parent.insertBefore(codeEl, textNode);
              parent.insertBefore(afterTextNode, textNode);
              parent.removeChild(textNode);

              const r = document.createRange();
              r.setStart(afterTextNode, suffixText ? 0 : 1);
              r.collapse(true);
              sel.removeAllRanges();
              sel.addRange(r);
            }
          } else if (
            /(^|[^\\$])\$(?!\s)((?:[^$\n\\]|\\.)+?)(?<!\s)\$$/.test(beforeCaret) &&
            !beforeCaret.endsWith('$$')
          ) {
            const mathMatch = /(^|[^\\$])\$(?!\s)((?:[^$\n\\]|\\.)+?)(?<!\s)\$$/.exec(
              beforeCaret
            );
            if (mathMatch && looksLikeInlineMath(mathMatch[2])) {
              const fullMatchLen = mathMatch[0].length - mathMatch[1].length;
              const mathStart = offset - fullMatchLen;
              const prefixText = textNode.data.slice(0, mathStart);
              const suffixText = textNode.data.slice(offset);
              const mathEl = buildInlineMathSpan(mathMatch[2]);
              const afterTextNode = document.createTextNode(
                suffixText || '\u200B'
              );
              const parent = textNode.parentNode;
              if (parent) {
                if (prefixText) {
                  parent.insertBefore(
                    document.createTextNode(prefixText),
                    textNode
                  );
                }
                parent.insertBefore(mathEl, textNode);
                parent.insertBefore(afterTextNode, textNode);
                parent.removeChild(textNode);

                const r = document.createRange();
                r.setStart(afterTextNode, suffixText ? 0 : 1);
                r.collapse(true);
                sel.removeAllRanges();
                sel.addRange(r);
              }
            }
          } else if (!sel.anchorNode.parentElement?.closest('a')) {
            // Live Markdown [label](url) or auto-URL on space
            const mdLinkMatch =
              /\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+|tel:[^\s)]+)\)$/.exec(
                beforeCaret
              );
            const autoUrlMatch = !mdLinkMatch
              ? /(^|\s)(https?:\/\/[^\s]+)\s$/.exec(beforeCaret)
              : null;
            if (mdLinkMatch) {
              const safeHref = sanitizeHref(mdLinkMatch[2]);
              if (safeHref) {
                const startIdx = offset - mdLinkMatch[0].length;
                const prefixText = textNode.data.slice(0, startIdx);
                const suffixText = textNode.data.slice(offset);
                const aEl = document.createElement('a');
                aEl.setAttribute('href', safeHref);
                aEl.setAttribute('target', '_blank');
                aEl.setAttribute('rel', 'noopener noreferrer');
                aEl.textContent = mdLinkMatch[1];
                const afterTextNode = document.createTextNode(
                  suffixText || '\u200B'
                );
                const parent = textNode.parentNode;
                if (parent) {
                  if (prefixText) {
                    parent.insertBefore(
                      document.createTextNode(prefixText),
                      textNode
                    );
                  }
                  parent.insertBefore(aEl, textNode);
                  parent.insertBefore(afterTextNode, textNode);
                  parent.removeChild(textNode);
                  const r = document.createRange();
                  r.setStart(afterTextNode, suffixText ? 0 : 1);
                  r.collapse(true);
                  sel.removeAllRanges();
                  sel.addRange(r);
                }
              }
            } else if (autoUrlMatch) {
              const rawUrl = autoUrlMatch[2].replace(/[.,!?;:]+$/, '');
              const trailingPunct = autoUrlMatch[2].slice(rawUrl.length);
              const safeHref = sanitizeHref(rawUrl);
              if (safeHref) {
                const matchStart = offset - autoUrlMatch[0].length + autoUrlMatch[1].length;
                const prefixText = textNode.data.slice(0, matchStart);
                const suffixText = textNode.data.slice(offset);
                const aEl = document.createElement('a');
                aEl.setAttribute('href', safeHref);
                aEl.setAttribute('target', '_blank');
                aEl.setAttribute('rel', 'noopener noreferrer');
                aEl.textContent = rawUrl;
                const afterTextNode = document.createTextNode(
                  `${trailingPunct} ${suffixText}`
                );
                const parent = textNode.parentNode;
                if (parent) {
                  if (prefixText) {
                    parent.insertBefore(
                      document.createTextNode(prefixText),
                      textNode
                    );
                  }
                  parent.insertBefore(aEl, textNode);
                  parent.insertBefore(afterTextNode, textNode);
                  parent.removeChild(textNode);
                  const r = document.createRange();
                  r.setStart(afterTextNode, trailingPunct.length + 1);
                  r.collapse(true);
                  sel.removeAllRanges();
                  sel.addRange(r);
                }
              }
            }
          }
        }

        const fsSpans = el.querySelectorAll<HTMLSpanElement>('span[data-jl-fs]');
        const lastFsFromDom =
          fsSpans.length > 0
            ? fsSpans[fsSpans.length - 1].dataset.jlFs || null
            : null;
        const activeTypingFs = lastFsFromDom || el.dataset.typingFs || null;

        const nextVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
        if (nextVal !== '') {
          if (lastFsFromDom) {
            el.dataset.typingFs = lastFsFromDom;
          } else {
            delete el.dataset.typingFs;
          }
        } else if (el.innerHTML !== '') {
          const hasLiveZwspCarrier =
            (el.textContent || '').includes('\u200B') &&
            Boolean(
              el.querySelector(
                'span[data-jl-fs], span[data-jl-color], mark, strong, em, u, s, sup, sub'
              )
            );
          if (hasLiveZwspCarrier) {
            // Keep the live typing span/mark intact so toolbar font-size / color / mark selections on empty lines aren't wiped
          } else if (activeTypingFs) {
            el.dataset.typingFs = activeTypingFs;
            el.innerHTML = `<span data-jl-fs="${activeTypingFs}" style="font-size:${activeTypingFs}px">\u200B</span>`;
            const liveSel = window.getSelection();
            const seededText = el.firstChild?.firstChild;
            if (liveSel && document.activeElement === el && seededText) {
              try {
                const r = document.createRange();
                r.setStart(seededText, (seededText.textContent || '').length);
                r.collapse(true);
                liveSel.removeAllRanges();
                liveSel.addRange(r);
              } catch {
                // Ignore range errors
              }
            }
          } else {
            el.innerHTML = '';
            const liveSel = window.getSelection();
            if (liveSel && document.activeElement === el) {
              try {
                const r = document.createRange();
                r.setStart(el, 0);
                r.collapse(true);
                liveSel.removeAllRanges();
                liveSel.addRange(r);
              } catch {
                // Ignore range errors
              }
            }
          }
        }
        lastEmittedRef.current = nextVal;
        el.dataset.empty =
          stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
        onChangeValue(nextVal, blockId);
        onSelectionActivity?.(el);
        });
      }}
      onKeyUp={(e) => onSelectionActivity?.(e.currentTarget)}
      onMouseUp={(e) => onSelectionActivity?.(e.currentTarget)}
      onCopy={(e) => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
        const range = sel.getRangeAt(0);
        if (!e.currentTarget.contains(range.commonAncestorContainer)) return;

        e.preventDefault();
        const frag = range.cloneContents();
        const payload = extractFragmentClipboardPayload(frag);
        e.clipboardData.setData('text/plain', payload.plainText);
        e.clipboardData.setData('text/html', payload.html);
        e.clipboardData.setData('application/x-jivanlekh-inline', payload.storedText);
        lastInternalRichClipboard = {
          plainText: payload.plainText,
          normalizedPlain: normalizeClipboardPlain(payload.plainText),
          inlineStoredText: payload.storedText,
          copiedAt: Date.now(),
        };
      }}
      onCut={(e) => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
        const range = sel.getRangeAt(0);
        if (!e.currentTarget.contains(range.commonAncestorContainer)) return;

        e.preventDefault();
        const frag = range.cloneContents();
        const payload = extractFragmentClipboardPayload(frag);
        e.clipboardData.setData('text/plain', payload.plainText);
        e.clipboardData.setData('text/html', payload.html);
        e.clipboardData.setData('application/x-jivanlekh-inline', payload.storedText);
        lastInternalRichClipboard = {
          plainText: payload.plainText,
          normalizedPlain: normalizeClipboardPlain(payload.plainText),
          inlineStoredText: payload.storedText,
          copiedAt: Date.now(),
        };

        if (!readOnly) {
          range.deleteContents();
          const el = e.currentTarget;
          const nextVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
          lastEmittedRef.current = nextVal;
          el.dataset.empty =
            stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
          onChangeValue(nextVal, blockId);
          onSelectionActivity?.(el);
        }
      }}
      onKeyDown={(e) => {
        // Inline <code> boundary navigation:
        // Allow ArrowRight at end of <code>, ArrowLeft at start of <code>, or Escape inside <code> to step out cleanly
        if (
          !readOnly &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          !e.shiftKey &&
          (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Escape')
        ) {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0 && sel.isCollapsed) {
            const range = sel.getRangeAt(0);
            const anchorEl =
              range.startContainer.nodeType === Node.ELEMENT_NODE
                ? (range.startContainer as HTMLElement)
                : range.startContainer.parentElement;
            const codeEl = anchorEl?.closest('code');
            if (codeEl && e.currentTarget.contains(codeEl) && codeEl.parentNode) {
              const afterRange = document.createRange();
              afterRange.setStart(range.startContainer, range.startOffset);
              afterRange.setEnd(codeEl, codeEl.childNodes.length);
              const textAfter = afterRange.toString().replace(/\u200B/g, '');

              const beforeRange = document.createRange();
              beforeRange.setStart(codeEl, 0);
              beforeRange.setEnd(range.startContainer, range.startOffset);
              const textBefore = beforeRange.toString().replace(/\u200B/g, '');

              if (
                e.key === 'Escape' ||
                (e.key === 'ArrowRight' && textAfter.length === 0)
              ) {
                e.preventDefault();
                const parent = codeEl.parentNode;
                const nextSib = codeEl.nextSibling;
                let targetText: Text;
                let targetOffset = 1;
                if (nextSib && nextSib.nodeType === Node.TEXT_NODE) {
                  targetText = nextSib as Text;
                  if (!targetText.data.startsWith('\u200B')) {
                    targetText.data = '\u200B' + targetText.data;
                  }
                  targetOffset = 1;
                } else {
                  targetText = document.createTextNode('\u200B');
                  parent.insertBefore(targetText, nextSib);
                  targetOffset = 1;
                }
                if ((codeEl.textContent || '').replace(/\u200B/g, '').length === 0) {
                  codeEl.remove();
                }
                const exitRange = document.createRange();
                exitRange.setStart(targetText, targetOffset);
                exitRange.collapse(true);
                sel.removeAllRanges();
                sel.addRange(exitRange);
                onSelectionActivity?.(e.currentTarget);
                return;
              }

              if (
                e.key === 'ArrowLeft' &&
                textBefore.length === 0 &&
                !codeEl.previousSibling
              ) {
                e.preventDefault();
                const parent = codeEl.parentNode;
                const leadText = document.createTextNode('\u200B');
                parent.insertBefore(leadText, codeEl);
                if ((codeEl.textContent || '').replace(/\u200B/g, '').length === 0) {
                  codeEl.remove();
                }
                const exitRange = document.createRange();
                exitRange.setStart(leadText, 0);
                exitRange.collapse(true);
                sel.removeAllRanges();
                sel.addRange(exitRange);
                onSelectionActivity?.(e.currentTarget);
                return;
              }
            }
          }
        }

        if (!readOnly && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
          if (e.key === '.' || e.key === ',') {
            e.preventDefault();
            const el = e.currentTarget;
            const applied = applyInlineMarkAtSelection(
              el,
              e.key === '.' ? 'superscript' : 'subscript'
            );
            if (applied) {
              const nextVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
              lastEmittedRef.current = nextVal;
              el.dataset.empty =
                stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
              onChangeValue(nextVal, blockId);
              onSelectionActivity?.(el);
            }
            return;
          }
        }
        if (!readOnly && e.altKey) {
          // Keyboard shortcuts:
          // Text Color: Alt+[1-9] (Mac: Cmd+Option+[1-9]) | Clear: Alt+X
          // Highlight:  Shift+Alt+[1-9] (Mac: Cmd+Shift+Option+[1-9]) | Clear: Shift+Alt+X
          const digitMatch = /^Digit([1-9])$/.exec(e.code);
          const isClearX = e.code === 'KeyX' || e.key.toLowerCase() === 'x';
          if (digitMatch || isClearX) {
            const colorId = digitMatch ? getColorByShortcutDigit(digitMatch[1]) : null;
            if (isClearX || colorId) {
              e.preventDefault();
              const el = e.currentTarget;
              const applied = e.shiftKey
                ? applyHighlightColorAtSelection(el, isClearX ? null : colorId)
                : applyTextColorAtSelection(el, isClearX ? null : colorId);
              if (applied) {
                const nextVal = domElementToStoredInlineText(el);
                lastEmittedRef.current = nextVal;
                el.dataset.empty =
                  stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
                onChangeValue(nextVal, blockId);
                onSelectionActivity?.(el);
              }
              return;
            }
          }
        }
        if (!readOnly && (e.ctrlKey || e.metaKey)) {
          const k = e.key.toLowerCase();
          // Ctrl/Cmd + Shift + E opens Inline LaTeX Equation editor at caret/selection
          if (!e.altKey && e.shiftKey && k === 'e') {
            e.preventDefault();
            onRequestInlineMath?.(e.currentTarget);
            return;
          }
          // Inline Code shortcut: Ctrl/Cmd+E or Ctrl/Cmd+Shift+C
          if (
            (!e.altKey && e.shiftKey && k === 'c') ||
            (!e.altKey && !e.shiftKey && k === 'e')
          ) {
            e.preventDefault();
            const el = e.currentTarget;
            if (applyInlineMarkAtSelection(el, 'code')) {
              const nextVal = domElementToStoredInlineText(el);
              lastEmittedRef.current = nextVal;
              el.dataset.empty =
                stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
              onChangeValue(nextVal, blockId);
              onSelectionActivity?.(el);
            }
            return;
          }
          if (!e.shiftKey && !e.altKey && (k === 'b' || k === 'i' || k === 'u')) {
            e.preventDefault();
            const kind: InlineMarkKind =
              k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'underline';
            const el = e.currentTarget;
            if (applyInlineMarkAtSelection(el, kind)) {
              const nextVal = domElementToStoredInlineText(el);
              lastEmittedRef.current = nextVal;
              el.dataset.empty =
                stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
              onChangeValue(nextVal, blockId);
              onSelectionActivity?.(el);
            }
            return;
          }
        }
        onKeyDown?.(e, blockId);
      }}
      onPaste={(e) => {
        if (readOnly) return;
        measure('editor:paste', () => {
        e.preventDefault();
        const el = e.currentTarget;
        const sel = window.getSelection();
        const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;

        // 1. Multi-block JivanLekh clipboard payload
        const blocksJson = e.clipboardData.getData('application/x-jivanlekh-blocks');
        if (blocksJson && onPasteStructuredBlocks) {
          const parsed = measure('editor:paste:parse', () => {
            try {
              const raw = JSON.parse(blocksJson);
              return Array.isArray(raw) && raw.length > 0
                ? (raw as EditorBlock[])
                : null;
            } catch {
              return null;
            }
          });
          if (parsed) {
            measure('editor:paste:insert', () => {
              onPasteStructuredBlocks(parsed, blockId);
            });
            return;
          }
        }

        // 2. Native JivanLekh inline rich-text clipboard payload (100% lossless!)
        const jlInline = e.clipboardData.getData('application/x-jivanlekh-inline');
        if (jlInline && range) {
          measure('editor:paste:insert', () => {
            insertSafeInlineIntoRange(el, range, jlInline);
            const nextVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
            lastEmittedRef.current = nextVal;
            el.dataset.empty =
              stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
            onChangeValue(nextVal, blockId);
            onSelectionActivity?.(el);
          });
          return;
        }

        // 3. Internal rich clipboard fallback (same session copy/paste)
        const html = e.clipboardData.getData('text/html');
        const plain = e.clipboardData.getData('text/plain');
        if (!html && !plain) return;

        if (plain) {
          const normPlain = normalizeClipboardPlain(plain);
          if (
            normPlain &&
            lastInternalRichClipboard &&
            Date.now() - lastInternalRichClipboard.copiedAt < 15 * 60 * 1000 &&
            lastInternalRichClipboard.normalizedPlain === normPlain
          ) {
            if (
              lastInternalRichClipboard.blocks &&
              lastInternalRichClipboard.blocks.length > 0 &&
              onPasteStructuredBlocks
            ) {
              measure('editor:paste:insert', () => {
                onPasteStructuredBlocks(lastInternalRichClipboard!.blocks!, blockId);
              });
              return;
            }
            if (lastInternalRichClipboard.inlineStoredText && range) {
              measure('editor:paste:insert', () => {
                insertSafeInlineIntoRange(
                  el,
                  range,
                  lastInternalRichClipboard!.inlineStoredText!
                );
                const nextVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
                lastEmittedRef.current = nextVal;
                el.dataset.empty =
                  stripInlineFormatting(nextVal).trim().length === 0 ? 'true' : 'false';
                onChangeValue(nextVal, blockId);
                onSelectionActivity?.(el);
              });
              return;
            }
          }
        }

        // 4. Unified shared paste pipeline (Notes & Journal use the exact same path)
        pasteRouteRef.current(el, plain, html, 'paste');
        });
      }}
      className={`outline-none select-text ${className ?? ''}`}
    />
  );
});

function normalizeColumnWidths(count: number, rawWidths?: number[]): number[] {
  const safeCount = Math.max(2, Math.min(5, count));
  const minWidth = safeCount >= 5 ? 12 : 14;
  if (rawWidths && rawWidths.length === safeCount) {
    const valid = rawWidths.every((w) => Number.isFinite(w) && w > 0);
    if (valid) {
      const clamped = rawWidths.map((w) => Math.max(minWidth, w));
      const sum = clamped.reduce((a, b) => a + b, 0);
      if (sum > 0) {
        return clamped.map((w) => Math.round((w / sum) * 1000) / 10);
      }
    }
  }
  const eq = Math.round((100 / safeCount) * 10) / 10;
  return Array.from({ length: safeCount }, () => eq);
}

function areColumnWidthsEqual(widths: number[]): boolean {
  if (widths.length <= 1) return true;
  const target = 100 / widths.length;
  return widths.every((w) => Math.abs(w - target) <= 1.2);
}

type DropColumnTarget = {
  blockId: string;
  action: 'split-side' | 'add-col-edge' | 'into-col';
  side?: 'left' | 'right';
  colIdx?: number;
};

interface ColumnsBlockProps {
  block: EditorBlock;
  readOnly: boolean;
  safeMode?: boolean;
  fontSize: number;
  lineHeight: number;
  textAlign: 'left' | 'center' | 'right';
  editingBlockKey: string | null;
  hasSelection: boolean;
  dropTarget: DropColumnTarget | null;
  onSetEditingBlockKey: (key: string | null) => void;
  onFocusParentBlock: () => void;
  onSelectionActivity: (el: HTMLDivElement) => void;
  onRequestInlineMath?: (el: HTMLDivElement) => void;
  onRegisterInputRef: (
    key: string,
    el: HTMLDivElement | HTMLTextAreaElement | HTMLInputElement | null
  ) => void;
  onUpdateColumns: (patch: Partial<EditorBlock>) => void;
  onUnwrapColumns: (extractedBlocks: EditorBlock[]) => void;
  onPopOutBlock: (extracted: EditorBlock, direction: 'above' | 'below') => void;
  onRequestUnlockEdit?: () => void;
  noteMarkdown?: string;
  allNotes?: Array<{ id: string; title: string; body?: string; content?: string }>;
  noteId?: string;
  onOpenLinkedNote?: (target: string) => void;
  onSaveCanvasAttachment?: (att: {
    id: string;
    filename: string;
    mimeType: string;
    size: number;
    dataUrl: string;
  }) => void;
  onExitFullscreenCanvas?: () => void;
}

const COLUMN_SLASH_TYPES: BlockType[] = [
  'paragraph',
  'h1',
  'h2',
  'h3',
  'todo',
  'bullet',
  'numbered',
  'quote',
  'callout',
  'toggle',
  'code',
  'math',
  'table',
  'divider',
];

function createEmptyInnerBlock(
  type: BlockType = 'paragraph',
  text = '',
  listStyle?: ListStyleOption
): EditorBlock {
  if (type === 'table') {
    return {
      id: makeId(),
      type: 'table',
      text: '',
      rows: [
        ['Item', 'Value'],
        ['', ''],
      ],
    };
  }
  if (type === 'math') {
    return { id: makeId(), type: 'math', text: text || 'E = mc^2' };
  }
  if (type === 'callout') {
    return { id: makeId(), type: 'callout', calloutKind: 'tip', text };
  }
  if (type === 'toggle' || type === 'toggle_h1' || type === 'toggle_h2' || type === 'toggle_h3') {
    return { id: makeId(), type, open: true, text, childrenText: '' };
  }
  if (type === 'code') {
    return { id: makeId(), type: 'code', language: 'auto', text };
  }
  if (type === 'todo') {
    return { id: makeId(), type: 'todo', checked: false, text };
  }
  if (type === 'bullet' || type === 'numbered') {
    return { id: makeId(), type, text, ...(listStyle ? { listStyle } : {}) };
  }
  return { id: makeId(), type, text };
}

function ColumnsBlock({
  block,
  readOnly,
  safeMode = false,
  fontSize,
  lineHeight,
  textAlign,
  editingBlockKey,
  hasSelection,
  dropTarget,
  onSetEditingBlockKey,
  onFocusParentBlock,
  onSelectionActivity,
  onRequestInlineMath,
  onRegisterInputRef,
  onUpdateColumns,
  onUnwrapColumns,
  onPopOutBlock,
  onRequestUnlockEdit,
  noteMarkdown = '',
  allNotes = [],
  noteId,
  onOpenLinkedNote,
  onSaveCanvasAttachment,
  onExitFullscreenCanvas,
}: ColumnsBlockProps) {
  const otherNotesForColumns = useMemo(
    () =>
      allNotes
        .filter((n) => n.id !== noteId)
        .map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body || n.content || '',
        })),
    [allNotes, noteId]
  );
  const count = (block.columnCount || 2) as 2 | 3 | 4 | 5;
  const widths = useMemo(
    () => normalizeColumnWidths(count, block.columnWidths),
    [count, block.columnWidths]
  );

  const [columnsBlocks, setColumnsBlocks] = useState<EditorBlock[][]>(() =>
    Array.from({ length: count }, (_, idx) =>
      parseMarkdownToBlocks(block.columnTexts?.[idx] ?? '')
    )
  );
  const columnsBlocksRef = useRef<EditorBlock[][]>(columnsBlocks);
  columnsBlocksRef.current = columnsBlocks;

  const lastSyncedTextsRef = useRef<string[]>(
    Array.from({ length: count }, (_, idx) => block.columnTexts?.[idx] ?? '')
  );

  useEffect(() => {
    const incomingTexts = Array.from(
      { length: count },
      (_, idx) => block.columnTexts?.[idx] ?? ''
    );
    const sameLength = lastSyncedTextsRef.current.length === incomingTexts.length;
    const allMatch =
      sameLength &&
      incomingTexts.every((t, idx) => t === lastSyncedTextsRef.current[idx]);
    if (!allMatch) {
      lastSyncedTextsRef.current = incomingTexts;
      setColumnsBlocks(incomingTexts.map((t) => parseMarkdownToBlocks(t)));
    }
  }, [count, block.columnTexts]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const childInputRefs = useRef<
    Record<string, HTMLDivElement | HTMLTextAreaElement | HTMLInputElement | null>
  >({});
  const childRowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const [activeChildSlash, setActiveChildSlash] = useState<{
    colIdx: number;
    childId: string;
    query: string;
    activeIndex: number;
  } | null>(null);
  const [activeChildMenu, setActiveChildMenu] = useState<{
    colIdx: number;
    childId: string;
  } | null>(null);
  const [resizingDividerIdx, setResizingDividerIdx] = useState<number | null>(
    null
  );
  const [liveDragWidths, setLiveDragWidths] = useState<number[] | null>(null);
  const [innerDragState, setInnerDragState] = useState<{
    fromCol: number;
    childId: string;
    targetCol: number | null;
    targetSlot: number | null;
  } | null>(null);

  const activeWidths = liveDragWidths ?? widths;

  useEffect(() => {
    if (!activeChildMenu && !activeChildSlash) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        activeChildMenu &&
        !target?.closest('[data-col-child-menu="true"]')
      ) {
        setActiveChildMenu(null);
      }
      if (
        activeChildSlash &&
        !target?.closest('[data-col-slash-menu="true"], [data-col-slash-trigger="true"]')
      ) {
        setActiveChildSlash(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveChildMenu(null);
        setActiveChildSlash(null);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [activeChildMenu, activeChildSlash]);

  const commitColumns = (
    nextCols: EditorBlock[][],
    extraPatch?: Partial<EditorBlock>
  ) => {
    if (readOnly) return;
    const normalizedCols = nextCols.map((col) =>
      col.length > 0 ? col : [createEmptyInnerBlock('paragraph', '')]
    );
    const nextTexts = normalizedCols.map((col) => serializeBlocksToMarkdown(col));
    lastSyncedTextsRef.current = nextTexts;
    setColumnsBlocks(normalizedCols);
    onUpdateColumns({
      columnCount: normalizedCols.length as 2 | 3 | 4 | 5,
      columnTexts: nextTexts,
      ...(extraPatch ?? {}),
    });
  };

  const focusInnerBlock = (colIdx: number, childId: string) => {
    const key = `${block.id}:col${colIdx}:${childId}`;
    onFocusParentBlock();
    if (!readOnly) {
      onSetEditingBlockKey(key);
    }
    window.requestAnimationFrame(() => {
      const el = childInputRefs.current[childId];
      if (!el) return;
      if (
        el instanceof HTMLDivElement &&
        el.dataset.richBlock === 'true' &&
        !readOnly
      ) {
        el.contentEditable = 'true';
      }
      el.focus();
      if (
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLInputElement
      ) {
        const len = el.value.length;
        el.setSelectionRange(len, len);
      } else {
        const sel = window.getSelection();
        if (sel) {
          const r = document.createRange();
          r.selectNodeContents(el);
          r.collapse(false);
          sel.removeAllRanges();
          sel.addRange(r);
        }
      }
    });
  };

  const updateInnerBlock = (
    colIdx: number,
    childId: string,
    patch: Partial<EditorBlock>
  ) => {
    const nextCols = columnsBlocksRef.current.map((col, idx) =>
      idx === colIdx
        ? col.map((b) => (b.id === childId ? { ...b, ...patch } : b))
        : col
    );
    commitColumns(nextCols);
  };

  const insertInnerBlockAfter = (
    colIdx: number,
    afterIdx: number,
    type: BlockType = 'paragraph',
    openSlash = false,
    listStyle?: ListStyleOption
  ) => {
    if (readOnly) return;
    const fresh = createEmptyInnerBlock(type, '', listStyle);
    const nextCols = columnsBlocksRef.current.map((col, idx) => {
      if (idx !== colIdx) return col;
      const copy = [...col];
      copy.splice(afterIdx + 1, 0, fresh);
      return copy;
    });
    commitColumns(nextCols);
    focusInnerBlock(colIdx, fresh.id);
    if (openSlash) {
      window.requestAnimationFrame(() => {
        setActiveChildSlash({
          colIdx,
          childId: fresh.id,
          query: '',
          activeIndex: 0,
        });
      });
    }
  };

  const deleteInnerBlock = (colIdx: number, childIdx: number) => {
    if (readOnly) return;
    const col = columnsBlocksRef.current[colIdx] || [];
    if (col.length <= 1) {
      const replacement = createEmptyInnerBlock('paragraph', '');
      const nextCols = columnsBlocksRef.current.map((c, idx) =>
        idx === colIdx ? [replacement] : c
      );
      commitColumns(nextCols);
      focusInnerBlock(colIdx, replacement.id);
      return;
    }
    const prevChild = col[Math.max(0, childIdx - 1)];
    const nextCols = columnsBlocksRef.current.map((c, idx) =>
      idx === colIdx ? c.filter((_, i) => i !== childIdx) : c
    );
    commitColumns(nextCols);
    setActiveChildMenu(null);
    if (prevChild) focusInnerBlock(colIdx, prevChild.id);
  };

  const convertInnerBlockType = (
    colIdx: number,
    childId: string,
    nextType: BlockType,
    stripSlash = false
  ) => {
    const nextCols = columnsBlocksRef.current.map((col, idx) => {
      if (idx !== colIdx) return col;
      return col.map((b) => {
        if (b.id !== childId) return b;
        const cleaned = stripSlash
          ? b.text
              .replace(/[\/\\][^\s<]*(<\/span>)?$/i, '$1')
              .replace(/<span style="font-size:\d+px"><\/span>$/i, '')
              .trimEnd()
          : b.text;
        const created = createEmptyInnerBlock(nextType, cleaned);
        return {
          ...created,
          id: b.id,
        };
      });
    });
    commitColumns(nextCols);
    setActiveChildSlash(null);
    setActiveChildMenu(null);
    if (nextType !== 'divider' && nextType !== 'table') {
      focusInnerBlock(colIdx, childId);
    }
  };

  const moveInnerBlockVertical = (
    colIdx: number,
    fromIdx: number,
    delta: -1 | 1
  ) => {
    const col = columnsBlocksRef.current[colIdx] || [];
    const toIdx = fromIdx + delta;
    if (toIdx < 0 || toIdx >= col.length) return;
    const copy = [...col];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    const nextCols = columnsBlocksRef.current.map((c, idx) =>
      idx === colIdx ? copy : c
    );
    commitColumns(nextCols);
    setActiveChildMenu(null);
  };

  const moveInnerBlockToColumn = (
    fromCol: number,
    childId: string,
    toCol: number,
    toSlot?: number
  ) => {
    if (toCol < 0 || toCol >= columnsBlocksRef.current.length) return;
    const srcCol = columnsBlocksRef.current[fromCol] || [];
    const fromIdx = srcCol.findIndex((b) => b.id === childId);
    if (fromIdx < 0) return;
    const moving = srcCol[fromIdx];

    if (fromCol === toCol && typeof toSlot === 'number') {
      const targetIdx = toSlot > fromIdx ? toSlot - 1 : toSlot;
      if (targetIdx === fromIdx) return;
      const copy = [...srcCol];
      copy.splice(fromIdx, 1);
      copy.splice(targetIdx, 0, moving);
      const nextCols = columnsBlocksRef.current.map((c, idx) =>
        idx === fromCol ? copy : c
      );
      commitColumns(nextCols);
      setActiveChildMenu(null);
      return;
    }

    if (fromCol === toCol) return;

    const nextCols = columnsBlocksRef.current.map((col, idx) => {
      if (idx === fromCol) {
        const remaining = col.filter((b) => b.id !== childId);
        return remaining.length > 0
          ? remaining
          : [createEmptyInnerBlock('paragraph', '')];
      }
      if (idx === toCol) {
        const isOnlyEmpty =
          col.length === 1 &&
          col[0].type === 'paragraph' &&
          stripInlineFormatting(col[0].text).trim() === '';
        if (isOnlyEmpty) return [moving];
        const copy = [...col];
        const insertAt =
          typeof toSlot === 'number'
            ? Math.max(0, Math.min(copy.length, toSlot))
            : copy.length;
        copy.splice(insertAt, 0, moving);
        return copy;
      }
      return col;
    });
    commitColumns(nextCols);
    setActiveChildMenu(null);
    focusInnerBlock(toCol, moving.id);
  };

  const popInnerBlockOutToPage = (colIdx: number, childId: string) => {
    const srcCol = columnsBlocksRef.current[colIdx] || [];
    const target = srcCol.find((b) => b.id === childId);
    if (!target) return;
    const extracted = { ...target, id: makeId() };
    const nextCols = columnsBlocksRef.current.map((col, idx) => {
      if (idx !== colIdx) return col;
      const remaining = col.filter((b) => b.id !== childId);
      return remaining.length > 0
        ? remaining
        : [createEmptyInnerBlock('paragraph', '')];
    });
    commitColumns(nextCols);
    setActiveChildMenu(null);
    onPopOutBlock(extracted, 'below');
  };

  const filteredChildSlash = useMemo(() => {
    if (!activeChildSlash) return [];
    const allowed = new Set(COLUMN_SLASH_TYPES);
    const list = SLASH_COMMANDS.filter((c) => allowed.has(c.type));
    const q = activeChildSlash.query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.keywords.some((k) => k.includes(q))
    );
  }, [activeChildSlash]);

  const handleInnerTextChange = (
    colIdx: number,
    child: EditorBlock,
    value: string
  ) => {
    if (readOnly) return;
    const plain = stripInlineFormatting(value);
    if (child.type === 'paragraph') {
      if (plain === '# ') return updateInnerBlock(colIdx, child.id, { type: 'h1', text: '' });
      if (plain === '## ') return updateInnerBlock(colIdx, child.id, { type: 'h2', text: '' });
      if (plain === '### ') return updateInnerBlock(colIdx, child.id, { type: 'h3', text: '' });
      if (plain === '#### ') return updateInnerBlock(colIdx, child.id, { type: 'h4', text: '' });
      if (plain === '- ' || plain === '* ')
        return updateInnerBlock(colIdx, child.id, { type: 'bullet', text: '' });
      if (plain === '1. ')
        return updateInnerBlock(colIdx, child.id, { type: 'numbered', text: '' });
      if (plain === '[] ' || plain === '- [ ] ')
        return updateInnerBlock(colIdx, child.id, {
          type: 'todo',
          checked: false,
          text: '',
        });
      if (plain === '> ')
        return updateInnerBlock(colIdx, child.id, { type: 'quote', text: '' });
      if (plain === '---') {
        const col = columnsBlocksRef.current[colIdx] || [];
        const cIdx = col.findIndex((b) => b.id === child.id);
        const freshAfter = createEmptyInnerBlock('paragraph', '');
        const nextCols = columnsBlocksRef.current.map((c, idx) => {
          if (idx !== colIdx) return c;
          const copy = c.map((b) =>
            b.id === child.id
              ? { ...b, type: 'divider' as BlockType, text: '' }
              : b
          );
          copy.splice(cIdx + 1, 0, freshAfter);
          return copy;
        });
        commitColumns(nextCols);
        focusInnerBlock(colIdx, freshAfter.id);
        return;
      }
      if (plain === '```') {
        return updateInnerBlock(colIdx, child.id, {
          type: 'code',
          language: 'auto',
          text: '',
        });
      }
      if (plain === '$$') {
        return updateInnerBlock(colIdx, child.id, { type: 'math', text: '' });
      }
    }

    updateInnerBlock(colIdx, child.id, { text: value });
    const slashMatch = /(?:^|\s)[\/\\]([a-z0-9_-]*)$/i.exec(plain);
    if (slashMatch && child.type !== 'code' && child.type !== 'math') {
      setActiveChildSlash({
        colIdx,
        childId: child.id,
        query: slashMatch[1] || '',
        activeIndex: 0,
      });
    } else if (activeChildSlash?.childId === child.id) {
      setActiveChildSlash(null);
    }
  };

  const handleInnerKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement>,
    colIdx: number,
    child: EditorBlock,
    childIdx: number
  ) => {
    if (readOnly) return;

    if (activeChildSlash && activeChildSlash.childId === child.id) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveChildSlash((s) =>
          s
            ? {
                ...s,
                activeIndex:
                  filteredChildSlash.length > 0
                    ? (s.activeIndex + 1) % filteredChildSlash.length
                    : 0,
              }
            : null
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveChildSlash((s) =>
          s
            ? {
                ...s,
                activeIndex:
                  filteredChildSlash.length > 0
                    ? (s.activeIndex - 1 + filteredChildSlash.length) %
                      filteredChildSlash.length
                    : 0,
              }
            : null
        );
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = filteredChildSlash[activeChildSlash.activeIndex];
        if (chosen) {
          convertInnerBlockType(colIdx, child.id, chosen.type, true);
        } else {
          setActiveChildSlash(null);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setActiveChildSlash(null);
        return;
      }
    }

    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      child.type !== 'code' &&
      child.type !== 'math'
    ) {
      e.preventDefault();
      e.stopPropagation();
      const plainText = stripInlineFormatting(child.text);
      if (
        (child.type === 'bullet' ||
          child.type === 'numbered' ||
          child.type === 'todo') &&
        plainText.trim() === ''
      ) {
        updateInnerBlock(colIdx, child.id, {
          type: 'paragraph',
          checked: false,
        });
        return;
      }
      const nextType: BlockType =
        child.type === 'bullet' ||
        child.type === 'numbered' ||
        child.type === 'todo'
          ? child.type
          : 'paragraph';
      insertInnerBlockAfter(
        colIdx,
        childIdx,
        nextType,
        false,
        nextType === 'bullet' || nextType === 'numbered'
          ? child.listStyle
          : undefined
      );
      return;
    }

    const plainText = stripInlineFormatting(child.text);
    if (e.key === 'Backspace' && plainText === '') {
      const col = columnsBlocksRef.current[colIdx] || [];
      if (child.type !== 'paragraph') {
        e.preventDefault();
        e.stopPropagation();
        updateInnerBlock(colIdx, child.id, {
          type: 'paragraph',
          checked: false,
        });
        return;
      }
      if (col.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        deleteInnerBlock(colIdx, childIdx);
      }
    }
  };

  // Draggable vertical divider handle between colIdx and colIdx + 1
  const startDividerResize = (
    e: React.PointerEvent<HTMLDivElement>,
    dividerIdx: number
  ) => {
    if (readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    const containerEl = containerRef.current;
    if (!containerEl) return;
    const containerWidth = containerEl.getBoundingClientRect().width;
    if (containerWidth <= 60) return;

    const startX = e.clientX;
    const startWidths = [...widths];
    const minPct = count >= 5 ? 12 : 14;
    let latestWidths = [...startWidths];
    setResizingDividerIdx(dividerIdx);
    setLiveDragWidths(startWidths);
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = 'col-resize';

    const onMove = (ev: PointerEvent) => {
      const deltaPct = ((ev.clientX - startX) / containerWidth) * 100;
      const combined = startWidths[dividerIdx] + startWidths[dividerIdx + 1];
      let nextLeft = startWidths[dividerIdx] + deltaPct;
      nextLeft = Math.max(minPct, Math.min(combined - minPct, nextLeft));
      nextLeft = Math.round(nextLeft * 10) / 10;
      const nextRight = Math.round((combined - nextLeft) * 10) / 10;
      const updated = [...startWidths];
      updated[dividerIdx] = nextLeft;
      updated[dividerIdx + 1] = nextRight;
      latestWidths = updated;
      setLiveDragWidths(updated);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.body.style.cursor = prevCursor;
      setResizingDividerIdx(null);
      setLiveDragWidths(null);
      onUpdateColumns({ columnWidths: latestWidths });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Drag an inner block across or within columns
  const startInnerBlockDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    fromCol: number,
    childId: string
  ) => {
    if (readOnly) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    let armed = false;
    let latestTargetCol: number | null = null;
    let latestTargetSlot: number | null = null;

    const computeInnerDrop = (cx: number, cy: number) => {
      const host = containerRef.current;
      if (!host) return;
      const panes = Array.from(
        host.querySelectorAll<HTMLElement>('[data-col-pane-idx]')
      );
      for (const pane of panes) {
        const r = pane.getBoundingClientRect();
        if (cx >= r.left - 8 && cx <= r.right + 8 && cy >= r.top - 12 && cy <= r.bottom + 24) {
          const cIdx = Number(pane.dataset.colPaneIdx);
          if (!Number.isFinite(cIdx)) continue;
          const colList = columnsBlocksRef.current[cIdx] || [];
          let slot = colList.length;
          for (let i = 0; i < colList.length; i++) {
            const row = childRowRefs.current[colList[i].id];
            if (!row) continue;
            const rr = row.getBoundingClientRect();
            if (cy < (rr.top + rr.bottom) / 2) {
              slot = i;
              break;
            }
          }
          latestTargetCol = cIdx;
          latestTargetSlot = slot;
          setInnerDragState({
            fromCol,
            childId,
            targetCol: cIdx,
            targetSlot: slot,
          });
          return;
        }
      }
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!armed) {
        if (dist < 6) return;
        armed = true;
      }
      if (ev.cancelable) ev.preventDefault();
      computeInnerDrop(ev.clientX, ev.clientY);
    };

    const onEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      if (armed && latestTargetCol !== null) {
        moveInnerBlockToColumn(
          fromCol,
          childId,
          latestTargetCol,
          latestTargetSlot ?? undefined
        );
      }
      setInnerDragState(null);
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const handleAddColumn = () => {
    if (readOnly || count >= 5) return;
    const nextCount = (count + 1) as 2 | 3 | 4 | 5;
    const nextCols = [
      ...columnsBlocksRef.current,
      [createEmptyInnerBlock('paragraph', '')],
    ];
    commitColumns(nextCols, {
      columnCount: nextCount,
      columnWidths: normalizeColumnWidths(nextCount),
    });
  };

  const handleRemoveLastColumn = () => {
    if (readOnly || count <= 2) return;
    const cols = columnsBlocksRef.current;
    const lastCol = cols[cols.length - 1] || [];
    const lastHasContent = lastCol.some(
      (b) => stripInlineFormatting(b.text).trim() !== '' || b.type !== 'paragraph'
    );
    const nextCount = (count - 1) as 2 | 3 | 4 | 5;
    const trimmed = cols.slice(0, nextCount);
    if (lastHasContent) {
      // Preserve blocks by appending non-empty trailing column blocks to previous column
      const prevIdx = trimmed.length - 1;
      const prevOnlyEmpty =
        trimmed[prevIdx].length === 1 &&
        trimmed[prevIdx][0].type === 'paragraph' &&
        stripInlineFormatting(trimmed[prevIdx][0].text).trim() === '';
      trimmed[prevIdx] = prevOnlyEmpty
        ? lastCol
        : [...trimmed[prevIdx], ...lastCol];
    }
    commitColumns(trimmed, {
      columnCount: nextCount,
      columnWidths: normalizeColumnWidths(nextCount),
    });
  };

  const handleEqualizeWidths = () => {
    if (readOnly) return;
    onUpdateColumns({ columnWidths: normalizeColumnWidths(count) });
  };

  const handleUnwrap = () => {
    if (readOnly) return;
    const flattened: EditorBlock[] = [];
    for (const col of columnsBlocksRef.current) {
      for (const item of col) {
        if (
          item.type === 'paragraph' &&
          stripInlineFormatting(item.text).trim() === '' &&
          flattened.length > 0
        ) {
          continue;
        }
        flattened.push({ ...item, id: makeId() });
      }
    }
    onUnwrapColumns(
      flattened.length > 0
        ? flattened
        : [createEmptyInnerBlock('paragraph', '')]
    );
  };

  const isUneven = !areColumnWidthsEqual(widths);

  return (
    <div
      ref={containerRef}
      className="group/cols relative my-1 py-0.5 transition-colors"
    >
      {/* Subtle hover/focus micro-bar (zero chrome at rest) */}
      {!readOnly && (
        <div
          className={`mb-1 flex items-center justify-end gap-0.5 transition-opacity duration-150 ${
            resizingDividerIdx !== null || activeChildMenu || activeChildSlash
              ? 'opacity-100'
              : 'opacity-0 group-hover/cols:opacity-100 group-focus-within/cols:opacity-100'
          }`}
        >
          <div className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-700/80 shadow-xs text-[10.5px]">
            <span className="px-1.5 font-medium text-slate-400 dark:text-slate-500 inline-flex items-center gap-1 select-none tabular-nums">
              <Columns2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              {count} cols
            </span>
            {count < 5 && (
              <button
                type="button"
                title="Add column (max 5)"
                onClick={handleAddColumn}
                className="h-5 px-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium inline-flex items-center gap-0.5 transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>Col</span>
              </button>
            )}
            {count > 2 && (
              <button
                type="button"
                title="Remove last column (preserves blocks)"
                onClick={handleRemoveLastColumn}
                className="h-5 px-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium inline-flex items-center gap-0.5 transition-colors"
              >
                <Minus className="w-3 h-3" />
                <span>Col</span>
              </button>
            )}
            {isUneven && (
              <button
                type="button"
                title="Equalize column widths (or double-click divider)"
                onClick={handleEqualizeWidths}
                className="h-5 px-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium inline-flex items-center gap-0.5 transition-colors"
              >
                <Equal className="w-3 h-3" />
                <span>Equalize</span>
              </button>
            )}
            <button
              type="button"
              title="Ungroup columns back into single-column blocks"
              onClick={handleUnwrap}
              className="h-5 px-1.5 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 font-medium inline-flex items-center gap-0.5 transition-colors"
            >
              <CornerLeftUp className="w-3 h-3" />
              <span>Unwrap</span>
            </button>
          </div>
        </div>
      )}

      {/* Columns flex row (stacks cleanly on mobile < 640px, proportional widths on sm:+) */}
      <div className="flex flex-col sm:flex-row items-stretch gap-2 sm:gap-0">
        {Array.from({ length: count }).map((_, colIdx) => {
          const colList = columnsBlocks[colIdx] || [
            createEmptyInnerBlock('paragraph', ''),
          ];
          const colWeight = activeWidths[colIdx] ?? 100 / count;
          const isExternalDropIntoCol =
            dropTarget?.blockId === block.id &&
            dropTarget.action === 'into-col' &&
            dropTarget.colIdx === colIdx;
          let colNumCounter = 0;

          return (
            <Fragment key={colIdx}>
              <div
                data-col-pane-block={block.id}
                data-col-pane-idx={colIdx}
                style={{ '--col-w': colWeight } as React.CSSProperties}
                className={`group/col relative w-full sm:w-auto sm:[flex:var(--col-w)_1_0%] min-w-0 rounded-lg px-1 py-0.5 transition-colors ${
                  isExternalDropIntoCol
                    ? 'bg-emerald-50/60 dark:bg-emerald-950/30 ring-2 ring-emerald-500/75'
                    : 'hover:bg-slate-50/45 dark:hover:bg-slate-900/35 focus-within:bg-slate-50/35 dark:focus-within:bg-slate-900/25'
                }`}
              >
                <div className="space-y-1">
                  {colList.map((child, childIdx) => {
                    if (child.type === 'numbered') {
                      colNumCounter += 1;
                    } else {
                      colNumCounter = 0;
                    }
                    const childNum = colNumCounter;
                    const childEditKey = `${block.id}:col${colIdx}:${child.id}`;
                    const isChildEditable =
                      !hasSelection && editingBlockKey === childEditKey;
                    const isMenuHere =
                      !readOnly &&
                      activeChildMenu?.colIdx === colIdx &&
                      activeChildMenu.childId === child.id;
                    const isSlashHere =
                      !readOnly &&
                      activeChildSlash?.colIdx === colIdx &&
                      activeChildSlash.childId === child.id;
                    const isChildEmpty =
                      child.type !== 'divider' &&
                      child.type !== 'table' &&
                      child.type !== 'code' &&
                      child.type !== 'math' &&
                      stripInlineFormatting(child.text).trim() === '';

                    const showInnerDropTop =
                      innerDragState &&
                      innerDragState.targetCol === colIdx &&
                      innerDragState.targetSlot === childIdx &&
                      innerDragState.childId !== child.id;
                    const showInnerDropBottom =
                      innerDragState &&
                      innerDragState.targetCol === colIdx &&
                      childIdx === colList.length - 1 &&
                      innerDragState.targetSlot === colList.length &&
                      innerDragState.childId !== child.id;

                    return (
                      <div
                        key={child.id}
                        ref={(el) => {
                          childRowRefs.current[child.id] = el;
                        }}
                        className={`group/citem relative flex items-start gap-1 rounded-md px-0.5 ${
                          innerDragState?.childId === child.id
                            ? 'opacity-50'
                            : ''
                        }`}
                      >
                        {showInnerDropTop && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute -top-0.5 left-4 right-0 h-[2.5px] rounded-full bg-emerald-500 z-20"
                          />
                        )}
                        {showInnerDropBottom && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute -bottom-0.5 left-4 right-0 h-[2.5px] rounded-full bg-emerald-500 z-20"
                          />
                        )}

                        {!readOnly && (
                          <div
                            className={`w-4.5 pt-0.5 flex items-center justify-center shrink-0 transition-opacity ${
                              isMenuHere || isSlashHere
                                ? 'opacity-100'
                                : 'opacity-0 group-hover/citem:opacity-100 group-focus-within/col:opacity-60 hover:!opacity-100'
                            }`}
                          >
                            {isChildEmpty ? (
                              <button
                                type="button"
                                data-col-slash-trigger="true"
                                title="Insert block (/)"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  if (isSlashHere) {
                                    setActiveChildSlash(null);
                                  } else {
                                    focusInnerBlock(colIdx, child.id);
                                    setActiveChildSlash({
                                      colIdx,
                                      childId: child.id,
                                      query: '',
                                      activeIndex: 0,
                                    });
                                  }
                                }}
                                className="w-4.5 h-4.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            ) : (
                              <div className="relative" data-col-child-menu="true">
                                <button
                                  type="button"
                                  style={{ touchAction: 'none' }}
                                  title="Click for options · Drag to move"
                                  onPointerDown={(e) =>
                                    startInnerBlockDrag(e, colIdx, child.id)
                                  }
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveChildMenu((cur) =>
                                      cur?.childId === child.id
                                        ? null
                                        : { colIdx, childId: child.id }
                                    );
                                  }}
                                  className="w-4.5 h-4.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center cursor-grab active:cursor-grabbing"
                                >
                                  <GripVertical className="w-3 h-3 pointer-events-none" />
                                </button>

                                {isMenuHere && (
                                  <div
                                    data-col-child-menu="true"
                                    className="absolute left-0 top-full mt-1 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-1.5 z-50 text-xs space-y-1"
                                  >
                                    <div className="grid grid-cols-2 gap-0.5">
                                      <button
                                        type="button"
                                        disabled={childIdx === 0}
                                        onClick={() =>
                                          moveInnerBlockVertical(
                                            colIdx,
                                            childIdx,
                                            -1
                                          )
                                        }
                                        className="px-1.5 py-1 rounded-md text-left flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                                      >
                                        <ArrowUp className="w-3 h-3" />
                                        <span>Up</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={childIdx === colList.length - 1}
                                        onClick={() =>
                                          moveInnerBlockVertical(
                                            colIdx,
                                            childIdx,
                                            1
                                          )
                                        }
                                        className="px-1.5 py-1 rounded-md text-left flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                                      >
                                        <ArrowDown className="w-3 h-3" />
                                        <span>Down</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={colIdx === 0}
                                        onClick={() =>
                                          moveInnerBlockToColumn(
                                            colIdx,
                                            child.id,
                                            colIdx - 1
                                          )
                                        }
                                        className="px-1.5 py-1 rounded-md text-left flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                                      >
                                        <ArrowLeft className="w-3 h-3" />
                                        <span>Col ←</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={colIdx === count - 1}
                                        onClick={() =>
                                          moveInnerBlockToColumn(
                                            colIdx,
                                            child.id,
                                            colIdx + 1
                                          )
                                        }
                                        className="px-1.5 py-1 rounded-md text-left flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                                      >
                                        <ArrowRight className="w-3 h-3" />
                                        <span>Col →</span>
                                      </button>
                                    </div>
                                    <div className="border-t border-slate-100 dark:border-slate-800 pt-1 grid grid-cols-3 gap-0.5 text-[10.5px]">
                                      {(
                                        [
                                          ['paragraph', 'Text'],
                                          ['h2', 'H2'],
                                          ['h3', 'H3'],
                                          ['todo', 'To-do'],
                                          ['bullet', 'Bullet'],
                                          ['quote', 'Quote'],
                                        ] as [BlockType, string][]
                                      ).map(([t, lbl]) => (
                                        <button
                                          key={t}
                                          type="button"
                                          onClick={() =>
                                            convertInnerBlockType(
                                              colIdx,
                                              child.id,
                                              t,
                                              false
                                            )
                                          }
                                          className={`px-1 py-0.5 rounded text-center truncate ${
                                            child.type === t
                                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold'
                                              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                                          }`}
                                        >
                                          {lbl}
                                        </button>
                                      ))}
                                    </div>
                                    <div className="border-t border-slate-100 dark:border-slate-800 pt-1 space-y-0.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          popInnerBlockOutToPage(colIdx, child.id)
                                        }
                                        className="w-full px-1.5 py-1 rounded-md text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                      >
                                        <CornerLeftUp className="w-3 h-3 text-sky-600" />
                                        <span>Move out to page</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const copy = { ...child, id: makeId() };
                                          const nextCols =
                                            columnsBlocksRef.current.map(
                                              (c, i) => {
                                                if (i !== colIdx) return c;
                                                const arr = [...c];
                                                arr.splice(childIdx + 1, 0, copy);
                                                return arr;
                                              }
                                            );
                                          commitColumns(nextCols);
                                          setActiveChildMenu(null);
                                        }}
                                        className="w-full px-1.5 py-1 rounded-md text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                      >
                                        <Copy className="w-3 h-3 text-slate-400" />
                                        <span>Duplicate</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          deleteInnerBlock(colIdx, childIdx)
                                        }
                                        className="w-full px-1.5 py-1 rounded-md text-left flex items-center gap-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span>Delete</span>
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex-1 min-w-0 relative">
                          {child.type === 'divider' ? (
                            <div className="py-2.5">
                              <hr className="border-slate-200 dark:border-slate-800" />
                            </div>
                          ) : child.type === 'code' ? (
                            <Suspense fallback={BlockLoadingFallback}>
                              <CodeBlock
                                code={child.text}
                                language={child.language || 'auto'}
                                readOnly={readOnly}
                                fontSize={fontSize}
                                lineHeight={lineHeight}
                                textareaRef={(el) => {
                                  childInputRefs.current[child.id] = el;
                                }}
                                onFocus={() => onFocusParentBlock()}
                                onChangeCode={(nextCode) =>
                                  updateInnerBlock(colIdx, child.id, {
                                    text: nextCode,
                                  })
                                }
                                onChangeLanguage={(nextLang) =>
                                  updateInnerBlock(colIdx, child.id, {
                                    language: nextLang,
                                  })
                                }
                                onExitBelow={() =>
                                  insertInnerBlockAfter(
                                    colIdx,
                                    childIdx,
                                    'paragraph',
                                    false
                                  )
                                }
                              />
                            </Suspense>
                          ) : child.type === 'math' ? (
                            <Suspense fallback={BlockLoadingFallback}>
                              <LatexBlock
                                value={child.text}
                                readOnly={readOnly}
                                compact
                                textareaRef={(el) => {
                                  childInputRefs.current[child.id] = el;
                                }}
                                onFocus={() => onFocusParentBlock()}
                                onChangeValue={(nextVal) =>
                                  updateInnerBlock(colIdx, child.id, {
                                    text: nextVal,
                                  })
                                }
                                onExitBelow={() =>
                                  insertInnerBlockAfter(
                                    colIdx,
                                    childIdx,
                                    'paragraph',
                                    false
                                  )
                                }
                              />
                            </Suspense>
                          ) : child.type === 'table' ? (
                            <Suspense fallback={BlockLoadingFallback}>
                              <TableSheetBlock
                                rows={
                                  child.rows && child.rows.length > 0
                                    ? child.rows
                                    : DEFAULT_COL_TABLE_ROWS
                                }
                                meta={child.tableMeta}
                                readOnly={readOnly}
                                onChange={(nextRows, nextMeta) =>
                                  updateInnerBlock(colIdx, child.id, {
                                    rows: nextRows,
                                    tableMeta: nextMeta,
                                  })
                                }
                              />
                            </Suspense>
                          ) : child.type === 'callout' ? (
                            <div className="my-0.5 p-2 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 flex items-start gap-2">
                              <button
                                type="button"
                                disabled={readOnly}
                                onClick={() => {
                                  const nextKind =
                                    child.calloutKind === 'tip'
                                      ? 'info'
                                      : child.calloutKind === 'info'
                                        ? 'warn'
                                        : 'tip';
                                  updateInnerBlock(colIdx, child.id, {
                                    calloutKind: nextKind,
                                  });
                                }}
                                className="mt-0.5 shrink-0"
                              >
                                {child.calloutKind === 'warn' ? (
                                  <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                                ) : child.calloutKind === 'info' ? (
                                  <Info className="w-3.5 h-3.5 text-sky-500" />
                                ) : (
                                  <Lightbulb className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                )}
                              </button>
                              <RichTextBlock
                                readOnly={readOnly}
                                isEditable={isChildEditable}
                                onRequestEdit={() => {
                                  onFocusParentBlock();
                                  onSetEditingBlockKey(childEditKey);
                                }}
                                blockRef={(el) => {
                                  childInputRefs.current[child.id] = el;
                                  if (colIdx === 0 && childIdx === 0) {
                                    onRegisterInputRef(`${block.id}:col0`, el);
                                  }
                                }}
                                value={child.text}
                                onFocus={() => onFocusParentBlock()}
                                onSelectionActivity={onSelectionActivity}
                                onRequestInlineMath={onRequestInlineMath}
                                onChangeValue={(val) =>
                                  handleInnerTextChange(colIdx, child, val)
                                }
                                onKeyDown={(e) =>
                                  handleInnerKeyDown(e, colIdx, child, childIdx)
                                }
                                placeholder="Callout…"
                                style={{
                                  fontSize: `${fontSize}px`,
                                  lineHeight,
                                  textAlign,
                                }}
                                className="flex-1 bg-transparent border-none text-slate-800 dark:text-slate-200"
                              />
                            </div>
                          ) : safeMode && HEAVY_BLOCK_TYPES.has(child.type) ? (
                            <SafeModeBlockPlaceholder block={child} />
                          ) : child.type === 'expense' ? (
                            <BlockErrorBoundary
                              label="Expense Checklist"
                              rawText={getBlockRawTextForFallback(child)}
                            >
                              <Suspense fallback={BlockLoadingFallback}>
                                <ExpenseChecklistBlock
                                  currency={child.expenseCurrency || '₹'}
                                  rows={child.expenseRows || []}
                                  readOnly={readOnly}
                                  onChange={(nextCurrency, nextRows) =>
                                    updateInnerBlock(colIdx, child.id, {
                                      expenseCurrency: nextCurrency,
                                      expenseRows: nextRows,
                                    })
                                  }
                                />
                              </Suspense>
                            </BlockErrorBoundary>
                          ) : child.type === 'sketch' ? (
                            <BlockErrorBoundary
                              label="Jeevan Draw"
                              rawText={getBlockRawTextForFallback(child)}
                              onResetBlock={
                                readOnly
                                  ? undefined
                                  : () =>
                                      updateInnerBlock(colIdx, child.id, {
                                        type: 'canvas',
                                        text: JSON.stringify(
                                          createDefaultExcaliselfCanvasPayload('paint')
                                        ),
                                        strokes: undefined,
                                      })
                              }
                            >
                              <Suspense fallback={BlockLoadingFallback}>
                                <CanvasBlock
                                  rawPayload={wrapExcaliScenePayload(
                                    convertSketchStrokesToExcaliScene(
                                      child.strokes || []
                                    )
                                  )}
                                  availableNotes={otherNotesForColumns}
                                  readOnly={readOnly}
                                  onRequestUnlockEdit={onRequestUnlockEdit}
                                  onSaveAttachment={onSaveCanvasAttachment}
                                  onExitFullscreen={onExitFullscreenCanvas}
                                  onChangePayload={(nextJson) =>
                                    updateInnerBlock(colIdx, child.id, {
                                      type: 'canvas',
                                      text: nextJson,
                                      strokes: undefined,
                                    })
                                  }
                                  onOpenNote={(targetId) =>
                                    onOpenLinkedNote?.(targetId)
                                  }
                                />
                              </Suspense>
                            </BlockErrorBoundary>
                          ) : child.type === 'voice' ? (
                            <BlockErrorBoundary
                              label="Voice Memo"
                              rawText={getBlockRawTextForFallback(child)}
                            >
                              <Suspense fallback={BlockLoadingFallback}>
                                <VoiceMemoBlock
                                  label={child.text || 'Voice Memo'}
                                  audioDataUrl={child.audioDataUrl}
                                  durationSec={child.audioDurationSec}
                                  readOnly={readOnly}
                                  onSaveAudio={({
                                    label,
                                    audioDataUrl,
                                    durationSec,
                                  }) =>
                                    updateInnerBlock(colIdx, child.id, {
                                      text: label,
                                      audioDataUrl,
                                      audioDurationSec: durationSec,
                                    })
                                  }
                                />
                              </Suspense>
                            </BlockErrorBoundary>
                          ) : child.type === 'video' ? (
                            <BlockErrorBoundary
                              label="Embedded Video"
                              rawText={getBlockRawTextForFallback(child)}
                              onResetBlock={
                                readOnly
                                  ? undefined
                                  : () =>
                                      updateInnerBlock(colIdx, child.id, {
                                        text: '',
                                      })
                              }
                            >
                              <Suspense fallback={BlockLoadingFallback}>
                                <VideoEmbedBlock
                                  rawText={child.text}
                                  readOnly={readOnly}
                                  onFocus={() => onFocusParentBlock()}
                                  onChangeRawText={(nextRaw) =>
                                    updateInnerBlock(colIdx, child.id, {
                                      text: nextRaw,
                                    })
                                  }
                                />
                              </Suspense>
                            </BlockErrorBoundary>
                          ) : child.type === 'mindmap' ? (
                            <BlockErrorBoundary
                              label="Jeevan Draw · Mind Map"
                              rawText={getBlockRawTextForFallback(child)}
                              onResetBlock={
                                readOnly
                                  ? undefined
                                  : () =>
                                      updateInnerBlock(colIdx, child.id, {
                                        type: 'canvas',
                                        text: JSON.stringify(
                                          createDefaultExcaliselfCanvasPayload('mindmap')
                                        ),
                                      })
                              }
                            >
                              <Suspense fallback={BlockLoadingFallback}>
                                <CanvasBlock
                                  rawPayload={wrapExcaliScenePayload(
                                    convertMindMapPayloadToExcaliScene(child.text)
                                  )}
                                  availableNotes={otherNotesForColumns}
                                  readOnly={readOnly}
                                  onRequestUnlockEdit={onRequestUnlockEdit}
                                  onSaveAttachment={onSaveCanvasAttachment}
                                  onExitFullscreen={onExitFullscreenCanvas}
                                  onChangePayload={(nextJson) =>
                                    updateInnerBlock(colIdx, child.id, {
                                      type: 'canvas',
                                      text: nextJson,
                                    })
                                  }
                                  onOpenNote={(targetId) =>
                                    onOpenLinkedNote?.(targetId)
                                  }
                                />
                              </Suspense>
                            </BlockErrorBoundary>
                          ) : child.type === 'network' ? (
                            <BlockErrorBoundary
                              label="Jeevan Draw · Network"
                              rawText={getBlockRawTextForFallback(child)}
                              onResetBlock={
                                readOnly
                                  ? undefined
                                  : () =>
                                      updateInnerBlock(colIdx, child.id, {
                                        type: 'canvas',
                                        text: JSON.stringify(
                                          createDefaultExcaliselfCanvasPayload('network')
                                        ),
                                      })
                              }
                            >
                              <Suspense fallback={BlockLoadingFallback}>
                                <CanvasBlock
                                  rawPayload={wrapExcaliScenePayload(
                                    convertNetworkPayloadToExcaliScene(child.text)
                                  )}
                                  availableNotes={otherNotesForColumns}
                                  readOnly={readOnly}
                                  onRequestUnlockEdit={onRequestUnlockEdit}
                                  onSaveAttachment={onSaveCanvasAttachment}
                                  onExitFullscreen={onExitFullscreenCanvas}
                                  onChangePayload={(nextJson) =>
                                    updateInnerBlock(colIdx, child.id, {
                                      type: 'canvas',
                                      text: nextJson,
                                    })
                                  }
                                  onOpenNote={(targetId) =>
                                    onOpenLinkedNote?.(targetId)
                                  }
                                />
                              </Suspense>
                            </BlockErrorBoundary>
                          ) : child.type === 'bookmark' ? (
                            <Suspense fallback={BlockLoadingFallback}>
                              <BookmarkCardBlock
                                rawPayload={child.text}
                                readOnly={readOnly}
                                onChangePayload={(next) =>
                                  updateInnerBlock(colIdx, child.id, {
                                    text: next,
                                  })
                                }
                              />
                            </Suspense>
                          ) : child.type === 'embed' ? (
                            <Suspense fallback={BlockLoadingFallback}>
                              <UniversalEmbedBlock
                                rawPayload={child.text}
                                readOnly={readOnly}
                                onChangePayload={(next) =>
                                  updateInnerBlock(colIdx, child.id, {
                                    text: next,
                                  })
                                }
                              />
                            </Suspense>
                          ) : child.type === 'mermaid' ? (
                            <BlockErrorBoundary
                              label="Jeevan Draw · Flowchart"
                              rawText={getBlockRawTextForFallback(child)}
                              onResetBlock={
                                readOnly
                                  ? undefined
                                  : () =>
                                      updateInnerBlock(colIdx, child.id, {
                                        type: 'canvas',
                                        text: JSON.stringify(
                                          createDefaultExcaliselfCanvasPayload('flowchart')
                                        ),
                                      })
                              }
                            >
                              <Suspense fallback={BlockLoadingFallback}>
                                <CanvasBlock
                                  rawPayload={wrapExcaliScenePayload(
                                    convertMermaidBlockToExcaliScene(child.text)
                                  )}
                                  availableNotes={otherNotesForColumns}
                                  readOnly={readOnly}
                                  onRequestUnlockEdit={onRequestUnlockEdit}
                                  onSaveAttachment={onSaveCanvasAttachment}
                                  onExitFullscreen={onExitFullscreenCanvas}
                                  onChangePayload={(nextJson) =>
                                    updateInnerBlock(colIdx, child.id, {
                                      type: 'canvas',
                                      text: nextJson,
                                    })
                                  }
                                  onOpenNote={(targetId) =>
                                    onOpenLinkedNote?.(targetId)
                                  }
                                />
                              </Suspense>
                            </BlockErrorBoundary>
                          ) : child.type === 'chart' ? (
                            <BlockErrorBoundary
                              label="Jeevan Draw · Chart"
                              rawText={getBlockRawTextForFallback(child)}
                              onResetBlock={
                                readOnly
                                  ? undefined
                                  : () =>
                                      updateInnerBlock(colIdx, child.id, {
                                        type: 'canvas',
                                        text: JSON.stringify(
                                          createDefaultExcaliselfCanvasPayload('chart')
                                        ),
                                      })
                              }
                            >
                              <Suspense fallback={BlockLoadingFallback}>
                                <CanvasBlock
                                  rawPayload={wrapExcaliScenePayload(
                                    convertChartPayloadToExcaliScene(child.text)
                                  )}
                                  availableNotes={otherNotesForColumns}
                                  readOnly={readOnly}
                                  onRequestUnlockEdit={onRequestUnlockEdit}
                                  onSaveAttachment={onSaveCanvasAttachment}
                                  onExitFullscreen={onExitFullscreenCanvas}
                                  onChangePayload={(nextJson) =>
                                    updateInnerBlock(colIdx, child.id, {
                                      type: 'canvas',
                                      text: nextJson,
                                    })
                                  }
                                  onOpenNote={(targetId) =>
                                    onOpenLinkedNote?.(targetId)
                                  }
                                />
                              </Suspense>
                            </BlockErrorBoundary>
                          ) : child.type === 'include' ? (
                            <Suspense fallback={BlockLoadingFallback}>
                              <NoteTransclusionBlock
                                rawPayload={child.text}
                                availableNotes={otherNotesForColumns}
                                readOnly={readOnly}
                                onChangePayload={(next) =>
                                  updateInnerBlock(colIdx, child.id, {
                                    text: next,
                                  })
                                }
                                onOpenNote={(targetId, heading) => {
                                  onOpenLinkedNote?.(
                                    heading ? `${targetId}#${heading}` : targetId
                                  );
                                }}
                              />
                            </Suspense>
                          ) : child.type === 'tabs' ? (
                            <BlockErrorBoundary
                              label="Tabs Container"
                              rawText={getBlockRawTextForFallback(child)}
                              onResetBlock={
                                readOnly
                                  ? undefined
                                  : () =>
                                      updateInnerBlock(colIdx, child.id, {
                                        text: JSON.stringify(
                                          createDefaultTabsPayload()
                                        ),
                                      })
                              }
                            >
                              <Suspense fallback={BlockLoadingFallback}>
                                <TabsBlock
                                  rawPayload={child.text}
                                  readOnly={readOnly}
                                  onChangePayload={(nextJson) =>
                                    updateInnerBlock(colIdx, child.id, {
                                      text: nextJson,
                                    })
                                  }
                                />
                              </Suspense>
                            </BlockErrorBoundary>
                          ) : child.type === 'canvas' ? (
                            <BlockErrorBoundary
                              label="Infinite Spatial Canvas"
                              rawText={getBlockRawTextForFallback(child)}
                              onResetBlock={
                                readOnly
                                  ? undefined
                                  : () =>
                                      updateInnerBlock(colIdx, child.id, {
                                        text: JSON.stringify(
                                          createDefaultCanvasPayload()
                                        ),
                                      })
                              }
                            >
                              <Suspense fallback={BlockLoadingFallback}>
                                <CanvasBlock
                                  rawPayload={child.text}
                                  availableNotes={otherNotesForColumns}
                                  readOnly={readOnly}
                                  onRequestUnlockEdit={onRequestUnlockEdit}
                                  onSaveAttachment={onSaveCanvasAttachment}
                                  onExitFullscreen={onExitFullscreenCanvas}
                                  onChangePayload={(nextJson) =>
                                    updateInnerBlock(colIdx, child.id, {
                                      text: nextJson,
                                    })
                                  }
                                  onOpenNote={(targetId) =>
                                    onOpenLinkedNote?.(targetId)
                                  }
                                />
                              </Suspense>
                            </BlockErrorBoundary>
                          ) : child.type === 'pdf' ? (
                            <Suspense fallback={BlockLoadingFallback}>
                              <PdfExternalBlock
                                rawPayload={child.text}
                                readOnly={readOnly}
                                onChangePayload={(next) =>
                                  updateInnerBlock(colIdx, child.id, {
                                    text: next,
                                  })
                                }
                              />
                            </Suspense>
                          ) : child.type === 'toggle' ||
                            child.type === 'toggle_h1' ||
                            child.type === 'toggle_h2' ||
                            child.type === 'toggle_h3' ? (
                            <div className="my-0.5 rounded-lg border border-slate-200/80 dark:border-slate-800 px-2 py-1.5 space-y-1">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateInnerBlock(colIdx, child.id, {
                                      open: !child.open,
                                    })
                                  }
                                  aria-label="Toggle section"
                                  className="w-5 h-5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
                                >
                                  {child.open ? (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <RichTextBlock
                                  readOnly={readOnly}
                                  isEditable={isChildEditable}
                                  onRequestEdit={() => {
                                    onFocusParentBlock();
                                    onSetEditingBlockKey(childEditKey);
                                  }}
                                  blockRef={(el) => {
                                    childInputRefs.current[child.id] = el;
                                  }}
                                  value={child.text}
                                  onFocus={() => onFocusParentBlock()}
                                  onSelectionActivity={onSelectionActivity}
                                  onRequestInlineMath={onRequestInlineMath}
                                  onChangeValue={(val) =>
                                    handleInnerTextChange(colIdx, child, val)
                                  }
                                  onKeyDown={(e) =>
                                    handleInnerKeyDown(e, colIdx, child, childIdx)
                                  }
                                  placeholder="Toggle heading…"
                                  style={{
                                    fontSize: `${fontSize}px`,
                                    lineHeight,
                                    textAlign,
                                  }}
                                  className="flex-1 bg-transparent border-none font-semibold text-slate-900 dark:text-slate-100"
                                />
                              </div>
                              {child.open && (
                                <RichTextBlock
                                  readOnly={readOnly}
                                  isEditable={
                                    !hasSelection &&
                                    editingBlockKey === `${childEditKey}:children`
                                  }
                                  onRequestEdit={() => {
                                    onFocusParentBlock();
                                    onSetEditingBlockKey(
                                      `${childEditKey}:children`
                                    );
                                  }}
                                  value={child.childrenText || ''}
                                  onSelectionActivity={onSelectionActivity}
                                  onRequestInlineMath={onRequestInlineMath}
                                  onChangeValue={(val) =>
                                    updateInnerBlock(colIdx, child.id, {
                                      childrenText: val,
                                    })
                                  }
                                  placeholder="Collapsible details…"
                                  style={{
                                    fontSize: `${fontSize}px`,
                                    lineHeight,
                                    textAlign,
                                  }}
                                  className="w-full pl-5 bg-transparent border-none text-slate-700 dark:text-slate-300"
                                />
                              )}
                            </div>
                          ) : (
                            <div
                              className={`flex items-start ${getIndentPaddingClass(child.indent)} ${
                                child.type === 'bullet' ? 'gap-1' : 'gap-1.5'
                              }`}
                            >
                              {child.type === 'todo' && (
                                <input
                                  type="checkbox"
                                  disabled={readOnly}
                                  checked={Boolean(child.checked)}
                                  onChange={(e) => {
                                    const nextChecked = e.target.checked;
                                    if (nextChecked) spawnCompletionBurst(e.currentTarget);
                                    updateInnerBlock(colIdx, child.id, {
                                      checked: nextChecked,
                                    });
                                  }}
                                  className="mt-1.5 h-3.5 w-3.5 accent-emerald-600 shrink-0"
                                />
                              )}
                              {child.type === 'bullet' && (
                                <span className="mt-1.5 w-2.5 text-left text-slate-500 dark:text-slate-400 select-none shrink-0 leading-none">
                                  {formatBulletMarker(
                                    (child.listStyle &&
                                    VALID_BULLET_STYLES.has(child.listStyle)
                                      ? child.listStyle
                                      : 'disc') as BulletListStyle
                                  )}
                                </span>
                              )}
                              {child.type === 'numbered' && (
                                <span className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums min-w-[1.1rem] text-left select-none shrink-0">
                                  {formatNumberedMarker(
                                    childNum,
                                    (child.listStyle &&
                                    VALID_NUMBERED_STYLES.has(child.listStyle)
                                      ? child.listStyle
                                      : 'decimal') as NumberedListStyle
                                  )}
                                </span>
                              )}

                              <RichTextBlock
                                readOnly={readOnly}
                                isEditable={isChildEditable}
                                onRequestEdit={() => {
                                  onFocusParentBlock();
                                  onSetEditingBlockKey(childEditKey);
                                }}
                                blockRef={(el) => {
                                  childInputRefs.current[child.id] = el;
                                  if (colIdx === 0 && childIdx === 0) {
                                    onRegisterInputRef(`${block.id}:col0`, el);
                                  }
                                }}
                                value={child.text}
                                onFocus={() => onFocusParentBlock()}
                                onSelectionActivity={onSelectionActivity}
                                onRequestInlineMath={onRequestInlineMath}
                                onChangeValue={(val) =>
                                  handleInnerTextChange(colIdx, child, val)
                                }
                                onKeyDown={(e) =>
                                  handleInnerKeyDown(e, colIdx, child, childIdx)
                                }
                                placeholder={
                                  readOnly
                                    ? ''
                                    : childIdx === 0 && colList.length === 1
                                      ? `Column ${colIdx + 1} · type '/'`
                                      : child.type.startsWith('h')
                                        ? `Heading ${child.type.slice(1)}`
                                        : child.type === 'todo'
                                          ? 'To-do…'
                                          : child.type === 'quote'
                                            ? 'Quote…'
                                            : "Type '/'"
                                }
                                style={{
                                  fontSize:
                                    child.type === 'h1'
                                      ? `${Math.round(fontSize * 1.45)}px`
                                      : child.type === 'h2'
                                        ? `${Math.round(fontSize * 1.25)}px`
                                        : child.type === 'h3'
                                          ? `${Math.round(fontSize * 1.12)}px`
                                          : child.type === 'h4'
                                            ? `${Math.round(fontSize * 1.04)}px`
                                            : `${fontSize}px`,
                                  lineHeight: child.type.startsWith('h')
                                    ? 1.3
                                    : lineHeight,
                                  textAlign,
                                }}
                                className={`w-full bg-transparent border-none py-0.5 ${
                                  child.type.startsWith('h')
                                    ? 'font-display font-bold text-slate-900 dark:text-slate-100'
                                    : child.type === 'quote'
                                      ? 'px-2.5 py-1 rounded-md bg-slate-50 dark:bg-slate-800/55 border border-slate-200 dark:border-slate-800 italic text-slate-600 dark:text-slate-300'
                                      : child.type === 'todo' && child.checked
                                        ? 'line-through text-slate-400 dark:text-slate-500'
                                        : 'text-slate-800 dark:text-slate-200'
                                }`}
                              />
                            </div>
                          )}

                          {isSlashHere && (
                            <div
                              data-col-slash-menu="true"
                              className="absolute left-0 top-full mt-1 w-60 max-w-[82vw] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-1 z-50 max-h-56 overflow-y-auto grid grid-cols-2 gap-0.5"
                            >
                              {filteredChildSlash.length === 0 ? (
                                <p className="col-span-2 px-2 py-1.5 text-[11px] text-slate-400">
                                  No match
                                </p>
                              ) : (
                                filteredChildSlash.map((cmd, cmdIdx) => {
                                  const Icon = cmd.icon;
                                  const active =
                                    cmdIdx === activeChildSlash.activeIndex;
                                  return (
                                    <button
                                      key={cmd.type}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        convertInnerBlockType(
                                          colIdx,
                                          child.id,
                                          cmd.type,
                                          true
                                        );
                                      }}
                                      className={`px-1.5 py-1 rounded-lg text-left flex items-center gap-1.5 text-[11px] transition-colors ${
                                        active
                                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold'
                                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                      }`}
                                    >
                                      <Icon
                                        className="w-3 h-3 shrink-0"
                                        style={{ color: cmd.color }}
                                      />
                                      <span className="truncate">{cmd.label}</span>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Subtle per-column hover add block action */}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() =>
                      insertInnerBlockAfter(
                        colIdx,
                        colList.length - 1,
                        'paragraph',
                        false
                      )
                    }
                    className="mt-0.5 w-full py-0.5 rounded text-[10.5px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100/60 dark:hover:bg-slate-800/40 flex items-center justify-center gap-1 opacity-0 group-hover/col:opacity-100 transition-opacity"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>Add block</span>
                  </button>
                )}
              </div>

              {/* Draggable Vertical Column Divider (Desktop/Tablet) */}
              {colIdx < count - 1 && (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  title={
                    readOnly
                      ? undefined
                      : 'Drag to resize columns · Double-click to equalize'
                  }
                  onPointerDown={(e) => startDividerResize(e, colIdx)}
                  onDoubleClick={(e) => {
                    if (readOnly) return;
                    e.stopPropagation();
                    handleEqualizeWidths();
                  }}
                  className={`hidden sm:flex relative w-3 shrink-0 items-stretch justify-center select-none group/div ${
                    readOnly ? '' : 'cursor-col-resize'
                  }`}
                >
                  <div
                    className={`w-[2px] my-1 rounded-full transition-colors ${
                      resizingDividerIdx === colIdx
                        ? 'bg-emerald-500'
                        : 'bg-slate-200/40 dark:bg-slate-800/50 opacity-0 group-hover/cols:opacity-100 group-hover/div:!opacity-100 group-hover/div:bg-emerald-500/80'
                    }`}
                  />
                  {resizingDividerIdx === colIdx && (
                    <div className="pointer-events-none absolute top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-slate-900/90 dark:bg-slate-100 text-white dark:text-slate-900 text-[10px] font-mono font-semibold whitespace-nowrap shadow-md z-30 tabular-nums">
                      {Math.round(activeWidths[colIdx])}% ·{' '}
                      {Math.round(activeWidths[colIdx + 1])}%
                    </div>
                  )}
                </div>
              )}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

const EMPTY_SLASH_COMMANDS: SlashCommandItem[] = [];

export interface MarkdownChangeMeta {
  structural?: boolean;
  lastInputAt?: number;
  hadIdleGap800?: boolean;
  replaceLastHistoryStep?: boolean;
  targetNoteId?: string;
}

interface BlockRowProps {
  block: EditorBlock;
  index: number;
  displayNumber: number;
  readOnly: boolean;
  safeMode?: boolean;
  fontSize: number;
  lineHeight: number;
  textAlign: 'left' | 'center' | 'right';
  isFirstBlock: boolean;
  isLastBlock: boolean;
  isOnlyBlock: boolean;
  isEditing: boolean;
  isChildrenEditing: boolean;
  editingBlockKey: string | null;
  hasSelection: boolean;
  isBlockSelected: boolean;
  selectedCount: number;
  isMenuOpen: boolean;
  isSlashHere: boolean;
  isDragged: boolean;
  isFlash: boolean;
  isLinkCopied: boolean;
  showTopDropLine: boolean;
  showBottomDropLine: boolean;
  dropColumnTarget: DropColumnTarget | null;
  slashMenuState: {
    blockId: string;
    query: string;
    activeIndex: number;
    openedByButton?: boolean;
    placement?: 'up' | 'down';
    maxHeight?: number;
    rect?: { top: number; bottom: number; left: number };
  } | null;
  filteredSlashCommands: SlashCommandItem[];
  blockMenuPoint: { x: number; y: number } | null;
  menuAnchorEl: HTMLElement | null;
  menuWordCount: number;
  menuCharCount: number;
  blockTypeDisplayLabel: string;
  editingColorState?: unknown;
  otherNotesForBlocks?: { id: string; title: string; body: string }[];
  allNotes?: LinkableNoteSummary[];
  noteMarkdown?: string;
  noteId?: string;
  tocHeadings?: { id: string; level: number; text: string }[];
  lastPointerTypeRef: React.MutableRefObject<'touch' | 'mouse' | 'pen'>;
  onRowRef: (id: string, el: HTMLDivElement | null) => void;
  onInputRef: (key: string, el: HTMLDivElement | HTMLTextAreaElement | HTMLInputElement | null) => void;
  onMenuTriggerRef: (id: string, el: HTMLButtonElement | null) => void;
  onRowPointerDownCapture: (e: React.PointerEvent<HTMLDivElement>, id: string) => void;
  onRowClick: (e: React.MouseEvent<HTMLDivElement>, id: string) => void;
  onRowContextMenu: (e: React.MouseEvent<HTMLDivElement>, id: string) => void;
  onOpenSlashFromButton: (id: string) => void;
  onOpenBlockMenuFromButton: (id: string, shiftKey: boolean, ctrlOrMetaKey: boolean) => void;
  onOpenBlockMenuContextMenu: (id: string, fromGrip: boolean) => void;
  onGripPointerDown: (
    e: React.PointerEvent<HTMLElement>,
    id: string,
    options?: { holdOnly?: boolean }
  ) => void;
  onUpdateBlock: (id: string, patch: Partial<EditorBlock>) => void;
  onToggleSectionOpen: (id: string) => void;
  onRequestEditBlock: (key?: string) => void;
  onFocusRichBlock: (id?: string) => void;
  onFocusPlainBlock: (id: string) => void;
  onSelectionActivity: (el: HTMLDivElement) => void;
  onRequestInlineMath: (el: HTMLDivElement) => void;
  onChangeBlockText: (val: string, id?: string) => void;
  onKeyDownRich: (e: React.KeyboardEvent<HTMLDivElement>, id?: string) => void;
  onCompositionStart: () => void;
  onCompositionEnd: (val: string, id?: string) => void;
  onPasteStructuredById: (incoming: EditorBlock[], id?: string) => void;
  onPasteClipboardById: (incoming: PastedClipboardBlock[], id?: string) => void;
  onPasteLargePlainTextById: (text: string, id?: string, source?: string) => void;
  onPasteExternalPayloadById?: (
    payload: { plain: string; html: string },
    id?: string,
    source?: string
  ) => void;
  onInsertParagraphAfter: (id: string) => void;
  onUnwrapColumns: (id: string, extracted: EditorBlock[]) => void;
  onPopOutColumnBlock: (id: string, extracted: EditorBlock, direction: 'above' | 'below') => void;
  onColumnsSetEditingKey: (nextKey: string | null) => void;
  onColumnsRegisterInputRef: (
    key: string,
    el: HTMLDivElement | HTMLInputElement | HTMLTextAreaElement | null
  ) => void;
  onColumnsFocusParent: (id: string) => void;
  onTurnInto: (id: string, nextType: string) => void;
  onSetBlockColor: (id: string, color: EditorColorId | null, mode: 'text' | 'bg' | 'default') => void;
  onCopyLinkToBlock: (id: string) => void;
  onDuplicateBlock: (id: string) => void;
  onAddBelow: (id: string) => void;
  onMoveUp: (id: string) => void;
  onMoveDown: (id: string) => void;
  onDeleteBlockById: (id: string) => void;
  onSelectSlashCommand: (id: string, cmd: SlashCommandItem, query: string) => void;
  onSelectTocHeading: (headingText: string) => void;
  onOpenLinkedNote?: (noteId: string) => void;
  onSaveCanvasAttachment?: (att: {
    id: string;
    filename: string;
    mimeType: string;
    size: number;
    dataUrl: string;
  }) => void;
  onRequestUnlockEdit?: () => void;
  autoFullscreenCanvas?: boolean;
  onExitFullscreenCanvas?: () => void;
  taskLink?: TaskLinkV1;
  canSendToJivanos?: boolean;
  onSendToJivanos: (id: string) => void;
  onOpenInJivanos: (linkId: string) => void;
  onRemoveTaskLink: (id: string, linkId: string) => void;
}

const BlockRow = memo(function BlockRow({
  block,
  index,
  displayNumber,
  readOnly,
  safeMode = false,
  fontSize,
  lineHeight,
  textAlign,
  isFirstBlock,
  isLastBlock,
  isOnlyBlock,
  isEditing,
  isChildrenEditing,
  editingBlockKey,
  hasSelection,
  isBlockSelected,
  selectedCount,
  isMenuOpen,
  isSlashHere,
  isDragged,
  isFlash,
  isLinkCopied,
  showTopDropLine,
  showBottomDropLine,
  dropColumnTarget,
  slashMenuState,
  filteredSlashCommands,
  blockMenuPoint,
  menuAnchorEl,
  menuWordCount,
  menuCharCount,
  blockTypeDisplayLabel,
  otherNotesForBlocks,
  allNotes,
  noteMarkdown,
  noteId,
  tocHeadings,
  lastPointerTypeRef,
  onRowRef,
  onInputRef,
  onMenuTriggerRef,
  onRowPointerDownCapture,
  onRowClick,
  onRowContextMenu,
  onOpenSlashFromButton,
  onOpenBlockMenuFromButton,
  onOpenBlockMenuContextMenu,
  onGripPointerDown,
  onUpdateBlock,
  onToggleSectionOpen,
  onRequestEditBlock,
  onFocusRichBlock,
  onFocusPlainBlock,
  onSelectionActivity,
  onRequestInlineMath,
  onChangeBlockText,
  onKeyDownRich,
  onCompositionStart,
  onCompositionEnd,
  onPasteStructuredById,
  onPasteClipboardById,
  onPasteLargePlainTextById,
  onPasteExternalPayloadById,
  onInsertParagraphAfter,
  onUnwrapColumns,
  onPopOutColumnBlock,
  onColumnsSetEditingKey,
  onColumnsRegisterInputRef,
  onColumnsFocusParent,
  onTurnInto,
  onSetBlockColor,
  onCopyLinkToBlock,
  onDuplicateBlock,
  onAddBelow,
  onMoveUp,
  onMoveDown,
  onDeleteBlockById,
  onSelectSlashCommand,
  onSelectTocHeading,
  onOpenLinkedNote,
  onSaveCanvasAttachment,
  onRequestUnlockEdit,
  autoFullscreenCanvas = false,
  onExitFullscreenCanvas,
  taskLink,
  canSendToJivanos = false,
  onSendToJivanos,
  onOpenInJivanos,
  onRemoveTaskLink,
}: BlockRowProps) {
  notifyPerfRender('BlockRow', block.id);

  const isToggleHeading =
    block.type === 'toggle_h1' ||
    block.type === 'toggle_h2' ||
    block.type === 'toggle_h3';
  const toggleHeadingLevel =
    block.type === 'toggle_h1'
      ? 1
      : block.type === 'toggle_h2'
        ? 2
        : block.type === 'toggle_h3'
          ? 3
          : null;

  const isTextualBlock =
    block.type === 'paragraph' ||
    block.type === 'h1' ||
    block.type === 'h2' ||
    block.type === 'h3' ||
    block.type === 'h4' ||
    block.type === 'h5' ||
    block.type === 'h6' ||
    block.type === 'bullet' ||
    block.type === 'numbered' ||
    block.type === 'todo' ||
    block.type === 'quote' ||
    block.type === 'toggle' ||
    isToggleHeading;
  const isEmptyBlock =
    isTextualBlock &&
    (mayContainInlineHtmlOrMarkup(block.text)
      ? stripInlineFormatting(block.text).trim() === ''
      : block.text.trim() === '') &&
    (!block.childrenText || block.childrenText.trim() === '');
  const rowElLocalRef = useRef<HTMLDivElement | null>(null);
  const lastRowEmptyRef = useRef<boolean>(isEmptyBlock);

  useEffect(() => {
    if (lastRowEmptyRef.current === isEmptyBlock) return;
    lastRowEmptyRef.current = isEmptyBlock;
    const rowEl = rowElLocalRef.current;
    if (rowEl) {
      rowEl.dataset.rowEmpty = isEmptyBlock ? 'true' : 'false';
    }
  }, [isEmptyBlock, block.id]);

  const blockFontPx =
    block.type === 'h1' || block.type === 'toggle_h1'
      ? Math.round(fontSize * 1.65)
      : block.type === 'h2' || block.type === 'toggle_h2'
        ? Math.round(fontSize * 1.38)
        : block.type === 'h3' || block.type === 'toggle_h3'
          ? Math.round(fontSize * 1.2)
          : block.type === 'h4'
            ? Math.round(fontSize * 1.08)
            : block.type === 'h5'
              ? Math.round(fontSize * 0.96)
              : block.type === 'h6'
                ? Math.max(11, Math.round(fontSize * 0.85))
                : fontSize;
  const blockLh =
    block.type.startsWith('h') || block.type.startsWith('toggle_h')
      ? 1.3
      : lineHeight;
  const gutterLineHeightPx = Math.max(20, Math.round(blockFontPx * blockLh) + 4);
  const gutterTopOffsetPx =
    block.type === 'h1'
      ? 8
      : block.type === 'h2'
        ? 6
        : block.type === 'h3'
          ? 4
          : block.type === 'h4'
            ? 2
            : block.type === 'quote'
              ? 4
              : 0;

  return (
    <div
      id={`block-${block.id}`}
      ref={(el) => {
        if (el && !rowElLocalRef.current) {
          el.dataset.rowEmpty = isEmptyBlock ? 'true' : 'false';
        }
        rowElLocalRef.current = el;
        onRowRef(block.id, el);
      }}
      data-block-id={block.id}
      data-block-type={block.type}
      data-block-color={block.blockColor || undefined}
      data-block-bg={block.blockBg || undefined}
      onPointerDownCapture={(e) => onRowPointerDownCapture(e, block.id)}
      onClick={(e) => onRowClick(e, block.id)}
      onContextMenu={(e) => onRowContextMenu(e, block.id)}
      className={`group relative flex items-start gap-1 rounded-lg px-1 -mx-1 transition-opacity ${
        isSlashHere || isMenuOpen ? '' : 'jl-block-cv '
      }${
        isDragged
          ? 'opacity-65 bg-emerald-50/75 dark:bg-emerald-950/35 ring-1 ring-emerald-400/80 shadow-sm'
          : isBlockSelected
            ? 'bg-sky-500/12 dark:bg-sky-400/15 ring-1 ring-sky-400/50'
            : isFlash
              ? 'jl-block-anchor-flash'
              : ''
      }`}
    >
      {showTopDropLine && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 left-6 sm:left-5 right-0 h-[3px] rounded-full bg-emerald-500 z-30 shadow-xs"
        >
          <span className="absolute -left-1.5 -top-[3px] w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
        </div>
      )}
      {showBottomDropLine && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-1 left-6 sm:left-5 right-0 h-[3px] rounded-full bg-emerald-500 z-30 shadow-xs"
        >
          <span className="absolute -left-1.5 -top-[3px] w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
        </div>
      )}
      {isDragged === false &&
        dropColumnTarget &&
        (dropColumnTarget.action === 'split-side' ||
          dropColumnTarget.action === 'add-col-edge') && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute top-0 bottom-0 w-[3.5px] rounded-full bg-emerald-500 z-30 shadow-xs ${
              dropColumnTarget.side === 'left'
                ? 'left-6 sm:left-5'
                : 'right-0'
            }`}
          >
            <span className="absolute -left-[3px] -top-1 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
          </div>
        )}

      {!readOnly && (
        <div
          data-block-gutter="true"
          style={
            block.type.startsWith('h') ||
            block.type.startsWith('toggle_h') ||
            gutterTopOffsetPx
              ? {
                  height: `${gutterLineHeightPx}px`,
                  marginTop: gutterTopOffsetPx
                    ? `${gutterTopOffsetPx}px`
                    : undefined,
                }
              : undefined
          }
          className={`jl-block-gutter-base w-6 sm:w-5 -ml-0.5 sm:ml-0 flex items-center justify-center shrink-0 select-none transition-opacity ${
            isMenuOpen
              ? 'opacity-100'
              : isEmptyBlock || isSlashHere || isBlockSelected || isDragged
                ? 'opacity-85 group-hover:opacity-100 group-focus-within:opacity-100'
                : 'opacity-65 sm:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
          }`}
        >
          {isTextualBlock && (
            <button
              ref={(el) => onMenuTriggerRef(`${block.id}:plus`, el)}
              type="button"
              data-slash-trigger="true"
              title="Insert block on this line (/) · Right-click for block menu"
              aria-label="Insert block on empty line"
              onMouseDown={(e) => e.preventDefault()}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenBlockMenuContextMenu(block.id, false);
              }}
              onClick={() => onOpenSlashFromButton(block.id)}
              className={`jl-gutter-plus w-6 h-6 sm:w-5 sm:h-5 rounded-md flex items-center justify-center transition-colors ${
                isSlashHere
                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            />
          )}
          <div
            className={`relative ${isTextualBlock ? 'jl-gutter-grip' : ''}`}
            data-block-menu-root="true"
          >
            <button
              ref={(el) => onMenuTriggerRef(block.id, el)}
              type="button"
              data-block-drag-handle="true"
              title="Tap or right-click for menu · Hold or drag to reorder · Shift+Click to multi-select"
              aria-label="Open block menu or drag to reorder"
              onPointerDown={(e) => onGripPointerDown(e, block.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (lastPointerTypeRef.current === 'touch' || isDragged) {
                  return;
                }
                onOpenBlockMenuContextMenu(block.id, true);
              }}
              onClick={(e) =>
                onOpenBlockMenuFromButton(
                  block.id,
                  e.shiftKey,
                  e.ctrlKey || e.metaKey
                )
              }
              className={`jl-gutter-grip-btn w-6 h-6 sm:w-5 sm:h-5 rounded-md flex items-center justify-center touch-none select-none transition-colors ${
                isDragged
                  ? 'bg-emerald-600 text-white cursor-grabbing scale-110 shadow-sm'
                  : isMenuOpen || isBlockSelected
                    ? 'bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300'
                    : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-grab active:cursor-grabbing'
              }`}
            />
          </div>

          {isMenuOpen && (
            <BlockActionMenu
              anchorEl={menuAnchorEl}
              anchorPoint={blockMenuPoint}
              blockTypeLabel={blockTypeDisplayLabel}
              currentBlockType={block.type}
              currentColor={block.blockColor ?? null}
              currentBg={block.blockBg ?? null}
              selectedCount={selectedCount}
              wordCount={menuWordCount}
              charCount={menuCharCount}
              canMoveUp={!isFirstBlock}
              canMoveDown={!isLastBlock}
              linkCopied={isLinkCopied}
              canSendToJivanos={canSendToJivanos}
              hasTaskLink={Boolean(taskLink && block.linkId)}
              onSendToJivanos={() => onSendToJivanos(block.id)}
              onOpenInJivanos={
                block.linkId && taskLink
                  ? () => onOpenInJivanos(block.linkId!)
                  : undefined
              }
              onRemoveTaskLink={
                block.linkId && taskLink
                  ? () => onRemoveTaskLink(block.id, block.linkId!)
                  : undefined
              }
              turnIntoOptions={SLASH_COMMANDS.filter(
                (c) => c.type !== 'divider' && !c.action
              ).map((c) => ({
                type:
                  c.type === 'canvas'
                    ? `canvas:${c.studioStarter || 'blank'}`
                    : c.type,
                label: c.label,
                color: c.color,
                icon: c.icon,
              }))}
              onTurnInto={(nextType) => onTurnInto(block.id, nextType)}
              onSetBlockColor={(color, mode) =>
                onSetBlockColor(block.id, color, mode)
              }
              onCopyLinkToBlock={() => onCopyLinkToBlock(block.id)}
              onDuplicate={() => onDuplicateBlock(block.id)}
              onAddBelow={() => onAddBelow(block.id)}
              onMoveUp={() => onMoveUp(block.id)}
              onMoveDown={() => onMoveDown(block.id)}
              onDelete={() => onDeleteBlockById(block.id)}
            />
          )}
        </div>
      )}

      {/* Block Content Body */}
      <div data-block-content="true" className="flex-1 min-w-0 relative">
        {safeMode && HEAVY_BLOCK_TYPES.has(block.type) ? (
          <SafeModeBlockPlaceholder block={block} />
        ) : block.type === 'divider' ? (
          <div className="py-3">
            <hr className="border-slate-200 dark:border-slate-800" />
          </div>
        ) : block.type === 'expense' ? (
          <BlockErrorBoundary
            label="Expense Checklist"
            rawText={getBlockRawTextForFallback(block)}
          >
            <Suspense fallback={BlockLoadingFallback}>
              <ExpenseChecklistBlock
                currency={block.expenseCurrency || '₹'}
                rows={block.expenseRows || []}
                readOnly={readOnly}
                onChange={(nextCurrency, nextRows) =>
                  onUpdateBlock(block.id, {
                    expenseCurrency: nextCurrency,
                    expenseRows: nextRows,
                  })
                }
              />
            </Suspense>
          </BlockErrorBoundary>
        ) : block.type === 'sketch' ? (
          <BlockErrorBoundary
            label="Jeevan Draw"
            rawText={getBlockRawTextForFallback(block)}
            onResetBlock={
              readOnly
                ? undefined
                : () =>
                    onUpdateBlock(block.id, {
                      type: 'canvas',
                      text: JSON.stringify(
                        createDefaultExcaliselfCanvasPayload('paint')
                      ),
                      strokes: undefined,
                    })
            }
          >
            <Suspense fallback={BlockLoadingFallback}>
              <CanvasBlock
                rawPayload={wrapExcaliScenePayload(
                  convertSketchStrokesToExcaliScene(block.strokes || [])
                )}
                availableNotes={otherNotesForBlocks || []}
                readOnly={readOnly}
                onRequestUnlockEdit={onRequestUnlockEdit}
                onSaveAttachment={onSaveCanvasAttachment}
                onExitFullscreen={onExitFullscreenCanvas}
                onChangePayload={(nextJson) =>
                  onUpdateBlock(block.id, {
                    type: 'canvas',
                    text: nextJson,
                    strokes: undefined,
                  })
                }
                onOpenNote={(targetId) => onOpenLinkedNote?.(targetId)}
              />
            </Suspense>
          </BlockErrorBoundary>
        ) : block.type === 'voice' ? (
          <BlockErrorBoundary
            label="Voice Memo"
            rawText={getBlockRawTextForFallback(block)}
          >
            <Suspense fallback={BlockLoadingFallback}>
              <VoiceMemoBlock
                label={block.text || 'Voice Memo'}
                audioDataUrl={block.audioDataUrl}
                durationSec={block.audioDurationSec}
                readOnly={readOnly}
                onSaveAudio={({ label, audioDataUrl, durationSec }) =>
                  onUpdateBlock(block.id, {
                    text: label,
                    audioDataUrl,
                    audioDurationSec: durationSec,
                  })
                }
              />
            </Suspense>
          </BlockErrorBoundary>
        ) : block.type === 'video' ? (
          <BlockErrorBoundary
            label="Embedded Video"
            rawText={getBlockRawTextForFallback(block)}
            onResetBlock={
              readOnly ? undefined : () => onUpdateBlock(block.id, { text: '' })
            }
          >
            <Suspense fallback={BlockLoadingFallback}>
              <VideoEmbedBlock
                rawText={block.text}
                readOnly={readOnly}
                onFocus={() => onFocusPlainBlock(block.id)}
                onChangeRawText={(nextRaw) =>
                  onUpdateBlock(block.id, { text: nextRaw })
                }
              />
            </Suspense>
          </BlockErrorBoundary>
        ) : block.type === 'mindmap' ? (
          <BlockErrorBoundary
            label="Jeevan Draw · Mind Map"
            rawText={getBlockRawTextForFallback(block)}
            onResetBlock={
              readOnly
                ? undefined
                : () =>
                    onUpdateBlock(block.id, {
                      type: 'canvas',
                      text: JSON.stringify(
                        createDefaultExcaliselfCanvasPayload('mindmap')
                      ),
                    })
            }
          >
            <Suspense fallback={BlockLoadingFallback}>
              <CanvasBlock
                rawPayload={wrapExcaliScenePayload(
                  convertMindMapPayloadToExcaliScene(block.text)
                )}
                availableNotes={otherNotesForBlocks || []}
                readOnly={readOnly}
                onRequestUnlockEdit={onRequestUnlockEdit}
                onSaveAttachment={onSaveCanvasAttachment}
                onExitFullscreen={onExitFullscreenCanvas}
                onChangePayload={(nextJson) =>
                  onUpdateBlock(block.id, {
                    type: 'canvas',
                    text: nextJson,
                  })
                }
                onOpenNote={(targetId) => onOpenLinkedNote?.(targetId)}
              />
            </Suspense>
          </BlockErrorBoundary>
        ) : block.type === 'network' ? (
          <BlockErrorBoundary
            label="Jeevan Draw · Network"
            rawText={getBlockRawTextForFallback(block)}
            onResetBlock={
              readOnly
                ? undefined
                : () =>
                    onUpdateBlock(block.id, {
                      type: 'canvas',
                      text: JSON.stringify(
                        createDefaultExcaliselfCanvasPayload('network')
                      ),
                    })
            }
          >
            <Suspense fallback={BlockLoadingFallback}>
              <CanvasBlock
                rawPayload={wrapExcaliScenePayload(
                  convertNetworkPayloadToExcaliScene(block.text)
                )}
                availableNotes={otherNotesForBlocks || []}
                readOnly={readOnly}
                onRequestUnlockEdit={onRequestUnlockEdit}
                onSaveAttachment={onSaveCanvasAttachment}
                onExitFullscreen={onExitFullscreenCanvas}
                onChangePayload={(nextJson) =>
                  onUpdateBlock(block.id, {
                    type: 'canvas',
                    text: nextJson,
                  })
                }
                onOpenNote={(targetId) => onOpenLinkedNote?.(targetId)}
              />
            </Suspense>
          </BlockErrorBoundary>
        ) : block.type === 'toc' ? (
          <Suspense fallback={BlockLoadingFallback}>
            <InlineTocBlock
              headings={tocHeadings || []}
              onSelectHeading={onSelectTocHeading}
            />
          </Suspense>
        ) : block.type === 'bookmark' ? (
          <Suspense fallback={BlockLoadingFallback}>
            <BookmarkCardBlock
              rawPayload={block.text}
              readOnly={readOnly}
              onChangePayload={(next) => onUpdateBlock(block.id, { text: next })}
            />
          </Suspense>
        ) : block.type === 'embed' ? (
          <Suspense fallback={BlockLoadingFallback}>
            <UniversalEmbedBlock
              rawPayload={block.text}
              readOnly={readOnly}
              onChangePayload={(next) => onUpdateBlock(block.id, { text: next })}
            />
          </Suspense>
        ) : block.type === 'mermaid' ? (
          <BlockErrorBoundary
            label="Jeevan Draw · Flowchart"
            rawText={getBlockRawTextForFallback(block)}
            onResetBlock={
              readOnly
                ? undefined
                : () =>
                    onUpdateBlock(block.id, {
                      type: 'canvas',
                      text: JSON.stringify(
                        createDefaultExcaliselfCanvasPayload('flowchart')
                      ),
                    })
            }
          >
            <Suspense fallback={BlockLoadingFallback}>
              <CanvasBlock
                rawPayload={wrapExcaliScenePayload(
                  convertMermaidBlockToExcaliScene(block.text)
                )}
                availableNotes={otherNotesForBlocks || []}
                readOnly={readOnly}
                onRequestUnlockEdit={onRequestUnlockEdit}
                onSaveAttachment={onSaveCanvasAttachment}
                onExitFullscreen={onExitFullscreenCanvas}
                onChangePayload={(nextJson) =>
                  onUpdateBlock(block.id, {
                    type: 'canvas',
                    text: nextJson,
                  })
                }
                onOpenNote={(targetId) => onOpenLinkedNote?.(targetId)}
              />
            </Suspense>
          </BlockErrorBoundary>
        ) : block.type === 'chart' ? (
          <BlockErrorBoundary
            label="Jeevan Draw · Chart"
            rawText={getBlockRawTextForFallback(block)}
            onResetBlock={
              readOnly
                ? undefined
                : () =>
                    onUpdateBlock(block.id, {
                      type: 'canvas',
                      text: JSON.stringify(
                        createDefaultExcaliselfCanvasPayload('chart')
                      ),
                    })
            }
          >
            <Suspense fallback={BlockLoadingFallback}>
              <CanvasBlock
                rawPayload={wrapExcaliScenePayload(
                  convertChartPayloadToExcaliScene(block.text)
                )}
                availableNotes={otherNotesForBlocks || []}
                readOnly={readOnly}
                onRequestUnlockEdit={onRequestUnlockEdit}
                onSaveAttachment={onSaveCanvasAttachment}
                onExitFullscreen={onExitFullscreenCanvas}
                onChangePayload={(nextJson) =>
                  onUpdateBlock(block.id, {
                    type: 'canvas',
                    text: nextJson,
                  })
                }
                onOpenNote={(targetId) => onOpenLinkedNote?.(targetId)}
              />
            </Suspense>
          </BlockErrorBoundary>
        ) : block.type === 'include' ? (
          <Suspense fallback={BlockLoadingFallback}>
            <NoteTransclusionBlock
              rawPayload={block.text}
              availableNotes={otherNotesForBlocks || []}
              readOnly={readOnly}
              onChangePayload={(next) => onUpdateBlock(block.id, { text: next })}
              onOpenNote={(targetId, heading) => {
                onOpenLinkedNote?.(
                  heading ? `${targetId}#${heading}` : targetId
                );
              }}
            />
          </Suspense>
        ) : block.type === 'tabs' ? (
          <BlockErrorBoundary
            label="Tabs Container"
            rawText={getBlockRawTextForFallback(block)}
            onResetBlock={
              readOnly
                ? undefined
                : () =>
                    onUpdateBlock(block.id, {
                      text: JSON.stringify(createDefaultTabsPayload()),
                    })
            }
          >
            <Suspense fallback={BlockLoadingFallback}>
              <TabsBlock
                rawPayload={block.text}
                readOnly={readOnly}
                onChangePayload={(nextJson) =>
                  onUpdateBlock(block.id, { text: nextJson })
                }
              />
            </Suspense>
          </BlockErrorBoundary>
        ) : block.type === 'canvas' ? (
          <BlockErrorBoundary
            label="Jeevan Draw"
            rawText={getBlockRawTextForFallback(block)}
            onResetBlock={
              readOnly
                ? undefined
                : () =>
                    onUpdateBlock(block.id, {
                      text: JSON.stringify(createDefaultExcaliselfCanvasPayload()),
                    })
            }
          >
            <Suspense fallback={BlockLoadingFallback}>
              <CanvasBlock
                rawPayload={block.text}
                availableNotes={otherNotesForBlocks || []}
                readOnly={readOnly}
                onRequestUnlockEdit={onRequestUnlockEdit}
                onSaveAttachment={onSaveCanvasAttachment}
                defaultFullscreen={autoFullscreenCanvas}
                onExitFullscreen={onExitFullscreenCanvas}
                onChangePayload={(nextJson) =>
                  onUpdateBlock(block.id, { text: nextJson })
                }
                onOpenNote={(targetId) => onOpenLinkedNote?.(targetId)}
              />
            </Suspense>
          </BlockErrorBoundary>
        ) : block.type === 'pdf' ? (
          <Suspense fallback={BlockLoadingFallback}>
            <PdfExternalBlock
              rawPayload={block.text}
              readOnly={readOnly}
              onChangePayload={(next) => onUpdateBlock(block.id, { text: next })}
            />
          </Suspense>
        ) : block.type === 'columns' ? (
          <ColumnsBlock
            block={block}
            readOnly={readOnly}
            safeMode={safeMode}
            fontSize={fontSize}
            lineHeight={lineHeight}
            textAlign={textAlign}
            editingBlockKey={editingBlockKey}
            hasSelection={hasSelection}
            dropTarget={dropColumnTarget}
            onSetEditingBlockKey={onColumnsSetEditingKey}
            onFocusParentBlock={() => onColumnsFocusParent(block.id)}
            onSelectionActivity={onSelectionActivity}
            onRequestInlineMath={onRequestInlineMath}
            onRegisterInputRef={onColumnsRegisterInputRef}
            onUpdateColumns={(patch) => onUpdateBlock(block.id, patch)}
            onUnwrapColumns={(extracted) => onUnwrapColumns(block.id, extracted)}
            onPopOutBlock={(extracted, direction) =>
              onPopOutColumnBlock(block.id, extracted, direction)
            }
            onRequestUnlockEdit={onRequestUnlockEdit}
            noteMarkdown={noteMarkdown}
            allNotes={allNotes}
            noteId={noteId}
            onOpenLinkedNote={onOpenLinkedNote}
            onSaveCanvasAttachment={onSaveCanvasAttachment}
            onExitFullscreenCanvas={onExitFullscreenCanvas}
          />
        ) : block.type === 'math' ? (
          <Suspense fallback={BlockLoadingFallback}>
            <LatexBlock
              value={block.text}
              readOnly={readOnly}
              textareaRef={(el) => onInputRef(block.id, el)}
              onFocus={() => onFocusPlainBlock(block.id)}
              onChangeValue={(nextVal) =>
                onUpdateBlock(block.id, { text: nextVal })
              }
              onExitBelow={() => onInsertParagraphAfter(block.id)}
            />
          </Suspense>
        ) : block.type === 'code' ? (
          <Suspense fallback={BlockLoadingFallback}>
            <CodeBlock
              code={block.text}
              language={block.language || 'auto'}
              readOnly={readOnly}
              fontSize={fontSize}
              lineHeight={lineHeight}
              textareaRef={(el) => onInputRef(block.id, el)}
              onFocus={() => onFocusPlainBlock(block.id)}
              onChangeCode={(nextCode) =>
                onUpdateBlock(block.id, { text: nextCode })
              }
              onChangeLanguage={(nextLang) =>
                onUpdateBlock(block.id, { language: nextLang })
              }
              onExitBelow={() => onInsertParagraphAfter(block.id)}
              onDragHeaderPointerDown={(e) =>
                onGripPointerDown(e, block.id, { holdOnly: true })
              }
            />
          </Suspense>
        ) : block.type === 'callout' ? (
          <div className="my-1 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/60 flex items-start gap-2.5">
            <button
              type="button"
              disabled={readOnly}
              title="Cycle callout icon (Tip / Info / Warning)"
              onClick={() => {
                const nextKind =
                  block.calloutKind === 'tip'
                    ? 'info'
                    : block.calloutKind === 'info'
                      ? 'warn'
                      : 'tip';
                onUpdateBlock(block.id, { calloutKind: nextKind });
              }}
              className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400"
            >
              {block.calloutKind === 'warn' ? (
                <AlertCircle className="w-4 h-4 text-amber-500" />
              ) : block.calloutKind === 'info' ? (
                <Info className="w-4 h-4 text-sky-500" />
              ) : (
                <Lightbulb className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              )}
            </button>
            <RichTextBlock
              blockId={block.id}
              readOnly={readOnly}
              isEditable={isEditing}
              onRequestEdit={onRequestEditBlock}
              blockRef={(el) => onInputRef(block.id, el)}
              value={block.text}
              onFocus={onFocusRichBlock}
              onSelectionActivity={onSelectionActivity}
              onRequestInlineMath={onRequestInlineMath}
              onChangeValue={onChangeBlockText}
              onKeyDown={onKeyDownRich}
              onCompositionStartProp={onCompositionStart}
              onCompositionEndProp={onCompositionEnd}
              onPasteStructuredBlocks={onPasteStructuredById}
              onPasteClipboardBlocks={onPasteClipboardById}
              onPasteLargePlainTextAsCodeBlock={onPasteLargePlainTextById}
              onPasteExternalPayload={onPasteExternalPayloadById}
              placeholder="Callout text… type / for commands"
              style={{ fontSize: `${fontSize}px`, lineHeight, textAlign }}
              className="flex-1 bg-transparent border-none text-slate-800 dark:text-slate-200"
            />
          </div>
        ) : block.type === 'toggle' || isToggleHeading ? (
          <div className="my-1 rounded-lg border border-slate-200/80 dark:border-slate-800 px-2.5 py-2 space-y-1.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleSectionOpen(block.id)}
                aria-label="Toggle section"
                className="w-5 h-5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
                style={{
                  color: toggleHeadingLevel
                    ? HEADING_LEVEL_COLORS[toggleHeadingLevel]
                    : undefined,
                }}
              >
                {block.open ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
              <RichTextBlock
                blockId={block.id}
                readOnly={readOnly}
                isEditable={isEditing}
                onRequestEdit={onRequestEditBlock}
                blockRef={(el) => onInputRef(block.id, el)}
                value={block.text}
                onFocus={onFocusRichBlock}
                onSelectionActivity={onSelectionActivity}
                onRequestInlineMath={onRequestInlineMath}
                onChangeValue={onChangeBlockText}
                onKeyDown={onKeyDownRich}
                onCompositionStartProp={onCompositionStart}
                onCompositionEndProp={onCompositionEnd}
                onPasteStructuredBlocks={onPasteStructuredById}
                onPasteClipboardBlocks={onPasteClipboardById}
                onPasteLargePlainTextAsCodeBlock={onPasteLargePlainTextById}
                onPasteExternalPayload={onPasteExternalPayloadById}
                placeholder={
                  toggleHeadingLevel
                    ? `Toggle Heading ${toggleHeadingLevel}…`
                    : 'Toggle heading…'
                }
                style={{
                  fontSize:
                    block.type === 'toggle_h1'
                      ? `${Math.round(fontSize * 1.5)}px`
                      : block.type === 'toggle_h2'
                        ? `${Math.round(fontSize * 1.3)}px`
                        : block.type === 'toggle_h3'
                          ? `${Math.round(fontSize * 1.15)}px`
                          : `${fontSize}px`,
                  textAlign,
                }}
                className={`flex-1 bg-transparent border-none ${
                  block.type === 'toggle_h1'
                    ? 'font-display font-bold text-slate-900 dark:text-slate-100'
                    : block.type === 'toggle_h2'
                      ? 'font-display font-bold text-slate-900 dark:text-slate-100'
                      : block.type === 'toggle_h3'
                        ? 'font-display font-semibold text-slate-900 dark:text-slate-100'
                        : 'font-semibold text-slate-900 dark:text-slate-100'
                }`}
              />
            </div>
            {block.open && (
              <RichTextBlock
                blockId={`${block.id}:children`}
                readOnly={readOnly}
                isEditable={isChildrenEditing}
                onRequestEdit={onRequestEditBlock}
                value={block.childrenText || ''}
                onSelectionActivity={onSelectionActivity}
                onRequestInlineMath={onRequestInlineMath}
                onChangeValue={(val) =>
                  onUpdateBlock(block.id, { childrenText: val })
                }
                onPasteExternalPayload={onPasteExternalPayloadById}
                placeholder="Collapsible details…"
                style={{ fontSize: `${fontSize}px`, lineHeight, textAlign }}
                className="w-full pl-6.5 bg-transparent border-none text-slate-700 dark:text-slate-300"
              />
            )}
          </div>
        ) : block.type === 'table' ? (
          <BlockErrorBoundary
            label="Table / Sheet"
            rawText={getBlockRawTextForFallback(block)}
          >
            <Suspense fallback={BlockLoadingFallback}>
              <TableSheetBlock
                rows={
                  block.rows && block.rows.length > 0
                    ? block.rows
                    : DEFAULT_MAIN_TABLE_ROWS
                }
                meta={block.tableMeta}
                readOnly={readOnly}
                onChange={(nextRows, nextMeta) =>
                  onUpdateBlock(block.id, {
                    rows: nextRows,
                    tableMeta: nextMeta,
                  })
                }
              />
            </Suspense>
          </BlockErrorBoundary>
        ) : (
          <>
          <div
            className={`flex items-start ${getIndentPaddingClass(block.indent)} ${
              block.type === 'bullet'
                ? 'gap-1'
                : block.type === 'numbered'
                  ? 'gap-1.5'
                  : 'gap-2'
            }`}
          >
            {block.type === 'todo' && (
              <span className="jl-list-marker-row flex items-center shrink-0">
                <input
                  type="checkbox"
                  disabled={readOnly}
                  checked={Boolean(block.checked)}
                  onChange={(e) => {
                    const nextChecked = e.target.checked;
                    if (nextChecked) spawnCompletionBurst(e.currentTarget);
                    onUpdateBlock(block.id, { checked: nextChecked });
                  }}
                  className="h-4 w-4 accent-emerald-600 shrink-0"
                />
              </span>
            )}
            {block.type === 'bullet' && (
              <span className="jl-list-marker-row w-2.5 flex items-center justify-start text-slate-500 dark:text-slate-400 select-none shrink-0 leading-none">
                {formatBulletMarker(
                  (block.listStyle && VALID_BULLET_STYLES.has(block.listStyle)
                    ? block.listStyle
                    : 'disc') as BulletListStyle
                )}
              </span>
            )}
            {block.type === 'numbered' && (
              <span className="jl-list-marker-row text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums min-w-[1.1rem] flex items-center justify-start select-none shrink-0">
                {formatNumberedMarker(
                  displayNumber,
                  (block.listStyle && VALID_NUMBERED_STYLES.has(block.listStyle)
                    ? block.listStyle
                    : 'decimal') as NumberedListStyle
                )}
              </span>
            )}

            <RichTextBlock
              blockId={block.id}
              readOnly={readOnly}
              isEditable={isEditing}
              onRequestEdit={onRequestEditBlock}
              blockRef={(el) => onInputRef(block.id, el)}
              value={block.text}
              onFocus={onFocusRichBlock}
              onSelectionActivity={onSelectionActivity}
              onRequestInlineMath={onRequestInlineMath}
              onChangeValue={onChangeBlockText}
              onKeyDown={onKeyDownRich}
              onCompositionStartProp={onCompositionStart}
              onCompositionEndProp={onCompositionEnd}
              onPasteStructuredBlocks={onPasteStructuredById}
              onPasteClipboardBlocks={onPasteClipboardById}
              onPasteLargePlainTextAsCodeBlock={onPasteLargePlainTextById}
              onPasteExternalPayload={onPasteExternalPayloadById}
              placeholder={
                readOnly
                  ? ''
                  : index === 0 && isOnlyBlock
                    ? "Type '/' for slash commands, or start writing…"
                    : block.type.startsWith('h')
                      ? `Heading ${block.type.slice(1)}`
                      : block.type === 'todo'
                        ? 'To-do item…'
                        : block.type === 'quote'
                          ? 'Quote…'
                          : "Type '/' for commands"
              }
              style={
                block.type.startsWith('h')
                  ? {
                      fontSize:
                        block.type === 'h1'
                          ? `${Math.round(fontSize * 1.65)}px`
                          : block.type === 'h2'
                            ? `${Math.round(fontSize * 1.38)}px`
                            : block.type === 'h3'
                              ? `${Math.round(fontSize * 1.2)}px`
                              : block.type === 'h4'
                                ? `${Math.round(fontSize * 1.08)}px`
                                : block.type === 'h5'
                                  ? `${Math.round(fontSize * 0.96)}px`
                                  : `${Math.max(11, Math.round(fontSize * 0.85))}px`,
                      lineHeight: 1.3,
                      textAlign,
                    }
                  : textAlign && textAlign !== 'left'
                    ? { textAlign }
                    : undefined
              }
              className={`w-full bg-transparent border-none py-0.5 ${
                block.type.startsWith('h') ? '' : 'jl-rich-body-metrics '
              }${
                block.type === 'h1'
                  ? `font-display font-bold ${block.blockColor ? '' : 'text-slate-900 dark:text-slate-100'} pt-2`
                  : block.type === 'h2'
                    ? `font-display font-bold ${block.blockColor ? '' : 'text-slate-900 dark:text-slate-100'} pt-1.5`
                    : block.type === 'h3'
                      ? `font-display font-semibold ${block.blockColor ? '' : 'text-slate-900 dark:text-slate-100'} pt-1`
                      : block.type === 'h4'
                        ? `font-display font-semibold ${block.blockColor ? '' : 'text-slate-900 dark:text-slate-100'} pt-0.5`
                        : block.type === 'h5'
                          ? `font-display font-semibold ${block.blockColor ? '' : 'text-slate-900 dark:text-slate-100'}`
                          : block.type === 'h6'
                            ? `font-display font-semibold ${block.blockColor ? '' : 'text-slate-900 dark:text-slate-100'}`
                            : block.type === 'quote'
                              ? `px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 italic ${block.blockColor ? '' : 'text-slate-600 dark:text-slate-300'}`
                              : block.type === 'todo' && block.checked
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : block.blockColor
                                  ? ''
                                  : 'text-slate-800 dark:text-slate-200'
              }`}
            />
          </div>
          {taskLink && block.linkId && isValidLinkId(block.linkId) && (
            <div className={`mt-1 ${getIndentPaddingClass(block.indent)}`}>
              <JivanosTaskChip
                linkId={block.linkId}
                taskLink={taskLink}
                onActivate={() => onSendToJivanos(block.id)}
              />
            </div>
          )}
        </>
        )}

        {/* Floating Sectioned "/" Slash Command Palette (Smart Up/Down Placement + Compact 2-Column Grid) */}
        {isSlashHere && slashMenuState && (
          <div
            data-slash-menu="true"
            style={
              slashMenuState.maxHeight
                ? { maxHeight: `${slashMenuState.maxHeight}px` }
                : undefined
            }
            className={`absolute left-0 ${
              slashMenuState.placement === 'up'
                ? 'bottom-full mb-1.5'
                : 'top-full mt-1.5'
            } w-[308px] sm:w-[372px] max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-1.5 z-50 max-h-68 overflow-y-auto`}
          >
            <div className="px-3 py-1 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Insert Block
              </span>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                /{slashMenuState.query}
              </span>
            </div>
            {filteredSlashCommands.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-500">
                No matching block for “/{slashMenuState.query}”
              </p>
            ) : (
              <div className="px-1.5 pb-1 grid grid-cols-2 gap-0.5">
                {filteredSlashCommands.map((cmd, cmdIdx) => {
                  const Icon = cmd.icon;
                  const active = cmdIdx === slashMenuState.activeIndex;
                  const showSection =
                    cmd.section !== filteredSlashCommands[cmdIdx - 1]?.section;
                  return (
                    <Fragment
                      key={`${cmd.action || ''}_${cmd.type}_${cmd.studioStarter || cmd.canvasVisualMode || ''}`}
                    >
                      {showSection && (
                        <div className="col-span-2 px-1.5 pt-1.5 pb-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                          {cmd.section}
                        </div>
                      )}
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onSelectSlashCommand(
                            block.id,
                            cmd,
                            slashMenuState.query
                          );
                        }}
                        className={`w-full px-2 py-1.5 rounded-lg text-left flex items-center gap-2 transition-colors ${
                          active
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        <div className="w-6 h-6 rounded-md border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center shrink-0">
                          {cmd.isExpense ? (
                            <svg
                              width="13"
                              height="13"
                              viewBox="0 0 24 24"
                              fill="none"
                              strokeWidth="1.9"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path
                                d="M21 11v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2"
                                stroke="#2563eb"
                              />
                              <path
                                d="M13 6.5H8l2.5 2.5L8 11.5h5"
                                stroke="#dc2626"
                              />
                              <path
                                d="m6.5 15 3.5 3.5 13.5-13"
                                stroke="#2563eb"
                              />
                            </svg>
                          ) : cmd.isToggle ? (
                            <span
                              className="inline-flex items-center"
                              style={{ color: cmd.color }}
                            >
                              <ChevronRight className="w-2.5 h-2.5 -mr-0.5" />
                              <Icon className="w-3 h-3" />
                            </span>
                          ) : (
                            <Icon
                              className="w-3.5 h-3.5"
                              style={{ color: cmd.color }}
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11.5px] font-semibold truncate leading-tight">
                            {cmd.label}
                          </p>
                          <p className="text-[9.5px] text-slate-400 dark:text-slate-500 truncate leading-tight">
                            {cmd.description}
                          </p>
                        </div>
                      </button>
                    </Fragment>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

export interface BlockEditorHandle {
  applyFontSize: (sizePx: number) => boolean;
  applyInlineMark: (kind: InlineMarkKind) => boolean;
  applyTextColor: (color: EditorColorId | null) => boolean;
  applyHighlightColor: (color: EditorColorId | null) => boolean;
  focusHeadingText: (plainText: string) => boolean;
  findAndScrollToQuery: (
    query: string,
    opts?: { caseSensitive?: boolean; regex?: boolean; matchIndex?: number }
  ) => boolean;
  getLinkContext: () => {
    href: string;
    text: string;
    noteId: string | null;
    hasExistingLink: boolean;
  };
  upsertLink: (opts: { href: string; text?: string }) => boolean;
  removeLink: () => boolean;
  openInlineMath: () => boolean;
  clearInlineFormatting: () => boolean;
  insertTextAtCursor: (text: string) => boolean;
  importMarkdown?: (markdownText: string) => void;
  flush: () => void;
  restoreMarkdown: (nextMarkdown: string) => void;
  scrollAndHighlightBlockByLinkId: (linkId: string) => boolean;
  setBlockLinkId: (blockId: string, linkId: string | undefined) => boolean;
  getBlockTargetInfo: (blockId: string) => {
    blockId: string;
    blockIndex: number;
    type: BlockType;
    text: string;
    linkId?: string;
    checklist: string[];
  } | null;
}

export interface LinkableNoteSummary {
  id: string;
  title: string;
  body?: string;
  content?: string;
  notebookId: string | null;
  updatedAt: string;
  pinned?: boolean;
}

interface Props {
  noteId: string;
  markdown: string;
  readOnly?: boolean;
  safeMode?: boolean;
  onRequestUnlockEdit?: () => void;
  autoFullscreenCanvas?: boolean;
  onExitFullscreenCanvas?: () => void;
  noteTaskLinks?: Record<string, TaskLinkV1>;
  canSendToJivanos?: boolean;
  onRequestSendToJivanos?: (blockId: string) => void;
  onOpenInJivanos?: (linkId: string) => void;
  onRemoveTaskLink?: (blockId: string, linkId: string) => void;
  fontSize?: number;
  lineHeight?: number;
  textAlign?: 'left' | 'center' | 'right';
  allNotes?: LinkableNoteSummary[];
  onOpenLinkedNote?: (noteId: string) => void;
  onRequestEditLink?: (info: {
    href: string;
    text: string;
    noteId: string | null;
    tab: 'web' | 'note';
  }) => void;
  onChangeMarkdown: (nextMarkdown: string, meta?: MarkdownChangeMeta) => void;
  onBulkActivityChange?: (active: boolean) => void;
  insertBlockRequest?: {
    type: BlockType;
    listStyle?: ListStyleOption;
    canvasVisualMode?: 'spatial' | 'excaliself';
    studioStarter?: UnifiedStudioStarter;
    nonce: number;
  } | null;
  onActiveFontSizeChange?: (sizePx: number) => void;
  onActiveColorsChange?: (colors: {
    textColor: EditorColorId | null;
    highlightColor: EditorColorId | null;
  }) => void;
  onActiveMarksChange?: (marks: Partial<Record<InlineMarkKind, boolean>>) => void;
  onSaveCanvasAttachment?: (att: {
    id: string;
    filename: string;
    mimeType: string;
    size: number;
    dataUrl: string;
  }) => void;
}

export const BlockEditor = forwardRef<BlockEditorHandle, Props>(
  function BlockEditor(
    {
      noteId,
      markdown,
      readOnly: readOnlyProp = false,
      safeMode = false,
      onRequestUnlockEdit,
      autoFullscreenCanvas = false,
      onExitFullscreenCanvas,
      noteTaskLinks,
      canSendToJivanos = true,
      onRequestSendToJivanos,
      onOpenInJivanos,
      onRemoveTaskLink,
      fontSize = 15,
      lineHeight = 1.6,
      textAlign = 'left',
      allNotes = [],
      onOpenLinkedNote,
      onRequestEditLink,
      onChangeMarkdown,
      onBulkActivityChange,
      insertBlockRequest,
      onActiveFontSizeChange,
      onActiveColorsChange,
      onActiveMarksChange,
      onSaveCanvasAttachment,
    },
    ref
  ) {
  recordEditorRootRender();
  const readOnly = readOnlyProp || safeMode;
  const canSendToJivanosRef = useRef(canSendToJivanos);
  canSendToJivanosRef.current = canSendToJivanos;
  const onRequestSendToJivanosRef = useRef(onRequestSendToJivanos);
  onRequestSendToJivanosRef.current = onRequestSendToJivanos;
  const onOpenInJivanosRef = useRef(onOpenInJivanos);
  onOpenInJivanosRef.current = onOpenInJivanos;
  const onRemoveTaskLinkRef = useRef(onRemoveTaskLink);
  onRemoveTaskLinkRef.current = onRemoveTaskLink;
  const otherNotesForBlocks = useMemo(
    () =>
      allNotes
        .filter((n) => n.id !== noteId)
        .map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body || n.content || '',
        })),
    [allNotes, noteId]
  );

  const [blocks, setBlocks] = useState<EditorBlock[]>(() =>
    parseMarkdownToBlocks(markdown)
  );
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const focusedBlockIdRef = useRef<string | null>(null);
  focusedBlockIdRef.current = focusedBlockId;
  const [editingBlockKey, setEditingBlockKey] = useState<string | null>(null);
  const editingBlockKeyRef = useRef<string | null>(null);
  editingBlockKeyRef.current = editingBlockKey;
  const lastPointerTypeRef = useRef<'touch' | 'mouse' | 'pen'>('mouse');
  const [slashMenu, setSlashMenu] = useState<{
    blockId: string;
    query: string;
    activeIndex: number;
    openedByButton?: boolean;
    placement?: 'up' | 'down';
    maxHeight?: number;
    rect?: { top: number; bottom: number; left: number };
  } | null>(null);
  const slashMenuRef = useRef(slashMenu);
  slashMenuRef.current = slashMenu;
  const kbViewport = useKeyboardViewport();
  const [blockMenuId, setBlockMenuId] = useState<string | null>(null);
  const [blockMenuPoint, setBlockMenuPoint] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([]);
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);
  const selectionAnchorIdRef = useRef<string | null>(null);
  selectionAnchorIdRef.current = selectionAnchorId;
  const [nativeSelectionInfo, setNativeSelectionInfo] = useState<{
    startBlockId: string;
    endBlockId: string;
    isMultiBlock: boolean;
  } | null>(null);
  const [selectionCopied, setSelectionCopied] = useState(false);
  const [flashBlockId, setFlashBlockId] = useState<string | null>(null);
  const [linkCopiedBlockId, setLinkCopiedBlockId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const draggedIdRef = useRef<string | null>(null);
  draggedIdRef.current = draggedId;
  const [dropInsertSlot, setDropInsertSlot] = useState<number | null>(null);
  const [dropColumnTarget, setDropColumnTarget] =
    useState<DropColumnTarget | null>(null);
  const [dragGhost, setDragGhost] = useState<{
    y: number;
    label: string;
  } | null>(null);
  const [activeLinkBar, setActiveLinkBar] = useState<{
    anchorEl: HTMLAnchorElement;
    richEl: HTMLDivElement;
    href: string;
    text: string;
    noteId: string | null;
    top: number;
    left: number;
  } | null>(null);
  const [linkBarCopied, setLinkBarCopied] = useState(false);
  const editingLinkAnchorRef = useRef<HTMLAnchorElement | null>(null);
  const [inlineMathPopover, setInlineMathPopover] = useState<{
    richEl: HTMLDivElement;
    spanEl: HTMLSpanElement | null;
    tex: string;
    top: number;
    left: number;
  } | null>(null);
  const [codePasteToast, setCodePasteToast] = useState<{
    blockId: string;
    rawText: string;
  } | null>(null);
  const [pasteProgressHint, setPasteProgressHint] = useState<{
    label: string;
    pct: number;
  } | null>(null);

  const lastSerializedRef = useRef<string>(markdown);
  const prevPropMarkdownRef = useRef<string>(markdown);
  const lastNoteIdRef = useRef<string>(noteId);
  const activeNoteIdRef = useRef<string>(noteId);
  const inputRefs = useRef<
    Record<string, HTMLDivElement | HTMLTextAreaElement | HTMLInputElement | null>
  >({});
  const blockRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const menuTriggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const activeRichElRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const pendingFontSizeRef = useRef<number | null>(null);
  const blocksRef = useRef<EditorBlock[]>(blocks);
  const selectedBlockIdsRef = useRef<string[]>(selectedBlockIds);
  selectedBlockIdsRef.current = selectedBlockIds;
  const suppressNextGripClickRef = useRef<string | null>(null);
  const suppressGripContextMenuUntilRef = useRef<number>(0);
  const suppressNextSelectionSyncRef = useRef(false);
  const copyFeedbackTimerRef = useRef<number | null>(null);
  const codePasteToastTimerRef = useRef<number | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const cleanupCrossSelectRef = useRef<(() => void) | null>(null);
  const editorContainerRef = useRef<HTMLDivElement | null>(null);

  // Debounced Markdown emission & IME composition state
  const dirtyRef = useRef(false);
  const dirtyStructuralRef = useRef(false);
  const dirtyReplaceLastHistoryRef = useRef(false);
  const lastInputAtRef = useRef<number | null>(null);
  const hadIdleGap800Ref = useRef(false);
  const lastCommittedInputAtRef = useRef<number | null>(null);
  const isComposingRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const maxWaitTimerRef = useRef<number | null>(null);
  const pendingCodePasteBlockIdRef = useRef<string | null>(null);
  const pendingCodePasteEmittedRef = useRef(false);

  // Single-step paste staging & calm mutation state
  const pendingPasteQueueRef = useRef<{
    remaining: EditorBlock[];
    insertAfterId: string | null;
    selectAllOnComplete: boolean;
    replaceLastHistoryStep: boolean;
    startedAt?: number;
    totalBlocks?: number;
  } | null>(null);
  const pendingPasteTimerRef = useRef<{
    kind: 'idle' | 'timeout';
    handle: number;
  } | null>(null);
  const asyncPasteCancelRef = useRef<{ cancelled: boolean } | null>(null);
  const pendingAsyncPasteRef = useRef<{
    signal: { cancelled: boolean };
    payload: { plain: string; html: string };
    targetId?: string;
    originNoteId: string;
    originSnapshotText: string;
    originWasEmptyParagraph: boolean;
    startedAt: number;
  } | null>(null);
  const pasteProgressTimerRef = useRef<number | null>(null);
  const pasteHintHideTimerRef = useRef<number | null>(null);
  const pasteHintShownAtRef = useRef<number>(0);
  const pasteProgressLatestPctRef = useRef<number>(0.1);
  const pastingAttrReleaseTimerRef = useRef<number | null>(null);
  const bulkActiveRef = useRef<boolean>(false);
  const workerCancelFnRef = useRef<(() => void) | null>(null);

  // Long-note visible-block windowing state
  const blockHeightsRef = useRef<Map<string, number>>(new Map());
  const [windowRange, setWindowRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: 80,
  });
  const windowRangeRef = useRef(windowRange);
  windowRangeRef.current = windowRange;
  const scrollRafRef = useRef<number | null>(null);

  const disableAllRichEditingHosts = () => {
    const container = editorContainerRef.current;
    if (container) {
      container
        .querySelectorAll<HTMLElement>('[data-rich-block="true"][contenteditable="true"]')
        .forEach((nodeEl) => {
          nodeEl.contentEditable = 'false';
        });
    }
    if (editingBlockKeyRef.current !== null) {
      editingBlockKeyRef.current = null;
      setEditingBlockKey(null);
    }
  };

  useEffect(() => {
    if (readOnly) {
      editingBlockKeyRef.current = null;
      setEditingBlockKey(null);
      setActiveLinkBar(null);
    }
  }, [readOnly]);

  useEffect(() => {
    if (!activeLinkBar) return;
    const closeIfOutside = (e: Event) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('[data-link-action-bar="true"]')) return;
      if (target && activeLinkBar.anchorEl.contains(target)) return;
      setActiveLinkBar(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveLinkBar(null);
    };
    const onScroll = () => setActiveLinkBar(null);
    window.addEventListener('pointerdown', closeIfOutside, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('pointerdown', closeIfOutside, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [activeLinkBar]);

  const fontSizeRef = useRef(fontSize);
  fontSizeRef.current = fontSize;
  const activeCallbacksRef = useRef({
    onActiveFontSizeChange,
    onActiveColorsChange,
    onActiveMarksChange,
  });
  activeCallbacksRef.current = {
    onActiveFontSizeChange,
    onActiveColorsChange,
    onActiveMarksChange,
  };

  const captureSelectionFromEl = useCallback((el: HTMLDivElement) => {
    activeRichElRef.current = el;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const r = sel.getRangeAt(0);
      if (el.contains(r.commonAncestorContainer)) {
        savedRangeRef.current = r.cloneRange();
        const detected = readSelectionFontSize(el, fontSizeRef.current);
        activeCallbacksRef.current.onActiveFontSizeChange?.(detected);
        activeCallbacksRef.current.onActiveColorsChange?.(
          readSelectionInlineColors(el)
        );
        activeCallbacksRef.current.onActiveMarksChange?.(
          readSelectionInlineMarks(el)
        );
      }
    }
  }, []);

  useEffect(() => {
    const resolveBlockIdFromNode = (node: Node | null): string | null => {
      if (!node) return null;
      const el =
        node.nodeType === Node.ELEMENT_NODE
          ? (node as HTMLElement)
          : node.parentElement;
      return el?.closest<HTMLElement>('[data-block-id]')?.dataset.blockId ?? null;
    };

    const onSelChange = () => {
      if (suppressNextSelectionSyncRef.current) return;
      const sel = window.getSelection();
      const container = editorContainerRef.current;
      if (!sel || sel.rangeCount === 0) {
        setNativeSelectionInfo((prev) => (prev === null ? prev : null));
        return;
      }
      const r = sel.getRangeAt(0);
      const node = r.commonAncestorContainer;
      const host = (
        node.nodeType === Node.ELEMENT_NODE
          ? (node as HTMLElement)
          : node.parentElement
      )?.closest<HTMLDivElement>('[data-rich-block="true"]');
      if (host && container?.contains(host)) {
        activeRichElRef.current = host;
        savedRangeRef.current = r.cloneRange();
        const detected = readSelectionFontSize(host, fontSize);
        onActiveFontSizeChange?.(detected);
        onActiveColorsChange?.(readSelectionInlineColors(host));
        onActiveMarksChange?.(readSelectionInlineMarks(host));
      }

      if (sel.isCollapsed || !container) {
        setNativeSelectionInfo((prev) => (prev === null ? prev : null));
        return;
      }

      const startInside = container.contains(r.startContainer);
      const endInside = container.contains(r.endContainer);
      if (!startInside && !endInside) {
        setNativeSelectionInfo((prev) => (prev === null ? prev : null));
        return;
      }

      const startBlockId = resolveBlockIdFromNode(r.startContainer);
      const endBlockId = resolveBlockIdFromNode(r.endContainer);

      // CRITICAL FOR MOBILE (Android/iOS):
      // The moment a touch user selects a word (even while actively typing inside a contentEditable block),
      // remove the contentEditable="true" editing-host wall while keeping the exact DOM Range intact.
      // This lets Android's native green teardrop handles AND native "Select all" glide freely across ALL blocks!
      const isTouchDevice =
        lastPointerTypeRef.current === 'touch' ||
        (typeof window !== 'undefined' &&
          window.matchMedia?.('(pointer: coarse)').matches);

      if (!readOnly && isTouchDevice && editingBlockKeyRef.current !== null) {
        const savedStartContainer = r.startContainer;
        const savedStartOffset = r.startOffset;
        const savedEndContainer = r.endContainer;
        const savedEndOffset = r.endOffset;
        suppressNextSelectionSyncRef.current = true;
        disableAllRichEditingHosts();
        const restoreExactRange = () => {
          try {
            const liveSel = window.getSelection();
            if (
              liveSel &&
              document.contains(savedStartContainer) &&
              document.contains(savedEndContainer)
            ) {
              const nextRange = document.createRange();
              nextRange.setStart(savedStartContainer, savedStartOffset);
              nextRange.setEnd(savedEndContainer, savedEndOffset);
              liveSel.removeAllRanges();
              liveSel.addRange(nextRange);
            }
          } catch {
            // Ignore detached range errors
          }
        };
        restoreExactRange();
        window.requestAnimationFrame(() => {
          const liveSel = window.getSelection();
          if (!liveSel || liveSel.isCollapsed) {
            restoreExactRange();
          }
          window.setTimeout(() => {
            suppressNextSelectionSyncRef.current = false;
          }, 40);
        });
      }

      if (startBlockId && endBlockId) {
        const isMulti = startBlockId !== endBlockId;
        setNativeSelectionInfo((prev) =>
          prev &&
          prev.startBlockId === startBlockId &&
          prev.endBlockId === endBlockId &&
          prev.isMultiBlock === isMulti
            ? prev
            : {
                startBlockId,
                endBlockId,
                isMultiBlock: isMulti,
              }
        );
      } else {
        // E.g. Android native "Select all" started slightly before first block or ended after last block
        const cur = blocksRef.current;
        if (cur.length > 0) {
          const intersecting = cur.filter((b) => {
            const row = blockRowRefs.current[b.id];
            if (!row) return false;
            try {
              return r.intersectsNode(row);
            } catch {
              return false;
            }
          });
          if (intersecting.length > 0) {
            const sId = intersecting[0].id;
            const eId = intersecting[intersecting.length - 1].id;
            const isMulti = intersecting.length > 1;
            setNativeSelectionInfo((prev) =>
              prev &&
              prev.startBlockId === sId &&
              prev.endBlockId === eId &&
              prev.isMultiBlock === isMulti
                ? prev
                : {
                    startBlockId: sId,
                    endBlockId: eId,
                    isMultiBlock: isMulti,
                  }
            );
            return;
          }
        }
        setNativeSelectionInfo((prev) => (prev === null ? prev : null));
      }
    };
    document.addEventListener('selectionchange', onSelChange);
    return () => document.removeEventListener('selectionchange', onSelChange);
  }, [readOnly, fontSize, onActiveFontSizeChange, onActiveColorsChange, onActiveMarksChange]);

  const openInlineMathPopoverForEl = useCallback(
    (richEl: HTMLDivElement) => {
      if (readOnly) return;
      activeRichElRef.current = richEl;
      const sel = window.getSelection();
      let selectedText = '';
      let anchorRect: DOMRect | null = null;
      if (sel && sel.rangeCount > 0 && richEl.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        savedRangeRef.current = range.cloneRange();
        selectedText = range.toString().replace(/\u200B/g, '').trim();
        const rects = range.getClientRects();
        anchorRect =
          rects.length > 0 ? rects[0] : range.getBoundingClientRect();
      }
      if (!anchorRect || (anchorRect.width === 0 && anchorRect.height === 0)) {
        anchorRect = richEl.getBoundingClientRect();
      }
      const popW = 320;
      const clampedLeft = Math.max(
        12,
        Math.min(window.innerWidth - popW - 12, anchorRect.left)
      );
      const top =
        anchorRect.top > 190 ? anchorRect.top - 168 : anchorRect.bottom + 8;
      setActiveLinkBar(null);
      setInlineMathPopover({
        richEl,
        spanEl: null,
        tex: selectedText,
        top,
        left: clampedLeft,
      });
    },
    [readOnly]
  );

  useEffect(() => {
    if (!inlineMathPopover) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('[data-inline-math-popover="true"]')) return;
      if (
        inlineMathPopover.spanEl &&
        target?.closest('[data-inline-math]') === inlineMathPopover.spanEl
      ) {
        return;
      }
      setInlineMathPopover(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [inlineMathPopover]);

  const emittedMarkdownHistoryRef = useRef<string[]>([markdown]);
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const onChangeMarkdownRef = useRef(onChangeMarkdown);
  onChangeMarkdownRef.current = onChangeMarkdown;
  const onBulkActivityChangeRef = useRef(onBulkActivityChange);
  onBulkActivityChangeRef.current = onBulkActivityChange;

  const setPastingAttrActive = useCallback((active: boolean) => {
    const el = editorContainerRef.current;
    if (pastingAttrReleaseTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(pastingAttrReleaseTimerRef.current);
      pastingAttrReleaseTimerRef.current = null;
    }
    if (active) {
      el?.setAttribute('data-editor-pasting', 'true');
      return;
    }
    if (typeof window !== 'undefined') {
      pastingAttrReleaseTimerRef.current = window.setTimeout(() => {
        pastingAttrReleaseTimerRef.current = null;
        if (!pendingAsyncPasteRef.current && !pendingPasteQueueRef.current && !bulkActiveRef.current) {
          editorContainerRef.current?.removeAttribute('data-editor-pasting');
        }
      }, 32);
    } else {
      el?.removeAttribute('data-editor-pasting');
    }
  }, []);

  const setBulkActivity = useCallback(
    (active: boolean) => {
      setPastingAttrActive(active);
      if (bulkActiveRef.current === active) return;
      bulkActiveRef.current = active;
      onBulkActivityChangeRef.current?.(active);
    },
    [setPastingAttrActive]
  );

  const beginCalmMutation = useCallback(() => {
    recordEditorContentUpdate();
    setPastingAttrActive(true);
    setPastingAttrActive(false);
  }, [setPastingAttrActive]);

  const applyBlocksState = useCallback(
    (next: EditorBlock[], focusIndexHint?: number) => {
      blocksRef.current = next;
      if (next.length > BLOCK_WINDOW_THRESHOLD && typeof focusIndexHint === 'number' && focusIndexHint >= 0) {
        const clamped = Math.min(next.length - 1, Math.max(0, focusIndexHint));
        const nextStart = Math.max(0, clamped - BLOCK_WINDOW_OVERSCAN);
        const nextEnd = Math.min(next.length, Math.max(clamped + 25, nextStart + 40));
        setWindowRange((prev) =>
          prev.start === nextStart && prev.end === nextEnd
            ? prev
            : { start: nextStart, end: nextEnd }
        );
      }
      setBlocks(next);
    },
    []
  );

  const clearEmissionTimers = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (maxWaitTimerRef.current !== null) {
      window.clearTimeout(maxWaitTimerRef.current);
      maxWaitTimerRef.current = null;
    }
  }, []);

  const cancelPendingPasteTimer = useCallback(() => {
    const t = pendingPasteTimerRef.current;
    if (!t) return;
    pendingPasteTimerRef.current = null;
    if (
      t.kind === 'idle' &&
      typeof window !== 'undefined' &&
      typeof window.cancelIdleCallback === 'function'
    ) {
      window.cancelIdleCallback(t.handle);
    } else if (typeof window !== 'undefined') {
      window.clearTimeout(t.handle);
    }
  }, []);

  const schedulePasteProgressHint = useCallback((label: string) => {
    if (pasteProgressTimerRef.current !== null) {
      window.clearTimeout(pasteProgressTimerRef.current);
      pasteProgressTimerRef.current = null;
    }
    if (pasteHintHideTimerRef.current !== null) {
      window.clearTimeout(pasteHintHideTimerRef.current);
      pasteHintHideTimerRef.current = null;
    }
    pasteHintShownAtRef.current = 0;
    pasteProgressLatestPctRef.current = 0.08;
    pasteProgressTimerRef.current = window.setTimeout(() => {
      pasteProgressTimerRef.current = null;
      pasteHintShownAtRef.current = Date.now();
      setPasteProgressHint({
        label,
        pct: pasteProgressLatestPctRef.current,
      });
    }, PASTE_INDICATOR_DELAY_MS);
  }, []);

  const updatePasteProgressHint = useCallback((frac: number, label: string) => {
    const clamped = Math.max(0.08, Math.min(1, frac));
    pasteProgressLatestPctRef.current = clamped;
    if (pasteHintShownAtRef.current > 0) {
      setPasteProgressHint({ label, pct: clamped });
    }
  }, []);

  const clearPasteProgressHint = useCallback((immediate = false) => {
    if (pasteProgressTimerRef.current !== null) {
      window.clearTimeout(pasteProgressTimerRef.current);
      pasteProgressTimerRef.current = null;
    }
    if (pasteHintHideTimerRef.current !== null) {
      window.clearTimeout(pasteHintHideTimerRef.current);
      pasteHintHideTimerRef.current = null;
    }
    const shownAt = pasteHintShownAtRef.current;
    if (!immediate && shownAt > 0) {
      const elapsed = Date.now() - shownAt;
      const remainingHold = Math.max(0, PASTE_INDICATOR_MIN_HOLD_MS - elapsed);
      if (remainingHold > 0) {
        setPasteProgressHint((cur) => (cur ? { ...cur, pct: 1 } : null));
        pasteHintHideTimerRef.current = window.setTimeout(() => {
          pasteHintHideTimerRef.current = null;
          pasteHintShownAtRef.current = 0;
          setPasteProgressHint(null);
        }, remainingHold);
        return;
      }
    }
    pasteHintShownAtRef.current = 0;
    setPasteProgressHint(null);
  }, []);

  const drainPendingPasteChunksSync = useCallback((): boolean => {
    cancelPendingPasteTimer();
    clearPasteProgressHint(true);
    const pending = pendingPasteQueueRef.current;
    if (!pending || pending.remaining.length === 0) {
      pendingPasteQueueRef.current = null;
      return false;
    }
    const { remaining, insertAfterId, selectAllOnComplete, replaceLastHistoryStep } =
      pending;
    pendingPasteQueueRef.current = null;
    const cur = blocksRef.current;
    const afterIdx = insertAfterId
      ? cur.findIndex((b) => b.id === insertAfterId)
      : cur.length - 1;
    const insertAt = afterIdx >= 0 ? afterIdx + 1 : cur.length;
    const clonedRemaining = remaining.map(cloneBlockFresh);
    const next = cur.slice();
    next.splice(insertAt, 0, ...clonedRemaining);
    const lastIdx = insertAt + clonedRemaining.length - 1;
    applyBlocksState(next, lastIdx);
    recordEditorContentUpdate();
    dirtyRef.current = true;
    dirtyStructuralRef.current = true;
    if (replaceLastHistoryStep) {
      dirtyReplaceLastHistoryRef.current = true;
    }
    if (selectAllOnComplete) {
      setSelectedBlockIds((prev) =>
        Array.from(new Set([...prev, ...clonedRemaining.map((c) => c.id)]))
      );
    }
    return true;
  }, [applyBlocksState, cancelPendingPasteTimer, clearPasteProgressHint]);

  const scheduleNextPasteChunk = useCallback(() => {
    cancelPendingPasteTimer();
    if (!pendingPasteQueueRef.current || pendingPasteQueueRef.current.remaining.length === 0) {
      pendingPasteQueueRef.current = null;
      clearPasteProgressHint();
      setBulkActivity(false);
      return;
    }
    const runBatch = () => {
      pendingPasteTimerRef.current = null;
      const pending = pendingPasteQueueRef.current;
      if (!pending || pending.remaining.length === 0) {
        pendingPasteQueueRef.current = null;
        clearPasteProgressHint();
        setBulkActivity(false);
        return;
      }
      const chunk = pending.remaining.map(cloneBlockFresh);
      const cur = blocksRef.current;
      const afterIdx = pending.insertAfterId
        ? cur.findIndex((b) => b.id === pending.insertAfterId)
        : cur.length - 1;
      const insertAt = afterIdx >= 0 ? afterIdx + 1 : cur.length;
      const next = cur.slice();
      next.splice(insertAt, 0, ...chunk);
      const lastInsertedIdx = insertAt + chunk.length - 1;
      applyBlocksState(next, lastInsertedIdx);
      recordEditorContentUpdate();
      dirtyRef.current = true;
      dirtyStructuralRef.current = true;
      const replaceLast = pending.replaceLastHistoryStep;
      if (replaceLast) {
        dirtyReplaceLastHistoryRef.current = true;
      }
      if (pending.selectAllOnComplete) {
        setSelectedBlockIds((prev) =>
          Array.from(new Set([...prev, ...chunk.map((c) => c.id)]))
        );
      }
      pendingPasteQueueRef.current = null;
      clearPasteProgressHint();
      setBulkActivity(false);
      beginPerfContext('paste', 'serialize', 1500);
      const emitAfterChunk = () => {
        if (!dirtyRef.current) return;
        const md = serializeBlocksToMarkdown(blocksRef.current);
        dirtyRef.current = false;
        dirtyStructuralRef.current = false;
        dirtyReplaceLastHistoryRef.current = false;
        lastSerializedRef.current = md;
        emittedMarkdownHistoryRef.current = [
          ...emittedMarkdownHistoryRef.current.slice(-1),
          md,
        ];
        beginPerfContext('paste', 'render', 1500);
        onChangeMarkdownRef.current(md, {
          structural: true,
          lastInputAt: Date.now(),
          hadIdleGap800: false,
          replaceLastHistoryStep: replaceLast,
          targetNoteId: activeNoteIdRef.current,
        });
      };
      if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
        window.setTimeout(emitAfterChunk, 0);
      } else {
        emitAfterChunk();
      }
    };
    if (
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function'
    ) {
      const handle = window.requestAnimationFrame(runBatch);
      pendingPasteTimerRef.current = { kind: 'timeout', handle };
    } else if (typeof window !== 'undefined') {
      const handle = window.setTimeout(runBatch, 16);
      pendingPasteTimerRef.current = { kind: 'timeout', handle };
    }
  }, [applyBlocksState, cancelPendingPasteTimer, clearPasteProgressHint, setBulkActivity]);

  const pasteBlocksToEditorBlocksHelper = useCallback((pasted: PasteBlock[]): EditorBlock[] =>
    pasted.map((pb) => {
      const cleanText = stripLinkMarkers(pb.text);
      const created: EditorBlock = {
        id: makeId(),
        type: pb.type as BlockType,
        text: cleanText,
      };
      if (pb.type === 'todo' && typeof pb.checked === 'boolean') {
        created.checked = pb.checked;
      }
      if (pb.indent && pb.indent > 0) {
        created.indent = pb.indent;
      }
      if (pb.type === 'table' && pb.rows && pb.rows.length > 0) {
        created.rows = pb.rows;
      }
      if (pb.type === 'code') {
        created.language = normalizeCodeLanguage(pb.language || detectCodeLanguage(cleanText || ''));
      }
      if (pb.type === 'numbered' && typeof pb.listStart === 'number' && pb.listStart > 1) {
        created.listStart = pb.listStart;
      }
      if (pb.listStyle) {
        created.listStyle = pb.listStyle as ListStyleOption;
      }
      if (pb.type === 'callout') {
        created.calloutKind = pb.calloutKind || 'info';
      }
      if (pb.type === 'expense') {
        created.expenseCurrency = pb.expenseCurrency || '₹';
        created.expenseRows = pb.expenseRows
          ? pb.expenseRows.map((r) => ({ ...r, text: stripLinkMarkers(r.text), id: makeId() }))
          : [];
      }
      return created;
    }),
  []);

  const cancelActivePasteStaging = useCallback(
    (logCancel = true): boolean => {
      const pendingAsync = pendingAsyncPasteRef.current;
      if (!pendingAsync) return false;
      pendingAsyncPasteRef.current = null;
      pendingAsync.signal.cancelled = true;
      if (asyncPasteCancelRef.current === pendingAsync.signal) {
        asyncPasteCancelRef.current = null;
      }
      workerCancelFnRef.current?.();
      clearPasteProgressHint();
      setBulkActivity(false);
      if (logCancel) {
        recordBreadcrumb('cancel paste staging', 'editor');
        recordPasteEvent({
          formats: pendingAsync.payload.html ? ['text/plain', 'text/html'] : ['text/plain'],
          sizeBytes:
            (pendingAsync.payload.plain?.length ?? 0) +
            (pendingAsync.payload.html?.length ?? 0),
          lineCounts: { total: 0 },
          blocksCreated: 0,
          parseMs: Math.round((performance.now() - pendingAsync.startedAt) * 100) / 100,
          commits: 0,
          contentUpdates: 0,
          cancelled: true,
        });
      }
      return true;
    },
    [clearPasteProgressHint, setBulkActivity]
  );

  const flushPendingEmission = useCallback(
    (targetNoteIdOverride?: string, forceDuringComposition = true) => {
      clearEmissionTimers();
      if (isComposingRef.current && !forceDuringComposition) {
        return;
      }
      if (pendingAsyncPasteRef.current) {
        const pendingAsync = pendingAsyncPasteRef.current;
        pendingAsyncPasteRef.current = null;
        pendingAsync.signal.cancelled = true;
        if (asyncPasteCancelRef.current === pendingAsync.signal) {
          asyncPasteCancelRef.current = null;
        }
        workerCancelFnRef.current?.();
        clearPasteProgressHint(true);
        if (pendingAsync.originNoteId === activeNoteIdRef.current) {
          const stabilityBefore = getPasteStabilityMetrics();
          const res = parseClipboardPayload(pendingAsync.payload);
          if (res.blocks.length > 0) {
            const incomingBlocks = pasteBlocksToEditorBlocksHelper(res.blocks);
            const cur = blocksRef.current;
            const foundIdx = pendingAsync.targetId
              ? cur.findIndex((b) => b.id === pendingAsync.targetId)
              : Math.max(0, cur.length - 1);
            const idx = foundIdx >= 0 ? foundIdx : Math.max(0, cur.length - 1);
            const targetBlk = cur[idx];
            const replaceEmpty =
              targetBlk &&
              targetBlk.type === 'paragraph' &&
              stripInlineFormatting(targetBlk.text).trim() === '' &&
              pendingAsync.originWasEmptyParagraph;
            const next = cur.slice();
            if (replaceEmpty) {
              next.splice(idx, 1, ...incomingBlocks);
            } else if (
              targetBlk &&
              targetBlk.text !== pendingAsync.originSnapshotText
            ) {
              // User typed in target block while staging: keep pasted blocks at origin point and preserve live typed block right after
              next.splice(idx, 0, ...incomingBlocks);
            } else {
              next.splice(idx + 1, 0, ...incomingBlocks);
            }
            const focusIdx = replaceEmpty ? idx + incomingBlocks.length - 1 : idx + incomingBlocks.length;
            applyBlocksState(next, focusIdx);
            recordEditorContentUpdate();
            dirtyRef.current = true;
            dirtyStructuralRef.current = true;
          }
          const stabilityAfter = getPasteStabilityMetrics();
          logPasteResult(res, {
            commits: res.blocks.length > 0 ? 1 : 0,
            contentUpdates: Math.max(
              res.blocks.length > 0 ? 1 : 0,
              stabilityAfter.editorContentUpdates - stabilityBefore.editorContentUpdates
            ),
            rootRenders:
              stabilityAfter.editorRootRenders - stabilityBefore.editorRootRenders,
            layoutShift: Math.max(
              getRecentLayoutShiftScore() - stabilityBefore.layoutShiftScore,
              0
            ),
          });
        }
        setBulkActivity(false);
      }
      if (pendingPasteQueueRef.current) {
        drainPendingPasteChunksSync();
        setBulkActivity(false);
      }
      if (!dirtyRef.current) return;

      const noteTargetId = targetNoteIdOverride ?? activeNoteIdRef.current;
      const isActiveNote = noteTargetId === activeNoteIdRef.current;
      const md = serializeBlocksToMarkdown(blocksRef.current);
      const structural = dirtyStructuralRef.current;
      const replaceLastHistoryStep = dirtyReplaceLastHistoryRef.current;
      const lastInputAt = lastInputAtRef.current ?? Date.now();
      const hadIdleGap800 = hadIdleGap800Ref.current;

      dirtyRef.current = false;
      dirtyStructuralRef.current = false;
      dirtyReplaceLastHistoryRef.current = false;
      hadIdleGap800Ref.current = false;
      lastCommittedInputAtRef.current = lastInputAt;

      if (isActiveNote) {
        lastSerializedRef.current = md;
        emittedMarkdownHistoryRef.current = [
          ...emittedMarkdownHistoryRef.current.slice(-1),
          md,
        ];
        if (
          pendingCodePasteBlockIdRef.current &&
          blocksRef.current.some((b) => b.id === pendingCodePasteBlockIdRef.current)
        ) {
          pendingCodePasteEmittedRef.current = true;
        }
      }

      onChangeMarkdownRef.current(md, {
        structural,
        lastInputAt,
        hadIdleGap800,
        replaceLastHistoryStep,
        targetNoteId: noteTargetId,
      });
    },
    [
      applyBlocksState,
      clearEmissionTimers,
      clearPasteProgressHint,
      drainPendingPasteChunksSync,
      pasteBlocksToEditorBlocksHelper,
      setBulkActivity,
    ]
  );

  const scheduleDebouncedEmission = useCallback(
    (opts?: { structural?: boolean; replaceLastHistoryStep?: boolean }) => {
      if (readOnlyRef.current) return;
      const now = Date.now();
      const prevTs = lastInputAtRef.current ?? lastCommittedInputAtRef.current;
      if (prevTs !== null && now - prevTs >= 800) {
        hadIdleGap800Ref.current = true;
      }
      lastInputAtRef.current = now;
      dirtyRef.current = true;
      if (opts?.structural) {
        dirtyStructuralRef.current = true;
      }
      if (opts?.replaceLastHistoryStep) {
        dirtyReplaceLastHistoryRef.current = true;
      }
      if (isComposingRef.current) {
        return;
      }

      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      const pauseProfile = getTypingPauseProfile();
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        beginPerfContext('typing-debounced-work', 'render', 1000);
        flushPendingEmission(undefined, false);
      }, pauseProfile.editorDebounceMs);

      if (maxWaitTimerRef.current === null) {
        maxWaitTimerRef.current = window.setTimeout(() => {
          maxWaitTimerRef.current = null;
          beginPerfContext('typing-debounced-work', 'render', 1000);
          flushPendingEmission(undefined, false);
        }, pauseProfile.editorMaxWaitMs);
      }
    },
    [flushPendingEmission]
  );

  const commitBlocks = useCallback(
    (
      next: EditorBlock[],
      opts?: {
        structural?: boolean;
        flushImmediate?: boolean;
        replaceLastHistoryStep?: boolean;
        focusIndexHint?: number;
        calmMutation?: boolean;
      }
    ) => {
      if (readOnlyRef.current) return;
      const safeNext =
        next.length > 0
          ? next
          : [{ id: makeId(), type: 'paragraph' as BlockType, text: '' }];
      if (opts?.calmMutation) {
        beginCalmMutation();
      }
      applyBlocksState(safeNext, opts?.focusIndexHint);
      const now = Date.now();
      const prevTs = lastInputAtRef.current ?? lastCommittedInputAtRef.current;
      if (prevTs !== null && now - prevTs >= 800) {
        hadIdleGap800Ref.current = true;
      }
      lastInputAtRef.current = now;
      dirtyRef.current = true;
      dirtyStructuralRef.current = opts?.structural ?? true;
      if (opts?.replaceLastHistoryStep) {
        dirtyReplaceLastHistoryRef.current = true;
      }
      if (opts?.flushImmediate !== false) {
        if (getActivePerfContext().action !== 'paste') {
          beginPerfContext('typing', 'render', 1000);
        }
        flushPendingEmission(undefined, true);
      } else {
        if (getActivePerfContext().action !== 'paste') {
          beginPerfContext('typing', 'render', 1500);
        }
        scheduleDebouncedEmission({
          structural: opts?.structural ?? true,
          replaceLastHistoryStep: opts?.replaceLastHistoryStep,
        });
      }
    },
    [applyBlocksState, beginCalmMutation, flushPendingEmission, scheduleDebouncedEmission]
  );

  const syncDomForRestoredBlocks = useCallback((merged: EditorBlock[]) => {
    for (const blk of merged) {
      const el = inputRefs.current[blk.id];
      if (el && el.dataset.richBlock === 'true') {
        const currentDomStored = domElementToStoredInlineText(el).replace(/\u200B/g, '');
        if (currentDomStored !== blk.text) {
          el.innerHTML = markdownInlineToSafeHtml(blk.text);
          const isEmpty =
            stripInlineFormatting(blk.text).trim().length === 0 ? 'true' : 'false';
          el.dataset.empty = isEmpty;
          const rowEl = el.closest('[data-block-id]') as HTMLElement | null;
          if (rowEl) {
            rowEl.dataset.rowEmpty = isEmpty;
          }
        }
      }
    }
  }, []);

  const restoreBlocksFromMarkdown = useCallback(
    (nextMarkdown: string) => {
      clearEmissionTimers();
      cancelPendingPasteTimer();
      clearPasteProgressHint(true);
      if (asyncPasteCancelRef.current) {
        asyncPasteCancelRef.current.cancelled = true;
        asyncPasteCancelRef.current = null;
      }
      workerCancelFnRef.current?.();
      pendingAsyncPasteRef.current = null;
      pendingPasteQueueRef.current = null;
      isComposingRef.current = false;
      dirtyRef.current = false;
      dirtyStructuralRef.current = false;
      dirtyReplaceLastHistoryRef.current = false;
      hadIdleGap800Ref.current = false;
      pendingCodePasteBlockIdRef.current = null;
      pendingCodePasteEmittedRef.current = false;
      setCodePasteToast(null);
      lastSerializedRef.current = nextMarkdown;
      prevPropMarkdownRef.current = nextMarkdown;
      emittedMarkdownHistoryRef.current = [
        ...emittedMarkdownHistoryRef.current.slice(-1),
        nextMarkdown,
      ];
      const prev = blocksRef.current;
      const parsed = parseMarkdownToBlocks(nextMarkdown);
      const merged = parsed.map((blk, idx) => {
        const prevBlk = prev[idx];
        if (prevBlk && prevBlk.type === blk.type) {
          return { ...blk, id: prevBlk.id };
        }
        return blk;
      });
      beginCalmMutation();
      syncDomForRestoredBlocks(merged);
      const keepIdx =
        merged.length > BLOCK_WINDOW_THRESHOLD
          ? Math.min(merged.length - 1, windowRangeRef.current.start)
          : undefined;
      applyBlocksState(merged, keepIdx);
      setBulkActivity(false);
      setSlashMenu(null);
      setBlockMenuId(null);
      setSelectedBlockIds([]);
      setSelectionAnchorId(null);
      setNativeSelectionInfo(null);
    },
    [
      applyBlocksState,
      beginCalmMutation,
      cancelPendingPasteTimer,
      clearEmissionTimers,
      clearPasteProgressHint,
      setBulkActivity,
      syncDomForRestoredBlocks,
    ]
  );

  useEffect(() => {
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pendingAsyncPasteRef.current) {
        e.preventDefault();
        e.stopPropagation();
        cancelActivePasteStaging(true);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingEmission(undefined, true);
      }
    };
    const onPageHide = () => {
      flushPendingEmission(undefined, true);
    };
    window.addEventListener('keydown', onWindowKeyDown, true);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('keydown', onWindowKeyDown, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      if (pasteProgressTimerRef.current !== null) {
        window.clearTimeout(pasteProgressTimerRef.current);
        pasteProgressTimerRef.current = null;
      }
      if (pasteHintHideTimerRef.current !== null) {
        window.clearTimeout(pasteHintHideTimerRef.current);
        pasteHintHideTimerRef.current = null;
      }
      if (pastingAttrReleaseTimerRef.current !== null) {
        window.clearTimeout(pastingAttrReleaseTimerRef.current);
        pastingAttrReleaseTimerRef.current = null;
      }
      if (dirtyRef.current || pendingPasteQueueRef.current || pendingAsyncPasteRef.current) {
        flushPendingEmission(activeNoteIdRef.current, true);
      } else {
        clearEmissionTimers();
        cancelPendingPasteTimer();
      }
      setBulkActivity(false);
    };
  }, [
    cancelActivePasteStaging,
    cancelPendingPasteTimer,
    clearEmissionTimers,
    flushPendingEmission,
    setBulkActivity,
  ]);

  useImperativeHandle(
    ref,
    () => {
      const resolveActiveRichEl = (): HTMLDivElement | null => {
        let targetEl = activeRichElRef.current;
        if (!targetEl || !document.contains(targetEl)) {
          const candidate = focusedBlockId
            ? inputRefs.current[focusedBlockId]
            : Object.values(inputRefs.current).find(
                (el) => el instanceof HTMLDivElement && el.dataset.richBlock === 'true'
              );
          if (candidate instanceof HTMLDivElement && candidate.dataset.richBlock === 'true') {
            targetEl = candidate;
          }
        }
        if (targetEl && document.contains(targetEl)) {
          if (!readOnly && targetEl.contentEditable !== 'true') {
            targetEl.contentEditable = 'true';
            const ownerBlockId =
              targetEl.closest<HTMLElement>('[data-block-id]')?.dataset.blockId ??
              null;
            if (ownerBlockId && editingBlockKeyRef.current !== ownerBlockId) {
              editingBlockKeyRef.current = ownerBlockId;
              setEditingBlockKey(ownerBlockId);
            }
          }
          return targetEl;
        }
        return null;
      };

      const syncAfterInlineMutation = (targetEl: HTMLDivElement) => {
        activeRichElRef.current = targetEl;
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          savedRangeRef.current = sel.getRangeAt(0).cloneRange();
        }
        targetEl.dispatchEvent(new Event('input', { bubbles: true }));
        dirtyStructuralRef.current = true;
        flushPendingEmission(undefined, true);
        onActiveFontSizeChange?.(readSelectionFontSize(targetEl, fontSize));
        onActiveColorsChange?.(readSelectionInlineColors(targetEl));
        onActiveMarksChange?.(readSelectionInlineMarks(targetEl));
      };

      return {
        applyFontSize(sizePx: number): boolean {
          if (readOnly) return false;
          const targetEl = resolveActiveRichEl();
          if (!targetEl) {
            pendingFontSizeRef.current = sizePx;
            onActiveFontSizeChange?.(sizePx);
            return false;
          }

          const applied = applyFontSizeAtSelection(
            targetEl,
            sizePx,
            savedRangeRef.current
          );
          if (applied) {
            syncAfterInlineMutation(targetEl);
            onActiveFontSizeChange?.(sizePx);
          }
          return applied;
        },

        applyInlineMark(kind: InlineMarkKind): boolean {
          if (readOnly) return false;
          const targetEl = resolveActiveRichEl();
          if (!targetEl) return false;
          const applied = applyInlineMarkAtSelection(
            targetEl,
            kind,
            savedRangeRef.current
          );
          if (applied) {
            syncAfterInlineMutation(targetEl);
          }
          return applied;
        },

        applyTextColor(color: EditorColorId | null): boolean {
          if (readOnly) return false;
          const targetEl = resolveActiveRichEl();
          if (!targetEl) return false;
          const applied = applyTextColorAtSelection(
            targetEl,
            color,
            savedRangeRef.current
          );
          if (applied) {
            syncAfterInlineMutation(targetEl);
          }
          return applied;
        },

        applyHighlightColor(color: EditorColorId | null): boolean {
          if (readOnly) return false;
          const targetEl = resolveActiveRichEl();
          if (!targetEl) return false;
          const applied = applyHighlightColorAtSelection(
            targetEl,
            color,
            savedRangeRef.current
          );
          if (applied) {
            syncAfterInlineMutation(targetEl);
          }
          return applied;
        },

        focusHeadingText(plainText: string): boolean {
          const needle = plainText.trim();
          const cur = blocksRef.current;
          const idx = cur.findIndex((b) => {
            if (!b.type.startsWith('h') && !b.type.startsWith('toggle_h')) return false;
            return stripInlineFormatting(b.text).trim() === needle;
          });
          if (idx >= 0) {
            const targetId = cur[idx].id;
            if (cur.length > BLOCK_WINDOW_THRESHOLD) {
              const start = Math.max(0, idx - 25);
              const end = Math.min(cur.length, idx + 45);
              setWindowRange({ start, end });
            }
            const scrollAndFocus = () => {
              const el = inputRefs.current[targetId];
              if (el) {
                el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
                el.focus();
              }
            };
            if (inputRefs.current[targetId]) {
              scrollAndFocus();
            } else {
              window.requestAnimationFrame(scrollAndFocus);
            }
            return true;
          }
          for (const el of Object.values(inputRefs.current)) {
            if (!el) continue;
            const content =
              el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
                ? el.value.trim()
                : (el.textContent || '').replace(/\u200B/g, '').trim();
            if (content === needle) {
              el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
              el.focus();
              return true;
            }
          }
          return false;
        },

        findAndScrollToQuery(
          query: string,
          opts?: { caseSensitive?: boolean; regex?: boolean; matchIndex?: number }
        ): boolean {
          const q = query.trim();
          if (!q) return false;
          let rx: RegExp;
          try {
            const pattern = opts?.regex
              ? q
              : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            rx = new RegExp(pattern, opts?.caseSensitive ? '' : 'i');
          } catch {
            return false;
          }
          const cur = blocksRef.current;
          const matchingIndices: number[] = [];
          for (let i = 0; i < cur.length; i += 1) {
            const b = cur[i];
            if (rx.test(b.text || '') || (b.childrenText && rx.test(b.childrenText))) {
              matchingIndices.push(i);
            }
          }
          if (matchingIndices.length === 0) return false;
          const pick =
            matchingIndices[
              Math.abs(opts?.matchIndex ?? 0) % matchingIndices.length
            ];
          const targetId = cur[pick].id;
          if (cur.length > BLOCK_WINDOW_THRESHOLD) {
            setWindowRange({
              start: Math.max(0, pick - 20),
              end: Math.min(cur.length, pick + 40),
            });
          }
          setFlashBlockId(targetId);
          window.setTimeout(() => {
            setFlashBlockId((prev) => (prev === targetId ? null : prev));
          }, 900);
          window.requestAnimationFrame(() => {
            const rowEl = blockRowRefs.current[targetId];
            rowEl?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
          });
          return true;
        },

        getLinkContext() {
          const targetEl = resolveActiveRichEl();
          if (!targetEl) {
            return { href: '', text: '', noteId: null, hasExistingLink: false };
          }
          const explicitAnchor =
            editingLinkAnchorRef.current &&
            targetEl.contains(editingLinkAnchorRef.current)
              ? editingLinkAnchorRef.current
              : null;
          if (explicitAnchor) {
            const href = explicitAnchor.getAttribute('href') || '';
            return {
              href,
              text: (explicitAnchor.textContent || '').replace(/\u200B/g, ''),
              noteId: extractNoteLinkId(href),
              hasExistingLink: true,
            };
          }
          const info = getLinkInfoAtSelection(targetEl, savedRangeRef.current);
          if (info.anchorEl) {
            editingLinkAnchorRef.current = info.anchorEl;
          }
          return {
            href: info.href,
            text: info.text,
            noteId: info.noteId,
            hasExistingLink: Boolean(info.anchorEl),
          };
        },

        upsertLink(opts: { href: string; text?: string }): boolean {
          if (readOnly) return false;
          const targetEl = resolveActiveRichEl();
          if (!targetEl) return false;
          const anchorEl =
            editingLinkAnchorRef.current &&
            targetEl.contains(editingLinkAnchorRef.current)
              ? editingLinkAnchorRef.current
              : null;
          const applied = upsertLinkAtSelection(
            targetEl,
            { href: opts.href, text: opts.text, anchorEl },
            savedRangeRef.current
          );
          editingLinkAnchorRef.current = null;
          setActiveLinkBar(null);
          if (applied) {
            syncAfterInlineMutation(targetEl);
          }
          return applied;
        },

        removeLink(): boolean {
          if (readOnly) return false;
          const targetEl = resolveActiveRichEl();
          if (!targetEl) return false;
          const anchorEl =
            editingLinkAnchorRef.current &&
            targetEl.contains(editingLinkAnchorRef.current)
              ? editingLinkAnchorRef.current
              : null;
          const removed = removeLinkAtSelection(
            targetEl,
            anchorEl,
            savedRangeRef.current
          );
          editingLinkAnchorRef.current = null;
          setActiveLinkBar(null);
          if (removed) {
            syncAfterInlineMutation(targetEl);
          }
          return removed;
        },

        openInlineMath(): boolean {
          if (readOnly) return false;
          const targetEl = resolveActiveRichEl();
          if (!targetEl) return false;
          openInlineMathPopoverForEl(targetEl);
          return true;
        },

        clearInlineFormatting(): boolean {
          if (readOnly) return false;
          const targetEl = resolveActiveRichEl();
          if (!targetEl) return false;
          const sel = window.getSelection();
          if (savedRangeRef.current && sel) {
            try {
              sel.removeAllRanges();
              sel.addRange(savedRangeRef.current);
            } catch {
              // ignore
            }
          }
          if (sel && sel.rangeCount > 0 && !sel.isCollapsed && targetEl.contains(sel.anchorNode)) {
            const range = sel.getRangeAt(0);
            const plain = range.toString().replace(/\u200B/g, '');
            range.deleteContents();
            const textNode = document.createTextNode(plain);
            range.insertNode(textNode);
            range.selectNodeContents(textNode);
            sel.removeAllRanges();
            sel.addRange(range);
          } else {
            const plainAll = (targetEl.textContent || '').replace(/\u200B/g, '');
            targetEl.textContent = plainAll;
          }
          syncAfterInlineMutation(targetEl);
          return true;
        },

        insertTextAtCursor(text: string): boolean {
          if (readOnly || !text) return false;
          const targetEl = resolveActiveRichEl();
          if (!targetEl) return false;
          if (targetEl.contentEditable !== 'true') {
            targetEl.contentEditable = 'true';
          }
          targetEl.focus();
          const sel = window.getSelection();
          if (savedRangeRef.current && sel && targetEl.contains(savedRangeRef.current.startContainer)) {
            try {
              sel.removeAllRanges();
              sel.addRange(savedRangeRef.current);
            } catch {
              // ignore
            }
          }
          if (sel && sel.rangeCount > 0 && targetEl.contains(sel.anchorNode)) {
            const range = sel.getRangeAt(0);
            range.deleteContents();
            const tn = document.createTextNode(text);
            range.insertNode(tn);
            range.setStartAfter(tn);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
          } else {
            targetEl.appendChild(document.createTextNode(text));
          }
          syncAfterInlineMutation(targetEl);
          return true;
        },

        flush(): void {
          flushPendingEmission(activeNoteIdRef.current, true);
        },

        restoreMarkdown(nextMarkdown: string): void {
          restoreBlocksFromMarkdown(nextMarkdown);
        },

        importMarkdown(markdownText: string): void {
          if (readOnlyRef.current || !markdownText) return;
          const cur = blocksRef.current;
          const targetId = focusedBlockIdRef.current ?? cur[cur.length - 1]?.id;
          handlePasteExternalPayload({ plain: markdownText, html: '' }, targetId);
        },

        scrollAndHighlightBlockByLinkId(linkId: string): boolean {
          if (!isValidLinkId(linkId)) return false;
          const cur = blocksRef.current;
          const idx = cur.findIndex((b) => b.linkId === linkId);
          if (idx < 0) return false;
          const targetId = cur[idx].id;
          if (cur.length > BLOCK_WINDOW_THRESHOLD) {
            setWindowRange({
              start: Math.max(0, idx - 20),
              end: Math.min(cur.length, idx + 40),
            });
          }
          setFlashBlockId(targetId);
          window.setTimeout(() => {
            setFlashBlockId((prev) => (prev === targetId ? null : prev));
          }, 1500);
          window.requestAnimationFrame(() => {
            const rowEl = blockRowRefs.current[targetId];
            rowEl?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
          });
          return true;
        },

        setBlockLinkId(blockId: string, linkId: string | undefined): boolean {
          if (readOnlyRef.current) return false;
          const cur = blocksRef.current;
          const target = cur.find((b) => b.id === blockId);
          if (!target) return false;
          const next = cur.map((b) => {
            if (b.id !== blockId) return b;
            const copy = { ...b };
            if (linkId && isValidLinkId(linkId)) {
              copy.linkId = linkId;
            } else {
              delete copy.linkId;
            }
            return copy;
          });
          commitBlocks(next, { structural: true, flushImmediate: true });
          return true;
        },

        getBlockTargetInfo(blockId: string) {
          const cur = blocksRef.current;
          const idx = cur.findIndex((b) => b.id === blockId);
          if (idx < 0) return null;
          const b = cur[idx];
          if (!ALLOWED_LINK_BLOCK_TYPES.has(b.type)) return null;
          const baseIndent = b.indent ?? 0;
          const checklist: string[] = [];
          for (let j = idx + 1; j < cur.length; j += 1) {
            const child = cur[j];
            if (child.type !== 'todo' || (child.indent ?? 0) <= baseIndent) break;
            const cleaned = stripInlineFormatting(stripLinkMarkers(child.text)).trim();
            if (cleaned) {
              checklist.push(cleaned);
              if (checklist.length >= 50) break;
            }
          }
          return {
            blockId: b.id,
            blockIndex: idx,
            type: b.type,
            text: stripInlineFormatting(stripLinkMarkers(b.text)),
            linkId: b.linkId,
            checklist,
          };
        },
      };
    },
    [
      readOnly,
      focusedBlockId,
      fontSize,
      onActiveFontSizeChange,
      onActiveColorsChange,
      onActiveMarksChange,
      openInlineMathPopoverForEl,
      flushPendingEmission,
      restoreBlocksFromMarkdown,
      commitBlocks,
    ]
  );

  useEffect(() => {
    const switchedNote = noteId !== lastNoteIdRef.current;
    if (switchedNote) {
      const prevNoteId = lastNoteIdRef.current;
      if (dirtyRef.current || pendingAsyncPasteRef.current || pendingPasteQueueRef.current) {
        flushPendingEmission(prevNoteId, true);
      } else {
        clearEmissionTimers();
      }
      isComposingRef.current = false;
      lastNoteIdRef.current = noteId;
      activeNoteIdRef.current = noteId;
      lastSerializedRef.current = markdown;
      prevPropMarkdownRef.current = markdown;
      emittedMarkdownHistoryRef.current = [markdown];
      pendingCodePasteBlockIdRef.current = null;
      pendingCodePasteEmittedRef.current = false;
      setCodePasteToast(null);
      applyBlocksState(parseMarkdownToBlocks(markdown));
      setSlashMenu(null);
      setBlockMenuId(null);
      setSelectedBlockIds([]);
      setSelectionAnchorId(null);
      setNativeSelectionInfo(null);
      editingBlockKeyRef.current = null;
      setEditingBlockKey(null);
      return;
    }

    if (markdown === prevPropMarkdownRef.current) {
      return;
    }
    prevPropMarkdownRef.current = markdown;

    if (markdown === lastSerializedRef.current) {
      return;
    }
    if (emittedMarkdownHistoryRef.current.includes(markdown)) {
      return;
    }
    if (dirtyRef.current) {
      const pendingMd = serializeBlocksToMarkdown(blocksRef.current);
      if (markdown === pendingMd || markdown === lastSerializedRef.current) {
        return;
      }
    }

    clearEmissionTimers();
    dirtyRef.current = false;
    dirtyStructuralRef.current = false;
    dirtyReplaceLastHistoryRef.current = false;
    hadIdleGap800Ref.current = false;
    lastSerializedRef.current = markdown;
    emittedMarkdownHistoryRef.current = [
      ...emittedMarkdownHistoryRef.current.slice(-1),
      markdown,
    ];
    const prev = blocksRef.current;
    const parsed = parseMarkdownToBlocks(markdown);
    const merged = parsed.map((blk, idx) => {
      const prevBlk = prev[idx];
      if (prevBlk && prevBlk.type === blk.type) {
        return { ...blk, id: prevBlk.id };
      }
      return blk;
    });
    beginCalmMutation();
    syncDomForRestoredBlocks(merged);
    applyBlocksState(merged);
    setSlashMenu(null);
    setBlockMenuId(null);
    setSelectedBlockIds([]);
    setSelectionAnchorId(null);
    setNativeSelectionInfo(null);
  }, [noteId, markdown, applyBlocksState, beginCalmMutation, clearEmissionTimers, flushPendingEmission, syncDomForRestoredBlocks]);

  const focusBlock = (
    id: string,
    opts?: { preventScroll?: boolean; scrollOnceAfterCommit?: boolean }
  ) => {
    const cur = blocksRef.current;
    if (cur.length > BLOCK_WINDOW_THRESHOLD && !opts?.preventScroll) {
      const idx = cur.findIndex((b) => b.id === id);
      if (idx >= 0) {
        const wr = windowRangeRef.current;
        if (idx < wr.start || idx >= wr.end) {
          setWindowRange({
            start: Math.max(0, idx - 20),
            end: Math.min(cur.length, idx + 40),
          });
        }
      }
    }
    setFocusedBlockId(id);
    if (!readOnly) {
      editingBlockKeyRef.current = id;
      setEditingBlockKey(id);
    }
    window.requestAnimationFrame(() => {
      const el = inputRefs.current[id] ?? inputRefs.current[`${id}:col0`];
      if (!el) return;
      if (el instanceof HTMLDivElement && el.dataset.richBlock === 'true' && !readOnly) {
        el.contentEditable = 'true';
      }
      try {
        el.focus({ preventScroll: opts?.preventScroll ?? false });
      } catch {
        el.focus();
      }
      if (opts?.scrollOnceAfterCommit) {
        const rowEl = blockRowRefs.current[id] ?? el;
        rowEl.scrollIntoView?.({ block: 'nearest' });
      }
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
        const len = el.value.length;
        el.setSelectionRange(len, len);
      } else {
        const sel = window.getSelection();
        if (sel) {
          const r = document.createRange();
          r.selectNodeContents(el);
          r.collapse(false);
          sel.removeAllRanges();
          sel.addRange(r);
          activeRichElRef.current = el;
          savedRangeRef.current = r.cloneRange();
        }
      }
    });
  };

  const createBlockOfType = (
    type: BlockType,
    text = '',
    listStyle?: ListStyleOption,
    canvasVisualMode?: 'spatial' | 'excaliself',
    studioStarter?: UnifiedStudioStarter
  ): EditorBlock => {
    if (type === 'table') {
      return {
        id: makeId(),
        type: 'table',
        text: '',
        rows: [
          ['Column 1', 'Column 2', 'Column 3'],
          ['', '', ''],
        ],
      };
    }
    if (type === 'expense') {
      return {
        id: makeId(),
        type: 'expense',
        text: '',
        expenseCurrency: '₹',
        expenseRows: [
          { id: makeId(), text: text || 'Groceries - ₹450', checked: false },
          { id: makeId(), text: 'Utilities - ₹1200', checked: false },
        ],
      };
    }
    if (type === 'sketch') {
      return { id: makeId(), type: 'sketch', text: '', strokes: [] };
    }
    if (type === 'voice') {
      return { id: makeId(), type: 'voice', text: 'Voice Memo' };
    }
    if (type === 'video') {
      return { id: makeId(), type: 'video', text: '' };
    }
    if (type === 'mindmap') {
      return {
        id: makeId(),
        type: 'mindmap',
        text: JSON.stringify(createDefaultMindMapRoot()),
      };
    }
    if (type === 'chart') {
      return {
        id: makeId(),
        type: 'chart',
        text: JSON.stringify(createDefaultChartPayload()),
      };
    }
    if (type === 'toc') {
      return { id: makeId(), type: 'toc', text: '' };
    }
    if (type === 'bookmark') {
      return { id: makeId(), type: 'bookmark', text: '' };
    }
    if (type === 'embed') {
      return { id: makeId(), type: 'embed', text: '' };
    }
    if (type === 'mermaid') {
      return {
        id: makeId(),
        type: 'mermaid',
        text: 'graph LR\n  A[Idea] --> B[Action]\n  B --> C[Done]',
      };
    }
    if (type === 'pdf') {
      return {
        id: makeId(),
        type: 'pdf',
        text: JSON.stringify({ title: 'Document.pdf', url: '' }),
      };
    }
    if (type === 'include') {
      return {
        id: makeId(),
        type: 'include',
        text: JSON.stringify({ noteId: '', heading: '' }),
      };
    }
    if (type === 'tabs') {
      return {
        id: makeId(),
        type: 'tabs',
        text: JSON.stringify(createDefaultTabsPayload()),
      };
    }
    if (type === 'canvas') {
      return {
        id: makeId(),
        type: 'canvas',
        text: JSON.stringify(
          canvasVisualMode === 'spatial'
            ? createDefaultCanvasPayload()
            : createDefaultExcaliselfCanvasPayload(studioStarter || 'blank')
        ),
      };
    }
    if (type === 'network') {
      return {
        id: makeId(),
        type: 'network',
        text: JSON.stringify(createDefaultNetworkPayload()),
      };
    }
    if (type === 'columns') {
      return {
        id: makeId(),
        type: 'columns',
        text: '',
        columnCount: 2,
        columnTexts: [text || '', ''],
        columnWidths: [50, 50],
      };
    }
    if (type === 'math') {
      return {
        id: makeId(),
        type: 'math',
        text: text || 'E = mc^2',
      };
    }
    if (type === 'callout') {
      return { id: makeId(), type: 'callout', calloutKind: 'tip', text };
    }
    if (
      type === 'toggle' ||
      type === 'toggle_h1' ||
      type === 'toggle_h2' ||
      type === 'toggle_h3'
    ) {
      return { id: makeId(), type, open: true, text, childrenText: '' };
    }
    if (type === 'code') {
      return { id: makeId(), type: 'code', language: 'auto', text };
    }
    if (type === 'todo') {
      return { id: makeId(), type: 'todo', checked: false, text };
    }
    if (type === 'bullet' || type === 'numbered') {
      return { id: makeId(), type, text, ...(listStyle ? { listStyle } : {}) };
    }
    return { id: makeId(), type, text };
  };

  const lastNonceRef = useRef<number>(0);
  useEffect(() => {
    if (
      readOnly ||
      !insertBlockRequest ||
      insertBlockRequest.nonce === lastNonceRef.current
    ) {
      return;
    }
    lastNonceRef.current = insertBlockRequest.nonce;
    const reqType = insertBlockRequest.type;
    const reqStyle = insertBlockRequest.listStyle;
    const reqCanvasMode = insertBlockRequest.canvasVisualMode;
    const reqStarter = insertBlockRequest.studioStarter;
    setSlashMenu(null);
    setBlockMenuId(null);
    const curBlocks = blocksRef.current;
    const curFocusedId = focusedBlockIdRef.current;
    const targetIdx = curFocusedId
      ? curBlocks.findIndex((b) => b.id === curFocusedId)
      : curBlocks.length - 1;
    const focusedBlock = targetIdx >= 0 ? curBlocks[targetIdx] : null;

    // For bullet/numbered list commands, intelligently update the focused list run in place
    if (
      (reqType === 'bullet' || reqType === 'numbered') &&
      focusedBlock &&
      (focusedBlock.type === 'bullet' || focusedBlock.type === 'numbered')
    ) {
      const runType = focusedBlock.type;
      let startIdx = targetIdx;
      let endIdx = targetIdx;
      while (startIdx > 0 && curBlocks[startIdx - 1].type === runType) {
        startIdx -= 1;
      }
      while (
        endIdx < curBlocks.length - 1 &&
        curBlocks[endIdx + 1].type === runType
      ) {
        endIdx += 1;
      }
      const next = curBlocks.map((b, idx) =>
        idx >= startIdx && idx <= endIdx
          ? { ...b, type: reqType, listStyle: reqStyle }
          : b
      );
      commitBlocks(next);
      focusBlock(focusedBlock.id);
      return;
    }

    // If the currently focused block is an empty paragraph, convert it IN PLACE
    // instead of leaving an empty "Type '/' for commands" line above the inserted block!
    if (
      focusedBlock &&
      focusedBlock.type === 'paragraph' &&
      stripInlineFormatting(focusedBlock.text).trim() === ''
    ) {
      const converted = {
        ...createBlockOfType(reqType, '', reqStyle, reqCanvasMode, reqStarter),
        id: focusedBlock.id,
        blockColor: focusedBlock.blockColor ?? null,
        blockBg: focusedBlock.blockBg ?? null,
      };
      const next = curBlocks.map((b, idx) => (idx === targetIdx ? converted : b));
      commitBlocks(next);
      focusBlock(converted.id);
      return;
    }

    const newBlk = createBlockOfType(reqType, '', reqStyle, reqCanvasMode, reqStarter);
    const insertAt = targetIdx >= 0 ? targetIdx + 1 : curBlocks.length;
    const next = [...curBlocks];
    next.splice(insertAt, 0, newBlk);
    commitBlocks(next);
    focusBlock(newBlk.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insertBlockRequest]);

  useEffect(() => {
    if (!blockMenuId && !slashMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBlockMenuId(null);
        setSlashMenu(null);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (blockMenuId && !target?.closest('[data-block-menu-root="true"]')) {
        setBlockMenuId(null);
      }
      if (
        slashMenu &&
        !target?.closest('[data-slash-menu="true"], [data-slash-trigger="true"]')
      ) {
        setSlashMenu(null);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [blockMenuId, slashMenu]);

  const selectBlockRange = (anchorId: string, targetId: string) => {
    const cur = blocksRef.current;
    const aIdx = cur.findIndex((b) => b.id === anchorId);
    const tIdx = cur.findIndex((b) => b.id === targetId);
    if (aIdx < 0 || tIdx < 0) return;
    const lo = Math.min(aIdx, tIdx);
    const hi = Math.max(aIdx, tIdx);
    setSelectedBlockIds(cur.slice(lo, hi + 1).map((b) => b.id));
  };

  const getTargetedBlocks = (fallbackBlockId: string): EditorBlock[] => {
    const curBlocks = blocksRef.current;
    const curSel = selectedBlockIdsRef.current;
    if (curSel.includes(fallbackBlockId) && curSel.length > 0) {
      const set = new Set(curSel);
      return curBlocks.filter((b) => set.has(b.id));
    }
    const single = curBlocks.find((b) => b.id === fallbackBlockId);
    return single ? [single] : [];
  };

  const updateBlock = useCallback(
    (id: string, patch: Partial<EditorBlock>) => {
      commitBlocks(
        blocksRef.current.map((b) => (b.id === id ? { ...b, ...patch } : b))
      );
    },
    [commitBlocks]
  );

  const setBlocksColorOrBg = (
    targetIds: string[],
    colorId: EditorColorId | null,
    mode: 'text' | 'bg' | 'default'
  ) => {
    if (readOnly || targetIds.length === 0) return;
    const set = new Set(targetIds);
    commitBlocks(
      blocksRef.current.map((b) => {
        if (!set.has(b.id)) return b;
        if (mode === 'default') {
          return { ...b, blockColor: null, blockBg: null };
        }
        if (mode === 'text') {
          return { ...b, blockColor: colorId };
        }
        return { ...b, blockBg: colorId };
      })
    );
    setBlockMenuId(null);
  };

  const openSlashMenuForBlock = (blockId: string, query: string, openedByButton: boolean) => {
    const rowEl = blockRowRefs.current[blockId];
    const r = rowEl?.getBoundingClientRect();
    const editorRect = editorContainerRef.current?.getBoundingClientRect();
    const scrollPane = rowEl?.closest('.overflow-y-auto') as HTMLElement | null;
    const scrollRect = scrollPane?.getBoundingClientRect();
    const blockIdx = blocksRef.current.findIndex((b) => b.id === blockId);

    const { placement, maxHeight } = computeSlashMenuPlacement({
      rowTop: r ? r.top : 200,
      rowBottom: r ? r.bottom : 240,
      blockIndex: blockIdx,
      editorTop: editorRect?.top,
      scrollTop: scrollRect?.top,
    });

    setSlashMenu({
      blockId,
      query,
      activeIndex: 0,
      openedByButton,
      placement,
      maxHeight,
      rect: r ? { top: r.top, bottom: r.bottom, left: r.left } : undefined,
    });
  };

  useEffect(() => {
    if (!slashMenu || !kbViewport.isKeyboardOpen) return;
    const rowEl = blockRowRefs.current[slashMenu.blockId];
    if (!rowEl) return;
    const r = rowEl.getBoundingClientRect();
    const editorRect = editorContainerRef.current?.getBoundingClientRect();
    const scrollPane = rowEl.closest('.overflow-y-auto') as HTMLElement | null;
    const scrollRect = scrollPane?.getBoundingClientRect();
    const kbBottom = kbViewport.viewportTop + kbViewport.viewportHeight;
    if (r.bottom > kbBottom - 16) {
      rowEl.scrollIntoView?.({ block: 'center', behavior: 'auto' });
    }
    const rAfter = rowEl.getBoundingClientRect();
    const blockIdx = blocksRef.current.findIndex((b) => b.id === slashMenu.blockId);
    const { placement, maxHeight } = computeSlashMenuPlacement({
      rowTop: rAfter.top,
      rowBottom: rAfter.bottom,
      blockIndex: blockIdx,
      editorTop: editorRect?.top,
      scrollTop: scrollRect?.top,
    });
    setSlashMenu((cur) => {
      if (!cur || cur.blockId !== slashMenu.blockId) return cur;
      if (cur.placement === placement && cur.maxHeight === maxHeight) return cur;
      return {
        ...cur,
        placement,
        maxHeight,
        rect: { top: rAfter.top, bottom: rAfter.bottom, left: rAfter.left },
      };
    });
  }, [
    slashMenu?.blockId,
    kbViewport.isKeyboardOpen,
    kbViewport.viewportHeight,
    kbViewport.viewportTop,
  ]);

  const convertBlockType = (
    id: string,
    nextType: BlockType,
    stripSlash = false,
    targetIdsOverride?: string[],
    canvasVisualMode?: 'spatial' | 'excaliself',
    studioStarter?: UnifiedStudioStarter
  ) => {
    const targetSet = new Set(
      targetIdsOverride && targetIdsOverride.length > 0 ? targetIdsOverride : [id]
    );
    let convertedCount = 0;
    const next = blocksRef.current.map((b) => {
      if (!targetSet.has(b.id)) return b;
      convertedCount += 1;
      const cleanedText = stripSlash
        ? b.text
            .replace(/[\/\\][^\s<]*(<\/span>)?$/i, '$1')
            .replace(/<span style="font-size:\d+px"><\/span>$/i, '')
            .trimEnd()
        : b.text;
      // Structured blocks (mindmap, network, pdf, mermaid, toc, tabs, canvas) use their own default payload when empty
      const textArg =
        nextType === 'pdf' ||
        nextType === 'mindmap' ||
        nextType === 'network' ||
        nextType === 'mermaid' ||
        nextType === 'toc' ||
        nextType === 'tabs' ||
        nextType === 'canvas'
          ? ''
          : cleanedText;
      const base = createBlockOfType(
        nextType,
        textArg,
        undefined,
        canvasVisualMode,
        studioStarter
      );
      return {
        ...base,
        id: b.id,
        blockColor: b.blockColor ?? null,
        blockBg: b.blockBg ?? null,
        ...(b.linkId && ALLOWED_LINK_BLOCK_TYPES.has(nextType)
          ? { linkId: b.linkId }
          : {}),
      };
    });
    recordBreadcrumb(`convert to ${nextType}`, 'editor');
    if (nextType === 'todo' && convertedCount < targetSet.size) {
      recordAnomaly(
        'CONVERT_CHECKLIST_MISMATCH',
        `Expected ${targetSet.size} todo conversions, applied ${convertedCount}`,
        { expected: targetSet.size, actual: convertedCount }
      );
    }
    commitBlocks(next, {
      structural: true,
      flushImmediate: true,
      calmMutation: targetSet.size > 1,
    });
    setSlashMenu(null);
    setBlockMenuId(null);
    if (
      targetSet.size === 1 &&
      ![
        'divider',
        'table',
        'expense',
        'sketch',
        'voice',
        'video',
        'mindmap',
        'network',
        'toc',
        'bookmark',
        'embed',
        'mermaid',
        'pdf',
        'tabs',
        'canvas',
      ].includes(nextType)
    ) {
      focusBlock(id);
    }
  };

  const insertBlockAfter = (
    index: number,
    type: BlockType = 'paragraph',
    openSlash = false,
    listStyle?: ListStyleOption
  ) => {
    if (readOnly) return;
    // Always start with a clean empty block — never pre-fill a literal '/' or '\' character
    const fresh = createBlockOfType(type, '', listStyle);
    const next = [...blocksRef.current];
    next.splice(index + 1, 0, fresh);
    commitBlocks(next);
    recordBreadcrumb(`insert block: ${type}`, 'editor');
    focusBlock(fresh.id);
    if (openSlash) {
      window.requestAnimationFrame(() => {
        openSlashMenuForBlock(fresh.id, '', true);
      });
    }
  };

  const resolveSlashCommandSelection = (
    cmd: SlashCommandItem,
    query: string
  ): {
    type: BlockType;
    canvasVisualMode?: 'spatial' | 'excaliself';
    studioStarter?: UnifiedStudioStarter;
  } => {
    const q = (query || '').trim().toLowerCase();
    if (cmd.studioGroup === 'draw') {
      if (/\b(paint|krita|brush|mandala|art)\b|paint|krita/.test(q)) {
        return {
          type: 'canvas',
          canvasVisualMode: 'excaliself',
          studioStarter: 'paint',
        };
      }
      return {
        type: 'canvas',
        canvasVisualMode: 'excaliself',
        studioStarter: 'blank',
      };
    }
    if (cmd.studioGroup === 'diagram') {
      if (/chart|graph|pie|donut|bar|line|area|radar|plot/.test(q)) {
        return {
          type: 'canvas',
          canvasVisualMode: 'excaliself',
          studioStarter: 'chart',
        };
      }
      if (/flow|mermaid|sequence|state|pipeline|process|cycle/.test(q)) {
        return {
          type: 'canvas',
          canvasVisualMode: 'excaliself',
          studioStarter: 'flowchart',
        };
      }
      if (/net|firewall|vlan|packet|cisco|router|switch|cidr|ngfw/.test(q)) {
        return {
          type: 'canvas',
          canvasVisualMode: 'excaliself',
          studioStarter: 'network',
        };
      }
      return {
        type: 'canvas',
        canvasVisualMode: 'excaliself',
        studioStarter: 'mindmap',
      };
    }
    return {
      type: cmd.type,
      canvasVisualMode: cmd.canvasVisualMode,
      studioStarter: cmd.studioStarter,
    };
  };

  const cloneBlockFresh = (src: EditorBlock): EditorBlock => ({
    ...src,
    id: makeId(),
    linkId: undefined,
    text: stripLinkMarkers(src.text),
    childrenText: src.childrenText ? stripLinkMarkers(src.childrenText) : undefined,
    rows: src.rows ? src.rows.map((r) => [...r]) : undefined,
    expenseRows: src.expenseRows
      ? src.expenseRows.map((r) => ({ ...r, text: stripLinkMarkers(r.text), id: makeId() }))
      : undefined,
    strokes: src.strokes
      ? sanitizeSketchStrokes(src.strokes).map((s) => ({
          ...s,
          points: s.points.map((pt) => ({ ...pt })),
        }))
      : undefined,
    columnTexts: src.columnTexts ? src.columnTexts.map(stripLinkMarkers) : undefined,
    columnWidths: src.columnWidths ? [...src.columnWidths] : undefined,
  });

  const duplicateBlock = (index: number, targetIdsOverride?: string[]) => {
    if (readOnly) return;
    const curBlocks = blocksRef.current;
    if (targetIdsOverride && targetIdsOverride.length > 1) {
      const set = new Set(targetIdsOverride);
      const selectedList = curBlocks.filter((b) => set.has(b.id));
      const lastIdx = curBlocks.reduce(
        (acc, b, idx) => (set.has(b.id) ? idx : acc),
        index
      );
      const clones = selectedList.map(cloneBlockFresh);
      const next = [...curBlocks];
      next.splice(lastIdx + 1, 0, ...clones);
      commitBlocks(next);
      setBlockMenuId(null);
      setSelectedBlockIds(clones.map((c) => c.id));
      return;
    }

    const src = curBlocks[index];
    if (!src) return;
    const copy = cloneBlockFresh(src);
    const next = [...curBlocks];
    next.splice(index + 1, 0, copy);
    commitBlocks(next);
    setBlockMenuId(null);
    focusBlock(copy.id);
  };

  const deleteBlock = (index: number, targetIdsOverride?: string[]) => {
    if (readOnly) return;
    const curBlocks = blocksRef.current;
    if (targetIdsOverride && targetIdsOverride.length > 1) {
      const set = new Set(targetIdsOverride);
      const remaining = curBlocks.filter((b) => !set.has(b.id));
      const next =
        remaining.length > 0
          ? remaining
          : [{ id: makeId(), type: 'paragraph' as BlockType, text: '' }];
      const clampedIdx = Math.min(index, next.length - 1);
      commitBlocks(next, {
        structural: true,
        flushImmediate: true,
        focusIndexHint: clampedIdx,
        calmMutation: true,
      });
      setBlockMenuId(null);
      setSelectedBlockIds([]);
      focusBlock(next[clampedIdx].id, { preventScroll: true });
      return;
    }

    if (curBlocks.length === 1) {
      commitBlocks([{ id: curBlocks[0].id, type: 'paragraph', text: '' }]);
      setBlockMenuId(null);
      return;
    }
    const prevId = curBlocks[Math.max(0, index - 1)]?.id;
    const next = curBlocks.filter((_, idx) => idx !== index);
    commitBlocks(next);
    setBlockMenuId(null);
    setSelectedBlockIds([]);
    if (prevId) focusBlock(prevId);
  };

  const insertStructuredBlocksAfterIndex = (
    index: number,
    incoming: EditorBlock[],
    replaceCurrentIfEmptyOrSelected = false,
    opts?: {
      flushImmediate?: boolean;
      preserveTypedBlock?: boolean;
      scrollOnceAfterCommit?: boolean;
    }
  ) => {
    if (readOnly || incoming.length === 0) return;
    measure('editor:paste:insert', () => {
      if (pendingPasteQueueRef.current) {
        drainPendingPasteChunksSync();
      }
      const curBlocks = blocksRef.current;
      const curSel = selectedBlockIdsRef.current;
      const isGigantic = incoming.length > GIGANTIC_PASTE_SINGLE_COMMIT_MAX_BLOCKS;
      const firstBatch = (
        isGigantic ? incoming.slice(0, Math.ceil(incoming.length / 2)) : incoming
      ).map(cloneBlockFresh);
      const restBatch = isGigantic
        ? incoming.slice(Math.ceil(incoming.length / 2))
        : [];

      beginCalmMutation();

      if (curSel.length > 0) {
        const set = new Set(curSel);
        const firstSelectedIdx = curBlocks.findIndex((b) => set.has(b.id));
        const remaining = curBlocks.filter((b) => !set.has(b.id));
        const insertAt = Math.max(0, Math.min(firstSelectedIdx, remaining.length));
        remaining.splice(insertAt, 0, ...firstBatch);
        const endIdx = insertAt + firstBatch.length - 1;
        if (isGigantic) {
          applyBlocksState(remaining, insertAt);
          dirtyRef.current = true;
          dirtyStructuralRef.current = true;
          setSelectedBlockIds(firstBatch.map((c) => c.id));
          pendingPasteQueueRef.current = {
            remaining: restBatch,
            insertAfterId: firstBatch[firstBatch.length - 1]?.id ?? null,
            selectAllOnComplete: true,
            replaceLastHistoryStep: false,
            startedAt: performance.now(),
            totalBlocks: incoming.length,
          };
          scheduleNextPasteChunk();
        } else {
          commitBlocks(remaining, {
            structural: true,
            flushImmediate: opts?.flushImmediate ?? false,
            focusIndexHint: insertAt,
          });
          setSelectedBlockIds(firstBatch.map((c) => c.id));
        }
        return;
      }

      const cur = curBlocks[index];
      const shouldReplaceCurrent =
        replaceCurrentIfEmptyOrSelected &&
        !opts?.preserveTypedBlock &&
        cur &&
        stripInlineFormatting(cur.text).trim() === '' &&
        cur.type === 'paragraph';

      const next = [...curBlocks];
      let insertStartIdx: number;
      if (shouldReplaceCurrent) {
        insertStartIdx = index;
        next.splice(index, 1, ...firstBatch);
      } else if (opts?.preserveTypedBlock && cur) {
        // Commit at original insertion point and keep user's typed block right after
        insertStartIdx = index;
        next.splice(index, 0, ...firstBatch);
      } else {
        insertStartIdx = index + 1;
        next.splice(index + 1, 0, ...firstBatch);
      }
      const lastInsertedIdx = insertStartIdx + firstBatch.length - 1;
      const lastClone = firstBatch[firstBatch.length - 1];

      if (isGigantic) {
        applyBlocksState(next, insertStartIdx);
        dirtyRef.current = true;
        dirtyStructuralRef.current = true;
        if (lastClone && !opts?.preserveTypedBlock) {
          focusBlock(lastClone.id, { preventScroll: true, scrollOnceAfterCommit: true });
        }
        pendingPasteQueueRef.current = {
          remaining: restBatch,
          insertAfterId: lastClone?.id ?? null,
          selectAllOnComplete: false,
          replaceLastHistoryStep: false,
          startedAt: performance.now(),
          totalBlocks: incoming.length,
        };
        scheduleNextPasteChunk();
      } else {
        commitBlocks(next, {
          structural: true,
          flushImmediate: opts?.flushImmediate ?? false,
          focusIndexHint: insertStartIdx,
        });
        if (lastClone && !opts?.preserveTypedBlock) {
          focusBlock(lastClone.id, {
            preventScroll: true,
            scrollOnceAfterCommit: opts?.scrollOnceAfterCommit ?? true,
          });
        }
      }
    });
  };

  const pasteBlocksToEditorBlocks = (pasted: PasteBlock[]): EditorBlock[] =>
    pasteBlocksToEditorBlocksHelper(pasted);

  const handlePasteExternalPayload = (
    payload: { plain: string; html: string },
    targetId?: string,
    source = 'paste'
  ) => {
    if (readOnlyRef.current) return;
    const resolveTargetIndex = (idOverride?: string): number => {
      const cur = blocksRef.current;
      const effectiveId = idOverride ?? targetId;
      if (!effectiveId) return Math.max(0, cur.length - 1);
      const found = cur.findIndex((b) => b.id === effectiveId);
      return found >= 0 ? found : Math.max(0, cur.length - 1);
    };
    const totalSize = (payload.plain?.length ?? 0) + (payload.html?.length ?? 0);
    const hasRichHtml = Boolean(payload.html) && htmlHasSemanticRichStructure(payload.html);
    beginPerfContext('paste', 'parse', 5000);

    if (totalSize > ASYNC_PASTE_THRESHOLD_BYTES && (payload.plain || hasRichHtml)) {
      if (asyncPasteCancelRef.current) {
        asyncPasteCancelRef.current.cancelled = true;
      }
      workerCancelFnRef.current?.();
      const signal = { cancelled: false };
      asyncPasteCancelRef.current = signal;
      const originNoteId = activeNoteIdRef.current;
      const startIdx = resolveTargetIndex();
      const originBlock = blocksRef.current[startIdx];
      const originSnapshotText = originBlock?.text ?? '';
      const originWasEmptyParagraph =
        Boolean(originBlock) &&
        originBlock.type === 'paragraph' &&
        stripInlineFormatting(originSnapshotText).trim() === '';
      const stabilityBefore = getPasteStabilityMetrics();
      const startedAt = performance.now();

      pendingAsyncPasteRef.current = {
        signal,
        payload,
        targetId: originBlock?.id ?? targetId,
        originNoteId,
        originSnapshotText,
        originWasEmptyParagraph,
        startedAt,
      };
      setBulkActivity(true);
      schedulePasteProgressHint('Pasting blocks…');

      const stagePromise: Promise<PasteParseResult | null> =
        payload.plain && !hasRichHtml
          ? import('../lib/pasteWorkerClient').then((mod) => {
              workerCancelFnRef.current = mod.cancelWorkerPaste;
              return mod.stageClipboardPasteInWorker(payload, {
                signal,
                onProgress: (frac) => {
                  if (!signal.cancelled && activeNoteIdRef.current === originNoteId) {
                    updatePasteProgressHint(
                      frac,
                      `Pasting blocks (${Math.round(frac * 100)}%)…`
                    );
                  }
                },
              });
            })
          : parseClipboardPayloadAsync(payload, {
              signal,
              onProgress: (frac) => {
                if (!signal.cancelled && activeNoteIdRef.current === originNoteId) {
                  updatePasteProgressHint(
                    frac,
                    `Pasting blocks (${Math.round(frac * 100)}%)…`
                  );
                }
              },
            }).then((r) => (signal.cancelled ? null : r));

      void stagePromise.then((res) => {
        if (asyncPasteCancelRef.current === signal) {
          asyncPasteCancelRef.current = null;
        }
        if (pendingAsyncPasteRef.current?.signal === signal) {
          pendingAsyncPasteRef.current = null;
        }
        if (signal.cancelled || activeNoteIdRef.current !== originNoteId) {
          clearPasteProgressHint();
          setBulkActivity(false);
          return;
        }
        clearPasteProgressHint();
        if (res && res.blocks.length > 0) {
          beginPerfContext('paste', 'render', 2000);
          const curIdx = resolveTargetIndex(originBlock?.id);
          const curTarget = blocksRef.current[curIdx];
          const typedDuringStaging =
            Boolean(curTarget) && curTarget.text !== originSnapshotText;
          insertStructuredBlocksAfterIndex(
            curIdx,
            pasteBlocksToEditorBlocks(res.blocks),
            true,
            {
              flushImmediate: false,
              preserveTypedBlock: typedDuringStaging,
              scrollOnceAfterCommit: !typedDuringStaging,
            }
          );
          const stabilityAfter = getPasteStabilityMetrics();
          logPasteResult(res, {
            source,
            commits: res.blocks.length > GIGANTIC_PASTE_SINGLE_COMMIT_MAX_BLOCKS ? 2 : 1,
            contentUpdates: Math.max(
              1,
              stabilityAfter.editorContentUpdates - stabilityBefore.editorContentUpdates
            ),
            rootRenders:
              stabilityAfter.editorRootRenders - stabilityBefore.editorRootRenders,
            layoutShift: Math.max(
              getRecentLayoutShiftScore() - stabilityBefore.layoutShiftScore,
              0
            ),
          });
        } else if (res) {
          logPasteResult(res, { source, commits: 0, contentUpdates: 0 });
        }
        if (!pendingPasteQueueRef.current) {
          setBulkActivity(false);
        }
      });
      return;
    }

    const stabilityBefore = getPasteStabilityMetrics();
    const res = measure('editor:paste:parse', () => parseClipboardPayload(payload));
    if (res.blocks.length > 0) {
      beginPerfContext('paste', 'render', 2000);
      insertStructuredBlocksAfterIndex(
        resolveTargetIndex(),
        pasteBlocksToEditorBlocks(res.blocks),
        true,
        { flushImmediate: false, scrollOnceAfterCommit: true }
      );
      const stabilityAfter = getPasteStabilityMetrics();
      logPasteResult(res, {
        source,
        commits: res.blocks.length > GIGANTIC_PASTE_SINGLE_COMMIT_MAX_BLOCKS ? 2 : 1,
        contentUpdates: Math.max(
          1,
          stabilityAfter.editorContentUpdates - stabilityBefore.editorContentUpdates
        ),
        rootRenders:
          stabilityAfter.editorRootRenders - stabilityBefore.editorRootRenders,
        layoutShift: Math.max(
          getRecentLayoutShiftScore() - stabilityBefore.layoutShiftScore,
          0
        ),
      });
    } else {
      logPasteResult(res, { source, commits: 0, contentUpdates: 0 });
    }
  };

  const insertPastedClipboardBlocksAt = (
    index: number,
    pasted: PastedClipboardBlock[]
  ) => {
    insertStructuredBlocksAfterIndex(
      index,
      pasteBlocksToEditorBlocks(pasted as unknown as PasteBlock[]),
      true
    );
  };

  const serializeBlocksToClipboardPayload = (targetBlocks: EditorBlock[]) => {
    const htmlParts = targetBlocks.map((b) => {
      const inner = storedInlineTextToClipboardHtml(b.text || '');
      if (b.type === 'h1') return `<h1>${inner}</h1>`;
      if (b.type === 'h2') return `<h2>${inner}</h2>`;
      if (b.type === 'h3') return `<h3>${inner}</h3>`;
      if (b.type === 'h4') return `<h4>${inner}</h4>`;
      if (b.type === 'h5') return `<h5>${inner}</h5>`;
      if (b.type === 'h6') return `<h6>${inner}</h6>`;
      if (b.type === 'bullet') return `<ul><li>${inner}</li></ul>`;
      if (b.type === 'numbered') return `<ol><li>${inner}</li></ol>`;
      if (b.type === 'quote') return `<blockquote>${inner}</blockquote>`;
      if (b.type === 'code') return `<pre><code>${b.text}</code></pre>`;
      if (b.type === 'divider') return `<hr>`;
      return `<p>${inner}</p>`;
    });
    const plain =
      targetBlocks
        .map((b) => stripInlineFormatting(b.text || ''))
        .filter((t, idx, arr) => t.length > 0 || arr.length === 1)
        .join('\n') || serializeBlocksToMarkdown(targetBlocks);
    return {
      json: JSON.stringify(targetBlocks),
      html: htmlParts.join(''),
      plain,
    };
  };

  const extractRangeBlocksPayload = (
    range: Range
  ): {
    blocks: EditorBlock[];
    json: string;
    html: string;
    plain: string;
  } | null => {
    const cur = blocksRef.current;
    const extracted: EditorBlock[] = [];
    for (const b of cur) {
      const row = blockRowRefs.current[b.id];
      if (!row) continue;
      let intersects = false;
      try {
        intersects = range.intersectsNode(row);
      } catch {
        intersects = false;
      }
      if (!intersects) continue;

      const richEl = inputRefs.current[b.id];
      if (richEl instanceof HTMLDivElement && richEl.dataset.richBlock === 'true') {
        try {
          const subRange = document.createRange();
          subRange.selectNodeContents(richEl);
          if (range.compareBoundaryPoints(Range.START_TO_START, subRange) > 0) {
            subRange.setStart(range.startContainer, range.startOffset);
          }
          if (range.compareBoundaryPoints(Range.END_TO_END, subRange) < 0) {
            subRange.setEnd(range.endContainer, range.endOffset);
          }
          const tmp = document.createElement('div');
          tmp.appendChild(subRange.cloneContents());
          const partialStored = domElementToStoredInlineText(tmp).replace(
            /\u200B/g,
            ''
          );
          extracted.push({
            ...cloneBlockFresh(b),
            text: partialStored,
          });
        } catch {
          extracted.push(cloneBlockFresh(b));
        }
      } else {
        extracted.push(cloneBlockFresh(b));
      }
    }
    if (extracted.length === 0) return null;
    const serialized = serializeBlocksToClipboardPayload(extracted);
    return { blocks: extracted, ...serialized };
  };

  const copyBlocksToClipboard = (
    clipboardData: DataTransfer,
    targetBlocks: EditorBlock[]
  ) => {
    if (targetBlocks.length === 0) return;
    const { json, html, plain } = serializeBlocksToClipboardPayload(targetBlocks);
    clipboardData.setData('application/x-jivanlekh-blocks', json);
    clipboardData.setData('text/html', html);
    clipboardData.setData('text/plain', plain);
    lastInternalRichClipboard = {
      plainText: plain,
      normalizedPlain: normalizeClipboardPlain(plain),
      blocks: targetBlocks.map(cloneBlockFresh),
      copiedAt: Date.now(),
    };
  };

  const deleteActiveNativeSelection = (): boolean => {
    if (readOnly) return false;
    const sel = window.getSelection();
    const container = editorContainerRef.current;
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !container) return false;
    const range = sel.getRangeAt(0);
    if (!container.contains(range.startContainer) && !container.contains(range.endContainer)) {
      return false;
    }

    const cur = blocksRef.current;
    const coveredIndices: number[] = [];
    for (let i = 0; i < cur.length; i += 1) {
      const row = blockRowRefs.current[cur[i].id];
      if (!row) continue;
      try {
        if (range.intersectsNode(row)) coveredIndices.push(i);
      } catch {
        // ignore
      }
    }
    if (coveredIndices.length === 0) return false;

    const firstIdx = coveredIndices[0];
    const lastIdx = coveredIndices[coveredIndices.length - 1];
    const startBlock = cur[firstIdx];
    const endBlock = cur[lastIdx];

    if (firstIdx === lastIdx) {
      const host = inputRefs.current[startBlock.id];
      if (host instanceof HTMLDivElement && host.dataset.richBlock === 'true') {
        range.deleteContents();
        const nextStored = domElementToStoredInlineText(host).replace(/\u200B/g, '');
        updateBlock(startBlock.id, { text: nextStored });
        setNativeSelectionInfo(null);
        focusBlock(startBlock.id);
        return true;
      }
      return false;
    }

    const startHost = inputRefs.current[startBlock.id];
    const endHost = inputRefs.current[endBlock.id];

    let prefixStored = '';
    if (startHost instanceof HTMLDivElement && startHost.dataset.richBlock === 'true') {
      try {
        const preRange = document.createRange();
        preRange.selectNodeContents(startHost);
        if (range.compareBoundaryPoints(Range.START_TO_START, preRange) > 0) {
          preRange.setEnd(range.startContainer, range.startOffset);
          const tmp = document.createElement('div');
          tmp.appendChild(preRange.cloneContents());
          prefixStored = domElementToStoredInlineText(tmp).replace(/\u200B/g, '');
        }
      } catch {
        prefixStored = '';
      }
    }

    let suffixStored = '';
    if (endHost instanceof HTMLDivElement && endHost.dataset.richBlock === 'true') {
      try {
        const postRange = document.createRange();
        postRange.selectNodeContents(endHost);
        if (range.compareBoundaryPoints(Range.END_TO_END, postRange) < 0) {
          postRange.setStart(range.endContainer, range.endOffset);
          const tmp = document.createElement('div');
          tmp.appendChild(postRange.cloneContents());
          suffixStored = domElementToStoredInlineText(tmp).replace(/\u200B/g, '');
        }
      } catch {
        suffixStored = '';
      }
    }

    const mergedBlock: EditorBlock =
      startHost instanceof HTMLDivElement && startHost.dataset.richBlock === 'true'
        ? { ...startBlock, text: `${prefixStored}${suffixStored}` }
        : {
            id: makeId(),
            type: 'paragraph',
            text: `${prefixStored}${suffixStored}`,
          };

    const nextBlocks = [...cur];
    nextBlocks.splice(firstIdx, lastIdx - firstIdx + 1, mergedBlock);
    commitBlocks(nextBlocks, {
      structural: true,
      calmMutation: lastIdx - firstIdx >= 1,
      focusIndexHint: firstIdx,
    });
    setSelectedBlockIds([]);
    setSelectionAnchorId(null);
    setNativeSelectionInfo(null);
    try {
      sel.removeAllRanges();
    } catch {
      // ignore
    }
    focusBlock(mergedBlock.id, { preventScroll: true });
    return true;
  };

  const docClipboardHandlersRef = useRef({
    extractRangeBlocksPayload,
    deleteActiveNativeSelection,
    readOnly,
  });
  docClipboardHandlersRef.current = {
    extractRangeBlocksPayload,
    deleteActiveNativeSelection,
    readOnly,
  };

  useEffect(() => {
    const onDocumentCopyOrCut = (e: ClipboardEvent, isCut: boolean) => {
      if (e.defaultPrevented || !e.clipboardData) return;
      const container = editorContainerRef.current;
      if (!container) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
      const range = sel.getRangeAt(0);
      let intersectsEditor = false;
      try {
        intersectsEditor =
          container.contains(range.startContainer) ||
          container.contains(range.endContainer) ||
          range.intersectsNode(container);
      } catch {
        intersectsEditor = false;
      }
      if (!intersectsEditor) return;

      const {
        extractRangeBlocksPayload: extractFn,
        deleteActiveNativeSelection: deleteFn,
        readOnly: isReadOnly,
      } = docClipboardHandlersRef.current;

      const extracted = extractFn(range);
      if (!extracted || extracted.blocks.length === 0) return;

      e.preventDefault();
      e.clipboardData.setData('application/x-jivanlekh-blocks', extracted.json);
      e.clipboardData.setData('text/html', extracted.html);
      e.clipboardData.setData('text/plain', extracted.plain);
      lastInternalRichClipboard = {
        plainText: extracted.plain,
        normalizedPlain: normalizeClipboardPlain(extracted.plain),
        blocks: extracted.blocks,
        copiedAt: Date.now(),
      };
      if (isCut && !isReadOnly) {
        deleteFn();
      }
    };

    const onDocumentCopy = (e: ClipboardEvent) => onDocumentCopyOrCut(e, false);
    const onDocumentCut = (e: ClipboardEvent) => onDocumentCopyOrCut(e, true);
    const onDocumentKeyDown = (e: KeyboardEvent) => {
      const { deleteActiveNativeSelection: deleteFn, readOnly: isReadOnly } =
        docClipboardHandlersRef.current;
      if (isReadOnly || selectedBlockIdsRef.current.length > 0) return;
      if (e.key !== 'Backspace' && e.key !== 'Delete') return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') &&
        !editorContainerRef.current?.contains(activeEl)
      ) {
        return;
      }
      const container = editorContainerRef.current;
      const sel = window.getSelection();
      if (!container || !sel || sel.rangeCount === 0 || sel.isCollapsed) return;
      const range = sel.getRangeAt(0);
      if (
        !container.contains(range.startContainer) &&
        !container.contains(range.endContainer)
      ) {
        return;
      }
      const startRow = (
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? (range.startContainer as HTMLElement)
          : range.startContainer.parentElement
      )?.closest<HTMLElement>('[data-block-id]');
      const endRow = (
        range.endContainer.nodeType === Node.ELEMENT_NODE
          ? (range.endContainer as HTMLElement)
          : range.endContainer.parentElement
      )?.closest<HTMLElement>('[data-block-id]');
      if (startRow && endRow && startRow !== endRow) {
        e.preventDefault();
        deleteFn();
      }
    };

    document.addEventListener('copy', onDocumentCopy);
    document.addEventListener('cut', onDocumentCut);
    document.addEventListener('keydown', onDocumentKeyDown);
    return () => {
      document.removeEventListener('copy', onDocumentCopy);
      document.removeEventListener('cut', onDocumentCut);
      document.removeEventListener('keydown', onDocumentKeyDown);
    };
  }, []);

  const handleCopyLinkToBlock = async (blockId: string) => {
    const url = `${window.location.origin}${window.location.pathname}#block-${blockId}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
    } catch {
      // Clipboard may be restricted in non-HTTPS contexts
    }
    try {
      window.history.replaceState(null, '', `#block-${blockId}`);
    } catch {
      // Ignore history errors
    }
    setLinkCopiedBlockId(blockId);
    setFlashBlockId(blockId);
    blockRowRefs.current[blockId]?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
    window.setTimeout(() => {
      setLinkCopiedBlockId((cur) => (cur === blockId ? null : cur));
    }, 1500);
    window.setTimeout(() => {
      setFlashBlockId((cur) => (cur === blockId ? null : cur));
    }, 1450);
  };

  const moveBlock = (fromIdx: number, toIdx: number) => {
    const curBlocks = blocksRef.current;
    if (readOnly || toIdx < 0 || toIdx >= curBlocks.length || fromIdx === toIdx)
      return;
    const next = [...curBlocks];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    commitBlocks(next);
    setBlockMenuId(null);
  };
  const moveBlockRef = useRef(moveBlock);
  moveBlockRef.current = moveBlock;

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
      cleanupCrossSelectRef.current?.();
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, []);

  const triggerSelectionHaptic = (durationMs = 8) => {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate(durationMs);
      } catch {
        // Ignore vibrate errors on restricted browsers
      }
    }
  };

  // Sync a real native DOM Range across selected blocks so mobile Android/iOS
  // selection handles can drag freely across multiple blocks & native Copy works.
  const syncNativeRangeForBlocks = (blockIds: string[]) => {
    if (blockIds.length === 0) return;
    disableAllRichEditingHosts();
    const firstId = blockIds[0];
    const lastId = blockIds[blockIds.length - 1];
    window.requestAnimationFrame(() => {
      const resolveHost = (id: string): HTMLElement | null => {
        const refEl = inputRefs.current[id];
        if (refEl instanceof HTMLDivElement) return refEl;
        const row = blockRowRefs.current[id];
        return (
          row?.querySelector<HTMLElement>('[data-block-content="true"]') ??
          row ??
          null
        );
      };
      const startHost = resolveHost(firstId);
      const endHost = resolveHost(lastId);
      if (!startHost || !endHost) return;
      const sel = window.getSelection();
      if (!sel) return;
      try {
        suppressNextSelectionSyncRef.current = true;
        const range = document.createRange();
        range.setStart(startHost, 0);
        range.setEnd(endHost, endHost.childNodes.length);
        sel.removeAllRanges();
        sel.addRange(range);
      } catch {
        // Ignore range errors if DOM changed mid-frame
      } finally {
        window.setTimeout(() => {
          suppressNextSelectionSyncRef.current = false;
        }, 70);
      }
    });
  };

  const clearAllBlockSelections = () => {
    setSelectedBlockIds([]);
    setSelectionAnchorId(null);
    setNativeSelectionInfo(null);
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // Ignore selection clear errors
    }
  };

  const expandSelectionDirection = (direction: 'up' | 'down') => {
    const cur = blocksRef.current;
    if (cur.length === 0) return;
    triggerSelectionHaptic(8);
    if (selectedBlockIds.length === 0) {
      const baseId =
        nativeSelectionInfo?.startBlockId || focusedBlockId || cur[0].id;
      const baseIdx = Math.max(
        0,
        cur.findIndex((b) => b.id === baseId)
      );
      const nextIdx =
        direction === 'up'
          ? Math.max(0, baseIdx - 1)
          : Math.min(cur.length - 1, baseIdx + 1);
      const lo = Math.min(baseIdx, nextIdx);
      const hi = Math.max(baseIdx, nextIdx);
      const nextIds = cur.slice(lo, hi + 1).map((b) => b.id);
      setSelectionAnchorId(cur[baseIdx].id);
      setSelectedBlockIds(nextIds);
      syncNativeRangeForBlocks(nextIds);
      blockRowRefs.current[cur[nextIdx].id]?.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
      return;
    }

    const selectedSet = new Set(selectedBlockIds);
    let lo = cur.findIndex((b) => selectedSet.has(b.id));
    let hi = lo;
    for (let i = cur.length - 1; i >= 0; i -= 1) {
      if (selectedSet.has(cur[i].id)) {
        hi = i;
        break;
      }
    }
    if (lo < 0) return;
    const nextLo = direction === 'up' ? Math.max(0, lo - 1) : lo;
    const nextHi = direction === 'down' ? Math.min(cur.length - 1, hi + 1) : hi;
    const nextIds = cur.slice(nextLo, nextHi + 1).map((b) => b.id);
    setSelectedBlockIds(nextIds);
    syncNativeRangeForBlocks(nextIds);
    const focusEdgeIdx = direction === 'up' ? nextLo : nextHi;
    blockRowRefs.current[cur[focusEdgeIdx].id]?.scrollIntoView({
      block: 'nearest',
      behavior: 'smooth',
    });
  };

  const selectAllNoteBlocks = () => {
    const cur = blocksRef.current;
    if (cur.length === 0) return;
    triggerSelectionHaptic(10);
    const allIds = cur.map((b) => b.id);
    setSelectionAnchorId(allIds[0]);
    setSelectedBlockIds(allIds);
    syncNativeRangeForBlocks(allIds);
  };

  const copySelectedBlocksOrText = async () => {
    triggerSelectionHaptic(8);
    let plainText = '';
    let htmlText = '';
    let blocksForCache: EditorBlock[] | undefined;
    let inlineForCache: string | undefined;

    if (selectedBlockIds.length > 0) {
      const set = new Set(selectedBlockIds);
      const selBlocks = blocksRef.current.filter((b) => set.has(b.id));
      const serialized = serializeBlocksToClipboardPayload(selBlocks);
      plainText = serialized.plain;
      htmlText = serialized.html;
      blocksForCache = selBlocks.map(cloneBlockFresh);
    } else {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
        const range = sel.getRangeAt(0);
        const extracted = extractRangeBlocksPayload(range);
        if (extracted && extracted.blocks.length > 1) {
          plainText = extracted.plain;
          htmlText = extracted.html;
          blocksForCache = extracted.blocks;
        } else {
          const payload = extractFragmentClipboardPayload(range.cloneContents());
          plainText = payload.plainText || sel.toString();
          htmlText = payload.html;
          inlineForCache = payload.storedText;
        }
      }
    }

    if (!plainText && !htmlText) return;
    lastInternalRichClipboard = {
      plainText,
      normalizedPlain: normalizeClipboardPlain(plainText),
      blocks: blocksForCache,
      inlineStoredText: inlineForCache,
      copiedAt: Date.now(),
    };

    let copied = false;
    try {
      if (
        htmlText &&
        typeof ClipboardItem !== 'undefined' &&
        navigator.clipboard?.write
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': new Blob([plainText], { type: 'text/plain' }),
            'text/html': new Blob([htmlText], { type: 'text/html' }),
          }),
        ]);
        copied = true;
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(plainText);
        copied = true;
      }
    } catch {
      try {
        await navigator.clipboard?.writeText?.(plainText);
        copied = true;
      } catch {
        // Fallback below
      }
    }

    if (!copied) {
      try {
        document.execCommand('copy');
        copied = true;
      } catch {
        // Ignore clipboard restrictions
      }
    }

    if (copied) {
      setSelectionCopied(true);
      if (copyFeedbackTimerRef.current !== null) {
        window.clearTimeout(copyFeedbackTimerRef.current);
      }
      copyFeedbackTimerRef.current = window.setTimeout(() => {
        setSelectionCopied(false);
        copyFeedbackTimerRef.current = null;
      }, 1200);
    }
  };

  // Cross-block desktop mouse drag-selection: selects exact words across multiple blocks cleanly
  const handleBlockMouseDownCapture = (
    e: React.PointerEvent<HTMLDivElement>,
    startBlockId: string
  ) => {
    if (e.pointerType === 'touch') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const targetEl = e.target instanceof Element ? e.target : null;
    if (
      targetEl?.closest(
        'button, input, textarea, select, canvas, svg, [data-sketchpad-root="true"], [data-block-menu-root="true"], [data-selection-bar="true"], [data-slash-menu="true"]'
      )
    ) {
      return;
    }

    cleanupCrossSelectRef.current?.();

    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    const startRowRect =
      blockRowRefs.current[startBlockId]?.getBoundingClientRect() ?? null;
    const anchorPt = getCaretPointFromXY(e.clientX, e.clientY);
    let crossWordActive = false;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;

      const leftStartRow =
        startRowRect &&
        (ev.clientY < startRowRect.top - 2 || ev.clientY > startRowRect.bottom + 2);

      if (leftStartRow || crossWordActive) {
        if (!crossWordActive) {
          crossWordActive = true;
          disableAllRichEditingHosts();
        }
        const focusPt = getCaretPointFromXY(ev.clientX, ev.clientY);
        const sel = window.getSelection();
        if (sel && anchorPt && focusPt) {
          try {
            if (typeof sel.setBaseAndExtent === 'function') {
              sel.setBaseAndExtent(
                anchorPt.node,
                anchorPt.offset,
                focusPt.node,
                focusPt.offset
              );
            }
          } catch {
            // Ignore cross-boundary selection errors
          }
        }
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (!crossWordActive && selectedBlockIdsRef.current.length > 0) {
        setSelectedBlockIds([]);
        setSelectionAnchorId(null);
      }
      cleanup();
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      cleanupCrossSelectRef.current = null;
    };

    cleanupCrossSelectRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleGripPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    blockId: string,
    options?: { holdOnly?: boolean }
  ) => {
    if (readOnly) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();

    cleanupDragRef.current?.();

    const triggerEl = e.currentTarget;
    const startX = e.clientX;
    const startY = e.clientY;
    let lastClientX = e.clientX;
    let lastClientY = e.clientY;
    const pointerId = e.pointerId;
    const isTouchPointer = e.pointerType === 'touch' || e.pointerType === 'pen';
    const holdOnly = Boolean(options?.holdOnly);
    let armed = false;
    let currentInsertSlot: number | null = null;
    let currentColTarget: DropColumnTarget | null = null;
    let autoScrollRaf: number | null = null;
    const prevUserSelect = document.body.style.userSelect;

    if (!holdOnly) {
      try {
        triggerEl.setPointerCapture(pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }

    const findScrollContainer = (): HTMLElement | null => {
      let node: HTMLElement | null = editorContainerRef.current;
      while (node && node !== document.body) {
        const style = window.getComputedStyle(node);
        const overflowY = style.overflowY;
        if (
          (overflowY === 'auto' || overflowY === 'scroll') &&
          node.scrollHeight > node.clientHeight + 8
        ) {
          return node;
        }
        node = node.parentElement;
      }
      return document.scrollingElement instanceof HTMLElement
        ? document.scrollingElement
        : null;
    };
    const scrollContainer = findScrollContainer();

    const computeInsertSlot = (clientY: number): number => {
      const curBlocks = blocksRef.current;
      for (let i = 0; i < curBlocks.length; i += 1) {
        const el = blockRowRefs.current[curBlocks[i].id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const midY = (rect.top + rect.bottom) / 2;
        if (clientY < midY) return i;
      }
      return curBlocks.length;
    };

    const computeColTarget = (
      clientX: number,
      clientY: number
    ): DropColumnTarget | null => {
      const curBlocks = blocksRef.current;
      const draggedBlk = curBlocks.find((b) => b.id === blockId);
      if (!draggedBlk || draggedBlk.type === 'columns') return null;

      for (let i = 0; i < curBlocks.length; i += 1) {
        const b = curBlocks[i];
        if (b.id === blockId) continue;
        const el = blockRowRefs.current[b.id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (clientY < rect.top + 4 || clientY > rect.bottom - 4) continue;

        if (b.type === 'columns') {
          const cnt = b.columnCount || 2;
          if (cnt < 5) {
            if (clientX <= rect.left + 32) {
              return { blockId: b.id, action: 'add-col-edge', side: 'left' };
            }
            if (clientX >= rect.right - 32) {
              return { blockId: b.id, action: 'add-col-edge', side: 'right' };
            }
          }
          const panes = el.querySelectorAll<HTMLElement>(
            `[data-col-pane-block="${b.id}"]`
          );
          for (const pane of Array.from(panes)) {
            const pr = pane.getBoundingClientRect();
            if (clientX >= pr.left && clientX <= pr.right) {
              const colIdx = Number(pane.dataset.colPaneIdx);
              if (Number.isFinite(colIdx)) {
                return { blockId: b.id, action: 'into-col', colIdx };
              }
            }
          }
          return null;
        }

        const edgeW = Math.min(96, Math.max(44, rect.width * 0.24));
        if (clientX <= rect.left + edgeW) {
          return { blockId: b.id, action: 'split-side', side: 'left' };
        }
        if (clientX >= rect.right - edgeW) {
          return { blockId: b.id, action: 'split-side', side: 'right' };
        }
      }
      return null;
    };

    const getBlockDragLabel = (id: string): string => {
      const blk = blocksRef.current.find((b) => b.id === id);
      if (!blk) return 'Moving block';
      const typeLabel =
        SLASH_COMMANDS.find((c) => c.type === blk.type)?.label ||
        blk.type.charAt(0).toUpperCase() + blk.type.slice(1);
      const preview = stripInlineFormatting(blk.text || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!preview) return typeLabel;
      return preview.length > 26 ? `${preview.slice(0, 26)}…` : preview;
    };

    const updateDropIndicators = (cx: number, cy: number) => {
      const colTarget = computeColTarget(cx, cy);
      currentColTarget = colTarget;
      setDropColumnTarget(colTarget);
      if (colTarget) {
        currentInsertSlot = null;
        setDropInsertSlot(null);
        const hint =
          colTarget.action === 'split-side'
            ? 'Split into columns'
            : colTarget.action === 'add-col-edge'
              ? 'Add new column'
              : `Add to column ${(colTarget.colIdx ?? 0) + 1}`;
        setDragGhost({ y: cy, label: hint });
      } else {
        const slot = computeInsertSlot(cy);
        currentInsertSlot = slot;
        setDropInsertSlot(slot);
        setDragGhost({ y: cy, label: getBlockDragLabel(blockId) });
      }
    };

    const runAutoScroll = () => {
      if (!armed) {
        autoScrollRaf = null;
        return;
      }
      if (scrollContainer) {
        const rect =
          scrollContainer === document.scrollingElement
            ? { top: 0, bottom: window.innerHeight }
            : scrollContainer.getBoundingClientRect();
        const edgeZone = 76;
        let delta = 0;
        if (lastClientY < rect.top + edgeZone) {
          const ratio = Math.min(1, (rect.top + edgeZone - lastClientY) / edgeZone);
          delta = -Math.ceil(4 + ratio * 14);
        } else if (lastClientY > rect.bottom - edgeZone) {
          const ratio = Math.min(1, (lastClientY - (rect.bottom - edgeZone)) / edgeZone);
          delta = Math.ceil(4 + ratio * 14);
        }
        if (delta !== 0) {
          scrollContainer.scrollTop += delta;
          updateDropIndicators(lastClientX, lastClientY);
        }
      }
      autoScrollRaf = window.requestAnimationFrame(runAutoScroll);
    };

    const armDrag = (clientX: number, clientY: number) => {
      if (armed) return;
      armed = true;
      window.clearTimeout(holdTimer);
      lastClientX = clientX;
      lastClientY = clientY;
      suppressNextGripClickRef.current = blockId;
      suppressGripContextMenuUntilRef.current = performance.now() + 900;
      setBlockMenuId(null);
      setSlashMenu(null);
      if (holdOnly) {
        try {
          triggerEl.setPointerCapture(pointerId);
        } catch {
          // Ignore if pointer capture is unavailable
        }
      }
      try {
        window.getSelection()?.removeAllRanges();
      } catch {
        // ignore
      }
      setDraggedId(blockId);
      updateDropIndicators(clientX, clientY);
      document.body.style.userSelect = 'none';
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(14);
        } catch {
          // Ignore vibrate errors on restricted browsers
        }
      }
      if (autoScrollRaf === null) {
        autoScrollRaf = window.requestAnimationFrame(runAutoScroll);
      }
    };

    const holdTimer = window.setTimeout(() => {
      armDrag(lastClientX, lastClientY);
    }, holdOnly ? 210 : 160);

    const onPointerMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      lastClientX = ev.clientX;
      lastClientY = ev.clientY;
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!armed) {
        if (holdOnly) {
          if (dist > 12) {
            cleanup();
          }
          return;
        }
        // On the dedicated 6-dot handle, dragging >= 6px immediately starts reordering!
        if (dist >= 6) {
          armDrag(ev.clientX, ev.clientY);
        } else {
          return;
        }
      }
      if (ev.cancelable) ev.preventDefault();
      updateDropIndicators(ev.clientX, ev.clientY);
    };

    const onTouchMove = (ev: TouchEvent) => {
      // Prevent Android/iOS browser scrolling or pull-to-refresh from stealing the 6-dot drag
      if ((!holdOnly || armed) && ev.cancelable) {
        ev.preventDefault();
      }
      if (armed && ev.touches.length === 1) {
        const x = ev.touches[0].clientX;
        const y = ev.touches[0].clientY;
        lastClientX = x;
        lastClientY = y;
        updateDropIndicators(x, y);
      }
    };

    const onWindowContextMenu = (ev: MouseEvent) => {
      if (isTouchPointer || armed) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    };

    const finishDrop = () => {
      if (armed && currentColTarget !== null) {
        suppressGripContextMenuUntilRef.current = performance.now() + 450;
        const curBlocks = blocksRef.current;
        const draggedBlk = curBlocks.find((b) => b.id === blockId);
        const targetBlk = curBlocks.find(
          (b) => b.id === currentColTarget?.blockId
        );
        if (draggedBlk && targetBlk && draggedBlk.id !== targetBlk.id) {
          const draggedMd = serializeBlocksToMarkdown([draggedBlk]).trim();
          const withoutDragged = curBlocks.filter((b) => b.id !== blockId);

          if (currentColTarget.action === 'split-side') {
            const targetMd = serializeBlocksToMarkdown([targetBlk]).trim();
            const cols =
              currentColTarget.side === 'left'
                ? [draggedMd, targetMd]
                : [targetMd, draggedMd];
            const next = withoutDragged.map((b) =>
              b.id === targetBlk.id
                ? {
                    id: targetBlk.id,
                    type: 'columns' as BlockType,
                    text: '',
                    columnCount: 2 as const,
                    columnTexts: cols,
                    columnWidths: [50, 50],
                  }
                : b
            );
            commitBlocks(next);
          } else if (
            currentColTarget.action === 'add-col-edge' &&
            targetBlk.type === 'columns'
          ) {
            const curCount = targetBlk.columnCount || 2;
            if (curCount < 5) {
              const curCols = Array.from(
                { length: curCount },
                (_, idx) => targetBlk.columnTexts?.[idx] ?? ''
              );
              const nextCols =
                currentColTarget.side === 'left'
                  ? [draggedMd, ...curCols]
                  : [...curCols, draggedMd];
              const nextCount = nextCols.length as 2 | 3 | 4 | 5;
              const next = withoutDragged.map((b) =>
                b.id === targetBlk.id
                  ? {
                      ...b,
                      columnCount: nextCount,
                      columnTexts: nextCols,
                      columnWidths: normalizeColumnWidths(nextCount),
                    }
                  : b
              );
              commitBlocks(next);
            }
          } else if (
            currentColTarget.action === 'into-col' &&
            targetBlk.type === 'columns'
          ) {
            const colIdx = currentColTarget.colIdx ?? 0;
            const curCount = targetBlk.columnCount || 2;
            const nextCols = Array.from({ length: curCount }, (_, idx) => {
              const existing = (targetBlk.columnTexts?.[idx] ?? '').trim();
              if (idx !== colIdx) return existing;
              return existing ? `${existing}\n\n${draggedMd}` : draggedMd;
            });
            const next = withoutDragged.map((b) =>
              b.id === targetBlk.id ? { ...b, columnTexts: nextCols } : b
            );
            commitBlocks(next);
          }

          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            try {
              navigator.vibrate(8);
            } catch {
              // ignore
            }
          }
        }
        window.setTimeout(() => {
          if (suppressNextGripClickRef.current === blockId) {
            suppressNextGripClickRef.current = null;
          }
        }, 120);
      } else if (armed && currentInsertSlot !== null) {
        suppressGripContextMenuUntilRef.current = performance.now() + 450;
        const curBlocks = blocksRef.current;
        const fromIdx = curBlocks.findIndex((b) => b.id === blockId);
        if (fromIdx >= 0) {
          const finalToIdx =
            currentInsertSlot > fromIdx
              ? currentInsertSlot - 1
              : currentInsertSlot;
          if (finalToIdx !== fromIdx) {
            moveBlockRef.current(fromIdx, finalToIdx);
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try {
                navigator.vibrate(8);
              } catch {
                // ignore
              }
            }
          }
        }
        window.setTimeout(() => {
          if (suppressNextGripClickRef.current === blockId) {
            suppressNextGripClickRef.current = null;
          }
        }, 120);
      }
      cleanup();
    };

    const onPointerEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      finishDrop();
    };

    const onTouchEnd = () => {
      if (armed) finishDrop();
    };

    const cleanup = () => {
      window.clearTimeout(holdTimer);
      if (autoScrollRaf !== null) {
        window.cancelAnimationFrame(autoScrollRaf);
        autoScrollRaf = null;
      }
      try {
        if (triggerEl.hasPointerCapture?.(pointerId)) {
          triggerEl.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors
      }
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('contextmenu', onWindowContextMenu, true);
      document.body.style.userSelect = prevUserSelect;
      setDraggedId(null);
      setDropInsertSlot(null);
      setDropColumnTarget(null);
      setDragGhost(null);
      cleanupDragRef.current = null;
    };

    cleanupDragRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('contextmenu', onWindowContextMenu, true);
  };

  const filteredSlashCommands = useMemo(() => {
    const sm = slashMenu;
    if (!sm) return EMPTY_SLASH_COMMANDS;
    const baseList = canSendToJivanos
      ? SLASH_COMMANDS
      : SLASH_COMMANDS.filter((cmd) => cmd.action !== 'send_to_jivanos');
    const q = sm.query.trim().toLowerCase();
    if (!q) return baseList;
    return baseList.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        cmd.keywords.some((k) => k.includes(q))
    );
  }, [slashMenu, canSendToJivanos]);

  const handleLargePlainTextPaste = useCallback(
    (rawText: string, targetBlockId?: string) => {
      if (readOnlyRef.current) return;
      const curBlocks = blocksRef.current;
      const curSel = selectedBlockIdsRef.current;
      const detectedLang = measure('editor:paste:parse', () =>
        detectCodeLanguage(rawText)
      );
      const codeBlock: EditorBlock = {
        id: makeId(),
        type: 'code',
        language: detectedLang,
        text: rawText,
      };
      measure('editor:paste:insert', () => {
        if (curSel.length > 0) {
          const set = new Set(curSel);
          const firstSelectedIdx = Math.max(
            0,
            curBlocks.findIndex((b) => set.has(b.id))
          );
          const remaining = curBlocks.filter((b) => !set.has(b.id));
          const insertAt = Math.max(
            0,
            Math.min(firstSelectedIdx, remaining.length)
          );
          remaining.splice(insertAt, 0, codeBlock);
          pendingCodePasteBlockIdRef.current = codeBlock.id;
          pendingCodePasteEmittedRef.current = false;
          commitBlocks(remaining, { structural: true, flushImmediate: true });
          setSelectedBlockIds([codeBlock.id]);
        } else {
          const rawIdx = targetBlockId
            ? curBlocks.findIndex((b) => b.id === targetBlockId)
            : curBlocks.length - 1;
          const index = rawIdx >= 0 ? rawIdx : curBlocks.length - 1;
          const cur = curBlocks[index];
          const shouldReplace =
            Boolean(cur) &&
            cur.type === 'paragraph' &&
            stripInlineFormatting(cur.text).trim() === '';
          const next = [...curBlocks];
          if (shouldReplace) {
            next.splice(index, 1, codeBlock);
          } else {
            next.splice(index + 1, 0, codeBlock);
          }
          pendingCodePasteBlockIdRef.current = codeBlock.id;
          pendingCodePasteEmittedRef.current = false;
          commitBlocks(next, { structural: true, flushImmediate: true });
          focusBlock(codeBlock.id);
        }
      });
      if (codePasteToastTimerRef.current !== null) {
        window.clearTimeout(codePasteToastTimerRef.current);
      }
      setCodePasteToast({ blockId: codeBlock.id, rawText });
      codePasteToastTimerRef.current = window.setTimeout(() => {
        setCodePasteToast(null);
        codePasteToastTimerRef.current = null;
      }, 12000);
    },
    [commitBlocks]
  );

  const handleConvertCodePasteToParagraphs = useCallback(() => {
    if (readOnlyRef.current || !codePasteToast) return;
    const curBlocks = blocksRef.current;
    const targetIdx = curBlocks.findIndex(
      (b) => b.id === codePasteToast.blockId
    );
    const sourceText =
      targetIdx >= 0 ? curBlocks[targetIdx].text : codePasteToast.rawText;
    const paragraphBlocks = measure('editor:paste:parse', () => {
      const lines = sourceText.replace(/\r\n?/g, '\n').split('\n');
      return lines.length > 0
        ? lines.map((line) => ({
            id: makeId(),
            type: 'paragraph' as BlockType,
            text: line,
          }))
        : [{ id: makeId(), type: 'paragraph' as BlockType, text: '' }];
    });
    const replaceLastHistoryStep = pendingCodePasteEmittedRef.current;
    const targetBlockId = codePasteToast.blockId;
    pendingCodePasteBlockIdRef.current = null;
    pendingCodePasteEmittedRef.current = false;

    const commitParagraphConversion = () => {
      measure('editor:paste:insert', () => {
        if (pendingPasteQueueRef.current) {
          drainPendingPasteChunksSync();
        }
        const liveBlocks = blocksRef.current;
        const idx = liveBlocks.findIndex((b) => b.id === targetBlockId);
        const next = [...liveBlocks];
        let focusIdx: number;
        if (idx >= 0) {
          next.splice(idx, 1, ...paragraphBlocks);
          focusIdx = idx;
        } else {
          focusIdx = next.length;
          next.push(...paragraphBlocks);
        }
        commitBlocks(next, {
          structural: true,
          flushImmediate: true,
          replaceLastHistoryStep,
          focusIndexHint: focusIdx,
          calmMutation: true,
        });
        if (paragraphBlocks[0]) {
          focusBlock(paragraphBlocks[0].id, { preventScroll: true });
        }
      });
    };

    if (paragraphBlocks.length > LARGE_PASTE_SYNC_CHUNK_SIZE && typeof window !== 'undefined') {
      setBulkActivity(true);
      window.setTimeout(() => {
        commitParagraphConversion();
        setBulkActivity(false);
      }, 0);
    } else {
      commitParagraphConversion();
    }

    if (codePasteToastTimerRef.current !== null) {
      window.clearTimeout(codePasteToastTimerRef.current);
      codePasteToastTimerRef.current = null;
    }
    setCodePasteToast(null);
  }, [codePasteToast, commitBlocks, drainPendingPasteChunksSync, setBulkActivity]);

  const handleChangeBlockTextById = useCallback(
    (value: string, blockId?: string) => {
      if (readOnlyRef.current || !blockId) return;
      const curBlocks = blocksRef.current;
      const idx = curBlocks.findIndex((b) => b.id === blockId);
      if (idx < 0) return;
      const block = curBlocks[idx];

      // Only check prefix shortcuts on short paragraph lines (avoids scanning huge notes)
      if (block.type === 'paragraph' && value.length <= 48) {
        const plain = value.includes('<') ? stripInlineFormatting(value) : value;
        if (plain === '# ') return updateBlock(block.id, { type: 'h1', text: '' });
        if (plain === '## ') return updateBlock(block.id, { type: 'h2', text: '' });
        if (plain === '### ') return updateBlock(block.id, { type: 'h3', text: '' });
        if (plain === '#### ') return updateBlock(block.id, { type: 'h4', text: '' });
        if (plain === '##### ') return updateBlock(block.id, { type: 'h5', text: '' });
        if (plain === '###### ') return updateBlock(block.id, { type: 'h6', text: '' });
        if (plain === '- ' || plain === '* ')
          return updateBlock(block.id, { type: 'bullet', text: '' });
        if (plain === '1. ')
          return updateBlock(block.id, { type: 'numbered', text: '' });
        if (plain === '[] ' || plain === '- [ ] ')
          return updateBlock(block.id, { type: 'todo', checked: false, text: '' });
        if (plain === '> ')
          return updateBlock(block.id, { type: 'quote', text: '' });
        if (plain === '---') {
          const next = curBlocks.map((b) =>
            b.id === block.id
              ? { ...b, type: 'divider' as BlockType, text: '' }
              : b
          );
          const after = createBlockOfType('paragraph', '');
          next.splice(idx + 1, 0, after);
          commitBlocks(next, { structural: true, flushImmediate: true });
          focusBlock(after.id);
          return;
        }
        const fenceMatch = /^```([a-z0-9#+-]*)\s$/i.exec(plain);
        if (plain === '```' || fenceMatch) {
          const lang = fenceMatch?.[1]
            ? normalizeCodeLanguage(fenceMatch[1])
            : 'auto';
          return updateBlock(block.id, {
            type: 'code',
            language: lang,
            text: '',
          });
        }
        if (plain === '$$')
          return updateBlock(block.id, { type: 'math', text: '' });
      }

      // Plain inline edit: update ONLY the changed block in blocksRef without calling setBlocks
      if (block.text !== value) {
        const nextBlocks = curBlocks.slice();
        nextBlocks[idx] = { ...block, text: value };
        blocksRef.current = nextBlocks;
      }

      const rowEl = blockRowRefs.current[block.id];
      if (rowEl) {
        const isRowEmpty =
          (value.includes('<')
            ? stripInlineFormatting(value).trim()
            : value.trim()) === '' && (block.childrenText ?? '').trim() === '';
        rowEl.dataset.rowEmpty = isRowEmpty ? 'true' : 'false';
      }

      if (
        block.type !== 'code' &&
        block.type !== 'math' &&
        (value.includes('/') ||
          value.includes('\\') ||
          slashMenuRef.current?.blockId === block.id)
      ) {
        const tailRaw = value.length > 160 ? value.slice(-160) : value;
        const plainTail = tailRaw.includes('<')
          ? stripInlineFormatting(tailRaw)
          : tailRaw;
        const slashMatch = /(?:^|\s)[\/\\]([a-z0-9_-]*)$/i.exec(plainTail);
        if (slashMatch) {
          openSlashMenuForBlock(block.id, slashMatch[1] || '', false);
        } else if (slashMenuRef.current?.blockId === block.id) {
          setSlashMenu(null);
        }
      }

      scheduleDebouncedEmission({ structural: false });
    },
    [commitBlocks, scheduleDebouncedEmission, updateBlock]
  );

  const handleCompositionStart = useCallback(() => {
    isComposingRef.current = true;
  }, []);

  const handleCompositionEnd = useCallback(
    (finalValue: string, blockId?: string) => {
      isComposingRef.current = false;
      if (readOnlyRef.current) return;
      if (blockId) {
        const curBlocks = blocksRef.current;
        const idx = curBlocks.findIndex((b) => b.id === blockId);
        if (idx >= 0 && curBlocks[idx].text !== finalValue) {
          const nextBlocks = curBlocks.slice();
          nextBlocks[idx] = { ...curBlocks[idx], text: finalValue };
          blocksRef.current = nextBlocks;
          const rowEl = blockRowRefs.current[blockId];
          if (rowEl) {
            const isRowEmpty =
              (finalValue.includes('<')
                ? stripInlineFormatting(finalValue).trim()
                : finalValue.trim()) === '' &&
              (curBlocks[idx].childrenText ?? '').trim() === '';
            rowEl.dataset.rowEmpty = isRowEmpty ? 'true' : 'false';
          }
        }
      }
      dirtyRef.current = true;
      lastInputAtRef.current = Date.now();
      flushPendingEmission(activeNoteIdRef.current, true);
    },
    [flushPendingEmission]
  );

  const handleKeyDownById = (
    e: React.KeyboardEvent<HTMLDivElement | HTMLTextAreaElement | HTMLInputElement>,
    blockId?: string
  ) => {
    if (!blockId) return;
    const curBlocks = blocksRef.current;
    const index = curBlocks.findIndex((b) => b.id === blockId);
    const block = index >= 0 ? curBlocks[index] : null;
    if (!block) return;

    // Copy link to block shortcut: Alt + Shift + L
    if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      void handleCopyLinkToBlock(block.id);
      return;
    }

    if (readOnly) return;

    // Duplicate block shortcut: Ctrl/Cmd + D
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicateBlock(index, selectedBlockIdsRef.current);
      return;
    }

    // Multi-block Ctrl/Cmd + A:
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') {
      const target = e.currentTarget;
      const sel = window.getSelection();
      if (target instanceof HTMLDivElement && sel && sel.rangeCount > 0) {
        const blockPlain = (target.textContent || '').replace(/\u200B/g, '');
        const selPlain = sel.toString().replace(/\u200B/g, '');
        if (blockPlain.length === 0 || selPlain.length >= blockPlain.length) {
          e.preventDefault();
          sel.removeAllRanges();
          setSelectionAnchorId(curBlocks[0]?.id ?? block.id);
          setSelectedBlockIds(curBlocks.map((b) => b.id));
          editorContainerRef.current?.focus();
          return;
        }
      }
    }

    // Shift + ArrowUp / ArrowDown across blocks switches cleanly into multi-block selection
    if (e.shiftKey && !e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const sel = window.getSelection();
      const target = e.currentTarget;
      if (target instanceof HTMLDivElement && sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const textLen = (target.textContent || '').replace(/\u200B/g, '').length;
        const nextIdx = e.key === 'ArrowDown' ? index + 1 : index - 1;
        if (nextIdx >= 0 && nextIdx < curBlocks.length) {
          const pre = document.createRange();
          pre.selectNodeContents(target);
          pre.setEnd(range.endContainer, range.endOffset);
          const atEnd = pre.toString().replace(/\u200B/g, '').length >= textLen;
          const preStart = document.createRange();
          preStart.selectNodeContents(target);
          preStart.setEnd(range.startContainer, range.startOffset);
          const atStart = preStart.toString().replace(/\u200B/g, '').length === 0;

          if ((e.key === 'ArrowDown' && atEnd) || (e.key === 'ArrowUp' && atStart)) {
            e.preventDefault();
            sel.removeAllRanges();
            const anchor = selectionAnchorIdRef.current || block.id;
            setSelectionAnchorId(anchor);
            selectBlockRange(anchor, curBlocks[nextIdx].id);
            editorContainerRef.current?.focus();
            return;
          }
        }
      }
    }

    // Shortcut: Ctrl/Cmd + Alt + Shift + C inserts/converts to Code Block
    if (
      (e.ctrlKey || e.metaKey) &&
      e.altKey &&
      e.shiftKey &&
      e.key.toLowerCase() === 'c'
    ) {
      e.preventDefault();
      if (block.type === 'paragraph') {
        updateBlock(block.id, {
          type: 'code',
          language: 'auto',
          text: stripInlineFormatting(block.text),
        });
        focusBlock(block.id);
      } else {
        insertBlockAfter(index, 'code', false);
      }
      return;
    }

    const curSlash = slashMenuRef.current;
    if (curSlash && curSlash.blockId === block.id) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashMenu((s) =>
          s
            ? {
                ...s,
                activeIndex:
                  filteredSlashCommands.length > 0
                    ? (s.activeIndex + 1) % filteredSlashCommands.length
                    : 0,
              }
            : null
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashMenu((s) =>
          s
            ? {
                ...s,
                activeIndex:
                  filteredSlashCommands.length > 0
                    ? (s.activeIndex - 1 + filteredSlashCommands.length) %
                      filteredSlashCommands.length
                    : 0,
              }
            : null
        );
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = filteredSlashCommands[curSlash.activeIndex];
        if (chosen?.action === 'send_to_jivanos') {
          triggerSendToJivanosFromSlash(block.id);
        } else if (chosen) {
          const resolved = resolveSlashCommandSelection(chosen, curSlash.query);
          convertBlockType(
            block.id,
            resolved.type,
            true,
            undefined,
            resolved.canvasVisualMode,
            resolved.studioStarter
          );
        } else {
          setSlashMenu(null);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashMenu(null);
        return;
      }
    }

    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      block.type !== 'code' &&
      block.type !== 'math'
    ) {
      e.preventDefault();
      const plainText = stripInlineFormatting(block.text);
      if (
        (block.type === 'bullet' ||
          block.type === 'numbered' ||
          block.type === 'todo') &&
        plainText.trim() === ''
      ) {
        updateBlock(block.id, { type: 'paragraph', checked: false });
        return;
      }
      const nextType: BlockType =
        block.type === 'bullet' ||
        block.type === 'numbered' ||
        block.type === 'todo'
          ? block.type
          : 'paragraph';
      insertBlockAfter(
        index,
        nextType,
        false,
        nextType === 'bullet' || nextType === 'numbered'
          ? block.listStyle
          : undefined
      );
      return;
    }

    const plainText = stripInlineFormatting(block.text);
    if (e.key === 'Backspace' && plainText === '' && curBlocks.length > 1) {
      if (block.type !== 'paragraph') {
        e.preventDefault();
        updateBlock(block.id, { type: 'paragraph', checked: false });
        return;
      }
      e.preventDefault();
      deleteBlock(index);
    }
  };

  const triggerSendToJivanosFromSlash = (id: string) => {
    const cur = blocksRef.current;
    const next = cur.map((b) => {
      if (b.id !== id) return b;
      const cleaned = b.text
        .replace(/[\/\\][^\s<]*(<\/span>)?$/i, '$1')
        .replace(/<span style="font-size:\d+px"><\/span>$/i, '')
        .trimEnd();
      return cleaned === b.text ? b : { ...b, text: cleaned };
    });
    commitBlocks(next, { structural: true, flushImmediate: true });
    setSlashMenu(null);
    setBlockMenuId(null);
    onRequestSendToJivanosRef.current?.(id);
  };

  // Stable ref-backed handlers passed to memoized BlockRow so typing never changes row callbacks
  const rowHandlersRef = useRef({
    handleBlockMouseDownCapture,
    handleGripPointerDown,
    handleKeyDownById,
    openSlashMenuForBlock,
    focusBlock,
    convertBlockType,
    triggerSendToJivanosFromSlash,
    setBlocksColorOrBg,
    handleCopyLinkToBlock,
    duplicateBlock,
    insertBlockAfter,
    moveBlock,
    deleteBlock,
    insertStructuredBlocksAfterIndex,
    insertPastedClipboardBlocksAt,
    handlePasteExternalPayload,
    resolveSlashCommandSelection,
    applyBlocksState,
    commitBlocks,
    handleLargePlainTextPaste,
  });
  rowHandlersRef.current = {
    handleBlockMouseDownCapture,
    handleGripPointerDown,
    handleKeyDownById,
    openSlashMenuForBlock,
    focusBlock,
    convertBlockType,
    triggerSendToJivanosFromSlash,
    setBlocksColorOrBg,
    handleCopyLinkToBlock,
    duplicateBlock,
    insertBlockAfter,
    moveBlock,
    deleteBlock,
    insertStructuredBlocksAfterIndex,
    insertPastedClipboardBlocksAt,
    handlePasteExternalPayload,
    resolveSlashCommandSelection,
    applyBlocksState,
    commitBlocks,
    handleLargePlainTextPaste,
  };

  const handleRowRef = useCallback((id: string, el: HTMLDivElement | null) => {
    blockRowRefs.current[id] = el;
    if (el && el.offsetHeight > 0) {
      blockHeightsRef.current.set(id, el.offsetHeight);
    }
  }, []);
  const handleInputRef = useCallback(
    (
      key: string,
      el: HTMLDivElement | HTMLTextAreaElement | HTMLInputElement | null
    ) => {
      inputRefs.current[key] = el;
    },
    []
  );
  const handleMenuTriggerRef = useCallback(
    (id: string, el: HTMLButtonElement | null) => {
      menuTriggerRefs.current[id] = el;
    },
    []
  );
  const handleRowPointerDownCaptureCb = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, id: string) => {
      rowHandlersRef.current.handleBlockMouseDownCapture(e, id);
    },
    []
  );
  const handleRowClickCb = useCallback(
    (e: React.MouseEvent<HTMLDivElement>, id: string) => {
      if (selectedBlockIdsRef.current.length === 0) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'button, input, textarea, select, [data-block-menu-root="true"]'
        )
      ) {
        return;
      }
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        setSelectedBlockIds([]);
        setSelectionAnchorId(null);
        setNativeSelectionInfo(null);
        if (!readOnlyRef.current) {
          rowHandlersRef.current.focusBlock(id);
        }
      }
    },
    []
  );
  const handleRowContextMenuCb = useCallback(
    (e: React.MouseEvent<HTMLDivElement>, id: string) => {
      if (readOnlyRef.current) return;
      const curSel = selectedBlockIdsRef.current;
      if (curSel.length > 0 && curSel.includes(id)) {
        e.preventDefault();
        e.stopPropagation();
        setBlockMenuPoint({ x: e.clientX, y: e.clientY });
        setBlockMenuId(id);
      }
    },
    []
  );
  const handleOpenSlashFromButtonCb = useCallback((id: string) => {
    if (slashMenuRef.current?.blockId === id) {
      setSlashMenu(null);
    } else {
      if (lastPointerTypeRef.current !== 'touch') {
        rowHandlersRef.current.focusBlock(id);
      }
      rowHandlersRef.current.openSlashMenuForBlock(id, '', true);
    }
  }, []);
  const handleOpenBlockMenuFromButtonCb = useCallback(
    (id: string, shiftKey: boolean, ctrlOrMetaKey: boolean) => {
      if (suppressNextGripClickRef.current === id) {
        suppressNextGripClickRef.current = null;
        return;
      }
      if (shiftKey) {
        const anchor =
          selectionAnchorIdRef.current || focusedBlockIdRef.current || id;
        setSelectionAnchorId(anchor);
        const cur = blocksRef.current;
        const aIdx = cur.findIndex((b) => b.id === anchor);
        const tIdx = cur.findIndex((b) => b.id === id);
        if (aIdx >= 0 && tIdx >= 0) {
          setSelectedBlockIds(
            cur.slice(Math.min(aIdx, tIdx), Math.max(aIdx, tIdx) + 1).map((b) => b.id)
          );
        }
        setBlockMenuId(null);
        return;
      }
      if (ctrlOrMetaKey) {
        setSelectionAnchorId(id);
        setSelectedBlockIds((prev) =>
          prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
        );
        setBlockMenuId(null);
        return;
      }
      setBlockMenuPoint(null);
      setBlockMenuId((cur) => (cur === id ? null : id));
    },
    []
  );
  const handleOpenBlockMenuContextMenuCb = useCallback(
    (id: string, fromGrip: boolean) => {
      if (
        fromGrip &&
        (lastPointerTypeRef.current === 'touch' ||
          draggedIdRef.current === id ||
          performance.now() < suppressGripContextMenuUntilRef.current)
      ) {
        return;
      }
      setSlashMenu(null);
      setBlockMenuPoint(null);
      setBlockMenuId((cur) => (fromGrip && cur === id ? null : id));
    },
    []
  );
  const handleGripPointerDownCb = useCallback(
    (
      e: React.PointerEvent<HTMLElement>,
      id: string,
      options?: { holdOnly?: boolean }
    ) => {
      rowHandlersRef.current.handleGripPointerDown(e, id, options);
    },
    []
  );
  const handleToggleSectionOpenCb = useCallback((id: string) => {
    const next = blocksRef.current.map((b) =>
      b.id === id ? { ...b, open: !b.open } : b
    );
    rowHandlersRef.current.applyBlocksState(next);
  }, []);
  const handleRequestEditBlockCb = useCallback((key?: string) => {
    if (!key) return;
    editingBlockKeyRef.current = key;
    setEditingBlockKey(key);
  }, []);
  const handleFocusRichBlockCb = useCallback((id?: string) => {
    if (!id) return;
    setFocusedBlockId(id);
    const el = inputRefs.current[id];
    if (el instanceof HTMLDivElement && pendingFontSizeRef.current !== null) {
      const pending = pendingFontSizeRef.current;
      pendingFontSizeRef.current = null;
      applyFontSizeAtSelection(el, pending);
    }
  }, []);
  const handleFocusPlainBlockCb = useCallback((id: string) => {
    setFocusedBlockId(id);
    if (selectedBlockIdsRef.current.length > 0) {
      setSelectedBlockIds([]);
      setSelectionAnchorId(null);
    }
  }, []);
  const handleKeyDownRichCb = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>, id?: string) => {
      rowHandlersRef.current.handleKeyDownById(e, id);
    },
    []
  );
  const handlePasteStructuredByIdCb = useCallback(
    (incoming: EditorBlock[], id?: string) => {
      const idx = id
        ? blocksRef.current.findIndex((b) => b.id === id)
        : blocksRef.current.length - 1;
      rowHandlersRef.current.insertStructuredBlocksAfterIndex(
        Math.max(0, idx),
        incoming,
        true
      );
    },
    []
  );
  const handlePasteClipboardByIdCb = useCallback(
    (incoming: PastedClipboardBlock[], id?: string) => {
      const idx = id
        ? blocksRef.current.findIndex((b) => b.id === id)
        : blocksRef.current.length - 1;
      rowHandlersRef.current.insertPastedClipboardBlocksAt(
        Math.max(0, idx),
        incoming
      );
    },
    []
  );
  const handlePasteLargePlainTextByIdCb = useCallback(
    (text: string, id?: string) => {
      rowHandlersRef.current.handleLargePlainTextPaste(text, id);
    },
    []
  );
  const handlePasteExternalPayloadByIdCb = useCallback(
    (payload: { plain: string; html: string }, id?: string, source?: string) => {
      rowHandlersRef.current.handlePasteExternalPayload(payload, id, source);
    },
    []
  );
  const handleInsertParagraphAfterCb = useCallback((id: string) => {
    const idx = blocksRef.current.findIndex((b) => b.id === id);
    rowHandlersRef.current.insertBlockAfter(
      Math.max(0, idx),
      'paragraph',
      false
    );
  }, []);
  const handleUnwrapColumnsCb = useCallback(
    (id: string, extracted: EditorBlock[]) => {
      const next = [...blocksRef.current];
      const idx = next.findIndex((b) => b.id === id);
      if (idx >= 0) {
        next.splice(idx, 1, ...extracted);
        rowHandlersRef.current.commitBlocks(next);
        if (extracted[0]) rowHandlersRef.current.focusBlock(extracted[0].id);
      }
    },
    []
  );
  const handlePopOutColumnBlockCb = useCallback(
    (id: string, extracted: EditorBlock, direction: 'above' | 'below') => {
      const next = [...blocksRef.current];
      const idx = next.findIndex((b) => b.id === id);
      if (idx >= 0) {
        next.splice(direction === 'above' ? idx : idx + 1, 0, extracted);
        rowHandlersRef.current.commitBlocks(next);
        rowHandlersRef.current.focusBlock(extracted.id);
      }
    },
    []
  );
  const handleColumnsSetEditingKeyCb = useCallback((nextKey: string | null) => {
    editingBlockKeyRef.current = nextKey;
    setEditingBlockKey(nextKey);
  }, []);
  const handleColumnsFocusParentCb = useCallback((id: string) => {
    setFocusedBlockId(id);
  }, []);
  const handleTurnIntoCb = useCallback((id: string, nextType: string) => {
    const isSel =
      selectedBlockIdsRef.current.includes(id) &&
      selectedBlockIdsRef.current.length > 0;
    const overrideIds = isSel ? selectedBlockIdsRef.current : undefined;
    if (nextType.startsWith('canvas:')) {
      const starter = (nextType.split(':')[1] ||
        'blank') as UnifiedStudioStarter;
      rowHandlersRef.current.convertBlockType(
        id,
        'canvas',
        false,
        overrideIds,
        'excaliself',
        starter
      );
      return;
    }
    rowHandlersRef.current.convertBlockType(
      id,
      nextType as BlockType,
      false,
      overrideIds
    );
  }, []);
  const handleSetBlockColorCb = useCallback(
    (
      id: string,
      color: EditorColorId | null,
      mode: 'text' | 'bg' | 'default'
    ) => {
      const curSel = selectedBlockIdsRef.current;
      const targets = curSel.includes(id) && curSel.length > 0 ? curSel : [id];
      rowHandlersRef.current.setBlocksColorOrBg(targets, color, mode);
    },
    []
  );
  const handleCopyLinkToBlockCb = useCallback((id: string) => {
    void rowHandlersRef.current.handleCopyLinkToBlock(id);
  }, []);
  const handleDuplicateBlockByIdCb = useCallback((id: string) => {
    const idx = blocksRef.current.findIndex((b) => b.id === id);
    const curSel = selectedBlockIdsRef.current;
    rowHandlersRef.current.duplicateBlock(
      Math.max(0, idx),
      curSel.includes(id) ? curSel : undefined
    );
  }, []);
  const handleAddBelowByIdCb = useCallback((id: string) => {
    const idx = blocksRef.current.findIndex((b) => b.id === id);
    setBlockMenuId(null);
    rowHandlersRef.current.insertBlockAfter(Math.max(0, idx), 'paragraph', true);
  }, []);
  const handleMoveUpByIdCb = useCallback((id: string) => {
    const idx = blocksRef.current.findIndex((b) => b.id === id);
    if (idx > 0) rowHandlersRef.current.moveBlock(idx, idx - 1);
  }, []);
  const handleMoveDownByIdCb = useCallback((id: string) => {
    const idx = blocksRef.current.findIndex((b) => b.id === id);
    if (idx >= 0) rowHandlersRef.current.moveBlock(idx, idx + 1);
  }, []);
  const handleDeleteBlockByIdCb = useCallback((id: string) => {
    const idx = blocksRef.current.findIndex((b) => b.id === id);
    const curSel = selectedBlockIdsRef.current;
    rowHandlersRef.current.deleteBlock(
      Math.max(0, idx),
      curSel.includes(id) ? curSel : undefined
    );
  }, []);
  const handleSelectSlashCommandCb = useCallback(
    (id: string, cmd: SlashCommandItem, query: string) => {
      if (cmd.action === 'send_to_jivanos') {
        rowHandlersRef.current.triggerSendToJivanosFromSlash(id);
        return;
      }
      const resolved = rowHandlersRef.current.resolveSlashCommandSelection(
        cmd,
        query
      );
      rowHandlersRef.current.convertBlockType(
        id,
        resolved.type,
        true,
        undefined,
        resolved.canvasVisualMode,
        resolved.studioStarter
      );
    },
    []
  );
  const handleSendToJivanosByIdCb = useCallback((id: string) => {
    setBlockMenuId(null);
    setSlashMenu(null);
    onRequestSendToJivanosRef.current?.(id);
  }, []);
  const handleOpenInJivanosByLinkIdCb = useCallback((linkId: string) => {
    setBlockMenuId(null);
    onOpenInJivanosRef.current?.(linkId);
  }, []);
  const handleRemoveTaskLinkByIdCb = useCallback((id: string, linkId: string) => {
    setBlockMenuId(null);
    onRemoveTaskLinkRef.current?.(id, linkId);
  }, []);
  const handleSelectTocHeadingCb = useCallback((headingText: string) => {
    const targetBlk = blocksRef.current.find(
      (b) => stripInlineFormatting(b.text).trim() === headingText.trim()
    );
    if (targetBlk) {
      const rowEl = blockRowRefs.current[targetBlk.id];
      rowEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const hasTocBlock = useMemo(
    () => blocks.some((b) => b.type === 'toc'),
    [blocks]
  );
  const tocHeadings = useMemo(() => {
    if (!hasTocBlock) return undefined;
    return blocks
      .filter((b) =>
        [
          'h1',
          'h2',
          'h3',
          'h4',
          'h5',
          'h6',
          'toggle_h1',
          'toggle_h2',
          'toggle_h3',
        ].includes(b.type)
      )
      .map((b) => ({
        id: b.id,
        level: b.type.startsWith('toggle_h')
          ? Number(b.type.replace('toggle_h', ''))
          : Number(b.type.slice(1)),
        text: stripInlineFormatting(b.text),
      }));
  }, [blocks, hasTocBlock]);

  const isWindowed = blocks.length > BLOCK_WINDOW_THRESHOLD;

  useEffect(() => {
    if (!isWindowed) {
      return;
    }
    const container = editorContainerRef.current;
    if (!container) return;
    const scrollHost =
      (container.closest('.overflow-y-auto') as HTMLElement | null) ?? window;

    const recomputeWindow = () => {
      scrollRafRef.current = null;
      const cur = blocksRef.current;
      if (cur.length <= BLOCK_WINDOW_THRESHOLD) return;
      const viewportH =
        scrollHost === window
          ? window.innerHeight || 800
          : (scrollHost as HTMLElement).clientHeight || 800;
      const scrollTop =
        scrollHost === window
          ? window.scrollY || 0
          : (scrollHost as HTMLElement).scrollTop || 0;
      const heights = blockHeightsRef.current;
      let acc = 0;
      let startIdx = 0;
      while (startIdx < cur.length) {
        const h = heights.get(cur[startIdx].id) ?? DEFAULT_ESTIMATED_BLOCK_HEIGHT_PX;
        if (acc + h >= scrollTop) break;
        acc += h;
        startIdx += 1;
      }
      let endIdx = startIdx;
      let covered = 0;
      while (endIdx < cur.length && covered < viewportH) {
        covered += heights.get(cur[endIdx].id) ?? DEFAULT_ESTIMATED_BLOCK_HEIGHT_PX;
        endIdx += 1;
      }
      const nextStart = Math.max(0, startIdx - BLOCK_WINDOW_OVERSCAN);
      const nextEnd = Math.min(cur.length, Math.max(endIdx + BLOCK_WINDOW_OVERSCAN, nextStart + 40));
      setWindowRange((prev) =>
        prev.start === nextStart && prev.end === nextEnd
          ? prev
          : { start: nextStart, end: nextEnd }
      );
    };

    const onScroll = () => {
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current =
        typeof window.requestAnimationFrame === 'function'
          ? window.requestAnimationFrame(recomputeWindow)
          : window.setTimeout(recomputeWindow, 16);
    };

    recomputeWindow();
    scrollHost.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      scrollHost.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (scrollRafRef.current !== null) {
        if (typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(scrollRafRef.current);
        } else {
          window.clearTimeout(scrollRafRef.current);
        }
        scrollRafRef.current = null;
      }
    };
  }, [isWindowed, blocks.length]);

  const effectiveStart = isWindowed
    ? Math.max(0, Math.min(windowRange.start, Math.max(0, blocks.length - 1)))
    : 0;
  const effectiveEnd = isWindowed
    ? Math.min(blocks.length, Math.max(windowRange.end, effectiveStart + 1))
    : blocks.length;

  let topSpacerPx = 0;
  let bottomSpacerPx = 0;
  const renderedIndices: number[] = [];
  if (isWindowed) {
    const heights = blockHeightsRef.current;
    const pinnedSet = new Set<number>();
    for (let i = effectiveStart; i < effectiveEnd; i += 1) {
      pinnedSet.add(i);
    }
    const pinBlockId = (rawId: string | null | undefined) => {
      if (!rawId) return;
      const baseId = rawId.includes(':') ? rawId.split(':')[0] : rawId;
      const idx = blocks.findIndex((b) => b.id === baseId);
      if (idx >= 0) pinnedSet.add(idx);
    };
    pinBlockId(editingBlockKey);
    pinBlockId(focusedBlockId);
    pinBlockId(blockMenuId);
    pinBlockId(slashMenu?.blockId);
    pinBlockId(draggedId);
    if (selectedBlockIds.length > 0) {
      pinBlockId(selectedBlockIds[0]);
      pinBlockId(selectedBlockIds[selectedBlockIds.length - 1]);
    }
    const sorted = Array.from(pinnedSet).sort((a, b) => a - b);
    renderedIndices.push(...sorted);

    // Top & bottom spacers account strictly for unrendered blocks before/after contiguous window
    for (let i = 0; i < effectiveStart; i += 1) {
      topSpacerPx += heights.get(blocks[i].id) ?? DEFAULT_ESTIMATED_BLOCK_HEIGHT_PX;
    }
    for (let i = effectiveEnd; i < blocks.length; i += 1) {
      bottomSpacerPx += heights.get(blocks[i].id) ?? DEFAULT_ESTIMATED_BLOCK_HEIGHT_PX;
    }
  }

  let runNumber = 0;
  let lastRunNumStyle: NumberedListStyle | null = null;
  if (isWindowed && effectiveStart > 0) {
    let scan = effectiveStart - 1;
    let count = 0;
    const firstStyle =
      blocks[effectiveStart]?.type === 'numbered'
        ? blocks[effectiveStart].listStyle &&
          VALID_NUMBERED_STYLES.has(blocks[effectiveStart].listStyle!)
          ? (blocks[effectiveStart].listStyle as NumberedListStyle)
          : 'decimal'
        : null;
    if (firstStyle) {
      while (scan >= 0 && blocks[scan].type === 'numbered') {
        const s: NumberedListStyle =
          blocks[scan].listStyle && VALID_NUMBERED_STYLES.has(blocks[scan].listStyle!)
            ? (blocks[scan].listStyle as NumberedListStyle)
            : 'decimal';
        if (s !== firstStyle) break;
        count += 1;
        if (typeof blocks[scan].listStart === 'number' && blocks[scan].listStart! > 0) {
          count += blocks[scan].listStart! - 1;
          break;
        }
        scan -= 1;
      }
      runNumber = count;
      lastRunNumStyle = firstStyle;
    }
  }

  return (
    <div
      ref={editorContainerRef}
      tabIndex={-1}
      data-block-editor="true"
      data-block-windowed={isWindowed ? 'true' : undefined}
      style={
        {
          '--jl-body-fs': `${fontSize}px`,
          '--jl-body-lh': String(lineHeight),
          '--jl-marker-lh': `${Math.max(20, Math.round(fontSize * lineHeight) + 4)}px`,
          ...(kbViewport.isKeyboardOpen
            ? { paddingBottom: `${kbViewport.keyboardInset + 64}px` }
            : {}),
        } as React.CSSProperties
      }
      onBlur={(e) => {
        if (
          !readOnlyRef.current &&
          (!e.relatedTarget ||
            !editorContainerRef.current?.contains(e.relatedTarget as Node))
        ) {
          flushPendingEmission(activeNoteIdRef.current, true);
        }
      }}
      onPointerDownCapture={(e) => {
        if (e.pointerType === 'touch' || e.pointerType === 'pen' || e.pointerType === 'mouse') {
          lastPointerTypeRef.current = e.pointerType;
        }
      }}
      onTouchStartCapture={() => {
        lastPointerTypeRef.current = 'touch';
      }}
      onClick={(e) => {
        const target = e.target instanceof Element ? e.target : null;
        if (
          !target ||
          target.closest('[data-link-action-bar="true"]') ||
          target.closest('[data-inline-math-popover="true"]')
        ) {
          return;
        }

        // Inline KaTeX Equation chip click -> open Floating Inline Equation Popover
        const mathSpan = target.closest('[data-inline-math]') as HTMLSpanElement | null;
        if (mathSpan && !readOnly) {
          const richEl = mathSpan.closest<HTMLDivElement>('[data-rich-block="true"]');
          if (richEl && editorContainerRef.current?.contains(richEl)) {
            e.preventDefault();
            e.stopPropagation();
            if (richEl.contentEditable !== 'true') {
              richEl.contentEditable = 'true';
            }
            activeRichElRef.current = richEl;
            const rect = mathSpan.getBoundingClientRect();
            const popW = 320;
            const clampedLeft = Math.max(
              12,
              Math.min(window.innerWidth - popW - 12, rect.left)
            );
            const top = rect.top > 190 ? rect.top - 168 : rect.bottom + 8;
            setActiveLinkBar(null);
            setInlineMathPopover({
              richEl,
              spanEl: mathSpan,
              tex: mathSpan.getAttribute('data-inline-math') || '',
              top,
              left: clampedLeft,
            });
            return;
          }
        }

        const anchor = target.closest('a') as HTMLAnchorElement | null;
        if (!anchor) return;
        const richEl = anchor.closest<HTMLDivElement>('[data-rich-block="true"]');
        if (!richEl || !editorContainerRef.current?.contains(richEl)) return;

        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) return;

        const rawHref = anchor.getAttribute('href') || '';
        const safeHref = sanitizeHref(rawHref);
        const linkedNoteId =
          anchor.getAttribute('data-note-link') || extractNoteLinkId(rawHref);

        if (readOnly || e.metaKey || e.ctrlKey) {
          if (linkedNoteId) {
            e.preventDefault();
            e.stopPropagation();
            onOpenLinkedNote?.(linkedNoteId);
            return;
          }
          if (!safeHref) {
            e.preventDefault();
          }
          return;
        }

        // Edit mode: show sleek Floating Link Action Bar
        e.preventDefault();
        e.stopPropagation();
        activeRichElRef.current = richEl;
        editingLinkAnchorRef.current = anchor;
        const rect = anchor.getBoundingClientRect();
        const barWidth = 280;
        const clampedLeft = Math.max(
          12,
          Math.min(window.innerWidth - barWidth - 12, rect.left)
        );
        const showAbove = rect.top > 110;
        const top = showAbove ? rect.top - 48 : rect.bottom + 8;
        setLinkBarCopied(false);
        setActiveLinkBar({
          anchorEl: anchor,
          richEl,
          href: safeHref || rawHref,
          text: (anchor.textContent || '').replace(/\u200B/g, ''),
          noteId: linkedNoteId,
          top,
          left: clampedLeft,
        });
      }}
      onCopy={(e) => {
        if (selectedBlockIds.length > 0) {
          const set = new Set(selectedBlockIds);
          const selBlocks = blocksRef.current.filter((b) => set.has(b.id));
          if (selBlocks.length === 0) return;
          e.preventDefault();
          copyBlocksToClipboard(e.clipboardData, selBlocks);
          return;
        }
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
        const range = sel.getRangeAt(0);
        const extracted = extractRangeBlocksPayload(range);
        if (extracted && extracted.blocks.length > 1) {
          e.preventDefault();
          e.clipboardData.setData('application/x-jivanlekh-blocks', extracted.json);
          e.clipboardData.setData('text/html', extracted.html);
          e.clipboardData.setData('text/plain', extracted.plain);
          lastInternalRichClipboard = {
            plainText: extracted.plain,
            normalizedPlain: normalizeClipboardPlain(extracted.plain),
            blocks: extracted.blocks,
            copiedAt: Date.now(),
          };
        }
      }}
      onCut={(e) => {
        if (readOnly) return;
        if (selectedBlockIds.length > 0) {
          const set = new Set(selectedBlockIds);
          const curBlocks = blocksRef.current;
          const selBlocks = curBlocks.filter((b) => set.has(b.id));
          if (selBlocks.length === 0) return;
          e.preventDefault();
          copyBlocksToClipboard(e.clipboardData, selBlocks);
          const firstIdx = curBlocks.findIndex((b) => set.has(b.id));
          deleteBlock(Math.max(0, firstIdx), selectedBlockIds);
          return;
        }
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
        const range = sel.getRangeAt(0);
        const extracted = extractRangeBlocksPayload(range);
        if (extracted && extracted.blocks.length > 1) {
          e.preventDefault();
          e.clipboardData.setData('application/x-jivanlekh-blocks', extracted.json);
          e.clipboardData.setData('text/html', extracted.html);
          e.clipboardData.setData('text/plain', extracted.plain);
          lastInternalRichClipboard = {
            plainText: extracted.plain,
            normalizedPlain: normalizeClipboardPlain(extracted.plain),
            blocks: extracted.blocks,
            copiedAt: Date.now(),
          };
          deleteActiveNativeSelection();
        }
      }}
      onPaste={(e) => {
        if (
          e.target instanceof HTMLTextAreaElement ||
          e.target instanceof HTMLInputElement
        ) {
          return;
        }
        if (readOnly || selectedBlockIds.length === 0) return;
        measure('editor:pasteBlocks', () => {
        e.preventDefault();
        const curBlocks = blocksRef.current;
        const set = new Set(selectedBlockIds);
        const firstIdx = Math.max(
          0,
          curBlocks.findIndex((b) => set.has(b.id))
        );
        const blocksJson = e.clipboardData.getData('application/x-jivanlekh-blocks');
        if (blocksJson) {
          const parsed = measure('editor:paste:parse', () => {
            try {
              const raw = JSON.parse(blocksJson);
              return Array.isArray(raw) && raw.length > 0
                ? (raw as EditorBlock[])
                : null;
            } catch {
              return null;
            }
          });
          if (parsed) {
            insertStructuredBlocksAfterIndex(firstIdx, parsed, true);
            return;
          }
        }
        const html = e.clipboardData.getData('text/html');
        const plain = e.clipboardData.getData('text/plain');
        if (!html && !plain) return;

        if (plain) {
          const normPlain = normalizeClipboardPlain(plain);
          if (
            normPlain &&
            lastInternalRichClipboard &&
            Date.now() - lastInternalRichClipboard.copiedAt < 15 * 60 * 1000 &&
            lastInternalRichClipboard.normalizedPlain === normPlain &&
            lastInternalRichClipboard.blocks &&
            lastInternalRichClipboard.blocks.length > 0
          ) {
            insertStructuredBlocksAfterIndex(
              firstIdx,
              lastInternalRichClipboard.blocks,
              true
            );
            return;
          }
        }

        const detection = measure('editor:paste:detect', () => {
          const normalizedPlain = (plain || '').replace(/\r\n?/g, '\n');
          const hasMdBlock = Boolean(plain) && looksLikeMarkdownBlockText(plain);
          const hasRichHtml = Boolean(html) && htmlHasSemanticRichStructure(html);
          const lines = normalizedPlain ? normalizedPlain.split('\n') : [];
          const isLargePlainNoMd =
            lines.length > 300 &&
            !hasMdBlock &&
            !hasRichHtml &&
            !hasMarkdownBlockSyntaxInLines(lines);
          return { normalizedPlain, isLargePlainNoMd, lines };
        });

        if (detection.isLargePlainNoMd) {
          beginPerfContext('paste', 'render', 2000);
          recordPasteEvent({
            formats: html ? ['text/plain', 'text/html'] : ['text/plain'],
            sizeBytes: (plain?.length ?? 0) + (html?.length ?? 0),
            lineCounts: { total: detection.lines.length },
            blocksCreated: 1,
            parseMs: 0,
            source: 'paste',
          });
          handleLargePlainTextPaste(detection.normalizedPlain, curBlocks[firstIdx]?.id);
          return;
        }

        handlePasteExternalPayload({ plain, html }, curBlocks[firstIdx]?.id, 'paste');
        });
      }}
      onKeyDown={(e) => {
        if (
          e.target instanceof HTMLTextAreaElement ||
          e.target instanceof HTMLInputElement
        ) {
          return;
        }
        if (e.key === 'Escape' && cancelActivePasteStaging(true)) {
          e.preventDefault();
          return;
        }
        if (selectedBlockIds.length === 0) {
          if (
            !readOnly &&
            nativeSelectionInfo?.isMultiBlock &&
            (e.key === 'Backspace' || e.key === 'Delete')
          ) {
            e.preventDefault();
            deleteActiveNativeSelection();
          }
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          setSelectedBlockIds([]);
          setSelectionAnchorId(null);
          return;
        }
        if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'l') {
          e.preventDefault();
          void handleCopyLinkToBlock(selectedBlockIds[0]);
          return;
        }
        if (readOnly) return;
        const curBlocks = blocksRef.current;
        if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault();
          const set = new Set(selectedBlockIds);
          const firstIdx = Math.max(
            0,
            curBlocks.findIndex((b) => set.has(b.id))
          );
          deleteBlock(firstIdx, selectedBlockIds);
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
          e.preventDefault();
          duplicateBlock(0, selectedBlockIds);
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          setSelectedBlockIds(curBlocks.map((b) => b.id));
          return;
        }
        if (e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
          e.preventDefault();
          const anchor = selectionAnchorId || selectedBlockIds[0];
          const edgeId =
            selectedBlockIds[e.key === 'ArrowDown' ? selectedBlockIds.length - 1 : 0];
          const edgeIdx = curBlocks.findIndex((b) => b.id === edgeId);
          if (edgeIdx >= 0) {
            const nextIdx =
              e.key === 'ArrowDown'
                ? Math.min(curBlocks.length - 1, edgeIdx + 1)
                : Math.max(0, edgeIdx - 1);
            selectBlockRange(anchor, curBlocks[nextIdx].id);
          }
        }
      }}
      className="flex-1 flex flex-col space-y-1.5 pb-6 outline-none select-text"
    >
      {pasteProgressHint && !readOnly && (
        <div
          role="progressbar"
          aria-label="Pasting content"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pasteProgressHint.pct * 100)}
          data-testid="paste-progress-hint"
          data-visible="true"
          className="jl-paste-progress-track"
        >
          <div
            className="jl-paste-progress-fill"
            style={{ width: `${Math.max(8, Math.round(pasteProgressHint.pct * 100))}%` }}
          />
          <span className="sr-only">{pasteProgressHint.label}</span>
        </div>
      )}

      {isWindowed && topSpacerPx > 0 && (
        <div
          data-block-spacer="top"
          aria-hidden="true"
          style={{ height: `${topSpacerPx}px` }}
        />
      )}

      {(isWindowed ? renderedIndices : blocks.map((_, i) => i)).map((index) => {
        const block = blocks[index];
        if (!block) return null;
        if (block.type === 'numbered') {
          const curNumStyle: NumberedListStyle =
            block.listStyle && VALID_NUMBERED_STYLES.has(block.listStyle)
              ? (block.listStyle as NumberedListStyle)
              : 'decimal';
          if (typeof block.listStart === 'number' && block.listStart > 0) {
            runNumber = block.listStart;
            lastRunNumStyle = curNumStyle;
          } else if (lastRunNumStyle !== curNumStyle) {
            runNumber = 1;
            lastRunNumStyle = curNumStyle;
          } else {
            runNumber += 1;
          }
        } else {
          runNumber = 0;
          lastRunNumStyle = null;
        }
        const displayNumber = runNumber;

        const isSlashHere = !readOnly && slashMenu?.blockId === block.id;
        const isMenuOpen = !readOnly && blockMenuId === block.id;
        const isBlockSelected = selectedBlockIds.includes(block.id);
        const draggedFromIdx = draggedId
          ? blocks.findIndex((b) => b.id === draggedId)
          : -1;
        const showTopDropLine =
          draggedId !== null &&
          dropInsertSlot === index &&
          draggedFromIdx !== index &&
          draggedFromIdx !== index - 1;
        const showBottomDropLine =
          draggedId !== null &&
          index === blocks.length - 1 &&
          dropInsertSlot === blocks.length &&
          draggedFromIdx !== blocks.length - 1;

        let menuWords = 0;
        let menuChars = 0;
        let blockTypeDisplayLabel = '';
        let menuAnchorEl: HTMLElement | null = null;
        if (isMenuOpen) {
          const targetBlocksForMenu = getTargetedBlocks(block.id);
          const targetedPlain = targetBlocksForMenu
            .map((b) =>
              stripInlineFormatting(
                `${b.text || ''} ${b.childrenText || ''}`.trim()
              )
            )
            .filter(Boolean)
            .join(' ');
          menuWords = targetedPlain.trim()
            ? targetedPlain.trim().split(/\s+/).length
            : 0;
          menuChars = targetedPlain.length;
          blockTypeDisplayLabel = [
            'sketch',
            'mindmap',
            'network',
            'mermaid',
            'chart',
            'canvas',
          ].includes(block.type)
            ? 'Jeevan Draw'
            : SLASH_COMMANDS.find((c) => c.type === block.type)?.label ||
              block.type.toUpperCase();
          const rowIsEmpty =
            blockRowRefs.current[block.id]?.dataset.rowEmpty === 'true' ||
            stripInlineFormatting(block.text).trim() === '';
          menuAnchorEl =
            (rowIsEmpty
              ? menuTriggerRefs.current[`${block.id}:plus`]
              : menuTriggerRefs.current[block.id]) ??
            menuTriggerRefs.current[block.id] ??
            blockRowRefs.current[block.id] ??
            null;
        }

        const needsNotesProp =
          block.type === 'sketch' ||
          block.type === 'mindmap' ||
          block.type === 'network' ||
          block.type === 'mermaid' ||
          block.type === 'chart' ||
          block.type === 'include' ||
          block.type === 'canvas';

        return (
          <BlockRow
            key={block.id}
            block={block}
            index={index}
            displayNumber={displayNumber}
            readOnly={readOnly}
            safeMode={safeMode}
            fontSize={fontSize}
            lineHeight={lineHeight}
            textAlign={textAlign}
            isFirstBlock={index === 0}
            isLastBlock={index === blocks.length - 1}
            isOnlyBlock={blocks.length === 1}
            isEditing={
              selectedBlockIds.length === 0 && editingBlockKey === block.id
            }
            isChildrenEditing={
              selectedBlockIds.length === 0 &&
              editingBlockKey === `${block.id}:children`
            }
            editingBlockKey={
              block.type === 'columns' ? editingBlockKey : null
            }
            hasSelection={selectedBlockIds.length > 0}
            isBlockSelected={isBlockSelected}
            selectedCount={isBlockSelected ? selectedBlockIds.length : 1}
            isMenuOpen={isMenuOpen}
            isSlashHere={isSlashHere}
            isDragged={draggedId === block.id}
            isFlash={flashBlockId === block.id}
            isLinkCopied={linkCopiedBlockId === block.id}
            showTopDropLine={showTopDropLine}
            showBottomDropLine={showBottomDropLine}
            dropColumnTarget={
              draggedId !== null && dropColumnTarget?.blockId === block.id
                ? dropColumnTarget
                : null
            }
            slashMenuState={isSlashHere ? slashMenu : null}
            filteredSlashCommands={
              isSlashHere ? filteredSlashCommands : EMPTY_SLASH_COMMANDS
            }
            blockMenuPoint={isMenuOpen ? blockMenuPoint : null}
            menuAnchorEl={menuAnchorEl}
            menuWordCount={menuWords}
            menuCharCount={menuChars}
            blockTypeDisplayLabel={blockTypeDisplayLabel}
            otherNotesForBlocks={needsNotesProp ? otherNotesForBlocks : undefined}
            allNotes={block.type === 'columns' ? allNotes : undefined}
            noteMarkdown={block.type === 'columns' ? markdown : undefined}
            noteId={block.type === 'columns' ? noteId : undefined}
            tocHeadings={block.type === 'toc' ? tocHeadings : undefined}
            lastPointerTypeRef={lastPointerTypeRef}
            onRowRef={handleRowRef}
            onInputRef={handleInputRef}
            onMenuTriggerRef={handleMenuTriggerRef}
            onRowPointerDownCapture={handleRowPointerDownCaptureCb}
            onRowClick={handleRowClickCb}
            onRowContextMenu={handleRowContextMenuCb}
            onOpenSlashFromButton={handleOpenSlashFromButtonCb}
            onOpenBlockMenuFromButton={handleOpenBlockMenuFromButtonCb}
            onOpenBlockMenuContextMenu={handleOpenBlockMenuContextMenuCb}
            onGripPointerDown={handleGripPointerDownCb}
            onUpdateBlock={updateBlock}
            onToggleSectionOpen={handleToggleSectionOpenCb}
            onRequestEditBlock={handleRequestEditBlockCb}
            onFocusRichBlock={handleFocusRichBlockCb}
            onFocusPlainBlock={handleFocusPlainBlockCb}
            onSelectionActivity={captureSelectionFromEl}
            onRequestInlineMath={openInlineMathPopoverForEl}
            onChangeBlockText={handleChangeBlockTextById}
            onKeyDownRich={handleKeyDownRichCb}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
            onPasteStructuredById={handlePasteStructuredByIdCb}
            onPasteClipboardById={handlePasteClipboardByIdCb}
            onPasteLargePlainTextById={handlePasteLargePlainTextByIdCb}
            onPasteExternalPayloadById={handlePasteExternalPayloadByIdCb}
            onInsertParagraphAfter={handleInsertParagraphAfterCb}
            onUnwrapColumns={handleUnwrapColumnsCb}
            onPopOutColumnBlock={handlePopOutColumnBlockCb}
            onColumnsSetEditingKey={handleColumnsSetEditingKeyCb}
            onColumnsRegisterInputRef={handleInputRef}
            onColumnsFocusParent={handleColumnsFocusParentCb}
            onTurnInto={handleTurnIntoCb}
            onSetBlockColor={handleSetBlockColorCb}
            onCopyLinkToBlock={handleCopyLinkToBlockCb}
            onDuplicateBlock={handleDuplicateBlockByIdCb}
            onAddBelow={handleAddBelowByIdCb}
            onMoveUp={handleMoveUpByIdCb}
            onMoveDown={handleMoveDownByIdCb}
            onDeleteBlockById={handleDeleteBlockByIdCb}
            onSelectSlashCommand={handleSelectSlashCommandCb}
            onSelectTocHeading={handleSelectTocHeadingCb}
            onOpenLinkedNote={onOpenLinkedNote}
            onSaveCanvasAttachment={onSaveCanvasAttachment}
            onRequestUnlockEdit={onRequestUnlockEdit}
            autoFullscreenCanvas={autoFullscreenCanvas && block.type === 'canvas'}
            onExitFullscreenCanvas={onExitFullscreenCanvas}
            taskLink={
              block.linkId && noteTaskLinks && ALLOWED_LINK_BLOCK_TYPES.has(block.type)
                ? noteTaskLinks[block.linkId]
                : undefined
            }
            canSendToJivanos={
              !readOnly &&
              canSendToJivanos &&
              ALLOWED_LINK_BLOCK_TYPES.has(block.type)
            }
            onSendToJivanos={handleSendToJivanosByIdCb}
            onOpenInJivanos={handleOpenInJivanosByLinkIdCb}
            onRemoveTaskLink={handleRemoveTaskLinkByIdCb}
          />
        );
      })}

      {isWindowed && bottomSpacerPx > 0 && (
        <div
          data-block-spacer="bottom"
          aria-hidden="true"
          style={{ height: `${bottomSpacerPx}px` }}
        />
      )}

      {/* Quick click-to-append clean empty block at bottom — ONLY shown when the last block is NOT already an empty paragraph (prevents duplicate stacked + buttons!) */}
      {!readOnly &&
        (() => {
          const last = blocks[blocks.length - 1];
          const lastIsEmptyParagraph =
            last &&
            last.type === 'paragraph' &&
            stripInlineFormatting(last.text).trim() === '';
          if (lastIsEmptyParagraph) return null;
          return (
            <button
              type="button"
              data-slash-trigger="true"
              onClick={() => {
                insertBlockAfter(blocks.length - 1, 'paragraph', false);
              }}
              className="mt-1.5 px-0.5 py-1 rounded-lg text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 inline-flex items-center gap-1.5 transition-colors select-none"
            >
              <span className="w-5 flex items-center justify-center shrink-0">
                <Plus className="w-3.5 h-3.5" />
              </span>
              <span>Add block or type “/”</span>
            </button>
          );
        })()}

      {/* Bottom-Floating Selection Actions Bar (never obscured by Android's top Cut/Copy/Paste popup) */}
      {(selectedBlockIds.length > 0 || nativeSelectionInfo?.isMultiBlock) && (
        <div
          data-selection-bar="true"
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          className="sticky bottom-2 z-30 mt-3 px-2.5 py-1.5 rounded-2xl bg-sky-50 dark:bg-sky-950 border border-sky-200 dark:border-sky-800/80 text-xs text-sky-900 dark:text-sky-100 flex items-center justify-between gap-1.5 shadow-lg select-none"
        >
          <span className="font-semibold tabular-nums truncate pl-1 text-[11px]">
            {selectedBlockIds.length > 0
              ? `${selectedBlockIds.length} block${selectedBlockIds.length === 1 ? '' : 's'}`
              : 'Selected'}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {selectedBlockIds.length > 0 && (
              <>
                <button
                  type="button"
                  title="Extend selection up 1 block"
                  aria-label="Extend selection up"
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => expandSelectionDirection('up')}
                  className="h-7 w-7 rounded-lg border border-sky-200/90 dark:border-sky-800 bg-white/85 dark:bg-sky-900/50 hover:bg-sky-100 dark:hover:bg-sky-900 flex items-center justify-center transition-colors"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Extend selection down 1 block"
                  aria-label="Extend selection down"
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => expandSelectionDirection('down')}
                  className="h-7 w-7 rounded-lg border border-sky-200/90 dark:border-sky-800 bg-white/85 dark:bg-sky-900/50 hover:bg-sky-100 dark:hover:bg-sky-900 flex items-center justify-center transition-colors"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              title="Select all blocks in note"
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={selectAllNoteBlocks}
              className="h-7 px-2 rounded-lg border border-sky-200/90 dark:border-sky-800 bg-white/85 dark:bg-sky-900/50 hover:bg-sky-100 dark:hover:bg-sky-900 text-[11px] font-semibold transition-colors"
            >
              All
            </button>
            <button
              type="button"
              title="Copy selected content"
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void copySelectedBlocksOrText()}
              className="h-7 px-2 rounded-lg border border-sky-200/90 dark:border-sky-800 bg-white/85 dark:bg-sky-900/50 hover:bg-sky-100 dark:hover:bg-sky-900 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
            >
              {selectionCopied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </>
              )}
            </button>
            {!readOnly && (
              <>
                <button
                  type="button"
                  title="Cut selected content"
                  aria-label="Cut selected content"
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={async () => {
                    await copySelectedBlocksOrText();
                    if (selectedBlockIds.length > 0) {
                      const set = new Set(selectedBlockIds);
                      const firstIdx = Math.max(
                        0,
                        blocksRef.current.findIndex((b) => set.has(b.id))
                      );
                      deleteBlock(firstIdx, selectedBlockIds);
                      setNativeSelectionInfo(null);
                    } else {
                      deleteActiveNativeSelection();
                    }
                  }}
                  className="h-7 w-7 rounded-lg border border-sky-200/90 dark:border-sky-800 bg-white/85 dark:bg-sky-900/50 hover:bg-sky-100 dark:hover:bg-sky-900 flex items-center justify-center transition-colors"
                >
                  <Scissors className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Delete selected content"
                  aria-label="Delete selected content"
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    triggerSelectionHaptic(10);
                    if (selectedBlockIds.length > 0) {
                      const set = new Set(selectedBlockIds);
                      const firstIdx = Math.max(
                        0,
                        blocksRef.current.findIndex((b) => set.has(b.id))
                      );
                      deleteBlock(firstIdx, selectedBlockIds);
                      setNativeSelectionInfo(null);
                    } else {
                      deleteActiveNativeSelection();
                    }
                  }}
                  className="h-7 w-7 rounded-lg border border-rose-200/90 dark:border-rose-800/80 bg-white/85 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/50 flex items-center justify-center transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              title="Clear selection"
              aria-label="Clear selection"
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={clearAllBlockSelections}
              className="h-7 w-7 rounded-lg border border-sky-200/90 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900 flex items-center justify-center transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {codePasteToast && !readOnly && (
        <div
          data-code-paste-toast="true"
          className="fixed bottom-[calc(max(1rem,var(--jl-safe-bottom))+var(--jl-kb-inset,0px))] left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-xl bg-slate-900/95 dark:bg-slate-100/95 text-white dark:text-slate-900 shadow-lg border border-slate-700/60 dark:border-slate-300 flex items-center gap-2 text-xs font-medium max-w-[92vw]"
        >
          <span>Pasted as code block</span>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <button
            type="button"
            onClick={handleConvertCodePasteToParagraphs}
            className="underline font-semibold text-emerald-300 dark:text-emerald-700 hover:opacity-85 cursor-pointer"
          >
            Convert to paragraphs
          </button>
          <button
            type="button"
            aria-label="Dismiss paste notice"
            onClick={() => {
              if (codePasteToastTimerRef.current !== null) {
                window.clearTimeout(codePasteToastTimerRef.current);
                codePasteToastTimerRef.current = null;
              }
              setCodePasteToast(null);
            }}
            className="ml-0.5 p-0.5 rounded hover:bg-white/10 dark:hover:bg-black/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {draggedId && dragGhost && (
        <div
          aria-hidden="true"
          style={{
            top: `${Math.max(56, Math.min(window.innerHeight - 64, dragGhost.y - 50))}px`,
          }}
          className="fixed left-1/2 -translate-x-1/2 z-50 pointer-events-none px-3 py-1.5 rounded-xl bg-slate-900/92 dark:bg-slate-100/95 text-white dark:text-slate-900 shadow-lg border border-emerald-500/40 flex items-center gap-2 text-xs font-medium max-w-[78vw] animate-in fade-in duration-75"
        >
          <GripVertical className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600 shrink-0" />
          <span className="truncate">{dragGhost.label}</span>
        </div>
      )}

      {/* Floating Link Preview / Action Bar */}
      {activeLinkBar && (
        <div
          data-link-action-bar="true"
          style={{
            top: `${Math.max(
              56,
              Math.min(
                (kbViewport.isKeyboardOpen
                  ? kbViewport.viewportTop + kbViewport.viewportHeight
                  : window.innerHeight) - 60,
                activeLinkBar.top
              )
            )}px`,
            left: `${activeLinkBar.left}px`,
          }}
          className="fixed z-50 max-w-[calc(100vw-24px)] rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl px-2 py-1.5 flex items-center gap-1.5 text-xs"
        >
          {activeLinkBar.noteId ? (
            <button
              type="button"
              onClick={() => {
                const targetId = activeLinkBar.noteId;
                setActiveLinkBar(null);
                if (targetId) onOpenLinkedNote?.(targetId);
              }}
              title="Open linked note"
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/70 font-medium max-w-[165px] transition-colors"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {allNotes.find((n) => n.id === activeLinkBar.noteId?.split('#')[0])?.title ||
                  activeLinkBar.text ||
                  'Open note'}
              </span>
            </button>
          ) : (
            <a
              href={sanitizeHref(activeLinkBar.href) || '#'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                if (!sanitizeHref(activeLinkBar.href)) {
                  e.preventDefault();
                } else {
                  setActiveLinkBar(null);
                }
              }}
              title={`Open ${activeLinkBar.href}`}
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 font-medium max-w-[165px] transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {activeLinkBar.href.replace(/^https?:\/\/(www\.)?/i, '')}
              </span>
            </a>
          )}

          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 shrink-0" />

          {!activeLinkBar.noteId && (
            <button
              type="button"
              title="Copy link URL"
              aria-label="Copy link URL"
              onClick={() => {
                void navigator.clipboard?.writeText?.(activeLinkBar.href);
                setLinkBarCopied(true);
                window.setTimeout(() => setLinkBarCopied(false), 1100);
              }}
              className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors"
            >
              {linkBarCopied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          <button
            type="button"
            title="Edit link"
            aria-label="Edit link"
            onClick={() => {
              const info = {
                href: activeLinkBar.href,
                text: activeLinkBar.text,
                noteId: activeLinkBar.noteId,
                tab: (activeLinkBar.noteId ? 'note' : 'web') as 'web' | 'note',
              };
              activeRichElRef.current = activeLinkBar.richEl;
              editingLinkAnchorRef.current = activeLinkBar.anchorEl;
              setActiveLinkBar(null);
              onRequestEditLink?.(info);
            }}
            className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            title="Remove link"
            aria-label="Remove link"
            onClick={() => {
              const { richEl, anchorEl } = activeLinkBar;
              const removed = removeLinkAtSelection(richEl, anchorEl, savedRangeRef.current);
              editingLinkAnchorRef.current = null;
              setActiveLinkBar(null);
              if (removed) {
                richEl.dispatchEvent(new Event('input', { bubbles: true }));
              }
            }}
            className="w-7 h-7 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 flex items-center justify-center transition-colors"
          >
            <Unlink className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Floating Inline KaTeX Equation Popover (lazy-loaded so KaTeX isn't in initial bundle) */}
      {inlineMathPopover && (
        <Suspense fallback={null}>
          <InlineMathPopover
            tex={inlineMathPopover.tex}
            hasSpan={Boolean(inlineMathPopover.spanEl)}
            top={inlineMathPopover.top}
            left={inlineMathPopover.left}
            onChangeTex={(nextTex) =>
              setInlineMathPopover((p) => (p ? { ...p, tex: nextTex } : null))
            }
            onCommit={() => {
              const { richEl, spanEl, tex } = inlineMathPopover;
              if (richEl.contentEditable !== 'true') {
                richEl.contentEditable = 'true';
              }
              richEl.focus();
              upsertInlineMathAtSelection(richEl, tex, spanEl, savedRangeRef.current);
              setInlineMathPopover(null);
              richEl.dispatchEvent(new Event('input', { bubbles: true }));
            }}
            onClose={() => setInlineMathPopover(null)}
            onRemoveToPlain={() => {
              const { richEl, spanEl } = inlineMathPopover;
              if (spanEl && removeInlineMathSpan(richEl, spanEl, true)) {
                setInlineMathPopover(null);
                richEl.dispatchEvent(new Event('input', { bubbles: true }));
              }
            }}
            onRemoveCompletely={() => {
              const { richEl, spanEl } = inlineMathPopover;
              if (spanEl && removeInlineMathSpan(richEl, spanEl, false)) {
                setInlineMathPopover(null);
                richEl.dispatchEvent(new Event('input', { bubbles: true }));
              }
            }}
          />
        </Suspense>
      )}
    </div>
  );
});
