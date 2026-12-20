import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FolderArchive,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Stethoscope,
} from 'lucide-react';
import type {
  BackupDestinationId,
  BackupFeedbackState,
  BackupRulesConfig,
  BackupSnapshotRecord,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  ProviderConnectionState,
  SyncRulesConfig,
  SyncRuntimeStatus,
} from '../../types/jivanlekh';
import {
  MAX_ROTATING_SNAPSHOTS,
  getProviderName,
  hasConnectedPrimaryProvider,
  PROVIDER_CATALOG,
  type ProviderMeta,
} from '../../lib/providerCatalog';
import { SyncProviderRow } from '../SyncProviderRow';

export type StatusTone = 'green' | 'amber' | 'red';

export interface AttentionBannerItem {
  id: string;
  tone: 'amber' | 'red';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
  onDismiss?: () => void;
}

export function isProviderNeedsSignIn(state: ProviderConnectionState): boolean {
  return Boolean(
    state.connected &&
      state.lastError &&
      /expired|reconnect|401|re-authorize|sign[- ]?in|auth/i.test(state.lastError)
  );
}

export function getProviderStatusChip(
  meta: ProviderMeta,
  state: ProviderConnectionState
): { label: 'Connected' | 'Not connected' | 'Needs sign-in' | 'Coming soon'; tone: StatusTone | 'neutral' } {
  if (meta.comingSoon || meta.secondaryBackupOnly) {
    return { label: 'Coming soon', tone: 'neutral' };
  }
  if (!state.connected) {
    return { label: 'Not connected', tone: 'neutral' };
  }
  if (isProviderNeedsSignIn(state)) {
    return { label: 'Needs sign-in', tone: 'amber' };
  }
  return { label: 'Connected', tone: 'green' };
}

export function getProviderRoleChip(
  meta: ProviderMeta,
  isActiveAutoSync: boolean
): string {
  if (meta.comingSoon || meta.secondaryBackupOnly) return 'Extra backup copy';
  if (isActiveAutoSync) return 'Auto-sync + Backup';
  return 'Sync + Backup';
}

export function formatSyncTimePlain(params: {
  lastSyncedAt: string | null;
  runtimeStatus: SyncRuntimeStatus;
  isAutoSyncActive: boolean;
  syncLocked?: boolean;
  statusNote?: string | null;
  nowMs?: number;
}): string {
  const {
    lastSyncedAt,
    runtimeStatus,
    isAutoSyncActive,
    syncLocked,
    statusNote,
    nowMs = Date.now(),
  } = params;
  if (syncLocked) return 'Locked · enter passphrase to sync';
  if (runtimeStatus === 'syncing') return 'Syncing now…';
  if (statusNote) return statusNote;
  if (!isAutoSyncActive) return 'Off (manual)';
  if (!lastSyncedAt) return 'Ready to sync';
  const parsed = Date.parse(lastSyncedAt);
  if (Number.isNaN(parsed)) return 'Ready to sync';
  const diff = Math.max(0, nowMs - parsed);
  if (diff < 60_000) return 'Synced just now';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `Synced ${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Synced ${hrs} hr ago`;
  const days = Math.floor(hrs / 24);
  return `Synced ${days} d ago`;
}

export function computeSyncStatusTone(params: {
  syncRules: SyncRulesConfig;
  providers: Record<ConcreteProviderId, ProviderConnectionState>;
  runtimeStatus: SyncRuntimeStatus;
  syncLocked?: boolean;
}): StatusTone {
  const { syncRules, providers, runtimeStatus, syncLocked } = params;
  const activeId = syncRules.activeProvider;
  const activeState = activeId === 'none' ? null : providers[activeId];

  if (runtimeStatus === 'error') return 'red';
  if (activeState?.connected && activeState.lastError && !isProviderNeedsSignIn(activeState)) {
    return 'red';
  }
  if (syncLocked) return 'amber';
  if (activeId === 'none') return 'amber';
  if (!activeState?.connected) return 'amber';
  if (isProviderNeedsSignIn(activeState)) return 'amber';
  return 'green';
}

