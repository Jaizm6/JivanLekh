import { getStroke, type StrokeOptions } from 'perfect-freehand';
import type {
  ExcaliBrushKind,
  ExcaliElement,
  ExcaliInputMode,
  ExcaliPageSize,
  ExcaliPaperKind,
  ExcaliPoint,
} from './types';

/** Physical millimeter calibration (CSS reference pixel: 96 px = 25.4 mm). */
export const MIN_INK_MM = 0.2;
export const MAX_INK_MM = 3.0;
export const MM_TO_CSS_PX = 96 / 25.4;

export function clampInkMm(mm: number): number {
  if (!Number.isFinite(mm)) return 0.6;
  return Math.max(MIN_INK_MM, Math.min(MAX_INK_MM, Number(mm.toFixed(2))));
}

export function mmToCanvasPx(mm: number): number {
  return clampInkMm(mm) * MM_TO_CSS_PX;
}

export function canvasPxToMm(px: number): number {
  if (!Number.isFinite(px) || px <= 0) return MIN_INK_MM;
  return clampInkMm(px / MM_TO_CSS_PX);
}

export function clampCanvasDpr(rawDpr: number, perfLite = false): number {
  const safe = Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
  return Math.min(safe, perfLite ? 1.5 : 2);
}

/**
 * HOTFIX INK-4.5: Caps canvas backing pixel count on large desktop monitors (1080p / 4K)
 * while preserving exact phone sharpness and DPR behavior unchanged.
 */
export const DESKTOP_MAX_BACKING_PIXELS = 4_200_000;
export const COMPACT_VIEWPORT_MAX_AREA = 1_200_000;

export function computeEffectiveCanvasDpr(
  width: number,
  height: number,
  rawDpr: number,
  perfLite = false
): number {
  const base = clampCanvasDpr(rawDpr, perfLite);
  const w = Number.isFinite(width) && width > 0 ? width : 1;
  const h = Number.isFinite(height) && height > 0 ? height : 1;
  const area = w * h;
  if (area <= COMPACT_VIEWPORT_MAX_AREA) {
    return base;
  }
  const areaCapDpr = Math.max(1, Math.sqrt(DESKTOP_MAX_BACKING_PIXELS / area));
  return Number(Math.min(base, areaCapDpr).toFixed(2));
}

export function sanitizeExcaliPoint(pt: ExcaliPoint): ExcaliPoint {
  const out: ExcaliPoint = {
    x: Number(pt.x.toFixed(1)),
    y: Number(pt.y.toFixed(1)),
  };
  if (typeof pt.p === 'number' && Number.isFinite(pt.p)) {
    out.p = Math.max(0, Math.min(1, Number(pt.p.toFixed(2))));
  }
  if (typeof pt.t === 'number' && Number.isFinite(pt.t) && pt.t >= 0) {
    out.t = Math.round(pt.t);
  }
  return out;
}

/**
 * Determine whether an incoming pointer should be ignored as palm/finger contact.
 * - 'stylus' mode rejects touch contact for drawing (touch is routed to pan/zoom instead).
 * - 'auto' mode rejects touch when an active stylus/pen is currently down.
 * - 'touch' mode allows finger drawing.
 */
export function shouldRejectPalmTouch(
  pointerType: string,
  inputMode: ExcaliInputMode,
  activePenPresent: boolean
): boolean {
  if (pointerType !== 'touch') return false;
  if (inputMode === 'stylus') return true;
  if (inputMode === 'auto' && activePenPresent) return true;
  return false;
}

