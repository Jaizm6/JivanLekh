import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { formatDate } from '../../lib/dateFormat';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';

import type { JournalMoodId } from '../../types/jivanlekh';
import { getJournalMoodSpec } from '../../lib/journalMood';

export interface CalendarDayMarker {
  notesCount: number;
  expenseCount: number;
  checklistCount: number;
  journalCount?: number;
  mood?: JournalMoodId | null;
}

export interface WeeklyDateStripProps {
  selectedIso: string;
  todayIso: string;
  onSelectDate: (iso: string) => void;
  getDayMarker: (iso: string) => CalendarDayMarker;
  className?: string;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const WEEKDAY_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;
const MONTH_LONG = [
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

const MS_PER_DAY = 86_400_000;
const MS_PER_WEEK = 7 * MS_PER_DAY;
const POPOVER_FLIP_HEIGHT_PX = 356;
const VIEWPORT_MARGIN_PX = 12;

export function parseIsoDateParts(iso: string): {
  year: number;
  month: number;
  day: number;
} {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (m) {
    return {
      year: Number(m[1]),
      month: Number(m[2]) - 1,
      day: Number(m[3]),
    };
  }
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth(),
    day: now.getDate(),
  };
}

export function formatUtcMsToIso(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** DST-safe Sunday UTC midnight for the week containing `iso`. */
export function getSundayUtcMs(iso: string): number {
  const { year, month, day } = parseIsoDateParts(iso);
  const dow = new Date(Date.UTC(year, month, day)).getUTCDay();
  return Date.UTC(year, month, day - dow);
}

/** Exact integer week offset relative to the Sunday-to-Saturday week containing `todayIso`. */
export function getWeekOffsetFromToday(
  selectedIso: string,
  todayIso: string
): number {
  const diff = getSundayUtcMs(selectedIso) - getSundayUtcMs(todayIso);
  return Math.round(diff / MS_PER_WEEK);
}

export function getWeekDaysForOffset(
  todayIso: string,
  weekOffset: number
): Array<{
  iso: string;
  day: number;
  weekdayIndex: number;
  weekdayShort: string;
  weekdayLong: string;
}> {
  const baseSundayMs = getSundayUtcMs(todayIso) + weekOffset * MS_PER_WEEK;
  return Array.from({ length: 7 }, (_, i) => {
    const ms = baseSundayMs + i * MS_PER_DAY;
    const d = new Date(ms);
    return {
      iso: formatUtcMsToIso(ms),
      day: d.getUTCDate(),
      weekdayIndex: i,
      weekdayShort: WEEKDAY_SHORT[i],
      weekdayLong: WEEKDAY_LONG[i],
    };
  });
}

export function getMonthGridCells(
  year: number,
  month: number
): Array<{
  iso: string;
  day: number;
  inMonth: boolean;
  weekdayIndex: number;
}> {
  const firstDow = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((firstDow + daysInMonth) / 7) * 7;
  const startMs = Date.UTC(year, month, 1 - firstDow);

  return Array.from({ length: totalCells }, (_, i) => {
    const ms = startMs + i * MS_PER_DAY;
    const d = new Date(ms);
    return {
      iso: formatUtcMsToIso(ms),
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === month && d.getUTCFullYear() === year,
      weekdayIndex: i % 7,
    };
  });
}

function formatPillDate(iso: string): { short: string; weekdayLong: string } {
  const { year, month, day } = parseIsoDateParts(iso);
  const dow = new Date(Date.UTC(year, month, day)).getUTCDay();
  return {
    short: formatDate(iso),
    weekdayLong: WEEKDAY_LONG[dow],
  };
}

function formatAccessibleDayLabel(iso: string): string {
  const { year, month, day } = parseIsoDateParts(iso);
  const dow = new Date(Date.UTC(year, month, day)).getUTCDay();
  return `${WEEKDAY_LONG[dow]}, ${formatDate(iso)}`;
}

function DayDotTrack({
  marker,
  isToday,
  showDots,
}: {
  marker: CalendarDayMarker;
  isToday: boolean;
  showDots: boolean;
}) {
  if (!showDots) {
    return <span aria-hidden="true" className="h-[6px] flex items-center justify-center" />;
  }
  const hasNotes = marker.notesCount > 0;
  const hasJournal = (marker.journalCount ?? 0) > 0;
  const hasExpense = marker.expenseCount > 0;
  const hasChecklist = marker.checklistCount > 0;
  const moodSpec = getJournalMoodSpec(marker.mood);
  const showTodayDot = isToday && !hasNotes && !hasJournal && !moodSpec;

  return (
    <span
      data-testid="calendar-dot-track"
      className="h-[6px] flex items-center justify-center gap-[2.5px]"
    >
      {moodSpec && (
        <span
          data-dot="mood"
          data-mood={moodSpec.id}
          title={`Mood: ${moodSpec.label}`}
          style={{ backgroundColor: moodSpec.color }}
          className="w-[5.5px] h-[5.5px] rounded-full ring-1 ring-black/10"
        />
      )}
      {hasJournal && (
        <span
          data-dot="journal"
          title={`${marker.journalCount} journal ${marker.journalCount === 1 ? 'entry' : 'entries'}`}
          className="w-[4.5px] h-[4.5px] rounded-full bg-emerald-600 dark:bg-emerald-400"
        />
      )}
      {hasNotes && !hasJournal && (
        <span
          data-dot="notes"
          title={`${marker.notesCount} ${marker.notesCount === 1 ? 'note' : 'notes'}`}
          className="w-[4px] h-[4px] rounded-full bg-[var(--jl-primary)]"
        />
      )}
      {hasNotes && hasJournal && (
        <span
          data-dot="notes"
          title={`${marker.notesCount} ${marker.notesCount === 1 ? 'note' : 'notes'}`}
          className="w-[4px] h-[4px] rounded-full bg-[var(--jl-primary)]"
        />
      )}
      {showTodayDot && (
        <span
          data-dot="today"
          title="Today"
          className="w-[6px] h-[6px] rounded-full bg-[var(--jl-primary)]"
        />
      )}
      {hasExpense && (
        <span
          data-dot="expense"
          title={`${marker.expenseCount} ₹ ${marker.expenseCount === 1 ? 'note' : 'notes'}`}
          className="w-[4px] h-[4px] rounded-full bg-amber-500"
        />
      )}
      {hasChecklist && (
        <span
          data-dot="checklist"
          title={`${marker.checklistCount} ✓ ${marker.checklistCount === 1 ? 'note' : 'notes'}`}
          className="w-[4px] h-[4px] rounded-full bg-emerald-600 dark:bg-emerald-400"
        />
      )}
    </span>
  );
}

interface PopoverStyleState {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
}

export const WeeklyDateStrip = React.memo(function WeeklyDateStrip({
  selectedIso,
  todayIso,
  onSelectDate,
  getDayMarker,
  className = '',
}: WeeklyDateStripProps) {
  const [weekOffset, setWeekOffset] = useState<number>(() =>
    getWeekOffsetFromToday(selectedIso, todayIso)
  );
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popoverMonth, setPopoverMonth] = useState<{ year: number; month: number }>(() => {
    const p = parseIsoDateParts(selectedIso);
    return { year: p.year, month: p.month };
  });
  const [popoverPos, setPopoverPos] = useState<PopoverStyleState>({
    left: VIEWPORT_MARGIN_PX,
    width: 300,
    top: 80,
  });

  const pillRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const rafIdRef = useRef<number | null>(null);

  // Keep strip week and popover month in sync when selectedIso changes from outside
  useEffect(() => {
    const nextOffset = getWeekOffsetFromToday(selectedIso, todayIso);
    setWeekOffset((prev) => (prev === nextOffset ? prev : nextOffset));
    const p = parseIsoDateParts(selectedIso);
    setPopoverMonth((prev) =>
      prev.year === p.year && prev.month === p.month
        ? prev
        : { year: p.year, month: p.month }
    );
  }, [selectedIso, todayIso]);

  const computePopoverPos = useCallback(() => {
    const pillEl = pillRef.current;
    if (!pillEl) return;
    const rect = pillEl.getBoundingClientRect();
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 720;
    const width = Math.min(324, Math.max(276, vw - VIEWPORT_MARGIN_PX * 2));
    const clampedLeft = Math.min(
      Math.max(VIEWPORT_MARGIN_PX, rect.left),
      Math.max(VIEWPORT_MARGIN_PX, vw - width - VIEWPORT_MARGIN_PX)
    );
    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN_PX;
    const spaceAbove = rect.top - VIEWPORT_MARGIN_PX;
    const flipAbove = spaceBelow < POPOVER_FLIP_HEIGHT_PX && spaceAbove > spaceBelow;

    if (flipAbove) {
      setPopoverPos({
        left: clampedLeft,
        width,
        bottom: vh - rect.top + 8,
      });
    } else {
      setPopoverPos({
        left: clampedLeft,
        width,
        top: rect.bottom + 8,
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!popoverOpen) return;
    computePopoverPos();
  }, [popoverOpen, computePopoverPos]);

  useEffect(() => {
    if (!popoverOpen) return;
    const scheduleReposition = () => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        computePopoverPos();
      });
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        pillRef.current?.contains(target)
      ) {
        return;
      }
      setPopoverOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopoverOpen(false);
      }
    };
    window.addEventListener('resize', scheduleReposition);
    window.addEventListener('scroll', scheduleReposition, true);
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      window.removeEventListener('resize', scheduleReposition);
      window.removeEventListener('scroll', scheduleReposition, true);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [popoverOpen, computePopoverPos]);

