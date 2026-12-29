import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, GripHorizontal, GripVertical, Plus, SlidersHorizontal, Star, Trash2, X } from 'lucide-react';
import { CustomColorCodeButton } from '../../ui/CustomColorCodeButton';
import { MAX_INK_MM, MIN_INK_MM, clampInkMm } from './inkEngine';
import {
  MAX_FAVORITE_PENS,
  PEN_BOX_TOOLS,
  addFavoritePen,
  getNearestEdgeForCorner,
  getPenBoxToolMeta,
  removeFavoritePen,
  resolvePenBoxDropTarget,
  type FavoritePen,
  type InkBoxPreferences,
  type PenBoxCorner,
  type PenBoxDockEdge,
  type PenBoxToolId,
  type PerToolBrushSettings,
} from './penBoxConfig';
import { PenBoxToolSvg } from './PenBoxIcons';
import type { ExcaliTool } from './types';

interface FloatingPenBoxProps {
  activeTool: ExcaliTool;
  prefs: InkBoxPreferences;
  popoverOpen: boolean;
  onChangePopoverOpen: (open: boolean) => void;
  onChangePrefs: (next: InkBoxPreferences) => void;
  onSelectPenTool: (toolId: PenBoxToolId, settings: PerToolBrushSettings, isSecondTap: boolean) => void;
  onOpenToolOptions?: (toolId: 'eraser' | 'select_lasso') => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onToast?: (msg: string) => void;
}

