import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface FloatingPortalMenuProps {
  open: boolean;
  onClose: () => void;
  /** Element ref to anchor popover against when not in bottom-sheet or point mode. */
  anchorRef?: React.RefObject<HTMLElement | null>;
  /** Explicit viewport coordinates (clientX, clientY), e.g., right-click context menu. */
  point?: { x: number; y: number } | null;
  /** Preferred horizontal alignment relative to anchorRef. */
  align?: 'left' | 'right' | 'center';
  /** Preferred width in px (clamped cleanly to viewport width - 24px). */
  width?: number;
  /** When true on phones (< 640px), renders as a keyboard-aware bottom sheet. */
  mobileSheet?: boolean;
  /** Optional header label shown at top of mobile bottom sheet (and optional close btn). */
  title?: string;
  /** Optional className applied to the portaled surface container. */
  className?: string;
  /** Optional data-testid for automated testing. */
  testId?: string;
  children: React.ReactNode;
}

interface ViewportMetrics {
  top: number;
  left: number;
  width: number;
  height: number;
  innerHeight: number;
  innerWidth: number;
}

function readViewportMetrics(): ViewportMetrics {
  if (typeof window === 'undefined') {
    return { top: 0, left: 0, width: 1024, height: 768, innerHeight: 768, innerWidth: 1024 };
  }
  const vv = window.visualViewport;
  return {
    top: vv?.offsetTop ?? 0,
    left: vv?.offsetLeft ?? 0,
    width: vv?.width ?? window.innerWidth,
    height: vv?.height ?? window.innerHeight,
    innerHeight: window.innerHeight,
    innerWidth: window.innerWidth,
  };
}

/**
 * Shared portal popup/dropdown/sheet container.
 * - Renders into `document.body` so ancestor `overflow-hidden` or scrolling wrappers never clip it.
 * - Tracks `window.visualViewport` so popups & bottom sheets fit strictly in the space above the
 *   mobile virtual keyboard with internal scrolling and even padding.
 */
export function FloatingPortalMenu({
  open,
  onClose,
  anchorRef,
  point = null,
  align = 'right',
  width = 272,
  mobileSheet = false,
  title,
  className = '',
  testId,
  children,
}: FloatingPortalMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [metrics, setMetrics] = useState<ViewportMetrics>(() => readViewportMetrics());

  const updateMetrics = () => {
    setMetrics(readViewportMetrics());
  };

  useLayoutEffect(() => {
    if (!open) return;
    updateMetrics();
  }, [open, anchorRef, point?.x, point?.y]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => updateMetrics();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', onResize);
    vv?.addEventListener('scroll', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
      vv?.removeEventListener('resize', onResize);
      vv?.removeEventListener('scroll', onResize);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent | MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, onClose, anchorRef]);

  if (!open || typeof document === 'undefined') return null;

  const pad = 12;
  const isPhoneSheet = mobileSheet && metrics.width < 640 && !point;
  const usableWidth = Math.max(200, metrics.width - pad * 2);
  const resolvedWidth = isPhoneSheet ? usableWidth : Math.min(width, usableWidth);

  let style: React.CSSProperties;
  let placement: 'sheet' | 'above' | 'below' = 'below';

  if (isPhoneSheet) {
    placement = 'sheet';
    const keyboardBottomInset = Math.max(
      pad,
      Math.round(metrics.innerHeight - (metrics.top + metrics.height) + 8)
    );
    const maxSheetHeight = Math.max(180, Math.floor(metrics.height - pad * 2));
    style = {
      position: 'fixed',
      left: `${Math.round(metrics.left + pad)}px`,
      right: `${Math.round(Math.max(pad, metrics.innerWidth - (metrics.left + metrics.width) + pad))}px`,
      bottom: `${keyboardBottomInset}px`,
      maxHeight: `${maxSheetHeight}px`,
      zIndex: 240,
    };
  } else {
    const anchorRect = point
      ? {
          left: point.x,
          right: point.x,
          top: point.y,
          bottom: point.y,
          width: 0,
          height: 0,
        }
      : anchorRef?.current?.getBoundingClientRect() ?? {
          left: metrics.left + pad,
          right: metrics.left + pad,
          top: metrics.top + 60,
          bottom: metrics.top + 60,
          width: 0,
          height: 0,
        };

    const gap = 6;
    const spaceBelow = metrics.top + metrics.height - anchorRect.bottom - pad - gap;
    const spaceAbove = anchorRect.top - metrics.top - pad - gap;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    placement = openUp ? 'above' : 'below';

    const maxH = Math.max(
      140,
      Math.floor(openUp ? spaceAbove : spaceBelow)
    );

    let desiredLeft: number;
    if (point) {
      desiredLeft = point.x;
    } else if (align === 'left') {
      desiredLeft = anchorRect.left;
    } else if (align === 'center') {
      desiredLeft = anchorRect.left + anchorRect.width / 2 - resolvedWidth / 2;
    } else {
      desiredLeft = anchorRect.right - resolvedWidth;
    }

    const minLeft = metrics.left + pad;
    const maxLeft = Math.max(minLeft, metrics.left + metrics.width - pad - resolvedWidth);
    const clampedLeft = Math.round(Math.max(minLeft, Math.min(desiredLeft, maxLeft)));

    if (openUp) {
      const bottomDist = Math.round(metrics.innerHeight - anchorRect.top + gap);
      style = {
        position: 'fixed',
        left: `${clampedLeft}px`,
        bottom: `${bottomDist}px`,
        width: `${resolvedWidth}px`,
        maxHeight: `${maxH}px`,
        zIndex: 240,
      };
    } else {
      const topPos = Math.round(Math.max(metrics.top + pad, anchorRect.bottom + gap));
      style = {
        position: 'fixed',
        left: `${clampedLeft}px`,
        top: `${topPos}px`,
        width: `${resolvedWidth}px`,
        maxHeight: `${maxH}px`,
        zIndex: 240,
      };
    }
  }

  return createPortal(
    <>
      {isPhoneSheet && (
        <div
          data-no-drawer-swipe="true"
          onClick={onClose}
          className="fixed inset-0 z-[235] bg-slate-950/35"
          aria-hidden="true"
        />
      )}
      <div
        ref={menuRef}
        role="dialog"
        aria-modal={isPhoneSheet ? 'true' : undefined}
        aria-label={title || 'Menu'}
        data-floating-portal="true"
        data-portal-placement={placement}
        data-no-drawer-swipe="true"
        data-testid={testId}
        style={style}
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        className={`flex flex-col overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl ${
          isPhoneSheet ? 'rounded-2xl' : 'rounded-xl'
        } ${className}`}
      >
        {isPhoneSheet && (
          <div className="shrink-0 px-3 pt-2 pb-1.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
              {title || 'Select option'}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-w-[44px] min-h-[44px] -my-1 -mr-1.5 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {children}
        </div>
      </div>
    </>,
    document.body
  );
}