export const INK_BRUSH_PROFILES: Partial<Record<ExcaliBrushKind, StrokeOptions>> = {
  pen: {
    thinning: 0.35,
    smoothing: 0.55,
    streamline: 0.5,
    start: { taper: 0, cap: true },
    end: { taper: 0, cap: true },
  },
  pen_fine: {
    thinning: 0.12,
    smoothing: 0.5,
    streamline: 0.45,
    start: { taper: 0, cap: true },
    end: { taper: 0, cap: true },
  },
  fountain_pen: {
    thinning: 0.62,
    smoothing: 0.65,
    streamline: 0.55,
    start: { taper: 6, cap: true },
    end: { taper: 12, cap: true },
  },
  ballpoint: {
    thinning: 0.24,
    smoothing: 0.52,
    streamline: 0.42,
    start: { taper: 0, cap: true },
    end: { taper: 0, cap: true },
  },
  brush_pen: {
    thinning: 0.78,
    smoothing: 0.7,
    streamline: 0.6,
    start: { taper: 10, cap: true },
    end: { taper: 18, cap: true },
  },
  calligraphy: {
    thinning: 0.72,
    smoothing: 0.62,
    streamline: 0.52,
    start: { taper: 4, cap: true },
    end: { taper: 8, cap: true },
  },
};

export function isInkOutlineBrush(brush: ExcaliBrushKind): boolean {
  return (
    brush === 'pen' ||
    brush === 'pen_fine' ||
    brush === 'fountain_pen' ||
    brush === 'ballpoint' ||
    brush === 'brush_pen'
  );
}

/** True if at least one point carries non-default real pressure data. */
export function hasRealPressureData(points: ExcaliPoint[]): boolean {
  return points.some(
    (pt) => typeof pt.p === 'number' && Number.isFinite(pt.p) && pt.p > 0 && Math.abs(pt.p - 0.5) > 0.01
  );
}

const inkOutlineCache = new WeakMap<ExcaliPoint[], Map<string, number[][]>>();

/**
 * Generate a closed smooth polygon outline for a freedraw stroke using perfect-freehand.
 * Respects real stylus pressure when present; otherwise simulates natural velocity variation.
 * Caches by stroke points array identity + length so 1,000+ historical strokes incur zero rebuild cost.
 */
export function buildInkStrokeOutline(
  points: ExcaliPoint[],
  widthPx: number,
  brush: ExcaliBrushKind = 'pen',
  realPressure?: boolean
): number[][] {
  if (points.length === 0) return [];
  const useReal = realPressure ?? hasRealPressureData(points);
  const cacheKey = `${points.length}|${widthPx}|${brush}|${useReal ? 1 : 0}`;
  let perArrayMap = inkOutlineCache.get(points);
  if (perArrayMap) {
    const cached = perArrayMap.get(cacheKey);
    if (cached) return cached;
  }

  const profile = INK_BRUSH_PROFILES[brush] ?? INK_BRUSH_PROFILES.pen!;
  const input = points.map((pt) =>
    useReal && typeof pt.p === 'number'
      ? [pt.x, pt.y, Math.max(0.05, Math.min(1, pt.p))]
      : [pt.x, pt.y, 0.5]
  );

  // Scale base size slightly per brush so existing widths keep expected visual weight
  const sizeScale = brush === 'pen_fine' ? 0.72 : brush === 'brush_pen' ? 1.35 : brush === 'fountain_pen' ? 1.15 : 1;
  const size = Math.max(0.75, widthPx * sizeScale);

  const result = getStroke(input, {
    size,
    thinning: profile.thinning ?? 0.35,
    smoothing: profile.smoothing ?? 0.55,
    streamline: profile.streamline ?? 0.5,
    simulatePressure: !useReal,
    start: profile.start,
    end: profile.end,
    last: true,
  });

  if (!perArrayMap) {
    perArrayMap = new Map<string, number[][]>();
    inkOutlineCache.set(points, perArrayMap);
  }
  perArrayMap.set(cacheKey, result);
  return result;
}

/** Trace a smooth closed quadratic-curve outline onto a Canvas 2D context. */
export function traceInkOutlineOnCanvas(
  ctx: CanvasRenderingContext2D,
  outline: number[][],
  offsetX = 0,
  offsetY = 0
): void {
  const len = outline.length;
  if (len === 0) return;
  if (len === 1) {
    ctx.beginPath();
    ctx.arc(offsetX + outline[0][0], offsetY + outline[0][1], 1, 0, Math.PI * 2);
    return;
  }
  ctx.beginPath();
  ctx.moveTo(offsetX + outline[0][0], offsetY + outline[0][1]);
  for (let i = 0; i < len; i++) {
    const p0 = outline[i];
    const p1 = outline[(i + 1) % len];
    const midX = (p0[0] + p1[0]) / 2;
    const midY = (p0[1] + p1[1]) / 2;
    ctx.quadraticCurveTo(offsetX + p0[0], offsetY + p0[1], offsetX + midX, offsetY + midY);
  }
  ctx.closePath();
}

