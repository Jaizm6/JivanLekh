import type { ExcaliTool } from './types';
import { clampInkMm } from './inkEngine';

export type PenBoxToolId =
  | 'fountain_pen'
  | 'ballpoint'
  | 'calligraphy'
  | 'pencil_hb'
  | 'highlighter'
  | 'tape'
  | 'bucket'
  | 'laser'
  | 'eraser'
  | 'select_lasso';

export type PenBoxDockEdge = 'bottom' | 'top' | 'left' | 'right';
export type PenBoxCorner = 'tl' | 'tr' | 'bl' | 'br';

export interface PenBoxToolMeta {
  id: PenBoxToolId;
  label: string;
  shortLabel: string;
  shortcut: string;
  supportsColor: boolean;
  supportsThickness: boolean;
  supportsOpacity: boolean;
}

export const PEN_BOX_TOOLS: PenBoxToolMeta[] = [
  {
    id: 'fountain_pen',
    label: 'Fountain Pen',
    shortLabel: 'Fountain',
    shortcut: '1',
    supportsColor: true,
    supportsThickness: true,
    supportsOpacity: true,
  },
  {
    id: 'ballpoint',
    label: 'Ballpoint',
    shortLabel: 'Ballpoint',
    shortcut: '2',
    supportsColor: true,
    supportsThickness: true,
    supportsOpacity: true,
  },
  {
    id: 'calligraphy',
    label: 'Calligraphy',
    shortLabel: 'Italic',
    shortcut: '3',
    supportsColor: true,
    supportsThickness: true,
    supportsOpacity: true,
  },
  {
    id: 'pencil_hb',
    label: 'Pencil',
    shortLabel: 'Pencil',
    shortcut: '4',
    supportsColor: true,
    supportsThickness: true,
    supportsOpacity: true,
  },
  {
    id: 'highlighter',
    label: 'Highlighter',
    shortLabel: 'Highlight',
    shortcut: '5',
    supportsColor: true,
    supportsThickness: true,
    supportsOpacity: true,
  },
  {
    id: 'tape',
    label: 'Study Tape',
    shortLabel: 'Tape',
    shortcut: '6',
    supportsColor: true,
    supportsThickness: true,
    supportsOpacity: true,
  },
  {
    id: 'bucket',
    label: 'Fill Bucket',
    shortLabel: 'Fill',
    shortcut: 'B',
    supportsColor: true,
    supportsThickness: false,
    supportsOpacity: true,
  },
  {
    id: 'laser',
    label: 'Laser Pointer',
    shortLabel: 'Laser',
    shortcut: '7',
    supportsColor: true,
    supportsThickness: true,
    supportsOpacity: false,
  },
  {
    id: 'eraser',
    label: 'Eraser',
    shortLabel: 'Eraser',
    shortcut: '8',
    supportsColor: false,
    supportsThickness: false,
    supportsOpacity: false,
  },
  {
    id: 'select_lasso',
    label: 'Lasso Select',
    shortLabel: 'Lasso',
    shortcut: '9',
    supportsColor: false,
    supportsThickness: false,
    supportsOpacity: false,
  },
];

export const PEN_BOX_TOOL_IDS = new Set<PenBoxToolId>(PEN_BOX_TOOLS.map((t) => t.id));

export function isPenBoxTool(tool: ExcaliTool): tool is PenBoxToolId {
  return PEN_BOX_TOOL_IDS.has(tool as PenBoxToolId);
}

/** 10 balanced default brush swatches (2 rows x 5 columns). */
export const DEFAULT_PEN_COLORS: readonly string[] = [
  '#1e1e1e',
  '#3b4cca',
  '#dc2626',
  '#7c5c50',
  '#7c3aed',
  '#0ea5e9',
  '#10b981',
  '#facc15',
  '#f97316',
  '#ffffff',
];

export const MAX_FAVORITE_PENS = 20;
export const INK_PREFS_STORAGE_KEY = 'jivanlekh_ink_prefs_v1';

export interface PerToolBrushSettings {
  color: string;
  colors: string[];
  widthMm: number;
  presetsMm: [number, number, number];
  activePreset: 0 | 1 | 2;
  opacity: number;
  // Additive per-tool controls (all optional for full backward compatibility)
  strokeStyle?: 'solid' | 'dashed' | 'dotted';
  autoShape?: boolean;
  pressurePct?: number;
  inkFlowPct?: number;
  stabilityPct?: number;
  nibAngleDeg?: number;
  nibWidthPct?: number;
  pencilMode?: 'pencil' | 'rainbow';
  highlighterTip?: 'flat' | 'round';
  highlighterStraight?: boolean;
  tapeDrawMode?: 'rectangle' | 'line' | 'free';
  tapePattern?:
    | 'solid'
    | 'checkered'
    | 'striped'
    | 'dotted'
    | 'grid'
    | 'chevron'
    | 'ribbon'
    | 'floral'
    | 'sheer';
  tapeTransparent?: boolean;
}

