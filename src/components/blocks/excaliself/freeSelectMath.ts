import { makeExcaliId, makeSeed, type ExcaliElement, type ExcaliPoint } from './types';

export interface Pt {
  x: number;
  y: number;
}

export function pointInPoly(px: number, py: number, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Returns parametric intersection t in [0, 1] along segment A->B with segment C->D, or null.
 */
export function segmentIntersectT(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): number | null {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / denom;
  const u = ((cx - ax) * ry - (cy - ay) * rx) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return t;
  }
  return null;
}

function interpPoint(a: ExcaliPoint, b: ExcaliPoint, t: number): ExcaliPoint {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    ...(typeof a.p === 'number' && typeof b.p === 'number'
      ? { p: a.p + (b.p - a.p) * t }
      : typeof a.p === 'number'
        ? { p: a.p }
        : {}),
  };
}

function buildStrokeFromAbsPts(template: ExcaliElement, absPts: ExcaliPoint[]): ExcaliElement {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of absPts) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  const relPts = absPts.map((pt) => ({
    x: Number((pt.x - minX).toFixed(2)),
    y: Number((pt.y - minY).toFixed(2)),
    ...(typeof pt.p === 'number' ? { p: pt.p } : {}),
  }));
  return {
    ...template,
    id: makeExcaliId(),
    seed: makeSeed(),
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    points: relPts,
  };
}

/**
 * MS Paint-style freehand cutout splitter:
 * Splits a freedraw stroke strictly along all intersections with the closed polygon loop.
 * Returns separate `inside` (cut selection) and `outside` (remaining canvas) stroke elements.
 */
export function splitFreedrawByPolygon(
  el: ExcaliElement,
  poly: Pt[]
): { inside: ExcaliElement[]; outside: ExcaliElement[]; didSplit: boolean } {
  if (el.type !== 'freedraw' || !el.points || el.points.length === 0 || poly.length < 3) {
    return { inside: [], outside: [el], didSplit: false };
  }

  // Convert local stroke points to world space (respecting element rotation if any)
  const cos = el.angle ? Math.cos(el.angle) : 1;
  const sin = el.angle ? Math.sin(el.angle) : 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of el.points) {
    const wx = el.x + p.x;
    const wy = el.y + p.y;
    if (wx < minX) minX = wx;
    if (wy < minY) minY = wy;
    if (wx > maxX) maxX = wx;
    if (wy > maxY) maxY = wy;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const worldPts: ExcaliPoint[] = el.points.map((p) => {
    const wx = el.x + p.x;
    const wy = el.y + p.y;
    if (!el.angle) return { ...p, x: wx, y: wy };
    const dx = wx - cx;
    const dy = wy - cy;
    return {
      ...p,
      x: cx + dx * cos - dy * sin,
      y: cy + dx * sin + dy * cos,
    };
  });

  if (worldPts.length === 1) {
    const inSingle = pointInPoly(worldPts[0].x, worldPts[0].y, poly);
    return {
      inside: inSingle ? [el] : [],
      outside: inSingle ? [] : [el],
      didSplit: inSingle,
    };
  }

  const insideRuns: ExcaliPoint[][] = [];
  const outsideRuns: ExcaliPoint[][] = [];
  let hasInside = false;
  let hasOutside = false;

  let currentRun: ExcaliPoint[] = [worldPts[0]];
  let currentIn = pointInPoly(worldPts[0].x, worldPts[0].y, poly);
  if (currentIn) hasInside = true;
  else hasOutside = true;

  const pushRun = (run: ExcaliPoint[], isIn: boolean) => {
    if (run.length < 2) return;
    if (isIn) insideRuns.push(run);
    else outsideRuns.push(run);
  };

  for (let i = 0; i < worldPts.length - 1; i++) {
    const a = worldPts[i];
    const b = worldPts[i + 1];
    const ts: number[] = [];
    for (let j = 0; j < poly.length; j++) {
      const c = poly[j];
      const d = poly[(j + 1) % poly.length];
      const t = segmentIntersectT(a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y);
      if (t !== null && t > 1e-4 && t < 1 - 1e-4) {
        ts.push(t);
      }
    }
    ts.sort((x, y) => x - y);
    // Deduplicate near-identical intersections (vertex grazes)
    const uniqueTs: number[] = [];
    for (const t of ts) {
      if (uniqueTs.length === 0 || Math.abs(t - uniqueTs[uniqueTs.length - 1]) > 1e-3) {
        uniqueTs.push(t);
      }
    }

    let segStart = a;
    let segStartT = 0;
    for (const t of uniqueTs) {
      const hitPt = interpPoint(a, b, t);
      currentRun.push(hitPt);
      pushRun(currentRun, currentIn);

      // Classify midpoint of next sub-segment reliably
      const nextT = uniqueTs.find((cand) => cand > t) ?? 1;
      const midPt = interpPoint(a, b, (t + nextT) / 2);
      currentIn = pointInPoly(midPt.x, midPt.y, poly);
      if (currentIn) hasInside = true;
      else hasOutside = true;
      currentRun = [hitPt];
      segStart = hitPt;
      segStartT = t;
    }

    // Avoid unused vars warning cleanly
    void segStart;
    void segStartT;
    const endIn = pointInPoly(b.x, b.y, poly);
    if (endIn !== currentIn && uniqueTs.length === 0) {
      // Midpoint classification fallback for vertex-touch crossings
      pushRun(currentRun, currentIn);
      currentIn = endIn;
      currentRun = [a, b];
    } else {
      currentRun.push(b);
    }
    if (endIn) hasInside = true;
    else hasOutside = true;
  }
  pushRun(currentRun, currentIn);

  if (!hasInside) {
    return { inside: [], outside: [el], didSplit: false };
  }
  if (!hasOutside) {
    return { inside: [el], outside: [], didSplit: false };
  }

  const cleanTemplate: ExcaliElement = el.angle ? { ...el, angle: 0 } : el;
  return {
    inside: insideRuns.map((r) => buildStrokeFromAbsPts(cleanTemplate, r)),
    outside: outsideRuns.map((r) => buildStrokeFromAbsPts(cleanTemplate, r)),
    didSplit: true,
  };
}

