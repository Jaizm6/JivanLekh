import { useEffect, useMemo, useState } from 'react';
import { Eye, Maximize2, Pencil } from 'lucide-react';
import { createDefaultCanvasPayload } from './blockHelpers';
import { ExcalidrawCanvas } from './excaliself/ExcalidrawCanvas';
import {
  createDefaultExcaliScene,
  extractWorkspaceBoards,
  hasVisibleExcaliContent,
  makeExcaliId,
  makeSeed,
  sanitizeExcaliScene,
  type ExcaliElement,
  type ExcaliScene,
} from './excaliself/types';
import {
  getCachedAttachmentData,
  subscribeAttachmentLoad,
} from '../../lib/attachmentStore';

export type CanvasItemKind = 'sticky' | 'shape' | 'text' | 'frame' | 'note';
export type CanvasShapeVariant = 'rounded' | 'rect' | 'pill' | 'diamond';

export interface CanvasBoardItem {
  id: string;
  kind: CanvasItemKind;
  shape?: CanvasShapeVariant;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  title?: string;
  body?: string;
  noteId?: string;
}

export interface CanvasBoardEdge {
  id: string;
  fromId: string;
  toId: string;
  label?: string;
  color?: string;
}

export type CanvasVisualMode = 'spatial' | 'excaliself';

export interface CanvasPayload {
  title: string;
  visualMode?: CanvasVisualMode;
  excaliScene?: ExcaliScene;
  viewport: { x: number; y: number; zoom: number };
  showGrid: boolean;
  snapToGrid: boolean;
  items: CanvasBoardItem[];
  edges: CanvasBoardEdge[];
}

export interface CanvasLinkableNote {
  id: string;
  title: string;
  body?: string;
  content?: string;
}

interface Props {
  rawPayload: string;
  availableNotes?: CanvasLinkableNote[];
  readOnly?: boolean;
  onRequestUnlockEdit?: () => void;
  onChangePayload: (nextJson: string) => void;
  onOpenNote?: (noteId: string) => void;
  defaultFullscreen?: boolean;
  onExitFullscreen?: () => void;
  perfLite?: boolean;
  onSaveAttachment?: (att: {
    id: string;
    filename: string;
    mimeType: string;
    size: number;
    dataUrl: string;
  }) => void;
}

const VALID_SWATCH_KEYS = new Set(['amber', 'emerald', 'sky', 'violet', 'rose', 'slate']);

const LEGACY_TITLES = new Set([
  'Visual Studio',
  'ExcaliSelf Whiteboard',
  'Spatial Canvas Board',
  'All-in-One Visual Studio',
]);

function normalizeBoardTitle(raw?: string): string {
  const t = (raw || '').trim();
  if (!t || LEGACY_TITLES.has(t)) return 'Jeevan Draw';
  return t;
}

export function parseCanvasPayload(raw: string): CanvasPayload {
  const fallback = createDefaultCanvasPayload() as CanvasPayload;
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { ...fallback, title: 'Jeevan Draw', visualMode: 'excaliself' };
  }
  try {
    const parsed = JSON.parse(trimmed) as Partial<CanvasPayload>;
    const items: CanvasBoardItem[] = Array.isArray(parsed.items)
      ? parsed.items
          .filter((it): it is CanvasBoardItem => Boolean(it && typeof it === 'object'))
          .map((it, idx) => ({
            id: typeof it.id === 'string' && it.id ? it.id : `cv_${idx}`,
            kind: (['sticky', 'shape', 'text', 'frame', 'note'].includes(
              String(it.kind)
            )
              ? it.kind
              : 'sticky') as CanvasItemKind,
            shape: (['rounded', 'rect', 'pill', 'diamond'].includes(
              String(it.shape)
            )
              ? it.shape
              : 'rounded') as CanvasShapeVariant,
            x: Number.isFinite(Number(it.x)) ? Number(it.x) : 80 + idx * 40,
            y: Number.isFinite(Number(it.y)) ? Number(it.y) : 80 + idx * 30,
            w: Math.max(110, Number.isFinite(Number(it.w)) ? Number(it.w) : 210),
            h: Math.max(64, Number.isFinite(Number(it.h)) ? Number(it.h) : 120),
            color:
              typeof it.color === 'string' && VALID_SWATCH_KEYS.has(it.color)
                ? it.color
                : 'amber',
            title: typeof it.title === 'string' ? it.title : '',
            body: typeof it.body === 'string' ? it.body : '',
            noteId: typeof it.noteId === 'string' ? it.noteId : undefined,
          }))
      : fallback.items;

    const edges: CanvasBoardEdge[] = Array.isArray(parsed.edges)
      ? parsed.edges
          .filter((e): e is CanvasBoardEdge => Boolean(e && typeof e === 'object'))
          .map((e, idx) => ({
            id: typeof e.id === 'string' && e.id ? e.id : `ce_${idx}`,
            fromId: String(e.fromId || ''),
            toId: String(e.toId || ''),
            label: typeof e.label === 'string' ? e.label : '',
            color: typeof e.color === 'string' ? e.color : '#059669',
          }))
          .filter((e) => e.fromId && e.toId)
      : fallback.edges;

    const vp = parsed.viewport ?? { x: 0, y: 0, zoom: 1 };
    const excaliScene = parsed.excaliScene
      ? sanitizeExcaliScene(parsed.excaliScene)
      : undefined;
    return {
      title: normalizeBoardTitle(parsed.title),
      visualMode: 'excaliself',
      excaliScene,
      viewport: {
        x: Number.isFinite(Number(vp.x)) ? Number(vp.x) : 0,
        y: Number.isFinite(Number(vp.y)) ? Number(vp.y) : 0,
        zoom: Math.max(0.35, Math.min(2.2, Number(vp.zoom) || 1)),
      },
      showGrid: parsed.showGrid !== false,
      snapToGrid: parsed.snapToGrid !== false,
      items,
      edges,
    };
  } catch {
    return { ...fallback, title: 'Jeevan Draw', visualMode: 'excaliself' };
  }
}

