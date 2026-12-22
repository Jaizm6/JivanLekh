import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WeeklyDateStrip,
  getMonthGridCells,
  getWeekDaysForOffset,
  getWeekOffsetFromToday,
  type CalendarDayMarker,
} from '../../components/ui/WeeklyDateStrip';
import { NoteList } from '../../components/NoteList';
import type { NoteItem } from '../../types/jivanlekh';

const EMPTY_MARKER: CalendarDayMarker = {
  notesCount: 0,
  expenseCount: 0,
  checklistCount: 0,
};

function makeNote(partial: Partial<NoteItem> & { id: string; title: string }): NoteItem {
  const now = new Date().toISOString();
  return {
    id: partial.id,
    title: partial.title,
    content: partial.content ?? '',
    notebookId: partial.notebookId ?? null,
    tags: partial.tags ?? [],
    color: partial.color ?? null,
    pinned: partial.pinned ?? false,
    favorite: partial.favorite ?? false,
    locked: partial.locked ?? false,
    dayDate: partial.dayDate,
    createdAt: partial.createdAt ?? now,
    updatedAt: partial.updatedAt ?? now,
  };
}

describe('WeeklyDateStrip DST-safe date helpers', () => {
  it('computes exact integer week offsets across spring-forward and fall-back DST boundaries', () => {
    // US spring-forward (2026-03-08)
    expect(getWeekOffsetFromToday('2026-03-14', '2026-03-07')).toBe(1);
    expect(getWeekOffsetFromToday('2026-03-15', '2026-03-08')).toBe(1);
    expect(getWeekOffsetFromToday('2026-03-01', '2026-03-08')).toBe(-1);

    // US fall-back (2026-11-01)
    expect(getWeekOffsetFromToday('2026-11-08', '2026-11-01')).toBe(1);
    expect(getWeekOffsetFromToday('2026-10-25', '2026-11-01')).toBe(-1);
  });

  it('generates 7 consecutive Sun..Sat days for a given offset', () => {
    const days = getWeekDaysForOffset('2026-12-21', 0);
    expect(days).toHaveLength(7);
    expect(days[0].iso).toBe('2026-12-20');
    expect(days[0].weekdayShort).toBe('Sun');
    expect(days[6].iso).toBe('2026-12-26');
    expect(days[6].weekdayShort).toBe('Sat');

    const nextWeek = getWeekDaysForOffset('2026-12-21', 1);
    expect(nextWeek[0].iso).toBe('2026-12-27');
    expect(nextWeek[6].iso).toBe('2027-01-02');
  });

  it('builds month grids with out-of-month leading/trailing flags', () => {
    const cells = getMonthGridCells(2026, 11); // December 2026 (starts Tuesday)
    expect(cells.length % 7).toBe(0);
    expect(cells[0].inMonth).toBe(false);
    expect(cells[0].iso).toBe('2026-11-29');
    expect(cells[2].inMonth).toBe(true);
    expect(cells[2].iso).toBe('2026-12-01');
  });
});

