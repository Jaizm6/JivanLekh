import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FolderArchive,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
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
  hasConnectedPrimaryProvider,
  listBackupSnapshotsForDestination,
  PROVIDER_CATALOG,
} from '../lib/providerCatalog';
import {
  dismissLegacyCloudMigration,
  shouldShowLegacyCloudImportCard,
  type LegacyCloudMigrationResult,
} from '../lib/legacyCloudMigration';
import { SyncProviderRow } from './SyncProviderRow';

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
}

function formatSyncAgo(iso: string | null): string {
  if (!iso) return 'Ready for silent merge';
  const diff = Date.now() - Date.parse(iso);
  if (diff < 60_000) return 'Synced just now · Silent merge';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `Synced ${mins}m ago · Silent merge`;
  const hrs = Math.floor(mins / 60);
  return `Synced ${hrs}h ago · Silent merge`;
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
  onBack,
}: Props) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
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
          res.notice || 'Could not import your previous Jivanlekh Cloud sync.'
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

  const primaryProviders = PROVIDER_CATALOG.filter((p) => !p.advanced);
  const advancedProviders = PROVIDER_CATALOG.filter((p) => p.advanced);

  const activeName =
    syncRules.activeProvider === 'none'
      ? 'Off (Manual)'
      : getProviderName(syncRules.activeProvider);

  const isAutoSyncActive =
    syncRules.activeProvider !== 'none' &&
    Boolean(providers[syncRules.activeProvider]?.connected);

  const localSnapshots = listBackupSnapshotsForDestination('local_device');
  const hasConnectedPrimary = hasConnectedPrimaryProvider(providers);

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-3.5 sm:p-6">
      <div className="max-w-3xl mx-auto space-y-5">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Silent item-level LWW auto-sync with one active drive, plus multi-destination rotating backups.
        </p>

        {backupFeedback && (
          <div
            role={backupFeedback.kind === 'error' ? 'alert' : 'status'}
            className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs ${
              backupFeedback.kind === 'success'
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                : backupFeedback.kind === 'warning'
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                  : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              {backupFeedback.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    backupFeedback.kind === 'warning'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                />
              )}
              <span className="font-medium break-words">
                {backupFeedback.message}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
              {backupFeedback.needsGoogleReconnect &&
                backupFeedback.destinationId !== 'local_device' && (
                  <button
                    type="button"
                    onClick={() =>
                      onConnectProvider(
                        backupFeedback.destinationId as ConcreteProviderId
                      )
                    }
                    className="h-7 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Tap to reconnect
                  </button>
                )}
              {onDismissBackupFeedback && (
                <button
                  type="button"
                  onClick={onDismissBackupFeedback}
                  className="text-xs font-semibold underline shrink-0"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        )}

        {backupWarning && (
          <div
            role="alert"
            className="p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 flex items-start justify-between gap-2.5 text-xs"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span className="break-words">{backupWarning}</span>
            </div>
            {onDismissBackupWarning && (
              <button
                type="button"
                onClick={onDismissBackupWarning}
                className="text-xs font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {showLegacyImportCard && (
          <div
            data-testid="legacy-cloud-import-card"
            className="p-3.5 sm:p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 shadow-2xs space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Import notes from your previous Jivanlekh Cloud sync
                </p>
                {legacyImportPhase === 'unreadable' && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium mt-0.5">
                    Couldn't read the old file
                  </p>
                )}
                {legacyImportPhase === 'error' && legacyErrorMessage && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 mt-0.5">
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
                      className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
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
                      className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap disabled:opacity-60"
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
                    className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                  >
                    Try another passphrase
                  </button>
                  <button
                    type="button"
                    disabled={legacyImportBusy}
                    onClick={handleDismissLegacyCard}
                    className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap disabled:opacity-60"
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
                  <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    value={legacyPassphrase}
                    onChange={(e) => setLegacyPassphrase(e.target.value)}
                    placeholder="Enter sync passphrase for old file"
                    autoComplete="new-password"
                    className="w-full h-8.5 pl-8.5 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    disabled={legacyImportBusy || !legacyPassphrase.trim()}
                    className="h-8.5 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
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
                    className="h-8.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap disabled:opacity-60"
                  >
                    Dismiss
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* TOP AUTO-SYNC & RULES CARD (360px Mobile-First Safe Layout) */}
        <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            {/* Top line: Status left + [Sync now] on mobile right */}
            <div className="flex items-center justify-between gap-2.5 min-w-0 flex-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    runtimeStatus === 'error'
                      ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                      : isAutoSyncActive
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {runtimeStatus === 'syncing' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    Auto-sync · {activeName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {statusNote ||
                      (runtimeStatus === 'syncing'
                        ? 'Merging changes silently…'
                        : isAutoSyncActive
                          ? formatSyncAgo(lastGlobalSyncAt)
                          : 'Pick an active drive in Sync Rules')}
                  </p>
                </div>
              </div>

              {/* Mobile-only top-right Sync Now button */}
              <button
                type="button"
                onClick={onSyncNow}
                disabled={runtimeStatus === 'syncing' || !isAutoSyncActive}
                className="sm:hidden h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {runtimeStatus === 'syncing' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                Sync now
              </button>
            </div>

            {/* Rules buttons: aligned at pl-10 on mobile (<640px), inline with Sync now on sm+ */}
            <div className="pl-10 sm:pl-0 flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenSyncRules}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3 h-3" />
                Sync Rules
              </button>

              <button
                type="button"
                onClick={onOpenBackupRules}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ShieldCheck className="w-3 h-3" />
                Backup Rules
              </button>

              <button
                type="button"
                onClick={onSyncNow}
                disabled={runtimeStatus === 'syncing' || !isAutoSyncActive}
                className="hidden sm:inline-flex h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                {runtimeStatus === 'syncing' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                Sync now
              </button>
            </div>
          </div>
        </div>

        {/* LOCAL DEVICE ROTATING BACKUP SUMMARY CARD */}
        <div className="p-3.5 sm:px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
              <FolderArchive className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Local Device Backups
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  · {localSnapshots.length} / 5 snapshots
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
                {backupRules.localFolderPath}
              </p>
              {localSnapshots[0] && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 break-words tabular-nums">
                  Last backup:{' '}
                  {new Date(localSnapshots[0].createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })}{' '}
                  ·{' '}
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    {localSnapshots[0].filename}
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="pl-12 sm:pl-0 flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={backingUpDestId === 'local_device'}
              onClick={() => onBackupDestination('local_device')}
              className="h-7.5 px-3 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-slate-200 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              {backingUpDestId === 'local_device' ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <ShieldCheck className="w-3 h-3" />
              )}
              Backup Local
            </button>
            <button
              type="button"
              onClick={() => onOpenRestore('local_device')}
              className="h-7.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap tabular-nums"
            >
              Restore ({localSnapshots.length})
            </button>
          </div>
        </div>

        {/* UNIFIED PROVIDER LIST */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Sync & Backup Providers
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {Object.values(providers).filter((p) => p.connected).length} connected
            </span>
          </div>

          <div className="space-y-2.5">
            {primaryProviders.map((meta) => (
              <SyncProviderRow
                key={meta.id}
                meta={meta}
                state={providers[meta.id]}
                isActiveAutoSync={syncRules.activeProvider === meta.id}
                isSyncingProvider={syncingProviderId === meta.id}
                isBackingUpProvider={backingUpDestId === meta.id}
                hasConnectedPrimary={hasConnectedPrimary}
                onConnect={onConnectProvider}
                onSyncProvider={onSyncSingleProvider}
                onBackupProvider={(id) => onBackupDestination(id)}
                onOpenSyncRules={onOpenSyncRules}
                onOpenBackupRules={onOpenBackupRules}
                onOpenRestore={(id) => onOpenRestore(id)}
                onDisconnect={onDisconnectProvider}
              />
            ))}
          </div>

          {/* Collapsible Advanced (S3 / MinIO) */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setAdvancedOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 py-1"
            >
              {advancedOpen ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              Advanced (S3 / MinIO)
            </button>

            {advancedOpen && (
              <div className="mt-2 space-y-2.5">
                {advancedProviders.map((meta) => (
                  <SyncProviderRow
                    key={meta.id}
                    meta={meta}
                    state={providers[meta.id]}
                    isActiveAutoSync={syncRules.activeProvider === meta.id}
                    isSyncingProvider={syncingProviderId === meta.id}
                    isBackingUpProvider={backingUpDestId === meta.id}
                    hasConnectedPrimary={hasConnectedPrimary}
                    onConnect={onConnectProvider}
                    onSyncProvider={onSyncSingleProvider}
                    onBackupProvider={(id) => onBackupDestination(id)}
                    onOpenSyncRules={onOpenSyncRules}
                    onOpenBackupRules={onOpenBackupRules}
                    onOpenRestore={(id) => onOpenRestore(id)}
                    onDisconnect={onDisconnectProvider}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Non-blocking silent conflict copy log (only if concurrent divergent edits occurred) */}
        {workspace.conflicts.length > 0 && (
          <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 space-y-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Preserved Concurrent Edits ({workspace.conflicts.length})
              </p>
            </div>
            <div className="space-y-1">
              {workspace.conflicts.slice(0, 5).map((conf) => (
                <div
                  key={conf.id}
                  className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300"
                >
                  <span className="truncate">
                    [Conflict Copy] {conf.title} ·{' '}
                    {new Date(conf.detectedAt).toLocaleString()}
                  </span>
                  {onOpenConflictNote && (
                    <button
                      type="button"
                      onClick={() => onOpenConflictNote(conf.conflictCopyId)}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
                    >
                      Open Copy
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
