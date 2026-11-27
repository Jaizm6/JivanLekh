import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  LayoutList,
  Lock,
  Pin,
  Plus,
  Rows3,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { NotebookItem, NoteColorId, NoteItem } from '../types/jivanlekh';
import {
  extractNoteProgress,
  formatExpenseAmount,
} from '../lib/expenseParser';
import { stripInlineFormatting } from '../lib/inlineRichText';
import { NOTE_COLORS } from './Sidebar';

export type NoteSortOrder = 'updated' | 'created' | 'title';

interface Props {
  heading: string;
  notes: NoteItem[];
  notebooks: NotebookItem[];
  selectedNoteId: string | null;
  searchQuery: string;
  sortBy: NoteSortOrder;
  compact: boolean;
  hideNoteTitle?: boolean;
  privacyMode?: boolean;
  onToggleCompact: () => void;
  onSortChange: (sort: NoteSortOrder) => void;
  onSearchChange: (q: string) => void;
  onSelectNote: (id: string) => void;
  onCreateNote: () => void;
  onSoftDeleteNote: (id: string) => void;
  onBack?: () => void;
}

function formatDateCompact(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function getColorDot(color?: NoteColorId | null): string | null {
  if (!color) return null;
  return NOTE_COLORS.find((c) => c.id === color)?.dotClass ?? null;
}

/** Crisp geometric Indian Rupee (₹) vector icon so small indicator badges remain razor-sharp. */
function RupeeIcon({ className = 'w-3 h-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M3.5 2.9H12.5M3.5 6.2H12.5M5.5 2.9C8.9 2.9 10.1 4.5 10.1 6.2C10.1 8.2 8.5 9.5 5.3 9.5H4.2L10.7 13.7"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface ProgressPillProps {
  variant: 'expense' | 'checklist';
  percent: number;
  title: string;
  compact?: boolean;
  currency?: string;
  checked: number;
  total: number;
}

function ProgressPill({
  variant,
  percent,
  title,
  compact = false,
  currency = '₹',
  checked,
  total,
}: ProgressPillProps) {
  const clampedPct = Math.min(100, Math.max(0, percent));
  const isExpense = variant === 'expense';

  return (
    <div
      title={title}
      className="inline-flex flex-col items-stretch shrink-0 select-none"
    >
      {/* Sleek progress bar directly above the pill */}
      <div
        aria-hidden="true"
        className={`rounded-full overflow-hidden ${
          compact ? 'mx-[3px] mb-[2px] h-[2.5px]' : 'mx-1 mb-[2.5px] h-[3px]'
        } ${
          isExpense
            ? 'bg-orange-100/80 dark:bg-orange-950/70 ring-[0.75px] ring-orange-300/70 dark:ring-orange-800/70'
            : 'bg-emerald-50/90 dark:bg-emerald-950/70 ring-[0.75px] ring-emerald-300/75 dark:ring-emerald-800/70'
        }`}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            isExpense
              ? 'bg-[#F07818] dark:bg-orange-400'
              : 'bg-[#0FA054] dark:bg-emerald-400'
          }`}
          style={{ width: `${clampedPct}%` }}
        />
      </div>

      {/* Soft rounded tonal pill */}
      <span
        className={`rounded-full border inline-flex items-center justify-center font-bold tabular-nums leading-none transition-colors ${
          compact
            ? 'h-[16px] px-[5px] gap-[2px] text-[10px]'
            : 'h-[18px] px-1.5 gap-0.5 text-[10.5px]'
        } ${
          isExpense
            ? 'bg-[#FFE2C2] dark:bg-orange-950/70 border-[#F7CCA0]/80 dark:border-orange-800/60 text-[#B4400A] dark:text-orange-200'
            : 'bg-[#D7F5E4] dark:bg-emerald-950/65 border-[#B7E9CE]/80 dark:border-emerald-800/60 text-slate-900 dark:text-emerald-100'
        }`}
      >
        {isExpense ? (
          currency === '₹' ? (
            <RupeeIcon
              className={
                compact
                  ? 'w-[10px] h-[10px] shrink-0 text-[#B4400A] dark:text-orange-300'
                  : 'w-[11px] h-[11px] shrink-0 text-[#B4400A] dark:text-orange-300'
              }
            />
          ) : (
            <span className="font-extrabold leading-none">{currency}</span>
          )
        ) : (
          <Check
            className={
              compact
                ? 'w-2.5 h-2.5 stroke-[2.8] shrink-0 text-[#0E934E] dark:text-emerald-400'
                : 'w-[11px] h-[11px] stroke-[2.8] shrink-0 text-[#0E934E] dark:text-emerald-400'
            }
          />
        )}
        <span>
          {checked}/{total}
        </span>
      </span>
    </div>
  );
}

export function NoteList({
  heading,
  notes,
  notebooks,
  selectedNoteId,
  searchQuery,
  sortBy,
  compact,
  hideNoteTitle = false,
  privacyMode = false,
  onToggleCompact,
  onSortChange,
  onSearchChange,
  onSelectNote,
  onCreateNote,
  onSoftDeleteNote,
  onBack,
}: Props) {
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const notebookNameMap = new Map(notebooks.map((nb) => [nb.id, nb.name]));

  useEffect(() => {
    if (!sortMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [sortMenuOpen]);

  const pinnedNotes = notes.filter((n) => n.pinned);
  const regularNotes = notes.filter((n) => !n.pinned);

  const renderSectionControls = () => (
    <div className="flex items-center gap-1 shrink-0">
      <div ref={sortMenuRef} className="relative">
        <button
          type="button"
          onClick={() => setSortMenuOpen((v) => !v)}
          aria-label="Sort notes"
          title={`Sort by: ${sortBy}`}
          className={`w-6.5 h-6.5 rounded-md flex items-center justify-center transition-colors ${
            sortMenuOpen
              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
              : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
        </button>

        {sortMenuOpen && (
          <div className="absolute right-0 top-full mt-1 w-36 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 z-40">
            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Sort By
            </div>
            {(
              [
                { id: 'updated', label: 'Last Edited' },
                { id: 'created', label: 'Date Created' },
                { id: 'title', label: 'Title (A–Z)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onSortChange(opt.id);
                  setSortMenuOpen(false);
                }}
                className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between transition-colors ${
                  sortBy === opt.id
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span>{opt.label}</span>
                {sortBy === opt.id && <Check className="w-3 h-3" />}
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onToggleCompact}
        title={
          compact
            ? 'Switch to Detailed note cards'
            : 'Switch to Compact note rows'
        }
        aria-label="Toggle compact note list"
        className={`w-6.5 h-6.5 rounded-md flex items-center justify-center transition-colors ${
          compact
            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
            : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200'
        }`}
      >
        {compact ? (
          <LayoutList className="w-3.5 h-3.5" />
        ) : (
          <Rows3 className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );

  return (
    <div className="w-full md:w-76 lg:w-80 border-r border-slate-200 dark:border-slate-800 jl-border bg-slate-50/60 dark:bg-slate-950 jl-surface-secondary flex flex-col h-full shrink-0">
      <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 jl-border bg-white dark:bg-slate-900 jl-surface space-y-1.5">
        {onBack ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Back to All Notes"
                  title="Back to All Notes"
                  className="w-7 h-7 -ml-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center transition active:scale-95 shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {heading}
                </h2>
              </div>
              <button
                type="button"
                onClick={onCreateNote}
                className="h-7.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 shadow-2xs"
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search in Notes"
                className="w-full h-8 pl-8.5 pr-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/90 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/80 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="w-5 h-5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search in Notes"
                className="w-full h-8 pl-8 pr-7 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/90 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/80 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="w-5 h-5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onCreateNote}
              className="h-8 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {notes.length === 0 ? (
          <>
            <div className="px-3 py-1 border-b border-slate-200/70 dark:border-slate-800/80 bg-slate-50/90 dark:bg-zinc-900/50 flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                ALL
              </span>
              {renderSectionControls()}
            </div>
            <div className="p-6 text-center space-y-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No notes match this view.
              </p>
              <button
                type="button"
                onClick={onCreateNote}
                className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                Create your first note
              </button>
            </div>
          </>
        ) : (
          notes.map((note, idx) => {
            const active = selectedNoteId === note.id;
            const nbName = note.notebookId
              ? notebookNameMap.get(note.notebookId)
              : null;
            const colorDot = getColorDot(note.color);
            const progress = note.locked
              ? {}
              : extractNoteProgress(note.content);
            const checkPct = progress.checklist
              ? Math.round(
                  (progress.checklist.checked / progress.checklist.total) * 100
                )
              : 0;
            const expPct = progress.expense
              ? progress.expense.totalAmount > 0
                ? Math.round(
                    (progress.expense.settledAmount /
                      progress.expense.totalAmount) *
                      100
                  )
                : Math.round(
                    (progress.expense.checked / progress.expense.total) * 100
                  )
              : 0;

            const isFirstPinned = pinnedNotes.length > 0 && idx === 0;
            const isFirstAll =
              (pinnedNotes.length === 0 && idx === 0) ||
              (pinnedNotes.length > 0 && idx === pinnedNotes.length);

            const sectionHeader = isFirstPinned ? (
              <div className="sticky top-0 z-10 px-3 py-1 border-b border-slate-200/80 dark:border-slate-800 bg-slate-100/85 dark:bg-zinc-900/90 backdrop-blur-xs flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  PINNED
                </span>
                {renderSectionControls()}
              </div>
            ) : isFirstAll ? (
              <div className="sticky top-0 z-10 px-3 py-1 border-b border-slate-200/80 dark:border-slate-800 bg-slate-100/85 dark:bg-zinc-900/90 backdrop-blur-xs flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  ALL
                </span>
                {pinnedNotes.length === 0 ? (
                  renderSectionControls()
                ) : (
                  <span className="text-[10.5px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums">
                    {regularNotes.length}
                  </span>
                )}
              </div>
            ) : null;

            if (compact) {
              return (
                <React.Fragment key={note.id}>
                  {sectionHeader}
                  <div
                    onClick={() => onSelectNote(note.id)}
                    className={`group min-h-9.5 py-1 pl-3 pr-1.5 border-b border-slate-200/60 dark:border-slate-800/70 cursor-pointer flex items-center justify-between gap-1.5 transition-colors border-l-[3px] ${
                      active
                        ? 'border-l-emerald-600 bg-emerald-50/85 dark:bg-emerald-950/35'
                        : 'border-l-transparent hover:bg-white/80 dark:hover:bg-slate-900/70'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      {colorDot && (
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${colorDot}`}
                        />
                      )}
                      {note.pinned && (
                        <Pin className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                      {note.favorite && (
                        <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                      )}
                      {note.locked && (
                        <Lock className="w-3 h-3 text-slate-500 shrink-0" />
                      )}
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {hideNoteTitle ? '••••••••' : note.title || 'Untitled Note'}
                      </h3>
                    </div>

                    {/* Compact progress pills with top progress bar */}
                    {(progress.expense || progress.checklist) && (
                      <div className="flex items-center gap-[3px] shrink-0">
                        {progress.expense && (
                          <ProgressPill
                            variant="expense"
                            compact
                            percent={expPct}
                            currency={progress.expense.currency}
                            checked={progress.expense.checked}
                            total={progress.expense.total}
                            title={`Expense (${progress.expense.checked}/${progress.expense.total}): ${formatExpenseAmount(
                              progress.expense.settledAmount,
                              progress.expense.currency
                            )} / ${formatExpenseAmount(
                              progress.expense.totalAmount,
                              progress.expense.currency
                            )}`}
                          />
                        )}
                        {progress.checklist && (
                          <ProgressPill
                            variant="checklist"
                            compact
                            percent={checkPct}
                            checked={progress.checklist.checked}
                            total={progress.checklist.total}
                            title={`Checklist: ${progress.checklist.checked}/${progress.checklist.total} (${checkPct}%)`}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            }

            const preview = note.locked
              ? 'AES-256-GCM Encrypted Vault Note'
              : stripInlineFormatting(note.content)
                  .replace(/<!--[\s\S]*?-->/g, ' ')
                  .replace(/:::[\w-]+[^\n]*|:::|```[\w-]*|\$\$/g, ' ')
                  .replace(/[#>*`[\]]/g, '')
                  .replace(/\s+/g, ' ')
                  .trim();

            return (
              <React.Fragment key={note.id}>
                {sectionHeader}
                <div
                  onClick={() => onSelectNote(note.id)}
                  className={`group pl-3 pr-1.5 py-2 border-b border-slate-200/70 dark:border-slate-800/80 cursor-pointer transition-colors border-l-[3px] ${
                    active
                      ? 'border-l-emerald-600 bg-emerald-50/80 dark:bg-emerald-950/35'
                      : 'border-l-transparent hover:bg-white/80 dark:hover:bg-slate-900/70'
                  }`}
                >
                  {/* Title row + flush-right progress indicators */}
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      {colorDot && (
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${colorDot}`}
                        />
                      )}
                      {note.pinned && (
                        <Pin className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                      {note.favorite && (
                        <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                      )}
                      {note.locked && (
                        <Lock className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                      )}
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {hideNoteTitle ? '••••••••' : note.title || 'Untitled Note'}
                      </h3>
                    </div>

                    {(progress.expense || progress.checklist) && (
                      <div className="flex items-center gap-[3px] shrink-0">
                        {progress.expense && (
                          <ProgressPill
                            variant="expense"
                            compact
                            percent={expPct}
                            currency={progress.expense.currency}
                            checked={progress.expense.checked}
                            total={progress.expense.total}
                            title={`Expense: ${formatExpenseAmount(
                              progress.expense.settledAmount,
                              progress.expense.currency
                            )} / ${formatExpenseAmount(
                              progress.expense.totalAmount,
                              progress.expense.currency
                            )}`}
                          />
                        )}

                        {progress.checklist && (
                          <ProgressPill
                            variant="checklist"
                            compact
                            percent={checkPct}
                            checked={progress.checklist.checked}
                            total={progress.checklist.total}
                            title={`Checklist: ${progress.checklist.checked}/${progress.checklist.total} (${checkPct}%)`}
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {/* Full-width 1-line description */}
                  {preview && (
                    <p
                      className={`text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5 pr-1 leading-snug transition-all ${
                        privacyMode ? 'blur-xs group-hover:blur-none select-none' : ''
                      }`}
                    >
                      {preview}
                    </p>
                  )}

                  {/* Metadata row + subtle hover delete action */}
                  <div className="mt-1 flex items-center justify-between gap-1.5">
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate tabular-nums min-w-0 flex-1">
                      {formatDateCompact(note.updatedAt)}
                      {nbName ? ` · ${nbName}` : ''}
                      {note.tags.length > 0
                        ? ` · ${note.tags.map((t) => `#${t}`).join(' ')}`
                        : ''}
                    </p>

                    <button
                      type="button"
                      aria-label="Move note to Bin"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSoftDeleteNote(note.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-slate-400 hover:text-rose-600 transition-opacity shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>
    </div>
  );
}
