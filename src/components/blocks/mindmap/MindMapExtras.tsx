import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Mic,
  Pause,
  Play,
  Plus,
  Square,
  Square as StopIcon,
  Trash2,
  X,
} from 'lucide-react';
import type { ComputedLayout } from './layouts';
import type { MindMapNode, MindMapVoiceNote } from './types';
import { isImageCachedSync, markImageCached } from '../../../utils/motion';

export function KatexNodeFormula({ formula, inverted = false }: { formula: string; inverted?: boolean }) {
  const elRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    try {
      katex.render(formula, el, {
        displayMode: false,
        throwOnError: false,
        strict: false,
      });
    } catch {
      el.textContent = formula;
    }
  }, [formula]);

  return (
    <div
      ref={elRef}
      className={`mt-1 px-1.5 py-0.5 rounded text-[11px] text-center overflow-x-auto max-w-full ${
        inverted ? 'bg-white/15 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
      }`}
    />
  );
}

export function TaskProgressRing({
  done,
  total,
  color,
  inverted = false,
}: {
  done: number;
  total: number;
  color: string;
  inverted?: boolean;
}) {
  if (total <= 0) return null;
  const pct = Math.max(0, Math.min(1, done / total));
  const r = 6.5;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct);

  return (
    <span
      title={`${done}/${total} tasks completed`}
      className="inline-flex items-center gap-1 shrink-0"
    >
      <svg width="16" height="16" viewBox="0 0 18 18" className="-rotate-90">
        <circle
          cx="9"
          cy="9"
          r={r}
          fill="none"
          stroke={inverted ? 'rgba(255,255,255,0.28)' : 'rgba(148,163,184,0.35)'}
          strokeWidth="2.4"
        />
        <circle
          cx="9"
          cy="9"
          r={r}
          fill="none"
          stroke={inverted ? '#ffffff' : pct === 1 ? '#10b981' : color}
          strokeWidth="2.4"
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export function NodeVoicePlayer({
  voiceNote,
  inverted = false,
}: {
  voiceNote: MindMapVoiceNote;
  inverted?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, [voiceNote.audioDataUrl]);

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!audioRef.current) {
      const audio = new Audio(voiceNote.audioDataUrl);
      audio.onended = () => setPlaying(false);
      audioRef.current = audio;
    }
    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      audioRef.current.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  return (
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={togglePlay}
      title={playing ? 'Pause node voice note' : 'Play node voice note'}
      className={`mt-1 h-5 px-2 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 self-center transition-colors ${
        inverted
          ? 'bg-white/20 hover:bg-white/30 text-white'
          : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100'
      }`}
    >
      {playing ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
      <span className="tabular-nums">
        {voiceNote.durationSec ? `${Math.round(voiceNote.durationSec)}s` : 'Voice'}
      </span>
    </button>
  );
}

export function NodeVoiceRecorderControl({
  value,
  onSave,
  onClear,
}: {
  value?: MindMapVoiceNote;
  onSave: (voice: MindMapVoiceNote) => void;
  onClear: () => void;
}) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);

  const stopRec = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRef.current && mediaRef.current.state !== 'inactive') {
      mediaRef.current.stop();
    }
    setRecording(false);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRef.current && mediaRef.current.state !== 'inactive') {
        mediaRef.current.stop();
      }
    };
  }, []);

  const startRec = async () => {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      startTimeRef.current = Date.now();
      setElapsed(0);
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string') {
            const sec = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
            onSave({ audioDataUrl: reader.result, durationSec: sec });
          }
        };
        reader.readAsDataURL(blob);
      };
      mr.start();
      mediaRef.current = mr;
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setElapsed(Math.round((Date.now() - startTimeRef.current) / 1000));
      }, 400);
    } catch {
      setErr('Mic permission unavailable');
    }
  };

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {!recording ? (
        <button
          type="button"
          onClick={startRec}
          className="h-6 px-2 rounded-md bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-medium inline-flex items-center gap-1 hover:bg-rose-100"
        >
          <Mic className="w-3 h-3" />
          <span>{value ? 'Re-record' : 'Record Voice'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={stopRec}
          className="h-6 px-2 rounded-md bg-rose-600 text-white text-[11px] font-semibold inline-flex items-center gap-1"
        >
          <StopIcon className="w-3 h-3 fill-current" />
          <span className="tabular-nums">Stop ({elapsed}s)</span>
        </button>
      )}
      {value && !recording && (
        <button
          type="button"
          onClick={onClear}
          title="Remove voice note"
          className="h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 text-[11px] inline-flex items-center gap-1"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      )}
      {err && <span className="text-[10px] text-rose-500">{err}</span>}
    </div>
  );
}

