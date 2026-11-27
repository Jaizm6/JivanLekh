import React, { useState, type PointerEvent } from 'react';
import { Pencil, RotateCcw, Trash2 } from 'lucide-react';

export interface SketchPoint {
  x: number;
  y: number;
}

export interface SketchStroke {
  color: string;
  width: number;
  points: SketchPoint[];
}

const BRUSH_COLORS = ['#1f2937', '#dc2626', '#2563eb', '#16a34a', '#9333ea'];

interface Props {
  strokes: SketchStroke[];
  readOnly?: boolean;
  onChange: (nextStrokes: SketchStroke[]) => void;
}

export function SketchpadBlock({ strokes, readOnly, onChange }: Props) {
  const [color, setColor] = useState(BRUSH_COLORS[0]);
  const [brush, setBrush] = useState(3);
  const [active, setActive] = useState<SketchPoint[] | null>(null);

  const pointFrom = (event: PointerEvent<SVGSVGElement>): SketchPoint => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.round(
        Math.max(0, Math.min(1000, ((event.clientX - rect.left) / rect.width) * 1000))
      ),
      y: Math.round(
        Math.max(0, Math.min(500, ((event.clientY - rect.top) / rect.height) * 500))
      ),
    };
  };

  const pathFor = (points: SketchPoint[]) =>
    points.map((pt, idx) => `${idx ? 'L' : 'M'} ${pt.x} ${pt.y}`).join(' ');

  return (
    <div className="my-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Pencil className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Vector Sketchpad
          </span>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-1.5">
            {BRUSH_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Brush color ${c}`}
                onClick={() => setColor(c)}
                className={`w-4.5 h-4.5 rounded-full border border-black/15 transition-transform ${
                  color === c ? 'ring-2 ring-emerald-500 scale-110' : ''
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            <select
              aria-label="Brush size"
              value={brush}
              onChange={(e) => setBrush(Number(e.target.value))}
              className="h-6 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200"
            >
              <option value={2}>Fine</option>
              <option value={3}>Medium</option>
              <option value={6}>Thick</option>
            </select>
            <button
              type="button"
              disabled={strokes.length === 0}
              onClick={() => onChange(strokes.slice(0, -1))}
              className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              Undo
            </button>
            <button
              type="button"
              disabled={strokes.length === 0}
              onClick={() => onChange([])}
              className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-40 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          </div>
        )}
      </div>

      <svg
        viewBox="0 0 1000 500"
        role="img"
        aria-label="Vector sketch canvas"
        className="w-full h-48 sm:h-56 block rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 touch-none select-none cursor-crosshair"
        onPointerDown={(e) => {
          if (readOnly) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setActive([pointFrom(e)]);
        }}
        onPointerMove={(e) => {
          if (readOnly || !active) return;
          setActive((prev) => (prev ? [...prev, pointFrom(e)] : null));
        }}
        onPointerUp={() => {
          if (active && active.length > 0) {
            onChange([...strokes, { color, width: brush, points: active }]);
          }
          setActive(null);
        }}
        onPointerCancel={() => setActive(null)}
      >
        {strokes.map((stroke, idx) => (
          <path
            key={idx}
            d={pathFor(stroke.points)}
            fill="none"
            stroke={stroke.color}
            strokeWidth={stroke.width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {active && active.length > 0 && (
          <path
            d={pathFor(active)}
            fill="none"
            stroke={color}
            strokeWidth={brush}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    </div>
  );
}
