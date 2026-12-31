import type {
  BackupDestinationId,
  BackupRulesConfig,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  NotebookItem,
  NoteIndicatorStyleId,
  NoteItem,
  ProviderConnectionState,
  SyncRulesConfig,
  WorkspaceSpaceItem,
} from '../types/jivanlekh';
import {
  getOrCreateSessionMasterKey,
  sealNoteForStorage,
  stripUnreadableNoteFields,
  unsealNoteFromStorage,
} from './cryptoXChaCha';
import {
  isProviderComingSoon,
  isSecondaryBackupOnlyProvider,
} from './providerCatalog';
import {
  clearStorageFailure,
  isQuotaExceededError,
  reportStorageFailure,
  type StorageWriteResult,
  writeLocalStorageVerified,
} from './storageErrors';
import { measure } from './perf';
import { appLog, beginPerfContext } from './appLog';
import {
  cacheAttachmentMetadataPayloads,
  offloadLargeAttachmentsForStorage,
} from './attachmentStore';
import {
  applyPendingCloseDeltaToIdbIfPresent,
  assembleWorkspaceFromIdbParts,
  buildWorkspaceMetaRecord,
  getActiveStorageEngine,
  getLatestWorkspaceRecoveryIdb,
  getOrOpenWorkspaceDb,
  isIndexedDbAvailable,
  primeIdbCommittedCache,
  readWorkspaceRawFromIdb,
  resetIdbCommittedCache,
  saveWorkspaceRecoveryIdb,
  setActiveStorageEngine,
  setMigrationStateInIdb,
  startWorkspaceIdbSaveFromSyncFlush,
  verifyWorkspaceIntegrityParts,
  writeWorkspaceToIdbAsync,
  type WorkspaceStorageEngine,
} from './workspaceIdb';

export type { StorageWriteResult } from './storageErrors';
export {
  getActiveStorageEngine,
  getLatestWorkspaceRecoveryIdb,
  readWorkspaceRawFromIdb,
  type WorkspaceStorageEngine,
} from './workspaceIdb';

export const WORKSPACE_STORAGE_KEY = 'jivanlekh_workspace_v1';
export const WORKSPACE_RECOVERY_KEY_PREFIX = 'jivanlekh_workspace_recovery_';
const SYNC_RULES_STORAGE_KEY = 'jivanlekh_sync_rules_v1';
const BACKUP_RULES_STORAGE_KEY = 'jivanlekh_backup_rules_v1';
const PROVIDERS_STORAGE_KEY = 'jivanlekh_providers_v1';
const LEGACY_READONLY_MIGRATION_KEY = 'jivanlekh_readonly_default_v1';

export const LEGACY_SUBSCRIPTION_STORAGE_KEYS = [
  'jivanlekh_cloud_meta_v1',
  'jivanlekh_subscription_v1',
  'jivanlekh_pro_receipt_v1',
  'jivanlekh_trial_v1',
  'jivanlekh_license_v1',
] as const;

/**
 * Removes legacy subscription/Pro/payment metadata keys from localStorage at startup.
 * Never reads or writes WORKSPACE_STORAGE_KEY or any user data key.
 */
export function cleanupLegacySubscriptionStorage(): void {
  try {
    for (const key of LEGACY_SUBSCRIPTION_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage cleanup errors
  }
}

export const CURRENT_WORKSPACE_SCHEMA_VERSION = 2;
export const ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES = 5 * 1024 * 1024;
export const STORAGE_WARNING_THRESHOLD_PERCENT = 70;

export const DEFAULT_WORKSPACE_ID = 'ws_personal';
export const DEFAULT_GENERAL_NOTEBOOK_ID = 'nb_general';
export const DEFAULT_INDICATOR_STYLE: NoteIndicatorStyleId = 5;

export const NOTE_INDICATOR_STYLES: readonly {
  id: NoteIndicatorStyleId;
  shortLabel: string;
  label: string;
}[] = [
  { id: 1, shortLabel: 'Left bar', label: 'Left bar' },
  { id: 2, shortLabel: 'Right bar', label: 'Right bar' },
  { id: 3, shortLabel: 'Top bar', label: 'Top bar' },
  { id: 4, shortLabel: 'Bottom bar', label: 'Bottom bar' },
  { id: 5, shortLabel: 'Fill →', label: 'Fill →' },
  { id: 6, shortLabel: 'Fill ↑', label: 'Fill ↑' },
];

export function normalizeIndicatorStyle(value: unknown): NoteIndicatorStyleId {
  let n: number;
  if (typeof value === 'number') {
    n = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return DEFAULT_INDICATOR_STYLE;
    n = Number(trimmed);
  } else {
    return DEFAULT_INDICATOR_STYLE;
  }
  if (Number.isInteger(n) && n >= 1 && n <= 6) {
    return n as NoteIndicatorStyleId;
  }
  return DEFAULT_INDICATOR_STYLE;
}

/**
 * One-time idempotent name-based migration into the v3 chip style order:
 *   1 Left bar, 2 Right bar, 3 Top bar, 4 Bottom bar, 5 Fill → (default), 6 Fill ↑.
 *
 * - v1 (Part 9, IDs 5..10): 5→1, 6→5, 7→6, 8(tiny fill)→5, 9(tiny top/inset)→3, 10(tiny bottom)→4
 * - v2 (Part 7D, IDs 1..6): 1→1, 2→5, 3→6, 4(tiny fill)→5, 5(tiny top)→3, 6(tiny bottom)→4
 * - v3 (migratedV3=true): valid 1..6 unchanged, anything else falls back to default 5.
 */
export function migrateIndicatorStyleValue(
  value: unknown,
  state: boolean | 'v1' | 'v2' | 'v3' = 'v1'
): NoteIndicatorStyleId {
  const mode =
    state === true ? 'v3' : state === false ? 'v1' : state;
  if (mode === 'v3') {
    return normalizeIndicatorStyle(value);
  }
  const n = typeof value === 'string' ? Number(value.trim()) : value;
  if (typeof n !== 'number' || !Number.isInteger(n)) {
    return DEFAULT_INDICATOR_STYLE;
  }
  if (mode === 'v2') {
    switch (n) {
      case 1: return 1; // Left bar -> Left bar
      case 2: return 5; // Fill → -> Fill →
      case 3: return 6; // Fill ↑ -> Fill ↑
      case 4: return 5; // old tiny fill -> Fill →
      case 5: return 3; // old tiny top bar -> Top bar
      case 6: return 4; // old tiny bottom bar -> Bottom bar
      default: return DEFAULT_INDICATOR_STYLE;
    }
  }
  // v1 (legacy 5..10)
  switch (n) {
    case 5: return 1; // Left bar -> Left bar
    case 6: return 5; // Fill → -> Fill →
    case 7: return 6; // Fill ↑ -> Fill ↑
    case 8: return 5; // old tiny fill -> Fill →
    case 9: return 3; // old tiny inset/top bar -> Top bar
    case 10: return 4; // old tiny bottom bar -> Bottom bar
    default: return DEFAULT_INDICATOR_STYLE;
  }
}

export type WorkspaceLoadResult =
  | {
      ok: true;
      data: JivanlekhWorkspaceData;
      unreadableNoteIds: string[];
      initialSaveResult?: StorageWriteResult;
      storageEngine?: WorkspaceStorageEngine;
      migrationNotice?: string;
      migrationFailed?: boolean;
    }
  | {
      ok: false;
      error: string;
      rawData: string | null;
      recoveryKey: string | null;
      recoverySkippedDueToSpace?: boolean;
      storageEngine?: WorkspaceStorageEngine;
    };

export interface LocalStorageUsageInfo {
  usedBytes: number;
  limitBytes: number;
  percentUsed: number;
  isWarning: boolean;
  workspaceBytes: number;
  snapshotBytes: number;
  otherBytes: number;
  keyCount: number;
}

export function measureLocalStorageUsage(): LocalStorageUsageInfo {
  const limitBytes = ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES;
  let workspaceBytes = 0;
  let snapshotBytes = 0;
  let otherBytes = 0;
  let keyCount = 0;

  try {
    const encoder = new TextEncoder();
    keyCount = localStorage.length;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const v = localStorage.getItem(k) ?? '';
      const bytes = encoder.encode(k).length + encoder.encode(v).length;
      if (k === WORKSPACE_STORAGE_KEY || k.startsWith(WORKSPACE_RECOVERY_KEY_PREFIX)) {
        workspaceBytes += bytes;
      } else if (k.includes('backup') || k.includes('snapshot')) {
        snapshotBytes += bytes;
      } else {
        otherBytes += bytes;
      }
    }
  } catch {
    // Fallback if localStorage enumeration is blocked
  }

  const usedBytes = workspaceBytes + snapshotBytes + otherBytes;
  const percentUsed = Math.min(100, Math.round((usedBytes / limitBytes) * 100));

  return {
    usedBytes,
    limitBytes,
    percentUsed,
    isWarning: percentUsed >= STORAGE_WARNING_THRESHOLD_PERCENT,
    workspaceBytes,
    snapshotBytes,
    otherBytes,
    keyCount,
  };
}

