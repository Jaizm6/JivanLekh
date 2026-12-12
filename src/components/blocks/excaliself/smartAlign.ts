export interface ExcaliBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  w: number;
  h: number;
}

export interface SmartAlignLine {
  kind: 'vertical' | 'horizontal' | 'diagonal';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
}

export interface SmartAlignSpacing {
  axis: 'x' | 'y';
  segments: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  gap: number;
}

export interface SmartAlignSizeMatch {
  axis: 'w' | 'h';
  value: number;
  bars: Array<{ x1: number; y1: number; x2: number; y2: number }>;
}

export interface SmartAlignOverlay {
  guides: SmartAlignLine[];
  spacings: SmartAlignSpacing[];
  sizeMatches: SmartAlignSizeMatch[];
}

export interface SmartMoveSnapResult extends SmartAlignOverlay {
  dx: number;
  dy: number;
}

export interface SmartDrawSnapResult extends SmartAlignOverlay {
  x: number;
  y: number;
}

export interface SmartResizeSnapResult extends SmartAlignOverlay {
  box: { x: number; y: number; width: number; height: number };
}

const MATCH_EPS = 0.75;

function boxAnchorsX(b: ExcaliBounds): number[] {
  return [b.minX, b.minX + b.w / 2, b.maxX];
}

function boxAnchorsY(b: ExcaliBounds): number[] {
  return [b.minY, b.minY + b.h / 2, b.maxY];
}

function collectAxisGuides(
  snapped: ExcaliBounds,
  others: ExcaliBounds[]
): SmartAlignLine[] {
  const guides: SmartAlignLine[] = [];
  const seenX = new Set<number>();
  const seenY = new Set<number>();

  const sXs = boxAnchorsX(snapped);
  for (const ax of sXs) {
    const matched = others.filter((o) =>
      boxAnchorsX(o).some((ox) => Math.abs(ox - ax) <= MATCH_EPS)
    );
    if (matched.length > 0) {
      const rx = Math.round(ax * 2) / 2;
      if (!seenX.has(rx)) {
        seenX.add(rx);
        const minY = Math.min(snapped.minY, ...matched.map((m) => m.minY)) - 16;
        const maxY = Math.max(snapped.maxY, ...matched.map((m) => m.maxY)) + 16;
        guides.push({ kind: 'vertical', x1: ax, y1: minY, x2: ax, y2: maxY });
      }
    }
  }

  const sYs = boxAnchorsY(snapped);
  for (const ay of sYs) {
    const matched = others.filter((o) =>
      boxAnchorsY(o).some((oy) => Math.abs(oy - ay) <= MATCH_EPS)
    );
    if (matched.length > 0) {
      const ry = Math.round(ay * 2) / 2;
      if (!seenY.has(ry)) {
        seenY.add(ry);
        const minX = Math.min(snapped.minX, ...matched.map((m) => m.minX)) - 16;
        const maxX = Math.max(snapped.maxX, ...matched.map((m) => m.maxX)) + 16;
        guides.push({ kind: 'horizontal', x1: minX, y1: ay, x2: maxX, y2: ay });
      }
    }
  }

  return guides;
}

