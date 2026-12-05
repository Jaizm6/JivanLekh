import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipHintProps {
  label: string;
  description?: string;
  shortcut?: string;
  children: React.ReactElement<Record<string, unknown>>;
  side?: 'top' | 'bottom';
  disabled?: boolean;
}

/**
 * Compact Material 3 Expressive Portal Tooltip
 * - Desktop: shows on mouse hover after a crisp 140ms delay
 * - Mobile / Touch / Stylus: shows on press-and-hold (~360ms) and blocks the
 *   accidental click on release so users can inspect any icon safely.
 * - Rendered via Portal to document.body so it never clips inside overflow-x-auto toolbars.
 */
export function TooltipHint({
  label,
  description,
  shortcut,
  children,
  side = 'bottom',
  disabled = false,
}: TooltipHintProps) {
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    placement: 'top' | 'bottom';
  } | null>(null);

  const anchorRef = useRef<HTMLElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const lastTouchTimeRef = useRef(0);

  const clearTimers = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const dismissOnOutsidePointer = (e: PointerEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        clearTimers();
        setVisible(false);
      }
    };
    const dismissOnScroll = () => {
      clearTimers();
      setVisible(false);
    };
    window.addEventListener('pointerdown', dismissOnOutsidePointer, true);
    window.addEventListener('scroll', dismissOnScroll, true);
    return () => {
      window.removeEventListener('pointerdown', dismissOnOutsidePointer, true);
      window.removeEventListener('scroll', dismissOnScroll, true);
    };
  }, [visible]);

  const computePosition = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.min(Math.max(44, centerX), vw - 44);

    let placement: 'top' | 'bottom' = side;
    if (side === 'bottom' && rect.bottom + 32 > vh) {
      placement = 'top';
    } else if (side === 'top' && rect.top - 32 < 6) {
      placement = 'bottom';
    }

    const top = placement === 'bottom' ? rect.bottom + 5 : rect.top - 5;
    setCoords({ top, left: clampedLeft, placement });
  };

  const showFromElement = (el: HTMLElement, autoHideMs?: number) => {
    if (disabled) return;
    computePosition(el);
    setVisible(true);
    if (autoHideMs) {
      if (autoHideTimerRef.current !== null) {
        window.clearTimeout(autoHideTimerRef.current);
      }
      autoHideTimerRef.current = window.setTimeout(() => {
        setVisible(false);
      }, autoHideMs);
    }
  };

  const hide = () => {
    clearTimers();
    setVisible(false);
  };

  return (
    <>
      <span
        ref={(node) => {
          anchorRef.current = node;
        }}
        onPointerEnter={(e) => {
          if (disabled) return;
          // Ignore touch/pen or synthesized mouse events immediately following a touch tap
          if (
            e.pointerType !== 'mouse' ||
            Date.now() - lastTouchTimeRef.current < 800
          ) {
            return;
          }
          const el = e.currentTarget;
          if (hoverTimerRef.current !== null) {
            window.clearTimeout(hoverTimerRef.current);
          }
          hoverTimerRef.current = window.setTimeout(() => {
            showFromElement(el);
          }, 300);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') {
            hide();
          }
        }}
        onPointerDown={(e) => {
          if (disabled) return;
          if (e.pointerType === 'mouse') {
            // Clicking with mouse closes any open hover tooltip immediately
            hide();
            return;
          }
          lastTouchTimeRef.current = Date.now();
          longPressTriggeredRef.current = false;
          hide();
          const el = e.currentTarget;
          holdTimerRef.current = window.setTimeout(() => {
            longPressTriggeredRef.current = true;
            try {
              if ('vibrate' in navigator) {
                navigator.vibrate(10);
              }
            } catch {
              // ignore vibration errors
            }
            showFromElement(el);
          }, 420);
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== 'mouse') {
            lastTouchTimeRef.current = Date.now();
          }
          if (holdTimerRef.current !== null) {
            window.clearTimeout(holdTimerRef.current);
            holdTimerRef.current = null;
          }
          if (longPressTriggeredRef.current) {
            // Hide shortly after releasing a press-and-hold
            if (autoHideTimerRef.current !== null) {
              window.clearTimeout(autoHideTimerRef.current);
            }
            autoHideTimerRef.current = window.setTimeout(() => {
              setVisible(false);
            }, 450);
          } else {
            hide();
          }
        }}
        onPointerCancel={() => {
          lastTouchTimeRef.current = Date.now();
          hide();
        }}
        onContextMenu={(e) => {
          if (longPressTriggeredRef.current) {
            e.preventDefault();
          }
        }}
        onClickCapture={(e) => {
          if (longPressTriggeredRef.current) {
            e.preventDefault();
            e.stopPropagation();
            longPressTriggeredRef.current = false;
            return;
          }
          // Normal click/tap should never leave a tooltip open
          hide();
        }}
        className="inline-flex items-center justify-center shrink-0"
      >
        {children}
      </span>

      {visible &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              transform:
                coords.placement === 'bottom'
                  ? 'translate(-50%, 0)'
                  : 'translate(-50%, -100%)',
            }}
            className="fixed z-[9999] pointer-events-none inline-flex items-center gap-1.5 px-[7px] py-[3.5px] rounded-[5px] bg-slate-900/92 dark:bg-slate-800/95 text-white text-[11px] font-medium leading-none whitespace-nowrap shadow-md select-none"
          >
            <span>{label}</span>
            {shortcut && (
              <span className="text-[10px] text-slate-300/90 font-normal">
                {shortcut}
              </span>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
