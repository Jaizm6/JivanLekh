import type {
  ExcaliCableKind,
  ExcaliElement,
  ExcaliFontFamily,
  ExcaliNetworkDeviceKind,
  ExcaliPaperKind,
} from './types';
import {
  DEFAULT_CHART_DATA,
  NETWORK_CABLE_META,
  NETWORK_DEVICE_META,
} from './types';
import { getCachedAttachmentData } from '../../../lib/attachmentStore';
import {
  DEFAULT_TABLE_ROWS,
  computeTableDisplayRows,
  resolveTableCellBgHex,
  resolveTableCellTextHex,
} from '../tableSheetEngine';
import {
  buildInkStrokeOutline,
  drawExtendedPaperTemplate,
  isExtendedPaperTemplate,
  isInkOutlineBrush,
  traceInkOutlineOnCanvas,
} from './inkEngine';

export function getFontCss(
  family: ExcaliFontFamily = 'hand',
  size = 16,
  options?: { bold?: boolean; italic?: boolean }
): string {
  const devanagariFallbacks =
    '"Noto Sans Devanagari", "Kohinoor Devanagari", "Mangal", "Nirmala UI"';
  const stylePrefix = options?.italic ? 'italic ' : '';
  if (family === 'mono') {
    const w = options?.bold ? 700 : 500;
    return `${stylePrefix}${w} ${size}px "JetBrains Mono", ui-monospace, SFMono-Regular, ${devanagariFallbacks}, monospace`;
  }
  if (family === 'sans') {
    const w = options?.bold ? 800 : 600;
    return `${stylePrefix}${w} ${size}px "DM Sans", "Plus Jakarta Sans", ${devanagariFallbacks}, system-ui, sans-serif`;
  }
  const w = options?.bold ? 700 : 600;
  return `${stylePrefix}${w} ${size}px "Caveat", "Segoe Print", "Bradley Hand", "Chalkboard SE", ${devanagariFallbacks}, cursive, sans-serif`;
}

export function resolveDisplayColor(color: string, isDarkBoard: boolean): string {
  if (!isDarkBoard) return color;
  if (color.toLowerCase() === '#1e1e1e' || color.toLowerCase() === '#000000') {
    return '#e5e7eb';
  }
  return color;
}

function estimateTextLineWidth(
  line: string,
  fontSize: number,
  fontFamily: ExcaliFontFamily,
  ctx?: CanvasRenderingContext2D | null
): number {
  if (ctx) {
    return ctx.measureText(line).width;
  }
  let units = 0;
  for (const ch of line) {
    const cp = ch.codePointAt(0) ?? 0;
    // Combining marks / Devanagari matras add almost zero horizontal advance
    if (
      (cp >= 0x0900 && cp <= 0x0903) ||
      (cp >= 0x093a && cp <= 0x094f) ||
      (cp >= 0x0951 && cp <= 0x0957) ||
      (cp >= 0x0962 && cp <= 0x0963)
    ) {
      units += 0.22;
    } else if (cp >= 0x0904 && cp <= 0x097f) {
      units += 0.78;
    } else if (ch === ' ') {
      units += 0.34;
    } else if (fontFamily === 'mono') {
      units += 0.62;
    } else {
      units += 0.56;
    }
  }
  return Math.max(0, units * fontSize);
}

let cachedMeasureCtx: CanvasRenderingContext2D | null | undefined;
const tapePatternCache = new Map<string, CanvasPattern>();
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (cachedMeasureCtx !== undefined) return cachedMeasureCtx;
  try {
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      cachedMeasureCtx = c.getContext('2d');
      return cachedMeasureCtx;
    }
  } catch {
    // Non-browser environment
  }
  cachedMeasureCtx = null;
  return null;
}

export function wrapTextLines(
  text: string,
  fontSize: number,
  fontFamily: ExcaliFontFamily,
  maxWrapWidth?: number,
  ctx?: CanvasRenderingContext2D | null
): string[] {
  const rawParagraphs = (text || '').split('\n');
  if (!maxWrapWidth || maxWrapWidth <= 24) {
    return rawParagraphs;
  }
  const measureWidth = (s: string) =>
    estimateTextLineWidth(s, fontSize, fontFamily, ctx);

  const out: string[] = [];
  for (const para of rawParagraphs) {
    if (!para) {
      out.push('');
      continue;
    }
    if (measureWidth(para) <= maxWrapWidth) {
      out.push(para);
      continue;
    }
    const tokens = para.split(/(\s+)/);
    let current = '';
    for (const tok of tokens) {
      if (!tok) continue;
      const candidate = current ? current + tok : tok.trimStart();
      if (!candidate) continue;
      if (measureWidth(candidate) <= maxWrapWidth || !current) {
        current = candidate;
      } else {
        out.push(current.trimEnd());
        current = tok.trimStart();
      }
    }
    if (current) out.push(current.trimEnd());
  }
  return out.length > 0 ? out : [''];
}

export function measureMultilineText(
  text: string,
  fontSize: number,
  fontFamily: ExcaliFontFamily = 'hand',
  minWidth = 80,
  maxWrapWidth = 460
): { width: number; height: number; lines: string[]; lineHeight: number } {
  const ctx = getMeasureCtx();
  if (ctx) {
    ctx.save();
    ctx.font = getFontCss(fontFamily, fontSize);
  }
  const lines = wrapTextLines(text, fontSize, fontFamily, maxWrapWidth, ctx);
  let longest = minWidth;
  for (const ln of lines) {
    const w = estimateTextLineWidth(ln, fontSize, fontFamily, ctx);
    if (w + 18 > longest) longest = w + 18;
  }
  if (ctx) ctx.restore();
  const lineHeight = Math.round(fontSize * 1.38);
  const width = Math.max(minWidth, Math.ceil(longest));
  const height = Math.max(lineHeight + 8, lines.length * lineHeight + 10);
  return { width, height, lines, lineHeight };
}

export function drawMultilineText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxWidth: number,
  fontSize: number,
  fontFamily: ExcaliFontFamily,
  align: 'left' | 'center' | 'right',
  color: string,
  options?: { bold?: boolean; italic?: boolean; underline?: boolean; lineHeight?: number }
) {
  ctx.save();
  ctx.font = getFontCss(fontFamily, fontSize, { bold: options?.bold, italic: options?.italic });
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  const wrapWidth = maxWidth > 24 ? maxWidth : undefined;
  const lines = wrapTextLines(text, fontSize, fontFamily, wrapWidth, ctx);
  const lhFactor = options?.lineHeight && options.lineHeight >= 0.8 ? options.lineHeight : 1.38;
  const lh = fontSize * lhFactor;
  const totalH = lines.length * lh;
  const startY = cy - totalH / 2 + lh / 2;
  const drawX =
    align === 'left' ? cx - maxWidth / 2 : align === 'right' ? cx + maxWidth / 2 : cx;
  lines.forEach((ln, idx) => {
    const ly = startY + idx * lh;
    ctx.fillText(ln, drawX, ly, maxWidth + 10);
    if (options?.underline && ln.trim().length > 0) {
      const mW = Math.min(maxWidth + 10, estimateTextLineWidth(ln, fontSize, fontFamily, ctx));
      const ux = align === 'left' ? drawX : align === 'right' ? drawX - mW : drawX - mW / 2;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, fontSize * 0.065);
      ctx.beginPath();
      ctx.moveTo(ux, ly + fontSize * 0.45);
      ctx.lineTo(ux + mW, ly + fontSize * 0.45);
      ctx.stroke();
      ctx.restore();
    }
  });
  ctx.restore();
}

export function resolveElementImageSrc(el: ExcaliElement): string | undefined {
  if (el.imageDataUrl) return el.imageDataUrl;
  if (el.attachmentId) return getCachedAttachmentData(el.attachmentId);
  return undefined;
}

/**
 * Deterministic PRNG seeded by element seed so Paint/Krita textures don't flicker on re-render
 */
function seededRand(seed: number): () => number {
  let s = (seed || 12345) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Shared polygon vertices generator for Sketchy / Crisp RoughJS shapes & SVG export
 */
export function getPolygonPointsForShape(
  type:
    | 'triangle'
    | 'right_triangle'
    | 'pentagon'
    | 'hexagon'
    | 'octagon'
    | 'star'
    | 'cross_plus'
    | 'parallelogram'
    | 'callout_bubble',
  b: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number }
): [number, number][] {
  const mx = (b.minX + b.maxX) / 2;
  const my = (b.minY + b.maxY) / 2;

  if (type === 'triangle') {
    return [
      [mx, b.minY],
      [b.maxX, b.maxY],
      [b.minX, b.maxY],
    ];
  }
  if (type === 'right_triangle') {
    return [
      [b.minX, b.minY],
      [b.maxX, b.maxY],
      [b.minX, b.maxY],
    ];
  }
  if (type === 'pentagon') {
    const rx = b.w / 2;
    const ry = b.h / 2;
    const pts: [number, number][] = [];
    for (let i = 0; i < 5; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      pts.push([mx + Math.cos(angle) * rx, my + Math.sin(angle) * ry]);
    }
    return pts;
  }
  if (type === 'hexagon') {
    const dx = b.w * 0.25;
    return [
      [b.minX + dx, b.minY],
      [b.maxX - dx, b.minY],
      [b.maxX, my],
      [b.maxX - dx, b.maxY],
      [b.minX + dx, b.maxY],
      [b.minX, my],
    ];
  }
  if (type === 'octagon') {
    const dx = b.w * 0.28;
    const dy = b.h * 0.28;
    return [
      [b.minX + dx, b.minY],
      [b.maxX - dx, b.minY],
      [b.maxX, b.minY + dy],
      [b.maxX, b.maxY - dy],
      [b.maxX - dx, b.maxY],
      [b.minX + dx, b.maxY],
      [b.minX, b.maxY - dy],
      [b.minX, b.minY + dy],
    ];
  }
  if (type === 'cross_plus') {
    const x1 = b.minX + b.w * 0.32;
    const x2 = b.maxX - b.w * 0.32;
    const y1 = b.minY + b.h * 0.32;
    const y2 = b.maxY - b.h * 0.32;
    return [
      [x1, b.minY],
      [x2, b.minY],
      [x2, y1],
      [b.maxX, y1],
      [b.maxX, y2],
      [x2, y2],
      [x2, b.maxY],
      [x1, b.maxY],
      [x1, y2],
      [b.minX, y2],
      [b.minX, y1],
      [x1, y1],
    ];
  }
  if (type === 'parallelogram') {
    const skew = Math.min(b.w * 0.24, 34);
    return [
      [b.minX + skew, b.minY],
      [b.maxX, b.minY],
      [b.maxX - skew, b.maxY],
      [b.minX, b.maxY],
    ];
  }
  if (type === 'star') {
    const rx = b.w / 2;
    const ry = b.h / 2;
    const pts: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
      const rFactor = i % 2 === 0 ? 1 : 0.42;
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push([mx + Math.cos(angle) * rx * rFactor, my + Math.sin(angle) * ry * rFactor]);
    }
    return pts;
  }
  // callout_bubble
  const tailY = b.maxY - Math.min(22, b.h * 0.22);
  return [
    [b.minX, b.minY],
    [b.maxX, b.minY],
    [b.maxX, tailY],
    [b.minX + b.w * 0.46, tailY],
    [b.minX + b.w * 0.22, b.maxY],
    [b.minX + b.w * 0.26, tailY],
    [b.minX, tailY],
  ];
}

