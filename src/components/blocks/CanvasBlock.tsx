import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Download,
  ExternalLink,
  FileText,
  Frame,
  Grid,
  Link2,
  Maximize2,
  Minimize2,
  Move,
  Pencil,
  Plus,
  Square,
  StickyNote,
  Trash2,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { createDefaultCanvasPayload } from './blockHelpers';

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

export interface CanvasPayload {
  title: string;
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
}

const COLOR_SWATCHES: Record<
  string,
  { bg: string; border: string; text: string; hex: string }
> = {
  amber: {
    bg: 'bg-amber-50 dark:bg-amber-950/70',
    border: 'border-amber-300 dark:border-amber-700',
    text: 'text-amber-950 dark:text-amber-100',
    hex: '#f59e0b',
  },
  emerald: {
    bg: 'bg-emerald-50 dark:bg-emerald-950/70',
    border: 'border-emerald-300 dark:border-emerald-700',
    text: 'text-emerald-950 dark:text-emerald-100',
    hex: '#059669',
  },
  sky: {
    bg: 'bg-sky-50 dark:bg-sky-950/70',
    border: 'border-sky-300 dark:border-sky-700',
    text: 'text-sky-950 dark:text-sky-100',
    hex: '#0284c7',
  },
  violet: {
    bg: 'bg-violet-50 dark:bg-violet-950/70',
    border: 'border-violet-300 dark:border-violet-700',
    text: 'text-violet-950 dark:text-violet-100',
    hex: '#7c3aed',
  },
  rose: {
    bg: 'bg-rose-50 dark:bg-rose-950/70',
    border: 'border-rose-300 dark:border-rose-700',
    text: 'text-rose-950 dark:text-rose-100',
    hex: '#e11d48',
  },
  slate: {
    bg: 'bg-white dark:bg-slate-800/95',
    border: 'border-slate-300 dark:border-slate-600',
    text: 'text-slate-900 dark:text-slate-100',
    hex: '#64748b',
  },
};

export function parseCanvasPayload(raw: string): CanvasPayload {
  const fallback = createDefaultCanvasPayload() as CanvasPayload;
  const trimmed = (raw || '').trim();
  if (!trimmed) return fallback;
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
              typeof it.color === 'string' && COLOR_SWATCHES[it.color]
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
    return {
      title: typeof parsed.title === 'string' && parsed.title ? parsed.title : 'Spatial Canvas Board',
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
    return fallback;
  }
}

function snapValue(val: number, enabled: boolean, step = 16): number {
  return enabled ? Math.round(val / step) * step : Math.round(val);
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
    const scaleX = dirX !== 0 ? (item.w / 2) / Math.abs(dirX) : Infinity;
    const scaleY = dirY !== 0 ? (item.h / 2) / Math.abs(dirY) : Infinity;
    const s = Math.min(scaleX, scaleY);
    return { x: cx + dirX * s, y: cy + dirY * s };
  };

  const p1 = clampRect(from, dx, dy);
  const p2 = clampRect(to, -dx, -dy);
  return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
}

