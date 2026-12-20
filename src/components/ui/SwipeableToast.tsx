import React, { useEffect, useRef } from 'react';
import {
  MOTION_DURATIONS,
  animateCompositor,
  cancelCompositorChannel,
  createGestureSheetController,
  tryCapturePointer,
  tryReleasePointer,
  type GestureSheetController,
} from '../../utils/motion';

interface SwipeableToastProps {
  visible?: boolean;
  onDismiss: () => void;
  children?: React.ReactNode;
  message?: string;
  className?: string;
  role?: 'status' | 'alert';
}

/**
 * Floating toast with 240ms open / 200ms close & 1:1 horizontal swipe-to-dismiss
 * driven through the unified GestureSheetController + Pointer Capture.
 */
export const SwipeableToast: React.FC<SwipeableToastProps> = ({
  visible = true,
  onDismiss,
  children,
  message,
  className = '',
  role = 'status',
}) => {
  const toastRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<GestureSheetController | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    hasCaptured: boolean;
  }>({ active: false, pointerId: null, startX: 0, hasCaptured: false });

  useEffect(() => {
    if (!visible) {
      controllerRef.current?.destroy();
      controllerRef.current = null;
      return;
    }

    const el = toastRef.current;
    if (!el) return;

    const controller = createGestureSheetController({
      initialOpen: false,
      distancePx: 140,
      openSign: -1, // swiping right (+dx) dismisses toward 0
      openDurationMs: MOTION_DURATIONS.toastOpen,
      closeDurationMs: MOTION_DURATIONS.toastClose,
      edgeAnchored: false,
      onRenderFrame: (progress) => {
        const dx = (1 - progress) * 140;
        el.style.transform = `translate3d(${dx}px, 0, 0)`;
        el.style.opacity = String(progress);
      },
      onCommitOpenChange: (nextOpen) => {
        if (!nextOpen) {
          onDismissRef.current();
        }
      },
      runAnimation: (fromP, toP, durationMs, easing, onDone) => {
        const fromX = (1 - fromP) * 140;
        const toX = (1 - toP) * 140;
        const anim = animateCompositor(
          el,
          [
            { transform: `translate3d(${fromX}px, 0, 0)`, opacity: fromP },
            { transform: `translate3d(${toX}px, 0, 0)`, opacity: toP },
          ],
          {
            channel: 'toast',
            duration: durationMs,
            easing,
            floating: true,
          }
        );
        let cancelled = false;
        void anim.finished.then(() => {
          if (!cancelled) onDone();
        });
        return () => {
          cancelled = true;
          anim.cancel();
        };
      },
    });

    controllerRef.current = controller;
    controller.open();

    return () => {
      cancelCompositorChannel(el, 'toast');
      controller.destroy();
      controllerRef.current = null;
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      ref={toastRef}
      role={role}
      aria-live="polite"
      data-swipeable-toast="true"
      onPointerDown={(e) => {
        const ctrl = controllerRef.current;
        if (!ctrl || e.button > 0) return;
        dragRef.current = {
          active: true,
          pointerId: e.pointerId,
          startX: e.clientX,
          hasCaptured: false,
        };
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        const ctrl = controllerRef.current;
        if (!d.active || d.pointerId !== e.pointerId || !ctrl) return;
        const dx = e.clientX - d.startX;
        if (!d.hasCaptured) {
          if (Math.abs(dx) < 6) return;
          d.hasCaptured = true;
          tryCapturePointer(toastRef.current, e.pointerId);
          ctrl.startDrag(d.startX, e.pointerId);
        }
        ctrl.moveDrag(d.startX + Math.abs(dx));
      }}
      onPointerUp={(e) => {
        const d = dragRef.current;
        const ctrl = controllerRef.current;
        if (!d.active || d.pointerId !== e.pointerId) return;
        const captured = d.hasCaptured;
        d.active = false;
        d.pointerId = null;
        d.hasCaptured = false;
        tryReleasePointer(toastRef.current, e.pointerId);
        if (captured && ctrl) {
          const dx = Math.abs(e.clientX - d.startX);
          ctrl.endDrag(d.startX + dx);
        }
      }}
      onPointerCancel={(e) => {
        const d = dragRef.current;
        const ctrl = controllerRef.current;
        if (!d.active || d.pointerId !== e.pointerId) return;
        const captured = d.hasCaptured;
        d.active = false;
        d.pointerId = null;
        d.hasCaptured = false;
        tryReleasePointer(toastRef.current, e.pointerId);
        if (captured && ctrl) {
          ctrl.cancelDrag();
        }
      }}
      onClick={() => controllerRef.current?.close()}
      className={`touch-pan-y select-none cursor-pointer ${className}`}
    >
      {children ?? message}
    </div>
  );
};