/**
 * Pure RGBA scanline flood fill operating on an ImageData buffer.
 * Returns the number of pixels filled (0 if seed already matched target color).
 */
export function scanlineFloodFill(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  fillRgba: [number, number, number, number],
  tolerance = 36
): { filled: number; minX: number; minY: number; maxX: number; maxY: number } {
  const sx = Math.max(0, Math.min(width - 1, Math.floor(startX)));
  const sy = Math.max(0, Math.min(height - 1, Math.floor(startY)));
  const startIdx = (sy * width + sx) * 4;
  const sr = data[startIdx];
  const sg = data[startIdx + 1];
  const sb = data[startIdx + 2];
  const sa = data[startIdx + 3];

  const [fr, fg, fb, fa] = fillRgba;
  if (
    Math.abs(sr - fr) <= 4 &&
    Math.abs(sg - fg) <= 4 &&
    Math.abs(sb - fb) <= 4 &&
    Math.abs(sa - fa) <= 4
  ) {
    return { filled: 0, minX: sx, minY: sy, maxX: sx, maxY: sy };
  }

  const visited = new Uint8Array(width * height);
  const stack: number[] = [sx, sy];
  let filled = 0;
  let minX = sx;
  let minY = sy;
  let maxX = sx;
  let maxY = sy;
  const tolSq = tolerance * tolerance;
  const seedTransparent = sa < 20;

  const matches = (x: number, y: number): boolean => {
    const p = y * width + x;
    if (visited[p]) return false;
    const i = p * 4;
    if (seedTransparent && data[i + 3] >= 24) return false;
    const dr = data[i] - sr;
    const dg = data[i + 1] - sg;
    const db = data[i + 2] - sb;
    const da = data[i + 3] - sa;
    return dr * dr + dg * dg + db * db + da * da <= tolSq * 4;
  };

  while (stack.length > 0) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    if (y < 0 || y >= height || x < 0 || x >= width) continue;
    if (!matches(x, y)) continue;

    while (x > 0 && matches(x - 1, y)) x--;
    let spanUp = false;
    let spanDown = false;

    while (x < width && matches(x, y)) {
      const p = y * width + x;
      visited[p] = 1;
      const i = p * 4;
      data[i] = fr;
      data[i + 1] = fg;
      data[i + 2] = fb;
      data[i + 3] = fa;
      filled++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (y > 0) {
        const upMatch = matches(x, y - 1);
        if (!spanUp && upMatch) {
          stack.push(x, y - 1);
          spanUp = true;
        } else if (spanUp && !upMatch) {
          spanUp = false;
        }
      }
      if (y < height - 1) {
        const dnMatch = matches(x, y + 1);
        if (!spanDown && dnMatch) {
          stack.push(x, y + 1);
          spanDown = true;
        } else if (spanDown && !dnMatch) {
          spanDown = false;
        }
      }
      x++;
    }
  }

  return { filled, minX, minY, maxX, maxY };
}

