import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownWideNarrow,
  ArrowUp,
  ArrowUpNarrowWide,
  Check,
  MoreVertical,
  Plus,
  Search,
  X,
} from 'lucide-react';

export interface PageHeaderMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  checked?: boolean;
  role?: 'menuitem' | 'menuitemradio' | 'menuitemcheckbox';
  disabled?: boolean;
  destructive?: boolean;
  badge?: string | number;
  /** Keep menu open after selection (useful for toggling sort direction or preview styles). */
  keepOpen?: boolean;
  onSelect: () => void;
}

export interface PageHeaderMenuSection {
  id: string;
  label: string;
  layout?: 'list' | 'chips';
  headerAccessory?: React.ReactNode;
  items: PageHeaderMenuItem[];
  renderCustomContent?: (closeMenu: () => void) => React.ReactNode;
}

export interface PageHeaderSortOption {
  id: string;
  label: string;
}

export interface PageHeaderSortControl {
  options: PageHeaderSortOption[];
  value: string;
  onChange: (value: string) => void;
  direction?: 'asc' | 'desc';
  onDirectionChange?: (direction: 'asc' | 'desc') => void;
  ariaLabel?: string;
}

export interface PageHeaderSearch {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  suggestionsSlot?: React.ReactNode;
  onFocus?: () => void;
  onBlur?: () => void;
}

export interface PageHeaderActiveFilter {
  label: string;
  onClear: () => void;
  clearAriaLabel?: string;
}

export interface PageHeaderPrimaryAction {
  label: string;
  shortLabel?: string;
  icon?: React.ReactNode;
  onClick: () => void;
  ariaLabel?: string;
  disabled?: boolean;
}

export interface PageHeaderProps {
  title: string;
  count?: number | string;
  subtitle?: string;
  prefix?: React.ReactNode;
  primaryAction?: PageHeaderPrimaryAction;
  actions?: React.ReactNode;
  sortControl?: PageHeaderSortControl;
  menuSections?: PageHeaderMenuSection[];
  menuAriaLabel?: string;
  search?: PageHeaderSearch;
  activeFilter?: PageHeaderActiveFilter | null;
  belowSlot?: React.ReactNode;
  className?: string;
  /** Compact single-row header (title + muted count, round 34px buttons, expandable search). */
  compactSingleRow?: boolean;
  /** Controls primaryAction display in compactSingleRow: 'icon' (round +), 'pill' (+ Label), or 'responsive-pill' (icon <360px, + Label >=360px). */
  primaryActionDisplay?: 'icon' | 'pill' | 'responsive-pill';
}

/**
 * Shared flat PageHeader (no filled bar or card slab).
 * Default: Row 1 title/actions, Row 2 search, Row 3 active filter chip.
 * compactSingleRow: Single row with title + count, round search icon (expands search on tap), icon-only +, Sort, and ⋮.
 */
