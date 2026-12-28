export type RulerToolKind =
  | 'off'
  | 'straight'
  | 'protractor'
  | 'set_square'
  | 'triangle_30_60'
  | 'l_square'
  | 'french_curve'
  | 'ellipse_template'
  | 'circle_stencil'
  | 'parallel_grid';

export interface RulerPresetMeta {
  id: RulerToolKind;
  label: string;
  shortLabel: string;
  desc: string;
}

export const RULER_PRESETS: RulerPresetMeta[] = [
  {
    id: 'off',
    label: 'No Ruler Active',
    shortLabel: 'Rulers',
    desc: 'Freehand drawing without ruler guides',
  },
  {
    id: 'straight',
    label: 'Straight-Edge Ruler',
    shortLabel: 'Straight',
    desc: 'Physical straight edge snaps & blocks crossing',
  },
  {
    id: 'protractor',
    label: '180° Angle Protractor',
    shortLabel: 'Protractor',
    desc: 'Snaps strokes along 180° arc, base, or degree rays',
  },
  {
    id: 'set_square',
    label: '45°/90° Triangle',
    shortLabel: '45° Tri',
    desc: 'Drafting triangle for 90° and 45° corners',
  },
  {
    id: 'triangle_30_60',
    label: '30°–60° Triangle',
    shortLabel: '30–60° Tri',
    desc: '30°–60°–90° architectural drafting triangle',
  },
  {
    id: 'l_square',
    label: 'Carpenter L-Square',
    shortLabel: 'L-Square',
    desc: 'Inner and outer 90° framing ruler edges',
  },
  {
    id: 'french_curve',
    label: 'French Curve',
    shortLabel: 'French Curve',
    desc: 'Sweep variable organic & parabolic curves',
  },
  {
    id: 'ellipse_template',
    label: 'Ellipse Template',
    shortLabel: 'Ellipse',
    desc: 'Rotated dual isometric ellipse drafting stencil',
  },
  {
    id: 'circle_stencil',
    label: 'Concentric Circle Stencil',
    shortLabel: 'Circle Guide',
    desc: 'Circular ring template snaps orbital arcs',
  },
  {
    id: 'parallel_grid',
    label: 'Parallel Hatching Ruler',
    shortLabel: 'Hatch Ruler',
    desc: 'Locks parallel shading lines at fixed angle',
  },
];

export interface RulerSnapInput {
  mode: RulerToolKind;
  cx: number;
  cy: number;
  angle: number;
  radius: number;
  /** Round snapped coordinates to nearest integer (legacy SVG uses true). */
  round?: boolean;
}

export interface LocalPoint {
  x: number;
  y: number;
}

export interface RulerStrokeLock {
  mode: RulerToolKind;
  kind: 'segment' | 'circle' | 'ellipse' | 'arc' | 'polyline' | 'rail' | 'barrier';
  segIndex?: number;
  targetR?: number;
  sideSign?: number;
  railIndex?: number;
  railAngleRad?: number;
  polylineIdx?: number;
  refLocal?: LocalPoint;
}

function fmt(n: number, round: boolean): number {
  return round ? Math.round(n) : Number(n.toFixed(1));
}

function toLocal(
  pt: LocalPoint,
  cx: number,
  cy: number,
  rad: number
): LocalPoint {
  const dx = pt.x - cx;
  const dy = pt.y - cy;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: dx * cos + dy * sin,
    y: -dx * sin + dy * cos,
  };
}

function toWorld(
  lx: number,
  ly: number,
  cx: number,
  cy: number,
  rad: number,
  round: boolean
): LocalPoint {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: fmt(cx + lx * cos - ly * sin, round),
    y: fmt(cy + lx * sin + ly * cos, round),
  };
}

function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { x: number; y: number; dist: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  const t =
    lenSq > 1e-6
      ? Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq))
      : 0;
  const x = ax + abx * t;
  const y = ay + aby * t;
  return { x, y, dist: Math.hypot(px - x, py - y) };
}

