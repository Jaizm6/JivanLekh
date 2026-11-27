import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Lock, Menu, RefreshCw, Settings } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import type {
  ActiveNavSection,
  AttachmentMeta,
  BackupDestinationId,
  BackupRulesConfig,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  NotebookItem,
  NoteColorId,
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
  auth,
  connectGoogleDriveIsolated,
  disconnectGoogleDriveIsolated,
  gdriveAuth,
  signInJivanlekhCloud,
  signOutJivanlekhCloud,
} from './lib/firebase';
import {
  computeWorkspaceHash,
  createBackupSnapshotForDestination,
  getProviderName,
  pullWorkspaceFromProvider,
  pushWorkspaceToProvider,
} from './lib/providers';
import {
  DEFAULT_WORKSPACE_ID,
  computeNextBackupAt,
  loadBackupRules,
  loadProviderStates,
  loadSyncRules,
  loadWorkspaceData,
  saveBackupRules,
  saveProviderStates,
  saveSyncRules,
  saveWorkspaceData,
} from './lib/storage';
import { mergeJivanlekhData } from './lib/syncMerge';
import { useSubscription } from './hooks/useSubscription';
import { useDrawerSwipe } from './hooks/useDrawerSwipe';
import { UnifiedSyncBackupCoordinator } from './components/UnifiedSyncBackupCoordinator';
import { NOTE_COLORS, Sidebar } from './components/Sidebar';
import { NoteList, type NoteSortOrder } from './components/NoteList';
import { NoteEditor } from './components/NoteEditor';
import { RemindersView } from './components/RemindersView';
import { TrashBinView } from './components/TrashBinView';
import { SyncBackupPanel } from './components/SyncBackupPanel';
import { SyncRulesModal } from './components/SyncRulesModal';
import { BackupRulesModal } from './components/BackupRulesModal';
import { ProviderConnectModal } from './components/ProviderConnectModal';
import { RestoreSnapshotModal } from './components/RestoreSnapshotModal';
import { JivanlekhPaymentModal } from './components/JivanlekhPaymentModal';
import { ThemePickerModal } from './components/ThemePickerModal';
import { DeleteWorkspaceModal } from './components/DeleteWorkspaceModal';
import { SettingsView } from './components/SettingsView';
import { JivanlekhLogo } from './components/JivanlekhLogo';
import {
  applyThemePaletteToDocument,
  getThemePaletteById,
  type ThemePalette,
} from './lib/themePresets';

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