export interface FavoritePen {
  id: string;
  toolId: PenBoxToolId;
  color: string;
  widthMm: number;
  opacity: number;
}

export interface InkBoxPreferences {
  version: 1;
  dockEdge: PenBoxDockEdge;
  collapsedCorner: PenBoxCorner | null;
  activeToolId: PenBoxToolId;
  toolbarMinimized?: boolean;
  perTool: Record<PenBoxToolId, PerToolBrushSettings>;
  favorites: FavoritePen[];
}

export function createDefaultPerToolSettings(toolId: PenBoxToolId): PerToolBrushSettings {
  const baseColors = [...DEFAULT_PEN_COLORS];
  switch (toolId) {
    case 'fountain_pen':
      return { color: '#1e1e1e', colors: baseColors, widthMm: 0.6, presetsMm: [0.3, 0.6, 1.2], activePreset: 1, opacity: 100 };
    case 'ballpoint':
      return { color: '#3b4cca', colors: baseColors, widthMm: 0.5, presetsMm: [0.2, 0.5, 1.0], activePreset: 1, opacity: 96 };
    case 'calligraphy':
      return { color: '#1e1e1e', colors: baseColors, widthMm: 1.0, presetsMm: [0.6, 1.0, 1.8], activePreset: 1, opacity: 100 };
    case 'pencil_hb':
      return { color: '#475569', colors: baseColors, widthMm: 0.6, presetsMm: [0.3, 0.6, 1.2], activePreset: 1, opacity: 85 };
    case 'highlighter':
      return { color: '#facc15', colors: baseColors, widthMm: 1.8, presetsMm: [1.0, 1.8, 2.8], activePreset: 1, opacity: 60 };
    case 'tape':
      return {
        color: '#60a5fa',
        colors: baseColors,
        widthMm: 2.0,
        presetsMm: [1.0, 2.0, 3.0],
        activePreset: 1,
        opacity: 95,
        tapeDrawMode: 'rectangle',
        tapePattern: 'striped',
        tapeTransparent: false,
        autoShape: false,
      };
    case 'laser':
      return {
        color: '#ef4444',
        colors: ['#1e1e1e', '#ef4444', '#f97316', '#facc15', '#10b981', '#0ea5e9', '#6366f1', '#ec4899', '#a855f7', '#ffffff'],
        widthMm: 0.8,
        presetsMm: [0.8, 1.2, 1.6],
        activePreset: 0,
        opacity: 100,
      };
    case 'bucket':
      return { color: '#3b4cca', colors: baseColors, widthMm: 0.6, presetsMm: [0.2, 0.6, 1.0], activePreset: 1, opacity: 100 };
    default:
      return { color: '#1e1e1e', colors: baseColors, widthMm: 0.6, presetsMm: [0.2, 0.6, 1.0], activePreset: 1, opacity: 100 };
  }
}

export function createDefaultInkBoxPreferences(): InkBoxPreferences {
  const perTool = {} as Record<PenBoxToolId, PerToolBrushSettings>;
  for (const t of PEN_BOX_TOOLS) {
    perTool[t.id] = createDefaultPerToolSettings(t.id);
  }
  return {
    version: 1,
    dockEdge: 'bottom',
    collapsedCorner: null,
    activeToolId: 'fountain_pen',
    toolbarMinimized: false,
    perTool,
    favorites: [],
  };
}

function isValidHexOrColor(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= 32;
}

