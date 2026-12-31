import React, { Profiler, Suspense, lazy, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BookOpen,
  Calendar,
  Download,
  FileText,
  Lock,
  Menu,
  Network,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActiveNavSection,
  AttachmentMeta,
  BackupDestinationId,
  BackupFeedbackState,
  BackupRulesConfig,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  NotebookItem,
  NoteColorId,
  NoteIndicatorStyleId,
  NoteItem,
  ProviderConnectionState,
  ProviderCredentials,
  ReminderItem,
  SyncRulesConfig,
  SyncRuntimeStatus,
  TagItem,
  WorkspaceSpaceItem,
} from './types/jivanlekh';
import {
  createPreImportSafetySnapshot,
  getProviderName,
  hasConnectedPrimaryProvider,
  hasLegacySnapshotsToMigrate,
  isProviderComingSoon,
  isSecondaryBackupOnlyProvider,
  migrateLegacySnapshotsToStore,
  resetSnapshotListLockForHeal,
  waitForLegacySnapshotMigration,
} from './lib/providerCatalog';
import {
  CURRENT_WORKSPACE_SCHEMA_VERSION,
  DEFAULT_WORKSPACE_ID,
  WORKSPACE_STORAGE_KEY,
  cleanupLegacySubscriptionStorage,
  computeNextBackupAt,
  createDefaultGeneralNotebook,
  ensureWorkspaceDefaultNotebooks,
  getActiveStorageEngine,
  getLatestWorkspaceRecoveryIdb,
  loadBackupRules,
  loadProviderStates,
  loadSyncRules,
  loadWorkspaceData,
  loadWorkspaceDataAsync,
  normalizeIndicatorStyle,
  recheckUnreadableNotesInMemory,
  saveBackupRules,
  saveProviderStates,
  saveSyncRules,
  saveWorkspaceData,
  saveWorkspaceDataAsync,
  startFreshWorkspace,
  startFreshWorkspaceAsync,
  type StorageWriteResult,
  type WorkspaceLoadResult,
} from './lib/storage';
import {
  isIndexedDbAvailable,
  requestPersistentStorage,
} from './lib/workspaceIdb';
import {
  attachAutosaveLifecycleListeners,
  createWorkspaceAutosaveController,
  type WorkspaceAutosaveController,
} from './lib/workspaceAutosave';
import { recordPerfTiming } from './lib/perf';
import { APP_VERSION } from './lib/appConfig';
import { appLog, beginPerfContext, recordBreadcrumb, setIssueContext } from './lib/appLog';
import { clearNoteProgressCache } from './lib/expenseParser';
import {
  computeCaseInsensitiveTagCounts,
  mergeDuplicateTagsInState,
  normalizeTagKey,
  normalizeTagName,
  softDeleteNotebookInState,
  softDeleteUnusedTagsInState,
} from './lib/taxonomyUtils';
import {
  SCHEDULED_BACKUP_STUCK_MS,
  SYNC_LOCK_STUCK_MS,
  exitSafeMode,
  isSafeModeActive,
  recordAutosaveSuccess,
  registerSelfHealHandlers,
  scheduleAutosaveRetryTimer,
  subscribeSafeMode,
  triggerSelfHeal,
} from './lib/selfHeal';
import {
  clearStorageErrorEntry,
  setStorageErrorEntry,
  type StorageErrorMap,
  subscribeStorageFailureClears,
  subscribeStorageFailures,
} from './lib/storageErrors';
import {
  exportWorkspaceAsJsonFileFull,
  triggerBlobDownload,
} from './lib/backupExportImport';
import {
  cacheAttachmentMetadataPayloads,
  deleteAttachmentData,
  putAttachmentData,
} from './lib/attachmentStore';
import {
  mergeBackupIntoWorkspace,
  mergeJivanlekhData,
} from './lib/syncMerge';
import {
  capturePendingJivanlekhCloudMigrationSync,
  hasPendingLegacyCloudMigration,
  isLegacyJivanlekhCloudMigrated,
} from './lib/legacyCloudCapture';
import {
  MIN_SYNC_PASSPHRASE_LENGTH,
  SYNC_DECRYPT_MISMATCH_MESSAGE,
  SYNC_KEY_NOT_VERIFIED_MESSAGE,
  SYNC_PASSPHRASE_TOO_SHORT_MESSAGE,
  SyncDecryptError,
  SyncRemoteDamagedError,
  WRONG_SYNC_PASSPHRASE_MESSAGE,
  assertSyncKeyVerifiedForPush,
  clearSyncKeyCache,
  createVerifiedSyncKey,
  generateSyncSalt,
  getLastRemoteSyncKeyCheck,
  hashAppLockPin,
  isSyncKeyVerified,
  normalizeBackupPassword,
  preserveLocalDeviceSettings,
  unlockSyncAesKey,
  verifyAppLockPin,
} from './lib/cryptoBackup';
import { useDrawerSwipe } from './hooks/useDrawerSwipe';
import {
  attachAndroidBackController,
  tryDismissOpenDomOverlay,
} from './lib/androidBackButton';
import { BottomDockNav } from './components/ui/BottomDockNav';
import { NOTE_COLORS, Sidebar } from './components/Sidebar';
import {
  NoteList,
  clearNotePreviewCache,
  type NoteSortOrder,
} from './components/NoteList';
import { AppLogoProvider, JivanlekhLogo } from './components/JivanlekhLogo';
import { applyAppLogoFavicon } from './lib/appLogos';
import { M3Shape } from './components/M3Shape';
import type {
  ParsedImportedNote,
  ParsedNotesImportOptions,
  ParsedNotesImportResult,
  RepairImportedNotesResult,
  UndoImportBatchResult,
} from './lib/notesImporter';
import { stripLinkMarkers } from './lib/linkMarker';

const UnifiedSyncBackupCoordinator = lazy(() =>
  import('./components/UnifiedSyncBackupCoordinator').then((m) => ({
    default: m.UnifiedSyncBackupCoordinator,
  }))
);

const NoteEditor = lazy(() =>
  import('./components/NoteEditor').then((m) => ({ default: m.NoteEditor }))
);

