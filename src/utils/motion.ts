import type React from 'react';

/**
 * Shared Zero-Dependency Motion & 1:1 Gesture System
 * - Compositor-only animations (transform & opacity only; never width/height/top/left/padding/margin/box-shadow)
 * - Uses Web Animations API (WAAPI) + CSS transitions with safe jsdom fallbacks
 * - Unified state machine for drawers, bottom sheets & swipeable toasts
 * - Respects prefers-reduced-motion: reduce (100ms opacity fades only) and data-perf="lite" (150ms ease-out)
 */

export const MOTION_DURATIONS = {
  micro: 140,
  press: 160,
  tab: 160,
  detailTab: 160,
  drawerOpen: 260,
  drawerClose: 225,
  sheetOpen: 260,
  sheetClose: 225,
  toastOpen: 240,
  toastClose: 200,
  badgePop: 180,
  burst: 600,
  collapse: 220,
  progress: 220,
  reducedFade: 100,
  lite: 150,
} as const;

export const MOTION_EASINGS = {
  /** Overshoot spring — ONLY for floating elements (buttons, chips, cards) */
  floatingSpring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  /** Critically damped spring clamped strictly to [0, 1] — NO overshoot past screen edges */
  edgeDamped: 'cubic-bezier(0.22, 1, 0.36, 1)',
  /** Low-end device performance lite mode easing */
  lite: 'ease-out',
  /** Reduced-motion opacity fade easing */
  reduced: 'linear',
} as const;

export const GESTURE_VELOCITY_THRESHOLD_PX_MS = 0.5;
export const GESTURE_DISTANCE_THRESHOLD = 0.38; // 35–40% travel
export const MAX_COMPLETION_BURST_PARTICLES = 20;
export const COMPLETION_BURST_DURATION_MS = MOTION_DURATIONS.burst;
export const FIRST_RENDER_STAGGER_MAX_ITEMS = 12;
export const FIRST_RENDER_STAGGER_STEP_MS = 20;

export type MotionProfile = 'full' | 'lite' | 'reduced';
export type PerformanceModeSetting = 'auto' | 'on' | 'off';

export type GestureSheetState =
  | 'closed'
  | 'dragging'
  | 'opening'
  | 'open'
  | 'closing';

export interface CompositorKeyframe {
  transform?: string;
  opacity?: number;
  offset?: number;
}

export interface MotionHandle {
  finished: Promise<void>;
  cancel: () => void;
  getCurrentProgress?: () => number | null;
}

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function detectLowEndDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  if (nav.connection?.saveData) return true;
  const eff = nav.connection?.effectiveType;
  if (eff === 'slow-2g' || eff === '2g' || eff === '3g') return true;
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4) {
    return true;
  }
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory <= 4) {
    return true;
  }
  return false;
}

export function shouldEnablePerfLite(
  setting: PerformanceModeSetting = 'auto'
): boolean {
  if (setting === 'on') return true;
  if (setting === 'off') return false;
  return detectLowEndDevice();
}

export function applyPerformanceModeToDocument(
  setting: PerformanceModeSetting = 'auto'
): boolean {
  const lite = shouldEnablePerfLite(setting);
  if (typeof document !== 'undefined' && document.documentElement) {
    if (lite) {
      document.documentElement.setAttribute('data-perf', 'lite');
    } else {
      document.documentElement.removeAttribute('data-perf');
    }
  }
  return lite;
}

export function isPerfLiteActive(): boolean {
  if (typeof document === 'undefined' || !document.documentElement) {
    return false;
  }
  return document.documentElement.getAttribute('data-perf') === 'lite';
}

export function resolveMotionProfile(): MotionProfile {
  if (isReducedMotionPreferred()) return 'reduced';
  if (isPerfLiteActive()) return 'lite';
  return 'full';
}

const activeAnimations = new WeakMap<Element, Map<string, Animation>>();

function trackAnimation(el: Element, channel: string, anim: Animation): void {
  let map = activeAnimations.get(el);
  if (!map) {
    map = new Map();
    activeAnimations.set(el, map);
  }
  map.set(channel, anim);
}

export function cancelCompositorChannel(el: Element | null, channel = 'default'): void {
  if (!el) return;
  const existing = activeAnimations.get(el)?.get(channel);
  if (existing) {
    try {
      existing.cancel();
    } catch {
      // Ignore already finished animations
    }
    activeAnimations.get(el)?.delete(channel);
  }
}