export function PageHeader({
  title,
  count,
  subtitle,
  prefix,
  primaryAction,
  actions,
  sortControl,
  menuSections,
  menuAriaLabel = 'More options',
  search,
  activeFilter,
  belowSlot,
  className = '',
  compactSingleRow = false,
  primaryActionDisplay = 'icon',
}: PageHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const sortContainerRef = useRef<HTMLDivElement | null>(null);
  const internalSearchInputRef = useRef<HTMLInputElement | null>(null);
  const menuId = useId();
  const sortMenuId = useId();

  const hasMenu = Boolean(menuSections && menuSections.length > 0);
  const hasSort = Boolean(sortControl && sortControl.options.length > 0);

  const assignSearchInputRef = (node: HTMLInputElement | null) => {
    internalSearchInputRef.current = node;
    if (!search?.inputRef) return;
    if (typeof search.inputRef === 'function') {
      search.inputRef(node);
    } else {
      (search.inputRef as React.MutableRefObject<HTMLInputElement | null>).current = node;
    }
  };

  useEffect(() => {
    if (compactSingleRow && searchOpen) {
      internalSearchInputRef.current?.focus();
    }
  }, [compactSingleRow, searchOpen]);

  useEffect(() => {
    if (!menuOpen && !sortOpen && !(compactSingleRow && searchOpen)) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        menuOpen &&
        menuContainerRef.current &&
        !menuContainerRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
      if (
        sortOpen &&
        sortContainerRef.current &&
        !sortContainerRef.current.contains(target)
      ) {
        setSortOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setSortOpen(false);
        if (compactSingleRow && searchOpen) {
          setSearchOpen(false);
        }
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen, sortOpen, compactSingleRow, searchOpen]);

  if (compactSingleRow) {
    const renderSortAndMenu = () => (
      <>
        {hasSort && sortControl && (
          <div ref={sortContainerRef} className="relative shrink-0">
            <button
              type="button"
              data-testid="header-sort-btn"
              aria-label={
                sortControl.ariaLabel ??
                (sortControl.direction
                  ? `Sort options (${sortControl.direction === 'asc' ? 'ascending' : 'descending'})`
                  : 'Sort options')
              }
              aria-haspopup="menu"
              aria-expanded={sortOpen}
              aria-controls={sortOpen ? sortMenuId : undefined}
              onClick={() => {
                setMenuOpen(false);
                setSortOpen((v) => !v);
              }}
              className={`relative w-[34px] h-[34px] rounded-full border border-[var(--jl-outline-variant)] inline-flex items-center justify-center transition-colors before:content-[''] before:absolute before:-inset-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)] ${
                sortOpen
                  ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)]'
                  : 'bg-[var(--jl-surface-card)] text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
              }`}
            >
              <span
                aria-hidden="true"
                data-testid="sort-direction-arrow"
                data-direction={sortControl.direction ?? 'desc'}
                className="inline-flex items-center justify-center"
              >
                {sortControl.direction === 'asc' ? (
                  <ArrowUpNarrowWide className="w-4 h-4 stroke-[2]" />
                ) : (
                  <ArrowDownWideNarrow className="w-4 h-4 stroke-[2]" />
                )}
              </span>
            </button>

            {sortOpen && (
              <div
                id={sortMenuId}
                role="menu"
                aria-label={sortControl.ariaLabel ?? 'Sort options'}
                className="absolute right-0 top-full mt-1.5 w-52 max-w-[calc(100vw-24px)] rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] shadow-xl py-1.5 z-[90] m3-page-enter"
              >
                <div role="group" aria-label="Sort by">
                  <div className="px-3 py-1">
                    <span
                      className="text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: 'var(--jl-muted)' }}
                    >
                      Sort by
                    </span>
                  </div>
                  {sortControl.options.map((opt) => {
                    const active = sortControl.value === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          sortControl.onChange(opt.id);
                          setSortOpen(false);
                        }}
                        className={`w-full min-h-[40px] px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--jl-primary)] ${
                          active
                            ? 'jl-tonal-chip font-semibold'
                            : 'text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {sortControl.direction && sortControl.onDirectionChange && (
                  <div
                    role="group"
                    aria-label="Order"
                    className="mt-1 pt-1 border-t border-[var(--jl-outline-variant)]"
                  >
                    <div className="px-3 py-1">
                      <span
                        className="text-[10px] font-bold uppercase tracking-wider"
                        style={{ color: 'var(--jl-muted)' }}
                      >
                        Order
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 px-3 py-1">
                      {(
                        [
                          { id: 'asc' as const, label: 'Ascending', Icon: ArrowUp },
                          { id: 'desc' as const, label: 'Descending', Icon: ArrowDown },
                        ]
                      ).map(({ id, label, Icon }) => {
                        const active = sortControl.direction === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            onClick={() => {
                              sortControl.onDirectionChange!(id);
                              setSortOpen(false);
                            }}
                            className={`flex-1 min-h-[34px] px-2 rounded-full border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--jl-primary)] ${
                              active
                                ? 'jl-tonal-chip border-[var(--jl-primary)]'
                                : 'border-[var(--jl-outline-variant)] bg-transparent text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                            }`}
                          >
                            <Icon className="w-3 h-3 shrink-0" />
                            <span>{label === 'Ascending' ? 'Asc' : 'Desc'}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {hasMenu && (
          <div ref={menuContainerRef} className="relative shrink-0">
            <button
              type="button"
              data-testid="header-menu-btn"
              aria-label={menuAriaLabel}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls={menuOpen ? menuId : undefined}
              onClick={() => {
                setSortOpen(false);
                setMenuOpen((v) => !v);
              }}
              className={`relative w-[34px] h-[34px] rounded-full border border-[var(--jl-outline-variant)] inline-flex items-center justify-center transition-colors before:content-[''] before:absolute before:-inset-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)] ${
                menuOpen
                  ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)]'
                  : 'bg-[var(--jl-surface-card)] text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
              }`}
            >
              <MoreVertical className="w-4 h-4 stroke-[2]" />
            </button>

            {menuOpen && (
              <div
                id={menuId}
                role="menu"
                aria-label={menuAriaLabel}
                className="absolute right-0 top-full mt-1.5 w-64 max-w-[calc(100vw-24px)] max-h-[72vh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] shadow-xl py-1.5 z-[90] m3-page-enter"
              >
                {menuSections!.map((section, sectionIdx) => (
                  <div
                    key={section.id}
                    role="group"
                    aria-label={section.label}
                    className={
                      sectionIdx > 0
                        ? 'mt-1 pt-1 border-t border-[var(--jl-outline-variant)]'
                        : ''
                    }
                  >
                    <div className="px-3 py-1 flex items-center justify-between gap-2">
                      <span
                        className="text-[10px] font-bold uppercase tracking-wider"
                        style={{ color: 'var(--jl-muted)' }}
                      >
                        {section.label}
                      </span>
                      {section.headerAccessory}
                    </div>

                    {section.layout === 'chips' ? (
                      <div className="px-3 py-1.5 flex flex-wrap gap-1.5">
                        {section.items.map((item) => {
                          const itemRole =
                            item.role ??
                            (typeof item.checked === 'boolean'
                              ? 'menuitemradio'
                              : 'menuitem');
                          return (
                            <button
                              key={item.id}
                              type="button"
                              role={itemRole}
                              aria-checked={
                                itemRole === 'menuitemradio' ||
                                itemRole === 'menuitemcheckbox'
                                  ? Boolean(item.checked)
                                  : undefined
                              }
                              disabled={item.disabled}
                              onClick={() => {
                                item.onSelect();
                                if (!item.keepOpen) {
                                  setMenuOpen(false);
                                }
                              }}
                              className={`min-h-[34px] px-2.5 py-1 rounded-full border text-[11.5px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--jl-primary)] ${
                                item.checked
                                  ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)] border-[var(--jl-primary)]'
                                  : 'bg-transparent border-[var(--jl-outline-variant)] text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                              }`}
                            >
                              {item.icon && (
                                <span className="shrink-0 opacity-85">
                                  {item.icon}
                                </span>
                              )}
                              <span>{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      section.items.map((item) => {
                        const itemRole =
                          item.role ??
                          (typeof item.checked === 'boolean'
                            ? 'menuitemradio'
                            : 'menuitem');
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role={itemRole}
                            aria-checked={
                              itemRole === 'menuitemradio' ||
                              itemRole === 'menuitemcheckbox'
                                ? Boolean(item.checked)
                                : undefined
                            }
                            disabled={item.disabled}
                            onClick={() => {
                              item.onSelect();
                              if (!item.keepOpen) {
                                setMenuOpen(false);
                              }
                            }}
                            className={`w-full min-h-[40px] px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--jl-primary)] ${
                              item.destructive
                                ? 'text-[var(--jl-danger)] hover:bg-[var(--jl-surface-container)] font-semibold'
                                : item.checked
                                  ? 'jl-tonal-chip font-semibold'
                                  : 'text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              {item.icon && (
                                <span className="shrink-0 opacity-85">
                                  {item.icon}
                                </span>
                              )}
                              <span className="truncate">{item.label}</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 shrink-0">
                              {item.badge !== undefined && (
                                <span className="text-[10.5px] font-bold tabular-nums opacity-75">
                                  {item.badge}
                                </span>
                              )}
                              {item.checked && <Check className="w-3.5 h-3.5" />}
                            </span>
                          </button>
                        );
                      })
                    )}
                    {section.renderCustomContent?.(() => setMenuOpen(false))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </>
    );

    return (
      <div
        data-testid="page-header"
        data-compact-single-row="true"
        className={`relative flex items-center gap-1.5 min-w-0 w-full ${className}`}
      >
        {search && searchOpen ? (
          <div
            data-testid="header-search-expanded"
            className="relative flex items-center flex-1 min-w-0 h-9"
          >
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--jl-muted)' }}
            />
            <input
              ref={assignSearchInputRef}
              data-page-header-search=""
              type="text"
              value={search.value}
              onChange={(e) => search.onChange(e.target.value)}
              onFocus={search.onFocus}
              onBlur={search.onBlur}
              placeholder={search.placeholder}
              aria-label={search.ariaLabel ?? search.placeholder}
              className="w-full h-9 pl-9 pr-16 rounded-full border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[13px] text-[var(--jl-on-surface)] placeholder:text-[var(--jl-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--jl-primary)] transition-colors"
            />
            <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
              {search.value && (
                <button
                  type="button"
                  onClick={() => search.onChange('')}
                  aria-label="Clear search"
                  className="w-7 h-7 rounded-full hover:bg-[var(--jl-surface-container)] text-[var(--jl-muted)] flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--jl-primary)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                data-testid="header-search-close-btn"
                onClick={() => setSearchOpen(false)}
                aria-label="Close search"
                className="relative w-7 h-7 rounded-full hover:bg-[var(--jl-surface-container)] text-[var(--jl-on-surface)] flex items-center justify-center before:content-[''] before:absolute before:-inset-1 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--jl-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {search.suggestionsSlot}
          </div>
        ) : (
          <>
            <div className="flex items-baseline gap-1 min-w-0 flex-1 pl-0.5">
              {prefix}
              <h1
                data-testid="page-header-title"
                className="font-display text-[17px] min-[360px]:text-[19px] tracking-tight leading-tight whitespace-nowrap shrink-0"
                style={{
                  fontWeight: 'var(--jl-title-weight, 700)',
                  color: 'var(--jl-heading)',
                }}
              >
                {title}
              </h1>
              {count !== undefined && (
                <span
                  data-testid="page-header-count"
                  aria-label={`${count} items`}
                  className="text-[12.5px] font-medium tabular-nums shrink-0 whitespace-nowrap"
                  style={{ color: 'var(--jl-muted)' }}
                >
                  · {count}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {actions}
              {search && (
                <button
                  type="button"
                  data-testid="header-search-btn"
                  aria-label={search.ariaLabel ?? 'Search notes'}
                  aria-expanded={searchOpen}
                  onClick={() => {
                    setMenuOpen(false);
                    setSortOpen(false);
                    setSearchOpen(true);
                  }}
                  className="relative w-[34px] h-[34px] rounded-full border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] inline-flex items-center justify-center transition-colors before:content-[''] before:absolute before:-inset-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
                >
                  <Search className="w-4 h-4 stroke-[2]" />
                  {search.value && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[var(--jl-primary)]"
                    />
                  )}
                </button>
              )}

              {primaryAction && (
                <button
                  type="button"
                  data-testid="header-new-btn"
                  disabled={primaryAction.disabled}
                  onClick={primaryAction.onClick}
                  title={primaryAction.ariaLabel ?? primaryAction.label}
                  aria-label={primaryAction.ariaLabel ?? primaryAction.label}
                  className={`relative h-[34px] rounded-full jl-primary-btn inline-flex items-center justify-center shrink-0 whitespace-nowrap disabled:opacity-45 before:content-[''] before:absolute before:-inset-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)] ${
                    primaryActionDisplay === 'pill'
                      ? 'px-3 gap-1 text-xs font-bold'
                      : primaryActionDisplay === 'responsive-pill'
                        ? 'w-[34px] min-[360px]:w-auto min-[360px]:px-3 gap-1 text-xs font-bold'
                        : 'w-[34px]'
                  }`}
                >
                  {primaryAction.icon ?? <Plus className="w-4 h-4 stroke-[2.2]" />}
                  {primaryActionDisplay === 'pill' && (
                    <span>{primaryAction.label}</span>
                  )}
                  {primaryActionDisplay === 'responsive-pill' && (
                    <span className="hidden min-[360px]:inline">{primaryAction.label}</span>
                  )}
                </button>
              )}

              {renderSortAndMenu()}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <header
      data-testid="page-header"
      className={`shrink-0 px-3 sm:px-5 pt-2.5 pb-2 border-b border-[var(--jl-outline-variant)] jl-stitch-divider space-y-2 min-w-0 ${className}`}
    >
      {/* Row 1: Page Title + Count (Left) | Compact New + 36px Sort & ⋮ Menu w/ 44px hit areas (Right) */}
      <div className="min-h-[44px] flex items-center justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
          {prefix}
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="flex items-baseline gap-1.5 min-w-0 overflow-hidden">
              <h1
                data-testid="page-header-title"
                className="font-display text-[18px] min-[360px]:text-[20px] sm:text-[22px] tracking-tight leading-tight whitespace-nowrap shrink-0 max-w-full truncate"
                style={{
                  fontWeight: 'var(--jl-title-weight, 800)',
                  color: 'var(--jl-heading)',
                }}
              >
                {title}
              </h1>
              {count !== undefined && (
                <span
                  data-testid="page-header-count"
                  aria-label={`${count} items`}
                  className="hidden min-[360px]:inline text-[13px] sm:text-[14px] font-bold tabular-nums shrink-0"
                  style={{ color: 'var(--jl-muted)' }}
                >
                  · {count}
                </span>
              )}
            </div>
            {subtitle && (
              <p
                className="text-xs leading-snug truncate mt-0.5"
                style={{ color: 'var(--jl-muted)' }}
              >
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {actions}
          {primaryAction && (
            <button
              type="button"
              data-testid="header-new-btn"
              disabled={primaryAction.disabled}
              onClick={primaryAction.onClick}
              aria-label={primaryAction.ariaLabel ?? primaryAction.label}
              className="relative min-h-[36px] h-9 px-2.5 min-[360px]:px-2.5 sm:px-3.5 rounded-xl jl-primary-btn text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-45 before:content-[''] before:absolute before:-inset-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
            >
              {primaryAction.icon ?? <Plus className="w-4 h-4 shrink-0" />}
              {primaryAction.shortLabel ? (
                <>
                  <span className="hidden min-[360px]:inline sm:hidden">
                    {primaryAction.shortLabel}
                  </span>
                  <span className="hidden sm:inline">{primaryAction.label}</span>
                </>
              ) : (
                <span className="hidden min-[360px]:inline">
                  {primaryAction.label}
                </span>
              )}
            </button>
          )}

          {hasSort && sortControl && (
            <div ref={sortContainerRef} className="relative shrink-0">
              <button
                type="button"
                data-testid="header-sort-btn"
                aria-label={
                  sortControl.ariaLabel ??
                  (sortControl.direction
                    ? `Sort options (${sortControl.direction === 'asc' ? 'ascending' : 'descending'})`
                    : 'Sort options')
                }
                aria-haspopup="menu"
                aria-expanded={sortOpen}
                aria-controls={sortOpen ? sortMenuId : undefined}
                onClick={() => {
                  setMenuOpen(false);
                  setSortOpen((v) => !v);
                }}
                className={`relative w-9 h-9 rounded-xl border border-[var(--jl-outline-variant)] inline-flex items-center justify-center transition-colors before:content-[''] before:absolute before:-inset-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)] ${
                  sortOpen
                    ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)]'
                    : 'bg-transparent text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  data-testid="sort-direction-arrow"
                  data-direction={sortControl.direction ?? 'desc'}
                  className="inline-flex items-center justify-center"
                >
                  {sortControl.direction === 'asc' ? (
                    <ArrowUpNarrowWide className="w-4 h-4 stroke-[2]" />
                  ) : (
                    <ArrowDownWideNarrow className="w-4 h-4 stroke-[2]" />
                  )}
                </span>
              </button>

              {sortOpen && (
                <div
                  id={sortMenuId}
                  role="menu"
                  aria-label={sortControl.ariaLabel ?? 'Sort options'}
                  className="absolute right-0 top-full mt-1.5 w-52 max-w-[calc(100vw-24px)] rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] shadow-xl py-1.5 z-[90] m3-page-enter"
                >
                  <div role="group" aria-label="Sort by">
                    <div className="px-3 py-1">
                      <span
                        className="text-[10px] font-bold uppercase tracking-wider"
                        style={{ color: 'var(--jl-muted)' }}
                      >
                        Sort by
                      </span>
                    </div>
                    {sortControl.options.map((opt) => {
                      const active = sortControl.value === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            sortControl.onChange(opt.id);
                            setSortOpen(false);
                          }}
                          className={`w-full min-h-[40px] px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--jl-primary)] ${
                            active
                              ? 'jl-tonal-chip font-semibold'
                              : 'text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  {sortControl.direction && sortControl.onDirectionChange && (
                    <div
                      role="group"
                      aria-label="Order"
                      className="mt-1 pt-1 border-t border-[var(--jl-outline-variant)]"
                    >
                      <div className="px-3 py-1">
                        <span
                          className="text-[10px] font-bold uppercase tracking-wider"
                          style={{ color: 'var(--jl-muted)' }}
                        >
                          Order
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 px-3 py-1">
                        {(
                          [
                            { id: 'asc' as const, label: 'Ascending', Icon: ArrowUp },
                            { id: 'desc' as const, label: 'Descending', Icon: ArrowDown },
                          ]
                        ).map(({ id, label, Icon }) => {
                          const active = sortControl.direction === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={active}
                              onClick={() => {
                                sortControl.onDirectionChange!(id);
                                setSortOpen(false);
                              }}
                              className={`flex-1 min-h-[34px] px-2 rounded-full border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--jl-primary)] ${
                                active
                                  ? 'jl-tonal-chip border-[var(--jl-primary)]'
                                  : 'border-[var(--jl-outline-variant)] bg-transparent text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                              }`}
                            >
                              <Icon className="w-3 h-3 shrink-0" />
                              <span>{label === 'Ascending' ? 'Asc' : 'Desc'}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {hasMenu && (
            <div ref={menuContainerRef} className="relative shrink-0">
              <button
                type="button"
                data-testid="header-menu-btn"
                aria-label={menuAriaLabel}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls={menuOpen ? menuId : undefined}
                onClick={() => {
                  setSortOpen(false);
                  setMenuOpen((v) => !v);
                }}
                className={`relative w-9 h-9 rounded-xl border border-[var(--jl-outline-variant)] inline-flex items-center justify-center transition-colors before:content-[''] before:absolute before:-inset-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)] ${
                  menuOpen
                    ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)]'
                    : 'bg-transparent text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                }`}
              >
                <MoreVertical className="w-4.5 h-4.5" />
              </button>

              {menuOpen && (
                <div
                  id={menuId}
                  role="menu"
                  aria-label={menuAriaLabel}
                  className="absolute right-0 top-full mt-1.5 w-64 max-w-[calc(100vw-24px)] max-h-[72vh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] shadow-xl py-1.5 z-[90] m3-page-enter"
                >
                  {menuSections!.map((section, sectionIdx) => (
                    <div
                      key={section.id}
                      role="group"
                      aria-label={section.label}
                      className={
                        sectionIdx > 0
                          ? 'mt-1 pt-1 border-t border-[var(--jl-outline-variant)]'
                          : ''
                      }
                    >
                      <div className="px-3 py-1 flex items-center justify-between gap-2">
                        <span
                          className="text-[10px] font-bold uppercase tracking-wider"
                          style={{ color: 'var(--jl-muted)' }}
                        >
                          {section.label}
                        </span>
                        {section.headerAccessory}
                      </div>

                      {section.layout === 'chips' ? (
                        <div className="px-3 py-1.5 flex flex-wrap gap-1.5">
                          {section.items.map((item) => {
                            const itemRole =
                              item.role ??
                              (typeof item.checked === 'boolean'
                                ? 'menuitemradio'
                                : 'menuitem');
                            return (
                              <button
                                key={item.id}
                                type="button"
                                role={itemRole}
                                aria-checked={
                                  itemRole === 'menuitemradio' ||
                                  itemRole === 'menuitemcheckbox'
                                    ? Boolean(item.checked)
                                    : undefined
                                }
                                disabled={item.disabled}
                                onClick={() => {
                                  item.onSelect();
                                  if (!item.keepOpen) {
                                    setMenuOpen(false);
                                  }
                                }}
                                className={`min-h-[34px] px-2.5 py-1 rounded-full border text-[11.5px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--jl-primary)] ${
                                  item.checked
                                    ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)] border-[var(--jl-primary)]'
                                    : 'bg-transparent border-[var(--jl-outline-variant)] text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                                }`}
                              >
                                {item.icon && (
                                  <span className="shrink-0 opacity-85">
                                    {item.icon}
                                  </span>
                                )}
                                <span>{item.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        section.items.map((item) => {
                          const itemRole =
                            item.role ??
                            (typeof item.checked === 'boolean'
                              ? 'menuitemradio'
                              : 'menuitem');
                          return (
                            <button
                              key={item.id}
                              type="button"
                              role={itemRole}
                              aria-checked={
                                itemRole === 'menuitemradio' ||
                                itemRole === 'menuitemcheckbox'
                                  ? Boolean(item.checked)
                                  : undefined
                              }
                              disabled={item.disabled}
                              onClick={() => {
                                item.onSelect();
                                if (!item.keepOpen) {
                                  setMenuOpen(false);
                                }
                              }}
                              className={`w-full min-h-[40px] px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--jl-primary)] ${
                                item.destructive
                                  ? 'text-[var(--jl-danger)] hover:bg-[var(--jl-surface-container)] font-semibold'
                                  : item.checked
                                    ? 'jl-tonal-chip font-semibold'
                                    : 'text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                              }`}
                            >
                              <span className="inline-flex items-center gap-2 min-w-0">
                                {item.icon && (
                                  <span className="shrink-0 opacity-85">
                                    {item.icon}
                                  </span>
                                )}
                                <span className="truncate">{item.label}</span>
                              </span>
                              <span className="inline-flex items-center gap-1.5 shrink-0">
                                {item.badge !== undefined && (
                                  <span className="text-[10.5px] font-bold tabular-nums opacity-75">
                                    {item.badge}
                                  </span>
                                )}
                                {item.checked && <Check className="w-3.5 h-3.5" />}
                              </span>
                            </button>
                          );
                        })
                      )}
                      {section.renderCustomContent?.(() => setMenuOpen(false))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Search Input (+ Optional Suggestions Slot) */}
      {search && (
        <div className="relative">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--jl-muted)' }}
          />
          <input
            ref={search.inputRef}
            data-page-header-search=""
            type="text"
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
            onFocus={search.onFocus}
            onBlur={search.onBlur}
            placeholder={search.placeholder}
            aria-label={search.ariaLabel ?? search.placeholder}
            className="w-full min-h-[44px] h-11 pl-9 pr-10 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-[13px] text-[var(--jl-on-surface)] placeholder:text-[var(--jl-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--jl-primary)] transition-colors"
          />
          {search.value && (
            <button
              type="button"
              onClick={() => search.onChange('')}
              aria-label="Clear search"
              className="min-w-[36px] min-h-[36px] w-9 h-9 rounded-lg hover:bg-[var(--jl-surface-container-high)] text-[var(--jl-muted)] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          {search.suggestionsSlot}
        </div>
      )}

      {/* Row 3: Single Dismissible Active-Filter Chip (only when filtered) */}
      {activeFilter && (
        <div className="flex items-center">
          <button
            type="button"
            onClick={activeFilter.onClear}
            aria-label={
              activeFilter.clearAriaLabel ??
              `Clear ${activeFilter.label} filter`
            }
            className="h-7 px-2.5 rounded-full jl-tonal-chip jl-stitch-chip border text-xs font-semibold inline-flex items-center gap-1.5 m3-spring active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
          >
            <span>{activeFilter.label}</span>
            <X className="w-3 h-3 shrink-0" aria-hidden="true" />
          </button>
        </div>
      )}

      {belowSlot}
    </header>
  );
}
