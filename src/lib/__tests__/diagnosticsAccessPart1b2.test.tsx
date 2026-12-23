import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  recordAnomaly,
  recordBreadcrumb,
  resetAppLogForTests,
} from '../appLog';
import {
  PageHeader,
  PAGE_HEADER_SUPPORT_SECTION_ID,
  registerPageHeaderSupportHandlers,
} from '../../components/ui/PageHeader';
import {
  countRecentAutoDetectedIssues,
  formatRecentIssuesStatus,
  SettingsView,
} from '../../components/SettingsView';
import { DiagnosticsPanel } from '../../components/DiagnosticsPanel';
import { PAGE_REGISTRY } from '../pageRegistry';
import { createInitialWorkspaceData } from '../storage';

const DIST_ASSETS_DIR = path.resolve(process.cwd(), 'dist/assets');
const MAIN_BUNDLE_MAX_BYTES = 702_971;

function makeSettingsProps() {
  const workspace = createInitialWorkspaceData();
  const providerEmpty = (id: string) => ({
    id,
    connected: false,
    accountLabel: null,
    lastSyncedAt: null,
    lastBackupAt: null,
    lastError: null,
  });
  return {
    workspace,
    settings: workspace.settings,
    activePalette: {
      id: 'warm-cream',
      name: 'Warm Cream',
      mode: 'light' as const,
      bg: '#F6F4E5',
      surface: '#FFFFFF',
      border: '#E5E0CC',
      text: '#1F1B16',
      muted: '#6B6254',
      accent: '#5C3A21',
    },
    syncRules: {
      activeProvider: 'none' as const,
      debounceSeconds: 3,
      autoSyncOnOpen: true,
      syncEncryptionEnabled: false,
      network: 'any' as const,
      onlyWhileCharging: false,
    },
    backupRules: {
      enabledDestinations: [],
      localFolderPath: 'Documents/Jivanlekh/Backups',
      schedule: 'daily' as const,
      dailyTime: '02:00',
      onlyIfChanged: true,
      encryptionEnabled: false,
      network: 'any' as const,
      onlyWhileCharging: false,
    },
    providers: {
      google_drive: providerEmpty('google_drive'),
      dropbox: providerEmpty('dropbox'),
      webdav: providerEmpty('webdav'),
      local_device: providerEmpty('local_device'),
      mega: providerEmpty('mega'),
      s3: providerEmpty('s3'),
    },
    onUpdateSettings: vi.fn(),
    onSelectThemePalette: vi.fn(),
    onOpenSyncBackupHub: vi.fn(),
    onOpenSyncRules: vi.fn(),
    onOpenBackupRules: vi.fn(),
    onBackupLocalNow: vi.fn(),
    onImportWorkspace: vi.fn(async () => ({ ok: true })),
    onImportMarkdownFiles: vi.fn(async () => ({ importedCount: 0, skippedCount: 0, warnings: [] })),
    onImportParsedNotes: vi.fn(async () => ({
      ok: true,
      importedCount: 0,
      skippedDuplicates: 0,
      batchId: 'b1',
    })),
    onLockAppNow: vi.fn(),
  } as unknown as React.ComponentProps<typeof SettingsView>;
}

