import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  NoteItem,
  TagItem,
  WorkspaceSpaceItem,
} from '../types/jivanlekh';
import {
  extractNoteProgress,
  formatExpenseAmount,
} from '../lib/expenseParser';
import {
  resolveNotebookColorPreset,
  resolveTagColorPreset,
  TagIconBadge,
} from '../lib/notebookIcons';
import { NotebookCoverArt } from '../lib/notebookCovers';
import { stripInlineFormatting } from '../lib/inlineRichText';
import { M3Shape } from './M3Shape';
import { NOTE_COLORS } from './Sidebar';

interface NoteCardDerived {
  progress: ReturnType<typeof extractNoteProgress>;
  preview: string;
}

const NOTE_CARD_DERIVED_CACHE = new WeakMap<NoteItem, NoteCardDerived>();

function buildNotePreviewSnippet(content: string): string {
  if (!content) return '';
  // Bound regex scanning to the leading 3,200 chars so huge sheets/sketches never stall NoteList rendering.
  const slice = content.length > 3200 ? content.slice(0, 3200) : content;
  const cleanedFences = slice.includes(':::')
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
  return stripInlineFormatting(cleanedFences)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/:::[\w-]+[^\n]*|:::|```[\w-]*|\$\$/g, ' ')
    .replace(/[#>*`[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function getNoteCardDerived(note: NoteItem): NoteCardDerived {
  const cached = NOTE_CARD_DERIVED_CACHE.get(note);
  if (cached) return cached;
  const computed: NoteCardDerived = note.unreadable
    ? {
        progress: {},
        preview: 'Encrypted note could not be decrypted (kept untouched)',
      }
    : note.locked
      ? {
          progress: {},
          preview: 'AES-256-GCM Encrypted Vault Note',
        }
      : {
          progress: extractNoteProgress(note.content),
          preview: buildNotePreviewSnippet(note.content || ''),
        };
  NOTE_CARD_DERIVED_CACHE.set(note, computed);
  return computed;
}

export type NoteSortOrder = 'updated' | 'created' | 'title';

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
  hideNoteTitle?: boolean;
  privacyMode?: boolean;
  onToggleCompact: () => void;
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
  compact?: boolean;
  currency?: string;
  checked: number;
  total: number;
}

const ProgressPill = React.memo(function ProgressPill({
  variant,
  percent,
  title,
  compact = false,
  currency = '₹',
  checked,
  total,
}: ProgressPillProps) {
  const clampedPct = Math.min(100, Math.max(0, percent));
  const isExpense = variant === 'expense';
  const label = `${checked}/${total}`;
  const cssH = 20;
  const cssW = Math.max(compact ? 38 : 42, 20 + label.length * 6);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rawDpr = window.devicePixelRatio || 1;
      const physW = Math.max(1, Math.round(cssW * rawDpr));
      const physH = Math.max(1, Math.round(cssH * rawDpr));

      if (canvas.width !== physW) canvas.width = physW;
      if (canvas.height !== physH) canvas.height = physH;

      const isDark = document.documentElement.classList.contains('dark');
      const bgColor = isExpense
        ? isDark
          ? 'rgba(67, 20, 7, 0.65)'
          : '#FDF3E7'
        : isDark
          ? 'rgba(2, 44, 34, 0.65)'
          : '#E9F7EF';
      const fgColor = isExpense
        ? isDark
          ? '#FCD34D'
          : '#B45309'
        : isDark
          ? '#6EE7B7'
          : '#047857';
      const barColor = isExpense
        ? isDark
          ? '#FBBF24'
          : '#B45309'
        : isDark
          ? '#34D399'
          : '#047857';
      const trackColor = isDark ? '#64748B' : '#94A3B8';

      ctx.clearRect(0, 0, physW, physH);

      // 1. Rounded pill background
      const radius = Math.max(3, Math.round(6 * rawDpr));
      ctx.beginPath();
      ctx.roundRect(0, 0, physW, physH, radius);
      ctx.fillStyle = bgColor;
      ctx.fill();

      // 2. Integer physical-pixel vertical metrics (identical across every pill & row)
      const padX = Math.max(4, Math.round((compact ? 5 : 6) * rawDpr));
      const topPad = Math.max(2, Math.round(2.3 * rawDpr));
      const barH = Math.max(2, Math.round(2.85 * rawDpr));
      const gapH = Math.max(3, Math.round(3.35 * rawDpr));
      const barY = topPad;
      const barW = Math.max(4, physW - padX * 2);

      // 3. Crisp 3px progress bar + unfilled grey track
      if (clampedPct >= 100) {
        ctx.fillStyle = barColor;
        ctx.fillRect(padX, barY, barW, barH);
      } else if (clampedPct <= 0) {
        ctx.fillStyle = trackColor;
        ctx.fillRect(padX, barY, barW, barH);
      } else {
        const fillW = Math.max(
          1,
          Math.min(barW - 1, Math.round((barW * clampedPct) / 100))
        );
        ctx.fillStyle = barColor;
        ctx.fillRect(padX, barY, fillW, barH);
        ctx.fillStyle = trackColor;
        ctx.fillRect(padX + fillW, barY, barW - fillW, barH);
      }

      // 4. Icon + checked/total digits at fixed integer row below gapH
      const contentTopY = barY + barH + gapH;
      const fontPx = Math.max(8, Math.round(9.8 * rawDpr));
      ctx.font = `700 ${fontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.textBaseline = 'alphabetic';

      const refMetrics = ctx.measureText('0123456789/');
      const digitAscent = Math.max(
        6,
        Math.round(refMetrics.actualBoundingBoxAscent || fontPx * 0.74)
      );
      const glyphH = digitAscent;
      const labelW = Math.ceil(ctx.measureText(label).width);
      const iconW = Math.max(6, Math.round(8.5 * rawDpr));
      const iconGap = Math.max(2, Math.round(2.5 * rawDpr));
      const totalContentW = iconW + iconGap + labelW;
      const startX = Math.max(
        padX,
        Math.round((physW - totalContentW) / 2)
      );

      // Draw icon (₹ or ✓) aligned to [contentTopY, contentTopY + glyphH]
      ctx.strokeStyle = fgColor;
      ctx.fillStyle = fgColor;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (isExpense) {
        if (currency === '₹') {
          ctx.lineWidth = Math.max(1.2, 1.45 * rawDpr);
          const ix = startX;
          const iy = contentTopY;
          const iw = iconW;
          const ih = glyphH;
          ctx.beginPath();
          // Top horizontal bar
          ctx.moveTo(ix + iw * 0.12, iy + ih * 0.12);
          ctx.lineTo(ix + iw * 0.88, iy + ih * 0.12);
          // Middle horizontal bar
          ctx.moveTo(ix + iw * 0.12, iy + ih * 0.38);
          ctx.lineTo(ix + iw * 0.88, iy + ih * 0.38);
          // Curved loop + diagonal leg
          ctx.moveTo(ix + iw * 0.32, iy + ih * 0.12);
          ctx.bezierCurveTo(
            ix + iw * 0.78,
            iy + ih * 0.12,
            ix + iw * 0.78,
            iy + ih * 0.64,
            ix + iw * 0.22,
            iy + ih * 0.64
          );
          ctx.lineTo(ix + iw * 0.78, iy + ih * 0.96);
          ctx.stroke();
        } else {
          ctx.fillText(currency, startX, contentTopY + digitAscent);
        }
      } else {
        ctx.lineWidth = Math.max(1.35, 1.65 * rawDpr);
        const ix = startX;
        const iy = contentTopY;
        const iw = iconW;
        const ih = glyphH;
        ctx.beginPath();
        ctx.moveTo(ix + iw * 0.12, iy + ih * 0.55);
        ctx.lineTo(ix + iw * 0.4, iy + ih * 0.86);
        ctx.lineTo(ix + iw * 0.92, iy + ih * 0.18);
        ctx.stroke();
      }

      // Draw checked/total numbers
      const textX = startX + iconW + iconGap;
      const baselineY = contentTopY + digitAscent;
      ctx.fillStyle = fgColor;
      ctx.fillText(label, textX, baselineY);

      // Guarantee invariant gapH rows between bar and numbers (clears any subpixel font anti-aliasing fringe)
      ctx.fillStyle = bgColor;
      ctx.fillRect(padX, barY + barH, barW, gapH);
    };

    draw();

    const onResize = () => draw();
    window.addEventListener('resize', onResize);

    const observer = new MutationObserver(() => draw());
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => {
      window.removeEventListener('resize', onResize);
      observer.disconnect();
    };
  }, [clampedPct, compact, currency, isExpense, label, cssW, cssH]);

  return (
    <div
      title={title}
      style={{ width: `${cssW}px`, height: `${cssH}px` }}
      className="inline-flex items-center justify-center shrink-0 select-none rounded-[6px] overflow-hidden"
    >
      <canvas
        ref={canvasRef}
        aria-label={title}
        style={{ width: `${cssW}px`, height: `${cssH}px`, display: 'block' }}
      />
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
        onMouseDown={handleMouseDown}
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
        className={`jl-note-row touch-pan-y relative z-20 isolate w-full h-full overflow-hidden transition-colors duration-200 ${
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
  hideNoteTitle = false,
  privacyMode = false,
  onToggleCompact,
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
  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }, []);
  const [calCursor, setCalCursor] = useState(() => new Date());
  const [selectedCalIso, setSelectedCalIso] = useState<string>(todayIso);
  const [openRowMenu, setOpenRowMenu] = useState<{
    noteId: string;
    top?: number;
    bottom?: number;
    left: number;
  } | null>(null);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const moveMenuRef = useRef<HTMLDivElement | null>(null);
  const rowMenuRef = useRef<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const notebookMap = useMemo(
    () => new Map(notebooks.map((nb) => [nb.id, nb])),
    [notebooks]
  );
  const tagMap = useMemo(
    () => new Map(tags.map((t) => [t.name.toLowerCase(), t])),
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

  const matchesQuickFilters = (n: NoteItem) => {
    if (quickStatusFilter === 'vaulted' && !n.locked) return false;
    if (quickStatusFilter === 'pinned' && !n.pinned) return false;
    if (quickStatusFilter === 'favorites' && !n.favorite) return false;
    if (quickBlockFilter === 'tasks') {
      const c = n.content || '';
      const hasTasks =
        c.includes(':::expense') ||
        c.includes('- [ ]') ||
        c.includes('- [x]') ||
        c.includes('- [X]');
      if (!hasTasks) return false;
    }
    if (quickBlockFilter === 'media') {
      const c = n.content || '';
      const hasMedia =
        c.includes(':::sketch') ||
        c.includes(':::voice') ||
        c.includes(':::mindmap') ||
        c.includes(':::canvas') ||
        c.includes(':::network') ||
        c.includes(':::video');
      if (!hasMedia) return false;
    }
    return true;
  };

  const displayedNotes = useMemo(() => {
    if (quickStatusFilter === 'all' && quickBlockFilter === 'all') {
      return notes;
    }
    return notes.filter(matchesQuickFilters);
  }, [notes, quickStatusFilter, quickBlockFilter]);

  const activeQuickFilterCount =
    (quickStatusFilter !== 'all' ? 1 : 0) + (quickBlockFilter !== 'all' ? 1 : 0);

  const { pinnedNotes, regularNotes, groupIndexMap } = useMemo(() => {
    const pinned: NoteItem[] = [];
    const regular: NoteItem[] = [];
    const idxMap = new Map<string, number>();
    for (const n of displayedNotes) {
      if (n.pinned) {
        idxMap.set(n.id, pinned.length);
        pinned.push(n);
      } else {
        idxMap.set(n.id, regular.length);
        regular.push(n);
      }
    }
    return { pinnedNotes: pinned, regularNotes: regular, groupIndexMap: idxMap };
  }, [displayedNotes]);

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
  const activeSelectedNote =
    notes.find((n) => n.id === selectedNoteId) ??
    dockPinnedList.find((n) => n.id === selectedNoteId) ??
    null;

  const renderStandardDockNoteCard = (
    item: NoteItem,
    options?: { showUnpinButton?: boolean; allowSelect?: boolean }
  ) => {
    const active = item.id === selectedNoteId;
    const isSelectable = Boolean(options?.allowSelect && selectMode);
    const isChecked = isSelectable && selectedIdSet.has(item.id);
    const noteNotebook = item.notebookId
      ? (notebookMap.get(item.notebookId) ?? null)
      : null;
    const noteNbColor = noteNotebook
      ? resolveNotebookColorPreset(noteNotebook)
      : null;
    const colorDot = getColorDot(item.color);
    const { progress, preview } = getNoteCardDerived(item);
    const checkPct = progress.checklist
      ? Math.round((progress.checklist.checked / progress.checklist.total) * 100)
      : 0;
    const expPct = progress.expense
      ? progress.expense.totalAmount > 0
        ? Math.round(
            (progress.expense.settledAmount / progress.expense.totalAmount) * 100
          )
        : Math.round(
            (progress.expense.checked / progress.expense.total) * 100
          )
      : 0;

    return (
      <div
        key={item.id}
        className={`relative mx-1.5 mb-1.5 box-border rounded-[16px] border overflow-hidden m3-spring ${
          compact ? 'h-[46px] rounded-[14px] mb-1' : preview ? 'h-[66px]' : 'h-[50px]'
        } ${
          isChecked
            ? 'border-emerald-400/80 dark:border-emerald-600/80 shadow-xs'
            : active
              ? 'border-emerald-400/75 dark:border-emerald-700/75 shadow-xs'
              : 'border-slate-200/85 dark:border-zinc-800/90 jl-border shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-emerald-300/80 dark:hover:border-zinc-700 hover:shadow-xs'
        }`}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            if (isSelectable) {
              toggleSelectNoteId(item.id);
              return;
            }
            onSelectNote(item.id);
            setDockPage(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (isSelectable) {
                toggleSelectNoteId(item.id);
                return;
              }
              onSelectNote(item.id);
              setDockPage(null);
            }
          }}
          className={`relative group h-full pl-[10px] pr-[6px] py-0 cursor-pointer transition-colors active:scale-[0.988] ${
            isChecked
              ? 'bg-emerald-50/95 dark:bg-emerald-950/50'
              : active
                ? 'bg-emerald-50/85 dark:bg-emerald-950/42'
                : 'bg-white dark:bg-zinc-900/95 jl-surface hover:bg-slate-50/70 dark:hover:bg-zinc-900'
          }`}
        >
          {/* Small start-edge vertical color accent line */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 w-[3.5px] rounded-r-full ${
              compact ? 'h-[16px]' : preview ? 'h-[20px]' : 'h-[16px]'
            } ${colorDot ?? 'bg-slate-400/75 dark:bg-slate-500/75'}`}
          />
          <div className="h-full flex items-center justify-between gap-[6px]">
            <div className="flex flex-col justify-center gap-[2px] min-w-0 flex-1">
              {/* Line 1: title + star/lock shifted flush left */}
              <div className="h-[18px] flex items-center gap-[4px] min-w-0">
                {isSelectable && (
                  <span className="text-emerald-600 dark:text-emerald-400 shrink-0">
                    {isChecked ? (
                      <CheckSquare className="w-3.5 h-3.5" />
                    ) : (
                      <Square className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </span>
                )}
                <h3 className="font-display text-[12.5px] font-bold tracking-[-0.012em] text-slate-900 dark:text-zinc-50 truncate leading-[18px]">
                  {hideNoteTitle ? '••••••••' : item.title || 'Untitled Note'}
                </h3>
                {item.favorite && (
                  <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                )}
                {item.locked && (
                  <Lock className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                )}
              </div>

              {/* Line 2: 1-line preview shifted flush left */}
              {!compact && preview && (
                <div className="flex items-center gap-[4px] min-w-0">
                  {isSelectable && (
                    <span
                      aria-hidden="true"
                      className="w-3.5 h-3.5 shrink-0"
                    />
                  )}
                  <p
                    className={`text-[11px] text-slate-500 dark:text-zinc-400 truncate leading-[16px] min-w-0 flex-1 transition-all ${
                      privacyMode
                        ? 'blur-xs group-hover:blur-none select-none'
                        : ''
                    }`}
                  >
                    {preview}
                  </p>
                </div>
              )}

              {/* Line 3: pin (when pinned) + date pill + notebook chip + borderless colored tags */}
              <div className="h-[16px] flex items-center gap-[4px] min-w-0 overflow-hidden">
                {isSelectable && (
                  <span
                    aria-hidden="true"
                    className="w-3.5 h-3.5 shrink-0"
                  />
                )}
                {options?.showUnpinButton &&
                !isSelectable &&
                onTogglePinNote &&
                item.pinned ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePinNote(item.id);
                    }}
                    title="Unpin note"
                    aria-label={`Unpin ${item.title || 'Untitled Note'}`}
                    className="w-[12px] h-[16px] flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400 hover:text-rose-500 dark:hover:text-rose-400 transition-colors"
                  >
                    <Pin className="w-[11px] h-[11px] fill-current" />
                  </button>
                ) : item.pinned ? (
                  <span
                    aria-hidden="true"
                    className="w-[12px] h-[16px] flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400"
                  >
                    <Pin className="w-[11px] h-[11px] fill-current" />
                  </span>
                ) : null}
                <span className="px-1.5 py-[1px] rounded-full bg-slate-100/95 dark:bg-zinc-800/90 text-[9.5px] font-semibold leading-none text-slate-600 dark:text-zinc-400 shrink-0 tabular-nums">
                  {formatDateCompact(item.updatedAt)}
                </span>
                {noteNotebook && noteNbColor && (
                  <span
                    className="h-[16px] px-[5px] rounded-[5px] text-[10px] font-semibold leading-none inline-flex items-center shrink-0"
                    style={{
                      backgroundColor: `${noteNbColor.hex}18`,
                      color: noteNbColor.hex,
                      boxShadow: `inset 0 0 0 1px ${noteNbColor.hex}35`,
                    }}
                  >
                    {noteNotebook.name}
                  </span>
                )}
                {item.tags.map((tag) => {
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
              </div>
            </div>

            {/* Right side: vertically stacked progress badges flush right */}
            {(progress.expense || progress.checklist) && (
              <div className="flex flex-col items-stretch justify-center gap-[2px] shrink-0">
                {progress.expense && (
                  <ProgressPill
                    variant="expense"
                    compact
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
                )}
                {progress.checklist && (
                  <ProgressPill
                    variant="checklist"
                    compact
                    percent={checkPct}
                    checked={progress.checklist.checked}
                    total={progress.checklist.total}
                    title={`Checklist: ${progress.checklist.checked}/${progress.checklist.total} (${checkPct}%)`}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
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
              ? 'bg-emerald-500 text-white shadow-2xs'
              : 'bg-white/14 hover:bg-white/24 text-white border border-white/20'
          }`}
        >
          <SlidersHorizontal className="w-3 h-3 shrink-0" />
          <span>Filter</span>
          {activeQuickFilterCount > 0 && (
            <span className="min-w-[14px] h-[14px] px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black inline-flex items-center justify-center leading-none tabular-nums">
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
              ? 'bg-emerald-500 text-white'
              : 'text-white/85 hover:bg-white/16 hover:text-white'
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
                ? 'bg-white/22 text-white'
                : 'text-white/85 hover:bg-white/16 hover:text-white'
            }`}
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
          </button>
        </TooltipHint>

        {sortMenuOpen && (
          <div className="absolute right-0 top-full mt-1.5 w-40 rounded-xl border border-slate-200/90 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl py-1 z-50">
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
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
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-zinc-800'
                }`}
              >
                <span>{opt.label}</span>
                {sortBy === opt.id && <Check className="w-3.5 h-3.5" />}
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
              ? 'bg-white/22 text-white'
              : 'text-white/85 hover:bg-white/16 hover:text-white'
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
    <div className="w-full md:w-76 lg:w-80 border-r border-slate-200/90 dark:border-slate-800 jl-border bg-[#eff3fa] dark:bg-[#0b0e14] jl-surface-secondary flex flex-col h-full shrink-0">
      {!dockPage && onBack && (
        <div className="px-1.5 pt-1.5 pb-0.5 shrink-0">
          <div
            className={`px-2.5 py-2 rounded-[18px] border flex items-center justify-between gap-2 shadow-[0_3px_12px_rgba(15,23,42,0.2)] ${
              contextKind === 'favorites'
                ? 'bg-[#33220c] dark:bg-[#3d290f] border-[#593c16]/90 dark:border-[#6e4b1c]/80'
                : contextKind === 'notebook'
                  ? 'bg-[#1e1b4b] dark:bg-[#221f54] border-[#312e81]/90 dark:border-[#3d3999]/80'
                  : contextKind === 'tag'
                    ? 'bg-[#11333b] dark:bg-[#133b44] border-[#1c525e]/90 dark:border-[#246675]/80'
                    : 'bg-[#1d2436] dark:bg-[#232b40] border-[#2e3852]/90 dark:border-[#374363]/80'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                {contextKind === 'notebook' &&
                  (contextNotebook ? (
                    <NotebookCoverArt
                      notebook={contextNotebook}
                      size="xs"
                      className="shadow-2xs ring-1 ring-white/20"
                    />
                  ) : (
                    <M3Shape
                      shape="clover"
                      className="w-6.5 h-6.5 shrink-0"
                      fillClassName="text-indigo-400/20"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-indigo-200" />
                    </M3Shape>
                  ))}
                {contextKind === 'favorites' && (
                  <M3Shape
                    shape="flower"
                    className="w-6.5 h-6.5 shrink-0"
                    fillClassName="text-amber-400/25"
                  >
                    <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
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
                      fillClassName="text-teal-400/20"
                    >
                      <Tag className="w-3.5 h-3.5 text-teal-200" />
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
                <h2 className="font-display text-[13.5px] font-extrabold tracking-tight text-white truncate">
                  {heading}
                </h2>
              </div>
            </div>
            <span className="min-w-[24px] h-6 px-2 rounded-full bg-white/14 border border-white/15 text-[11px] font-bold text-white tabular-nums inline-flex items-center justify-center shrink-0">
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

            {selectedIds.length > 0 && (
              <div className="mx-2 mt-1.5 mb-0.5 px-2.5 py-1.5 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/70 bg-emerald-50/90 dark:bg-emerald-950/55 flex items-center justify-between gap-1 shrink-0 shadow-2xs m3-page-enter">
              <div className="flex items-center gap-1">
                {onBatchUpdateNotes && (
                  <>
                    <TooltipHint label="Pin / Unpin Selected" description="Toggle pinned status for selected notes">
                      <button
                        type="button"
                        onClick={() => {
                          const allPinned = activeSelectableNotes
                            .filter((n) => selectedIds.includes(n.id))
                            .every((n) => n.pinned);
                          onBatchUpdateNotes(selectedIds, { pinned: !allPinned });
                        }}
                        className="h-6 px-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 inline-flex items-center gap-1"
                      >
                        <Pin className="w-3 h-3 text-emerald-600" />
                        <span>Pin</span>
                      </button>
                    </TooltipHint>

                    <TooltipHint label="Favorite Selected" description="Toggle favorite star for selected notes">
                      <button
                        type="button"
                        onClick={() => {
                          const allFav = activeSelectableNotes
                            .filter((n) => selectedIds.includes(n.id))
                            .every((n) => n.favorite);
                          onBatchUpdateNotes(selectedIds, { favorite: !allFav });
                        }}
                        className="h-6 px-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-amber-50 inline-flex items-center gap-1"
                      >
                        <Star className="w-3 h-3 text-amber-500" />
                        <span>Star</span>
                      </button>
                    </TooltipHint>

                    <div ref={moveMenuRef} className="relative">
                      <TooltipHint label="Move to Notebook" description="Assign selected notes to a notebook">
                        <button
                          type="button"
                          onClick={() => setMoveMenuOpen((v) => !v)}
                          className="h-6 px-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 inline-flex items-center gap-1"
                        >
                          <FolderInput className="w-3 h-3 text-indigo-500" />
                          <span>Move</span>
                        </button>
                      </TooltipHint>
                      {moveMenuOpen && (
                        <div className="absolute left-0 top-full mt-1 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 z-50 max-h-52 overflow-y-auto">
                          <div className="px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                            Move {selectedIds.length} to Notebook
                          </div>
                          {notebooks.map((nb) => (
                            <button
                              key={nb.id}
                              type="button"
                              onClick={() => {
                                onBatchUpdateNotes(selectedIds, { notebookId: nb.id });
                                setMoveMenuOpen(false);
                              }}
                              className="w-full px-2.5 py-1.5 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 truncate"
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
                  <TooltipHint label="Duplicate Selected" description="Create copies of selected notes">
                    <button
                      type="button"
                      onClick={() => {
                        onBatchDuplicateNotes(selectedIds);
                        exitSelectMode();
                      }}
                      className="h-6 px-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3 text-emerald-600" />
                      <span>Duplicate</span>
                    </button>
                  </TooltipHint>
                )}

                {onBatchMergeNotes && selectedIds.length >= 2 && (
                  <TooltipHint label="Merge Notes" description="Combine selected notes into a single note">
                    <button
                      type="button"
                      onClick={() => {
                        onBatchMergeNotes(selectedIds);
                        exitSelectMode();
                      }}
                      className="h-6 px-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-sky-50 inline-flex items-center gap-1"
                    >
                      <Combine className="w-3 h-3 text-sky-600" />
                      <span>Merge</span>
                    </button>
                  </TooltipHint>
                )}
              </div>

              <TooltipHint label="Move Selected to Bin" description="Soft-delete selected notes to Bin">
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
                  className="h-6 px-1.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-semibold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Bin</span>
                </button>
              </TooltipHint>
              </div>
            )}
          </>
        );
      })()}

      {dockPage ? (
        /* Full-Height Material 3 Expressive In-Panel Pages (replaces floating pop cards) */
        <div
          key={dockPage}
          className="m3-page-enter flex-1 min-h-0 flex flex-col overflow-hidden bg-[#f2f6fc]/80 dark:bg-zinc-950/90 jl-surface-secondary"
        >
          {/* 1. NOTEBOOKS FULL PAGE */}
          {dockPage === 'notebooks' &&
            (() => {
              const q = dockFilterQuery.trim().toLowerCase();
              const filteredNotebooks = q
                ? notebooks.filter((nb) => nb.name.toLowerCase().includes(q))
                : notebooks;

              return (
                <>
                  {/* M3 Expressive Dark Page Header Card */}
                  <div className="px-2 pt-2 pb-2 shrink-0">
                    <div className="px-2.5 py-2 rounded-[20px] bg-[#1e1b4b] dark:bg-[#221f54] border border-[#312e81]/90 dark:border-[#3d3999]/80 shadow-[0_3px_12px_rgba(30,27,75,0.24)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <M3Shape
                          shape="clover"
                          className="w-9 h-9 shrink-0 m3-shape-interactive"
                          fillClassName="text-indigo-400/20"
                        >
                          <BookOpen className="w-4 h-4 text-indigo-200" />
                        </M3Shape>
                        <div className="min-w-0">
                          <h2 className="font-display text-[15px] font-extrabold tracking-tight text-white leading-tight truncate">
                            Notebooks
                          </h2>
                          <p className="text-[11px] font-medium text-indigo-200/85 tabular-nums">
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
                          className="h-8 px-3 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white border border-indigo-300/30 text-[11.5px] font-bold inline-flex items-center gap-1 shadow-xs m3-spring active:scale-95 shrink-0"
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

                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-4">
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
                                <span className="absolute bottom-1 right-1 min-w-[18px] h-4.5 px-1 rounded-full text-[9.5px] font-extrabold tabular-nums inline-flex items-center justify-center bg-black/55 text-white backdrop-blur-xs">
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
                </>
              );
            })()}

          {/* 2. TAGS & COLOR FILTERS FULL PAGE */}
          {dockPage === 'tags' &&
            (() => {
              const q = dockFilterQuery.trim().toLowerCase();
              const sortedTags = [...tags]
                .sort(
                  (a, b) =>
                    Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
                )
                .filter((t) => !q || t.name.toLowerCase().includes(q));

              return (
                <>
                  {/* M3 Expressive Dark Page Header Card */}
                  <div className="px-2 pt-2 pb-2 shrink-0">
                    <div className="px-2.5 py-2 rounded-[20px] bg-[#11333b] dark:bg-[#133b44] border border-[#1c525e]/90 dark:border-[#246675]/80 shadow-[0_3px_12px_rgba(17,51,59,0.24)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <M3Shape
                          shape="soft-burst"
                          className="w-9 h-9 shrink-0 m3-shape-interactive"
                          fillClassName="text-teal-400/20"
                        >
                          <Tag className="w-4 h-4 text-teal-200" />
                        </M3Shape>
                        <div className="min-w-0">
                          <h2 className="font-display text-[15px] font-extrabold tracking-tight text-white leading-tight truncate">
                            Tags
                          </h2>
                          <p className="text-[11px] font-medium text-teal-200/85 tabular-nums">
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
                          className="h-8 px-3 rounded-full bg-teal-500 hover:bg-teal-400 text-white border border-teal-300/30 text-[11.5px] font-bold inline-flex items-center gap-1 shadow-xs m3-spring active:scale-95 shrink-0"
                        >
                          <span>Manage</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-4 space-y-3">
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
                            contextTag?.name === tag.name;
                          const tagColor = resolveTagColorPreset(tag);
                          const count = tagCounts[tag.name] ?? 0;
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
                </>
              );
            })()}

          {/* 3. CALENDAR & DAY NOTES FULL PAGE */}
          {dockPage === 'calendar' &&
            (() => {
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
              const notesByDate = new Map<string, NoteItem[]>();
              for (const n of notes) {
                if (n.deletedAt) continue;
                const isoKey = n.dayDate || n.updatedAt.slice(0, 10);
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
                <>
                  {/* M3 Expressive Dark Page Header Card */}
                  <div className="px-2 pt-2 pb-2 shrink-0">
                    <div className="px-2.5 py-2 rounded-[20px] bg-[#18283b] dark:bg-[#1d3047] border border-[#284261]/90 dark:border-[#32537a]/80 shadow-[0_3px_12px_rgba(24,40,59,0.24)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <M3Shape
                          shape="arch"
                          className="w-9 h-9 shrink-0 m3-shape-interactive"
                          fillClassName="text-emerald-400/20"
                        >
                          <Calendar className="w-4 h-4 text-emerald-300" />
                        </M3Shape>
                        <div className="min-w-0">
                          <h2 className="font-display text-[15px] font-extrabold tracking-tight text-white leading-tight truncate">
                            Day Notes
                          </h2>
                          <p className="text-[11px] font-medium text-slate-300/90 truncate">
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
                          className="h-8 px-3 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white border border-emerald-300/30 text-[11.5px] font-bold inline-flex items-center gap-1 shadow-xs m3-spring active:scale-95 shrink-0"
                        >
                          <span>Journal</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-4 space-y-3">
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
                                const nextIso = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
                                setSelectedCalIso(nextIso);
                                setCalCursor(base);
                              }
                            }}
                            aria-label={calendarExpanded ? 'Previous month' : 'Previous week'}
                            className="w-7 h-6.5 rounded-l-full rounded-r-[6px] bg-slate-100 dark:bg-zinc-800 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60 text-slate-700 dark:text-zinc-200 flex items-center justify-center m3-spring active:scale-90"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCalCursor(new Date());
                              setSelectedCalIso(todayIso);
                            }}
                            className="h-6.5 px-2.5 rounded-[6px] bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 m3-spring active:scale-95"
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
                                const nextIso = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
                                setSelectedCalIso(nextIso);
                                setCalCursor(base);
                              }
                            }}
                            aria-label={calendarExpanded ? 'Next month' : 'Next week'}
                            className="w-7 h-6.5 rounded-r-full rounded-l-[6px] bg-slate-100 dark:bg-zinc-800 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60 text-slate-700 dark:text-zinc-200 flex items-center justify-center m3-spring active:scale-90"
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
                                const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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
                </>
              );
            })()}

          {/* 4. PINNED NOTES FULL PAGE */}
          {dockPage === 'pinned' && (
            <>
              {/* M3 Expressive Dark Page Header Card with Filter, Multi-Select, Sort & Compact */}
              <div
                className={`relative px-1.5 pt-1.5 pb-1.5 shrink-0 ${
                  sortMenuOpen ? 'z-30' : 'z-20'
                }`}
              >
                <div className="px-2.5 py-2 rounded-[20px] bg-[#0c3b31] dark:bg-[#0e4237] border border-[#165c4d]/90 dark:border-[#1e7562]/80 shadow-[0_3px_12px_rgba(12,59,49,0.24)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <M3Shape
                      shape="cookie"
                      className="w-8.5 h-8.5 shrink-0 m3-shape-interactive"
                      fillClassName="text-emerald-400/20"
                    >
                      <Pin className="w-3.5 h-3.5 text-emerald-300 fill-current" />
                    </M3Shape>
                    <div className="min-w-0">
                      <h2 className="font-display text-[14px] font-extrabold tracking-tight text-white leading-tight truncate">
                        Pinned Notes
                      </h2>
                      <p className="text-[10.5px] font-medium text-emerald-200/85 tabular-nums">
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

              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain pb-4">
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
            </>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto overflow-x-hidden pb-2">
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
        {displayedNotes.length === 0 ? (
          <>
            <div className="px-1.5 pt-1.5 pb-1">
              <div
                className={`relative h-[30px] pl-3 pr-1.5 rounded-full border border-[#2e3852] dark:border-[#374363] bg-[#1d2436] dark:bg-[#232b40] flex items-center justify-between shadow-[0_2px_8px_rgba(15,23,42,0.2)] ${
                  sortMenuOpen ? 'z-30' : 'z-20'
                }`}
              >
                <span className="text-[10.5px] leading-none font-extrabold uppercase tracking-wider text-slate-100">
                  {contextKind === 'favorites' ? 'FAVORITES' : 'ALL'}
                </span>
                {renderSectionControls()}
              </div>
            </div>
            <div className="p-7 text-center flex flex-col items-center gap-2.5">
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
          displayedNotes.map((note, idx) => {
            const active = selectedNoteId === note.id;
            const noteNotebook = note.notebookId
              ? (notebookMap.get(note.notebookId) ?? null)
              : null;
            const noteNbColor = noteNotebook
              ? resolveNotebookColorPreset(noteNotebook)
              : null;
            const colorDot = getColorDot(note.color);
            const { progress, preview } = getNoteCardDerived(note);
            const checkPct = progress.checklist
              ? Math.round(
                  (progress.checklist.checked / progress.checklist.total) * 100
                )
              : 0;
            const expPct = progress.expense
              ? progress.expense.totalAmount > 0
                ? Math.round(
                    (progress.expense.settledAmount /
                      progress.expense.totalAmount) *
                      100
                  )
                : Math.round(
                    (progress.expense.checked / progress.expense.total) * 100
                  )
              : 0;

            const isFirstPinned = pinnedNotes.length > 0 && idx === 0;
            const isFirstAll =
              (pinnedNotes.length === 0 && idx === 0) ||
              (pinnedNotes.length > 0 && idx === pinnedNotes.length);

            const sectionHeader = isFirstPinned ? (
              <div
                className={`sticky top-0 px-1.5 pt-1.5 pb-1 bg-[#eff3fa]/92 dark:bg-[#0b0e14]/92 jl-surface-secondary backdrop-blur-md ${
                  sortMenuOpen ? 'z-30' : 'z-20'
                }`}
              >
                <div className="h-[30px] pl-3 pr-1.5 rounded-full border border-[#165c4d] dark:border-[#1e7562] bg-[#0c3b31] dark:bg-[#0e4237] flex items-center justify-between shadow-[0_2px_8px_rgba(12,59,49,0.24)]">
                  <span className="inline-flex items-center gap-1.5 text-[10.5px] leading-none font-extrabold uppercase tracking-wider text-emerald-50">
                    <Pin className="w-3 h-3 text-emerald-300 fill-current shrink-0" />
                    <span>PINNED · {pinnedNotes.length}</span>
                  </span>
                  {renderSectionControls()}
                </div>
              </div>
            ) : isFirstAll ? (
              <div
                className={`sticky top-0 px-1.5 pt-1.5 pb-1 bg-[#eff3fa]/92 dark:bg-[#0b0e14]/92 jl-surface-secondary backdrop-blur-md ${
                  pinnedNotes.length === 0 && sortMenuOpen ? 'z-30' : 'z-10'
                }`}
              >
                <div className="h-[30px] pl-3 pr-1.5 rounded-full border border-[#2e3852] dark:border-[#374363] bg-[#1d2436] dark:bg-[#232b40] flex items-center justify-between shadow-[0_2px_8px_rgba(15,23,42,0.24)]">
                  <span className="text-[10.5px] leading-none font-extrabold uppercase tracking-wider text-slate-100">
                    ALL
                  </span>
                  {pinnedNotes.length === 0 ? (
                    renderSectionControls()
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-white/14 border border-white/15 text-[10px] leading-none font-bold text-slate-100 tabular-nums">
                      {regularNotes.length}
                    </span>
                  )}
                </div>
              </div>
            ) : null;

            const isChecked = selectedIdSet.has(note.id);
            const groupList = note.pinned ? pinnedNotes : regularNotes;
            const groupIdx = groupIndexMap.get(note.id) ?? -1;
            const isFirstInGroup = groupIdx <= 0;
            const isLastInGroup =
              groupIdx === -1 || groupIdx >= groupList.length - 1;
            const isMenuOpen = openRowMenu?.noteId === note.id;
            const isSwipedOpen = swipedNoteId === note.id;

            const handleOpenNoteContextMenu = (
              clientX: number,
              clientY: number
            ) => {
              if (selectMode) return;
              setSwipedNoteId(null);
              const menuWidth = 172;
              const estimatedHeight = 230;
              const spaceBelow = window.innerHeight - clientY;
              const openUpward =
                spaceBelow < estimatedHeight && clientY > estimatedHeight;
              const left = Math.max(
                8,
                Math.min(
                  clientX - menuWidth / 2,
                  window.innerWidth - menuWidth - 8
                )
              );
              setOpenRowMenu({
                noteId: note.id,
                left,
                ...(openUpward
                  ? { bottom: window.innerHeight - clientY + 6 }
                  : { top: clientY + 6 }),
              });
            };

            const renderSwipeActionTray = () => {
              if (selectMode) return null;
              return (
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
                        setSwipedNoteId(null);
                      }}
                      className="flex-1 flex flex-col items-center justify-center gap-0.5 bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Delete note"
                    title="Delete Note"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSoftDeleteNote(note.id);
                      setSwipedNoteId(null);
                    }}
                    className="flex-1 flex flex-col items-center justify-center gap-0.5 bg-rose-600 hover:bg-rose-700 text-white transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            };

            const renderFloatingNoteActionsMenu = () => {
              if (!isMenuOpen || !openRowMenu || selectMode) return null;
              return (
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
                          setOpenRowMenu(null);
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
                          setOpenRowMenu(null);
                        }}
                        className="w-full px-2.5 py-1.5 text-left text-xs flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none"
                      >
                        <ArrowDown className="w-3.5 h-3.5 text-slate-500" />
                        <span>Move Down</span>
                      </button>
                      {groupList.length > 2 && (
                        <div className="flex items-center gap-1 px-2 py-1 border-b border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            disabled={isFirstInGroup}
                            onClick={() => {
                              onMoveNotePosition(note.id, 'top');
                              setOpenRowMenu(null);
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
                              setOpenRowMenu(null);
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
                        setOpenRowMenu(null);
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
                        setOpenRowMenu(null);
                      }}
                      className="w-full px-2.5 py-1.5 text-left text-xs flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Copy className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Duplicate Note</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onSoftDeleteNote(note.id);
                      setOpenRowMenu(null);
                    }}
                    className="w-full px-2.5 py-1.5 text-left text-xs flex items-center gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Note</span>
                  </button>
                </div>
              );
            };

            if (compact) {
              return (
                <React.Fragment key={note.id}>
                  {sectionHeader}
                  <div className="relative mx-1.5 mb-1 h-[46px] box-border">
                    <NoteRippleRow
                      onClick={() => {
                        if (selectMode) {
                          toggleSelectNoteId(note.id);
                        } else {
                          onSelectNote(note.id);
                        }
                      }}
                      onOpenActionsMenu={handleOpenNoteContextMenu}
                      swipedOpen={isSwipedOpen}
                      onSwipeOpenChange={(open) =>
                        setSwipedNoteId(open ? note.id : null)
                      }
                      swipeTray={renderSwipeActionTray()}
                      swipeWidthPx={140}
                      outerClassName={`rounded-[14px] border m3-spring ${
                        selectMode && isChecked
                          ? 'border-emerald-400/80 dark:border-emerald-600/80 shadow-xs'
                          : active
                            ? 'border-emerald-400/75 dark:border-emerald-700/75 shadow-xs'
                            : 'border-slate-200/85 dark:border-zinc-800/90 jl-border shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:border-emerald-300/80 dark:hover:border-zinc-700 hover:shadow-xs'
                      }`}
                      className={`group p-0 cursor-pointer active:scale-[0.988] ${
                        selectMode && isChecked
                          ? 'bg-emerald-50/95 dark:bg-emerald-950/50'
                          : active
                            ? 'bg-emerald-50/85 dark:bg-emerald-950/42'
                            : 'bg-white dark:bg-zinc-900/95 jl-surface'
                      }`}
                    >
                      {/* Small start-edge vertical color accent line flush at card left edge */}
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 w-[3.5px] h-[16px] rounded-r-full ${
                          colorDot ?? 'bg-slate-400/75 dark:bg-slate-500/75'
                        }`}
                      />
                      <div className="h-full pl-[10px] pr-[6px] flex items-center justify-between gap-[6px] min-w-0">
                        {/* Left & Center: Compact 2-line left-shifted layout */}
                        <div className="flex flex-col justify-center gap-[2px] min-w-0 flex-1">
                          <div className="h-[18px] flex items-center gap-[4px] min-w-0">
                            {selectMode && (
                              <span className="text-emerald-600 dark:text-emerald-400 shrink-0">
                                {isChecked ? (
                                  <CheckSquare className="w-3.5 h-3.5" />
                                ) : (
                                  <Square className="w-3.5 h-3.5 text-slate-400" />
                                )}
                              </span>
                            )}
                            <h3 className="font-display text-[12.5px] font-bold tracking-[-0.012em] text-slate-900 dark:text-zinc-50 truncate leading-[18px]">
                              {hideNoteTitle
                                ? '••••••••'
                                : note.unreadable
                                  ? note.title || 'Unreadable Encrypted Note'
                                  : note.title || 'Untitled Note'}
                            </h3>
                            {note.favorite && (
                              <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                            )}
                            {(note.locked || note.unreadable) && (
                              <Lock
                                className={`w-3 h-3 shrink-0 ${
                                  note.unreadable
                                    ? 'text-amber-500'
                                    : 'text-slate-500 dark:text-zinc-400'
                                }`}
                              />
                            )}
                          </div>

                          <div className="h-[16px] flex items-center gap-[4px] min-w-0 overflow-hidden">
                            {selectMode && (
                              <span
                                aria-hidden="true"
                                className="w-3.5 h-3.5 shrink-0"
                              />
                            )}
                            {note.pinned && (
                              <span
                                aria-hidden="true"
                                className="w-[12px] h-[16px] flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400"
                              >
                                <Pin className="w-[11px] h-[11px] fill-current" />
                              </span>
                            )}
                            <span className="px-1.5 py-[1px] rounded-full bg-slate-100/95 dark:bg-zinc-800/90 text-[9.5px] font-semibold leading-none text-slate-600 dark:text-zinc-400 shrink-0 tabular-nums">
                              {formatDateCompact(note.updatedAt)}
                            </span>
                            {noteNotebook && noteNbColor && contextKind !== 'notebook' && (
                              <span
                                className="h-[16px] px-[5px] rounded-[5px] text-[10px] font-semibold leading-none inline-flex items-center shrink-0"
                                style={{
                                  backgroundColor: `${noteNbColor.hex}18`,
                                  color: noteNbColor.hex,
                                  boxShadow: `inset 0 0 0 1px ${noteNbColor.hex}35`,
                                }}
                              >
                                {noteNotebook.name}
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
                          </div>
                        </div>

                        {/* Right side: vertically stacked progress badges flush right */}
                        {(progress.expense || progress.checklist) && (
                          <div className="flex flex-col items-stretch justify-center gap-[2px] shrink-0">
                            {progress.expense && (
                              <ProgressPill
                                variant="expense"
                                compact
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
                            )}
                            {progress.checklist && (
                              <ProgressPill
                                variant="checklist"
                                compact
                                percent={checkPct}
                                checked={progress.checklist.checked}
                                total={progress.checklist.total}
                                title={`Checklist: ${progress.checklist.checked}/${progress.checklist.total} (${checkPct}%)`}
                              />
                            )}
                          </div>
                        )}
                      </div>
                    </NoteRippleRow>
                    {renderFloatingNoteActionsMenu()}
                  </div>
                </React.Fragment>
              );
            }

            return (
              <React.Fragment key={note.id}>
                {sectionHeader}
                <div
                  className={`relative mx-1.5 mb-1.5 box-border ${
                    preview ? 'h-[66px]' : 'h-[50px]'
                  }`}
                >
                  <NoteRippleRow
                    onClick={() => {
                      if (selectMode) {
                        toggleSelectNoteId(note.id);
                      } else {
                        onSelectNote(note.id);
                      }
                    }}
                    onOpenActionsMenu={handleOpenNoteContextMenu}
                    swipedOpen={isSwipedOpen}
                    onSwipeOpenChange={(open) =>
                      setSwipedNoteId(open ? note.id : null)
                    }
                    swipeTray={renderSwipeActionTray()}
                    swipeWidthPx={140}
                    outerClassName={`rounded-[16px] border m3-spring ${
                      selectMode && isChecked
                        ? 'border-emerald-400/80 dark:border-emerald-600/80 shadow-xs'
                        : active
                          ? 'border-emerald-400/75 dark:border-emerald-700/75 shadow-xs'
                          : 'border-slate-200/85 dark:border-zinc-800/90 jl-border shadow-[0_1px_4px_rgba(15,23,42,0.04)] hover:border-emerald-300/80 dark:hover:border-zinc-700 hover:shadow-xs'
                    }`}
                    className={`group p-0 cursor-pointer active:scale-[0.988] ${
                      selectMode && isChecked
                        ? 'bg-emerald-50/95 dark:bg-emerald-950/50'
                        : active
                          ? 'bg-emerald-50/85 dark:bg-emerald-950/42'
                          : 'bg-white dark:bg-zinc-900/95 jl-surface'
                    }`}
                  >
                    {/* Small start-edge vertical color accent line flush at card left edge */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 w-[3.5px] rounded-r-full ${
                        preview ? 'h-[20px]' : 'h-[16px]'
                      } ${colorDot ?? 'bg-slate-400/75 dark:bg-slate-500/75'}`}
                    />
                    <div className="h-full pl-[10px] pr-[6px] flex items-center justify-between gap-[6px] min-w-0">
                      {/* Left & Center: Left-shifted 3-line layout with start-edge color accent */}
                      <div className="flex flex-col justify-center gap-[2px] min-w-0 flex-1">
                        {/* Line 1: Title + star/lock shifted flush left */}
                        <div className="h-[18px] flex items-center gap-[4px] min-w-0">
                          {selectMode && (
                            <span className="text-emerald-600 dark:text-emerald-400 shrink-0">
                              {isChecked ? (
                                <CheckSquare className="w-3.5 h-3.5" />
                              ) : (
                                <Square className="w-3.5 h-3.5 text-slate-400" />
                              )}
                            </span>
                          )}
                          <h3 className="font-display text-[12.5px] font-bold tracking-[-0.012em] text-slate-900 dark:text-zinc-50 truncate leading-[18px]">
                            {hideNoteTitle
                              ? '••••••••'
                              : note.unreadable
                                ? note.title || 'Unreadable Encrypted Note'
                                : note.title || 'Untitled Note'}
                          </h3>
                          {note.favorite && (
                            <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                          )}
                          {(note.locked || note.unreadable) && (
                            <Lock
                              className={`w-3 h-3 shrink-0 ${
                                note.unreadable
                                  ? 'text-amber-500'
                                  : 'text-slate-500 dark:text-zinc-400'
                              }`}
                            />
                          )}
                        </div>

                        {/* Line 2: 1-line preview aligned flush beneath title */}
                        {preview && (
                          <div className="flex items-center gap-[4px] min-w-0">
                            {selectMode && (
                              <span
                                aria-hidden="true"
                                className="w-3.5 h-3.5 shrink-0"
                              />
                            )}
                            <p
                              className={`text-[11px] text-slate-500 dark:text-zinc-400 truncate leading-[16px] min-w-0 flex-1 transition-all ${
                                privacyMode
                                  ? 'blur-xs group-hover:blur-none select-none'
                                  : ''
                              }`}
                            >
                              {preview}
                            </p>
                          </div>
                        )}

                        {/* Line 3: Pin icon (when pinned) + date pill + current Notebook & Tag badges */}
                        <div className="h-[16px] flex items-center gap-[4px] min-w-0 overflow-hidden">
                          {selectMode && (
                            <span
                              aria-hidden="true"
                              className="w-3.5 h-3.5 shrink-0"
                            />
                          )}
                          {note.pinned && (
                            <span
                              aria-hidden="true"
                              className="w-[12px] h-[16px] flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400"
                            >
                              <Pin className="w-[11px] h-[11px] fill-current" />
                            </span>
                          )}
                          <span className="px-1.5 py-[1px] rounded-full bg-slate-100/95 dark:bg-zinc-800/90 text-[9.5px] font-semibold leading-none text-slate-600 dark:text-zinc-400 shrink-0 tabular-nums">
                            {formatDateCompact(note.updatedAt)}
                          </span>
                          {noteNotebook && noteNbColor && contextKind !== 'notebook' && (
                            <span
                              className="h-[16px] px-[5px] rounded-[5px] text-[10px] font-semibold leading-none inline-flex items-center shrink-0"
                              style={{
                                backgroundColor: `${noteNbColor.hex}18`,
                                color: noteNbColor.hex,
                                boxShadow: `inset 0 0 0 1px ${noteNbColor.hex}35`,
                              }}
                            >
                              {noteNotebook.name}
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
                        </div>
                      </div>

                      {/* Right side: vertically stacked progress badges flush right */}
                      {(progress.expense || progress.checklist) && (
                        <div className="flex flex-col items-stretch justify-center gap-[2px] shrink-0">
                          {progress.expense && (
                            <ProgressPill
                              variant="expense"
                              compact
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
                          )}
                          {progress.checklist && (
                            <ProgressPill
                              variant="checklist"
                              compact
                              percent={checkPct}
                              checked={progress.checklist.checked}
                              total={progress.checklist.total}
                              title={`Checklist: ${progress.checklist.checked}/${progress.checklist.total} (${checkPct}%)`}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  </NoteRippleRow>
                  {renderFloatingNoteActionsMenu()}
                </div>
              </React.Fragment>
            );
          })
        )}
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
            className="relative shrink-0 bg-gradient-to-t from-[#eff3fa] via-[#eff3fa]/95 to-transparent dark:from-[#0b0e14] dark:via-[#0b0e14]/95 px-2.5 pt-1.5 pb-[max(0.55rem,env(safe-area-inset-bottom))] select-none z-30"
          >
            {/* M3 Expressive Floating Stadium 6-Icon Dock: All Notes | Notebooks | Tags | Calendar | Pinned | Favorites */}
            <div className="relative h-[52px] rounded-full bg-white/94 dark:bg-zinc-900/94 jl-surface backdrop-blur-xl border border-slate-200/90 dark:border-zinc-700/85 jl-border shadow-[0_8px_22px_-6px_rgba(15,23,42,0.16)] grid grid-cols-6 items-center px-1.5 overflow-hidden">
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

      {/* Slide-Up Filter & Sort Bottom Sheet (Portaled to document.body) */}
      {filterSheetOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-[2px] p-0 sm:p-4">
            <div
              className="absolute inset-0"
              onClick={() => setFilterSheetOpen(false)}
            />
            <div className="relative z-10 w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-zinc-900 jl-surface border border-slate-200/90 dark:border-zinc-800 jl-border p-5 pb-6 shadow-2xl space-y-4 jl-sheet-enter">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-zinc-700 mx-auto sm:hidden" />

              <div className="flex items-center justify-between">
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
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});