export interface AnimateCompositorOptions {
  duration?: number;
  easing?: string;
  channel?: string;
  /** Whether overshoot spring was requested (automatically suppressed for reduced/lite) */
  floating?: boolean;
  fill?: FillMode;
}

/**
 * Runs an interruptible WAAPI animation strictly using compositor properties (`transform` and `opacity`).
 * Automatically adapts to `prefers-reduced-motion: reduce` (100ms opacity fade only)
 * and `data-perf="lite"` (150ms ease-out).
 */
export function animateCompositor(
  el: HTMLElement | null,
  keyframes: CompositorKeyframe[],
  options: AnimateCompositorOptions = {}
): MotionHandle {
  const channel = options.channel ?? 'default';
  const lastFrame = keyframes[keyframes.length - 1] ?? {};
  const firstFrame = keyframes[0] ?? {};

  if (!el || keyframes.length === 0) {
    return { finished: Promise.resolve(), cancel: () => {} };
  }

  cancelCompositorChannel(el, channel);

  const profile = resolveMotionProfile();
  let effectiveKeyframes: CompositorKeyframe[] = keyframes.map((k) => ({
    ...(k.transform !== undefined ? { transform: k.transform } : {}),
    ...(k.opacity !== undefined ? { opacity: k.opacity } : {}),
    ...(k.offset !== undefined ? { offset: k.offset } : {}),
  }));

  let duration = options.duration ?? MOTION_DURATIONS.micro;
  let easing =
    options.easing ??
    (options.floating ? MOTION_EASINGS.floatingSpring : MOTION_EASINGS.edgeDamped);

  if (profile === 'reduced') {
    duration = MOTION_DURATIONS.reducedFade;
    easing = MOTION_EASINGS.reduced;
    const startOpacity =
      typeof firstFrame.opacity === 'number' ? firstFrame.opacity : 0;
    const endOpacity =
      typeof lastFrame.opacity === 'number' ? lastFrame.opacity : 1;
    effectiveKeyframes = [{ opacity: startOpacity }, { opacity: endOpacity }];
    if (lastFrame.transform !== undefined) {
      el.style.transform = lastFrame.transform;
    }
  } else if (profile === 'lite') {
    duration = Math.min(duration, MOTION_DURATIONS.lite);
    easing = MOTION_EASINGS.lite;
  }

  const commitFinalStyle = () => {
    if (lastFrame.transform !== undefined) {
      el.style.transform = lastFrame.transform;
    }
    if (lastFrame.opacity !== undefined) {
      el.style.opacity = String(lastFrame.opacity);
    }
  };

  if (typeof el.animate !== 'function') {
    commitFinalStyle();
    return {
      finished: Promise.resolve(),
      cancel: () => {},
      getCurrentProgress: () => 1,
    };
  }

  try {
    const anim = el.animate(effectiveKeyframes as Keyframe[], {
      duration,
      easing,
      fill: options.fill ?? 'forwards',
    });
    trackAnimation(el, channel, anim);

    const finished = Promise.resolve(anim.finished)
      .then(() => {
        if (activeAnimations.get(el)?.get(channel) === anim) {
          commitFinalStyle();
          activeAnimations.get(el)?.delete(channel);
          try {
            anim.cancel();
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {
        // Animation was cancelled mid-flight; do not snap to end
      });

    return {
      finished,
      cancel: () => {
        try {
          anim.cancel();
        } catch {
          // ignore
        }
        if (activeAnimations.get(el)?.get(channel) === anim) {
          activeAnimations.get(el)?.delete(channel);
        }
      },
      getCurrentProgress: () => {
        try {
          const cur = typeof anim.currentTime === 'number' ? anim.currentTime : null;
          if (cur === null || duration <= 0) return null;
          return clampUnit(cur / duration);
        } catch {
          return null;
        }
      },
    };
  } catch {
    commitFinalStyle();
    return {
      finished: Promise.resolve(),
      cancel: () => {},
      getCurrentProgress: () => 1,
    };
  }
}

/**
 * Floating star / badge pop (180ms floating overshoot spring in full mode; 150ms ease-out in lite; 100ms fade in reduced).
 */
export function popStarOrBadge(el: HTMLElement | null): MotionHandle {
  return animateCompositor(
    el,
    [
      { transform: 'scale(0.8)', opacity: 0.7 },
      { transform: 'scale(1)', opacity: 1 },
    ],
    {
      channel: 'badge-pop',
      duration: MOTION_DURATIONS.badgePop,
      easing: MOTION_EASINGS.floatingSpring,
      floating: true,
      fill: 'none',
    }
  );
}

/**
 * Completion micro-burst (max 20 particles, 600ms, compositor transform/opacity only).
 * Automatically disabled in reduced-motion and Performance Lite modes.
 */
export function spawnCompletionBurst(
  anchorEl: HTMLElement | null,
  options?: { count?: number; particleCount?: number; colors?: string[] }
): number {
  if (!anchorEl || typeof document === 'undefined') return 0;
  if (resolveMotionProfile() !== 'full') return 0;

  const count = Math.min(
    MAX_COMPLETION_BURST_PARTICLES,
    Math.max(1, Math.round(options?.count ?? options?.particleCount ?? 14))
  );
  const palette = options?.colors ?? [
    '#10b981',
    '#f59e0b',
    '#0ea5e9',
    '#f43f5e',
    '#8b5cf6',
  ];

  const rect = anchorEl.getBoundingClientRect();
  const originX = rect.left + rect.width / 2;
  const originY = rect.top + rect.height / 2;

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.setAttribute('data-jl-completion-burst', 'true');
  host.style.position = 'fixed';
  host.style.left = `${originX}px`;
  host.style.top = `${originY}px`;
  host.style.width = '0px';
  host.style.height = '0px';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '9999';
  host.style.contain = 'layout style';

  const cleanupFns: Array<() => void> = [];

  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (i % 2 === 0 ? 0.12 : -0.12);
    const radius = 16 + (i % 3) * 10;
    const dx = Math.round(Math.cos(angle) * radius * 10) / 10;
    const dy = Math.round(Math.sin(angle) * radius * 10) / 10;
    const dot = document.createElement('span');
    dot.className = 'jl-completion-particle';
    dot.style.position = 'absolute';
    dot.style.left = '-2.5px';
    dot.style.top = '-2.5px';
    dot.style.width = '5px';
    dot.style.height = '5px';
    dot.style.borderRadius = '9999px';
    dot.style.backgroundColor = palette[i % palette.length];
    dot.style.willChange = 'transform, opacity';
    host.appendChild(dot);

    const handle = animateCompositor(
      dot,
      [
        { transform: 'translate3d(0, 0, 0) scale(0.45)', opacity: 1 },
        {
          transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.95)`,
          opacity: 0,
        },
      ],
      {
        channel: `burst_${i}`,
        duration: COMPLETION_BURST_DURATION_MS,
        easing: MOTION_EASINGS.floatingSpring,
        floating: true,
        fill: 'forwards',
      }
    );
    cleanupFns.push(handle.cancel);
  }

  document.body.appendChild(host);

  const removeHost = () => {
    cleanupFns.forEach((fn) => fn());
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  };

  if (typeof window !== 'undefined') {
    window.setTimeout(removeHost, COMPLETION_BURST_DURATION_MS);
  }

  return count;
}

/* ============================================================================
   UNIFIED 1:1 GESTURE & STATE MACHINE
   Drives BOTH button open/close AND swipe open/close through:
   'closed' | 'dragging' | 'opening' | 'open' | 'closing'
   ============================================================================ */

export interface GestureSheetSnapshot {
  state: GestureSheetState;
  /** Strictly clamped to [0, 1]. 0 = closed, 1 = open. */
  progress: number;
  isOpen: boolean;
}

export interface GestureSheetConfig {
  initialOpen?: boolean;
  /** Travel distance in pixels corresponding to progress 0 -> 1 */
  distancePx?: number;
  /** +1 when opening moves toward +X/+Y (e.g. left drawer opens with +dx); -1 when opening moves toward -X/-Y (e.g. bottom sheet opens upward with -dy) */
  openSign?: 1 | -1;
  openDurationMs?: number;
  closeDurationMs?: number;
  /** Travel fraction required to snap open/closed on slow release (defaults to GESTURE_DISTANCE_THRESHOLD = 0.38) */
  distanceThreshold?: number;
  /** Edge-anchored panels clamp strictly to [0, 1] with no overshoot; floating toasts can optionally specify false */
  edgeAnchored?: boolean;
  onRenderFrame?: (progress: number, state: GestureSheetState) => void;
  onStateChange?: (snap: GestureSheetSnapshot) => void;
  onCommitOpenChange?: (isOpen: boolean) => void;
  runAnimation?: (
    fromProgress: number,
    toProgress: number,
    durationMs: number,
    easing: string,
    onDone: () => void,
    getSampledProgress: () => number
  ) => () => void;
  now?: () => number;
}

export interface GestureSheetController {
  getSnapshot: () => GestureSheetSnapshot;
  open: () => void;
  close: () => void;
  toggle: () => void;
  syncExternalOpen: (isOpen: boolean) => void;
  setDistancePx: (distancePx: number) => void;
  startDrag: (coordPx: number, pointerId?: number | null) => void;
  moveDrag: (coordPx: number) => void;
  endDrag: (coordPx?: number) => void;
  cancelDrag: () => void;
  destroy: () => void;
}

export function createGestureSheetController(
  config: GestureSheetConfig = {}
): GestureSheetController {
  let state: GestureSheetState = config.initialOpen ? 'open' : 'closed';
  let progress = config.initialOpen ? 1 : 0;
  let distancePx = Math.max(40, config.distancePx ?? 296);
  const openSign: 1 | -1 = config.openSign ?? 1;
  const openDurationMs = config.openDurationMs ?? MOTION_DURATIONS.sheetOpen;
  const closeDurationMs = config.closeDurationMs ?? MOTION_DURATIONS.sheetClose;
  const edgeAnchored = config.edgeAnchored !== false;
  const distanceThreshold =
    typeof config.distanceThreshold === 'number' && Number.isFinite(config.distanceThreshold)
      ? clampUnit(config.distanceThreshold)
      : GESTURE_DISTANCE_THRESHOLD;
  const nowFn =
    config.now ??
    (() =>
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now());

  let cancelActiveAnim: (() => void) | null = null;
  let animStartTimeMs = 0;
  let animDurationMs = 0;
  let animFrom = 0;
  let animTo = 0;
  let animSampleFn: (() => number) | null = null;

  let draggingPointerId: number | null = null;
  let dragStartCoordPx = 0;
  let dragStartProgress = 0;
  let dragStartedOpen = false;
  let lastCoordPx = 0;
  let lastTimeMs = 0;
  let velocityPxMs = 0;
  let destroyed = false;

  const emitSnapshot = () => {
    config.onRenderFrame?.(progress, state);
    config.onStateChange?.({
      state,
      progress,
      isOpen: state === 'open' || state === 'opening',
    });
  };

  const getInFlightProgress = (): number => {
    if (state !== 'opening' && state !== 'closing') {
      return clampUnit(progress);
    }
    if (animSampleFn) {
      const sampled = animSampleFn();
      if (Number.isFinite(sampled)) return clampUnit(sampled);
    }
    if (animDurationMs <= 0) return clampUnit(animTo);
    const elapsed = Math.max(0, nowFn() - animStartTimeMs);
    const t = clampUnit(elapsed / animDurationMs);
    return clampUnit(animFrom + (animTo - animFrom) * t);
  };

  const cancelRunningAnimation = () => {
    if (state === 'opening' || state === 'closing') {
      progress = getInFlightProgress();
    }
    if (cancelActiveAnim) {
      cancelActiveAnim();
      cancelActiveAnim = null;
    }
    animSampleFn = null;
  };

  const getEffectiveEasing = () => {
    const profile = resolveMotionProfile();
    if (profile === 'reduced') return MOTION_EASINGS.reduced;
    if (profile === 'lite') return MOTION_EASINGS.lite;
    return edgeAnchored
      ? MOTION_EASINGS.edgeDamped
      : MOTION_EASINGS.edgeDamped;
  };

  const getEffectiveDuration = (baseMs: number, remainingRatio: number): number => {
    const profile = resolveMotionProfile();
    const scaled =
      profile === 'reduced'
        ? MOTION_DURATIONS.reducedFade
        : profile === 'lite'
          ? Math.round(MOTION_DURATIONS.lite * Math.max(0.25, remainingRatio))
          : Math.round(baseMs * Math.max(0.25, remainingRatio));
    return Math.max(16, scaled);
  };

  const animateTo = (targetOpen: boolean, notifyCommit: boolean) => {
    if (destroyed) return;
    cancelRunningAnimation();
    const targetProgress = targetOpen ? 1 : 0;
    const fromProgress = clampUnit(progress);
    const delta = Math.abs(targetProgress - fromProgress);

    if (delta < 0.002) {
      progress = targetProgress;
      state = targetOpen ? 'open' : 'closed';
      emitSnapshot();
      if (notifyCommit) {
        config.onCommitOpenChange?.(targetOpen);
      }
      return;
    }

    state = targetOpen ? 'opening' : 'closing';
    const baseMs = targetOpen ? openDurationMs : closeDurationMs;
    const durMs = getEffectiveDuration(baseMs, delta);
    const easing = getEffectiveEasing();

    animFrom = fromProgress;
    animTo = targetProgress;
    animStartTimeMs = nowFn();
    animDurationMs = durMs;

    emitSnapshot();
    if (notifyCommit) {
      config.onCommitOpenChange?.(targetOpen);
    }

    const complete = () => {
      if (destroyed) return;
      cancelActiveAnim = null;
      animSampleFn = null;
      progress = targetProgress;
      state = targetOpen ? 'open' : 'closed';
      emitSnapshot();
    };

    if (config.runAnimation) {
      cancelActiveAnim = config.runAnimation(
        fromProgress,
        targetProgress,
        durMs,
        easing,
        complete,
        () => getInFlightProgress()
      );
    } else if (typeof window !== 'undefined') {
      const timer = window.setTimeout(complete, durMs);
      cancelActiveAnim = () => window.clearTimeout(timer);
    } else {
      complete();
    }
  };

  return {
    getSnapshot: () => ({
      state,
      progress,
      isOpen: state === 'open' || state === 'opening',
    }),
    open: () => {
      if (state === 'open' || state === 'opening') return;
      animateTo(true, true);
    },
    close: () => {
      if (state === 'closed' || state === 'closing') return;
      animateTo(false, true);
    },
    toggle: () => {
      const currentlyOpeningOrOpen = state === 'open' || state === 'opening';
      animateTo(!currentlyOpeningOrOpen, true);
    },
    syncExternalOpen: (isOpen: boolean) => {
      if (state === 'dragging') return;
      const targetStateOpen = state === 'open' || state === 'opening';
      if (targetStateOpen === isOpen) return;
      animateTo(isOpen, false);
    },
    setDistancePx: (nextDist: number) => {
      distancePx = Math.max(40, nextDist);
    },
    startDrag: (coordPx: number, pointerId: number | null = null) => {
      if (destroyed) return;
      cancelRunningAnimation();
      dragStartedOpen = progress >= 0.5;
      dragStartProgress = clampUnit(progress);
      dragStartCoordPx = coordPx;
      lastCoordPx = coordPx;
      lastTimeMs = nowFn();
      velocityPxMs = 0;
      draggingPointerId = pointerId;
      state = 'dragging';
      emitSnapshot();
    },
    moveDrag: (coordPx: number) => {
      if (destroyed || state !== 'dragging') return;
      const now = nowFn();
      const dt = Math.max(1, now - lastTimeMs);
      velocityPxMs = (coordPx - lastCoordPx) / dt;
      lastCoordPx = coordPx;
      lastTimeMs = now;

      const deltaPx = coordPx - dragStartCoordPx;
      const deltaProgress = (deltaPx * openSign) / distancePx;
      // Strictly clamped to [0, 1] when edgeAnchored
      progress = clampUnit(dragStartProgress + deltaProgress);
      config.onRenderFrame?.(progress, 'dragging');
      config.onStateChange?.({
        state: 'dragging',
        progress,
        isOpen: progress >= 0.5,
      });
    },
    endDrag: (finalCoordPx?: number) => {
      if (destroyed || state !== 'dragging') return;
      if (typeof finalCoordPx === 'number') {
        const deltaPx = finalCoordPx - dragStartCoordPx;
        progress = clampUnit(dragStartProgress + (deltaPx * openSign) / distancePx);
      }
      draggingPointerId = null;
      const pauseElapsed = Math.max(0, nowFn() - lastTimeMs);
      const velTowardOpen = pauseElapsed > 80 ? 0 : velocityPxMs * openSign;

      let shouldOpen: boolean;
      if (Math.abs(velTowardOpen) > GESTURE_VELOCITY_THRESHOLD_PX_MS) {
        shouldOpen = velTowardOpen > 0;
      } else if (!dragStartedOpen) {
        shouldOpen = progress > distanceThreshold;
      } else {
        const closedFraction = 1 - progress;
        shouldOpen = closedFraction <= distanceThreshold;
      }

      animateTo(shouldOpen, true);
    },
    cancelDrag: () => {
      if (state !== 'dragging') return;
      draggingPointerId = null;
      animateTo(dragStartedOpen, false);
    },
    destroy: () => {
      destroyed = true;
      cancelRunningAnimation();
      draggingPointerId = null;
      void draggingPointerId;
    },
  };
}

/**
 * Helper binding Pointer Capture safely (gracefully no-oping in environments without setPointerCapture).
 */
export function tryCapturePointer(
  target: Element | null | undefined,
  pointerId: number
): void {
  if (!target || typeof (target as HTMLElement).setPointerCapture !== 'function') {
    return;
  }
  try {
    (target as HTMLElement).setPointerCapture(pointerId);
  } catch {
    // Synthetic or already-released pointer IDs can throw; safe to ignore
  }
}

export function tryReleasePointer(
  target: Element | null | undefined,
  pointerId: number
): void {
  if (!target || typeof (target as HTMLElement).releasePointerCapture !== 'function') {
    return;
  }
  try {
    if (
      typeof (target as HTMLElement).hasPointerCapture !== 'function' ||
      (target as HTMLElement).hasPointerCapture(pointerId)
    ) {
      (target as HTMLElement).releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore
  }
}

/* ============================================================================
   CALM LIST CHOREOGRAPHY & SYNCHRONOUS IMAGE CACHE
   ============================================================================ */

export function getFirstRenderStaggerDelayMs(
  index: number,
  hasRenderedInitially: boolean
): number {
  if (hasRenderedInitially) return 0;
  if (index < 0 || index >= FIRST_RENDER_STAGGER_MAX_ITEMS) return 0;
  if (resolveMotionProfile() !== 'full') return 0;
  return index * FIRST_RENDER_STAGGER_STEP_MS;
}

export function getStaggerItemStyle(
  index: number,
  hasRenderedInitially: boolean
): React.CSSProperties | undefined {
  const delay = getFirstRenderStaggerDelayMs(index, hasRenderedInitially);
  if (delay <= 0) return undefined;
  return { '--jl-stagger-delay': `${delay}ms` } as React.CSSProperties;
}

const MAX_IMAGE_CACHE_ENTRIES = 300;
const decodedImageSrcCache = new Set<string>();

function addDecodedImageCached(src: string): void {
  if (decodedImageSrcCache.has(src)) {
    // Refresh recency
    decodedImageSrcCache.delete(src);
    decodedImageSrcCache.add(src);
    return;
  }
  if (decodedImageSrcCache.size >= MAX_IMAGE_CACHE_ENTRIES) {
    const oldest = decodedImageSrcCache.values().next().value;
    if (oldest !== undefined) decodedImageSrcCache.delete(oldest);
  }
  decodedImageSrcCache.add(src);
}

export function markImageCached(src?: string | null): void {
  if (!src) return;
  addDecodedImageCached(src);
}

/**
 * Checks image cache synchronously during render so cached images never flash for 1 frame.
 */
export function isImageCachedSync(src?: string | null): boolean {
  if (!src) return false;
  if (decodedImageSrcCache.has(src)) return true;
  if (src.startsWith('data:')) {
    addDecodedImageCached(src);
    return true;
  }
  return false;
}

export function preloadImageEagerSync(src?: string | null): boolean {
  if (!src) return false;
  if (isImageCachedSync(src)) return true;
  if (typeof Image === 'undefined') return false;
  try {
    const img = new Image();
    img.loading = 'eager';
    img.decoding = 'async';
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      addDecodedImageCached(src);
      return true;
    }
    img.addEventListener(
      'load',
      () => {
        addDecodedImageCached(src);
      },
      { once: true }
    );
  } catch {
    // Ignore in constrained test environments
  }
  return false;
}

export function clearImageCacheForTests(): void {
  decodedImageSrcCache.clear();
}