export function sanitizeInkBoxPreferences(raw: unknown): InkBoxPreferences {
  const fallback = createDefaultInkBoxPreferences();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<InkBoxPreferences>;
  const validEdges = new Set<PenBoxDockEdge>(['bottom', 'top', 'left', 'right']);
  const validCorners = new Set<PenBoxCorner>(['tl', 'tr', 'bl', 'br']);

  const dockEdge: PenBoxDockEdge =
    obj.dockEdge && validEdges.has(obj.dockEdge) ? obj.dockEdge : 'bottom';
  const collapsedCorner: PenBoxCorner | null =
    obj.collapsedCorner && validCorners.has(obj.collapsedCorner) ? obj.collapsedCorner : null;
  const activeToolId: PenBoxToolId =
    obj.activeToolId && PEN_BOX_TOOL_IDS.has(obj.activeToolId) ? obj.activeToolId : 'fountain_pen';

  const perTool = { ...fallback.perTool };
  if (obj.perTool && typeof obj.perTool === 'object') {
    for (const meta of PEN_BOX_TOOLS) {
      const entry = (obj.perTool as Record<string, Partial<PerToolBrushSettings> | undefined>)[meta.id];
      if (!entry || typeof entry !== 'object') continue;
      const def = fallback.perTool[meta.id];
      const colors =
        Array.isArray(entry.colors) && entry.colors.length === 10 && entry.colors.every(isValidHexOrColor)
          ? entry.colors.slice(0, 10)
          : def.colors;
      const presetsRaw = Array.isArray(entry.presetsMm) && entry.presetsMm.length === 3 ? entry.presetsMm : def.presetsMm;
      const presetsMm: [number, number, number] = [
        clampInkMm(Number(presetsRaw[0])),
        clampInkMm(Number(presetsRaw[1])),
        clampInkMm(Number(presetsRaw[2])),
      ];
      const activePreset: 0 | 1 | 2 =
        entry.activePreset === 0 || entry.activePreset === 1 || entry.activePreset === 2
          ? entry.activePreset
          : def.activePreset;
      const validTapePatterns = new Set([
        'solid',
        'checkered',
        'striped',
        'dotted',
        'grid',
        'chevron',
        'ribbon',
        'floral',
        'sheer',
      ]);
      perTool[meta.id] = {
        color: isValidHexOrColor(entry.color) ? entry.color : def.color,
        colors,
        widthMm: clampInkMm(Number(entry.widthMm ?? def.widthMm)),
        presetsMm,
        activePreset,
        opacity: Math.max(10, Math.min(100, Math.round(Number(entry.opacity ?? def.opacity) || def.opacity))),
        ...(entry.strokeStyle === 'solid' || entry.strokeStyle === 'dashed' || entry.strokeStyle === 'dotted'
          ? { strokeStyle: entry.strokeStyle }
          : {}),
        ...(typeof entry.autoShape === 'boolean' ? { autoShape: entry.autoShape } : {}),
        ...(Number.isFinite(Number(entry.pressurePct))
          ? { pressurePct: Math.max(0, Math.min(100, Math.round(Number(entry.pressurePct)))) }
          : {}),
        ...(Number.isFinite(Number(entry.inkFlowPct))
          ? { inkFlowPct: Math.max(10, Math.min(100, Math.round(Number(entry.inkFlowPct)))) }
          : {}),
        ...(Number.isFinite(Number(entry.stabilityPct))
          ? { stabilityPct: Math.max(0, Math.min(100, Math.round(Number(entry.stabilityPct)))) }
          : {}),
        ...(Number.isFinite(Number(entry.nibAngleDeg))
          ? { nibAngleDeg: Math.max(-90, Math.min(90, Math.round(Number(entry.nibAngleDeg)))) }
          : {}),
        ...(Number.isFinite(Number(entry.nibWidthPct))
          ? { nibWidthPct: Math.max(5, Math.min(100, Math.round(Number(entry.nibWidthPct)))) }
          : {}),
        ...(entry.pencilMode === 'pencil' || entry.pencilMode === 'rainbow'
          ? { pencilMode: entry.pencilMode }
          : {}),
        ...(entry.highlighterTip === 'flat' || entry.highlighterTip === 'round'
          ? { highlighterTip: entry.highlighterTip }
          : {}),
        ...(typeof entry.highlighterStraight === 'boolean'
          ? { highlighterStraight: entry.highlighterStraight }
          : {}),
        ...(entry.tapeDrawMode === 'rectangle' ||
        entry.tapeDrawMode === 'line' ||
        entry.tapeDrawMode === 'free'
          ? { tapeDrawMode: entry.tapeDrawMode }
          : def.tapeDrawMode
            ? { tapeDrawMode: def.tapeDrawMode }
            : {}),
        ...(entry.tapePattern && validTapePatterns.has(entry.tapePattern)
          ? { tapePattern: entry.tapePattern }
          : def.tapePattern
            ? { tapePattern: def.tapePattern }
            : {}),
        ...(typeof entry.tapeTransparent === 'boolean'
          ? { tapeTransparent: entry.tapeTransparent }
          : {}),
      };
    }
  }

  const favorites: FavoritePen[] = Array.isArray(obj.favorites)
    ? obj.favorites
        .filter((f): f is FavoritePen => {
          if (!f || typeof f !== 'object') return false;
          return (
            typeof f.id === 'string' &&
            Boolean(f.id) &&
            Boolean(f.toolId && PEN_BOX_TOOL_IDS.has(f.toolId)) &&
            isValidHexOrColor(f.color)
          );
        })
        .slice(0, MAX_FAVORITE_PENS)
        .map((f) => ({
          id: f.id,
          toolId: f.toolId,
          color: f.color,
          widthMm: clampInkMm(Number(f.widthMm)),
          opacity: Math.max(10, Math.min(100, Math.round(Number(f.opacity) || 100))),
        }))
    : [];

  return {
    version: 1,
    dockEdge,
    collapsedCorner,
    activeToolId,
    toolbarMinimized: Boolean(obj.toolbarMinimized),
    perTool,
    favorites,
  };
}

