import type {
  BackupRulesConfig,
  ConcreteProviderId,
  JivanlekhWorkspaceData,
  ProviderConnectionState,
  SyncRulesConfig,
} from '../types/jivanlekh';
import {
  SyncDecryptError,
  SyncRemoteDamagedError,
  type SyncDeserializeResult,
} from './cryptoBackup';
import {
  connectGoogleAccount,
  ensureGoogleAccessToken,
  getGoogleAccessToken,
  type GoogleAccountSession,
} from './googleAuth';
import { createPreImportSafetySnapshot } from './providerCatalog';
import { pullLegacyJivanlekhCloudSync } from './providers';
import {
  inspectLegacyJivanlekhCloudInStorage,
  loadBackupRules,
  loadProviderStates,
  loadSyncRules,
  saveBackupRules,
  saveProviderStates,
  saveSyncRules,
} from './storage';
import { writeLocalStorageVerified } from './storageErrors';
import { mergeJivanlekhData } from './syncMerge';

export const JIVANLEKH_CLOUD_MIGRATED_KEY = 'jivanlekh_cloud_sync_migrated_v1';
export const JIVANLEKH_CLOUD_PENDING_KEY = 'jivanlekh_cloud_sync_pending_v1';
export const JIVANLEKH_CLOUD_SAFETY_TAKEN_KEY =
  'jivanlekh_cloud_safety_snapshot_v1';

export type LegacyCloudMigratedFlagValue = 'true' | 'dismissed';

export interface PendingCloudMigrationRecord {
  wasConnected: boolean;
  accountLabel?: string;
  lastAttemptOutcome?: 'unreadable_remote' | 'pull_failed';
  fileEncrypted?: boolean;
}

let startupAutoAttemptedThisLaunch = false;
let signInRetryAttemptedThisLaunch = false;
let inFlightMigrationPromise: Promise<LegacyCloudMigrationResult> | null = null;

/**
 * Resets per-launch in-memory retry guards (used by unit tests simulating a fresh launch).
 */
export function resetLegacyCloudMigrationLaunchState(): void {
  startupAutoAttemptedThisLaunch = false;
  signInRetryAttemptedThisLaunch = false;
  inFlightMigrationPromise = null;
}

