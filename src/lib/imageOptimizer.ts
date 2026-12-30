/**
 * Image & Drawing Optimizer (HOTFIX INK-4.3)
 *
 * - Resizes imported/camera images to max 2048px on the long side.
 * - Compresses to WebP (~0.8 quality, preserving transparency; safe PNG fallback).
 * - Simplifies freedraw stroke points via Ramer-Douglas-Peucker preserving pressure/time.
 * - Generates small cached drawing preview thumbnails (stored as attachments).
 * - Safe storage optimiser: verifies newly written attachment copies before replacing originals.
 */

import type { AttachmentMeta, JivanlekhWorkspaceData } from '../types/jivanlekh';
import {
  deleteAttachmentData,
  getAttachmentData,
  getCachedAttachmentData,
  putAttachmentData,
} from './attachmentStore';

export const MAX_IMAGE_LONG_EDGE_PX = 2048;
export const DEFAULT_WEBP_QUALITY = 0.8;
export const PREVIEW_MAX_LONG_EDGE_PX = 520;
export const PREVIEW_WEBP_QUALITY = 0.72;
export const INLINE_BASE64_LIMIT_BYTES = 16 * 1024;
export const DEFAULT_RDP_EPSILON = 0.8;

export type CompressionPreset = 'lossless' | 'balanced' | 'smallest';

export interface CompressionPresetConfig {
  id: CompressionPreset;
  label: string;
  description: string;
  maxLongEdge: number;
  quality: number;
  preferLossless: boolean;
  rdpEpsilon: number;
}

export const COMPRESSION_PRESETS: Record<CompressionPreset, CompressionPresetConfig> = {
  lossless: {
    id: 'lossless',
    label: 'Lossless',
    description: 'No downscale or visual loss; skips anything that would not shrink.',
    maxLongEdge: 16384,
    quality: 1.0,
    preferLossless: true,
    rdpEpsilon: 0.4,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    description: 'Max 2048px WebP ~80% quality (keeps transparency).',
    maxLongEdge: MAX_IMAGE_LONG_EDGE_PX,
    quality: DEFAULT_WEBP_QUALITY,
    preferLossless: false,
    rdpEpsilon: DEFAULT_RDP_EPSILON,
  },
  smallest: {
    id: 'smallest',
    label: 'Smallest',
    description: 'Max 1280px WebP ~62% quality for maximum space savings.',
    maxLongEdge: 1280,
    quality: 0.62,
    preferLossless: false,
    rdpEpsilon: 1.4,
  },
};

export interface ResizedDimensions {
  width: number;
  height: number;
  resized: boolean;
}

export interface OptimizedImageResult {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  originalBytes: number;
  optimizedBytes: number;
  wasResized: boolean;
  usedFallback: boolean;
}

export interface SimplifyPoint {
  x: number;
  y: number;
  p?: number;
  t?: number;
}

export interface OptimizableScanResult {
  beforeBytes: number;
  estimatedAfterBytes: number;
  imageCount: number;
  inlineImageCount: number;
  strokeCount: number;
  strokePointCount: number;
  removableStrokePoints: number;
}

export interface OptimizeWorkspaceResult {
  workspace: JivanlekhWorkspaceData;
  beforeBytes: number;
  afterBytes: number;
  optimizedImages: number;
  offloadedInlineImages: number;
  simplifiedPoints: number;
  skippedItems: number;
}

/**
 * Estimates decoded byte size of a base64 data URL without allocating a buffer.
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  if (!dataUrl) return 0;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const header = dataUrl.slice(0, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  if (/;base64/i.test(header)) {
    const cleanLen = payload.replace(/\s+/g, '').length;
    const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((cleanLen * 3) / 4) - padding);
  }
  return payload.length;
}

/**
 * Computes aspect-preserving dimensions capped at `maxLongEdge`. Never upscales.
 */