export default function App() {
  const [workspace, setWorkspace] = useState<JivanlekhWorkspaceData>(() =>
    loadWorkspaceData()
  );
  const [syncRules, setSyncRules] = useState<SyncRulesConfig>(() =>
    loadSyncRules()
  );
  const [backupRules, setBackupRules] = useState<BackupRulesConfig>(() =>
    loadBackupRules()
  );
  const [providers, setProviders] = useState<
    Record<ConcreteProviderId, ProviderConnectionState>
  >(() => loadProviderStates());
  const [backupRuntimePassword, setBackupRuntimePassword] = useState('');

  // Navigation & Responsive states
  const [activeSection, setActiveSection] = useState<ActiveNavSection>(
    () => loadWorkspaceData().settings?.defaultHomepage ?? 'all_notes'
  );
  const [appLocked, setAppLocked] = useState<boolean>(() =>
    Boolean(
      loadWorkspaceData().settings?.appLockEnabled &&
        loadWorkspaceData().settings?.appLockPin
    )
  );
  const [unlockPinDraft, setUnlockPinDraft] = useState('');
  const [unlockPinError, setUnlockPinError] = useState<string | null>(null);
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(
    null
  );
  const [selectedTagName, setSelectedTagName] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<NoteColorId | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(
    () => loadWorkspaceData().notes.find((n) => !n.deletedAt)?.id ?? null
  );
  const [newlyCreatedNoteId, setNewlyCreatedNoteId] = useState<string | null>(
    null
  );
  const [sortBy, setSortBy] = useState<NoteSortOrder>('updated');
  const [focusMode, setFocusMode] = useState(false);
  const [mobileShowEditor, setMobileShowEditor] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Sync / Backup runtime UI states
  const [runtimeStatus, setRuntimeStatus] = useState<SyncRuntimeStatus>('idle');
  const [lastGlobalSyncAt, setLastGlobalSyncAt] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [syncingProviderId, setSyncingProviderId] =
    useState<ConcreteProviderId | null>(null);
  const [backingUpDestId, setBackingUpDestId] =
    useState<BackupDestinationId | null>(null);

  // Modals
  const [syncRulesOpen, setSyncRulesOpen] = useState(false);
  const [backupRulesOpen, setBackupRulesOpen] = useState(false);
  const [connectingProvider, setConnectingProvider] =
    useState<ConcreteProviderId | null>(null);
  const [restoreDestId, setRestoreDestId] =
    useState<BackupDestinationId | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [deleteWorkspaceTarget, setDeleteWorkspaceTarget] =
    useState<WorkspaceSpaceItem | null>(null);
  const [editorHeaderSlotEl, setEditorHeaderSlotEl] =
    useState<HTMLDivElement | null>(null);

  const subscription = useSubscription();

  const anyModalOpen = Boolean(
    syncRulesOpen ||
      backupRulesOpen ||
      connectingProvider ||
      restoreDestId ||
      paymentModalOpen ||
      themePickerOpen ||
      deleteWorkspaceTarget
  );

  useDrawerSwipe({
    isOpen: sidebarOpen,
    setIsOpen: setSidebarOpen,
    disabled: focusMode || appLocked || anyModalOpen,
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
  const lastNotesSectionRef = useRef<ActiveNavSection>('all_notes');

  useEffect(() => {
    if (
      activeSection === 'all_notes' ||
      activeSection === 'favorites' ||
      activeSection === 'notebook' ||
      activeSection === 'tag' ||
      activeSection === 'color'
    ) {
      lastNotesSectionRef.current = activeSection;
    }
  }, [activeSection]);

  const handleBackFromUtilitySection = useCallback(() => {
    setActiveSection(lastNotesSectionRef.current || 'all_notes');
  }, []);

  // Persist workspace & configs
  useEffect(() => {
    saveWorkspaceData(workspace);
  }, [workspace]);

  useEffect(() => {
    saveSyncRules(syncRules);
  }, [syncRules]);

  useEffect(() => {
    saveBackupRules(backupRules);
  }, [backupRules]);

  useEffect(() => {
    saveProviderStates(providers);
  }, [providers]);

  // Apply built-in JivanLekh-Next theme palette (Warm Sepia, Soft Sage, Midnight Blue, etc.)
  const activePalette = useMemo(() => {
    const presetId =
      workspace.settings?.themePresetId ??
      (workspace.settings?.theme === 'dark' ? 'dark-default' : 'warm-sepia');
    return getThemePaletteById(presetId);
  }, [workspace.settings?.themePresetId, workspace.settings?.theme]);

  const theme = activePalette.colorScheme;
  const compactNoteList = Boolean(workspace.settings?.compactNoteList);
  const readOnlyByDefault = workspace.settings?.readOnlyByDefault !== false;

  useEffect(() => {
    applyThemePaletteToDocument(activePalette);
  }, [activePalette]);

  // PRIMARY AUTH LISTENER: Exclusively tracks Jivanlekh Cloud.
  // Never auto-starts the 14-day free trial on sign-in.
  useEffect(() => {
    const unsubCloud = onAuthStateChanged(auth, (user) => {
      if (user) {
        subscription.markCloudSignedIn();
        setProviders((prev) => ({
          ...prev,
          jivanlekh_cloud: {
            ...prev.jivanlekh_cloud,
            connected: true,
            accountLabel: user.email || user.displayName || 'Cloud Account',
            lastError: null,
          },
        }));
      } else {
        subscription.markCloudSignedOut();
        setProviders((prev) => {
          if (!prev.jivanlekh_cloud.connected) return prev;
          return {
            ...prev,
            jivanlekh_cloud: {
              ...prev.jivanlekh_cloud,
              connected: false,
            },
          };
        });
      }
    });

    // ISOLATED GOOGLE DRIVE OAUTH LISTENER: Separate gdriveOAuthApp only.
    const unsubDrive = onAuthStateChanged(gdriveAuth, (driveUser) => {
      if (driveUser) {
        setProviders((prev) => ({
          ...prev,
          gdrive: {
            ...prev.gdrive,
            connected: true,
            accountLabel:
              driveUser.email || prev.gdrive.accountLabel || 'Google Drive',
            lastError: null,
          },
        }));
      }
    });

    return () => {
      unsubCloud();
      unsubDrive();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Helper: Perform Silent LWW Sync on a given provider
  const performProviderSync = useCallback(
    async (providerId: ConcreteProviderId, isManual: boolean) => {
      if (syncLockRef.current) return;
      const targetProvider = providersRef.current[providerId];
      if (!targetProvider?.connected) return;

      if (!isManual) {
        const netOk = await checkNetworkAllowed(syncRulesRef.current.network);
        if (!netOk) {
          setRuntimeStatus('paused');
          setStatusNote('Paused · Waiting for Wi-Fi network');
          return;
        }
      }

      syncLockRef.current = true;
      setRuntimeStatus('syncing');
      setSyncingProviderId(providerId);
      setStatusNote(null);

      try {
        const currentLocal = workspaceRef.current;
        const remote = await pullWorkspaceFromProvider(
          targetProvider,
          currentLocal
        );

        let merged = currentLocal;
        if (remote) {
          merged = mergeJivanlekhData(currentLocal, remote);
          setWorkspace(merged);
        }

        await pushWorkspaceToProvider(targetProvider, merged);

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
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Sync interrupted cleanly';
        setProviders((prev) => ({
          ...prev,
          [providerId]: {
            ...prev[providerId],
            lastError: msg,
          },
        }));
        setRuntimeStatus('error');
        setStatusNote(msg.slice(0, 100));
      } finally {
        syncLockRef.current = false;
        setSyncingProviderId(null);
      }
    },
    []
  );

  // Active Auto-Sync Trigger
  const handleTriggerSyncNow = useCallback(
    async (isManual = true) => {
      const activeId = syncRulesRef.current.activeProvider;
      if (activeId === 'none') return;
      await performProviderSync(activeId, isManual);
    },
    [performProviderSync]
  );

  // Manual One-Tap Backup for Individual Destination
  const handleBackupDestination = useCallback(
    async (destinationId: BackupDestinationId) => {
      setBackingUpDestId(destinationId);
      try {
        const rules = backupRulesRef.current;
        const providerState =
          destinationId !== 'local_device'
            ? providersRef.current[destinationId]
            : undefined;

        const snap = await createBackupSnapshotForDestination(
          destinationId,
          workspaceRef.current,
          {
            encryptionEnabled:
              rules.encryptionEnabled && backupRuntimePassword.length > 0,
            encryptionPassword: backupRuntimePassword,
            providerState,
          }
        );

        const nowIso = snap.createdAt;
        setBackupRules((prev) => ({
          ...prev,
          lastBackupAt: nowIso,
          lastContentHash: snap.contentHash,
        }));

        if (destinationId !== 'local_device') {
          setProviders((prev) => ({
            ...prev,
            [destinationId]: {
              ...prev[destinationId],
              lastBackupAt: nowIso,
              lastError: null,
            },
          }));
        }
        setStatusNote(
          `Saved snapshot ${snap.filename} to ${getProviderName(destinationId)}`
        );
      } catch (err) {
        setStatusNote(
          err instanceof Error ? err.message : 'Snapshot backup failed'
        );
      } finally {
        setBackingUpDestId(null);
      }
    },
    [backupRuntimePassword]
  );

  // Multi-Destination Scheduled Backup Runner
  const handleRunScheduledBackups = useCallback(async () => {
    const rules = backupRulesRef.current;
    if (rules.schedule === 'manual' || rules.enabledDestinations.length === 0) {
      return;
    }

    const netOk = await checkNetworkAllowed(rules.network);
    const powerOk = await checkChargingAllowed(rules.onlyWhileCharging);
    if (!netOk || !powerOk) return;

    const currentHash = await computeWorkspaceHash(workspaceRef.current);
    if (rules.onlyIfChanged && rules.lastContentHash === currentHash) {
      setBackupRules((prev) => ({
        ...prev,
        nextScheduledBackupAt: computeNextBackupAt(
          prev.schedule,
          prev.dailyTime
        ),
      }));
      return;
    }

    for (const dest of rules.enabledDestinations) {
      if (dest !== 'local_device' && !providersRef.current[dest]?.connected) {
        continue;
      }
      await createBackupSnapshotForDestination(dest, workspaceRef.current, {
        encryptionEnabled:
          rules.encryptionEnabled && backupRuntimePassword.length > 0,
        encryptionPassword: backupRuntimePassword,
        providerState:
          dest !== 'local_device' ? providersRef.current[dest] : undefined,
      });
    }

    const nowIso = new Date().toISOString();
    setBackupRules((prev) => ({
      ...prev,
      lastBackupAt: nowIso,
      lastContentHash: currentHash,
      nextScheduledBackupAt: computeNextBackupAt(prev.schedule, prev.dailyTime),
    }));
  }, [backupRuntimePassword]);

  // Provider Connection Handlers
  const handleConnectProvider = async (id: ConcreteProviderId) => {
    if (id === 'jivanlekh_cloud') {
      try {
        const user = await signInJivanlekhCloud();
        subscription.markCloudSignedIn();
        setProviders((prev) => ({
          ...prev,
          jivanlekh_cloud: {
            ...prev.jivanlekh_cloud,
            connected: true,
            accountLabel: user.email || user.displayName || 'Cloud Account',
            lastError: null,
          },
        }));
        setSyncRules((prev) =>
          prev.activeProvider === 'none'
            ? { ...prev, activeProvider: 'jivanlekh_cloud' }
            : prev
        );
      } catch (err) {
        setStatusNote(
          err instanceof Error
            ? err.message
            : 'Jivanlekh Cloud sign-in cancelled.'
        );
      }
      return;
    }

    if (id === 'gdrive') {
      try {
        const session = await connectGoogleDriveIsolated();
        setProviders((prev) => ({
          ...prev,
          gdrive: {
            ...prev.gdrive,
            connected: true,
            accountLabel: session.email,
            lastError: null,
            credentials: {
              accountLabel: session.email,
              accessToken: session.accessToken ?? undefined,
            },
          },
        }));
        setSyncRules((prev) =>
          prev.activeProvider === 'none'
            ? { ...prev, activeProvider: 'gdrive' }
            : prev
        );
      } catch (err) {
        setStatusNote(
          err instanceof Error
            ? err.message
            : 'Google Drive OAuth cancelled.'
        );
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
    setSyncRules((prev) =>
      prev.activeProvider === 'none'
        ? { ...prev, activeProvider: providerId }
        : prev
    );
  };

  const handleDisconnectProvider = async (id: ConcreteProviderId) => {
    if (id === 'jivanlekh_cloud') {
      await signOutJivanlekhCloud();
      subscription.markCloudSignedOut();
    } else if (id === 'gdrive') {
      await disconnectGoogleDriveIsolated();
    }

    setProviders((prev) => ({
      ...prev,
      [id]: {
        id,
        connected: false,
        lastSyncedAt: prev[id]?.lastSyncedAt ?? null,
        lastBackupAt: prev[id]?.lastBackupAt ?? null,
        lastError: null,
      },
    }));

    setSyncRules((prev) =>
      prev.activeProvider === id ? { ...prev, activeProvider: 'none' } : prev
    );
  };

  // Restore via Silent LWW Merge
  const handleRestoreWorkspace = (
    restored: JivanlekhWorkspaceData,
    sourceLabel: string
  ) => {
    setWorkspace((prev) => mergeJivanlekhData(prev, restored));
    setStatusNote(`Restored silently from ${sourceLabel}`);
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
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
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
    }
    return counts;
  }, [activeNotes]);

  const visibleNotes = useMemo(() => {
    let base = activeNotes;
    if (activeSection === 'favorites') {
      base = base.filter((n) => Boolean(n.favorite));
    } else if (activeSection === 'notebook' && selectedNotebookId) {
      base = base.filter((n) => n.notebookId === selectedNotebookId);
    } else if (activeSection === 'tag' && selectedTagName) {
      base = base.filter((n) => n.tags.includes(selectedTagName));
    } else if (activeSection === 'color' && selectedColor) {
      base = base.filter((n) => n.color === selectedColor);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      base = base.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          (!n.locked && n.content.toLowerCase().includes(q)) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    return [...base].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortBy === 'title') {
        return (a.title || 'Untitled').localeCompare(b.title || 'Untitled');
      }
      if (sortBy === 'created') {
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });
  }, [
    activeNotes,
    activeSection,
    selectedNotebookId,
    selectedTagName,
    selectedColor,
    searchQuery,
    sortBy,
  ]);

  const currentNote = useMemo(
    () =>
      activeNotes.find((n) => n.id === selectedNoteId) ??
      visibleNotes[0] ??
      null,
    [activeNotes, selectedNoteId, visibleNotes]
  );

  const handleCreateNote = () => {
    const now = new Date();
    const nowIso = now.toISOString();
    const fmt = workspace.settings?.defaultTitleFormat?.trim() || '';
    const defaultTitle = fmt
      ? fmt
          .replace(/\$date\$/gi, now.toLocaleDateString())
          .replace(/\$time\$/gi, now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
      : '';
    const newNote: NoteItem = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: defaultTitle,
      content: '',
      workspaceId: activeWorkspaceId,
      notebookId: activeSection === 'notebook' ? selectedNotebookId : null,
      tags: activeSection === 'tag' && selectedTagName ? [selectedTagName] : [],
      pinned: false,
      favorite: activeSection === 'favorites',
      color: activeSection === 'color' ? selectedColor : null,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
    setWorkspace((prev) => ({
      ...prev,
      notes: [newNote, ...prev.notes],
    }));
    setSelectedNoteId(newNote.id);
    setNewlyCreatedNoteId(newNote.id);
    if (
      activeSection === 'bin' ||
      activeSection === 'sync_backup' ||
      activeSection === 'reminders' ||
      activeSection === 'settings'
    ) {
      setActiveSection('all_notes');
    }
    setMobileShowEditor(true);
  };

  const handleUpdateNote = (id: string, patch: Partial<NoteItem>) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => {
      let nextTags = prev.tags;
      if (patch.tags) {
        const known = new Set(prev.tags.map((t) => t.name));
        const additions: TagItem[] = [];
        for (const tName of patch.tags) {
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
      return {
        ...prev,
        tags: nextTags,
        notes: prev.notes.map((n) =>
          n.id === id ? { ...n, ...patch, updatedAt: nowIso } : n
        ),
      };
    });
  };

  const handleOpenPinnedNote = (noteId: string) => {
    setActiveSection('all_notes');
    setSelectedNotebookId(null);
    setSelectedTagName(null);
    setSelectedColor(null);
    setSelectedNoteId(noteId);
    setMobileShowEditor(true);
  };

  const handleSoftDeleteNote = (id: string) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === id ? { ...n, deletedAt: nowIso, updatedAt: nowIso } : n
      ),
    }));
    if (selectedNoteId === id) {
      setSelectedNoteId(null);
      setMobileShowEditor(false);
    }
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

  const handleCreateNotebook = (name: string) => {
    const nowIso = new Date().toISOString();
    const nb: NotebookItem = {
      id: `nb_${Date.now()}`,
      name,
      description: '',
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
    setWorkspace((prev) => ({
      ...prev,
      workspaces: [...(prev.workspaces ?? []), newWs],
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
    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        (n.workspaceId || DEFAULT_WORKSPACE_ID) === fromWorkspaceId
          ? { ...n, workspaceId: toWorkspaceId, updatedAt: nowIso }
          : n
      ),
      notebooks: prev.notebooks.map((nb) =>
        (nb.workspaceId || DEFAULT_WORKSPACE_ID) === fromWorkspaceId
          ? { ...nb, workspaceId: toWorkspaceId, updatedAt: nowIso }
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
    }));
  };

  const handleConfirmDeleteWorkspace = (wsId: string) => {
    const nowIso = new Date().toISOString();
    const remaining = activeWorkspaces.filter((w) => w.id !== wsId);
    if (remaining.length === 0) return;
    const fallbackId = remaining[0].id;
    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        (n.workspaceId || DEFAULT_WORKSPACE_ID) === wsId
          ? { ...n, workspaceId: fallbackId, updatedAt: nowIso }
          : n
      ),
      notebooks: prev.notebooks.map((nb) =>
        (nb.workspaceId || DEFAULT_WORKSPACE_ID) === wsId
          ? { ...nb, workspaceId: fallbackId, updatedAt: nowIso }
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
    }));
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
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      notebooks: prev.notebooks.map((nb) =>
        nb.id === id ? { ...nb, deletedAt: nowIso, updatedAt: nowIso } : nb
      ),
    }));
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
    setWorkspace((prev) => ({
      ...prev,
      notebooks: prev.notebooks.filter((nb) => nb.id !== id),
    }));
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
      attachments: [...prev.attachments, meta],
    }));
  };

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
        themePresetId: nextIsDark ? 'midnight-blue' : 'warm-sepia',
        updatedAt: nowIso,
      },
    }));
  };

  const handleSelectThemePalette = (palette: ThemePalette) => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: palette.colorScheme,
        themePresetId: palette.id,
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

  const handleToggleReadOnlyByDefault = () => {
    const nowIso = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        readOnlyByDefault: !(prev.settings?.readOnlyByDefault !== false),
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
      notebookId: null,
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

  const binCount =
    deletedNotes.length + deletedNotebooks.length + deletedReminders.length;
  const favoritesCount = activeNotes.filter((n) => n.favorite).length;
  const pendingRemindersCount = activeReminders.filter((r) => !r.completed).length;

  const isNotesView =
    activeSection === 'all_notes' ||
    activeSection === 'favorites' ||
    activeSection === 'notebook' ||
    activeSection === 'tag' ||
    activeSection === 'color';

  return (
    <div className="h-dvh w-full overflow-hidden flex flex-col bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
      <UnifiedSyncBackupCoordinator
        workspace={workspace}
        syncRules={syncRules}
        backupRules={backupRules}
        providers={providers}
        onTriggerSyncNow={handleTriggerSyncNow}
        onRunScheduledBackups={handleRunScheduledBackups}
        onWorkspacePurged={(next) => setWorkspace(next)}
      />

      {/* Unified JivanOS Compact Top Navbar (mobile & desktop; hidden in Focus Mode) */}
      {!focusMode && (
        <header className="sticky top-0 z-40 w-full max-w-full border-b border-slate-200/80 dark:border-zinc-800/90 jl-border bg-[#f3f6fc] dark:bg-zinc-950 jl-surface-secondary transition-colors shrink-0">
          <div className="px-2.5 sm:px-4 min-h-11 sm:min-h-12 py-1 flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0 shrink-0">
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
                className="relative w-9 h-9 rounded-[12px] bg-white dark:bg-zinc-900 jl-surface border border-slate-200/80 dark:border-zinc-800/90 jl-border hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 flex items-center justify-center active:scale-95 transition shrink-0 shadow-2xs"
              >
                <Menu className="w-4.5 h-4.5 stroke-[2.2]" />
                {pendingRemindersCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 inline-flex rounded-full h-2.5 w-2.5 bg-rose-500 ring-2 ring-white dark:ring-zinc-900" />
                )}
              </button>
              {activeSection !== 'all_notes' ? (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      activeSection === 'favorites' ||
                      activeSection === 'notebook' ||
                      activeSection === 'tag' ||
                      activeSection === 'color'
                    ) {
                      setActiveSection('all_notes');
                      setSelectedNotebookId(null);
                      setSelectedTagName(null);
                      setSelectedColor(null);
                      setMobileShowEditor(false);
                    } else {
                      handleBackFromUtilitySection();
                    }
                  }}
                  title="Back"
                  aria-label="Back"
                  className="flex items-center gap-1.5 min-w-0 -ml-0.5 px-1.5 py-1 rounded-xl hover:bg-slate-200/75 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-100 active:scale-95 transition"
                >
                  <ArrowLeft className="w-4.5 h-4.5 stroke-[2.2] shrink-0" />
                  <span className="font-display text-sm sm:text-[15px] font-extrabold tracking-tight truncate select-none">
                    {activeSection === 'sync_backup'
                      ? 'Sync & Backup'
                      : activeSection === 'settings'
                        ? 'Settings'
                        : activeSection === 'bin'
                          ? 'Bin (30 days)'
                          : activeSection === 'reminders'
                            ? 'Reminders'
                            : listHeading}
                  </span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5 min-w-0">
                  <JivanlekhLogo variant="mark" className="w-5.5 h-5.5 shrink-0" />
                  <span className="font-display text-sm sm:text-[15px] font-extrabold tracking-tight text-slate-800 dark:text-zinc-100 truncate select-none">
                    {listHeading}
                  </span>
                </div>
              )}
            </div>

            {isNotesView && (
              <div
                ref={setEditorHeaderSlotEl}
                className="hidden md:flex flex-1 items-center justify-between gap-2 min-w-0 pl-2 pr-1"
              />
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveSection('sync_backup')}
                title="Sync & Backup Hub"
                className={`h-8.5 px-2.5 rounded-[11px] border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition active:scale-95 ${
                  activeSection === 'sync_backup'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-zinc-900 jl-surface border-slate-200/80 dark:border-zinc-800/90 jl-border text-emerald-700 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    runtimeStatus === 'syncing' ? 'animate-spin' : ''
                  }`}
                />
                <span>{activeSyncLabel}</span>
              </button>
              <button
                type="button"
                aria-label="Open Settings"
                title="Settings"
                onClick={() => setActiveSection('settings')}
                className={`w-8.5 h-8.5 rounded-[11px] border flex items-center justify-center shrink-0 transition active:scale-95 ${
                  activeSection === 'settings'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white dark:bg-zinc-900 jl-surface border-slate-200/80 dark:border-zinc-800/90 jl-border text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>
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
            binCount={binCount}
            notebooks={activeNotebooks}
            notebookCounts={notebookCounts}
            tags={activeTags}
            pinnedNotes={pinnedNotes}
            activeSyncLabel={activeSyncLabel}
            theme={theme}
            activePalette={activePalette}
            readOnlyByDefault={readOnlyByDefault}
            onSelectAllNotes={() => {
              setActiveSection('all_notes');
              setSelectedNotebookId(null);
              setSelectedTagName(null);
              setSelectedColor(null);
              setMobileShowEditor(false);
            }}
            onSelectFavorites={() => {
              setActiveSection('favorites');
              setSelectedNotebookId(null);
              setSelectedTagName(null);
              setSelectedColor(null);
              setMobileShowEditor(false);
            }}
            onSelectReminders={() => {
              setActiveSection('reminders');
              setMobileShowEditor(false);
            }}
            onSelectNotebook={(id) => {
              setActiveSection('notebook');
              setSelectedNotebookId(id);
              setSelectedTagName(null);
              setSelectedColor(null);
              setMobileShowEditor(false);
            }}
            onSelectTag={(tag) => {
              setActiveSection('tag');
              setSelectedTagName(tag);
              setSelectedNotebookId(null);
              setSelectedColor(null);
              setMobileShowEditor(false);
            }}
            onSelectColor={(color) => {
              setActiveSection('color');
              setSelectedColor(color);
              setSelectedNotebookId(null);
              setSelectedTagName(null);
              setMobileShowEditor(false);
            }}
            onOpenPinnedNote={handleOpenPinnedNote}
            onSelectBin={() => {
              setActiveSection('bin');
              setMobileShowEditor(false);
            }}
            onSelectSyncBackup={() => {
              setActiveSection('sync_backup');
              setMobileShowEditor(false);
            }}
            onSelectSettings={() => {
              setActiveSection('settings');
              setMobileShowEditor(false);
            }}
            onCreateNotebook={handleCreateNotebook}
            onSoftDeleteNotebook={handleSoftDeleteNotebook}
            onToggleTheme={handleToggleTheme}
            onOpenThemePicker={() => setThemePickerOpen(true)}
            onToggleReadOnlyByDefault={handleToggleReadOnlyByDefault}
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
          <SyncBackupPanel
            workspace={workspace}
            syncRules={syncRules}
            backupRules={backupRules}
            providers={providers}
            runtimeStatus={runtimeStatus}
            lastGlobalSyncAt={lastGlobalSyncAt}
            statusNote={statusNote}
            syncingProviderId={syncingProviderId}
            backingUpDestId={backingUpDestId}
            cloudMeta={subscription.meta}
            planLabel={subscription.planLabel}
            onSyncNow={() => void handleTriggerSyncNow(true)}
            onOpenSyncRules={() => setSyncRulesOpen(true)}
            onOpenBackupRules={() => setBackupRulesOpen(true)}
            onConnectProvider={(id) => void handleConnectProvider(id)}
            onSyncSingleProvider={(id) => void performProviderSync(id, true)}
            onBackupDestination={(dest) => void handleBackupDestination(dest)}
            onOpenRestore={(dest) => setRestoreDestId(dest)}
            onDisconnectProvider={(id) => void handleDisconnectProvider(id)}
            onActivateTrial={() => void subscription.activateTrial()}
            onOpenPaymentModal={() => setPaymentModalOpen(true)}
            onOpenConflictNote={(noteId) => {
              setSelectedNoteId(noteId);
              setActiveSection('all_notes');
              setMobileShowEditor(true);
            }}
            onBack={handleBackFromUtilitySection}
          />
        ) : activeSection === 'bin' ? (
          <TrashBinView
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
            onBack={handleBackFromUtilitySection}
          />
        ) : activeSection === 'reminders' ? (
          <RemindersView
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
            onBack={handleBackFromUtilitySection}
          />
        ) : activeSection === 'settings' ? (
          <SettingsView
            workspace={workspace}
            settings={workspace.settings}
            activePalette={activePalette}
            syncRules={syncRules}
            backupRules={backupRules}
            providers={providers}
            cloudMeta={subscription.meta}
            planLabel={subscription.planLabel}
            onUpdateSettings={handleUpdateSettings}
            onSelectThemePalette={handleSelectThemePalette}
            onOpenSyncBackupHub={() => setActiveSection('sync_backup')}
            onOpenSyncRules={() => setSyncRulesOpen(true)}
            onOpenBackupRules={() => setBackupRulesOpen(true)}
            onOpenPaymentModal={() => setPaymentModalOpen(true)}
            onConnectCloud={() => void handleConnectProvider('jivanlekh_cloud')}
            onDisconnectCloud={() =>
              void handleDisconnectProvider('jivanlekh_cloud')
            }
            onActivateTrial={() => void subscription.activateTrial()}
            onBackupLocalNow={() => void handleBackupDestination('local_device')}
            onImportWorkspace={handleRestoreWorkspace}
            onImportMarkdownFiles={handleImportMarkdownFiles}
            onLockAppNow={() => setAppLocked(true)}
          />
        ) : (
          <div className="flex-1 flex min-w-0 min-h-0">
            {!focusMode && (
              <div
                className={`${
                  mobileShowEditor ? 'hidden md:flex' : 'flex'
                } w-full md:w-auto h-full`}
              >
                <NoteList
                  heading={listHeading}
                  notes={visibleNotes}
                  notebooks={activeNotebooks}
                  selectedNoteId={currentNote?.id ?? null}
                  searchQuery={searchQuery}
                  sortBy={sortBy}
                  compact={compactNoteList}
                  hideNoteTitle={Boolean(workspace.settings?.hideNoteTitle)}
                  privacyMode={Boolean(workspace.settings?.privacyMode)}
                  onToggleCompact={handleToggleCompactNoteList}
                  onSortChange={setSortBy}
                  onSearchChange={setSearchQuery}
                  onSelectNote={(id) => {
                    setSelectedNoteId(id);
                    setMobileShowEditor(true);
                  }}
                  onCreateNote={handleCreateNote}
                  onSoftDeleteNote={handleSoftDeleteNote}
                  onBack={
                    activeSection !== 'all_notes'
                      ? () => {
                          setActiveSection('all_notes');
                          setSelectedNotebookId(null);
                          setSelectedTagName(null);
                          setSelectedColor(null);
                        }
                      : undefined
                  }
                />
              </div>
            )}

            <div
              className={`${
                mobileShowEditor || focusMode ? 'flex' : 'hidden md:flex'
              } flex-1 min-w-0 h-full`}
            >
              <NoteEditor
                note={currentNote}
                notebooks={activeNotebooks}
                attachments={
                  currentNote
                    ? workspace.attachments.filter(
                        (a) => a.noteId === currentNote.id && !a.deletedAt
                      )
                    : []
                }
                focusMode={focusMode}
                readOnlyByDefault={readOnlyByDefault}
                autoRelockSeconds={workspace.settings?.autoRelockSeconds ?? 5}
                newlyCreatedNoteId={newlyCreatedNoteId}
                defaultEditorMode={workspace.settings?.defaultEditorMode}
                editorFontFamily={workspace.settings?.editorFontFamily}
                editorFontSize={workspace.settings?.editorFontSize}
                editorLineHeight={workspace.settings?.editorLineHeight}
                editorTextAlign={workspace.settings?.editorTextAlign ?? 'left'}
                spellCheck={workspace.settings?.spellCheck}
                onToggleFocusMode={() => setFocusMode((f) => !f)}
                onBackMobile={() => setMobileShowEditor(false)}
                onCreateNote={handleCreateNote}
                syncLabel={activeSyncLabel}
                isSyncing={runtimeStatus === 'syncing'}
                onOpenSyncBackup={() => setActiveSection('sync_backup')}
                onUpdateNote={handleUpdateNote}
                onUpdateSettings={handleUpdateSettings}
                onSoftDeleteNote={handleSoftDeleteNote}
                onAddAttachmentMeta={handleAddAttachmentMeta}
                onRemoveAttachmentMeta={handleRemoveAttachmentMeta}
                desktopHeaderPortalEl={
                  isNotesView && !focusMode ? editorHeaderSlotEl : null
                }
              />
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {syncRulesOpen && (
        <SyncRulesModal
          open={syncRulesOpen}
          rules={syncRules}
          providers={providers}
          onClose={() => setSyncRulesOpen(false)}
          onSave={(next) => setSyncRules(next)}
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
            setBackupRules(next);
            setBackupRuntimePassword(nextPassword);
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

      {paymentModalOpen && (
        <JivanlekhPaymentModal
          open={paymentModalOpen}
          meta={subscription.meta}
          planLabel={subscription.planLabel}
          isTrialActive={subscription.isTrialActive}
          isProPaidActive={subscription.isProPaidActive}
          onClose={() => setPaymentModalOpen(false)}
          onActivateTrial={subscription.activateTrial}
          onActivateReceipt={subscription.activatePaymentReceipt}
          onUpdateOwnerGateway={subscription.updateOwnerGateway}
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

      {/* Local App Lock Screen Overlay */}
      {appLocked && workspace.settings?.appLockEnabled && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (unlockPinDraft === (workspace.settings?.appLockPin || '')) {
                setAppLocked(false);
                setUnlockPinDraft('');
                setUnlockPinError(null);
              } else {
                setUnlockPinError('Incorrect App Lock PIN.');
              }
            }}
            className="w-full max-w-xs rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center space-y-4 shadow-2xl"
          >
            <div className="relative w-12 h-12 mx-auto">
              <JivanlekhLogo variant="tile" className="w-12 h-12" />
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-slate-900 border border-slate-700 text-[#f27f29] flex items-center justify-center">
                <Lock className="w-2.5 h-2.5" />
              </span>
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">
                Jivanlekh is Locked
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
              className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              Unlock Workspace
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
