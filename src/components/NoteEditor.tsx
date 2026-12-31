import React, { Suspense, lazy, startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Blocks,
  Bold,
  BookOpen,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Cloud,
  Code2,
  Columns2,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FilePlus2,
  FileText,
  Globe,
  Heading,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  History,
  Image as ImageIcon,
  Info,
  Italic,
  LayoutGrid,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  ListTree,
  Lock,
  Maximize2,
  Menu,
  Mic,
  Minimize2,
  Minus,
  MoreVertical,
  Package,
  Paperclip,
  PenTool,
  Pencil,
  Pin,
  Plus,
  Printer,
  Quote,
  Redo2,
  Replace,
  Search,
  Sigma,
  SquareCode,
  Star,
  StickyNote,
  Strikethrough,
  Subscript,
  Superscript,
  Table2,
  Target,
  Trash2,
  Underline,
  Undo2,
  Unlink,
  Unlock,
  Video,
  X,
  Bell,
  Bookmark,
  CalendarClock,
  Copy,
  Eraser,
  ExternalLink,
  GitBranch,
  GitFork,
  Layers,
  LayoutTemplate,
  PieChart,
  SkipForward,
  Sparkles,
  Tag,
  Terminal,
  Shield,
  Palette,
  RotateCcw,
} from 'lucide-react';
import type {
  AttachmentMeta,
  JournalEntryType,
  JournalMoodId,
  NoteAttribute,
  NotebookItem,
  NoteColorId,
  NoteItem,
  NotePaperStyle,
  TagItem,
  TaskLinkV1,
  WorkspaceSettings,
} from '../types/jivanlekh';
import { countChecklistItems, resetAllChecklists } from '../lib/checklistReset';
import { JOURNAL_MOODS } from '../lib/journalMood';
import { JournalMoodIcon } from './ui/JournalMoodIcon';
import type { ShareCardThemeId } from './FloatingPopupNote';
import { FloatingPortalMenu } from './ui/FloatingPortalMenu';
import {
  buildDisplayThumbnailDataUrl,
  getCachedThumbnailDataUrl,
} from '../lib/imageMemoryBudget';

const AttachmentChipThumb: React.FC<{
  id: string;
  dataUrl: string;
  alt: string;
}> = React.memo(({ id, dataUrl, alt }) => {
  const [thumbSrc, setThumbSrc] = useState<string>(
    () => getCachedThumbnailDataUrl(id, 64) ?? ''
  );

  useEffect(() => {
    let active = true;
    const cached = getCachedThumbnailDataUrl(id, 64);
    if (cached) {
      setThumbSrc(cached);
      return () => {
        active = false;
      };
    }
    void buildDisplayThumbnailDataUrl(id, dataUrl, 64).then((nextUrl) => {
      if (active) setThumbSrc(nextUrl);
    });
    return () => {
      active = false;
    };
  }, [id, dataUrl]);

  if (!thumbSrc) {
    return (
      <span
        aria-hidden="true"
        className="w-5 h-5 rounded shrink-0 border border-slate-200 dark:border-slate-600 bg-slate-100 dark:bg-slate-800"
      />
    );
  }
  return (
    <img
      src={thumbSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      className="w-5 h-5 rounded object-cover shrink-0 border border-slate-200 dark:border-slate-600"
    />
  );
});
import { DateInputDDMMYYYY } from './ui/DateInputDDMMYYYY';
import {
  resolveJournalDateTimePatch,
  resolveNoteDateKey,
  resolveNoteTimeHHmm,
} from '../lib/journalModel';
import { beginPerfContext, recordPasteEvent } from '../lib/appLog';
import {
  countTextLines,
  detectInputJump,
  estimateUtf8Bytes,
  extractBeforeInputPayload,
  shouldInterceptBeforeInput,
} from '../lib/pasteIntercept';
import {
  countLinesFast,
  countWordsFast,
  getTypingPauseProfile,
  scheduleIdleSlice,
  stripHeavyBlockPayloadsFast,
} from '../lib/mobileSpeedProfile';
import {
  BULLET_LIST_STYLES,
  type BlockType,
  type BulletListStyle,
  CodeBlockIcon,
  HEADING_LEVEL_COLORS,
  InlineMathIcon,
  type ListStyleOption,
  NUMBERED_LIST_STYLES,
  type NumberedListStyle,
  createDefaultChartPayload,
  createDefaultExcaliselfCanvasPayload,
  createDefaultNetworkPayload,
  createDefaultTabsPayload,
} from './blocks/blockHelpers';
import type { UnifiedStudioStarter } from './blocks/excaliself/types';

const FloatingPopupNote = lazy(() =>
  import('./FloatingPopupNote').then((m) => ({ default: m.FloatingPopupNote }))
);
const BlockEditor = lazy(() =>
  import('./BlockEditor').then((m) => ({ default: m.BlockEditor }))
);
const JivanosSendSheet = lazy(() =>
  import('./JivanosSendSheet').then((m) => ({ default: m.JivanosSendSheet }))
);
import type { JivanosSendSheetTarget } from './JivanosSendSheet';
import {
  generateLinkId,
  isValidLinkId,
  stripLinkMarkers,
} from '../lib/linkMarker';
import { resolveTagColorPreset, TagIconBadge } from '../lib/notebookIcons';
import { NotebookCoverArt } from '../lib/notebookCovers';
import { NOTE_COLORS } from './Sidebar';
import { SwipeableToast } from './ui/SwipeableToast';
import { popStarOrBadge } from '../utils/motion';
import {
  formatDate,
  formatDateTime,
  formatDateWithWeekday,
  formatTime,
} from '../lib/dateFormat';
import { computeNoteSizeBreakdown, formatNoteBytes } from '../lib/noteSize';
import { dataUrlToBlob, getAttachmentData } from '../lib/attachmentStore';
import type { BlockEditorHandle, MarkdownChangeMeta } from './BlockEditor';
import {
  HISTORY_TYPING_IDLE_MS,
  type EditorHistoryStore,
  createEditorHistoryStore,
  getHistoryAvailability,
  recordHistoryEdit,
  redoHistoryStep,
  undoHistoryStep,
} from '../lib/editorHistory';
import {
  EDITOR_COLORS,
  type EditorColorId,
  getEditorColorOption,
} from '../lib/editorColors';
import {
  type InlineMarkKind,
  normalizeUserUrl,
  stripInlineFormatting,
} from '../lib/inlineRichText';
import {
  BUILT_IN_NOTE_TEMPLATES,
  deleteCustomNoteTemplate,
  hydrateTemplateTokens,
  loadCustomNoteTemplates,
  type NoteTemplateItem,
  saveCustomNoteTemplate,
} from '../lib/noteTemplates';
import {
  type ExternalPdfReaderOptionId,
  launchExternalPdfTarget,
  pinNoteToSystemNotification,
} from '../lib/nativeBridge';
import { JivanlekhLogo } from './JivanlekhLogo';
import { TooltipHint } from './TooltipHint';
import { TagAutocompleteInput } from './ui/TagAutocompleteInput';
import { resolveCanonicalTagToAdd } from '../lib/tagIndex';

const NOTE_PAPER_STYLE_OPTIONS: Array<{
  id: NotePaperStyle;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  { id: 'plain', label: 'Plain Paper', shortLabel: 'Plain', hint: 'Clean blank sheet' },
  { id: 'ruled', label: 'Ruled Lines', shortLabel: 'Ruled', hint: 'Baseline-aligned lines' },
  { id: 'cornell', label: 'Cornell Notes', shortLabel: 'Cornell', hint: 'Cue margin + ruled' },
  { id: 'legal', label: 'Legal Pad', shortLabel: 'Legal', hint: 'Warm pad + red margin' },
  { id: 'dots', label: 'Dot Grid', shortLabel: 'Dots', hint: 'Bullet journal dots' },
  { id: 'grid', label: 'Square Grid', shortLabel: 'Grid', hint: '24px square graph' },
  { id: 'engineering', label: 'Engineer Pad', shortLabel: 'Engineer', hint: '5×5 subdivided graph' },
  { id: 'isometric', label: 'Isometric Mesh', shortLabel: 'Isometric', hint: '60° 3D triangle mesh' },
];

function PaperStyleSwatch({ styleId }: { styleId: NotePaperStyle }) {
  return (
    <span
      aria-hidden="true"
      className={`w-4 h-4 rounded-[4px] border border-slate-300/90 dark:border-slate-600/90 shrink-0 overflow-hidden inline-flex items-center justify-center ${
        styleId === 'legal'
          ? 'bg-[#FEFCE8] dark:bg-amber-950/60'
          : styleId === 'engineering'
            ? 'bg-emerald-50/80 dark:bg-emerald-950/40'
            : 'bg-white dark:bg-slate-900'
      }`}
    >
      <svg viewBox="0 0 16 16" className="w-full h-full">
        {styleId === 'ruled' && (
          <>
            <line x1="0" y1="4.5" x2="16" y2="4.5" stroke="#94a3b8" strokeWidth="1" />
            <line x1="0" y1="8.5" x2="16" y2="8.5" stroke="#94a3b8" strokeWidth="1" />
            <line x1="0" y1="12.5" x2="16" y2="12.5" stroke="#94a3b8" strokeWidth="1" />
          </>
        )}
        {styleId === 'cornell' && (
          <>
            <line x1="0" y1="4.5" x2="16" y2="4.5" stroke="#94a3b8" strokeWidth="0.9" />
            <line x1="0" y1="8.5" x2="16" y2="8.5" stroke="#94a3b8" strokeWidth="0.9" />
            <line x1="0" y1="12.5" x2="16" y2="12.5" stroke="#94a3b8" strokeWidth="0.9" />
            <line x1="4.5" y1="0" x2="4.5" y2="16" stroke="#f43f5e" strokeWidth="1.1" />
          </>
        )}
        {styleId === 'legal' && (
          <>
            <line x1="0" y1="4.5" x2="16" y2="4.5" stroke="#d97706" strokeOpacity="0.55" strokeWidth="0.9" />
            <line x1="0" y1="8.5" x2="16" y2="8.5" stroke="#d97706" strokeOpacity="0.55" strokeWidth="0.9" />
            <line x1="0" y1="12.5" x2="16" y2="12.5" stroke="#d97706" strokeOpacity="0.55" strokeWidth="0.9" />
            <line x1="3.8" y1="0" x2="3.8" y2="16" stroke="#ef4444" strokeWidth="0.8" />
            <line x1="5.2" y1="0" x2="5.2" y2="16" stroke="#ef4444" strokeWidth="0.8" />
          </>
        )}
        {styleId === 'dots' && (
          <>
            <circle cx="4" cy="4" r="1" fill="#64748b" />
            <circle cx="8" cy="4" r="1" fill="#64748b" />
            <circle cx="12" cy="4" r="1" fill="#64748b" />
            <circle cx="4" cy="8" r="1" fill="#64748b" />
            <circle cx="8" cy="8" r="1" fill="#64748b" />
            <circle cx="12" cy="8" r="1" fill="#64748b" />
            <circle cx="4" cy="12" r="1" fill="#64748b" />
            <circle cx="8" cy="12" r="1" fill="#64748b" />
            <circle cx="12" cy="12" r="1" fill="#64748b" />
          </>
        )}
        {styleId === 'grid' && (
          <>
            <line x1="0" y1="5.5" x2="16" y2="5.5" stroke="#94a3b8" strokeWidth="0.8" />
            <line x1="0" y1="10.5" x2="16" y2="10.5" stroke="#94a3b8" strokeWidth="0.8" />
            <line x1="5.5" y1="0" x2="5.5" y2="16" stroke="#94a3b8" strokeWidth="0.8" />
            <line x1="10.5" y1="0" x2="10.5" y2="16" stroke="#94a3b8" strokeWidth="0.8" />
          </>
        )}
        {styleId === 'engineering' && (
          <>
            <line x1="0" y1="4" x2="16" y2="4" stroke="#10b981" strokeOpacity="0.45" strokeWidth="0.6" />
            <line x1="0" y1="8" x2="16" y2="8" stroke="#059669" strokeWidth="1" />
            <line x1="0" y1="12" x2="16" y2="12" stroke="#10b981" strokeOpacity="0.45" strokeWidth="0.6" />
            <line x1="4" y1="0" x2="4" y2="16" stroke="#10b981" strokeOpacity="0.45" strokeWidth="0.6" />
            <line x1="8" y1="0" x2="8" y2="16" stroke="#059669" strokeWidth="1" />
            <line x1="12" y1="0" x2="12" y2="16" stroke="#10b981" strokeOpacity="0.45" strokeWidth="0.6" />
          </>
        )}
        {styleId === 'isometric' && (
          <>
            <line x1="0" y1="3" x2="16" y2="13" stroke="#94a3b8" strokeWidth="0.75" />
            <line x1="0" y1="13" x2="16" y2="3" stroke="#94a3b8" strokeWidth="0.75" />
            <line x1="8" y1="0" x2="8" y2="16" stroke="#94a3b8" strokeWidth="0.75" />
          </>
        )}
      </svg>
    </span>
  );
}

interface Props {
  note: NoteItem | null;
  allNotes?: NoteItem[];
  notebooks: NotebookItem[];
  tags?: TagItem[];
  attachments: AttachmentMeta[];
  focusMode: boolean;
  focusDimUnfocused?: boolean;
  readOnlyByDefault: boolean;
  safeMode?: boolean;
  autoRelockSeconds?: number;
  newlyCreatedNoteId?: string | null;
  defaultEditorMode?: 'blocks' | 'markdown';
  editorFontFamily?: 'sans' | 'display' | 'serif' | 'mono';
  editorFontSize?: number;
  editorLineHeight?: number;
  editorTextAlign?: 'left' | 'center' | 'right';
  spellCheck?: boolean;
  vimModeEnabled?: boolean;
  maxRevisionHistory?: number;
  pdfOpenMode?: 'ask' | 'system_default' | 'android_intent' | 'google_viewer';
  onToggleFocusMode: () => void;
  onBackMobile: () => void;
  onOpenSidebar?: () => void;
  onOpenLinkedNote?: (noteId: string) => void;
  onCreateNote?: () => void;
  autoFullscreenCanvas?: boolean;
  onExitFullscreenCanvas?: () => void;
  onDuplicateNote?: (noteId: string) => void;
  onCreateNoteFromTemplate?: (tpl: {
    title: string;
    content: string;
    tags: string[];
  }) => void;
  syncLabel?: string;
  isSyncing?: boolean;
  onOpenSyncBackup?: () => void;
  onUpdateNote: (id: string, patch: Partial<NoteItem>) => void;
  onBulkActivityChange?: (active: boolean) => void;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>) => void;
  onSoftDeleteNote: (id: string) => void;
  onAddAttachmentMeta: (noteId: string, file: File) => void;
  onSaveCanvasAttachment?: (
    noteId: string,
    att: { id: string; filename: string; mimeType: string; size: number; dataUrl: string }
  ) => void;
  onRemoveAttachmentMeta: (attId: string) => void;
  onRegisterFlush?: (flushFn: (() => void) | null) => void;
  desktopHeaderPortalEl?: HTMLElement | null;
  jivanosOrigin?: string;
  onSaveJivanosOrigin?: (origin: string) => void;
  pendingFocusBlockLink?: {
    noteId: string;
    linkId?: string;
    nonce: number;
  } | null;
  onConsumePendingFocusBlockLink?: () => void;
  onScanNoteCompression?: (
    noteId: string,
    preset: 'lossless' | 'balanced' | 'smallest'
  ) =>
    | {
        beforeBytes: number;
        estimatedAfterBytes: number;
        imageCount: number;
        inlineImageCount: number;
        removableStrokePoints: number;
      }
    | Promise<{
        beforeBytes: number;
        estimatedAfterBytes: number;
        imageCount: number;
        inlineImageCount: number;
        removableStrokePoints: number;
      }>;
  onCompressNote?: (
    noteId: string,
    preset: 'lossless' | 'balanced' | 'smallest'
  ) => Promise<{
    beforeBytes: number;
    afterBytes: number;
    optimizedImages: number;
    offloadedInlineImages: number;
    simplifiedPoints: number;
    skippedItems: number;
  }>;
}

interface TocHeading {
  id: string;
  level: number;
  text: string;
  lineIndex: number;
}

interface InsertMenuGroup {
  label: string;
  items: {
    type: BlockType;
    canvasVisualMode?: 'spatial' | 'excaliself';
    studioStarter?: UnifiedStudioStarter;
    label: string;
    hint: string;
    color: string;
    badge?: string;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  }[];
}

interface UnifiedStudioStarterOption {
  id: UnifiedStudioStarter;
  label: string;
  hint: string;
  color: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

const UNIFIED_STUDIO_STARTERS: UnifiedStudioStarterOption[] = [
  {
    id: 'blank',
    label: 'Whiteboard & Cards',
    hint: 'Hand-drawn shapes, Miro cards, stickies & arrows',
    color: '#4f46e5',
    icon: PenTool,
  },
  {
    id: 'paint',
    label: 'Paint & Krita Studio',
    hint: '12 brushes, mandala symmetry, 4 layers & fill',
    color: '#9333ea',
    icon: Palette,
  },
  {
    id: 'mindmap',
    label: 'Mind Map Canvas',
    hint: 'Central topic with + Child & + Sibling',
    color: '#059669',
    icon: GitFork,
  },
  {
    id: 'chart',
    label: 'Live Chart Widget',
    hint: 'Bar, Pie, Donut, Line, Area & Radar',
    color: '#10b981',
    icon: PieChart,
  },
  {
    id: 'flowchart',
    label: 'Flowchart & Mermaid',
    hint: 'Process flow, decisions & connectors',
    color: '#0d9488',
    icon: GitBranch,
  },
  {
    id: 'network',
    label: 'Network & Firewall',
    hint: 'NGFW, Router, Switch, VLAN & CIDR',
    color: '#dc2626',
    icon: Shield,
  },
];

const INSERT_BLOCK_GROUPS: InsertMenuGroup[] = [
  {
    label: 'Headings',
    items: [
      { type: 'paragraph', label: 'Paragraph', hint: 'Plain body text', color: '#64748b', icon: FileText },
      { type: 'h1', label: 'Heading 1', hint: 'Large title', color: HEADING_LEVEL_COLORS[1], badge: 'H1', icon: Heading1 },
      { type: 'h2', label: 'Heading 2', hint: 'Section heading', color: HEADING_LEVEL_COLORS[2], badge: 'H2', icon: Heading2 },
      { type: 'h3', label: 'Heading 3', hint: 'Subsection', color: HEADING_LEVEL_COLORS[3], badge: 'H3', icon: Heading3 },
      { type: 'h4', label: 'Heading 4', hint: 'Level 4', color: HEADING_LEVEL_COLORS[4], badge: 'H4', icon: Heading },
      { type: 'h5', label: 'Heading 5', hint: 'Level 5', color: HEADING_LEVEL_COLORS[5], badge: 'H5', icon: Heading },
      { type: 'h6', label: 'Heading 6', hint: 'Level 6', color: HEADING_LEVEL_COLORS[6], badge: 'H6', icon: Heading },
    ],
  },
  {
    label: 'Toggle Headings',
    items: [
      { type: 'toggle_h1', label: 'Toggle Heading 1', hint: 'Collapsible H1', color: HEADING_LEVEL_COLORS[1], badge: '▸H1', icon: ChevronRight },
      { type: 'toggle_h2', label: 'Toggle Heading 2', hint: 'Collapsible H2', color: HEADING_LEVEL_COLORS[2], badge: '▸H2', icon: ChevronRight },
      { type: 'toggle_h3', label: 'Toggle Heading 3', hint: 'Collapsible H3', color: HEADING_LEVEL_COLORS[3], badge: '▸H3', icon: ChevronRight },
      { type: 'toggle', label: 'Toggle Block', hint: 'Expandable section', color: '#0284c7', icon: ChevronRight },
    ],
  },
  {
    label: 'Lists & Finance',
    items: [
      { type: 'expense', label: 'Expense Checklist', hint: 'Live ₹/$/€ totals', color: '#2563eb', badge: '₹', icon: CheckSquare },
      { type: 'todo', label: 'Checklist', hint: 'Tasks with progress', color: '#059669', icon: CheckSquare },
      { type: 'bullet', label: 'Bullet List', hint: 'Unordered list', color: '#059669', icon: List },
      { type: 'numbered', label: 'Numbered List', hint: 'Ordered steps', color: '#059669', icon: ListOrdered },
    ],
  },
  {
    label: 'Jeevan Draw & Outline',
    items: [
      { type: 'canvas', canvasVisualMode: 'excaliself', studioStarter: 'blank', label: 'Jeevan Draw', hint: 'Whiteboard, Paint brushes, Miro cards, stickies & shapes', color: '#4f46e5', icon: PenTool },
      { type: 'canvas', canvasVisualMode: 'excaliself', studioStarter: 'mindmap', label: 'Jeevan Draw · Diagram', hint: 'Opens Jeevan Draw on Mind Map, Chart, Flowchart or Network', color: '#059669', icon: GitFork },
      { type: 'toc', label: 'Table of Contents', hint: 'Live H1–H6 outline', color: '#0284c7', icon: ListTree },
    ],
  },
  {
    label: 'Media, Embeds & Layout',
    items: [
      { type: 'tabs', label: 'Tabs Container', hint: 'Tabbed box (Tab 1, Tab 2, + Add Tab)', color: '#0284c7', icon: Layers },
      { type: 'include', label: 'Transclude Note', hint: 'Live synced note or #heading embed', color: '#6366f1', icon: Layers },
      { type: 'voice', label: 'Voice Memo', hint: 'Audio + waveform', color: '#e11d48', icon: Mic },
      { type: 'video', label: 'Embed Video', hint: 'YouTube, Vimeo, Loom, MP4', color: '#e11d48', icon: Video },
      { type: 'bookmark', label: 'Web Bookmark', hint: 'Clean link preview card', color: '#4f46e5', icon: Bookmark },
      { type: 'embed', label: 'Universal Embed', hint: 'Figma, CodePen, Maps, Drive', color: '#0284c7', icon: Globe },
      { type: 'pdf', label: 'PDF (3rd-Party App)', hint: 'External reader handoff', color: '#e11d48', badge: 'PDF', icon: FileText },
      { type: 'math', label: 'Math Equation', hint: 'LaTeX formula', color: '#0284c7', icon: Sigma },
      { type: 'columns', label: 'Multi-Column', hint: '2–5 side-by-side cols', color: '#4f46e5', icon: Columns2 },
      { type: 'callout', label: 'Callout', hint: 'Highlighted note', color: '#d97706', icon: Lightbulb },
      { type: 'quote', label: 'Quote', hint: 'Blockquote', color: '#64748b', icon: Quote },
      { type: 'code', label: 'Code Block', hint: 'Syntax-highlighted (```)', color: '#0f766e', icon: CodeBlockIcon },
      { type: 'table', label: 'Table', hint: 'Structured grid', color: '#0d9488', icon: Table2 },
      { type: 'divider', label: 'Divider', hint: 'Horizontal rule', color: '#94a3b8', icon: Minus },
    ],
  },
];

function extractTocHeadings(markdown: string): TocHeading[] {
  const lines = markdown.split('\n');
  const results: TocHeading[] = [];
  let inCodeFence = false;

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inCodeFence = !inCodeFence;
      return;
    }
    if (inCodeFence) return;

    const hMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (hMatch) {
      results.push({
        id: `toc_${idx}`,
        level: hMatch[1].length,
        text: stripInlineFormatting(hMatch[2]).trim(),
        lineIndex: idx,
      });
      return;
    }

    const thMatch = line.match(/^:::toggle-h([1-3])\s+(.+)$/);
    if (thMatch) {
      results.push({
        id: `toc_${idx}`,
        level: Number(thMatch[1]),
        text: stripInlineFormatting(thMatch[2]).trim(),
        lineIndex: idx,
      });
    }
  });

  return results;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const FONT_FAMILY_OPTIONS: {
  id: 'sans' | 'display' | 'serif' | 'mono';
  shortLabel: string;
  fullLabel: string;
  cssFamily: string;
}[] = [
  {
    id: 'sans',
    shortLabel: 'Sans',
    fullLabel: 'DM Sans',
    cssFamily: '"DM Sans", system-ui, sans-serif',
  },
  {
    id: 'display',
    shortLabel: 'Jakarta',
    fullLabel: 'Plus Jakarta Sans',
    cssFamily: '"Plus Jakarta Sans", "DM Sans", sans-serif',
  },
  {
    id: 'serif',
    shortLabel: 'Serif',
    fullLabel: 'Georgia Serif',
    cssFamily: 'Georgia, Cambria, "Times New Roman", serif',
  },
  {
    id: 'mono',
    shortLabel: 'Mono',
    fullLabel: 'JetBrains Mono',
    cssFamily: '"JetBrains Mono", ui-monospace, monospace',
  },
];

const FONT_SIZE_PRESETS = [10, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32] as const;

