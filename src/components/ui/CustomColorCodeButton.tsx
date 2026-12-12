import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, X } from 'lucide-react';

export interface HsvColor {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

/**
 * Normalizes a user-entered color string (#RGB, RGB, #RRGGBB, RRGGBB, rgb(...), hsl(...), or CSS named color)
 * into canonical #rrggbb hex. Returns null if invalid.
 */
export function normalizeColorCodeInput(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  const hex6 = /^#?([0-9a-fA-F]{6})$/.exec(s);
  if (hex6) return `#${hex6[1].toLowerCase()}`;

  const hex3 = /^#?([0-9a-fA-F]{3})$/.exec(s);
  if (hex3) {
    const [r, g, b] = hex3[1].toLowerCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }

  const rgbMatch =
    /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})(?:\s*[,/]\s*[\d.%]+)?\s*\)$/i.exec(
      s
    );
  if (rgbMatch) {
    const clampHex = (n: number) =>
      Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
    return `#${clampHex(Number(rgbMatch[1]))}${clampHex(Number(rgbMatch[2]))}${clampHex(
      Number(rgbMatch[3])
    )}`;
  }

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#010203';
      const baseline = ctx.fillStyle;
      ctx.fillStyle = s;
      const resolved = ctx.fillStyle;
      if (resolved !== baseline || s.toLowerCase() === '#010203') {
        if (/^#[0-9a-f]{6}$/i.test(resolved)) {
          return resolved.toLowerCase();
        }
        const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(resolved);
        if (m) {
          const toH = (n: string) =>
            Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
          return `#${toH(m[1])}${toH(m[2])}${toH(m[3])}`;
        }
      }
    }
  }

  return null;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeColorCodeInput(hex) || '#4f46e5';
  const num = parseInt(clean.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toH = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

export function rgbToHsv(r: number, g: number, b: number): HsvColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const vn = Math.max(0, Math.min(100, v)) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) {
    rp = c;
    gp = x;
  } else if (hn < 120) {
    rp = x;
    gp = c;
  } else if (hn < 180) {
    gp = c;
    bp = x;
  } else if (hn < 240) {
    gp = x;
    bp = c;
  } else if (hn < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

export function hsvToHex(hsv: HsvColor): string {
  const { r, g, b } = hsvToRgb(hsv.h, hsv.s, hsv.v);
  return rgbToHex(r, g, b);
}

const QUICK_MODERN_SWATCHES = [
  '#111827',
  '#ffffff',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#10b981',
  '#06b6d4',
  '#3b82f6',
  '#6366f1',
  '#a855f7',
  '#ec4899',
];

export interface ModernColorPickerPanelProps {
  value: string;
  onChange: (hex: string) => void;
  label?: string;
  onClose?: () => void;
}

export const ModernColorPickerPanel: React.FC<ModernColorPickerPanelProps> = ({
  value,
  onChange,
  label = 'Custom Color',
  onClose,
}) => {
  const initialHex = normalizeColorCodeInput(value) || '#4f46e5';
  const [hsv, setHsv] = useState<HsvColor>(() => {
    const { r, g, b } = hexToRgb(initialHex);
    return rgbToHsv(r, g, b);
  });
  const [draft, setDraft] = useState(initialHex);
  const [copied, setCopied] = useState(false);

  const svAreaRef = useRef<HTMLDivElement | null>(null);
  const hueBarRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const normalized = normalizeColorCodeInput(value);
    if (!normalized) return;
    if (hsvToHex(hsv).toLowerCase() !== normalized.toLowerCase()) {
      const { r, g, b } = hexToRgb(normalized);
      setHsv((prev) => {
        const next = rgbToHsv(r, g, b);
        return {
          h: next.s === 0 || next.v === 0 ? prev.h : next.h,
          s: next.s,
          v: next.v,
        };
      });
    }
    setDraft(normalized);
  }, [value]);

  const commitHsv = useCallback(
    (next: HsvColor) => {
      setHsv(next);
      const hex = hsvToHex(next);
      setDraft(hex);
      onChange(hex);
    },
    [onChange]
  );

  const updateSvFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = svAreaRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const s = Math.max(0, Math.min(100, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
      const v = Math.max(
        0,
        Math.min(100, (1 - (clientY - rect.top) / Math.max(1, rect.height)) * 100)
      );
      commitHsv({ ...hsv, s, v });
    },
    [hsv, commitHsv]
  );

  const updateHueFromClient = useCallback(
    (clientX: number) => {
      const el = hueBarRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      commitHsv({ ...hsv, h: ratio * 360 });
    },
    [hsv, commitHsv]
  );

  const currentHex = hsvToHex(hsv);
  const { r, g, b } = hsvToRgb(hsv.h, hsv.s, hsv.v);
  const parsedDraft = normalizeColorCodeInput(draft);
  const hasInvalidDraft = draft.trim().length > 0 && !parsedDraft;

  const handleSubmitCode = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const resolved = normalizeColorCodeInput(draft);
    if (!resolved) return;
    const rgb = hexToRgb(resolved);
    const nextHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    setHsv((prev) => ({
      h: nextHsv.s === 0 || nextHsv.v === 0 ? prev.h : nextHsv.h,
      s: nextHsv.s,
      v: nextHsv.v,
    }));
    setDraft(resolved);
    onChange(resolved);
    onClose?.();
  };

  return (
    <div className="space-y-2.5 select-none">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600 shrink-0 shadow-2xs"
            style={{ backgroundColor: currentHex }}
          />
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate">
            {label}
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* 2D Saturation / Brightness Gradient Canvas */}
      <div
        ref={svAreaRef}
        role="slider"
        aria-label="Color saturation and brightness"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          updateSvFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          updateSvFromClient(e.clientX, e.clientY);
        }}
        className="relative w-full h-36 rounded-xl overflow-hidden cursor-crosshair border border-slate-200/80 dark:border-slate-700/80 touch-none"
        style={{ backgroundColor: `hsl(${Math.round(hsv.h)}, 100%, 50%)` }}
      >
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(to right, #ffffff, rgba(255,255,255,0))' }}
        />
        <div
          className="absolute inset-0"
          style={{ background: 'linear-gradient(to top, #000000, rgba(0,0,0,0))' }}
        />
        <div
          className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.55),0_2px_6px_rgba(0,0,0,0.35)] pointer-events-none"
          style={{
            left: `${hsv.s}%`,
            top: `${100 - hsv.v}%`,
            backgroundColor: currentHex,
          }}
        />
      </div>

      {/* Rainbow Hue Spectrum Slider + Live Color Dot */}
      <div className="flex items-center gap-2">
        <div
          className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
          style={{ backgroundColor: currentHex }}
          title={currentHex.toUpperCase()}
        />
        <div
          ref={hueBarRef}
          role="slider"
          aria-label="Color hue"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            updateHueFromClient(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            updateHueFromClient(e.clientX);
          }}
          className="relative flex-1 h-4 rounded-full cursor-pointer border border-slate-200/90 dark:border-slate-700 touch-none"
          style={{
            background:
              'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
          }}
        >
          <div
            className="absolute top-1/2 -translate-y-1/2 -ml-2.5 w-5 h-5 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(15,23,42,0.4),0_2px_5px_rgba(0,0,0,0.3)] pointer-events-none"
            style={{
              left: `${(hsv.h / 360) * 100}%`,
              backgroundColor: `hsl(${Math.round(hsv.h)}, 100%, 50%)`,
            }}
          />
        </div>
      </div>

      {/* Quick Accent Dots */}
      <div className="flex items-center justify-between gap-1">
        {QUICK_MODERN_SWATCHES.map((sw) => (
          <button
            key={sw}
            type="button"
            title={sw}
            onClick={() => {
              const rgb = hexToRgb(sw);
              const nextHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
              commitHsv({
                h: nextHsv.s === 0 || nextHsv.v === 0 ? hsv.h : nextHsv.h,
                s: nextHsv.s,
                v: nextHsv.v,
              });
            }}
            className={`w-4.5 h-4.5 rounded-full border transition-transform hover:scale-115 ${
              currentHex.toLowerCase() === sw
                ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900'
                : 'border-slate-300/80 dark:border-slate-600'
            }`}
            style={{ backgroundColor: sw }}
          />
        ))}
      </div>

      {/* Hex / RGB / Color Code Input + Copy + Apply */}
      <form onSubmit={handleSubmitCode} className="space-y-1">
        <div className="flex items-center gap-1">
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => {
              const val = e.target.value;
              setDraft(val);
              const live = normalizeColorCodeInput(val);
              if (live && /^#?[0-9a-f]{6}$/i.test(val.trim())) {
                const rgb = hexToRgb(live);
                const nextHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
                setHsv((prev) => ({
                  h: nextHsv.s === 0 || nextHsv.v === 0 ? prev.h : nextHsv.h,
                  s: nextHsv.s,
                  v: nextHsv.v,
                }));
                onChange(live);
              }
            }}
            placeholder="#4f46e5 or rgb(…)"
            className="flex-1 min-w-0 h-7.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11.5px] font-mono tabular-nums text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            title="Copy HEX code"
            onClick={() => {
              try {
                navigator.clipboard?.writeText(currentHex);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1200);
              } catch {
                // ignore clipboard failure
              }
            }}
            className="h-7.5 w-7.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          </button>
          <button
            type="submit"
            disabled={!parsedDraft}
            className="h-7.5 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-[11px] font-bold shrink-0"
          >
            Set
          </button>
        </div>

        <div className="flex items-center justify-between text-[9.5px] font-mono tabular-nums">
          {hasInvalidDraft ? (
            <span className="text-rose-500 font-sans font-medium">
              Enter #HEX, rgb(…), or color name
            </span>
          ) : (
            <span className="text-slate-400">
              RGB({r}, {g}, {b})
            </span>
          )}
          <span className="text-slate-400 uppercase">{currentHex}</span>
        </div>
      </form>
    </div>
  );
};

