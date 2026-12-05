import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import {
  ArrowRight,
  Circle,
  Copy,
  Diamond,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Flame,
  Grid,
  Hand,
  Highlighter,
  ImagePlus,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer,
  MoveHorizontal,
  PaintBucket,
  Pencil,
  Redo2,
  Ruler,
  Shapes,
  Sparkles,
  Square,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface SketchPoint {
  x: number;
  y: number;
}

export type SketchToolKind =
  | 'pen'
  | 'calligraphy'
  | 'highlighter'
  | 'tape'
  | 'line'
  | 'arrow'
  | 'double_arrow'
  | 'rect'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'text';

export type SketchDashKind = 'solid' | 'dashed' | 'dotted';

export interface SketchStroke {
  color: string;
  width: number;
  points: SketchPoint[];
  tool?: SketchToolKind;
  dash?: SketchDashKind;
  filled?: boolean;
  text?: string;
  bgImage?: string;
  bgOpacity?: number;
  isBgCarrier?: boolean;
}

type ActiveToolMode =
  | SketchToolKind
  | 'eraser'
  | 'pixel_eraser'
  | 'select'
  | 'pan'
  | 'laser';

type CanvasPaperKind =
  | 'plain'
  | 'grid'
  | 'dots'
  | 'ruled'
  | 'isometric'
  | 'cornell';

type InlineCanvasHeight = 'compact' | 'original' | 'tall';

interface LaserTrail {
  id: number;
  points: SketchPoint[];
  createdAt: number;
}

const BRUSH_COLORS = [
  '#1f2937',
  '#dc2626',
  '#ea580c',
  '#d97706',
  '#16a34a',
  '#0d9488',
  '#2563eb',
  '#4f46e5',
  '#9333ea',
  '#db2777',
];

const VIEWBOX_W = 1000;
const VIEWBOX_H = 500;
const MIN_POINT_DIST = 3;
const MAX_POINTS_PER_STROKE = 650;
const MAX_STROKES = 220;

const VALID_TOOLS = new Set<SketchToolKind>([
  'pen',
  'calligraphy',
  'highlighter',
  'tape',
  'line',
  'arrow',
  'double_arrow',
  'rect',
  'ellipse',
  'triangle',
  'diamond',
  'text',
]);

const GEOMETRIC_TOOLS = new Set<SketchToolKind>([
  'line',
  'arrow',
  'double_arrow',
  'rect',
  'ellipse',
  'triangle',
  'diamond',
]);

const CLOSED_SHAPE_TOOLS = new Set<SketchToolKind>([
  'rect',
  'ellipse',
  'triangle',
  'diamond',
]);

/**
 * Downscales an uploaded image file to a lightweight JPEG data URL
 * so slide/diagram overlays inside Sketchpad remain fast and storage-friendly.
 */
function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Empty image'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(src);
      img.onload = () => {
        const maxW = 960;
        const maxH = 540;
        const ratio = Math.min(1, maxW / (img.width || 1), maxH / (img.height || 1));
        const targetW = Math.max(1, Math.round(img.width * ratio));
        const targetH = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Strictly validates and normalizes serialized sketch strokes so malformed or
 * corrupted JSON saved in storage or Markdown can never throw during render.
 */
export function sanitizeSketchStrokes(raw: unknown): SketchStroke[] {
  if (!Array.isArray(raw)) return [];
  const safe: SketchStroke[] = [];

  for (const item of raw) {
    if (safe.length >= MAX_STROKES) break;
    if (!item || typeof item !== 'object') continue;

    const rec = item as Record<string, unknown>;
    const rawBgImage =
      typeof rec.bgImage === 'string' && rec.bgImage.trim()
        ? rec.bgImage.trim()
        : undefined;
    const rawBgOpacity = Number(rec.bgOpacity);
    const bgOpacity = Number.isFinite(rawBgOpacity)
      ? Math.max(0.15, Math.min(1, rawBgOpacity))
      : undefined;
    const isBgCarrier = Boolean(rec.isBgCarrier);

    const rawPoints = rec.points;
    const cleanPoints: SketchPoint[] = [];
    if (Array.isArray(rawPoints)) {
      for (const pt of rawPoints) {
        if (cleanPoints.length >= MAX_POINTS_PER_STROKE) break;
        let x = Number.NaN;
        let y = Number.NaN;
        if (Array.isArray(pt) && pt.length >= 2) {
          x = Number(pt[0]);
          y = Number(pt[1]);
        } else if (pt && typeof pt === 'object') {
          const pObj = pt as Record<string, unknown>;
          x = Number(pObj.x);
          y = Number(pObj.y);
        }
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        cleanPoints.push({
          x: Math.round(Math.max(0, Math.min(VIEWBOX_W, x))),
          y: Math.round(Math.max(0, Math.min(VIEWBOX_H, y))),
        });
      }
    }

    const rawText =
      typeof rec.text === 'string' && rec.text.trim()
        ? rec.text.slice(0, 240)
        : undefined;

    if (cleanPoints.length === 0 && !rawBgImage && !rawText) continue;

    const rawColor =
      typeof rec.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(rec.color.trim())
        ? rec.color.trim()
        : BRUSH_COLORS[0];
    const rawWidth = Number(rec.width);
    const width = Number.isFinite(rawWidth)
      ? Math.max(1, Math.min(48, Math.round(rawWidth)))
      : 3;
    const rawTool = rec.tool as SketchToolKind | undefined;
    const tool: SketchToolKind =
      rawTool && VALID_TOOLS.has(rawTool)
        ? rawTool
        : rawText
          ? 'text'
          : 'pen';

    const rawDash = rec.dash;
    const dash: SketchDashKind | undefined =
      rawDash === 'dashed' || rawDash === 'dotted' ? rawDash : undefined;
    const filled = Boolean(rec.filled);

    safe.push({
      color: rawColor,
      width,
      points: cleanPoints.length > 0 ? cleanPoints : [{ x: 100, y: 100 }],
      ...(tool !== 'pen' ? { tool } : {}),
      ...(dash ? { dash } : {}),
      ...(filled ? { filled: true } : {}),
      ...(rawText ? { text: rawText } : {}),
      ...(rawBgImage ? { bgImage: rawBgImage } : {}),
      ...(bgOpacity !== undefined ? { bgOpacity } : {}),
      ...(isBgCarrier ? { isBgCarrier: true } : {}),
    });
  }

  return safe;
}

/**
 * Generates crisp vector points for geometric tools (Line, Arrow, Double Arrow,
 * Rectangle, Circle/Ellipse, Triangle, Diamond) from start & end drag coordinates.
 */
function buildGeometricShapePoints(
  tool: SketchToolKind,
  start: SketchPoint,
  end: SketchPoint,
  constrainEqual = false
): SketchPoint[] {
  let x1 = start.x;
  let y1 = start.y;
  let x2 = end.x;
  let y2 = end.y;

  if (constrainEqual) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    if (tool === 'line' || tool === 'arrow' || tool === 'double_arrow') {
      const dist = Math.hypot(dx, dy);
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      x2 = Math.round(Math.max(0, Math.min(VIEWBOX_W, x1 + Math.cos(angle) * dist)));
      y2 = Math.round(Math.max(0, Math.min(VIEWBOX_H, y1 + Math.sin(angle) * dist)));
    } else {
      const side = Math.max(Math.abs(dx), Math.abs(dy));
      x2 = Math.round(Math.max(0, Math.min(VIEWBOX_W, x1 + Math.sign(dx || 1) * side)));
      y2 = Math.round(Math.max(0, Math.min(VIEWBOX_H, y1 + Math.sign(dy || 1) * side)));
    }
  }

  if (tool === 'line') {
    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ];
  }

  if (tool === 'arrow' || tool === 'double_arrow') {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 6) {
      return [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ];
    }
    const headLen = Math.min(24, Math.max(12, len * 0.22));
    const angle = Math.atan2(dy, dx);
    const wingAngle = Math.PI / 6.5;

    const tipLeft: SketchPoint = {
      x: Math.round(x2 - headLen * Math.cos(angle - wingAngle)),
      y: Math.round(y2 - headLen * Math.sin(angle - wingAngle)),
    };
    const tipRight: SketchPoint = {
      x: Math.round(x2 - headLen * Math.cos(angle + wingAngle)),
      y: Math.round(y2 - headLen * Math.sin(angle + wingAngle)),
    };

    if (tool === 'double_arrow') {
      const tailLeft: SketchPoint = {
        x: Math.round(x1 + headLen * Math.cos(angle - wingAngle)),
        y: Math.round(y1 + headLen * Math.sin(angle - wingAngle)),
      };
      const tailRight: SketchPoint = {
        x: Math.round(x1 + headLen * Math.cos(angle + wingAngle)),
        y: Math.round(y1 + headLen * Math.sin(angle + wingAngle)),
      };
      return [
        tailLeft,
        { x: x1, y: y1 },
        tailRight,
        { x: x1, y: y1 },
        { x: x2, y: y2 },
        tipLeft,
        { x: x2, y: y2 },
        tipRight,
      ];
    }

    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
      tipLeft,
      { x: x2, y: y2 },
      tipRight,
    ];
  }

  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  const cx = Math.round((minX + maxX) / 2);
  const cy = Math.round((minY + maxY) / 2);

  if (tool === 'rect') {
    return [
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY },
      { x: minX, y: minY },
    ];
  }

  if (tool === 'triangle') {
    return [
      { x: cx, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY },
      { x: cx, y: minY },
    ];
  }

  if (tool === 'diamond') {
    return [
      { x: cx, y: minY },
      { x: maxX, y: cy },
      { x: cx, y: maxY },
      { x: minX, y: cy },
      { x: cx, y: minY },
    ];
  }

  if (tool === 'ellipse') {
    const rx = (maxX - minX) / 2;
    const ry = (maxY - minY) / 2;
    const steps = 40;
    const pts: SketchPoint[] = [];
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      pts.push({
        x: Math.round(Math.max(0, Math.min(VIEWBOX_W, cx + Math.cos(theta) * rx))),
        y: Math.round(Math.max(0, Math.min(VIEWBOX_H, cy + Math.sin(theta) * ry))),
      });
    }
    return pts;
  }

  return [start, end];
}

