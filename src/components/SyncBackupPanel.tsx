import React, { useEffect, useState } from 'react';
import { KeyRound, Loader2, RefreshCw } from 'lucide-react';
import { PageHeader } from './ui/PageHeader';
import type {
  BackupDestinationId,
  BackupFeedbackState,
  BackupRulesConfig,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  ProviderConnectionState,
  SyncRulesConfig,
  SyncRuntimeStatus,
} from '../types/jivanlekh';
import {
  getProviderName,
  listBackupSnapshotsForDestination,
} from '../lib/providerCatalog';
import {
  dismissLegacyCloudMigration,
  shouldShowLegacyCloudImportCard,
  type LegacyCloudMigrationResult,
} from '../lib/legacyCloudMigration';
import {
  SyncBackupAdvancedSection,
  SyncBackupAttentionList,
  SyncBackupExtraCopiesSection,
  SyncBackupProvidersSection,
  SyncBackupStatusCard,
  SyncBackupSummaryCard,
  computeBackupStatusTone,
  computeSyncStatusTone,
  formatNextScheduledBackup,
  formatSyncTimePlain,
  getLastBackupInfo,
  isBackupDeviceOnly,
  type AttentionBannerItem,
} from './sync/SyncBackupShared';

export interface ScheduledBackupFailureBannerState {
  kind: 'partial' | 'failed';
  retryDelayMinutes: number | null;
  failures: Array<{ id?: string; name: string; reason: string }>;
}

interface Props {
  workspace: JivanlekhWorkspaceData;
  syncRules: SyncRulesConfig;
  backupRules: BackupRulesConfig;
  providers: Record<ConcreteProviderId, ProviderConnectionState>;
  runtimeStatus: SyncRuntimeStatus;
  lastGlobalSyncAt: string | null;
  statusNote: string | null;
  backupFeedback?: BackupFeedbackState | null;
  onDismissBackupFeedback?: () => void;
  backupWarning?: string | null;
  onDismissBackupWarning?: () => void;
  syncLocked?: boolean;
  scheduledBackupWaitingForPassword?: boolean;
  scheduledBackupGoogleAuthDests?: BackupDestinationId[];
  reconnectingGoogleForBackup?: boolean;
  onReconnectGoogleForBackup?: () => void;
  scheduledBackupFailureBanner?: ScheduledBackupFailureBannerState | null;
  onDismissScheduledBackupFailure?: () => void;
  onOpenDiagnostics?: () => void;
  syncingProviderId: ConcreteProviderId | null;
  backingUpDestId: BackupDestinationId | null;
  onSyncNow: () => void;
  onOpenSyncRules: () => void;
  onOpenBackupRules: () => void;
  onConnectProvider: (id: ConcreteProviderId) => void;
  onSyncSingleProvider: (id: ConcreteProviderId) => void;
  onBackupDestination: (destId: BackupDestinationId) => void;
  onOpenRestore: (destId: BackupDestinationId) => void;
  onDisconnectProvider: (id: ConcreteProviderId) => void;
  onOpenConflictNote?: (noteId: string) => void;
  onImportLegacyCloudSync?: (
    passphrase?: string
  ) => Promise<LegacyCloudMigrationResult>;
  onDismissLegacyCloudSync?: () => void;
  onBack?: () => void;
  headerSlotEl?: HTMLElement | null;
}