export function getCylinderSvgPaths(b: {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  w: number;
  h: number;
}): { bodyPath: string; topRimPath: string } {
  const rx = Math.max(8, b.w / 2);
  const ry = Math.max(6, Math.min(20, b.h * 0.16));
  const topY = b.minY + ry;
  const botY = b.maxY - ry;
  const bodyPath = `M ${b.minX} ${topY} A ${rx} ${ry} 0 1 1 ${b.maxX} ${topY} L ${b.maxX} ${botY} A ${rx} ${ry} 0 1 1 ${b.minX} ${botY} Z`;
  const topRimPath = `M ${b.minX} ${topY} A ${rx} ${ry} 0 0 0 ${b.maxX} ${topY}`;
  return { bodyPath, topRimPath };
}

export function getCloudSvgPath(b: {
  minX: number;
  minY: number;
  w: number;
  h: number;
}): string {
  const x = b.minX;
  const y = b.minY;
  const w = b.w;
  const h = b.h;
  return `M ${x + w * 0.22} ${y + h * 0.84} C ${x + w * 0.04} ${y + h * 0.84}, ${x} ${y + h * 0.56}, ${x + w * 0.14} ${y + h * 0.44} C ${x + w * 0.14} ${y + h * 0.2}, ${x + w * 0.36} ${y + h * 0.08}, ${x + w * 0.52} ${y + h * 0.2} C ${x + w * 0.68} ${y + h * 0.06}, ${x + w * 0.9} ${y + h * 0.22}, ${x + w * 0.87} ${y + h * 0.44} C ${x + w} ${y + h * 0.54}, ${x + w * 0.96} ${y + h * 0.84}, ${x + w * 0.78} ${y + h * 0.84} Z`;
}

export function getDocumentSvgPath(b: {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  w: number;
  h: number;
}): string {
  const waveY = b.maxY - Math.min(18, b.h * 0.14);
  const amp = Math.min(12, b.h * 0.1);
  return `M ${b.minX} ${b.minY} L ${b.maxX} ${b.minY} L ${b.maxX} ${waveY} Q ${b.minX + b.w * 0.75} ${waveY - amp} ${b.minX + b.w * 0.5} ${waveY} Q ${b.minX + b.w * 0.25} ${waveY + amp} ${b.minX} ${waveY} Z`;
}

export function rotatePointAround(
  px: number,
  py: number,
  cx: number,
  cy: number,
  angleRad: number
): { x: number; y: number } {
  if (!angleRad) return { x: px, y: py };
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const dx = px - cx;
  const dy = py - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

export function buildWavyLinePoints(
  pStart: [number, number],
  pEnd: [number, number],
  amplitude = 7,
  wavelength = 22
): [number, number][] {
  const dx = pEnd[0] - pStart[0];
  const dy = pEnd[1] - pStart[1];
  const len = Math.hypot(dx, dy);
  if (len < 4) return [pStart, pEnd];
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const halfWaves = Math.max(2, Math.round(len / Math.max(8, wavelength * 0.5)));
  const steps = Math.max(12, halfWaves * 6);
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const dist = t * len;
    const env = i === 0 || i === steps ? 0 : 1;
    const wave = Math.sin(t * halfWaves * Math.PI) * amplitude * env;
    out.push([pStart[0] + ux * dist + nx * wave, pStart[1] + uy * dist + ny * wave]);
  }
  return out;
}

export function getWavyLineSvgPath(
  pStart: [number, number],
  pEnd: [number, number],
  amplitude = 7,
  wavelength = 22
): string {
  const pts = buildWavyLinePoints(pStart, pEnd, amplitude, wavelength);
  if (pts.length === 0) return '';
  return (
    `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)} ` +
    pts
      .slice(1)
      .map((p) => `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`)
      .join(' ')
  );
}

export function getGraphAxesSvgPaths(b: {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  w: number;
  h: number;
}): { mainPath: string; arrowHeadsPath: string; ticksPath: string } {
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const mainPath = `M ${cx} ${b.maxY} L ${cx} ${b.minY} M ${b.minX} ${cy} L ${b.maxX} ${cy}`;
  const ah = Math.max(6, Math.min(14, Math.min(b.w, b.h) * 0.1));
  const arrowHeadsPath =
    `M ${cx - ah * 0.6} ${b.minY + ah} L ${cx} ${b.minY} L ${cx + ah * 0.6} ${b.minY + ah} ` +
    `M ${cx - ah * 0.6} ${b.maxY - ah} L ${cx} ${b.maxY} L ${cx + ah * 0.6} ${b.maxY - ah} ` +
    `M ${b.maxX - ah} ${cy - ah * 0.6} L ${b.maxX} ${cy} L ${b.maxX - ah} ${cy + ah * 0.6} ` +
    `M ${b.minX + ah} ${cy - ah * 0.6} L ${b.minX} ${cy} L ${b.minX + ah} ${cy + ah * 0.6}`;

  const tickStep = Math.max(18, Math.min(40, Math.round(Math.min(b.w, b.h) / 6)));
  const tickParts: string[] = [];
  for (let d = tickStep; d < b.w / 2 - ah; d += tickStep) {
    tickParts.push(`M ${cx + d} ${cy - 4} L ${cx + d} ${cy + 4}`);
    tickParts.push(`M ${cx - d} ${cy - 4} L ${cx - d} ${cy + 4}`);
  }
  for (let d = tickStep; d < b.h / 2 - ah; d += tickStep) {
    tickParts.push(`M ${cx - 4} ${cy + d} L ${cx + 4} ${cy + d}`);
    tickParts.push(`M ${cx - 4} ${cy - d} L ${cx + 4} ${cy - d}`);
  }
  return { mainPath, arrowHeadsPath, ticksPath: tickParts.join(' ') };
}

export function get3DShapeSvgData(
  kind:
    | 'cube_3d'
    | 'sphere_3d'
    | 'cone_3d'
    | 'pyramid_3d'
    | 'hemisphere_top'
    | 'hemisphere_bottom'
    | 'stacked_ovals',
  b: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number }
): { solidPaths: string[]; dashedPaths: string[]; fillPath: string } {
  const { minX, minY, maxX, maxY, w, h } = b;
  const mx = (minX + maxX) / 2;
  const my = (minY + maxY) / 2;

  if (kind === 'cube_3d') {
    const dx = Math.max(10, Math.min(w * 0.28, 48));
    const dy = Math.max(10, Math.min(h * 0.28, 42));
    const fw = Math.max(10, w - dx);
    const fh = Math.max(10, h - dy);
    const fx = minX;
    const fy = minY + dy;
    const bx = fx + dx;
    const by = minY;
    const fillPath = `M ${fx} ${fy} L ${bx} ${by} L ${maxX} ${by} L ${maxX} ${by + fh} L ${fx + fw} ${maxY} L ${fx} ${maxY} Z`;
    const solidPaths = [
      `M ${fx} ${fy} H ${fx + fw} V ${fy + fh} H ${fx} Z`,
      `M ${fx} ${fy} L ${bx} ${by} H ${bx + fw} V ${by + fh} L ${fx + fw} ${fy + fh}`,
      `M ${fx + fw} ${fy} L ${bx + fw} ${by}`,
    ];
    const dashedPaths = [
      `M ${bx} ${by} V ${by + fh} H ${bx + fw}`,
      `M ${fx} ${fy + fh} L ${bx} ${by + fh}`,
    ];
    return { solidPaths, dashedPaths, fillPath };
  }

  if (kind === 'sphere_3d') {
    const rx = Math.max(8, w / 2);
    const ry = Math.max(8, h / 2);
    const eqRy = Math.max(5, ry * 0.34);
    const merRx = Math.max(5, rx * 0.36);
    const fillPath = `M ${mx - rx} ${my} A ${rx} ${ry} 0 1 0 ${mx + rx} ${my} A ${rx} ${ry} 0 1 0 ${mx - rx} ${my} Z`;
    const solidPaths = [
      fillPath,
      `M ${mx - rx} ${my} A ${rx} ${eqRy} 0 0 0 ${mx + rx} ${my}`,
      `M ${mx} ${my - ry} A ${merRx} ${ry} 0 0 1 ${mx} ${my + ry}`,
    ];
    const dashedPaths = [
      `M ${mx - rx} ${my} A ${rx} ${eqRy} 0 0 1 ${mx + rx} ${my}`,
      `M ${mx} ${my - ry} A ${merRx} ${ry} 0 0 0 ${mx} ${my + ry}`,
    ];
    return { solidPaths, dashedPaths, fillPath };
  }

  if (kind === 'cone_3d') {
    const rx = Math.max(8, w / 2);
    const baseRy = Math.max(6, Math.min(22, h * 0.16));
    const cy = maxY - baseRy;
    const fillPath = `M ${mx} ${minY} L ${maxX} ${cy} A ${rx} ${baseRy} 0 0 1 ${minX} ${cy} Z`;
    const solidPaths = [
      `M ${mx} ${minY} L ${minX} ${cy} A ${rx} ${baseRy} 0 0 0 ${maxX} ${cy} Z`,
    ];
    const dashedPaths = [`M ${minX} ${cy} A ${rx} ${baseRy} 0 0 1 ${maxX} ${cy}`];
    return { solidPaths, dashedPaths, fillPath };
  }

  if (kind === 'hemisphere_top') {
    const rx = Math.max(8, w / 2);
    const baseRy = Math.max(6, Math.min(24, h * 0.2));
    const baseY = maxY - baseRy;
    const domeRy = Math.max(8, baseY - minY);
    const fillPath = `M ${minX} ${baseY} A ${rx} ${domeRy} 0 0 1 ${maxX} ${baseY} A ${rx} ${baseRy} 0 0 1 ${minX} ${baseY} Z`;
    const solidPaths = [
      `M ${minX} ${baseY} A ${rx} ${domeRy} 0 0 1 ${maxX} ${baseY}`,
      `M ${minX} ${baseY} A ${rx} ${baseRy} 0 0 0 ${maxX} ${baseY}`,
    ];
    const dashedPaths = [`M ${minX} ${baseY} A ${rx} ${baseRy} 0 0 1 ${maxX} ${baseY}`];
    return { solidPaths, dashedPaths, fillPath };
  }

  if (kind === 'hemisphere_bottom') {
    const rx = Math.max(8, w / 2);
    const topRy = Math.max(6, Math.min(24, h * 0.2));
    const topY = minY + topRy;
    const bowlRy = Math.max(8, maxY - topY);
    const fillPath = `M ${minX} ${topY} A ${rx} ${topRy} 0 0 1 ${maxX} ${topY} A ${rx} ${bowlRy} 0 0 1 ${minX} ${topY} Z`;
    const solidPaths = [
      `M ${minX} ${topY} A ${rx} ${topRy} 0 0 1 ${maxX} ${topY}`,
      `M ${minX} ${topY} A ${rx} ${topRy} 0 0 0 ${maxX} ${topY}`,
      `M ${minX} ${topY} A ${rx} ${bowlRy} 0 0 0 ${maxX} ${topY}`,
    ];
    const dashedPaths = [`M ${minX} ${topY} A ${rx} ${topRy} 0 0 1 ${maxX} ${topY}`];
    return { solidPaths, dashedPaths, fillPath };
  }

  if (kind === 'stacked_ovals') {
    const rx = Math.max(8, w / 2);
    const ringRy = Math.max(5, Math.min(18, h * 0.14));
    const ys = [minY + ringRy, minY + h * 0.42, maxY - ringRy];
    const solidPaths = ys.map(
      (ry) => `M ${minX} ${ry} A ${rx} ${ringRy} 0 0 0 ${maxX} ${ry}`
    );
    const dashedPaths = ys.map(
      (ry) => `M ${minX} ${ry} A ${rx} ${ringRy} 0 0 1 ${maxX} ${ry}`
    );
    const fillPath = `M ${minX} ${ys[0]} A ${rx} ${ringRy} 0 0 1 ${maxX} ${ys[0]} L ${maxX} ${ys[2]} A ${rx} ${ringRy} 0 0 1 ${minX} ${ys[2]} Z`;
    return { solidPaths, dashedPaths, fillPath };
  }

  // pyramid_3d
  const apexX = mx;
  const apexY = minY;
  const fl: [number, number] = [minX + w * 0.08, maxY - h * 0.14];
  const fm: [number, number] = [minX + w * 0.56, maxY];
  const fr: [number, number] = [maxX, maxY - h * 0.2];
  const bk: [number, number] = [minX + w * 0.44, maxY - h * 0.34];
  const fillPath = `M ${apexX} ${apexY} L ${fr[0]} ${fr[1]} L ${fm[0]} ${fm[1]} L ${fl[0]} ${fl[1]} Z`;
  const solidPaths = [
    `M ${apexX} ${apexY} L ${fl[0]} ${fl[1]} L ${fm[0]} ${fm[1]} L ${fr[0]} ${fr[1]} Z`,
    `M ${apexX} ${apexY} L ${fm[0]} ${fm[1]}`,
  ];
  const dashedPaths = [
    `M ${fl[0]} ${fl[1]} L ${bk[0]} ${bk[1]} L ${fr[0]} ${fr[1]}`,
    `M ${apexX} ${apexY} L ${bk[0]} ${bk[1]}`,
  ];
  return { solidPaths, dashedPaths, fillPath };
}