function pointInPolygon(px: number, py: number, poly: LocalPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function findNearestPolygonEdge(
  lx: number,
  ly: number,
  poly: LocalPoint[]
): { segIndex: number; x: number; y: number; dist: number } {
  let bestIdx = 0;
  let bestDist = Infinity;
  let bestX = lx;
  let bestY = ly;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const proj = closestPointOnSegment(lx, ly, a.x, a.y, b.x, b.y);
    if (proj.dist < bestDist) {
      bestDist = proj.dist;
      bestIdx = i;
      bestX = proj.x;
      bestY = proj.y;
    }
  }
  return { segIndex: bestIdx, x: bestX, y: bestY, dist: bestDist };
}

// Smooth closed Catmull-Rom spline sampling for classic French Curve silhouette
const FRENCH_CURVE_CTRL: LocalPoint[] = [
  { x: -96, y: -52 },
  { x: -34, y: -82 },
  { x: 46, y: -72 },
  { x: 112, y: -24 },
  { x: 92, y: 46 },
  { x: 30, y: 30 },
  { x: -20, y: 70 },
  { x: -88, y: 38 },
  { x: -112, y: -8 },
];

let cachedFrenchCurvePoly: LocalPoint[] | null = null;

export function getFrenchCurvePolygon(): LocalPoint[] {
  if (cachedFrenchCurvePoly) return cachedFrenchCurvePoly;
  const pts: LocalPoint[] = [];
  const n = FRENCH_CURVE_CTRL.length;
  const stepsPerSeg = 8;
  for (let i = 0; i < n; i++) {
    const p0 = FRENCH_CURVE_CTRL[(i - 1 + n) % n];
    const p1 = FRENCH_CURVE_CTRL[i];
    const p2 = FRENCH_CURVE_CTRL[(i + 1) % n];
    const p3 = FRENCH_CURVE_CTRL[(i + 2) % n];
    for (let s = 0; s < stepsPerSeg; s++) {
      const t = s / stepsPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      pts.push({ x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) });
    }
  }
  cachedFrenchCurvePoly = pts;
  return pts;
}

const STRAIGHT_POLY: LocalPoint[] = [
  { x: -460, y: -18 },
  { x: 460, y: -18 },
  { x: 460, y: 18 },
  { x: -460, y: 18 },
];

const SET_SQUARE_45_POLY: LocalPoint[] = [
  { x: -90, y: -110 },
  { x: 90, y: 70 },
  { x: -90, y: 70 },
];

// Exact 30°-60°-90° triangle: height = 210, base = 210 / sqrt(3) ≈ 121.2
const TRIANGLE_30_60_POLY: LocalPoint[] = [
  { x: -75, y: -125 },
  { x: 46.2, y: 85 },
  { x: -75, y: 85 },
];

const L_SQUARE_POLY: LocalPoint[] = [
  { x: -105, y: -95 },
  { x: 105, y: -95 },
  { x: 105, y: -67 },
  { x: -77, y: -67 },
  { x: -77, y: 105 },
  { x: -105, y: 105 },
];

export function getRulerPolygon(mode: RulerToolKind): LocalPoint[] | null {
  switch (mode) {
    case 'straight':
      return STRAIGHT_POLY;
    case 'set_square':
      return SET_SQUARE_45_POLY;
    case 'triangle_30_60':
      return TRIANGLE_30_60_POLY;
    case 'l_square':
      return L_SQUARE_POLY;
    case 'french_curve':
      return getFrenchCurvePolygon();
    default:
      return null;
  }
}

export function isRotatableRuler(mode: RulerToolKind): boolean {
  return mode !== 'off' && mode !== 'circle_stencil';
}

export function isScalableRuler(mode: RulerToolKind): boolean {
  return (
    mode === 'circle_stencil' ||
    mode === 'protractor' ||
    mode === 'ellipse_template'
  );
}

