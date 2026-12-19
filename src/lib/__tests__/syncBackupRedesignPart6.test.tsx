import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SyncBackupPanel } from '../../components/SyncBackupPanel';
import { SettingsView } from '../../components/SettingsView';
import { ALL_THEME_PALETTES } from '../themePresets';
import {
  DEFAULT_BACKUP_RULES,
  DEFAULT_SYNC_RULES,
  createDefaultProviders,
  createInitialWorkspaceData,
} from '../storage';
import {
  capturePendingJivanlekhCloudMigrationSync,
  resetLegacyCloudMigrationLaunchState,
} from '../legacyCloudMigration';
import type {
  BackupRulesConfig,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  ProviderConnectionState,
  SyncRulesConfig,
} from '../../types/jivanlekh';

function makeWorkspace(overrides?: Partial<JivanlekhWorkspaceData>): JivanlekhWorkspaceData {
  const base = createInitialWorkspaceData();
  return {
    ...base,
    ...overrides,
  };
}

function makeConnectedProviders(): Record<ConcreteProviderId, ProviderConnectionState> {
  const base = createDefaultProviders();
  return {
    ...base,
    gdrive: {
      ...base.gdrive,
      connected: true,
      accountLabel: 'user@example.com',
      lastSyncedAt: new Date(Date.now() - 2 * 60_000).toISOString(),
      lastBackupAt: new Date(Date.now() - 30 * 60_000).toISOString(),
      lastBackupFilename: 'jivanlekh-backup-2026-12-19.json',
    },
  };
}

