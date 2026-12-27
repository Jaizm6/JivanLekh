import React from 'react';
import type { RulerToolKind } from './rulerMath';

/**
 * Shared visual icon for each Ruler tool in Rulers selectors & strips.
 */
export function RulerVisualIcon({
  kind,
  className = 'w-4 h-3.5 shrink-0',
}: {
  kind: RulerToolKind;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === 'off' && (
        <>
          <rect x="2" y="5.5" width="12" height="5" rx="1" strokeOpacity="0.6" />
          <line x1="3" y1="13" x2="13" y2="3" />
        </>
      )}
      {kind === 'straight' && (
        <>
          <rect x="1.5" y="5" width="13" height="6" rx="1" />
          <line x1="4.5" y1="5" x2="4.5" y2="7.5" />
          <line x1="8" y1="5" x2="8" y2="8.5" />
          <line x1="11.5" y1="5" x2="11.5" y2="7.5" />
        </>
      )}
      {kind === 'protractor' && (
        <>
          <path d="M2 12 A6 6 0 0 1 14 12 Z" />
          <line x1="8" y1="12" x2="8" y2="6.5" />
          <line x1="8" y1="12" x2="11.5" y2="8" />
        </>
      )}
      {kind === 'set_square' && (
        <>
          <polygon points="2.5 2.5 13.5 13.5 2.5 13.5" />
          <polygon points="4.8 8.2 8.5 11.8 4.8 11.8" strokeWidth="1.1" />
        </>
      )}
      {kind === 'circle_stencil' && (
        <>
          <circle cx="8" cy="8" r="6" />
          <circle cx="8" cy="8" r="3" strokeDasharray="2 1.5" />
        </>
      )}
      {kind === 'parallel_grid' && (
        <>
          <line x1="2" y1="4" x2="14" y2="4" />
          <line x1="2" y1="8" x2="14" y2="8" />
          <line x1="2" y1="12" x2="14" y2="12" />
        </>
      )}
    </svg>
  );
}

/**
 * Shared SVG `<g>` drafting ruler & stencil overlay rendered inside either
 * SketchpadBlock's viewBox SVG or ExcalidrawCanvas's world-transformed overlay SVG.
 */
export function RulerOverlaySvg({
  mode,
  cx,
  cy,
  angle,
  radius,
}: {
  mode: RulerToolKind;
  cx: number;
  cy: number;
  angle: number;
  radius: number;
}) {
  if (mode === 'off') return null;

  if (mode === 'straight') {
    return (
      <g transform={`translate(${cx}, ${cy}) rotate(${angle})`} pointerEvents="none">
        <rect
          x={-460}
          y={-18}
          width={920}
          height={36}
          rx={6}
          fill="rgba(254, 243, 199, 0.78)"
          stroke="rgba(217, 119, 6, 0.8)"
          strokeWidth="1.5"
        />
        {Array.from({ length: 37 }, (_, i) => {
          const tickX = -450 + i * 25;
          const major = i % 2 === 0;
          return (
            <line
              key={i}
              x1={tickX}
              y1={-18}
              x2={tickX}
              y2={major ? -6 : -11}
              stroke="rgba(180, 83, 9, 0.78)"
              strokeWidth={major ? 1.4 : 0.9}
            />
          );
        })}
        <text
          x={0}
          y={6}
          textAnchor="middle"
          fill="rgba(146, 64, 14, 0.92)"
          fontSize="12"
          fontWeight="700"
          fontFamily="monospace"
        >
          STRAIGHT-EDGE RULER · {angle}°
        </text>
      </g>
    );
  }

  if (mode === 'protractor') {
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
        <path
          d={`M ${-radius} 0 A ${radius} ${radius} 0 0 1 ${radius} 0 Z`}
          fill="rgba(254, 243, 199, 0.55)"
          stroke="rgba(217, 119, 6, 0.85)"
          strokeWidth="1.6"
        />
        {Array.from({ length: 13 }, (_, i) => {
          const deg = i * 15;
          const rad = (-deg * Math.PI) / 180;
          const x1 = Math.cos(rad) * (radius - 14);
          const y1 = Math.sin(rad) * (radius - 14);
          const x2 = Math.cos(rad) * radius;
          const y2 = Math.sin(rad) * radius;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="rgba(180, 83, 9, 0.75)"
              strokeWidth="1.2"
            />
          );
        })}
        <text
          x={0}
          y={-12}
          textAnchor="middle"
          fill="rgba(146, 64, 14, 0.92)"
          fontSize="11"
          fontWeight="700"
          fontFamily="monospace"
        >
          180° PROTRACTOR (15° SNAP)
        </text>
      </g>
    );
  }

  if (mode === 'set_square') {
    return (
      <g transform={`translate(${cx}, ${cy}) rotate(${angle})`} pointerEvents="none">
        <polygon
          points="-90,-110 90,70 -90,70"
          fill="rgba(254, 243, 199, 0.62)"
          stroke="rgba(217, 119, 6, 0.85)"
          strokeWidth="1.6"
        />
        <polygon
          points="-65,-35 20,50 -65,50"
          fill="rgba(255, 255, 255, 0.55)"
          stroke="rgba(217, 119, 6, 0.6)"
          strokeWidth="1.2"
        />
        <text
          x={-35}
          y={64}
          textAnchor="middle"
          fill="rgba(146, 64, 14, 0.92)"
          fontSize="10"
          fontWeight="700"
          fontFamily="monospace"
        >
          45°/90° SET SQUARE
        </text>
      </g>
    );
  }

  if (mode === 'circle_stencil') {
    return (
      <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
        {[1, 0.66, 0.33].map((scale, i) => (
          <circle
            key={i}
            cx={0}
            cy={0}
            r={Math.round(radius * scale)}
            fill="none"
            stroke="rgba(217, 119, 6, 0.72)"
            strokeWidth={i === 0 ? '1.6' : '1.1'}
            strokeDasharray={i === 0 ? undefined : '5 3'}
          />
        ))}
        <line x1={-12} y1={0} x2={12} y2={0} stroke="rgba(217, 119, 6, 0.8)" />
        <line x1={0} y1={-12} x2={0} y2={12} stroke="rgba(217, 119, 6, 0.8)" />
      </g>
    );
  }

  if (mode === 'parallel_grid') {
    return (
      <g
        transform={`translate(${cx}, ${cy}) rotate(${angle})`}
        pointerEvents="none"
        stroke="rgba(217, 119, 6, 0.45)"
        strokeWidth="1.1"
        strokeDasharray="6 4"
      >
        {[-96, -72, -48, -24, 0, 24, 48, 72, 96].map((offY) => (
          <line key={offY} x1={-480} y1={offY} x2={480} y2={offY} />
        ))}
      </g>
    );
  }

  return null;
}