export function computeMoveSmartAlign(
  movingBox: ExcaliBounds,
  others: ExcaliBounds[],
  threshold: number
): SmartMoveSnapResult {
  if (others.length === 0) {
    return { dx: 0, dy: 0, guides: [], spacings: [], sizeMatches: [] };
  }

  let bestDx = 0;
  let bestDistX = threshold + 0.001;
  let snappedX = false;

  const mXs = boxAnchorsX(movingBox);
  for (const o of others) {
    for (const ox of boxAnchorsX(o)) {
      for (const mx of mXs) {
        const d = Math.abs(ox - mx);
        if (d < bestDistX) {
          bestDistX = d;
          bestDx = ox - mx;
          snappedX = true;
        }
      }
    }
  }

  let bestDy = 0;
  let bestDistY = threshold + 0.001;
  let snappedY = false;

  const mYs = boxAnchorsY(movingBox);
  for (const o of others) {
    for (const oy of boxAnchorsY(o)) {
      for (const my of mYs) {
        const d = Math.abs(oy - my);
        if (d < bestDistY) {
          bestDistY = d;
          bestDy = oy - my;
          snappedY = true;
        }
      }
    }
  }

  const spacings: SmartAlignSpacing[] = [];

  // Equal Horizontal Spacing (Canva distribution hints)
  const candYMin = movingBox.minY + bestDy;
  const candYMax = movingBox.maxY + bestDy;
  const candYMid = (candYMin + candYMax) / 2;
  const rowOthers = others
    .filter((o) => o.minY < candYMax + 24 && o.maxY > candYMin - 24)
    .sort((a, b) => a.minX - b.minX);

  const curMinX = movingBox.minX + bestDx;
  const curMaxX = movingBox.maxX + bestDx;
  const leftNeighbors = rowOthers.filter((o) => o.maxX <= curMinX + threshold);
  const rightNeighbors = rowOthers.filter((o) => o.minX >= curMaxX - threshold);
  const leftN = leftNeighbors[leftNeighbors.length - 1];
  const rightN = rightNeighbors[0];

  if (leftN && rightN) {
    const gapL = curMinX - leftN.maxX;
    const gapR = rightN.minX - curMaxX;
    if (gapL >= 2 && gapR >= 2 && Math.abs(gapL - gapR) <= threshold * 2 && !snappedX) {
      const shift = (gapR - gapL) / 2;
      bestDx += shift;
      snappedX = true;
      const avgGap = (gapL + gapR) / 2;
      spacings.push({
        axis: 'x',
        gap: avgGap,
        segments: [
          { x1: leftN.maxX, y1: candYMid, x2: movingBox.minX + bestDx, y2: candYMid },
          { x1: movingBox.maxX + bestDx, y1: candYMid, x2: rightN.minX, y2: candYMid },
        ],
      });
    }
  } else if (leftNeighbors.length >= 2 && !snappedX) {
    const prev = leftNeighbors[leftNeighbors.length - 2];
    const refGap = leftN.minX - prev.maxX;
    const curGap = curMinX - leftN.maxX;
    if (refGap >= 4 && Math.abs(curGap - refGap) <= threshold) {
      bestDx += refGap - curGap;
      snappedX = true;
      const yMid1 = (Math.max(prev.minY, leftN.minY) + Math.min(prev.maxY, leftN.maxY)) / 2;
      spacings.push({
        axis: 'x',
        gap: refGap,
        segments: [
          { x1: prev.maxX, y1: yMid1, x2: leftN.minX, y2: yMid1 },
          { x1: leftN.maxX, y1: candYMid, x2: movingBox.minX + bestDx, y2: candYMid },
        ],
      });
    }
  } else if (rightNeighbors.length >= 2 && !snappedX) {
    const next = rightNeighbors[1];
    const refGap = next.minX - rightN.maxX;
    const curGap = rightN.minX - curMaxX;
    if (refGap >= 4 && Math.abs(curGap - refGap) <= threshold) {
      bestDx -= refGap - curGap;
      snappedX = true;
      const yMid1 = (Math.max(rightN.minY, next.minY) + Math.min(rightN.maxY, next.maxY)) / 2;
      spacings.push({
        axis: 'x',
        gap: refGap,
        segments: [
          { x1: movingBox.maxX + bestDx, y1: candYMid, x2: rightN.minX, y2: candYMid },
          { x1: rightN.maxX, y1: yMid1, x2: next.minX, y2: yMid1 },
        ],
      });
    }
  }

  // Equal Vertical Spacing
  const candXMin = movingBox.minX + bestDx;
  const candXMax = movingBox.maxX + bestDx;
  const candXMid = (candXMin + candXMax) / 2;
  const colOthers = others
    .filter((o) => o.minX < candXMax + 24 && o.maxX > candXMin - 24)
    .sort((a, b) => a.minY - b.minY);

  const curMinY = movingBox.minY + bestDy;
  const curMaxY = movingBox.maxY + bestDy;
  const topNeighbors = colOthers.filter((o) => o.maxY <= curMinY + threshold);
  const botNeighbors = colOthers.filter((o) => o.minY >= curMaxY - threshold);
  const topN = topNeighbors[topNeighbors.length - 1];
  const botN = botNeighbors[0];

  if (topN && botN) {
    const gapT = curMinY - topN.maxY;
    const gapB = botN.minY - curMaxY;
    if (gapT >= 2 && gapB >= 2 && Math.abs(gapT - gapB) <= threshold * 2 && !snappedY) {
      const shift = (gapB - gapT) / 2;
      bestDy += shift;
      snappedY = true;
      const avgGap = (gapT + gapB) / 2;
      spacings.push({
        axis: 'y',
        gap: avgGap,
        segments: [
          { x1: candXMid, y1: topN.maxY, x2: candXMid, y2: movingBox.minY + bestDy },
          { x1: candXMid, y1: movingBox.maxY + bestDy, x2: candXMid, y2: botN.minY },
        ],
      });
    }
  } else if (topNeighbors.length >= 2 && !snappedY) {
    const prev = topNeighbors[topNeighbors.length - 2];
    const refGap = topN.minY - prev.maxY;
    const curGap = curMinY - topN.maxY;
    if (refGap >= 4 && Math.abs(curGap - refGap) <= threshold) {
      bestDy += refGap - curGap;
      snappedY = true;
      const xMid1 = (Math.max(prev.minX, topN.minX) + Math.min(prev.maxX, topN.maxX)) / 2;
      spacings.push({
        axis: 'y',
        gap: refGap,
        segments: [
          { x1: xMid1, y1: prev.maxY, x2: xMid1, y2: topN.minY },
          { x1: candXMid, y1: topN.maxY, x2: candXMid, y2: movingBox.minY + bestDy },
        ],
      });
    }
  } else if (botNeighbors.length >= 2 && !snappedY) {
    const next = botNeighbors[1];
    const refGap = next.minY - botN.maxY;
    const curGap = botN.minY - curMaxY;
    if (refGap >= 4 && Math.abs(curGap - refGap) <= threshold) {
      bestDy -= refGap - curGap;
      snappedY = true;
      const xMid1 = (Math.max(botN.minX, next.minX) + Math.min(botN.maxX, next.maxX)) / 2;
      spacings.push({
        axis: 'y',
        gap: refGap,
        segments: [
          { x1: candXMid, y1: movingBox.maxY + bestDy, x2: candXMid, y2: botN.minY },
          { x1: xMid1, y1: botN.maxY, x2: xMid1, y2: next.minY },
        ],
      });
    }
  }

  // Diagonal 45° Center-to-Center Alignment
  const diagThreshold = threshold * 1.45;
  let bestDiagDist = diagThreshold;
  let bestDiagTarget: { cx: number; cy: number; sign: 1 | -1; err: number } | null = null;
  const cx0 = movingBox.minX + movingBox.w / 2 + bestDx;
  const cy0 = movingBox.minY + movingBox.h / 2 + bestDy;

  if (!(snappedX && snappedY)) {
    for (const o of others) {
      const ocx = o.minX + o.w / 2;
      const ocy = o.minY + o.h / 2;
      if (Math.hypot(cx0 - ocx, cy0 - ocy) < 22) continue;
      // +45 deg: (cy - ocy) = (cx - ocx)
      const errPos = (cy0 - ocy) - (cx0 - ocx);
      if (Math.abs(errPos) < bestDiagDist) {
        bestDiagDist = Math.abs(errPos);
        bestDiagTarget = { cx: ocx, cy: ocy, sign: 1, err: errPos };
      }
      // -45 deg: (cy - ocy) = -(cx - ocx)
      const errNeg = (cy0 - ocy) + (cx0 - ocx);
      if (Math.abs(errNeg) < bestDiagDist) {
        bestDiagDist = Math.abs(errNeg);
        bestDiagTarget = { cx: ocx, cy: ocy, sign: -1, err: errNeg };
      }
    }
    if (bestDiagTarget) {
      if (snappedX && !snappedY) {
        bestDy -= bestDiagTarget.err;
      } else if (snappedY && !snappedX) {
        bestDx += bestDiagTarget.sign === 1 ? bestDiagTarget.err : -bestDiagTarget.err;
      } else {
        bestDx += (bestDiagTarget.sign === 1 ? bestDiagTarget.err : -bestDiagTarget.err) / 2;
        bestDy -= bestDiagTarget.err / 2;
      }
    }
  }

  const snappedBox: ExcaliBounds = {
    minX: movingBox.minX + bestDx,
    minY: movingBox.minY + bestDy,
    maxX: movingBox.maxX + bestDx,
    maxY: movingBox.maxY + bestDy,
    w: movingBox.w,
    h: movingBox.h,
  };

  const guides = collectAxisGuides(snappedBox, others);

  // Add active 45° diagonal guide(s) if center matches within precision
  const finalCx = snappedBox.minX + snappedBox.w / 2;
  const finalCy = snappedBox.minY + snappedBox.h / 2;
  for (const o of others) {
    const ocx = o.minX + o.w / 2;
    const ocy = o.minY + o.h / 2;
    if (Math.hypot(finalCx - ocx, finalCy - ocy) < 22) continue;
    const e1 = Math.abs((finalCy - ocy) - (finalCx - ocx));
    const e2 = Math.abs((finalCy - ocy) + (finalCx - ocx));
    if (e1 <= 1.2 || e2 <= 1.2) {
      guides.push({
        kind: 'diagonal',
        x1: ocx,
        y1: ocy,
        x2: finalCx,
        y2: finalCy,
        label: '45°',
      });
      break;
    }
  }

  return { dx: bestDx, dy: bestDy, guides, spacings, sizeMatches: [] };
}