export function getLastBackupInfo(
  backupRules: BackupRulesConfig,
  providers: Record<ConcreteProviderId, ProviderConnectionState>,
  localSnapshots: BackupSnapshotRecord[]
): { atIso: string | null; place: string | null; timeText: string } {
  const candidates: Array<{ atIso: string; ts: number; place: string }> = [];

  if (localSnapshots[0]?.createdAt) {
    const ts = Date.parse(localSnapshots[0].createdAt);
    if (!Number.isNaN(ts)) {
      candidates.push({
        atIso: localSnapshots[0].createdAt,
        ts,
        place: 'Local Device',
      });
    }
  }

  for (const meta of PROVIDER_CATALOG) {
    const pState = providers[meta.id];
    if (pState?.lastBackupAt) {
      const ts = Date.parse(pState.lastBackupAt);
      if (!Number.isNaN(ts)) {
        candidates.push({
          atIso: pState.lastBackupAt,
          ts,
          place: meta.name,
        });
      }
    }
  }

  if (candidates.length === 0 && backupRules.lastBackupAt) {
    const ts = Date.parse(backupRules.lastBackupAt);
    if (!Number.isNaN(ts)) {
      const firstDest = backupRules.enabledDestinations[0];
      candidates.push({
        atIso: backupRules.lastBackupAt,
        ts,
        place: firstDest ? getProviderName(firstDest) : 'Local Device',
      });
    }
  }

  candidates.sort((a, b) => b.ts - a.ts);
  const latest = candidates[0];
  if (!latest) {
    return { atIso: null, place: null, timeText: 'No backup yet' };
  }
  const dt = new Date(latest.atIso);
  const pad = (n: number) => String(n).padStart(2, '0');
  const hhmm = `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  const datePart = sameDay
    ? 'Today'
    : dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return {
    atIso: latest.atIso,
    place: latest.place,
    timeText: `${datePart} ${hhmm}`,
  };
}

export function formatNextScheduledBackup(backupRules: BackupRulesConfig): string {
  if (backupRules.schedule === 'manual') return 'Manual only';
  if (backupRules.nextScheduledBackupAt) {
    const dt = new Date(backupRules.nextScheduledBackupAt);
    if (!Number.isNaN(dt.getTime())) {
      const pad = (n: number) => String(n).padStart(2, '0');
      const hhmm = `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
      return `Next: ${hhmm}`;
    }
  }
  if (backupRules.schedule === '24h') {
    return `Next: ${backupRules.dailyTime || '02:00'}`;
  }
  return `Every ${backupRules.schedule}`;
}

export function formatBackupSummaryLine(backupRules: BackupRulesConfig): string {
  const cadence =
    backupRules.schedule === 'manual'
      ? 'Manual only'
      : backupRules.schedule === '24h'
        ? `Every day at ${backupRules.dailyTime || '02:00'}`
        : backupRules.schedule === '7d'
          ? 'Every week'
          : backupRules.schedule === '48h'
            ? 'Every 2 days'
            : `Every ${backupRules.schedule.replace('h', ' hours')}`;

  const destNames =
    backupRules.enabledDestinations.length > 0
      ? backupRules.enabledDestinations.map((d) => getProviderName(d)).join(', ')
      : 'this device';

  return `${cadence} · keeps the last ${MAX_ROTATING_SNAPSHOTS} · to ${destNames}`;
}

export function isBackupDeviceOnly(
  providers: Record<ConcreteProviderId, ProviderConnectionState>,
  localSnapshotCount: number
): boolean {
  const hasRemoteBackup = PROVIDER_CATALOG.some(
    (p) =>
      !p.secondaryBackupOnly &&
      !p.comingSoon &&
      p.id !== 'local_folder' &&
      Boolean(providers[p.id]?.connected && providers[p.id]?.lastBackupAt)
  );
  if (hasRemoteBackup) return false;
  return localSnapshotCount > 0 || !hasConnectedPrimaryProvider(providers);
}

