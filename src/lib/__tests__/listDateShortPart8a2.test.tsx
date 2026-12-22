import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDateFormatCache,
  DEFAULT_LIST_DATE_STYLE,
  formatDate,
  formatDateShort,
  normalizeListDateStyle,
} from '../dateFormat';
import {
  createInitialWorkspaceData,
  WORKSPACE_MIGRATIONS,
} from '../storage';
import { NoteList } from '../../components/NoteList';
import type { NoteItem, NotebookItem } from '../../types/jivanlekh';

const CURRENT_YEAR = new Date().getFullYear();

function makeNote(overrides: Partial<NoteItem> = {}): NoteItem {
  const sameYearIso = new Date(CURRENT_YEAR, 11, 21, 9, 30, 0).toISOString();
  return {
    id: 'n1',
    title: 'List Date Note',
    content: 'Preview line for testing short date display.',
    notebookId: 'nb_1',
    tags: [],
    pinned: false,
    createdAt: sameYearIso,
    updatedAt: sameYearIso,
    deletedAt: null,
    ...overrides,
  };
}

const NOTEBOOK: NotebookItem = {
  id: 'nb_1',
  name: 'Work',
  description: '',
  iconColor: 'blue',
  createdAt: new Date(CURRENT_YEAR, 0, 1).toISOString(),
  updatedAt: new Date(CURRENT_YEAR, 0, 1).toISOString(),
  deletedAt: null,
};

describe('PART 8A2 — formatDateShort for note list rows', () => {
  beforeEach(() => {
    clearDateFormatCache();
  });

  it('formats every month (Jan..Dec) in both DD-MON and DD-MM styles with two-digit days', () => {
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    const refNow = new Date(2026, 11, 22, 12, 0, 0);

    for (let m = 0; m < 12; m++) {
      const mm = String(m + 1).padStart(2, '0');
      const d = new Date(2026, m, 21, 10, 0, 0);
      expect(formatDateShort(d, 'DD-MON', refNow)).toBe(`21-${months[m]}`);
      expect(formatDateShort(d, 'DD-MM', refNow)).toBe(`21-${mm}`);
    }
  });

  it('pads single-digit days and handles leap day (29-02) accurately', () => {
    const leapNow = new Date(2028, 5, 1, 12, 0, 0);
    const nonLeapNow = new Date(2026, 5, 1, 12, 0, 0);

    expect(formatDateShort(new Date(2028, 0, 5), 'DD-MON', leapNow)).toBe('05-Jan');
    expect(formatDateShort(new Date(2028, 0, 5), 'DD-MM', leapNow)).toBe('05-01');
    expect(formatDateShort(new Date(2028, 8, 9), 'DD-MON', leapNow)).toBe('09-Sep');
    expect(formatDateShort(new Date(2028, 8, 9), 'DD-MM', leapNow)).toBe('09-09');

    // Leap day in current leap year omits year
    expect(formatDateShort('2028-02-29', 'DD-MON', leapNow)).toBe('29-Feb');
    expect(formatDateShort('2028-02-29', 'DD-MM', leapNow)).toBe('29-02');

    // Leap day from an earlier year appends year
    expect(formatDateShort('2024-02-29', 'DD-MON', nonLeapNow)).toBe('29-Feb-2024');
    expect(formatDateShort('2024-02-29', 'DD-MM', nonLeapNow)).toBe('29-02-2024');
  });

  it('appends -YYYY when year differs from current year and leaves formatDate as full DD-MM-YYYY', () => {
    const refNow = new Date(2026, 11, 22, 12, 0, 0);

    expect(formatDateShort('2026-12-21', 'DD-MON', refNow)).toBe('21-Dec');
    expect(formatDateShort('2026-12-21', 'DD-MM', refNow)).toBe('21-12');
    expect(formatDateShort('2025-12-21', 'DD-MON', refNow)).toBe('21-Dec-2025');
    expect(formatDateShort('2025-12-21', 'DD-MM', refNow)).toBe('21-12-2025');
    expect(formatDateShort('2027-01-03', 'DD-MON', refNow)).toBe('03-Jan-2027');
    expect(formatDateShort('2027-01-03', 'DD-MM', refNow)).toBe('03-01-2027');

    // Full formatter remains unchanged
    expect(formatDate('2026-12-21')).toBe('21-12-2026');
    expect(formatDateShort(null, 'DD-MON', refNow)).toBe('—');
    expect(formatDateShort('not-a-date', 'DD-MM', refNow)).toBe('—');
  });

  it('defaults and normalizes listDateStyle setting and persists via workspace migration defaults', () => {
    expect(DEFAULT_LIST_DATE_STYLE).toBe('DD-MON');
    expect(normalizeListDateStyle(undefined)).toBe('DD-MON');
    expect(normalizeListDateStyle('invalid')).toBe('DD-MON');
    expect(normalizeListDateStyle('DD-MM')).toBe('DD-MM');
    expect(normalizeListDateStyle('DD-MON')).toBe('DD-MON');

    const initial = createInitialWorkspaceData();
    expect(initial.settings.listDateStyle).toBe('DD-MON');

    const m0 = WORKSPACE_MIGRATIONS[0];
    const migratedDefault = m0.migrate({ settings: {} }) as {
      settings: { listDateStyle?: string };
    };
    expect(migratedDefault.settings.listDateStyle).toBe('DD-MON');

    const migratedPreserved = m0.migrate({ settings: { listDateStyle: 'DD-MM' } }) as {
      settings: { listDateStyle?: string };
    };
    expect(migratedPreserved.settings.listDateStyle).toBe('DD-MM');
  });
});

