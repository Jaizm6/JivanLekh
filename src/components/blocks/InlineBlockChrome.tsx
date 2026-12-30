import React from 'react';
import { Eye, Maximize2, Pencil } from 'lucide-react';

export const PREVIEW_MIN_HEIGHT_PX = 96;
export const PREVIEW_MAX_HEIGHT_PX = 360;
export const PREVIEW_EMPTY_HEIGHT_PX = 120;
export const PREVIEW_PADDING_PX = 16;
export const PREVIEW_TOP_RESERVE_PX = 34;

export interface PreviewBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface PreviewBoxFit {
  heightPx: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  viewBox: string;
}

/**
 * Canonical default/placeholder titles across Jeevan Draw & legacy boards.
 * Includes both "Paint & Sketch" and "Sketch & Paint" word orders so built-in
 * titles never leak as user-typed inline labels.
 */
export const DEFAULT_DRAW_TITLES = new Set([
  '',
  'Jeevan Draw',
  'Jeevan Draw · Mind Map',
  'Jeevan Draw · Charts',
  'Jeevan Draw · Network Lab',
  'Jeevan Draw · Flowchart',
  'Jeevan Draw · Paint & Sketch',
  'Jeevan Draw · Sketch & Paint',
  'Jeevan Draw · Network Topology',
  'Jeevan Draw · Diagram',
  'Visual Studio',
  'ExcaliSelf Whiteboard',
  'Spatial Canvas Board',
  'All-in-One Visual Studio',
  'Sketchpad',
  'Art Studio',
  'Untitled',
  'Untitled drawing',
  'Untitled diagram',
]);

export function isDefaultDrawTitle(raw?: string): boolean {
  const t = (raw || '').trim();
  return !t || DEFAULT_DRAW_TITLES.has(t);
}

/**
 * Computes a read-only tightly cropped preview viewport/height/viewBox around
 * artwork bounds without modifying any saved coordinates or scene viewport.
 */
export function computePreviewBoxFit(
  bounds: PreviewBounds | null,
  containerWidth: number,
  options?: {
    pad?: number;
    topReserve?: number;
    minHeight?: number;
    maxHeight?: number;
    emptyHeight?: number;
    minScale?: number;
    maxScale?: number;
  }
): PreviewBoxFit {
  const pad = options?.pad ?? PREVIEW_PADDING_PX;
  const topReserve = options?.topReserve ?? 0;
  const minHeight = options?.minHeight ?? PREVIEW_MIN_HEIGHT_PX;
  const maxHeight = options?.maxHeight ?? PREVIEW_MAX_HEIGHT_PX;
  const emptyHeight = options?.emptyHeight ?? PREVIEW_EMPTY_HEIGHT_PX;
  const minScale = options?.minScale ?? 0.25;
  const maxScale = options?.maxScale ?? 1.25;
  const safeW = Math.max(200, containerWidth || 640);

  if (
    !bounds ||
    !Number.isFinite(bounds.minX) ||
    !Number.isFinite(bounds.minY) ||
    !Number.isFinite(bounds.maxX) ||
    !Number.isFinite(bounds.maxY)
  ) {
    return {
      heightPx: emptyHeight,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      viewBox: `0 0 ${safeW} ${emptyHeight}`,
    };
  }

  const rawW = Math.max(16, bounds.maxX - bounds.minX);
  const rawH = Math.max(16, bounds.maxY - bounds.minY);
  const availW = Math.max(120, safeW - pad * 2);

  // Ideal scale to fill container width without blowing up tiny strokes past maxScale
  const widthScale = Math.max(minScale, Math.min(maxScale, availW / rawW));
  const idealHeight = Math.round(rawH * widthScale + pad * 2 + topReserve);
  const heightPx = Math.max(minHeight, Math.min(maxHeight, idealHeight));

  const availH = Math.max(40, heightPx - pad * 2 - topReserve);
  const scale = Math.max(
    minScale,
    Math.min(maxScale, Math.min(availW / rawW, availH / rawH))
  );

  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const usableCenterY = topReserve + (heightPx - topReserve) / 2;

  const offsetX = Math.round(safeW / 2 - cx * scale);
  const offsetY = Math.round(usableCenterY - cy * scale);

  // SVG viewBox equivalent matching the exact padded + top-reserved crop
  const vbW = Math.max(20, rawW + pad * 2);
  const vbH = Math.max(20, rawH + pad * 2);
  const vbTopExtra = topReserve / Math.max(0.05, scale);
  const vbX = Math.round(bounds.minX - pad);
  const vbY = Math.round(bounds.minY - pad - vbTopExtra);
  const finalVbW = Math.round(vbW);
  const finalVbH = Math.round(vbH + vbTopExtra);

  return {
    heightPx,
    scale: Number(scale.toFixed(3)),
    offsetX,
    offsetY,
    viewBox: `${vbX} ${vbY} ${finalVbW} ${finalVbH}`,
  };
}

