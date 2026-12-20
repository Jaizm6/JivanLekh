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

interface UseDrawerSwipeOptions {
  isOpen: boolean;
  setIsOpen: (next: boolean) => void;
  disabled?: boolean;
}

interface DragSession {
  active: boolean;
  pointerId: number | null;
  targetEl: Element | null;
  startOpen: boolean;
  startX: number;
  startY: number;
  drawerWidth: number;
  axis: 'none' | 'x' | 'y';
}

function hasHorizontalScrollableAncestor(target: EventTarget | null, dirX: number): boolean {
  let el: Element | null = target instanceof Element ? target : null;
  while (el && el !== document.body) {
    if (el.hasAttribute('data-drawer-sidebar') || el.hasAttribute('data-drawer-edge-sensor')) {
      return false;
    }
    const style = window.getComputedStyle(el);
    const overflowX = style.overflowX;
    if ((overflowX === 'auto' || overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 4) {
      if (dirX > 0 && el.scrollLeft > 2) return true;
      if (dirX < 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 2) return true;
    }
    el = el.parentElement;
  }
  return false;
}

function isOptedOutTarget(target: EventTarget | null, isOpen: boolean): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('[data-drawer-edge-sensor="true"]')) return false;
  if (target.closest('[data-no-drawer-swipe="true"]')) return true;
  if (!isOpen && target.closest('[role="dialog"], [aria-modal="true"]')) return true;
  if (
    !isOpen &&
    target.closest(
      '[data-block-gutter="true"], [data-block-drag-handle="true"], [data-slash-menu="true"], [data-block-menu-root="true"], [data-selection-bar="true"], button'
    )
  ) {
    return true;
  }
  if (target.closest('input, textarea, select, [contenteditable="true"]')) return true;
  return false;
}

/**
 * Unified 60fps GPU-composited Left Drawer controller.
 * - Drives BOTH button open/close AND 1:1 Pointer Capture swipe open/close through the same GestureSheetController state machine ('closed' | 'dragging' | 'opening' | 'open' | 'closing')
 * - Clamps strictly to [0, 1] with critically damped edge settling (260ms open / 225ms close; NO overshoot past the screen edge)
 * - Dismisses/opens by velocity (> 0.5 px/ms) or distance (> 38%), interruptible mid-flight
 * - Ctrl+B / Cmd+B keyboard toggle and Escape to close
 */
