import type {
  BackupRulesConfig,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  NotebookItem,
  NoteItem,
  ProviderConnectionState,
  SyncRulesConfig,
  WorkspaceSpaceItem,
} from '../types/jivanlekh';
import {
  getOrCreateSessionMasterKey,
  sealNoteForStorage,
  unsealNoteFromStorage,
} from './cryptoXChaCha';

const WORKSPACE_STORAGE_KEY = 'jivanlekh_workspace_v1';
const SYNC_RULES_STORAGE_KEY = 'jivanlekh_sync_rules_v1';
const BACKUP_RULES_STORAGE_KEY = 'jivanlekh_backup_rules_v1';
const PROVIDERS_STORAGE_KEY = 'jivanlekh_providers_v1';

export const DEFAULT_WORKSPACE_ID = 'ws_personal';
export const DEFAULT_GENERAL_NOTEBOOK_ID = 'nb_general';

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
        title: 'Welcome to Jivanlekh',
        content: `# Jivanlekh Workspace\n\nJivanlekh combines **end-to-end encrypted privacy** with **silent item-level auto-sync**.\n\n## Active Capabilities\n- [x] Silent item-level Last-Write-Wins (LWW) merge across PC & mobile (zero conflict popups)\n- [x] Multi-destination rotating backups (last 4 snapshots per provider) with AES-256-GCM encryption\n- [x] 30-day Trash / Bin recovery using \`deletedAt\` tombstones\n- [x] Isolated Google Drive OAuth that never signs you into Jivanlekh Cloud\n- [ ] Connect your primary auto-sync drive in **Sync & Backup**`,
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
        content: `## Setup Checklist\n- [ ] Connect one primary auto-sync drive (Jivanlekh Cloud, Google Drive, Dropbox, WebDAV, or Syncthing folder)\n- [ ] Confirm edits debounce ~3 seconds and push silently\n- [ ] Configure multi-destination scheduled backups in **Backup Rules**\n\n> Tip: Lock sensitive notes with XChaCha20-Poly1305 Vault protection using the Lock button in the editor toolbar.`,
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
        label: 'Welcome to Jivanlekh',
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
      appLogoId: 'orange-cream',
      activeWorkspaceId: DEFAULT_WORKSPACE_ID,
      compactNoteList: false,
      notebookViewMode: 'covers',
      readOnlyByDefault: true,
      autoRelockSeconds: 5,
      dateDisplayFormat: 'DD-MM-YYYY',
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

export function loadWorkspaceData(): JivanlekhWorkspaceData {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) {
      const initial = createInitialWorkspaceData();
      saveWorkspaceData(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<JivanlekhWorkspaceData>;
    const rawWorkspaces = Array.isArray(parsed.workspaces)
      ? parsed.workspaces
      : [];
    const activeSpaces = rawWorkspaces.filter((w) => !w.deletedAt);
    const nowIso = new Date().toISOString();
    const workspaces =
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
    const mergedSettings = {
      id: 'workspace_settings',
      theme: 'light' as const,
      themePresetId: 'warm-sepia',
      activeWorkspaceId: DEFAULT_WORKSPACE_ID,
      readOnlyByDefault: true,
      autoRelockSeconds: 5,
      dateDisplayFormat: 'DD-MM-YYYY' as const,
      editorFontFamily: 'sans' as const,
      editorFontSize: 15,
      editorLineHeight: 1.6,
      editorTextAlign: 'left' as const,
      spellCheck: true,
      autoPurgeDays: 30,
      updatedAt: nowIso,
      ...(parsed.settings ?? {}),
    };
    if (
      !mergedSettings.activeWorkspaceId ||
      !validIds.has(mergedSettings.activeWorkspaceId)
    ) {
      mergedSettings.activeWorkspaceId =
        workspaces.find((w) => !w.deletedAt)?.id ?? DEFAULT_WORKSPACE_ID;
    }
    const migrationKey = 'jivanlekh_readonly_default_v1';
    if (!localStorage.getItem(migrationKey)) {
      mergedSettings.readOnlyByDefault = true;
      localStorage.setItem(migrationKey, '1');
    }
    const masterKey = getOrCreateSessionMasterKey();
    const unsealedNotes = (Array.isArray(parsed.notes) ? parsed.notes : []).map(
      (n) => {
        try {
          return unsealNoteFromStorage(n, masterKey);
        } catch {
          return n;
        }
      }
    );
    const ensured = ensureWorkspaceDefaultNotebooks(
      workspaces,
      Array.isArray(parsed.notebooks) ? parsed.notebooks : [],
      unsealedNotes
    );
    return {
      notes: ensured.notes,
      notebooks: ensured.notebooks,
      workspaces,
      tags: Array.isArray(parsed.tags) ? parsed.tags : [],
      shortcuts: Array.isArray(parsed.shortcuts) ? parsed.shortcuts : [],
      attachments: Array.isArray(parsed.attachments) ? parsed.attachments : [],
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
      settings: mergedSettings,
      conflicts: Array.isArray(parsed.conflicts) ? parsed.conflicts : [],
    };
  } catch {
    return createInitialWorkspaceData();
  }
}

