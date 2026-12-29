import React from 'react';
import {
  getFrenchCurvePolygon,
  getRulerResizeHandleLocalPos,
  getRulerRotateHandleLocalPos,
  type RulerToolKind,
} from './rulerMath';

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
      {kind === 'triangle_30_60' && (
        <>
          <polygon points="3.5 2 12 14 3.5 14" />
          <polygon points="5.4 7.6 8.8 12.4 5.4 12.4" strokeWidth="1.05" />
        </>
      )}
      {kind === 'l_square' && (
        <>
          <polygon points="2.5 2.5 13.5 2.5 13.5 5.3 5.3 5.3 5.3 13.5 2.5 13.5" />
        </>
      )}
      {kind === 'french_curve' && (
        <>
          <path d="M3 5 C4.5 2 11 2 13 5.5 C14.5 8 11 10.5 9 9.5 C7 8.5 7 13 4.2 13 C2 13 2 7.5 3 5 Z" />
        </>
      )}
      {kind === 'ellipse_template' && (
        <>
          <ellipse cx="8" cy="8" rx="6.2" ry="3.7" />
          <ellipse cx="8" cy="8" rx="3.4" ry="2" strokeDasharray="1.8 1.3" />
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
  hideDigits = false,
  unit = 'cm',
  measuringAngle = false,
  hidden = false,
}: {
  mode: RulerToolKind;
  cx: number;
  cy: number;
  angle: number;
  radius: number;
  hideDigits?: boolean;
  unit?: 'cm' | 'in';
  measuringAngle?: boolean;
  hidden?: boolean;
}) {
  if (mode === 'off' || hidden) return null;

  const rotHandle = getRulerRotateHandleLocalPos(mode, radius);
  const renderRotateHandle = () =>
    rotHandle ? (
      <g
        data-testid="ruler-rotate-handle"
        transform={`translate(${rotHandle.x}, ${rotHandle.y})`}
        pointerEvents="none"
      >
        <circle
          cx={0}
          cy={0}
          r={13}
          fill="#ffffff"
          stroke="#d97706"
          strokeWidth={2}
        />
        <path
          d="M -4.5 -1 A 5 5 0 1 1 -1.5 4.2"
          fill="none"
          stroke="#b45309"
          strokeWidth={1.7}
          strokeLinecap="round"
        />
        <polyline
          points="-5.5,-3.6 -4.5,-0.5 -1.6,-1.6"
          fill="none"
          stroke="#b45309"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    ) : null;

  const resizeHandle = getRulerResizeHandleLocalPos(mode, radius);
  const renderResizeHandle = () =>
    resizeHandle ? (
      <g
        data-testid="ruler-resize-handle"
        transform={`translate(${resizeHandle.x}, ${resizeHandle.y})`}
        pointerEvents="none"
      >
        <circle
          cx={0}
          cy={0}
          r={13}
          fill="#ffffff"
          stroke="#0284c7"
          strokeWidth={2}
        />
        <line x1={-5} y1={0} x2={5} y2={0} stroke="#0369a1" strokeWidth={1.8} strokeLinecap="round" />
        <polyline points="-2.5,-3 -5.5,0 -2.5,3" fill="none" stroke="#0369a1" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        <polyline points="2.5,-3 5.5,0 2.5,3" fill="none" stroke="#0369a1" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      </g>
    ) : null;

  if (mode === 'straight') {
    const unitStep = unit === 'in' ? 64 : 25;
    const tickCount = Math.floor(900 / unitStep);
    const startX = -Math.floor((tickCount * unitStep) / 2);
    const normDeg = ((Math.round(angle) % 360) + 360) % 360;
    const isSnappedAngle = normDeg % 45 === 0 || normDeg % 30 === 0;
    return (
      <g transform={`translate(${cx}, ${cy}) rotate(${angle})`} pointerEvents="none">
        <rect
          x={-460}
          y={-18}
          width={920}
          height={36}
          rx={5}
          fill={measuringAngle ? 'rgba(219, 234, 254, 0.88)' : 'rgba(254, 243, 199, 0.84)'}
          stroke={
            measuringAngle
              ? 'rgba(37, 99, 235, 0.9)'
              : isSnappedAngle
                ? 'rgba(217, 119, 6, 0.95)'
                : 'rgba(217, 119, 6, 0.72)'
          }
          strokeWidth={isSnappedAngle ? '1.8' : '1.4'}
        />
        {/* Crisp Notein-style frosted edge highlight line */}
        <line
          x1={-454}
          y1={-16.5}
          x2={454}
          y2={-16.5}
          stroke="rgba(255,255,255,0.72)"
          strokeWidth="1"
        />
        <line
          x1={-454}
          y1={16.5}
          x2={454}
          y2={16.5}
          stroke="rgba(255,255,255,0.5)"
          strokeWidth="1"
        />
        {Array.from({ length: tickCount + 1 }, (_, i) => {
          const tickX = startX + i * unitStep;
          const major = unit === 'in' ? true : i % 2 === 0;
          const labelVal = unit === 'in' ? i : Math.floor(i / 2);
          return (
            <g key={i}>
              <line
                x1={tickX}
                y1={-18}
                x2={tickX}
                y2={major ? -7 : -12}
                stroke={measuringAngle ? 'rgba(30, 64, 175, 0.82)' : 'rgba(180, 83, 9, 0.78)'}
                strokeWidth={major ? 1.4 : 0.9}
              />
              {!hideDigits && major && Math.abs(tickX) > 28 && (
                <text
                  x={tickX}
                  y={2}
                  textAnchor="middle"
                  fill={measuringAngle ? 'rgba(30, 58, 138, 0.85)' : 'rgba(146, 64, 14, 0.85)'}
                  fontSize="8.5"
                  fontFamily="monospace"
                >
                  {labelVal}
                </text>
              )}
              <line
                x1={tickX}
                y1={18}
                x2={tickX}
                y2={major ? 9 : 13}
                stroke={measuringAngle ? 'rgba(30, 64, 175, 0.72)' : 'rgba(180, 83, 9, 0.65)'}
                strokeWidth={major ? 1.2 : 0.8}
              />
            </g>
          );
        })}
        {/* Center interactive angle dial badge */}
        <circle
          cx={0}
          cy={0}
          r={16}
          fill={
            measuringAngle
              ? '#2563eb'
              : isSnappedAngle
                ? 'rgba(217, 119, 6, 0.96)'
                : 'rgba(255,255,255,0.94)'
          }
          stroke={
            measuringAngle
              ? '#1d4ed8'
              : isSnappedAngle
                ? '#b45309'
                : 'rgba(217, 119, 6, 0.85)'
          }
          strokeWidth="1.6"
        />
        <text
          x={0}
          y={4}
          textAnchor="middle"
          fill={measuringAngle || isSnappedAngle ? '#ffffff' : 'rgba(146, 64, 14, 0.95)'}
          fontSize="10"
          fontWeight="700"
          fontFamily="monospace"
        >
          {normDeg}°
        </text>
        {!hideDigits && (
          <text
            x={42}
            y={15}
            fill={measuringAngle ? 'rgba(30, 58, 138, 0.75)' : 'rgba(146, 64, 14, 0.7)'}
            fontSize="8"
            fontWeight="700"
            fontFamily="monospace"
          >
            {unit}
          </text>
        )}
        {renderRotateHandle()}
      </g>
    );
  }

  if (mode === 'protractor') {
    return (
      <g transform={`translate(${cx}, ${cy}) rotate(${angle})`} pointerEvents="none">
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
          180° PROTRACTOR · {angle}°
        </text>
        {renderRotateHandle()}
        {renderResizeHandle()}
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
          45°/90° SET SQUARE · {angle}°
        </text>
        {renderRotateHandle()}
      </g>
    );
  }

  if (mode === 'triangle_30_60') {
    return (
      <g transform={`translate(${cx}, ${cy}) rotate(${angle})`} pointerEvents="none">
        <polygon
          points="-75,-125 46.2,85 -75,85"
          fill="rgba(254, 243, 199, 0.64)"
          stroke="rgba(217, 119, 6, 0.85)"
          strokeWidth="1.6"
        />
        <polygon
          points="-57,-65 18,65 -57,65"
          fill="rgba(255, 255, 255, 0.55)"
          stroke="rgba(217, 119, 6, 0.6)"
          strokeWidth="1.2"
        />
        <text
          x={-34}
          y={79}
          textAnchor="middle"
          fill="rgba(146, 64, 14, 0.92)"
          fontSize="9.5"
          fontWeight="700"
          fontFamily="monospace"
        >
          30°/60° TRI · {angle}°
        </text>
        {renderRotateHandle()}
      </g>
    );
  }

  if (mode === 'l_square') {
    return (
      <g transform={`translate(${cx}, ${cy}) rotate(${angle})`} pointerEvents="none">
        <polygon
          points="-105,-95 105,-95 105,-67 -77,-67 -77,105 -105,105"
          fill="rgba(254, 243, 199, 0.72)"
          stroke="rgba(217, 119, 6, 0.86)"
          strokeWidth="1.6"
        />
        {Array.from({ length: 8 }, (_, i) => (
          <line
            key={`hx_${i}`}
            x1={-75 + i * 24}
            y1={-95}
            x2={-75 + i * 24}
            y2={-85}
            stroke="rgba(180, 83, 9, 0.75)"
            strokeWidth="1"
          />
        ))}
        {Array.from({ length: 7 }, (_, i) => (
          <line
            key={`vy_${i}`}
            x1={-105}
            y1={-55 + i * 24}
            x2={-95}
            y2={-55 + i * 24}
            stroke="rgba(180, 83, 9, 0.75)"
            strokeWidth="1"
          />
        ))}
        <text
          x={14}
          y={-77}
          textAnchor="middle"
          fill="rgba(146, 64, 14, 0.92)"
          fontSize="10"
          fontWeight="700"
          fontFamily="monospace"
        >
          L-SQUARE · {angle}°
        </text>
        {renderRotateHandle()}
      </g>
    );
  }

  if (mode === 'french_curve') {
    const pts = getFrenchCurvePolygon();
    const d = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
      .join(' ') + ' Z';
    return (
      <g transform={`translate(${cx}, ${cy}) rotate(${angle})`} pointerEvents="none">
        <path
          d={d}
          fill="rgba(254, 243, 199, 0.62)"
          stroke="rgba(217, 119, 6, 0.88)"
          strokeWidth="1.7"
        />
        <text
          x={-6}
          y={-18}
          textAnchor="middle"
          fill="rgba(146, 64, 14, 0.92)"
          fontSize="10"
          fontWeight="700"
          fontFamily="monospace"
        >
          FRENCH CURVE · {angle}°
        </text>
        {renderRotateHandle()}
      </g>
    );
  }

  if (mode === 'ellipse_template') {
    const rxOuter = Math.max(12, radius);
    const ryOuter = Math.max(8, Math.round(radius * 0.56));
    const rxInner = Math.max(8, Math.round(rxOuter * 0.62));
    const ryInner = Math.max(5, Math.round(ryOuter * 0.62));
    return (
      <g transform={`translate(${cx}, ${cy}) rotate(${angle})`} pointerEvents="none">
        <ellipse
          cx={0}
          cy={0}
          rx={rxOuter}
          ry={ryOuter}
          fill="rgba(254, 243, 199, 0.25)"
          stroke="rgba(217, 119, 6, 0.82)"
          strokeWidth="1.6"
        />
        <ellipse
          cx={0}
          cy={0}
          rx={rxInner}
          ry={ryInner}
          fill="none"
          stroke="rgba(217, 119, 6, 0.68)"
          strokeWidth="1.2"
          strokeDasharray="5 3"
        />
        <line x1={-12} y1={0} x2={12} y2={0} stroke="rgba(217, 119, 6, 0.78)" />
        <line x1={0} y1={-10} x2={0} y2={10} stroke="rgba(217, 119, 6, 0.78)" />
        {renderRotateHandle()}
        {renderResizeHandle()}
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
        <circle cx={0} cy={0} r={16} fill="rgba(255,255,255,0.88)" stroke="rgba(217, 119, 6, 0.85)" strokeWidth="1.5" />
        <line x1={-7} y1={0} x2={7} y2={0} stroke="rgba(180, 83, 9, 0.9)" strokeWidth="1.5" />
        <line x1={0} y1={-7} x2={0} y2={7} stroke="rgba(180, 83, 9, 0.9)" strokeWidth="1.5" />
        {renderResizeHandle()}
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
        {renderRotateHandle()}
      </g>
    );
  }

  return null;
}