/**
 * Draw Canvas Paper Guides (Dots, Grid, Ruled, Isometric, Cornell, Perspective)
 */
export function drawPaperPattern(
  ctx: CanvasRenderingContext2D,
  pattern: ExcaliPaperKind,
  width: number,
  height: number,
  vpX: number,
  vpY: number,
  zoom: number,
  isDarkBoard: boolean
) {
  if (pattern === 'plain') return;

  ctx.save();
  const lineCol = isDarkBoard ? 'rgba(148,163,184,0.13)' : 'rgba(100,116,139,0.14)';
  const accentCol = isDarkBoard ? 'rgba(244,63,94,0.22)' : 'rgba(225,29,72,0.18)';

  if (pattern === 'dots') {
    const step = 20 * zoom;
    if (step >= 7) {
      ctx.fillStyle = isDarkBoard ? 'rgba(148,163,184,0.2)' : 'rgba(100,116,139,0.22)';
      const sx = ((vpX % step) + step) % step;
      const sy = ((vpY % step) + step) % step;
      for (let x = sx; x < width; x += step) {
        for (let y = sy; y < height; y += step) {
          ctx.fillRect(x - 0.85, y - 0.85, 1.7, 1.7);
        }
      }
    }
  } else if (pattern === 'grid') {
    const step = 24 * zoom;
    if (step >= 8) {
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 1;
      const sx = ((vpX % step) + step) % step;
      const sy = ((vpY % step) + step) % step;
      ctx.beginPath();
      for (let x = sx; x < width; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = sy; y < height; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
    }
  } else if (pattern === 'ruled') {
    const step = 28 * zoom;
    if (step >= 10) {
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 1;
      const sy = ((vpY % step) + step) % step;
      ctx.beginPath();
      for (let y = sy; y < height; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
    }
  } else if (pattern === 'cornell') {
    const step = 28 * zoom;
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 1;
    const sy = ((vpY % step) + step) % step;
    ctx.beginPath();
    for (let y = sy; y < height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 1.4;
    const marginX = Math.min(width * 0.26, Math.max(72, vpX + 180 * zoom));
    ctx.beginPath();
    ctx.moveTo(marginX, 0);
    ctx.lineTo(marginX, height);
    ctx.stroke();
  } else if (pattern === 'isometric') {
    const step = 36 * zoom;
    if (step >= 12) {
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const diag = Math.max(width, height) * 1.5;
      for (let x = -diag; x < width + diag; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x + height * 0.577, height);
        ctx.moveTo(x, 0);
        ctx.lineTo(x - height * 0.577, height);
      }
      ctx.stroke();
    }
  } else if (pattern === 'perspective') {
    const vx = width / 2 + vpX * 0.12;
    const vy = height / 2 + vpY * 0.12;
    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI * 2) / 16;
      ctx.moveTo(vx, vy);
      ctx.lineTo(vx + Math.cos(a) * Math.max(width, height), vy + Math.sin(a) * Math.max(width, height));
    }
    ctx.stroke();
  } else if (isExtendedPaperTemplate(pattern)) {
    drawExtendedPaperTemplate(ctx, pattern, width, height, vpX, vpY, zoom, isDarkBoard);
  }

  ctx.restore();
}

/**
 * Draw all 12 Paint & Krita Brush Strokes:
 * Pen, Calligraphy, Airbrush, Charcoal, Watercolor, Oil Impasto, 1-Bit Pixel,
 * Pastel Smudge, Ink Splatter, Highlighter, Stipple, Study Masking Tape
 */
