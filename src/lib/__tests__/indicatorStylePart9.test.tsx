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
  createDefaultProviders,
  createInitialWorkspaceData,
  loadWorkspaceData,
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

describe('Indicator style (options 5–10, default 6)', () => {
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

  it('computes indicator percentage safely: 0/4 = 0, 1/2 = 50, 4/4 = 100, 0/0 = 0', () => {
    expect(computeIndicatorPercent(0, 4)).toBe(0);
    expect(computeIndicatorPercent(1, 2)).toBe(50);
    expect(computeIndicatorPercent(4, 4)).toBe(100);
    expect(computeIndicatorPercent(0, 0)).toBe(0);
    expect(Number.isNaN(computeIndicatorPercent(0, 0))).toBe(false);
  });

  it('defaults indicatorStyle to 6, persists it in workspace storage, and includes it in backup manifest', () => {
    expect(DEFAULT_INDICATOR_STYLE).toBe(6);
    expect(normalizeIndicatorStyle(undefined)).toBe(6);
    expect(normalizeIndicatorStyle('9')).toBe(9);
    expect(normalizeIndicatorStyle(99)).toBe(6);

    const initial = createInitialWorkspaceData();
    expect(initial.settings.indicatorStyle).toBe(6);

    const updated = {
      ...initial,
      settings: {
        ...initial.settings,
        indicatorStyle: 8 as NoteIndicatorStyleId,
      },
    };
    const saveRes = saveWorkspaceData(updated);
    expect(saveRes.ok).toBe(true);

    const loaded = loadWorkspaceData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.data.settings.indicatorStyle).toBe(8);
    }

    const { manifest } = serializeWorkspaceBackupManifest(updated, 'manual_export');
    expect(manifest.workspace.settings.indicatorStyle).toBe(8);
  });

  it('renders all 6 indicator styles on Welcome, FortiGate, and Daily Log cards in both Brief and Compact modes', () => {
    const styleIds: NoteIndicatorStyleId[] = [5, 6, 7, 8, 9, 10];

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

        const isTiny = styleId === 8 || styleId === 9 || styleId === 10;
        if (isTiny) {
          expect(
            container.querySelectorAll('[data-indicator-group="tiny"]').length
          ).toBe(3);
          expect(
            container.querySelectorAll('[data-indicator-group="normal"]').length
          ).toBe(0);
          expect(rupeeChip.className).toContain('rounded-[6px]');
          expect(rupeeChip.className).toContain('text-[11px]');
          expect(rupeeChip.className).not.toContain('min-w-[62px]');
        } else {
          expect(
            container.querySelectorAll('[data-indicator-group="normal"]').length
          ).toBe(3);
          expect(
            container.querySelectorAll('[data-indicator-group="tiny"]').length
          ).toBe(0);
          expect(rupeeChip.className).toContain('rounded-[8px]');
          expect(rupeeChip.className).toContain('text-[13px]');
          expect(rupeeChip.className).toContain('min-w-[62px]');
        }

        // Verify light & dark chip palette tokens
        expect(rupeeChip.className).toContain('bg-[#FAEEDA]');
        expect(rupeeChip.className).toContain('dark:bg-[#412402]');
        expect(rupeeChip.className).toContain('text-[#412402]');
        expect(rupeeChip.className).toContain('dark:text-[#FAEEDA]');
        expect(dailyChecklistChip.className).toContain('bg-[#EAF3DE]');
        expect(dailyChecklistChip.className).toContain('dark:bg-[#173404]');
        expect(dailyChecklistChip.className).toContain('text-[#173404]');
        expect(dailyChecklistChip.className).toContain('dark:text-[#EAF3DE]');

        // Verify per-option fill geometry and absence of separate progress bar in 6, 7, 8
        const fillEl = rupeeChip.querySelector('[data-progress-fill]') as HTMLElement;
        expect(fillEl).toBeTruthy();
        if (styleId === 5) {
          expect(fillEl.getAttribute('data-progress-fill')).toBe('left-bar');
          expect(fillEl.style.transform).toBe('scaleY(0.5)');
          expect(rupeeChip.className).toContain('pl-[13px]');
          expect(fillEl.parentElement?.className).toContain('bg-black/[0.12]');
          expect(fillEl.parentElement?.className).toContain('dark:bg-white/[0.18]');
        } else if (styleId === 6) {
          expect(fillEl.getAttribute('data-progress-fill')).toBe('fill-right');
          expect(fillEl.style.transform).toBe('scaleX(0.5)');
          expect(fillEl.parentElement).toBe(rupeeChip);
        } else if (styleId === 7) {
          expect(fillEl.getAttribute('data-progress-fill')).toBe('fill-up');
          expect(fillEl.style.transform).toBe('scaleY(0.5)');
          expect(fillEl.parentElement).toBe(rupeeChip);
        } else if (styleId === 8) {
          expect(fillEl.getAttribute('data-progress-fill')).toBe('tiny-fill');
          expect(fillEl.style.transform).toBe('scaleX(0.5)');
          expect(fillEl.parentElement).toBe(rupeeChip);
        } else if (styleId === 9) {
          expect(fillEl.getAttribute('data-progress-fill')).toBe('tiny-inset-bar');
          expect(fillEl.style.transform).toBe('scaleX(0.5)');
          expect(fillEl.className).toContain('bg-[#BA7517]');
          expect(fillEl.parentElement?.className).toContain('bg-black/[0.12]');
          expect(fillEl.parentElement?.className).toContain('dark:bg-white/[0.18]');
        } else if (styleId === 10) {
          expect(fillEl.getAttribute('data-progress-fill')).toBe('tiny-bottom-bar');
          expect(fillEl.style.transform).toBe('scaleX(0.5)');
          expect(rupeeChip.className).toContain('pb-[4px]');
          expect(fillEl.parentElement?.className).toContain('bg-black/[0.12]');
          expect(fillEl.parentElement?.className).toContain('dark:bg-white/[0.18]');
        }
      }
    }
  });

  it('switches indicator styles immediately without reload when toggled in uncontrolled NoteList', () => {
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
        ?.getAttribute('data-indicator-style')
    ).toBe('6');

    const triggerBtn = container.querySelector(
      'button[aria-label="Indicator style"]'
    ) as HTMLButtonElement;
    act(() => {
      triggerBtn.click();
    });
    const menuItems = Array.from(
      container.querySelectorAll(
        '[role="menu"][aria-label="Indicator style"] [role="menuitemradio"]'
      )
    );
    act(() => {
      (menuItems[3] as HTMLButtonElement).click(); // 8 Tiny fill
    });

    expect(
      container
        .querySelector('[data-progress-pill="expense"]')
        ?.getAttribute('data-indicator-style')
    ).toBe('8');
    expect(container.querySelectorAll('[data-indicator-group="tiny"]').length).toBe(3);
  });

  it('exposes all 6 Indicator style options in NoteList view controls, Filter sheet, and SettingsView', () => {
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
          indicatorStyle={6}
          onToggleCompact={vi.fn()}
          onIndicatorStyleChange={onIndicatorStyleChange}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
        />
      );
    });

    // 1. Open Indicator style popover next to Filter / Compact
    const triggerBtn = container.querySelector(
      'button[aria-label="Indicator style"]'
    ) as HTMLButtonElement;
    expect(triggerBtn).toBeTruthy();
    act(() => {
      triggerBtn.click();
    });

    const menuItems = Array.from(
      container.querySelectorAll('[role="menu"][aria-label="Indicator style"] [role="menuitemradio"]')
    );
    expect(menuItems.map((el) => el.textContent)).toEqual(
      NOTE_INDICATOR_STYLES.map((s) => s.label)
    );
    expect(menuItems[1].getAttribute('aria-checked')).toBe('true'); // 6 Fill ->

    act(() => {
      (menuItems[4] as HTMLButtonElement).click(); // 9 Tiny inset bar
    });
    expect(onIndicatorStyleChange).toHaveBeenCalledWith(9);

    // 2. Open Filter & Sort SwipeableSheet and select 10 Tiny bottom bar
    const filterBtn = container.querySelector(
      'button[aria-label="Open filter and sort sheet"]'
    ) as HTMLButtonElement;
    act(() => {
      filterBtn.click();
    });
    const sheetRadios = Array.from(
      document.body.querySelectorAll(
        '[role="dialog"][aria-label="Filter and Sort Notes"] [role="radiogroup"][aria-label="Indicator style"] [role="radio"]'
      )
    );
    expect(sheetRadios.length).toBe(6);
    act(() => {
      (sheetRadios[5] as HTMLButtonElement).click(); // 10 Tiny bottom bar
    });
    expect(onIndicatorStyleChange).toHaveBeenCalledWith(10);

    // 3. SettingsView Layout & Density selector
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

    const settingsBtn5 = container.querySelector(
      '[data-testid="settings-indicator-style-5"]'
    ) as HTMLButtonElement;
    expect(settingsBtn5).toBeTruthy();
    expect(settingsBtn5.className).toContain('min-h-[44px]');
    act(() => {
      settingsBtn5.click();
    });
    expect(onUpdateSettings).toHaveBeenCalledWith({ indicatorStyle: 5 });
  });
});
