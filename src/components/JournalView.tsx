import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Folder,
  Lock,
  Plus,
  Search,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import type {
  JournalEntryType,
  NotebookItem,
  NoteColorId,
  NoteItem,
} from '../types/jivanlekh';
import {
  getCachedMetadataIndex,
  getFilteredJournalDayGroups,
  type MetadataIndex,
  type NoteMetadataRecord,
} from '../lib/metadataIndex';
import { getJournalMoodSpec } from '../lib/journalMood';
import { JournalMoodIcon } from './ui/JournalMoodIcon';
import {
  computeLocalDateKey,
  formatJournalDayHeader,
  formatJournalEntryTime,
  getJournalEntryTypeLabel,
} from '../lib/journalModel';
import { PageHeader } from './ui/PageHeader';
import { DateInputDDMMYYYY } from './ui/DateInputDDMMYYYY';

export interface JournalViewProps {
  notes: readonly NoteItem[];
  notebooks: readonly NotebookItem[];
  metadataIndex?: MetadataIndex;
  initialDateKey?: string | null;
  onOpenEntry: (noteId: string) => void;
  onCreateEntry: (dateKey?: string) => void;
  onOpenQuickLog: () => void;
  onBack: () => void;
  headerSlotEl?: HTMLElement | null;
}

const COLOR_BAR_HEX: Record<NoteColorId, string> = {
  red: '#DC2626',
  orange: '#EA580C',
  yellow: '#CA8A04',
  green: '#16A34A',
  blue: '#2563EB',
  purple: '#9333EA',
  gray: '#64748B',
};

const DAY_HEADER_EST_PX = 38;
const ENTRY_ROW_EST_PX = 62;
const GROUP_GAP_EST_PX = 14;
const OVERSCAN_PX = 420;

const ENTRY_TYPE_FILTERS: ReadonlyArray<{ id: 'all' | JournalEntryType; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'journal', label: 'Journal' },
  { id: 'quick', label: 'Quick' },
  { id: 'ops', label: 'Ops' },
];

