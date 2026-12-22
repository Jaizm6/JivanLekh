import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NoteList, computeIndicatorPercent } from '../../components/NoteList';
import type {
  NoteIndicatorStyleId,
  NoteItem,
  NotebookItem,
  TagItem,
} from '../../types/jivanlekh';

const NOW = '2026-12-21T08:00:00.000Z';

function makeNotebook(overrides: Partial<NotebookItem> = {}): NotebookItem {
  return {
    id: 'nb_work',
    name: 'Project Alpha',
    description: '',
    iconColor: 'blue',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function makeTag(overrides: Partial<TagItem> = {}): TagItem {
  return {
    id: 'tag_1',
    name: 'alpha',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function makeNote(overrides: Partial<NoteItem> = {}): NoteItem {
  return {
    id: 'note_1',
    title: 'Sample Note',
    content: 'Quick preview line for testing brief row layout.',
    notebookId: 'nb_work',
    tags: [],
    pinned: false,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

describe('PART 7E — Notes list redesign (one container, flat rows, compact chips)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('renders all notes inside ONE rounded container with flat rows and edge-to-edge 2px dividers cutting through the 4px left colour bar', () => {
    const notes: NoteItem[] = [
      makeNote({
        id: 'n1',
        title: 'First Same Colour',
        color: 'green',
        pinned: true,
      }),
      makeNote({
        id: 'n2',
        title: 'Second Same Colour',
        color: 'green',
        pinned: true,
      }),
      makeNote({
        id: 'n3',
        title: 'Third Different Colour',
        color: 'orange',
      }),
    ];

    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          notes={notes}
          notebooks={[makeNotebook()]}
          tags={[]}
          selectedNoteId="n2"
          sortBy="updated"
          compact={true}
          indicatorStyle={2}
          onToggleCompact={vi.fn()}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
        />
      );
    });

    const listBoxes = Array.from(
      container.querySelectorAll('[data-testid="notes-list-container"]')
    ) as HTMLElement[];
    expect(listBoxes.length).toBe(2);
    for (const box of listBoxes) {
      expect(box.className).toContain('rounded-[16px]');
      expect(box.className).toContain('border-[0.5px]');
      expect(box.className).toContain('border-[var(--jl-outline-variant)]');
      expect(box.className).toContain('bg-[var(--jl-list-surface)]');
      expect(box.className).toContain('overflow-hidden');
      expect(box.getAttribute('data-stitch-zone')).toBe('craft');
    }

    const allLabel = container.querySelector(
      '[data-testid="all-notes-section-label"]'
    ) as HTMLElement;
    expect(allLabel).toBeTruthy();
    expect(allLabel.textContent).toContain('ALL');
    expect(allLabel.textContent).toContain('1');
    expect(container.textContent).not.toContain('PINNED ·');

    const pinnedWrappers = Array.from(
      listBoxes[0].querySelectorAll('[data-testid="note-row-wrapper"]')
    ) as HTMLElement[];
    expect(pinnedWrappers.length).toBe(2);
    // No divider above first row; 2px solid neutral divider between rows; no bottom divider on last row
    expect(pinnedWrappers[0].getAttribute('data-has-top-divider')).toBe('false');
    expect(pinnedWrappers[0].className).not.toContain('border-t-[2px]');
    expect(pinnedWrappers[0].className).not.toContain('border-b');
    expect(pinnedWrappers[1].getAttribute('data-has-top-divider')).toBe('true');
    expect(pinnedWrappers[1].className).toContain('border-t-[2px]');
    expect(pinnedWrappers[1].className).toContain('border-[var(--jl-outline)]');
    expect(pinnedWrappers[1].className).not.toContain('border-b');

    const regularWrappers = Array.from(
      listBoxes[1].querySelectorAll('[data-testid="note-row-wrapper"]')
    ) as HTMLElement[];
    expect(regularWrappers.length).toBe(1);
    expect(regularWrappers[0].getAttribute('data-has-top-divider')).toBe('false');

    // Every row has its own 4px colour bar inside the row below the wrapper's border-t divider
    // so neighbouring same-colour rows (n1 & n2) never merge into one continuous bar.
    const bars = Array.from(
      listBoxes[0].querySelectorAll('[data-testid="note-row-color-bar"]')
    ) as HTMLElement[];
    expect(bars.length).toBe(2);
    expect(bars[0].className).toContain('w-[4px]');
    expect(bars[0].className).toContain('left-0');
    expect(bars[0].className).toContain('top-0');
    expect(bars[0].className).toContain('bottom-0');
    expect(bars[0].className).toBe(bars[1].className);
    expect(pinnedWrappers[1].contains(bars[1])).toBe(true);
    expect(bars[1]).not.toBe(bars[0]);

    // Active/selected row (n2) uses light green tint class
    expect(pinnedWrappers[1].innerHTML).toContain('jl-note-row-active');
    expect(pinnedWrappers[0].innerHTML).not.toContain('jl-note-row-active');
  });

  it('matches Compact (~56px) and Brief (~74px) row anatomy, solid green #3B6D11 pin, plain date, and +N tag cap', () => {
    const note = makeNote({
      id: 'n_anatomy',
      title: 'Budget Review',
      pinned: true,
      tags: ['finance', 'home', 'q4', 'review', '2026'],
      content: 'Track electricity, internet, groceries, and travel receipts.',
    });

    const renderMode = (compact: boolean) => {
      act(() => {
        root.render(
          <NoteList
            heading="All Notes"
            notes={[note]}
            notebooks={[makeNotebook()]}
            tags={[makeTag({ name: 'finance' }), makeTag({ id: 't2', name: 'home' })]}
            selectedNoteId={null}
            sortBy="updated"
            compact={compact}
            indicatorStyle={2}
            onToggleCompact={vi.fn()}
            onSortChange={vi.fn()}
            onSelectNote={vi.fn()}
            onCreateNote={vi.fn()}
            onSoftDeleteNote={vi.fn()}
          />
        );
      });
    };

    // Compact snapshot
    renderMode(true);
    const compactWrapper = container.querySelector(
      '[data-testid="note-row-wrapper"]'
    ) as HTMLElement;
    const compactInner = container.querySelector(
      '[data-testid="note-row-inner"]'
    ) as HTMLElement;
    expect(compactInner.className).toContain('min-h-[56px]');
    expect(compactInner.className).toContain('py-[7.5px]');
    expect(compactInner.className).toContain('pr-[16px]');
    expect(compactInner.className).toContain('pl-[13px]');
    expect(compactWrapper.style.containIntrinsicSize).toBe('auto 56px');
    expect(compactInner.querySelector('p')).toBeNull();

    // Title: 14px/18px font-medium truncate on Line 1 + solid green #3B6D11 pushpin at far right
    const titleEl = compactInner.querySelector('h3') as HTMLElement;
    expect(titleEl.className).toContain('text-[14px]');
    expect(titleEl.className).toContain('leading-[18px]');
    expect(titleEl.className).toContain('font-medium');
    expect(titleEl.className).toContain('truncate');

    const pinSvg = compactInner.querySelector(
      '[data-testid="solid-pin-icon"]'
    ) as SVGElement;
    expect(pinSvg).toBeTruthy();
    expect(pinSvg.getAttribute('fill')).toBe('var(--jl-pin-color, #3B6D11)');
    expect(pinSvg.getAttribute('class')).toContain('w-4');
    expect(pinSvg.getAttribute('class')).toContain('h-4');
    expect(pinSvg.parentElement?.className).toContain('ml-auto');
    expect(titleEl.parentElement?.contains(pinSvg)).toBe(true);

    // Meta row: date + folder pill + first 2 tags + "+3"
    const metaRow = compactInner.querySelector(
      '[data-testid="note-row-meta"]'
    ) as HTMLElement;
    expect(metaRow).toBeTruthy();
    expect(metaRow.querySelector('[data-testid="note-card-notebook"]')).toBeTruthy();
    expect(
      Array.from(metaRow.querySelectorAll('[data-testid="note-card-tag"]')).map(
        (el) => el.textContent
      )
    ).toEqual(['#finance', '#home']);
    expect(
      metaRow.querySelector('[data-testid="note-card-tags-more"]')?.textContent
    ).toBe('+3');
    expect(metaRow.querySelector('[data-testid="solid-pin-icon"]')).toBeNull();

    // Brief snapshot
    renderMode(false);
    const briefWrapper = container.querySelector(
      '[data-testid="note-row-wrapper"]'
    ) as HTMLElement;
    const briefInner = container.querySelector(
      '[data-testid="note-row-inner"]'
    ) as HTMLElement;
    expect(briefInner.className).toContain('min-h-[74px]');
    expect(briefWrapper.style.containIntrinsicSize).toBe('auto 74px');
    const previewEl = briefInner.querySelector('p') as HTMLElement;
    expect(previewEl).toBeTruthy();
    expect(previewEl.className).toContain('text-[12px]');
    expect(previewEl.className).toContain('leading-[16px]');
    expect(previewEl.className).toContain('truncate');
  });

  it('prevents horizontal overflow layout issues with very long title, 5 tags, and both indicator chips', () => {
    const longNote = makeNote({
      id: 'n_long',
      title: 'A'.repeat(120),
      pinned: true,
      tags: ['verylongtagone', 'verylongtagtwo', 'three', 'four', 'five'],
      content:
        ':::expense ₹\n- [x] Flight - ₹9500\n- [ ] Hotel - ₹6200\n:::\n- [x] Passport\n- [ ] Visa\n- [ ] Insurance\n- [ ] Packing\n- [ ] Cab\n- [ ] Check-in\n- [ ] Lounge\n- [ ] Boarding',
    });

    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          notes={[longNote]}
          notebooks={[makeNotebook({ name: 'International Travel Planning' })]}
          tags={[]}
          selectedNoteId={null}
          sortBy="updated"
          compact={false}
          indicatorStyle={2}
          onToggleCompact={vi.fn()}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
        />
      );
    });

    const listBox = container.querySelector(
      '[data-testid="notes-list-container"]'
    ) as HTMLElement;
    expect(listBox.className).toContain('overflow-hidden');

    const inner = container.querySelector(
      '[data-testid="note-row-inner"]'
    ) as HTMLElement;
    expect(inner.className).toContain('min-w-0');
    expect(inner.querySelector('h3')?.className).toContain('truncate');
    expect(inner.querySelector('h3')?.className).toContain('min-w-0');

    const metaRow = inner.querySelector(
      '[data-testid="note-row-meta"]'
    ) as HTMLElement;
    expect(metaRow.className).toContain('items-start');
    const leftGroup = metaRow.querySelector(
      '[data-testid="note-row-meta-left"]'
    ) as HTMLElement;
    const rightGroup = metaRow.querySelector(
      '[data-testid="note-row-meta-right"]'
    ) as HTMLElement;
    expect(leftGroup).toBeTruthy();
    expect(leftGroup.className).toContain('flex-1');
    expect(leftGroup.className).toContain('min-w-0');
    expect(leftGroup.className).toContain('flex-wrap');
    expect(rightGroup).toBeTruthy();
    expect(rightGroup.className).toContain('flex-none');
    expect(rightGroup.className).toContain('self-start');
    expect(rightGroup.className).toContain('h-[16px]');
    expect(rightGroup.className).toContain('whitespace-nowrap');
    expect(rightGroup.querySelectorAll('[data-progress-pill]').length).toBe(2);
    expect(
      leftGroup.querySelector('[data-testid="note-card-tags-more"]')?.textContent
    ).toBe('+3');
    const tagsGroup = leftGroup.querySelector(
      '[data-testid="note-card-tags"]'
    ) as HTMLElement;
    expect(tagsGroup.className).not.toContain('overflow-hidden');
    for (const tagEl of Array.from(
      tagsGroup.querySelectorAll('[data-testid="note-card-tag"]')
    )) {
      expect(tagEl.className).not.toContain('truncate');
      expect(tagEl.className).not.toContain('max-w-[78px]');
      expect(tagEl.className).toContain('whitespace-nowrap');
    }
  });

  it('renders indicator chips empty at 0/8, fully filled at 1/1, and safe at 0/0 across fill styles', () => {
    expect(computeIndicatorPercent(0, 0)).toBe(0);
    expect(computeIndicatorPercent(0, 8)).toBe(0);
    expect(computeIndicatorPercent(1, 1)).toBe(100);

    const notes: NoteItem[] = [
      makeNote({
        id: 'n_zero',
        title: 'Zero Checklist',
        content: '- [ ] 1\n- [ ] 2\n- [ ] 3\n- [ ] 4\n- [ ] 5\n- [ ] 6\n- [ ] 7\n- [ ] 8',
      }),
      makeNote({
        id: 'n_full',
        title: 'Full Checklist',
        content: '- [x] Done item',
      }),
    ];

    for (const styleId of [5, 6] as NoteIndicatorStyleId[]) {
      act(() => {
        root.render(
          <NoteList
            heading="All Notes"
            notes={notes}
            notebooks={[]}
            tags={[]}
            selectedNoteId={null}
            sortBy="updated"
            compact={true}
            indicatorStyle={styleId}
            onToggleCompact={vi.fn()}
            onSortChange={vi.fn()}
            onSelectNote={vi.fn()}
            onCreateNote={vi.fn()}
            onSoftDeleteNote={vi.fn()}
          />
        );
      });

      const pills = Array.from(
        container.querySelectorAll('[data-progress-pill="checklist"]')
      ) as HTMLElement[];
      const zeroPill = pills.find((el) => el.textContent === '✓ 0/8')!;
      const fullPill = pills.find((el) => el.textContent === '✓ 1/1')!;

      expect(zeroPill.children.length).toBe(0);
      expect(zeroPill.getAttribute('data-progress-percent')).toBe('0');
      expect(zeroPill.style.backgroundImage).toBe('none');
      expect(zeroPill.style.backgroundColor).toBe('var(--jl-chip-bg)');

      expect(fullPill.children.length).toBe(0);
      expect(fullPill.getAttribute('data-progress-percent')).toBe('100');
      expect(fullPill.style.backgroundImage).toBe('none');
      expect(fullPill.style.backgroundColor).toBe('var(--jl-chip-fill)');
    }
  });

  it('preserves scrollTop when toggling Compact/Brief or indicatorStyle', () => {
    const notes = Array.from({ length: 12 }, (_, i) =>
      makeNote({
        id: `n_${i}`,
        title: `Scroll Note ${i}`,
        content: '- [x] A\n- [ ] B',
      })
    );

    const renderWith = (compact: boolean, indicatorStyle: NoteIndicatorStyleId) => {
      act(() => {
        root.render(
          <NoteList
            heading="All Notes"
            notes={notes}
            notebooks={[]}
            tags={[]}
            selectedNoteId={null}
            sortBy="updated"
            compact={compact}
            indicatorStyle={indicatorStyle}
            onToggleCompact={vi.fn()}
            onSortChange={vi.fn()}
            onSelectNote={vi.fn()}
            onCreateNote={vi.fn()}
            onSoftDeleteNote={vi.fn()}
          />
        );
      });
    };

    renderWith(false, 2);
    const scroller = container.querySelector('.jl-tab-panel') as HTMLElement;
    expect(scroller).toBeTruthy();

    let currentScroll = 240;
    Object.defineProperty(scroller, 'scrollTop', {
      configurable: true,
      get: () => currentScroll,
      set: (v: number) => {
        currentScroll = v;
      },
    });
    act(() => {
      scroller.dispatchEvent(new Event('scroll'));
    });

    // Simulate browser clamping/resetting scrollTop on density change
    currentScroll = 0;
    renderWith(true, 2);
    expect(currentScroll).toBe(240);

    currentScroll = 0;
    renderWith(true, 5);
    expect(currentScroll).toBe(240);
  });
});