describe('PART 8A2 — NoteList row date display & View menu toggle', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    clearDateFormatCache();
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

  function renderList(opts: {
    compact: boolean;
    notes: NoteItem[];
    listDateStyle?: 'DD-MON' | 'DD-MM';
    onListDateStyleChange?: (style: 'DD-MON' | 'DD-MM') => void;
  }) {
    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          contextKind="all_notes"
          notes={opts.notes}
          notebooks={[NOTEBOOK]}
          selectedNoteId={null}
          sortBy="updated"
          compact={opts.compact}
          listDateStyle={opts.listDateStyle}
          onListDateStyleChange={opts.onListDateStyleChange}
          onToggleCompact={vi.fn()}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
        />
      );
    });
  }

  it('shows DD-MON by default and switches instantly to DD-MM in both Brief and Compact rows while preserving 11px muted styling and previous-year suffix', () => {
    const prevYear = CURRENT_YEAR - 1;
    const notes = [
      makeNote({
        id: 'curr',
        title: 'Current Year',
        updatedAt: new Date(CURRENT_YEAR, 11, 21, 9, 0).toISOString(),
      }),
      makeNote({
        id: 'prev',
        title: 'Previous Year',
        updatedAt: new Date(prevYear, 11, 21, 9, 0).toISOString(),
      }),
    ];

    // Brief mode, default DD-MON
    renderList({ compact: false, notes });
    let dateEls = Array.from(container.querySelectorAll('[data-testid="note-row-date"]'));
    expect(dateEls.map((el) => el.textContent)).toEqual([
      '21-Dec',
      `21-Dec-${prevYear}`,
    ]);
    for (const el of dateEls) {
      expect(el.className).toContain('text-[11px]');
      expect(el.className).toContain('text-[var(--jl-muted)]');
      expect(el.className).toContain('leading-[16px]');
    }

    // Open ⋮ menu and toggle DD-MM
    const onChange = vi.fn();
    renderList({ compact: false, notes, onListDateStyleChange: onChange });
    const moreBtn = container.querySelector(
      'button[aria-label="Notes options"]'
    ) as HTMLButtonElement | null;
    expect(moreBtn).toBeTruthy();
    act(() => {
      moreBtn!.click();
    });
    const ddMmBtn = document.body.querySelector(
      '[data-testid="list-date-style-DD-MM"]'
    ) as HTMLButtonElement | null;
    expect(ddMmBtn).toBeTruthy();
    act(() => {
      ddMmBtn!.click();
    });
    expect(onChange).toHaveBeenCalledWith('DD-MM');

    dateEls = Array.from(container.querySelectorAll('[data-testid="note-row-date"]'));
    expect(dateEls.map((el) => el.textContent)).toEqual([
      '21-12',
      `21-12-${prevYear}`,
    ]);

    // Compact mode controlled with DD-MON and DD-MM
    renderList({ compact: true, notes, listDateStyle: 'DD-MON' });
    dateEls = Array.from(container.querySelectorAll('[data-testid="note-row-date"]'));
    expect(dateEls.map((el) => el.textContent)).toEqual([
      '21-Dec',
      `21-Dec-${prevYear}`,
    ]);

    renderList({ compact: true, notes, listDateStyle: 'DD-MM' });
    dateEls = Array.from(container.querySelectorAll('[data-testid="note-row-date"]'));
    expect(dateEls.map((el) => el.textContent)).toEqual([
      '21-12',
      `21-12-${prevYear}`,
    ]);
  });
});
