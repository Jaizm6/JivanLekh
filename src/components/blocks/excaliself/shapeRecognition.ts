import { sanitizeExcaliPoint } from './inkEngine';
import type { ExcaliElement, ExcaliPoint } from './types';

export type RecognizedShapeKind = 'line' | 'arrow' | 'rectangle' | 'ellipse' | 'triangle';

export interface RecognizedShapeResult {
  kind: RecognizedShapeKind;
  label: string;
  element: ExcaliElement;
}

export function getRecognizedShapeLabel(kind: RecognizedShapeKind): string {
  switch (kind) {
    case 'line':
      return 'Line';
    case 'arrow':
      return 'Arrow';
    case 'rectangle':
      return 'Rectangle';
    case 'ellipse':
      return 'Ellipse';
    case 'triangle':
      return 'Triangle';
  }
}

function pointDist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function distToSeg(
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
  if (lenSq <= 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function ramerDouglasPeucker(points: ExcaliPoint[], epsilon: number): ExcaliPoint[] {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let splitIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = distToSeg(points[i].x, points[i].y, first.x, first.y, last.x, last.y);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = ramerDouglasPeucker(points.slice(0, splitIdx + 1), epsilon);
    const right = ramerDouglasPeucker(points.slice(splitIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function snapNearlyOrthogonalEnd(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { x: number; y: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 12) return { x: x2, y: y2 };
  const angle = Math.atan2(dy, dx);
  const nearestRight = Math.round(angle / (Math.PI / 2)) * (Math.PI / 2);
  if (Math.abs(angle - nearestRight) <= (5.5 * Math.PI) / 180) {
    return {
      x: Number((x1 + Math.cos(nearestRight) * len).toFixed(1)),
      y: Number((y1 + Math.sin(nearestRight) * len).toFixed(1)),
    };
  }
  return { x: Number(x2.toFixed(1)), y: Number(y2.toFixed(1)) };
}

function detectArrowGeometry(
  pts: ExcaliPoint[],
  totalLen: number
): { start: { x: number; y: number }; tip: { x: number; y: number } } | null {
  if (pts.length < 6 || totalLen < 42) return null;

  // Compute cumulative arc length
  const cumLen: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    cumLen.push(cumLen[i - 1] + pointDist(pts[i - 1], pts[i]));
  }

  // Locate the farthest point along the shaft from start (likely arrowhead tip or apex)
  const start = pts[0];
  let tipIdx = -1;
  let maxDistFromStart = 0;
  for (let i = 2; i < pts.length - 1; i++) {
    const d = pointDist(start, pts[i]);
    if (d > maxDistFromStart) {
      maxDistFromStart = d;
      tipIdx = i;
    }
  }

  // Also test a 2-barb or single-barb ending where the final barb went slightly past or back
  const candidates = new Set<number>();
  if (tipIdx >= 2 && tipIdx < pts.length - 1) candidates.add(tipIdx);
  // Check vertex with sharpest direction reversal in last 42% of path length
  let bestTurnIdx = -1;
  let minCos = 1;
  for (let i = 2; i < pts.length - 1; i++) {
    if (cumLen[i] < totalLen * 0.52 || cumLen[i] > totalLen * 0.94) continue;
    const vx1 = pts[i].x - start.x;
    const vy1 = pts[i].y - start.y;
    const vx2 = pts[pts.length - 1].x - pts[i].x;
    const vy2 = pts[pts.length - 1].y - pts[i].y;
    const l1 = Math.hypot(vx1, vy1);
    const l2 = Math.hypot(vx2, vy2);
    if (l1 < 24 || l2 < 6) continue;
    const cos = (vx1 * vx2 + vy1 * vy2) / (l1 * l2);
    if (cos < minCos) {
      minCos = cos;
      bestTurnIdx = i;
    }
  }
  if (bestTurnIdx >= 2) candidates.add(bestTurnIdx);

  for (const idx of candidates) {
    const tip = pts[idx];
    const shaftLen = pointDist(start, tip);
    if (shaftLen < 28) continue;
    // Check shaft straightness up to idx
    let maxShaftPerp = 0;
    for (let i = 1; i < idx; i++) {
      const d = distToSeg(pts[i].x, pts[i].y, start.x, start.y, tip.x, tip.y);
      if (d > maxShaftPerp) maxShaftPerp = d;
    }
    if (maxShaftPerp > Math.max(9, shaftLen * 0.13)) continue;

    // Check head / barb section (idx .. end) stays localized near the tip and reverses direction
    const headLen = totalLen - cumLen[idx];
    if (headLen < 8 || headLen > shaftLen * 0.95) continue;

    const sx = (tip.x - start.x) / shaftLen;
    const sy = (tip.y - start.y) / shaftLen;

    let maxBarbReach = 0;
    let hasBackHook = false;
    for (let i = idx + 1; i < pts.length; i++) {
      const dx = pts[i].x - tip.x;
      const dy = pts[i].y - tip.y;
      const dist = Math.hypot(dx, dy);
      if (dist > maxBarbReach) maxBarbReach = dist;
      const proj = dx * sx + dy * sy;
      const perp = Math.abs(-dx * sy + dy * sx);
      if (proj < -4 && perp > 2.5 && perp < dist * 0.92) {
        hasBackHook = true;
      }
    }

    if (hasBackHook && maxBarbReach >= 6 && maxBarbReach <= Math.max(46, shaftLen * 0.55)) {
      const snapped = snapNearlyOrthogonalEnd(start.x, start.y, tip.x, tip.y);
      return { start, tip: snapped };
    }
  }

  return null;
}

/**
 * Pure heuristic shape classifier for Notein-style draw-and-hold recognition.
 * Recognizes: line, arrow, rectangle, ellipse, triangle.
 * Preserves stroke styling and returns null when input is too small or ambiguous.
 */
export function recognizeDrawnShape(
  absPoints: ExcaliPoint[],
  template: Pick<
    ExcaliElement,
    | 'id'
    | 'strokeColor'
    | 'backgroundColor'
    | 'fillStyle'
    | 'strokeWidth'
    | 'strokeStyle'
    | 'roughness'
    | 'opacity'
    | 'roundness'
    | 'seed'
    | 'layerId'
    | 'blendMode'
    | 'pageId'
  >
): RecognizedShapeResult | null {
  if (!absPoints || absPoints.length < 5) return null;

  let totalLen = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < absPoints.length; i++) {
    const p = absPoints[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) totalLen += pointDist(absPoints[i - 1], p);
  }

  const w = maxX - minX;
  const h = maxY - minY;
  const diag = Math.hypot(w, h);
  if (totalLen < 32 || diag < 26) return null;

  const first = absPoints[0];
  const last = absPoints[absPoints.length - 1];
  const endGap = pointDist(first, last);
  const chord = endGap;

  // 1. Check Arrow first (shaft + backward barb hook) before plain line or closed polygon
  const arrowMatch = detectArrowGeometry(absPoints, totalLen);
  if (arrowMatch) {
    const dx = Number((arrowMatch.tip.x - arrowMatch.start.x).toFixed(1));
    const dy = Number((arrowMatch.tip.y - arrowMatch.start.y).toFixed(1));
    const el: ExcaliElement = {
      id: template.id,
      type: 'arrow',
      x: Number(arrowMatch.start.x.toFixed(1)),
      y: Number(arrowMatch.start.y.toFixed(1)),
      width: dx,
      height: dy,
      strokeColor: template.strokeColor,
      backgroundColor: 'transparent',
      fillStyle: template.fillStyle,
      strokeWidth: template.strokeWidth,
      strokeStyle: template.strokeStyle,
      roughness: template.roughness,
      opacity: template.opacity,
      roundness: template.roundness,
      seed: template.seed,
      points: [sanitizeExcaliPoint({ x: 0, y: 0 }), sanitizeExcaliPoint({ x: dx, y: dy })],
      startArrowhead: 'none',
      endArrowhead: 'arrow',
      layerId: template.layerId,
      blendMode: template.blendMode,
      ...(template.pageId ? { pageId: template.pageId } : {}),
    };
    return { kind: 'arrow', label: 'Arrow', element: el };
  }

  // 2. Check straight Line (open stroke with low perpendicular deviation)
  if (chord >= 28 && totalLen <= chord * 1.25) {
    let maxPerp = 0;
    for (let i = 1; i < absPoints.length - 1; i++) {
      const d = distToSeg(absPoints[i].x, absPoints[i].y, first.x, first.y, last.x, last.y);
      if (d > maxPerp) maxPerp = d;
    }
    if (maxPerp <= Math.max(9, chord * 0.1)) {
      const snapped = snapNearlyOrthogonalEnd(first.x, first.y, last.x, last.y);
      const dx = Number((snapped.x - first.x).toFixed(1));
      const dy = Number((snapped.y - first.y).toFixed(1));
      const el: ExcaliElement = {
        id: template.id,
        type: 'line',
        x: Number(first.x.toFixed(1)),
        y: Number(first.y.toFixed(1)),
        width: dx,
        height: dy,
        strokeColor: template.strokeColor,
        backgroundColor: 'transparent',
        fillStyle: template.fillStyle,
        strokeWidth: template.strokeWidth,
        strokeStyle: template.strokeStyle,
        roughness: template.roughness,
        opacity: template.opacity,
        roundness: template.roundness,
        seed: template.seed,
        points: [sanitizeExcaliPoint({ x: 0, y: 0 }), sanitizeExcaliPoint({ x: dx, y: dy })],
        startArrowhead: 'none',
        endArrowhead: 'none',
        layerId: template.layerId,
        blendMode: template.blendMode,
        ...(template.pageId ? { pageId: template.pageId } : {}),
      };
      return { kind: 'line', label: 'Line', element: el };
    }
  }

  // 3. Closed shapes require reasonable width/height and closure gap
  const isClosed = endGap <= Math.max(30, diag * 0.3);
  if (!isClosed || w < 18 || h < 18) return null;

  // Score Ellipse: normalized distance to ellipse perimeter centered at bbox center
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = Math.max(8, w / 2);
  const ry = Math.max(8, h / 2);
  let sumSqEllipse = 0;
  for (const p of absPoints) {
    const nr = Math.hypot((p.x - cx) / rx, (p.y - cy) / ry);
    const err = nr - 1;
    sumSqEllipse += err * err;
  }
  const rmsEllipse = Math.sqrt(sumSqEllipse / absPoints.length);

  // Score Rectangle: normalized distance of every point to nearest of the 4 bbox edges + all-4-sides coverage
  let sumSqRect = 0;
  let nearLeft = 0;
  let nearRight = 0;
  let nearTop = 0;
  let nearBot = 0;
  const sideTol = Math.max(10, Math.min(w, h) * 0.2);
  for (const p of absPoints) {
    const dl = Math.abs(p.x - minX);
    const dr = Math.abs(p.x - maxX);
    const dt = Math.abs(p.y - minY);
    const db = Math.abs(p.y - maxY);
    const dMin = Math.min(dl, dr, dt, db);
    const norm = dMin / Math.max(20, Math.min(w, h));
    sumSqRect += norm * norm;
    if (dl <= sideTol) nearLeft++;
    if (dr <= sideTol) nearRight++;
    if (dt <= sideTol) nearTop++;
    if (db <= sideTol) nearBot++;
  }
  const rmsRect = Math.sqrt(sumSqRect / absPoints.length);
  const rectCoversAllSides = nearLeft > 0 && nearRight > 0 && nearTop > 0 && nearBot > 0;

  // Score Triangle: check canonical upright or RDP 3-vertex polygon fit
  const triUpPts: [number, number][] = [
    [cx, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
  const triDownPts: [number, number][] = [
    [minX, minY],
    [maxX, minY],
    [cx, maxY],
  ];

  // Also test actual simplified 3-vertex polygon extracted from stroke
  const simplified = ramerDouglasPeucker(absPoints, Math.max(8, diag * 0.06));
  const polyVerts =
    simplified.length >= 2 && pointDist(simplified[0], simplified[simplified.length - 1]) <= Math.max(24, diag * 0.25)
      ? simplified.slice(0, -1)
      : simplified;

  const evalTriRms = (verts: [number, number][]) => {
    let s = 0;
    for (const p of absPoints) {
      let bestD = Infinity;
      for (let i = 0; i < verts.length; i++) {
        const a = verts[i];
        const b = verts[(i + 1) % verts.length];
        const d = distToSeg(p.x, p.y, a[0], a[1], b[0], b[1]);
        if (d < bestD) bestD = d;
      }
      const n = bestD / Math.max(20, Math.min(w, h));
      s += n * n;
    }
    return Math.sqrt(s / absPoints.length);
  };

  let rmsTri = Math.min(evalTriRms(triUpPts), evalTriRms(triDownPts));
  if (polyVerts.length === 3) {
    rmsTri = Math.min(rmsTri, evalTriRms(polyVerts.map((p) => [p.x, p.y])));
  }

  // Pick strongest closed candidate under error ceiling
  const candidates: Array<{ kind: 'rectangle' | 'ellipse' | 'triangle'; score: number }> = [];
  if (rectCoversAllSides && rmsRect <= 0.16 && (polyVerts.length >= 4 || rmsRect < rmsEllipse)) {
    candidates.push({ kind: 'rectangle', score: rmsRect });
  }
  if (rmsEllipse <= 0.19) {
    candidates.push({ kind: 'ellipse', score: rmsEllipse });
  }
  if (rmsTri <= 0.155) {
    candidates.push({ kind: 'triangle', score: rmsTri });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.score - b.score);
  const picked = candidates[0].kind;

  const el: ExcaliElement = {
    id: template.id,
    type: picked,
    x: Number(minX.toFixed(1)),
    y: Number(minY.toFixed(1)),
    width: Math.max(16, Number(w.toFixed(1))),
    height: Math.max(16, Number(h.toFixed(1))),
    strokeColor: template.strokeColor,
    backgroundColor: template.backgroundColor,
    fillStyle: template.fillStyle,
    strokeWidth: template.strokeWidth,
    strokeStyle: template.strokeStyle,
    roughness: template.roughness,
    opacity: template.opacity,
    roundness: picked === 'rectangle' ? template.roundness : 'sharp',
    seed: template.seed,
    layerId: template.layerId,
    blendMode: template.blendMode,
    ...(template.pageId ? { pageId: template.pageId } : {}),
  };

  return {
    kind: picked,
    label: getRecognizedShapeLabel(picked),
    element: el,
  };
}
