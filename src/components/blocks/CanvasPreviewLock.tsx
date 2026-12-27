import React from 'react';
import { Lock, Maximize2 } from 'lucide-react';

export interface CanvasPreviewLockProps {
  /** When true, the inner visual block is locked as a static note-mode preview. */
  locked: boolean;
  /** Short accessible label describing the previewed canvas/diagram type. */
  label?: string;
  /** Called when the user taps the Full screen button to unlock & interact. */
  onOpenFullscreen: () => void;
  /** Optional custom button text (defaults to "Full screen"). */
  fullscreenButtonLabel?: string;
  /** Optional wrapper classes (height/rounding/bg). */
  className?: string;
  /** Optional subtle badge shown in top-left corner while locked. */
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
 * - Only the Full screen button opens the editable, pannable fullscreen view.
 */
export function CanvasPreviewLock({
  locked,
  label = 'Canvas preview',
  onOpenFullscreen,
  fullscreenButtonLabel = 'Full screen',
  className = '',
  showBadge = true,
  children,
}: CanvasPreviewLockProps) {
  if (!locked) {
    return <>{children}</>;
  }

  return (
    <div
      data-canvas-preview-lock="true"
      data-locked="true"
      aria-label={`${label} (locked preview — tap Full screen to edit or pan)`}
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

      {/* Subtle locked indicator */}
      {showBadge && (
        <div
          aria-hidden="true"
          style={{
            backgroundColor: 'var(--jl-surface, #ffffff)',
            borderColor: 'var(--jl-border, #cbd5e1)',
            color: 'var(--jl-text, #0f172a)',
          }}
          className="pointer-events-none absolute top-2 left-2 z-10 px-2 py-0.5 rounded-full border shadow-xs text-[10px] font-semibold inline-flex items-center gap-1 opacity-90"
        >
          <Lock className="w-3 h-3 opacity-70" />
          <span>Preview</span>
        </div>
      )}

      {/* Only interactive control inside note mode: open Full screen */}
      <button
        type="button"
        data-canvas-preview-unlock="true"
        onClick={(e) => {
          e.stopPropagation();
          onOpenFullscreen();
        }}
        aria-label={`Open ${label} in full screen`}
        style={{
          backgroundColor: 'var(--jl-surface, #ffffff)',
          borderColor: 'var(--jl-border, #cbd5e1)',
          color: 'var(--jl-text, #0f172a)',
        }}
        className="pointer-events-auto absolute bottom-2.5 right-2.5 z-20 min-h-[44px] px-3.5 rounded-full border shadow-md hover:opacity-95 active:scale-[0.98] text-xs font-bold inline-flex items-center gap-1.5 transition-transform"
      >
        <Maximize2 className="w-3.5 h-3.5 shrink-0" />
        <span>{fullscreenButtonLabel}</span>
      </button>
    </div>
  );
}
