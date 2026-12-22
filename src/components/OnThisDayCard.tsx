import React, { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  History,
  Lock,
  Terminal,
  Zap,
} from 'lucide-react';
import type { JournalEntryType } from '../types/jivanlekh';
import type { OnThisDayYearGroup } from '../lib/metadataIndex';
import { formatDate } from '../lib/dateFormat';
import { formatJournalEntryTime } from '../lib/journalModel';

export interface OnThisDayCardProps {
  groups: readonly OnThisDayYearGroup[];
  onOpenEntry: (noteId: string) => void;
  onHide?: () => void;
}

function SmallTypeIcon({ entryType }: { entryType: JournalEntryType }) {
  if (entryType === 'quick') {
    return (
      <Zap
        aria-hidden="true"
        className="w-3.5 h-3.5 shrink-0 text-[var(--jl-primary)]"
      />
    );
  }
  if (entryType === 'ops') {
    return (
      <Terminal
        aria-hidden="true"
        className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400"
      />
    );
  }
  return (
    <BookOpen
      aria-hidden="true"
      className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400"
    />
  );
}

/**
 * Lazy-loaded "On This Day" card rendered at the top of the Journal page.
 * Shows entries from the same day & month in earlier years, grouped newest year first.
 * Vaulted entries strictly show "Vaulted entry" with the year until unlocked.
 */
export function OnThisDayCard({ groups, onOpenEntry, onHide }: OnThisDayCardProps) {
  const [expanded, setExpanded] = useState(true);

  if (groups.length === 0) return null;

  let totalEntries = 0;
  for (let i = 0; i < groups.length; i++) {
    totalEntries += groups[i].entries.length;
  }

  return (
    <section
      data-testid="on-this-day-card"
      aria-label="On This Day"
      className="mb-3 rounded-[16px] border-[0.5px] border-[var(--jl-outline-variant)] bg-[var(--jl-list-surface)] overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--jl-outline-variant)]/60">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="min-h-[44px] flex-1 min-w-0 flex items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-[var(--jl-primary)] rounded-lg"
        >
          <History
            aria-hidden="true"
            className="w-4 h-4 shrink-0 text-[var(--jl-primary)]"
          />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-xs font-extrabold text-[var(--jl-heading)] leading-tight truncate">
              On This Day
            </h2>
            <p className="text-[11px] text-[var(--jl-muted)] tabular-nums">
              {totalEntries} {totalEntries === 1 ? 'entry' : 'entries'} from earlier years
            </p>
          </div>
          {expanded ? (
            <ChevronUp aria-hidden="true" className="w-4 h-4 text-[var(--jl-muted)] shrink-0" />
          ) : (
            <ChevronDown aria-hidden="true" className="w-4 h-4 text-[var(--jl-muted)] shrink-0" />
          )}
        </button>

        {onHide && (
          <button
            type="button"
            onClick={onHide}
            data-testid="on-this-day-hide-btn"
            className="min-h-[44px] min-w-[44px] px-2 rounded-lg text-[11px] font-semibold text-[var(--jl-muted)] hover:text-[var(--jl-heading)] hover:bg-[var(--jl-surface-container)] shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--jl-primary)]"
          >
            Hide
          </button>
        )}
      </div>

      {expanded && (
        <div className="divide-y-[2px] divide-[var(--jl-outline-variant)]/40">
          {groups.map((yearGroup) => (
            <div
              key={yearGroup.year}
              data-testid="on-this-day-year-group"
              data-year={yearGroup.year}
              className="px-3 py-2 space-y-1"
            >
              <div className="flex items-baseline justify-between gap-2 px-1">
                <span className="font-display text-[11px] font-extrabold text-[var(--jl-heading)] tabular-nums">
                  {yearGroup.year}
                </span>
                <span className="text-[10px] text-[var(--jl-muted)] tabular-nums">
                  {formatDate(yearGroup.entries[0].dateKey)}
                </span>
              </div>

              <div className="space-y-1">
                {yearGroup.entries.map((entry) => {
                  const isVaulted = entry.locked;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      data-testid="on-this-day-entry"
                      data-locked={isVaulted ? 'true' : 'false'}
                      onClick={() => onOpenEntry(entry.id)}
                      className="w-full min-h-[44px] px-2.5 py-1.5 rounded-xl flex items-center gap-2 text-left hover:bg-[var(--jl-surface-container)]/60 focus-visible:outline-2 focus-visible:outline-[var(--jl-primary)] transition-colors"
                    >
                      {isVaulted ? (
                        <Lock
                          aria-label="Vaulted entry"
                          className="w-3.5 h-3.5 shrink-0 text-[var(--jl-muted)]"
                        />
                      ) : (
                        <SmallTypeIcon entryType={entry.entryType} />
                      )}

                      <span className="text-xs font-medium text-[var(--jl-heading)] truncate flex-1 min-w-0">
                        {isVaulted ? 'Vaulted entry' : entry.label}
                      </span>

                      {!isVaulted && entry.opsDevice && (
                        <span className="px-1.5 py-0.5 rounded-md border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-[10px] font-medium text-[var(--jl-on-surface)] max-w-[110px] truncate shrink-0">
                          {entry.opsDevice}
                        </span>
                      )}

                      <span className="text-[11px] text-[var(--jl-muted)] tabular-nums shrink-0">
                        {isVaulted
                          ? String(entry.year)
                          : formatJournalEntryTime(entry.time, entry.dateKey)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
