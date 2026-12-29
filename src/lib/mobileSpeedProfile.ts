import { detectLowEndDevice, isPerfLiteActive } from '../utils/motion';

export interface TypingPauseProfile {
  isMobile: boolean;
  /** Pause delay after typing before derived scans & metadata index updates run. */
  pauseMs: number;
  /** BlockEditor markdown emission debounce while typing. */
  editorDebounceMs: number;
  /** BlockEditor max wait while continuously typing. */
  editorMaxWaitMs: number;
  /** Workspace autosave quiet debounce delay. */
  autosaveQuietMs: number;
  /** Workspace autosave max wait during continuous typing. */
  autosaveMaxWaitMs: number;
  /** Target CPU slice budget (ms) for idle work. */
  idleSliceBudgetMs: number;
  /** Timeout (ms) for requestIdleCallback before forcing execution. */
  idleTimeoutMs: number;
}

export const DESKTOP_TYPING_PAUSE_MS = 600;
export const MOBILE_TYPING_PAUSE_MS = 1200;

/**
 * Detects phone / perf-lite / touch low-end profile (reusing motion.ts
 * perf-lite & low-end checks without misclassifying non-touch desktops/CI).
 */
export function isMobileSpeedProfile(): boolean {
  if (isPerfLiteActive()) return true;
  if (typeof window !== 'undefined') {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    if (/Android|iPhone|iPod|Mobile/i.test(ua)) return true;
    if (typeof window.innerWidth === 'number' && window.innerWidth > 0 && window.innerWidth <= 640) {
      return true;
    }
    const hasTouch =
      typeof navigator !== 'undefined' &&
      typeof navigator.maxTouchPoints === 'number' &&
      navigator.maxTouchPoints > 0;
    if (hasTouch && detectLowEndDevice()) return true;
  }
  return false;
}

export function getTypingPauseProfile(opts?: { isMobile?: boolean }): TypingPauseProfile {
  const isMobile = opts?.isMobile ?? isMobileSpeedProfile();
  if (isMobile) {
    return {
      isMobile: true,
      pauseMs: MOBILE_TYPING_PAUSE_MS,
      editorDebounceMs: 450,
      editorMaxWaitMs: 2400,
      autosaveQuietMs: MOBILE_TYPING_PAUSE_MS,
      autosaveMaxWaitMs: 5000,
      idleSliceBudgetMs: 4,
      idleTimeoutMs: 1500,
    };
  }
  return {
    isMobile: false,
    pauseMs: DESKTOP_TYPING_PAUSE_MS,
    editorDebounceMs: 250,
    editorMaxWaitMs: 1000,
    autosaveQuietMs: DESKTOP_TYPING_PAUSE_MS,
    autosaveMaxWaitMs: 3000,
    idleSliceBudgetMs: 8,
    idleTimeoutMs: 800,
  };
}

/**
 * Schedules low-priority work in browser idle time (`requestIdleCallback`),
 * falling back to `setTimeout(..., 0)` where unavailable. Returns a cancel fn.
 */
export function scheduleIdleSlice(fn: () => void, timeoutMs = 1200): () => void {
  if (
    typeof window !== 'undefined' &&
    typeof window.requestIdleCallback === 'function'
  ) {
    const handle = window.requestIdleCallback(() => fn(), { timeout: timeoutMs });
    return () => {
      if (typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(handle);
      }
    };
  }
  const timer = setTimeout(fn, 0);
  return () => clearTimeout(timer);
}

const HEAVY_BLOCK_DIRECTIVE_RE =
  /:::(?:sketch|voice|video|mindmap|chart|include|tabs|canvas|network|toc|bookmark|embed|mermaid|pdf)\b[\s\S]*?:::/gi;

/** Single-pass replacement of heavy embed/canvas block payloads for text stats. */
export function stripHeavyBlockPayloadsFast(markdown: string): string {
  if (!markdown || markdown.indexOf(':::') === -1) return markdown;
  return markdown.replace(HEAVY_BLOCK_DIRECTIVE_RE, ' ');
}

/** Zero-allocation whitespace-delimited word counter. */
export function countWordsFast(text: string): number {
  const len = text.length;
  let words = 0;
  let inWord = false;
  for (let i = 0; i < len; i += 1) {
    const code = text.charCodeAt(i);
    const isWs =
      code === 32 ||
      code === 10 ||
      code === 13 ||
      code === 9 ||
      code === 12 ||
      code === 11 ||
      code === 160;
    if (isWs) {
      inWord = false;
    } else if (!inWord) {
      inWord = true;
      words += 1;
    }
  }
  return words;
}

/** Single-pass line counter (never allocates a split array). */
export function countLinesFast(text: string): number {
  const len = text.length;
  if (len === 0) return 0;
  let count = 1;
  for (let i = 0; i < len; i += 1) {
    if (text.charCodeAt(i) === 10) count += 1;
  }
  return count;
}
