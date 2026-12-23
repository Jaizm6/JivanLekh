import 'fake-indexeddb/auto';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BackupDestinationId,
  BackupSnapshotRecord,
  JivanlekhWorkspaceData,
  NoteItem,
} from '../../types/jivanlekh';
import { SyncBackupPanel } from '../../components/SyncBackupPanel';
import {
  extractWorkspaceFromBackupSnapshot,
  inspectWorkspaceBackupFile,
  parseImportedWorkspaceBackup,
  serializeWorkspaceBackupManifest,
} from '../backupExportImport';
import {
  clearSyncKeyCache,
  createVerifiedSyncKey,
  generateSyncSalt,
  serializeWorkspaceForSync,
} from '../cryptoBackup';
import {
  capturePendingJivanlekhCloudMigrationSync,
  dismissLegacyCloudMigration,
  JIVANLEKH_CLOUD_MIGRATED_KEY,
  JIVANLEKH_CLOUD_PENDING_KEY,
  JIVANLEKH_CLOUD_SAFETY_TAKEN_KEY,
  migrateLegacyJivanlekhCloudAtStartup,
  resetLegacyCloudMigrationLaunchState,
  retryLegacyCloudMigrationOnGoogleSignIn,
  runManualLegacyCloudImport,
  shouldShowLegacyCloudImportCard,
} from '../legacyCloudMigration';
import {
  extractWorkspaceFromSnapshot,
  listBackupSnapshotsForDestination,
  listSafetySnapshots,
  migrateLegacySnapshotsToStore,
  PROVIDER_CATALOG,
} from '../providerCatalog';
import {
  IndexedDbSnapshotStore,
  setSnapshotIdbTimeoutMs,
  setSnapshotStore,
  SNAPSHOT_IDB_TIMEOUT_MS,
} from '../snapshotStore';
import {
  loadBackupRules,
  loadProviderStates,
  loadSyncRules,
} from '../storage';