export function computeResizedDimensions(
  width: number,
  height: number,
  maxLongEdge = MAX_IMAGE_LONG_EDGE_PX
): ResizedDimensions {
  const safeW = Math.max(1, Math.round(Number.isFinite(width) ? width : 1));
  const safeH = Math.max(1, Math.round(Number.isFinite(height) ? height : 1));
  const cap = Math.max(16, Math.round(maxLongEdge));
  const longEdge = Math.max(safeW, safeH);
  if (longEdge <= cap) {
    return { width: safeW, height: safeH, resized: false };
  }
  const scale = cap / longEdge;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
    resized: true,
  };
}

/**
 * Iterative Ramer-Douglas-Peucker stroke simplification.
 * Preserves first/last points, optional pressure `p`, and timestamp `t`.
 */
export function simplifyStrokePointsRDP<T extends SimplifyPoint>(
  points: readonly T[],
  epsilon = DEFAULT_RDP_EPSILON
): T[] {
  if (!Array.isArray(points) || points.length <= 2 || epsilon <= 0) {
    return points ? [...points] : [];
  }
  const n = points.length;
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const epsSq = epsilon * epsilon;
  const stack: Array<[number, number]> = [[0, n - 1]];

  while (stack.length > 0) {
    const pair = stack.pop()!;
    const start = pair[0];
    const end = pair[1];
    const a = points[start];
    const b = points[end];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;

    let maxDistSq = -1;
    let splitIdx = start;
    for (let i = start + 1; i < end; i++) {
      const pt = points[i];
      let dSq: number;
      if (lenSq < 1e-9) {
        const ex = pt.x - a.x;
        const ey = pt.y - a.y;
        dSq = ex * ex + ey * ey;
      } else {
        const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
        const px = a.x + t * dx;
        const py = a.y + t * dy;
        const ex = pt.x - px;
        const ey = pt.y - py;
        dSq = ex * ex + ey * ey;
      }
      // Preserve sharp pressure changes (>= 0.18) so calligraphy/pencil weight stays accurate
      if (typeof pt.p === 'number' && typeof a.p === 'number' && typeof b.p === 'number') {
        const t = lenSq < 1e-9 ? 0.5 : Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
        const expectedP = a.p + (b.p - a.p) * t;
        if (Math.abs(pt.p - expectedP) >= 0.18) {
          dSq = Math.max(dSq, epsSq + 1);
        }
      }
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        splitIdx = i;
      }
    }

    if (maxDistSq > epsSq && splitIdx !== start && splitIdx !== end) {
      keep[splitIdx] = 1;
      stack.push([start, splitIdx], [splitIdx, end]);
    }
  }

  const out: T[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) out.push(points[i]);
  }
  return out;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image decode failed'));
    img.src = src;
  });
}

function isValidImageDataUrl(dataUrl: string | undefined): dataUrl is string {
  return Boolean(
    dataUrl &&
      typeof dataUrl === 'string' &&
      /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=\s]+$/i.test(dataUrl) &&
      dataUrl.includes(',') &&
      dataUrl.length > 32
  );
}

function extractMimeTypeFromDataUrl(dataUrl: string, fallback = 'image/webp'): string {
  const m = /^data:(image\/[a-z0-9.+-]+);/i.exec(dataUrl);
  return m ? m[1].toLowerCase() : fallback;
}

export interface OptimizeImageOptions {
  maxLongEdge?: number;
  quality?: number;
  mimeFallback?: string;
  preset?: CompressionPreset;
  strictlySmaller?: boolean;
}

/**
 * Resizes and compresses an image data URL to WebP (preserving transparency).
 * Falls back safely to PNG or the original data URL if canvas/WebP is unavailable
 * or does not produce a valid/smaller image.
 */