/**
 * Hit-tests whether a world-space point falls on or inside the active physical ruler
 * (plus optional margin in world px), used for press-and-hold drag and two-finger rotation.
 */
export function hitTestRulerBody(
  pt: LocalPoint,
  ruler: RulerSnapInput,
  margin = 0
): boolean {
  const { mode, cx, cy, angle, radius } = ruler;
  if (mode === 'off') return false;
  const rad = (angle * Math.PI) / 180;
  const local = toLocal(pt, cx, cy, rad);

  if (mode === 'straight') {
    return (
      Math.abs(local.x) <= 460 + margin &&
      Math.abs(local.y) <= 18 + margin
    );
  }

  const poly = getRulerPolygon(mode);
  if (poly) {
    if (pointInPolygon(local.x, local.y, poly)) return true;
    if (margin > 0) {
      return findNearestPolygonEdge(local.x, local.y, poly).dist <= margin;
    }
    return false;
  }

  if (mode === 'protractor') {
    const dist = Math.hypot(local.x, local.y);
    return local.y <= margin && local.y >= -(radius + margin) && dist <= radius + margin;
  }

  if (mode === 'circle_stencil') {
    const dist = Math.hypot(local.x, local.y);
    return dist <= radius + margin;
  }

  if (mode === 'ellipse_template') {
    const rx = radius + margin;
    const ry = Math.round(radius * 0.56) + margin;
    return (local.x * local.x) / (rx * rx) + (local.y * local.y) / (ry * ry) <= 1;
  }

  if (mode === 'parallel_grid') {
    return Math.abs(local.x) <= 480 + margin && Math.abs(local.y) <= 96 + margin;
  }

  return false;
}

const EDGE_LOCK_TOL = 28;

/**
 * Starts a physical ruler-guided stroke:
 * - If the pointer begins near any edge/arc/curve, locks onto that edge/curve so subsequent
 *   pointer samples follow it smoothly and cannot cross the ruler body.
 * - If the pointer begins outside edges, sets a non-crossing barrier so strokes cannot pass
 *   across solid ruler bodies.
 */