export function drawFreedrawBrush(
  ctx: CanvasRenderingContext2D,
  el: ExcaliElement,
  isDarkBoard: boolean
) {
  const pts = el.points || [];
  if (pts.length === 0) return;
  const stroke = resolveDisplayColor(el.strokeColor, isDarkBoard);
  const brush = el.brushKind ?? 'pen';
  const rand = seededRand(el.seed || 777);

  const tracePath = () => {
    ctx.beginPath();
    ctx.moveTo(el.x + pts[0].x, el.y + pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const xc = el.x + (pts[i].x + pts[i + 1].x) / 2;
      const yc = el.y + (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(el.x + pts[i].x, el.y + pts[i].y, xc, yc);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(el.x + last.x, el.y + last.y);
  };

  ctx.save();
  if (brush === 'eraser_paint') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = '#000000';
    if (el.cutMaskPoly && el.cutMaskPoly.length >= 3) {
      const poly = el.cutMaskPoly;
      ctx.beginPath();
      ctx.moveTo(el.x + poly[0].x, el.y + poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(el.x + poly[i].x, el.y + poly[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    const baseW = Math.max(4, el.strokeWidth);
    const hasPressure = pts.some(
      (pt) => typeof pt.p === 'number' && Number.isFinite(pt.p) && Math.abs(pt.p - 0.5) > 0.01
    );
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (pts.length === 1) {
      const p0Scale =
        hasPressure && typeof pts[0].p === 'number' ? 0.45 + pts[0].p * 0.9 : 1;
      const r = Math.max(2, (baseW * p0Scale) / 2);
      ctx.beginPath();
      ctx.arc(el.x + pts[0].x, el.y + pts[0].y, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (hasPressure) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const pAvg =
          ((typeof a.p === 'number' ? a.p : 0.5) + (typeof b.p === 'number' ? b.p : 0.5)) / 2;
        ctx.lineWidth = Math.max(4, baseW * (0.45 + pAvg * 0.9));
        ctx.beginPath();
        ctx.moveTo(el.x + a.x, el.y + a.y);
        ctx.lineTo(el.x + b.x, el.y + b.y);
        ctx.stroke();
      }
    } else {
      ctx.lineWidth = baseW;
      tracePath();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (el.blendMode && el.blendMode !== 'normal') {
    ctx.globalCompositeOperation = el.blendMode;
  }
  const baseAlpha = Math.max(0.08, Math.min(1, (el.opacity ?? 100) / 100));

  if (brush === 'tape') {
    const w = Math.max(8, Math.min(64, Math.round(el.strokeWidth * 2.95)));
    const tapeHex = el.strokeColor || '#60a5fa';
    const pattern = el.tapePattern ?? 'striped';
    const endStyle = el.tapeEndStyle ?? 'straight';
    const isRectTape = el.tapeDrawMode === 'rectangle' && el.width >= 6 && el.height >= 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (el.tapeRevealed) {
      ctx.globalAlpha = 0.24;
      ctx.strokeStyle = tapeHex;
      ctx.setLineDash([6, 6]);
      if (isRectTape) {
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(el.x, el.y, el.width, el.height, Math.min(10, Math.min(el.width, el.height) * 0.25));
        ctx.stroke();
      } else {
        ctx.lineWidth = w;
        tracePath();
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    const isSheer = pattern === 'sheer' || Boolean(el.tapeTransparent);
    const tapeAlpha = isSheer
      ? Math.max(0.2, Math.min(0.5, baseAlpha * 0.48))
      : Math.max(0.28, Math.min(1, baseAlpha));

    const drawTornEnds = () => {
      if (endStyle !== 'torn' || pts.length < 2) return;
      const drawCap = (x: number, y: number, ang: number) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.fillStyle = tapeHex;
        const teeth = 5;
        const step = w / teeth;
        ctx.beginPath();
        ctx.moveTo(0, -w / 2);
        for (let i = 0; i < teeth; i++) {
          const y0 = -w / 2 + i * step;
          ctx.lineTo(5.5, y0 + step * 0.5);
          ctx.lineTo(0, y0 + step);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      const p0 = pts[0];
      const p1 = pts[1];
      drawCap(el.x + p0.x, el.y + p0.y, Math.atan2(p0.y - p1.y, p0.x - p1.x));
      const pn = pts[pts.length - 1];
      const pm = pts[pts.length - 2];
      drawCap(el.x + pn.x, el.y + pn.y, Math.atan2(pn.y - pm.y, pn.x - pm.x));
    };

    const makeTapePatternStyle = (): string | CanvasPattern => {
      if (pattern === 'solid') return tapeHex;
      if (typeof document === 'undefined' || typeof ctx.createPattern !== 'function') {
        return tapeHex;
      }
      const cacheKey = `${pattern}:${tapeHex}`;
      const cached = tapePatternCache.get(cacheKey);
      if (cached) return cached;

      const tile = document.createElement('canvas');
      let sizeX = 16;
      let sizeY = 16;
      if (pattern === 'grid') {
        sizeX = 14;
        sizeY = 14;
      } else if (pattern === 'chevron') {
        sizeX = 20;
        sizeY = 16;
      } else if (pattern === 'floral') {
        sizeX = 28;
        sizeY = 28;
      } else if (pattern === 'sheer') {
        sizeX = 24;
        sizeY = 24;
      }
      tile.width = sizeX;
      tile.height = sizeY;
      const tctx = tile.getContext('2d');
      if (!tctx) return tapeHex;

      tctx.fillStyle = tapeHex;
      tctx.fillRect(0, 0, sizeX, sizeY);
      tctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      tctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';

      if (pattern === 'striped') {
        tctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
        tctx.lineWidth = 3.2;
        tctx.beginPath();
        tctx.moveTo(-4, 12);
        tctx.lineTo(12, -4);
        tctx.moveTo(0, 16);
        tctx.lineTo(16, 0);
        tctx.moveTo(4, 20);
        tctx.lineTo(20, 4);
        tctx.stroke();
      } else if (pattern === 'checkered') {
        tctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        tctx.fillRect(0, 0, 8, 8);
        tctx.fillRect(8, 8, 8, 8);
      } else if (pattern === 'dotted') {
        tctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        tctx.beginPath();
        tctx.arc(4, 4, 2.7, 0, Math.PI * 2);
        tctx.arc(12, 12, 2.7, 0, Math.PI * 2);
        tctx.fill();
      } else if (pattern === 'grid') {
        tctx.strokeStyle = 'rgba(255, 255, 255, 0.68)';
        tctx.lineWidth = 1.25;
        tctx.beginPath();
        tctx.moveTo(0.6, 0);
        tctx.lineTo(0.6, sizeY);
        tctx.moveTo(0, 0.6);
        tctx.lineTo(sizeX, 0.6);
        tctx.stroke();
      } else if (pattern === 'chevron') {
        tctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
        tctx.lineWidth = 2.6;
        tctx.lineJoin = 'round';
        tctx.lineCap = 'round';
        tctx.beginPath();
        tctx.moveTo(-2, 10);
        tctx.lineTo(10, 2);
        tctx.lineTo(22, 10);
        tctx.moveTo(-2, 18);
        tctx.lineTo(10, 10);
        tctx.lineTo(22, 18);
        tctx.stroke();
      } else if (pattern === 'floral') {
        const drawFlower = (fx: number, fy: number) => {
          tctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
          for (let p = 0; p < 5; p++) {
            const ang = (p * Math.PI * 2) / 5;
            tctx.beginPath();
            tctx.arc(fx + Math.cos(ang) * 3.6, fy + Math.sin(ang) * 3.6, 2.4, 0, Math.PI * 2);
            tctx.fill();
          }
          tctx.fillStyle = '#fef08a';
          tctx.beginPath();
          tctx.arc(fx, fy, 2.1, 0, Math.PI * 2);
          tctx.fill();
        };
        drawFlower(7, 7);
        drawFlower(21, 21);
      } else if (pattern === 'sheer') {
        tctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        tctx.lineWidth = 5;
        tctx.beginPath();
        tctx.moveTo(-6, 18);
        tctx.lineTo(18, -6);
        tctx.moveTo(6, 30);
        tctx.lineTo(30, 6);
        tctx.stroke();
      }

      const patObj = ctx.createPattern(tile, 'repeat');
      if (!patObj) return tapeHex;
      if (tapePatternCache.size >= 64) {
        const firstKey = tapePatternCache.keys().next().value;
        if (firstKey) tapePatternCache.delete(firstKey);
      }
      tapePatternCache.set(cacheKey, patObj);
      return patObj;
    };

    const drawSpineAlignedPatternStroke = (): boolean => {
      if (pattern === 'solid' || pattern === 'ribbon' || typeof document === 'undefined' || pts.length < 2) {
        return false;
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const pad = w + 8;
      const offW = Math.max(8, Math.ceil(maxX - minX + pad * 2));
      const offH = Math.max(8, Math.ceil(maxY - minY + pad * 2));
      if (offW > 4096 || offH > 4096) return false;
      const off = document.createElement('canvas');
      off.width = offW;
      off.height = offH;
      const octx = off.getContext('2d');
      if (!octx || typeof octx.translate !== 'function' || typeof octx.rotate !== 'function') {
        return false;
      }
      const ox = pad - minX;
      const oy = pad - minY;
      // Flatten path into dense polyline segments matching quadratic smoothing
      const poly: Array<{ x: number; y: number }> = [{ x: pts[0].x + ox, y: pts[0].y + oy }];
      if (pts.length === 2) {
        poly.push({ x: pts[1].x + ox, y: pts[1].y + oy });
      } else {
        for (let i = 1; i < pts.length - 1; i++) {
          const p0 = poly[poly.length - 1];
          const cx = pts[i].x + ox;
          const cy = pts[i].y + oy;
          const mx = (pts[i].x + pts[i + 1].x) / 2 + ox;
          const my = (pts[i].y + pts[i + 1].y) / 2 + oy;
          const segLen = Math.hypot(cx - p0.x, cy - p0.y) + Math.hypot(mx - cx, my - cy);
          const steps = Math.max(2, Math.min(8, Math.ceil(segLen / 6)));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const mt = 1 - t;
            poly.push({
              x: mt * mt * p0.x + 2 * mt * t * cx + t * t * mx,
              y: mt * mt * p0.y + 2 * mt * t * cy + t * t * my,
            });
          }
        }
        const last = pts[pts.length - 1];
        poly.push({ x: last.x + ox, y: last.y + oy });
      }

      const traceLocal = () => {
        octx.beginPath();
        octx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) {
          octx.lineTo(poly[i].x, poly[i].y);
        }
      };

      // Base ribbon shape
      octx.lineCap = endStyle === 'torn' ? 'butt' : 'round';
      octx.lineJoin = 'round';
      octx.strokeStyle = tapeHex;
      octx.lineWidth = w;
      traceLocal();
      octx.stroke();

      // Clip pattern strictly inside the rounded ribbon silhouette
      octx.globalCompositeOperation = 'source-atop';
      const step =
        pattern === 'floral'
          ? Math.max(14, w * 1.15)
          : pattern === 'sheer'
            ? Math.max(14, w * 1.1)
            : pattern === 'dotted'
              ? Math.max(7.5, w * 0.72)
              : pattern === 'checkered'
                ? Math.max(5.5, w * 0.5)
                : Math.max(6.5, w * 0.62);

      let carry = step * 0.45;
      let stampIdx = 0;
      const stampAt = (sx: number, sy: number, ang: number) => {
        octx.save();
        octx.translate(sx, sy);
        octx.rotate(ang);
        if (pattern === 'chevron') {
          const halfSpan = w * 0.42;
          const depth = Math.max(3, w * 0.28);
          octx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
          octx.lineWidth = Math.max(1.5, w * 0.17);
          octx.lineCap = 'round';
          octx.lineJoin = 'round';
          octx.beginPath();
          octx.moveTo(-depth, -halfSpan);
          octx.lineTo(depth * 0.5, 0);
          octx.lineTo(-depth, halfSpan);
          octx.stroke();
        } else if (pattern === 'dotted') {
          const dotR = Math.max(1.6, w * 0.17);
          const offY = w >= 12 ? (stampIdx % 2 === 0 ? -w * 0.2 : w * 0.2) : 0;
          octx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          octx.beginPath();
          octx.arc(0, offY, dotR, 0, Math.PI * 2);
          octx.fill();
        } else if (pattern === 'striped') {
          octx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
          octx.lineWidth = Math.max(1.6, w * 0.24);
          octx.beginPath();
          octx.moveTo(-w * 0.35, -w * 0.62);
          octx.lineTo(w * 0.35, w * 0.62);
          octx.stroke();
        } else if (pattern === 'checkered') {
          const cell = step;
          octx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          if (stampIdx % 2 === 0) {
            octx.fillRect(-cell / 2, -w * 0.55, cell, w * 0.55);
          } else {
            octx.fillRect(-cell / 2, 0, cell, w * 0.55);
          }
        } else if (pattern === 'grid') {
          octx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
          octx.lineWidth = Math.max(1, w * 0.08);
          octx.beginPath();
          octx.moveTo(0, -w * 0.6);
          octx.lineTo(0, w * 0.6);
          octx.stroke();
        } else if (pattern === 'floral') {
          const petalDist = Math.max(2.2, w * 0.17);
          const petalR = Math.max(1.4, w * 0.12);
          octx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          for (let p = 0; p < 5; p++) {
            const pa = (p * Math.PI * 2) / 5;
            octx.beginPath();
            octx.arc(Math.cos(pa) * petalDist, Math.sin(pa) * petalDist, petalR, 0, Math.PI * 2);
            octx.fill();
          }
          octx.fillStyle = '#fef08a';
          octx.beginPath();
          octx.arc(0, 0, Math.max(1.2, w * 0.1), 0, Math.PI * 2);
          octx.fill();
        } else if (pattern === 'sheer') {
          octx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
          octx.lineWidth = Math.max(2.8, w * 0.28);
          octx.beginPath();
          octx.moveTo(-w * 0.3, -w * 0.65);
          octx.lineTo(w * 0.3, w * 0.65);
          octx.stroke();
        }
        octx.restore();
        stampIdx++;
      };

      if (pattern === 'grid') {
        octx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        octx.lineWidth = Math.max(1, w * 0.08);
        traceLocal();
        octx.stroke();
      }

      for (let i = 1; i < poly.length; i++) {
        const a = poly[i - 1];
        const b = poly[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const segLen = Math.hypot(dx, dy);
        if (segLen < 0.01) continue;
        const ang = Math.atan2(dy, dx);
        let d = carry;
        while (d <= segLen) {
          const ratio = d / segLen;
          stampAt(a.x + dx * ratio, a.y + dy * ratio, ang);
          d += step;
        }
        carry = d - segLen;
      }

      octx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = tapeAlpha;
      ctx.drawImage(off, el.x + minX - pad, el.y + minY - pad);
      return true;
    };

    const drawHollowRibbonStroke = () => {
      // True hollow transparent interior so canvas grid/content remains visible inside the tape outline
      if (typeof document !== 'undefined' && pts.length >= 2) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        const pad = w + 6;
        const offW = Math.max(8, Math.ceil(maxX - minX + pad * 2));
        const offH = Math.max(8, Math.ceil(maxY - minY + pad * 2));
        if (offW <= 4096 && offH <= 4096) {
          const off = document.createElement('canvas');
          off.width = offW;
          off.height = offH;
          const octx = off.getContext('2d');
          if (octx) {
            const ox = pad - minX;
            const oy = pad - minY;
            octx.lineCap = 'round';
            octx.lineJoin = 'round';
            const traceLocal = () => {
              octx.beginPath();
              if (pts.length === 2) {
                octx.moveTo(pts[0].x + ox, pts[0].y + oy);
                octx.lineTo(pts[1].x + ox, pts[1].y + oy);
              } else {
                octx.moveTo(pts[0].x + ox, pts[0].y + oy);
                for (let i = 1; i < pts.length - 1; i++) {
                  const mx = (pts[i].x + pts[i + 1].x) / 2 + ox;
                  const my = (pts[i].y + pts[i + 1].y) / 2 + oy;
                  octx.quadraticCurveTo(pts[i].x + ox, pts[i].y + oy, mx, my);
                }
                const last = pts[pts.length - 1];
                octx.lineTo(last.x + ox, last.y + oy);
              }
            };
            octx.strokeStyle = tapeHex;
            octx.lineWidth = w;
            traceLocal();
            octx.stroke();

            octx.globalCompositeOperation = 'destination-out';
            octx.lineWidth = Math.max(2, w - 3.6);
            traceLocal();
            octx.stroke();

            ctx.globalAlpha = tapeAlpha;
            ctx.drawImage(off, el.x + minX - pad, el.y + minY - pad);
            return;
          }
        }
      }
      ctx.globalAlpha = tapeAlpha;
      ctx.strokeStyle = tapeHex;
      ctx.lineWidth = Math.max(2, w * 0.2);
      tracePath();
      ctx.stroke();
    };

    ctx.globalAlpha = tapeAlpha;

    if (isRectTape) {
      const rx = el.x;
      const ry = el.y;
      const rw = el.width;
      const rh = el.height;
      const radius = Math.min(12, Math.min(rw, rh) * 0.28);
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, radius);
      if (pattern === 'ribbon') {
        ctx.strokeStyle = tapeHex;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        if (rw > 10 && rh > 10) {
          ctx.beginPath();
          ctx.roundRect(rx + 3.5, ry + 3.5, rw - 7, rh - 7, Math.max(2, radius - 3));
          ctx.lineWidth = 1.1;
          ctx.globalAlpha = tapeAlpha * 0.72;
          ctx.stroke();
        }
        ctx.restore();
        return;
      }
      ctx.fillStyle = makeTapePatternStyle();
      ctx.fill();
      ctx.restore();
      return;
    }

    if (pattern === 'ribbon') {
      drawHollowRibbonStroke();
      ctx.restore();
      return;
    }

    if (drawSpineAlignedPatternStroke()) {
      drawTornEnds();
      ctx.restore();
      return;
    }

    const tapeStyle = makeTapePatternStyle();
    ctx.strokeStyle = tapeStyle;
    ctx.lineWidth = w;
    ctx.lineCap = endStyle === 'torn' ? 'butt' : 'round';
    ctx.lineJoin = 'round';
    tracePath();
    ctx.stroke();
    drawTornEnds();

    // Subtle fallback hint only when CanvasPattern isn't available (e.g. jsdom unit tests)
    if (typeof tapeStyle === 'string' && pattern !== 'solid') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = Math.max(1.8, w * (pattern === 'checkered' ? 0.45 : 0.16));
      if (pattern === 'striped' || pattern === 'chevron' || pattern === 'checkered') {
        ctx.setLineDash([6, 6]);
      } else if (pattern === 'dotted') {
        ctx.setLineDash([1, 8]);
      } else if (pattern === 'grid') {
        ctx.setLineDash([2, 6]);
      }
      tracePath();
      ctx.stroke();
    }

    ctx.restore();
    return;
  }

  if (brush === 'highlighter') {
    ctx.globalAlpha = Math.min(0.42, baseAlpha * 0.45);
    ctx.strokeStyle = el.strokeColor === '#1e1e1e' ? '#fde047' : stroke;
    ctx.lineWidth = Math.max(12, el.strokeWidth * 4);
    ctx.lineCap = el.highlighterTip === 'round' ? 'round' : 'butt';
    ctx.lineJoin = 'round';
    tracePath();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // INK-1: Smooth variable-width outlines via perfect-freehand (uses real pressure when present, velocity simulation otherwise).
  if (
    isInkOutlineBrush(brush) &&
    pts.length >= 2 &&
    el.strokeStyle !== 'dashed' &&
    el.strokeStyle !== 'dotted'
  ) {
    const outline = buildInkStrokeOutline(pts, el.strokeWidth, brush);
    if (outline.length >= 2) {
      ctx.globalAlpha = brush === 'ballpoint' ? baseAlpha * 0.92 : baseAlpha;
      ctx.fillStyle = stroke;
      traceInkOutlineOnCanvas(ctx, outline, el.x, el.y);
      ctx.fill();
      ctx.restore();
      return;
    }
  }

  if (brush === 'pen_fine') {
    ctx.globalAlpha = baseAlpha;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(0.6, el.strokeWidth * 0.58);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(el.x + pts[0].x, el.y + pts[0].y, Math.max(0.7, el.strokeWidth * 0.3), 0, Math.PI * 2);
      ctx.fillStyle = stroke;
      ctx.fill();
    } else {
      tracePath();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (brush === 'ballpoint') {
    ctx.strokeStyle = stroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (pts.length === 1) {
      ctx.globalAlpha = baseAlpha * 0.9;
      ctx.beginPath();
      ctx.arc(el.x + pts[0].x, el.y + pts[0].y, Math.max(0.9, el.strokeWidth * 0.45), 0, Math.PI * 2);
      ctx.fillStyle = stroke;
      ctx.fill();
    } else {
      for (let i = 1; i < pts.length; i++) {
        const dist = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        const press = Math.max(0.62, Math.min(1.05, 1.0 - dist * 0.014));
        ctx.globalAlpha = baseAlpha * (0.76 + press * 0.16);
        ctx.lineWidth = Math.max(0.7, el.strokeWidth * 0.82 * press);
        ctx.beginPath();
        ctx.moveTo(el.x + pts[i - 1].x, el.y + pts[i - 1].y);
        ctx.lineTo(el.x + pts[i].x, el.y + pts[i].y);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'brush_pen') {
    ctx.strokeStyle = stroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = baseAlpha;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(el.x + pts[0].x, el.y + pts[0].y, Math.max(1.5, el.strokeWidth * 0.8), 0, Math.PI * 2);
      ctx.fillStyle = stroke;
      ctx.fill();
    } else {
      for (let i = 1; i < pts.length; i++) {
        const dist = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        const swell = Math.max(0.35, Math.min(2.35, 2.15 - dist * 0.055));
        ctx.lineWidth = Math.max(0.9, el.strokeWidth * swell);
        ctx.beginPath();
        ctx.moveTo(el.x + pts[i - 1].x, el.y + pts[i - 1].y);
        ctx.lineTo(el.x + pts[i].x, el.y + pts[i].y);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'pencil_hb') {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (el.isRainbow && pts.length >= 2) {
      const grad = ctx.createLinearGradient(
        el.x,
        el.y,
        el.x + Math.max(24, el.width),
        el.y + Math.max(24, el.height)
      );
      grad.addColorStop(0, '#ef4444');
      grad.addColorStop(0.25, '#f97316');
      grad.addColorStop(0.5, '#facc15');
      grad.addColorStop(0.75, '#10b981');
      grad.addColorStop(1, '#6366f1');
      ctx.strokeStyle = grad;
      ctx.fillStyle = grad;
    } else {
      ctx.strokeStyle = stroke;
      ctx.fillStyle = stroke;
    }
    const baseW = Math.max(0.85, el.strokeWidth * 0.72);
    const hasPressure = pts.some(
      (pt) => typeof pt.p === 'number' && Number.isFinite(pt.p) && Math.abs(pt.p - 0.5) > 0.02
    );
    if (hasPressure && pts.length >= 2) {
      // Pressure-responsive graphite pass (Notein pencil feel)
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const pAvg = Math.max(
          0.12,
          Math.min(1, ((typeof a.p === 'number' ? a.p : 0.5) + (typeof b.p === 'number' ? b.p : 0.5)) / 2)
        );
        ctx.globalAlpha = baseAlpha * (0.34 + pAvg * 0.48);
        ctx.lineWidth = Math.max(0.6, baseW * (0.55 + pAvg * 0.95));
        ctx.beginPath();
        ctx.moveTo(el.x + a.x, el.y + a.y);
        ctx.lineTo(el.x + b.x, el.y + b.y);
        ctx.stroke();
      }
    } else {
      ctx.globalAlpha = baseAlpha * 0.62;
      ctx.lineWidth = baseW;
      tracePath();
      ctx.stroke();
    }
    // Fine toothy graphite grain pass
    const rad = Math.max(0.95, el.strokeWidth * 0.52);
    for (let i = 0; i < pts.length; i++) {
      const pVal = typeof pts[i].p === 'number' ? pts[i].p! : 0.5;
      const px = el.x + pts[i].x;
      const py = el.y + pts[i].y;
      const grains = pVal > 0.65 ? 3 : 2;
      for (let g = 0; g < grains; g++) {
        ctx.globalAlpha = baseAlpha * (0.12 + rand() * 0.24) * (0.65 + pVal * 0.6);
        ctx.fillRect(
          px + (rand() - 0.5) * rad * 2.1,
          py + (rand() - 0.5) * rad * 2.1,
          1.05,
          1.05
        );
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'pencil_6b') {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke;
    ctx.globalAlpha = baseAlpha * 0.82;
    ctx.lineWidth = Math.max(1.8, el.strokeWidth * 1.4);
    tracePath();
    ctx.stroke();
    ctx.fillStyle = stroke;
    const rad = Math.max(2, el.strokeWidth * 1.05);
    for (let i = 0; i < pts.length; i++) {
      const px = el.x + pts[i].x;
      const py = el.y + pts[i].y;
      for (let g = 0; g < 6; g++) {
        ctx.globalAlpha = baseAlpha * (0.2 + rand() * 0.48);
        ctx.fillRect(px + (rand() - 0.5) * rad * 2, py + (rand() - 0.5) * rad * 2, 1.7, 1.7);
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'airbrush') {
    ctx.strokeStyle = stroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = stroke;
    ctx.shadowBlur = Math.max(12, el.strokeWidth * 3.6);
    ctx.globalAlpha = Math.min(0.65, baseAlpha * 0.65);
    ctx.lineWidth = Math.max(4, el.strokeWidth * 1.9);
    tracePath();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (brush === 'spray_can') {
    ctx.fillStyle = stroke;
    const rad = Math.max(6, el.strokeWidth * 2.8);
    const density = Math.max(12, Math.min(34, Math.round(el.strokeWidth * 3.2)));
    for (let i = 0; i < pts.length; i++) {
      const px = el.x + pts[i].x;
      const py = el.y + pts[i].y;
      for (let d = 0; d < density; d++) {
        const ang = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * rad;
        ctx.globalAlpha = baseAlpha * (0.28 + (1 - r / rad) * 0.58);
        ctx.fillRect(px + Math.cos(ang) * r, py + Math.sin(ang) * r, 1.4, 1.4);
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'spatter_brush') {
    ctx.fillStyle = stroke;
    const spread = Math.max(5, el.strokeWidth * 2.3);
    for (let i = 0; i < pts.length; i++) {
      const px = el.x + pts[i].x;
      const py = el.y + pts[i].y;
      const drops = 3 + Math.floor(rand() * 4);
      for (let d = 0; d < drops; d++) {
        const ang = rand() * Math.PI * 2;
        const dist = rand() * spread;
        const dotR = Math.max(0.9, el.strokeWidth * (0.22 + rand() * 0.65));
        ctx.globalAlpha = baseAlpha * (0.52 + rand() * 0.45);
        ctx.beginPath();
        ctx.arc(px + Math.cos(ang) * dist, py + Math.sin(ang) * dist, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'charcoal') {
    ctx.fillStyle = stroke;
    const rad = Math.max(2, el.strokeWidth * 1.15);
    for (let i = 0; i < pts.length; i++) {
      const px = el.x + pts[i].x;
      const py = el.y + pts[i].y;
      const grains = Math.max(4, Math.min(14, Math.round(el.strokeWidth * 2)));
      for (let g = 0; g < grains; g++) {
        const ox = (rand() - 0.5) * rad * 2.2;
        const oy = (rand() - 0.5) * rad * 2.2;
        ctx.globalAlpha = baseAlpha * (0.25 + rand() * 0.45);
        ctx.fillRect(px + ox, py + oy, 1.8, 1.8);
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'watercolor') {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke;
    ctx.shadowColor = stroke;
    ctx.shadowBlur = Math.max(6, el.strokeWidth * 2);
    // Triple translucent wet glaze
    for (const pass of [
      { w: el.strokeWidth * 3.1, a: 0.16 },
      { w: el.strokeWidth * 2.1, a: 0.22 },
      { w: el.strokeWidth * 1.25, a: 0.28 },
    ]) {
      ctx.globalAlpha = baseAlpha * pass.a;
      ctx.lineWidth = Math.max(2, pass.w);
      tracePath();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (brush === 'oil_paint') {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const w = Math.max(4, el.strokeWidth * 2.2);
    // Impasto dark under-edge + thick pigment + bright ridge
    ctx.globalAlpha = baseAlpha * 0.45;
    ctx.strokeStyle = isDarkBoard ? 'rgba(0,0,0,0.6)' : 'rgba(15,23,42,0.28)';
    ctx.lineWidth = w + 2.5;
    tracePath();
    ctx.stroke();

    ctx.globalAlpha = baseAlpha;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = w;
    tracePath();
    ctx.stroke();

    ctx.globalAlpha = baseAlpha * 0.35;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.2, w * 0.25);
    ctx.save();
    ctx.translate(-1.2, -1.2);
    tracePath();
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    return;
  }

  if (brush === 'palette_knife') {
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'bevel';
    const w = Math.max(5, el.strokeWidth * 2.5);
    ctx.globalAlpha = baseAlpha * 0.9;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = w;
    tracePath();
    ctx.stroke();
    ctx.globalAlpha = baseAlpha * 0.28;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.2, w * 0.2);
    ctx.save();
    ctx.translate(-w * 0.22, -w * 0.22);
    tracePath();
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    return;
  }

  if (brush === 'pixel_brush') {
    const cell = Math.max(4, Math.round(el.strokeWidth * 2.2));
    ctx.fillStyle = stroke;
    ctx.globalAlpha = baseAlpha;
    const seen = new Set<string>();
    for (const p of pts) {
      const gx = Math.round((el.x + p.x) / cell) * cell;
      const gy = Math.round((el.y + p.y) / cell) * cell;
      const key = `${gx},${gy}`;
      if (!seen.has(key)) {
        seen.add(key);
        ctx.fillRect(gx, gy, cell - 0.5, cell - 0.5);
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'smudge_blend') {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke;
    ctx.shadowColor = stroke;
    ctx.shadowBlur = Math.max(14, el.strokeWidth * 4);
    ctx.globalAlpha = baseAlpha * 0.3;
    ctx.lineWidth = Math.max(8, el.strokeWidth * 3.2);
    tracePath();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (brush === 'ink_splatter') {
    ctx.fillStyle = stroke;
    ctx.globalAlpha = baseAlpha * 0.88;
    const baseR = Math.max(1.8, el.strokeWidth * 0.9);
    for (let i = 0; i < pts.length; i++) {
      const px = el.x + pts[i].x;
      const py = el.y + pts[i].y;
      ctx.beginPath();
      ctx.arc(px, py, baseR * (0.7 + rand() * 0.7), 0, Math.PI * 2);
      ctx.fill();
      if (i % 2 === 0) {
        const drops = 2 + Math.floor(rand() * 3);
        for (let d = 0; d < drops; d++) {
          const ang = rand() * Math.PI * 2;
          const dist = baseR * (1.2 + rand() * 3.5);
          ctx.beginPath();
          ctx.arc(
            px + Math.cos(ang) * dist,
            py + Math.sin(ang) * dist,
            Math.max(0.9, baseR * rand() * 0.65),
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'stipple') {
    ctx.fillStyle = stroke;
    ctx.globalAlpha = baseAlpha;
    const dotR = Math.max(1.3, el.strokeWidth * 0.65);
    for (let i = 0; i < pts.length; i += 1) {
      const px = el.x + pts[i].x;
      const py = el.y + pts[i].y;
      ctx.beginPath();
      ctx.arc(px, py, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (brush === 'fountain_pen') {
    ctx.strokeStyle = stroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = baseAlpha;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(el.x + pts[0].x, el.y + pts[0].y, Math.max(1.5, el.strokeWidth * 0.6), 0, Math.PI * 2);
      ctx.fillStyle = stroke;
      ctx.fill();
    } else {
      for (let i = 1; i < pts.length; i++) {
        const dx = pts[i].x - pts[i - 1].x;
        const dy = pts[i].y - pts[i - 1].y;
        const dist = Math.hypot(dx, dy);
        const taper = Math.max(0.45, Math.min(1.65, 1.45 - dist * 0.032));
        ctx.lineWidth = Math.max(0.8, el.strokeWidth * taper);
        ctx.beginPath();
        ctx.moveTo(el.x + pts[i - 1].x, el.y + pts[i - 1].y);
        ctx.lineTo(el.x + pts[i].x, el.y + pts[i].y);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'pencil_2b') {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke;
    ctx.globalAlpha = baseAlpha * 0.68;
    ctx.lineWidth = Math.max(1, el.strokeWidth * 0.85);
    tracePath();
    ctx.stroke();
    ctx.fillStyle = stroke;
    const rad = Math.max(1.2, el.strokeWidth * 0.65);
    for (let i = 0; i < pts.length; i++) {
      const px = el.x + pts[i].x;
      const py = el.y + pts[i].y;
      for (let g = 0; g < 3; g++) {
        ctx.globalAlpha = baseAlpha * (0.15 + rand() * 0.35);
        ctx.fillRect(px + (rand() - 0.5) * rad * 2, py + (rand() - 0.5) * rad * 2, 1.2, 1.2);
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'marker') {
    ctx.globalAlpha = Math.min(0.62, baseAlpha * 0.65);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(7, el.strokeWidth * 2.8);
    ctx.lineCap = 'square';
    ctx.lineJoin = 'bevel';
    tracePath();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (brush === 'dry_brush') {
    ctx.strokeStyle = stroke;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    const spread = Math.max(2.5, el.strokeWidth * 1.4);
    const bristles = 5;
    for (let bIdx = 0; bIdx < bristles; bIdx++) {
      const offY = ((bIdx / (bristles - 1)) - 0.5) * spread * 1.6;
      const offX = ((bIdx % 2) - 0.5) * spread * 0.45;
      ctx.globalAlpha = baseAlpha * (0.45 + rand() * 0.45);
      ctx.lineWidth = Math.max(0.8, el.strokeWidth * (0.28 + rand() * 0.25));
      ctx.setLineDash([8 + rand() * 14, 2 + rand() * 5]);
      ctx.beginPath();
      ctx.moveTo(el.x + pts[0].x + offX, el.y + pts[0].y + offY);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(el.x + pts[i].x + offX, el.y + pts[i].y + offY);
      }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (brush === 'crayon') {
    ctx.fillStyle = stroke;
    const rad = Math.max(2.2, el.strokeWidth * 1.35);
    for (let i = 0; i < pts.length; i++) {
      const px = el.x + pts[i].x;
      const py = el.y + pts[i].y;
      const grains = Math.max(5, Math.min(16, Math.round(el.strokeWidth * 2.3)));
      for (let g = 0; g < grains; g++) {
        ctx.globalAlpha = baseAlpha * (0.35 + rand() * 0.55);
        ctx.fillRect(
          px + (rand() - 0.5) * rad * 2,
          py + (rand() - 0.5) * rad * 2,
          1.6 + rand() * 1.4,
          1.4 + rand() * 1.2
        );
      }
    }
    ctx.restore();
    return;
  }

  if (brush === 'neon_glow') {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = stroke;
    ctx.shadowBlur = Math.max(14, el.strokeWidth * 4.5);
    ctx.strokeStyle = stroke;
    ctx.globalAlpha = baseAlpha * 0.45;
    ctx.lineWidth = Math.max(5, el.strokeWidth * 2.5);
    tracePath();
    ctx.stroke();
    ctx.shadowBlur = Math.max(6, el.strokeWidth * 2);
    ctx.globalAlpha = baseAlpha;
    ctx.lineWidth = Math.max(2.2, el.strokeWidth * 1.2);
    tracePath();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = baseAlpha * 0.9;
    ctx.lineWidth = Math.max(1, el.strokeWidth * 0.42);
    tracePath();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (brush === 'calligraphy') {
    // Draw a solid continuous italic ribbon (eliminates striped seams between segments on thick strokes).
    const baseNib = Math.max(3, el.strokeWidth * 1.6);
    const nibAngle = 0.55; // ~29 deg italic slant ratio
    ctx.fillStyle = stroke;
    ctx.strokeStyle = stroke;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.globalAlpha = baseAlpha;
    if (pts.length === 1) {
      const x0 = el.x + pts[0].x;
      const y0 = el.y + pts[0].y;
      const p0 = typeof pts[0].p === 'number' ? 0.65 + pts[0].p * 0.75 : 1;
      const nib = baseNib * p0;
      ctx.beginPath();
      ctx.ellipse(x0, y0, nib, Math.max(1.5, nib * 0.45), Math.atan(nibAngle), 0, Math.PI * 2);
      ctx.fill();
    } else {
      const leftPts: Array<[number, number]> = [];
      const rightPts: Array<[number, number]> = [];
      for (let i = 0; i < pts.length; i++) {
        const x = el.x + pts[i].x;
        const y = el.y + pts[i].y;
        const p = typeof pts[i].p === 'number' ? 0.65 + pts[i].p! * 0.75 : 1;
        const nib = baseNib * p;
        leftPts.push([x - nib, y - nib * nibAngle]);
        rightPts.push([x + nib, y + nib * nibAngle]);
      }
      // Build one closed solid polygon outline, and fill overlapping segment quads using solid stroke+fill
      // only for sharp reversals so there are zero anti-aliased seams or striped gaps.
      ctx.beginPath();
      ctx.moveTo(leftPts[0][0], leftPts[0][1]);
      for (let i = 1; i < leftPts.length; i++) {
        ctx.lineTo(leftPts[i][0], leftPts[i][1]);
      }
      for (let i = rightPts.length - 1; i >= 0; i--) {
        ctx.lineTo(rightPts[i][0], rightPts[i][1]);
      }
      ctx.closePath();
      ctx.fill('nonzero');
      // Subtle solid seam-seal stroke along the outer polygon eliminates subpixel hairlines
      ctx.lineWidth = Math.max(0.8, Math.min(1.6, baseNib * 0.14));
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Standard Pen
  ctx.globalAlpha = baseAlpha;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = el.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (el.strokeStyle === 'dashed') ctx.setLineDash([8, 6]);
  if (el.strokeStyle === 'dotted') ctx.setLineDash([2, 5]);
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(el.x + pts[0].x, el.y + pts[0].y, Math.max(1.5, el.strokeWidth / 2), 0, Math.PI * 2);
    ctx.fillStyle = stroke;
    ctx.fill();
  } else {
    tracePath();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw Spatial Sticky Note with subtle paper fold and shadow
 */
export function drawStickyElement(
  ctx: CanvasRenderingContext2D,
  el: ExcaliElement,
  b: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number },
  hideText: boolean
) {
  const bg =
    el.backgroundColor && el.backgroundColor !== 'transparent'
      ? el.backgroundColor
      : '#fef3c7';
  const accent = el.strokeColor || '#d97706';
  const fold = Math.min(18, b.w * 0.14, b.h * 0.2);

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(b.minX + 8, b.minY);
  ctx.lineTo(b.maxX - 8, b.minY);
  ctx.quadraticCurveTo(b.maxX, b.minY, b.maxX, b.minY + 8);
  ctx.lineTo(b.maxX, b.maxY - fold);
  ctx.lineTo(b.maxX - fold, b.maxY);
  ctx.lineTo(b.minX + 8, b.maxY);
  ctx.quadraticCurveTo(b.minX, b.maxY, b.minX, b.maxY - 8);
  ctx.lineTo(b.minX, b.minY + 8);
  ctx.quadraticCurveTo(b.minX, b.minY, b.minX + 8, b.minY);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // Clip top accent ribbon strictly inside sticky rounded silhouette
  ctx.save();
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(b.minX, b.minY, b.w, 8);
  ctx.restore();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(b.maxX - fold, b.maxY);
  ctx.lineTo(b.maxX - fold, b.maxY - fold);
  ctx.lineTo(b.maxX, b.maxY - fold);
  ctx.closePath();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.fill();

  if (!hideText && el.text) {
    drawMultilineText(
      ctx,
      el.text,
      (b.minX + b.maxX) / 2,
      (b.minY + b.maxY) / 2 + 3,
      Math.max(24, b.w - 22),
      el.fontSize || 16,
      el.fontFamily || 'hand',
      el.textAlign || 'center',
      '#1e293b'
    );
  }
  ctx.restore();
}

/**
 * Draw Resizable Miro-Style Single Card Element
 */
export function drawCardElement(
  ctx: CanvasRenderingContext2D,
  el: ExcaliElement,
  b: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number },
  isDarkBoard: boolean,
  hideText: boolean
) {
  const accent = el.strokeColor && el.strokeColor !== '#1e1e1e' ? el.strokeColor : '#4f46e5';
  const cardBg =
    el.backgroundColor && el.backgroundColor !== 'transparent'
      ? el.backgroundColor
      : isDarkBoard
        ? '#1e293b'
        : '#ffffff';

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.1)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = cardBg;
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, 14);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // Clip top accent bar cleanly inside card rounded silhouette (fixes Ss1 corner bleed)
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, 14);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillRect(b.minX, b.minY, b.w, 6);
  ctx.restore();

  ctx.strokeStyle = isDarkBoard ? '#334155' : '#cbd5e1';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, 14);
  ctx.stroke();

  if (!hideText) {
    const title = (el.text || 'Card Title').trim();
    const lines = title.split('\n');
    const heading = lines[0] || 'Card';
    const bodyText = el.cardBody || lines.slice(1).join('\n') || 'Double-click to edit details';

    ctx.font = `700 ${Math.max(12, Math.min(18, el.fontSize || 14))}px "DM Sans", system-ui, sans-serif`;
    ctx.fillStyle = isDarkBoard ? '#f1f5f9' : '#0f172a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(heading, b.minX + 14, b.minY + 14, Math.max(20, b.w - 28));

    // Hairline divider
    ctx.strokeStyle = isDarkBoard ? 'rgba(148,163,184,0.2)' : 'rgba(148,163,184,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(b.minX + 12, b.minY + 38);
    ctx.lineTo(b.maxX - 12, b.minY + 38);
    ctx.stroke();

    ctx.font = `400 12px "DM Sans", system-ui, sans-serif`;
    ctx.fillStyle = isDarkBoard ? '#94a3b8' : '#475569';
    const bodyLines = bodyText.split('\n');
    const maxRows = Math.max(1, Math.floor((b.h - 48) / 17));
    bodyLines.slice(0, maxRows).forEach((ln, idx) => {
      ctx.fillText(ln, b.minX + 14, b.minY + 46 + idx * 17, Math.max(20, b.w - 28));
    });
  }
  ctx.restore();
}

/**
 * Draw Live Embedded Workspace Note Card
 */
export function drawNoteCardElement(
  ctx: CanvasRenderingContext2D,
  el: ExcaliElement,
  b: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number },
  isDarkBoard: boolean,
  hideText: boolean
) {
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.1)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = isDarkBoard ? '#1e293b' : '#ffffff';
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, 12);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // Clip left green accent cleanly inside rounded silhouette
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, 12);
  ctx.clip();
  ctx.fillStyle = '#059669';
  ctx.fillRect(b.minX, b.minY, 6, b.h);
  ctx.restore();

  ctx.strokeStyle = isDarkBoard ? '#334155' : '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, 12);
  ctx.stroke();

  ctx.font = getFontCss('sans', 10);
  ctx.fillStyle = '#059669';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('LINKED NOTE ↗', b.minX + 14, b.minY + 10);

  if (!hideText) {
    ctx.font = `700 13.5px "DM Sans", system-ui, sans-serif`;
    ctx.fillStyle = isDarkBoard ? '#f1f5f9' : '#0f172a';
    ctx.fillText((el.text || 'Untitled Note').slice(0, 28), b.minX + 14, b.minY + 26, b.w - 24);

    if (el.noteSnippet) {
      ctx.font = `400 11.5px "DM Sans", system-ui, sans-serif`;
      ctx.fillStyle = isDarkBoard ? '#94a3b8' : '#475569';
      const snippetLines = el.noteSnippet
        .replace(/[#*_`>]/g, '')
        .split('\n')
        .filter(Boolean)
        .slice(0, 3);
      snippetLines.forEach((ln, i) => {
        ctx.fillText(ln.slice(0, 34), b.minX + 14, b.minY + 48 + i * 16, b.w - 24);
      });
    }
  }
  ctx.restore();
}

/**
 * Draw Mind Map Node (Root / Branch / Leaf pill card)
 */
export function drawMindMapNodeElement(
  ctx: CanvasRenderingContext2D,
  el: ExcaliElement,
  b: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number },
  hideText: boolean
) {
  const role = el.mindmapRole ?? 'branch';
  const radius = role === 'root' ? 18 : role === 'branch' ? 14 : 10;
  const stroke = el.strokeColor || '#4f46e5';
  const bg =
    el.backgroundColor && el.backgroundColor !== 'transparent'
      ? el.backgroundColor
      : role === 'root'
        ? '#e0e7ff'
        : '#f8fafc';

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, radius);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.strokeStyle = stroke;
  ctx.lineWidth = role === 'root' ? 2.6 : 1.9;
  ctx.stroke();

  ctx.fillStyle = stroke;
  ctx.beginPath();
  ctx.arc(b.minX + 12, (b.minY + b.maxY) / 2, role === 'root' ? 4.5 : 3.5, 0, Math.PI * 2);
  ctx.fill();

  if (!hideText && el.text) {
    drawMultilineText(
      ctx,
      el.text,
      (b.minX + b.maxX) / 2 + 4,
      (b.minY + b.maxY) / 2,
      Math.max(24, b.w - 28),
      el.fontSize || (role === 'root' ? 17 : 15),
      el.fontFamily || 'hand',
      'center',
      '#0f172a'
    );
  }
  ctx.restore();
}

/**
 * Draw Live Chart Widget right on the unified canvas (Bar, Pie, Donut, Line, Area, Radar)
 */
export function drawChartElement(
  ctx: CanvasRenderingContext2D,
  el: ExcaliElement,
  b: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number },
  isDarkBoard: boolean
) {
  const kind = el.chartKind ?? 'bar';
  const data = el.chartData && el.chartData.length > 0 ? el.chartData : DEFAULT_CHART_DATA;
  const maxVal = Math.max(1, ...data.map((d) => Math.max(0, d.value)));
  const total = Math.max(1, data.reduce((s, d) => s + Math.max(0, d.value), 0));

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = isDarkBoard ? '#1e293b' : '#ffffff';
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, 14);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.strokeStyle = isDarkBoard ? '#334155' : '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = `700 13px "DM Sans", system-ui, sans-serif`;
  ctx.fillStyle = isDarkBoard ? '#f1f5f9' : '#0f172a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText((el.text || 'Chart').slice(0, 32), b.minX + 14, b.minY + 12, b.w - 75);

  ctx.font = `700 9.5px "DM Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#059669';
  ctx.textAlign = 'right';
  ctx.fillText(kind.toUpperCase(), b.maxX - 14, b.minY + 14);

  const px = b.minX + 18;
  const py = b.minY + 38;
  const pw = Math.max(40, b.w - 36);
  const ph = Math.max(40, b.h - 68);

  if (kind === 'bar') {
    ctx.strokeStyle = isDarkBoard ? 'rgba(148,163,184,0.2)' : 'rgba(148,163,184,0.35)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 3; g++) {
      const gy = py + (ph * g) / 3;
      ctx.beginPath();
      ctx.moveTo(px, gy);
      ctx.lineTo(px + pw, gy);
      ctx.stroke();
    }
    const gap = Math.max(8, pw * 0.05);
    const barW = Math.max(10, (pw - gap * (data.length + 1)) / data.length);
    data.forEach((d, idx) => {
      const bh = (Math.max(0, d.value) / maxVal) * (ph - 12);
      const bx = px + gap + idx * (barW + gap);
      const by = py + ph - bh;
      ctx.fillStyle = d.color || '#4f46e5';
      ctx.beginPath();
      ctx.roundRect(bx, by, barW, Math.max(4, bh), [6, 6, 2, 2]);
      ctx.fill();

      ctx.font = `700 10.5px "DM Sans", system-ui, sans-serif`;
      ctx.fillStyle = isDarkBoard ? '#cbd5e1' : '#334155';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(d.value), bx + barW / 2, by - 3);

      ctx.font = `500 10px "DM Sans", system-ui, sans-serif`;
      ctx.fillStyle = isDarkBoard ? '#94a3b8' : '#64748b';
      ctx.textBaseline = 'top';
      ctx.fillText(d.label.slice(0, 9), bx + barW / 2, py + ph + 6, barW + gap);
    });
  } else if (kind === 'pie' || kind === 'donut') {
    const r = Math.max(18, Math.min(pw * 0.28, ph * 0.45));
    const cx = px + r + 14;
    const cy = py + ph / 2 + 4;
    let angle = -Math.PI / 2;
    data.forEach((d) => {
      const slice = (Math.max(0, d.value) / total) * Math.PI * 2;
      ctx.fillStyle = d.color || '#4f46e5';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, angle, angle + slice);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = isDarkBoard ? '#1e293b' : '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      angle += slice;
    });
    if (kind === 'donut') {
      ctx.fillStyle = isDarkBoard ? '#1e293b' : '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `700 13px "DM Sans", system-ui, sans-serif`;
      ctx.fillStyle = isDarkBoard ? '#f1f5f9' : '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.round(total)), cx, cy);
    }
    const lx = cx + r + 18;
    const lyStart = Math.max(py + 4, cy - (data.length * 18) / 2);
    data.slice(0, 6).forEach((d, i) => {
      const ly = lyStart + i * 19;
      ctx.fillStyle = d.color || '#4f46e5';
      ctx.beginPath();
      ctx.roundRect(lx, ly, 9, 9, 3);
      ctx.fill();
      ctx.font = `600 10.5px "DM Sans", system-ui, sans-serif`;
      ctx.fillStyle = isDarkBoard ? '#cbd5e1' : '#334155';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const pct = Math.round((Math.max(0, d.value) / total) * 100);
      ctx.fillText(
        `${d.label.slice(0, 10)} · ${pct}%`,
        lx + 14,
        ly - 1,
        Math.max(30, b.maxX - lx - 22)
      );
    });
  } else if (kind === 'line' || kind === 'area') {
    ctx.strokeStyle = isDarkBoard ? 'rgba(148,163,184,0.2)' : 'rgba(148,163,184,0.35)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 3; g++) {
      const gy = py + (ph * g) / 3;
      ctx.beginPath();
      ctx.moveTo(px, gy);
      ctx.lineTo(px + pw, gy);
      ctx.stroke();
    }
    const stepX = data.length > 1 ? pw / (data.length - 1) : pw;
    const coords = data.map((d, i) => ({
      x: data.length > 1 ? px + i * stepX : px + pw / 2,
      y: py + ph - (Math.max(0, d.value) / maxVal) * (ph - 12),
      d,
    }));

    if (kind === 'area' && coords.length > 1) {
      ctx.beginPath();
      ctx.moveTo(coords[0].x, py + ph);
      coords.forEach((c) => ctx.lineTo(c.x, c.y));
      ctx.lineTo(coords[coords.length - 1].x, py + ph);
      ctx.closePath();
      ctx.fillStyle = 'rgba(79, 70, 229, 0.18)';
      ctx.fill();
    }

    ctx.strokeStyle = '#4f46e5';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    coords.forEach((c, i) => {
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke();

    coords.forEach((c) => {
      ctx.fillStyle = c.d.color || '#4f46e5';
      ctx.beginPath();
      ctx.arc(c.x, c.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isDarkBoard ? '#1e293b' : '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = `600 10px "DM Sans", system-ui, sans-serif`;
      ctx.fillStyle = isDarkBoard ? '#94a3b8' : '#64748b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(c.d.label.slice(0, 8), c.x, py + ph + 6);
    });
  } else if (kind === 'radar') {
    const cx = b.minX + b.w / 2;
    const cy = py + ph / 2 + 6;
    const r = Math.max(20, Math.min(pw, ph) * 0.42);
    const n = Math.max(3, data.length);

    ctx.strokeStyle = isDarkBoard ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.38)';
    ctx.lineWidth = 1;
    for (let ring = 1; ring <= 3; ring++) {
      const rr = (r * ring) / 3;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
        const rx = cx + Math.cos(a) * rr;
        const ry = cy + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.closePath();
      ctx.stroke();
    }

    ctx.beginPath();
    data.forEach((d, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
      const ratio = Math.max(0.1, d.value / maxVal);
      const rx = cx + Math.cos(a) * r * ratio;
      const ry = cy + Math.sin(a) * r * ratio;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#059669';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = `600 10px "DM Sans", system-ui, sans-serif`;
    ctx.fillStyle = isDarkBoard ? '#cbd5e1' : '#334155';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    data.forEach((d, i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
      ctx.fillText(d.label.slice(0, 8), cx + Math.cos(a) * (r + 15), cy + Math.sin(a) * (r + 13));
    });
  }

  ctx.restore();
}

/**
 * Draw Network & Cisco Packet Tracer Lab Device Node
 */
export function drawNetworkNodeElement(
  ctx: CanvasRenderingContext2D,
  el: ExcaliElement,
  b: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number },
  isDarkBoard: boolean,
  hideText: boolean
) {
  const kind: ExcaliNetworkDeviceKind = el.deviceKind ?? 'router';
  const meta = NETWORK_DEVICE_META[kind] ?? NETWORK_DEVICE_META.router;
  const stroke = el.strokeColor || meta.stroke;
  const cardBg =
    el.backgroundColor && el.backgroundColor !== 'transparent' && el.backgroundColor !== meta.bg
      ? el.backgroundColor
      : isDarkBoard
        ? '#1e293b'
        : '#ffffff';

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.1)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = cardBg;
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, 12);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  if (el.strokeStyle === 'dashed') ctx.setLineDash([7, 5]);
  else if (el.strokeStyle === 'dotted') ctx.setLineDash([2, 4]);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(1.6, Math.min(4, el.strokeWidth || 2));
  ctx.stroke();
  ctx.setLineDash([]);

  // Clip text/badges inside rounded boundary
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, 12);
  ctx.clip();

  const badgeW = 36;
  const badgeH = 36;
  const bx = b.minX + 10;
  const by = b.minY + (b.h - badgeH) / 2;
  ctx.fillStyle = meta.bg;
  ctx.beginPath();
  ctx.roundRect(bx, by, badgeW, badgeH, 9);
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.font = `800 9.5px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillStyle = stroke;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.short, bx + badgeW / 2, by + badgeH / 2, badgeW - 4);

  // Cisco Packet Tracer green interface link LED indicator dot
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(b.maxX - 10, b.minY + 10, 3.2, 0, Math.PI * 2);
  ctx.fill();

  const tx = bx + badgeW + 9;
  const maxTw = Math.max(24, b.maxX - tx - 14);
  ctx.textAlign = 'left';

  if (!hideText) {
    ctx.font = `700 12px "DM Sans", system-ui, sans-serif`;
    ctx.fillStyle = isDarkBoard ? '#f1f5f9' : '#0f172a';
    ctx.textBaseline = 'top';
    ctx.fillText((el.text || meta.label).slice(0, 22), tx, b.minY + 10, maxTw);
  }

  if (el.ipAddress) {
    ctx.font = `500 10px "JetBrains Mono", ui-monospace, monospace`;
    ctx.fillStyle = isDarkBoard ? '#94a3b8' : '#475569';
    ctx.textBaseline = 'top';
    ctx.fillText(el.ipAddress.slice(0, 22), tx, b.minY + 28, maxTw);
  }

  const subInfo = el.vlanTag || el.netPorts || '';
  if (subInfo) {
    ctx.font = `700 9px "DM Sans", system-ui, sans-serif`;
    ctx.fillStyle = stroke;
    ctx.textBaseline = 'top';
    ctx.fillText(subInfo.slice(0, 22), tx, b.minY + 45, maxTw);
  }

  ctx.restore();
  ctx.restore();
}

/**
 * Draw Cisco Packet Tracer-style Port Status Triangles & Interface Tags on Bound Links
 */
export function drawPacketTracerLinkDecorations(
  ctx: CanvasRenderingContext2D,
  el: ExcaliElement,
  pStart: [number, number],
  pEnd: [number, number],
  isDarkBoard: boolean
) {
  if (!el.cableKind && !el.fromPort && !el.toPort && !el.linkStatus) return;
  const dx = pEnd[0] - pStart[0];
  const dy = pEnd[1] - pStart[1];
  const len = Math.hypot(dx, dy);
  if (len < 36) return;

  const ux = dx / len;
  const uy = dy / len;
  const ang = Math.atan2(dy, dx);
  const isDown = el.linkStatus === 'down';
  const ledColor = isDown ? '#ef4444' : '#22c55e';
  const cm = el.cableKind ? NETWORK_CABLE_META[el.cableKind as ExcaliCableKind] : undefined;

  const drawPortMarker = (px: number, py: number, rotateRad: number, portLabel?: string) => {
    ctx.save();
    ctx.translate(px, py);
    ctx.save();
    ctx.rotate(rotateRad);
    ctx.fillStyle = ledColor;
    if (isDown) {
      ctx.fillRect(-3.5, -3.5, 7, 7);
    } else {
      ctx.beginPath();
      ctx.moveTo(5, 0);
      ctx.lineTo(-4, -4);
      ctx.lineTo(-4, 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    if (portLabel) {
      ctx.font = `600 9px "JetBrains Mono", ui-monospace, monospace`;
      ctx.fillStyle = isDarkBoard ? '#cbd5e1' : '#334155';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(portLabel.slice(0, 10), 0, -6);
    }
    ctx.restore();
  };

  const off = Math.min(20, len * 0.2);
  drawPortMarker(pStart[0] + ux * off, pStart[1] + uy * off, ang, el.fromPort);
  drawPortMarker(pEnd[0] - ux * off, pEnd[1] - uy * off, ang + Math.PI, el.toPort);

  // Subtle cable tag badge below midpoint when speed/kind exists and no custom text overrides it
  if (!el.text && (cm || el.linkSpeed)) {
    const mx = (pStart[0] + pEnd[0]) / 2;
    const my = (pStart[1] + pEnd[1]) / 2;
    const tag = `${isDown ? 'DOWN · ' : ''}${el.linkSpeed || cm?.short || ''}`;
    ctx.save();
    ctx.font = `700 9px "JetBrains Mono", ui-monospace, monospace`;
    const tw = ctx.measureText(tag).width + 10;
    ctx.fillStyle = isDarkBoard ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.roundRect(mx - tw / 2, my - 8, tw, 16, 4);
    ctx.fill();
    ctx.strokeStyle = isDown ? '#ef4444' : cm?.color || '#64748b';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = isDown ? '#ef4444' : isDarkBoard ? '#e2e8f0' : '#1e293b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, mx, my);
    ctx.restore();
  }
}

/**
 * Draw Canvas Table reusing the shared TableSheetBlock formula & styling engine.
 */
export function drawTableElement(
  ctx: CanvasRenderingContext2D,
  el: ExcaliElement,
  b: { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number },
  isDarkBoard: boolean
) {
  const sourceRows =
    el.tableRows && el.tableRows.length > 0 ? el.tableRows : DEFAULT_TABLE_ROWS;
  const meta = el.tableMeta;
  const colCount = Math.max(1, ...sourceRows.map((r) => r.length));
  const rowCount = Math.max(1, sourceRows.length);
  const { displayRows, summaryValues } = computeTableDisplayRows(sourceRows, meta);
  const hasSummary =
    Array.isArray(meta?.summaryRow) && meta!.summaryRow!.some((fn) => fn !== 'none');
  const totalRenderRows = rowCount + (hasSummary ? 1 : 0);

  const borderColor =
    el.strokeColor && el.strokeColor !== '#1e1e1e'
      ? resolveDisplayColor(el.strokeColor, isDarkBoard)
      : isDarkBoard
        ? '#475569'
        : '#cbd5e1';
  const baseBg =
    el.backgroundColor && el.backgroundColor !== 'transparent'
      ? el.backgroundColor
      : isDarkBoard
        ? '#0f172a'
        : '#ffffff';

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, 10);
  ctx.fillStyle = baseBg;
  ctx.fill();
  ctx.clip();

  const colW = b.w / colCount;
  const rowH = b.h / totalRenderRows;
  const hasHeaderRow = meta?.hasHeaderRow !== false;
  const hasHeaderCol = Boolean(meta?.hasHeaderCol);
  const striped = Boolean(meta?.striped);

  const drawRowCells = (rowIdx: number, cells: string[], isSummaryRow: boolean) => {
    const ry = b.minY + rowIdx * rowH;
    for (let cIdx = 0; cIdx < colCount; cIdx++) {
      const rx = b.minX + cIdx * colW;
      const cellKey = `${rowIdx}:${cIdx}`;
      const customBg = isSummaryRow
        ? undefined
        : resolveTableCellBgHex(meta?.cellBg?.[cellKey], isDarkBoard);

      if (customBg && customBg !== 'transparent') {
        ctx.fillStyle = customBg;
        ctx.fillRect(rx, ry, colW, rowH);
      } else if (isSummaryRow) {
        ctx.fillStyle = isDarkBoard ? 'rgba(51,65,85,0.55)' : '#f8fafc';
        ctx.fillRect(rx, ry, colW, rowH);
      } else if (rowIdx === 0 && hasHeaderRow) {
        ctx.fillStyle = isDarkBoard ? 'rgba(79,70,229,0.22)' : '#eef2ff';
        ctx.fillRect(rx, ry, colW, rowH);
      } else if (cIdx === 0 && hasHeaderCol) {
        ctx.fillStyle = isDarkBoard ? 'rgba(51,65,85,0.4)' : '#f1f5f9';
        ctx.fillRect(rx, ry, colW, rowH);
      } else if (striped && rowIdx % 2 === 1) {
        ctx.fillStyle = isDarkBoard ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.025)';
        ctx.fillRect(rx, ry, colW, rowH);
      }

      const align = meta?.colAligns?.[cIdx] ?? 'left';
      const bold =
        isSummaryRow ||
        (rowIdx === 0 && hasHeaderRow) ||
        (cIdx === 0 && hasHeaderCol) ||
        Boolean(meta?.cellBold?.[cellKey]);
      const textHex =
        (!isSummaryRow && resolveTableCellTextHex(meta?.cellColor?.[cellKey], isDarkBoard)) ||
        (rowIdx === 0 && hasHeaderRow
          ? isDarkBoard
            ? '#e0e7ff'
            : '#1e1b4b'
          : isDarkBoard
            ? '#e2e8f0'
            : '#1e293b');
      const val = (cells[cIdx] ?? '').toString();
      if (val) {
        const fontSize = Math.max(9, Math.min(13, Math.round(rowH * 0.42)));
        ctx.font = `${bold ? 700 : 500} ${fontSize}px "DM Sans", "Noto Sans Devanagari", system-ui, sans-serif`;
        ctx.fillStyle = textHex;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        const pad = 6;
        const tx =
          align === 'center'
            ? rx + colW / 2
            : align === 'right'
              ? rx + colW - pad
              : rx + pad;
        ctx.fillText(val, tx, ry + rowH / 2, Math.max(12, colW - pad * 2));
      }
    }
  };

  for (let r = 0; r < rowCount; r++) {
    drawRowCells(r, displayRows[r] ?? [], false);
  }
  if (hasSummary) {
    drawRowCells(rowCount, summaryValues, true);
  }

  // Internal gridlines
  ctx.strokeStyle = isDarkBoard ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 1; c < colCount; c++) {
    const x = b.minX + c * colW;
    ctx.moveTo(x, b.minY);
    ctx.lineTo(x, b.maxY);
  }
  for (let r = 1; r < totalRenderRows; r++) {
    const y = b.minY + r * rowH;
    ctx.moveTo(b.minX, y);
    ctx.lineTo(b.maxX, y);
  }
  ctx.stroke();

  if (hasSummary) {
    const sy = b.minY + rowCount * rowH;
    ctx.strokeStyle = isDarkBoard ? 'rgba(148,163,184,0.45)' : 'rgba(100,116,139,0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(b.minX, sy);
    ctx.lineTo(b.maxX, sy);
    ctx.stroke();
  }

  ctx.restore();

  // Outer rounded frame
  ctx.save();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = Math.max(1.4, Math.min(3, el.strokeWidth || 1.6));
  ctx.beginPath();
  ctx.roundRect(b.minX, b.minY, b.w, b.h, 10);
  ctx.stroke();
  ctx.restore();
}


