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

interface SwipeableSheetProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  backdropClassName?: string;
  sheetClassName?: string;
  zIndexClass?: string;
  alignClass?: string;
  role?: 'dialog' | 'alertdialog';
  ariaLabel?: string;
  ariaLabelledBy?: string;
}

/**
 * Unified 1:1 gesture-driven bottom sheet / modal container.
 * - Drives both button open/close and swipe-down dismiss through the SAME GestureSheetController state machine
 * - Tracks finger 1:1 via Pointer Capture (translate3d(0, y, 0))
 * - Dismisses on velocity > 0.5 px/ms or distance > 38%, clamped strictly to [0, 1] (no overshoot past edge)
 * - Uses opacity-only backdrop (zero backdrop-blur)
 */
export const SwipeableSheet: React.FC<SwipeableSheetProps> = ({
  open,
  onClose,
  children,
  backdropClassName = 'bg-slate-950/55',
  sheetClassName = 'w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[90vh] flex flex-col',
  zIndexClass = 'z-50',
  alignClass = 'flex items-end sm:items-center justify-center p-0 sm:p-4',
  role = 'dialog',
  ariaLabel,
  ariaLabelledBy,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<GestureSheetController | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const dragTrackingRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startY: number;
    hasCaptured: boolean;
  }>({ active: false, pointerId: null, startY: 0, hasCaptured: false });

  useEffect(() => {
    if (!open) {
      controllerRef.current?.destroy();
      controllerRef.current = null;
      return;
    }

    const sheetEl = sheetRef.current;
    const backdropEl = backdropRef.current;
    if (!sheetEl) return;

    const getHeight = () => Math.max(200, sheetEl.getBoundingClientRect().height || 360);

    const controller = createGestureSheetController({
      initialOpen: false,
      distancePx: getHeight(),
      openSign: -1, // moving down (+dy) decreases progress toward 0
      openDurationMs: MOTION_DURATIONS.sheetOpen,
      closeDurationMs: MOTION_DURATIONS.sheetClose,
      edgeAnchored: true,
      onRenderFrame: (progress) => {
        const h = getHeight();
        const translateY = Math.max(0, (1 - progress) * h);
        sheetEl.style.transform = `translate3d(0, ${translateY}px, 0)`;
        if (backdropEl) {
          backdropEl.style.opacity = String(progress);
        }
      },
      onCommitOpenChange: (nextOpen) => {
        if (!nextOpen) {
          onCloseRef.current();
        }
      },
      runAnimation: (fromP, toP, durationMs, easing, onDone) => {
        const h = getHeight();
        const fromY = Math.max(0, (1 - fromP) * h);
        const toY = Math.max(0, (1 - toP) * h);
        let sampledProgress = fromP;

        const sheetAnim = animateCompositor(
          sheetEl,
          [
            { transform: `translate3d(0, ${fromY}px, 0)`, opacity: fromP < 0.05 ? 0 : 1 },
            { transform: `translate3d(0, ${toY}px, 0)`, opacity: toP < 0.05 ? 0 : 1 },
          ],
          {
            channel: 'sheet-slide',
            duration: durationMs,
            easing,
            floating: false,
          }
        );

        const backdropAnim = animateCompositor(
          backdropEl,
          [{ opacity: fromP }, { opacity: toP }],
          {
            channel: 'sheet-backdrop',
            duration: durationMs,
            easing,
            floating: false,
          }
        );

        let cancelled = false;
        void sheetAnim.finished.then(() => {
          sampledProgress = toP;
          if (!cancelled) onDone();
        });

        return () => {
          cancelled = true;
          const p = sheetAnim.getCurrentProgress?.();
          if (typeof p === 'number') {
            sampledProgress = fromP + (toP - fromP) * p;
          }
          void sampledProgress;
          sheetAnim.cancel();
          backdropAnim.cancel();
        };
      },
    });

    controllerRef.current = controller;
    controller.open();

    return () => {
      cancelCompositorChannel(sheetEl, 'sheet-slide');
      cancelCompositorChannel(backdropEl, 'sheet-backdrop');
      controller.destroy();
      controllerRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  const isInteractiveTarget = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('input, textarea, select, button, a, label, [data-no-sheet-swipe="true"]'));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const controller = controllerRef.current;
    const sheetEl = sheetRef.current;
    if (!controller || !sheetEl || e.button > 0) return;

    const targetEl = e.target instanceof Element ? e.target : null;
    const onHandle = Boolean(targetEl?.closest('[data-sheet-drag-handle="true"]'));

    if (!onHandle) {
      if (isInteractiveTarget(e.target)) return;
      if (sheetEl.scrollTop > 2) return;
      const scrollable = targetEl?.closest('.overflow-y-auto, [style*="overflow"]') as HTMLElement | null;
      if (scrollable && scrollable.scrollTop > 2) return;
    }

    controller.setDistancePx(Math.max(200, sheetEl.getBoundingClientRect().height || 360));
    dragTrackingRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      hasCaptured: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const tracking = dragTrackingRef.current;
    const controller = controllerRef.current;
    if (!tracking.active || tracking.pointerId !== e.pointerId || !controller) return;

    const dy = e.clientY - tracking.startY;
    if (!tracking.hasCaptured) {
      if (dy < 8) {
        if (dy < -12) {
          tracking.active = false;
        }
        return;
      }
      tracking.hasCaptured = true;
      tryCapturePointer(sheetRef.current, e.pointerId);
      controller.startDrag(tracking.startY, e.pointerId);
    }

    controller.moveDrag(e.clientY);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const tracking = dragTrackingRef.current;
    const controller = controllerRef.current;
    if (!tracking.active || tracking.pointerId !== e.pointerId) return;

    const hadCaptured = tracking.hasCaptured;
    tracking.active = false;
    tracking.pointerId = null;
    tracking.hasCaptured = false;
    tryReleasePointer(sheetRef.current, e.pointerId);

    if (hadCaptured && controller) {
      if (cancelled) {
        controller.cancelDrag();
      } else {
        controller.endDrag(e.clientY);
      }
    }
  };

  return (
    <div
      className={`fixed inset-0 pt-[var(--jl-safe-top)] pl-[var(--jl-safe-left)] pr-[var(--jl-safe-right)] ${zIndexClass} ${alignClass}`}
      data-swipeable-sheet-root="true"
    >
      <div
        ref={backdropRef}
        className={`absolute inset-0 ${backdropClassName}`}
        onClick={() => {
          if (controllerRef.current) {
            controllerRef.current.close();
          } else {
            onClose();
          }
        }}
      />
      <div
        ref={sheetRef}
        role={role}
        aria-modal={role ? 'true' : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
        className={`relative z-10 touch-pan-y pb-[var(--jl-safe-bottom)] ${sheetClassName}`}
      >
        <div
          data-sheet-drag-handle="true"
          className="w-10 h-1 rounded-full bg-slate-300 dark:bg-zinc-700 mx-auto mt-2.5 mb-0.5 sm:hidden shrink-0 cursor-grab active:cursor-grabbing"
          aria-hidden="true"
        />
        {children}
      </div>
    </div>
  );
};