export function beginRulerStroke(
  pt: LocalPoint,
  ruler: RulerSnapInput
): { snapped: LocalPoint; lock: RulerStrokeLock | null } {
  const { mode, cx, cy, angle, radius, round = true } = ruler;
  if (mode === 'off') {
    return { snapped: pt, lock: null };
  }

  const rad = (angle * Math.PI) / 180;
  const local = toLocal(pt, cx, cy, rad);

  if (mode === 'straight') {
    // Straight ruler: edge length ±460, thickness ±18
    if (Math.abs(local.x) <= 460 + EDGE_LOCK_TOL && Math.abs(local.y) <= 44) {
      const segIndex = local.y <= 0 ? 0 : 2; // 0 = top edge (y=-18), 2 = bottom edge (y=+18)
      const clampedX = Math.max(-460, Math.min(460, local.x));
      const lockedY = segIndex === 0 ? -18 : 18;
      return {
        snapped: toWorld(clampedX, lockedY, cx, cy, rad, round),
        lock: { mode, kind: 'segment', segIndex },
      };
    }
    const nearLeft =
      Math.abs(local.y) <= 18 + EDGE_LOCK_TOL &&
      Math.abs(local.x + 460) <= EDGE_LOCK_TOL;
    const nearRight =
      Math.abs(local.y) <= 18 + EDGE_LOCK_TOL &&
      Math.abs(local.x - 460) <= EDGE_LOCK_TOL;
    if (nearLeft) {
      return {
        snapped: toWorld(-460, Math.max(-18, Math.min(18, local.y)), cx, cy, rad, round),
        lock: { mode, kind: 'segment', segIndex: 3 },
      };
    }
    if (nearRight) {
      return {
        snapped: toWorld(460, Math.max(-18, Math.min(18, local.y)), cx, cy, rad, round),
        lock: { mode, kind: 'segment', segIndex: 1 },
      };
    }
    return {
      snapped: pt,
      lock: {
        mode,
        kind: 'barrier',
        sideSign: local.y <= 0 ? -1 : 1,
        refLocal: local,
      },
    };
  }

  if (mode === 'parallel_grid') {
    const railIndex = Math.round(local.y / 24);
    return {
      snapped: toWorld(local.x, railIndex * 24, cx, cy, rad, round),
      lock: { mode, kind: 'rail', railIndex },
    };
  }

  if (mode === 'circle_stencil') {
    const dist = Math.hypot(local.x, local.y);
    const rings = [radius, Math.round(radius * 0.66), Math.round(radius * 0.33)].filter(
      (r) => r >= 16
    );
    let bestR = rings[0];
    let bestDiff = Infinity;
    for (const r of rings) {
      const diff = Math.abs(dist - r);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestR = r;
      }
    }
    if (dist > 4 && bestDiff <= EDGE_LOCK_TOL) {
      const s = bestR / dist;
      return {
        snapped: toWorld(local.x * s, local.y * s, cx, cy, rad, round),
        lock: { mode, kind: 'circle', targetR: bestR },
      };
    }
    return {
      snapped: pt,
      lock: {
        mode,
        kind: 'barrier',
        sideSign: dist > radius ? 1 : -1,
        targetR: radius,
        refLocal: local,
      },
    };
  }

  if (mode === 'ellipse_template') {
    const scales = [1, 0.62];
    let bestScale = 1;
    let bestDist = Infinity;
    let bestProj: LocalPoint = local;
    for (const sc of scales) {
      const rx = Math.max(12, radius * sc);
      const ry = Math.max(8, Math.round(radius * 0.56 * sc));
      const t = Math.atan2(local.y / ry, local.x / rx);
      const ex = rx * Math.cos(t);
      const ey = ry * Math.sin(t);
      const d = Math.hypot(local.x - ex, local.y - ey);
      if (d < bestDist) {
        bestDist = d;
        bestScale = sc;
        bestProj = { x: ex, y: ey };
      }
    }
    if (bestDist <= EDGE_LOCK_TOL) {
      return {
        snapped: toWorld(bestProj.x, bestProj.y, cx, cy, rad, round),
        lock: { mode, kind: 'ellipse', targetR: bestScale },
      };
    }
    const rxOuter = Math.max(12, radius);
    const ryOuter = Math.max(8, Math.round(radius * 0.56));
    const normEq =
      (local.x * local.x) / (rxOuter * rxOuter) +
      (local.y * local.y) / (ryOuter * ryOuter);
    return {
      snapped: pt,
      lock: {
        mode,
        kind: 'barrier',
        sideSign: normEq >= 1 ? 1 : -1,
        refLocal: local,
      },
    };
  }

  if (mode === 'protractor') {
    const dist = Math.hypot(local.x, local.y);
    const baseProj = closestPointOnSegment(local.x, local.y, -radius, 0, radius, 0);
    const nearArc = local.y <= 18 && Math.abs(dist - radius) <= EDGE_LOCK_TOL;
    const nearBase = baseProj.dist <= 24;
    if (nearArc && (!nearBase || Math.abs(dist - radius) <= baseProj.dist)) {
      const clampedY = Math.min(0, local.y);
      const aDist = Math.hypot(local.x, clampedY) || 1;
      const sx = (local.x / aDist) * radius;
      const sy = (clampedY / aDist) * radius;
      return {
        snapped: toWorld(sx, sy, cx, cy, rad, round),
        lock: { mode, kind: 'arc', targetR: radius },
      };
    }
    if (nearBase) {
      return {
        snapped: toWorld(baseProj.x, 0, cx, cy, rad, round),
        lock: { mode, kind: 'segment', segIndex: 0 },
      };
    }
    if (local.y <= 0 && dist < radius && dist > 6) {
      const ang = Math.atan2(local.y, local.x);
      const snapDeg = Math.round(((ang * 180) / Math.PI) / 15) * 15;
      const rayRad = (snapDeg * Math.PI) / 180;
      return {
        snapped: toWorld(Math.cos(rayRad) * dist, Math.sin(rayRad) * dist, cx, cy, rad, round),
        lock: { mode, kind: 'rail', railAngleRad: rayRad },
      };
    }
    return {
      snapped: pt,
      lock: {
        mode,
        kind: 'barrier',
        sideSign: local.y <= 0 ? -1 : 1,
        refLocal: local,
      },
    };
  }

  // Polygon stencils (set_square, triangle_30_60, l_square, french_curve)
  const poly = getRulerPolygon(mode);
  if (poly) {
    const nearest = findNearestPolygonEdge(local.x, local.y, poly);
    if (nearest.dist <= EDGE_LOCK_TOL) {
      if (mode === 'french_curve') {
        return {
          snapped: toWorld(nearest.x, nearest.y, cx, cy, rad, round),
          lock: { mode, kind: 'polyline', polylineIdx: nearest.segIndex },
        };
      }
      return {
        snapped: toWorld(nearest.x, nearest.y, cx, cy, rad, round),
        lock: { mode, kind: 'segment', segIndex: nearest.segIndex },
      };
    }
    return {
      snapped: pt,
      lock: {
        mode,
        kind: 'barrier',
        sideSign: pointInPolygon(local.x, local.y, poly) ? -1 : 1,
        refLocal: local,
      },
    };
  }

  return { snapped: pt, lock: null };
}

