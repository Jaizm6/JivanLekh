import React, { useState } from 'react';
import { ArrowLeft, Bell, BookOpen, FileText, RotateCcw, Trash2 } from 'lucide-react';
import type { NotebookItem, NoteItem, ReminderItem } from '../types/jivanlekh';
import { getRemainingTrashDays } from '../lib/syncMerge';

interface Props {
  deletedNotes: NoteItem[];
  deletedNotebooks: NotebookItem[];
  deletedReminders: ReminderItem[];
  onRestoreNote: (id: string) => void;
  onHardDeleteNote: (id: string) => void;
  onRestoreNotebook: (id: string) => void;
  onHardDeleteNotebook: (id: string) => void;
  onRestoreReminder: (id: string) => void;
  onHardDeleteReminder: (id: string) => void;
  onEmptyBin: () => void;
  onBack?: () => void;
}

export function TrashBinView({
  deletedNotes,
  deletedNotebooks,
  deletedReminders,
  onRestoreNote,
  onHardDeleteNote,
  onRestoreNotebook,
  onHardDeleteNotebook,
  onRestoreReminder,
  onHardDeleteReminder,
  onEmptyBin,
  onBack,
}: Props) {
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const totalCount =
    deletedNotes.length + deletedNotebooks.length + deletedReminders.length;

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Back to notes"
                  title="Back"
                  className="w-8 h-8 -ml-1.5 rounded-full hover:bg-slate-200/75 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 inline-flex items-center justify-center transition active:scale-95 shrink-0"
                >
                  <ArrowLeft className="w-4.5 h-4.5" />
                </button>
              )}
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                Bin · 30-Day Recovery
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Deleted notes and notebooks remain recoverable for 30 days across synced devices before auto-purging.
            </p>
          </div>

          {totalCount > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              {confirmEmpty ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onEmptyBin();
                      setConfirmEmpty(false);
                    }}
                    className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Confirm Empty ({totalCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmEmpty(false)}
                    className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmEmpty(true)}
                  className="h-8 px-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Empty Bin
                </button>
              )}
            </div>
          )}
        </div>

        {totalCount === 0 ? (
          <div className="p-10 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-1.5">
            <Trash2 className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Bin is empty
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Deleted notes and notebooks stay here for 30 days so you can restore them anytime.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {deletedNotebooks.map((nb) => {
              const daysLeft = getRemainingTrashDays(nb.deletedAt);
              return (
                <div
                  key={nb.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8.5 h-8.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {nb.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        Notebook · Auto-purges in {daysLeft}{' '}
                        {daysLeft === 1 ? 'day' : 'days'}
                      </p>
                    </div>
                  </div>

                  <div className="pl-11 sm:pl-0 flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRestoreNotebook(nb.id)}
                      className="h-7.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => onHardDeleteNotebook(nb.id)}
                      className="h-7.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-rose-300 hover:text-rose-600 text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap"
                    >
                      Delete Forever
                    </button>
                  </div>
                </div>
              );
            })}

            {deletedNotes.map((note) => {
              const daysLeft = getRemainingTrashDays(note.deletedAt);
              const preview = note.content.replace(/\s+/g, ' ').trim();
              return (
                <div
                  key={note.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8.5 h-8.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {note.title || 'Untitled Note'}
                      </p>
                      {preview && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                          {preview}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums mt-1">
                        Note · Deleted{' '}
                        {note.deletedAt
                          ? new Date(note.deletedAt).toLocaleDateString()
                          : ''}
                        {' · '}Auto-purges in {daysLeft}{' '}
                        {daysLeft === 1 ? 'day' : 'days'}
                      </p>
                    </div>
                  </div>

                  <div className="pl-11 sm:pl-0 flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRestoreNote(note.id)}
                      className="h-7.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => onHardDeleteNote(note.id)}
                      className="h-7.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-rose-300 hover:text-rose-600 text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap"
                    >
                      Delete Forever
                    </button>
                  </div>
                </div>
              );
            })}

            {deletedReminders.map((rem) => {
              const daysLeft = getRemainingTrashDays(rem.deletedAt);
              return (
                <div
                  key={rem.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8.5 h-8.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                      <Bell className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {rem.title}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums mt-0.5">
                        Reminder · Auto-purges in {daysLeft}{' '}
                        {daysLeft === 1 ? 'day' : 'days'}
                      </p>
                    </div>
                  </div>

                  <div className="pl-11 sm:pl-0 flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRestoreReminder(rem.id)}
                      className="h-7.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => onHardDeleteReminder(rem.id)}
                      className="h-7.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-rose-300 hover:text-rose-600 text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap"
                    >
                      Delete Forever
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
