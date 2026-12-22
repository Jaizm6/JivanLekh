import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PageHeader,
  computeCompactHeaderFallbackLevel,
} from '../../components/ui/PageHeader';
import { NoteList } from '../../components/NoteList';

describe('computeCompactHeaderFallbackLevel progressive fallback order', () => {
  const notebooksBase = {
    titleWidth: 95,
    countWidth: 18,
    controlsWithPillWidth: 126, // Search 34 + gap 4 + Manage pill 88
    controlsWithIconWidth: 72, // Search 34 + gap 4 + + 34
    canShowPill: true,
    hasCount: true,
  };

  it('keeps pill, count, and full title when row has plenty of room (390px phone -> ~290px row)', () => {
    expect(
      computeCompactHeaderFallbackLevel({
        ...notebooksBase,
        availableWidth: 290,
      })
    ).toBe(0);
  });

  it('step (a): switches + Manage to 34px icon-only when pill overflows (360px phone -> ~260px row)', () => {
    expect(
      computeCompactHeaderFallbackLevel({
        ...notebooksBase,
        availableWidth: 256,
      })
    ).toBe(1);
    // 320px phone (~220px row) still fits full "Notebooks · 7" with icon-only +
    expect(
      computeCompactHeaderFallbackLevel({
        ...notebooksBase,
        availableWidth: 220,
      })
    ).toBe(1);
  });

  it('step (b): hides · N count only after switching to icon-only + if still too tight', () => {
    expect(
      computeCompactHeaderFallbackLevel({
        ...notebooksBase,
        availableWidth: 195,
      })
    ).toBe(2);
  });

  it('step (c): truncates title with ellipsis only as the last resort', () => {
    expect(
      computeCompactHeaderFallbackLevel({
        ...notebooksBase,
        availableWidth: 170,
      })
    ).toBe(3);
  });

  it('keeps Tags and Calendar full pills when width allows, falling back cleanly under large font', () => {
    // Tags: "Tags · 5" + Manage pill (no search)
    const tags = {
      titleWidth: 42,
      countWidth: 18,
      controlsWithPillWidth: 88,
      controlsWithIconWidth: 34,
      canShowPill: true,
      hasCount: true,
    };
    expect(computeCompactHeaderFallbackLevel({ ...tags, availableWidth: 220 })).toBe(0);
    // Even at 1.5x large font on 320px
    expect(
      computeCompactHeaderFallbackLevel({
        titleWidth: 63,
        countWidth: 27,
        controlsWithPillWidth: 112,
        controlsWithIconWidth: 34,
        canShowPill: true,
        hasCount: true,
        availableWidth: 220,
      })
    ).toBe(0);
  });
});

describe('PageHeader compactSingleRow ResizeObserver fallback and dock header spacing', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it('reacts to real header row width changes via ResizeObserver (never viewport breakpoints)', () => {
    let observedCallback: ResizeObserverCallback | null = null;
    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        observedCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver);

    let mockWidth = 290;
    const widthSpy = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        if (this.dataset?.testid === 'page-header') return mockWidth;
        return 0;
      });

    act(() => {
      root.render(
        <PageHeader
          compactSingleRow
          primaryActionDisplay="responsive-pill"
          title="Notebooks"
          count={7}
          primaryAction={{
            label: 'Manage',
            ariaLabel: 'Manage',
            onClick: vi.fn(),
          }}
          search={{
            value: '',
            onChange: vi.fn(),
            placeholder: 'Search notebooks…',
            ariaLabel: 'Search notebooks',
          }}
        />
      );
    });

    const header = container.querySelector('[data-testid="page-header"]') as HTMLElement;
    const title = () => container.querySelector('[data-testid="page-header-title"]') as HTMLElement;
    const count = () => container.querySelector('[data-testid="page-header-count"]');
    const newBtn = () => container.querySelector('[data-testid="header-new-btn"]') as HTMLButtonElement;
    const searchBtn = () => container.querySelector('[data-testid="header-search-btn"]') as HTMLButtonElement;

    // 290px -> full pill, count visible, title untruncated
    expect(header.dataset.fallbackLevel).toBe('0');
    expect(newBtn().dataset.displayMode).toBe('pill');
    expect(newBtn().textContent).toContain('Manage');
    expect(count()).not.toBeNull();
    expect(title().className).not.toContain('truncate');

    // Shrink to 220px (320px phone) -> icon-only + with aria-label/title, count visible, full title
    mockWidth = 220;
    act(() => {
      observedCallback?.([], {} as ResizeObserver);
    });
    expect(header.dataset.fallbackLevel).toBe('1');
    expect(newBtn().dataset.displayMode).toBe('icon');
    expect(newBtn().getAttribute('aria-label')).toBe('Manage');
    expect(newBtn().getAttribute('title')).toBe('Manage');
    expect(newBtn().className).toContain('w-[34px]');
    expect(count()).not.toBeNull();
    expect(title().className).not.toContain('truncate');
    expect(searchBtn().className).toContain('w-[34px]');

    // Shrink to 195px -> count hidden, full title still visible
    mockWidth = 195;
    act(() => {
      observedCallback?.([], {} as ResizeObserver);
    });
    expect(header.dataset.fallbackLevel).toBe('2');
    expect(count()).toBeNull();
    expect(title().className).not.toContain('truncate');

    // Shrink to 150px -> last resort ellipsis truncation
    mockWidth = 150;
    act(() => {
      observedCallback?.([], {} as ResizeObserver);
    });
    expect(header.dataset.fallbackLevel).toBe('3');
    expect(count()).toBeNull();
    expect(title().className).toContain('truncate');

    widthSpy.mockRestore();
  });

  it('applies identical 7px top, 10px above divider, and 8px below divider spacing on Notebooks, Tags, and Calendar', () => {
    for (const page of ['notebooks', 'tags', 'calendar'] as const) {
      act(() => {
        root.render(
          <NoteList
            heading="Notes"
            contextKind="all_notes"
            dockPage={page}
            notes={[]}
            notebooks={[]}
            tags={[]}
            selectedNoteId={null}
            searchQuery=""
            onSearchChange={vi.fn()}
            sortBy="updated"
            onSortChange={vi.fn()}
            compact={true}
            onToggleCompact={vi.fn()}
            onSelectNote={vi.fn()}
            onCreateNote={vi.fn()}
            onTogglePinNote={vi.fn()}
            onSoftDeleteNote={vi.fn()}
            onDockPageChange={vi.fn()}
          />
        );
      });

      const header = container.querySelector('[data-testid="page-header"]') as HTMLElement;
      const fallbackWrapper = header.parentElement as HTMLElement;
      expect(fallbackWrapper.className).toContain('pt-[7px]');
      expect(fallbackWrapper.className).toContain('pb-[10px]');
      expect(fallbackWrapper.className).toContain('border-b');

      const scrollBody = fallbackWrapper.nextElementSibling as HTMLElement;
      expect(scrollBody.className).toContain('pt-[8px]');
    }
  });
});
