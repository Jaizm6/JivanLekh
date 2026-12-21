import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NoteList } from '../../components/NoteList';
import * as expenseParser from '../expenseParser';
import type {
  NoteIndicatorStyleId,
  NoteItem,
  NotebookItem,
} from '../../types/jivanlekh';

const NOW = '2026-12-21T09:00:00.000Z';

function makeNotebook(overrides: Partial<NotebookItem> = {}): NotebookItem {
  return {
    id: 'nb_main',
    name: 'Work',
    description: '',
    iconColor: 'blue',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function makeNote(overrides: Partial<NoteItem> = {}): NoteItem {
  return {
    id: 'note_1',
    title: 'Note',
    content: 'Preview line for testing.',
    notebookId: 'nb_main',
    tags: ['ops'],
    pinned: false,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

const SAMPLE_NOTES: NoteItem[] = [
  makeNote({
    id: 'n_a',
    title: 'Alpha',
    color: 'green',
    updatedAt: '2026-12-21T09:04:00.000Z',
    content: 'Alpha preview\n- [x] One\n- [ ] Two',
  }),
  makeNote({
    id: 'n_b',
    title: 'Beta',
    color: 'orange',
    updatedAt: '2026-12-21T09:03:00.000Z',
    content: 'Beta preview\n:::expense ₹\n- [x] Tea - ₹20\n:::',
  }),
  makeNote({
    id: 'n_c',
    title: 'Gamma',
    color: 'blue',
    updatedAt: '2026-12-21T09:02:00.000Z',
    content: 'Gamma preview',
  }),
  makeNote({
    id: 'n_d',
    title: 'Delta',
    color: 'purple',
    updatedAt: '2026-12-21T09:01:00.000Z',
    content: 'Delta preview',
  }),
];

describe('PART 7F — Multi-select numbered badge for flat note list', () => {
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
    vi.useRealTimers();
    vi.restoreAllMocks();
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  const renderList = (
    overrides: Partial<React.ComponentProps<typeof NoteList>> = {}
  ) => {
    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          notes={SAMPLE_NOTES}
          notebooks={[makeNotebook()]}
          tags={[]}
          selectedNoteId={null}
          sortBy="updated"
          compact={true}
          indicatorStyle={2}
          onToggleCompact={vi.fn()}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
          {...overrides}
        />
      );
    });
  };

  const enterSelectModeViaMenu = () => {
    const trigger = container.querySelector(
      'button[aria-label="Notes options"]'
    ) as HTMLButtonElement;
    act(() => {
      trigger.click();
    });
    const selectItem = Array.from(
      container.querySelectorAll('[role="menu"][aria-label="Notes options"] [role="menuitemcheckbox"]')
    ).find((el) => el.textContent?.includes('Select notes')) as HTMLButtonElement;
    act(() => {
      selectItem.click();
    });
  };

  const getRows = () =>
    Array.from(
      container.querySelectorAll('.jl-note-row[role="button"]')
    ) as HTMLElement[];

  const getBadges = () =>
    Array.from(
      container.querySelectorAll('[data-testid="note-select-badge"]')
    ) as HTMLElement[];

  it('numbers rows in pick order, renumbers gaplessly on deselect, and resets on exit without persisting', () => {
    renderList();

    // Hidden when selection mode is off
    expect(getBadges().length).toBe(0);

    enterSelectModeViaMenu();
    expect(getBadges().length).toBe(4);
    expect(getBadges().every((b) => b.textContent === '')).toBe(true);
    expect(
      getBadges().every((b) => b.getAttribute('data-selected') === 'false')
    ).toBe(true);

    // Pick Beta (idx 1) -> 1, Alpha (idx 0) -> 2, Delta (idx 3) -> 3
    act(() => {
      getRows()[1].click();
      getRows()[0].click();
      getRows()[3].click();
    });

    expect(getBadges().map((b) => b.textContent)).toEqual(['2', '1', '', '3']);
    expect(localStorage.length).toBe(0);

    // Deselect Beta (#1) -> Alpha becomes 1, Delta becomes 2
    act(() => {
      getRows()[1].click();
    });
    expect(getBadges().map((b) => b.textContent)).toEqual(['1', '', '', '2']);

    // Re-select Beta -> gets 3
    act(() => {
      getRows()[1].click();
    });
    expect(getBadges().map((b) => b.textContent)).toEqual(['1', '3', '', '2']);

    // Exit selection mode -> badges disappear and state resets cleanly
    const closeBtn = container.querySelector(
      'button[aria-label="Close multi-select"]'
    ) as HTMLButtonElement;
    expect(closeBtn).toBeTruthy();
    act(() => {
      closeBtn.click();
    });
    expect(getBadges().length).toBe(0);
    expect(localStorage.length).toBe(0);

    // Re-enter selection mode -> all empty again
    enterSelectModeViaMenu();
    expect(getBadges().map((b) => b.textContent)).toEqual(['', '', '', '']);
  });

  it('enters selection mode on long-press and selects the held row as #1', () => {
    vi.useFakeTimers();
    const onSelectNote = vi.fn();
    renderList({ onSelectNote });

    const rows = getRows();
    act(() => {
      rows[2].dispatchEvent(
        new MouseEvent('mousedown', { button: 0, bubbles: true, clientX: 40, clientY: 20 })
      );
      vi.advanceTimersByTime(400);
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    expect(onSelectNote).not.toHaveBeenCalled();
    expect(getBadges().length).toBe(4);
    expect(getBadges().map((b) => b.textContent)).toEqual(['', '', '1', '']);
  });

  it('keeps badge inside row, clears all row text via left padding, uses >=44px full-row hit area, and lets blue tint win over green active tint', () => {
    for (const compact of [true, false]) {
      for (const styleId of [1, 2, 3, 4, 5, 6] as NoteIndicatorStyleId[]) {
        renderList({ selectedNoteId: 'n_a', compact, indicatorStyle: styleId });
        if (getBadges().length === 0) {
          enterSelectModeViaMenu();
        }

        const row0 = getRows()[0];
        const inner0 = row0.querySelector(
          '[data-testid="note-row-inner"]'
        ) as HTMLElement;
        const badge0 = row0.querySelector(
          '[data-testid="note-select-badge"]'
        ) as HTMLElement;
        const bar0 = row0.querySelector(
          '[data-testid="note-row-color-bar"]'
        ) as HTMLElement;

        // Active note starts with green active tint before being checked
        expect(row0.className).toContain('jl-note-row-active');

        // Unselected badge: 24px circle inside row at left:6px, vertically centered, card-surface fill, 1.5px grey ring
        expect(badge0.className).toContain('w-[24px]');
        expect(badge0.className).toContain('h-[24px]');
        expect(badge0.className).toContain('rounded-full');
        expect(badge0.className).toContain('left-[6px]');
        expect(badge0.className).toContain('top-1/2');
        expect(badge0.className).toContain('-translate-y-1/2');
        expect(badge0.className).toContain('border-[1.5px]');
        expect(badge0.className).toContain('bg-[var(--jl-surface-card)]');
        expect(badge0.className).toContain('border-[var(--jl-outline)]');
        expect(badge0.className).toContain('pointer-events-none');

        // Text never covered: pl-[36px] clears badge right edge (6+24=30px) by 6px with unchanged row height
        expect(inner0.className).toContain('pl-[36px]');
        expect(inner0.className).toContain(compact ? 'min-h-[56px]' : 'min-h-[74px]');
        expect(bar0).toBeTruthy();

        // Hit area: full-row button is >= 44px tall and wraps the visual-only badge
        expect(row0.contains(badge0)).toBe(true);
        const wrapper0 = row0.closest(
          '[data-testid="note-row-wrapper"]'
        ) as HTMLElement;
        expect(wrapper0.className).toContain(compact ? 'min-h-[56px]' : 'min-h-[74px]');

        // Check row 0: blue tint wins over green active tint; badge turns solid accent blue with white 12px medium digit
        act(() => {
          row0.click();
        });
        expect(row0.className).toContain('jl-note-row-checked');
        expect(row0.className).not.toContain('jl-note-row-active');
        expect(badge0.className).toContain('bg-[#2563EB]');
        expect(badge0.className).toContain('text-white');
        expect(badge0.className).toContain('text-[12px]');
        expect(badge0.className).toContain('font-medium');
        expect(badge0.textContent).toBe('1');
        expect(row0.getAttribute('aria-pressed')).toBe('true');

        // Left colour bar remains intact
        expect(bar0.className).toContain('w-[4px]');

        // Exit select mode before next iteration
        const closeBtn = container.querySelector(
          'button[aria-label="Close multi-select"]'
        ) as HTMLButtonElement;
        act(() => {
          closeBtn.click();
        });
      }
    }
  });

  it('does not re-render unselected rows when selecting or deselecting a row', () => {
    renderList();
    enterSelectModeViaMenu();

    const progressSpy = vi.spyOn(expenseParser, 'getNoteProgressForList');

    // Select Gamma (n_c): only Gamma should re-render
    act(() => {
      getRows()[2].click();
    });
    const afterSelectC = progressSpy.mock.calls.map(([note]) => note.id);
    expect(afterSelectC).toEqual(['n_c']);

    progressSpy.mockClear();

    // Select Alpha (n_a): only Alpha should re-render (Gamma stays #1, Beta/Delta stay unselected)
    act(() => {
      getRows()[0].click();
    });
    const afterSelectA = progressSpy.mock.calls.map(([note]) => note.id);
    expect(afterSelectA).toEqual(['n_a']);

    progressSpy.mockClear();

    // Deselect Gamma (n_c, #1): only Gamma (cleared) and Alpha (renumbered 2 -> 1) should re-render;
    // unselected Beta (n_b) and Delta (n_d) must NOT re-render.
    act(() => {
      getRows()[2].click();
    });
    const afterDeselectC = progressSpy.mock.calls.map(([note]) => note.id);
    expect(afterDeselectC).not.toContain('n_b');
    expect(afterDeselectC).not.toContain('n_d');
    expect(afterDeselectC.sort()).toEqual(['n_a', 'n_c']);
  });
});