describe('WeeklyDateStrip UI and monthly popover', () => {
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
    document.querySelectorAll('[data-testid="monthly-calendar-popover"]').forEach((el) => el.remove());
  });

  it('steps weeks, toggles Today button state, and renders note/today/expense/checklist dots with tooltips', () => {
    const onSelectDate = vi.fn();
    const markers: Record<string, CalendarDayMarker> = {
      '2026-12-21': { notesCount: 2, expenseCount: 1, checklistCount: 1 },
      '2026-12-22': { notesCount: 0, expenseCount: 0, checklistCount: 0 },
    };

    act(() => {
      root.render(
        <WeeklyDateStrip
          selectedIso="2026-12-22"
          todayIso="2026-12-22"
          onSelectDate={onSelectDate}
          getDayMarker={(iso) => markers[iso] ?? EMPTY_MARKER}
        />
      );
    });

    const todayBtn = container.querySelector('[data-testid="weekly-today-btn"]') as HTMLButtonElement;
    expect(todayBtn.disabled).toBe(true);

    // Today with 0 notes renders the 6px brown today dot
    const todayCell = container.querySelector('[data-testid="weekly-day-2026-12-22"]')!;
    const todayDot = todayCell.querySelector('[data-dot="today"]') as HTMLElement;
    expect(todayDot).not.toBeNull();
    expect(todayDot.title).toBe('Today');

    // Day with notes + ₹ + ✓ renders all three 4px dots with tooltips
    const activeCell = container.querySelector('[data-testid="weekly-day-2026-12-21"]')!;
    expect((activeCell.querySelector('[data-dot="notes"]') as HTMLElement).title).toBe('2 notes');
    expect(activeCell.querySelector('[data-dot="expense"]')).not.toBeNull();
    expect(activeCell.querySelector('[data-dot="checklist"]')).not.toBeNull();

    // Fixed h-[6px] dot track
    expect(activeCell.querySelector('[data-testid="calendar-dot-track"]')?.className).toContain('h-[6px]');

    // Step forward 1 week -> Today button enables
    act(() => {
      (container.querySelector('[data-testid="weekly-next-btn"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="weekly-day-2026-12-28"]')).not.toBeNull();
    expect(todayBtn.disabled).toBe(false);

    // Click Today -> jumps back and invokes onSelectDate
    act(() => {
      todayBtn.click();
    });
    expect(onSelectDate).toHaveBeenCalledWith('2026-12-22');
    expect(container.querySelector('[data-testid="weekly-day-2026-12-22"]')).not.toBeNull();
  });

  it('opens monthly popover via portal, hides dots on out-of-month cells, selects day, and closes on Escape / × / outside pointerdown', () => {
    const onSelectDate = vi.fn();
    const getDayMarker = vi.fn((iso: string) =>
      iso === '2026-12-10' ? { notesCount: 1, expenseCount: 0, checklistCount: 0 } : EMPTY_MARKER
    );

    act(() => {
      root.render(
        <WeeklyDateStrip
          selectedIso="2026-12-21"
          todayIso="2026-12-21"
          onSelectDate={onSelectDate}
          getDayMarker={getDayMarker}
        />
      );
    });

    // Not in DOM before opening; month markers not computed
    expect(document.body.querySelector('[data-testid="monthly-calendar-popover"]')).toBeNull();
    const callsBeforeOpen = getDayMarker.mock.calls.length;
    expect(callsBeforeOpen).toBe(7);

    // Open popover
    act(() => {
      (container.querySelector('[data-testid="weekly-date-pill"]') as HTMLButtonElement).click();
    });

    const popover = document.body.querySelector('[data-testid="monthly-calendar-popover"]') as HTMLElement;
    expect(popover).not.toBeNull();
    expect(popover.parentElement).toBe(document.body);
    expect(popover.style.position).toBe('fixed');
    expect(popover.style.zIndex).toBe('120');

    // Year select spans currentYear - 5 .. +9
    const yearOptions = Array.from(
      popover.querySelectorAll('[data-testid="popover-year-select"] option')
    ).map((o) => Number(o.getAttribute('value')));
    expect(yearOptions[0]).toBe(2021);
    expect(yearOptions[yearOptions.length - 1]).toBe(2035);

    // Out-of-month cell is muted with opacity-30 and no dots
    const outCell = popover.querySelector('[data-testid="popover-day-2026-11-29"]') as HTMLElement;
    expect(outCell.dataset.inMonth).toBe('false');
    expect(outCell.className).toContain('opacity-30');
    expect(outCell.querySelector('[data-testid="calendar-dot-track"]')).toBeNull();

    // Legend footer present
    expect(popover.textContent).toContain('Notes');
    expect(popover.textContent).toContain('₹');
    expect(popover.textContent).toContain('✓');

    // Selecting a day moves strip and closes popover
    act(() => {
      (popover.querySelector('[data-testid="popover-day-2026-12-10"]') as HTMLButtonElement).click();
    });
    expect(onSelectDate).toHaveBeenCalledWith('2026-12-10');
    expect(document.body.querySelector('[data-testid="monthly-calendar-popover"]')).toBeNull();

    // Re-open and close with Escape
    act(() => {
      (container.querySelector('[data-testid="weekly-date-pill"]') as HTMLButtonElement).click();
    });
    expect(document.body.querySelector('[data-testid="monthly-calendar-popover"]')).not.toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(document.body.querySelector('[data-testid="monthly-calendar-popover"]')).toBeNull();

    // Re-open and close with ×
    act(() => {
      (container.querySelector('[data-testid="weekly-date-pill"]') as HTMLButtonElement).click();
    });
    act(() => {
      (document.body.querySelector('[data-testid="popover-close-btn"]') as HTMLButtonElement).click();
    });
    expect(document.body.querySelector('[data-testid="monthly-calendar-popover"]')).toBeNull();

    // Re-open and close with outside pointerdown
    act(() => {
      (container.querySelector('[data-testid="weekly-date-pill"]') as HTMLButtonElement).click();
    });
    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(document.body.querySelector('[data-testid="monthly-calendar-popover"]')).toBeNull();
  });

  it('replaces the old Month/Week card in NoteList Calendar dock page', () => {
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const note = makeNote({
      id: 'n-today',
      title: 'Today Checklist',
      content: '- [x] Done\n- [ ] Pending',
      dayDate: todayIso,
    });

    act(() => {
      root.render(
        <NoteList
          heading="Notes"
          contextKind="all_notes"
          dockPage="calendar"
          notes={[note]}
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

    expect(container.querySelector('[data-testid="weekly-date-strip"]')).not.toBeNull();
    expect(container.textContent).toContain('Today Checklist');
    // Old Week/Month toggle button is gone
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.some((b) => b.textContent?.trim() === 'Month')).toBe(false);
    expect(buttons.some((b) => b.textContent?.trim() === 'Week')).toBe(false);
  });
});