export function InlineFloatingTitle({ title }: { title: string }) {
  const clean = title.trim();
  if (!clean) return null;
  return (
    <span
      data-testid="inline-block-title"
      title={clean}
      className="jl-inline-block-title pointer-events-none select-none absolute top-1.5 left-1.5 z-20 max-w-[calc(100%-6.25rem)] truncate px-1.5 py-0.5 rounded-md border text-[10px] font-semibold leading-tight shadow-2xs"
    >
      {clean}
    </span>
  );
}

export type InlineControlAccent = 'indigo' | 'purple' | 'emerald' | 'teal';

const ACCENT_PILL_CLASSES: Record<InlineControlAccent, string> = {
  indigo:
    'border-indigo-300/80 dark:border-indigo-700/80 bg-indigo-50/95 dark:bg-indigo-950/90 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900',
  purple:
    'border-purple-300/80 dark:border-purple-700/80 bg-purple-50/95 dark:bg-purple-950/90 text-purple-700 dark:text-purple-200 hover:bg-purple-100 dark:hover:bg-purple-900',
  emerald:
    'border-emerald-300/80 dark:border-emerald-700/80 bg-emerald-50/95 dark:bg-emerald-950/90 text-emerald-700 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900',
  teal:
    'border-teal-300/80 dark:border-teal-700/80 bg-teal-50/95 dark:bg-teal-950/90 text-teal-700 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900',
};

export function InlineFloatingControls({
  onZen,
  onEditFullscreen,
  zenTitle = 'Zen view (hide card frame inline)',
  editTitle = 'Edit in full screen',
  accent = 'indigo',
}: {
  onZen: () => void;
  onEditFullscreen: () => void;
  zenTitle?: string;
  editTitle?: string;
  accent?: InlineControlAccent;
}) {
  return (
    <div
      data-testid="inline-floating-controls"
      className="jl-inline-block-controls jl-print-hide absolute top-0 right-0 z-20 flex items-start"
    >
      <button
        type="button"
        data-testid="block-zen-btn"
        onClick={(e) => {
          e.stopPropagation();
          onZen();
        }}
        title={zenTitle}
        aria-label="Zen view"
        className="min-w-[44px] min-h-[44px] p-1 bg-transparent inline-flex items-start justify-end cursor-pointer focus:outline-none focus-visible:opacity-100 group/btn"
      >
        <span className="w-7 h-7 rounded-full border border-slate-300/80 dark:border-slate-600/80 bg-white/95 dark:bg-slate-900/95 text-slate-600 dark:text-slate-300 shadow-xs inline-flex items-center justify-center group-hover/btn:bg-slate-100 dark:group-hover/btn:bg-slate-800 group-focus-visible/btn:ring-2 group-focus-visible/btn:ring-indigo-500 transition-colors">
          <Eye className="w-3.5 h-3.5 shrink-0" />
        </span>
      </button>
      <button
        type="button"
        data-testid="block-edit-fullscreen-btn"
        onClick={(e) => {
          e.stopPropagation();
          onEditFullscreen();
        }}
        title={editTitle}
        aria-label="Edit and open full screen"
        className="min-w-[44px] min-h-[44px] p-1 -ml-2 bg-transparent inline-flex items-start justify-end cursor-pointer focus:outline-none focus-visible:opacity-100 group/btn"
      >
        <span
          className={`h-7 px-1.5 rounded-full border shadow-xs inline-flex items-center justify-center gap-0.5 group-focus-visible/btn:ring-2 group-focus-visible/btn:ring-indigo-500 transition-colors ${ACCENT_PILL_CLASSES[accent]}`}
        >
          <Pencil className="w-3 h-3 shrink-0" />
          <Maximize2 className="w-3 h-3 shrink-0" />
        </span>
      </button>
    </div>
  );
}
