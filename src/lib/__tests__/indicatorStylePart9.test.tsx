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

describe('PART 7D — Chip style (v3 order 1–6, default 5 Fill →, Top/Bottom/Right/Left bars)', () => {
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

  it('falls back safely to default 5 for invalid/missing values and keeps valid 1..6 unchanged without mutating saved data', () => {
    expect(DEFAULT_INDICATOR_STYLE).toBe(5);
    // Invalid / missing / non-integer / out-of-range values fall back to 5
    expect(normalizeIndicatorStyle(undefined)).toBe(5);
    expect(normalizeIndicatorStyle(0)).toBe(5);
    expect(normalizeIndicatorStyle(7)).toBe(5);
    expect(normalizeIndicatorStyle(10)).toBe(5);
    expect(normalizeIndicatorStyle('abc')).toBe(5);
    expect(normalizeIndicatorStyle(3.5)).toBe(5);
    // Valid values 1..6 stay unchanged
    for (const valid of [1, 2, 3, 4, 5, 6] as NoteIndicatorStyleId[]) {
      expect(normalizeIndicatorStyle(valid)).toBe(valid);
    }
    expect(normalizeIndicatorStyle('5')).toBe(5);
  });

  it('defaults chip style to 5 (Fill →), persists it, and includes it in backup manifest', () => {
    expect(DEFAULT_INDICATOR_STYLE).toBe(5);

    const initial = createInitialWorkspaceData();
    expect(initial.settings.indicatorStyle).toBe(5);
    expect(initial.settings.chipStyleMigratedV3).toBe(true);

    const updated = {
      ...initial,
      settings: {
        ...initial.settings,
        indicatorStyle: 3 as NoteIndicatorStyleId,
      },
    };
    const saveRes = saveWorkspaceData(updated);
    expect(saveRes.ok).toBe(true);

    const loaded = loadWorkspaceData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.data.settings.indicatorStyle).toBe(3);
    }

    const { manifest } = serializeWorkspaceBackupManifest(updated, 'manual_export');
    expect(manifest.workspace.settings.indicatorStyle).toBe(3);
  });

  it('migrates legacy saved styles (v1 5..10 and v2 1..6) to v3 1..6 by name once and stays idempotent', () => {
    // v1 (IDs 5..10): 5 Left bar->1, 6 Fill →->5, 7 Fill ↑->6, 8 old tiny fill->5, 9 old tiny top bar->3, 10 old tiny bottom bar->4
    const v1Pairs: Array<[number, NoteIndicatorStyleId]> = [
      [5, 1],
      [6, 5],
      [7, 6],
      [8, 5],
      [9, 3],
      [10, 4],
    ];
    for (const [oldId, expectedNewId] of v1Pairs) {
      expect(migrateIndicatorStyleValue(oldId, 'v1')).toBe(expectedNewId);

      const ws = createInitialWorkspaceData();
      const legacyPayload = {
        ...ws,
        settings: {
          ...ws.settings,
          indicatorStyle: oldId,
        },
      };
      delete (legacyPayload.settings as Record<string, unknown>).chipStyleMigratedV2;
      delete (legacyPayload.settings as Record<string, unknown>).chipStyleMigratedV3;
      localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(legacyPayload));

      const firstLoad = loadWorkspaceData();
      expect(firstLoad.ok).toBe(true);
      if (firstLoad.ok) {
        expect(firstLoad.data.settings.indicatorStyle).toBe(expectedNewId);
        expect(firstLoad.data.settings.chipStyleMigratedV3).toBe(true);
        saveWorkspaceData(firstLoad.data);
      }

      const secondLoad = loadWorkspaceData();
      expect(secondLoad.ok).toBe(true);
      if (secondLoad.ok) {
        expect(secondLoad.data.settings.indicatorStyle).toBe(expectedNewId);
        expect(secondLoad.data.settings.chipStyleMigratedV3).toBe(true);
      }
    }

    // v2 (IDs 1..6): 1 Left bar->1, 2 Fill →->5, 3 Fill ↑->6, 4 old tiny fill->5, 5 old tiny top bar->3, 6 old tiny bottom bar->4
    const v2Pairs: Array<[number, NoteIndicatorStyleId]> = [
      [1, 1],
      [2, 5],
      [3, 6],
      [4, 5],
      [5, 3],
      [6, 4],
    ];
    for (const [oldId, expectedNewId] of v2Pairs) {
      expect(migrateIndicatorStyleValue(oldId, 'v2')).toBe(expectedNewId);

      const ws = createInitialWorkspaceData();
      const v2Payload = {
        ...ws,
        settings: {
          ...ws.settings,
          indicatorStyle: oldId,
          chipStyleMigratedV2: true,
        },
      };
      delete (v2Payload.settings as Record<string, unknown>).chipStyleMigratedV3;
      localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(v2Payload));

      const loaded = loadWorkspaceData();
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.data.settings.indicatorStyle).toBe(expectedNewId);
        expect(loaded.data.settings.chipStyleMigratedV3).toBe(true);
      }
    }

    // Once migrated to v3, every valid id 1..6 stays unchanged
    for (const id of [1, 2, 3, 4, 5, 6] as NoteIndicatorStyleId[]) {
      expect(migrateIndicatorStyleValue(id, 'v3')).toBe(id);
    }
  });

  it('renders all 6 chip styles (1 Left, 2 Right, 3 Top 3px+gap, 4 Bottom 3px, 5 Fill →, 6 Fill ↑) in Brief and Compact modes', () => {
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
        expect(expenseChips.length).toBe(1);
        expect(checklistChips.length).toBe(3);

        const rupeeChip = expenseChips[0] as HTMLElement;
        expect(rupeeChip.textContent).toBe('₹ 1/2');
        expect(rupeeChip.getAttribute('aria-label')).toBe('Rupee items 1 of 2');
        expect(rupeeChip.getAttribute('data-indicator-style')).toBe(String(styleId));
        expect(rupeeChip.getAttribute('data-progress-percent')).toBe('50');

        const dailyChecklistChip = Array.from(checklistChips).find(
          (el) => el.textContent === '✓ 0/4'
        ) as HTMLElement;
        expect(dailyChecklistChip).toBeTruthy();
        expect(dailyChecklistChip.getAttribute('aria-label')).toBe(
          'Checklist 0 of 4 done'
        );
        expect(dailyChecklistChip.getAttribute('data-progress-percent')).toBe('0');

        // Unified compact sizing + padding-box clip for zero seam at 100/110/125% zoom
        expect(rupeeChip.className).toContain('rounded-[5px]');
        expect(rupeeChip.className).toContain('text-[10.5px]');
        expect(rupeeChip.className).toContain('border-[0.5px]');
        expect(rupeeChip.className).not.toContain('min-w-[62px]');
        expect(rupeeChip.style.backgroundClip).toBe('padding-box');
        expect(rupeeChip.className).toContain('jl-chip-expense');
        expect(dailyChecklistChip.className).toContain('jl-chip-checklist');

        // Zero child fill element — single hard-stop gradient drawn on the chip itself
        expect(rupeeChip.querySelector('[data-progress-fill]')).toBeNull();
        expect(rupeeChip.children.length).toBe(0);
        expect(dailyChecklistChip.children.length).toBe(0);

        if (styleId === 1) {
          expect(rupeeChip.className).toContain('h-[17px]');
          expect(rupeeChip.className).toContain('pl-[9px]');
          expect(rupeeChip.style.backgroundImage).toContain(
            'linear-gradient(to top, var(--jl-chip-fill) 50%, var(--jl-chip-track) 50%)'
          );
          expect(rupeeChip.style.backgroundSize).toBe('4px 100%');
          expect(rupeeChip.style.backgroundPosition).toBe('left center');
        } else if (styleId === 2) {
          expect(rupeeChip.className).toContain('h-[17px]');
          expect(rupeeChip.className).toContain('pr-[9px]');
          expect(rupeeChip.style.backgroundImage).toContain(
            'linear-gradient(to top, var(--jl-chip-fill) 50%, var(--jl-chip-track) 50%)'
          );
          expect(rupeeChip.style.backgroundSize).toBe('4px 100%');
          expect(rupeeChip.style.backgroundPosition).toBe('right center');
        } else if (styleId === 3) {
          // 3: Top bar (3px bar + 1.5px gap)
          expect(rupeeChip.className).toContain('h-[21.5px]');
          expect(rupeeChip.className).toContain('pt-[4.5px]');
          expect(rupeeChip.style.backgroundImage).toContain(
            'linear-gradient(to right, var(--jl-chip-fill) 50%, var(--jl-chip-track) 50%)'
          );
          expect(rupeeChip.style.backgroundSize).toBe('100% 3px');
          expect(rupeeChip.style.backgroundPosition).toBe('left top');
        } else if (styleId === 4) {
          // 4: Bottom bar (3px bar)
          expect(rupeeChip.className).toContain('h-[20px]');
          expect(rupeeChip.className).toContain('pb-[3px]');
          expect(rupeeChip.style.backgroundImage).toContain(
            'linear-gradient(to right, var(--jl-chip-fill) 50%, var(--jl-chip-track) 50%)'
          );
          expect(rupeeChip.style.backgroundSize).toBe('100% 3px');
          expect(rupeeChip.style.backgroundPosition).toBe('left bottom');
        } else if (styleId === 6) {
          // 6: Fill ↑
          expect(rupeeChip.className).toContain('h-[17px]');
          expect(rupeeChip.className).toContain('px-[6px]');
          expect(rupeeChip.style.backgroundImage).toContain(
            'linear-gradient(to top, var(--jl-chip-fill) 50%, var(--jl-chip-bg) 50%)'
          );
          expect(dailyChecklistChip.style.backgroundImage).toBe('none');
          expect(dailyChecklistChip.style.backgroundColor).toBe('var(--jl-chip-bg)');
        } else {
          // 5 (default Fill →): horizontal hard-stop fill
          expect(rupeeChip.className).toContain('h-[17px]');
          expect(rupeeChip.className).toContain('px-[6px]');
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
    ).toBe('5');

    const triggerBtn = container.querySelector(
      'button[aria-label="Notes options"]'
    ) as HTMLButtonElement;
    act(() => {
      triggerBtn.click();
    });
    const tile3 = container.querySelector(
      '[data-testid="chip-style-tile-3"]'
    ) as HTMLButtonElement;
    act(() => {
      tile3.click(); // 3 Top bar
    });

    expect(
      container
        .querySelector('[data-progress-pill="expense"]')
        ?.getAttribute('data-chip-style')
    ).toBe('3');
  });

  it('renders a compact 3x2 Chip style grid with live ₹ 1/2 previews, one active border-2 tile, and zero "Indicator" or "Tiny" text in NoteList menu and SettingsView', () => {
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
          indicatorStyle={5}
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
    expect(menuEl.textContent).not.toMatch(/tiny/i);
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
    expect(tiles[4].getAttribute('aria-checked')).toBe('true'); // 5 Fill → (default)
    expect(tiles[4].className).toContain('border-2');
    expect(tiles.map((t) => t.textContent)).toEqual(
      NOTE_INDICATOR_STYLES.map((s) => `₹ 1/2${s.shortLabel}`)
    );
    expect(NOTE_INDICATOR_STYLES.map((s) => s.shortLabel)).toEqual([
      'Left bar',
      'Right bar',
      'Top bar',
      'Bottom bar',
      'Fill →',
      'Fill ↑',
    ]);

    act(() => {
      tiles[2].click(); // 3 Top bar
    });
    expect(onIndicatorStyleChange).toHaveBeenCalledWith(3);

    act(() => {
      triggerBtn.click();
    });
    const reopenedTiles = Array.from(
      container.querySelectorAll('[data-testid="chip-style-grid"] [role="radio"]')
    ) as HTMLButtonElement[];
    expect(reopenedTiles.length).toBe(6);
    act(() => {
      reopenedTiles[3].click(); // 4 Bottom bar
    });
    expect(onIndicatorStyleChange).toHaveBeenCalledWith(4);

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
