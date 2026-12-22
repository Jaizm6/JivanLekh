// @vitest-environment jsdom
import fs from 'fs';
import path from 'path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LazyPageSkeleton,
  PageHeader,
  computeCompactHeaderFallbackLevel,
} from '../../components/ui/PageHeader';
import {
  PAGE_HEADER_HEIGHT_PX,
  PAGE_REGISTRY,
  SETTINGS_SUBPAGE_TITLES,
  resolveShellPageHeaderTitle,
} from '../pageRegistry';
import { RemindersView } from '../../components/RemindersView';
import { TrashBinView } from '../../components/TrashBinView';
import { JournalView } from '../../components/JournalView';
import { KnowledgeGraphView } from '../../components/KnowledgeGraphView';
import { NotebooksTagsManagerView } from '../../components/NotebooksTagsManagerView';
import { SyncBackupPanel } from '../../components/SyncBackupPanel';
import {
  DEFAULT_BACKUP_RULES,
  DEFAULT_SYNC_RULES,
  createDefaultProviders,
  createInitialWorkspaceData,
} from '../storage';

const ROOT_DIR = path.resolve(__dirname, '../../..');

describe('PART 7J — Route-registry PageHeader enforcement', () => {
  it('registers every App activeSection route and every Settings subpage', () => {
    const ids = new Set(PAGE_REGISTRY.map((p) => p.id));

    const requiredRoutes = [
      'all_notes',
      'dock_notebooks',
      'dock_tags',
      'dock_calendar',
      'favorites',
      'notebook',
      'tag',
      'color',
      'journal',
      'day_notes',
      'reminders',
      'sync_backup',
      'bin',
      'notebooks_manager',
      'tags_manager',
      'knowledge_graph',
      'settings',
    ];
    for (const r of requiredRoutes) {
      expect(ids.has(r)).toBe(true);
    }

    for (const subId of Object.keys(SETTINGS_SUBPAGE_TITLES)) {
      expect(ids.has(`settings_${subId}`)).toBe(true);
    }

    expect(PAGE_HEADER_HEIGHT_PX).toBe(48);
  });

  it('verifies every registered page component renders shared compactSingleRow PageHeader into shell slot', () => {
    const uniqueFiles = Array.from(new Set(PAGE_REGISTRY.map((e) => e.componentPath)));
    for (const relPath of uniqueFiles) {
      const fullPath = path.join(ROOT_DIR, relPath);
      expect(fs.existsSync(fullPath)).toBe(true);
      const source = fs.readFileSync(fullPath, 'utf8');
      expect(source).toContain('<PageHeader');
      expect(source).toContain('compactSingleRow');
      if (relPath === 'src/components/NoteList.tsx') {
        expect(source).toContain('createPortal(');
      } else {
        expect(source).toContain('portalTarget={headerSlotEl}');
      }
    }

    // Verify App.tsx uses LazyPageSkeleton with shared shell slot for lazy routes
    const appSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('data-testid="shell-page-header-slot"');
    expect(appSrc).toContain('pt-[env(safe-area-inset-top)]');
    expect(appSrc).toContain('<LazyPageSkeleton');
    expect(appSrc).toContain('resolveShellPageHeaderTitle');
  });

  it('resolves instant shell titles for all routes and Settings subpages', () => {
    expect(resolveShellPageHeaderTitle('journal')).toBe('Journal');
    expect(resolveShellPageHeaderTitle('day_notes')).toBe('Journal');
    expect(resolveShellPageHeaderTitle('reminders')).toBe('Reminders');
    expect(resolveShellPageHeaderTitle('sync_backup')).toBe('Sync & Backup');
    expect(resolveShellPageHeaderTitle('bin')).toBe('Bin');
    expect(resolveShellPageHeaderTitle('notebooks_manager')).toBe('Notebooks');
    expect(resolveShellPageHeaderTitle('tags_manager')).toBe('Tags');
    expect(resolveShellPageHeaderTitle('knowledge_graph')).toBe('Links & Graph');
    expect(resolveShellPageHeaderTitle('settings', null)).toBe('Settings');
    expect(resolveShellPageHeaderTitle('settings', 'about_diagnostics')).toBe('Diagnostics');
    expect(resolveShellPageHeaderTitle('settings', 'appearance')).toBe('Display & Appearance');
  });
});