export const NoteEditor = React.memo(function NoteEditor({
  note,
  allNotes = [],
  notebooks,
  tags = [],
  attachments,
  focusMode,
  focusDimUnfocused = false,
  readOnlyByDefault,
  safeMode = false,
  autoRelockSeconds = 5,
  newlyCreatedNoteId = null,
  defaultEditorMode = 'blocks',
  editorFontFamily = 'sans',
  editorFontSize = 15,
  editorLineHeight = 1.6,
  editorTextAlign = 'left',
  spellCheck = true,
  vimModeEnabled = false,
  maxRevisionHistory = 50,
  pdfOpenMode = 'ask',
  onToggleFocusMode,
  onBackMobile,
  onOpenSidebar,
  onOpenLinkedNote,
  onCreateNote,
  autoFullscreenCanvas = false,
  onExitFullscreenCanvas,
  onDuplicateNote,
  onCreateNoteFromTemplate,
  syncLabel = 'Off',
  isSyncing = false,
  onOpenSyncBackup,
  onUpdateNote,
  onBulkActivityChange,
  onUpdateSettings,
  onSoftDeleteNote,
  onAddAttachmentMeta,
  onSaveCanvasAttachment,
  onRemoveAttachmentMeta,
  onRegisterFlush,
  desktopHeaderPortalEl = null,
  jivanosOrigin,
  onSaveJivanosOrigin,
  pendingFocusBlockLink = null,
  onConsumePendingFocusBlockLink,
  onScanNoteCompression,
  onCompressNote,
}: Props) {
  const [noteCompressOpen, setNoteCompressOpen] = useState(false);
  const [noteCompressPreset, setNoteCompressPreset] = useState<'lossless' | 'balanced' | 'smallest'>('balanced');
  const [noteCompressRunning, setNoteCompressRunning] = useState(false);
  const [noteCompressScan, setNoteCompressScan] = useState<{
    beforeBytes: number;
    estimatedAfterBytes: number;
    imageCount: number;
    inlineImageCount: number;
    removableStrokePoints: number;
  } | null>(null);
  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(min-width: 768px)').matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setIsDesktopViewport(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  const [tagDraft, setTagDraft] = useState('');
  const [showAttrForm, setShowAttrForm] = useState(false);
  const [attrKindDraft, setAttrKindDraft] = useState<'label' | 'relation'>('label');
  const [attrFieldTypeDraft, setAttrFieldTypeDraft] = useState<
    'text' | 'number' | 'date' | 'checkbox' | 'url'
  >('text');
  const [attrKeyDraft, setAttrKeyDraft] = useState('');
  const [attrValDraft, setAttrValDraft] = useState('');
  const [diffRevisionId, setDiffRevisionId] = useState<string | null>(null);
  const [vimModeState, setVimModeState] = useState<'NORMAL' | 'INSERT' | 'VISUAL'>('INSERT');
  const vimPendingKeyRef = useRef<string | null>(null);
  const [editorMode, setEditorMode] = useState<'blocks' | 'markdown'>(
    defaultEditorMode
  );
  const [insertRequest, setInsertRequest] = useState<{
    type: BlockType;
    listStyle?: ListStyleOption;
    canvasVisualMode?: 'spatial' | 'excaliself';
    studioStarter?: UnifiedStudioStarter;
    nonce: number;
  } | null>(null);
  const [activeNumberedStyle, setActiveNumberedStyle] =
    useState<NumberedListStyle>('decimal');
  const [activeBulletStyle, setActiveBulletStyle] =
    useState<BulletListStyle>('disc');
  const [activeVisualStarter, setActiveVisualStarter] =
    useState<UnifiedStudioStarter>('blank');
  const [showColors, setShowColors] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showMoveNotebookList, setShowMoveNotebookList] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showFindBar, setShowFindBar] = useState(false);
  const [showToc, setShowToc] = useState(false);
  const [tocMinimized, setTocMinimized] = useState(false);
  const [showProperties, setShowProperties] = useState(false);
  const [studyMaskActive, setStudyMaskActive] = useState(false);
  const [studyRevealAll, setStudyRevealAll] = useState(false);
  const [studyMaskScope, setStudyMaskScope] = useState<'highlights' | 'all'>('highlights');
  const [studyRevealedCount, setStudyRevealedCount] = useState(0);
  const [studyTotalTargets, setStudyTotalTargets] = useState(0);
  const [showPopupNote, setShowPopupNote] = useState(false);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [customTemplates, setCustomTemplates] = useState<NoteTemplateItem[]>(() =>
    loadCustomNoteTemplates()
  );
  const [pdfPromptTarget, setPdfPromptTarget] = useState<{
    title: string;
    file?: File;
    url?: string;
  } | null>(null);
  const [sessionFilesRef] = useState(() => new Map<string, File>());
  const [previewAttachment, setPreviewAttachment] = useState<{
    att: AttachmentMeta;
    dataUrl: string;
  } | null>(null);
  const [headerToastMsg, setHeaderToastMsg] = useState<string | null>(null);
  const [checklistResetConfirmOpen, setChecklistResetConfirmOpen] = useState(false);
  const [checklistResetUndo, setChecklistResetUndo] = useState<{
    noteId: string;
    prevBody: string;
    count: number;
  } | null>(null);
  const checklistUndoTimerRef = useRef<number | null>(null);
  const [jivanosSendTarget, setJivanosSendTarget] =
    useState<JivanosSendSheetTarget | null>(null);
  const lastHandledFocusNonceRef = useRef<number | null>(null);
  const [shareCardTheme, setShareCardTheme] =
    useState<ShareCardThemeId>('warm_paper');
  const [activeToolbarMenu, setActiveToolbarMenu] = useState<{
    kind:
      | 'insert'
      | 'heading'
      | 'fontFamily'
      | 'fontSize'
      | 'textColor'
      | 'highlightColor'
      | 'link'
      | 'dateTime'
      | 'numberedStyle'
      | 'bulletStyle'
      | 'drawStudio';
    left: number;
    anchorEl?: HTMLElement | null;
    width?: number;
  } | null>(null);
  const activeToolbarAnchorRef = useRef<HTMLElement | null>(null);
  activeToolbarAnchorRef.current = activeToolbarMenu?.anchorEl ?? null;
  const [lastTextColor, setLastTextColor] = useState<EditorColorId | null>(null);
  const [lastHighlightColor, setLastHighlightColor] =
    useState<EditorColorId | null>('yellow');
  const [activeSelectionColors, setActiveSelectionColors] = useState<{
    textColor: EditorColorId | null;
    highlightColor: EditorColorId | null;
  }>({ textColor: null, highlightColor: null });
  const [activeSelectionMarks, setActiveSelectionMarks] = useState<
    Partial<Record<InlineMarkKind, boolean>>
  >({});
  const [linkTab, setLinkTab] = useState<'web' | 'note'>('web');
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkTextInput, setLinkTextInput] = useState('');
  const [linkNoteSearch, setLinkNoteSearch] = useState('');
  const [linkHasExisting, setLinkHasExisting] = useState(false);
  const [linkUrlError, setLinkUrlError] = useState<string | null>(null);
  const linkTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [findRegex, setFindRegex] = useState(false);
  const [lockPromptMode, setLockPromptMode] = useState<'lock' | 'unlock' | null>(
    null
  );
  const [vaultPassword, setVaultPassword] = useState('');
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [unlockedNoteIds, setUnlockedNoteIds] = useState<Record<string, string>>(
    {}
  );
  const [editUnlockedIds, setEditUnlockedIds] = useState<Record<string, boolean>>(
    {}
  );
  const [manualReadOnlyIds, setManualReadOnlyIds] = useState<
    Record<string, boolean>
  >({});
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const colorMenuRef = useRef<HTMLDivElement | null>(null);
  const colorBtnRef = useRef<HTMLButtonElement | null>(null);
  const attachFileInputRef = useRef<HTMLInputElement | null>(null);

  // Per-note undo/redo stacks kept in ref (no per-keystroke React state clones)
  const historyStoreRef = useRef<EditorHistoryStore>(createEditorHistoryStore());
  const [historyUi, setHistoryUi] = useState<{
    canUndo: boolean;
    canRedo: boolean;
  }>({ canUndo: false, canRedo: false });

  // Active font size for current selection / upcoming typed characters (does NOT resize other blocks)
  const [activeToolbarFontSize, setActiveToolbarFontSize] =
    useState<number>(editorFontSize);
  const activeToolbarFontSizeRef = useRef<number>(editorFontSize);
  activeToolbarFontSizeRef.current = activeToolbarFontSize;
  const suppressFontSizeEchoUntilRef = useRef<number>(0);
  const [customFontSizeDraft, setCustomFontSizeDraft] = useState<string>(
    String(editorFontSize)
  );
  const savedRawSelectionRef = useRef<{ start: number; end: number } | null>(
    null
  );

  useEffect(() => {
    activeToolbarFontSizeRef.current = editorFontSize;
    setActiveToolbarFontSize((prev) =>
      prev === editorFontSize ? prev : editorFontSize
    );
    const nextDraft = String(editorFontSize);
    setCustomFontSizeDraft((prev) => (prev === nextDraft ? prev : nextDraft));
  }, [editorFontSize, note?.id]);

  useEffect(() => {
    const nextDraft = String(activeToolbarFontSize);
    setCustomFontSizeDraft((prev) => (prev === nextDraft ? prev : nextDraft));
  }, [activeToolbarFontSize]);

  const prevNoteIdRef = useRef<string | null>(null);
  const relockTimersRef = useRef<Map<string, number>>(new Map());
  const rawTextareaRef = useRef<HTMLTextAreaElement>(null);
  const blockEditorRef = useRef<BlockEditorHandle>(null);
  const editorScrollRef = useRef<HTMLDivElement>(null);
  const toolbarWrapperRef = useRef<HTMLDivElement>(null);
  const toolbarScrollRef = useRef<HTMLDivElement>(null);
  const lastFocusedEditableRef = useRef<
    HTMLTextAreaElement | HTMLInputElement | null
  >(null);

  // Horizontal mouse-wheel scrolling when cursor is hovering directly over the formatting toolbar
  useEffect(() => {
    const el = toolbarScrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      // Convert vertical wheel delta into horizontal scroll when hovering over the toolbar
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta === 0) return;
      e.preventDefault();
      e.stopPropagation();
      el.scrollLeft += delta;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [note?.id, note?.locked, unlockedNoteIds]);

  // Unlock newly created note immediately so users can type right away
  useEffect(() => {
    if (newlyCreatedNoteId && note && newlyCreatedNoteId === note.id) {
      setEditUnlockedIds((prev) =>
        prev[note.id] ? prev : { ...prev, [note.id]: true }
      );
    }
  }, [newlyCreatedNoteId, note?.id]);

  // Delayed auto-relock when switching away from an unlocked read-only note (matches JivanLekh-Next action-bar.tsx)
  useEffect(() => {
    const prevId = prevNoteIdRef.current;
    const nextId = note?.id ?? null;

    // If returning to a note before its pending relock timer fired, cancel the timer
    if (nextId) {
      const pendingForNext = relockTimersRef.current.get(nextId);
      if (pendingForNext) {
        window.clearTimeout(pendingForNext);
        relockTimersRef.current.delete(nextId);
      }
    }

    if (prevId && prevId !== nextId && readOnlyByDefault) {
      const existing = relockTimersRef.current.get(prevId);
      if (existing) window.clearTimeout(existing);
      const delayMs = Math.max(0, autoRelockSeconds) * 1000;
      if (delayMs === 0) {
        setEditUnlockedIds((cur) => {
          if (!cur[prevId]) return cur;
          const copy = { ...cur };
          delete copy[prevId];
          return copy;
        });
      } else {
        const timer = window.setTimeout(() => {
          setEditUnlockedIds((cur) => {
            if (!cur[prevId]) return cur;
            const copy = { ...cur };
            delete copy[prevId];
            return copy;
          });
          relockTimersRef.current.delete(prevId);
        }, delayMs);
        relockTimersRef.current.set(prevId, timer);
      }
    }
    prevNoteIdRef.current = nextId;
  }, [note?.id, readOnlyByDefault, autoRelockSeconds]);

  useEffect(() => {
    return () => {
      relockTimersRef.current.forEach((t) => window.clearTimeout(t));
      relockTimersRef.current.clear();
    };
  }, []);

  const [showPaperStyleList, setShowPaperStyleList] = useState(false);

  useEffect(() => {
    if (!showMoreMenu) {
      setShowMoveNotebookList(false);
      setShowPaperStyleList(false);
    }
  }, [showMoreMenu]);

  // Close toolbar & header popovers on outside click (ignoring portaled menus)
  useEffect(() => {
    if (!activeToolbarMenu && !showMoreMenu && !showColors) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if ((target as Element | null)?.closest?.('[data-floating-portal="true"]')) {
        return;
      }
      if (
        activeToolbarMenu &&
        toolbarWrapperRef.current &&
        !toolbarWrapperRef.current.contains(target)
      ) {
        setActiveToolbarMenu(null);
      }
      if (
        showMoreMenu &&
        moreMenuRef.current &&
        !moreMenuRef.current.contains(target)
      ) {
        setShowMoreMenu(false);
      }
      if (
        showColors &&
        colorMenuRef.current &&
        !colorMenuRef.current.contains(target)
      ) {
        setShowColors(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [activeToolbarMenu, showMoreMenu, showColors]);

  const toggleToolbarMenu = (
    kind:
      | 'insert'
      | 'heading'
      | 'fontFamily'
      | 'fontSize'
      | 'textColor'
      | 'highlightColor'
      | 'link'
      | 'dateTime'
      | 'numberedStyle'
      | 'bulletStyle'
      | 'drawStudio',
    triggerEl: HTMLElement,
    menuWidth: number
  ) => {
    setActiveToolbarMenu((cur) => {
      if (cur?.kind === kind) return null;
      const wrapperRect = toolbarWrapperRef.current?.getBoundingClientRect();
      const triggerRect = triggerEl.getBoundingClientRect();
      if (!wrapperRect) return { kind, left: 12, anchorEl: triggerEl, width: menuWidth };
      const rawLeft = triggerRect.left - wrapperRect.left;
      const maxLeft = Math.max(8, wrapperRect.width - menuWidth - 8);
      const clampedLeft = Math.min(Math.max(8, rawLeft), maxLeft);
      return { kind, left: clampedLeft, anchorEl: triggerEl, width: menuWidth };
    });
  };

  const activeBody = useMemo(() => {
    if (!note) return '';
    return note.locked ? unlockedNoteIds[note.id] ?? '' : note.content;
  }, [note, unlockedNoteIds]);

  const deferredBody = useDeferredValue(activeBody);
  const LARGE_NOTE_SCAN_THRESHOLD = 16 * 1024;
  const [idleScanBody, setIdleScanBody] = useState<string>(activeBody);
  const idleScanNoteIdRef = useRef<string | null>(note?.id ?? null);
  const bulkActivityActiveRef = useRef(false);
  const [bulkPauseTick, setBulkPauseTick] = useState(0);

  const handleEditorBulkActivityChange = useCallback(
    (active: boolean) => {
      bulkActivityActiveRef.current = active;
      onBulkActivityChange?.(active);
      if (!active) {
        setBulkPauseTick((t) => t + 1);
      }
    },
    [onBulkActivityChange]
  );

  useEffect(() => {
    const nextId = note?.id ?? null;
    if (idleScanNoteIdRef.current !== nextId) {
      idleScanNoteIdRef.current = nextId;
      setIdleScanBody(activeBody);
      return;
    }
    if (bulkActivityActiveRef.current) {
      return;
    }
    if (activeBody.length <= LARGE_NOTE_SCAN_THRESHOLD) {
      setIdleScanBody(activeBody);
      return;
    }
    const pauseProfile = getTypingPauseProfile();
    let cancelIdle: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      cancelIdle = scheduleIdleSlice(() => {
        beginPerfContext('typing-debounced-work', 'render', 1200);
        startTransition(() => {
          setIdleScanBody(activeBody);
        });
      }, pauseProfile.idleTimeoutMs);
    }, pauseProfile.pauseMs);
    return () => {
      window.clearTimeout(timer);
      cancelIdle?.();
    };
  }, [note?.id, activeBody, bulkPauseTick]);

  const scanBody =
    deferredBody.length > LARGE_NOTE_SCAN_THRESHOLD &&
    idleScanNoteIdRef.current === (note?.id ?? null)
      ? idleScanBody
      : deferredBody;

  const noteRef = useRef(note);
  noteRef.current = note;
  const activeBodyRef = useRef(activeBody);
  activeBodyRef.current = activeBody;

  const tocHeadings = useMemo(
    () => (showToc || scanBody.length <= LARGE_NOTE_SCAN_THRESHOLD ? extractTocHeadings(scanBody) : []),
    [scanBody, showToc]
  );

  const findRegexError = useMemo(() => {
    if (!findRegex || !findQuery.trim()) return null;
    try {
      void new RegExp(findQuery, findCaseSensitive ? 'g' : 'gi');
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid regex';
    }
  }, [findRegex, findQuery, findCaseSensitive]);

  const findMatchCount = useMemo(() => {
    if (!showFindBar || !findQuery.trim()) return 0;
    try {
      const flags = findCaseSensitive ? 'g' : 'gi';
      const pattern = findRegex ? findQuery : escapeRegExp(findQuery);
      const rx = new RegExp(pattern, flags);
      const matches = deferredBody.match(rx);
      return matches ? matches.length : 0;
    } catch {
      return 0;
    }
  }, [deferredBody, showFindBar, findQuery, findCaseSensitive, findRegex]);

  useEffect(() => {
    if (editorMode !== 'blocks' || !showFindBar || !findQuery.trim()) return;
    blockEditorRef.current?.findAndScrollToQuery(findQuery, {
      caseSensitive: findCaseSensitive,
      regex: findRegex,
      matchIndex: 0,
    });
  }, [editorMode, showFindBar, findQuery, findCaseSensitive, findRegex]);

  const plainBody = useMemo(
    () =>
      stripLinkMarkers(
        stripInlineFormatting(stripHeavyBlockPayloadsFast(scanBody))
      ),
    [scanBody]
  );

  // Search- & Highlight-Aware Scrollbar Minimap ticks
  const minimapTicks = useMemo(() => {
    if (!scanBody) return [];
    if (scanBody.length > LARGE_NOTE_SCAN_THRESHOLD && !showFindBar && !showToc) {
      return [];
    }
    const lines = scanBody.split('\n');
    const total = Math.max(1, lines.length);
    const ticks: Array<{
      id: string;
      pct: number;
      kind: 'heading' | 'highlight' | 'search';
      label: string;
    }> = [];
    const q = showFindBar ? findQuery.trim() : '';
    let searchRx: RegExp | null = null;
    if (q) {
      try {
        const pattern = findRegex ? q : escapeRegExp(q);
        searchRx = new RegExp(pattern, findCaseSensitive ? '' : 'i');
      } catch {
        searchRx = null;
      }
    }
    lines.forEach((ln, idx) => {
      const pct = Math.min(98, Math.max(2, Math.round((idx / total) * 100)));
      if (searchRx && searchRx.test(ln)) {
        ticks.push({
          id: `mm_s_${idx}`,
          pct,
          kind: 'search',
          label: `Match on line ${idx + 1}`,
        });
      } else if (/^(#{1,6}\s+|:::toggle-h[1-3]\s+)/.test(ln.trim())) {
        ticks.push({
          id: `mm_h_${idx}`,
          pct,
          kind: 'heading',
          label: stripInlineFormatting(
            ln.replace(/^(#{1,6}\s+|:::toggle-h[1-3]\s+)/, '')
          ).slice(0, 36),
        });
      } else if (/==[^=\n]+==|<mark\b/i.test(ln)) {
        ticks.push({
          id: `mm_m_${idx}`,
          pct,
          kind: 'highlight',
          label: `Highlight on line ${idx + 1}`,
        });
      }
    });
    return ticks.slice(0, 80);
  }, [scanBody, showFindBar, findQuery, findCaseSensitive, findRegex]);

  const allNotesRef = useRef(allNotes);
  allNotesRef.current = allNotes;
  const editorModeRef = useRef(editorMode);
  editorModeRef.current = editorMode;
  const unlockedNoteIdsRef = useRef(unlockedNoteIds);
  unlockedNoteIdsRef.current = unlockedNoteIds;
  const lastKnownBodyByNoteIdRef = useRef<Record<string, string>>({});
  if (note && !(note.id in lastKnownBodyByNoteIdRef.current)) {
    lastKnownBodyByNoteIdRef.current[note.id] = activeBody;
  }

  const rawDraftRef = useRef<string>(activeBody);
  const [rawDraft, setRawDraft] = useState<string>(activeBody);
  const rawDirtyRef = useRef<boolean>(false);
  const rawNoteIdRef = useRef<string | null>(note?.id ?? null);
  const rawDebounceTimerRef = useRef<number | null>(null);
  const rawLastInputAtRef = useRef<number | null>(null);
  const rawLastCommittedInputAtRef = useRef<number | null>(null);
  const rawHadIdleGap800Ref = useRef<boolean>(false);
  const rawIsComposingRef = useRef<boolean>(false);
  const rawCompStartTextRef = useRef<string>('');
  const rawBeforeInputRef = useRef<{
    inputType: string;
    source: string;
    cancelled: boolean;
    preText: string;
    ts: number;
  } | null>(null);
  const routeRawPasteRef = useRef<
    (plain: string, html: string, source: string, start?: number, end?: number) => void
  >(() => {});

  const syncHistoryUi = useCallback((targetNoteId: string | null | undefined) => {
    const avail = getHistoryAvailability(historyStoreRef.current, targetNoteId);
    setHistoryUi((prev) =>
      prev.canUndo === avail.canUndo && prev.canRedo === avail.canRedo
        ? prev
        : { canUndo: avail.canUndo, canRedo: avail.canRedo }
    );
  }, []);

  const commitBodyChangeForNote = useCallback(
    (
      targetNoteId: string,
      nextContent: string,
      pushHistory = true,
      historyOpts?: {
        structural?: boolean;
        lastInputAt?: number;
        hadIdleGap800?: boolean;
        replaceLastHistoryStep?: boolean;
      }
    ) => {
      const curNote = noteRef.current;
      const targetNote =
        curNote && curNote.id === targetNoteId
          ? curNote
          : allNotesRef.current.find((n) => n.id === targetNoteId) ?? null;
      if (targetNote?.unreadable) return;
      const prevBody =
        lastKnownBodyByNoteIdRef.current[targetNoteId] ??
        (targetNote
          ? targetNote.locked
            ? unlockedNoteIdsRef.current[targetNoteId] ?? ''
            : targetNote.content
          : '');
      if (pushHistory && nextContent !== prevBody) {
        recordHistoryEdit(
          historyStoreRef.current,
          targetNoteId,
          prevBody,
          nextContent,
          historyOpts
        );
        if (curNote?.id === targetNoteId) {
          syncHistoryUi(targetNoteId);
        }
      }
      lastKnownBodyByNoteIdRef.current[targetNoteId] = nextContent;
      const isLocked =
        targetNote?.locked ?? (targetNoteId in unlockedNoteIdsRef.current);
      if (isLocked) {
        setUnlockedNoteIds((prev) => ({ ...prev, [targetNoteId]: nextContent }));
      } else {
        onUpdateNote(targetNoteId, { content: nextContent });
      }
    },
    [onUpdateNote, syncHistoryUi]
  );

  const flushRawMarkdownPending = useCallback(
    (targetNoteIdOverride?: string) => {
      if (rawDebounceTimerRef.current !== null) {
        window.clearTimeout(rawDebounceTimerRef.current);
        rawDebounceTimerRef.current = null;
      }
      if (!rawDirtyRef.current) return;
      const targetId = targetNoteIdOverride ?? rawNoteIdRef.current;
      if (!targetId) return;
      const nextVal = rawDraftRef.current;
      const lastInputAt = rawLastInputAtRef.current ?? Date.now();
      const hadIdleGap800 = rawHadIdleGap800Ref.current;
      rawDirtyRef.current = false;
      rawHadIdleGap800Ref.current = false;
      rawLastCommittedInputAtRef.current = lastInputAt;
      commitBodyChangeForNote(targetId, nextVal, true, {
        structural: false,
        lastInputAt,
        hadIdleGap800,
      });
    },
    [commitBodyChangeForNote]
  );

  const handleRawTextareaChange = useCallback(
    (nextVal: string) => {
      rawDraftRef.current = nextVal;
      setRawDraft(nextVal);
      const now = Date.now();
      const prevTs =
        rawLastInputAtRef.current ?? rawLastCommittedInputAtRef.current;
      if (prevTs !== null && now - prevTs >= HISTORY_TYPING_IDLE_MS) {
        rawHadIdleGap800Ref.current = true;
      }
      rawLastInputAtRef.current = now;
      rawDirtyRef.current = true;
      if (rawDebounceTimerRef.current !== null) {
        window.clearTimeout(rawDebounceTimerRef.current);
      }
      const noteIdSnapshot = rawNoteIdRef.current ?? noteRef.current?.id;
      rawDebounceTimerRef.current = window.setTimeout(() => {
        rawDebounceTimerRef.current = null;
        flushRawMarkdownPending(noteIdSnapshot ?? undefined);
      }, 150);
    },
    [flushRawMarkdownPending]
  );

  const commitRawPastePayload = useCallback(
    (
      plain: string,
      html: string,
      source: string,
      start?: number,
      end?: number
    ) => {
      const targetId = rawNoteIdRef.current ?? noteRef.current?.id;
      if (!targetId || (!plain && !html)) return;
      beginPerfContext('paste', 'parse', 3000);
      const cur = rawDraftRef.current;
      const s = typeof start === 'number' ? start : cur.length;
      const e = typeof end === 'number' ? end : s;
      const normalized = (plain || '').replace(/\r\n?/g, '\n');
      const sizeBytes = estimateUtf8Bytes(normalized) + estimateUtf8Bytes(html);
      const lineCount = countTextLines(normalized || html);

      if (rawDebounceTimerRef.current !== null) {
        window.clearTimeout(rawDebounceTimerRef.current);
        rawDebounceTimerRef.current = null;
      }
      rawDirtyRef.current = false;
      rawHadIdleGap800Ref.current = false;

      const applySingleUndoRaw = (insertedText: string) => {
        const nextVal = cur.slice(0, s) + insertedText + cur.slice(e);
        rawDraftRef.current = nextVal;
        setRawDraft(nextVal);
        const now = Date.now();
        rawLastInputAtRef.current = now;
        rawLastCommittedInputAtRef.current = now;
        beginPerfContext('paste', 'render', 2000);
        commitBodyChangeForNote(targetId, nextVal, true, {
          structural: true,
          lastInputAt: now,
          hadIdleGap800: true,
        });
      };

      if (normalized) {
        applySingleUndoRaw(normalized);
      }

      if (sizeBytes > 20 * 1024 && normalized && !html) {
        void import('../lib/pasteWorkerClient')
          .then((mod) =>
            mod.stageClipboardPasteInWorker(
              { plain: normalized, html: '' },
              { signal: { cancelled: false } }
            )
          )
          .then((res) => {
            if (!res) return;
            recordPasteEvent({
              formats: res.stats.formats,
              sizeBytes: res.stats.sizeBytes || sizeBytes,
              lineCounts: { ...res.stats.lineCounts },
              blocksCreated: res.stats.blocksCreated,
              parseMs: res.stats.parseMs,
              source,
            });
          })
          .catch(() => {
            recordPasteEvent({
              formats: ['text/plain'],
              sizeBytes,
              lineCounts: { total: lineCount },
              blocksCreated: Math.max(1, lineCount),
              parseMs: 0,
              source,
            });
          });
      } else if (html || sizeBytes > 2048 || lineCount > 20) {
        void import('../lib/pastePipeline')
          .then((mod) => {
            const res = mod.parseClipboardPayload({ plain: normalized, html });
            if (!normalized && res.blocks.length > 0) {
              applySingleUndoRaw(res.blocks.map((b) => b.text).join('\n'));
            }
            recordPasteEvent({
              formats: res.stats.formats,
              sizeBytes: res.stats.sizeBytes || sizeBytes,
              lineCounts: { ...res.stats.lineCounts },
              blocksCreated: res.stats.blocksCreated,
              parseMs: res.stats.parseMs,
              source,
            });
          })
          .catch(() => {
            recordPasteEvent({
              formats: html ? ['text/plain', 'text/html'] : ['text/plain'],
              sizeBytes,
              lineCounts: { total: lineCount },
              blocksCreated: Math.max(1, lineCount),
              parseMs: 0,
              source,
            });
          });
      } else {
        recordPasteEvent({
          formats: ['text/plain'],
          sizeBytes,
          lineCounts: { total: lineCount || 1 },
          blocksCreated: 1,
          parseMs: 0,
          source,
        });
      }
    },
    [commitBodyChangeForNote]
  );

  routeRawPasteRef.current = commitRawPastePayload;

  const commitBodyChange = useCallback(
    (
      nextContent: string,
      pushHistory = true,
      historyOpts: {
        structural?: boolean;
        lastInputAt?: number;
        hadIdleGap800?: boolean;
        replaceLastHistoryStep?: boolean;
      } = { structural: true }
    ) => {
      const curNote = noteRef.current;
      if (!curNote || curNote.unreadable) return;
      if (rawDebounceTimerRef.current !== null) {
        window.clearTimeout(rawDebounceTimerRef.current);
        rawDebounceTimerRef.current = null;
      }
      rawDirtyRef.current = false;
      rawHadIdleGap800Ref.current = false;
      rawDraftRef.current = nextContent;
      if (editorModeRef.current === 'markdown') {
        setRawDraft(nextContent);
      }
      commitBodyChangeForNote(curNote.id, nextContent, pushHistory, historyOpts);
    },
    [commitBodyChangeForNote]
  );

  const handleBlocksChangeMarkdown = useCallback(
    (next: string, meta?: MarkdownChangeMeta) => {
      const targetId = meta?.targetNoteId ?? noteRef.current?.id;
      if (!targetId) return;
      if (targetId === noteRef.current?.id) {
        rawDraftRef.current = next;
        if (editorModeRef.current === 'markdown') {
          setRawDraft(next);
        }
      }
      commitBodyChangeForNote(targetId, next, true, {
        structural: meta?.structural,
        lastInputAt: meta?.lastInputAt,
        hadIdleGap800: meta?.hadIdleGap800,
        replaceLastHistoryStep: meta?.replaceLastHistoryStep,
      });
    },
    [commitBodyChangeForNote]
  );

  const flushActiveEditor = useCallback(() => {
    if (editorModeRef.current === 'blocks') {
      blockEditorRef.current?.flush();
    } else if (rawDirtyRef.current) {
      flushRawMarkdownPending(rawNoteIdRef.current ?? undefined);
    }
  }, [flushRawMarkdownPending]);

  const getLiveBody = useCallback(() => {
    flushActiveEditor();
    const curNote = noteRef.current;
    if (!curNote) return '';
    if (editorModeRef.current === 'markdown') {
      return rawDraftRef.current;
    }
    return lastKnownBodyByNoteIdRef.current[curNote.id] ?? activeBodyRef.current;
  }, [flushActiveEditor]);

  useEffect(() => {
    const nextNoteId = note?.id ?? null;
    if (rawNoteIdRef.current !== nextNoteId) {
      if (rawDirtyRef.current && rawNoteIdRef.current) {
        flushRawMarkdownPending(rawNoteIdRef.current);
      } else if (rawDebounceTimerRef.current !== null) {
        window.clearTimeout(rawDebounceTimerRef.current);
        rawDebounceTimerRef.current = null;
      }
      rawDirtyRef.current = false;
      rawHadIdleGap800Ref.current = false;
      rawLastInputAtRef.current = null;
      rawLastCommittedInputAtRef.current = null;
      rawNoteIdRef.current = nextNoteId;
      if (nextNoteId) {
        lastKnownBodyByNoteIdRef.current[nextNoteId] = activeBody;
      }
      rawDraftRef.current = activeBody;
      setRawDraft(activeBody);
      syncHistoryUi(nextNoteId);
      return;
    }

    if (nextNoteId && (!rawDirtyRef.current || editorModeRef.current !== 'markdown')) {
      lastKnownBodyByNoteIdRef.current[nextNoteId] = activeBody;
      if (!rawDirtyRef.current && rawDraftRef.current !== activeBody) {
        rawDraftRef.current = activeBody;
        if (editorModeRef.current === 'markdown') {
          setRawDraft(activeBody);
        }
      }
    }
    syncHistoryUi(nextNoteId);
  }, [note?.id, activeBody, flushRawMarkdownPending, syncHistoryUi]);

  useEffect(() => {
    onRegisterFlush?.(flushActiveEditor);
    return () => {
      onRegisterFlush?.(null);
    };
  }, [onRegisterFlush, flushActiveEditor]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushActiveEditor();
      }
    };
    const handlePageHide = () => {
      flushActiveEditor();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      flushActiveEditor();
    };
  }, [flushActiveEditor]);

  const canUndo = Boolean(note && historyUi.canUndo);
  const canRedo = Boolean(note && historyUi.canRedo);

  const handleUndo = useCallback(() => {
    const curNote = noteRef.current;
    if (!curNote) return;
    flushActiveEditor();
    const currentLive =
      editorModeRef.current === 'markdown'
        ? rawDraftRef.current
        : lastKnownBodyByNoteIdRef.current[curNote.id] ?? activeBodyRef.current;
    const previous = undoHistoryStep(
      historyStoreRef.current,
      curNote.id,
      currentLive
    );
    if (previous === null) {
      syncHistoryUi(curNote.id);
      return;
    }
    handleEditorBulkActivityChange(true);
    try {
      commitBodyChange(previous, false);
      syncHistoryUi(curNote.id);
      if (editorModeRef.current === 'blocks') {
        blockEditorRef.current?.restoreMarkdown(previous);
      }
    } finally {
      window.setTimeout(() => handleEditorBulkActivityChange(false), 0);
    }
  }, [flushActiveEditor, commitBodyChange, syncHistoryUi, handleEditorBulkActivityChange]);

  const handleRedo = useCallback(() => {
    const curNote = noteRef.current;
    if (!curNote) return;
    flushActiveEditor();
    const currentLive =
      editorModeRef.current === 'markdown'
        ? rawDraftRef.current
        : lastKnownBodyByNoteIdRef.current[curNote.id] ?? activeBodyRef.current;
    const nextVal = redoHistoryStep(
      historyStoreRef.current,
      curNote.id,
      currentLive
    );
    if (nextVal === null) {
      syncHistoryUi(curNote.id);
      return;
    }
    handleEditorBulkActivityChange(true);
    try {
      commitBodyChange(nextVal, false);
      syncHistoryUi(curNote.id);
      if (editorModeRef.current === 'blocks') {
        blockEditorRef.current?.restoreMarkdown(nextVal);
      }
    } finally {
      window.setTimeout(() => handleEditorBulkActivityChange(false), 0);
    }
  }, [flushActiveEditor, commitBodyChange, syncHistoryUi, handleEditorBulkActivityChange]);

  const isUnreadableNote = Boolean(note && note.unreadable);
  const isLockedHidden = Boolean(
    note && note.locked && !(note.id in unlockedNoteIds)
  );
  const isReadOnly = note
    ? safeMode ||
      isUnreadableNote ||
      (readOnlyByDefault
        ? !editUnlockedIds[note.id]
        : Boolean(manualReadOnlyIds[note.id]))
    : true;
  const canSendToJivanos = Boolean(note && !isLockedHidden && !note.deletedAt);

  useEffect(() => {
    const el = rawTextareaRef.current;
    if (!el || isReadOnly) return;
    const onNativeBeforeInput = (ev: Event) => {
      const inputEv = ev as InputEvent;
      const inputType = typeof inputEv.inputType === 'string' ? inputEv.inputType : '';
      const isComposing = Boolean(rawIsComposingRef.current || inputEv.isComposing);
      const payload = extractBeforeInputPayload(inputEv);
      const decision = shouldInterceptBeforeInput({
        inputType,
        plain: payload.plain,
        html: payload.html,
        isComposing,
      });
      rawBeforeInputRef.current = {
        inputType,
        source: decision.source,
        cancelled: false,
        preText: rawDraftRef.current,
        ts: Date.now(),
      };
      if (!decision.intercept) return;
      if (ev.cancelable) {
        ev.preventDefault();
        rawBeforeInputRef.current.cancelled = true;
        const start = el.selectionStart ?? rawDraftRef.current.length;
        const end = el.selectionEnd ?? start;
        routeRawPasteRef.current(payload.plain, payload.html, decision.source, start, end);
      }
    };
    el.addEventListener('beforeinput', onNativeBeforeInput);
    return () => {
      el.removeEventListener('beforeinput', onNativeBeforeInput);
    };
  }, [isReadOnly, editorMode]);

  useEffect(() => {
    if (
      !pendingFocusBlockLink ||
      !note ||
      pendingFocusBlockLink.noteId !== note.id
    ) {
      return;
    }
    if (isLockedHidden) {
      setLockPromptMode((cur) => cur ?? 'unlock');
      return;
    }
    if (pendingFocusBlockLink.linkId && editorMode !== 'blocks') {
      setEditorMode('blocks');
      return;
    }
    if (lastHandledFocusNonceRef.current === pendingFocusBlockLink.nonce) {
      return;
    }
    let cancelled = false;
    const tryFocus = (attempt: number) => {
      if (cancelled) return;
      const handle = blockEditorRef.current;
      if (!handle && attempt < 24) {
        window.requestAnimationFrame(() => tryFocus(attempt + 1));
        return;
      }
      lastHandledFocusNonceRef.current = pendingFocusBlockLink.nonce;
      if (pendingFocusBlockLink.linkId) {
        const found =
          handle?.scrollAndHighlightBlockByLinkId(
            pendingFocusBlockLink.linkId
          ) ?? false;
        if (!found) {
          showBriefToast('Task block not found; opened note');
        }
      }
      onConsumePendingFocusBlockLink?.();
    };
    const raf = window.requestAnimationFrame(() => tryFocus(0));
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
    };
  }, [
    pendingFocusBlockLink,
    note?.id,
    isLockedHidden,
    editorMode,
    onConsumePendingFocusBlockLink,
  ]);

  const handleRequestSendToJivanos = useCallback(
    (blockId: string) => {
      if (!note) return;
      if (isLockedHidden) {
        showBriefToast('Unlock this note before sending to JivanOS');
        return;
      }
      if (note.deletedAt) {
        showBriefToast('Restore this note from Bin before sending to JivanOS');
        return;
      }
      const info = blockEditorRef.current?.getBlockTargetInfo(blockId);
      if (!info) {
        showBriefToast('This block cannot be linked to JivanOS');
        return;
      }
      const linkId =
        info.linkId && isValidLinkId(info.linkId)
          ? info.linkId
          : generateLinkId();
      const existingTaskLink = note.taskLinks?.[linkId];
      setJivanosSendTarget({
        noteId: note.id,
        noteTitle: note.title || 'Untitled Note',
        blockId: info.blockId,
        blockIndex: info.blockIndex,
        linkId,
        initialTitle: info.text,
        initialChecklist: info.checklist,
        existingTaskLink,
      });
    },
    [note, isLockedHidden]
  );

  const handleCommitTaskLink = useCallback(
    (params: { blockId: string; linkId: string; taskLink: TaskLinkV1 }) => {
      if (!note) return;
      blockEditorRef.current?.setBlockLinkId(params.blockId, params.linkId);
      onUpdateNote(note.id, {
        taskLinks: {
          ...(note.taskLinks || {}),
          [params.linkId]: params.taskLink,
        },
      });
    },
    [note, onUpdateNote]
  );

  const handleRemoveTaskLink = useCallback(
    (blockId: string, linkId: string) => {
      if (!note) return;
      blockEditorRef.current?.setBlockLinkId(blockId, undefined);
      const nextLinks = { ...(note.taskLinks || {}) };
      delete nextLinks[linkId];
      onUpdateNote(note.id, {
        taskLinks: Object.keys(nextLinks).length > 0 ? nextLinks : undefined,
      });
    },
    [note, onUpdateNote]
  );

  const handleOpenInJivanosFromBlock = useCallback(
    async (linkId: string) => {
      if (!note) return;
      const existing = note.taskLinks?.[linkId];
      if (!existing) {
        showBriefToast('Link metadata not found in this note');
        return;
      }
      const {
        validateJivanosOrigin,
        buildOpenInJivanosUrl,
        openExternalHandoffUrl,
      } = await import('../lib/jivanosLink');
      const originCheck = validateJivanosOrigin(jivanosOrigin);
      if (!originCheck.ok) {
        showBriefToast(originCheck.message);
        return;
      }
      const urlRes = buildOpenInJivanosUrl(
        originCheck.origin,
        existing.idempotencyKey
      );
      if (!urlRes.ok) {
        showBriefToast(urlRes.message);
        return;
      }
      await openExternalHandoffUrl(urlRes.url);
    },
    [note, jivanosOrigin]
  );

  const openLinkPopover = useCallback(
    (
      triggerEl?: HTMLElement | null,
      override?: {
        href: string;
        text: string;
        noteId: string | null;
        tab: 'web' | 'note';
      }
    ) => {
      if (isReadOnly) return;
      setLinkUrlError(null);
      setLinkNoteSearch('');

      if (override) {
        setLinkTab(override.tab);
        setLinkUrlInput(override.noteId ? '' : override.href);
        setLinkTextInput(override.text);
        setLinkHasExisting(true);
      } else if (editorMode === 'blocks') {
        const ctx = blockEditorRef.current?.getLinkContext() ?? {
          href: '',
          text: '',
          noteId: null,
          hasExistingLink: false,
        };
        setLinkTab(ctx.noteId ? 'note' : 'web');
        setLinkUrlInput(ctx.noteId ? '' : ctx.href);
        setLinkTextInput(ctx.text);
        setLinkHasExisting(ctx.hasExistingLink);
      } else {
        const ta = rawTextareaRef.current;
        const selected =
          ta && typeof ta.selectionStart === 'number' && typeof ta.selectionEnd === 'number'
            ? ta.value.slice(ta.selectionStart, ta.selectionEnd)
            : '';
        setLinkTab('web');
        setLinkUrlInput('');
        setLinkTextInput(selected);
        setLinkHasExisting(false);
      }

      const anchor = triggerEl ?? linkTriggerRef.current;
      const menuWidth = 288;
      const wrapperRect = toolbarWrapperRef.current?.getBoundingClientRect();
      let clampedLeft = 12;
      if (wrapperRect && anchor) {
        const triggerRect = anchor.getBoundingClientRect();
        const rawLeft = triggerRect.left - wrapperRect.left;
        const maxLeft = Math.max(8, wrapperRect.width - menuWidth - 8);
        clampedLeft = Math.min(Math.max(8, rawLeft), maxLeft);
      }
      setActiveToolbarMenu({
        kind: 'link',
        left: clampedLeft,
        anchorEl: anchor ?? null,
        width: menuWidth,
      });
    },
    [editorMode, isReadOnly]
  );

  // Keyboard shortcuts: Ctrl+K / Cmd+K (link), Ctrl/Cmd+Z (undo), Ctrl/Cmd+Y / Shift+Z (redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isReadOnly || !note) return;
      const active = document.activeElement as HTMLElement | null;
      const inEditor = Boolean(
        active &&
          (active.closest('[data-block-editor="true"]') ||
            active === rawTextareaRef.current)
      );
      if (!inEditor) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openLinkPopover(linkTriggerRef.current);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
          return;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isReadOnly, note, openLinkPopover, handleUndo, handleRedo]);

  const filteredLinkableNotes = useMemo(() => {
    const q = linkNoteSearch.trim().toLowerCase();
    return allNotes
      .filter((n) => !n.deletedAt && n.id !== note?.id)
      .filter((n) => {
        if (!q) return true;
        return (
          (n.title || 'Untitled').toLowerCase().includes(q) ||
          stripInlineFormatting(
            (n.content || '')
              .replace(/:::sketch\b[\s\S]*?:::/gi, ' ')
              .replace(/:::voice\b[\s\S]*?:::/gi, ' ')
              .replace(/:::video\b[\s\S]*?:::/gi, ' ')
          )
            .toLowerCase()
            .includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      })
      .slice(0, 24);
  }, [allNotes, linkNoteSearch, note?.id]);

  // Study Masking Tape: count existing highlights & key terms only when active
  const highlightCount = useMemo(() => {
    if (!studyMaskActive || !scanBody) return 0;
    const eqMatches = scanBody.match(/==[^=\n]+==/g)?.length ?? 0;
    const markMatches = scanBody.match(/<mark\b[^>]*>[\s\S]*?<\/mark>/gi)?.length ?? 0;
    return eqMatches + markMatches;
  }, [studyMaskActive, scanBody]);

  const keyTermsCount = useMemo(() => {
    if (!studyMaskActive || !scanBody) return 0;
    const boldMatches = scanBody.match(/\*\*[^*\n]+\*\*/g)?.length ?? 0;
    const codeMatches = scanBody.match(/`[^`\n]+`/g)?.length ?? 0;
    return highlightCount + boldMatches + codeMatches;
  }, [studyMaskActive, scanBody, highlightCount]);

  const refreshStudyDomCounts = useCallback(() => {
    const root = editorScrollRef.current;
    if (!root) return;
    const selector =
      studyMaskScope === 'all'
        ? '[data-rich-block="true"] mark, [data-rich-block="true"] strong, [data-rich-block="true"] code'
        : '[data-rich-block="true"] mark';
    const allTargets = Array.from(root.querySelectorAll<HTMLElement>(selector));
    const revealed = allTargets.filter(
      (el) => el.dataset.maskRevealed === 'true'
    ).length;
    const nextTotal = allTargets.length;
    const nextRevealed = studyRevealAll ? allTargets.length : revealed;
    setStudyTotalTargets((prev) => (prev === nextTotal ? prev : nextTotal));
    setStudyRevealedCount((prev) => (prev === nextRevealed ? prev : nextRevealed));
  }, [studyMaskScope, studyRevealAll]);

  useEffect(() => {
    if (!studyMaskActive) return;
    // If note has 0 highlights but has bold/code terms, auto-select 'all' scope so Study Masking Tape works immediately!
    if (highlightCount === 0 && keyTermsCount > 0 && studyMaskScope === 'highlights') {
      setStudyMaskScope('all');
    }
    const id = window.setTimeout(refreshStudyDomCounts, 40);
    return () => window.clearTimeout(id);
  }, [
    studyMaskActive,
    studyMaskScope,
    studyRevealAll,
    activeBody,
    highlightCount,
    keyTermsCount,
    refreshStudyDomCounts,
  ]);

  const showBriefToast = useCallback((msg: string) => {
    setHeaderToastMsg(msg);
    window.setTimeout(() => {
      setHeaderToastMsg((cur) => (cur === msg ? null : cur));
    }, 2400);
  }, []);

  const checklistResetCounts = useMemo(
    () =>
      isLockedHidden || isReadOnly
        ? { total: 0, checked: 0 }
        : countChecklistItems(activeBody),
    [isLockedHidden, isReadOnly, activeBody]
  );

  useEffect(() => {
    setChecklistResetConfirmOpen(false);
    setChecklistResetUndo((prev) => (prev && prev.noteId === note?.id ? prev : null));
  }, [note?.id]);

  useEffect(() => {
    return () => {
      if (checklistUndoTimerRef.current !== null) {
        window.clearTimeout(checklistUndoTimerRef.current);
      }
    };
  }, []);

  const handleConfirmChecklistReset = () => {
    if (!note || isReadOnly || isLockedHidden) return;
    const prevBody = getLiveBody();
    const res = resetAllChecklists(prevBody);
    setChecklistResetConfirmOpen(false);
    if (res.resetCount === 0) {
      showBriefToast('No checked items to reset');
      return;
    }
    commitBodyChange(res.nextContent, true, { structural: true });
    if (checklistUndoTimerRef.current !== null) {
      window.clearTimeout(checklistUndoTimerRef.current);
    }
    setChecklistResetUndo({ noteId: note.id, prevBody, count: res.resetCount });
    checklistUndoTimerRef.current = window.setTimeout(() => {
      setChecklistResetUndo((cur) => (cur?.noteId === note.id ? null : cur));
      checklistUndoTimerRef.current = null;
    }, 8000);
  };

  const handleUndoChecklistReset = () => {
    if (!note || !checklistResetUndo || isReadOnly) return;
    if (checklistResetUndo.noteId !== note.id) return;
    if (checklistUndoTimerRef.current !== null) {
      window.clearTimeout(checklistUndoTimerRef.current);
      checklistUndoTimerRef.current = null;
    }
    const prev = checklistResetUndo.prevBody;
    setChecklistResetUndo(null);
    commitBodyChange(prev, true, { structural: true });
    showBriefToast('Checklist restored');
  };

  // Bidirectional Backlinks ("Referenced in") cached so active-note edits don't rescan all notes
  const backlinkCacheRef = useRef<{
    noteId: string | null;
    otherNotes: NoteItem[];
    result: NoteItem[];
  }>({ noteId: null, otherNotes: [], result: [] });
  const backlinkNotes = useMemo(() => {
    if (!note?.id) return [];
    const curId = note.id;
    const prev = backlinkCacheRef.current;
    if (prev.noteId === curId) {
      let idx = 0;
      let same = true;
      for (let i = 0; i < allNotes.length; i += 1) {
        const candidate = allNotes[i];
        if (candidate.id === curId) continue;
        if (prev.otherNotes[idx] !== candidate) {
          same = false;
          break;
        }
        idx += 1;
      }
      if (same && idx === prev.otherNotes.length) {
        return prev.result;
      }
    }
    const targetToken = `note://${curId}`;
    const otherNotes: NoteItem[] = [];
    const result: NoteItem[] = [];
    for (let i = 0; i < allNotes.length; i += 1) {
      const n = allNotes[i];
      if (n.id === curId) continue;
      otherNotes.push(n);
      if (
        !n.deletedAt &&
        ((n.content || '').includes(targetToken) ||
          (n.content || '').includes(`"noteId":"${curId}"`) ||
          (n.attributes || []).some(
            (a) => a.kind === 'relation' && a.value === curId
          ))
      ) {
        result.push(n);
      }
    }
    backlinkCacheRef.current = { noteId: curId, otherNotes, result };
    return result;
  }, [allNotes, note?.id]);

  // Outgoing linked notes referenced by this note
  const outgoingLinkedNotes = useMemo(() => {
    if (!scanBody) return [];
    const ids = new Set<string>();
    const rx = /note:\/\/([a-zA-Z0-9_-]+)/g;
    let match: RegExpExecArray | null;
    while ((match = rx.exec(scanBody)) !== null) {
      if (match[1] && match[1] !== note?.id) {
        ids.add(match[1]);
      }
    }
    for (const attr of note?.attributes || []) {
      if (attr.kind === 'relation' && attr.value && attr.value !== note?.id) {
        ids.add(attr.value);
      }
    }
    if (ids.size === 0) return [];
    return allNotes.filter((n) => !n.deletedAt && ids.has(n.id));
  }, [scanBody, allNotes, note?.id, note?.attributes]);

  const handleOpenLinkedNoteInternal = useCallback(
    (rawTarget: string) => {
      const [targetId, rawHash] = rawTarget.split('#');
      if (!targetId) return;
      onOpenLinkedNote?.(targetId);
      if (rawHash) {
        let decoded = rawHash;
        try {
          decoded = decodeURIComponent(rawHash);
        } catch {
          decoded = rawHash;
        }
        window.setTimeout(() => {
          blockEditorRef.current?.focusHeadingText(decoded);
        }, 120);
      }
    },
    [onOpenLinkedNote]
  );

  const handleActiveFontSizeChange = useCallback((detectedSize: number) => {
    if (performance.now() < suppressFontSizeEchoUntilRef.current) {
      return;
    }
    activeToolbarFontSizeRef.current = detectedSize;
    setActiveToolbarFontSize((prev) => (prev === detectedSize ? prev : detectedSize));
  }, []);

  const handleActiveColorsChange = useCallback(
    (next: { textColor: EditorColorId | null; highlightColor: EditorColorId | null }) => {
      setActiveSelectionColors((prev) =>
        prev.textColor === next.textColor && prev.highlightColor === next.highlightColor
          ? prev
          : next
      );
    },
    []
  );

  const handleActiveMarksChange = useCallback(
    (next: Partial<Record<InlineMarkKind, boolean>>) => {
      setActiveSelectionMarks((prev) => {
        const prevKeys = Object.keys(prev) as InlineMarkKind[];
        const nextKeys = Object.keys(next) as InlineMarkKind[];
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every((k) => Boolean(prev[k]) === Boolean(next[k]))
        ) {
          return prev;
        }
        return next;
      });
    },
    []
  );

  const vimActive = Boolean(vimModeEnabled || note?.vimMode);

  useEffect(() => {
    if (!vimActive || isReadOnly || !note) return;
    const onVimKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVimModeState('NORMAL');
        vimPendingKeyRef.current = null;
        const active = document.activeElement as HTMLElement | null;
        if (
          active &&
          (active.closest('[data-block-editor="true"]') ||
            active === rawTextareaRef.current)
        ) {
          active.blur();
        }
        return;
      }
      if (vimModeState === 'INSERT') return;
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (inInput) return;

      if (e.key === 'i' || e.key === 'a') {
        e.preventDefault();
        setVimModeState('INSERT');
        vimPendingKeyRef.current = null;
        const firstEditable = editorScrollRef.current?.querySelector<HTMLElement>(
          '[contenteditable="true"], textarea'
        );
        firstEditable?.focus();
        return;
      }
      if (e.key === 'v') {
        e.preventDefault();
        setVimModeState((cur) => (cur === 'VISUAL' ? 'NORMAL' : 'VISUAL'));
        return;
      }
      if (e.key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        editorScrollRef.current?.scrollBy({ top: 72, behavior: 'smooth' });
        return;
      }
      if (e.key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        editorScrollRef.current?.scrollBy({ top: -72, behavior: 'smooth' });
        return;
      }
      if (e.key === 'G') {
        e.preventDefault();
        const el = editorScrollRef.current;
        if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
        vimPendingKeyRef.current = null;
        return;
      }
      if (e.key === 'g') {
        e.preventDefault();
        if (vimPendingKeyRef.current === 'g') {
          editorScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          vimPendingKeyRef.current = null;
        } else {
          vimPendingKeyRef.current = 'g';
        }
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setShowFindBar(true);
        return;
      }
      if (e.key === 'w' && vimPendingKeyRef.current === ':') {
        e.preventDefault();
        vimPendingKeyRef.current = null;
        const liveContent = getLiveBody();
        const rev = {
          id: `rev_${Date.now()}`,
          title: note.title || 'Untitled Note',
          content: liveContent,
          savedAt: new Date().toISOString(),
        };
        const existing = note.revisions ?? [];
        onUpdateNote(note.id, { revisions: [rev, ...existing].slice(0, 50) });
        showBriefToast('Vim :w — Revision snapshot saved');
        return;
      }
      if (e.key === ':') {
        e.preventDefault();
        vimPendingKeyRef.current = ':';
        return;
      }
      vimPendingKeyRef.current = null;
    };
    window.addEventListener('keydown', onVimKeyDown);
    return () => window.removeEventListener('keydown', onVimKeyDown);
  }, [vimActive, vimModeState, isReadOnly, note, onUpdateNote, showBriefToast, getLiveBody]);

  const wordCount = useMemo(() => countWordsFast(plainBody), [plainBody]);
  const lineCount = useMemo(() => countLinesFast(scanBody), [scanBody]);
  const noteSizeBreakdown = useMemo(
    () =>
      showMoreMenu && note
        ? computeNoteSizeBreakdown({
            title: note.title,
            content: activeBody,
            attachments,
          })
        : null,
    [showMoreMenu, note, activeBody, attachments]
  );

  if (!note) {
    return (
      <div className="hidden md:flex flex-1 flex-col items-center justify-center gap-3.5 bg-white dark:bg-slate-900 jl-surface p-8">
        <JivanlekhLogo variant="tile" className="w-20 h-20 shadow-md" />
        <p className="text-sm text-slate-400 dark:text-slate-500">
          Select a note or create a new one to start writing.
        </p>
      </div>
    );
  }

  const toggleReadOnlyEdit = () => {
    flushActiveEditor();
    if (readOnlyByDefault) {
      setEditUnlockedIds((prev) => ({
        ...prev,
        [note.id]: !prev[note.id],
      }));
    } else {
      setManualReadOnlyIds((prev) => ({
        ...prev,
        [note.id]: !prev[note.id],
      }));
    }
  };

  const triggerInsertBlock = (
    type: BlockType,
    listStyle?: ListStyleOption,
    canvasVisualMode?: 'spatial' | 'excaliself',
    studioStarter?: UnifiedStudioStarter
  ) => {
    if (isReadOnly) return;
    setActiveToolbarMenu(null);
    if (editorMode === 'markdown') {
      const bulletPrefix =
        listStyle && listStyle !== 'disc'
          ? `\n<!-- list-style:${listStyle} -->\n- List item\n`
          : '\n- List item\n';
      const numberedPrefix =
        listStyle && listStyle !== 'decimal'
          ? `\n<!-- list-style:${listStyle} -->\n1. Step one\n`
          : '\n1. Step one\n';
      const canvasPayload = createDefaultExcaliselfCanvasPayload(studioStarter || 'blank');
      const snippets: Record<BlockType, string> = {
        paragraph: '\n',
        h1: '\n# Heading 1\n',
        h2: '\n## Heading 2\n',
        h3: '\n### Heading 3\n',
        h4: '\n#### Heading 4\n',
        h5: '\n##### Heading 5\n',
        h6: '\n###### Heading 6\n',
        toggle_h1: '\n:::toggle-h1 Toggle Heading 1\nDetails\n:::\n',
        toggle_h2: '\n:::toggle-h2 Toggle Heading 2\nDetails\n:::\n',
        toggle_h3: '\n:::toggle-h3 Toggle Heading 3\nDetails\n:::\n',
        todo: '\n- [ ] Task item\n',
        expense: '\n:::expense ₹\n- [ ] Groceries - ₹450\n- [ ] Bills - ₹1200\n:::\n',
        bullet: bulletPrefix,
        numbered: numberedPrefix,
        toggle: '\n:::toggle Toggle heading\nDetails inside toggle\n:::\n',
        callout: '\n> [!TIP] Key highlight\n',
        quote: '\n> Quote text\n',
        code: '\n```\n// code\n```\n',
        math: '\n$$\nE = mc^2\n$$\n',
        sketch: '\n:::sketch\n[]\n:::\n',
        voice: '\n:::voice\n{"label":"Voice Memo"}\n:::\n',
        video: '\n:::video\n{}\n:::\n',
        mindmap: '\n:::mindmap\n{"id":"root","text":"Central Idea","color":"#059669","children":[{"id":"b1","text":"Branch 1","color":"#2563eb","children":[]},{"id":"b2","text":"Branch 2","color":"#d97706","children":[]}]}\n:::\n',
        toc: '\n:::toc\n:::\n',
        bookmark: '\n:::bookmark\n{"url":"https://example.com","title":"Web Bookmark","description":""}\n:::\n',
        embed: '\n:::embed\n\n:::\n',
        mermaid: '\n:::mermaid\ngraph LR\n  A[Start] --> B[Process]\n  B --> C[Result]\n:::\n',
        chart: `\n:::chart\n${JSON.stringify(createDefaultChartPayload())}\n:::\n`,
        include: '\n:::include\n{"noteId":"","heading":"","showHeader":true}\n:::\n',
        tabs: `\n:::tabs\n${JSON.stringify(createDefaultTabsPayload())}\n:::\n`,
        canvas: `\n:::canvas\n${JSON.stringify(canvasPayload)}\n:::\n`,
        network: `\n:::network\n${JSON.stringify(createDefaultNetworkPayload())}\n:::\n`,
        pdf: '\n:::pdf\n{"title":"Document.pdf","url":""}\n:::\n',
        columns: '\n:::columns 2\nColumn 1\n|||\nColumn 2\n:::\n',
        table: '\n| Column 1 | Column 2 |\n| --- | --- |\n| Value 1 | Value 2 |\n',
        divider: '\n---\n',
      };
      const liveBody = getLiveBody();
      commitBodyChange(liveBody + snippets[type]);
      return;
    }
    setInsertRequest({
      type,
      listStyle,
      canvasVisualMode: canvasVisualMode ?? (type === 'canvas' ? 'excaliself' : undefined),
      studioStarter,
      nonce: Date.now(),
    });
  };

  const triggerInsertVisualStudio = (starter: UnifiedStudioStarter) => {
    setActiveVisualStarter(starter);
    triggerInsertBlock('canvas', undefined, 'excaliself', starter);
  };

  const handleClearInlineFormatting = () => {
    if (isReadOnly) return;
    if (editorMode === 'blocks') {
      blockEditorRef.current?.clearInlineFormatting();
      return;
    }
    flushRawMarkdownPending();
    const ta = rawTextareaRef.current;
    if (ta && typeof ta.selectionStart === 'number' && typeof ta.selectionEnd === 'number') {
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      if (start !== end) {
        const selected = ta.value.slice(start, end);
        const cleaned = stripInlineFormatting(selected);
        commitBodyChange(ta.value.slice(0, start) + cleaned + ta.value.slice(end));
      }
    }
  };

  const handleInsertDateTimeText = (formatted: string) => {
    if (isReadOnly) return;
    setActiveToolbarMenu(null);
    if (editorMode === 'blocks') {
      if (blockEditorRef.current?.insertTextAtCursor(formatted)) {
        return;
      }
    }
    flushRawMarkdownPending();
    const ta = rawTextareaRef.current;
    if (ta && typeof ta.selectionStart === 'number' && typeof ta.selectionEnd === 'number') {
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = ta.value.slice(0, start) + formatted + ta.value.slice(end);
      commitBodyChange(next);
      return;
    }
    const liveBody = getLiveBody();
    const sep = liveBody && !liveBody.endsWith('\n') ? ' ' : '';
    commitBodyChange(`${liveBody}${sep}${formatted}`);
  };

  const handleStudyStepNext = () => {
    const root = editorScrollRef.current;
    if (!root) return;
    const selector =
      studyMaskScope === 'all'
        ? '[data-rich-block="true"] mark, [data-rich-block="true"] strong, [data-rich-block="true"] code'
        : '[data-rich-block="true"] mark';
    const allTargets = Array.from(root.querySelectorAll<HTMLElement>(selector));
    const nextHidden = allTargets.find((el) => el.dataset.maskRevealed !== 'true');
    if (nextHidden) {
      nextHidden.dataset.maskRevealed = 'true';
      nextHidden.scrollIntoView({ behavior: 'smooth', block: 'center' });
      refreshStudyDomCounts();
    } else if (allTargets.length > 0) {
      // Reset all masks for another pass
      allTargets.forEach((el) => {
        el.dataset.maskRevealed = 'false';
      });
      setStudyRevealAll(false);
      refreshStudyDomCounts();
    }
  };

  const handleResetAllStudyMasks = () => {
    const root = editorScrollRef.current;
    if (root) {
      root
        .querySelectorAll<HTMLElement>(
          '[data-rich-block="true"] mark, [data-rich-block="true"] strong, [data-rich-block="true"] code'
        )
        .forEach((el) => {
          el.dataset.maskRevealed = 'false';
        });
    }
    setStudyRevealAll(false);
    refreshStudyDomCounts();
  };

  const applyInlineFormat = (
    kind: InlineMarkKind,
    prefix: string,
    suffix: string,
    placeholder: string
  ) => {
    if (isReadOnly) return;

    if (editorMode === 'blocks') {
      if (blockEditorRef.current?.applyInlineMark(kind)) {
        return;
      }
    }

    const target =
      editorMode === 'markdown'
        ? rawTextareaRef.current
        : lastFocusedEditableRef.current;

    if (
      target &&
      document.contains(target) &&
      !target.readOnly &&
      typeof target.selectionStart === 'number' &&
      typeof target.selectionEnd === 'number'
    ) {
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const currentVal = target.value;
      const rawSelected = currentVal.slice(start, end);
      const isWrappedInside =
        rawSelected.length >= prefix.length + suffix.length &&
        rawSelected.startsWith(prefix) &&
        rawSelected.endsWith(suffix);
      const isWrappedAround =
        start >= prefix.length &&
        currentVal.slice(start - prefix.length, start) === prefix &&
        currentVal.slice(end, end + suffix.length) === suffix;

      let nextVal: string;
      let nextSelStart: number;
      let nextSelEnd: number;

      if (isWrappedInside) {
        const unwrapped = rawSelected.slice(
          prefix.length,
          rawSelected.length - suffix.length
        );
        nextVal = currentVal.slice(0, start) + unwrapped + currentVal.slice(end);
        nextSelStart = start;
        nextSelEnd = start + unwrapped.length;
      } else if (isWrappedAround) {
        nextVal =
          currentVal.slice(0, start - prefix.length) +
          rawSelected +
          currentVal.slice(end + suffix.length);
        nextSelStart = start - prefix.length;
        nextSelEnd = nextSelStart + rawSelected.length;
      } else {
        const selected = rawSelected || placeholder;
        const replacement = `${prefix}${selected}${suffix}`;
        nextVal =
          currentVal.slice(0, start) + replacement + currentVal.slice(end);
        nextSelStart = start + prefix.length;
        nextSelEnd = start + prefix.length + selected.length;
      }

      if (editorMode === 'markdown') {
        flushRawMarkdownPending();
        commitBodyChange(nextVal);
      } else {
        const proto =
          target instanceof HTMLTextAreaElement
            ? window.HTMLTextAreaElement.prototype
            : window.HTMLInputElement.prototype;
        const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (nativeSetter) {
          nativeSetter.call(target, nextVal);
          target.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }

      window.requestAnimationFrame(() => {
        target.focus();
        target.setSelectionRange(nextSelStart, nextSelEnd);
      });
      return;
    }

    // Fallback: append formatted template to the note body
    const liveBody = getLiveBody();
    const spacer = liveBody && !liveBody.endsWith('\n') ? ' ' : '';
    commitBodyChange(`${liveBody}${spacer}${prefix}${placeholder}${suffix}`);
  };

  const handleInlineMathTrigger = () => {
    if (isReadOnly) return;
    if (editorMode === 'blocks') {
      if (blockEditorRef.current?.openInlineMath()) {
        return;
      }
      const liveBody = getLiveBody();
      const sep = liveBody.trim().length > 0 ? '\n\n' : '';
      commitBodyChange(`${liveBody}${sep}$x^2$`);
      return;
    }

    flushRawMarkdownPending();
    const target = rawTextareaRef.current;
    if (
      target &&
      typeof target.selectionStart === 'number' &&
      typeof target.selectionEnd === 'number'
    ) {
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const currentVal = target.value;
      const selected = currentVal.slice(start, end).trim() || 'E = mc^2';
      const replacement = `$${selected}$`;
      const nextVal = currentVal.slice(0, start) + replacement + currentVal.slice(end);
      commitBodyChange(nextVal);
      window.requestAnimationFrame(() => {
        target.focus();
        target.setSelectionRange(start + 1, start + 1 + selected.length);
      });
      return;
    }
    const liveBody = getLiveBody();
    const spacer = liveBody && !liveBody.endsWith('\n') ? ' ' : '';
    commitBodyChange(`${liveBody}${spacer}$E = mc^2$`);
  };

  const handleApplySelectionFontSize = (nextSize: number) => {
    if (!Number.isFinite(nextSize)) return;
    const clamped = Math.min(120, Math.max(6, Math.round(nextSize)));
    suppressFontSizeEchoUntilRef.current = performance.now() + 160;
    activeToolbarFontSizeRef.current = clamped;
    setActiveToolbarFontSize(clamped);
    setCustomFontSizeDraft(String(clamped));
    if (isReadOnly) return;

    if (editorMode === 'blocks') {
      blockEditorRef.current?.applyFontSize(clamped);
      return;
    }

    // Raw Markdown mode: wrap ONLY selected text or place caret inside inline font-size span
    flushRawMarkdownPending();
    const target = rawTextareaRef.current;
    if (
      target &&
      typeof target.selectionStart === 'number' &&
      typeof target.selectionEnd === 'number'
    ) {
      const fallbackSel = savedRawSelectionRef.current;
      const start =
        document.activeElement === target || !fallbackSel
          ? target.selectionStart
          : fallbackSel.start;
      const end =
        document.activeElement === target || !fallbackSel
          ? target.selectionEnd
          : fallbackSel.end;
      const currentVal = target.value;
      const selected = currentVal.slice(start, end);
      const prefix = `<span style="font-size:${clamped}px">`;
      const suffix = '</span>';
      const replacement = `${prefix}${selected}${suffix}`;
      const nextVal =
        currentVal.slice(0, start) + replacement + currentVal.slice(end);
      commitBodyChange(nextVal);
      savedRawSelectionRef.current = null;
      window.requestAnimationFrame(() => {
        target.focus();
        target.setSelectionRange(
          start + prefix.length,
          start + prefix.length + selected.length
        );
      });
    }
  };

  const handleAdjustFontSize = (delta: number) => {
    handleApplySelectionFontSize(activeToolbarFontSizeRef.current + delta);
  };

  const handleApplyTextColor = (color: EditorColorId | null) => {
    setLastTextColor(color);
    setActiveSelectionColors((prev) => ({ ...prev, textColor: color }));
    if (isReadOnly) return;

    if (editorMode === 'blocks') {
      blockEditorRef.current?.applyTextColor(color);
      return;
    }

    flushRawMarkdownPending();
    const target = rawTextareaRef.current;
    if (
      color &&
      target &&
      typeof target.selectionStart === 'number' &&
      typeof target.selectionEnd === 'number'
    ) {
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const currentVal = target.value;
      const selected = currentVal.slice(start, end) || 'colored text';
      const prefix = `<span data-jl-color="${color}">`;
      const suffix = '</span>';
      const nextVal =
        currentVal.slice(0, start) + prefix + selected + suffix + currentVal.slice(end);
      commitBodyChange(nextVal);
      window.requestAnimationFrame(() => {
        target.focus();
        target.setSelectionRange(
          start + prefix.length,
          start + prefix.length + selected.length
        );
      });
    }
  };

  const handleApplyHighlightColor = (color: EditorColorId | null) => {
    setLastHighlightColor(color);
    setActiveSelectionColors((prev) => ({ ...prev, highlightColor: color }));
    if (isReadOnly) return;

    if (editorMode === 'blocks') {
      blockEditorRef.current?.applyHighlightColor(color);
      return;
    }

    flushRawMarkdownPending();
    const target = rawTextareaRef.current;
    if (
      color &&
      target &&
      typeof target.selectionStart === 'number' &&
      typeof target.selectionEnd === 'number'
    ) {
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const currentVal = target.value;
      const selected = currentVal.slice(start, end) || 'highlighted';
      const prefix = color === 'yellow' ? '==' : `<mark data-jl-bg="${color}">`;
      const suffix = color === 'yellow' ? '==' : '</mark>';
      const nextVal =
        currentVal.slice(0, start) + prefix + selected + suffix + currentVal.slice(end);
      commitBodyChange(nextVal);
      window.requestAnimationFrame(() => {
        target.focus();
        target.setSelectionRange(
          start + prefix.length,
          start + prefix.length + selected.length
        );
      });
    }
  };


  const handleCommitLink = (hrefRaw: string, labelRaw?: string) => {
    const normalized = normalizeUserUrl(hrefRaw);
    if (!normalized) {
      setLinkUrlError('Enter a valid URL (e.g. example.com or https://…)');
      return;
    }
    const cleanLabel = (labelRaw ?? '').trim();
    if (editorMode === 'blocks') {
      const ok = blockEditorRef.current?.upsertLink({
        href: normalized,
        text: cleanLabel || undefined,
      });
      if (!ok) {
        // Fallback if no block was focused yet: append link at end of note
        const liveBody = getLiveBody();
        const fallbackText = cleanLabel || normalized.replace(/^https?:\/\//i, '');
        const sep = liveBody.trim().length > 0 ? '\n\n' : '';
        commitBodyChange(`${liveBody}${sep}[${fallbackText}](${normalized})`);
      }
    } else {
      flushRawMarkdownPending();
      const target = rawTextareaRef.current;
      const fallbackText = cleanLabel || normalized.replace(/^https?:\/\//i, '');
      if (
        target &&
        typeof target.selectionStart === 'number' &&
        typeof target.selectionEnd === 'number'
      ) {
        const start = target.selectionStart;
        const end = target.selectionEnd;
        const currentVal = target.value;
        const mdLink = `[${fallbackText}](${normalized})`;
        const nextVal = currentVal.slice(0, start) + mdLink + currentVal.slice(end);
        commitBodyChange(nextVal);
      } else {
        const liveBody = getLiveBody();
        const sep = liveBody.trim().length > 0 ? '\n' : '';
        commitBodyChange(`${liveBody}${sep}[${fallbackText}](${normalized})`);
      }
    }
    setLinkUrlError(null);
    setActiveToolbarMenu(null);
  };

  const handleRemoveLinkFromPopover = () => {
    if (editorMode === 'blocks') {
      blockEditorRef.current?.removeLink();
    }
    setActiveToolbarMenu(null);
  };


  const handleReplaceNext = () => {
    if (isReadOnly || !findQuery) return;
    try {
      const flags = findCaseSensitive ? '' : 'i';
      const pattern = findRegex ? findQuery : escapeRegExp(findQuery);
      const rx = new RegExp(pattern, flags);
      const liveBody = getLiveBody();
      if (!rx.test(liveBody)) return;
      commitBodyChange(liveBody.replace(rx, replaceQuery));
    } catch {
      // ignore invalid regex
    }
  };

  const handleReplaceAll = () => {
    if (isReadOnly || !findQuery) return;
    try {
      const flags = findCaseSensitive ? 'g' : 'gi';
      const pattern = findRegex ? findQuery : escapeRegExp(findQuery);
      const rx = new RegExp(pattern, flags);
      const liveBody = getLiveBody();
      if (!rx.test(liveBody)) return;
      commitBodyChange(liveBody.replace(rx, replaceQuery));
    } catch {
      // ignore invalid regex
    }
  };

  const handleJumpToHeading = (heading: TocHeading) => {
    if (editorMode === 'markdown' && rawTextareaRef.current) {
      const lines = activeBody.split('\n');
      let charPos = 0;
      for (let i = 0; i < heading.lineIndex && i < lines.length; i++) {
        charPos += lines[i].length + 1;
      }
      rawTextareaRef.current.focus();
      rawTextareaRef.current.setSelectionRange(
        charPos,
        charPos + (lines[heading.lineIndex]?.length ?? 0)
      );
      return;
    }
    if (blockEditorRef.current?.focusHeadingText(heading.text)) {
      return;
    }
    if (editorScrollRef.current) {
      const inputs = editorScrollRef.current.querySelectorAll<
        HTMLInputElement | HTMLTextAreaElement
      >('input, textarea');
      for (const el of Array.from(inputs)) {
        if (el.value.trim() === heading.text) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
          return;
        }
      }
    }
  };

  const addTagDirect = (rawInput: string) => {
    const resolved = resolveCanonicalTagToAdd(
      rawInput,
      tags,
      allNotes,
      note.tags
    );
    if (!resolved) {
      setTagDraft('');
      return;
    }
    onUpdateNote(note.id, { tags: [...note.tags, resolved.name] });
    setTagDraft('');
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    addTagDirect(tagDraft);
  };

  const handleRemoveTag = (tag: string) => {
    const targetLower = tag.toLowerCase();
    onUpdateNote(note.id, {
      tags: note.tags.filter((t) => t.toLowerCase() !== targetLower),
    });
  };

  const handleAddAttribute = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = attrKeyDraft
      .trim()
      .replace(/^[#~]+/, '')
      .replace(/\s+/g, '_');
    const cleanVal = attrValDraft.trim();
    if (!cleanKey) return;
    if (attrKindDraft === 'relation' && !cleanVal) return;
    const nextAttr: NoteAttribute = {
      id: `attr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: attrKindDraft,
      key: cleanKey,
      value:
        attrKindDraft === 'label' && attrFieldTypeDraft === 'checkbox'
          ? cleanVal || 'false'
          : cleanVal,
      fieldType:
        attrKindDraft === 'relation' ? 'relation' : attrFieldTypeDraft,
      promoted: true,
    };
    const existing = note.attributes || [];
    onUpdateNote(note.id, { attributes: [...existing, nextAttr] });
    setAttrKeyDraft('');
    setAttrValDraft('');
    setShowAttrForm(false);
  };

  const handleUpdateAttributeValue = (attrId: string, nextVal: string) => {
    const existing = note.attributes || [];
    onUpdateNote(note.id, {
      attributes: existing.map((a) =>
        a.id === attrId ? { ...a, value: nextVal } : a
      ),
    });
  };

  const handleTogglePromoteAttribute = (attrId: string) => {
    const existing = note.attributes || [];
    onUpdateNote(note.id, {
      attributes: existing.map((a) =>
        a.id === attrId ? { ...a, promoted: !a.promoted } : a
      ),
    });
  };

  const handleRemoveAttribute = (attrId: string) => {
    const existing = note.attributes || [];
    onUpdateNote(note.id, {
      attributes: existing.filter((a) => a.id !== attrId),
    });
  };

  const handleSaveRevision = () => {
    const liveBody = getLiveBody();
    const rev = {
      id: `rev_${Date.now()}`,
      title: note.title || 'Untitled Note',
      content: liveBody,
      savedAt: new Date().toISOString(),
    };
    const existing = note.revisions ?? [];
    const cap = maxRevisionHistory && maxRevisionHistory > 0 ? maxRevisionHistory : 9999;
    onUpdateNote(note.id, { revisions: [rev, ...existing].slice(0, cap) });
  };

  const handleExportMarkdown = () => {
    const liveBody = stripLinkMarkers(getLiveBody());
    const md = `# ${note.title || 'Untitled Note'}\n\n${liveBody}`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(note.title || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportHtml = () => {
    const liveBody = stripLinkMarkers(getLiveBody());
    const esc = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(
      note.title || 'Untitled Note'
    )}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:740px;margin:2rem auto;padding:0 1rem;line-height:1.65;color:#111}pre{white-space:pre-wrap;font-family:inherit}</style></head><body><h1>${esc(
      note.title || 'Untitled Note'
    )}</h1><pre>${esc(liveBody)}</pre></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(note.title || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportMdz = async () => {
    try {
      flushActiveEditor();
      const liveBody = getLiveBody();
      const { exportNoteAsMdzFile } = await import('../lib/backupExportImport');
      const filename = await exportNoteAsMdzFile(note, {
        notebookName,
        tagNames: note.tags,
        liveBodyOverride: liveBody,
      });
      showBriefToast(`Exported ${filename}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to export .mdz';
      showBriefToast(msg);
      void import('../lib/appLog').then(({ appLog }) => {
        appLog.error('editor', 'mdz_export_failed', msg);
      });
    }
  };

  const handleVaultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError(null);
    if (!vaultPassword.trim()) {
      setVaultError('Enter a Vault passphrase.');
      return;
    }

    try {
      const { encryptBackupPayload, decryptBackupPayload } = await import(
        '../lib/cryptoBackup'
      );
      if (lockPromptMode === 'lock') {
        const liveBody = getLiveBody();
        const envelope = await encryptBackupPayload(liveBody, vaultPassword);
        onUpdateNote(note.id, {
          locked: true,
          content: '',
          encryptedContent: envelope,
        });
        setUnlockedNoteIds((prev) => {
          const copy = { ...prev };
          delete copy[note.id];
          return copy;
        });
        setVaultPassword('');
        setLockPromptMode(null);
      } else if (lockPromptMode === 'unlock') {
        if (!note.encryptedContent) {
          onUpdateNote(note.id, { locked: false });
          setLockPromptMode(null);
          return;
        }
        const plain = await decryptBackupPayload(
          note.encryptedContent,
          vaultPassword
        );
        setUnlockedNoteIds((prev) => ({ ...prev, [note.id]: plain }));
        setVaultPassword('');
        setLockPromptMode(null);
      }
    } catch {
      setVaultError('Incorrect Vault passphrase.');
    }
  };

  const handlePermanentUnlock = () => {
    const plain = getLiveBody();
    onUpdateNote(note.id, {
      locked: false,
      content: plain,
      encryptedContent: null,
    });
    setUnlockedNoteIds((prev) => {
      const copy = { ...prev };
      delete copy[note.id];
      return copy;
    });
  };

  const defaultNotebook =
    notebooks.find((nb) => nb.isDefault) ?? notebooks[0] ?? null;
  const resolvedNoteNotebook =
    notebooks.find((nb) => nb.id === note.notebookId) ?? defaultNotebook;
  const notebookName = resolvedNoteNotebook?.name ?? 'General';

  const useDesktopHeaderPortal = Boolean(
    isDesktopViewport && !focusMode && desktopHeaderPortalEl
  );

  const editorActionBarContent = (
    <>
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {onOpenSidebar && (
            <button
              type="button"
              onClick={onOpenSidebar}
              data-testid="open-note-menu-btn"
              aria-label="Open navigation menu"
              title="Open navigation menu"
              className="md:hidden relative w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 transition-colors before:content-[''] before:absolute before:-inset-1.5"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          <TooltipHint
            label="Back to Notes"
            description="Return to note list"
          >
            <button
              type="button"
              onClick={onBackMobile}
              aria-label="Back to notes list"
              className="md:hidden relative w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 transition-colors before:content-[''] before:absolute before:-inset-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          </TooltipHint>

          <span
            title={
              (note.clonedNotebookIds?.length ?? 0) > 0
                ? `${notebookName} (Cloned in ${note.clonedNotebookIds!.length} additional notebook${note.clonedNotebookIds!.length > 1 ? 's' : ''})`
                : notebookName
            }
            className="h-8 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 min-w-0 max-w-44 sm:max-w-56 truncate select-none"
          >
            <span className="truncate">{notebookName}</span>
            {(note.clonedNotebookIds?.length ?? 0) > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950/60 text-[10px] font-bold text-indigo-600 dark:text-indigo-300 shrink-0">
                +{note.clonedNotebookIds!.length} clone
              </span>
            )}
          </span>

          {/* 7-Color Picker */}
          <div ref={colorMenuRef} className="relative shrink-0">
            <TooltipHint
              label="Note Color Label"
              description="Assign a color bar to organize this note"
            >
              <button
                ref={colorBtnRef}
                type="button"
                onClick={() => setShowColors((v) => !v)}
                aria-label="Set note color"
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center text-xs text-slate-600 dark:text-slate-300"
              >
                <span
                  className={`w-[4px] h-[16px] rounded-[2px] ${
                    NOTE_COLORS.find((c) => c.id === (note.color || 'gray'))
                      ?.dotClass ?? 'bg-slate-400'
                  }`}
                />
              </button>
            </TooltipHint>
            <FloatingPortalMenu
              open={showColors}
              onClose={() => setShowColors(false)}
              anchorRef={colorBtnRef}
              align="left"
              width={216}
              title="Note Color"
            >
              <div className="p-2 flex items-center justify-between gap-1.5">
                {NOTE_COLORS.map((c) => {
                  const isActiveColor = (note.color || 'gray') === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      title={c.label}
                      onClick={() => {
                        onUpdateNote(note.id, { color: c.id as NoteColorId });
                        setShowColors(false);
                      }}
                      className={`w-5 h-5 rounded-full ${c.dotClass} hover:scale-110 transition-transform ${
                        isActiveColor
                          ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white dark:ring-offset-slate-900'
                          : ''
                      }`}
                    />
                  );
                })}
              </div>
            </FloatingPortalMenu>
          </div>

          <SwipeableToast
            visible={Boolean(headerToastMsg)}
            onDismiss={() => setHeaderToastMsg(null)}
            className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 truncate max-w-56"
          >
            <Check className="w-3 h-3 shrink-0" />
            <span className="truncate">{headerToastMsg}</span>
          </SwipeableToast>
        </div>

        {/* Compact Single-Row Icon-Only Action Cluster: Lock | Undo | Redo | Study Masking Tape | [Markdown/Block] | 3-dot */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {/* 1. Read-Only Lock Toggle */}
          {!isLockedHidden && (
            <TooltipHint
              label={isReadOnly ? 'Unlock Note Editing' : 'Read-Only Lock'}
              description={
                isReadOnly
                  ? 'Note is read-only — tap to enable editing'
                  : 'Prevent accidental edits while reading'
              }
            >
              <button
                type="button"
                onClick={toggleReadOnlyEdit}
                aria-label={isReadOnly ? 'Unlock editing' : 'Lock read-only'}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  isReadOnly
                    ? 'bg-amber-100/90 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 ring-1 ring-amber-300/70 dark:ring-amber-800/70'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {isReadOnly ? (
                  <Lock className="w-4 h-4" />
                ) : (
                  <Unlock className="w-4 h-4" />
                )}
              </button>
            </TooltipHint>
          )}

          {/* 2 & 3. Undo / Redo */}
          {!isLockedHidden && (
            <>
              <TooltipHint
                label="Undo"
                description="Revert last change in this note"
                shortcut="Ctrl+Z"
              >
                <button
                  type="button"
                  disabled={isReadOnly || !canUndo}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleUndo}
                  aria-label="Undo"
                  className="w-8 h-8 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-30"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
              </TooltipHint>
              <TooltipHint
                label="Redo"
                description="Re-apply undone change"
                shortcut="Ctrl+Y"
              >
                <button
                  type="button"
                  disabled={isReadOnly || !canRedo}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleRedo}
                  aria-label="Redo"
                  className="w-8 h-8 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-30"
                >
                  <Redo2 className="w-4 h-4" />
                </button>
              </TooltipHint>
            </>
          )}

          {/* 4. Study Masking Tape (Icon-Only) */}
          {!isLockedHidden && (
            <TooltipHint
              label="Study Masking Tape"
              description="Turn highlights & bold terms into tap-to-reveal study tape"
            >
              <button
                type="button"
                onClick={() => {
                  setStudyMaskActive((v) => !v);
                  setStudyRevealAll(false);
                }}
                aria-label="Toggle Study Masking Tape"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  studyMaskActive
                    ? 'bg-orange-100 dark:bg-orange-950/70 text-[#d96917] dark:text-[#f59d56] ring-1 ring-orange-300 dark:ring-orange-800'
                    : 'text-[#d96917] dark:text-[#f59d56] hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <EyeOff className="w-4 h-4" />
              </button>
            </TooltipHint>
          )}

          {/* 5. Raw Markdown / Block Edit Toggle (Icon-Only) */}
          {!isLockedHidden && (
            <TooltipHint
              label={
                editorMode === 'blocks'
                  ? 'Raw Markdown'
                  : 'Block Edit'
              }
              description={
                editorMode === 'blocks'
                  ? 'Switch to Raw Markdown source'
                  : 'Switch back to interactive Block Edit'
              }
            >
              <button
                type="button"
                onClick={() => {
                  const live = getLiveBody();
                  rawDraftRef.current = live;
                  setRawDraft(live);
                  setEditorMode((m) => (m === 'blocks' ? 'markdown' : 'blocks'));
                }}
                aria-label={
                  editorMode === 'blocks'
                    ? 'Switch to Raw Markdown'
                    : 'Switch to Block Edit'
                }
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  editorMode === 'markdown'
                    ? 'bg-indigo-100/90 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-300/70 dark:ring-indigo-800/70'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {editorMode === 'blocks' ? (
                  <FileCode2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                ) : (
                  <Blocks className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                )}
              </button>
            </TooltipHint>
          )}

          {/* Hidden file input for Attach File inside More Menu */}
          <input
            ref={attachFileInputRef}
            type="file"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                sessionFilesRef.set(f.name, f);
                onAddAttachmentMeta(note.id, f);
                if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
                  if (pdfOpenMode && pdfOpenMode !== 'ask') {
                    const res = launchExternalPdfTarget({
                      title: f.name,
                      file: f,
                      option: pdfOpenMode,
                    });
                    showBriefToast(res.message);
                  } else {
                    setPdfPromptTarget({ title: f.name, file: f });
                  }
                }
              }
              e.target.value = '';
            }}
          />

          {/* 4. Three-dot (•••) More Actions Menu */}
          <div ref={moreMenuRef} className="relative">
            <TooltipHint
              label="More Note Options (•••)"
              description="Study Masking Tape, Templates, Pin Notification, TOC, Vault & Export"
            >
              <button
                ref={moreMenuBtnRef}
                type="button"
                onClick={() => setShowMoreMenu((v) => !v)}
                aria-label="More note options"
                aria-expanded={showMoreMenu}
                className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                  showMoreMenu ||
                  studyMaskActive ||
                  note.pinned ||
                  note.favorite ||
                  note.locked ||
                  showToc ||
                  showFindBar ||
                  showHistory ||
                  showProperties
                    ? 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <MoreVertical className="w-4 h-4" />
              </button>
            </TooltipHint>

            <FloatingPortalMenu
              open={showMoreMenu}
              onClose={() => setShowMoreMenu(false)}
              anchorRef={moreMenuBtnRef}
              align="right"
              width={352}
              mobileSheet
              title="Note options"
            >
              <div className="p-2 text-xs space-y-1.5">
                {/* Created & Edited Metadata + Live Stats Header */}
                <div className="px-2.5 py-2 rounded-xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 space-y-1">
                  <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                    <div className="min-w-0">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Created
                      </div>
                      <div className="font-medium text-slate-700 dark:text-slate-200 tabular-nums truncate">
                        {formatDateTime(note.createdAt)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Edited
                      </div>
                      <div className="font-medium text-slate-700 dark:text-slate-200 tabular-nums truncate">
                        {formatDateTime(note.updatedAt)}
                      </div>
                    </div>
                  </div>
                  <div className="pt-1 border-t border-slate-200/60 dark:border-slate-700/60 space-y-0.5 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <span>
                        {wordCount} words · {activeBody.length} chars · {lineCount} lines
                        {noteSizeBreakdown ? (
                          <>
                            {' · '}
                            <strong
                              data-testid="note-info-total-size"
                              className="font-semibold text-slate-700 dark:text-slate-200"
                            >
                              {formatNoteBytes(noteSizeBreakdown.totalBytes)}
                            </strong>
                          </>
                        ) : null}
                      </span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                        {Math.max(1, Math.ceil(wordCount / 200))}m read
                      </span>
                    </div>
                    {noteSizeBreakdown && (
                      <div
                        data-testid="note-info-size-breakdown"
                        className="text-[9.5px] text-slate-400 dark:text-slate-500"
                      >
                        text {formatNoteBytes(noteSizeBreakdown.textBytes)} / images{' '}
                        {formatNoteBytes(noteSizeBreakdown.imageBytes)} / drawings{' '}
                        {formatNoteBytes(noteSizeBreakdown.drawingBytes)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Compact 2-Column Action Grid */}
                <div className="grid grid-cols-2 gap-1">
                  {onCreateNote && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        onCreateNote();
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                    >
                      <FilePlus2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="truncate font-medium">New Note</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowTemplatesModal(true);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <LayoutTemplate className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                      <span className="truncate font-medium">Templates</span>
                    </span>
                    <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                      {BUILT_IN_NOTE_TEMPLATES.length + customTemplates.length}
                    </span>
                  </button>

                  {!isReadOnly && !isLockedHidden && checklistResetCounts.checked > 0 && (
                    <button
                      type="button"
                      data-testid="menu-checklist-reset-btn"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setChecklistResetConfirmOpen(true);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <RotateCcw className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                        <span className="truncate font-medium">Start again</span>
                      </span>
                      <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                        {checklistResetCounts.checked}
                      </span>
                    </button>
                  )}

                  {onDuplicateNote && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        onDuplicateNote(note.id);
                        showBriefToast('Duplicated note');
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                      <span className="truncate font-medium">Duplicate</span>
                    </button>
                  )}

                  {!isLockedHidden && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText?.(
                          `${note.title ? `# ${note.title}\n\n` : ''}${stripLinkMarkers(activeBody)}`
                        );
                        setShowMoreMenu(false);
                        showBriefToast('Copied note text to clipboard');
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                      <span className="truncate font-medium">Copy Text</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText?.(`note://${note.id}`);
                      setShowMoreMenu(false);
                      showBriefToast('Copied internal note link');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                    <span className="truncate font-medium">Copy Link</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      setShowMoreMenu(false);
                      const res = await pinNoteToSystemNotification({
                        id: note.id,
                        title: note.title || 'Untitled Note',
                        plainPreview: plainBody,
                      });
                      showBriefToast(res.message);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Bell className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span className="truncate font-medium">Notify Pin</span>
                    </span>
                    <span className="text-[9.5px] text-slate-400 shrink-0">OS</span>
                  </button>

                  {!isLockedHidden && onScanNoteCompression && onCompressNote && (
                    <button
                      type="button"
                      data-testid="menu-compress-note-btn"
                      onClick={async () => {
                        setShowMoreMenu(false);
                        const preset: 'lossless' | 'balanced' | 'smallest' = 'balanced';
                        setNoteCompressPreset(preset);
                        setNoteCompressOpen(true);
                        const scan = await onScanNoteCompression(note.id, preset);
                        setNoteCompressScan(scan);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="truncate font-medium">Compress Note</span>
                    </button>
                  )}

                  {!isLockedHidden && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          toggleReadOnlyEdit();
                          setShowMoreMenu(false);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                          isReadOnly
                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          {isReadOnly ? (
                            <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                          )}
                          <span className="truncate font-medium">Read-Only</span>
                        </span>
                        {isReadOnly && (
                          <Check className="w-3 h-3 shrink-0 text-amber-600 dark:text-amber-400" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowFindBar((v) => !v);
                          setShowMoreMenu(false);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                          showFindBar
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <Search className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                          <span className="truncate font-medium">Find / Replace</span>
                        </span>
                        {showFindBar && <Check className="w-3 h-3 shrink-0" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowToc((v) => {
                            const next = !v;
                            if (next) setTocMinimized(false);
                            return next;
                          });
                          setShowMoreMenu(false);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                          showToc
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <ListTree className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <span className="truncate font-medium">Table of Contents</span>
                        </span>
                        {showToc ? (
                          <Check className="w-3 h-3 shrink-0" />
                        ) : (
                          tocHeadings.length > 0 && (
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">
                              {tocHeadings.length}
                            </span>
                          )
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setStudyMaskActive((v) => !v);
                          setStudyRevealAll(false);
                          setShowMoreMenu(false);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                          studyMaskActive
                            ? 'bg-orange-50 dark:bg-orange-950/40 text-[#d96917] dark:text-[#f59d56]'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <EyeOff className="w-3.5 h-3.5 shrink-0 text-[#d96917] dark:text-[#f59d56]" />
                          <span className="truncate font-medium">Study Tape</span>
                        </span>
                        <span className="inline-flex items-center gap-1 shrink-0">
                          {keyTermsCount > 0 && (
                            <span className="px-1 rounded bg-orange-100 dark:bg-orange-950/60 text-[9.5px] font-bold text-[#d96917] dark:text-[#f59d56] tabular-nums">
                              {highlightCount > 0 ? highlightCount : keyTermsCount}
                            </span>
                          )}
                          {studyMaskActive && <Check className="w-3 h-3" />}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowPopupNote((v) => !v);
                          setShowMoreMenu(false);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                          showPopupNote
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <StickyNote className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          <span className="truncate font-medium">Popup Note</span>
                        </span>
                        {showPopupNote && <Check className="w-3 h-3 shrink-0" />}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      popStarOrBadge(e.currentTarget);
                      onUpdateNote(note.id, { pinned: !note.pinned });
                      setShowMoreMenu(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 m3-spring ${
                      note.pinned
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Pin
                        className={`w-3.5 h-3.5 shrink-0 ${
                          note.pinned ? 'text-emerald-600 dark:text-emerald-400 jl-star-pop' : ''
                        }`}
                      />
                      <span className="truncate font-medium">
                        {note.pinned ? 'Pinned' : 'Pin Note'}
                      </span>
                    </span>
                    {note.pinned && <Check className="w-3 h-3 shrink-0 jl-star-pop" />}
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      popStarOrBadge(e.currentTarget);
                      onUpdateNote(note.id, { favorite: !note.favorite });
                      setShowMoreMenu(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 m3-spring ${
                      note.favorite
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Star
                        className={`w-3.5 h-3.5 shrink-0 ${
                          note.favorite ? 'text-amber-500 fill-amber-500 jl-star-pop' : ''
                        }`}
                      />
                      <span className="truncate font-medium">Favorite</span>
                    </span>
                    {note.favorite && <Check className="w-3 h-3 shrink-0 text-amber-500 jl-star-pop" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setVaultError(null);
                      setLockPromptMode(
                        note.locked && isLockedHidden ? 'unlock' : 'lock'
                      );
                      setShowMoreMenu(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                      note.locked
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      {note.locked ? (
                        <Lock className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Unlock className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate font-medium">
                        {note.locked ? 'Vaulted' : 'Vault Lock'}
                      </span>
                    </span>
                    {note.locked && <Check className="w-3 h-3 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onToggleFocusMode();
                      setShowMoreMenu(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                      focusMode
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      {focusMode ? (
                        <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate font-medium">Focus Mode</span>
                    </span>
                    {focusMode && <Check className="w-3 h-3 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowPaperStyleList((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                      showPaperStyleList || (note.paperStyle && note.paperStyle !== 'plain')
                        ? 'bg-violet-50/80 dark:bg-violet-950/35 text-violet-700 dark:text-violet-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Table2 className="w-3.5 h-3.5 shrink-0 text-violet-600 dark:text-violet-400" />
                      <span className="truncate font-medium">Paper Style</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-violet-600 dark:text-violet-400 shrink-0">
                      <span>
                        {NOTE_PAPER_STYLE_OPTIONS.find(
                          (o) => o.id === (note.paperStyle || 'plain')
                        )?.shortLabel || 'Plain'}
                      </span>
                      <ChevronDown
                        className={`w-3 h-3 transition-transform ${
                          showPaperStyleList ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>

                  {showPaperStyleList && (
                    <div className="col-span-2 p-1.5 rounded-xl bg-slate-50/95 dark:bg-slate-800/80 border border-violet-200/70 dark:border-violet-800/50 grid grid-cols-2 gap-1">
                      {NOTE_PAPER_STYLE_OPTIONS.map((opt) => {
                        const selected = (note.paperStyle || 'plain') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              onUpdateNote(note.id, { paperStyle: opt.id });
                              showBriefToast(`Paper style: ${opt.label}`);
                            }}
                            className={`px-2 py-1.5 rounded-lg text-left flex items-center justify-between gap-1.5 transition-colors ${
                              selected
                                ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-2xs ring-1 ring-violet-300/80 dark:ring-violet-700/70'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-900/60'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <PaperStyleSwatch styleId={opt.id} />
                              <span className="min-w-0">
                                <span className="block text-[11px] font-semibold leading-tight truncate">
                                  {opt.shortLabel}
                                </span>
                                <span className="block text-[9.5px] text-slate-400 dark:text-slate-500 leading-tight truncate">
                                  {opt.hint}
                                </span>
                              </span>
                            </span>
                            {selected && (
                              <Check className="w-3 h-3 shrink-0 text-violet-600 dark:text-violet-400" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ focusDimUnfocused: !focusDimUnfocused });
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                      focusDimUnfocused
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Eye className="w-3.5 h-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                      <span className="truncate font-medium">Focus Dim</span>
                    </span>
                    {focusDimUnfocused && <Check className="w-3 h-3 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowHistory((v) => !v);
                      setShowMoreMenu(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                      showHistory
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <History className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate font-medium">Revisions</span>
                    </span>
                    {showHistory ? (
                      <Check className="w-3 h-3 shrink-0" />
                    ) : (
                      (note.revisions ?? []).length > 0 && (
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {(note.revisions ?? []).length}
                        </span>
                      )
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowProperties((v) => !v);
                      setShowMoreMenu(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                      showProperties
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Info className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate font-medium">Properties</span>
                    </span>
                    {showProperties && <Check className="w-3 h-3 shrink-0" />}
                  </button>

                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAttrForm(true);
                        setShowProperties(true);
                        setShowMoreMenu(false);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 transition-colors ${
                        showAttrForm
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Tag className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate font-medium">
                          Custom fields &amp; links
                        </span>
                      </span>
                      {(note.attributes ?? []).length > 0 && (
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {(note.attributes ?? []).length}
                        </span>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      attachFileInputRef.current?.click();
                      setShowMoreMenu(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Paperclip className="w-3.5 h-3.5 shrink-0 text-rose-500" />
                    <span className="truncate font-medium">Attach PDF/File</span>
                  </button>

                  {onOpenSyncBackup && (
                    <button
                      type="button"
                      onClick={() => {
                        flushActiveEditor();
                        setShowMoreMenu(false);
                        onOpenSyncBackup();
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Cloud
                          className={`w-3.5 h-3.5 shrink-0 ${
                            syncLabel !== 'Off'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : ''
                          } ${isSyncing ? 'animate-pulse' : ''}`}
                        />
                        <span className="truncate font-medium">Sync</span>
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0 truncate max-w-12">
                        {isSyncing ? '…' : syncLabel}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      handleExportMarkdown();
                      setShowMoreMenu(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="truncate font-medium">Export .MD</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void handleExportMdz();
                      setShowMoreMenu(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Package className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="truncate font-medium">Export .MDZ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleExportHtml();
                      setShowMoreMenu(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                  >
                    <FileCode2 className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                    <span className="truncate font-medium">Export .HTML</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      flushActiveEditor();
                      void import('./FloatingPopupNote').then((m) =>
                        m.exportNoteAsShareCardPng({
                          title: note.title || 'Untitled Note',
                          plainContent: plainBody,
                          notebookName,
                          tags: note.tags,
                          updatedAt: note.updatedAt,
                          wordCount,
                          theme: shareCardTheme,
                        })
                      );
                      setShowMoreMenu(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                  >
                    <ImageIcon className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="truncate font-medium">Share PNG</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      flushActiveEditor();
                      setShowMoreMenu(false);
                      window.print();
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                    <span className="truncate font-medium">Print / PDF</span>
                  </button>
                </div>

                {/* Notebook Mover & Bin Footer */}
                <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1">
                  <button
                    type="button"
                    onClick={() => setShowMoveNotebookList((v) => !v)}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <BookOpen className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="truncate font-medium">Notebook</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 shrink-0 max-w-32">
                      <span className="truncate">{notebookName}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          showMoveNotebookList ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>

                  {showMoveNotebookList && (
                    <div className="p-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 space-y-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                        Primary Notebook
                      </div>
                      <div className="max-h-32 overflow-y-auto grid grid-cols-2 gap-1">
                        {notebooks.map((nb) => {
                          const selected = resolvedNoteNotebook?.id === nb.id;
                          return (
                            <button
                              key={nb.id}
                              type="button"
                              onClick={() => {
                                const cleanedClones = (note.clonedNotebookIds || []).filter(
                                  (cid) => cid !== nb.id
                                );
                                onUpdateNote(note.id, {
                                  notebookId: nb.id,
                                  clonedNotebookIds: cleanedClones,
                                });
                              }}
                              className={`px-2 py-1.5 rounded-lg text-left flex items-center justify-between gap-1.5 text-[11px] ${
                                selected
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-semibold'
                                  : 'text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                              }`}
                            >
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <NotebookCoverArt
                                  notebook={nb}
                                  size="xs"
                                  className="shadow-2xs"
                                />
                                <span className="truncate">{nb.name}</span>
                              </span>
                              {selected && <Check className="w-3 h-3 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>

                      {notebooks.length > 1 && (
                        <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-500 dark:text-indigo-400 px-1 flex items-center justify-between">
                            <span>Clone in Other Notebooks</span>
                            <span className="text-[9.5px] font-normal text-slate-400">
                              Live instance
                            </span>
                          </div>
                          <div className="max-h-28 overflow-y-auto grid grid-cols-2 gap-1">
                            {notebooks
                              .filter((nb) => nb.id !== resolvedNoteNotebook?.id)
                              .map((nb) => {
                                const isCloned = (
                                  note.clonedNotebookIds || []
                                ).includes(nb.id);
                                return (
                                  <button
                                    key={`clone_${nb.id}`}
                                    type="button"
                                    onClick={() => {
                                      const cur = note.clonedNotebookIds || [];
                                      const next = isCloned
                                        ? cur.filter((id) => id !== nb.id)
                                        : [...cur, nb.id];
                                      onUpdateNote(note.id, {
                                        clonedNotebookIds: next,
                                      });
                                    }}
                                    className={`px-2 py-1 rounded-lg text-left flex items-center justify-between gap-1.5 text-[11px] border ${
                                      isCloned
                                        ? 'border-indigo-300 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-semibold'
                                        : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                                    }`}
                                  >
                                    <span className="truncate">{nb.name}</span>
                                    {isCloned && (
                                      <Check className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                    )}
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      onSoftDeleteNote(note.id);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-medium">Move to 30-day Bin</span>
                  </button>
                </div>
              </div>
            </FloatingPortalMenu>
          </div>
        </div>
    </>
  );

  return (
    <div className="flex-1 flex flex-col h-full bg-white dark:bg-slate-900 jl-surface min-w-0 relative">
      {useDesktopHeaderPortal && desktopHeaderPortalEl ? (
        createPortal(
          <div className="flex-1 flex items-center justify-between gap-2 min-w-0">
            {editorActionBarContent}
          </div>,
          desktopHeaderPortalEl
        )
      ) : (
        <div
          className={`px-3 sm:px-5 py-1.5 pl-[max(0.75rem,var(--jl-safe-left))] pr-[max(0.75rem,var(--jl-safe-right))] ${
            focusMode ? 'pt-[max(0.375rem,var(--jl-safe-top))]' : ''
          } border-b border-slate-200 dark:border-slate-800 jl-border flex items-center justify-between gap-1.5 flex-nowrap`}
        >
          {editorActionBarContent}
        </div>
      )}

      {/* Full Formatting Toolbar — hidden when note is locked in Read-Only mode so the Read-Only strip sits directly in its place */}
      {!isLockedHidden && !isReadOnly && (
        <div
          ref={toolbarWrapperRef}
          className="relative border-b border-slate-200/80 dark:border-slate-800 jl-border bg-slate-50/70 dark:bg-slate-900/60 jl-surface-secondary"
        >
          <div
            ref={toolbarScrollRef}
            className="px-3 sm:px-5 py-1 pl-[max(0.75rem,var(--jl-safe-left))] pr-[max(0.75rem,var(--jl-safe-right))] flex items-center justify-between gap-2 overflow-x-auto overscroll-x-contain"
          >
            <div className="flex items-center gap-0.5 shrink-0">
              {/* SS1 Fix: Compact Icon-Only "+" Insert Block Button (no wide "+ Insert ▾" box) */}
              <TooltipHint
                label="Insert Block"
                description="Add Mind Map, Expense, Sketchpad, Table, Voice, Math…"
                shortcut="/"
              >
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={(e) =>
                    toggleToolbarMenu('insert', e.currentTarget, 340)
                  }
                  aria-label="Insert block"
                  className={`w-7 h-7 rounded-md border inline-flex items-center justify-center transition-colors disabled:opacity-40 ${
                    activeToolbarMenu?.kind === 'insert'
                      ? 'border-emerald-500 bg-emerald-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </TooltipHint>

              {/* Headings Dropdown Trigger */}
              <TooltipHint
                label="Headings"
                description="H1–H6 section headings & collapsible toggle headings"
              >
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={(e) =>
                    toggleToolbarMenu('heading', e.currentTarget, 224)
                  }
                  aria-label="Headings"
                  className={`h-7 px-1.5 rounded-md border text-xs font-semibold inline-flex items-center gap-0.5 transition-colors disabled:opacity-40 whitespace-nowrap ${
                    activeToolbarMenu?.kind === 'heading'
                      ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Heading
                    className="w-3.5 h-3.5"
                    style={{ color: HEADING_LEVEL_COLORS[1] }}
                  />
                  <ChevronDown className="w-2.5 h-2.5 text-slate-400" />
                </button>
              </TooltipHint>

              <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

              {/* SS1 Fix: Super-Compact Font Family Trigger (tight width, no 72px box) */}
              <TooltipHint
                label={`Font: ${
                  FONT_FAMILY_OPTIONS.find((f) => f.id === editorFontFamily)
                    ?.fullLabel ?? 'DM Sans'
                }`}
                description="Switch note typography (Sans, Jakarta, Serif, Mono)"
              >
                <button
                  type="button"
                  onClick={(e) =>
                    toggleToolbarMenu('fontFamily', e.currentTarget, 176)
                  }
                  aria-label="Select font family"
                  className={`h-7 px-1.5 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-0.5 transition-colors shrink-0 ${
                    activeToolbarMenu?.kind === 'fontFamily'
                      ? 'border-violet-400 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span
                    className="leading-none"
                    style={{
                      fontFamily: FONT_FAMILY_OPTIONS.find(
                        (f) => f.id === editorFontFamily
                      )?.cssFamily,
                    }}
                  >
                    {editorFontFamily === 'display'
                      ? 'Jkt'
                      : FONT_FAMILY_OPTIONS.find((f) => f.id === editorFontFamily)
                          ?.shortLabel ?? 'Sans'}
                  </span>
                  <ChevronDown className="w-2.5 h-2.5 shrink-0 opacity-70" />
                </button>
              </TooltipHint>

              {/* Font Size Stepper (- / size ▾ / +) */}
              <TooltipHint
                label={`Text Size (${activeToolbarFontSize}px)`}
                description="Resize selected text or next typed words"
              >
                <div className="inline-flex items-center h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shrink-0">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleAdjustFontSize(-1)}
                    disabled={isReadOnly || activeToolbarFontSize <= 6}
                    aria-label="Decrease font size"
                    className="w-5 h-full hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 flex items-center justify-center text-xs font-bold disabled:opacity-35"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (rawTextareaRef.current) {
                        savedRawSelectionRef.current = {
                          start: rawTextareaRef.current.selectionStart ?? 0,
                          end: rawTextareaRef.current.selectionEnd ?? 0,
                        };
                      }
                    }}
                    disabled={isReadOnly}
                    onClick={(e) => {
                      setCustomFontSizeDraft(String(activeToolbarFontSize));
                      toggleToolbarMenu('fontSize', e.currentTarget, 160);
                    }}
                    aria-label="Choose or type custom font size"
                    className={`h-full px-1 inline-flex items-center gap-0.5 text-[10.5px] font-semibold tabular-nums transition-colors disabled:opacity-40 ${
                      activeToolbarMenu?.kind === 'fontSize'
                        ? 'bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300'
                        : 'text-teal-700 dark:text-teal-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{activeToolbarFontSize}</span>
                    <ChevronDown className="w-2.5 h-2.5 opacity-70" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleAdjustFontSize(1)}
                    disabled={isReadOnly || activeToolbarFontSize >= 120}
                    aria-label="Increase font size"
                    className="w-5 h-full hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xs font-bold disabled:opacity-35"
                  >
                    +
                  </button>
                </div>
              </TooltipHint>

              <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

              {/* Colored Inline Formatting Controls (B I U S Sup Sub) */}
              {[
                {
                  kind: 'bold' as InlineMarkKind,
                  icon: Bold,
                  label: 'Bold',
                  desc: 'Make selected text bold',
                  shortcut: 'Ctrl+B',
                  prefix: '**',
                  suffix: '**',
                  placeholder: 'bold text',
                  color: '#2563eb',
                },
                {
                  kind: 'italic' as InlineMarkKind,
                  icon: Italic,
                  label: 'Italic',
                  desc: 'Italicize selected text',
                  shortcut: 'Ctrl+I',
                  prefix: '*',
                  suffix: '*',
                  placeholder: 'italic text',
                  color: '#7c3aed',
                },
                {
                  kind: 'underline' as InlineMarkKind,
                  icon: Underline,
                  label: 'Underline',
                  desc: 'Underline selected text',
                  shortcut: 'Ctrl+U',
                  prefix: '<u>',
                  suffix: '</u>',
                  placeholder: 'underlined',
                  color: '#0891b2',
                },
                {
                  kind: 'strike' as InlineMarkKind,
                  icon: Strikethrough,
                  label: 'Strikethrough',
                  desc: 'Cross out selected text',
                  prefix: '~~',
                  suffix: '~~',
                  placeholder: 'strikethrough',
                  color: '#e11d48',
                },
                {
                  kind: 'superscript' as InlineMarkKind,
                  icon: Superscript,
                  label: 'Superscript',
                  desc: 'Raise text above baseline (x²)',
                  shortcut: 'Ctrl+.',
                  prefix: '<sup>',
                  suffix: '</sup>',
                  placeholder: 'sup',
                  color: '#0d9488',
                },
                {
                  kind: 'subscript' as InlineMarkKind,
                  icon: Subscript,
                  label: 'Subscript',
                  desc: 'Lower text below baseline (H₂O)',
                  shortcut: 'Ctrl+,',
                  prefix: '<sub>',
                  suffix: '</sub>',
                  placeholder: 'sub',
                  color: '#0284c7',
                },
              ].map((fmt) => {
                const Icon = fmt.icon;
                const isMarkActive = Boolean(activeSelectionMarks[fmt.kind]);
                return (
                  <TooltipHint
                    key={fmt.label}
                    label={fmt.label}
                    description={fmt.desc}
                    shortcut={fmt.shortcut}
                  >
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() =>
                        applyInlineFormat(
                          fmt.kind,
                          fmt.prefix,
                          fmt.suffix,
                          fmt.placeholder
                        )
                      }
                      aria-label={fmt.label}
                      aria-pressed={isMarkActive}
                      className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors disabled:opacity-35 ${
                        isMarkActive
                          ? 'bg-slate-200/90 dark:bg-slate-700/90 ring-1 ring-slate-300 dark:ring-slate-600'
                          : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" style={{ color: fmt.color }} />
                    </button>
                  </TooltipHint>
                );
              })}

              {/* Split Font Color Button */}
              {(() => {
                const shownTextColor =
                  activeSelectionColors.textColor ?? lastTextColor;
                const opt = getEditorColorOption(shownTextColor);
                const swatch = opt?.textSwatch ?? null;
                const hasActive = activeSelectionColors.textColor !== null;
                return (
                  <TooltipHint
                    label={`Text Color (${opt?.label ?? 'Default'})`}
                    description="Tap A to apply color, or ▾ to pick palette"
                    shortcut="Alt+1–9"
                  >
                    <div className="inline-flex items-center h-7 rounded-md shrink-0">
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleApplyTextColor(lastTextColor)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          toggleToolbarMenu('textColor', e.currentTarget, 224);
                        }}
                        aria-label="Apply text color"
                        className={`w-6 h-7 rounded-l-md flex flex-col items-center justify-center gap-[1px] transition-colors disabled:opacity-35 ${
                          hasActive
                            ? 'bg-slate-200/80 dark:bg-slate-800'
                            : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span
                          className={`text-[12.5px] font-extrabold leading-none ${
                            swatch ? '' : 'text-slate-900 dark:text-slate-100'
                          }`}
                          style={swatch ? { color: swatch } : undefined}
                        >
                          A
                        </span>
                        <span
                          className={`w-3.5 h-[2.5px] rounded-full ${
                            swatch ? '' : 'bg-slate-900 dark:bg-slate-100'
                          }`}
                          style={swatch ? { backgroundColor: swatch } : undefined}
                        />
                      </button>
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) =>
                          toggleToolbarMenu('textColor', e.currentTarget, 224)
                        }
                        aria-label="Text color palette"
                        aria-expanded={activeToolbarMenu?.kind === 'textColor'}
                        className={`w-3.5 h-7 rounded-r-md flex items-center justify-center transition-colors disabled:opacity-35 ${
                          activeToolbarMenu?.kind === 'textColor'
                            ? 'bg-slate-200/95 dark:bg-slate-700 text-[#f27f29]'
                            : 'text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200'
                        }`}
                      >
                        <ChevronDown className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </TooltipHint>
                );
              })()}

              {/* Split Highlight Button */}
              {(() => {
                const shownBgColor =
                  activeSelectionColors.highlightColor ?? lastHighlightColor;
                const opt = getEditorColorOption(shownBgColor);
                const barColor = opt?.highlightSwatch ?? null;
                const iconColor = opt?.textSwatch ?? null;
                const hasActive = activeSelectionColors.highlightColor !== null;
                return (
                  <TooltipHint
                    label={`Highlight (${opt?.label ?? 'None'})`}
                    description="Marker highlight (also used by Study Masking Tape)"
                    shortcut="⇧Alt+1–9"
                  >
                    <div className="inline-flex items-center h-7 rounded-md shrink-0">
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleApplyHighlightColor(lastHighlightColor)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          toggleToolbarMenu('highlightColor', e.currentTarget, 224);
                        }}
                        aria-label="Apply highlight color"
                        className={`w-6 h-7 rounded-l-md flex flex-col items-center justify-center gap-[1.5px] transition-colors disabled:opacity-35 ${
                          hasActive
                            ? 'bg-slate-200/80 dark:bg-slate-800'
                            : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Highlighter
                          className={`w-3.5 h-3.5 ${
                            iconColor ? '' : 'text-slate-600 dark:text-slate-300'
                          }`}
                          style={iconColor ? { color: iconColor } : undefined}
                        />
                        <span
                          className={`w-3.5 h-[3.5px] rounded-full ${
                            barColor
                              ? 'border'
                              : 'bg-transparent border border-slate-400/80 dark:border-slate-500'
                          }`}
                          style={
                            barColor && iconColor
                              ? {
                                  backgroundColor: barColor,
                                  borderColor: iconColor,
                                }
                              : undefined
                          }
                        />
                      </button>
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) =>
                          toggleToolbarMenu('highlightColor', e.currentTarget, 224)
                        }
                        aria-label="Highlight color palette"
                        aria-expanded={activeToolbarMenu?.kind === 'highlightColor'}
                        className={`w-3.5 h-7 rounded-r-md flex items-center justify-center transition-colors disabled:opacity-35 ${
                          activeToolbarMenu?.kind === 'highlightColor'
                            ? 'bg-slate-200/95 dark:bg-slate-700 text-[#f27f29]'
                            : 'text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200'
                        }`}
                      >
                        <ChevronDown className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </TooltipHint>
                );
              })()}

              {/* Clear Inline Formatting */}
              <TooltipHint
                label="Clear Formatting"
                description="Strip bold, colors, and inline styles from selection"
              >
                <button
                  type="button"
                  disabled={isReadOnly}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleClearInlineFormatting}
                  aria-label="Clear inline formatting"
                  className="w-7 h-7 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-35"
                >
                  <Eraser className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                </button>
              </TooltipHint>

              {/* Inline Code ({ } Icon without border, Dark Red Global Reference) */}
              <TooltipHint
                label={activeSelectionMarks.code ? 'Exit Inline Code' : 'Inline Code'}
                description="Toggle dark-red monospace code pill (ArrowRight, Esc, or ` to step out)"
                shortcut="Ctrl+E / Ctrl+⇧+C"
              >
                <button
                  type="button"
                  disabled={isReadOnly}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    applyInlineFormat('code', '`', '`', 'code')
                  }
                  aria-label="Inline Code"
                  aria-pressed={Boolean(activeSelectionMarks.code)}
                  className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors disabled:opacity-35 ${
                    activeSelectionMarks.code
                      ? 'bg-[#991b1b]/15 dark:bg-[#991b1b]/40 text-[#991b1b] dark:text-[#fca5a5]'
                      : 'text-[#991b1b] dark:text-[#f87171] hover:bg-[#991b1b]/10 dark:hover:bg-[#991b1b]/25'
                  }`}
                >
                  <svg
                    viewBox="0 0 18 18"
                    fill="none"
                    aria-hidden="true"
                    className="w-3.5 h-3.5"
                  >
                    <path
                      d="M6.5 3.25C5.2 3.25 4.6 3.85 4.6 5.05V7.15C4.6 8.15 3.85 9 2.75 9C3.85 9 4.6 9.85 4.6 10.85V12.95C4.6 14.15 5.2 14.75 6.5 14.75M11.5 3.25C12.8 3.25 13.4 3.85 13.4 5.05V7.15C13.4 8.15 14.15 9 15.25 9C14.15 9 13.4 9.85 13.4 10.85V12.95C13.4 14.15 12.8 14.75 11.5 14.75"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              </TooltipHint>

              {/* Inline KaTeX Math Equation ($...$) */}
              <TooltipHint
                label="Inline Equation"
                description="Insert or edit a LaTeX math formula inline ($...$)"
                shortcut="Ctrl+⇧+E"
              >
                <button
                  type="button"
                  disabled={isReadOnly}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleInlineMathTrigger}
                  aria-label="Inline Equation"
                  className="w-7 h-7 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 text-violet-600 dark:text-violet-400 flex items-center justify-center transition-colors disabled:opacity-35"
                >
                  <InlineMathIcon className="w-3.5 h-3.5" />
                </button>
              </TooltipHint>

              {/* Link & Link-to-Note Button (Ctrl+K) */}
              <TooltipHint
                label="Insert Link / Link Note"
                description="Link to a web URL or connect another note"
                shortcut="Ctrl+K"
              >
                <button
                  ref={linkTriggerRef}
                  type="button"
                  disabled={isReadOnly}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    if (activeToolbarMenu?.kind === 'link') {
                      setActiveToolbarMenu(null);
                    } else {
                      openLinkPopover(e.currentTarget);
                    }
                  }}
                  aria-label="Insert Link or Link to Note"
                  aria-expanded={activeToolbarMenu?.kind === 'link'}
                  className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors disabled:opacity-35 ${
                    activeToolbarMenu?.kind === 'link'
                      ? 'bg-slate-200/95 dark:bg-slate-700 text-indigo-600 dark:text-indigo-400'
                      : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" style={{ color: '#4f46e5' }} />
                </button>
              </TooltipHint>

              {/* Date & Time Quick Stamp */}
              <TooltipHint
                label="Insert Date & Time"
                description="Stamp current date, time, or ISO timestamp"
              >
                <button
                  type="button"
                  disabled={isReadOnly}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) =>
                    toggleToolbarMenu('dateTime', e.currentTarget, 220)
                  }
                  aria-label="Insert Date or Time"
                  className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors disabled:opacity-35 ${
                    activeToolbarMenu?.kind === 'dateTime'
                      ? 'bg-slate-200/95 dark:bg-slate-700 text-amber-600'
                      : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                </button>
              </TooltipHint>

              <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

              {/* Colored Text Alignment */}
              {(
                [
                  { id: 'left', icon: AlignLeft, label: 'Align Left', desc: 'Left-align note text' },
                  { id: 'center', icon: AlignCenter, label: 'Align Center', desc: 'Center-align note text' },
                  { id: 'right', icon: AlignRight, label: 'Align Right', desc: 'Right-align note text' },
                ] as const
              ).map((al) => {
                const Icon = al.icon;
                const active = editorTextAlign === al.id;
                return (
                  <TooltipHint
                    key={al.id}
                    label={al.label}
                    description={al.desc}
                  >
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ editorTextAlign: al.id })}
                      aria-label={al.label}
                      className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
                        active
                          ? 'bg-sky-100 dark:bg-sky-950/60 ring-1 ring-sky-300 dark:ring-sky-800'
                          : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon
                        className="w-3.5 h-3.5"
                        style={{ color: active ? '#0284c7' : '#0ea5e9' }}
                      />
                    </button>
                  </TooltipHint>
                );
              })}

              <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

              {/* Quick Block Icons */}
              <TooltipHint
                label="Checklist"
                description="Insert interactive to-do checkbox item"
              >
                <button
                  type="button"
                  disabled={isReadOnly}
                  aria-label="Checklist"
                  onClick={() => triggerInsertBlock('todo')}
                  className="w-7 h-7 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-35"
                >
                  <CheckSquare className="w-3.5 h-3.5" style={{ color: '#059669' }} />
                </button>
              </TooltipHint>

              {/* Compact Split Button: Numbered List + Marker Style Dropdown */}
              <TooltipHint
                label="Numbered List"
                description="Ordered list (1., A., a., I., i., α.)"
              >
                <div className="inline-flex items-center h-7 rounded-md shrink-0">
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onMouseDown={(e) => e.preventDefault()}
                    aria-label="Numbered List"
                    onClick={() =>
                      triggerInsertBlock('numbered', activeNumberedStyle)
                    }
                    className="w-6 h-7 rounded-l-md hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-35"
                  >
                    <ListOrdered
                      className="w-3.5 h-3.5"
                      style={{ color: '#0d9488' }}
                    />
                  </button>
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) =>
                      toggleToolbarMenu('numberedStyle', e.currentTarget, 248)
                    }
                    aria-label="Numbered list style options"
                    aria-expanded={activeToolbarMenu?.kind === 'numberedStyle'}
                    className={`w-3.5 h-7 rounded-r-md flex items-center justify-center transition-colors disabled:opacity-35 ${
                      activeToolbarMenu?.kind === 'numberedStyle'
                        ? 'bg-slate-200/95 dark:bg-slate-700 text-[#f27f29]'
                        : 'text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200'
                    }`}
                  >
                    <ChevronDown className="w-2.5 h-2.5" />
                  </button>
                </div>
              </TooltipHint>

              {/* Compact Split Button: Bullet List + Pointer Style Dropdown */}
              <TooltipHint
                label="Bullet List"
                description="Unordered list (•, ◦, ▪, ◆, ▸, –)"
              >
                <div className="inline-flex items-center h-7 rounded-md shrink-0">
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onMouseDown={(e) => e.preventDefault()}
                    aria-label="Bullet List"
                    onClick={() =>
                      triggerInsertBlock('bullet', activeBulletStyle)
                    }
                    className="w-6 h-7 rounded-l-md hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-35"
                  >
                    <List className="w-3.5 h-3.5" style={{ color: '#10b981' }} />
                  </button>
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) =>
                      toggleToolbarMenu('bulletStyle', e.currentTarget, 232)
                    }
                    aria-label="Bullet pointer style options"
                    aria-expanded={activeToolbarMenu?.kind === 'bulletStyle'}
                    className={`w-3.5 h-7 rounded-r-md flex items-center justify-center transition-colors disabled:opacity-35 ${
                      activeToolbarMenu?.kind === 'bulletStyle'
                        ? 'bg-slate-200/95 dark:bg-slate-700 text-[#f27f29]'
                        : 'text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200'
                    }`}
                  >
                    <ChevronDown className="w-2.5 h-2.5" />
                  </button>
                </div>
              </TooltipHint>

              {/* All-in-One Visual Studio Split Dropdown */}
              {(() => {
                const activeMeta =
                  UNIFIED_STUDIO_STARTERS.find((s) => s.id === activeVisualStarter) ??
                  UNIFIED_STUDIO_STARTERS[0];
                const ActiveIcon = activeMeta.icon;
                return (
                  <TooltipHint
                    label={`Jeevan Draw · ${activeMeta.label}`}
                    description="Insert Jeevan Draw (/draw or /mindmap): Whiteboard, Paint & Krita brushes, Miro Cards, Stickies, Mind Map, Charts, Flowcharts & Network Lab"
                  >
                    <div className="inline-flex items-center">
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onMouseDown={(e) => e.preventDefault()}
                        aria-label={`Insert Jeevan Draw (${activeMeta.label})`}
                        onClick={() => triggerInsertVisualStudio(activeMeta.id)}
                        className="w-6 h-7 rounded-l-md hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-35"
                      >
                        <ActiveIcon
                          className="w-3.5 h-3.5"
                          style={{ color: activeMeta.color }}
                        />
                      </button>
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) =>
                          toggleToolbarMenu('drawStudio', e.currentTarget, 320)
                        }
                        aria-label="Jeevan Draw starter options"
                        aria-expanded={activeToolbarMenu?.kind === 'drawStudio'}
                        className={`w-3.5 h-7 rounded-r-md flex items-center justify-center transition-colors disabled:opacity-35 ${
                          activeToolbarMenu?.kind === 'drawStudio'
                            ? 'bg-slate-200/95 dark:bg-slate-700 text-[#f27f29]'
                            : 'text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200'
                        }`}
                      >
                        <ChevronDown className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </TooltipHint>
                );
              })()}

              {[
                {
                  icon: Mic,
                  label: 'Voice Memo',
                  desc: 'Record audio note with live waveform',
                  type: 'voice' as BlockType,
                  color: '#e11d48',
                },
                {
                  icon: Video,
                  label: 'Embed Video',
                  desc: 'YouTube, Vimeo, Loom, or MP4 player',
                  type: 'video' as BlockType,
                  color: '#e11d48',
                },
                {
                  icon: Sigma,
                  label: 'Math Equation',
                  desc: 'LaTeX scientific formula block ($$)',
                  type: 'math' as BlockType,
                  color: '#0284c7',
                },
                {
                  icon: Columns2,
                  label: 'Multi-Column Layout',
                  desc: '2 to 5 side-by-side columns',
                  type: 'columns' as BlockType,
                  color: '#4f46e5',
                },
                {
                  icon: Lightbulb,
                  label: 'Callout Box',
                  desc: 'Highlighted tip, info, or warning box',
                  type: 'callout' as BlockType,
                  color: '#d97706',
                },
                {
                  icon: CodeBlockIcon,
                  label: 'Code Block',
                  desc: 'Syntax-highlighted code block (```)',
                  shortcut: 'Ctrl+Alt+⇧+C',
                  type: 'code' as BlockType,
                  color: '#0f766e',
                },
                {
                  icon: Table2,
                  label: 'Table',
                  desc: 'Structured editable grid',
                  type: 'table' as BlockType,
                  color: '#0d9488',
                },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <TooltipHint
                    key={tool.type}
                    label={tool.label}
                    description={tool.desc}
                    shortcut={tool.shortcut}
                  >
                    <button
                      type="button"
                      disabled={isReadOnly}
                      aria-label={tool.label}
                      onClick={() => triggerInsertBlock(tool.type)}
                      className="w-7 h-7 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-35"
                    >
                      <Icon className="w-3.5 h-3.5" style={{ color: tool.color }} />
                    </button>
                  </TooltipHint>
                );
              })}

              {/* SS2 Fix: Icon-Only Expense Checklist Button */}
              <TooltipHint
                label="Expense Checklist"
                description="Track items with live settled ₹ / $ / € totals"
              >
                <button
                  type="button"
                  disabled={isReadOnly}
                  aria-label="Insert Expense Checklist"
                  onClick={() => triggerInsertBlock('expense')}
                  className="w-7 h-7 rounded-md border border-blue-200/80 dark:border-blue-900/70 bg-blue-50/75 dark:bg-blue-950/35 hover:bg-blue-100 dark:hover:bg-blue-950/55 inline-flex items-center justify-center disabled:opacity-40 transition-colors"
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path
                      d="M21 11v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2"
                      stroke="#2563eb"
                    />
                    <path d="M13 6.5H8l2.5 2.5L8 11.5h5" stroke="#dc2626" />
                    <path d="m6.5 15 3.5 3.5 13.5-13" stroke="#2563eb" />
                  </svg>
                </button>
              </TooltipHint>
            </div>
          </div>

          {/* Floating + Insert Block 2-Column Popover */}
          <FloatingPortalMenu
            open={activeToolbarMenu?.kind === 'insert' && !isReadOnly}
            onClose={() => setActiveToolbarMenu(null)}
            anchorRef={activeToolbarAnchorRef}
            align="left"
            width={360}
            mobileSheet
            title="Insert block"
          >
            <div className="p-2 space-y-2.5">
              {INSERT_BLOCK_GROUPS.map((group) => (
                <div key={group.label} className="space-y-1">
                  <div className="px-1.5 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {group.label}
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={`${item.type}_${item.canvasVisualMode || ''}_${item.studioStarter || ''}`}
                          type="button"
                          onClick={() =>
                            triggerInsertBlock(
                              item.type,
                              undefined,
                              item.canvasVisualMode,
                              item.studioStarter
                            )
                          }
                          className="w-full px-2 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-left transition-colors"
                        >
                          <span
                            className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-[10px] font-bold"
                            style={{ color: item.color }}
                          >
                            {item.badge ? (
                              item.badge
                            ) : (
                              <Icon className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="text-[11.5px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {item.label}
                            </div>
                            <div className="text-[9.5px] text-slate-400 truncate">
                              {item.hint}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </FloatingPortalMenu>

          {/* Floating Date & Time Quick Insert Popover */}
          <FloatingPortalMenu
            open={activeToolbarMenu?.kind === 'dateTime' && !isReadOnly}
            onClose={() => setActiveToolbarMenu(null)}
            anchorRef={activeToolbarAnchorRef}
            align="left"
            width={224}
          >
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="p-1.5 space-y-0.5 text-xs"
            >
              <div className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Insert Date / Time
              </div>
              {(() => {
                const now = new Date();
                const formats = [
                  {
                    label: 'Full Date',
                    value: formatDateWithWeekday(now),
                  },
                  {
                    label: 'Date & Time',
                    value: formatDateTime(now),
                  },
                  {
                    label: 'Date (DD-MM-YYYY)',
                    value: formatDate(now),
                  },
                  {
                    label: 'Time Only',
                    value: formatTime(now),
                  },
                ];
                return formats.map((f) => (
                  <button
                    key={f.label}
                    type="button"
                    onClick={() => handleInsertDateTimeText(f.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-left"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                      {f.value}
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {f.label}
                    </span>
                  </button>
                ));
              })()}
            </div>
          </FloatingPortalMenu>

          {/* Floating Headings Dropdown Popover */}
          <FloatingPortalMenu
            open={activeToolbarMenu?.kind === 'heading' && !isReadOnly}
            onClose={() => setActiveToolbarMenu(null)}
            anchorRef={activeToolbarAnchorRef}
            align="left"
            width={224}
          >
            <div className="p-1.5 space-y-0.5">
              <button
                type="button"
                onClick={() => triggerInsertBlock('paragraph')}
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between text-xs text-slate-700 dark:text-slate-200"
              >
                <span className="font-medium">Paragraph</span>
                <span className="text-[10px] text-slate-400">Body</span>
              </button>
              {([1, 2, 3, 4, 5, 6] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => triggerInsertBlock(`h${lvl}` as BlockType)}
                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between text-left"
                >
                  <span
                    className="font-bold truncate"
                    style={{
                      color: HEADING_LEVEL_COLORS[lvl],
                      fontSize: `${Math.max(11, 17 - lvl)}px`,
                    }}
                  >
                    Heading {lvl}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {'#'.repeat(lvl)}
                  </span>
                </button>
              ))}
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              {([1, 2, 3] as const).map((lvl) => (
                <button
                  key={`th${lvl}`}
                  type="button"
                  onClick={() =>
                    triggerInsertBlock(`toggle_h${lvl}` as BlockType)
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between text-xs"
                >
                  <span
                    className="font-semibold"
                    style={{ color: HEADING_LEVEL_COLORS[lvl] }}
                  >
                    ▸ Toggle H{lvl}
                  </span>
                  <span className="text-[10px] text-slate-400">Collapse</span>
                </button>
              ))}
            </div>
          </FloatingPortalMenu>

          {/* Floating Compact Font Family Popover */}
          <FloatingPortalMenu
            open={activeToolbarMenu?.kind === 'fontFamily'}
            onClose={() => setActiveToolbarMenu(null)}
            anchorRef={activeToolbarAnchorRef}
            align="left"
            width={184}
          >
            <div className="p-1.5 space-y-0.5">
              <div className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Font Family
              </div>
              {FONT_FAMILY_OPTIONS.map((font) => {
                const active = editorFontFamily === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ editorFontFamily: font.id });
                      setActiveToolbarMenu(null);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-xs transition-colors ${
                      active
                        ? 'bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span style={{ fontFamily: font.cssFamily }}>
                      {font.fullLabel}
                    </span>
                    {active && <span className="text-[11px]">✓</span>}
                  </button>
                );
              })}
            </div>
          </FloatingPortalMenu>

          {/* Floating Compact 3-Column Font Size Grid + Custom Typed Size Popover */}
          <FloatingPortalMenu
            open={activeToolbarMenu?.kind === 'fontSize' && !isReadOnly}
            onClose={() => setActiveToolbarMenu(null)}
            anchorRef={activeToolbarAnchorRef}
            align="left"
            width={176}
          >
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="p-2 space-y-1.5"
            >
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Text Size
                </span>
                <span className="text-[10px] font-semibold tabular-nums text-teal-600 dark:text-teal-400">
                  {activeToolbarFontSize}px
                </span>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number(customFontSizeDraft.trim());
                  if (Number.isFinite(parsed) && parsed > 0) {
                    handleApplySelectionFontSize(parsed);
                    setActiveToolbarMenu(null);
                  }
                }}
                className="flex items-center gap-1"
              >
                <div className="relative flex-1 min-w-0">
                  <input
                    type="number"
                    min={6}
                    max={120}
                    step={1}
                    value={customFontSizeDraft}
                    onMouseDown={(e) => e.stopPropagation()}
                    onChange={(e) => setCustomFontSizeDraft(e.target.value)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Escape') {
                        setActiveToolbarMenu(null);
                      }
                    }}
                    placeholder="Custom"
                    aria-label="Custom font size in pixels"
                    className="w-full h-7 pl-2 pr-6 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/90 text-[11px] font-semibold tabular-nums text-slate-800 dark:text-slate-100 focus:outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500/30"
                  />
                  <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] font-semibold text-slate-400">
                    px
                  </span>
                </div>
                <button
                  type="submit"
                  onMouseDown={(e) => e.preventDefault()}
                  title="Apply custom font size (6–120px)"
                  className="h-7 px-2 rounded-md bg-teal-600 hover:bg-teal-700 text-white text-[10px] font-semibold shrink-0 transition-colors"
                >
                  Set
                </button>
              </form>
              <div className="grid grid-cols-3 gap-1 pt-0.5">
                {FONT_SIZE_PRESETS.map((size) => {
                  const active = activeToolbarFontSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        handleApplySelectionFontSize(size);
                        setActiveToolbarMenu(null);
                      }}
                      className={`h-7 rounded-md text-[11px] font-semibold tabular-nums transition-colors ${
                        active
                          ? 'bg-teal-600 text-white shadow-2xs'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-teal-50 dark:hover:bg-teal-950/40 hover:text-teal-700 dark:hover:text-teal-300'
                      }`}
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const nextBase = Math.min(
                    32,
                    Math.max(10, Math.round(activeToolbarFontSizeRef.current))
                  );
                  onUpdateSettings({ editorFontSize: nextBase });
                  handleApplySelectionFontSize(nextBase);
                  setActiveToolbarMenu(null);
                }}
                className="w-full h-6 mt-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-300 transition-colors"
              >
                Set Default ({Math.min(32, Math.max(10, activeToolbarFontSize))}px)
              </button>
            </div>
          </FloatingPortalMenu>

          {/* Floating Font Color Picker Popover */}
          <FloatingPortalMenu
            open={activeToolbarMenu?.kind === 'textColor' && !isReadOnly}
            onClose={() => setActiveToolbarMenu(null)}
            anchorRef={activeToolbarAnchorRef}
            align="left"
            width={224}
          >
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Text Color
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  Alt+1–9 · X
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {/* Default / Remove Text Color */}
                <button
                  type="button"
                  title="Default text color (Alt+X)"
                  aria-label="Default text color"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    handleApplyTextColor(null);
                    setActiveToolbarMenu(null);
                  }}
                  className={`h-8 rounded-lg border flex items-center justify-center text-xs font-bold m3-spring ${
                    activeSelectionColors.textColor === null
                      ? 'border-slate-400 dark:border-slate-500 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 ring-1 ring-slate-400/50'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="relative leading-none">
                    A
                    <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-3.5 h-[1.5px] bg-slate-400 rotate-[-25deg]" />
                  </span>
                </button>

                {EDITOR_COLORS.map((c) => {
                  const isActive = activeSelectionColors.textColor === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      title={`${c.label} · Alt+${c.shortcutDigit}`}
                      aria-label={`${c.label} text color`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        handleApplyTextColor(c.id);
                        setActiveToolbarMenu(null);
                      }}
                      className={`relative h-8 rounded-lg border flex items-center justify-center text-xs font-extrabold m3-spring ${
                        isActive
                          ? 'border-slate-400 dark:border-slate-500 bg-slate-100/90 dark:bg-slate-800 ring-2 ring-offset-1 ring-offset-white dark:ring-offset-slate-900'
                          : 'border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                      style={
                        isActive
                          ? ({ '--tw-ring-color': c.textSwatch } as React.CSSProperties)
                          : undefined
                      }
                    >
                      <span style={{ color: c.textSwatch }}>A</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </FloatingPortalMenu>

          {/* Floating Highlight Color Picker Popover */}
          <FloatingPortalMenu
            open={activeToolbarMenu?.kind === 'highlightColor' && !isReadOnly}
            onClose={() => setActiveToolbarMenu(null)}
            anchorRef={activeToolbarAnchorRef}
            align="left"
            width={224}
          >
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Highlight
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  ⇧Alt+1–9 · X
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {/* No Highlight / Clear */}
                <button
                  type="button"
                  title="Remove highlight (Shift+Alt+X)"
                  aria-label="Remove highlight"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    handleApplyHighlightColor(null);
                    setActiveToolbarMenu(null);
                  }}
                  className={`h-8 rounded-lg border flex items-center justify-center m3-spring ${
                    activeSelectionColors.highlightColor === null
                      ? 'border-slate-400 dark:border-slate-500 bg-slate-100 dark:bg-slate-800 ring-1 ring-slate-400/50'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 relative overflow-hidden">
                    <span className="absolute inset-0 m-auto w-5 h-[1.5px] bg-rose-400 -rotate-45" />
                  </span>
                </button>

                {EDITOR_COLORS.map((c) => {
                  const isActive = activeSelectionColors.highlightColor === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      title={`${c.label} Highlight · Shift+Alt+${c.shortcutDigit}`}
                      aria-label={`${c.label} highlight`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        handleApplyHighlightColor(c.id);
                        setActiveToolbarMenu(null);
                      }}
                      className={`relative h-8 rounded-lg border flex items-center justify-center m3-spring ${
                        isActive
                          ? 'border-slate-500 dark:border-slate-400 ring-2 ring-offset-1 ring-offset-white dark:ring-offset-slate-900'
                          : 'border-black/10 dark:border-white/15 hover:scale-[1.04]'
                      }`}
                      style={{
                        backgroundColor: c.highlightSwatch,
                        ...(isActive
                          ? ({ '--tw-ring-color': c.textSwatch } as React.CSSProperties)
                          : {}),
                      }}
                    >
                      {isActive && (
                        <Check
                          className="w-3.5 h-3.5 stroke-[2.8]"
                          style={{ color: c.textSwatch }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </FloatingPortalMenu>

          {/* Web Link & Link-to-Note Popover */}
          <FloatingPortalMenu
            open={activeToolbarMenu?.kind === 'link' && !isReadOnly}
            onClose={() => setActiveToolbarMenu(null)}
            anchorRef={activeToolbarAnchorRef}
            align="left"
            width={288}
            mobileSheet
            title="Insert link"
          >
            <div className="p-2.5 space-y-2.5">
              {/* Mode Switcher: Web Link vs Link Note */}
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/90">
                <button
                  type="button"
                  onClick={() => {
                    setLinkTab('web');
                    setLinkUrlError(null);
                  }}
                  className={`h-7 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 m3-spring ${
                    linkTab === 'web'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Web Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLinkTab('note');
                    setLinkUrlError(null);
                  }}
                  className={`h-7 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 m3-spring ${
                    linkTab === 'note'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Link Note</span>
                </button>
              </div>

              <div
                hidden={linkTab !== 'web'}
                className={linkTab === 'web' ? 'jl-detail-tab-panel' : undefined}
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCommitLink(linkUrlInput, linkTextInput);
                  }}
                  className="space-y-2"
                >
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Link URL
                    </label>
                    <input
                      type="text"
                      autoFocus
                      value={linkUrlInput}
                      onChange={(e) => {
                        setLinkUrlInput(e.target.value);
                        if (linkUrlError) setLinkUrlError(null);
                      }}
                      placeholder="https://example.com or google.com"
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/70"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Display Text (optional)
                    </label>
                    <input
                      type="text"
                      value={linkTextInput}
                      onChange={(e) => setLinkTextInput(e.target.value)}
                      placeholder="Text to display"
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/70"
                    />
                  </div>
                  {linkUrlError && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400">
                      {linkUrlError}
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-1.5 pt-0.5">
                    {linkHasExisting ? (
                      <button
                        type="button"
                        onClick={handleRemoveLinkFromPopover}
                        className="h-7 px-2 rounded-lg border border-rose-200 dark:border-rose-900/70 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                      >
                        <Unlink className="w-3 h-3" />
                        <span>Unlink</span>
                      </button>
                    ) : (
                      <span className="text-[10px] text-slate-400 font-mono">
                        Ctrl+K
                      </span>
                    )}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setActiveToolbarMenu(null)}
                        className="h-7 px-2.5 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                      >
                        {linkHasExisting ? 'Update' : 'Insert'}
                      </button>
                    </div>
                  </div>
                </form>
              </div>

              <div
                hidden={linkTab !== 'note'}
                className={`space-y-2 ${linkTab === 'note' ? 'jl-detail-tab-panel' : ''}`}
              >
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      autoFocus
                      value={linkNoteSearch}
                      onChange={(e) => setLinkNoteSearch(e.target.value)}
                      placeholder="Search notes to link…"
                      className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/70"
                    />
                  </div>
                  <input
                    type="text"
                    value={linkTextInput}
                    onChange={(e) => setLinkTextInput(e.target.value)}
                    placeholder="Custom link label (defaults to note title)"
                    className="w-full h-7 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-[11px] text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-500/70"
                  />
                  <div className="max-h-48 overflow-y-auto -mx-1 px-1 space-y-0.5">
                    {filteredLinkableNotes.length === 0 ? (
                      <p className="py-5 text-center text-xs text-slate-400">
                        No other notes match
                      </p>
                    ) : (
                      filteredLinkableNotes.map((targetNote) => {
                        const nbName =
                          notebooks.find((nb) => nb.id === targetNote.notebookId)?.name ||
                          'General';
                        const displayTitle = targetNote.title.trim() || 'Untitled note';
                        const noteHeadings = extractTocHeadings(
                          targetNote.content || ''
                        ).slice(0, 6);
                        return (
                          <div
                            key={targetNote.id}
                            className="rounded-lg hover:bg-sky-50/70 dark:hover:bg-sky-950/35 transition-colors p-1"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                handleCommitLink(
                                  `note://${targetNote.id}`,
                                  linkTextInput.trim() || displayTitle
                                )
                              }
                              className="w-full px-1.5 py-1 rounded-md text-left flex items-center gap-2 group"
                            >
                              <FileText className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1">
                                  {targetNote.pinned && (
                                    <Pin className="w-2.5 h-2.5 text-emerald-500 shrink-0" />
                                  )}
                                  <p className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                                    {displayTitle}
                                  </p>
                                </div>
                                <p className="text-[10px] text-slate-400 truncate">
                                  {nbName}
                                </p>
                              </div>
                            </button>
                            {noteHeadings.length > 0 && (
                              <div className="pl-6 pr-1 pb-1 flex items-center flex-wrap gap-1">
                                {noteHeadings.map((h) => (
                                  <button
                                    key={h.id}
                                    type="button"
                                    title={`Link directly to section "#${h.text}"`}
                                    onClick={() =>
                                      handleCommitLink(
                                        `note://${targetNote.id}#${encodeURIComponent(
                                          h.text
                                        )}`,
                                        linkTextInput.trim() ||
                                          `${displayTitle} § ${h.text}`
                                      )
                                    }
                                    className="px-1.5 py-0.5 rounded bg-sky-100/80 dark:bg-sky-900/50 hover:bg-sky-200 dark:hover:bg-sky-800 text-[10px] font-medium text-sky-800 dark:text-sky-200 truncate max-w-44"
                                  >
                                    #{h.text}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                  {linkHasExisting && (
                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                      <button
                        type="button"
                        onClick={handleRemoveLinkFromPopover}
                        className="h-7 px-2 rounded-lg border border-rose-200 dark:border-rose-900/70 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                      >
                        <Unlink className="w-3 h-3" />
                        <span>Remove Link</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveToolbarMenu(null)}
                        className="h-7 px-2.5 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        Close
                      </button>
                    </div>
                  )}
              </div>
            </div>
          </FloatingPortalMenu>

          {/* Floating Compact 3x2 Numbered List Style Preview Dropdown */}
          <FloatingPortalMenu
            open={activeToolbarMenu?.kind === 'numberedStyle' && !isReadOnly}
            onClose={() => setActiveToolbarMenu(null)}
            anchorRef={activeToolbarAnchorRef}
            align="left"
            width={248}
          >
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="p-2"
            >
              <div className="grid grid-cols-3 gap-1">
                {NUMBERED_LIST_STYLES.map((opt) => {
                  const active = activeNumberedStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.label}
                      aria-label={opt.label}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setActiveNumberedStyle(opt.id);
                        triggerInsertBlock('numbered', opt.id);
                      }}
                      className={`px-1.5 py-1.5 rounded-lg flex flex-col gap-1 transition-colors ${
                        active
                          ? 'bg-orange-50/90 dark:bg-orange-950/40 ring-1 ring-[#f27f29]/60'
                          : 'hover:bg-slate-100/90 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      {opt.samples.map((sym, idx) => (
                        <span
                          key={idx}
                          className="w-full flex items-center gap-1.5"
                        >
                          <span
                            className={`w-4 text-right text-[9.5px] font-semibold leading-none tabular-nums shrink-0 ${
                              active
                                ? 'text-[#d96917] dark:text-[#f59d56]'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {sym}
                          </span>
                          <span
                            className={`flex-1 h-1.5 rounded-full ${
                              active
                                ? 'bg-[#f27f29]/35 dark:bg-[#f27f29]/45'
                                : 'bg-slate-300/90 dark:bg-slate-600/85'
                            }`}
                          />
                        </span>
                      ))}
                    </button>
                  );
                })}
              </div>
            </div>
          </FloatingPortalMenu>

          {/* Floating Compact 3x2 Bullet Pointer Style Preview Dropdown */}
          <FloatingPortalMenu
            open={activeToolbarMenu?.kind === 'bulletStyle' && !isReadOnly}
            onClose={() => setActiveToolbarMenu(null)}
            anchorRef={activeToolbarAnchorRef}
            align="left"
            width={232}
          >
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="p-2"
            >
              <div className="grid grid-cols-3 gap-1">
                {BULLET_LIST_STYLES.map((opt) => {
                  const active = activeBulletStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.label}
                      aria-label={opt.label}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setActiveBulletStyle(opt.id);
                        triggerInsertBlock('bullet', opt.id);
                      }}
                      className={`px-1.5 py-1.5 rounded-lg flex flex-col gap-1 transition-colors ${
                        active
                          ? 'bg-orange-50/90 dark:bg-orange-950/40 ring-1 ring-[#f27f29]/60'
                          : 'hover:bg-slate-100/90 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      {[0, 1, 2].map((rowIdx) => (
                        <span
                          key={rowIdx}
                          className="w-full flex items-center gap-1.5"
                        >
                          <span
                            className={`w-3 text-center text-[10px] font-bold leading-none shrink-0 ${
                              active
                                ? 'text-[#d96917] dark:text-[#f59d56]'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {opt.symbol}
                          </span>
                          <span
                            className={`flex-1 h-1.5 rounded-full ${
                              active
                                ? 'bg-[#f27f29]/35 dark:bg-[#f27f29]/45'
                                : 'bg-slate-300/90 dark:bg-slate-600/85'
                            }`}
                          />
                        </span>
                      ))}
                    </button>
                  );
                })}
              </div>
            </div>
          </FloatingPortalMenu>

          {/* Floating Compact Unified Jeevan Draw Dropdown */}
          <FloatingPortalMenu
            open={activeToolbarMenu?.kind === 'drawStudio' && !isReadOnly}
            onClose={() => setActiveToolbarMenu(null)}
            anchorRef={activeToolbarAnchorRef}
            align="left"
            width={320}
            mobileSheet
            title="Jeevan Draw"
          >
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="p-2 space-y-1.5"
            >
              <div className="px-1 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Jeevan Draw · All-in-One Canvas
                </span>
                <span className="text-[9.5px] font-mono text-slate-400">
                  /draw · /mindmap
                </span>
              </div>
              <p className="px-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                Every tool lives in Jeevan Draw — pick a quick starter:
              </p>
              <div className="grid grid-cols-2 gap-1">
                {UNIFIED_STUDIO_STARTERS.map((opt) => {
                  const Icon = opt.icon;
                  const active = activeVisualStarter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => triggerInsertVisualStudio(opt.id)}
                      className={`px-2 py-1.5 rounded-lg flex items-center gap-2 text-left transition-colors ${
                        active
                          ? 'bg-orange-50/90 dark:bg-orange-950/35 ring-1 ring-[#f27f29]/50'
                          : 'hover:bg-slate-100/90 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      <span
                        className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0"
                        style={{ color: opt.color }}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                          {opt.label}
                        </div>
                        <div className="text-[9.5px] text-slate-400 truncate">
                          {opt.hint}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </FloatingPortalMenu>
        </div>
      )}

      {/* Interactive Study Masking Tape Banner (Scope Toggle, Revealed Counter & Step Next Quiz) */}
      {!isLockedHidden && studyMaskActive && (
        <div className="px-3.5 sm:px-5 py-1.5 bg-orange-50/90 dark:bg-orange-950/40 border-b border-orange-200/80 dark:border-orange-900/50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-orange-900 dark:text-orange-200 min-w-0">
            <EyeOff className="w-3.5 h-3.5 text-[#d96917] dark:text-[#f59d56] shrink-0" />
            <span className="font-semibold">Study Tape</span>
            <span className="px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-slate-900/80 border border-orange-200 dark:border-orange-800/70 text-[11px] font-bold tabular-nums text-[#d96917] dark:text-[#f59d56]">
              {studyRevealedCount} / {studyTotalTargets} revealed
            </span>
            <span className="hidden md:inline text-[11px] text-orange-800/80 dark:text-orange-300/80 truncate">
              {studyTotalTargets > 0
                ? '· Tap any covered tape or click Next to quiz yourself'
                : '· Highlight text or use Bold/Code terms to quiz yourself'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            {/* Scope Toggle: Highlights Only vs All Key Terms (Highlights + Bold + Code) */}
            <div className="inline-flex items-center rounded-md bg-orange-100/80 dark:bg-orange-950/70 p-0.5 border border-orange-200/80 dark:border-orange-800/60">
              <button
                type="button"
                onClick={() => {
                  setStudyMaskScope('highlights');
                  handleResetAllStudyMasks();
                }}
                className={`h-5.5 px-2 rounded text-[10.5px] font-semibold transition-colors ${
                  studyMaskScope === 'highlights'
                    ? 'bg-white dark:bg-slate-900 text-orange-900 dark:text-orange-200 shadow-2xs'
                    : 'text-orange-700 dark:text-orange-300'
                }`}
              >
                Highlights ({highlightCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudyMaskScope('all');
                  handleResetAllStudyMasks();
                }}
                className={`h-5.5 px-2 rounded text-[10.5px] font-semibold transition-colors ${
                  studyMaskScope === 'all'
                    ? 'bg-white dark:bg-slate-900 text-orange-900 dark:text-orange-200 shadow-2xs'
                    : 'text-orange-700 dark:text-orange-300'
                }`}
              >
                + Bold & Code ({keyTermsCount})
              </button>
            </div>

            {studyTotalTargets > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleStudyStepNext}
                  className="h-6.5 px-2.5 rounded-md bg-[#f27f29] hover:bg-[#d96917] text-white text-[11px] font-semibold inline-flex items-center gap-1 shadow-2xs"
                >
                  <SkipForward className="w-3 h-3" />
                  <span>
                    {studyRevealedCount >= studyTotalTargets ? 'Restart Quiz' : 'Next'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setStudyRevealAll((v) => !v)}
                  className="h-6.5 px-2.5 rounded-md border border-orange-300 dark:border-orange-800 bg-white dark:bg-slate-900 text-orange-800 dark:text-orange-200 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-orange-100/60 dark:hover:bg-orange-950/60"
                >
                  {studyRevealAll ? (
                    <>
                      <EyeOff className="w-3 h-3" />
                      <span>Cover All</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3 h-3" />
                      <span>Peek All</span>
                    </>
                  )}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setStudyMaskActive(false);
                setStudyRevealAll(false);
              }}
              className="h-6.5 px-2 rounded-md text-[11px] font-semibold text-orange-700 dark:text-orange-300 hover:bg-orange-100/70 dark:hover:bg-orange-900/40"
            >
              Exit
            </button>
          </div>
        </div>
      )}

      {/* Subtle Read-Only Lock Strip (when Note is Locked by Default) */}
      {!isLockedHidden && isReadOnly && (
        <div className="px-4 sm:px-6 py-1.5 bg-amber-50/70 dark:bg-amber-950/25 border-b border-amber-200/80 dark:border-amber-900/50 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300 min-w-0">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-medium">
              Read-only mode · Notes open locked by default to prevent accidental edits.
            </span>
          </div>
          <button
            type="button"
            onClick={toggleReadOnlyEdit}
            className="h-6.5 px-2.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold shrink-0 whitespace-nowrap"
          >
            Unlock to Edit
          </button>
        </div>
      )}

      {/* Find & Replace Drawer */}
      {showFindBar && !isLockedHidden && (
        <div className="px-3 sm:px-5 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder="Find in note…"
              className="flex-1 min-w-0 h-7.5 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={() => setFindCaseSensitive((v) => !v)}
              title="Match case"
              className={`h-7.5 px-2 rounded-md border text-[11px] font-mono font-bold shrink-0 ${
                findCaseSensitive
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500'
              }`}
            >
              Aa
            </button>
            <button
              type="button"
              onClick={() => setFindRegex((v) => !v)}
              title="Regular expression (Regex)"
              className={`h-7.5 px-2 rounded-md border text-[11px] font-mono font-bold shrink-0 ${
                findRegex
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500'
              }`}
            >
              .*
            </button>
            <span className="text-[11px] tabular-nums text-slate-500 shrink-0 min-w-16 text-right">
              {findRegexError ? (
                <span className="text-rose-500">Invalid regex</span>
              ) : findQuery ? (
                `${findMatchCount} match${findMatchCount === 1 ? '' : 'es'}`
              ) : (
                ''
              )}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            <Replace className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              value={replaceQuery}
              disabled={isReadOnly}
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder={isReadOnly ? 'Unlock note to replace…' : 'Replace with…'}
              className="flex-1 min-w-0 h-7.5 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-50"
            />
            <button
              type="button"
              disabled={isReadOnly || !findQuery || findMatchCount === 0}
              onClick={handleReplaceNext}
              className="h-7.5 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
            >
              Replace
            </button>
            <button
              type="button"
              disabled={isReadOnly || !findQuery || findMatchCount === 0}
              onClick={handleReplaceAll}
              className="h-7.5 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-40 whitespace-nowrap"
            >
              All
            </button>
            <button
              type="button"
              aria-label="Close Find bar"
              onClick={() => setShowFindBar(false)}
              className="w-7 h-7 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Table of Contents is now docked as a minimizable right-side outline rail inside Main Content Area */}

      {/* Note Properties Drawer */}
      {showProperties && (
        <div className="px-3.5 sm:px-5 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-emerald-600" />
              Note Properties
            </span>
            <div className="flex items-center gap-2">
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => setShowAttrForm((v) => !v)}
                  className="min-h-[28px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                >
                  <Tag className="w-3 h-3" />
                  <span>Custom fields &amp; links</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowProperties(false)}
                aria-label="Close Properties"
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            <div className="min-w-0 overflow-hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
                Created
              </div>
              <div className="font-medium text-slate-700 dark:text-slate-200 tabular-nums mt-0.5 truncate">
                {formatDate(note.createdAt)}
              </div>
            </div>
            <div className="min-w-0 overflow-hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
                Last Edited
              </div>
              <div className="font-medium text-slate-700 dark:text-slate-200 tabular-nums mt-0.5 truncate">
                {formatDateTime(note.updatedAt)}
              </div>
            </div>
            <div className="min-w-0 overflow-hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
                Stats
              </div>
              <div className="font-medium text-slate-700 dark:text-slate-200 tabular-nums mt-0.5 truncate">
                {wordCount} words · {lineCount} lines
              </div>
            </div>
            <div className="min-w-0 overflow-hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate">
                Notebook / Lock
              </div>
              <div className="font-medium text-slate-700 dark:text-slate-200 mt-0.5 truncate">
                {notebookName} · {note.locked ? 'Vault' : isReadOnly ? 'Read-Only' : 'Editable'}
              </div>
            </div>
          </div>

          {/* Paper Canvas Style, Writing Word Goal & Focus Dimming — Responsive across Mobile, Tablet, Split-Pane & Desktop */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-2 pt-0.5 text-xs">
            <div className="min-w-0 overflow-hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                Paper Canvas
              </span>
              <div className="inline-flex flex-wrap items-center rounded-md bg-slate-100 dark:bg-slate-800 p-0.5 gap-0.5 max-w-full">
                {NOTE_PAPER_STYLE_OPTIONS.map((opt) => {
                  const active = (note.paperStyle || 'plain') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={`${opt.label} — ${opt.hint}`}
                      onClick={() => onUpdateNote(note.id, { paperStyle: opt.id })}
                      className={`h-6 px-1.5 rounded text-[10.5px] font-semibold transition-colors inline-flex items-center gap-1 shrink-0 ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      <PaperStyleSwatch styleId={opt.id} />
                      <span>{opt.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="min-w-0 overflow-hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 shrink-0">
                <Target className="w-3 h-3 text-[#f27f29] shrink-0" />
                <span>Word Goal</span>
              </span>
              <div className="inline-flex flex-wrap items-center rounded-md bg-slate-100 dark:bg-slate-800 p-0.5 gap-0.5 max-w-full">
                {([null, 250, 500, 1000] as const).map((goal) => {
                  const active = (note.wordGoal ?? null) === goal;
                  return (
                    <button
                      key={goal ?? 'off'}
                      type="button"
                      onClick={() => onUpdateNote(note.id, { wordGoal: goal })}
                      className={`h-6 px-1.5 rounded text-[10.5px] font-semibold tabular-nums transition-colors shrink-0 ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-[#d96917] dark:text-[#f59d56] shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {goal ?? 'Off'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="min-w-0 overflow-hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate min-w-0">
                Focus Paragraph Dimming
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({ focusDimUnfocused: !focusDimUnfocused })
                }
                className={`h-6 px-2.5 rounded-md text-[10.5px] font-semibold transition-colors shrink-0 ${
                  focusDimUnfocused
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {focusDimUnfocused ? 'Active' : 'Off'}
              </button>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="h-7.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export Markdown (.md)
            </button>
            <button
              type="button"
              onClick={() => void handleExportMdz()}
              className="h-7.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <Package className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Export MDZip (.mdz)
            </button>
            <button
              type="button"
              onClick={handleExportHtml}
              className="h-7.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              Export HTML (.html)
            </button>
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  flushActiveEditor();
                  void import('./FloatingPopupNote').then((m) =>
                    m.exportNoteAsShareCardPng({
                      title: note.title || 'Untitled Note',
                      plainContent: plainBody,
                      notebookName,
                      tags: note.tags,
                      updatedAt: note.updatedAt,
                      wordCount,
                      theme: shareCardTheme,
                    })
                  );
                }}
                className="h-7.5 px-2.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Share Card (.png)</span>
              </button>
              <select
                aria-label="Share card theme"
                value={shareCardTheme}
                onChange={(e) =>
                  setShareCardTheme(e.target.value as ShareCardThemeId)
                }
                className="h-7.5 px-2 border-l border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300 outline-none"
              >
                <option value="warm_paper">Warm Paper</option>
                <option value="midnight_ink">Midnight Ink</option>
                <option value="emerald_studio">Emerald Studio</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                flushActiveEditor();
                window.print();
              }}
              className="h-7.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>
      )}

      {/* Vault Passphrase Banner */}
      {lockPromptMode && (
        <form
          onSubmit={(e) => void handleVaultSubmit(e)}
          className="px-4 sm:px-6 py-3 bg-emerald-50/70 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-900/60 flex flex-col sm:flex-row sm:items-center gap-2"
        >
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
            <input
              type="password"
              autoFocus
              value={vaultPassword}
              onChange={(e) => setVaultPassword(e.target.value)}
              placeholder={
                lockPromptMode === 'lock'
                  ? 'Set XChaCha20-Poly1305 passphrase to lock this note…'
                  : 'Enter passphrase to decrypt note…'
              }
              className="flex-1 h-8 px-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="submit"
              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              {lockPromptMode === 'lock' ? 'Encrypt & Lock' : 'Unlock'}
            </button>
            <button
              type="button"
              onClick={() => {
                setLockPromptMode(null);
                setVaultPassword('');
                setVaultError(null);
              }}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
          {vaultError && (
            <p className="text-xs text-rose-600 dark:text-rose-400 w-full">
              {vaultError}
            </p>
          )}
        </form>
      )}

      {/* Unlocked Vault Notice */}
      {note.locked && !isLockedHidden && (
        <div className="px-4 sm:px-6 py-2 bg-amber-50/70 dark:bg-amber-950/25 border-b border-amber-200 dark:border-amber-900/50 flex items-center justify-between gap-2 text-xs">
          <span className="text-amber-800 dark:text-amber-300 font-medium">
            Vault note decrypted in memory. Re-lock to encrypt edits or remove Vault protection.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLockPromptMode('lock')}
              className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              Re-lock
            </button>
            <button
              type="button"
              onClick={handlePermanentUnlock}
              className="font-semibold text-rose-600 dark:text-rose-400 hover:underline"
            >
              Remove Lock
            </button>
          </div>
        </div>
      )}

      {/* Revision History Drawer with Visual Diff */}
      {showHistory && (() => {
        const revisions = note.revisions ?? [];
        const diffTarget = diffRevisionId
          ? revisions.find((r) => r.id === diffRevisionId) ?? null
          : null;
        const diffRows = diffTarget
          ? (() => {
              const oldLines = diffTarget.content.split('\n');
              const curLines = activeBody.split('\n');
              const oldSet = new Set(oldLines);
              const curSet = new Set(curLines);
              const rows: Array<{ kind: 'same' | 'removed' | 'added'; text: string }> = [];
              let i = 0;
              let j = 0;
              while (i < oldLines.length || j < curLines.length) {
                const o = oldLines[i];
                const c = curLines[j];
                if (i < oldLines.length && j < curLines.length && o === c) {
                  rows.push({ kind: 'same', text: o });
                  i++;
                  j++;
                } else if (i < oldLines.length && !curSet.has(o)) {
                  rows.push({ kind: 'removed', text: o });
                  i++;
                } else if (j < curLines.length && !oldSet.has(c)) {
                  rows.push({ kind: 'added', text: c });
                  j++;
                } else {
                  if (i < oldLines.length) {
                    rows.push({ kind: 'removed', text: o });
                    i++;
                  }
                  if (j < curLines.length) {
                    rows.push({ kind: 'added', text: c });
                    j++;
                  }
                }
              }
              return rows;
            })()
          : [];

        return (
          <div className="px-4 sm:px-6 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Note Revision History ({revisions.length})
              </span>
              <button
                type="button"
                onClick={handleSaveRevision}
                className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
              >
                Save Snapshot Now
              </button>
            </div>
            {revisions.length === 0 ? (
              <p className="text-xs text-slate-500">
                No saved revisions yet. Click “Save Snapshot Now” to capture a checkpoint.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {revisions.map((rev) => {
                  const isDiffOpen = diffRevisionId === rev.id;
                  return (
                    <div
                      key={rev.id}
                      className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                        isDiffOpen
                          ? 'border-indigo-400 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <span className="truncate text-slate-700 dark:text-slate-300 tabular-nums">
                        {formatDateTime(rev.savedAt)} · {rev.content.length} chars
                      </span>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setDiffRevisionId((cur) => (cur === rev.id ? null : rev.id))
                          }
                          className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                        >
                          {isDiffOpen ? 'Hide Diff' : 'Diff'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            flushActiveEditor();
                            commitBodyChange(rev.content);
                            if (editorModeRef.current === 'blocks') {
                              blockEditorRef.current?.restoreMarkdown(rev.content);
                            }
                            onUpdateNote(note.id, { title: rev.title });
                          }}
                          className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                        >
                          Restore
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {diffTarget && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] bg-slate-100/70 dark:bg-slate-950/70">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Diff: Revision ({formatDateTime(diffTarget.savedAt)}) vs Current
                  </span>
                  <button
                    type="button"
                    onClick={() => setDiffRevisionId(null)}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto font-mono text-[11px] leading-relaxed p-2 space-y-0.5">
                  {diffRows.map((row, idx) => (
                    <div
                      key={idx}
                      className={`px-2 py-0.5 rounded whitespace-pre-wrap break-all ${
                        row.kind === 'removed'
                          ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                          : row.kind === 'added'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span className="inline-block w-4 select-none font-bold">
                        {row.kind === 'removed' ? '-' : row.kind === 'added' ? '+' : ' '}
                      </span>
                      {row.text || '\u00A0'}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Main Content Area */}
      {isUnreadableNote ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1.5 max-w-md">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {note.title || 'Unreadable Encrypted Note'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This note could not be decrypted on this device. Its original
              encrypted data has been preserved untouched and will never be
              overwritten as blank.
            </p>
            {note.unreadableError && (
              <p className="text-[11px] font-mono text-amber-700 dark:text-amber-300 break-words">
                {note.unreadableError}
              </p>
            )}
          </div>
        </div>
      ) : isLockedHidden ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-sm">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {note.title || 'Encrypted Vault Note'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              This note is vaulted with XChaCha20-Poly1305 encryption (legacy AES-256-GCM vaults are also supported). Enter your Vault passphrase to view or edit it.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setVaultError(null);
              setLockPromptMode('unlock');
            }}
            className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            Unlock Note
          </button>
        </div>
      ) : (
        <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Right-Edge Minimizable Table of Contents Panel */}
          {showToc && (
            <div className="absolute top-2.5 right-1.5 z-30 max-w-[calc(100%-0.75rem)]">
              {tocMinimized ? (
                <button
                  type="button"
                  onClick={() => setTocMinimized(false)}
                  title={`Expand Table of Contents (${tocHeadings.length})`}
                  aria-label="Expand Table of Contents"
                  className="group w-6 py-2 px-1 rounded-l-xl rounded-r-md border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 hover:bg-emerald-50/90 dark:hover:bg-slate-800 shadow-md flex flex-col items-center gap-1.5 m3-spring"
                >
                  <ListTree className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  {tocHeadings.length > 0 && (
                    <div className="w-full flex flex-col items-end gap-[3px] px-0.5 py-0.5">
                      {tocHeadings.slice(0, 6).map((h) => (
                        <span
                          key={h.id}
                          className="h-[2px] w-full rounded-full transition-transform duration-150"
                          style={{
                            transform: `scaleX(${Math.max(0.45, 1 - (h.level - 1) * 0.12)})`,
                            transformOrigin: 'right center',
                            backgroundColor:
                              HEADING_LEVEL_COLORS[h.level] ?? '#64748b',
                          }}
                        />
                      ))}
                    </div>
                  )}
                  <span className="text-[9.5px] font-mono font-bold leading-none text-slate-600 dark:text-slate-300 tabular-nums">
                    {tocHeadings.length}
                  </span>
                </button>
              ) : (
                <div className="w-56 sm:w-64 max-h-[55vh] rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-xl flex flex-col overflow-hidden">
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setTocMinimized(true)}
                      className="text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 min-w-0 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                    >
                      <ListTree className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate">
                        Table of Contents ({tocHeadings.length})
                      </span>
                    </button>
                    <div className="inline-flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setTocMinimized(true)}
                        title="Minimize to right edge"
                        aria-label="Minimize Table of Contents"
                        className="w-6 h-6 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowToc(false)}
                        title="Close Table of Contents"
                        aria-label="Close Table of Contents"
                        className="w-6 h-6 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {tocHeadings.length === 0 ? (
                    <p className="p-3 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      No headings yet. Add an H1–H6 or Toggle Heading to generate a live Table of Contents.
                    </p>
                  ) : (
                    <div className="p-1.5 overflow-y-auto space-y-0.5">
                      {tocHeadings.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => handleJumpToHeading(h)}
                          style={{ paddingLeft: `${(h.level - 1) * 10 + 8}px` }}
                          className="w-full py-1 pr-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 text-left flex items-center gap-1.5 text-xs transition-colors"
                        >
                          <span
                            className="text-[9.5px] font-mono font-bold shrink-0"
                            style={{ color: HEADING_LEVEL_COLORS[h.level] ?? '#64748b' }}
                          >
                            H{h.level}
                          </span>
                          <span className="truncate text-slate-700 dark:text-slate-200 font-medium">
                            {h.text}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Search- & Highlight-Aware Scrollbar Minimap Rail */}
          {minimapTicks.length > 0 && (
            <div
              aria-label="Document Scrollbar Minimap"
              className="hidden sm:block absolute right-0.5 top-12 bottom-3 w-2.5 z-20 pointer-events-auto select-none"
            >
              {minimapTicks.map((tk) => (
                <button
                  key={tk.id}
                  type="button"
                  title={tk.label}
                  onClick={() => {
                    const el = editorScrollRef.current;
                    if (!el) return;
                    const targetTop =
                      ((el.scrollHeight - el.clientHeight) * tk.pct) / 100;
                    el.scrollTo({ top: targetTop, behavior: 'smooth' });
                  }}
                  style={{ top: `${tk.pct}%` }}
                  className={`absolute right-0.5 w-2 h-1 rounded-full transition-transform hover:scale-150 ${
                    tk.kind === 'search'
                      ? 'bg-rose-500 shadow-sm'
                      : tk.kind === 'highlight'
                        ? 'bg-amber-400/90'
                        : 'bg-emerald-500/75'
                  }`}
                />
              ))}
            </div>
          )}

          <div
            ref={editorScrollRef}
            spellCheck={spellCheck}
            data-study-mask={studyMaskActive ? 'true' : 'false'}
          data-study-scope={studyMaskScope}
          data-study-reveal-all={studyRevealAll ? 'true' : 'false'}
          data-paper-style={note.paperStyle || 'plain'}
          data-focus-dim={focusMode && focusDimUnfocused ? 'true' : 'false'}
          onPointerDownCapture={(e) => {
            if (!studyMaskActive || studyRevealAll) return;
            const target = e.target as Element | null;
            const selector =
              studyMaskScope === 'all' ? 'mark, strong, code' : 'mark';
            const maskEl = target?.closest?.(selector) as HTMLElement | null;
            if (maskEl && maskEl.closest('[data-rich-block="true"]')) {
              e.preventDefault();
            }
          }}
          onClickCapture={(e) => {
            if (!studyMaskActive || studyRevealAll) return;
            const target = e.target as Element | null;
            const selector =
              studyMaskScope === 'all' ? 'mark, strong, code' : 'mark';
            const maskEl = target?.closest?.(selector) as HTMLElement | null;
            if (maskEl && maskEl.closest('[data-rich-block="true"]')) {
              e.preventDefault();
              e.stopPropagation();
              maskEl.dataset.maskRevealed =
                maskEl.dataset.maskRevealed === 'true' ? 'false' : 'true';
              refreshStudyDomCounts();
            }
          }}
          onFocusCapture={(e) => {
            const t = e.target;
            if (
              t instanceof HTMLTextAreaElement ||
              (t instanceof HTMLInputElement && t.type === 'text')
            ) {
              lastFocusedEditableRef.current = t;
            }
          }}
          style={{
            fontFamily:
              editorFontFamily === 'serif'
                ? 'Georgia, Cambria, "Times New Roman", serif'
                : editorFontFamily === 'mono'
                  ? '"JetBrains Mono", ui-monospace, monospace'
                  : editorFontFamily === 'display'
                    ? '"Plus Jakarta Sans", "DM Sans", sans-serif'
                    : undefined,
            fontSize: `${editorFontSize}px`,
            lineHeight: editorLineHeight,
            textAlign: editorTextAlign,
          }}
          className="flex-1 overflow-y-auto pl-1 pr-3 sm:pl-3 sm:pr-7 py-4 flex flex-col gap-3"
        >
          <input
            type="text"
            readOnly={isReadOnly}
            value={note.title}
            onChange={(e) => onUpdateNote(note.id, { title: e.target.value })}
            placeholder="Untitled note…"
            style={{
              textAlign: editorTextAlign,
              fontSize: `${Math.round(editorFontSize * 1.55)}px`,
            }}
            className={`font-display tracking-tight font-bold text-slate-900 dark:text-slate-100 bg-transparent border-none outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
              isReadOnly ? 'pl-1' : 'pl-6'
            }`}
          />

          <div
            className={`flex items-center flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-400 ${
              isReadOnly ? 'pl-1' : 'pl-6'
            }`}
          >
            <span className="tabular-nums">
              Updated {formatDateTime(note.updatedAt)}
            </span>

            {note.kind === 'journal' && (
              <div
                data-testid="editor-journal-meta"
                className="inline-flex items-center flex-wrap gap-1.5"
              >
                <select
                  aria-label="Journal entry type"
                  value={note.entryType ?? 'journal'}
                  disabled={isReadOnly}
                  onChange={(e) =>
                    onUpdateNote(note.id, {
                      entryType: e.target.value as JournalEntryType,
                    })
                  }
                  className="h-7 px-2 rounded-lg border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[11px] font-semibold text-[var(--jl-heading)]"
                >
                  <option value="journal">Journal</option>
                  <option value="quick">Quick</option>
                  <option value="ops">Ops</option>
                </select>
                <div className="w-[144px]">
                  <DateInputDDMMYYYY
                    value={resolveNoteDateKey(note)}
                    disabled={isReadOnly}
                    compact
                    ariaLabel="Journal entry date (DD-MM-YYYY)"
                    testId="editor-journal-date"
                    onChange={(nextIso) => {
                      if (!nextIso) return;
                      const patch = resolveJournalDateTimePatch(
                        nextIso,
                        resolveNoteTimeHHmm(note)
                      );
                      if (patch) onUpdateNote(note.id, patch);
                    }}
                  />
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Journal entry time (HH:MM)"
                  data-testid="editor-journal-time"
                  disabled={isReadOnly}
                  defaultValue={resolveNoteTimeHHmm(note)}
                  key={`${note.id}-${note.time ?? ''}-${note.dateKey ?? ''}`}
                  onBlur={(e) => {
                    const patch = resolveJournalDateTimePatch(
                      resolveNoteDateKey(note),
                      e.target.value
                    );
                    if (patch) {
                      onUpdateNote(note.id, patch);
                    } else {
                      e.currentTarget.value = resolveNoteTimeHHmm(note);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="HH:MM"
                  className="w-[64px] h-[30px] px-2 rounded-lg border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[11px] font-medium tabular-nums text-[var(--jl-heading)]"
                />
                <div
                  role="group"
                  aria-label="Journal mood"
                  data-testid="editor-journal-mood-row"
                  className="inline-flex items-center gap-0.5 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] px-1"
                >
                  {JOURNAL_MOODS.map((spec) => {
                    const active = note.mood === spec.id;
                    return (
                      <button
                        key={spec.id}
                        type="button"
                        data-testid={`journal-mood-${spec.id}`}
                        aria-label={`Mood: ${spec.label}`}
                        aria-pressed={active}
                        title={active ? `${spec.label} (tap to clear)` : spec.label}
                        disabled={isReadOnly}
                        onClick={() =>
                          onUpdateNote(note.id, {
                            mood: active ? null : (spec.id as JournalMoodId),
                          })
                        }
                        style={active ? { color: spec.color } : undefined}
                        className={`min-w-[44px] min-h-[44px] sm:min-w-[34px] sm:min-h-[34px] rounded-lg inline-flex items-center justify-center transition-colors disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-[var(--jl-primary)] ${
                          active
                            ? 'bg-[var(--jl-surface-container)] ring-1 ring-current/30'
                            : 'text-[var(--jl-muted)] hover:bg-[var(--jl-surface-container)] hover:text-[var(--jl-heading)]'
                        }`}
                      >
                        <JournalMoodIcon mood={spec.id} className="w-[18px] h-[18px]" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {note.tags.map((t) => {
              const matchedTag = tags.find(
                (item) => item.name.toLowerCase() === t.toLowerCase()
              );
              const tagColor = resolveTagColorPreset(matchedTag, t);
              return (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 py-0.5 text-xs font-semibold"
                  style={{
                    color: tagColor.hex,
                  }}
                >
                  <TagIconBadge
                    iconId={matchedTag?.iconId}
                    colorId={matchedTag?.color}
                    name={t}
                    size="xs"
                  />
                  <span>{t}</span>
                  <button
                    type="button"
                    aria-label={`Remove tag ${t}`}
                    onClick={() => handleRemoveTag(t)}
                    className="text-slate-400 hover:text-rose-500"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            })}

            <div className="inline-flex items-center gap-1">
              <TagAutocompleteInput
                value={tagDraft}
                onValueChange={setTagDraft}
                existingTags={tags}
                notes={allNotes}
                excludeTags={note.tags}
                placeholder="+ tag"
                ariaLabel="Add tag"
                inputClassName="w-24 h-6 px-1.5 text-xs"
                onSelectTag={(selectedName) => addTagDirect(selectedName)}
              />
              {tagDraft.trim() && (
                <button
                  type="button"
                  onClick={() => addTagDirect(tagDraft)}
                  aria-label="Add tag"
                  className="w-5 h-5 rounded bg-emerald-600 text-white flex items-center justify-center"
                >
                  <Plus className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Typed Attributes (#key=value Labels & ~relation=TargetNote Relations) */}
            {(note.attributes || []).map((attr) => {
              if (attr.kind === 'relation') {
                const target = allNotes.find((n) => n.id === attr.value);
                return (
                  <span
                    key={attr.id}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800/70"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        target && handleOpenLinkedNoteInternal(target.id)
                      }
                      className="inline-flex items-center gap-1 hover:underline"
                    >
                      <span>~{attr.key}</span>
                      <span className="text-purple-400">→</span>
                      <span className="truncate max-w-28">
                        {target?.title || 'Note'}
                      </span>
                    </button>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => handleRemoveAttribute(attr.id)}
                        className="text-purple-400 hover:text-rose-500"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </span>
                );
              }
              return (
                <span
                  key={attr.id}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70"
                >
                  <span>
                    #{attr.key}
                    {attr.value ? `=${attr.value}` : ''}
                  </span>
                  {!isReadOnly && (
                    <>
                      <button
                        type="button"
                        title={attr.promoted ? 'Unpin from Promoted Bar' : 'Promote to Form Bar'}
                        onClick={(e) => {
                          popStarOrBadge(e.currentTarget);
                          handleTogglePromoteAttribute(attr.id);
                        }}
                        className={attr.promoted ? 'text-amber-500 jl-star-pop' : 'text-slate-400 hover:text-amber-500'}
                      >
                        <Star className={`w-2.5 h-2.5 ${attr.promoted ? 'fill-amber-400' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttribute(attr.id)}
                        className="text-indigo-400 hover:text-rose-500"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </>
                  )}
                </span>
              );
            })}

            {!isReadOnly && showAttrForm && (
              <div className="inline-flex items-center gap-1">
                <form
                    onSubmit={handleAddAttribute}
                    aria-label="Custom fields and links"
                    className="inline-flex items-center flex-wrap gap-1 p-1 rounded-lg bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700"
                  >
                    <select
                      value={attrKindDraft}
                      onChange={(e) =>
                        setAttrKindDraft(
                          e.target.value as 'label' | 'relation'
                        )
                      }
                      className="h-5 px-1 rounded bg-white dark:bg-slate-900 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="label">#label</option>
                      <option value="relation">~relation</option>
                    </select>
                    {attrKindDraft === 'label' && (
                      <select
                        value={attrFieldTypeDraft}
                        onChange={(e) =>
                          setAttrFieldTypeDraft(
                            e.target.value as 'text' | 'number' | 'date' | 'checkbox' | 'url'
                          )
                        }
                        title="Promoted field input type"
                        className="h-5 px-1 rounded bg-white dark:bg-slate-900 text-[10.5px] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                      >
                        <option value="text">Text</option>
                        <option value="number">Number</option>
                        <option value="date">Date</option>
                        <option value="checkbox">Checkbox</option>
                        <option value="url">URL</option>
                      </select>
                    )}
                    <input
                      type="text"
                      value={attrKeyDraft}
                      onChange={(e) => setAttrKeyDraft(e.target.value)}
                      placeholder={
                        attrKindDraft === 'label' ? 'key (e.g. status)' : 'relation (e.g. dependsOn)'
                      }
                      className="w-24 h-5 px-1.5 rounded bg-white dark:bg-slate-900 text-[11px] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700"
                    />
                    {attrKindDraft === 'label' ? (
                      <input
                        type={attrFieldTypeDraft === 'date' ? 'date' : attrFieldTypeDraft === 'number' ? 'number' : 'text'}
                        value={attrValDraft}
                        onChange={(e) => setAttrValDraft(e.target.value)}
                        placeholder="value"
                        className="w-24 h-5 px-1.5 rounded bg-white dark:bg-slate-900 text-[11px] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700"
                      />
                    ) : (
                      <select
                        value={attrValDraft}
                        onChange={(e) => setAttrValDraft(e.target.value)}
                        className="max-w-32 h-5 px-1 rounded bg-white dark:bg-slate-900 text-[11px] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700"
                      >
                        <option value="">Target note…</option>
                        {allNotes
                          .filter((n) => !n.deletedAt && n.id !== note.id)
                          .map((n) => (
                            <option key={n.id} value={n.id}>
                              {n.title || 'Untitled'}
                            </option>
                          ))}
                      </select>
                    )}
                    <button
                      type="submit"
                      className="h-5 px-1.5 rounded bg-indigo-600 text-white text-[10px] font-semibold"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAttrForm(false)}
                      className="h-5 px-1 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </form>
              </div>
            )}
          </div>

          {!isReadOnly && !isLockedHidden && checklistResetConfirmOpen && (
            <div
              role="region"
              aria-label="Confirm checklist reset"
              data-testid="checklist-reset-confirm"
              className={`mt-2 px-3 py-2 rounded-xl border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/90 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-2 text-xs ${
                isReadOnly ? 'ml-1' : 'ml-6'
              }`}
            >
              <span className="font-medium text-amber-950 dark:text-amber-100">
                Untick all {checklistResetCounts.checked} checked{' '}
                {checklistResetCounts.checked === 1 ? 'item' : 'items'}?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setChecklistResetConfirmOpen(false)}
                  className="min-h-[44px] sm:min-h-[32px] px-3 rounded-lg border border-amber-300/80 dark:border-amber-700 text-amber-900 dark:text-amber-100 font-semibold hover:bg-amber-100/70 dark:hover:bg-amber-900/40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="checklist-reset-confirm-btn"
                  onClick={handleConfirmChecklistReset}
                  className="min-h-[44px] sm:min-h-[32px] px-3 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700"
                >
                  Start again
                </button>
              </div>
            </div>
          )}

          {!isReadOnly &&
            !isLockedHidden &&
            checklistResetUndo &&
            checklistResetUndo.noteId === note.id && (
              <div
                role="status"
                aria-live="polite"
                data-testid="checklist-reset-undo"
                className={`mt-2 px-3 py-1.5 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] flex items-center justify-between gap-2 text-xs text-[var(--jl-heading)] ${
                  isReadOnly ? 'ml-1' : 'ml-6'
                }`}
              >
                <span className="font-medium">
                  Unticked {checklistResetUndo.count}{' '}
                  {checklistResetUndo.count === 1 ? 'item' : 'items'}.
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="checklist-reset-undo-btn"
                    onClick={handleUndoChecklistReset}
                    className="min-h-[44px] sm:min-h-[30px] px-3 rounded-lg bg-[var(--jl-primary)] text-[var(--jl-on-primary)] font-bold"
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => setChecklistResetUndo(null)}
                    aria-label="Dismiss undo notice"
                    className="min-w-[44px] min-h-[44px] sm:min-w-[30px] sm:min-h-[30px] rounded-lg inline-flex items-center justify-center text-[var(--jl-muted)] hover:text-[var(--jl-heading)]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

          {/* Promoted Attributes Inline Form Bar */}
          {(note.attributes || []).some((a) => a.promoted && a.kind === 'label') && (
            <div
              className={`mt-1.5 mb-2 p-2 rounded-xl border border-indigo-200/70 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 flex flex-wrap items-center gap-2.5 ${
                isReadOnly ? 'ml-1' : 'ml-6'
              }`}
            >
              {(note.attributes || [])
                .filter((a) => a.promoted && a.kind === 'label')
                .map((attr) => {
                  const fType = attr.fieldType || 'text';
                  return (
                    <label
                      key={`prom_${attr.id}`}
                      className="inline-flex items-center gap-1.5 text-xs"
                    >
                      <span className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                        {attr.key}
                      </span>
                      {fType === 'checkbox' ? (
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={attr.value === 'true'}
                          onChange={(e) =>
                            handleUpdateAttributeValue(
                              attr.id,
                              e.target.checked ? 'true' : 'false'
                            )
                          }
                          className="accent-indigo-600"
                        />
                      ) : (
                        <input
                          type={fType === 'number' ? 'number' : fType === 'date' ? 'date' : fType === 'url' ? 'url' : 'text'}
                          readOnly={isReadOnly}
                          value={attr.value}
                          onChange={(e) =>
                            handleUpdateAttributeValue(attr.id, e.target.value)
                          }
                          placeholder={fType === 'url' ? 'https://…' : 'Value…'}
                          className="h-6 w-28 sm:w-32 px-2 rounded-md border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-[11.5px] text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                        />
                      )}
                    </label>
                  );
                })}
            </div>
          )}

          {attachments.length > 0 && (
            <div
              className={`flex flex-wrap gap-1.5 py-[var(--jl-box-gap-y)] ${
                isReadOnly ? 'pl-1' : 'pl-6'
              }`}
            >
              {attachments.map((att) => {
                const isPdf =
                  att.mimeType === 'application/pdf' ||
                  att.filename.toLowerCase().endsWith('.pdf');
                const isImage =
                  att.mimeType.startsWith('image/') ||
                  /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(att.filename);

                const handleOpenAttachment = async () => {
                  const cachedFile = sessionFilesRef.get(att.filename);
                  if (isPdf && cachedFile) {
                    if (pdfOpenMode && pdfOpenMode !== 'ask') {
                      const res = launchExternalPdfTarget({
                        title: att.filename,
                        file: cachedFile,
                        option: pdfOpenMode,
                      });
                      showBriefToast(res.message);
                    } else {
                      setPdfPromptTarget({
                        title: att.filename,
                        file: cachedFile,
                      });
                    }
                    return;
                  }
                  const dataUrl = att.dataUrl || (await getAttachmentData(att.id));
                  if (!dataUrl) {
                    showBriefToast(`"${att.filename}" is unavailable in local storage.`);
                    return;
                  }
                  if (isImage) {
                    setPreviewAttachment({ att, dataUrl });
                    return;
                  }
                  const blob = dataUrlToBlob(dataUrl, att.mimeType);
                  if (!blob) {
                    showBriefToast(`Could not decode "${att.filename}".`);
                    return;
                  }
                  if (isPdf) {
                    const pdfFile = new File([blob], att.filename, {
                      type: 'application/pdf',
                    });
                    sessionFilesRef.set(att.filename, pdfFile);
                    if (pdfOpenMode && pdfOpenMode !== 'ask') {
                      const res = launchExternalPdfTarget({
                        title: att.filename,
                        file: pdfFile,
                        option: pdfOpenMode,
                      });
                      showBriefToast(res.message);
                    } else {
                      setPdfPromptTarget({
                        title: att.filename,
                        file: pdfFile,
                      });
                    }
                    return;
                  }
                  const blobUrl = URL.createObjectURL(blob);
                  const anchor = document.createElement('a');
                  anchor.href = blobUrl;
                  anchor.download = att.filename;
                  document.body.appendChild(anchor);
                  anchor.click();
                  anchor.remove();
                  setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
                  showBriefToast(`Downloaded ${att.filename}`);
                };

                return (
                  <div
                    key={att.id}
                    className={`jl-box-cell-pad rounded-[var(--jl-box-radius)] border text-xs flex items-center gap-1.5 ${
                      isPdf
                        ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                        : 'jl-box-surface text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isImage && att.dataUrl ? (
                      <AttachmentChipThumb
                        id={att.id}
                        dataUrl={att.dataUrl}
                        alt={att.filename}
                      />
                    ) : (
                      <Paperclip className="w-3 h-3 text-slate-400 shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() => void handleOpenAttachment()}
                      className="jl-touch-hit truncate max-w-44 hover:underline text-left font-medium"
                      title={`Open ${att.filename}`}
                    >
                      {att.filename}
                    </button>
                    {isPdf && (
                      <button
                        type="button"
                        onClick={() => void handleOpenAttachment()}
                        className="jl-print-hide jl-touch-hit px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-semibold inline-flex items-center gap-0.5"
                      >
                        <span>Open in 3rd-Party App</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${att.filename}`}
                      onClick={() => onRemoveAttachmentMeta(att.id)}
                      className="jl-print-hide jl-touch-hit text-slate-400 hover:text-rose-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div
            className="contents"
            onClickCapture={(e) => {
              const target = e.target as HTMLElement | null;
              const anchor = target?.closest?.('a[data-attachment-id]') as HTMLAnchorElement | null;
              if (!anchor) return;
              const attId = anchor.getAttribute('data-attachment-id');
              if (!attId) return;
              e.preventDefault();
              e.stopPropagation();
              const matched = attachments.find((a) => a.id === attId);
              const isImg =
                matched?.mimeType.startsWith('image/') ||
                Boolean(matched && /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(matched.filename));
              void (async () => {
                const dataUrl = matched?.dataUrl || (await getAttachmentData(attId));
                if (!dataUrl) {
                  showBriefToast('Attachment is unavailable in local storage.');
                  return;
                }
                if (isImg && matched) {
                  setPreviewAttachment({ att: matched, dataUrl });
                  return;
                }
                const blob = dataUrlToBlob(dataUrl, matched?.mimeType);
                if (!blob) {
                  showBriefToast('Could not decode attachment data.');
                  return;
                }
                const filename = matched?.filename || `attachment-${attId.slice(-6)}`;
                const blobUrl = URL.createObjectURL(blob);
                const dl = document.createElement('a');
                dl.href = blobUrl;
                dl.download = filename;
                document.body.appendChild(dl);
                dl.click();
                dl.remove();
                setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
                showBriefToast(`Downloaded ${filename}`);
              })();
            }}
          >

          {editorMode === 'blocks' ? (
            <Suspense
              fallback={
                <div className="py-10 text-xs text-slate-400">
                  Loading editor…
                </div>
              }
            >
              <BlockEditor
                ref={blockEditorRef}
                noteId={note.id}
                markdown={activeBody}
                readOnly={isReadOnly}
                safeMode={safeMode}
                autoFullscreenCanvas={autoFullscreenCanvas}
                onExitFullscreenCanvas={onExitFullscreenCanvas}
                noteTaskLinks={note.taskLinks}
                canSendToJivanos={canSendToJivanos}
                onRequestSendToJivanos={handleRequestSendToJivanos}
                onOpenInJivanos={handleOpenInJivanosFromBlock}
                onRemoveTaskLink={handleRemoveTaskLink}
                onRequestUnlockEdit={
                  isLockedHidden
                    ? undefined
                    : () => {
                        if (readOnlyByDefault) {
                          setEditUnlockedIds((prev) =>
                            prev[note.id] ? prev : { ...prev, [note.id]: true }
                          );
                        } else {
                          setManualReadOnlyIds((prev) =>
                            prev[note.id] === false
                              ? prev
                              : { ...prev, [note.id]: false }
                          );
                        }
                      }
                }
                fontSize={editorFontSize}
                lineHeight={editorLineHeight}
                textAlign={editorTextAlign}
                allNotes={allNotes}
                onOpenLinkedNote={handleOpenLinkedNoteInternal}
                onRequestEditLink={(info) =>
                  openLinkPopover(linkTriggerRef.current, info)
                }
                onChangeMarkdown={handleBlocksChangeMarkdown}
                onBulkActivityChange={handleEditorBulkActivityChange}
                insertBlockRequest={insertRequest}
                onActiveFontSizeChange={handleActiveFontSizeChange}
                onActiveColorsChange={handleActiveColorsChange}
                onActiveMarksChange={handleActiveMarksChange}
                onSaveCanvasAttachment={
                  onSaveCanvasAttachment
                    ? (att) => onSaveCanvasAttachment(note.id, att)
                    : undefined
                }
              />
            </Suspense>
          ) : (
            <textarea
              ref={rawTextareaRef}
              data-markdown-textarea="true"
              readOnly={isReadOnly}
              value={rawDraft}
              onCompositionStart={() => {
                rawIsComposingRef.current = true;
                rawCompStartTextRef.current = rawDraftRef.current;
              }}
              onCompositionEnd={(e) => {
                rawIsComposingRef.current = false;
                if (isReadOnly) return;
                const jump = detectInputJump({
                  prevText: rawCompStartTextRef.current,
                  nextText: e.currentTarget.value,
                  inputType: 'insertCompositionText',
                  isComposing: false,
                });
                if (jump.detected) {
                  rawDraftRef.current = rawCompStartTextRef.current;
                  setRawDraft(rawCompStartTextRef.current);
                  routeRawPasteRef.current(
                    jump.insertedText,
                    '',
                    jump.source,
                    jump.startOffset,
                    jump.endOffset
                  );
                }
              }}
              onPaste={(e) => {
                if (isReadOnly) return;
                const plain = e.clipboardData?.getData('text/plain') || '';
                const html = e.clipboardData?.getData('text/html') || '';
                if (!plain && !html) return;
                e.preventDefault();
                const start = e.currentTarget.selectionStart ?? rawDraftRef.current.length;
                const end = e.currentTarget.selectionEnd ?? start;
                routeRawPasteRef.current(plain, html, 'paste', start, end);
              }}
              onChange={(e) => {
                const nextVal = e.target.value;
                const nativeEv = e.nativeEvent as Event & {
                  inputType?: string;
                  isComposing?: boolean;
                };
                const pendingBefore = rawBeforeInputRef.current;
                const freshBefore =
                  pendingBefore && Date.now() - pendingBefore.ts < 1500 ? pendingBefore : null;
                rawBeforeInputRef.current = null;
                const effectiveInputType =
                  (typeof nativeEv.inputType === 'string' && nativeEv.inputType) ||
                  freshBefore?.inputType ||
                  undefined;
                const isComposing = Boolean(rawIsComposingRef.current || nativeEv.isComposing);
                const prevText = freshBefore ? freshBefore.preText : rawDraftRef.current;
                if (!freshBefore?.cancelled) {
                  const jump = detectInputJump({
                    prevText,
                    nextText: nextVal,
                    inputType: effectiveInputType,
                    isComposing,
                  });
                  if (jump.detected) {
                    rawDraftRef.current = prevText;
                    setRawDraft(prevText);
                    routeRawPasteRef.current(
                      jump.insertedText,
                      '',
                      jump.source,
                      jump.startOffset,
                      jump.endOffset
                    );
                    return;
                  }
                }
                handleRawTextareaChange(nextVal);
              }}
              onBlur={() => flushRawMarkdownPending()}
              placeholder="Write raw Markdown…"
              style={{
                fontSize: `${editorFontSize}px`,
                lineHeight: editorLineHeight,
                textAlign: editorTextAlign,
              }}
              className={`flex-1 min-h-72 w-full resize-none bg-transparent border-none outline-none font-mono text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
                isReadOnly ? 'pl-1' : 'pl-2'
              }`}
            />
          )}
          </div>

          {/* Bidirectional Backlinks & Connected Notes Strip */}
          {(backlinkNotes.length > 0 || outgoingLinkedNotes.length > 0) && (
            <div
              className={`mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800/80 flex flex-col gap-2 ${
                isReadOnly ? 'pl-1' : 'pl-6'
              }`}
            >
              {backlinkNotes.length > 0 && (
                <div className="flex items-center flex-wrap gap-1.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 inline-flex items-center gap-1 mr-1">
                    <Link2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    <span>Referenced in ({backlinkNotes.length})</span>
                  </span>
                  {backlinkNotes.map((bn) => (
                    <button
                      key={bn.id}
                      type="button"
                      onClick={() => onOpenLinkedNote?.(bn.id)}
                      className="h-6 px-2 rounded-md border border-emerald-200/80 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/35 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1 transition-colors max-w-52"
                    >
                      <FileText className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">
                        {bn.title.trim() || 'Untitled note'}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {outgoingLinkedNotes.length > 0 && (
                <div className="flex items-center flex-wrap gap-1.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 inline-flex items-center gap-1 mr-1">
                    <FileText className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                    <span>Links to ({outgoingLinkedNotes.length})</span>
                  </span>
                  {outgoingLinkedNotes.map((ln) => (
                    <button
                      key={ln.id}
                      type="button"
                      onClick={() => onOpenLinkedNote?.(ln.id)}
                      className="h-6 px-2 rounded-md border border-sky-200/80 dark:border-sky-900/70 bg-sky-50/60 dark:bg-sky-950/35 hover:bg-sky-100/80 dark:hover:bg-sky-900/50 text-[11px] font-medium text-sky-800 dark:text-sky-300 inline-flex items-center gap-1 transition-colors max-w-52"
                    >
                      <FileText className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">
                        {ln.title.trim() || 'Untitled note'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          </div>
        </div>
      )}

      {/* Floating Popup Note & Side-by-Side Reference Reader (lazy-loaded) */}
      {showPopupNote && !isLockedHidden && (
        <Suspense fallback={null}>
          <FloatingPopupNote
            currentNoteId={note.id}
            allNotes={allNotes}
            readOnly={isReadOnly}
            onClose={() => setShowPopupNote(false)}
            onOpenNote={(targetId) => onOpenLinkedNote?.(targetId)}
            onInsertIntoCurrentNote={(snippet) => {
              if (isReadOnly) return;
              const liveBody = getLiveBody();
              const sep = liveBody.trim().length > 0 ? '\n\n' : '';
              commitBodyChange(`${liveBody}${sep}${snippet}`);
            }}
          />
        </Suspense>
      )}

      {/* Note Templates Modal (Built-in + Save Custom Template) */}
      {showTemplatesModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 jl-backdrop-enter flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-2xl space-y-3 max-h-[82vh] flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Note Templates
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Insert into current note, start a new note, or save current note as a template.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTemplatesModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!isLockedHidden && activeBody.trim().length > 0 && (
              <div className="p-2.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                    Save &ldquo;{note.title.trim() || 'Current Note'}&rdquo; as Custom Template
                  </p>
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                    Re-use this note’s layout and tags anytime.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    saveCustomNoteTemplate({
                      name: note.title.trim() || 'Custom Template',
                      description: `${note.tags.length > 0 ? `#${note.tags.join(' #')} · ` : ''}${wordCount} words`,
                      titleTemplate: note.title.trim() || 'Note {{date}}',
                      tags: note.tags,
                      content: activeBody,
                    });
                    setCustomTemplates(loadCustomNoteTemplates());
                    showBriefToast('Saved current note as a custom template');
                  }}
                  className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold shrink-0"
                >
                  Save Template
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
              {[...customTemplates, ...BUILT_IN_NOTE_TEMPLATES].map((tpl) => (
                <div
                  key={tpl.id}
                  className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {tpl.name}
                        </span>
                        <span className="px-1.5 py-0.2 rounded text-[9.5px] font-semibold uppercase tracking-wider bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                          {tpl.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {tpl.description}
                      </p>
                    </div>
                    {tpl.isCustom && (
                      <button
                        type="button"
                        onClick={() => {
                          deleteCustomNoteTemplate(tpl.id);
                          setCustomTemplates(loadCustomNoteTemplates());
                        }}
                        title="Delete custom template"
                        className="p-1 rounded text-slate-400 hover:text-rose-500 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-1.5">
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => {
                          const hydratedBody = hydrateTemplateTokens(tpl.content);
                          const hydratedTitle = hydrateTemplateTokens(tpl.titleTemplate);
                          const liveBody = getLiveBody();
                          const nextBody =
                            liveBody.trim().length > 0
                              ? `${liveBody}\n\n${hydratedBody}`
                              : hydratedBody;
                          commitBodyChange(nextBody);
                          if (!note.title.trim()) {
                            onUpdateNote(note.id, {
                              title: hydratedTitle,
                              tags: Array.from(new Set([...note.tags, ...tpl.tags])),
                            });
                          }
                          setShowTemplatesModal(false);
                          showBriefToast(`Applied "${tpl.name}" template`);
                        }}
                        className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Insert Here
                      </button>
                    )}
                    {onCreateNoteFromTemplate && (
                      <button
                        type="button"
                        onClick={() => {
                          onCreateNoteFromTemplate({
                            title: hydrateTemplateTokens(tpl.titleTemplate),
                            content: hydrateTemplateTokens(tpl.content),
                            tags: tpl.tags,
                          });
                          setShowTemplatesModal(false);
                          showBriefToast(`Created note from "${tpl.name}"`);
                        }}
                        className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                      >
                        New Note from Template
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3rd-Party PDF Reader Chooser Modal (Zero-Bloat External Handoff) */}
      {pdfPromptTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 jl-backdrop-enter flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Open in 3rd-Party PDF Reader
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-64">
                  {pdfPromptTarget.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPdfPromptTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              JivanLekh never bundles a heavy internal PDF engine. Choose how to open this PDF externally:
            </p>
            <div className="space-y-1.5">
              {(
                [
                  {
                    id: 'system_default' as ExternalPdfReaderOptionId,
                    label: 'System / OS Default PDF App',
                    desc: 'Acrobat, Preview, Edge, or desktop PDF reader',
                  },
                  {
                    id: 'android_intent' as ExternalPdfReaderOptionId,
                    label: 'Android / JivanOS 3rd-Party App Chooser',
                    desc: 'Any installed PDF reader or annotation app on your device',
                  },
                  {
                    id: 'share_sheet' as ExternalPdfReaderOptionId,
                    label: 'Send via OS Share Sheet',
                    desc: 'Hand off file to another app on your device',
                  },
                  {
                    id: 'download_copy' as ExternalPdfReaderOptionId,
                    label: 'Download & Open Locally',
                    desc: 'Save PDF file to open in your preferred desktop/mobile app',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    const res = launchExternalPdfTarget({
                      title: pdfPromptTarget.title,
                      url: pdfPromptTarget.url,
                      file: pdfPromptTarget.file,
                      option: opt.id,
                    });
                    showBriefToast(res.message);
                    setPdfPromptTarget(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-800 hover:bg-rose-50/40 dark:hover:bg-rose-950/25 text-left transition flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {opt.label}
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      {opt.desc}
                    </div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Subtle Word Count + Word Goal + Pinned Indicator + Slash Command Hint Footer */}
      <div className="px-4 sm:px-8 py-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
        <span className="min-w-0 truncate inline-flex items-center gap-1.5">
          <span>
            {wordCount} {wordCount === 1 ? 'word' : 'words'} · {activeBody.length} chars ·{' '}
            {Math.max(1, Math.ceil(wordCount / 200))} min read
            {isReadOnly ? ' · Read-only' : ''}
          </span>
          {note.wordGoal && note.wordGoal > 0 && (
            <span
              title={`Writing Word Goal: ${wordCount} / ${note.wordGoal} words`}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-semibold ${
                wordCount >= note.wordGoal
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'bg-orange-50 dark:bg-orange-950/40 text-[#d96917] dark:text-[#f59d56]'
              }`}
            >
              <Target className="w-2.5 h-2.5" />
              <span>
                {Math.min(100, Math.round((wordCount / note.wordGoal) * 100))}% ({wordCount}/{note.wordGoal})
              </span>
            </span>
          )}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!vimActive) {
                onUpdateNote(note.id, { vimMode: true });
                setVimModeState('NORMAL');
              } else if (vimModeState === 'NORMAL') {
                setVimModeState('INSERT');
              } else if (vimModeState === 'INSERT') {
                setVimModeState('NORMAL');
              } else {
                onUpdateNote(note.id, { vimMode: false });
              }
            }}
            title={
              vimActive
                ? 'Vim Mode active (Esc → NORMAL, i → INSERT, v → VISUAL, j/k → scroll, gg/G → top/bottom, / → find, :w → snapshot)'
                : 'Enable Vim Modal Editing Mode for this note'
            }
            className={`h-5 px-1.5 rounded text-[10px] font-mono font-bold inline-flex items-center gap-1 transition-colors ${
              vimActive
                ? vimModeState === 'NORMAL'
                  ? 'bg-emerald-600 text-white'
                  : vimModeState === 'VISUAL'
                    ? 'bg-purple-600 text-white'
                    : 'bg-amber-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Terminal className="w-2.5 h-2.5" />
            <span>{vimActive ? `VIM: ${vimModeState}` : 'VIM'}</span>
          </button>
          {note.pinned && (
            <span
              title="Pinned note"
              aria-label="Pinned note"
              className="inline-flex items-center text-emerald-600 dark:text-emerald-400 shrink-0"
            >
              <Pin className="w-3 h-3" />
            </span>
          )}
          <span className="hidden sm:inline">
            Type <code className="font-mono text-emerald-600 dark:text-emerald-400">/</code> for blocks · Drag ⋮⋮ to reorder · Auto-saved
          </span>
          <span className="sm:hidden">Type / for blocks</span>
        </div>
      </div>

      {jivanosSendTarget && (
        <Suspense fallback={null}>
          <JivanosSendSheet
            open={Boolean(jivanosSendTarget)}
            target={jivanosSendTarget}
            jivanosOrigin={jivanosOrigin}
            onSaveJivanosOrigin={(origin) => onSaveJivanosOrigin?.(origin)}
            onCommitTaskLink={handleCommitTaskLink}
            onRemoveTaskLink={({ blockId, linkId }) => {
              handleRemoveTaskLink(blockId, linkId);
            }}
            onClose={() => setJivanosSendTarget(null)}
            onToast={(msg) => showBriefToast(msg)}
          />
        </Suspense>
      )}
      {noteCompressOpen && noteCompressScan && onScanNoteCompression && onCompressNote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Compress note"
          data-testid="note-compress-modal"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget && !noteCompressRunning) {
              setNoteCompressOpen(false);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-3"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Compress note
              </span>
              <button
                type="button"
                disabled={noteCompressRunning}
                onClick={() => setNoteCompressOpen(false)}
                className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'lossless', label: 'Lossless' },
                  { id: 'balanced', label: 'Balanced' },
                  { id: 'smallest', label: 'Smallest' },
                ] as const
              ).map((presetOpt) => (
                <button
                  key={presetOpt.id}
                  type="button"
                  data-testid={`note-compress-preset-${presetOpt.id}`}
                  disabled={noteCompressRunning}
                  onClick={async () => {
                    setNoteCompressPreset(presetOpt.id);
                    const scan = await onScanNoteCompression(note.id, presetOpt.id);
                    setNoteCompressScan(scan);
                  }}
                  className={`px-2 py-2 rounded-xl border text-[11px] font-bold transition-colors ${
                    noteCompressPreset === presetOpt.id
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {presetOpt.label}
                </button>
              ))}
            </div>
            <div className="rounded-xl border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 text-[11.5px] space-y-0.5">
              <div className="font-semibold text-amber-900 dark:text-amber-200 tabular-nums">
                Before: {(noteCompressScan.beforeBytes / 1024).toFixed(1)} KB → Estimated:{' '}
                {(noteCompressScan.estimatedAfterBytes / 1024).toFixed(1)} KB
              </div>
              <div className="text-[10.5px] text-amber-800 dark:text-amber-300 tabular-nums">
                {noteCompressScan.imageCount} image(s) · {noteCompressScan.removableStrokePoints}{' '}
                extra point(s). Originals are kept until verified.
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={noteCompressRunning}
                onClick={() => setNoteCompressOpen(false)}
                className="h-8 px-3 rounded-full border border-slate-300 dark:border-slate-600 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="note-compress-confirm-btn"
                disabled={noteCompressRunning}
                onClick={async () => {
                  setNoteCompressRunning(true);
                  try {
                    const res = await onCompressNote(note.id, noteCompressPreset);
                    setNoteCompressOpen(false);
                    if (
                      res.optimizedImages === 0 &&
                      res.offloadedInlineImages === 0 &&
                      res.simplifiedPoints === 0
                    ) {
                      showBriefToast('Note is already compact — nothing smaller found');
                    } else {
                      const savedBytes = Math.max(0, res.beforeBytes - res.afterBytes);
                      showBriefToast(
                        `Compressed note: ${formatNoteBytes(res.beforeBytes)} → ${formatNoteBytes(
                          res.afterBytes
                        )}, saved ${formatNoteBytes(savedBytes)}`
                      );
                    }
                  } finally {
                    setNoteCompressRunning(false);
                  }
                }}
                className="h-8 px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {noteCompressRunning ? 'Compressing...' : 'Confirm & compress'}
              </button>
            </div>
          </div>
        </div>
      )}
      {previewAttachment && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewAttachment.att.filename}`}
          className="fixed inset-0 z-[100] bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setPreviewAttachment(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  {previewAttachment.att.filename}
                </p>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatNoteBytes(previewAttachment.att.size)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const blob = dataUrlToBlob(
                      previewAttachment.dataUrl,
                      previewAttachment.att.mimeType
                    );
                    if (!blob) {
                      showBriefToast('Could not decode attachment data.');
                      return;
                    }
                    const blobUrl = URL.createObjectURL(blob);
                    const dl = document.createElement('a');
                    dl.href = blobUrl;
                    dl.download = previewAttachment.att.filename;
                    document.body.appendChild(dl);
                    dl.click();
                    dl.remove();
                    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
                  }}
                  className="h-8 px-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  aria-label="Close attachment preview"
                  onClick={() => setPreviewAttachment(null)}
                  className="h-8 w-8 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-slate-100 dark:bg-slate-950">
              <img
                src={previewAttachment.dataUrl}
                alt={previewAttachment.att.filename}
                className="max-w-full max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