export function loadInkBoxPreferences(): InkBoxPreferences {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultInkBoxPreferences();
  }
  try {
    const raw = window.localStorage.getItem(INK_PREFS_STORAGE_KEY);
    if (!raw) return createDefaultInkBoxPreferences();
    return sanitizeInkBoxPreferences(JSON.parse(raw));
  } catch {
    return createDefaultInkBoxPreferences();
  }
}

export function saveInkBoxPreferences(prefs: InkBoxPreferences): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(INK_PREFS_STORAGE_KEY, JSON.stringify(sanitizeInkBoxPreferences(prefs)));
  } catch {
    // Ignore storage quota or private-mode restrictions for UI preferences
  }
}

export function addFavoritePen(
  favorites: FavoritePen[],
  candidate: Omit<FavoritePen, 'id'>
): { next: FavoritePen[]; added: boolean; limitReached: boolean } {
  const normalizedWidth = clampInkMm(candidate.widthMm);
  const normalizedOpacity = Math.max(10, Math.min(100, Math.round(candidate.opacity)));
  const colorLower = candidate.color.toLowerCase();
  const exists = favorites.some(
    (f) =>
      f.toolId === candidate.toolId &&
      f.color.toLowerCase() === colorLower &&
      Math.abs(f.widthMm - normalizedWidth) < 0.01 &&
      f.opacity === normalizedOpacity
  );
  if (exists) {
    return { next: favorites, added: false, limitReached: false };
  }
  if (favorites.length >= MAX_FAVORITE_PENS) {
    return { next: favorites, added: false, limitReached: true };
  }
  const fav: FavoritePen = {
    id: `fav_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    toolId: candidate.toolId,
    color: candidate.color,
    widthMm: normalizedWidth,
    opacity: normalizedOpacity,
  };
  return { next: [...favorites, fav], added: true, limitReached: false };
}

export function removeFavoritePen(favorites: FavoritePen[], id: string): FavoritePen[] {
  return favorites.filter((f) => f.id !== id);
}

/**
 * Determine snap target from a drop point inside a container of size (width x height).
 * Dropping near a corner collapses the pen box into that corner pill;
 * dropping anywhere else expands it centered along the closest edge.
 */
export function resolvePenBoxDropTarget(
  x: number,
  y: number,
  width: number,
  height: number
): { dockEdge: PenBoxDockEdge; collapsedCorner: PenBoxCorner | null } {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const nx = Math.max(0, Math.min(1, x / w));
  const ny = Math.max(0, Math.min(1, y / h));

  const cornerX = 0.22;
  const cornerY = 0.24;
  if (nx <= cornerX && ny <= cornerY) return { dockEdge: 'top', collapsedCorner: 'tl' };
  if (nx >= 1 - cornerX && ny <= cornerY) return { dockEdge: 'top', collapsedCorner: 'tr' };
  if (nx <= cornerX && ny >= 1 - cornerY) return { dockEdge: 'bottom', collapsedCorner: 'bl' };
  if (nx >= 1 - cornerX && ny >= 1 - cornerY) return { dockEdge: 'bottom', collapsedCorner: 'br' };

  const dTop = ny;
  const dBottom = 1 - ny;
  const dLeft = nx;
  const dRight = 1 - nx;
  const minDist = Math.min(dTop, dBottom, dLeft, dRight);

  if (minDist === dBottom) return { dockEdge: 'bottom', collapsedCorner: null };
  if (minDist === dTop) return { dockEdge: 'top', collapsedCorner: null };
  if (minDist === dLeft) return { dockEdge: 'left', collapsedCorner: null };
  return { dockEdge: 'right', collapsedCorner: null };
}

export function getNearestEdgeForCorner(corner: PenBoxCorner): PenBoxDockEdge {
  if (corner === 'tl' || corner === 'tr') return 'top';
  return 'bottom';
}

export function getPenBoxToolMeta(toolId: PenBoxToolId): PenBoxToolMeta {
  return PEN_BOX_TOOLS.find((t) => t.id === toolId) ?? PEN_BOX_TOOLS[0];
}
