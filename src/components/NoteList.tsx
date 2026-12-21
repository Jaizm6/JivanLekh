import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bell,
  BookOpen,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  Combine,
  Copy,
  FolderInput,
  Gauge,
  Home,
  LayoutList,
  Lock,
  Moon,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Rows3,
  Search,
  Settings,
  SlidersHorizontal,
  Square,
  Star,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { TooltipHint } from './TooltipHint';
import type {
  NotebookItem,
  NoteColorId,
  NoteIndicatorStyleId,
  NoteItem,
  TagItem,
  WorkspaceSpaceItem,
} from '../types/jivanlekh';
import {
  DEFAULT_INDICATOR_STYLE,
  NOTE_INDICATOR_STYLES,
  normalizeIndicatorStyle,
} from '../lib/storage';
import {
  formatExpenseAmount,
  getNoteProgressForList,
  type NoteProgressSummary,
} from '../lib/expenseParser';
import {
  resolveNotebookColorPreset,
  resolveTagColorPreset,
  TagIconBadge,
} from '../lib/notebookIcons';
import { NotebookCoverArt } from '../lib/notebookCovers';
import { stripInlineFormatting } from '../lib/inlineRichText';
import {
  formatLocalIsoDate,
  getTagCountCaseInsensitive,
  normalizeTagKey,
  partitionPinnedAndRegularNotes,
  toLocalIsoDateKey,
} from '../lib/taxonomyUtils';
import { M3Shape } from './M3Shape';
import { NOTE_COLORS } from './Sidebar';
import { SwipeableSheet } from './ui/SwipeableSheet';
import { getFirstRenderStaggerDelayMs } from '../utils/motion';

let NOTE_PREVIEW_CACHE = new WeakMap<NoteItem, string>();

export function clearNotePreviewCache(): void {
  NOTE_PREVIEW_CACHE = new WeakMap<NoteItem, string>();
}