function EntryTypeIcon({ entryType }: { entryType: JournalEntryType | null }) {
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
 * Lazy-loaded Journal page (PART 8B).
 * Reads exclusively from the in-memory metadata index (never scans note bodies)
 * and virtualizes day groups so 5,000+ entries open in under 100 ms.
 */
export function JournalView({
  notes,
  notebooks,
  metadataIndex: externalIndex,
  initialDateKey = null,
  onOpenEntry,
  onCreateEntry,
  onOpenQuickLog,
  onBack: _onBack,
  headerSlotEl = null,
}: JournalViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | JournalEntryType>('all');
  const [tagFilter, setTagFilter] = useState<string>('');
  const [fromDateKey, setFromDateKey] = useState<string>(initialDateKey || '');
  const [toDateKey, setToDateKey] = useState<string>(initialDateKey || '');
  const [showFilters, setShowFilters] = useState<boolean>(Boolean(initialDateKey));

  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(720);

  useEffect(() => {
    if (initialDateKey) {
      setFromDateKey(initialDateKey);
      setToDateKey(initialDateKey);
      setShowFilters(true);
    }
  }, [initialDateKey]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientHeight > 0) setViewportHeight(el.clientHeight);
    };
    measure();
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, []);

  const index = useMemo(
    () => externalIndex ?? getCachedMetadataIndex(notes),
    [externalIndex, notes]
  );

  const notebookNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (let i = 0; i < notebooks.length; i++) {
      if (!notebooks[i].deletedAt) {
        map.set(notebooks[i].id, notebooks[i].name);
      }
    }
    return map;
  }, [notebooks]);

  const availableTags = useMemo(() => {
    return Array.from(index.journalTagCounts.entries())
      .map(([key, count]) => ({
        key,
        name: index.journalTagDisplay.get(key) ?? key,
        count,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [index]);

  const dayGroups = useMemo(
    () =>
      getFilteredJournalDayGroups(index, {
        query: searchQuery,
        entryType: typeFilter,
        tagKey: tagFilter || null,
        fromDateKey: fromDateKey || null,
        toDateKey: toDateKey || null,
      }),
    [index, searchQuery, typeFilter, tagFilter, fromDateKey, toDateKey]
  );

  const totalFilteredEntries = useMemo(() => {
    let total = 0;
    for (let i = 0; i < dayGroups.length; i++) {
      total += dayGroups[i].entries.length;
    }
    return total;
  }, [dayGroups]);

  // Precompute prefix offsets for O(log N) day-group virtualization
  const layout = useMemo(() => {
    const offsets: number[] = new Array(dayGroups.length);
    const heights: number[] = new Array(dayGroups.length);
    let y = 0;
    for (let i = 0; i < dayGroups.length; i++) {
      const h =
        DAY_HEADER_EST_PX +
        dayGroups[i].entries.length * ENTRY_ROW_EST_PX +
        GROUP_GAP_EST_PX;
      offsets[i] = y;
      heights[i] = h;
      y += h;
    }
    return { offsets, heights, totalHeight: y };
  }, [dayGroups]);

  const visibleRange = useMemo(() => {
    const n = dayGroups.length;
    if (n === 0) return { start: 0, end: 0 };
    const topEdge = Math.max(0, scrollTop - OVERSCAN_PX);
    const bottomEdge = scrollTop + viewportHeight + OVERSCAN_PX;

    // Binary search first group whose bottom > topEdge
    let lo = 0;
    let hi = n - 1;
    let start = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (layout.offsets[mid] + layout.heights[mid] >= topEdge) {
        start = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }

    let end = start;
    while (end < n && layout.offsets[end] <= bottomEdge) {
      end += 1;
    }
    return { start, end: Math.min(n, Math.max(end, start + 1)) };
  }, [dayGroups.length, layout, scrollTop, viewportHeight]);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || typeFilter !== 'all' || tagFilter || fromDateKey || toDateKey
  );

  const clearFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setTagFilter('');
    setFromDateKey('');
    setToDateKey('');
  };

  const todayDateKey = computeLocalDateKey(new Date());
  const now = new Date();

  const renderEntryRow = (rec: NoteMetadataRecord) => {
    const timeText = formatJournalEntryTime(rec.time, rec.createdAt);
    const folderName = rec.notebookId ? notebookNameMap.get(rec.notebookId) : null;
    const typeLabel = getJournalEntryTypeLabel(rec.entryType);
    const barColor = rec.color ? COLOR_BAR_HEX[rec.color] : null;

    return (
      <div
        key={rec.id}
        role="button"
        tabIndex={0}
        data-testid="journal-entry-row"
        data-entry-type={rec.entryType ?? 'journal'}
        aria-label={`${typeLabel} entry: ${rec.headline}, ${timeText}`}
        onClick={() => onOpenEntry(rec.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenEntry(rec.id);
          }
        }}
        className="relative flex flex-col justify-center min-h-[54px] py-[7.5px] pl-[13px] pr-[14px] cursor-pointer hover:bg-[var(--jl-surface-container)]/55 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--jl-primary)] transition-colors"
      >
        {barColor && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-0 bottom-0 w-[3.5px]"
            style={{ backgroundColor: barColor }}
          />
        )}
        <div className="flex items-center gap-1.5 min-w-0">
          <EntryTypeIcon entryType={rec.entryType} />
          <span className="font-display text-[14px] font-medium tracking-[-0.01em] text-[var(--jl-heading)] leading-[18px] truncate min-w-0 flex-1">
            {rec.locked
              ? rec.title?.trim() || 'Vaulted journal entry'
              : rec.headline}
          </span>
          {rec.locked && (
            <Lock
              aria-label="Vaulted entry"
              className="w-3 h-3 text-[var(--jl-muted)] shrink-0"
            />
          )}
          {!rec.locked && (() => {
            const moodSpec = getJournalMoodSpec(rec.mood);
            if (!moodSpec) return null;
            return (
              <span
                title={`Mood: ${moodSpec.label}`}
                aria-label={`Mood: ${moodSpec.label}`}
                data-testid="journal-row-mood"
                style={{ color: moodSpec.color }}
                className="shrink-0 inline-flex items-center"
              >
                <JournalMoodIcon mood={moodSpec.id} className="w-3.5 h-3.5" />
              </span>
            );
          })()}
          <span className="text-[11px] font-medium text-[var(--jl-muted)] tabular-nums shrink-0">
            {timeText}
          </span>
        </div>

        <div className="mt-[6px] flex items-center flex-wrap gap-1.5 text-[11px] text-[var(--jl-muted)] min-w-0">
          <span className="font-semibold text-[var(--jl-on-surface)]/80">
            {typeLabel}
          </span>
          {folderName && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)] text-[10px] font-medium text-[var(--jl-on-surface)] max-w-[140px] truncate">
              <Folder className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{folderName}</span>
            </span>
          )}
          {rec.tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="px-1.5 py-0.5 rounded-md bg-[var(--jl-surface-container)] text-[10px] font-medium text-[var(--jl-muted)]"
            >
              #{tag}
            </span>
          ))}
          {rec.tags.length > 3 && (
            <span className="text-[10px] text-[var(--jl-muted)]">
              +{rec.tags.length - 3}
            </span>
          )}
        </div>
      </div>
    );
  };

  const journalHeaderNode = (
    <PageHeader
      compactSingleRow
      portalTarget={headerSlotEl}
      title="Journal"
      count={totalFilteredEntries}
      primaryActionDisplay="responsive-pill"
      primaryAction={{
        label: 'New entry',
        shortLabel: 'New',
        icon: <Plus className="w-4 h-4 stroke-[2.2]" />,
        onClick: () => onCreateEntry(todayDateKey),
        ariaLabel: 'New journal entry for today',
      }}
      search={{
        value: searchQuery,
        onChange: setSearchQuery,
        placeholder: 'Search journal entries, tags, or dates…',
        ariaLabel: 'Search journal entries',
      }}
      menuAriaLabel="Journal options"
      menuSections={[
        {
          id: 'actions',
          label: 'Actions',
          items: [
            {
              id: 'quick_log',
              label: 'Quick Log',
              icon: <Zap className="w-3.5 h-3.5" />,
              onSelect: onOpenQuickLog,
            },
          ],
        },
        {
          id: 'filters',
          label: 'Filters',
          items: [
            {
              id: 'toggle_filters',
              label: showFilters ? 'Hide date & tag filters' : 'Show date & tag filters',
              onSelect: () => setShowFilters((v) => !v),
            },
            ...(hasActiveFilters
              ? [
                  {
                    id: 'clear_filters',
                    label: 'Clear all filters',
                    onSelect: clearFilters,
                  },
                ]
              : []),
          ],
        },
      ]}
    />
  );

  return (
    <div
      data-testid="journal-view"
      data-stitch-zone="craft"
      className="flex-1 flex flex-col min-w-0 h-full jl-panel-bg overflow-hidden"
    >
      {headerSlotEl ? (
        journalHeaderNode
      ) : (
        <div className="px-2.5 h-12 flex items-center border-b border-[var(--jl-outline-variant)] shrink-0 sticky top-0 z-30 jl-panel-bg">
          {journalHeaderNode}
        </div>
      )}

      {/* Quick search & filter controls */}
      <div className="shrink-0 px-3 pt-2 pb-2 border-b border-[var(--jl-outline-variant)] space-y-2 bg-[var(--jl-surface)]">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search
              aria-hidden="true"
              className="w-3.5 h-3.5 text-[var(--jl-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="search"
              data-testid="journal-search-input"
              aria-label="Search journal entries"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search journal entries, tags, or dates…"
              className="w-full min-h-[40px] pl-8 pr-8 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-xs text-[var(--jl-heading)] placeholder:text-[var(--jl-muted)] focus:outline-2 focus:outline-[var(--jl-primary)]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear journal search"
                onClick={() => setSearchQuery('')}
                className="w-7 h-7 rounded-full flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--jl-muted)] hover:text-[var(--jl-heading)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold shrink-0 transition-colors ${
              showFilters || fromDateKey || toDateKey || tagFilter
                ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)] border-[var(--jl-primary)]/40'
                : 'bg-[var(--jl-surface-card)] text-[var(--jl-on-surface)] border-[var(--jl-outline-variant)]'
            }`}
          >
            Filters
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {ENTRY_TYPE_FILTERS.map((opt) => {
            const active = typeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`journal-type-filter-${opt.id}`}
                aria-pressed={active}
                onClick={() => setTypeFilter(opt.id)}
                className={`min-h-[34px] px-3 rounded-full text-xs font-semibold border shrink-0 transition-colors ${
                  active
                    ? 'bg-[var(--jl-primary)] text-[var(--jl-on-primary)] border-[var(--jl-primary)]'
                    : 'bg-[var(--jl-surface-card)] text-[var(--jl-on-surface)] border-[var(--jl-outline-variant)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-[34px] px-2.5 text-xs font-semibold text-[var(--jl-primary)] shrink-0"
            >
              Reset
            </button>
          )}
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
            <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--jl-muted)]">
              <span>From (DD-MM-YYYY)</span>
              <DateInputDDMMYYYY
                value={fromDateKey}
                onChange={setFromDateKey}
                ariaLabel="Filter from date (DD-MM-YYYY)"
                testId="journal-filter-from"
                compact
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--jl-muted)]">
              <span>To (DD-MM-YYYY)</span>
              <DateInputDDMMYYYY
                value={toDateKey}
                onChange={setToDateKey}
                ariaLabel="Filter to date (DD-MM-YYYY)"
                testId="journal-filter-to"
                compact
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--jl-muted)]">
              <span>Tag</span>
              <select
                data-testid="journal-filter-tag"
                aria-label="Filter by tag"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-lg border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-xs text-[var(--jl-heading)]"
              >
                <option value="">All tags</option>
                {availableTags.map((t) => (
                  <option key={t.key} value={t.key}>
                    #{t.name} ({t.count})
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      {/* Virtualized day-group list */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        data-testid="journal-scroll-container"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pt-2.5 pb-20"
      >
        {dayGroups.length === 0 ? (
          <div className="my-8 p-6 rounded-[16px] border-[0.5px] border-[var(--jl-outline-variant)] bg-[var(--jl-list-surface)] text-center space-y-3">
            <BookOpen className="w-6 h-6 mx-auto text-[var(--jl-muted)]" aria-hidden="true" />
            <p className="text-sm font-semibold text-[var(--jl-heading)]">
              {hasActiveFilters
                ? 'No journal entries match your filters.'
                : 'No journal entries yet.'}
            </p>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => onCreateEntry(todayDateKey)}
                className="min-h-[44px] px-4 rounded-full bg-[var(--jl-primary)] text-[var(--jl-on-primary)] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>New entry</span>
              </button>
              <button
                type="button"
                onClick={onOpenQuickLog}
                className="min-h-[44px] px-4 rounded-full border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[var(--jl-heading)] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Zap className="w-4 h-4 text-[var(--jl-primary)]" />
                <span>Quick Log</span>
              </button>
            </div>
          </div>
        ) : (
          <div
            data-testid="journal-virtual-spacer"
            className="relative w-full"
            style={{ height: `${layout.totalHeight}px` }}
          >
            {dayGroups.slice(visibleRange.start, visibleRange.end).map((group, relIdx) => {
              const idx = visibleRange.start + relIdx;
              const header = formatJournalDayHeader(group.dateKey, now);
              return (
                <section
                  key={group.dateKey}
                  data-testid="journal-day-group"
                  data-date-key={group.dateKey}
                  aria-label={`${header.fullLabel}, ${header.weekday}`}
                  className="absolute left-0 right-0"
                  style={{ top: `${layout.offsets[idx]}px` }}
                >
                  <div className="px-1 pb-1.5 flex items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <h2 className="font-display text-xs font-extrabold text-[var(--jl-heading)] tabular-nums truncate">
                        {header.fullLabel}
                      </h2>
                      <span className="text-[11px] font-medium text-[var(--jl-muted)] shrink-0">
                        {header.weekday}
                      </span>
                    </div>
                    <span className="text-[11px] font-medium text-[var(--jl-muted)] tabular-nums shrink-0">
                      {group.entries.length}
                    </span>
                  </div>

                  <div className="rounded-[16px] border-[0.5px] border-[var(--jl-outline-variant)] bg-[var(--jl-list-surface)] overflow-hidden divide-y-[2px] divide-[var(--jl-outline-variant)]/50">
                    {group.entries.map(renderEntryRow)}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Subtle floating Quick Log button */}
      <button
        type="button"
        onClick={onOpenQuickLog}
        data-testid="journal-fab-quick-log"
        aria-label="Quick Log"
        className="fixed bottom-[calc(1.25rem+var(--jl-safe-bottom))] right-[calc(1.25rem+var(--jl-safe-right))] z-30 min-h-[48px] px-4 rounded-full bg-[var(--jl-primary)] text-[var(--jl-on-primary)] shadow-lg inline-flex items-center gap-1.5 text-xs font-bold active:scale-[0.96] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
      >
        <Zap className="w-4 h-4" aria-hidden="true" />
        <span>Quick Log</span>
      </button>
    </div>
  );
}
