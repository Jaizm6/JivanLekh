import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  GitBranch,
  GitFork,
  LayoutGrid,
  Palette,
  PenTool,
  PieChart,
  Plus,
  Shield,
} from 'lucide-react';

export type VisualStudioId =
  | 'excaliself'
  | 'sketch'
  | 'spatial'
  | 'mindmap'
  | 'mermaid'
  | 'chart'
  | 'network';

export interface VisualStudioOption {
  id: VisualStudioId;
  group: 'draw' | 'diagram';
  label: string;
  shortLabel: string;
  hint: string;
  color: string;
  badgeCls: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

export const VISUAL_STUDIO_OPTIONS: VisualStudioOption[] = [
  {
    id: 'excaliself',
    group: 'draw',
    label: 'ExcaliSelf Whiteboard',
    shortLabel: 'ExcaliSelf',
    hint: 'Hand-drawn shapes, bound arrows, templates & .excalidraw',
    color: '#4f46e5',
    badgeCls:
      'border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/90 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/80 dark:hover:bg-indigo-950/75',
    icon: PenTool,
  },
  {
    id: 'sketch',
    group: 'draw',
    label: 'Paint & Krita Art Studio',
    shortLabel: 'Paint & Krita',
    hint: 'Brushes, symmetry, 4 layers, flood fill & Study Tape',
    color: '#9333ea',
    badgeCls:
      'border-purple-200 dark:border-purple-800/80 bg-purple-50/90 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 hover:bg-purple-100/80 dark:hover:bg-purple-950/75',
    icon: Palette,
  },
  {
    id: 'spatial',
    group: 'draw',
    label: 'Spatial Canvas Board',
    shortLabel: 'Spatial',
    hint: 'Infinite 2D sticky cards, frames & live note embeds',
    color: '#059669',
    badgeCls:
      'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/75',
    icon: LayoutGrid,
  },
  {
    id: 'mindmap',
    group: 'diagram',
    label: 'Mind Map (Xmind)',
    shortLabel: 'Mind Map',
    hint: '8 layouts, relationships, boundaries & pitch deck',
    color: '#059669',
    badgeCls:
      'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/75',
    icon: GitFork,
  },
  {
    id: 'mermaid',
    group: 'diagram',
    label: 'Process & Flowchart',
    shortLabel: 'Flowchart',
    hint: 'Pipeline, Tree, Decision, Sequence, State & Hand-Drawn',
    color: '#0d9488',
    badgeCls:
      'border-teal-200 dark:border-teal-800/80 bg-teal-50/90 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 hover:bg-teal-100/80 dark:hover:bg-teal-950/75',
    icon: GitBranch,
  },
  {
    id: 'chart',
    group: 'diagram',
    label: 'Chart & Graph',
    shortLabel: 'Chart',
    hint: '36 styles: Bar, Pie, Donut, Line, Area & Radar',
    color: '#10b981',
    badgeCls:
      'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/75',
    icon: PieChart,
  },
  {
    id: 'network',
    group: 'diagram',
    label: 'Network & Firewall Lab',
    shortLabel: 'Network Lab',
    hint: 'Packet Tracer topology, NGFW rules, VLANs & CIDR trace',
    color: '#dc2626',
    badgeCls:
      'border-rose-200 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100/80 dark:hover:bg-rose-950/75',
    icon: Shield,
  },
];

export const VISUAL_STUDIO_MAP: Record<VisualStudioId, VisualStudioOption> =
  Object.fromEntries(VISUAL_STUDIO_OPTIONS.map((o) => [o.id, o])) as Record<
    VisualStudioId,
    VisualStudioOption
  >;

export const VISUAL_STUDIO_GROUPS: Array<{
  id: 'draw' | 'diagram';
  title: string;
  items: VisualStudioOption[];
}> = [
  {
    id: 'draw',
    title: 'Draw & Whiteboards',
    items: VISUAL_STUDIO_OPTIONS.filter((o) => o.group === 'draw'),
  },
  {
    id: 'diagram',
    title: 'Mind Map, Diagrams & Charts',
    items: VISUAL_STUDIO_OPTIONS.filter((o) => o.group === 'diagram'),
  },
];

interface Props {
  activeStudio: VisualStudioId;
  readOnly?: boolean;
  onSelectStudio: (studio: VisualStudioId, mode: 'switch' | 'insertBelow') => void;
  onRequestUnlockEdit?: () => void;
  compact?: boolean;
}

export function VisualStudioSwitcher({
  activeStudio,
  readOnly = false,
  onSelectStudio,
  onRequestUnlockEdit,
  compact = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; maxHeight: number }>({
    left: -9999,
    top: -9999,
    maxHeight: 380,
  });

  const activeMeta = VISUAL_STUDIO_MAP[activeStudio] ?? VISUAL_STUDIO_MAP.excaliself;
  const ActiveIcon = activeMeta.icon;

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const vv = window.visualViewport;
      const vw = vv?.width ?? window.innerWidth;
      const vh = vv?.height ?? window.innerHeight;
      const offsetTop = vv?.offsetTop ?? 0;
      const offsetLeft = vv?.offsetLeft ?? 0;
      const menuW = Math.min(288, vw - 16);
      const preferredH = 380;
      const minTop = offsetTop + 8;
      const maxBottom = offsetTop + vh - 8;
      const left = Math.max(offsetLeft + 8, Math.min(rect.left, offsetLeft + vw - menuW - 8));
      const spaceBelow = Math.max(0, maxBottom - (rect.bottom + 6));
      const spaceAbove = Math.max(0, rect.top - 6 - minTop);
      const openAbove = spaceBelow < Math.min(preferredH, 240) && spaceAbove > spaceBelow;
      const availableH = Math.max(140, Math.min(preferredH, openAbove ? spaceAbove : spaceBelow));
      const top = openAbove
        ? Math.max(minTop, rect.top - 6 - availableH)
        : Math.max(minTop, Math.min(rect.bottom + 6, maxBottom - availableH));
      const nextLeft = Math.round(left);
      const nextTop = Math.round(top);
      const nextMaxH = Math.round(availableH);
      setCoords((prev) =>
        prev.left === nextLeft && prev.top === nextTop && prev.maxHeight === nextMaxH
          ? prev
          : { left: nextLeft, top: nextTop, maxHeight: nextMaxH }
      );
    };
    updatePosition();
    const vv = window.visualViewport;
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    vv?.addEventListener('resize', updatePosition);
    vv?.addEventListener('scroll', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      vv?.removeEventListener('resize', updatePosition);
      vv?.removeEventListener('scroll', updatePosition);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handlePick = (studio: VisualStudioId, mode: 'switch' | 'insertBelow') => {
    setOpen(false);
    if (readOnly) {
      onRequestUnlockEdit?.();
      return;
    }
    if (mode === 'switch' && studio === activeStudio) return;
    onSelectStudio(studio, mode);
  };

  const popover = open ? (
    <div
      ref={menuRef}
      data-no-drawer-swipe="true"
      style={{ left: `${coords.left}px`, top: `${coords.top}px`, maxHeight: `${coords.maxHeight}px` }}
      className="fixed z-[240] w-[288px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-1.5 space-y-2"
    >
      <div className="px-2 pt-0.5 flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          All-in-One Visual Studio
        </span>
        <span className="text-[9.5px] text-slate-400">
          Click to switch · + to add
        </span>
      </div>

      {VISUAL_STUDIO_GROUPS.map((group) => (
        <div key={group.id} className="space-y-0.5">
          <div className="px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-400/90">
            {group.title}
          </div>
          {group.items.map((opt) => {
            const Icon = opt.icon;
            const isCurrent = opt.id === activeStudio;
            return (
              <div
                key={opt.id}
                className={`group flex items-center gap-1 rounded-lg transition-colors ${
                  isCurrent
                    ? 'bg-orange-50/90 dark:bg-orange-950/35 ring-1 ring-[#f27f29]/45'
                    : 'hover:bg-slate-100/90 dark:hover:bg-slate-800/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handlePick(opt.id, 'switch')}
                  className="flex-1 min-w-0 text-left px-2 py-1.5 flex items-start gap-2"
                >
                  <span
                    className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 mt-0.5"
                    style={{ color: opt.color }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100 flex items-center justify-between gap-1">
                      <span className="truncate">{opt.label}</span>
                      {isCurrent && (
                        <Check className="w-3.5 h-3.5 text-[#f27f29] shrink-0" />
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug truncate">
                      {opt.hint}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handlePick(opt.id, 'insertBelow')}
                  title={`Add ${opt.label} as a new block below`}
                  className="w-6 h-6 mr-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-slate-700/80 flex items-center justify-center shrink-0 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  ) : null;

  return (
    <div className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={`Visual Studio: ${activeMeta.label} — click to switch across Draw, ExcaliSelf, Spatial, Mind Map, Flowchart, Chart & Network`}
        className={`h-6.5 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${activeMeta.badgeCls}`}
      >
        <ActiveIcon className="w-3 h-3 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : 'inline'}>
          {activeMeta.shortLabel}
        </span>
        <ChevronDown
          className={`w-3 h-3 opacity-80 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {popover &&
        (typeof document !== 'undefined'
          ? createPortal(popover, document.body)
          : popover)}
    </div>
  );
}
