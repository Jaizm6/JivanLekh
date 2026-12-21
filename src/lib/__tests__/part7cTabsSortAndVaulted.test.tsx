import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotebookItem, NoteItem, TagItem } from '../../types/jivanlekh';
import { NoteList } from '../../components/NoteList';
import { NotebooksTagsManagerView } from '../../components/NotebooksTagsManagerView';
import {
  createInitialWorkspaceData,
  loadWorkspaceData,
  saveWorkspaceData,
} from '../storage';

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
    locked: overrides.locked ?? false,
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

function clickEl(el: Element | null | undefined) {
  expect(el).toBeTruthy();
  act(() => {
    (el as HTMLElement).click();
  });
}

describe('PART 7C — Restore bottom tabs, clean ⋮ menu, separate Sort, compact filter chips, Locked -> Vaulted', () => {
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

  const sampleNotes: NoteItem[] = [
    makeNote({
      id: 'n_pin',
      title: 'Pinned Alpha',
      pinned: true,
      favorite: false,
      content: '- [ ] Buy milk',
      updatedAt: '2026-12-02T10:00:00.000Z',
      createdAt: '2026-12-01T10:00:00.000Z',
    }),
    makeNote({
      id: 'n_star',
      title: 'Starred Beta',
      pinned: false,
      favorite: true,
      content: ':::sketch\ndata\n:::',
      updatedAt: '2026-12-15T10:00:00.000Z',
      createdAt: '2026-12-03T10:00:00.000Z',
    }),
    makeNote({
      id: 'n_vault',
      title: 'Vault Gamma',
      pinned: false,
      favorite: true,
      locked: true,
      content: 'secret',
      updatedAt: '2026-12-10T10:00:00.000Z',
      createdAt: '2026-12-05T10:00:00.000Z',
    }),
    makeNote({
      id: 'n_plain',
      title: 'Plain Delta',
      pinned: false,
      favorite: false,
      content: 'hello',
      updatedAt: '2026-12-12T10:00:00.000Z',
      createdAt: '2026-12-02T10:00:00.000Z',
    }),
  ];

  it('restores 6 ordered bottom tabs and filters Pinned and Starred tabs with no active-filter chip', () => {
    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          notes={sampleNotes}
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
      expect(tab.className).toContain('h-[36px]');
      expect(tab.textContent?.trim()).toBe('');
      expect(tab.getAttribute('title')).toBe(tab.getAttribute('aria-label'));
    }

    // All Notes: pinned sorts first, NO PINNED/ALL section headers
    expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)).toEqual([
      'Pinned Alpha',
      'Starred Beta',
      'Plain Delta',
      'Vault Gamma',
    ]);
    expect(container.textContent).not.toContain('PINNED ·');

    // Vaulted note badge has accessible Vaulted label (not Locked)
    expect(container.querySelector('[role="img"][aria-label="Vaulted note"]')).toBeTruthy();

    // Pick a Show chip first -> active filter chip appears on All Notes
    clickEl(container.querySelector('button[aria-label="Notes options"]'));
    const vaultedChip = Array.from(
      container.querySelectorAll('[role="menuitemradio"]')
    ).find((el) => el.textContent?.trim() === 'Vaulted');
    clickEl(vaultedChip);
    expect(container.querySelector('button[aria-label="Clear Vaulted filter"]')).toBeTruthy();

    // Switch to Pinned tab -> shows only pinned notes, NO active filter chip
    clickEl(nav!.querySelector('button[aria-label="Pinned"]'));
    expect(nav!.querySelector('button[aria-label="Pinned"]')?.getAttribute('aria-current')).toBe('page');
    expect(container.querySelector('[data-testid="page-header"] h1')?.textContent).toBe('Pinned');
    expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)).toEqual([
      'Pinned Alpha',
    ]);
    expect(container.querySelector('button[aria-label^="Clear "][aria-label$=" filter"]')).toBeNull();

    // Switch to Starred tab -> shows only starred notes, NO active filter chip
    clickEl(nav!.querySelector('button[aria-label="Starred"]'));
    expect(nav!.querySelector('button[aria-label="Starred"]')?.getAttribute('aria-current')).toBe('page');
    expect(container.querySelector('[data-testid="page-header"] h1')?.textContent).toBe('Starred');
    expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)).toEqual([
      'Starred Beta',
      'Vault Gamma',
    ]);
    expect(container.querySelector('button[aria-label^="Clear "][aria-label$=" filter"]')).toBeNull();

    // Back to Notes -> all 4 notes, pinned still first
    clickEl(nav!.querySelector('button[aria-label="Notes"]'));
    expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)[0]).toBe('Pinned Alpha');
  });

  it('removes Pinned, Starred, and Sort from ⋮ menu and renders Show as compact single-select chips', () => {
    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          notes={sampleNotes}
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

    clickEl(container.querySelector('button[aria-label="Notes options"]'));
    const menu = container.querySelector('[role="menu"][aria-label="Notes options"]');
    expect(menu).toBeTruthy();

    // No Sort section inside ⋮ menu
    expect(menu!.querySelector('[role="group"][aria-label="Sort"]')).toBeNull();

    // Show section uses horizontal wrapping chips without Pinned/Starred
    const showGroup = menu!.querySelector('[role="group"][aria-label="Show"]');
    expect(showGroup).toBeTruthy();
    const chipContainer = showGroup!.querySelector('.flex.flex-wrap');
    expect(chipContainer).toBeTruthy();

    const showItems = Array.from(showGroup!.querySelectorAll('[role="menuitemradio"]'));
    expect(showItems.map((b) => b.textContent?.trim())).toEqual([
      'All',
      'Checklists',
      'Media',
      'Vaulted',
    ]);
    expect(showItems[0].getAttribute('aria-checked')).toBe('true');
    expect(showItems[1].getAttribute('aria-checked')).toBe('false');
    expect(menu!.textContent).not.toContain('Pinned');
    expect(menu!.textContent).not.toContain('Starred');
    expect(menu!.textContent).not.toContain('Locked');

    // Selecting Checklists shows 1 dismissible chip and filters list
    clickEl(showItems[1]);
    expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)).toEqual([
      'Pinned Alpha',
    ]);
    const clearChip = container.querySelector('button[aria-label="Clear Checklists filter"]');
    expect(clearChip).toBeTruthy();

    // Re-open menu -> Checklists is single-selected
    clickEl(container.querySelector('button[aria-label="Notes options"]'));
    const reopenedShowItems = Array.from(
      container.querySelectorAll('[role="group"][aria-label="Show"] [role="menuitemradio"]')
    );
    expect(reopenedShowItems[0].getAttribute('aria-checked')).toBe('false');
    expect(reopenedShowItems[1].getAttribute('aria-checked')).toBe('true');

    // Clear via chip returns to All
    clickEl(clearChip);
    expect(container.querySelectorAll('h3').length).toBe(4);
    expect(container.querySelector('button[aria-label^="Clear "][aria-label$=" filter"]')).toBeNull();
  });

  it('provides a compact Sort popover button next to ⋮ with direction arrow and persists choice in workspace settings', () => {
    let sortBy: 'updated' | 'created' | 'title' = 'updated';
    let sortDirection: 'asc' | 'desc' = 'desc';

    const renderList = () => {
      act(() => {
        root.render(
          <NoteList
            heading="All Notes"
            notes={sampleNotes}
            notebooks={[]}
            tags={[]}
            selectedNoteId={null}
            sortBy={sortBy}
            sortDirection={sortDirection}
            compact={false}
            onToggleCompact={vi.fn()}
            onSortChange={(next) => {
              sortBy = next;
              renderList();
            }}
            onSortDirectionChange={(dir) => {
              sortDirection = dir;
              renderList();
            }}
            onSelectNote={vi.fn()}
            onCreateNote={vi.fn()}
            onSoftDeleteNote={vi.fn()}
          />
        );
      });
    };

    renderList();

    const sortBtn = container.querySelector('button[aria-label="Sort notes"]');
    const menuBtn = container.querySelector('button[aria-label="Notes options"]');
    expect(sortBtn).toBeTruthy();
    expect(menuBtn).toBeTruthy();
    expect(sortBtn!.getAttribute('aria-haspopup')).toBe('menu');
    expect(sortBtn!.getAttribute('aria-expanded')).toBe('false');
    expect(sortBtn!.querySelector('[data-testid="sort-direction-arrow"]')?.getAttribute('data-direction')).toBe('desc');

    // Sort button sits right before ⋮
    expect(sortBtn!.parentElement?.nextElementSibling?.contains(menuBtn)).toBe(true);

    // Open Sort popover and pick Title
    clickEl(sortBtn);
    expect(sortBtn!.getAttribute('aria-expanded')).toBe('true');
    const sortMenu = container.querySelector('[role="menu"][aria-label="Sort notes"]');
    expect(sortMenu).toBeTruthy();
    const titleOpt = Array.from(sortMenu!.querySelectorAll('[role="menuitemradio"]')).find(
      (el) => el.textContent?.trim() === 'Title'
    );
    clickEl(titleOpt);
    expect(sortBy).toBe('title');

    // Re-open Sort popover and switch to Ascending -> arrow flips to asc
    clickEl(sortBtn);
    const ascOpt = Array.from(
      container.querySelectorAll('[role="menu"][aria-label="Sort notes"] [role="menuitemradio"]')
    ).find((el) => el.textContent?.trim() === 'Asc');
    clickEl(ascOpt);
    expect(sortDirection).toBe('asc');
    expect(sortBtn!.querySelector('[data-testid="sort-direction-arrow"]')?.getAttribute('data-direction')).toBe('asc');

    // Pinned still sorts first, regular sorted A-Z ascending
    expect(Array.from(container.querySelectorAll('h3')).map((h) => h.textContent)).toEqual([
      'Pinned Alpha',
      'Plain Delta',
      'Starred Beta',
      'Vault Gamma',
    ]);

    // Persistence check via saveWorkspaceData / loadWorkspaceData
    const ws = createInitialWorkspaceData();
    ws.settings.noteSortBy = 'title';
    ws.settings.noteSortDirection = 'asc';
    saveWorkspaceData(ws);
    const reloaded = loadWorkspaceData();
    expect(reloaded.ok).toBe(true);
    if (reloaded.ok) {
      expect(reloaded.data.settings.noteSortBy).toBe('title');
      expect(reloaded.data.settings.noteSortDirection).toBe('asc');
    }
  });

  it('uses the same Sort popover button on Notebooks and Tags manager pages', () => {
    const notebooks = [
      makeNotebook({ id: 'nb_b', name: 'Bravo' }),
      makeNotebook({ id: 'nb_a', name: 'Alpha' }),
    ];
    const tags = [
      makeTag({ id: 't_b', name: 'zeta' }),
      makeTag({ id: 't_a', name: 'alpha' }),
    ];

    act(() => {
      root.render(
        <NotebooksTagsManagerView
          initialTab="notebooks"
          notebooks={notebooks}
          notes={[]}
          tags={tags}
          onSwitchTab={vi.fn()}
          onOpenNotebook={vi.fn()}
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
    });

    // Notebooks sort button exists & overflow menu no longer contains Sort
    const nbSortBtn = container.querySelector('button[aria-label="Sort notebooks"]');
    expect(nbSortBtn).toBeTruthy();
    clickEl(container.querySelector('button[aria-label="Notebooks options"]'));
    expect(container.querySelector('[role="group"][aria-label="Sort"]')).toBeNull();

    // Switch Sort to A-Z then Desc
    clickEl(nbSortBtn);
    const azOpt = Array.from(
      container.querySelectorAll('[role="menu"][aria-label="Sort notebooks"] [role="menuitemradio"]')
    ).find((el) => el.textContent?.trim() === 'A–Z');
    clickEl(azOpt);
    expect(nbSortBtn!.querySelector('[data-testid="sort-direction-arrow"]')?.getAttribute('data-direction')).toBe('asc');

    clickEl(nbSortBtn);
    const descOpt = Array.from(
      container.querySelectorAll('[role="menu"][aria-label="Sort notebooks"] [role="menuitemradio"]')
    ).find((el) => el.textContent?.trim() === 'Desc');
    clickEl(descOpt);
    expect(nbSortBtn!.querySelector('[data-testid="sort-direction-arrow"]')?.getAttribute('data-direction')).toBe('desc');

    // Tags manager also renders Sort popover outside ⋮ menu
    act(() => {
      root.render(
        <NotebooksTagsManagerView
          initialTab="tags"
          notebooks={notebooks}
          notes={[]}
          tags={tags}
          onSwitchTab={vi.fn()}
          onOpenNotebook={vi.fn()}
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
    });
    expect(container.querySelector('button[aria-label="Sort tags"]')).toBeTruthy();
    clickEl(container.querySelector('button[aria-label="Tags options"]'));
    expect(container.querySelector('[role="group"][aria-label="Sort"]')).toBeNull();
  });

  it('replaces all note-vault "Locked" UI strings with "Vaulted" without renaming data fields', () => {
    const read = (rel: string) =>
      fs.readFileSync(path.resolve(__dirname, rel), 'utf8');

    const noteListSrc = read('../../components/NoteList.tsx');
    expect(noteListSrc).not.toContain("label: 'Locked'");
    expect(noteListSrc).not.toContain("locked: 'Locked'");
    expect(noteListSrc).toContain("label: 'Vaulted'");
    expect(noteListSrc).toContain("locked: 'Vaulted'");
    expect(noteListSrc).toContain('note.locked'); // data field preserved

    const noteEditorSrc = read('../../components/NoteEditor.tsx');
    expect(noteEditorSrc).not.toContain("'Vault Locked'");
    expect(noteEditorSrc).not.toContain('This note is locked with XChaCha20-Poly1305');
    expect(noteEditorSrc).toContain('This note is vaulted with XChaCha20-Poly1305');

    const sidebarSrc = read('../../components/Sidebar.tsx');
    expect(sidebarSrc).not.toContain('Locked in Vault');
    expect(sidebarSrc).toContain('Vaulted · Tap to unlock');

    const settingsSrc = read('../../components/SettingsView.tsx');
    expect(settingsSrc).not.toContain('note(s) locked with XChaCha20-Poly1305');
    expect(settingsSrc).not.toContain('{lockedNotesCount} locked');
    expect(settingsSrc).not.toContain('Legacy AES-256-GCM locked notes');
    expect(settingsSrc).toContain('{lockedNotesCount} vaulted');

    const exportSrc = read('../backupExportImport.ts');
    expect(exportSrc).not.toContain('Locked or unreadable notes cannot be exported');
    expect(exportSrc).toContain('Vaulted or unreadable notes cannot be exported');
  });
});
