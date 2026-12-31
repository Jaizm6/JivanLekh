import { useEffect, useRef } from 'react';
import {
  MOTION_DURATIONS,
  animateCompositor,
  cancelCompositorChannel,
  createGestureSheetController,
  tryCapturePointer,
  tryReleasePointer,
  type GestureSheetController,
} from '../utils/motion';

export const DRAWER_DISTANCE_THRESHOLD = 0.35;
export const DRAWER_DIRECTION_LOCK_PX = 10;
export const DRAWER_EDGE_ZONE_PX = 28;
export const DRAWER_THUMB_ZONE_RATIO = 0.3;
export const DRAWER_WIDE_BREAKPOINT_PX = 1024;

interface UseDrawerSwipeOptions {
  isOpen: boolean;
  setIsOpen: (next: boolean) => void;
  disabled?: boolean;
  allowThumbZone?: boolean;
  swipeDisabled?: boolean;
  disableBackButton?: boolean;
}

const EXCLUDED_CONTENT =
  '[data-no-drawer-swipe="true"],[data-row-swipe-tray="true"],input,textarea,select,[contenteditable="true"],[contenteditable=""],[role="slider"],table,thead,tbody,tr,td,th,[data-table-sheet="true"],pre,code,[data-code-block="true"],.cm-editor,.cm-scroller,canvas,svg[data-canvas="true"],[data-sketchpad="true"],[data-mindmap="true"],[data-excalidraw="true"],[data-topology="true"],[data-selection-handle="true"]';

const EXCLUDED_CLOSED =
  '[role="dialog"],[aria-modal="true"],[data-block-gutter="true"],[data-block-drag-handle="true"],[data-slash-menu="true"],[data-block-menu-root="true"],[data-selection-bar="true"]';

const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function isEditable(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  const ce = el.getAttribute('contenteditable');
  return (el as HTMLElement).isContentEditable || ce === '' || ce === 'true';
}

export function hasActiveTextSelection(): boolean {
  const sel = typeof window !== 'undefined' ? window.getSelection?.() : null;
  return Boolean(sel && !sel.isCollapsed && sel.toString().length > 0);
}

export function hasHorizontalScrollableAncestor(target: EventTarget | null): boolean {
  let el: Element | null = target instanceof Element ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.hasAttribute('data-drawer-sidebar') || el.hasAttribute('data-drawer-edge-sensor')) return false;
    const ox = window.getComputedStyle(el).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 1) return true;
    el = el.parentElement;
  }
  return false;
}

export function isDrawerGestureExcludedTarget(target: EventTarget | null, isOpen: boolean): boolean {
  if (!(target instanceof Element) || target.closest('[data-drawer-edge-sensor="true"]')) return false;
  if (target.closest(EXCLUDED_CONTENT)) return true;
  return !isOpen && (Boolean(target.closest(EXCLUDED_CLOSED)) || hasHorizontalScrollableAncestor(target) || isEditable(document.activeElement) || hasActiveTextSelection());
}

export interface BackButtonCapAppLike {
  addListener: (
    eventName: 'backButton',
    listenerFunc: () => void
  ) => Promise<{ remove: () => Promise<void> }> | { remove: () => Promise<void> | void };
}

