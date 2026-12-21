import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Hash, Plus } from 'lucide-react';
import type { NoteItem, TagItem } from '../../types/jivanlekh';
import {
  getCachedTagMetadataIndex,
  queryTagAutocomplete,
  type TagMetadataIndex,
} from '../../lib/tagIndex';

export interface TagAutocompleteInputProps {
  value?: string;
  onValueChange?: (value: string) => void;
  existingTags: readonly TagItem[];
  notes: readonly NoteItem[];
  tagIndex?: TagMetadataIndex;
  excludeTags?: readonly string[];
  onSelectTag: (tagName: string, info: { created: boolean }) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  clearOnSelect?: boolean;
  dropdownDirection?: 'auto' | 'up' | 'down';
  className?: string;
  inputClassName?: string;
  size?: 'compact' | 'md';
}

type AutocompleteRow =
  | { kind: 'existing'; key: string; name: string; count: number }
  | { kind: 'create'; key: string; name: string };

/**
 * Compact tag autocomplete input with metadata-only prefix-first suggestions,
 * recent-tag suggestions when empty, `#typed` creation row, and Up/Down/Enter/Tab/Esc keys.
 * Automatically flips upward above the software keyboard on small screens.
 */
export function TagAutocompleteInput({
  value,
  onValueChange,
  existingTags,
  notes,
  tagIndex: providedIndex,
  excludeTags = [],
  onSelectTag,
  placeholder = '+ tag',
  ariaLabel = 'Add tag',
  disabled = false,
  autoFocus = false,
  clearOnSelect = true,
  dropdownDirection = 'auto',
  className = '',
  inputClassName = '',
  size = 'compact',
}: TagAutocompleteInputProps) {
  const [internalValue, setInternalValue] = useState('');
  const draft = value !== undefined ? value : internalValue;
  const setDraft = (next: string) => {
    if (value === undefined) {
      setInternalValue(next);
    }
    onValueChange?.(next);
  };

  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [resolvedUpward, setResolvedUpward] = useState(
    dropdownDirection === 'up'
  );
  const userNavigatedRef = useRef(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxId = useId();

  const tagIndex = useMemo(
    () => providedIndex ?? getCachedTagMetadataIndex(existingTags, notes),
    [providedIndex, existingTags, notes]
  );

  const queryRes = useMemo(
    () => queryTagAutocomplete(tagIndex, draft, excludeTags, 6),
    [tagIndex, draft, excludeTags]
  );

  const rows: AutocompleteRow[] = useMemo(() => {
    const items: AutocompleteRow[] = queryRes.suggestions.map((entry) => ({
      kind: 'existing',
      key: `existing_${entry.key}`,
      name: entry.name,
      count: entry.count,
    }));
    if (queryRes.canCreate && queryRes.createName) {
      items.push({
        kind: 'create',
        key: `create_${queryRes.createName.toLowerCase()}`,
        name: queryRes.createName,
      });
    }
    return items;
  }, [queryRes]);

  const computeDropdownPlacement = () => {
    if (dropdownDirection === 'up') {
      setResolvedUpward(true);
      return;
    }
    if (dropdownDirection === 'down') {
      setResolvedUpward(false);
      return;
    }
    const el = inputRef.current;
    if (!el || typeof window === 'undefined') {
      setResolvedUpward(false);
      return;
    }
    const rect = el.getBoundingClientRect();
    const vv = window.visualViewport;
    const visibleBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const spaceBelow = visibleBottom - rect.bottom;
    const spaceAbove = rect.top - (vv ? vv.offsetTop : 0);
    setResolvedUpward(spaceBelow < 210 && spaceAbove > spaceBelow);
  };

  useEffect(() => {
    if (!isOpen) return;
    computeDropdownPlacement();
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const onResize = () => computeDropdownPlacement();
    const onPointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    vv?.addEventListener('resize', onResize);
    vv?.addEventListener('scroll', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      vv?.removeEventListener('resize', onResize);
      vv?.removeEventListener('scroll', onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, dropdownDirection]);

  useEffect(() => {
    if (rows.length === 0) {
      setActiveIndex(-1);
    } else if (activeIndex >= rows.length || activeIndex < 0) {
      setActiveIndex(0);
    }
  }, [rows.length, activeIndex]);

  const commitSelection = (row: AutocompleteRow) => {
    onSelectTag(row.name, { created: row.kind === 'create' });
    userNavigatedRef.current = false;
    if (clearOnSelect) {
      setDraft('');
    } else {
      setDraft(row.name);
    }
    setIsOpen(false);
  };

  const handleInputFocus = () => {
    if (disabled) return;
    userNavigatedRef.current = false;
    setActiveIndex(rows.length > 0 ? 0 : -1);
    setIsOpen(true);
    computeDropdownPlacement();
    if (typeof inputRef.current?.scrollIntoView === 'function') {
      try {
        inputRef.current.scrollIntoView({ block: 'nearest' });
      } catch {
        // Ignore in minimal DOM environments
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
        return;
      }
      if (rows.length > 0) {
        userNavigatedRef.current = true;
        setActiveIndex((cur) => (cur + 1) % rows.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(Math.max(0, rows.length - 1));
        return;
      }
      if (rows.length > 0) {
        userNavigatedRef.current = true;
        setActiveIndex((cur) => (cur - 1 + rows.length) % rows.length);
      }
      return;
    }

    if (e.key === 'Enter') {
      const targetRow =
        isOpen && activeIndex >= 0 && rows[activeIndex] ? rows[activeIndex] : null;
      if (targetRow && (draft.trim().length > 0 || userNavigatedRef.current)) {
        e.preventDefault();
        commitSelection(targetRow);
        return;
      }
      if (isOpen && targetRow && userNavigatedRef.current) {
        e.preventDefault();
        commitSelection(targetRow);
        return;
      }
      if (draft.trim().length > 0) {
        e.preventDefault();
        const exact = queryRes.exactMatch;
        if (exact) {
          onSelectTag(exact.name, { created: false });
        } else if (queryRes.canCreate && queryRes.createName) {
          onSelectTag(queryRes.createName, { created: true });
        }
        if (clearOnSelect) setDraft('');
        setIsOpen(false);
      }
      return;
    }

    if (e.key === 'Tab' && isOpen && rows.length > 0) {
      if (draft.trim().length > 0 || userNavigatedRef.current) {
        const targetRow = rows[Math.max(0, activeIndex)] ?? rows[0];
        if (targetRow) {
          e.preventDefault();
          commitSelection(targetRow);
        }
      } else {
        setIsOpen(false);
      }
    }
  };

  const sizeClass =
    size === 'md'
      ? 'min-h-[44px] h-11 px-3 text-xs rounded-xl'
      : 'h-7 px-2 text-xs rounded-lg';

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isOpen && rows.length > 0}
        aria-controls={isOpen && rows.length > 0 ? listboxId : undefined}
        aria-activedescendant={
          isOpen && activeIndex >= 0 && rows[activeIndex]
            ? `${listboxId}-opt-${activeIndex}`
            : undefined
        }
        aria-label={ariaLabel}
        value={draft}
        disabled={disabled}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onFocus={handleInputFocus}
        onChange={(e) => {
          setDraft(e.target.value);
          userNavigatedRef.current = false;
          setIsOpen(true);
          setActiveIndex(0);
        }}
        onKeyDown={handleKeyDown}
        className={`border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-[var(--jl-on-surface)] placeholder:text-[var(--jl-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--jl-primary)] ${sizeClass} ${inputClassName}`}
      />

      {isOpen && rows.length > 0 && !disabled && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Tag suggestions"
          className={`absolute left-0 min-w-[200px] w-max max-w-[280px] max-h-[212px] overflow-y-auto overscroll-contain rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] shadow-xl py-1 z-[110] ${
            resolvedUpward ? 'bottom-full mb-1' : 'top-full mt-1'
          }`}
        >
          {rows.map((row, idx) => {
            const highlighted = idx === activeIndex;
            return (
              <button
                key={row.key}
                id={`${listboxId}-opt-${idx}`}
                type="button"
                role="option"
                aria-selected={highlighted}
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => commitSelection(row)}
                className={`w-full min-h-[32px] px-2.5 py-1 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                  highlighted
                    ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)] font-semibold'
                    : 'text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                }`}
              >
                {row.kind === 'create' ? (
                  <span className="inline-flex items-center gap-1.5 min-w-0 font-semibold text-[var(--jl-primary)]">
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Create &ldquo;#{row.name}&rdquo;</span>
                  </span>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1 min-w-0">
                      <Hash
                        className="w-3 h-3 shrink-0 opacity-70"
                        aria-hidden="true"
                      />
                      <span className="truncate">{row.name}</span>
                    </span>
                    <span
                      className="text-[11px] font-bold tabular-nums shrink-0"
                      style={{ color: 'var(--jl-muted)' }}
                    >
                      {row.count}
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