/**
 * Projects subsequent points of an ongoing stroke using the lock returned by `beginRulerStroke`:
 * - Locked edges strictly stay on that exact edge/arc/ellipse/curve regardless of pointer drift.
 * - Barrier locks stop strokes from passing through the physical ruler body.
 */
export function snapPointWithRulerLock(
  pt: LocalPoint,
  ruler: RulerSnapInput,
  lock: RulerStrokeLock | null
): LocalPoint {
  const { mode, cx, cy, angle, radius, round = true } = ruler;
  if (mode === 'off' || !lock || lock.mode !== mode) {
    return pt;
  }

  const rad = (angle * Math.PI) / 180;
  const local = toLocal(pt, cx, cy, rad);

  if (mode === 'parallel_grid' && lock.kind === 'rail') {
    const railY = (lock.railIndex ?? 0) * 24;
    return toWorld(local.x, railY, cx, cy, rad, round);
  }

  if (mode === 'circle_stencil') {
    if (lock.kind === 'circle') {
      const r = lock.targetR ?? radius;
      const dist = Math.hypot(local.x, local.y) || 1;
      return toWorld((local.x / dist) * r, (local.y / dist) * r, cx, cy, rad, round);
    }
    if (lock.kind === 'barrier') {
      const r = lock.targetR ?? radius;
      const dist = Math.hypot(local.x, local.y);
      if ((lock.sideSign ?? 1) > 0 && dist < r && dist > 1e-4) {
        return toWorld((local.x / dist) * r, (local.y / dist) * r, cx, cy, rad, round);
      }
    }
    return pt;
  }

  if (mode === 'ellipse_template') {
    if (lock.kind === 'ellipse') {
      const sc = lock.targetR ?? 1;
      const rx = Math.max(12, radius * sc);
      const ry = Math.max(8, Math.round(radius * 0.56 * sc));
      const t = Math.atan2(local.y / ry, local.x / rx);
      return toWorld(rx * Math.cos(t), ry * Math.sin(t), cx, cy, rad, round);
    }
    if (lock.kind === 'barrier' && (lock.sideSign ?? 1) > 0) {
      const rx = Math.max(12, radius);
      const ry = Math.max(8, Math.round(radius * 0.56));
      const norm = (local.x * local.x) / (rx * rx) + (local.y * local.y) / (ry * ry);
      if (norm < 1) {
        const t = Math.atan2(local.y / ry, local.x / rx);
        return toWorld(rx * Math.cos(t), ry * Math.sin(t), cx, cy, rad, round);
      }
    }
    return pt;
  }

  if (mode === 'protractor') {
    if (lock.kind === 'arc') {
      const r = lock.targetR ?? radius;
      const clampedY = Math.min(0, local.y);
      const dist = Math.hypot(local.x, clampedY) || 1;
      return toWorld((local.x / dist) * r, (clampedY / dist) * r, cx, cy, rad, round);
    }
    if (lock.kind === 'segment') {
      return toWorld(Math.max(-radius, Math.min(radius, local.x)), 0, cx, cy, rad, round);
    }
    if (lock.kind === 'rail') {
      const ray = lock.railAngleRad ?? 0;
      const projDist = Math.max(0, Math.min(radius, local.x * Math.cos(ray) + local.y * Math.sin(ray)));
      return toWorld(Math.cos(ray) * projDist, Math.sin(ray) * projDist, cx, cy, rad, round);
    }
    if (lock.kind === 'barrier') {
      const dist = Math.hypot(local.x, local.y);
      if (local.y <= 0 && dist < radius) {
        if ((lock.sideSign ?? -1) > 0) {
          return toWorld(Math.max(-radius, Math.min(radius, local.x)), 0, cx, cy, rad, round);
        }
        const aDist = dist || 1;
        return toWorld((local.x / aDist) * radius, (local.y / aDist) * radius, cx, cy, rad, round);
      }
    }
    return pt;
  }

  const poly = getRulerPolygon(mode);
  if (!poly) return pt;

  if (lock.kind === 'segment') {
    const idx = Math.max(0, Math.min(poly.length - 1, lock.segIndex ?? 0));
    const a = poly[idx];
    const b = poly[(idx + 1) % poly.length];
    const proj = closestPointOnSegment(local.x, local.y, a.x, a.y, b.x, b.y);
    return toWorld(proj.x, proj.y, cx, cy, rad, round);
  }

  if (lock.kind === 'polyline') {
    // Search a continuous local window around previous curve index so concave/waist bends never jump across
    const n = poly.length;
    const prevIdx = lock.polylineIdx ?? 0;
    const windowRadius = Math.min(Math.floor(n / 3), 16);
    let bestIdx = prevIdx;
    let bestDist = Infinity;
    let bestX = local.x;
    let bestY = local.y;
    for (let offset = -windowRadius; offset <= windowRadius; offset++) {
      const i = (prevIdx + offset + n) % n;
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const proj = closestPointOnSegment(local.x, local.y, a.x, a.y, b.x, b.y);
      if (proj.dist < bestDist) {
        bestDist = proj.dist;
        bestIdx = i;
        bestX = proj.x;
        bestY = proj.y;
      }
    }
    lock.polylineIdx = bestIdx;
    return toWorld(bestX, bestY, cx, cy, rad, round);
  }

  if (lock.kind === 'barrier') {
    if (mode === 'straight') {
      if (Math.abs(local.x) < 460 && Math.abs(local.y) < 18) {
        const ref = lock.refLocal;
        if (ref && ref.x <= -460) {
          return toWorld(-460, local.y, cx, cy, rad, round);
        }
        if (ref && ref.x >= 460) {
          return toWorld(460, local.y, cx, cy, rad, round);
        }
        const side = (lock.sideSign ?? -1) <= 0 ? -18 : 18;
        return toWorld(local.x, side, cx, cy, rad, round);
      }
      return pt;
    }

    if ((lock.sideSign ?? 1) > 0 && pointInPolygon(local.x, local.y, poly)) {
      const nearest = findNearestPolygonEdge(local.x, local.y, poly);
      return toWorld(nearest.x, nearest.y, cx, cy, rad, round);
    }
  }

  return pt;
}