export function useDrawerSwipe({ isOpen, setIsOpen, disabled = false }: UseDrawerSwipeOptions) {
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;

  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const setIsOpenRef = useRef(setIsOpen);
  setIsOpenRef.current = setIsOpen;

  const controllerRef = useRef<GestureSheetController | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  // Keyboard shortcuts: Ctrl+B / Cmd+B toggle, Escape close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (disabledRef.current) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        const active = document.activeElement as HTMLElement | null;
        const isTyping = Boolean(
          active &&
            (active.tagName === 'INPUT' ||
              active.tagName === 'TEXTAREA' ||
              active.isContentEditable)
        );
        if (isTyping) return;
        e.preventDefault();
        if (controllerRef.current) {
          controllerRef.current.toggle();
        } else {
          setIsOpenRef.current(!isOpenRef.current);
        }
      } else if (e.key === 'Escape' && isOpenRef.current) {
        if (controllerRef.current) {
          controllerRef.current.close();
        } else {
          setIsOpenRef.current(false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Sync external button-triggered isOpen prop changes through the SAME state machine
  useEffect(() => {
    controllerRef.current?.syncExternalOpen(isOpen);
  }, [isOpen]);

  useEffect(() => {
    const getElements = () => {
      const sidebar = document.querySelector<HTMLElement>('[data-drawer-sidebar="true"]');
      const backdrop = document.querySelector<HTMLElement>('[data-drawer-backdrop="true"]');
      return { sidebar, backdrop };
    };

    const getWidth = () => {
      const { sidebar } = getElements();
      return Math.max(240, sidebar?.getBoundingClientRect().width || 296);
    };

    const renderFrame = (progress: number) => {
      const { sidebar, backdrop } = getElements();
      const width = getWidth();
      const clamped = Math.max(0, Math.min(1, progress));
      const translateX = (clamped - 1) * width;

      if (sidebar) {
        sidebar.style.transition = 'none';
        sidebar.style.transform = `translate3d(${translateX}px, 0, 0)`;
        sidebar.style.pointerEvents = clamped > 0.02 ? 'auto' : 'none';
      }
      if (backdrop) {
        backdrop.style.transition = 'none';
        backdrop.style.visibility = clamped > 0.005 ? 'visible' : 'hidden';
        backdrop.style.opacity = String(clamped);
        backdrop.style.pointerEvents = clamped > 0.05 ? 'auto' : 'none';
      }
    };

    const clearInlineStyles = () => {
      document.body.style.userSelect = '';
      const { sidebar, backdrop } = getElements();
      if (sidebar) {
        sidebar.style.transition = '';
        sidebar.style.transform = '';
        sidebar.style.pointerEvents = '';
      }
      if (backdrop) {
        backdrop.style.transition = '';
        backdrop.style.opacity = '';
        backdrop.style.visibility = '';
        backdrop.style.pointerEvents = '';
      }
    };

    const controller = createGestureSheetController({
      initialOpen: isOpenRef.current,
      distancePx: getWidth(),
      openSign: 1,
      openDurationMs: MOTION_DURATIONS.drawerOpen,
      closeDurationMs: MOTION_DURATIONS.drawerClose,
      edgeAnchored: true,
      onRenderFrame: (progress, state) => {
        if (state === 'dragging') {
          renderFrame(progress);
        } else if (state === 'open' || state === 'closed') {
          clearInlineStyles();
        }
      },
      onCommitOpenChange: (nextOpen) => {
        if (nextOpen !== isOpenRef.current) {
          setIsOpenRef.current(nextOpen);
        }
      },
      runAnimation: (fromProgress, toProgress, durationMs, easing, onDone) => {
        const { sidebar, backdrop } = getElements();
        const width = getWidth();
        const fromX = (fromProgress - 1) * width;
        const toX = toProgress >= 0.5 ? 0 : -width;

        if (!sidebar) {
          onDone();
          return () => {};
        }

        sidebar.style.transition = 'none';
        if (backdrop) {
          backdrop.style.transition = 'none';
          backdrop.style.visibility = 'visible';
        }

        const sidebarHandle = animateCompositor(
          sidebar,
          [
            { transform: `translate3d(${fromX}px, 0, 0)` },
            { transform: `translate3d(${toX}px, 0, 0)` },
          ],
          {
            channel: 'drawer-slide',
            duration: durationMs,
            easing,
            floating: false,
          }
        );

        const backdropHandle = animateCompositor(
          backdrop,
          [{ opacity: fromProgress }, { opacity: toProgress }],
          {
            channel: 'drawer-backdrop',
            duration: durationMs,
            easing,
            floating: false,
          }
        );

        let cancelled = false;
        void sidebarHandle.finished.then(() => {
          if (!cancelled) {
            onDone();
          }
        });

        return () => {
          cancelled = true;
          sidebarHandle.cancel();
          backdropHandle.cancel();
        };
      },
    });

    controllerRef.current = controller;

    const drag: DragSession = {
      active: false,
      pointerId: null,
      targetEl: null,
      startOpen: false,
      startX: 0,
      startY: 0,
      drawerWidth: 296,
      axis: 'none',
    };

    const cleanupSession = () => {
      if (drag.pointerId !== null && drag.targetEl) {
        tryReleasePointer(drag.targetEl, drag.pointerId);
      }
      drag.active = false;
      drag.pointerId = null;
      drag.targetEl = null;
      drag.axis = 'none';
      document.body.style.userSelect = '';
    };

    const onPointerDown = (e: PointerEvent) => {
      if (disabledRef.current) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const { sidebar } = getElements();
      if (!sidebar) return;

      const snap = controller.getSnapshot();
      const currentlyOpen = snap.isOpen;
      if (isOptedOutTarget(e.target, currentlyOpen)) return;

      const elTarget = e.target instanceof Element ? e.target : null;
      const onEdgeSensor = Boolean(elTarget?.closest('[data-drawer-edge-sensor="true"]'));
      const onSidebarOrBackdrop = Boolean(
        elTarget?.closest('[data-drawer-sidebar="true"], [data-drawer-backdrop="true"]')
      );

      if (!currentlyOpen && snap.state === 'closed') {
        const insideEditor = Boolean(elTarget?.closest('[data-block-editor="true"]'));
        const touchThumbZone = insideEditor
          ? 20
          : Math.max(96, Math.min(132, Math.round(window.innerWidth * 0.3)));
        const mouseEdgeZone = insideEditor ? 20 : 96;
        const allowedZone = e.pointerType === 'mouse' ? mouseEdgeZone : touchThumbZone;
        if (!onEdgeSensor && e.clientX > allowedZone) {
          return;
        }
      } else if (!onSidebarOrBackdrop) {
        return;
      }

      const drawerWidth = getWidth();
      controller.setDistancePx(drawerWidth);

      drag.active = true;
      drag.pointerId = e.pointerId;
      drag.targetEl = elTarget;
      drag.startOpen = currentlyOpen;
      drag.startX = e.clientX;
      drag.startY = e.clientY;
      drag.drawerWidth = drawerWidth;
      drag.axis = 'none';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!drag.active || drag.pointerId !== e.pointerId) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      if (drag.axis === 'none') {
        if (absDx < 8 && absDy < 8) return;
        if (absDy > absDx * 0.9) {
          cleanupSession();
          return;
        }
        if (!drag.startOpen && dx <= 0) {
          cleanupSession();
          return;
        }
        if (drag.startOpen && dx >= 0) {
          cleanupSession();
          return;
        }
        if (hasHorizontalScrollableAncestor(e.target, dx)) {
          cleanupSession();
          return;
        }

        drag.axis = 'x';
        tryCapturePointer(drag.targetEl, e.pointerId);
        if (e.pointerType === 'mouse') {
          document.body.style.userSelect = 'none';
          try {
            window.getSelection()?.removeAllRanges();
          } catch {
            // ignore
          }
        }
        controller.startDrag(drag.startX, e.pointerId);
      }

      if (drag.axis === 'x') {
        if (e.cancelable) e.preventDefault();
        controller.moveDrag(e.clientX);
      }
    };

    const onPointerUpOrCancel = (e: PointerEvent, cancelled: boolean) => {
      if (!drag.active || drag.pointerId !== e.pointerId) return;
      const wasHorizontal = drag.axis === 'x';
      cleanupSession();
      if (wasHorizontal) {
        suppressClickUntilRef.current = performance.now() + 240;
        if (cancelled) {
          controller.cancelDrag();
        } else {
          controller.endDrag(e.clientX);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => onPointerUpOrCancel(e, false);
    const onPointerCancel = (e: PointerEvent) => onPointerUpOrCancel(e, true);

    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < suppressClickUntilRef.current) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onBlurOrHidden = () => {
      if (drag.active) {
        const wasHorizontal = drag.axis === 'x';
        cleanupSession();
        if (wasHorizontal) controller.cancelDrag();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) onBlurOrHidden();
    };

    window.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('pointermove', onPointerMove, { capture: true, passive: false });
    window.addEventListener('pointerup', onPointerUp, { capture: true });
    window.addEventListener('pointercancel', onPointerCancel, { capture: true });
    window.addEventListener('click', onClickCapture, { capture: true });
    window.addEventListener('blur', onBlurOrHidden);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cleanupSession();
      const { sidebar, backdrop } = getElements();
      cancelCompositorChannel(sidebar, 'drawer-slide');
      cancelCompositorChannel(backdrop, 'drawer-backdrop');
      controller.destroy();
      controllerRef.current = null;
      clearInlineStyles();
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('pointermove', onPointerMove, { capture: true });
      window.removeEventListener('pointerup', onPointerUp, { capture: true });
      window.removeEventListener('pointercancel', onPointerCancel, { capture: true });
      window.removeEventListener('click', onClickCapture, { capture: true });
      window.removeEventListener('blur', onBlurOrHidden);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);
}