export function computeBackupStatusTone(params: {
  backupFeedback?: BackupFeedbackState | null;
  backupWarning?: string | null;
  scheduledBackupWaitingForPassword?: boolean;
  scheduledBackupGoogleAuthCount?: number;
  scheduledBackupFailureKind?: 'partial' | 'failed' | 'all' | null;
  scheduledBackupFailureCount?: number;
  storageWarning?: boolean;
  hasAnyBackup: boolean;
  deviceOnly: boolean;
}): StatusTone {
  const {
    backupFeedback,
    backupWarning,
    scheduledBackupWaitingForPassword,
    scheduledBackupGoogleAuthCount = 0,
    scheduledBackupFailureKind,
    scheduledBackupFailureCount = 0,
    storageWarning,
    hasAnyBackup,
    deviceOnly,
  } = params;

  if (backupFeedback?.kind === 'error') return 'red';
  if (scheduledBackupFailureCount > 0 && scheduledBackupFailureKind !== 'partial') {
    return 'red';
  }
  if (
    backupWarning ||
    backupFeedback?.kind === 'warning' ||
    scheduledBackupWaitingForPassword ||
    scheduledBackupGoogleAuthCount > 0 ||
    (scheduledBackupFailureCount > 0 && scheduledBackupFailureKind === 'partial') ||
    storageWarning ||
    !hasAnyBackup ||
    deviceOnly
  ) {
    return 'amber';
  }
  return 'green';
}

function getToneStyles(tone: StatusTone): {
  bg: string;
  text: string;
  dot: string;
  border: string;
} {
  if (tone === 'red') {
    return {
      bg: 'color-mix(in srgb, var(--jl-danger) 10%, var(--jl-surface-card))',
      text: 'var(--jl-danger)',
      dot: 'var(--jl-danger)',
      border: 'color-mix(in srgb, var(--jl-danger) 35%, var(--jl-outline-variant))',
    };
  }
  if (tone === 'amber') {
    return {
      bg: 'color-mix(in srgb, var(--jl-warning) 10%, var(--jl-surface-card))',
      text: 'var(--jl-warning)',
      dot: 'var(--jl-warning)',
      border: 'color-mix(in srgb, var(--jl-warning) 35%, var(--jl-outline-variant))',
    };
  }
  return {
    bg: 'color-mix(in srgb, var(--jl-success) 10%, var(--jl-surface-card))',
    text: 'var(--jl-success)',
    dot: 'var(--jl-success)',
    border: 'color-mix(in srgb, var(--jl-success) 35%, var(--jl-outline-variant))',
  };
}

/* =========================== (1) STATUS CARD =========================== */

interface StatusCardProps {
  syncProviderName: string;
  syncStatusText: string;
  syncEncrypted: boolean;
  syncTone: StatusTone;
  isSyncing: boolean;
  canSyncNow: boolean;
  onSyncNow: () => void;
  backupLastText: string;
  backupLastPlace: string | null;
  backupNextText: string;
  backupTone: StatusTone;
  isBackingUp: boolean;
  onBackupNow: () => void;
}