/**
 * Smart Shape Snap: converts rough hand-drawn lines,
 * rectangles, circles/ellipses, or triangles into crisp geometric vector points.
 */
function snapPointsToSmartShape(points: SketchPoint[]): SketchPoint[] {
  if (points.length < 5) return points;

  const first = points[0];
  const last = points[points.length - 1];
  let pathLen = 0;
  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;

  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    pathLen += Math.hypot(p1.x - p0.x, p1.y - p0.y);
    if (p1.x < minX) minX = p1.x;
    if (p1.x > maxX) maxX = p1.x;
    if (p1.y < minY) minY = p1.y;
    if (p1.y > maxY) maxY = p1.y;
  }

  const directDist = Math.hypot(last.x - first.x, last.y - first.y);
  const boxW = maxX - minX;
  const boxH = maxY - minY;
  const diag = Math.hypot(boxW, boxH);

  if (pathLen < 24 || diag < 18) return points;

  // 1. Straight Line (with horizontal/vertical 5-deg snap)
  if (directDist / pathLen >= 0.87) {
    let endX = last.x;
    let endY = last.y;
    if (Math.abs(endY - first.y) < Math.abs(endX - first.x) * 0.09) {
      endY = first.y;
    } else if (Math.abs(endX - first.x) < Math.abs(endY - first.y) * 0.09) {
      endX = first.x;
    }
    return [first, { x: endX, y: endY }];
  }

  // Closed loop check (Rectangle, Circle/Ellipse, or Triangle)
  const isClosed = directDist <= Math.max(48, diag * 0.36);
  if (!isClosed || boxW < 20 || boxH < 20) return points;

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = boxW / 2;
  const ry = boxH / 2;

  let radialErrSum = 0;
  let rectErrSum = 0;
  for (const p of points) {
    const normR = Math.hypot((p.x - cx) / rx, (p.y - cy) / ry);
    radialErrSum += Math.abs(normR - 1);

    const distToEdge = Math.min(
      Math.abs(p.x - minX) / rx,
      Math.abs(maxX - p.x) / rx,
      Math.abs(p.y - minY) / ry,
      Math.abs(maxY - p.y) / ry
    );
    rectErrSum += distToEdge;
  }

  const avgRadialErr = radialErrSum / points.length;
  const avgRectErr = rectErrSum / points.length;

  // 2. Circle / Ellipse
  if (avgRadialErr < avgRectErr && avgRadialErr < 0.26) {
    return buildGeometricShapePoints(
      'ellipse',
      { x: minX, y: minY },
      { x: maxX, y: maxY }
    );
  }

  // 3. Crisp Rectangle
  if (avgRectErr < 0.32) {
    return buildGeometricShapePoints(
      'rect',
      { x: minX, y: minY },
      { x: maxX, y: maxY }
    );
  }

  return points;
}