export function computeDrawSmartAlign(
  startPt: { x: number; y: number },
  rawEnd: { x: number; y: number },
  isLinear: boolean,
  others: ExcaliBounds[],
  threshold: number
): SmartDrawSnapResult {
  let sx = rawEnd.x;
  let sy = rawEnd.y;
  let snappedX = false;
  let snappedY = false;

  // 1. Snap cursor endpoint to other boxes' edges/centers
  let bestDistX = threshold + 0.001;
  for (const o of others) {
    for (const ox of boxAnchorsX(o)) {
      const d = Math.abs(ox - rawEnd.x);
      if (d < bestDistX) {
        bestDistX = d;
        sx = ox;
        snappedX = true;
      }
    }
  }

  let bestDistY = threshold + 0.001;
  for (const o of others) {
    for (const oy of boxAnchorsY(o)) {
      const d = Math.abs(oy - rawEnd.y);
      if (d < bestDistY) {
        bestDistY = d;
        sy = oy;
        snappedY = true;
      }
    }
  }

  const sizeMatches: SmartAlignSizeMatch[] = [];

  // 2. For boxes/shapes: snap to matching Width / Height OR 45° square diagonal
  if (!isLinear && others.length > 0) {
    if (!snappedX) {
      const curW = Math.abs(rawEnd.x - startPt.x);
      let bestW = threshold + 0.001;
      let targetW: number | null = null;
      for (const o of others) {
        const d = Math.abs(o.w - curW);
        if (d < bestW && o.w >= 12) {
          bestW = d;
          targetW = o.w;
        }
      }
      if (targetW !== null) {
        sx = startPt.x + (rawEnd.x >= startPt.x ? targetW : -targetW);
        snappedX = true;
      }
    }

    if (!snappedY) {
      const curH = Math.abs(rawEnd.y - startPt.y);
      let bestH = threshold + 0.001;
      let targetH: number | null = null;
      for (const o of others) {
        const d = Math.abs(o.h - curH);
        if (d < bestH && o.h >= 12) {
          bestH = d;
          targetH = o.h;
        }
      }
      if (targetH !== null) {
        sy = startPt.y + (rawEnd.y >= startPt.y ? targetH : -targetH);
        snappedY = true;
      }
    }
  }

  // 3. Diagonal 45° snap from startPt (helpful for arrows/lines AND perfect squares)
  const guides: SmartAlignLine[] = [];
  const dx = sx - startPt.x;
  const dy = sy - startPt.y;
  if (Math.hypot(dx, dy) > 16 && !(snappedX && snappedY)) {
    const diagDiff = Math.abs(Math.abs(dx) - Math.abs(dy));
    if (diagDiff <= threshold * 1.15) {
      if (snappedX && !snappedY) {
        sy = startPt.y + Math.sign(dy || 1) * Math.abs(dx);
      } else if (snappedY && !snappedX) {
        sx = startPt.x + Math.sign(dx || 1) * Math.abs(dy);
      } else {
        const side = (Math.abs(dx) + Math.abs(dy)) / 2;
        sx = startPt.x + Math.sign(dx || 1) * side;
        sy = startPt.y + Math.sign(dy || 1) * side;
      }
      guides.push({
        kind: 'diagonal',
        x1: startPt.x,
        y1: startPt.y,
        x2: sx,
        y2: sy,
        label: isLinear ? '45°' : '1:1',
      });
    }
  }

  const box: ExcaliBounds = {
    minX: Math.min(startPt.x, sx),
    minY: Math.min(startPt.y, sy),
    maxX: Math.max(startPt.x, sx),
    maxY: Math.max(startPt.y, sy),
    w: Math.abs(sx - startPt.x),
    h: Math.abs(sy - startPt.y),
  };

  if (!isLinear) {
    guides.push(...collectAxisGuides(box, others));
    // Check diagonal center alignment with other boxes
    if (!guides.some((g) => g.kind === 'diagonal') && box.w >= 12 && box.h >= 12) {
      const cx = box.minX + box.w / 2;
      const cy = box.minY + box.h / 2;
      for (const o of others) {
        const ocx = o.minX + o.w / 2;
        const ocy = o.minY + o.h / 2;
        if (Math.hypot(cx - ocx, cy - ocy) < 22) continue;
        if (
          Math.abs((cy - ocy) - (cx - ocx)) <= threshold ||
          Math.abs((cy - ocy) + (cx - ocx)) <= threshold
        ) {
          guides.push({
            kind: 'diagonal',
            x1: ocx,
            y1: ocy,
            x2: cx,
            y2: cy,
            label: '45°',
          });
          break;
        }
      }
    }

    // Emit size match indicators if width or height matches another box
    if (box.w >= 12) {
      const wMatches = others.filter((o) => Math.abs(o.w - box.w) <= MATCH_EPS);
      if (wMatches.length > 0) {
        sizeMatches.push({
          axis: 'w',
          value: box.w,
          bars: [box, ...wMatches.slice(0, 2)].map((b) => ({
            x1: b.minX,
            y1: b.maxY + 10,
            x2: b.maxX,
            y2: b.maxY + 10,
          })),
        });
      }
    }
    if (box.h >= 12) {
      const hMatches = others.filter((o) => Math.abs(o.h - box.h) <= MATCH_EPS);
      if (hMatches.length > 0) {
        sizeMatches.push({
          axis: 'h',
          value: box.h,
          bars: [box, ...hMatches.slice(0, 2)].map((b) => ({
            x1: b.maxX + 10,
            y1: b.minY,
            x2: b.maxX + 10,
            y2: b.maxY,
          })),
        });
      }
    }
  } else {
    // For lines/arrows, check edge alignment of endpoint
    for (const o of others) {
      for (const ox of boxAnchorsX(o)) {
        if (Math.abs(ox - sx) <= MATCH_EPS) {
          guides.push({
            kind: 'vertical',
            x1: ox,
            y1: Math.min(sy, o.minY) - 14,
            x2: ox,
            y2: Math.max(sy, o.maxY) + 14,
          });
          break;
        }
      }
      for (const oy of boxAnchorsY(o)) {
        if (Math.abs(oy - sy) <= MATCH_EPS) {
          guides.push({
            kind: 'horizontal',
            x1: Math.min(sx, o.minX) - 14,
            y1: oy,
            x2: Math.max(sx, o.maxX) + 14,
            y2: oy,
          });
          break;
        }
      }
    }
  }

  return { x: sx, y: sy, guides, spacings: [], sizeMatches };
}