export function SyncBackupStatusCard({
  syncProviderName,
  syncStatusText,
  syncEncrypted,
  syncTone,
  isSyncing,
  canSyncNow,
  onSyncNow,
  backupLastText,
  backupLastPlace,
  backupNextText,
  backupTone,
  isBackingUp,
  onBackupNow,
}: StatusCardProps) {
  const syncStyle = getToneStyles(syncTone);
  const backupStyle = getToneStyles(backupTone);

  return (
    <section
      aria-label="Sync and backup status"
      className="rounded-2xl border jl-panel-card overflow-hidden divide-y divide-[var(--jl-outline-variant)]"
    >
      {/* Sync Line */}
      <div
        data-testid="status-line-sync"
        data-status-tone={syncTone}
        style={{ backgroundColor: syncStyle.bg }}
        className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
      >
        <div className="flex items-start gap-3 min-w-0">
          <span
            aria-hidden="true"
            style={{ backgroundColor: syncStyle.dot }}
            className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
          />
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[13.5px] font-bold text-[var(--jl-heading)]">
                Sync · {syncProviderName}
              </span>
              <span
                style={{ color: syncStyle.text }}
                className="text-[12px] font-semibold"
              >
                {syncStatusText}
              </span>
            </div>
            <p className="text-[12px] text-[var(--jl-muted)] inline-flex items-center gap-1.5">
              <Lock className="w-3 h-3 shrink-0" />
              <span>Encrypted: {syncEncrypted ? 'Yes' : 'No'}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onSyncNow}
          disabled={isSyncing || !canSyncNow}
          className="min-h-[44px] px-4 rounded-xl jl-primary-btn text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          {isSyncing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          Sync now
        </button>
      </div>

      {/* Backup Line */}
      <div
        data-testid="status-line-backup"
        data-status-tone={backupTone}
        style={{ backgroundColor: backupStyle.bg }}
        className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
      >
        <div className="flex items-start gap-3 min-w-0">
          <span
            aria-hidden="true"
            style={{ backgroundColor: backupStyle.dot }}
            className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
          />
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[13.5px] font-bold text-[var(--jl-heading)]">
                Backup
              </span>
              <span
                style={{ color: backupStyle.text }}
                className="text-[12px] font-semibold tabular-nums"
              >
                {backupLastText}
                {backupLastPlace ? ` · ${backupLastPlace}` : ''}
              </span>
            </div>
            <p className="text-[12px] text-[var(--jl-muted)] tabular-nums">
              {backupNextText}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackupNow}
          disabled={isBackingUp}
          className="min-h-[44px] px-4 rounded-xl border border-[var(--jl-outline)] jl-panel-card text-[var(--jl-heading)] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          {isBackingUp ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5" />
          )}
          Back up now
        </button>
      </div>
    </section>
  );
}

/* =========================== (2) NEEDS ATTENTION =========================== */

interface AttentionListProps {
  items: AttentionBannerItem[];
  legacyCard?: React.ReactNode;
  backupSuccessMessage?: string | null;
  onDismissBackupSuccess?: () => void;
  conflicts?: JivanlekhWorkspaceData['conflicts'];
  onOpenConflictNote?: (noteId: string) => void;
}

