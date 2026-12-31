import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  HelpCircle,
  KeyRound,
  Lock,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import type {
  BackupRulesConfig,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  ProviderConnectionState,
  SyncRulesConfig,
  WorkspaceSettings,
} from '../types/jivanlekh';
import {
  BUILT_IN_DARK_THEMES,
  BUILT_IN_LIGHT_THEMES,
  type ThemePalette,
} from '../lib/themePresets';
import {
  THEME_SKINS,
  getSkinById,
  parseExportedSkinJson,
  resolveEffectiveThemeConfig,
  serializeSkinConfig,
  type StitchLevel,
  type ThemeMode,
} from '../lib/themeSkins';
import {
  NOTE_INDICATOR_STYLES,
  normalizeIndicatorStyle,
} from '../lib/storage';
import { ProgressPill } from './NoteList';
import {
  applyPerformanceModeToDocument,
  shouldEnablePerfLite,
  type PerformanceModeSetting,
} from '../utils/motion';
import { PageHeader } from './ui/PageHeader';
import {
  getProviderName,
  listBackupSnapshotsForDestination,
} from '../lib/providerCatalog';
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
import {
  BackupImportError,
  exportNotesAsMarkdownBundleFile,
  exportWorkspaceAsEncryptedFile,
  exportWorkspaceAsJsonFileFull,
  exportWorkspaceAsMarkdownZipFile,
  exportWorkspaceAsMdzFile,
  formatBackupPreviewCounts,
  inspectWorkspaceBackupFile,
  type WorkspaceBackupPreview,
} from '../lib/backupExportImport';
import { JivanlekhLogo, useAppLogo } from './JivanlekhLogo';
import { APP_LOGO_OPTIONS, DEFAULT_APP_LOGO_ID } from '../lib/appLogos';
import {
  NotesImporterPanel,
  type WorkspaceImportOutcome,
} from './NotesImporterPanel';
import {
  WorkspaceBackupPreviewCard,
  type PendingEncryptedBackupFile,
} from './WorkspaceBackupPreviewCard';
import {
  buildSafeFileAccept,
  type ParsedImportedNote,
  type ParsedNotesImportOptions,
  type ParsedNotesImportResult,
  type RepairImportedNotesResult,
  type UndoImportBatchResult,
} from '../lib/notesImporter';
import {
  STORAGE_WARNING_THRESHOLD_PERCENT,
  measureLocalStorageUsage,
} from '../lib/storage';
import {
  getActiveStorageEngine,
  measureIdbAndBrowserStorageUsage,
  requestPersistentStorage,
  type StorageUsageReport,
} from '../lib/workspaceIdb';
import { hashAppLockPin, normalizeBackupPassword } from '../lib/cryptoBackup';
import {
  APP_LICENSE,
  APP_LICENSE_NOTICE,
  APP_NAME,
  APP_VERSION,
} from '../lib/appConfig';
import { THIRD_PARTY_NOTICES } from '../lib/thirdPartyNotices';
import { CHANGELOG_RELEASES } from '../lib/changelog';
import {
  clearPerfDiagnostics,
  formatPerfDiagnosticsReport,
  getPerfDiagnosticsSnapshot,
  setPerfEnabled,
  subscribePerfDiagnostics,
  type PerfDiagnosticsSnapshot,
} from '../lib/perf';
import { getIssueEvents, subscribeAppLogs } from '../lib/appLog';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { openExternalHandoffUrl, validateJivanosOrigin } from '../lib/jivanosLink';

const RECENT_ISSUES_WINDOW_MS = 5 * 60 * 1000;

/** Counts auto-detected errors, warnings, and anomalies inside the recent window. */
export function countRecentAutoDetectedIssues(
  windowMs = RECENT_ISSUES_WINDOW_MS,
  nowMs = Date.now()
): number {
  const cutoff = nowMs - windowMs;
  const events = getIssueEvents();
  let count = 0;
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const ev = events[i];
    if (ev.ts < cutoff) break;
    if (ev.kind === 'error' || ev.kind === 'warn' || ev.kind === 'anomaly') {
      count += 1;
    }
  }
  return count;
}

/** Formats the right-side status text for the Diagnostics Settings hub row. */
export function formatRecentIssuesStatus(count: number): string {
  if (count <= 0) return 'No issues';
  return count === 1 ? '1 issue' : `${count} issues`;
}

export type SettingsSectionId =
  | 'appearance'
  | 'editor'
  | 'behaviour'
  | 'notifications'
  | 'backup_sync'
  | 'importer'
  | 'security'
  | 'help_legal'
  | 'about'
  | 'about_privacy'
  | 'about_notices'
  | 'about_changelog'
  | 'about_perf'
  | 'about_diagnostics';

interface SettingsRowDef {
  id: SettingsSectionId;
  group: 'personalize' | 'data' | 'advanced';
  title: string;
  rightValue?: string;
  keywords: string;
  circleBg: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface Props {
  workspace: JivanlekhWorkspaceData;
  settings: WorkspaceSettings;
  activePalette: ThemePalette;
  syncRules: SyncRulesConfig;
  backupRules: BackupRulesConfig;
  providers: Record<ConcreteProviderId, ProviderConnectionState>;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>) => void;
  onSelectThemePalette: (palette: ThemePalette) => void;
  onOpenSyncBackupHub: () => void;
  onOpenSyncRules: () => void;
  onOpenBackupRules: () => void;
  onBackupLocalNow: () => void;
  onImportWorkspace: (
    data: JivanlekhWorkspaceData,
    label: string,
    mode?: 'merge' | 'replace'
  ) => Promise<WorkspaceImportOutcome>;
  onImportMarkdownFiles: (files: { title: string; content: string }[]) => void;
  onImportParsedNotes: (
    notes: ParsedImportedNote[],
    options: ParsedNotesImportOptions
  ) => Promise<ParsedNotesImportResult>;
  onUndoImportBatch?: (batchId: string) => Promise<UndoImportBatchResult>;
  onRepairImportedNotes?: (
    repairs: Array<{ noteId: string; after: string }>
  ) => Promise<RepairImportedNotesResult>;
  onLockAppNow: () => void;
  onFlushWorkspaceSave?: () => void;
  onOptimizeWorkspaceMedia?: (nextWorkspace: JivanlekhWorkspaceData) => void | Promise<void>;
  activeSubSection?: SettingsSectionId | null;
  onChangeSubSection?: (section: SettingsSectionId | null) => void;
  isSyncLockFree?: () => boolean;
  headerSlotEl?: HTMLElement | null;
}

/** Shared single-row sticky subpage header (Back is handled by the unified Global Top Bar) */
function SettingsSubpageHeader({
  title,
  actions,
  portalTarget = null,
}: {
  title: string;
  onBack?: () => void;
  actions?: React.ReactNode;
  portalTarget?: HTMLElement | null;
}) {
  const node = (
    <PageHeader
      compactSingleRow
      portalTarget={portalTarget}
      title={title}
      actions={actions}
    />
  );
  return portalTarget ? (
    node
  ) : (
    <div className="px-2.5 h-12 flex items-center border-b border-[var(--jl-outline-variant)] shrink-0 sticky top-0 z-30 jl-panel-bg">
      {node}
    </div>
  );
}

/** JivanOS rounded-[22px] tonal card container with optional caption above */
function SettingsCard({
  caption,
  children,
}: {
  caption?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      {caption && (
        <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
          {caption}
        </p>
      )}
      <div className="rounded-[22px] jl-panel-card jl-stitch-ui border overflow-hidden divide-y divide-[var(--jl-outline-variant)] shadow-2xs">
        {children}
      </div>
    </div>
  );
}

