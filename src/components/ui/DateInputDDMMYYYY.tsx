import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  formatDate,
  formatIsoToDateInput,
  parseUserDate,
} from '../../lib/dateFormat';

const WEEKDAYS_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export interface DateInputDDMMYYYYProps {
  /** Machine-format `YYYY-MM-DD` (or empty string). */
  value: string;
  /** Emits machine-format `YYYY-MM-DD` (or empty string when cleared). */
  onChange: (isoDate: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
  testId?: string;
  compact?: boolean;
  disabled?: boolean;
}

function toIso(y: number, m0: number, d: number): string {
  return `${y}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseIsoParts(iso: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]) - 1,
    day: Number(m[3]),
  };
}

/**
 * Custom DD-MM-YYYY text input with Sunday-first calendar popover.
 * Replaces native `<input type="date">` so browsers never display MM/DD/YYYY.
 * Accepts DD-MM-YYYY, DD/MM/YYYY, and DD.MM.YYYY; rejects impossible dates.
 */
export function DateInputDDMMYYYY({
  value,
  onChange,
  ariaLabel = 'Date (DD-MM-YYYY)',
  placeholder = 'DD-MM-YYYY',
  className = '',
  testId = 'date-input-ddmmyyyy',
  compact = false,
  disabled = false,
}: DateInputDDMMYYYYProps) {
  const [text, setText] = useState<string>(() => formatIsoToDateInput(value));
  const [invalid, setInvalid] = useState(false);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState<{ year: number; month: number }>(() => {
    const parts = parseIsoParts(value);
    if (parts) return { year: parts.year, month: parts.month };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const wrapRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setText(formatIsoToDateInput(value));
    setInvalid(false);
    const parts = parseIsoParts(value);
    if (parts) {
      setCursor({ year: parts.year, month: parts.month });
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const updatePos = () => {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popWidth = 264;
      const popHeight = 292;
      const left = Math.max(
        8,
        Math.min(rect.left, window.innerWidth - popWidth - 8)
      );
      const top =
        rect.bottom + 6 + popHeight > window.innerHeight - 8
          ? Math.max(8, rect.top - popHeight - 6)
          : rect.bottom + 6;
      setPos({ top, left });
    };
    updatePos();

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !wrapRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleTextChange = (raw: string) => {
    setText(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      setInvalid(false);
      onChange('');
      return;
    }
    const parsed = parseUserDate(trimmed);
    if (parsed) {
      setInvalid(false);
      setCursor({ year: parsed.year, month: parsed.month - 1 });
      onChange(parsed.iso);
    } else {
      setInvalid(true);
    }
  };

  const handleBlur = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setInvalid(false);
      return;
    }
    const parsed = parseUserDate(trimmed);
    if (parsed) {
      setText(parsed.formatted);
      setInvalid(false);
      onChange(parsed.iso);
    } else {
      setInvalid(true);
    }
  };

  const today = new Date();
  const todayIso = toIso(today.getFullYear(), today.getMonth(), today.getDate());
  const firstDow = new Date(Date.UTC(cursor.year, cursor.month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((firstDow + daysInMonth) / 7) * 7;
  const cells = Array.from({ length: totalCells }, (_, i) => {
    const d = new Date(Date.UTC(cursor.year, cursor.month, 1 - firstDow + i));
    return {
      iso: toIso(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === cursor.month && d.getUTCFullYear() === cursor.year,
    };
  });

  const heightCls = compact ? 'h-7' : 'h-8.5';

  return (
    <div ref={wrapRef} className={`relative inline-flex items-center ${className}`}>
      <input
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        data-testid={testId}
        disabled={disabled}
        value={text}
        placeholder={placeholder}
        onChange={(e) => handleTextChange(e.target.value)}
        onBlur={handleBlur}
        className={`${heightCls} w-full pr-8 pl-2.5 rounded-lg border bg-white dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-800 dark:text-slate-200 ${
          invalid
            ? 'border-rose-500 focus-visible:outline-rose-500'
            : 'border-slate-200 dark:border-slate-700'
        }`}
      />
      <button
        type="button"
        disabled={disabled}
        aria-label={`Open date picker for ${ariaLabel}`}
        onClick={() => setOpen((v) => !v)}
        className="absolute right-0.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
      >
        <Calendar className="w-3.5 h-3.5" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Pick date"
            data-testid={`${testId}-popover`}
            style={{
              position: 'fixed',
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              width: '264px',
              zIndex: 140,
            }}
            className="rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] shadow-2xl p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() =>
                  setCursor((c) => {
                    const d = new Date(Date.UTC(c.year, c.month - 1, 1));
                    return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
                  })
                }
                className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[var(--jl-heading)] hover:bg-[var(--jl-surface-container)]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold text-[var(--jl-heading)] truncate">
                {MONTH_NAMES[cursor.month]} {cursor.year}
              </span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() =>
                    setCursor((c) => {
                      const d = new Date(Date.UTC(c.year, c.month + 1, 1));
                      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
                    })
                  }
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[var(--jl-heading)] hover:bg-[var(--jl-surface-container)]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Close date picker"
                  onClick={() => setOpen(false)}
                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[var(--jl-muted)] hover:bg-[var(--jl-surface-container)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-bold text-[var(--jl-muted)]">
              {WEEKDAYS_SHORT.map((w, i) => (
                <div
                  key={`${w}-${i}`}
                  className={i === 0 ? 'text-rose-600 dark:text-rose-400' : ''}
                >
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-0.5">
              {cells.map((cell) => {
                const isSelected = cell.iso === value;
                const isToday = cell.iso === todayIso;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    aria-label={formatDate(cell.iso)}
                    aria-pressed={isSelected}
                    onClick={() => {
                      onChange(cell.iso);
                      setText(formatIsoToDateInput(cell.iso));
                      setInvalid(false);
                      setOpen(false);
                    }}
                    className={`h-7 rounded-lg text-[11px] tabular-nums transition-colors ${
                      isSelected
                        ? 'bg-[var(--jl-primary)] text-[var(--jl-on-primary)] font-bold'
                        : isToday
                          ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)] font-semibold'
                          : cell.inMonth
                            ? 'text-[var(--jl-heading)] hover:bg-[var(--jl-surface-container)]'
                            : 'text-[var(--jl-muted)] opacity-45 hover:bg-[var(--jl-surface-container)]'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-[var(--jl-outline-variant)]">
              <button
                type="button"
                onClick={() => {
                  onChange(todayIso);
                  setText(formatIsoToDateInput(todayIso));
                  setInvalid(false);
                  setOpen(false);
                }}
                className="text-[11px] font-semibold text-[var(--jl-primary)] hover:underline px-1"
              >
                Today · {formatDate(todayIso)}
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setText('');
                  setInvalid(false);
                  setOpen(false);
                }}
                className="text-[11px] font-medium text-[var(--jl-muted)] hover:underline px-1"
              >
                Clear
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
