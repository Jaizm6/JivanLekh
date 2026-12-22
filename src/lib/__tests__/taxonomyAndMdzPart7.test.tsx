import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import {
  computeCaseInsensitiveTagCounts,
  computeNotebookStats,
  computeTagRecentUseMap,
  findCaseDuplicateTagGroups,
  findDuplicateTagByCase,
  getTagCountCaseInsensitive,
  mergeDuplicateTagsInState,
  partitionPinnedAndRegularNotes,
  softDeleteNotebookInState,
  softDeleteUnusedTagsInState,
  toLocalIsoDateKey,
} from '../taxonomyUtils';
import { NotebooksTagsManagerView } from '../../components/NotebooksTagsManagerView';
import { NoteList } from '../../components/NoteList';
import { DayNotesCalendarView } from '../../components/DayNotesCalendarView';
import * as backupExportImport from '../backupExportImport';
import type {
  NotebookItem,
  NoteItem,
  ReminderItem,
  TagItem,
} from '../../types/jivanlekh';

const NOW = '2026-12-12T10:00:00.000Z';

function makeNote(partial: Partial<NoteItem> & { id: string }): NoteItem {
  return {
    title: 'Untitled',
    content: 'Body text',
    notebookId: 'nb_default',
    tags: [],
    pinned: false,
    favorite: false,
    locked: false,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...partial,
  };
}

function makeNotebook(
  partial: Partial<NotebookItem> & { id: string; name: string }
): NotebookItem {
  return {
    description: '',
    workspaceId: 'ws_default',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...partial,
  };
}

function makeTag(partial: Partial<TagItem> & { id: string; name: string }): TagItem {
  return {
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...partial,
  };
}

let container: HTMLDivElement;
let root: Root;

function mount(element: React.ReactElement) {
  act(() => {
    root.render(element);
  });
}

function clickEl(el: Element | null | undefined) {
  expect(el, 'Expected element to exist before clicking').toBeTruthy();
  act(() => {
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

function findButtonByText(text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text)
  );
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.restoreAllMocks();
});