export function FloatingPenBox({
  activeTool,
  prefs,
  popoverOpen,
  onChangePopoverOpen,
  onChangePrefs,
  onSelectPenTool,
  onOpenToolOptions,
  containerRef,
  onToast,
}: FloatingPenBoxProps) {
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewEdge, setPreviewEdge] = useState<PenBoxDockEdge | null>(null);
  const dragStartRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const lastTapRef = useRef<number>(0);
  const [viewportTick, setViewportTick] = useState(0);
  const [collapsedFaded, setCollapsedFaded] = useState(false);
  const collapsedFadeTimerRef = useRef<number | null>(null);

  const scheduleCollapsedFade = useCallback(() => {
    if (collapsedFadeTimerRef.current !== null) {
      window.clearTimeout(collapsedFadeTimerRef.current);
    }
    setCollapsedFaded(false);
    collapsedFadeTimerRef.current = window.setTimeout(() => {
      setCollapsedFaded(true);
    }, 2000);
  }, []);

  useEffect(() => {
    if (prefs.collapsedCorner && !isDragging) {
      scheduleCollapsedFade();
    } else {
      if (collapsedFadeTimerRef.current !== null) {
        window.clearTimeout(collapsedFadeTimerRef.current);
        collapsedFadeTimerRef.current = null;
      }
      setCollapsedFaded(false);
    }
    return () => {
      if (collapsedFadeTimerRef.current !== null) {
        window.clearTimeout(collapsedFadeTimerRef.current);
      }
    };
  }, [prefs.collapsedCorner, isDragging, scheduleCollapsedFade]);

  // Re-clamp safely on rotate / resize / mobile virtual keyboard
  useEffect(() => {
    const bump = () => setViewportTick((v) => v + 1);
    window.addEventListener('resize', bump);
    window.addEventListener('orientationchange', bump);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', bump);
    vv?.addEventListener('scroll', bump);
    return () => {
      window.removeEventListener('resize', bump);
      window.removeEventListener('orientationchange', bump);
      vv?.removeEventListener('resize', bump);
      vv?.removeEventListener('scroll', bump);
    };
  }, []);

  const isSelectionSlotActive =
    activeTool === 'select_lasso' || activeTool === 'free_select' || activeTool === 'select_wand';
  const activeBoxToolId: PenBoxToolId = PEN_BOX_TOOLS.some((t) => t.id === activeTool)
    ? (activeTool as PenBoxToolId)
    : isSelectionSlotActive
      ? 'select_lasso'
      : prefs.activeToolId;
  const activeMeta = getPenBoxToolMeta(activeBoxToolId);
  const holdTimerRef = useRef<number | null>(null);
  const holdFiredRef = useRef(false);
  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);
  useEffect(() => clearHoldTimer, [clearHoldTimer]);
  const activeSettings = prefs.perTool[activeBoxToolId];
  const isVertical = !prefs.collapsedCorner && (prefs.dockEdge === 'left' || prefs.dockEdge === 'right');

  const updateToolSettings = useCallback(
    (toolId: PenBoxToolId, patch: Partial<PerToolBrushSettings>) => {
      const prev = prefs.perTool[toolId];
      const nextTool: PerToolBrushSettings = {
        ...prev,
        ...patch,
      };
      const nextPrefs: InkBoxPreferences = {
        ...prefs,
        activeToolId: toolId,
        perTool: {
          ...prefs.perTool,
          [toolId]: nextTool,
        },
      };
      onChangePrefs(nextPrefs);
      onSelectPenTool(toolId, nextTool, false);
    },
    [prefs, onChangePrefs, onSelectPenTool]
  );

  const handleDockPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    dragStartRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    setIsDragging(true);
    setDragOffset({ x: 0, y: 0 });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
  };

  const handleDockPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.startX;
    const dy = e.clientY - start.startY;
    if (Math.hypot(dx, dy) > 8) {
      start.moved = true;
    }
    setDragOffset({ x: dx, y: dy });
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0 && start.moved) {
      const snapped = resolvePenBoxDropTarget(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
      setPreviewEdge(snapped.collapsedCorner ? null : snapped.dockEdge);
    }
  };

  const handleDockPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    dragStartRef.current = null;
    setIsDragging(false);
    setDragOffset(null);
    setPreviewEdge(null);

    if (!start.moved) {
      // Double-tap on collapsed corner expands back to nearest edge middle
      if (prefs.collapsedCorner) {
        const now = Date.now();
        if (now - lastTapRef.current < 360) {
          lastTapRef.current = 0;
          onChangePrefs({
            ...prefs,
            dockEdge: getNearestEdgeForCorner(prefs.collapsedCorner),
            collapsedCorner: null,
          });
        } else {
          lastTapRef.current = now;
        }
      }
      return;
    }

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const dropX = e.clientX - rect.left;
    const dropY = e.clientY - rect.top;
    const snapped = resolvePenBoxDropTarget(dropX, dropY, rect.width, rect.height);
    if (snapped.collapsedCorner) {
      onChangePopoverOpen(false);
    }
    onChangePrefs({
      ...prefs,
      dockEdge: snapped.dockEdge,
      collapsedCorner: snapped.collapsedCorner,
    });
  };

  const handleExpandFromCorner = () => {
    if (!prefs.collapsedCorner) return;
    onChangePrefs({
      ...prefs,
      dockEdge: getNearestEdgeForCorner(prefs.collapsedCorner),
      collapsedCorner: null,
    });
  };

  const handleAddFavorite = () => {
    if (!activeMeta.supportsColor) return;
    const res = addFavoritePen(prefs.favorites, {
      toolId: activeBoxToolId,
      color: activeSettings.color,
      widthMm: activeSettings.widthMm,
      opacity: activeSettings.opacity,
    });
    if (res.limitReached) {
      onToast?.(`Max ${MAX_FAVORITE_PENS} favourites reached`);
      return;
    }
    if (!res.added) {
      onToast?.('Already in favourites');
      return;
    }
    onChangePrefs({ ...prefs, favorites: res.next });
    onToast?.('Saved to favourites');
  };

  const handleApplyFavorite = (fav: FavoritePen) => {
    const prev = prefs.perTool[fav.toolId];
    const nextTool: PerToolBrushSettings = {
      ...prev,
      color: fav.color,
      widthMm: fav.widthMm,
      opacity: fav.opacity,
    };
    onChangePrefs({
      ...prefs,
      activeToolId: fav.toolId,
      perTool: {
        ...prefs.perTool,
        [fav.toolId]: nextTool,
      },
    });
    onSelectPenTool(fav.toolId, nextTool, false);
  };

  const handleRemoveFavorite = (id: string) => {
    onChangePrefs({
      ...prefs,
      favorites: removeFavoritePen(prefs.favorites, id),
    });
  };

  const activeMatchingFav = prefs.favorites.find(
    (f) =>
      f.toolId === activeBoxToolId &&
      f.color.toLowerCase() === activeSettings.color.toLowerCase() &&
      Math.abs(f.widthMm - activeSettings.widthMm) < 0.01 &&
      f.opacity === activeSettings.opacity
  );

  // Position classes respecting canonical safe-area tokens
  const getCornerStyle = (corner: PenBoxCorner): React.CSSProperties => {
    const padX = 'max(0.5rem, var(--jl-safe-left, 0px))';
    const padR = 'max(0.5rem, var(--jl-safe-right, 0px))';
    const padT = 'max(4rem, var(--jl-safe-top, 0px))';
    const padB = 'max(0.5rem, var(--jl-safe-bottom, 0px))';
    switch (corner) {
      case 'tl':
        return { top: padT, left: padX };
      case 'tr':
        return { top: padT, right: padR };
      case 'bl':
        return { bottom: padB, left: padX };
      case 'br':
        return { bottom: padB, right: padR };
    }
  };

  const getEdgeStyle = (edge: PenBoxDockEdge): React.CSSProperties => {
    switch (edge) {
      case 'bottom':
        return {
          bottom: 'max(0.5rem, var(--jl-safe-bottom, 0px))',
          left: '50%',
          transform: dragOffset
            ? `translate3d(calc(-50% + ${dragOffset.x}px), ${dragOffset.y}px, 0)`
            : 'translate3d(-50%, 0, 0)',
          maxWidth: 'calc(100% - max(0.5rem, var(--jl-safe-left, 0px) + var(--jl-safe-right, 0px)))',
        };
      case 'top':
        return {
          top: 'max(4rem, var(--jl-safe-top, 0px))',
          left: '50%',
          transform: dragOffset
            ? `translate3d(calc(-50% + ${dragOffset.x}px), ${dragOffset.y}px, 0)`
            : 'translate3d(-50%, 0, 0)',
          maxWidth: 'calc(100% - max(1rem, var(--jl-safe-left, 0px) + var(--jl-safe-right, 0px)))',
        };
      case 'left':
        return {
          left: 'max(0.5rem, var(--jl-safe-left, 0px))',
          top: '50%',
          transform: dragOffset
            ? `translate3d(${dragOffset.x}px, calc(-50% + ${dragOffset.y}px), 0)`
            : 'translate3d(0, -50%, 0)',
          maxHeight: 'calc(100% - 5.5rem)',
        };
      case 'right':
        return {
          right: 'max(0.5rem, var(--jl-safe-right, 0px))',
          top: '50%',
          transform: dragOffset
            ? `translate3d(${dragOffset.x}px, calc(-50% + ${dragOffset.y}px), 0)`
            : 'translate3d(0, -50%, 0)',
          maxHeight: 'calc(100% - 5.5rem)',
        };
    }
  };

  const getPopoverStyle = (): React.CSSProperties => {
    const vvHeight = typeof window !== 'undefined' ? window.visualViewport?.height : undefined;
    const base: React.CSSProperties = {
      width: 'min(292px, calc(100% - 1rem))',
      maxHeight:
        vvHeight && vvHeight > 0
          ? `min(calc(100% - 5.5rem), ${Math.max(160, Math.floor(vvHeight - 88))}px)`
          : 'calc(100% - 5.5rem)',
    };
    if (prefs.collapsedCorner) {
      const isTop = prefs.collapsedCorner === 'tl' || prefs.collapsedCorner === 'tr';
      const isLeft = prefs.collapsedCorner === 'tl' || prefs.collapsedCorner === 'bl';
      return {
        ...base,
        ...(isTop ? { top: 'max(7.5rem, var(--jl-safe-top, 0px))' } : { bottom: 'max(4.5rem, var(--jl-safe-bottom, 0px))' }),
        ...(isLeft ? { left: 'max(0.5rem, var(--jl-safe-left, 0px))' } : { right: 'max(0.5rem, var(--jl-safe-right, 0px))' }),
      };
    }
    switch (prefs.dockEdge) {
      case 'bottom':
        return { ...base, bottom: 'max(4.85rem, calc(var(--jl-safe-bottom, 0px) + 4.35rem))', left: '50%', transform: 'translateX(-50%)' };
      case 'top':
        return { ...base, top: 'max(8.35rem, calc(var(--jl-safe-top, 0px) + 7.85rem))', left: '50%', transform: 'translateX(-50%)' };
      case 'left':
        return { ...base, left: 'max(4.6rem, calc(var(--jl-safe-left, 0px) + 4.1rem))', top: '50%', transform: 'translateY(-50%)' };
      case 'right':
        return { ...base, right: 'max(4.6rem, calc(var(--jl-safe-right, 0px) + 4.1rem))', top: '50%', transform: 'translateY(-50%)' };
    }
  };

  // Raised direction follows dock edge so selected nib points inward toward the canvas
  const getRaisedClass = (selected: boolean) => {
    if (!selected) return '';
    switch (prefs.dockEdge) {
      case 'bottom':
        return '-translate-y-2.5 scale-[1.07]';
      case 'top':
        return 'translate-y-2.5 scale-[1.07]';
      case 'left':
        return 'translate-x-2.5 scale-[1.07]';
      case 'right':
        return '-translate-x-2.5 scale-[1.07]';
    }
  };

  // Ensure resize tick is used cleanly to keep React lint happy
  void viewportTick;

  return (
    <>
      {/* Translucent Dock Edge Preview while dragging */}
      {isDragging && previewEdge && (
        <div
          aria-hidden="true"
          data-testid="pen-box-dock-preview"
          className={`pointer-events-none absolute z-10 rounded-full bg-indigo-500/25 border-2 border-dashed border-indigo-400 transition-opacity duration-150 ${
            previewEdge === 'bottom'
              ? 'bottom-2 left-1/2 -translate-x-1/2 w-[min(360px,84%)] h-12'
              : previewEdge === 'top'
                ? 'top-16 left-1/2 -translate-x-1/2 w-[min(360px,84%)] h-12'
                : previewEdge === 'left'
                  ? 'left-2 top-1/2 -translate-y-1/2 w-12 h-[min(340px,68%)]'
                  : 'right-2 top-1/2 -translate-y-1/2 w-12 h-[min(340px,68%)]'
          }`}
        />
      )}

      {/* Anchored Per-Tool Brush Settings Popover */}
      {popoverOpen && activeMeta.supportsColor && (
        <div
          data-excalidraw="true"
          data-no-drawer-swipe="true"
          data-testid="ink-brush-popover"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            ...getPopoverStyle(),
            backgroundColor: 'var(--jl-surface, #ffffff)',
            borderColor: 'var(--jl-border, #cbd5e1)',
            color: 'var(--jl-text, #0f172a)',
          }}
          className="absolute z-30 rounded-2xl border shadow-2xl p-3 space-y-2.5 overflow-y-auto no-scrollbar"
        >
          {/* Header with Favorite Star */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-3 h-3 rounded-full border shrink-0"
                style={{
                  backgroundColor: activeSettings.color,
                  borderColor: 'var(--jl-border, #94a3b8)',
                }}
              />
              <span className="text-xs font-bold truncate">{activeMeta.label}</span>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                aria-label={activeMatchingFav ? 'Remove from favourites' : 'Add to favourites'}
                onClick={() =>
                  activeMatchingFav ? handleRemoveFavorite(activeMatchingFav.id) : handleAddFavorite()
                }
                className="min-w-[40px] min-h-[40px] -my-1.5 rounded-xl flex items-center justify-center hover:bg-slate-500/10"
              >
                <Star
                  className={`w-4 h-4 ${
                    activeMatchingFav ? 'fill-amber-400 text-amber-400' : 'opacity-60'
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => onChangePopoverOpen(false)}
                aria-label="Close brush settings"
                className="min-w-[40px] min-h-[40px] -m-1.5 rounded-xl flex items-center justify-center opacity-70 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Live Stroke Preview (for pens & pencils) */}
          {(activeBoxToolId === 'fountain_pen' ||
            activeBoxToolId === 'ballpoint' ||
            activeBoxToolId === 'calligraphy' ||
            activeBoxToolId === 'pencil_hb' ||
            activeBoxToolId === 'highlighter') && (
            <div
              aria-hidden="true"
              className="rounded-xl border px-3 py-2 flex items-center justify-center bg-slate-500/5"
              style={{ borderColor: 'var(--jl-border, #cbd5e1)' }}
            >
              <svg viewBox="0 0 220 30" className="w-full h-7">
                {activeBoxToolId === 'pencil_hb' && activeSettings.pencilMode === 'rainbow' && (
                  <defs>
                    <linearGradient id="jlPreviewRainbow" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#ef4444" />
                      <stop offset="33%" stopColor="#facc15" />
                      <stop offset="66%" stopColor="#10b981" />
                      <stop offset="100%" stopColor="#6366f1" />
                    </linearGradient>
                  </defs>
                )}
                <path
                  d="M 10 20 C 55 2, 110 30, 160 12 C 185 4, 200 18, 212 15"
                  fill="none"
                  stroke={
                    activeBoxToolId === 'pencil_hb' && activeSettings.pencilMode === 'rainbow'
                      ? 'url(#jlPreviewRainbow)'
                      : activeSettings.color
                  }
                  strokeOpacity={activeSettings.opacity / 100}
                  strokeWidth={Math.max(1.5, Math.min(12, activeSettings.widthMm * (activeBoxToolId === 'highlighter' ? 4.5 : 2.6)))}
                  strokeLinecap={
                    activeBoxToolId === 'highlighter' && activeSettings.highlighterTip !== 'round'
                      ? 'butt'
                      : 'round'
                  }
                  strokeDasharray={
                    activeSettings.strokeStyle === 'dashed'
                      ? '9 6'
                      : activeSettings.strokeStyle === 'dotted'
                        ? '1 7'
                        : undefined
                  }
                />
              </svg>
            </div>
          )}

          {/* Mode Tabs: Pencil / Rainbow, Highlighter Flat / Round, Tape Rectangle / Line / Free */}
          {activeBoxToolId === 'pencil_hb' && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-500/10">
              {(['pencil', 'rainbow'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  data-testid={`pencil-mode-${m}`}
                  onClick={() => updateToolSettings('pencil_hb', { pencilMode: m })}
                  className={`min-h-[36px] rounded-lg text-xs font-semibold capitalize transition-colors ${
                    (activeSettings.pencilMode ?? 'pencil') === m
                      ? 'bg-indigo-600 text-white'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}

          {activeBoxToolId === 'highlighter' && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-500/10">
              {(
                [
                  { id: 'flat', label: 'Flat-tip' },
                  { id: 'round', label: 'Round-tip' },
                ] as const
              ).map((tip) => (
                <button
                  key={tip.id}
                  type="button"
                  data-testid={`highlighter-tip-${tip.id}`}
                  onClick={() => updateToolSettings('highlighter', { highlighterTip: tip.id })}
                  className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                    (activeSettings.highlighterTip ?? 'flat') === tip.id
                      ? 'bg-indigo-600 text-white'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {tip.label}
                </button>
              ))}
            </div>
          )}

          {activeBoxToolId === 'tape' && (
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-500/10">
              {(
                [
                  { id: 'rectangle', label: 'Rectangle' },
                  { id: 'line', label: 'Line' },
                  { id: 'free', label: 'Free' },
                ] as const
              ).map((tm) => (
                <button
                  key={tm.id}
                  type="button"
                  data-testid={`tape-mode-${tm.id}`}
                  onClick={() => updateToolSettings('tape', { tapeDrawMode: tm.id })}
                  className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                    (activeSettings.tapeDrawMode ?? 'rectangle') === tm.id
                      ? 'bg-indigo-600 text-white'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {tm.label}
                </button>
              ))}
            </div>
          )}

          {/* 10 Colours (2x5 grid) + Custom Colour Picker */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider opacity-65">
                Colours
              </span>
              <CustomColorCodeButton
                size="sm"
                value={activeSettings.color}
                label={`${activeMeta.label} Colour`}
                title="Custom colour picker"
                onChange={(hex) => {
                  const nextColors = [...activeSettings.colors];
                  const idx = nextColors.findIndex(
                    (c) => c.toLowerCase() === activeSettings.color.toLowerCase()
                  );
                  if (idx >= 0) nextColors[idx] = hex;
                  updateToolSettings(activeBoxToolId, { color: hex, colors: nextColors });
                }}
              />
            </div>
            <div className="grid grid-cols-5 gap-1">
              {activeSettings.colors.map((hex, idx) => {
                const isSelected = hex.toLowerCase() === activeSettings.color.toLowerCase();
                const isLight =
                  hex.toLowerCase() === '#ffffff' ||
                  hex.toLowerCase() === '#facc15' ||
                  hex.toLowerCase() === '#fdfcf8';
                return (
                  <button
                    key={`${hex}_${idx}`}
                    type="button"
                    aria-label={`Colour ${hex}`}
                    aria-pressed={isSelected}
                    onClick={() => updateToolSettings(activeBoxToolId, { color: hex })}
                    className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-transform active:scale-95"
                  >
                    <span
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center ${
                        isSelected ? 'ring-2 ring-offset-1 ring-indigo-500' : ''
                      }`}
                      style={{
                        backgroundColor: hex,
                        borderColor: isLight ? '#94a3b8' : 'rgba(15,23,42,0.2)',
                      }}
                    >
                      {isSelected && (
                        <Check
                          className="w-3.5 h-3.5 stroke-[3]"
                          style={{ color: isLight ? '#0f172a' : '#ffffff' }}
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3 Thickness Presets & 0.2 - 3.0 mm Slider (for stroke pens only) */}
          {activeMeta.supportsThickness && (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                {activeSettings.presetsMm.map((presetMm, idx) => {
                  const pIdx = idx as 0 | 1 | 2;
                  const isPresetActive = activeSettings.activePreset === pIdx;
                  const previewPx = Math.max(1.2, Math.min(8, presetMm * 2.4));
                  return (
                    <button
                      key={pIdx}
                      type="button"
                      aria-label={`Thickness preset ${presetMm.toFixed(1)} mm`}
                      aria-pressed={isPresetActive}
                      onClick={() =>
                        updateToolSettings(activeBoxToolId, {
                          activePreset: pIdx,
                          widthMm: presetMm,
                        })
                      }
                      style={{
                        borderColor: isPresetActive
                          ? 'var(--jl-primary, #4f46e5)'
                          : 'var(--jl-border, #cbd5e1)',
                      }}
                      className="min-h-[44px] rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-colors"
                    >
                      <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
                        <line
                          x1="5"
                          y1="19"
                          x2="19"
                          y2="5"
                          stroke={activeSettings.color}
                          strokeWidth={previewPx}
                          strokeLinecap="round"
                        />
                      </svg>
                      <span className="text-[10px] font-mono tabular-nums font-semibold">
                        {Number(presetMm.toFixed(1))}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span>Thickness</span>
                  <span className="font-mono tabular-nums">{activeSettings.widthMm.toFixed(1)} mm</span>
                </div>
                <input
                  type="range"
                  aria-label="Brush thickness in millimetres"
                  min={MIN_INK_MM}
                  max={MAX_INK_MM}
                  step={0.1}
                  value={activeSettings.widthMm}
                  onChange={(e) => {
                    const mm = clampInkMm(Number(e.target.value));
                    const nextPresets = [...activeSettings.presetsMm] as [number, number, number];
                    nextPresets[activeSettings.activePreset] = mm;
                    updateToolSettings(activeBoxToolId, {
                      widthMm: mm,
                      presetsMm: nextPresets,
                    });
                  }}
                  className="w-full h-8 accent-indigo-600 cursor-pointer"
                />
              </div>
            </>
          )}

          {/* Opacity Slider */}
          {activeMeta.supportsOpacity && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span>Opacity</span>
                <span className="font-mono tabular-nums">{activeSettings.opacity}%</span>
              </div>
              <input
                type="range"
                aria-label="Brush opacity"
                min={10}
                max={100}
                step={1}
                value={activeSettings.opacity}
                onChange={(e) =>
                  updateToolSettings(activeBoxToolId, {
                    opacity: Math.max(10, Math.min(100, Number(e.target.value))),
                  })
                }
                className="w-full h-8 accent-indigo-600 cursor-pointer"
              />
            </div>
          )}

          {/* Tape Pattern Visual Swatch Picker & Transparent Toggle */}
          {activeBoxToolId === 'tape' && (
            <div className="space-y-2 pt-1 border-t" style={{ borderColor: 'var(--jl-border, #e2e8f0)' }}>
              <span className="text-[10px] font-bold uppercase tracking-wider opacity-65 block">
                Pattern
              </span>
              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    'solid',
                    'checkered',
                    'striped',
                    'dotted',
                    'grid',
                    'chevron',
                    'ribbon',
                    'floral',
                    'sheer',
                  ] as const
                ).map((pat) => {
                  const selectedPat = (activeSettings.tapePattern ?? 'striped') === pat;
                  return (
                    <button
                      key={pat}
                      type="button"
                      data-testid={`penbox-tape-pattern-${pat}`}
                      title={pat}
                      aria-label={`Tape pattern ${pat}`}
                      aria-pressed={selectedPat}
                      onClick={() => updateToolSettings('tape', { tapePattern: pat })}
                      className={`min-h-[38px] rounded-xl border flex items-center justify-center transition-colors ${
                        selectedPat
                          ? 'border-indigo-500 ring-2 ring-indigo-500/40 bg-indigo-500/10'
                          : 'border-slate-500/25 hover:bg-slate-500/10'
                      }`}
                    >
                      <PenBoxToolSvg
                        toolId="tape"
                        color={activeSettings.color}
                        tapePattern={pat}
                        className="w-4 h-6"
                      />
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center justify-between text-xs font-semibold min-h-[36px] cursor-pointer">
                <span>Transparent Tape</span>
                <input
                  type="checkbox"
                  checked={Boolean(activeSettings.tapeTransparent)}
                  onChange={(e) =>
                    updateToolSettings('tape', { tapeTransparent: e.target.checked })
                  }
                  className="w-4 h-4 accent-indigo-600"
                />
              </label>
            </div>
          )}

          {/* Tool-Specific Sliders: Pressure, Ink Flow, Nib Angle/Width, Stability */}
          {activeBoxToolId === 'fountain_pen' && (
            <div className="space-y-1.5 pt-1 border-t" style={{ borderColor: 'var(--jl-border, #e2e8f0)' }}>
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span>Pressure Sensitivity</span>
                <span className="font-mono tabular-nums">{activeSettings.pressurePct ?? 100}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={activeSettings.pressurePct ?? 100}
                onChange={(e) => updateToolSettings('fountain_pen', { pressurePct: Number(e.target.value) })}
                className="w-full h-6 accent-indigo-600 cursor-pointer"
              />
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span>Ink Flow</span>
                <span className="font-mono tabular-nums">{activeSettings.inkFlowPct ?? 100}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={activeSettings.inkFlowPct ?? 100}
                onChange={(e) => updateToolSettings('fountain_pen', { inkFlowPct: Number(e.target.value) })}
                className="w-full h-6 accent-indigo-600 cursor-pointer"
              />
            </div>
          )}

          {activeBoxToolId === 'calligraphy' && (
            <div className="space-y-1.5 pt-1 border-t" style={{ borderColor: 'var(--jl-border, #e2e8f0)' }}>
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span>Nib Angle</span>
                <span className="font-mono tabular-nums">{activeSettings.nibAngleDeg ?? -35}°</span>
              </div>
              <input
                type="range"
                min={-90}
                max={90}
                value={activeSettings.nibAngleDeg ?? -35}
                onChange={(e) => updateToolSettings('calligraphy', { nibAngleDeg: Number(e.target.value) })}
                className="w-full h-6 accent-indigo-600 cursor-pointer"
              />
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span>Nib Width</span>
                <span className="font-mono tabular-nums">{activeSettings.nibWidthPct ?? 10}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                value={activeSettings.nibWidthPct ?? 10}
                onChange={(e) => updateToolSettings('calligraphy', { nibWidthPct: Number(e.target.value) })}
                className="w-full h-6 accent-indigo-600 cursor-pointer"
              />
            </div>
          )}

          {(activeBoxToolId === 'fountain_pen' ||
            activeBoxToolId === 'ballpoint' ||
            activeBoxToolId === 'calligraphy' ||
            activeBoxToolId === 'pencil_hb') && (
            <div className="space-y-2 pt-1 border-t" style={{ borderColor: 'var(--jl-border, #e2e8f0)' }}>
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span>Stability</span>
                  <span className="font-mono tabular-nums">{activeSettings.stabilityPct ?? 50}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={activeSettings.stabilityPct ?? 50}
                  onChange={(e) =>
                    updateToolSettings(activeBoxToolId, { stabilityPct: Number(e.target.value) })
                  }
                  className="w-full h-6 accent-indigo-600 cursor-pointer"
                />
              </div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-500/10">
                {(['solid', 'dashed', 'dotted'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-label={`Stroke style ${st}`}
                    aria-pressed={(activeSettings.strokeStyle ?? 'solid') === st}
                    onClick={() => updateToolSettings(activeBoxToolId, { strokeStyle: st })}
                    className={`min-h-[34px] rounded-lg flex items-center justify-center transition-colors ${
                      (activeSettings.strokeStyle ?? 'solid') === st
                        ? 'bg-indigo-600 text-white'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    <svg viewBox="0 0 36 8" className="w-7 h-2">
                      <line
                        x1="2"
                        y1="4"
                        x2="34"
                        y2="4"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeDasharray={st === 'dashed' ? '7 5' : st === 'dotted' ? '1 5.5' : undefined}
                      />
                    </svg>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeBoxToolId === 'highlighter' && (
            <label className="flex items-center justify-between text-xs font-semibold min-h-[36px] pt-1 border-t cursor-pointer" style={{ borderColor: 'var(--jl-border, #e2e8f0)' }}>
              <span>Draw Straight Lines</span>
              <input
                type="checkbox"
                checked={Boolean(activeSettings.highlighterStraight)}
                onChange={(e) =>
                  updateToolSettings('highlighter', { highlighterStraight: e.target.checked })
                }
                className="w-4 h-4 accent-indigo-600"
              />
            </label>
          )}

          {(activeBoxToolId === 'fountain_pen' ||
            activeBoxToolId === 'ballpoint' ||
            activeBoxToolId === 'calligraphy' ||
            activeBoxToolId === 'pencil_hb' ||
            activeBoxToolId === 'highlighter' ||
            (activeBoxToolId === 'tape' && activeSettings.tapeDrawMode === 'free')) && (
            <label className="flex items-center justify-between text-xs font-semibold min-h-[36px] cursor-pointer">
              <span>Auto Shape Recognition</span>
              <input
                type="checkbox"
                checked={activeSettings.autoShape !== false}
                onChange={(e) =>
                  updateToolSettings(activeBoxToolId, { autoShape: e.target.checked })
                }
                className="w-4 h-4 accent-indigo-600"
              />
            </label>
          )}

          {/* Favourites (up to 20) */}
          <div className="space-y-1.5 pt-1 border-t" style={{ borderColor: 'var(--jl-border, #e2e8f0)' }}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider opacity-65 inline-flex items-center gap-1">
                <Star className="w-3 h-3" />
                <span>Favourites ({prefs.favorites.length}/{MAX_FAVORITE_PENS})</span>
              </span>
              <div className="flex items-center gap-1">
                {activeMatchingFav && (
                  <button
                    type="button"
                    onClick={() => handleRemoveFavorite(activeMatchingFav.id)}
                    aria-label="Remove favourite pen"
                    className="min-w-[44px] min-h-[44px] -my-2 rounded-xl flex items-center justify-center text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddFavorite}
                  disabled={prefs.favorites.length >= MAX_FAVORITE_PENS}
                  aria-label="Save current pen to favourites"
                  className="min-h-[44px] px-2.5 -my-2 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40"
                  style={{ color: 'var(--jl-primary, #4f46e5)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
              </div>
            </div>
            {prefs.favorites.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {prefs.favorites.map((fav) => {
                  const favMeta = getPenBoxToolMeta(fav.toolId);
                  const isFavCurrent = activeMatchingFav?.id === fav.id;
                  return (
                    <button
                      key={fav.id}
                      type="button"
                      title={`${favMeta.label} ${fav.widthMm.toFixed(1)} mm`}
                      onClick={() => handleApplyFavorite(fav)}
                      style={{
                        borderColor: isFavCurrent
                          ? 'var(--jl-primary, #4f46e5)'
                          : 'var(--jl-border, #cbd5e1)',
                      }}
                      className="min-w-[44px] min-h-[44px] px-2 rounded-xl border shrink-0 flex flex-col items-center justify-center gap-0.5"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border"
                        style={{
                          backgroundColor: fav.color,
                          borderColor: 'var(--jl-border, #94a3b8)',
                        }}
                      />
                      <span className="text-[9px] font-mono tabular-nums leading-none">
                        {fav.widthMm.toFixed(1)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Movable Pen Box — Collapsed Slim Corner Handle (fades after 2s idle, 44px touch area) */}
      {prefs.collapsedCorner ? (
        <div
          data-excalidraw="true"
          data-no-drawer-swipe="true"
          data-testid="floating-pen-box"
          data-collapsed-corner={prefs.collapsedCorner}
          data-faded={collapsedFaded && !isDragging ? 'true' : 'false'}
          onPointerEnter={scheduleCollapsedFade}
          onTouchStart={scheduleCollapsedFade}
          onFocus={scheduleCollapsedFade}
          onPointerDown={(e) => {
            scheduleCollapsedFade();
            handleDockPointerDown(e);
          }}
          onPointerMove={handleDockPointerMove}
          onPointerUp={handleDockPointerUp}
          onPointerCancel={handleDockPointerUp}
          onDoubleClick={handleExpandFromCorner}
          tabIndex={0}
          role="button"
          style={{
            ...getCornerStyle(prefs.collapsedCorner),
            transform: dragOffset ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)` : undefined,
          }}
          title="Drag to move · Double-tap to expand Pen Box"
          aria-label="Collapsed Pen Box (double-tap to expand)"
          className={`absolute z-20 min-w-[44px] min-h-[44px] flex items-center justify-center bg-transparent touch-none select-none cursor-grab active:cursor-grabbing transition-opacity duration-300 ${
            collapsedFaded && !isDragging ? 'opacity-20' : 'opacity-100'
          }`}
        >
          <span
            style={{
              backgroundColor: 'var(--jl-surface, #ffffff)',
              borderColor: 'var(--jl-border, #cbd5e1)',
            }}
            className="w-11 h-2.5 rounded-full border shadow-md flex items-center justify-center px-1"
          >
            <span
              className="w-full h-1 rounded-full"
              style={{ backgroundColor: activeSettings.color }}
            />
          </span>
        </div>
      ) : (
        /* Movable Pen Box — Expanded Edge Pill */
        <div
          data-excalidraw="true"
          data-no-drawer-swipe="true"
          data-testid="floating-pen-box"
          data-dock-edge={prefs.dockEdge}
          style={{
            ...getEdgeStyle(prefs.dockEdge),
            backgroundColor: 'var(--jl-surface, #ffffff)',
            borderColor: 'var(--jl-border, #cbd5e1)',
            color: 'var(--jl-text, #0f172a)',
          }}
          className={`absolute z-20 rounded-2xl border shadow-2xl flex items-center touch-none select-none ${
            isVertical
              ? 'flex-col py-1 px-0.5 overflow-y-auto no-scrollbar'
              : 'flex-row px-0.5 sm:px-1 py-0.5 overflow-x-auto no-scrollbar w-[calc(100%-0.75rem)] sm:w-auto justify-between sm:justify-start'
          } ${isDragging ? 'opacity-90' : ''}`}
        >
          {/* Drag Handle */}
          <button
            type="button"
            onPointerDown={handleDockPointerDown}
            onPointerMove={handleDockPointerMove}
            onPointerUp={handleDockPointerUp}
            onPointerCancel={handleDockPointerUp}
            title="Drag pen box to any edge or corner"
            aria-label="Move pen box"
            className="w-6 sm:min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center opacity-55 hover:opacity-100 cursor-grab active:cursor-grabbing shrink-0"
          >
            {isVertical ? (
              <GripHorizontal className="w-4 h-4" />
            ) : (
              <GripVertical className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
          </button>

          {/* 10 Original SVG Tools — tap selects, tap again unselects; hold/right-click/arrow opens settings */}
          {PEN_BOX_TOOLS.map((meta) => {
            const toolSettings = prefs.perTool[meta.id];
            const isSelected =
              meta.id === 'select_lasso'
                ? activeTool === 'select_lasso' ||
                  activeTool === 'free_select' ||
                  activeTool === 'select_wand'
                : activeTool === meta.id;
            const openSettings = () => {
              if (meta.id === 'eraser' || meta.id === 'select_lasso') {
                onOpenToolOptions?.(meta.id);
              } else if (meta.supportsColor) {
                if (!isSelected) {
                  onSelectPenTool(meta.id, toolSettings, false);
                }
                onChangePopoverOpen(true);
              }
            };
            const hasSettings = meta.supportsColor || meta.id === 'eraser' || meta.id === 'select_lasso';
            return (
              <div key={meta.id} className="relative flex-1 sm:flex-none flex items-end justify-center shrink-0">
                <button
                  type="button"
                  data-testid={`pen-box-tool-${meta.id}`}
                  aria-label={`${meta.label} (${meta.shortcut})`}
                  aria-pressed={isSelected}
                  title={`${meta.label} (${meta.shortcut})${isSelected ? ' · Tap again to unselect · Hold/Right-click for settings' : ''}`}
                  onPointerDown={() => {
                    if (!hasSettings) return;
                    holdFiredRef.current = false;
                    clearHoldTimer();
                    holdTimerRef.current = window.setTimeout(() => {
                      holdFiredRef.current = true;
                      holdTimerRef.current = null;
                      openSettings();
                    }, 420);
                  }}
                  onPointerUp={clearHoldTimer}
                  onPointerCancel={clearHoldTimer}
                  onPointerLeave={clearHoldTimer}
                  onContextMenu={(e) => {
                    if (!hasSettings) return;
                    e.preventDefault();
                    e.stopPropagation();
                    clearHoldTimer();
                    openSettings();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (holdFiredRef.current) {
                      holdFiredRef.current = false;
                      return;
                    }
                    onSelectPenTool(meta.id, toolSettings, isSelected);
                  }}
                  className={`relative min-w-[26px] w-full sm:min-w-[44px] min-h-[44px] rounded-xl flex items-end justify-center shrink-0 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500 ${getRaisedClass(
                    isSelected
                  )}`}
                >
                  <PenBoxToolSvg
                    toolId={meta.id}
                    color={toolSettings.color}
                    tapePattern={toolSettings.tapePattern}
                    pencilMode={toolSettings.pencilMode}
                    highlighterTip={toolSettings.highlighterTip}
                    className={isVertical ? 'w-5 h-7' : 'w-[20px] h-7 sm:w-6 sm:h-8'}
                  />
                  {isSelected && meta.supportsColor && (
                    <span
                      className="absolute bottom-0.5 right-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full border"
                      style={{
                        backgroundColor: toolSettings.color,
                        borderColor: 'var(--jl-surface, #ffffff)',
                      }}
                    />
                  )}
                </button>
                {isSelected && hasSettings && (
                  <button
                    type="button"
                    aria-label={`${meta.label} options`}
                    title={`${meta.label} settings`}
                    onClick={(e) => {
                      e.stopPropagation();
                      openSettings();
                    }}
                    className="absolute -top-0.5 right-0 w-3.5 h-3.5 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 flex items-center justify-center text-[7px] leading-none shadow-sm hover:bg-indigo-50"
                  >
                    ▾
                  </button>
                )}
              </div>
            );
          })}

          {/* Thickness / Fill Colour Quick Chip — or 1-tap Eraser/Lasso options */}
          {activeMeta.supportsThickness ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangePopoverOpen(!popoverOpen);
              }}
              title="Brush colour, thickness & favourites"
              aria-label="Brush settings"
              aria-expanded={popoverOpen}
              className="w-8 sm:min-w-[44px] min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 shrink-0"
            >
              <span
                className="w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 flex items-center justify-center"
                style={{
                  borderColor: activeSettings.color,
                }}
              >
                <span
                  className="rounded-full block"
                  style={{
                    backgroundColor: activeSettings.color,
                    width: `${Math.max(3, Math.min(12, activeSettings.widthMm * 4.5))}px`,
                    height: `${Math.max(3, Math.min(12, activeSettings.widthMm * 4.5))}px`,
                  }}
                />
              </span>
              <span className="text-[8.5px] sm:text-[9.5px] font-mono tabular-nums font-bold leading-none">
                {activeSettings.widthMm.toFixed(1)}
              </span>
            </button>
          ) : activeMeta.supportsColor ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangePopoverOpen(!popoverOpen);
              }}
              title="Fill colour & opacity"
              aria-label="Fill colour settings"
              aria-expanded={popoverOpen}
              className="w-8 sm:min-w-[44px] min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 shrink-0"
            >
              <span
                className="w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 flex items-center justify-center"
                style={{
                  backgroundColor: activeSettings.color,
                  borderColor: 'var(--jl-border, #94a3b8)',
                }}
              />
              <span className="text-[8px] sm:text-[9px] font-bold leading-none opacity-85">
                Fill
              </span>
            </button>
          ) : (activeBoxToolId === 'eraser' || activeBoxToolId === 'select_lasso') && onOpenToolOptions ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenToolOptions(activeBoxToolId);
              }}
              title={
                activeBoxToolId === 'eraser'
                  ? 'Eraser modes & Clear page'
                  : 'Selection modes (Rectangle, Lasso, Wand)'
              }
              aria-label={activeBoxToolId === 'eraser' ? 'Eraser options' : 'Selection options'}
              className="w-8 sm:min-w-[44px] min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 shrink-0 hover:bg-slate-500/10"
            >
              <SlidersHorizontal
                className="w-4 h-4"
                style={{
                  color: activeBoxToolId === 'eraser' ? '#e11d48' : 'var(--jl-primary, #4f46e5)',
                }}
              />
              <span className="text-[8px] sm:text-[9px] font-bold leading-none opacity-80">
                Mode
              </span>
            </button>
          ) : null}
        </div>
      )}
    </>
  );
}