export async function optimizeImageDataUrl(
  inputDataUrl: string,
  opts: OptimizeImageOptions = {}
): Promise<OptimizedImageResult> {
  const presetCfg = opts.preset ? COMPRESSION_PRESETS[opts.preset] : null;
  const maxLongEdge = opts.maxLongEdge ?? presetCfg?.maxLongEdge ?? MAX_IMAGE_LONG_EDGE_PX;
  const quality = opts.quality ?? presetCfg?.quality ?? DEFAULT_WEBP_QUALITY;
  const originalBytes = estimateDataUrlBytes(inputDataUrl);
  const originalMime = extractMimeTypeFromDataUrl(inputDataUrl, opts.mimeFallback || 'image/png');

  if (typeof document === 'undefined' || typeof Image === 'undefined' || !isValidImageDataUrl(inputDataUrl)) {
    return {
      dataUrl: inputDataUrl,
      mimeType: originalMime,
      width: 0,
      height: 0,
      originalBytes,
      optimizedBytes: originalBytes,
      wasResized: false,
      usedFallback: true,
    };
  }

  try {
    const img = await loadHtmlImage(inputDataUrl);
    const natW = img.naturalWidth || img.width || 0;
    const natH = img.naturalHeight || img.height || 0;
    if (natW <= 0 || natH <= 0) {
      throw new Error('Image has zero dimensions');
    }

    const dim = computeResizedDimensions(natW, natH, maxLongEdge);
    const canvas = document.createElement('canvas');
    canvas.width = dim.width;
    canvas.height = dim.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas unavailable');
    }
    ctx.drawImage(img, 0, 0, dim.width, dim.height);

    let bestUrl = '';
    let bestMime = originalMime;
    let usedFallback = false;

    try {
      const webpUrl = canvas.toDataURL('image/webp', quality);
      if (webpUrl && webpUrl.startsWith('data:image/webp')) {
        bestUrl = webpUrl;
        bestMime = 'image/webp';
      }
    } catch {
      // Ignore and try PNG fallback
    }

    if (!bestUrl) {
      usedFallback = true;
      const pngUrl = canvas.toDataURL('image/png');
      if (pngUrl && pngUrl.startsWith('data:image/png')) {
        bestUrl = pngUrl;
        bestMime = 'image/png';
      }
    }

    if (!bestUrl || !isValidImageDataUrl(bestUrl)) {
      return {
        dataUrl: inputDataUrl,
        mimeType: originalMime,
        width: natW,
        height: natH,
        originalBytes,
        optimizedBytes: originalBytes,
        wasResized: false,
        usedFallback: true,
      };
    }

    const bestBytes = estimateDataUrlBytes(bestUrl);
    if (opts.strictlySmaller && bestBytes >= originalBytes) {
      return {
        dataUrl: inputDataUrl,
        mimeType: originalMime,
        width: natW,
        height: natH,
        originalBytes,
        optimizedBytes: originalBytes,
        wasResized: false,
        usedFallback: false,
      };
    }
    // Keep original only when it wasn't resized AND re-encoding made it bigger
    if (!dim.resized && bestBytes >= originalBytes && originalMime === 'image/webp') {
      return {
        dataUrl: inputDataUrl,
        mimeType: originalMime,
        width: natW,
        height: natH,
        originalBytes,
        optimizedBytes: originalBytes,
        wasResized: false,
        usedFallback: false,
      };
    }

    if (!dim.resized && bestBytes > originalBytes * 1.02) {
      return {
        dataUrl: inputDataUrl,
        mimeType: originalMime,
        width: natW,
        height: natH,
        originalBytes,
        optimizedBytes: originalBytes,
        wasResized: false,
        usedFallback: true,
      };
    }

    return {
      dataUrl: bestUrl,
      mimeType: bestMime,
      width: dim.width,
      height: dim.height,
      originalBytes,
      optimizedBytes: bestBytes,
      wasResized: dim.resized,
      usedFallback,
    };
  } catch {
    return {
      dataUrl: inputDataUrl,
      mimeType: originalMime,
      width: 0,
      height: 0,
      originalBytes,
      optimizedBytes: originalBytes,
      wasResized: false,
      usedFallback: true,
    };
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('File read failed'));
    reader.readAsDataURL(file);
  });
}

/**
 * Reads an imported/captured File and optimizes it to max 2048px WebP (~0.8).
 */
