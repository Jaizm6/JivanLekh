import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NoteList,
  NOTE_INDICATOR_STYLES,
  computeIndicatorPercent,
} from '../../components/NoteList';
import { SettingsView } from '../../components/SettingsView';
import {
  DEFAULT_BACKUP_RULES,
  DEFAULT_INDICATOR_STYLE,
  DEFAULT_SYNC_RULES,
  WORKSPACE_STORAGE_KEY,
  createDefaultProviders,
  createInitialWorkspaceData,
  loadWorkspaceData,
  migrateIndicatorStyleValue,
  normalizeIndicatorStyle,
  saveWorkspaceData,
} from '../storage';
import { serializeWorkspaceBackupManifest } from '../backupExportImport';
import { ALL_THEME_PALETTES } from '../themePresets';
import type {
  NoteIndicatorStyleId,
  NoteItem,
  NotebookItem,
  TagItem,
} from '../../types/jivanlekh';

const NOW = '2026-12-20T09:00:00.000Z';

function makeNotebook(overrides: Partial<NotebookItem> = {}): NotebookItem {
  return {
    id: 'nb_general',
    name: 'General',
    description: '',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function makeTag(overrides: Partial<TagItem> = {}): TagItem {
  return {
    id: 'tag_1',
    name: 'work',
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
    content: '',
    notebookId: 'nb_general',
    tags: [],
    pinned: false,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

const SAMPLE_CARDS: NoteItem[] = [
  makeNote({
    id: 'note_welcome',
    title: 'Welcome to Jivanlekh',
    pinned: true,
    favorite: true,
    notebookId: 'nb_journal',
    tags: ['privacy', 'sync'],
    content:
      '# Welcome\nLocal-first encrypted workspace.\n- [x] Silent LWW sync\n- [x] Rotating backups\n- [x] Trash recovery\n- [ ] Connect Drive',
  }),
  makeNote({
    id: 'note_fortigate',
    title: 'FortiGate Firewall Cutover Runbook',
    notebookId: 'nb_ops',
    tags: ['firewall', 'network', 'ops'],
    content:
      '## Pre-flight Checklist\n- [ ] Export active VLAN config\n- [ ] Verify WAN failover\n- [ ] Snapshot HA cluster\n- [ ] Confirm VPN tunnels',
  }),
  makeNote({
    id: 'note_daily_log',
    title: 'Daily Log — Dec 20',
    notebookId: 'nb_journal',
    tags: ['daily', 'budget'],
    content:
      '## Expenses\n:::expense ₹\n- [x] Morning Metro - ₹60\n- [ ] Dinner Groceries - ₹450\n:::\n\n## Tasks\n- [ ] Review PRs\n- [ ] Call ISP\n- [ ] Backup keys\n- [ ] Water plants',
  }),
];

const SAMPLE_NOTEBOOKS: NotebookItem[] = [
  makeNotebook({ id: 'nb_general', name: 'General', isDefault: true }),
  makeNotebook({ id: 'nb_journal', name: 'Daily Journal', iconColor: 'blue' }),
  makeNotebook({ id: 'nb_ops', name: 'NetOps', iconColor: 'orange' }),
];

const SAMPLE_TAGS: TagItem[] = [
  makeTag({ id: 't1', name: 'privacy' }),
  makeTag({ id: 't2', name: 'sync' }),
  makeTag({ id: 't3', name: 'firewall' }),
  makeTag({ id: 't4', name: 'network' }),
  makeTag({ id: 't5', name: 'ops' }),
  makeTag({ id: 't6', name: 'daily' }),
  makeTag({ id: 't7', name: 'budget' }),
];

describe('PART 7D — Chip style (options 1–6, default 2, Tiny top bar)', () => {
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

  it('computes percentage safely: 0/4 = 0, 1/2 = 50, 4/4 = 100, 0/0 = 0', () => {
    expect(computeIndicatorPercent(0, 4)).toBe(0);
    expect(computeIndicatorPercent(1, 2)).toBe(50);
    expect(computeIndicatorPercent(4, 4)).toBe(100);
    expect(computeIndicatorPercent(0, 0)).toBe(0);
    expect(Number.isNaN(computeIndicatorPercent(0, 0))).toBe(false);
  });

  it('falls back safely to default 2 for invalid/missing values and keeps valid 1..6 unchanged without mutating saved data', () => {
    expect(DEFAULT_INDICATOR_STYLE).toBe(2);
    // Invalid / missing / non-integer / out-of-range values fall back to 2
    expect(normalizeIndicatorStyle(undefined)).toBe(2);
    expect(normalizeIndicatorStyle(0)).toBe(2);
    expect(normalizeIndicatorStyle(7)).toBe(2);
    expect(normalizeIndicatorStyle(10)).toBe(2);
    expect(normalizeIndicatorStyle('abc')).toBe(2);
    expect(normalizeIndicatorStyle(3.5)).toBe(2);
    // Valid values 1..6 stay unchanged
    for (const valid of [1, 2, 3, 4, 5, 6] as NoteIndicatorStyleId[]) {
      expect(normalizeIndicatorStyle(valid)).toBe(valid);
    }
    expect(normalizeIndicatorStyle('5')).toBe(5);
  });

  it('defaults chip style to 2 (Fill →), persists it, and includes it in backup manifest', () => {
    expect(DEFAULT_INDICATOR_STYLE).toBe(2);

    const initial = createInitialWorkspaceData();
    expect(initial.settings.indicatorStyle).toBe(2);
    expect(initial.settings.chipStyleMigratedV2).toBe(true);

    const updated = {
      ...initial,
      settings: {
        ...initial.settings,
        indicatorStyle: 4 as NoteIndicatorStyleId,
      },
    };
    const saveRes = saveWorkspaceData(updated);
    expect(saveRes.ok).toBe(true);

    const loaded = loadWorkspaceData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.data.settings.indicatorStyle).toBe(4);
    }

    const { manifest } = serializeWorkspaceBackupManifest(updated, 'manual_export');
    expect(manifest.workspace.settings.indicatorStyle).toBe(4);
  });

  it('migrates legacy saved styles 5..10 to 1..6 once and stays idempotent', () => {
    const legacyPairs: Array<[number, NoteIndicatorStyleId]> = [
      [5, 1],
      [6, 2],
      [7, 3],
      [8, 4],
      [9, 5],
      [10, 6],
    ];

    for (const [oldId, expectedNewId] of legacyPairs) {
      expect(migrateIndicatorStyleValue(oldId, false)).toBe(expectedNewId);

      // Simulate legacy stored workspace without chipStyleMigratedV2 flag
      const ws = createInitialWorkspaceData();
      const legacyPayload = {
        ...ws,
        settings: {
          ...ws.settings,
          indicatorStyle: oldId,
          chipStyleMigratedV2: undefined,
        },
      };
      delete (legacyPayload.settings as Record<string, unknown>).chipStyleMigratedV2;
      localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(legacyPayload));

      const firstLoad = loadWorkspaceData();
      expect(firstLoad.ok).toBe(true);
      if (firstLoad.ok) {
        expect(firstLoad.data.settings.indicatorStyle).toBe(expectedNewId);
        expect(firstLoad.data.settings.chipStyleMigratedV2).toBe(true);
        // Save and reload again: must remain identical (especially new 5 and 6!)
        saveWorkspaceData(firstLoad.data);
      }

      const secondLoad = loadWorkspaceData();
      expect(secondLoad.ok).toBe(true);
      if (secondLoad.ok) {
        expect(secondLoad.data.settings.indicatorStyle).toBe(expectedNewId);
        expect(secondLoad.data.settings.chipStyleMigratedV2).toBe(true);
      }
    }

    // Once migrated, selecting new 5 (Tiny top bar) or 6 (Tiny bottom bar) never re-maps
    expect(migrateIndicatorStyleValue(5, true)).toBe(5);
    expect(migrateIndicatorStyleValue(6, true)).toBe(6);
  });

  it('renders all 6 chip styles (1..6, with 5 = Tiny top bar flush top) in Brief and Compact modes', () => {
    const styleIds: NoteIndicatorStyleId[] = [1, 2, 3, 4, 5, 6];

    for (const compact of [false, true]) {
      for (const styleId of styleIds) {
        act(() => {
          root.render(
            <NoteList
              heading="All Notes"
              notes={SAMPLE_CARDS}
              notebooks={SAMPLE_NOTEBOOKS}
              tags={SAMPLE_TAGS}
              selectedNoteId={null}
              sortBy="updated"
              compact={compact}
              indicatorStyle={styleId}
              onToggleCompact={vi.fn()}
              onIndicatorStyleChange={vi.fn()}
              onSortChange={vi.fn()}
              onSelectNote={vi.fn()}
              onCreateNote={vi.fn()}
              onSoftDeleteNote={vi.fn()}
            />
          );
        });

        // All three cards render with intact titles
        const titles = Array.from(container.querySelectorAll('h3')).map(
          (h) => h.textContent
        );
        expect(titles).toContain('Welcome to Jivanlekh');
        expect(titles).toContain('FortiGate Firewall Cutover Runbook');
        expect(titles).toContain('Daily Log — Dec 20');

        const expenseChips = container.querySelectorAll('[data-progress-pill="expense"]');
        const checklistChips = container.querySelectorAll(
          '[data-progress-pill="checklist"]'
        );
        // Daily Log has 1 expense chip; Welcome, FortiGate, and Daily Log each have 1 checklist chip
        expect(expenseChips.length).toBe(1);
        expect(checklistChips.length).toBe(3);

        const rupeeChip = expenseChips[0] as HTMLElement;
        expect(rupeeChip.textContent).toBe('₹ 1/2');
        expect(rupeeChip.getAttribute('aria-label')).toBe('Rupee items 1 of 2');
        expect(rupeeChip.getAttribute('data-indicator-style')).toBe(String(styleId));
        expect(rupeeChip.getAttribute('data-progress-percent')).toBe('50');

        // Daily Log checklist is 0/4 -> 0%
        const dailyChecklistChip = Array.from(checklistChips).find(
          (el) => el.textContent === '✓ 0/4'
        ) as HTMLElement;
        expect(dailyChecklistChip).toBeTruthy();
        expect(dailyChecklistChip.getAttribute('aria-label')).toBe(
          'Checklist 0 of 4 done'
        );
        expect(dailyChecklistChip.getAttribute('data-progress-percent')).toBe('0');

        const isTiny = styleId === 4 || styleId === 5 || styleId === 6;
        if (isTiny) {
          expect(
            container.querySelectorAll('[data-indicator-group="tiny"]').length
          ).toBe(3);
          expect(
            container.querySelectorAll('[data-indicator-group="normal"]').length
          ).toBe(0);
        } else {
          expect(
            container.querySelectorAll('[data-indicator-group="normal"]').length
          ).toBe(3);
          expect(
            container.querySelectorAll('[data-indicator-group="tiny"]').length
          ).toBe(0);
        }

        // Part 7E unified compact sizing across all 6 chip styles + padding-box clip for zero seam at 100/110/125% zoom
        expect(rupeeChip.className).toContain('h-[17px]');
        expect(rupeeChip.className).toContain('rounded-[5px]');
        expect(rupeeChip.className).toContain('text-[10.5px]');
        expect(rupeeChip.className).toContain('border-[0.5px]');
        expect(rupeeChip.className).not.toContain('min-w-[62px]');
        expect(rupeeChip.className).toContain(styleId === 1 ? 'pl-[9px]' : 'px-[6px]');
        expect(rupeeChip.style.backgroundClip).toBe('padding-box');

        // Verify semantic light/dark chip token classes
        expect(rupeeChip.className).toContain('jl-chip-expense');
        expect(dailyChecklistChip.className).toContain('jl-chip-checklist');

        // Zero child fill element — single hard-stop gradient drawn on the chip itself
        expect(rupeeChip.querySelector('[data-progress-fill]')).toBeNull();
        expect(rupeeChip.children.length).toBe(0);
        expect(dailyChecklistChip.children.length).toBe(0);

        if (styleId === 1) {
          expect(rupeeChip.style.backgroundImage).toContain(
            'linear-gradient(to top, var(--jl-chip-fill) 50%, var(--jl-chip-track) 50%)'
          );
          expect(rupeeChip.style.backgroundSize).toBe('4px 100%');
        } else if (styleId === 3) {
          expect(rupeeChip.style.backgroundImage).toContain(
            'linear-gradient(to top, var(--jl-chip-fill) 50%, var(--jl-chip-bg) 50%)'
          );
          expect(dailyChecklistChip.style.backgroundImage).toBe('none');
          expect(dailyChecklistChip.style.backgroundColor).toBe('var(--jl-chip-bg)');
        } else if (styleId === 5) {
          // 5: Tiny top bar (reverse of Tiny bottom bar)
          expect(rupeeChip.style.backgroundImage).toContain(
            'linear-gradient(to right, var(--jl-chip-fill) 50%, var(--jl-chip-track) 50%)'
          );
          expect(rupeeChip.style.backgroundSize).toBe('100% 2.5px');
          expect(rupeeChip.style.backgroundPosition).toBe('left top');
        } else if (styleId === 6) {
          // 6: Tiny bottom bar
          expect(rupeeChip.style.backgroundImage).toContain(
            'linear-gradient(to right, var(--jl-chip-fill) 50%, var(--jl-chip-track) 50%)'
          );
          expect(rupeeChip.style.backgroundSize).toBe('100% 2.5px');
          expect(rupeeChip.style.backgroundPosition).toBe('left bottom');
        } else {
          // 2 (default Fill →) and 4 (Tiny fill): horizontal hard-stop fill
          expect(rupeeChip.style.backgroundImage).toContain(
            'linear-gradient(to right, var(--jl-chip-fill) 50%, var(--jl-chip-bg) 50%)'
          );
          expect(dailyChecklistChip.style.backgroundImage).toBe('none');
          expect(dailyChecklistChip.style.backgroundColor).toBe('var(--jl-chip-bg)');
        }
      }
    }
  });

  it('switches chip styles immediately without reload when toggled in uncontrolled NoteList', () => {
    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          notes={SAMPLE_CARDS}
          notebooks={SAMPLE_NOTEBOOKS}
          tags={SAMPLE_TAGS}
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

    expect(
      container
        .querySelector('[data-progress-pill="expense"]')
        ?.getAttribute('data-chip-style')
    ).toBe('2');

    const triggerBtn = container.querySelector(
      'button[aria-label="Notes options"]'
    ) as HTMLButtonElement;
    act(() => {
      triggerBtn.click();
    });
    const tile4 = container.querySelector(
      '[data-testid="chip-style-tile-4"]'
    ) as HTMLButtonElement;
    act(() => {
      tile4.click(); // 4 Tiny fill
    });

    expect(
      container
        .querySelector('[data-progress-pill="expense"]')
        ?.getAttribute('data-chip-style')
    ).toBe('4');
    expect(container.querySelectorAll('[data-indicator-group="tiny"]').length).toBe(3);
  });

  it('renders a compact 3x2 Chip style grid with live ₹ 1/2 previews, one active tile, and zero "Indicator" text in NoteList menu and SettingsView', () => {
    const onIndicatorStyleChange = vi.fn();

    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          notes={SAMPLE_CARDS}
          notebooks={SAMPLE_NOTEBOOKS}
          tags={SAMPLE_TAGS}
          selectedNoteId={null}
          sortBy="updated"
          compact={false}
          indicatorStyle={2}
          onToggleCompact={vi.fn()}
          onIndicatorStyleChange={onIndicatorStyleChange}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
        />
      );
    });

    const triggerBtn = container.querySelector(
      'button[aria-label="Notes options"]'
    ) as HTMLButtonElement;
    expect(triggerBtn).toBeTruthy();
    act(() => {
      triggerBtn.click();
    });

    const menuEl = container.querySelector(
      '[role="menu"][aria-label="Notes options"]'
    ) as HTMLElement;
    expect(menuEl.textContent).not.toMatch(/indicator/i);
    expect(menuEl.textContent).toContain('Compact rows');
    expect(menuEl.textContent).toContain('Chip style');

    const grid = container.querySelector(
      '[data-testid="chip-style-grid"]'
    ) as HTMLElement;
    expect(grid).toBeTruthy();
    expect(grid.className).toContain('grid-cols-3');

    const tiles = Array.from(
      grid.querySelectorAll('[role="radio"]')
    ) as HTMLButtonElement[];
    expect(tiles.length).toBe(6);
    expect(tiles.filter((t) => t.getAttribute('aria-checked') === 'true').length).toBe(1);
    expect(tiles[1].getAttribute('aria-checked')).toBe('true'); // 2 Fill →
    expect(tiles.map((t) => t.textContent)).toEqual(
      NOTE_INDICATOR_STYLES.map((s) => `₹ 1/2${s.shortLabel}`)
    );

    act(() => {
      tiles[4].click(); // 5 Tiny top bar
    });
    expect(onIndicatorStyleChange).toHaveBeenCalledWith(5);

    act(() => {
      triggerBtn.click();
    });
    const reopenedTiles = Array.from(
      container.querySelectorAll('[data-testid="chip-style-grid"] [role="radio"]')
    ) as HTMLButtonElement[];
    expect(reopenedTiles.length).toBe(6);
    act(() => {
      reopenedTiles[5].click(); // 6 Tiny bottom bar
    });
    expect(onIndicatorStyleChange).toHaveBeenCalledWith(6);

    // SettingsView Chip style 3x2 grid (no "Indicator" copy)
    const ws = createInitialWorkspaceData();
    const onUpdateSettings = vi.fn();
    act(() => {
      root.render(
        <SettingsView
          workspace={ws}
          settings={ws.settings}
          activePalette={ALL_THEME_PALETTES[0]}
          syncRules={DEFAULT_SYNC_RULES}
          backupRules={DEFAULT_BACKUP_RULES}
          providers={createDefaultProviders()}
          onUpdateSettings={onUpdateSettings}
          onSelectThemePalette={vi.fn()}
          onOpenSyncBackupHub={vi.fn()}
          onOpenSyncRules={vi.fn()}
          onOpenBackupRules={vi.fn()}
          onBackupLocalNow={vi.fn()}
          onImportWorkspace={vi.fn(async () => ({}))}
          onImportMarkdownFiles={vi.fn()}
          onImportParsedNotes={vi.fn(async () => ({
            ok: true,
            notesCount: 0,
            notebooksCreated: 0,
            tagsCreated: 0,
            batchId: 'b1',
          }))}
          onLockAppNow={vi.fn()}
          activeSubSection="appearance"
        />
      );
    });

    const settingsGrid = container.querySelector(
      '[data-testid="settings-chip-style-grid"]'
    ) as HTMLElement;
    expect(settingsGrid).toBeTruthy();
    expect(settingsGrid.getAttribute('aria-label')).toBe('Chip style');
    expect(settingsGrid.parentElement?.textContent).not.toMatch(/indicator/i);

    const settingsBtn1 = container.querySelector(
      '[data-testid="settings-chip-style-1"]'
    ) as HTMLButtonElement;
    expect(settingsBtn1).toBeTruthy();
    expect(settingsBtn1.className).toContain('min-h-[56px]');
    act(() => {
      settingsBtn1.click();
    });
    expect(onUpdateSettings).toHaveBeenCalledWith({ indicatorStyle: 1 });
  });
});