export const PAGE_SIZE_PX: Record<ExcaliPageSize, { w: number; h: number; label: string }> = {
  a4: { w: 794, h: 1123, label: 'A4' },
  a5: { w: 559, h: 794, label: 'A5' },
  letter: { w: 816, h: 1056, label: 'Letter' },
  square: { w: 900, h: 900, label: 'Square' },
};

export const EXTENDED_PAPER_OPTIONS: Array<{ id: ExcaliPaperKind; label: string }> = [
  { id: 'planner_daily', label: 'Daily Planner' },
  { id: 'planner_weekly', label: 'Weekly Planner' },
  { id: 'meeting', label: 'Meeting Notes' },
  { id: 'music', label: 'Music Staff' },
];

export function isExtendedPaperTemplate(pattern: ExcaliPaperKind): boolean {
  return (
    pattern === 'planner_daily' ||
    pattern === 'planner_weekly' ||
    pattern === 'meeting' ||
    pattern === 'music'
  );
}

/**
 * Draw procedural templates (Daily Planner, Weekly Planner, Meeting Notes, Music Staff)
 * anchored in world space so they pan and zoom cleanly with strokes.
 */
export function drawExtendedPaperTemplate(
  ctx: CanvasRenderingContext2D,
  pattern: ExcaliPaperKind,
  width: number,
  height: number,
  vpX: number,
  vpY: number,
  zoom: number,
  isDarkBoard: boolean
): void {
  const lineCol = isDarkBoard ? 'rgba(148,163,184,0.18)' : 'rgba(100,116,139,0.2)';
  const strongCol = isDarkBoard ? 'rgba(148,163,184,0.34)' : 'rgba(71,85,105,0.32)';
  const labelCol = isDarkBoard ? 'rgba(203,213,225,0.62)' : 'rgba(51,65,85,0.58)';
  const accentCol = isDarkBoard ? 'rgba(129,140,248,0.34)' : 'rgba(79,70,229,0.26)';

  ctx.save();
  if (pattern === 'music') {
    const staffGap = 11 * zoom;
    const blockGap = 104 * zoom;
    if (staffGap >= 3.5) {
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 1;
      const startY = ((vpY % blockGap) + blockGap) % blockGap - blockGap;
      ctx.beginPath();
      for (let baseY = startY; baseY < height + blockGap; baseY += blockGap) {
        for (let line = 0; line < 5; line++) {
          const y = baseY + 24 * zoom + line * staffGap;
          if (y < -2 || y > height + 2) continue;
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
        }
      }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Sheet-anchored templates (world coordinates starting at 0,0)
  const sheetW = 794;
  const sheetH = 1123;
  ctx.translate(vpX, vpY);
  ctx.scale(zoom, zoom);

  ctx.font = '600 12px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = labelCol;
  ctx.strokeStyle = lineCol;
  ctx.lineWidth = 1;

  if (pattern === 'planner_daily') {
    const pad = 42;
    const innerW = sheetW - pad * 2;
    // Header
    ctx.fillText('DAILY PLANNER', pad, 44);
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad, 54);
    ctx.lineTo(sheetW - pad, 54);
    ctx.stroke();
    ctx.fillText('DATE: ___ / ___ / ______', sheetW - 210, 44);

    // Top 3 Priorities
    ctx.fillStyle = labelCol;
    ctx.fillText('TOP PRIORITIES', pad, 86);
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const y = 104 + i * 32;
      ctx.strokeRect(pad, y - 10, 14, 14);
      ctx.beginPath();
      ctx.moveTo(pad + 24, y + 4);
      ctx.lineTo(pad + innerW * 0.45, y + 4);
      ctx.stroke();
    }

    // Schedule Column (06:00 - 21:00)
    const schedX = pad + innerW * 0.5;
    ctx.strokeStyle = strongCol;
    ctx.beginPath();
    ctx.moveTo(schedX - 18, 72);
    ctx.lineTo(schedX - 18, sheetH - pad);
    ctx.stroke();
    ctx.fillText('SCHEDULE', schedX, 86);
    ctx.strokeStyle = lineCol;
    for (let h = 6; h <= 21; h++) {
      const y = 114 + (h - 6) * 58;
      ctx.fillText(`${String(h).padStart(2, '0')}:00`, schedX, y);
      ctx.beginPath();
      ctx.moveTo(schedX + 44, y + 3);
      ctx.lineTo(sheetW - pad, y + 3);
      ctx.stroke();
    }

    // Notes & Tasks bottom-left
    ctx.fillText('TASKS & NOTES', pad, 232);
    for (let y = 262; y < sheetH - pad; y += 30) {
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(schedX - 34, y);
      ctx.stroke();
    }
  } else if (pattern === 'planner_weekly') {
    const pad = 36;
    const cols = 2;
    const rows = 4;
    const cellW = (sheetW - pad * 2) / cols;
    const topY = 66;
    const cellH = (sheetH - topY - pad) / rows;
    const labels = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY', 'GOALS & REVIEW'];

    ctx.fillText('WEEKLY PLANNER', pad, 44);
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad, 54);
    ctx.lineTo(sheetW - pad, 54);
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.strokeStyle = strongCol;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const x = pad + c * cellW;
        const y = topY + r * cellH;
        ctx.strokeRect(x, y, cellW, cellH);
        ctx.fillStyle = labelCol;
        ctx.fillText(labels[idx], x + 12, y + 22);
        ctx.strokeStyle = lineCol;
        for (let ly = y + 48; ly < y + cellH - 12; ly += 26) {
          ctx.beginPath();
          ctx.moveTo(x + 12, ly);
          ctx.lineTo(x + cellW - 12, ly);
          ctx.stroke();
        }
        ctx.strokeStyle = strongCol;
      }
    }
  } else if (pattern === 'meeting') {
    const pad = 42;
    const rightX = sheetW - pad;
    ctx.fillText('MEETING NOTES', pad, 44);
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad, 54);
    ctx.lineTo(rightX, 54);
    ctx.stroke();

    // Metadata box
    ctx.strokeStyle = strongCol;
    ctx.lineWidth = 1;
    ctx.strokeRect(pad, 72, rightX - pad, 86);
    ctx.fillText('DATE:', pad + 14, 100);
    ctx.fillText('ATTENDEES:', pad + 14, 134);
    ctx.beginPath();
    ctx.moveTo(pad, 114);
    ctx.lineTo(rightX, 114);
    ctx.stroke();

    // Agenda / Discussion
    ctx.fillText('AGENDA & NOTES', pad, 194);
    ctx.strokeStyle = lineCol;
    for (let y = 224; y < 780; y += 30) {
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(rightX, y);
      ctx.stroke();
    }

    // Action Items
    ctx.strokeStyle = strongCol;
    ctx.beginPath();
    ctx.moveTo(pad, 804);
    ctx.lineTo(rightX, 804);
    ctx.stroke();
    ctx.fillText('ACTION ITEMS & OWNER', pad, 832);
    ctx.strokeStyle = lineCol;
    for (let i = 0; i < 7; i++) {
      const y = 864 + i * 32;
      ctx.strokeRect(pad, y - 10, 14, 14);
      ctx.beginPath();
      ctx.moveTo(pad + 24, y + 4);
      ctx.lineTo(rightX, y + 4);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function drawPagedPaperFrame(
  ctx: CanvasRenderingContext2D,
  pageSize: ExcaliPageSize,
  isDarkBoard: boolean
): void {
  const dim = PAGE_SIZE_PX[pageSize] ?? PAGE_SIZE_PX.a4;
  ctx.save();
  ctx.fillStyle = isDarkBoard ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.68)';
  ctx.strokeStyle = isDarkBoard ? 'rgba(148,163,184,0.38)' : 'rgba(100,116,139,0.34)';
  ctx.lineWidth = 1.5;
  ctx.shadowColor = isDarkBoard ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.12)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  ctx.fillRect(0, 0, dim.w, dim.h);
  ctx.shadowColor = 'transparent';
  ctx.strokeRect(0, 0, dim.w, dim.h);
  ctx.restore();
}