export function MindMapMiniMap({
  layout,
  pan,
  zoom,
  viewportW,
  viewportH,
  selectedId,
  onJumpTo,
}: {
  layout: ComputedLayout;
  pan: { x: number; y: number };
  zoom: number;
  viewportW: number;
  viewportH: number;
  selectedId: string;
  onJumpTo: (worldX: number, worldY: number) => void;
}) {
  if (layout.nodes.length === 0) return null;
  const pad = 40;
  const b = layout.bounds;
  const vbX = b.minX - pad;
  const vbY = b.minY - pad;
  const vbW = Math.max(200, b.width + pad * 2);
  const vbH = Math.max(120, b.height + pad * 2);

  // Viewport world rectangle
  const vpWorldX = -pan.x / Math.max(0.2, zoom);
  const vpWorldY = -pan.y / Math.max(0.2, zoom);
  const vpWorldW = viewportW / Math.max(0.2, zoom);
  const vpWorldH = viewportH / Math.max(0.2, zoom);

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ry = (e.clientY - rect.top) / Math.max(1, rect.height);
    const worldX = vbX + rx * vbW;
    const worldY = vbY + ry * vbH;
    onJumpTo(worldX, worldY);
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="hidden sm:block absolute bottom-2.5 left-2.5 z-20 w-36 h-24 rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-white/95 dark:bg-slate-900/95 shadow-md overflow-hidden"
      title="Mini-Map Radar (click or drag to pan)"
    >
      <svg
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        className="w-full h-full cursor-crosshair"
        onPointerDown={(e) => {
          handlePointer(e);
          const svg = e.currentTarget;
          const onMove = (ev: PointerEvent) => {
            const r = svg.getBoundingClientRect();
            const rx = Math.max(0, Math.min(1, (ev.clientX - r.left) / Math.max(1, r.width)));
            const ry = Math.max(0, Math.min(1, (ev.clientY - r.top) / Math.max(1, r.height)));
            onJumpTo(vbX + rx * vbW, vbY + ry * vbH);
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        }}
      >
        {layout.edges.map((e) => (
          <line
            key={e.id}
            x1={e.sx}
            y1={e.sy}
            x2={e.tx}
            y2={e.ty}
            stroke={e.color}
            strokeOpacity={0.55}
            strokeWidth={Math.max(3, vbW * 0.004)}
          />
        ))}
        {layout.nodes.map((pn) => (
          <rect
            key={pn.node.id}
            x={pn.x}
            y={pn.y}
            width={pn.w}
            height={pn.h}
            rx={6}
            fill={pn.node.id === selectedId ? '#f59e0b' : pn.node.color || '#059669'}
            fillOpacity={pn.depth === 0 ? 0.95 : 0.72}
          />
        ))}
        <rect
          x={vpWorldX}
          y={vpWorldY}
          width={vpWorldW}
          height={vpWorldH}
          fill="#0284c7"
          fillOpacity={0.12}
          stroke="#0284c7"
          strokeWidth={Math.max(4, vbW * 0.008)}
        />
      </svg>
    </div>
  );
}

interface PitchSlide {
  node: MindMapNode;
  trail: string[];
  depth: number;
}