export function createDefaultGeneralNotebook(
  workspaceId: string,
  timestampIso?: string
): NotebookItem {
  const ts = timestampIso ?? new Date().toISOString();
  return {
    id:
      workspaceId === DEFAULT_WORKSPACE_ID
        ? DEFAULT_GENERAL_NOTEBOOK_ID
        : `nb_general_${workspaceId}`,
    name: 'General',
    description: 'Default notebook for new and uncategorized notes.',
    iconId: 'book-open',
    iconColor: 'emerald',
    coverId: 'geo-concentric-orbs',
    workspaceId,
    isDefault: true,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
}

export function ensureWorkspaceDefaultNotebooks(
  workspaces: WorkspaceSpaceItem[],
  rawNotebooks: NotebookItem[],
  rawNotes: NoteItem[]
): { notebooks: NotebookItem[]; notes: NoteItem[] } {
  const nowIso = new Date().toISOString();
  const notebooks = rawNotebooks.map((nb) => ({ ...nb }));
  const activeSpaces = workspaces.filter((w) => !w.deletedAt);
  const defaultNotebookByWorkspace = new Map<string, string>();

  for (const ws of activeSpaces) {
    const wsNotebooks = notebooks.filter(
      (nb) => !nb.deletedAt && (nb.workspaceId || DEFAULT_WORKSPACE_ID) === ws.id
    );
    const existingDefault = wsNotebooks.find((nb) => nb.isDefault);
    if (existingDefault) {
      defaultNotebookByWorkspace.set(ws.id, existingDefault.id);
      continue;
    }
    const existingGeneral = wsNotebooks.find(
      (nb) => nb.name.trim().toLowerCase() === 'general'
    );
    if (existingGeneral) {
      existingGeneral.isDefault = true;
      defaultNotebookByWorkspace.set(ws.id, existingGeneral.id);
      continue;
    }
    const created = createDefaultGeneralNotebook(ws.id, nowIso);
    notebooks.unshift(created);
    defaultNotebookByWorkspace.set(ws.id, created.id);
  }

  const activeNotebookIds = new Set(
    notebooks.filter((nb) => !nb.deletedAt).map((nb) => nb.id)
  );
  const fallbackDefaultId =
    defaultNotebookByWorkspace.get(DEFAULT_WORKSPACE_ID) ??
    Array.from(defaultNotebookByWorkspace.values())[0] ??
    null;

  const notes = rawNotes.map((n) => {
    // Preserve unreadable notes untouched
    if (n.unreadable) {
      return n;
    }
    const wsId = n.workspaceId || DEFAULT_WORKSPACE_ID;
    const defaultId = defaultNotebookByWorkspace.get(wsId) ?? fallbackDefaultId;
    if (
      defaultId &&
      (!n.notebookId || (!n.deletedAt && !activeNotebookIds.has(n.notebookId)))
    ) {
      return { ...n, notebookId: defaultId };
    }
    return n;
  });

  return { notebooks, notes };
}

export function createInitialWorkspaceData(): JivanlekhWorkspaceData {
  const now = new Date().toISOString();
  const earlier = new Date(Date.now() - 3600_000 * 6).toISOString();
  const trashDate = new Date(Date.now() - 86400_000 * 4).toISOString();

  return {
    schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
    workspaces: [
      {
        id: DEFAULT_WORKSPACE_ID,
        name: 'Personal',
        createdAt: earlier,
        updatedAt: earlier,
        deletedAt: null,
      },
    ],
    notebooks: [
      createDefaultGeneralNotebook(DEFAULT_WORKSPACE_ID, earlier),
      {
        id: 'nb_journal',
        name: 'Daily Journal',
        description: 'Reflections, daily logs, and personal writing.',
        iconId: 'book',
        iconColor: 'blue',
        coverId: 'scene-golden-sunset',
        workspaceId: DEFAULT_WORKSPACE_ID,
        createdAt: earlier,
        updatedAt: earlier,
        deletedAt: null,
      },
      {
        id: 'nb_architecture',
        name: 'Engineering Notes',
        description: 'Cross-platform architecture specs and research.',
        iconId: 'file-text',
        iconColor: 'orange',
        coverId: 'pat-blueprint-grid',
        workspaceId: DEFAULT_WORKSPACE_ID,
        createdAt: earlier,
        updatedAt: earlier,
        deletedAt: null,
      },
    ],
    tags: [
      {
        id: 'tag_privacy',
        name: 'privacy',
        color: 'indigo',
        iconId: 'hash',
        createdAt: earlier,
        updatedAt: earlier,
        deletedAt: null,
      },
      {
        id: 'tag_sync',
        name: 'sync',
        color: 'cyan',
        iconId: 'hash',
        createdAt: earlier,
        updatedAt: earlier,
        deletedAt: null,
      },
      {
        id: 'tag_mobile',
        name: 'mobile',
        color: 'bronze',
        iconId: 'hash',
        createdAt: earlier,
        updatedAt: earlier,
        deletedAt: null,
      },
    ],
    notes: [
      {
        id: 'note_welcome_jivanlekh',
        title: 'Welcome to JivanLekh',
        content: `# JivanLekh Workspace\n\nJivanLekh combines **local-first storage with optional encrypted sync** and **silent item-level auto-sync**.\n\n## Active Capabilities\n- [x] Silent item-level Last-Write-Wins (LWW) merge across PC & mobile (zero conflict popups)\n- [x] Multi-destination rotating backups with optional XChaCha20-Poly1305 encryption\n- [x] 30-day Trash / Bin recovery using \`deletedAt\` tombstones\n- [x] Direct Google Drive OAuth sync into your Google Drive app folder\n- [ ] Connect your primary auto-sync drive in **Sync & Backup**`,
        notebookId: 'nb_journal',
        tags: ['privacy', 'sync'],
        pinned: true,
        favorite: true,
        color: 'green',
        createdAt: earlier,
        updatedAt: now,
        deletedAt: null,
      },
      {
        id: 'note_sync_checklist',
        title: 'Cross-Device Sync Checklist',
        content: `## Setup Checklist\n- [ ] Connect one primary auto-sync drive (Google Drive, Dropbox, WebDAV, or Syncthing folder)\n- [ ] Confirm edits debounce ~3 seconds and push silently\n- [ ] Configure multi-destination scheduled backups in **Backup Rules**\n\n> Tip: Lock sensitive notes with XChaCha20-Poly1305 Vault protection using the Lock button in the editor toolbar.`,
        notebookId: 'nb_architecture',
        tags: ['sync', 'mobile'],
        pinned: false,
        favorite: false,
        color: 'blue',
        createdAt: earlier,
        updatedAt: earlier,
        deletedAt: null,
      },
      {
        id: 'note_monthly_expenses',
        title: 'Monthly Budget & Expenses',
        content: `## Monthly Expense Checklist\n\n:::expense ₹\n- [x] Fiber Internet & Cloud - ₹999\n- [x] Groceries & Produce - ₹2450\n- [ ] Electricity Bill - ₹1850\n- [ ] Metro Pass (50*20) - ₹1000\n:::\n\n> Tip: Type \`/expense\`, \`/sketch\`, \`/voice\`, \`/columns\`, or \`/math\` in any block to insert JivanLekh blocks.`,
        notebookId: 'nb_journal',
        tags: ['privacy'],
        pinned: false,
        favorite: true,
        color: 'orange',
        createdAt: earlier,
        updatedAt: now,
        deletedAt: null,
      },
      {
        id: 'note_archived_draft',
        title: 'Old Migration Scratchpad',
        content: `Moved to the 30-day Bin as a recoverable tombstone example. Restore with one tap or let it auto-purge after 30 days.`,
        notebookId: 'nb_architecture',
        tags: [],
        pinned: false,
        favorite: false,
        color: null,
        createdAt: earlier,
        updatedAt: trashDate,
        deletedAt: trashDate,
      },
    ],
    shortcuts: [
      {
        id: 'sc_welcome',
        targetType: 'note',
        targetId: 'note_welcome_jivanlekh',
        label: 'Welcome to JivanLekh',
        createdAt: earlier,
        updatedAt: earlier,
        deletedAt: null,
      },
    ],
    attachments: [],
    reminders: [
      {
        id: 'rem_weekly_backup_check',
        title: 'Verify encrypted multi-destination backup schedule',
        noteId: 'note_sync_checklist',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
        repeat: 'weekly',
        completed: false,
        createdAt: earlier,
        updatedAt: earlier,
        deletedAt: null,
      },
    ],
    settings: {
      id: 'workspace_settings',
      theme: 'light',
      themePresetId: 'warm-sepia',
      skinId: 'warm-cream',
      themeMode: 'light',
      stitchLevel: 'where-it-fits',
      appLogoId: 'orange-cream',
      activeWorkspaceId: DEFAULT_WORKSPACE_ID,
      compactNoteList: false,
      indicatorStyle: DEFAULT_INDICATOR_STYLE,
      chipStyleMigratedV2: true,
      chipStyleMigratedV3: true,
      notebookViewMode: 'covers',
      readOnlyByDefault: true,
      autoRelockSeconds: 5,
      dateDisplayFormat: 'DD-MM-YYYY',
      listDateStyle: 'DD-MON',
      editorFontFamily: 'sans',
      editorFontSize: 15,
      editorLineHeight: 1.6,
      spellCheck: true,
      autoPurgeDays: 30,
      updatedAt: earlier,
    },
    conflicts: [],
  };
}

interface WorkspaceMigration {
  fromVersion: number;
  toVersion: number;
  description: string;
  migrate: (data: Record<string, unknown>) => Record<string, unknown>;
}

export const WORKSPACE_MIGRATIONS: WorkspaceMigration[] = [
  {
    fromVersion: 0,
    toVersion: 1,
    description:
      'Add versioned settings defaults and retire legacy read-only migration flag.',
    migrate: (data) => {
      const nowIso = new Date().toISOString();
      const rawSettings =
        data.settings &&
        typeof data.settings === 'object' &&
        !Array.isArray(data.settings)
          ? (data.settings as Record<string, unknown>)
          : {};

      let hadLegacyFlag = false;
      try {
        hadLegacyFlag = Boolean(localStorage.getItem(LEGACY_READONLY_MIGRATION_KEY));
        if (hadLegacyFlag) {
          localStorage.removeItem(LEGACY_READONLY_MIGRATION_KEY);
        }
      } catch {
        // Ignore storage errors removing deprecated flag
      }

      const nextSettings: Record<string, unknown> = {
        id: 'workspace_settings',
        theme: 'light',
        themePresetId: 'warm-sepia',
        activeWorkspaceId: DEFAULT_WORKSPACE_ID,
        compactNoteList: false,
        indicatorStyle: DEFAULT_INDICATOR_STYLE,
        readOnlyByDefault: true,
        autoRelockSeconds: 5,
        dateDisplayFormat: 'DD-MM-YYYY',
        listDateStyle: 'DD-MON',
        editorFontFamily: 'sans',
        editorFontSize: 15,
        editorLineHeight: 1.6,
        editorTextAlign: 'left',
        spellCheck: true,
        autoPurgeDays: 30,
        updatedAt: nowIso,
        ...rawSettings,
      };

      if (!hadLegacyFlag && rawSettings.readOnlyByDefault === undefined) {
        nextSettings.readOnlyByDefault = true;
      }

      return {
        ...data,
        schemaVersion: 1,
        settings: nextSettings,
      };
    },
  },
  {
    fromVersion: 1,
    toVersion: 2,
    description:
      'Normalize workspaces, notebooks, tags, reminders, and active workspace settings.',
    migrate: (data) => {
      const nowIso = new Date().toISOString();
      const rawWorkspaces = Array.isArray(data.workspaces)
        ? (data.workspaces as WorkspaceSpaceItem[])
        : [];
      const activeSpaces = rawWorkspaces.filter((w) => !w.deletedAt);
      const workspaces: WorkspaceSpaceItem[] =
        activeSpaces.length > 0
          ? rawWorkspaces
          : [
              ...rawWorkspaces,
              {
                id: DEFAULT_WORKSPACE_ID,
                name: 'Personal',
                createdAt: nowIso,
                updatedAt: nowIso,
                deletedAt: null,
              },
            ];

      const validIds = new Set(
        workspaces.filter((w) => !w.deletedAt).map((w) => w.id)
      );

      const rawSettings = (data.settings ?? {}) as Partial<
        JivanlekhWorkspaceData['settings']
      >;
      const mergedSettings: JivanlekhWorkspaceData['settings'] = {
        id: 'workspace_settings',
        theme: 'light',
        themePresetId: 'warm-sepia',
        activeWorkspaceId: DEFAULT_WORKSPACE_ID,
        compactNoteList: false,
        indicatorStyle: DEFAULT_INDICATOR_STYLE,
        readOnlyByDefault: true,
        autoRelockSeconds: 5,
        dateDisplayFormat: 'DD-MM-YYYY',
        listDateStyle: 'DD-MON',
        editorFontFamily: 'sans',
        editorFontSize: 15,
        editorLineHeight: 1.6,
        editorTextAlign: 'left',
        spellCheck: true,
        autoPurgeDays: 30,
        updatedAt: nowIso,
        ...rawSettings,
      };

      const chipMigrationState: 'v1' | 'v2' | 'v3' =
        rawSettings.chipStyleMigratedV3 === true
          ? 'v3'
          : rawSettings.chipStyleMigratedV2 === true
            ? 'v2'
            : 'v1';
      mergedSettings.indicatorStyle = migrateIndicatorStyleValue(
        rawSettings.indicatorStyle,
        chipMigrationState
      );
      mergedSettings.chipStyleMigratedV2 = true;
      mergedSettings.chipStyleMigratedV3 = true;
      if (
        mergedSettings.noteSortBy !== undefined &&
        mergedSettings.noteSortBy !== 'updated' &&
        mergedSettings.noteSortBy !== 'created' &&
        mergedSettings.noteSortBy !== 'title'
      ) {
        mergedSettings.noteSortBy = 'updated';
      }
      if (
        mergedSettings.noteSortDirection !== undefined &&
        mergedSettings.noteSortDirection !== 'asc' &&
        mergedSettings.noteSortDirection !== 'desc'
      ) {
        mergedSettings.noteSortDirection = 'desc';
      }
      if (
        mergedSettings.listDateStyle !== undefined &&
        mergedSettings.listDateStyle !== 'DD-MON' &&
        mergedSettings.listDateStyle !== 'DD-MM'
      ) {
        mergedSettings.listDateStyle = 'DD-MON';
      }

      if (
        !mergedSettings.activeWorkspaceId ||
        !validIds.has(mergedSettings.activeWorkspaceId)
      ) {
        mergedSettings.activeWorkspaceId =
          workspaces.find((w) => !w.deletedAt)?.id ?? DEFAULT_WORKSPACE_ID;
      }

      return {
        schemaVersion: 2,
        notes: Array.isArray(data.notes) ? data.notes : [],
        notebooks: Array.isArray(data.notebooks) ? data.notebooks : [],
        workspaces,
        tags: Array.isArray(data.tags) ? data.tags : [],
        shortcuts: Array.isArray(data.shortcuts) ? data.shortcuts : [],
        attachments: Array.isArray(data.attachments) ? data.attachments : [],
        reminders: Array.isArray(data.reminders) ? data.reminders : [],
        settings: mergedSettings,
        conflicts: Array.isArray(data.conflicts) ? data.conflicts : [],
      };
    },
  },
];

function validateRawWorkspaceShape(parsed: unknown): Record<string, unknown> {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Stored workspace payload is not a JSON object.');
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.notes) || !Array.isArray(obj.notebooks)) {
    throw new Error(
      'Stored workspace data is missing required notes or notebooks lists.'
    );
  }
  if (
    obj.settings !== undefined &&
    (typeof obj.settings !== 'object' ||
      obj.settings === null ||
      Array.isArray(obj.settings))
  ) {
    throw new Error('Stored workspace settings field is malformed.');
  }
  return obj;
}

