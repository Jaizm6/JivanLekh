import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Plus,
  Sparkles,
} from 'lucide-react';
import type { NoteItem, ReminderItem } from '../types/jivanlekh';
import { formatLocalIsoDate, toLocalIsoDateKey } from '../lib/taxonomyUtils';
import { PageHeader } from './ui/PageHeader';

interface Props {
  notes: NoteItem[];
  reminders: ReminderItem[];
  onOpenOrCreateDayNote: (isoDate: string) => void;
  onOpenNote: (noteId: string) => void;
  onBack: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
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
];

export function formatIsoDateLocal(d: Date): string {
  return formatLocalIsoDate(d);
}

export function DayNotesCalendarView({
  notes,
  reminders,
  onOpenOrCreateDayNote,
  onOpenNote,
  onBack,
}: Props) {
  const todayIso = useMemo(() => formatIsoDateLocal(new Date()), []);
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [selectedIso, setSelectedIso] = useState<string>(todayIso);
  const [showFullMonth, setShowFullMonth] = useState(false);

  const year = cursorDate.getFullYear();
  const month = cursorDate.getMonth();

  // Map YYYY-MM-DD -> Day Note & Notes created/updated on that date
  const { dayNoteByIso, notesByIso, remindersByIso } = useMemo(() => {
    const dayMap = new Map<string, NoteItem>();
    const activityMap = new Map<string, NoteItem[]>();
    const remMap = new Map<string, ReminderItem[]>();

    for (const n of notes) {
      if (n.deletedAt) continue;
      if (n.dayDate) {
        dayMap.set(n.dayDate, n);
      } else {
        const titleDate = /^(\d{4}-\d{2}-\d{2})\b/.exec(n.title.trim());
        if (titleDate) {
          dayMap.set(titleDate[1], n);
        }
      }
      const createdDay =
        toLocalIsoDateKey(n.dayDate) || toLocalIsoDateKey(n.createdAt);
      if (createdDay) {
        const list = activityMap.get(createdDay) ?? [];
        list.push(n);
        activityMap.set(createdDay, list);
      }
    }

    for (const r of reminders) {
      if (r.deletedAt) continue;
      const dueDay = toLocalIsoDateKey(r.dueAt);
      if (dueDay) {
        const list = remMap.get(dueDay) ?? [];
        list.push(r);
        remMap.set(dueDay, list);
      }
    }

    return {
      dayNoteByIso: dayMap,
      notesByIso: activityMap,
      remindersByIso: remMap,
    };
  }, [notes, reminders]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { iso: string | null; dayNum: number | null }[] = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push({ iso: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, dayNum: d });
    }
    return cells;
  }, [year, month]);

  const selectedDayNote = dayNoteByIso.get(selectedIso) ?? null;
  const selectedDayNotes = notesByIso.get(selectedIso) ?? [];
  const selectedDayReminders = remindersByIso.get(selectedIso) ?? [];

  return (
    <div
      data-stitch-zone="craft"
      className="flex-1 flex flex-col min-w-0 h-full jl-panel-bg overflow-y-auto"
    >
      <PageHeader
        title="Day Notes"
        count={notes.filter((n) => !n.deletedAt).length}
        subtitle="Select any date to view or write that day's journal entry."
        primaryAction={{
          label: 'Today',
          icon: <Sparkles className="w-3.5 h-3.5" />,
          onClick: () => onOpenOrCreateDayNote(todayIso),
          ariaLabel: `Open today (${todayIso})`,
        }}
        menuSections={[
          {
            id: 'view',
            label: 'View',
            items: [
              {
                id: 'view_week',
                label: 'Week strip',
                role: 'menuitemradio',
                checked: !showFullMonth,
                onSelect: () => setShowFullMonth(false),
              },
              {
                id: 'view_month',
                label: 'Full month',
                role: 'menuitemradio',
                checked: showFullMonth,
                onSelect: () => setShowFullMonth(true),
              },
            ],
          },
        ]}
        menuAriaLabel="Calendar options"
      />

      {/* Main Content Grid */}
      <div className="p-3 sm:p-5 max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Compact Week Strip + Collapsible Month Calendar Card */}
        <div className="lg:col-span-7 rounded-2xl border jl-panel-card jl-stitch-box p-3.5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {MONTHS[month]} {year}
              </h3>
              <button
                type="button"
                onClick={() => setShowFullMonth((v) => !v)}
                className={`h-6.5 px-2.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 transition-colors shrink-0 ${
                  showFullMonth
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-emerald-700'
                }`}
              >
                <Calendar className="w-3 h-3" />
                <span>{showFullMonth ? 'Week' : 'Month'}</span>
              </button>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label={showFullMonth ? 'Previous month' : 'Previous week'}
                onClick={() => {
                  if (showFullMonth) {
                    setCursorDate(new Date(year, month - 1, 1));
                  } else {
                    const base = new Date(`${selectedIso}T12:00:00`);
                    base.setDate(base.getDate() - 7);
                    const nextIso = formatLocalIsoDate(base);
                    setSelectedIso(nextIso);
                    setCursorDate(base);
                  }
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl border border-[var(--jl-outline-variant)] flex items-center justify-center hover:bg-[var(--jl-surface-container)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCursorDate(now);
                  setSelectedIso(todayIso);
                }}
                className="min-h-[44px] px-3 rounded-xl border border-[var(--jl-outline-variant)] text-xs font-semibold hover:bg-[var(--jl-surface-container)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
              >
                Today
              </button>
              <button
                type="button"
                aria-label={showFullMonth ? 'Next month' : 'Next week'}
                onClick={() => {
                  if (showFullMonth) {
                    setCursorDate(new Date(year, month + 1, 1));
                  } else {
                    const base = new Date(`${selectedIso}T12:00:00`);
                    base.setDate(base.getDate() + 7);
                    const nextIso = formatLocalIsoDate(base);
                    setSelectedIso(nextIso);
                    setCursorDate(base);
                  }
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl border border-[var(--jl-outline-variant)] flex items-center justify-center hover:bg-[var(--jl-surface-container)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-400">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-0.5">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {(showFullMonth
              ? calendarCells
              : (() => {
                  const anchor = new Date(`${selectedIso}T12:00:00`);
                  const sunday = new Date(anchor);
                  sunday.setDate(anchor.getDate() - anchor.getDay());
                  return Array.from({ length: 7 }, (_, i) => {
                    const d = new Date(sunday);
                    d.setDate(sunday.getDate() + i);
                    const iso = formatLocalIsoDate(d);
                    return { iso, dayNum: d.getDate() };
                  });
                })()
            ).map((cell, idx) => {
              if (!cell.iso || !cell.dayNum) {
                return <div key={`empty_${idx}`} className="h-11" />;
              }
              const hasDayNote = dayNoteByIso.has(cell.iso);
              const activityCount = (notesByIso.get(cell.iso) ?? []).length;
              const remCount = (remindersByIso.get(cell.iso) ?? []).length;
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedIso;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedIso(cell.iso!)}
                  onDoubleClick={() => onOpenOrCreateDayNote(cell.iso!)}
                  className={`h-11 rounded-xl border p-1 flex flex-col items-center justify-between m3-spring ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 ring-1 ring-emerald-500/40'
                      : isToday
                        ? 'border-amber-400 bg-amber-50/50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                        : 'border-slate-200/70 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <span className="text-xs font-bold tabular-nums">
                    {cell.dayNum}
                  </span>
                  <div className="flex items-center gap-1">
                    {hasDayNote && (
                      <span
                        title="Day Note exists"
                        className="w-1.5 h-1.5 rounded-full bg-emerald-500"
                      />
                    )}
                    {activityCount > 0 && (
                      <span
                        title={`${activityCount} note(s)`}
                        className="w-1.5 h-1.5 rounded-full bg-sky-500"
                      />
                    )}
                    {remCount > 0 && (
                      <span
                        title={`${remCount} reminder(s)`}
                        style={{ backgroundColor: 'var(--jl-accent)' }}
                        className="w-1.5 h-1.5 rounded-full"
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date Detail Card */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Selected Date
              </span>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {selectedIso}
              </h3>
            </div>

            <button
              type="button"
              onClick={() => onOpenOrCreateDayNote(selectedIso)}
              className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {selectedDayNote ? (
                <>
                  <FileText className="w-3.5 h-3.5" />
                  <span>Open Day Note</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Day Note</span>
                </>
              )}
            </button>
          </div>

          {selectedDayNote ? (
            <div className="p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 space-y-1.5">
              <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                {selectedDayNote.title}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-4 whitespace-pre-line">
                {selectedDayNote.content.slice(0, 240) || 'Empty day note'}
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              No dedicated Day Note created for {selectedIso} yet. Click
              &ldquo;Create Day Note&rdquo; to generate a structured daily
              template with tasks and logs.
            </p>
          )}

          {/* Reminders due on this date */}
          {selectedDayReminders.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                Reminders Due ({selectedDayReminders.length})
              </div>
              {selectedDayReminders.map((r) => (
                <div
                  key={r.id}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    {r.completed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    )}
                    <span
                      className={
                        r.completed
                          ? 'line-through text-slate-400'
                          : 'font-medium text-slate-800 dark:text-slate-200'
                      }
                    >
                      {r.title}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Notes created on this date */}
          <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
              Notes Created on {selectedIso} ({selectedDayNotes.length})
            </div>
            {selectedDayNotes.length === 0 ? (
              <p className="text-xs text-slate-400">No notes created on this day.</p>
            ) : (
              selectedDayNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onOpenNote(n.id)}
                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left text-xs flex items-center justify-between gap-2"
                >
                  <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                    {n.title || 'Untitled Note'}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {new Date(n.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