/**
 * Shared stateless geometric snap engine (preserved for single-point calls & SketchpadBlock).
 */
export function snapPointToRuler(
  pt: LocalPoint,
  ruler: RulerSnapInput
): LocalPoint {
  const { mode, cx, cy, angle, radius, round = true } = ruler;
  if (mode === 'off') return pt;

  const rad = (angle * Math.PI) / 180;
  const dx = pt.x - cx;
  const dy = pt.y - cy;

  if (mode === 'straight') {
    const perpDist = -dx * Math.sin(rad) + dy * Math.cos(rad);
    if (Math.abs(perpDist) <= 44) {
      const along = dx * Math.cos(rad) + dy * Math.sin(rad);
      const edgeOffset = perpDist >= 0 ? 18 : -18;
      return {
        x: fmt(cx + along * Math.cos(rad) - edgeOffset * Math.sin(rad), round),
        y: fmt(cy + along * Math.sin(rad) + edgeOffset * Math.cos(rad), round),
      };
    }
    return pt;
  }

  if (mode === 'parallel_grid') {
    const along = dx * Math.cos(rad) + dy * Math.sin(rad);
    const perpDist = -dx * Math.sin(rad) + dy * Math.cos(rad);
    const snappedPerp = Math.round(perpDist / 24) * 24;
    return {
      x: fmt(cx + along * Math.cos(rad) - snappedPerp * Math.sin(rad), round),
      y: fmt(cy + along * Math.sin(rad) + snappedPerp * Math.cos(rad), round),
    };
  }

  if (mode === 'circle_stencil') {
    const dist = Math.hypot(dx, dy);
    if (dist > 4) {
      const ringStep = Math.max(25, Math.round(radius / 3));
      const targetR =
        Math.abs(dist - radius) <= 32 ? radius : Math.round(dist / ringStep) * ringStep;
      if (Math.abs(dist - targetR) <= 26 && targetR > 0) {
        return {
          x: fmt(cx + (dx / dist) * targetR, round),
          y: fmt(cy + (dy / dist) * targetR, round),
        };
      }
    }
    return pt;
  }

  if (mode === 'protractor') {
    const local = toLocal(pt, cx, cy, rad);
    const dist = Math.hypot(local.x, local.y);
    const ang = Math.atan2(local.y, local.x);
    if (Math.abs(dist - radius) <= 22) {
      return toWorld(Math.cos(ang) * radius, Math.sin(ang) * radius, cx, cy, rad, round);
    }
    const snapDeg = Math.round(((ang * 180) / Math.PI) / 15) * 15;
    const snapRad = (snapDeg * Math.PI) / 180;
    return toWorld(Math.cos(snapRad) * dist, Math.sin(snapRad) * dist, cx, cy, rad, round);
  }

  if (mode === 'set_square') {
    const localX = dx * Math.cos(rad) + dy * Math.sin(rad);
    const localY = -dx * Math.sin(rad) + dy * Math.cos(rad);
    const size = 180;
    let sx = localX;
    let sy = localY;
    if (Math.abs(localX + 90) <= 24 && localY >= -110 && localY <= 90) {
      sx = -90;
    } else if (Math.abs(localY - 70) <= 24 && localX >= -110 && localX <= 110) {
      sy = 70;
    } else {
      const hypDist = (localX + 90 + (localY - 70 + size)) / Math.SQRT2;
      if (Math.abs(hypDist) <= 24) {
        const t = Math.max(0, Math.min(size, (localX + 90 + (70 - localY)) / 2));
        sx = -90 + t;
        sy = 70 - (size - t);
      }
    }
    return {
      x: fmt(cx + sx * Math.cos(rad) - sy * Math.sin(rad), round),
      y: fmt(cy + sx * Math.sin(rad) + sy * Math.cos(rad), round),
    };
  }

  return beginRulerStroke(pt, ruler).snapped;
}
