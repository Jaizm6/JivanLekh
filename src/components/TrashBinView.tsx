import React, { useState } from 'react';
import { Bell, BookOpen, FileText, RotateCcw, Trash2 } from 'lucide-react';
import type { NotebookItem, NoteItem, ReminderItem } from '../types/jivanlekh';
import { getRemainingTrashDays } from '../lib/syncMerge';
import { formatDate } from '../lib/dateFormat';
import { stripLinkMarkers } from '../lib/linkMarker';
import { PageHeader } from './ui/PageHeader';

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
  headerSlotEl?: HTMLElement | null;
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
  headerSlotEl = null,
}: Props) {
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [pendingForeverDelete, setPendingForeverDelete] = useState<{
    kind: 'note' | 'notebook' | 'reminder';
    id: string;
    title: string;
  } | null>(null);
  const totalCount =
    deletedNotes.length + deletedNotebooks.length + deletedReminders.length;

  const headerNode = (
    <PageHeader
      compactSingleRow
      portalTarget={headerSlotEl}
      title="Bin"
      count={totalCount}
      menuAriaLabel="Bin options"
      menuSections={
        totalCount > 0
          ? [
              {
                id: 'bin_actions',
                label: 'Actions',
                items: [
                  {
                    id: 'empty_bin',
                    label: 'Empty Bin',
                    icon: <Trash2 className="w-3.5 h-3.5" />,
                    destructive: true,
                    onSelect: () => setConfirmEmpty(true),
                  },
                ],
              },
            ]
          : undefined
      }
    />
  );

  return (
    <div className="flex-1 flex flex-col overflow-y-auto jl-panel-bg">
      {headerSlotEl ? (
        headerNode
      ) : (
        <div className="px-2.5 h-12 flex items-center border-b border-[var(--jl-outline-variant)] shrink-0 sticky top-0 z-30 jl-panel-bg">
          {headerNode}
        </div>
      )}
      <div className="max-w-3xl w-full mx-auto flex flex-col">

        <div className="px-3.5 sm:px-5 py-4 space-y-4">
        {totalCount > 0 && confirmEmpty && (
          <div className="p-3 rounded-xl border border-[var(--jl-danger)]/40 bg-[var(--jl-surface-card)] flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-[var(--jl-heading)]">
              Permanently delete {totalCount} item{totalCount === 1 ? '' : 's'}?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onEmptyBin();
                  setConfirmEmpty(false);
                }}
                className="min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap"
              >
                Confirm Empty ({totalCount})
              </button>
              <button
                type="button"
                onClick={() => setConfirmEmpty(false)}
                className="min-h-[36px] px-3 rounded-lg border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-xs font-semibold text-[var(--jl-on-surface)]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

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
                      onClick={() =>
                        setPendingForeverDelete({
                          kind: 'notebook',
                          id: nb.id,
                          title: nb.name || 'Untitled Notebook',
                        })
                      }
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
              const preview = stripLinkMarkers(note.content).replace(/\s+/g, ' ').trim();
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
                        {note.deletedAt ? formatDate(note.deletedAt) : ''}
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
                      onClick={() =>
                        setPendingForeverDelete({
                          kind: 'note',
                          id: note.id,
                          title: note.title || 'Untitled Note',
                        })
                      }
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
                      onClick={() =>
                        setPendingForeverDelete({
                          kind: 'reminder',
                          id: rem.id,
                          title: rem.title || 'Untitled Reminder',
                        })
                      }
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

      {/* Permanent Delete Confirmation Modal */}
      {pendingForeverDelete && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/60 jl-backdrop-enter flex items-center justify-center p-4"
          onClick={() => setPendingForeverDelete(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xl space-y-3.5"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/70 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
                  Permanently delete &ldquo;{pendingForeverDelete.title}&rdquo;?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  This action cannot be undone and the {pendingForeverDelete.kind} will be permanently removed.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingForeverDelete(null)}
                className="h-8 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  if (pendingForeverDelete.kind === 'note') {
                    onHardDeleteNote(pendingForeverDelete.id);
                  } else if (pendingForeverDelete.kind === 'notebook') {
                    onHardDeleteNotebook(pendingForeverDelete.id);
                  } else {
                    onHardDeleteReminder(pendingForeverDelete.id);
                  }
                  setPendingForeverDelete(null);
                }}
                className="h-8 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-2xs transition-colors"
              >
                Delete Forever
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
