import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Calendar,
  Check,
  ChevronsDown,
  ChevronsUp,
  Combine,
  Copy,
  Folder,
  FolderInput,
  Hash,
  ListFilter,
  Lock,
  Pin,
  Plus,
  Search,
  Star,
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
import { stripInlineFormatting } from '../lib/stripInlineFormatting';
import { stripLinkMarkers } from '../lib/linkMarker';
import {
  formatLocalIsoDate,
  getTagCountCaseInsensitive,
  normalizeTagKey,
  partitionPinnedAndRegularNotes,
  toLocalIsoDateKey,
} from '../lib/taxonomyUtils';
import {
  DEFAULT_LIST_DATE_STYLE,
  formatDate,
  formatDateShort,
  formatWeekdayShort,
  normalizeListDateStyle,
  type ListDateStyle,
} from '../lib/dateFormat';
import {
  getCachedMetadataIndex,
  type MetadataIndex,
} from '../lib/metadataIndex';
import { resolveNoteDateKey } from '../lib/journalModel';
import {
  buildSearchMatchSnippet,
  getCachedSearchText,
} from '../lib/journalSearch';
import { M3Shape } from './M3Shape';
import { NOTE_COLORS } from './Sidebar';
import { PageHeader, type PageHeaderMenuSection } from './ui/PageHeader';
import { TagAutocompleteInput } from './ui/TagAutocompleteInput';
import {
  WeeklyDateStrip,
  type CalendarDayMarker,
} from './ui/WeeklyDateStrip';
import { getFirstRenderStaggerDelayMs } from '../utils/motion';

const EMPTY_DAY_MARKER: CalendarDayMarker = {
  notesCount: 0,
  expenseCount: 0,
  checklistCount: 0,
};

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
    ? stripLinkMarkers(stripInlineFormatting(cleanedFences))
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/[ \t]*<!--jl:lk_[a-z0-9]*$/g, '')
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
  sortDirection?: 'asc' | 'desc';
  compact: boolean;
  indicatorStyle?: NoteIndicatorStyleId;
  listDateStyle?: ListDateStyle;
  hideNoteTitle?: boolean;
  privacyMode?: boolean;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  onToggleCompact: () => void;
  onIndicatorStyleChange?: (style: NoteIndicatorStyleId) => void;
  onListDateStyleChange?: (style: ListDateStyle) => void;
  onSortChange: (sort: NoteSortOrder) => void;
  onSortDirectionChange?: (direction: 'asc' | 'desc') => void;
  onSelectNote: (id: string) => void;
  onCreateNote: () => void;
  onCreateInkNote?: () => void;
  onDuplicateNote?: (id: string) => void;
  onMoveNotePosition?: (
    id: string,
    direction: 'up' | 'down' | 'top' | 'bottom'
  ) => void;
  onTogglePinNote?: (id: string) => void;
  onSoftDeleteNote: (id: string) => void;
  onBatchUpdateNotes?: (ids: string[], patch: Partial<NoteItem>) => void;
  onBatchAddTag?: (ids: string[], tagName: string) => void;
  onBatchDuplicateNotes?: (ids: string[]) => void;
  onBatchMergeNotes?: (ids: string[]) => void;
  onBatchSoftDeleteNotes?: (ids: string[]) => void;
  onBack?: () => void;
  headerSlotEl?: HTMLDivElement | null;
  onSelectModeChange?: (active: boolean) => void;
  dockPage?: 'calendar' | 'tags' | 'notebooks' | 'pinned' | 'starred' | null;
  onDockPageChange?: (
    page: 'calendar' | 'tags' | 'notebooks' | 'pinned' | 'starred' | null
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
  onOpenQuickLog?: () => void;
  onOpenJournalForDate?: (dateKey: string) => void;
  metadataIndex?: MetadataIndex;
  onSelectReminders?: () => void;
  onSelectSyncBackup?: () => void;
  onSelectBin?: () => void;
  onSelectSettings?: () => void;
  onOpenDiagnostics?: () => void;
  onMarkMoment?: () => void;
}