function readPendingRecord(): PendingCloudMigrationRecord | null {
  try {
    const raw = localStorage.getItem(JIVANLEKH_CLOUD_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingCloudMigrationRecord>;
    if (!parsed || typeof parsed !== 'object') return null;
    const lastAttemptOutcome =
      parsed.lastAttemptOutcome === 'unreadable_remote' ||
      parsed.lastAttemptOutcome === 'pull_failed'
        ? parsed.lastAttemptOutcome
        : undefined;
    return {
      wasConnected: Boolean(parsed.wasConnected),
      accountLabel:
        typeof parsed.accountLabel === 'string' && parsed.accountLabel.trim()
          ? parsed.accountLabel.trim()
          : undefined,
      ...(lastAttemptOutcome ? { lastAttemptOutcome } : {}),
      ...(parsed.fileEncrypted ? { fileEncrypted: true } : {}),
    };
  } catch {
    return null;
  }
}

function writePendingRecord(record: PendingCloudMigrationRecord): void {
  writeLocalStorageVerified(
    JIVANLEKH_CLOUD_PENDING_KEY,
    JSON.stringify(record)
  );
}

export function getLegacyCloudMigratedFlag(): LegacyCloudMigratedFlagValue | null {
  try {
    const raw = localStorage.getItem(JIVANLEKH_CLOUD_MIGRATED_KEY);
    if (raw === 'true' || raw === 'dismissed') return raw;
    return null;
  } catch {
    return null;
  }
}

export function isLegacyJivanlekhCloudMigrated(): boolean {
  return getLegacyCloudMigratedFlag() !== null;
}

export function hasPendingLegacyCloudMigration(): boolean {
  return readPendingRecord() !== null;
}

export function shouldShowLegacyCloudImportCard(): boolean {
  return !isLegacyJivanlekhCloudMigrated() && hasPendingLegacyCloudMigration();
}

export function getPendingLegacyCloudMigrationInfo(): PendingCloudMigrationRecord | null {
  if (isLegacyJivanlekhCloudMigrated()) return null;
  return readPendingRecord();
}

/**
 * Inspects localStorage synchronously before App mount effects overwrite
 * converted rules/provider states, and records any pending Jivanlekh Cloud
 * migration state so pull+merge can complete asynchronously or retry if needed.
 */
export function capturePendingJivanlekhCloudMigrationSync(): PendingCloudMigrationRecord | null {
  if (isLegacyJivanlekhCloudMigrated()) {
    return null;
  }
  const existingPending = readPendingRecord();
  const inspected = inspectLegacyJivanlekhCloudInStorage();
  if (!inspected.hasAnyReference && !existingPending) {
    return null;
  }

  const combined: PendingCloudMigrationRecord = {
    wasConnected:
      inspected.wasConnected || Boolean(existingPending?.wasConnected),
    accountLabel: inspected.accountLabel || existingPending?.accountLabel,
    ...(existingPending?.lastAttemptOutcome
      ? { lastAttemptOutcome: existingPending.lastAttemptOutcome }
      : {}),
    ...(existingPending?.fileEncrypted ? { fileEncrypted: true } : {}),
  };
  writePendingRecord(combined);
  return combined;
}

export type LegacyCloudMigrationStatus =
  | 'already_migrated'
  | 'dismissed'
  | 'not_needed'
  | 'migrated_config_only'
  | 'no_remote_file'
  | 'merged'
  | 'needs_passphrase'
  | 'unreadable_remote'
  | 'pull_failed';

export interface LegacyCloudMigrationResult {
  status: LegacyCloudMigrationStatus;
  notice?: string;
}

export interface LegacyCloudMigrationOptions {
  getCurrentWorkspace: () => JivanlekhWorkspaceData;
  applyMergedWorkspace: (merged: JivanlekhWorkspaceData) => void;
  syncPassphrase?: string;
  getAccessToken?: (
    accountLabel?: string,
    interactive?: boolean
  ) => Promise<string | null> | string | null;
  onGoogleConnected?: (session: GoogleAccountSession) => void;
  pullLegacyRemote?: (
    token: string | null,
    syncPassphrase?: string,
    pullOptions?: {
      ignoreCachedKey?: boolean;
      preserveCacheOnError?: boolean;
    }
  ) => Promise<SyncDeserializeResult | null>;
  createSafetySnapshot?: typeof createPreImportSafetySnapshot;
  mergeWorkspaces?: typeof mergeJivanlekhData;
  onSyncRulesUpdated?: (rules: SyncRulesConfig) => void;
  onBackupRulesUpdated?: (rules: BackupRulesConfig) => void;
  onProvidersUpdated?: (
    providers: Record<ConcreteProviderId, ProviderConnectionState>
  ) => void;
}

function setTerminalMigratedFlag(value: LegacyCloudMigratedFlagValue): void {
  writeLocalStorageVerified(JIVANLEKH_CLOUD_MIGRATED_KEY, value);
  try {
    localStorage.removeItem(JIVANLEKH_CLOUD_PENDING_KEY);
  } catch {
    // Ignore storage cleanup error
  }
}

export function dismissLegacyCloudMigration(): void {
  setTerminalMigratedFlag('dismissed');
}

type MigrationTriggerMode = 'startup' | 'signin' | 'manual';

async function executeLegacyCloudMigration(
  mode: MigrationTriggerMode,
  options: LegacyCloudMigrationOptions
): Promise<LegacyCloudMigrationResult> {
  const existingFlag = getLegacyCloudMigratedFlag();
  if (existingFlag === 'dismissed') {
    return { status: 'dismissed' };
  }
  if (existingFlag === 'true') {
    return { status: 'already_migrated' };
  }

  const pending = capturePendingJivanlekhCloudMigrationSync();
  if (!pending) {
    return { status: 'not_needed' };
  }

  // Never auto-retry an unreadable file on startup or sign-in, and emit no repeated notice
  if (mode !== 'manual' && pending.lastAttemptOutcome === 'unreadable_remote') {
    return { status: 'unreadable_remote' };
  }

  if (mode === 'startup') {
    if (startupAutoAttemptedThisLaunch) {
      return { status: pending.lastAttemptOutcome ?? 'pull_failed' };
    }
    startupAutoAttemptedThisLaunch = true;
  } else if (mode === 'signin') {
    if (signInRetryAttemptedThisLaunch) {
      return { status: pending.lastAttemptOutcome ?? 'pull_failed' };
    }
    signInRetryAttemptedThisLaunch = true;
  }

  // Persist converted rules & provider connection (jivanlekh_cloud -> gdrive keeping accountLabel)
  const normalizedSyncRules = loadSyncRules();
  const normalizedBackupRules = loadBackupRules();
  const normalizedProviders = loadProviderStates();
  saveSyncRules(normalizedSyncRules);
  saveBackupRules(normalizedBackupRules);
  saveProviderStates(normalizedProviders);
  options.onSyncRulesUpdated?.(normalizedSyncRules);
  options.onBackupRulesUpdated?.(normalizedBackupRules);
  options.onProvidersUpdated?.(normalizedProviders);

  if (mode !== 'manual' && !pending.wasConnected) {
    setTerminalMigratedFlag('true');
    return { status: 'migrated_config_only' };
  }

  const accountHint =
    pending.accountLabel || normalizedProviders.gdrive?.accountLabel;
  let token: string | null = null;
  try {
    if (options.getAccessToken) {
      token = await options.getAccessToken(accountHint, mode === 'manual');
    } else if (mode === 'manual') {
      token = getGoogleAccessToken();
      if (!token) {
        // Prevent reactive sign-in watcher from issuing a duplicate automatic pull
        signInRetryAttemptedThisLaunch = true;
        const session = await connectGoogleAccount(accountHint);
        token = session.accessToken;
        if (token) {
          options.onGoogleConnected?.(session);
        }
      }
    } else {
      token = await ensureGoogleAccessToken(false, accountHint);
    }
  } catch (err) {
    writePendingRecord({
      ...pending,
      lastAttemptOutcome: 'pull_failed',
    });
    return {
      status: 'pull_failed',
      notice:
        mode === 'manual' && err instanceof Error && err.message
          ? err.message
          : 'Connect Google Drive in Sync & Backup to import your previous JivanLekh Cloud sync.',
    };
  }

  if (!token) {
    writePendingRecord({
      ...pending,
      lastAttemptOutcome: 'pull_failed',
    });
    return {
      status: 'pull_failed',
      notice:
        mode === 'startup'
          ? 'Connect Google Drive in Sync & Backup to import your previous JivanLekh Cloud sync.'
          : mode === 'manual'
            ? 'Google Drive sign-in is required to import your previous JivanLekh Cloud sync.'
            : undefined,
    };
  }

  const cleanPass = (options.syncPassphrase || '').trim();
  const pullFn = options.pullLegacyRemote ?? pullLegacyJivanlekhCloudSync;
  let pulled: SyncDeserializeResult | null;
  try {
    pulled = await pullFn(token, cleanPass || undefined, {
      ignoreCachedKey: mode === 'manual' && cleanPass.length > 0,
      preserveCacheOnError: true,
    });
  } catch (err) {
    if (err instanceof SyncDecryptError) {
      if (mode === 'manual' && !cleanPass) {
        writePendingRecord({
          ...pending,
          fileEncrypted: true,
        });
        return { status: 'needs_passphrase' };
      }
      writePendingRecord({
        ...pending,
        fileEncrypted: true,
        lastAttemptOutcome: 'unreadable_remote',
      });
      return {
        status: 'unreadable_remote',
        notice:
          mode === 'manual'
            ? "Couldn't read the old file"
            : 'Previous JivanLekh Cloud sync file is unreadable or encrypted with an unknown key and was left untouched.',
      };
    }

    if (err instanceof SyncRemoteDamagedError) {
      writePendingRecord({
        ...pending,
        lastAttemptOutcome: 'unreadable_remote',
      });
      return {
        status: 'unreadable_remote',
        notice:
          mode === 'manual'
            ? "Couldn't read the old file"
            : 'Previous JivanLekh Cloud sync file is unreadable or encrypted with an unknown key and was left untouched.',
      };
    }

    writePendingRecord({
      ...pending,
      lastAttemptOutcome: 'pull_failed',
    });
    return {
      status: 'pull_failed',
      notice:
        mode === 'manual' && err instanceof Error && err.message
          ? err.message
          : 'Could not pull your previous JivanLekh Cloud sync file; it was left untouched.',
    };
  }

  if (pulled === null) {
    setTerminalMigratedFlag('true');
    return { status: 'no_remote_file' };
  }

  const currentLocal = options.getCurrentWorkspace();

  // Keep a one-time safety snapshot of local data before merging
  const safetyAlreadyTaken = (() => {
    try {
      return localStorage.getItem(JIVANLEKH_CLOUD_SAFETY_TAKEN_KEY) === 'true';
    } catch {
      return false;
    }
  })();

  if (!safetyAlreadyTaken) {
    const safetyFn =
      options.createSafetySnapshot ?? createPreImportSafetySnapshot;
    const safety = await safetyFn(currentLocal);
    if (!safety.ok && safety.blocked) {
      writePendingRecord({
        ...pending,
        lastAttemptOutcome: 'pull_failed',
      });
      return {
        status: 'pull_failed',
        notice:
          safety.warning ||
          'Could not create a safety snapshot before merging previous cloud notes.',
      };
    }
    if (safety.ok) {
      writeLocalStorageVerified(JIVANLEKH_CLOUD_SAFETY_TAKEN_KEY, 'true');
    }
  }

  const mergeFn = options.mergeWorkspaces ?? mergeJivanlekhData;
  const merged = mergeFn(currentLocal, pulled.workspace);
  options.applyMergedWorkspace(merged);

  setTerminalMigratedFlag('true');
  return {
    status: 'merged',
    notice: 'Imported notes from your previous JivanLekh Cloud sync.',
  };
}

function runSerializedMigration(
  mode: MigrationTriggerMode,
  options: LegacyCloudMigrationOptions
): Promise<LegacyCloudMigrationResult> {
  const prevInFlight = inFlightMigrationPromise;
  const nextPromise = (async () => {
    if (prevInFlight) {
      try {
        await prevInFlight;
      } catch {
        // Proceed to next mode evaluation
      }
    }
    return executeLegacyCloudMigration(mode, options);
  })();
  inFlightMigrationPromise = nextPromise.finally(() => {
    if (inFlightMigrationPromise === nextPromise) {
      inFlightMigrationPromise = null;
    }
  });
  return nextPromise;
}

/**
 * Automated startup check (non-interactive, read-only).
 * Never auto-retries unreadable or dismissed migrations across launches,
 * and caps startup attempts to at most once per app launch.
 */
export function migrateLegacyJivanlekhCloudAtStartup(
  options: LegacyCloudMigrationOptions
): Promise<LegacyCloudMigrationResult> {
  return runSerializedMigration('startup', options);
}

/**
 * Automatic non-interactive retry triggered when Google connection becomes active
 * while legacy migration is still pending. Runs at most once per app launch and
 * never retries unreadable or dismissed results.
 */
export function retryLegacyCloudMigrationOnGoogleSignIn(
  options: LegacyCloudMigrationOptions
): Promise<LegacyCloudMigrationResult> {
  return runSerializedMigration('signin', options);
}

/**
 * Interactive manual import triggered from the Sync & Backup card.
 * Signs in interactively if needed, requests a passphrase only when the old
 * file is encrypted, and never writes, renames, or deletes the remote file.
 */
export function runManualLegacyCloudImport(
  options: LegacyCloudMigrationOptions
): Promise<LegacyCloudMigrationResult> {
  return runSerializedMigration('manual', options);
}