function runWorkspaceMigrations(
  parsedObj: Record<string, unknown>
): JivanlekhWorkspaceData {
  let current: Record<string, unknown> = { ...parsedObj };
  const rawVersion = current.schemaVersion;
  let version = rawVersion === undefined ? 0 : (rawVersion as number);

  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
    throw new Error(`Unsupported workspace schemaVersion: ${String(rawVersion)}`);
  }

  let guard = 0;
  while (version < CURRENT_WORKSPACE_SCHEMA_VERSION) {
    guard += 1;
    if (guard > WORKSPACE_MIGRATIONS.length + 2) {
      throw new Error('Workspace migration loop exceeded maximum iterations.');
    }
    const step = WORKSPACE_MIGRATIONS.find((m) => m.fromVersion === version);
    if (!step) {
      throw new Error(
        `Missing workspace migration path from schema v${version}.`
      );
    }
    current = step.migrate(current);
    appLog.info(
      'migration',
      'MIGRATION_STEP',
      'Workspace schema migration step completed',
      { fromVersion: step.fromVersion, toVersion: step.toVersion }
    );
    version = step.toVersion;
  }

  // Also normalize future-compatible workspaces on current version
  const normalized =
    version === CURRENT_WORKSPACE_SCHEMA_VERSION
      ? (WORKSPACE_MIGRATIONS[WORKSPACE_MIGRATIONS.length - 1].migrate(
          current
        ) as unknown as JivanlekhWorkspaceData)
      : (current as unknown as JivanlekhWorkspaceData);

  return {
    ...normalized,
    schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
  };
}