function CardRow({
  title,
  description,
  control,
}: {
  title: string;
  description?: string;
  control: React.ReactNode;
}) {
  return (
    <div className="px-4 py-3.5 min-h-[56px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
      <div className="min-w-0 flex-1 pr-1">
        <p className="text-[14px] font-medium text-slate-900 dark:text-slate-100 leading-snug">
          {title}
        </p>
        {description && (
          <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      <div className="shrink-0 flex items-center gap-2">{control}</div>
    </div>
  );
}

function M3Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full transition-colors p-0.5 flex items-center shrink-0 ${
        checked
          ? 'bg-emerald-600 justify-end'
          : 'bg-slate-300 dark:bg-slate-700 justify-start'
      }`}
    >
      <span className="w-5 h-5 rounded-full bg-white shadow-xs block" />
    </button>
  );
}

/** Visual Light / Dark Miniature Workspace Preview Card (JivanOS + JivanLekh-Next hybrid) */
function MiniWorkspacePreview({
  palette,
  active,
  onClick,
}: {
  palette: ThemePalette;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-2 group w-full text-left"
    >
      <div
        className={`w-full rounded-[18px] border-2 overflow-hidden transition-opacity shadow-xs ${
          active
            ? 'border-emerald-500 ring-2 ring-emerald-500/20'
            : 'border-slate-200 dark:border-slate-700 opacity-85 group-hover:opacity-100'
        }`}
        style={{ backgroundColor: palette.background }}
      >
        <div className="grid grid-cols-12 h-28">
          {/* Mini Sidebar */}
          <div
            className="col-span-4 p-2 border-r flex flex-col justify-between"
            style={{
              backgroundColor: palette.secondaryBackground,
              borderColor: palette.border,
            }}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-1">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: palette.accent }}
                />
                <span
                  className="h-1.5 w-9 rounded-full"
                  style={{ backgroundColor: palette.heading }}
                />
              </div>
              <div
                className="h-3.5 rounded px-1 flex items-center"
                style={{ backgroundColor: palette.selectedBackground }}
              >
                <span
                  className="h-1 w-8 rounded-full"
                  style={{ backgroundColor: palette.accent }}
                />
              </div>
              <div
                className="h-1.5 w-8 rounded-full opacity-50"
                style={{ backgroundColor: palette.secondaryParagraph }}
              />
            </div>
            <div
              className="h-1.5 w-6 rounded-full opacity-40"
              style={{ backgroundColor: palette.secondaryParagraph }}
            />
          </div>

          {/* Mini Editor Canvas */}
          <div className="col-span-8 p-2.5 flex flex-col justify-between">
            <div className="space-y-1.5">
              <div
                className="h-2.5 w-3/4 rounded-full"
                style={{ backgroundColor: palette.heading }}
              />
              <div
                className="h-1.5 w-full rounded-full opacity-60"
                style={{ backgroundColor: palette.paragraph }}
              />
              <div
                className="h-1.5 w-5/6 rounded-full opacity-45"
                style={{ backgroundColor: palette.secondaryParagraph }}
              />
            </div>
            <div className="flex items-center justify-between gap-1">
              <span
                className="text-[9.5px] font-semibold truncate"
                style={{ color: palette.secondaryParagraph }}
              >
                {palette.name}
              </span>
              <span
                className="px-2 py-0.5 rounded-md text-[8.5px] font-bold shrink-0"
                style={{
                  backgroundColor: palette.accent,
                  color: palette.accentForeground,
                }}
              >
                {palette.colorScheme === 'dark' ? 'Dark' : 'Light'}
              </span>
            </div>
          </div>
        </div>
      </div>
      <span
        className={`text-xs font-semibold ${
          active
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-slate-600 dark:text-slate-400'
        }`}
      >
        {palette.colorScheme === 'dark' ? 'Dark Mode' : 'Light Mode'}
      </span>
    </button>
  );
}

export function SettingsView({
  workspace,
  settings,
  activePalette,
  syncRules,
  backupRules,
  providers,
  onUpdateSettings,
  onSelectThemePalette,
  onOpenSyncBackupHub,
  onOpenSyncRules,
  onOpenBackupRules,
  onBackupLocalNow,
  onImportWorkspace,
  onImportMarkdownFiles,
  onImportParsedNotes,
  onUndoImportBatch,
  onRepairImportedNotes,
  onLockAppNow,
  onFlushWorkspaceSave,
  onOptimizeWorkspaceMedia,
  activeSubSection,
  onChangeSubSection,
  isSyncLockFree,
  headerSlotEl = null,
}: Props) {
  const activeLogo = useAppLogo();
  const [internalSection, setInternalSection] =
    useState<SettingsSectionId | null>(null);
  const activeSection =
    activeSubSection !== undefined ? activeSubSection : internalSection;
  const setActiveSection = (next: SettingsSectionId | null) => {
    setInternalSection(next);
    onChangeSubSection?.(next);
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [draftPalette, setDraftPalette] = useState<ThemePalette>(activePalette);
  const [pinDraft, setPinDraft] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [optScan, setOptScan] = useState<{
    beforeBytes: number;
    estimatedAfterBytes: number;
    imageCount: number;
    inlineImageCount: number;
    strokeCount: number;
    removableStrokePoints: number;
  } | null>(null);
  const [optPreset, setOptPreset] = useState<'lossless' | 'balanced' | 'smallest'>('balanced');
  const [optRunning, setOptRunning] = useState(false);
  const [optResult, setOptResult] = useState<{
    beforeBytes: number;
    afterBytes: number;
    optimizedImages: number;
    offloadedInlineImages: number;
    simplifiedPoints: number;
    skippedItems: number;
  } | null>(null);
  const [pinStatus, setPinStatus] = useState<string | null>(null);
  const [dictWord, setDictWord] = useState('');
  const [importPass, setImportPass] = useState('');
  const [importStatus, setImportStatus] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [pendingBackupPreview, setPendingBackupPreview] =
    useState<WorkspaceBackupPreview | null>(null);
  const [pendingEncryptedBackup, setPendingEncryptedBackup] =
    useState<PendingEncryptedBackupFile | null>(null);
  const [copiedVersion, setCopiedVersion] = useState(false);
  const [notifStatus, setNotifStatus] = useState<string | null>(null);
  const [noticeSearch, setNoticeSearch] = useState('');
  const [noticesDirectOnly, setNoticesDirectOnly] = useState(false);
  const [perfSnap, setPerfSnap] = useState<PerfDiagnosticsSnapshot>(() =>
    getPerfDiagnosticsSnapshot()
  );
  const [copiedPerf, setCopiedPerf] = useState(false);
  const [diagnosticsOrigin, setDiagnosticsOrigin] = useState<'hub' | 'about'>('hub');
  const [recentIssuesCount, setRecentIssuesCount] = useState<number>(() =>
    countRecentAutoDetectedIssues()
  );

  useEffect(() => {
    if (activeSection !== null) return;
    const refresh = () => setRecentIssuesCount(countRecentAutoDetectedIssues());
    refresh();
    return subscribeAppLogs(refresh);
  }, [activeSection]);

  useEffect(() => {
    if (activeSection !== 'about_perf' && activeSection !== 'about') return;
    setPerfSnap(getPerfDiagnosticsSnapshot());
    return subscribePerfDiagnostics(() => {
      setPerfSnap(getPerfDiagnosticsSnapshot());
    });
  }, [activeSection]);

  const jsonInputId = useId();
  const mdInputId = useId();
  const safeJsonAccept = useMemo(
    () => buildSafeFileAccept('.json,application/json,text/plain'),
    []
  );
  const safeMdAccept = useMemo(
    () => buildSafeFileAccept('.md,.markdown,.txt,text/plain,text/markdown'),
    []
  );

  useEffect(() => {
    setDraftPalette(activePalette);
  }, [activePalette]);

  const activeNotes = workspace.notes.filter((n) => !n.deletedAt);
  const lockedNotesCount = activeNotes.filter((n) => n.locked).length;
  const connectedProviderCount = Object.values(providers).filter(
    (p) => p.connected
  ).length;
  const [skinTransferMessage, setSkinTransferMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [jivanosOriginDraft, setJivanosOriginDraft] = useState(
    () => settings.jivanosOrigin || ''
  );
  const [jivanosOriginMsg, setJivanosOriginMsg] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setJivanosOriginDraft(settings.jivanosOrigin || '');
  }, [settings.jivanosOrigin]);

  const effectiveTheme = useMemo(
    () => resolveEffectiveThemeConfig(settings),
    [
      settings.theme,
      settings.themePresetId,
      settings.skinId,
      settings.themeMode,
      settings.stitchLevel,
      settings.customAccentColor,
    ]
  );
  const activeSkinDef = useMemo(
    () => getSkinById(effectiveTheme.skinId),
    [effectiveTheme.skinId]
  );

  const handleExportSkinJson = () => {
    try {
      const json = serializeSkinConfig({
        skinId: effectiveTheme.skinId,
        themeMode: effectiveTheme.mode,
        stitchLevel: effectiveTheme.stitchLevel,
        customAccentColor: effectiveTheme.customAccentColor,
      });
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jivanlekh-skin-${effectiveTheme.skinId}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setSkinTransferMessage({
        kind: 'success',
        text: `Exported "${activeSkinDef.name}" skin configuration.`,
      });
    } catch (err) {
      setSkinTransferMessage({
        kind: 'error',
        text: `Export failed: ${err instanceof Error ? err.message : 'unknown error'}`,
      });
    }
  };

  const handleImportSkinFile = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseExportedSkinJson(text);
      if (!parsed.ok) {
        setSkinTransferMessage({ kind: 'error', text: parsed.error });
        return;
      }
      const next = parsed.config;
      onUpdateSettings({
        skinId: next.skinId,
        themeMode: next.themeMode,
        theme: next.themeMode === 'light' ? 'light' : 'dark',
        stitchLevel: next.stitchLevel,
        customAccentColor: next.customAccentColor,
      });
      setSkinTransferMessage({
        kind: 'success',
        text: `Imported "${getSkinById(next.skinId).name}" (${next.themeMode}, stitch: ${next.stitchLevel}).`,
      });
    } catch (err) {
      setSkinTransferMessage({
        kind: 'error',
        text: `Could not read skin file: ${err instanceof Error ? err.message : 'unknown error'}`,
      });
    }
  };

  const hasUnsavedTheme = draftPalette.id !== activePalette.id;

  const fontShort =
    settings.editorFontFamily === 'serif'
      ? 'Serif'
      : settings.editorFontFamily === 'mono'
        ? 'Mono'
        : settings.editorFontFamily === 'display'
          ? 'Jakarta'
          : 'Sans';

  const localStorageUsage = useMemo(
    () => measureLocalStorageUsage(),
    [workspace, syncRules, backupRules, providers, activeSection]
  );

  const [idbStorageReport, setIdbStorageReport] = useState<StorageUsageReport | null>(
    null
  );
  const [requestingPersistence, setRequestingPersistence] = useState(false);

  useEffect(() => {
    let active = true;
    void measureIdbAndBrowserStorageUsage(localStorageUsage.usedBytes).then(
      (report) => {
        if (active) {
          setIdbStorageReport(report);
        }
      }
    );
    return () => {
      active = false;
    };
  }, [localStorageUsage.usedBytes, workspace, activeSection]);

  const settingsRows: SettingsRowDef[] = useMemo(
    () => [
      // Group 1: Personalize
      {
        id: 'appearance',
        group: 'personalize',
        title: 'Display & appearance',
        rightValue: activeSkinDef.name,
        keywords:
          'theme dark light amoled warm cream emerald monochrome minimal funky stitch skin warm sepia sage lavender midnight olive periwinkle coral oled black palette compact list appearance logo app icon brand',
        circleBg: 'bg-amber-500',
        icon: Palette,
      },
      {
        id: 'editor',
        group: 'personalize',
        title: 'Editor & typography',
        rightValue: `${settings.editorFontSize ?? 15}px · ${fontShort}`,
        keywords:
          'font size family line height alignment spellcheck dictionary title format markdown blocks editor',
        circleBg: 'bg-indigo-500',
        icon: FileCode2,
      },
      {
        id: 'behaviour',
        group: 'personalize',
        title: 'Behaviour & edit lock',
        rightValue:
          settings.readOnlyByDefault !== false
            ? `Locked · ${settings.autoRelockSeconds ?? 5}s`
            : 'Unlocked',
        keywords:
          'homepage trash bin purge read-only lock default relock delay date format time format behaviour',
        circleBg: 'bg-emerald-500',
        icon: Sliders,
      },
      {
        id: 'notifications',
        group: 'personalize',
        title: 'Notifications & reminders',
        rightValue: settings.notificationsEnabled !== false ? 'On' : 'Off',
        keywords: 'reminders alerts browser permission notifications',
        circleBg: 'bg-blue-500',
        icon: Bell,
      },
      // Group 2: Data & Privacy (JivanOS unified 2-row Data group)
      {
        id: 'backup_sync',
        group: 'data',
        title: 'Backup & sync',
        rightValue: localStorageUsage.isWarning
          ? `${localStorageUsage.percentUsed}% storage used`
          : syncRules.activeProvider !== 'none'
            ? getProviderName(syncRules.activeProvider)
            : connectedProviderCount > 0
              ? `${connectedProviderCount} connected`
              : 'Local only',
        keywords:
          'cloud google drive dropbox webdav nextcloud owncloud minio s3 self-host syncthing servers sync auto-sync lww backup snapshot export import markdown json restore storage quota',
        circleBg: localStorageUsage.isWarning ? 'bg-amber-500' : 'bg-sky-500',
        icon: Cloud,
      },
      {
        id: 'importer',
        group: 'data',
        title: 'Import from notes apps',
        rightValue: '16 formats',
        keywords:
          'import markdown text html textbundle archive zip json backup migration xopp ink svg',
        circleBg: 'bg-teal-500',
        icon: Upload,
      },
      {
        id: 'security',
        group: 'data',
        title: 'Security, vault & privacy',
        rightValue: settings.appLockEnabled
          ? 'PIN On'
          : lockedNotesCount > 0
            ? `${lockedNotesCount} vaulted`
            : 'Standard',
        keywords:
          'lock pin passcode vault xchacha20-poly1305 aes-256-gcm encryption hide title privacy blur telemetry security',
        circleBg: 'bg-rose-500',
        icon: ShieldCheck,
      },
      // Group 3: Support & About
      {
        id: 'about_diagnostics',
        group: 'advanced',
        title: 'Diagnostics & problem report',
        rightValue: formatRecentIssuesStatus(recentIssuesCount),
        keywords:
          'diagnostics problem report copy report mark this moment log speed slow bug error crash support',
        circleBg: recentIssuesCount > 0 ? 'bg-amber-500' : 'bg-indigo-500',
        icon: Activity,
      },
      {
        id: 'help_legal',
        group: 'advanced',
        title: 'Help, shortcuts & legal',
        rightValue: APP_LICENSE,
        keywords:
          'slash commands shortcuts keyboard license open source notices help support',
        circleBg: 'bg-slate-500',
        icon: HelpCircle,
      },
      {
        id: 'about',
        group: 'advanced',
        title: 'About JivanLekh',
        rightValue: `v${APP_VERSION}`,
        keywords:
          'about version info free no account stats jivanlekh privacy security open source notices license',
        circleBg: 'bg-emerald-600',
        icon: BookOpen,
      },
    ],
    [
      activePalette.name,
      settings.editorFontSize,
      settings.readOnlyByDefault,
      settings.autoRelockSeconds,
      settings.notificationsEnabled,
      settings.appLockEnabled,
      fontShort,
      syncRules.activeProvider,
      connectedProviderCount,
      lockedNotesCount,
      localStorageUsage.isWarning,
      localStorageUsage.percentUsed,
      recentIssuesCount,
    ]
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return settingsRows;
    return settingsRows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.keywords.toLowerCase().includes(q) ||
        (r.rightValue?.toLowerCase().includes(q) ?? false)
    );
  }, [searchQuery, settingsRows]);

  const vaultStorageBreakdown = useMemo(() => {
    const encoder = new TextEncoder();
    const byteLen = (value: string) => encoder.encode(value).length;
    let notesBytes = 0;
    let richBlocksBytes = 0;
    let vaultBytes = 0;

    for (const note of workspace.notes) {
      if (note.locked || note.encryptedPayload || note.encryptedContent) {
        vaultBytes += byteLen(
          JSON.stringify(note.encryptedPayload || note.encryptedContent || note.title || '')
        );
        continue;
      }
      const content = note.content || '';
      const richMatches = content.match(
        /```(?:jl-sketch|jl-mermaid|jl-mindmap|jl-flowchart|jl-audio|jl-voice|jl-expense)[\s\S]*?```/g
      );
      let richLen = 0;
      if (richMatches) {
        for (const m of richMatches) richLen += byteLen(m);
      }
      const totalNoteLen = byteLen((note.title || '') + content);
      richBlocksBytes += richLen;
      notesBytes += Math.max(0, totalNoteLen - richLen);
    }

    const attachmentsBytes = (workspace.attachments || [])
      .filter((a) => !a.deletedAt)
      .reduce((acc, a) => acc + (a.size || 0), 0);

    const totalBytes = Math.max(
      1,
      notesBytes + richBlocksBytes + vaultBytes + attachmentsBytes
    );

    const formatBytes = (bytes: number) => {
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    };

    const segments = [
      {
        id: 'notes',
        label: 'Notes & Text',
        bytes: notesBytes,
        pct: Math.max(notesBytes > 0 ? 4 : 0, Math.round((notesBytes / totalBytes) * 100)),
        colorClass: 'bg-emerald-500',
        dotClass: 'bg-emerald-500',
      },
      {
        id: 'rich',
        label: 'Sketches & Blocks',
        bytes: richBlocksBytes,
        pct: Math.max(
          richBlocksBytes > 0 ? 4 : 0,
          Math.round((richBlocksBytes / totalBytes) * 100)
        ),
        colorClass: 'bg-indigo-500',
        dotClass: 'bg-indigo-500',
      },
      {
        id: 'vault',
        label: 'Encrypted Vault',
        bytes: vaultBytes,
        pct: Math.max(vaultBytes > 0 ? 4 : 0, Math.round((vaultBytes / totalBytes) * 100)),
        colorClass: 'bg-amber-500',
        dotClass: 'bg-amber-500',
      },
      {
        id: 'attachments',
        label: 'Attachments',
        bytes: attachmentsBytes,
        pct: Math.max(
          attachmentsBytes > 0 ? 4 : 0,
          Math.round((attachmentsBytes / totalBytes) * 100)
        ),
        colorClass: 'bg-sky-500',
        dotClass: 'bg-sky-500',
      },
    ];

    return {
      totalLabel: formatBytes(notesBytes + richBlocksBytes + vaultBytes + attachmentsBytes),
      noteCount: workspace.notes.filter((n) => !n.deletedAt).length,
      notebookCount: workspace.notebooks.filter((nb) => !nb.deletedAt).length,
      segments,
      formatBytes,
    };
  }, [workspace.notes, workspace.notebooks, workspace.attachments]);

  const lightPreviewPalette =
    draftPalette.colorScheme === 'light'
      ? draftPalette
      : activePalette.colorScheme === 'light'
        ? activePalette
        : BUILT_IN_LIGHT_THEMES[1];

  const darkPreviewPalette =
    draftPalette.colorScheme === 'dark'
      ? draftPalette
      : activePalette.colorScheme === 'dark'
        ? activePalette
        : BUILT_IN_DARK_THEMES[1];

  const newerLocalNotesCount = useMemo(() => {
    if (!pendingBackupPreview) return 0;
    const incomingById = new Map(
      (pendingBackupPreview.workspace.notes || []).map((n) => [n.id, n])
    );
    const backupCreatedMs = pendingBackupPreview.createdAt
      ? Date.parse(pendingBackupPreview.createdAt)
      : NaN;
    let count = 0;
    for (const localNote of workspace.notes) {
      if (localNote.deletedAt) continue;
      const localTs = Date.parse(localNote.updatedAt || '');
      if (!Number.isFinite(localTs)) continue;
      const incoming = incomingById.get(localNote.id);
      if (incoming) {
        const incomingTs = Date.parse(incoming.updatedAt || '');
        if (!Number.isFinite(incomingTs) || localTs > incomingTs) {
          count += 1;
        }
      } else if (Number.isFinite(backupCreatedMs) && localTs > backupCreatedMs) {
        count += 1;
      }
    }
    return count;
  }, [pendingBackupPreview, workspace.notes]);

  const handleExportAllJson = () => {
    onFlushWorkspaceSave?.();
    void exportWorkspaceAsJsonFileFull(workspace);
  };

  const handleExportEncryptedBackup = async () => {
    onFlushWorkspaceSave?.();
    setImportStatus(null);
    try {
      const filename = await exportWorkspaceAsEncryptedFile(workspace, importPass);
      setImportStatus({
        kind: 'success',
        message: `Exported XChaCha20-Poly1305 encrypted backup: ${filename}`,
      });
    } catch (err) {
      setImportStatus({
        kind: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to export encrypted backup.',
      });
    }
  };

  const handleExportAllMarkdown = () => {
    onFlushWorkspaceSave?.();
    exportNotesAsMarkdownBundleFile(activeNotes);
  };

  const handleExportMarkdownZip = async () => {
    onFlushWorkspaceSave?.();
    setImportStatus(null);
    try {
      const filename = await exportWorkspaceAsMarkdownZipFile(workspace);
      setImportStatus({
        kind: 'success',
        message: `Exported structured Markdown archive: ${filename}`,
      });
    } catch (err) {
      setImportStatus({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to export Markdown ZIP archive.',
      });
    }
  };

  const handleExportMdz = async () => {
    onFlushWorkspaceSave?.();
    setImportStatus(null);
    try {
      const filename = await exportWorkspaceAsMdzFile(workspace);
      setImportStatus({
        kind: 'success',
        message: `Exported MDZip bundle: ${filename}`,
      });
    } catch (err) {
      setImportStatus({
        kind: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to export MDZip (.mdz) bundle.',
      });
    }
  };

  const inspectBackupPayload = async (
    text: string,
    filename: string,
    passphrase?: string
  ) => {
    try {
      const preview = await inspectWorkspaceBackupFile(
        text,
        filename,
        passphrase
      );
      setPendingBackupPreview(preview);
      setPendingEncryptedBackup(null);
      setImportStatus(null);
    } catch (err) {
      if (err instanceof BackupImportError) {
        if (err.code === 'PASSWORD_REQUIRED') {
          setPendingEncryptedBackup({ filename, rawText: text, error: null });
          setPendingBackupPreview(null);
          setImportStatus(null);
          return;
        }
        if (err.code === 'WRONG_PASSWORD') {
          setPendingEncryptedBackup({
            filename,
            rawText: text,
            error: err.message,
          });
          setPendingBackupPreview(null);
          setImportStatus(null);
          return;
        }
        setImportStatus({ kind: 'error', message: err.message });
        return;
      }
      setImportStatus({
        kind: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to import JSON backup.',
      });
    }
  };

  const handleImportJsonChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    setImportStatus(null);
    setPendingBackupPreview(null);
    setPendingEncryptedBackup(null);
    try {
      const text = await file.text();
      await inspectBackupPayload(
        text,
        file.name,
        normalizeBackupPassword(importPass) ? importPass : undefined
      );
    } catch (err) {
      setImportStatus({
        kind: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to read JSON backup file.',
      });
    } finally {
      inputEl.value = '';
    }
  };

  const handleConfirmBackupPreviewImport = async (mode: 'merge' | 'replace') => {
    if (!pendingBackupPreview) return;
    setImportStatus(null);
    try {
      const outcome = await onImportWorkspace(
        pendingBackupPreview.workspace,
        pendingBackupPreview.filename,
        mode
      );
      const summary = formatBackupPreviewCounts(pendingBackupPreview.counts);
      const verb =
        mode === 'replace'
          ? 'Replaced workspace with'
          : 'Merged backup into current notes:';
      const safetyNote = outcome?.safetyWarning
        ? ` Warning: ${outcome.safetyWarning}`
        : outcome?.safetySnapshotFilename
          ? ` Safety snapshot saved (${outcome.safetySnapshotFilename}).`
          : '';
      setImportStatus({
        kind: 'success',
        message: `${verb} ${summary} from ${pendingBackupPreview.filename}.${safetyNote}`,
      });
      setPendingBackupPreview(null);
      setPendingEncryptedBackup(null);
    } catch (err) {
      setImportStatus({
        kind: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to apply imported backup.',
      });
    }
  };

  const handleImportMdChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const inputEl = e.currentTarget;
    const pickedFiles = inputEl.files ? Array.from(inputEl.files) : [];
    if (pickedFiles.length === 0) return;
    setImportStatus(null);
    try {
      const imported: { title: string; content: string }[] = [];
      for (const file of pickedFiles) {
        const content = await file.text();
        const title = file.name.replace(/\.(md|markdown|txt)$/i, '');
        imported.push({ title, content });
      }
      if (imported.length === 0) {
        setImportStatus({
          kind: 'error',
          message: 'No readable Markdown or text files were selected.',
        });
        return;
      }
      onImportMarkdownFiles(imported);
      setImportStatus({
        kind: 'success',
        message: `Imported ${imported.length} Markdown/text file(s) as notes.`,
      });
    } catch (err) {
      setImportStatus({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Failed to read the selected Markdown/text files.',
      });
    } finally {
      inputEl.value = '';
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinDraft.trim();
    if (cleaned.length < 4) {
      setPinStatus('PIN must be at least 4 characters.');
      return;
    }
    setPinSaving(true);
    setPinStatus('Securing PIN locally…');
    try {
      const appLockPinHash = await hashAppLockPin(cleaned);
      onUpdateSettings({
        appLockEnabled: true,
        appLockPinHash,
        appLockPin: undefined,
      });
      setPinDraft('');
      setPinStatus('App Lock enabled (stored locally as a salted PBKDF2 hash).');
    } catch (err) {
      setPinStatus(
        err instanceof Error ? err.message : 'Could not save App Lock PIN.'
      );
    } finally {
      setPinSaving(false);
    }
  };

  const handleAddDictionaryWord = (e: React.FormEvent) => {
    e.preventDefault();
    const w = dictWord.trim();
    const cur = settings.customDictionary ?? [];
    if (!w || cur.includes(w)) {
      setDictWord('');
      return;
    }
    onUpdateSettings({ customDictionary: [...cur, w] });
    setDictWord('');
  };

  const handleTestNotification = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifStatus('Browser notifications are not supported in this context.');
      return;
    }
    const perm =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    if (perm === 'granted') {
      new Notification('JivanLekh Reminders', {
        body: 'Reminder notifications are active.',
      });
      setNotifStatus('Test notification delivered.');
    } else {
      setNotifStatus('Notification permission denied by browser.');
    }
  };

  const renderGroupCard = (rows: SettingsRowDef[]) => (
    <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80 shadow-2xs">
      {rows.map((row) => {
        const Icon = row.icon;
        return (
          <button
            key={row.id}
            type="button"
            onClick={() => {
              if (row.id === 'about_diagnostics') setDiagnosticsOrigin('hub');
              setActiveSection(row.id);
            }}
            className="w-full min-h-[56px] px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 active:bg-slate-100/80 dark:active:bg-slate-800 transition flex items-center justify-between gap-3 text-left group"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <span
                className={`w-8 h-8 rounded-full ${row.circleBg} text-white flex items-center justify-center shrink-0 shadow-2xs`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <span className="text-[14.5px] font-medium text-slate-900 dark:text-slate-100 truncate">
                {row.title}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 max-w-[44%]">
              {row.rightValue && (
                <span className="text-[12.5px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                  {row.rightValue}
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-slate-500 transition shrink-0" />
            </div>
          </button>
        );
      })}
    </div>
  );

  const sectionTitles: Record<SettingsSectionId, string> = {
    appearance: 'Display & appearance',
    editor: 'Editor & typography',
    behaviour: 'Behaviour & edit lock',
    notifications: 'Notifications & reminders',
    backup_sync: 'Backup & sync',
    importer: 'Import from other apps',
    security: 'Security, vault & privacy',
    help_legal: 'Help, shortcuts & legal',
    about: 'About',
    about_privacy: 'Privacy & security',
    about_notices: 'Open source notices',
    about_changelog: 'Changelog',
    about_perf: 'Performance diagnostics',
    about_diagnostics: 'Diagnostics',
  };

  const settingsHubHeaderNode = (
    <PageHeader
      compactSingleRow
      portalTarget={headerSlotEl}
      title="Settings"
      search={{
        value: searchQuery,
        onChange: setSearchQuery,
        placeholder: 'Search settings',
        ariaLabel: 'Search settings',
      }}
    />
  );

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto jl-panel-bg">
      {activeSection === null ? (
        headerSlotEl ? (
          settingsHubHeaderNode
        ) : (
          <div className="px-2.5 h-12 flex items-center border-b border-[var(--jl-outline-variant)] shrink-0 sticky top-0 z-30 jl-panel-bg">
            {settingsHubHeaderNode}
          </div>
        )
      ) : (
        <SettingsSubpageHeader
          title={sectionTitles[activeSection]}
          portalTarget={headerSlotEl}
          onBack={() =>
            setActiveSection(
              activeSection === 'about_diagnostics'
                ? diagnosticsOrigin === 'about'
                  ? 'about'
                  : null
                : activeSection === 'about_privacy' ||
                    activeSection === 'about_notices' ||
                    activeSection === 'about_changelog' ||
                    activeSection === 'about_perf'
                  ? 'about'
                  : null
            )
          }
          actions={
            activeSection === 'appearance' && hasUnsavedTheme ? (
              <button
                type="button"
                onClick={() => onSelectThemePalette(draftPalette)}
                className="h-8 px-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
              >
                Save Theme
              </button>
            ) : activeSection === 'backup_sync' ? (
              <button
                type="button"
                onClick={onOpenSyncBackupHub}
                className="h-8 px-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
              >
                Open Hub
              </button>
            ) : undefined
          }
        />
      )}
      <div className="max-w-2xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 pb-16 w-full min-w-0">
        {activeSection === null ? (
          /* ===================== JIVANOS SETTINGS HUB ===================== */
          <div className="space-y-3.5 w-full min-w-0 m3-page-enter">

            {searchQuery.trim() ? (
              filteredRows.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 jl-surface rounded-[22px] border border-slate-200/85 dark:border-slate-800">
                  No settings matching &ldquo;{searchQuery}&rdquo;
                </div>
              ) : (
                renderGroupCard(filteredRows)
              )
            ) : (
              <div className="space-y-3 w-full min-w-0">
                {/* Short About Summary Card */}
                <button
                  type="button"
                  onClick={() => setActiveSection('about')}
                  className="w-full rounded-[22px] px-4 py-3.5 bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border hover:bg-slate-50 dark:hover:bg-slate-800/60 active:bg-slate-100/80 transition flex items-center justify-between gap-3 text-left group shadow-2xs"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <JivanlekhLogo variant="tile" className="w-11 h-11 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[15.5px] font-semibold text-slate-900 dark:text-white leading-tight truncate">
                        {APP_NAME} · v{APP_VERSION}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        Free. No account needed.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-slate-500 transition shrink-0" />
                </button>

                {/* Group 1: Display, Editor, Behaviour, Notifications */}
                <div className="space-y-1.5">
                  <div className="px-1 flex items-center">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-wider bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                      Personalize
                    </span>
                  </div>
                  {renderGroupCard(
                    settingsRows.filter((r) => r.group === 'personalize')
                  )}
                </div>

                {/* Group 2: Backup & Sync (unified) and Security & Privacy */}
                <div className="space-y-1.5">
                  <div className="px-1 flex items-center">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-wider bg-sky-100/80 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
                      Data &amp; Privacy
                    </span>
                  </div>
                  {renderGroupCard(settingsRows.filter((r) => r.group === 'data'))}
                </div>

                {/* Group 3: Help, Shortcuts & About */}
                <div className="space-y-1.5">
                  <div className="px-1 flex items-center">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-wider bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      Support &amp; About
                    </span>
                  </div>
                  {renderGroupCard(
                    settingsRows.filter((r) => r.group === 'advanced')
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ===================== JIVANOS IN-PAGE SUBSCREENS ===================== */
          <div key={activeSection} className="space-y-4 w-full min-w-0 jl-detail-tab-panel">


            {/* 2. DISPLAY & APPEARANCE (Skins, Mode, Stitch, Accent, JSON Export/Import & Legacy Palettes) */}
            {activeSection === 'appearance' && (
              <div className="space-y-4">
                {/* Color Mode: Light / Dark / AMOLED */}
                <SettingsCard caption="Color Mode">
                  <div className="p-3.5 space-y-3">
                    <div
                      role="radiogroup"
                      aria-label="Color mode"
                      className="grid grid-cols-3 gap-2"
                    >
                      {(
                        [
                          { id: 'light', label: 'Light' },
                          { id: 'dark', label: 'Dark' },
                          { id: 'amoled', label: 'AMOLED' },
                        ] as Array<{ id: ThemeMode; label: string }>
                      ).map((modeOpt) => {
                        const selected = effectiveTheme.mode === modeOpt.id;
                        return (
                          <button
                            key={modeOpt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() =>
                              onUpdateSettings({
                                themeMode: modeOpt.id,
                                theme: modeOpt.id === 'light' ? 'light' : 'dark',
                              })
                            }
                            className={`min-h-[44px] px-3 rounded-xl border text-[13px] font-bold inline-flex items-center justify-center gap-1.5 transition-transform active:scale-95 ${
                              selected
                                ? 'jl-primary-btn border-transparent'
                                : 'jl-panel-bg border-[var(--jl-outline-variant)] text-[var(--jl-on-surface)]'
                            }`}
                          >
                            {modeOpt.id === 'light' ? (
                              <Sun className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Moon className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{modeOpt.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-3.5">
                      <MiniWorkspacePreview
                        palette={lightPreviewPalette}
                        active={effectiveTheme.mode === 'light'}
                        onClick={() => {
                          onUpdateSettings({
                            themeMode: 'light',
                            theme: 'light',
                          });
                        }}
                      />
                      <MiniWorkspacePreview
                        palette={darkPreviewPalette}
                        active={effectiveTheme.mode !== 'light'}
                        onClick={() => {
                          onUpdateSettings({
                            themeMode:
                              effectiveTheme.mode === 'amoled'
                                ? 'amoled'
                                : 'dark',
                            theme: 'dark',
                          });
                        }}
                      />
                    </div>
                  </div>
                </SettingsCard>

                {/* Skins Picker with Live Previews */}
                <SettingsCard caption="Theme Skin">
                  <div className="p-3.5 sm:p-4 space-y-2.5">
                    <p className="text-xs text-[var(--jl-muted)]">
                      Switch the workspace surface, header slabs, and accent tokens. Note editor body typography stays unchanged.
                    </p>
                    <div
                      role="radiogroup"
                      aria-label="Theme skin"
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                    >
                      {THEME_SKINS.map((skin) => {
                        const isSelected = effectiveTheme.skinId === skin.id;
                        const preview = skin.modes[effectiveTheme.mode];
                        return (
                          <button
                            key={skin.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            onClick={() =>
                              onUpdateSettings({
                                skinId: skin.id,
                                customAccentColor: null,
                              })
                            }
                            style={{
                              backgroundColor: preview.surface,
                              borderColor: isSelected
                                ? preview.primary
                                : preview.outlineVariant,
                              borderStyle:
                                skin.defaultStitch !== 'off'
                                  ? 'dashed'
                                  : 'solid',
                            }}
                            className={`relative min-h-[44px] p-3 rounded-2xl border-2 text-left space-y-2 transition-transform active:scale-[0.98] ${
                              isSelected ? 'ring-2 ring-[var(--jl-primary)]/40' : ''
                            }`}
                          >
                            <div
                              style={{
                                backgroundColor: preview.surfaceCard,
                                borderColor: preview.outlineVariant,
                              }}
                              className="rounded-xl border p-2.5 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  style={{
                                    color: preview.heading,
                                    fontWeight: skin.boldTitles ? 800 : 700,
                                  }}
                                  className="text-[13px] leading-tight truncate"
                                >
                                  {skin.name}
                                </span>
                                {isSelected && (
                                  <span
                                    style={{
                                      backgroundColor: preview.primary,
                                      color: preview.onPrimary,
                                    }}
                                    className="w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0"
                                  >
                                    <Check className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span
                                  style={{
                                    backgroundColor: preview.primary,
                                    color: preview.onPrimary,
                                  }}
                                  className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                                >
                                  Action
                                </span>
                                <span
                                  style={{
                                    backgroundColor: preview.primaryContainer,
                                    color: preview.onPrimaryContainer,
                                    borderColor:
                                      skin.defaultStitch !== 'off'
                                        ? preview.outline
                                        : preview.outlineVariant,
                                    borderStyle:
                                      skin.defaultStitch !== 'off'
                                        ? 'dashed'
                                        : 'solid',
                                  }}
                                  className="px-2 py-0.5 rounded-full border text-[10px] font-semibold"
                                >
                                  Chip
                                </span>
                              </div>
                            </div>
                            <p
                              style={{ color: preview.muted }}
                              className="text-[11px] leading-snug"
                            >
                              {skin.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                    <div className="pt-2.5 border-t border-[var(--jl-outline-variant)] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--jl-heading)]">
                          Heading Font
                        </span>
                        <span className="text-[11px] text-[var(--jl-muted)]">
                          Offline &amp; Hindi friendly
                        </span>
                      </div>
                      <div
                        role="radiogroup"
                        aria-label="Heading font"
                        className="grid grid-cols-2 gap-2"
                      >
                        {(
                          [
                            { id: 'sans', label: 'Sans' },
                            { id: 'serif', label: 'Serif' },
                          ] as const
                        ).map((opt) => {
                          const selected =
                            effectiveTheme.headingFont === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              data-testid={`heading-font-${opt.id}`}
                              onClick={() =>
                                onUpdateSettings({ headingFont: opt.id })
                              }
                              style={
                                opt.id === 'serif'
                                  ? {
                                      fontFamily:
                                        'Georgia, "Iowan Old Style", "Noto Serif Devanagari", "Kohinoor Devanagari", "Nirmala UI", serif',
                                    }
                                  : undefined
                              }
                              className={`min-h-[44px] px-3 rounded-xl border text-[13px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] ${
                                selected
                                  ? 'border-[var(--jl-primary)] bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)]'
                                  : 'border-[var(--jl-outline-variant)] bg-[var(--jl-surface)] text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                              }`}
                            >
                              {opt.label} · लेख
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </SettingsCard>

                {/* Stitch Details Selector */}
                <SettingsCard caption="Stitch Details">
                  <div className="p-3.5 space-y-2.5">
                    <p className="text-xs text-[var(--jl-muted)]">
                      Dashed stitched borders, patch-style chips, and dashed thumbnail frames. &ldquo;Where it fits&rdquo; applies only to Notebooks, Tags, Journal, and empty states.
                    </p>
                    <div
                      role="radiogroup"
                      aria-label="Stitch details"
                      className="grid grid-cols-3 gap-2"
                    >
                      {(
                        [
                          { id: 'off', label: 'Off' },
                          { id: 'where-it-fits', label: 'Where it fits' },
                          { id: 'everywhere', label: 'Everywhere' },
                        ] as Array<{ id: StitchLevel; label: string }>
                      ).map((opt) => {
                        const selected = effectiveTheme.stitchLevel === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() =>
                              onUpdateSettings({ stitchLevel: opt.id })
                            }
                            className={`min-h-[44px] px-2 rounded-xl border text-[12px] font-bold transition-transform active:scale-95 ${
                              selected
                                ? 'jl-primary-btn border-transparent'
                                : 'jl-panel-bg border-[var(--jl-outline-variant)] text-[var(--jl-on-surface)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </SettingsCard>

                {/* Custom Accent Color & Skin Export/Import */}
                <SettingsCard caption="Custom Accent & Share Skin">
                  <CardRow
                    title="Custom Accent Color"
                    description="Overrides the skin primary and accent color with automatic contrast foreground."
                    control={
                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="color"
                          aria-label="Custom accent color"
                          value={
                            effectiveTheme.customAccentColor ??
                            activeSkinDef.modes[effectiveTheme.mode].primary
                          }
                          onChange={(e) =>
                            onUpdateSettings({
                              customAccentColor: e.target.value.toUpperCase(),
                            })
                          }
                          className="w-11 h-11 rounded-xl border border-[var(--jl-outline-variant)] bg-transparent cursor-pointer p-0.5"
                        />
                        {effectiveTheme.customAccentColor && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSettings({ customAccentColor: null })
                            }
                            className="min-h-[44px] px-3 rounded-xl border border-[var(--jl-outline-variant)] text-xs font-semibold text-[var(--jl-on-surface)]"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    }
                  />
                  <div className="p-3.5 space-y-2.5">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleExportSkinJson}
                        className="min-h-[44px] px-4 rounded-xl jl-primary-btn text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export Skin JSON</span>
                      </button>
                      <label className="min-h-[44px] px-4 rounded-xl border border-[var(--jl-outline-variant)] jl-panel-bg text-[var(--jl-on-surface)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Import Skin JSON</span>
                        <input
                          type="file"
                          accept=".json,application/json"
                          aria-label="Import skin JSON file"
                          onChange={handleImportSkinFile}
                          className="sr-only"
                        />
                      </label>
                    </div>
                    {skinTransferMessage && (
                      <p
                        role={
                          skinTransferMessage.kind === 'error'
                            ? 'alert'
                            : 'status'
                        }
                        className={`text-xs font-medium ${
                          skinTransferMessage.kind === 'error'
                            ? 'text-[var(--jl-danger)]'
                            : 'text-[var(--jl-success)]'
                        }`}
                      >
                        {skinTransferMessage.text}
                      </p>
                    )}
                  </div>
                </SettingsCard>

                {/* App Logo Switcher */}
                <SettingsCard caption="App Logo">
                  <div className="p-3.5 sm:p-4 space-y-2.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Choose your JivanLekh icon style. Updates the sidebar, lock screen, About view, and browser tab icon immediately.
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {APP_LOGO_OPTIONS.map((logo) => {
                        const currentLogoId =
                          settings.appLogoId ?? DEFAULT_APP_LOGO_ID;
                        const isSelected = currentLogoId === logo.id;
                        return (
                          <button
                            key={logo.id}
                            type="button"
                            onClick={() =>
                              onUpdateSettings({ appLogoId: logo.id })
                            }
                            className={`relative flex flex-col items-center gap-2 p-3 rounded-2xl border text-center m3-spring ${
                              isSelected
                                ? 'border-emerald-500 ring-2 ring-emerald-500/80 bg-emerald-50/60 dark:bg-emerald-950/30'
                                : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            {isSelected && (
                              <span className="absolute top-2 right-2 w-4.5 h-4.5 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                                <Check className="w-2.5 h-2.5" />
                              </span>
                            )}
                            <JivanlekhLogo
                              logoId={logo.id}
                              variant="tile"
                              className="w-13 h-13 shadow-sm"
                            />
                            <div className="min-w-0 w-full">
                              <div className="text-[11.5px] font-bold text-slate-900 dark:text-slate-100 truncate">
                                {logo.name}
                              </div>
                              {logo.isDefault && (
                                <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                  Default
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </SettingsCard>

                {/* Built-in Light Palettes */}
                <SettingsCard caption={`Light Palettes (${BUILT_IN_LIGHT_THEMES.length})`}>
                  <div className="p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {BUILT_IN_LIGHT_THEMES.map((pal) => {
                      const isActive = activePalette.id === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => {
                            setDraftPalette(pal);
                            onSelectThemePalette(pal);
                          }}
                          className={`p-2.5 rounded-2xl border text-left m3-spring space-y-2 ${
                            isActive
                              ? 'ring-2 ring-emerald-500 border-emerald-500 shadow-xs'
                              : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                          }`}
                          style={{ backgroundColor: pal.background }}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className="text-[11.5px] font-bold truncate inline-flex items-center gap-1"
                              style={{ color: pal.heading }}
                            >
                              <Sun className="w-3 h-3 opacity-60 shrink-0" />
                              {pal.name}
                            </span>
                            <span
                              className="w-4 h-4 rounded-full flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: pal.accent,
                                color: pal.accentForeground,
                              }}
                            >
                              {isActive && <Check className="w-2.5 h-2.5" />}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            {[
                              pal.secondaryBackground,
                              pal.selectedBackground,
                              pal.accent,
                            ].map((c, idx) => (
                              <span
                                key={idx}
                                className="h-2 flex-1 rounded-xs"
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </SettingsCard>

                {/* Built-in Dark Palettes */}
                <SettingsCard caption={`Dark Palettes (${BUILT_IN_DARK_THEMES.length})`}>
                  <div className="p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {BUILT_IN_DARK_THEMES.map((pal) => {
                      const isActive = activePalette.id === pal.id;
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => {
                            setDraftPalette(pal);
                            onSelectThemePalette(pal);
                          }}
                          className={`p-2.5 rounded-2xl border text-left m3-spring space-y-2 ${
                            isActive
                              ? 'ring-2 ring-emerald-500 border-emerald-500 shadow-xs'
                              : 'border-slate-200 dark:border-slate-700 hover:border-slate-600'
                          }`}
                          style={{ backgroundColor: pal.background }}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className="text-[11.5px] font-bold truncate inline-flex items-center gap-1"
                              style={{ color: pal.heading }}
                            >
                              <Moon className="w-3 h-3 opacity-60 shrink-0" />
                              {pal.name}
                            </span>
                            <span
                              className="w-4 h-4 rounded-full flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: pal.accent,
                                color: pal.accentForeground,
                              }}
                            >
                              {isActive && <Check className="w-2.5 h-2.5" />}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            {[
                              pal.secondaryBackground,
                              pal.selectedBackground,
                              pal.accent,
                            ].map((c, idx) => (
                              <span
                                key={idx}
                                className="h-2 flex-1 rounded-xs"
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </SettingsCard>

                {/* Layout & Density */}
                <SettingsCard caption="Layout & Density">
                  <CardRow
                    title="Compact Note List"
                    description="36px single-line rows with edge-aligned checklist & expense micro progress bars."
                    control={
                      <M3Switch
                        checked={Boolean(settings.compactNoteList)}
                        onChange={(val) =>
                          onUpdateSettings({ compactNoteList: val })
                        }
                        label="Compact Note List"
                      />
                    }
                  />
                  <div className="p-3.5 sm:p-4 space-y-2.5">
                    <div>
                      <p className="text-[13.5px] font-semibold text-[var(--jl-heading)]">
                        Chip style
                      </p>
                      <p className="text-[11.5px] text-[var(--jl-muted)]">
                        Choose how the ₹ expense and ✓ checklist chips render on note cards.
                      </p>
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Chip style"
                      data-testid="settings-chip-style-grid"
                      className="grid grid-cols-3 gap-2"
                    >
                      {NOTE_INDICATOR_STYLES.map((opt) => {
                        const active =
                          normalizeIndicatorStyle(settings.indicatorStyle) ===
                          opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            data-testid={`settings-chip-style-${opt.id}`}
                            onClick={() =>
                              onUpdateSettings({ indicatorStyle: opt.id })
                            }
                            className={`min-h-[56px] px-1.5 py-2 rounded-xl text-[11px] font-semibold flex flex-col items-center justify-center gap-1.5 m3-spring ${
                              active
                                ? 'border-2 bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)] border-[var(--jl-primary)]'
                                : 'border jl-panel-bg border-[var(--jl-outline-variant)] text-[var(--jl-on-surface)]'
                            }`}
                          >
                            <span className="pointer-events-none inline-flex">
                              <ProgressPill
                                variant="expense"
                                styleId={opt.id}
                                percent={50}
                                currency="₹"
                                checked={1}
                                total={2}
                                title={opt.shortLabel}
                              />
                            </span>
                            <span className="text-center leading-tight">
                              {opt.shortLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </SettingsCard>

                {/* Motion & Performance Lite */}
                <SettingsCard caption="Motion & Performance">
                  <div className="p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[13.5px] font-semibold text-[var(--jl-heading)]">
                          Performance Lite
                        </p>
                        <p className="text-[11.5px] text-[var(--jl-muted)]">
                          Plain 150ms ease-out transitions with stagger and bursts off. Auto enables on low-end devices.
                        </p>
                      </div>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[var(--jl-surface-container)] text-[var(--jl-heading)] shrink-0">
                        {shouldEnablePerfLite(settings.performanceMode ?? 'auto')
                          ? 'Lite active'
                          : 'Standard'}
                      </span>
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Performance Lite mode"
                      className="grid grid-cols-3 gap-2"
                    >
                      {(
                        [
                          { id: 'auto', label: 'Auto' },
                          { id: 'on', label: 'On' },
                          { id: 'off', label: 'Off' },
                        ] as Array<{ id: PerformanceModeSetting; label: string }>
                      ).map((opt) => {
                        const currentPref = settings.performanceMode ?? 'auto';
                        const selected = currentPref === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            data-testid={`perf-mode-${opt.id}`}
                            onClick={() => {
                              applyPerformanceModeToDocument(opt.id);
                              onUpdateSettings({ performanceMode: opt.id });
                            }}
                            className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold m3-spring ${
                              selected
                                ? 'jl-primary-btn border-transparent'
                                : 'jl-panel-bg border-[var(--jl-outline-variant)] text-[var(--jl-on-surface)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </SettingsCard>
              </div>
            )}

            {/* 3. EDITOR & TYPOGRAPHY */}
            {activeSection === 'editor' && (
              <div className="space-y-4">
                <SettingsCard caption="Typography & Defaults">
                  <CardRow
                    title="Font Family"
                    description="Primary typeface for blocks and Markdown editing."
                    control={
                      <select
                        value={settings.editorFontFamily || 'sans'}
                        onChange={(e) =>
                          onUpdateSettings({
                            editorFontFamily: e.target
                              .value as WorkspaceSettings['editorFontFamily'],
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
                      >
                        <option value="sans">DM Sans</option>
                        <option value="display">Plus Jakarta Sans</option>
                        <option value="serif">Georgia Serif</option>
                        <option value="mono">JetBrains Mono</option>
                      </select>
                    }
                  />
                  <CardRow
                    title="Font Size"
                    description="Base text size in pixels (10–32px); headings scale proportionally."
                    control={
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={10}
                          max={32}
                          value={settings.editorFontSize ?? 15}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            if (!Number.isNaN(n)) {
                              onUpdateSettings({
                                editorFontSize: Math.min(32, Math.max(10, n)),
                              });
                            }
                          }}
                          className="w-16 h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-center tabular-nums font-semibold"
                        />
                        <span className="text-xs text-slate-400">px</span>
                      </div>
                    }
                  />
                  <CardRow
                    title="Line Height"
                    description="Vertical breathing room between lines of writing."
                    control={
                      <select
                        value={settings.editorLineHeight ?? 1.6}
                        onChange={(e) =>
                          onUpdateSettings({
                            editorLineHeight: Number(e.target.value),
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                      >
                        <option value={1.4}>Compact (1.4)</option>
                        <option value={1.6}>Balanced (1.6)</option>
                        <option value={1.8}>Relaxed (1.8)</option>
                      </select>
                    }
                  />
                  <CardRow
                    title="Default Editor Mode"
                    description="Choose whether notes open in Blocks (/) or raw Markdown."
                    control={
                      <select
                        value={settings.defaultEditorMode || 'blocks'}
                        onChange={(e) =>
                          onUpdateSettings({
                            defaultEditorMode: e.target.value as
                              | 'blocks'
                              | 'markdown',
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      >
                        <option value="blocks">Blocks (/)</option>
                        <option value="markdown">Raw Markdown</option>
                      </select>
                    }
                  />
                  <CardRow
                    title="Default Note Title Format"
                    description="Supports $date$ and $time$ placeholders (blank for untitled)."
                    control={
                      <input
                        type="text"
                        value={settings.defaultTitleFormat || ''}
                        onChange={(e) =>
                          onUpdateSettings({ defaultTitleFormat: e.target.value })
                        }
                        placeholder="Note $date$"
                        className="w-36 sm:w-44 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      />
                    }
                  />
                  <CardRow
                    title="Spell Checker"
                    description="Highlight spelling mistakes while editing notes."
                    control={
                      <M3Switch
                        checked={settings.spellCheck !== false}
                        onChange={(val) =>
                          onUpdateSettings({ spellCheck: val })
                        }
                        label="Spell Checker"
                      />
                    }
                  />
                  <CardRow
                    title="Vim Modal Editing Mode"
                    description="Enable NORMAL / INSERT / VISUAL modal keybindings (Esc, i, v, j/k, gg/G, /, :w) across all notes."
                    control={
                      <M3Switch
                        checked={Boolean(settings.vimModeEnabled)}
                        onChange={(val) =>
                          onUpdateSettings({ vimModeEnabled: val })
                        }
                        label="Vim Modal Editing Mode"
                      />
                    }
                  />
                </SettingsCard>

                <SettingsCard caption="Custom Dictionary">
                  <div className="p-4 space-y-3">
                    <form
                      onSubmit={handleAddDictionaryWord}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={dictWord}
                        onChange={(e) => setDictWord(e.target.value)}
                        placeholder="Add custom word (e.g. JivanLekh)…"
                        className="flex-1 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      />
                      <button
                        type="submit"
                        className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    </form>
                    {(settings.customDictionary ?? []).length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {(settings.customDictionary ?? []).map((word) => (
                          <span
                            key={word}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
                          >
                            {word}
                            <button
                              type="button"
                              aria-label={`Remove ${word}`}
                              onClick={() =>
                                onUpdateSettings({
                                  customDictionary: (
                                    settings.customDictionary ?? []
                                  ).filter((w) => w !== word),
                                })
                              }
                              className="text-slate-400 hover:text-rose-500"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        No custom dictionary words added yet.
                      </p>
                    )}
                  </div>
                </SettingsCard>
              </div>
            )}

            {/* 4. BEHAVIOUR & EDIT LOCK */}
            {activeSection === 'behaviour' && (
              <div className="space-y-4">
                <SettingsCard caption="Edit Protection">
                  <CardRow
                    title="Lock Each Note by Default"
                    description="Existing notes open read-only to prevent accidental edits. New notes start unlocked."
                    control={
                      <M3Switch
                        checked={settings.readOnlyByDefault !== false}
                        onChange={(val) =>
                          onUpdateSettings({ readOnlyByDefault: val })
                        }
                        label="Lock Each Note by Default"
                      />
                    }
                  />
                  <CardRow
                    title="Auto-Relock Delay"
                    description="Relock an unlocked note automatically after switching to another note."
                    control={
                      <select
                        value={settings.autoRelockSeconds ?? 5}
                        onChange={(e) =>
                          onUpdateSettings({
                            autoRelockSeconds: Number(e.target.value),
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                      >
                        <option value={0}>Immediate</option>
                        <option value={3}>3 seconds</option>
                        <option value={5}>5 seconds (Default)</option>
                        <option value={15}>15 seconds</option>
                        <option value={30}>30 seconds</option>
                      </select>
                    }
                  />
                </SettingsCard>

                <SettingsCard caption="General & Trash">
                  <CardRow
                    title="Default Homepage"
                    description="Section shown first when launching JivanLekh."
                    control={
                      <select
                        value={settings.defaultHomepage || 'all_notes'}
                        onChange={(e) =>
                          onUpdateSettings({
                            defaultHomepage: e.target
                              .value as WorkspaceSettings['defaultHomepage'],
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      >
                        <option value="all_notes">All Notes</option>
                        <option value="favorites">Favorites</option>
                        <option value="reminders">Reminders</option>
                      </select>
                    }
                  />
                  <CardRow
                    title="Date Format"
                    description="Permanent DD-MM-YYYY format across the app, exports, logs, and filenames."
                    control={
                      <span
                        data-testid="settings-date-format-badge"
                        className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono font-semibold inline-flex items-center tabular-nums text-slate-800 dark:text-slate-200"
                      >
                        DD-MM-YYYY
                      </span>
                    }
                  />
                  <CardRow
                    title="Time Format"
                    description="12-hour (AM/PM) or 24-hour clock."
                    control={
                      <select
                        value={settings.dateFormat || '12h'}
                        onChange={(e) =>
                          onUpdateSettings({
                            dateFormat: e.target.value as '12h' | '24h',
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      >
                        <option value="12h">12-hour (AM/PM)</option>
                        <option value="24h">24-hour</option>
                      </select>
                    }
                  />
                  <CardRow
                    title="Trash / Bin Cleanup Interval"
                    description="Auto-purge tombstoned items after this duration."
                    control={
                      <select
                        value={settings.autoPurgeDays || 30}
                        onChange={(e) =>
                          onUpdateSettings({
                            autoPurgeDays: Number(e.target.value),
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                      >
                        <option value={7}>7 days</option>
                        <option value={14}>14 days</option>
                        <option value={30}>30 days (Default)</option>
                        <option value={60}>60 days</option>
                        <option value={90}>90 days</option>
                      </select>
                    }
                  />
                  <CardRow
                    title="Note Version History Limit"
                    description="Number of timestamped revision snapshots retained per note."
                    control={
                      <select
                        value={settings.maxRevisionHistory ?? 50}
                        onChange={(e) =>
                          onUpdateSettings({
                            maxRevisionHistory: Number(e.target.value),
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                      >
                        <option value={10}>10 snapshots</option>
                        <option value={50}>50 snapshots (Default)</option>
                        <option value={100}>100 snapshots</option>
                        <option value={500}>500 snapshots</option>
                        <option value={5000}>Unlimited (5000)</option>
                      </select>
                    }
                  />
                  <CardRow
                    title="3rd-Party PDF Reader Handoff"
                    description="Zero-bloat external PDF opening (never bundles a heavy internal PDF engine)."
                    control={
                      <select
                        value={settings.pdfOpenMode || 'ask'}
                        onChange={(e) =>
                          onUpdateSettings({
                            pdfOpenMode: e.target
                              .value as WorkspaceSettings['pdfOpenMode'],
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      >
                        <option value="ask">Always Ask 3rd-Party App</option>
                        <option value="system_default">System Default PDF App</option>
                        <option value="android_intent">Android / JivanOS App Chooser</option>
                        <option value="google_viewer">External PDF Web Viewer</option>
                      </select>
                    }
                  />
                </SettingsCard>

                <SettingsCard caption="JivanOS Integration">
                  <div className="px-4 py-3.5 space-y-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        JivanOS address
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Origin where JivanOS runs (for example <code className="text-[11px]">https://jivanos.app</code> or <code className="text-[11px]">http://localhost:5174</code>).
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        aria-label="JivanOS address"
                        data-testid="settings-jivanos-origin-input"
                        value={jivanosOriginDraft}
                        onChange={(e) => {
                          setJivanosOriginDraft(e.target.value);
                          setJivanosOriginMsg(null);
                        }}
                        placeholder="https://jivanos.app"
                        className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const check = validateJivanosOrigin(jivanosOriginDraft);
                            if (!check.ok) {
                              setJivanosOriginMsg({ kind: 'error', text: check.message });
                              return;
                            }
                            onUpdateSettings({ jivanosOrigin: check.origin });
                            setJivanosOriginDraft(check.origin);
                            setJivanosOriginMsg({ kind: 'success', text: 'Saved JivanOS address.' });
                          }}
                          className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity"
                        >
                          Save
                        </button>
                        {settings.jivanosOrigin && (
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateSettings({ jivanosOrigin: undefined });
                              setJivanosOriginDraft('');
                              setJivanosOriginMsg({ kind: 'success', text: 'Cleared JivanOS address.' });
                            }}
                            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            Clear
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const targetOrigin = jivanosOriginDraft.trim() || settings.jivanosOrigin || '';
                            const check = validateJivanosOrigin(targetOrigin);
                            if (!check.ok) {
                              setJivanosOriginMsg({ kind: 'error', text: check.message });
                              return;
                            }
                            void openExternalHandoffUrl(check.origin);
                          }}
                          className="min-h-[44px] px-3.5 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/35 text-xs font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1.5 hover:bg-sky-100 dark:hover:bg-sky-900/45"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span>Test link</span>
                        </button>
                      </div>
                    </div>
                    {jivanosOriginMsg && (
                      <p
                        className={`text-xs font-medium ${
                          jivanosOriginMsg.kind === 'error'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {jivanosOriginMsg.text}
                      </p>
                    )}
                  </div>
                </SettingsCard>
              </div>
            )}

            {/* 5. NOTIFICATIONS */}
            {activeSection === 'notifications' && (
              <SettingsCard caption="Reminders & Alerts">
                <CardRow
                  title="Reminder Notifications"
                  description="Show alerts for scheduled note reminders."
                  control={
                    <M3Switch
                      checked={settings.notificationsEnabled !== false}
                      onChange={(val) =>
                        onUpdateSettings({ notificationsEnabled: val })
                      }
                      label="Reminder Notifications"
                    />
                  }
                />
                <CardRow
                  title="Test Browser Notification"
                  description={
                    notifStatus ||
                    'Verify browser notification permissions on this device.'
                  }
                  control={
                    <button
                      type="button"
                      onClick={() => void handleTestNotification()}
                      className="h-8 px-3.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Send Test
                    </button>
                  }
                />
              </SettingsCard>
            )}

            {/* 6. UNIFIED BACKUP & SYNC (Reuses shared 6-section components; stitch off) */}
            {activeSection === 'backup_sync' && (() => {
              const activeProviderName =
                syncRules.activeProvider === 'none'
                  ? 'Off (Manual)'
                  : getProviderName(syncRules.activeProvider);
              const isAutoSyncActive =
                syncRules.activeProvider !== 'none' &&
                Boolean(providers[syncRules.activeProvider]?.connected);
              const localSnapshots =
                listBackupSnapshotsForDestination('local_device');
              const lastBackup = getLastBackupInfo(
                backupRules,
                providers,
                localSnapshots
              );
              const deviceOnly = isBackupDeviceOnly(
                providers,
                localSnapshots.length
              );
              const lastSyncedAt =
                syncRules.activeProvider !== 'none'
                  ? providers[syncRules.activeProvider]?.lastSyncedAt ?? null
                  : null;
              const syncTone = computeSyncStatusTone({
                syncRules,
                providers,
                runtimeStatus: 'idle',
              });
              const backupTone = computeBackupStatusTone({
                storageWarning: localStorageUsage.isWarning,
                hasAnyBackup: Boolean(lastBackup.atIso),
                deviceOnly,
              });
              const attentionItems: AttentionBannerItem[] = [];
              if (localStorageUsage.isWarning) {
                attentionItems.push({
                  id: 'storage-warning',
                  tone:
                    localStorageUsage.percentUsed >= 90 ? 'red' : 'amber',
                  message: `Storage is ${localStorageUsage.percentUsed}% full (warning at ${STORAGE_WARNING_THRESHOLD_PERCENT}%). Export a backup or free up space to prevent save failures.`,
                  actionLabel: 'Export now',
                  onAction: () => {
                    onFlushWorkspaceSave?.();
                    void exportWorkspaceAsJsonFileFull(workspace);
                  },
                });
              }

              return (
                <div data-stitch-override="off" className="space-y-5">
                  {/* (1) Status card */}
                  <SyncBackupStatusCard
                    syncProviderName={activeProviderName}
                    syncStatusText={formatSyncTimePlain({
                      lastSyncedAt,
                      runtimeStatus: 'idle',
                      isAutoSyncActive,
                    })}
                    syncEncrypted={Boolean(syncRules.syncEncryptionEnabled)}
                    syncTone={syncTone}
                    isSyncing={false}
                    canSyncNow={isAutoSyncActive}
                    onSyncNow={onOpenSyncBackupHub}
                    backupLastText={lastBackup.timeText}
                    backupLastPlace={lastBackup.place}
                    backupNextText={formatNextScheduledBackup(backupRules)}
                    backupTone={backupTone}
                    isBackingUp={false}
                    onBackupNow={onBackupLocalNow}
                  />

                  {/* (2) Needs attention list */}
                  <SyncBackupAttentionList
                    items={attentionItems}
                    conflicts={workspace.conflicts}
                  />

                  {/* (3) Providers (unified list) */}
                  <SyncBackupProvidersSection
                    syncRules={syncRules}
                    providers={providers}
                    syncingProviderId={null}
                    backingUpDestId={null}
                    onConnect={onOpenSyncBackupHub}
                    onSyncProvider={onOpenSyncBackupHub}
                    onBackupProvider={onOpenSyncBackupHub}
                    onOpenSyncRules={onOpenSyncRules}
                    onOpenBackupRules={onOpenBackupRules}
                    onOpenRestore={onOpenSyncBackupHub}
                    onDisconnect={onOpenSyncBackupHub}
                  />

                  {/* (4) Extra backup copies */}
                  <SyncBackupExtraCopiesSection
                    providers={providers}
                    onConnect={onOpenSyncBackupHub}
                    onSyncProvider={onOpenSyncBackupHub}
                    onBackupProvider={onOpenSyncBackupHub}
                    onOpenSyncRules={onOpenSyncRules}
                    onOpenBackupRules={onOpenBackupRules}
                    onOpenRestore={onOpenSyncBackupHub}
                    onDisconnect={onOpenSyncBackupHub}
                  />

                  {/* (5) Backups summary */}
                  <SyncBackupSummaryCard
                    backupRules={backupRules}
                    localSnapshotCount={localSnapshots.length}
                    deviceOnly={deviceOnly}
                    isBackingUpLocal={false}
                    onBackupLocalNow={onBackupLocalNow}
                    onOpenRestore={onOpenSyncBackupHub}
                    onOpenBackupRules={onOpenBackupRules}
                  />

                  {/* (6) Advanced (collapsed) — Sync rules, encryption, storage, import/export, diagnostics */}
                  <SyncBackupAdvancedSection
                    syncEncrypted={Boolean(syncRules.syncEncryptionEnabled)}
                    backupEncrypted={Boolean(backupRules.encryptionEnabled)}
                    onOpenSyncRules={onOpenSyncRules}
                    onOpenBackupRules={onOpenBackupRules}
                    onOpenDiagnostics={() =>
                      setActiveSection('about_diagnostics')
                    }
                  >
                    <SettingsCard caption="Local Vault Storage">
                      <div className="p-4 space-y-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <div>
                            <p className="text-[13.5px] font-semibold text-[var(--jl-heading)]">
                              Offline-First Local Footprint
                            </p>
                            <p className="text-[11.5px] text-[var(--jl-muted)]">
                              {vaultStorageBreakdown.noteCount} notes ·{' '}
                              {vaultStorageBreakdown.notebookCount} notebooks stored on this device
                            </p>
                          </div>
                          <span
                            style={{ color: 'var(--jl-success)' }}
                            className="text-sm font-bold tabular-nums shrink-0"
                          >
                            {vaultStorageBreakdown.totalLabel}
                          </span>
                        </div>

                        <div className="h-2.5 w-full rounded-full bg-[var(--jl-surface-container)] overflow-hidden p-0.5 relative">
                          {vaultStorageBreakdown.segments.map((seg, idx) => {
                            if (seg.bytes <= 0) return null;
                            const priorPct = vaultStorageBreakdown.segments
                              .slice(0, idx)
                              .reduce((sum, item) => sum + (item.bytes > 0 ? item.pct : 0), 0);
                            return (
                              <div
                                key={seg.id}
                                className={`h-full rounded-full ${seg.colorClass} jl-progress-fill absolute inset-y-0.5 left-0.5 right-0.5`}
                                style={{
                                  transform: `translate3d(${priorPct}%, 0, 0) scaleX(${Math.max(0.02, Math.min(1, seg.pct / 100))})`,
                                  transformOrigin: 'left center',
                                }}
                                title={`${seg.label}: ${vaultStorageBreakdown.formatBytes(seg.bytes)}`}
                              />
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {vaultStorageBreakdown.segments.map((seg) => (
                            <div
                              key={seg.id}
                              className="flex items-center gap-1.5 min-w-0 text-[11px]"
                            >
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${seg.dotClass}`}
                              />
                              <span className="text-[var(--jl-muted)] truncate">
                                {seg.label}
                              </span>
                              <span className="ml-auto font-semibold tabular-nums text-[var(--jl-heading)] shrink-0">
                                {vaultStorageBreakdown.formatBytes(seg.bytes)}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="pt-3 border-t border-[var(--jl-outline-variant)] space-y-2.5">
                          {(() => {
                            const activeEngine =
                              idbStorageReport?.engine ?? getActiveStorageEngine();
                            const isIdb = activeEngine === 'indexeddb';
                            const spaceUsedBytes =
                              idbStorageReport?.totalSpaceUsedBytes ??
                              localStorageUsage.usedBytes;
                            const quotaBytes = isIdb
                              ? idbStorageReport?.browserQuotaBytes ?? null
                              : localStorageUsage.limitBytes;
                            const pctUsed =
                              quotaBytes && quotaBytes > 0
                                ? Math.min(
                                    100,
                                    Math.round((spaceUsedBytes / quotaBytes) * 100)
                                  )
                                : isIdb
                                  ? 0
                                  : localStorageUsage.percentUsed;
                            const persistentState =
                              idbStorageReport?.persistentState ?? 'unsupported';
                            const persistentLabel =
                              persistentState === 'granted'
                                ? 'Granted'
                                : persistentState === 'not-granted'
                                  ? 'Not granted'
                                  : 'Unsupported';

                            return (
                              <>
                                <div className="flex items-baseline justify-between gap-2">
                                  <div>
                                    <p className="text-[12.5px] font-semibold text-[var(--jl-heading)]">
                                      {isIdb
                                        ? 'IndexedDB Device Storage'
                                        : 'Browser Storage Quota (~5 MB Limit)'}
                                    </p>
                                    <p className="text-[11px] text-[var(--jl-muted)]">
                                      {isIdb && idbStorageReport
                                        ? `IndexedDB: ${vaultStorageBreakdown.formatBytes(idbStorageReport.idbTotalBytes)} · localStorage: ${vaultStorageBreakdown.formatBytes(idbStorageReport.localStorageUsedBytes)}`
                                        : 'Actual saved browser storage across workspace & local keys'}
                                    </p>
                                  </div>
                                  <span
                                    data-testid="storage-space-used"
                                    style={{
                                      color:
                                        pctUsed >= 90
                                          ? 'var(--jl-danger)'
                                          : pctUsed >= STORAGE_WARNING_THRESHOLD_PERCENT
                                            ? 'var(--jl-warning)'
                                            : 'var(--jl-success)',
                                    }}
                                    className="text-xs font-bold tabular-nums shrink-0"
                                  >
                                    {vaultStorageBreakdown.formatBytes(spaceUsedBytes)}
                                    {quotaBytes
                                      ? ` / ${vaultStorageBreakdown.formatBytes(quotaBytes)} (${pctUsed}%)`
                                      : ' used'}
                                  </span>
                                </div>

                                <div className="h-2.5 w-full rounded-full bg-[var(--jl-surface-container)] overflow-hidden p-0.5">
                                  <div
                                    style={{
                                      transform: `scaleX(${Math.max(0.02, Math.min(1, pctUsed / 100))})`,
                                      transformOrigin: 'left center',
                                      backgroundColor:
                                        pctUsed >= 90
                                          ? 'var(--jl-danger)'
                                          : pctUsed >= STORAGE_WARNING_THRESHOLD_PERCENT
                                            ? 'var(--jl-warning)'
                                            : 'var(--jl-success)',
                                    }}
                                    className="h-full rounded-full jl-progress-fill"
                                  />
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  <div className="min-w-0">
                                    <p className="text-[12px] font-medium text-[var(--jl-heading)]">
                                      Persistent storage
                                    </p>
                                    <p className="text-[11px] text-[var(--jl-muted)]">
                                      Browser protection against automatic storage eviction
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span
                                      data-testid="persistent-storage-status"
                                      className="text-xs font-semibold tabular-nums"
                                      style={{
                                        color:
                                          persistentState === 'granted'
                                            ? 'var(--jl-success)'
                                            : persistentState === 'not-granted'
                                              ? 'var(--jl-warning)'
                                              : 'var(--jl-muted)',
                                      }}
                                    >
                                      {persistentLabel}
                                    </span>
                                    {persistentState === 'not-granted' && (
                                      <button
                                        type="button"
                                        data-testid="request-persistent-storage-btn"
                                        disabled={requestingPersistence}
                                        onClick={async () => {
                                          setRequestingPersistence(true);
                                          try {
                                            await requestPersistentStorage();
                                            const refreshed =
                                              await measureIdbAndBrowserStorageUsage(
                                                localStorageUsage.usedBytes
                                              );
                                            setIdbStorageReport(refreshed);
                                          } finally {
                                            setRequestingPersistence(false);
                                          }
                                        }}
                                        className="h-8 px-3 rounded-full border border-slate-300 dark:border-slate-600 text-xs font-semibold text-[var(--jl-heading)] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                                      >
                                        {requestingPersistence ? 'Checking...' : 'Allow'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </>
                            );
                          })()}
                        </div>

                        <div className="pt-3 border-t border-[var(--jl-outline-variant)] space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-semibold text-[var(--jl-heading)]">
                                Optimise storage
                              </p>
                              <p className="text-[11px] text-[var(--jl-muted)]">
                                Choose a quality preset, review before/after sizes, and verify copies before originals are replaced.
                              </p>
                            </div>
                            <button
                              type="button"
                              data-testid="optimise-storage-scan-btn"
                              disabled={optRunning}
                              onClick={async () => {
                                setOptResult(null);
                                const { scanWorkspaceOptimizableMedia } = await import(
                                  '../lib/imageOptimizer'
                                );
                                setOptScan(
                                  scanWorkspaceOptimizableMedia(workspace, { preset: optPreset })
                                );
                              }}
                              className="h-8 px-3.5 rounded-full border border-slate-300 dark:border-slate-600 text-xs font-semibold text-[var(--jl-heading)] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 shrink-0"
                            >
                              {optRunning ? 'Optimising...' : 'Optimise storage'}
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Compression preset">
                            {(
                              [
                                { id: 'lossless', label: 'Lossless' },
                                { id: 'balanced', label: 'Balanced' },
                                { id: 'smallest', label: 'Smallest' },
                              ] as const
                            ).map((presetOpt) => (
                              <button
                                key={presetOpt.id}
                                type="button"
                                data-testid={`optimise-preset-${presetOpt.id}`}
                                disabled={optRunning}
                                onClick={async () => {
                                  setOptPreset(presetOpt.id);
                                  if (optScan) {
                                    const { scanWorkspaceOptimizableMedia } = await import(
                                      '../lib/imageOptimizer'
                                    );
                                    setOptScan(
                                      scanWorkspaceOptimizableMedia(workspace, {
                                        preset: presetOpt.id,
                                      })
                                    );
                                  }
                                }}
                                className={`h-7 px-3 rounded-full border text-[11px] font-semibold transition-colors ${
                                  optPreset === presetOpt.id
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-slate-300 dark:border-slate-600 text-[var(--jl-heading)] hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                {presetOpt.label}
                              </button>
                            ))}
                          </div>

                          {optScan && !optResult && (
                            <div
                              data-testid="optimise-storage-confirm"
                              className="rounded-xl border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 space-y-2 text-[11.5px]"
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="font-semibold text-amber-900 dark:text-amber-200">
                                  Before: {vaultStorageBreakdown.formatBytes(optScan.beforeBytes)} → Estimated after:{' '}
                                  {vaultStorageBreakdown.formatBytes(optScan.estimatedAfterBytes)}
                                </span>
                                <span className="text-amber-800 dark:text-amber-300 tabular-nums">
                                  {optScan.imageCount} image(s) · {optScan.removableStrokePoints} extra point(s)
                                </span>
                              </div>
                              {optScan.beforeBytes > optScan.estimatedAfterBytes ||
                              optScan.inlineImageCount > 0 ||
                              optScan.removableStrokePoints > 0 ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    data-testid="optimise-storage-confirm-btn"
                                    disabled={optRunning}
                                    onClick={async () => {
                                      setOptRunning(true);
                                      try {
                                        const { optimizeWorkspaceMedia } = await import(
                                          '../lib/imageOptimizer'
                                        );
                                        const res = await optimizeWorkspaceMedia(workspace, {
                                          preset: optPreset,
                                        });
                                        await onOptimizeWorkspaceMedia?.(res.workspace);
                                        onFlushWorkspaceSave?.();
                                        setOptResult({
                                          beforeBytes: res.beforeBytes,
                                          afterBytes: res.afterBytes,
                                          optimizedImages: res.optimizedImages,
                                          offloadedInlineImages: res.offloadedInlineImages,
                                          simplifiedPoints: res.simplifiedPoints,
                                          skippedItems: res.skippedItems,
                                        });
                                        setOptScan(null);
                                      } finally {
                                        setOptRunning(false);
                                      }
                                    }}
                                    className="h-8 px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                                  >
                                    Confirm &amp; optimise
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setOptScan(null)}
                                    disabled={optRunning}
                                    className="h-8 px-3 rounded-full border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-emerald-700 dark:text-emerald-300">
                                    Everything is already compact.
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setOptScan(null)}
                                    className="h-7 px-2.5 rounded-full border border-slate-300 dark:border-slate-600 text-[11px] font-semibold"
                                  >
                                    Close
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {optResult && (
                            <div
                              data-testid="optimise-storage-result"
                              className="rounded-xl border border-emerald-300/80 dark:border-emerald-700/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 text-[11.5px] text-emerald-900 dark:text-emerald-200"
                            >
                              <p className="font-semibold">
                                Done: {vaultStorageBreakdown.formatBytes(optResult.beforeBytes)} →{' '}
                                {vaultStorageBreakdown.formatBytes(optResult.afterBytes)}
                              </p>
                              <p className="mt-0.5 text-[11px] opacity-90">
                                {optResult.optimizedImages} image(s) compressed ·{' '}
                                {optResult.offloadedInlineImages} moved out of notes ·{' '}
                                {optResult.simplifiedPoints} point(s) simplified
                                {optResult.skippedItems > 0
                                  ? ` · ${optResult.skippedItems} kept unchanged`
                                  : ''}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    </SettingsCard>

                <SettingsCard caption="Export Workspace">
                  <CardRow
                    title="Export Full Workspace (.json)"
                    description="Download all notes, notebooks, tags, reminders, and settings in canonical v2 format."
                    control={
                      <button
                        type="button"
                        onClick={handleExportAllJson}
                        className="h-8 px-3.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        JSON
                      </button>
                    }
                  />
                  <CardRow
                    title="Export Markdown Folder Archive (.zip)"
                    description="Download all unlocked notes organized into Notebook/Note.md folders with YAML frontmatter."
                    control={
                      <button
                        type="button"
                        onClick={() => void handleExportMarkdownZip()}
                        className="h-8 px-3.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        ZIP (.md)
                      </button>
                    }
                  />
                  <CardRow
                    title="Export MDZip Bundle (.mdz)"
                    description="Download all unlocked notes as a portable MDZip (.mdz) document archive with index.md, manifest.json, and extracted images."
                    control={
                      <button
                        type="button"
                        onClick={() => void handleExportMdz()}
                        className="min-h-[44px] px-3.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        MDZip (.mdz)
                      </button>
                    }
                  />
                  <CardRow
                    title="Export Notes Bundle (.md)"
                    description="Download all unlocked notes combined into a single Markdown document."
                    control={
                      <button
                        type="button"
                        onClick={handleExportAllMarkdown}
                        className="h-8 px-3.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Markdown
                      </button>
                    }
                  />
                </SettingsCard>

                <SettingsCard caption="Encrypted Backup & Restore (JSON / Markdown / Archive)">
                  <div className="p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="password"
                        value={importPass}
                        onChange={(e) => setImportPass(e.target.value)}
                        placeholder="Passphrase for XChaCha20-Poly1305 encrypted backup…"
                        className="flex-1 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleExportEncryptedBackup()}
                        className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Export Encrypted
                      </button>
                      <label
                        htmlFor={jsonInputId}
                        className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer select-none"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Import JSON Backup
                      </label>
                      <input
                        id={jsonInputId}
                        type="file"
                        accept={safeJsonAccept}
                        className="sr-only"
                        onChange={(e) => void handleImportJsonChange(e)}
                      />
                    </div>

                    {(pendingBackupPreview || pendingEncryptedBackup) && (
                      <WorkspaceBackupPreviewCard
                        preview={pendingBackupPreview}
                        pendingEncrypted={pendingEncryptedBackup}
                        newerLocalNotesCount={newerLocalNotesCount}
                        onUnlockEncrypted={async (pw) => {
                          if (!pendingEncryptedBackup) return;
                          await inspectBackupPayload(
                            pendingEncryptedBackup.rawText,
                            pendingEncryptedBackup.filename,
                            pw
                          );
                        }}
                        onConfirm={handleConfirmBackupPreviewImport}
                        onCancel={() => {
                          setPendingBackupPreview(null);
                          setPendingEncryptedBackup(null);
                        }}
                      />
                    )}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <p className="text-xs text-slate-500">
                        Import multiple `.md` or `.txt` files directly as JivanLekh notes.
                      </p>
                      <label
                        htmlFor={mdInputId}
                        className="h-8 px-3.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold whitespace-nowrap inline-flex items-center justify-center cursor-pointer select-none"
                      >
                        Import .md Files
                      </label>
                      <input
                        id={mdInputId}
                        type="file"
                        accept={safeMdAccept}
                        multiple
                        className="sr-only"
                        onChange={(e) => void handleImportMdChange(e)}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                          Import external archives, Markdown folders, HTML &amp; JSON backups
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Dedicated local multi-format importer with notebook, tag &amp; checklist preservation.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSection('importer')}
                        className="h-8 px-3.5 rounded-full bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        Open Importer
                      </button>
                    </div>

                    {importStatus && (
                      <div
                        role={importStatus.kind === 'error' ? 'alert' : 'status'}
                        className={`p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
                          importStatus.kind === 'error'
                            ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300'
                            : 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {importStatus.kind === 'error' ? (
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        ) : (
                          <Check className="w-4 h-4 shrink-0 mt-0.5" />
                        )}
                        <span className="break-words">{importStatus.message}</span>
                      </div>
                    )}
                  </div>
                </SettingsCard>
                  </SyncBackupAdvancedSection>
                </div>
              );
            })()}

            {/* 7. MULTI-FORMAT NOTES IMPORTER */}
            {activeSection === 'importer' && (
              <NotesImporterPanel
                notes={workspace.notes}
                notebooks={workspace.notebooks}
                tags={workspace.tags}
                attachments={workspace.attachments}
                onImportWorkspace={onImportWorkspace}
                onImportParsedNotes={onImportParsedNotes}
                onUndoImportBatch={onUndoImportBatch}
                onRepairImportedNotes={onRepairImportedNotes}
              />
            )}

            {/* 8. SECURITY, VAULT & PRIVACY */}
            {activeSection === 'security' && (
              <div className="space-y-4">
                <SettingsCard caption="App Lock (Local PIN)">
                  <div className="p-4 space-y-3">
                    <form
                      onSubmit={handleSavePin}
                      className="flex flex-col sm:flex-row gap-2"
                    >
                      <input
                        type="password"
                        value={pinDraft}
                        onChange={(e) => setPinDraft(e.target.value)}
                        placeholder={
                          settings.appLockEnabled
                            ? 'Enter new 4+ character PIN to change…'
                            : 'Set 4+ character App Lock PIN…'
                        }
                        className="flex-1 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={pinSaving}
                        className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        {pinSaving ? 'Saving…' : 'Save PIN'}
                      </button>
                    </form>
                    {settings.appLockEnabled && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={onLockAppNow}
                          className="h-8 px-3.5 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          Lock Now
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateSettings({
                              appLockEnabled: false,
                              appLockPin: undefined,
                              appLockPinHash: undefined,
                            });
                            setPinDraft('');
                            setPinStatus('App Lock disabled.');
                          }}
                          className="h-8 px-3.5 rounded-full border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs font-semibold"
                        >
                          Disable Lock
                        </button>
                      </div>
                    )}
                    {pinStatus && (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                        {pinStatus}
                      </p>
                    )}
                  </div>
                </SettingsCard>

                <SettingsCard caption="Encrypted Vault & Privacy">
                  <CardRow
                    title="Encrypted Vault Notes"
                    description={`${lockedNotesCount} note(s) vaulted with XChaCha20-Poly1305 + PBKDF2-SHA256 (legacy AES-256-GCM vaults are also supported).`}
                    control={
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {lockedNotesCount} vaulted
                      </span>
                    }
                  />
                  <CardRow
                    title="Hide Note Titles in List"
                    description="Show snippet previews without displaying note titles in the list column."
                    control={
                      <M3Switch
                        checked={Boolean(settings.hideNoteTitle)}
                        onChange={(val) =>
                          onUpdateSettings({ hideNoteTitle: val })
                        }
                        label="Hide Note Titles"
                      />
                    }
                  />
                  <CardRow
                    title="Privacy Blur Mode"
                    description="Blur note snippets in the list until hovered to prevent shoulder-surfing."
                    control={
                      <M3Switch
                        checked={Boolean(settings.privacyMode)}
                        onChange={(val) =>
                          onUpdateSettings({ privacyMode: val })
                        }
                        label="Privacy Blur Mode"
                      />
                    }
                  />
                </SettingsCard>
              </div>
            )}


            {/* 10. HELP, SHORTCUTS & LEGAL */}
            {activeSection === 'help_legal' && (
              <div className="space-y-4">
                <SettingsCard caption="Editor Slash Commands">
                  <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    {[
                      ['/h1 – /h6', 'Color-coded headings'],
                      ['/toggle1 – 3', 'Collapsible headings'],
                      ['/expense', 'Live Expense Checklist'],
                      ['/sketch', 'Vector Sketchpad'],
                      ['/voice', 'Voice Memo waveform'],
                      ['/math', 'LaTeX Math equation'],
                      ['/columns', '2–5 Column layout'],
                      ['/table', 'Editable table grid'],
                      ['/callout', 'Tip / Info / Warn box'],
                    ].map(([cmd, desc]) => (
                      <div
                        key={cmd}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70"
                      >
                        <code className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {cmd}
                        </code>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {desc}
                        </p>
                      </div>
                    ))}
                  </div>
                </SettingsCard>

                <SettingsCard caption="License & Open Source">
                  <CardRow
                    title={APP_LICENSE_NOTICE}
                    description="Check the repository LICENSE file for applicable licensing terms."
                    control={
                      <span className="text-xs font-mono text-slate-500">
                        {APP_LICENSE}
                      </span>
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setActiveSection('about_notices')}
                    className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        Open source notices
                      </p>
                      <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                        View third-party production dependencies, font licenses, and copyright holders.
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                  </button>
                </SettingsCard>
              </div>
            )}

            {/* 10. ABOUT */}
            {activeSection === 'about' && (
              <div className="space-y-4">
                <SettingsCard caption="About">
                  <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <JivanlekhLogo variant="tile" className="w-11 h-11" />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Jivan
                          <span style={{ color: activeLogo.accent }}>Lekh</span>
                          -Next
                        </div>
                        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mt-0.5">
                          Free. No account needed.
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Local-first workspace with interactive Blocks, XChaCha20-Poly1305 note locks, optional AES-256-GCM sync encryption, Themes, and LWW sync.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          `${APP_NAME} v${APP_VERSION}`
                        );
                        setCopiedVersion(true);
                        window.setTimeout(() => setCopiedVersion(false), 1500);
                      }}
                      className="h-8 px-3 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      {copiedVersion ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      v{APP_VERSION}
                    </button>
                  </div>
                  <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    {[
                      ['Notes', activeNotes.length],
                      [
                        'Notebooks',
                        workspace.notebooks.filter((n) => !n.deletedAt).length,
                      ],
                      [
                        'Tags',
                        workspace.tags.filter((t) => !t.deletedAt).length,
                      ],
                      [
                        'Reminders',
                        (workspace.reminders ?? []).filter((r) => !r.deletedAt)
                          .length,
                      ],
                    ].map(([lbl, val]) => (
                      <div
                        key={lbl as string}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70"
                      >
                        <div className="text-base font-bold text-slate-900 dark:text-white tabular-nums">
                          {val}
                        </div>
                        <div className="text-[11px] text-slate-500">{lbl}</div>
                      </div>
                    ))}
                  </div>
                </SettingsCard>

                <SettingsCard caption="Privacy, Security & Notices">
                  <button
                    type="button"
                    onClick={() => setActiveSection('about_privacy')}
                    className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        Privacy &amp; security
                      </p>
                      <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                        How data is stored, what leaves this device, and exact encryption behavior.
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('about_notices')}
                    className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        Open source notices
                      </p>
                      <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {THIRD_PARTY_NOTICES.length} production packages and self-hosted fonts.
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('about_changelog')}
                    className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        Changelog
                      </p>
                      <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Release notes for v{APP_VERSION} and recent updates.
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('about_perf')}
                    className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        Performance diagnostics
                      </p>
                      <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {perfSnap.enabled
                          ? `Recording on (${perfSnap.totalRecordedTimings} timings, ${perfSnap.longTasks.length} long tasks)`
                          : 'Off by default. Measure save, list, and editor timings locally.'}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDiagnosticsOrigin('about');
                      setActiveSection('about_diagnostics');
                    }}
                    className="w-full px-4 py-3.5 min-h-[56px] flex items-center justify-between gap-3 text-left hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-slate-900 dark:text-slate-100 leading-snug">
                        Diagnostics
                      </p>
                      <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Run self-test, view redacted logs, export, or copy report.
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                  </button>

                  <CardRow
                    title={APP_LICENSE_NOTICE}
                    description="Released under the MIT License."
                    control={
                      <span className="text-xs font-mono text-slate-500">
                        {APP_LICENSE}
                      </span>
                    }
                  />
                </SettingsCard>
              </div>
            )}

            {/* 10a. ABOUT -> PRIVACY & SECURITY */}
            {activeSection === 'about_privacy' && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setActiveSection('about')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to About
                </button>

                <SettingsCard caption="How your data is handled">
                  <div className="p-4 space-y-3 text-[13px] leading-relaxed text-slate-700 dark:text-slate-300">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        No accounts, no analytics
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        JivanLekh-Next requires no account and sends no analytics, tracking, crash reports, or telemetry. Fonts are bundled locally with the app.
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        Notes stay on this device
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        Your notes, notebooks, tags, reminders, and settings are saved locally in browser/device storage.
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        Data leaves this device only to providers you connect
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        Nothing is uploaded anywhere unless you explicitly connect a sync or backup provider (such as Google Drive, Dropbox, WebDAV, or a local folder).
                      </p>
                    </div>
                  </div>
                </SettingsCard>

                <SettingsCard caption="Encryption & limitations">
                  <div className="p-4 space-y-3 text-[13px] leading-relaxed text-slate-700 dark:text-slate-300">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        Note vault locks &amp; encrypted backups
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        Note vault locks and encrypted backups use XChaCha20-Poly1305 with PBKDF2-SHA256 (600,000 iterations) derived from your passphrase. Legacy AES-256-GCM vaulted notes and backups remain readable.
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        Optional sync encryption
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        When you turn on sync encryption, sync payloads are encrypted on this device with AES-256-GCM (PBKDF2-SHA256, 600,000 iterations) using your sync passphrase before upload.
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        Device key storage limitation
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        Unlocked notes are sealed in local storage using a device key stored on this device next to the data. That protects against casual reading of browser storage, but it does not protect against someone who has full access to this device or browser profile.
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        Android automatic backup
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        On Android, the system&apos;s automatic app backup, if enabled in your phone settings, may copy this app&apos;s data, including the device key, to your Google account backup.
                      </p>
                    </div>
                  </div>
                </SettingsCard>

                <SettingsCard caption="Disclaimer">
                  <div className="p-4 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Free software provided as is, without warranty. Keep your own backups; the authors aren&apos;t liable for data loss.
                  </div>
                </SettingsCard>
              </div>
            )}

            {/* 10b. ABOUT -> OPEN SOURCE NOTICES */}
            {activeSection === 'about_notices' && (() => {
              const q = noticeSearch.trim().toLowerCase();
              const visibleNotices = THIRD_PARTY_NOTICES.filter((entry) => {
                if (noticesDirectOnly && !entry.direct) return false;
                if (!q) return true;
                return (
                  entry.name.toLowerCase().includes(q) ||
                  entry.license.toLowerCase().includes(q) ||
                  entry.copyright.toLowerCase().includes(q)
                );
              });

              return (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setActiveSection('about')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back to About
                  </button>

                  <SettingsCard caption="Third-Party Production Dependencies">
                    <div className="p-4 space-y-3">
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {APP_NAME} bundles open-source packages and OFL-1.1 self-hosted fonts. JSZip is dual-licensed (MIT OR GPL-3.0-or-later) and is used under the MIT option. Full license texts are included in <code className="font-mono">THIRD_PARTY_NOTICES.md</code> in the repository.
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="flex-1 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center gap-2">
                          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <input
                            type="text"
                            value={noticeSearch}
                            onChange={(e) => setNoticeSearch(e.target.value)}
                            placeholder="Filter packages, licenses, or copyright holders…"
                            className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setNoticesDirectOnly((v) => !v)}
                          className={`h-9 px-3 rounded-xl border text-xs font-semibold shrink-0 transition ${
                            noticesDirectOnly
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {noticesDirectOnly
                            ? 'Direct only'
                            : `All (${THIRD_PARTY_NOTICES.length})`}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Showing {visibleNotices.length} of {THIRD_PARTY_NOTICES.length} production dependencies
                      </p>
                    </div>

                    <div className="max-h-[460px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                      {visibleNotices.map((entry) => (
                        <div
                          key={`${entry.name}@${entry.version}`}
                          className="px-4 py-2.5 space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold font-mono text-slate-900 dark:text-slate-100 break-all">
                              {entry.name}@{entry.version}
                            </span>
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                              {entry.license}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                            {entry.copyright}
                          </p>
                          {entry.note && (
                            <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                              {entry.note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </SettingsCard>
                </div>
              );
            })()}

            {/* 10c. ABOUT -> CHANGELOG */}
            {activeSection === 'about_changelog' && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setActiveSection('about')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to About
                </button>

                {CHANGELOG_RELEASES.map((release) => (
                  <SettingsCard
                    key={release.version}
                    caption={`v${release.version} (${release.date})`}
                  >
                    <div className="p-4 space-y-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {release.sections.map((section) => (
                        <div key={section.heading}>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {section.heading}
                          </p>
                          <ul className="mt-1 space-y-1 list-disc list-inside text-slate-600 dark:text-slate-400">
                            {section.items.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </SettingsCard>
                ))}
              </div>
            )}
            {/* 10d. ABOUT -> PERFORMANCE DIAGNOSTICS */}
            {activeSection === 'about_perf' && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setActiveSection('about')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to About
                </button>

                <SettingsCard caption="Local performance recorder">
                  <CardRow
                    title="Enable performance diagnostics"
                    description="Off by default (sets localStorage.jl_perf = '1'). Records timings and long tasks only in memory on this device; nothing is sent anywhere."
                    control={
                      <M3Switch
                        checked={perfSnap.enabled}
                        label="Enable performance diagnostics"
                        onChange={(next) => {
                          setPerfEnabled(next);
                          setPerfSnap(getPerfDiagnosticsSnapshot());
                        }}
                      />
                    }
                  />
                  <div className="px-4 py-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const report = formatPerfDiagnosticsReport();
                        if (navigator.clipboard?.writeText) {
                          void navigator.clipboard.writeText(report);
                        }
                        setCopiedPerf(true);
                        window.setTimeout(() => setCopiedPerf(false), 1800);
                      }}
                      className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    >
                      {copiedPerf ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Copied report
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy report
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPerfSnap(getPerfDiagnosticsSnapshot())}
                      className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Refresh
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearPerfDiagnostics();
                        setPerfSnap(getPerfDiagnosticsSnapshot());
                      }}
                      className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                    >
                      Clear
                    </button>
                  </div>
                </SettingsCard>

                <SettingsCard caption="Slowest recent timings">
                  {perfSnap.slowestTimings.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                      {perfSnap.enabled
                        ? 'No timings captured yet. Type in a note, scroll the list, or trigger a save, then return here.'
                        : 'Turn on diagnostics above, reproduce any lag, then return here to copy the report.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-72 overflow-y-auto">
                      {perfSnap.slowestTimings.slice(0, 20).map((entry) => (
                        <div
                          key={entry.id}
                          className="px-4 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-mono text-slate-800 dark:text-slate-100 truncate">
                              {entry.label}
                            </p>
                            {entry.detail && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {entry.detail}
                              </p>
                            )}
                          </div>
                          <span
                            className={`font-mono font-semibold tabular-nums shrink-0 ${
                              entry.durationMs >= 50
                                ? 'text-rose-600 dark:text-rose-400'
                                : entry.durationMs >= 16
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {entry.durationMs.toFixed(2)} ms
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </SettingsCard>

                <SettingsCard caption="Long tasks (>50ms, PerformanceObserver)">
                  {!perfSnap.longTaskSupported ? (
                    <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                      This browser does not expose <code className="font-mono">longtask</code> entries via PerformanceObserver.
                    </div>
                  ) : perfSnap.longTasks.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                      No long tasks recorded yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-60 overflow-y-auto">
                      {perfSnap.longTasks.slice(0, 20).map((lt) => (
                        <div
                          key={lt.id}
                          className="px-4 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-mono text-slate-700 dark:text-slate-200 truncate">
                            {lt.name} @ +{lt.startTime.toFixed(0)}ms
                          </span>
                          <span className="font-mono font-semibold text-rose-600 dark:text-rose-400 tabular-nums shrink-0">
                            {lt.durationMs.toFixed(2)} ms
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </SettingsCard>
              </div>
            )}
            {/* 10e. ABOUT -> DIAGNOSTICS */}
            {activeSection === 'about_diagnostics' && (() => {
              let notesCount = 0;
              let journalCount = 0;
              for (const n of workspace.notes) {
                if (n.deletedAt) continue;
                if (n.kind === 'journal') journalCount += 1;
                else notesCount += 1;
              }
              const syncProv = syncRules.activeProvider;
              const syncState =
                syncProv === 'none'
                  ? 'none'
                  : `${syncProv}:${providers[syncProv]?.connected ? 'connected' : 'disconnected'}${
                      providers[syncProv]?.lastSyncedAt ? ':synced' : ':never'
                    }`;
              const backupState =
                backupRules.enabledDestinations.length > 0
                  ? `${backupRules.enabledDestinations.join(',')}:${backupRules.schedule}`
                  : 'none';
              return (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSection(
                        diagnosticsOrigin === 'about' ? 'about' : null
                      )
                    }
                    className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {diagnosticsOrigin === 'about'
                      ? 'Back to About'
                      : 'Back to Settings'}
                  </button>
                  <DiagnosticsPanel
                    isSyncLockFree={isSyncLockFree}
                    onEnablePerfLite={() => {
                      applyPerformanceModeToDocument('on');
                      onUpdateSettings({ performanceMode: 'on' });
                    }}
                    issueEnv={{
                      notesCount,
                      journalCount,
                      perfLite: shouldEnablePerfLite(
                        settings.performanceMode ?? 'auto'
                      ),
                      syncState,
                      backupState,
                    }}
                  />
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}
