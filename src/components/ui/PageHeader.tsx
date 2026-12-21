import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, MoreVertical, Plus, Search, X } from 'lucide-react';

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
  headerAccessory?: React.ReactNode;
  items: PageHeaderMenuItem[];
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
  menuSections?: PageHeaderMenuSection[];
  menuAriaLabel?: string;
  search?: PageHeaderSearch;
  activeFilter?: PageHeaderActiveFilter | null;
  belowSlot?: React.ReactNode;
  className?: string;
}

/**
 * Shared flat PageHeader (no filled bar or card slab).
 * Row 1: Title + optional item count on left, primary action + ⋮ menu on right.
 * Row 2: Optional search field (with optional suggestionsSlot).
 * Row 3: Optional single dismissible active-filter chip.
 */
export function PageHeader({
  title,
  count,
  subtitle,
  prefix,
  primaryAction,
  actions,
  menuSections,
  menuAriaLabel = 'More options',
  search,
  activeFilter,
  belowSlot,
  className = '',
}: PageHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  const hasMenu = Boolean(menuSections && menuSections.length > 0);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <header
      data-testid="page-header"
      className={`shrink-0 px-3.5 sm:px-5 pt-2.5 pb-2 border-b border-[var(--jl-outline-variant)] jl-stitch-divider space-y-2 min-w-0 ${className}`}
    >
      {/* Row 1: Page Title + Count (Left) | Primary Action + ⋮ Menu (Right) */}
      <div className="min-h-[44px] flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {prefix}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2 min-w-0">
              <h1
                className="font-display text-[20px] sm:text-[22px] tracking-tight leading-tight truncate"
                style={{
                  fontWeight: 'var(--jl-title-weight, 800)',
                  color: 'var(--jl-heading)',
                }}
              >
                {title}
              </h1>
              {count !== undefined && (
                <span
                  aria-label={`${count} items`}
                  className="text-[14px] font-bold tabular-nums shrink-0"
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

        <div className="flex items-center gap-1.5 shrink-0">
          {actions}
          {primaryAction && (
            <button
              type="button"
              disabled={primaryAction.disabled}
              onClick={primaryAction.onClick}
              aria-label={primaryAction.ariaLabel ?? primaryAction.label}
              className="min-h-[44px] px-3.5 rounded-xl jl-primary-btn text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)]"
            >
              {primaryAction.icon ?? <Plus className="w-4 h-4 shrink-0" />}
              {primaryAction.shortLabel ? (
                <>
                  <span className="sm:hidden">{primaryAction.shortLabel}</span>
                  <span className="hidden sm:inline">{primaryAction.label}</span>
                </>
              ) : (
                <span>{primaryAction.label}</span>
              )}
            </button>
          )}

          {hasMenu && (
            <div ref={menuContainerRef} className="relative">
              <button
                type="button"
                aria-label={menuAriaLabel}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls={menuOpen ? menuId : undefined}
                onClick={() => setMenuOpen((v) => !v)}
                className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl border border-[var(--jl-outline-variant)] inline-flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)] ${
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
                  className="absolute right-0 top-full mt-1.5 w-60 max-w-[calc(100vw-24px)] max-h-[72vh] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] shadow-xl py-1.5 z-[90] m3-page-enter"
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
                      })}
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