export function buildNotePreviewSnippet(content: string): string {
  if (!content) return '';
  // Bound scanning: only expand to 3,200 chars when a custom ::: fence starts near the top.
  const firstFenceIdx = content.indexOf(':::');
  const sliceLimit =
    firstFenceIdx !== -1 && firstFenceIdx < 600 ? 3200 : 600;
  const slice =
    content.length > sliceLimit ? content.slice(0, sliceLimit) : content;

  const hasFence = firstFenceIdx !== -1 && firstFenceIdx < sliceLimit;
  const cleanedFences = hasFence
    ? slice
        .replace(/:::sketch\b[\s\S]*?:::/gi, ' [Sketch] ')
        .replace(/:::voice\b[\s\S]*?:::/gi, ' [Voice Memo] ')
        .replace(/:::video\b[\s\S]*?:::/gi, ' [Video] ')
        .replace(/:::mindmap\b[\s\S]*?:::/gi, ' [Mind Map] ')
        .replace(/:::toc\b[\s\S]*?:::/gi, ' [TOC] ')
        .replace(/:::bookmark\b[\s\S]*?:::/gi, ' [Bookmark] ')
        .replace(/:::embed\b[\s\S]*?:::/gi, ' [Embed] ')
        .replace(/:::mermaid\b[\s\S]*?:::/gi, ' [Diagram] ')
        .replace(/:::pdf\b[\s\S]*?:::/gi, ' [PDF] ')
        .replace(/:::tabs\b[\s\S]*?:::/gi, ' [Tabs] ')
        .replace(/:::canvas\b[\s\S]*?:::/gi, ' [Canvas] ')
        .replace(/:::network\b[\s\S]*?:::/gi, ' [Network Lab] ')
    : slice;

  // Fast path when no inline formatting markers, HTML comments, or code fences exist.
  const needsRichStrip =
    cleanedFences.indexOf('<') !== -1 ||
    cleanedFences.indexOf('*') !== -1 ||
    cleanedFences.indexOf('_') !== -1 ||
    cleanedFences.indexOf('~') !== -1 ||
    cleanedFences.indexOf('=') !== -1 ||
    cleanedFences.indexOf('[') !== -1 ||
    cleanedFences.indexOf('`') !== -1 ||
    cleanedFences.indexOf('$') !== -1;

  const baseText = needsRichStrip
    ? stripInlineFormatting(cleanedFences)
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/:::[\w-]+[^\n]*|:::|```[\w-]*|\$\$/g, ' ')
    : hasFence
      ? cleanedFences.replace(/:::[\w-]+[^\n]*|:::/g, ' ')
      : cleanedFences;

  return baseText
    .replace(/[#>*`[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function getNoteCardPreview(note: NoteItem): string {
  const cached = NOTE_PREVIEW_CACHE.get(note);
  if (cached !== undefined) return cached;
  const preview = note.unreadable
    ? 'Encrypted note could not be decrypted (kept untouched)'
    : note.locked
      ? 'Encrypted Vault Note'
      : buildNotePreviewSnippet(note.content || '');
  NOTE_PREVIEW_CACHE.set(note, preview);
  return preview;
}

function getNoteCardDerived(
  note: NoteItem,
  onProgressReady?: () => void
): { progress: NoteProgressSummary; preview: string } {
  const preview = getNoteCardPreview(note);
  if (note.unreadable || note.locked) {
    return { progress: {}, preview };
  }
  const progress = getNoteProgressForList(note, onProgressReady);
  return { progress, preview };
}

export type NoteSortOrder = 'updated' | 'created' | 'title';

export { NOTE_INDICATOR_STYLES };

export function computeIndicatorPercent(done: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(done) || done <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}

interface Props {
  heading: string;
  contextKind?: 'all_notes' | 'favorites' | 'notebook' | 'tag' | 'color';
  contextColor?: NoteColorId | null;
  contextNotebook?: NotebookItem | null;
  contextTag?: TagItem | null;
  backTooltip?: string;
  notes: NoteItem[];
  notebooks: NotebookItem[];
  notebookViewMode?: 'covers' | 'icons';
  selectedNoteId: string | null;
  sortBy: NoteSortOrder;
  compact: boolean;
  indicatorStyle?: NoteIndicatorStyleId;
  hideNoteTitle?: boolean;
  privacyMode?: boolean;
  onToggleCompact: () => void;
  onIndicatorStyleChange?: (style: NoteIndicatorStyleId) => void;
  onSortChange: (sort: NoteSortOrder) => void;
  onSelectNote: (id: string) => void;
  onCreateNote: () => void;
  onDuplicateNote?: (id: string) => void;
  onMoveNotePosition?: (
    id: string,
    direction: 'up' | 'down' | 'top' | 'bottom'
  ) => void;
  onTogglePinNote?: (id: string) => void;
  onSoftDeleteNote: (id: string) => void;
  onBatchUpdateNotes?: (ids: string[], patch: Partial<NoteItem>) => void;
  onBatchDuplicateNotes?: (ids: string[]) => void;
  onBatchMergeNotes?: (ids: string[]) => void;
  onBatchSoftDeleteNotes?: (ids: string[]) => void;
  onBack?: () => void;
  headerSlotEl?: HTMLDivElement | null;
  onSelectModeChange?: (active: boolean) => void;
  dockPage?: 'calendar' | 'tags' | 'notebooks' | 'pinned' | null;
  onDockPageChange?: (
    page: 'calendar' | 'tags' | 'notebooks' | 'pinned' | null
  ) => void;
  // Static bottom dock bar props (Notes panel only)
  tags?: TagItem[];
  notebookCounts?: Record<string, number>;
  tagCounts?: Record<string, number>;
  colorCounts?: Partial<Record<NoteColorId, number>>;
  workspaces?: WorkspaceSpaceItem[];
  activeWorkspaceId?: string;
  workspaceNoteCounts?: Record<string, number>;
  pinnedNotes?: NoteItem[];
  calendarNotes?: NoteItem[];
  remindersCount?: number;
  deletedCount?: number;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onSelectWorkspace?: (workspaceId: string) => void;
  onCreateWorkspace?: (name: string) => void;
  onRenameWorkspace?: (id: string, name: string) => void;
  onRequestDeleteWorkspace?: (ws: WorkspaceSpaceItem) => void;
  onSelectAllNotes?: () => void;
  onSelectFavorites?: () => void;
  onSelectNotebook?: (notebookId: string) => void;
  onSelectTag?: (tagName: string) => void;
  onSelectColor?: (color: NoteColorId) => void;
  onOpenNotebooksManager?: () => void;
  onOpenTagsManager?: () => void;
  onSelectDayNotes?: () => void;
  onOpenOrCreateDayNote?: (isoDate: string) => void;
  onSelectReminders?: () => void;
  onSelectSyncBackup?: () => void;
  onSelectBin?: () => void;
  onSelectSettings?: () => void;
}

function formatDateCompact(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function getColorDot(color?: NoteColorId | null): string | null {
  if (!color) return null;
  return NOTE_COLORS.find((c) => c.id === color)?.dotClass ?? null;
}

/** Crisp geometric Indian Rupee (₹) vector icon so small indicator badges remain razor-sharp. */
function RupeeIcon({ className = 'w-3 h-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M3.5 2.9H12.5M3.5 6.2H12.5M5.5 2.9C8.9 2.9 10.1 4.5 10.1 6.2C10.1 8.2 8.5 9.5 5.3 9.5H4.2L10.7 13.7"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}



/** Leftmost dock icon: Lined Briefcase / Workspace container matching screenshot */
function DockBriefcaseIcon({ className = 'w-[19px] h-[19px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8.5 6.5V5.2C8.5 4.26 9.26 3.5 10.2 3.5H13.8C14.74 3.5 15.5 4.26 15.5 5.2V6.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <rect
        x="3.75"
        y="6.5"
        width="16.5"
        height="13.5"
        rx="3.25"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M7.75 11.5H16.25M7.75 15.25H16.25"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 3rd dock icon: Stacked Note Pages with horizontal text lines matching screenshot */
function DockNotesStackIcon({ className = 'w-[19px] h-[19px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6.5 17.5H5.8C4.69543 17.5 3.8 16.6046 3.8 15.5V5.8C3.8 4.69543 4.69543 3.8 5.8 3.8H14.5C15.6046 3.8 16.5 4.69543 16.5 5.8V6.5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <rect
        x="7.2"
        y="6.8"
        width="13"
        height="13.4"
        rx="2.6"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M10.4 10.6H17M10.4 13.5H17M10.4 16.4H14.8"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface ProgressPillProps {
  variant: 'expense' | 'checklist';
  percent: number;
  title: string;
  styleId?: NoteIndicatorStyleId;
  currency?: string;
  checked: number;
  total: number;
}

const ProgressPill = React.memo(function ProgressPill({
  variant,
  percent,
  title,
  styleId = DEFAULT_INDICATOR_STYLE,
  currency = '₹',
  checked,
  total,
}: ProgressPillProps) {
  const clampedPct = Math.min(100, Math.max(0, percent));
  const ratio = Math.max(0, Math.min(1, clampedPct / 100));
  const isExpense = variant === 'expense';
  const label = `${checked}/${total}`;
  const displayText = `${isExpense ? currency : '✓'} ${label}`;
  const ariaLabel = isExpense
    ? currency === '₹'
      ? `Rupee items ${checked} of ${total}`
      : `${currency} items ${checked} of ${total}`
    : `Checklist ${checked} of ${total} done`;

  const baseColorClass = isExpense
    ? 'bg-[#FAEEDA] dark:bg-[#412402] border-[0.5px] border-[#BA7517] text-[#412402] dark:text-[#FAEEDA]'
    : 'bg-[#EAF3DE] dark:bg-[#173404] border-[0.5px] border-[#639922] text-[#173404] dark:text-[#EAF3DE]';

  const fillColorClass = isExpense
    ? 'bg-[#EF9F27] dark:bg-[#BA7517]'
    : 'bg-[#97C459] dark:bg-[#639922]';

  const option9BarFillClass = isExpense ? 'bg-[#BA7517]' : 'bg-[#639922]';
  const barTrackClass = 'bg-black/[0.12] dark:bg-white/[0.18]';

  if (styleId === 5) {
    return (
      <div
        title={title}
        aria-label={ariaLabel}
        data-progress-pill={variant}
        data-indicator-style="5"
        data-progress-percent={String(clampedPct)}
        className={`relative overflow-hidden select-none shrink-0 rounded-[8px] text-[13px] font-medium leading-[1.2] min-w-[62px] pt-[3px] pr-[9px] pb-[3px] pl-[13px] inline-flex items-center justify-center ${baseColorClass}`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-0 top-0 bottom-0 w-[5px] overflow-hidden ${barTrackClass}`}
        >
          <span
            data-progress-fill="left-bar"
            style={{
              transform: `scaleY(${ratio})`,
              transformOrigin: 'bottom center',
            }}
            className={`block w-full h-full jl-progress-fill-y ${fillColorClass}`}
          />
        </span>
        <span className="relative z-10 whitespace-nowrap tabular-nums">
          {displayText}
        </span>
      </div>
    );
  }

  if (styleId === 7) {
    return (
      <div
        title={title}
        aria-label={ariaLabel}
        data-progress-pill={variant}
        data-indicator-style="7"
        data-progress-percent={String(clampedPct)}
        className={`relative overflow-hidden select-none shrink-0 rounded-[8px] text-[13px] font-medium leading-[1.2] min-w-[62px] py-[3px] px-[9px] inline-flex items-center justify-center ${baseColorClass}`}
      >
        <span
          aria-hidden="true"
          data-progress-fill="fill-up"
          style={{
            transform: `scaleY(${ratio})`,
            transformOrigin: 'bottom center',
          }}
          className={`pointer-events-none absolute inset-0 jl-progress-fill-y ${fillColorClass}`}
        />
        <span className="relative z-10 whitespace-nowrap tabular-nums">
          {displayText}
        </span>
      </div>
    );
  }

  if (styleId === 8) {
    return (
      <div
        title={title}
        aria-label={ariaLabel}
        data-progress-pill={variant}
        data-indicator-style="8"
        data-progress-percent={String(clampedPct)}
        className={`relative overflow-hidden select-none shrink-0 rounded-[6px] text-[11px] font-medium leading-[1.2] py-[1px] px-[6px] inline-flex items-center justify-center ${baseColorClass}`}
      >
        <span
          aria-hidden="true"
          data-progress-fill="tiny-fill"
          style={{
            transform: `scaleX(${ratio})`,
            transformOrigin: 'left center',
          }}
          className={`pointer-events-none absolute inset-0 jl-progress-fill ${fillColorClass}`}
        />
        <span className="relative z-10 whitespace-nowrap tabular-nums">
          {displayText}
        </span>
      </div>
    );
  }

  if (styleId === 9) {
    return (
      <div
        title={title}
        aria-label={ariaLabel}
        data-progress-pill={variant}
        data-indicator-style="9"
        data-progress-percent={String(clampedPct)}
        className={`relative overflow-hidden select-none shrink-0 rounded-[6px] text-[11px] font-medium leading-[1.2] pt-[3px] px-[5px] pb-[2px] inline-flex flex-col items-stretch justify-center gap-[2px] ${baseColorClass}`}
      >
        <span
          aria-hidden="true"
          className={`w-full h-[3px] rounded-[3px] overflow-hidden block ${barTrackClass}`}
        >
          <span
            data-progress-fill="tiny-inset-bar"
            style={{
              transform: `scaleX(${ratio})`,
              transformOrigin: 'left center',
            }}
            className={`block h-full w-full rounded-[3px] jl-progress-fill ${option9BarFillClass}`}
          />
        </span>
        <span className="relative z-10 whitespace-nowrap tabular-nums text-center">
          {displayText}
        </span>
      </div>
    );
  }

  if (styleId === 10) {
    return (
      <div
        title={title}
        aria-label={ariaLabel}
        data-progress-pill={variant}
        data-indicator-style="10"
        data-progress-percent={String(clampedPct)}
        className={`relative overflow-hidden select-none shrink-0 rounded-[6px] text-[11px] font-medium leading-[1.2] pt-[1px] px-[6px] pb-[4px] inline-flex items-center justify-center ${baseColorClass}`}
      >
        <span className="relative z-10 whitespace-nowrap tabular-nums">
          {displayText}
        </span>
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-0 right-0 bottom-0 h-[3px] overflow-hidden ${barTrackClass}`}
        >
          <span
            data-progress-fill="tiny-bottom-bar"
            style={{
              transform: `scaleX(${ratio})`,
              transformOrigin: 'left center',
            }}
            className={`block h-full w-full jl-progress-fill ${fillColorClass}`}
          />
        </span>
      </div>
    );
  }

  // Default: style 6 (Fill →)
  return (
    <div
      title={title}
      aria-label={ariaLabel}
      data-progress-pill={variant}
      data-indicator-style="6"
      data-progress-percent={String(clampedPct)}
      className={`relative overflow-hidden select-none shrink-0 rounded-[8px] text-[13px] font-medium leading-[1.2] min-w-[62px] py-[3px] px-[9px] inline-flex items-center justify-center ${baseColorClass}`}
    >
      <span
        aria-hidden="true"
        data-progress-fill="fill-right"
        style={{
          transform: `scaleX(${ratio})`,
          transformOrigin: 'left center',
        }}
        className={`pointer-events-none absolute inset-0 jl-progress-fill ${fillColorClass}`}
      />
      <span className="relative z-10 whitespace-nowrap tabular-nums">
        {displayText}
      </span>
    </div>
  );
});

interface RippleInstance {
  id: number;
  x: number;
  y: number;
  size: number;
  createdAt: number;
  releasing: boolean;
}

interface NoteRippleRowProps {
  onClick: () => void;
  onOpenActionsMenu?: (clientX: number, clientY: number) => void;
  swipedOpen?: boolean;
  onSwipeOpenChange?: (open: boolean) => void;
  swipeTray?: React.ReactNode;
  swipeWidthPx?: number;
  outerClassName?: string;
  className: string;
  children: React.ReactNode;
}

function NoteRippleRow({
  onClick,
  onOpenActionsMenu,
  swipedOpen = false,
  onSwipeOpenChange,
  swipeTray,
  swipeWidthPx = 144,
  outerClassName = '',
  className,
  children,
}: NoteRippleRowProps) {
  const [ripples, setRipples] = useState<RippleInstance[]>([]);
  const [pressed, setPressed] = useState(false);
  const rowElRef = useRef<HTMLDivElement | null>(null);
  const trayElRef = useRef<HTMLDivElement | null>(null);
  const nextIdRef = useRef(1);
  const timersRef = useRef<number[]>([]);
  const holdTimerRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);

  const swipedOpenRef = useRef(swipedOpen);
  swipedOpenRef.current = swipedOpen;
  const swipeWidthRef = useRef(swipeWidthPx);
  swipeWidthRef.current = swipeWidthPx;
  const onSwipeOpenChangeRef = useRef(onSwipeOpenChange);
  onSwipeOpenChangeRef.current = onSwipeOpenChange;
  const onOpenActionsMenuRef = useRef(onOpenActionsMenu);
  onOpenActionsMenuRef.current = onOpenActionsMenu;
  const hasSwipeTrayRef = useRef(Boolean(swipeTray));
  hasSwipeTrayRef.current = Boolean(swipeTray);

  const gestureRef = useRef<{
    mode: 'touch' | 'mouse';
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    baseOffsetX: number;
    currentOffsetX: number;
    axis: 'none' | 'x' | 'y';
    longPressed: boolean;
    thresholdHapticFired: boolean;
  } | null>(null);

  const triggerHaptic = (ms = 10) => {
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(ms);
      }
    } catch {
      // ignore vibration errors on restricted devices
    }
  };

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const schedule = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  };

  const releaseActiveRipples = () => {
    setPressed(false);
    const now = Date.now();
    setRipples((prev) => {
      if (prev.length === 0) return prev;
      prev.forEach((r) => {
        if (r.releasing) return;
        const elapsed = now - r.createdAt;
        const minBloomWait = Math.max(0, 140 - elapsed);
        schedule(() => {
          setRipples((cur) =>
            cur.map((item) =>
              item.id === r.id ? { ...item, releasing: true } : item
            )
          );
          schedule(() => {
            setRipples((cur) => cur.filter((item) => item.id !== r.id));
          }, 300);
        }, minBloomWait);
      });
      return prev;
    });
  };

  const applyDomOffset = (offsetX: number, animate: boolean) => {
    const rowEl = rowElRef.current;
    const trayEl = trayElRef.current;
    const width = Math.max(1, swipeWidthRef.current);
    const progress = Math.min(1.15, Math.max(0, -offsetX / width));
    if (rowEl) {
      rowEl.style.transition = animate
        ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 220ms ease, border-radius 220ms ease'
        : 'none';
      const activeDragScale = !animate && progress > 0.04 ? 0.992 : 1;
      rowEl.style.transform =
        offsetX !== 0
          ? `translate3d(${offsetX}px, 0, 0) scale(${activeDragScale})`
          : 'none';
      rowEl.style.boxShadow =
        progress > 0.04
          ? '10px 0 22px -6px rgba(15, 23, 42, 0.24)'
          : 'none';
      rowEl.style.borderTopRightRadius = progress > 0.06 ? '12px' : '0px';
      rowEl.style.borderBottomRightRadius = progress > 0.06 ? '12px' : '0px';
    }
    if (trayEl) {
      const visible = offsetX < -2;
      const clamped = Math.min(1, progress);
      trayEl.style.transition = animate
        ? 'opacity 200ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
        : 'none';
      trayEl.style.opacity = visible ? `${Math.max(0.25, clamped)}` : '0';
      const trayScale = 0.88 + 0.12 * clamped;
      const trayShift = (1 - clamped) * 14;
      trayEl.style.transform = `translate3d(${trayShift}px, 0, 0) scale(${trayScale})`;
      trayEl.style.pointerEvents = visible ? 'auto' : 'none';
    }
  };

  // Sync DOM transform whenever swipedOpen prop changes externally
  useEffect(() => {
    if (gestureRef.current?.axis === 'x') return;
    applyDomOffset(swipedOpen ? -swipeWidthPx : 0, true);
  }, [swipedOpen, swipeWidthPx]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
      timersRef.current = [];
      clearHoldTimer();
    };
  }, []);

  const spawnRipple = (clientX: number, clientY: number) => {
    const rowEl = rowElRef.current;
    if (!rowEl) return;
    const rect = rowEl.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const maxX = Math.max(x, rect.width - x);
    const maxY = Math.max(y, rect.height - y);
    const size = Math.ceil(Math.hypot(maxX, maxY) * 2.2);
    const id = nextIdRef.current++;
    setPressed(true);
    setRipples((prev) => [
      ...prev.slice(-2),
      { id, x, y, size, createdAt: Date.now(), releasing: false },
    ]);
  };

  const beginGesture = (
    mode: 'touch' | 'mouse',
    clientX: number,
    clientY: number
  ) => {
    const baseOffsetX = swipedOpenRef.current ? -swipeWidthRef.current : 0;
    gestureRef.current = {
      mode,
      startX: clientX,
      startY: clientY,
      lastX: clientX,
      lastTime: performance.now(),
      velocityX: 0,
      baseOffsetX,
      currentOffsetX: baseOffsetX,
      axis: 'none',
      longPressed: false,
      thresholdHapticFired: baseOffsetX < -28,
    };

    spawnRipple(clientX, clientY);
    clearHoldTimer();
    if (onOpenActionsMenuRef.current) {
      holdTimerRef.current = window.setTimeout(() => {
        const g = gestureRef.current;
        if (!g || g.axis !== 'none') return;
        g.longPressed = true;
        suppressNextClickRef.current = true;
        releaseActiveRipples();
        triggerHaptic(14);
        onOpenActionsMenuRef.current?.(clientX, clientY);
      }, 380);
    }
  };

  const updateGestureMove = (
    clientX: number,
    clientY: number,
    preventDefault?: () => void
  ) => {
    const g = gestureRef.current;
    if (!g || g.longPressed) return;

    const dx = clientX - g.startX;
    const dy = clientY - g.startY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    if (g.axis === 'none') {
      if (absDx > 6 || absDy > 6) {
        clearHoldTimer();
      }
      if (absDy > 8 && absDy > absDx * 1.15) {
        g.axis = 'y';
        releaseActiveRipples();
        return;
      }
      if (absDx >= 6 && absDx >= absDy * 0.75 && hasSwipeTrayRef.current) {
        // Only engage horizontal swipe when swiping left, or swiping right while already open
        if (dx < 0 || g.baseOffsetX < 0) {
          g.axis = 'x';
          suppressNextClickRef.current = true;
          releaseActiveRipples();
        }
      }
    }

    if (g.axis === 'x') {
      preventDefault?.();
      const now = performance.now();
      const dt = Math.max(1, now - g.lastTime);
      g.velocityX = (clientX - g.lastX) / dt;
      g.lastX = clientX;
      g.lastTime = now;

      const maxLeft = -swipeWidthRef.current - 22;
      // Rubber-band slightly past full open
      const raw = g.baseOffsetX + dx;
      const nextOffset =
        raw < -swipeWidthRef.current
          ? -swipeWidthRef.current + (raw + swipeWidthRef.current) * 0.35
          : Math.min(0, Math.max(maxLeft, raw));

      // Tactile crossing feedback at snap threshold (-32px)
      if (!g.thresholdHapticFired && nextOffset <= -32) {
        g.thresholdHapticFired = true;
        triggerHaptic(9);
      } else if (g.thresholdHapticFired && nextOffset > -20) {
        g.thresholdHapticFired = false;
        triggerHaptic(5);
      }

      g.currentOffsetX = nextOffset;
      applyDomOffset(nextOffset, false);
    }
  };

  const endGesture = () => {
    clearHoldTimer();
    releaseActiveRipples();
    const g = gestureRef.current;
    if (!g) return;
    gestureRef.current = null;

    if (g.axis === 'x') {
      const width = swipeWidthRef.current;
      const dx = g.currentOffsetX - g.baseOffsetX;
      const vx = g.velocityX;
      let shouldOpen: boolean;
      if (!swipedOpenRef.current) {
        shouldOpen =
          (g.currentOffsetX <= -26 || (vx <= -0.15 && dx <= -10)) && vx < 0.15;
      } else {
        const shouldClose =
          g.currentOffsetX >= -width + 26 || (vx >= 0.15 && dx >= 10);
        shouldOpen = !shouldClose;
      }
      if (shouldOpen !== swipedOpenRef.current) {
        triggerHaptic(8);
      }
      applyDomOffset(shouldOpen ? -width : 0, true);
      onSwipeOpenChangeRef.current?.(shouldOpen);
    }
  };

  // Native non-passive touch listeners so mobile browser never hijacks or cancels horizontal swipes
  useEffect(() => {
    const rowEl = rowElRef.current;
    if (!rowEl) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button')) return;
      const t = e.touches[0];
      beginGesture('touch', t.clientX, t.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g || g.mode !== 'touch' || e.touches.length !== 1) return;
      const t = e.touches[0];
      updateGestureMove(t.clientX, t.clientY, () => {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
      });
    };

    const onTouchEnd = () => {
      if (gestureRef.current?.mode === 'touch') {
        endGesture();
      }
    };

    rowEl.addEventListener('touchstart', onTouchStart, { passive: true });
    rowEl.addEventListener('touchmove', onTouchMove, { passive: false });
    rowEl.addEventListener('touchend', onTouchEnd, { passive: true });
    rowEl.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      rowEl.removeEventListener('touchstart', onTouchStart);
      rowEl.removeEventListener('touchmove', onTouchMove);
      rowEl.removeEventListener('touchend', onTouchEnd);
      rowEl.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;

    beginGesture('mouse', e.clientX, e.clientY);

    const onWindowMouseMove = (ev: MouseEvent) => {
      if ((ev.buttons & 1) === 0) {
        cleanupWindowMouse();
        endGesture();
        return;
      }
      updateGestureMove(ev.clientX, ev.clientY, () => ev.preventDefault());
    };

    const onWindowMouseUp = () => {
      cleanupWindowMouse();
      endGesture();
    };

    const cleanupWindowMouse = () => {
      window.removeEventListener('mousemove', onWindowMouseMove, true);
      window.removeEventListener('mouseup', onWindowMouseUp, true);
    };

    window.addEventListener('mousemove', onWindowMouseMove, true);
    window.addEventListener('mouseup', onWindowMouseUp, true);
  };

  return (
    <div
      data-no-drawer-swipe={swipedOpen ? 'true' : undefined}
      className={`relative h-full overflow-hidden select-none transition-shadow duration-200 ${
        swipedOpen ? 'bg-slate-200/75 dark:bg-zinc-800/85' : 'bg-transparent'
      } ${outerClassName}`}
    >
      {/* Right-docked Swipe-Left Action Tray */}
      {swipeTray && (
        <div
          ref={trayElRef}
          style={{
            width: `${swipeWidthPx}px`,
            opacity: swipedOpen ? 1 : 0,
            transform: swipedOpen
              ? 'translate3d(0, 0, 0) scale(1)'
              : 'translate3d(14px, 0, 0) scale(0.88)',
            transformOrigin: 'right center',
            pointerEvents: swipedOpen ? 'auto' : 'none',
          }}
          className="absolute inset-y-0 right-0 z-10 flex items-stretch"
          onClick={(e) => e.stopPropagation()}
        >
          {swipeTray}
        </div>
      )}

      <div
        ref={rowElRef}
        role="button"
        tabIndex={0}
        onMouseDown={handleMouseDown}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
        onContextMenu={(e) => {
          if (!onOpenActionsMenu) return;
          e.preventDefault();
          e.stopPropagation();
          clearHoldTimer();
          releaseActiveRipples();
          onOpenActionsMenu(e.clientX, e.clientY);
        }}
        onClick={() => {
          if (suppressNextClickRef.current) {
            suppressNextClickRef.current = false;
            return;
          }
          if (swipedOpen) {
            onSwipeOpenChange?.(false);
            return;
          }
          onClick();
        }}
        style={{
          touchAction: 'pan-y',
          transform: swipedOpen
            ? `translate3d(${-swipeWidthPx}px, 0, 0) scale(1)`
            : 'none',
          transition:
            'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 220ms ease, border-radius 220ms ease',
        }}
        className={`jl-note-row touch-pan-y relative z-20 isolate w-full h-full overflow-hidden transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--jl-primary)] ${
          pressed ? 'brightness-[0.97] dark:brightness-[1.08]' : ''
        } ${className}`}
      >
        {ripples.map((r) => (
          <span
            key={r.id}
            aria-hidden="true"
            data-releasing={r.releasing ? 'true' : 'false'}
            className="jl-m3-ripple-layer"
          >
            <span
              className="jl-m3-ripple-wave"
              style={{
                left: `${r.x}px`,
                top: `${r.y}px`,
                width: `${r.size}px`,
                height: `${r.size}px`,
              }}
            />
          </span>
        ))}
        <div className="relative z-[1] h-full">{children}</div>
      </div>
    </div>
  );
}

interface FloatingRowMenuPos {
  left: number;
  top?: number;
  bottom?: number;
}

interface NoteCardProps {
  variant: 'list' | 'dock';
  note: NoteItem;
  selected: boolean;
  compact: boolean;
  indicatorStyle: NoteIndicatorStyleId;
  swipedOpen: boolean;
  selectMode: boolean;
  isChecked: boolean;
  hideNoteTitle: boolean;
  privacyMode: boolean;
  showUnpinButton?: boolean;
  showNotebookChip: boolean;
  notebook: NotebookItem | null;
  tagMap: Map<string, TagItem>;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  groupLength: number;
  openRowMenu: FloatingRowMenuPos | null;
  lazyProgressTick: number;
  initialStaggerDelayMs?: number;
  rowMenuRef?: React.RefObject<HTMLDivElement | null>;
  onCardClick: (noteId: string, variant: 'list' | 'dock', allowSelect: boolean) => void;
  onTogglePinNote?: (noteId: string) => void;
  onOpenActionsMenu?: (noteId: string, clientX: number, clientY: number) => void;
  onSwipeOpenChange?: (noteId: string, open: boolean) => void;
  onMoveNotePosition?: (
    noteId: string,
    direction: 'up' | 'down' | 'top' | 'bottom'
  ) => void;
  onDuplicateNote?: (noteId: string) => void;
  onSoftDeleteNote?: (noteId: string) => void;
  onCloseRowMenu?: () => void;
  onNotifyLazyProgressReady: (noteId: string) => void;
}

const NoteCard = React.memo(function NoteCard({
  variant,
  note,
  selected,
  compact,
  indicatorStyle,
  swipedOpen,
  selectMode,
  isChecked,
  hideNoteTitle,
  privacyMode,
  showUnpinButton = false,
  showNotebookChip,
  notebook,
  tagMap,
  isFirstInGroup,
  isLastInGroup,
  groupLength,
  openRowMenu,
  lazyProgressTick: _lazyProgressTick,
  initialStaggerDelayMs = 0,
  rowMenuRef,
  onCardClick,
  onTogglePinNote,
  onOpenActionsMenu,
  onSwipeOpenChange,
  onMoveNotePosition,
  onDuplicateNote,
  onSoftDeleteNote,
  onCloseRowMenu,
  onNotifyLazyProgressReady,
}: NoteCardProps) {
  const noteNbColor = notebook ? resolveNotebookColorPreset(notebook) : null;
  const colorDot = getColorDot(note.color);
  const { progress, preview } = getNoteCardDerived(note, () =>
    onNotifyLazyProgressReady(note.id)
  );
  const checkPct = progress.checklist
    ? computeIndicatorPercent(progress.checklist.checked, progress.checklist.total)
    : 0;
  const expPct = progress.expense
    ? computeIndicatorPercent(progress.expense.checked, progress.expense.total)
    : 0;

  const isDock = variant === 'dock';
  const showPreview = !compact && Boolean(preview);
  const rowHeightPx = compact ? 46 : showPreview ? 66 : 50;
  const minRowHeightClass = compact
    ? 'min-h-[46px]'
    : showPreview
      ? 'min-h-[66px]'
      : 'min-h-[50px]';
  const isTinyIndicator =
    indicatorStyle === 8 || indicatorStyle === 9 || indicatorStyle === 10;
  const hasIndicators = Boolean(progress.expense || progress.checklist);

  const expensePill = progress.expense ? (
    <ProgressPill
      variant="expense"
      styleId={indicatorStyle}
      percent={expPct}
      currency={progress.expense.currency}
      checked={progress.expense.checked}
      total={progress.expense.total}
      title={`Expense (${progress.expense.checked}/${progress.expense.total}): ${formatExpenseAmount(
        progress.expense.settledAmount,
        progress.expense.currency
      )} / ${formatExpenseAmount(
        progress.expense.totalAmount,
        progress.expense.currency
      )}`}
    />
  ) : null;

  const checklistPill = progress.checklist ? (
    <ProgressPill
      variant="checklist"
      styleId={indicatorStyle}
      percent={checkPct}
      checked={progress.checklist.checked}
      total={progress.checklist.total}
      title={`Checklist: ${progress.checklist.checked}/${progress.checklist.total} (${checkPct}%)`}
    />
  ) : null;

  const cardInner = (
    <>
      {/* Small start-edge vertical color accent line */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 w-[3.5px] rounded-r-full ${
          showPreview ? 'h-[20px]' : 'h-[16px]'
        } ${colorDot ?? 'bg-slate-400/75 dark:bg-slate-500/75'}`}
      />
      <div
        className={`h-full ${minRowHeightClass} pl-[10px] pr-[6px] ${
          compact ? 'py-[4px]' : 'py-[5px]'
        } flex items-center justify-between gap-[6px] min-w-0`}
      >
        <div className="flex flex-col justify-center gap-[2px] min-w-0 flex-1">
          {/* Line 1: title + star/lock shifted flush left */}
          <div
            className={`${
              !isTinyIndicator && hasIndicators
                ? 'min-h-[18px] items-start'
                : 'h-[18px] items-center'
            } flex gap-[4px] min-w-0`}
          >
            {selectMode && (
              <span
                className={`text-emerald-600 dark:text-emerald-400 shrink-0 ${
                  !isTinyIndicator && hasIndicators ? 'mt-[2px]' : ''
                }`}
              >
                {isChecked ? (
                  <CheckSquare className="w-3.5 h-3.5" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-slate-400" />
                )}
              </span>
            )}
            <h3
              className={`font-display text-[12.5px] font-bold tracking-[-0.012em] text-slate-900 dark:text-zinc-50 leading-[18px] ${
                !isTinyIndicator && hasIndicators
                  ? 'line-clamp-2 break-words'
                  : 'truncate'
              }`}
            >
              {hideNoteTitle
                ? '••••••••'
                : note.unreadable
                  ? note.title || 'Unreadable Encrypted Note'
                  : note.title || 'Untitled Note'}
            </h3>
            {note.favorite && (
              <Star
                className={`w-3 h-3 text-amber-500 fill-amber-500 shrink-0 ${
                  !isTinyIndicator && hasIndicators ? 'mt-[3px]' : ''
                }`}
              />
            )}
            {(note.locked || note.unreadable) && (
              <Lock
                className={`w-3 h-3 shrink-0 ${
                  !isTinyIndicator && hasIndicators ? 'mt-[3px]' : ''
                } ${
                  note.unreadable
                    ? 'text-amber-500'
                    : 'text-slate-500 dark:text-zinc-400'
                }`}
              />
            )}
          </div>

          {/* Line 2: 1-line preview aligned flush beneath title */}
          {showPreview && (
            <div className="flex items-center gap-[4px] min-w-0">
              {selectMode && (
                <span aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              )}
              <p
                className={`text-[11px] text-slate-500 dark:text-zinc-400 truncate leading-[16px] min-w-0 flex-1 transition-opacity ${
                  privacyMode ? 'blur-xs group-hover:blur-none select-none' : ''
                }`}
              >
                {preview}
              </p>
            </div>
          )}

          {/* Line 3: pin + date pill + notebook chip + borderless colored tags (+ tiny indicators for 8/9/10) */}
          <div
            className={
              isTinyIndicator
                ? 'min-h-[16px] flex flex-wrap items-center gap-x-[4px] gap-y-[3px] min-w-0'
                : 'h-[16px] flex items-center gap-[4px] min-w-0 overflow-hidden'
            }
          >
            {selectMode && (
              <span aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
            )}
            {showUnpinButton && !selectMode && onTogglePinNote && note.pinned ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePinNote(note.id);
                }}
                title="Unpin note"
                aria-label={`Unpin ${note.title || 'Untitled Note'}`}
                className="w-[12px] h-[16px] flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400 hover:text-rose-500 dark:hover:text-rose-400 transition-colors"
              >
                <Pin className="w-[11px] h-[11px] fill-current" />
              </button>
            ) : note.pinned ? (
              <span
                aria-hidden="true"
                className="w-[12px] h-[16px] flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400"
              >
                <Pin className="w-[11px] h-[11px] fill-current" />
              </span>
            ) : null}
            <span className="px-1.5 py-[1px] rounded-full bg-slate-100/95 dark:bg-zinc-800/90 text-[9.5px] font-semibold leading-none text-slate-600 dark:text-zinc-400 shrink-0 tabular-nums">
              {formatDateCompact(note.updatedAt)}
            </span>
            {notebook && noteNbColor && showNotebookChip && (
              <span
                className="h-[16px] px-[5px] rounded-[5px] text-[10px] font-semibold leading-none inline-flex items-center shrink-0"
                style={{
                  backgroundColor: `${noteNbColor.hex}18`,
                  color: noteNbColor.hex,
                  boxShadow: `inset 0 0 0 1px ${noteNbColor.hex}35`,
                }}
              >
                {notebook.name}
              </span>
            )}
            {note.tags.map((tag) => {
              const tagItem = tagMap.get(tag.toLowerCase());
              const tColor = resolveTagColorPreset(tagItem, tag);
              return (
                <span
                  key={tag}
                  className="h-[16px] text-[10px] font-semibold leading-none inline-flex items-center gap-0.5 shrink-0"
                  style={{ color: tColor.hex }}
                >
                  <TagIconBadge
                    iconId={tagItem?.iconId}
                    colorId={tagItem?.color}
                    name={tag}
                    size="xs"
                    className="[&_svg]:w-2.5 [&_svg]:h-2.5"
                  />
                  <span>{tag}</span>
                </span>
              );
            })}
            {isTinyIndicator && hasIndicators && (
              <span
                data-indicator-group="tiny"
                className="inline-flex items-center gap-[5px] shrink-0"
              >
                {expensePill}
                {checklistPill}
              </span>
            )}
          </div>
        </div>

        {/* Right side: vertically stacked progress badges flush right (styles 5, 6, 7) */}
        {!isTinyIndicator && hasIndicators && (
          <div
            data-indicator-group="normal"
            className="flex flex-col items-end justify-center gap-[4px] shrink-0"
          >
            {expensePill}
            {checklistPill}
          </div>
        )}
      </div>
    </>
  );

  if (isDock) {
    return (
      <div
        style={{
          contentVisibility: 'auto',
          containIntrinsicSize: `auto ${rowHeightPx}px`,
        }}
        className={`relative mx-1.5 mb-1.5 box-border rounded-[16px] border overflow-hidden m3-spring ${
          compact ? 'min-h-[46px] rounded-[14px] mb-1' : preview ? 'min-h-[66px]' : 'min-h-[50px]'
        } ${
          isChecked
            ? 'border-emerald-400/80 dark:border-emerald-600/80 shadow-xs'
            : selected
              ? 'border-emerald-400/75 dark:border-emerald-700/75 shadow-xs'
              : 'border-slate-200/85 dark:border-zinc-800/90 jl-border shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-emerald-300/80 dark:hover:border-zinc-700 hover:shadow-xs'
        }`}
      >
        <div
          role="button"
          tabIndex={0}
          aria-label={`Open note ${note.title || 'Untitled Note'}`}
          onClick={() => onCardClick(note.id, 'dock', selectMode)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onCardClick(note.id, 'dock', selectMode);
            }
          }}
          className={`relative group h-full ${minRowHeightClass} py-0 cursor-pointer transition-colors active:scale-[0.988] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--jl-primary)] ${
            isChecked
              ? 'bg-emerald-50/95 dark:bg-emerald-950/50'
              : selected
                ? 'bg-emerald-50/85 dark:bg-emerald-950/42'
                : 'bg-white dark:bg-zinc-900/95 jl-surface hover:bg-slate-50/70 dark:hover:bg-zinc-900'
          }`}
        >
          {cardInner}
        </div>
      </div>
    );
  }

  const swipeTray = !selectMode ? (
    <div className="w-full h-full flex items-stretch bg-slate-100 dark:bg-slate-800 border-l border-slate-200/80 dark:border-slate-700">
      {onMoveNotePosition && (
        <>
          <button
            type="button"
            disabled={isFirstInGroup}
            aria-label="Move note up"
            title="Move Up"
            onClick={(e) => {
              e.stopPropagation();
              onMoveNotePosition(note.id, 'up');
            }}
            className="flex-1 flex flex-col items-center justify-center gap-0.5 bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={isLastInGroup}
            aria-label="Move note down"
            title="Move Down"
            onClick={(e) => {
              e.stopPropagation();
              onMoveNotePosition(note.id, 'down');
            }}
            className="flex-1 flex flex-col items-center justify-center gap-0.5 bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-l border-slate-300/60 dark:border-slate-700 disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
        </>
      )}
      {onDuplicateNote && (
        <button
          type="button"
          aria-label="Duplicate note"
          title="Duplicate Note"
          onClick={(e) => {
            e.stopPropagation();
            onDuplicateNote(note.id);
            onSwipeOpenChange?.(note.id, false);
          }}
          className="flex-1 flex flex-col items-center justify-center gap-0.5 bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
      )}
      {onSoftDeleteNote && (
        <button
          type="button"
          aria-label="Delete note"
          title="Delete Note"
          onClick={(e) => {
            e.stopPropagation();
            onSoftDeleteNote(note.id);
            onSwipeOpenChange?.(note.id, false);
          }}
          className="flex-1 flex flex-col items-center justify-center gap-0.5 bg-rose-600 hover:bg-rose-700 text-white transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  ) : null;

  return (
      <div
        style={{
          contentVisibility: openRowMenu ? 'visible' : 'auto',
          containIntrinsicSize: `auto ${rowHeightPx}px`,
          ...(initialStaggerDelayMs > 0
            ? ({ '--jl-stagger-delay': `${initialStaggerDelayMs}ms` } as React.CSSProperties)
            : undefined),
        }}
        className={`relative mx-1.5 box-border ${
          initialStaggerDelayMs > 0 ? 'jl-list-stagger-item' : ''
        } ${
          compact ? 'mb-1 min-h-[46px]' : preview ? 'mb-1.5 min-h-[66px]' : 'mb-1.5 min-h-[50px]'
        }`}
      >
      <NoteRippleRow
        onClick={() => onCardClick(note.id, 'list', selectMode)}
        onOpenActionsMenu={
          onOpenActionsMenu
            ? (cx, cy) => onOpenActionsMenu(note.id, cx, cy)
            : undefined
        }
        swipedOpen={swipedOpen}
        onSwipeOpenChange={(open) => onSwipeOpenChange?.(note.id, open)}
        swipeTray={swipeTray}
        swipeWidthPx={140}
        outerClassName={`${compact ? 'rounded-[14px]' : 'rounded-[16px]'} border m3-spring ${
          selectMode && isChecked
            ? 'border-emerald-400/80 dark:border-emerald-600/80 shadow-xs'
            : selected
              ? 'border-emerald-400/75 dark:border-emerald-700/75 shadow-xs'
              : compact
                ? 'border-slate-200/85 dark:border-zinc-800/90 jl-border shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-emerald-300/80 dark:hover:border-zinc-700 hover:shadow-xs'
                : 'border-slate-200/85 dark:border-zinc-800/90 jl-border shadow-[0_1px_4px_rgba(15,23,42,0.04)] hover:border-emerald-300/80 dark:hover:border-zinc-700 hover:shadow-xs'
        }`}
        className={`group p-0 cursor-pointer active:scale-[0.988] ${
          selectMode && isChecked
            ? 'bg-emerald-50/95 dark:bg-emerald-950/50'
            : selected
              ? 'bg-emerald-50/85 dark:bg-emerald-950/42'
              : 'bg-white dark:bg-zinc-900/95 jl-surface'
        }`}
      >
        {cardInner}
      </NoteRippleRow>

      {openRowMenu && !selectMode && (
        <div
          ref={rowMenuRef}
          onClick={(e) => e.stopPropagation()}
          style={{
            left: `${openRowMenu.left}px`,
            ...(typeof openRowMenu.top === 'number'
              ? { top: `${openRowMenu.top}px` }
              : { bottom: `${openRowMenu.bottom}px` }),
          }}
          className="fixed w-[172px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-1 z-[80]"
        >
          {onMoveNotePosition && (
            <>
              <div className="px-2.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                Change Position
              </div>
              <button
                type="button"
                disabled={isFirstInGroup}
                onClick={() => {
                  onMoveNotePosition(note.id, 'up');
                  onCloseRowMenu?.();
                }}
                className="w-full px-2.5 py-1.5 text-left text-xs flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none"
              >
                <ArrowUp className="w-3.5 h-3.5 text-slate-500" />
                <span>Move Up</span>
              </button>
              <button
                type="button"
                disabled={isLastInGroup}
                onClick={() => {
                  onMoveNotePosition(note.id, 'down');
                  onCloseRowMenu?.();
                }}
                className="w-full px-2.5 py-1.5 text-left text-xs flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none"
              >
                <ArrowDown className="w-3.5 h-3.5 text-slate-500" />
                <span>Move Down</span>
              </button>
              {groupLength > 2 && (
                <div className="flex items-center gap-1 px-2 py-1 border-b border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={isFirstInGroup}
                    onClick={() => {
                      onMoveNotePosition(note.id, 'top');
                      onCloseRowMenu?.();
                    }}
                    className="flex-1 h-6 px-1.5 rounded bg-slate-50 dark:bg-slate-800/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-[10.5px] font-medium text-slate-600 dark:text-slate-300 inline-flex items-center justify-center gap-1 disabled:opacity-35 disabled:pointer-events-none"
                  >
                    <ChevronsUp className="w-3 h-3" />
                    <span>Top</span>
                  </button>
                  <button
                    type="button"
                    disabled={isLastInGroup}
                    onClick={() => {
                      onMoveNotePosition(note.id, 'bottom');
                      onCloseRowMenu?.();
                    }}
                    className="flex-1 h-6 px-1.5 rounded bg-slate-50 dark:bg-slate-800/80 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-[10.5px] font-medium text-slate-600 dark:text-slate-300 inline-flex items-center justify-center gap-1 disabled:opacity-35 disabled:pointer-events-none"
                  >
                    <ChevronsDown className="w-3 h-3" />
                    <span>Bottom</span>
                  </button>
                </div>
              )}
            </>
          )}

          {onTogglePinNote && (
            <button
              type="button"
              onClick={() => {
                onTogglePinNote(note.id);
                onCloseRowMenu?.();
              }}
              className="w-full px-2.5 py-1.5 text-left text-xs flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Pin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{note.pinned ? 'Unpin Note' : 'Pin Note'}</span>
            </button>
          )}

          {onDuplicateNote && (
            <button
              type="button"
              onClick={() => {
                onDuplicateNote(note.id);
                onCloseRowMenu?.();
              }}
              className="w-full px-2.5 py-1.5 text-left text-xs flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Copy className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Duplicate Note</span>
            </button>
          )}

          {onSoftDeleteNote && (
            <button
              type="button"
              onClick={() => {
                onSoftDeleteNote(note.id);
                onCloseRowMenu?.();
              }}
              className="w-full px-2.5 py-1.5 text-left text-xs flex items-center gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Note</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
});

export const NoteList = React.memo(function NoteList({
  heading,
  contextKind = 'all_notes',
  contextColor = null,
  contextNotebook = null,
  contextTag = null,
  backTooltip = 'Go back',
  notes,
  notebooks,
  notebookViewMode = 'covers',
  selectedNoteId,
  sortBy,
  compact,
  indicatorStyle: controlledIndicatorStyle,
  hideNoteTitle = false,
  privacyMode = false,
  onToggleCompact,
  onIndicatorStyleChange,
  onSortChange,
  onSelectNote,
  onCreateNote,
  onDuplicateNote,
  onMoveNotePosition,
  onTogglePinNote,
  onSoftDeleteNote,
  onBatchUpdateNotes,
  onBatchDuplicateNotes,
  onBatchMergeNotes,
  onBatchSoftDeleteNotes,
  onBack,
  headerSlotEl = null,
  onSelectModeChange,
  dockPage: controlledDockPage,
  onDockPageChange,
  tags = [],
  notebookCounts = {},
  tagCounts = {},
  colorCounts = {},
  workspaces = [],
  activeWorkspaceId,
  workspaceNoteCounts = {},
  pinnedNotes: allWorkspacePinnedNotes,
  calendarNotes,
  remindersCount = 0,
  deletedCount = 0,
  theme = 'light',
  onToggleTheme,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onRequestDeleteWorkspace,
  onSelectAllNotes,
  onSelectFavorites,
  onSelectNotebook,
  onSelectTag,
  onSelectColor,
  onOpenNotebooksManager,
  onOpenTagsManager,
  onSelectDayNotes,
  onOpenOrCreateDayNote,
  onSelectReminders,
  onSelectSyncBackup,
  onSelectBin,
  onSelectSettings,
}: Props) {
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [indicatorMenuOpen, setIndicatorMenuOpen] = useState(false);
  const [internalIndicatorStyle, setInternalIndicatorStyle] =
    useState<NoteIndicatorStyleId>(DEFAULT_INDICATOR_STYLE);
  const indicatorStyle = normalizeIndicatorStyle(
    controlledIndicatorStyle ?? internalIndicatorStyle
  );
  const handleSelectIndicatorStyle = useCallback(
    (nextStyle: NoteIndicatorStyleId) => {
      if (controlledIndicatorStyle === undefined) {
        setInternalIndicatorStyle(nextStyle);
      }
      onIndicatorStyleChange?.(nextStyle);
    },
    [controlledIndicatorStyle, onIndicatorStyleChange]
  );
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [quickStatusFilter, setQuickStatusFilter] = useState<
    'all' | 'vaulted' | 'pinned' | 'favorites'
  >('all');
  const [quickBlockFilter, setQuickBlockFilter] = useState<
    'all' | 'tasks' | 'media'
  >('all');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const [swipedNoteId, setSwipedNoteId] = useState<string | null>(null);
  const [uncontrolledDockPage, setUncontrolledDockPage] = useState<
    'calendar' | 'tags' | 'notebooks' | 'pinned' | null
  >(null);
  const dockPage =
    controlledDockPage !== undefined ? controlledDockPage : uncontrolledDockPage;
  const setDockPage = (
    next:
      | ('calendar' | 'tags' | 'notebooks' | 'pinned' | null)
      | ((
          prev: 'calendar' | 'tags' | 'notebooks' | 'pinned' | null
        ) => 'calendar' | 'tags' | 'notebooks' | 'pinned' | null)
  ) => {
    const resolved = typeof next === 'function' ? next(dockPage) : next;
    if (resolved === dockPage) return;
    if (onDockPageChange) {
      onDockPageChange(resolved);
    } else {
      setUncontrolledDockPage(resolved);
    }
  };

  const onSelectModeChangeRef = useRef(onSelectModeChange);
  onSelectModeChangeRef.current = onSelectModeChange;
  const lastSelectModeActiveRef = useRef<boolean | null>(null);

  useEffect(() => {
    const active = Boolean((!dockPage || dockPage === 'pinned') && selectMode);
    if (lastSelectModeActiveRef.current !== active) {
      lastSelectModeActiveRef.current = active;
      onSelectModeChangeRef.current?.(active);
    }
  }, [dockPage, selectMode]);

  useEffect(() => {
    return () => {
      if (lastSelectModeActiveRef.current) {
        lastSelectModeActiveRef.current = false;
        onSelectModeChangeRef.current?.(false);
      }
    };
  }, []);
  const [dockFilterQuery, setDockFilterQuery] = useState('');
  const [calendarExpanded, setCalendarExpanded] = useState(false);
  const todayIso = useMemo(() => formatLocalIsoDate(new Date()), []);
  const [calCursor, setCalCursor] = useState(() => new Date());
  const [selectedCalIso, setSelectedCalIso] = useState<string>(todayIso);
  const [openRowMenu, setOpenRowMenu] = useState<{
    noteId: string;
    top?: number;
    bottom?: number;
    left: number;
  } | null>(null);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const indicatorMenuRef = useRef<HTMLDivElement | null>(null);
  const moveMenuRef = useRef<HTMLDivElement | null>(null);
  const rowMenuRef = useRef<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const notebookMap = useMemo(
    () => new Map(notebooks.map((nb) => [nb.id, nb])),
    [notebooks]
  );
  const tagMap = useMemo(
    () => new Map(tags.filter((t) => !t.deletedAt).map((t) => [normalizeTagKey(t.name), t])),
    [tags]
  );

  useEffect(() => {
    const validSet = new Set([
      ...notes.map((n) => n.id),
      ...(allWorkspacePinnedNotes ?? []).map((n) => n.id),
    ]);
    setSelectedIds((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.filter((id) => validSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [notes, allWorkspacePinnedNotes]);

  // Reset search filter & exit selection when switching to non-selectable dock pages
  useEffect(() => {
    setDockFilterQuery((prev) => (prev === '' ? prev : ''));
    if (dockPage && dockPage !== 'pinned') {
      setSelectMode((prev) => (prev ? false : prev));
      setSelectedIds((prev) => (prev.length === 0 ? prev : []));
      setMoveMenuOpen((prev) => (prev ? false : prev));
    }
  }, [dockPage]);

  // Close in-panel page whenever the user navigates to a new filter context externally (e.g. Sidebar)
  useEffect(() => {
    setDockPage(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextKind, contextNotebook?.id, contextTag?.name, contextColor]);

  useEffect(() => {
    if (!openRowMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        rowMenuRef.current &&
        !rowMenuRef.current.contains(e.target as Node)
      ) {
        setOpenRowMenu(null);
      }
    };
    const onScrollOrResize = () => setOpenRowMenu(null);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [openRowMenu]);

  useEffect(() => {
    if (!sortMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [sortMenuOpen]);

  useEffect(() => {
    if (!indicatorMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        indicatorMenuRef.current &&
        !indicatorMenuRef.current.contains(e.target as Node)
      ) {
        setIndicatorMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [indicatorMenuOpen]);

  useEffect(() => {
    if (!moveMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (moveMenuRef.current && !moveMenuRef.current.contains(e.target as Node)) {
        setMoveMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [moveMenuOpen]);

  const toggleSelectNoteId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const hasAnimatedInitialListRef = useRef(false);
  const visitedDockTabsRef = useRef<Set<'notebooks' | 'tags' | 'calendar' | 'pinned'>>(
    new Set()
  );
  if (dockPage) {
    visitedDockTabsRef.current.add(dockPage);
  }
  const tabScrollContainerRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const tabScrollPositionsRef = useRef<Map<string, number>>(new Map());
  const activeViewKey = dockPage ?? 'notes';

  const handleTabScroll = useCallback(
    (tabKey: string, e: React.UIEvent<HTMLDivElement>) => {
      tabScrollPositionsRef.current.set(tabKey, e.currentTarget.scrollTop);
    },
    []
  );

  useEffect(() => {
    const el = tabScrollContainerRefs.current[activeViewKey];
    const saved = tabScrollPositionsRef.current.get(activeViewKey) ?? 0;
    if (el && saved > 0 && typeof window !== 'undefined') {
      const rafId = window.requestAnimationFrame(() => {
        if (el) el.scrollTop = saved;
      });
      return () => window.cancelAnimationFrame(rafId);
    }
    return undefined;
  }, [activeViewKey]);

  const matchesQuickBlock = (
    n: NoteItem,
    blockFilter: 'tasks' | 'media'
  ): boolean => {
    const c = n.content || '';
    if (blockFilter === 'tasks') {
      return (
        c.includes(':::expense') ||
        c.includes('- [ ]') ||
        c.includes('- [x]') ||
        c.includes('- [X]')
      );
    }
    return (
      c.includes(':::sketch') ||
      c.includes(':::voice') ||
      c.includes(':::mindmap') ||
      c.includes(':::canvas') ||
      c.includes(':::network') ||
      c.includes(':::video')
    );
  };

  // Pre-bucket & pre-partition sorted arrays so switching single filter tabs/chips is O(1).
  const preBucketedNotes = useMemo(() => {
    const all: NoteItem[] = [];
    const pinned: NoteItem[] = [];
    const favorites: NoteItem[] = [];
    const vaulted: NoteItem[] = [];
    const tasks: NoteItem[] = [];
    const media: NoteItem[] = [];

    for (const n of notes) {
      all.push(n);
      if (n.pinned) pinned.push(n);
      if (n.favorite) favorites.push(n);
      if (n.locked) vaulted.push(n);
      if (matchesQuickBlock(n, 'tasks')) tasks.push(n);
      if (matchesQuickBlock(n, 'media')) media.push(n);
    }

    return {
      buckets: {
        all,
        pinned,
        favorites,
        vaulted,
        tasks,
        media,
      },
      partitions: {
        all: partitionPinnedAndRegularNotes(all),
        pinned: partitionPinnedAndRegularNotes(pinned),
        favorites: partitionPinnedAndRegularNotes(favorites),
        vaulted: partitionPinnedAndRegularNotes(vaulted),
        tasks: partitionPinnedAndRegularNotes(tasks),
        media: partitionPinnedAndRegularNotes(media),
      },
    };
  }, [notes]);

  const matchesQuickFilters = (n: NoteItem) => {
    if (quickStatusFilter === 'vaulted' && !n.locked) return false;
    if (quickStatusFilter === 'pinned' && !n.pinned) return false;
    if (quickStatusFilter === 'favorites' && !n.favorite) return false;
    if (quickBlockFilter !== 'all' && !matchesQuickBlock(n, quickBlockFilter)) {
      return false;
    }
    return true;
  };

  const {
    displayedNotes,
    pinnedNotes,
    regularNotes,
    orderedNotes,
    groupIndexMap,
  } = useMemo(() => {
    if (quickBlockFilter === 'all') {
      return {
        displayedNotes: preBucketedNotes.buckets[quickStatusFilter],
        ...preBucketedNotes.partitions[quickStatusFilter],
      };
    }
    if (quickStatusFilter === 'all') {
      return {
        displayedNotes: preBucketedNotes.buckets[quickBlockFilter],
        ...preBucketedNotes.partitions[quickBlockFilter],
      };
    }
    const baseBucket = preBucketedNotes.buckets[quickStatusFilter];
    const intersected = baseBucket.filter((n) =>
      matchesQuickBlock(n, quickBlockFilter)
    );
    return {
      displayedNotes: intersected,
      ...partitionPinnedAndRegularNotes(intersected),
    };
  }, [preBucketedNotes, quickStatusFilter, quickBlockFilter]);

  useEffect(() => {
    if (!hasAnimatedInitialListRef.current && orderedNotes.length > 0) {
      hasAnimatedInitialListRef.current = true;
    }
  }, [orderedNotes.length]);

  const activeQuickFilterCount =
    (quickStatusFilter !== 'all' ? 1 : 0) + (quickBlockFilter !== 'all' ? 1 : 0);

  const rawDockPinnedList =
    allWorkspacePinnedNotes && allWorkspacePinnedNotes.length > 0
      ? allWorkspacePinnedNotes
      : pinnedNotes;

  const dockPinnedList = useMemo(() => {
    const filtered =
      quickStatusFilter === 'all' && quickBlockFilter === 'all'
        ? [...rawDockPinnedList]
        : rawDockPinnedList.filter(matchesQuickFilters);
    filtered.sort((a, b) => {
      if (sortBy === 'title') {
        return (a.title || '').localeCompare(b.title || '');
      }
      if (sortBy === 'created') {
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });
    return filtered;
  }, [rawDockPinnedList, quickStatusFilter, quickBlockFilter, sortBy]);

  const activeSelectableNotes =
    dockPage === 'pinned' ? dockPinnedList : displayedNotes;

  const handleSelectAll = () => {
    setSelectedIds(activeSelectableNotes.map((n) => n.id));
  };

  const handleDeselectAll = () => {
    setSelectedIds([]);
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds([]);
    setMoveMenuOpen(false);
  };

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const [lazyProgressTicks, setLazyProgressTicks] = useState<
    Record<string, number>
  >({});
  const handleNotifyLazyProgressReady = useCallback((noteId: string) => {
    setLazyProgressTicks((prev) => ({
      ...prev,
      [noteId]: (prev[noteId] ?? 0) + 1,
    }));
  }, []);

  const onSelectNoteRef = useRef(onSelectNote);
  onSelectNoteRef.current = onSelectNote;
  const setDockPageRef = useRef(setDockPage);
  setDockPageRef.current = setDockPage;
  const selectModeRef = useRef(selectMode);
  selectModeRef.current = selectMode;
  const onTogglePinNoteRef = useRef(onTogglePinNote);
  onTogglePinNoteRef.current = onTogglePinNote;
  const onMoveNotePositionRef = useRef(onMoveNotePosition);
  onMoveNotePositionRef.current = onMoveNotePosition;
  const onDuplicateNoteRef = useRef(onDuplicateNote);
  onDuplicateNoteRef.current = onDuplicateNote;
  const onSoftDeleteNoteRef = useRef(onSoftDeleteNote);
  onSoftDeleteNoteRef.current = onSoftDeleteNote;

  const handleCardClick = useCallback(
    (noteId: string, variant: 'list' | 'dock', allowSelect: boolean) => {
      if (allowSelect && selectModeRef.current) {
        setSelectedIds((prev) =>
          prev.includes(noteId)
            ? prev.filter((item) => item !== noteId)
            : [...prev, noteId]
        );
        return;
      }
      onSelectNoteRef.current(noteId);
      if (variant === 'dock') {
        setDockPageRef.current(null);
      }
    },
    []
  );

  const handleCardOpenActionsMenu = useCallback(
    (noteId: string, clientX: number, clientY: number) => {
      if (selectModeRef.current) return;
      setSwipedNoteId(null);
      const menuWidth = 172;
      const estimatedHeight = 230;
      const spaceBelow = window.innerHeight - clientY;
      const openUpward =
        spaceBelow < estimatedHeight && clientY > estimatedHeight;
      const left = Math.max(
        8,
        Math.min(clientX - menuWidth / 2, window.innerWidth - menuWidth - 8)
      );
      setOpenRowMenu({
        noteId,
        left,
        ...(openUpward
          ? { bottom: window.innerHeight - clientY + 6 }
          : { top: clientY + 6 }),
      });
    },
    []
  );

  const handleCardSwipeOpenChange = useCallback(
    (noteId: string, open: boolean) => {
      setSwipedNoteId(open ? noteId : null);
    },
    []
  );

  const handleCardTogglePin = useCallback((noteId: string) => {
    onTogglePinNoteRef.current?.(noteId);
  }, []);

  const handleCardMovePosition = useCallback(
    (noteId: string, direction: 'up' | 'down' | 'top' | 'bottom') => {
      onMoveNotePositionRef.current?.(noteId, direction);
    },
    []
  );

  const handleCardDuplicate = useCallback((noteId: string) => {
    onDuplicateNoteRef.current?.(noteId);
  }, []);

  const handleCardSoftDelete = useCallback((noteId: string) => {
    onSoftDeleteNoteRef.current(noteId);
  }, []);

  const handleCloseRowMenu = useCallback(() => {
    setOpenRowMenu(null);
  }, []);

  const activeSelectedNote =
    notes.find((n) => n.id === selectedNoteId) ??
    dockPinnedList.find((n) => n.id === selectedNoteId) ??
    null;

  const renderStandardDockNoteCard = (
    item: NoteItem,
    options?: { showUnpinButton?: boolean; allowSelect?: boolean }
  ) => {
    const isSelectable = Boolean(options?.allowSelect && selectMode);
    const noteNotebook = item.notebookId
      ? (notebookMap.get(item.notebookId) ?? null)
      : null;
    return (
      <NoteCard
        key={item.id}
        variant="dock"
        note={item}
        selected={item.id === selectedNoteId}
        compact={compact}
        indicatorStyle={indicatorStyle}
        swipedOpen={false}
        selectMode={isSelectable}
        isChecked={isSelectable && selectedIdSet.has(item.id)}
        hideNoteTitle={hideNoteTitle}
        privacyMode={privacyMode}
        showUnpinButton={Boolean(options?.showUnpinButton)}
        showNotebookChip
        notebook={noteNotebook}
        tagMap={tagMap}
        isFirstInGroup
        isLastInGroup
        groupLength={1}
        openRowMenu={null}
        lazyProgressTick={lazyProgressTicks[item.id] ?? 0}
        onCardClick={handleCardClick}
        onTogglePinNote={onTogglePinNote ? handleCardTogglePin : undefined}
        onNotifyLazyProgressReady={handleNotifyLazyProgressReady}
      />
    );
  };

  const renderSectionControls = () => (
    <div className="flex items-center gap-1 shrink-0">
      <TooltipHint
        label={
          activeQuickFilterCount > 0
            ? `Filters (${activeQuickFilterCount} active)`
            : 'Filter & Sort Sheet'
        }
        description="Filter notes by vaulted, pinned, favorites, checklists, or sketches"
      >
        <button
          type="button"
          onClick={() => setFilterSheetOpen(true)}
          aria-label="Open filter and sort sheet"
          className={`relative h-[22px] px-2 rounded-full inline-flex items-center gap-1 text-[10.5px] font-bold m3-spring active:scale-90 ${
            activeQuickFilterCount > 0
              ? 'jl-primary-btn shadow-2xs'
              : 'bg-[var(--jl-surface-container)] hover:bg-[var(--jl-surface-container-high)] text-[var(--jl-on-surface)] border border-[var(--jl-outline-variant)]'
          }`}
        >
          <SlidersHorizontal className="w-3 h-3 shrink-0" />
          <span>Filter</span>
          {activeQuickFilterCount > 0 && (
            <span className="min-w-[14px] h-[14px] px-1 rounded-full bg-[var(--jl-accent)] text-[var(--jl-on-accent)] text-[9px] font-black inline-flex items-center justify-center leading-none tabular-nums">
              {activeQuickFilterCount}
            </span>
          )}
        </button>
      </TooltipHint>

      <TooltipHint
        label={selectMode ? 'Exit Multi-Select' : 'Multi-Select Notes'}
        description="Select All, Deselect All, batch move, pin, merge, or delete notes"
      >
        <button
          type="button"
          onClick={() => {
            if (selectMode) {
              exitSelectMode();
            } else {
              setSelectMode(true);
            }
          }}
          aria-label="Toggle multi-select mode"
          className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
            selectMode
              ? 'jl-primary-btn'
              : 'text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container-high)]'
          }`}
        >
          <CheckSquare className="w-3.5 h-3.5" />
        </button>
      </TooltipHint>

      <div ref={sortMenuRef} className="relative">
        <TooltipHint
          label="Sort Notes"
          description={`Currently sorted by ${sortBy}`}
        >
          <button
            type="button"
            onClick={() => setSortMenuOpen((v) => !v)}
            aria-label="Sort notes"
            className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
              sortMenuOpen
                ? 'bg-[var(--jl-surface-container-high)] text-[var(--jl-heading)]'
                : 'text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container-high)]'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
          </button>
        </TooltipHint>

        {sortMenuOpen && (
          <div className="absolute right-0 top-full mt-1.5 w-40 rounded-xl border jl-panel-card shadow-xl py-1 z-50">
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
              Sort By
            </div>
            {(
              [
                { id: 'updated', label: 'Last Edited' },
                { id: 'created', label: 'Date Created' },
                { id: 'title', label: 'Title (A–Z)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onSortChange(opt.id);
                  setSortMenuOpen(false);
                }}
                className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between transition-colors ${
                  sortBy === opt.id
                    ? 'jl-tonal-chip font-semibold'
                    : 'text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                }`}
              >
                <span>{opt.label}</span>
                {sortBy === opt.id && <Check className="w-3.5 h-3.5" />}
              </button>
            ))}
          </div>
        )}
      </div>

      <div ref={indicatorMenuRef} className="relative">
        <TooltipHint
          label="Indicator style"
          description="Choose how ₹ and ✓ progress chips look on note cards"
        >
          <button
            type="button"
            onClick={() => {
              setSortMenuOpen(false);
              setIndicatorMenuOpen((v) => !v);
            }}
            aria-label="Indicator style"
            aria-haspopup="menu"
            aria-expanded={indicatorMenuOpen}
            className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
              indicatorMenuOpen
                ? 'bg-[var(--jl-surface-container-high)] text-[var(--jl-heading)]'
                : 'text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container-high)]'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
          </button>
        </TooltipHint>

        {indicatorMenuOpen && (
          <div
            role="menu"
            aria-label="Indicator style"
            className="absolute right-0 top-full mt-1.5 w-48 rounded-xl border jl-panel-card shadow-xl py-1 z-50"
          >
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
              Indicator style
            </div>
            {NOTE_INDICATOR_STYLES.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={indicatorStyle === opt.id}
                onClick={() => {
                  handleSelectIndicatorStyle(opt.id);
                  setIndicatorMenuOpen(false);
                }}
                className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between transition-colors ${
                  indicatorStyle === opt.id
                    ? 'jl-tonal-chip font-semibold'
                    : 'text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                }`}
              >
                <span>{opt.label}</span>
                {indicatorStyle === opt.id && <Check className="w-3.5 h-3.5" />}
              </button>
            ))}
          </div>
        )}
      </div>

      <TooltipHint
        label={compact ? 'Detailed Cards' : 'Compact Rows'}
        description={
          compact
            ? 'Switch to 2-line preview cards'
            : 'Switch to ultra-compact single-line rows'
        }
      >
        <button
          type="button"
          onClick={onToggleCompact}
          aria-label="Toggle compact note list"
          className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
            compact
              ? 'bg-[var(--jl-surface-container-high)] text-[var(--jl-heading)]'
              : 'text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container-high)]'
          }`}
        >
          {compact ? (
            <LayoutList className="w-3.5 h-3.5" />
          ) : (
            <Rows3 className="w-3.5 h-3.5" />
          )}
        </button>
      </TooltipHint>
    </div>
  );

  const contextColorDot = getColorDot(contextColor);

  return (
    <div className="w-full md:w-76 lg:w-80 border-r border-[var(--jl-outline-variant)] jl-panel-bg flex flex-col h-full shrink-0">
      {!dockPage && onBack && (
        <div
          data-stitch-zone={
            contextKind === 'notebook' || contextKind === 'tag'
              ? 'craft'
              : undefined
          }
          className="px-1.5 pt-1.5 pb-0.5 shrink-0"
        >
          <div
            className={`px-2.5 py-2 rounded-[18px] border flex items-center justify-between gap-2 jl-stitch-box ${
              contextKind === 'favorites' || contextKind === 'notebook'
                ? 'jl-header-slab-accent'
                : 'jl-header-slab'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                {contextKind === 'notebook' &&
                  (contextNotebook ? (
                    <NotebookCoverArt
                      notebook={contextNotebook}
                      size="xs"
                      className="shadow-2xs ring-1 ring-[var(--jl-outline-variant)] jl-stitch-thumb"
                    />
                  ) : (
                    <M3Shape
                      shape="clover"
                      className="w-6.5 h-6.5 shrink-0"
                      fillClassName="text-[var(--jl-primary)]/15"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[var(--jl-on-primary-container)]" />
                    </M3Shape>
                  ))}
                {contextKind === 'favorites' && (
                  <M3Shape
                    shape="flower"
                    className="w-6.5 h-6.5 shrink-0"
                    fillClassName="text-[var(--jl-accent)]/20"
                  >
                    <Star className="w-3.5 h-3.5 text-[var(--jl-on-primary-container)] fill-current" />
                  </M3Shape>
                )}
                {contextKind === 'tag' &&
                  (contextTag ? (
                    <TagIconBadge
                      iconId={contextTag.iconId}
                      colorId={contextTag.color}
                      name={contextTag.name}
                      size="xs"
                    />
                  ) : (
                    <M3Shape
                      shape="soft-burst"
                      className="w-6.5 h-6.5 shrink-0"
                      fillClassName="text-[var(--jl-primary)]/15"
                    >
                      <Tag className="w-3.5 h-3.5 text-[var(--jl-primary)]" />
                    </M3Shape>
                  ))}
                {contextKind === 'color' && contextColorDot && (
                  <M3Shape
                    shape="flower"
                    className="w-6 h-6 shrink-0"
                    fillClassName={
                      NOTE_COLORS.find((c) => c.id === contextColor)?.fillClass ??
                      'text-emerald-400'
                    }
                  />
                )}
                <h2 className="font-display text-[13.5px] font-extrabold tracking-tight truncate">
                  {heading}
                </h2>
              </div>
            </div>
            <span className="min-w-[24px] h-6 px-2 rounded-full bg-[var(--jl-surface-card)] border border-[var(--jl-outline-variant)] text-[11px] font-bold text-[var(--jl-heading)] tabular-nums inline-flex items-center justify-center shrink-0">
              {notes.length}
            </span>
          </div>
        </div>
      )}

      {/* Contextual Multi-Select Header: Portaled into Top Navbar slot replacing Search + New */}
      {(!dockPage || dockPage === 'pinned') && selectMode && (() => {
        const selectionHeaderBar = (
          <div className="w-full h-9 px-2.5 rounded-full bg-emerald-100/90 dark:bg-emerald-950/85 border border-emerald-300/80 dark:border-emerald-800/80 flex items-center justify-between gap-1.5 min-w-0 shadow-xs m3-page-enter">
            <span className="text-[11.5px] font-extrabold text-emerald-900 dark:text-emerald-200 tabular-nums truncate pl-0.5">
              {selectedIds.length} of {activeSelectableNotes.length} selected
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleSelectAll}
                disabled={
                  activeSelectableNotes.length === 0 ||
                  selectedIds.length === activeSelectableNotes.length
                }
                className="h-6 px-2 rounded-full bg-white/95 dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 disabled:opacity-40 m3-spring active:scale-95 whitespace-nowrap"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={handleDeselectAll}
                disabled={selectedIds.length === 0}
                className="h-6 px-2 rounded-full bg-white/95 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-[10px] font-bold text-slate-600 dark:text-zinc-300 hover:bg-slate-50 disabled:opacity-40 m3-spring active:scale-95 whitespace-nowrap"
              >
                Deselect
              </button>
              <button
                type="button"
                onClick={exitSelectMode}
                aria-label="Close multi-select"
                title="Exit multi-select"
                className="w-6.5 h-6.5 rounded-full bg-white/90 dark:bg-zinc-900/90 text-slate-600 dark:text-zinc-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 flex items-center justify-center m3-spring active:scale-90 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );

        return (
          <>
            {headerSlotEl
              ? createPortal(selectionHeaderBar, headerSlotEl)
              : (
                  <div className="px-2 pt-1.5 pb-1 shrink-0">
                    {selectionHeaderBar}
                  </div>
                )}
          </>
        );
      })()}

      {/* Top Filter Chips Row (All, Pinned, Checklists, Media, Vaulted) */}
      {!dockPage && (
        <div
          role="group"
          aria-label="Quick note filters"
          className="px-2 pt-1.5 pb-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0"
        >
          {(
            [
              {
                id: 'all',
                label: 'All',
                active:
                  quickStatusFilter === 'all' && quickBlockFilter === 'all',
                onClick: () => {
                  setQuickStatusFilter('all');
                  setQuickBlockFilter('all');
                },
              },
              {
                id: 'pinned',
                label: 'Pinned',
                active: quickStatusFilter === 'pinned',
                onClick: () =>
                  setQuickStatusFilter((cur) =>
                    cur === 'pinned' ? 'all' : 'pinned'
                  ),
              },
              {
                id: 'tasks',
                label: 'Checklists',
                active: quickBlockFilter === 'tasks',
                onClick: () =>
                  setQuickBlockFilter((cur) =>
                    cur === 'tasks' ? 'all' : 'tasks'
                  ),
              },
              {
                id: 'media',
                label: 'Media',
                active: quickBlockFilter === 'media',
                onClick: () =>
                  setQuickBlockFilter((cur) =>
                    cur === 'media' ? 'all' : 'media'
                  ),
              },
              {
                id: 'vaulted',
                label: 'Vaulted',
                active: quickStatusFilter === 'vaulted',
                onClick: () =>
                  setQuickStatusFilter((cur) =>
                    cur === 'vaulted' ? 'all' : 'vaulted'
                  ),
              },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              aria-pressed={chip.active}
              onClick={chip.onClick}
              className={`h-7 px-2.5 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)] ${
                chip.active
                  ? 'jl-primary-btn shadow-2xs'
                  : 'bg-[var(--jl-surface-card)] border border-[var(--jl-outline-variant)] text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {(dockPage || visitedDockTabsRef.current.size > 0) && (
        /* Full-Height Material 3 Expressive In-Panel Pages — kept mounted once visited with per-tab scroll preservation */
        <div
          data-stitch-zone={
            dockPage === 'notebooks' ||
            dockPage === 'tags' ||
            dockPage === 'calendar'
              ? 'craft'
              : undefined
          }
          className={`${
            dockPage ? 'flex flex-1 min-h-0 flex-col overflow-hidden jl-panel-bg' : 'hidden'
          }`}
        >
          {/* 1. NOTEBOOKS FULL PAGE */}
          {(dockPage === 'notebooks' || visitedDockTabsRef.current.has('notebooks')) &&
            (() => {
              const isActiveTab = dockPage === 'notebooks';
              const q = dockFilterQuery.trim().toLowerCase();
              const activeNotebooks = notebooks.filter((nb) => !nb.deletedAt);
              const filteredNotebooks = q
                ? activeNotebooks.filter((nb) =>
                    nb.name.toLowerCase().includes(q)
                  )
                : activeNotebooks;

              return (
                <div
                  key="dock-tab-notebooks"
                  aria-hidden={!isActiveTab}
                  className={
                    isActiveTab
                      ? 'jl-tab-panel flex-1 min-h-0 flex flex-col overflow-hidden'
                      : 'hidden'
                  }
                >
                  {/* Token-driven Page Header Card */}
                  <div className="px-2 pt-2 pb-2 shrink-0">
                    <div className="px-2.5 py-2 rounded-[20px] border jl-header-slab-accent jl-stitch-box flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <M3Shape
                          shape="clover"
                          className="w-9 h-9 shrink-0 m3-shape-interactive"
                          fillClassName="text-[var(--jl-primary)]/15"
                        >
                          <BookOpen className="w-4 h-4 text-[var(--jl-on-primary-container)]" />
                        </M3Shape>
                        <div className="min-w-0">
                          <h2 className="font-display text-[15px] font-extrabold tracking-tight text-[var(--jl-on-primary-container)] leading-tight truncate">
                            Notebooks
                          </h2>
                          <p className="text-[11px] font-medium text-[var(--jl-on-primary-container)] opacity-80 tabular-nums">
                            {notebooks.length}{' '}
                            {notebooks.length === 1 ? 'notebook' : 'notebooks'}
                          </p>
                        </div>
                      </div>

                      {onOpenNotebooksManager && (
                        <button
                          type="button"
                          onClick={() => {
                            setDockPage(null);
                            onOpenNotebooksManager();
                          }}
                          className="h-8 px-3 rounded-full jl-primary-btn text-[11.5px] font-bold inline-flex items-center gap-1 shadow-xs shrink-0"
                        >
                          <span>Manage</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {notebooks.length > 5 && (
                    <div className="px-3 pb-2 shrink-0">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={dockFilterQuery}
                          onChange={(e) => setDockFilterQuery(e.target.value)}
                          placeholder="Filter notebooks…"
                          className="w-full h-9 pl-8.5 pr-8 rounded-full bg-white dark:bg-zinc-900 jl-surface border border-slate-200/85 dark:border-zinc-800 jl-border text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/60"
                        />
                        {dockFilterQuery && (
                          <button
                            type="button"
                            onClick={() => setDockFilterQuery('')}
                            aria-label="Clear filter"
                            className="w-5 h-5 rounded-full hover:bg-slate-200/80 dark:hover:bg-zinc-800 text-slate-400 flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div
                    ref={(el) => {
                      tabScrollContainerRefs.current.notebooks = el;
                    }}
                    onScroll={(e) => handleTabScroll('notebooks', e)}
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-4"
                  >
                    {filteredNotebooks.length > 0 ? (
                      <div className="grid grid-cols-3 gap-2">
                        {filteredNotebooks.map((nb) => {
                          const selected =
                            contextKind === 'notebook' &&
                            contextNotebook?.id === nb.id;
                          const nbColor = resolveNotebookColorPreset(nb);
                          const count = notebookCounts[nb.id] ?? 0;
                          return (
                            <button
                              key={nb.id}
                              type="button"
                              onClick={() => {
                                if (selected) {
                                  onSelectAllNotes?.();
                                } else {
                                  onSelectNotebook?.(nb.id);
                                }
                                setDockPage(null);
                              }}
                              style={
                                selected
                                  ? {
                                      backgroundColor: `${nbColor.hex}1c`,
                                      boxShadow: `inset 0 0 0 2px ${nbColor.hex}`,
                                    }
                                  : undefined
                              }
                              className={`group p-1.5 rounded-[18px] text-left flex flex-col gap-1.5 m3-spring active:scale-[0.95] border ${
                                selected
                                  ? 'border-transparent'
                                  : 'bg-white dark:bg-zinc-900/95 jl-surface border-slate-200/80 dark:border-zinc-800/85 jl-border hover:border-indigo-300/80 dark:hover:border-indigo-800/70 shadow-2xs'
                              }`}
                            >
                              <div className="relative w-full">
                                <NotebookCoverArt
                                  notebook={nb}
                                  size="card"
                                  className="rounded-[12px] shadow-xs group-hover:scale-[1.02] m3-spring"
                                />
                                <span className="absolute bottom-1 right-1 min-w-[18px] h-4.5 px-1 rounded-full text-[9.5px] font-extrabold tabular-nums inline-flex items-center justify-center bg-zinc-900/90 text-white">
                                  {count}
                                </span>
                              </div>
                              <span
                                className="text-[11px] font-bold truncate px-0.5 leading-tight w-full"
                                style={{
                                  color: selected ? nbColor.hex : undefined,
                                }}
                              >
                                {nb.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-4 gap-3">
                        <M3Shape
                          shape="clover"
                          className="w-16 h-16"
                          fillClassName="text-indigo-100 dark:text-indigo-950/80"
                        >
                          <BookOpen className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                        </M3Shape>
                        <div className="space-y-1">
                          <p className="font-display text-sm font-bold text-slate-800 dark:text-zinc-200">
                            {q ? 'No matching notebooks' : 'No notebooks yet'}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400">
                            {q
                              ? `Try a different search than "${dockFilterQuery}".`
                              : 'Group notes into notebooks with custom covers.'}
                          </p>
                        </div>
                        {!q && onOpenNotebooksManager && (
                          <button
                            type="button"
                            onClick={() => {
                              setDockPage(null);
                              onOpenNotebooksManager();
                            }}
                            className="h-9 px-4 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 m3-spring active:scale-95"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Create Notebook</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

          {/* 2. TAGS & COLOR FILTERS FULL PAGE */}
          {(dockPage === 'tags' || visitedDockTabsRef.current.has('tags')) &&
            (() => {
              const isActiveTab = dockPage === 'tags';
              const q = dockFilterQuery.trim().toLowerCase();
              const activeTags = tags.filter((t) => !t.deletedAt);
              const sortedTags = [...activeTags]
                .sort(
                  (a, b) =>
                    Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
                )
                .filter((t) => !q || t.name.toLowerCase().includes(q));

              return (
                <div
                  key="dock-tab-tags"
                  aria-hidden={!isActiveTab}
                  className={
                    isActiveTab
                      ? 'jl-tab-panel flex-1 min-h-0 flex flex-col overflow-hidden'
                      : 'hidden'
                  }
                >
                  {/* Token-driven Page Header Card */}
                  <div className="px-2 pt-2 pb-2 shrink-0">
                    <div className="px-2.5 py-2 rounded-[20px] border jl-header-slab-accent jl-stitch-box flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <M3Shape
                          shape="soft-burst"
                          className="w-9 h-9 shrink-0 m3-shape-interactive"
                          fillClassName="text-[var(--jl-primary)]/15"
                        >
                          <Tag className="w-4 h-4 text-[var(--jl-on-primary-container)]" />
                        </M3Shape>
                        <div className="min-w-0">
                          <h2 className="font-display text-[15px] font-extrabold tracking-tight text-[var(--jl-on-primary-container)] leading-tight truncate">
                            Tags
                          </h2>
                          <p className="text-[11px] font-medium text-[var(--jl-on-primary-container)] opacity-80 tabular-nums">
                            {tags.length} {tags.length === 1 ? 'tag' : 'tags'}
                          </p>
                        </div>
                      </div>

                      {onOpenTagsManager && (
                        <button
                          type="button"
                          onClick={() => {
                            setDockPage(null);
                            onOpenTagsManager();
                          }}
                          className="h-8 px-3 rounded-full jl-primary-btn text-[11.5px] font-bold inline-flex items-center gap-1 shadow-xs shrink-0"
                        >
                          <span>Manage</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    ref={(el) => {
                      tabScrollContainerRefs.current.tags = el;
                    }}
                    onScroll={(e) => handleTabScroll('tags', e)}
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-4 space-y-3"
                  >
                    {/* M3 Expressive Color Filter Card */}
                    {onSelectColor && (
                      <div className="p-3 rounded-[24px] bg-white dark:bg-zinc-900/95 jl-surface border border-slate-200/75 dark:border-zinc-800/80 jl-border space-y-2">
                        <div className="px-0.5 flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                            Color Labels
                          </span>
                          {contextKind === 'color' && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectAllNotes?.();
                                setDockPage(null);
                              }}
                              className="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          {NOTE_COLORS.map((c) => {
                            const selected =
                              contextKind === 'color' && contextColor === c.id;
                            const count = colorCounts[c.id] ?? 0;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                title={`${c.label} (${count} ${count === 1 ? 'note' : 'notes'})`}
                                onClick={() => {
                                  if (selected) {
                                    onSelectAllNotes?.();
                                  } else {
                                    onSelectColor(c.id);
                                  }
                                  setDockPage(null);
                                }}
                                className="flex items-center justify-center m3-spring hover:scale-110 active:scale-90"
                              >
                                {selected ? (
                                  <M3Shape
                                    shape="flower"
                                    className="w-[34px] h-[34px]"
                                    fillClassName={c.fillClass}
                                  >
                                    <span
                                      className={`text-[11px] font-extrabold leading-none tabular-nums ${c.textClass}`}
                                    >
                                      {count > 99 ? '99' : count}
                                    </span>
                                  </M3Shape>
                                ) : (
                                  <span
                                    className={`w-[30px] h-[30px] rounded-full ${c.dotClass} ${c.textClass} flex items-center justify-center shadow-2xs`}
                                  >
                                    <span
                                      className={`text-[11px] font-bold leading-none tabular-nums ${
                                        count > 0 ? 'opacity-100' : 'opacity-70'
                                      }`}
                                    >
                                      {count > 99 ? '99' : count}
                                    </span>
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {tags.length > 5 && (
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={dockFilterQuery}
                          onChange={(e) => setDockFilterQuery(e.target.value)}
                          placeholder="Filter tags…"
                          className="w-full h-9 pl-8.5 pr-8 rounded-full bg-white dark:bg-zinc-900 jl-surface border border-slate-200/85 dark:border-zinc-800 jl-border text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/60"
                        />
                        {dockFilterQuery && (
                          <button
                            type="button"
                            onClick={() => setDockFilterQuery('')}
                            aria-label="Clear filter"
                            className="w-5 h-5 rounded-full hover:bg-slate-200/80 dark:hover:bg-zinc-800 text-slate-400 flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Compact 2-Per-Row Borderless Tag Grid */}
                    {sortedTags.length > 0 ? (
                      <div className="grid grid-cols-2 gap-1.5">
                        {sortedTags.map((tag) => {
                          const selected =
                            contextKind === 'tag' &&
                            normalizeTagKey(contextTag?.name ?? '') ===
                              normalizeTagKey(tag.name);
                          const tagColor = resolveTagColorPreset(tag);
                          const count = getTagCountCaseInsensitive(
                            tagCounts,
                            tag.name
                          );
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              title={`${tag.name} (${count} ${count === 1 ? 'note' : 'notes'})`}
                              onClick={() => {
                                if (selected) {
                                  onSelectAllNotes?.();
                                } else {
                                  onSelectTag?.(tag.name);
                                }
                                setDockPage(null);
                              }}
                              style={
                                selected
                                  ? {
                                      backgroundColor: `${tagColor.hex}1c`,
                                    }
                                  : undefined
                              }
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-2xl text-left flex items-center justify-between gap-1.5 m3-spring active:scale-[0.97] ${
                                selected
                                  ? 'font-bold'
                                  : 'bg-white/95 dark:bg-zinc-900/95 jl-surface hover:bg-slate-100/90 dark:hover:bg-zinc-800/90 font-semibold'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <TagIconBadge
                                  iconId={tag.iconId}
                                  colorId={tag.color}
                                  name={tag.name}
                                  size="xs"
                                />
                                <span
                                  className="truncate text-[12px] font-bold leading-tight"
                                  style={{ color: tagColor.hex }}
                                >
                                  {tag.name}
                                </span>
                              </span>
                              <span className="flex items-center gap-1 shrink-0">
                                {tag.pinned && (
                                  <Pin
                                    className="w-2.5 h-2.5 shrink-0"
                                    style={{ color: tagColor.hex }}
                                  />
                                )}
                                <span
                                  className="min-w-[20px] h-5 px-1.5 rounded-full text-[10.5px] font-extrabold tabular-nums inline-flex items-center justify-center"
                                  style={{
                                    backgroundColor: `${tagColor.hex}18`,
                                    color: tagColor.hex,
                                  }}
                                >
                                  {count}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-10 flex flex-col items-center justify-center text-center px-4 gap-3">
                        <M3Shape
                          shape="soft-burst"
                          className="w-16 h-16"
                          fillClassName="text-teal-100 dark:text-teal-950/80"
                        >
                          <Tag className="w-6 h-6 text-teal-600 dark:text-teal-400" />
                        </M3Shape>
                        <div className="space-y-1">
                          <p className="font-display text-sm font-bold text-slate-800 dark:text-zinc-200">
                            {q ? 'No matching tags' : 'No tags yet'}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-zinc-400">
                            {q
                              ? `No tags found for "${dockFilterQuery}".`
                              : 'Create color-coded tags to cross-reference notes.'}
                          </p>
                        </div>
                        {!q && onOpenTagsManager && (
                          <button
                            type="button"
                            onClick={() => {
                              setDockPage(null);
                              onOpenTagsManager();
                            }}
                            className="h-9 px-4 rounded-full bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1.5 m3-spring active:scale-95"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Create Tag</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

          {/* 3. CALENDAR & DAY NOTES FULL PAGE */}
          {(dockPage === 'calendar' || visitedDockTabsRef.current.has('calendar')) &&
            (() => {
              const isActiveTab = dockPage === 'calendar';
              const calYear = calCursor.getFullYear();
              const calMonth = calCursor.getMonth();
              const monthName = calCursor.toLocaleDateString(undefined, {
                month: 'long',
                year: 'numeric',
              });
              const firstWeekday = new Date(calYear, calMonth, 1).getDay();
              const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
              const cells: Array<{ day: number; iso: string } | null> = [];
              for (let i = 0; i < firstWeekday; i++) cells.push(null);
              for (let d = 1; d <= daysInMonth; d++) {
                const iso = `${calYear}-${String(calMonth + 1).padStart(
                  2,
                  '0'
                )}-${String(d).padStart(2, '0')}`;
                cells.push({ day: d, iso });
              }
              const calendarSourceNotes = calendarNotes ?? notes;
              const notesByDate = new Map<string, NoteItem[]>();
              for (const n of calendarSourceNotes) {
                if (n.deletedAt) continue;
                const isoKey =
                  toLocalIsoDateKey(n.dayDate) ||
                  toLocalIsoDateKey(n.updatedAt);
                if (!isoKey) continue;
                const arr = notesByDate.get(isoKey) ?? [];
                arr.push(n);
                notesByDate.set(isoKey, arr);
              }
              const selectedDayNotes = notesByDate.get(selectedCalIso) ?? [];
              const selectedDateObj = new Date(`${selectedCalIso}T12:00:00`);
              const readableSelectedDate = Number.isNaN(
                selectedDateObj.getTime()
              )
                ? selectedCalIso
                : selectedDateObj.toLocaleDateString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  });

              return (
                <div
                  key="dock-tab-calendar"
                  aria-hidden={!isActiveTab}
                  className={
                    isActiveTab
                      ? 'jl-tab-panel flex-1 min-h-0 flex flex-col overflow-hidden'
                      : 'hidden'
                  }
                >
                  {/* Token-driven Page Header Card */}
                  <div className="px-2 pt-2 pb-2 shrink-0">
                    <div className="px-2.5 py-2 rounded-[20px] border jl-header-slab-accent jl-stitch-box flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <M3Shape
                          shape="arch"
                          className="w-9 h-9 shrink-0 m3-shape-interactive"
                          fillClassName="text-[var(--jl-primary)]/15"
                        >
                          <Calendar className="w-4 h-4 text-[var(--jl-on-primary-container)]" />
                        </M3Shape>
                        <div className="min-w-0">
                          <h2 className="font-display text-[15px] font-extrabold tracking-tight text-[var(--jl-on-primary-container)] leading-tight truncate">
                            Day Notes
                          </h2>
                          <p className="text-[11px] font-medium text-[var(--jl-on-primary-container)] opacity-80 truncate">
                            {monthName}
                          </p>
                        </div>
                      </div>

                      {onSelectDayNotes && (
                        <button
                          type="button"
                          onClick={() => {
                            setDockPage(null);
                            onSelectDayNotes();
                          }}
                          className="h-8 px-3 rounded-full jl-primary-btn text-[11.5px] font-bold inline-flex items-center gap-1 shadow-xs shrink-0"
                        >
                          <span>Journal</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    ref={(el) => {
                      tabScrollContainerRefs.current.calendar = el;
                    }}
                    onScroll={(e) => handleTabScroll('calendar', e)}
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-4 space-y-3"
                  >
                    {/* Compact 1-Row Week Strip (expandable to Full Month Calendar on tap) */}
                    <div className="p-2.5 rounded-[22px] bg-white dark:bg-zinc-900/95 jl-surface border border-slate-200/75 dark:border-zinc-800/80 jl-border space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between gap-1.5 px-0.5">
                        <button
                          type="button"
                          onClick={() => setCalendarExpanded((v) => !v)}
                          className={`h-6.5 px-2.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 m3-spring active:scale-95 shrink-0 ${
                            calendarExpanded
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 hover:text-emerald-700'
                          }`}
                        >
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span>{calendarExpanded ? 'Week' : 'Month'}</span>
                        </button>

                        {/* Connected Nav Group */}
                        <div className="inline-flex items-center gap-[2px]">
                          <button
                            type="button"
                            onClick={() => {
                              if (calendarExpanded) {
                                setCalCursor(new Date(calYear, calMonth - 1, 1));
                              } else {
                                const base = new Date(`${selectedCalIso}T12:00:00`);
                                base.setDate(base.getDate() - 7);
                                const nextIso = formatLocalIsoDate(base);
                                setSelectedCalIso(nextIso);
                                setCalCursor(base);
                              }
                            }}
                            aria-label={calendarExpanded ? 'Previous month' : 'Previous week'}
                            className="w-7 h-6.5 rounded-l-full rounded-r-[6px] bg-slate-100 dark:bg-zinc-800 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60 text-slate-700 dark:text-zinc-200 flex items-center justify-center m3-spring active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCalCursor(new Date());
                              setSelectedCalIso(todayIso);
                            }}
                            className="h-6.5 px-2.5 rounded-[6px] bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 m3-spring active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
                          >
                            Today
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (calendarExpanded) {
                                setCalCursor(new Date(calYear, calMonth + 1, 1));
                              } else {
                                const base = new Date(`${selectedCalIso}T12:00:00`);
                                base.setDate(base.getDate() + 7);
                                const nextIso = formatLocalIsoDate(base);
                                setSelectedCalIso(nextIso);
                                setCalCursor(base);
                              }
                            }}
                            aria-label={calendarExpanded ? 'Next month' : 'Next week'}
                            className="w-7 h-6.5 rounded-r-full rounded-l-[6px] bg-slate-100 dark:bg-zinc-800 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60 text-slate-700 dark:text-zinc-200 flex items-center justify-center m3-spring active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-7 gap-1 text-center">
                        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, idx) => (
                          <span
                            key={`${wd}_${idx}`}
                            className="text-[10px] font-bold text-slate-400 dark:text-zinc-500"
                          >
                            {wd}
                          </span>
                        ))}
                        {(calendarExpanded
                          ? cells
                          : (() => {
                              const anchor = new Date(`${selectedCalIso}T12:00:00`);
                              const sunday = new Date(anchor);
                              sunday.setDate(anchor.getDate() - anchor.getDay());
                              return Array.from({ length: 7 }, (_, i) => {
                                const d = new Date(sunday);
                                d.setDate(sunday.getDate() + i);
                                const iso = formatLocalIsoDate(d);
                                return { day: d.getDate(), iso };
                              });
                            })()
                        ).map((cell, idx) => {
                          if (!cell) {
                            return <span key={`empty_${idx}`} className="h-8" />;
                          }
                          const isToday = cell.iso === todayIso;
                          const isSelected = cell.iso === selectedCalIso;
                          const dayNotesCount =
                            notesByDate.get(cell.iso)?.length ?? 0;
                          return (
                            <button
                              key={cell.iso}
                              type="button"
                              onClick={() => setSelectedCalIso(cell.iso)}
                              className={`relative h-8 text-[11.5px] font-semibold flex flex-col items-center justify-center m3-spring active:scale-90 ${
                                isSelected
                                  ? 'rounded-full bg-emerald-600 text-white font-extrabold shadow-xs'
                                  : isToday
                                    ? 'rounded-[11px] bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 font-extrabold ring-1.5 ring-emerald-500/60'
                                    : 'rounded-[11px] text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                              }`}
                            >
                              <span className="leading-none tabular-nums">
                                {cell.day}
                              </span>
                              {dayNotesCount > 0 && (
                                <span
                                  className={`mt-0.5 w-1.5 h-1 rounded-full ${
                                    isSelected
                                      ? 'bg-white'
                                      : 'bg-emerald-500 dark:bg-emerald-400'
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Selected Day Notes Section */}
                    <div className="space-y-2">
                      <div className="px-1 flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-extrabold text-slate-700 dark:text-zinc-200">
                          {selectedCalIso === todayIso
                            ? `Today · ${readableSelectedDate}`
                            : readableSelectedDate}
                        </span>
                        {onOpenOrCreateDayNote && (
                          <button
                            type="button"
                            onClick={() => {
                              setDockPage(null);
                              onOpenOrCreateDayNote(selectedCalIso);
                            }}
                            className="h-7.5 px-3 rounded-full bg-emerald-100/90 dark:bg-emerald-950/80 hover:bg-emerald-600 text-emerald-800 dark:text-emerald-200 hover:text-white text-[11px] font-bold inline-flex items-center gap-1 m3-spring active:scale-95 shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {selectedCalIso === todayIso
                                ? "Today's Note"
                                : 'New Note'}
                            </span>
                          </button>
                        )}
                      </div>

                      {selectedDayNotes.length > 0 ? (
                        <div className="-mx-1.5 pt-0.5">
                          {selectedDayNotes.map((dn) =>
                            renderStandardDockNoteCard(dn)
                          )}
                        </div>
                      ) : (
                        <div className="p-5 rounded-[24px] bg-white/80 dark:bg-zinc-900/70 jl-surface border border-slate-200/65 dark:border-zinc-800/75 jl-border flex flex-col items-center text-center gap-2">
                          <M3Shape
                            shape="arch"
                            className="w-11 h-11"
                            fillClassName="text-emerald-100 dark:text-emerald-950/80"
                          >
                            <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          </M3Shape>
                          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                            No notes on {readableSelectedDate}.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

          {/* 4. PINNED NOTES FULL PAGE */}
          {(dockPage === 'pinned' || visitedDockTabsRef.current.has('pinned')) && (
            <div
              key="dock-tab-pinned"
              aria-hidden={dockPage !== 'pinned'}
              className={
                dockPage === 'pinned'
                  ? 'jl-tab-panel flex-1 min-h-0 flex flex-col overflow-hidden'
                  : 'hidden'
              }
            >
              {/* M3 Expressive Dark Page Header Card with Filter, Multi-Select, Sort & Compact */}
              <div
                className={`relative px-1.5 pt-1.5 pb-1.5 shrink-0 ${
                  sortMenuOpen || indicatorMenuOpen ? 'z-30' : 'z-20'
                }`}
              >
                <div className="px-2.5 py-2 rounded-[20px] border jl-header-slab flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <M3Shape
                      shape="cookie"
                      className="w-8.5 h-8.5 shrink-0 m3-shape-interactive"
                      fillClassName="text-[var(--jl-primary)]/15"
                    >
                      <Pin className="w-3.5 h-3.5 text-[var(--jl-primary)] fill-current" />
                    </M3Shape>
                    <div className="min-w-0">
                      <h2 className="font-display text-[14px] font-extrabold tracking-tight text-[var(--jl-heading)] leading-tight truncate">
                        Pinned Notes
                      </h2>
                      <p className="text-[10.5px] font-medium jl-header-slab-muted tabular-nums">
                        {dockPinnedList.length}{' '}
                        {dockPinnedList.length === 1 ? 'note' : 'notes'} pinned
                      </p>
                    </div>
                  </div>
                  {renderSectionControls()}
                </div>
              </div>

              {activeQuickFilterCount > 0 && (
                <div className="px-2 py-1.5 mb-1 border-b border-slate-200/75 dark:border-zinc-800/80 jl-border bg-white/85 dark:bg-zinc-900/85 jl-surface flex items-center justify-between gap-1.5 text-[10.5px] shrink-0">
                  <div className="flex flex-wrap items-center gap-1 min-w-0">
                    {quickStatusFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setQuickStatusFilter('all')}
                        className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-200 font-bold inline-flex items-center gap-1 m3-spring active:scale-95"
                      >
                        <span className="capitalize">{quickStatusFilter}</span>
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                    {quickBlockFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setQuickBlockFilter('all')}
                        className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/80 text-indigo-800 dark:text-indigo-200 font-bold inline-flex items-center gap-1 m3-spring active:scale-95"
                      >
                        <span>
                          {quickBlockFilter === 'tasks'
                            ? 'Checklists & Expenses'
                            : 'Sketches & Media'}
                        </span>
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickStatusFilter('all');
                      setQuickBlockFilter('all');
                    }}
                    className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
                  >
                    Reset
                  </button>
                </div>
              )}

              <div
                ref={(el) => {
                  tabScrollContainerRefs.current.pinned = el;
                }}
                onScroll={(e) => handleTabScroll('pinned', e)}
                className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain pb-4"
              >
                {dockPinnedList.length > 0 ? (
                  <div className="pt-0.5">
                    {dockPinnedList.map((pn) =>
                      renderStandardDockNoteCard(pn, {
                        showUnpinButton: true,
                        allowSelect: true,
                      })
                    )}
                  </div>
                ) : activeQuickFilterCount > 0 ? (
                  <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-4 gap-2.5">
                    <M3Shape
                      shape="clover"
                      className="w-14 h-14 jl-float-gentle"
                      fillClassName="text-emerald-100/90 dark:text-emerald-950/70"
                    >
                      <SlidersHorizontal className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    </M3Shape>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      No pinned notes match the active filters.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickStatusFilter('all');
                        setQuickBlockFilter('all');
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold m3-spring active:scale-95"
                    >
                      Clear Filters
                    </button>
                  </div>
                ) : (
                  <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-4 gap-3">
                    <M3Shape
                      shape="cookie"
                      className="w-16 h-16"
                      fillClassName="text-emerald-100 dark:text-emerald-950/80"
                    >
                      <Pin className="w-6 h-6 text-emerald-600 dark:text-emerald-400 fill-current" />
                    </M3Shape>
                    <div className="space-y-1">
                      <p className="font-display text-sm font-bold text-slate-800 dark:text-zinc-200">
                        No pinned notes yet
                      </p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400">
                        Pin important notes so they stay right at your fingertips.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Notes Virtualized Container — stays mounted across tab switches & preserves scrollTop */}
      <div
        ref={(el) => {
          tabScrollContainerRefs.current.notes = el;
        }}
        onScroll={(e) => handleTabScroll('notes', e)}
        aria-hidden={Boolean(dockPage)}
        className={
          dockPage
            ? 'hidden'
            : 'jl-tab-panel flex-1 overflow-y-auto overflow-x-hidden pb-2'
        }
      >
        {activeQuickFilterCount > 0 && (
          <div className="px-2 py-1.5 border-b border-slate-200/75 dark:border-zinc-800/80 jl-border bg-white/85 dark:bg-zinc-900/85 jl-surface flex items-center justify-between gap-1.5 text-[10.5px]">
            <div className="flex flex-wrap items-center gap-1 min-w-0">
              {quickStatusFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setQuickStatusFilter('all')}
                  className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-200 font-bold inline-flex items-center gap-1 m3-spring active:scale-95"
                >
                  <span className="capitalize">{quickStatusFilter}</span>
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
              {quickBlockFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setQuickBlockFilter('all')}
                  className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/80 text-indigo-800 dark:text-indigo-200 font-bold inline-flex items-center gap-1 m3-spring active:scale-95"
                >
                  <span>
                    {quickBlockFilter === 'tasks'
                      ? 'Checklists & Expenses'
                      : 'Sketches & Media'}
                  </span>
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setQuickStatusFilter('all');
                setQuickBlockFilter('all');
              }}
              className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
            >
              Reset
            </button>
          </div>
        )}
        {orderedNotes.length === 0 ? (
          <>
            <div className="px-1.5 pt-1.5 pb-1">
              <div
                className={`relative h-[30px] pl-3 pr-1.5 rounded-full border jl-header-slab flex items-center justify-between ${
                  sortMenuOpen || indicatorMenuOpen ? 'z-30' : 'z-20'
                }`}
              >
                <span className="text-[10.5px] leading-none font-extrabold uppercase tracking-wider text-[var(--jl-heading)]">
                  {contextKind === 'favorites' ? 'FAVORITES' : 'ALL'}
                </span>
                {renderSectionControls()}
              </div>
            </div>
            <div data-stitch-zone="craft" className="p-7 text-center flex flex-col items-center gap-2.5 mx-2 mt-2 rounded-2xl border jl-panel-card jl-stitch-box">
              {activeQuickFilterCount > 0 ? (
                <>
                  <M3Shape
                    shape="clover"
                    className="w-14 h-14 jl-float-gentle"
                    fillClassName="text-emerald-100/90 dark:text-emerald-950/70"
                  >
                    <SlidersHorizontal className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  </M3Shape>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    No notes match the active filters.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickStatusFilter('all');
                      setQuickBlockFilter('all');
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold m3-spring active:scale-95"
                  >
                    Reset Filters
                  </button>
                </>
              ) : contextKind === 'favorites' ? (
                <>
                  <M3Shape
                    shape="clover"
                    className="w-14 h-14 jl-float-gentle"
                    fillClassName="text-amber-100/90 dark:text-amber-950/60"
                  >
                    <Star className="w-5 h-5 text-amber-500 dark:text-amber-400" />
                  </M3Shape>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    No favorite notes yet
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Star any note to keep it quick to reach here.
                  </p>
                </>
              ) : (
                <>
                  <M3Shape
                    shape="clover"
                    className="w-14 h-14 jl-float-gentle"
                    fillClassName="text-emerald-100/90 dark:text-emerald-950/70"
                  >
                    <BookOpen className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  </M3Shape>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No notes match this view.
                  </p>
                  <button
                    type="button"
                    onClick={onCreateNote}
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    Create your first note
                  </button>
                </>
              )}
            </div>
          </>
        ) : (
          orderedNotes.map((note, idx) => {
            const noteNotebook = note.notebookId
              ? (notebookMap.get(note.notebookId) ?? null)
              : null;

            const isFirstPinned = pinnedNotes.length > 0 && idx === 0;
            const isFirstAll =
              (pinnedNotes.length === 0 && idx === 0) ||
              (pinnedNotes.length > 0 && idx === pinnedNotes.length);

            const sectionHeader = isFirstPinned ? (
              <div
                className={`sticky top-0 px-1.5 pt-1.5 pb-1 jl-panel-bg ${
                  sortMenuOpen || indicatorMenuOpen ? 'z-30' : 'z-20'
                }`}
              >
                <div className="h-[30px] pl-3 pr-1.5 rounded-full border jl-header-slab-accent flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[10.5px] leading-none font-extrabold uppercase tracking-wider text-[var(--jl-on-primary-container)]">
                    <Pin className="w-3 h-3 text-[var(--jl-on-primary-container)] fill-current shrink-0" />
                    <span>PINNED · {pinnedNotes.length}</span>
                  </span>
                  {renderSectionControls()}
                </div>
              </div>
            ) : isFirstAll ? (
              <div
                className={`sticky top-0 px-1.5 pt-1.5 pb-1 jl-panel-bg ${
                  pinnedNotes.length === 0 && (sortMenuOpen || indicatorMenuOpen)
                    ? 'z-30'
                    : 'z-10'
                }`}
              >
                <div className="h-[30px] pl-3 pr-1.5 rounded-full border jl-header-slab flex items-center justify-between">
                  <span className="text-[10.5px] leading-none font-extrabold uppercase tracking-wider text-[var(--jl-heading)]">
                    ALL
                  </span>
                  {pinnedNotes.length === 0 ? (
                    renderSectionControls()
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)] text-[10px] leading-none font-bold text-[var(--jl-heading)] tabular-nums">
                      {regularNotes.length}
                    </span>
                  )}
                </div>
              </div>
            ) : null;

            const groupList = note.pinned ? pinnedNotes : regularNotes;
            const groupIdx = groupIndexMap.get(note.id) ?? -1;
            const isFirstInGroup = groupIdx <= 0;
            const isLastInGroup =
              groupIdx === -1 || groupIdx >= groupList.length - 1;
            const rowMenuPos =
              openRowMenu && openRowMenu.noteId === note.id
                ? {
                    left: openRowMenu.left,
                    top: openRowMenu.top,
                    bottom: openRowMenu.bottom,
                  }
                : null;

            return (
              <React.Fragment key={note.id}>
                {sectionHeader}
                <NoteCard
                  variant="list"
                  note={note}
                  selected={selectedNoteId === note.id}
                  compact={compact}
                  indicatorStyle={indicatorStyle}
                  swipedOpen={swipedNoteId === note.id}
                  selectMode={selectMode}
                  isChecked={selectedIdSet.has(note.id)}
                  hideNoteTitle={hideNoteTitle}
                  privacyMode={privacyMode}
                  showNotebookChip={contextKind !== 'notebook'}
                  notebook={noteNotebook}
                  tagMap={tagMap}
                  isFirstInGroup={isFirstInGroup}
                  isLastInGroup={isLastInGroup}
                  groupLength={groupList.length}
                  openRowMenu={rowMenuPos}
                  lazyProgressTick={lazyProgressTicks[note.id] ?? 0}
                  initialStaggerDelayMs={getFirstRenderStaggerDelayMs(
                    idx,
                    hasAnimatedInitialListRef.current
                  )}
                  rowMenuRef={rowMenuRef}
                  onCardClick={handleCardClick}
                  onTogglePinNote={onTogglePinNote ? handleCardTogglePin : undefined}
                  onOpenActionsMenu={handleCardOpenActionsMenu}
                  onSwipeOpenChange={handleCardSwipeOpenChange}
                  onMoveNotePosition={
                    onMoveNotePosition ? handleCardMovePosition : undefined
                  }
                  onDuplicateNote={onDuplicateNote ? handleCardDuplicate : undefined}
                  onSoftDeleteNote={handleCardSoftDelete}
                  onCloseRowMenu={handleCloseRowMenu}
                  onNotifyLazyProgressReady={handleNotifyLazyProgressReady}
                />
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* Sticky Bottom Selection Action Bar */}
      {(!dockPage || dockPage === 'pinned') && selectMode && selectedIds.length > 0 && (
        <div
          data-testid="note-selection-bar"
          className="sticky bottom-0 z-30 mx-2 mt-1 mb-1 px-2.5 py-2 rounded-2xl border border-[var(--jl-outline)] jl-panel-card flex flex-wrap items-center justify-between gap-1.5 shrink-0 shadow-md m3-page-enter"
        >
          <span className="text-[11px] font-extrabold text-[var(--jl-heading)] tabular-nums shrink-0">
            {selectedIds.length} selected
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {onBatchUpdateNotes && (
              <>
                <TooltipHint
                  label="Pin / Unpin Selected"
                  description="Toggle pinned status for selected notes"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const allPinned = activeSelectableNotes
                        .filter((n) => selectedIds.includes(n.id))
                        .every((n) => n.pinned);
                      onBatchUpdateNotes(selectedIds, { pinned: !allPinned });
                    }}
                    className="h-7 px-2 rounded-lg bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)] text-[10.5px] font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container-high)] inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
                  >
                    <Pin className="w-3 h-3 text-[var(--jl-primary)]" />
                    <span>Pin</span>
                  </button>
                </TooltipHint>

                <TooltipHint
                  label="Favorite Selected"
                  description="Toggle favorite star for selected notes"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const allFav = activeSelectableNotes
                        .filter((n) => selectedIds.includes(n.id))
                        .every((n) => n.favorite);
                      onBatchUpdateNotes(selectedIds, { favorite: !allFav });
                    }}
                    className="h-7 px-2 rounded-lg bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)] text-[10.5px] font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container-high)] inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
                  >
                    <Star className="w-3 h-3 text-amber-500" />
                    <span>Star</span>
                  </button>
                </TooltipHint>

                <div ref={moveMenuRef} className="relative">
                  <TooltipHint
                    label="Move to Notebook"
                    description="Assign selected notes to a notebook"
                  >
                    <button
                      type="button"
                      onClick={() => setMoveMenuOpen((v) => !v)}
                      className="h-7 px-2 rounded-lg bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)] text-[10.5px] font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container-high)] inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
                    >
                      <FolderInput className="w-3 h-3 text-indigo-500" />
                      <span>Move</span>
                    </button>
                  </TooltipHint>
                  {moveMenuOpen && (
                    <div className="absolute left-0 bottom-full mb-1 w-44 rounded-xl border border-[var(--jl-outline)] jl-panel-card shadow-xl py-1 z-50 max-h-52 overflow-y-auto">
                      <div className="px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
                        Move {selectedIds.length} to Notebook
                      </div>
                      {notebooks
                        .filter((nb) => !nb.deletedAt)
                        .map((nb) => (
                          <button
                            key={nb.id}
                            type="button"
                            onClick={() => {
                              onBatchUpdateNotes(selectedIds, {
                                notebookId: nb.id,
                              });
                              setMoveMenuOpen(false);
                            }}
                            className="w-full px-2.5 py-1.5 text-left text-xs text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] truncate"
                          >
                            {nb.name}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {onBatchDuplicateNotes && (
              <TooltipHint
                label="Duplicate Selected"
                description="Create copies of selected notes"
              >
                <button
                  type="button"
                  onClick={() => {
                    onBatchDuplicateNotes(selectedIds);
                    exitSelectMode();
                  }}
                  className="h-7 px-2 rounded-lg bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)] text-[10.5px] font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container-high)] inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
                >
                  <Copy className="w-3 h-3 text-[var(--jl-primary)]" />
                  <span>Duplicate</span>
                </button>
              </TooltipHint>
            )}

            {onBatchMergeNotes && (
              <TooltipHint
                label="Merge Notes"
                description="Combine selected notes into a single note"
              >
                <button
                  type="button"
                  disabled={selectedIds.length < 2}
                  onClick={() => {
                    if (selectedIds.length < 2) return;
                    onBatchMergeNotes(selectedIds);
                    exitSelectMode();
                  }}
                  className="h-7 px-2 rounded-lg bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)] text-[10.5px] font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container-high)] disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
                >
                  <Combine className="w-3 h-3 text-sky-600" />
                  <span>Merge</span>
                </button>
              </TooltipHint>
            )}

            <TooltipHint
              label="Move Selected to Bin"
              description="Soft-delete selected notes to Bin"
            >
              <button
                type="button"
                onClick={() => {
                  if (onBatchSoftDeleteNotes) {
                    onBatchSoftDeleteNotes(selectedIds);
                  } else {
                    selectedIds.forEach((id) => onSoftDeleteNote(id));
                  }
                  exitSelectMode();
                }}
                className="h-7 px-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-semibold inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
              >
                <Trash2 className="w-3 h-3" />
                <span>Bin</span>
              </button>
            </TooltipHint>
          </div>
        </div>
      )}

      {/* Material 3 Expressive Floating Pill Bottom Dock (6 Icons Preserved + Spring-Gliding Active Capsule) */}
      {(() => {
        const activeDockIndex =
          dockPage === 'notebooks' || (contextKind === 'notebook' && !dockPage)
            ? 1
            : dockPage === 'tags' ||
                ((contextKind === 'tag' || contextKind === 'color') && !dockPage)
              ? 2
              : dockPage === 'calendar'
                ? 3
                : dockPage === 'pinned'
                  ? 4
                  : contextKind === 'favorites' && !dockPage
                    ? 5
                    : contextKind === 'all_notes' && !dockPage
                      ? 0
                      : -1;

        const activePillColor =
          activeDockIndex === 1
            ? 'bg-indigo-600'
            : activeDockIndex === 2
              ? 'bg-teal-600'
              : activeDockIndex === 5
                ? 'bg-amber-500'
                : 'bg-emerald-600';

        return (
          <div
            ref={dockRef}
            style={{ background: 'linear-gradient(to top, var(--jl-surface), transparent)' }}
            className="relative shrink-0 px-2.5 pt-1.5 pb-[max(0.55rem,env(safe-area-inset-bottom))] select-none z-30"
          >
            {/* M3 Expressive Floating Stadium 6-Icon Dock: All Notes | Notebooks | Tags | Calendar | Pinned | Favorites */}
            <div className="relative h-[52px] rounded-full bg-white dark:bg-zinc-900 jl-surface border border-slate-200/90 dark:border-zinc-700/85 jl-border shadow-[0_8px_22px_-6px_rgba(15,23,42,0.16)] grid grid-cols-6 items-center px-1.5 overflow-hidden">
              {activeDockIndex >= 0 && (
                <div
                  aria-hidden="true"
                  className={`absolute top-1.5 bottom-1.5 left-1.5 rounded-full shadow-xs pointer-events-none jl-dock-pill-glide ${activePillColor}`}
                  style={{
                    width: 'calc((100% - 12px) / 6)',
                    transform: `translate3d(${activeDockIndex * 100}%, 0, 0)`,
                  }}
                />
              )}

              {/* 1. All Notes */}
              <TooltipHint label="All Notes" side="top">
                <button
                  type="button"
                  aria-label="All Notes"
                  onClick={() => {
                    setDockPage(null);
                    onSelectAllNotes?.();
                  }}
                  className={`relative z-10 w-full h-9 rounded-full flex items-center justify-center m3-spring active:scale-90 ${
                    activeDockIndex === 0
                      ? 'text-white scale-105'
                      : 'text-slate-600 dark:text-zinc-300 hover:text-emerald-600 dark:hover:text-emerald-400'
                  }`}
                >
                  <DockNotesStackIcon className="w-[18px] h-[18px] shrink-0" />
                </button>
              </TooltipHint>

              {/* 2. Notebooks Page */}
              <TooltipHint label="Notebooks" side="top">
                <button
                  type="button"
                  aria-label="Notebooks"
                  onClick={() =>
                    setDockPage((cur) => (cur === 'notebooks' ? null : 'notebooks'))
                  }
                  className={`relative z-10 w-full h-9 rounded-full flex items-center justify-center m3-spring active:scale-90 ${
                    activeDockIndex === 1
                      ? 'text-white scale-105'
                      : 'text-slate-600 dark:text-zinc-300 hover:text-indigo-600 dark:hover:text-indigo-400'
                  }`}
                >
                  <BookOpen className="w-[18px] h-[18px] stroke-[1.9] shrink-0" />
                </button>
              </TooltipHint>

              {/* 3. Tags Page */}
              <TooltipHint label="Tags" side="top">
                <button
                  type="button"
                  aria-label="Tags"
                  onClick={() =>
                    setDockPage((cur) => (cur === 'tags' ? null : 'tags'))
                  }
                  className={`relative z-10 w-full h-9 rounded-full flex items-center justify-center m3-spring active:scale-90 ${
                    activeDockIndex === 2
                      ? 'text-white scale-105'
                      : 'text-slate-600 dark:text-zinc-300 hover:text-teal-600 dark:hover:text-teal-400'
                  }`}
                >
                  <Tag className="w-[18px] h-[18px] stroke-[1.9] shrink-0" />
                </button>
              </TooltipHint>

              {/* 4. Calendar & Day Notes Page */}
              <TooltipHint label="Calendar & Day Notes" side="top">
                <button
                  type="button"
                  aria-label="Calendar & Day Notes"
                  onClick={() =>
                    setDockPage((cur) => (cur === 'calendar' ? null : 'calendar'))
                  }
                  className={`relative z-10 w-full h-9 rounded-full flex items-center justify-center m3-spring active:scale-90 ${
                    activeDockIndex === 3
                      ? 'text-white scale-105'
                      : 'text-slate-600 dark:text-zinc-300 hover:text-emerald-600 dark:hover:text-emerald-400'
                  }`}
                >
                  <Calendar className="w-[18px] h-[18px] stroke-[1.9] shrink-0" />
                </button>
              </TooltipHint>

              {/* 5. Pinned Notes Page */}
              <TooltipHint label="Pinned Notes" side="top">
                <button
                  type="button"
                  aria-label="Pinned Notes"
                  onClick={() =>
                    setDockPage((cur) => (cur === 'pinned' ? null : 'pinned'))
                  }
                  className={`relative z-10 w-full h-9 rounded-full flex items-center justify-center m3-spring active:scale-90 ${
                    activeDockIndex === 4
                      ? 'text-white scale-105'
                      : 'text-slate-600 dark:text-zinc-300 hover:text-emerald-600 dark:hover:text-emerald-400'
                  }`}
                >
                  <Pin
                    className={`w-[18px] h-[18px] stroke-[1.9] shrink-0 ${
                      dockPage === 'pinned' ? 'fill-white' : ''
                    }`}
                  />
                </button>
              </TooltipHint>

              {/* 6. Favorites */}
              <TooltipHint label="Favorites" side="top">
                <button
                  type="button"
                  aria-label="Favorites"
                  onClick={() => {
                    if (dockPage) {
                      setDockPage(null);
                      onSelectFavorites?.();
                    } else if (contextKind === 'favorites') {
                      onSelectAllNotes?.();
                    } else {
                      onSelectFavorites?.();
                    }
                  }}
                  className={`relative z-10 w-full h-9 rounded-full flex items-center justify-center m3-spring active:scale-90 ${
                    activeDockIndex === 5
                      ? 'text-white scale-105'
                      : 'text-slate-600 dark:text-zinc-300 hover:text-amber-500 dark:hover:text-amber-400'
                  }`}
                >
                  <Star
                    className={`w-[18px] h-[18px] stroke-[1.9] shrink-0 ${
                      contextKind === 'favorites' && !dockPage ? 'fill-white' : ''
                    }`}
                  />
                </button>
              </TooltipHint>
            </div>
          </div>
        );
      })()}

      {/* Unified 1:1 Pointer-Capture Swipeable Filter & Sort Bottom Sheet (Portaled to document.body) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <SwipeableSheet
            open={filterSheetOpen}
            onClose={() => setFilterSheetOpen(false)}
            zIndexClass="z-[120]"
            alignClass="flex items-end sm:items-center justify-center p-0 sm:p-4"
            backdropClassName="bg-black/50"
            sheetClassName="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-zinc-900 jl-surface border border-slate-200/90 dark:border-zinc-800 jl-border p-5 pt-2 pb-6 shadow-2xl space-y-4"
            role="dialog"
            ariaLabel="Filter and Sort Notes"
          >
            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-200 text-[10.5px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3 h-3" />
                  Filter &amp; Sort
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                aria-label="Close filter sheet"
                className="w-7 h-7 rounded-full bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 flex items-center justify-center m3-spring active:scale-90"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Status Filter */}
            <div className="space-y-2">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Note Status
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All in View' },
                    { id: 'pinned', label: 'Pinned' },
                    { id: 'favorites', label: 'Favorites' },
                    { id: 'vaulted', label: 'Vaulted / Locked' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setQuickStatusFilter(opt.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border m3-spring active:scale-95 ${
                      quickStatusFilter === opt.id
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                        : 'bg-slate-50 dark:bg-zinc-800/80 jl-surface-secondary text-slate-700 dark:text-zinc-200 border-slate-200/80 dark:border-zinc-700/80 jl-border'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Content / Block Filter */}
            <div className="space-y-2">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Contains Blocks
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Any Content' },
                    { id: 'tasks', label: 'Checklists & Expenses' },
                    { id: 'media', label: 'Sketches, Voice & Diagrams' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setQuickBlockFilter(opt.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border m3-spring active:scale-95 ${
                      quickBlockFilter === opt.id
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                        : 'bg-slate-50 dark:bg-zinc-800/80 jl-surface-secondary text-slate-700 dark:text-zinc-200 border-slate-200/80 dark:border-zinc-700/80 jl-border'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sort Order */}
            <div className="space-y-2">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Sort By
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'updated', label: 'Last Edited' },
                    { id: 'created', label: 'Created' },
                    { id: 'title', label: 'Title (A–Z)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSortChange(opt.id)}
                    className={`h-9 px-2 rounded-full text-xs font-semibold border flex items-center justify-center gap-1 m3-spring active:scale-95 ${
                      sortBy === opt.id
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                        : 'bg-slate-50 dark:bg-zinc-800/80 jl-surface-secondary text-slate-700 dark:text-zinc-200 border-slate-200/80 dark:border-zinc-700/80 jl-border'
                    }`}
                  >
                    {sortBy === opt.id && <Check className="w-3 h-3 shrink-0" />}
                    <span className="truncate">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Indicator Style */}
            <div className="space-y-2">
              <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Indicator style
              </div>
              <div
                role="radiogroup"
                aria-label="Indicator style"
                className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
              >
                {NOTE_INDICATOR_STYLES.map((opt) => {
                  const active = indicatorStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleSelectIndicatorStyle(opt.id)}
                      className={`h-9 px-2.5 rounded-full text-xs font-semibold border flex items-center justify-center gap-1 m3-spring active:scale-95 ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                          : 'bg-slate-50 dark:bg-zinc-800/80 jl-surface-secondary text-slate-700 dark:text-zinc-200 border-slate-200/80 dark:border-zinc-700/80 jl-border'
                      }`}
                    >
                      {active && <Check className="w-3 h-3 shrink-0" />}
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setQuickStatusFilter('all');
                  setQuickBlockFilter('all');
                }}
                className="flex-1 h-10 rounded-full border border-slate-200 dark:border-zinc-700 jl-border text-xs font-semibold text-slate-700 dark:text-zinc-200 flex items-center justify-center gap-1.5 m3-spring active:scale-95"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="flex-1 h-10 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs m3-spring active:scale-95"
              >
                Show {displayedNotes.length}{' '}
                {displayedNotes.length === 1 ? 'Note' : 'Notes'}
              </button>
            </div>
          </SwipeableSheet>,
          document.body
        )}
    </div>
  );
});