export interface MinimapGeometry {
  worldMinX: number;
  worldMinY: number;
  worldW: number;
  worldH: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  viewRect: { x: number; y: number; w: number; h: number };
}

export function computeMinimapGeometry(
  elements: ExcaliElement[],
  viewport: { x: number; y: number; zoom: number },
  canvasW: number,
  canvasH: number,
  mapW: number,
  mapH: number
): MinimapGeometry {
  const zoom = Math.max(0.1, viewport.zoom || 1);
  const viewWorldMinX = -viewport.x / zoom;
  const viewWorldMinY = -viewport.y / zoom;
  const viewWorldMaxX = viewWorldMinX + canvasW / zoom;
  const viewWorldMaxY = viewWorldMinY + canvasH / zoom;

  let minX = viewWorldMinX;
  let minY = viewWorldMinY;
  let maxX = viewWorldMaxX;
  let maxY = viewWorldMaxY;

  for (const el of elements) {
    if (el.brushKind === 'eraser_paint') continue;
    const ex = el.x;
    const ey = el.y;
    const ew = Math.max(8, Math.abs(el.width || 0));
    const eh = Math.max(8, Math.abs(el.height || 0));
    if (ex < minX) minX = ex;
    if (ey < minY) minY = ey;
    if (ex + ew > maxX) maxX = ex + ew;
    if (ey + eh > maxY) maxY = ey + eh;
  }

  const pad = 60;
  minX -= pad;
  minY -= pad;
  maxX += pad;
  maxY += pad;

  const worldW = Math.max(200, maxX - minX);
  const worldH = Math.max(200, maxY - minY);
  const scale = Math.min((mapW - 8) / worldW, (mapH - 8) / worldH);
  const offsetX = (mapW - worldW * scale) / 2;
  const offsetY = (mapH - worldH * scale) / 2;

  return {
    worldMinX: minX,
    worldMinY: minY,
    worldW,
    worldH,
    scale,
    offsetX,
    offsetY,
    viewRect: {
      x: offsetX + (viewWorldMinX - minX) * scale,
      y: offsetY + (viewWorldMinY - minY) * scale,
      w: Math.max(8, (viewWorldMaxX - viewWorldMinX) * scale),
      h: Math.max(8, (viewWorldMaxY - viewWorldMinY) * scale),
    },
  };
}

export interface PinchSnapshot {
  midX: number;
  midY: number;
  dist: number;
  vpX: number;
  vpY: number;
  zoom: number;
}

/**
 * Compute updated viewport (pan + zoom) for a two-finger pinch gesture.
 * Keeps the world point under the gesture midpoint anchored smoothly.
 */
export function computePinchTransform(
  start: PinchSnapshot,
  currMidX: number,
  currMidY: number,
  currDist: number
): { x: number; y: number; zoom: number } {
  const safeStartDist = Math.max(12, start.dist);
  const safeCurrDist = Math.max(12, currDist);
  const rawZoom = start.zoom * (safeCurrDist / safeStartDist);
  const newZoom = Math.max(0.25, Math.min(3, Number(rawZoom.toFixed(3))));
  const worldAnchorX = (start.midX - start.vpX) / start.zoom;
  const worldAnchorY = (start.midY - start.vpY) / start.zoom;
  return {
    x: Math.round(currMidX - worldAnchorX * newZoom),
    y: Math.round(currMidY - worldAnchorY * newZoom),
    zoom: newZoom,
  };
}
