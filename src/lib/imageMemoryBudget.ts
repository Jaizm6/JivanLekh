/**
 * Decoded image memory budget & display-size thumbnail cache (SPEED-1).
 *
 * - Caps decoded bitmap RAM using an LRU cache bounded by estimated RGBA bytes
 *   and entry count (smaller ceiling on mobile / perf-lite devices).
 * - Releases off-screen or evicted HTMLImageElement instances by clearing `src`
 *   so the browser frees decoded bitmap memory immediately.
 * - Generates bounded display-size thumbnails for inline chips/previews while
 *   keeping full-resolution originals untouched in attachmentStore / IndexedDB.
 */

import { isPerfLiteActive } from '../utils/motion';
import { computeResizedDimensions, estimateDataUrlBytes } from './imageOptimizer';

export const DESKTOP_IMAGE_CACHE_MAX_BYTES = 32 * 1024 * 1024; // 32 MB decoded RGBA
export const MOBILE_IMAGE_CACHE_MAX_BYTES = 16 * 1024 * 1024; // 16 MB decoded RGBA
export const DESKTOP_IMAGE_CACHE_MAX_ENTRIES = 64;
export const MOBILE_IMAGE_CACHE_MAX_ENTRIES = 32;

export const THUMBNAIL_CACHE_MAX_BYTES = 4 * 1024 * 1024; // 4 MB encoded data URLs
export const THUMBNAIL_CACHE_MAX_ENTRIES = 120;

export interface DecodedImageCacheStats {
  entries: number;
  bytes: number;
  maxBytes: number;
  maxEntries: number;
  evictions: number;
}

interface DecodedCacheEntry {
  img: HTMLImageElement;
  bytes: number;
}

function estimateDecodedImageBytes(key: string, img: HTMLImageElement): number {
  const natW = img.naturalWidth || img.width || 0;
  const natH = img.naturalHeight || img.height || 0;
  if (natW > 0 && natH > 0) {
    return natW * natH * 4;
  }
  return Math.max(1024, estimateDataUrlBytes(key));
}

function isLowMemoryProfile(): boolean {
  if (isPerfLiteActive()) return true;
  if (typeof navigator !== 'undefined' && /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent || '')) {
    return true;
  }
  return false;
}

function releaseHtmlImage(img: HTMLImageElement): void {
  try {
    img.onload = null;
    img.onerror = null;
    img.src = '';
  } catch {
    // Ignore DOM release errors in synthetic environments
  }
}

export class DecodedImageCache {
  private map = new Map<string, DecodedCacheEntry>();
  private totalBytes = 0;
  private evictions = 0;
  public readonly maxBytes: number;
  public readonly maxEntries: number;

  constructor(opts?: { maxBytes?: number; maxEntries?: number }) {
    const low = isLowMemoryProfile();
    this.maxBytes = opts?.maxBytes ?? (low ? MOBILE_IMAGE_CACHE_MAX_BYTES : DESKTOP_IMAGE_CACHE_MAX_BYTES);
    this.maxEntries = opts?.maxEntries ?? (low ? MOBILE_IMAGE_CACHE_MAX_ENTRIES : DESKTOP_IMAGE_CACHE_MAX_ENTRIES);
  }

  get(key: string): HTMLImageElement | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    // Refresh decoded byte estimate once image dimensions become known
    const freshBytes = estimateDecodedImageBytes(key, entry.img);
    if (freshBytes !== entry.bytes) {
      this.totalBytes = Math.max(0, this.totalBytes - entry.bytes + freshBytes);
      entry.bytes = freshBytes;
    }
    // Move to MRU tail
    this.map.delete(key);
    this.map.set(key, entry);
    this.trim();
    return entry.img;
  }

  set(key: string, img: HTMLImageElement): void {
    if (!key) return;
    const prev = this.map.get(key);
    if (prev) {
      this.totalBytes = Math.max(0, this.totalBytes - prev.bytes);
      this.map.delete(key);
      if (prev.img !== img) {
        releaseHtmlImage(prev.img);
      }
    }
    const bytes = estimateDecodedImageBytes(key, img);
    this.map.set(key, { img, bytes });
    this.totalBytes += bytes;
    this.trim();
  }

  delete(key: string): boolean {
    const entry = this.map.get(key);
    if (!entry) return false;
    this.map.delete(key);
    this.totalBytes = Math.max(0, this.totalBytes - entry.bytes);
    releaseHtmlImage(entry.img);
    this.evictions += 1;
    return true;
  }

  /**
   * Releases decoded bitmaps that are no longer visible in the active viewport.
   * Saved note/drawing data is untouched; images reload cleanly when scrolled back.
   */
  releaseOffscreen(keepKeys: ReadonlySet<string>): number {
    let released = 0;
    for (const [key, entry] of Array.from(this.map.entries())) {
      if (keepKeys.has(key)) continue;
      this.map.delete(key);
      this.totalBytes = Math.max(0, this.totalBytes - entry.bytes);
      releaseHtmlImage(entry.img);
      this.evictions += 1;
      released += 1;
    }
    return released;
  }

  clear(): void {
    for (const entry of this.map.values()) {
      releaseHtmlImage(entry.img);
    }
    this.evictions += this.map.size;
    this.map.clear();
    this.totalBytes = 0;
  }

  getStats(): DecodedImageCacheStats {
    return {
      entries: this.map.size,
      bytes: this.totalBytes,
      maxBytes: this.maxBytes,
      maxEntries: this.maxEntries,
      evictions: this.evictions,
    };
  }

  private trim(): void {
    for (const [key, entry] of Array.from(this.map.entries())) {
      if (this.map.size <= this.maxEntries && this.totalBytes <= this.maxBytes) {
        break;
      }
      // Keep at least the single most recently used item if one item alone exceeds budget
      if (this.map.size === 1) break;
      this.map.delete(key);
      this.totalBytes = Math.max(0, this.totalBytes - entry.bytes);
      releaseHtmlImage(entry.img);
      this.evictions += 1;
    }
  }
}

