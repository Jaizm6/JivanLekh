import { inspectLegacyJivanlekhCloudInStorage } from './storage';
import { writeLocalStorageVerified } from './storageErrors';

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

export function readPendingRecord(): PendingCloudMigrationRecord | null {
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

export function writePendingRecord(record: PendingCloudMigrationRecord): void {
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