function getEdgeAnchorPoints(from: CanvasBoardItem, to: CanvasBoardItem) {
  const fx = from.x + from.w / 2;
  const fy = from.y + from.h / 2;
  const tx = to.x + to.w / 2;
  const ty = to.y + to.h / 2;
  const dx = tx - fx;
  const dy = ty - fy;

  const clampRect = (item: CanvasBoardItem, dirX: number, dirY: number) => {
    const cx = item.x + item.w / 2;
    const cy = item.y + item.h / 2;
    if (Math.abs(dirX) < 0.001 && Math.abs(dirY) < 0.001) return { x: cx, y: cy };
    const scaleX = dirX !== 0 ? item.w / 2 / Math.abs(dirX) : Infinity;
    const scaleY = dirY !== 0 ? item.h / 2 / Math.abs(dirY) : Infinity;
    const s = Math.min(scaleX, scaleY);
    return { x: cx + dirX * s, y: cy + dirY * s };
  };

  const p1 = clampRect(from, dx, dy);
  const p2 = clampRect(to, -dx, -dy);
  return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
}

function convertSpatialBoardToElements(
  items: CanvasBoardItem[],
  edges: CanvasBoardEdge[]
): ExcaliElement[] {
  const colorMap: Record<string, { stroke: string; bg: string }> = {
    amber: { stroke: '#d97706', bg: '#ffec99' },
    emerald: { stroke: '#059669', bg: '#b2f2bb' },
    sky: { stroke: '#0284c7', bg: '#a5d8ff' },
    violet: { stroke: '#7c3aed', bg: '#d0bfff' },
    rose: { stroke: '#e11d48', bg: '#ffc9c9' },
    slate: { stroke: '#334155', bg: '#f1f5f9' },
  };

  const itemMap = new Map(items.map((it) => [it.id, it]));
  const idMap = new Map<string, string>();
  const out: ExcaliElement[] = [];

  for (const it of items) {
    const eid = makeExcaliId();
    idMap.set(it.id, eid);
    const pal = colorMap[it.color] ?? colorMap.amber;
    const label = [it.title, it.body].filter(Boolean).join('\n').trim();

    if (it.kind === 'sticky') {
      out.push({
        id: eid,
        type: 'sticky',
        x: it.x,
        y: it.y,
        width: it.w,
        height: it.h,
        strokeColor: pal.stroke,
        backgroundColor: pal.bg,
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: label || 'Sticky Note',
        fontSize: 15,
        fontFamily: 'hand',
        textAlign: 'left',
      });
      continue;
    }

    if (it.kind === 'note') {
      out.push({
        id: eid,
        type: 'note_card',
        x: it.x,
        y: it.y,
        width: it.w,
        height: it.h,
        strokeColor: '#059669',
        backgroundColor: '#ecfdf5',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        noteId: it.noteId,
        noteSnippet: it.body,
        text: it.title || 'Linked Note',
        fontSize: 14,
        fontFamily: 'sans',
        textAlign: 'left',
      });
      continue;
    }

    const type: ExcaliElement['type'] =
      it.kind === 'frame'
        ? 'frame'
        : it.kind === 'text'
          ? 'text'
          : it.shape === 'diamond'
            ? 'diamond'
            : it.shape === 'pill'
              ? 'ellipse'
              : 'card';

    out.push({
      id: eid,
      type,
      x: it.x,
      y: it.y,
      width: it.w,
      height: it.h,
      strokeColor: pal.stroke,
      backgroundColor:
        type === 'text' || type === 'frame'
          ? 'transparent'
          : type === 'card'
            ? '#ffffff'
            : pal.bg,
      fillStyle: type === 'card' ? 'solid' : 'hachure',
      strokeWidth: 2,
      strokeStyle: type === 'frame' ? 'dashed' : 'solid',
      roughness: type === 'card' ? 0 : 1,
      opacity: 100,
      roundness: it.shape === 'rect' ? 'sharp' : 'round',
      seed: makeSeed(),
      text:
        type === 'card'
          ? it.title || 'Card'
          : label || (type === 'frame' ? 'Collection Frame' : 'Card'),
      cardBody: type === 'card' ? it.body : undefined,
      fontSize: it.kind === 'text' ? 18 : 15,
      fontFamily: type === 'card' ? 'sans' : 'hand',
      textAlign: type === 'card' ? 'left' : 'center',
    });
  }

  for (const edge of edges) {
    const fromItem = itemMap.get(edge.fromId);
    const toItem = itemMap.get(edge.toId);
    const fromEid = idMap.get(edge.fromId);
    const toEid = idMap.get(edge.toId);
    if (!fromItem || !toItem || !fromEid || !toEid) continue;
    const anchors = getEdgeAnchorPoints(fromItem, toItem);
    out.push({
      id: makeExcaliId(),
      type: 'arrow',
      x: anchors.x1,
      y: anchors.y1,
      width: Math.abs(anchors.x2 - anchors.x1),
      height: Math.abs(anchors.y2 - anchors.y1),
      points: [
        { x: 0, y: 0 },
        { x: anchors.x2 - anchors.x1, y: anchors.y2 - anchors.y1 },
      ],
      strokeColor: edge.color || '#059669',
      backgroundColor: 'transparent',
      fillStyle: 'hachure',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      roundness: 'round',
      seed: makeSeed(),
      endArrowhead: 'arrow',
      startBindingId: fromEid,
      endBindingId: toEid,
      text: edge.label || undefined,
      fontSize: 13,
      fontFamily: 'hand',
      textAlign: 'center',
    });
  }

  return out;
}