describe('Part 7 — Notebooks, tags, note list & calendar fixes', () => {
  describe('Pure helpers: case-insensitive tags, non-trashed counts, notebook deletion & partition', () => {
    it('computes tag counts case-insensitively and excludes trashed notes', () => {
      const notes: NoteItem[] = [
        makeNote({ id: 'n1', tags: ['Work', 'work', 'Focus'] }),
        makeNote({ id: 'n2', tags: ['WORK'] }),
        makeNote({ id: 'n3', tags: ['Work', 'Secret'], deletedAt: NOW }),
      ];

      const counts = computeCaseInsensitiveTagCounts(notes);
      expect(counts).toEqual({ work: 2, focus: 1 });
      expect(getTagCountCaseInsensitive(counts, 'Work')).toBe(2);
      expect(getTagCountCaseInsensitive(counts, 'WORK')).toBe(2);
      expect(getTagCountCaseInsensitive(counts, 'Secret')).toBe(0);
    });

    it('detects duplicate tags differing by case and merges them into canonical tags', () => {
      const tags: TagItem[] = [
        makeTag({ id: 't1', name: 'Work', pinned: true, createdAt: '2026-12-01T00:00:00.000Z' }),
        makeTag({ id: 't2', name: 'work', createdAt: '2026-12-02T00:00:00.000Z' }),
        makeTag({ id: 't3', name: 'WORK', createdAt: '2026-12-03T00:00:00.000Z' }),
        makeTag({ id: 't4', name: 'Unused' }),
      ];
      const notes: NoteItem[] = [
        makeNote({ id: 'n1', tags: ['work', 'WORK', 'Personal'] }),
      ];

      expect(findDuplicateTagByCase(tags, 'Work')?.id).toBe('t1');
      const groups = findCaseDuplicateTagGroups(tags);
      expect(groups).toHaveLength(1);
      expect(groups[0].canonical.id).toBe('t1');
      expect(groups[0].duplicates.map((d) => d.id)).toEqual(['t2', 't3']);

      const merged = mergeDuplicateTagsInState(tags, notes, '2026-12-12T12:00:00.000Z');
      expect(merged.mergedCount).toBe(2);
      expect(merged.tags.find((t) => t.id === 't1')?.deletedAt).toBeNull();
      expect(merged.tags.find((t) => t.id === 't2')?.deletedAt).toBe('2026-12-12T12:00:00.000Z');
      expect(merged.tags.find((t) => t.id === 't3')?.deletedAt).toBe('2026-12-12T12:00:00.000Z');
      expect(merged.notes[0].tags).toEqual(['Work', 'Personal']);

      const deletedUnused = softDeleteUnusedTagsInState(merged.tags, merged.notes);
      expect(deletedUnused.deletedIds).toEqual(['t4']);
      expect(deletedUnused.tags.find((t) => t.id === 't4')?.deletedAt).toBeTruthy();
    });

    it('excludes trashed notes from notebook stats and moves notes to default notebook on delete', () => {
      const notebooks: NotebookItem[] = [
        makeNotebook({ id: 'nb_default', name: 'General', isDefault: true }),
        makeNotebook({ id: 'nb_projects', name: 'Projects' }),
      ];
      const notes: NoteItem[] = [
        makeNote({
          id: 'n1',
          notebookId: 'nb_projects',
          pinned: true,
          updatedAt: '2026-12-12T08:00:00.000Z',
        }),
        makeNote({
          id: 'n2',
          notebookId: 'nb_default',
          clonedNotebookIds: ['nb_projects'],
          updatedAt: '2026-12-11T08:00:00.000Z',
        }),
        makeNote({
          id: 'n3',
          notebookId: 'nb_projects',
          pinned: true,
          deletedAt: NOW,
        }),
      ];

      const stats = computeNotebookStats(notes);
      expect(stats.get('nb_projects')?.total).toBe(2);
      expect(stats.get('nb_projects')?.pinned).toBe(1);

      const defaultRes = softDeleteNotebookInState(notebooks, notes, 'nb_default');
      expect(defaultRes.deleted).toBe(false);

      const delRes = softDeleteNotebookInState(notebooks, notes, 'nb_projects');
      expect(delRes.deleted).toBe(true);
      expect(delRes.fallbackDefaultId).toBe('nb_default');
      expect(delRes.notebooks.find((b) => b.id === 'nb_projects')?.deletedAt).toBeTruthy();
      expect(delRes.notes.find((n) => n.id === 'n1')?.notebookId).toBe('nb_default');
      expect(delRes.notes.find((n) => n.id === 'n2')?.clonedNotebookIds).toEqual([]);
    });

    it('partitions pinned before regular notes without relying on input sort order', () => {
      const notes = [
        makeNote({ id: 'r1', pinned: false, title: 'Regular 1' }),
        makeNote({ id: 'p1', pinned: true, title: 'Pinned 1' }),
        makeNote({ id: 'r2', pinned: false, title: 'Regular 2' }),
        makeNote({ id: 'p2', pinned: true, title: 'Pinned 2' }),
      ];
      const part = partitionPinnedAndRegularNotes(notes);
      expect(part.orderedNotes.map((n) => n.id)).toEqual(['p1', 'p2', 'r1', 'r2']);
      expect(part.pinnedNotes.map((n) => n.id)).toEqual(['p1', 'p2']);
      expect(part.regularNotes.map((n) => n.id)).toEqual(['r1', 'r2']);
      expect(part.groupIndexMap.get('p2')).toBe(1);
      expect(part.groupIndexMap.get('r1')).toBe(0);
    });
  });

  describe('Timezone Calendar & Day Notes local date grouping', () => {
    const prevTz = process.env.TZ;

    afterEach(() => {
      if (prevTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = prevTz;
      }
    });

    it('groups notes by local date (TZ=Asia/Kolkata vs America/Los_Angeles) instead of UTC slice', () => {
      // 2026-12-19T20:00:00Z = Dec 20 01:30 in Asia/Kolkata, Dec 19 12:00 in America/Los_Angeles
      const lateUtcIso = '2026-12-19T20:00:00.000Z';

      process.env.TZ = 'Asia/Kolkata';
      expect(toLocalIsoDateKey(lateUtcIso)).toBe('2026-12-20');

      const kolkataReminders: ReminderItem[] = [
        {
          id: 'rem_1',
          noteId: 'n_kolkata',
          title: 'Evening check',
          dueAt: lateUtcIso,
          repeat: 'none',
          completed: false,
          createdAt: lateUtcIso,
          updatedAt: lateUtcIso,
        },
      ];
      const kolkataNotes = [
        makeNote({
          id: 'n_kolkata',
          title: 'Late UTC note',
          createdAt: lateUtcIso,
          updatedAt: lateUtcIso,
        }),
      ];

      mount(
        <DayNotesCalendarView
          key="kolkata"
          notes={kolkataNotes}
          reminders={kolkataReminders}
          onOpenOrCreateDayNote={vi.fn()}
          onOpenNote={vi.fn()}
          onBack={vi.fn()}
        />
      );

      // Expand to Month view so Dec 19 and Dec 20 are both rendered regardless of week anchor
      clickEl(findButtonByText('Month'));

      // Select Dec 20 in Asia/Kolkata -> should show the note and reminder
      const dec20Btn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '20'
      );
      clickEl(dec20Btn);
      expect(container.textContent).toContain('Late UTC note');
      expect(container.textContent).toContain('Evening check');

      // Switch to America/Los_Angeles -> same timestamp is 2026-12-19
      process.env.TZ = 'America/Los_Angeles';
      expect(toLocalIsoDateKey(lateUtcIso)).toBe('2026-12-19');

      mount(
        <DayNotesCalendarView
          key="la"
          notes={kolkataNotes}
          reminders={kolkataReminders}
          onOpenOrCreateDayNote={vi.fn()}
          onOpenNote={vi.fn()}
          onBack={vi.fn()}
        />
      );

      clickEl(findButtonByText('Month'));
      const dec19Btn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '19'
      );
      clickEl(dec19Btn);
      expect(container.textContent).toContain('Late UTC note');
      expect(container.textContent).toContain('Evening check');
    });

    it('NoteList dock calendar uses all active calendarNotes instead of filtered notes list', () => {
      const todayKey = toLocalIsoDateKey(new Date())!;
      const filteredNotes = [
        makeNote({ id: 'n_filt', title: 'Visible Filtered Note', updatedAt: '2020-01-01T12:00:00.000Z' }),
      ];
      const allActiveNotes = [
        ...filteredNotes,
        makeNote({
          id: 'n_other_nb',
          title: 'Other Notebook Today Note',
          notebookId: 'nb_other',
          updatedAt: new Date().toISOString(),
          dayDate: todayKey,
        }),
        makeNote({
          id: 'n_trashed',
          title: 'Deleted Today Note',
          deletedAt: NOW,
          dayDate: todayKey,
        }),
      ];

      mount(
        <NoteList
          heading="Filtered Notebook"
          notes={filteredNotes}
          calendarNotes={allActiveNotes}
          notebooks={[makeNotebook({ id: 'nb_default', name: 'General', isDefault: true })]}
          selectedNoteId={null}
          sortBy="updated"
          compact={false}
          dockPage="calendar"
          onToggleCompact={vi.fn()}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
        />
      );

      expect(container.textContent).toContain('Other Notebook Today Note');
      expect(container.textContent).not.toContain('Deleted Today Note');
    });
  });

  describe('Notebooks & Tags Manager UI', () => {
    it('supports Grid/List toggle, stitched thumbnail rows with metadata, and >=44px touch targets', () => {
      const notebooks: NotebookItem[] = [
        makeNotebook({ id: 'nb_default', name: 'Journal', isDefault: true }),
        makeNotebook({ id: 'nb_work', name: 'Field Notes' }),
      ];
      const notes: NoteItem[] = [
        makeNote({
          id: 'n1',
          notebookId: 'nb_work',
          pinned: true,
          updatedAt: '2026-12-12T10:00:00.000Z',
        }),
        makeNote({
          id: 'n2',
          notebookId: 'nb_work',
          pinned: false,
          updatedAt: '2026-12-11T10:00:00.000Z',
        }),
        makeNote({
          id: 'n_trash',
          notebookId: 'nb_work',
          pinned: true,
          deletedAt: NOW,
        }),
      ];
      const onOpenNotebook = vi.fn();

      mount(
        <NotebooksTagsManagerView
          initialTab="notebooks"
          notebooks={notebooks}
          notes={notes}
          tags={[]}
          onSwitchTab={vi.fn()}
          onOpenNotebook={onOpenNotebook}
          onCreateNotebook={vi.fn()}
          onUpdateNotebook={vi.fn()}
          onSoftDeleteNotebook={vi.fn()}
          onOpenTag={vi.fn()}
          onCreateTag={vi.fn()}
          onUpdateTag={vi.fn()}
          onMergeTags={vi.fn()}
          onDeleteTag={vi.fn()}
          onBack={vi.fn()}
        />
      );

      // Flat shared PageHeader (no eyebrow slab)
      expect(container.querySelector('[data-testid="page-header"]')).toBeTruthy();
      expect(container.textContent).toContain('Notebooks');

      // Switch to List layout via ⋮ overflow menu
      const nbMenuBtn = container.querySelector('button[aria-label="Notebooks options"]');
      expect(nbMenuBtn).toBeTruthy();
      clickEl(nbMenuBtn);
      const listToggle = Array.from(
        container.querySelectorAll('[role="menuitemradio"]')
      ).find((el) => el.textContent?.includes('List view'));
      expect(listToggle).toBeTruthy();
      clickEl(listToggle);

      // Row shows stitched row details: non-trashed count + Updated date + pinned count
      const row = container.querySelector('[role="button"][aria-label="Open notebook Field Notes"]');
      expect(row).toBeTruthy();
      expect(row!.textContent).toContain('Field Notes');
      expect(row!.textContent).toContain('1 pinned');
      expect(row!.textContent).toMatch(/Updated\s+12-12-2026\s+·\s+1 pinned/);
      expect(row!.textContent).toContain('2');

      const openBtn = container.querySelector(
        'button[aria-label="Open notebook Field Notes"]'
      );
      expect(openBtn?.className).toContain('min-w-[44px]');
      expect(openBtn?.className).toContain('min-h-[44px]');
      clickEl(openBtn);
      expect(onOpenNotebook).toHaveBeenCalledWith('nb_work');
    });

    it('enforces case-insensitive duplicate prevention, Merge duplicates, Recent use sort, and Unused bulk delete', () => {
      const tags: TagItem[] = [
        makeTag({ id: 't1', name: 'Work', createdAt: '2026-12-01T00:00:00.000Z' }),
        makeTag({ id: 't2', name: 'work', createdAt: '2026-12-02T00:00:00.000Z' }),
        makeTag({ id: 't3', name: 'OlderUsed', createdAt: '2026-12-01T00:00:00.000Z' }),
        makeTag({ id: 't4', name: 'OrphanTag', createdAt: '2026-12-01T00:00:00.000Z' }),
      ];
      const notes: NoteItem[] = [
        makeNote({ id: 'n1', tags: ['WORK'], updatedAt: '2026-12-15T10:00:00.000Z' }),
        makeNote({ id: 'n2', tags: ['OlderUsed'], updatedAt: '2026-12-05T10:00:00.000Z' }),
      ];
      const onCreateTag = vi.fn();
      const onMergeDuplicateTags = vi.fn();
      const onDeleteUnusedTags = vi.fn();

      mount(
        <NotebooksTagsManagerView
          initialTab="tags"
          notebooks={[]}
          notes={notes}
          tags={tags}
          onSwitchTab={vi.fn()}
          onOpenNotebook={vi.fn()}
          onCreateNotebook={vi.fn()}
          onUpdateNotebook={vi.fn()}
          onSoftDeleteNotebook={vi.fn()}
          onOpenTag={vi.fn()}
          onCreateTag={onCreateTag}
          onUpdateTag={vi.fn()}
          onMergeTags={vi.fn()}
          onDeleteTag={vi.fn()}
          onMergeDuplicateTags={onMergeDuplicateTags}
          onDeleteUnusedTags={onDeleteUnusedTags}
          onBack={vi.fn()}
        />
      );

      // Open New Tag modal and attempt case duplicate
      clickEl(findButtonByText('New Tag'));
      const input = document.body.querySelector(
        'input[placeholder="Tag name (e.g. finance, travel, priority)"]'
      ) as HTMLInputElement;
      expect(input).toBeTruthy();
      act(() => {
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value'
        )?.set;
        setter?.call(input, 'WORK');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const form = input.closest('form')!;
      act(() => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      expect(onCreateTag).not.toHaveBeenCalled();
      expect(document.body.textContent).toContain('Tag "Work" already exists');
      clickEl(
        Array.from(document.body.querySelectorAll('button')).find(
          (b) => b.textContent?.trim() === 'Cancel'
        )
      );

      // Sort by Recent use via dedicated Sort button -> Work (Dec 15) appears before OlderUsed (Dec 5)
      clickEl(container.querySelector('button[aria-label="Sort tags"]'));
      const recentSortBtn = Array.from(
        container.querySelectorAll('[role="menuitemradio"]')
      ).find((el) => el.textContent?.includes('Recent use'));
      clickEl(recentSortBtn);
      const recentMap = computeTagRecentUseMap(notes);
      expect(recentMap['work']).toBeGreaterThan(recentMap['olderused']);

      // Merge duplicates confirmation via ⋮ menu
      clickEl(container.querySelector('button[aria-label="Tags options"]'));
      const mergeDupBtn = Array.from(
        container.querySelectorAll('[role="menuitem"]')
      ).find((el) => el.textContent?.includes('Merge duplicates'));
      expect(mergeDupBtn).toBeTruthy();
      clickEl(mergeDupBtn);
      expect(document.body.textContent).toContain('Merge case-duplicate tags?');
      const confirmMergeBtn = Array.from(document.body.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Confirm Merge'
      );
      clickEl(confirmMergeBtn);
      expect(onMergeDuplicateTags).toHaveBeenCalledTimes(1);

      // Filter Unused tags and bulk delete with confirm via ⋮ menu
      clickEl(container.querySelector('button[aria-label="Tags options"]'));
      const unusedBtn = Array.from(
        container.querySelectorAll('[role="menuitemradio"]')
      ).find((el) => el.textContent?.includes('Unused tags'));
      clickEl(unusedBtn);
      expect(container.textContent).toContain('OrphanTag');
      // Dismissible active-filter chip appears under search
      expect(container.querySelector('button[aria-label="Clear Unused tags filter"]')).toBeTruthy();
      clickEl(container.querySelector('button[aria-label="Tags options"]'));
      const deleteUnusedBtn = Array.from(
        container.querySelectorAll('[role="menuitem"]')
      ).find((el) => el.textContent?.includes('Delete unused'));
      clickEl(deleteUnusedBtn);
      expect(document.body.textContent).toContain('Delete 1 unused tag?');
      const confirmDeleteBtn = Array.from(document.body.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Delete Unused'
      );
      clickEl(confirmDeleteBtn);
      expect(onDeleteUnusedTags).toHaveBeenCalledWith(['t4']);
    });
  });

  describe('NoteList filter chips, [...pinned, ...regular] grouping, selection bar & accessibility', () => {
    it('groups pinned before regular regardless of input order, filters via chips, opens via keyboard, and fires selection bar actions', () => {
      const notes: NoteItem[] = [
        makeNote({ id: 'n_reg_1', title: 'Regular First In Array', pinned: false, content: 'plain note' }),
        makeNote({ id: 'n_pin_1', title: 'Pinned Note', pinned: true, content: '- [ ] task item' }),
        makeNote({ id: 'n_media', title: 'Sketch Note', pinned: false, content: ':::sketch\n{}' }),
        makeNote({ id: 'n_vault', title: 'Vaulted Note', pinned: false, locked: true }),
      ];

      const onSelectNote = vi.fn();
      const onBatchUpdateNotes = vi.fn();
      const onBatchDuplicateNotes = vi.fn();
      const onBatchMergeNotes = vi.fn();
      const onBatchSoftDeleteNotes = vi.fn();

      mount(
        <NoteList
          heading="All Notes"
          notes={notes}
          notebooks={[makeNotebook({ id: 'nb_default', name: 'General', isDefault: true })]}
          tags={[makeTag({ id: 't1', name: 'Work' })]}
          tagCounts={{ work: 3 }}
          selectedNoteId={null}
          sortBy="updated"
          compact={false}
          onToggleCompact={vi.fn()}
          onSortChange={vi.fn()}
          onSelectNote={onSelectNote}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
          onBatchUpdateNotes={onBatchUpdateNotes}
          onBatchDuplicateNotes={onBatchDuplicateNotes}
          onBatchMergeNotes={onBatchMergeNotes}
          onBatchSoftDeleteNotes={onBatchSoftDeleteNotes}
        />
      );

      // Pinned appears first in DOM before Regular First In Array
      const headings = Array.from(container.querySelectorAll('h3')).map((h) => h.textContent);
      expect(headings[0]).toBe('Pinned Note');
      expect(headings).toContain('Regular First In Array');

      // Keyboard Enter opens row
      const rowBtn = container.querySelector('.jl-note-row[role="button"]');
      expect(rowBtn?.getAttribute('tabindex')).toBe('0');
      act(() => {
        rowBtn!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      expect(onSelectNote).toHaveBeenCalledWith('n_pin_1');

      // Filters via single ⋮ menu: Checklists, Media, Locked + single dismissible chip
      const openNotesMenu = () =>
        clickEl(container.querySelector('button[aria-label="Notes options"]'));
      const pickMenuItem = (label: string) => {
        const el = Array.from(
          container.querySelectorAll('[role="menuitemradio"], [role="menuitemcheckbox"]')
        ).find((item) => item.textContent?.trim() === label);
        clickEl(el);
      };

      openNotesMenu();
      pickMenuItem('Checklists');
      expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)).toEqual([
        'Pinned Note',
      ]);
      expect(container.querySelector('button[aria-label="Clear Checklists filter"]')).toBeTruthy();

      openNotesMenu();
      pickMenuItem('Media');
      expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)).toEqual([
        'Sketch Note',
      ]);

      // Clear via dismissible chip returns to All
      clickEl(container.querySelector('button[aria-label="Clear Media filter"]'));
      expect(container.querySelectorAll('h3').length).toBe(4);

      openNotesMenu();
      pickMenuItem('Vaulted');
      expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)).toEqual([
        'Vaulted Note',
      ]);

      openNotesMenu();
      pickMenuItem('All');
      expect(container.querySelectorAll('h3').length).toBe(4);

      // Multi-select via ⋮ menu -> Select notes + sticky bottom selection bar
      openNotesMenu();
      pickMenuItem('Select notes');
      const noteRows = Array.from(container.querySelectorAll('.jl-note-row[role="button"]'));
      clickEl(noteRows[0]);
      clickEl(noteRows[1]);
      clickEl(noteRows[2]);

      const selBar = container.querySelector('[data-testid="note-selection-bar"]');
      expect(selBar).toBeTruthy();
      expect(selBar!.textContent).toContain('3 selected');

      const barBtn = (label: string) =>
        Array.from(selBar!.querySelectorAll('button')).find(
          (b) => b.textContent?.trim() === label
        );
      clickEl(barBtn('Pin'));
      expect(onBatchUpdateNotes).toHaveBeenCalledTimes(1);

      clickEl(barBtn('Star'));
      expect(onBatchUpdateNotes).toHaveBeenCalledTimes(2);

      clickEl(barBtn('Move'));
      const moveGeneral = Array.from(selBar!.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'General'
      );
      clickEl(moveGeneral);
      expect(onBatchUpdateNotes).toHaveBeenCalledTimes(3);

      clickEl(barBtn('Merge'));
      expect(onBatchMergeNotes).toHaveBeenCalledWith(['n_pin_1', 'n_reg_1', 'n_media']);

      // Re-enter select mode and test Duplicate + Bin
      openNotesMenu();
      pickMenuItem('Select notes');
      clickEl(container.querySelectorAll('.jl-note-row[role="button"]')[0]);
      clickEl(
        Array.from(
          container.querySelector('[data-testid="note-selection-bar"]')!.querySelectorAll('button')
        ).find((b) => b.textContent?.trim() === 'Duplicate')
      );
      expect(onBatchDuplicateNotes).toHaveBeenCalledWith(['n_pin_1']);

      openNotesMenu();
      pickMenuItem('Select notes');
      clickEl(container.querySelectorAll('.jl-note-row[role="button"]')[0]);
      clickEl(
        Array.from(
          container.querySelector('[data-testid="note-selection-bar"]')!.querySelectorAll('button')
        ).find((b) => b.textContent?.trim() === 'Bin')
      );
      expect(onBatchSoftDeleteNotes).toHaveBeenCalledWith(['n_pin_1']);
    });

    it('NoteList dock tags view resolves mixed-case tag counts case-insensitively', () => {
      mount(
        <NoteList
          heading="All Notes"
          notes={[]}
          notebooks={[]}
          tags={[makeTag({ id: 't1', name: 'Work' })]}
          tagCounts={{ work: 7 }}
          selectedNoteId={null}
          sortBy="updated"
          compact={false}
          dockPage="tags"
          onToggleCompact={vi.fn()}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
        />
      );

      expect(container.textContent).toContain('Work');
      expect(container.textContent).toContain('7');
    });
  });

  describe('Single-note .mdz export integration', () => {
    it('exports a single note as an .mdz archive via exportNoteAsMdzFile and wires NoteEditor export actions', async () => {
      const clickedDownloads: string[] = [];
      const origCreateElement = document.createElement.bind(document);
      const origCreateObjUrl = URL.createObjectURL;
      const origRevokeObjUrl = URL.revokeObjectURL;
      URL.createObjectURL = vi.fn(() => 'blob:mock-mdz');
      URL.revokeObjectURL = vi.fn();

      vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
        const el = origCreateElement(tagName);
        if (tagName.toLowerCase() === 'a') {
          el.click = () => {
            clickedDownloads.push((el as HTMLAnchorElement).download);
          };
        }
        return el;
      }) as typeof document.createElement);

      const note = makeNote({
        id: 'n_mdz',
        title: 'MDZip Export Test',
        content: '# Hello\nWorld',
        tags: ['Work'],
      });
      const filename = await backupExportImport.exportNoteAsMdzFile(note, {
        notebookName: 'Journal',
        tagNames: ['Work'],
      });
      expect(filename.endsWith('.mdz')).toBe(true);
      expect(clickedDownloads).toEqual([filename]);

      URL.createObjectURL = origCreateObjUrl;
      URL.revokeObjectURL = origRevokeObjUrl;

      const editorSrc = fs.readFileSync(
        path.resolve(__dirname, '../../components/NoteEditor.tsx'),
        'utf8'
      );
      expect(editorSrc).toContain('exportNoteAsMdzFile');
      expect(editorSrc).toContain('Export .MDZ');
      expect(editorSrc).toContain('Export MDZip (.mdz)');
    });
  });
});