  const weekDays = useMemo(
    () => getWeekDaysForOffset(todayIso, weekOffset),
    [todayIso, weekOffset]
  );

  // Compute month cells and dot markers ONLY while popover is open
  const monthCells = useMemo(() => {
    if (!popoverOpen) return null;
    return getMonthGridCells(popoverMonth.year, popoverMonth.month);
  }, [popoverOpen, popoverMonth.year, popoverMonth.month]);

  const monthMarkers = useMemo(() => {
    if (!popoverOpen || !monthCells) return null;
    const map = new Map<string, CalendarDayMarker>();
    for (const cell of monthCells) {
      if (!cell.inMonth) continue;
      map.set(cell.iso, getDayMarker(cell.iso));
    }
    return map;
  }, [popoverOpen, monthCells, getDayMarker]);

  const currentYear = parseIsoDateParts(todayIso).year;
  const yearOptions = useMemo(() => {
    const start = currentYear - 5;
    const end = currentYear + 9;
    const list: number[] = [];
    for (let y = start; y <= end; y++) list.push(y);
    return list;
  }, [currentYear]);

  const pillDate = formatPillDate(selectedIso);
  const isTodayInCurrentWeek = selectedIso === todayIso && weekOffset === 0;

  const handleTogglePopover = () => {
    if (!popoverOpen) {
      const p = parseIsoDateParts(selectedIso);
      setPopoverMonth({ year: p.year, month: p.month });
    }
    setPopoverOpen((v) => !v);
  };