export interface PolygonBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export function computePolygonBounds(poly: readonly Pt[]): PolygonBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

/**
 * Pure MS Paint pixel cutout extractor operating on raw RGBA buffers.
 * Copies every pixel inside `poly` into a tight cutout buffer and clears those pixels
 * to transparent (alpha = 0) in `srcData` (leaving empty space behind).
 */
export function extractPixelCutoutFromImageData(
  srcData: Uint8ClampedArray,
  width: number,
  height: number,
  poly: Pt[]
): {
  cutoutData: Uint8ClampedArray;
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
  nonEmptyPixels: number;
} | null {
  if (poly.length < 3 || width <= 0 || height <= 0) return null;
  const b = computePolygonBounds(poly);
  const cropX = Math.max(0, Math.floor(b.minX));
  const cropY = Math.max(0, Math.floor(b.minY));
  const maxX = Math.min(width - 1, Math.ceil(b.maxX));
  const maxY = Math.min(height - 1, Math.ceil(b.maxY));
  const cropW = maxX - cropX + 1;
  const cropH = maxY - cropY + 1;
  if (cropW <= 0 || cropH <= 0) return null;

  const cutoutData = new Uint8ClampedArray(cropW * cropH * 4);
  let nonEmptyPixels = 0;

  for (let y = cropY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = cropX; x <= maxX; x++) {
      if (!pointInPoly(x + 0.5, py, poly)) continue;
      const si = (y * width + x) * 4;
      const alpha = srcData[si + 3];
      if (alpha > 0) {
        const di = ((y - cropY) * cropW + (x - cropX)) * 4;
        cutoutData[di] = srcData[si];
        cutoutData[di + 1] = srcData[si + 1];
        cutoutData[di + 2] = srcData[si + 2];
        cutoutData[di + 3] = alpha;
        nonEmptyPixels++;
      }
      // Always punch transparent hole inside the loop on the source buffer
      srcData[si] = 0;
      srcData[si + 1] = 0;
      srcData[si + 2] = 0;
      srcData[si + 3] = 0;
    }
  }

  if (nonEmptyPixels === 0) return null;
  return { cutoutData, cropX, cropY, cropW, cropH, nonEmptyPixels };
}

/**
 * Builds a non-destructive per-layer polygon punch mask (`cutMaskPoly`) rendered with
 * `destination-out` strictly on the owning unlocked layer so locked/hidden layers stay intact.
 */
export function buildFreeSelectHoleElement(
  worldPoly: readonly Pt[],
  layerId: NonNullable<ExcaliElement['layerId']>,
  pageId?: string
): ExcaliElement {
  const b = computePolygonBounds(worldPoly);
  const relPoly: ExcaliPoint[] = worldPoly.map((p) => ({
    x: Number((p.x - b.minX).toFixed(2)),
    y: Number((p.y - b.minY).toFixed(2)),
  }));
  return {
    id: makeExcaliId(),
    type: 'freedraw',
    x: b.minX,
    y: b.minY,
    width: Math.max(1, b.width),
    height: Math.max(1, b.height),
    strokeColor: '#000000',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 0,
    opacity: 100,
    seed: makeSeed(),
    points: relPoly,
    cutMaskPoly: relPoly,
    brushKind: 'eraser_paint',
    layerId,
    ...(pageId ? { pageId } : {}),
  };
}