export function MindMapPitchOverlay({
  root,
  startNodeId,
  onClose,
}: {
  root: MindMapNode;
  startNodeId?: string;
  onClose: () => void;
}) {
  const slides = useMemo<PitchSlide[]>(() => {
    const out: PitchSlide[] = [];
    const walk = (n: MindMapNode, trail: string[], depth: number) => {
      out.push({ node: n, trail, depth });
      if (!n.collapsed) {
        for (const ch of n.children) {
          walk(ch, [...trail, n.text || 'Topic'], depth + 1);
        }
      }
    };
    walk(root, [], 0);
    return out;
  }, [root]);

  const initialIdx = useMemo(() => {
    if (!startNodeId) return 0;
    const found = slides.findIndex((s) => s.node.id === startNodeId);
    return found >= 0 ? found : 0;
  }, [slides, startNodeId]);

  const [idx, setIdx] = useState(initialIdx);
  const current = slides[idx] ?? slides[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        setIdx((v) => Math.min(slides.length - 1, v + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setIdx((v) => Math.max(0, v - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slides.length, onClose]);

  if (!current) return null;
  const accent = current.node.color || '#059669';
  const progressPct = Math.round(((idx + 1) / Math.max(1, slides.length)) * 100);

  return (
    <div
      data-no-drawer-swipe="true"
      className="fixed inset-0 z-[70] bg-slate-950 text-white flex flex-col justify-between p-5 sm:p-10 select-none"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0 truncate">
          {current.trail.length > 0 ? (
            current.trail.map((crumb, i) => (
              <React.Fragment key={i}>
                {i > 0 && <span>/</span>}
                <span className="truncate max-w-[160px]">{crumb}</span>
              </React.Fragment>
            ))
          ) : (
            <span className="text-slate-300 font-medium">Presentation View</span>
          )}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {idx + 1} / {slides.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <X className="w-3.5 h-3.5" />
            <span>Exit (Esc)</span>
          </button>
        </div>
      </div>

      {/* Main Slide Stage */}
      <div className="max-w-3xl w-full mx-auto my-auto flex flex-col items-center text-center gap-5 py-6">
        {(current.node.markers?.length || current.node.priority || current.node.dueDate) && (
          <div className="flex items-center gap-2 text-xs text-slate-300">
            {current.node.markers?.map((m, i) => (
              <span key={i} className="text-lg">{m}</span>
            ))}
            {current.node.priority && (
              <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-semibold">
                P{current.node.priority}
              </span>
            )}
            {current.node.dueDate && (
              <span className="text-slate-400 tabular-nums">{current.node.dueDate}</span>
            )}
          </div>
        )}

        <h1
          style={{ borderBottomColor: accent }}
          className="text-3xl sm:text-5xl font-bold tracking-tight text-white pb-3 border-b-4 max-w-2xl break-words"
        >
          {current.node.text || 'Untitled'}
        </h1>

        {current.node.note?.trim() && (
          <p className="text-base sm:text-lg text-slate-300 max-w-xl leading-relaxed">
            {current.node.note}
          </p>
        )}

        {current.node.imageDataUrl && (
          <img
            src={current.node.imageDataUrl}
            alt={current.node.text}
            loading="eager"
            decoding={isImageCachedSync(current.node.imageDataUrl) ? 'sync' : 'async'}
            onLoad={() => markImageCached(current.node.imageDataUrl)}
            className="max-h-48 rounded-xl border border-slate-700 object-contain"
          />
        )}

        {current.node.mathFormula?.trim() && (
          <div className="scale-125 py-2">
            <KatexNodeFormula formula={current.node.mathFormula} inverted />
          </div>
        )}

        {current.node.children.length > 0 && (
          <div className="grid sm:grid-cols-2 gap-3 w-full max-w-2xl mt-2 text-left">
            {current.node.children.map((ch, i) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  const target = slides.findIndex((s) => s.node.id === ch.id);
                  if (target >= 0) setIdx(target);
                }}
                style={{ borderColor: `${ch.color || accent}66` }}
                className="p-3.5 rounded-xl border bg-slate-900/90 hover:bg-slate-800/90 transition-colors flex items-start gap-2.5"
              >
                <span
                  style={{ backgroundColor: ch.color || accent }}
                  className="w-6 h-6 rounded-md text-white text-xs font-bold flex items-center justify-center shrink-0 tabular-nums"
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white truncate">
                    {ch.text || 'Topic'}
                  </div>
                  {ch.note?.trim() && (
                    <div className="text-xs text-slate-400 truncate mt-0.5">
                      {ch.note}
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Controls + Progress Bar */}
      <div className="flex flex-col gap-3">
        <div className="w-full h-1 rounded-full bg-slate-800 overflow-hidden">
          <div
            style={{
              transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100))})`,
              backgroundColor: accent,
            }}
            className="h-full w-full jl-progress-fill"
          />
        </div>
        <div className="flex items-center justify-between">
          <button
            type="button"
            disabled={idx <= 0}
            onClick={() => setIdx((v) => Math.max(0, v - 1))}
            className="h-9 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>
          <span className="text-[11px] text-slate-500 hidden sm:inline">
            Arrow keys or Space to advance
          </span>
          <button
            type="button"
            disabled={idx >= slides.length - 1}
            onClick={() => setIdx((v) => Math.min(slides.length - 1, v + 1))}
            className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <span>Next Slide</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function MindMapMatrixView({
  root,
  selectedId,
  readOnly,
  onSelect,
  onUpdateText,
  onToggleDone,
  onAddChild,
}: {
  root: MindMapNode;
  selectedId: string;
  readOnly: boolean;
  onSelect: (id: string) => void;
  onUpdateText: (id: string, text: string) => void;
  onToggleDone: (id: string) => void;
  onAddChild: (parentId: string) => void;
}) {
  const maxSubCols = useMemo(() => {
    let max = 1;
    for (const row of root.children) {
      max = Math.max(max, row.children.length);
    }
    return Math.min(6, Math.max(2, max));
  }, [root.children]);

  return (
    <div className="p-4 overflow-auto min-h-[300px] max-h-[500px]">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-950">
        <div
          style={{ backgroundColor: root.color || '#059669' }}
          onClick={() => onSelect(root.id)}
          className="px-4 py-2.5 text-white font-semibold text-sm flex items-center justify-between cursor-pointer"
        >
          <span>{root.text || 'Central Topic'}</span>
          {!readOnly && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAddChild(root.id);
              }}
              className="h-6 px-2 rounded bg-white/20 hover:bg-white/30 text-xs font-semibold inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              <span>Add Row</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-left text-[11px] font-semibold text-slate-500">
                <th className="px-3 py-2 border-r border-slate-200 dark:border-slate-800 min-w-[150px]">
                  Category / Branch
                </th>
                {Array.from({ length: maxSubCols }).map((_, cIdx) => (
                  <th
                    key={cIdx}
                    className="px-3 py-2 border-r border-slate-200 dark:border-slate-800 last:border-r-0 min-w-[140px]"
                  >
                    Item {cIdx + 1}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {root.children.length === 0 ? (
                <tr>
                  <td colSpan={maxSubCols + 1} className="px-4 py-8 text-center text-slate-400">
                    No rows yet — click "Add Row" to start the comparison table.
                  </td>
                </tr>
              ) : (
                root.children.map((row) => {
                  const accent = row.color || '#2563eb';
                  return (
                    <tr
                      key={row.id}
                      className="border-b border-slate-200 dark:border-slate-800 last:border-b-0"
                    >
                      <td
                        onClick={() => onSelect(row.id)}
                        style={{ backgroundColor: `${accent}0d` }}
                        className={`px-3 py-2 border-r border-slate-200 dark:border-slate-800 align-top font-semibold cursor-pointer ${
                          selectedId === row.id ? 'ring-2 ring-inset ring-emerald-500/50' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <input
                            type="text"
                            readOnly={readOnly}
                            value={row.text}
                            onChange={(e) => onUpdateText(row.id, e.target.value)}
                            className="w-full bg-transparent outline-none text-slate-800 dark:text-slate-100"
                          />
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onAddChild(row.id);
                              }}
                              title="Add cell"
                              className="w-5 h-5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 flex items-center justify-center shrink-0"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>
                      {Array.from({ length: maxSubCols }).map((_, cIdx) => {
                        const cell = row.children[cIdx];
                        if (!cell) {
                          return (
                            <td
                              key={cIdx}
                              className="px-3 py-2 border-r border-slate-200 dark:border-slate-800 last:border-r-0 text-slate-300 dark:text-slate-700"
                            >
                              —
                            </td>
                          );
                        }
                        return (
                          <td
                            key={cell.id}
                            onClick={() => onSelect(cell.id)}
                            className={`px-3 py-2 border-r border-slate-200 dark:border-slate-800 last:border-r-0 align-top cursor-pointer ${
                              selectedId === cell.id
                                ? 'bg-emerald-50/40 dark:bg-emerald-950/30 ring-2 ring-inset ring-emerald-500/40'
                                : ''
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              {cell.isTask && (
                                <button
                                  type="button"
                                  disabled={readOnly}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleDone(cell.id);
                                  }}
                                  className="text-slate-400 hover:text-emerald-600 shrink-0"
                                >
                                  {cell.done ? (
                                    <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Square className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              <input
                                type="text"
                                readOnly={readOnly}
                                value={cell.text}
                                onChange={(e) => onUpdateText(cell.id, e.target.value)}
                                className={`w-full bg-transparent outline-none text-slate-800 dark:text-slate-100 ${
                                  cell.isTask && cell.done ? 'line-through opacity-60' : ''
                                }`}
                              />
                            </div>
                            {cell.labels && cell.labels.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {cell.labels.map((lbl, li) => (
                                  <span
                                    key={li}
                                    className="text-[10px] font-medium text-slate-500 dark:text-slate-400"
                                  >
                                    #{lbl}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