  const handleJumpToday = () => {
    setWeekOffset(0);
    onSelectDate(todayIso);
    const p = parseIsoDateParts(todayIso);
    setPopoverMonth({ year: p.year, month: p.month });
  };

  const handleSelectDayFromPopover = (iso: string) => {
    onSelectDate(iso);
    setWeekOffset(getWeekOffsetFromToday(iso, todayIso));
    const p = parseIsoDateParts(iso);
    setPopoverMonth({ year: p.year, month: p.month });
    setPopoverOpen(false);
  };

  const stepPopoverMonth = (delta: number) => {
    setPopoverMonth((cur) => {
      const d = new Date(Date.UTC(cur.year, cur.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  };

  return (
    <>
      <div
        data-testid="weekly-date-strip"
        className={`rounded-[16px] border-[0.5px] border-[var(--jl-outline-variant)] bg-[var(--jl-list-surface)] p-[10px] ${className}`}
      >
        {/* Control Row: non-wrapping single line at 320px+ */}
        <div
          data-testid="weekly-strip-controls"
          className="flex items-center gap-1 min-w-0 flex-nowrap"
        >
          <button
            ref={pillRef}
            type="button"
            data-testid="weekly-date-pill"
            aria-expanded={popoverOpen}
            aria-haspopup="dialog"
            aria-label={`Select date (${pillDate.short})`}
            onClick={handleTogglePopover}
            className="h-[30px] px-2 rounded-full border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] hover:bg-[var(--jl-surface-container)] inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--jl-heading)] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--jl-primary)]"
          >
            <Calendar className="w-3.5 h-3.5 shrink-0 text-[var(--jl-primary)]" />
            <span className="tabular-nums">{pillDate.short}</span>
            <span className="hidden min-[400px]:inline font-normal text-[var(--jl-muted)]">
              · {pillDate.weekdayLong}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 shrink-0 text-[var(--jl-muted)] transition-transform ${
                popoverOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Week stepper capsule */}
          <div
            role="group"
            aria-label="Step week"
            className="h-[30px] inline-flex items-center rounded-full border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] p-[2px] shrink-0"
          >
            <button
              type="button"
              data-testid="weekly-prev-btn"
              aria-label="Previous week"
              onClick={() => setWeekOffset((w) => w - 1)}
              className="w-[26px] h-[26px] rounded-full inline-flex items-center justify-center text-[var(--jl-heading)] hover:bg-[var(--jl-surface-card)] active:scale-95 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--jl-primary)]"
            >
              <ChevronLeft className="w-3.5 h-3.5 stroke-[2.2]" />
            </button>
            <button
              type="button"
              data-testid="weekly-next-btn"
              aria-label="Next week"
              onClick={() => setWeekOffset((w) => w + 1)}
              className="w-[26px] h-[26px] rounded-full inline-flex items-center justify-center text-[var(--jl-heading)] hover:bg-[var(--jl-surface-card)] active:scale-95 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--jl-primary)]"
            >
              <ChevronRight className="w-3.5 h-3.5 stroke-[2.2]" />
            </button>
          </div>

          <div className="flex-1 min-w-0" />

          <button
            type="button"
            data-testid="weekly-today-btn"
            disabled={isTodayInCurrentWeek}
            onClick={handleJumpToday}
            className={`h-[30px] px-2.5 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--jl-primary)] ${
              isTodayInCurrentWeek
                ? 'bg-[var(--jl-surface-container)] text-[var(--jl-muted)] opacity-60 cursor-default'
                : 'bg-[var(--jl-primary)] text-[var(--jl-on-primary)] hover:opacity-90 active:scale-95'
            }`}
          >
            Today
          </button>
        </div>

        {/* Week row: 7 equal columns Sun..Sat */}
        <div
          role="group"
          aria-label="Week days"
          className="mt-2 grid grid-cols-7 gap-0.5 text-center"
        >
          {weekDays.map((d) => {
            const isSelected = d.iso === selectedIso;
            const isToday = d.iso === todayIso;
            const isSunday = d.weekdayIndex === 0;
            const marker = getDayMarker(d.iso);
            return (
              <button
                key={d.iso}
                type="button"
                data-testid={`weekly-day-${d.iso}`}
                aria-pressed={isSelected}
                aria-label={formatAccessibleDayLabel(d.iso)}
                onClick={() => onSelectDate(d.iso)}
                className="flex flex-col items-center gap-[3px] py-0.5 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--jl-primary)]"
              >
                <span
                  className={`text-[10px] leading-none ${
                    isSunday
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-[var(--jl-muted)]'
                  } ${isSelected ? 'font-bold' : 'font-medium'}`}
                >
                  {d.weekdayShort}
                </span>
                <span
                  className={`w-[36px] h-[36px] min-[360px]:w-[40px] min-[360px]:h-[40px] rounded-full inline-flex items-center justify-center text-[13px] tabular-nums leading-none transition-transform ${
                    isSelected
                      ? 'bg-[var(--jl-primary)] text-[var(--jl-on-primary)] font-bold scale-[1.05]'
                      : isToday
                        ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)] font-semibold ring-[1.5px] ring-inset ring-[var(--jl-primary)]'
                        : 'bg-transparent text-[var(--jl-heading)] font-medium hover:bg-[var(--jl-surface-container)] active:bg-[var(--jl-surface-container-high)]'
                  }`}
                >
                  {d.day}
                </span>
                <DayDotTrack marker={marker} isToday={isToday} showDots />
              </button>
            );
          })}
        </div>
      </div>

      {/* Monthly Popover (portaled into document.body, computed only while open) */}
      {popoverOpen &&
        monthCells &&
        monthMarkers &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Choose date"
            data-testid="monthly-calendar-popover"
            style={{
              position: 'fixed',
              left: `${popoverPos.left}px`,
              width: `${popoverPos.width}px`,
              ...(typeof popoverPos.top === 'number'
                ? { top: `${popoverPos.top}px` }
                : { bottom: `${popoverPos.bottom}px` }),
              zIndex: 120,
            }}
            className="rounded-[24px] border border-[var(--jl-outline-variant)] bg-[var(--jl-list-surface)] shadow-2xl p-3 space-y-2.5 m3-page-enter"
          >
            {/* Popover Header: Month select, Year select, < >, Today, × */}
            <div className="flex items-center gap-1 min-w-0">
              <select
                aria-label="Month"
                data-testid="popover-month-select"
                value={popoverMonth.month}
                onChange={(e) =>
                  setPopoverMonth((cur) => ({
                    ...cur,
                    month: Number(e.target.value),
                  }))
                }
                className="h-7 px-1.5 rounded-lg border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[11.5px] font-semibold text-[var(--jl-heading)] focus-visible:outline-2 focus-visible:outline-[var(--jl-primary)] min-w-0"
              >
                {MONTH_LONG.map((mName, idx) => (
                  <option key={mName} value={idx}>
                    {MONTH_SHORT[idx]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Year"
                data-testid="popover-year-select"
                value={popoverMonth.year}
                onChange={(e) =>
                  setPopoverMonth((cur) => ({
                    ...cur,
                    year: Number(e.target.value),
                  }))
                }
                className="h-7 px-1.5 rounded-lg border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[11.5px] font-semibold text-[var(--jl-heading)] tabular-nums focus-visible:outline-2 focus-visible:outline-[var(--jl-primary)] shrink-0"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <div className="flex-1 min-w-0" />

              <button
                type="button"
                aria-label="Previous month"
                onClick={() => stepPopoverMonth(-1)}
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--jl-heading)] hover:bg-[var(--jl-surface-container)] shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => stepPopoverMonth(1)}
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--jl-heading)] hover:bg-[var(--jl-surface-container)] shrink-0"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleSelectDayFromPopover(todayIso)}
                className="h-7 px-2 rounded-full text-[11px] font-bold text-[var(--jl-primary)] hover:bg-[var(--jl-primary-container)] shrink-0"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Close calendar"
                data-testid="popover-close-btn"
                onClick={() => setPopoverOpen(false)}
                className="w-7 h-7 rounded-full border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] inline-flex items-center justify-center text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Weekday labels */}
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {WEEKDAY_SHORT.map((wd, idx) => (
                <span
                  key={wd}
                  className={`text-[10px] font-semibold leading-none ${
                    idx === 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-[var(--jl-muted)]'
                  }`}
                >
                  {wd}
                </span>
              ))}
            </div>

            {/* 7-column Month Grid */}
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {monthCells.map((cell) => {
                const isSelected = cell.iso === selectedIso;
                const isToday = cell.iso === todayIso;
                const marker = cell.inMonth
                  ? monthMarkers.get(cell.iso) ?? {
                      notesCount: 0,
                      expenseCount: 0,
                      checklistCount: 0,
                    }
                  : { notesCount: 0, expenseCount: 0, checklistCount: 0 };

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    data-testid={`popover-day-${cell.iso}`}
                    data-in-month={cell.inMonth ? 'true' : 'false'}
                    aria-pressed={isSelected}
                    aria-label={formatAccessibleDayLabel(cell.iso)}
                    onClick={() => handleSelectDayFromPopover(cell.iso)}
                    className={`flex flex-col items-center gap-[2px] py-0.5 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-[var(--jl-primary)] ${
                      cell.inMonth ? '' : 'opacity-30'
                    }`}
                  >
                    <span
                      className={`w-[32px] h-[32px] rounded-full inline-flex items-center justify-center text-[12px] tabular-nums leading-none transition-transform ${
                        isSelected
                          ? 'bg-[var(--jl-primary)] text-[var(--jl-on-primary)] font-bold scale-[1.05]'
                          : isToday
                            ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)] font-semibold ring-[1.5px] ring-inset ring-[var(--jl-primary)]'
                            : 'bg-transparent text-[var(--jl-heading)] font-medium hover:bg-[var(--jl-surface-container)]'
                      }`}
                    >
                      {cell.day}
                    </span>
                    <DayDotTrack
                      marker={marker}
                      isToday={isToday}
                      showDots={cell.inMonth}
                    />
                  </button>
                );
              })}
            </div>

            {/* Footer Legend */}
            <div className="pt-2 border-t border-[var(--jl-outline-variant)] flex items-center justify-center gap-4 text-[10.5px] font-medium text-[var(--jl-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-[6px] h-[6px] rounded-full bg-[var(--jl-primary)]" />
                <span>Notes</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-[6px] h-[6px] rounded-full bg-amber-500" />
                <span>₹</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-[6px] h-[6px] rounded-full bg-emerald-600 dark:bg-emerald-400" />
                <span>✓</span>
              </span>
            </div>
          </div>,
          document.body
        )}
    </>
  );
});