function makeNote(id: string, title: string, content: string): NoteItem {
  const now = new Date('2025-06-01T09:00:00.000Z').toISOString();
  return {
    id,
    title,
    content,
    notebookId: null,
    tags: [],
    pinned: false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

function makeWorkspace(notes: NoteItem[]): JivanlekhWorkspaceData {
  return {
    schemaVersion: 2,
    notes,
    notebooks: [],
    workspaces: [],
    tags: [],
    shortcuts: [],
    attachments: [],
    reminders: [],
    settings: {
      id: 'settings_default',
      theme: 'light',
      autoPurgeDays: 30,
      updatedAt: new Date('2025-06-01T09:00:00.000Z').toISOString(),
    },
    conflicts: [],
  };
}

function deleteSnapshotDatabase(): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase('jivanlekh_snapshots_db_v1');
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

describe('Jivanlekh Cloud removal and safe startup migration', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    clearSyncKeyCache();
    resetLegacyCloudMigrationLaunchState();
    setSnapshotIdbTimeoutMs(SNAPSHOT_IDB_TIMEOUT_MS);
    setSnapshotStore(new IndexedDbSnapshotStore());
    await deleteSnapshotDatabase();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    clearSyncKeyCache();
    resetLegacyCloudMigrationLaunchState();
    setSnapshotIdbTimeoutMs(SNAPSHOT_IDB_TIMEOUT_MS);
    setSnapshotStore(new IndexedDbSnapshotStore());
  });

  it('(a) removes jivanlekh_cloud from catalog and converts old sync rules activeProvider jivanlekh_cloud to gdrive', () => {
    expect(
      PROVIDER_CATALOG.some((p) => (p.id as string) === 'jivanlekh_cloud')
    ).toBe(false);

    localStorage.setItem(
      'jivanlekh_sync_rules_v1',
      JSON.stringify({
        activeProvider: 'jivanlekh_cloud',
        autoSyncOnEdit: true,
        intervalMinutes: 15,
        network: 'wifi_only',
      })
    );

    const rules = loadSyncRules();
    expect(rules.activeProvider).toBe('gdrive');
    expect(rules.autoSyncOnEdit).toBe(true);
    expect(rules.intervalMinutes).toBe(15);
    expect(rules.network).toBe('wifi_only');

    // Unknown or retired provider IDs also normalize without throwing
    localStorage.setItem(
      'jivanlekh_sync_rules_v1',
      JSON.stringify({
        activeProvider: 'legacy_unknown_provider',
        autoSyncOnEdit: true,
        intervalMinutes: 5,
        network: 'any',
      })
    );
    expect(loadSyncRules().activeProvider).toBe('none');
  });

  it('(b) loads old provider states and backup rules containing jivanlekh_cloud without error, preserving accountLabel', () => {
    localStorage.setItem(
      'jivanlekh_providers_v1',
      JSON.stringify({
        jivanlekh_cloud: {
          id: 'jivanlekh_cloud',
          connected: true,
          accountLabel: 'asha@gmail.com',
          lastSyncedAt: '2025-06-01T10:00:00.000Z',
          lastBackupAt: '2025-06-01T08:00:00.000Z',
          lastBackupFilename: 'jivanlekh-cloud-backup.json',
          lastError: null,
        },
        gdrive: {
          id: 'gdrive',
          connected: false,
          lastSyncedAt: null,
          lastBackupAt: null,
          lastBackupFilename: null,
          lastError: null,
        },
        unknown_provider: {
          id: 'unknown_provider',
          connected: true,
        },
      })
    );

    localStorage.setItem(
      'jivanlekh_backup_rules_v1',
      JSON.stringify({
        schedule: '24h',
        dailyTime: '09:00',
        enabledDestinations: [
          'local_device',
          'jivanlekh_cloud',
          'gdrive',
          'mystery_drive',
        ],
        localFolderPath: '~/Jivanlekh/Backups',
        encryptionEnabled: false,
      })
    );

    const providers = loadProviderStates();
    expect(
      (providers as Record<string, unknown>)['jivanlekh_cloud']
    ).toBeUndefined();
    expect(
      (providers as Record<string, unknown>)['unknown_provider']
    ).toBeUndefined();
    expect(providers.gdrive.connected).toBe(true);
    expect(providers.gdrive.accountLabel).toBe('asha@gmail.com');
    expect(providers.gdrive.lastSyncedAt).toBe('2025-06-01T10:00:00.000Z');

    const backupRules = loadBackupRules();
    expect(backupRules.enabledDestinations).toEqual(['local_device', 'gdrive']);
  });

  it('(c) imports old exports and legacy snapshots containing jivanlekh_cloud cleanly', async () => {
    const ws = makeWorkspace([
      makeNote('note_export_1', 'Old Cloud Note', 'Exported from cloud era'),
    ]);

    const { manifest } = serializeWorkspaceBackupManifest(ws, 'gdrive');
    const legacyExport = {
      ...manifest,
      destinationId: 'jivanlekh_cloud',
    };
    const rawExportJson = JSON.stringify(legacyExport);

    const preview = await inspectWorkspaceBackupFile(
      rawExportJson,
      'legacy-cloud-export.json'
    );
    expect(preview.counts.notes).toBe(1);
    const parsedWs = await parseImportedWorkspaceBackup(rawExportJson);
    expect(parsedWs.notes[0].title).toBe('Old Cloud Note');

    // Also verify legacy snapshot record list in localStorage loads under gdrive & extracts
    const legacySnapshotRecord: BackupSnapshotRecord = {
      id: 'snap_legacy_cloud_1',
      destinationId: 'jivanlekh_cloud' as BackupDestinationId,
      filename: 'Jivanlekh-backup-old.json',
      createdAt: '2025-06-01T08:30:00.000Z',
      sizeBytes: rawExportJson.length,
      encrypted: false,
      contentHash: 'hash_legacy_cloud_1',
      itemCount: 1,
      payloadJson: rawExportJson,
    };

    const directExtracted = await extractWorkspaceFromBackupSnapshot(
      legacySnapshotRecord
    );
    expect(directExtracted.notes[0].content).toBe('Exported from cloud era');

    localStorage.setItem(
      'jivanlekh_snapshots_v1_jivanlekh_cloud',
      JSON.stringify([legacySnapshotRecord])
    );
    await migrateLegacySnapshotsToStore();

    const gdriveSnapshots = listBackupSnapshotsForDestination('gdrive');
    expect(gdriveSnapshots.some((s) => s.id === 'snap_legacy_cloud_1')).toBe(
      true
    );
    const extractedFromIdb = await extractWorkspaceFromSnapshot(
      gdriveSnapshots.find((s) => s.id === 'snap_legacy_cloud_1')!
    );
    expect(extractedFromIdb.notes[0].title).toBe('Old Cloud Note');
  });

  it('(d) migration pulls jivanlekh-cloud-sync.json, keeps safety snapshot, merges, and NEVER calls delete or write on remote', async () => {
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
          accountLabel: 'clouduser@gmail.com',
          lastSyncedAt: '2025-06-01T09:00:00.000Z',
          lastBackupAt: null,
          lastBackupFilename: null,
          lastError: null,
        },
      })
    );

    const localWorkspace = makeWorkspace([
      makeNote('local_note_1', 'Local Note', 'Written on this device'),
    ]);
    const remoteWorkspace = makeWorkspace([
      makeNote('remote_note_1', 'Remote Cloud Note', 'Stored in jivanlekh-cloud-sync'),
    ]);
    const remotePayload = await serializeWorkspaceForSync(remoteWorkspace);

    const fetchCalls: Array<{ url: string; method: string }> = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        fetchCalls.push({ url, method });

        if (
          url.includes('spaces=appDataFolder') &&
          url.includes('jivanlekh-cloud-sync.json')
        ) {
          return new Response(
            JSON.stringify({
              files: [{ id: 'file_legacy_cloud_1', name: 'jivanlekh-cloud-sync.json' }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.includes('/files/file_legacy_cloud_1?alt=media')) {
          return new Response(remotePayload.serialized, {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response('Not Found', { status: 404 });
      }
    );
    vi.stubGlobal('fetch', fetchMock);

    let appliedWorkspace: JivanlekhWorkspaceData | null = null;
    capturePendingJivanlekhCloudMigrationSync();
    expect(localStorage.getItem(JIVANLEKH_CLOUD_PENDING_KEY)).toBeTruthy();

    const result = await migrateLegacyJivanlekhCloudAtStartup({
      getCurrentWorkspace: () => localWorkspace,
      applyMergedWorkspace: (merged) => {
        appliedWorkspace = merged;
      },
      getAccessToken: () => 'fake-google-token',
    });

    expect(result.status).toBe('merged');
    expect(appliedWorkspace).not.toBeNull();
    const noteIds = appliedWorkspace!.notes.map((n) => n.id);
    expect(noteIds).toContain('local_note_1');
    expect(noteIds).toContain('remote_note_1');

    // One-time safety snapshot of local workspace was preserved before merging
    expect(localStorage.getItem(JIVANLEKH_CLOUD_SAFETY_TAKEN_KEY)).toBe('true');
    const safetySnapshots = listSafetySnapshots();
    expect(safetySnapshots.length).toBeGreaterThanOrEqual(1);

    // Migration flag set strictly after success
    expect(localStorage.getItem(JIVANLEKH_CLOUD_MIGRATED_KEY)).toBe('true');
    expect(localStorage.getItem(JIVANLEKH_CLOUD_PENDING_KEY)).toBeNull();

    // Connection converted to Google Drive preserving accountLabel
    const updatedProviders = loadProviderStates();
    expect(updatedProviders.gdrive.connected).toBe(true);
    expect(updatedProviders.gdrive.accountLabel).toBe('clouduser@gmail.com');

    // Must ONLY perform GET requests and NEVER DELETE / PUT / PATCH / POST on remote file
    expect(fetchCalls.length).toBe(2);
    for (const call of fetchCalls) {
      expect(call.method).toBe('GET');
      expect(call.method).not.toBe('DELETE');
      expect(call.method).not.toBe('PUT');
      expect(call.method).not.toBe('PATCH');
      expect(call.method).not.toBe('POST');
    }
  });

  it('(e) does NOT set migration flag when pull fails and leaves remote & local data untouched', async () => {
    localStorage.setItem(
      'jivanlekh_sync_rules_v1',
      JSON.stringify({
        activeProvider: 'jivanlekh_cloud',
        autoSyncOnEdit: false,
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
          accountLabel: 'retry@gmail.com',
          lastSyncedAt: null,
          lastBackupAt: null,
          lastBackupFilename: null,
          lastError: null,
        },
      })
    );

    const localWorkspace = makeWorkspace([
      makeNote('local_only_1', 'Stay Safe', 'Should remain unchanged'),
    ]);

    const fetchMethods: string[] = [];
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        fetchMethods.push((init?.method ?? 'GET').toUpperCase());
        return new Response(
          JSON.stringify({ error: { message: 'Temporary Drive outage' } }),
          { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
      }
    );
    vi.stubGlobal('fetch', fetchMock);

    let applied = false;
    capturePendingJivanlekhCloudMigrationSync();
    const res = await migrateLegacyJivanlekhCloudAtStartup({
      getCurrentWorkspace: () => localWorkspace,
      applyMergedWorkspace: () => {
        applied = true;
      },
      getAccessToken: () => 'fake-google-token',
    });

    expect(res.status).toBe('pull_failed');
    expect(applied).toBe(false);
    expect(localStorage.getItem(JIVANLEKH_CLOUD_MIGRATED_KEY)).toBeNull();
    expect(localStorage.getItem(JIVANLEKH_CLOUD_PENDING_KEY)).toBeTruthy();
    expect(fetchMethods.every((m) => m === 'GET')).toBe(true);
  });

  it('leaves encrypted/unreadable remote file untouched with a one-line notice and keeps migration flag unset', async () => {
    localStorage.setItem(
      'jivanlekh_sync_rules_v1',
      JSON.stringify({
        activeProvider: 'jivanlekh_cloud',
        autoSyncOnEdit: false,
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
          accountLabel: 'enc@gmail.com',
          lastSyncedAt: null,
          lastBackupAt: null,
          lastBackupFilename: null,
          lastError: null,
        },
      })
    );

    const remoteWorkspace = makeWorkspace([
      makeNote('enc_1', 'Secret Cloud Note', 'Encrypted under old passphrase'),
    ]);
    const salt = generateSyncSalt();
    const { syncKeyCheck } = await createVerifiedSyncKey(
      'different-passphrase-1234',
      salt
    );
    const encryptedResult = await serializeWorkspaceForSync(remoteWorkspace, {
      syncPassphrase: 'different-passphrase-1234',
      syncSalt: salt,
      syncKeyCheck,
      encryptionEnabled: true,
    });
    // Clear in-memory key cache so migration encounters an unknown key
    clearSyncKeyCache();

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('spaces=appDataFolder')) {
        return new Response(
          JSON.stringify({
            files: [{ id: 'file_enc_1', name: 'jivanlekh-cloud-sync.json' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(encryptedResult.serialized, {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    let applied = false;
    capturePendingJivanlekhCloudMigrationSync();
    const res = await migrateLegacyJivanlekhCloudAtStartup({
      getCurrentWorkspace: () => makeWorkspace([]),
      applyMergedWorkspace: () => {
        applied = true;
      },
      getAccessToken: () => 'fake-google-token',
    });

    expect(res.status).toBe('unreadable_remote');
    expect(res.notice).toContain('unreadable');
    expect(applied).toBe(false);
    expect(localStorage.getItem(JIVANLEKH_CLOUD_MIGRATED_KEY)).toBeNull();
  });
});

function setControlledInputValue(input: HTMLInputElement, value: string): void {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value'
  )?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function makeEncryptedRemotePayload(
  notes: NoteItem[],
  passphrase: string
): Promise<string> {
  const remoteWorkspace = makeWorkspace(notes);
  const salt = generateSyncSalt();
  const { syncKeyCheck } = await createVerifiedSyncKey(passphrase, salt);
  const result = await serializeWorkspaceForSync(remoteWorkspace, {
    syncPassphrase: passphrase,
    syncSalt: salt,
    syncKeyCheck,
    encryptionEnabled: true,
  });
  clearSyncKeyCache();
  return result.serialized;
}

describe('Step 6b: previous Jivanlekh Cloud manual import, terminal states, and sign-in retry', () => {
  let mountedContainer: HTMLDivElement | null = null;
  let mountedRoot: Root | null = null;

  beforeEach(async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    sessionStorage.clear();
    clearSyncKeyCache();
    resetLegacyCloudMigrationLaunchState();
    setSnapshotIdbTimeoutMs(SNAPSHOT_IDB_TIMEOUT_MS);
    setSnapshotStore(new IndexedDbSnapshotStore());
    await deleteSnapshotDatabase();
  });

  afterEach(async () => {
    if (mountedRoot) {
      await act(async () => {
        mountedRoot!.unmount();
      });
      mountedRoot = null;
    }
    if (mountedContainer) {
      mountedContainer.remove();
      mountedContainer = null;
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    clearSyncKeyCache();
    resetLegacyCloudMigrationLaunchState();
    setSnapshotIdbTimeoutMs(SNAPSHOT_IDB_TIMEOUT_MS);
    setSnapshotStore(new IndexedDbSnapshotStore());
  });

  function seedConnectedLegacyCloud(): void {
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
          lastBackupFilename: null,
          lastError: null,
        },
      })
    );
  }

  function installGetRecordingFetch(remoteBody: string | null, status = 200) {
    const calls: Array<{ url: string; method: string }> = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        calls.push({ url, method });

        if (status >= 400) {
          return new Response(
            JSON.stringify({ error: { message: 'Temporary Drive error' } }),
            { status, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (url.includes('spaces=appDataFolder')) {
          return new Response(
            JSON.stringify({
              files: remoteBody
                ? [{ id: 'file_legacy_cloud_1', name: 'jivanlekh-cloud-sync.json' }]
                : [],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (url.includes('/files/file_legacy_cloud_1?alt=media')) {
          return new Response(remoteBody ?? '', {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        return new Response('Not Found', { status: 404 });
      }
    );
    vi.stubGlobal('fetch', fetchMock);
    return { fetchMock, calls };
  }

  function renderPanel(
    workspace: JivanlekhWorkspaceData,
    onImport: (
      passphrase?: string
    ) => ReturnType<typeof runManualLegacyCloudImport>,
    onDismiss = dismissLegacyCloudMigration
  ): HTMLDivElement {
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    mountedRoot = createRoot(mountedContainer);

    act(() => {
      mountedRoot!.render(
        React.createElement(SyncBackupPanel, {
          workspace,
          syncRules: loadSyncRules(),
          backupRules: loadBackupRules(),
          providers: loadProviderStates(),
          runtimeStatus: 'idle',
          lastGlobalSyncAt: null,
          statusNote: null,
          syncingProviderId: null,
          backingUpDestId: null,
          onSyncNow: vi.fn(),
          onOpenSyncRules: vi.fn(),
          onOpenBackupRules: vi.fn(),
          onConnectProvider: vi.fn(),
          onSyncSingleProvider: vi.fn(),
          onBackupDestination: vi.fn(),
          onOpenRestore: vi.fn(),
          onDisconnectProvider: vi.fn(),
          onImportLegacyCloudSync: onImport,
          onDismissLegacyCloudSync: onDismiss,
        })
      );
    });

    return mountedContainer;
  }

  it('(a) encrypted old file + no passphrase at startup returns unreadable_remote and makes NO fetch on the next simulated launch', async () => {
    seedConnectedLegacyCloud();
    const encryptedPayload = await makeEncryptedRemotePayload(
      [makeNote('enc_note_1', 'Encrypted', 'Hidden')],
      'secret-sync-pass-123'
    );
    const { fetchMock, calls } = installGetRecordingFetch(encryptedPayload);

    capturePendingJivanlekhCloudMigrationSync();

    const firstLaunch = await migrateLegacyJivanlekhCloudAtStartup({
      getCurrentWorkspace: () => makeWorkspace([]),
      applyMergedWorkspace: vi.fn(),
      getAccessToken: () => 'token-launch-1',
    });

    expect(firstLaunch.status).toBe('unreadable_remote');
    expect(firstLaunch.notice).toContain('unreadable');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(JIVANLEKH_CLOUD_MIGRATED_KEY)).toBeNull();
    expect(shouldShowLegacyCloudImportCard()).toBe(true);

    // Simulate next app launch with fresh in-memory launch guards
    resetLegacyCloudMigrationLaunchState();
    fetchMock.mockClear();

    const secondLaunch = await migrateLegacyJivanlekhCloudAtStartup({
      getCurrentWorkspace: () => makeWorkspace([]),
      applyMergedWorkspace: vi.fn(),
      getAccessToken: () => 'token-launch-2',
    });

    expect(secondLaunch.status).toBe('unreadable_remote');
    expect(secondLaunch.notice).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('(b) manual import prompts for password only when encrypted, merges with correct passphrase, never stores passphrase, and sets flag', async () => {
    seedConnectedLegacyCloud();
    const encryptedPayload = await makeEncryptedRemotePayload(
      [makeNote('cloud_ok_1', 'Recovered Cloud Note', 'Merged via passphrase')],
      'my-strong-pass-999'
    );
    const { calls } = installGetRecordingFetch(encryptedPayload);
    capturePendingJivanlekhCloudMigrationSync();

    let workspaceState = makeWorkspace([
      makeNote('local_stay_1', 'Local Note', 'Keep me'),
    ]);
    let lastImportPromise: Promise<unknown> | null = null;

    const container = renderPanel(workspaceState, (pass) => {
      const p = runManualLegacyCloudImport({
        getCurrentWorkspace: () => workspaceState,
        applyMergedWorkspace: (merged) => {
          workspaceState = merged;
        },
        syncPassphrase: pass,
        getAccessToken: () => 'interactive-token',
      });
      lastImportPromise = p;
      return p;
    });

    const card = container.querySelector('[data-testid="legacy-cloud-import-card"]');
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain(
      'Import notes from your previous JivanLekh Cloud sync'
    );
    // Password field is not shown until encrypted file is detected
    expect(card!.querySelector('input[type="password"]')).toBeNull();

    const importBtn = Array.from(card!.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Import'
    )!;
    await act(async () => {
      importBtn.click();
      await lastImportPromise;
    });

    // Now password input is requested
    const passInput = card!.querySelector(
      'input[type="password"]'
    ) as HTMLInputElement | null;
    expect(passInput).not.toBeNull();

    await act(async () => {
      setControlledInputValue(passInput!, 'my-strong-pass-999');
    });

    const submitBtn = card!.querySelector(
      'button[type="submit"]'
    ) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    await act(async () => {
      submitBtn.click();
      await lastImportPromise;
    });

    expect(workspaceState.notes.map((n) => n.id)).toEqual(
      expect.arrayContaining(['local_stay_1', 'cloud_ok_1'])
    );
    expect(localStorage.getItem(JIVANLEKH_CLOUD_MIGRATED_KEY)).toBe('true');
    expect(localStorage.getItem(JIVANLEKH_CLOUD_PENDING_KEY)).toBeNull();
    // Passphrase must never be persisted to browser storage
    expect(JSON.stringify(localStorage)).not.toContain('my-strong-pass-999');
    expect(JSON.stringify(sessionStorage)).not.toContain('my-strong-pass-999');
    // Card disappears after successful import
    expect(
      container.querySelector('[data-testid="legacy-cloud-import-card"]')
    ).toBeNull();
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('(c) manual import with wrong passphrase shows error, leaves flag unset, and leaves local data unchanged', async () => {
    seedConnectedLegacyCloud();
    const encryptedPayload = await makeEncryptedRemotePayload(
      [makeNote('cloud_secret_1', 'Secret', 'Passphrase locked')],
      'correct-pass-1234'
    );
    const { calls } = installGetRecordingFetch(encryptedPayload);
    capturePendingJivanlekhCloudMigrationSync();

    const originalNote = makeNote('local_intact_1', 'Local Only', 'Original');
    const localWorkspace = makeWorkspace([originalNote]);
    const applySpy = vi.fn();
    let lastImportPromise: Promise<unknown> | null = null;

    const container = renderPanel(localWorkspace, (pass) => {
      const p = runManualLegacyCloudImport({
        getCurrentWorkspace: () => localWorkspace,
        applyMergedWorkspace: applySpy,
        syncPassphrase: pass,
        getAccessToken: () => 'interactive-token',
      });
      lastImportPromise = p;
      return p;
    });

    const card = container.querySelector('[data-testid="legacy-cloud-import-card"]')!;
    const initialImportBtn = Array.from(card.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Import'
    )!;
    await act(async () => {
      initialImportBtn.click();
      await lastImportPromise;
    });

    const passInput = card.querySelector(
      'input[type="password"]'
    ) as HTMLInputElement;
    await act(async () => {
      setControlledInputValue(passInput, 'wrong-passphrase-000');
    });

    const submitBtn = card.querySelector(
      'button[type="submit"]'
    ) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    await act(async () => {
      submitBtn.click();
      await lastImportPromise;
    });

    expect(card.textContent).toContain("Couldn't read the old file");
    const buttonLabels = Array.from(card.querySelectorAll('button')).map((b) =>
      b.textContent?.trim()
    );
    expect(buttonLabels).toContain('Try another passphrase');
    expect(buttonLabels).toContain('Dismiss');
    expect(applySpy).not.toHaveBeenCalled();
    expect(localWorkspace.notes).toHaveLength(1);
    expect(localWorkspace.notes[0].id).toBe('local_intact_1');
    expect(localStorage.getItem(JIVANLEKH_CLOUD_MIGRATED_KEY)).toBeNull();
    expect(localStorage.getItem(JIVANLEKH_CLOUD_PENDING_KEY)).toBeTruthy();
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('(d) dismiss sets terminal state to dismissed, removes pending key, disappears card, and stops startup fetches', async () => {
    seedConnectedLegacyCloud();
    const { fetchMock, calls } = installGetRecordingFetch(null);
    capturePendingJivanlekhCloudMigrationSync();

    const container = renderPanel(makeWorkspace([]), (pass) =>
      runManualLegacyCloudImport({
        getCurrentWorkspace: () => makeWorkspace([]),
        applyMergedWorkspace: vi.fn(),
        syncPassphrase: pass,
        getAccessToken: () => 'interactive-token',
      })
    );

    const card = container.querySelector('[data-testid="legacy-cloud-import-card"]');
    expect(card).not.toBeNull();
    const dismissBtn = Array.from(card!.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Dismiss'
    )!;

    await act(async () => {
      dismissBtn.click();
    });

    expect(localStorage.getItem(JIVANLEKH_CLOUD_MIGRATED_KEY)).toBe('dismissed');
    expect(localStorage.getItem(JIVANLEKH_CLOUD_PENDING_KEY)).toBeNull();
    expect(shouldShowLegacyCloudImportCard()).toBe(false);
    expect(
      container.querySelector('[data-testid="legacy-cloud-import-card"]')
    ).toBeNull();

    // Next launch after dismissal never fetches or shows repeated notice
    resetLegacyCloudMigrationLaunchState();
    const nextLaunch = await migrateLegacyJivanlekhCloudAtStartup({
      getCurrentWorkspace: () => makeWorkspace([]),
      applyMergedWorkspace: vi.fn(),
      getAccessToken: () => 'token-after-dismiss',
    });
    expect(nextLaunch.status).toBe('dismissed');
    expect(nextLaunch.notice).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it('(e) sign-in event triggers exactly one retry per launch and uses only GET requests', async () => {
    seedConnectedLegacyCloud();
    capturePendingJivanlekhCloudMigrationSync();

    // Case 1: Startup had no token (pull_failed), then sign-in fails with 500 -> second sign-in in same launch does NOT retry
    const { fetchMock, calls } = installGetRecordingFetch(null, 500);
    const startupRes = await migrateLegacyJivanlekhCloudAtStartup({
      getCurrentWorkspace: () => makeWorkspace([]),
      applyMergedWorkspace: vi.fn(),
      getAccessToken: () => null,
    });
    expect(startupRes.status).toBe('pull_failed');
    expect(fetchMock).not.toHaveBeenCalled();

    const firstSignInRes = await retryLegacyCloudMigrationOnGoogleSignIn({
      getCurrentWorkspace: () => makeWorkspace([]),
      applyMergedWorkspace: vi.fn(),
      getAccessToken: () => 'fresh-signin-token',
    });
    expect(firstSignInRes.status).toBe('pull_failed');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const secondSignInRes = await retryLegacyCloudMigrationOnGoogleSignIn({
      getCurrentWorkspace: () => makeWorkspace([]),
      applyMergedWorkspace: vi.fn(),
      getAccessToken: () => 'second-signin-token',
    });
    expect(secondSignInRes.status).toBe('pull_failed');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(calls.every((c) => c.method === 'GET')).toBe(true);

    // Case 2: On next launch, when sign-in succeeds, single retry merges and sets terminal flag
    resetLegacyCloudMigrationLaunchState();
    const remoteWs = makeWorkspace([
      makeNote('signin_note_1', 'Synced on Sign-In', 'Hello after sign-in'),
    ]);
    const serialized = await serializeWorkspaceForSync(remoteWs);
    const { fetchMock: okFetch, calls: okCalls } = installGetRecordingFetch(
      serialized.serialized,
      200
    );

    let mergedWs: JivanlekhWorkspaceData | null = null;
    const retryOk = await retryLegacyCloudMigrationOnGoogleSignIn({
      getCurrentWorkspace: () => makeWorkspace([makeNote('loc_1', 'Local', 'L')]),
      applyMergedWorkspace: (m) => {
        mergedWs = m;
      },
      getAccessToken: () => 'fresh-signin-token',
    });

    expect(retryOk.status).toBe('merged');
    expect(okFetch).toHaveBeenCalledTimes(2);
    expect(mergedWs!.notes.map((n) => n.id)).toContain('signin_note_1');
    expect(localStorage.getItem(JIVANLEKH_CLOUD_MIGRATED_KEY)).toBe('true');
    expect(okCalls.every((c) => c.method === 'GET')).toBe(true);
  });
});

