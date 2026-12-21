import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotebookItem, NoteItem, TagItem } from '../../types/jivanlekh';
import {
  buildTagMetadataIndex,
  queryTagAutocomplete,
  resolveCanonicalTagToAdd,
} from '../tagIndex';
import { NoteList } from '../../components/NoteList';
import { PageHeader } from '../../components/ui/PageHeader';
import { TagAutocompleteInput } from '../../components/ui/TagAutocompleteInput';
import { DayNotesCalendarView } from '../../components/DayNotesCalendarView';
import { RemindersView } from '../../components/RemindersView';
import { TrashBinView } from '../../components/TrashBinView';

function makeNote(overrides: Partial<NoteItem>): NoteItem {
  return {
    id: overrides.id ?? `n_${Math.random().toString(36).slice(2, 7)}`,
    title: overrides.title ?? 'Untitled',
    content: overrides.content ?? '',
    workspaceId: 'ws_default',
    notebookId: overrides.notebookId ?? null,
    tags: overrides.tags ?? [],
    pinned: overrides.pinned ?? false,
    favorite: overrides.favorite ?? false,
    color: overrides.color ?? 'gray',
    createdAt: overrides.createdAt ?? '2026-12-01T10:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-12-10T10:00:00.000Z',
    deletedAt: overrides.deletedAt ?? null,
    ...overrides,
  };
}