const MAX_WORKSPACE_RECOVERY_COPIES = 2;
const RECOVERY_SAFETY_HEADROOM_BYTES = 128 * 1024;

function listRecoveryKeysNewestFirst(): string[] {
  const keys: { key: string; ts: number }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(WORKSPACE_RECOVERY_KEY_PREFIX)) {
        const ts = Number(k.slice(WORKSPACE_RECOVERY_KEY_PREFIX.length));
        keys.push({ key: k, ts: Number.isFinite(ts) ? ts : 0 });
      }
    }
  } catch {
    return [];
  }
  keys.sort((a, b) =>
    b.ts !== a.ts ? b.ts - a.ts : b.key.localeCompare(a.key)
  );
  return keys.map((item) => item.key);
}

function pruneRecoveryCopies(maxKeep: number): void {
  const sorted = listRecoveryKeysNewestFirst();
  for (let i = maxKeep; i < sorted.length; i++) {
    try {
      localStorage.removeItem(sorted[i]);
    } catch {
      // Ignore cleanup errors
    }
  }
}

function trySaveRecoveryCopy(raw: string): {
  recoveryKey: string | null;
  skippedDueToSpace: boolean;
} {
  try {
    // Reuse identical newest copy without burning additional quota
    const existingKeys = listRecoveryKeysNewestFirst();
    if (existingKeys.length > 0) {
      const newestKey = existingKeys[0];
      if (localStorage.getItem(newestKey) === raw) {
        pruneRecoveryCopies(MAX_WORKSPACE_RECOVERY_COPIES);
        return { recoveryKey: newestKey, skippedDueToSpace: false };
      }
    }

    // Delete oldest recovery copies first so adding 1 leaves at most 2 total
    pruneRecoveryCopies(MAX_WORKSPACE_RECOVERY_COPIES - 1);

    const key = `${WORKSPACE_RECOVERY_KEY_PREFIX}${Date.now()}`;
    const encoder = new TextEncoder();
    const copyBytes = encoder.encode(key).length + encoder.encode(raw).length;
    const usage = measureLocalStorageUsage();
    const remainingAfterWrite = usage.limitBytes - (usage.usedBytes + copyBytes);

    // Never create a recovery copy if doing so would fill the remaining space
    if (remainingAfterWrite < RECOVERY_SAFETY_HEADROOM_BYTES) {
      return { recoveryKey: null, skippedDueToSpace: true };
    }

    const res = writeLocalStorageVerified(key, raw);
    if (!res.ok) {
      try {
        localStorage.removeItem(key);
      } catch {
        // Ignore cleanup failure
      }
      return {
        recoveryKey: null,
        skippedDueToSpace: Boolean(res.quotaExceeded),
      };
    }

    pruneRecoveryCopies(MAX_WORKSPACE_RECOVERY_COPIES);
    return { recoveryKey: key, skippedDueToSpace: false };
  } catch {
    return { recoveryKey: null, skippedDueToSpace: false };
  }
}

function unsealAndNormalizeMigratedWorkspace(
  migrated: JivanlekhWorkspaceData,
  masterKey: Uint8Array,
  rawSealedNotesForCache?: NoteItem[]
): {
  workspace: JivanlekhWorkspaceData;
  unreadableNoteIds: string[];
} {
  const unreadableNoteIds: string[] = [];
  const rawByIdx = rawSealedNotesForCache ?? migrated.notes;
  const unsealedNotes: NoteItem[] = migrated.notes.map((n) => {
    try {
      if (!n || typeof n !== 'object') {
        throw new Error('Corrupted note record');
      }
      return stripUnreadableNoteFields(unsealNoteFromStorage(n, masterKey));
    } catch (noteErr) {
      const msg =
        noteErr instanceof Error ? noteErr.message : 'Unable to decrypt note';
      if (n && typeof n === 'object' && 'id' in n && typeof n.id === 'string') {
        unreadableNoteIds.push(n.id);
      }
      return {
        ...(n as NoteItem),
        unreadable: true,
        unreadableError: msg,
      };
    }
  });

  const ensured = ensureWorkspaceDefaultNotebooks(
    migrated.workspaces ?? [],
    migrated.notebooks,
    unsealedNotes
  );
  cacheAttachmentMetadataPayloads(migrated.attachments);

  if (rawSealedNotesForCache) {
    for (let i = 0; i < ensured.notes.length; i++) {
      const finalPlain = ensured.notes[i];
      const rawSealed = rawByIdx[i];
      if (
        rawSealed &&
        rawSealed.id === finalPlain.id &&
        rawSealed.encryptedPayload?.alg === 'XCHACHA20-POLY1305' &&
        !finalPlain.unreadable
      ) {
        noteSaveCacheById.set(finalPlain.id, {
          plainRef: finalPlain,
          sealedRef: rawSealed,
          json: sealedNoteJsonCache.get(rawSealed),
        });
      }
    }
  }

  return {
    workspace: {
      ...migrated,
      schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
      notes: ensured.notes,
      notebooks: ensured.notebooks,
    },
    unreadableNoteIds,
  };
}

function removeLegacyWorkspaceKeysAfterVerifiedMigration(): void {
  try {
    localStorage.removeItem(WORKSPACE_STORAGE_KEY);
  } catch {
    // Ignore localStorage cleanup errors
  }
  pruneRecoveryCopies(0);
}

export function loadWorkspaceData(): WorkspaceLoadResult {
  pruneRecoveryCopies(MAX_WORKSPACE_RECOVERY_COPIES);

  let raw: string | null = null;
  try {
    raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Unable to access browser local storage.',
      rawData: null,
      recoveryKey: null,
      storageEngine: 'localStorage',
    };
  }

  // First launch on a clean browser profile (key does not exist yet)
  if (raw === null) {
    const initial = createInitialWorkspaceData();
    const initialSaveResult = saveWorkspaceData(initial, {
      storageKey: WORKSPACE_STORAGE_KEY,
    });
    appLog.info('storage', 'WORKSPACE_INIT', 'Initialized new local workspace', {
      ok: initialSaveResult.ok ? 1 : 0,
      noteCount: initial.notes.length,
    });
    return {
      ok: true,
      data: initial,
      unreadableNoteIds: [],
      initialSaveResult,
      storageEngine: 'localStorage',
    };
  }

  try {
    if (!raw.trim()) {
      throw new Error('Stored workspace data is empty or truncated.');
    }

    const parsedJson = JSON.parse(raw) as unknown;
    const validatedObj = validateRawWorkspaceShape(parsedJson);
    const migrated = runWorkspaceMigrations(validatedObj);
    const masterKey = getOrCreateSessionMasterKey();
    const { workspace, unreadableNoteIds } =
      unsealAndNormalizeMigratedWorkspace(migrated, masterKey);

    appLog.info('storage', 'WORKSPACE_LOAD_OK', 'Workspace loaded', {
      noteCount: workspace.notes.length,
      unreadableCount: unreadableNoteIds.length,
      schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
    });

    return {
      ok: true,
      data: workspace,
      unreadableNoteIds,
      storageEngine: 'localStorage',
    };
  } catch (err) {
    const errMsg =
      err instanceof Error
        ? err.message
        : 'Workspace data could not be parsed or migrated.';
    const recovery = trySaveRecoveryCopy(raw);
    appLog.error('storage', 'WORKSPACE_LOAD_FAIL', errMsg, {
      rawBytes: raw.length,
      recoverySaved: recovery.recoveryKey ? 1 : 0,
    });
    return {
      ok: false,
      error: errMsg,
      rawData: raw,
      recoveryKey: recovery.recoveryKey,
      recoverySkippedDueToSpace: recovery.skippedDueToSpace,
      storageEngine: 'localStorage',
    };
  }
}

function buildSealedWorkspacePayload(
  data: JivanlekhWorkspaceData
): { sealedPayload: JivanlekhWorkspaceData; masterKey: Uint8Array } {
  const storageReady = offloadLargeAttachmentsForStorage(data);
  const liveIds = new Set<string>();
  const masterKey = getOrCreateSessionMasterKey();
  const sealedPayload: JivanlekhWorkspaceData = measure('save:seal', () => ({
    ...storageReady,
    schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
    notes: storageReady.notes.map((n) =>
      getOrSealCachedNote(n, masterKey, liveIds)
    ),
  }));
  for (const cachedId of noteSaveCacheById.keys()) {
    if (!liveIds.has(cachedId)) {
      noteSaveCacheById.delete(cachedId);
    }
  }
  return { sealedPayload, masterKey };
}