export function computeResizeSmartAlign(
  rawBox: { x: number; y: number; width: number; height: number },
  handle: string,
  others: ExcaliBounds[],
  threshold: number
): SmartResizeSnapResult {
  if (others.length === 0) {
    return { box: rawBox, guides: [], spacings: [], sizeMatches: [] };
  }

  let { x, y, width, height } = rawBox;
  const minDim = 20;
  let snappedX = false;
  let snappedY = false;

  if (handle.includes('e')) {
    const right = x + width;
    let bestD = threshold + 0.001;
    let target = right;
    for (const o of others) {
      for (const ox of boxAnchorsX(o)) {
        const d = Math.abs(ox - right);
        if (d < bestD && ox - x >= minDim) {
          bestD = d;
          target = ox;
          snappedX = true;
        }
      }
    }
    if (!snappedX) {
      for (const o of others) {
        const d = Math.abs(o.w - width);
        if (d < bestD && o.w >= minDim) {
          bestD = d;
          target = x + o.w;
          snappedX = true;
        }
      }
    }
    width = Math.max(minDim, target - x);
  } else if (handle.includes('w')) {
    const origRight = x + width;
    let bestD = threshold + 0.001;
    let target = x;
    for (const o of others) {
      for (const ox of boxAnchorsX(o)) {
        const d = Math.abs(ox - x);
        if (d < bestD && origRight - ox >= minDim) {
          bestD = d;
          target = ox;
          snappedX = true;
        }
      }
    }
    if (!snappedX) {
      for (const o of others) {
        const d = Math.abs(o.w - width);
        if (d < bestD && o.w >= minDim) {
          bestD = d;
          target = origRight - o.w;
          snappedX = true;
        }
      }
    }
    x = target;
    width = Math.max(minDim, origRight - x);
  }

  if (handle.includes('s')) {
    const bottom = y + height;
    let bestD = threshold + 0.001;
    let target = bottom;
    for (const o of others) {
      for (const oy of boxAnchorsY(o)) {
        const d = Math.abs(oy - bottom);
        if (d < bestD && oy - y >= minDim) {
          bestD = d;
          target = oy;
          snappedY = true;
        }
      }
    }
    if (!snappedY) {
      for (const o of others) {
        const d = Math.abs(o.h - height);
        if (d < bestD && o.h >= minDim) {
          bestD = d;
          target = y + o.h;
          snappedY = true;
        }
      }
    }
    height = Math.max(minDim, target - y);
  } else if (handle.includes('n')) {
    const origBottom = y + height;
    let bestD = threshold + 0.001;
    let target = y;
    for (const o of others) {
      for (const oy of boxAnchorsY(o)) {
        const d = Math.abs(oy - y);
        if (d < bestD && origBottom - oy >= minDim) {
          bestD = d;
          target = oy;
          snappedY = true;
        }
      }
    }
    if (!snappedY) {
      for (const o of others) {
        const d = Math.abs(o.h - height);
        if (d < bestD && o.h >= minDim) {
          bestD = d;
          target = origBottom - o.h;
          snappedY = true;
        }
      }
    }
    y = target;
    height = Math.max(minDim, origBottom - y);
  }

  const finalBox: ExcaliBounds = {
    minX: x,
    minY: y,
    maxX: x + width,
    maxY: y + height,
    w: width,
    h: height,
  };
  const guides = collectAxisGuides(finalBox, others);
  const sizeMatches: SmartAlignSizeMatch[] = [];
  const wMatches = others.filter((o) => Math.abs(o.w - width) <= MATCH_EPS);
  if (wMatches.length > 0 && (handle.includes('e') || handle.includes('w'))) {
    sizeMatches.push({
      axis: 'w',
      value: width,
      bars: [finalBox, ...wMatches.slice(0, 2)].map((b) => ({
        x1: b.minX,
        y1: b.maxY + 10,
        x2: b.maxX,
        y2: b.maxY + 10,
      })),
    });
  }
  const hMatches = others.filter((o) => Math.abs(o.h - height) <= MATCH_EPS);
  if (hMatches.length > 0 && (handle.includes('n') || handle.includes('s'))) {
    sizeMatches.push({
      axis: 'h',
      value: height,
      bars: [finalBox, ...hMatches.slice(0, 2)].map((b) => ({
        x1: b.maxX + 10,
        y1: b.minY,
        x2: b.maxX + 10,
        y2: b.maxY,
      })),
    });
  }

  return {
    box: { x, y, width, height },
    guides,
    spacings: [],
    sizeMatches,
  };
}

