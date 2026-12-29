import React from 'react';
import type { ExcaliTool } from './types';

interface ToolCursorIconProps {
  tool: ExcaliTool;
  color: string;
  eraserSizePx?: number;
  eraseMode?: 'paint' | 'object';
}

/**
 * Crisp inline SVG cursor icon whose EXACT drawing tip sits at SVG coordinate (0, 0).
 * Positioned inside a pointer-events-none overlay transformed via translate3d(x, y, 0)
 * so there is zero lag and no OS `+` crosshair or plain dot cursor while drawing.
 */
export function ToolCursorIcon({
  tool,
  color,
  eraserSizePx = 24,
  eraseMode = 'paint',
}: ToolCursorIconProps) {
  const safeColor = color && color !== 'transparent' ? color : '#1e1e1e';

  if (tool === 'eraser') {
    const r = Math.max(4, eraserSizePx / 2);
    const boxHalf = Math.max(24, Math.ceil(r + 6));
    const viewSize = boxHalf * 2;
    return (
      <div className="relative" style={{ width: 0, height: 0 }}>
        {/* Scaled eraser size ring centered exactly on (0, 0) */}
        <svg
          width={viewSize}
          height={viewSize}
          viewBox={`${-boxHalf} ${-boxHalf} ${viewSize} ${viewSize}`}
          className="overflow-visible block"
          style={{ transform: `translate(${-boxHalf}px, ${-boxHalf}px)` }}
          aria-hidden="true"
        >
          <circle
            cx={0}
            cy={0}
            r={r}
            fill={eraseMode === 'paint' ? 'rgba(239,68,68,0.12)' : 'rgba(244,63,94,0.08)'}
            stroke={eraseMode === 'paint' ? '#ef4444' : '#e11d48'}
            strokeWidth={1.4}
            strokeDasharray={eraseMode === 'paint' ? undefined : '3 2'}
          />
          {/* Tiny tilted eraser icon with bottom-left corner right at (0, 0) */}
          <g transform="rotate(-45) translate(0, -4)">
            <rect
              x={0}
              y={0}
              width={13}
              height={8}
              rx={1.5}
              fill="#fda4af"
              stroke="#0f172a"
              strokeWidth={1}
            />
            <rect
              x={7}
              y={0}
              width={6}
              height={8}
              rx={1.2}
              fill="#f8fafc"
              stroke="#0f172a"
              strokeWidth={1}
            />
          </g>
        </svg>
      </div>
    );
  }

  if (tool === 'highlighter') {
    return (
      <svg
        width={22}
        height={22}
        viewBox="0 0 22 22"
        className="overflow-visible block"
        style={{ transform: 'translate(0px, -22px)' }}
        aria-hidden="true"
      >
        <g transform="translate(0, 22)">
          <polygon points="0,0 5,-2 4,-6 0,-1" fill={safeColor} stroke="#0f172a" strokeWidth={0.9} />
          <polygon points="4,-6 13,-15 17,-11 8,-2 5,-2" fill="#fde68a" stroke="#0f172a" strokeWidth={1} />
          <line x1={6} y1={-4} x2={10} y2={-8} stroke={safeColor} strokeWidth={2} />
        </g>
      </svg>
    );
  }

  if (tool === 'tape') {
    return (
      <svg
        width={24}
        height={24}
        viewBox="0 0 24 24"
        className="overflow-visible block"
        style={{ transform: 'translate(0px, -24px)' }}
        aria-hidden="true"
      >
        <g transform="translate(0, 24)">
          <polygon
            points="0,0 4,-6 18,-14 21,-9 7,-1"
            fill={safeColor}
            fillOpacity={0.9}
            stroke="#0f172a"
            strokeWidth={1}
          />
          <line x1={6} y1={-4} x2={15} y2={-9} stroke="#ffffff" strokeWidth={1.2} strokeDasharray="2 2" />
        </g>
      </svg>
    );
  }

  if (tool === 'pencil_hb' || tool === 'pencil_2b' || tool === 'pencil_6b' || tool === 'charcoal') {
    return (
      <svg
        width={22}
        height={22}
        viewBox="0 0 22 22"
        className="overflow-visible block"
        style={{ transform: 'translate(0px, -22px)' }}
        aria-hidden="true"
      >
        <g transform="translate(0, 22)">
          <polygon points="0,0 5,-2 2,-5" fill="#fef3c7" stroke="#0f172a" strokeWidth={0.9} />
          <polygon points="0,0 2,-0.8 0.8,-2" fill={safeColor} />
          <polygon points="2,-5 13,-16 16,-13 5,-2" fill="#fbbf24" stroke="#0f172a" strokeWidth={1} />
          <polygon points="13,-16 15.5,-18.5 18.5,-15.5 16,-13" fill="#fda4af" stroke="#0f172a" strokeWidth={0.9} />
        </g>
      </svg>
    );
  }

  if (tool === 'fountain_pen' || tool === 'calligraphy') {
    return (
      <svg
        width={22}
        height={22}
        viewBox="0 0 22 22"
        className="overflow-visible block"
        style={{ transform: 'translate(0px, -22px)' }}
        aria-hidden="true"
      >
        <g transform="translate(0, 22)">
          <path
            d="M0,0 L7,-2.5 L11,-7.5 L7.5,-11 L2.5,-7 Z"
            fill="#f8fafc"
            stroke="#0f172a"
            strokeWidth={1.1}
            strokeLinejoin="round"
          />
          <line x1={0} y1={0} x2={5.5} y2={-5.5} stroke="#0f172a" strokeWidth={1} />
          <circle cx={5.5} cy={-5.5} r={1.2} fill={safeColor} />
          <polygon points="7.5,-11 14,-17.5 17.5,-14 11,-7.5" fill={safeColor} stroke="#0f172a" strokeWidth={1} />
        </g>
      </svg>
    );
  }

  if (tool === 'bucket') {
    return (
      <svg
        width={22}
        height={22}
        viewBox="0 0 22 22"
        className="overflow-visible block"
        style={{ transform: 'translate(0px, -22px)' }}
        aria-hidden="true"
      >
        <g transform="translate(0, 22)">
          <path d="M0,0 C1.5,-3 3,-4.5 3.5,-6 L1.5,-4 C0,-2 0,-1 0,0 Z" fill={safeColor} stroke="#0f172a" strokeWidth={0.7} />
          <polygon points="3,-7 10,-15 16,-9 9,-1" fill="#e2e8f0" stroke="#0f172a" strokeWidth={1} />
          <line x1={5.5} y1={-9.5} x2={13.5} y2={-9.5} stroke={safeColor} strokeWidth={2} />
        </g>
      </svg>
    );
  }

  if (tool === 'eyedropper') {
    return (
      <svg
        width={22}
        height={22}
        viewBox="0 0 22 22"
        className="overflow-visible block"
        style={{ transform: 'translate(0px, -22px)' }}
        aria-hidden="true"
      >
        <g transform="translate(0, 22)">
          <path
            d="M0,0 L4,-1.5 L12,-9.5 L9.5,-12 L1.5,-4 Z"
            fill="#f8fafc"
            stroke="#0f172a"
            strokeWidth={1.1}
          />
          <polygon points="9.5,-12 13,-15.5 15.5,-13 12,-9.5" fill={safeColor} stroke="#0f172a" strokeWidth={1} />
          <line x1={8.5} y1={-13} x2={13} y2={-8.5} stroke="#0f172a" strokeWidth={1.6} strokeLinecap="round" />
        </g>
      </svg>
    );
  }

  if (tool === 'select_lasso' || tool === 'free_select') {
    const strokeCol = tool === 'free_select' ? '#e11d48' : '#4f46e5';
    return (
      <svg
        width={22}
        height={22}
        viewBox="0 0 22 22"
        className="overflow-visible block"
        style={{ transform: 'translate(0px, -22px)' }}
        aria-hidden="true"
      >
        <g transform="translate(0, 22)">
          <path
            d="M0,0 L3,-4 M2,-6 C2,-12 15,-14 16,-7 C17,-2 8,-1 4,-4"
            fill="none"
            stroke={strokeCol}
            strokeWidth={1.6}
            strokeDasharray={tool === 'free_select' ? '2.5 2' : undefined}
            strokeLinecap="round"
          />
          <line x1={-3} y1={0} x2={3} y2={0} stroke={strokeCol} strokeWidth={1.3} />
          <line x1={0} y1={-3} x2={0} y2={3} stroke={strokeCol} strokeWidth={1.3} />
        </g>
      </svg>
    );
  }

  if (tool === 'laser') {
    return (
      <svg
        width={20}
        height={20}
        viewBox="-10 -10 20 20"
        className="overflow-visible block"
        style={{ transform: 'translate(-10px, -10px)' }}
        aria-hidden="true"
      >
        <circle cx={0} cy={0} r={5} fill="rgba(239,68,68,0.28)" />
        <circle cx={0} cy={0} r={2.2} fill="#ef4444" stroke="#ffffff" strokeWidth={0.8} />
      </svg>
    );
  }

  // Default crisp tilted pen / ballpoint / brush / shape tool icon (tip at exact 0,0)
  return (
    <svg
      width={22}
      height={22}
      viewBox="0 0 22 22"
      className="overflow-visible block"
      style={{ transform: 'translate(0px, -22px)' }}
      aria-hidden="true"
    >
      <g transform="translate(0, 22)">
        <polygon points="0,0 5,-2 2,-5" fill="#f8fafc" stroke="#0f172a" strokeWidth={1} />
        <polygon points="0,0 1.8,-0.7 0.7,-1.8" fill={safeColor} />
        <polygon points="2,-5 13,-16 16,-13 5,-2" fill={safeColor} stroke="#0f172a" strokeWidth={1} />
        <polygon points="13,-16 15,-18 18,-15 16,-13" fill="#0f172a" />
      </g>
    </svg>
  );
}