function sealMigratedWorkspaceForIdb(
  migrated: JivanlekhWorkspaceData,
  masterKey: Uint8Array
): JivanlekhWorkspaceData {
  const storageReady = offloadLargeAttachmentsForStorage(migrated);
  return {
    ...storageReady,
    schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
    notes: storageReady.notes.map((n) => {
      if (!n || typeof n !== 'object') return n;
      if (n.encryptedPayload?.alg === 'XCHACHA20-POLY1305') {
        try {
          // Verify decrypt works; preserve unreadable note untouched if not decryptable
          unsealNoteFromStorage(n, masterKey);
          return stripUnreadableNoteFields(n);
        } catch {
          return n;
        }
      }
      return stripUnreadableNoteFields(sealNoteForStorage(n, masterKey));
    }),
  };
}

export async function loadWorkspaceDataAsync(opts?: {
  __testInterruptAfterStage?: 'in_progress' | 'before_complete';
  __testForceVerificationMismatch?: boolean;
}): Promise<WorkspaceLoadResult> {
  if (!isIndexedDbAvailable()) {
    setActiveStorageEngine('localStorage');
    return loadWorkspaceData();
  }

  let db: IDBDatabase;
  try {
    db = await getOrOpenWorkspaceDb();
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : 'Unable to open IndexedDB.';
    const notice = `IndexedDB unavailable (${errMsg}). Continuing safely with localStorage.`;
    setActiveStorageEngine('localStorage');
    reportStorageFailure('IndexedDB Migration', notice, { quotaExceeded: false });
    const fallback = loadWorkspaceData();
    if (fallback.ok) {
      return {
        ...fallback,
        storageEngine: 'localStorage',
        migrationFailed: true,
        migrationNotice: notice,
      };
    }
    return fallback;
  }

  let rawLegacy: string | null = null;
  try {
    rawLegacy = localStorage.getItem(WORKSPACE_STORAGE_KEY);
  } catch {
    rawLegacy = null;
  }

  let rawIdb: Awaited<ReturnType<typeof readWorkspaceRawFromIdb>>;
  try {
    rawIdb = await readWorkspaceRawFromIdb(db);
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : 'Unable to read IndexedDB store.';
    const notice = `Could not read IndexedDB (${errMsg}). Keeping localStorage store.`;
    setActiveStorageEngine('localStorage');
    reportStorageFailure('IndexedDB Migration', notice, { quotaExceeded: false });
    const fallback = loadWorkspaceData();
    if (fallback.ok) {
      return {
        ...fallback,
        storageEngine: 'localStorage',
        migrationFailed: true,
        migrationNotice: notice,
      };
    }
    return fallback;
  }

  // Case 1: Legacy workspace exists in localStorage and IDB migration has not completed
  if (
    rawLegacy !== null &&
    (!rawIdb.migration || rawIdb.migration.status !== 'completed' || !rawIdb.meta)
  ) {
    const startedAt = Date.now();
    try {
      if (!rawLegacy.trim()) {
        throw new Error('Stored localStorage workspace payload is empty.');
      }
      const parsedJson = JSON.parse(rawLegacy) as unknown;
      const validatedObj = validateRawWorkspaceShape(parsedJson);
      const migrated = runWorkspaceMigrations(validatedObj);
      const masterKey = getOrCreateSessionMasterKey();
      const sealedForIdb = sealMigratedWorkspaceForIdb(migrated, masterKey);

      await setMigrationStateInIdb({
        id: 'migration_v1',
        status: 'in_progress',
        startedAt,
        expectedCounts: {
          notes: migrated.notes.length,
          notebooks: migrated.notebooks.length,
          tags: migrated.tags.length,
          workspaces: migrated.workspaces?.length ?? 0,
        },
      });

      if (opts?.__testInterruptAfterStage === 'in_progress') {
        const interruptMsg =
          'Migration to IndexedDB was interrupted cleanly; using existing localStorage data until next restart.';
        setActiveStorageEngine('localStorage');
        const fallback = loadWorkspaceData();
        return fallback.ok
          ? {
              ...fallback,
              storageEngine: 'localStorage',
              migrationFailed: true,
              migrationNotice: interruptMsg,
            }
          : fallback;
      }

      const writeRes = await writeWorkspaceToIdbAsync(sealedForIdb, {
        forceAllNotes: true,
        verifyFullContent: true,
      });
      if (!writeRes.ok) {
        throw new Error(writeRes.error || 'IndexedDB migration write failed.');
      }

      if (opts?.__testForceVerificationMismatch) {
        throw new Error(
          'Simulated read-back verification mismatch during IndexedDB migration.'
        );
      }

      // Independent verification from a fresh IDB read against unsealed counts & content
      const readBack = await readWorkspaceRawFromIdb(db);
      const expectedMeta = buildWorkspaceMetaRecord(sealedForIdb);
      const integrity = verifyWorkspaceIntegrityParts(
        expectedMeta,
        sealedForIdb.notes,
        readBack.meta,
        readBack.notes
      );
      if (!integrity.ok) {
        throw new Error(integrity.reason);
      }

      if (
        readBack.notes.length !== migrated.notes.length ||
        (readBack.meta?.notebooks.length ?? -1) !== migrated.notebooks.length ||
        (readBack.meta?.tags.length ?? -1) !== migrated.tags.length
      ) {
        throw new Error(
          'IndexedDB migration verification mismatch on note/notebook/tag counts.'
        );
      }

      if (opts?.__testInterruptAfterStage === 'before_complete') {
        const interruptMsg =
          'Migration stopped before final switchover; localStorage data remained untouched.';
        setActiveStorageEngine('localStorage');
        const fallback = loadWorkspaceData();
        return fallback.ok
          ? {
              ...fallback,
              storageEngine: 'localStorage',
              migrationFailed: true,
              migrationNotice: interruptMsg,
            }
          : fallback;
      }

      await setMigrationStateInIdb({
        id: 'migration_v1',
        status: 'completed',
        startedAt,
        completedAt: Date.now(),
        expectedCounts: {
          notes: migrated.notes.length,
          notebooks: migrated.notebooks.length,
          tags: migrated.tags.length,
          workspaces: migrated.workspaces?.length ?? 0,
        },
      });

      setActiveStorageEngine('indexeddb');
      const assembledReadBack = assembleWorkspaceFromIdbParts(
        readBack.meta!,
        readBack.notes
      );
      primeIdbCommittedCache(assembledReadBack);

      const readBackMigrated = runWorkspaceMigrations(
        assembledReadBack as unknown as Record<string, unknown>
      );
      const { workspace, unreadableNoteIds } =
        unsealAndNormalizeMigratedWorkspace(
          readBackMigrated,
          masterKey,
          assembledReadBack.notes
        );

      // Keep old localStorage until full read-back verification and switchover succeed
      removeLegacyWorkspaceKeysAfterVerifiedMigration();

      appLog.info(
        'migration',
        'IDB_MIGRATION_OK',
        'Migrated workspace from localStorage to IndexedDB',
        {
          noteCount: workspace.notes.length,
          notebookCount: workspace.notebooks.length,
          tagCount: workspace.tags.length,
        }
      );

      return {
        ok: true,
        data: workspace,
        unreadableNoteIds,
        storageEngine: 'indexeddb',
        migrationNotice: `Moved ${workspace.notes.length} notes safely to IndexedDB.`,
      };
    } catch (err) {
      const quotaExceeded = isQuotaExceededError(err);
      const errMsg =
        err instanceof Error ? err.message : 'IndexedDB migration failed.';
      try {
        await setMigrationStateInIdb({
          id: 'migration_v1',
          status: 'failed',
          startedAt,
          error: errMsg,
        });
      } catch {
        // Ignore IDB failure-record errors
      }
      resetIdbCommittedCache();
      setActiveStorageEngine('localStorage');
      const notice = `Could not finish moving workspace to IndexedDB (${errMsg}). Keeping your existing localStorage store untouched.`;
      reportStorageFailure('IndexedDB Migration', notice, { quotaExceeded });
      appLog.error('migration', 'IDB_MIGRATION_FAIL', errMsg, {
        quotaExceeded: quotaExceeded ? 1 : 0,
      });

      const fallback = loadWorkspaceData();
      if (fallback.ok) {
        return {
          ...fallback,
          storageEngine: 'localStorage',
          migrationFailed: true,
          migrationNotice: notice,
        };
      }
      return fallback;
    }
  }

  // Case 2: IndexedDB workspace exists (completed migration or initialized fresh)
  if (rawIdb.meta && rawIdb.migration?.status === 'completed') {
    const recoveredDelta = await applyPendingCloseDeltaToIdbIfPresent();
    if (recoveredDelta) {
      rawIdb = await readWorkspaceRawFromIdb(db);
    }

    const assembled = assembleWorkspaceFromIdbParts(rawIdb.meta!, rawIdb.notes);
    try {
      const validatedObj = validateRawWorkspaceShape(assembled);
      const migrated = runWorkspaceMigrations(validatedObj);
      const masterKey = getOrCreateSessionMasterKey();
      const { workspace, unreadableNoteIds } =
        unsealAndNormalizeMigratedWorkspace(
          migrated,
          masterKey,
          assembled.notes
        );

      setActiveStorageEngine('indexeddb');
      primeIdbCommittedCache(assembled);

      // Clean up any leftover legacy copy if switchover died right before delete
      if (rawLegacy !== null) {
        removeLegacyWorkspaceKeysAfterVerifiedMigration();
      }

      appLog.info('storage', 'WORKSPACE_IDB_LOAD_OK', 'Workspace loaded from IndexedDB', {
        noteCount: workspace.notes.length,
        unreadableCount: unreadableNoteIds.length,
        recoveredDelta: recoveredDelta ? 1 : 0,
      });

      return {
        ok: true,
        data: workspace,
        unreadableNoteIds,
        storageEngine: 'indexeddb',
      };
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'IndexedDB workspace data could not be loaded.';
      const rawJson = JSON.stringify(assembled);
      const rec = await saveWorkspaceRecoveryIdb(rawJson, errMsg);
      appLog.error('storage', 'WORKSPACE_IDB_LOAD_FAIL', errMsg, {
        noteCount: assembled.notes.length,
        recoverySaved: rec.recoveryKey ? 1 : 0,
      });
      return {
        ok: false,
        error: errMsg,
        rawData: rawJson,
        recoveryKey: rec.recoveryKey,
        recoverySkippedDueToSpace: rec.quotaExceeded,
        storageEngine: 'indexeddb',
      };
    }
  }

  // Case 3: Fresh install (both localStorage & IndexedDB are empty)
  const initial = createInitialWorkspaceData();
  try {
    const masterKey = getOrCreateSessionMasterKey();
    const { sealedPayload } = buildSealedWorkspacePayload(initial);
    const writeRes = await writeWorkspaceToIdbAsync(sealedPayload, {
      forceAllNotes: true,
      verifyFullContent: true,
    });
    if (!writeRes.ok) {
      throw new Error(writeRes.error || 'Failed to initialize IndexedDB workspace.');
    }
    await setMigrationStateInIdb({
      id: 'migration_v1',
      status: 'completed',
      startedAt: Date.now(),
      completedAt: Date.now(),
      expectedCounts: {
        notes: initial.notes.length,
        notebooks: initial.notebooks.length,
        tags: initial.tags.length,
        workspaces: initial.workspaces?.length ?? 0,
      },
    });
    setActiveStorageEngine('indexeddb');
    primeIdbCommittedCache(sealedPayload);
    // Also populate noteSaveCacheById for the unsealed initial notes
    for (let i = 0; i < initial.notes.length; i++) {
      const plain = initial.notes[i];
      const sealed = sealedPayload.notes[i];
      if (plain && sealed && plain.id === sealed.id) {
        noteSaveCacheById.set(plain.id, {
          plainRef: plain,
          sealedRef: sealed,
        });
      }
    }
    void masterKey;
    appLog.info('storage', 'WORKSPACE_IDB_INIT', 'Initialized new IndexedDB workspace', {
      ok: 1,
      noteCount: initial.notes.length,
    });
    return {
      ok: true,
      data: initial,
      unreadableNoteIds: [],
      initialSaveResult: writeRes,
      storageEngine: 'indexeddb',
    };
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : 'IndexedDB initialization failed.';
    setActiveStorageEngine('localStorage');
    const notice = `Could not initialize IndexedDB (${errMsg}). Using localStorage fallback.`;
    reportStorageFailure('IndexedDB Migration', notice, {
      quotaExceeded: isQuotaExceededError(err),
    });
    const fallbackSave = saveWorkspaceData(initial, {
      storageKey: WORKSPACE_STORAGE_KEY,
    });
    return {
      ok: true,
      data: initial,
      unreadableNoteIds: [],
      initialSaveResult: fallbackSave,
      storageEngine: 'localStorage',
      migrationFailed: true,
      migrationNotice: notice,
    };
  }
}

