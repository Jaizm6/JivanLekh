export type RulerToolKind =
  | 'off'
  | 'straight'
  | 'protractor'
  | 'set_square'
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
    desc: 'Rotatable metric edge snaps straight lines',
  },
  {
    id: 'protractor',
    label: '180° Angle Protractor',
    shortLabel: 'Protractor',
    desc: 'Snaps strokes along radial degree rays or arc',
  },
  {
    id: 'set_square',
    label: '45°/90° L-Set Square',
    shortLabel: 'Set Square',
    desc: 'Drafting triangle for 90° and 45° corners',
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

function fmt(n: number, round: boolean): number {
  return round ? Math.round(n) : Number(n.toFixed(1));
}

/**
 * Shared geometric snap engine for SketchpadBlock and ExcalidrawCanvas.
 * Aligns incoming pointer coordinates to active ruler edges, concentric rings,
 * protractor rays, set-square sides, or parallel hatching lines.
 */
export function snapPointToRuler(
  pt: { x: number; y: number },
  ruler: RulerSnapInput
): { x: number; y: number } {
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
    const dist = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    if (Math.abs(dist - radius) <= 22) {
      return {
        x: fmt(cx + Math.cos(ang) * radius, round),
        y: fmt(cy + Math.sin(ang) * radius, round),
      };
    }
    const snapDeg = Math.round(((ang * 180) / Math.PI) / 15) * 15;
    const snapRad = (snapDeg * Math.PI) / 180;
    return {
      x: fmt(cx + Math.cos(snapRad) * dist, round),
      y: fmt(cy + Math.sin(snapRad) * dist, round),
    };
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

  return pt;
}