function buildSvgPath(points: SketchPoint[], smooth = false): string {
  if (!Array.isArray(points) || points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x} ${p.y} L ${p.x} ${p.y}`;
  }
  if (!smooth || points.length < 3) {
    const parts: string[] = new Array(points.length);
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      parts[i] = i === 0 ? `M ${pt.x} ${pt.y}` : `L ${pt.x} ${pt.y}`;
    }
    return parts.join(' ');
  }
  // Smooth quadratic Bezier curve interpolation for Calligraphy / Fountain ink
  const cmds: string[] = [`M ${points[0].x} ${points[0].y}`];
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i];
    const next = points[i + 1];
    const midX = Math.round((curr.x + next.x) * 0.5);
    const midY = Math.round((curr.y + next.y) * 0.5);
    cmds.push(`Q ${curr.x} ${curr.y} ${midX} ${midY}`);
  }
  const last = points[points.length - 1];
  cmds.push(`L ${last.x} ${last.y}`);
  return cmds.join(' ');
}

function computeStrokeBounds(stroke: SketchStroke): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (stroke.tool === 'text' || stroke.text) {
    const pt = stroke.points[0] || { x: 100, y: 100 };
    const fontSize = Math.max(14, stroke.width * 5);
    const estW = Math.max(40, (stroke.text || '').length * (fontSize * 0.58));
    const estH = fontSize * 1.25;
    return {
      minX: pt.x - 4,
      minY: pt.y - estH,
      maxX: pt.x + estW + 4,
      maxY: pt.y + 6,
    };
  }
  let minX = VIEWBOX_W;
  let minY = VIEWBOX_H;
  let maxX = 0;
  let maxY = 0;
  for (const pt of stroke.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  const pad = Math.max(6, Math.round(stroke.width / 2) + 4);
  return {
    minX: Math.max(0, minX - pad),
    minY: Math.max(0, minY - pad),
    maxX: Math.min(VIEWBOX_W, maxX + pad),
    maxY: Math.min(VIEWBOX_H, maxY + pad),
  };
}

function dashArrayFor(dash?: SketchDashKind, width = 3): string | undefined {
  if (dash === 'dashed') return `${Math.max(10, width * 3.2)} ${Math.max(6, width * 2)}`;
  if (dash === 'dotted') return `${Math.max(2, width * 0.8)} ${Math.max(6, width * 2.2)}`;
  return undefined;
}

interface Props {
  strokes: SketchStroke[];
  readOnly?: boolean;
  onChange: (nextStrokes: SketchStroke[]) => void;
}

export function SketchpadBlock({ strokes, readOnly, onChange }: Props) {
  const safeStrokes = useMemo(() => sanitizeSketchStrokes(strokes), [strokes]);
  const drawnStrokes = useMemo(
    () => safeStrokes.filter((s) => !s.isBgCarrier),
    [safeStrokes]
  );
  const bgMeta = useMemo(() => {
    const found = safeStrokes.find((s) => Boolean(s.bgImage));
    return {
      url: found?.bgImage ?? '',
      opacity: found?.bgOpacity ?? 0.85,
    };
  }, [safeStrokes]);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isEditLocked, setIsEditLocked] = useState(true);
  const effectiveReadOnly = readOnly || isEditLocked;
  const [inlineHeight, setInlineHeight] = useState<InlineCanvasHeight>('original');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const [color, setColor] = useState(BRUSH_COLORS[0]);
  const [brush, setBrush] = useState(3);
  const [activeTool, setActiveTool] = useState<ActiveToolMode>('pen');
  const [lastShapeTool, setLastShapeTool] = useState<SketchToolKind>('rect');
  const [showShapeMenu, setShowShapeMenu] = useState(false);
  const [dashKind, setDashKind] = useState<SketchDashKind>('solid');
  const [fillShapes, setFillShapes] = useState(false);
  const [smartShapes, setSmartShapes] = useState(false);
  const [paperKind, setPaperKind] = useState<CanvasPaperKind>('plain');
  const [revealedTapeSet, setRevealedTapeSet] = useState<Record<number, boolean>>({});
  const [showBgModal, setShowBgModal] = useState(false);
  const [bgUrlDraft, setBgUrlDraft] = useState('');

  // Undo / Redo history stacks
  const [historyPast, setHistoryPast] = useState<SketchStroke[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<SketchStroke[][]>([]);

  // Selection & Dragging state for 'select' tool
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const draggingSelectionRef = useRef<{
    idx: number;
    startPt: SketchPoint;
    origPoints: SketchPoint[];
  } | null>(null);

  // Pan dragging ref
  const draggingPanRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origPan: { x: number; y: number };
  } | null>(null);

  // Canvas Text / Sticky Label Placement Modal
  const [textDraftModal, setTextDraftModal] = useState<{
    pt: SketchPoint;
    text: string;
    editIdx: number | null;
  } | null>(null);

  // Straight-Edge Snap Ruler Overlay
  const [rulerOpen, setRulerOpen] = useState(false);
  const [rulerAngle, setRulerAngle] = useState(0); // degrees (-90..90)
  const [rulerY, setRulerY] = useState(250);

  // Ephemeral Laser Pointer trails
  const [laserTrails, setLaserTrails] = useState<LaserTrail[]>([]);

  // Cursor coordinate readout in status bar
  const [cursorCoords, setCursorCoords] = useState<SketchPoint | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const activePointsRef = useRef<SketchPoint[]>([]);
  const shapeStartPtRef = useRef<SketchPoint | null>(null);
  const livePathRef = useRef<SVGPathElement | null>(null);

  const flashStatus = useCallback((msg: string) => {
    setStatusFeedback(msg);
    window.setTimeout(() => {
      setStatusFeedback((cur) => (cur === msg ? null : cur));
    }, 2200);
  }, []);

  // Automatically fade out ephemeral laser pointer trails
  useEffect(() => {
    if (laserTrails.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setLaserTrails((prev) => prev.filter((t) => now - t.createdAt < 1500));
    }, 180);
    return () => window.clearInterval(timer);
  }, [laserTrails.length]);

  // Close Full Screen on Escape when no sub-popover is open
  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !textDraftModal && !showBgModal && !showShapeMenu) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen, textDraftModal, showBgModal, showShapeMenu]);

  const commitWithBg = useCallback(
    (
      nextDrawn: SketchStroke[],
      nextBgUrl = bgMeta.url,
      nextBgOpacity = bgMeta.opacity,
      recordHistory = true
    ) => {
      if (recordHistory) {
        setHistoryPast((prev) => [...prev.slice(-35), drawnStrokes]);
        setHistoryFuture([]);
      }
      const cleanDrawn = nextDrawn.map(
        ({ bgImage, bgOpacity, isBgCarrier, ...rest }) => rest
      );
      if (!nextBgUrl) {
        onChange(cleanDrawn);
        return;
      }
      if (cleanDrawn.length === 0) {
        onChange([
          {
            color: BRUSH_COLORS[0],
            width: 1,
            points: [{ x: 0, y: 0 }],
            bgImage: nextBgUrl,
            bgOpacity: nextBgOpacity,
            isBgCarrier: true,
          },
        ]);
        return;
      }
      const [first, ...rest] = cleanDrawn;
      onChange([
        {
          ...first,
          bgImage: nextBgUrl,
          bgOpacity: nextBgOpacity,
        },
        ...rest,
      ]);
    },
    [bgMeta.opacity, bgMeta.url, drawnStrokes, onChange]
  );

  const handleUndo = useCallback(() => {
    if (readOnly || historyPast.length === 0) {
      if (!readOnly && drawnStrokes.length > 0 && historyPast.length === 0) {
        setHistoryFuture((f) => [drawnStrokes, ...f.slice(0, 35)]);
        commitWithBg(drawnStrokes.slice(0, -1), bgMeta.url, bgMeta.opacity, false);
      }
      return;
    }
    const prevStrokes = historyPast[historyPast.length - 1];
    setHistoryPast((p) => p.slice(0, -1));
    setHistoryFuture((f) => [drawnStrokes, ...f.slice(0, 35)]);
    setSelectedIdx(null);
    commitWithBg(prevStrokes, bgMeta.url, bgMeta.opacity, false);
  }, [bgMeta.opacity, bgMeta.url, commitWithBg, drawnStrokes, historyPast, readOnly]);

  const handleRedo = useCallback(() => {
    if (readOnly || historyFuture.length === 0) return;
    const nextStrokes = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((p) => [...p.slice(-35), drawnStrokes]);
    setSelectedIdx(null);
    commitWithBg(nextStrokes, bgMeta.url, bgMeta.opacity, false);
  }, [bgMeta.opacity, bgMeta.url, commitWithBg, drawnStrokes, historyFuture, readOnly]);

  const resetViewToOriginal = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const hasTapeStrokes = useMemo(
    () => drawnStrokes.some((s) => s.tool === 'tape'),
    [drawnStrokes]
  );

  const stats = useMemo(() => {
    let shapes = 0;
    let labels = 0;
    let ink = 0;
    for (const s of drawnStrokes) {
      if (s.tool === 'text' || s.text) labels++;
      else if (s.tool && GEOMETRIC_TOOLS.has(s.tool)) shapes++;
      else ink++;
    }
    return { total: drawnStrokes.length, ink, shapes, labels };
  }, [drawnStrokes]);

  const effectiveStrokeWidth = (tool: SketchToolKind, baseWidth: number): number => {
    if (tool === 'highlighter') return Math.max(14, baseWidth * 4);
    if (tool === 'tape') return Math.max(22, baseWidth * 6);
    if (tool === 'calligraphy') return Math.max(2, Math.round(baseWidth * 1.35));
    return baseWidth;
  };

  // Current viewBox accounting for Zoom & Pan
  const viewBoxString = useMemo(() => {
    const vw = VIEWBOX_W / zoom;
    const vh = VIEWBOX_H / zoom;
    const vx = (VIEWBOX_W - vw) / 2 - pan.x;
    const vy = (VIEWBOX_H - vh) / 2 - pan.y;
    return `${Math.round(vx)} ${Math.round(vy)} ${Math.round(vw)} ${Math.round(vh)}`;
  }, [zoom, pan]);

  const pointFrom = (event: PointerEvent<SVGSVGElement>): SketchPoint | null => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const vw = VIEWBOX_W / zoom;
    const vh = VIEWBOX_H / zoom;
    const vx = (VIEWBOX_W - vw) / 2 - pan.x;
    const vy = (VIEWBOX_H - vh) / 2 - pan.y;

    const nx = vx + ((event.clientX - rect.left) / rect.width) * vw;
    const ny = vy + ((event.clientY - rect.top) / rect.height) * vh;
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null;
    let pt = {
      x: Math.round(Math.max(0, Math.min(VIEWBOX_W, nx))),
      y: Math.round(Math.max(0, Math.min(VIEWBOX_H, ny))),
    };

    // If Straight-Edge Ruler is open and user is drawing with pen/highlighter near ruler line, snap along ruler edge!
    if (
      rulerOpen &&
      (activeTool === 'pen' ||
        activeTool === 'calligraphy' ||
        activeTool === 'highlighter')
    ) {
      const rad = (rulerAngle * Math.PI) / 180;
      const cx = VIEWBOX_W / 2;
      const cy = rulerY;
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      const perpDist = -dx * Math.sin(rad) + dy * Math.cos(rad);
      if (Math.abs(perpDist) <= 44) {
        const along = dx * Math.cos(rad) + dy * Math.sin(rad);
        const edgeOffset = perpDist >= 0 ? 18 : -18;
        pt = {
          x: Math.round(
            Math.max(
              0,
              Math.min(
                VIEWBOX_W,
                cx + along * Math.cos(rad) - edgeOffset * Math.sin(rad)
              )
            )
          ),
          y: Math.round(
            Math.max(
              0,
              Math.min(
                VIEWBOX_H,
                cy + along * Math.sin(rad) + edgeOffset * Math.cos(rad)
              )
            )
          ),
        };
      }
    }

    return pt;
  };

  const eraseStrokeNearPoint = (pt: SketchPoint, precisionPointMode = false) => {
    const hitRadius = precisionPointMode ? 12 : 20;
    if (!precisionPointMode) {
      const next = drawnStrokes.filter((stroke) => {
        if (stroke.tool === 'text' || stroke.text) {
          const b = computeStrokeBounds(stroke);
          return !(pt.x >= b.minX && pt.x <= b.maxX && pt.y >= b.minY && pt.y <= b.maxY);
        }
        return !stroke.points.some(
          (sp) => Math.hypot(sp.x - pt.x, sp.y - pt.y) <= hitRadius + stroke.width
        );
      });
      if (next.length !== drawnStrokes.length) {
        setSelectedIdx(null);
        commitWithBg(next);
      }
      return;
    }

    // Precision Point Eraser: splits freehand strokes where the eraser passes through
    let mutated = false;
    const next: SketchStroke[] = [];
    for (const stroke of drawnStrokes) {
      if (stroke.tool === 'text' || (stroke.tool && GEOMETRIC_TOOLS.has(stroke.tool))) {
        const hit = stroke.points.some(
          (sp) => Math.hypot(sp.x - pt.x, sp.y - pt.y) <= hitRadius + stroke.width
        );
        if (hit) {
          mutated = true;
        } else {
          next.push(stroke);
        }
        continue;
      }
      let currentRun: SketchPoint[] = [];
      let strokeTouched = false;
      for (const sp of stroke.points) {
        if (Math.hypot(sp.x - pt.x, sp.y - pt.y) <= hitRadius + stroke.width * 0.6) {
          strokeTouched = true;
          mutated = true;
          if (currentRun.length >= 2) {
            next.push({ ...stroke, points: currentRun });
          }
          currentRun = [];
        } else {
          currentRun.push(sp);
        }
      }
      if (!strokeTouched) {
        next.push(stroke);
      } else if (currentRun.length >= 2) {
        next.push({ ...stroke, points: currentRun });
      }
    }
    if (mutated) {
      setSelectedIdx(null);
      commitWithBg(next);
    }
  };

  const findStrokeAtPoint = (pt: SketchPoint): number | null => {
    for (let i = drawnStrokes.length - 1; i >= 0; i--) {
      const s = drawnStrokes[i];
      const b = computeStrokeBounds(s);
      if (pt.x >= b.minX && pt.x <= b.maxX && pt.y >= b.minY && pt.y <= b.maxY) {
        if (s.tool === 'text' || (s.tool && CLOSED_SHAPE_TOOLS.has(s.tool))) {
          return i;
        }
        const nearPt = s.points.some(
          (sp) => Math.hypot(sp.x - pt.x, sp.y - pt.y) <= Math.max(18, s.width + 12)
        );
        if (nearPt) return i;
      }
    }
    return null;
  };

  const updateLivePathDom = (points: SketchPoint[]) => {
    const pathEl = livePathRef.current;
    if (!pathEl) return;
    if (
      points.length === 0 ||
      activeTool === 'eraser' ||
      activeTool === 'pixel_eraser' ||
      activeTool === 'select' ||
      activeTool === 'pan' ||
      activeTool === 'text'
    ) {
      pathEl.setAttribute('d', '');
      pathEl.setAttribute('fill', 'none');
      return;
    }

    if (activeTool === 'laser') {
      pathEl.setAttribute('stroke', '#ef4444');
      pathEl.setAttribute('stroke-width', '5');
      pathEl.setAttribute('stroke-opacity', '0.92');
      pathEl.removeAttribute('stroke-dasharray');
      pathEl.setAttribute('fill', 'none');
      pathEl.setAttribute('d', buildSvgPath(points, true));
      return;
    }

    const drawTool: SketchToolKind = activeTool;
    const w = effectiveStrokeWidth(drawTool, brush);
    pathEl.setAttribute('stroke', color);
    pathEl.setAttribute('stroke-width', String(w));
    pathEl.setAttribute(
      'stroke-opacity',
      drawTool === 'highlighter' ? '0.36' : drawTool === 'tape' ? '0.94' : '1'
    );
    const da = dashArrayFor(dashKind, w);
    if (da && drawTool !== 'highlighter' && drawTool !== 'tape') {
      pathEl.setAttribute('stroke-dasharray', da);
    } else {
      pathEl.removeAttribute('stroke-dasharray');
    }
    if (fillShapes && CLOSED_SHAPE_TOOLS.has(drawTool)) {
      pathEl.setAttribute('fill', color);
      pathEl.setAttribute('fill-opacity', '0.16');
    } else {
      pathEl.setAttribute('fill', 'none');
    }
    pathEl.setAttribute('d', buildSvgPath(points, drawTool === 'calligraphy'));
  };

  const finishStroke = (event?: PointerEvent<SVGSVGElement>, commit = true) => {
    if (draggingPanRef.current) {
      draggingPanRef.current = null;
      return;
    }
    if (draggingSelectionRef.current) {
      draggingSelectionRef.current = null;
      return;
    }

    const pointerId = activePointerIdRef.current;
    if (pointerId === null) return;
    if (event && event.pointerId !== pointerId) return;

    if (event) {
      try {
        if (event.currentTarget.hasPointerCapture?.(pointerId)) {
          event.currentTarget.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore browser capture release quirks
      }
    }

    const rawPts = activePointsRef.current;
    activePointerIdRef.current = null;
    activePointsRef.current = [];
    shapeStartPtRef.current = null;
    updateLivePathDom([]);

    if (activeTool === 'laser') {
      if (rawPts.length > 1) {
        setLaserTrails((prev) => [
          ...prev,
          { id: Date.now() + Math.random(), points: rawPts, createdAt: Date.now() },
        ]);
      }
      return;
    }

    if (
      commit &&
      rawPts.length > 0 &&
      !readOnly &&
      activeTool !== 'eraser' &&
      activeTool !== 'pixel_eraser' &&
      activeTool !== 'select' &&
      activeTool !== 'pan' &&
      activeTool !== 'text'
    ) {
      const drawTool: SketchToolKind = activeTool;
      const isGeom = GEOMETRIC_TOOLS.has(drawTool);
      const finalPts =
        !isGeom && smartShapes && drawTool !== 'tape'
          ? snapPointsToSmartShape(rawPts)
          : rawPts;
      const next: SketchStroke[] = [
        ...drawnStrokes.slice(-(MAX_STROKES - 1)),
        {
          color,
          width: effectiveStrokeWidth(drawTool, brush),
          points: finalPts,
          ...(drawTool !== 'pen' ? { tool: drawTool } : {}),
          ...(dashKind !== 'solid' && drawTool !== 'highlighter' && drawTool !== 'tape'
            ? { dash: dashKind }
            : {}),
          ...(fillShapes && CLOSED_SHAPE_TOOLS.has(drawTool) ? { filled: true } : {}),
        },
      ];
      commitWithBg(next);
    }
  };

  const cyclePaperKind = () => {
    const order: CanvasPaperKind[] = [
      'plain',
      'grid',
      'dots',
      'ruled',
      'isometric',
      'cornell',
    ];
    const nextIdx = (order.indexOf(paperKind) + 1) % order.length;
    setPaperKind(order[nextIdx]);
  };

  const handleExportSvg = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const rawSvg = serializer.serializeToString(svgEl);
    const blob = new Blob([rawSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jivanlekh-sketch-${Date.now()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    flashStatus('Exported SVG');
  };

  const handleExportPng = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const rawSvg = serializer.serializeToString(svgEl);
    const svgBlob = new Blob([rawSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = VIEWBOX_W * 2;
      canvas.height = VIEWBOX_H * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `jivanlekh-sketch-${Date.now()}.png`;
        a.click();
        flashStatus('Exported PNG');
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const handleDeleteSelected = () => {
    if (readOnly || selectedIdx === null || !drawnStrokes[selectedIdx]) return;
    const next = drawnStrokes.filter((_, i) => i !== selectedIdx);
    setSelectedIdx(null);
    commitWithBg(next);
  };

  const handleDuplicateSelected = () => {
    if (readOnly || selectedIdx === null || !drawnStrokes[selectedIdx]) return;
    const target = drawnStrokes[selectedIdx];
    const shifted: SketchStroke = {
      ...target,
      points: target.points.map((pt) => ({
        x: Math.min(VIEWBOX_W, pt.x + 24),
        y: Math.min(VIEWBOX_H, pt.y + 24),
      })),
    };
    const next = [...drawnStrokes, shifted];
    commitWithBg(next);
    setSelectedIdx(next.length - 1);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (readOnly) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedo();
      return;
    }
    if (
      (e.key === 'Delete' || e.key === 'Backspace') &&
      selectedIdx !== null &&
      !textDraftModal &&
      !showBgModal
    ) {
      e.preventDefault();
      handleDeleteSelected();
    }
  };

  const handleWheel = (e: WheelEvent<SVGSVGElement>) => {
    if (!e.ctrlKey && !e.metaKey && !isFullscreen) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Math.max(0.5, Math.min(3, Number((z * factor).toFixed(2)))));
  };

  const selectedStroke =
    selectedIdx !== null && drawnStrokes[selectedIdx]
      ? drawnStrokes[selectedIdx]
      : null;
  const selectedBounds = useMemo(
    () => (selectedStroke ? computeStrokeBounds(selectedStroke) : null),
    [selectedStroke]
  );

  const isGeometricActive =
    typeof activeTool === 'string' &&
    GEOMETRIC_TOOLS.has(activeTool as SketchToolKind);

  const inlineHeightClass =
    inlineHeight === 'compact'
      ? 'h-40 sm:h-44'
      : inlineHeight === 'tall'
        ? 'h-72 sm:h-96'
        : 'h-52 sm:h-64';

  const sketchpadShell = (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      data-no-drawer-swipe="true"
      data-sketchpad-root="true"
      className={`${
        isFullscreen
          ? 'fixed inset-2 sm:inset-4 z-50 shadow-2xl flex flex-col'
          : 'my-1.5 relative flex flex-col'
      } rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 backdrop-blur-md p-2.5 gap-2 outline-none overflow-hidden`}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Left: Brand Title + Live Stroke / Shape / Label Stats */}
        <div className="flex items-center gap-1.5 min-w-0">
          <Pencil className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
            Vector Sketchpad
          </span>
          <span className="text-[10.5px] font-medium text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
            · {stats.total} {stats.total === 1 ? 'element' : 'elements'}
            {stats.shapes > 0 ? ` (${stats.shapes} shapes)` : ''}
            {stats.labels > 0 ? ` (${stats.labels} labels)` : ''}
          </span>
          {bgMeta.url && (
            <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
              Slide Overlay
            </span>
          )}
          {statusFeedback && (
            <span className="text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
              · {statusFeedback}
            </span>
          )}
        </div>

        {/* Right: Primary Tools, Shapes, Colors, Zoom, Export & Full Screen / Edit-Lock Toggle */}
        <div className="flex flex-wrap items-center gap-1">
          {!effectiveReadOnly && (
            <>
              {/* Tool Segmented Switcher */}
              <div className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex-wrap">
                <button
                  type="button"
                  title="Select, move, recolor, duplicate, or delete drawn elements"
                  onClick={() => setActiveTool('select')}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'select'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <MousePointer className="w-2.5 h-2.5" />
                  <span className="hidden sm:inline">Select</span>
                </button>
                <button
                  type="button"
                  title="Smooth Vector Ink Pen"
                  onClick={() => {
                    setSelectedIdx(null);
                    setActiveTool('pen');
                  }}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'pen'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Pencil className="w-2.5 h-2.5" />
                  Pen
                </button>
                <button
                  type="button"
                  title="Smooth Fountain / Calligraphy Pen"
                  onClick={() => {
                    setSelectedIdx(null);
                    setActiveTool('calligraphy');
                  }}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'calligraphy'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  Ink
                </button>
                <button
                  type="button"
                  title="Translucent Highlighter Marker"
                  onClick={() => {
                    setSelectedIdx(null);
                    setActiveTool('highlighter');
                  }}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'highlighter'
                      ? 'bg-amber-500 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Highlighter className="w-2.5 h-2.5" />
                  Marker
                </button>
                <button
                  type="button"
                  title="Study Masking Tape (draw over answers/labels, tap tape to peek/cover)"
                  onClick={() => {
                    setSelectedIdx(null);
                    setActiveTool('tape');
                  }}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'tape'
                      ? 'bg-purple-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  Tape
                </button>
                <button
                  type="button"
                  title="Canvas Text Label (click anywhere on canvas to type)"
                  onClick={() => {
                    setSelectedIdx(null);
                    setActiveTool('text');
                  }}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'text'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Type className="w-2.5 h-2.5" />
                  Text
                </button>
                <button
                  type="button"
                  title="Presentation Laser Pointer (temporary glowing trail that fades out)"
                  onClick={() => {
                    setSelectedIdx(null);
                    setActiveTool('laser');
                  }}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'laser'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Flame className="w-2.5 h-2.5" />
                  <span className="hidden md:inline">Laser</span>
                </button>
                <button
                  type="button"
                  title={
                    activeTool === 'eraser'
                      ? 'Whole-Stroke Eraser (click again for Precision Point Eraser)'
                      : activeTool === 'pixel_eraser'
                        ? 'Precision Point Eraser active (click to switch to Whole-Stroke Eraser)'
                        : 'Eraser (click to toggle Stroke / Precision Point Eraser)'
                  }
                  onClick={() => {
                    setSelectedIdx(null);
                    setActiveTool((cur) =>
                      cur === 'eraser' ? 'pixel_eraser' : 'eraser'
                    );
                  }}
                  className={`h-6 px-1.5 rounded-md text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    activeTool === 'eraser' || activeTool === 'pixel_eraser'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Eraser className="w-2.5 h-2.5" />
                  {activeTool === 'pixel_eraser' && (
                    <span className="text-[9.5px]">Pt</span>
                  )}
                </button>
              </div>

              {/* Direct Geometric Shapes Menu + Auto-Snap Toggle */}
              <div className="relative inline-flex items-center">
                <button
                  type="button"
                  title="Draw geometric shapes (Line, Arrow, Double Arrow, Rectangle, Circle, Triangle, Diamond)"
                  onClick={() => {
                    if (!isGeometricActive) {
                      setActiveTool(lastShapeTool);
                    }
                    setShowShapeMenu((v) => !v);
                  }}
                  className={`h-6 px-1.5 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    isGeometricActive || showShapeMenu
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Shapes className="w-3 h-3" />
                  <span>
                    {isGeometricActive
                      ? activeTool === 'double_arrow'
                        ? '2-Arrow'
                        : activeTool.charAt(0).toUpperCase() + activeTool.slice(1)
                      : 'Shapes'}
                  </span>
                </button>

                {showShapeMenu && (
                  <div className="absolute left-0 top-full mt-1 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2 z-40 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Geometric Shapes
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowShapeMenu(false)}
                        className="text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'line', label: 'Line', icon: Minus },
                          { id: 'arrow', label: 'Arrow', icon: ArrowRight },
                          { id: 'double_arrow', label: '2-Way Arrow', icon: MoveHorizontal },
                          { id: 'rect', label: 'Rectangle', icon: Square },
                          { id: 'ellipse', label: 'Circle / Oval', icon: Circle },
                          { id: 'triangle', label: 'Triangle', icon: Triangle },
                          { id: 'diamond', label: 'Diamond', icon: Diamond },
                        ] as const
                      ).map((sh) => {
                        const Icon = sh.icon;
                        const active = activeTool === sh.id;
                        return (
                          <button
                            key={sh.id}
                            type="button"
                            onClick={() => {
                              setLastShapeTool(sh.id);
                              setActiveTool(sh.id);
                              setShowShapeMenu(false);
                            }}
                            className={`h-7 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                              active
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                            }`}
                          >
                            <Icon className="w-3 h-3 shrink-0" />
                            <span className="truncate">{sh.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Stroke Dash Style & Fill Options */}
                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-semibold text-slate-500">
                          Stroke Style
                        </span>
                        <div className="inline-flex rounded-md bg-slate-100 dark:bg-slate-800 p-0.5">
                          {(['solid', 'dashed', 'dotted'] as const).map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => setDashKind(d)}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold capitalize ${
                                dashKind === d
                                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                                  : 'text-slate-500'
                              }`}
                            >
                              {d}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setFillShapes((v) => !v)}
                          className={`h-6 px-2 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 ${
                            fillShapes
                              ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <PaintBucket className="w-3 h-3" />
                          <span>Fill Shapes</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSmartShapes((v) => !v)}
                          title="Auto-snap freehand pen strokes into crisp lines, circles, or rectangles"
                          className={`h-6 px-2 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 ${
                            smartShapes
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Auto-Snap</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Straight-Edge Snap Ruler Toggle */}
              <button
                type="button"
                title="Toggle rotatable Straight-Edge Snap Ruler on canvas"
                onClick={() => setRulerOpen((v) => !v)}
                className={`h-6 px-1.5 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  rulerOpen
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Ruler className="w-3 h-3" />
                <span className="hidden sm:inline">Ruler</span>
              </button>

              {/* Background Image / Slide Overlay Button */}
              <button
                type="button"
                title="Insert background slide, diagram, or image to annotate over"
                onClick={() => {
                  setBgUrlDraft(bgMeta.url.startsWith('data:') ? '' : bgMeta.url);
                  setShowBgModal((v) => !v);
                }}
                className={`h-6 px-1.5 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  bgMeta.url || showBgModal
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                <ImagePlus className="w-3 h-3" />
                <span className="hidden sm:inline">Overlay</span>
              </button>
            </>
          )}

          {/* Paper Template Cycler (Plain / Grid / Dots / Ruled / Isometric / Cornell) */}
          <button
            type="button"
            title={`Canvas template: ${paperKind} (click to cycle)`}
            onClick={cyclePaperKind}
            className="h-6 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 capitalize"
          >
            <Grid className="w-3 h-3" />
            {paperKind}
          </button>

          {hasTapeStrokes && (
            <button
              type="button"
              title="Reveal or cover all Study Masking Tape strokes"
              onClick={() => {
                const anyHidden = drawnStrokes.some(
                  (s, idx) => s.tool === 'tape' && !revealedTapeSet[idx]
                );
                if (anyHidden) {
                  const next: Record<number, boolean> = {};
                  drawnStrokes.forEach((s, idx) => {
                    if (s.tool === 'tape') next[idx] = true;
                  });
                  setRevealedTapeSet(next);
                } else {
                  setRevealedTapeSet({});
                }
              }}
              className="h-6 px-1.5 rounded-md border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/40 text-[10.5px] font-semibold text-purple-700 dark:text-purple-300 inline-flex items-center gap-1"
            >
              {drawnStrokes.some((s, idx) => s.tool === 'tape' && !revealedTapeSet[idx]) ? (
                <>
                  <Eye className="w-3 h-3" />
                  Peek Tape
                </>
              ) : (
                <>
                  <EyeOff className="w-3 h-3" />
                  Cover Tape
                </>
              )}
            </button>
          )}

          {!readOnly && (
            <>
              {/* Color Palette + Native Custom Color Input */}
              <div className="flex items-center gap-1 px-0.5">
                {BRUSH_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Brush color ${c}`}
                    onClick={() => {
                      setColor(c);
                      if (selectedIdx !== null && drawnStrokes[selectedIdx]) {
                        const next = drawnStrokes.map((st, idx) =>
                          idx === selectedIdx ? { ...st, color: c } : st
                        );
                        commitWithBg(next);
                      }
                    }}
                    className={`w-3.5 h-3.5 rounded-full border border-black/15 transition-transform ${
                      color === c ? 'ring-2 ring-emerald-500 scale-115' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <label
                  title="Custom ink color"
                  className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 overflow-hidden cursor-pointer shrink-0 flex items-center justify-center"
                  style={{ backgroundColor: color }}
                >
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => {
                      const nextColor = e.target.value;
                      setColor(nextColor);
                      if (selectedIdx !== null && drawnStrokes[selectedIdx]) {
                        const next = drawnStrokes.map((st, idx) =>
                          idx === selectedIdx ? { ...st, color: nextColor } : st
                        );
                        commitWithBg(next);
                      }
                    }}
                    className="sr-only"
                  />
                </label>
              </div>

              {/* Stroke Thickness Selector */}
              <select
                aria-label="Brush size"
                value={brush}
                onChange={(e) => {
                  const nextW = Number(e.target.value) || 3;
                  setBrush(nextW);
                  if (selectedIdx !== null && drawnStrokes[selectedIdx]) {
                    const next = drawnStrokes.map((st, idx) =>
                      idx === selectedIdx ? { ...st, width: nextW } : st
                    );
                    commitWithBg(next);
                  }
                }}
                className="h-6 px-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[10.5px] font-medium text-slate-700 dark:text-slate-200"
              >
                <option value={1}>1px Hairline</option>
                <option value={2}>2px Fine</option>
                <option value={3}>3px Medium</option>
                <option value={5}>5px Bold</option>
                <option value={8}>8px Thick</option>
                <option value={12}>12px Heavy</option>
              </select>

              {/* Undo / Redo / Clear */}
              <div className="inline-flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-700 pl-1">
                <button
                  type="button"
                  disabled={drawnStrokes.length === 0 && historyPast.length === 0}
                  onClick={handleUndo}
                  title="Undo (Ctrl+Z)"
                  className="w-6 h-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-35 flex items-center justify-center"
                >
                  <Undo2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={historyFuture.length === 0}
                  onClick={handleRedo}
                  title="Redo (Ctrl+Y)"
                  className="w-6 h-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-35 flex items-center justify-center"
                >
                  <Redo2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={drawnStrokes.length === 0}
                  title="Clear canvas"
                  onClick={() => {
                    setRevealedTapeSet({});
                    setSelectedIdx(null);
                    commitWithBg([]);
                  }}
                  className="w-6 h-6 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 disabled:opacity-35 flex items-center justify-center"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </>
          )}

          {/* Zoom, Pan & Reset to Original View (100%) */}
          <div className="inline-flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-700 pl-1">
            {!effectiveReadOnly && (
              <button
                type="button"
                title="Pan / Hand tool (drag to move around zoomed canvas)"
                onClick={() =>
                  setActiveTool((cur) => (cur === 'pan' ? 'pen' : 'pan'))
                }
                className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                  activeTool === 'pan'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                <Hand className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              title="Zoom out"
              onClick={() =>
                setZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))))
              }
              className="w-6 h-6 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              type="button"
              title="Reset zoom and pan to original 100% view"
              onClick={resetViewToOriginal}
              className="h-6 px-1 rounded-md text-[10.5px] font-mono tabular-nums text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              title="Zoom in"
              onClick={() =>
                setZoom((z) => Math.min(3, Number((z + 0.2).toFixed(2))))
              }
              className="w-6 h-6 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>

          {/* Export SVG/PNG, Full Screen & Edit-Lock Toggle */}
          <div className="inline-flex items-center gap-1 border-l border-slate-200 dark:border-slate-700 pl-1">
            <button
              type="button"
              title="Export vector SVG drawing"
              onClick={handleExportSvg}
              className="w-6 h-6 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center"
            >
              <Download className="w-3 h-3" />
            </button>
            <button
              type="button"
              title={
                isFullscreen
                  ? 'Return to original inline size (Esc)'
                  : 'Open Vector Sketchpad in full screen'
              }
              onClick={() => setIsFullscreen((v) => !v)}
              className={`h-6 px-2 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                isFullscreen
                  ? 'border-purple-500 bg-purple-600 text-white shadow-2xs'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-purple-50 dark:hover:bg-purple-950/40 hover:text-purple-700 dark:hover:text-purple-300'
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3 h-3" />
                  <span className="hidden sm:inline">Original</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3 h-3" />
                  <span className="hidden sm:inline">Full Screen</span>
                </>
              )}
            </button>

            {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  setIsEditLocked((prev) => {
                    const next = !prev;
                    if (next) {
                      setSelectedIdx(null);
                      setShowShapeMenu(false);
                      setShowBgModal(false);
                      setTextDraftModal(null);
                      setRulerOpen(false);
                    }
                    return next;
                  });
                }}
                title={
                  isEditLocked
                    ? 'Sketchpad is edit-locked (prevents accidental drawing on scroll) — tap to unlock drawing tools'
                    : 'Lock sketchpad drawing tools'
                }
                className={`h-6 px-2 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  isEditLocked
                    ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                    : 'border-purple-500/40 bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300'
                }`}
              >
                {isEditLocked ? (
                  <>
                    <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                    <span className="hidden sm:inline">Locked</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                    <span className="hidden sm:inline">Unlocked</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Selected Element Contextual Inspector Bar */}
      {selectedStroke && !effectiveReadOnly && (
        <div className="px-2.5 py-1.5 rounded-lg border border-sky-200 dark:border-sky-900/70 bg-sky-50/80 dark:bg-sky-950/40 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
              Selected {selectedStroke.tool || 'Stroke'}
            </span>
            {selectedStroke.text && (
              <button
                type="button"
                onClick={() =>
                  setTextDraftModal({
                    pt: selectedStroke.points[0] || { x: 100, y: 100 },
                    text: selectedStroke.text || '',
                    editIdx: selectedIdx,
                  })
                }
                className="h-6 px-2 rounded bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 text-[10.5px] font-semibold text-sky-700 dark:text-sky-300"
              >
                Edit Text
              </button>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleDuplicateSelected}
              className="h-6 px-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              Duplicate
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              className="h-6 px-2 rounded bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-[10.5px] font-semibold text-rose-600 dark:text-rose-300 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              Delete
            </button>
            <button
              type="button"
              onClick={() => setSelectedIdx(null)}
              className="h-6 px-1.5 rounded text-[10.5px] text-slate-500 hover:text-slate-700"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Straight-Edge Snap Ruler Controls Bar */}
      {rulerOpen && !effectiveReadOnly && (
        <div className="px-2.5 py-1 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
          <div className="flex items-center gap-2">
            <Ruler className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span className="font-semibold text-amber-800 dark:text-amber-200">
              Snap Ruler ({rulerAngle}°)
            </span>
            <span className="text-[10px] text-amber-700/80 dark:text-amber-300/70">
              Draw near the ruler edge to snap straight lines at {rulerAngle}°
            </span>
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            {([-45, -30, -15, 0, 15, 30, 45, 90] as const).map((ang) => (
              <button
                key={ang}
                type="button"
                onClick={() => setRulerAngle(ang)}
                className={`h-5 px-1.5 rounded text-[10px] font-semibold tabular-nums ${
                  rulerAngle === ang
                    ? 'bg-amber-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                {ang}°
              </button>
            ))}
            <input
              type="range"
              min={50}
              max={450}
              value={rulerY}
              onChange={(e) => setRulerY(Number(e.target.value))}
              title="Move ruler vertically"
              className="w-20 accent-amber-600"
            />
          </div>
        </div>
      )}

      {/* Slide / Image Overlay Configuration Bar */}
      {showBgModal && !effectiveReadOnly && (
        <div className="p-2 rounded-lg border border-indigo-200 dark:border-indigo-900/70 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-2 text-xs shrink-0">
          <label className="h-7 px-2.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
            <ImagePlus className="w-3 h-3" />
            <span>Upload Slide / Image</span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const dataUrl = await compressImageFileToDataUrl(file);
                  commitWithBg(drawnStrokes, dataUrl, bgMeta.opacity);
                } catch {
                  // Ignore invalid file
                }
              }}
            />
          </label>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (bgUrlDraft.trim()) {
                commitWithBg(drawnStrokes, bgUrlDraft.trim(), bgMeta.opacity);
              }
            }}
            className="flex-1 min-w-[180px] flex items-center gap-1"
          >
            <input
              type="text"
              value={bgUrlDraft}
              onChange={(e) => setBgUrlDraft(e.target.value)}
              placeholder="Or paste image / diagram URL…"
              className="flex-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px]"
            />
            <button
              type="submit"
              className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Set URL
            </button>
          </form>

          {bgMeta.url && (
            <div className="flex items-center gap-1.5">
              <span className="text-[10.5px] text-slate-500">Opacity</span>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={bgMeta.opacity}
                onChange={(e) =>
                  commitWithBg(drawnStrokes, bgMeta.url, Number(e.target.value))
                }
                className="w-20 accent-indigo-600"
              />
              <button
                type="button"
                onClick={() => commitWithBg(drawnStrokes, '', 0.85)}
                className="h-6 px-2 rounded-md bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 text-[10.5px] font-semibold inline-flex items-center gap-0.5"
              >
                <X className="w-3 h-3" />
                Remove Image
              </button>
            </div>
          )}
        </div>
      )}

      {/* Text Label Input Bar (when placing or editing a text label on canvas) */}
      {textDraftModal && !effectiveReadOnly && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const clean = textDraftModal.text.trim();
            if (clean) {
              if (
                textDraftModal.editIdx !== null &&
                drawnStrokes[textDraftModal.editIdx]
              ) {
                const next = drawnStrokes.map((st, idx) =>
                  idx === textDraftModal.editIdx
                    ? { ...st, text: clean, color, width: brush }
                    : st
                );
                commitWithBg(next);
              } else {
                const next: SketchStroke[] = [
                  ...drawnStrokes.slice(-(MAX_STROKES - 1)),
                  {
                    tool: 'text',
                    text: clean,
                    color,
                    width: brush,
                    points: [textDraftModal.pt],
                  },
                ];
                commitWithBg(next);
              }
            }
            setTextDraftModal(null);
          }}
          className="p-2 rounded-lg border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 flex items-center gap-2 shrink-0"
        >
          <Type className="w-3.5 h-3.5 text-teal-600 shrink-0" />
          <input
            type="text"
            autoFocus
            value={textDraftModal.text}
            onChange={(e) =>
              setTextDraftModal((prev) =>
                prev ? { ...prev, text: e.target.value } : null
              )
            }
            placeholder="Type canvas label text and press Enter…"
            className="flex-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs outline-none"
          />
          <button
            type="submit"
            className="h-7 px-2.5 rounded-md bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
          >
            {textDraftModal.editIdx !== null ? 'Update Label' : 'Add Label'}
          </button>
          <button
            type="button"
            onClick={() => setTextDraftModal(null)}
            className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-500"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Main Vector SVG Canvas */}
      <div
        className={`relative ${
          isFullscreen ? 'flex-1 min-h-0 flex flex-col' : ''
        }`}
      >
        <svg
          ref={svgRef}
          viewBox={viewBoxString}
          role="img"
          aria-label="Vector sketch canvas"
          data-no-drawer-swipe="true"
          onWheel={handleWheel}
          style={{
            touchAction: effectiveReadOnly ? 'pan-y' : 'none',
            WebkitUserSelect: 'none',
          }}
          className={`w-full ${
            isFullscreen ? 'flex-1 min-h-0 h-full' : inlineHeightClass
          } block rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 select-none ${
            effectiveReadOnly
              ? 'touch-pan-y cursor-default'
              : activeTool === 'pan'
                ? 'touch-none cursor-grab active:cursor-grabbing'
                : activeTool === 'select'
                  ? 'touch-none cursor-default'
                  : activeTool === 'text'
                    ? 'touch-none cursor-text'
                    : 'touch-none cursor-crosshair'
          }`}
          onPointerDown={(e) => {
            if (effectiveReadOnly) return;
            const pt = pointFrom(e);
            if (pt) setCursorCoords(pt);

            // Middle mouse button or Pan tool pans the canvas
            if (activeTool === 'pan' || (e.pointerType === 'mouse' && e.button === 1)) {
              e.preventDefault();
              e.stopPropagation();
              draggingPanRef.current = {
                pointerId: e.pointerId,
                startClientX: e.clientX,
                startClientY: e.clientY,
                origPan: { ...pan },
              };
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              return;
            }

            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if (activePointerIdRef.current !== null) return;
            e.preventDefault();
            e.stopPropagation();

            if (!pt) return;

            if (activeTool === 'text') {
              const hitIdx = findStrokeAtPoint(pt);
              if (
                hitIdx !== null &&
                (drawnStrokes[hitIdx].tool === 'text' || drawnStrokes[hitIdx].text)
              ) {
                setTextDraftModal({
                  pt: drawnStrokes[hitIdx].points[0] || pt,
                  text: drawnStrokes[hitIdx].text || '',
                  editIdx: hitIdx,
                });
              } else {
                setTextDraftModal({ pt, text: '', editIdx: null });
              }
              return;
            }

            if (activeTool === 'select') {
              const hitIdx = findStrokeAtPoint(pt);
              setSelectedIdx(hitIdx);
              if (hitIdx !== null && drawnStrokes[hitIdx]) {
                draggingSelectionRef.current = {
                  idx: hitIdx,
                  startPt: pt,
                  origPoints: drawnStrokes[hitIdx].points.map((p) => ({ ...p })),
                };
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }
              return;
            }

            if (activeTool === 'eraser' || activeTool === 'pixel_eraser') {
              activePointerIdRef.current = e.pointerId;
              eraseStrokeNearPoint(pt, activeTool === 'pixel_eraser');
              return;
            }

            activePointerIdRef.current = e.pointerId;
            if (GEOMETRIC_TOOLS.has(activeTool as SketchToolKind)) {
              shapeStartPtRef.current = pt;
              activePointsRef.current = [pt, pt];
            } else {
              shapeStartPtRef.current = null;
              activePointsRef.current = [pt];
            }
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Safe fallback on browsers without pointer capture on SVG
            }
            updateLivePathDom(activePointsRef.current);
          }}
          onPointerMove={(e) => {
            if (effectiveReadOnly) return;
            const pt = pointFrom(e);
            if (pt) setCursorCoords(pt);

            if (
              draggingPanRef.current &&
              draggingPanRef.current.pointerId === e.pointerId
            ) {
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              if (!rect || rect.width <= 0 || rect.height <= 0) return;
              const vw = VIEWBOX_W / zoom;
              const vh = VIEWBOX_H / zoom;
              const dx =
                ((e.clientX - draggingPanRef.current.startClientX) / rect.width) * vw;
              const dy =
                ((e.clientY - draggingPanRef.current.startClientY) / rect.height) * vh;
              setPan({
                x: Math.round(draggingPanRef.current.origPan.x + dx),
                y: Math.round(draggingPanRef.current.origPan.y + dy),
              });
              return;
            }

            if (draggingSelectionRef.current && pt) {
              e.preventDefault();
              const { idx, startPt, origPoints } = draggingSelectionRef.current;
              const dx = pt.x - startPt.x;
              const dy = pt.y - startPt.y;
              if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                const movedPts = origPoints.map((p) => ({
                  x: Math.round(Math.max(0, Math.min(VIEWBOX_W, p.x + dx))),
                  y: Math.round(Math.max(0, Math.min(VIEWBOX_H, p.y + dy))),
                }));
                const next = drawnStrokes.map((st, i) =>
                  i === idx ? { ...st, points: movedPts } : st
                );
                commitWithBg(next, bgMeta.url, bgMeta.opacity, false);
              }
              return;
            }

            if (activePointerIdRef.current !== e.pointerId) return;
            e.preventDefault();
            e.stopPropagation();

            if (!pt) return;

            if (activeTool === 'eraser' || activeTool === 'pixel_eraser') {
              eraseStrokeNearPoint(pt, activeTool === 'pixel_eraser');
              return;
            }

            if (
              shapeStartPtRef.current &&
              GEOMETRIC_TOOLS.has(activeTool as SketchToolKind)
            ) {
              const shapePts = buildGeometricShapePoints(
                activeTool as SketchToolKind,
                shapeStartPtRef.current,
                pt,
                e.shiftKey
              );
              activePointsRef.current = shapePts;
              updateLivePathDom(shapePts);
              return;
            }

            const pts = activePointsRef.current;
            if (pts.length >= MAX_POINTS_PER_STROKE) return;

            const last = pts[pts.length - 1];
            if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < MIN_POINT_DIST) {
              return;
            }
            pts.push(pt);
            updateLivePathDom(pts);
          }}
          onPointerUp={(e) => {
            if (
              draggingPanRef.current &&
              draggingPanRef.current.pointerId === e.pointerId
            ) {
              draggingPanRef.current = null;
              return;
            }
            if (draggingSelectionRef.current) {
              draggingSelectionRef.current = null;
              return;
            }
            if (activePointerIdRef.current !== e.pointerId) return;
            e.preventDefault();
            e.stopPropagation();
            finishStroke(e, true);
          }}
          onPointerCancel={(e) => {
            finishStroke(e, false);
          }}
          onPointerLeave={() => {
            setCursorCoords(null);
          }}
          onLostPointerCapture={() => {
            if (activePointerIdRef.current !== null) {
              finishStroke(undefined, true);
            }
          }}
        >
          <defs>
            <pattern
              id="jl-sketch-grid"
              width="40"
              height="40"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="rgba(148, 163, 184, 0.22)"
                strokeWidth="1"
              />
            </pattern>
            <pattern
              id="jl-sketch-dots"
              width="32"
              height="32"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="16" cy="16" r="1.6" fill="rgba(148, 163, 184, 0.42)" />
            </pattern>
            <pattern
              id="jl-sketch-ruled"
              width="100"
              height="38"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="37"
                x2="100"
                y2="37"
                stroke="rgba(148, 163, 184, 0.28)"
                strokeWidth="1.2"
              />
            </pattern>
            <pattern
              id="jl-sketch-isometric"
              width="56"
              height="32"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 0 0 L 56 32 M 56 0 L 0 32 M 0 16 L 56 16"
                fill="none"
                stroke="rgba(148, 163, 184, 0.2)"
                strokeWidth="0.9"
              />
            </pattern>
          </defs>

          {bgMeta.url && (
            <image
              href={bgMeta.url}
              x="0"
              y="0"
              width={VIEWBOX_W}
              height={VIEWBOX_H}
              preserveAspectRatio="xMidYMid meet"
              opacity={bgMeta.opacity}
              pointerEvents="none"
            />
          )}

          {paperKind !== 'plain' && paperKind !== 'cornell' && (
            <rect
              x="0"
              y="0"
              width={VIEWBOX_W}
              height={VIEWBOX_H}
              fill={`url(#jl-sketch-${paperKind})`}
              pointerEvents="none"
            />
          )}

          {paperKind === 'cornell' && (
            <g pointerEvents="none">
              <rect
                x="0"
                y="0"
                width={VIEWBOX_W}
                height={VIEWBOX_H}
                fill="url(#jl-sketch-ruled)"
              />
              <line
                x1="240"
                y1="0"
                x2="240"
                y2="410"
                stroke="rgba(244, 63, 94, 0.35)"
                strokeWidth="1.8"
              />
              <line
                x1="0"
                y1="410"
                x2={VIEWBOX_W}
                y2="410"
                stroke="rgba(148, 163, 184, 0.45)"
                strokeWidth="1.8"
              />
            </g>
          )}

          {/* Drawn Strokes, Shapes & Text Labels */}
          {drawnStrokes.map((stroke, idx) => {
            const isTape = stroke.tool === 'tape';
            const isHighlighter = stroke.tool === 'highlighter';
            const isCalligraphy = stroke.tool === 'calligraphy';
            const isTapeRevealed = isTape && Boolean(revealedTapeSet[idx]);
            const isText = stroke.tool === 'text' || Boolean(stroke.text);

            if (isText) {
              const pt = stroke.points[0] || { x: 100, y: 100 };
              const fontSize = Math.max(15, stroke.width * 5);
              return (
                <text
                  key={idx}
                  x={pt.x}
                  y={pt.y}
                  fill={stroke.color}
                  fontSize={fontSize}
                  fontWeight={600}
                  fontFamily="system-ui, -apple-system, sans-serif"
                  style={{ cursor: activeTool === 'select' ? 'move' : 'pointer' }}
                  onDoubleClick={(ev) => {
                    if (readOnly) return;
                    ev.stopPropagation();
                    setTextDraftModal({
                      pt,
                      text: stroke.text || '',
                      editIdx: idx,
                    });
                  }}
                >
                  {stroke.text}
                </text>
              );
            }

            const da = isTapeRevealed
              ? '8 6'
              : dashArrayFor(stroke.dash, stroke.width);
            const hasFill =
              Boolean(stroke.filled) &&
              Boolean(stroke.tool && CLOSED_SHAPE_TOOLS.has(stroke.tool));

            return (
              <path
                key={idx}
                d={buildSvgPath(stroke.points, isCalligraphy)}
                fill={hasFill ? stroke.color : 'none'}
                fillOpacity={hasFill ? 0.16 : undefined}
                stroke={stroke.color}
                strokeWidth={stroke.width}
                strokeOpacity={
                  isHighlighter ? 0.36 : isTape ? (isTapeRevealed ? 0.16 : 0.96) : 1
                }
                strokeDasharray={da}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={
                  isTape
                    ? { cursor: 'pointer' }
                    : activeTool === 'select'
                      ? { cursor: 'move' }
                      : undefined
                }
                onPointerDown={
                  isTape
                    ? (ev) => {
                        if (
                          (activeTool === 'eraser' ||
                            activeTool === 'pixel_eraser' ||
                            activeTool === 'select') &&
                          !readOnly
                        ) {
                          return;
                        }
                        ev.stopPropagation();
                        setRevealedTapeSet((prev) => ({
                          ...prev,
                          [idx]: !prev[idx],
                        }));
                      }
                    : undefined
                }
              />
            );
          })}

          {/* Selected Element Bounding Box */}
          {selectedBounds && (
            <rect
              x={selectedBounds.minX}
              y={selectedBounds.minY}
              width={Math.max(8, selectedBounds.maxX - selectedBounds.minX)}
              height={Math.max(8, selectedBounds.maxY - selectedBounds.minY)}
              fill="rgba(14, 165, 233, 0.06)"
              stroke="#0284c7"
              strokeWidth="1.5"
              strokeDasharray="6 4"
              rx="4"
              pointerEvents="none"
            />
          )}

          {/* Straight-Edge Snap Ruler Visual Overlay */}
          {rulerOpen && (
            <g
              transform={`translate(${VIEWBOX_W / 2}, ${rulerY}) rotate(${rulerAngle})`}
              pointerEvents="none"
            >
              <rect
                x={-460}
                y={-18}
                width={920}
                height={36}
                rx={6}
                fill="rgba(254, 243, 199, 0.72)"
                stroke="rgba(217, 119, 6, 0.75)"
                strokeWidth="1.5"
              />
              {Array.from({ length: 37 }, (_, i) => {
                const tickX = -450 + i * 25;
                const major = i % 2 === 0;
                return (
                  <line
                    key={i}
                    x1={tickX}
                    y1={-18}
                    x2={tickX}
                    y2={major ? -6 : -11}
                    stroke="rgba(180, 83, 9, 0.75)"
                    strokeWidth={major ? 1.4 : 0.9}
                  />
                );
              })}
              <text
                x={0}
                y={6}
                textAnchor="middle"
                fill="rgba(146, 64, 14, 0.9)"
                fontSize="12"
                fontWeight="700"
                fontFamily="monospace"
              >
                SNAP RULER · {rulerAngle}°
              </text>
            </g>
          )}

          {/* Ephemeral Glowing Laser Pointer Trails */}
          {laserTrails.map((trail) => (
            <g key={trail.id} pointerEvents="none">
              <path
                d={buildSvgPath(trail.points, true)}
                fill="none"
                stroke="rgba(239, 68, 68, 0.28)"
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={buildSvgPath(trail.points, true)}
                fill="none"
                stroke="#ef4444"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          ))}

          {/* Live In-Progress Stroke Path */}
          <path
            ref={livePathRef}
            d=""
            fill="none"
            stroke={color}
            strokeWidth={brush}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Bottom Status Bar (shown only when unlocked for editing) */}
      {!effectiveReadOnly && (
        <div className="pt-0.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500 dark:text-slate-400 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-700 dark:text-slate-300 capitalize">
              Tool:{' '}
              {activeTool === 'pixel_eraser'
                ? 'Point Eraser'
                : activeTool === 'double_arrow'
                  ? '2-Way Arrow'
                  : activeTool}
            </span>
            <span>·</span>
            <span className="font-mono tabular-nums">
              {cursorCoords
                ? `X: ${cursorCoords.x}, Y: ${cursorCoords.y}`
                : `${VIEWBOX_W} × ${VIEWBOX_H}px`}
            </span>
            {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
              <>
                <span>·</span>
                <button
                  type="button"
                  onClick={resetViewToOriginal}
                  className="text-purple-600 dark:text-purple-400 hover:underline font-medium"
                >
                  Reset View (100%)
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {!isFullscreen && (
              <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5">
                {(
                  [
                    { id: 'compact', label: 'Compact' },
                    { id: 'original', label: 'Original' },
                    { id: 'tall', label: 'Tall' },
                  ] as const
                ).map((hOpt) => (
                  <button
                    key={hOpt.id}
                    type="button"
                    onClick={() => setInlineHeight(hOpt.id)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                      inlineHeight === hOpt.id
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {hOpt.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleExportPng}
              className="h-5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              PNG
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              className="h-5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[10px] font-semibold text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/40 inline-flex items-center gap-1"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-2.5 h-2.5" />
                  <span>Return to Original</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-2.5 h-2.5" />
                  <span>Full Screen</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (isFullscreen) {
    return (
      <>
        <div className="my-1.5 h-24 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/40 flex items-center justify-center gap-3 text-xs text-slate-500">
          <span>Vector Sketchpad open in full screen view…</span>
          <button
            type="button"
            onClick={() => setIsFullscreen(false)}
            className="h-7 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
          >
            Return to Original
          </button>
        </div>
        <div
          className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-xs"
          onClick={() => setIsFullscreen(false)}
        />
        {sketchpadShell}
      </>
    );
  }

  return sketchpadShell;
}