describe('PART 1B2 — Diagnostics discoverability, PageHeader support menu & JivanLekh casing', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    resetAppLogForTests();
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

  it('formats 5-minute auto-detected issue counts correctly', () => {
    expect(formatRecentIssuesStatus(0)).toBe('No issues');
    expect(formatRecentIssuesStatus(1)).toBe('1 issue');
    expect(formatRecentIssuesStatus(3)).toBe('3 issues');

    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now - 6 * 60 * 1000);
    recordAnomaly('OLD_ERR', 'too old');

    vi.spyOn(Date, 'now').mockReturnValue(now - 30 * 1000);
    recordBreadcrumb('ignored breadcrumb', 'ui');
    recordAnomaly('ERR_1', 'recent 1');
    recordAnomaly('ERR_2', 'recent 2');
    recordAnomaly('ERR_3', 'recent 3');

    expect(countRecentAutoDetectedIssues(5 * 60 * 1000, now)).toBe(3);
  });

  it('renders "Diagnostics & problem report" in SUPPORT & ABOUT above Help, shows issue count, and opens Diagnostics with Back to Settings', async () => {
    recordAnomaly('ERR_1', 'first issue');
    recordAnomaly('ERR_2', 'second issue');
    recordAnomaly('ERR_3', 'third issue');

    await act(async () => {
      root.render(<SettingsView {...makeSettingsProps()} />);
    });

    const buttons = Array.from(container.querySelectorAll('button'));
    const diagIdx = buttons.findIndex((b) =>
      b.textContent?.includes('Diagnostics & problem report')
    );
    const helpIdx = buttons.findIndex((b) =>
      b.textContent?.includes('Help, shortcuts & legal')
    );
    expect(diagIdx).toBeGreaterThanOrEqual(0);
    expect(helpIdx).toBeGreaterThan(diagIdx);
    expect(buttons[diagIdx].textContent).toContain('3 issues');

    await act(async () => {
      buttons[diagIdx].click();
    });

    expect(
      container.querySelector('[data-testid="diagnostics-issue-report-card"]')
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="diagnostics-how-to-use"]')?.textContent
    ).toContain('Do the thing that looks wrong, tap Mark this moment, then Copy report.');
    expect(container.textContent).toContain('Back to Settings');
  });

  it('shows "Copy report" as the first prominent button in DiagnosticsPanel and confirms "Copied"', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    await act(async () => {
      root.render(
        <DiagnosticsPanel
          issueEnv={{ notesCount: 3, journalCount: 1, perfLite: false }}
        />
      );
    });

    const card = container.querySelector('[data-testid="diagnostics-issue-report-card"]');
    const firstBtn = card?.querySelector('button');
    expect(firstBtn?.getAttribute('data-testid')).toBe('diagnostics-copy-report-btn');
    expect(firstBtn?.textContent).toContain('Copy report');

    await act(async () => {
      (firstBtn as HTMLButtonElement).click();
    });
    await vi.waitFor(
      () => {
        expect(writeText).toHaveBeenCalledTimes(1);
        expect(firstBtn?.textContent).toContain('Copied');
      },
      { timeout: 2000 }
    );
  });

  it('appends quiet "Mark this moment" and "Report a problem" to every PageHeader ⋮ menu and wires handlers', async () => {
    const onMarkMoment = vi.fn();
    const onReportProblem = vi.fn();
    const unregister = registerPageHeaderSupportHandlers({
      onMarkMoment,
      onReportProblem,
    });

    try {
      await act(async () => {
        root.render(
          <PageHeader
            compactSingleRow
            title="Journal"
            menuSections={[
              {
                id: 'view',
                label: 'View',
                items: [{ id: 'a', label: 'Filter', onSelect: vi.fn() }],
              },
            ]}
          />
        );
      });

      const menuBtn = container.querySelector(
        '[data-testid="header-menu-btn"]'
      ) as HTMLButtonElement;
      await act(async () => {
        menuBtn.click();
      });

      const groups = Array.from(container.querySelectorAll('[role="group"]'));
      const lastGroup = groups[groups.length - 1];
      expect(lastGroup?.getAttribute('aria-label')).toBe('Support');
      const items = Array.from(lastGroup.querySelectorAll('[role="menuitem"]'));
      expect(items.map((el) => el.textContent?.trim())).toEqual([
        'Mark this moment',
        'Report a problem',
      ]);

      await act(async () => {
        (items[0] as HTMLButtonElement).click();
      });
      expect(onMarkMoment).toHaveBeenCalledTimes(1);

      await act(async () => {
        menuBtn.click();
      });
      const reportBtn = Array.from(container.querySelectorAll('[role="menuitem"]')).find(
        (el) => el.textContent?.trim() === 'Report a problem'
      ) as HTMLButtonElement;
      await act(async () => {
        reportBtn.click();
      });
      expect(onReportProblem).toHaveBeenCalledTimes(1);
    } finally {
      unregister();
    }

    // Route-registry guard: every registered page component using menuSections uses shared PageHeader without duplicating support IDs
    const checked = new Set<string>();
    for (const entry of PAGE_REGISTRY) {
      if (checked.has(entry.componentPath)) continue;
      checked.add(entry.componentPath);
      const src = readFileSync(path.resolve(process.cwd(), entry.componentPath), 'utf8');
      expect(src).toContain('<PageHeader');
      expect(src).not.toContain(PAGE_HEADER_SUPPORT_SECTION_ID);
      if (entry.componentPath.endsWith('NoteList.tsx')) {
        expect(src).not.toContain("id: 'mark_moment'");
        expect(src).not.toContain("id: 'report_problem'");
      }
    }
  });

  it('uses "JivanLekh" (capital L) everywhere in user-visible UI strings and templates', () => {
    const allowedSubstrings = [
      'Jivanlekh Backups', // existing Google Drive folder name preserved for user backups
      '/Jivanlekh/Backups', // existing local backup folder path preserved
      'Jivanlekh-raw-recovery-', // file name pattern preserved
      'remote.php/dav/files/user/Jivanlekh', // example URL preserved
      'Syncthing/JivanlekhVault', // example folder path preserved
    ];

    const violations: string[] = [];
    const scanFile = (filePath: string) => {
      const content = readFileSync(filePath, 'utf8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
          return;
        }
        if (/^\s*(import|export (type|interface|function))/.test(line)) return;
        if (allowedSubstrings.some((a) => line.includes(a))) return;
        // Match standalone Jivanlekh / Jivan Lekh / Jivan lekh outside identifiers like JivanlekhWorkspaceData
        if (/\b(Jivanlekh|Jivan\s+[Ll]ekh)(?!\w)/.test(line)) {
          violations.push(`${path.relative(process.cwd(), filePath)}:${idx + 1}: ${trimmed}`);
        }
      });
    };

    const walk = (dir: string) => {
      if (!existsSync(dir)) return;
      for (const name of readdirSync(dir)) {
        if (['node_modules', 'dist', '.git', '__tests__'].includes(name)) continue;
        const full = path.join(dir, name);
        const st = statSync(full);
        if (st.isDirectory()) walk(full);
        else if (/\.(tsx?|html|webmanifest|json)$/.test(name)) scanFile(full);
      }
    };

    walk(path.resolve(process.cwd(), 'src'));
    for (const rel of ['index.html', 'public/manifest.webmanifest', 'capacitor.config.json']) {
      const full = path.resolve(process.cwd(), rel);
      if (existsSync(full)) scanFile(full);
    }

    expect(violations).toEqual([]);

    // Confirm welcome note template uses JivanLekh
    const fresh = createInitialWorkspaceData();
    const welcome = fresh.notes.find((n) => n.id === 'note_welcome_jivanlekh');
    expect(welcome?.title).toBe('Welcome to JivanLekh');
    expect(welcome?.content).toContain('# JivanLekh Workspace');
  });

  it('keeps Diagnostics lazy-loaded and main bundle under ceiling', () => {
    if (!existsSync(DIST_ASSETS_DIR)) return;
    const files = readdirSync(DIST_ASSETS_DIR);
    const mainFile = files.find((f) => /^index-.*\.js$/.test(f));
    expect(mainFile).toBeTruthy();
    if (!mainFile) return;
    const mainPath = path.join(DIST_ASSETS_DIR, mainFile);
    expect(statSync(mainPath).size).toBeLessThanOrEqual(MAIN_BUNDLE_MAX_BYTES);
    const mainCode = readFileSync(mainPath, 'utf8');
    expect(mainCode).not.toContain('Do the thing that looks wrong, tap Mark this moment, then Copy report.');
  });
});