export async function optimizeImageFile(
  file: File,
  opts: OptimizeImageOptions = {}
): Promise<OptimizedImageResult> {
  const rawDataUrl = await readFileAsDataUrl(file);
  if (!rawDataUrl) {
    throw new Error('Empty image file');
  }
  return optimizeImageDataUrl(rawDataUrl, {
    ...opts,
    mimeFallback: file.type || opts.mimeFallback || 'image/png',
  });
}

/**
 * Generates a tightly cropped WebP preview thumbnail from a rendered HTMLCanvasElement.
 * Crops transparent margins with small padding without modifying the saved drawing.
 */
export function buildCanvasPreviewDataUrl(
  sourceCanvas: HTMLCanvasElement,
  maxLongEdge = PREVIEW_MAX_LONG_EDGE_PX,
  quality = PREVIEW_WEBP_QUALITY
): string | null {
  try {
    if (!sourceCanvas || sourceCanvas.width <= 0 || sourceCanvas.height <= 0) return null;
    const sw = sourceCanvas.width;
    const sh = sourceCanvas.height;
    let sx = 0;
    let sy = 0;
    let cw = sw;
    let ch = sh;
    try {
      const sCtx = sourceCanvas.getContext('2d');
      if (sCtx && sw * sh <= 4_500_000) {
        const data = sCtx.getImageData(0, 0, sw, sh).data;
        const step = Math.max(1, Math.floor(Math.max(sw, sh) / 360));
        let minX = sw;
        let minY = sh;
        let maxX = -1;
        let maxY = -1;
        for (let y = 0; y < sh; y += step) {
          const rowOff = y * sw * 4;
          for (let x = 0; x < sw; x += step) {
            if (data[rowOff + x * 4 + 3] > 8) {
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX >= minX && maxY >= minY) {
          const pad = Math.max(12, Math.round(Math.min(sw, sh) * 0.025));
          sx = Math.max(0, minX - pad);
          sy = Math.max(0, minY - pad);
          const ex = Math.min(sw, maxX + step + pad);
          const ey = Math.min(sh, maxY + step + pad);
          cw = Math.max(16, ex - sx);
          ch = Math.max(16, ey - sy);
        }
      }
    } catch {
      // Fallback to full canvas if getImageData is unavailable or tainted
    }
    const dim = computeResizedDimensions(cw, ch, maxLongEdge);
    const thumb = document.createElement('canvas');
    thumb.width = dim.width;
    thumb.height = dim.height;
    const tCtx = thumb.getContext('2d');
    if (!tCtx) return null;
    tCtx.drawImage(sourceCanvas, sx, sy, cw, ch, 0, 0, dim.width, dim.height);
    const webp = thumb.toDataURL('image/webp', quality);
    if (webp && webp.startsWith('data:image/webp')) return webp;
    const png = thumb.toDataURL('image/png');
    return png && png.startsWith('data:image/png') ? png : null;
  } catch {
    return null;
  }
}

const CANVAS_BLOCK_RX = /(:::canvas\s*\n)([\s\S]*?)(\n:::)/g;

function estimateOptimizedImageBytes(
  originalBytes: number,
  mimeType: string,
  preset: CompressionPreset = 'balanced'
): number {
  if (originalBytes <= 12 * 1024) return originalBytes;
  if (preset === 'lossless') {
    if (mimeType === 'image/webp') return Math.round(originalBytes * 0.96);
    if (mimeType === 'image/png') return Math.round(originalBytes * 0.85);
    return originalBytes;
  }
  if (preset === 'smallest') {
    if (mimeType === 'image/webp') return Math.round(originalBytes * 0.52);
    if (mimeType === 'image/png') return Math.round(originalBytes * 0.22);
    return Math.round(originalBytes * 0.36);
  }
  if (mimeType === 'image/webp') {
    return Math.round(originalBytes * 0.78);
  }
  if (mimeType === 'image/png') {
    return Math.round(originalBytes * 0.35);
  }
  return Math.round(originalBytes * 0.55);
}

export interface ScanOptimizableOptions {
  preset?: CompressionPreset;
  noteIds?: string[];
}

/**
 * Scans workspace notes & attachments (optionally scoped to `noteIds` and `preset`)
 * to estimate optimizable storage savings.
 */
export function scanWorkspaceOptimizableMedia(
  workspace: JivanlekhWorkspaceData,
  opts: ScanOptimizableOptions = {}
): OptimizableScanResult {
  const preset: CompressionPreset = opts.preset ?? 'balanced';
  const presetCfg = COMPRESSION_PRESETS[preset];
  const scopeIds = opts.noteIds && opts.noteIds.length > 0 ? new Set(opts.noteIds) : null;
  let beforeBytes = 0;
  let estimatedAfterBytes = 0;
  let imageCount = 0;
  let inlineImageCount = 0;
  let strokeCount = 0;
  let strokePointCount = 0;
  let removableStrokePoints = 0;

  const attachments = workspace.attachments || [];
  for (const att of attachments) {
    if (att.deletedAt) continue;
    if (scopeIds && (!att.noteId || !scopeIds.has(att.noteId))) continue;
    const dataUrl = att.dataUrl || getCachedAttachmentData(att.id);
    const bytes = dataUrl ? estimateDataUrlBytes(dataUrl) : att.size || 0;
    if (bytes <= 0) continue;
    const isImage = (att.mimeType || '').startsWith('image/') || (dataUrl?.startsWith('data:image/') ?? false);
    if (!isImage) continue;
    imageCount++;
    beforeBytes += bytes;
    estimatedAfterBytes += estimateOptimizedImageBytes(bytes, att.mimeType || 'image/png', preset);
  }

  for (const note of workspace.notes) {
    if (scopeIds && !scopeIds.has(note.id)) continue;
    if (note.deletedAt || note.locked || note.encryptedPayload || note.encryptedContent) continue;
    const content = note.content || '';
    if (!content.includes(':::canvas') && !content.includes('data:image/')) continue;

    if (content.includes(':::canvas')) {
      CANVAS_BLOCK_RX.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = CANVAS_BLOCK_RX.exec(content)) !== null) {
        try {
          const parsed = JSON.parse(match[2].trim()) as {
            excaliScene?: {
              viewBgImage?: string;
              elements?: Array<{
                type?: string;
                imageDataUrl?: string;
                attachmentId?: string;
                points?: SimplifyPoint[];
              }>;
            };
          };
          const scene = parsed.excaliScene;
          if (!scene) continue;
          if (scene.viewBgImage && scene.viewBgImage.startsWith('data:image/')) {
            const b = estimateDataUrlBytes(scene.viewBgImage);
            if (b > INLINE_BASE64_LIMIT_BYTES) {
              inlineImageCount++;
              imageCount++;
              beforeBytes += b;
              estimatedAfterBytes += estimateOptimizedImageBytes(
                b,
                extractMimeTypeFromDataUrl(scene.viewBgImage),
                preset
              );
            }
          }
          if (Array.isArray(scene.elements)) {
            for (const el of scene.elements) {
              if (el.type === 'image' && el.imageDataUrl && el.imageDataUrl.startsWith('data:image/')) {
                const b = estimateDataUrlBytes(el.imageDataUrl);
                if (b > INLINE_BASE64_LIMIT_BYTES) {
                  inlineImageCount++;
                  imageCount++;
                  beforeBytes += b;
                  estimatedAfterBytes += estimateOptimizedImageBytes(
                    b,
                    extractMimeTypeFromDataUrl(el.imageDataUrl),
                    preset
                  );
                }
              }
              if (el.type === 'freedraw' && Array.isArray(el.points) && el.points.length > 12) {
                const rawJsonLen = JSON.stringify(el.points).length;
                const simplified = simplifyStrokePointsRDP(el.points, presetCfg.rdpEpsilon);
                if (simplified.length < el.points.length) {
                  strokeCount++;
                  strokePointCount += el.points.length;
                  removableStrokePoints += el.points.length - simplified.length;
                  const simpJsonLen = JSON.stringify(simplified).length;
                  beforeBytes += rawJsonLen;
                  estimatedAfterBytes += simpJsonLen;
                }
              }
            }
          }
        } catch {
          // Ignore malformed blocks
        }
      }
    }
  }

  return {
    beforeBytes,
    estimatedAfterBytes: Math.min(beforeBytes, estimatedAfterBytes),
    imageCount,
    inlineImageCount,
    strokeCount,
    strokePointCount,
    removableStrokePoints,
  };
}