export function CanvasBlock({
  rawPayload,
  availableNotes = [],
  readOnly = false,
  onRequestUnlockEdit,
  onChangePayload,
  onOpenNote,
  defaultFullscreen = false,
  onExitFullscreen,
  perfLite = false,
  onSaveAttachment,
}: Props) {
  const data = useMemo(() => parseCanvasPayload(rawPayload), [rawPayload]);

  const workspaceBoards = useMemo(
    () => extractWorkspaceBoards(availableNotes),
    [availableNotes]
  );

  const spatialFallbackElements = useMemo(
    () =>
      data.excaliScene || data.items.length === 0
        ? []
        : convertSpatialBoardToElements(data.items, data.edges),
    [data.excaliScene, data.items, data.edges]
  );

  const activeScene: ExcaliScene = useMemo(() => {
    if (data.excaliScene) {
      return {
        ...data.excaliScene,
        title: normalizeBoardTitle(data.excaliScene.title || data.title),
      };
    }
    const base = createDefaultExcaliScene();
    return {
      ...base,
      title: normalizeBoardTitle(data.title),
      elements:
        spatialFallbackElements.length > 0
          ? spatialFallbackElements
          : base.elements,
    };
  }, [data.excaliScene, data.title, spatialFallbackElements]);

  const hasVisibleContent = useMemo(
    () => hasVisibleExcaliContent(activeScene),
    [activeScene]
  );

  const [editorOpened, setEditorOpened] = useState(defaultFullscreen);
  const [cachedPreviewUrl, setCachedPreviewUrl] = useState<string | undefined>(() => {
    if (!hasVisibleContent) return undefined;
    if (activeScene.previewDataUrl) return activeScene.previewDataUrl;
    if (activeScene.previewAttachmentId) {
      return getCachedAttachmentData(activeScene.previewAttachmentId);
    }
    return undefined;
  });

  useEffect(() => {
    if (defaultFullscreen) setEditorOpened(true);
  }, [defaultFullscreen]);

  useEffect(() => {
    if (!hasVisibleContent) {
      setCachedPreviewUrl(undefined);
      return;
    }
    if (activeScene.previewDataUrl) {
      setCachedPreviewUrl(activeScene.previewDataUrl);
      return;
    }
    const pid = activeScene.previewAttachmentId;
    if (!pid) {
      setCachedPreviewUrl(undefined);
      return;
    }
    const sync = getCachedAttachmentData(pid);
    if (sync) {
      setCachedPreviewUrl(sync);
      return;
    }
    let cancelled = false;
    setCachedPreviewUrl(undefined);
    subscribeAttachmentLoad(pid, (loaded) => {
      if (!cancelled) setCachedPreviewUrl(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [
    hasVisibleContent,
    activeScene.previewAttachmentId,
    activeScene.previewDataUrl,
    activeScene.previewUpdatedAt,
  ]);

  const handleSavePayload = (nextScene: ExcaliScene) =>
    onChangePayload(
      JSON.stringify({
        ...data,
        visualMode: 'excaliself',
        title:
          typeof nextScene.title === 'string'
            ? nextScene.title
            : data.title || 'Jeevan Draw',
        excaliScene: nextScene,
      })
    );

  // Fast inline preview mode: render cached WebP thumbnail and mount full editor only when opened
  const showFastPreview =
    !editorOpened && !defaultFullscreen && hasVisibleContent && Boolean(cachedPreviewUrl);
  if (showFastPreview && cachedPreviewUrl) {
    const isInlineZen = Boolean(activeScene.inlineZen);
    return (
      <div
        data-excalidraw="true"
        data-testid="canvas-fast-preview"
        className={`relative w-full overflow-hidden ${
          isInlineZen
            ? 'bg-transparent border-0 shadow-none p-0'
            : 'jl-box-compact border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm'
        }`}
      >
        {!isInlineZen && (
          <div className="jl-print-hide flex items-center justify-between gap-2 jl-box-header-compact border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90">
            <span className="min-w-0 flex-1 text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
              {activeScene.title || 'Jeevan Draw'}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="block-zen-btn"
                onClick={() => handleSavePayload({ ...activeScene, inlineZen: true })}
                title="Zen view (hide card frame inline)"
                aria-label="Zen view"
                className="min-w-[36px] min-h-[36px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center gap-1 shrink-0"
              >
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span className="text-[11px] font-semibold hidden sm:inline">Zen</span>
              </button>
              <button
                type="button"
                data-testid="block-edit-fullscreen-btn"
                onClick={() => {
                  if (readOnly) onRequestUnlockEdit?.();
                  setEditorOpened(true);
                }}
                title="Edit in Full screen"
                aria-label="Edit and open full screen"
                className="min-w-[44px] min-h-[36px] px-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/90 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200 inline-flex items-center justify-center gap-1 shrink-0"
              >
                <Pencil className="w-3.5 h-3.5 shrink-0" />
                <Maximize2 className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            if (readOnly) onRequestUnlockEdit?.();
            setEditorOpened(true);
          }}
          className="block w-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          aria-label="Open drawing"
        >
          <img
            src={cachedPreviewUrl}
            alt={activeScene.title || 'Jeevan Draw preview'}
            loading="lazy"
            decoding="async"
            className="block w-full max-h-[320px] object-contain"
          />
        </button>
        {isInlineZen && (
          <button
            type="button"
            data-testid="block-zen-restore-btn"
            onClick={() => handleSavePayload({ ...activeScene, inlineZen: false })}
            title="Show card controls"
            aria-label="Show card controls"
            className="absolute top-2 right-2 w-8 h-8 rounded-full bg-white/75 dark:bg-slate-900/75 border border-slate-300/60 dark:border-slate-700/60 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center opacity-60 hover:opacity-100 transition-opacity"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  }

  return (
    <ExcalidrawCanvas
      scene={activeScene}
      readOnly={readOnly}
      onRequestUnlockEdit={onRequestUnlockEdit}
      defaultFullscreen={defaultFullscreen || editorOpened}
      onExitFullscreen={() => {
        setEditorOpened(false);
        onExitFullscreen?.();
      }}
      perfLite={perfLite}
      onSaveAttachment={onSaveAttachment}
      onChangeScene={handleSavePayload}
      availableNotes={availableNotes}
      workspaceBoards={workspaceBoards}
      onOpenWorkspaceNote={onOpenNote}
      onImportFromSpatial={
        data.items.length > 0 && Boolean(data.excaliScene)
          ? () => {
              const imported = convertSpatialBoardToElements(
                data.items,
                data.edges
              );
              onChangePayload(
                JSON.stringify({
                  ...data,
                  visualMode: 'excaliself',
                  excaliScene: {
                    ...activeScene,
                    elements: [...activeScene.elements, ...imported],
                  },
                })
              );
            }
          : undefined
      }
    />
  );
}