export interface CustomColorCodeButtonProps {
  value?: string;
  onChange: (hex: string) => void;
  title?: string;
  label?: string;
  size?: 'xs' | 'sm' | 'md';
  shape?: 'circle' | 'rounded';
  className?: string;
  onBeforeOpen?: () => void;
  renderTrigger?: (ctx: {
    open: boolean;
    toggle: () => void;
    safeHex: string;
  }) => React.ReactNode;
}

export const CustomColorCodeButton: React.FC<CustomColorCodeButtonProps> = ({
  value = '#4f46e5',
  onChange,
  title = 'Custom color picker & code (#HEX / RGB)',
  label = 'Custom Color',
  size = 'sm',
  shape = 'rounded',
  className = '',
  onBeforeOpen,
  renderTrigger,
}) => {
  const safeHex =
    value && value !== 'transparent' && value !== 'auto'
      ? normalizeColorCodeInput(value) || '#4f46e5'
      : '#4f46e5';

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return;
    const updatePos = () => {
      if (!anchorRef.current) return;
      const rect = anchorRef.current.getBoundingClientRect();
      const popW = 256;
      const popH = 294;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const left = Math.max(8, Math.min(rect.left, vw - popW - 8));
      const fitsBelow = rect.bottom + 6 + popH <= vh - 8;
      const top = fitsBelow ? rect.bottom + 6 : Math.max(8, rect.top - popH - 6);
      setCoords({ top, left });
    };
    updatePos();
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (anchorRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const toggle = () => {
    if (!open) onBeforeOpen?.();
    setOpen((v) => !v);
  };

  const sizeCls = size === 'xs' ? 'w-4 h-4' : size === 'md' ? 'w-6 h-6' : 'w-5 h-5';
  const shapeCls = shape === 'circle' ? 'rounded-full' : 'rounded-md';

  return (
    <span
      ref={anchorRef}
      className="inline-flex items-center shrink-0"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {renderTrigger ? (
        renderTrigger({ open, toggle, safeHex })
      ) : (
        <button
          type="button"
          title={title}
          aria-label={title}
          aria-expanded={open}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggle();
          }}
          className={`${sizeCls} ${shapeCls} relative inline-flex items-center justify-center shrink-0 border border-slate-300/90 dark:border-slate-600 shadow-2xs transition-transform hover:scale-110 active:scale-95 ${
            open ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900' : ''
          } ${className}`}
          style={{
            background:
              'conic-gradient(from 0deg, #ef4444, #f59e0b, #eab308, #22c55e, #06b6d4, #3b82f6, #8b5cf6, #ec4899, #ef4444)',
          }}
        >
          <span
            className={`w-[58%] h-[58%] ${shapeCls} bg-white/95 dark:bg-slate-900/95 flex items-center justify-center shadow-2xs`}
          >
            <span className="text-[8.5px] font-mono font-black leading-none text-slate-800 dark:text-slate-100 select-none">
              #
            </span>
          </span>
        </button>
      )}

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            data-custom-color-popover="true"
            data-studio-dropdown="true"
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
            className="fixed z-[9999] w-[256px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/98 dark:bg-slate-900/98 backdrop-blur-md shadow-2xl p-3 text-[11px]"
          >
            <ModernColorPickerPanel
              value={safeHex}
              label={label}
              onChange={onChange}
              onClose={() => setOpen(false)}
            />
          </div>,
          document.body
        )}
    </span>
  );
};