export function SyncBackupPanel({
  workspace,
  syncRules,
  backupRules,
  providers,
  runtimeStatus,
  lastGlobalSyncAt,
  statusNote,
  backupFeedback,
  onDismissBackupFeedback,
  backupWarning,
  onDismissBackupWarning,
  syncLocked = false,
  scheduledBackupWaitingForPassword = false,
  scheduledBackupGoogleAuthDests = [],
  reconnectingGoogleForBackup = false,
  onReconnectGoogleForBackup,
  scheduledBackupFailureBanner,
  onDismissScheduledBackupFailure,
  onOpenDiagnostics,
  syncingProviderId,
  backingUpDestId,
  onSyncNow,
  onOpenSyncRules,
  onOpenBackupRules,
  onConnectProvider,
  onSyncSingleProvider,
  onBackupDestination,
  onOpenRestore,
  onDisconnectProvider,
  onOpenConflictNote,
  onImportLegacyCloudSync,
  onDismissLegacyCloudSync,
  headerSlotEl = null,
}: Props) {
  const [showLegacyImportCard, setShowLegacyImportCard] = useState(() =>
    shouldShowLegacyCloudImportCard()
  );
  const [legacyImportPhase, setLegacyImportPhase] = useState<
    'idle' | 'needs_passphrase' | 'unreadable' | 'error'
  >('idle');
  const [legacyImportBusy, setLegacyImportBusy] = useState(false);
  const [legacyPassphrase, setLegacyPassphrase] = useState('');
  const [legacyErrorMessage, setLegacyErrorMessage] = useState<string | null>(
    null
  );

  useEffect(() => {
    setShowLegacyImportCard(shouldShowLegacyCloudImportCard());
  }, [providers.gdrive?.connected, workspace.notes.length, statusNote]);

  const handleLegacyImportClick = async (passphraseArg?: string) => {
    if (!onImportLegacyCloudSync || legacyImportBusy) return;
    setLegacyImportBusy(true);
    setLegacyErrorMessage(null);
    const trimmed = (passphraseArg ?? '').trim();
    try {
      const res = await onImportLegacyCloudSync(trimmed || undefined);
      setLegacyPassphrase('');
      if (
        res.status === 'merged' ||
        res.status === 'no_remote_file' ||
        res.status === 'migrated_config_only' ||
        res.status === 'already_migrated' ||
        res.status === 'dismissed' ||
        res.status === 'not_needed'
      ) {
        setShowLegacyImportCard(false);
        setLegacyImportPhase('idle');
      } else if (res.status === 'needs_passphrase') {
        setLegacyImportPhase('needs_passphrase');
      } else if (res.status === 'unreadable_remote') {
        setLegacyImportPhase('unreadable');
        setLegacyErrorMessage("Couldn't read the old file");
      } else if (res.status === 'pull_failed') {
        setLegacyImportPhase('error');
        setLegacyErrorMessage(
          res.notice || 'Could not import your previous JivanLekh Cloud sync.'
        );
      }
    } finally {
      setLegacyImportBusy(false);
    }
  };

  const handleDismissLegacyCard = () => {
    setLegacyPassphrase('');
    setLegacyErrorMessage(null);
    if (onDismissLegacyCloudSync) {
      onDismissLegacyCloudSync();
    } else {
      dismissLegacyCloudMigration();
    }
    setShowLegacyImportCard(false);
  };

  const activeName =
    syncRules.activeProvider === 'none'
      ? 'Off (Manual)'
      : getProviderName(syncRules.activeProvider);

  const isAutoSyncActive =
    syncRules.activeProvider !== 'none' &&
    Boolean(providers[syncRules.activeProvider]?.connected);

  const localSnapshots = listBackupSnapshotsForDestination('local_device');
  const lastBackup = getLastBackupInfo(backupRules, providers, localSnapshots);
  const deviceOnly = isBackupDeviceOnly(providers, localSnapshots.length);

  const syncTone = computeSyncStatusTone({
    syncRules,
    providers,
    runtimeStatus,
    syncLocked,
  });

  const backupTone = computeBackupStatusTone({
    backupFeedback,
    backupWarning,
    scheduledBackupWaitingForPassword,
    scheduledBackupGoogleAuthCount: scheduledBackupGoogleAuthDests.length,
    scheduledBackupFailureKind: scheduledBackupFailureBanner?.kind ?? null,
    scheduledBackupFailureCount: scheduledBackupFailureBanner?.failures.length ?? 0,
    hasAnyBackup: Boolean(lastBackup.atIso),
    deviceOnly,
  });

  const syncStatusText = formatSyncTimePlain({
    lastSyncedAt: lastGlobalSyncAt,
    runtimeStatus,
    isAutoSyncActive,
    syncLocked,
    statusNote,
  });

  // Merge all active attention banners into one unified list
  const attentionItems: AttentionBannerItem[] = [];

  if (syncLocked && Boolean(syncRules.syncEncryptionEnabled)) {
    attentionItems.push({
      id: 'sync-locked',
      tone: 'amber',
      message: 'Sync is locked. Enter your sync passphrase.',
      actionLabel: 'Unlock',
      onAction: onOpenSyncRules,
    });
  }

  if (scheduledBackupWaitingForPassword) {
    attentionItems.push({
      id: 'backup-password-waiting',
      tone: 'amber',
      message: 'Backup is waiting. Enter your backup password.',
      actionLabel: 'Enter password',
      onAction: onOpenBackupRules,
    });
  }

  if (scheduledBackupGoogleAuthDests.length > 0) {
    attentionItems.push({
      id: 'google-signin-needed',
      tone: 'amber',
      message: 'Scheduled backup needs Google sign-in.',
      actionLabel: reconnectingGoogleForBackup ? 'Signing in…' : 'Sign in & back up',
      actionDisabled: reconnectingGoogleForBackup,
      onAction: onReconnectGoogleForBackup ?? (() => onConnectProvider('gdrive')),
    });
  }

  if (scheduledBackupFailureBanner && scheduledBackupFailureBanner.failures.length > 0) {
    const summary = scheduledBackupFailureBanner.failures
      .map((f) => `${f.name}: ${f.reason}`)
      .join(' · ');
    attentionItems.push({
      id: 'scheduled-backup-failed',
      tone: scheduledBackupFailureBanner.kind === 'partial' ? 'amber' : 'red',
      message:
        scheduledBackupFailureBanner.kind === 'partial'
          ? `Some backups failed: ${summary}`
          : scheduledBackupFailureBanner.retryDelayMinutes != null
            ? `Backup failed (retrying in ${scheduledBackupFailureBanner.retryDelayMinutes} min): ${summary}`
            : `Backup failed: ${summary}`,
      onDismiss: onDismissScheduledBackupFailure,
    });
  }

  if (backupFeedback && backupFeedback.kind !== 'success') {
    attentionItems.push({
      id: 'backup-feedback',
      tone: backupFeedback.kind === 'warning' ? 'amber' : 'red',
      message: backupFeedback.message,
      actionLabel:
        backupFeedback.needsGoogleReconnect &&
        backupFeedback.destinationId !== 'local_device'
          ? 'Tap to reconnect'
          : undefined,
      onAction:
        backupFeedback.needsGoogleReconnect &&
        backupFeedback.destinationId !== 'local_device'
          ? () => onConnectProvider(backupFeedback.destinationId as ConcreteProviderId)
          : undefined,
      onDismiss: onDismissBackupFeedback,
    });
  }

  if (backupWarning) {
    attentionItems.push({
      id: 'storage-warning',
      tone: 'amber',
      message: backupWarning,
      onDismiss: onDismissBackupWarning,
    });
  }

  const legacyImportCardNode = showLegacyImportCard ? (
    <div
      data-testid="legacy-cloud-import-card"
      className="p-3.5 sm:p-4 rounded-2xl border jl-panel-card space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-[13.5px] font-bold text-[var(--jl-heading)]">
            Import notes from your previous JivanLekh Cloud sync
          </p>
          {legacyImportPhase === 'unreadable' && (
            <p
              style={{ color: 'var(--jl-danger)' }}
              className="text-xs font-semibold mt-0.5"
            >
              Couldn't read the old file
            </p>
          )}
          {legacyImportPhase === 'error' && legacyErrorMessage && (
            <p
              style={{ color: 'var(--jl-danger)' }}
              className="text-xs mt-0.5"
            >
              {legacyErrorMessage}
            </p>
          )}
        </div>

        {legacyImportPhase !== 'needs_passphrase' &&
          legacyImportPhase !== 'unreadable' && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={legacyImportBusy || !onImportLegacyCloudSync}
                onClick={() => void handleLegacyImportClick()}
                className="min-h-[44px] px-4 rounded-xl jl-primary-btn text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
              >
                {legacyImportBusy && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                Import
              </button>
              <button
                type="button"
                disabled={legacyImportBusy}
                onClick={handleDismissLegacyCard}
                className="min-h-[44px] px-3.5 rounded-xl border border-[var(--jl-outline-variant)] jl-panel-bg text-xs font-bold text-[var(--jl-heading)] whitespace-nowrap disabled:opacity-60"
              >
                Dismiss
              </button>
            </div>
          )}

        {legacyImportPhase === 'unreadable' && (
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              disabled={legacyImportBusy}
              onClick={() => {
                setLegacyPassphrase('');
                setLegacyErrorMessage(null);
                setLegacyImportPhase('needs_passphrase');
              }}
              className="min-h-[44px] px-3.5 rounded-xl jl-primary-btn text-xs font-bold whitespace-nowrap disabled:opacity-60"
            >
              Try another passphrase
            </button>
            <button
              type="button"
              disabled={legacyImportBusy}
              onClick={handleDismissLegacyCard}
              className="min-h-[44px] px-3.5 rounded-xl border border-[var(--jl-outline-variant)] jl-panel-bg text-xs font-bold text-[var(--jl-heading)] whitespace-nowrap disabled:opacity-60"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {legacyImportPhase === 'needs_passphrase' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleLegacyImportClick(legacyPassphrase);
          }}
          className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1"
        >
          <div className="relative flex-1 min-w-0">
            <KeyRound className="w-3.5 h-3.5 text-[var(--jl-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="password"
              value={legacyPassphrase}
              onChange={(e) => setLegacyPassphrase(e.target.value)}
              placeholder="Enter sync passphrase for old file"
              autoComplete="new-password"
              className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-[var(--jl-outline-variant)] jl-panel-bg text-xs text-[var(--jl-on-surface)]"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={legacyImportBusy || !legacyPassphrase.trim()}
              className="min-h-[44px] px-4 rounded-xl jl-primary-btn text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              {legacyImportBusy && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              )}
              Import
            </button>
            <button
              type="button"
              disabled={legacyImportBusy}
              onClick={handleDismissLegacyCard}
              className="min-h-[44px] px-3.5 rounded-xl border border-[var(--jl-outline-variant)] jl-panel-bg text-xs font-bold text-[var(--jl-heading)] whitespace-nowrap disabled:opacity-60"
            >
              Dismiss
            </button>
          </div>
        </form>
      )}
    </div>
  ) : null;

  const headerNode = (
    <PageHeader
      compactSingleRow
      portalTarget={headerSlotEl}
      title="Sync & Backup"
      primaryActionDisplay="responsive-pill"
      primaryAction={
        isAutoSyncActive
          ? {
              label: runtimeStatus === 'syncing' ? 'Syncing…' : 'Sync Now',
              icon: (
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    runtimeStatus === 'syncing' ? 'animate-spin motion-reduce:animate-none' : ''
                  }`}
                />
              ),
              disabled: runtimeStatus === 'syncing',
              onClick: onSyncNow,
            }
          : undefined
      }
      menuAriaLabel="Sync and backup options"
      menuSections={[
        {
          id: 'sync_backup_actions',
          label: 'Actions',
          items: [
            {
              id: 'sync_rules',
              label: 'Sync Rules',
              onSelect: onOpenSyncRules,
            },
            {
              id: 'backup_rules',
              label: 'Backup Rules',
              onSelect: onOpenBackupRules,
            },
            {
              id: 'backup_local',
              label: 'Back up to Device',
              onSelect: () => onBackupDestination('local_device'),
            },
          ],
        },
      ]}
    />
  );

  return (
    <div
      data-stitch-override="off"
      className="flex-1 flex flex-col overflow-y-auto jl-panel-bg"
    >
      {headerSlotEl ? (
        headerNode
      ) : (
        <div className="px-2.5 h-12 flex items-center border-b border-[var(--jl-outline-variant)] shrink-0 sticky top-0 z-30 jl-panel-bg">
          {headerNode}
        </div>
      )}
      <div className="max-w-3xl w-full mx-auto">
        <div className="p-3.5 sm:p-6 space-y-5">
        {/* (1) Status card */}
        <SyncBackupStatusCard
          syncProviderName={activeName}
          syncStatusText={syncStatusText}
          syncEncrypted={Boolean(syncRules.syncEncryptionEnabled)}
          syncTone={syncTone}
          isSyncing={runtimeStatus === 'syncing'}
          canSyncNow={isAutoSyncActive}
          onSyncNow={onSyncNow}
          backupLastText={lastBackup.timeText}
          backupLastPlace={lastBackup.place}
          backupNextText={formatNextScheduledBackup(backupRules)}
          backupTone={backupTone}
          isBackingUp={backingUpDestId === 'local_device'}
          onBackupNow={() => onBackupDestination('local_device')}
        />

        {/* (2) Needs attention list */}
        <SyncBackupAttentionList
          items={attentionItems}
          legacyCard={legacyImportCardNode}
          backupSuccessMessage={
            backupFeedback?.kind === 'success' ? backupFeedback.message : null
          }
          onDismissBackupSuccess={onDismissBackupFeedback}
          conflicts={workspace.conflicts}
          onOpenConflictNote={onOpenConflictNote}
        />

        {/* (3) Providers (single unified list) */}
        <SyncBackupProvidersSection
          syncRules={syncRules}
          providers={providers}
          syncingProviderId={syncingProviderId}
          backingUpDestId={backingUpDestId}
          onConnect={onConnectProvider}
          onSyncProvider={onSyncSingleProvider}
          onBackupProvider={(id) => onBackupDestination(id)}
          onOpenSyncRules={onOpenSyncRules}
          onOpenBackupRules={onOpenBackupRules}
          onOpenRestore={(id) => onOpenRestore(id)}
          onDisconnect={onDisconnectProvider}
        />

        {/* (4) Extra backup copies */}
        <SyncBackupExtraCopiesSection
          providers={providers}
          onConnect={onConnectProvider}
          onSyncProvider={onSyncSingleProvider}
          onBackupProvider={(id) => onBackupDestination(id)}
          onOpenSyncRules={onOpenSyncRules}
          onOpenBackupRules={onOpenBackupRules}
          onOpenRestore={(id) => onOpenRestore(id)}
          onDisconnect={onDisconnectProvider}
        />

        {/* (5) Backups summary */}
        <SyncBackupSummaryCard
          backupRules={backupRules}
          localSnapshotCount={localSnapshots.length}
          deviceOnly={deviceOnly}
          isBackingUpLocal={backingUpDestId === 'local_device'}
          onBackupLocalNow={() => onBackupDestination('local_device')}
          onOpenRestore={() => onOpenRestore('local_device')}
          onOpenBackupRules={onOpenBackupRules}
        />

        {/* (6) Advanced (collapsed) */}
        <SyncBackupAdvancedSection
          syncEncrypted={Boolean(syncRules.syncEncryptionEnabled)}
          backupEncrypted={Boolean(backupRules.encryptionEnabled)}
          onOpenSyncRules={onOpenSyncRules}
          onOpenBackupRules={onOpenBackupRules}
          onOpenDiagnostics={onOpenDiagnostics}
        />
        </div>
      </div>
    </div>
  );
}