export function drawSmartAlignOverlays(
  ctx: CanvasRenderingContext2D,
  overlay: SmartAlignOverlay,
  zoom: number
) {
  const { guides, spacings, sizeMatches } = overlay;
  if (guides.length === 0 && spacings.length === 0 && sizeMatches.length === 0) return;

  ctx.save();
  const invZ = 1 / Math.max(0.25, zoom);

  // 1. Vertical / Horizontal / Diagonal Canva alignment lines
  for (const g of guides) {
    ctx.save();
    ctx.strokeStyle = g.kind === 'diagonal' ? '#ec4899' : '#f43f5e';
    ctx.lineWidth = 1.35 * invZ;
    ctx.setLineDash(g.kind === 'diagonal' ? [5 * invZ, 3.5 * invZ] : [4 * invZ, 3 * invZ]);
    ctx.beginPath();
    ctx.moveTo(g.x1, g.y1);
    ctx.lineTo(g.x2, g.y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Small endpoint anchor dots on diagonal lines
    if (g.kind === 'diagonal') {
      ctx.fillStyle = '#ec4899';
      for (const [px, py] of [
        [g.x1, g.y1],
        [g.x2, g.y2],
      ]) {
        ctx.beginPath();
        ctx.arc(px, py, 3 * invZ, 0, Math.PI * 2);
        ctx.fill();
      }
      if (g.label) {
        const mx = (g.x1 + g.x2) / 2;
        const my = (g.y1 + g.y2) / 2;
        ctx.font = `700 ${10 * invZ}px sans-serif`;
        const tw = ctx.measureText(g.label).width;
        const pw = tw + 10 * invZ;
        const ph = 16 * invZ;
        ctx.fillStyle = '#ec4899';
        ctx.beginPath();
        ctx.roundRect(mx - pw / 2, my - ph / 2, pw, ph, 4 * invZ);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(g.label, mx, my);
      }
    }
    ctx.restore();
  }

  // 2. Equal spacing distribution brackets
  for (const sp of spacings) {
    ctx.save();
    ctx.strokeStyle = '#f43f5e';
    ctx.fillStyle = '#f43f5e';
    ctx.lineWidth = 1.3 * invZ;
    const tick = 5 * invZ;
    const label = `${Math.round(sp.gap)}`;
    ctx.font = `700 ${9.5 * invZ}px sans-serif`;
    const tw = ctx.measureText(label).width;
    const pw = tw + 8 * invZ;
    const ph = 14 * invZ;

    for (const seg of sp.segments) {
      ctx.beginPath();
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
      if (sp.axis === 'x') {
        ctx.moveTo(seg.x1, seg.y1 - tick);
        ctx.lineTo(seg.x1, seg.y1 + tick);
        ctx.moveTo(seg.x2, seg.y2 - tick);
        ctx.lineTo(seg.x2, seg.y2 + tick);
      } else {
        ctx.moveTo(seg.x1 - tick, seg.y1);
        ctx.lineTo(seg.x1 + tick, seg.y1);
        ctx.moveTo(seg.x2 - tick, seg.y2);
        ctx.lineTo(seg.x2 + tick, seg.y2);
      }
      ctx.stroke();

      const mx = (seg.x1 + seg.x2) / 2;
      const my = (seg.y1 + seg.y2) / 2;
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.roundRect(mx - pw / 2, my - ph / 2, pw, ph, 3.5 * invZ);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my);
    }
    ctx.restore();
  }

  // 3. Matching Width / Height dimension brackets
  for (const sm of sizeMatches) {
    ctx.save();
    ctx.strokeStyle = '#d946ef';
    ctx.lineWidth = 1.25 * invZ;
    const tick = 4 * invZ;
    const label = `${sm.axis === 'w' ? 'W' : 'H'} ${Math.round(sm.value)}`;
    ctx.font = `700 ${9 * invZ}px sans-serif`;
    const tw = ctx.measureText(label).width;
    const pw = tw + 8 * invZ;
    const ph = 13 * invZ;

    for (const bar of sm.bars) {
      ctx.beginPath();
      ctx.moveTo(bar.x1, bar.y1);
      ctx.lineTo(bar.x2, bar.y2);
      if (sm.axis === 'w') {
        ctx.moveTo(bar.x1, bar.y1 - tick);
        ctx.lineTo(bar.x1, bar.y1 + tick);
        ctx.moveTo(bar.x2, bar.y2 - tick);
        ctx.lineTo(bar.x2, bar.y2 + tick);
      } else {
        ctx.moveTo(bar.x1 - tick, bar.y1);
        ctx.lineTo(bar.x1 + tick, bar.y1);
        ctx.moveTo(bar.x2 - tick, bar.y2);
        ctx.lineTo(bar.x2 + tick, bar.y2);
      }
      ctx.stroke();

      const mx = (bar.x1 + bar.x2) / 2;
      const my = (bar.y1 + bar.y2) / 2;
      ctx.fillStyle = '#d946ef';
      ctx.beginPath();
      ctx.roundRect(mx - pw / 2, my - ph / 2, pw, ph, 3 * invZ);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, mx, my);
    }
    ctx.restore();
  }

  ctx.restore();
}