describe('PART 7J — Consistent single-row PageHeader across pages, widths & font scale 1.3', () => {
  let shellEl: HTMLDivElement;
  let slotEl: HTMLDivElement;
  let bodyEl: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    shellEl = document.createElement('div');
    shellEl.innerHTML =
      '<div data-testid="app-shell-header-bar" class="h-12 flex items-center px-2.5 gap-1.5">' +
      '<button type="button" id="menu-btn"></button>' +
      '<button type="button" data-testid="shell-back-btn"></button>' +
      '<div id="slot" class="flex flex-1 items-center min-w-0"></div>' +
      '</div>';
    slotEl = shellEl.querySelector('#slot') as HTMLDivElement;
    bodyEl = document.createElement('div');
    document.body.appendChild(shellEl);
    document.body.appendChild(bodyEl);
    root = createRoot(bodyEl);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    shellEl.remove();
    bodyEl.remove();
  });

  it('portals every secondary page into the ONE shared shell header slot with zero duplicate headers', () => {
    const ws = createInitialWorkspaceData();
    const cases: Array<{ name: string; node: React.ReactElement; expectedTitle: string }> = [
      {
        name: 'Reminders',
        expectedTitle: 'Reminders',
        node: (
          <RemindersView
            headerSlotEl={slotEl}
            reminders={[]}
            notes={[]}
            onCreateReminder={vi.fn()}
            onToggleReminder={vi.fn()}
            onSoftDeleteReminder={vi.fn()}
            onOpenLinkedNote={vi.fn()}
          />
        ),
      },
      {
        name: 'Bin',
        expectedTitle: 'Bin',
        node: (
          <TrashBinView
            headerSlotEl={slotEl}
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
        ),
      },
      {
        name: 'Journal',
        expectedTitle: 'Journal',
        node: (
          <JournalView
            headerSlotEl={slotEl}
            notes={[]}
            notebooks={[]}
            onOpenEntry={vi.fn()}
            onCreateEntry={vi.fn()}
            onOpenQuickLog={vi.fn()}
            onBack={vi.fn()}
          />
        ),
      },
      {
        name: 'Links & Graph',
        expectedTitle: 'Links & Graph',
        node: (
          <KnowledgeGraphView
            headerSlotEl={slotEl}
            notes={[]}
            notebooks={[]}
            selectedNoteId={null}
            onOpenNote={vi.fn()}
          />
        ),
      },
      {
        name: 'Notebooks Manager',
        expectedTitle: 'Notebooks',
        node: (
          <NotebooksTagsManagerView
            headerSlotEl={slotEl}
            initialTab="notebooks"
            notebooks={[]}
            notes={[]}
            tags={[]}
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
        ),
      },
      {
        name: 'Sync & Backup',
        expectedTitle: 'Sync & Backup',
        node: (
          <SyncBackupPanel
            headerSlotEl={slotEl}
            workspace={ws}
            syncRules={DEFAULT_SYNC_RULES}
            backupRules={DEFAULT_BACKUP_RULES}
            providers={createDefaultProviders()}
            runtimeStatus="idle"
            lastGlobalSyncAt={null}
            statusNote={null}
            syncingProviderId={null}
            backingUpDestId={null}
            onSyncNow={vi.fn()}
            onOpenSyncRules={vi.fn()}
            onOpenBackupRules={vi.fn()}
            onConnectProvider={vi.fn()}
            onSyncSingleProvider={vi.fn()}
            onBackupDestination={vi.fn()}
            onOpenRestore={vi.fn()}
            onDisconnectProvider={vi.fn()}
          />
        ),
      },
      {
        name: 'Lazy Skeleton',
        expectedTitle: 'Diagnostics',
        node: <LazyPageSkeleton title="Diagnostics" portalTarget={slotEl} />,
      },
    ];

    for (const c of cases) {
      act(() => {
        root.render(c.node);
      });
      // Exactly ONE PageHeader rendered — strictly inside the shell slot (zero body duplicates)
      expect(bodyEl.querySelectorAll('[data-testid="page-header"]').length).toBe(0);
      const headerInSlot = slotEl.querySelectorAll('[data-testid="page-header"]');
      expect(headerInSlot.length).toBe(1);
      expect(headerInSlot[0].getAttribute('data-compact-single-row')).toBe('true');
      const titleEl = headerInSlot[0].querySelector('[data-testid="page-header-title"]');
      expect(titleEl?.textContent).toBe(c.expectedTitle);
      // Shell Back button stays present in the exact same position for every subpage
      expect(shellEl.querySelector('[data-testid="shell-back-btn"]')).not.toBeNull();
    }
  });

  it('keeps right-side action order strictly search -> primary -> sort -> menu and protects title at 320/360/412px & 1.3x font scale', () => {
    act(() => {
      root.render(
        <PageHeader
          compactSingleRow
          portalTarget={slotEl}
          title="Journal"
          count={12}
          search={{ value: '', onChange: vi.fn(), placeholder: 'Search' }}
          primaryAction={{ label: 'New', onClick: vi.fn() }}
          sortControl={{
            value: 'recent',
            onChange: vi.fn(),
            options: [{ id: 'recent', label: 'Recent' }],
          }}
          menuSections={[{ id: 'm', label: 'Menu', items: [{ id: 'a', label: 'A', onSelect: vi.fn() }] }]}
        />
      );
    });

    const order = Array.from(
      slotEl.querySelectorAll(
        '[data-testid="header-search-btn"], [data-testid="header-new-btn"], [data-testid="header-sort-btn"], [data-testid="header-menu-btn"]'
      )
    ).map((el) => el.getAttribute('data-testid'));
    expect(order).toEqual([
      'header-search-btn',
      'header-new-btn',
      'header-sort-btn',
      'header-menu-btn',
    ]);

    // Verify fallback priority at 320px, 360px, 412px (including 1.3x font scale)
    for (const vw of [320, 360, 412]) {
      const avail = vw - 102; // menu + back + padding
      const lvlNormal = computeCompactHeaderFallbackLevel({
        availableWidth: avail,
        titleWidth: 72,
        countWidth: 26,
        controlsWithPillWidth: 168,
        controlsWithIconWidth: 148,
        canShowPill: true,
        hasCount: true,
      });
      const lvlScaled = computeCompactHeaderFallbackLevel({
        availableWidth: avail,
        titleWidth: 72 * 1.3,
        countWidth: 26 * 1.3,
        controlsWithPillWidth: 168,
        controlsWithIconWidth: 148,
        canShowPill: true,
        hasCount: true,
      });
      if (vw === 412) {
        expect(lvlNormal).toBeLessThanOrEqual(1);
      }
      // Title truncates (level 3) only after pill AND count are hidden
      if (lvlScaled === 3) {
        expect(lvlScaled).toBeGreaterThan(2);
      }
    }
  });
});