export function SyncBackupAttentionList({
  items,
  legacyCard,
  backupSuccessMessage,
  onDismissBackupSuccess,
  conflicts = [],
  onOpenConflictNote,
}: AttentionListProps) {
  const hasAnything =
    items.length > 0 || Boolean(legacyCard) || conflicts.length > 0;

  return (
    <>
      {backupSuccessMessage && (
        <div
          role="status"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--jl-success) 10%, var(--jl-surface-card))',
            borderColor: 'color-mix(in srgb, var(--jl-success) 35%, var(--jl-outline-variant))',
            color: 'var(--jl-success)',
          }}
          className="p-3.5 rounded-2xl border flex items-center justify-between gap-2.5 text-xs"
        >
          <div className="flex items-start gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="font-semibold break-words">{backupSuccessMessage}</span>
          </div>
          {onDismissBackupSuccess && (
            <button
              type="button"
              onClick={onDismissBackupSuccess}
              className="min-h-[44px] px-2.5 text-xs font-bold underline shrink-0"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {hasAnything && (
        <section
          aria-label="Needs attention"
          data-testid="sync-needs-attention"
          className="space-y-2"
        >
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
              Needs attention
            </h2>
            <span className="text-[11px] font-semibold text-[var(--jl-muted)] tabular-nums">
              {items.length + (legacyCard ? 1 : 0) + (conflicts.length > 0 ? 1 : 0)}
            </span>
          </div>

          <div className="space-y-2">
            {items.map((item) => {
              const style = getToneStyles(item.tone);
              return (
                <div
                  key={item.id}
                  role="alert"
                  data-attention-id={item.id}
                  style={{
                    backgroundColor: style.bg,
                    borderColor: style.border,
                    color: style.text,
                  }}
                  className="p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="font-semibold break-words text-[var(--jl-on-surface)]">
                      {item.message}
                    </span>
                  </div>
                  {(item.actionLabel || item.onDismiss) && (
                    <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0 flex-wrap">
                      {item.actionLabel && item.onAction && (
                        <button
                          type="button"
                          disabled={item.actionDisabled}
                          onClick={item.onAction}
                          className="min-h-[44px] px-3.5 rounded-xl jl-primary-btn text-xs font-bold whitespace-nowrap disabled:opacity-60"
                        >
                          {item.actionLabel}
                        </button>
                      )}
                      {item.onDismiss && (
                        <button
                          type="button"
                          onClick={item.onDismiss}
                          className="min-h-[44px] px-2.5 text-xs font-bold underline text-[var(--jl-on-surface)] shrink-0"
                        >
                          Dismiss
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {legacyCard}

            {conflicts.length > 0 && (
              <div
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--jl-warning) 10%, var(--jl-surface-card))',
                  borderColor: 'color-mix(in srgb, var(--jl-warning) 35%, var(--jl-outline-variant))',
                }}
                className="p-3.5 rounded-2xl border space-y-2"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    style={{ color: 'var(--jl-warning)' }}
                    className="w-4 h-4 shrink-0"
                  />
                  <p className="text-xs font-bold text-[var(--jl-heading)]">
                    Preserved Concurrent Edits ({conflicts.length})
                  </p>
                </div>
                <div className="space-y-1">
                  {conflicts.slice(0, 5).map((conf) => (
                    <div
                      key={conf.id}
                      className="flex items-center justify-between gap-2 text-xs text-[var(--jl-on-surface)]"
                    >
                      <span className="truncate">
                        [Conflict Copy] {conf.title} ·{' '}
                        {new Date(conf.detectedAt).toLocaleString()}
                      </span>
                      {onOpenConflictNote && (
                        <button
                          type="button"
                          onClick={() => onOpenConflictNote(conf.conflictCopyId)}
                          style={{ color: 'var(--jl-primary)' }}
                          className="min-h-[44px] px-2 text-xs font-bold hover:underline shrink-0"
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
        </section>
      )}
    </>
  );
}

/* =========================== (3) PROVIDERS =========================== */

interface ProvidersSectionProps {
  syncRules: SyncRulesConfig;
  providers: Record<ConcreteProviderId, ProviderConnectionState>;
  syncingProviderId: ConcreteProviderId | null;
  backingUpDestId: BackupDestinationId | null;
  onConnect: (id: ConcreteProviderId) => void;
  onSyncProvider: (id: ConcreteProviderId) => void;
  onBackupProvider: (id: ConcreteProviderId) => void;
  onOpenSyncRules: () => void;
  onOpenBackupRules: () => void;
  onOpenRestore: (id: ConcreteProviderId) => void;
  onDisconnect: (id: ConcreteProviderId) => void;
}

export function SyncBackupProvidersSection({
  syncRules,
  providers,
  syncingProviderId,
  backingUpDestId,
  onConnect,
  onSyncProvider,
  onBackupProvider,
  onOpenSyncRules,
  onOpenBackupRules,
  onOpenRestore,
  onDisconnect,
}: ProvidersSectionProps) {
  const primaryProviders = PROVIDER_CATALOG.filter(
    (p) => !p.secondaryBackupOnly && !p.comingSoon
  );
  const connectedCount = primaryProviders.filter((p) => providers[p.id]?.connected).length;
  const hasConnectedPrimary = hasConnectedPrimaryProvider(providers);

  return (
    <section aria-label="Providers" className="space-y-2.5">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
          Providers
        </h2>
        <span className="text-[11px] font-semibold text-[var(--jl-muted)] tabular-nums">
          {connectedCount} connected
        </span>
      </div>

      <div className="space-y-2">
        {primaryProviders.map((meta) => (
          <SyncProviderRow
            key={meta.id}
            meta={meta}
            state={providers[meta.id]}
            isActiveAutoSync={syncRules.activeProvider === meta.id}
            isSyncingProvider={syncingProviderId === meta.id}
            isBackingUpProvider={backingUpDestId === meta.id}
            hasConnectedPrimary={hasConnectedPrimary}
            onConnect={onConnect}
            onSyncProvider={onSyncProvider}
            onBackupProvider={onBackupProvider}
            onOpenSyncRules={onOpenSyncRules}
            onOpenBackupRules={onOpenBackupRules}
            onOpenRestore={onOpenRestore}
            onDisconnect={onDisconnect}
          />
        ))}
      </div>
    </section>
  );
}

/* =========================== (4) EXTRA BACKUP COPIES =========================== */

interface ExtraCopiesSectionProps {
  providers: Record<ConcreteProviderId, ProviderConnectionState>;
  onConnect: (id: ConcreteProviderId) => void;
  onSyncProvider: (id: ConcreteProviderId) => void;
  onBackupProvider: (id: ConcreteProviderId) => void;
  onOpenSyncRules: () => void;
  onOpenBackupRules: () => void;
  onOpenRestore: (id: ConcreteProviderId) => void;
  onDisconnect: (id: ConcreteProviderId) => void;
}

export function SyncBackupExtraCopiesSection({
  providers,
  onConnect,
  onSyncProvider,
  onBackupProvider,
  onOpenSyncRules,
  onOpenBackupRules,
  onOpenRestore,
  onDisconnect,
}: ExtraCopiesSectionProps) {
  const extraProviders = PROVIDER_CATALOG.filter(
    (p) => p.secondaryBackupOnly || p.comingSoon
  );
  const hasConnectedPrimary = hasConnectedPrimaryProvider(providers);

  return (
    <section aria-label="Extra backup copies" className="space-y-2.5">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
          Extra backup copies
        </h2>
        {!hasConnectedPrimary && (
          <span className="text-[11px] text-[var(--jl-muted)]">
            Connect a primary provider first
          </span>
        )}
      </div>

      <div className="space-y-2">
        {extraProviders.map((meta) => (
          <SyncProviderRow
            key={meta.id}
            meta={
              meta.id === 's3'
                ? { ...meta, name: 'S3 / MinIO / Cloudflare R2' }
                : meta
            }
            state={providers[meta.id]}
            isActiveAutoSync={false}
            isSyncingProvider={false}
            isBackingUpProvider={false}
            hasConnectedPrimary={hasConnectedPrimary}
            onConnect={onConnect}
            onSyncProvider={onSyncProvider}
            onBackupProvider={onBackupProvider}
            onOpenSyncRules={onOpenSyncRules}
            onOpenBackupRules={onOpenBackupRules}
            onOpenRestore={onOpenRestore}
            onDisconnect={onDisconnect}
          />
        ))}
      </div>
    </section>
  );
}

/* =========================== (5) BACKUPS =========================== */

interface BackupsSummaryCardProps {
  backupRules: BackupRulesConfig;
  localSnapshotCount: number;
  deviceOnly: boolean;
  isBackingUpLocal: boolean;
  onBackupLocalNow: () => void;
  onOpenRestore: () => void;
  onOpenBackupRules: () => void;
}

export function SyncBackupSummaryCard({
  backupRules,
  localSnapshotCount,
  deviceOnly,
  isBackingUpLocal,
  onBackupLocalNow,
  onOpenRestore,
  onOpenBackupRules,
}: BackupsSummaryCardProps) {
  const summaryLine = formatBackupSummaryLine(backupRules);

  return (
    <section aria-label="Backups" className="space-y-2.5">
      <h2 className="px-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
        Backups
      </h2>

      <div className="p-4 rounded-2xl border jl-panel-card space-y-3.5">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-[var(--jl-heading)] flex items-center justify-center shrink-0">
            <FolderArchive className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-[13.5px] font-bold text-[var(--jl-heading)] leading-snug">
                {summaryLine}
              </p>
              {deviceOnly && (
                <span
                  data-testid="device-only-chip"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--jl-warning) 14%, var(--jl-surface-card))',
                    color: 'var(--jl-warning)',
                    borderColor: 'color-mix(in srgb, var(--jl-warning) 35%, var(--jl-outline-variant))',
                  }}
                  className="px-2 py-0.5 rounded-full border text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <HardDrive className="w-3 h-3 shrink-0" />
                  On this device only
                </span>
              )}
            </div>
            <p className="text-[12px] text-[var(--jl-muted)] break-words">
              Where to back up:{' '}
              <span className="font-mono text-[var(--jl-on-surface)]">
                {backupRules.localFolderPath}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBackingUpLocal}
            onClick={onBackupLocalNow}
            className="min-h-[44px] px-4 rounded-xl jl-primary-btn text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
          >
            {isBackingUpLocal ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
            Back up now
          </button>
          <button
            type="button"
            onClick={onOpenRestore}
            className="min-h-[44px] px-4 rounded-xl border border-[var(--jl-outline-variant)] jl-panel-bg text-[var(--jl-heading)] text-xs font-bold whitespace-nowrap tabular-nums"
          >
            Restore ({localSnapshotCount})
          </button>
          <button
            type="button"
            onClick={onOpenBackupRules}
            className="min-h-[44px] px-4 rounded-xl border border-[var(--jl-outline-variant)] jl-panel-bg text-[var(--jl-heading)] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Backup rules
          </button>
        </div>
      </div>
    </section>
  );
}

/* =========================== (6) ADVANCED =========================== */

interface AdvancedSectionProps {
  syncEncrypted: boolean;
  backupEncrypted: boolean;
  onOpenSyncRules: () => void;
  onOpenBackupRules: () => void;
  onOpenDiagnostics?: () => void;
  children?: React.ReactNode;
}

export function SyncBackupAdvancedSection({
  syncEncrypted,
  backupEncrypted,
  onOpenSyncRules,
  onOpenBackupRules,
  onOpenDiagnostics,
  children,
}: AdvancedSectionProps) {
  const [open, setOpen] = useState(false);

  return (
    <section aria-label="Advanced" className="space-y-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[44px] px-3.5 rounded-2xl border jl-panel-card flex items-center justify-between gap-2 text-[13px] font-bold text-[var(--jl-heading)]"
      >
        <span className="inline-flex items-center gap-2">
          {open ? (
            <ChevronDown className="w-4 h-4 text-[var(--jl-muted)]" />
          ) : (
            <ChevronRight className="w-4 h-4 text-[var(--jl-muted)]" />
          )}
          <span>Advanced</span>
        </span>
        <span className="text-[11px] font-medium text-[var(--jl-muted)]">
          Sync rules · Encryption · Import/export
        </span>
      </button>

      <div
        data-expanded={open ? 'true' : 'false'}
        aria-hidden={!open}
        className="jl-collapse-grid"
      >
        <div className="jl-collapse-inner space-y-3 pt-1">
          <div className="rounded-2xl border jl-panel-card divide-y divide-[var(--jl-outline-variant)] overflow-hidden">
            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[var(--jl-heading)]">
                  Sync rules
                </p>
                <p className="text-[12px] text-[var(--jl-muted)]">
                  Choose which provider syncs automatically, interval, and Wi-Fi rules.
                </p>
              </div>
              <button
                type="button"
                tabIndex={open ? undefined : -1}
                onClick={onOpenSyncRules}
                className="min-h-[44px] px-3.5 rounded-xl border border-[var(--jl-outline-variant)] jl-panel-bg text-[var(--jl-heading)] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Sync rules
              </button>
            </div>

            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[var(--jl-heading)]">
                  Encryption
                </p>
                <p className="text-[12px] text-[var(--jl-muted)]">
                  Sync: {syncEncrypted ? 'Encrypted' : 'Not encrypted'} · Backup:{' '}
                  {backupEncrypted ? 'Encrypted' : 'Not encrypted'}
                </p>
              </div>
              <button
                type="button"
                tabIndex={open ? undefined : -1}
                onClick={onOpenBackupRules}
                className="min-h-[44px] px-3.5 rounded-xl border border-[var(--jl-outline-variant)] jl-panel-bg text-[var(--jl-heading)] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Configure
              </button>
            </div>

            {onOpenDiagnostics && (
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--jl-heading)]">
                    Diagnostics
                  </p>
                  <p className="text-[12px] text-[var(--jl-muted)]">
                    View sync logs, run the self-test, and export a support report.
                  </p>
                </div>
                <button
                  type="button"
                  tabIndex={open ? undefined : -1}
                  onClick={onOpenDiagnostics}
                  className="min-h-[44px] px-3.5 rounded-xl border border-[var(--jl-outline-variant)] jl-panel-bg text-[var(--jl-heading)] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Stethoscope className="w-3.5 h-3.5" />
                  Diagnostics
                </button>
              </div>
            )}
          </div>

          {children}
        </div>
      </div>
    </section>
  );
}