export function recheckUnreadableNotesInMemory(
  data: JivanlekhWorkspaceData
): JivanlekhWorkspaceData {
  try {
    const masterKey = getOrCreateSessionMasterKey();
    const notes = data.notes.map((n) => {
      if (!n.encryptedPayload) {
        return stripUnreadableNoteFields(n);
      }
      try {
        return stripUnreadableNoteFields(unsealNoteFromStorage(n, masterKey));
      } catch (err) {
        return {
          ...n,
          unreadable: true,
          unreadableError:
            err instanceof Error ? err.message : 'Unable to decrypt note',
        };
      }
    });
    return { ...data, notes };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Unable to access master key';
    return {
      ...data,
      notes: data.notes.map((n) =>
        n.encryptedPayload
          ? { ...n, unreadable: true, unreadableError: msg }
          : stripUnreadableNoteFields(n)
      ),
    };
  }
}

export function startFreshWorkspace(): {
  data: JivanlekhWorkspaceData;
  saveResult: StorageWriteResult;
} {
  const initial = createInitialWorkspaceData();
  const saveResult = saveWorkspaceData(initial, {
    storageKey: WORKSPACE_STORAGE_KEY,
  });
  return { data: initial, saveResult };
}

export async function startFreshWorkspaceAsync(): Promise<{
  data: JivanlekhWorkspaceData;
  saveResult: StorageWriteResult;
}> {
  if (!isIndexedDbAvailable() || getActiveStorageEngine() !== 'indexeddb') {
    return startFreshWorkspace();
  }
  const initial = createInitialWorkspaceData();
  const saveResult = await saveWorkspaceDataAsync(initial, {
    forceAllNotes: true,
    verifyFullContent: true,
  });
  if (saveResult.ok) {
    try {
      await setMigrationStateInIdb({
        id: 'migration_v1',
        status: 'completed',
        startedAt: Date.now(),
        completedAt: Date.now(),
        expectedCounts: {
          notes: initial.notes.length,
          notebooks: initial.notebooks.length,
          tags: initial.tags.length,
          workspaces: initial.workspaces?.length ?? 0,
        },
      });
    } catch {
      // Ignore secondary metadata error if primary workspace saved
    }
    removeLegacyWorkspaceKeysAfterVerifiedMigration();
  }
  return { data: initial, saveResult };
}

interface CachedSerializedNote {
  plainRef?: NoteItem;
  sealedRef: NoteItem;
  json?: string;
}

const sealedNoteJsonCache = new WeakMap<NoteItem, string>();
const noteSaveCacheById = new Map<string, CachedSerializedNote>();
const lastWrittenPayloadByKey = new Map<string, string>();
let workspaceSerializeCount = 0;
let workspaceCacheHitCount = 0;

export function resetWorkspaceSerializeCache(): void {
  noteSaveCacheById.clear();
  lastWrittenPayloadByKey.clear();
  workspaceSerializeCount = 0;
  workspaceCacheHitCount = 0;
  resetIdbCommittedCache();
}

export function getWorkspaceSerializeCacheStats(): {
  entries: number;
  serialized: number;
  hits: number;
} {
  return {
    entries: noteSaveCacheById.size,
    serialized: workspaceSerializeCount,
    hits: workspaceCacheHitCount,
  };
}

function getCachedSealedNoteJson(
  sealedNote: NoteItem,
  stringifyNote: (n: NoteItem) => string = JSON.stringify
): string {
  const cached = sealedNoteJsonCache.get(sealedNote);
  if (cached !== undefined) {
    workspaceCacheHitCount += 1;
    return cached;
  }
  const byId = noteSaveCacheById.get(sealedNote.id);
  if (byId && byId.sealedRef === sealedNote && byId.json !== undefined) {
    sealedNoteJsonCache.set(sealedNote, byId.json);
    workspaceCacheHitCount += 1;
    return byId.json;
  }
  const serialized = stringifyNote(sealedNote);
  workspaceSerializeCount += 1;
  sealedNoteJsonCache.set(sealedNote, serialized);
  if (byId && byId.sealedRef === sealedNote) {
    byId.json = serialized;
  } else {
    noteSaveCacheById.set(sealedNote.id, {
      sealedRef: sealedNote,
      json: serialized,
    });
  }
  return serialized;
}

/**
 * Incrementally serializes a sealed workspace payload using cached per-note JSON strings
 * keyed strictly by sealed NoteItem object identity.
 * Produces output byte-identical to JSON.stringify(payload).
 */