export function CanvasBlock({
  rawPayload,
  availableNotes = [],
  readOnly = false,
  onRequestUnlockEdit,
  onChangePayload,
  onOpenNote,
}: Props) {
  const data = useMemo(() => parseCanvasPayload(rawPayload), [rawPayload]);
  const [fullscreen, setFullscreen] = useState(false);
  const effectiveReadOnly = Boolean(readOnly || !fullscreen);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [showNotePicker, setShowNotePicker] = useState(false);
  const [notePickerSearch, setNotePickerSearch] = useState('');
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [edgeLabelDraft, setEdgeLabelDraft] = useState('');

  const dragStateRef = useRef<
    | {
        mode: 'move' | 'resize';
        itemId: string;
        startClientX: number;
        startClientY: number;
        origX: number;
        origY: number;
        origW: number;
        origH: number;
      }
    | {
        mode: 'pan';
        startClientX: number;
        startClientY: number;
        origVx: number;
        origVy: number;
      }
    | null
  >(null);

  const commit = (next: CanvasPayload) => {
    onChangePayload(JSON.stringify(next));
  };

  const selectedItem =
    data.items.find((it) => it.id === selectedItemId) ?? null;

  const noteMap = useMemo(() => {
    const m = new Map<string, CanvasLinkableNote>();
    for (const n of availableNotes) m.set(n.id, n);
    return m;
  }, [availableNotes]);

  const addItem = (
    kind: CanvasItemKind,
    opts?: { shape?: CanvasShapeVariant; noteId?: string; title?: string; body?: string }
  ) => {
    if (effectiveReadOnly) return;
    const zoom = data.viewport.zoom || 1;
    const baseX = snapValue((-data.viewport.x + 120) / zoom + data.items.length * 18, data.snapToGrid);
    const baseY = snapValue((-data.viewport.y + 80) / zoom + data.items.length * 14, data.snapToGrid);
    const newItem: CanvasBoardItem = {
      id: `cv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      kind,
      shape: opts?.shape ?? 'rounded',
      x: Math.max(16, baseX),
      y: Math.max(16, baseY),
      w: kind === 'frame' ? 360 : kind === 'text' ? 190 : 220,
      h: kind === 'frame' ? 240 : kind === 'text' ? 84 : 130,
      color:
        kind === 'sticky'
          ? 'amber'
          : kind === 'note'
            ? 'emerald'
            : kind === 'frame'
              ? 'slate'
              : kind === 'text'
                ? 'slate'
                : 'sky',
      title:
        opts?.title ??
        (kind === 'frame'
          ? 'Group Frame'
          : kind === 'sticky'
            ? 'Sticky Note'
            : kind === 'text'
              ? 'Note Label'
              : kind === 'note'
                ? 'Linked Note'
                : 'Concept Box'),
      body: opts?.body ?? (kind === 'text' ? 'Double-click to edit' : ''),
      noteId: opts?.noteId,
    };
    const nextItems =
      kind === 'frame' ? [newItem, ...data.items] : [...data.items, newItem];
    commit({ ...data, items: nextItems });
    setSelectedItemId(newItem.id);
    setShowNotePicker(false);
  };

  const updateItem = (itemId: string, patch: Partial<CanvasBoardItem>) => {
    commit({
      ...data,
      items: data.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
    });
  };

  const deleteItem = (itemId: string) => {
    if (effectiveReadOnly) return;
    commit({
      ...data,
      items: data.items.filter((it) => it.id !== itemId),
      edges: data.edges.filter((e) => e.fromId !== itemId && e.toId !== itemId),
    });
    if (selectedItemId === itemId) setSelectedItemId(null);
    if (editingItemId === itemId) setEditingItemId(null);
  };

  const handleCardPointerDown = (e: React.PointerEvent, item: CanvasBoardItem) => {
    if (connectMode && !effectiveReadOnly) {
      e.stopPropagation();
      if (!connectSourceId) {
        setConnectSourceId(item.id);
      } else if (connectSourceId !== item.id) {
        const exists = data.edges.some(
          (ed) => ed.fromId === connectSourceId && ed.toId === item.id
        );
        if (!exists) {
          commit({
            ...data,
            edges: [
              ...data.edges,
              {
                id: `ce_${Date.now().toString(36)}`,
                fromId: connectSourceId,
                toId: item.id,
                label: '',
                color: '#059669',
              },
            ],
          });
        }
        setConnectSourceId(null);
        setConnectMode(false);
      } else {
        setConnectSourceId(null);
      }
      return;
    }

    setSelectedItemId(item.id);
    if (effectiveReadOnly || editingItemId === item.id) return;
    if ((e.target as Element).closest('button, input, textarea, select')) return;
    e.stopPropagation();
    dragStateRef.current = {
      mode: 'move',
      itemId: item.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: item.x,
      origY: item.y,
      origW: item.w,
      origH: item.h,
    };
  };

  const handleBoardPointerMove = (e: React.PointerEvent) => {
    const st = dragStateRef.current;
    if (!st) return;
    const zoom = data.viewport.zoom || 1;
    if (st.mode === 'pan') {
      commit({
        ...data,
        viewport: {
          ...data.viewport,
          x: Math.round(st.origVx + (e.clientX - st.startClientX)),
          y: Math.round(st.origVy + (e.clientY - st.startClientY)),
        },
      });
      return;
    }
    const dx = (e.clientX - st.startClientX) / zoom;
    const dy = (e.clientY - st.startClientY) / zoom;
    if (st.mode === 'move') {
      updateItem(st.itemId, {
        x: snapValue(st.origX + dx, data.snapToGrid),
        y: snapValue(st.origY + dy, data.snapToGrid),
      });
    } else if (st.mode === 'resize') {
      updateItem(st.itemId, {
        w: Math.max(120, snapValue(st.origW + dx, data.snapToGrid)),
        h: Math.max(68, snapValue(st.origH + dy, data.snapToGrid)),
      });
    }
  };

  const buildSvgString = (): string => {
    const pad = 40;
    const minX = Math.min(0, ...data.items.map((it) => it.x)) - pad;
    const minY = Math.min(0, ...data.items.map((it) => it.y)) - pad;
    const maxX = Math.max(680, ...data.items.map((it) => it.x + it.w)) + pad;
    const maxY = Math.max(420, ...data.items.map((it) => it.y + it.h)) + pad;
    const width = Math.max(300, maxX - minX);
    const height = Math.max(240, maxY - minY);
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const itemMap = new Map(data.items.map((i) => [i.id, i]));
    const edgesSvg = data.edges
      .map((edge) => {
        const a = itemMap.get(edge.fromId);
        const b = itemMap.get(edge.toId);
        if (!a || !b) return '';
        const pts = getEdgeAnchorPoints(a, b);
        const mx = (pts.x1 + pts.x2) / 2;
        const my = (pts.y1 + pts.y2) / 2;
        return `<line x1="${pts.x1}" y1="${pts.y1}" x2="${pts.x2}" y2="${pts.y2}" stroke="${edge.color || '#059669'}" stroke-width="2" marker-end="url(#arrow)" />` +
          (edge.label ? `<text x="${mx}" y="${my - 6}" text-anchor="middle" font-size="11" fill="#334155" font-family="sans-serif">${esc(edge.label)}</text>` : '');
      })
      .join('');

    const itemsSvg = data.items
      .map((it) => {
        const sw = COLOR_SWATCHES[it.color] || COLOR_SWATCHES.amber;
        const rx = it.shape === 'pill' ? 999 : it.kind === 'sticky' ? 6 : 14;
        const fill = it.kind === 'frame' ? '#f8fafc' : '#ffffff';
        return `<g transform="translate(${it.x}, ${it.y})">
          <rect width="${it.w}" height="${it.h}" rx="${rx}" fill="${fill}" stroke="${sw.hex}" stroke-width="2" />
          <text x="12" y="24" font-size="13" font-weight="700" fill="#0f172a" font-family="sans-serif">${esc((it.title || '').slice(0, 32))}</text>
          <text x="12" y="44" font-size="11" fill="#475569" font-family="sans-serif">${esc((it.body || '').slice(0, 56))}</text>
        </g>`;
      })
      .join('');

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}">
      <defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#059669"/></marker></defs>
      <rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="#f8fafc" />
      ${edgesSvg}
      ${itemsSvg}
    </svg>`;
  };

  const handleExportSvg = () => {
    const svg = buildSvgString();
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'canvas'}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportPng = () => {
    const svg = buildSvgString();
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width || 900;
      c.height = img.height || 560;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        c.toBlob((png) => {
          if (png) {
            const dlUrl = URL.createObjectURL(png);
            const a = document.createElement('a');
            a.href = dlUrl;
            a.download = `${data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'canvas'}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(dlUrl);
          }
        }, 'image/png');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'canvas'}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const itemMap = useMemo(
    () => new Map(data.items.map((it) => [it.id, it])),
    [data.items]
  );

  const filteredLinkNotes = useMemo(() => {
    const q = notePickerSearch.trim().toLowerCase();
    return availableNotes
      .filter((n) => !q || (n.title || '').toLowerCase().includes(q))
      .slice(0, 20);
  }, [availableNotes, notePickerSearch]);

  const containerCls = fullscreen
    ? 'fixed inset-0 sm:inset-3 z-[120] h-[100dvh] sm:h-auto rounded-none sm:rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden'
    : 'my-1.5 rounded-2xl border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-slate-900/95 shadow-2xs flex flex-col overflow-hidden';

  const canvasBoard = (
    <div data-no-drawer-swipe="true" className={containerCls}>
      {/* Top Canvas Toolbar */}
      <div className="px-2.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Move className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          {!effectiveReadOnly ? (
            <input
              type="text"
              value={data.title}
              onChange={(e) => commit({ ...data, title: e.target.value })}
              className="w-36 sm:w-44 h-6 px-1.5 rounded bg-transparent hover:bg-white dark:hover:bg-slate-900 focus:bg-white dark:focus:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none border border-transparent focus:border-emerald-500"
            />
          ) : (
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
              {data.title}
            </span>
          )}
          <span className="text-[10.5px] text-slate-400 tabular-nums hidden sm:inline">
            {data.items.length} cards
          </span>
        </div>

        {/* Item creation tools */}
        {!effectiveReadOnly && (
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => addItem('sticky')}
              title="Add Sticky Note"
              className="h-6.5 px-2 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <StickyNote className="w-3 h-3" />
              <span className="hidden md:inline">Sticky</span>
            </button>
            <button
              type="button"
              onClick={() => addItem('shape', { shape: 'rounded' })}
              title="Add Shape Card"
              className="h-6.5 px-2 rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/80 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Square className="w-3 h-3" />
              <span className="hidden md:inline">Shape</span>
            </button>
            <button
              type="button"
              onClick={() => addItem('text')}
              title="Add Text Box"
              className="h-6.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Type className="w-3 h-3" />
              <span className="hidden md:inline">Text</span>
            </button>
            <button
              type="button"
              onClick={() => addItem('frame')}
              title="Add Group Frame"
              className="h-6.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Frame className="w-3 h-3" />
              <span className="hidden md:inline">Frame</span>
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotePicker((v) => !v)}
                title="Embed Live Note Card onto Canvas"
                className="h-6.5 px-2 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <FileText className="w-3 h-3" />
                <span>+ Note</span>
              </button>
              {showNotePicker && (
                <div className="absolute right-0 top-full mt-1 z-40 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2 space-y-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={notePickerSearch}
                    onChange={(e) => setNotePickerSearch(e.target.value)}
                    placeholder="Pick a note to embed…"
                    className="w-full h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
                  />
                  <div className="max-h-44 overflow-y-auto space-y-0.5">
                    {filteredLinkNotes.length === 0 ? (
                      <p className="text-[11px] text-slate-400 p-1">No matching notes</p>
                    ) : (
                      filteredLinkNotes.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() =>
                            addItem('note', {
                              noteId: n.id,
                              title: n.title || 'Untitled Note',
                              body: (n.body || n.content || '').slice(0, 120),
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-lg text-left text-xs hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 truncate flex items-center gap-1.5"
                        >
                          <FileText className="w-3 h-3 text-emerald-600 shrink-0" />
                          <span className="truncate">{n.title || 'Untitled Note'}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setConnectMode((v) => !v);
                setConnectSourceId(null);
              }}
              title="Draw sticky connector between two cards"
              className={`h-6.5 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 ${
                connectMode
                  ? 'border-emerald-500 bg-emerald-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Link2 className="w-3 h-3" />
              <span>{connectMode ? (connectSourceId ? 'Pick Target' : 'Pick Source') : 'Connect'}</span>
            </button>
          </div>
        )}

        {/* Viewport & Export tools */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => commit({ ...data, showGrid: !data.showGrid })}
            title="Toggle Grid & Snap"
            className={`w-6.5 h-6.5 rounded-lg border flex items-center justify-center ${
              data.showGrid
                ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30'
                : 'border-slate-200 dark:border-slate-700 text-slate-500'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              commit({
                ...data,
                viewport: {
                  ...data.viewport,
                  zoom: Math.max(0.4, Number((data.viewport.zoom - 0.15).toFixed(2))),
                },
              })
            }
            title="Zoom out"
            className="w-6.5 h-6.5 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
          >
            <ZoomOut className="w-3 h-3" />
          </button>
          <span className="text-[10.5px] font-mono tabular-nums px-1 text-slate-500">
            {Math.round(data.viewport.zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              commit({
                ...data,
                viewport: {
                  ...data.viewport,
                  zoom: Math.min(2.0, Number((data.viewport.zoom + 0.15).toFixed(2))),
                },
              })
            }
            title="Zoom in"
            className="w-6.5 h-6.5 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
          >
            <ZoomIn className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() =>
              commit({ ...data, viewport: { x: 0, y: 0, zoom: 1 } })
            }
            title="Reset viewport"
            className="h-6.5 px-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300"
          >
            1:1
          </button>
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
            <button
              type="button"
              onClick={handleExportSvg}
              title="Export SVG"
              className="h-6.5 px-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-0.5"
            >
              <Download className="w-3 h-3" />
              <span>SVG</span>
            </button>
            <button
              type="button"
              onClick={handleExportPng}
              title="Export PNG"
              className="h-6.5 px-1.5 border-l border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300"
            >
              PNG
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              title="Export Canvas JSON"
              className="h-6.5 px-1.5 border-l border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300"
            >
              JSON
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!fullscreen && readOnly) {
                onRequestUnlockEdit?.();
              }
              setFullscreen((f) => !f);
              setEditingItemId(null);
              setConnectMode(false);
              setConnectSourceId(null);
            }}
            title={fullscreen ? 'Exit fullscreen' : 'Open Full Screen to Edit Canvas'}
            className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
              fullscreen
                ? 'border-emerald-500/50 bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
            }`}
          >
            {fullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="sm:hidden">Done</span>
                <span className="hidden sm:inline">Done / Exit Full Screen</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Full Screen to Edit</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Selected Item Style Bar */}
      {selectedItem && !effectiveReadOnly && (
        <div className="px-3 py-1.5 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10.5px] font-semibold text-slate-400">Color:</span>
            {Object.entries(COLOR_SWATCHES).map(([key, sw]) => (
              <button
                key={key}
                type="button"
                onClick={() => updateItem(selectedItem.id, { color: key })}
                className={`w-4 h-4 rounded-full border ${
                  selectedItem.color === key
                    ? 'ring-2 ring-offset-1 ring-emerald-500'
                    : 'border-white dark:border-slate-800'
                }`}
                style={{ backgroundColor: sw.hex }}
              />
            ))}
            {selectedItem.kind === 'shape' && (
              <select
                value={selectedItem.shape || 'rounded'}
                onChange={(e) =>
                  updateItem(selectedItem.id, {
                    shape: e.target.value as CanvasShapeVariant,
                  })
                }
                className="h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px]"
              >
                <option value="rounded">Rounded</option>
                <option value="rect">Rectangle</option>
                <option value="pill">Pill</option>
                <option value="diamond">Diamond</option>
              </select>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEditingItemId(selectedItem.id)}
              className="h-6 px-2 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Pencil className="w-3 h-3" />
              <span>Edit Text</span>
            </button>
            <button
              type="button"
              onClick={() => deleteItem(selectedItem.id)}
              className="h-6 px-2 rounded border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* Infinite Canvas Viewport */}
      <div
        onPointerDown={(e) => {
          if ((e.target as Element).closest('[data-canvas-card="true"]')) return;
          setSelectedItemId(null);
          setEditingItemId(null);
          dragStateRef.current = {
            mode: 'pan',
            startClientX: e.clientX,
            startClientY: e.clientY,
            origVx: data.viewport.x,
            origVy: data.viewport.y,
          };
        }}
        onPointerMove={handleBoardPointerMove}
        onPointerUp={() => {
          dragStateRef.current = null;
        }}
        onPointerLeave={() => {
          dragStateRef.current = null;
        }}
        style={
          data.showGrid
            ? {
                backgroundImage:
                  'radial-gradient(circle, rgba(148,163,184,0.38) 1px, transparent 1px)',
                backgroundSize: `${Math.round(16 * data.viewport.zoom)}px ${Math.round(
                  16 * data.viewport.zoom
                )}px`,
                backgroundPosition: `${data.viewport.x}px ${data.viewport.y}px`,
              }
            : undefined
        }
        className={`relative w-full overflow-hidden select-none cursor-grab active:cursor-grabbing bg-slate-50/70 dark:bg-slate-950/80 ${
          fullscreen ? 'flex-1' : 'h-[380px] sm:h-[430px]'
        }`}
      >
        <div
          style={{
            transform: `translate(${data.viewport.x}px, ${data.viewport.y}px) scale(${data.viewport.zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute inset-0"
        >
          {/* SVG Connectors Layer */}
          <svg
            width="4000"
            height="4000"
            className="absolute top-0 left-0 overflow-visible pointer-events-none"
          >
            <defs>
              <marker
                id="canvas-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#059669" />
              </marker>
            </defs>
            {data.edges.map((edge) => {
              const from = itemMap.get(edge.fromId);
              const to = itemMap.get(edge.toId);
              if (!from || !to) return null;
              const pts = getEdgeAnchorPoints(from, to);
              const mx = (pts.x1 + pts.x2) / 2;
              const my = (pts.y1 + pts.y2) / 2;
              return (
                <g key={edge.id} className="pointer-events-auto">
                  <line
                    x1={pts.x1}
                    y1={pts.y1}
                    x2={pts.x2}
                    y2={pts.y2}
                    stroke={edge.color || '#059669'}
                    strokeWidth="2.2"
                    markerEnd="url(#canvas-arrow)"
                  />
                  <line
                    x1={pts.x1}
                    y1={pts.y1}
                    x2={pts.x2}
                    y2={pts.y2}
                    stroke="transparent"
                    strokeWidth="12"
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (effectiveReadOnly) return;
                      setEditingEdgeId(edge.id);
                      setEdgeLabelDraft(edge.label || '');
                    }}
                  />
                  {edge.label && (
                    <g transform={`translate(${mx}, ${my})`}>
                      <rect
                        x={-34}
                        y={-11}
                        width={68}
                        height={20}
                        rx={6}
                        fill="#ffffff"
                        stroke="#cbd5e1"
                        strokeWidth={1}
                      />
                      <text
                        x={0}
                        y={3}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="600"
                        fill="#334155"
                      >
                        {edge.label.slice(0, 14)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Board Cards & Nodes */}
          {data.items.map((item) => {
            const sw = COLOR_SWATCHES[item.color] || COLOR_SWATCHES.amber;
            const isSelected = selectedItemId === item.id;
            const isConnectSrc = connectSourceId === item.id;
            const isEditing = editingItemId === item.id;
            const linkedNote =
              item.kind === 'note' && item.noteId ? noteMap.get(item.noteId) : undefined;

            const shapeRadius =
              item.shape === 'pill'
                ? 'rounded-full px-5'
                : item.shape === 'rect'
                  ? 'rounded-md'
                  : item.kind === 'sticky'
                    ? 'rounded-xl'
                    : 'rounded-2xl';

            return (
              <div
                key={item.id}
                data-canvas-card="true"
                onPointerDown={(e) => handleCardPointerDown(e, item)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!effectiveReadOnly) setEditingItemId(item.id);
                  else if (!readOnly) setFullscreen(true);
                }}
                style={{
                  left: `${item.x}px`,
                  top: `${item.y}px`,
                  width: `${item.w}px`,
                  height: `${item.h}px`,
                  zIndex: item.kind === 'frame' ? 1 : isSelected ? 20 : 10,
                }}
                className={`absolute p-2.5 flex flex-col justify-between transition-shadow ${shapeRadius} ${
                  item.kind === 'frame'
                    ? 'bg-slate-200/35 dark:bg-slate-800/35 border-2 border-dashed border-slate-400/70 dark:border-slate-600'
                    : item.kind === 'text'
                      ? 'bg-transparent border border-dashed border-transparent hover:border-slate-300 dark:hover:border-slate-700'
                      : `${sw.bg} border-2 ${sw.border} shadow-sm`
                } ${
                  isConnectSrc
                    ? 'ring-3 ring-emerald-500'
                    : isSelected
                      ? 'ring-2 ring-sky-500 shadow-md'
                      : ''
                }`}
              >
                {isEditing ? (
                  <div
                    className="flex flex-col gap-1 h-full"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <input
                      type="text"
                      autoFocus
                      value={item.title || ''}
                      onChange={(e) => updateItem(item.id, { title: e.target.value })}
                      placeholder="Card title…"
                      className="h-6 px-1.5 rounded bg-white/90 dark:bg-slate-900/90 border border-slate-300 dark:border-slate-700 text-xs font-bold outline-none"
                    />
                    <textarea
                      value={item.body || ''}
                      onChange={(e) => updateItem(item.id, { body: e.target.value })}
                      placeholder="Write details…"
                      className="flex-1 px-1.5 py-1 rounded bg-white/90 dark:bg-slate-900/90 border border-slate-300 dark:border-slate-700 text-[11px] resize-none outline-none"
                    />
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 flex-1 overflow-hidden">
                      <div className="flex items-start justify-between gap-1">
                        <div
                          className={`text-xs font-bold leading-snug truncate ${
                            item.kind === 'text'
                              ? 'text-slate-800 dark:text-slate-100'
                              : sw.text
                          }`}
                        >
                          {linkedNote ? linkedNote.title || item.title : item.title || 'Card'}
                        </div>
                        {item.kind === 'note' && item.noteId && onOpenNote && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenNote(item.noteId!);
                            }}
                            title="Open embedded note"
                            className="w-5 h-5 rounded bg-white/80 dark:bg-slate-900/80 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 hover:scale-105"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 line-clamp-4 whitespace-pre-line">
                        {linkedNote
                          ? (linkedNote.body || linkedNote.content || '').slice(0, 140) ||
                            'Empty note'
                          : item.body || ''}
                      </p>
                    </div>
                  </>
                )}

                {!effectiveReadOnly && (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      dragStateRef.current = {
                        mode: 'resize',
                        itemId: item.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        origX: item.x,
                        origY: item.y,
                        origW: item.w,
                        origH: item.h,
                      };
                    }}
                    title="Drag to resize"
                    className="absolute right-1 bottom-1 w-3 h-3 rounded-xs cursor-nwse-resize opacity-50 hover:opacity-100 bg-slate-400/60"
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Edge Label / Delete Popover */}
        {editingEdgeId && !effectiveReadOnly && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-40 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl flex items-center gap-2 text-xs"
          >
            <ArrowRight className="w-3.5 h-3.5 text-emerald-600" />
            <input
              type="text"
              autoFocus
              value={edgeLabelDraft}
              onChange={(e) => setEdgeLabelDraft(e.target.value)}
              placeholder="Connector label…"
              className="w-36 h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
            />
            <button
              type="button"
              onClick={() => {
                commit({
                  ...data,
                  edges: data.edges.map((ed) =>
                    ed.id === editingEdgeId
                      ? { ...ed, label: edgeLabelDraft.trim() }
                      : ed
                  ),
                });
                setEditingEdgeId(null);
              }}
              className="h-7 px-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                commit({
                  ...data,
                  edges: data.edges.filter((ed) => ed.id !== editingEdgeId),
                });
                setEditingEdgeId(null);
              }}
              className="h-7 px-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 text-xs font-semibold"
            >
              Remove
            </button>
          </div>
        )}
      </div>
    </div>
  );

  if (fullscreen) {
    const overlay = (
      <>
        <div
          data-no-drawer-swipe="true"
          className="fixed inset-0 z-[115] bg-slate-950/55"
          onClick={() => setFullscreen(false)}
        />
        {canvasBoard}
      </>
    );

    return (
      <>
        {typeof document !== 'undefined'
          ? createPortal(overlay, document.body)
          : overlay}
        <div className="my-1.5 h-24 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/40 flex items-center justify-center text-xs text-slate-500">
          Spatial Canvas open in fullscreen view…
        </div>
      </>
    );
  }

  return canvasBoard;
}