/**
 * Verifies a newly saved attachment copy by reading it back before deleting/replacing any original.
 */
async function writeAndVerifyAttachment(id: string, dataUrl: string): Promise<boolean> {
  if (!id || !isValidImageDataUrl(dataUrl)) return false;
  await putAttachmentData(id, dataUrl);
  const readBack = await getAttachmentData(id);
  return Boolean(readBack && readBack === dataUrl && readBack.length === dataUrl.length);
}

export interface OptimizeWorkspaceOptions {
  preset?: CompressionPreset;
  noteIds?: string[];
  optimizeImageFn?: (dataUrl: string, opts?: OptimizeImageOptions) => Promise<OptimizedImageResult>;
  onProgress?: (done: number, total: number) => void;
}

/**
 * Optimises oversized images and unsimplified canvas strokes in a workspace
 * (optionally scoped to `noteIds` and `preset`).
 * Safety invariant: never deletes or replaces an original attachment until the new copy
 * has been written and verified by read-back; skips items that would not get smaller.
 */
export async function optimizeWorkspaceMedia(
  workspace: JivanlekhWorkspaceData,
  opts: OptimizeWorkspaceOptions = {}
): Promise<OptimizeWorkspaceResult> {
  const preset: CompressionPreset = opts.preset ?? 'balanced';
  const presetCfg = COMPRESSION_PRESETS[preset];
  const scopeIds = opts.noteIds && opts.noteIds.length > 0 ? new Set(opts.noteIds) : null;
  const optimizeFn = opts.optimizeImageFn ?? optimizeImageDataUrl;
  const nowIso = new Date().toISOString();

  let beforeBytes = 0;
  let afterBytes = 0;
  let optimizedImages = 0;
  let offloadedInlineImages = 0;
  let simplifiedPoints = 0;
  let skippedItems = 0;

  const existingAttachments: AttachmentMeta[] = [...(workspace.attachments || [])];
  const attIndexById = new Map<string, number>();
  existingAttachments.forEach((a, i) => attIndexById.set(a.id, i));

  // Track replaced attachment IDs so canvas/note references stay in sync
  const totalWork =
    existingAttachments.filter((a) => !a.deletedAt && (!scopeIds || (a.noteId && scopeIds.has(a.noteId)))).length +
    workspace.notes.filter((n) => !n.deletedAt && (!scopeIds || scopeIds.has(n.id)) && (n.content || '').includes(':::canvas')).length;
  let doneWork = 0;

  // 1. Optimize existing image attachments safely (write new key -> verify -> swap -> delete old)
  const replacedAttIds = new Map<string, string>();
  for (let i = 0; i < existingAttachments.length; i++) {
    const att = existingAttachments[i];
    if (att.deletedAt) continue;
    if (scopeIds && (!att.noteId || !scopeIds.has(att.noteId))) continue;
    doneWork++;
    opts.onProgress?.(doneWork, Math.max(1, totalWork));

    const originalDataUrl = att.dataUrl || (await getAttachmentData(att.id));
    if (!originalDataUrl || !originalDataUrl.startsWith('data:image/')) {
      continue;
    }
    const origBytes = estimateDataUrlBytes(originalDataUrl);
    beforeBytes += origBytes;

    try {
      const result = await optimizeFn(originalDataUrl, {
        preset,
        maxLongEdge: presetCfg.maxLongEdge,
        quality: presetCfg.quality,
        mimeFallback: att.mimeType,
        strictlySmaller: true,
      });

      if (
        !isValidImageDataUrl(result.dataUrl) ||
        result.optimizedBytes >= origBytes
      ) {
        afterBytes += origBytes;
        skippedItems++;
        continue;
      }

      // Write under a fresh verified ID first so original stays intact on any failure
      const nextAttId = `${att.id.replace(/_opt_\d+$/, '')}_opt_${Date.now()}_${i}`;
      const verified = await writeAndVerifyAttachment(nextAttId, result.dataUrl);
      if (!verified) {
        await deleteAttachmentData(nextAttId);
        afterBytes += origBytes;
        skippedItems++;
        continue;
      }

      // Verified! Safe to swap metadata and remove old payload copy
      const ext = result.mimeType === 'image/webp' ? '.webp' : '.png';
      const nextFilename = att.filename
        ? att.filename.replace(/\.(png|jpe?g|bmp|webp)$/i, ext)
        : `image-${nextAttId}${ext}`;
      const isSmall = result.dataUrl.length <= INLINE_BASE64_LIMIT_BYTES;
      existingAttachments[i] = {
        ...att,
        id: nextAttId,
        filename: nextFilename,
        mimeType: result.mimeType,
        size: result.optimizedBytes,
        updatedAt: nowIso,
        dataUrl: isSmall ? result.dataUrl : undefined,
      };
      replacedAttIds.set(att.id, nextAttId);
      await deleteAttachmentData(att.id);
      afterBytes += result.optimizedBytes;
      optimizedImages++;
    } catch {
      afterBytes += origBytes;
      skippedItems++;
    }
  }

  // 2. Optimize inline canvas images (> 16 KB -> attachmentStore) & simplify strokes
  const nextNotes = await Promise.all(
    workspace.notes.map(async (note) => {
      if (scopeIds && !scopeIds.has(note.id)) {
        return note;
      }
      if (note.deletedAt || note.locked || note.encryptedPayload || note.encryptedContent) {
        return note;
      }
      const content = note.content || '';
      if (!content.includes(':::canvas')) return note;

      doneWork++;
      opts.onProgress?.(doneWork, Math.max(1, totalWork));

      const matches: Array<{ full: string; prefix: string; body: string; suffix: string; index: number }> = [];
      CANVAS_BLOCK_RX.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = CANVAS_BLOCK_RX.exec(content)) !== null) {
        matches.push({ full: m[0], prefix: m[1], body: m[2], suffix: m[3], index: m.index });
      }
      if (matches.length === 0) return note;

      let noteChanged = false;
      let rebuilt = '';
      let cursor = 0;

      for (const blk of matches) {
        rebuilt += content.slice(cursor, blk.index);
        cursor = blk.index + blk.full.length;
        try {
          const parsed = JSON.parse(blk.body.trim()) as {
            excaliScene?: {
              viewBgImage?: string;
              elements?: Array<{
                type?: string;
                imageDataUrl?: string;
                attachmentId?: string;
                attachmentMimeType?: string;
                points?: SimplifyPoint[];
              }>;
            };
            [key: string]: unknown;
          };
          const scene = parsed.excaliScene;
          if (!scene) {
            rebuilt += blk.full;
            continue;
          }
          let blockChanged = false;

          if (scene.viewBgImage && scene.viewBgImage.startsWith('data:image/')) {
            const origBytes = estimateDataUrlBytes(scene.viewBgImage);
            if (origBytes > INLINE_BASE64_LIMIT_BYTES) {
              beforeBytes += origBytes;
              const result = await optimizeFn(scene.viewBgImage, {
                preset,
                maxLongEdge: presetCfg.maxLongEdge,
                quality: presetCfg.quality,
                strictlySmaller: true,
              });
              const chosenUrl =
                isValidImageDataUrl(result.dataUrl) && result.optimizedBytes < origBytes
                  ? result.dataUrl
                  : scene.viewBgImage;
              const chosenBytes = estimateDataUrlBytes(chosenUrl);
              const chosenMime = extractMimeTypeFromDataUrl(chosenUrl, 'image/webp');
              const bgAttId = `att_bg_${note.id}_${Date.now()}`;
              const verified = await writeAndVerifyAttachment(bgAttId, chosenUrl);
              if (verified) {
                existingAttachments.push({
                  id: bgAttId,
                  noteId: note.id,
                  filename: `tracing-bg-${bgAttId}.webp`,
                  mimeType: chosenMime,
                  size: chosenBytes,
                  createdAt: nowIso,
                  updatedAt: nowIso,
                });
                scene.viewBgImage = undefined;
                (scene as Record<string, unknown>).viewBgAttachmentId = bgAttId;
                afterBytes += chosenBytes;
                offloadedInlineImages++;
                if (chosenBytes < origBytes) optimizedImages++;
                blockChanged = true;
              } else {
                afterBytes += origBytes;
                skippedItems++;
              }
            }
          }

          if (Array.isArray(scene.elements)) {
            for (const el of scene.elements) {
              if (el.attachmentId && replacedAttIds.has(el.attachmentId)) {
                el.attachmentId = replacedAttIds.get(el.attachmentId);
                blockChanged = true;
              }
              if (el.type === 'image' && el.imageDataUrl && el.imageDataUrl.startsWith('data:image/')) {
                const origBytes = estimateDataUrlBytes(el.imageDataUrl);
                if (origBytes > INLINE_BASE64_LIMIT_BYTES) {
                  beforeBytes += origBytes;
                  const result = await optimizeFn(el.imageDataUrl, {
                    preset,
                    maxLongEdge: presetCfg.maxLongEdge,
                    quality: presetCfg.quality,
                    strictlySmaller: true,
                  });
                  const chosenUrl =
                    isValidImageDataUrl(result.dataUrl) && result.optimizedBytes < origBytes
                      ? result.dataUrl
                      : el.imageDataUrl;
                  const chosenBytes = estimateDataUrlBytes(chosenUrl);
                  const chosenMime = extractMimeTypeFromDataUrl(chosenUrl, 'image/webp');
                  const newAttId = `att_img_${note.id}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
                  const verified = await writeAndVerifyAttachment(newAttId, chosenUrl);
                  if (verified) {
                    existingAttachments.push({
                      id: newAttId,
                      noteId: note.id,
                      filename: `canvas-image-${newAttId}.webp`,
                      mimeType: chosenMime,
                      size: chosenBytes,
                      createdAt: nowIso,
                      updatedAt: nowIso,
                    });
                    el.attachmentId = newAttId;
                    el.attachmentMimeType = chosenMime;
                    el.imageDataUrl = undefined;
                    afterBytes += chosenBytes;
                    offloadedInlineImages++;
                    if (chosenBytes < origBytes) optimizedImages++;
                    blockChanged = true;
                  } else {
                    afterBytes += origBytes;
                    skippedItems++;
                  }
                }
              }
              if (el.type === 'freedraw' && Array.isArray(el.points) && el.points.length > 12) {
                const rawLen = JSON.stringify(el.points).length;
                const simplified = simplifyStrokePointsRDP(el.points, presetCfg.rdpEpsilon);
                if (simplified.length < el.points.length) {
                  const simpLen = JSON.stringify(simplified).length;
                  beforeBytes += rawLen;
                  afterBytes += simpLen;
                  simplifiedPoints += el.points.length - simplified.length;
                  el.points = simplified;
                  blockChanged = true;
                }
              }
            }
          }

          if (blockChanged) {
            noteChanged = true;
            rebuilt += `${blk.prefix}${JSON.stringify(parsed)}${blk.suffix}`;
          } else {
            rebuilt += blk.full;
          }
        } catch {
          rebuilt += blk.full;
        }
      }
      rebuilt += content.slice(cursor);
      return noteChanged ? { ...note, content: rebuilt, updatedAt: nowIso } : note;
    })
  );

  return {
    workspace: {
      ...workspace,
      notes: nextNotes,
      attachments: existingAttachments,
    },
    beforeBytes,
    afterBytes,
    optimizedImages,
    offloadedInlineImages,
    simplifiedPoints,
    skippedItems,
  };
}