export function serializeSealedWorkspacePayload(
  payload: JivanlekhWorkspaceData,
  opts?: { stringifyNote?: (note: NoteItem) => string }
): string {
  const keys = Object.keys(payload);
  const parts: string[] = [];
  const record = payload as unknown as Record<string, unknown>;
  const stringifyNote = opts?.stringifyNote ?? JSON.stringify;

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (key === 'notes') {
      const notes = payload.notes;
      const noteStrings = new Array<string>(notes.length);
      for (let j = 0; j < notes.length; j++) {
        noteStrings[j] = getCachedSealedNoteJson(notes[j], stringifyNote);
      }
      parts.push(`"notes":[${noteStrings.join(',')}]`);
    } else {
      const encoded = JSON.stringify(record[key]);
      if (encoded !== undefined) {
        parts.push(`${JSON.stringify(key)}:${encoded}`);
      }
    }
  }
  return `{${parts.join(',')}}`;
}

function getOrSealCachedNote(
  note: NoteItem,
  masterKey: Uint8Array,
  liveIds: Set<string>
): NoteItem {
  liveIds.add(note.id);
  const existing = noteSaveCacheById.get(note.id);
  if (existing && existing.plainRef === note) {
    return existing.sealedRef;
  }
  const sealed = stripUnreadableNoteFields(sealNoteForStorage(note, masterKey));
  if (existing && existing.sealedRef === sealed) {
    existing.plainRef = note;
    return sealed;
  }
  noteSaveCacheById.set(note.id, {
    plainRef: note,
    sealedRef: sealed,
    json: sealedNoteJsonCache.get(sealed),
  });
  return sealed;
}

function validateWorkspaceForSave(data: JivanlekhWorkspaceData): string | null {
  if (
    !data ||
    typeof data !== 'object' ||
    !Array.isArray(data.notes) ||
    !Array.isArray(data.notebooks) ||
    data.notes.some(
      (n) =>
        !n ||
        typeof n !== 'object' ||
        typeof n.id !== 'string' ||
        !n.id ||
        typeof n.content !== 'string' ||
        typeof n.title !== 'string'
    )
  ) {
    return 'Refused to overwrite workspace with invalid or corrupted note data.';
  }
  return null;
}

export function saveWorkspaceData(
  data: JivanlekhWorkspaceData,
  opts?: {
    storageKey?: string;
    stringifyNote?: (note: NoteItem) => string;
    spoolForClose?: boolean;
    onAsyncResult?: (res: StorageWriteResult) => void;
  }
): StorageWriteResult {
  const storageKey = opts?.storageKey ?? WORKSPACE_STORAGE_KEY;
  return measure('save:total', () => {
    try {
      const invalidMsg = validateWorkspaceForSave(data);
      if (invalidMsg) {
        appLog.error('storage', 'WORKSPACE_SAVE_INVALID', invalidMsg);
        reportStorageFailure('workspace', invalidMsg, { quotaExceeded: false });
        return {
          ok: false,
          error: invalidMsg,
          quotaExceeded: false,
          bytesWritten: 0,
        };
      }

      beginPerfContext('autosave-serialize', 'serialize', 1500);
      const { sealedPayload } = buildSealedWorkspacePayload(data);

      // Route to IndexedDB when active and no explicit localStorage override key was requested
      if (
        !opts?.storageKey &&
        isIndexedDbAvailable() &&
        getActiveStorageEngine() === 'indexeddb'
      ) {
        beginPerfContext('autosave-write', 'storage', 1500);
        const res = startWorkspaceIdbSaveFromSyncFlush(sealedPayload, {
          spoolForClose: opts?.spoolForClose,
          onResult: opts?.onAsyncResult,
        });
        if (res.ok) {
          appLog.debug('storage', 'WORKSPACE_SAVE_IDB_KICKOFF', 'Workspace saved to IndexedDB', {
            bytesWritten: res.bytesWritten,
            noteCount: data.notes.length,
          });
          clearStorageFailure('Device encryption key');
        }
        return res;
      }

      const serialized = measure('save:stringify', () =>
        serializeSealedWorkspacePayload(sealedPayload, {
          stringifyNote: opts?.stringifyNote,
        })
      );
      if (lastWrittenPayloadByKey.get(storageKey) === serialized) {
        try {
          const existing = localStorage.getItem(storageKey);
          if (existing !== null && existing.length === serialized.length) {
            return { ok: true, bytesWritten: 0 };
          }
        } catch {
          // Proceed with normal verified write path
        }
      }
      beginPerfContext('autosave-write', 'storage', 1500);
      const res = measure('save:write_verify', () =>
        writeLocalStorageVerified(storageKey, serialized)
      );
      if (!res.ok) {
        lastWrittenPayloadByKey.delete(storageKey);
        appLog.warn(
          'storage',
          'WORKSPACE_SAVE_FAIL',
          res.error || 'Failed to save workspace notes.',
          {
            bytesWritten: res.bytesWritten,
            noteCount: data.notes.length,
            quotaExceeded: res.quotaExceeded ? 1 : 0,
          }
        );
        reportStorageFailure(
          'workspace',
          res.error || 'Failed to save workspace notes.',
          { quotaExceeded: res.quotaExceeded }
        );
      } else {
        lastWrittenPayloadByKey.set(storageKey, serialized);
        appLog.debug('storage', 'WORKSPACE_SAVE_OK', 'Workspace saved', {
          bytesWritten: res.bytesWritten,
          noteCount: data.notes.length,
          schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
        });
        clearStorageFailure('workspace');
        clearStorageFailure('Device encryption key');
      }
      return res;
    } catch (err) {
      const quotaExceeded = isQuotaExceededError(err);
      const error =
        err instanceof Error
          ? err.message
          : 'Failed to encrypt or serialize workspace data.';
      appLog.error('storage', 'WORKSPACE_SAVE_FAIL', error, {
        noteCount: data.notes.length,
        quotaExceeded: quotaExceeded ? 1 : 0,
      });
      reportStorageFailure('workspace', error, { quotaExceeded });
      return {
        ok: false,
        quotaExceeded,
        error,
        bytesWritten: 0,
      };
    }
  });
}

export async function saveWorkspaceDataAsync(
  data: JivanlekhWorkspaceData,
  opts?: {
    storageKey?: string;
    forceAllNotes?: boolean;
    verifyFullContent?: boolean;
  }
): Promise<StorageWriteResult> {
  if (
    opts?.storageKey ||
    !isIndexedDbAvailable() ||
    getActiveStorageEngine() !== 'indexeddb'
  ) {
    return saveWorkspaceData(data, { storageKey: opts?.storageKey });
  }

  try {
    const invalidMsg = validateWorkspaceForSave(data);
    if (invalidMsg) {
      appLog.error('storage', 'WORKSPACE_SAVE_INVALID', invalidMsg);
      reportStorageFailure('workspace', invalidMsg, { quotaExceeded: false });
      return {
        ok: false,
        error: invalidMsg,
        quotaExceeded: false,
        bytesWritten: 0,
      };
    }

    const { sealedPayload } = buildSealedWorkspacePayload(data);
    const res = await writeWorkspaceToIdbAsync(sealedPayload, {
      forceAllNotes: opts?.forceAllNotes,
      verifyFullContent: opts?.verifyFullContent,
    });
    if (res.ok) {
      clearStorageFailure('Device encryption key');
    }
    return res;
  } catch (err) {
    const quotaExceeded = isQuotaExceededError(err);
    const error =
      err instanceof Error
        ? err.message
        : 'Failed to encrypt or save workspace data.';
    reportStorageFailure('workspace', error, { quotaExceeded });
    return {
      ok: false,
      quotaExceeded,
      error,
      bytesWritten: 0,
    };
  }
}

export const DEFAULT_SYNC_RULES: SyncRulesConfig = {
  activeProvider: 'none',
  autoSyncOnEdit: true,
  intervalMinutes: 2,
  network: 'any',
  syncEncryptionEnabled: false,
  syncPassphraseHint: '',
  syncSalt: null,
  syncKeyCheck: null,
};

export const LEGACY_JIVANLEKH_CLOUD_ID = 'jivanlekh_cloud';

export function loadSyncRules(): SyncRulesConfig {
  try {
    const raw = localStorage.getItem(SYNC_RULES_STORAGE_KEY);
    if (!raw) return DEFAULT_SYNC_RULES;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const merged = { ...DEFAULT_SYNC_RULES, ...parsed } as SyncRulesConfig;
    const rawActive = parsed.activeProvider;
    if (rawActive === LEGACY_JIVANLEKH_CLOUD_ID) {
      merged.activeProvider = 'gdrive';
    } else if (
      typeof rawActive !== 'string' ||
      (rawActive !== 'none' && !VALID_PROVIDER_ID_SET.has(rawActive)) ||
      isSecondaryBackupOnlyProvider(merged.activeProvider) ||
      isProviderComingSoon(merged.activeProvider)
    ) {
      merged.activeProvider = 'none';
    }
    return merged;
  } catch {
    return DEFAULT_SYNC_RULES;
  }
}

