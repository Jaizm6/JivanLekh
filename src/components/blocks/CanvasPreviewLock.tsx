import React from 'react';

export interface CanvasPreviewLockProps {
  /** When true, the inner visual block is locked as a static note-mode preview. */
  locked: boolean;
  /** Short accessible label describing the previewed canvas/diagram type. */
  label?: string;
  /** Optional callback preserved for compatibility with callers. */
  onOpenFullscreen?: () => void;
  /** Optional custom button text preserved for compatibility. */
  fullscreenButtonLabel?: string;
  /** Optional wrapper classes (height/rounding/bg). */
  className?: string;
  /** Deprecated: inline Preview badge removed in INK-4.1. */
  showBadge?: boolean;
  children: React.ReactNode;
}

/**
 * Shared note-mode lock wrapper used by every canvas- and diagram-based block
 * (Jeevan Draw, Sketchpad, Network Topology, Mind Map, Flowchart/Mermaid, Chart).
 *
 * Inside a note (`locked={true}`), it renders a strictly static preview:
 * - No drawing, dragging, panning, wheel zooming, or internal pointer capture.
 * - `touch-pan-y` lets vertical swiping scroll the note normally.
 * - Header controls (Edit+Fullscreen and Zen) open interactive or view-only fullscreen.
 */
export function CanvasPreviewLock({
  locked,
  label = 'Canvas preview',
  className = '',
  children,
}: CanvasPreviewLockProps) {
  if (!locked) {
    return <>{children}</>;
  }

  return (
    <div
      data-canvas-preview-lock="true"
      data-locked="true"
      aria-label={`${label} (locked inline preview)`}
      style={{ touchAction: 'pan-y' }}
      className={`relative overflow-hidden select-none touch-pan-y ${className}`}
    >
      {/* Static non-interactive preview layer */}
      <div
        data-canvas-preview-surface="true"
        className="w-full h-full pointer-events-none select-none"
      >
        {children}
      </div>
    </div>
  );
}