function formatDateCompact(iso: string, style: ListDateStyle): string {
  return formatDateShort(iso, style);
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

/** Solid filled green pushpin (#3B6D11) for pinned notes on Line 1 */
function SolidPushpinIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="var(--jl-pin-color, #3B6D11)"
      aria-hidden="true"
      data-testid="solid-pin-icon"
      className={className}
    >
      <path d="M16 3a1 1 0 0 1 .707.293l4 4a1 1 0 0 1-1.414 1.414L18.586 8l-3.95 3.95.696 3.479a1 1 0 0 1-.273.903l-1.353 1.353a1 1 0 0 1-1.414 0L9.293 14.686 4.707 19.27a1 1 0 0 1-1.414-1.414l4.586-4.586L4.88 10.27a1 1 0 0 1 0-1.414l1.353-1.353a1 1 0 0 1 .903-.273l3.479.696L14.565 4l-.272-.293A1 1 0 0 1 15 2h1v1z" />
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

export const ProgressPill = React.memo(function ProgressPill({
  variant,
  percent,
  title,
  styleId = DEFAULT_INDICATOR_STYLE,
  currency = '₹',
  checked,
  total,
}: ProgressPillProps) {
  const clampedPct = Math.min(100, Math.max(0, percent));
  const isExpense = variant === 'expense';
  const label = `${checked}/${total}`;
  const displayText = `${isExpense ? currency : '✓'} ${label}`;
  const ariaLabel = isExpense
    ? currency === '₹'
      ? `Rupee items ${checked} of ${total}`
      : `${currency} items ${checked} of ${total}`
    : `Checklist ${checked} of ${total} done`;

  const chipTokenClass = isExpense ? 'jl-chip-expense' : 'jl-chip-checklist';

  // Single hard-stop gradient directly on the chip element (zero child elements, zero white seam at any % or zoom)
  let chipStyle: React.CSSProperties;
  let extraClass = '';
  let heightClass = 'h-[17px]';

  if (styleId === 1) {
    // 1: Left bar (4px inside left edge, fills bottom -> top)
    extraClass = 'pl-[9px] pr-[6px]';
    chipStyle = {
      backgroundColor: 'var(--jl-chip-bg)',
      backgroundImage: `linear-gradient(to top, var(--jl-chip-fill) ${clampedPct}%, var(--jl-chip-track) ${clampedPct}%)`,
      backgroundSize: '4px 100%',
      backgroundPosition: 'left center',
      backgroundRepeat: 'no-repeat',
      backgroundClip: 'padding-box',
      borderColor: 'var(--jl-chip-border)',
      color: 'var(--jl-chip-fg)',
    };
  } else if (styleId === 2) {
    // 2: Right bar (4px inside right edge, fills bottom -> top)
    extraClass = 'pl-[6px] pr-[9px]';
    chipStyle = {
      backgroundColor: 'var(--jl-chip-bg)',
      backgroundImage: `linear-gradient(to top, var(--jl-chip-fill) ${clampedPct}%, var(--jl-chip-track) ${clampedPct}%)`,
      backgroundSize: '4px 100%',
      backgroundPosition: 'right center',
      backgroundRepeat: 'no-repeat',
      backgroundClip: 'padding-box',
      borderColor: 'var(--jl-chip-border)',
      color: 'var(--jl-chip-fg)',
    };
  } else if (styleId === 3) {
    // 3: Top bar (3px horizontal bar flush to top edge + 1.5px gap above text, fills left -> right)
    heightClass = 'h-[21.5px]';
    extraClass = 'px-[6px] pt-[4.5px] pb-0';
    chipStyle = {
      backgroundColor: 'var(--jl-chip-bg)',
      backgroundImage: `linear-gradient(to right, var(--jl-chip-fill) ${clampedPct}%, var(--jl-chip-track) ${clampedPct}%)`,
      backgroundSize: '100% 3px',
      backgroundPosition: 'left top',
      backgroundRepeat: 'no-repeat',
      backgroundClip: 'padding-box',
      borderColor: 'var(--jl-chip-border)',
      color: 'var(--jl-chip-fg)',
    };
  } else if (styleId === 4) {
    // 4: Bottom bar (3px horizontal bar flush to bottom edge, fills left -> right)
    heightClass = 'h-[20px]';
    extraClass = 'px-[6px] pt-0 pb-[3px]';
    chipStyle = {
      backgroundColor: 'var(--jl-chip-bg)',
      backgroundImage: `linear-gradient(to right, var(--jl-chip-fill) ${clampedPct}%, var(--jl-chip-track) ${clampedPct}%)`,
      backgroundSize: '100% 3px',
      backgroundPosition: 'left bottom',
      backgroundRepeat: 'no-repeat',
      backgroundClip: 'padding-box',
      borderColor: 'var(--jl-chip-border)',
      color: 'var(--jl-chip-fg)',
    };
  } else if (styleId === 6) {
    // 6: Fill ↑ (fills bottom -> top)
    extraClass = 'px-[6px]';
    chipStyle = {
      backgroundColor: clampedPct >= 100 ? 'var(--jl-chip-fill)' : 'var(--jl-chip-bg)',
      backgroundImage:
        clampedPct > 0 && clampedPct < 100
          ? `linear-gradient(to top, var(--jl-chip-fill) ${clampedPct}%, var(--jl-chip-bg) ${clampedPct}%)`
          : 'none',
      backgroundClip: 'padding-box',
      borderColor: 'var(--jl-chip-border)',
      color: 'var(--jl-chip-fg)',
    };
  } else {
    // 5 (default): Fill → (fills left -> right)
    extraClass = 'px-[6px]';
    chipStyle = {
      backgroundColor: clampedPct >= 100 ? 'var(--jl-chip-fill)' : 'var(--jl-chip-bg)',
      backgroundImage:
        clampedPct > 0 && clampedPct < 100
          ? `linear-gradient(to right, var(--jl-chip-fill) ${clampedPct}%, var(--jl-chip-bg) ${clampedPct}%)`
          : 'none',
      backgroundClip: 'padding-box',
      borderColor: 'var(--jl-chip-border)',
      color: 'var(--jl-chip-fg)',
    };
  }

  return (
    <span
      title={title}
      aria-label={ariaLabel}
      data-progress-pill={variant}
      data-chip-style={String(styleId)}
      data-indicator-style={String(styleId)}
      data-progress-percent={String(clampedPct)}
      style={chipStyle}
      className={`overflow-hidden select-none shrink-0 rounded-[5px] border-[0.5px] ${heightClass} text-[10.5px] font-medium leading-none inline-flex items-center justify-center whitespace-nowrap tabular-nums ${extraClass} ${chipTokenClass}`}
    >
      {displayText}
    </span>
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
  onLongPress?: () => void;
  onOpenActionsMenu?: (clientX: number, clientY: number) => void;
  ariaPressed?: boolean;
  ariaLabel?: string;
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
  onLongPress,
  onOpenActionsMenu,
  ariaPressed,
  ariaLabel,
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
  const onLongPressRef = useRef(onLongPress);
  onLongPressRef.current = onLongPress;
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
    if (onLongPressRef.current || onOpenActionsMenuRef.current) {
      holdTimerRef.current = window.setTimeout(() => {
        const g = gestureRef.current;
        if (!g || g.axis !== 'none') return;
        g.longPressed = true;
        suppressNextClickRef.current = true;
        releaseActiveRipples();
        triggerHaptic(14);
        if (onLongPressRef.current) {
          onLongPressRef.current();
        } else {
          onOpenActionsMenuRef.current?.(clientX, clientY);
        }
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
          data-no-drawer-swipe="true"
          data-row-swipe-tray="true"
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
        aria-pressed={ariaPressed}
        aria-label={ariaLabel}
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
  searchPreviewOverride?: string;
  selected: boolean;
  compact: boolean;
  indicatorStyle: NoteIndicatorStyleId;
  listDateStyle: ListDateStyle;
  swipedOpen: boolean;
  selectMode: boolean;
  isChecked: boolean;
  selectionOrder: number;
  hideNoteTitle: boolean;
  privacyMode: boolean;
  showUnpinButton?: boolean;
  showNotebookChip: boolean;
  notebook: NotebookItem | null;
  tagMap: Map<string, TagItem>;
  isFirstInList?: boolean;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  groupLength: number;
  openRowMenu: FloatingRowMenuPos | null;
  lazyProgressTick: number;
  initialStaggerDelayMs?: number;
  rowMenuRef?: React.RefObject<HTMLDivElement | null>;
  onCardClick: (noteId: string, variant: 'list' | 'dock', allowSelect: boolean) => void;
  onLongPressSelect?: (noteId: string) => void;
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
  searchPreviewOverride,
  selected,
  compact,
  indicatorStyle,
  listDateStyle,
  swipedOpen,
  selectMode,
  isChecked,
  selectionOrder,
  hideNoteTitle,
  privacyMode,
  showUnpinButton = false,
  showNotebookChip,
  notebook,
  tagMap,
  isFirstInList = false,
  isFirstInGroup,
  isLastInGroup,
  groupLength,
  openRowMenu,
  lazyProgressTick: _lazyProgressTick,
  initialStaggerDelayMs = 0,
  rowMenuRef,
  onCardClick,
  onLongPressSelect,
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
  const effectivePreview = searchPreviewOverride || preview;
  const showPreview = !compact && Boolean(effectivePreview);
  const visibleTags = note.tags.slice(0, 2);
  const extraTagCount = Math.max(0, note.tags.length - 2);
  const rowHeightPx = compact ? 56 : showPreview ? 74 : 56;
  const minRowHeightClass = compact
    ? 'min-h-[56px]'
    : showPreview
      ? 'min-h-[74px]'
      : 'min-h-[56px]';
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
      {/* 4px left colour bar: flush left edge, full row height inside row (stops cleanly at the 2px divider) */}
      <span
        aria-hidden="true"
        data-testid="note-row-color-bar"
        className={`pointer-events-none absolute left-0 top-0 bottom-0 w-[4px] ${
          colorDot ?? 'bg-[var(--jl-outline-variant)]'
        }`}
      />
      {/* 24px multi-select numbered badge: inside row at top-left over colour-bar area (visual only; whole row is the ≥44px tap target) */}
      {selectMode && (
        <span
          aria-hidden="true"
          data-testid="note-select-badge"
          data-selected={isChecked ? 'true' : 'false'}
          data-selection-order={String(selectionOrder)}
          className={`pointer-events-none absolute left-[6px] top-1/2 -translate-y-1/2 z-10 w-[24px] h-[24px] rounded-full border-[1.5px] inline-flex items-center justify-center text-[12px] font-medium leading-none tabular-nums ${
            isChecked
              ? 'bg-[#2563EB] border-[#2563EB] text-white'
              : 'bg-white dark:bg-[var(--jl-surface-card)] border-[var(--jl-outline)]'
          }`}
        >
          {isChecked ? selectionOrder : null}
        </span>
      )}
      <div
        data-testid="note-row-inner"
        className={`${minRowHeightClass} py-[7.5px] pr-[16px] ${
          selectMode ? 'pl-[36px]' : 'pl-[13px]'
        } flex flex-col justify-center min-w-0 w-full`}
      >
        {/* Line 1: single-line 14/18px title + star/vault badge + solid green #3B6D11 pin at far right */}
        <div className="flex items-center gap-[5px] min-w-0">
          <h3 className="font-display text-[14px] font-medium tracking-[-0.01em] text-[var(--jl-heading)] leading-[18px] truncate min-w-0">
            {hideNoteTitle
              ? '••••••••'
              : note.unreadable
                ? note.title || 'Unreadable Encrypted Note'
                : note.title || 'Untitled Note'}
          </h3>
          {note.favorite && (
            <Star
              aria-hidden="true"
              className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0"
            />
          )}
          {(note.locked || note.unreadable) && (
            <span
              role="img"
              aria-label={
                note.unreadable ? 'Unreadable encrypted note' : 'Vaulted note'
              }
              title={
                note.unreadable ? 'Unreadable encrypted note' : 'Vaulted note'
              }
              className="inline-flex shrink-0"
            >
              <Lock
                aria-hidden="true"
                className={`w-3 h-3 shrink-0 ${
                  note.unreadable ? 'text-amber-500' : 'text-[var(--jl-muted)]'
                }`}
              />
            </span>
          )}
          {note.pinned && (
            showUnpinButton && !selectMode && onTogglePinNote ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePinNote(note.id);
                }}
                title="Unpin note"
                aria-label={`Unpin ${note.title || 'Untitled Note'}`}
                className="ml-auto w-4 h-4 flex items-center justify-center shrink-0 hover:opacity-75 transition-opacity"
              >
                <SolidPushpinIcon className="w-4 h-4 shrink-0" />
              </button>
            ) : (
              <span
                aria-hidden="true"
                className="ml-auto w-4 h-4 flex items-center justify-center shrink-0"
              >
                <SolidPushpinIcon className="w-4 h-4 shrink-0" />
              </span>
            )
          )}
        </div>

        {/* Line 2 (Brief only): 1-line 12/16px muted preview */}
        {showPreview && (
          <div className="mt-[5px] flex items-center gap-[5px] min-w-0">
            <p
              className={`text-[12px] text-[var(--jl-muted)] truncate leading-[16px] min-w-0 flex-1 transition-opacity ${
                privacyMode ? 'blur-xs group-hover:blur-none select-none' : ''
              }`}
            >
              {effectivePreview}
            </p>
          </div>
        )}

        {/* Meta row: Left group (flex-1 min-w-0 flex-wrap) = date, folder pill, tags (no truncation/overflow-hidden, each tag wraps to line 2 starting at date's left edge); Right group (flex-none self-start) = chips centered on the 16px date/folder line, always at the 16px right edge */}
        <div
          data-testid="note-row-meta"
          className={`${showPreview ? 'mt-[3px]' : 'mt-[6px]'} flex items-start gap-[6px] min-w-0`}
        >
          <div
            data-testid="note-row-meta-left"
            className="flex-1 min-w-0 flex flex-wrap items-center gap-x-[6px] gap-y-[2px]"
          >
            <span
              data-testid="note-row-date"
              className="text-[11px] font-normal leading-[16px] text-[var(--jl-muted)] shrink-0 tabular-nums"
            >
              {formatDateCompact(note.updatedAt, listDateStyle)}
            </span>
            {notebook && noteNbColor && showNotebookChip && (
              <span
                data-testid="note-card-notebook"
                className="h-[16px] px-[5px] rounded-[5px] text-[10px] font-semibold leading-none inline-flex items-center gap-1 shrink-0 min-w-0 max-w-full"
                style={{
                  backgroundColor: `${noteNbColor.hex}18`,
                  color: noteNbColor.hex,
                  boxShadow: `inset 0 0 0 1px ${noteNbColor.hex}35`,
                }}
              >
                <Folder className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate min-w-0 max-w-[110px]">{notebook.name}</span>
              </span>
            )}
            {visibleTags.length > 0 && (
              <span data-testid="note-card-tags" className="contents">
                {visibleTags.map((tag) => {
                  const tagItem = tagMap.get(tag.toLowerCase());
                  const tColor = resolveTagColorPreset(tagItem, tag);
                  return (
                    <span
                      key={tag}
                      data-testid="note-card-tag"
                      className="text-[11px] font-medium leading-[16px] whitespace-nowrap"
                      style={{ color: tColor.hex }}
                    >
                      #{tag}
                    </span>
                  );
                })}
                {extraTagCount > 0 && (
                  <span
                    data-testid="note-card-tags-more"
                    className="text-[11px] font-medium leading-[16px] text-[var(--jl-muted)] shrink-0 tabular-nums"
                  >
                    +{extraTagCount}
                  </span>
                )}
              </span>
            )}
          </div>

          {hasIndicators && (
            <div
              data-testid="note-row-meta-right"
              data-indicator-group="normal"
              className="flex-none self-start h-[16px] flex items-center justify-end gap-[4px] whitespace-nowrap"
            >
              {expensePill}
              {checklistPill}
            </div>
          )}
        </div>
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
          compact ? 'min-h-[46px] rounded-[14px] mb-1' : effectivePreview ? 'min-h-[66px]' : 'min-h-[50px]'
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
        data-testid="note-row-wrapper"
        data-has-top-divider={isFirstInList ? 'false' : 'true'}
        style={{
          contentVisibility: openRowMenu ? 'visible' : 'auto',
          containIntrinsicSize: `auto ${rowHeightPx}px`,
          ...(initialStaggerDelayMs > 0
            ? ({ '--jl-stagger-delay': `${initialStaggerDelayMs}ms` } as React.CSSProperties)
            : undefined),
        }}
        className={`relative box-border w-full ${
          isFirstInList ? '' : 'border-t-[2px] border-[var(--jl-outline)]'
        } ${
          initialStaggerDelayMs > 0 ? 'jl-list-stagger-item' : ''
        } ${minRowHeightClass}`}
      >
      <NoteRippleRow
        onClick={() => onCardClick(note.id, 'list', selectMode)}
        onLongPress={
          onLongPressSelect && !selectMode
            ? () => onLongPressSelect(note.id)
            : undefined
        }
        onOpenActionsMenu={
          onOpenActionsMenu
            ? (cx, cy) => onOpenActionsMenu(note.id, cx, cy)
            : undefined
        }
        ariaPressed={selectMode ? isChecked : undefined}
        ariaLabel={
          selectMode
            ? `${note.title || 'Untitled Note'}, ${
                isChecked ? `selected ${selectionOrder}` : 'not selected'
              }`
            : undefined
        }
        swipedOpen={swipedOpen}
        onSwipeOpenChange={(open) => onSwipeOpenChange?.(note.id, open)}
        swipeTray={swipeTray}
        swipeWidthPx={140}
        className={`group p-0 cursor-pointer ${
          selectMode && isChecked
            ? 'jl-note-row-checked'
            : selected
              ? 'jl-note-row-active'
              : 'bg-[var(--jl-list-surface)] hover:bg-[var(--jl-surface-container)]'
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

type ShowFilterId = 'all' | 'checklists' | 'media' | 'locked';

const SHOW_FILTER_LABELS: Record<Exclude<ShowFilterId, 'all'>, string> = {
  checklists: 'Checklists',
  media: 'Media',
  locked: 'Vaulted',
};

export const NoteList = React.memo(function NoteList({
  heading,
  contextKind = 'all_notes',
  contextColor = null,
  contextNotebook = null,
  contextTag = null,
  notes,
  notebooks,
  selectedNoteId,
  sortBy,
  sortDirection: controlledSortDirection,
  compact,
  indicatorStyle: controlledIndicatorStyle,
  listDateStyle: controlledListDateStyle,
  hideNoteTitle = false,
  privacyMode = false,
  searchQuery: controlledSearchQuery,
  onSearchChange,
  onToggleCompact,
  onIndicatorStyleChange,
  onListDateStyleChange,
  onSortChange,
  onSortDirectionChange,
  onSelectNote,
  onCreateNote,
  onCreateInkNote,
  onDuplicateNote,
  onMoveNotePosition,
  onTogglePinNote,
  onSoftDeleteNote,
  onBatchUpdateNotes,
  onBatchAddTag,
  onBatchDuplicateNotes,
  onBatchMergeNotes,
  onBatchSoftDeleteNotes,
  headerSlotEl = null,
  onSelectModeChange,
  dockPage: controlledDockPage,
  onDockPageChange,
  tags = [],
  notebookCounts = {},
  tagCounts = {},
  colorCounts = {},
  calendarNotes,
  onSelectAllNotes,
  onSelectNotebook,
  onSelectTag,
  onSelectColor,
  onOpenNotebooksManager,
  onOpenTagsManager,
  onSelectDayNotes,
  onOpenOrCreateDayNote,
  onOpenQuickLog,
  onOpenJournalForDate,
  metadataIndex: externalMetadataIndex,
  onOpenDiagnostics,
  onMarkMoment,
}: Props) {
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
  const [internalListDateStyle, setInternalListDateStyle] =
    useState<ListDateStyle>(DEFAULT_LIST_DATE_STYLE);
  const listDateStyle = normalizeListDateStyle(
    controlledListDateStyle ?? internalListDateStyle
  );
  const handleSelectListDateStyle = useCallback(
    (nextStyle: ListDateStyle) => {
      if (controlledListDateStyle === undefined) {
        setInternalListDateStyle(nextStyle);
      }
      onListDateStyleChange?.(nextStyle);
    },
    [controlledListDateStyle, onListDateStyleChange]
  );

  const [showFilter, setShowFilter] = useState<ShowFilterId>('all');
  const [internalSortDirection, setInternalSortDirection] = useState<'asc' | 'desc'>('desc');
  const sortDirection = controlledSortDirection ?? internalSortDirection;
  const handleSortDirectionChange = useCallback(
    (next: 'asc' | 'desc') => {
      if (controlledSortDirection === undefined) {
        setInternalSortDirection(next);
      }
      onSortDirectionChange?.(next);
    },
    [controlledSortDirection, onSortDirectionChange]
  );

  const [internalSearchQuery, setInternalSearchQuery] = useState('');
  const searchQuery = controlledSearchQuery ?? internalSearchQuery;
  const [searchFocused, setSearchFocused] = useState(false);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const handleSearchQueryChange = useCallback(
    (next: string) => {
      setSuggestionsDismissed(false);
      if (controlledSearchQuery === undefined) {
        setInternalSearchQuery(next);
      }
      onSearchChange?.(next);
    },
    [controlledSearchQuery, onSearchChange]
  );

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const [tagPopoverOpen, setTagPopoverOpen] = useState(false);
  const [swipedNoteId, setSwipedNoteId] = useState<string | null>(null);
  const [uncontrolledDockPage, setUncontrolledDockPage] = useState<
    'calendar' | 'tags' | 'notebooks' | 'pinned' | 'starred' | null
  >(null);
  const dockPage =
    controlledDockPage !== undefined ? controlledDockPage : uncontrolledDockPage;
  const isOverlayDockPage =
    dockPage === 'notebooks' ||
    dockPage === 'tags' ||
    dockPage === 'calendar';
  const setDockPage = (
    next:
      | ('calendar' | 'tags' | 'notebooks' | 'pinned' | 'starred' | null)
      | ((
          prev: 'calendar' | 'tags' | 'notebooks' | 'pinned' | 'starred' | null
        ) => 'calendar' | 'tags' | 'notebooks' | 'pinned' | 'starred' | null)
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
    const active = Boolean(!isOverlayDockPage && selectMode);
    if (lastSelectModeActiveRef.current !== active) {
      lastSelectModeActiveRef.current = active;
      onSelectModeChangeRef.current?.(active);
    }
  }, [isOverlayDockPage, selectMode]);

  useEffect(() => {
    return () => {
      if (lastSelectModeActiveRef.current) {
        lastSelectModeActiveRef.current = false;
        onSelectModeChangeRef.current?.(false);
      }
    };
  }, []);

  const [dockFilterQuery, setDockFilterQuery] = useState('');
  const todayIso = useMemo(() => formatLocalIsoDate(new Date()), []);
  const [selectedCalIso, setSelectedCalIso] = useState<string>(todayIso);
  const [openRowMenu, setOpenRowMenu] = useState<{
    noteId: string;
    top?: number;
    bottom?: number;
    left: number;
  } | null>(null);
  const moveMenuRef = useRef<HTMLDivElement | null>(null);
  const tagPopoverRef = useRef<HTMLDivElement | null>(null);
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
    const validSet = new Set(notes.map((n) => n.id));
    setSelectedIds((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.filter((id) => validSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [notes]);

  useEffect(() => {
    setDockFilterQuery((prev) => (prev === '' ? prev : ''));
    if (dockPage === 'pinned' || dockPage === 'starred') {
      setShowFilter((prev) => (prev === 'all' ? prev : 'all'));
    }
    if (isOverlayDockPage) {
      setSelectMode((prev) => (prev ? false : prev));
      setSelectedIds((prev) => (prev.length === 0 ? prev : []));
      setMoveMenuOpen((prev) => (prev ? false : prev));
      setTagPopoverOpen((prev) => (prev ? false : prev));
    }
  }, [dockPage, isOverlayDockPage]);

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
    if (!moveMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (moveMenuRef.current && !moveMenuRef.current.contains(e.target as Node)) {
        setMoveMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [moveMenuOpen]);

  useEffect(() => {
    if (!tagPopoverOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (tagPopoverRef.current && !tagPopoverRef.current.contains(e.target as Node)) {
        setTagPopoverOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [tagPopoverOpen]);

  const hasAnimatedInitialListRef = useRef(false);
  const visitedDockTabsRef = useRef<Set<'notebooks' | 'tags' | 'calendar'>>(
    new Set()
  );
  if (dockPage === 'notebooks' || dockPage === 'tags' || dockPage === 'calendar') {
    visitedDockTabsRef.current.add(dockPage);
  }
  const tabScrollContainerRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const tabScrollPositionsRef = useRef<Map<string, number>>(new Map());
  const activeViewKey = dockPage ?? 'notes';

  const rowHeightEstPx = compact ? 52 : 76;
  const VIRTUALIZE_THRESHOLD = 80;
  const VIRTUAL_OVERSCAN_ROWS = 10;
  const [virtualRange, setVirtualRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: 36,
  });
  const scrollRafRef = useRef<number | null>(null);

  const recomputeVirtualRange = useCallback(
    (scrollTop: number, clientHeight: number) => {
      const vpH = clientHeight > 0 ? clientHeight : 800;
      const start = Math.max(0, Math.floor(scrollTop / rowHeightEstPx) - VIRTUAL_OVERSCAN_ROWS);
      const visibleCount = Math.ceil(vpH / rowHeightEstPx) + VIRTUAL_OVERSCAN_ROWS * 2;
      const end = start + visibleCount;
      setVirtualRange((prev) =>
        prev.start === start && prev.end === end ? prev : { start, end }
      );
    },
    [rowHeightEstPx]
  );

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, []);

  const handleTabScroll = useCallback(
    (tabKey: string, e: React.UIEvent<HTMLDivElement>) => {
      const st = e.currentTarget.scrollTop;
      const ch = e.currentTarget.clientHeight;
      tabScrollPositionsRef.current.set(tabKey, st);
      if (tabKey === 'notes') {
        if (scrollRafRef.current !== null) return;
        const schedule =
          typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
            ? window.requestAnimationFrame
            : (cb: FrameRequestCallback) => {
                cb(0);
                return 0;
              };
        scrollRafRef.current = schedule(() => {
          scrollRafRef.current = null;
          recomputeVirtualRange(st, ch);
        });
      }
    },
    [recomputeVirtualRange]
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

  // Preserve scrollTop when switching Compact/Brief or indicator style
  const prevScrollAnchorRef = useRef<{ key: string; scrollTop: number } | null>(null);
  useLayoutEffect(() => {
    const el = tabScrollContainerRefs.current.notes;
    if (!el) return;
    const saved = tabScrollPositionsRef.current.get('notes');
    if (
      prevScrollAnchorRef.current &&
      prevScrollAnchorRef.current.key !== `${compact}|${indicatorStyle}` &&
      typeof saved === 'number' &&
      saved > 0
    ) {
      el.scrollTop = saved;
    }
    prevScrollAnchorRef.current = {
      key: `${compact}|${indicatorStyle}`,
      scrollTop: el.scrollTop,
    };
  }, [compact, indicatorStyle]);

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

  const {
    displayedNotes,
    pinnedNotes,
    regularNotes,
    orderedNotes,
    groupIndexMap,
  } = useMemo(() => {
    const q = !onSearchChange ? searchQuery.trim().toLowerCase() : '';
    const filtered = notes.filter((n) => {
      if (dockPage === 'pinned' && !n.pinned) return false;
      if (dockPage === 'starred' && !n.favorite) return false;
      if (showFilter === 'locked' && !n.locked) return false;
      if (showFilter === 'checklists' && !matchesQuickBlock(n, 'tasks')) return false;
      if (showFilter === 'media' && !matchesQuickBlock(n, 'media')) return false;
      if (q) {
        const hitTitle = (n.title || '').toLowerCase().includes(q);
        const hitBody =
          !n.locked && !n.unreadable && getCachedSearchText(n).includes(q);
        const hitTag = n.tags.some((t) => t.toLowerCase().includes(q));
        const hitJournalMeta =
          n.kind === 'journal' &&
          (resolveNoteDateKey(n).includes(q) ||
            formatDate(resolveNoteDateKey(n)).includes(q) ||
            (n.entryType ?? 'journal').includes(q));
        if (!hitTitle && !hitBody && !hitTag && !hitJournalMeta) return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (
        typeof a.sortIndex === 'number' &&
        typeof b.sortIndex === 'number' &&
        a.sortIndex !== b.sortIndex
      ) {
        return a.sortIndex - b.sortIndex;
      }
      const dir = sortDirection === 'asc' ? 1 : -1;
      if (sortBy === 'title') {
        const cmp = (a.title || 'Untitled').localeCompare(b.title || 'Untitled');
        return dir === 1 ? cmp : -cmp;
      }
      if (sortBy === 'created') {
        const cmp = Date.parse(a.createdAt) - Date.parse(b.createdAt);
        return dir === 1 ? cmp : -cmp;
      }
      const cmp = Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
      return dir === 1 ? cmp : -cmp;
    });

    return {
      displayedNotes: sorted,
      ...partitionPinnedAndRegularNotes(sorted),
    };
  }, [notes, dockPage, showFilter, searchQuery, onSearchChange, sortBy, sortDirection]);

  useEffect(() => {
    if (!hasAnimatedInitialListRef.current && orderedNotes.length > 0) {
      hasAnimatedInitialListRef.current = true;
    }
  }, [orderedNotes.length]);

  const activeSelectableNotes = displayedNotes;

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
    setTagPopoverOpen(false);
  };

  const selectionOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < selectedIds.length; i++) {
      map.set(selectedIds[i], i + 1);
    }
    return map;
  }, [selectedIds]);
  const [lazyProgressTicks, setLazyProgressTicks] = useState<
    Record<string, number>
  >({});
  const handleNotifyLazyProgressReady = useCallback((noteId: string) => {
    setLazyProgressTicks((prev) => ({
      ...prev,
      [noteId]: (prev[noteId] ?? 0) + 1,
    }));
  }, []);

  const effectiveMetadataIndex = useMemo(
    () => externalMetadataIndex ?? getCachedMetadataIndex(calendarNotes ?? notes),
    [externalMetadataIndex, calendarNotes, notes]
  );

  const calendarNotesByDate = useMemo(() => {
    const calendarSourceNotes = calendarNotes ?? notes;
    const map = new Map<string, NoteItem[]>();
    for (const n of calendarSourceNotes) {
      if (n.deletedAt) continue;
      const isoKey =
        n.kind === 'journal'
          ? resolveNoteDateKey(n)
          : toLocalIsoDateKey(n.dayDate) || toLocalIsoDateKey(n.updatedAt);
      if (!isoKey) continue;
      const arr = map.get(isoKey) ?? [];
      arr.push(n);
      map.set(isoKey, arr);
    }
    return map;
  }, [calendarNotes, notes]);

  const getCalendarDayMarker = useCallback(
    (iso: string): CalendarDayMarker => {
      const dot = effectiveMetadataIndex.calendarDotsByDate.get(iso);
      const dayNotes = calendarNotesByDate.get(iso);
      if ((!dot || dot.notesCount === 0) && (!dayNotes || dayNotes.length === 0)) {
        return EMPTY_DAY_MARKER;
      }
      let expenseCount = 0;
      let checklistCount = 0;
      if (dayNotes) {
        for (const n of dayNotes) {
          // Never scan journal note bodies or locked notes for calendar dots
          if (n.kind === 'journal' || n.unreadable || n.locked) continue;
          const p = getNoteProgressForList(n, () =>
            handleNotifyLazyProgressReady(n.id)
          );
          if (p.expense && p.expense.total > 0) expenseCount += 1;
          if (p.checklist && p.checklist.total > 0) checklistCount += 1;
        }
      }
      return {
        notesCount: dot?.notesCount ?? dayNotes?.length ?? 0,
        journalCount: dot?.journalCount ?? 0,
        expenseCount,
        checklistCount,
        mood: dot?.mood ?? null,
      };
    },
    [
      effectiveMetadataIndex,
      calendarNotesByDate,
      handleNotifyLazyProgressReady,
      lazyProgressTicks,
    ]
  );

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

  const handleCardLongPressSelect = useCallback((noteId: string) => {
    if (selectModeRef.current) return;
    setSwipedNoteId(null);
    setOpenRowMenu(null);
    setSelectMode(true);
    setSelectedIds((prev) =>
      prev.includes(noteId) ? prev : [...prev, noteId]
    );
  }, []);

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
        listDateStyle={listDateStyle}
        swipedOpen={false}
        selectMode={isSelectable}
        isChecked={isSelectable && selectionOrderMap.has(item.id)}
        selectionOrder={isSelectable ? (selectionOrderMap.get(item.id) ?? 0) : 0}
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

  // Separated Search Suggestions: Notebooks group vs Tags group
  const searchSuggestions = useMemo(() => {
    const rawQ = searchQuery.trim().replace(/^#+/, '').toLowerCase();
    if (!rawQ || !searchFocused || suggestionsDismissed || isOverlayDockPage) {
      return null;
    }
    const matchedNotebooks = notebooks
      .filter((nb) => !nb.deletedAt && nb.name.toLowerCase().includes(rawQ))
      .slice(0, 5);
    const matchedTags = tags
      .filter((t) => !t.deletedAt && t.name.toLowerCase().includes(rawQ))
      .slice(0, 5);
    if (matchedNotebooks.length === 0 && matchedTags.length === 0) {
      return null;
    }
    return { matchedNotebooks, matchedTags };
  }, [searchQuery, searchFocused, suggestionsDismissed, isOverlayDockPage, notebooks, tags]);

  const notesSuggestionsSlot = searchSuggestions ? (
    <div
      data-testid="search-taxonomy-suggestions"
      className="py-1 text-xs divide-y divide-[var(--jl-outline-variant)]"
    >
      {searchSuggestions.matchedNotebooks.length > 0 && (
        <div data-testid="search-suggestions-notebooks" className="py-1">
          <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
            Notebooks
          </div>
          {searchSuggestions.matchedNotebooks.map((nb) => {
            const nbColor = resolveNotebookColorPreset(nb);
            const count = notebookCounts[nb.id] ?? 0;
            return (
              <button
                key={nb.id}
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onSelectNotebook?.(nb.id);
                  handleSearchQueryChange('');
                  setSuggestionsDismissed(true);
                }}
                onClick={() => {
                  onSelectNotebook?.(nb.id);
                  handleSearchQueryChange('');
                  setSuggestionsDismissed(true);
                }}
                className="w-full min-h-[36px] px-3 py-1.5 text-left flex items-center justify-between gap-2 text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Folder
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: nbColor.hex }}
                  />
                  <span className="font-medium truncate">{nb.name}</span>
                </span>
                <span className="text-[11px] font-semibold text-[var(--jl-muted)] tabular-nums shrink-0">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {searchSuggestions.matchedTags.length > 0 && (
        <div data-testid="search-suggestions-tags" className="py-1">
          <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
            Tags
          </div>
          {searchSuggestions.matchedTags.map((tag) => {
            const tColor = resolveTagColorPreset(tag);
            const count = getTagCountCaseInsensitive(tagCounts, tag.name);
            return (
              <button
                key={tag.id}
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onSelectTag?.(tag.name);
                  handleSearchQueryChange('');
                  setSuggestionsDismissed(true);
                }}
                onClick={() => {
                  onSelectTag?.(tag.name);
                  handleSearchQueryChange('');
                  setSuggestionsDismissed(true);
                }}
                className="w-full min-h-[36px] px-3 py-1.5 text-left flex items-center justify-between gap-2 text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <span
                    className="font-medium truncate"
                    style={{ color: tColor.hex }}
                  >
                    #{tag.name}
                  </span>
                </span>
                <span className="text-[11px] font-semibold text-[var(--jl-muted)] tabular-nums shrink-0">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  ) : null;

  const isDedicatedListTab =
    dockPage === 'pinned' ||
    dockPage === 'starred' ||
    contextKind === 'favorites';

  const activeFilterBadge = isDedicatedListTab
    ? null
    : showFilter !== 'all'
      ? {
          label: SHOW_FILTER_LABELS[showFilter],
          onClear: () => setShowFilter('all'),
        }
      : contextKind !== 'all_notes' && onSelectAllNotes
        ? {
            label:
              contextKind === 'tag' && contextTag
                ? `#${contextTag.name}`
                : heading,
            onClear: () => onSelectAllNotes(),
          }
        : null;

  const notesMenuSections: PageHeaderMenuSection[] = [
    ...(onCreateInkNote
      ? [
          {
            id: 'create',
            label: 'Create',
            items: [
              {
                id: 'new_ink_note',
                label: 'New Ink / Draw Note',
                onSelect: onCreateInkNote,
              },
            ],
          },
        ]
      : []),
    {
      id: 'show',
      label: 'Show',
      layout: 'chips',
      items: (
        [
          { id: 'all', label: 'All' },
          { id: 'checklists', label: 'Checklists' },
          { id: 'media', label: 'Media' },
          { id: 'locked', label: 'Vaulted' },
        ] as Array<{ id: ShowFilterId; label: string }>
      ).map((item) => ({
        id: `show_${item.id}`,
        label: item.label,
        role: 'menuitemradio' as const,
        checked: showFilter === item.id,
        onSelect: () => {
          setShowFilter(item.id);
          if (item.id === 'all' && contextKind !== 'all_notes') {
            onSelectAllNotes?.();
          }
        },
      })),
    },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          id: 'view_compact',
          label: 'Compact rows',
          role: 'menuitemcheckbox',
          checked: compact,
          onSelect: onToggleCompact,
        },
      ],
      renderCustomContent: (closeMenu) => (
        <div className="mt-1 pt-1.5 pb-1 px-2.5 border-t border-[var(--jl-outline-variant)] space-y-2.5">
          <div>
            <div
              className="px-0.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--jl-muted)' }}
            >
              List date
            </div>
            <div
              role="radiogroup"
              aria-label="List date format"
              data-testid="list-date-style-toggle"
              className="grid grid-cols-2 gap-1.5"
            >
              {(['DD-MON', 'DD-MM'] as const).map((styleId) => {
                const active = listDateStyle === styleId;
                return (
                  <button
                    key={styleId}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`list-date-style-${styleId}`}
                    onClick={() => {
                      handleSelectListDateStyle(styleId);
                      closeMenu();
                    }}
                    className={`min-h-[36px] px-2 rounded-lg text-[11px] font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--jl-primary)] ${
                      active
                        ? 'border-2 bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)] border-[var(--jl-primary)]'
                        : 'border bg-transparent border-[var(--jl-outline-variant)] text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                    }`}
                  >
                    {styleId}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div
              className="px-0.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider"
            style={{ color: 'var(--jl-muted)' }}
          >
            Chip style
          </div>
          <div
            role="radiogroup"
            aria-label="Chip style"
            data-testid="chip-style-grid"
            className="grid grid-cols-3 gap-1.5"
          >
            {NOTE_INDICATOR_STYLES.map((opt) => {
              const active = indicatorStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`chip-style-tile-${opt.id}`}
                  onClick={() => {
                    handleSelectIndicatorStyle(opt.id);
                    closeMenu();
                  }}
                  className={`min-h-[54px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--jl-primary)] ${
                    active
                      ? 'border-2 bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)] border-[var(--jl-primary)] font-semibold'
                      : 'border bg-transparent border-[var(--jl-outline-variant)] text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                  }`}
                >
                  <span className="pointer-events-none inline-flex">
                    <ProgressPill
                      variant="expense"
                      styleId={opt.id}
                      percent={50}
                      currency="₹"
                      checked={1}
                      total={2}
                      title={opt.shortLabel}
                    />
                  </span>
                  <span className="text-[9.5px] leading-[11px] text-center">
                    {opt.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
          </div>
        </div>
      ),
    },
    {
      id: 'actions',
      label: 'Actions',
      items: [
        {
          id: 'select_notes',
          label: selectMode ? 'Done selecting' : 'Select notes',
          role: 'menuitemcheckbox',
          checked: selectMode,
          onSelect: () => {
            if (selectMode) exitSelectMode();
            else setSelectMode(true);
          },
        },
        ...(onSelectDayNotes
          ? [
              {
                id: 'open_journal',
                label: 'Open Journal',
                onSelect: () => {
                  setDockPage(null);
                  onSelectDayNotes();
                },
              },
            ]
          : []),
        ...(onOpenQuickLog
          ? [
              {
                id: 'open_quick_log',
                label: 'Quick Add',
                onSelect: onOpenQuickLog,
              },
            ]
          : []),
      ],
    },
  ];

  const handleBatchTagSelection = (rawTag: string) => {
    const cleaned = rawTag.trim().replace(/^#+/, '');
    if (!cleaned || selectedIds.length === 0) return;
    if (onBatchAddTag) {
      onBatchAddTag(selectedIds, cleaned);
    } else if (onBatchUpdateNotes) {
      const targetKey = normalizeTagKey(cleaned);
      const selectedNote = notes.find((n) => selectedIds.includes(n.id));
      const existing = selectedNote?.tags ?? [];
      if (!existing.some((t) => normalizeTagKey(t) === targetKey)) {
        onBatchUpdateNotes(selectedIds, { tags: [...existing, cleaned] });
      }
    }
    setTagPopoverOpen(false);
  };

  return (
    <div className="w-full md:w-76 lg:w-80 border-r border-[var(--jl-outline-variant)] jl-panel-bg flex flex-col h-full shrink-0">
      {/* Single-row PageHeader for Notes, Pinned, and Starred (portaled into App top bar when available) */}
      {!isOverlayDockPage && !selectMode && (() => {
        const notesHeaderBar = (
          <div
            onFocus={() => setSearchFocused(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setSearchFocused(false);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSuggestionsDismissed(true);
              }
            }}
            className="flex-1 min-w-0 w-full"
          >
            <PageHeader
              compactSingleRow
              title={
                dockPage === 'pinned'
                  ? 'Pinned'
                  : dockPage === 'starred'
                    ? 'Starred'
                    : contextKind === 'all_notes'
                      ? 'Notes'
                      : heading
              }
              count={orderedNotes.length}
              primaryAction={{
                label: 'New',
                icon: <Plus className="w-4 h-4 stroke-[2.4]" />,
                onClick: onCreateNote,
                ariaLabel: 'New note',
              }}
              sortControl={{
                ariaLabel: 'Sort notes',
                value: sortBy,
                direction: sortDirection,
                onChange: (next) => onSortChange(next as NoteSortOrder),
                onDirectionChange: handleSortDirectionChange,
                options: [
                  { id: 'updated', label: 'Last Edited' },
                  { id: 'created', label: 'Date Created' },
                  { id: 'title', label: 'Title' },
                ],
              }}
              menuSections={notesMenuSections}
              menuAriaLabel="Notes options"
              search={{
                value: searchQuery,
                onChange: handleSearchQueryChange,
                placeholder: 'Search in notes',
                ariaLabel: 'Search in notes',
                suggestionsSlot: notesSuggestionsSlot,
              }}
              activeFilter={activeFilterBadge}
            />
          </div>
        );

        return (
          <>
            {headerSlotEl
              ? createPortal(notesHeaderBar, headerSlotEl)
              : (
                  <div className="px-2.5 pt-2 pb-1 shrink-0">
                    {notesHeaderBar}
                  </div>
                )}
            {activeFilterBadge && (
              <div className="px-2.5 pt-1.5 pb-0.5 flex items-center shrink-0">
                <button
                  type="button"
                  onClick={activeFilterBadge.onClear}
                  aria-label={`Clear ${activeFilterBadge.label} filter`}
                  className="h-7 px-2.5 rounded-full jl-tonal-chip jl-stitch-chip border text-xs font-semibold inline-flex items-center gap-1.5 m3-spring active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
                >
                  <span>{activeFilterBadge.label}</span>
                  <X className="w-3 h-3 shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        );
      })()}

      {/* Contextual Multi-Select Header: Portaled into Top Navbar slot when available */}
      {!isOverlayDockPage && selectMode && (() => {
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
                  <div className="px-2 pb-1 shrink-0">
                    {selectionHeaderBar}
                  </div>
                )}
          </>
        );
      })()}

      {(isOverlayDockPage || visitedDockTabsRef.current.size > 0) && (
        /* Full-Height Material 3 Expressive In-Panel Pages — kept mounted once visited with per-tab scroll preservation */
        <div
          data-stitch-zone={
            isOverlayDockPage ? 'craft' : undefined
          }
          className={`${
            isOverlayDockPage
              ? 'flex flex-1 min-h-0 flex-col overflow-hidden jl-panel-bg'
              : 'hidden'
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
                  {/* Single-row PageHeader for Notebooks Dock (portaled into App top bar when active) */}
                  {isActiveTab && (() => {
                    const notebooksHeaderBar = (
                      <PageHeader
                        compactSingleRow
                        primaryActionDisplay="responsive-pill"
                        title="Notebooks"
                        count={activeNotebooks.length}
                        primaryAction={
                          onOpenNotebooksManager
                            ? {
                                label: 'Manage',
                                ariaLabel: 'Manage',
                                onClick: () => {
                                  setDockPage(null);
                                  onOpenNotebooksManager();
                                },
                              }
                            : undefined
                        }
                        search={{
                          value: dockFilterQuery,
                          onChange: setDockFilterQuery,
                          placeholder: 'Search notebooks…',
                          ariaLabel: 'Search notebooks',
                        }}
                      />
                    );
                    return headerSlotEl
                      ? createPortal(notebooksHeaderBar, headerSlotEl)
                      : (
                          <div className="px-2.5 pt-[7px] pb-[10px] border-b border-[var(--jl-outline-variant)] shrink-0">
                            {notebooksHeaderBar}
                          </div>
                        );
                  })()}

                  <div
                    ref={(el) => {
                      tabScrollContainerRefs.current.notebooks = el;
                    }}
                    onScroll={(e) => handleTabScroll('notebooks', e)}
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pt-[8px] pb-4"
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
                  {/* Single-row PageHeader for Tags Dock (portaled into App top bar when active; no search) */}
                  {isActiveTab && (() => {
                    const tagsHeaderBar = (
                      <PageHeader
                        compactSingleRow
                        primaryActionDisplay="pill"
                        title="Tags"
                        count={activeTags.length}
                        primaryAction={
                          onOpenTagsManager
                            ? {
                                label: 'Manage',
                                ariaLabel: 'Manage',
                                onClick: () => {
                                  setDockPage(null);
                                  onOpenTagsManager();
                                },
                              }
                            : undefined
                        }
                      />
                    );
                    return headerSlotEl
                      ? createPortal(tagsHeaderBar, headerSlotEl)
                      : (
                          <div className="px-2.5 pt-[7px] pb-[10px] border-b border-[var(--jl-outline-variant)] shrink-0">
                            {tagsHeaderBar}
                          </div>
                        );
                  })()}

                  <div
                    ref={(el) => {
                      tabScrollContainerRefs.current.tags = el;
                    }}
                    onScroll={(e) => handleTabScroll('tags', e)}
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pt-[8px] pb-4 space-y-3"
                  >
                    {/* Note Colors (kept strictly separate from #Tags) */}
                    {onSelectColor && (
                      <div className="p-3 rounded-[24px] bg-white dark:bg-zinc-900/95 jl-surface border border-slate-200/75 dark:border-zinc-800/80 jl-border space-y-2">
                        <div className="px-0.5 flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                            Note Colors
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

                    {/* Note: Tag search lives in PageHeader above */}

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
              const selectedDayNotes = calendarNotesByDate.get(selectedCalIso) ?? [];
              const selectedDateObj = new Date(`${selectedCalIso}T12:00:00`);
              const readableSelectedDate = Number.isNaN(
                selectedDateObj.getTime()
              )
                ? formatDate(selectedCalIso)
                : `${formatWeekdayShort(selectedDateObj)} · ${formatDate(selectedCalIso)}`;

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
                  {/* Single-row PageHeader for Calendar Dock (portaled into App top bar when active) */}
                  {isActiveTab && (() => {
                    const calendarHeaderBar = (
                      <PageHeader
                        compactSingleRow
                        primaryActionDisplay="pill"
                        title="Calendar"
                        count={selectedDayNotes.length}
                        primaryAction={
                          onSelectDayNotes
                            ? {
                                label: 'Journal',
                                ariaLabel: 'Journal',
                                onClick: () => {
                                  setDockPage(null);
                                  onSelectDayNotes();
                                },
                              }
                            : undefined
                        }
                      />
                    );
                    return headerSlotEl
                      ? createPortal(calendarHeaderBar, headerSlotEl)
                      : (
                          <div className="px-2.5 pt-[7px] pb-[10px] border-b border-[var(--jl-outline-variant)] shrink-0">
                            {calendarHeaderBar}
                          </div>
                        );
                  })()}

                  <div
                    ref={(el) => {
                      tabScrollContainerRefs.current.calendar = el;
                    }}
                    onScroll={(e) => handleTabScroll('calendar', e)}
                    className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pt-[8px] pb-4 space-y-3"
                  >
                    <WeeklyDateStrip
                      selectedIso={selectedCalIso}
                      todayIso={todayIso}
                      onSelectDate={setSelectedCalIso}
                      getDayMarker={getCalendarDayMarker}
                    />

                    {/* Selected Day Notes Section */}
                    <div className="space-y-2">
                      <div className="px-1 flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-extrabold text-slate-700 dark:text-zinc-200">
                          {selectedCalIso === todayIso
                            ? `Today · ${readableSelectedDate}`
                            : readableSelectedDate}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {onOpenJournalForDate &&
                            (effectiveMetadataIndex.calendarDotsByDate.get(selectedCalIso)
                              ?.journalCount ?? 0) > 0 && (
                              <button
                                type="button"
                                data-testid="calendar-open-journal-day"
                                onClick={() => {
                                  setDockPage(null);
                                  onOpenJournalForDate(selectedCalIso);
                                }}
                                className="h-7.5 px-2.5 rounded-full border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[11px] font-bold text-[var(--jl-heading)] inline-flex items-center gap-1 active:scale-95 transition-transform shrink-0"
                              >
                                <BookOpen className="w-3 h-3" aria-hidden="true" />
                                <span>Journal</span>
                              </button>
                            )}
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

          {/* Main Notes / Pinned / Starred list shares the virtualized container below */}
        </div>
      )}

      {/* Main Notes Virtualized Container — stays mounted across tab switches & preserves scrollTop */}
      <div
        ref={(el) => {
          tabScrollContainerRefs.current.notes = el;
        }}
        onScroll={(e) => handleTabScroll('notes', e)}
        aria-hidden={isOverlayDockPage}
        className={
          isOverlayDockPage
            ? 'hidden'
            : 'jl-tab-panel flex-1 overflow-y-auto overflow-x-hidden pb-2'
        }
      >
        {orderedNotes.length === 0 ? (
          <div data-stitch-zone="craft" className="p-7 text-center flex flex-col items-center gap-2.5 mx-2 mt-2 rounded-2xl border jl-panel-card jl-stitch-box">
            {showFilter !== 'all' ? (
              <>
                <M3Shape
                  shape="clover"
                  className="w-14 h-14 jl-float-gentle"
                  fillClassName="text-emerald-100/90 dark:text-emerald-950/70"
                >
                  <ListFilter className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </M3Shape>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No notes match &ldquo;{SHOW_FILTER_LABELS[showFilter]}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => setShowFilter('all')}
                  className="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold m3-spring active:scale-95"
                >
                  Clear Filter
                </button>
              </>
            ) : dockPage === 'pinned' ? (
              <>
                <M3Shape
                  shape="clover"
                  className="w-14 h-14 jl-float-gentle"
                  fillClassName="text-emerald-100/90 dark:text-emerald-950/70"
                >
                  <Pin className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </M3Shape>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No pinned notes yet
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pin any note to keep it quick to reach here.
                </p>
              </>
            ) : dockPage === 'starred' || contextKind === 'favorites' ? (
              <>
                <M3Shape
                  shape="clover"
                  className="w-14 h-14 jl-float-gentle"
                  fillClassName="text-amber-100/90 dark:text-amber-950/60"
                >
                  <Star className="w-5 h-5 text-amber-500 dark:text-amber-400" />
                </M3Shape>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No starred notes yet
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
        ) : (() => {
          const renderNoteRow = (
            note: (typeof orderedNotes)[number],
            idx: number,
            isFirstInContainer: boolean
          ) => {
            const noteNotebook = note.notebookId
              ? (notebookMap.get(note.notebookId) ?? null)
              : null;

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

            const searchPreviewOverride = searchQuery.trim()
              ? buildSearchMatchSnippet(note, searchQuery)
              : undefined;

            return (
              <React.Fragment key={note.id}>
                <NoteCard
                  variant="list"
                  note={note}
                  searchPreviewOverride={searchPreviewOverride}
                  selected={selectedNoteId === note.id}
                  compact={compact}
                  indicatorStyle={indicatorStyle}
                  listDateStyle={listDateStyle}
                  swipedOpen={swipedNoteId === note.id}
                  selectMode={selectMode}
                  isChecked={selectionOrderMap.has(note.id)}
                  selectionOrder={selectionOrderMap.get(note.id) ?? 0}
                  hideNoteTitle={hideNoteTitle}
                  privacyMode={privacyMode}
                  showNotebookChip={contextKind !== 'notebook'}
                  notebook={noteNotebook}
                  tagMap={tagMap}
                  isFirstInList={isFirstInContainer}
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
                  onLongPressSelect={handleCardLongPressSelect}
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
          };

          const renderWindowedRows = (
            list: typeof orderedNotes,
            globalOffset: number
          ) => {
            if (list.length <= VIRTUALIZE_THRESHOLD) {
              return list.map((note, idx) =>
                renderNoteRow(note, globalOffset + idx, idx === 0)
              );
            }
            const startIdx = Math.min(list.length, Math.max(0, virtualRange.start));
            const endIdx = Math.min(list.length, Math.max(startIdx + 1, virtualRange.end));
            const topPad = startIdx * rowHeightEstPx;
            const bottomPad = Math.max(0, (list.length - endIdx) * rowHeightEstPx);
            return (
              <>
                {topPad > 0 && (
                  <div
                    aria-hidden="true"
                    data-virtual-spacer="top"
                    style={{ height: `${topPad}px` }}
                  />
                )}
                {list
                  .slice(startIdx, endIdx)
                  .map((note, offset) =>
                    renderNoteRow(
                      note,
                      globalOffset + startIdx + offset,
                      startIdx + offset === 0
                    )
                  )}
                {bottomPad > 0 && (
                  <div
                    aria-hidden="true"
                    data-virtual-spacer="bottom"
                    style={{ height: `${bottomPad}px` }}
                  />
                )}
              </>
            );
          };

          const showSplitPinnedAndAll =
            contextKind === 'all_notes' &&
            dockPage === null &&
            pinnedNotes.length > 0 &&
            regularNotes.length > 0;

          if (showSplitPinnedAndAll) {
            return (
              <>
                <div
                  data-testid="notes-list-container"
                  data-stitch-zone="craft"
                  className="mx-2.5 my-1.5 rounded-[16px] border-[0.5px] border-[var(--jl-outline-variant)] bg-[var(--jl-list-surface)] overflow-hidden jl-stitch-box"
                >
                  {pinnedNotes.map((note, idx) => renderNoteRow(note, idx, idx === 0))}
                </div>

                <div
                  data-testid="all-notes-section-label"
                  className="mx-3 my-2 flex items-center gap-2.5 select-none"
                >
                  <span
                    className="flex-1 h-[1px] bg-[var(--jl-outline-variant)]"
                    aria-hidden="true"
                  />
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--jl-muted)]">
                      ALL
                    </span>
                    <span className="h-[18px] min-w-[20px] px-1.5 rounded-full bg-[var(--jl-surface-container-high)] text-[10.5px] font-semibold text-[var(--jl-heading)] inline-flex items-center justify-center tabular-nums">
                      {regularNotes.length}
                    </span>
                  </span>
                  <span
                    className="flex-1 h-[1px] bg-[var(--jl-outline-variant)]"
                    aria-hidden="true"
                  />
                </div>

                <div
                  data-testid="notes-list-container"
                  data-stitch-zone="craft"
                  className="mx-2.5 my-1.5 rounded-[16px] border-[0.5px] border-[var(--jl-outline-variant)] bg-[var(--jl-list-surface)] overflow-hidden jl-stitch-box"
                >
                  {renderWindowedRows(regularNotes, pinnedNotes.length)}
                </div>
              </>
            );
          }

          return (
            <div
              data-testid="notes-list-container"
              data-stitch-zone="craft"
              className="mx-2.5 my-1.5 rounded-[16px] border-[0.5px] border-[var(--jl-outline-variant)] bg-[var(--jl-list-surface)] overflow-hidden jl-stitch-box"
            >
              {renderWindowedRows(orderedNotes, 0)}
            </div>
          );
        })()}
      </div>

      {/* Sticky Bottom Selection Action Bar */}
      {!isOverlayDockPage && selectMode && selectedIds.length > 0 && (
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
                      onClick={() => {
                        setTagPopoverOpen(false);
                        setMoveMenuOpen((v) => !v);
                      }}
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

            {(onBatchAddTag || onBatchUpdateNotes) && (
              <div ref={tagPopoverRef} className="relative">
                <TooltipHint
                  label="Tag Selected"
                  description="Add a tag to all selected notes"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setMoveMenuOpen(false);
                      setTagPopoverOpen((v) => !v);
                    }}
                    className="h-7 px-2 rounded-lg bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)] text-[10.5px] font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container-high)] inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
                  >
                    <Hash className="w-3 h-3 text-[var(--jl-primary)]" />
                    <span>Tag</span>
                  </button>
                </TooltipHint>
                {tagPopoverOpen && (
                  <div className="absolute right-0 bottom-full mb-1.5 w-60 rounded-xl border border-[var(--jl-outline)] jl-panel-card shadow-xl p-2 z-50 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
                      Add tag to {selectedIds.length} note
                      {selectedIds.length === 1 ? '' : 's'}
                    </div>
                    <TagAutocompleteInput
                      existingTags={tags}
                      notes={notes}
                      placeholder="Type #tag…"
                      ariaLabel="Batch add tag"
                      dropdownDirection="up"
                      autoFocus
                      onSelectTag={handleBatchTagSelection}
                    />
                  </div>
                )}
              </div>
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

      {/* Restored 6-Tab Bottom Navigation: Notes | Notebooks | Tags | Calendar | Pinned | Starred */}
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
                  : dockPage === 'starred' ||
                      (contextKind === 'favorites' && !dockPage)
                    ? 5
                    : 0;

        const tabs = [
          {
            id: 'notes' as const,
            label: 'Notes',
            icon: DockNotesStackIcon,
            active: activeDockIndex === 0,
            onClick: () => {
              setDockPage(null);
              onSelectAllNotes?.();
            },
          },
          {
            id: 'notebooks' as const,
            label: 'Notebooks',
            icon: BookOpen,
            active: activeDockIndex === 1,
            onClick: () =>
              setDockPage((cur) => (cur === 'notebooks' ? null : 'notebooks')),
          },
          {
            id: 'tags' as const,
            label: 'Tags',
            icon: Tag,
            active: activeDockIndex === 2,
            onClick: () =>
              setDockPage((cur) => (cur === 'tags' ? null : 'tags')),
          },
          {
            id: 'calendar' as const,
            label: 'Calendar',
            icon: Calendar,
            active: activeDockIndex === 3,
            onClick: () =>
              setDockPage((cur) => (cur === 'calendar' ? null : 'calendar')),
          },
          {
            id: 'pinned' as const,
            label: 'Pinned',
            icon: Pin,
            active: activeDockIndex === 4,
            onClick: () =>
              setDockPage((cur) => (cur === 'pinned' ? null : 'pinned')),
          },
          {
            id: 'starred' as const,
            label: 'Starred',
            icon: Star,
            active: activeDockIndex === 5,
            onClick: () => {
              if (contextKind === 'favorites' && !dockPage) {
                onSelectAllNotes?.();
              } else {
                setDockPage((cur) => (cur === 'starred' ? null : 'starred'));
              }
            },
          },
        ];

        return (
          <nav
            ref={dockRef}
            aria-label="Bottom navigation"
            className="shrink-0 border-t border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] py-1 pl-[max(0.375rem,var(--jl-safe-left))] pr-[max(0.375rem,var(--jl-safe-right))] pb-[max(0.25rem,var(--jl-safe-bottom))] select-none z-30"
          >
            <div className="relative grid grid-cols-6 items-center gap-1">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-label={tab.label}
                    title={tab.label}
                    aria-current={tab.active ? 'page' : undefined}
                    onClick={tab.onClick}
                    className={`relative h-[36px] rounded-xl flex items-center justify-center transition-colors m3-spring active:scale-95 before:content-[''] before:absolute before:-inset-y-1 before:inset-x-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--jl-primary)] ${
                      tab.active
                        ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)]'
                        : 'text-[var(--jl-muted)] hover:text-[var(--jl-heading)] hover:bg-[var(--jl-surface-container)]'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px] stroke-[2] shrink-0" />
                  </button>
                );
              })}
            </div>
          </nav>
        );
      })()}
    </div>
  );
});