export function saveSyncRules(rules: SyncRulesConfig): StorageWriteResult {
  try {
    const serialized = JSON.stringify(rules);
    return writeLocalStorageVerified(SYNC_RULES_STORAGE_KEY, serialized);
  } catch (err) {
    return {
      ok: false,
      quotaExceeded: isQuotaExceededError(err),
      error:
        err instanceof Error ? err.message : 'Failed to save sync rules.',
      bytesWritten: 0,
    };
  }
}

export function computeNextBackupAt(
  schedule: BackupRulesConfig['schedule'],
  dailyTime: string,
  fromMs = Date.now()
): string | null {
  if (schedule === 'manual') return null;
  if (schedule === '24h') {
    const [hhStr, mmStr] = dailyTime.split(':');
    const hh = Number(hhStr) || 2;
    const mm = Number(mmStr) || 0;
    const candidate = new Date(fromMs);
    candidate.setHours(hh, mm, 0, 0);
    if (candidate.getTime() <= fromMs) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.toISOString();
  }
  const hoursMap: Record<string, number> = {
    '6h': 6,
    '12h': 12,
    '48h': 48,
    '7d': 168,
  };
  const hours = hoursMap[schedule] ?? 24;
  return new Date(fromMs + hours * 3600_000).toISOString();
}

export const DEFAULT_BACKUP_RULES: BackupRulesConfig = {
  enabledDestinations: ['local_device'],
  localFolderPath: 'Documents/Jivanlekh/Backups',
  schedule: '24h',
  dailyTime: '02:00',
  onlyIfChanged: true,
  encryptionEnabled: false,
  encryptionPasswordHint: '',
  network: 'wifi_only',
  onlyWhileCharging: false,
  lastContentHash: null,
  lastBackupAt: null,
  nextScheduledBackupAt: computeNextBackupAt('24h', '02:00'),
};

export function loadBackupRules(): BackupRulesConfig {
  try {
    const raw = localStorage.getItem(BACKUP_RULES_STORAGE_KEY);
    if (!raw) return DEFAULT_BACKUP_RULES;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const merged = { ...DEFAULT_BACKUP_RULES, ...parsed } as BackupRulesConfig;
    const rawDests = Array.isArray(parsed.enabledDestinations)
      ? parsed.enabledDestinations
      : merged.enabledDestinations;
    const seen = new Set<BackupDestinationId>();
    const normalized: BackupDestinationId[] = [];
    for (const item of rawDests ?? []) {
      if (typeof item !== 'string') continue;
      const mapped = item === LEGACY_JIVANLEKH_CLOUD_ID ? 'gdrive' : item;
      const isKnown =
        mapped === 'local_device' || VALID_PROVIDER_ID_SET.has(mapped);
      if (!isKnown) continue;
      const destId = mapped as BackupDestinationId;
      if (isProviderComingSoon(destId)) continue;
      if (!seen.has(destId)) {
        seen.add(destId);
        normalized.push(destId);
      }
    }
    merged.enabledDestinations = normalized;
    return merged;
  } catch {
    return DEFAULT_BACKUP_RULES;
  }
}

export function saveBackupRules(rules: BackupRulesConfig): StorageWriteResult {
  try {
    const serialized = JSON.stringify(rules);
    return writeLocalStorageVerified(BACKUP_RULES_STORAGE_KEY, serialized);
  } catch (err) {
    return {
      ok: false,
      quotaExceeded: isQuotaExceededError(err),
      error:
        err instanceof Error ? err.message : 'Failed to save backup rules.',
      bytesWritten: 0,
    };
  }
}

const ALL_PROVIDER_IDS: ConcreteProviderId[] = [
  'gdrive',
  'dropbox',
  'webdav',
  'local_folder',
  'mega',
  's3',
];
const VALID_PROVIDER_ID_SET = new Set<string>(ALL_PROVIDER_IDS);

export interface LegacyJivanlekhCloudInspection {
  hasAnyReference: boolean;
  wasConnected: boolean;
  accountLabel?: string;
}

export function inspectLegacyJivanlekhCloudInStorage(): LegacyJivanlekhCloudInspection {
  let hasSyncRuleRef = false;
  let hasBackupRuleRef = false;
  let wasConnected = false;
  let accountLabel: string | undefined;

  try {
    const rawSync = localStorage.getItem(SYNC_RULES_STORAGE_KEY);
    if (rawSync) {
      const parsed = JSON.parse(rawSync) as Record<string, unknown>;
      if (parsed?.activeProvider === LEGACY_JIVANLEKH_CLOUD_ID) {
        hasSyncRuleRef = true;
      }
    }
  } catch {
    // Ignore parse error
  }

  try {
    const rawBackup = localStorage.getItem(BACKUP_RULES_STORAGE_KEY);
    if (rawBackup) {
      const parsed = JSON.parse(rawBackup) as Record<string, unknown>;
      if (
        Array.isArray(parsed?.enabledDestinations) &&
        parsed.enabledDestinations.includes(LEGACY_JIVANLEKH_CLOUD_ID)
      ) {
        hasBackupRuleRef = true;
      }
    }
  } catch {
    // Ignore parse error
  }

  try {
    const rawProviders = localStorage.getItem(PROVIDERS_STORAGE_KEY);
    if (rawProviders) {
      const parsed = JSON.parse(rawProviders) as Record<
        string,
        Partial<ProviderConnectionState> | undefined
      >;
      const legacy = parsed?.[LEGACY_JIVANLEKH_CLOUD_ID];
      if (legacy && typeof legacy === 'object') {
        if (legacy.connected) {
          wasConnected = true;
        }
        if (typeof legacy.accountLabel === 'string' && legacy.accountLabel.trim()) {
          accountLabel = legacy.accountLabel.trim();
        }
      }
    }
  } catch {
    // Ignore parse error
  }

  return {
    hasAnyReference: hasSyncRuleRef || hasBackupRuleRef || wasConnected,
    wasConnected,
    accountLabel,
  };
}

export function createDefaultProviders(): Record<
  ConcreteProviderId,
  ProviderConnectionState
> {
  const result = {} as Record<ConcreteProviderId, ProviderConnectionState>;
  for (const id of ALL_PROVIDER_IDS) {
    result[id] = {
      id,
      connected: false,
      lastSyncedAt: null,
      lastBackupAt: null,
      lastBackupFilename: null,
      lastError: null,
    };
  }
  return result;
}

export function loadProviderStates(): Record<
  ConcreteProviderId,
  ProviderConnectionState
> {
  const defaults = createDefaultProviders();
  try {
    const raw = localStorage.getItem(PROVIDERS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<
      string,
      Partial<ProviderConnectionState> | undefined
    >;
    for (const id of ALL_PROVIDER_IDS) {
      const entry = parsed[id];
      if (entry && typeof entry === 'object') {
        defaults[id] = { ...defaults[id], ...entry, id };
      }
      if (isProviderComingSoon(id)) {
        defaults[id] = {
          ...defaults[id],
          connected: false,
        };
      }
    }
    const legacyCloud = parsed[LEGACY_JIVANLEKH_CLOUD_ID];
    if (legacyCloud && typeof legacyCloud === 'object' && legacyCloud.connected) {
      if (!defaults.gdrive.connected) {
        defaults.gdrive = {
          ...defaults.gdrive,
          ...legacyCloud,
          id: 'gdrive',
          connected: true,
          accountLabel: legacyCloud.accountLabel || defaults.gdrive.accountLabel,
        };
      } else if (!defaults.gdrive.accountLabel && legacyCloud.accountLabel) {
        defaults.gdrive = {
          ...defaults.gdrive,
          accountLabel: legacyCloud.accountLabel,
        };
      }
    }
    return defaults;
  } catch {
    return defaults;
  }
}

export function saveProviderStates(
  states: Record<ConcreteProviderId, ProviderConnectionState>
): StorageWriteResult {
  try {
    const sanitized = { ...states };
    if (sanitized.gdrive?.credentials?.accessToken) {
      const { accessToken: _omit, ...restCreds } = sanitized.gdrive.credentials;
      void _omit;
      sanitized.gdrive = {
        ...sanitized.gdrive,
        credentials: restCreds,
      };
    }
    const serialized = JSON.stringify(sanitized);
    return writeLocalStorageVerified(PROVIDERS_STORAGE_KEY, serialized);
  } catch (err) {
    return {
      ok: false,
      quotaExceeded: isQuotaExceededError(err),
      error:
        err instanceof Error
          ? err.message
          : 'Failed to save provider connection states.',
      bytesWritten: 0,
    };
  }
}
