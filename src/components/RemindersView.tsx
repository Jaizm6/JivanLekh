import React, { useState } from 'react';
import { Bell, CheckCircle2, Circle, Plus, Repeat, Trash2 } from 'lucide-react';
import type { NoteItem, ReminderItem } from '../types/jivanlekh';
import { PageHeader } from './ui/PageHeader';
import { DateInputDDMMYYYY } from './ui/DateInputDDMMYYYY';
import { formatDateTime } from '../lib/dateFormat';
import { formatLocalIsoDate } from '../lib/taxonomyUtils';

interface Props {
  reminders: ReminderItem[];
  notes: NoteItem[];
  onCreateReminder: (item: {
    title: string;
    noteId: string | null;
    dueAt: string;
    repeat: ReminderItem['repeat'];
  }) => void;
  onToggleReminder: (id: string) => void;
  onSoftDeleteReminder: (id: string) => void;
  onOpenLinkedNote: (noteId: string) => void;
  onBack?: () => void;
  headerSlotEl?: HTMLElement | null;
}

export function RemindersView({
  reminders,
  notes,
  onCreateReminder,
  onToggleReminder,
  onSoftDeleteReminder,
  onOpenLinkedNote,
  headerSlotEl = null,
}: Props) {
  const [title, setTitle] = useState('');
  const [dueDateIso, setDueDateIso] = useState(() => {
    const d = new Date(Date.now() + 3600_000 * 2);
    d.setMinutes(0, 0, 0);
    return formatLocalIsoDate(d);
  });
  const [dueTime, setDueTime] = useState(() => {
    const d = new Date(Date.now() + 3600_000 * 2);
    d.setMinutes(0, 0, 0);
    return `${String(d.getHours()).padStart(2, '0')}:00`;
  });
  const [dateError, setDateError] = useState<string | null>(null);
  const [repeat, setRepeat] = useState<ReminderItem['repeat']>('none');
  const [noteId, setNoteId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');

  const noteTitleMap = new Map(notes.map((n) => [n.id, n.title || 'Untitled Note']));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDateIso)) {
      setDateError('Enter a valid date (DD-MM-YYYY).');
      return;
    }
    const timeMatch = /^(\d{2}):(\d{2})$/.exec(dueTime.trim());
    const hh = timeMatch ? Number(timeMatch[1]) : 9;
    const mm = timeMatch ? Number(timeMatch[2]) : 0;
    if (!timeMatch || hh > 23 || mm > 59) {
      setDateError('Enter a valid time (HH:MM, 00:00–23:59).');
      return;
    }
    const [y, m, d] = dueDateIso.split('-').map(Number);
    const localDue = new Date(y, m - 1, d, hh, mm, 0, 0);
    if (Number.isNaN(localDue.getTime())) {
      setDateError('Enter a valid date and time.');
      return;
    }
    setDateError(null);
    onCreateReminder({
      title: cleaned,
      noteId: noteId || null,
      dueAt: localDue.toISOString(),
      repeat,
    });
    setTitle('');
  };

  const q = searchQuery.trim().toLowerCase();
  const sorted = [...reminders]
    .filter((rem) => {
      if (statusFilter === 'pending' && rem.completed) return false;
      if (statusFilter === 'completed' && !rem.completed) return false;
      if (q && !rem.title.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return Date.parse(a.dueAt) - Date.parse(b.dueAt);
    });

  const headerNode = (
    <PageHeader
      compactSingleRow
      portalTarget={headerSlotEl}
      title="Reminders"
      count={sorted.length}
      search={{
        value: searchQuery,
        onChange: setSearchQuery,
        placeholder: 'Search reminders',
        ariaLabel: 'Search reminders',
      }}
      menuAriaLabel="Reminders options"
      menuSections={[
        {
          id: 'show',
          label: 'Show',
          items: (
            [
              { id: 'all', label: 'All' },
              { id: 'pending', label: 'Pending' },
              { id: 'completed', label: 'Completed' },
            ] as const
          ).map((opt) => ({
            id: `show_${opt.id}`,
            label: opt.label,
            role: 'menuitemradio' as const,
            checked: statusFilter === opt.id,
            onSelect: () => setStatusFilter(opt.id),
          })),
        },
      ]}
    />
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto jl-panel-bg">
      {headerSlotEl ? (
        headerNode
      ) : (
        <div className="px-2.5 h-12 flex items-center border-b border-[var(--jl-outline-variant)] shrink-0 sticky top-0 z-30 jl-panel-bg">
          {headerNode}
        </div>
      )}
      <div className="max-w-3xl w-full mx-auto flex flex-col">
        {statusFilter !== 'all' && (
          <div className="px-3.5 sm:px-5 pt-2 flex items-center">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className="h-7 px-2.5 rounded-full jl-tonal-chip border text-xs font-semibold inline-flex items-center gap-1"
            >
              <span>{statusFilter === 'pending' ? 'Pending' : 'Completed'}</span>
              <span aria-hidden="true">×</span>
            </button>
          </div>
        )}
        <div className="px-3.5 sm:px-5 py-4 space-y-5">
        {/* Add Reminder Form */}
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Reminder title…"
              className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Reminder
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <DateInputDDMMYYYY
                value={dueDateIso}
                onChange={(nextIso) => {
                  setDueDateIso(nextIso);
                  if (nextIso) setDateError(null);
                }}
                ariaLabel="Reminder date (DD-MM-YYYY)"
                testId="reminder-date-input"
                className="flex-1 min-w-0"
              />
              <input
                type="text"
                inputMode="numeric"
                aria-label="Reminder time (HH:MM)"
                data-testid="reminder-time-input"
                value={dueTime}
                placeholder="HH:MM"
                onChange={(e) => {
                  setDueTime(e.target.value);
                  setDateError(null);
                }}
                className="w-[70px] h-8.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-800 dark:text-slate-200 shrink-0"
              />
            </div>
            <select
              value={repeat}
              onChange={(e) => setRepeat(e.target.value as ReminderItem['repeat'])}
              className="h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="none">Does not repeat</option>
              <option value="daily">Repeats daily</option>
              <option value="weekly">Repeats weekly</option>
              <option value="monthly">Repeats monthly</option>
            </select>
            <select
              value={noteId}
              onChange={(e) => setNoteId(e.target.value)}
              className="h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="">No linked note</option>
              {notes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title || 'Untitled Note'}
                </option>
              ))}
            </select>
          </div>
          {dateError && (
            <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
              {dateError}
            </p>
          )}
        </form>

        {/* Reminders List */}
        {sorted.length === 0 ? (
          <div className="p-10 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-1.5">
            <Bell className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No active reminders
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add a reminder above and optionally link it to any note.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {sorted.map((rem) => {
              const isOverdue =
                !rem.completed && Date.parse(rem.dueAt) < Date.now();
              const linkedTitle = rem.noteId ? noteTitleMap.get(rem.noteId) : null;

              return (
                <div
                  key={rem.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => onToggleReminder(rem.id)}
                      aria-label={rem.completed ? 'Mark incomplete' : 'Mark complete'}
                      className="mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                    >
                      {rem.completed ? (
                        <CheckCircle2 className="w-4.5 h-4.5" />
                      ) : (
                        <Circle className="w-4.5 h-4.5 text-slate-400" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold ${
                          rem.completed
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {rem.title}
                      </p>
                      <div className="flex items-center flex-wrap gap-2 mt-1 text-xs tabular-nums">
                        <span
                          className={
                            isOverdue
                              ? 'text-rose-600 dark:text-rose-400 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {formatDateTime(rem.dueAt)}
                        </span>
                        {rem.repeat !== 'none' && (
                          <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                            · <Repeat className="w-3 h-3" /> {rem.repeat}
                          </span>
                        )}
                        {linkedTitle && rem.noteId && (
                          <button
                            type="button"
                            onClick={() => onOpenLinkedNote(rem.noteId!)}
                            className="text-emerald-600 dark:text-emerald-400 font-medium hover:underline"
                          >
                            · Open “{linkedTitle}”
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSoftDeleteReminder(rem.id)}
                    aria-label="Delete reminder"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