const RemindersView = lazy(() =>
  import('./components/RemindersView').then((m) => ({ default: m.RemindersView }))
);
const TrashBinView = lazy(() =>
  import('./components/TrashBinView').then((m) => ({ default: m.TrashBinView }))
);
const SyncBackupPanel = lazy(() =>
  import('./components/SyncBackupPanel').then((m) => ({ default: m.SyncBackupPanel }))
);
const SyncRulesModal = lazy(() =>
  import('./components/SyncRulesModal').then((m) => ({ default: m.SyncRulesModal }))
);
const BackupRulesModal = lazy(() =>
  import('./components/BackupRulesModal').then((m) => ({ default: m.BackupRulesModal }))
);
const ProviderConnectModal = lazy(() =>
  import('./components/ProviderConnectModal').then((m) => ({ default: m.ProviderConnectModal }))
);
const RestoreSnapshotModal = lazy(() =>
  import('./components/RestoreSnapshotModal').then((m) => ({ default: m.RestoreSnapshotModal }))
);
const ThemePickerModal = lazy(() =>
  import('./components/ThemePickerModal').then((m) => ({ default: m.ThemePickerModal }))
);
const DeleteWorkspaceModal = lazy(() =>
  import('./components/DeleteWorkspaceModal').then((m) => ({ default: m.DeleteWorkspaceModal }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const NotebooksTagsManagerView = lazy(() =>
  import('./components/NotebooksTagsManagerView').then((m) => ({
    default: m.NotebooksTagsManagerView,
  }))
);
const KnowledgeGraphView = lazy(() =>
  import('./components/KnowledgeGraphView').then((m) => ({
    default: m.KnowledgeGraphView,
  }))
);
const JournalView = lazy(() =>
  import('./components/JournalView').then((m) => ({
    default: m.JournalView,
  }))
);
const MarkMomentModal = lazy(() =>
  import('./components/MarkMomentModal').then((m) => ({
    default: m.MarkMomentModal,
  }))
);
const QuickLogSheet = lazy(() =>
  import('./components/QuickLogSheet').then((m) => ({
    default: m.QuickLogSheet,
  }))
);
import type { QuickAddTarget, QuickLogSubmitPayload } from './components/QuickLogSheet';
import {
  computeLocalDateKey,
  createJournalNoteItem,
} from './lib/journalModel';
import {
  clearNoteMetadataCache,
  getCachedMetadataIndex,
  upsertNoteInMetadataIndex,
  type MetadataIndex,
} from './lib/metadataIndex';
import {
  getTypingPauseProfile,
  scheduleIdleSlice,
} from './lib/mobileSpeedProfile';
import {
  clearSearchDocCache,
  createIncrementalSearchIndex,
} from './lib/journalSearch';
import {
  applyThemePaletteToDocument,
  getThemePaletteById,
  type ThemePalette,
} from './lib/themePresets';
import {
  applySkinToDocument,
  resolveEffectiveThemeConfig,
  resolveSkinFromLegacyPresetId,
} from './lib/themeSkins';
import { watchSystemThemeChanges } from './lib/systemBars';
import { applyPerformanceModeToDocument } from './utils/motion';
import {
  formatDate,
  formatTime,
  normalizeListDateStyle,
  setAppTimeFormat,
  type ListDateStyle,
} from './lib/dateFormat';
import {
  LazyPageSkeleton,
  registerPageHeaderSupportHandlers,
} from './components/ui/PageHeader';
import { resolveShellPageHeaderTitle } from './lib/pageRegistry';
import { scheduleIdlePrefetch } from './lib/idlePrefetch';

function hasRealNoteChange(base: NoteItem, patch: Partial<NoteItem>): boolean {
  for (const key of Object.keys(patch) as (keyof NoteItem)[]) {
    const nextVal = patch[key];
    const prevVal = base[key];
    if (Array.isArray(nextVal) && Array.isArray(prevVal)) {
      if (
        nextVal.length !== prevVal.length ||
        nextVal.some((item, idx) => item !== prevVal[idx])
      ) {
        return true;
      }
    } else if (nextVal !== prevVal) {
      return true;
    }
  }
  return false;
}

async function checkNetworkAllowed(pref: 'any' | 'wifi_only'): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  if (pref === 'any') return true;
  const conn = (
    navigator as unknown as {
      connection?: { type?: string };
    }
  ).connection;
  if (conn?.type && conn.type === 'cellular') return false;
  return true;
}

async function checkChargingAllowed(onlyCharging: boolean): Promise<boolean> {
  if (!onlyCharging) return true;
  try {
    const getBattery = (
      navigator as unknown as {
        getBattery?: () => Promise<{ charging: boolean }>;
      }
    ).getBattery;
    if (getBattery) {
      const battery = await getBattery();
      return Boolean(battery.charging);
    }
  } catch {
    // Allow when Battery API is unavailable
  }
  return true;
}

const SCHEDULED_BACKUP_BACKOFF_MINUTES = [15, 30, 60] as const;

function computeScheduledBackupRetryAt(
  consecutiveFailures: number,
  fromMs = Date.now()
): { nextRetryAt: string; delayMinutes: number } {
  const index = Math.min(
    Math.max(0, consecutiveFailures - 1),
    SCHEDULED_BACKUP_BACKOFF_MINUTES.length - 1
  );
  const delayMinutes = SCHEDULED_BACKUP_BACKOFF_MINUTES[index];
  return {
    nextRetryAt: new Date(fromMs + delayMinutes * 60_000).toISOString(),
    delayMinutes,
  };
}

interface ScheduledBackupFailureItem {
  destinationId: BackupDestinationId;
  name: string;
  reason: string;
}

interface ScheduledBackupFailureBannerState {
  kind: 'partial' | 'failed';
  retryDelayMinutes: number | null;
  failures: ScheduledBackupFailureItem[];
}

type SuccessfulLoadResult = Extract<WorkspaceLoadResult, { ok: true }>;
type FailedLoadResult = Extract<WorkspaceLoadResult, { ok: false }>;

function WorkspaceRecoveryScreen({
  failure,
  onRetry,
  onStartFresh,
}: {
  failure: FailedLoadResult;
  onRetry: () => void;
  onStartFresh: () => void;
}) {
  const [confirmStep, setConfirmStep] = useState<0 | 1 | 2>(0);
  const [acknowledgedBackup, setAcknowledgedBackup] = useState(false);

  const handleExportRawData = async () => {
    let raw = failure.rawData;
    if (raw === null) {
      try {
        raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
      } catch {
        raw = null;
      }
    }
    if (raw === null) {
      try {
        const idbRec = await getLatestWorkspaceRecoveryIdb();
        if (idbRec?.rawData) {
          raw = idbRec.rawData;
        }
      } catch {
        raw = null;
      }
    }
    const payload =
      raw ??
      JSON.stringify(
        {
          error: failure.error,
          recoveryKey: failure.recoveryKey,
          exportedAt: new Date().toISOString(),
        },
        null,
        2
      );
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    triggerBlobDownload(
      new Blob([payload], { type: 'application/json;charset=utf-8' }),
      `Jivanlekh-raw-recovery-${stamp}.txt`
    );
  };

  return (
    <div className="min-h-dvh w-full bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="recovery-screen-title"
        className="w-full max-w-lg rounded-2xl border border-rose-500/40 bg-slate-900 p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5 min-w-0">
            <h1
              id="recovery-screen-title"
              className="text-lg font-bold text-white leading-snug"
            >
              Your data could not be loaded. It has NOT been deleted.
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              JivanLekh stopped startup to protect your saved workspace from
              being overwritten with blank or demo notes.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 space-y-1.5 text-xs">
          <div className="font-semibold text-rose-300 break-words">
            Reason: {failure.error}
          </div>
          {failure.recoveryKey ? (
            <div className="text-emerald-300/90 break-all">
              A raw recovery copy was preserved in{' '}
              <code className="font-mono">{failure.recoveryKey}</code>.
            </div>
          ) : failure.recoverySkippedDueToSpace ? (
            <div className="text-amber-300 font-medium">
              Browser storage is nearly full, so no extra recovery copy was created to avoid filling the remaining space. Use{' '}
              <strong>Export raw data</strong> below to save your data safely.
            </div>
          ) : (
            <div className="text-amber-300/90">
              Original data remains untouched in{' '}
              <code className="font-mono">
                {failure.storageEngine === 'indexeddb'
                  ? 'IndexedDB (jivanlekh_workspace_db_v1)'
                  : WORKSPACE_STORAGE_KEY}
              </code>
              .
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRetry}
            className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>

          <button
            type="button"
            onClick={() => void handleExportRawData()}
            className="h-10 px-4 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export raw data
          </button>

          {confirmStep === 0 && (
            <button
              type="button"
              onClick={() => {
                setAcknowledgedBackup(false);
                setConfirmStep(1);
              }}
              className="h-10 px-4 rounded-xl border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/50 text-rose-200 text-xs font-semibold ml-auto transition-colors"
            >
              Start fresh
            </button>
          )}
        </div>

        {confirmStep === 1 && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 p-4 space-y-3">
            <p className="text-xs font-semibold text-rose-200 leading-relaxed">
              Confirmation 1 of 2: Starting fresh will replace your local
              workspace with a new empty workspace. Export raw data first if you
              want to keep a copy.
            </p>
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={acknowledgedBackup}
                onChange={(e) => setAcknowledgedBackup(e.target.checked)}
                className="rounded border-slate-600"
              />
              <span>
                I exported my raw data (or accept replacing my current workspace).
              </span>
            </label>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmStep(0)}
                className="h-8 px-3 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!acknowledgedBackup}
                onClick={() => setConfirmStep(2)}
                className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold"
              >
                Continue to final confirmation
              </button>
            </div>
          </div>
        )}

        {confirmStep === 2 && (
          <div className="rounded-xl border border-rose-500 bg-rose-950/60 p-4 space-y-3">
            <p className="text-xs font-bold text-white leading-relaxed">
              Final Confirmation (2 of 2): Are you completely sure you want to
              overwrite your stored workspace data and start fresh?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmStep(0)}
                className="h-8 px-3 rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                Keep my existing data
              </button>
              <button
                type="button"
                onClick={onStartFresh}
                className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Confirm: Replace & Start Fresh
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const hasIdb = isIndexedDbAvailable();
  const [loadResult, setLoadResult] = useState<WorkspaceLoadResult | null>(() =>
    hasIdb ? null : loadWorkspaceData()
  );

  useEffect(() => {
    if (!hasIdb) return;
    let active = true;
    void loadWorkspaceDataAsync().then((res) => {
      if (active) {
        setLoadResult(res);
      }
    });
    return () => {
      active = false;
    };
  }, [hasIdb]);

  if (!loadResult) {
    return (
      <div className="min-h-dvh w-full flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
        Opening workspace…
      </div>
    );
  }

  if (!loadResult.ok) {
    return (
      <WorkspaceRecoveryScreen
        failure={loadResult}
        onRetry={() => {
          if (hasIdb) {
            void loadWorkspaceDataAsync().then((res) => setLoadResult(res));
          } else {
            setLoadResult(loadWorkspaceData());
          }
        }}
        onStartFresh={() => {
          if (hasIdb) {
            void startFreshWorkspaceAsync().then((fresh) =>
              setLoadResult({
                ok: true,
                data: fresh.data,
                unreadableNoteIds: [],
                initialSaveResult: fresh.saveResult,
                storageEngine: 'indexeddb',
              })
            );
          } else {
            const fresh = startFreshWorkspace();
            setLoadResult({
              ok: true,
              data: fresh.data,
              unreadableNoteIds: [],
              initialSaveResult: fresh.saveResult,
              storageEngine: 'localStorage',
            });
          }
        }}
      />
    );
  }

  return <AppWorkspace initialLoadResult={loadResult} />;
}

function AppWorkspace({
  initialLoadResult,
}: {
  initialLoadResult: SuccessfulLoadResult;
}) {
  const initialWorkspace = initialLoadResult.data;

  const [workspace, setWorkspace] = useState<JivanlekhWorkspaceData>(
    () => initialWorkspace
  );
  const [storageSaveErrors, setStorageSaveErrors] = useState<StorageErrorMap>(
    (): StorageErrorMap => {
      const next: StorageErrorMap = {};
      if (
        initialLoadResult.initialSaveResult &&
        !initialLoadResult.initialSaveResult.ok
      ) {
        next.workspace = initialLoadResult.initialSaveResult;
      }
      if (initialLoadResult.migrationFailed && initialLoadResult.migrationNotice) {
        next['IndexedDB Migration'] = {
          ok: false,
          error: initialLoadResult.migrationNotice,
          quotaExceeded: false,
          bytesWritten: 0,
        };
      }
      return next;
    }
  );
  const setStorageErrorForLabel = useCallback(
    (label: string, result: StorageWriteResult) => {
      setStorageSaveErrors((prev) =>
        setStorageErrorEntry(prev, label, result)
      );
    },
    []
  );
  const clearStorageErrorForLabel = useCallback((label: string) => {
    setStorageSaveErrors((prev) => clearStorageErrorEntry(prev, label));
  }, []);
  const [syncRules, setSyncRules] = useState<SyncRulesConfig>(() => {
    capturePendingJivanlekhCloudMigrationSync();
    return loadSyncRules();
  });
  const [backupRules, setBackupRules] = useState<BackupRulesConfig>(() =>
    loadBackupRules()
  );
  const [providers, setProviders] = useState<
    Record<ConcreteProviderId, ProviderConnectionState>
  >(() => loadProviderStates());
  const [backupRuntimePassword, setBackupRuntimePassword] = useState('');
  const backupRuntimePasswordRef = useRef(backupRuntimePassword);
  backupRuntimePasswordRef.current = backupRuntimePassword;
  const [scheduledBackupWaitingForPassword, setScheduledBackupWaitingForPassword] =
    useState(false);
  const scheduledBackupLockRef = useRef(false);
  const scheduledBackupStartedAtRef = useRef(0);
  const scheduledBackupFailuresRef = useRef(0);
  const [scheduledBackupGoogleAuthDests, setScheduledBackupGoogleAuthDests] =
    useState<Array<'gdrive'>>([]);
  const [reconnectingGoogleForBackup, setReconnectingGoogleForBackup] =
    useState(false);
  const [scheduledBackupFailureBanner, setScheduledBackupFailureBanner] =
    useState<ScheduledBackupFailureBannerState | null>(null);
  const [scheduledBackupConditionStatus, setScheduledBackupConditionStatus] =
    useState<'Waiting for Wi-Fi' | 'Waiting for charger' | 'Waiting for network' | null>(
      null
    );
  // Passphrase is kept strictly in React memory for the active session — never stored in sessionStorage/localStorage
  const [syncRuntimePassword, setSyncRuntimePassword] = useState<string>('');
  const syncRuntimePasswordRef = useRef(syncRuntimePassword);
  syncRuntimePasswordRef.current = syncRuntimePassword;

  // Navigation & Responsive states
  const [activeSection, setActiveSection] = useState<ActiveNavSection>(
    () => initialWorkspace.settings?.defaultHomepage ?? 'all_notes'
  );
  const [appLocked, setAppLocked] = useState<boolean>(() =>
    Boolean(
      initialWorkspace.settings?.appLockEnabled &&
        (initialWorkspace.settings?.appLockPinHash ||
          initialWorkspace.settings?.appLockPin)
    )
  );
  const appLockedRef = useRef(appLocked);
  appLockedRef.current = appLocked;
  const [unlockPinDraft, setUnlockPinDraft] = useState('');
  const [unlockPinError, setUnlockPinError] = useState<string | null>(null);
  const [unlockVerifying, setUnlockVerifying] = useState(false);
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(
    null
  );
  const [selectedTagName, setSelectedTagName] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<NoteColorId | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(
    () => initialWorkspace.notes.find((n) => !n.deletedAt)?.id ?? null
  );
  const [openTabNoteIds, setOpenTabNoteIds] = useState<string[]>(() => {
    const first = initialWorkspace.notes.find((n) => !n.deletedAt)?.id;
    return first ? [first] : [];
  });
  const [draftNote, setDraftNote] = useState<NoteItem | null>(null);
  const draftNoteRef = useRef<NoteItem | null>(null);
  draftNoteRef.current = draftNote;
  const [newlyCreatedNoteId, setNewlyCreatedNoteId] = useState<string | null>(
    null
  );
  const [sortBy, setSortBy] = useState<NoteSortOrder>(() => {
    const saved = initialWorkspace.settings?.noteSortBy;
    return saved === 'created' || saved === 'title' || saved === 'updated'
      ? saved
      : 'updated';
  });
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(() =>
    initialWorkspace.settings?.noteSortDirection === 'asc' ? 'asc' : 'desc'
  );
  const [focusMode, setFocusMode] = useState(false);
  const [mobileShowEditor, setMobileShowEditor] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Sync / Backup runtime UI states
  const [runtimeStatus, setRuntimeStatus] = useState<SyncRuntimeStatus>('idle');
  const [syncLocked, setSyncLocked] = useState(false);
  const [lastGlobalSyncAt, setLastGlobalSyncAt] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(
    () => initialLoadResult.migrationNotice ?? null
  );
  const [backupFeedback, setBackupFeedback] =
    useState<BackupFeedbackState | null>(null);
  const [backupStorageWarning, setBackupStorageWarning] = useState<string | null>(null);
  const [syncingProviderId, setSyncingProviderId] =
    useState<ConcreteProviderId | null>(null);
  const [backingUpDestId, setBackingUpDestId] =
    useState<BackupDestinationId | null>(null);
  const [preparingBackupStorage, setPreparingBackupStorage] = useState(false);
  const snapshotMigrationPromiseRef = useRef<Promise<unknown> | null>(null);

  const awaitStartupSnapshotMigration = useCallback(async () => {
    const pending = snapshotMigrationPromiseRef.current;
    if (!pending) {
      await waitForLegacySnapshotMigration();
      return;
    }
    let done = false;
    let delayTimer: number | null = null;
    if (hasLegacySnapshotsToMigrate()) {
      setPreparingBackupStorage(true);
      setStatusNote('Preparing backup storage…');
    } else {
      delayTimer = window.setTimeout(() => {
        delayTimer = null;
        if (!done) {
          setPreparingBackupStorage(true);
          setStatusNote('Preparing backup storage…');
        }
      }, 400);
    }
    try {
      await pending;
      await waitForLegacySnapshotMigration();
    } finally {
      done = true;
      if (delayTimer !== null) {
        window.clearTimeout(delayTimer);
        delayTimer = null;
      }
      if (!snapshotMigrationPromiseRef.current) {
        setPreparingBackupStorage(false);
        setStatusNote((prev) =>
          prev === 'Preparing backup storage…' ? null : prev
        );
      }
    }
  }, []);

  useEffect(() => {
    try {
      // Remove any legacy stored sync passphrase from browser storage
      sessionStorage.removeItem('jivanlekh_sync_passphrase_v1');
      localStorage.removeItem('jivanlekh_sync_passphrase_v1');
    } catch {
      // Ignore storage access issues
    }
    cleanupLegacySubscriptionStorage();
    void requestPersistentStorage();
    let mounted = true;
    let settled = false;
    let delayTimer: number | null = null;

    if (hasLegacySnapshotsToMigrate()) {
      setPreparingBackupStorage(true);
    } else {
      delayTimer = window.setTimeout(() => {
        delayTimer = null;
        if (mounted && !settled) {
          setPreparingBackupStorage(true);
        }
      }, 400);
    }

    const migrationPromise = migrateLegacySnapshotsToStore().finally(() => {
      settled = true;
      if (delayTimer !== null) {
        window.clearTimeout(delayTimer);
        delayTimer = null;
      }
      if (snapshotMigrationPromiseRef.current === migrationPromise) {
        snapshotMigrationPromiseRef.current = null;
      }
      if (mounted) {
        setPreparingBackupStorage(false);
        setStatusNote((prev) =>
          prev === 'Preparing backup storage…' ? null : prev
        );
      }
    });
    snapshotMigrationPromiseRef.current = migrationPromise;
    void import('./lib/providers').then((m) =>
      m.compactLegacyRemoteVaultMirrors()
    );
    void migrationPromise
      .then(async () => {
        if (!mounted) return;
        const { migrateLegacyJivanlekhCloudAtStartup } = await import(
          './lib/legacyCloudMigration'
        );
        if (!mounted) return;
        const legacyRes = await migrateLegacyJivanlekhCloudAtStartup({
          getCurrentWorkspace: () => workspaceRef.current,
          applyMergedWorkspace: (merged) => {
            setWorkspace(recheckUnreadableNotesInMemory(merged));
          },
          syncPassphrase: syncRuntimePasswordRef.current,
          onSyncRulesUpdated: (rules) => {
            syncRulesRef.current = rules;
            setSyncRules(rules);
          },
          onBackupRulesUpdated: (rules) => {
            backupRulesRef.current = rules;
            setBackupRules(rules);
          },
          onProvidersUpdated: (nextProviders) => {
            providersRef.current = nextProviders;
            setProviders(nextProviders);
          },
        });
        if (mounted && legacyRes.notice) {
          setStatusNote(legacyRes.notice);
        }
      })
      .catch(() => {
        // Non-fatal: migration flag stays unset so startup can retry
      });
    return () => {
      mounted = false;
      if (delayTimer !== null) {
        window.clearTimeout(delayTimer);
        delayTimer = null;
      }
    };
  }, []);

  const gdriveConnected = Boolean(providers.gdrive?.connected);
  const gdriveAccessToken = providers.gdrive?.credentials?.accessToken ?? null;
  const gdriveMigrationReady = gdriveConnected && Boolean(gdriveAccessToken);
  const prevGdriveMigrationReadyRef = useRef<boolean>(gdriveMigrationReady);

  // Automatic non-interactive retry once per launch when Google connection becomes active while migration is pending
  useEffect(() => {
    const wasReady = prevGdriveMigrationReadyRef.current;
    prevGdriveMigrationReadyRef.current = gdriveMigrationReady;
    if (wasReady || !gdriveMigrationReady) return;
    if (isLegacyJivanlekhCloudMigrated() || !hasPendingLegacyCloudMigration()) {
      return;
    }
    let cancelled = false;
    void import('./lib/legacyCloudMigration')
      .then(({ retryLegacyCloudMigrationOnGoogleSignIn }) => {
        if (cancelled) return null;
        return retryLegacyCloudMigrationOnGoogleSignIn({
          getCurrentWorkspace: () => workspaceRef.current,
          applyMergedWorkspace: (merged) => {
            setWorkspace(recheckUnreadableNotesInMemory(merged));
          },
          syncPassphrase: syncRuntimePasswordRef.current,
          getAccessToken: () => gdriveAccessToken,
          onSyncRulesUpdated: (rules) => {
            syncRulesRef.current = rules;
            setSyncRules(rules);
          },
          onBackupRulesUpdated: (rules) => {
            backupRulesRef.current = rules;
            setBackupRules(rules);
          },
          onProvidersUpdated: (nextProviders) => {
            providersRef.current = nextProviders;
            setProviders(nextProviders);
          },
        });
      })
      .then((res) => {
        if (!cancelled && res?.notice) {
          setStatusNote(res.notice);
        }
      })
      .catch(() => {
        // Keep pending state untouched if retry throws unexpectedly
      });
    return () => {
      cancelled = true;
    };
  }, [gdriveMigrationReady, gdriveAccessToken]);

  // Automatically migrate any existing legacy plaintext appLockPin to a salted PBKDF2 hash on startup
  useEffect(() => {
    const legacyPin = workspace.settings?.appLockPin;
    if (!legacyPin) return;
    let cancelled = false;
    void hashAppLockPin(legacyPin)
      .then((hashed) => {
        if (cancelled) return;
        setWorkspace((prev) => {
          if (!prev.settings?.appLockPin) return prev;
          return {
            ...prev,
            settings: {
              ...prev.settings,
              appLockPinHash: prev.settings.appLockPinHash ?? hashed,
              appLockPin: undefined,
            },
          };
        });
      })
      .catch(() => {
        // Keep existing state untouched if WebCrypto fails
      });
    return () => {
      cancelled = true;
    };
  }, [workspace.settings?.appLockPin]);

  // Modals
  const [syncRulesOpen, setSyncRulesOpen] = useState(false);
  const [backupRulesOpen, setBackupRulesOpen] = useState(false);
  const [connectingProvider, setConnectingProvider] =
    useState<ConcreteProviderId | null>(null);
  const [restoreDestId, setRestoreDestId] =
    useState<BackupDestinationId | null>(null);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [deleteWorkspaceTarget, setDeleteWorkspaceTarget] =
    useState<WorkspaceSpaceItem | null>(null);
  const [pendingDeleteNoteIds, setPendingDeleteNoteIds] = useState<
    string[] | null
  >(null);
  const [editorHeaderSlotEl, setEditorHeaderSlotEl] =
    useState<HTMLDivElement | null>(null);
  const [noteListHeaderSlotEl, setNoteListHeaderSlotEl] =
    useState<HTMLDivElement | null>(null);
  const [pageHeaderSlotEl, setPageHeaderSlotEl] =
    useState<HTMLDivElement | null>(null);
  const [noteListSelectActive, setNoteListSelectActive] = useState(false);
  const [noteListDockPage, setNoteListDockPage] = useState<
    'calendar' | 'tags' | 'notebooks' | 'pinned' | 'starred' | null
  >(null);

  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const [markMomentOpen, setMarkMomentOpen] = useState(false);
  const [journalInitialDateKey, setJournalInitialDateKey] = useState<string | null>(null);
  const dayNotesMigrationRanRef = useRef(false);
  const searchIndexRef = useRef(createIncrementalSearchIndex());
  const prevNotesRef = useRef<NoteItem[]>([]);
  const indexedNotesRef = useRef<NoteItem[]>([]);
  const indexPauseTimerRef = useRef<number | null>(null);
  const prevMetaIndexRef = useRef<MetadataIndex | null>(null);
  const prevMetaNotesRef = useRef<NoteItem[]>([]);
  const [indexRevision, setIndexRevision] = useState(0);
  const [isSecondaryTabOpen, setIsSecondaryTabOpen] = useState(
    () =>
      typeof globalThis !== 'undefined' &&
      Boolean((globalThis as { __jlSecondaryTab?: boolean }).__jlSecondaryTab)
  );

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | null = null;
    void import('./lib/tabGuard').then(({ startTabGuard }) => {
      if (cancelled) return;
      const handle = startTabGuard((secondary) => {
        setIsSecondaryTabOpen(secondary);
        if (secondary) {
          appLog.warn('app', 'TAB_GUARD_SECONDARY', 'JivanLekh is open in another tab');
        }
      });
      dispose = handle.dispose;
    });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);

  const anyModalOpen = Boolean(
    syncRulesOpen ||
      backupRulesOpen ||
      connectingProvider ||
      restoreDestId ||
      themePickerOpen ||
      deleteWorkspaceTarget ||
      pendingDeleteNoteIds ||
      quickLogOpen ||
      markMomentOpen
  );

  const isTopLevelDrawerPage =
    !mobileShowEditor &&
    (activeSection === 'all_notes' ||
      activeSection === 'favorites' ||
      activeSection === 'journal' ||
      activeSection === 'day_notes');

  useDrawerSwipe({
    isOpen: sidebarOpen,
    setIsOpen: setSidebarOpen,
    disabled: focusMode || appLocked || anyModalOpen,
    allowThumbZone: isTopLevelDrawerPage,
    disableBackButton: true,
  });

  // Keep refs fresh for async sync / backup handlers
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const syncRulesRef = useRef(syncRules);
  syncRulesRef.current = syncRules;
  const backupRulesRef = useRef(backupRules);
  backupRulesRef.current = backupRules;
  const providersRef = useRef(providers);
  providersRef.current = providers;
  const syncLockRef = useRef(false);
  const syncLockAcquiredAtRef = useRef(0);
  const [safeModeActive, setSafeModeActive] = useState<boolean>(() =>
    isSafeModeActive()
  );
  const [selfTestProblemBanner, setSelfTestProblemBanner] = useState(false);
  const [autosaveRetryBanner, setAutosaveRetryBanner] = useState(false);
  const lastSyncedHashByProviderRef = useRef<Partial<Record<ConcreteProviderId, string>>>({});
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(min-width: 768px)').matches
      : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setIsDesktopViewport(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  interface NavSnapshot {
    activeSection: ActiveNavSection;
    selectedNotebookId: string | null;
    selectedTagName: string | null;
    selectedColor: NoteColorId | null;
  }

  const [navHistory, setNavHistory] = useState<NavSnapshot[]>([]);
  const [settingsSubSection, setSettingsSubSection] = useState<
    import('./components/SettingsView').SettingsSectionId | null
  >(null);

  const isSameSnapshot = (a: NavSnapshot, b: NavSnapshot) =>
    a.activeSection === b.activeSection &&
    a.selectedNotebookId === b.selectedNotebookId &&
    a.selectedTagName === b.selectedTagName &&
    a.selectedColor === b.selectedColor;

  const discardDraftIfActive = useCallback(() => {
    editorFlushRef.current?.();
    const activeDraft = draftNoteRef.current;
    if (!activeDraft) return;
    draftNoteRef.current = null;
    setDraftNote(null);
    setSelectedNoteId((cur) => (cur === activeDraft.id ? null : cur));
  }, []);

  const [pendingFocusBlockLink, setPendingFocusBlockLink] = useState<{
    noteId: string;
    linkId?: string;
    nonce: number;
  } | null>(null);
  const pendingIncomingNoteTargetRef = useRef<{
    noteId: string;
    linkId?: string;
  } | null>(null);
  const incomingFocusNonceRef = useRef(1);
  const lastHandledIncomingKeyRef = useRef<{ key: string; ts: number }>({
    key: '',
    ts: 0,
  });
  const [shellToastMsg, setShellToastMsg] = useState<string | null>(null);
  const shellToastTimerRef = useRef<number | null>(null);
  const showShellToast = useCallback((msg: string) => {
    setShellToastMsg(msg);
    if (shellToastTimerRef.current !== null) {
      window.clearTimeout(shellToastTimerRef.current);
    }
    shellToastTimerRef.current = window.setTimeout(() => {
      shellToastTimerRef.current = null;
      setShellToastMsg((cur) => (cur === msg ? null : cur));
    }, 3000);
  }, []);

  const openNoteTarget = useCallback(
    (target: { noteId: string; linkId?: string }) => {
      const dedupeKey = `${target.noteId}|${target.linkId ?? ''}`;
      const now = Date.now();
      if (
        lastHandledIncomingKeyRef.current.key === dedupeKey &&
        now - lastHandledIncomingKeyRef.current.ts < 800
      ) {
        return;
      }
      lastHandledIncomingKeyRef.current = { key: dedupeKey, ts: now };

      const currentWs = workspaceRef.current;
      if (appLockedRef.current && currentWs.settings?.appLockEnabled) {
        pendingIncomingNoteTargetRef.current = target;
        return;
      }

      const found = currentWs.notes.find((n) => n.id === target.noteId);
      if (!found) {
        showShellToast('Note not found.');
        return;
      }
      if (found.deletedAt) {
        setActiveSection('bin');
        setSidebarOpen(false);
        setMobileShowEditor(false);
        showShellToast('This note is in Trash/Bin. Restore it to view or edit.');
        return;
      }

      discardDraftIfActive();
      const targetWsId = found.workspaceId || DEFAULT_WORKSPACE_ID;
      const activeWsList = (currentWs.workspaces ?? []).filter((w) => !w.deletedAt);
      const currentWsId =
        currentWs.settings?.activeWorkspaceId &&
        activeWsList.some((w) => w.id === currentWs.settings.activeWorkspaceId)
          ? currentWs.settings.activeWorkspaceId
          : (activeWsList[0]?.id ?? DEFAULT_WORKSPACE_ID);
      if (targetWsId !== currentWsId && activeWsList.some((w) => w.id === targetWsId)) {
        const nowIso = new Date().toISOString();
        setWorkspace((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            activeWorkspaceId: targetWsId,
            updatedAt: nowIso,
          },
        }));
      }

      setActiveSection('all_notes');
      setSelectedNotebookId(null);
      setSelectedTagName(null);
      setSelectedColor(null);
      setSettingsSubSection(null);
      setSidebarOpen(false);
      setSelectedNoteId(found.id);
      setOpenTabNoteIds((prev) =>
        prev.includes(found.id) ? prev : [...prev.slice(-11), found.id]
      );
      setMobileShowEditor(true);

      if (target.linkId) {
        incomingFocusNonceRef.current += 1;
        setPendingFocusBlockLink({
          noteId: found.id,
          linkId: target.linkId,
          nonce: incomingFocusNonceRef.current,
        });
      } else {
        setPendingFocusBlockLink(null);
      }
    },
    [discardDraftIfActive, showShellToast]
  );

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | null = null;
    void import('./lib/incomingDeepLink')
      .then(({ registerIncomingDeepLinks }) => {
        if (cancelled) return;
        cleanup = registerIncomingDeepLinks((target) => {
          openNoteTarget(target);
        });
      })
      .catch(() => {
        // Ignore deep-link bridge registration failure
      });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [openNoteTarget]);

  const navigateTo = useCallback(
    (next: Partial<NavSnapshot> & { activeSection: ActiveNavSection }) => {
      discardDraftIfActive();
      autosaveControllerRef.current?.flush();
      const current: NavSnapshot = {
        activeSection,
        selectedNotebookId,
        selectedTagName,
        selectedColor,
      };
      const isUtilityTarget =
        next.activeSection === 'sync_backup' ||
        next.activeSection === 'settings' ||
        next.activeSection === 'bin' ||
        next.activeSection === 'reminders' ||
        next.activeSection === 'notebooks_manager' ||
        next.activeSection === 'tags_manager' ||
        next.activeSection === 'knowledge_graph' ||
        next.activeSection === 'day_notes';

      const resolved: NavSnapshot = {
        activeSection: next.activeSection,
        selectedNotebookId:
          next.activeSection === 'notebook'
            ? next.selectedNotebookId ?? null
            : isUtilityTarget
              ? selectedNotebookId
              : null,
        selectedTagName:
          next.activeSection === 'tag'
            ? next.selectedTagName ?? null
            : isUtilityTarget
              ? selectedTagName
              : null,
        selectedColor:
          next.activeSection === 'color'
            ? next.selectedColor ?? null
            : isUtilityTarget
              ? selectedColor
              : null,
      };

      if (!isSameSnapshot(current, resolved)) {
        setNavHistory((prev) => {
          const last = prev[prev.length - 1];
          if (last && isSameSnapshot(last, current)) return prev;
          return [...prev.slice(-24), current];
        });
      }

      setActiveSection(resolved.activeSection);
      setSelectedNotebookId(resolved.selectedNotebookId);
      setSelectedTagName(resolved.selectedTagName);
      setSelectedColor(resolved.selectedColor);
      setSettingsSubSection(null);
      setMobileShowEditor(false);
    },
    [
      activeSection,
      selectedNotebookId,
      selectedTagName,
      selectedColor,
      discardDraftIfActive,
    ]
  );

  const handleNavigateBack = useCallback(() => {
    discardDraftIfActive();
    autosaveControllerRef.current?.flush();
    if (activeSection === 'settings' && settingsSubSection !== null) {
      if (
        settingsSubSection === 'about_privacy' ||
        settingsSubSection === 'about_notices' ||
        settingsSubSection === 'about_changelog' ||
        settingsSubSection === 'about_perf' ||
        settingsSubSection === 'about_diagnostics'
      ) {
        setSettingsSubSection('about');
      } else {
        setSettingsSubSection(null);
      }
      return;
    }
    const current: NavSnapshot = {
      activeSection,
      selectedNotebookId,
      selectedTagName,
      selectedColor,
    };
    const nextStack = [...navHistory];
    let target: NavSnapshot | undefined;
    while (nextStack.length > 0) {
      const candidate = nextStack.pop();
      if (candidate && !isSameSnapshot(candidate, current)) {
        target = candidate;
        break;
      }
    }

    if (target) {
      setNavHistory(nextStack);
      setActiveSection(target.activeSection);
      setSelectedNotebookId(target.selectedNotebookId);
      setSelectedTagName(target.selectedTagName);
      setSelectedColor(target.selectedColor);
      setMobileShowEditor(false);
      return;
    }

    setNavHistory([]);
    if (activeSection !== 'all_notes') {
      setActiveSection('all_notes');
      setSelectedNotebookId(null);
      setSelectedTagName(null);
      setSelectedColor(null);
      setMobileShowEditor(false);
    }
  }, [
    activeSection,
    selectedNotebookId,
    selectedTagName,
    selectedColor,
    navHistory,
    settingsSubSection,
    discardDraftIfActive,
  ]);

  // Centralized Android back button & browser/PWA popstate handler (full LIFO priority chain)
  const androidBackStateRef = useRef<{
    onBack: () => boolean;
    canGoBack: () => boolean;
    onExitHint: (msg: string) => void;
  }>({
    onBack: () => false,
    canGoBack: () => false,
    onExitHint: () => {},
  });
  androidBackStateRef.current = {
    onBack: () => {
      if (appLocked && workspace.settings?.appLockEnabled) {
        return false;
      }
      if (sidebarOpen) {
        setSidebarOpen(false);
        return true;
      }
      if (quickLogOpen) {
        setQuickLogOpen(false);
        return true;
      }
      if (markMomentOpen) {
        setMarkMomentOpen(false);
        return true;
      }
      if (syncRulesOpen) {
        setSyncRulesOpen(false);
        return true;
      }
      if (backupRulesOpen) {
        setBackupRulesOpen(false);
        return true;
      }
      if (connectingProvider) {
        setConnectingProvider(null);
        return true;
      }
      if (restoreDestId) {
        setRestoreDestId(null);
        return true;
      }
      if (themePickerOpen) {
        setThemePickerOpen(false);
        return true;
      }
      if (deleteWorkspaceTarget) {
        setDeleteWorkspaceTarget(null);
        return true;
      }
      if (pendingDeleteNoteIds) {
        setPendingDeleteNoteIds(null);
        return true;
      }
      if (tryDismissOpenDomOverlay()) {
        return true;
      }
      if (noteListSelectActive) {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
        );
        return true;
      }
      if (focusMode) {
        setFocusMode(false);
        return true;
      }
      if (mobileShowEditor && !isDesktopViewport) {
        discardDraftIfActive();
        autosaveControllerRef.current?.flush();
        setMobileShowEditor(false);
        return true;
      }
      if (noteListDockPage !== null) {
        setNoteListDockPage(null);
        return true;
      }
      if (
        (activeSection === 'settings' && settingsSubSection !== null) ||
        activeSection !== 'all_notes' ||
        navHistory.length > 0
      ) {
        handleNavigateBack();
        return true;
      }
      return false;
    },
    canGoBack: () => {
      if (appLocked && workspace.settings?.appLockEnabled) return false;
      return Boolean(
        sidebarOpen ||
          anyModalOpen ||
          noteListSelectActive ||
          focusMode ||
          (mobileShowEditor && !isDesktopViewport) ||
          noteListDockPage !== null ||
          activeSection !== 'all_notes' ||
          settingsSubSection !== null ||
          navHistory.length > 0
      );
    },
    onExitHint: (msg: string) => {
      showShellToast(msg);
    },
  };

  const androidBackHandleRef = useRef<ReturnType<typeof attachAndroidBackController> | null>(null);
  useEffect(() => {
    const handle = attachAndroidBackController({
      onBack: () => androidBackStateRef.current.onBack(),
      canGoBack: () => androidBackStateRef.current.canGoBack(),
      onExitHint: (msg) => androidBackStateRef.current.onExitHint(msg),
    });
    androidBackHandleRef.current = handle;
    return () => {
      androidBackHandleRef.current = null;
      handle.dispose();
    };
  }, []);

  useEffect(() => {
    androidBackHandleRef.current?.syncDepth();
  }, [
    appLocked,
    workspace.settings?.appLockEnabled,
    sidebarOpen,
    anyModalOpen,
    noteListSelectActive,
    focusMode,
    mobileShowEditor,
    isDesktopViewport,
    noteListDockPage,
    activeSection,
    settingsSubSection,
    navHistory.length,
  ]);

  // Persist workspace (debounced 600 ms quiet / 3 s max wait) & flush on background/unload/pause/before-quit
  const hasMountedWorkspacePersistRef = useRef(false);
  const flushNextSaveImmediatelyRef = useRef(false);
  const editorFlushRef = useRef<(() => void) | null>(null);
  const handleRegisterEditorFlush = useCallback((fn: (() => void) | null) => {
    editorFlushRef.current = fn;
  }, []);
  const bulkEditActiveRef = useRef(false);
  const [bulkEditPauseTick, setBulkEditPauseTick] = useState(0);
  const handleBulkActivityChange = useCallback((active: boolean) => {
    bulkEditActiveRef.current = active;
    if (!active) {
      setBulkEditPauseTick((t) => t + 1);
      autosaveControllerRef.current?.schedule(workspaceRef.current);
    }
  }, []);
  const autosaveControllerRef = useRef<WorkspaceAutosaveController | null>(null);
  if (!autosaveControllerRef.current) {
    autosaveControllerRef.current = createWorkspaceAutosaveController({
      beforeFlush: () => {
        editorFlushRef.current?.();
      },
      saveFn: (data, flushOpts) =>
        saveWorkspaceData(data, {
          spoolForClose: flushOpts?.spoolForClose,
          onAsyncResult: (asyncRes) => {
            if (!asyncRes.ok) {
              setStorageErrorForLabel('workspace', asyncRes);
            } else {
              recordAutosaveSuccess();
              setAutosaveRetryBanner(false);
              clearStorageErrorForLabel('workspace');
            }
          },
        }),
      onResult: (res) => {
        if (!res.ok) {
          setStorageErrorForLabel('workspace', res);
          scheduleAutosaveRetryTimer(() => {
            const retryRes = saveWorkspaceData(workspaceRef.current);
            if (retryRes.ok) {
              clearStorageErrorForLabel('workspace');
              setAutosaveRetryBanner(false);
            }
            return retryRes.ok;
          });
        } else {
          recordAutosaveSuccess();
          setAutosaveRetryBanner(false);
          clearStorageErrorForLabel('workspace');
        }
      },
    });
  }

  const flushPendingWorkspaceSave = useCallback(() => {
    editorFlushRef.current?.();
    autosaveControllerRef.current?.flush();
  }, []);

  const handleNoteListProfilerRender = useCallback(
    (
      _id: string,
      phase: 'mount' | 'update' | 'nested-update',
      actualDuration: number
    ) => {
      recordPerfTiming('render:NoteList', actualDuration, phase);
    },
    []
  );

  // Subscribe to Safe mode, register self-heal handlers, run stuck-lock watchdog, and auto self-test
  useEffect(() => {
    setSafeModeActive(isSafeModeActive());
    const unsubSafeMode = subscribeSafeMode((active) => {
      setSafeModeActive(active);
    });

    registerSelfHealHandlers({
      releaseSyncLock: () => {
        if (!syncLockRef.current) return false;
        syncLockRef.current = false;
        syncLockAcquiredAtRef.current = 0;
        setSyncingProviderId(null);
        setRuntimeStatus('idle');
        return true;
      },
      showAutosaveFailureBanner: () => {
        setAutosaveRetryBanner(true);
      },
      clearSnapshotStoreLock: () => {
        resetSnapshotListLockForHeal();
        return true;
      },
      resetScheduledBackupFlag: () => {
        if (!scheduledBackupLockRef.current) return false;
        scheduledBackupLockRef.current = false;
        scheduledBackupStartedAtRef.current = 0;
        return true;
      },
      clearDerivedCaches: () => {
        clearNotePreviewCache();
        clearNoteProgressCache();
        clearNoteMetadataCache();
        clearSearchDocCache();
        void import('./lib/providers').then((m) => {
          m.clearWorkspaceHashCache();
        });
        return true;
      },
      onSafeModeChange: (active) => {
        setSafeModeActive(active);
      },
    });

    const watchdogId = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (!syncLockRef.current && !scheduledBackupLockRef.current) return;
      const now = Date.now();
      if (
        syncLockRef.current &&
        syncLockAcquiredAtRef.current > 0 &&
        now - syncLockAcquiredAtRef.current > SYNC_LOCK_STUCK_MS
      ) {
        void triggerSelfHeal('sync_lock_stuck');
      }
      if (
        scheduledBackupLockRef.current &&
        scheduledBackupStartedAtRef.current > 0 &&
        now - scheduledBackupStartedAtRef.current > SCHEDULED_BACKUP_STUCK_MS
      ) {
        void triggerSelfHeal('scheduled_backup_stuck');
      }
    }, 30_000);

    const selfTestTimer = window.setTimeout(() => {
      if (document.visibilityState === 'hidden') return;
      void import('./lib/selfTest').then(
        ({ recordSelfTestReport, runSelfTest, shouldRunAutoSelfTest }) => {
          if (!shouldRunAutoSelfTest(APP_VERSION).shouldRun) return;
          void runSelfTest({
            isSyncLockFree: () => !syncLockRef.current,
          }).then((report) => {
            recordSelfTestReport(report, APP_VERSION);
            if (!report.passed) {
              setSelfTestProblemBanner(true);
            }
          });
        }
      );
    }, 2_500);

    const cancelPrefetch = scheduleIdlePrefetch([
      { id: 'route:editor', run: () => import('./components/NoteEditor') },
      { id: 'route:journal', run: () => import('./components/JournalView') },
      { id: 'route:reminders', run: () => import('./components/RemindersView') },
      { id: 'route:settings', run: () => import('./components/SettingsView') },
      { id: 'route:sync', run: () => import('./components/SyncBackupPanel') },
      { id: 'route:bin', run: () => import('./components/TrashBinView') },
      { id: 'route:taxonomy', run: () => import('./components/NotebooksTagsManagerView') },
      { id: 'route:graph', run: () => import('./components/KnowledgeGraphView') },
    ]);

    return () => {
      unsubSafeMode();
      window.clearInterval(watchdogId);
      window.clearTimeout(selfTestTimer);
      cancelPrefetch();
    };
  }, []);

  useEffect(() => {
    if (!hasMountedWorkspacePersistRef.current) {
      hasMountedWorkspacePersistRef.current = true;
      return;
    }
    const ctrl = autosaveControllerRef.current;
    if (!ctrl) return;
    ctrl.schedule(workspace);
    if (flushNextSaveImmediatelyRef.current) {
      flushNextSaveImmediatelyRef.current = false;
      ctrl.flush();
    }
  }, [workspace]);

  useEffect(() => {
    const ctrl = autosaveControllerRef.current;
    if (!ctrl) return;
    return attachAutosaveLifecycleListeners(ctrl);
  }, []);

  useEffect(() => {
    const res = saveSyncRules(syncRules);
    if (!res.ok) {
      setStorageErrorForLabel('Sync rules', res);
    } else {
      clearStorageErrorForLabel('Sync rules');
    }
  }, [syncRules, setStorageErrorForLabel, clearStorageErrorForLabel]);

  useEffect(() => {
    if (
      !syncRules.syncEncryptionEnabled ||
      isSyncKeyVerified(syncRules.syncSalt)
    ) {
      setSyncLocked(false);
    }
  }, [syncRules, syncRuntimePassword]);

  useEffect(() => {
    const res = saveBackupRules(backupRules);
    if (!res.ok) {
      setStorageErrorForLabel('Backup rules', res);
    } else {
      clearStorageErrorForLabel('Backup rules');
    }
  }, [backupRules, setStorageErrorForLabel, clearStorageErrorForLabel]);

  useEffect(() => {
    const res = saveProviderStates(providers);
    if (!res.ok) {
      setStorageErrorForLabel('Provider states', res);
    } else {
      clearStorageErrorForLabel('Provider states');
    }
  }, [providers, setStorageErrorForLabel, clearStorageErrorForLabel]);

  useEffect(() => {
    const unsubFail = subscribeStorageFailures((failure) => {
      setStorageErrorForLabel(failure.label, {
        ok: false,
        error: failure.message,
        quotaExceeded: failure.quotaExceeded,
        bytesWritten: 0,
      });
    });
    const unsubClear = subscribeStorageFailureClears((label) => {
      clearStorageErrorForLabel(label);
    });
    return () => {
      unsubFail();
      unsubClear();
    };
  }, [setStorageErrorForLabel, clearStorageErrorForLabel]);

  // Apply built-in theme skin (Warm Cream default), mode (light/dark/amoled), and stitch level
  const effectiveThemeConfig = useMemo(
    () => resolveEffectiveThemeConfig(workspace.settings),
    [
      workspace.settings?.theme,
      workspace.settings?.themePresetId,
      workspace.settings?.skinId,
      workspace.settings?.themeMode,
      workspace.settings?.headingFont,
      workspace.settings?.stitchLevel,
      workspace.settings?.customAccentColor,
    ]
  );

  const activePalette = useMemo(() => {
    const presetId =
      workspace.settings?.themePresetId ??
      (workspace.settings?.theme === 'dark' ? 'dark-default' : 'warm-sepia');
    return getThemePaletteById(presetId);
  }, [workspace.settings?.themePresetId, workspace.settings?.theme]);

  const theme: 'light' | 'dark' =
    effectiveThemeConfig.mode === 'light' ? 'light' : 'dark';
  const compactNoteList = Boolean(workspace.settings?.compactNoteList);
  const indicatorStyle = normalizeIndicatorStyle(
    workspace.settings?.indicatorStyle
  );
  const listDateStyle = normalizeListDateStyle(
    workspace.settings?.listDateStyle
  );
  const readOnlyByDefault = workspace.settings?.readOnlyByDefault !== false;

  useEffect(() => {
    applyThemePaletteToDocument(activePalette);
    applySkinToDocument(effectiveThemeConfig);
    return watchSystemThemeChanges(() => {
      applySkinToDocument(effectiveThemeConfig);
    });
  }, [activePalette, effectiveThemeConfig]);

  useEffect(() => {
    setIssueContext({
      page: activeSection,
      viewMode: compactNoteList ? 'compact' : 'brief',
      skin: effectiveThemeConfig.skinId,
      mode: effectiveThemeConfig.mode,
    });
  }, [activeSection, compactNoteList, effectiveThemeConfig.skinId, effectiveThemeConfig.mode]);

  useEffect(() => {
    recordBreadcrumb(`open ${activeSection}`, 'nav');
  }, [activeSection]);

  useEffect(() => {
    return registerPageHeaderSupportHandlers({
      onMarkMoment: () => {
        recordBreadcrumb('open Mark moment', 'menu');
        setMarkMomentOpen(true);
      },
      onReportProblem: () => {
        recordBreadcrumb('open Diagnostics', 'menu');
        setSettingsSubSection('about_diagnostics');
        navigateTo({ activeSection: 'settings' });
      },
    });
  }, [navigateTo]);

  useEffect(() => {
    applyPerformanceModeToDocument(workspace.settings?.performanceMode ?? 'auto');
  }, [workspace.settings?.performanceMode]);

  useEffect(() => {
    setAppTimeFormat(workspace.settings?.dateFormat === '24h' ? '24h' : '12h');
  }, [workspace.settings?.dateFormat]);

  useEffect(() => {
    applyAppLogoFavicon(workspace.settings?.appLogoId);
  }, [workspace.settings?.appLogoId]);

  // Helper: Perform Silent LWW Sync on a given provider
  const performProviderSync = useCallback(
    async (providerId: ConcreteProviderId, isManual: boolean) => {
      if (syncLockRef.current) return;
      if (
        isSecondaryBackupOnlyProvider(providerId) ||
        isProviderComingSoon(providerId)
      ) {
        setRuntimeStatus('error');
        setStatusNote(
          `${getProviderName(providerId)} is secondary backup only and cannot sync.`
        );
        return;
      }
      const targetProvider = providersRef.current[providerId];
      if (!targetProvider?.connected) return;

      const encryptionEnabled = Boolean(
        syncRulesRef.current.syncEncryptionEnabled
      );
      const lockedSyncSalt = syncRulesRef.current.syncSalt || null;
      if (encryptionEnabled && !isSyncKeyVerified(lockedSyncSalt)) {
        setSyncLocked(true);
        setRuntimeStatus('paused');
        setStatusNote('Sync is locked. Enter your sync passphrase');
        if (isManual) {
          setSyncRulesOpen(true);
        }
        return;
      }

      if (!isManual) {
        const netOk = await checkNetworkAllowed(syncRulesRef.current.network);
        if (!netOk) {
          setRuntimeStatus('paused');
          setStatusNote('Paused · Waiting for Wi-Fi network');
          return;
        }
      }

      flushPendingWorkspaceSave();
      syncLockRef.current = true;
      syncLockAcquiredAtRef.current = Date.now();
      appLog.info('sync', 'SYNC_START', 'Sync started', {
        manual: isManual ? 1 : 0,
      });
      setRuntimeStatus('syncing');
      setSyncingProviderId(providerId);
      setStatusNote(null);

      try {
        const [
          {
            computeWorkspaceChangeSignature,
            pullWorkspaceFromProvider,
            pushWorkspaceToProvider,
          },
          { ensureGoogleAccessToken, connectGoogleAccount },
        ] = await Promise.all([
          import('./lib/providers'),
          import('./lib/googleAuth'),
        ]);

        const isGoogleProvider = providerId === 'gdrive';

        let activeProviderSnapshot = targetProvider;
        if (isGoogleProvider) {
          const token = await ensureGoogleAccessToken(
            isManual,
            targetProvider.accountLabel
          );
          if (!token) {
            setRuntimeStatus('idle');
            setStatusNote('Google Drive needs quick re-auth · Click Sync');
            setProviders((prev) => ({
              ...prev,
              [providerId]: {
                ...prev[providerId],
                lastError: null,
              },
            }));
            return;
          }
          activeProviderSnapshot = {
            ...targetProvider,
            credentials: {
              ...(targetProvider.credentials ?? {}),
              accessToken: token,
            },
          };
        }

        const runtimePass = syncRuntimePasswordRef.current.trim();
        let activeSyncSalt = syncRulesRef.current.syncSalt || null;
        let activeSyncKeyCheck = syncRulesRef.current.syncKeyCheck ?? null;
        if (
          encryptionEnabled &&
          !runtimePass &&
          !isSyncKeyVerified(activeSyncSalt)
        ) {
          setSyncLocked(true);
          setRuntimeStatus('paused');
          setStatusNote('Sync is locked. Enter your sync passphrase');
          if (isManual) {
            setSyncRulesOpen(true);
          }
          return;
        }
        const activeSyncPassphrase = runtimePass || undefined;
        const pushSyncPassphrase = encryptionEnabled ? runtimePass : undefined;

        const runSyncAttempt = async (providerArg: ProviderConnectionState) => {
          const currentLocal = workspaceRef.current;
          const localHash = computeWorkspaceChangeSignature(currentLocal);

          // STEP 1 & 2: PULL & DECRYPT
          let pullResult;
          try {
            pullResult = await pullWorkspaceFromProvider(
              providerArg,
              currentLocal,
              activeSyncPassphrase
            );
          } catch (pullErr) {
            if (pullErr instanceof SyncRemoteDamagedError) {
              throw pullErr;
            }
            // PULL-FAILURE ABORT PATH: never merge and never push; keep local data untouched
            if (pullErr instanceof SyncDecryptError) {
              clearSyncKeyCache();
            }
            throw pullErr;
          }

          const remote = pullResult?.workspace ?? null;

          const pulledKeyCheck =
            pullResult?.remoteSyncKeyCheck ?? pullResult?.createdSyncKeyCheck;
          if (
            (pullResult?.adoptedSyncSalt &&
              pullResult.adoptedSyncSalt !== syncRulesRef.current.syncSalt) ||
            (pulledKeyCheck && !syncRulesRef.current.syncKeyCheck)
          ) {
            if (pullResult?.adoptedSyncSalt) {
              activeSyncSalt = pullResult.adoptedSyncSalt;
            }
            if (pulledKeyCheck) {
              activeSyncKeyCheck = pulledKeyCheck;
            }
            const nextRules: SyncRulesConfig = {
              ...syncRulesRef.current,
              syncSalt: activeSyncSalt,
              syncKeyCheck: activeSyncKeyCheck,
            };
            syncRulesRef.current = nextRules;
            setSyncRules(nextRules);
          }

          // STEP 3: MERGE
          let merged = currentLocal;
          let remoteHash: string | null = null;
          let remoteChanged = true;

          if (remote) {
            remoteHash = computeWorkspaceChangeSignature(remote);
            merged = mergeJivanlekhData(currentLocal, remote);
            const mergedHash = computeWorkspaceChangeSignature(merged);
            if (mergedHash !== localHash) {
              setWorkspace(recheckUnreadableNotesInMemory(merged));
            }
            remoteChanged = mergedHash !== remoteHash;
          }

          const finalHash = computeWorkspaceChangeSignature(merged);
          const alreadySyncedLocally =
            lastSyncedHashByProviderRef.current[providerId] === finalHash;

          if (!isManual && remote && !remoteChanged) {
            lastSyncedHashByProviderRef.current[providerId] = finalHash;
            return;
          }
          if (!isManual && alreadySyncedLocally && !remoteChanged) {
            return;
          }

          // STEP 4: PUSH GUARD + PUSH
          if (encryptionEnabled) {
            assertSyncKeyVerifiedForPush(activeSyncSalt);
          }

          const pushRes = await pushWorkspaceToProvider(providerArg, merged, {
            syncPassphrase: pushSyncPassphrase,
            syncSalt: activeSyncSalt,
            syncKeyCheck: activeSyncKeyCheck,
            encryptionEnabled,
          });
          if (
            (pushRes.syncSaltUsed &&
              pushRes.syncSaltUsed !== syncRulesRef.current.syncSalt) ||
            (pushRes.syncKeyCheckUsed && !syncRulesRef.current.syncKeyCheck)
          ) {
            if (pushRes.syncSaltUsed) {
              activeSyncSalt = pushRes.syncSaltUsed;
            }
            if (pushRes.syncKeyCheckUsed) {
              activeSyncKeyCheck = pushRes.syncKeyCheckUsed;
            }
            const nextRules: SyncRulesConfig = {
              ...syncRulesRef.current,
              syncSalt: activeSyncSalt,
              syncKeyCheck: activeSyncKeyCheck,
            };
            syncRulesRef.current = nextRules;
            setSyncRules(nextRules);
          }
          lastSyncedHashByProviderRef.current[providerId] = finalHash;
        };

        try {
          await runSyncAttempt(activeProviderSnapshot);
        } catch (firstErr) {
          if (firstErr instanceof SyncRemoteDamagedError) {
            throw firstErr;
          }
          // Never treat a pull decrypt failure as a Google auth error; abort sync cycle immediately
          if (firstErr instanceof SyncDecryptError) {
            clearSyncKeyCache();
            throw firstErr;
          }
          const msg =
            firstErr instanceof Error ? firstErr.message.toLowerCase() : '';
          const isGoogleAuthError =
            isGoogleProvider &&
            isManual &&
            (msg.includes('expired') ||
              msg.includes('re-authorize') ||
              msg.includes('401') ||
              msg.includes('sign in with google'));
          if (!isGoogleAuthError) {
            throw firstErr;
          }
          const refreshed = await connectGoogleAccount(
            targetProvider.accountLabel
          );
          const refreshedProvider: ProviderConnectionState = {
            ...activeProviderSnapshot,
            accountLabel: refreshed.email,
            credentials: {
              ...(activeProviderSnapshot.credentials ?? {}),
              accountLabel: refreshed.email,
              accessToken: refreshed.accessToken,
            },
          };
          setProviders((prev) => ({
            ...prev,
            [providerId]: {
              ...prev[providerId],
              connected: true,
              accountLabel: refreshed.email,
              lastError: null,
              credentials: refreshedProvider.credentials,
            },
          }));
          await runSyncAttempt(refreshedProvider);
        }

        const syncedAt = new Date().toISOString();
        setProviders((prev) => ({
          ...prev,
          [providerId]: {
            ...prev[providerId],
            lastSyncedAt: syncedAt,
            lastError: null,
          },
        }));
        setLastGlobalSyncAt(syncedAt);
        setRuntimeStatus('synced');
        setStatusNote(null);
        appLog.info('sync', 'SYNC_OK', 'Sync completed', {
          manual: isManual ? 1 : 0,
        });
      } catch (err) {
        if (err instanceof SyncDecryptError) {
          clearSyncKeyCache();
          syncRuntimePasswordRef.current = '';
          setSyncRuntimePassword('');
          appLog.warn('sync', 'SYNC_DECRYPT_FAIL', 'Sync passphrase mismatch');
          if (!isManual) {
            setSyncLocked(true);
            setRuntimeStatus('paused');
            setStatusNote('Sync is locked. Enter your sync passphrase');
            return;
          }
        }
        if (
          !isManual &&
          err instanceof Error &&
          err.message === SYNC_KEY_NOT_VERIFIED_MESSAGE
        ) {
          appLog.warn('sync', 'SYNC_LOCKED', 'Sync waiting for passphrase');
          setSyncLocked(true);
          setRuntimeStatus('paused');
          setStatusNote('Sync is locked. Enter your sync passphrase');
          return;
        }
        const msg =
          err instanceof SyncDecryptError
            ? SYNC_DECRYPT_MISMATCH_MESSAGE
            : err instanceof Error
              ? err.message
              : 'Sync interrupted cleanly';
        appLog.error('sync', 'SYNC_FAIL', msg, {
          manual: isManual ? 1 : 0,
        });
        setProviders((prev) => ({
          ...prev,
          [providerId]: {
            ...prev[providerId],
            lastError: msg,
          },
        }));
        setRuntimeStatus('error');
        setStatusNote(msg);
      } finally {
        syncLockRef.current = false;
        syncLockAcquiredAtRef.current = 0;
        setSyncingProviderId(null);
      }
    },
    []
  );

  // Active Auto-Sync Trigger
  const handleTriggerSyncNow = useCallback(
    async (isManual = true) => {
      const activeId = syncRulesRef.current.activeProvider;
      if (activeId === 'none') {
        if (
          isManual &&
          syncRulesRef.current.syncEncryptionEnabled &&
          !isSyncKeyVerified(syncRulesRef.current.syncSalt)
        ) {
          setSyncLocked(true);
          setRuntimeStatus('paused');
          setStatusNote('Sync is locked. Enter your sync passphrase');
          setSyncRulesOpen(true);
        }
        return;
      }
      await performProviderSync(activeId, isManual);
    },
    [performProviderSync]
  );

  // Manual One-Tap Backup for Individual Destination
  const handleBackupDestination = useCallback(
    async (destinationId: BackupDestinationId) => {
      flushPendingWorkspaceSave();
      setBackingUpDestId(destinationId);
      setBackupFeedback(null);

      const formatHHmm = (iso: string): string => {
        const dt = new Date(iso);
        if (Number.isNaN(dt.getTime())) return iso;
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
      };

      const isGoogleDest = destinationId === 'gdrive';
      const isGoogleExpiredError = (msg: string): boolean => {
        const low = msg.toLowerCase();
        return (
          low.includes('expired') ||
          low.includes('re-authorize') ||
          low.includes('reconnect') ||
          low.includes('401') ||
          low.includes('unauthorized') ||
          low.includes('invalid_grant') ||
          low.includes('access token')
        );
      };

      try {
        await awaitStartupSnapshotMigration();
        const rules = backupRulesRef.current;
        const normalizedPass = normalizeBackupPassword(
          backupRuntimePasswordRef.current
        );
        if (rules.encryptionEnabled && !normalizedPass) {
          throw new Error('Enter your backup password to continue');
        }

        const [
          {
            computeWorkspaceChangeSignature,
            createBackupSnapshotForDestination,
          },
          { ensureGoogleAccessToken, connectGoogleAccount },
        ] = await Promise.all([
          import('./lib/providers'),
          import('./lib/googleAuth'),
        ]);

        let providerState =
          destinationId !== 'local_device'
            ? providersRef.current[destinationId]
            : undefined;

        if (isGoogleDest) {
          const token = await ensureGoogleAccessToken(
            true,
            providerState?.accountLabel
          );
          if (token && providerState) {
            providerState = {
              ...providerState,
              credentials: {
                ...(providerState.credentials ?? {}),
                accessToken: token,
              },
            };
          }
        }

        const runBackup = (ps?: ProviderConnectionState) =>
          createBackupSnapshotForDestination(destinationId, workspaceRef.current, {
            encryptionEnabled: rules.encryptionEnabled,
            encryptionPassword: normalizedPass,
            encryptionRequired: rules.encryptionEnabled,
            providerState: ps,
          });

        let result;
        try {
          result = await runBackup(providerState);
        } catch (firstErr) {
          const firstMsg = firstErr instanceof Error ? firstErr.message : '';
          if (!isGoogleDest || !isGoogleExpiredError(firstMsg)) {
            throw firstErr;
          }
          let refreshed;
          try {
            refreshed = await connectGoogleAccount(providerState?.accountLabel);
          } catch {
            throw new Error('Google login expired, tap to reconnect');
          }
          const refreshedState: ProviderConnectionState | undefined = providerState
            ? {
                ...providerState,
                accountLabel: refreshed.email,
                credentials: {
                  ...(providerState.credentials ?? {}),
                  accountLabel: refreshed.email,
                  accessToken: refreshed.accessToken,
                },
              }
            : undefined;
          if (refreshedState) {
            setProviders((prev) => ({
              ...prev,
              [destinationId]: {
                ...prev[destinationId],
                connected: true,
                accountLabel: refreshed.email,
                lastError: null,
                credentials: refreshedState.credentials,
              },
            }));
          }
          result = await runBackup(refreshedState);
        }

        const { record: snap, snapshotStorageWarning } = result;
        const nowIso = snap.createdAt;
        const destName = getProviderName(destinationId);
        const timeStr = formatHHmm(nowIso);
        const successMessage = `Backed up at ${timeStr} to ${destName} (${snap.filename})`;

        const currentSig = computeWorkspaceChangeSignature(workspaceRef.current);
        setBackupRules((prev) => ({
          ...prev,
          lastBackupAt: nowIso,
          lastContentHash: currentSig,
        }));

        if (destinationId !== 'local_device') {
          setProviders((prev) => ({
            ...prev,
            [destinationId]: {
              ...prev[destinationId],
              lastBackupAt: nowIso,
              lastBackupFilename: snap.filename,
              lastError: null,
            },
          }));
        }

        if (snapshotStorageWarning) {
          setBackupStorageWarning(snapshotStorageWarning);
          setStatusNote(`${successMessage} — ${snapshotStorageWarning}`);
          setBackupFeedback({
            kind: 'warning',
            message: `${successMessage}. ${snapshotStorageWarning}`,
            destinationId,
            timestamp: nowIso,
          });
        } else {
          setBackupStorageWarning(null);
          setStatusNote(successMessage);
          setBackupFeedback({
            kind: 'success',
            message: successMessage,
            destinationId,
            timestamp: nowIso,
          });
        }
        appLog.info('backup', 'BACKUP_MANUAL_OK', 'Manual backup completed', {
          local: destinationId === 'local_device' ? 1 : 0,
          warning: snapshotStorageWarning ? 1 : 0,
        });
      } catch (err) {
        const rawMsg =
          err instanceof Error ? err.message : 'Snapshot backup failed.';
        const needsGoogleReconnect =
          isGoogleDest && isGoogleExpiredError(rawMsg);
        const finalMsg = needsGoogleReconnect
          ? 'Google login expired, tap to reconnect'
          : rawMsg;
        appLog.error('backup', 'BACKUP_MANUAL_FAIL', finalMsg, {
          local: destinationId === 'local_device' ? 1 : 0,
          needsAuth: needsGoogleReconnect ? 1 : 0,
        });

        if (destinationId !== 'local_device') {
          setProviders((prev) => ({
            ...prev,
            [destinationId]: {
              ...prev[destinationId],
              lastError: finalMsg,
            },
          }));
        }
        setStatusNote(finalMsg);
        setBackupFeedback({
          kind: 'error',
          message: finalMsg,
          destinationId,
          needsGoogleReconnect,
          timestamp: new Date().toISOString(),
        });
      } finally {
        setBackingUpDestId(null);
      }
    },
    [backupRuntimePassword, awaitStartupSnapshotMigration]
  );

  // Multi-Destination Scheduled Backup Runner
  const handleRunScheduledBackups = useCallback(async () => {
    const rules = backupRulesRef.current;
    if (rules.schedule === 'manual' || rules.enabledDestinations.length === 0) {
      scheduledBackupFailuresRef.current = 0;
      setScheduledBackupWaitingForPassword(false);
      setScheduledBackupConditionStatus(null);
      setScheduledBackupGoogleAuthDests([]);
      setScheduledBackupFailureBanner(null);
      return;
    }

    const normalizedPass = normalizeBackupPassword(
      backupRuntimePasswordRef.current
    );
    if (rules.encryptionEnabled && !normalizedPass) {
      setScheduledBackupWaitingForPassword(true);
      setStatusNote(
        'Scheduled backup is waiting. Enter your backup password.'
      );
      return;
    }

    if (
      typeof globalThis !== 'undefined' &&
      Boolean((globalThis as { __jlSecondaryTab?: boolean }).__jlSecondaryTab)
    ) {
      return;
    }
    if (scheduledBackupLockRef.current) return;
    scheduledBackupLockRef.current = true;
    const backupStartMs = Date.now();
    scheduledBackupStartedAtRef.current = backupStartMs;
    beginPerfContext('backup', 'serialize', 5000);
    appLog.info('backup', 'BACKUP_SCHEDULED_START', 'Scheduled backup started');
    setScheduledBackupWaitingForPassword(false);
    let backupSizeBytes = 0;
    let outcomeLogged = false;
    let backupWorkerMod: typeof import('./lib/backupWorkerClient') | null = null;
    const logBackupOutcome = (
      ok: boolean,
      reason: string,
      extra?: Record<string, number>
    ) => {
      if (outcomeLogged) return;
      outcomeLogged = true;
      if (backupWorkerMod) {
        backupWorkerMod.logScheduledBackupOutcome(
          ok,
          reason,
          backupStartMs,
          backupSizeBytes,
          rules.enabledDestinations.length,
          extra
        );
      } else {
        appLog[ok ? 'info' : 'error'](
          'backup',
          ok ? 'BACKUP_SCHEDULED_OK' : 'BACKUP_SCHEDULED_FAILED',
          reason.slice(0, 200),
          {
            durationMs: Math.max(0, Date.now() - backupStartMs),
            sizeBytes: backupSizeBytes,
            ...(extra ?? {}),
          }
        );
      }
    };

    const isGoogleTokenError = (msg: string): boolean => {
      const low = msg.toLowerCase();
      return (
        low.includes('expired') ||
        low.includes('re-authorize') ||
        low.includes('reconnect') ||
        low.includes('401') ||
        low.includes('unauthorized') ||
        low.includes('invalid_grant') ||
        low.includes('access token')
      );
    };

    try {
      backupWorkerMod = await import('./lib/backupWorkerClient');
      backupWorkerMod.markScheduledBackupStarted(rules.enabledDestinations, backupStartMs);
      await awaitStartupSnapshotMigration();
      const netOk = await checkNetworkAllowed(rules.network);
      if (!netOk) {
        const msg =
          rules.network === 'wifi_only'
            ? 'Waiting for Wi-Fi'
            : 'Waiting for network';
        setScheduledBackupConditionStatus(msg);
        setStatusNote(msg);
        logBackupOutcome(true, 'skipped:offline', { skipped: 1 });
        return;
      }

      const powerOk = await checkChargingAllowed(rules.onlyWhileCharging);
      if (!powerOk) {
        setScheduledBackupConditionStatus('Waiting for charger');
        setStatusNote('Waiting for charger');
        logBackupOutcome(true, 'skipped:charger', { skipped: 1 });
        return;
      }

      setScheduledBackupConditionStatus(null);

      flushPendingWorkspaceSave();
      const [
        {
          computeWorkspaceChangeSignature,
          createBackupSnapshotForDestination,
        },
        { getGoogleAccessToken },
      ] = await Promise.all([
        import('./lib/providers'),
        import('./lib/googleAuth'),
      ]);

      const currentHash = computeWorkspaceChangeSignature(workspaceRef.current);
      if (rules.onlyIfChanged && rules.lastContentHash === currentHash) {
        scheduledBackupFailuresRef.current = 0;
        setScheduledBackupFailureBanner(null);
        setScheduledBackupGoogleAuthDests([]);
        setBackupRules((prev) => ({
          ...prev,
          nextScheduledBackupAt: computeNextBackupAt(
            prev.schedule,
            prev.dailyTime
          ),
        }));
        logBackupOutcome(true, 'skipped:unchanged', { skipped: 1 });
        return;
      }

      const hasPrimary = hasConnectedPrimaryProvider(providersRef.current);
      let anySucceeded = false;
      let firstWarning: string | null = null;
      const failures: ScheduledBackupFailureItem[] = [];
      const googleAuthNeededDests: Array<'gdrive'> = [];

      for (const dest of rules.enabledDestinations) {
        const destName = getProviderName(dest);
        if (isProviderComingSoon(dest)) {
          failures.push({
            destinationId: dest,
            name: destName,
            reason: 'Uploads are coming soon',
          });
          continue;
        }
        if (isSecondaryBackupOnlyProvider(dest) && !hasPrimary) {
          failures.push({
            destinationId: dest,
            name: destName,
            reason: 'Connect a primary backup provider first',
          });
          continue;
        }
        if (dest !== 'local_device' && !providersRef.current[dest]?.connected) {
          failures.push({
            destinationId: dest,
            name: destName,
            reason: 'Not connected',
          });
          continue;
        }

        let providerState =
          dest !== 'local_device' ? providersRef.current[dest] : undefined;

        if (dest === 'gdrive') {
          const token = getGoogleAccessToken();
          if (!token) {
            googleAuthNeededDests.push(dest);
            failures.push({
              destinationId: dest,
              name: destName,
              reason: 'Google sign-in required',
            });
            setProviders((prev) => ({
              ...prev,
              [dest]: {
                ...prev[dest],
                lastError: 'Scheduled backup needs Google sign-in',
              },
            }));
            continue;
          }
          if (providerState) {
            providerState = {
              ...providerState,
              credentials: {
                ...(providerState.credentials ?? {}),
                accessToken: token,
              },
            };
          }
        }

        try {
          const res = await createBackupSnapshotForDestination(
            dest,
            workspaceRef.current,
            {
              encryptionEnabled: rules.encryptionEnabled,
              encryptionPassword: normalizedPass,
              encryptionRequired: rules.encryptionEnabled,
              providerState,
              useWorker: true,
              compact: true,
            }
          );
          backupSizeBytes += res.record.sizeBytes || 0;
          anySucceeded = true;
          if (dest !== 'local_device') {
            setProviders((prev) => ({
              ...prev,
              [dest]: {
                ...prev[dest],
                lastBackupAt: res.record.createdAt,
                lastBackupFilename: res.record.filename,
                lastError: null,
              },
            }));
          }
          if (res.snapshotStorageWarning && !firstWarning) {
            firstWarning = res.snapshotStorageWarning;
          }
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : `Scheduled backup to ${destName} failed.`;
          if (dest === 'gdrive' && isGoogleTokenError(msg)) {
            if (!googleAuthNeededDests.includes(dest)) {
              googleAuthNeededDests.push(dest);
            }
          }
          failures.push({
            destinationId: dest,
            name: destName,
            reason: msg,
          });
          if (dest !== 'local_device') {
            setProviders((prev) => ({
              ...prev,
              [dest]: {
                ...prev[dest],
                lastError: msg,
              },
            }));
          }
        }
      }

      setScheduledBackupGoogleAuthDests(googleAuthNeededDests);

      if (firstWarning) {
        setBackupStorageWarning(firstWarning);
      }

      if (anySucceeded) {
        scheduledBackupFailuresRef.current = 0;
        const nowIso = new Date().toISOString();
        const allSucceeded = failures.length === 0;
        setBackupRules((prev) => ({
          ...prev,
          lastBackupAt: nowIso,
          ...(allSucceeded ? { lastContentHash: currentHash } : {}),
          nextScheduledBackupAt: computeNextBackupAt(
            prev.schedule,
            prev.dailyTime
          ),
        }));

        if (allSucceeded) {
          setScheduledBackupFailureBanner(null);
          setScheduledBackupGoogleAuthDests([]);
          setScheduledBackupConditionStatus(null);
          setStatusNote(
            firstWarning || 'Scheduled backup completed successfully.'
          );
          logBackupOutcome(true, 'ok');
        } else {
          setScheduledBackupFailureBanner({
            kind: 'partial',
            retryDelayMinutes: null,
            failures,
          });
          setStatusNote(
            firstWarning ||
              `Scheduled backup partially failed: ${failures
                .map((f) => `${f.name}: ${f.reason}`)
                .join('; ')}`
          );
          logBackupOutcome(
            true,
            `partial:${failures.map((f) => f.reason).join('; ')}`.slice(0, 120),
            { partial: 1, failedCount: failures.length }
          );
        }
      } else {
        scheduledBackupFailuresRef.current += 1;
        const { nextRetryAt, delayMinutes } = computeScheduledBackupRetryAt(
          scheduledBackupFailuresRef.current
        );
        setBackupRules((prev) => ({
          ...prev,
          nextScheduledBackupAt: nextRetryAt,
        }));

        const nonGoogleAuthFailures = failures.filter(
          (f) =>
            !(
              f.destinationId === 'gdrive' &&
              googleAuthNeededDests.includes(f.destinationId)
            )
        );
        if (nonGoogleAuthFailures.length > 0) {
          setScheduledBackupFailureBanner({
            kind: 'failed',
            retryDelayMinutes: delayMinutes,
            failures: nonGoogleAuthFailures,
          });
        } else {
          setScheduledBackupFailureBanner(null);
        }

        const failureReason =
          failures.map((f) => `${f.name}: ${f.reason}`).join('; ') ||
          'No destination succeeded';
        if (googleAuthNeededDests.length > 0 && nonGoogleAuthFailures.length === 0) {
          setStatusNote('Scheduled backup needs Google sign-in');
          logBackupOutcome(false, 'google_auth_required', {
            retryDelayMinutes: delayMinutes,
            failedCount: failures.length,
          });
        } else {
          setStatusNote(
            `Scheduled backup failed (retrying in ${delayMinutes} min): ${failureReason}`
          );
          logBackupOutcome(false, failureReason, {
            retryDelayMinutes: delayMinutes,
            failedCount: failures.length,
          });
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Scheduled backup failed.';
      scheduledBackupFailuresRef.current += 1;
      const { nextRetryAt, delayMinutes } = computeScheduledBackupRetryAt(
        scheduledBackupFailuresRef.current
      );
      setBackupRules((prev) => ({
        ...prev,
        nextScheduledBackupAt: nextRetryAt,
      }));
      setScheduledBackupFailureBanner({
        kind: 'failed',
        retryDelayMinutes: delayMinutes,
        failures: [
          {
            destinationId: rules.enabledDestinations[0] ?? 'local_device',
            name: 'Scheduled backup',
            reason: msg,
          },
        ],
      });
      logBackupOutcome(false, msg, {
        retryDelayMinutes: delayMinutes,
        failures: scheduledBackupFailuresRef.current,
      });
      setStatusNote(
        `Scheduled backup failed (retrying in ${delayMinutes} min): ${msg}`
      );
    } finally {
      if (!outcomeLogged) {
        backupWorkerMod?.clearScheduledBackupInflight();
      }
      scheduledBackupLockRef.current = false;
      scheduledBackupStartedAtRef.current = 0;
    }
  }, [awaitStartupSnapshotMigration]);

  const handleReconnectGoogleForScheduledBackup = useCallback(async () => {
    const dests = scheduledBackupGoogleAuthDests;
    if (dests.length === 0 || reconnectingGoogleForBackup) return;
    setReconnectingGoogleForBackup(true);
    try {
      const { connectGoogleAccount } = await import('./lib/googleAuth');
      const loginHint = providersRef.current[dests[0]]?.accountLabel;
      const session = await connectGoogleAccount(loginHint);
      const nextProviders = { ...providersRef.current };
      for (const destId of dests) {
        const existing = nextProviders[destId];
        if (!existing) continue;
        const label =
          session.email ||
          session.displayName ||
          existing.accountLabel ||
          'Google Drive';
        nextProviders[destId] = {
          ...existing,
          connected: true,
          accountLabel: label,
          lastError: null,
          credentials: {
            ...(existing.credentials ?? {}),
            accountLabel: label,
            accessToken: session.accessToken,
          },
        };
      }
      providersRef.current = nextProviders;
      setProviders(nextProviders);
      setScheduledBackupGoogleAuthDests([]);
      setStatusNote('Google signed in. Running scheduled backup…');
      await handleRunScheduledBackups();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google sign-in failed.';
      setStatusNote(msg);
    } finally {
      setReconnectingGoogleForBackup(false);
    }
  }, [
    scheduledBackupGoogleAuthDests,
    reconnectingGoogleForBackup,
    handleRunScheduledBackups,
  ]);

  // Provider Connection Handlers
  const handleConnectProvider = async (id: ConcreteProviderId) => {
    if (isProviderComingSoon(id)) {
      setStatusNote(`${getProviderName(id)} uploads are coming soon.`);
      return;
    }
    if (id === 'gdrive') {
      try {
        const { connectGoogleAccount } = await import('./lib/googleAuth');
        const session = await connectGoogleAccount(
          providersRef.current[id]?.accountLabel
        );
        const label =
          session.email ||
          session.displayName ||
          'Google Drive';
        setProviders((prev) => ({
          ...prev,
          [id]: {
            ...prev[id],
            connected: true,
            accountLabel: label,
            lastError: null,
            credentials: {
              accountLabel: label,
              accessToken: session.accessToken,
            },
          },
        }));
        setBackupFeedback((prev) =>
          prev && prev.destinationId === id ? null : prev
        );
        setStatusNote(`Connected to ${getProviderName(id)} (${label}).`);
        setSyncRules((prev) =>
          prev.activeProvider === 'none'
            ? { ...prev, activeProvider: id }
            : prev
        );
      } catch (err) {
        const raw = err instanceof Error ? err.message : '';
        setStatusNote(raw || 'Google Drive sign-in cancelled.');
      }
      return;
    }

    setConnectingProvider(id);
  };

  const handleConfirmProviderConnect = (
    providerId: ConcreteProviderId,
    accountLabel: string,
    credentials: ProviderCredentials
  ) => {
    if (isProviderComingSoon(providerId)) return;
    setProviders((prev) => ({
      ...prev,
      [providerId]: {
        ...prev[providerId],
        connected: true,
        accountLabel,
        lastError: null,
        credentials,
      },
    }));
    if (!isSecondaryBackupOnlyProvider(providerId)) {
      setSyncRules((prev) =>
        prev.activeProvider === 'none'
          ? { ...prev, activeProvider: providerId }
          : prev
      );
    }
  };

  const handleDisconnectProvider = async (id: ConcreteProviderId) => {
    if (id === 'gdrive') {
      const { disconnectGoogleAccount } = await import('./lib/googleAuth');
      await disconnectGoogleAccount();
    }

    setProviders((prev) => ({
      ...prev,
      [id]: {
        id,
        connected: false,
        lastSyncedAt: prev[id]?.lastSyncedAt ?? null,
        lastBackupAt: prev[id]?.lastBackupAt ?? null,
        lastBackupFilename: prev[id]?.lastBackupFilename ?? null,
        lastError: null,
      },
    }));

    setSyncRules((prev) =>
      prev.activeProvider === id ? { ...prev, activeProvider: 'none' } : prev
    );
  };

  // Restore / Import Workspace (always saves an automatic safety snapshot first)
  const handleRestoreWorkspace = async (
    restored: JivanlekhWorkspaceData,
    sourceLabel: string,
    mode: 'merge' | 'replace' = 'merge'
  ): Promise<{ safetySnapshotFilename?: string; safetyWarning?: string }> => {
    await awaitStartupSnapshotMigration();
    const safety = await createPreImportSafetySnapshot(workspaceRef.current);
    if (!safety.ok && safety.blocked) {
      const blockMsg =
        safety.warning ||
        'Import blocked: could not seal pre-import safety snapshot.';
      appLog.error('restore', 'RESTORE_BLOCKED', blockMsg);
      setBackupStorageWarning(blockMsg);
      setStatusNote(blockMsg);
      throw new Error(blockMsg);
    }
    if (safety.warning) {
      setBackupStorageWarning(safety.warning);
    }

    cacheAttachmentMetadataPayloads(restored.attachments);
    flushNextSaveImmediatelyRef.current = true;

    if (mode === 'replace') {
      setWorkspace((prev) => {
        const nowIso = new Date().toISOString();
        const incomingSpaces =
          Array.isArray(restored.workspaces) && restored.workspaces.length > 0
            ? restored.workspaces
            : prev.workspaces && prev.workspaces.length > 0
              ? prev.workspaces
              : [
                  {
                    id: DEFAULT_WORKSPACE_ID,
                    name: 'Personal',
                    iconId: 'home',
                    color: 'emerald',
                    createdAt: nowIso,
                    updatedAt: nowIso,
                    deletedAt: null,
                  },
                ];

        const { notebooks, notes } = ensureWorkspaceDefaultNotebooks(
          incomingSpaces,
          Array.isArray(restored.notebooks) ? restored.notebooks : [],
          Array.isArray(restored.notes) ? restored.notes : []
        );

        const replaced: JivanlekhWorkspaceData = {
          schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
          workspaces: incomingSpaces,
          notebooks,
          notes,
          tags: Array.isArray(restored.tags) ? restored.tags : [],
          shortcuts: Array.isArray(restored.shortcuts) ? restored.shortcuts : [],
          attachments: Array.isArray(restored.attachments)
            ? restored.attachments
            : [],
          reminders: Array.isArray(restored.reminders) ? restored.reminders : [],
          settings: restored.settings
            ? preserveLocalDeviceSettings(prev.settings, {
                ...prev.settings,
                ...restored.settings,
              })
            : prev.settings,
          conflicts: Array.isArray(restored.conflicts) ? restored.conflicts : [],
        };
        return recheckUnreadableNotesInMemory(replaced);
      });
      setSelectedNoteId(null);
      setStatusNote(
        `Replaced workspace from ${sourceLabel}${
          safety.ok ? ` (safety snapshot: ${safety.filename})` : ''
        }`
      );
    } else {
      setWorkspace((prev) => {
        const merged = mergeBackupIntoWorkspace(prev, restored);
        const spaces =
          Array.isArray(merged.workspaces) && merged.workspaces.length > 0
            ? merged.workspaces
            : prev.workspaces ?? [];
        const { notebooks, notes } = ensureWorkspaceDefaultNotebooks(
          spaces,
          merged.notebooks,
          merged.notes
        );
        return recheckUnreadableNotesInMemory({
          ...merged,
          workspaces: spaces,
          notebooks,
          notes,
        });
      });
      setStatusNote(
        `Merged backup from ${sourceLabel}${
          safety.ok ? ` (safety snapshot: ${safety.filename})` : ''
        }`
      );
    }

    appLog.info('restore', 'RESTORE_OK', 'Workspace restore completed', {
      replace: mode === 'replace' ? 1 : 0,
      incomingNotes: Array.isArray(restored.notes) ? restored.notes.length : 0,
      safetySnapshot: safety.ok ? 1 : 0,
    });

    return {
      safetySnapshotFilename: safety.ok ? safety.filename : undefined,
      safetyWarning: safety.warning,
    };
  };

  // Derived active workspaces & workspace-scoped collections
  const activeWorkspaces = useMemo(
    () => (workspace.workspaces ?? []).filter((w) => !w.deletedAt),
    [workspace.workspaces]
  );

  const activeWorkspaceId = useMemo(() => {
    const candidate = workspace.settings?.activeWorkspaceId;
    if (candidate && activeWorkspaces.some((w) => w.id === candidate)) {
      return candidate;
    }
    return activeWorkspaces[0]?.id ?? DEFAULT_WORKSPACE_ID;
  }, [workspace.settings?.activeWorkspaceId, activeWorkspaces]);

  // Discard an untouched empty draft whenever the user switches note, workspace, or leaves the notes view
  useEffect(() => {
    if (!draftNote) return;
    const leftNotesView =
      activeSection === 'bin' ||
      activeSection === 'sync_backup' ||
      activeSection === 'reminders' ||
      activeSection === 'settings' ||
      activeSection === 'notebooks_manager' ||
      activeSection === 'tags_manager' ||
      activeSection === 'knowledge_graph' ||
      activeSection === 'day_notes';
    if (
      selectedNoteId !== draftNote.id ||
      draftNote.workspaceId !== activeWorkspaceId ||
      leftNotesView
    ) {
      draftNoteRef.current = null;
      setDraftNote(null);
      if (selectedNoteId === draftNote.id) {
        setSelectedNoteId(null);
      }
    }
  }, [draftNote, selectedNoteId, activeWorkspaceId, activeSection]);

  const workspaceNoteCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of workspace.notes) {
      if (n.deletedAt) continue;
      const wsId = n.workspaceId || DEFAULT_WORKSPACE_ID;
      counts[wsId] = (counts[wsId] ?? 0) + 1;
    }
    return counts;
  }, [workspace.notes]);

  const workspaceNotebookCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const nb of workspace.notebooks) {
      if (nb.deletedAt) continue;
      const wsId = nb.workspaceId || DEFAULT_WORKSPACE_ID;
      counts[wsId] = (counts[wsId] ?? 0) + 1;
    }
    return counts;
  }, [workspace.notebooks]);

  // Derived active & deleted collections (scoped to activeWorkspaceId)
  const activeNotebooks = useMemo(
    () =>
      workspace.notebooks.filter(
        (nb) => !nb.deletedAt && (nb.workspaceId || DEFAULT_WORKSPACE_ID) === activeWorkspaceId
      ),
    [workspace.notebooks, activeWorkspaceId]
  );
  const deletedNotebooks = useMemo(
    () =>
      workspace.notebooks.filter(
        (nb) => Boolean(nb.deletedAt) && (nb.workspaceId || DEFAULT_WORKSPACE_ID) === activeWorkspaceId
      ),
    [workspace.notebooks, activeWorkspaceId]
  );
  const activeNotes = useMemo(
    () =>
      workspace.notes.filter(
        (n) => !n.deletedAt && (n.workspaceId || DEFAULT_WORKSPACE_ID) === activeWorkspaceId
      ),
    [workspace.notes, activeWorkspaceId]
  );

  // One-time verified, crash-resumable Day Notes -> Journal migration after load
  useEffect(() => {
    if (dayNotesMigrationRanRef.current) return;
    dayNotesMigrationRanRef.current = true;
    let cancelled = false;
    void import('./lib/journalMigration')
      .then(({ migrateDayNotesToJournal }) => {
        if (cancelled) return;
        const res = migrateDayNotesToJournal(workspaceRef.current.notes);
        if (
          res.verified &&
          (res.status === 'migrated' || res.status === 'resumed_and_migrated') &&
          res.migratedCount > 0
        ) {
          setWorkspace((prev) => ({
            ...prev,
            notes: res.notes,
          }));
        }
      })
      .catch(() => {
        // Non-fatal: migration can retry next launch
      });
    return () => {
      cancelled = true;
    };
  }, [workspace.notes]);

  // Pause metadata & search index updates (~600ms) while editing only the active note's body
  const effectiveIndexedNotes = useMemo(() => {
    const prev = indexedNotesRef.current;
    if (
      prev.length === 0 ||
      prev.length !== activeNotes.length ||
      !selectedNoteId
    ) {
      indexedNotesRef.current = activeNotes;
      return activeNotes;
    }
    let onlyActiveBodyChanged = true;
    let changedIdx = -1;
    for (let i = 0; i < activeNotes.length; i += 1) {
      if (prev[i] === activeNotes[i]) continue;
      const a = prev[i];
      const b = activeNotes[i];
      if (
        a.id !== b.id ||
        b.id !== selectedNoteId ||
        a.title !== b.title ||
        a.kind !== b.kind ||
        a.dateKey !== b.dateKey ||
        a.locked !== b.locked ||
        a.unreadable !== b.unreadable ||
        a.pinned !== b.pinned ||
        a.favorite !== b.favorite ||
        a.notebookId !== b.notebookId ||
        a.color !== b.color ||
        a.entryType !== b.entryType ||
        a.mood !== b.mood ||
        a.opsDevice !== b.opsDevice ||
        a.opsStatus !== b.opsStatus ||
        a.opsTicket !== b.opsTicket ||
        a.deletedAt !== b.deletedAt ||
        a.tags.join('\0') !== b.tags.join('\0')
      ) {
        onlyActiveBodyChanged = false;
        break;
      }
      changedIdx = i;
    }
    if (!onlyActiveBodyChanged || changedIdx === -1) {
      if (indexPauseTimerRef.current !== null) {
        window.clearTimeout(indexPauseTimerRef.current);
        indexPauseTimerRef.current = null;
      }
      indexedNotesRef.current = activeNotes;
      return activeNotes;
    }
    return prev;
  }, [activeNotes, selectedNoteId, indexRevision]);

  useEffect(() => {
    if (effectiveIndexedNotes === activeNotes) return;
    if (bulkEditActiveRef.current) return;
    if (indexPauseTimerRef.current !== null) {
      window.clearTimeout(indexPauseTimerRef.current);
    }
    const pauseProfile = getTypingPauseProfile();
    let cancelIdle: (() => void) | null = null;
    indexPauseTimerRef.current = window.setTimeout(() => {
      indexPauseTimerRef.current = null;
      cancelIdle = scheduleIdleSlice(() => {
        beginPerfContext('typing-debounced-work', 'render', 1200);
        indexedNotesRef.current = activeNotes;
        setIndexRevision((r) => r + 1);
      }, pauseProfile.idleTimeoutMs);
    }, pauseProfile.pauseMs);
    return () => {
      if (indexPauseTimerRef.current !== null) {
        window.clearTimeout(indexPauseTimerRef.current);
        indexPauseTimerRef.current = null;
      }
      cancelIdle?.();
    };
  }, [activeNotes, effectiveIndexedNotes, bulkEditPauseTick]);

  // Minimal in-memory metadata index (never reads journal bodies for dots or Journal list)
  const metadataIndex = useMemo(() => {
    const prevIdx = prevMetaIndexRef.current;
    const prevNotes = prevMetaNotesRef.current;
    let nextIdx: MetadataIndex;
    if (prevIdx && prevNotes.length === effectiveIndexedNotes.length) {
      let changedCount = 0;
      let changedPos = -1;
      for (let i = 0; i < effectiveIndexedNotes.length; i += 1) {
        if (prevNotes[i] !== effectiveIndexedNotes[i]) {
          changedCount += 1;
          changedPos = i;
          if (changedCount > 1) break;
        }
      }
      if (changedCount === 0) {
        nextIdx = prevIdx;
      } else if (
        changedCount === 1 &&
        prevNotes[changedPos].id === effectiveIndexedNotes[changedPos].id
      ) {
        nextIdx = upsertNoteInMetadataIndex(
          prevIdx,
          effectiveIndexedNotes[changedPos]
        );
      } else {
        nextIdx = getCachedMetadataIndex(effectiveIndexedNotes);
      }
    } else {
      nextIdx = getCachedMetadataIndex(effectiveIndexedNotes);
    }
    prevMetaIndexRef.current = nextIdx;
    prevMetaNotesRef.current = effectiveIndexedNotes;
    return nextIdx;
  }, [effectiveIndexedNotes]);

  // Incremental search index covering normal notes + journal entries.
  // For large workspaces (>200 notes), initial indexing runs in yielding background
  // batches after first paint so the note list appears immediately.
  useEffect(() => {
    const prev = prevNotesRef.current;
    const idx = searchIndexRef.current;
    const needsBulkRebuild =
      prev.length === 0 || Math.abs(effectiveIndexedNotes.length - prev.length) > 10;

    if (needsBulkRebuild && effectiveIndexedNotes.length > 200) {
      const controller = new AbortController();
      const cancelIdle = scheduleIdleSlice(() => {
        void idx
          .rebuildInBatches(effectiveIndexedNotes, {
            batchSize: 120,
            signal: controller.signal,
            shouldPause: () => bulkEditActiveRef.current,
          })
          .then((completed) => {
            if (completed && !controller.signal.aborted) {
              prevNotesRef.current = effectiveIndexedNotes;
            }
          });
      }, 400);
      return () => {
        controller.abort();
        cancelIdle();
      };
    }

    if (needsBulkRebuild) {
      idx.rebuild(effectiveIndexedNotes);
    } else {
      const prevMap = new Map(prev.map((n) => [n.id, n]));
      const nextIds = new Set<string>();
      for (let i = 0; i < effectiveIndexedNotes.length; i++) {
        const n = effectiveIndexedNotes[i];
        nextIds.add(n.id);
        if (prevMap.get(n.id) !== n) {
          idx.upsert(n);
        }
      }
      for (let i = 0; i < prev.length; i++) {
        if (!nextIds.has(prev[i].id)) {
          idx.remove(prev[i].id);
        }
      }
    }
    prevNotesRef.current = effectiveIndexedNotes;
    return undefined;
  }, [effectiveIndexedNotes]);
  const deletedNotes = useMemo(
    () =>
      workspace.notes.filter(
        (n) => Boolean(n.deletedAt) && (n.workspaceId || DEFAULT_WORKSPACE_ID) === activeWorkspaceId
      ),
    [workspace.notes, activeWorkspaceId]
  );
  const activeTags = useMemo(
    () => workspace.tags.filter((t) => !t.deletedAt),
    [workspace.tags]
  );
  const pinnedNotes = useMemo(
    () =>
      activeNotes
        .filter((n) => n.pinned)
        .sort((a, b) => {
          if (
            typeof a.sortIndex === 'number' &&
            typeof b.sortIndex === 'number' &&
            a.sortIndex !== b.sortIndex
          ) {
            return a.sortIndex - b.sortIndex;
          }
          return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
        }),
    [activeNotes]
  );
  const favoriteNotes = useMemo(
    () =>
      activeNotes
        .filter((n) => Boolean(n.favorite))
        .sort((a, b) => {
          if (
            typeof a.sortIndex === 'number' &&
            typeof b.sortIndex === 'number' &&
            a.sortIndex !== b.sortIndex
          ) {
            return a.sortIndex - b.sortIndex;
          }
          return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
        }),
    [activeNotes]
  );
  const activeReminders = useMemo(
    () => (workspace.reminders ?? []).filter((r) => !r.deletedAt),
    [workspace.reminders]
  );
  const deletedReminders = useMemo(
    () => (workspace.reminders ?? []).filter((r) => Boolean(r.deletedAt)),
    [workspace.reminders]
  );

  const notebookCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of activeNotes) {
      if (n.notebookId) {
        counts[n.notebookId] = (counts[n.notebookId] ?? 0) + 1;
      }
      for (const clonedId of n.clonedNotebookIds || []) {
        if (clonedId && clonedId !== n.notebookId) {
          counts[clonedId] = (counts[clonedId] ?? 0) + 1;
        }
      }
    }
    return counts;
  }, [activeNotes]);

  const tagCounts = useMemo(
    () => computeCaseInsensitiveTagCounts(activeNotes),
    [activeNotes]
  );

  const colorCounts = useMemo(() => {
    const counts: Partial<Record<NoteColorId, number>> = {};
    for (const n of activeNotes) {
      const effectiveColor: NoteColorId = n.color || 'gray';
      counts[effectiveColor] = (counts[effectiveColor] ?? 0) + 1;
    }
    return counts;
  }, [activeNotes]);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const visibleNotes = useMemo(() => {
    let base = activeNotes;
    if (activeSection === 'favorites') {
      base = base.filter((n) => Boolean(n.favorite));
    } else if (activeSection === 'notebook' && selectedNotebookId) {
      base = base.filter(
        (n) =>
          n.notebookId === selectedNotebookId ||
          (n.clonedNotebookIds || []).includes(selectedNotebookId)
      );
    } else if (activeSection === 'tag' && selectedTagName) {
      const targetTagKey = normalizeTagKey(selectedTagName);
      base = base.filter((n) =>
        n.tags.some((t) => normalizeTagKey(t) === targetTagKey)
      );
    } else if (activeSection === 'color' && selectedColor) {
      base = base.filter((n) => (n.color || 'gray') === selectedColor);
    }

    const q = deferredSearchQuery.trim().toLowerCase();
    if (q) {
      if (
        prevNotesRef.current !== effectiveIndexedNotes ||
        searchIndexRef.current.docs.size !== effectiveIndexedNotes.length
      ) {
        searchIndexRef.current.rebuild(effectiveIndexedNotes);
        prevNotesRef.current = effectiveIndexedNotes;
      }
      const hitIds = searchIndexRef.current.search(q);
      base = base.filter((n) => hitIds.has(n.id));
    }

    return [...base].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (
        typeof a.sortIndex === 'number' &&
        typeof b.sortIndex === 'number' &&
        a.sortIndex !== b.sortIndex
      ) {
        return a.sortIndex - b.sortIndex;
      }
      const dir = sortDirection === 'asc' ? 1 : -1;
      if (sortBy === 'title') {
        const cmp = (a.title || 'Untitled').localeCompare(b.title || 'Untitled');
        return dir === 1 ? cmp : -cmp;
      }
      if (sortBy === 'created') {
        const cmp = Date.parse(a.createdAt) - Date.parse(b.createdAt);
        return dir === 1 ? cmp : -cmp;
      }
      const cmp = Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
      return dir === 1 ? cmp : -cmp;
    });
  }, [
    activeNotes,
    activeSection,
    selectedNotebookId,
    selectedTagName,
    selectedColor,
    deferredSearchQuery,
    sortBy,
    sortDirection,
  ]);

  const currentNote = useMemo(() => {
    if (draftNote && selectedNoteId === draftNote.id) {
      return draftNote;
    }
    return (
      activeNotes.find((n) => n.id === selectedNoteId) ??
      visibleNotes[0] ??
      null
    );
  }, [draftNote, activeNotes, selectedNoteId, visibleNotes]);

  const defaultNotebookForActiveWorkspace = useMemo(
    () =>
      activeNotebooks.find((nb) => nb.isDefault) ?? activeNotebooks[0] ?? null,
    [activeNotebooks]
  );

  const currentNoteAttachments = useMemo(() => {
    if (!currentNote?.id) return [];
    return workspace.attachments.filter(
      (a) => a.noteId === currentNote.id && !a.deletedAt
    );
  }, [workspace.attachments, currentNote?.id]);

  // Keep currentNote in openTabNoteIds
  useEffect(() => {
    if (!currentNote?.id) return;
    setOpenTabNoteIds((prev) => {
      if (prev.includes(currentNote.id)) return prev;
      return [...prev.slice(-11), currentNote.id];
    });
  }, [currentNote?.id]);

  const handleCloseTab = useCallback(
    (tabNoteId: string, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      flushPendingWorkspaceSave();
      const next = openTabNoteIds.filter((id) => id !== tabNoteId);
      setOpenTabNoteIds(next);
      if (selectedNoteId === tabNoteId) {
        const fallback = next[next.length - 1] ?? null;
        setSelectedNoteId(fallback);
      }
    },
    [flushPendingWorkspaceSave, openTabNoteIds, selectedNoteId]
  );

  const handleOpenOrCreateDayNote = useCallback(
    (isoDate: string) => {
      flushPendingWorkspaceSave();
      const existing = activeNotes.find(
        (n) =>
          (n.kind === 'journal' && n.dateKey === isoDate) ||
          n.dayDate === isoDate ||
          n.title.startsWith(isoDate) ||
          n.tags.some((t) => normalizeTagKey(t) === `day:${isoDate}`)
      );
      if (existing) {
        setSelectedNoteId(existing.id);
        setActiveSection('all_notes');
        setMobileShowEditor(true);
        return;
      }

      const displayDate = formatDate(isoDate);
      const entry = createJournalNoteItem({
        title: `Journal — ${displayDate}`,
        content: '',
        entryType: 'journal',
        dateKey: isoDate,
        notebookId: defaultNotebookForActiveWorkspace?.id ?? null,
        workspaceId: activeWorkspaceId,
        tags: ['journal'],
      });

      setWorkspace((prev) => ({
        ...prev,
        notes: [entry, ...prev.notes],
      }));
      searchIndexRef.current.upsert(entry);
      setSelectedNoteId(entry.id);
      setNewlyCreatedNoteId(entry.id);
      setActiveSection('all_notes');
      setMobileShowEditor(true);
    },
    [activeNotes, activeWorkspaceId, defaultNotebookForActiveWorkspace?.id]
  );

  const handleCreateJournalEntry = useCallback(
    (dateKey?: string) => {
      flushPendingWorkspaceSave();
      const targetKey = dateKey || computeLocalDateKey(new Date());
      const entry = createJournalNoteItem({
        title: '',
        content: '',
        entryType: 'journal',
        dateKey: targetKey,
        notebookId: defaultNotebookForActiveWorkspace?.id ?? null,
        workspaceId: activeWorkspaceId,
        tags: [],
      });
      setWorkspace((prev) => ({
        ...prev,
        notes: [entry, ...prev.notes],
      }));
      searchIndexRef.current.upsert(entry);
      setSelectedNoteId(entry.id);
      setNewlyCreatedNoteId(entry.id);
      setActiveSection('all_notes');
      setMobileShowEditor(true);
    },
    [activeWorkspaceId, defaultNotebookForActiveWorkspace?.id]
  );

  const handleQuickLogSave = useCallback(
    (payload: QuickLogSubmitPayload): { ok: boolean; savedAt?: Date; error?: string } => {
      if (appLocked && workspace.settings?.appLockEnabled) {
        return { ok: false, error: 'Unlock the app before logging.' };
      }
      const now = new Date();
      const entry = createJournalNoteItem({
        title: '',
        content: payload.text,
        entryType: payload.entryType,
        tags: payload.tags,
        notebookId: defaultNotebookForActiveWorkspace?.id ?? null,
        workspaceId: activeWorkspaceId,
        now,
      });
      // Update workspace & incremental search index directly without mounting the editor
      setWorkspace((prev) => ({
        ...prev,
        notes: [entry, ...prev.notes],
      }));
      searchIndexRef.current.upsert(entry);
      return { ok: true, savedAt: now };
    },
    [
      appLocked,
      workspace.settings?.appLockEnabled,
      activeWorkspaceId,
      defaultNotebookForActiveWorkspace?.id,
    ]
  );

  const handleQuickAddSaveAs = useCallback(
    (
      target: QuickAddTarget,
      payload: { text: string; tags: string[] }
    ): { ok: boolean; error?: string } => {
      if (appLocked && workspace.settings?.appLockEnabled) {
        return { ok: false, error: 'Unlock the app before creating an item.' };
      }
      const cleaned = payload.text.trim();
      if (!cleaned) {
        return { ok: false, error: 'Enter text first.' };
      }
      flushPendingWorkspaceSave();
      const now = new Date();
      const nowIso = now.toISOString();
      const baseNotebookId =
        activeSection === 'notebook' && selectedNotebookId
          ? selectedNotebookId
          : (defaultNotebookForActiveWorkspace?.id ?? null);
      const baseTags =
        payload.tags.length > 0
          ? payload.tags
          : activeSection === 'tag' && selectedTagName
            ? [selectedTagName]
            : [];

      let newNote: NoteItem;
      if (target === 'drawing') {
        const title = cleaned.split(/\r?\n/)[0].trim().slice(0, 80) || `Ink Note ${formatDate(now)}`;
        const canvasPayload = {
          title: 'Jeevan Draw',
          visualMode: 'excaliself',
          excaliScene: {
            title: 'Jeevan Draw',
            viewport: { x: 0, y: 0, zoom: 1 },
            showGrid: true,
            snapToGrid: false,
            viewBackgroundColor: 'auto',
            paperPattern: 'dots',
            elements: [],
          },
          viewport: { x: 0, y: 0, zoom: 1 },
          showGrid: true,
          snapToGrid: false,
          items: [],
          edges: [],
        };
        newNote = {
          id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title,
          content: `:::canvas\n${JSON.stringify(canvasPayload)}\n:::\n`,
          workspaceId: activeWorkspaceId,
          notebookId: baseNotebookId,
          tags: baseTags,
          pinned: false,
          favorite: activeSection === 'favorites',
          color: activeSection === 'color' && selectedColor ? selectedColor : 'gray',
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        };
        setAutoFullscreenCanvasNoteId(newNote.id);
      } else if (target === 'checklist') {
        const rawLines = cleaned.includes('\n')
          ? cleaned.split(/\r?\n/)
          : cleaned.split(/,/);
        const items = rawLines
          .map((l) => l.trim().replace(/^[-*+]\s*(\[[ xX]\]\s*)?/, ''))
          .filter(Boolean);
        const body = (items.length > 0 ? items : [cleaned])
          .map((item) => `- [ ] ${item}`)
          .join('\n');
        newNote = {
          id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: items.length > 1 ? `Checklist ${formatDate(now)}` : items[0]?.slice(0, 60) || '',
          content: `${body}\n`,
          workspaceId: activeWorkspaceId,
          notebookId: baseNotebookId,
          tags: baseTags,
          pinned: false,
          favorite: activeSection === 'favorites',
          color: activeSection === 'color' && selectedColor ? selectedColor : 'gray',
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        };
      } else {
        const lines = cleaned.split(/\r?\n/);
        const hasTitleLine = lines.length > 1;
        newNote = {
          id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: hasTitleLine ? lines[0].trim().slice(0, 80) : '',
          content: hasTitleLine ? lines.slice(1).join('\n').trim() : cleaned,
          workspaceId: activeWorkspaceId,
          notebookId: baseNotebookId,
          tags: baseTags,
          pinned: false,
          favorite: activeSection === 'favorites',
          color: activeSection === 'color' && selectedColor ? selectedColor : 'gray',
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
        };
      }

      setWorkspace((prev) => ({
        ...prev,
        notes: [newNote, ...prev.notes],
      }));
      searchIndexRef.current.upsert(newNote);
      setSelectedNoteId(newNote.id);
      setNewlyCreatedNoteId(newNote.id);
      if (
        activeSection === 'bin' ||
        activeSection === 'sync_backup' ||
        activeSection === 'reminders' ||
        activeSection === 'settings' ||
        activeSection === 'journal' ||
        activeSection === 'notebooks_manager' ||
        activeSection === 'tags_manager'
      ) {
        navigateTo({ activeSection: 'all_notes' });
      }
      setMobileShowEditor(true);
      return { ok: true };
    },
    [
      appLocked,
      workspace.settings?.appLockEnabled,
      activeWorkspaceId,
      activeSection,
      selectedNotebookId,
      selectedTagName,
      selectedColor,
      defaultNotebookForActiveWorkspace?.id,
      flushPendingWorkspaceSave,
      navigateTo,
    ]
  );

  const handleOpenJournalForDate = useCallback(
    (dateKey: string) => {
      setJournalInitialDateKey(dateKey);
      navigateTo({ activeSection: 'journal' });
    },
    [navigateTo]
  );

  const handleCreateNote = () => {
    flushPendingWorkspaceSave();
    const now = new Date();
    const nowIso = now.toISOString();
    const fmt = workspace.settings?.defaultTitleFormat?.trim() || '';
    const defaultTitle = fmt
      ? fmt
          .replace(/\$date\$/gi, formatDate(now))
          .replace(/\$time\$/gi, formatTime(now))
      : '';
    const newNote: NoteItem = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: defaultTitle,
      content: '',
      workspaceId: activeWorkspaceId,
      notebookId:
        activeSection === 'notebook' && selectedNotebookId
          ? selectedNotebookId
          : (defaultNotebookForActiveWorkspace?.id ?? null),
      tags: activeSection === 'tag' && selectedTagName ? [selectedTagName] : [],
      pinned: false,
      favorite: activeSection === 'favorites',
      color: activeSection === 'color' && selectedColor ? selectedColor : 'gray',
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    // Hold as an unsaved draft until the user makes any real edit (title, content, tag, or setting)
    draftNoteRef.current = newNote;
    setDraftNote(newNote);
    setSelectedNoteId(newNote.id);
    setNewlyCreatedNoteId(newNote.id);
    if (
      activeSection === 'bin' ||
      activeSection === 'sync_backup' ||
      activeSection === 'reminders' ||
      activeSection === 'settings' ||
      activeSection === 'notebooks_manager' ||
      activeSection === 'tags_manager'
    ) {
      setActiveSection('all_notes');
    }
    setMobileShowEditor(true);
  };

  const [autoFullscreenCanvasNoteId, setAutoFullscreenCanvasNoteId] = useState<string | null>(null);

  const handleCreateInkNote = () => {
    flushPendingWorkspaceSave();
    const now = new Date();
    const nowIso = now.toISOString();
    const canvasPayload = {
      title: 'Jeevan Draw',
      visualMode: 'excaliself',
      excaliScene: {
        title: 'Jeevan Draw',
        viewport: { x: 0, y: 0, zoom: 1 },
        showGrid: true,
        snapToGrid: false,
        viewBackgroundColor: 'auto',
        paperPattern: 'dots',
        elements: [],
      },
      viewport: { x: 0, y: 0, zoom: 1 },
      showGrid: true,
      snapToGrid: false,
      items: [],
      edges: [],
    };
    const newNote: NoteItem = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `Ink Note ${formatDate(now)}`,
      content: `:::canvas\n${JSON.stringify(canvasPayload)}\n:::\n`,
      workspaceId: activeWorkspaceId,
      notebookId:
        activeSection === 'notebook' && selectedNotebookId
          ? selectedNotebookId
          : (defaultNotebookForActiveWorkspace?.id ?? null),
      tags: activeSection === 'tag' && selectedTagName ? [selectedTagName] : [],
      pinned: false,
      favorite: activeSection === 'favorites',
      color: activeSection === 'color' && selectedColor ? selectedColor : 'gray',
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    draftNoteRef.current = newNote;
    setDraftNote(newNote);
    setSelectedNoteId(newNote.id);
    setNewlyCreatedNoteId(newNote.id);
    setAutoFullscreenCanvasNoteId(newNote.id);
    if (
      activeSection === 'bin' ||
      activeSection === 'sync_backup' ||
      activeSection === 'reminders' ||
      activeSection === 'settings' ||
      activeSection === 'notebooks_manager' ||
      activeSection === 'tags_manager'
    ) {
      setActiveSection('all_notes');
    }
    setMobileShowEditor(true);
  };

  const handleUpdateNote = useCallback((id: string, patch: Partial<NoteItem>) => {
    if (typeof id !== 'string' || !id || !patch || typeof patch !== 'object') {
      return;
    }
    if (
      (patch.content !== undefined && typeof patch.content !== 'string') ||
      (patch.title !== undefined && typeof patch.title !== 'string')
    ) {
      return;
    }
    if (patch.locked !== undefined) {
      flushNextSaveImmediatelyRef.current = true;
    }
    const nowIso = new Date().toISOString();
    const activeDraft = draftNoteRef.current;

    const applyPatchToWorkspace = (
      prev: JivanlekhWorkspaceData,
      committedDraft?: NoteItem
    ): JivanlekhWorkspaceData => {
      let nextTags = prev.tags;
      const tagsToEnsure = committedDraft ? committedDraft.tags ?? [] : patch.tags;
      if (tagsToEnsure && tagsToEnsure.length > 0) {
        const known = new Set(prev.tags.map((t) => t.name));
        const additions: TagItem[] = [];
        for (const tName of tagsToEnsure) {
          if (!known.has(tName)) {
            known.add(tName);
            additions.push({
              id: `tag_${Date.now()}_${tName}`,
              name: tName,
              createdAt: nowIso,
              updatedAt: nowIso,
              deletedAt: null,
            });
          }
        }
        if (additions.length > 0) {
          nextTags = [...prev.tags, ...additions];
        }
      }
      if (committedDraft) {
        const alreadyExists = prev.notes.some((n) => n.id === id);
        return {
          ...prev,
          tags: nextTags,
          notes: alreadyExists
            ? prev.notes.map((n) => (n.id === id ? committedDraft : n))
            : [committedDraft, ...prev.notes],
        };
      }
      return {
        ...prev,
        tags: nextTags,
        notes: prev.notes.map((n) => {
          if (n.id !== id || n.unreadable) return n;
          // Guard against clobbering an encrypted/locked note with a stale plaintext patch
          if (n.locked && n.encryptedPayload && patch.locked !== false && patch.content !== undefined) {
            return n;
          }
          return { ...n, ...patch, updatedAt: nowIso };
        }),
      };
    };

    if (activeDraft && activeDraft.id === id) {
      if (!hasRealNoteChange(activeDraft, patch)) {
        return;
      }
      const committedNote: NoteItem = {
        ...activeDraft,
        ...patch,
        updatedAt: nowIso,
      };
      draftNoteRef.current = null;
      setDraftNote(null);
      const nextSync = applyPatchToWorkspace(workspaceRef.current, committedNote);
      workspaceRef.current = nextSync;
      if (!bulkEditActiveRef.current) {
        autosaveControllerRef.current?.schedule(nextSync);
      }
      setWorkspace((prev) => applyPatchToWorkspace(prev, committedNote));
      return;
    }

    const nextSync = applyPatchToWorkspace(workspaceRef.current);
    workspaceRef.current = nextSync;
    if (!bulkEditActiveRef.current) {
      autosaveControllerRef.current?.schedule(nextSync);
    }
    setWorkspace((prev) => applyPatchToWorkspace(prev));
  }, []);

  const handleOpenPinnedNote = (noteId: string) => {
    flushPendingWorkspaceSave();
    setActiveSection('all_notes');
    setSelectedNotebookId(null);
    setSelectedTagName(null);
    setSelectedColor(null);
    setSelectedNoteId(noteId);
    setMobileShowEditor(true);
  };

  const executeSoftDeleteNotes = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const activeDraft = draftNoteRef.current;
    if (activeDraft && idSet.has(activeDraft.id)) {
      draftNoteRef.current = null;
      setDraftNote(null);
    }
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        idSet.has(n.id) ? { ...n, deletedAt: nowIso, updatedAt: nowIso } : n
      ),
    }));
    if (selectedNoteId && idSet.has(selectedNoteId)) {
      setSelectedNoteId(null);
      setMobileShowEditor(false);
    }
  };

  const handleSoftDeleteNote = (id: string) => {
    setPendingDeleteNoteIds([id]);
  };

  const handleRestoreNote = (id: string) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === id ? { ...n, deletedAt: null, updatedAt: nowIso } : n
      ),
    }));
  };

  const handleHardDeleteNote = (id: string) => {
    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== id),
      attachments: prev.attachments.filter((a) => a.noteId !== id),
    }));
  };

  const handleDuplicateNote = (noteId: string) => {
    const source =
      draftNoteRef.current && draftNoteRef.current.id === noteId
        ? draftNoteRef.current
        : activeNotes.find((n) => n.id === noteId);
    if (!source || source.unreadable) return;
    const nowIso = new Date().toISOString();
    const { taskLinks: _ignoredTaskLinks, ...sourceRest } = source;
    const copyNote: NoteItem = {
      ...sourceRest,
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: source.title ? `${source.title} (Copy)` : 'Untitled Note (Copy)',
      content: stripLinkMarkers(source.content || ''),
      locked: false,
      encryptedContent: null,
      revisions: [],
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    setWorkspace((prev) => ({
      ...prev,
      notes: [copyNote, ...prev.notes],
    }));
    setSelectedNoteId(copyNote.id);
    setNewlyCreatedNoteId(copyNote.id);
    setMobileShowEditor(true);
  };

  const handleBatchDuplicateNotes = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const sources = activeNotes.filter(
      (n) => idSet.has(n.id) && !n.unreadable
    );
    if (sources.length === 0) return;
    const nowIso = new Date().toISOString();
    const copies: NoteItem[] = sources.map((source, idx) => {
      const { taskLinks: _ignoredTaskLinks, ...sourceRest } = source;
      return {
        ...sourceRest,
        id: `note_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        title: source.title ? `${source.title} (Copy)` : 'Untitled Note (Copy)',
        content: stripLinkMarkers(source.content || ''),
        locked: false,
        encryptedContent: null,
        revisions: [],
        createdAt: nowIso,
        updatedAt: nowIso,
        deletedAt: null,
      };
    });
    setWorkspace((prev) => ({
      ...prev,
      notes: [...copies, ...prev.notes],
    }));
    setSelectedNoteId(copies[0].id);
    setNewlyCreatedNoteId(copies[0].id);
    setMobileShowEditor(true);
  };

  const handleCreateNoteFromTemplate = (payload: {
    title: string;
    content: string;
    tags: string[];
  }) => {
    const nowIso = new Date().toISOString();
    const newNote: NoteItem = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: payload.title,
      content: payload.content,
      workspaceId: activeWorkspaceId,
      notebookId:
        activeSection === 'notebook' && selectedNotebookId
          ? selectedNotebookId
          : (defaultNotebookForActiveWorkspace?.id ?? null),
      tags: Array.from(
        new Set([
          ...(activeSection === 'tag' && selectedTagName ? [selectedTagName] : []),
          ...payload.tags,
        ])
      ),
      pinned: false,
      favorite: activeSection === 'favorites',
      color: activeSection === 'color' && selectedColor ? selectedColor : 'gray',
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    setWorkspace((prev) => {
      const known = new Set(prev.tags.map((t) => t.name));
      const newTags: TagItem[] = [];
      for (const tName of newNote.tags) {
        if (!known.has(tName)) {
          known.add(tName);
          newTags.push({
            id: `tag_${Date.now()}_${tName}`,
            name: tName,
            createdAt: nowIso,
            updatedAt: nowIso,
            deletedAt: null,
          });
        }
      }
      return {
        ...prev,
        tags: newTags.length > 0 ? [...prev.tags, ...newTags] : prev.tags,
        notes: [newNote, ...prev.notes],
      };
    });
    setSelectedNoteId(newNote.id);
    setNewlyCreatedNoteId(newNote.id);
    setMobileShowEditor(true);
  };

  const handleBatchUpdateNotes = (ids: string[], patch: Partial<NoteItem>) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        idSet.has(n.id) && !n.unreadable
          ? { ...n, ...patch, updatedAt: nowIso }
          : n
      ),
    }));
  };

  const handleBatchAddTag = (ids: string[], rawTag: string) => {
    if (ids.length === 0) return;
    const cleaned = rawTag.trim().replace(/^#+/, '');
    if (!cleaned) return;
    const targetKey = normalizeTagKey(cleaned);
    const idSet = new Set(ids);
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => {
      const existingTag = prev.tags.find(
        (t) => !t.deletedAt && normalizeTagKey(t.name) === targetKey
      );
      const canonicalName = existingTag ? existingTag.name : cleaned;
      const nextTags = existingTag
        ? prev.tags
        : [
            ...prev.tags,
            {
              id: `tag_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: canonicalName,
              createdAt: nowIso,
              updatedAt: nowIso,
              deletedAt: null,
            },
          ];
      return {
        ...prev,
        tags: nextTags,
        notes: prev.notes.map((n) => {
          if (!idSet.has(n.id) || n.unreadable) return n;
          if (n.tags.some((t) => normalizeTagKey(t) === targetKey)) return n;
          return { ...n, tags: [...n.tags, canonicalName], updatedAt: nowIso };
        }),
      };
    });
  };

  const handleBatchSoftDeleteNotes = (ids: string[]) => {
    if (ids.length === 0) return;
    setPendingDeleteNoteIds(ids);
  };

  const handleMoveNotePosition = (
    id: string,
    direction: 'up' | 'down' | 'top' | 'bottom'
  ) => {
    const target = visibleNotes.find((n) => n.id === id);
    if (!target) return;
    const group = visibleNotes.filter((n) => n.pinned === target.pinned);
    const currentIdx = group.findIndex((n) => n.id === id);
    if (currentIdx === -1) return;

    let nextIdx = currentIdx;
    if (direction === 'up') nextIdx = Math.max(0, currentIdx - 1);
    else if (direction === 'down')
      nextIdx = Math.min(group.length - 1, currentIdx + 1);
    else if (direction === 'top') nextIdx = 0;
    else if (direction === 'bottom') nextIdx = group.length - 1;

    if (nextIdx === currentIdx) return;

    const reordered = [...group];
    const [moved] = reordered.splice(currentIdx, 1);
    reordered.splice(nextIdx, 0, moved);

    const nextIndexMap = new Map<string, number>();
    reordered.forEach((n, idx) => {
      nextIndexMap.set(n.id, idx);
    });

    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        nextIndexMap.has(n.id)
          ? { ...n, sortIndex: nextIndexMap.get(n.id) }
          : n
      ),
    }));
  };

  const handleBatchMergeNotes = (ids: string[]) => {
    if (ids.length < 2) return;
    const idSet = new Set(ids);
    const selectedNotes = activeNotes.filter(
      (n) => idSet.has(n.id) && !n.locked && !n.unreadable
    );
    if (selectedNotes.length < 2) return;
    const nowIso = new Date().toISOString();
    const primary = selectedNotes[0];
    const mergedTitle = `${primary.title || 'Merged Note'} (+${selectedNotes.length - 1})`;
    const mergedContent = selectedNotes
      .map((n) => `## ${n.title || 'Untitled Note'}\n\n${n.content}`)
      .join('\n\n---\n\n');
    const mergedTagsSeen = new Set<string>();
    const mergedTags: string[] = [];
    for (const rawTag of selectedNotes.flatMap((n) => n.tags)) {
      const key = normalizeTagKey(rawTag);
      if (!key || mergedTagsSeen.has(key)) continue;
      mergedTagsSeen.add(key);
      mergedTags.push(rawTag);
    }
    const mergedNote: NoteItem = {
      id: `note_${Date.now()}_merged`,
      title: mergedTitle,
      content: mergedContent,
      workspaceId: activeWorkspaceId,
      notebookId: primary.notebookId,
      tags: mergedTags,
      pinned: selectedNotes.some((n) => n.pinned),
      favorite: selectedNotes.some((n) => n.favorite),
      color: primary.color,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    setWorkspace((prev) => ({
      ...prev,
      notes: [
        mergedNote,
        ...prev.notes.map((n) =>
          idSet.has(n.id) && !n.locked && !n.unreadable
            ? { ...n, deletedAt: nowIso, updatedAt: nowIso }
            : n
        ),
      ],
    }));
    setSelectedNoteId(mergedNote.id);
    setNewlyCreatedNoteId(mergedNote.id);
    setMobileShowEditor(true);
  };

  const handleCreateNotebook = (
    name: string,
    options?: {
      description?: string;
      iconId?: string;
      iconColor?: string;
      coverId?: string | null;
      coverPattern?: NotebookItem['coverPattern'];
    }
  ) => {
    const nowIso = new Date().toISOString();
    const nb: NotebookItem = {
      id: `nb_${Date.now()}`,
      name,
      description: options?.description ?? '',
      iconId: options?.iconId,
      iconColor: options?.iconColor,
      coverId: options?.coverId ?? null,
      coverPattern: options?.coverPattern ?? 'none',
      workspaceId: activeWorkspaceId,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    setWorkspace((prev) => ({
      ...prev,
      notebooks: [...prev.notebooks, nb],
    }));
  };

  const handleUpdateNotebook = (
    id: string,
    patch: {
      name?: string;
      description?: string;
      iconId?: string;
      iconColor?: string;
      coverId?: string | null;
      coverPattern?: NotebookItem['coverPattern'];
    }
  ) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      notebooks: prev.notebooks.map((nb) =>
        nb.id === id ? { ...nb, ...patch, updatedAt: nowIso } : nb
      ),
    }));
  };

  const handleCreateTag = (
    name: string,
    options?: { color?: string; iconId?: string }
  ) => {
    const cleaned = normalizeTagName(name);
    if (!cleaned) return;
    const cleanedKey = normalizeTagKey(cleaned);
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => {
      const existing = prev.tags.find(
        (t) => normalizeTagKey(t.name) === cleanedKey
      );
      if (existing) {
        if (!existing.deletedAt) {
          return prev;
        }
        return {
          ...prev,
          tags: prev.tags.map((t) =>
            t.id === existing.id
              ? {
                  ...t,
                  deletedAt: null,
                  color: options?.color ?? t.color,
                  iconId: options?.iconId ?? t.iconId,
                  updatedAt: nowIso,
                }
              : t
          ),
        };
      }
      const nextTag: TagItem = {
        id: `tag_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        name: cleaned,
        color: options?.color ?? 'emerald',
        iconId: options?.iconId ?? 'hash',
        createdAt: nowIso,
        updatedAt: nowIso,
        deletedAt: null,
      };
      return {
        ...prev,
        tags: [...prev.tags, nextTag],
      };
    });
  };

  const handleUpdateTag = (
    id: string,
    patch: { name?: string; color?: string; iconId?: string; pinned?: boolean }
  ) => {
    const nowIso = new Date().toISOString();
    const currentTag = workspaceRef.current.tags.find((t) => t.id === id);
    const oldName = currentTag?.name;
    const oldKey = oldName ? normalizeTagKey(oldName) : '';
    const nextName =
      patch.name !== undefined ? normalizeTagName(patch.name) : undefined;
    const nextKey = nextName ? normalizeTagKey(nextName) : '';

    const conflictingTarget =
      oldName && nextName && oldKey !== nextKey
        ? workspaceRef.current.tags.find(
            (t) =>
              t.id !== id &&
              !t.deletedAt &&
              normalizeTagKey(t.name) === nextKey
          )
        : undefined;

    setWorkspace((prev) => {
      const targetCanonicalName = conflictingTarget
        ? conflictingTarget.name
        : nextName;

      const updatedTags = prev.tags.map((t) => {
        if (conflictingTarget && t.id === id) {
          return { ...t, deletedAt: nowIso, updatedAt: nowIso };
        }
        if (t.id === id) {
          return {
            ...t,
            ...patch,
            ...(nextName ? { name: nextName } : {}),
            updatedAt: nowIso,
          };
        }
        return t;
      });

      let updatedNotes = prev.notes;
      if (oldName && targetCanonicalName && oldName !== targetCanonicalName) {
        const targetKey = normalizeTagKey(targetCanonicalName);
        updatedNotes = prev.notes.map((n) => {
          if (!n.tags.some((t) => normalizeTagKey(t) === oldKey)) return n;
          const seen = new Set<string>();
          const replaced: string[] = [];
          for (const t of n.tags) {
            const tKey = normalizeTagKey(t);
            const candidate = tKey === oldKey ? targetCanonicalName : t;
            const cKey = tKey === oldKey ? targetKey : tKey;
            if (!cKey || seen.has(cKey)) continue;
            seen.add(cKey);
            replaced.push(candidate);
          }
          return { ...n, tags: replaced, updatedAt: nowIso };
        });
      }

      return {
        ...prev,
        tags: updatedTags,
        notes: updatedNotes,
      };
    });

    if (
      oldName &&
      nextName &&
      oldName !== nextName &&
      selectedTagName &&
      normalizeTagKey(selectedTagName) === oldKey
    ) {
      setSelectedTagName(conflictingTarget ? conflictingTarget.name : nextName);
    }
  };

  const handleMergeTags = (sourceId: string, targetTagName: string) => {
    const nowIso = new Date().toISOString();
    const sourceTag = workspaceRef.current.tags.find((t) => t.id === sourceId);
    if (!sourceTag) return;
    const sourceKey = normalizeTagKey(sourceTag.name);
    const targetKey = normalizeTagKey(targetTagName);
    if (!targetKey) return;

    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) => {
        if (!n.tags.some((t) => normalizeTagKey(t) === sourceKey)) return n;
        const seen = new Set<string>();
        const merged: string[] = [];
        for (const t of n.tags) {
          const tKey = normalizeTagKey(t);
          const nextTag = tKey === sourceKey ? targetTagName : t;
          const nextKey = tKey === sourceKey ? targetKey : tKey;
          if (!nextKey || seen.has(nextKey)) continue;
          seen.add(nextKey);
          merged.push(nextTag);
        }
        return { ...n, tags: merged, updatedAt: nowIso };
      }),
      tags: prev.tags.map((t) =>
        t.id === sourceId ? { ...t, deletedAt: nowIso, updatedAt: nowIso } : t
      ),
    }));

    if (selectedTagName && normalizeTagKey(selectedTagName) === sourceKey) {
      setSelectedTagName(targetTagName);
    }
  };

  const handleDeleteTag = (id: string) => {
    const nowIso = new Date().toISOString();
    const targetTag = workspaceRef.current.tags.find((t) => t.id === id);
    if (!targetTag) return;
    const targetKey = normalizeTagKey(targetTag.name);

    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.tags.some((t) => normalizeTagKey(t) === targetKey)
          ? {
              ...n,
              tags: n.tags.filter((t) => normalizeTagKey(t) !== targetKey),
              updatedAt: nowIso,
            }
          : n
      ),
      tags: prev.tags.map((t) =>
        t.id === id ? { ...t, deletedAt: nowIso, updatedAt: nowIso } : t
      ),
    }));

    if (selectedTagName && normalizeTagKey(selectedTagName) === targetKey) {
      setActiveSection('all_notes');
      setSelectedTagName(null);
    }
  };

  const handleMergeDuplicateTags = () => {
    const nowIso = new Date().toISOString();
    let renamedSelectedTo: string | null = null;
    setWorkspace((prev) => {
      const res = mergeDuplicateTagsInState(prev.tags, prev.notes, nowIso);
      if (res.mergedCount === 0) return prev;
      if (selectedTagName) {
        const canonical = res.renamedKeys.get(normalizeTagKey(selectedTagName));
        if (canonical) renamedSelectedTo = canonical;
      }
      return {
        ...prev,
        tags: res.tags,
        notes: res.notes,
      };
    });
    if (renamedSelectedTo) {
      setSelectedTagName(renamedSelectedTo);
    }
  };

  const handleDeleteUnusedTags = (tagIds?: string[]) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => {
      const res = softDeleteUnusedTagsInState(
        prev.tags,
        activeNotes,
        tagIds,
        nowIso
      );
      if (res.deletedIds.length === 0) return prev;
      return {
        ...prev,
        tags: res.tags,
      };
    });
  };

  // Workspaces Management (Create, Switch, Rename, Safeguarded Move + Delete)
  const handleSelectWorkspace = (wsId: string) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        activeWorkspaceId: wsId,
        updatedAt: nowIso,
      },
    }));
    setActiveSection('all_notes');
    setSelectedNotebookId(null);
    setSelectedTagName(null);
    setSelectedColor(null);
    setSelectedNoteId(null);
    setMobileShowEditor(false);
  };

  const handleCreateWorkspace = (
    name: string,
    autoSwitch = false
  ): WorkspaceSpaceItem | null => {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const nowIso = new Date().toISOString();
    const newWs: WorkspaceSpaceItem = {
      id: `ws_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      name: trimmed,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    const defaultGeneralNotebook = createDefaultGeneralNotebook(newWs.id, nowIso);
    setWorkspace((prev) => ({
      ...prev,
      workspaces: [...(prev.workspaces ?? []), newWs],
      notebooks: [defaultGeneralNotebook, ...prev.notebooks],
      settings: autoSwitch
        ? { ...prev.settings, activeWorkspaceId: newWs.id, updatedAt: nowIso }
        : prev.settings,
    }));
    if (autoSwitch) {
      setActiveSection('all_notes');
      setSelectedNotebookId(null);
      setSelectedTagName(null);
      setSelectedColor(null);
      setSelectedNoteId(null);
      setMobileShowEditor(false);
    }
    return newWs;
  };

  const handleRenameWorkspace = (wsId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      workspaces: (prev.workspaces ?? []).map((w) =>
        w.id === wsId ? { ...w, name: trimmed, updatedAt: nowIso } : w
      ),
    }));
  };

  const handleMoveWorkspaceItems = (
    fromWorkspaceId: string,
    toWorkspaceId: string
  ) => {
    if (fromWorkspaceId === toWorkspaceId) return;
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => {
      const targetHasDefault = prev.notebooks.some(
        (nb) =>
          !nb.deletedAt &&
          (nb.workspaceId || DEFAULT_WORKSPACE_ID) === toWorkspaceId &&
          nb.isDefault
      );
      return {
        ...prev,
        notes: prev.notes.map((n) =>
          (n.workspaceId || DEFAULT_WORKSPACE_ID) === fromWorkspaceId
            ? { ...n, workspaceId: toWorkspaceId, updatedAt: nowIso }
            : n
        ),
        notebooks: prev.notebooks.map((nb) =>
          (nb.workspaceId || DEFAULT_WORKSPACE_ID) === fromWorkspaceId
            ? {
                ...nb,
                workspaceId: toWorkspaceId,
                isDefault: targetHasDefault ? false : nb.isDefault,
                updatedAt: nowIso,
              }
            : nb
        ),
        settings:
          prev.settings?.activeWorkspaceId === fromWorkspaceId
            ? {
                ...prev.settings,
                activeWorkspaceId: toWorkspaceId,
                updatedAt: nowIso,
              }
            : prev.settings,
      };
    });
  };

  const handleConfirmDeleteWorkspace = (wsId: string) => {
    const nowIso = new Date().toISOString();
    const remaining = activeWorkspaces.filter((w) => w.id !== wsId);
    if (remaining.length === 0) return;
    const fallbackId = remaining[0].id;
    setWorkspace((prev) => {
      const fallbackHasDefault = prev.notebooks.some(
        (nb) =>
          !nb.deletedAt &&
          (nb.workspaceId || DEFAULT_WORKSPACE_ID) === fallbackId &&
          nb.isDefault
      );
      return {
        ...prev,
        notes: prev.notes.map((n) =>
          (n.workspaceId || DEFAULT_WORKSPACE_ID) === wsId
            ? { ...n, workspaceId: fallbackId, updatedAt: nowIso }
            : n
        ),
        notebooks: prev.notebooks.map((nb) =>
          (nb.workspaceId || DEFAULT_WORKSPACE_ID) === wsId
            ? {
                ...nb,
                workspaceId: fallbackId,
                isDefault: fallbackHasDefault ? false : nb.isDefault,
                updatedAt: nowIso,
              }
            : nb
        ),
        workspaces: (prev.workspaces ?? []).map((w) =>
          w.id === wsId ? { ...w, deletedAt: nowIso, updatedAt: nowIso } : w
        ),
        settings:
          (prev.settings?.activeWorkspaceId || DEFAULT_WORKSPACE_ID) === wsId
            ? {
                ...prev.settings,
                activeWorkspaceId: fallbackId,
                updatedAt: nowIso,
              }
            : prev.settings,
      };
    });
    if (activeWorkspaceId === wsId) {
      setActiveSection('all_notes');
      setSelectedNotebookId(null);
      setSelectedTagName(null);
      setSelectedColor(null);
      setSelectedNoteId(null);
      setMobileShowEditor(false);
    }
  };

  const handleSoftDeleteNotebook = (id: string) => {
    const targetNb = workspace.notebooks.find((nb) => nb.id === id);
    if (!targetNb || targetNb.isDefault) return;
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => {
      const res = softDeleteNotebookInState(
        prev.notebooks,
        prev.notes,
        id,
        nowIso
      );
      if (!res.deleted) return prev;
      return {
        ...prev,
        notebooks: res.notebooks,
        notes: res.notes,
      };
    });
    if (selectedNotebookId === id) {
      setActiveSection('all_notes');
      setSelectedNotebookId(null);
    }
  };

  const handleRestoreNotebook = (id: string) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      notebooks: prev.notebooks.map((nb) =>
        nb.id === id ? { ...nb, deletedAt: null, updatedAt: nowIso } : nb
      ),
    }));
  };

  const handleHardDeleteNotebook = (id: string) => {
    setWorkspace((prev) => {
      const targetNb = prev.notebooks.find((nb) => nb.id === id);
      if (targetNb?.isDefault) return prev;
      return {
        ...prev,
        notebooks: prev.notebooks.filter((nb) => nb.id !== id),
      };
    });
  };

  const handleEmptyBin = () => {
    const deletedIds = new Set(deletedNotes.map((n) => n.id));
    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => !n.deletedAt),
      notebooks: prev.notebooks.filter((nb) => !nb.deletedAt),
      reminders: (prev.reminders ?? []).filter((r) => !r.deletedAt),
      attachments: prev.attachments.filter((a) => !deletedIds.has(a.noteId)),
    }));
  };

  // Reminders CRUD
  const handleCreateReminder = (input: {
    title: string;
    noteId: string | null;
    dueAt: string;
    repeat: ReminderItem['repeat'];
  }) => {
    const nowIso = new Date().toISOString();
    const item: ReminderItem = {
      id: `rem_${Date.now()}`,
      title: input.title,
      noteId: input.noteId,
      dueAt: input.dueAt,
      repeat: input.repeat,
      completed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    setWorkspace((prev) => ({
      ...prev,
      reminders: [item, ...(prev.reminders ?? [])],
    }));
  };

  const handleToggleReminder = (id: string) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      reminders: (prev.reminders ?? []).map((r) =>
        r.id === id ? { ...r, completed: !r.completed, updatedAt: nowIso } : r
      ),
    }));
  };

  const handleSoftDeleteReminder = (id: string) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      reminders: (prev.reminders ?? []).map((r) =>
        r.id === id ? { ...r, deletedAt: nowIso, updatedAt: nowIso } : r
      ),
    }));
  };

  const handleRestoreReminder = (id: string) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      reminders: (prev.reminders ?? []).map((r) =>
        r.id === id ? { ...r, deletedAt: null, updatedAt: nowIso } : r
      ),
    }));
  };

  const handleHardDeleteReminder = (id: string) => {
    setWorkspace((prev) => ({
      ...prev,
      reminders: (prev.reminders ?? []).filter((r) => r.id !== id),
    }));
  };

  const handleAddAttachmentMeta = (noteId: string, file: File) => {
    const nowIso = new Date().toISOString();
    const activeDraft = draftNoteRef.current;
    const promotedDraft =
      activeDraft && activeDraft.id === noteId
        ? { ...activeDraft, updatedAt: nowIso }
        : null;
    if (promotedDraft) {
      draftNoteRef.current = null;
      setDraftNote(null);
    }
    const meta: AttachmentMeta = {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      noteId,
      filename: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    setWorkspace((prev) => ({
      ...prev,
      notes:
        promotedDraft && !prev.notes.some((n) => n.id === promotedDraft.id)
          ? [promotedDraft, ...prev.notes]
          : prev.notes,
      attachments: [...prev.attachments, meta],
    }));
  };

  const handleRegisterCanvasAttachment = useCallback(
    (
      noteId: string,
      att: { id: string; filename: string; mimeType: string; size: number; dataUrl: string }
    ) => {
      const nowIso = new Date().toISOString();
      const activeDraft = draftNoteRef.current;
      const promotedDraft =
        activeDraft && activeDraft.id === noteId
          ? { ...activeDraft, updatedAt: nowIso }
          : null;
      if (promotedDraft) {
        draftNoteRef.current = null;
        setDraftNote(null);
      }
      const meta: AttachmentMeta = {
        id: att.id,
        noteId,
        filename: att.filename,
        mimeType: att.mimeType || 'image/png',
        size: att.size,
        dataUrl: att.dataUrl,
        createdAt: nowIso,
        updatedAt: nowIso,
        deletedAt: null,
      };
      setWorkspace((prev) => {
        const existingIdx = prev.attachments.findIndex((a) => a.id === meta.id);
        const nextAttachments =
          existingIdx >= 0
            ? prev.attachments.map((a, i) => (i === existingIdx ? meta : a))
            : [...prev.attachments, meta];
        return {
          ...prev,
          notes:
            promotedDraft && !prev.notes.some((n) => n.id === promotedDraft.id)
              ? [promotedDraft, ...prev.notes]
              : prev.notes,
          attachments: nextAttachments,
        };
      });
    },
    []
  );

  const handleRemoveAttachmentMeta = (attId: string) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      attachments: prev.attachments.map((a) =>
        a.id === attId ? { ...a, deletedAt: nowIso, updatedAt: nowIso } : a
      ),
    }));
  };

  const handleToggleTheme = () => {
    const nowIso = new Date().toISOString();
    const nextIsDark = theme !== 'dark';
    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: nextIsDark ? 'dark' : 'light',
        themeMode: nextIsDark ? 'dark' : 'light',
        updatedAt: nowIso,
      },
    }));
  };

  const handleSelectThemePalette = (palette: ThemePalette) => {
    const nowIso = new Date().toISOString();
    const mapped = resolveSkinFromLegacyPresetId(palette.id, palette.colorScheme);
    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: palette.colorScheme,
        themeMode: mapped.mode,
        skinId: mapped.skinId,
        themePresetId: palette.id,
        customAccentColor: palette.accent,
        updatedAt: nowIso,
      },
    }));
  };

  const handleToggleCompactNoteList = () => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        compactNoteList: !prev.settings?.compactNoteList,
        updatedAt: nowIso,
      },
    }));
  };

  const handleChangeIndicatorStyle = (nextStyle: NoteIndicatorStyleId) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        indicatorStyle: nextStyle,
        updatedAt: nowIso,
      },
    }));
  };

  const handleChangeListDateStyle = (nextStyle: ListDateStyle) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        listDateStyle: nextStyle,
        updatedAt: nowIso,
      },
    }));
  };


  const handleUpdateSettings = (
    patch: Partial<JivanlekhWorkspaceData['settings']>
  ) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
        updatedAt: nowIso,
      },
    }));
  };

  const handleImportMarkdownFiles = (
    files: { title: string; content: string }[]
  ) => {
    const nowIso = new Date().toISOString();
    const newNotes: NoteItem[] = files.map((f, idx) => ({
      id: `note_imp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      title: f.title || 'Imported Note',
      content: f.content,
      workspaceId: activeWorkspaceId,
      notebookId: defaultNotebookForActiveWorkspace?.id ?? null,
      tags: ['imported'],
      pinned: false,
      favorite: false,
      color: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    }));
    setWorkspace((prev) => ({
      ...prev,
      notes: [...newNotes, ...prev.notes],
    }));
    if (newNotes[0]) {
      setSelectedNoteId(newNotes[0].id);
    }
    appLog.info('import', 'IMPORT_MARKDOWN_OK', 'Markdown import completed', {
      count: newNotes.length,
    });
  };

  const handleImportAppNotes = async (
    importedNotes: ParsedImportedNote[],
    options: ParsedNotesImportOptions
  ): Promise<ParsedNotesImportResult> => {
    if (importedNotes.length === 0) {
      return { ok: false, notesCount: 0, notebooksCreated: 0, tagsCreated: 0, error: 'No notes selected to import.' };
    }

    await awaitStartupSnapshotMigration();
    const safety = await createPreImportSafetySnapshot(workspaceRef.current);
    if (!safety.ok && safety.blocked) {
      const blockMsg =
        safety.warning ||
        'Import blocked: could not seal pre-import safety snapshot.';
      appLog.error('import', 'IMPORT_BLOCKED', blockMsg);
      setBackupStorageWarning(blockMsg);
      setStatusNote(blockMsg);
      return {
        ok: false,
        notesCount: 0,
        notebooksCreated: 0,
        tagsCreated: 0,
        error: blockMsg,
      };
    }
    if (safety.warning) {
      setBackupStorageWarning(safety.warning);
    }

    const nowIso = new Date().toISOString();
    const batchId = `impbatch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const prevWorkspace = workspaceRef.current;
    const nextNotebooks = [...prevWorkspace.notebooks];
    const nextTags = [...prevWorkspace.tags];
    const createdNotes: NoteItem[] = [];
    const createdAttachments: AttachmentMeta[] = [];
    const pendingAttachmentPayloads: Array<{ id: string; dataUrl: string }> = [];
    const seenAttachmentIds = new Set(prevWorkspace.attachments.map((a) => a.id));
    const usedNoteIds = new Set(prevWorkspace.notes.map((n) => n.id));
    const plannedIdRemap = new Map<string, string>();
    let notebooksCreated = 0;
    let tagsCreated = 0;
    let imagesCount = 0;
    let filesCount = 0;
    let firstActiveNoteId: string | null = null;

    const findOrCreateNotebook = (name: string): string => {
      const key = name.trim().toLowerCase();
      const existing = nextNotebooks.find(
        (nb) =>
          !nb.deletedAt &&
          (nb.workspaceId || DEFAULT_WORKSPACE_ID) === activeWorkspaceId &&
          nb.name.trim().toLowerCase() === key
      );
      if (existing) return existing.id;

      const created: NotebookItem = {
        id: `nb_imp_${Date.now()}_${notebooksCreated}_${Math.random().toString(36).slice(2, 5)}`,
        name: name.trim(),
        description: 'Imported notebook',
        workspaceId: activeWorkspaceId,
        createdAt: nowIso,
        updatedAt: nowIso,
        deletedAt: null,
        importBatchId: batchId,
        importedAt: nowIso,
      };
      nextNotebooks.push(created);
      notebooksCreated += 1;
      return created.id;
    };

    const ensureTag = (tagName: string) => {
      const clean = tagName.trim().toLowerCase();
      if (!clean) return;
      const exists = nextTags.some(
        (t) => !t.deletedAt && t.name.trim().toLowerCase() === clean
      );
      if (!exists) {
        nextTags.push({
          id: `tag_imp_${Date.now()}_${tagsCreated}_${Math.random().toString(36).slice(2, 5)}`,
          name: clean,
          createdAt: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
          importBatchId: batchId,
          importedAt: nowIso,
        });
        tagsCreated += 1;
      }
    };

    const { chunkedImportRunner, computeImportedNoteHash } = await import('./lib/notesImporter');
    const chunkResult = await chunkedImportRunner(
      importedNotes,
      (chunk, startIndex) => {
        for (let i = 0; i < chunk.length; i++) {
          const item = chunk[i];
          const idx = startIndex + i;
          let resolvedNotebookId: string | null =
            options.targetNotebookId ||
            defaultNotebookForActiveWorkspace?.id ||
            null;
          if (options.autoCreateNotebooks && item.notebookName) {
            resolvedNotebookId = findOrCreateNotebook(item.notebookName);
          }

          const baseTags = options.preserveTags ? item.tags : [];
          const extra = options.extraTags ?? [];
          const noteTagKeys = new Set<string>();
          const noteTags: string[] = [];
          for (const raw of [...baseTags, ...extra]) {
            const clean = raw.trim().replace(/^#+/, '');
            const k = normalizeTagKey(clean);
            if (!clean || !k || noteTagKeys.has(k)) continue;
            noteTagKeys.add(k);
            const canonical = nextTags.find(
              (t) => !t.deletedAt && normalizeTagKey(t.name) === k
            )?.name;
            noteTags.push(canonical ?? clean);
          }
          noteTags.forEach(ensureTag);

          const freshId = `note_imp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
          let id = freshId;
          if (item.plannedId) {
            if (!usedNoteIds.has(item.plannedId)) {
              id = item.plannedId;
            } else {
              plannedIdRemap.set(item.plannedId, freshId);
            }
          }
          usedNoteIds.add(id);
          if (!firstActiveNoteId && !item.deletedAt) {
            firstActiveNoteId = id;
          }

          if (item.attachments && item.attachments.length > 0) {
            for (const att of item.attachments) {
              if (seenAttachmentIds.has(att.id)) continue;
              seenAttachmentIds.add(att.id);
              pendingAttachmentPayloads.push({ id: att.id, dataUrl: att.dataUrl });
              createdAttachments.push({
                id: att.id,
                noteId: id,
                filename: att.filename,
                mimeType: att.mimeType,
                size: att.size,
                ...(att.dataUrl.length <= 16_000 ? { dataUrl: att.dataUrl } : {}),
                createdAt: item.createdAt || nowIso,
                updatedAt: item.updatedAt || nowIso,
                deletedAt: item.deletedAt || null,
                importBatchId: batchId,
                importedAt: nowIso,
              });
              if (att.isImage) imagesCount += 1;
              else filesCount += 1;
            }
          }

          const noteTitle = item.title || 'Imported Note';
          createdNotes.push({
            id,
            title: noteTitle,
            content: item.content,
            workspaceId: activeWorkspaceId,
            notebookId: resolvedNotebookId,
            tags: noteTags,
            pinned: item.pinned,
            favorite: item.favorite,
            color: item.color,
            createdAt: item.createdAt || nowIso,
            updatedAt: item.updatedAt || nowIso,
            deletedAt: item.deletedAt || null,
            importBatchId: batchId,
            importedAt: nowIso,
            importedSourceId: item.sourceId || null,
            importedContentHash: computeImportedNoteHash(`${noteTitle}\u0000${item.content}`),
          });
        }
      },
      {
        onProgress: options.onProgress,
        isCancelled: options.isCancelled,
      }
    );

    if (chunkResult.cancelled) {
      appLog.info('import', 'IMPORT_CANCELLED', 'Structured note import cancelled', {
        processed: chunkResult.processed,
        total: importedNotes.length,
      });
      return {
        ok: false,
        cancelled: true,
        notesCount: 0,
        notebooksCreated: 0,
        tagsCreated: 0,
        imagesCount: 0,
        filesCount: 0,
      };
    }

    if (plannedIdRemap.size > 0) {
      for (const note of createdNotes) {
        let nextContent = note.content;
        for (const [oldId, newId] of plannedIdRemap.entries()) {
          if (nextContent.includes(`note://${oldId}`)) {
            nextContent = nextContent.split(`note://${oldId}`).join(`note://${newId}`);
          }
        }
        if (nextContent !== note.content) {
          note.content = nextContent;
          note.importedContentHash = computeImportedNoteHash(`${note.title}\u0000${nextContent}`);
        }
      }
    }

    // Persist attachment payloads strictly in chunks so failures/cancellations roll back cleanly
    const writtenAttachmentIds: string[] = [];
    const rollbackAttachments = async () => {
      for (const attId of writtenAttachmentIds) {
        try {
          await deleteAttachmentData(attId);
        } catch {
          // Best-effort cleanup during rollback
        }
      }
    };

    const ATT_CHUNK_SIZE = 10;
    for (let i = 0; i < pendingAttachmentPayloads.length; i += ATT_CHUNK_SIZE) {
      if (options.isCancelled?.()) {
        await rollbackAttachments();
        return {
          ok: false,
          cancelled: true,
          notesCount: 0,
          notebooksCreated: 0,
          tagsCreated: 0,
          imagesCount: 0,
          filesCount: 0,
        };
      }
      const slice = pendingAttachmentPayloads.slice(i, i + ATT_CHUNK_SIZE);
      try {
        for (const payload of slice) {
          await putAttachmentData(payload.id, payload.dataUrl, { strict: true });
          writtenAttachmentIds.push(payload.id);
        }
      } catch (attErr) {
        await rollbackAttachments();
        const errMsg =
          attErr instanceof Error
            ? `Import rolled back — could not store attachment (${attErr.message}).`
            : 'Import rolled back — storage quota exceeded while saving attachments.';
        appLog.error('import', 'IMPORT_ATTACHMENT_SAVE_FAILED', errMsg, {
          storedBeforeFailure: writtenAttachmentIds.length,
          totalAttachments: pendingAttachmentPayloads.length,
        });
        setStatusNote(errMsg);
        return {
          ok: false,
          notesCount: 0,
          notebooksCreated: 0,
          tagsCreated: 0,
          imagesCount: 0,
          filesCount: 0,
          error: errMsg,
        };
      }
      if (i + ATT_CHUNK_SIZE < pendingAttachmentPayloads.length) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }

    const nextWorkspace: JivanlekhWorkspaceData = {
      ...prevWorkspace,
      notebooks: nextNotebooks,
      tags: nextTags,
      notes: [...createdNotes, ...prevWorkspace.notes],
      attachments:
        createdAttachments.length > 0
          ? [...createdAttachments, ...prevWorkspace.attachments]
          : prevWorkspace.attachments,
    };

    const ctrl = autosaveControllerRef.current;
    editorFlushRef.current?.();
    let saveRes = null;
    if (getActiveStorageEngine() === 'indexeddb') {
      saveRes = await saveWorkspaceDataAsync(nextWorkspace);
    } else if (ctrl) {
      ctrl.schedule(nextWorkspace);
      saveRes = ctrl.flush();
    } else {
      saveRes = saveWorkspaceData(nextWorkspace);
    }

    if (!saveRes || !saveRes.ok) {
      await rollbackAttachments();
      const errMsg =
        saveRes?.error ||
        'Could not save imported notes to local storage. No changes were applied.';
      appLog.error('import', 'IMPORT_SAVE_FAILED', errMsg, {
        quotaExceeded: saveRes?.quotaExceeded ? 1 : 0,
        notesCount: createdNotes.length,
      });
      setStatusNote(errMsg);
      return {
        ok: false,
        notesCount: 0,
        notebooksCreated: 0,
        tagsCreated: 0,
        imagesCount: 0,
        filesCount: 0,
        error: errMsg,
      };
    }

    workspaceRef.current = nextWorkspace;
    setWorkspace(nextWorkspace);

    if (firstActiveNoteId) {
      setSelectedNoteId(firstActiveNoteId);
    }

    appLog.info('import', 'IMPORT_NOTES_OK', 'Structured note import completed', {
      notesCount: createdNotes.length,
      notebooksCreated,
      tagsCreated,
      imagesCount,
      filesCount,
      bytesWritten: saveRes.bytesWritten,
    });

    return {
      ok: true,
      batchId,
      notesCount: createdNotes.length,
      notebooksCreated,
      tagsCreated,
      imagesCount,
      filesCount,
      safetySnapshotFilename: safety.filename,
      safetyWarning: safety.warning,
    };
  };

  const handleUndoImportBatch = async (
    batchId: string
  ): Promise<UndoImportBatchResult> => {
    const nowIso = new Date().toISOString();
    const prevWorkspace = workspaceRef.current;
    const { getBatchEditedNotesCount } = await import('./lib/notesImporter');
    const editedCount = getBatchEditedNotesCount(prevWorkspace.notes, batchId);

    let undoneCount = 0;
    const removedNoteIds = new Set<string>();
    const nextNotes = prevWorkspace.notes.map((n) => {
      if (n.importBatchId === batchId && !n.deletedAt) {
        undoneCount += 1;
        removedNoteIds.add(n.id);
        return { ...n, deletedAt: nowIso, updatedAt: nowIso };
      }
      return n;
    });

    if (undoneCount === 0) {
      return {
        ok: false,
        undoneCount: 0,
        editedCount: 0,
        notebooksRemoved: 0,
        tagsRemoved: 0,
        attachmentsRemoved: 0,
        error: 'No active notes found for that import batch.',
      };
    }

    let attachmentsRemoved = 0;
    const nextAttachments = prevWorkspace.attachments.map((att) => {
      if (!att.deletedAt && (att.importBatchId === batchId || removedNoteIds.has(att.noteId))) {
        attachmentsRemoved += 1;
        return { ...att, deletedAt: nowIso, updatedAt: nowIso };
      }
      return att;
    });

    const activeNotebookIds = new Set<string>();
    const activeTagKeys = new Set<string>();
    for (const n of nextNotes) {
      if (n.deletedAt) continue;
      if (n.notebookId) activeNotebookIds.add(n.notebookId);
      for (const t of n.tags) {
        const k = normalizeTagKey(t);
        if (k) activeTagKeys.add(k);
      }
    }

    let notebooksRemoved = 0;
    const nextNotebooks = prevWorkspace.notebooks.map((nb) => {
      if (!nb.deletedAt && nb.importBatchId === batchId && !activeNotebookIds.has(nb.id)) {
        notebooksRemoved += 1;
        return { ...nb, deletedAt: nowIso, updatedAt: nowIso };
      }
      return nb;
    });

    let tagsRemoved = 0;
    const nextTags = prevWorkspace.tags.map((t) => {
      if (!t.deletedAt && t.importBatchId === batchId && !activeTagKeys.has(normalizeTagKey(t.name))) {
        tagsRemoved += 1;
        return { ...t, deletedAt: nowIso, updatedAt: nowIso };
      }
      return t;
    });

    const nextWorkspace: JivanlekhWorkspaceData = {
      ...prevWorkspace,
      notes: nextNotes,
      notebooks: nextNotebooks,
      tags: nextTags,
      attachments: nextAttachments,
    };

    const ctrl = autosaveControllerRef.current;
    editorFlushRef.current?.();
    let saveRes = null;
    if (getActiveStorageEngine() === 'indexeddb') {
      saveRes = await saveWorkspaceDataAsync(nextWorkspace);
    } else if (ctrl) {
      ctrl.schedule(nextWorkspace);
      saveRes = ctrl.flush();
    } else {
      saveRes = saveWorkspaceData(nextWorkspace);
    }

    if (!saveRes || !saveRes.ok) {
      const errMsg = saveRes?.error || 'Could not save undo changes to storage.';
      appLog.error('import', 'IMPORT_UNDO_FAILED', errMsg, { undoneCount });
      setStatusNote(errMsg);
      return {
        ok: false,
        undoneCount: 0,
        editedCount,
        notebooksRemoved: 0,
        tagsRemoved: 0,
        attachmentsRemoved: 0,
        error: errMsg,
      };
    }

    workspaceRef.current = nextWorkspace;
    setWorkspace(nextWorkspace);
    appLog.info('import', 'IMPORT_UNDO_OK', 'Import batch moved to Trash', {
      undoneCount,
      editedCount,
      notebooksRemoved,
      tagsRemoved,
      attachmentsRemoved,
    });
    const extraParts = [
      attachmentsRemoved > 0 ? `${attachmentsRemoved} attachment${attachmentsRemoved === 1 ? '' : 's'}` : '',
      notebooksRemoved > 0 ? `${notebooksRemoved} notebook${notebooksRemoved === 1 ? '' : 's'}` : '',
      tagsRemoved > 0 ? `${tagsRemoved} tag${tagsRemoved === 1 ? '' : 's'}` : '',
    ].filter(Boolean);
    setStatusNote(
      `Moved ${undoneCount} imported note${undoneCount === 1 ? '' : 's'}${extraParts.length ? ` and ${extraParts.join(', ')}` : ''} to Trash.`
    );
    return {
      ok: true,
      undoneCount,
      editedCount,
      notebooksRemoved,
      tagsRemoved,
      attachmentsRemoved,
    };
  };

  const handleRepairImportedNotes = async (
    repairs: Array<{ noteId: string; after: string }>
  ): Promise<RepairImportedNotesResult> => {
    if (repairs.length === 0) {
      return { ok: false, repairedCount: 0, error: 'No imported notes selected for repair.' };
    }
    await awaitStartupSnapshotMigration();
    const safety = await createPreImportSafetySnapshot(workspaceRef.current);
    if (!safety.ok && safety.blocked) {
      const blockMsg =
        safety.warning ||
        'Repair blocked: could not seal pre-repair safety snapshot.';
      appLog.error('import', 'REPAIR_BLOCKED', blockMsg);
      setBackupStorageWarning(blockMsg);
      setStatusNote(blockMsg);
      return { ok: false, repairedCount: 0, error: blockMsg };
    }
    if (safety.warning) {
      setBackupStorageWarning(safety.warning);
    }

    const { computeImportedNoteHash } = await import('./lib/notesImporter');
    const repairMap = new Map(repairs.map((r) => [r.noteId, r.after]));
    const prevWorkspace = workspaceRef.current;
    let repairedCount = 0;

    const nextNotes = prevWorkspace.notes.map((n) => {
      if (n.deletedAt || n.unreadable || !n.importBatchId) return n;
      const repairedContent = repairMap.get(n.id);
      if (repairedContent === undefined || repairedContent === n.content) return n;
      // Double-check edit guard at commit time so edited notes are never overwritten
      const isEdited = n.importedContentHash
        ? computeImportedNoteHash(`${n.title}\u0000${n.content}`) !== n.importedContentHash
        : Boolean(n.importedAt && n.updatedAt && n.updatedAt > n.importedAt);
      if (isEdited) return n;
      repairedCount += 1;
      return {
        ...n,
        content: repairedContent,
        importedContentHash: computeImportedNoteHash(`${n.title}\u0000${repairedContent}`),
      };
    });

    if (repairedCount === 0) {
      return {
        ok: true,
        repairedCount: 0,
        safetySnapshotFilename: safety.filename,
        safetyWarning: safety.warning,
      };
    }

    const nextWorkspace: JivanlekhWorkspaceData = {
      ...prevWorkspace,
      notes: nextNotes,
    };

    const ctrl = autosaveControllerRef.current;
    editorFlushRef.current?.();
    let saveRes = null;
    if (getActiveStorageEngine() === 'indexeddb') {
      saveRes = await saveWorkspaceDataAsync(nextWorkspace);
    } else if (ctrl) {
      ctrl.schedule(nextWorkspace);
      saveRes = ctrl.flush();
    } else {
      saveRes = saveWorkspaceData(nextWorkspace);
    }

    if (!saveRes || !saveRes.ok) {
      const errMsg = saveRes?.error || 'Could not save repaired notes to storage.';
      appLog.error('import', 'REPAIR_SAVE_FAILED', errMsg, { repairedCount });
      setStatusNote(errMsg);
      return { ok: false, repairedCount: 0, error: errMsg };
    }

    workspaceRef.current = nextWorkspace;
    setWorkspace(nextWorkspace);
    appLog.info('import', 'REPAIR_NOTES_OK', 'Repaired imported notes', { repairedCount });
    setStatusNote(`Repaired ${repairedCount} imported note${repairedCount === 1 ? '' : 's'}.`);
    return {
      ok: true,
      repairedCount,
      safetySnapshotFilename: safety.filename,
      safetyWarning: safety.warning,
    };
  };

  const activeSyncLabel =
    syncRules.activeProvider === 'none'
      ? 'Off'
      : getProviderName(syncRules.activeProvider);

  const listHeading =
    activeSection === 'favorites'
      ? 'Favorites'
      : activeSection === 'notebook'
        ? activeNotebooks.find((n) => n.id === selectedNotebookId)?.name ??
          'Notebook'
        : activeSection === 'tag'
          ? `#${selectedTagName ?? ''}`
          : activeSection === 'color'
            ? `${
                NOTE_COLORS.find((c) => c.id === selectedColor)?.label ?? 'Color'
              } Notes`
            : 'All Notes';

  const favoritesCount = activeNotes.filter((n) => n.favorite).length;
  const pendingRemindersCount = activeReminders.filter((r) => !r.completed).length;

  const isNotesView =
    activeSection === 'all_notes' ||
    activeSection === 'favorites' ||
    activeSection === 'notebook' ||
    activeSection === 'tag' ||
    activeSection === 'color';

  const prevNavTarget = navHistory[navHistory.length - 1] ?? null;
  const backTooltip = (() => {
    if (activeSection === 'settings' && settingsSubSection !== null) {
      if (
        settingsSubSection === 'about_privacy' ||
        settingsSubSection === 'about_notices' ||
        settingsSubSection === 'about_changelog' ||
        settingsSubSection === 'about_perf' ||
        settingsSubSection === 'about_diagnostics'
      ) {
        return 'Back to About';
      }
      return 'Back to Settings';
    }
    if (!prevNavTarget) return 'Back to All Notes';
    switch (prevNavTarget.activeSection) {
      case 'favorites':
        return 'Back to Favorites';
      case 'notebook': {
        const nb = activeNotebooks.find(
          (n) => n.id === prevNavTarget.selectedNotebookId
        )?.name;
        return nb ? `Back to ${nb}` : 'Back to Notebook';
      }
      case 'tag':
        return prevNavTarget.selectedTagName
          ? `Back to #${prevNavTarget.selectedTagName}`
          : 'Back to Tag';
      case 'color': {
        const lbl = NOTE_COLORS.find(
          (c) => c.id === prevNavTarget.selectedColor
        )?.label;
        return lbl ? `Back to ${lbl} Notes` : 'Back to Color';
      }
      case 'settings':
        return 'Back to Settings';
      case 'sync_backup':
        return 'Back to Sync & Backup';
      case 'reminders':
        return 'Back to Reminders';
      case 'bin':
        return 'Back to Bin';
      case 'notebooks_manager':
        return 'Back to Notebooks';
      case 'tags_manager':
        return 'Back to Tags';
      default:
        return 'Back to All Notes';
    }
  })();

  return (
    <AppLogoProvider logoId={workspace.settings?.appLogoId}>
    <div className="h-dvh w-full overflow-hidden flex flex-col touch-pan-y bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
      <Suspense fallback={null}>
        <UnifiedSyncBackupCoordinator
          workspace={workspace}
          syncRules={syncRules}
          backupRules={backupRules}
          providers={providers}
          onTriggerSyncNow={handleTriggerSyncNow}
          onRunScheduledBackups={handleRunScheduledBackups}
          onWorkspacePurged={(next) => setWorkspace(next)}
        />
      </Suspense>

      {Object.keys(storageSaveErrors).length > 0 && (() => {
        const activeEntries = Object.entries(storageSaveErrors);
        const anyQuota = activeEntries.some(([, err]) => err.quotaExceeded);
        const detailMessages = activeEntries
          .filter(([, err]) => Boolean(err.error) && !err.quotaExceeded)
          .map(([label, err]) => `${label}: ${err.error}`);
        return (
          <div
            role="alert"
            className="w-full shrink-0 z-[110] bg-rose-600 text-white px-3 sm:px-4 py-2 border-b border-rose-700 shadow-md flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 text-white" />
              <span className="text-xs sm:text-[13px] font-bold">
                Changes are NOT being saved (
                {activeEntries.map(([label]) => label).join(', ')})
                {anyQuota ? ' – storage full' : ''}
              </span>
              {detailMessages.length > 0 && (
                <span className="text-[11px] text-rose-100 truncate">
                  ({detailMessages.join('; ')})
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                flushPendingWorkspaceSave();
                void exportWorkspaceAsJsonFileFull(workspaceRef.current);
              }}
              className="h-7 px-3 rounded-lg bg-white text-rose-700 hover:bg-rose-50 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 shadow-xs transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export now
            </button>
          </div>
        );
      })()}

      {backupStorageWarning && (
        <div
          role="alert"
          className="w-full shrink-0 z-[105] bg-amber-500 text-slate-950 px-3 sm:px-4 py-2 border-b border-amber-600 shadow-sm flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 shrink-0 text-slate-950" />
            <span className="text-xs sm:text-[13px] font-semibold break-words">
              {backupStorageWarning}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                flushPendingWorkspaceSave();
                void exportWorkspaceAsJsonFileFull(workspaceRef.current);
              }}
              className="h-7 px-2.5 rounded-lg bg-white text-slate-900 hover:bg-amber-50 text-xs font-bold inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              Export now
            </button>
            <button
              type="button"
              onClick={() => setBackupStorageWarning(null)}
              aria-label="Dismiss backup warning"
              className="h-7 px-2 rounded-lg bg-amber-600/25 hover:bg-amber-600/40 text-xs font-bold"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {safeModeActive && (
        <div
          role="alert"
          data-testid="safe-mode-banner"
          className="w-full shrink-0 z-[106] bg-amber-600 text-white px-3 sm:px-4 py-2 border-b border-amber-700 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 shrink-0 text-white" />
            <span className="text-xs sm:text-[13px] font-semibold">
              Safe mode is active — heavy blocks are paused and editing is read-only.
            </span>
          </div>
          <button
            type="button"
            onClick={() => exitSafeMode()}
            className="min-h-[44px] px-3.5 rounded-lg bg-white text-amber-900 hover:bg-amber-50 text-xs font-bold shrink-0 transition-opacity active:opacity-85 motion-reduce:transition-none"
          >
            Exit safe mode
          </button>
        </div>
      )}

      {selfTestProblemBanner && (
        <div
          role="status"
          data-testid="selftest-problem-banner"
          className="w-full shrink-0 z-[105] bg-slate-800 text-slate-100 px-3 sm:px-4 py-2 border-b border-slate-700 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="text-xs sm:text-[13px] font-medium">
            A problem was detected — Open diagnostics
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelfTestProblemBanner(false);
                navigateTo({ activeSection: 'settings' });
                setSettingsSubSection('about_diagnostics');
              }}
              className="min-h-[44px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-opacity active:opacity-85 motion-reduce:transition-none"
            >
              Open diagnostics
            </button>
            <button
              type="button"
              onClick={() => setSelfTestProblemBanner(false)}
              aria-label="Dismiss diagnostics notice"
              className="min-h-[44px] px-3 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold transition-opacity active:opacity-85 motion-reduce:transition-none"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {autosaveRetryBanner && (
        <div
          role="alert"
          data-testid="autosave-retry-banner"
          className="w-full shrink-0 z-[104] bg-rose-700 text-white px-3 sm:px-4 py-2 border-b border-rose-800 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="text-xs sm:text-[13px] font-semibold">
            Autosave could not complete after retries. Please export a backup or open diagnostics.
          </span>
          <button
            type="button"
            onClick={() => {
              navigateTo({ activeSection: 'settings' });
              setSettingsSubSection('about_diagnostics');
            }}
            className="min-h-[44px] px-3.5 rounded-lg bg-white text-rose-800 text-xs font-bold shrink-0"
          >
            Open diagnostics
          </button>
        </div>
      )}

      {syncLocked &&
        Boolean(syncRules.syncEncryptionEnabled) &&
        !isSyncKeyVerified(syncRules.syncSalt) && (
          <div
            role="status"
            className="w-full shrink-0 z-[104] bg-slate-800 dark:bg-slate-900 text-white px-3 sm:px-4 py-2 border-b border-slate-700 shadow-sm flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Lock className="w-4 h-4 shrink-0 text-amber-300" />
              <span className="text-xs sm:text-[13px] font-semibold">
                Sync is locked. Enter your sync passphrase
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSyncRulesOpen(true)}
              className="h-7 px-3 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold shrink-0 shadow-xs transition-colors"
            >
              Unlock
            </button>
          </div>
        )}

      {scheduledBackupWaitingForPassword && (
        <div
          role="alert"
          className="w-full shrink-0 z-[104] bg-amber-600 text-white px-3 sm:px-4 py-2 border-b border-amber-700 shadow-sm flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Lock className="w-4 h-4 shrink-0 text-white" />
            <span className="text-xs sm:text-[13px] font-semibold">
              Scheduled backup is waiting. Enter your backup password.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setBackupRulesOpen(true)}
            className="h-7 px-3 rounded-lg bg-white text-amber-800 hover:bg-amber-50 text-xs font-bold shrink-0 shadow-xs transition-colors"
          >
            Enter password
          </button>
        </div>
      )}

      {scheduledBackupGoogleAuthDests.length > 0 && (
        <div
          role="alert"
          className="w-full shrink-0 z-[103] bg-amber-600 text-white px-3 sm:px-4 py-2 border-b border-amber-700 shadow-sm flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 shrink-0 text-white" />
            <span className="text-xs sm:text-[13px] font-semibold">
              Scheduled backup needs Google sign-in
            </span>
          </div>
          <button
            type="button"
            disabled={reconnectingGoogleForBackup}
            onClick={() => void handleReconnectGoogleForScheduledBackup()}
            className="h-7 px-3 rounded-lg bg-white text-amber-800 hover:bg-amber-50 disabled:opacity-60 text-xs font-bold shrink-0 shadow-xs transition-colors"
          >
            {reconnectingGoogleForBackup
              ? 'Signing in…'
              : 'Sign in & back up'}
          </button>
        </div>
      )}

      {isSecondaryTabOpen && (
        <div
          role="status"
          className="w-full shrink-0 z-[104] px-3 sm:px-4 py-2 border-b bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 flex items-center justify-between gap-2 text-xs sm:text-[13px]"
        >
          <span>
            JivanLekh is open in another tab. Changes won&apos;t save here to keep your notes safe.
          </span>
        </div>
      )}

      {scheduledBackupFailureBanner &&
        scheduledBackupFailureBanner.failures.length > 0 && (
          <div
            role="alert"
            className={`w-full shrink-0 z-[102] px-3 sm:px-4 py-2 border-b shadow-sm flex flex-wrap items-center justify-between gap-2 ${
              scheduledBackupFailureBanner.kind === 'partial'
                ? 'bg-amber-500 text-slate-950 border-amber-600'
                : 'bg-rose-600 text-white border-rose-700'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  scheduledBackupFailureBanner.kind === 'partial'
                    ? 'text-slate-950'
                    : 'text-white'
                }`}
              />
              <div className="text-xs sm:text-[13px] min-w-0">
                <span className="font-bold">
                  {scheduledBackupFailureBanner.kind === 'partial'
                    ? 'Scheduled backup warning — some destinations failed: '
                    : `Scheduled backup failed (retrying in ${scheduledBackupFailureBanner.retryDelayMinutes} min): `}
                </span>
                <span className="font-medium break-words">
                  {scheduledBackupFailureBanner.failures
                    .map((f) => `${f.name}: ${f.reason}`)
                    .join(' · ')}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setScheduledBackupFailureBanner(null)}
              aria-label="Dismiss scheduled backup alert"
              className={`h-7 px-2.5 rounded-lg text-xs font-bold shrink-0 ${
                scheduledBackupFailureBanner.kind === 'partial'
                  ? 'bg-amber-600/25 hover:bg-amber-600/40 text-slate-950'
                  : 'bg-white/20 hover:bg-white/30 text-white'
              }`}
            >
              Dismiss
            </button>
          </div>
        )}

      {preparingBackupStorage && (
        <div
          role="status"
          className="w-full shrink-0 z-[105] bg-slate-100 dark:bg-slate-800/95 text-slate-700 dark:text-slate-200 px-3 sm:px-4 py-1 border-b border-slate-200 dark:border-slate-700/80 flex items-center gap-1.5 text-[11px] font-medium"
        >
          <RefreshCw className="w-3 h-3 shrink-0 animate-spin text-slate-500 dark:text-slate-400" />
          <span>Preparing backup storage…</span>
        </div>
      )}

      {scheduledBackupConditionStatus && (
        <div
          role="status"
          className="w-full shrink-0 z-[101] bg-slate-100 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 px-3 sm:px-4 py-1 border-b border-slate-200 dark:border-slate-700/80 flex items-center gap-1.5 text-[11px] font-medium"
        >
          <RefreshCw className="w-3 h-3 shrink-0 text-slate-500 dark:text-slate-400" />
          <span>Scheduled backup: {scheduledBackupConditionStatus}</span>
        </div>
      )}

      {/* Unified Compact Top Navbar (mobile & desktop; hidden in Focus Mode, and hidden on phone when a note is open) */}
      {!focusMode && (
        <header
          data-testid="app-shell-header"
          className={`sticky top-0 z-40 w-full max-w-full pt-[var(--jl-safe-top)] pl-[var(--jl-safe-left)] pr-[var(--jl-safe-right)] border-b border-slate-200/75 dark:border-zinc-800/85 jl-border bg-[var(--jl-surface-container)] transition-colors shrink-0 ${
            isNotesView && mobileShowEditor ? 'hidden md:block' : ''
          }`}
        >
          <div
            data-testid="app-shell-header-bar"
            className={`min-h-12 h-12 flex items-center justify-between min-w-0 ${
              isNotesView ? 'px-2.5 md:px-0' : 'px-2.5 gap-1.5'
            }`}
          >
            <div
              className={`flex items-center gap-1.5 min-w-0 ${
                isNotesView
                  ? 'w-full md:w-76 lg:w-80 md:px-3 md:min-h-12 md:border-r md:border-slate-200/80 dark:md:border-slate-800 jl-border shrink-0'
                  : 'flex-1 w-full'
              }`}
            >
              <button
                id="btn-toggle-sidebar"
                type="button"
                aria-label="Toggle Left Navigation Panel"
                title={
                  sidebarOpen
                    ? 'Close Left Panel (Ctrl+B or Swipe Left)'
                    : 'Open Left Panel (Ctrl+B or Swipe Right)'
                }
                onClick={() => setSidebarOpen((v) => !v)}
                className="relative w-[34px] h-[34px] rounded-full bg-white/95 dark:bg-zinc-900/95 jl-surface border border-slate-200/85 dark:border-zinc-800/90 jl-border hover:bg-emerald-50/90 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 flex items-center justify-center m3-spring active:scale-90 shrink-0 shadow-xs before:content-[''] before:absolute before:-inset-1.5"
              >
                <Menu className="w-4 h-4 stroke-[2]" />
                {pendingRemindersCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 inline-flex rounded-full h-2.5 w-2.5 bg-rose-500 ring-2 ring-white dark:ring-zinc-900" />
                )}
              </button>

              {isNotesView ? (
                <>
                  {!noteListSelectActive &&
                    (noteListDockPage !== null ||
                      activeSection !== 'all_notes') && (
                      <button
                        type="button"
                        data-testid="shell-back-btn"
                        onClick={() => {
                          if (noteListDockPage !== null) {
                            setNoteListDockPage(null);
                          } else {
                            handleNavigateBack();
                          }
                        }}
                        title={
                          noteListDockPage !== null
                            ? 'Back to notes'
                            : backTooltip
                        }
                        aria-label={
                          noteListDockPage !== null
                            ? 'Back to notes'
                            : backTooltip
                        }
                        className="relative w-[34px] h-[34px] rounded-full bg-white/95 dark:bg-zinc-900/95 jl-surface border border-slate-200/85 dark:border-zinc-800/90 jl-border hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-zinc-200 hover:text-emerald-700 dark:hover:text-emerald-300 flex items-center justify-center m3-spring active:scale-90 shrink-0 shadow-xs before:content-[''] before:absolute before:-inset-1.5"
                      >
                        <ArrowLeft className="w-4 h-4 stroke-[2]" />
                      </button>
                    )}
                  <div
                    ref={setNoteListHeaderSlotEl}
                    data-testid="shell-notelist-header-slot"
                    className="flex flex-1 items-center min-w-0"
                  />
                </>
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="shell-back-btn"
                    onClick={handleNavigateBack}
                    title={backTooltip}
                    aria-label={backTooltip}
                    className="relative w-[34px] h-[34px] rounded-full bg-white/95 dark:bg-zinc-900/95 jl-surface border border-slate-200/85 dark:border-zinc-800/90 jl-border hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-zinc-200 hover:text-emerald-700 dark:hover:text-emerald-300 flex items-center justify-center m3-spring active:scale-90 shrink-0 shadow-xs before:content-[''] before:absolute before:-inset-1.5"
                  >
                    <ArrowLeft className="w-4 h-4 stroke-[2]" />
                  </button>
                  <div
                    ref={setPageHeaderSlotEl}
                    data-testid="shell-page-header-slot"
                    className="flex flex-1 items-center min-w-0"
                  />
                </>
              )}
            </div>

            {isNotesView && (
              <div
                ref={setEditorHeaderSlotEl}
                className="hidden md:flex flex-1 items-center justify-between gap-2 min-w-0 md:px-3"
              />
            )}
          </div>
          {(runtimeStatus === 'syncing' ||
            Boolean(syncingProviderId) ||
            Boolean(backingUpDestId)) && (
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-emerald-500/15 dark:bg-emerald-400/15"
              aria-hidden="true"
            >
              <div className="jl-indeterminate-bar h-full w-full" />
            </div>
          )}
        </header>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {!focusMode && (
          <Sidebar
            isOpen={sidebarOpen}
            onOpen={() => setSidebarOpen(true)}
            onClose={() => setSidebarOpen(false)}
            activeSection={activeSection}
            selectedNotebookId={selectedNotebookId}
            selectedTagName={selectedTagName}
            selectedColor={selectedColor}
            allNotesCount={activeNotes.length}
            favoritesCount={favoritesCount}
            remindersCount={pendingRemindersCount}
            notebooks={activeNotebooks}
            notebookCounts={notebookCounts}
            notebookViewMode={workspace.settings?.notebookViewMode ?? 'covers'}
            tags={activeTags}
            tagCounts={tagCounts}
            colorCounts={colorCounts}
            pinnedNotes={pinnedNotes}
            favoriteNotes={favoriteNotes}
            activeSyncLabel={activeSyncLabel}
            theme={theme}
            onSelectAllNotes={() => navigateTo({ activeSection: 'all_notes' })}
            onSelectFavorites={() => navigateTo({ activeSection: 'favorites' })}
            onSelectReminders={() => navigateTo({ activeSection: 'reminders' })}
            onSelectDayNotes={() => {
              setJournalInitialDateKey(null);
              navigateTo({ activeSection: 'journal' });
            }}
            onSelectKnowledgeGraph={() =>
              navigateTo({ activeSection: 'knowledge_graph' })
            }
            onSelectNotebook={(id) =>
              navigateTo({ activeSection: 'notebook', selectedNotebookId: id })
            }
            onSelectTag={(tag) =>
              navigateTo({ activeSection: 'tag', selectedTagName: tag })
            }
            onSelectColor={(color) =>
              navigateTo({ activeSection: 'color', selectedColor: color })
            }
            onOpenPinnedNote={handleOpenPinnedNote}
            onSelectBin={() => navigateTo({ activeSection: 'bin' })}
            onSelectSyncBackup={() => navigateTo({ activeSection: 'sync_backup' })}
            onSelectSettings={() => navigateTo({ activeSection: 'settings' })}
            onOpenNotebooksManager={() =>
              navigateTo({ activeSection: 'notebooks_manager' })
            }
            onOpenTagsManager={() => navigateTo({ activeSection: 'tags_manager' })}
            onToggleTheme={handleToggleTheme}
            workspaces={activeWorkspaces}
            activeWorkspaceId={activeWorkspaceId}
            workspaceNoteCounts={workspaceNoteCounts}
            onSelectWorkspace={handleSelectWorkspace}
            onCreateWorkspace={(name) => handleCreateWorkspace(name, true)}
            onRenameWorkspace={handleRenameWorkspace}
            onRequestDeleteWorkspace={(ws) => setDeleteWorkspaceTarget(ws)}
          />
        )}

        {activeSection === 'sync_backup' ? (
          <Suspense
            fallback={
              <LazyPageSkeleton
                title={resolveShellPageHeaderTitle('sync_backup')}
                portalTarget={pageHeaderSlotEl}
              />
            }
          >
            <SyncBackupPanel
              headerSlotEl={pageHeaderSlotEl}
              workspace={workspace}
              syncRules={syncRules}
              backupRules={backupRules}
              providers={providers}
              runtimeStatus={runtimeStatus}
              lastGlobalSyncAt={lastGlobalSyncAt}
              statusNote={statusNote}
              backupFeedback={backupFeedback}
              onDismissBackupFeedback={() => setBackupFeedback(null)}
              backupWarning={backupStorageWarning}
              onDismissBackupWarning={() => setBackupStorageWarning(null)}
              syncingProviderId={syncingProviderId}
              backingUpDestId={backingUpDestId}
              onSyncNow={() => void handleTriggerSyncNow(true)}
              onOpenSyncRules={() => setSyncRulesOpen(true)}
              onOpenBackupRules={() => setBackupRulesOpen(true)}
              onConnectProvider={(id) => void handleConnectProvider(id)}
              onSyncSingleProvider={(id) => void performProviderSync(id, true)}
              onBackupDestination={(dest) => void handleBackupDestination(dest)}
              onOpenRestore={(dest) => setRestoreDestId(dest)}
              onDisconnectProvider={(id) => void handleDisconnectProvider(id)}
              onOpenConflictNote={(noteId) => {
                setSelectedNoteId(noteId);
                setActiveSection('all_notes');
                setMobileShowEditor(true);
              }}
              onImportLegacyCloudSync={async (passphrase) => {
                const { runManualLegacyCloudImport } = await import(
                  './lib/legacyCloudMigration'
                );
                const res = await runManualLegacyCloudImport({
                  getCurrentWorkspace: () => workspaceRef.current,
                  applyMergedWorkspace: (merged) => {
                    setWorkspace(recheckUnreadableNotesInMemory(merged));
                  },
                  syncPassphrase: passphrase,
                  onGoogleConnected: (session) => {
                    const label =
                      session.email || session.displayName || 'Google Drive';
                    setProviders((prev) => ({
                      ...prev,
                      gdrive: {
                        ...prev.gdrive,
                        connected: true,
                        accountLabel: label,
                        lastError: null,
                        credentials: {
                          accountLabel: label,
                          accessToken: session.accessToken,
                        },
                      },
                    }));
                  },
                  onSyncRulesUpdated: (rules) => {
                    syncRulesRef.current = rules;
                    setSyncRules(rules);
                  },
                  onBackupRulesUpdated: (rules) => {
                    backupRulesRef.current = rules;
                    setBackupRules(rules);
                  },
                  onProvidersUpdated: (nextProviders) => {
                    providersRef.current = nextProviders;
                    setProviders(nextProviders);
                  },
                });
                if (res.status === 'merged' && res.notice) {
                  setStatusNote(res.notice);
                }
                return res;
              }}
              onDismissLegacyCloudSync={() => {
                void import('./lib/legacyCloudMigration').then(
                  ({ dismissLegacyCloudMigration }) => {
                    dismissLegacyCloudMigration();
                  }
                );
                setStatusNote((prev) =>
                  prev && /jivanlekh cloud/i.test(prev) ? null : prev
                );
              }}
              syncLocked={syncLocked}
              scheduledBackupWaitingForPassword={scheduledBackupWaitingForPassword}
              scheduledBackupGoogleAuthDests={scheduledBackupGoogleAuthDests}
              reconnectingGoogleForBackup={reconnectingGoogleForBackup}
              onReconnectGoogleForBackup={() =>
                void handleReconnectGoogleForScheduledBackup()
              }
              scheduledBackupFailureBanner={scheduledBackupFailureBanner}
              onDismissScheduledBackupFailure={() =>
                setScheduledBackupFailureBanner(null)
              }
              onOpenDiagnostics={() => {
                navigateTo({ activeSection: 'settings' });
                setSettingsSubSection('about_diagnostics');
              }}
              onBack={handleNavigateBack}
            />
          </Suspense>
        ) : activeSection === 'bin' ? (
          <Suspense
            fallback={
              <LazyPageSkeleton
                title={resolveShellPageHeaderTitle('bin')}
                portalTarget={pageHeaderSlotEl}
              />
            }
          >
            <TrashBinView
              headerSlotEl={pageHeaderSlotEl}
              deletedNotes={deletedNotes}
              deletedNotebooks={deletedNotebooks}
              deletedReminders={deletedReminders}
              onRestoreNote={handleRestoreNote}
              onHardDeleteNote={handleHardDeleteNote}
              onRestoreNotebook={handleRestoreNotebook}
              onHardDeleteNotebook={handleHardDeleteNotebook}
              onRestoreReminder={handleRestoreReminder}
              onHardDeleteReminder={handleHardDeleteReminder}
              onEmptyBin={handleEmptyBin}
              onBack={handleNavigateBack}
            />
          </Suspense>
        ) : activeSection === 'reminders' ? (
          <Suspense
            fallback={
              <LazyPageSkeleton
                title={resolveShellPageHeaderTitle('reminders')}
                portalTarget={pageHeaderSlotEl}
              />
            }
          >
            <RemindersView
              headerSlotEl={pageHeaderSlotEl}
              reminders={activeReminders}
              notes={activeNotes}
              onCreateReminder={handleCreateReminder}
              onToggleReminder={handleToggleReminder}
              onSoftDeleteReminder={handleSoftDeleteReminder}
              onOpenLinkedNote={(noteId) => {
                setSelectedNoteId(noteId);
                setActiveSection('all_notes');
                setMobileShowEditor(true);
              }}
              onBack={handleNavigateBack}
            />
          </Suspense>
        ) : activeSection === 'settings' ? (
          <Suspense
            fallback={
              <LazyPageSkeleton
                title={resolveShellPageHeaderTitle('settings', settingsSubSection)}
                portalTarget={pageHeaderSlotEl}
              />
            }
          >
            <SettingsView
              headerSlotEl={pageHeaderSlotEl}
              workspace={workspace}
              settings={workspace.settings}
              activePalette={activePalette}
              syncRules={syncRules}
              backupRules={backupRules}
              providers={providers}
              onUpdateSettings={handleUpdateSettings}
              onSelectThemePalette={handleSelectThemePalette}
              onOpenSyncBackupHub={() => navigateTo({ activeSection: 'sync_backup' })}
              onOpenSyncRules={() => setSyncRulesOpen(true)}
              onOpenBackupRules={() => setBackupRulesOpen(true)}
              onBackupLocalNow={() => void handleBackupDestination('local_device')}
              onImportWorkspace={handleRestoreWorkspace}
              onImportMarkdownFiles={handleImportMarkdownFiles}
              onImportParsedNotes={handleImportAppNotes}
              onUndoImportBatch={handleUndoImportBatch}
              onRepairImportedNotes={handleRepairImportedNotes}
              onLockAppNow={() => {
                flushPendingWorkspaceSave();
                setAppLocked(true);
              }}
              onFlushWorkspaceSave={flushPendingWorkspaceSave}
              onOptimizeWorkspaceMedia={(nextWs) => {
                setWorkspace(nextWs);
                flushPendingWorkspaceSave();
              }}
              activeSubSection={settingsSubSection}
              onChangeSubSection={setSettingsSubSection}
              isSyncLockFree={() => !syncLockRef.current}
            />
          </Suspense>
        ) : activeSection === 'notebooks_manager' ||
          activeSection === 'tags_manager' ? (
          <Suspense
            fallback={
              <LazyPageSkeleton
                title={resolveShellPageHeaderTitle(activeSection)}
                portalTarget={pageHeaderSlotEl}
              />
            }
          >
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <NotebooksTagsManagerView
                  headerSlotEl={pageHeaderSlotEl}
                  initialTab={
                    activeSection === 'tags_manager' ? 'tags' : 'notebooks'
                  }
                  notebooks={activeNotebooks}
                  notes={activeNotes}
                  tags={activeTags}
                  notebookViewMode={workspace.settings?.notebookViewMode ?? 'covers'}
                  onChangeNotebookViewMode={(mode) =>
                    handleUpdateSettings({ notebookViewMode: mode })
                  }
                  onSwitchTab={(tab) =>
                    setActiveSection(
                      tab === 'tags' ? 'tags_manager' : 'notebooks_manager'
                    )
                  }
                  onOpenNotebook={(id) =>
                    navigateTo({ activeSection: 'notebook', selectedNotebookId: id })
                  }
                  onCreateNotebook={handleCreateNotebook}
                  onUpdateNotebook={handleUpdateNotebook}
                  onSoftDeleteNotebook={handleSoftDeleteNotebook}
                  onOpenTag={(tagName) =>
                    navigateTo({ activeSection: 'tag', selectedTagName: tagName })
                  }
                  onCreateTag={handleCreateTag}
                  onUpdateTag={handleUpdateTag}
                  onMergeTags={handleMergeTags}
                  onDeleteTag={handleDeleteTag}
                  onMergeDuplicateTags={handleMergeDuplicateTags}
                  onDeleteUnusedTags={handleDeleteUnusedTags}
                  onBack={handleNavigateBack}
                />
              </div>
              <BottomDockNav
                activeTab={activeSection === 'tags_manager' ? 'tags' : 'notebooks'}
                onSelectTab={(tab) => {
                  if (tab === 'notes') {
                    setNoteListDockPage(null);
                    navigateTo({ activeSection: 'all_notes' });
                  } else if (tab === 'notebooks') {
                    setActiveSection('notebooks_manager');
                  } else if (tab === 'tags') {
                    setActiveSection('tags_manager');
                  } else {
                    setNoteListDockPage(tab);
                    navigateTo({ activeSection: 'all_notes' });
                  }
                }}
              />
            </div>
          </Suspense>
        ) : activeSection === 'journal' || activeSection === 'day_notes' ? (
          <Suspense
            fallback={
              <LazyPageSkeleton
                title={resolveShellPageHeaderTitle(activeSection)}
                portalTarget={pageHeaderSlotEl}
              />
            }
          >
            <JournalView
              headerSlotEl={pageHeaderSlotEl}
              notes={activeNotes}
              notebooks={activeNotebooks}
              metadataIndex={metadataIndex}
              initialDateKey={journalInitialDateKey}
              onOpenEntry={(noteId) => {
                setSelectedNoteId(noteId);
                setActiveSection('all_notes');
                setMobileShowEditor(true);
              }}
              onCreateEntry={handleCreateJournalEntry}
              onOpenQuickLog={() => {
                if (!(appLocked && workspace.settings?.appLockEnabled)) {
                  setQuickLogOpen(true);
                }
              }}
              onBack={handleNavigateBack}
            />
          </Suspense>
        ) : activeSection === 'knowledge_graph' ? (
          <Suspense
            fallback={
              <LazyPageSkeleton
                title={resolveShellPageHeaderTitle('knowledge_graph')}
                portalTarget={pageHeaderSlotEl}
              />
            }
          >
            <KnowledgeGraphView
              headerSlotEl={pageHeaderSlotEl}
              notes={activeNotes}
              notebooks={activeNotebooks}
              tags={activeTags}
              selectedNoteId={currentNote?.id ?? null}
              onOpenNote={(noteId) => {
                setSelectedNoteId(noteId);
                setActiveSection('all_notes');
                setMobileShowEditor(true);
              }}
              onLinkNotes={(sourceId, targetId) => {
                const sourceNote = activeNotes.find((n) => n.id === sourceId);
                const targetNote = activeNotes.find((n) => n.id === targetId);
                if (!sourceNote || !targetNote) return;
                const linkSnippet = `\n\nRelated: [${targetNote.title || 'Linked Note'}](note://${targetNote.id})`;
                handleUpdateNote(sourceNote.id, {
                  content: `${(sourceNote.content || '').trimEnd()}${linkSnippet}`,
                });
              }}
              onBack={handleNavigateBack}
            />
          </Suspense>
        ) : (
          <div className="flex-1 flex min-w-0 min-h-0">
            {!focusMode && (
              <div
                className={`${
                  mobileShowEditor ? 'hidden md:flex' : 'flex'
                } w-full md:w-auto h-full`}
              >
                <Profiler id="NoteList" onRender={handleNoteListProfilerRender}>
                <NoteList
                  heading={listHeading}
                  contextKind={
                    activeSection === 'favorites' ||
                    activeSection === 'notebook' ||
                    activeSection === 'tag' ||
                    activeSection === 'color'
                      ? activeSection
                      : 'all_notes'
                  }
                  contextColor={selectedColor}
                  contextNotebook={
                    activeSection === 'notebook'
                      ? activeNotebooks.find((n) => n.id === selectedNotebookId) ??
                        null
                      : null
                  }
                  contextTag={
                    activeSection === 'tag'
                      ? activeTags.find(
                          (t) =>
                            normalizeTagKey(t.name) ===
                            normalizeTagKey(selectedTagName ?? '')
                        ) ?? null
                      : null
                  }
                  backTooltip={backTooltip}
                  notes={visibleNotes}
                  calendarNotes={activeNotes}
                  notebooks={activeNotebooks}
                  notebookViewMode={
                    workspace.settings?.notebookViewMode ?? 'covers'
                  }
                  selectedNoteId={currentNote?.id ?? null}
                  sortBy={sortBy}
                  sortDirection={sortDirection}
                  compact={compactNoteList}
                  indicatorStyle={indicatorStyle}
                  listDateStyle={listDateStyle}
                  hideNoteTitle={Boolean(workspace.settings?.hideNoteTitle)}
                  privacyMode={Boolean(workspace.settings?.privacyMode)}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  onToggleCompact={handleToggleCompactNoteList}
                  onIndicatorStyleChange={handleChangeIndicatorStyle}
                  onListDateStyleChange={handleChangeListDateStyle}
                  onSortChange={(nextSort) => {
                    const nextDir: 'asc' | 'desc' =
                      nextSort === 'title' ? 'asc' : 'desc';
                    const nowIso = new Date().toISOString();
                    setSortBy(nextSort);
                    setSortDirection(nextDir);
                    // Persist sort choice and clear manual sortIndex overrides when user explicitly picks a sort order
                    setWorkspace((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        noteSortBy: nextSort,
                        noteSortDirection: nextDir,
                        updatedAt: nowIso,
                      },
                      notes: prev.notes.map((n) =>
                        typeof n.sortIndex === 'number'
                          ? { ...n, sortIndex: undefined }
                          : n
                      ),
                    }));
                  }}
                  onSortDirectionChange={(nextDir) => {
                    const nowIso = new Date().toISOString();
                    setSortDirection(nextDir);
                    setWorkspace((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        noteSortDirection: nextDir,
                        updatedAt: nowIso,
                      },
                      notes: prev.notes.map((n) =>
                        typeof n.sortIndex === 'number'
                          ? { ...n, sortIndex: undefined }
                          : n
                      ),
                    }));
                  }}
                  onSelectNote={(id) => {
                    flushPendingWorkspaceSave();
                    discardDraftIfActive();
                    setSelectedNoteId(id);
                    setMobileShowEditor(true);
                  }}
                  onCreateNote={handleCreateNote}
                  onCreateInkNote={handleCreateInkNote}
                  onDuplicateNote={handleDuplicateNote}
                  onMoveNotePosition={handleMoveNotePosition}
                  onTogglePinNote={(id) => {
                    const target = activeNotes.find((n) => n.id === id);
                    if (target) {
                      handleUpdateNote(id, { pinned: !target.pinned });
                    }
                  }}
                  onSoftDeleteNote={handleSoftDeleteNote}
                  onBatchUpdateNotes={handleBatchUpdateNotes}
                  onBatchAddTag={handleBatchAddTag}
                  onBatchDuplicateNotes={handleBatchDuplicateNotes}
                  onBatchMergeNotes={handleBatchMergeNotes}
                  onBatchSoftDeleteNotes={handleBatchSoftDeleteNotes}
                  onBack={
                    activeSection !== 'all_notes' ? handleNavigateBack : undefined
                  }
                  headerSlotEl={
                    isNotesView && !focusMode ? noteListHeaderSlotEl : null
                  }
                  onSelectModeChange={setNoteListSelectActive}
                  dockPage={noteListDockPage}
                  onDockPageChange={setNoteListDockPage}
                  tags={activeTags}
                  notebookCounts={notebookCounts}
                  tagCounts={tagCounts}
                  colorCounts={colorCounts}
                  workspaces={activeWorkspaces}
                  activeWorkspaceId={activeWorkspaceId}
                  workspaceNoteCounts={workspaceNoteCounts}
                  pinnedNotes={pinnedNotes}
                  remindersCount={activeReminders.length}
                  deletedCount={
                    deletedNotes.length +
                    deletedNotebooks.length +
                    deletedReminders.length
                  }
                  theme={theme}
                  onToggleTheme={handleToggleTheme}
                  onSelectWorkspace={handleSelectWorkspace}
                  onCreateWorkspace={(name) => handleCreateWorkspace(name, true)}
                  onRenameWorkspace={handleRenameWorkspace}
                  onRequestDeleteWorkspace={(ws) =>
                    setDeleteWorkspaceTarget(ws)
                  }
                  onSelectAllNotes={() =>
                    navigateTo({ activeSection: 'all_notes' })
                  }
                  onSelectFavorites={() =>
                    navigateTo({ activeSection: 'favorites' })
                  }
                  onSelectNotebook={(id) =>
                    navigateTo({
                      activeSection: 'notebook',
                      selectedNotebookId: id,
                    })
                  }
                  onSelectTag={(tag) =>
                    navigateTo({
                      activeSection: 'tag',
                      selectedTagName: tag,
                    })
                  }
                  onSelectColor={(color) =>
                    navigateTo({
                      activeSection: 'color',
                      selectedColor: color,
                    })
                  }
                  onOpenNotebooksManager={() =>
                    navigateTo({ activeSection: 'notebooks_manager' })
                  }
                  onOpenTagsManager={() =>
                    navigateTo({ activeSection: 'tags_manager' })
                  }
                  onSelectDayNotes={() => {
                    setJournalInitialDateKey(null);
                    navigateTo({ activeSection: 'journal' });
                  }}
                  onOpenOrCreateDayNote={handleOpenOrCreateDayNote}
                  onOpenQuickLog={() => {
                    if (!(appLocked && workspace.settings?.appLockEnabled)) {
                      setQuickLogOpen(true);
                    }
                  }}
                  onOpenJournalForDate={handleOpenJournalForDate}
                  metadataIndex={metadataIndex}
                  onSelectReminders={() =>
                    navigateTo({ activeSection: 'reminders' })
                  }
                  onSelectSyncBackup={() =>
                    navigateTo({ activeSection: 'sync_backup' })
                  }
                  onSelectBin={() => navigateTo({ activeSection: 'bin' })}
                  onSelectSettings={() =>
                    navigateTo({ activeSection: 'settings' })
                  }
                  onOpenDiagnostics={() => {
                    recordBreadcrumb('open Diagnostics', 'menu');
                    setSettingsSubSection('about_diagnostics');
                    navigateTo({ activeSection: 'settings' });
                  }}
                  onMarkMoment={() => {
                    recordBreadcrumb('open Mark moment', 'menu');
                    setMarkMomentOpen(true);
                  }}
                />
                </Profiler>
              </div>
            )}

            <div
              className={`${
                mobileShowEditor || focusMode ? 'flex' : 'hidden md:flex'
              } flex-1 flex-col min-w-0 h-full`}
            >
              {/* Multi-Tab Workspace Bar */}
              {!focusMode && openTabNoteIds.length > 1 && (
                <div className="h-8 px-2 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/90 dark:bg-slate-900/90 flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
                  {openTabNoteIds.map((tabId) => {
                    const tabNote =
                      (draftNote && draftNote.id === tabId ? draftNote : null) ||
                      activeNotes.find((n) => n.id === tabId);
                    if (!tabNote) return null;
                    const isCurrentTab = currentNote?.id === tabId;
                    return (
                      <div
                        key={tabId}
                        onClick={() => {
                          flushPendingWorkspaceSave();
                          discardDraftIfActive();
                          setSelectedNoteId(tabId);
                          setMobileShowEditor(true);
                        }}
                        className={`group h-6 pl-2 pr-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer select-none shrink-0 max-w-44 transition-colors ${
                          isCurrentTab
                            ? 'bg-white dark:bg-slate-800 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 font-semibold shadow-2xs'
                            : 'bg-transparent border-transparent hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <FileText className="w-3 h-3 shrink-0 opacity-70" />
                        <span className="truncate">
                          {tabNote.title.trim() || 'Untitled'}
                        </span>
                        <button
                          type="button"
                          aria-label="Close tab"
                          onClick={(e) => handleCloseTab(tabId, e)}
                          className="w-4 h-4 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-rose-500 flex items-center justify-center shrink-0"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {(isDesktopViewport || mobileShowEditor || focusMode) && (
                <Suspense
                  fallback={
                    <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                      Loading editor…
                    </div>
                  }
                >
                  <NoteEditor
                    note={currentNote}
                    allNotes={activeNotes}
                    notebooks={activeNotebooks}
                    tags={activeTags}
                    attachments={currentNoteAttachments}
                    focusMode={focusMode}
                    focusDimUnfocused={Boolean(workspace.settings?.focusDimUnfocused)}
                    readOnlyByDefault={readOnlyByDefault}
                    safeMode={safeModeActive}
                    autoRelockSeconds={workspace.settings?.autoRelockSeconds ?? 5}
                    newlyCreatedNoteId={newlyCreatedNoteId}
                    defaultEditorMode={workspace.settings?.defaultEditorMode}
                    editorFontFamily={workspace.settings?.editorFontFamily}
                    editorFontSize={workspace.settings?.editorFontSize}
                    editorLineHeight={workspace.settings?.editorLineHeight}
                    editorTextAlign={workspace.settings?.editorTextAlign ?? 'left'}
                    spellCheck={workspace.settings?.spellCheck}
                    vimModeEnabled={Boolean(workspace.settings?.vimModeEnabled)}
                    maxRevisionHistory={workspace.settings?.maxRevisionHistory ?? 50}
                    pdfOpenMode={workspace.settings?.pdfOpenMode ?? 'ask'}
                    onToggleFocusMode={() => setFocusMode((f) => !f)}
                    onOpenSidebar={() => setSidebarOpen(true)}
                    onBackMobile={() => {
                      flushPendingWorkspaceSave();
                      discardDraftIfActive();
                      setMobileShowEditor(false);
                    }}
                    onOpenLinkedNote={(targetNoteId) => {
                      flushPendingWorkspaceSave();
                      discardDraftIfActive();
                      setSelectedNoteId(targetNoteId);
                      setMobileShowEditor(true);
                    }}
                    onCreateNote={handleCreateNote}
                    autoFullscreenCanvas={Boolean(
                      autoFullscreenCanvasNoteId && autoFullscreenCanvasNoteId === selectedNoteId
                    )}
                    onExitFullscreenCanvas={() => {
                      flushPendingWorkspaceSave();
                      setAutoFullscreenCanvasNoteId(null);
                    }}
                    onDuplicateNote={handleDuplicateNote}
                    onCreateNoteFromTemplate={handleCreateNoteFromTemplate}
                    syncLabel={activeSyncLabel}
                    isSyncing={runtimeStatus === 'syncing'}
                    onOpenSyncBackup={() => {
                      editorFlushRef.current?.();
                      setActiveSection('sync_backup');
                    }}
                    onUpdateNote={handleUpdateNote}
                    onBulkActivityChange={handleBulkActivityChange}
                    onRegisterFlush={handleRegisterEditorFlush}
                    onUpdateSettings={(patch) => {
                      const activeDraft = draftNoteRef.current;
                      if (activeDraft && selectedNoteId === activeDraft.id) {
                        const nowIso = new Date().toISOString();
                        const committedNote: NoteItem = {
                          ...activeDraft,
                          updatedAt: nowIso,
                        };
                        draftNoteRef.current = null;
                        setDraftNote(null);
                        setWorkspace((prev) => ({
                          ...prev,
                          notes: prev.notes.some((n) => n.id === committedNote.id)
                            ? prev.notes
                            : [committedNote, ...prev.notes],
                          settings: {
                            ...prev.settings,
                            ...patch,
                            updatedAt: nowIso,
                          },
                        }));
                        return;
                      }
                      handleUpdateSettings(patch);
                    }}
                    onSoftDeleteNote={handleSoftDeleteNote}
                    onAddAttachmentMeta={handleAddAttachmentMeta}
                    onSaveCanvasAttachment={handleRegisterCanvasAttachment}
                    onRemoveAttachmentMeta={handleRemoveAttachmentMeta}
                    onScanNoteCompression={async (targetNoteId, preset) => {
                      const { scanWorkspaceOptimizableMedia } = await import(
                        './lib/imageOptimizer'
                      );
                      return scanWorkspaceOptimizableMedia(workspace, {
                        preset,
                        noteIds: [targetNoteId],
                      });
                    }}
                    onCompressNote={async (targetNoteId, preset) => {
                      const { optimizeWorkspaceMedia } = await import('./lib/imageOptimizer');
                      const res = await optimizeWorkspaceMedia(workspace, {
                        preset,
                        noteIds: [targetNoteId],
                      });
                      setWorkspace(res.workspace);
                      flushPendingWorkspaceSave();
                      return {
                        beforeBytes: res.beforeBytes,
                        afterBytes: res.afterBytes,
                        optimizedImages: res.optimizedImages,
                        offloadedInlineImages: res.offloadedInlineImages,
                        simplifiedPoints: res.simplifiedPoints,
                        skippedItems: res.skippedItems,
                      };
                    }}
                    desktopHeaderPortalEl={
                      isNotesView && !focusMode ? editorHeaderSlotEl : null
                    }
                    jivanosOrigin={workspace.settings?.jivanosOrigin}
                    onSaveJivanosOrigin={(origin) =>
                      handleUpdateSettings({
                        jivanosOrigin: origin.trim() || undefined,
                      })
                    }
                    pendingFocusBlockLink={pendingFocusBlockLink}
                    onConsumePendingFocusBlockLink={() =>
                      setPendingFocusBlockLink(null)
                    }
                  />
                </Suspense>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modals (lazy-loaded on demand) */}
      <Suspense fallback={null}>
        {syncRulesOpen && (
          <SyncRulesModal
            open={syncRulesOpen}
            rules={syncRules}
            runtimePassphrase={syncRuntimePassword}
            localNoteCount={workspace.notes.filter((n) => !n.deletedAt).length}
            providers={providers}
            onClose={() => setSyncRulesOpen(false)}
            onSave={async ({
              action,
              nextRules,
              passphrase,
              oldPassphrase,
              replaceConfirmWord,
            }) => {
              const prevRules = syncRulesRef.current;
              const prevEnabled = Boolean(prevRules.syncEncryptionEnabled);
              const nextEnabled = Boolean(nextRules.syncEncryptionEnabled);
              const newPass = passphrase.trim();
              const prevPass = (
                oldPassphrase !== undefined
                  ? oldPassphrase
                  : syncRuntimePasswordRef.current
              ).trim();

              const rawProviderId =
                nextRules.activeProvider !== 'none'
                  ? nextRules.activeProvider
                  : prevRules.activeProvider;
              const activeProviderId: ConcreteProviderId | null =
                rawProviderId !== 'none' &&
                !isSecondaryBackupOnlyProvider(rawProviderId) &&
                !isProviderComingSoon(rawProviderId) &&
                Boolean(providersRef.current[rawProviderId]?.connected)
                  ? rawProviderId
                  : null;

              const resolveActiveProviderSnapshot = async (): Promise<
                ProviderConnectionState | null
              > => {
                if (!activeProviderId) return null;
                const base = providersRef.current[activeProviderId];
                if (!base?.connected) return null;
                if (activeProviderId === 'gdrive') {
                  const { ensureGoogleAccessToken } = await import(
                    './lib/googleAuth'
                  );
                  const token = await ensureGoogleAccessToken(
                    true,
                    base.accountLabel
                  );
                  if (!token) {
                    throw new Error(
                      'Google sign-in is required to verify and update the remote sync file.'
                    );
                  }
                  return {
                    ...base,
                    credentials: {
                      ...(base.credentials ?? {}),
                      accessToken: token,
                    },
                  };
                }
                return base;
              };

              // Case 1: Saving non-passphrase rules while encryption stays OFF
              if (action === 'save_rules' && !prevEnabled && !nextEnabled) {
                clearSyncKeyCache();
                syncRuntimePasswordRef.current = '';
                setSyncRuntimePassword('');
                setSyncLocked(false);
                const updated: SyncRulesConfig = {
                  ...nextRules,
                  syncEncryptionEnabled: false,
                  syncSalt: null,
                  syncKeyCheck: null,
                };
                syncRulesRef.current = updated;
                setSyncRules(updated);
                return { status: 'saved' };
              }

              // Case 2: Turning encryption OFF (requires verified session passphrase first)
              if (action === 'disable_encryption') {
                if (
                  prevEnabled &&
                  (!prevPass || !isSyncKeyVerified(prevRules.syncSalt))
                ) {
                  return {
                    status: 'error',
                    message: SYNC_KEY_NOT_VERIFIED_MESSAGE,
                  };
                }
                if (syncLockRef.current) {
                  return {
                    status: 'error',
                    message:
                      'A sync is currently in progress. Please wait a moment and try again.',
                  };
                }
                flushPendingWorkspaceSave();
                syncLockRef.current = true;
                try {
                  let workspaceToPush = workspaceRef.current;
                  let providerSnapshot: ProviderConnectionState | null = null;
                  if (activeProviderId) {
                    const {
                      computeWorkspaceChangeSignature,
                      pullWorkspaceFromProvider,
                      pushWorkspaceToProvider,
                    } = await import('./lib/providers');
                    providerSnapshot = await resolveActiveProviderSnapshot();
                    if (providerSnapshot) {
                      try {
                        const pullResult = await pullWorkspaceFromProvider(
                          providerSnapshot,
                          workspaceRef.current,
                          prevPass || undefined
                        );
                        if (pullResult?.workspace) {
                          const merged = mergeJivanlekhData(
                            workspaceRef.current,
                            pullResult.workspace
                          );
                          workspaceToPush = merged;
                          const localHash = computeWorkspaceChangeSignature(
                            workspaceRef.current
                          );
                          const mergedHash = computeWorkspaceChangeSignature(merged);
                          if (mergedHash !== localHash) {
                            setWorkspace(recheckUnreadableNotesInMemory(merged));
                          }
                        }
                      } catch (pullErr) {
                        if (pullErr instanceof SyncRemoteDamagedError) {
                          throw pullErr;
                        }
                        if (pullErr instanceof SyncDecryptError) {
                          clearSyncKeyCache();
                          return {
                            status: 'error',
                            message: WRONG_SYNC_PASSPHRASE_MESSAGE,
                          };
                        }
                        throw pullErr;
                      }

                      await pushWorkspaceToProvider(
                        providerSnapshot,
                        workspaceToPush,
                        { encryptionEnabled: false }
                      );
                      const finalHash = computeWorkspaceChangeSignature(
                        workspaceToPush
                      );
                      lastSyncedHashByProviderRef.current[activeProviderId] =
                        finalHash;
                      const syncedAt = new Date().toISOString();
                      setProviders((prev) => ({
                        ...prev,
                        [activeProviderId]: {
                          ...prev[activeProviderId],
                          lastSyncedAt: syncedAt,
                          lastError: null,
                        },
                      }));
                      setLastGlobalSyncAt(syncedAt);
                      setRuntimeStatus('synced');
                      setStatusNote(null);
                    }
                  }

                  clearSyncKeyCache();
                  syncRuntimePasswordRef.current = '';
                  setSyncRuntimePassword('');
                  setSyncLocked(false);
                  setStatusNote(null);
                  setRuntimeStatus((prev) =>
                    prev === 'paused' || prev === 'error' ? 'idle' : prev
                  );
                  const updated: SyncRulesConfig = {
                    ...nextRules,
                    syncEncryptionEnabled: false,
                    syncSalt: null,
                    syncKeyCheck: null,
                  };
                  syncRulesRef.current = updated;
                  setSyncRules(updated);
                  return { status: 'saved' };
                } catch (err) {
                  return {
                    status: 'error',
                    message:
                      err instanceof Error
                        ? err.message
                        : 'Failed to turn off sync encryption.',
                  };
                } finally {
                  syncLockRef.current = false;
                }
              }

              // Case 2b: Forgot passphrase reset — archives existing cloud copy first, then pushes local workspace without reading remote contents or checking old syncKeyCheck, and never writes to workspace.notes
              if (action === 'reset_sync_encryption') {
                if (replaceConfirmWord !== 'REPLACE') {
                  return {
                    status: 'error',
                    message:
                      'Type REPLACE to confirm replacing the cloud copy.',
                  };
                }
                const activeLocalNoteCount = workspaceRef.current.notes.filter(
                  (n) => !n.deletedAt
                ).length;
                if (activeLocalNoteCount === 0) {
                  return {
                    status: 'error',
                    message:
                      'This device has no notes, so replacing the cloud copy would leave it empty.',
                  };
                }
                if (nextEnabled) {
                  if (!newPass) {
                    return {
                      status: 'error',
                      message: 'Enter a new Sync Passphrase.',
                    };
                  }
                  if (newPass.length < MIN_SYNC_PASSPHRASE_LENGTH) {
                    return {
                      status: 'error',
                      message: SYNC_PASSPHRASE_TOO_SHORT_MESSAGE,
                    };
                  }
                }
                if (syncLockRef.current) {
                  return {
                    status: 'error',
                    message:
                      'A sync is currently in progress. Please wait a moment and try again.',
                  };
                }
                flushPendingWorkspaceSave();
                syncLockRef.current = true;
                try {
                  const localSnapshot = workspaceRef.current;
                  let archivedName: string | null = null;
                  let providerSnapshot: ProviderConnectionState | null = null;
                  let computeWorkspaceSigFn:
                    | ((data: JivanlekhWorkspaceData) => string)
                    | null = null;
                  let pushWorkspaceToProviderFn:
                    | typeof import('./lib/providers').pushWorkspaceToProvider
                    | null = null;

                  if (activeProviderId) {
                    const {
                      archiveRemoteSyncFileIfExists,
                      computeWorkspaceChangeSignature,
                      pushWorkspaceToProvider,
                    } = await import('./lib/providers');
                    computeWorkspaceSigFn = computeWorkspaceChangeSignature;
                    pushWorkspaceToProviderFn = pushWorkspaceToProvider;
                    providerSnapshot = await resolveActiveProviderSnapshot();
                    if (providerSnapshot) {
                      const archiveResult =
                        await archiveRemoteSyncFileIfExists(providerSnapshot);
                      archivedName = archiveResult.archiveName;
                    }
                  }

                  const postResetStatusMessage = archivedName
                    ? `Cloud copy replaced. Previous file archived as ${archivedName}.`
                    : providerSnapshot
                      ? 'Cloud copy replaced.'
                      : null;

                  if (nextEnabled) {
                    const nextSalt = generateSyncSalt();
                    clearSyncKeyCache();
                    const { syncKeyCheck: nextKeyCheck } =
                      await createVerifiedSyncKey(newPass, nextSalt);

                    if (
                      activeProviderId &&
                      providerSnapshot &&
                      pushWorkspaceToProviderFn &&
                      computeWorkspaceSigFn
                    ) {
                      try {
                        assertSyncKeyVerifiedForPush(nextSalt);
                        await pushWorkspaceToProviderFn(
                          providerSnapshot,
                          localSnapshot,
                          {
                            syncPassphrase: newPass,
                            syncSalt: nextSalt,
                            syncKeyCheck: nextKeyCheck,
                            encryptionEnabled: true,
                          }
                        );
                      } catch (pushErr) {
                        clearSyncKeyCache();
                        throw pushErr;
                      }
                      const finalHash = computeWorkspaceSigFn(localSnapshot);
                      lastSyncedHashByProviderRef.current[activeProviderId] =
                        finalHash;
                      const syncedAt = new Date().toISOString();
                      setProviders((prev) => ({
                        ...prev,
                        [activeProviderId]: {
                          ...prev[activeProviderId],
                          lastSyncedAt: syncedAt,
                          lastError: null,
                        },
                      }));
                      setLastGlobalSyncAt(syncedAt);
                      setRuntimeStatus('synced');
                    } else {
                      setRuntimeStatus((prev) =>
                        prev === 'paused' || prev === 'error' ? 'idle' : prev
                      );
                    }

                    syncRuntimePasswordRef.current = newPass;
                    setSyncRuntimePassword(newPass);
                    setSyncLocked(false);
                    setStatusNote(postResetStatusMessage);
                    const updated: SyncRulesConfig = {
                      ...nextRules,
                      syncEncryptionEnabled: true,
                      syncSalt: nextSalt,
                      syncKeyCheck: nextKeyCheck,
                    };
                    syncRulesRef.current = updated;
                    setSyncRules(updated);
                    return { status: 'saved' };
                  }

                  // Reset & turn encryption off (push unencrypted local workspace)
                  if (
                    activeProviderId &&
                    providerSnapshot &&
                    pushWorkspaceToProviderFn &&
                    computeWorkspaceSigFn
                  ) {
                    await pushWorkspaceToProviderFn(
                      providerSnapshot,
                      localSnapshot,
                      { encryptionEnabled: false }
                    );
                    const finalHash = computeWorkspaceSigFn(localSnapshot);
                    lastSyncedHashByProviderRef.current[activeProviderId] =
                      finalHash;
                    const syncedAt = new Date().toISOString();
                    setProviders((prev) => ({
                      ...prev,
                      [activeProviderId]: {
                        ...prev[activeProviderId],
                        lastSyncedAt: syncedAt,
                        lastError: null,
                      },
                    }));
                    setLastGlobalSyncAt(syncedAt);
                    setRuntimeStatus('synced');
                  } else {
                    setRuntimeStatus((prev) =>
                      prev === 'paused' || prev === 'error' ? 'idle' : prev
                    );
                  }

                  clearSyncKeyCache();
                  syncRuntimePasswordRef.current = '';
                  setSyncRuntimePassword('');
                  setSyncLocked(false);
                  setStatusNote(postResetStatusMessage);
                  const updated: SyncRulesConfig = {
                    ...nextRules,
                    syncEncryptionEnabled: false,
                    syncSalt: null,
                    syncKeyCheck: null,
                  };
                  syncRulesRef.current = updated;
                  setSyncRules(updated);
                  return { status: 'saved' };
                } catch (err) {
                  return {
                    status: 'error',
                    message:
                      err instanceof Error
                        ? err.message
                        : 'Failed to reset sync encryption.',
                  };
                } finally {
                  syncLockRef.current = false;
                }
              }

              // Case 3: Unlock Sync (re-entry after restart) OR saving non-passphrase rules while unlocked
              // Never generates a new salt and never reaches the Replace dialog.
              if (
                action === 'unlock_sync' ||
                (action === 'save_rules' && prevEnabled && nextEnabled)
              ) {
                const existingSalt =
                  nextRules.syncSalt || prevRules.syncSalt || null;
                const existingKeyCheck =
                  nextRules.syncKeyCheck ?? prevRules.syncKeyCheck ?? null;

                if (action === 'save_rules') {
                  if (!isSyncKeyVerified(existingSalt)) {
                    return {
                      status: 'error',
                      message: SYNC_KEY_NOT_VERIFIED_MESSAGE,
                    };
                  }
                  setSyncLocked(false);
                  const updated: SyncRulesConfig = {
                    ...nextRules,
                    syncEncryptionEnabled: true,
                    syncSalt: existingSalt,
                    syncKeyCheck: existingKeyCheck,
                  };
                  syncRulesRef.current = updated;
                  setSyncRules(updated);
                  return { status: 'saved' };
                }

                if (!newPass) {
                  return {
                    status: 'error',
                    message: WRONG_SYNC_PASSPHRASE_MESSAGE,
                  };
                }

                if (activeProviderId) {
                  if (syncLockRef.current) {
                    return {
                      status: 'error',
                      message:
                        'A sync is currently in progress. Please wait a moment and try again.',
                    };
                  }
                  flushPendingWorkspaceSave();
                  syncLockRef.current = true;
                  try {
                    const {
                      computeWorkspaceChangeSignature,
                      pullWorkspaceFromProvider,
                    } = await import('./lib/providers');
                    const providerSnapshot =
                      await resolveActiveProviderSnapshot();
                    let verifiedSalt = existingSalt;
                    let verifiedKeyCheck = existingKeyCheck;

                    if (providerSnapshot) {
                      clearSyncKeyCache();
                      const pullResult = await pullWorkspaceFromProvider(
                        providerSnapshot,
                        workspaceRef.current,
                        newPass
                      );
                      if (pullResult?.adoptedSyncSalt) {
                        verifiedSalt = pullResult.adoptedSyncSalt;
                        verifiedKeyCheck =
                          pullResult.remoteSyncKeyCheck ??
                          pullResult.createdSyncKeyCheck ??
                          verifiedKeyCheck ??
                          getLastRemoteSyncKeyCheck(verifiedSalt);
                      } else {
                        await unlockSyncAesKey(newPass, verifiedSalt || '', {
                          syncKeyCheck: existingKeyCheck,
                        });
                        verifiedKeyCheck =
                          existingKeyCheck ??
                          getLastRemoteSyncKeyCheck(verifiedSalt);
                      }
                      if (pullResult?.workspace) {
                        const merged = mergeJivanlekhData(
                          workspaceRef.current,
                          pullResult.workspace
                        );
                        const localHash = computeWorkspaceChangeSignature(
                          workspaceRef.current
                        );
                        const mergedHash = computeWorkspaceChangeSignature(merged);
                        if (mergedHash !== localHash) {
                          setWorkspace(recheckUnreadableNotesInMemory(merged));
                        }
                      }
                    } else {
                      clearSyncKeyCache();
                      await unlockSyncAesKey(newPass, verifiedSalt || '', {
                        syncKeyCheck: existingKeyCheck,
                      });
                      verifiedKeyCheck =
                        existingKeyCheck ??
                        getLastRemoteSyncKeyCheck(verifiedSalt);
                    }

                    syncRuntimePasswordRef.current = newPass;
                    setSyncRuntimePassword(newPass);
                    setSyncLocked(false);
                    setStatusNote(null);
                    setRuntimeStatus((prev) =>
                      prev === 'paused' || prev === 'error' ? 'idle' : prev
                    );
                    const updated: SyncRulesConfig = {
                      ...nextRules,
                      syncEncryptionEnabled: true,
                      syncSalt: verifiedSalt,
                      syncKeyCheck: verifiedKeyCheck,
                    };
                    syncRulesRef.current = updated;
                    setSyncRules(updated);
                    return { status: 'saved' };
                  } catch (err) {
                    if (err instanceof SyncRemoteDamagedError) {
                      return {
                        status: 'error',
                        message: err.message,
                      };
                    }
                    if (err instanceof SyncDecryptError) {
                      clearSyncKeyCache();
                      return {
                        status: 'error',
                        message: WRONG_SYNC_PASSPHRASE_MESSAGE,
                      };
                    }
                    return {
                      status: 'error',
                      message:
                        err instanceof Error
                          ? err.message
                          : 'Failed to unlock sync encryption.',
                    };
                  } finally {
                    syncLockRef.current = false;
                  }
                }

                // No connected remote provider: verify against local/last-remote syncKeyCheck only
                try {
                  clearSyncKeyCache();
                  await unlockSyncAesKey(newPass, existingSalt || '', {
                    syncKeyCheck: existingKeyCheck,
                  });
                } catch (err) {
                  if (err instanceof SyncDecryptError) {
                    clearSyncKeyCache();
                    return {
                      status: 'error',
                      message: WRONG_SYNC_PASSPHRASE_MESSAGE,
                    };
                  }
                  return {
                    status: 'error',
                    message:
                      err instanceof Error
                        ? err.message
                        : 'Failed to unlock sync encryption.',
                  };
                }
                const verifiedKeyCheck =
                  existingKeyCheck ?? getLastRemoteSyncKeyCheck(existingSalt);
                syncRuntimePasswordRef.current = newPass;
                setSyncRuntimePassword(newPass);
                setSyncLocked(false);
                setStatusNote(null);
                setRuntimeStatus((prev) =>
                  prev === 'paused' || prev === 'error' ? 'idle' : prev
                );
                const updated: SyncRulesConfig = {
                  ...nextRules,
                  syncEncryptionEnabled: true,
                  syncSalt: existingSalt,
                  syncKeyCheck: verifiedKeyCheck,
                };
                syncRulesRef.current = updated;
                setSyncRules(updated);
                return { status: 'saved' };
              }

              // Case 4: Turning encryption ON (enable_encryption) OR changing to a NEW passphrase (change_passphrase)
              if (!newPass) {
                return {
                  status: 'error',
                  message: 'Enter a Sync Passphrase.',
                };
              }
              if (newPass.length < MIN_SYNC_PASSPHRASE_LENGTH) {
                return {
                  status: 'error',
                  message: SYNC_PASSPHRASE_TOO_SHORT_MESSAGE,
                };
              }
              if (action === 'change_passphrase' && !prevPass) {
                return {
                  status: 'error',
                  message:
                    'Enter your current (old) Sync Passphrase to change it.',
                };
              }

              if (syncLockRef.current) {
                return {
                  status: 'error',
                  message:
                    'A sync is currently in progress. Please wait a moment and try again.',
                };
              }

              flushPendingWorkspaceSave();
              syncLockRef.current = true;
              try {
                let workspaceToPush = workspaceRef.current;
                let providerSnapshot: ProviderConnectionState | null = null;
                let caughtUpWithRemote = false;
                let caughtUpRemoteSalt: string | null = null;
                let caughtUpRemoteKeyCheck =
                  prevRules.syncKeyCheck ?? null;
                let caughtUpRemoteHash: string | null = null;

                if (activeProviderId) {
                  const {
                    computeWorkspaceChangeSignature,
                    pullWorkspaceFromProvider,
                    pushWorkspaceToProvider,
                  } = await import('./lib/providers');
                  providerSnapshot = await resolveActiveProviderSnapshot();

                  if (providerSnapshot) {
                    // Step 4a: Verify remote can be read with the old passphrase (or no encryption for enable_encryption)
                    // Never clear syncKeyCache before prevPass is verified; ignoreCachedKey ensures prevPass is genuinely checked.
                    let pullResult = null;
                    const verifyPullOptions =
                      action === 'change_passphrase'
                        ? { ignoreCachedKey: true, preserveCacheOnError: true }
                        : undefined;
                    try {
                      pullResult = await pullWorkspaceFromProvider(
                        providerSnapshot,
                        workspaceRef.current,
                        action === 'change_passphrase' ? prevPass : undefined,
                        verifyPullOptions
                      );
                    } catch (pullErr) {
                      if (pullErr instanceof SyncRemoteDamagedError) {
                        throw pullErr;
                      }
                      if (pullErr instanceof SyncDecryptError) {
                        // === CATCH-UP BEFORE ERROR: try the new passphrase first ===
                        try {
                          pullResult = await pullWorkspaceFromProvider(
                            providerSnapshot,
                            workspaceRef.current,
                            newPass,
                            verifyPullOptions
                          );
                          if (pullResult?.adoptedSyncSalt) {
                            caughtUpWithRemote = true;
                            caughtUpRemoteSalt = pullResult.adoptedSyncSalt;
                            caughtUpRemoteKeyCheck =
                              pullResult.remoteSyncKeyCheck ??
                              pullResult.createdSyncKeyCheck ??
                              getLastRemoteSyncKeyCheck(caughtUpRemoteSalt);
                          }
                        } catch (secondErr) {
                          if (secondErr instanceof SyncRemoteDamagedError) {
                            throw secondErr;
                          }
                          if (secondErr instanceof SyncDecryptError) {
                            // Mistyped passphrase never reaches Replace — return a plain error
                            return {
                              status: 'error',
                              message:
                                action === 'change_passphrase'
                                  ? "Current passphrase doesn't match"
                                  : WRONG_SYNC_PASSPHRASE_MESSAGE,
                            };
                          }
                          throw secondErr;
                        }
                      } else {
                        throw pullErr;
                      }
                    }

                    // If changing passphrase and remote had no encrypted bundle (null or plaintext),
                    // verify old passphrase against local/last-remote syncKeyCheck before rotating salt (leaving cache intact on mismatch).
                    if (
                      action === 'change_passphrase' &&
                      !pullResult?.adoptedSyncSalt
                    ) {
                      await unlockSyncAesKey(prevPass, prevRules.syncSalt || '', {
                        syncKeyCheck: prevRules.syncKeyCheck ?? null,
                        preserveCacheOnFailure: true,
                      });
                    }

                    if (pullResult?.workspace) {
                      caughtUpRemoteHash = computeWorkspaceChangeSignature(
                        pullResult.workspace
                      );
                      const merged = mergeJivanlekhData(
                        workspaceRef.current,
                        pullResult.workspace
                      );
                      workspaceToPush = merged;
                      const localHash = computeWorkspaceChangeSignature(
                        workspaceRef.current
                      );
                      const mergedHash = computeWorkspaceChangeSignature(merged);
                      if (mergedHash !== localHash) {
                        setWorkspace(recheckUnreadableNotesInMemory(merged));
                      }
                    }

                    // If catch-up succeeded with the new passphrase: adopt remote syncSalt, keep it,
                    // do NOT re-encrypt with a new salt, and only push a normal merged sync if needed.
                    if (caughtUpWithRemote && caughtUpRemoteSalt) {
                      const mergedHash = computeWorkspaceChangeSignature(
                        workspaceToPush
                      );
                      if (
                        !caughtUpRemoteHash ||
                        mergedHash !== caughtUpRemoteHash
                      ) {
                        assertSyncKeyVerifiedForPush(caughtUpRemoteSalt);
                        await pushWorkspaceToProvider(
                          providerSnapshot,
                          workspaceToPush,
                          {
                            syncPassphrase: newPass,
                            syncSalt: caughtUpRemoteSalt,
                            syncKeyCheck: caughtUpRemoteKeyCheck,
                            encryptionEnabled: true,
                          }
                        );
                      }
                      lastSyncedHashByProviderRef.current[activeProviderId] =
                        mergedHash;
                      const syncedAt = new Date().toISOString();
                      setProviders((prev) => ({
                        ...prev,
                        [activeProviderId]: {
                          ...prev[activeProviderId],
                          lastSyncedAt: syncedAt,
                          lastError: null,
                        },
                      }));
                      setLastGlobalSyncAt(syncedAt);
                      setRuntimeStatus('synced');
                      setStatusNote(null);

                      syncRuntimePasswordRef.current = newPass;
                      setSyncRuntimePassword(newPass);
                      setSyncLocked(false);
                      const updated: SyncRulesConfig = {
                        ...nextRules,
                        syncEncryptionEnabled: true,
                        syncSalt: caughtUpRemoteSalt,
                        syncKeyCheck: caughtUpRemoteKeyCheck,
                      };
                      syncRulesRef.current = updated;
                      setSyncRules(updated);
                      return { status: 'saved' };
                    }

                    // Normal rotation / first-time encryption:
                    // generate a fresh syncSalt, derive new key + syncKeyCheck, re-encrypt and push.
                    const nextSalt = generateSyncSalt();
                    clearSyncKeyCache();
                    const { syncKeyCheck: nextKeyCheck } =
                      await createVerifiedSyncKey(newPass, nextSalt);

                    try {
                      assertSyncKeyVerifiedForPush(nextSalt);
                      await pushWorkspaceToProvider(
                        providerSnapshot,
                        workspaceToPush,
                        {
                          syncPassphrase: newPass,
                          syncSalt: nextSalt,
                          syncKeyCheck: nextKeyCheck,
                          encryptionEnabled: true,
                        }
                      );
                    } catch (pushErr) {
                      clearSyncKeyCache();
                      throw pushErr;
                    }

                    const finalHash = computeWorkspaceChangeSignature(
                      workspaceToPush
                    );
                    lastSyncedHashByProviderRef.current[activeProviderId] =
                      finalHash;
                    const syncedAt = new Date().toISOString();
                    setProviders((prev) => ({
                      ...prev,
                      [activeProviderId]: {
                        ...prev[activeProviderId],
                        lastSyncedAt: syncedAt,
                        lastError: null,
                      },
                    }));
                    setLastGlobalSyncAt(syncedAt);
                    setRuntimeStatus('synced');
                    setStatusNote(null);

                    syncRuntimePasswordRef.current = newPass;
                    setSyncRuntimePassword(newPass);
                    setSyncLocked(false);
                    const updated: SyncRulesConfig = {
                      ...nextRules,
                      syncEncryptionEnabled: true,
                      syncSalt: nextSalt,
                      syncKeyCheck: nextKeyCheck,
                    };
                    syncRulesRef.current = updated;
                    setSyncRules(updated);
                    return { status: 'saved' };
                  }
                }

                // No connected remote provider:
                // When changing passphrase, verify the old passphrase against syncKeyCheck first (preserving cache on mismatch).
                if (action === 'change_passphrase') {
                  await unlockSyncAesKey(prevPass, prevRules.syncSalt || '', {
                    syncKeyCheck: prevRules.syncKeyCheck ?? null,
                    preserveCacheOnFailure: true,
                  });
                }

                const nextSalt = generateSyncSalt();
                clearSyncKeyCache();
                const { syncKeyCheck: nextKeyCheck } =
                  await createVerifiedSyncKey(newPass, nextSalt);
                syncRuntimePasswordRef.current = newPass;
                setSyncRuntimePassword(newPass);
                setSyncLocked(false);
                setStatusNote(null);
                const updated: SyncRulesConfig = {
                  ...nextRules,
                  syncEncryptionEnabled: true,
                  syncSalt: nextSalt,
                  syncKeyCheck: nextKeyCheck,
                };
                syncRulesRef.current = updated;
                setSyncRules(updated);
                return { status: 'saved' };
              } catch (err) {
                if (err instanceof SyncDecryptError) {
                  return {
                    status: 'error',
                    message:
                      action === 'change_passphrase'
                        ? "Current passphrase doesn't match"
                        : WRONG_SYNC_PASSPHRASE_MESSAGE,
                  };
                }
                return {
                  status: 'error',
                  message:
                    err instanceof Error
                      ? err.message
                      : 'Failed to update sync encryption.',
                };
              } finally {
                syncLockRef.current = false;
              }
            }}
          />
        )}

        {backupRulesOpen && (
          <BackupRulesModal
            open={backupRulesOpen}
            rules={backupRules}
            runtimePassword={backupRuntimePassword}
            providers={providers}
            onClose={() => setBackupRulesOpen(false)}
            onSave={(next, nextPassword) => {
              const normalizedPass = next.encryptionEnabled
                ? normalizeBackupPassword(nextPassword)
                : '';
              const wasWaiting = scheduledBackupWaitingForPassword;
              backupRulesRef.current = next;
              backupRuntimePasswordRef.current = normalizedPass;
              setBackupRules(next);
              setBackupRuntimePassword(normalizedPass);
              if (!next.encryptionEnabled || normalizedPass.length > 0) {
                setScheduledBackupWaitingForPassword(false);
                if (wasWaiting) {
                  void handleRunScheduledBackups();
                }
              }
            }}
          />
        )}

        {connectingProvider && (
          <ProviderConnectModal
            providerId={connectingProvider}
            onClose={() => setConnectingProvider(null)}
            onConfirmConnect={handleConfirmProviderConnect}
          />
        )}

        {restoreDestId && (
          <RestoreSnapshotModal
            destinationId={restoreDestId}
            defaultDecryptPassword={backupRuntimePassword}
            onClose={() => setRestoreDestId(null)}
            onRestoreWorkspace={handleRestoreWorkspace}
            onPullFromCloudProvider={async (dest) => {
              if (dest !== 'local_device') {
                await performProviderSync(dest, true);
              }
            }}
          />
        )}

        {themePickerOpen && (
          <ThemePickerModal
            open={themePickerOpen}
            activeThemeId={activePalette.id}
            onSelectTheme={handleSelectThemePalette}
            onClose={() => setThemePickerOpen(false)}
          />
        )}

        {deleteWorkspaceTarget && (
          <DeleteWorkspaceModal
            open={Boolean(deleteWorkspaceTarget)}
            targetWorkspace={
              activeWorkspaces.find((w) => w.id === deleteWorkspaceTarget.id) ??
              deleteWorkspaceTarget
            }
            allWorkspaces={activeWorkspaces}
            workspaceNoteCounts={workspaceNoteCounts}
            workspaceNotebookCounts={workspaceNotebookCounts}
            onClose={() => setDeleteWorkspaceTarget(null)}
            onCreateWorkspace={(name) => handleCreateWorkspace(name, false)}
            onMoveWorkspaceItems={handleMoveWorkspaceItems}
            onConfirmDeleteWorkspace={handleConfirmDeleteWorkspace}
          />
        )}
      </Suspense>

      {/* Delete Note(s) Confirmation Modal */}
      {pendingDeleteNoteIds && pendingDeleteNoteIds.length > 0 && (() => {
        const isSingle = pendingDeleteNoteIds.length === 1;
        const singleNote = isSingle
          ? (draftNote && draftNote.id === pendingDeleteNoteIds[0]
              ? draftNote
              : workspace.notes.find((n) => n.id === pendingDeleteNoteIds[0]))
          : null;
        const singleTitle = singleNote?.title?.trim() || 'Untitled Note';

        return (
          <div
            className="fixed inset-0 z-[100] bg-slate-950/60 jl-backdrop-enter flex items-center justify-center p-4 pt-[max(1rem,var(--jl-safe-top))] pb-[max(1rem,var(--jl-safe-bottom))] pl-[max(1rem,var(--jl-safe-left))] pr-[max(1rem,var(--jl-safe-right))]"
            onClick={() => setPendingDeleteNoteIds(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-note-confirm-title"
              className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xl space-y-3.5"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/70 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <h3
                    id="delete-note-confirm-title"
                    className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug break-words"
                  >
                    {isSingle
                      ? `Delete "${singleTitle}"?`
                      : `Delete ${pendingDeleteNoteIds.length} selected notes?`}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {isSingle
                      ? 'This note will be moved to the 30-day Bin. You can restore it anytime within 30 days.'
                      : `These ${pendingDeleteNoteIds.length} notes will be moved to the 30-day Bin. You can restore them anytime within 30 days.`}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingDeleteNoteIds(null)}
                  className="h-8 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    const idsToDelete = pendingDeleteNoteIds;
                    setPendingDeleteNoteIds(null);
                    executeSoftDeleteNotes(idsToDelete);
                  }}
                  className="h-8 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-2xs transition-colors"
                >
                  {isSingle
                    ? 'Delete Note'
                    : `Delete ${pendingDeleteNoteIds.length} Notes`}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Quick Log Bottom Sheet (never shown while app is locked) */}
      {quickLogOpen && !(appLocked && workspace.settings?.appLockEnabled) && (
        <Suspense fallback={null}>
          <QuickLogSheet
            open
            onClose={() => setQuickLogOpen(false)}
            onSave={handleQuickLogSave}
            onSaveAs={handleQuickAddSaveAs}
          />
        </Suspense>
      )}
      {markMomentOpen && (
        <Suspense fallback={null}>
          <MarkMomentModal
            open={markMomentOpen}
            onClose={() => setMarkMomentOpen(false)}
          />
        </Suspense>
      )}

      {shellToastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[max(1rem,var(--jl-safe-bottom))] left-1/2 -translate-x-1/2 z-[120] max-w-sm rounded-xl bg-slate-900 dark:bg-slate-800 text-white px-4 py-2.5 text-xs font-medium shadow-lg border border-slate-700/70 flex items-center gap-3"
        >
          <span>{shellToastMsg}</span>
          <button
            type="button"
            onClick={() => setShellToastMsg(null)}
            className="text-slate-300 hover:text-white text-xs font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Local App Lock Screen Overlay */}
      {appLocked && workspace.settings?.appLockEnabled && (
        <div className="fixed inset-0 z-50 bg-slate-950/92 flex items-center justify-center p-4 pt-[max(1rem,var(--jl-safe-top))] pb-[max(1rem,var(--jl-safe-bottom))] pl-[max(1rem,var(--jl-safe-left))] pr-[max(1rem,var(--jl-safe-right))]">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (unlockVerifying) return;
              setUnlockVerifying(true);
              setUnlockPinError(null);
              try {
                const hashRecord = workspace.settings?.appLockPinHash;
                let matched = false;
                if (hashRecord) {
                  matched = await verifyAppLockPin(unlockPinDraft, hashRecord);
                } else if (workspace.settings?.appLockPin) {
                  matched = unlockPinDraft === workspace.settings.appLockPin;
                  if (matched) {
                    const migratedHash = await hashAppLockPin(unlockPinDraft);
                    setWorkspace((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        appLockPinHash: migratedHash,
                        appLockPin: undefined,
                      },
                    }));
                  }
                }
                if (matched) {
                  appLockedRef.current = false;
                  setAppLocked(false);
                  setUnlockPinDraft('');
                  setUnlockPinError(null);
                  const queued = pendingIncomingNoteTargetRef.current;
                  if (queued) {
                    pendingIncomingNoteTargetRef.current = null;
                    window.setTimeout(() => openNoteTarget(queued), 0);
                  }
                } else {
                  setUnlockPinError('Incorrect App Lock PIN.');
                }
              } finally {
                setUnlockVerifying(false);
              }
            }}
            className="w-full max-w-xs rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center space-y-4 shadow-2xl"
          >
            <div className="relative w-14 h-14 mx-auto">
              <JivanlekhLogo variant="tile" className="w-14 h-14 shadow-md" />
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-slate-900 border border-slate-700 text-[#f27f29] flex items-center justify-center">
                <Lock className="w-2.5 h-2.5" />
              </span>
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">
                JivanLekh is Locked
              </h2>
              <p className="text-xs text-slate-400">
                Enter your App Lock PIN to unlock your workspace.
              </p>
            </div>
            <input
              type="password"
              autoFocus
              value={unlockPinDraft}
              onChange={(e) => setUnlockPinDraft(e.target.value)}
              placeholder="Enter PIN…"
              className="w-full h-10 px-3 rounded-xl border border-slate-700 bg-slate-950 text-center text-sm text-white tracking-widest"
            />
            {unlockPinError && (
              <p className="text-xs text-rose-400">{unlockPinError}</p>
            )}
            <button
              type="submit"
              disabled={unlockVerifying}
              className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold"
            >
              {unlockVerifying ? 'Verifying…' : 'Unlock Workspace'}
            </button>
          </form>
        </div>
      )}
    </div>
    </AppLogoProvider>
  );
}