export function saveWorkspaceData(data: JivanlekhWorkspaceData): void {
  try {
    const masterKey = getOrCreateSessionMasterKey();
    const sealedPayload: JivanlekhWorkspaceData = {
      ...data,
      notes: data.notes.map((n) => sealNoteForStorage(n, masterKey)),
    };
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(sealedPayload));
  } catch {
    // Ignore quota errors cleanly
  }
}

export const DEFAULT_SYNC_RULES: SyncRulesConfig = {
  activeProvider: 'none',
  autoSyncOnEdit: true,
  intervalMinutes: 2,
  network: 'any',
  syncEncryptionEnabled: false,
  syncPassphraseHint: '',
};

export function loadSyncRules(): SyncRulesConfig {
  try {
    const raw = localStorage.getItem(SYNC_RULES_STORAGE_KEY);
    if (!raw) return DEFAULT_SYNC_RULES;
    return { ...DEFAULT_SYNC_RULES, ...JSON.parse(raw) } as SyncRulesConfig;
  } catch {
    return DEFAULT_SYNC_RULES;
  }
}

export function saveSyncRules(rules: SyncRulesConfig): void {
  localStorage.setItem(SYNC_RULES_STORAGE_KEY, JSON.stringify(rules));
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
    return { ...DEFAULT_BACKUP_RULES, ...JSON.parse(raw) } as BackupRulesConfig;
  } catch {
    return DEFAULT_BACKUP_RULES;
  }
}

export function saveBackupRules(rules: BackupRulesConfig): void {
  localStorage.setItem(BACKUP_RULES_STORAGE_KEY, JSON.stringify(rules));
}

const ALL_PROVIDER_IDS: ConcreteProviderId[] = [
  'jivanlekh_cloud',
  'gdrive',
  'dropbox',
  'webdav',
  'local_folder',
  'mega',
  's3',
];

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
    const parsed = JSON.parse(raw) as Partial<
      Record<ConcreteProviderId, ProviderConnectionState>
    >;
    for (const id of ALL_PROVIDER_IDS) {
      if (parsed[id]) {
        defaults[id] = { ...defaults[id], ...parsed[id] };
      }
    }
    return defaults;
  } catch {
    return defaults;
  }
}

export function saveProviderStates(
  states: Record<ConcreteProviderId, ProviderConnectionState>
): void {
  const sanitized = { ...states };
  if (sanitized.gdrive?.credentials?.accessToken) {
    const { accessToken: _omit, ...restCreds } = sanitized.gdrive.credentials;
    void _omit;
    sanitized.gdrive = {
      ...sanitized.gdrive,
      credentials: restCreds,
    };
  }
  localStorage.setItem(PROVIDERS_STORAGE_KEY, JSON.stringify(sanitized));
}
