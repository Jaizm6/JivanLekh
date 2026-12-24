import { useEffect, useRef } from 'react';
import type {
  BackupRulesConfig,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  ProviderConnectionState,
  SyncRulesConfig,
} from '../types/jivanlekh';
import { purgeExpiredTrash } from '../lib/syncMerge';

interface Props {
  workspace: JivanlekhWorkspaceData;
  syncRules: SyncRulesConfig;
  backupRules: BackupRulesConfig;
  providers: Record<ConcreteProviderId, ProviderConnectionState>;
  onTriggerSyncNow: (isManual?: boolean) => Promise<void>;
  onRunScheduledBackups: () => Promise<void>;
  onWorkspacePurged: (next: JivanlekhWorkspaceData) => void;
}

/**
 * Lightweight root coordinator mounted in App.tsx:
 * 1. Debounces local edits (~3s) and triggers silent push via activeProvider.
 * 2. Pulls silently on startup, window focus / visibilitychange, and interval.
 * 3. Checks every 60s if now >= nextScheduledBackupAt for multi-destination backups.
 * 4. Periodically auto-purges Bin items older than 30 days.
 */
export function UnifiedSyncBackupCoordinator({
  workspace,
  syncRules,
  backupRules,
  providers,
  onTriggerSyncNow,
  onRunScheduledBackups,
  onWorkspacePurged,
}: Props) {
  const isFirstMountRef = useRef(true);
  const editDebounceRef = useRef<number | null>(null);
  const syncCallbackRef = useRef(onTriggerSyncNow);
  const backupCallbackRef = useRef(onRunScheduledBackups);
  const workspaceRef = useRef(workspace);
  const backupRulesRef = useRef(backupRules);

  syncCallbackRef.current = onTriggerSyncNow;
  backupCallbackRef.current = onRunScheduledBackups;
  workspaceRef.current = workspace;
  backupRulesRef.current = backupRules;

  const activeProviderState =
    syncRules.activeProvider !== 'none'
      ? providers[syncRules.activeProvider]
      : null;
  const canAutoSync = Boolean(
    activeProviderState && activeProviderState.connected
  );

  // 1. Debounced 3s Push-on-Edit
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    if (!canAutoSync || !syncRules.autoSyncOnEdit) return;

    if (editDebounceRef.current !== null) {
      window.clearTimeout(editDebounceRef.current);
    }
    editDebounceRef.current = window.setTimeout(() => {
      void syncCallbackRef.current(false);
    }, 3000);

    return () => {
      if (editDebounceRef.current !== null) {
        window.clearTimeout(editDebounceRef.current);
      }
    };
  }, [workspace, canAutoSync, syncRules.autoSyncOnEdit]);

  // 2. Pull on Open + Window Focus / Visibility + Interval
  useEffect(() => {
    if (!canAutoSync) return;

    // Defer startup pull slightly so initial render & interaction stay instant
    const startupTimer = window.setTimeout(() => {
      void syncCallbackRef.current(false);
    }, 1200);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncCallbackRef.current(false);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const intervalMs = Math.max(1, syncRules.intervalMinutes) * 60 * 1000;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void syncCallbackRef.current(false);
    }, intervalMs);

    return () => {
      window.clearTimeout(startupTimer);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
  }, [canAutoSync, syncRules.activeProvider, syncRules.intervalMinutes]);

  // 3. Scheduled Backup Check (every 60s) + 30-day Trash auto-purge
  useEffect(() => {
    let disposed = false;
    let cleanupActivity: (() => void) | null = null;
    void import('../lib/backupWorkerClient').then((mod) => {
      if (disposed) return;
      cleanupActivity = mod.installUserActivityTracker();
      mod.checkAndLogAbandonedScheduledBackup();
    });

    const checkScheduleAndPurge = () => {
      if (document.visibilityState === 'hidden') return;
      const purged = purgeExpiredTrash(
        workspaceRef.current,
        workspaceRef.current.settings?.autoPurgeDays || 30
      );
      const countBefore =
        workspaceRef.current.notes.length +
        workspaceRef.current.notebooks.length +
        workspaceRef.current.tags.length;
      const countAfter =
        purged.notes.length + purged.notebooks.length + purged.tags.length;
      if (countAfter !== countBefore) {
        onWorkspacePurged(purged);
      }

      const rules = backupRulesRef.current;
      if (
        rules.schedule !== 'manual' &&
        rules.nextScheduledBackupAt &&
        rules.enabledDestinations.length > 0
      ) {
        const dueMs = Date.parse(rules.nextScheduledBackupAt);
        if (Number.isFinite(dueMs) && Date.now() >= dueMs) {
          void Promise.all([
            import('../lib/backupWorkerClient'),
            import('../lib/tabGuard'),
          ]).then(([backupMod, tabMod]) => {
            if (disposed) return;
            if (tabMod.isSecondaryTab()) return;
            if (!backupMod.isUserIdleForBackup()) return;
            void backupCallbackRef.current();
          });
        }
      }
    };

    const initialTimer = window.setTimeout(checkScheduleAndPurge, 5000);
    const timer = window.setInterval(checkScheduleAndPurge, 60 * 1000);
    return () => {
      disposed = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
      cleanupActivity?.();
    };
  }, [onWorkspacePurged]);

  return null;
}