function makeNotebook(overrides: Partial<NotebookItem>): NotebookItem {
  return {
    id: overrides.id ?? 'nb_1',
    name: overrides.name ?? 'Work',
    description: overrides.description ?? '',
    workspaceId: 'ws_default',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

function makeTag(overrides: Partial<TagItem>): TagItem {
  return {
    id: overrides.id ?? `t_${Math.random().toString(36).slice(2, 6)}`,
    name: overrides.name ?? 'tag',
    createdAt: overrides.createdAt ?? '2026-12-01T00:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-12-01T00:00:00.000Z',
    deletedAt: overrides.deletedAt ?? null,
    ...overrides,
  };
}

describe('PART 7B — Note list cleanup, consistent headers, tag autocomplete', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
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

  it('sorts pinned first in every sort order and removes PINNED/ALL section headers', () => {
    const notes: NoteItem[] = [
      makeNote({ id: 'reg_a', title: 'Alpha', pinned: false, updatedAt: '2026-12-15T00:00:00.000Z' }),
      makeNote({ id: 'pin_z', title: 'Zulu Pinned', pinned: true, updatedAt: '2026-12-01T00:00:00.000Z' }),
      makeNote({ id: 'reg_b', title: 'Beta', pinned: false, updatedAt: '2026-12-10T00:00:00.000Z' }),
    ];

    const render = (sortBy: 'updated' | 'created' | 'title', sortDirection: 'asc' | 'desc') =>
      act(() => {
        root.render(
          <NoteList
            heading="All Notes"
            notes={notes}
            notebooks={[]}
            tags={[]}
            selectedNoteId={null}
            sortBy={sortBy}
            sortDirection={sortDirection}
            compact={false}
            onToggleCompact={vi.fn()}
            onSortChange={vi.fn()}
            onSelectNote={vi.fn()}
            onCreateNote={vi.fn()}
            onSoftDeleteNote={vi.fn()}
          />
        );
      });

    render('title', 'asc');
    expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)).toEqual([
      'Zulu Pinned',
      'Alpha',
      'Beta',
    ]);
    expect(container.textContent).not.toContain('PINNED ·');

    render('title', 'desc');
    expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)).toEqual([
      'Zulu Pinned',
      'Beta',
      'Alpha',
    ]);

    render('updated', 'desc');
    expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)).toEqual([
      'Zulu Pinned',
      'Alpha',
      'Beta',
    ]);
  });

  it('renders 6 compact icon-only bottom tabs in exact order with accessible labels and 44px hit areas', () => {
    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          notes={[makeNote({ id: 'n1', title: 'One' })]}
          notebooks={[]}
          tags={[]}
          selectedNoteId={null}
          sortBy="updated"
          compact={false}
          onToggleCompact={vi.fn()}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
        />
      );
    });

    const nav = container.querySelector('nav[aria-label="Bottom navigation"]');
    expect(nav).toBeTruthy();
    const tabs = Array.from(nav!.querySelectorAll('button'));
    expect(tabs.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Notes',
      'Notebooks',
      'Tags',
      'Calendar',
      'Pinned',
      'Starred',
    ]);
    for (const tab of tabs) {
      expect(tab.textContent?.trim()).toBe('');
      expect(tab.getAttribute('title')).toBe(tab.getAttribute('aria-label'));
      expect(tab.className).toContain('h-[36px]');
      expect(tab.className).toContain('before:-inset-y-1');
    }
  });

  it('separates Notebook chip and plain #tag text on NoteCard and in search suggestions', () => {
    const notebooks = [makeNotebook({ id: 'nb_proj', name: 'Project Alpha' })];
    const tags = [makeTag({ id: 't1', name: 'project' })];
    const notes = [
      makeNote({
        id: 'n1',
        title: 'Launch plan',
        notebookId: 'nb_proj',
        tags: ['project', 'Q4'],
      }),
    ];

    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          notes={notes}
          notebooks={notebooks}
          tags={tags}
          notebookCounts={{ nb_proj: 1 }}
          tagCounts={{ project: 1 }}
          selectedNoteId={null}
          sortBy="updated"
          compact={false}
          onToggleCompact={vi.fn()}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
        />
      );
    });

    // Card separation
    const nbChip = container.querySelector('[data-testid="note-card-notebook"]');
    const tagsGroup = container.querySelector('[data-testid="note-card-tags"]');
    expect(nbChip?.textContent).toContain('Project Alpha');
    expect(tagsGroup).toBeTruthy();
    expect(nbChip!.contains(tagsGroup)).toBe(false);
    const tagEls = Array.from(tagsGroup!.querySelectorAll('[data-testid="note-card-tag"]'));
    expect(tagEls.map((el) => el.textContent)).toEqual(['#project', '#Q4']);

    // Search suggestions separation (expand compact single-row search first)
    const searchToggleBtn = container.querySelector(
      '[data-testid="header-search-btn"]'
    ) as HTMLButtonElement;
    expect(searchToggleBtn).toBeTruthy();
    act(() => {
      searchToggleBtn.click();
    });
    const searchInput = container.querySelector('input[data-page-header-search]') as HTMLInputElement;
    act(() => {
      searchInput.focus();
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      setter?.call(searchInput, 'proj');
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const nbGroup = container.querySelector('[data-testid="search-suggestions-notebooks"]');
    const tGroup = container.querySelector('[data-testid="search-suggestions-tags"]');
    expect(nbGroup?.textContent).toContain('Notebooks');
    expect(nbGroup?.textContent).toContain('Project Alpha');
    expect(tGroup?.textContent).toContain('Tags');
    expect(tGroup?.textContent).toContain('#project');
  });

  it('uses shared flat PageHeader on DayNotes, Reminders, and Bin views', () => {
    act(() => {
      root.render(
        <DayNotesCalendarView
          notes={[]}
          reminders={[]}
          onOpenOrCreateDayNote={vi.fn()}
          onOpenNote={vi.fn()}
          onBack={vi.fn()}
        />
      );
    });
    expect(container.querySelector('[data-testid="page-header"] h1')?.textContent).toBe('Day Notes');

    act(() => {
      root.render(
        <RemindersView
          reminders={[]}
          notes={[]}
          onCreateReminder={vi.fn()}
          onToggleReminder={vi.fn()}
          onSoftDeleteReminder={vi.fn()}
          onOpenLinkedNote={vi.fn()}
        />
      );
    });
    expect(container.querySelector('[data-testid="page-header"] h1')?.textContent).toBe('Reminders');

    act(() => {
      root.render(
        <TrashBinView
          deletedNotes={[]}
          deletedNotebooks={[]}
          deletedReminders={[]}
          onRestoreNote={vi.fn()}
          onHardDeleteNote={vi.fn()}
          onRestoreNotebook={vi.fn()}
          onHardDeleteNotebook={vi.fn()}
          onRestoreReminder={vi.fn()}
          onHardDeleteReminder={vi.fn()}
          onEmptyBin={vi.fn()}
        />
      );
    });
    expect(container.querySelector('[data-testid="page-header"] h1')?.textContent).toBe('Bin');

    act(() => {
      root.render(
        <PageHeader
          title="Notes"
          count={42}
          activeFilter={{ label: 'Pinned', onClear: vi.fn() }}
        />
      );
    });
    expect(container.querySelector('[data-testid="page-header"]')?.textContent).toContain('· 42');
    expect(container.querySelector('button[aria-label="Clear Pinned filter"]')).toBeTruthy();
  });

  it('indexes 5,000 notes & tags from metadata only in < 30 ms without scanning content', () => {
    let contentGetterCalls = 0;
    const notes: NoteItem[] = [];
    const tags: TagItem[] = [];
    for (let i = 0; i < 5000; i += 1) {
      const note = makeNote({
        id: `perf_${i}`,
        tags: [`tag${i % 120}`, `cat${i % 30}`],
        updatedAt: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T10:00:00.000Z`,
      });
      Object.defineProperty(note, 'content', {
        get() {
          contentGetterCalls += 1;
          return 'should never be read';
        },
        enumerable: true,
      });
      notes.push(note);
      tags.push(makeTag({ id: `tg_${i}`, name: `Tag${i}` }));
    }

    const t0 = performance.now();
    const index = buildTagMetadataIndex(tags, notes);
    const res = queryTagAutocomplete(index, '#tag1', [], 6);
    const elapsed = performance.now() - t0;

    expect(contentGetterCalls).toBe(0);
    expect(res.suggestions.length).toBeLessThanOrEqual(6);
    expect(res.suggestions[0].key.startsWith('tag1')).toBe(true);
    expect(elapsed).toBeLessThan(30);
  });

  it('supports prefix-first, contains-second, # stripping, exclusion, keyboard nav, and Create row', () => {
    const tags = [
      makeTag({ id: '1', name: 'Finance', updatedAt: '2026-12-10T00:00:00.000Z' }),
      makeTag({ id: '2', name: 'PersonalFinance', updatedAt: '2026-12-09T00:00:00.000Z' }),
      makeTag({ id: '3', name: 'Fitness', updatedAt: '2026-12-08T00:00:00.000Z' }),
    ];
    const notes = [
      makeNote({ id: 'a', tags: ['Finance', 'Fitness'], updatedAt: '2026-12-15T00:00:00.000Z' }),
      makeNote({ id: 'b', tags: ['PersonalFinance'], updatedAt: '2026-12-14T00:00:00.000Z' }),
    ];
    const idx = buildTagMetadataIndex(tags, notes);

    // Prefix first ("fin" -> Finance before PersonalFinance), ignores leading #
    const prefixRes = queryTagAutocomplete(idx, '#fin', [], 6);
    expect(prefixRes.suggestions.map((s) => s.name)).toEqual(['Finance', 'PersonalFinance']);
    expect(prefixRes.canCreate).toBe(true);
    expect(prefixRes.createName).toBe('fin');

    // Excludes tags already on the note
    const exclRes = queryTagAutocomplete(idx, 'fin', ['finance'], 6);
    expect(exclRes.suggestions.map((s) => s.name)).toEqual(['PersonalFinance']);

    // Case-insensitive duplicate prevention preserves canonical capitalization
    expect(resolveCanonicalTagToAdd('#FINANCE', tags, notes, [])).toEqual({
      name: 'Finance',
      created: false,
    });
    expect(resolveCanonicalTagToAdd('finance', tags, notes, ['Finance'])).toBeNull();

    // Interactive keyboard selection on TagAutocompleteInput
    const onSelectTag = vi.fn();
    act(() => {
      root.render(
        <TagAutocompleteInput
          existingTags={tags}
          notes={notes}
          onSelectTag={onSelectTag}
          ariaLabel="Test tag input"
        />
      );
    });
    const input = container.querySelector('input[role="combobox"]') as HTMLInputElement;
    act(() => {
      input.focus();
    });
    // Empty focus shows recent tags
    expect(container.querySelectorAll('[role="option"]').length).toBe(3);

    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      setter?.call(input, 'fin');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // Move down to PersonalFinance and press Enter
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onSelectTag).toHaveBeenCalledWith('PersonalFinance', { created: false });

    // Escape closes dropdown
    act(() => {
      input.blur();
      input.focus();
    });
    expect(container.querySelector('[role="listbox"]')).toBeTruthy();
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('[role="listbox"]')).toBeNull();
  });
});
