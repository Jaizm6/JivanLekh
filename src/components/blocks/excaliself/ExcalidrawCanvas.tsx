import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import rough from 'roughjs';
import type { Options as RoughOptions } from 'roughjs/bin/core';
import {
  Activity,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  BookOpen,
  Cable,
  Calculator,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  Clipboard,
  Copy,
  Crop,
  Diamond,
  Download,
  Droplet,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  Frame,
  GitBranch,
  GitFork,
  Grid,
  Group,
  Hand,
  Hexagon,
  Highlighter,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Minus,
  MoreHorizontal,
  MoveHorizontal,
  PaintBucket,
  Paintbrush,
  Palette,
  PenTool,
  Pencil,
  PieChart,
  Pipette,
  Play,
  Plus,
  Redo2,
  RotateCw,
  Ruler,
  Scissors,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Spline,
  Square,
  Star,
  Sticker,
  StickyNote,
  Table2,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Ungroup,
  Unlock,
  Upload,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  computePreviewBoxFit,
  InlineFloatingControls,
  InlineFloatingTitle,
  isDefaultDrawTitle,
  PREVIEW_TOP_RESERVE_PX,
} from '../InlineBlockChrome';
import { DecodedImageCache } from '../../../lib/imageMemoryBudget';
import {
  DEFAULT_CHART_DATA,
  EXCALI_BG_COLORS,
  EXCALI_CANVAS_BGS,
  EXCALI_COMBINED_COLORS,
  EXCALI_STROKE_COLORS,
  EXCALI_TEMPLATES,
  NETWORK_CABLE_META,
  NETWORK_DEVICE_META,
  type ExcaliArrowhead,
  type ExcaliBlendMode,
  type ExcaliBoardWorkspaceRef,
  type ExcaliBrushKind,
  type ExcaliCableKind,
  type ExcaliChartKind,
  type ExcaliElement,
  type ExcaliFillStyle,
  type ExcaliFontFamily,
  type ExcaliImageCrop,
  type ExcaliInputMode,
  type ExcaliLayerId,
  type ExcaliLayerMeta,
  type ExcaliNetworkDeviceKind,
  type ExcaliPageMeta,
  type ExcaliPageMode,
  type ExcaliPageSize,
  type ExcaliPaperKind,
  type ExcaliPoint,
  type ExcaliScene,
  type ExcaliStabilizerLevel,
  type ExcaliStrokeStyle,
  type ExcaliSymmetryMode,
  type ExcaliTool,
  convertMermaidToExcaliElements,
  createChartStarterElement,
  createMindMapStarterElements,
  createNetworkDeviceElement,
  createNetworkLabStarterElements,
  exportToOfficialExcalidrawJson,
  hasVisibleExcaliContent,
  importOfficialExcalidrawJson,
  makeExcaliId,
  makeSeed,
  resolveSceneLayers,
} from './types';
import { CustomColorCodeButton } from '../../ui/CustomColorCodeButton';
import { FloatingPortalMenu } from '../../ui/FloatingPortalMenu';
import { SimpleFlowchartBuilder } from '../SimpleFlowchartBuilder';
import { CanvasPreviewLock } from '../CanvasPreviewLock';
import {
  DEFAULT_TABLE_ROWS,
  evaluateSheetFormula,
  type TableSheetMeta,
} from '../tableSheetEngine';
import { CANVAS_STICKERS, drawStickerElement, findStickerSpec } from './stickerPack';
import {
  deleteAttachmentData,
  getAttachmentData,
  getCachedAttachmentData,
  putAttachmentData,
  subscribeAttachmentLoad,
} from '../../../lib/attachmentStore';

const LazyTableSheetBlock = React.lazy(() =>
  import('../TableSheetBlock').then((m) => ({ default: m.TableSheetBlock }))
);
import {
  drawCardElement,
  drawChartElement,
  drawFreedrawBrush,
  drawMindMapNodeElement,
  drawMultilineText,
  drawNetworkNodeElement,
  drawNoteCardElement,
  drawPacketTracerLinkDecorations,
  drawPaperPattern,
  drawStickyElement,
  drawTableElement,
  get3DShapeSvgData,
  getCloudSvgPath,
  getCylinderSvgPaths,
  getDocumentSvgPath,
  getFontCss,
  getGraphAxesSvgPaths,
  getPolygonPointsForShape,
  getWavyLineSvgPath,
  measureMultilineText,
  resolveDisplayColor,
  resolveElementImageSrc,
  rotatePointAround,
} from './renderers';
import {
  RULER_PRESETS,
  beginRulerStroke,
  hitTestRulerBody,
  hitTestRulerResizeHandle,
  hitTestRulerRotateHandle,
  isRotatableRuler,
  isScalableRuler,
  snapPointToRuler,
  snapPointWithRulerLock,
  type RulerStrokeLock,
  type RulerToolKind,
} from './rulerMath';
import { RulerOverlaySvg, RulerVisualIcon } from './RulerOverlaySvg';
import { RulerQuickMenu } from './RulerQuickMenu';
import { FloatingTextBar } from './FloatingTextBar';
import { ToolCursorIcon } from './ToolCursorIcon';
import {
  buildFreeSelectHoleElement,
  computePolygonBounds,
  extractPixelCutoutFromImageData,
  pointInPoly,
  scanlineFloodFill,
  splitFreedrawByPolygon,
} from './freeSelectMath';
import {
  COMPRESSION_PRESETS,
  buildCanvasPreviewDataUrl,
  estimateDataUrlBytes,
  INLINE_BASE64_LIMIT_BYTES,
  optimizeImageDataUrl,
  optimizeImageFile,
  simplifyStrokePointsRDP,
  type CompressionPreset,
} from '../../../lib/imageOptimizer';
import { formatNoteBytes } from '../../../lib/noteSize';
import { recognizeDrawnShape } from './shapeRecognition';
import {
  BrushStrokeVisualSvg,
  PaintToolIcon,
  PhotoshopColorToolIcon,
  SelectionToolIcon,
  ShapeVariantPreviewSvg,
  SymmetryToolIcon,
  type ShapeVariantRoughness,
} from './StudioIcons';
import {
  computeDrawSmartAlign,
  computeMoveSmartAlign,
  computeResizeSmartAlign,
  drawSmartAlignOverlays,
  type SmartAlignOverlay,
} from './smartAlign';
import {
  EXTENDED_PAPER_OPTIONS,
  PAGE_SIZE_PX,
  clampInkMm,
  computeEffectiveCanvasDpr,
  computeMinimapGeometry,
  computePinchTransform,
  drawPagedPaperFrame,
  mmToCanvasPx,
  sanitizeExcaliPoint,
  shouldRejectPalmTouch,
  type PinchSnapshot,
} from './inkEngine';
import { FloatingPenBox } from './FloatingPenBox';
import {
  getNearestEdgeForCorner,
  getPenBoxToolMeta,
  isPenBoxTool,
  loadInkBoxPreferences,
  saveInkBoxPreferences,
  type InkBoxPreferences,
  type PenBoxToolId,
  type PerToolBrushSettings,
} from './penBoxConfig';
import { attachDrawerBackButtonListener } from '../../../hooks/useDrawerSwipe';
import { isPerfLiteActive } from '../../../utils/motion';
import { computeCidrInfo } from '../network/simulator';

export interface UnifiedLinkableNote {
  id: string;
  title: string;
  body?: string;
  content?: string;
}

interface Props {
  scene: ExcaliScene;
  readOnly?: boolean;
  onRequestUnlockEdit?: () => void;
  onChangeScene: (next: ExcaliScene) => void;
  /** Optional legacy action in More menu (e.g. import legacy spatial cards into unified canvas) */
  onImportFromSpatial?: () => void;
  /** Workspace notes available to embed as Live Note Cards right on the canvas */
  availableNotes?: UnifiedLinkableNote[];
  /** Workspace boards index for cross-board search & quick switcher */
  workspaceBoards?: ExcaliBoardWorkspaceRef[];
  onOpenWorkspaceNote?: (noteId: string) => void;
  /** INK-1: Launch directly in full-screen (e.g. from New Ink / Draw Note). */
  defaultFullscreen?: boolean;
  onExitFullscreen?: () => void;
  /** Performance Lite mode caps canvas DPR to 1.5 for smoother rendering on low-end devices. */
  perfLite?: boolean;
  /** INK-4: Register large canvas image files as workspace attachments so sync and backup include them. */
  onSaveAttachment?: (att: {
    id: string;
    filename: string;
    mimeType: string;
    size: number;
    dataUrl: string;
  }) => void;
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface LaserPoint {
  x: number;
  y: number;
  t: number;
}

interface BoundsBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  w: number;
  h: number;
}

const BINDABLE_TYPES = new Set([
  'rectangle',
  'diamond',
  'ellipse',
  'triangle',
  'right_triangle',
  'pentagon',
  'hexagon',
  'octagon',
  'star',
  'cross_plus',
  'parallelogram',
  'cylinder',
  'cloud',
  'document_box',
  'callout_bubble',
  'graph_axes',
  'cube_3d',
  'sphere_3d',
  'cone_3d',
  'pyramid_3d',
  'sticky',
  'card',
  'note_card',
  'mindmap_node',
  'chart',
  'network_node',
  'table',
  'sticker',
]);

const SELECT_TOOLS = new Set<ExcaliTool>(['select', 'select_lasso', 'free_select', 'select_wand']);

const BRUSH_TOOLS = new Set<ExcaliTool>([
  'freedraw',
  'pen_fine',
  'fountain_pen',
  'ballpoint',
  'brush_pen',
  'pencil_hb',
  'pencil_2b',
  'pencil_6b',
  'calligraphy',
  'marker',
  'dry_brush',
  'airbrush',
  'spray_can',
  'spatter_brush',
  'charcoal',
  'watercolor',
  'oil_paint',
  'palette_knife',
  'crayon',
  'neon_glow',
  'pixel_brush',
  'smudge_blend',
  'ink_splatter',
  'highlighter',
  'stipple',
  'tape',
]);

const PAINT_TOOLS = new Set<ExcaliTool>([
  ...BRUSH_TOOLS,
  'laser',
]);

const STUDY_TAPE_COLORS = [
  '#f59e0b',
  '#10b981',
  '#0ea5e9',
  '#f43f5e',
  '#8b5cf6',
  '#f97316',
  '#14b8a6',
  '#334155',
  '#1e1e1e',
];

const SHAPE_TOOLS = new Set<ExcaliTool>([
  'rectangle',
  'rounded_rect',
  'diamond',
  'ellipse',
  'triangle',
  'right_triangle',
  'pentagon',
  'hexagon',
  'octagon',
  'star',
  'cross_plus',
  'parallelogram',
  'cylinder',
  'cloud',
  'document_box',
  'callout_bubble',
  'curve',
  's_curve',
  'step_line',
  'wavy_line',
  'arrow',
  'double_arrow',
  'line',
  'graph_axes',
  'cube_3d',
  'sphere_3d',
  'cone_3d',
  'pyramid_3d',
  'hemisphere_top',
  'hemisphere_bottom',
  'stacked_ovals',
  'text',
  'frame',
  'image',
]);

const POLYGON_SHAPE_SET = new Set([
  'triangle',
  'right_triangle',
  'pentagon',
  'hexagon',
  'octagon',
  'star',
  'cross_plus',
  'parallelogram',
  'callout_bubble',
]);

function isConnectorOrPathType(t: ExcaliElement['type']): boolean {
  return (
    t === 'arrow' ||
    t === 'line' ||
    t === 'curve' ||
    t === 's_curve' ||
    t === 'step_line' ||
    t === 'wavy_line' ||
    t === 'freedraw'
  );
}

function toolToBrushKind(t: ExcaliTool): ExcaliBrushKind {
  if (t === 'freedraw') return 'pen';
  return t as ExcaliBrushKind;
}

function getElementBounds(el: ExcaliElement): BoundsBox {
  if (isConnectorOrPathType(el.type) && el.points && el.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of el.points) {
      const px = el.x + p.x;
      const py = el.y + p.y;
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    if (el.type === 'curve' && el.points.length === 2) {
      const [p0, p1] = el.points;
      const midX = el.x + (p0.x + p1.x) / 2;
      const midY = el.y + (p0.y + p1.y) / 2;
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const ctrlX = midX - dy * 0.25;
      const ctrlY = midY + dx * 0.25;
      minX = Math.min(minX, ctrlX);
      maxX = Math.max(maxX, ctrlX);
      minY = Math.min(minY, ctrlY);
      maxY = Math.max(maxY, ctrlY);
    }
    const w = Math.max(8, maxX - minX);
    const h = Math.max(8, maxY - minY);
    return { minX, minY, maxX: minX + w, maxY: minY + h, w, h };
  }
  const x1 = Math.min(el.x, el.x + el.width);
  const y1 = Math.min(el.y, el.y + el.height);
  const x2 = Math.max(el.x, el.x + el.width);
  const y2 = Math.max(el.y, el.y + el.height);
  const w = Math.max(8, x2 - x1);
  const h = Math.max(8, y2 - y1);
  return { minX: x1, minY: y1, maxX: x1 + w, maxY: y1 + h, w, h };
}

function getEffectiveRulerDrawPadding(
  kind: string | undefined,
  strokeWidth: number
): number {
  if (kind === 'frame') return 0.75;
  if (kind === 'highlighter') return Math.max(12, strokeWidth * 4) / 2;
  if (kind === 'tape') return Math.max(8, Math.min(64, Math.round(strokeWidth * 2.95))) / 2;
  return Math.max(0.75, strokeWidth / 2);
}

function getUnionBounds(els: ExcaliElement[]): BoundsBox | null {
  if (els.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of els) {
    const b = getElementBounds(el);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    w: Math.max(12, maxX - minX),
    h: Math.max(12, maxY - minY),
  };
}

function resizeElementFromOrig(
  orig: ExcaliElement,
  nextBox: { x: number; y: number; width: number; height: number },
  handle: ResizeHandle,
  snapFn: (v: number) => number
): ExcaliElement {
  const ob = getElementBounds(orig);
  const nw = Math.max(12, Math.round(nextBox.width));
  const nh = Math.max(12, Math.round(nextBox.height));
  const nx = snapFn(nextBox.x);
  const ny = snapFn(nextBox.y);

  if (isConnectorOrPathType(orig.type) && orig.points && orig.points.length > 0) {
    const scaledPts = orig.points.map((p) => {
      const fx = ob.w > 0 ? (orig.x + p.x - ob.minX) / ob.w : 0;
      const fy = ob.h > 0 ? (orig.y + p.y - ob.minY) / ob.h : 0;
      return {
        x: fx * nw,
        y: fy * nh,
      };
    });
    const last = scaledPts[scaledPts.length - 1];
    return {
      ...orig,
      x: nx,
      y: ny,
      width: orig.type === 'freedraw' ? nw : last.x - scaledPts[0].x,
      height: orig.type === 'freedraw' ? nh : last.y - scaledPts[0].y,
      points: scaledPts,
    };
  }

  let nextFontSize = orig.fontSize;
  if (orig.type === 'text' && ['nw', 'ne', 'se', 'sw'].includes(handle)) {
    const ratio = nh / Math.max(12, ob.h);
    nextFontSize = Math.max(10, Math.min(96, Math.round((orig.fontSize || 16) * ratio)));
  }

  return {
    ...orig,
    x: nx,
    y: ny,
    width: nw,
    height: nh,
    ...(nextFontSize !== undefined ? { fontSize: nextFontSize } : {}),
  };
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function isPointInPolygon(px: number, py: number, poly: ExcaliPoint[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function hitTestElement(el: ExcaliElement, rawWx: number, rawWy: number, pad = 10): boolean {
  if (el.brushKind === 'eraser_paint') return false;
  let wx = rawWx;
  let wy = rawWy;
  if (el.angle) {
    const eb = getElementBounds(el);
    const rotated = rotatePointAround(
      rawWx,
      rawWy,
      (eb.minX + eb.maxX) / 2,
      (eb.minY + eb.maxY) / 2,
      -el.angle
    );
    wx = rotated.x;
    wy = rotated.y;
  }
  if (isConnectorOrPathType(el.type)) {
    if (el.brushKind === 'tape' && el.tapeDrawMode === 'rectangle' && el.width >= 6 && el.height >= 6) {
      return (
        wx >= el.x - pad &&
        wx <= el.x + el.width + pad &&
        wy >= el.y - pad &&
        wy <= el.y + el.height + pad
      );
    }
    const pts = el.points || [
      { x: 0, y: 0 },
      { x: el.width, y: el.height },
    ];
    const extraW =
      el.brushKind === 'tape' ||
      el.brushKind === 'highlighter' ||
      el.brushKind === 'watercolor' ||
      el.brushKind === 'marker'
        ? Math.max(12, el.strokeWidth * 2.5)
        : Math.max(4, el.strokeWidth);
    if (pts.length === 1) {
      return Math.hypot(wx - (el.x + pts[0].x), wy - (el.y + pts[0].y)) <= pad + extraW;
    }
    if (el.type === 'curve' && pts.length === 2) {
      const x1 = el.x + pts[0].x;
      const y1 = el.y + pts[0].y;
      const x2 = el.x + pts[1].x;
      const y2 = el.y + pts[1].y;
      const ctrlX = (x1 + x2) / 2 - (y2 - y1) * 0.25;
      const ctrlY = (y1 + y2) / 2 + (x2 - x1) * 0.25;
      return (
        distToSegment(wx, wy, x1, y1, ctrlX, ctrlY) <= pad + extraW ||
        distToSegment(wx, wy, ctrlX, ctrlY, x2, y2) <= pad + extraW
      );
    }
    if (el.type === 'step_line' && pts.length >= 2) {
      const x1 = el.x + pts[0].x;
      const y1 = el.y + pts[0].y;
      const x2 = el.x + pts[pts.length - 1].x;
      const y2 = el.y + pts[pts.length - 1].y;
      const mx = (x1 + x2) / 2;
      return (
        distToSegment(wx, wy, x1, y1, mx, y1) <= pad + extraW ||
        distToSegment(wx, wy, mx, y1, mx, y2) <= pad + extraW ||
        distToSegment(wx, wy, mx, y2, x2, y2) <= pad + extraW
      );
    }
    if (el.type === 's_curve' && pts.length >= 2) {
      const x1 = el.x + pts[0].x;
      const y1 = el.y + pts[0].y;
      const x2 = el.x + pts[pts.length - 1].x;
      const y2 = el.y + pts[pts.length - 1].y;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      return (
        distToSegment(wx, wy, x1, y1, mx, my) <= pad + extraW + 8 ||
        distToSegment(wx, wy, mx, my, x2, y2) <= pad + extraW + 8
      );
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const d = distToSegment(
        wx,
        wy,
        el.x + pts[i].x,
        el.y + pts[i].y,
        el.x + pts[i + 1].x,
        el.y + pts[i + 1].y
      );
      if (d <= pad + extraW) return true;
    }
    return false;
  }

  const b = getElementBounds(el);
  if (el.type === 'frame') {
    const inHeader =
      wx >= b.minX && wx <= b.minX + 180 && wy >= b.minY - 28 && wy <= b.minY + 14;
    const nearEdge =
      wx >= b.minX - pad &&
      wx <= b.maxX + pad &&
      wy >= b.minY - pad &&
      wy <= b.maxY + pad &&
      !(wx > b.minX + pad && wx < b.maxX - pad && wy > b.minY + pad && wy < b.maxY - pad);
    return inHeader || nearEdge;
  }

  if (el.type === 'ellipse') {
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const rx = Math.max(8, b.w / 2 + pad);
    const ry = Math.max(8, b.h / 2 + pad);
    return ((wx - cx) * (wx - cx)) / (rx * rx) + ((wy - cy) * (wy - cy)) / (ry * ry) <= 1;
  }

  if (el.type === 'diamond') {
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const rx = Math.max(8, b.w / 2 + pad);
    const ry = Math.max(8, b.h / 2 + pad);
    return Math.abs(wx - cx) / rx + Math.abs(wy - cy) / ry <= 1;
  }

  return wx >= b.minX - pad && wx <= b.maxX + pad && wy >= b.minY - pad && wy <= b.maxY + pad;
}

function sortElementsForPaintOrder(
  els: ExcaliElement[],
  layerOrderMap?: Map<ExcaliLayerId, number>
): ExcaliElement[] {
  const indexMap = new Map(els.map((el, idx) => [el.id, idx]));
  const getRank = (lid: ExcaliLayerId | undefined): number => {
    const key = lid ?? 2;
    if (layerOrderMap && layerOrderMap.has(key)) return layerOrderMap.get(key)!;
    return typeof key === 'number' ? key - 1 : 99;
  };
  return [...els].sort((a, b) => {
    const la = getRank(a.layerId);
    const lb = getRank(b.layerId);
    if (la !== lb) return la - lb;
    const ia = indexMap.get(a.id) ?? 0;
    const ib = indexMap.get(b.id) ?? 0;
    if ((a.type === 'frame') !== (b.type === 'frame')) {
      return a.type === 'frame' ? -1 : 1;
    }
    if (a.brushKind === 'eraser_paint' || b.brushKind === 'eraser_paint') {
      return ia - ib;
    }
    return ia - ib;
  });
}

function getResizeHandles(b: {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}): { id: ResizeHandle; x: number; y: number }[] {
  const mx = (b.minX + b.maxX) / 2;
  const my = (b.minY + b.maxY) / 2;
  return [
    { id: 'nw', x: b.minX, y: b.minY },
    { id: 'n', x: mx, y: b.minY },
    { id: 'ne', x: b.maxX, y: b.minY },
    { id: 'e', x: b.maxX, y: my },
    { id: 'se', x: b.maxX, y: b.maxY },
    { id: 's', x: mx, y: b.maxY },
    { id: 'sw', x: b.minX, y: b.maxY },
    { id: 'w', x: b.minX, y: my },
  ];
}

function drawArrowheadCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  kind: ExcaliArrowhead,
  color: string,
  strokeWidth: number
) {
  if (!kind || kind === 'none') return;
  const size = Math.max(10, strokeWidth * 5);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(-size, -size * 0.48);
    ctx.lineTo(0, 0);
    ctx.lineTo(-size, size * 0.48);
    ctx.stroke();
  } else if (kind === 'triangle') {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size, -size * 0.46);
    ctx.lineTo(-size, size * 0.46);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'dot') {
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(4, strokeWidth * 2), 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'bar') {
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.55);
    ctx.lineTo(0, size * 0.55);
    ctx.stroke();
  }
  ctx.restore();
}

function buildRoughOptions(el: ExcaliElement, isDarkBoard: boolean): RoughOptions {
  const stroke = resolveDisplayColor(el.strokeColor, isDarkBoard);
  const fill =
    el.backgroundColor && el.backgroundColor !== 'transparent'
      ? el.backgroundColor
      : undefined;
  const strokeLineDash =
    el.strokeStyle === 'dashed'
      ? [8, 6]
      : el.strokeStyle === 'dotted'
        ? [2, 5]
        : undefined;
  return {
    seed: el.seed || 1,
    roughness: el.roughness === 0 ? 0 : el.roughness === 2 ? 2.4 : 1.15,
    bowing: el.roughness === 0 ? 0 : el.roughness === 2 ? 2.2 : 1.0,
    stroke,
    strokeWidth: el.strokeWidth,
    strokeLineDash,
    fill,
    fillStyle: el.fillStyle,
    hachureGap: Math.max(5, 8 - el.strokeWidth * 0.5),
    fillWeight: Math.max(0.8, el.strokeWidth * 0.55),
  };
}

function roundedRectSvgPath(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  const x0 = Math.min(x, x + w);
  const y0 = Math.min(y, y + h);
  const ww = Math.abs(w);
  const hh = Math.abs(h);
  return `M ${x0 + rr} ${y0} L ${x0 + ww - rr} ${y0} Q ${x0 + ww} ${y0} ${x0 + ww} ${y0 + rr} L ${x0 + ww} ${y0 + hh - rr} Q ${x0 + ww} ${y0 + hh} ${x0 + ww - rr} ${y0 + hh} L ${x0 + rr} ${y0 + hh} Q ${x0} ${y0 + hh} ${x0} ${y0 + hh - rr} L ${x0} ${y0 + rr} Q ${x0} ${y0} ${x0 + rr} ${y0} Z`;
}

function getShapeEdgeAnchor(
  shape: ExcaliElement,
  targetX: number,
  targetY: number
): { x: number; y: number } {
  const b = getElementBounds(shape);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const dx = targetX - cx;
  const dy = targetY - cy;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return { x: b.maxX, y: cy };
  const hw = Math.max(8, b.w / 2);
  const hh = Math.max(8, b.h / 2);
  const scale = 1 / Math.max(Math.abs(dx) / hw, Math.abs(dy) / hh);
  return { x: cx + dx * scale, y: cy + dy * scale };
}

function buildSymmetryMirrors(
  el: ExcaliElement,
  mode: ExcaliSymmetryMode,
  cx: number,
  cy: number
): ExcaliElement[] {
  if (mode === 'off' || !el.points || el.points.length === 0) return [];
  const absPts = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));

  const makeFromAbs = (ptsAbs: ExcaliPoint[], seedOff: number): ExcaliElement => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of ptsAbs) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return {
      ...el,
      id: makeExcaliId(),
      x: minX,
      y: minY,
      width: Math.max(4, maxX - minX),
      height: Math.max(4, maxY - minY),
      seed: (el.seed || 100) + seedOff,
      points: ptsAbs.map((p) => ({ x: p.x - minX, y: p.y - minY })),
    };
  };

  const out: ExcaliElement[] = [];
  if (mode === 'horizontal' || mode === 'quad') {
    out.push(
      makeFromAbs(
        absPts.map((p) => ({ x: 2 * cx - p.x, y: p.y })),
        11
      )
    );
  }
  if (mode === 'vertical' || mode === 'quad') {
    out.push(
      makeFromAbs(
        absPts.map((p) => ({ x: p.x, y: 2 * cy - p.y })),
        22
      )
    );
  }
  if (mode === 'quad') {
    out.push(
      makeFromAbs(
        absPts.map((p) => ({ x: 2 * cx - p.x, y: 2 * cy - p.y })),
        33
      )
    );
  }
  if (mode === 'mandala6' || mode === 'mandala8' || mode === 'mandala12') {
    const n = mode === 'mandala6' ? 6 : mode === 'mandala8' ? 8 : 12;
    for (let k = 1; k < n; k++) {
      const ang = (k * Math.PI * 2) / n;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      out.push(
        makeFromAbs(
          absPts.map((p) => {
            const dx = p.x - cx;
            const dy = p.y - cy;
            return { x: cx + dx * cosA - dy * sinA, y: cy + dx * sinA + dy * cosA };
          }),
          k * 17
        )
      );
    }
  }
  return out;
}

interface ExcaliHistorySnapshot {
  elements: ExcaliElement[];
  viewBackgroundColor: string;
  viewBgImage?: string;
  viewBgOpacity?: number;
  showGrid: boolean;
  snapToGrid: boolean;
  paperPattern?: ExcaliPaperKind;
  symmetryMode?: ExcaliSymmetryMode;
  activeLayer?: ExcaliLayerId;
  hiddenLayers?: ExcaliLayerId[];
  layers?: ExcaliLayerMeta[];
}

function snapshotFromScene(s: ExcaliScene): ExcaliHistorySnapshot {
  return {
    elements: s.elements,
    viewBackgroundColor: s.viewBackgroundColor,
    viewBgImage: s.viewBgImage,
    viewBgOpacity: s.viewBgOpacity,
    showGrid: s.showGrid,
    snapToGrid: s.snapToGrid,
    paperPattern: s.paperPattern,
    symmetryMode: s.symmetryMode,
    activeLayer: s.activeLayer,
    hiddenLayers: s.hiddenLayers,
    layers: s.layers ? s.layers.map((l) => ({ ...l })) : undefined,
  };
}

function applySnapshotToScene(
  s: ExcaliScene,
  snap: ExcaliHistorySnapshot
): ExcaliScene {
  return {
    ...s,
    elements: snap.elements,
    viewBackgroundColor: snap.viewBackgroundColor,
    viewBgImage: snap.viewBgImage,
    viewBgOpacity: snap.viewBgOpacity,
    showGrid: snap.showGrid,
    snapToGrid: snap.snapToGrid,
    paperPattern: snap.paperPattern,
    symmetryMode: snap.symmetryMode,
    activeLayer: snap.activeLayer,
    hiddenLayers: snap.hiddenLayers,
    layers: snap.layers,
  };
}

type DockMenuKind =
  | null
  | 'selection'
  | 'shapes'
  | 'paint'
  | 'eraser'
  | 'symmetry'
  | 'layers'
  | 'insert'
  | 'insert_note'
  | 'insert_mermaid'
  | 'insert_chart'
  | 'insert_network'
  | 'insert_sticker'
  | 'color'
  | 'style'
  | 'more'
  | 'templates'
  | 'boards'
  | 'ruler';

const MERMAID_PRESETS: Array<{ label: string; dsl: string }> = [
  {
    label: 'Pipeline',
    dsl: 'graph LR\n  Input[Source Data] --> Parse[Transform]\n  Parse --> Store((Database))',
  },
  {
    label: 'Decision',
    dsl: 'graph LR\n  Start((Start)) --> Check{Valid?}\n  Check -->|Yes| Ship[Deploy]\n  Check -->|No| Fix[Fix Bug]',
  },
  {
    label: 'API Flow',
    dsl: 'graph TD\n  Client[Web App] --> GW{API Gateway}\n  GW -->|Auth OK| Svc[Service]\n  Svc --> DB((Postgres))',
  },
];

type PaintBrushCategory = 'pens' | 'pencils' | 'brushes' | 'fx';

const PAINT_BRUSH_META: Array<{
  id: ExcaliTool;
  label: string;
  tag?: string;
  cat: PaintBrushCategory;
}> = [
  // Pens & Inks
  { id: 'freedraw', label: 'Round Pen', tag: 'Ink', cat: 'pens' },
  { id: 'pen_fine', label: 'Fineliner', tag: '0.3', cat: 'pens' },
  { id: 'fountain_pen', label: 'Fountain Pen', tag: 'PS', cat: 'pens' },
  { id: 'ballpoint', label: 'Ballpoint', tag: 'BIC', cat: 'pens' },
  { id: 'brush_pen', label: 'Brush Pen', tag: 'Sumi', cat: 'pens' },
  { id: 'calligraphy', label: 'Calligraphy', cat: 'pens' },
  // Pencils & Sketch
  { id: 'pencil_hb', label: 'HB Draft', tag: 'Hard', cat: 'pencils' },
  { id: 'pencil_2b', label: '2B Graphite', tag: 'PS', cat: 'pencils' },
  { id: 'pencil_6b', label: '6B Shading', tag: 'Soft', cat: 'pencils' },
  { id: 'charcoal', label: 'Charcoal', cat: 'pencils' },
  { id: 'crayon', label: 'Wax Crayon', tag: 'Paint', cat: 'pencils' },
  // Brushes & Paint
  { id: 'marker', label: 'Chisel Marker', tag: 'PS', cat: 'brushes' },
  { id: 'dry_brush', label: 'Dry Bristle', tag: 'PS', cat: 'brushes' },
  { id: 'watercolor', label: 'Watercolor', tag: 'Krita', cat: 'brushes' },
  { id: 'oil_paint', label: 'Oil Impasto', tag: 'Krita', cat: 'brushes' },
  { id: 'palette_knife', label: 'Palette Knife', tag: 'PS', cat: 'brushes' },
  { id: 'airbrush', label: 'Airbrush', tag: 'PS', cat: 'brushes' },
  { id: 'spray_can', label: 'Spray Can', tag: 'Paint', cat: 'brushes' },
  { id: 'spatter_brush', label: 'Spatter', tag: 'PS', cat: 'brushes' },
  // FX & Study
  { id: 'neon_glow', label: 'Neon Glow', tag: 'PS', cat: 'fx' },
  { id: 'pixel_brush', label: '1-Bit Pixel', tag: 'PS', cat: 'fx' },
  { id: 'smudge_blend', label: 'Smudge Stump', cat: 'fx' },
  { id: 'ink_splatter', label: 'Ink Splatter', cat: 'fx' },
  { id: 'highlighter', label: 'Highlighter', cat: 'fx' },
  { id: 'stipple', label: 'Stipple Dots', cat: 'fx' },
  { id: 'tape', label: 'Study Tape', tag: 'Mask', cat: 'fx' },
];

const PAINT_CATEGORY_LABELS: Array<{ id: PaintBrushCategory; title: string }> = [
  { id: 'pens', title: 'Pens & Ink' },
  { id: 'pencils', title: 'Pencils & Sketch' },
  { id: 'brushes', title: 'Paint & Brushes' },
  { id: 'fx', title: 'FX & Study' },
];

// Default draw titles and isDefaultDrawTitle() are shared from ../InlineBlockChrome
// (includes both "Paint & Sketch" and "Sketch & Paint" word orders).

export function ExcalidrawCanvas({
  scene,
  readOnly = false,
  onRequestUnlockEdit,
  onChangeScene,
  onImportFromSpatial,
  availableNotes = [],
  workspaceBoards = [],
  onOpenWorkspaceNote,
  defaultFullscreen = false,
  onExitFullscreen,
  perfLite = false,
  onSaveAttachment,
}: Props) {
  const [localUnlock, setLocalUnlock] = useState(false);
  const effectiveReadOnly = readOnly && !localUnlock;

  const [tool, setTool] = useState<ExcaliTool>('select');
  const [selectMode, setSelectMode] = useState<'select' | 'select_lasso' | 'free_select' | 'select_wand'>('select');
  const [lockTool, setLockTool] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [fullscreen, setFullscreen] = useState(Boolean(defaultFullscreen));
  const [zenMode, setZenMode] = useState(false);
  const inlineZen = Boolean(scene.inlineZen);
  const [stabilizer, setStabilizer] = useState<ExcaliStabilizerLevel>('basic');

  // Unified compact dropdown state
  const [openMenu, setOpenMenu] = useState<DockMenuKind>(null);
  const [penBoxPrefs, setPenBoxPrefs] = useState<InkBoxPreferences>(() => loadInkBoxPreferences());
  const [penBoxPopoverOpen, setPenBoxPopoverOpen] = useState(false);
  const [mermaidDraft, setMermaidDraft] = useState(MERMAID_PRESETS[1].dsl);
  const [boardSearch, setBoardSearch] = useState('');
  const [noteSearch, setNoteSearch] = useState('');

  // Eraser dedicated controls (MS Paint partial eraser vs Whole Item, pressure size, PX size, Clear All)
  const [eraseMode, setEraseMode] = useState<'paint' | 'object'>('paint');
  const [eraserSize, setEraserSize] = useState(24);
  const [eraserSizeDraft, setEraserSizeDraft] = useState('24');
  const [eraserPressure, setEraserPressure] = useState(true);
  const [eraseHighlighterOnly, setEraseHighlighterOnly] = useState(false);
  const [eraseTapeOnly, setEraseTapeOnly] = useState(false);
  const [holdToErase, setHoldToErase] = useState(false);
  const [scribbleToErase, setScribbleToErase] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [isActivelyDrawing, setIsActivelyDrawing] = useState(false);

  // INK-3: Draw-and-hold shape recognition, shared SVG ruler, clipboard
  const [shapeRecognition, setShapeRecognition] = useState(true);
  const [rulerMode, setRulerMode] = useState<RulerToolKind>('off');
  const [rulerPos, setRulerPos] = useState<{ x: number; y: number } | null>(null);
  const [rulerAngle, setRulerAngle] = useState(0);
  const [rulerRadius, setRulerRadius] = useState(130);
  const [rulerHideDigits, setRulerHideDigits] = useState(false);
  const [rulerUnit, setRulerUnit] = useState<'cm' | 'in'>('cm');
  const [rulerMeasuringAngle, setRulerMeasuringAngle] = useState(false);
  const [rulerHidden, setRulerHidden] = useState(false);
  const [rulerMenuOpen, setRulerMenuOpen] = useState(false);
  const [clipboardElements, setClipboardElements] = useState<ExcaliElement[]>([]);

  // Brush / stroke width smooth numeric draft & unified 2-box color target (stroke vs background/fill)
  const [strokeWidthDraft, setStrokeWidthDraft] = useState('2');
  const [activeColorTarget, setActiveColorTarget] = useState<'stroke' | 'fill'>('stroke');
  const [tapeColor, setTapeColor] = useState('#60a5fa');
  const [tapePattern, setTapePattern] = useState<
    | 'solid'
    | 'checkered'
    | 'striped'
    | 'dotted'
    | 'grid'
    | 'chevron'
    | 'ribbon'
    | 'floral'
    | 'sheer'
  >('striped');
  const [tapeDrawMode, setTapeDrawMode] = useState<'rectangle' | 'line' | 'free'>('rectangle');
  const [tapeTransparent, setTapeTransparent] = useState(false);
  const [tapeEndStyle, setTapeEndStyle] = useState<'straight' | 'torn'>('straight');
  const [laserColor, setLaserColor] = useState('#ef4444');
  const [laserWidthPx, setLaserWidthPx] = useState(5);
  const [pencilMode, setPencilMode] = useState<'pencil' | 'rainbow'>('pencil');
  const [highlighterTip, setHighlighterTip] = useState<'flat' | 'round'>('flat');
  const [highlighterStraight, setHighlighterStraight] = useState(false);
  const [compressModal, setCompressModal] = useState<{
    scope: 'scene' | 'image';
    targetImageId?: string;
    preset: CompressionPreset;
    running: boolean;
    error?: string;
  } | null>(null);

  // Cisco Packet Tracer & Network Lab state
  const [networkTab, setNetworkTab] = useState<'devices' | 'cables' | 'tools'>('devices');
  const [activeCableKind, setActiveCableKind] = useState<ExcaliCableKind>('copper');
  const [cableSourceId, setCableSourceId] = useState<string | null>(null);
  const [netTraceSrcId, setNetTraceSrcId] = useState('');
  const [netTraceDstId, setNetTraceDstId] = useState('');
  const [netTraceProto, setNetTraceProto] = useState<'HTTPS' | 'ICMP' | 'SSH' | 'DNS'>('HTTPS');
  const [netTraceOutput, setNetTraceOutput] = useState<{
    ok: boolean;
    hops: string[];
    summary: string;
  } | null>(null);
  const [cidrInput, setCidrInput] = useState('10.10.0.0/24');

  // In-drawing full-text search
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);

  // Toast status feedback
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2100);
  }, []);

  // Active style defaults
  const [styleDefaults, setStyleDefaults] = useState({
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'hachure' as ExcaliFillStyle,
    strokeWidth: 2,
    strokeStyle: 'solid' as ExcaliStrokeStyle,
    roughness: 1 as 0 | 1 | 2,
    opacity: 100,
    roundness: 'round' as 'sharp' | 'round',
    fontSize: 16,
    fontFamily: 'hand' as ExcaliFontFamily,
    textAlign: 'center' as 'left' | 'center' | 'right',
    endArrowhead: 'arrow' as ExcaliArrowhead,
    curved: false,
    blendMode: 'normal' as ExcaliBlendMode,
  });

  // Undo / Redo stacks (full scene snapshots so Fill, Surface, Paper & Layer edits undo cleanly)
  const [past, setPast] = useState<ExcaliHistorySnapshot[]>([]);
  const [future, setFuture] = useState<ExcaliHistorySnapshot[]>([]);

  // Inline text editing, image crop, table editor, and layer rename state
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingTextValue, setEditingTextValue] = useState('');
  const [croppingElementId, setCroppingElementId] = useState<string | null>(null);
  const [cropDraft, setCropDraft] = useState<ExcaliImageCrop | null>(null);
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const tableModalHistoryPushedRef = useRef<string | null>(null);
  const [renamingLayerId, setRenamingLayerId] = useState<ExcaliLayerId | null>(null);
  const [renamingLayerName, setRenamingLayerName] = useState('');

  // Draft element while actively drawing, marquee/lasso selection, spacebar pan, press-hold quick menu
  const [draftElement, setDraftElement] = useState<ExcaliElement | null>(null);
  const [marquee, setMarquee] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [lassoPoints, setLassoPoints] = useState<ExcaliPoint[] | null>(null);
  const [polygonDraftPts, setPolygonDraftPts] = useState<ExcaliPoint[] | null>(null);
  const [magnifierBox, setMagnifierBox] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [topHandleFaded, setTopHandleFaded] = useState(false);
  const topHandleFadeTimerRef = useRef<number | null>(null);
  const [spacePanning, setSpacePanning] = useState(false);
  const [holdActionMenu, setHoldActionMenu] = useState<{ x: number; y: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveStrokeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const suppressDraftRenderRef = useRef(false);
  const draftElementRef = useRef<ExcaliElement | null>(null);
  const liveLassoPointsRef = useRef<ExcaliPoint[] | null>(null);
  const liveStrokeRafRef = useRef<number | null>(null);
  const liveDirtyRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const liveHasInkRef = useRef(false);
  const roughCanvasCacheRef = useRef<WeakMap<HTMLCanvasElement, ReturnType<typeof rough.canvas>>>(
    new WeakMap()
  );
  const getCachedRoughCanvas = useCallback((cvs: HTMLCanvasElement) => {
    let rc = roughCanvasCacheRef.current.get(cvs);
    if (!rc) {
      rc = rough.canvas(cvs);
      roughCanvasCacheRef.current.set(cvs, rc);
    }
    return rc;
  }, []);
  const wrapperRectRef = useRef<{ left: number; top: number; width: number; height: number }>({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  });
  const toolCursorRef = useRef<HTMLDivElement | null>(null);
  const toolCursorVisibleRef = useRef(false);
  const hoverCursorRafRef = useRef<number | null>(null);
  const pendingHoverEventRef = useRef<{
    clientX: number;
    clientY: number;
    pointerType: string;
    pressure: number;
  } | null>(null);
  const lastHoverPosRef = useRef<{ x: number; y: number } | null>(null);
  const eraserHoverPtRef = useRef<ExcaliPoint | null>(null);
  const eraserHoverPressureRef = useRef<number | null>(null);
  const topToolbarHoldTimerRef = useRef<number | null>(null);
  const topToolbarHoldFiredRef = useRef(false);
  const elementsBufferCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderedBufMetaRef = useRef<{
    elements: ExcaliElement[];
    targetW: number;
    targetH: number;
    vpX: number;
    vpY: number;
    zoom: number;
    bg: string;
    hiddenKey: string;
    activePageId: string;
    pageMode: string;
    editingTextId: string | null;
    croppingElementId: string | null;
    hasCutMasks: boolean;
    hasHiddenOrLocked: boolean;
    topRank: number;
  } | null>(null);
  const panCacheCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const panCacheNeedsCaptureRef = useRef(false);
  const panCacheMetaRef = useRef<{ vpX: number; vpY: number; zoom: number; valid: boolean }>({
    vpX: 0,
    vpY: 0,
    zoom: 1,
    valid: false,
  });
  const liveViewportRef = useRef<{ x: number; y: number; zoom: number }>(scene.viewport);
  const panActiveRef = useRef(false);
  const panRafRef = useRef<number | null>(null);
  const wheelCommitTimerRef = useRef<number | null>(null);
  const rulerSvgGroupRef = useRef<SVGGElement | null>(null);
  const rulerTipGroupRef = useRef<SVGGElement | null>(null);
  const rulerTipHoverLockRef = useRef<RulerStrokeLock | null>(null);
  const layerMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [floatingCutoutId, setFloatingCutoutId] = useState<string | null>(null);
  const rulerMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastRulerModeRef = useRef<RulerToolKind>('straight');
  const lastShapeToolRef = useRef<ExcaliTool>('rectangle');
  const prevToolBeforePanRef = useRef<ExcaliTool>('select');
  useEffect(() => {
    if (SHAPE_TOOLS.has(tool)) {
      lastShapeToolRef.current = tool;
    }
    if (tool !== 'hand') {
      prevToolBeforePanRef.current = tool;
    }
  }, [tool]);
  const togglePanMode = useCallback(() => {
    setPenBoxPopoverOpen(false);
    if (tool === 'hand') {
      const restore = prevToolBeforePanRef.current === 'hand' ? 'select' : prevToolBeforePanRef.current;
      setTool(restore);
      showToast('Pan mode OFF');
    } else {
      prevToolBeforePanRef.current = tool;
      setTool('hand');
      showToast('Pan mode ON — drag to move canvas');
    }
  }, [tool, showToast]);
  const brushMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const textMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const shapesMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const refreshWrapperRect = useCallback(() => {
    const wrap = wrapperRef.current;
    const cvs = canvasRef.current;
    if (!wrap && !cvs) return wrapperRectRef.current;
    const r = wrap?.getBoundingClientRect();
    const cr = !r || r.width <= 0 ? cvs?.getBoundingClientRect() : null;
    const src = r && r.width > 0 ? r : cr && cr.width > 0 ? cr : null;
    const next = src
      ? {
          left: src.left,
          top: src.top,
          width: src.width,
          height: src.height,
        }
      : {
          left: r?.left ?? 0,
          top: r?.top ?? 0,
          width: wrap?.clientWidth || cvs?.clientWidth || 0,
          height: wrap?.clientHeight || cvs?.clientHeight || 0,
        };
    wrapperRectRef.current = next;
    return next;
  }, []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFileInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const excaliImportInputRef = useRef<HTMLInputElement | null>(null);
  const imageCacheRef = useRef<DecodedImageCache>(new DecodedImageCache());
  const visibleImageSrcsRef = useRef<Set<string> | null>(null);
  const laserTrailRef = useRef<LaserPoint[]>([]);
  const smartAlignRef = useRef<SmartAlignOverlay | null>(null);
  const touchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<PinchSnapshot | null>(null);
  const activePenPointerIdRef = useRef<number | null>(null);
  const strokeStartTimeRef = useRef<number>(0);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapDraggingRef = useRef<boolean>(false);
  const moreMenuBtnRef = useRef<HTMLButtonElement | null>(null);
  const zenEnteredFromInlineRef = useRef<boolean>(false);
  const rulerStrokeLockRef = useRef<RulerStrokeLock | null>(null);
  const rulerPinchRef = useRef<{
    startMidClientX: number;
    startMidClientY: number;
    startAngleRad: number;
    startDist: number;
    origPos: { x: number; y: number };
    origAngle: number;
    origRadius: number;
  } | null>(null);
  const rulerHoldTimerRef = useRef<number | null>(null);
  const rulerPendingHoldRef = useRef<{ startClientX: number; startClientY: number } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const shapeHoldTimerRef = useRef<number | null>(null);
  const clearRulerHoldTimer = useCallback(() => {
    if (rulerHoldTimerRef.current !== null) {
      window.clearTimeout(rulerHoldTimerRef.current);
      rulerHoldTimerRef.current = null;
    }
    rulerPendingHoldRef.current = null;
  }, []);
  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);
  const clearShapeHoldTimer = useCallback(() => {
    if (shapeHoldTimerRef.current !== null) {
      window.clearTimeout(shapeHoldTimerRef.current);
      shapeHoldTimerRef.current = null;
    }
  }, []);
  useEffect(() => {
    const wrap = wrapperRef.current;
    refreshWrapperRect();
    const ro =
      typeof ResizeObserver !== 'undefined' && wrap
        ? new ResizeObserver(() => {
            refreshWrapperRect();
          })
        : null;
    if (ro && wrap) ro.observe(wrap);
    window.addEventListener('resize', refreshWrapperRect);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', refreshWrapperRect);
      clearLongPressTimer();
      clearShapeHoldTimer();
      clearRulerHoldTimer();
      if (panRafRef.current !== null) window.cancelAnimationFrame(panRafRef.current);
      if (hoverCursorRafRef.current !== null) window.cancelAnimationFrame(hoverCursorRafRef.current);
      if (wheelCommitTimerRef.current !== null) window.clearTimeout(wheelCommitTimerRef.current);
      if (topHandleFadeTimerRef.current !== null) window.clearTimeout(topHandleFadeTimerRef.current);
      imageCacheRef.current.clear();
    };
  }, [clearLongPressTimer, clearShapeHoldTimer, clearRulerHoldTimer, refreshWrapperRect]);

  const scheduleTopHandleFade = useCallback(() => {
    if (topHandleFadeTimerRef.current !== null) {
      window.clearTimeout(topHandleFadeTimerRef.current);
    }
    setTopHandleFaded(false);
    topHandleFadeTimerRef.current = window.setTimeout(() => {
      setTopHandleFaded(true);
    }, 2000);
  }, []);

  useEffect(() => {
    if (fullscreen && penBoxPrefs.toolbarMinimized) {
      scheduleTopHandleFade();
    } else {
      if (topHandleFadeTimerRef.current !== null) {
        window.clearTimeout(topHandleFadeTimerRef.current);
        topHandleFadeTimerRef.current = null;
      }
      setTopHandleFaded(false);
    }
  }, [fullscreen, penBoxPrefs.toolbarMinimized, scheduleTopHandleFade]);

  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  if (!panActiveRef.current) {
    liveViewportRef.current = scene.viewport;
  }
  const onChangeSceneRef = useRef(onChangeScene);
  onChangeSceneRef.current = onChangeScene;
  const onExitFullscreenRef = useRef(onExitFullscreen);
  onExitFullscreenRef.current = onExitFullscreen;
  const backHandleRef = useRef(false);
  backHandleRef.current =
    fullscreen || Boolean(openMenu) || penBoxPopoverOpen || Boolean(editingTableId) || Boolean(croppingElementId);

  useEffect(() => {
    if (!editingTableId) {
      tableModalHistoryPushedRef.current = null;
    }
  }, [editingTableId]);

  useEffect(() => {
    if (defaultFullscreen) {
      setFullscreen(true);
    }
  }, [defaultFullscreen]);

  const updateRulerTipMarker = useCallback((worldPt: { x: number; y: number } | null) => {
    const g = rulerTipGroupRef.current;
    if (g) {
      if (!worldPt) {
        if (g.getAttribute('opacity') !== '0') {
          g.setAttribute('opacity', '0');
        }
      } else {
        g.setAttribute('transform', `translate(${worldPt.x}, ${worldPt.y})`);
        if (g.getAttribute('opacity') !== '0') {
          g.setAttribute('opacity', '0');
        }
      }
    }
    const cursorDiv = toolCursorRef.current;
    if (!cursorDiv) return;
    if (!worldPt) {
      if (toolCursorVisibleRef.current) {
        toolCursorVisibleRef.current = false;
        cursorDiv.style.opacity = '0';
      }
      return;
    }
    const vp = liveViewportRef.current;
    const sx = worldPt.x * vp.zoom + vp.x;
    const sy = worldPt.y * vp.zoom + vp.y;
    cursorDiv.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
    if (!toolCursorVisibleRef.current) {
      toolCursorVisibleRef.current = true;
      cursorDiv.style.opacity = '1';
    }
  }, []);

  const cancelTopToolbarHold = useCallback(() => {
    if (topToolbarHoldTimerRef.current !== null) {
      window.clearTimeout(topToolbarHoldTimerRef.current);
      topToolbarHoldTimerRef.current = null;
    }
  }, []);

  const startTopToolbarHold = useCallback(
    (onOpen: () => void) => {
      cancelTopToolbarHold();
      topToolbarHoldFiredRef.current = false;
      topToolbarHoldTimerRef.current = window.setTimeout(() => {
        topToolbarHoldTimerRef.current = null;
        topToolbarHoldFiredRef.current = true;
        onOpen();
      }, 420);
    },
    [cancelTopToolbarHold]
  );

  const consumeTopToolbarHold = useCallback(() => {
    if (topToolbarHoldFiredRef.current) {
      topToolbarHoldFiredRef.current = false;
      return true;
    }
    return false;
  }, []);

  const exitFullscreen = useCallback(() => {
    // Save or clear cached WebP preview thumbnail so inline note view always reflects latest edit immediately
    try {
      renderCanvasRef.current?.();
      const curScene = sceneRef.current;
      const hasVisible = hasVisibleExcaliContent(curScene);
      if (!hasVisible) {
        if (curScene.previewAttachmentId) {
          void deleteAttachmentData(curScene.previewAttachmentId);
        }
        if (
          curScene.previewAttachmentId !== undefined ||
          curScene.previewDataUrl !== undefined
        ) {
          const clearedScene: ExcaliScene = {
            ...curScene,
            previewAttachmentId: undefined,
            previewDataUrl: undefined,
            previewUpdatedAt: Date.now(),
          };
          sceneRef.current = clearedScene;
          onChangeSceneRef.current(clearedScene);
        }
      } else {
        const srcCanvas = elementsBufferCanvasRef.current || canvasRef.current;
        const previewDataUrl = srcCanvas ? buildCanvasPreviewDataUrl(srcCanvas) : null;
        if (previewDataUrl) {
          const prevAttId =
            curScene.previewAttachmentId || `att_preview_${makeExcaliId()}`;
          void putAttachmentData(prevAttId, previewDataUrl);
          if (onSaveAttachment) {
            onSaveAttachment({
              id: prevAttId,
              filename: `drawing-preview-${prevAttId}.webp`,
              mimeType: previewDataUrl.startsWith('data:image/webp')
                ? 'image/webp'
                : 'image/png',
              size: Math.floor((previewDataUrl.length * 3) / 4),
              dataUrl: previewDataUrl,
            });
          }
          const nextScene: ExcaliScene = {
            ...curScene,
            previewAttachmentId: prevAttId,
            previewUpdatedAt: Date.now(),
            ...(previewDataUrl.length <= 12 * 1024 && !onSaveAttachment
              ? { previewDataUrl }
              : { previewDataUrl: undefined }),
          };
          sceneRef.current = nextScene;
          onChangeSceneRef.current(nextScene);
        } else if (
          curScene.previewAttachmentId !== undefined ||
          curScene.previewDataUrl !== undefined
        ) {
          if (curScene.previewAttachmentId) {
            void deleteAttachmentData(curScene.previewAttachmentId);
          }
          const invalidatedScene: ExcaliScene = {
            ...curScene,
            previewAttachmentId: undefined,
            previewDataUrl: undefined,
            previewUpdatedAt: Date.now(),
          };
          sceneRef.current = invalidatedScene;
          onChangeSceneRef.current(invalidatedScene);
        }
      }
    } catch {
      // Non-fatal preview generation fallback
    }
    updateRulerTipMarker(null);
    zenEnteredFromInlineRef.current = false;
    setZenMode(false);
    setFullscreen(false);
    onExitFullscreenRef.current?.();
  }, [onSaveAttachment, updateRulerTipMarker]);

  useEffect(() => {
    return attachDrawerBackButtonListener(backHandleRef, () => {
      if (editingTableId) {
        setEditingTableId(null);
      } else if (croppingElementId) {
        setCroppingElementId(null);
        setCropDraft(null);
      } else if (penBoxPopoverOpen) {
        setPenBoxPopoverOpen(false);
      } else if (openMenu) {
        setOpenMenu(null);
      } else if (fullscreen) {
        exitFullscreen();
      }
    });
  }, [editingTableId, croppingElementId, penBoxPopoverOpen, openMenu, fullscreen, exitFullscreen]);

  const syncPerToolSettings = useCallback((toolId: PenBoxToolId, settings: PerToolBrushSettings) => {
    const meta = getPenBoxToolMeta(toolId);
    if (toolId === 'tape') {
      setTapeColor(settings.color);
      if (settings.tapePattern) setTapePattern(settings.tapePattern);
      if (settings.tapeDrawMode) setTapeDrawMode(settings.tapeDrawMode);
      setTapeTransparent(Boolean(settings.tapeTransparent));
    }
    if (toolId === 'laser') {
      setLaserColor(settings.color || '#ef4444');
      setLaserWidthPx(Math.max(2, Math.min(18, Math.round(mmToCanvasPx(settings.widthMm) * 1.15))));
    }
    if (toolId === 'pencil_hb' && settings.pencilMode) {
      setPencilMode(settings.pencilMode);
    }
    if (toolId === 'highlighter') {
      if (settings.highlighterTip) setHighlighterTip(settings.highlighterTip);
      setHighlighterStraight(Boolean(settings.highlighterStraight));
    }
    if (typeof settings.autoShape === 'boolean') {
      setShapeRecognition(settings.autoShape);
    }
    if (typeof settings.stabilityPct === 'number') {
      setStabilizer(
        settings.stabilityPct >= 66 ? 'weighted' : settings.stabilityPct >= 25 ? 'basic' : 'off'
      );
    }
    if (meta.supportsColor) {
      setStyleDefaults((prev) => ({
        ...prev,
        strokeColor: settings.color,
        ...(toolId === 'bucket'
          ? { backgroundColor: settings.color, fillStyle: 'solid' as ExcaliFillStyle }
          : { strokeWidth: Math.max(0.75, Number(mmToCanvasPx(settings.widthMm).toFixed(2))) }),
        ...(settings.strokeStyle ? { strokeStyle: settings.strokeStyle } : {}),
        opacity: settings.opacity,
      }));
    }
  }, []);

  const commitElementsRef = useRef<((next: ExcaliElement[], recordHistory?: boolean) => void) | null>(null);
  const isElementLockedRef = useRef<((el: ExcaliElement) => boolean) | null>(null);

  const handleUpdatePenBoxPrefs = useCallback(
    (next: InkBoxPreferences) => {
      setPenBoxPrefs(next);
      saveInkBoxPreferences(next);
      const activeSettings = next.perTool[next.activeToolId];
      if (activeSettings) {
        syncPerToolSettings(next.activeToolId, activeSettings);
      }
      if (next.activeToolId === 'tape' && activeSettings && selectedIds.length > 0 && !effectiveReadOnly) {
        const idSet = new Set(selectedIds);
        const lockedFn = isElementLockedRef.current;
        const commitFn = commitElementsRef.current;
        if (lockedFn && commitFn) {
          const hasSelectedTape = sceneRef.current.elements.some(
            (el) => idSet.has(el.id) && el.brushKind === 'tape' && !lockedFn(el)
          );
          if (hasSelectedTape) {
            commitFn(
              sceneRef.current.elements.map((el) =>
                idSet.has(el.id) && el.brushKind === 'tape' && !lockedFn(el)
                  ? {
                      ...el,
                      strokeColor: activeSettings.color,
                      tapePattern: activeSettings.tapePattern ?? el.tapePattern ?? 'striped',
                      tapeDrawMode: activeSettings.tapeDrawMode ?? el.tapeDrawMode ?? 'rectangle',
                      tapeTransparent: Boolean(activeSettings.tapeTransparent),
                      strokeWidth: Math.max(4, Number(mmToCanvasPx(activeSettings.widthMm).toFixed(2))),
                      opacity: activeSettings.opacity,
                    }
                  : el
              )
            );
          }
        }
      }
    },
    [syncPerToolSettings, selectedIds, effectiveReadOnly]
  );

  const applyPenToolSettings = useCallback(
    (toolId: PenBoxToolId, settings: PerToolBrushSettings) => {
      setTool(toolId);
      if (toolId === 'select_lasso') setSelectMode('select_lasso');
      setCableSourceId(null);
      syncPerToolSettings(toolId, settings);
    },
    [syncPerToolSettings]
  );

  const handleSelectPenBoxTool = useCallback(
    (toolId: PenBoxToolId, settings: PerToolBrushSettings, isSecondTap: boolean) => {
      if (isSecondTap) {
        // HOTFIX INK-4.4: Tap again unselects the active tool (back to pointer select mode).
        // Settings open via press-and-hold, right-click, or the dropdown arrow.
        setPenBoxPopoverOpen(false);
        setOpenMenu(null);
        setTool('select');
        setCableSourceId(null);
        return;
      }
      setOpenMenu(null);
      if (!getPenBoxToolMeta(toolId).supportsColor) {
        setPenBoxPopoverOpen(false);
      }
      applyPenToolSettings(toolId, settings);
      setPenBoxPrefs((prev) => {
        if (prev.activeToolId === toolId) return prev;
        const next: InkBoxPreferences = { ...prev, activeToolId: toolId };
        saveInkBoxPreferences(next);
        return next;
      });
    },
    [applyPenToolSettings]
  );

  // Detect dark mode on <html>
  const [docDark, setDocDark] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => {
      const next = document.documentElement.classList.contains('dark');
      setDocDark((prev) => (prev === next ? prev : next));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const resolvedBgColor =
    scene.viewBackgroundColor === 'auto'
      ? docDark
        ? '#12151c'
        : '#fdfcf8'
      : scene.viewBackgroundColor;
  const isDarkBoard =
    resolvedBgColor === '#12151c' || (scene.viewBackgroundColor === 'auto' && docDark);

  const resolvedLayers = useMemo(() => resolveSceneLayers(scene), [scene]);
  const activeLayer: ExcaliLayerId =
    scene.activeLayer !== undefined && resolvedLayers.some((l) => l.id === scene.activeLayer)
      ? scene.activeLayer
      : resolvedLayers.find((l) => l.id === 2)?.id ?? resolvedLayers[0]?.id ?? 2;
  const hiddenLayersSet = useMemo(() => {
    const set = new Set<ExcaliLayerId>(scene.hiddenLayers || []);
    for (const l of resolvedLayers) {
      if (l.hidden) set.add(l.id);
    }
    return set;
  }, [scene.hiddenLayers, resolvedLayers]);
  const lockedLayersSet = useMemo(() => {
    const set = new Set<ExcaliLayerId>();
    for (const l of resolvedLayers) {
      if (l.locked) set.add(l.id);
    }
    return set;
  }, [resolvedLayers]);
  const layerOrderMap = useMemo(() => {
    const m = new Map<ExcaliLayerId, number>();
    resolvedLayers.forEach((l, idx) => m.set(l.id, idx));
    return m;
  }, [resolvedLayers]);
  const isElementLocked = useCallback(
    (el: ExcaliElement) => Boolean(el.locked || lockedLayersSet.has(el.layerId ?? 2)),
    [lockedLayersSet]
  );
  const symmetryMode: ExcaliSymmetryMode = scene.symmetryMode ?? 'off';
  const paperPattern: ExcaliPaperKind =
    scene.paperPattern ?? (scene.showGrid ? 'dots' : 'plain');
  const pageMode: ExcaliPageMode = scene.pageMode ?? 'infinite';
  const pageSize: ExcaliPageSize = scene.pageSize ?? 'a4';
  const inputMode: ExcaliInputMode = scene.inputMode ?? 'auto';
  const minimapOpen = Boolean(scene.minimapOpen);
  const scenePages: ExcaliPageMeta[] = useMemo(() => {
    if (scene.pages && scene.pages.length > 0) return scene.pages;
    return [{ id: 'page_1', label: 'Page 1', paperPattern, pageSize }];
  }, [scene.pages, paperPattern, pageSize]);
  const activePageId =
    scene.activePageId && scenePages.some((pg) => pg.id === scene.activePageId)
      ? scene.activePageId
      : scenePages[0].id;
  const firstPageId = scenePages[0].id;
  const isOnActivePage = useCallback(
    (el: ExcaliElement) => {
      if (pageMode !== 'paged') return true;
      if (!el.pageId) return activePageId === firstPageId;
      return el.pageId === activePageId;
    },
    [pageMode, activePageId, firstPageId]
  );

  const commitScene = useCallback(
    (
      updater: Partial<ExcaliScene> | ((prev: ExcaliScene) => ExcaliScene),
      recordHistory = true
    ) => {
      const cur = sceneRef.current;
      const next = typeof updater === 'function' ? updater(cur) : { ...cur, ...updater };
      if (recordHistory) {
        setPast((p) => [...p.slice(-49), snapshotFromScene(cur)]);
        setFuture([]);
      }
      sceneRef.current = next;
      onChangeSceneRef.current(next);
    },
    []
  );

  const commitElements = useCallback(
    (nextElements: ExcaliElement[], recordHistory = true) => {
      commitScene({ elements: nextElements }, recordHistory);
    },
    [commitScene]
  );
  commitElementsRef.current = commitElements;
  isElementLockedRef.current = isElementLocked;

  const commitViewport = useCallback((nextVp: { x: number; y: number; zoom: number }) => {
    liveViewportRef.current = nextVp;
    panCacheMetaRef.current.valid = false;
    const nextScene = { ...sceneRef.current, viewport: nextVp };
    sceneRef.current = nextScene;
    onChangeSceneRef.current(nextScene);
  }, []);

  const handleUndo = useCallback(() => {
    if (past.length === 0 || effectiveReadOnly) return;
    const cur = sceneRef.current;
    const prev = past[past.length - 1];
    const redoSnap = snapshotFromScene(cur);
    const restored = applySnapshotToScene(cur, prev);
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [redoSnap, ...f.slice(0, 49)]);
    sceneRef.current = restored;
    onChangeSceneRef.current(restored);
    setSelectedIds([]);
    setHoldActionMenu(null);
  }, [past, effectiveReadOnly]);

  const handleRedo = useCallback(() => {
    if (future.length === 0 || effectiveReadOnly) return;
    const cur = sceneRef.current;
    const next = future[0];
    const undoSnap = snapshotFromScene(cur);
    const restored = applySnapshotToScene(cur, next);
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-49), undoSnap]);
    sceneRef.current = restored;
    onChangeSceneRef.current(restored);
    setSelectedIds([]);
    setHoldActionMenu(null);
  }, [future, effectiveReadOnly]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return scene.elements.filter((el) => {
      const tableText = el.tableRows ? el.tableRows.flat().join(' ') : '';
      return `${el.text || ''} ${el.cardBody || ''} ${el.ipAddress || ''} ${el.vlanTag || ''} ${el.ocrText || ''} ${el.stickerId || ''} ${tableText}`
        .toLowerCase()
        .includes(q);
    });
  }, [scene.elements, searchQuery]);

  const focusElementInViewport = useCallback(
    (el: ExcaliElement) => {
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return;
      const b = getElementBounds(el);
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      const zoom = sceneRef.current.viewport.zoom;
      commitViewport({
        x: Math.round(rect.width / 2 - cx * zoom),
        y: Math.round(rect.height / 2 - cy * zoom),
        zoom,
      });
      setSelectedIds([el.id]);
    },
    [commitViewport]
  );

  const jumpToSearchMatch = useCallback(
    (idx: number) => {
      if (searchMatches.length === 0) return;
      const wrapped = ((idx % searchMatches.length) + searchMatches.length) % searchMatches.length;
      setSearchMatchIdx(wrapped);
      focusElementInViewport(searchMatches[wrapped]);
    },
    [searchMatches, focusElementInViewport]
  );

  const handleFitToContent = useCallback(() => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect || sceneRef.current.elements.length === 0) {
      commitViewport({ x: 0, y: 0, zoom: 1 });
      return;
    }
    const ub = getUnionBounds(sceneRef.current.elements);
    if (!ub) {
      commitViewport({ x: 0, y: 0, zoom: 1 });
      return;
    }
    const contentW = Math.max(120, ub.w + 100);
    const contentH = Math.max(100, ub.h + 100);
    const zoom = Math.max(
      0.35,
      Math.min(1.35, Math.min(rect.width / contentW, rect.height / contentH))
    );
    const cx = (ub.minX + ub.maxX) / 2;
    const cy = (ub.minY + ub.maxY) / 2;
    commitViewport({
      x: Math.round(rect.width / 2 - cx * zoom),
      y: Math.round(rect.height / 2 - cy * zoom),
      zoom: Number(zoom.toFixed(2)),
    });
  }, [commitViewport]);

  const getViewportCenterWorld = useCallback((): ExcaliPoint => {
    const cached = wrapperRectRef.current;
    const rect = cached.width > 0 ? cached : refreshWrapperRect();
    const { x, y, zoom } = sceneRef.current.viewport;
    const vw = rect?.width || 560;
    const vh = rect?.height || 380;
    return {
      x: Math.round((vw / 2 - x) / zoom),
      y: Math.round((vh / 2 - y) / zoom),
    };
  }, [refreshWrapperRect]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): ExcaliPoint => {
      const cached = wrapperRectRef.current;
      const rect = cached.width > 0 ? cached : refreshWrapperRect();
      if (!rect || rect.width <= 0) return { x: 0, y: 0 };
      const { x, y, zoom } = liveViewportRef.current;
      return {
        x: (clientX - rect.left - x) / zoom,
        y: (clientY - rect.top - y) / zoom,
      };
    },
    [refreshWrapperRect]
  );

  const snapCoord = useCallback((v: number) => {
    return sceneRef.current.snapToGrid ? Math.round(v / 20) * 20 : Math.round(v);
  }, []);

  const syncBoundArrows = useCallback((elements: ExcaliElement[]): ExcaliElement[] => {
    const map = new Map(elements.map((e) => [e.id, e]));
    return elements.map((el) => {
      if (el.type !== 'arrow' || (!el.startBindingId && !el.endBindingId)) return el;
      const startShape = el.startBindingId ? map.get(el.startBindingId) : undefined;
      const endShape = el.endBindingId ? map.get(el.endBindingId) : undefined;
      const pts =
        el.points && el.points.length >= 2
          ? el.points
          : [
              { x: 0, y: 0 },
              { x: el.width, y: el.height },
            ];
      let x1 = el.x + pts[0].x;
      let y1 = el.y + pts[0].y;
      let x2 = el.x + pts[pts.length - 1].x;
      let y2 = el.y + pts[pts.length - 1].y;
      if (startShape && endShape) {
        const sb = getElementBounds(startShape);
        const eb = getElementBounds(endShape);
        const p1 = getShapeEdgeAnchor(
          startShape,
          (eb.minX + eb.maxX) / 2,
          (eb.minY + eb.maxY) / 2
        );
        const p2 = getShapeEdgeAnchor(
          endShape,
          (sb.minX + sb.maxX) / 2,
          (sb.minY + sb.maxY) / 2
        );
        x1 = p1.x;
        y1 = p1.y;
        x2 = p2.x;
        y2 = p2.y;
      } else if (startShape) {
        const p1 = getShapeEdgeAnchor(startShape, x2, y2);
        x1 = p1.x;
        y1 = p1.y;
      } else if (endShape) {
        const p2 = getShapeEdgeAnchor(endShape, x1, y1);
        x2 = p2.x;
        y2 = p2.y;
      }
      return {
        ...el,
        x: x1,
        y: y1,
        width: x2 - x1,
        height: y2 - y1,
        points: [
          { x: 0, y: 0 },
          { x: x2 - x1, y: y2 - y1 },
        ],
      };
    });
  }, []);

  const drawElementOnCtx = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      rc: ReturnType<typeof rough.canvas>,
      el: ExcaliElement,
      bgFallback: string
    ) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0.1, Math.min(1, (el.opacity ?? 100) / 100));
      if (el.blendMode && el.blendMode !== 'normal') {
        ctx.globalCompositeOperation = el.blendMode;
      }
      const stroke = resolveDisplayColor(el.strokeColor, isDarkBoard);
      const opts = buildRoughOptions(el, isDarkBoard);
      const b = getElementBounds(el);
      if (
        (el.angle || el.skewX || el.skewY || el.flipX || el.flipY) &&
        el.brushKind !== 'eraser_paint'
      ) {
        const rcx = (b.minX + b.maxX) / 2;
        const rcy = (b.minY + b.maxY) / 2;
        ctx.translate(rcx, rcy);
        if (el.angle) ctx.rotate(el.angle);
        if (el.skewX || el.skewY) {
          const sx = Math.tan(((el.skewX || 0) * Math.PI) / 180);
          const sy = Math.tan(((el.skewY || 0) * Math.PI) / 180);
          ctx.transform(1, sy, sx, 1, 0, 0);
        }
        if (el.flipX || el.flipY) {
          ctx.scale(el.flipX ? -1 : 1, el.flipY ? -1 : 1);
        }
        ctx.translate(-rcx, -rcy);
      }

      if (el.type === 'frame') {
        ctx.save();
        ctx.strokeStyle = isDarkBoard ? 'rgba(148,163,184,0.45)' : 'rgba(100,116,139,0.5)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.roundRect(b.minX, b.minY, b.w, b.h, 12);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = isDarkBoard ? 'rgba(30,41,59,0.22)' : 'rgba(241,245,249,0.35)';
        ctx.fill();
        ctx.font = getFontCss('sans', 13);
        ctx.fillStyle = isDarkBoard ? '#94a3b8' : '#64748b';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(el.text || 'Frame', b.minX + 6, b.minY - 6);
        ctx.restore();
      } else if (el.type === 'sticky') {
        drawStickyElement(ctx, el, b, editingTextId === el.id);
      } else if (el.type === 'card') {
        drawCardElement(ctx, el, b, isDarkBoard, editingTextId === el.id);
      } else if (el.type === 'note_card') {
        drawNoteCardElement(ctx, el, b, isDarkBoard, editingTextId === el.id);
      } else if (el.type === 'mindmap_node') {
        drawMindMapNodeElement(ctx, el, b, editingTextId === el.id);
      } else if (el.type === 'chart') {
        drawChartElement(ctx, el, b, isDarkBoard);
      } else if (el.type === 'network_node') {
        drawNetworkNodeElement(ctx, el, b, isDarkBoard, editingTextId === el.id);
      } else if (el.type === 'table') {
        drawTableElement(ctx, el, b, isDarkBoard);
      } else if (el.type === 'sticker') {
        drawStickerElement(ctx, el, b);
      } else if (el.type === 'rectangle') {
        if (el.roundness === 'round') {
          rc.path(roundedRectSvgPath(b.minX, b.minY, b.w, b.h, 14), opts);
        } else {
          rc.rectangle(b.minX, b.minY, b.w, b.h, opts);
        }
        if (el.text && editingTextId !== el.id) {
          drawMultilineText(
            ctx,
            el.text,
            (b.minX + b.maxX) / 2,
            (b.minY + b.maxY) / 2,
            Math.max(20, b.w - 20),
            el.fontSize || 16,
            el.fontFamily || 'hand',
            el.textAlign || 'center',
            stroke
          );
        }
      } else if (el.type === 'diamond') {
        const mx = (b.minX + b.maxX) / 2;
        const my = (b.minY + b.maxY) / 2;
        rc.polygon(
          [
            [mx, b.minY],
            [b.maxX, my],
            [mx, b.maxY],
            [b.minX, my],
          ],
          opts
        );
        if (el.text && editingTextId !== el.id) {
          drawMultilineText(
            ctx,
            el.text,
            mx,
            my,
            Math.max(20, b.w * 0.6),
            el.fontSize || 15,
            el.fontFamily || 'hand',
            el.textAlign || 'center',
            stroke
          );
        }
      } else if (POLYGON_SHAPE_SET.has(el.type)) {
        const polyPts = getPolygonPointsForShape(
          el.type as
            | 'triangle'
            | 'right_triangle'
            | 'pentagon'
            | 'hexagon'
            | 'octagon'
            | 'star'
            | 'cross_plus'
            | 'parallelogram'
            | 'callout_bubble',
          b
        );
        rc.polygon(polyPts, opts);
        if (el.text && editingTextId !== el.id) {
          drawMultilineText(
            ctx,
            el.text,
            (b.minX + b.maxX) / 2,
            el.type === 'callout_bubble' ? b.minY + b.h * 0.38 : (b.minY + b.maxY) / 2,
            Math.max(20, b.w * 0.65),
            el.fontSize || 15,
            el.fontFamily || 'hand',
            el.textAlign || 'center',
            stroke
          );
        }
      } else if (el.type === 'cylinder') {
        const { bodyPath, topRimPath } = getCylinderSvgPaths(b);
        rc.path(bodyPath, opts);
        rc.path(topRimPath, { ...opts, fill: undefined });
        if (el.text && editingTextId !== el.id) {
          drawMultilineText(
            ctx,
            el.text,
            (b.minX + b.maxX) / 2,
            b.minY + b.h * 0.58,
            Math.max(20, b.w * 0.72),
            el.fontSize || 15,
            el.fontFamily || 'hand',
            el.textAlign || 'center',
            stroke
          );
        }
      } else if (el.type === 'cloud') {
        rc.path(getCloudSvgPath(b), opts);
        if (el.text && editingTextId !== el.id) {
          drawMultilineText(
            ctx,
            el.text,
            (b.minX + b.maxX) / 2,
            b.minY + b.h * 0.54,
            Math.max(20, b.w * 0.65),
            el.fontSize || 15,
            el.fontFamily || 'hand',
            el.textAlign || 'center',
            stroke
          );
        }
      } else if (el.type === 'document_box') {
        rc.path(getDocumentSvgPath(b), opts);
        if (el.text && editingTextId !== el.id) {
          drawMultilineText(
            ctx,
            el.text,
            (b.minX + b.maxX) / 2,
            b.minY + b.h * 0.44,
            Math.max(20, b.w * 0.72),
            el.fontSize || 15,
            el.fontFamily || 'hand',
            el.textAlign || 'center',
            stroke
          );
        }
      } else if (el.type === 'graph_axes') {
        const { mainPath, arrowHeadsPath, ticksPath } = getGraphAxesSvgPaths(b);
        const axesOpts: RoughOptions = { ...opts, fill: undefined };
        rc.path(mainPath, axesOpts);
        rc.path(arrowHeadsPath, axesOpts);
        if (ticksPath) {
          rc.path(ticksPath, {
            ...axesOpts,
            strokeWidth: Math.max(1, el.strokeWidth * 0.8),
          });
        }
        if (el.text && editingTextId !== el.id) {
          drawMultilineText(
            ctx,
            el.text,
            b.maxX - Math.max(24, b.w * 0.25),
            b.minY + Math.max(16, b.h * 0.14),
            Math.max(24, b.w * 0.42),
            el.fontSize || 13,
            el.fontFamily || 'sans',
            'center',
            stroke
          );
        }
      } else if (
        el.type === 'cube_3d' ||
        el.type === 'sphere_3d' ||
        el.type === 'cone_3d' ||
        el.type === 'pyramid_3d' ||
        el.type === 'hemisphere_top' ||
        el.type === 'hemisphere_bottom' ||
        el.type === 'stacked_ovals'
      ) {
        const { solidPaths, dashedPaths, fillPath } = get3DShapeSvgData(el.type, b);
        if (opts.fill) {
          rc.path(fillPath, { ...opts, stroke: 'none' });
        }
        const edgeOpts: RoughOptions = { ...opts, fill: undefined };
        for (const sp of solidPaths) {
          rc.path(sp, edgeOpts);
        }
        const backStroke =
          el.strokeColor === 'transparent'
            ? isDarkBoard
              ? '#cbd5e1'
              : '#475569'
            : stroke;
        for (const dp of dashedPaths) {
          rc.path(dp, {
            ...edgeOpts,
            stroke: backStroke,
            strokeLineDash: [6, 5],
          });
        }
        if (el.text && editingTextId !== el.id) {
          drawMultilineText(
            ctx,
            el.text,
            (b.minX + b.maxX) / 2,
            (b.minY + b.maxY) / 2,
            Math.max(20, b.w * 0.65),
            el.fontSize || 15,
            el.fontFamily || 'hand',
            el.textAlign || 'center',
            stroke
          );
        }
      } else if (el.type === 'ellipse') {
        rc.ellipse((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, b.w, b.h, opts);
        if (el.text && editingTextId !== el.id) {
          drawMultilineText(
            ctx,
            el.text,
            (b.minX + b.maxX) / 2,
            (b.minY + b.maxY) / 2,
            Math.max(20, b.w * 0.72),
            el.fontSize || 16,
            el.fontFamily || 'hand',
            el.textAlign || 'center',
            stroke
          );
        }
      } else if (
        el.type === 'arrow' ||
        el.type === 'line' ||
        el.type === 'curve' ||
        el.type === 's_curve' ||
        el.type === 'step_line' ||
        el.type === 'wavy_line'
      ) {
        const pts =
          el.points && el.points.length >= 2
            ? el.points
            : [
                { x: 0, y: 0 },
                { x: el.width, y: el.height },
              ];
        const absPts: [number, number][] = pts.map((p) => [el.x + p.x, el.y + p.y]);
        const pStart = absPts[0];
        const pEnd = absPts[absPts.length - 1];
        const effectiveStroke = el.linkStatus === 'down' ? '#ef4444' : stroke;
        const linkOpts: RoughOptions =
          el.linkStatus === 'down'
            ? { ...opts, stroke: '#ef4444', strokeLineDash: [6, 5], fill: undefined }
            : { ...opts, fill: undefined };

        if (el.type === 'wavy_line' && absPts.length >= 2) {
          const waveAmp = Math.max(5, Math.min(12, el.strokeWidth * 1.8 + 4));
          rc.path(getWavyLineSvgPath(pStart, pEnd, waveAmp, 22), linkOpts);
        } else if (el.type === 's_curve' && absPts.length >= 2) {
          const mx = (pStart[0] + pEnd[0]) / 2;
          rc.path(
            `M ${pStart[0]} ${pStart[1]} C ${mx} ${pStart[1]}, ${mx} ${pEnd[1]}, ${pEnd[0]} ${pEnd[1]}`,
            linkOpts
          );
        } else if (el.type === 'step_line' && absPts.length >= 2) {
          const mx = (pStart[0] + pEnd[0]) / 2;
          rc.linearPath([pStart, [mx, pStart[1]], [mx, pEnd[1]], pEnd], linkOpts);
        } else if ((el.curved || el.type === 'curve') && absPts.length === 2) {
          const midX = (pStart[0] + pEnd[0]) / 2;
          const midY = (pStart[1] + pEnd[1]) / 2;
          const dx = pEnd[0] - pStart[0];
          const dy = pEnd[1] - pStart[1];
          const curveAmt = el.type === 'curve' ? 0.25 : 0.2;
          const ctrlX = midX - dy * curveAmt;
          const ctrlY = midY + dx * curveAmt;
          rc.path(
            `M ${pStart[0]} ${pStart[1]} Q ${ctrlX} ${ctrlY} ${pEnd[0]} ${pEnd[1]}`,
            linkOpts
          );
          if (el.type === 'arrow') {
            drawArrowheadCanvas(
              ctx,
              pEnd[0],
              pEnd[1],
              Math.atan2(pEnd[1] - ctrlY, pEnd[0] - ctrlX),
              el.endArrowhead || 'arrow',
              effectiveStroke,
              el.strokeWidth
            );
            if (el.startArrowhead && el.startArrowhead !== 'none') {
              drawArrowheadCanvas(
                ctx,
                pStart[0],
                pStart[1],
                Math.atan2(pStart[1] - ctrlY, pStart[0] - ctrlX),
                el.startArrowhead,
                effectiveStroke,
                el.strokeWidth
              );
            }
          }
        } else {
          rc.linearPath(absPts, linkOpts);
          if (el.type === 'arrow' && absPts.length >= 2) {
            const prevEnd = absPts[absPts.length - 2];
            drawArrowheadCanvas(
              ctx,
              pEnd[0],
              pEnd[1],
              Math.atan2(pEnd[1] - prevEnd[1], pEnd[0] - prevEnd[0]),
              el.endArrowhead || 'arrow',
              effectiveStroke,
              el.strokeWidth
            );
            if (el.startArrowhead && el.startArrowhead !== 'none') {
              const nextStart = absPts[1];
              drawArrowheadCanvas(
                ctx,
                pStart[0],
                pStart[1],
                Math.atan2(pStart[1] - nextStart[1], pStart[0] - nextStart[0]),
                el.startArrowhead,
                effectiveStroke,
                el.strokeWidth
              );
            }
          }
        }

        drawPacketTracerLinkDecorations(ctx, el, pStart, pEnd, isDarkBoard);

        if (el.text && editingTextId !== el.id) {
          const lx = (pStart[0] + pEnd[0]) / 2;
          const ly = (pStart[1] + pEnd[1]) / 2 - 12;
          ctx.save();
          ctx.font = getFontCss(el.fontFamily || 'hand', el.fontSize || 13);
          const tw = ctx.measureText(el.text).width + 10;
          ctx.fillStyle = bgFallback;
          ctx.fillRect(lx - tw / 2, ly - 10, tw, 20);
          ctx.fillStyle = effectiveStroke;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(el.text, lx, ly);
          ctx.restore();
        }
      } else if (el.type === 'freedraw') {
        drawFreedrawBrush(ctx, el, isDarkBoard);
      } else if (el.type === 'text') {
        if (editingTextId !== el.id) {
          if (el.backgroundColor && el.backgroundColor !== 'transparent') {
            ctx.save();
            ctx.fillStyle = el.backgroundColor;
            ctx.beginPath();
            ctx.roundRect(b.minX - 6, b.minY - 4, b.w + 12, b.h + 8, 8);
            ctx.fill();
            ctx.restore();
          }
          drawMultilineText(
            ctx,
            el.text || 'Tap to edit',
            (b.minX + b.maxX) / 2,
            (b.minY + b.maxY) / 2,
            Math.max(40, b.w),
            el.fontSize || 18,
            el.fontFamily || 'hand',
            el.textAlign || 'left',
            stroke,
            {
              bold: el.textBold,
              italic: el.textItalic,
              underline: el.textUnderline,
              lineHeight: el.lineHeight,
            }
          );
        }
      } else if (el.type === 'image') {
        const imgSrc = resolveElementImageSrc(el);
        if (imgSrc) {
          visibleImageSrcsRef.current?.add(imgSrc);
          let img = imageCacheRef.current.get(imgSrc);
          if (!img) {
            img = new Image();
            img.onload = () => renderCanvasRef.current();
            img.src = imgSrc;
            imageCacheRef.current.set(imgSrc, img);
          }
          if (img.complete && img.naturalWidth > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(b.minX, b.minY, b.w, b.h, 8);
            ctx.clip();
            const isCropping = croppingElementId === el.id && cropDraft !== null;
            if (isCropping && cropDraft) {
              const prevAlpha = ctx.globalAlpha;
              ctx.globalAlpha = prevAlpha * 0.32;
              ctx.drawImage(img, b.minX, b.minY, b.w, b.h);
              ctx.globalAlpha = prevAlpha;
              const cx = b.minX + cropDraft.x * b.w;
              const cy = b.minY + cropDraft.y * b.h;
              const cw = cropDraft.w * b.w;
              const ch = cropDraft.h * b.h;
              ctx.beginPath();
              ctx.rect(cx, cy, cw, ch);
              ctx.clip();
              ctx.drawImage(img, b.minX, b.minY, b.w, b.h);
            } else if (el.crop) {
              const natW = img.naturalWidth;
              const natH = img.naturalHeight;
              const sx = Math.max(0, Math.min(natW - 1, el.crop.x * natW));
              const sy = Math.max(0, Math.min(natH - 1, el.crop.y * natH));
              const sw = Math.max(1, Math.min(natW - sx, el.crop.w * natW));
              const sh = Math.max(1, Math.min(natH - sy, el.crop.h * natH));
              ctx.drawImage(img, sx, sy, sw, sh, b.minX, b.minY, b.w, b.h);
            } else {
              ctx.drawImage(img, b.minX, b.minY, b.w, b.h);
            }
            ctx.restore();
          }
        } else if (el.attachmentId) {
          ctx.save();
          ctx.fillStyle = isDarkBoard ? 'rgba(30,41,59,0.65)' : 'rgba(241,245,249,0.9)';
          ctx.strokeStyle = isDarkBoard ? '#475569' : '#cbd5e1';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(b.minX, b.minY, b.w, b.h, 8);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();
    },
    [isDarkBoard, editingTextId, croppingElementId, cropDraft]
  );

  // Render unified canvas
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;

    const width = wrapper.clientWidth;
    const height = wrapper.clientHeight;
    if (width <= 0 || height <= 0) return;
    if (wrapperRectRef.current.width !== width || wrapperRectRef.current.height !== height) {
      refreshWrapperRect();
    }

    const dpr = computeEffectiveCanvasDpr(
      width,
      height,
      window.devicePixelRatio || 1,
      perfLite || isPerfLiteActive()
    );
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      renderedBufMetaRef.current = null;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Background fill
    ctx.fillStyle = resolvedBgColor;
    ctx.fillRect(0, 0, width, height);

    const curRenderScene = sceneRef.current;

    // Reference tracing background image (supports synced attachment ID or legacy inline URL)
    const resolvedBgImgSrc =
      curRenderScene.viewBgImage ||
      (curRenderScene.viewBgAttachmentId
        ? getCachedAttachmentData(curRenderScene.viewBgAttachmentId)
        : undefined);
    if (resolvedBgImgSrc) {
      let bgImg = imageCacheRef.current.get(resolvedBgImgSrc);
      if (!bgImg) {
        bgImg = new Image();
        bgImg.onload = () => renderCanvasRef.current();
        bgImg.src = resolvedBgImgSrc;
        imageCacheRef.current.set(resolvedBgImgSrc, bgImg);
      }
      if (bgImg.complete && bgImg.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = curRenderScene.viewBgOpacity ?? 0.4;
        const scale = Math.min(width / bgImg.width, height / bgImg.height);
        const dw = bgImg.width * scale;
        const dh = bgImg.height * scale;
        ctx.drawImage(bgImg, (width - dw) / 2, (height - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    // Read-only tight inline preview fit around visible elements (never mutates scene.viewport)
    let vpX = liveViewportRef.current.x;
    let vpY = liveViewportRef.current.y;
    let zoom = liveViewportRef.current.zoom;
    if (!fullscreen) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const el of curRenderScene.elements) {
        if (hiddenLayersSet.has(el.layerId ?? 2) || !isOnActivePage(el)) continue;
        const b = getElementBounds(el);
        if (b.minX < minX) minX = b.minX;
        if (b.minY < minY) minY = b.minY;
        if (b.maxX > maxX) maxX = b.maxX;
        if (b.maxY > maxY) maxY = b.maxY;
      }
      if (Number.isFinite(minX)) {
        const fit = computePreviewBoxFit(
          { minX, minY, maxX, maxY },
          width,
          {
            pad: 16,
            topReserve: inlineZen ? 0 : PREVIEW_TOP_RESERVE_PX,
            minHeight: 96,
            maxHeight: 360,
            emptyHeight: 120,
            minScale: 0.2,
            maxScale: 1.25,
          }
        );
        const usableH = Math.max(40, height - 32 - (inlineZen ? 0 : PREVIEW_TOP_RESERVE_PX));
        const usableW = Math.max(80, width - 32);
        const rawW = Math.max(16, maxX - minX);
        const rawH = Math.max(16, maxY - minY);
        const effScale = Math.max(0.2, Math.min(1.25, Math.min(usableW / rawW, usableH / rawH)));
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        const centerY = (inlineZen ? 0 : PREVIEW_TOP_RESERVE_PX) + (height - (inlineZen ? 0 : PREVIEW_TOP_RESERVE_PX)) / 2;
        vpX = Math.round(width / 2 - cx * effScale);
        vpY = Math.round(centerY - cy * effScale);
        zoom = effScale || fit.scale;
      }
    }

    // Paper Pattern / Grid guide
    drawPaperPattern(ctx, paperPattern, width, height, vpX, vpY, zoom, isDarkBoard);

    ctx.translate(vpX, vpY);
    ctx.scale(zoom, zoom);

    if (pageMode === 'paged') {
      drawPagedPaperFrame(ctx, pageSize, isDarkBoard);
    }

    // Krita Symmetry axis guide lines
    if (symmetryMode !== 'off') {
      const symCx = (width / 2 - vpX) / zoom;
      const symCy = (height / 2 - vpY) / zoom;
      ctx.save();
      ctx.strokeStyle = isDarkBoard ? 'rgba(129, 140, 248, 0.35)' : 'rgba(99, 102, 241, 0.28)';
      ctx.lineWidth = 1.2 / zoom;
      ctx.setLineDash([6 / zoom, 4 / zoom]);
      const span = 2400;
      if (symmetryMode === 'horizontal' || symmetryMode === 'quad') {
        ctx.beginPath();
        ctx.moveTo(symCx, symCy - span);
        ctx.lineTo(symCx, symCy + span);
        ctx.stroke();
      }
      if (symmetryMode === 'vertical' || symmetryMode === 'quad') {
        ctx.beginPath();
        ctx.moveTo(symCx - span, symCy);
        ctx.lineTo(symCx + span, symCy);
        ctx.stroke();
      }
      if (
        symmetryMode === 'mandala6' ||
        symmetryMode === 'mandala8' ||
        symmetryMode === 'mandala12'
      ) {
        const spokes =
          symmetryMode === 'mandala6' ? 6 : symmetryMode === 'mandala8' ? 8 : 12;
        for (let k = 0; k < spokes; k++) {
          const a = (k * Math.PI * 2) / spokes;
          ctx.beginPath();
          ctx.moveTo(symCx, symCy);
          ctx.lineTo(symCx + Math.cos(a) * span, symCy + Math.sin(a) * span);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Draw all artwork onto offscreen elements buffer so MS Paint eraser_paint cuts cleanly without erasing grid/bg
    if (!elementsBufferCanvasRef.current) {
      elementsBufferCanvasRef.current = document.createElement('canvas');
    }
    const bufCanvas = elementsBufferCanvasRef.current;
    if (bufCanvas.width !== targetW || bufCanvas.height !== targetH) {
      bufCanvas.width = targetW;
      bufCanvas.height = targetH;
      renderedBufMetaRef.current = null;
    }
    const bCtx = bufCanvas.getContext('2d');
    const rc = getCachedRoughCanvas(bufCanvas);
    const liveDrafts: ExcaliElement[] = [];
    if (draftElement && !suppressDraftRenderRef.current) {
      liveDrafts.push(draftElement);
      if (
        draftElement.type === 'freedraw' &&
        draftElement.brushKind !== 'eraser_paint' &&
        symmetryMode !== 'off'
      ) {
        const symCx = (width / 2 - vpX) / zoom;
        const symCy = (height / 2 - vpY) / zoom;
        liveDrafts.push(
          ...buildSymmetryMirrors(draftElement, symmetryMode, symCx, symCy)
        );
      }
    }
    const liveSceneElements = curRenderScene.elements;
    const allToRender =
      liveDrafts.length > 0 ? [...liveSceneElements, ...liveDrafts] : liveSceneElements;
    const visibleEls = allToRender.filter(
      (e) => !hiddenLayersSet.has(e.layerId ?? 2) && isOnActivePage(e)
    );
    const searchMatchIdSet = new Set(searchMatches.map((m) => m.id));
    const activeSearchId = searchMatches[searchMatchIdx]?.id;

    // Viewport world bounds for culling completely off-screen elements on 1000+ stroke boards
    const safeZoom = Math.max(0.15, zoom);
    const cullPad = 140 / safeZoom;
    const viewMinX = -vpX / safeZoom - cullPad;
    const viewMaxX = (width - vpX) / safeZoom + cullPad;
    const viewMinY = -vpY / safeZoom - cullPad;
    const viewMaxY = (height - vpY) / safeZoom + cullPad;

    // Order strictly by layer rank (bottom -> top) then z-order index, keeping frames behind layer items
    // and eraser_paint masks in chronological order so Tape can be ordered above or below any item.
    const ordered = sortElementsForPaintOrder(visibleEls, layerOrderMap);
    const hasCutMasks = ordered.some((e) => e.cutMaskPoly && e.cutMaskPoly.length >= 3);
    const hiddenKey = Array.from(hiddenLayersSet).sort().join(',');

    if (bCtx) {
      if (panActiveRef.current && panCacheNeedsCaptureRef.current) {
        // Lazily snapshot bufCanvas into panCacheCanvasRef right when pan/pinch starts (saves blit on every penUp)
        if (!panCacheCanvasRef.current) {
          panCacheCanvasRef.current = document.createElement('canvas');
        }
        const pCache = panCacheCanvasRef.current;
        if (pCache.width !== targetW || pCache.height !== targetH) {
          pCache.width = targetW;
          pCache.height = targetH;
        }
        const pCtx = pCache.getContext('2d');
        if (pCtx) {
          pCtx.setTransform(1, 0, 0, 1, 0, 0);
          pCtx.clearRect(0, 0, targetW, targetH);
          pCtx.drawImage(bufCanvas, 0, 0);
          panCacheNeedsCaptureRef.current = false;
        }
      }

      if (panActiveRef.current && panCacheMetaRef.current.valid && panCacheCanvasRef.current) {
        // Fast-path during active pan/pinch: blit cached raster buffer transformed by delta with ZERO RoughJS rebuilds
        const cMeta = panCacheMetaRef.current;
        const scaleRatio = zoom / Math.max(0.01, cMeta.zoom);
        const dx = vpX - cMeta.vpX * scaleRatio;
        const dy = vpY - cMeta.vpY * scaleRatio;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.translate(dx, dy);
        ctx.scale(scaleRatio, scaleRatio);
        ctx.drawImage(panCacheCanvasRef.current, 0, 0, width, height);
        ctx.restore();
      } else {
        // Check O(1) incremental tail-append fast path when 1..8 new strokes were committed on top
        const prevMeta = renderedBufMetaRef.current;
        let topRank = -1;
        for (const r of layerOrderMap.values()) {
          if (r > topRank) topRank = r;
        }
        let didIncremental = false;
        if (
          prevMeta &&
          liveDrafts.length === 0 &&
          !hasCutMasks &&
          !prevMeta.hasCutMasks &&
          prevMeta.targetW === targetW &&
          prevMeta.targetH === targetH &&
          prevMeta.vpX === vpX &&
          prevMeta.vpY === vpY &&
          prevMeta.zoom === zoom &&
          prevMeta.bg === resolvedBgColor &&
          prevMeta.hiddenKey === hiddenKey &&
          prevMeta.activePageId === activePageId &&
          prevMeta.pageMode === pageMode &&
          prevMeta.editingTextId === editingTextId &&
          prevMeta.croppingElementId === croppingElementId &&
          prevMeta.elements.length === liveSceneElements.length &&
          prevMeta.elements === liveSceneElements &&
          prevMeta.hasCutMasks === hasCutMasks
        ) {
          didIncremental = true;
        } else if (
          prevMeta &&
          liveDrafts.length === 0 &&
          !hasCutMasks &&
          !prevMeta.hasCutMasks &&
          prevMeta.targetW === targetW &&
          prevMeta.targetH === targetH &&
          prevMeta.vpX === vpX &&
          prevMeta.vpY === vpY &&
          prevMeta.zoom === zoom &&
          prevMeta.bg === resolvedBgColor &&
          prevMeta.hiddenKey === hiddenKey &&
          prevMeta.activePageId === activePageId &&
          prevMeta.pageMode === pageMode &&
          prevMeta.editingTextId === editingTextId &&
          prevMeta.croppingElementId === croppingElementId &&
          prevMeta.elements.length > 0 &&
          liveSceneElements.length > prevMeta.elements.length &&
          liveSceneElements.length <= prevMeta.elements.length + 8
        ) {
          let prefixMatch = true;
          for (let i = 0; i < prevMeta.elements.length; i++) {
            if (liveSceneElements[i] !== prevMeta.elements[i]) {
              prefixMatch = false;
              break;
            }
          }
          if (prefixMatch) {
            const tail = liveSceneElements.slice(prevMeta.elements.length);
            const allTailSafeOnTop = tail.every(
              (el) =>
                !hiddenLayersSet.has(el.layerId ?? 2) &&
                isOnActivePage(el) &&
                el.type !== 'frame' &&
                el.brushKind !== 'eraser_paint' &&
                (!el.blendMode || el.blendMode === 'normal') &&
                (layerOrderMap.get(el.layerId ?? 2) ?? topRank) >= prevMeta.topRank
            );
            if (allTailSafeOnTop) {
              bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
              bCtx.translate(vpX, vpY);
              bCtx.scale(zoom, zoom);
              for (const el of tail) {
                drawElementOnCtx(bCtx, rc, el, resolvedBgColor);
              }
              didIncremental = true;
            }
          }
        }

        if (!didIncremental) {
          const activeImgSet = new Set<string>();
          if (resolvedBgImgSrc) activeImgSet.add(resolvedBgImgSrc);
          visibleImageSrcsRef.current = activeImgSet;
          bCtx.setTransform(1, 0, 0, 1, 0, 0);
          bCtx.clearRect(0, 0, targetW, targetH);
          if (hasCutMasks) {
            // Per-layer compositing so MS Paint cutMaskPoly holes punch ONLY their owning unlocked layer
            if (!layerMaskCanvasRef.current) {
              layerMaskCanvasRef.current = document.createElement('canvas');
            }
            const lCanvas = layerMaskCanvasRef.current;
            if (lCanvas.width !== targetW || lCanvas.height !== targetH) {
              lCanvas.width = targetW;
              lCanvas.height = targetH;
            }
            const lCtx = lCanvas.getContext('2d');
            if (lCtx) {
              const lRc = getCachedRoughCanvas(lCanvas);
              const buckets = new Map<ExcaliLayerId, ExcaliElement[]>();
              for (const el of ordered) {
                const lid = el.layerId ?? 2;
                let arr = buckets.get(lid);
                if (!arr) {
                  arr = [];
                  buckets.set(lid, arr);
                }
                arr.push(el);
              }
              for (const [, layerEls] of buckets) {
                lCtx.setTransform(1, 0, 0, 1, 0, 0);
                lCtx.clearRect(0, 0, targetW, targetH);
                lCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
                lCtx.translate(vpX, vpY);
                lCtx.scale(zoom, zoom);
                for (const el of layerEls) {
                  const eb = getElementBounds(el);
                  if (eb.maxX < viewMinX || eb.minX > viewMaxX || eb.maxY < viewMinY || eb.minY > viewMaxY) {
                    continue;
                  }
                  drawElementOnCtx(lCtx, lRc, el, resolvedBgColor);
                }
                bCtx.setTransform(1, 0, 0, 1, 0, 0);
                bCtx.drawImage(lCanvas, 0, 0);
              }
            } else {
              bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
              bCtx.translate(vpX, vpY);
              bCtx.scale(zoom, zoom);
              for (const el of ordered) {
                const eb = getElementBounds(el);
                if (eb.maxX < viewMinX || eb.minX > viewMaxX || eb.maxY < viewMinY || eb.minY > viewMaxY) {
                  continue;
                }
                drawElementOnCtx(bCtx, rc, el, resolvedBgColor);
              }
            }
          } else {
            bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            bCtx.translate(vpX, vpY);
            bCtx.scale(zoom, zoom);
            for (const el of ordered) {
              const eb = getElementBounds(el);
              if (eb.maxX < viewMinX || eb.minX > viewMaxX || eb.maxY < viewMinY || eb.minY > viewMaxY) {
                continue;
              }
              drawElementOnCtx(bCtx, rc, el, resolvedBgColor);
            }
          }
          visibleImageSrcsRef.current = null;
          if (!croppingElementId) {
            imageCacheRef.current.releaseOffscreen(activeImgSet);
          }
        }

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(bufCanvas, 0, 0);
        ctx.restore();

        if (!panActiveRef.current && liveDrafts.length === 0) {
          let maxPresentRank = 0;
          for (const el of ordered) {
            const rk = layerOrderMap.get(el.layerId ?? 2) ?? 0;
            if (rk > maxPresentRank) maxPresentRank = rk;
          }
          renderedBufMetaRef.current = {
            elements: liveSceneElements,
            targetW,
            targetH,
            vpX,
            vpY,
            zoom,
            bg: resolvedBgColor,
            hiddenKey,
            activePageId,
            pageMode,
            editingTextId,
            croppingElementId,
            hasCutMasks,
            hasHiddenOrLocked: hiddenLayersSet.size > 0,
            topRank: maxPresentRank,
          };
          panCacheMetaRef.current = { vpX, vpY, zoom, valid: true };
          panCacheNeedsCaptureRef.current = true;
        }
      }
    } else {
      const fallbackRc = getCachedRoughCanvas(canvas);
      for (const el of ordered) {
        drawElementOnCtx(ctx, fallbackRc, el, resolvedBgColor);
      }
    }

    for (const el of ordered) {
      if (searchMatchIdSet.has(el.id)) {
        const b = getElementBounds(el);
        ctx.save();
        ctx.strokeStyle = el.id === activeSearchId ? '#f59e0b' : 'rgba(245,158,11,0.55)';
        ctx.lineWidth = el.id === activeSearchId ? 3 / zoom : 2 / zoom;
        ctx.strokeRect(b.minX - 6, b.minY - 6, b.w + 12, b.h + 12);
        ctx.restore();
      }
    }

    // Selection bounding box, 8 resize handles & rotate knob: ONLY shown when using a Selection tool (never after drawing!)
    if (selectedIds.length > 0 && SELECT_TOOLS.has(tool) && !effectiveReadOnly) {
      const selectedEls = visibleEls.filter(
        (e) => selectedIds.includes(e.id) && e.brushKind !== 'eraser_paint'
      );
      for (const sel of selectedEls) {
        const b = getElementBounds(sel);
        ctx.save();
        if (sel.angle) {
          const rcx = (b.minX + b.maxX) / 2;
          const rcy = (b.minY + b.maxY) / 2;
          ctx.translate(rcx, rcy);
          ctx.rotate(sel.angle);
          ctx.translate(-rcx, -rcy);
        }
        ctx.strokeStyle = selectedEls.length > 1 ? 'rgba(99,102,241,0.5)' : '#6366f1';
        ctx.lineWidth = (selectedEls.length > 1 ? 1 : 1.5) / zoom;
        ctx.setLineDash([4 / zoom, 3 / zoom]);
        ctx.strokeRect(b.minX - 4 / zoom, b.minY - 4 / zoom, b.w + 8 / zoom, b.h + 8 / zoom);
        ctx.restore();
      }

      const unlockedSelected = selectedEls.filter((e) => !isElementLocked(e));
      const handleBox =
        unlockedSelected.length === 1
          ? getElementBounds(unlockedSelected[0])
          : getUnionBounds(unlockedSelected);

      if (handleBox) {
        const singleAngle =
          unlockedSelected.length === 1 ? unlockedSelected[0].angle || 0 : 0;
        const hCx = (handleBox.minX + handleBox.maxX) / 2;
        const hCy = (handleBox.minY + handleBox.maxY) / 2;
        ctx.save();
        if (singleAngle) {
          ctx.translate(hCx, hCy);
          ctx.rotate(singleAngle);
          ctx.translate(-hCx, -hCy);
        }
        if (unlockedSelected.length > 1) {
          ctx.strokeStyle = '#4f46e5';
          ctx.lineWidth = 1.6 / zoom;
          ctx.setLineDash([5 / zoom, 4 / zoom]);
          ctx.strokeRect(
            handleBox.minX - 5 / zoom,
            handleBox.minY - 5 / zoom,
            handleBox.w + 10 / zoom,
            handleBox.h + 10 / zoom
          );
          ctx.setLineDash([]);
        }
        const handles = getResizeHandles(handleBox);
        const hs = 10 / zoom;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#4f46e5';
        ctx.lineWidth = 2 / zoom;
        for (const h of handles) {
          ctx.beginPath();
          ctx.roundRect(h.x - hs / 2, h.y - hs / 2, hs, hs, 2.5 / zoom);
          ctx.fill();
          ctx.stroke();
        }
        // Top-center rotation handle stem + circular knob
        const rotHandleY = handleBox.minY - 26 / zoom;
        ctx.beginPath();
        ctx.moveTo(hCx, handleBox.minY - 4 / zoom);
        ctx.lineTo(hCx, rotHandleY);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(hCx, rotHandleY, 6 / zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Marquee rectangular selection box
    if (marquee) {
      const mx = Math.min(marquee.x1, marquee.x2);
      const my = Math.min(marquee.y1, marquee.y2);
      const mw = Math.abs(marquee.x2 - marquee.x1);
      const mh = Math.abs(marquee.y2 - marquee.y1);
      ctx.save();
      ctx.fillStyle = 'rgba(99, 102, 241, 0.1)';
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = 1.2 / zoom;
      ctx.setLineDash([4 / zoom, 3 / zoom]);
      ctx.fillRect(mx, my, mw, mh);
      ctx.strokeRect(mx, my, mw, mh);
      ctx.restore();
    }

    // Free-form Lasso / MS Paint Free Selection loop
    if (lassoPoints && lassoPoints.length > 1) {
      const isCutMode = tool === 'free_select';
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(lassoPoints[0].x, lassoPoints[0].y);
      for (let i = 1; i < lassoPoints.length; i++) {
        ctx.lineTo(lassoPoints[i].x, lassoPoints[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = isCutMode ? 'rgba(244, 63, 94, 0.12)' : 'rgba(99, 102, 241, 0.12)';
      ctx.fill();
      ctx.strokeStyle = isCutMode ? '#e11d48' : '#4f46e5';
      ctx.lineWidth = 1.6 / zoom;
      ctx.setLineDash([5 / zoom, 4 / zoom]);
      ctx.stroke();
      ctx.restore();
    }

    // Active floating MS Paint cutout dashed outline (shown until tapped outside to place)
    if (floatingCutoutId && !effectiveReadOnly) {
      const cutEl = visibleEls.find((e) => e.id === floatingCutoutId);
      if (cutEl && cutEl.cutoutPoly && cutEl.cutoutPoly.length >= 3) {
        const cb = getElementBounds(cutEl);
        ctx.save();
        if (cutEl.angle || cutEl.flipX || cutEl.flipY) {
          const rcx = (cb.minX + cb.maxX) / 2;
          const rcy = (cb.minY + cb.maxY) / 2;
          ctx.translate(rcx, rcy);
          if (cutEl.angle) ctx.rotate(cutEl.angle);
          if (cutEl.flipX || cutEl.flipY) ctx.scale(cutEl.flipX ? -1 : 1, cutEl.flipY ? -1 : 1);
          ctx.translate(-rcx, -rcy);
        }
        ctx.beginPath();
        ctx.moveTo(cutEl.x + cutEl.cutoutPoly[0].x, cutEl.y + cutEl.cutoutPoly[0].y);
        for (let i = 1; i < cutEl.cutoutPoly.length; i++) {
          ctx.lineTo(cutEl.x + cutEl.cutoutPoly[i].x, cutEl.y + cutEl.cutoutPoly[i].y);
        }
        ctx.closePath();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2 / zoom;
        ctx.stroke();
        ctx.strokeStyle = '#e11d48';
        ctx.lineWidth = 1.5 / zoom;
        ctx.setLineDash([5 / zoom, 4 / zoom]);
        ctx.stroke();
        ctx.restore();
      }
    }

    // MS Paint Magnifier drag-zoom box
    if (magnifierBox) {
      const mx = Math.min(magnifierBox.x1, magnifierBox.x2);
      const my = Math.min(magnifierBox.y1, magnifierBox.y2);
      const mw = Math.abs(magnifierBox.x2 - magnifierBox.x1);
      const mh = Math.abs(magnifierBox.y2 - magnifierBox.y1);
      ctx.save();
      ctx.fillStyle = 'rgba(14, 165, 233, 0.12)';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.5 / zoom;
      ctx.setLineDash([4 / zoom, 3 / zoom]);
      ctx.fillRect(mx, my, mw, mh);
      ctx.strokeRect(mx, my, mw, mh);
      ctx.restore();
    }

    // MS Paint Multi-Vertex Polygon draft
    if (polygonDraftPts && polygonDraftPts.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(polygonDraftPts[0].x, polygonDraftPts[0].y);
      for (let i = 1; i < polygonDraftPts.length; i++) {
        ctx.lineTo(polygonDraftPts[i].x, polygonDraftPts[i].y);
      }
      ctx.strokeStyle = resolveDisplayColor(styleDefaults.strokeColor, isDarkBoard);
      ctx.lineWidth = Math.max(1.5, styleDefaults.strokeWidth) / zoom;
      ctx.setLineDash([4 / zoom, 3 / zoom]);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < polygonDraftPts.length; i++) {
        ctx.beginPath();
        ctx.arc(polygonDraftPts[i].x, polygonDraftPts[i].y, (i === 0 ? 5.5 : 3.5) / zoom, 0, Math.PI * 2);
        ctx.fillStyle = i === 0 ? '#10b981' : '#ffffff';
        ctx.strokeStyle = '#4f46e5';
        ctx.lineWidth = 1.5 / zoom;
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Laser pointer fading trail
    const now = Date.now();
    const trail = laserTrailRef.current.filter((p) => now - p.t < 750);
    laserTrailRef.current = trail;
    if (trail.length > 1) {
      const hex = /^#[0-9a-f]{6}$/i.test(laserColor) ? laserColor : '#ef4444';
      const lr = parseInt(hex.slice(1, 3), 16);
      const lg = parseInt(hex.slice(3, 5), 16);
      const lb = parseInt(hex.slice(5, 7), 16);
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < trail.length; i++) {
        const age = (now - trail[i].t) / 750;
        const alpha = Math.max(0, 1 - age);
        ctx.strokeStyle = `rgba(${lr}, ${lg}, ${lb}, ${alpha})`;
        ctx.lineWidth = (laserWidthPx * alpha + 1) / zoom;
        ctx.beginPath();
        ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
        ctx.lineTo(trail[i].x, trail[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Highlight source device when linking Packet Tracer cables
    if (tool === 'net_cable' && cableSourceId && !effectiveReadOnly) {
      const srcEl = visibleEls.find((e) => e.id === cableSourceId);
      if (srcEl) {
        const sb = getElementBounds(srcEl);
        ctx.save();
        ctx.strokeStyle = NETWORK_CABLE_META[activeCableKind].color;
        ctx.lineWidth = 2.4 / zoom;
        ctx.setLineDash([5 / zoom, 3 / zoom]);
        ctx.strokeRect(sb.minX - 6 / zoom, sb.minY - 6 / zoom, sb.w + 12 / zoom, sb.h + 12 / zoom);
        ctx.restore();
      }
    }

    // Eraser circular size guide is rendered inside ToolCursorIcon (direct DOM, zero main-canvas redraw on hover)

    // Canva-style smart alignment guides, diagonal 45° hints, equal spacing & dimension matches
    if (smartAlignRef.current && !effectiveReadOnly) {
      drawSmartAlignOverlays(ctx, smartAlignRef.current, zoom);
    }

    // INK-4: Interactive Image Crop Frame & 4 Corner Drag Handles
    if (croppingElementId && cropDraft && !effectiveReadOnly) {
      const cropEl = visibleEls.find((e) => e.id === croppingElementId);
      if (cropEl) {
        const cb = getElementBounds(cropEl);
        const cx0 = cb.minX + cropDraft.x * cb.w;
        const cy0 = cb.minY + cropDraft.y * cb.h;
        const cw = cropDraft.w * cb.w;
        const ch = cropDraft.h * cb.h;
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2 / zoom;
        ctx.setLineDash([5 / zoom, 3 / zoom]);
        ctx.strokeRect(cx0, cy0, cw, ch);
        ctx.setLineDash([]);
        const chSize = 11 / zoom;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2 / zoom;
        for (const [hx, hy] of [
          [cx0, cy0],
          [cx0 + cw, cy0],
          [cx0 + cw, cy0 + ch],
          [cx0, cy0 + ch],
        ]) {
          ctx.beginPath();
          ctx.roundRect(hx - chSize / 2, hy - chSize / 2, chSize, chSize, 2.5 / zoom);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    ctx.restore();
  }, [
    scene,
    draftElement,
    selectedIds,
    marquee,
    lassoPoints,
    polygonDraftPts,
    magnifierBox,
    styleDefaults.strokeColor,
    styleDefaults.strokeWidth,
    resolvedBgColor,
    isDarkBoard,
    effectiveReadOnly,
    searchMatches,
    searchMatchIdx,
    paperPattern,
    symmetryMode,
    hiddenLayersSet,
    layerOrderMap,
    isElementLocked,
    croppingElementId,
    cropDraft,
    drawElementOnCtx,
    tool,
    cableSourceId,
    activeCableKind,
    eraserPressure,
    eraserSize,
    eraseMode,
    laserColor,
    laserWidthPx,
    perfLite,
    pageMode,
    pageSize,
    isOnActivePage,
    floatingCutoutId,
  ]);

  const renderLiveStrokeOverlay = useCallback(() => {
    const liveCanvas = liveStrokeCanvasRef.current;
    const wrap = wrapperRef.current;
    if (!liveCanvas || !wrap) return;
    const cachedRect = wrapperRectRef.current;
    const width = Math.max(1, Math.round((cachedRect.width > 0 ? cachedRect.width : wrap.clientWidth) || 600));
    const height = Math.max(1, Math.round((cachedRect.height > 0 ? cachedRect.height : wrap.clientHeight) || 420));
    const dpr = computeEffectiveCanvasDpr(
      width,
      height,
      window.devicePixelRatio || 1,
      perfLite || isPerfLiteActive()
    );
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    let sizeChanged = false;
    if (liveCanvas.width !== targetW || liveCanvas.height !== targetH) {
      liveCanvas.width = targetW;
      liveCanvas.height = targetH;
      sizeChanged = true;
      liveDirtyRectRef.current = null;
    }
    const ctx =
      liveCanvas.getContext('2d', { desynchronized: true } as CanvasRenderingContext2DSettings) ||
      liveCanvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const prevDirty = liveDirtyRectRef.current;
    if (sizeChanged) {
      liveHasInkRef.current = false;
    } else if (liveHasInkRef.current) {
      if (prevDirty) {
        ctx.clearRect(
          Math.max(0, Math.floor(prevDirty.x * dpr)),
          Math.max(0, Math.floor(prevDirty.y * dpr)),
          Math.min(targetW, Math.ceil(prevDirty.w * dpr)),
          Math.min(targetH, Math.ceil(prevDirty.h * dpr))
        );
      } else {
        ctx.clearRect(0, 0, targetW, targetH);
      }
      liveHasInkRef.current = false;
    }
    liveDirtyRectRef.current = null;

    const draft = draftElementRef.current;
    const loopPts = liveLassoPointsRef.current;
    if (!draft && (!loopPts || loopPts.length < 2)) return;

    const { x: vpX, y: vpY, zoom } = liveViewportRef.current;
    const mirDrafts: ExcaliElement[] = [];
    if (draft && draft.type === 'freedraw' && draft.brushKind !== 'eraser_paint' && symmetryMode !== 'off') {
      const symCx = (width / 2 - vpX) / zoom;
      const symCy = (height / 2 - vpY) / zoom;
      mirDrafts.push(...buildSymmetryMirrors(draft, symmetryMode, symCx, symCy));
    }

    // Track tight dirty bounding box in CSS pixels for the next clear
    let dMinX = Infinity;
    let dMinY = Infinity;
    let dMaxX = -Infinity;
    let dMaxY = -Infinity;
    const includeWorldBox = (b: BoundsBox, padPx: number) => {
      const sx1 = b.minX * zoom + vpX - padPx;
      const sy1 = b.minY * zoom + vpY - padPx;
      const sx2 = b.maxX * zoom + vpX + padPx;
      const sy2 = b.maxY * zoom + vpY + padPx;
      if (sx1 < dMinX) dMinX = sx1;
      if (sy1 < dMinY) dMinY = sy1;
      if (sx2 > dMaxX) dMaxX = sx2;
      if (sy2 > dMaxY) dMaxY = sy2;
    };
    if (draft) {
      const padScreen = Math.max(24, (draft.strokeWidth || 4) * 3 * zoom + 18);
      includeWorldBox(getElementBounds(draft), padScreen);
      for (const m of mirDrafts) includeWorldBox(getElementBounds(m), padScreen);
    }
    if (loopPts && loopPts.length > 0) {
      const lb = computePolygonBounds(loopPts);
      includeWorldBox({ minX: lb.minX, minY: lb.minY, maxX: lb.maxX, maxY: lb.maxY, w: lb.width, h: lb.height }, 24);
    }
    if (Number.isFinite(dMinX)) {
      const cx = Math.max(0, Math.floor(dMinX));
      const cy = Math.max(0, Math.floor(dMinY));
      const cw = Math.max(1, Math.min(width - cx, Math.ceil(dMaxX) - cx));
      const ch = Math.max(1, Math.min(height - cy, Math.ceil(dMaxY) - cy));
      liveDirtyRectRef.current = { x: cx, y: cy, w: cw, h: ch };
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(vpX, vpY);
    ctx.scale(zoom, zoom);

    if (draft) {
      if (draft.brushKind === 'eraser_paint') {
        const pts = draft.points || [];
        if (pts.length > 0) {
          ctx.save();
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(4, draft.strokeWidth);
          ctx.beginPath();
          ctx.moveTo(draft.x + pts[0].x, draft.y + pts[0].y);
          for (let i = 1; i < pts.length; i++) {
            ctx.lineTo(draft.x + pts[i].x, draft.y + pts[i].y);
          }
          ctx.stroke();
          ctx.restore();
        }
      } else {
        const rc =
          draft.type === 'freedraw'
            ? (null as unknown as ReturnType<typeof rough.canvas>)
            : getCachedRoughCanvas(liveCanvas);
        drawElementOnCtx(ctx, rc, draft, resolvedBgColor);
        for (const mirror of mirDrafts) {
          drawElementOnCtx(ctx, rc, mirror, resolvedBgColor);
        }
      }
    }

    if (loopPts && loopPts.length > 1) {
      const isCutMode = tool === 'free_select';
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(loopPts[0].x, loopPts[0].y);
      for (let i = 1; i < loopPts.length; i++) {
        ctx.lineTo(loopPts[i].x, loopPts[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = isCutMode ? 'rgba(244, 63, 94, 0.12)' : 'rgba(99, 102, 241, 0.12)';
      ctx.fill();
      ctx.strokeStyle = isCutMode ? '#e11d48' : '#4f46e5';
      ctx.lineWidth = 1.6 / zoom;
      ctx.setLineDash([5 / zoom, 4 / zoom]);
      ctx.stroke();
      ctx.restore();
    }
    liveHasInkRef.current = true;
    ctx.restore();
  }, [drawElementOnCtx, getCachedRoughCanvas, perfLite, resolvedBgColor, symmetryMode, tool]);

  const scheduleLiveStrokeOverlay = useCallback(() => {
    if (liveStrokeRafRef.current !== null) return;
    liveStrokeRafRef.current = window.requestAnimationFrame(() => {
      liveStrokeRafRef.current = null;
      renderLiveStrokeOverlay();
    });
  }, [renderLiveStrokeOverlay]);

  const clearLiveStrokeOverlay = useCallback(() => {
    draftElementRef.current = null;
    liveLassoPointsRef.current = null;
    if (liveStrokeRafRef.current !== null) {
      window.cancelAnimationFrame(liveStrokeRafRef.current);
      liveStrokeRafRef.current = null;
    }
    const liveCanvas = liveStrokeCanvasRef.current;
    if (liveCanvas && liveHasInkRef.current) {
      const ctx =
        liveCanvas.getContext('2d', { desynchronized: true } as CanvasRenderingContext2DSettings) ||
        liveCanvas.getContext('2d');
      if (ctx) {
        const prevDirty = liveDirtyRectRef.current;
        const wrap = wrapperRef.current;
        const dpr = wrap
          ? computeEffectiveCanvasDpr(
              wrapperRectRef.current.width || wrap.clientWidth || 1,
              wrapperRectRef.current.height || wrap.clientHeight || 1,
              window.devicePixelRatio || 1,
              perfLite || isPerfLiteActive()
            )
          : 1;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (prevDirty) {
          ctx.clearRect(
            Math.max(0, Math.floor(prevDirty.x * dpr)),
            Math.max(0, Math.floor(prevDirty.y * dpr)),
            Math.min(liveCanvas.width, Math.ceil(prevDirty.w * dpr)),
            Math.min(liveCanvas.height, Math.ceil(prevDirty.h * dpr))
          );
        } else {
          ctx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
        }
      }
    }
    liveHasInkRef.current = false;
    liveDirtyRectRef.current = null;
  }, [perfLite]);

  const renderCanvasRef = useRef(renderCanvas);
  renderCanvasRef.current = renderCanvas;

  const scheduleLiveRender = useCallback(() => {
    if (panRafRef.current !== null) return;
    panRafRef.current = window.requestAnimationFrame(() => {
      panRafRef.current = null;
      const g = rulerSvgGroupRef.current;
      if (g) {
        const vp = liveViewportRef.current;
        g.setAttribute('transform', `translate(${vp.x}, ${vp.y}) scale(${vp.zoom})`);
      }
      renderCanvasRef.current();
    });
  }, []);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  useEffect(() => {
    if (
      scene.viewBgAttachmentId &&
      !scene.viewBgImage &&
      !getCachedAttachmentData(scene.viewBgAttachmentId)
    ) {
      subscribeAttachmentLoad(scene.viewBgAttachmentId, () => renderCanvasRef.current());
    }
    for (const el of scene.elements) {
      if (
        el.type === 'image' &&
        el.attachmentId &&
        !el.imageDataUrl &&
        !getCachedAttachmentData(el.attachmentId)
      ) {
        subscribeAttachmentLoad(el.attachmentId, () => renderCanvasRef.current());
      }
    }
  }, [scene.elements, scene.viewBgAttachmentId, scene.viewBgImage]);

  useEffect(() => {
    if (!minimapOpen || zenMode) return;
    const cvs = minimapCanvasRef.current;
    const wrap = wrapperRef.current;
    if (!cvs || !wrap) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    const mapW = 128;
    const mapH = 88;
    const els = scene.elements.filter(
      (el) => !hiddenLayersSet.has(el.layerId ?? 2) && el.brushKind !== 'eraser_paint' && isOnActivePage(el)
    );
    const geo = computeMinimapGeometry(
      els,
      scene.viewport,
      wrap.clientWidth || 600,
      wrap.clientHeight || 420,
      mapW,
      mapH
    );
    ctx.clearRect(0, 0, mapW, mapH);
    ctx.fillStyle = isDarkBoard ? '#0f172a' : '#f8fafc';
    ctx.fillRect(0, 0, mapW, mapH);
    if (pageMode === 'paged') {
      const dim = PAGE_SIZE_PX[pageSize] ?? PAGE_SIZE_PX.a4;
      ctx.strokeStyle = isDarkBoard ? 'rgba(148,163,184,0.45)' : 'rgba(100,116,139,0.4)';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        geo.offsetX + (0 - geo.worldMinX) * geo.scale,
        geo.offsetY + (0 - geo.worldMinY) * geo.scale,
        dim.w * geo.scale,
        dim.h * geo.scale
      );
    }
    ctx.fillStyle = isDarkBoard ? '#94a3b8' : '#475569';
    for (const el of els) {
      const rx = geo.offsetX + (el.x - geo.worldMinX) * geo.scale;
      const ry = geo.offsetY + (el.y - geo.worldMinY) * geo.scale;
      const rw = Math.max(1.5, Math.abs(el.width || 4) * geo.scale);
      const rh = Math.max(1.5, Math.abs(el.height || 4) * geo.scale);
      ctx.fillRect(rx, ry, rw, rh);
    }
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 1.5;
    ctx.fillStyle = 'rgba(99,102,241,0.14)';
    ctx.fillRect(geo.viewRect.x, geo.viewRect.y, geo.viewRect.w, geo.viewRect.h);
    ctx.strokeRect(geo.viewRect.x, geo.viewRect.y, geo.viewRect.w, geo.viewRect.h);
  }, [minimapOpen, zenMode, scene, hiddenLayersSet, isOnActivePage, isDarkBoard, pageMode, pageSize]);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    let rafId = 0;
    const scheduleRedraw = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        renderCanvasRef.current();
      });
    };
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleRedraw) : null;
    ro?.observe(wrapper);
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    vv?.addEventListener('resize', scheduleRedraw);
    window.addEventListener('resize', scheduleRedraw);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      vv?.removeEventListener('resize', scheduleRedraw);
      window.removeEventListener('resize', scheduleRedraw);
    };
  }, []);

  useEffect(() => {
    if (tool !== 'laser') return;
    let raf = 0;
    const tick = () => {
      if (laserTrailRef.current.length > 0) {
        renderCanvasRef.current();
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [tool]);

  // Pointer interaction state machine
  const interactionRef = useRef<
    | null
    | { mode: 'pan'; startX: number; startY: number; origVpX: number; origVpY: number }
    | {
        mode: 'draw';
        startWorld: ExcaliPoint;
        element: ExcaliElement;
        rawFreehandSnapshot?: ExcaliElement;
      }
    | {
        mode: 'move';
        startWorld: ExcaliPoint;
        startScreenX: number;
        startScreenY: number;
        origUnion: BoundsBox | null;
        origElements: Map<string, ExcaliElement>;
        moved: boolean;
      }
    | {
        mode: 'resize';
        handle: ResizeHandle;
        startWorld: ExcaliPoint;
        origBounds: BoundsBox;
        origElements: Map<string, ExcaliElement>;
      }
    | {
        mode: 'rotate';
        center: ExcaliPoint;
        startAngle: number;
        origElements: Map<string, ExcaliElement>;
      }
    | { mode: 'marquee'; startWorld: ExcaliPoint }
    | { mode: 'lasso'; points: ExcaliPoint[] }
    | { mode: 'free_select'; points: ExcaliPoint[] }
    | { mode: 'magnifier'; startWorld: ExcaliPoint; startClientX: number; startClientY: number }
    | { mode: 'erase'; erasedIds: Set<string>; origElements: ExcaliElement[] }
    | { mode: 'paint_erase'; element: ExcaliElement }
    | { mode: 'laser' }
    | {
        mode: 'crop';
        elId: string;
        handle: 'nw' | 'ne' | 'se' | 'sw' | 'move';
        startWorld: ExcaliPoint;
        origCrop: ExcaliImageCrop;
        bounds: BoundsBox;
      }
    | {
        mode: 'drag_ruler';
        startWorld: ExcaliPoint;
        startClientX: number;
        startClientY: number;
        origPos: { x: number; y: number };
      }
    | {
        mode: 'rotate_ruler';
        center: { x: number; y: number };
        startAngleRad: number;
        origAngle: number;
      }
    | {
        mode: 'resize_ruler';
        center: { x: number; y: number };
        rulerKind: RulerToolKind;
      }
  >(null);

  const trySnapCurrentStrokeToShape = useCallback(() => {
    if (rulerMode !== 'off') return;
    const inter = interactionRef.current;
    if (
      !inter ||
      inter.mode !== 'draw' ||
      inter.rawFreehandSnapshot ||
      inter.element.type !== 'freedraw' ||
      !inter.element.points
    ) {
      return;
    }
    const rawEl = inter.element;
    const rawPts = rawEl.points;
    if (!rawPts) return;
    if (holdToErase && rawPts.length <= 4) {
      const targetPt = { x: rawEl.x, y: rawEl.y };
      const pad = Math.max(8, eraserSize / (2 * Math.max(0.25, liveViewportRef.current.zoom)));
      const hit = [...sceneRef.current.elements].reverse().find((cand) => {
        if (isElementLocked(cand)) return false;
        if (eraseHighlighterOnly && cand.brushKind !== 'highlighter') return false;
        if (eraseTapeOnly && cand.brushKind !== 'tape') return false;
        return hitTestElement(cand, targetPt.x, targetPt.y, pad);
      });
      if (hit) {
        interactionRef.current = null;
        draftElementRef.current = null;
        clearLiveStrokeOverlay();
        setIsActivelyDrawing(false);
        commitElements(sceneRef.current.elements.filter((cand) => cand.id !== hit.id));
        showToast('Erased on hold');
        return;
      }
    }
    if (!shapeRecognition || rawPts.length < 5) {
      return;
    }
    const absPts = rawPts.map((p) => ({
      x: rawEl.x + p.x,
      y: rawEl.y + p.y,
    }));
    const recognized = recognizeDrawnShape(absPts, rawEl);
    if (!recognized) return;
    const rb = getElementBounds(rawEl);
    const normalizedRaw: ExcaliElement = {
      ...rawEl,
      x: rb.minX,
      y: rb.minY,
      width: rb.w,
      height: rb.h,
      points: rawPts.map((p) =>
        sanitizeExcaliPoint({
          x: rawEl.x + p.x - rb.minX,
          y: rawEl.y + p.y - rb.minY,
          ...(typeof p.p === 'number' ? { p: p.p } : {}),
          ...(typeof p.t === 'number' ? { t: p.t } : {}),
        })
      ),
    };
    inter.rawFreehandSnapshot = normalizedRaw;
    inter.element = recognized.element;
    draftElementRef.current = recognized.element;
    renderLiveStrokeOverlay();
  }, [
    renderLiveStrokeOverlay,
    clearLiveStrokeOverlay,
    holdToErase,
    shapeRecognition,
    eraserSize,
    isElementLocked,
    eraseHighlighterOnly,
    eraseTapeOnly,
    commitElements,
    showToast,
    rulerMode,
  ]);

  const activateRulerMode = useCallback(
    (nextMode: RulerToolKind) => {
      if (nextMode !== 'off') {
        lastRulerModeRef.current = nextMode;
      }
      setRulerMode(nextMode);
      if (nextMode !== 'off' && !rulerPos) {
        setRulerPos(getViewportCenterWorld());
      }
    },
    [rulerPos, getViewportCenterWorld]
  );

  const commitTextEdit = useCallback(() => {
    if (!editingTextId) return;
    const val = editingTextValue;
    const target = sceneRef.current.elements.find((e) => e.id === editingTextId);
    if (target) {
      if (target.type === 'text' && !val.trim()) {
        commitElements(sceneRef.current.elements.filter((e) => e.id !== editingTextId));
      } else if (target.type === 'card') {
        const parts = val.split('\n');
        commitElements(
          sceneRef.current.elements.map((e) =>
            e.id === editingTextId
              ? { ...e, text: parts[0] || 'Card Title', cardBody: parts.slice(1).join('\n') }
              : e
          )
        );
      } else {
        const fs = target.fontSize || 16;
        const measured = measureMultilineText(
          val,
          fs,
          target.fontFamily || 'hand',
          80,
          Math.max(260, target.width || 360)
        );
        commitElements(
          sceneRef.current.elements.map((e) =>
            e.id === editingTextId
              ? {
                  ...e,
                  text: val,
                  ...(e.type === 'text'
                    ? {
                        width: Math.max(target.width || 80, measured.width),
                        height: Math.max(36, measured.height),
                      }
                    : {}),
                }
              : e
          )
        );
      }
    }
    setEditingTextId(null);
    setEditingTextValue('');
  }, [editingTextId, editingTextValue, commitElements]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (hoverCursorRafRef.current !== null) {
      window.cancelAnimationFrame(hoverCursorRafRef.current);
      hoverCursorRafRef.current = null;
    }
    pendingHoverEventRef.current = null;
    refreshWrapperRect();
    clearLongPressTimer();
    if (holdActionMenu) setHoldActionMenu(null);
    smartAlignRef.current = null;
    if (openMenu) setOpenMenu(null);
    if (penBoxPopoverOpen) setPenBoxPopoverOpen(false);
    if (editingTextId) {
      commitTextEdit();
    }

    // INK-1: Track active stylus and multi-touch pointers for palm rejection & pinch-zoom/pan
    if (e.pointerType === 'pen') {
      activePenPointerIdRef.current = e.pointerId;
    }
    if (e.pointerType === 'touch') {
      touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPointersRef.current.size >= 2) {
        const pts2 = Array.from(touchPointersRef.current.values());
        const midX = (pts2[0].x + pts2[1].x) / 2;
        const midY = (pts2[0].y + pts2[1].y) / 2;
        const dist = Math.hypot(pts2[1].x - pts2[0].x, pts2[1].y - pts2[0].y);
        clearRulerHoldTimer();
        clearShapeHoldTimer();
        rulerStrokeLockRef.current = null;
        clearLiveStrokeOverlay();
        setDraftElement(null);
        setIsActivelyDrawing(false);
        interactionRef.current = null;

        // INK-4.1: Two fingers touching/straddling the ruler rotates and pans the ruler
        if (rulerMode !== 'off' && !effectiveReadOnly) {
          const rCenter = rulerPos ?? getViewportCenterWorld();
          const rCfg = {
            mode: rulerMode,
            cx: rCenter.x,
            cy: rCenter.y,
            angle: rulerAngle,
            radius: rulerRadius,
          };
          const w0 = screenToWorld(pts2[0].x, pts2[0].y);
          const w1 = screenToWorld(pts2[1].x, pts2[1].y);
          const wMid = screenToWorld(midX, midY);
          const pad = 40 / Math.max(0.25, sceneRef.current.viewport.zoom);
          if (
            hitTestRulerBody(w0, rCfg, pad) ||
            hitTestRulerBody(w1, rCfg, pad) ||
            hitTestRulerBody(wMid, rCfg, pad)
          ) {
            pinchRef.current = null;
            rulerPinchRef.current = {
              startMidClientX: midX,
              startMidClientY: midY,
              startAngleRad: Math.atan2(pts2[1].y - pts2[0].y, pts2[1].x - pts2[0].x),
              startDist: Math.max(20, dist),
              origPos: { ...rCenter },
              origAngle: rulerAngle,
              origRadius: rulerRadius,
            };
            try {
              (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
            } catch {
              // ignore synthetic events
            }
            return;
          }
        }

        rulerPinchRef.current = null;
        pinchRef.current = {
          midX,
          midY,
          dist,
          vpX: sceneRef.current.viewport.x,
          vpY: sceneRef.current.viewport.y,
          zoom: sceneRef.current.viewport.zoom,
        };
        try {
          (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
        } catch {
          // ignore synthetic events
        }
        return;
      }
    }

    const pt = screenToWorld(e.clientX, e.clientY);
    const visibleEls = scene.elements.filter(
      (el) => !hiddenLayersSet.has(el.layerId ?? 2) && isOnActivePage(el)
    );

    const orderedVisible = sortElementsForPaintOrder(visibleEls, layerOrderMap);
    const frontToBackVisible = [...orderedVisible].reverse();

    if (!effectiveReadOnly && croppingElementId && cropDraft) {
      const cropEl = visibleEls.find((el) => el.id === croppingElementId);
      if (cropEl) {
        const cb = getElementBounds(cropEl);
        const cx0 = cb.minX + cropDraft.x * cb.w;
        const cy0 = cb.minY + cropDraft.y * cb.h;
        const cw = cropDraft.w * cb.w;
        const ch = cropDraft.h * cb.h;
        const tol = 20 / scene.viewport.zoom;
        const cropHandles: Array<{ id: 'nw' | 'ne' | 'se' | 'sw'; x: number; y: number }> = [
          { id: 'nw', x: cx0, y: cy0 },
          { id: 'ne', x: cx0 + cw, y: cy0 },
          { id: 'se', x: cx0 + cw, y: cy0 + ch },
          { id: 'sw', x: cx0, y: cy0 + ch },
        ];
        const hitCropHandle = cropHandles.find(
          (h) => Math.hypot(pt.x - h.x, pt.y - h.y) <= tol
        );
        if (hitCropHandle) {
          interactionRef.current = {
            mode: 'crop',
            elId: cropEl.id,
            handle: hitCropHandle.id,
            startWorld: pt,
            origCrop: { ...cropDraft },
            bounds: cb,
          };
          return;
        }
        if (pt.x >= cx0 && pt.x <= cx0 + cw && pt.y >= cy0 && pt.y <= cy0 + ch) {
          interactionRef.current = {
            mode: 'crop',
            elId: cropEl.id,
            handle: 'move',
            startWorld: pt,
            origCrop: { ...cropDraft },
            bounds: cb,
          };
          return;
        }
      }
      setCroppingElementId(null);
      setCropDraft(null);
    }

    // Read-only tap still allows Study Masking Tape peek & Live Note navigation;
    // when inline (!fullscreen), allow native touch swipe / page scroll directly over the locked canvas
    if (effectiveReadOnly) {
      const topHit = frontToBackVisible.find((el) => hitTestElement(el, pt.x, pt.y));
      if (topHit?.brushKind === 'tape') {
        const nextScene = {
          ...sceneRef.current,
          elements: sceneRef.current.elements.map((el) =>
            el.id === topHit.id ? { ...el, tapeRevealed: !el.tapeRevealed } : el
          ),
        };
        sceneRef.current = nextScene;
        onChangeSceneRef.current(nextScene);
        return;
      }
      if (topHit?.type === 'note_card' && topHit.noteId && onOpenWorkspaceNote) {
        onOpenWorkspaceNote(topHit.noteId);
        return;
      }
      if (!fullscreen) {
        return;
      }
    }

    // Palm rejection: while pen is active in 'auto' mode, ignore stray touch contacts.
    // In 'stylus' mode, single-finger touch smoothly pans instead of drawing.
    const palmRejected = shouldRejectPalmTouch(
      e.pointerType,
      inputMode,
      activePenPointerIdRef.current !== null
    );
    if (tool !== 'hand' && palmRejected && inputMode === 'auto') {
      return;
    }

    const activeTool: ExcaliTool =
      e.button === 1 || spacePanning || effectiveReadOnly || (palmRejected && inputMode === 'stylus')
        ? 'hand'
        : tool;

    try {
      (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }

    // Single-finger direct manipulation on visible ruler works regardless of active tool (including Select & Hand)
    if (rulerMode !== 'off' && !rulerHidden && !effectiveReadOnly && !spacePanning && e.button !== 1) {
      const rCenterPre = rulerPos ?? getViewportCenterWorld();
      const vpZoomPre = Math.max(0.25, sceneRef.current.viewport.zoom);
      const rCfgPre = {
        mode: rulerMode,
        cx: rCenterPre.x,
        cy: rCenterPre.y,
        angle: rulerAngle,
        radius: rulerRadius,
        round: false,
        padding: 0,
      };
      if (isRotatableRuler(rulerMode) && hitTestRulerRotateHandle(pt, rCfgPre, vpZoomPre)) {
        clearRulerHoldTimer();
        rulerStrokeLockRef.current = null;
        clearShapeHoldTimer();
        clearLiveStrokeOverlay();
        setIsActivelyDrawing(false);
        interactionRef.current = {
          mode: 'rotate_ruler',
          center: { ...rCenterPre },
          startAngleRad: Math.atan2(pt.y - rCenterPre.y, pt.x - rCenterPre.x),
          origAngle: rulerAngle,
        };
        return;
      }
      if (isScalableRuler(rulerMode) && hitTestRulerResizeHandle(pt, rCfgPre, vpZoomPre)) {
        clearRulerHoldTimer();
        rulerStrokeLockRef.current = null;
        clearShapeHoldTimer();
        clearLiveStrokeOverlay();
        setIsActivelyDrawing(false);
        interactionRef.current = {
          mode: 'resize_ruler',
          center: { ...rCenterPre },
          rulerKind: rulerMode,
        };
        return;
      }
      const dragMarginPre =
        SELECT_TOOLS.has(activeTool) || activeTool === 'hand' ? 10 / vpZoomPre : 0;
      if (hitTestRulerBody(pt, rCfgPre, dragMarginPre)) {
        clearRulerHoldTimer();
        rulerStrokeLockRef.current = null;
        clearShapeHoldTimer();
        clearLiveStrokeOverlay();
        setIsActivelyDrawing(false);
        interactionRef.current = {
          mode: 'drag_ruler',
          startWorld: { ...pt },
          startClientX: e.clientX,
          startClientY: e.clientY,
          origPos: { ...rCenterPre },
        };
        return;
      }
    }

    if (activeTool === 'hand') {
      panActiveRef.current = true;
      liveViewportRef.current = { ...sceneRef.current.viewport };
      interactionRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origVpX: liveViewportRef.current.x,
        origVpY: liveViewportRef.current.y,
      };
      return;
    }

    if (activeTool === 'magnifier') {
      interactionRef.current = {
        mode: 'magnifier',
        startWorld: pt,
        startClientX: e.clientX,
        startClientY: e.clientY,
      };
      setMagnifierBox({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      return;
    }

    if (activeTool === 'polygon') {
      const snapPt = { x: snapCoord(pt.x), y: snapCoord(pt.y) };
      setPolygonDraftPts((prev) => {
        if (!prev || prev.length === 0) return [snapPt];
        const first = prev[0];
        const closeTol = 18 / Math.max(0.25, liveViewportRef.current.zoom);
        if (prev.length >= 3 && Math.hypot(snapPt.x - first.x, snapPt.y - first.y) <= closeTol) {
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const p of prev) {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
          }
          const closedPts = [...prev, prev[0]].map((p) => ({ x: p.x - minX, y: p.y - minY }));
          const polyEl: ExcaliElement = {
            id: makeExcaliId(),
            type: 'freedraw',
            x: minX,
            y: minY,
            width: Math.max(8, maxX - minX),
            height: Math.max(8, maxY - minY),
            strokeColor: styleDefaults.strokeColor,
            backgroundColor: styleDefaults.backgroundColor,
            fillStyle: styleDefaults.fillStyle,
            strokeWidth: styleDefaults.strokeWidth,
            strokeStyle: styleDefaults.strokeStyle,
            roughness: 0,
            opacity: styleDefaults.opacity,
            seed: makeSeed(),
            points: closedPts,
            brushKind: 'pen',
            layerId: activeLayer,
            ...(pageMode === 'paged' ? { pageId: activePageId } : {}),
          };
          commitElements([...sceneRef.current.elements, polyEl]);
          showToast('Closed polygon');
          return null;
        }
        return [...prev, snapPt];
      });
      return;
    }

    if (activeTool === 'laser') {
      laserTrailRef.current.push({ x: pt.x, y: pt.y, t: Date.now() });
      interactionRef.current = { mode: 'laser' };
      setIsActivelyDrawing(true);
      renderCanvas();
      return;
    }

    if (activeTool === 'bucket') {
      const bucketFillColor =
        styleDefaults.backgroundColor && styleDefaults.backgroundColor !== 'transparent'
          ? styleDefaults.backgroundColor
          : styleDefaults.strokeColor;
      const hit = frontToBackVisible.find(
        (el) => !isElementLocked(el) && el.type !== 'freedraw' && hitTestElement(el, pt.x, pt.y)
      );
      if (hit) {
        commitElements(
          scene.elements.map((el) =>
            el.id === hit.id
              ? { ...el, backgroundColor: bucketFillColor, fillStyle: 'solid' }
              : el
          )
        );
        showToast('Filled element');
      } else {
        // Attempt MS Paint RGBA scanline flood fill inside closed freehand/stroke boundaries
        let didFlood = false;
        // Identify any freehand loop whose polygon currently encloses the tap point
        const containingLoops: Array<{
          el: ExcaliElement;
          worldPts: Array<{ x: number; y: number }>;
        }> = [];
        for (let i = frontToBackVisible.length - 1; i >= 0; i--) {
          const el = frontToBackVisible[i];
          if (
            isElementLocked(el) ||
            el.type !== 'freedraw' ||
            el.brushKind === 'eraser_paint' ||
            !el.points ||
            el.points.length < 4
          ) {
            continue;
          }
          const worldPts = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
          if (pointInPoly(pt.x, pt.y, worldPts)) {
            containingLoops.push({ el, worldPts });
          }
        }
        const matchedLoop = containingLoops[containingLoops.length - 1] ?? null;

        const bufCvs = elementsBufferCanvasRef.current;
        const wrap = wrapperRef.current;
        if (bufCvs && wrap && bufCvs.width > 0 && bufCvs.height > 0) {
          try {
            const maxDim = 1280;
            const scale = Math.min(1, maxDim / Math.max(bufCvs.width, bufCvs.height));
            const fw = Math.max(16, Math.round(bufCvs.width * scale));
            const fh = Math.max(16, Math.round(bufCvs.height * scale));
            const fCvs = document.createElement('canvas');
            fCvs.width = fw;
            fCvs.height = fh;
            const fCtx = fCvs.getContext('2d');
            if (fCtx) {
              fCtx.drawImage(bufCvs, 0, 0, fw, fh);
              const rect =
                wrapperRectRef.current.width > 0 ? wrapperRectRef.current : refreshWrapperRect();
              const vp = liveViewportRef.current;
              // Close tiny endpoint gaps on freehand loops on the temp sample canvas so fill never leaks
              for (const { el, worldPts } of containingLoops) {
                const first = worldPts[0];
                const last = worldPts[worldPts.length - 1];
                const endGap = Math.hypot(last.x - first.x, last.y - first.y);
                const maxBridgeGap = Math.max(28, (el.strokeWidth || 2) * 6);
                if (endGap > 0.5 && endGap <= maxBridgeGap) {
                  const sfx = fw / Math.max(1, rect.width);
                  const sfy = fh / Math.max(1, rect.height);
                  fCtx.save();
                  fCtx.strokeStyle = resolveDisplayColor(el.strokeColor || '#1e1e1e', isDarkBoard);
                  fCtx.lineWidth = Math.max(2, (el.strokeWidth || 2) * vp.zoom * sfx);
                  fCtx.lineCap = 'round';
                  fCtx.beginPath();
                  fCtx.moveTo((last.x * vp.zoom + vp.x) * sfx, (last.y * vp.zoom + vp.y) * sfy);
                  fCtx.lineTo((first.x * vp.zoom + vp.x) * sfx, (first.y * vp.zoom + vp.y) * sfy);
                  fCtx.stroke();
                  fCtx.restore();
                }
              }

              const fx = Math.floor(((e.clientX - rect.left) / Math.max(1, rect.width)) * fw);
              const fy = Math.floor(((e.clientY - rect.top) / Math.max(1, rect.height)) * fh);
              const hex = bucketFillColor.replace('#', '');
              const fullHex =
                hex.length === 3
                  ? hex
                      .split('')
                      .map((c) => c + c)
                      .join('')
                  : hex.padEnd(6, '0').slice(0, 6);
              const fr = parseInt(fullHex.slice(0, 2), 16) || 0;
              const fg = parseInt(fullHex.slice(2, 4), 16) || 0;
              const fb = parseInt(fullHex.slice(4, 6), 16) || 0;
              const fa = Math.round(Math.max(0.1, Math.min(1, styleDefaults.opacity / 100)) * 255);
              const imgData = fCtx.getImageData(0, 0, fw, fh);
              const res = scanlineFloodFill(imgData.data, fw, fh, fx, fy, [fr, fg, fb, fa], 40);
              const totalPx = fw * fh;
              if (res.filled > 4 && res.filled < totalPx * 0.88) {
                const cropW = res.maxX - res.minX + 1;
                const cropH = res.maxY - res.minY + 1;
                const outCvs = document.createElement('canvas');
                outCvs.width = cropW;
                outCvs.height = cropH;
                const outCtx = outCvs.getContext('2d');
                if (outCtx) {
                  const src = fCtx.getImageData(res.minX, res.minY, cropW, cropH);
                  const out = outCtx.createImageData(cropW, cropH);
                  for (let y = 0; y < cropH; y++) {
                    for (let x = 0; x < cropW; x++) {
                      const gi = ((res.minY + y) * fw + (res.minX + x)) * 4;
                      const li = (y * cropW + x) * 4;
                      const changed =
                        imgData.data[gi] !== src.data[li] ||
                        imgData.data[gi + 1] !== src.data[li + 1] ||
                        imgData.data[gi + 2] !== src.data[li + 2] ||
                        imgData.data[gi + 3] !== src.data[li + 3];
                      if (changed) {
                        out.data[li] = fr;
                        out.data[li + 1] = fg;
                        out.data[li + 2] = fb;
                        out.data[li + 3] = fa;
                      }
                    }
                  }
                  outCtx.putImageData(out, 0, 0);
                  const dataUrl = outCvs.toDataURL('image/png');
                  const wx = (rect.width * (res.minX / fw) - vp.x) / vp.zoom;
                  const wy = (rect.height * (res.minY / fh) - vp.y) / vp.zoom;
                  const ww = (rect.width * (cropW / fw)) / vp.zoom;
                  const wh = (rect.height * (cropH / fh)) / vp.zoom;
                  const fillImgEl: ExcaliElement = {
                    id: makeExcaliId(),
                    type: 'image',
                    x: wx,
                    y: wy,
                    width: Math.max(4, ww),
                    height: Math.max(4, wh),
                    strokeColor: bucketFillColor,
                    backgroundColor: 'transparent',
                    fillStyle: 'solid',
                    strokeWidth: 0,
                    strokeStyle: 'solid',
                    roughness: 0,
                    opacity: 100,
                    seed: makeSeed(),
                    imageDataUrl: dataUrl,
                    layerId: activeLayer,
                    ...(pageMode === 'paged' ? { pageId: activePageId } : {}),
                  };
                  const nextEls = [fillImgEl, ...scene.elements];
                  commitElements(nextEls);
                  showToast('Flood filled area');
                  didFlood = true;
                }
              }
            }
          } catch {
            // Fall through cleanly if canvas context is unavailable (e.g., jsdom)
          }
        }
        if (!didFlood && matchedLoop) {
          // Polygon-bounded interior fill for closed/self-closing hand-drawn loops (never leaks)
          const b = getElementBounds(matchedLoop.el);
          const relPoly = matchedLoop.worldPts.map((p) =>
            sanitizeExcaliPoint({ x: p.x - b.minX, y: p.y - b.minY })
          );
          const fillLoopEl: ExcaliElement = {
            id: makeExcaliId(),
            type: 'freedraw',
            x: b.minX,
            y: b.minY,
            width: Math.max(4, b.w),
            height: Math.max(4, b.h),
            strokeColor: 'transparent',
            backgroundColor: bucketFillColor,
            fillStyle: 'solid',
            strokeWidth: 0,
            strokeStyle: 'solid',
            roughness: 0,
            opacity: styleDefaults.opacity,
            seed: makeSeed(),
            points: [...relPoly, relPoly[0]],
            brushKind: 'pen',
            layerId: matchedLoop.el.layerId ?? activeLayer,
            ...(pageMode === 'paged' ? { pageId: activePageId } : {}),
          };
          const idx = scene.elements.findIndex((el) => el.id === matchedLoop.el.id);
          const nextEls = [...scene.elements];
          if (idx >= 0) {
            nextEls.splice(idx, 0, fillLoopEl);
          } else {
            nextEls.unshift(fillLoopEl);
          }
          commitElements(nextEls);
          showToast('Filled closed loop');
          didFlood = true;
        }
        if (!didFlood) {
          commitScene({ viewBackgroundColor: bucketFillColor });
          showToast('Filled board background');
        }
      }
      return;
    }

    if (activeTool === 'eyedropper') {
      let sampledHex: string | null = null;
      const cvs = canvasRef.current;
      if (cvs) {
        const rect = cvs.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const px = Math.max(
            0,
            Math.min(cvs.width - 1, Math.round(((e.clientX - rect.left) / rect.width) * cvs.width))
          );
          const py = Math.max(
            0,
            Math.min(cvs.height - 1, Math.round(((e.clientY - rect.top) / rect.height) * cvs.height))
          );
          const ctx2 = cvs.getContext('2d');
          if (ctx2) {
            try {
              const pxData = ctx2.getImageData(px, py, 1, 1).data;
              if (pxData && pxData[3] > 0) {
                const toH = (n: number) => n.toString(16).padStart(2, '0');
                sampledHex = `#${toH(pxData[0])}${toH(pxData[1])}${toH(pxData[2])}`;
              }
            } catch {
              // ignore CORS-tainted pixels
            }
          }
        }
      }
      const hit = frontToBackVisible.find((el) => hitTestElement(el, pt.x, pt.y));
      const picked =
        sampledHex ??
        (hit
          ? activeColorTarget === 'fill' &&
            hit.backgroundColor &&
            hit.backgroundColor !== 'transparent'
            ? hit.backgroundColor
            : hit.strokeColor
          : resolvedBgColor);
      if (activeColorTarget === 'fill') {
        updateSelectedProps({
          backgroundColor: picked,
          ...(activeBg === 'transparent' ? { fillStyle: 'solid' } : {}),
        });
        showToast(`Sampled ${picked.toUpperCase()} → Background`);
      } else {
        updateSelectedProps({ strokeColor: picked });
        showToast(`Sampled ${picked.toUpperCase()} → Stroke`);
      }
      setTool(selectMode);
      return;
    }

    if (activeTool === 'eraser') {
      setSelectedIds([]);
      const hasErasePress =
        e.pointerType === 'pen' || (e.pressure > 0 && Math.abs(e.pressure - 0.5) > 0.01);
      const erasePress = hasErasePress ? Math.max(0.05, Math.min(1, e.pressure)) : undefined;
      const pressMult = eraserPressure && erasePress !== undefined ? 0.45 + erasePress * 0.9 : 1;
      const vpZoom = Math.max(0.25, liveViewportRef.current.zoom);
      const eraseStrokeWidth = Math.max(4, (eraserSize * pressMult) / vpZoom);
      const erasePad = Math.max(4, eraseStrokeWidth / 2);

      let erasePt = pt;
      if (rulerMode !== 'off') {
        const rCenter = rulerPos ?? getViewportCenterWorld();
        const begunErase = beginRulerStroke(pt, {
          mode: rulerMode,
          cx: rCenter.x,
          cy: rCenter.y,
          angle: rulerAngle,
          radius: rulerRadius,
          round: false,
          padding: erasePad,
        });
        erasePt = begunErase.snapped;
        rulerStrokeLockRef.current = begunErase.lock;
      } else {
        rulerStrokeLockRef.current = null;
      }

      eraserHoverPtRef.current = erasePt;
      eraserHoverPressureRef.current = eraserPressure && erasePress !== undefined ? erasePress : null;
      updateRulerTipMarker(erasePt);

      if (eraseMode === 'paint') {
        const unlockedLayers = resolvedLayers.filter((l) => !lockedLayersSet.has(l.id));
        const fallbackLayerObj =
          !lockedLayersSet.has(activeLayer)
            ? resolvedLayers.find((l) => l.id === activeLayer)
            : unlockedLayers[unlockedLayers.length - 1];
        if (!fallbackLayerObj) {
          showToast('All layers are locked — unlock a layer to erase');
          return;
        }
        const eraseLayer = fallbackLayerObj.id;
        const eraseStrokeEl: ExcaliElement = {
          id: makeExcaliId(),
          type: 'freedraw',
          x: erasePt.x,
          y: erasePt.y,
          width: 1,
          height: 1,
          strokeColor: '#000000',
          backgroundColor: 'transparent',
          fillStyle: 'solid',
          strokeWidth: Math.max(4, eraserSize / vpZoom),
          strokeStyle: 'solid',
          roughness: 0,
          opacity: 100,
          seed: makeSeed(),
          points: [
            eraserPressure && erasePress !== undefined
              ? sanitizeExcaliPoint({ x: 0, y: 0, p: erasePress })
              : { x: 0, y: 0 },
          ],
          brushKind: 'eraser_paint',
          layerId: eraseLayer,
        };
        draftElementRef.current = eraseStrokeEl;
        renderLiveStrokeOverlay();
        setIsActivelyDrawing(true);
        interactionRef.current = { mode: 'paint_erase', element: eraseStrokeEl };
        return;
      }

      const origSnapshot = scene.elements;
      const hits = [...visibleEls].reverse().filter((el) => {
        if (isElementLocked(el)) return false;
        if (eraseHighlighterOnly && el.brushKind !== 'highlighter') return false;
        if (eraseTapeOnly && el.brushKind !== 'tape') return false;
        return hitTestElement(el, erasePt.x, erasePt.y, erasePad);
      });
      const erased = new Set<string>();
      if (hits.length > 0) {
        hits.forEach((h) => erased.add(h.id));
        commitElements(
          origSnapshot.filter((el) => !erased.has(el.id)),
          false
        );
      }
      setIsActivelyDrawing(true);
      interactionRef.current = { mode: 'erase', erasedIds: erased, origElements: origSnapshot };
      return;
    }

    if (activeTool === 'net_cable') {
      const targetEl = [...visibleEls]
        .reverse()
        .find((el) => BINDABLE_TYPES.has(el.type) && hitTestElement(el, pt.x, pt.y, 14));
      if (!targetEl) {
        setCableSourceId(null);
        return;
      }
      if (!cableSourceId) {
        setCableSourceId(targetEl.id);
        showToast(`Source: ${targetEl.text || 'Device'} · Tap Target device`);
        return;
      }
      if (cableSourceId === targetEl.id) {
        setCableSourceId(null);
        return;
      }
      const srcEl = visibleEls.find((el) => el.id === cableSourceId);
      if (!srcEl) {
        setCableSourceId(targetEl.id);
        return;
      }
      const cm = NETWORK_CABLE_META[activeCableKind];
      const sb = getElementBounds(srcEl);
      const tb = getElementBounds(targetEl);
      const x1 = (sb.minX + sb.maxX) / 2;
      const y1 = (sb.minY + sb.maxY) / 2;
      const x2 = (tb.minX + tb.maxX) / 2;
      const y2 = (tb.minY + tb.maxY) / 2;
      const newLink: ExcaliElement = {
        id: makeExcaliId(),
        type: 'arrow',
        x: x1,
        y: y1,
        width: x2 - x1,
        height: y2 - y1,
        strokeColor: cm.color,
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2.2,
        strokeStyle: cm.strokeStyle,
        roughness: 0,
        opacity: 100,
        seed: makeSeed(),
        fontSize: 11,
        fontFamily: 'mono',
        points: [
          { x: 0, y: 0 },
          { x: x2 - x1, y: y2 - y1 },
        ],
        startArrowhead: 'none',
        endArrowhead: 'none',
        startBindingId: srcEl.id,
        endBindingId: targetEl.id,
        cableKind: activeCableKind,
        linkStatus: 'up',
        linkSpeed: cm.speed,
        fromPort: cm.fromPort,
        toPort: cm.toPort,
        layerId: activeLayer,
      };
      const synced = syncBoundArrows([...sceneRef.current.elements, newLink]);
      commitElements(synced);
      setSelectedIds([]);
      setCableSourceId(null);
      showToast(`Connected ${cm.label} (${cm.speed})`);
      return;
    }

    if (activeTool === 'text') {
      if (lockedLayersSet.has(activeLayer)) {
        showToast('Active layer is locked — unlock or switch layer');
        return;
      }
      const newEl: ExcaliElement = {
        id: makeExcaliId(),
        type: 'text',
        x: snapCoord(pt.x),
        y: snapCoord(pt.y - 14),
        width: 160,
        height: 32,
        strokeColor: styleDefaults.strokeColor,
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: styleDefaults.opacity,
        seed: makeSeed(),
        text: '',
        fontSize: Math.max(16, styleDefaults.fontSize),
        fontFamily: styleDefaults.fontFamily,
        textAlign: 'left',
        layerId: activeLayer,
      };
      commitElements([...scene.elements, newEl]);
      setSelectedIds([]);
      setEditingTextId(newEl.id);
      setEditingTextValue('');
      if (!lockTool) setTool(selectMode);
      return;
    }

    if (activeTool === 'sticky') {
      const newEl: ExcaliElement = {
        id: makeExcaliId(),
        type: 'sticky',
        x: snapCoord(pt.x - 85),
        y: snapCoord(pt.y - 60),
        width: 170,
        height: 120,
        strokeColor: '#d97706',
        backgroundColor: '#fef3c7',
        fillStyle: 'solid',
        strokeWidth: 1.5,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: 'Sticky Note',
        fontSize: 16,
        fontFamily: 'hand',
        textAlign: 'center',
        layerId: activeLayer,
      };
      commitElements([...scene.elements, newEl]);
      setSelectedIds([newEl.id]);
      setEditingTextId(newEl.id);
      setEditingTextValue('Sticky Note');
      if (!lockTool) setTool(selectMode);
      return;
    }

    if (activeTool === 'card') {
      const newEl: ExcaliElement = {
        id: makeExcaliId(),
        type: 'card',
        x: snapCoord(pt.x - 115),
        y: snapCoord(pt.y - 72),
        width: 230,
        height: 145,
        strokeColor: '#4f46e5',
        backgroundColor: '#ffffff',
        fillStyle: 'solid',
        strokeWidth: 1.5,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: 'Card Title',
        cardBody: 'Tap Style or double-click to edit details.',
        fontSize: 14,
        fontFamily: 'sans',
        textAlign: 'left',
        layerId: activeLayer,
      };
      commitElements([...scene.elements, newEl]);
      setSelectedIds([newEl.id]);
      if (!lockTool) setTool(selectMode);
      return;
    }

    if (activeTool === 'mindmap_node') {
      const newEl: ExcaliElement = {
        id: makeExcaliId(),
        type: 'mindmap_node',
        mindmapRole: 'branch',
        x: snapCoord(pt.x - 80),
        y: snapCoord(pt.y - 26),
        width: 160,
        height: 52,
        strokeColor: '#4f46e5',
        backgroundColor: '#e0e7ff',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: 'New Idea',
        fontSize: 15,
        fontFamily: 'hand',
        textAlign: 'center',
        layerId: activeLayer,
      };
      commitElements([...scene.elements, newEl]);
      setSelectedIds([newEl.id]);
      if (!lockTool) setTool(selectMode);
      return;
    }

    if (activeTool === 'image') {
      fileInputRef.current?.click();
      return;
    }

    if (SELECT_TOOLS.has(activeTool)) {
      const pad =
        (e.pointerType === 'touch' || e.pointerType === 'pen' ? 16 : 10) /
        scene.viewport.zoom;
      const hitCandidates = frontToBackVisible.filter((el) => el.brushKind !== 'eraser_paint');
      const paintIdxById = new Map(orderedVisible.map((el, idx) => [el.id, idx]));
      const hit = hitCandidates.find((el) => hitTestElement(el, pt.x, pt.y, pad));

      // 1. Check resize handles on unlocked selection, unless an unselected element strictly in front is clicked
      const unlockedSelected = visibleEls.filter(
        (el) => selectedIds.includes(el.id) && !isElementLocked(el) && el.brushKind !== 'eraser_paint'
      );
      const maxSelectedPaintIdx = unlockedSelected.reduce(
        (mx, el) => Math.max(mx, paintIdxById.get(el.id) ?? -1),
        -1
      );
      const frontElementBlocksHandle =
        Boolean(hit) &&
        !selectedIds.includes(hit!.id) &&
        (paintIdxById.get(hit!.id) ?? -1) > maxSelectedPaintIdx;

      const activeBox =
        unlockedSelected.length === 1
          ? getElementBounds(unlockedSelected[0])
          : getUnionBounds(unlockedSelected);

      if (activeBox && unlockedSelected.length > 0 && !frontElementBlocksHandle) {
        const singleAngle =
          unlockedSelected.length === 1 ? unlockedSelected[0].angle || 0 : 0;
        const hCx = (activeBox.minX + activeBox.maxX) / 2;
        const hCy = (activeBox.minY + activeBox.maxY) / 2;
        const hitTol =
          (e.pointerType === 'touch' || e.pointerType === 'pen' ? 28 : 15) /
          scene.viewport.zoom;
        const rotHandlePt = rotatePointAround(
          hCx,
          activeBox.minY - 26 / scene.viewport.zoom,
          hCx,
          hCy,
          singleAngle
        );
        if (Math.hypot(pt.x - rotHandlePt.x, pt.y - rotHandlePt.y) <= hitTol) {
          const origMap = new Map<string, ExcaliElement>();
          unlockedSelected.forEach((el) =>
            origMap.set(el.id, {
              ...el,
              points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
            })
          );
          interactionRef.current = {
            mode: 'rotate',
            center: { x: hCx, y: hCy },
            startAngle: Math.atan2(pt.y - hCy, pt.x - hCx),
            origElements: origMap,
          };
          return;
        }
        const handles = getResizeHandles(activeBox).map((h) => {
          const rotated = rotatePointAround(h.x, h.y, hCx, hCy, singleAngle);
          return { id: h.id, x: rotated.x, y: rotated.y };
        });
        const hitHandle = handles.find((h) => Math.hypot(pt.x - h.x, pt.y - h.y) <= hitTol);
        if (hitHandle) {
          const origMap = new Map<string, ExcaliElement>();
          unlockedSelected.forEach((el) =>
            origMap.set(el.id, {
              ...el,
              points: el.points ? el.points.map((p) => ({ ...p })) : undefined,
            })
          );
          interactionRef.current = {
            mode: 'resize',
            handle: hitHandle.id,
            startWorld: pt,
            origBounds: activeBox,
            origElements: origMap,
          };
          return;
        }
      }

      // Magic Wand: select all matching type/color elements immediately
      if (activeTool === 'select_wand') {
        if (hit) {
          const matches = visibleEls.filter(
            (el) =>
              el.brushKind !== 'eraser_paint' &&
              el.type === hit.type &&
              el.strokeColor.toLowerCase() === hit.strokeColor.toLowerCase()
          );
          const picked =
            matches.length > 0
              ? matches.map((m) => m.id)
              : visibleEls.filter((el) => el.type === hit.type).map((m) => m.id);
          setSelectedIds(picked);
          showToast(`Magic Wand selected ${picked.length} matching item(s)`);
        } else {
          setSelectedIds([]);
        }
        return;
      }

      // Free-form Lasso / MS Paint Free Selection: drag loop (free_select ALWAYS stays on free_select & cuts inside!)
      const clickingActiveCutout = Boolean(
        activeTool === 'free_select' &&
          hit &&
          floatingCutoutId &&
          hit.id === floatingCutoutId &&
          selectedIds.includes(hit.id)
      );
      if (
        (activeTool === 'free_select' && !clickingActiveCutout) ||
        (activeTool === 'select_lasso' && (!hit || !selectedIds.includes(hit.id)))
      ) {
        if (!e.shiftKey) setSelectedIds([]);
        if (activeTool === 'free_select' && floatingCutoutId) setFloatingCutoutId(null);
        const initPts = [pt];
        liveLassoPointsRef.current = initPts;
        renderLiveStrokeOverlay();
        interactionRef.current = {
          mode: activeTool === 'free_select' ? 'free_select' : 'lasso',
          points: initPts,
        };
        return;
      }

      if (hit) {
        let nextSel = selectedIds;
        const hitClusterIds = hit.groupId
          ? visibleEls.filter((x) => x.groupId === hit.groupId).map((x) => x.id)
          : [hit.id];

        if (e.shiftKey) {
          nextSel = selectedIds.includes(hit.id)
            ? selectedIds.filter((id) => !hitClusterIds.includes(id))
            : Array.from(new Set([...selectedIds, ...hitClusterIds]));
        } else if (!selectedIds.includes(hit.id)) {
          nextSel = hitClusterIds;
        }
        setSelectedIds(nextSel);

        const origMap = new Map<string, ExcaliElement>();
        scene.elements
          .filter((el) => nextSel.includes(el.id) && !isElementLocked(el))
          .forEach((el) =>
            origMap.set(el.id, { ...el, points: el.points ? [...el.points] : undefined })
          );
        const origArr = Array.from(origMap.values());
        const origUnion =
          origArr.length === 1
            ? getElementBounds(origArr[0])
            : getUnionBounds(origArr);
        if (origMap.size > 0) {
          interactionRef.current = {
            mode: 'move',
            startWorld: pt,
            startScreenX: e.clientX,
            startScreenY: e.clientY,
            origUnion,
            origElements: origMap,
            moved: false,
          };
          const wr = wrapperRef.current?.getBoundingClientRect();
          const localX = wr ? e.clientX - wr.left : 140;
          const localY = wr ? e.clientY - wr.top : 140;
          longPressTimerRef.current = window.setTimeout(() => {
            const cur = interactionRef.current;
            if (cur && cur.mode === 'move' && !cur.moved) {
              interactionRef.current = null;
              smartAlignRef.current = null;
              setHoldActionMenu({ x: localX, y: localY });
            }
          }, 420);
        } else {
          // Even for locked selected items, allow press & hold to show quick Delete/Unlock options
          const wr = wrapperRef.current?.getBoundingClientRect();
          const localX = wr ? e.clientX - wr.left : 140;
          const localY = wr ? e.clientY - wr.top : 140;
          longPressTimerRef.current = window.setTimeout(() => {
            setHoldActionMenu({ x: localX, y: localY });
          }, 420);
        }
      } else {
        setSelectedIds([]);
        if (floatingCutoutId) setFloatingCutoutId(null);
        interactionRef.current = { mode: 'marquee', startWorld: pt };
        setMarquee({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      }
      return;
    }

    // Drawing tools: clear any previous selection so handles never clutter active drawing
    setSelectedIds([]);
    if (lockedLayersSet.has(activeLayer)) {
      showToast('Active layer is locked — unlock or switch layer');
      return;
    }

    // Drawing tools: shapes, connectors, frames, and all 26 Paint & Photoshop brushes
    const isBrush = BRUSH_TOOLS.has(activeTool);
    const brushKind: ExcaliBrushKind | undefined = isBrush
      ? toolToBrushKind(activeTool)
      : undefined;

    const rCenter = rulerPos ?? getViewportCenterWorld();
    const rCfg = {
      mode: rulerMode,
      cx: rCenter.x,
      cy: rCenter.y,
      angle: rulerAngle,
      radius: rulerRadius,
      round: false,
      padding: getEffectiveRulerDrawPadding(activeTool, styleDefaults.strokeWidth),
    };

    const usesRulerSnap =
      rulerMode !== 'off' && activeTool !== 'frame';

    let rulerSnappedPt = pt;
    if (usesRulerSnap) {
      const begun = beginRulerStroke(pt, rCfg);
      rulerSnappedPt = begun.snapped;
      rulerStrokeLockRef.current = begun.lock;
      updateRulerTipMarker(rulerSnappedPt);
    } else {
      rulerStrokeLockRef.current = null;
    }

    const sx = isBrush ? rulerSnappedPt.x : snapCoord(rulerSnappedPt.x);
    const sy = isBrush ? rulerSnappedPt.y : snapCoord(rulerSnappedPt.y);
    const isArrowTool = activeTool === 'arrow' || activeTool === 'double_arrow';
    let startBindingId: string | undefined;
    if (isArrowTool) {
      const bindTarget = [...visibleEls]
        .reverse()
        .find((el) => BINDABLE_TYPES.has(el.type) && hitTestElement(el, pt.x, pt.y, 14));
      if (bindTarget) startBindingId = bindTarget.id;
    }

    const elemType: ExcaliElement['type'] = isBrush
      ? 'freedraw'
      : activeTool === 'rounded_rect'
        ? 'rectangle'
        : activeTool === 'double_arrow'
          ? 'arrow'
          : (activeTool as ExcaliElement['type']);

    const created: ExcaliElement = {
      id: makeExcaliId(),
      type: elemType,
      x: sx,
      y: sy,
      width: 1,
      height: 1,
      strokeColor:
        activeTool === 'frame'
          ? '#868e96'
          : activeTool === 'highlighter' && styleDefaults.strokeColor === '#1e1e1e'
            ? '#facc15'
            : activeTool === 'tape'
              ? tapeColor
              : styleDefaults.strokeColor,
      backgroundColor: activeTool === 'frame' ? 'transparent' : styleDefaults.backgroundColor,
      fillStyle: styleDefaults.fillStyle,
      strokeWidth:
        activeTool === 'frame'
          ? 1.5
          : activeTool === 'tape'
            ? Math.max(4, styleDefaults.strokeWidth)
            : styleDefaults.strokeWidth,
      strokeStyle:
        activeTool === 'frame'
          ? 'dashed'
          : activeTool === 'tape'
            ? 'solid'
            : styleDefaults.strokeStyle,
      roughness: activeTool === 'frame' ? 0 : styleDefaults.roughness,
      opacity: styleDefaults.opacity,
      roundness:
        activeTool === 'diamond'
          ? 'sharp'
          : activeTool === 'rounded_rect'
            ? 'round'
            : styleDefaults.roundness,
      seed: makeSeed(),
      fontSize: styleDefaults.fontSize,
      fontFamily: styleDefaults.fontFamily,
      textAlign: styleDefaults.textAlign,
      text:
        activeTool === 'frame'
          ? `Frame ${scene.elements.filter((x) => x.type === 'frame').length + 1}`
          : undefined,
      points:
        isArrowTool ||
        activeTool === 'line' ||
        activeTool === 'curve' ||
        activeTool === 's_curve' ||
        activeTool === 'step_line' ||
        activeTool === 'wavy_line' ||
        isBrush
          ? [
              isBrush && (e.pointerType === 'pen' || (e.pressure > 0 && Math.abs(e.pressure - 0.5) > 0.01))
                ? sanitizeExcaliPoint({ x: 0, y: 0, p: e.pressure, t: 0 })
                : { x: 0, y: 0 },
            ]
          : undefined,
      startArrowhead: activeTool === 'double_arrow' ? 'arrow' : 'none',
      endArrowhead: isArrowTool ? styleDefaults.endArrowhead : 'none',
      curved: activeTool === 'curve' ? true : isArrowTool ? styleDefaults.curved : false,
      startBindingId,
      brushKind,
      tapeRevealed: false,
      ...(activeTool === 'tape'
        ? { tapePattern, tapeEndStyle, tapeDrawMode, tapeTransparent }
        : {}),
      ...(activeTool === 'pencil_hb' && pencilMode === 'rainbow' ? { isRainbow: true } : {}),
      ...(activeTool === 'highlighter' ? { highlighterTip } : {}),
      layerId: activeLayer,
      blendMode: styleDefaults.blendMode,
      ...(pageMode === 'paged' ? { pageId: activePageId } : {}),
    };

    if (isBrush) {
      strokeStartTimeRef.current = e.timeStamp || Date.now();
    }
    draftElementRef.current = created;
    renderLiveStrokeOverlay();
    setIsActivelyDrawing(true);
    interactionRef.current = { mode: 'draw', startWorld: { x: sx, y: sy }, element: created };
    if (isBrush && rulerMode === 'off' && (shapeRecognition || holdToErase) && activeTool !== 'tape') {
      clearShapeHoldTimer();
      shapeHoldTimerRef.current = window.setTimeout(trySnapCurrentStrokeToShape, 520);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (rulerHoldTimerRef.current !== null && rulerPendingHoldRef.current) {
      if (
        Math.hypot(
          e.clientX - rulerPendingHoldRef.current.startClientX,
          e.clientY - rulerPendingHoldRef.current.startClientY
        ) > 8
      ) {
        clearRulerHoldTimer();
      }
    }
    if (e.pointerType === 'touch' && touchPointersRef.current.has(e.pointerId)) {
      touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (rulerPinchRef.current && touchPointersRef.current.size >= 2) {
        const pts2 = Array.from(touchPointersRef.current.values());
        const midX = (pts2[0].x + pts2[1].x) / 2;
        const midY = (pts2[0].y + pts2[1].y) / 2;
        const zoom = Math.max(0.25, sceneRef.current.viewport.zoom);
        const rp = rulerPinchRef.current;
        setRulerPos({
          x: rp.origPos.x + (midX - rp.startMidClientX) / zoom,
          y: rp.origPos.y + (midY - rp.startMidClientY) / zoom,
        });
        if (isRotatableRuler(rulerMode)) {
          const curAngleRad = Math.atan2(pts2[1].y - pts2[0].y, pts2[1].x - pts2[0].x);
          const deltaDeg = ((curAngleRad - rp.startAngleRad) * 180) / Math.PI;
          const rawDeg = (rp.origAngle + deltaDeg + 360) % 360;
          const snapTargets = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330, 360];
          const near = snapTargets.find((t) => Math.abs(rawDeg - t) <= 2.2);
          setRulerAngle(near !== undefined ? near % 360 : Math.round(rawDeg));
        }
        if (isScalableRuler(rulerMode) && rp.startDist >= 20) {
          const curDist = Math.hypot(pts2[1].x - pts2[0].x, pts2[1].y - pts2[0].y);
          const scaledR = Math.round(rp.origRadius * (curDist / rp.startDist));
          setRulerRadius(Math.max(40, Math.min(340, scaledR)));
        }
        return;
      }
      if (pinchRef.current && touchPointersRef.current.size >= 2) {
        const pts2 = Array.from(touchPointersRef.current.values());
        const midX = (pts2[0].x + pts2[1].x) / 2;
        const midY = (pts2[0].y + pts2[1].y) / 2;
        const dist = Math.hypot(pts2[1].x - pts2[0].x, pts2[1].y - pts2[0].y);
        panActiveRef.current = true;
        liveViewportRef.current = computePinchTransform(pinchRef.current, midX, midY, dist);
        scheduleLiveRender();
        return;
      }
    }
    const inter = interactionRef.current;
    if (wrapperRectRef.current.width <= 0) {
      refreshWrapperRect();
    }

    const updateHoverVisuals = (
      clientX: number,
      clientY: number,
      pointerType: string,
      pressure: number
    ) => {
      const wPt = screenToWorld(clientX, clientY);
      const isRulerTipTool =
        rulerMode !== 'off' &&
        !effectiveReadOnly &&
        !spacePanning &&
        !SELECT_TOOLS.has(tool) &&
        tool !== 'hand' &&
        tool !== 'text' &&
        tool !== 'sticky' &&
        tool !== 'card' &&
        tool !== 'frame';

      let clampedTip = wPt;
      if (isRulerTipTool) {
        const rCenter = rulerPos ?? getViewportCenterWorld();
        const tipPad =
          tool === 'eraser'
            ? Math.max(
                4,
                (eraserSize *
                  (eraserPressure &&
                  (pointerType === 'pen' || (pressure > 0 && Math.abs(pressure - 0.5) > 0.01))
                    ? 0.45 + Math.max(0.05, Math.min(1, pressure)) * 0.9
                    : 1)) /
                  (2 * Math.max(0.25, liveViewportRef.current.zoom))
              )
            : getEffectiveRulerDrawPadding(tool, styleDefaults.strokeWidth);
        const rCfgTip = {
          mode: rulerMode,
          cx: rCenter.x,
          cy: rCenter.y,
          angle: rulerAngle,
          radius: rulerRadius,
          round: false,
          padding: tipPad,
        };
        if (rulerStrokeLockRef.current) {
          clampedTip = snapPointWithRulerLock(wPt, rCfgTip, rulerStrokeLockRef.current);
        } else if (!hitTestRulerBody(wPt, rCfgTip, 0)) {
          const begunTip = beginRulerStroke(wPt, rCfgTip);
          clampedTip = begunTip.snapped;
          rulerTipHoverLockRef.current = begunTip.lock;
        } else if (rulerTipHoverLockRef.current) {
          clampedTip = snapPointWithRulerLock(wPt, rCfgTip, rulerTipHoverLockRef.current);
        } else {
          const begunTip = beginRulerStroke(wPt, rCfgTip);
          clampedTip = begunTip.snapped;
        }
      }

      const showToolCursor =
        fullscreen &&
        !effectiveReadOnly &&
        !spacePanning &&
        tool !== 'hand' &&
        tool !== 'select';
      if (showToolCursor) {
        updateRulerTipMarker(isRulerTipTool ? clampedTip : wPt);
      } else {
        updateRulerTipMarker(null);
      }

      if (tool === 'eraser' && !effectiveReadOnly) {
        eraserHoverPtRef.current = clampedTip;
        const hasErasePress =
          pointerType === 'pen' || (pressure > 0 && Math.abs(pressure - 0.5) > 0.01);
        eraserHoverPressureRef.current =
          eraserPressure && hasErasePress ? Math.max(0.05, Math.min(1, pressure)) : null;
      } else {
        eraserHoverPtRef.current = null;
        eraserHoverPressureRef.current = null;
      }
      return wPt;
    };

    // HOTFIX INK-4.5: Coalesce high-rate desktop mouse hover packets to at most 1 rAF per frame
    if (!inter && e.pointerType === 'mouse') {
      const prevHover = lastHoverPosRef.current;
      if (prevHover && Math.hypot(e.clientX - prevHover.x, e.clientY - prevHover.y) < 0.75) {
        return;
      }
      pendingHoverEventRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        pointerType: e.pointerType,
        pressure: e.pressure,
      };
      if (hoverCursorRafRef.current === null) {
        hoverCursorRafRef.current = window.requestAnimationFrame(() => {
          hoverCursorRafRef.current = null;
          const ev = pendingHoverEventRef.current;
          pendingHoverEventRef.current = null;
          if (!ev || interactionRef.current) return;
          lastHoverPosRef.current = { x: ev.clientX, y: ev.clientY };
          updateHoverVisuals(ev.clientX, ev.clientY, ev.pointerType, ev.pressure);
        });
      }
      return;
    }

    const pt = updateHoverVisuals(e.clientX, e.clientY, e.pointerType, e.pressure);
    if (!inter) return;

    if (inter.mode === 'rotate_ruler') {
      const curAngleRad = Math.atan2(pt.y - inter.center.y, pt.x - inter.center.x);
      const deltaDeg = ((curAngleRad - inter.startAngleRad) * 180) / Math.PI;
      const rawDeg = (inter.origAngle + deltaDeg + 360) % 360;
      const snapTargets = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330, 360];
      const near = snapTargets.find((t) => Math.abs(rawDeg - t) <= 2.2);
      setRulerAngle(near !== undefined ? near % 360 : Math.round(rawDeg));
      return;
    }

    if (inter.mode === 'resize_ruler') {
      const dist = Math.hypot(pt.x - inter.center.x, pt.y - inter.center.y);
      const nextR = inter.rulerKind === 'ellipse_template' ? Math.round(dist / 0.56) : Math.round(dist);
      setRulerRadius(Math.max(40, Math.min(340, nextR)));
      return;
    }

    if (inter.mode === 'drag_ruler') {
      setRulerPos({
        x: inter.origPos.x + (pt.x - inter.startWorld.x),
        y: inter.origPos.y + (pt.y - inter.startWorld.y),
      });
      return;
    }

    if (inter.mode === 'pan') {
      panActiveRef.current = true;
      liveViewportRef.current = {
        ...liveViewportRef.current,
        x: Math.round(inter.origVpX + (e.clientX - inter.startX)),
        y: Math.round(inter.origVpY + (e.clientY - inter.startY)),
      };
      scheduleLiveRender();
      return;
    }

    if (inter.mode === 'magnifier') {
      setMagnifierBox({ x1: inter.startWorld.x, y1: inter.startWorld.y, x2: pt.x, y2: pt.y });
      return;
    }

    if (inter.mode === 'laser') {
      laserTrailRef.current.push({ x: pt.x, y: pt.y, t: Date.now() });
      renderCanvas();
      return;
    }

    if (inter.mode === 'paint_erase') {
      const el = inter.element;
      let erasePt = pt;
      if (rulerMode !== 'off') {
        const rCenter = rulerPos ?? getViewportCenterWorld();
        erasePt = snapPointWithRulerLock(
          pt,
          {
            mode: rulerMode,
            cx: rCenter.x,
            cy: rCenter.y,
            angle: rulerAngle,
            radius: rulerRadius,
            round: false,
            padding: Math.max(2, (el.strokeWidth || eraserSize) / 2),
          },
          rulerStrokeLockRef.current
        );
      }
      const prevPts = el.points || [{ x: 0, y: 0 }];
      const last = prevPts[prevPts.length - 1];
      const relX = erasePt.x - el.x;
      const relY = erasePt.y - el.y;
      if (Math.hypot(relX - last.x, relY - last.y) >= 1.8) {
        const hasPress =
          e.pointerType === 'pen' || (e.pressure > 0 && Math.abs(e.pressure - 0.5) > 0.01);
        const ptNext =
          eraserPressure && hasPress
            ? sanitizeExcaliPoint({ x: relX, y: relY, p: Math.max(0.05, Math.min(1, e.pressure)) })
            : { x: relX, y: relY };
        const updated: ExcaliElement = {
          ...el,
          points: [...prevPts, ptNext],
        };
        inter.element = updated;
        draftElementRef.current = updated;
        scheduleLiveStrokeOverlay();
      }
      return;
    }

    if (inter.mode === 'crop') {
      const bw = Math.max(1, inter.bounds.w);
      const bh = Math.max(1, inter.bounds.h);
      const dxFrac = (pt.x - inter.startWorld.x) / bw;
      const dyFrac = (pt.y - inter.startWorld.y) / bh;
      const o = inter.origCrop;
      const minFrac = 0.08;
      let nx = o.x;
      let ny = o.y;
      let nw = o.w;
      let nh = o.h;
      if (inter.handle === 'move') {
        nx = Math.max(0, Math.min(1 - o.w, o.x + dxFrac));
        ny = Math.max(0, Math.min(1 - o.h, o.y + dyFrac));
      } else {
        const right = o.x + o.w;
        const bottom = o.y + o.h;
        if (inter.handle.includes('w')) {
          nx = Math.max(0, Math.min(right - minFrac, o.x + dxFrac));
          nw = right - nx;
        }
        if (inter.handle.includes('e')) {
          nw = Math.max(minFrac, Math.min(1 - o.x, o.w + dxFrac));
        }
        if (inter.handle.includes('n')) {
          ny = Math.max(0, Math.min(bottom - minFrac, o.y + dyFrac));
          nh = bottom - ny;
        }
        if (inter.handle.includes('s')) {
          nh = Math.max(minFrac, Math.min(1 - o.y, o.h + dyFrac));
        }
      }
      setCropDraft({
        x: Number(nx.toFixed(4)),
        y: Number(ny.toFixed(4)),
        w: Number(nw.toFixed(4)),
        h: Number(nh.toFixed(4)),
      });
      return;
    }

    if (inter.mode === 'erase') {
      const hasPress =
        e.pointerType === 'pen' || (e.pressure > 0 && Math.abs(e.pressure - 0.5) > 0.01);
      const pressMult =
        eraserPressure && hasPress ? 0.45 + Math.max(0.05, Math.min(1, e.pressure)) * 0.9 : 1;
      const erasePad = Math.max(4, (eraserSize * pressMult) / (2 * Math.max(0.25, liveViewportRef.current.zoom)));
      let erasePt = pt;
      if (rulerMode !== 'off') {
        const rCenter = rulerPos ?? getViewportCenterWorld();
        erasePt = snapPointWithRulerLock(
          pt,
          {
            mode: rulerMode,
            cx: rCenter.x,
            cy: rCenter.y,
            angle: rulerAngle,
            radius: rulerRadius,
            round: false,
            padding: erasePad,
          },
          rulerStrokeLockRef.current
        );
      }
      const hits = [...sceneRef.current.elements].reverse().filter((el) => {
        if (isElementLocked(el) || inter.erasedIds.has(el.id)) return false;
        if (eraseHighlighterOnly && el.brushKind !== 'highlighter') return false;
        if (eraseTapeOnly && el.brushKind !== 'tape') return false;
        return hitTestElement(el, erasePt.x, erasePt.y, erasePad);
      });
      if (hits.length > 0) {
        hits.forEach((h) => inter.erasedIds.add(h.id));
        commitElements(
          sceneRef.current.elements.filter((el) => !inter.erasedIds.has(el.id)),
          false
        );
      }
      return;
    }

    if (inter.mode === 'marquee') {
      setMarquee({ x1: inter.startWorld.x, y1: inter.startWorld.y, x2: pt.x, y2: pt.y });
      return;
    }

    if (inter.mode === 'lasso' || inter.mode === 'free_select') {
      const prev = inter.points[inter.points.length - 1];
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 3) {
        inter.points.push(pt);
        liveLassoPointsRef.current = inter.points;
        scheduleLiveStrokeOverlay();
      }
      return;
    }

    if (inter.mode === 'move') {
      if (Math.hypot(e.clientX - inter.startScreenX, e.clientY - inter.startScreenY) > 5) {
        clearLongPressTimer();
      }
      const dx = pt.x - inter.startWorld.x;
      const dy = pt.y - inter.startWorld.y;
      if (Math.hypot(dx, dy) > 2) inter.moved = true;

      let snapOffsetX = 0;
      let snapOffsetY = 0;
      if (inter.origUnion && !e.altKey) {
        const others = sceneRef.current.elements
          .filter(
            (el) =>
              !inter.origElements.has(el.id) &&
              !hiddenLayersSet.has(el.layerId ?? 2) &&
              el.brushKind !== 'eraser_paint'
          )
          .map((el) => getElementBounds(el));
        const candBox = {
          minX: inter.origUnion.minX + dx,
          minY: inter.origUnion.minY + dy,
          maxX: inter.origUnion.maxX + dx,
          maxY: inter.origUnion.maxY + dy,
          w: inter.origUnion.w,
          h: inter.origUnion.h,
        };
        const aligned = computeMoveSmartAlign(
          candBox,
          others,
          8 / sceneRef.current.viewport.zoom
        );
        snapOffsetX = aligned.dx;
        snapOffsetY = aligned.dy;
        smartAlignRef.current = {
          guides: aligned.guides,
          spacings: aligned.spacings,
          sizeMatches: aligned.sizeMatches,
        };
      } else {
        smartAlignRef.current = null;
      }

      const next = sceneRef.current.elements.map((el) => {
        const orig = inter.origElements.get(el.id);
        if (!orig) return el;
        const targetX = orig.x + dx + snapOffsetX;
        const targetY = orig.y + dy + snapOffsetY;
        return {
          ...el,
          x: snapOffsetX !== 0 ? Math.round(targetX) : snapCoord(targetX),
          y: snapOffsetY !== 0 ? Math.round(targetY) : snapCoord(targetY),
        };
      });
      const nextScene = { ...sceneRef.current, elements: syncBoundArrows(next) };
      sceneRef.current = nextScene;
      onChangeSceneRef.current(nextScene);
      return;
    }

    if (inter.mode === 'resize') {
      const ob = inter.origBounds;
      const dx = pt.x - inter.startWorld.x;
      const dy = pt.y - inter.startWorld.y;
      const minDim = 20;
      let bx = ob.minX;
      let by = ob.minY;
      let bw = ob.w;
      let bh = ob.h;

      if (inter.handle.includes('e')) bw = Math.max(minDim, ob.w + dx);
      if (inter.handle.includes('s')) bh = Math.max(minDim, ob.h + dy);
      if (inter.handle.includes('w')) {
        const nx = Math.min(ob.maxX - minDim, ob.minX + dx);
        bw = ob.maxX - nx;
        bx = nx;
      }
      if (inter.handle.includes('n')) {
        const ny = Math.min(ob.maxY - minDim, ob.minY + dy);
        bh = ob.maxY - ny;
        by = ny;
      }

      if (!e.altKey) {
        const others = sceneRef.current.elements
          .filter(
            (el) =>
              !inter.origElements.has(el.id) &&
              !hiddenLayersSet.has(el.layerId ?? 2) &&
              el.brushKind !== 'eraser_paint'
          )
          .map((el) => getElementBounds(el));
        const resSnap = computeResizeSmartAlign(
          { x: bx, y: by, width: bw, height: bh },
          inter.handle,
          others,
          8 / sceneRef.current.viewport.zoom
        );
        bx = resSnap.box.x;
        by = resSnap.box.y;
        bw = resSnap.box.width;
        bh = resSnap.box.height;
        smartAlignRef.current = {
          guides: resSnap.guides,
          spacings: resSnap.spacings,
          sizeMatches: resSnap.sizeMatches,
        };
      } else {
        smartAlignRef.current = null;
      }

      const next = sceneRef.current.elements.map((el) => {
        const orig = inter.origElements.get(el.id);
        if (!orig) return el;
        if (inter.origElements.size === 1) {
          return resizeElementFromOrig(
            orig,
            { x: bx, y: by, width: bw, height: bh },
            inter.handle,
            snapCoord
          );
        }
        const eb = getElementBounds(orig);
        const relX = (eb.minX - ob.minX) / Math.max(1, ob.w);
        const relY = (eb.minY - ob.minY) / Math.max(1, ob.h);
        const relW = eb.w / Math.max(1, ob.w);
        const relH = eb.h / Math.max(1, ob.h);
        return resizeElementFromOrig(
          orig,
          {
            x: bx + relX * bw,
            y: by + relY * bh,
            width: Math.max(8, relW * bw),
            height: Math.max(8, relH * bh),
          },
          inter.handle,
          snapCoord
        );
      });
      const nextScene = { ...sceneRef.current, elements: syncBoundArrows(next) };
      sceneRef.current = nextScene;
      onChangeSceneRef.current(nextScene);
      return;
    }

    if (inter.mode === 'rotate') {
      const curAngle = Math.atan2(pt.y - inter.center.y, pt.x - inter.center.x);
      let deltaAngle = curAngle - inter.startAngle;
      if (e.shiftKey) {
        const step = Math.PI / 12;
        deltaAngle = Math.round(deltaAngle / step) * step;
      }
      const next = sceneRef.current.elements.map((el) => {
        const orig = inter.origElements.get(el.id);
        if (!orig) return el;
        const origAngle = orig.angle ?? 0;
        if (inter.origElements.size === 1) {
          return { ...el, angle: origAngle + deltaAngle };
        }
        const ob = getElementBounds(orig);
        const ocx = (ob.minX + ob.maxX) / 2;
        const ocy = (ob.minY + ob.maxY) / 2;
        const rotC = rotatePointAround(ocx, ocy, inter.center.x, inter.center.y, deltaAngle);
        return {
          ...el,
          x: orig.x + (rotC.x - ocx),
          y: orig.y + (rotC.y - ocy),
          angle: origAngle + deltaAngle,
        };
      });
      const nextScene = { ...sceneRef.current, elements: syncBoundArrows(next) };
      sceneRef.current = nextScene;
      onChangeSceneRef.current(nextScene);
      return;
    }

    if (inter.mode === 'draw') {
      const el = inter.element;
      if (inter.rawFreehandSnapshot) {
        // Already snapped on hold; keep snapped shape stable until pointer up
        return;
      }
      if (el.type === 'freedraw') {
        if (el.brushKind === 'tape' && el.tapeDrawMode === 'rectangle') {
          const minX = Math.min(inter.startWorld.x, pt.x);
          const minY = Math.min(inter.startWorld.y, pt.y);
          const w = Math.max(4, Math.abs(pt.x - inter.startWorld.x));
          const h = Math.max(4, Math.abs(pt.y - inter.startWorld.y));
          const updated: ExcaliElement = {
            ...el,
            x: minX,
            y: minY,
            width: w,
            height: h,
            points: [
              { x: 0, y: 0 },
              { x: w, y: h },
            ],
          };
          inter.element = updated;
          draftElementRef.current = updated;
          scheduleLiveStrokeOverlay();
          return;
        }
        if (
          (el.brushKind === 'tape' && el.tapeDrawMode === 'line') ||
          (el.brushKind === 'highlighter' && highlighterStraight)
        ) {
          const updated: ExcaliElement = {
            ...el,
            points: [
              { x: 0, y: 0 },
              { x: pt.x - el.x, y: pt.y - el.y },
            ],
          };
          inter.element = updated;
          draftElementRef.current = updated;
          scheduleLiveStrokeOverlay();
          return;
        }
        const nativeEvt = e.nativeEvent as PointerEvent & {
          getCoalescedEvents?: () => PointerEvent[];
        };
        const coalesced =
          typeof nativeEvt.getCoalescedEvents === 'function'
            ? nativeEvt.getCoalescedEvents()
            : null;
        const samples = coalesced && coalesced.length > 0 ? coalesced : [e.nativeEvent];
        const prevPts = el.points || [{ x: 0, y: 0 }];
        let nextPts = prevPts;
        let last = prevPts[prevPts.length - 1];
        const weight = stabilizer === 'weighted' ? 0.42 : stabilizer === 'basic' ? 0.68 : 1;
        const t0 = strokeStartTimeRef.current || 0;
        const rCfg =
          rulerMode !== 'off'
            ? (() => {
                const rCenter = rulerPos ?? getViewportCenterWorld();
                return {
                  mode: rulerMode,
                  cx: rCenter.x,
                  cy: rCenter.y,
                  angle: rulerAngle,
                  radius: rulerRadius,
                  round: false,
                  padding: getEffectiveRulerDrawPadding(el.brushKind, el.strokeWidth || 2),
                };
              })()
            : null;

        for (const sample of samples) {
          const rawSp = screenToWorld(sample.clientX, sample.clientY);
          const sp = rCfg ? snapPointWithRulerLock(rawSp, rCfg, rulerStrokeLockRef.current) : rawSp;
          const rawRelX = sp.x - el.x;
          const rawRelY = sp.y - el.y;
          const isRulerEdgeLocked = Boolean(
            rulerStrokeLockRef.current && rulerStrokeLockRef.current.kind !== 'barrier'
          );
          const relX = isRulerEdgeLocked
            ? rawRelX
            : last.x + (rawRelX - last.x) * weight;
          const relY = isRulerEdgeLocked
            ? rawRelY
            : last.y + (rawRelY - last.y) * weight;
          if (Math.hypot(relX - last.x, relY - last.y) >= 1.8) {
            const hasPressure =
              sample.pointerType === 'pen' ||
              (sample.pressure > 0 && Math.abs(sample.pressure - 0.5) > 0.01);
            const ptNext = sanitizeExcaliPoint({
              x: relX,
              y: relY,
              ...(hasPressure ? { p: sample.pressure } : {}),
              t: Math.max(0, (sample.timeStamp || Date.now()) - t0),
            });
            if (nextPts === prevPts) nextPts = [...prevPts];
            nextPts.push(ptNext);
            last = ptNext;
          }
        }
        if (nextPts !== prevPts) {
          const updated: ExcaliElement = { ...el, points: nextPts };
          inter.element = updated;
          draftElementRef.current = updated;
          scheduleLiveStrokeOverlay();
          if (rulerMode === 'off' && (shapeRecognition || holdToErase) && el.brushKind !== 'tape' && el.brushKind !== 'eraser_paint') {
            clearShapeHoldTimer();
            shapeHoldTimerRef.current = window.setTimeout(trySnapCurrentStrokeToShape, 520);
          }
        }
      } else if (
        el.type === 'arrow' ||
        el.type === 'line' ||
        el.type === 'curve' ||
        el.type === 's_curve' ||
        el.type === 'step_line' ||
        el.type === 'wavy_line'
      ) {
        let rPt = pt;
        if (rulerMode !== 'off') {
          const rCenter = rulerPos ?? getViewportCenterWorld();
          rPt = snapPointWithRulerLock(
            pt,
            {
              mode: rulerMode,
              cx: rCenter.x,
              cy: rCenter.y,
              angle: rulerAngle,
              radius: rulerRadius,
              round: false,
              padding: Math.max(0.75, (el.strokeWidth || 2) / 2),
            },
            rulerStrokeLockRef.current
          );
        }
        let ex = rulerMode !== 'off' ? rPt.x : snapCoord(pt.x);
        let ey = rulerMode !== 'off' ? rPt.y : snapCoord(pt.y);
        if (e.shiftKey) {
          const angle =
            Math.round(Math.atan2(ey - el.y, ex - el.x) / (Math.PI / 4)) * (Math.PI / 4);
          const dist = Math.hypot(ex - el.x, ey - el.y);
          ex = el.x + Math.cos(angle) * dist;
          ey = el.y + Math.sin(angle) * dist;
          smartAlignRef.current = null;
        } else if (!e.altKey && rulerMode === 'off') {
          const others = sceneRef.current.elements
            .filter(
              (o) => !hiddenLayersSet.has(o.layerId ?? 2) && o.brushKind !== 'eraser_paint'
            )
            .map((o) => getElementBounds(o));
          const aligned = computeDrawSmartAlign(
            { x: el.x, y: el.y },
            pt,
            true,
            others,
            8 / sceneRef.current.viewport.zoom
          );
          ex = Math.round(aligned.x);
          ey = Math.round(aligned.y);
          smartAlignRef.current = {
            guides: aligned.guides,
            spacings: aligned.spacings,
            sizeMatches: aligned.sizeMatches,
          };
        }
        const updated: ExcaliElement = {
          ...el,
          width: ex - el.x,
          height: ey - el.y,
          points: [
            { x: 0, y: 0 },
            { x: ex - el.x, y: ey - el.y },
          ],
        };
        inter.element = updated;
        draftElementRef.current = updated;
        scheduleLiveStrokeOverlay();
      } else {
        let shapePt = pt;
        if (rulerMode !== 'off') {
          const rCenter = rulerPos ?? getViewportCenterWorld();
          shapePt = snapPointWithRulerLock(
            pt,
            {
              mode: rulerMode,
              cx: rCenter.x,
              cy: rCenter.y,
              angle: rulerAngle,
              radius: rulerRadius,
              round: false,
              padding: Math.max(0.75, (el.strokeWidth || 2) / 2),
            },
            rulerStrokeLockRef.current
          );
        }
        let sx = rulerMode !== 'off' ? shapePt.x : snapCoord(shapePt.x);
        let sy = rulerMode !== 'off' ? shapePt.y : snapCoord(shapePt.y);
        if (e.shiftKey) {
          let w = sx - inter.startWorld.x;
          let h = sy - inter.startWorld.y;
          const side = Math.max(Math.abs(w), Math.abs(h));
          w = Math.sign(w || 1) * side;
          h = Math.sign(h || 1) * side;
          sx = inter.startWorld.x + w;
          sy = inter.startWorld.y + h;
          smartAlignRef.current = null;
        } else if (!e.altKey && rulerMode === 'off') {
          const others = sceneRef.current.elements
            .filter(
              (o) => !hiddenLayersSet.has(o.layerId ?? 2) && o.brushKind !== 'eraser_paint'
            )
            .map((o) => getElementBounds(o));
          const aligned = computeDrawSmartAlign(
            inter.startWorld,
            pt,
            false,
            others,
            8 / sceneRef.current.viewport.zoom
          );
          sx = Math.round(aligned.x);
          sy = Math.round(aligned.y);
          smartAlignRef.current = {
            guides: aligned.guides,
            spacings: aligned.spacings,
            sizeMatches: aligned.sizeMatches,
          };
        }
        const w = sx - inter.startWorld.x;
        const h = sy - inter.startWorld.y;
        const nx = w < 0 ? inter.startWorld.x + w : inter.startWorld.x;
        const ny = h < 0 ? inter.startWorld.y + h : inter.startWorld.y;
        const updated: ExcaliElement = {
          ...el,
          x: nx,
          y: ny,
          width: Math.max(8, Math.abs(w)),
          height: Math.max(8, Math.abs(h)),
        };
        inter.element = updated;
        draftElementRef.current = updated;
        scheduleLiveStrokeOverlay();
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    clearLongPressTimer();
    clearShapeHoldTimer();
    clearRulerHoldTimer();
    rulerStrokeLockRef.current = null;
    eraserHoverPressureRef.current = null;
    smartAlignRef.current = null;
    if (e.pointerType === 'pen' && activePenPointerIdRef.current === e.pointerId) {
      activePenPointerIdRef.current = null;
    }
    if (e.pointerType === 'touch') {
      touchPointersRef.current.delete(e.pointerId);
      if (touchPointersRef.current.size < 2) {
        if (pinchRef.current && panActiveRef.current) {
          panActiveRef.current = false;
          commitViewport(liveViewportRef.current);
        }
        pinchRef.current = null;
        rulerPinchRef.current = null;
      }
    }
    const inter = interactionRef.current;
    interactionRef.current = null;
    setIsActivelyDrawing(false);
    if (!inter || inter.mode === 'drag_ruler' || inter.mode === 'rotate_ruler' || inter.mode === 'resize_ruler') return;

    if (inter.mode === 'pan') {
      panActiveRef.current = false;
      commitViewport(liveViewportRef.current);
      return;
    }

    if (inter.mode === 'magnifier') {
      const endPt = screenToWorld(e.clientX, e.clientY);
      setMagnifierBox(null);
      const wrap = wrapperRef.current;
      const rect = wrap?.getBoundingClientRect();
      if (!rect) return;
      const dragDist = Math.hypot(e.clientX - inter.startClientX, e.clientY - inter.startClientY);
      const curVp = liveViewportRef.current;
      if (dragDist > 12) {
        const minX = Math.min(inter.startWorld.x, endPt.x);
        const maxX = Math.max(inter.startWorld.x, endPt.x);
        const minY = Math.min(inter.startWorld.y, endPt.y);
        const maxY = Math.max(inter.startWorld.y, endPt.y);
        const bw = Math.max(20, maxX - minX);
        const bh = Math.max(20, maxY - minY);
        const nextZoom = Math.max(0.25, Math.min(3, Number(Math.min(rect.width / bw, rect.height / bh).toFixed(2))));
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        commitViewport({
          x: Math.round(rect.width / 2 - cx * nextZoom),
          y: Math.round(rect.height / 2 - cy * nextZoom),
          zoom: nextZoom,
        });
      } else {
        const zoomOut = e.shiftKey || e.altKey || e.button === 2;
        const factor = zoomOut ? 0.74 : 1.35;
        const nextZoom = Math.max(0.25, Math.min(3, Number((curVp.zoom * factor).toFixed(2))));
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const wx = (mx - curVp.x) / curVp.zoom;
        const wy = (my - curVp.y) / curVp.zoom;
        commitViewport({
          x: Math.round(mx - wx * nextZoom),
          y: Math.round(my - wy * nextZoom),
          zoom: nextZoom,
        });
      }
      return;
    }

    if (inter.mode === 'crop') {
      renderCanvas();
      return;
    }

    if (inter.mode === 'erase') {
      if (inter.erasedIds.size > 0) {
        const prevSnap = snapshotFromScene({
          ...sceneRef.current,
          elements: inter.origElements,
        });
        setPast((p) => [...p.slice(-49), prevSnap]);
        setFuture([]);
      }
      renderCanvas();
      return;
    }

    if (inter.mode === 'paint_erase') {
      const el = inter.element;
      if (el.points && el.points.length > 0) {
        const b = getElementBounds(el);
        const absNorm = el.points.map((p) =>
          sanitizeExcaliPoint({
            x: el.x + p.x - b.minX,
            y: el.y + p.y - b.minY,
            ...(typeof p.p === 'number' ? { p: p.p } : {}),
          })
        );
        const simpErase = absNorm.length > 6 ? simplifyStrokePointsRDP(absNorm, 0.8) : absNorm;
        const finalized: ExcaliElement = {
          ...el,
          x: b.minX,
          y: b.minY,
          width: b.w,
          height: b.h,
          points: simpErase,
        };
        commitElements([...sceneRef.current.elements, finalized]);
        panCacheMetaRef.current.valid = false;
        suppressDraftRenderRef.current = true;
        renderCanvas();
        suppressDraftRenderRef.current = false;
      }
      clearLiveStrokeOverlay();
      setDraftElement(null);
      return;
    }

    if (inter.mode === 'marquee') {
      const pt = screenToWorld(e.clientX, e.clientY);
      const minX = Math.min(inter.startWorld.x, pt.x);
      const maxX = Math.max(inter.startWorld.x, pt.x);
      const minY = Math.min(inter.startWorld.y, pt.y);
      const maxY = Math.max(inter.startWorld.y, pt.y);
      if (maxX - minX > 5 || maxY - minY > 5) {
        const picked = sceneRef.current.elements
          .filter(
            (el) =>
              !hiddenLayersSet.has(el.layerId ?? 2) &&
              !isElementLocked(el) &&
              el.brushKind !== 'eraser_paint'
          )
          .filter((el) => {
            const b = getElementBounds(el);
            return b.maxX >= minX && b.minX <= maxX && b.maxY >= minY && b.minY <= maxY;
          })
          .map((el) => el.id);
        setSelectedIds(picked);
      }
      setMarquee(null);
      return;
    }

    if (inter.mode === 'lasso') {
      const poly = inter.points;
      clearLiveStrokeOverlay();
      setLassoPoints(null);
      const polyBounds = poly.length > 0 ? computePolygonBounds(poly) : null;
      const isTap =
        poly.length < 3 ||
        (polyBounds !== null && polyBounds.width < 6 && polyBounds.height < 6);
      if (isTap && poly.length >= 1) {
        const tapPt = poly[0];
        const hit = [...sceneRef.current.elements]
          .reverse()
          .find(
            (el) =>
              isOnActivePage(el) &&
              !hiddenLayersSet.has(el.layerId ?? 2) &&
              !isElementLocked(el) &&
              el.brushKind !== 'eraser_paint' &&
              hitTestElement(el, tapPt.x, tapPt.y, 12)
          );
        if (hit) {
          const clusterIds = hit.groupId
            ? sceneRef.current.elements
                .filter((x) => x.groupId === hit.groupId)
                .map((x) => x.id)
            : [hit.id];
          setSelectedIds(clusterIds);
        } else if (!e.shiftKey) {
          setSelectedIds([]);
        }
        return;
      }
      if (poly.length >= 3) {
        const picked = sceneRef.current.elements
          .filter(
            (el) =>
              !hiddenLayersSet.has(el.layerId ?? 2) &&
              !isElementLocked(el) &&
              el.brushKind !== 'eraser_paint'
          )
          .filter((el) => {
            const b = getElementBounds(el);
            const cx = (b.minX + b.maxX) / 2;
            const cy = (b.minY + b.maxY) / 2;
            if (isPointInPolygon(cx, cy, poly)) return true;
            if (el.points && el.points.length > 0) {
              return el.points.some((p) => isPointInPolygon(el.x + p.x, el.y + p.y, poly));
            }
            return (
              isPointInPolygon(b.minX, b.minY, poly) ||
              isPointInPolygon(b.maxX, b.minY, poly) ||
              isPointInPolygon(b.maxX, b.maxY, poly) ||
              isPointInPolygon(b.minX, b.maxY, poly)
            );
          })
          .map((el) => el.id);
        setSelectedIds(picked);
      }
      return;
    }

    if (inter.mode === 'free_select') {
      const poly = inter.points;
      clearLiveStrokeOverlay();
      setLassoPoints(null);
      if (poly.length >= 3) {
        const polyBounds = computePolygonBounds(poly);
        const unlockedVisibleEls = sceneRef.current.elements.filter(
          (el) =>
            isOnActivePage(el) &&
            !hiddenLayersSet.has(el.layerId ?? 2) &&
            !isElementLocked(el)
        );
        const overlappingLayerIds = Array.from(
          new Set(
            unlockedVisibleEls
              .filter((el) => {
                if (el.brushKind === 'eraser_paint') return false;
                const eb = getElementBounds(el);
                return (
                  eb.maxX >= polyBounds.minX &&
                  eb.minX <= polyBounds.maxX &&
                  eb.maxY >= polyBounds.minY &&
                  eb.minY <= polyBounds.maxY
                );
              })
              .map((el) => el.layerId ?? 2)
          )
        );

        // MS Paint exact pixel cutout from ALL unlocked visible layers (locked/hidden layers untouched)
        let didPixelCut = false;
        const wrap = wrapperRef.current;
        if (wrap && overlappingLayerIds.length > 0 && polyBounds.width >= 3 && polyBounds.height >= 3) {
          try {
            const rect = wrap.getBoundingClientRect();
            const baseW = Math.max(1, Math.round(rect.width || 800));
            const baseH = Math.max(1, Math.round(rect.height || 600));
            const capScale = Math.min(1, 1024 / Math.max(baseW, baseH));
            const capW = Math.max(16, Math.round(baseW * capScale));
            const capH = Math.max(16, Math.round(baseH * capScale));
            const capCvs = document.createElement('canvas');
            capCvs.width = capW;
            capCvs.height = capH;
            const capCtx = capCvs.getContext('2d');
            if (capCtx) {
              const vp = liveViewportRef.current;
              const capRc = rough.canvas(capCvs);
              const orderedUnlocked = sortElementsForPaintOrder(unlockedVisibleEls, layerOrderMap);
              const lCvs = document.createElement('canvas');
              lCvs.width = capW;
              lCvs.height = capH;
              const lCtx = lCvs.getContext('2d');
              if (lCtx) {
                const lRc = rough.canvas(lCvs);
                const buckets = new Map<ExcaliLayerId, ExcaliElement[]>();
                for (const el of orderedUnlocked) {
                  const lid = el.layerId ?? 2;
                  let arr = buckets.get(lid);
                  if (!arr) {
                    arr = [];
                    buckets.set(lid, arr);
                  }
                  arr.push(el);
                }
                for (const [, layerEls] of buckets) {
                  lCtx.setTransform(1, 0, 0, 1, 0, 0);
                  lCtx.clearRect(0, 0, capW, capH);
                  lCtx.setTransform(capScale, 0, 0, capScale, 0, 0);
                  lCtx.translate(vp.x, vp.y);
                  lCtx.scale(vp.zoom, vp.zoom);
                  for (const el of layerEls) {
                    drawElementOnCtx(lCtx, lRc, el, resolvedBgColor);
                  }
                  capCtx.setTransform(1, 0, 0, 1, 0, 0);
                  capCtx.drawImage(lCvs, 0, 0);
                }
              } else {
                capCtx.setTransform(capScale, 0, 0, capScale, 0, 0);
                capCtx.translate(vp.x, vp.y);
                capCtx.scale(vp.zoom, vp.zoom);
                for (const el of orderedUnlocked) {
                  drawElementOnCtx(capCtx, capRc, el, resolvedBgColor);
                }
              }

              const capPoly = poly.map((p) => ({
                x: (p.x * vp.zoom + vp.x) * capScale,
                y: (p.y * vp.zoom + vp.y) * capScale,
              }));
              const imgData = capCtx.getImageData(0, 0, capW, capH);
              const extracted = extractPixelCutoutFromImageData(imgData.data, capW, capH, capPoly);
              if (extracted && extracted.nonEmptyPixels > 0) {
                const outCvs = document.createElement('canvas');
                outCvs.width = extracted.cropW;
                outCvs.height = extracted.cropH;
                const outCtx = outCvs.getContext('2d');
                if (outCtx) {
                  const cutImg = outCtx.createImageData(extracted.cropW, extracted.cropH);
                  cutImg.data.set(extracted.cutoutData);
                  outCtx.putImageData(cutImg, 0, 0);
                  let cutoutUrl = '';
                  let cutoutMime = 'image/png';
                  try {
                    const webp = outCvs.toDataURL('image/webp', 0.9);
                    if (webp && webp.startsWith('data:image/webp')) {
                      cutoutUrl = webp;
                      cutoutMime = 'image/webp';
                    }
                  } catch {
                    // Fallback to PNG
                  }
                  if (!cutoutUrl) {
                    cutoutUrl = outCvs.toDataURL('image/png');
                    cutoutMime = 'image/png';
                  }
                  if (cutoutUrl && cutoutUrl.startsWith('data:image/')) {
                    const wx = (extracted.cropX / capScale - vp.x) / vp.zoom;
                    const wy = (extracted.cropY / capScale - vp.y) / vp.zoom;
                    const ww = Math.max(4, extracted.cropW / capScale / vp.zoom);
                    const wh = Math.max(4, extracted.cropH / capScale / vp.zoom);
                    const relOutline = poly.map((p) =>
                      sanitizeExcaliPoint({ x: p.x - wx, y: p.y - wy })
                    );
                    const topUnlockedLayer =
                      overlappingLayerIds[overlappingLayerIds.length - 1] ?? activeLayer;
                    const isLarge = cutoutUrl.length > INLINE_BASE64_LIMIT_BYTES;
                    const attId = isLarge ? `att_cut_${makeExcaliId()}` : undefined;
                    if (attId) {
                      void putAttachmentData(attId, cutoutUrl);
                      onSaveAttachment?.({
                        id: attId,
                        filename: `cutout-${attId}.${cutoutMime === 'image/webp' ? 'webp' : 'png'}`,
                        mimeType: cutoutMime,
                        size: Math.floor((cutoutUrl.length * 3) / 4),
                        dataUrl: cutoutUrl,
                      });
                    }
                    const holeEls = overlappingLayerIds.map((lid) =>
                      buildFreeSelectHoleElement(
                        poly,
                        lid,
                        pageMode === 'paged' ? activePageId : undefined
                      )
                    );
                    const cutoutEl: ExcaliElement = {
                      id: makeExcaliId(),
                      type: 'image',
                      x: wx,
                      y: wy,
                      width: ww,
                      height: wh,
                      strokeColor: 'transparent',
                      backgroundColor: 'transparent',
                      fillStyle: 'solid',
                      strokeWidth: 0,
                      strokeStyle: 'solid',
                      roughness: 0,
                      opacity: 100,
                      seed: makeSeed(),
                      ...(attId
                        ? { attachmentId: attId, attachmentMimeType: cutoutMime }
                        : { imageDataUrl: cutoutUrl }),
                      isCutout: true,
                      cutoutPoly: relOutline,
                      layerId: topUnlockedLayer,
                      ...(pageMode === 'paged' ? { pageId: activePageId } : {}),
                    };
                    // Preload cutout image immediately so it renders on the very next frame
                    if (typeof Image !== 'undefined') {
                      const preImg = new Image();
                      preImg.onload = () => renderCanvasRef.current();
                      preImg.src = cutoutUrl;
                      imageCacheRef.current.set(cutoutUrl, preImg);
                    }
                    // One single undo snapshot restores everything (removes holes & cutout)
                    commitElements([...sceneRef.current.elements, ...holeEls, cutoutEl]);
                    setSelectedIds([cutoutEl.id]);
                    setFloatingCutoutId(cutoutEl.id);
                    showToast('Cut selection — drag to move, tap outside to place');
                    didPixelCut = true;
                  }
                }
              }
            }
          } catch {
            // Canvas getImageData unavailable (e.g., jsdom); fall through to vector split
          }
        }

        if (!didPixelCut) {
          const nextEls: ExcaliElement[] = [];
          const pickedIds: string[] = [];
          let splitCount = 0;
          for (const el of sceneRef.current.elements) {
            if (
              hiddenLayersSet.has(el.layerId ?? 2) ||
              isElementLocked(el) ||
              el.brushKind === 'eraser_paint'
            ) {
              nextEls.push(el);
              continue;
            }
            if (el.type === 'freedraw') {
              const res = splitFreedrawByPolygon(el, poly);
              if (res.didSplit) splitCount++;
              nextEls.push(...res.outside, ...res.inside);
              for (const cutEl of res.inside) pickedIds.push(cutEl.id);
            } else {
              const b = getElementBounds(el);
              const cx = (b.minX + b.maxX) / 2;
              const cy = (b.minY + b.maxY) / 2;
              nextEls.push(el);
              if (isPointInPolygon(cx, cy, poly)) pickedIds.push(el.id);
            }
          }
          if (splitCount > 0) {
            commitElements(nextEls);
          }
          setSelectedIds(pickedIds);
          if (pickedIds.length > 0) {
            showToast(
              splitCount > 0
                ? `Cut ${pickedIds.length} piece(s) inside loop`
                : `Selected ${pickedIds.length} item(s) inside loop`
            );
          }
        }
      }
      return;
    }

    if (inter.mode === 'move') {
      if (inter.moved) {
        const prevElements = sceneRef.current.elements.map(
          (el) => inter.origElements.get(el.id) ?? el
        );
        const prevSnap = snapshotFromScene({ ...sceneRef.current, elements: prevElements });
        setPast((p) => [...p.slice(-49), prevSnap]);
        setFuture([]);
      } else if (inter.origElements.size === 1) {
        const onlyEl = Array.from(inter.origElements.values())[0];
        if (onlyEl?.brushKind === 'tape') {
          commitElements(
            sceneRef.current.elements.map((el) =>
              el.id === onlyEl.id ? { ...el, tapeRevealed: !el.tapeRevealed } : el
            ),
            false
          );
        }
      }
      renderCanvas();
      return;
    }

    if (inter.mode === 'resize' || inter.mode === 'rotate') {
      const prevElements = sceneRef.current.elements.map(
        (el) => inter.origElements.get(el.id) ?? el
      );
      const prevSnap = snapshotFromScene({ ...sceneRef.current, elements: prevElements });
      setPast((p) => [...p.slice(-49), prevSnap]);
      setFuture([]);
      renderCanvas();
      return;
    }

    if (inter.mode === 'draw') {
      const el = inter.element;
      const b = getElementBounds(el);
      if (b.w < 6 && b.h < 6 && el.type !== 'freedraw') {
        clearLiveStrokeOverlay();
        setDraftElement(null);
        return;
      }

      let finalized = el;
      if (el.brushKind === 'tape' && el.tapeDrawMode === 'rectangle') {
        finalized = {
          ...el,
          width: Math.max(18, el.width),
          height: Math.max(12, el.height),
        };
      } else if (el.type === 'freedraw' && el.points && el.points.length > 0) {
        const normalizedPts = el.points.map((p) =>
          sanitizeExcaliPoint({
            x: el.x + p.x - b.minX,
            y: el.y + p.y - b.minY,
            ...(typeof p.p === 'number' ? { p: p.p } : {}),
            ...(typeof p.t === 'number' ? { t: p.t } : {}),
          })
        );
        const simplifiedPts =
          normalizedPts.length > 6 ? simplifyStrokePointsRDP(normalizedPts, 0.8) : normalizedPts;
        finalized = {
          ...el,
          x: b.minX,
          y: b.minY,
          width: b.w,
          height: b.h,
          points: simplifiedPts,
        };
      } else if (el.type === 'arrow' && el.points && el.points.length >= 2) {
        const endPt = {
          x: el.x + el.points[el.points.length - 1].x,
          y: el.y + el.points[el.points.length - 1].y,
        };
        const endTarget = [...sceneRef.current.elements]
          .reverse()
          .find(
            (cand) =>
              cand.id !== el.startBindingId &&
              BINDABLE_TYPES.has(cand.type) &&
              hitTestElement(cand, endPt.x, endPt.y, 14)
          );
        if (endTarget) {
          finalized = { ...el, endBindingId: endTarget.id };
        }
      }

      const added: ExcaliElement[] = [finalized];
      if (finalized.type === 'freedraw' && symmetryMode !== 'off') {
        const rect = wrapperRef.current?.getBoundingClientRect();
        const { x: vpX, y: vpY, zoom } = sceneRef.current.viewport;
        const cx = ((rect?.width || 600) / 2 - vpX) / zoom;
        const cy = ((rect?.height || 420) / 2 - vpY) / zoom;
        added.push(...buildSymmetryMirrors(finalized, symmetryMode, cx, cy));
      }

      const nextList = syncBoundArrows([...sceneRef.current.elements, ...added]);
      if (inter.rawFreehandSnapshot) {
        // Two-step Undo: 1st Undo restores raw freehand stroke; 2nd Undo removes it
        const preSnap = snapshotFromScene(sceneRef.current);
        const rawList = syncBoundArrows([...sceneRef.current.elements, inter.rawFreehandSnapshot]);
        const rawSnap = snapshotFromScene({ ...sceneRef.current, elements: rawList });
        setPast((p) => [...p.slice(-48), preSnap, rawSnap]);
        setFuture([]);
        const nextScene = { ...sceneRef.current, elements: nextList };
        sceneRef.current = nextScene;
        onChangeSceneRef.current(nextScene);
      } else {
        commitElements(nextList);
      }
      // Paint committed stroke to main canvas via O(1) tail-append BEFORE clearing live overlay so strokes never vanish/flash
      panCacheMetaRef.current.valid = false;
      suppressDraftRenderRef.current = true;
      renderCanvas();
      suppressDraftRenderRef.current = false;
      clearLiveStrokeOverlay();
      setDraftElement(null);
      // Scribble-to-erase (opt-in): compact zigzag stroke erases overlapping strokes
      if (
        scribbleToErase &&
        finalized.type === 'freedraw' &&
        finalized.brushKind !== 'tape' &&
        finalized.brushKind !== 'eraser_paint' &&
        finalized.points &&
        finalized.points.length >= 8
      ) {
        let turns = 0;
        for (let i = 2; i < finalized.points.length; i++) {
          const dx1 = finalized.points[i - 1].x - finalized.points[i - 2].x;
          const dx2 = finalized.points[i].x - finalized.points[i - 1].x;
          const dy1 = finalized.points[i - 1].y - finalized.points[i - 2].y;
          const dy2 = finalized.points[i].y - finalized.points[i - 1].y;
          if ((dx1 * dx2 < -4 && Math.abs(dx2) > 2) || (dy1 * dy2 < -4 && Math.abs(dy2) > 2)) {
            turns++;
          }
        }
        if (turns >= 4) {
          const fb = getElementBounds(finalized);
          const remaining = sceneRef.current.elements.filter((cand) => {
            if (isElementLocked(cand)) return true;
            if (eraseHighlighterOnly && cand.brushKind !== 'highlighter') return true;
            if (eraseTapeOnly && cand.brushKind !== 'tape') return true;
            const cb = getElementBounds(cand);
            const overlaps =
              cb.minX <= fb.maxX &&
              cb.maxX >= fb.minX &&
              cb.minY <= fb.maxY &&
              cb.maxY >= fb.minY;
            return !overlaps;
          });
          if (remaining.length < sceneRef.current.elements.length) {
            commitElements(remaining);
            setSelectedIds([]);
            showToast('Scribble erased');
            return;
          }
        }
      }

      const isRectTape = finalized.brushKind === 'tape' && finalized.tapeDrawMode === 'rectangle';
      const isAutoSelectShape =
        isRectTape ||
        (finalized.type !== 'freedraw' &&
          finalized.type !== 'text' &&
          SHAPE_TOOLS.has(finalized.type as ExcaliTool));
      setSelectedIds(isAutoSelectShape ? [finalized.id] : []);
      if (!lockTool && finalized.type !== 'freedraw' && !inter.rawFreehandSnapshot) {
        setTool(selectMode);
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (effectiveReadOnly) return;
    refreshWrapperRect();
    if (tool === 'polygon' && polygonDraftPts && polygonDraftPts.length >= 3) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of polygonDraftPts) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const closedPts = [...polygonDraftPts, polygonDraftPts[0]].map((p) => ({
        x: p.x - minX,
        y: p.y - minY,
      }));
      const polyEl: ExcaliElement = {
        id: makeExcaliId(),
        type: 'freedraw',
        x: minX,
        y: minY,
        width: Math.max(8, maxX - minX),
        height: Math.max(8, maxY - minY),
        strokeColor: styleDefaults.strokeColor,
        backgroundColor: styleDefaults.backgroundColor,
        fillStyle: styleDefaults.fillStyle,
        strokeWidth: styleDefaults.strokeWidth,
        strokeStyle: styleDefaults.strokeStyle,
        roughness: 0,
        opacity: styleDefaults.opacity,
        seed: makeSeed(),
        points: closedPts,
        brushKind: 'pen',
        layerId: activeLayer,
        ...(pageMode === 'paged' ? { pageId: activePageId } : {}),
      };
      commitElements([...sceneRef.current.elements, polyEl]);
      setPolygonDraftPts(null);
      showToast('Closed polygon');
      return;
    }
    const pt = screenToWorld(e.clientX, e.clientY);
    const visibleEls = scene.elements.filter((el) => !hiddenLayersSet.has(el.layerId ?? 2));
    const hit = [...sortElementsForPaintOrder(visibleEls, layerOrderMap)]
      .reverse()
      .find(
        (el) => el.type !== 'image' && el.type !== 'freedraw' && hitTestElement(el, pt.x, pt.y)
      );

    if (hit) {
      if (isElementLocked(hit)) {
        showToast('Layer or item is locked');
        return;
      }
      setSelectedIds([hit.id]);
      if (hit.type === 'table') {
        setEditingTableId(hit.id);
        return;
      }
      if (hit.type === 'chart' || hit.type === 'network_node') {
        setOpenMenu('style');
        return;
      }
      setEditingTextId(hit.id);
      if (hit.type === 'card') {
        setEditingTextValue(
          [hit.text || 'Card Title', hit.cardBody || ''].filter(Boolean).join('\n')
        );
      } else {
        setEditingTextValue(hit.text || '');
      }
      return;
    }

    // Only Text tool + single tap creates new text; double-click on empty canvas must not trigger accidental text boxes.
    return;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const commitWheelDebounced = () => {
      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
      }
      wheelCommitTimerRef.current = window.setTimeout(() => {
        wheelCommitTimerRef.current = null;
        panActiveRef.current = false;
        commitViewport(liveViewportRef.current);
      }, 120);
    };
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const rect = wrapperRef.current?.getBoundingClientRect();
      if (!rect) return;
      const cur = liveViewportRef.current;
      const oldZoom = cur.zoom;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      const newZoom = Math.max(0.25, Math.min(3, Number((oldZoom * factor).toFixed(2))));
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const wx = (mx - cur.x) / oldZoom;
      const wy = (my - cur.y) / oldZoom;
      panActiveRef.current = true;
      liveViewportRef.current = {
        x: Math.round(mx - wx * newZoom),
        y: Math.round(my - wy * newZoom),
        zoom: newZoom,
      };
      scheduleLiveRender();
      commitWheelDebounced();
    } else if (fullscreen) {
      e.preventDefault();
      const cur = liveViewportRef.current;
      panActiveRef.current = true;
      liveViewportRef.current = {
        ...cur,
        x: Math.round(cur.x - e.deltaX),
        y: Math.round(cur.y - e.deltaY),
      };
      scheduleLiveRender();
      commitWheelDebounced();
    }
  };

  const selectedElements = useMemo(
    () => scene.elements.filter((el) => selectedIds.includes(el.id)),
    [scene.elements, selectedIds]
  );
  const primarySelected = selectedElements[0] ?? null;

  const updateSelectedProps = useCallback(
    (patch: Partial<ExcaliElement>) => {
      if (
        patch.strokeColor !== undefined &&
        (tool === 'tape' ||
          sceneRef.current.elements.some(
            (el) => selectedIds.includes(el.id) && el.brushKind === 'tape'
          ))
      ) {
        setTapeColor(patch.strokeColor);
      }
      if (tool === 'bucket') {
        const nextBucketColor =
          patch.backgroundColor && patch.backgroundColor !== 'transparent'
            ? patch.backgroundColor
            : patch.strokeColor && patch.strokeColor !== 'transparent'
              ? patch.strokeColor
              : null;
        if (nextBucketColor || patch.opacity !== undefined) {
          setPenBoxPrefs((prev) => {
            const curBucket = prev.perTool.bucket;
            const updatedBucket = {
              ...curBucket,
              ...(nextBucketColor ? { color: nextBucketColor } : {}),
              ...(patch.opacity !== undefined ? { opacity: patch.opacity } : {}),
            };
            const next: InkBoxPreferences = {
              ...prev,
              perTool: { ...prev.perTool, bucket: updatedBucket },
            };
            saveInkBoxPreferences(next);
            return next;
          });
        }
      }
      setStyleDefaults((prev) => ({
        ...prev,
        ...(patch.strokeColor !== undefined ? { strokeColor: patch.strokeColor } : {}),
        ...(patch.backgroundColor !== undefined ? { backgroundColor: patch.backgroundColor } : {}),
        ...(patch.fillStyle !== undefined ? { fillStyle: patch.fillStyle } : {}),
        ...(patch.strokeWidth !== undefined ? { strokeWidth: patch.strokeWidth } : {}),
        ...(patch.strokeStyle !== undefined ? { strokeStyle: patch.strokeStyle } : {}),
        ...(patch.roughness !== undefined ? { roughness: patch.roughness } : {}),
        ...(patch.opacity !== undefined ? { opacity: patch.opacity } : {}),
        ...(patch.roundness !== undefined ? { roundness: patch.roundness } : {}),
        ...(patch.fontSize !== undefined ? { fontSize: patch.fontSize } : {}),
        ...(patch.fontFamily !== undefined ? { fontFamily: patch.fontFamily } : {}),
        ...(patch.textAlign !== undefined ? { textAlign: patch.textAlign } : {}),
        ...(patch.endArrowhead !== undefined ? { endArrowhead: patch.endArrowhead } : {}),
        ...(patch.curved !== undefined ? { curved: patch.curved } : {}),
        ...(patch.blendMode !== undefined ? { blendMode: patch.blendMode } : {}),
      }));
      const targetIds = selectedIds.length > 0 ? selectedIds : editingTextId ? [editingTextId] : [];
      if (targetIds.length === 0 || effectiveReadOnly) return;
      const idSet = new Set(targetIds);
      commitElements(
        sceneRef.current.elements.map((el) =>
          idSet.has(el.id) && !isElementLocked(el) ? { ...el, ...patch } : el
        )
      );
    },
    [selectedIds, editingTextId, effectiveReadOnly, commitElements, tool, isElementLocked]
  );

  // Collection Group / Ungroup actions
  const handleGroupSelected = useCallback(() => {
    if (selectedIds.length < 2 || effectiveReadOnly) return;
    const gid = `grp_${Date.now().toString(36)}`;
    const idSet = new Set(selectedIds);
    commitElements(
      sceneRef.current.elements.map((el) => (idSet.has(el.id) ? { ...el, groupId: gid } : el))
    );
    showToast('Grouped collection');
  }, [selectedIds, effectiveReadOnly, commitElements, showToast]);

  const handleUngroupSelected = useCallback(() => {
    if (selectedIds.length === 0 || effectiveReadOnly) return;
    const idSet = new Set(selectedIds);
    commitElements(
      sceneRef.current.elements.map((el) =>
        idSet.has(el.id) ? { ...el, groupId: undefined } : el
      )
    );
    showToast('Ungrouped selection');
  }, [selectedIds, effectiveReadOnly, commitElements, showToast]);

  // Mind Map quick-grow helpers
  const addMindMapBranch = useCallback(
    (mode: 'child' | 'sibling') => {
      if (!primarySelected || primarySelected.type !== 'mindmap_node' || effectiveReadOnly) return;
      const cur = sceneRef.current.elements;
      const parentNode =
        mode === 'child'
          ? primarySelected
          : cur.find((e) => e.id === primarySelected.parentId) ?? primarySelected;

      const existingChildren = cur.filter(
        (e) => e.type === 'mindmap_node' && e.parentId === parentNode.id
      );
      const offsetIdx = existingChildren.length;
      const palette = [
        { stroke: '#059669', bg: '#d1fae5' },
        { stroke: '#f08c00', bg: '#ffec99' },
        { stroke: '#0284c7', bg: '#e0f2fe' },
        { stroke: '#7c3aed', bg: '#ede9fe' },
        { stroke: '#e11d48', bg: '#ffe4e6' },
      ];
      const pal =
        parentNode.mindmapRole === 'root'
          ? palette[offsetIdx % palette.length]
          : { stroke: parentNode.strokeColor, bg: parentNode.backgroundColor };

      const newX = parentNode.x + parentNode.width + 78;
      const newY =
        existingChildren.length > 0
          ? Math.max(...existingChildren.map((c) => c.y)) + 68
          : parentNode.y;

      const newNodeId = makeExcaliId();
      const newNode: ExcaliElement = {
        id: newNodeId,
        type: 'mindmap_node',
        mindmapRole: parentNode.mindmapRole === 'root' ? 'branch' : 'leaf',
        parentId: parentNode.id,
        x: newX,
        y: newY,
        width: 150,
        height: 48,
        strokeColor: pal.stroke,
        backgroundColor: pal.bg,
        fillStyle: 'solid',
        strokeWidth: 1.9,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: mode === 'child' ? 'Sub-topic' : 'Sibling Idea',
        fontSize: 14,
        fontFamily: 'hand',
        textAlign: 'center',
        layerId: parentNode.layerId ?? activeLayer,
      };
      const connector: ExcaliElement = {
        id: makeExcaliId(),
        type: 'arrow',
        x: parentNode.x + parentNode.width,
        y: parentNode.y + parentNode.height / 2,
        width: newX - (parentNode.x + parentNode.width),
        height: newY + 24 - (parentNode.y + parentNode.height / 2),
        strokeColor: pal.stroke,
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: makeSeed(),
        points: [
          { x: 0, y: 0 },
          {
            x: newX - (parentNode.x + parentNode.width),
            y: newY + 24 - (parentNode.y + parentNode.height / 2),
          },
        ],
        curved: true,
        startArrowhead: 'none',
        endArrowhead: 'dot',
        startBindingId: parentNode.id,
        endBindingId: newNodeId,
        layerId: parentNode.layerId ?? activeLayer,
      };
      commitElements(syncBoundArrows([...cur, newNode, connector]));
      setSelectedIds([newNodeId]);
      showToast(mode === 'child' ? 'Added child branch' : 'Added sibling branch');
    },
    [primarySelected, effectiveReadOnly, commitElements, syncBoundArrows, showToast, activeLayer]
  );

  const addFlowchartStep = useCallback(
    (shapeKind: 'rectangle' | 'diamond', direction: 'right' | 'down' = 'right') => {
      if (
        !primarySelected ||
        effectiveReadOnly ||
        !['rectangle', 'diamond', 'ellipse'].includes(primarySelected.type)
      ) {
        return;
      }
      const cur = sceneRef.current.elements;
      const existingOut = cur.filter(
        (e) => e.type === 'arrow' && e.startBindingId === primarySelected.id
      );
      const branchIdx = existingOut.length;
      const newW = shapeKind === 'diamond' ? 148 : 156;
      const newH = shapeKind === 'diamond' ? 84 : 62;
      const newX =
        direction === 'right'
          ? primarySelected.x + primarySelected.width + 78
          : primarySelected.x + (primarySelected.width - newW) / 2 + branchIdx * 175;
      const newY =
        direction === 'right'
          ? primarySelected.y +
            (primarySelected.height - newH) / 2 +
            (branchIdx === 0 ? 0 : branchIdx % 2 === 1 ? 105 : -105)
          : primarySelected.y + primarySelected.height + 76;

      const isFromDiamond = primarySelected.type === 'diamond';
      const arrowLabel = isFromDiamond
        ? branchIdx === 0
          ? 'Yes'
          : branchIdx === 1
            ? 'No'
            : ''
        : '';

      const newNodeId = makeExcaliId();
      const newNode: ExcaliElement = {
        id: newNodeId,
        type: shapeKind,
        x: newX,
        y: newY,
        width: newW,
        height: newH,
        strokeColor: shapeKind === 'diamond' ? '#d97706' : '#0f766e',
        backgroundColor: shapeKind === 'diamond' ? '#fef3c7' : '#ccfbf1',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: shapeKind === 'rectangle' ? 'round' : 'sharp',
        seed: makeSeed(),
        text: shapeKind === 'diamond' ? 'Check Condition?' : 'Next Step',
        fontSize: 15,
        fontFamily: 'hand',
        textAlign: 'center',
        layerId: primarySelected.layerId ?? activeLayer,
      };
      const connector: ExcaliElement = {
        id: makeExcaliId(),
        type: 'arrow',
        x: primarySelected.x + primarySelected.width / 2,
        y: primarySelected.y + primarySelected.height / 2,
        width: newX - primarySelected.x,
        height: newY - primarySelected.y,
        strokeColor: '#475569',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: makeSeed(),
        text: arrowLabel || undefined,
        points: [
          { x: 0, y: 0 },
          { x: newX - primarySelected.x, y: newY - primarySelected.y },
        ],
        startArrowhead: 'none',
        endArrowhead: 'arrow',
        startBindingId: primarySelected.id,
        endBindingId: newNodeId,
        layerId: primarySelected.layerId ?? activeLayer,
      };
      commitElements(syncBoundArrows([...cur, newNode, connector]));
      setSelectedIds([newNodeId]);
      showToast(
        shapeKind === 'diamond' ? 'Added connected Question step' : 'Added connected Next Step'
      );
    },
    [primarySelected, effectiveReadOnly, commitElements, syncBoundArrows, showToast, activeLayer]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0 || effectiveReadOnly) return;
    const idSet = new Set(selectedIds);
    const clones: ExcaliElement[] = sceneRef.current.elements
      .filter((e) => idSet.has(e.id))
      .map((e) => ({
        ...e,
        id: makeExcaliId(),
        x: e.x + 24,
        y: e.y + 24,
        seed: makeSeed(),
        locked: false,
        startBindingId: undefined,
        endBindingId: undefined,
        groupId: undefined,
        points: e.points ? e.points.map((p) => ({ ...p })) : undefined,
      }));
    commitElements([...sceneRef.current.elements, ...clones]);
    setSelectedIds(clones.map((c) => c.id));
  }, [selectedIds, effectiveReadOnly, commitElements]);

  const handleCopySelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const copied = sceneRef.current.elements
      .filter((e) => idSet.has(e.id))
      .map((e) => ({
        ...e,
        points: e.points ? e.points.map((p) => ({ ...p })) : undefined,
      }));
    if (copied.length === 0) return;
    setClipboardElements(copied);
    showToast(`Copied ${copied.length} item${copied.length === 1 ? '' : 's'}`);
  }, [selectedIds, showToast]);

  const handlePasteClipboard = useCallback(() => {
    if (clipboardElements.length === 0 || effectiveReadOnly) return;
    const pasted: ExcaliElement[] = clipboardElements.map((e) => ({
      ...e,
      id: makeExcaliId(),
      x: e.x + 28,
      y: e.y + 28,
      seed: makeSeed(),
      locked: false,
      startBindingId: undefined,
      endBindingId: undefined,
      groupId: undefined,
      points: e.points ? e.points.map((p) => ({ ...p })) : undefined,
      ...(pageMode === 'paged' ? { pageId: activePageId } : {}),
    }));
    commitElements([...sceneRef.current.elements, ...pasted]);
    setSelectedIds(pasted.map((p) => p.id));
    setTool(selectMode);
    setClipboardElements(pasted.map((p) => ({ ...p, points: p.points ? p.points.map((pt) => ({ ...pt })) : undefined })));
    showToast(`Pasted ${pasted.length} item${pasted.length === 1 ? '' : 's'}`);
  }, [clipboardElements, effectiveReadOnly, pageMode, activePageId, commitElements, selectMode, showToast]);

  const handleCutSelected = useCallback(() => {
    if (selectedIds.length === 0 || effectiveReadOnly) return;
    const idSet = new Set(selectedIds);
    const copied = sceneRef.current.elements
      .filter((e) => idSet.has(e.id) && !isElementLocked(e))
      .map((e) => ({
        ...e,
        points: e.points ? e.points.map((p) => ({ ...p })) : undefined,
      }));
    if (copied.length === 0) return;
    setClipboardElements(copied);
    commitElements(
      sceneRef.current.elements.filter((e) => !idSet.has(e.id) || isElementLocked(e))
    );
    setSelectedIds([]);
    if (floatingCutoutId && idSet.has(floatingCutoutId)) {
      setFloatingCutoutId(null);
    }
    showToast(`Cut ${copied.length} item${copied.length === 1 ? '' : 's'}`);
  }, [selectedIds, effectiveReadOnly, isElementLocked, commitElements, floatingCutoutId, showToast]);

  const handleRotateSelected = useCallback(
    (degDelta: number) => {
      if (selectedIds.length === 0 || effectiveReadOnly) return;
      const rad = (degDelta * Math.PI) / 180;
      const idSet = new Set(selectedIds);
      const targets = sceneRef.current.elements.filter((e) => idSet.has(e.id) && !isElementLocked(e));
      if (targets.length === 0) return;
      const ub = targets.length > 1 ? getUnionBounds(targets) : null;
      const gcx = ub ? (ub.minX + ub.maxX) / 2 : 0;
      const gcy = ub ? (ub.minY + ub.maxY) / 2 : 0;
      const next = sceneRef.current.elements.map((el) => {
        if (!idSet.has(el.id) || isElementLocked(el)) return el;
        const nextAngle = (el.angle ?? 0) + rad;
        if (targets.length === 1 || !ub) {
          return { ...el, angle: nextAngle };
        }
        const eb = getElementBounds(el);
        const ocx = (eb.minX + eb.maxX) / 2;
        const ocy = (eb.minY + eb.maxY) / 2;
        const rotated = rotatePointAround(ocx, ocy, gcx, gcy, rad);
        return {
          ...el,
          x: el.x + (rotated.x - ocx),
          y: el.y + (rotated.y - ocy),
          angle: nextAngle,
        };
      });
      commitElements(syncBoundArrows(next));
    },
    [selectedIds, effectiveReadOnly, commitElements, syncBoundArrows, isElementLocked]
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0 || effectiveReadOnly) return;
    const idSet = new Set(selectedIds);
    commitElements(sceneRef.current.elements.filter((e) => !idSet.has(e.id) || isElementLocked(e)));
    if (croppingElementId && idSet.has(croppingElementId)) {
      setCroppingElementId(null);
      setCropDraft(null);
    }
    if (editingTableId && idSet.has(editingTableId)) {
      setEditingTableId(null);
    }
    setSelectedIds([]);
  }, [selectedIds, effectiveReadOnly, commitElements, isElementLocked, croppingElementId, editingTableId]);

  const handleReorderLayer = useCallback(
    (dir: 'front' | 'back' | 'forward' | 'backward') => {
      if (selectedIds.length === 0 || effectiveReadOnly) return;
      const curScene = sceneRef.current;
      const cur = [...curScene.elements];
      const idSet = new Set(selectedIds);
      const picked = cur.filter((e) => idSet.has(e.id) && !isElementLocked(e));
      if (picked.length === 0) return;
      const rest = cur.filter((e) => !idSet.has(e.id) || isElementLocked(e));
      const layersList = resolveSceneLayers(curScene);
      const freshOrderMap = new Map<ExcaliLayerId, number>();
      layersList.forEach((l, idx) => freshOrderMap.set(l.id, idx));
      const bottomLayerId = layersList[0]?.id ?? 1;
      const topLayerId = layersList[layersList.length - 1]?.id ?? 4;

      if (dir === 'front') {
        const promoted = picked.map((e) => ({ ...e, layerId: topLayerId }));
        commitElements([...rest, ...promoted]);
      } else if (dir === 'back') {
        const demoted = picked.map((e) => ({ ...e, layerId: bottomLayerId }));
        commitElements([...demoted, ...rest]);
      } else if (dir === 'forward') {
        let movedWithinLayer = false;
        for (let i = cur.length - 1; i >= 0; i--) {
          if (!idSet.has(cur[i].id) || isElementLocked(cur[i])) continue;
          const la = cur[i].layerId ?? 2;
          let nextSameLayerIdx = -1;
          for (let j = i + 1; j < cur.length; j++) {
            const cand = cur[j];
            if (
              (cand.layerId ?? 2) === la &&
              !idSet.has(cand.id) &&
              !hiddenLayersSet.has(cand.layerId ?? 2) &&
              isOnActivePage(cand)
            ) {
              nextSameLayerIdx = j;
              break;
            }
          }
          if (nextSameLayerIdx !== -1) {
            const [item] = cur.splice(i, 1);
            cur.splice(nextSameLayerIdx, 0, item);
            movedWithinLayer = true;
          }
        }
        if (!movedWithinLayer) {
          const pickedMaxIdx = Math.max(
            ...picked.map((e) => freshOrderMap.get(e.layerId ?? 2) ?? 1)
          );
          if (pickedMaxIdx < layersList.length - 1) {
            const nextLayer = layersList[pickedMaxIdx + 1].id;
            commitElements(
              cur.map((e) => (idSet.has(e.id) && !isElementLocked(e) ? { ...e, layerId: nextLayer } : e))
            );
            return;
          }
        }
        commitElements(cur);
      } else {
        let movedWithinLayer = false;
        for (let i = 0; i < cur.length; i++) {
          if (!idSet.has(cur[i].id) || isElementLocked(cur[i])) continue;
          const la = cur[i].layerId ?? 2;
          let prevSameLayerIdx = -1;
          for (let j = i - 1; j >= 0; j--) {
            const cand = cur[j];
            if (
              (cand.layerId ?? 2) === la &&
              !idSet.has(cand.id) &&
              !hiddenLayersSet.has(cand.layerId ?? 2) &&
              isOnActivePage(cand)
            ) {
              prevSameLayerIdx = j;
              break;
            }
          }
          if (prevSameLayerIdx !== -1) {
            const [item] = cur.splice(i, 1);
            cur.splice(prevSameLayerIdx, 0, item);
            movedWithinLayer = true;
          }
        }
        if (!movedWithinLayer) {
          const pickedMinIdx = Math.min(
            ...picked.map((e) => freshOrderMap.get(e.layerId ?? 2) ?? 1)
          );
          if (pickedMinIdx > 0) {
            const nextLayer = layersList[pickedMinIdx - 1].id;
            commitElements(
              cur.map((e) => (idSet.has(e.id) && !isElementLocked(e) ? { ...e, layerId: nextLayer } : e))
            );
            return;
          }
        }
        commitElements(cur);
      }
    },
    [selectedIds, effectiveReadOnly, commitElements, isElementLocked, hiddenLayersSet, isOnActivePage]
  );

  // HOTFIX INK-4.4: Estimate & execute safe compression for a single drawing or selected image
  const compressModalStats = useMemo(() => {
    if (!compressModal) return null;
    const cfg = COMPRESSION_PRESETS[compressModal.preset];
    const targetEls =
      compressModal.scope === 'image' && compressModal.targetImageId
        ? scene.elements.filter((el) => el.id === compressModal.targetImageId)
        : scene.elements;
    let beforeBytes = 0;
    let estImgBytes = 0;
    let imageCount = 0;
    let removablePoints = 0;
    const scaleFactor =
      compressModal.preset === 'smallest' ? 0.42 : compressModal.preset === 'balanced' ? 0.65 : 0.9;
    for (const el of targetEls) {
      if (el.type === 'image') {
        const src = resolveElementImageSrc(el);
        if (src) {
          const b = estimateDataUrlBytes(src);
          beforeBytes += b;
          estImgBytes += b > 1024 ? Math.round(b * scaleFactor) : b;
          imageCount += 1;
        }
      } else if (el.type === 'freedraw' && el.points && el.points.length > 4) {
        const simplified = simplifyStrokePointsRDP(el.points, cfg.rdpEpsilon);
        const origB = JSON.stringify(el.points).length;
        const nextB = JSON.stringify(simplified).length;
        beforeBytes += origB;
        estImgBytes += Math.min(origB, nextB);
        removablePoints += Math.max(0, el.points.length - simplified.length);
      }
    }
    return {
      beforeBytes,
      estimatedAfterBytes: Math.min(beforeBytes, estImgBytes),
      imageCount,
      removablePoints,
    };
  }, [compressModal, scene.elements]);

  const handleRunCompressModal = useCallback(async () => {
    if (!compressModal || compressModal.running) return;
    setCompressModal((prev) => (prev ? { ...prev, running: true, error: undefined } : prev));
    const cfg = COMPRESSION_PRESETS[compressModal.preset];
    try {
      const targetId = compressModal.scope === 'image' ? compressModal.targetImageId : undefined;
      let optimizedImages = 0;
      let simplifiedPoints = 0;
      let skippedItems = 0;
      let beforeBytes = 0;
      let afterBytes = 0;
      const nextElements: ExcaliElement[] = [];

      for (const el of sceneRef.current.elements) {
        if (targetId && el.id !== targetId) {
          nextElements.push(el);
          continue;
        }
        if (el.type === 'image') {
          const oldAttId = el.attachmentId;
          const src =
            (oldAttId ? (await getAttachmentData(oldAttId)) || getCachedAttachmentData(oldAttId) : undefined) ||
            el.imageDataUrl;
          if (!src || !src.startsWith('data:image/')) {
            skippedItems += 1;
            nextElements.push(el);
            continue;
          }
          const origBytes = estimateDataUrlBytes(src);
          const opt = await optimizeImageDataUrl(src, {
            preset: compressModal.preset,
            maxLongEdge: cfg.maxLongEdge,
            quality: cfg.quality,
            strictlySmaller: true,
          });
          if (opt.optimizedBytes >= origBytes || opt.dataUrl === src) {
            skippedItems += 1;
            nextElements.push(el);
            continue;
          }
          const nextAttId = `att_img_${makeExcaliId()}`;
          await putAttachmentData(nextAttId, opt.dataUrl);
          // Verify newly stored copy before removing/replacing original
          const verified = await getAttachmentData(nextAttId);
          if (!verified || verified.length < 32) {
            await deleteAttachmentData(nextAttId).catch(() => undefined);
            skippedItems += 1;
            nextElements.push(el);
            continue;
          }
          if (onSaveAttachment) {
            onSaveAttachment({
              id: nextAttId,
              filename: `compressed-${nextAttId}.${opt.mimeType.includes('webp') ? 'webp' : 'png'}`,
              mimeType: opt.mimeType,
              size: opt.optimizedBytes,
              dataUrl: opt.dataUrl,
            });
          }
          if (oldAttId && oldAttId !== nextAttId) {
            void deleteAttachmentData(oldAttId);
          }
          optimizedImages += 1;
          beforeBytes += origBytes;
          afterBytes += opt.optimizedBytes;
          nextElements.push({
            ...el,
            attachmentId: nextAttId,
            imageDataUrl: undefined,
          });
        } else if (
          !targetId &&
          el.type === 'freedraw' &&
          el.brushKind !== 'eraser_paint' &&
          el.points &&
          el.points.length > 4
        ) {
          const rawBytes = JSON.stringify(el.points).length;
          const simplified = simplifyStrokePointsRDP(el.points, cfg.rdpEpsilon);
          if (simplified.length < el.points.length) {
            const optBytes = JSON.stringify(simplified).length;
            beforeBytes += rawBytes;
            afterBytes += optBytes;
            simplifiedPoints += el.points.length - simplified.length;
            nextElements.push({ ...el, points: simplified });
          } else {
            skippedItems += 1;
            nextElements.push(el);
          }
        } else {
          nextElements.push(el);
        }
      }

      if (optimizedImages > 0 || simplifiedPoints > 0) {
        commitElements(nextElements);
      }
      setCompressModal(null);
      if (optimizedImages === 0 && simplifiedPoints === 0) {
        showToast('Already compact — nothing smaller found');
      } else {
        const savedBytes = Math.max(0, beforeBytes - afterBytes);
        showToast(
          `Compressed: ${formatNoteBytes(beforeBytes)} → ${formatNoteBytes(
            afterBytes
          )}, saved ${formatNoteBytes(savedBytes)}`
        );
      }
    } catch {
      setCompressModal((prev) =>
        prev ? { ...prev, running: false, error: 'Compression failed; originals kept safe.' } : prev
      );
    }
  }, [compressModal, commitElements, onSaveAttachment, showToast]);

  // INK-4: Dynamic Layer CRUD with full Undo/Redo support
  const handleAddLayer = useCallback(() => {
    if (effectiveReadOnly) return;
    const baseLayers = resolveSceneLayers(sceneRef.current);
    const newId: ExcaliLayerId = `layer_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const nextLayer: ExcaliLayerMeta = {
      id: newId,
      name: `Layer ${baseLayers.length + 1}`,
    };
    commitScene({
      layers: [...baseLayers, nextLayer],
      activeLayer: newId,
    });
    showToast(`Added ${nextLayer.name}`);
  }, [effectiveReadOnly, commitScene, showToast]);

  const handleRenameLayer = useCallback(
    (lid: ExcaliLayerId, rawName: string) => {
      if (effectiveReadOnly) return;
      const trimmed = rawName.trim();
      setRenamingLayerId(null);
      if (!trimmed) return;
      const baseLayers = resolveSceneLayers(sceneRef.current);
      commitScene({
        layers: baseLayers.map((l) => (l.id === lid ? { ...l, name: trimmed } : l)),
      });
    },
    [effectiveReadOnly, commitScene]
  );

  const handleToggleLayerHidden = useCallback(
    (lid: ExcaliLayerId) => {
      if (effectiveReadOnly) return;
      const baseLayers = resolveSceneLayers(sceneRef.current);
      const target = baseLayers.find((l) => l.id === lid);
      const nextHiddenState = !(target?.hidden || (sceneRef.current.hiddenLayers || []).includes(lid));
      const nextHiddenArr = nextHiddenState
        ? Array.from(new Set([...(sceneRef.current.hiddenLayers || []), lid]))
        : (sceneRef.current.hiddenLayers || []).filter((x) => x !== lid);
      commitScene({
        layers: baseLayers.map((l) => (l.id === lid ? { ...l, hidden: nextHiddenState } : l)),
        hiddenLayers: nextHiddenArr,
      });
    },
    [effectiveReadOnly, commitScene]
  );

  const handleToggleLayerLocked = useCallback(
    (lid: ExcaliLayerId) => {
      if (effectiveReadOnly) return;
      const baseLayers = resolveSceneLayers(sceneRef.current);
      const target = baseLayers.find((l) => l.id === lid);
      const nextLocked = !target?.locked;
      commitScene({
        layers: baseLayers.map((l) => (l.id === lid ? { ...l, locked: nextLocked } : l)),
      });
      showToast(nextLocked ? `Locked ${target?.name || 'layer'}` : `Unlocked ${target?.name || 'layer'}`);
    },
    [effectiveReadOnly, commitScene, showToast]
  );

  const handleReorderSceneLayer = useCallback(
    (lid: ExcaliLayerId, dir: 'up' | 'down') => {
      if (effectiveReadOnly) return;
      const baseLayers = [...resolveSceneLayers(sceneRef.current)];
      const idx = baseLayers.findIndex((l) => l.id === lid);
      if (idx < 0) return;
      const swapIdx = dir === 'up' ? idx + 1 : idx - 1;
      if (swapIdx < 0 || swapIdx >= baseLayers.length) return;
      [baseLayers[idx], baseLayers[swapIdx]] = [baseLayers[swapIdx], baseLayers[idx]];
      commitScene({ layers: baseLayers });
    },
    [effectiveReadOnly, commitScene]
  );

  const handleDeleteLayer = useCallback(
    (lid: ExcaliLayerId) => {
      if (effectiveReadOnly) return;
      const baseLayers = resolveSceneLayers(sceneRef.current);
      if (baseLayers.length <= 1) {
        showToast('At least one layer must remain');
        return;
      }
      const fallback = baseLayers.find((l) => l.id !== lid)!;
      const remainingLayers = baseLayers.filter((l) => l.id !== lid);
      const nextElements = sceneRef.current.elements.filter((el) => (el.layerId ?? 2) !== lid);
      const nextHidden = (sceneRef.current.hiddenLayers || []).filter((x) => x !== lid);
      commitScene({
        layers: remainingLayers,
        hiddenLayers: nextHidden,
        elements: nextElements,
        activeLayer: sceneRef.current.activeLayer === lid ? fallback.id : sceneRef.current.activeLayer,
      });
      setSelectedIds([]);
      showToast('Deleted layer (Undo to restore)');
    },
    [effectiveReadOnly, commitScene, showToast]
  );

  const handleStartImageCrop = useCallback(() => {
    if (!primarySelected || primarySelected.type !== 'image' || effectiveReadOnly) return;
    if (isElementLocked(primarySelected)) {
      showToast('Unlock image/layer first');
      return;
    }
    setCroppingElementId(primarySelected.id);
    setCropDraft(primarySelected.crop ? { ...primarySelected.crop } : { x: 0, y: 0, w: 1, h: 1 });
    setOpenMenu(null);
  }, [primarySelected, effectiveReadOnly, isElementLocked, showToast]);

  const handleApplyImageCrop = useCallback(() => {
    if (!croppingElementId || !cropDraft || effectiveReadOnly) return;
    const isFull =
      cropDraft.x <= 0.005 &&
      cropDraft.y <= 0.005 &&
      cropDraft.w >= 0.99 &&
      cropDraft.h >= 0.99;
    commitElements(
      sceneRef.current.elements.map((el) =>
        el.id === croppingElementId ? { ...el, crop: isFull ? undefined : cropDraft } : el
      )
    );
    setCroppingElementId(null);
    setCropDraft(null);
    showToast(isFull ? 'Restored full image' : 'Applied image crop');
  }, [croppingElementId, cropDraft, effectiveReadOnly, commitElements, showToast]);

  const handleResetImageCrop = useCallback(() => {
    if (!croppingElementId || effectiveReadOnly) return;
    commitElements(
      sceneRef.current.elements.map((el) =>
        el.id === croppingElementId ? { ...el, crop: undefined } : el
      )
    );
    setCroppingElementId(null);
    setCropDraft(null);
    showToast('Reset image crop');
  }, [croppingElementId, effectiveReadOnly, commitElements, showToast]);

  const handleInsertTable = useCallback(() => {
    if (effectiveReadOnly) return;
    if (lockedLayersSet.has(activeLayer)) {
      showToast('Active layer is locked — unlock or switch layer');
      return;
    }
    const c = getViewportCenterWorld();
    const rowsCopy = DEFAULT_TABLE_ROWS.map((r) => [...r]);
    const el: ExcaliElement = {
      id: makeExcaliId(),
      type: 'table',
      x: c.x - 170,
      y: c.y - 95,
      width: 340,
      height: 190,
      strokeColor: '#4f46e5',
      backgroundColor: '#ffffff',
      fillStyle: 'solid',
      strokeWidth: 1.6,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      roundness: 'round',
      seed: makeSeed(),
      tableRows: rowsCopy,
      tableMeta: { hasHeaderRow: true, striped: true },
      layerId: activeLayer,
      ...(pageMode === 'paged' ? { pageId: activePageId } : {}),
    };
    commitElements([...sceneRef.current.elements, el]);
    setSelectedIds([el.id]);
    setTool('select');
    setOpenMenu(null);
    setEditingTableId(el.id);
    showToast('Added Canvas Table (double-tap anytime to edit)');
  }, [effectiveReadOnly, lockedLayersSet, activeLayer, showToast, getViewportCenterWorld, pageMode, activePageId, commitElements]);

  const handleInsertSticker = useCallback(
    (stickerId: string) => {
      if (effectiveReadOnly) return;
      if (lockedLayersSet.has(activeLayer)) {
        showToast('Active layer is locked — unlock or switch layer');
        return;
      }
      const spec = findStickerSpec(stickerId);
      const c = getViewportCenterWorld();
      const w = spec.kind === 'stamp' ? 148 : spec.kind === 'badge' ? 156 : 108;
      const h = spec.kind === 'stamp' ? 54 : spec.kind === 'badge' ? 46 : 96;
      const el: ExcaliElement = {
        id: makeExcaliId(),
        type: 'sticker',
        stickerId: spec.id,
        text: spec.shortText || spec.label,
        x: c.x - Math.round(w / 2),
        y: c.y - Math.round(h / 2),
        width: w,
        height: h,
        strokeColor: spec.accent,
        backgroundColor: spec.bg,
        fillStyle: 'solid',
        strokeWidth: 1.8,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        layerId: activeLayer,
        ...(pageMode === 'paged' ? { pageId: activePageId } : {}),
      };
      commitElements([...sceneRef.current.elements, el]);
      setSelectedIds([el.id]);
      setTool('select');
      setOpenMenu(null);
      showToast(`Added ${spec.label} sticker`);
    },
    [effectiveReadOnly, lockedLayersSet, activeLayer, showToast, getViewportCenterWorld, pageMode, activePageId, commitElements]
  );

  // Quick Insert actions (Sticky, Card, Frame Collection, Live Note, Mind Map, Flowchart, Chart, Network)
  const handleInsertSticky = (bg = '#fef3c7', stroke = '#d97706') => {
    const c = getViewportCenterWorld();
    const el: ExcaliElement = {
      id: makeExcaliId(),
      type: 'sticky',
      x: c.x - 85,
      y: c.y - 60,
      width: 170,
      height: 120,
      strokeColor: stroke,
      backgroundColor: bg,
      fillStyle: 'solid',
      strokeWidth: 1.5,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      roundness: 'round',
      seed: makeSeed(),
      text: 'Sticky Note\nDouble-click to edit',
      fontSize: 15,
      fontFamily: 'hand',
      textAlign: 'center',
      layerId: activeLayer,
    };
    commitElements([...sceneRef.current.elements, el]);
    setSelectedIds([el.id]);
    setTool('select');
    setOpenMenu(null);
    showToast('Added Sticky Note');
  };

  const handleInsertCard = () => {
    const c = getViewportCenterWorld();
    const el: ExcaliElement = {
      id: makeExcaliId(),
      type: 'card',
      x: c.x - 115,
      y: c.y - 72,
      width: 230,
      height: 145,
      strokeColor: '#4f46e5',
      backgroundColor: '#ffffff',
      fillStyle: 'solid',
      strokeWidth: 1.5,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      roundness: 'round',
      seed: makeSeed(),
      text: 'Project Card',
      cardBody: 'Drag handles to resize.\nDouble-click or Style to edit.',
      fontSize: 14,
      fontFamily: 'sans',
      textAlign: 'left',
      layerId: activeLayer,
    };
    commitElements([...sceneRef.current.elements, el]);
    setSelectedIds([el.id]);
    setTool('select');
    setOpenMenu(null);
    showToast('Inserted Resizable Card');
  };

  const handleInsertFrame = () => {
    const c = getViewportCenterWorld();
    const el: ExcaliElement = {
      id: makeExcaliId(),
      type: 'frame',
      x: c.x - 210,
      y: c.y - 135,
      width: 420,
      height: 270,
      strokeColor: '#868e96',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 1.5,
      strokeStyle: 'dashed',
      roughness: 0,
      opacity: 100,
      roundness: 'round',
      seed: makeSeed(),
      text: `Collection Frame ${sceneRef.current.elements.filter((x) => x.type === 'frame').length + 1}`,
      fontSize: 13,
      fontFamily: 'sans',
      textAlign: 'left',
      layerId: 1,
    };
    commitElements([...sceneRef.current.elements, el]);
    setSelectedIds([el.id]);
    setTool('select');
    setOpenMenu(null);
    showToast('Inserted Collection Frame');
  };

  const handleInsertLiveNote = (n: UnifiedLinkableNote) => {
    const c = getViewportCenterWorld();
    const el: ExcaliElement = {
      id: makeExcaliId(),
      type: 'note_card',
      noteId: n.id,
      noteSnippet: (n.body || n.content || '').slice(0, 140),
      x: c.x - 115,
      y: c.y - 55,
      width: 230,
      height: 112,
      strokeColor: '#059669',
      backgroundColor: '#ffffff',
      fillStyle: 'solid',
      strokeWidth: 1.5,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      roundness: 'round',
      seed: makeSeed(),
      text: n.title || 'Untitled Note',
      fontSize: 14,
      fontFamily: 'sans',
      textAlign: 'left',
      layerId: activeLayer,
    };
    commitElements([...sceneRef.current.elements, el]);
    setSelectedIds([el.id]);
    setTool('select');
    setOpenMenu(null);
    showToast(`Embedded "${n.title || 'Untitled Note'}"`);
  };

  const handleInsertChart = (kind: ExcaliChartKind) => {
    const c = getViewportCenterWorld();
    const el: ExcaliElement = {
      ...createChartStarterElement(kind, c.x - 190, c.y - 125),
      layerId: activeLayer,
    };
    commitElements([...sceneRef.current.elements, el]);
    setSelectedIds([el.id]);
    setTool('select');
    setOpenMenu(null);
    showToast(`Added ${kind.toUpperCase()} chart`);
  };

  const handleInsertNetworkDevice = (kind: ExcaliNetworkDeviceKind) => {
    const c = getViewportCenterWorld();
    const el: ExcaliElement = {
      ...createNetworkDeviceElement(kind, c.x - 76, c.y - 37),
      layerId: activeLayer,
    };
    commitElements([...sceneRef.current.elements, el]);
    setSelectedIds([el.id]);
    setTool('select');
    setOpenMenu(null);
    showToast(`Added ${NETWORK_DEVICE_META[kind].label}`);
  };

  // Keyboard shortcuts
  const handleContainerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (editingTextId) return;
    const target = e.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

    if (e.code === 'Space') {
      e.preventDefault();
      setSpacePanning(true);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      e.stopPropagation();
      handleRedo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedIds.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      handleCopySelected();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboardElements.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      handlePasteClipboard();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      e.stopPropagation();
      handleDuplicateSelected();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) handleUngroupSelected();
      else handleGroupSelected();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      e.stopPropagation();
      setSelectedIds(scene.elements.filter((el) => el.brushKind !== 'eraser_paint').map((el) => el.id));
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      e.stopPropagation();
      setSearchOpen(true);
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      handleDeleteSelected();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '0') {
      e.preventDefault();
      e.stopPropagation();
      commitViewport({ x: 0, y: 0, zoom: 1 });
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      e.stopPropagation();
      commitViewport({
        ...sceneRef.current.viewport,
        zoom: Math.min(3, Number((sceneRef.current.viewport.zoom + 0.15).toFixed(2))),
      });
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === '-') {
      e.preventDefault();
      e.stopPropagation();
      commitViewport({
        ...sceneRef.current.viewport,
        zoom: Math.max(0.25, Number((sceneRef.current.viewport.zoom - 0.15).toFixed(2))),
      });
      return;
    }
    if (e.key === 'Enter' && tool === 'polygon' && polygonDraftPts && polygonDraftPts.length >= 3) {
      e.preventDefault();
      e.stopPropagation();
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of polygonDraftPts) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const closedPts = [...polygonDraftPts, polygonDraftPts[0]].map((p) => ({
        x: p.x - minX,
        y: p.y - minY,
      }));
      const polyEl: ExcaliElement = {
        id: makeExcaliId(),
        type: 'freedraw',
        x: minX,
        y: minY,
        width: Math.max(8, maxX - minX),
        height: Math.max(8, maxY - minY),
        strokeColor: styleDefaults.strokeColor,
        backgroundColor: styleDefaults.backgroundColor,
        fillStyle: styleDefaults.fillStyle,
        strokeWidth: styleDefaults.strokeWidth,
        strokeStyle: styleDefaults.strokeStyle,
        roughness: 0,
        opacity: styleDefaults.opacity,
        seed: makeSeed(),
        points: closedPts,
        brushKind: 'pen',
        layerId: activeLayer,
        ...(pageMode === 'paged' ? { pageId: activePageId } : {}),
      };
      commitElements([...sceneRef.current.elements, polyEl]);
      setPolygonDraftPts(null);
      showToast('Closed polygon');
      return;
    }
    if (e.key === 'Escape') {
      if (polygonDraftPts) {
        setPolygonDraftPts(null);
      } else if (editingTableId) {
        setEditingTableId(null);
      } else if (croppingElementId) {
        setCroppingElementId(null);
        setCropDraft(null);
      } else if (penBoxPopoverOpen) {
        setPenBoxPopoverOpen(false);
      } else if (openMenu || searchOpen || selectedIds.length > 0) {
        setSelectedIds([]);
        setOpenMenu(null);
        setSearchOpen(false);
        setTool('select');
      } else if (fullscreen) {
        exitFullscreen();
      } else {
        setTool('select');
      }
      return;
    }

    if (effectiveReadOnly || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Tab' && primarySelected?.type === 'mindmap_node') {
      e.preventDefault();
      addMindMapBranch('child');
      return;
    }

    // INK-2: Bracket shortcuts adjust active pen thickness by 0.2 mm
    if (e.key === '[' || e.key === ']') {
      const targetId = isPenBoxTool(tool) ? tool : penBoxPrefs.activeToolId;
      if (getPenBoxToolMeta(targetId).supportsThickness) {
        e.preventDefault();
        e.stopPropagation();
        const curSettings = penBoxPrefs.perTool[targetId];
        const nextMm = clampInkMm(curSettings.widthMm + (e.key === ']' ? 0.2 : -0.2));
        const nextPresets = [...curSettings.presetsMm] as [number, number, number];
        nextPresets[curSettings.activePreset] = nextMm;
        const nextToolSettings = { ...curSettings, widthMm: nextMm, presetsMm: nextPresets };
        const nextPrefs: InkBoxPreferences = {
          ...penBoxPrefs,
          activeToolId: targetId,
          perTool: { ...penBoxPrefs.perTool, [targetId]: nextToolSettings },
        };
        handleUpdatePenBoxPrefs(nextPrefs);
        applyPenToolSettings(targetId, nextToolSettings);
        showToast(`${nextMm.toFixed(1)} mm`);
        return;
      }
    }

    // INK-2: Number keys 1-9 and Q map straight to the Pen Box tools
    const penKeyMap: Record<string, PenBoxToolId> = {
      '1': 'fountain_pen',
      '2': 'ballpoint',
      '3': 'calligraphy',
      '4': 'pencil_hb',
      '5': 'highlighter',
      '6': 'tape',
      '7': 'laser',
      '8': 'eraser',
      '9': 'select_lasso',
      q: 'select_lasso',
    };
    const penShortcutTool = penKeyMap[e.key.toLowerCase()];
    if (penShortcutTool) {
      e.preventDefault();
      e.stopPropagation();
      handleSelectPenBoxTool(penShortcutTool, penBoxPrefs.perTool[penShortcutTool], false);
      return;
    }

    const keyMap: Record<string, ExcaliTool> = {
      h: 'hand',
      v: 'select',
      r: 'rectangle',
      d: 'diamond',
      o: 'ellipse',
      a: 'arrow',
      l: 'line',
      p: 'fountain_pen',
      t: 'text',
      f: 'frame',
      e: 'eraser',
      k: 'laser',
      s: 'sticky',
      b: 'bucket',
      i: 'eyedropper',
    };
    const nextTool = keyMap[e.key.toLowerCase()];
    if (nextTool) {
      e.preventDefault();
      e.stopPropagation();
      if (isPenBoxTool(nextTool)) {
        handleSelectPenBoxTool(nextTool, penBoxPrefs.perTool[nextTool], false);
      } else {
        setTool(nextTool);
      }
    }
  };

  const handleInsertImageFile = (file: File) => {
    if (lockedLayersSet.has(activeLayer)) {
      showToast('Active layer is locked — unlock or switch layer');
      return;
    }
    const finishInsert = (
      dataUrl: string,
      mimeType: string,
      naturalW: number,
      naturalH: number,
      byteSize: number
    ) => {
      const scale = Math.min(1, 360 / Math.max(naturalW, naturalH, 1));
      const w = Math.max(80, Math.round(naturalW * scale));
      const h = Math.max(60, Math.round(naturalH * scale));
      const c = getViewportCenterWorld();
      const attId = `att_${makeExcaliId()}`;
      const storeAsAttachment = byteSize > INLINE_BASE64_LIMIT_BYTES || Boolean(onSaveAttachment);
      if (storeAsAttachment) {
        void putAttachmentData(attId, dataUrl);
        onSaveAttachment?.({
          id: attId,
          filename: file.name || `canvas-image-${Date.now()}.${mimeType === 'image/webp' ? 'webp' : 'png'}`,
          mimeType,
          size: byteSize,
          dataUrl,
        });
      }
      const newEl: ExcaliElement = {
        id: makeExcaliId(),
        type: 'image',
        x: c.x - Math.round(w / 2),
        y: c.y - Math.round(h / 2),
        width: w,
        height: h,
        strokeColor: 'transparent',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 1,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: makeSeed(),
        ...(storeAsAttachment
          ? {
              attachmentId: attId,
              attachmentMimeType: mimeType,
            }
          : {
              imageDataUrl: dataUrl,
            }),
        layerId: activeLayer,
        ...(pageMode === 'paged' ? { pageId: activePageId } : {}),
      };
      commitElements([...sceneRef.current.elements, newEl]);
      setSelectedIds([newEl.id]);
      setTool('select');
      setOpenMenu(null);
      showToast(storeAsAttachment ? 'Inserted optimised image' : 'Inserted image');
    };

    void optimizeImageFile(file)
      .then((opt) => {
        if (opt.width > 0 && opt.height > 0) {
          finishInsert(opt.dataUrl, opt.mimeType, opt.width, opt.height, opt.optimizedBytes);
          return;
        }
        const img = new Image();
        img.onload = () => finishInsert(opt.dataUrl, opt.mimeType, img.width, img.height, opt.optimizedBytes);
        img.onerror = () => finishInsert(opt.dataUrl, opt.mimeType, 280, 200, opt.optimizedBytes);
        img.src = opt.dataUrl;
      })
      .catch(() => {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          if (!dataUrl) return;
          void optimizeImageDataUrl(dataUrl).then((opt) => {
            const img = new Image();
            img.onload = () => finishInsert(opt.dataUrl, opt.mimeType, img.width, img.height, opt.optimizedBytes);
            img.onerror = () => finishInsert(opt.dataUrl, opt.mimeType, 280, 200, opt.optimizedBytes);
            img.src = opt.dataUrl;
          });
        };
        reader.readAsDataURL(file);
      });
  };

  const handleUploadTracingImage = (file: File) => {
    void optimizeImageFile(file)
      .then((opt) => {
        if (!opt.dataUrl) return;
        const attId = `att_bg_${makeExcaliId()}`;
        const storeAsAttachment =
          opt.optimizedBytes > INLINE_BASE64_LIMIT_BYTES || Boolean(onSaveAttachment);
        if (storeAsAttachment) {
          void putAttachmentData(attId, opt.dataUrl);
          onSaveAttachment?.({
            id: attId,
            filename: file.name || `tracing-${Date.now()}.webp`,
            mimeType: opt.mimeType,
            size: opt.optimizedBytes,
            dataUrl: opt.dataUrl,
          });
          commitScene({
            viewBgImage: undefined,
            viewBgAttachmentId: attId,
            viewBgOpacity: sceneRef.current.viewBgOpacity ?? 0.4,
          });
        } else {
          commitScene({
            viewBgImage: opt.dataUrl,
            viewBgOpacity: sceneRef.current.viewBgOpacity ?? 0.4,
          });
        }
        showToast('Added optimised tracing background');
      })
      .catch(() => {
        showToast('Could not read tracing image');
      });
  };

  // Export PNG / Copy PNG / SVG / .excalidraw
  const buildExportCanvas = (): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    const els = scene.elements.filter((e) => !hiddenLayersSet.has(e.layerId ?? 2));
    const paintEls = els.filter((e) => e.brushKind !== 'eraser_paint');
    const ub = getUnionBounds(paintEls.length > 0 ? paintEls : els) ?? {
      minX: 0,
      minY: 0,
      maxX: 800,
      maxY: 480,
      w: 800,
      h: 480,
    };
    const pad = 40;
    const w = Math.max(320, Math.ceil(ub.maxX - ub.minX + pad * 2));
    const h = Math.max(200, Math.ceil(ub.maxY - ub.minY + pad * 2));
    c.width = w * 2;
    c.height = h * 2;
    const ctx = c.getContext('2d');
    if (!ctx) return c;
    ctx.scale(2, 2);
    ctx.fillStyle = resolvedBgColor;
    ctx.fillRect(0, 0, w, h);

    const buf = document.createElement('canvas');
    buf.width = c.width;
    buf.height = c.height;
    const bCtx = buf.getContext('2d');
    const ordered = sortElementsForPaintOrder(els, layerOrderMap);
    if (bCtx) {
      bCtx.scale(2, 2);
      bCtx.translate(pad - ub.minX, pad - ub.minY);
      const rc = rough.canvas(buf);
      for (const el of ordered) {
        drawElementOnCtx(bCtx, rc, el, resolvedBgColor);
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(buf, 0, 0);
      ctx.restore();
    } else {
      ctx.translate(pad - ub.minX, pad - ub.minY);
      const rc = rough.canvas(c);
      for (const el of ordered) {
        drawElementOnCtx(ctx, rc, el, resolvedBgColor);
      }
    }
    return c;
  };

  const handleExportPng = () => {
    const c = buildExportCanvas();
    c.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${scene.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'jeevan-draw'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Exported PNG');
    }, 'image/png');
    setOpenMenu(null);
  };

  const handleCopyPng = async () => {
    const c = buildExportCanvas();
    c.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showToast('Copied PNG to clipboard');
      } catch {
        showToast('Clipboard PNG unsupported');
      }
    }, 'image/png');
    setOpenMenu(null);
  };

  const handleExportSvg = () => {
    const svgNS = 'http://www.w3.org/2000/svg';
    const els = scene.elements.filter((e) => !hiddenLayersSet.has(e.layerId ?? 2) && e.brushKind !== 'eraser_paint');
    const ub = getUnionBounds(els) ?? {
      minX: 0,
      minY: 0,
      maxX: 800,
      maxY: 480,
      w: 800,
      h: 480,
    };
    const pad = 36;
    const w = Math.max(320, Math.ceil(ub.maxX - ub.minX + pad * 2));
    const h = Math.max(200, Math.ceil(ub.maxY - ub.minY + pad * 2));
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('xmlns', svgNS);
    svg.setAttribute('viewBox', `${ub.minX - pad} ${ub.minY - pad} ${w} ${h}`);
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));

    const bgRect = document.createElementNS(svgNS, 'rect');
    bgRect.setAttribute('x', String(ub.minX - pad));
    bgRect.setAttribute('y', String(ub.minY - pad));
    bgRect.setAttribute('width', String(w));
    bgRect.setAttribute('height', String(h));
    bgRect.setAttribute('fill', resolvedBgColor);
    svg.appendChild(bgRect);

    const rs = rough.svg(svg);
    const orderedEls = sortElementsForPaintOrder(els, layerOrderMap);
    for (const el of orderedEls) {
      const b = getElementBounds(el);
      const stroke = resolveDisplayColor(el.strokeColor, isDarkBoard);
      const opts = buildRoughOptions(el, isDarkBoard);
      let node: SVGGElement | null = null;
      if (el.type === 'image') {
        const src = resolveElementImageSrc(el);
        if (src) {
          const g = document.createElementNS(svgNS, 'g');
          const imgEl = document.createElementNS(svgNS, 'image');
          imgEl.setAttribute('href', src);
          if (el.crop) {
            const fullW = b.w / Math.max(0.05, el.crop.w);
            const fullH = b.h / Math.max(0.05, el.crop.h);
            const clipId = `clip_${el.id}`;
            const clipPath = document.createElementNS(svgNS, 'clipPath');
            clipPath.setAttribute('id', clipId);
            const clipRect = document.createElementNS(svgNS, 'rect');
            clipRect.setAttribute('x', String(b.minX));
            clipRect.setAttribute('y', String(b.minY));
            clipRect.setAttribute('width', String(b.w));
            clipRect.setAttribute('height', String(b.h));
            clipRect.setAttribute('rx', '8');
            clipPath.appendChild(clipRect);
            g.appendChild(clipPath);
            imgEl.setAttribute('x', String(b.minX - el.crop.x * fullW));
            imgEl.setAttribute('y', String(b.minY - el.crop.y * fullH));
            imgEl.setAttribute('width', String(fullW));
            imgEl.setAttribute('height', String(fullH));
            imgEl.setAttribute('preserveAspectRatio', 'none');
            imgEl.setAttribute('clip-path', `url(#${clipId})`);
          } else {
            imgEl.setAttribute('x', String(b.minX));
            imgEl.setAttribute('y', String(b.minY));
            imgEl.setAttribute('width', String(b.w));
            imgEl.setAttribute('height', String(b.h));
            imgEl.setAttribute('preserveAspectRatio', 'none');
          }
          g.appendChild(imgEl);
          if (el.angle) {
            const deg = ((el.angle * 180) / Math.PI).toFixed(2);
            g.setAttribute(
              'transform',
              `rotate(${deg} ${(b.minX + b.maxX) / 2} ${(b.minY + b.maxY) / 2})`
            );
          }
          svg.appendChild(g);
        }
        continue;
      } else if (el.type === 'table') {
        const gTable = document.createElementNS(svgNS, 'g');
        const rows = el.tableRows && el.tableRows.length > 0 ? el.tableRows : DEFAULT_TABLE_ROWS;
        const colCnt = Math.max(1, ...rows.map((r) => r.length));
        const rH = b.h / Math.max(1, rows.length);
        const cW = b.w / colCnt;
        const frame = document.createElementNS(svgNS, 'rect');
        frame.setAttribute('x', String(b.minX));
        frame.setAttribute('y', String(b.minY));
        frame.setAttribute('width', String(b.w));
        frame.setAttribute('height', String(b.h));
        frame.setAttribute('rx', '10');
        frame.setAttribute('fill', el.backgroundColor !== 'transparent' ? el.backgroundColor : '#ffffff');
        frame.setAttribute('stroke', stroke);
        frame.setAttribute('stroke-width', '1.6');
        gTable.appendChild(frame);
        rows.forEach((row, rIdx) => {
          row.forEach((cell, cIdx) => {
            const tNode = document.createElementNS(svgNS, 'text');
            tNode.setAttribute('x', String(b.minX + cIdx * cW + 8));
            tNode.setAttribute('y', String(b.minY + rIdx * rH + rH / 2));
            tNode.setAttribute('dominant-baseline', 'middle');
            tNode.setAttribute('font-size', '11');
            tNode.setAttribute('fill', stroke);
            tNode.textContent = cell.trim().startsWith('=')
              ? evaluateSheetFormula(cell, rows, rIdx, cIdx) ?? cell
              : cell;
            gTable.appendChild(tNode);
          });
        });
        if (el.angle) {
          const deg = ((el.angle * 180) / Math.PI).toFixed(2);
          gTable.setAttribute(
            'transform',
            `rotate(${deg} ${(b.minX + b.maxX) / 2} ${(b.minY + b.maxY) / 2})`
          );
        }
        svg.appendChild(gTable);
        continue;
      } else if (el.type === 'sticker') {
        const spec = findStickerSpec(el.stickerId);
        const box = document.createElementNS(svgNS, 'rect');
        box.setAttribute('x', String(b.minX));
        box.setAttribute('y', String(b.minY));
        box.setAttribute('width', String(b.w));
        box.setAttribute('height', String(b.h));
        box.setAttribute('rx', '14');
        box.setAttribute('fill', el.backgroundColor !== 'transparent' ? el.backgroundColor : spec.bg);
        box.setAttribute('stroke', el.strokeColor !== '#1e1e1e' ? el.strokeColor : spec.accent);
        box.setAttribute('stroke-width', '2');
        svg.appendChild(box);
      } else if (
        el.type === 'rectangle' ||
        el.type === 'sticky' ||
        el.type === 'card' ||
        el.type === 'note_card' ||
        el.type === 'mindmap_node' ||
        el.type === 'chart' ||
        el.type === 'network_node'
      ) {
        node = rs.path(roundedRectSvgPath(b.minX, b.minY, b.w, b.h, 12), opts);
      } else if (el.type === 'diamond') {
        const mx = (b.minX + b.maxX) / 2;
        const my = (b.minY + b.maxY) / 2;
        node = rs.polygon(
          [
            [mx, b.minY],
            [b.maxX, my],
            [mx, b.maxY],
            [b.minX, my],
          ],
          opts
        );
      } else if (POLYGON_SHAPE_SET.has(el.type)) {
        node = rs.polygon(
          getPolygonPointsForShape(
            el.type as
              | 'triangle'
              | 'right_triangle'
              | 'pentagon'
              | 'hexagon'
              | 'octagon'
              | 'star'
              | 'cross_plus'
              | 'parallelogram'
              | 'callout_bubble',
            b
          ),
          opts
        );
      } else if (el.type === 'cylinder') {
        node = rs.path(getCylinderSvgPaths(b).bodyPath, opts);
      } else if (el.type === 'cloud') {
        node = rs.path(getCloudSvgPath(b), opts);
      } else if (el.type === 'document_box') {
        node = rs.path(getDocumentSvgPath(b), opts);
      } else if (el.type === 'graph_axes') {
        const { mainPath, arrowHeadsPath, ticksPath } = getGraphAxesSvgPaths(b);
        const gAxes = document.createElementNS(svgNS, 'g');
        gAxes.appendChild(rs.path(mainPath, { ...opts, fill: undefined }));
        gAxes.appendChild(rs.path(arrowHeadsPath, { ...opts, fill: undefined }));
        if (ticksPath) gAxes.appendChild(rs.path(ticksPath, { ...opts, fill: undefined }));
        node = gAxes;
      } else if (
        el.type === 'cube_3d' ||
        el.type === 'sphere_3d' ||
        el.type === 'cone_3d' ||
        el.type === 'pyramid_3d' ||
        el.type === 'hemisphere_top' ||
        el.type === 'hemisphere_bottom' ||
        el.type === 'stacked_ovals'
      ) {
        const { solidPaths, dashedPaths, fillPath } = get3DShapeSvgData(el.type, b);
        const g3d = document.createElementNS(svgNS, 'g');
        if (opts.fill) g3d.appendChild(rs.path(fillPath, { ...opts, stroke: 'none' }));
        for (const sp of solidPaths) g3d.appendChild(rs.path(sp, { ...opts, fill: undefined }));
        for (const dp of dashedPaths) {
          g3d.appendChild(rs.path(dp, { ...opts, fill: undefined, strokeLineDash: [6, 5] }));
        }
        node = g3d;
      } else if (el.type === 'ellipse') {
        node = rs.ellipse((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, b.w, b.h, opts);
      } else if (isConnectorOrPathType(el.type)) {
        const pts = (
          el.points || [
            { x: 0, y: 0 },
            { x: el.width, y: el.height },
          ]
        ).map((p) => [el.x + p.x, el.y + p.y] as [number, number]);
        if (el.type === 'wavy_line' && pts.length >= 2) {
          node = rs.path(getWavyLineSvgPath(pts[0], pts[pts.length - 1]), { ...opts, fill: undefined });
        } else {
          node = rs.linearPath(pts, { ...opts, fill: undefined });
        }
      }
      if (node) {
        const transforms: string[] = [];
        const rcx = (b.minX + b.maxX) / 2;
        const rcy = (b.minY + b.maxY) / 2;
        if (el.angle || el.skewX || el.skewY || el.flipX || el.flipY) {
          transforms.push(`translate(${rcx} ${rcy})`);
          if (el.angle) transforms.push(`rotate(${((el.angle * 180) / Math.PI).toFixed(2)})`);
          if (el.skewX) transforms.push(`skewX(${el.skewX})`);
          if (el.skewY) transforms.push(`skewY(${el.skewY})`);
          if (el.flipX || el.flipY) {
            transforms.push(`scale(${el.flipX ? -1 : 1} ${el.flipY ? -1 : 1})`);
          }
          transforms.push(`translate(${-rcx} ${-rcy})`);
          node.setAttribute('transform', transforms.join(' '));
        }
        svg.appendChild(node);
      }
      if (el.text) {
        const textNode = document.createElementNS(svgNS, 'text');
        textNode.setAttribute('x', String((b.minX + b.maxX) / 2));
        textNode.setAttribute('y', String((b.minY + b.maxY) / 2));
        textNode.setAttribute('text-anchor', 'middle');
        textNode.setAttribute('dominant-baseline', 'middle');
        textNode.setAttribute('fill', stroke);
        textNode.setAttribute('font-size', String(el.fontSize || 15));
        textNode.setAttribute('font-family', el.fontFamily === 'mono' ? 'monospace' : 'sans-serif');
        textNode.textContent = el.text;
        svg.appendChild(textNode);
      }
    }

    const xml = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${scene.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'jeevan-draw'}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Exported SVG');
    setOpenMenu(null);
  };

  const handleExportExcalidrawFile = () => {
    const json = exportToOfficialExcalidrawJson(scene);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${scene.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'jeevan-draw'}.excalidraw`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Saved .excalidraw');
    setOpenMenu(null);
  };

  const handleImportExcalidrawFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const imported = importOfficialExcalidrawJson(String(reader.result || ''));
      if (imported) {
        commitScene({
          ...imported,
          title: imported.title || sceneRef.current.title,
        });
        setSelectedIds([]);
        showToast(`Imported ${imported.elements.length} items`);
      } else {
        showToast('Invalid .excalidraw file');
      }
    };
    reader.readAsText(file);
  };

  const filteredBoards = useMemo(() => {
    const q = boardSearch.trim().toLowerCase();
    return workspaceBoards.filter((b) => !q || b.searchableText.includes(q));
  }, [workspaceBoards, boardSearch]);

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    return availableNotes
      .filter((n) => !q || (n.title || '').toLowerCase().includes(q))
      .slice(0, 16);
  }, [availableNotes, noteSearch]);

  const editingElement = useMemo(
    () => (editingTextId ? scene.elements.find((e) => e.id === editingTextId) ?? null : null),
    [editingTextId, scene.elements]
  );

  const editingTableElement = useMemo(
    () =>
      editingTableId
        ? scene.elements.find((e) => e.id === editingTableId && e.type === 'table') ?? null
        : null,
    [editingTableId, scene.elements]
  );

  const activeStroke = primarySelected?.strokeColor ?? styleDefaults.strokeColor;
  const activeBg = primarySelected?.backgroundColor ?? styleDefaults.backgroundColor;
  const activeFillStyle = primarySelected?.fillStyle ?? styleDefaults.fillStyle;
  const activeStrokeWidth = primarySelected?.strokeWidth ?? styleDefaults.strokeWidth;
  const activeStrokeStyle = primarySelected?.strokeStyle ?? styleDefaults.strokeStyle;
  const activeRoughness = primarySelected?.roughness ?? styleDefaults.roughness;
  const activeRoundness = primarySelected?.roundness ?? styleDefaults.roundness;
  const activeOpacity = primarySelected?.opacity ?? styleDefaults.opacity;
  const activeFontSize = primarySelected?.fontSize ?? styleDefaults.fontSize;
  const activeFontFamily = primarySelected?.fontFamily ?? styleDefaults.fontFamily;
  const activeTextAlign = primarySelected?.textAlign ?? styleDefaults.textAlign;
  const activeArrowhead = primarySelected?.endArrowhead ?? styleDefaults.endArrowhead;
  const activeCurved = primarySelected?.curved ?? styleDefaults.curved;
  const activeBlendMode = primarySelected?.blendMode ?? styleDefaults.blendMode;

  useEffect(() => {
    const next = String(Number(activeStrokeWidth.toFixed(2)));
    setStrokeWidthDraft((prev) => (prev === next ? prev : next));
  }, [activeStrokeWidth]);

  // Read-only tight inline height matching drawn elements on active page
  const inlinePreviewFit = useMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const el of scene.elements) {
      if (hiddenLayersSet.has(el.layerId ?? 2) || !isOnActivePage(el)) continue;
      const b = getElementBounds(el);
      if (b.minX < minX) minX = b.minX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.maxY > maxY) maxY = b.maxY;
    }
    const widthGuess = wrapperRectRef.current.width > 80 ? wrapperRectRef.current.width : 640;
    return computePreviewBoxFit(
      Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null,
      widthGuess,
      {
        pad: 16,
        topReserve: inlineZen ? 0 : PREVIEW_TOP_RESERVE_PX,
        minHeight: 96,
        maxHeight: 360,
        emptyHeight: 120,
        minScale: 0.2,
        maxScale: 1.25,
      }
    );
  }, [scene.elements, hiddenLayersSet, isOnActivePage, inlineZen]);

  const containerCls = fullscreen
    ? 'fixed inset-0 sm:inset-3 z-[120] h-[100dvh] sm:h-auto rounded-none sm:rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden outline-none'
    : inlineZen
      ? 'jl-inline-block relative my-[var(--jl-box-gap-y)] border-0 bg-transparent shadow-none p-0 flex flex-col overflow-hidden outline-none'
      : 'jl-inline-block jl-box-compact relative border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-slate-900/95 shadow-2xs flex flex-col overflow-hidden outline-none';

  const selectionMenuActive = SELECT_TOOLS.has(tool) || openMenu === 'selection';
  const shapeMenuActive = SHAPE_TOOLS.has(tool) || openMenu === 'shapes';
  const paintMenuActive = PAINT_TOOLS.has(tool) || openMenu === 'paint';
  const eraserMenuActive = tool === 'eraser' || openMenu === 'eraser';
  const symmetryMenuActive = symmetryMode !== 'off' || openMenu === 'symmetry';
  const layersMenuActive = openMenu === 'layers';
  const insertMenuActive =
    openMenu === 'insert' ||
    openMenu === 'insert_note' ||
    openMenu === 'insert_mermaid' ||
    openMenu === 'insert_chart' ||
    openMenu === 'insert_network' ||
    openMenu === 'insert_sticker' ||
    tool === 'net_cable' ||
    tool === 'sticky' ||
    tool === 'card' ||
    tool === 'mindmap_node';

  const activeShapePreviewId: ExcaliTool =
    SHAPE_TOOLS.has(tool) && tool !== 'text' && tool !== 'frame' ? tool : 'rectangle';
  const activePaintToolForIcon: ExcaliTool = PAINT_TOOLS.has(tool) ? tool : 'freedraw';

  const boardUi = (
    <div
      tabIndex={0}
      data-excalidraw="true"
      data-no-drawer-swipe={fullscreen ? 'true' : undefined}
      onKeyDown={handleContainerKeyDown}
      onKeyUp={(e) => {
        if (e.code === 'Space') setSpacePanning(false);
      }}
      className={containerCls}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleInsertImageFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraFileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleInsertImageFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={bgFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadTracingImage(f);
          e.target.value = '';
        }}
      />
      <input
        ref={excaliImportInputRef}
        type="file"
        accept=".excalidraw,.json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportExcalidrawFile(f);
          e.target.value = '';
        }}
      />

      {/* Inline Headerless Floating Corner Title & Controls */}
      {!fullscreen && !inlineZen && !isDefaultDrawTitle(scene.title) && (
        <InlineFloatingTitle title={scene.title} />
      )}
      {!fullscreen && !inlineZen && (
        <InlineFloatingControls
          accent="indigo"
          onZen={() => {
            commitScene({ inlineZen: true }, false);
          }}
          onEditFullscreen={() => {
            zenEnteredFromInlineRef.current = false;
            setZenMode(false);
            if (readOnly && !localUnlock) {
              setLocalUnlock(true);
              onRequestUnlockEdit?.();
            }
            setFullscreen(true);
          }}
          editTitle="Edit in Full screen"
        />
      )}

      {/* Fullscreen Single-Row Jeevan Draw Header (inline header removed in UI-2) */}
      {!zenMode && fullscreen && (
        <div
          style={{
            paddingTop: 'max(0.375rem, var(--jl-safe-top, 0px))',
            paddingLeft: 'max(0.625rem, var(--jl-safe-left, 0px))',
            paddingRight: 'max(0.625rem, var(--jl-safe-right, 0px))',
          }}
          className="px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/75 flex items-center justify-between gap-2 min-w-0"
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
            <span
              aria-label="Jeevan Draw"
              title="Jeevan Draw"
              className="h-8 w-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/70 text-indigo-700 dark:text-indigo-300 inline-flex items-center justify-center shrink-0"
            >
              <PenTool className="w-3.5 h-3.5 shrink-0" />
            </span>
            {fullscreen && !effectiveReadOnly ? (
              <input
                type="text"
                value={isDefaultDrawTitle(scene.title) ? '' : scene.title}
                placeholder="Untitled drawing…"
                onChange={(e) => onChangeScene({ ...scene, title: e.target.value })}
                aria-label="Jeevan Draw board title"
                className="min-w-[84px] flex-1 max-w-full sm:max-w-52 h-8 px-1.5 rounded-lg bg-transparent hover:bg-white dark:hover:bg-slate-900 focus:bg-white dark:focus:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 outline-none border border-transparent focus:border-indigo-500 truncate"
              />
            ) : !isDefaultDrawTitle(scene.title) ? (
              <span className="min-w-0 flex-1 text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                {scene.title}
              </span>
            ) : null}
            {fullscreen && (
              <span className="text-[10.5px] text-slate-400 tabular-nums hidden md:inline shrink-0">
                {scene.elements.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!fullscreen ? (
              <>
                <button
                  type="button"
                  data-testid="block-zen-btn"
                  onClick={() => {
                    commitScene({ inlineZen: true }, false);
                  }}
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
                    zenEnteredFromInlineRef.current = false;
                    setZenMode(false);
                    if (readOnly && !localUnlock) {
                      setLocalUnlock(true);
                      onRequestUnlockEdit?.();
                    }
                    setFullscreen(true);
                  }}
                  title="Edit in Full screen"
                  aria-label="Edit and open full screen"
                  className="min-w-[44px] min-h-[36px] px-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/90 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200 inline-flex items-center justify-center gap-1 shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                </button>
              </>
            ) : (
              <>
                {!effectiveReadOnly && (
                  <>
                    <button
                      type="button"
                      disabled={past.length === 0}
                      onClick={handleUndo}
                      title="Undo (Ctrl+Z)"
                      aria-label="Undo"
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 inline-flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Undo2 className="w-3.5 h-3.5 shrink-0" />
                    </button>
                    <button
                      type="button"
                      disabled={future.length === 0}
                      onClick={handleRedo}
                      title="Redo (Ctrl+Y)"
                      aria-label="Redo"
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 inline-flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Redo2 className="w-3.5 h-3.5 shrink-0" />
                    </button>
                    <button
                      type="button"
                      data-testid="header-pan-btn"
                      onClick={togglePanMode}
                      title={
                        tool === 'hand'
                          ? 'Pan mode ON — drag anywhere to move canvas (tap or press H to return)'
                          : 'Pan canvas — tap to drag screen (H / Space)'
                      }
                      aria-label={
                        tool === 'hand'
                          ? 'Pan mode ON (tap to return to drawing)'
                          : 'Pan canvas (drag to move)'
                      }
                      aria-pressed={tool === 'hand'}
                      className={`h-8 w-8 sm:w-auto sm:px-2 rounded-lg border text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 shrink-0 whitespace-nowrap transition-colors ${
                        tool === 'hand'
                          ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Hand className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">Pan</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setSearchOpen((v) => !v)}
                  title="Find text in canvas (Ctrl+F)"
                  aria-label="Find text in canvas"
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                    searchOpen
                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Search className="w-3.5 h-3.5 shrink-0" />
                </button>

                {/* Fullscreen Options Menu (portaled cleanly above everything + mobile bottom sheet) */}
                <button
                  ref={moreMenuBtnRef}
                  type="button"
                  onClick={() =>
                    setOpenMenu(
                      openMenu === 'more' || openMenu === 'templates' || openMenu === 'boards'
                        ? null
                        : 'more'
                    )
                  }
                  title="Templates, Boards, Grid & Export"
                  aria-label="Jeevan Draw options"
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                    openMenu === 'more' || openMenu === 'templates' || openMenu === 'boards'
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <MoreHorizontal className="w-3.5 h-3.5 shrink-0" />
                </button>

                <FloatingPortalMenu
                  open={openMenu === 'more'}
                  anchorRef={moreMenuBtnRef}
                  onClose={() => setOpenMenu(null)}
                  align="right"
                  mobileSheet
                  width={236}
                  title="Jeevan Draw Options"
                  className="p-1.5 text-xs space-y-0.5"
                >
                  {!effectiveReadOnly && (
                    <button
                      type="button"
                      onClick={() => setOpenMenu('templates')}
                      className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Templates & Kits</span>
                      </span>
                      <ChevronDown className="w-3 h-3 -rotate-90 opacity-60" />
                    </button>
                  )}
                  {workspaceBoards.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOpenMenu('boards')}
                      className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2 font-medium">
                        <FolderOpen className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Workspace Boards ({workspaceBoards.length})</span>
                      </span>
                      <ChevronDown className="w-3 h-3 -rotate-90 opacity-60" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const nextShow = !scene.showGrid;
                      commitScene({
                        showGrid: nextShow,
                        snapToGrid: nextShow,
                        paperPattern: nextShow ? (paperPattern === 'plain' ? 'dots' : paperPattern) : 'plain',
                      });
                      setOpenMenu(null);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Grid className="w-3.5 h-3.5 text-slate-500" />
                      <span>Grid & Snap</span>
                    </span>
                    <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                      {scene.showGrid ? 'ON' : 'OFF'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      zenEnteredFromInlineRef.current = false;
                      setZenMode(true);
                      setOpenMenu(null);
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2"
                  >
                    <Eye className="w-3.5 h-3.5 text-slate-500" />
                    <span>Zen Mode</span>
                  </button>
                  {!effectiveReadOnly && (
                    <>
                      <button
                        type="button"
                        onClick={() => setOpenMenu('paint')}
                        className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2"
                      >
                        <Paintbrush className="w-3.5 h-3.5 text-purple-500" />
                        <span>All 26 Brushes</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenMenu('symmetry')}
                        className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2">
                          <SymmetryToolIcon className="w-3.5 h-3.5 text-violet-500" />
                          <span>Symmetry &amp; Mandala</span>
                        </span>
                        <span className="text-[10px] font-bold uppercase text-violet-600 dark:text-violet-400">
                          {symmetryMode}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          togglePanMode();
                          setOpenMenu(null);
                        }}
                        aria-label="Pan tool"
                        aria-pressed={tool === 'hand'}
                        className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Hand className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Pan Canvas (H / Space)</span>
                        </span>
                        <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                          {tool === 'hand' ? 'ON' : 'OFF'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenMenu('selection')}
                        className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2"
                      >
                        <SelectionToolIcon mode={selectMode} className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Selection Modes</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmClearAll(false);
                          setOpenMenu('eraser');
                        }}
                        className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2"
                      >
                        <Eraser className="w-3.5 h-3.5 text-rose-500" />
                        <span>Eraser &amp; Clear Page</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          activateRulerMode(rulerMode === 'off' ? 'straight' : 'off');
                          setOpenMenu(null);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Ruler className="w-3.5 h-3.5 text-amber-500" />
                          <span>Ruler &amp; Stencils</span>
                        </span>
                        <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">
                          {rulerMode === 'off' ? 'OFF' : rulerMode}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShapeRecognition((v) => !v);
                          setOpenMenu(null);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Draw &amp; Hold Shapes</span>
                        </span>
                        <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                          {shapeRecognition ? 'ON' : 'OFF'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          commitScene({
                            pageMode: pageMode === 'paged' ? 'infinite' : 'paged',
                          }, false);
                          setOpenMenu(null);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-sky-500" />
                          <span>Page Mode</span>
                        </span>
                        <span className="text-[10px] font-bold uppercase text-sky-600 dark:text-sky-400">
                          {pageMode}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          commitScene({ minimapOpen: !minimapOpen }, false);
                          setOpenMenu(null);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2">
                          <LayoutGrid className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Minimap</span>
                        </span>
                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                          {minimapOpen ? 'ON' : 'OFF'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLockTool((v) => !v);
                          setOpenMenu(null);
                        }}
                        className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2">
                          {lockTool ? (
                            <Lock className="w-3.5 h-3.5 text-amber-500" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5 text-slate-500" />
                          )}
                          <span>Lock Active Tool</span>
                        </span>
                        <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                          {lockTool ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </>
                  )}

                  <div className="border-t border-slate-100 dark:border-slate-800 my-1" />
                  <button
                    type="button"
                    onClick={handleExportPng}
                    className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Export PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyPng()}
                    className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2"
                  >
                    <Copy className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Copy PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSvg}
                    className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-500" />
                    <span>Export SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportExcalidrawFile}
                    className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2"
                  >
                    <Download className="w-3.5 h-3.5 text-violet-500" />
                    <span>Save .excalidraw</span>
                  </button>
                  <button
                    type="button"
                    data-testid="menu-compress-drawing-btn"
                    onClick={() => {
                      setOpenMenu(null);
                      setCompressModal({ scope: 'scene', preset: 'balanced', running: false });
                    }}
                    className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center gap-2"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Compress drawing</span>
                  </button>
                  {!effectiveReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        excaliImportInputRef.current?.click();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold flex items-center gap-2"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Import .excalidraw…</span>
                    </button>
                  )}
                  {!effectiveReadOnly && onImportFromSpatial && (
                    <button
                      type="button"
                      onClick={() => {
                        onImportFromSpatial();
                        setOpenMenu(null);
                        showToast('Imported spatial cards');
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-sky-50 dark:hover:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-semibold flex items-center gap-2"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Import Spatial Cards</span>
                    </button>
                  )}
                </FloatingPortalMenu>

                <FloatingPortalMenu
                  open={openMenu === 'templates'}
                  anchorRef={moreMenuBtnRef}
                  onClose={() => setOpenMenu(null)}
                  align="right"
                  mobileSheet
                  width={268}
                  title="Templates & Starter Kits"
                  className="p-2 space-y-1"
                >
                  <div className="flex items-center justify-between px-1 pb-1">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Templates & Starter Kits
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenMenu('more')}
                      className="text-[11px] text-indigo-600 font-semibold"
                    >
                      Back
                    </button>
                  </div>
                  {EXCALI_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        const built = tpl.build();
                        commitElements([...scene.elements, ...built]);
                        setOpenMenu(null);
                        showToast(`Inserted ${tpl.label}`);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors"
                    >
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {tpl.label}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {tpl.description}
                      </div>
                    </button>
                  ))}
                </FloatingPortalMenu>

                <FloatingPortalMenu
                  open={openMenu === 'boards'}
                  anchorRef={moreMenuBtnRef}
                  onClose={() => setOpenMenu(null)}
                  align="right"
                  mobileSheet
                  width={276}
                  title="Workspace Boards"
                  className="p-2 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Workspace Boards
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenMenu('more')}
                      className="text-[11px] text-indigo-600 font-semibold"
                    >
                      Back
                    </button>
                  </div>
                  <input
                    type="text"
                    autoFocus
                    value={boardSearch}
                    onChange={(e) => setBoardSearch(e.target.value)}
                    placeholder="Search across all boards…"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none focus:border-indigo-500"
                  />
                  <div className="max-h-56 overflow-y-auto space-y-0.5">
                    {filteredBoards.length === 0 ? (
                      <p className="text-[11px] text-slate-400 px-1 py-2">No matching boards</p>
                    ) : (
                      filteredBoards.map((b, i) => (
                        <button
                          key={`${b.noteId}_${i}`}
                          type="button"
                          onClick={() => {
                            onOpenWorkspaceNote?.(b.noteId);
                            setOpenMenu(null);
                          }}
                          className="w-full px-2 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {b.boardTitle}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">{b.noteTitle}</div>
                          </div>
                          <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                            {b.elementCount}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </FloatingPortalMenu>

                <button
                  type="button"
                  onClick={exitFullscreen}
                  title="Exit Fullscreen"
                  aria-label="Exit Fullscreen"
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
                >
                  <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                </button>

                {readOnly && !localUnlock && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocalUnlock(true);
                      onRequestUnlockEdit?.();
                    }}
                    className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Unlock className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Main Infinite Interactive Canvas Viewport (locked static preview in note mode via CanvasPreviewLock) */}
      <CanvasPreviewLock
        locked={!fullscreen}
        label="Drawing preview"
        onOpenFullscreen={() => setFullscreen(true)}
        className="w-full"
      >
      <div
        ref={wrapperRef}
        className={`relative w-full overflow-hidden select-none ${
          fullscreen ? 'flex-1 min-h-0' : 'w-full'
        }`}
        style={{
          backgroundColor: resolvedBgColor,
          height: !fullscreen ? `${inlinePreviewFit.heightPx}px` : undefined,
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={fullscreen ? handlePointerDown : undefined}
          onPointerMove={fullscreen ? handlePointerMove : undefined}
          onPointerUp={fullscreen ? handlePointerUp : undefined}
          onPointerCancel={(e) => {
            clearLongPressTimer();
            clearShapeHoldTimer();
            clearRulerHoldTimer();
            rulerStrokeLockRef.current = null;
            smartAlignRef.current = null;
            if (panActiveRef.current) {
              panActiveRef.current = false;
              commitViewport(liveViewportRef.current);
            }
            interactionRef.current = null;
            setIsActivelyDrawing(false);
            if (e.pointerType === 'pen' && activePenPointerIdRef.current === e.pointerId) {
              activePenPointerIdRef.current = null;
            }
            if (e.pointerType === 'touch') {
              touchPointersRef.current.delete(e.pointerId);
              if (touchPointersRef.current.size < 2) {
                pinchRef.current = null;
                rulerPinchRef.current = null;
              }
            }
          }}
          onPointerLeave={() => {
            if (hoverCursorRafRef.current !== null) {
              window.cancelAnimationFrame(hoverCursorRafRef.current);
              hoverCursorRafRef.current = null;
            }
            pendingHoverEventRef.current = null;
            lastHoverPosRef.current = null;
            clearLongPressTimer();
            updateRulerTipMarker(null);
            rulerTipHoverLockRef.current = null;
            eraserHoverPtRef.current = null;
            eraserHoverPressureRef.current = null;
          }}
          onContextMenu={(e) => {
            if (!fullscreen || effectiveReadOnly) return;
            const wr = wrapperRef.current?.getBoundingClientRect();
            const pt = screenToWorld(e.clientX, e.clientY);
            const visibleEls = scene.elements.filter((el) => !hiddenLayersSet.has(el.layerId ?? 2));
            const hit = [...sortElementsForPaintOrder(visibleEls, layerOrderMap)]
              .reverse()
              .find((el) => hitTestElement(el, pt.x, pt.y, 12));
            if (hit || selectedIds.length > 0) {
              e.preventDefault();
              if (hit && !selectedIds.includes(hit.id)) {
                setSelectedIds([hit.id]);
              }
              setHoldActionMenu({
                x: wr ? e.clientX - wr.left : 140,
                y: wr ? e.clientY - wr.top : 140,
              });
            }
          }}
          onDoubleClick={fullscreen ? handleDoubleClick : undefined}
          onWheel={fullscreen ? handleWheel : undefined}
          className={`block w-full h-full ${
            !fullscreen
              ? 'pointer-events-none touch-pan-y cursor-default'
              : `touch-none ${
                  spacePanning || tool === 'hand' || effectiveReadOnly
                    ? 'cursor-grab active:cursor-grabbing'
                    : SELECT_TOOLS.has(tool)
                      ? 'cursor-default'
                      : tool === 'text'
                        ? 'cursor-text'
                        : 'cursor-none'
                }`
          }`}
        />

        {/* HOTFIX INK-4.4: Dedicated live stroke overlay canvas (zero redraw of finished strokes per pointer point) */}
        <canvas
          ref={liveStrokeCanvasRef}
          data-testid="live-stroke-canvas"
          className="pointer-events-none absolute inset-0 w-full h-full z-[5]"
        />

        {/* HOTFIX INK-4.4: Crisp tool-icon cursor with exact drawing tip at (0,0) */}
        {fullscreen && !effectiveReadOnly && !spacePanning && tool !== 'hand' && tool !== 'select' && (
          <div
            ref={toolCursorRef}
            data-testid="tool-cursor-icon"
            className="pointer-events-none absolute top-0 left-0 z-20"
            style={{ opacity: 0, willChange: 'transform' }}
          >
            <ToolCursorIcon
              tool={tool}
              color={tool === 'tape' ? tapeColor : styleDefaults.strokeColor}
              eraserSizePx={eraserSize}
              eraseMode={eraseMode}
            />
          </div>
        )}

        {/* INK-3 / INK-4.3: Shared Interactive Drafting Ruler SVG Overlay + clamped visible tip marker */}
        {rulerMode !== 'off' && !zenMode && (() => {
          const rCenter = rulerPos ?? getViewportCenterWorld();
          return (
            <svg
              data-testid="canvas-ruler-overlay"
              className="pointer-events-none absolute inset-0 w-full h-full overflow-visible z-10"
            >
              <g
                ref={rulerSvgGroupRef}
                transform={`translate(${liveViewportRef.current.x}, ${liveViewportRef.current.y}) scale(${liveViewportRef.current.zoom})`}
              >
                <RulerOverlaySvg
                  mode={rulerMode}
                  cx={rCenter.x}
                  cy={rCenter.y}
                  angle={rulerAngle}
                  radius={rulerRadius}
                  hideDigits={rulerHideDigits}
                  unit={rulerUnit}
                  measuringAngle={rulerMeasuringAngle}
                  hidden={rulerHidden}
                />
                {/* Clamped visible pen/eraser tip rendered ABOVE the ruler so it never crosses */}
                <g
                  ref={rulerTipGroupRef}
                  data-testid="ruler-clamped-tip"
                  opacity="0"
                >
                  <circle
                    cx={0}
                    cy={0}
                    r={
                      Math.max(
                        4,
                        tool === 'eraser'
                          ? eraserSize / (2 * Math.max(0.25, liveViewportRef.current.zoom))
                          : styleDefaults.strokeWidth / 2 + 2.5 / Math.max(0.25, liveViewportRef.current.zoom)
                      )
                    }
                    fill={tool === 'eraser' ? 'rgba(239,68,68,0.16)' : styleDefaults.strokeColor}
                    fillOpacity={tool === 'eraser' ? 1 : 0.35}
                    stroke={tool === 'eraser' ? '#ef4444' : '#0f172a'}
                    strokeWidth={1.6 / Math.max(0.25, liveViewportRef.current.zoom)}
                  />
                  <circle
                    cx={0}
                    cy={0}
                    r={2.1 / Math.max(0.25, liveViewportRef.current.zoom)}
                    fill={tool === 'eraser' ? '#ef4444' : '#ffffff'}
                    stroke={tool === 'eraser' ? '#ffffff' : '#0f172a'}
                    strokeWidth={1 / Math.max(0.25, liveViewportRef.current.zoom)}
                  />
                </g>
              </g>
            </svg>
          );
        })()}

        {/* Compact Dark Ruler Angle Dial & Quick Menu */}
        {rulerMode !== 'off' && fullscreen && !effectiveReadOnly && !zenMode && (
          <RulerQuickMenu
            angle={rulerAngle}
            measuringAngle={rulerMeasuringAngle}
            hideDigits={rulerHideDigits}
            unit={rulerUnit}
            hidden={rulerHidden}
            menuOpen={rulerMenuOpen}
            onToggleMenu={() => setRulerMenuOpen((v) => !v)}
            onCloseMenu={() => setRulerMenuOpen(false)}
            onSetAngle={(deg) => setRulerAngle(deg)}
            onToggleMeasureAngle={() => setRulerMeasuringAngle((v) => !v)}
            onToggleHideRuler={() => setRulerHidden((v) => !v)}
            onToggleHideDigits={() => setRulerHideDigits((v) => !v)}
            onToggleUnit={() => setRulerUnit((u) => (u === 'cm' ? 'in' : 'cm'))}
            onTurnOff={() => {
              setRulerMode('off');
              setRulerHidden(false);
              setRulerMenuOpen(false);
              setRulerMeasuringAngle(false);
            }}
          />
        )}

        {/* INK-3: Compact Floating Ruler Control Bar */}
        {rulerMode !== 'off' && fullscreen && !effectiveReadOnly && !zenMode && (
          <div
            data-excalidraw="true"
            data-no-drawer-swipe="true"
            data-testid="ruler-control-bar"
            className="absolute left-1/2 -translate-x-1/2 z-20 px-1 py-0.5 rounded-full border border-amber-300/90 dark:border-amber-700/90 bg-white/95 dark:bg-slate-900/95 shadow-lg flex items-center gap-0.5 sm:gap-1 max-w-[calc(100%-0.5rem)] overflow-x-auto no-scrollbar"
            style={{ top: penBoxPrefs.toolbarMinimized ? '3.55rem' : '3.85rem' }}
          >
            {RULER_PRESETS.filter((p) => p.id !== 'off').map((preset) => {
              const active = rulerMode === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => activateRulerMode(preset.id)}
                  title={preset.label}
                  className={`min-h-[32px] sm:min-h-[36px] px-1.5 sm:px-2 rounded-full text-[10px] font-bold inline-flex items-center gap-1 shrink-0 transition-colors ${
                    active
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                  }`}
                >
                  <RulerVisualIcon kind={preset.id} className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{preset.shortLabel}</span>
                </button>
              );
            })}
            {isRotatableRuler(rulerMode) && (
              <>
                <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 shrink-0" />
                <button
                  type="button"
                  onClick={() => setRulerAngle((a) => (a - 15 + 360) % 360)}
                  className="min-w-[30px] sm:min-w-[36px] min-h-[32px] sm:min-h-[36px] px-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-200 shrink-0"
                  title="Rotate ruler -15°"
                >
                  -15°
                </button>
                <span className="text-[10px] font-mono font-bold text-amber-700 dark:text-amber-300 tabular-nums px-0.5 shrink-0">
                  {rulerAngle}°
                </span>
                <button
                  type="button"
                  onClick={() => setRulerAngle((a) => (a + 15) % 360)}
                  className="min-w-[30px] sm:min-w-[36px] min-h-[32px] sm:min-h-[36px] px-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-200 shrink-0"
                  title="Rotate ruler +15°"
                >
                  +15°
                </button>
              </>
            )}
            {isScalableRuler(rulerMode) && (
              <>
                <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 shrink-0" />
                <button
                  type="button"
                  aria-label="Smaller radius"
                  onClick={() => setRulerRadius((r) => Math.max(40, r - 20))}
                  className="min-w-[28px] sm:min-w-[34px] min-h-[32px] sm:min-h-[36px] px-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold shrink-0"
                  title="Smaller radius"
                >
                  −R
                </button>
                <span className="text-[10px] font-mono font-bold text-amber-700 dark:text-amber-300 tabular-nums shrink-0 px-0.5">
                  {rulerRadius}
                </span>
                <button
                  type="button"
                  aria-label="Larger radius"
                  onClick={() => setRulerRadius((r) => Math.min(340, r + 20))}
                  className="min-w-[28px] sm:min-w-[34px] min-h-[32px] sm:min-h-[36px] px-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold shrink-0"
                  title="Larger radius"
                >
                  +R
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setRulerPos(getViewportCenterWorld())}
              className="min-h-[32px] sm:min-h-[36px] px-1.5 sm:px-2 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-200 shrink-0"
              title="Move ruler to screen center"
            >
              Center
            </button>
            <button
              type="button"
              onClick={() => setRulerMode('off')}
              aria-label="Hide ruler"
              className="min-w-[30px] sm:min-w-[36px] min-h-[32px] sm:min-h-[36px] rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Active Color Picker / Eyedropper Instruction Banner */}
        {!effectiveReadOnly && tool === 'eyedropper' && (
          <div className="pointer-events-none absolute top-13 inset-x-2 flex justify-center z-20">
            <div className="pointer-events-auto px-3 py-1 rounded-full border border-indigo-300/90 dark:border-indigo-700/90 bg-white/95 dark:bg-slate-900/95 shadow-md text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
              <Pipette className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>
                Color Picker: Tap anywhere on canvas to copy color to{' '}
                <strong className="text-indigo-600 dark:text-indigo-400">
                  {activeColorTarget === 'fill' ? 'Background' : 'Stroke'}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setTool(selectMode)}
                className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-[10px] font-bold"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* INK-2 / HOTFIX 2.1: Floating Top Pill Toolbar (fullscreen only, minimise handle remembered, fades while drawing) */}
        {fullscreen && !effectiveReadOnly && !zenMode && (
          <div
            className={`pointer-events-none absolute top-2 inset-x-1.5 flex justify-center z-20 transition-opacity duration-150 ${
              isActivelyDrawing ? 'opacity-15' : 'opacity-100'
            }`}
            data-toolbar-faded={isActivelyDrawing ? 'true' : 'false'}
          >
            {penBoxPrefs.toolbarMinimized ? (
              <button
                type="button"
                data-excalidraw="true"
                data-no-drawer-swipe="true"
                data-testid="floating-top-toolbar-handle"
                data-faded={topHandleFaded ? 'true' : 'false'}
                aria-label="Expand toolbar"
                title="Expand floating toolbar"
                onPointerEnter={scheduleTopHandleFade}
                onPointerDown={scheduleTopHandleFade}
                onTouchStart={scheduleTopHandleFade}
                onFocus={scheduleTopHandleFade}
                onClick={() =>
                  handleUpdatePenBoxPrefs({ ...penBoxPrefs, toolbarMinimized: false })
                }
                className={`pointer-events-auto min-w-[64px] min-h-[44px] flex items-start justify-center pt-1.5 bg-transparent border-0 transition-opacity duration-300 ${
                  topHandleFaded ? 'opacity-20' : 'opacity-100'
                }`}
              >
                <span
                  aria-hidden="true"
                  style={{
                    backgroundColor: 'var(--jl-text, #334155)',
                  }}
                  className="block w-14 h-1.5 rounded-full shadow-sm"
                />
              </button>
            ) : (
            <div
              data-excalidraw="true"
              data-no-drawer-swipe="true"
              data-testid="floating-top-toolbar"
              style={{
                backgroundColor: 'var(--jl-surface, #ffffff)',
                borderColor: 'var(--jl-border, #cbd5e1)',
                color: 'var(--jl-text, #0f172a)',
              }}
              className={`${
                isActivelyDrawing ? 'pointer-events-none' : 'pointer-events-auto'
              } relative px-1 py-0 h-[44px] rounded-full border shadow-lg flex items-center gap-0 w-fit max-w-[calc(100%-0.5rem)] overflow-hidden`}
            >
              <div className="flex items-center gap-0 overflow-x-auto overflow-y-hidden overscroll-x-contain touch-pan-x no-scrollbar min-w-0 flex-1 h-full px-0.5">
              {/* Brush / Pen Box Toggle: tap selects/unselects; hold, right-click, or arrow opens settings */}
              <div className="inline-flex items-center shrink-0 rounded-full">
                <button
                  ref={brushMenuBtnRef}
                  type="button"
                  onPointerDown={() =>
                    startTopToolbarHold(() => {
                      setOpenMenu(null);
                      const targetId = isPenBoxTool(tool) ? tool : penBoxPrefs.activeToolId;
                      applyPenToolSettings(targetId, penBoxPrefs.perTool[targetId]);
                      if (getPenBoxToolMeta(targetId).supportsColor) {
                        setPenBoxPopoverOpen(true);
                      }
                    })
                  }
                  onPointerUp={cancelTopToolbarHold}
                  onPointerCancel={cancelTopToolbarHold}
                  onPointerLeave={cancelTopToolbarHold}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setOpenMenu(null);
                    const targetId = isPenBoxTool(tool) ? tool : penBoxPrefs.activeToolId;
                    applyPenToolSettings(targetId, penBoxPrefs.perTool[targetId]);
                    if (getPenBoxToolMeta(targetId).supportsColor) {
                      setPenBoxPopoverOpen(true);
                    }
                  }}
                  onClick={() => {
                    if (consumeTopToolbarHold()) return;
                    setOpenMenu(null);
                    if (penBoxPrefs.collapsedCorner) {
                      handleUpdatePenBoxPrefs({
                        ...penBoxPrefs,
                        dockEdge: getNearestEdgeForCorner(penBoxPrefs.collapsedCorner),
                        collapsedCorner: null,
                      });
                      return;
                    }
                    if (isPenBoxTool(tool)) {
                      setPenBoxPopoverOpen(false);
                      setTool('select');
                    } else {
                      const targetId = penBoxPrefs.activeToolId;
                      applyPenToolSettings(targetId, penBoxPrefs.perTool[targetId]);
                    }
                  }}
                  title="Brush (tap to toggle · hold/right-click/arrow for settings)"
                  aria-label="Brush settings"
                  aria-pressed={paintMenuActive}
                  className={`w-[30px] sm:w-[34px] h-[44px] min-h-[44px] rounded-l-full flex items-center justify-center shrink-0 transition-colors ${
                    penBoxPopoverOpen || paintMenuActive
                      ? 'bg-indigo-600 text-white'
                      : 'hover:bg-slate-500/10'
                  }`}
                >
                  <Paintbrush className="w-[15px] h-[15px]" />
                </button>
                <button
                  type="button"
                  aria-label="Brush options"
                  title="Brush settings"
                  onClick={() => {
                    setOpenMenu(null);
                    const targetId = isPenBoxTool(tool) ? tool : penBoxPrefs.activeToolId;
                    applyPenToolSettings(targetId, penBoxPrefs.perTool[targetId]);
                    if (getPenBoxToolMeta(targetId).supportsColor) {
                      setPenBoxPopoverOpen((v) => !v);
                    }
                  }}
                  className={`w-3 h-[44px] min-h-[44px] rounded-r-full flex items-center justify-center shrink-0 transition-colors ${
                    penBoxPopoverOpen || paintMenuActive
                      ? 'bg-indigo-700 text-white'
                      : 'hover:bg-slate-500/10 opacity-70'
                  }`}
                >
                  <ChevronDown className="w-2 h-2" />
                </button>
              </div>

              {/* Text: tap selects/unselects; hold, right-click, or arrow opens text style */}
              <div className="inline-flex items-center shrink-0 rounded-full">
                <button
                  ref={textMenuBtnRef}
                  type="button"
                  onPointerDown={() =>
                    startTopToolbarHold(() => {
                      setPenBoxPopoverOpen(false);
                      setTool('text');
                      setOpenMenu('style');
                    })
                  }
                  onPointerUp={cancelTopToolbarHold}
                  onPointerCancel={cancelTopToolbarHold}
                  onPointerLeave={cancelTopToolbarHold}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setPenBoxPopoverOpen(false);
                    setTool('text');
                    setOpenMenu('style');
                  }}
                  onClick={() => {
                    if (consumeTopToolbarHold()) return;
                    setPenBoxPopoverOpen(false);
                    setOpenMenu(null);
                    setTool(tool === 'text' ? 'select' : 'text');
                  }}
                  title="Text box (T) — tap to toggle"
                  aria-label="Text tool"
                  aria-pressed={tool === 'text'}
                  className={`w-[30px] sm:w-[34px] h-[44px] min-h-[44px] rounded-l-full flex items-center justify-center shrink-0 transition-colors ${
                    tool === 'text' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-500/10'
                  }`}
                >
                  <Type className="w-[15px] h-[15px]" />
                </button>
                <button
                  type="button"
                  aria-label="Text options"
                  title="Text settings"
                  onClick={() => {
                    setPenBoxPopoverOpen(false);
                    setTool('text');
                    setOpenMenu((cur) => (cur === 'style' ? null : 'style'));
                  }}
                  className={`w-3 h-[44px] min-h-[44px] rounded-r-full flex items-center justify-center shrink-0 transition-colors ${
                    tool === 'text' ? 'bg-indigo-700 text-white' : 'hover:bg-slate-500/10 opacity-70'
                  }`}
                >
                  <ChevronDown className="w-2 h-2" />
                </button>
              </div>

              {/* Image */}
              <button
                type="button"
                onClick={() => {
                  setPenBoxPopoverOpen(false);
                  setOpenMenu(null);
                  fileInputRef.current?.click();
                }}
                title="Insert image"
                aria-label="Insert image"
                className="w-[30px] sm:w-[34px] h-[44px] min-h-[44px] rounded-full hover:bg-slate-500/10 flex items-center justify-center shrink-0 transition-colors"
              >
                <ImageIcon className="w-[15px] h-[15px]" />
              </button>

              {/* Shapes & Curves: tap selects/unselects last shape; hold, right-click, or arrow opens Shapes panel */}
              <div className="inline-flex items-center shrink-0 rounded-full">
                <button
                  ref={shapesMenuBtnRef}
                  type="button"
                  onPointerDown={() =>
                    startTopToolbarHold(() => {
                      setPenBoxPopoverOpen(false);
                      setOpenMenu('shapes');
                    })
                  }
                  onPointerUp={cancelTopToolbarHold}
                  onPointerCancel={cancelTopToolbarHold}
                  onPointerLeave={cancelTopToolbarHold}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setPenBoxPopoverOpen(false);
                    setOpenMenu('shapes');
                  }}
                  onClick={() => {
                    if (consumeTopToolbarHold()) return;
                    setPenBoxPopoverOpen(false);
                    if (SHAPE_TOOLS.has(tool)) {
                      setOpenMenu(null);
                      setTool('select');
                    } else {
                      setOpenMenu(null);
                      setTool(lastShapeToolRef.current);
                    }
                  }}
                  title="Shapes & Curves (tap to toggle · hold/right-click/arrow for panel)"
                  aria-label="Shapes and curves"
                  aria-pressed={shapeMenuActive}
                  className={`w-[30px] sm:w-[34px] h-[44px] min-h-[44px] rounded-l-full flex items-center justify-center shrink-0 transition-colors ${
                    shapeMenuActive ? 'bg-indigo-600 text-white' : 'hover:bg-slate-500/10'
                  }`}
                >
                  <ShapeVariantPreviewSvg
                    shapeId={activeShapePreviewId}
                    roughness={activeRoughness}
                    className="w-4 h-3"
                  />
                </button>
                <button
                  type="button"
                  aria-label="Shapes options"
                  title="Choose shape"
                  onClick={() => {
                    setPenBoxPopoverOpen(false);
                    setOpenMenu(openMenu === 'shapes' ? null : 'shapes');
                  }}
                  className={`w-3 h-[44px] min-h-[44px] rounded-r-full flex items-center justify-center shrink-0 transition-colors ${
                    shapeMenuActive ? 'bg-indigo-700 text-white' : 'hover:bg-slate-500/10 opacity-70'
                  }`}
                >
                  <ChevronDown className="w-2 h-2" />
                </button>
              </div>

              {/* Insert (Sticky, Card, Frame, Live Note, Mind Map, Chart, Network) */}
              <button
                type="button"
                onContextMenu={(e) => {
                  e.preventDefault();
                  setPenBoxPopoverOpen(false);
                  setOpenMenu('insert');
                }}
                onClick={() => {
                  setPenBoxPopoverOpen(false);
                  setOpenMenu(openMenu && openMenu.startsWith('insert') ? null : 'insert');
                }}
                title="Insert Sticky, Card, Mind Map, Chart or Diagram"
                aria-label="Insert items"
                aria-pressed={insertMenuActive}
                className={`w-[30px] sm:w-[34px] h-[44px] min-h-[44px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  insertMenuActive ? 'bg-emerald-600 text-white' : 'hover:bg-slate-500/10'
                }`}
              >
                <Plus className="w-[15px] h-[15px]" />
              </button>

              {/* Layers */}
              <button
                type="button"
                onContextMenu={(e) => {
                  e.preventDefault();
                  setPenBoxPopoverOpen(false);
                  setOpenMenu('layers');
                }}
                onClick={() => {
                  setPenBoxPopoverOpen(false);
                  setOpenMenu(openMenu === 'layers' ? null : 'layers');
                }}
                title={`Layers (Active: ${resolvedLayers.find((l) => l.id === activeLayer)?.name || 'Layer'})`}
                aria-label="Layers"
                aria-pressed={layersMenuActive}
                className={`w-[30px] sm:w-[34px] h-[44px] min-h-[44px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  layersMenuActive ? 'bg-sky-600 text-white' : 'hover:bg-slate-500/10'
                }`}
              >
                <Layers className="w-[15px] h-[15px]" />
              </button>

              {/* Unified Fill Bucket & Color Tools group */}
              <div className="inline-flex items-center shrink-0 rounded-full bg-slate-500/[0.06] dark:bg-white/[0.06] h-[44px]">
                <button
                  type="button"
                  data-testid="toolbar-bucket-btn"
                  onPointerDown={() =>
                    startTopToolbarHold(() => {
                      setPenBoxPopoverOpen(false);
                      applyPenToolSettings('bucket', penBoxPrefs.perTool.bucket);
                      setPenBoxPrefs((prev) => {
                        if (prev.activeToolId === 'bucket') return prev;
                        const next: InkBoxPreferences = { ...prev, activeToolId: 'bucket' };
                        saveInkBoxPreferences(next);
                        return next;
                      });
                      setActiveColorTarget('fill');
                      setOpenMenu('color');
                    })
                  }
                  onPointerUp={cancelTopToolbarHold}
                  onPointerCancel={cancelTopToolbarHold}
                  onPointerLeave={cancelTopToolbarHold}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setPenBoxPopoverOpen(false);
                    applyPenToolSettings('bucket', penBoxPrefs.perTool.bucket);
                    setPenBoxPrefs((prev) => {
                      if (prev.activeToolId === 'bucket') return prev;
                      const next: InkBoxPreferences = { ...prev, activeToolId: 'bucket' };
                      saveInkBoxPreferences(next);
                      return next;
                    });
                    setActiveColorTarget('fill');
                    setOpenMenu('color');
                  }}
                  onClick={() => {
                    if (consumeTopToolbarHold()) return;
                    setOpenMenu(null);
                    setPenBoxPopoverOpen(false);
                    if (tool === 'bucket') {
                      setTool('select');
                    } else {
                      applyPenToolSettings('bucket', penBoxPrefs.perTool.bucket);
                      setPenBoxPrefs((prev) => {
                        if (prev.activeToolId === 'bucket') return prev;
                        const next: InkBoxPreferences = { ...prev, activeToolId: 'bucket' };
                        saveInkBoxPreferences(next);
                        return next;
                      });
                    }
                  }}
                  title="Fill with colour (Bucket) — tap to toggle · hold/right-click/arrow for colour panel"
                  aria-label="Fill bucket tool"
                  aria-pressed={tool === 'bucket'}
                  className={`w-[30px] sm:w-[34px] h-[44px] min-h-[44px] rounded-l-full flex items-center justify-center shrink-0 transition-colors ${
                    tool === 'bucket' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-500/10'
                  }`}
                >
                  <PaintBucket className="w-[15px] h-[15px]" />
                </button>
                <button
                  type="button"
                  data-testid="toolbar-bucket-options-btn"
                  aria-label="Fill bucket options"
                  title="Fill & Color Tools"
                  onClick={() => {
                    setPenBoxPopoverOpen(false);
                    applyPenToolSettings('bucket', penBoxPrefs.perTool.bucket);
                    setPenBoxPrefs((prev) => {
                      if (prev.activeToolId === 'bucket') return prev;
                      const next: InkBoxPreferences = { ...prev, activeToolId: 'bucket' };
                      saveInkBoxPreferences(next);
                      return next;
                    });
                    setActiveColorTarget('fill');
                    setOpenMenu((cur) => (cur === 'color' ? null : 'color'));
                  }}
                  className={`w-3 h-[44px] min-h-[44px] flex items-center justify-center shrink-0 transition-colors ${
                    tool === 'bucket'
                      ? 'bg-indigo-700 text-white'
                      : 'hover:bg-slate-500/10 opacity-70'
                  }`}
                >
                  <ChevronDown className="w-2 h-2" />
                </button>
                <button
                  type="button"
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setPenBoxPopoverOpen(false);
                    setOpenMenu('color');
                  }}
                  onClick={() => {
                    setPenBoxPopoverOpen(false);
                    setOpenMenu(openMenu === 'color' ? null : 'color');
                  }}
                  title="Color Tools: Fill, Eyedropper & Swatches"
                  aria-label="Color Tools"
                  aria-pressed={openMenu === 'color' || tool === 'eyedropper'}
                  className={`w-[30px] sm:w-[34px] h-[44px] min-h-[44px] rounded-r-full flex items-center justify-center shrink-0 transition-colors ${
                    openMenu === 'color' || tool === 'eyedropper'
                      ? 'bg-indigo-600 text-white'
                      : 'hover:bg-slate-500/10'
                  }`}
                >
                  <PhotoshopColorToolIcon
                    strokeColor={activeStroke}
                    bgColor={activeBg}
                    className="w-4 h-4"
                  />
                </button>
              </div>

              {/* Ruler & Templates: tap toggles show/hide; hold, right-click, or arrow opens type picker */}
              <div className="inline-flex items-center shrink-0 rounded-full">
                <button
                  ref={rulerMenuBtnRef}
                  type="button"
                  data-testid="toolbar-ruler-btn"
                  onPointerDown={() =>
                    startTopToolbarHold(() => {
                      setPenBoxPopoverOpen(false);
                      setOpenMenu('ruler');
                    })
                  }
                  onPointerUp={cancelTopToolbarHold}
                  onPointerCancel={cancelTopToolbarHold}
                  onPointerLeave={cancelTopToolbarHold}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setPenBoxPopoverOpen(false);
                    setOpenMenu('ruler');
                  }}
                  onClick={() => {
                    if (consumeTopToolbarHold()) return;
                    setPenBoxPopoverOpen(false);
                    setOpenMenu(null);
                    activateRulerMode(rulerMode === 'off' ? lastRulerModeRef.current : 'off');
                  }}
                  title="Ruler & Stencils (tap to show/hide · hold/right-click/arrow to pick type)"
                  aria-label="Ruler & Stencils"
                  aria-pressed={rulerMode !== 'off'}
                  className={`min-w-[44px] h-[44px] min-h-[44px] rounded-l-full flex items-center justify-center shrink-0 transition-colors ${
                    rulerMode !== 'off' || openMenu === 'ruler'
                      ? 'bg-amber-500 text-white'
                      : 'hover:bg-slate-500/10'
                  }`}
                >
                  <Ruler className="w-[15px] h-[15px]" />
                </button>
                <button
                  type="button"
                  data-testid="toolbar-ruler-options-btn"
                  aria-label="Ruler options"
                  title="Choose ruler or stencil type"
                  onClick={() => {
                    setPenBoxPopoverOpen(false);
                    setOpenMenu(openMenu === 'ruler' ? null : 'ruler');
                  }}
                  className={`w-3 h-[44px] min-h-[44px] rounded-r-full flex items-center justify-center shrink-0 transition-colors ${
                    rulerMode !== 'off' || openMenu === 'ruler'
                      ? 'bg-amber-600 text-white'
                      : 'hover:bg-slate-500/10 opacity-70'
                  }`}
                >
                  <ChevronDown className="w-2 h-2" />
                </button>
              </div>
              <FloatingPortalMenu
                open={openMenu === 'ruler'}
                anchorRef={rulerMenuBtnRef}
                onClose={() => setOpenMenu(null)}
                align="center"
                className="w-60 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl space-y-1.5"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Ruler &amp; Stencils
                  </span>
                  {rulerMode !== 'off' && (
                    <button
                      type="button"
                      onClick={() => {
                        setRulerMode('off');
                        setOpenMenu(null);
                      }}
                      className="text-[10px] font-bold text-rose-600 dark:text-rose-400 px-1.5 py-0.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      Hide
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {RULER_PRESETS.filter((p) => p.id !== 'off').map((preset) => {
                    const active = rulerMode === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          activateRulerMode(active ? 'off' : preset.id);
                          setOpenMenu(null);
                        }}
                        className={`min-h-[40px] px-2 rounded-lg border text-[10.5px] font-semibold flex items-center gap-1.5 text-left transition-colors ${
                          active
                            ? 'border-amber-500 bg-amber-500 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                        }`}
                      >
                        <RulerVisualIcon kind={preset.id} className="w-4 h-4 shrink-0" />
                        <span className="truncate">{preset.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </FloatingPortalMenu>

              {/* Inspector, Paper Templates, Paged Mode & Minimap */}
              <button
                type="button"
                onClick={() => {
                  setPenBoxPopoverOpen(false);
                  setOpenMenu(openMenu === 'style' ? null : 'style');
                }}
                title="Properties, Paper Templates, Paged Mode & Minimap"
                aria-label="Inspector & Settings"
                className={`w-[30px] sm:w-[34px] h-[44px] min-h-[44px] rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  openMenu === 'style' ? 'bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900' : 'hover:bg-slate-500/10'
                }`}
              >
                <SlidersHorizontal className="w-[15px] h-[15px]" />
              </button>
              </div>

              <span
                className="w-px h-4 mx-0.5 shrink-0"
                style={{ backgroundColor: 'var(--jl-border, #cbd5e1)' }}
              />

              {/* Minimise Top Toolbar (always pinned on right edge without horizontal scroll) */}
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  setPenBoxPopoverOpen(false);
                  handleUpdatePenBoxPrefs({ ...penBoxPrefs, toolbarMinimized: true });
                }}
                title="Minimise toolbar"
                aria-label="Minimise toolbar"
                className="w-[30px] sm:w-[32px] h-[44px] min-h-[44px] rounded-full hover:bg-slate-500/10 flex items-center justify-center shrink-0 transition-colors opacity-75 hover:opacity-100"
              >
                <ChevronUp className="w-[15px] h-[15px]" />
              </button>
            </div>
            )}
          </div>
        )}

        {/* Active Packet Tracer Cable Wiring Helper Pill */}
        {tool === 'net_cable' && !effectiveReadOnly && !zenMode && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 px-2.5 py-1 rounded-full border border-rose-300 dark:border-rose-700 bg-white/95 dark:bg-slate-900/95 shadow-lg flex items-center gap-2 text-[11px] font-semibold text-slate-800 dark:text-slate-100">
            <span
              className="w-3 h-1 rounded-full shrink-0"
              style={{ backgroundColor: NETWORK_CABLE_META[activeCableKind].color }}
            />
            <span className="truncate max-w-[210px] sm:max-w-none">
              {cableSourceId
                ? `${NETWORK_CABLE_META[activeCableKind].label}: Tap destination device`
                : `${NETWORK_CABLE_META[activeCableKind].label}: Tap Source → Target`}
            </span>
            <button
              type="button"
              onClick={() => {
                setCableSourceId(null);
                setTool('select');
              }}
              className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 text-[10px] font-bold text-rose-600 dark:text-rose-400"
            >
              Done
            </button>
          </div>
        )}

        {/* Dropdown Panel: SHAPES & CURVES (Pinned Top Text/Frame/Image Bar + Compact 2-Shape-Per-Row Grid) */}
        {openMenu === 'shapes' && !effectiveReadOnly && (
          <div
            data-testid="shapes-panel"
            className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-[22.5rem] sm:w-[27.5rem] max-w-[calc(100%-0.75rem)] max-h-[calc(100%-4.5rem)] flex flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl"
          >
            <div className="shrink-0 p-2 pb-1.5 border-b border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-1 px-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                  Shapes, 3D, Axes &amp; Curves
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShapeRecognition((v) => !v)}
                    className={`px-1.5 h-6 rounded-md text-[9.5px] font-bold inline-flex items-center gap-1 ${
                      shapeRecognition
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                    title="Hold pen at end of stroke to auto-snap to shape"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Hold Snap</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      activateRulerMode(rulerMode === 'off' ? 'straight' : 'off');
                      setOpenMenu(null);
                    }}
                    className={`px-1.5 h-6 rounded-md text-[9.5px] font-bold inline-flex items-center gap-1 ${
                      rulerMode !== 'off'
                        ? 'bg-amber-500 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                    title="Toggle interactive drafting ruler"
                  >
                    <Ruler className="w-3 h-3" />
                    <span>Ruler</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenMenu(null)}
                    aria-label="Close shapes panel"
                    className="p-0.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Always-visible Quick Text, Frame & Image Strip */}
              <div
                data-testid="shapes-panel-top-bar"
                className="grid grid-cols-3 gap-1.5"
              >
                {(
                  [
                    { id: 'text', label: 'Text', icon: Type },
                    { id: 'frame', label: 'Frame', icon: Frame },
                    { id: 'image', label: 'Image', icon: ImageIcon },
                  ] as Array<{
                    id: ExcaliTool;
                    label: string;
                    icon: React.ComponentType<{ className?: string }>;
                  }>
                ).map((extra) => {
                  const ExtraIcon = extra.icon;
                  const active = tool === extra.id;
                  return (
                    <button
                      key={extra.id}
                      type="button"
                      onClick={() => {
                        if (extra.id === 'image') {
                          setOpenMenu(null);
                          fileInputRef.current?.click();
                        } else {
                          setTool(extra.id);
                          setOpenMenu(null);
                        }
                      }}
                      className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 text-[10.5px] font-semibold transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                      }`}
                    >
                      <ExtraIcon className="w-3.5 h-3.5" />
                      <span>{extra.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-1.5 sm:p-2">
              <div data-testid="shapes-panel-grid" className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'line', label: 'Line' },
                    { id: 'arrow', label: 'Arrow' },
                    { id: 'double_arrow', label: '2-Way Arrow' },
                    { id: 'curve', label: 'Arc Curve' },
                    { id: 's_curve', label: 'S-Curve' },
                    { id: 'step_line', label: 'Elbow Step' },
                    { id: 'wavy_line', label: 'Wavy Line' },
                    { id: 'graph_axes', label: 'Graph Axes' },
                    { id: 'rectangle', label: 'Rectangle' },
                    { id: 'rounded_rect', label: 'Round Box' },
                    { id: 'diamond', label: 'Diamond' },
                    { id: 'ellipse', label: 'Ellipse' },
                    { id: 'triangle', label: 'Triangle' },
                    { id: 'right_triangle', label: 'Right Tri' },
                    { id: 'pentagon', label: 'Pentagon' },
                    { id: 'hexagon', label: 'Hexagon' },
                    { id: 'octagon', label: 'Octagon' },
                    { id: 'star', label: 'Star' },
                    { id: 'cross_plus', label: 'Plus / Cross' },
                    { id: 'parallelogram', label: 'Parallelogram' },
                    { id: 'cylinder', label: 'Database' },
                    { id: 'cube_3d', label: '3D Cube' },
                    { id: 'sphere_3d', label: '3D Sphere' },
                    { id: 'cone_3d', label: '3D Cone' },
                    { id: 'pyramid_3d', label: '3D Pyramid' },
                    { id: 'hemisphere_top', label: 'Top Hemisphere' },
                    { id: 'hemisphere_bottom', label: 'Bottom Hemisphere' },
                    { id: 'stacked_ovals', label: 'Stacked Ovals' },
                    { id: 'cloud', label: 'Cloud' },
                    { id: 'document_box', label: 'Document' },
                    { id: 'callout_bubble', label: 'Callout' },
                  ] as Array<{ id: ExcaliTool; label: string }>
                ).map((item) => {
                  const groupActive = tool === item.id;
                  return (
                    <div
                      key={item.id}
                      data-testid={`shape-group-${item.id}`}
                      className={`rounded-lg border p-1 transition-colors min-w-0 ${
                        groupActive
                          ? 'border-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/35'
                          : 'border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50'
                      }`}
                    >
                      <div className="px-0.5 mb-1">
                        <span className="block text-[10.5px] font-bold text-slate-800 dark:text-slate-100 truncate">
                          {item.label}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-0.5">
                        {(
                          [
                            { v: 0 as ShapeVariantRoughness, label: 'Crisp' },
                            { v: 1 as ShapeVariantRoughness, label: 'Sketch' },
                            { v: 2 as ShapeVariantRoughness, label: 'Wild' },
                          ] as const
                        ).map((variant) => {
                          const isPicked = groupActive && activeRoughness === variant.v;
                          return (
                            <button
                              key={variant.v}
                              type="button"
                              onClick={() => {
                                if (item.id === 'rounded_rect') {
                                  setStyleDefaults((s) => ({
                                    ...s,
                                    roundness: 'round',
                                    roughness: variant.v,
                                  }));
                                } else if (item.id === 'rectangle') {
                                  setStyleDefaults((s) => ({
                                    ...s,
                                    roundness: 'sharp',
                                    roughness: variant.v,
                                  }));
                                } else {
                                  setStyleDefaults((s) => ({ ...s, roughness: variant.v }));
                                }
                                if (selectedIds.length > 0) {
                                  updateSelectedProps({ roughness: variant.v });
                                }
                                setTool(item.id);
                                setOpenMenu(null);
                              }}
                              className={`py-1.5 px-0.5 rounded-md border flex flex-col items-center justify-center gap-0.5 min-w-0 transition-colors ${
                                isPicked
                                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                                  : 'border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/40'
                              }`}
                            >
                              <ShapeVariantPreviewSvg
                                shapeId={item.id}
                                roughness={variant.v}
                                className="w-6 h-4 shrink-0"
                              />
                              <span className="text-[9px] font-semibold leading-none truncate max-w-full">
                                {variant.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Dropdown Panel: MULTIPLE SELECTION MODES (Photoshop & MS Paint Style) */}
        {openMenu === 'selection' && !effectiveReadOnly && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-72 max-w-[calc(100%-1rem)] max-h-[calc(100%-4.25rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2 space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Selection Tools
              </span>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                className="p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1">
              {(
                [
                  {
                    id: 'select',
                    label: 'Rectangular / Pointer',
                    desc: 'Tap items to move/resize or drag rectangular marquee',
                  },
                  {
                    id: 'select_lasso',
                    label: 'Free-Form Lasso',
                    desc: 'Draw any freehand loop around items to select them',
                  },
                  {
                    id: 'free_select',
                    label: 'Free Selection (Cutout)',
                    desc: 'Draw a loop & cut only the part inside (splits strokes)',
                  },
                  {
                    id: 'select_wand',
                    label: 'Magic Wand',
                    desc: 'Tap an item to select all similar type & color items',
                  },
                ] as const
              ).map((mode) => {
                const active = tool === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setSelectMode(mode.id);
                      setTool(mode.id);
                      setCableSourceId(null);
                      setOpenMenu(null);
                    }}
                    className={`w-full p-2 rounded-lg border text-left flex items-start gap-2 transition-colors ${
                      active
                        ? 'border-indigo-600 bg-indigo-50/90 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200'
                        : 'border-slate-200/80 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <SelectionToolIcon mode={mode.id} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold">{mode.label}</div>
                      <div className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-tight">
                        {mode.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => {
                  const ids = scene.elements
                    .filter((el) => !hiddenLayersSet.has(el.layerId ?? 2) && el.brushKind !== 'eraser_paint')
                    .map((el) => el.id);
                  setSelectedIds(ids);
                  setTool(selectMode);
                  setOpenMenu(null);
                }}
                className="h-6.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-[10px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => {
                  const curSet = new Set(selectedIds);
                  const inverted = scene.elements
                    .filter(
                      (el) =>
                        !hiddenLayersSet.has(el.layerId ?? 2) &&
                        el.brushKind !== 'eraser_paint' &&
                        !curSet.has(el.id)
                    )
                    .map((el) => el.id);
                  setSelectedIds(inverted);
                  setTool(selectMode);
                  setOpenMenu(null);
                }}
                className="h-6.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-[10px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Invert
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedIds([]);
                  setOpenMenu(null);
                }}
                className="h-6.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[10px] font-semibold text-slate-700 dark:text-slate-200"
              >
                Deselect
              </button>
            </div>
            {(selectedIds.length > 0 || clipboardElements.length > 0) && (
              <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-4 gap-1">
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={() => {
                    handleCopySelected();
                    setOpenMenu(null);
                  }}
                  className="min-h-[34px] rounded-md bg-slate-100 dark:bg-slate-800 disabled:opacity-35 text-[10px] font-semibold text-slate-700 dark:text-slate-200"
                >
                  Copy
                </button>
                <button
                  type="button"
                  disabled={clipboardElements.length === 0}
                  onClick={() => {
                    handlePasteClipboard();
                    setOpenMenu(null);
                  }}
                  className="min-h-[34px] rounded-md bg-slate-100 dark:bg-slate-800 disabled:opacity-35 text-[10px] font-semibold text-slate-700 dark:text-slate-200"
                >
                  Paste
                </button>
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={() => handleRotateSelected(15)}
                  className="min-h-[34px] rounded-md bg-slate-100 dark:bg-slate-800 disabled:opacity-35 text-[10px] font-semibold text-slate-700 dark:text-slate-200"
                >
                  +15°
                </button>
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={() => setOpenMenu('color')}
                  className="min-h-[34px] rounded-md bg-indigo-50 dark:bg-indigo-950/50 disabled:opacity-35 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300"
                >
                  Recolour
                </button>
              </div>
            )}
          </div>
        )}

        {/* Dropdown Panel: PHOTOSHOP, PAINT & KRITA STUDIO (26 Brushes + Live Visual Specimens, Integer Drag Slider) */}
        {openMenu === 'paint' && !effectiveReadOnly && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-[22.5rem] sm:w-[25rem] max-w-[calc(100%-1rem)] max-h-[calc(100%-4.25rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2 space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Pens, Pencils &amp; Paint Brushes
              </span>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                className="p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {PAINT_CATEGORY_LABELS.map((cat) => {
              const items = PAINT_BRUSH_META.filter((b) => b.cat === cat.id);
              return (
                <div key={cat.id} className="space-y-1">
                  <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 px-1">
                    {cat.title}
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {items.map((item) => {
                      const active = tool === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setTool(item.id);
                            setOpenMenu(null);
                          }}
                          className={`p-1.5 rounded-lg border text-left flex flex-col gap-1 transition-colors ${
                            active
                              ? 'border-purple-600 bg-purple-600 text-white shadow-xs'
                              : 'border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:bg-purple-50 dark:hover:bg-purple-950/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <PaintToolIcon tool={item.id} className="w-3.5 h-3.5 shrink-0" />
                              <span className="text-[10.5px] font-semibold truncate">{item.label}</span>
                            </span>
                            {item.tag && (
                              <span
                                className={`px-1 rounded text-[8.5px] font-bold shrink-0 ${
                                  active
                                    ? 'bg-white/20 text-white'
                                    : 'bg-purple-100 dark:bg-purple-900/60 text-purple-700 dark:text-purple-300'
                                }`}
                              >
                                {item.tag}
                              </span>
                            )}
                          </div>
                          <div
                            className={`w-full rounded px-1 py-0.5 ${
                              active ? 'bg-white/15' : 'bg-white/80 dark:bg-slate-900/70'
                            }`}
                          >
                            <BrushStrokeVisualSvg tool={item.id} className="w-full h-3.5" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Utility Tools: Fill, Color Picker (Eyedropper), Laser, Magnifier, Polygon */}
            <div className="grid grid-cols-3 gap-1 pt-1 border-t border-slate-100 dark:border-slate-800">
              {(
                [
                  { id: 'bucket', label: 'Fill' },
                  { id: 'eyedropper', label: 'Color Picker' },
                  { id: 'laser', label: 'Laser' },
                ] as Array<{ id: ExcaliTool; label: string }>
              ).map((item) => {
                const active = tool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTool(item.id);
                      setOpenMenu(null);
                    }}
                    className={`py-1.5 px-1.5 rounded-lg flex items-center justify-center gap-1.5 text-[10.5px] font-semibold transition-colors ${
                      active
                        ? 'bg-purple-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-purple-50 dark:hover:bg-purple-950/40'
                    }`}
                  >
                    <PaintToolIcon tool={item.id} className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                data-testid="tool-magnifier-btn"
                onClick={() => {
                  setTool('magnifier');
                  setOpenMenu(null);
                }}
                className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 text-[10.5px] font-semibold transition-colors ${
                  tool === 'magnifier'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-950/40'
                }`}
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>Magnifier</span>
              </button>
              <button
                type="button"
                data-testid="tool-polygon-btn"
                onClick={() => {
                  setPolygonDraftPts(null);
                  setTool('polygon');
                  setOpenMenu(null);
                }}
                className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 text-[10.5px] font-semibold transition-colors ${
                  tool === 'polygon'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                }`}
              >
                <Hexagon className="w-3.5 h-3.5" />
                <span>Polygon</span>
              </button>
            </div>

            {/* Study Tape Colors */}
            <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  Study Tape Color
                </span>
                <span className="text-[9px] font-mono text-slate-400 uppercase">{tapeColor}</span>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {STUDY_TAPE_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    title={`Study Tape ${hex}`}
                    onClick={() => {
                      setTapeColor(hex);
                      setTool('tape');
                      setPenBoxPrefs((prev) => {
                        const next: InkBoxPreferences = {
                          ...prev,
                          perTool: { ...prev.perTool, tape: { ...prev.perTool.tape, color: hex } },
                        };
                        saveInkBoxPreferences(next);
                        return next;
                      });
                      if (selectedIds.length > 0) {
                        const idSet = new Set(selectedIds);
                        commitElements(
                          sceneRef.current.elements.map((el) =>
                            idSet.has(el.id) && el.brushKind === 'tape' && !el.locked
                              ? { ...el, strokeColor: hex }
                              : el
                          )
                        );
                      }
                    }}
                    style={{ backgroundColor: hex }}
                    className={`w-5 h-5 rounded-md border transition-transform hover:scale-110 ${
                      tapeColor.toLowerCase() === hex
                        ? 'ring-2 ring-amber-500 ring-offset-1 dark:ring-offset-slate-900'
                        : 'border-slate-300/80 dark:border-slate-600'
                    }`}
                  />
                ))}
                <CustomColorCodeButton
                  size="sm"
                  value={tapeColor}
                  label="Study Tape Color"
                  title="Custom Study Tape color & code"
                  onChange={(hex) => {
                    setTapeColor(hex);
                    setTool('tape');
                    setPenBoxPrefs((prev) => {
                      const next: InkBoxPreferences = {
                        ...prev,
                        perTool: { ...prev.perTool, tape: { ...prev.perTool.tape, color: hex } },
                      };
                      saveInkBoxPreferences(next);
                      return next;
                    });
                    if (selectedIds.length > 0) {
                      const idSet = new Set(selectedIds);
                      commitElements(
                        sceneRef.current.elements.map((el) =>
                          idSet.has(el.id) && el.brushKind === 'tape' && !el.locked
                            ? { ...el, strokeColor: hex }
                            : el
                        )
                      );
                    }
                  }}
                />
              </div>
              <div className="pt-1 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                    Pattern
                  </span>
                  <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden">
                    {(['straight', 'torn'] as const).map((endOpt) => (
                      <button
                        key={endOpt}
                        type="button"
                        data-testid={`tape-end-${endOpt}`}
                        onClick={() => {
                          setTapeEndStyle(endOpt);
                          setTool('tape');
                          if (selectedIds.length > 0) {
                            const idSet = new Set(selectedIds);
                            commitElements(
                              sceneRef.current.elements.map((el) =>
                                idSet.has(el.id) && el.brushKind === 'tape' && !el.locked
                                  ? { ...el, tapeEndStyle: endOpt }
                                  : el
                              )
                            );
                          }
                        }}
                        className={`px-2 py-0.5 text-[9.5px] font-bold capitalize transition-colors ${
                          tapeEndStyle === endOpt
                            ? 'bg-amber-500 text-white'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {endOpt}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1">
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
                  ).map((pat) => (
                      <button
                        key={pat}
                        type="button"
                        data-testid={`tape-pattern-${pat}`}
                        onClick={() => {
                          setTapePattern(pat);
                          setTool('tape');
                          setPenBoxPrefs((prev) => {
                            const next: InkBoxPreferences = {
                              ...prev,
                              perTool: { ...prev.perTool, tape: { ...prev.perTool.tape, tapePattern: pat } },
                            };
                            saveInkBoxPreferences(next);
                            return next;
                          });
                          if (selectedIds.length > 0) {
                            const idSet = new Set(selectedIds);
                            commitElements(
                              sceneRef.current.elements.map((el) =>
                                idSet.has(el.id) && el.brushKind === 'tape' && !el.locked
                                  ? { ...el, tapePattern: pat }
                                  : el
                              )
                            );
                          }
                        }}
                        className={`px-1.5 py-1 rounded-md border text-[10px] font-semibold capitalize transition-colors ${
                          tapePattern === pat
                            ? 'border-amber-500 bg-amber-500 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                        }`}
                      >
                        {pat}
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Integer Drag Size Slider (1, 2, 3...) + Editable Decimal Numeric Input (.3, .5, .7) + Stabilizer */}
            <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-semibold text-slate-500 w-9 shrink-0">Size</span>
                <input
                  type="range"
                  min={1}
                  max={64}
                  step={1}
                  value={Math.round(Math.min(64, Math.max(1, activeStrokeWidth)))}
                  onChange={(e) => {
                    const v = Math.round(Number(e.target.value));
                    setStrokeWidthDraft(String(v));
                    updateSelectedProps({ strokeWidth: v });
                  }}
                  aria-label="Brush size in pixels"
                  className="flex-1 min-w-0 accent-purple-600 h-1.5"
                />
                <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 h-6 shrink-0">
                  <input
                    type="number"
                    min={0.5}
                    max={64}
                    step="any"
                    value={strokeWidthDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setStrokeWidthDraft(raw);
                      const n = parseFloat(raw);
                      if (Number.isFinite(n) && n >= 0.5 && n <= 64) {
                        updateSelectedProps({ strokeWidth: Number(n.toFixed(2)) });
                      }
                    }}
                    onBlur={() => {
                      const n = parseFloat(strokeWidthDraft);
                      const clamped = Number.isFinite(n)
                        ? Math.min(64, Math.max(0.5, Number(n.toFixed(2))))
                        : activeStrokeWidth;
                      setStrokeWidthDraft(String(clamped));
                      updateSelectedProps({ strokeWidth: clamped });
                    }}
                    aria-label="Brush size px"
                    className="w-10 bg-transparent text-[11px] font-mono font-bold text-slate-800 dark:text-slate-100 outline-none text-right"
                  />
                  <span className="text-[9.5px] font-mono text-slate-400 ml-0.5">px</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-slate-500">Stabilizer</span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'off', label: 'Off' },
                      { id: 'basic', label: 'Basic' },
                      { id: 'weighted', label: 'Smooth' },
                    ] as Array<{ id: ExcaliStabilizerLevel; label: string }>
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setStabilizer(st.id)}
                      className={`px-2 h-5.5 rounded text-[9.5px] font-bold ${
                        stabilizer === st.id
                          ? 'bg-purple-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Dropdown Panel: DEDICATED SYMMETRY & MANDALA STUDIO */}
        {openMenu === 'symmetry' && !effectiveReadOnly && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-72 max-w-[calc(100%-1rem)] max-h-[calc(100%-4.25rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                <SymmetryToolIcon className="w-3.5 h-3.5 text-violet-600" />
                <span>Symmetry &amp; Mandala Axis</span>
              </span>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                className="p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'off', label: 'Off', desc: 'Single brush stroke' },
                  { id: 'horizontal', label: 'Mirror Vertical Axis', desc: 'Left ⇄ Right symmetry' },
                  { id: 'vertical', label: 'Mirror Horizontal Axis', desc: 'Top ⇅ Bottom symmetry' },
                  { id: 'quad', label: 'Quad Mirror (4×)', desc: 'Both H + V axes' },
                  { id: 'mandala6', label: 'Mandala ×6', desc: '6 radial petals' },
                  { id: 'mandala8', label: 'Mandala ×8', desc: '8 radial kaleidoscope' },
                  { id: 'mandala12', label: 'Mandala ×12', desc: '12 radial kaleidoscope' },
                ] as Array<{ id: ExcaliSymmetryMode; label: string; desc: string }>
              ).map((sym) => {
                const active = symmetryMode === sym.id;
                return (
                  <button
                    key={sym.id}
                    type="button"
                    onClick={() => {
                      commitScene({ symmetryMode: sym.id });
                      setOpenMenu(null);
                    }}
                    className={`p-2 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-violet-600 bg-violet-600 text-white shadow-xs'
                        : 'border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:bg-violet-50 dark:hover:bg-violet-950/40'
                    }`}
                  >
                    <div className="text-[11px] font-bold truncate">{sym.label}</div>
                    <div
                      className={`text-[9px] truncate ${
                        active ? 'text-violet-100' : 'text-slate-400'
                      }`}
                    >
                      {sym.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Dropdown Panel: DYNAMIC LAYERS MANAGER (Add, Rename, Reorder, Hide, Lock, Delete + Undo/Redo) */}
        {openMenu === 'layers' && !effectiveReadOnly && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-80 max-w-[calc(100%-1rem)] max-h-[calc(100%-4.25rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-sky-600" />
                <span>Layers ({resolvedLayers.length})</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleAddLayer}
                  title="Add New Layer"
                  className="min-h-[32px] px-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10.5px] font-bold inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Layer</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpenMenu(null)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              {[...resolvedLayers].reverse().map((layer, revIdx) => {
                const realIdx = resolvedLayers.length - 1 - revIdx;
                const lid = layer.id;
                const isActive = activeLayer === lid;
                const isHidden = hiddenLayersSet.has(lid);
                const isLocked = Boolean(layer.locked);
                const isRenaming = renamingLayerId === lid;
                const count = scene.elements.filter((el) => (el.layerId ?? 2) === lid).length;
                return (
                  <div
                    key={String(lid)}
                    className={`flex items-center gap-1 p-1.5 rounded-lg border transition-colors ${
                      isActive
                        ? 'border-sky-500 bg-sky-50/80 dark:bg-sky-950/40'
                        : 'border-slate-200/80 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex flex-col gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={realIdx >= resolvedLayers.length - 1}
                        onClick={() => handleReorderSceneLayer(lid, 'up')}
                        title="Move layer up"
                        aria-label={`Move ${layer.name} up`}
                        className="w-5 h-4 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 disabled:opacity-30 flex items-center justify-center text-slate-500 hover:text-slate-800"
                      >
                        <ChevronUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={realIdx <= 0}
                        onClick={() => handleReorderSceneLayer(lid, 'down')}
                        title="Move layer down"
                        aria-label={`Move ${layer.name} down`}
                        className="w-5 h-4 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 disabled:opacity-30 flex items-center justify-center text-slate-500 hover:text-slate-800"
                      >
                        <ChevronDown className="w-3 h-3" />
                      </button>
                    </div>

                    {isRenaming ? (
                      <div className="flex-1 min-w-0 flex items-center gap-1">
                        <input
                          type="text"
                          autoFocus
                          value={renamingLayerName}
                          onChange={(e) => setRenamingLayerName(e.target.value)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === 'Enter') handleRenameLayer(lid, renamingLayerName);
                            else if (e.key === 'Escape') setRenamingLayerId(null);
                          }}
                          className="flex-1 min-w-0 h-7 px-1.5 rounded border border-sky-500 bg-white dark:bg-slate-900 text-[11px] font-semibold outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameLayer(lid, renamingLayerName)}
                          aria-label="Save layer name"
                          className="w-7 h-7 rounded bg-sky-600 text-white flex items-center justify-center shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onChangeScene({ ...scene, activeLayer: lid })}
                        className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
                      >
                        <span
                          className={`w-6 h-6 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-sky-600 text-white'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          L{realIdx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                            {layer.name}
                          </div>
                          <div className="text-[9.5px] text-slate-400">
                            {count} item{count === 1 ? '' : 's'}
                            {isActive ? ' · Active' : ''}
                            {isLocked ? ' · Locked' : ''}
                          </div>
                        </div>
                      </button>
                    )}

                    {!isRenaming && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        {selectedIds.length > 0 && !isLocked && (
                          <button
                            type="button"
                            onClick={() => {
                              updateSelectedProps({ layerId: lid });
                              showToast(`Moved ${selectedIds.length} item(s) to ${layer.name}`);
                            }}
                            title={`Move selected items to ${layer.name}`}
                            className="px-1.5 h-7 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[9.5px] font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-50"
                          >
                            Move
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingLayerId(lid);
                            setRenamingLayerName(layer.name);
                          }}
                          title={`Rename ${layer.name}`}
                          aria-label={`Rename ${layer.name}`}
                          className="w-7 h-7 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-800"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleLayerLocked(lid)}
                          title={isLocked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                          aria-label={isLocked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                          className="w-7 h-7 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-800"
                        >
                          {isLocked ? (
                            <Lock className="w-3 h-3 text-amber-600" />
                          ) : (
                            <Unlock className="w-3 h-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleLayerHidden(lid)}
                          title={isHidden ? `Show ${layer.name}` : `Hide ${layer.name}`}
                          aria-label={isHidden ? `Show ${layer.name}` : `Hide ${layer.name}`}
                          className="w-7 h-7 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-800"
                        >
                          {isHidden ? (
                            <EyeOff className="w-3 h-3 text-rose-500" />
                          ) : (
                            <Eye className="w-3 h-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={resolvedLayers.length <= 1}
                          onClick={() => handleDeleteLayer(lid)}
                          title={`Delete ${layer.name}`}
                          aria-label={`Delete ${layer.name}`}
                          className="w-7 h-7 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 disabled:opacity-30 flex items-center justify-center text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Dropdown Panel: DEDICATED ERASER (MS Paint Path Eraser vs Whole Object + PX Size + Clear All Canvas) */}
        {openMenu === 'eraser' && !effectiveReadOnly && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-76 max-w-[calc(100%-1rem)] max-h-[calc(100%-4.25rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                <PaintToolIcon tool="eraser" className="w-3.5 h-3.5 text-rose-600" />
                <span>Eraser &amp; Clear Canvas</span>
              </span>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                className="p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Rub-out Partial Eraser vs Whole Stroke / Object / Text Mode */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-eraser-mode="paint"
                onClick={() => {
                  setEraseMode('paint');
                  setTool('eraser');
                }}
                className={`min-h-[44px] p-2 rounded-lg border text-left transition-colors ${
                  eraseMode === 'paint'
                    ? 'border-rose-600 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="text-[10.5px] font-bold">Rub-out Eraser</div>
                <div className="text-[9px] opacity-80 leading-tight">
                  Erases only where I move
                </div>
              </button>
              <button
                type="button"
                data-eraser-mode="object"
                onClick={() => {
                  setEraseMode('object');
                  setTool('eraser');
                }}
                className={`min-h-[44px] p-2 rounded-lg border text-left transition-colors ${
                  eraseMode === 'object'
                    ? 'border-rose-600 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="text-[10.5px] font-bold">Whole Stroke / Object</div>
                <div className="text-[9px] opacity-80 leading-tight">
                  Deletes touched stroke, object or text
                </div>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center shrink-0">
                <span
                  className="rounded-full border-2 border-rose-500 bg-rose-500/15 block"
                  style={{
                    width: `${Math.max(6, Math.min(28, eraserSize * 0.36))}px`,
                    height: `${Math.max(6, Math.min(28, eraserSize * 0.36))}px`,
                  }}
                />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
                  <span>Eraser Size</span>
                  <span className="font-mono text-rose-600 dark:text-rose-400">{eraserSize}px</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={80}
                  step={1}
                  value={eraserSize}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setEraserSize(v);
                    setEraserSizeDraft(String(v));
                  }}
                  aria-label="Eraser size in pixels"
                  className="w-full accent-rose-600 h-1.5"
                />
              </div>
              <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 h-6.5 shrink-0">
                <input
                  type="number"
                  min={4}
                  max={80}
                  step={1}
                  value={eraserSizeDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setEraserSizeDraft(raw);
                    const n = parseFloat(raw);
                    if (Number.isFinite(n) && n >= 4 && n <= 80) {
                      setEraserSize(Math.round(n));
                    }
                  }}
                  onBlur={() => {
                    const n = parseFloat(eraserSizeDraft);
                    const clamped = Number.isFinite(n)
                      ? Math.min(80, Math.max(4, Math.round(n)))
                      : eraserSize;
                    setEraserSize(clamped);
                    setEraserSizeDraft(String(clamped));
                  }}
                  aria-label="Eraser size px"
                  className="w-9 bg-transparent text-[11px] font-mono font-bold text-slate-800 dark:text-slate-100 outline-none text-right"
                />
                <span className="text-[9.5px] font-mono text-slate-400 ml-0.5">px</span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {[10, 24, 48, 72].map((presetPx) => (
                <button
                  key={presetPx}
                  type="button"
                  onClick={() => {
                    setEraserSize(presetPx);
                    setEraserSizeDraft(String(presetPx));
                    setTool('eraser');
                  }}
                  className={`min-h-[36px] rounded-md text-[10px] font-mono font-bold transition-colors ${
                    eraserSize === presetPx
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                  }`}
                >
                  {presetPx}px
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setEraserPressure((v) => !v)}
              className={`w-full min-h-[40px] px-2.5 rounded-lg border text-[10.5px] font-semibold flex items-center justify-between transition-colors ${
                eraserPressure
                  ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <span>Pen Pressure Sensitivity</span>
              <span className="font-mono font-bold">{eraserPressure ? 'ON' : 'OFF'}</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="eraser-filter-highlighter"
                aria-pressed={eraseHighlighterOnly}
                onClick={() => {
                  setEraseHighlighterOnly((v) => {
                    const next = !v;
                    if (next) setEraseTapeOnly(false);
                    return next;
                  });
                }}
                className={`min-h-[38px] px-2 rounded-lg border text-[10px] font-semibold transition-colors ${
                  eraseHighlighterOnly
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Highlighter Only
              </button>
              <button
                type="button"
                data-testid="eraser-filter-tape"
                aria-pressed={eraseTapeOnly}
                onClick={() => {
                  setEraseTapeOnly((v) => {
                    const next = !v;
                    if (next) setEraseHighlighterOnly(false);
                    return next;
                  });
                }}
                className={`min-h-[38px] px-2 rounded-lg border text-[10px] font-semibold transition-colors ${
                  eraseTapeOnly
                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Tape Only
              </button>
              <button
                type="button"
                data-testid="eraser-toggle-hold"
                aria-pressed={holdToErase}
                onClick={() => setHoldToErase((v) => !v)}
                className={`min-h-[38px] px-2 rounded-lg border text-[10px] font-semibold transition-colors ${
                  holdToErase
                    ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Hold to Erase
              </button>
              <button
                type="button"
                data-testid="eraser-toggle-scribble"
                aria-pressed={scribbleToErase}
                onClick={() => setScribbleToErase((v) => !v)}
                className={`min-h-[38px] px-2 rounded-lg border text-[10px] font-semibold transition-colors ${
                  scribbleToErase
                    ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Scribble to Erase
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              {(() => {
                const pageItems = pageMode === 'paged'
                  ? scene.elements.filter((el) => isOnActivePage(el))
                  : scene.elements;
                return !confirmClearAll ? (
                  <button
                    type="button"
                    disabled={pageItems.length === 0}
                    onClick={() => setConfirmClearAll(true)}
                    className="w-full min-h-[40px] rounded-lg border border-rose-200 dark:border-rose-800/70 bg-rose-50/80 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/60 disabled:opacity-40 text-rose-700 dark:text-rose-300 text-[11px] font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {pageMode === 'paged'
                        ? `Clear Whole Page (${pageItems.length})`
                        : `Clear Whole Page (${scene.elements.length})`}
                    </span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const remaining =
                          pageMode === 'paged'
                            ? scene.elements.filter((el) => !isOnActivePage(el))
                            : [];
                        commitElements(remaining);
                        setSelectedIds([]);
                        setCableSourceId(null);
                        setConfirmClearAll(false);
                        setOpenMenu(null);
                        showToast('Cleared page — tap Undo to restore');
                      }}
                      className="flex-1 min-h-[40px] rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold"
                    >
                      Confirm Clear ({pageItems.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="px-3 min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* Dropdown Panel: ALL-IN-ONE INSERT (Sticky + Colors, Resizable Card, Frame Collection, Live Note, Mind Map, Flowchart, Chart, Network) */}
        {openMenu === 'insert' && !effectiveReadOnly && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-76 max-w-[calc(100%-1rem)] max-h-[calc(100%-4.25rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-1.5 space-y-1.5">
            <div className="flex items-center justify-between px-2 pt-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Insert onto Canvas
              </span>
              <div className="flex items-center gap-1">
                {[
                  { bg: '#fef3c7', stroke: '#d97706', label: 'Yellow Sticky' },
                  { bg: '#d1fae5', stroke: '#059669', label: 'Green Sticky' },
                  { bg: '#dbeafe', stroke: '#2563eb', label: 'Blue Sticky' },
                  { bg: '#fce7f3', stroke: '#db2777', label: 'Pink Sticky' },
                ].map((c) => (
                  <button
                    key={c.bg}
                    type="button"
                    title={c.label}
                    onClick={() => handleInsertSticky(c.bg, c.stroke)}
                    style={{ backgroundColor: c.bg, borderColor: c.stroke }}
                    className="w-3.5 h-3.5 rounded-full border"
                  />
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => handleInsertSticky('#fef3c7', '#d97706')}
                className="p-2 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-950/60 border border-amber-200/70 dark:border-amber-800/50 text-left flex items-center gap-2"
              >
                <StickyNote className="w-4 h-4 text-amber-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Sticky Note
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">Color paper note</div>
                </div>
              </button>

              <button
                type="button"
                onClick={handleInsertCard}
                className="p-2 rounded-lg bg-violet-50/80 dark:bg-violet-950/30 hover:bg-violet-100/80 dark:hover:bg-violet-950/60 border border-violet-200/70 dark:border-violet-800/50 text-left flex items-center gap-2"
              >
                <LayoutGrid className="w-4 h-4 text-violet-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Miro Card
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">Resizable card box</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setOpenMenu('insert_note')}
                className="p-2 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/30 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/50 text-left flex items-center gap-2"
              >
                <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Live Note
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">Embed linked note</div>
                </div>
              </button>

              <button
                type="button"
                onClick={handleInsertFrame}
                className="p-2 rounded-lg bg-slate-100/80 dark:bg-slate-800/60 hover:bg-slate-200/70 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-left flex items-center gap-2"
              >
                <Frame className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Frame
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">Section container</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  const c = getViewportCenterWorld();
                  const els = createMindMapStarterElements(c.x - 240, c.y - 80);
                  commitElements([...sceneRef.current.elements, ...els]);
                  setSelectedIds([els[0].id]);
                  setTool('select');
                  setOpenMenu(null);
                  showToast('Inserted Mind Map — select a node to + Child');
                }}
                className="p-2 rounded-lg bg-indigo-50/80 dark:bg-indigo-950/30 hover:bg-indigo-100/80 dark:hover:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/50 text-left flex items-center gap-2"
              >
                <GitFork className="w-4 h-4 text-indigo-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Mind Map
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">Tree + branch nodes</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setOpenMenu('insert_mermaid')}
                className="p-2 rounded-lg bg-teal-50/80 dark:bg-teal-950/30 hover:bg-teal-100/80 dark:hover:bg-teal-950/60 border border-teal-200/70 dark:border-teal-800/50 text-left flex items-center gap-2"
              >
                <GitBranch className="w-4 h-4 text-teal-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Flowchart
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">Easy step builder</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setOpenMenu('insert_chart')}
                className="p-2 rounded-lg bg-sky-50/80 dark:bg-sky-950/30 hover:bg-sky-100/80 dark:hover:bg-sky-950/60 border border-sky-200/70 dark:border-sky-800/50 text-left flex items-center gap-2"
              >
                <PieChart className="w-4 h-4 text-sky-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Live Chart
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">Bar, Pie, Line, Radar</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setOpenMenu('insert_network')}
                className="min-h-[44px] p-2 rounded-lg bg-rose-50/80 dark:bg-rose-950/30 hover:bg-rose-100/80 dark:hover:bg-rose-950/60 border border-rose-200/70 dark:border-rose-800/50 text-left flex items-center gap-2"
              >
                <Shield className="w-4 h-4 text-rose-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Network Lab
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">NGFW, Router, VLAN</div>
                </div>
              </button>

              <button
                type="button"
                onClick={handleInsertTable}
                className="min-h-[44px] p-2 rounded-lg bg-indigo-50/80 dark:bg-indigo-950/30 hover:bg-indigo-100/80 dark:hover:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/50 text-left flex items-center gap-2"
              >
                <Table2 className="w-4 h-4 text-indigo-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Table Sheet
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">Formulas &amp; rows</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setOpenMenu('insert_sticker')}
                className="min-h-[44px] p-2 rounded-lg bg-pink-50/80 dark:bg-pink-950/30 hover:bg-pink-100/80 dark:hover:bg-pink-950/60 border border-pink-200/70 dark:border-pink-800/50 text-left flex items-center gap-2"
              >
                <Sticker className="w-4 h-4 text-pink-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Stickers
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">Study &amp; HI/EN stamps</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  fileInputRef.current?.click();
                }}
                className="min-h-[44px] p-2 rounded-lg bg-cyan-50/80 dark:bg-cyan-950/30 hover:bg-cyan-100/80 dark:hover:bg-cyan-950/60 border border-cyan-200/70 dark:border-cyan-800/50 text-left flex items-center gap-2"
              >
                <ImageIcon className="w-4 h-4 text-cyan-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Gallery Photo
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">Crop &amp; sync</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null);
                  cameraFileInputRef.current?.click();
                }}
                className="min-h-[44px] p-2 rounded-lg bg-teal-50/80 dark:bg-teal-950/30 hover:bg-teal-100/80 dark:hover:bg-teal-950/60 border border-teal-200/70 dark:border-teal-800/50 text-left flex items-center gap-2"
              >
                <Camera className="w-4 h-4 text-teal-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100">
                    Camera Scan
                  </div>
                  <div className="text-[9.5px] text-slate-500 truncate">Capture &amp; annotate</div>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Sub-Panel: INSERT VECTOR STICKERS */}
        {openMenu === 'insert_sticker' && !effectiveReadOnly && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-80 max-w-[calc(100%-1rem)] max-h-[calc(100%-4.25rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                <Sticker className="w-3.5 h-3.5 text-pink-600" />
                <span>Canvas Vector Stickers</span>
              </span>
              <button
                type="button"
                onClick={() => setOpenMenu('insert')}
                className="text-[11px] font-semibold text-indigo-600"
              >
                Back
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {CANVAS_STICKERS.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleInsertSticker(st.id)}
                  style={{ borderColor: st.accent, backgroundColor: st.bg }}
                  className="min-h-[44px] px-2.5 py-1.5 rounded-lg border text-left transition-transform hover:scale-[1.01] active:scale-[0.99]"
                >
                  <div className="text-[11px] font-bold truncate" style={{ color: st.accent }}>
                    {st.shortText || st.label}
                  </div>
                  <div className="text-[9.5px] font-semibold text-slate-600 truncate">
                    {st.category} · {st.label}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Sub-Panel: INSERT LIVE NOTE CARD */}
        {openMenu === 'insert_note' && !effectiveReadOnly && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-72 max-w-[calc(100%-1rem)] max-h-[calc(100%-4.25rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Embed Workspace Note
              </span>
              <button
                type="button"
                onClick={() => setOpenMenu('insert')}
                className="text-[11px] font-semibold text-indigo-600"
              >
                Back
              </button>
            </div>
            <input
              type="text"
              autoFocus
              value={noteSearch}
              onChange={(e) => setNoteSearch(e.target.value)}
              placeholder="Search notes to embed…"
              className="w-full h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none focus:border-emerald-500"
            />
            <div className="max-h-44 overflow-y-auto space-y-0.5">
              {filteredNotes.length === 0 ? (
                <p className="text-[11px] text-slate-400 p-1.5">No other workspace notes found</p>
              ) : (
                filteredNotes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleInsertLiveNote(n)}
                    className="w-full px-2 py-1.5 rounded-lg text-left text-xs hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-200 truncate flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">{n.title || 'Untitled Note'}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* Sub-Panel: EASY FLOWCHART BUILDER → CANVAS */}
        {openMenu === 'insert_mermaid' && !effectiveReadOnly && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-[26rem] max-w-[calc(100%-1rem)] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3 space-y-2.5 max-h-[calc(100%-4.25rem)] overflow-y-auto no-scrollbar">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5 text-teal-600" />
                <span>Easy Flowchart Builder</span>
              </span>
              <button
                type="button"
                onClick={() => setOpenMenu('insert')}
                className="text-[11px] font-semibold text-indigo-600 hover:underline"
              >
                Back
              </button>
            </div>
            <SimpleFlowchartBuilder
              compact
              value={mermaidDraft}
              onChange={(nextDsl) => setMermaidDraft(nextDsl)}
              actionButton={
                <button
                  type="button"
                  onClick={() => {
                    const c = getViewportCenterWorld();
                    const els = convertMermaidToExcaliElements(mermaidDraft);
                    if (els.length > 0) {
                      let minX = Infinity;
                      let minY = Infinity;
                      let maxX = -Infinity;
                      let maxY = -Infinity;
                      for (const el of els) {
                        minX = Math.min(minX, el.x);
                        minY = Math.min(minY, el.y);
                        maxX = Math.max(maxX, el.x + Math.max(0, el.width));
                        maxY = Math.max(maxY, el.y + Math.max(0, el.height));
                      }
                      const cx = (minX + maxX) / 2;
                      const cy = (minY + maxY) / 2;
                      const dx = Math.round(c.x - cx);
                      const dy = Math.round(c.y - cy);
                      for (const el of els) {
                        el.x += dx;
                        el.y += dy;
                        el.layerId = activeLayer;
                      }
                    }
                    commitElements([...sceneRef.current.elements, ...els]);
                    setOpenMenu(null);
                    setTool('select');
                    showToast('Placed flowchart — select any box to + Next Step');
                  }}
                  className="h-7 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shadow-2xs"
                >
                  Place on Canvas
                </button>
              }
            />
          </div>
        )}

        {/* Sub-Panel: INSERT LIVE CHART */}
        {openMenu === 'insert_chart' && !effectiveReadOnly && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-68 max-w-[calc(100%-1rem)] max-h-[calc(100%-4.25rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-sky-600" />
                <span>Pick Chart Type</span>
              </span>
              <button
                type="button"
                onClick={() => setOpenMenu('insert')}
                className="text-[11px] font-semibold text-indigo-600"
              >
                Back
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(['bar', 'pie', 'donut', 'line', 'area', 'radar'] as ExcaliChartKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleInsertChart(k)}
                  className="py-2 px-2 rounded-lg bg-sky-50/80 dark:bg-sky-950/30 hover:bg-sky-100 dark:hover:bg-sky-950/60 border border-sky-200/70 dark:border-sky-800/60 text-xs font-bold capitalize text-sky-800 dark:text-sky-200"
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Sub-Panel: CISCO PACKET TRACER & NETWORK DRAW LAB */}
        {openMenu === 'insert_network' && !effectiveReadOnly && (() => {
          const netNodes = scene.elements.filter((el) => el.type === 'network_node');
          const cidrStats = computeCidrInfo(cidrInput);
          const runPacketTrace = () => {
            const srcNode = netNodes.find((n) => n.id === netTraceSrcId) ?? netNodes[0];
            const dstNode = netNodes.find((n) => n.id === netTraceDstId) ?? netNodes[netNodes.length - 1];
            if (!srcNode || !dstNode) {
              setNetTraceOutput({
                ok: false,
                hops: [],
                summary: 'Place at least 2 network devices on the canvas first.',
              });
              return;
            }
            if (srcNode.id === dstNode.id) {
              setNetTraceOutput({
                ok: true,
                hops: [`${srcNode.text || srcNode.deviceKind} (${srcNode.ipAddress || 'local'})`],
                summary: `${netTraceProto} loopback 127.0.0.1 OK (0.1ms)`,
              });
              return;
            }
            const adj = new Map<string, Array<{ to: string; label: string }>>();
            for (const el of scene.elements) {
              if (!isConnectorOrPathType(el.type) || !el.startBindingId || !el.endBindingId) continue;
              if (el.linkStatus === 'down') continue;
              const cableLabel =
                el.cableKind && NETWORK_CABLE_META[el.cableKind]
                  ? NETWORK_CABLE_META[el.cableKind].short
                  : 'L2/L3';
              if (!adj.has(el.startBindingId)) adj.set(el.startBindingId, []);
              if (!adj.has(el.endBindingId)) adj.set(el.endBindingId, []);
              adj.get(el.startBindingId)!.push({ to: el.endBindingId, label: cableLabel });
              adj.get(el.endBindingId)!.push({ to: el.startBindingId, label: cableLabel });
            }
            const visited = new Set<string>([srcNode.id]);
            const queue: Array<{ id: string; path: string[] }> = [
              { id: srcNode.id, path: [srcNode.text || NETWORK_DEVICE_META[srcNode.deviceKind ?? 'router'].short] },
            ];
            let foundPath: string[] | null = null;
            while (queue.length > 0) {
              const cur = queue.shift()!;
              if (cur.id === dstNode.id) {
                foundPath = cur.path;
                break;
              }
              for (const edge of adj.get(cur.id) ?? []) {
                if (!visited.has(edge.to)) {
                  visited.add(edge.to);
                  const nextNode = netNodes.find((n) => n.id === edge.to);
                  const nodeName = nextNode
                    ? `${nextNode.text || NETWORK_DEVICE_META[nextNode.deviceKind ?? 'router'].short}${nextNode.ipAddress ? ` (${nextNode.ipAddress})` : ''}`
                    : edge.to;
                  queue.push({ id: edge.to, path: [...cur.path, `--[${edge.label}]--> ${nodeName}`] });
                }
              }
            }
            if (foundPath) {
              const hopsCount = foundPath.length - 1;
              setNetTraceOutput({
                ok: true,
                hops: foundPath,
                summary: `${netTraceProto} 200 OK · ${hopsCount} hop${hopsCount === 1 ? '' : 's'} · RTT ${(hopsCount * 2.4).toFixed(1)}ms`,
              });
            } else {
              setNetTraceOutput({
                ok: false,
                hops: [srcNode.text || 'Source', '✗ No UP cable path to target (check DOWN links)'],
                summary: `${netTraceProto} Request timed out (100% packet loss)`,
              });
            }
          };

          return (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-84 max-w-[calc(100%-1rem)] max-h-[calc(100%-4.25rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-rose-600" />
                  <span>Packet Tracer &amp; Network Lab</span>
                </span>
                <button
                  type="button"
                  onClick={() => setOpenMenu('insert')}
                  className="text-[11px] font-semibold text-indigo-600"
                >
                  Back
                </button>
              </div>

              {/* 3 Tabs: Devices | Cables | Ping & CIDR */}
              <div className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
                {(
                  [
                    { id: 'devices', label: 'Devices' },
                    { id: 'cables', label: 'Cables' },
                    { id: 'tools', label: 'Ping & CIDR' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setNetworkTab(t.id)}
                    className={`h-6 rounded-md text-[10.5px] font-bold transition-colors ${
                      networkTab === t.id
                        ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {networkTab === 'devices' && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const c = getViewportCenterWorld();
                        const els = createNetworkLabStarterElements(c.x - 320, c.y - 100);
                        commitElements([...sceneRef.current.elements, ...els]);
                        setTool('select');
                        setOpenMenu(null);
                        window.requestAnimationFrame(() => handleFitToContent());
                        showToast('Inserted Full Cisco Topology');
                      }}
                      className="py-1.5 px-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-semibold text-center"
                    >
                      + Full Topology
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const c = getViewportCenterWorld();
                        const zoneEl: ExcaliElement = {
                          id: makeExcaliId(),
                          type: 'frame',
                          x: c.x - 210,
                          y: c.y - 125,
                          width: 420,
                          height: 250,
                          strokeColor: '#e11d48',
                          backgroundColor: 'transparent',
                          fillStyle: 'solid',
                          strokeWidth: 1.5,
                          strokeStyle: 'dashed',
                          roughness: 0,
                          opacity: 100,
                          roundness: 'round',
                          seed: makeSeed(),
                          text: 'Security Zone · DMZ / VLAN',
                          fontSize: 13,
                          fontFamily: 'mono',
                          textAlign: 'left',
                          layerId: 1,
                        };
                        commitElements([...sceneRef.current.elements, zoneEl]);
                        setSelectedIds([zoneEl.id]);
                        setTool('select');
                        setOpenMenu(null);
                        showToast('Added Security Zone Frame');
                      }}
                      className="py-1.5 px-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-[10.5px] font-semibold text-center"
                    >
                      + Security Zone
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {(Object.keys(NETWORK_DEVICE_META) as ExcaliNetworkDeviceKind[]).map((dk) => {
                      const m = NETWORK_DEVICE_META[dk];
                      return (
                        <button
                          key={dk}
                          type="button"
                          onClick={() => handleInsertNetworkDevice(dk)}
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left flex items-center gap-1.5"
                        >
                          <span
                            className="px-1 py-0.5 rounded text-[9px] font-mono font-bold shrink-0"
                            style={{ backgroundColor: m.bg, color: m.stroke }}
                          >
                            {m.short}
                          </span>
                          <span className="text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 truncate">
                            {m.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {networkTab === 'cables' && (
                <div className="space-y-1">
                  <p className="text-[10px] text-slate-500 px-0.5">
                    Pick a Packet Tracer cable, then tap Source → Target devices on canvas:
                  </p>
                  {(Object.keys(NETWORK_CABLE_META) as ExcaliCableKind[]).map((ck) => {
                    const meta = NETWORK_CABLE_META[ck];
                    const isPicked = tool === 'net_cable' && activeCableKind === ck;
                    return (
                      <button
                        key={ck}
                        type="button"
                        onClick={() => {
                          setActiveCableKind(ck);
                          setCableSourceId(null);
                          setTool('net_cable');
                          setOpenMenu(null);
                          showToast(`${meta.label}: Tap source device, then target device`);
                        }}
                        className={`w-full px-2 py-1.5 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors ${
                          isPicked
                            ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-6 h-0.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: meta.strokeStyle === 'solid' ? meta.color : 'transparent',
                              borderTop:
                                meta.strokeStyle === 'dashed'
                                  ? `2px dashed ${meta.color}`
                                  : meta.strokeStyle === 'dotted'
                                    ? `2px dotted ${meta.color}`
                                    : undefined,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                              {meta.label}
                            </div>
                            <div className="text-[9.5px] font-mono text-slate-500 truncate">
                              {meta.short} · {meta.fromPort} ↔ {meta.toPort}
                            </div>
                          </div>
                        </div>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[9px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                          {meta.speed}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {networkTab === 'tools' && (
                <div className="space-y-2.5 text-[11px]">
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200 text-[10.5px]">
                      <Activity className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Ping &amp; Path Trace Simulator</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <select
                        value={netTraceSrcId || netNodes[0]?.id || ''}
                        onChange={(e) => setNetTraceSrcId(e.target.value)}
                        className="h-6.5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10.5px]"
                      >
                        {netNodes.length === 0 && <option value="">No devices</option>}
                        {netNodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.text || n.deviceKind}
                          </option>
                        ))}
                      </select>
                      <select
                        value={netTraceDstId || netNodes[netNodes.length - 1]?.id || ''}
                        onChange={(e) => setNetTraceDstId(e.target.value)}
                        className="h-6.5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10.5px]"
                      >
                        {netNodes.length === 0 && <option value="">No devices</option>}
                        {netNodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.text || n.deviceKind}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-1">
                      <select
                        value={netTraceProto}
                        onChange={(e) =>
                          setNetTraceProto(e.target.value as 'HTTPS' | 'ICMP' | 'SSH' | 'DNS')
                        }
                        className="h-6.5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[10.5px]"
                      >
                        <option value="HTTPS">HTTPS</option>
                        <option value="ICMP">ICMP</option>
                        <option value="SSH">SSH</option>
                        <option value="DNS">DNS</option>
                      </select>
                      <button
                        type="button"
                        onClick={runPacketTrace}
                        className="flex-1 h-6.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold inline-flex items-center justify-center gap-1"
                      >
                        <Play className="w-3 h-3" />
                        <span>Run Trace</span>
                      </button>
                    </div>
                    {netTraceOutput && (
                      <div
                        className={`p-1.5 rounded border text-[10px] font-mono space-y-0.5 ${
                          netTraceOutput.ok
                            ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                            : 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                        }`}
                      >
                        <div className="font-bold">{netTraceOutput.summary}</div>
                        {netTraceOutput.hops.map((h, i) => (
                          <div key={i} className="truncate opacity-90">
                            {h}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200 text-[10.5px]">
                      <Calculator className="w-3.5 h-3.5 text-indigo-600" />
                      <span>CIDR Subnet Calculator</span>
                    </div>
                    <input
                      type="text"
                      value={cidrInput}
                      onChange={(e) => setCidrInput(e.target.value)}
                      placeholder="10.10.0.0/24"
                      className="w-full h-6.5 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[10.5px]"
                    />
                    {cidrStats.valid ? (
                      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9.5px] font-mono text-slate-600 dark:text-slate-300">
                        <span>Net: {cidrStats.network}</span>
                        <span>Mask: {cidrStats.netmask}</span>
                        <span>Bcast: {cidrStats.broadcast}</span>
                        <span>Hosts: {cidrStats.usableCount}</span>
                        <span className="col-span-2 truncate">
                          Range: {cidrStats.firstUsable} – {cidrStats.lastUsable}
                        </span>
                      </div>
                    ) : (
                      <div className="text-[10px] text-rose-500 font-mono">
                        Enter IPv4 CIDR (e.g. 192.168.10.0/24)
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Photoshop-Style Separate COLOR TOOLS Dropdown */}
        {openMenu === 'color' && !effectiveReadOnly && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-80 max-w-[calc(100%-0.75rem)] max-h-[calc(100%-4.5rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-2xl p-3 space-y-2.5 text-[11px]">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2">
                <PhotoshopColorToolIcon
                  strokeColor={activeStroke}
                  bgColor={activeBg}
                  className="w-5 h-5"
                />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Color &amp; Fill Bucket
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                className="p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 2-Box Color Target (1. Stroke / 2. Background) + Eyedropper, Bucket & Modern Custom Picker */}
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 space-y-2">
              <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-stretch">
                {/* Box 1: Stroke */}
                <button
                  type="button"
                  onClick={() => setActiveColorTarget('stroke')}
                  className={`p-1.5 rounded-lg border text-left flex items-center gap-1.5 m3-spring ${
                    activeColorTarget === 'stroke'
                      ? 'border-indigo-600 bg-indigo-50/90 dark:bg-indigo-950/60 ring-2 ring-indigo-500/25 shadow-2xs'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span
                    className="w-5.5 h-5.5 rounded-md border border-slate-300 dark:border-slate-600 shadow-2xs shrink-0 flex items-center justify-center"
                    style={{ backgroundColor: activeStroke }}
                  >
                    <span className="w-2 h-2 rounded-xs border border-white/80" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-[10px] font-bold leading-tight truncate ${
                        activeColorTarget === 'stroke'
                          ? 'text-indigo-700 dark:text-indigo-300'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      1. Stroke
                    </div>
                    <div className="text-[9px] font-mono text-slate-500 dark:text-slate-400 truncate uppercase">
                      {activeStroke}
                    </div>
                  </div>
                </button>

                {/* Box 2: Background / Fill */}
                <button
                  type="button"
                  onClick={() => setActiveColorTarget('fill')}
                  className={`p-1.5 rounded-lg border text-left flex items-center gap-1.5 m3-spring ${
                    activeColorTarget === 'fill'
                      ? 'border-indigo-600 bg-indigo-50/90 dark:bg-indigo-950/60 ring-2 ring-indigo-500/25 shadow-2xs'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span
                    className="w-5.5 h-5.5 rounded-md border border-slate-300 dark:border-slate-600 shadow-2xs shrink-0"
                    style={{
                      backgroundColor: activeBg === 'transparent' ? undefined : activeBg,
                      backgroundImage:
                        activeBg === 'transparent'
                          ? 'linear-gradient(45deg, #cbd5e1 25%, transparent 25%, transparent 75%, #cbd5e1 75%, #cbd5e1)'
                          : undefined,
                      backgroundSize: activeBg === 'transparent' ? '6px 6px' : undefined,
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-[10px] font-bold leading-tight truncate ${
                        activeColorTarget === 'fill'
                          ? 'text-indigo-700 dark:text-indigo-300'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      2. Background
                    </div>
                    <div className="text-[9px] font-mono text-slate-500 dark:text-slate-400 truncate uppercase">
                      {activeBg === 'transparent' ? 'No Fill' : activeBg}
                    </div>
                  </div>
                </button>

                {/* Swap Stroke <-> Background */}
                <button
                  type="button"
                  onClick={() => {
                    const prevStroke = activeStroke;
                    const prevBg = activeBg === 'transparent' ? '#ffffff' : activeBg;
                    updateSelectedProps({ strokeColor: prevBg, backgroundColor: prevStroke });
                    showToast('Swapped Stroke & Background');
                  }}
                  title="Swap Stroke & Background"
                  className="px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
                >
                  <MoveHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTool('eyedropper');
                    setOpenMenu(null);
                  }}
                  className={`h-8 px-1.5 rounded-lg border text-[10px] font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    tool === 'eyedropper'
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                  }`}
                >
                  <Pipette className="w-3.5 h-3.5" />
                  <span>Eyedropper</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTool('bucket');
                    setOpenMenu(null);
                  }}
                  className={`h-8 px-1.5 rounded-lg border text-[10px] font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    tool === 'bucket'
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
                  }`}
                >
                  <PaintBucket className="w-3.5 h-3.5" />
                  <span>Bucket Fill</span>
                </button>
                <CustomColorCodeButton
                  value={activeColorTarget === 'stroke' ? activeStroke : activeBg}
                  label={
                    activeColorTarget === 'stroke'
                      ? 'Custom Stroke Color'
                      : 'Custom Background Color'
                  }
                  onChange={(hex) => {
                    if (activeColorTarget === 'stroke') {
                      updateSelectedProps({ strokeColor: hex });
                    } else {
                      updateSelectedProps({
                        backgroundColor: hex,
                        ...(activeBg === 'transparent' ? { fillStyle: 'solid' } : {}),
                      });
                    }
                  }}
                  renderTrigger={({ toggle }) => (
                    <button
                      type="button"
                      onClick={toggle}
                      title="Open Modern Custom Color Picker & Code Input"
                      className="w-full h-8 px-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-[10px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Palette className="w-3.5 h-3.5 text-fuchsia-600" />
                      <span>Custom</span>
                    </button>
                  )}
                />
              </div>
            </div>

            {/* Combined Color Options (Applies to selected Stroke or Background box) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Color Palette →{' '}
                  <span className="text-indigo-600 dark:text-indigo-400">
                    {activeColorTarget === 'stroke' ? 'Stroke' : 'Background'}
                  </span>
                </span>
                <CustomColorCodeButton
                  size="sm"
                  value={activeColorTarget === 'stroke' ? activeStroke : activeBg}
                  label={
                    activeColorTarget === 'stroke'
                      ? 'Stroke Color Code'
                      : 'Background Color Code'
                  }
                  title="Enter custom color code (#HEX / RGB)"
                  onChange={(hex) => {
                    if (activeColorTarget === 'stroke') {
                      updateSelectedProps({ strokeColor: hex });
                    } else {
                      updateSelectedProps({
                        backgroundColor: hex,
                        ...(activeBg === 'transparent' ? { fillStyle: 'solid' } : {}),
                      });
                    }
                  }}
                />
              </div>
              <div className="grid grid-cols-8 gap-1.5">
                {EXCALI_COMBINED_COLORS.map((hex) => {
                  const targetVal = activeColorTarget === 'stroke' ? activeStroke : activeBg;
                  const isActive = targetVal === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      aria-label={hex === 'transparent' ? 'No Fill (Background)' : `Color ${hex}`}
                      title={hex === 'transparent' ? 'No Fill (Background)' : hex}
                      onClick={() => {
                        if (hex === 'transparent') {
                          setActiveColorTarget('fill');
                          updateSelectedProps({ backgroundColor: 'transparent' });
                        } else if (activeColorTarget === 'stroke') {
                          updateSelectedProps({ strokeColor: hex });
                        } else {
                          updateSelectedProps({
                            backgroundColor: hex,
                            ...(activeBg === 'transparent' ? { fillStyle: 'solid' } : {}),
                          });
                        }
                      }}
                      style={{
                        backgroundColor: hex === 'transparent' ? undefined : hex,
                        backgroundImage:
                          hex === 'transparent'
                            ? 'linear-gradient(45deg, #cbd5e1 25%, transparent 25%, transparent 75%, #cbd5e1 75%, #cbd5e1)'
                            : undefined,
                        backgroundSize: hex === 'transparent' ? '6px 6px' : undefined,
                      }}
                      className={`w-full aspect-square rounded-md border transition-transform hover:scale-105 ${
                        isActive
                          ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900'
                          : 'border-slate-300/80 dark:border-slate-600'
                      }`}
                    />
                  );
                })}
                <CustomColorCodeButton
                  size="sm"
                  className="!w-full !h-full aspect-square"
                  value={activeColorTarget === 'stroke' ? activeStroke : activeBg}
                  label={
                    activeColorTarget === 'stroke'
                      ? 'Stroke Color Code'
                      : 'Background Color Code'
                  }
                  title="Custom color picker & code"
                  onChange={(hex) => {
                    if (activeColorTarget === 'stroke') {
                      updateSelectedProps({ strokeColor: hex });
                    } else {
                      updateSelectedProps({
                        backgroundColor: hex,
                        ...(activeBg === 'transparent' ? { fillStyle: 'solid' } : {}),
                      });
                    }
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Broad Popover: STYLE, PAPER & CONTEXTUAL INSPECTOR */}
        {openMenu === 'style' && !effectiveReadOnly && (
          <div className="absolute top-16 right-1.5 sm:right-2.5 z-30 w-[348px] sm:w-[372px] max-w-[calc(100%-0.75rem)] max-h-[calc(100%-4.5rem)] overflow-y-auto no-scrollbar rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-2xl p-3 space-y-2.5 text-[11px]">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-1.5">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                {primarySelected
                  ? primarySelected.type === 'chart'
                    ? 'Chart Editor & Style'
                    : primarySelected.type === 'card'
                      ? 'Miro Card Editor & Style'
                      : primarySelected.type === 'network_node'
                        ? 'Network Device Inspector'
                        : primarySelected.type === 'mindmap_node'
                          ? 'Mind Map Node Inspector'
                          : 'Selected Item Inspector'
                  : 'Canvas & Brush Properties'}
              </span>
              <button
                type="button"
                onClick={() => setOpenMenu(null)}
                className="p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Contextual Resizable Miro Card Editor */}
            {primarySelected?.type === 'card' && (
              <div className="p-2.5 rounded-lg bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-800/60 space-y-2">
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300 mb-0.5">
                    Card Title
                  </label>
                  <input
                    type="text"
                    value={primarySelected.text || ''}
                    onChange={(e) => updateSelectedProps({ text: e.target.value })}
                    placeholder="Card Title"
                    className="w-full h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300 mb-0.5">
                    Card Body Notes
                  </label>
                  <textarea
                    rows={3}
                    value={primarySelected.cardBody || ''}
                    onChange={(e) => updateSelectedProps({ cardBody: e.target.value })}
                    placeholder="Card body notes…"
                    className="w-full p-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] outline-none resize-none"
                  />
                </div>
              </div>
            )}

            {/* Contextual Chart Data & Type Editor */}
            {primarySelected?.type === 'chart' && (
              <div className="p-2.5 rounded-lg bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/60 space-y-2">
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300 mb-0.5">
                    Chart Title
                  </label>
                  <input
                    type="text"
                    value={primarySelected.text || ''}
                    onChange={(e) => updateSelectedProps({ text: e.target.value })}
                    placeholder="Chart Title"
                    className="w-full h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold outline-none"
                  />
                </div>
                <div>
                  <div className="text-[9.5px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300 mb-1">
                    Chart Type
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['bar', 'pie', 'donut', 'line', 'area', 'radar'] as ExcaliChartKind[]).map(
                      (ck) => (
                        <button
                          key={ck}
                          type="button"
                          onClick={() => updateSelectedProps({ chartKind: ck })}
                          className={`h-6 rounded-md text-[10px] font-bold capitalize ${
                            (primarySelected.chartKind ?? 'bar') === ck
                              ? 'bg-sky-600 text-white'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {ck}
                        </button>
                      )
                    )}
                  </div>
                </div>
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {(primarySelected.chartData ?? DEFAULT_CHART_DATA).map((row, idx, arr) => (
                    <div key={idx} className="flex items-center gap-1">
                      <input
                        type="text"
                        value={row.label}
                        onChange={(e) => {
                          const next = arr.map((r, i) =>
                            i === idx ? { ...r, label: e.target.value } : r
                          );
                          updateSelectedProps({ chartData: next });
                        }}
                        className="flex-1 min-w-0 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                      />
                      <input
                        type="number"
                        value={row.value}
                        onChange={(e) => {
                          const next = arr.map((r, i) =>
                            i === idx ? { ...r, value: Number(e.target.value) || 0 } : r
                          );
                          updateSelectedProps({ chartData: next });
                        }}
                        className="w-16 h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono"
                      />
                      {arr.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedProps({
                              chartData: arr.filter((_, i) => i !== idx),
                            })
                          }
                          className="w-5 h-6 text-rose-500 flex items-center justify-center"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const cur = primarySelected.chartData ?? DEFAULT_CHART_DATA;
                    const colors = ['#4f46e5', '#059669', '#f59e0b', '#e11d48', '#0284c7', '#7c3aed'];
                    updateSelectedProps({
                      chartData: [
                        ...cur,
                        {
                          label: `Item ${cur.length + 1}`,
                          value: 30,
                          color: colors[cur.length % colors.length],
                        },
                      ],
                    });
                  }}
                  className="w-full h-6.5 rounded-md bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-800 text-[10.5px] font-semibold text-sky-700 dark:text-sky-300"
                >
                  + Add Data Row
                </button>
              </div>
            )}

            {/* Contextual Packet Tracer Network Device Editor */}
            {primarySelected?.type === 'network_node' && (
              <div className="p-2.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/60 space-y-2">
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 mb-0.5">
                    Device Name / Hostname
                  </label>
                  <input
                    type="text"
                    value={primarySelected.text || ''}
                    onChange={(e) => updateSelectedProps({ text: e.target.value })}
                    placeholder="Core-Router-1"
                    className="w-full h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[9.5px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 mb-0.5">
                    Device Type / Role
                  </label>
                  <select
                    value={primarySelected.deviceKind ?? 'router'}
                    onChange={(e) => {
                      const dk = e.target.value as ExcaliNetworkDeviceKind;
                      const meta = NETWORK_DEVICE_META[dk];
                      updateSelectedProps({
                        deviceKind: dk,
                        strokeColor: meta.stroke,
                        backgroundColor: meta.bg,
                      });
                    }}
                    className="w-full h-7 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                  >
                    {(Object.keys(NETWORK_DEVICE_META) as ExcaliNetworkDeviceKind[]).map((dk) => (
                      <option key={dk} value={dk}>
                        {NETWORK_DEVICE_META[dk].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="block text-[9.5px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 mb-0.5">
                      IP / Subnet
                    </label>
                    <input
                      type="text"
                      value={primarySelected.ipAddress || ''}
                      onChange={(e) => updateSelectedProps({ ipAddress: e.target.value })}
                      placeholder="10.0.1.1/24"
                      className="w-full h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[10.5px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[9.5px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 mb-0.5">
                      Gateway IP
                    </label>
                    <input
                      type="text"
                      value={primarySelected.netGateway || ''}
                      onChange={(e) => updateSelectedProps({ netGateway: e.target.value })}
                      placeholder="10.0.1.254"
                      className="w-full h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[10.5px]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="block text-[9.5px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 mb-0.5">
                      VLAN / ACL
                    </label>
                    <input
                      type="text"
                      value={primarySelected.vlanTag || ''}
                      onChange={(e) => updateSelectedProps({ vlanTag: e.target.value })}
                      placeholder="VLAN 10"
                      className="w-full h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10.5px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[9.5px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 mb-0.5">
                      Interfaces / Ports
                    </label>
                    <input
                      type="text"
                      value={primarySelected.netPorts || ''}
                      onChange={(e) => updateSelectedProps({ netPorts: e.target.value })}
                      placeholder="Gi0/0-1"
                      className="w-full h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[10.5px]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Contextual Packet Tracer Cable / Link Inspector */}
            {primarySelected && isConnectorOrPathType(primarySelected.type) && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                    <Cable className="w-3 h-3 text-rose-500" />
                    <span>Packet Tracer Link</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedProps({
                        linkStatus: primarySelected.linkStatus === 'down' ? 'up' : 'down',
                      })
                    }
                    className={`px-2 h-5 rounded text-[9.5px] font-bold ${
                      primarySelected.linkStatus === 'down'
                        ? 'bg-rose-600 text-white'
                        : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {primarySelected.linkStatus === 'down' ? 'LINK DOWN' : 'LINK UP'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={primarySelected.cableKind ?? ''}
                    onChange={(e) => {
                      const val = e.target.value as ExcaliCableKind | '';
                      if (!val) {
                        updateSelectedProps({ cableKind: undefined });
                      } else {
                        const cm = NETWORK_CABLE_META[val];
                        updateSelectedProps({
                          cableKind: val,
                          strokeColor: cm.color,
                          strokeStyle: cm.strokeStyle,
                          linkSpeed: primarySelected.linkSpeed || cm.speed,
                          linkStatus: primarySelected.linkStatus ?? 'up',
                        });
                      }
                    }}
                    className="h-6.5 px-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10px] font-semibold"
                  >
                    <option value="">Standard Line</option>
                    {(Object.keys(NETWORK_CABLE_META) as ExcaliCableKind[]).map((ck) => (
                      <option key={ck} value={ck}>
                        {NETWORK_CABLE_META[ck].label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={primarySelected.linkSpeed || ''}
                    onChange={(e) => updateSelectedProps({ linkSpeed: e.target.value })}
                    placeholder="Speed (1G / 10G)"
                    className="h-6.5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[10px]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={primarySelected.fromPort || ''}
                    onChange={(e) => updateSelectedProps({ fromPort: e.target.value })}
                    placeholder="From Port (Gi0/0)"
                    className="h-6.5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[10px]"
                  />
                  <input
                    type="text"
                    value={primarySelected.toPort || ''}
                    onChange={(e) => updateSelectedProps({ toPort: e.target.value })}
                    placeholder="To Port (Gi0/1)"
                    className="h-6.5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[10px]"
                  />
                </div>
              </div>
            )}

            {/* Contextual Mind Map quick buttons */}
            {primarySelected?.type === 'mindmap_node' && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => addMindMapBranch('child')}
                  className="h-7 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold"
                >
                  + Child Branch
                </button>
                <button
                  type="button"
                  onClick={() => addMindMapBranch('sibling')}
                  className="h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold"
                >
                  + Sibling
                </button>
              </div>
            )}

            {/* 2-Box Color Selector (1. Stroke / 2. Background) + Combined Color Palette */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-stretch">
                <button
                  type="button"
                  onClick={() => setActiveColorTarget('stroke')}
                  className={`px-2 py-1 rounded-lg border text-left flex items-center gap-1.5 m3-spring ${
                    activeColorTarget === 'stroke'
                      ? 'border-indigo-600 bg-indigo-50/90 dark:bg-indigo-950/60 ring-1 ring-indigo-500/30'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 hover:bg-slate-100/80'
                  }`}
                >
                  <span
                    className="w-4.5 h-4.5 rounded border border-slate-300 dark:border-slate-600 shrink-0"
                    style={{ backgroundColor: activeStroke }}
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-[9.5px] font-bold leading-tight ${
                        activeColorTarget === 'stroke'
                          ? 'text-indigo-700 dark:text-indigo-300'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      1. Stroke
                    </div>
                    <div className="text-[8.5px] font-mono text-slate-400 truncate uppercase">
                      {activeStroke}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveColorTarget('fill')}
                  className={`px-2 py-1 rounded-lg border text-left flex items-center gap-1.5 m3-spring ${
                    activeColorTarget === 'fill'
                      ? 'border-indigo-600 bg-indigo-50/90 dark:bg-indigo-950/60 ring-1 ring-indigo-500/30'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 hover:bg-slate-100/80'
                  }`}
                >
                  <span
                    className="w-4.5 h-4.5 rounded border border-slate-300 dark:border-slate-600 shrink-0"
                    style={{
                      backgroundColor: activeBg === 'transparent' ? undefined : activeBg,
                      backgroundImage:
                        activeBg === 'transparent'
                          ? 'linear-gradient(45deg, #cbd5e1 25%, transparent 25%, transparent 75%, #cbd5e1 75%, #cbd5e1)'
                          : undefined,
                      backgroundSize: activeBg === 'transparent' ? '6px 6px' : undefined,
                    }}
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-[9.5px] font-bold leading-tight ${
                        activeColorTarget === 'fill'
                          ? 'text-indigo-700 dark:text-indigo-300'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      2. Background
                    </div>
                    <div className="text-[8.5px] font-mono text-slate-400 truncate uppercase">
                      {activeBg === 'transparent' ? 'None' : activeBg}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const prevStroke = activeStroke;
                    const prevBg = activeBg === 'transparent' ? '#ffffff' : activeBg;
                    updateSelectedProps({ strokeColor: prevBg, backgroundColor: prevStroke });
                    showToast('Swapped Stroke & Background');
                  }}
                  title="Swap Stroke & Background"
                  className="px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 flex items-center justify-center shrink-0"
                >
                  <MoveHorizontal className="w-3 h-3" />
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                  Color Options →{' '}
                  <span className="text-indigo-600 dark:text-indigo-400">
                    {activeColorTarget === 'stroke' ? 'Stroke' : 'Background'}
                  </span>
                </span>
                <CustomColorCodeButton
                  size="sm"
                  value={activeColorTarget === 'stroke' ? activeStroke : activeBg}
                  label={
                    activeColorTarget === 'stroke'
                      ? 'Stroke Color Code'
                      : 'Background Color Code'
                  }
                  title="Custom color picker & code"
                  onChange={(hex) => {
                    if (activeColorTarget === 'stroke') {
                      updateSelectedProps({ strokeColor: hex });
                    } else {
                      updateSelectedProps({
                        backgroundColor: hex,
                        ...(activeBg === 'transparent' ? { fillStyle: 'solid' } : {}),
                      });
                    }
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {EXCALI_COMBINED_COLORS.map((hex) => {
                  const targetVal = activeColorTarget === 'stroke' ? activeStroke : activeBg;
                  const isActive = targetVal === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      title={hex === 'transparent' ? 'No Fill (Background)' : hex}
                      onClick={() => {
                        if (hex === 'transparent') {
                          setActiveColorTarget('fill');
                          updateSelectedProps({ backgroundColor: 'transparent' });
                        } else if (activeColorTarget === 'stroke') {
                          updateSelectedProps({ strokeColor: hex });
                        } else {
                          updateSelectedProps({
                            backgroundColor: hex,
                            ...(activeBg === 'transparent' ? { fillStyle: 'solid' } : {}),
                          });
                        }
                      }}
                      style={{
                        backgroundColor: hex === 'transparent' ? undefined : hex,
                        backgroundImage:
                          hex === 'transparent'
                            ? 'linear-gradient(45deg, #cbd5e1 25%, transparent 25%, transparent 75%, #cbd5e1 75%, #cbd5e1)'
                            : undefined,
                        backgroundSize: hex === 'transparent' ? '6px 6px' : undefined,
                      }}
                      className={`w-5 h-5 rounded-md border ${
                        isActive
                          ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900'
                          : 'border-slate-300/80 dark:border-slate-600'
                      }`}
                    />
                  );
                })}
                <CustomColorCodeButton
                  size="sm"
                  value={activeColorTarget === 'stroke' ? activeStroke : activeBg}
                  label={
                    activeColorTarget === 'stroke'
                      ? 'Stroke Color Code'
                      : 'Background Color Code'
                  }
                  title="Custom color picker & code"
                  onChange={(hex) => {
                    if (activeColorTarget === 'stroke') {
                      updateSelectedProps({ strokeColor: hex });
                    } else {
                      updateSelectedProps({
                        backgroundColor: hex,
                        ...(activeBg === 'transparent' ? { fillStyle: 'solid' } : {}),
                      });
                    }
                  }}
                />
              </div>
            </div>

            {/* Fill Pattern & Sketch Style */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Fill Pattern
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['hachure', 'cross-hatch', 'solid'] as ExcaliFillStyle[]).map((fs) => (
                    <button
                      key={fs}
                      type="button"
                      onClick={() => updateSelectedProps({ fillStyle: fs })}
                      className={`h-6.5 rounded-md text-[9.5px] font-semibold ${
                        activeFillStyle === fs
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {fs === 'cross-hatch' ? 'Cross' : fs === 'hachure' ? 'Hatch' : 'Solid'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Sketch Style
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { v: 0 as const, label: 'Crisp' },
                    { v: 1 as const, label: 'Art' },
                    { v: 2 as const, label: 'Wild' },
                  ].map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => updateSelectedProps({ roughness: opt.v })}
                      className={`h-6.5 rounded-md text-[9.5px] font-semibold ${
                        activeRoughness === opt.v
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Stroke Width PX Slider & Direct Numeric Input */}
            <div>
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Stroke Width (PX)
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={1}
                  max={64}
                  step={1}
                  value={Math.round(Math.min(64, Math.max(1, activeStrokeWidth)))}
                  onChange={(e) => {
                    const v = Math.round(Number(e.target.value));
                    setStrokeWidthDraft(String(v));
                    updateSelectedProps({ strokeWidth: v });
                  }}
                  aria-label="Stroke width in pixels"
                  className="flex-1 min-w-0 accent-indigo-600 h-1.5"
                />
                <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 h-6.5 shrink-0">
                  <input
                    type="number"
                    min={0.5}
                    max={64}
                    step="any"
                    value={strokeWidthDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setStrokeWidthDraft(raw);
                      const n = parseFloat(raw);
                      if (Number.isFinite(n) && n >= 0.5 && n <= 64) {
                        updateSelectedProps({ strokeWidth: Number(n.toFixed(2)) });
                      }
                    }}
                    onBlur={() => {
                      const n = parseFloat(strokeWidthDraft);
                      const clamped = Number.isFinite(n)
                        ? Math.min(64, Math.max(0.5, Number(n.toFixed(2))))
                        : activeStrokeWidth;
                      setStrokeWidthDraft(String(clamped));
                      updateSelectedProps({ strokeWidth: clamped });
                    }}
                    aria-label="Stroke width px"
                    className="w-11 bg-transparent text-[11px] font-mono font-bold text-slate-800 dark:text-slate-100 outline-none text-right"
                  />
                  <span className="text-[9.5px] font-mono text-slate-400 ml-0.5">px</span>
                </div>
              </div>
            </div>

            {/* Line Style & Font Style */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Line Style
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['solid', 'dashed', 'dotted'] as ExcaliStrokeStyle[]).map((ss) => (
                    <button
                      key={ss}
                      type="button"
                      onClick={() => updateSelectedProps({ strokeStyle: ss })}
                      className={`h-6.5 rounded-md text-[10px] font-mono font-bold ${
                        activeStrokeStyle === ss
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {ss === 'solid' ? '—' : ss === 'dashed' ? '--' : '··'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Font Style
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'hand', label: 'Hand' },
                      { id: 'sans', label: 'Sans' },
                      { id: 'mono', label: 'Mono' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => updateSelectedProps({ fontFamily: f.id })}
                      className={`h-6.5 rounded-md text-[9.5px] font-semibold ${
                        activeFontFamily === f.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Text Size & Alignment (English & Hindi Devanagari) */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                    Text Size
                  </span>
                  <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300">
                    {activeFontSize}px
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {[12, 16, 22, 30].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => updateSelectedProps({ fontSize: sz })}
                      className={`flex-1 h-6.5 rounded-md text-[9.5px] font-mono font-bold ${
                        activeFontSize === sz
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Text Align
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'left', Icon: AlignLeft, label: 'Align left' },
                      { id: 'center', Icon: AlignCenter, label: 'Align center' },
                      { id: 'right', Icon: AlignRight, label: 'Align right' },
                    ] as const
                  ).map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      aria-label={al.label}
                      onClick={() => updateSelectedProps({ textAlign: al.id })}
                      className={`h-6.5 rounded-md flex items-center justify-center ${
                        activeTextAlign === al.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <al.Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Arrow style */}
            {(tool === 'arrow' ||
              tool === 'double_arrow' ||
              primarySelected?.type === 'arrow') && (
              <div>
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Arrow Options
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateSelectedProps({ curved: !activeCurved })}
                    className="h-6.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {activeCurved ? 'Curved Arrow' : 'Straight Arrow'}
                  </button>
                  <select
                    value={activeArrowhead}
                    onChange={(e) =>
                      updateSelectedProps({ endArrowhead: e.target.value as ExcaliArrowhead })
                    }
                    className="h-6.5 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[10px] font-semibold"
                  >
                    <option value="arrow">Arrowhead</option>
                    <option value="triangle">Triangle</option>
                    <option value="dot">Dot</option>
                    <option value="none">None</option>
                  </select>
                </div>
              </div>
            )}

            {/* MS Paint Flip & Skew Transforms (when item selected) */}
            {primarySelected && (
              <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                  Flip &amp; Skew
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="transform-flip-x"
                    onClick={() => updateSelectedProps({ flipX: !primarySelected.flipX })}
                    className={`h-7 px-2 rounded-md border text-[10px] font-semibold inline-flex items-center justify-center gap-1 ${
                      primarySelected.flipX
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    <span>Flip H</span>
                  </button>
                  <button
                    type="button"
                    data-testid="transform-flip-y"
                    onClick={() => updateSelectedProps({ flipY: !primarySelected.flipY })}
                    className={`h-7 px-2 rounded-md border text-[10px] font-semibold inline-flex items-center justify-center gap-1 ${
                      primarySelected.flipY
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <FlipVertical2 className="w-3.5 h-3.5" />
                    <span>Flip V</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[9.5px] font-semibold text-slate-500 space-y-0.5">
                    <span>Skew X: {Math.round(primarySelected.skewX ?? 0)}°</span>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      step={1}
                      value={Math.round(primarySelected.skewX ?? 0)}
                      onChange={(e) => updateSelectedProps({ skewX: Number(e.target.value) })}
                      className="w-full accent-indigo-600 h-1.5"
                    />
                  </label>
                  <label className="text-[9.5px] font-semibold text-slate-500 space-y-0.5">
                    <span>Skew Y: {Math.round(primarySelected.skewY ?? 0)}°</span>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      step={1}
                      value={Math.round(primarySelected.skewY ?? 0)}
                      onChange={(e) => updateSelectedProps({ skewY: Number(e.target.value) })}
                      className="w-full accent-indigo-600 h-1.5"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Static Non-Shifting Corners, Blend Mode & Opacity */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Corners
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedProps({
                        roundness: activeRoundness === 'round' ? 'sharp' : 'round',
                      })
                    }
                    className="w-full h-6.5 px-2 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-200 text-center"
                  >
                    {activeRoundness === 'round' ? 'Rounded' : 'Sharp'}
                  </button>
                </div>
                <div>
                  <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Blend Mode
                  </div>
                  <select
                    value={activeBlendMode}
                    onChange={(e) =>
                      updateSelectedProps({ blendMode: e.target.value as ExcaliBlendMode })
                    }
                    title="Layer Blend Mode"
                    className="w-full h-6.5 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[10px] font-semibold"
                  >
                    <option value="normal">Normal</option>
                    <option value="multiply">Multiply</option>
                    <option value="screen">Screen</option>
                    <option value="overlay">Overlay</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                    Opacity
                  </span>
                  <span className="text-[10px] font-mono tabular-nums font-bold text-slate-600 dark:text-slate-300 w-9 text-right shrink-0">
                    {activeOpacity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  step={5}
                  value={activeOpacity}
                  onChange={(e) => updateSelectedProps({ opacity: Number(e.target.value) })}
                  aria-label="Opacity percentage"
                  className="w-full accent-indigo-600 h-1.5 block"
                />
              </div>
            </div>

            {/* Board Surface Color & Paper Guide Pattern */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                    Board Surface Color
                  </span>
                  <CustomColorCodeButton
                    size="xs"
                    value={resolvedBgColor}
                    label="Board Surface Color"
                    title="Custom board background color & code"
                    onChange={(hex) => commitScene({ viewBackgroundColor: hex })}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {EXCALI_CANVAS_BGS.map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      title={bg.label}
                      onClick={() => commitScene({ viewBackgroundColor: bg.value })}
                      style={{
                        backgroundColor:
                          bg.value === 'auto' ? (docDark ? '#1e293b' : '#f5f5f4') : bg.value,
                      }}
                      className={`w-5 h-5 rounded-md border ${
                        scene.viewBackgroundColor === bg.value
                          ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    />
                  ))}
                  <CustomColorCodeButton
                    size="sm"
                    value={resolvedBgColor}
                    label="Board Surface Color"
                    title="Custom board background color & code"
                    onChange={(hex) => commitScene({ viewBackgroundColor: hex })}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
                  Paper Guide
                </span>
                <select
                  value={paperPattern}
                  onChange={(e) => {
                    const pat = e.target.value as ExcaliPaperKind;
                    commitScene({
                      paperPattern: pat,
                      showGrid: pat !== 'plain',
                    });
                  }}
                  className="h-6.5 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[10.5px] font-semibold"
                >
                  <option value="plain">Plain Canvas</option>
                  <option value="dots">Dotted Grid</option>
                  <option value="grid">Square Grid</option>
                  <option value="ruled">Ruled Notebook</option>
                  <option value="isometric">Isometric 3D</option>
                  <option value="cornell">Cornell Study</option>
                  <option value="perspective">1-Pt Perspective</option>
                  {EXTENDED_PAPER_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* INK-1: Canvas Mode, Page Size, Input Mode & Minimap */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
                  Canvas
                </span>
                <div className="flex items-center gap-1">
                  {(['infinite', 'paged'] as ExcaliPageMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        commitScene({
                          pageMode: m,
                          ...(m === 'paged' && (!scene.pages || scene.pages.length === 0)
                            ? {
                                pages: [{ id: 'page_1', label: 'Page 1', paperPattern, pageSize }],
                                activePageId: 'page_1',
                              }
                            : {}),
                        })
                      }
                      className={`h-6 px-2 rounded-md text-[10px] font-semibold capitalize ${
                        pageMode === m
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                  {pageMode === 'paged' && (
                    <select
                      aria-label="Page size"
                      value={pageSize}
                      onChange={(e) => commitScene({ pageSize: e.target.value as ExcaliPageSize })}
                      className="h-6 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[10px] font-semibold"
                    >
                      {(Object.keys(PAGE_SIZE_PX) as ExcaliPageSize[]).map((sz) => (
                        <option key={sz} value={sz}>
                          {PAGE_SIZE_PX[sz].label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
                  Input
                </span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'stylus', label: 'Pen Only' },
                      { id: 'touch', label: 'Finger' },
                    ] as Array<{ id: ExcaliInputMode; label: string }>
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => commitScene({ inputMode: mode.id }, false)}
                      className={`h-6 px-2 rounded-md text-[10px] font-semibold ${
                        inputMode === mode.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
                  Minimap
                </span>
                <button
                  type="button"
                  onClick={() => commitScene({ minimapOpen: !minimapOpen }, false)}
                  className={`h-6 px-2 rounded-md text-[10px] font-semibold ${
                    minimapOpen
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {minimapOpen ? 'On' : 'Off'}
                </button>
              </div>

              {/* Tracing Reference Photo */}
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => bgFileInputRef.current?.click()}
                  className="h-6.5 px-2 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                >
                  <ImageIcon className="w-3 h-3" />
                  <span>{scene.viewBgImage ? 'Replace Trace' : 'Trace Photo'}</span>
                </button>
                {scene.viewBgImage && (
                  <>
                    <input
                      type="range"
                      min={0.1}
                      max={0.9}
                      step={0.1}
                      value={scene.viewBgOpacity ?? 0.4}
                      onChange={(e) =>
                        commitScene({ viewBgOpacity: Number(e.target.value) })
                      }
                      className="flex-1 accent-indigo-600 h-1.5"
                    />
                    <button
                      type="button"
                      onClick={() => commitScene({ viewBgImage: undefined })}
                      title="Remove Tracing Photo"
                      className="w-5.5 h-5.5 rounded text-rose-500 flex items-center justify-center"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Canva-Style Arrange / Z-Order, Group, Duplicate, Lock & Delete */}
            {selectedIds.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                {(selectedIds.length > 1 || primarySelected?.groupId) && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {selectedIds.length > 1 && (
                      <button
                        type="button"
                        onClick={handleGroupSelected}
                        className="h-6.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold inline-flex items-center justify-center gap-1"
                      >
                        <Group className="w-3 h-3" />
                        <span>Group</span>
                      </button>
                    )}
                    {primarySelected?.groupId && (
                      <button
                        type="button"
                        onClick={handleUngroupSelected}
                        className="h-6.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-bold inline-flex items-center justify-center gap-1"
                      >
                        <Ungroup className="w-3 h-3" />
                        <span>Ungroup</span>
                      </button>
                    )}
                  </div>
                )}

                <div>
                  <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Arrange / Layer Order
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { dir: 'back', label: 'To Back' },
                        { dir: 'backward', label: 'Backward' },
                        { dir: 'forward', label: 'Forward' },
                        { dir: 'front', label: 'To Front' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.dir}
                        type="button"
                        onClick={() => handleReorderLayer(item.dir)}
                        className="h-6.5 px-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-[9.5px] font-bold text-slate-700 dark:text-slate-200"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    title="Duplicate (Ctrl+D)"
                    className="h-7 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-semibold flex items-center justify-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Clone</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextLocked = !primarySelected?.locked;
                      const idSet = new Set(selectedIds);
                      commitElements(
                        scene.elements.map((el) =>
                          idSet.has(el.id) ? { ...el, locked: nextLocked } : el
                        )
                      );
                    }}
                    title={primarySelected?.locked ? 'Unlock' : 'Lock'}
                    className="h-7 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-semibold flex items-center justify-center gap-1"
                  >
                    {primarySelected?.locked ? (
                      <Lock className="w-3.5 h-3.5 text-amber-600" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )}
                    <span>{primarySelected?.locked ? 'Unlock' : 'Lock'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    title="Delete"
                    className="h-7 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-[10px] font-bold flex items-center justify-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* In-Drawing Search Bar */}
        {searchOpen && (
          <div className="absolute top-16 right-2.5 z-30 w-64 max-w-[calc(100%-1.25rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-1.5 flex items-center gap-1">
            <Search className="w-3.5 h-3.5 text-slate-400 ml-1 shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchMatchIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  jumpToSearchMatch(e.shiftKey ? searchMatchIdx - 1 : searchMatchIdx + 1);
                } else if (e.key === 'Escape') {
                  setSearchOpen(false);
                }
              }}
              placeholder="Find text in canvas…"
              className="flex-1 min-w-0 h-6 bg-transparent text-xs text-slate-800 dark:text-slate-100 outline-none"
            />
            {searchQuery && (
              <span className="text-[10px] font-mono text-slate-400 shrink-0">
                {searchMatches.length > 0 ? `${searchMatchIdx + 1}/${searchMatches.length}` : '0'}
              </span>
            )}
            <button
              type="button"
              onClick={() => jumpToSearchMatch(searchMatchIdx - 1)}
              disabled={searchMatches.length === 0}
              className="w-5.5 h-5.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-35 flex items-center justify-center"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => jumpToSearchMatch(searchMatchIdx + 1)}
              disabled={searchMatches.length === 0}
              className="w-5.5 h-5.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-35 flex items-center justify-center"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="w-5.5 h-5.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 flex items-center justify-center"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Inline On-Canvas Text Editor + Floating Hindi/English Text Format Bar */}
        {editingElement && !effectiveReadOnly && (() => {
          const b = getElementBounds(editingElement);
          const wrapW = wrapperRef.current?.clientWidth || 560;
          const wrapH = wrapperRef.current?.clientHeight || 420;
          const screenW = Math.max(120, b.w * scene.viewport.zoom);
          const screenH =
            editingElement.type === 'frame'
              ? 28
              : Math.max(38, b.h * scene.viewport.zoom);
          const rawX = b.minX * scene.viewport.zoom + scene.viewport.x;
          const rawY =
            (editingElement.type === 'frame' ? b.minY - 28 : b.minY) * scene.viewport.zoom +
            scene.viewport.y;
          const screenX = Math.max(8, Math.min(rawX, Math.max(8, wrapW - screenW - 8)));
          const screenY = Math.max(8, Math.min(rawY, Math.max(8, wrapH - screenH - 8)));
          const barTop = Math.max(54, screenY - 46);
          return (
            <>
              {editingElement.type === 'text' && (
                <div
                  style={{
                    left: `${Math.max(8, Math.min(screenX, Math.max(8, wrapW - 290)))}px`,
                    top: `${barTop}px`,
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute z-40 px-1.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-xl flex items-center gap-1"
                >
                  {(['hand', 'sans', 'mono'] as const).map((ff) => (
                    <button
                      key={ff}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => updateSelectedProps({ fontFamily: ff })}
                      className={`h-7 px-1.5 rounded-md text-[10px] font-bold capitalize ${
                        (editingElement.fontFamily || 'hand') === ff
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {ff}
                    </button>
                  ))}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      updateSelectedProps({
                        fontSize: Math.max(10, (editingElement.fontSize || 16) - 2),
                      })
                    }
                    aria-label="Decrease text size"
                    className="w-7 h-7 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold"
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      updateSelectedProps({
                        fontSize: Math.min(64, (editingElement.fontSize || 16) + 2),
                      })
                    }
                    aria-label="Increase text size"
                    className="w-7 h-7 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold"
                  >
                    A+
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const order: Array<'left' | 'center' | 'right'> = ['left', 'center', 'right'];
                      const curA = editingElement.textAlign || 'left';
                      const nextA = order[(order.indexOf(curA) + 1) % order.length];
                      updateSelectedProps({ textAlign: nextA });
                    }}
                    aria-label="Cycle text alignment"
                    className="w-7 h-7 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center"
                  >
                    {(editingElement.textAlign || 'left') === 'center' ? (
                      <AlignCenter className="w-3.5 h-3.5" />
                    ) : (editingElement.textAlign || 'left') === 'right' ? (
                      <AlignRight className="w-3.5 h-3.5" />
                    ) : (
                      <AlignLeft className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}
              <textarea
                autoFocus
                value={editingTextValue}
                onChange={(e) => setEditingTextValue(e.target.value)}
                onBlur={commitTextEdit}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
                    commitTextEdit();
                  }
                }}
                placeholder="Type Hindi / English…"
                style={{
                  left: `${screenX}px`,
                  top: `${screenY}px`,
                  width: `${screenW}px`,
                  height: `${screenH}px`,
                  lineHeight: String(editingElement.lineHeight || 1.38),
                  textDecoration: editingElement.textUnderline ? 'underline' : undefined,
                  transform: editingElement.angle ? `rotate(${editingElement.angle}rad)` : undefined,
                  transformOrigin: 'center center',
                  font: getFontCss(
                    editingElement.fontFamily || 'hand',
                    Math.max(12, (editingElement.fontSize || 16) * scene.viewport.zoom),
                    { bold: editingElement.textBold, italic: editingElement.textItalic }
                  ),
                  color: resolveDisplayColor(editingElement.strokeColor, isDarkBoard),
                  textAlign: editingElement.textAlign || 'center',
                }}
                className="absolute z-40 p-1.5 rounded-lg bg-white/95 dark:bg-slate-900/95 border-2 border-indigo-500 shadow-lg outline-none resize-none"
              />
            </>
          );
        })()}

        {/* Interactive Non-Destructive Image Crop Bar */}
        {croppingElementId && cropDraft && !effectiveReadOnly && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-16 left-1/2 -translate-x-1/2 z-40 px-2.5 py-1.5 rounded-xl border border-amber-400 bg-white/95 dark:bg-slate-900/95 shadow-2xl flex items-center gap-1.5"
          >
            <Crop className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 hidden sm:inline">
              Drag corners to crop
            </span>
            <button
              type="button"
              onClick={handleApplyImageCrop}
              className="min-h-[34px] px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold"
            >
              Apply Crop
            </button>
            <button
              type="button"
              onClick={handleResetImageCrop}
              className="min-h-[34px] px-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => {
                setCroppingElementId(null);
                setCropDraft(null);
              }}
              aria-label="Cancel crop"
              className="min-h-[34px] px-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Press & Hold Floating Quick Action Bar (Delete, Duplicate & Canva Layer Order) */}
        {!zenMode && holdActionMenu && primarySelected && !effectiveReadOnly && (() => {
          const wrapW = wrapperRef.current?.clientWidth || 520;
          const wrapH = wrapperRef.current?.clientHeight || 400;
          const menuW = 246;
          const menuH = 82;
          const left = Math.max(8, Math.min(holdActionMenu.x - menuW / 2, wrapW - menuW - 8));
          const top = Math.max(50, Math.min(holdActionMenu.y - menuH - 14, wrapH - menuH - 44));
          return (
            <div
              style={{ left: `${left}px`, top: `${top}px` }}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute z-40 w-[246px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-1.5 space-y-1.5"
            >
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    handleDeleteSelected();
                    setHoldActionMenu(null);
                  }}
                  className="flex-1 h-7 px-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-bold inline-flex items-center justify-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleDuplicateSelected();
                    setHoldActionMenu(null);
                  }}
                  className="h-7 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-[10.5px] font-semibold inline-flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu('style');
                    setHoldActionMenu(null);
                  }}
                  className="h-7 px-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[10.5px] font-semibold"
                >
                  Style
                </button>
                <button
                  type="button"
                  onClick={() => setHoldActionMenu(null)}
                  className="w-6 h-7 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { dir: 'back', label: 'To Back' },
                    { dir: 'backward', label: 'Back' },
                    { dir: 'forward', label: 'Forward' },
                    { dir: 'front', label: 'To Front' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.dir}
                    type="button"
                    onClick={() => {
                      handleReorderLayer(item.dir);
                      setHoldActionMenu(null);
                    }}
                    className="h-6 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-[9.5px] font-bold text-slate-700 dark:text-slate-200"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Bottom-Left Compact Zoom Bar (fullscreen only; clears bottom Pen Box) */}
        {fullscreen && (
        <div
          className={`absolute left-2 z-20 flex items-center gap-1 ${
            !effectiveReadOnly && !zenMode && !penBoxPrefs.collapsedCorner && penBoxPrefs.dockEdge === 'bottom'
              ? 'bottom-[4.85rem]'
              : 'bottom-2'
          }`}
        >
          <div className="px-0.5 py-0.5 rounded-lg border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-sm flex items-center gap-0.5">
            <button
              type="button"
              onClick={() =>
                commitViewport({
                  ...scene.viewport,
                  zoom: Math.max(0.25, Number((scene.viewport.zoom - 0.15).toFixed(2))),
                })
              }
              title="Zoom out"
              className="w-6 h-6 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleFitToContent}
              title="Fit content"
              className="h-6 px-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-[10.5px] font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200"
            >
              {Math.round(scene.viewport.zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() =>
                commitViewport({
                  ...scene.viewport,
                  zoom: Math.min(3, Number((scene.viewport.zoom + 0.15).toFixed(2))),
                })
              }
              title="Zoom in"
              className="w-6 h-6 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>
        </div>
        )}

        {/* Bottom-Right Contextual Action Pill (fullscreen only; clears bottom Pen Box so red Delete is never hidden) */}
        {fullscreen && !zenMode && primarySelected && !effectiveReadOnly && (
          <div
            data-testid="selection-action-bar"
            className={`absolute right-2 z-20 flex items-center gap-1 flex-wrap justify-end max-w-[calc(100%-5.75rem)] ${
              !penBoxPrefs.collapsedCorner && penBoxPrefs.dockEdge === 'bottom'
                ? 'bottom-[4.85rem]'
                : 'bottom-2'
            }`}
          >
            {selectedIds.length > 1 && (
              <button
                type="button"
                onClick={handleGroupSelected}
                className="h-7 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold shadow-md inline-flex items-center gap-1"
              >
                <Group className="w-3 h-3" />
                <span>Group ({selectedIds.length})</span>
              </button>
            )}
            {primarySelected.groupId && (
              <button
                type="button"
                onClick={handleUngroupSelected}
                className="h-7 px-2 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold shadow-md inline-flex items-center gap-1"
              >
                <Ungroup className="w-3 h-3" />
                <span>Ungroup</span>
              </button>
            )}
            {primarySelected.type === 'mindmap_node' && (
              <>
                <button
                  type="button"
                  onClick={() => addMindMapBranch('child')}
                  className="h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold shadow-md"
                >
                  + Child
                </button>
                <button
                  type="button"
                  onClick={() => addMindMapBranch('sibling')}
                  className="h-7 px-2 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold shadow-md"
                >
                  + Sibling
                </button>
              </>
            )}
            {(primarySelected.type === 'rectangle' ||
              primarySelected.type === 'diamond' ||
              primarySelected.type === 'ellipse') && (
              <>
                <button
                  type="button"
                  onClick={() => addFlowchartStep('rectangle', 'right')}
                  title="Add next connected step box"
                  className="h-7 px-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-semibold shadow-md"
                >
                  + Next Step
                </button>
                <button
                  type="button"
                  onClick={() => addFlowchartStep('diamond', 'right')}
                  title="Add connected Yes/No question diamond"
                  className="h-7 px-2 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 text-[11px] font-semibold shadow-md"
                >
                  + Question
                </button>
              </>
            )}
            {primarySelected.type === 'chart' && (
              <button
                type="button"
                onClick={() => setOpenMenu('style')}
                className="h-7 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold shadow-md"
              >
                Edit Chart Data
              </button>
            )}
            {primarySelected.type === 'card' && (
              <button
                type="button"
                onClick={() => setOpenMenu('style')}
                className="h-7 px-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold shadow-md"
              >
                Edit Card
              </button>
            )}
            {primarySelected.type === 'network_node' && (
              <button
                type="button"
                onClick={() => setOpenMenu('style')}
                className="h-7 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold shadow-md"
              >
                Edit IP / VLAN
              </button>
            )}
            {primarySelected.type === 'image' && (
              <>
                <button
                  type="button"
                  onClick={handleStartImageCrop}
                  className="h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold shadow-md inline-flex items-center gap-1"
                >
                  <Crop className="w-3 h-3" />
                  <span>Crop</span>
                </button>
                <button
                  type="button"
                  data-testid="selection-compress-image-btn"
                  onClick={() =>
                    setCompressModal({
                      scope: 'image',
                      targetImageId: primarySelected.id,
                      preset: 'balanced',
                      running: false,
                    })
                  }
                  className="h-7 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold shadow-md inline-flex items-center gap-1"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Compress</span>
                </button>
              </>
            )}
            {primarySelected.type === 'text' && (
              <button
                type="button"
                onClick={() => {
                  setEditingTextId(primarySelected.id);
                  setEditingTextValue(primarySelected.text || '');
                }}
                className="h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold shadow-md inline-flex items-center gap-1"
              >
                <Type className="w-3 h-3" />
                <span>Edit Text</span>
              </button>
            )}
            {primarySelected.type === 'table' && (
              <button
                type="button"
                onClick={() => setEditingTableId(primarySelected.id)}
                className="h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold shadow-md inline-flex items-center gap-1"
              >
                <Table2 className="w-3 h-3" />
                <span>Edit Table</span>
              </button>
            )}
            {primarySelected.type === 'note_card' && primarySelected.noteId && onOpenWorkspaceNote && (
              <button
                type="button"
                onClick={() => onOpenWorkspaceNote(primarySelected.noteId!)}
                className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold shadow-md inline-flex items-center gap-1"
              >
                <span>Open Note</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
            {primarySelected.brushKind === 'tape' && (
              <button
                type="button"
                onClick={() =>
                  updateSelectedProps({ tapeRevealed: !primarySelected.tapeRevealed })
                }
                className="h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-semibold shadow-md"
              >
                {primarySelected.tapeRevealed ? 'Mask Tape' : 'Peek Tape'}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleRotateSelected(15)}
              title="Rotate +15°"
              aria-label="Rotate selected +15 degrees"
              className="h-7 px-2 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10.5px] font-semibold shadow-md inline-flex items-center gap-1"
            >
              <RotateCw className="w-3 h-3" />
              <span className="hidden sm:inline">15°</span>
            </button>
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'color' ? null : 'color')}
              title="Recolour selected"
              aria-label="Recolour selected"
              className="h-7 px-2 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10.5px] font-semibold shadow-md inline-flex items-center gap-1"
            >
              <Palette className="w-3 h-3 text-indigo-500" />
              <span className="hidden sm:inline">Color</span>
            </button>
            <button
              type="button"
              onClick={() => updateSelectedProps({ flipX: !primarySelected.flipX })}
              title="Flip horizontal"
              aria-label="Flip horizontal"
              className={`h-7 px-1.5 rounded-lg border text-[10px] font-semibold shadow-md shrink-0 inline-flex items-center justify-center ${
                primarySelected.flipX
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'bg-white/95 dark:bg-slate-900/95 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <FlipHorizontal2 className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => updateSelectedProps({ flipY: !primarySelected.flipY })}
              title="Flip vertical"
              aria-label="Flip vertical"
              className={`h-7 px-1.5 rounded-lg border text-[10px] font-semibold shadow-md shrink-0 inline-flex items-center justify-center ${
                primarySelected.flipY
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'bg-white/95 dark:bg-slate-900/95 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <FlipVertical2 className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleCutSelected}
              title="Cut (Ctrl+X)"
              aria-label="Cut selected"
              className="h-7 px-2 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10.5px] font-semibold shadow-md inline-flex items-center gap-1 shrink-0"
            >
              <Scissors className="w-3 h-3" />
              <span className="hidden sm:inline">Cut</span>
            </button>
            <button
              type="button"
              onClick={handleCopySelected}
              title="Copy (Ctrl+C)"
              aria-label="Copy selected"
              className="h-7 px-2 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10.5px] font-semibold shadow-md inline-flex items-center gap-1 shrink-0"
            >
              <Clipboard className="w-3 h-3" />
              <span>Copy</span>
            </button>
            {clipboardElements.length > 0 && (
              <button
                type="button"
                onClick={handlePasteClipboard}
                title="Paste (Ctrl+V)"
                aria-label="Paste clipboard"
                className="h-7 px-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-[10.5px] font-semibold shadow-md shrink-0"
              >
                Paste
              </button>
            )}
            <button
              type="button"
              onClick={handleDuplicateSelected}
              title="Duplicate (Ctrl+D)"
              aria-label="Duplicate selected"
              className="h-7 px-2 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10.5px] font-semibold shadow-md inline-flex items-center gap-1 shrink-0"
            >
              <Copy className="w-3 h-3" />
              <span className="hidden sm:inline">Clone</span>
            </button>
            <button
              type="button"
              onClick={() => handleReorderLayer('front')}
              title="Bring to front"
              aria-label="Bring to front"
              className="h-7 px-1.5 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-semibold shadow-md shrink-0"
            >
              Front
            </button>
            <button
              type="button"
              onClick={() => handleReorderLayer('forward')}
              title="Bring forward"
              aria-label="Bring forward"
              className="h-7 px-1.5 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-semibold shadow-md shrink-0"
            >
              Fwd
            </button>
            <button
              type="button"
              onClick={() => handleReorderLayer('backward')}
              title="Send backward"
              aria-label="Send backward"
              className="h-7 px-1.5 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-semibold shadow-md shrink-0"
            >
              Bwd
            </button>
            <button
              type="button"
              onClick={() => handleReorderLayer('back')}
              title="Send to back"
              aria-label="Send to back"
              className="h-7 px-1.5 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-semibold shadow-md shrink-0"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              title="Delete Selected"
              aria-label="Delete Selected"
              className="h-7 px-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold shadow-md inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          </div>
        )}

        {/* Exit Fullscreen Zen Mode */}
        {zenMode && (
          <button
            type="button"
            data-testid="exit-zen-btn"
            onClick={() => {
              if (zenEnteredFromInlineRef.current) {
                exitFullscreen();
              } else {
                setZenMode(false);
              }
            }}
            className="fixed sm:absolute bottom-3 right-3 z-30 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-lg text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
          >
            <Eye className="w-4 h-4" />
            <span>Exit Zen</span>
          </button>
        )}

        {/* INK-1: Paged mode page thumbnails/switcher strip (fullscreen only) */}
        {fullscreen && pageMode === 'paged' && !zenMode && (
          <div
            className={`absolute left-2 z-20 flex items-center gap-1 max-w-[calc(100%-148px)] overflow-x-auto px-1.5 py-1 rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-white/95 dark:bg-slate-900/95 shadow-md ${
              !effectiveReadOnly && !penBoxPrefs.collapsedCorner && penBoxPrefs.dockEdge === 'bottom'
                ? 'bottom-[7.5rem]'
                : 'bottom-10'
            }`}
          >
            {scenePages.map((pg, idx) => (
              <button
                key={pg.id}
                type="button"
                onClick={() =>
                  commitScene(
                    {
                      activePageId: pg.id,
                      paperPattern: pg.paperPattern ?? paperPattern,
                    },
                    false
                  )
                }
                className={`min-h-[32px] px-2 rounded-lg text-[10px] font-semibold shrink-0 border transition-colors ${
                  pg.id === activePageId
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {pg.label || `Page ${idx + 1}`}
              </button>
            ))}
            {!effectiveReadOnly && (
              <button
                type="button"
                onClick={() => {
                  const nextIdx = scenePages.length + 1;
                  const newPg: ExcaliPageMeta = {
                    id: `page_${Date.now().toString(36)}`,
                    label: `Page ${nextIdx}`,
                    paperPattern,
                    pageSize,
                  };
                  commitScene({
                    pages: [...scenePages, newPg],
                    activePageId: newPg.id,
                  });
                }}
                title="Add Page"
                aria-label="Add Page"
                className="min-h-[32px] min-w-[32px] rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* INK-1: Optional interactive Canvas minimap (fullscreen only; clears Pen Box & selection pill) */}
        {fullscreen && minimapOpen && !zenMode && (
          <div
            className={`absolute right-2 z-20 rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-white/95 dark:bg-slate-900/95 shadow-lg p-1 overflow-hidden ${
              !effectiveReadOnly && !penBoxPrefs.collapsedCorner && penBoxPrefs.dockEdge === 'bottom'
                ? primarySelected
                  ? 'bottom-[7.5rem]'
                  : 'bottom-[4.85rem]'
                : primarySelected
                  ? 'bottom-12'
                  : 'bottom-2'
            }`}
          >
            <canvas
              ref={minimapCanvasRef}
              width={128}
              height={88}
              className="block w-[128px] h-[88px] rounded-lg cursor-pointer touch-none"
              onPointerDown={(e) => {
                minimapDraggingRef.current = true;
                const cvs = minimapCanvasRef.current;
                const wrap = wrapperRef.current;
                if (!cvs || !wrap) return;
                const rect = cvs.getBoundingClientRect();
                const geo = computeMinimapGeometry(
                  scene.elements.filter((el) => isOnActivePage(el)),
                  scene.viewport,
                  wrap.clientWidth || 600,
                  wrap.clientHeight || 420,
                  128,
                  88
                );
                const wx = geo.worldMinX + (e.clientX - rect.left - geo.offsetX) / geo.scale;
                const wy = geo.worldMinY + (e.clientY - rect.top - geo.offsetY) / geo.scale;
                commitViewport({
                  ...scene.viewport,
                  x: Math.round((wrap.clientWidth || 600) / 2 - wx * scene.viewport.zoom),
                  y: Math.round((wrap.clientHeight || 420) / 2 - wy * scene.viewport.zoom),
                });
              }}
              onPointerMove={(e) => {
                if (!minimapDraggingRef.current) return;
                const cvs = minimapCanvasRef.current;
                const wrap = wrapperRef.current;
                if (!cvs || !wrap) return;
                const rect = cvs.getBoundingClientRect();
                const geo = computeMinimapGeometry(
                  scene.elements.filter((el) => isOnActivePage(el)),
                  scene.viewport,
                  wrap.clientWidth || 600,
                  wrap.clientHeight || 420,
                  128,
                  88
                );
                const wx = geo.worldMinX + (e.clientX - rect.left - geo.offsetX) / geo.scale;
                const wy = geo.worldMinY + (e.clientY - rect.top - geo.offsetY) / geo.scale;
                commitViewport({
                  ...scene.viewport,
                  x: Math.round((wrap.clientWidth || 600) / 2 - wx * scene.viewport.zoom),
                  y: Math.round((wrap.clientHeight || 420) / 2 - wy * scene.viewport.zoom),
                });
              }}
              onPointerUp={() => {
                minimapDraggingRef.current = false;
              }}
              onPointerCancel={() => {
                minimapDraggingRef.current = false;
              }}
            />
          </div>
        )}

        {/* Compact Dark Floating Text Toolbar */}
        {fullscreen &&
          !effectiveReadOnly &&
          !zenMode &&
          ((primarySelected && primarySelected.type === 'text') ||
            editingElement?.type === 'text') && (() => {
            const targetTextEl =
              editingElement?.type === 'text' ? editingElement : primarySelected!;
            return (
              <div onMouseDown={(e) => e.preventDefault()}>
                <FloatingTextBar
                  element={targetTextEl}
                  isEditing={Boolean(editingElement && editingElement.id === targetTextEl.id)}
                  onUpdate={(patch) => {
                    if (editingElement && editingElement.id === targetTextEl.id) {
                      commitElements(
                        sceneRef.current.elements.map((el) =>
                          el.id === targetTextEl.id ? { ...el, ...patch } : el
                        )
                      );
                    } else {
                      updateSelectedProps(patch);
                    }
                  }}
                  onDuplicate={handleDuplicateSelected}
                  onCut={handleCutSelected}
                  onToggleLock={() => {
                    commitElements(
                      sceneRef.current.elements.map((el) =>
                        el.id === targetTextEl.id ? { ...el, locked: !el.locked } : el
                      )
                    );
                  }}
                  onDelete={handleDeleteSelected}
                  onSaveAsSticker={() => {
                    setClipboardElements([targetTextEl]);
                    try {
                      const raw = window.localStorage.getItem('jivanlekh_text_stickers_v1');
                      const list = raw ? JSON.parse(raw) : [];
                      const safeList = Array.isArray(list) ? list : [];
                      safeList.unshift({
                        id: makeExcaliId(),
                        text: targetTextEl.text || editingTextValue || 'Text',
                        strokeColor: targetTextEl.strokeColor,
                        backgroundColor: targetTextEl.backgroundColor,
                        fontSize: targetTextEl.fontSize,
                        fontFamily: targetTextEl.fontFamily,
                        textBold: targetTextEl.textBold,
                        textItalic: targetTextEl.textItalic,
                        textUnderline: targetTextEl.textUnderline,
                      });
                      window.localStorage.setItem(
                        'jivanlekh_text_stickers_v1',
                        JSON.stringify(safeList.slice(0, 30))
                      );
                    } catch {
                      // Storage may be unavailable or full; clipboard copy still succeeded
                    }
                    showToast('Saved as Sticker');
                  }}
                  onDoneEditing={commitTextEdit}
                />
              </div>
            );
          })()}

        {/* INK-2: Movable Pen Box (fullscreen only; bottom center default, draggable to any edge or corner) */}
        {fullscreen && !effectiveReadOnly && !zenMode && (
          <FloatingPenBox
            activeTool={tool}
            prefs={penBoxPrefs}
            popoverOpen={penBoxPopoverOpen}
            onChangePopoverOpen={setPenBoxPopoverOpen}
            onChangePrefs={handleUpdatePenBoxPrefs}
            onSelectPenTool={handleSelectPenBoxTool}
            onOpenToolOptions={(toolId, openOnly) => {
              setPenBoxPopoverOpen(false);
              if (toolId === 'eraser') {
                setConfirmClearAll(false);
                setOpenMenu((cur) => (openOnly ? 'eraser' : cur === 'eraser' ? null : 'eraser'));
              } else {
                setOpenMenu((cur) => (openOnly ? 'selection' : cur === 'selection' ? null : 'selection'));
              }
            }}
            containerRef={wrapperRef}
            onToast={showToast}
          />
        )}

        {/* INK-4: Canvas Table Editor Modal (reusing TableSheetBlock without duplicating engine) */}
        {editingTableElement && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit Canvas Table"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) {
                setEditingTableId(null);
              }
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') {
                setEditingTableId(null);
              }
            }}
            className="absolute inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-2 sm:p-4"
          >
            <div className="w-full max-w-3xl max-h-[88vh] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/90 dark:bg-slate-900 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Table2 className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                    Canvas Table Sheet
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingTableId(null)}
                  className="min-h-[36px] px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0"
                >
                  Done
                </button>
              </div>
              <div className="flex-1 overflow-auto p-2 sm:p-3">
                <Suspense
                  fallback={
                    <div className="py-10 text-center text-xs text-slate-400">
                      Loading table sheet…
                    </div>
                  }
                >
                  <LazyTableSheetBlock
                    rows={
                      editingTableElement.tableRows && editingTableElement.tableRows.length > 0
                        ? editingTableElement.tableRows
                        : DEFAULT_TABLE_ROWS
                    }
                    meta={editingTableElement.tableMeta}
                    readOnly={effectiveReadOnly || isElementLocked(editingTableElement)}
                    onChange={(nextRows: string[][], nextMeta: TableSheetMeta) => {
                      const shouldPushSnapshot =
                        tableModalHistoryPushedRef.current !== editingTableElement.id;
                      if (shouldPushSnapshot) {
                        tableModalHistoryPushedRef.current = editingTableElement.id;
                      }
                      commitElements(
                        sceneRef.current.elements.map((el) =>
                          el.id === editingTableElement.id
                            ? { ...el, tableRows: nextRows, tableMeta: nextMeta }
                            : el
                        ),
                        shouldPushSnapshot
                      );
                    }}
                  />
                </Suspense>
              </div>
            </div>
          </div>
        )}

        {compressModal && compressModalStats && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={compressModal.scope === 'image' ? 'Compress image' : 'Compress drawing'}
            data-testid="canvas-compress-modal"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget && !compressModal.running) {
                setCompressModal(null);
              }
            }}
            className="absolute inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-3"
          >
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {compressModal.scope === 'image' ? 'Compress image' : 'Compress drawing'}
                </span>
                <button
                  type="button"
                  disabled={compressModal.running}
                  onClick={() => setCompressModal(null)}
                  className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['lossless', 'balanced', 'smallest'] as const).map((presetKey) => {
                  const cfg = COMPRESSION_PRESETS[presetKey];
                  const active = compressModal.preset === presetKey;
                  return (
                    <button
                      key={presetKey}
                      type="button"
                      data-testid={`compress-preset-${presetKey}`}
                      disabled={compressModal.running}
                      onClick={() =>
                        setCompressModal((prev) =>
                          prev ? { ...prev, preset: presetKey, error: undefined } : prev
                        )
                      }
                      className={`px-2 py-2 rounded-xl border text-[11px] font-bold transition-colors ${
                        active
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {cfg.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {COMPRESSION_PRESETS[compressModal.preset].description}
              </p>
              <div className="rounded-xl border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 text-[11.5px] space-y-0.5">
                <div className="font-semibold text-amber-900 dark:text-amber-200 tabular-nums">
                  Before: {(compressModalStats.beforeBytes / 1024).toFixed(1)} KB → Estimated:{' '}
                  {(compressModalStats.estimatedAfterBytes / 1024).toFixed(1)} KB
                </div>
                <div className="text-[10.5px] text-amber-800 dark:text-amber-300 tabular-nums">
                  {compressModalStats.imageCount} image(s) · {compressModalStats.removablePoints}{' '}
                  extra point(s). Originals are kept until verified.
                </div>
              </div>
              {compressModal.error && (
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                  {compressModal.error}
                </p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={compressModal.running}
                  onClick={() => setCompressModal(null)}
                  className="h-8 px-3 rounded-full border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="canvas-compress-confirm-btn"
                  disabled={compressModal.running}
                  onClick={() => void handleRunCompressModal()}
                  className="h-8 px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {compressModal.running ? 'Compressing...' : 'Confirm & compress'}
                </button>
              </div>
            </div>
          </div>
        )}

        {toastMsg && (
          <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-lg bg-slate-900/95 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-semibold shadow-lg jl-toast-enter">
            {toastMsg}
          </div>
        )}
      </div>
      </CanvasPreviewLock>
      {/* Inline cardless Zen restore control (small faint button with invisible 44px touch target) */}
      {!fullscreen && inlineZen && (
        <button
          type="button"
          data-testid="exit-zen-btn"
          onClick={(e) => {
            e.stopPropagation();
            commitScene({ inlineZen: false }, false);
          }}
          aria-label="Show block card"
          title="Exit Zen view"
          className="absolute top-0 right-0 z-20 min-w-[44px] min-h-[44px] flex items-start justify-end p-1.5 bg-transparent opacity-25 hover:opacity-100 focus-visible:opacity-100 transition-opacity"
        >
          <span className="w-6 h-6 rounded-full bg-slate-900/70 dark:bg-slate-100/80 text-white dark:text-slate-900 flex items-center justify-center shadow-sm">
            <EyeOff className="w-3 h-3" />
          </span>
        </button>
      )}
    </div>
  );

  if (fullscreen && typeof document !== 'undefined') {
    return createPortal(boardUi, document.body);
  }
  return boardUi;
}