function collectActionLabels(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('button, label[for]'))
    .map((el) => (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

describe('Part 6 — Sync & Backup baseline control & handler inventory (pre-redesign contract)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    sessionStorage.clear();
    resetLegacyCloudMigrationLaunchState();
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

  it('SyncBackupPanel exposes every existing button, provider row, label, and handler', async () => {
    localStorage.setItem(
      'jivanlekh_sync_rules_v1',
      JSON.stringify({
        activeProvider: 'jivanlekh_cloud',
        autoSyncOnEdit: true,
        intervalMinutes: 15,
        network: 'any',
      })
    );
    localStorage.setItem(
      'jivanlekh_providers_v1',
      JSON.stringify({
        jivanlekh_cloud: {
          id: 'jivanlekh_cloud',
          connected: true,
          accountLabel: 'user@gmail.com',
          lastSyncedAt: null,
          lastBackupAt: null,
        },
      })
    );
    capturePendingJivanlekhCloudMigrationSync();

    const handlers = {
      onSyncNow: vi.fn(),
      onOpenSyncRules: vi.fn(),
      onOpenBackupRules: vi.fn(),
      onConnectProvider: vi.fn(),
      onSyncSingleProvider: vi.fn(),
      onBackupDestination: vi.fn(),
      onOpenRestore: vi.fn(),
      onDisconnectProvider: vi.fn(),
      onDismissBackupFeedback: vi.fn(),
      onDismissBackupWarning: vi.fn(),
      onOpenConflictNote: vi.fn(),
      onImportLegacyCloudSync: vi.fn(async () => ({ status: 'no_remote_file' as const })),
      onDismissLegacyCloudSync: vi.fn(),
    };

    const workspace = makeWorkspace({
      conflicts: [
        {
          id: 'c1',
          noteId: 'n1',
          title: 'Daily Plan',
          conflictCopyId: 'n2',
          detectedAt: '2026-12-19T08:00:00.000Z',
          reason: 'concurrent_edit',
        },
      ],
    });
    const syncRules: SyncRulesConfig = {
      ...DEFAULT_SYNC_RULES,
      activeProvider: 'gdrive',
      syncEncryptionEnabled: true,
    };
    const backupRules: BackupRulesConfig = {
      ...DEFAULT_BACKUP_RULES,
      enabledDestinations: ['gdrive', 'local_device'],
      schedule: '24h',
      dailyTime: '02:00',
    };
    const providers = makeConnectedProviders();

    act(() => {
      root.render(
        <SyncBackupPanel
          workspace={workspace}
          syncRules={syncRules}
          backupRules={backupRules}
          providers={providers}
          runtimeStatus="idle"
          lastGlobalSyncAt={new Date(Date.now() - 2 * 60_000).toISOString()}
          statusNote={null}
          backupFeedback={{
            kind: 'error',
            destinationId: 'gdrive',
            message: 'Backup failed because sign-in expired',
            needsGoogleReconnect: true,
            timestamp: new Date().toISOString(),
          }}
          backupWarning="Backup storage is running low"
          syncingProviderId={null}
          backingUpDestId={null}
          {...handlers}
        />
      );
    });

    const text = container.textContent || '';
    // Core provider labels present
    expect(text).toContain('Google Drive');
    expect(text).toContain('Dropbox');
    expect(text).toContain('WebDAV / Nextcloud');
    expect(text).toContain('Local / Syncthing folder');
    expect(text).toContain('MEGA');
    expect(text).toContain('Coming soon');
    expect(text).toContain('Import notes from your previous Jivanlekh Cloud sync');
    expect(text).toContain('Backup failed because sign-in expired');
    expect(text).toContain('Backup storage is running low');
    expect(text).toContain('Daily Plan');

    // Buttons & handlers still exist (case-insensitive matching for plain words)
    const buttons = Array.from(container.querySelectorAll('button'));
    const findBtn = (pattern: RegExp) =>
      buttons.find((b) =>
        pattern.test((b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim())
      );

    expect(findBtn(/^Sync now$/i)).toBeTruthy();
    expect(findBtn(/^Backup Rules$|^Backup rules$/i)).toBeTruthy();
    expect(findBtn(/^Restore\b/i)).toBeTruthy();
    expect(findBtn(/^Back up now$|^Backup Local$/i)).toBeTruthy();
    expect(findBtn(/^Tap to reconnect$/i)).toBeTruthy();
    expect(findBtn(/^Connect$/i)).toBeTruthy();
    expect(findBtn(/^Open Copy$|^Open copy$/i)).toBeTruthy();
    expect(findBtn(/^Dismiss$/i)).toBeTruthy();
    expect(findBtn(/^Import$/i)).toBeTruthy();

    // Trigger key handlers
    act(() => {
      findBtn(/^Sync now$/i)?.click();
      findBtn(/^Back up now$|^Backup Local$/i)?.click();
      findBtn(/^Restore\b/i)?.click();
      findBtn(/^Open Copy$|^Open copy$/i)?.click();
    });

    expect(handlers.onSyncNow).toHaveBeenCalledTimes(1);
    expect(handlers.onBackupDestination).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenRestore).toHaveBeenCalledTimes(1);
    expect(handlers.onOpenConflictNote).toHaveBeenCalledWith('n2');

    // Open Advanced (collapsed by default) to verify Sync rules / S3 / etc.
    const advBtn = findBtn(/Advanced/i);
    expect(advBtn).toBeTruthy();
    act(() => {
      advBtn?.click();
    });
    expect(container.textContent).toContain('S3 / MinIO');
    const syncRulesBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /^Sync Rules$|^Sync rules$/i.test((b.textContent || '').trim())
    );
    expect(syncRulesBtn).toBeTruthy();
    act(() => {
      syncRulesBtn?.click();
    });
    expect(handlers.onOpenSyncRules).toHaveBeenCalledTimes(1);

    const backupRulesBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /^Backup Rules$|^Backup rules$/i.test((b.textContent || '').trim())
    );
    expect(backupRulesBtn).toBeTruthy();
    act(() => {
      backupRulesBtn?.click();
    });
    expect(handlers.onOpenBackupRules).toHaveBeenCalledTimes(1);

    // Connect Dropbox handler
    const connectBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /^Connect$/i.test((b.textContent || '').trim())
    );
    expect(connectBtn).toBeTruthy();
    act(() => {
      connectBtn?.click();
    });
    expect(handlers.onConnectProvider).toHaveBeenCalled();

    // Overflow menu still exposes Backup, Sync rules, Backup rules, Restore, Disconnect
    const overflowBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === 'Provider options'
    );
    expect(overflowBtn).toBeTruthy();
    act(() => {
      overflowBtn?.click();
    });
    const labels = collectActionLabels(container);
    expect(labels.some((l) => /Sync rules/i.test(l))).toBe(true);
    expect(labels.some((l) => /Backup rules/i.test(l))).toBe(true);
    expect(labels.some((l) => /Restore/i.test(l))).toBe(true);
    expect(labels.some((l) => /Disconnect/i.test(l))).toBe(true);
  });

  it('SettingsView backup_sync exposes all required controls and handlers', () => {
    const workspace = makeWorkspace();
    const onOpenSyncBackupHub = vi.fn();
    const onOpenSyncRules = vi.fn();
    const onOpenBackupRules = vi.fn();
    const onBackupLocalNow = vi.fn();
    const onChangeSubSection = vi.fn();

    act(() => {
      root.render(
        <SettingsView
          workspace={workspace}
          settings={workspace.settings}
          activePalette={ALL_THEME_PALETTES[0]}
          syncRules={DEFAULT_SYNC_RULES}
          backupRules={DEFAULT_BACKUP_RULES}
          providers={createDefaultProviders()}
          onUpdateSettings={vi.fn()}
          onSelectThemePalette={vi.fn()}
          onOpenSyncBackupHub={onOpenSyncBackupHub}
          onOpenSyncRules={onOpenSyncRules}
          onOpenBackupRules={onOpenBackupRules}
          onBackupLocalNow={onBackupLocalNow}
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
          activeSubSection="backup_sync"
          onChangeSubSection={onChangeSubSection}
        />
      );
    });

    const buttons = Array.from(container.querySelectorAll('button'));
    const findBtn = (pattern: RegExp) =>
      buttons.find((b) => pattern.test((b.textContent || '').replace(/\s+/g, ' ').trim()));

    // Expand Advanced if present (post-redesign), safe when absent (pre-redesign)
    const advBtn = findBtn(/^Advanced/i);
    if (advBtn) {
      act(() => {
        advBtn.click();
      });
    }

    const labels = collectActionLabels(container);
    expect(labels.some((l) => /Sync Rules|Sync rules/i.test(l))).toBe(true);
    expect(labels.some((l) => /Backup Rules|Backup rules/i.test(l))).toBe(true);
    expect(labels.some((l) => /Back up now|Backup Now/i.test(l))).toBe(true);
    expect(labels.some((l) => /\bJSON\b/.test(l))).toBe(true);
    expect(labels.some((l) => /ZIP \(\.md\)/.test(l))).toBe(true);
    expect(labels.some((l) => /Markdown/.test(l))).toBe(true);
    expect(labels.some((l) => /Export Encrypted/i.test(l))).toBe(true);
    expect(labels.some((l) => /Import JSON Backup/i.test(l))).toBe(true);
    expect(labels.some((l) => /Import \.md Files/i.test(l))).toBe(true);
    expect(labels.some((l) => /Open Importer/i.test(l))).toBe(true);

    const backupNowBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /^(Back up now|Backup Now)$/i.test((b.textContent || '').trim())
    );
    expect(backupNowBtn).toBeTruthy();
    act(() => {
      backupNowBtn?.click();
    });
    expect(onBackupLocalNow).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain('Self-hosted servers');
    expect(container.textContent).not.toContain('Self-Hosted Servers');
    expect(
      container.querySelector('[data-stitch-override="off"]')
    ).not.toBeNull();
  });

  it('computes green/amber/red status tones accurately from state', async () => {
    const {
      computeSyncStatusTone,
      computeBackupStatusTone,
      formatBackupSummaryLine,
      formatSyncTimePlain,
      isBackupDeviceOnly,
    } = await import('../../components/sync/SyncBackupShared');

    const connected = makeConnectedProviders();
    const disconnected = createDefaultProviders();

    // Sync tones
    expect(
      computeSyncStatusTone({
        syncRules: { ...DEFAULT_SYNC_RULES, activeProvider: 'gdrive' },
        providers: connected,
        runtimeStatus: 'idle',
      })
    ).toBe('green');
    expect(
      computeSyncStatusTone({
        syncRules: { ...DEFAULT_SYNC_RULES, activeProvider: 'none' },
        providers: disconnected,
        runtimeStatus: 'idle',
      })
    ).toBe('amber');
    expect(
      computeSyncStatusTone({
        syncRules: { ...DEFAULT_SYNC_RULES, activeProvider: 'gdrive', syncEncryptionEnabled: true },
        providers: connected,
        runtimeStatus: 'idle',
        syncLocked: true,
      })
    ).toBe('amber');
    expect(
      computeSyncStatusTone({
        syncRules: { ...DEFAULT_SYNC_RULES, activeProvider: 'gdrive' },
        providers: connected,
        runtimeStatus: 'error',
      })
    ).toBe('red');
    expect(
      computeSyncStatusTone({
        syncRules: { ...DEFAULT_SYNC_RULES, activeProvider: 'gdrive' },
        providers: {
          ...connected,
          gdrive: { ...connected.gdrive, lastError: 'Network failure 500' },
        },
        runtimeStatus: 'idle',
      })
    ).toBe('red');

    // Backup tones
    expect(
      computeBackupStatusTone({
        hasAnyBackup: true,
        deviceOnly: false,
      })
    ).toBe('green');
    expect(
      computeBackupStatusTone({
        hasAnyBackup: true,
        deviceOnly: true,
      })
    ).toBe('amber');
    expect(
      computeBackupStatusTone({
        scheduledBackupWaitingForPassword: true,
        hasAnyBackup: true,
        deviceOnly: false,
      })
    ).toBe('amber');
    expect(
      computeBackupStatusTone({
        scheduledBackupGoogleAuthCount: 1,
        hasAnyBackup: true,
        deviceOnly: false,
      })
    ).toBe('amber');
    expect(
      computeBackupStatusTone({
        storageWarning: true,
        hasAnyBackup: true,
        deviceOnly: false,
      })
    ).toBe('amber');
    expect(
      computeBackupStatusTone({
        backupFeedback: {
          kind: 'error',
          destinationId: 'gdrive',
          message: 'Upload failed',
          timestamp: new Date().toISOString(),
        },
        hasAnyBackup: true,
        deviceOnly: false,
      })
    ).toBe('red');
    expect(
      computeBackupStatusTone({
        scheduledBackupFailureKind: 'all',
        scheduledBackupFailureCount: 1,
        hasAnyBackup: true,
        deviceOnly: false,
      })
    ).toBe('red');

    // Plain words helpers
    expect(
      formatBackupSummaryLine({
        ...DEFAULT_BACKUP_RULES,
        schedule: '24h',
        dailyTime: '02:00',
        enabledDestinations: ['gdrive'],
      })
    ).toBe('Every day at 02:00 · keeps the last 5 · to Google Drive');

    const now = Date.now();
    expect(
      formatSyncTimePlain({
        lastSyncedAt: new Date(now - 2 * 60_000).toISOString(),
        runtimeStatus: 'idle',
        isAutoSyncActive: true,
        nowMs: now,
      })
    ).toBe('Synced 2 min ago');

    expect(isBackupDeviceOnly(disconnected, 1)).toBe(true);
    expect(isBackupDeviceOnly(connected, 1)).toBe(false);
  });

  it('merges all attention banners, renders stitch-off, shows Needs sign-in & On this device only chip', () => {
    const onOpenBackupRules = vi.fn();
    const onOpenSyncRules = vi.fn();
    const onReconnectGoogleForBackup = vi.fn();
    const onDismissScheduledBackupFailure = vi.fn();
    const onDismissBackupWarning = vi.fn();

    const baseProviders = createDefaultProviders();
    const providers: Record<ConcreteProviderId, ProviderConnectionState> = {
      ...baseProviders,
      gdrive: {
        ...baseProviders.gdrive,
        connected: true,
        accountLabel: 'me@example.com',
        lastError: 'Token expired (401) — reconnect',
        lastSyncedAt: null,
        lastBackupAt: null,
      },
    };

    localStorage.setItem(
      'jivanlekh_sync_rules_v1',
      JSON.stringify({
        activeProvider: 'jivanlekh_cloud',
        autoSyncOnEdit: true,
        intervalMinutes: 15,
        network: 'any',
      })
    );
    localStorage.setItem(
      'jivanlekh_providers_v1',
      JSON.stringify({
        jivanlekh_cloud: {
          id: 'jivanlekh_cloud',
          connected: true,
          accountLabel: 'user@gmail.com',
          lastSyncedAt: null,
          lastBackupAt: null,
        },
      })
    );
    capturePendingJivanlekhCloudMigrationSync();
    localStorage.setItem(
      'jivanlekh_snapshots_v1_local_device',
      JSON.stringify([
        {
          id: 'snap_1',
          destinationId: 'local_device',
          filename: 'local-1.json',
          createdAt: new Date().toISOString(),
          sizeBytes: 1200,
          encrypted: false,
        },
      ])
    );

    act(() => {
      root.render(
        <SyncBackupPanel
          workspace={makeWorkspace()}
          syncRules={{
            ...DEFAULT_SYNC_RULES,
            activeProvider: 'gdrive',
            syncEncryptionEnabled: true,
          }}
          backupRules={{
            ...DEFAULT_BACKUP_RULES,
            schedule: '24h',
            dailyTime: '02:00',
            enabledDestinations: ['gdrive'],
          }}
          providers={providers}
          runtimeStatus="idle"
          lastGlobalSyncAt={null}
          statusNote={null}
          syncLocked={true}
          scheduledBackupWaitingForPassword={true}
          scheduledBackupGoogleAuthDests={['gdrive']}
          onReconnectGoogleForBackup={onReconnectGoogleForBackup}
          scheduledBackupFailureBanner={{
            kind: 'failed',
            retryDelayMinutes: 15,
            failures: [{ id: 'gdrive', name: 'Google Drive', reason: '401 expired' }],
          }}
          onDismissScheduledBackupFailure={onDismissScheduledBackupFailure}
          backupWarning="Storage is nearly full"
          onDismissBackupWarning={onDismissBackupWarning}
          syncingProviderId={null}
          backingUpDestId={null}
          onSyncNow={vi.fn()}
          onOpenSyncRules={onOpenSyncRules}
          onOpenBackupRules={onOpenBackupRules}
          onConnectProvider={vi.fn()}
          onSyncSingleProvider={vi.fn()}
          onBackupDestination={vi.fn()}
          onOpenRestore={vi.fn()}
          onDisconnectProvider={vi.fn()}
          onOpenDiagnostics={vi.fn()}
        />
      );
    });

    expect(container.querySelector('[data-stitch-override="off"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="device-only-chip"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="status-line-sync"]')?.getAttribute('data-status-tone')).toBe('amber');
    expect(container.querySelector('[data-testid="status-line-backup"]')?.getAttribute('data-status-tone')).toBe('red');
    expect(container.querySelector('[data-testid="provider-status-gdrive"]')?.textContent).toContain('Needs sign-in');

    const attention = container.querySelector('[data-testid="sync-needs-attention"]');
    expect(attention).not.toBeNull();
    expect(attention?.querySelector('[data-attention-id="sync-locked"]')).not.toBeNull();
    expect(attention?.querySelector('[data-attention-id="backup-password-waiting"]')).not.toBeNull();
    expect(attention?.querySelector('[data-attention-id="google-signin-needed"]')).not.toBeNull();
    expect(attention?.querySelector('[data-attention-id="scheduled-backup-failed"]')).not.toBeNull();
    expect(attention?.querySelector('[data-attention-id="storage-warning"]')).not.toBeNull();
    expect(attention?.querySelector('[data-testid="legacy-cloud-import-card"]')).not.toBeNull();

    // Verify actions fire correct callbacks
    const unlockBtn = attention?.querySelector('[data-attention-id="sync-locked"] button') as HTMLButtonElement | null;
    const passBtn = attention?.querySelector('[data-attention-id="backup-password-waiting"] button') as HTMLButtonElement | null;
    const googleBtn = attention?.querySelector('[data-attention-id="google-signin-needed"] button') as HTMLButtonElement | null;
    const failDismissBtn = attention?.querySelector('[data-attention-id="scheduled-backup-failed"] button') as HTMLButtonElement | null;
    const warnDismissBtn = attention?.querySelector('[data-attention-id="storage-warning"] button') as HTMLButtonElement | null;

    act(() => {
      unlockBtn?.click();
      passBtn?.click();
      googleBtn?.click();
      failDismissBtn?.click();
      warnDismissBtn?.click();
    });

    expect(onOpenSyncRules).toHaveBeenCalledTimes(1);
    expect(onOpenBackupRules).toHaveBeenCalledTimes(1);
    expect(onReconnectGoogleForBackup).toHaveBeenCalledTimes(1);
    expect(onDismissScheduledBackupFailure).toHaveBeenCalledTimes(1);
    expect(onDismissBackupWarning).toHaveBeenCalledTimes(1);
  });
});
