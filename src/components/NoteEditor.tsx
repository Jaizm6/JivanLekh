import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Blocks,
  Bold,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Cloud,
  Code2,
  Columns2,
  Download,
  FileCode2,
  FilePlus2,
  FileText,
  Heading,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  History,
  Info,
  Italic,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  ListTree,
  Lock,
  Maximize2,
  Mic,
  Minimize2,
  Minus,
  MoreVertical,
  Paperclip,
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
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  AttachmentMeta,
  NotebookItem,
  NoteColorId,
  NoteItem,
  WorkspaceSettings,
} from '../types/jivanlekh';
import { decryptBackupPayload, encryptBackupPayload } from '../lib/cryptoBackup';
import { NOTE_COLORS } from './Sidebar';
import {
  type BlockType,
  BULLET_LIST_STYLES,
  type BulletListStyle,
  HEADING_LEVEL_COLORS,
  type ListStyleOption,
  NotionBlockEditor,
  type NotionBlockEditorHandle,
  NUMBERED_LIST_STYLES,
  type NumberedListStyle,
} from './NotionBlockEditor';
import {
  type InlineMarkKind,
  stripInlineFormatting,
} from '../lib/inlineRichText';
import { JivanlekhLogo } from './JivanlekhLogo';

interface Props {
  note: NoteItem | null;
  notebooks: NotebookItem[];
  attachments: AttachmentMeta[];
  focusMode: boolean;
  readOnlyByDefault: boolean;
  autoRelockSeconds?: number;
  newlyCreatedNoteId?: string | null;
  defaultEditorMode?: 'blocks' | 'markdown';
  editorFontFamily?: 'sans' | 'display' | 'serif' | 'mono';
  editorFontSize?: number;
  editorLineHeight?: number;
  editorTextAlign?: 'left' | 'center' | 'right';
  spellCheck?: boolean;
  onToggleFocusMode: () => void;
  onBackMobile: () => void;
  onCreateNote?: () => void;
  syncLabel?: string;
  isSyncing?: boolean;
  onOpenSyncBackup?: () => void;
  onUpdateNote: (id: string, patch: Partial<NoteItem>) => void;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>) => void;
  onSoftDeleteNote: (id: string) => void;
  onAddAttachmentMeta: (noteId: string, file: File) => void;
  onRemoveAttachmentMeta: (attId: string) => void;
  desktopHeaderPortalEl?: HTMLElement | null;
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
    label: string;
    hint: string;
    color: string;
    badge?: string;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  }[];
}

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
    label: 'Media, Math & Layout',
    items: [
      { type: 'sketch', label: 'Vector Sketchpad', hint: 'Hand-drawn canvas', color: '#9333ea', icon: Pencil },
      { type: 'voice', label: 'Voice Memo', hint: 'Audio + waveform', color: '#e11d48', icon: Mic },
      { type: 'math', label: 'Math Equation', hint: 'LaTeX formula', color: '#0284c7', icon: Sigma },
      { type: 'columns', label: 'Multi-Column', hint: '2–5 side-by-side cols', color: '#4f46e5', icon: Columns2 },
      { type: 'callout', label: 'Callout', hint: 'Highlighted note', color: '#d97706', icon: Lightbulb },
      { type: 'quote', label: 'Quote', hint: 'Blockquote', color: '#64748b', icon: Quote },
      { type: 'code', label: 'Code Block', hint: 'Syntax-highlighted (```)', color: '#0f766e', icon: SquareCode },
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

export function NoteEditor({
  note,
  notebooks,
  attachments,
  focusMode,
  readOnlyByDefault,
  autoRelockSeconds = 5,
  newlyCreatedNoteId = null,
  defaultEditorMode = 'blocks',
  editorFontFamily = 'sans',
  editorFontSize = 15,
  editorLineHeight = 1.6,
  editorTextAlign = 'left',
  spellCheck = true,
  onToggleFocusMode,
  onBackMobile,
  onCreateNote,
  syncLabel = 'Off',
  isSyncing = false,
  onOpenSyncBackup,
  onUpdateNote,
  onUpdateSettings,
  onSoftDeleteNote,
  onAddAttachmentMeta,
  onRemoveAttachmentMeta,
  desktopHeaderPortalEl = null,
}: Props) {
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
  const [editorMode, setEditorMode] = useState<'blocks' | 'markdown'>(
    defaultEditorMode
  );
  const [insertRequest, setInsertRequest] = useState<{
    type: BlockType;
    listStyle?: ListStyleOption;
    nonce: number;
  } | null>(null);
  const [activeNumberedStyle, setActiveNumberedStyle] =
    useState<NumberedListStyle>('decimal');
  const [activeBulletStyle, setActiveBulletStyle] =
    useState<BulletListStyle>('disc');
  const [showColors, setShowColors] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showFindBar, setShowFindBar] = useState(false);
  const [showToc, setShowToc] = useState(false);
  const [showProperties, setShowProperties] = useState(false);
  const [activeToolbarMenu, setActiveToolbarMenu] = useState<{
    kind:
      | 'insert'
      | 'heading'
      | 'fontFamily'
      | 'fontSize'
      | 'numberedStyle'
      | 'bulletStyle';
    left: number;
  } | null>(null);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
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
  const colorMenuRef = useRef<HTMLDivElement | null>(null);
  const attachFileInputRef = useRef<HTMLInputElement | null>(null);

  // Per-note undo/redo stacks
  const [historyMap, setHistoryMap] = useState<
    Record<string, { past: string[]; future: string[] }>
  >({});

  // Active font size for current selection / upcoming typed characters (does NOT resize other blocks)
  const [activeToolbarFontSize, setActiveToolbarFontSize] =
    useState<number>(editorFontSize);

  useEffect(() => {
    setActiveToolbarFontSize(editorFontSize);
  }, [editorFontSize, note?.id]);

  const prevNoteIdRef = useRef<string | null>(null);
  const relockTimersRef = useRef<Map<string, number>>(new Map());
  const rawTextareaRef = useRef<HTMLTextAreaElement>(null);
  const blockEditorRef = useRef<NotionBlockEditorHandle>(null);
  const editorScrollRef = useRef<HTMLDivElement>(null);
  const toolbarWrapperRef = useRef<HTMLDivElement>(null);
  const lastFocusedEditableRef = useRef<
    HTMLTextAreaElement | HTMLInputElement | null
  >(null);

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

  // Close toolbar & header popovers on outside click
  useEffect(() => {
    if (!activeToolbarMenu && !showMoreMenu && !showColors) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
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
      | 'numberedStyle'
      | 'bulletStyle',
    triggerEl: HTMLElement,
    menuWidth: number
  ) => {
    setActiveToolbarMenu((cur) => {
      if (cur?.kind === kind) return null;
      const wrapperRect = toolbarWrapperRef.current?.getBoundingClientRect();
      const triggerRect = triggerEl.getBoundingClientRect();
      if (!wrapperRect) return { kind, left: 12 };
      const rawLeft = triggerRect.left - wrapperRect.left;
      const maxLeft = Math.max(8, wrapperRect.width - menuWidth - 8);
      const clampedLeft = Math.min(Math.max(8, rawLeft), maxLeft);
      return { kind, left: clampedLeft };
    });
  };

  const activeBody = useMemo(() => {
    if (!note) return '';
    return note.locked ? unlockedNoteIds[note.id] ?? '' : note.content;
  }, [note, unlockedNoteIds]);

  const tocHeadings = useMemo(() => extractTocHeadings(activeBody), [activeBody]);

  const findMatchCount = useMemo(() => {
    if (!findQuery.trim()) return 0;
    try {
      const flags = findCaseSensitive ? 'g' : 'gi';
      const rx = new RegExp(escapeRegExp(findQuery), flags);
      const matches = activeBody.match(rx);
      return matches ? matches.length : 0;
    } catch {
      return 0;
    }
  }, [activeBody, findQuery, findCaseSensitive]);

  const plainBody = useMemo(
    () => stripInlineFormatting(activeBody),
    [activeBody]
  );

  const commitBodyChange = useCallback(
    (nextContent: string, pushHistory = true) => {
      if (!note) return;
      if (pushHistory && nextContent !== activeBody) {
        setHistoryMap((prev) => {
          const entry = prev[note.id] ?? { past: [], future: [] };
          const nextPast = [...entry.past, activeBody].slice(-40);
          return {
            ...prev,
            [note.id]: { past: nextPast, future: [] },
          };
        });
      }
      if (note.locked) {
        setUnlockedNoteIds((prev) => ({ ...prev, [note.id]: nextContent }));
      } else {
        onUpdateNote(note.id, { content: nextContent });
      }
    },
    [note, activeBody, onUpdateNote]
  );

  const canUndo = Boolean(note && (historyMap[note.id]?.past.length ?? 0) > 0);
  const canRedo = Boolean(note && (historyMap[note.id]?.future.length ?? 0) > 0);

  const handleUndo = useCallback(() => {
    if (!note) return;
    const entry = historyMap[note.id];
    if (!entry || entry.past.length === 0) return;
    const previous = entry.past[entry.past.length - 1];
    const remainingPast = entry.past.slice(0, -1);
    setHistoryMap((prev) => ({
      ...prev,
      [note.id]: {
        past: remainingPast,
        future: [activeBody, ...entry.future].slice(0, 40),
      },
    }));
    commitBodyChange(previous, false);
  }, [note, historyMap, activeBody, commitBodyChange]);

  const handleRedo = useCallback(() => {
    if (!note) return;
    const entry = historyMap[note.id];
    if (!entry || entry.future.length === 0) return;
    const [nextVal, ...restFuture] = entry.future;
    setHistoryMap((prev) => ({
      ...prev,
      [note.id]: {
        past: [...entry.past, activeBody].slice(-40),
        future: restFuture,
      },
    }));
    commitBodyChange(nextVal, false);
  }, [note, historyMap, activeBody, commitBodyChange]);

  if (!note) {
    return (
      <div className="hidden md:flex flex-1 flex-col items-center justify-center gap-3 bg-white dark:bg-slate-900 jl-surface p-8">
        <JivanlekhLogo variant="tile" className="w-12 h-12" />
        <p className="text-sm text-slate-400 dark:text-slate-500">
          Select a note or create a new one to start writing.
        </p>
      </div>
    );
  }

  const isLockedHidden = Boolean(note.locked && !(note.id in unlockedNoteIds));
  const isReadOnly = readOnlyByDefault
    ? !editUnlockedIds[note.id]
    : Boolean(manualReadOnlyIds[note.id]);

  const toggleReadOnlyEdit = () => {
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
    listStyle?: ListStyleOption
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
        columns: '\n:::columns 2\nColumn 1\n|||\nColumn 2\n:::\n',
        table: '\n| Column 1 | Column 2 |\n| --- | --- |\n| Value 1 | Value 2 |\n',
        divider: '\n---\n',
      };
      commitBodyChange(activeBody + snippets[type]);
      return;
    }
    setInsertRequest({ type, listStyle, nonce: Date.now() });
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
      const selected = currentVal.slice(start, end) || placeholder;
      const replacement = `${prefix}${selected}${suffix}`;
      const nextVal =
        currentVal.slice(0, start) + replacement + currentVal.slice(end);

      const proto =
        target instanceof HTMLTextAreaElement
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (nativeSetter) {
        nativeSetter.call(target, nextVal);
        target.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (editorMode === 'markdown') {
        commitBodyChange(nextVal);
      }

      window.requestAnimationFrame(() => {
        target.focus();
        target.setSelectionRange(
          start + prefix.length,
          start + prefix.length + selected.length
        );
      });
      return;
    }

    // Fallback: append formatted template to the note body
    const spacer = activeBody && !activeBody.endsWith('\n') ? ' ' : '';
    commitBodyChange(`${activeBody}${spacer}${prefix}${placeholder}${suffix}`);
  };

  const handleApplySelectionFontSize = (nextSize: number) => {
    const clamped = Math.min(48, Math.max(8, Math.round(nextSize)));
    setActiveToolbarFontSize(clamped);
    if (isReadOnly) return;

    if (editorMode === 'blocks') {
      blockEditorRef.current?.applyFontSize(clamped);
      return;
    }

    // Raw Markdown mode: wrap ONLY selected text or place caret inside inline font-size span
    const target = rawTextareaRef.current;
    if (
      target &&
      typeof target.selectionStart === 'number' &&
      typeof target.selectionEnd === 'number'
    ) {
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const currentVal = target.value;
      const selected = currentVal.slice(start, end);
      const prefix = `<span style="font-size:${clamped}px">`;
      const suffix = '</span>';
      const replacement = `${prefix}${selected}${suffix}`;
      const nextVal =
        currentVal.slice(0, start) + replacement + currentVal.slice(end);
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

  const handleAdjustFontSize = (delta: number) => {
    handleApplySelectionFontSize(activeToolbarFontSize + delta);
  };

  const handleReplaceNext = () => {
    if (isReadOnly || !findQuery) return;
    const flags = findCaseSensitive ? '' : 'i';
    const rx = new RegExp(escapeRegExp(findQuery), flags);
    if (!rx.test(activeBody)) return;
    commitBodyChange(activeBody.replace(rx, replaceQuery));
  };

  const handleReplaceAll = () => {
    if (isReadOnly || !findQuery) return;
    const flags = findCaseSensitive ? 'g' : 'gi';
    const rx = new RegExp(escapeRegExp(findQuery), flags);
    if (!rx.test(activeBody)) return;
    commitBodyChange(activeBody.replace(rx, replaceQuery));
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

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tagDraft.trim().toLowerCase().replace(/^#/, '');
    if (!cleaned || note.tags.includes(cleaned)) {
      setTagDraft('');
      return;
    }
    onUpdateNote(note.id, { tags: [...note.tags, cleaned] });
    setTagDraft('');
  };

  const handleRemoveTag = (tag: string) => {
    onUpdateNote(note.id, { tags: note.tags.filter((t) => t !== tag) });
  };

  const handleSaveRevision = () => {
    const rev = {
      id: `rev_${Date.now()}`,
      title: note.title || 'Untitled Note',
      content: activeBody,
      savedAt: new Date().toISOString(),
    };
    const existing = note.revisions ?? [];
    onUpdateNote(note.id, { revisions: [rev, ...existing].slice(0, 10) });
  };

  const handleExportMarkdown = () => {
    const md = `# ${note.title || 'Untitled Note'}\n\n${activeBody}`;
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
    const esc = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(
      note.title || 'Untitled Note'
    )}</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:740px;margin:2rem auto;padding:0 1rem;line-height:1.65;color:#111}pre{white-space:pre-wrap;font-family:inherit}</style></head><body><h1>${esc(
      note.title || 'Untitled Note'
    )}</h1><pre>${esc(activeBody)}</pre></body></html>`;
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

  const handleVaultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError(null);
    if (!vaultPassword.trim()) {
      setVaultError('Enter a Vault passphrase.');
      return;
    }

    try {
      if (lockPromptMode === 'lock') {
        const envelope = await encryptBackupPayload(activeBody, vaultPassword);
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
    const plain = unlockedNoteIds[note.id] ?? '';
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

  const wordCount = plainBody.trim()
    ? plainBody.trim().split(/\s+/).length
    : 0;
  const lineCount = activeBody ? activeBody.split('\n').length : 0;
  const notebookName =
    notebooks.find((nb) => nb.id === note.notebookId)?.name ?? 'None';

  const useDesktopHeaderPortal = Boolean(
    isDesktopViewport && !focusMode && desktopHeaderPortalEl
  );

  const editorActionBarContent = (
    <>
      <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Back to notes list"
            className="md:hidden h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center gap-1 text-xs font-semibold shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Notes
          </button>

          <select
            aria-label="Notebook"
            value={note.notebookId || ''}
            onChange={(e) =>
              onUpdateNote(note.id, { notebookId: e.target.value || null })
            }
            className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 max-w-32 sm:max-w-44 truncate"
          >
            <option value="">No Notebook</option>
            {notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.name}
              </option>
            ))}
          </select>

          {/* 7-Color Picker */}
          <div ref={colorMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowColors((v) => !v)}
              aria-label="Set note color"
              title="Color label"
              className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300"
            >
              <span
                className={`w-3 h-3 rounded-full ${
                  note.color
                    ? NOTE_COLORS.find((c) => c.id === note.color)?.dotClass
                    : 'border border-slate-400'
                }`}
              />
            </button>
            {showColors && (
              <div className="absolute left-0 mt-1.5 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg flex items-center gap-1.5 z-30">
                <button
                  type="button"
                  title="No color"
                  onClick={() => {
                    onUpdateNote(note.id, { color: null });
                    setShowColors(false);
                  }}
                  className="w-5 h-5 rounded-full border border-slate-300 dark:border-slate-600 flex items-center justify-center text-[10px] text-slate-400"
                >
                  ×
                </button>
                {NOTE_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    onClick={() => {
                      onUpdateNote(note.id, { color: c.id as NoteColorId });
                      setShowColors(false);
                    }}
                    className={`w-5 h-5 rounded-full ${c.dotClass} hover:scale-110 transition-transform`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Notesnook Clean 8-Icon Editor Action Cluster */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {/* 1. Read-Only Lock Toggle */}
          {!isLockedHidden && (
            <button
              type="button"
              onClick={toggleReadOnlyEdit}
              title={
                isReadOnly
                  ? 'Note is read-only — click to unlock editing'
                  : 'Lock note as read-only'
              }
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
          )}

          {/* 2. Quick New Note */}
          {onCreateNote && (
            <button
              type="button"
              onClick={onCreateNote}
              title="New Note"
              aria-label="Create new note"
              className="w-8 h-8 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors"
            >
              <FilePlus2 className="w-4 h-4" />
            </button>
          )}

          {/* 3 & 4. Undo / Redo */}
          {!isLockedHidden && (
            <>
              <button
                type="button"
                disabled={isReadOnly || !canUndo}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleUndo}
                title="Undo"
                aria-label="Undo"
                className="w-8 h-8 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-30"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={isReadOnly || !canRedo}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleRedo}
                title="Redo"
                aria-label="Redo"
                className="w-8 h-8 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-30"
              >
                <Redo2 className="w-4 h-4" />
              </button>
            </>
          )}

          {/* 5. Cloud Sync Status */}
          {onOpenSyncBackup && (
            <button
              type="button"
              onClick={onOpenSyncBackup}
              title={
                syncLabel === 'Off'
                  ? 'Local Vault (Click to configure Sync)'
                  : `Sync: ${syncLabel}${isSyncing ? ' (syncing…)' : ''}`
              }
              aria-label="Cloud Sync Status"
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                syncLabel !== 'Off'
                  ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Cloud
                className={`w-4 h-4 ${isSyncing ? 'animate-pulse' : ''}`}
              />
            </button>
          )}

          {/* 6 & 7. Outline (TOC) & Find in Note */}
          {!isLockedHidden && (
            <>
              <button
                type="button"
                onClick={() => setShowToc((v) => !v)}
                title="Table of Contents (Outline)"
                aria-label="Table of Contents"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  showToc
                    ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <ListTree className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowFindBar((v) => !v)}
                title="Search in Note (Find & Replace)"
                aria-label="Search in Note"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  showFindBar
                    ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Search className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Hidden file input for Attach File inside More Menu */}
          <input
            ref={attachFileInputRef}
            type="file"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onAddAttachmentMeta(note.id, f);
              e.target.value = '';
            }}
          />

          {/* 8. Three-dot More Actions Menu (Pin, Favorite, Vault Encrypt, History, Properties, Attach, Focus, Bin) */}
          <div ref={moreMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowMoreMenu((v) => !v)}
              title="More note options"
              aria-label="More note options"
              aria-expanded={showMoreMenu}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                showMoreMenu ||
                note.pinned ||
                note.favorite ||
                note.locked ||
                showHistory ||
                showProperties
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {showMoreMenu && (
              <div className="absolute right-0 top-full mt-1.5 w-60 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-1.5 z-50 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateNote(note.id, { pinned: !note.pinned });
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Pin
                      className={`w-3.5 h-3.5 ${
                        note.pinned ? 'text-emerald-600 dark:text-emerald-400' : ''
                      }`}
                    />
                    <span>{note.pinned ? 'Unpin note' : 'Pin to top'}</span>
                  </span>
                  {note.pinned && (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onUpdateNote(note.id, { favorite: !note.favorite });
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Star
                      className={`w-3.5 h-3.5 ${
                        note.favorite ? 'text-amber-500 fill-amber-500' : ''
                      }`}
                    />
                    <span>
                      {note.favorite ? 'Remove from Favorites' : 'Add to Favorites'}
                    </span>
                  </span>
                  {note.favorite && <Check className="w-3.5 h-3.5 text-amber-500" />}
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
                  className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span className="inline-flex items-center gap-2.5">
                    {note.locked ? (
                      <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {note.locked ? 'Vault Encrypted (AES-256)' : 'Encrypt Note (Vault)'}
                    </span>
                  </span>
                </button>

                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                <button
                  type="button"
                  onClick={() => {
                    setShowHistory((v) => !v);
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <History className="w-3.5 h-3.5" />
                    <span>Revision History</span>
                  </span>
                  {showHistory && (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowProperties((v) => !v);
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Info className="w-3.5 h-3.5" />
                    <span>Properties & Export</span>
                  </span>
                  {showProperties && (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    attachFileInputRef.current?.click();
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>Attach File Metadata</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onToggleFocusMode();
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span className="inline-flex items-center gap-2.5">
                    {focusMode ? (
                      <Minimize2 className="w-3.5 h-3.5" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5" />
                    )}
                    <span>{focusMode ? 'Exit Focus Mode' : 'Focus Mode'}</span>
                  </span>
                </button>

                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onSoftDeleteNote(note.id);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Move to 30-day Bin</span>
                </button>
              </div>
            )}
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
        <div className="px-3 sm:px-5 py-1.5 border-b border-slate-200 dark:border-slate-800 jl-border flex items-center justify-between gap-2 flex-wrap">
          {editorActionBarContent}
        </div>
      )}

      {/* Full Notesnook Formatting Toolbar (Colored Icons + Compact Font Controls) */}
      {!isLockedHidden && (
        <div
          ref={toolbarWrapperRef}
          className="relative border-b border-slate-200/80 dark:border-slate-800 jl-border bg-slate-50/70 dark:bg-slate-900/60 jl-surface-secondary"
        >
          <div className="px-3 sm:px-5 py-1 flex items-center justify-between gap-2 overflow-x-auto">
            <div className="flex items-center gap-0.5 shrink-0">
              {/* Compact + Insert Block Dropdown Trigger */}
              <button
                type="button"
                disabled={isReadOnly}
                onClick={(e) =>
                  toggleToolbarMenu('insert', e.currentTarget, 300)
                }
                title="Insert block (Headings, Expense, Sketchpad, Voice, Math, Columns…)"
                className={`h-7 px-2 rounded-md border text-xs font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-40 whitespace-nowrap ${
                  activeToolbarMenu?.kind === 'insert'
                    ? 'border-emerald-500 bg-emerald-600 text-white'
                    : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/50'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Insert</span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {/* Headings Dropdown Trigger */}
              <button
                type="button"
                disabled={isReadOnly}
                onClick={(e) =>
                  toggleToolbarMenu('heading', e.currentTarget, 224)
                }
                title="Headings (H1–H6 & Toggle Headings)"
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
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>

              <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

              {/* Compact Font Family Trigger (reduced width, full font-preview dropdown) */}
              <button
                type="button"
                onClick={(e) =>
                  toggleToolbarMenu('fontFamily', e.currentTarget, 176)
                }
                title={`Font family: ${
                  FONT_FAMILY_OPTIONS.find((f) => f.id === editorFontFamily)
                    ?.fullLabel ?? 'DM Sans'
                }`}
                aria-label="Select font family"
                className={`h-7 px-1.5 rounded-md border text-[11px] font-semibold inline-flex items-center justify-between gap-1 w-[72px] transition-colors shrink-0 ${
                  activeToolbarMenu?.kind === 'fontFamily'
                    ? 'border-violet-400 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className="truncate"
                  style={{
                    fontFamily: FONT_FAMILY_OPTIONS.find(
                      (f) => f.id === editorFontFamily
                    )?.cssFamily,
                  }}
                >
                  {FONT_FAMILY_OPTIONS.find((f) => f.id === editorFontFamily)
                    ?.shortLabel ?? 'Sans'}
                </span>
                <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
              </button>

              {/* Font Size Stepper (- / size ▾ / +) — applies ONLY to selected text or next typed characters */}
              <div
                className="inline-flex items-center h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shrink-0"
                title="Font size for selected text or next typed words/numbers"
              >
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleAdjustFontSize(-1)}
                  disabled={isReadOnly || activeToolbarFontSize <= 8}
                  aria-label="Decrease font size"
                  className="w-5.5 h-full hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 flex items-center justify-center text-xs font-bold disabled:opacity-35"
                >
                  −
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  disabled={isReadOnly}
                  onClick={(e) =>
                    toggleToolbarMenu('fontSize', e.currentTarget, 148)
                  }
                  aria-label="Choose font size from list"
                  className={`h-full px-1.5 inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums transition-colors disabled:opacity-40 ${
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
                  disabled={isReadOnly || activeToolbarFontSize >= 48}
                  aria-label="Increase font size"
                  className="w-5.5 h-full hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xs font-bold disabled:opacity-35"
                >
                  +
                </button>
              </div>

              <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

              {/* Colored Inline Formatting Controls */}
              {[
                {
                  kind: 'bold' as InlineMarkKind,
                  icon: Bold,
                  title: 'Bold (Ctrl+B)',
                  prefix: '**',
                  suffix: '**',
                  placeholder: 'bold text',
                  color: '#2563eb',
                },
                {
                  kind: 'italic' as InlineMarkKind,
                  icon: Italic,
                  title: 'Italic (Ctrl+I)',
                  prefix: '*',
                  suffix: '*',
                  placeholder: 'italic text',
                  color: '#7c3aed',
                },
                {
                  kind: 'underline' as InlineMarkKind,
                  icon: Underline,
                  title: 'Underline (Ctrl+U)',
                  prefix: '<u>',
                  suffix: '</u>',
                  placeholder: 'underlined',
                  color: '#0891b2',
                },
                {
                  kind: 'strike' as InlineMarkKind,
                  icon: Strikethrough,
                  title: 'Strikethrough',
                  prefix: '~~',
                  suffix: '~~',
                  placeholder: 'strikethrough',
                  color: '#e11d48',
                },
                {
                  kind: 'highlight' as InlineMarkKind,
                  icon: Highlighter,
                  title: 'Highlight',
                  prefix: '==',
                  suffix: '==',
                  placeholder: 'highlighted',
                  color: '#d97706',
                },
                {
                  kind: 'code' as InlineMarkKind,
                  icon: Code2,
                  title: 'Inline Code (`code` · Ctrl+Shift+C)',
                  prefix: '`',
                  suffix: '`',
                  placeholder: 'code',
                  color: '#c7254e',
                },
                {
                  kind: 'link' as InlineMarkKind,
                  icon: Link2,
                  title: 'Insert Link',
                  prefix: '[',
                  suffix: '](https://)',
                  placeholder: 'link text',
                  color: '#4f46e5',
                },
              ].map((fmt) => {
                const Icon = fmt.icon;
                return (
                  <button
                    key={fmt.title}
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
                    title={fmt.title}
                    aria-label={fmt.title}
                    className="w-7 h-7 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-35"
                  >
                    <Icon className="w-3.5 h-3.5" style={{ color: fmt.color }} />
                  </button>
                );
              })}

              <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

              {/* Colored Text Alignment */}
              {(
                [
                  { id: 'left', icon: AlignLeft, label: 'Align left' },
                  { id: 'center', icon: AlignCenter, label: 'Align center' },
                  { id: 'right', icon: AlignRight, label: 'Align right' },
                ] as const
              ).map((al) => {
                const Icon = al.icon;
                const active = editorTextAlign === al.id;
                return (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => onUpdateSettings({ editorTextAlign: al.id })}
                    title={al.label}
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
                );
              })}

              <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

              {/* Colored Quick Block Icons (Checklist, Split Numbered & Bullet Lists, Sketchpad, Voice, Math, Columns, Callout, Code, Table, Expense) */}
              <button
                type="button"
                disabled={isReadOnly}
                title="Checklist"
                onClick={() => triggerInsertBlock('todo')}
                className="w-7 h-7 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-35"
              >
                <CheckSquare className="w-3.5 h-3.5" style={{ color: '#059669' }} />
              </button>

              {/* Compact Split Button: Numbered List + Marker Style Dropdown */}
              <div className="inline-flex items-center h-7 rounded-md shrink-0">
                <button
                  type="button"
                  disabled={isReadOnly}
                  onMouseDown={(e) => e.preventDefault()}
                  title="Numbered List"
                  aria-label="Numbered List"
                  onClick={() =>
                    triggerInsertBlock('numbered', activeNumberedStyle)
                  }
                  className="w-6.5 h-7 rounded-l-md hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-35"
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
                  title="Numbered list style (1., A., a., I., i., α.)"
                  aria-label="Numbered list style options"
                  aria-expanded={activeToolbarMenu?.kind === 'numberedStyle'}
                  className={`w-4.5 h-7 rounded-r-md flex items-center justify-center transition-colors disabled:opacity-35 ${
                    activeToolbarMenu?.kind === 'numberedStyle'
                      ? 'bg-slate-200/95 dark:bg-slate-700 text-[#f27f29]'
                      : 'text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200'
                  }`}
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
              </div>

              {/* Compact Split Button: Bullet List + Pointer Style Dropdown */}
              <div className="inline-flex items-center h-7 rounded-md shrink-0">
                <button
                  type="button"
                  disabled={isReadOnly}
                  onMouseDown={(e) => e.preventDefault()}
                  title="Bullet List"
                  aria-label="Bullet List"
                  onClick={() =>
                    triggerInsertBlock('bullet', activeBulletStyle)
                  }
                  className="w-6.5 h-7 rounded-l-md hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-35"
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
                  title="Bullet pointer style (•, ◦, ▪, ◆, ▸, –)"
                  aria-label="Bullet pointer style options"
                  aria-expanded={activeToolbarMenu?.kind === 'bulletStyle'}
                  className={`w-4.5 h-7 rounded-r-md flex items-center justify-center transition-colors disabled:opacity-35 ${
                    activeToolbarMenu?.kind === 'bulletStyle'
                      ? 'bg-slate-200/95 dark:bg-slate-700 text-[#f27f29]'
                      : 'text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200'
                  }`}
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
              </div>

              {[
                { icon: Pencil, title: 'Vector Sketchpad', type: 'sketch' as BlockType, color: '#9333ea' },
                { icon: Mic, title: 'Voice Memo', type: 'voice' as BlockType, color: '#e11d48' },
                { icon: Sigma, title: 'Math Equation', type: 'math' as BlockType, color: '#0284c7' },
                { icon: Columns2, title: 'Multi-Column Layout', type: 'columns' as BlockType, color: '#4f46e5' },
                { icon: Lightbulb, title: 'Callout', type: 'callout' as BlockType, color: '#d97706' },
                { icon: SquareCode, title: 'Code Block (``` · Ctrl+Alt+Shift+C)', type: 'code' as BlockType, color: '#0f766e' },
                { icon: Table2, title: 'Table', type: 'table' as BlockType, color: '#0d9488' },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.type}
                    type="button"
                    disabled={isReadOnly}
                    title={tool.title}
                    onClick={() => triggerInsertBlock(tool.type)}
                    className="w-7 h-7 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors disabled:opacity-35"
                  >
                    <Icon className="w-3.5 h-3.5" style={{ color: tool.color }} />
                  </button>
                );
              })}

              <button
                type="button"
                disabled={isReadOnly}
                title="Insert Expense Checklist (live totals)"
                onClick={() => triggerInsertBlock('expense')}
                className="h-7 px-2 ml-0.5 rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50/75 dark:bg-blue-950/35 hover:bg-blue-100 dark:hover:bg-blue-950/55 text-[11px] font-semibold text-blue-700 dark:text-blue-300 inline-flex items-center gap-1 disabled:opacity-40 whitespace-nowrap"
              >
                <svg
                  width="12"
                  height="12"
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
                Expense
              </button>
            </div>

            {/* Blocks / Markdown Mode Switch */}
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setEditorMode('blocks')}
                className={`h-6.5 px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                  editorMode === 'blocks'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Blocks className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                Blocks (/)
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('markdown')}
                className={`h-6.5 px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                  editorMode === 'markdown'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <FileCode2 className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                Markdown
              </button>
            </div>
          </div>

          {/* Floating + Insert Block Popover */}
          {activeToolbarMenu?.kind === 'insert' && !isReadOnly && (
            <div
              style={{ left: `${activeToolbarMenu.left}px` }}
              className="absolute top-full mt-1 w-72 sm:w-80 max-h-96 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-40 p-2 space-y-2.5"
            >
              {INSERT_BLOCK_GROUPS.map((group) => (
                <div key={group.label} className="space-y-1">
                  <div className="px-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {group.label}
                  </div>
                  <div className="grid grid-cols-1 gap-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.type}
                          type="button"
                          onClick={() => triggerInsertBlock(item.type)}
                          className="w-full px-2 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-left transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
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
                              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {item.label}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {item.hint}
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Floating Headings Dropdown Popover */}
          {activeToolbarMenu?.kind === 'heading' && !isReadOnly && (
            <div
              style={{ left: `${activeToolbarMenu.left}px` }}
              className="absolute top-full mt-1 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-40 p-1.5 space-y-0.5"
            >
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
          )}

          {/* Floating Compact Font Family Popover */}
          {activeToolbarMenu?.kind === 'fontFamily' && (
            <div
              style={{ left: `${activeToolbarMenu.left}px` }}
              className="absolute top-full mt-1 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-40 p-1.5 space-y-0.5"
            >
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
          )}

          {/* Floating Compact 3-Column Font Size Grid Popover */}
          {activeToolbarMenu?.kind === 'fontSize' && !isReadOnly && (
            <div
              onMouseDown={(e) => e.preventDefault()}
              style={{ left: `${activeToolbarMenu.left}px` }}
              className="absolute top-full mt-1 w-[148px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-40 p-2 space-y-1.5"
            >
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Text Size
                </span>
                <span className="text-[10px] font-semibold tabular-nums text-teal-600 dark:text-teal-400">
                  {activeToolbarFontSize}px
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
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
            </div>
          )}

          {/* Floating Compact 3x2 Numbered List Style Preview Dropdown */}
          {activeToolbarMenu?.kind === 'numberedStyle' && !isReadOnly && (
            <div
              onMouseDown={(e) => e.preventDefault()}
              style={{ left: `${activeToolbarMenu.left}px` }}
              className="absolute top-full mt-1.5 w-[248px] rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-40 p-2"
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
          )}

          {/* Floating Compact 3x2 Bullet Pointer Style Preview Dropdown */}
          {activeToolbarMenu?.kind === 'bulletStyle' && !isReadOnly && (
            <div
              onMouseDown={(e) => e.preventDefault()}
              style={{ left: `${activeToolbarMenu.left}px` }}
              className="absolute top-full mt-1.5 w-[232px] rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-40 p-2"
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
          )}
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
            <span className="text-[11px] tabular-nums text-slate-500 shrink-0 min-w-16 text-right">
              {findQuery ? `${findMatchCount} match${findMatchCount === 1 ? '' : 'es'}` : ''}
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

      {/* Table of Contents (TOC) Drawer */}
      {showToc && !isLockedHidden && (
        <div className="px-4 sm:px-6 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <ListTree className="w-3.5 h-3.5 text-emerald-600" />
              Table of Contents ({tocHeadings.length})
            </span>
            <button
              type="button"
              onClick={() => setShowToc(false)}
              aria-label="Close Table of Contents"
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {tocHeadings.length === 0 ? (
            <p className="text-xs text-slate-500">
              No headings found in this note yet. Add an H1–H6 or Toggle Heading to generate an outline.
            </p>
          ) : (
            <div className="max-h-40 overflow-y-auto space-y-0.5">
              {tocHeadings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => handleJumpToHeading(h)}
                  style={{ paddingLeft: `${(h.level - 1) * 14 + 8}px` }}
                  className="w-full py-1 pr-2 rounded-md hover:bg-slate-200/60 dark:hover:bg-slate-800 text-left flex items-center gap-2 text-xs transition-colors"
                >
                  <span
                    className="text-[10px] font-mono font-bold shrink-0"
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

      {/* Note Properties Drawer (Notesnook Properties Sheet) */}
      {showProperties && (
        <div className="px-4 sm:px-6 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-emerald-600" />
              Note Properties
            </span>
            <button
              type="button"
              onClick={() => setShowProperties(false)}
              aria-label="Close Properties"
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Created
              </div>
              <div className="font-medium text-slate-700 dark:text-slate-200 tabular-nums mt-0.5 truncate">
                {new Date(note.createdAt).toLocaleDateString()}
              </div>
            </div>
            <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Last Edited
              </div>
              <div className="font-medium text-slate-700 dark:text-slate-200 tabular-nums mt-0.5 truncate">
                {new Date(note.updatedAt).toLocaleString()}
              </div>
            </div>
            <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Stats
              </div>
              <div className="font-medium text-slate-700 dark:text-slate-200 tabular-nums mt-0.5">
                {wordCount} words · {lineCount} lines
              </div>
            </div>
            <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Notebook / Lock
              </div>
              <div className="font-medium text-slate-700 dark:text-slate-200 mt-0.5 truncate">
                {notebookName} · {note.locked ? 'Vault' : isReadOnly ? 'Read-Only' : 'Editable'}
              </div>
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
              onClick={handleExportHtml}
              className="h-7.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              Export HTML (.html)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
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
                  ? 'Set AES-256-GCM passphrase to lock this note…'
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

      {/* Revision History Drawer */}
      {showHistory && (
        <div className="px-4 sm:px-6 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Note Revision History ({(note.revisions ?? []).length})
            </span>
            <button
              type="button"
              onClick={handleSaveRevision}
              className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
            >
              Save Snapshot Now
            </button>
          </div>
          {(note.revisions ?? []).length === 0 ? (
            <p className="text-xs text-slate-500">
              No saved revisions yet. Click “Save Snapshot Now” to capture a checkpoint.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {(note.revisions ?? []).map((rev) => (
                <div
                  key={rev.id}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="truncate text-slate-700 dark:text-slate-300 tabular-nums">
                    {new Date(rev.savedAt).toLocaleString()} · {rev.content.length} chars
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      commitBodyChange(rev.content);
                      onUpdateNote(note.id, { title: rev.title });
                    }}
                    className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline shrink-0"
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Content Area */}
      {isLockedHidden ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-sm">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {note.title || 'Encrypted Vault Note'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              This note is encrypted at rest with AES-256-GCM. Enter your Vault passphrase to view or edit it.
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
        <div
          ref={editorScrollRef}
          spellCheck={spellCheck}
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
              Updated {new Date(note.updatedAt).toLocaleString()}
            </span>

            {note.tags.map((t) => (
              <span
                key={t}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"
              >
                #{t}
                <button
                  type="button"
                  aria-label={`Remove tag ${t}`}
                  onClick={() => handleRemoveTag(t)}
                  className="text-slate-400 hover:text-rose-500"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            <form
              onSubmit={handleAddTag}
              className="inline-flex items-center gap-1"
            >
              <input
                type="text"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                placeholder="+ tag"
                className="w-20 h-6 px-1.5 rounded bg-slate-100 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              {tagDraft.trim() && (
                <button
                  type="submit"
                  aria-label="Add tag"
                  className="w-5 h-5 rounded bg-emerald-600 text-white flex items-center justify-center"
                >
                  <Plus className="w-3 h-3" />
                </button>
              )}
            </form>
          </div>

          {attachments.length > 0 && (
            <div
              className={`flex flex-wrap gap-2 py-1 ${
                isReadOnly ? 'pl-1' : 'pl-6'
              }`}
            >
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs flex items-center gap-1.5 text-slate-700 dark:text-slate-300"
                >
                  <Paperclip className="w-3 h-3 text-slate-400" />
                  <span className="truncate max-w-44">{att.filename}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${att.filename}`}
                    onClick={() => onRemoveAttachmentMeta(att.id)}
                    className="text-slate-400 hover:text-rose-500"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {editorMode === 'blocks' ? (
            <NotionBlockEditor
              ref={blockEditorRef}
              noteId={note.id}
              markdown={activeBody}
              readOnly={isReadOnly}
              fontSize={editorFontSize}
              lineHeight={editorLineHeight}
              textAlign={editorTextAlign}
              onChangeMarkdown={(next) => commitBodyChange(next)}
              insertBlockRequest={insertRequest}
              onActiveFontSizeChange={setActiveToolbarFontSize}
            />
          ) : (
            <textarea
              ref={rawTextareaRef}
              readOnly={isReadOnly}
              value={activeBody}
              onChange={(e) => commitBodyChange(e.target.value)}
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
      )}

      {/* Subtle Word Count + Slash Command Hint Footer */}
      <div className="px-4 sm:px-8 py-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
        <span>
          {wordCount} {wordCount === 1 ? 'word' : 'words'} · {activeBody.length} chars ·{' '}
          {Math.max(1, Math.ceil(wordCount / 200))} min read
          {isReadOnly ? ' · Read-only' : ''}
        </span>
        <span className="hidden sm:inline">
          Type <code className="font-mono text-emerald-600 dark:text-emerald-400">/</code> for blocks · Drag ⋮⋮ to reorder · Auto-saved
        </span>
        <span className="sm:hidden">Type / for blocks</span>
      </div>
    </div>
  );
}