interface ThumbnailCacheEntry {
  url: string;
  bytes: number;
}

const thumbnailCache = new Map<string, ThumbnailCacheEntry>();
let thumbnailCacheBytes = 0;

function trimThumbnailCache(): void {
  for (const [key, entry] of Array.from(thumbnailCache.entries())) {
    if (
      thumbnailCache.size <= THUMBNAIL_CACHE_MAX_ENTRIES &&
      thumbnailCacheBytes <= THUMBNAIL_CACHE_MAX_BYTES
    ) {
      break;
    }
    thumbnailCache.delete(key);
    thumbnailCacheBytes = Math.max(0, thumbnailCacheBytes - entry.bytes);
  }
}

export function getCachedThumbnailDataUrl(
  sourceId: string,
  maxEdgePx = 64
): string | undefined {
  const key = `${sourceId}@${maxEdgePx}`;
  const hit = thumbnailCache.get(key);
  if (!hit) return undefined;
  thumbnailCache.delete(key);
  thumbnailCache.set(key, hit);
  return hit.url;
}

/**
 * Asynchronously creates a display-size WebP/PNG thumbnail for an image data URL
 * so small attachment chips & previews never decode multi-megapixel originals.
 * Falls back safely to the original data URL if canvas/decoding is unavailable.
 */
export function buildDisplayThumbnailDataUrl(
  sourceId: string,
  fullDataUrl: string,
  maxEdgePx = 64,
  quality = 0.72
): Promise<string> {
  if (!sourceId || !fullDataUrl) return Promise.resolve(fullDataUrl);
  const cached = getCachedThumbnailDataUrl(sourceId, maxEdgePx);
  if (cached) return Promise.resolve(cached);

  // Skip re-encoding already tiny images
  if (fullDataUrl.length <= 16 * 1024) {
    return Promise.resolve(fullDataUrl);
  }

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(fullDataUrl);
  }

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const natW = img.naturalWidth || img.width || 0;
        const natH = img.naturalHeight || img.height || 0;
        if (natW <= 0 || natH <= 0 || Math.max(natW, natH) <= maxEdgePx * 2) {
          releaseHtmlImage(img);
          resolve(fullDataUrl);
          return;
        }
        const dim = computeResizedDimensions(natW, natH, maxEdgePx);
        const canvas = document.createElement('canvas');
        canvas.width = dim.width;
        canvas.height = dim.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          releaseHtmlImage(img);
          resolve(fullDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, dim.width, dim.height);
        releaseHtmlImage(img);
        let thumbUrl = '';
        try {
          const webp = canvas.toDataURL('image/webp', quality);
          if (webp && webp.startsWith('data:image/webp')) thumbUrl = webp;
        } catch {
          // Try PNG fallback
        }
        if (!thumbUrl) {
          try {
            const png = canvas.toDataURL('image/png');
            if (png && png.startsWith('data:image/png')) thumbUrl = png;
          } catch {
            // Fall back to original
          }
        }
        const finalUrl =
          thumbUrl && thumbUrl.length < fullDataUrl.length ? thumbUrl : fullDataUrl;
        const key = `${sourceId}@${maxEdgePx}`;
        const bytes = finalUrl.length;
        const prev = thumbnailCache.get(key);
        if (prev) {
          thumbnailCacheBytes = Math.max(0, thumbnailCacheBytes - prev.bytes);
          thumbnailCache.delete(key);
        }
        thumbnailCache.set(key, { url: finalUrl, bytes });
        thumbnailCacheBytes += bytes;
        trimThumbnailCache();
        resolve(finalUrl);
      } catch {
        releaseHtmlImage(img);
        resolve(fullDataUrl);
      }
    };
    img.onerror = () => {
      releaseHtmlImage(img);
      resolve(fullDataUrl);
    };
    img.src = fullDataUrl;
  });
}

export function clearThumbnailCache(): void {
  thumbnailCache.clear();
  thumbnailCacheBytes = 0;
}

export function getThumbnailCacheStats(): { entries: number; bytes: number } {
  return { entries: thumbnailCache.size, bytes: thumbnailCacheBytes };
}