export function attachDrawerBackButtonListener(
  isOpenRef: { current: boolean },
  closeDrawer: () => void,
  capAppOverride?: BackButtonCapAppLike
): () => void {
  let disposed = false;
  let removeFn: (() => void) | null = null;
  const bind = (app: BackButtonCapAppLike) => {
    const res = app.addListener('backButton', () => {
      if (!disposed && isOpenRef.current) closeDrawer();
    });
    const set = (h?: { remove?: () => Promise<void> | void }) => {
      if (disposed) void h?.remove?.();
      else if (h?.remove) removeFn = () => void h.remove?.();
    };
    if (res && typeof (res as Promise<unknown>).then === 'function') void (res as Promise<{ remove: () => Promise<void> }>).then(set);
    else set(res as { remove?: () => Promise<void> | void });
  };
  if (capAppOverride) bind(capAppOverride);
  else if (typeof window !== 'undefined' && (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) {
    void import('@capacitor/app').then(({ App }) => { if (!disposed) bind(App as unknown as BackButtonCapAppLike); }).catch(() => {});
  }
  return () => { disposed = true; removeFn?.(); removeFn = null; };
}

/** Unified 60fps GPU-composited Left Drawer controller (reuses GestureSheetController). */
export function useDrawerSwipe({
  isOpen,
  setIsOpen,
  disabled = false,
  allowThumbZone = true,
  swipeDisabled = false,
  disableBackButton = false,
}: UseDrawerSwipeOptions) {
  const isOpenRef = useRef(isOpen); isOpenRef.current = isOpen;
  const disabledRef = useRef(disabled); disabledRef.current = disabled;
  const allowThumbZoneRef = useRef(allowThumbZone); allowThumbZoneRef.current = allowThumbZone;
  const swipeDisabledRef = useRef(swipeDisabled); swipeDisabledRef.current = swipeDisabled;
  const disableBackButtonRef = useRef(disableBackButton); disableBackButtonRef.current = disableBackButton;
  const setIsOpenRef = useRef(setIsOpen); setIsOpenRef.current = setIsOpen;
  const controllerRef = useRef<GestureSheetController | null>(null);
  const suppressClickUntilRef = useRef(0);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(isOpen);

  useEffect(() => {
    const prev = wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (typeof document === 'undefined') return;
    const sidebar = document.querySelector<HTMLElement>('[data-drawer-sidebar="true"]');
    if (isOpen && !prev) {
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (active && !sidebar?.contains(active)) prevFocusRef.current = active;
      if (sidebar && !sidebar.contains(document.activeElement)) {
        (sidebar.querySelector<HTMLElement>(FOCUSABLE) ?? sidebar).focus?.({ preventScroll: true });
      }
    } else if (!isOpen && prev) {
      const restore = prevFocusRef.current;
      prevFocusRef.current = null;
      (restore?.isConnected ? restore : document.getElementById('btn-toggle-sidebar'))?.focus?.({ preventScroll: true });
    }
  }, [isOpen]);

  useEffect(() => {
    const close = () => controllerRef.current ? controllerRef.current.close() : setIsOpenRef.current(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabledRef.current) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        if (isEditable(document.activeElement)) return;
        e.preventDefault();
        if (controllerRef.current) controllerRef.current.toggle();
        else setIsOpenRef.current(!isOpenRef.current);
      } else if (e.key === 'Escape' && isOpenRef.current) close();
    };
    window.addEventListener('keydown', onKeyDown);
    const detachBack = disableBackButtonRef.current
      ? () => {}
      : attachDrawerBackButtonListener(isOpenRef, () => {
          if (!disabledRef.current && isOpenRef.current) close();
        });
    return () => { window.removeEventListener('keydown', onKeyDown); detachBack(); };
  }, []);

  useEffect(() => { controllerRef.current?.syncExternalOpen(isOpen); }, [isOpen]);

  useEffect(() => {
    const getEls = () => ({
      sidebar: document.querySelector<HTMLElement>('[data-drawer-sidebar="true"]'),
      backdrop: document.querySelector<HTMLElement>('[data-drawer-backdrop="true"]'),
    });
    const getW = () => Math.max(240, getEls().sidebar?.getBoundingClientRect().width || 296);

    const renderFrame = (progress: number) => {
      const { sidebar, backdrop } = getEls();
      const c = Math.max(0, Math.min(1, progress));
      if (sidebar) {
        sidebar.style.transition = 'none';
        sidebar.style.transform = `translate3d(${(c - 1) * getW()}px, 0, 0)`;
        sidebar.style.pointerEvents = c > 0.02 ? 'auto' : 'none';
      }
      if (backdrop) {
        backdrop.style.transition = 'none';
        backdrop.style.visibility = c > 0.005 ? 'visible' : 'hidden';
        backdrop.style.opacity = String(c);
        backdrop.style.pointerEvents = c > 0.05 ? 'auto' : 'none';
      }
    };

    const clearStyles = () => {
      document.body.style.userSelect = '';
      const { sidebar, backdrop } = getEls();
      if (sidebar) { sidebar.style.transition = ''; sidebar.style.transform = ''; sidebar.style.pointerEvents = ''; }
      if (backdrop) { backdrop.style.transition = ''; backdrop.style.opacity = ''; backdrop.style.visibility = ''; backdrop.style.pointerEvents = ''; }
    };

    const controller = createGestureSheetController({
      initialOpen: isOpenRef.current,
      distancePx: getW(),
      distanceThreshold: DRAWER_DISTANCE_THRESHOLD,
      openSign: 1,
      openDurationMs: MOTION_DURATIONS.drawerOpen,
      closeDurationMs: MOTION_DURATIONS.drawerClose,
      edgeAnchored: true,
      onRenderFrame: (p, s) => { if (s === 'dragging') renderFrame(p); else if (s === 'open' || s === 'closed') clearStyles(); },
      onCommitOpenChange: (next) => { if (next !== isOpenRef.current) setIsOpenRef.current(next); },
      runAnimation: (fromP, toP, duration, easing, onDone) => {
        const { sidebar, backdrop } = getEls();
        const w = getW();
        if (!sidebar) { onDone(); return () => {}; }
        sidebar.style.transition = 'none';
        if (backdrop) { backdrop.style.transition = 'none'; backdrop.style.visibility = 'visible'; }
        const sH = animateCompositor(sidebar, [{ transform: `translate3d(${(fromP - 1) * w}px, 0, 0)` }, { transform: `translate3d(${toP >= 0.5 ? 0 : -w}px, 0, 0)` }], { channel: 'drawer-slide', duration, easing, floating: false });
        const bH = animateCompositor(backdrop, [{ opacity: fromP }, { opacity: toP }], { channel: 'drawer-backdrop', duration, easing, floating: false });
        let cancelled = false;
        void sH.finished.then(() => { if (!cancelled) onDone(); });
        return () => { cancelled = true; sH.cancel(); bH.cancel(); };
      },
    });
    controllerRef.current = controller;

    const drag = { active: false, pointerId: null as number | null, targetEl: null as Element | null, startOpen: false, startX: 0, startY: 0, axis: 'none' as 'none' | 'x' | 'y' };
    const cleanup = () => {
      if (drag.pointerId !== null && drag.targetEl) tryReleasePointer(drag.targetEl, drag.pointerId);
      drag.active = false; drag.pointerId = null; drag.targetEl = null; drag.axis = 'none';
      document.body.style.userSelect = '';
    };

    const onDown = (e: PointerEvent) => {
      if (disabledRef.current || swipeDisabledRef.current || window.innerWidth >= DRAWER_WIDE_BREAKPOINT_PX) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const { sidebar } = getEls();
      if (!sidebar) return;
      const snap = controller.getSnapshot();
      if (isDrawerGestureExcludedTarget(e.target, snap.isOpen)) return;
      const el = e.target instanceof Element ? e.target : null;
      if (!snap.isOpen && snap.state === 'closed') {
        const zone = allowThumbZoneRef.current && !el?.closest('[data-block-editor="true"]')
          ? Math.max(DRAWER_EDGE_ZONE_PX, Math.round(window.innerWidth * DRAWER_THUMB_ZONE_RATIO))
          : DRAWER_EDGE_ZONE_PX;
        if (!el?.closest('[data-drawer-edge-sensor="true"]') && e.clientX > zone) return;
      } else if (!el?.closest('[data-drawer-sidebar="true"],[data-drawer-backdrop="true"]')) return;
      controller.setDistancePx(getW());
      drag.active = true; drag.pointerId = e.pointerId; drag.targetEl = el; drag.startOpen = snap.isOpen; drag.startX = e.clientX; drag.startY = e.clientY; drag.axis = 'none';
    };

    const onMove = (e: PointerEvent) => {
      if (!drag.active || drag.pointerId !== e.pointerId) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (drag.axis === 'none') {
        if (Math.abs(dx) < DRAWER_DIRECTION_LOCK_PX && Math.abs(dy) < DRAWER_DIRECTION_LOCK_PX) return;
        if (Math.abs(dy) >= Math.abs(dx) || (!drag.startOpen && dx <= 0) || (drag.startOpen && dx >= 0) || (!drag.startOpen && hasHorizontalScrollableAncestor(e.target))) {
          cleanup(); return;
        }
        drag.axis = 'x';
        tryCapturePointer(drag.targetEl, e.pointerId);
        if (e.pointerType === 'mouse') {
          document.body.style.userSelect = 'none';
          try { window.getSelection()?.removeAllRanges(); } catch { /* ignore */ }
        }
        controller.startDrag(drag.startX, e.pointerId);
      }
      if (drag.axis === 'x') { if (e.cancelable) e.preventDefault(); controller.moveDrag(e.clientX); }
    };

    const onEnd = (e: PointerEvent, cancelled: boolean) => {
      if (!drag.active || drag.pointerId !== e.pointerId) return;
      const wasX = drag.axis === 'x';
      cleanup();
      if (wasX) {
        suppressClickUntilRef.current = performance.now() + 240;
        if (cancelled) controller.cancelDrag(); else controller.endDrag(e.clientX);
      }
    };
    const onUp = (e: PointerEvent) => onEnd(e, false);
    const onCancel = (e: PointerEvent) => onEnd(e, true);
    const onClick = (e: MouseEvent) => { if (performance.now() < suppressClickUntilRef.current) { e.preventDefault(); e.stopPropagation(); } };
    const onBlur = () => { if (drag.active) { const wasX = drag.axis === 'x'; cleanup(); if (wasX) controller.cancelDrag(); } };
    const onVis = () => { if (document.hidden) onBlur(); };

    window.addEventListener('pointerdown', onDown, { capture: true });
    window.addEventListener('pointermove', onMove, { capture: true, passive: false });
    window.addEventListener('pointerup', onUp, { capture: true });
    window.addEventListener('pointercancel', onCancel, { capture: true });
    window.addEventListener('click', onClick, { capture: true });
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cleanup();
      const { sidebar, backdrop } = getEls();
      cancelCompositorChannel(sidebar, 'drawer-slide');
      cancelCompositorChannel(backdrop, 'drawer-backdrop');
      controller.destroy(); controllerRef.current = null; clearStyles();
      window.removeEventListener('pointerdown', onDown, { capture: true });
      window.removeEventListener('pointermove', onMove, { capture: true });
      window.removeEventListener('pointerup', onUp, { capture: true });
      window.removeEventListener('pointercancel', onCancel, { capture: true });
      window.removeEventListener('click', onClick, { capture: true });
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
}
