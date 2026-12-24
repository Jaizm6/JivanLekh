/**
 * Off-thread scheduled backup preparation + idle gating + abandoned-run
 * recovery marker (PART 2D). Lazily imported alongside providers.ts so it
 * adds zero bytes to the initial main bundle.
 */

import type { BackupDestinationId, JivanlekhWorkspaceData } from '../types/jivanlekh';
import { appLog, beginPerfContext } from './appLog';
import {
  serializeEncryptedBackupFile,
  serializeWorkspaceBackupManifest,
} from './backupExportImport';
import { encryptBackupPayload, type EncryptedEnvelope } from './cryptoBackup';
import type { BackupWorkerRequest, BackupWorkerResponse } from './backupWorker';

export const SCHEDULED_BACKUP_INFLIGHT_KEY = 'jl_scheduled_backup_inflight_v1';
export const BACKUP_USER_IDLE_MS = 3000;

export interface PreparedBackupPayload {
  itemCount: number;
  uploadText: string;
  plaintextJson?: string;
  encryptedEnvelope?: EncryptedEnvelope;
  sizeBytes: number;
  contentHash: string;
  ranInWorker: boolean;
}

export interface InflightBackupMarker {
  startedAt: number;
  destinations: string[];
}

let lastUserActivityAt = 0;
let activityTrackerInstalled = false;

export function markUserActive(now = Date.now()): void {
  lastUserActivityAt = now;
}

export function isUserIdleForBackup(
  minIdleMs = BACKUP_USER_IDLE_MS,
  now = Date.now()
): boolean {
  if (lastUserActivityAt === 0) return true;
  return now - lastUserActivityAt >= minIdleMs;
}

export function installUserActivityTracker(): () => void {
  if (typeof window === 'undefined' || activityTrackerInstalled) {
    return () => {};
  }
  activityTrackerInstalled = true;
  const onActivity = () => {
    lastUserActivityAt = Date.now();
  };
  window.addEventListener('pointerdown', onActivity, { passive: true });
  window.addEventListener('keydown', onActivity, { passive: true });
  window.addEventListener('wheel', onActivity, { passive: true });
  return () => {
    activityTrackerInstalled = false;
    window.removeEventListener('pointerdown', onActivity);
    window.removeEventListener('keydown', onActivity);
    window.removeEventListener('wheel', onActivity);
  };
}

export function markScheduledBackupStarted(
  destinations: readonly string[],
  now = Date.now()
): void {
  try {
    const marker: InflightBackupMarker = {
      startedAt: now,
      destinations: Array.from(destinations),
    };
    localStorage.setItem(SCHEDULED_BACKUP_INFLIGHT_KEY, JSON.stringify(marker));
  } catch {
    // Ignore storage errors
  }
}

export function clearScheduledBackupInflight(): void {
  try {
    localStorage.removeItem(SCHEDULED_BACKUP_INFLIGHT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function logScheduledBackupOutcome(
  ok: boolean,
  reason: string,
  startedAtMs: number,
  sizeBytes: number,
  destinationsCount: number,
  extra?: Record<string, number>
): void {
  clearScheduledBackupInflight();
  const durationMs = Math.max(0, Date.now() - startedAtMs);
  if (ok) {
    appLog.info(
      'backup',
      'BACKUP_SCHEDULED_OK',
      `Scheduled backup completed (${reason})`,
      {
        durationMs,
        sizeBytes,
        destinations: destinationsCount,
        ...(extra ?? {}),
      }
    );
  } else {
    appLog.error(
      'backup',
      'BACKUP_SCHEDULED_FAILED',
      `Scheduled backup failed: ${reason}`.slice(0, 200),
      {
        durationMs,
        sizeBytes,
        destinations: destinationsCount,
        ...(extra ?? {}),
      }
    );
  }
}

export function checkAndLogAbandonedScheduledBackup(now = Date.now()): boolean {
  try {
    const raw = localStorage.getItem(SCHEDULED_BACKUP_INFLIGHT_KEY);
    if (!raw) return false;
    localStorage.removeItem(SCHEDULED_BACKUP_INFLIGHT_KEY);
    const parsed = JSON.parse(raw) as Partial<InflightBackupMarker>;
    const startedAt =
      typeof parsed?.startedAt === 'number' && Number.isFinite(parsed.startedAt)
        ? parsed.startedAt
        : now;
    const elapsedMs = Math.max(0, Math.round(now - startedAt));
    const destCount = Array.isArray(parsed?.destinations)
      ? parsed.destinations.length
      : 0;
    appLog.warn(
      'backup',
      'BACKUP_SCHEDULED_ABANDONED',
      'Previous scheduled backup did not finish before restart',
      {
        elapsedMs,
        destinations: destCount,
      }
    );
    return true;
  } catch {
    clearScheduledBackupInflight();
    return false;
  }
}

let backupWorkerInstance: Worker | null = null;
let backupWorkerUnavailable = false;
let nextBackupReqId = 1;
const pendingBackupRequests = new Map<
  number,
  { resolve: (res: PreparedBackupPayload) => void; reject: (err: Error) => void }
>();

function getBackupWorker(): Worker | null {
  if (backupWorkerUnavailable) return null;
  if (backupWorkerInstance) return backupWorkerInstance;
  if (typeof Worker === 'undefined') {
    backupWorkerUnavailable = true;
    return null;
  }
  try {
    const worker = new Worker(new URL('./backupWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (ev: MessageEvent<BackupWorkerResponse>) => {
      const msg = ev.data;
      const entry = pendingBackupRequests.get(msg.id);
      if (!entry) return;
      pendingBackupRequests.delete(msg.id);
      if (msg.ok && typeof msg.uploadText === 'string') {
        entry.resolve({
          itemCount: msg.itemCount ?? 0,
          uploadText: msg.uploadText,
          plaintextJson: msg.plaintextJson,
          encryptedEnvelope: msg.encryptedEnvelope,
          sizeBytes: msg.sizeBytes ?? 0,
          contentHash: msg.contentHash ?? '',
          ranInWorker: true,
        });
      } else {
        entry.reject(new Error(msg.error || 'Backup worker failed.'));
      }
    };
    worker.onerror = () => {
      disposeBackupWorker();
      backupWorkerUnavailable = true;
    };
    backupWorkerInstance = worker;
    return worker;
  } catch {
    backupWorkerUnavailable = true;
    return null;
  }
}

export function disposeBackupWorker(): void {
  if (backupWorkerInstance) {
    try {
      backupWorkerInstance.terminate();
    } catch {
      // Ignore terminate errors
    }
    backupWorkerInstance = null;
  }
  for (const [, p] of pendingBackupRequests) {
    p.reject(new Error('Backup worker disposed'));
  }
  pendingBackupRequests.clear();
}

function yieldMacrotask(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

async function computeHashFallback(data: JivanlekhWorkspaceData): Promise<string> {
  const canonical = JSON.stringify({
    v: data.schemaVersion ?? 2,
    workspaces: data.workspaces ?? [],
    notebooks: data.notebooks,
    notes: data.notes,
    tags: data.tags,
    attachments: data.attachments,
  });
  const encoded = new TextEncoder().encode(canonical);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < bytes.length; i += 1) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }
  return String(encoded.byteLength);
}

export async function prepareBackupPayloadOffThread(input: {
  workspace: JivanlekhWorkspaceData;
  destinationId: BackupDestinationId;
  filename: string;
  now: Date;
  shouldEncrypt: boolean;
  password?: string;
  compact?: boolean;
  workerFactory?: () => Worker | null;
}): Promise<PreparedBackupPayload> {
  const createdAtIso = input.now.toISOString();
  const worker =
    input.workerFactory !== undefined ? input.workerFactory() : getBackupWorker();

  if (worker) {
    const id = nextBackupReqId++;
    const req: BackupWorkerRequest = {
      id,
      workspace: input.workspace,
      destinationId: input.destinationId,
      filename: input.filename,
      createdAtIso,
      shouldEncrypt: input.shouldEncrypt,
      password: input.password,
      compact: input.compact,
    };
    return new Promise<PreparedBackupPayload>((resolve, reject) => {
      pendingBackupRequests.set(id, { resolve, reject });
      if (input.workerFactory !== undefined) {
        worker.onmessage = (ev: MessageEvent<BackupWorkerResponse>) => {
          const msg = ev.data;
          if (msg.id !== id) return;
          pendingBackupRequests.delete(id);
          if (msg.ok && typeof msg.uploadText === 'string') {
            resolve({
              itemCount: msg.itemCount ?? 0,
              uploadText: msg.uploadText,
              plaintextJson: msg.plaintextJson,
              encryptedEnvelope: msg.encryptedEnvelope,
              sizeBytes: msg.sizeBytes ?? 0,
              contentHash: msg.contentHash ?? '',
              ranInWorker: true,
            });
          } else {
            reject(new Error(msg.error || 'Backup worker failed.'));
          }
        };
      }
      worker.postMessage(req);
    });
  }

  // Fallback when module Workers are unavailable (yield between phases to keep UI responsive)
  beginPerfContext('backup', 'serialize', 1500);
  const { plaintextJson, itemCount } = serializeWorkspaceBackupManifest(
    input.workspace,
    input.destinationId,
    input.now,
    Boolean(input.compact)
  );
  await yieldMacrotask();

  const contentHash = await computeHashFallback(input.workspace);
  await yieldMacrotask();

  if (input.shouldEncrypt && input.password) {
    beginPerfContext('backup', 'crypto', 2000);
    const envelope = await encryptBackupPayload(plaintextJson, input.password);
    await yieldMacrotask();
    const uploadText = serializeEncryptedBackupFile(
      envelope,
      input.filename,
      createdAtIso
    );
    const sizeBytes = new TextEncoder().encode(uploadText).byteLength;
    return {
      itemCount,
      uploadText,
      encryptedEnvelope: envelope,
      sizeBytes,
      contentHash,
      ranInWorker: false,
    };
  }

  const sizeBytes = new TextEncoder().encode(plaintextJson).byteLength;
  return {
    itemCount,
    uploadText: plaintextJson,
    plaintextJson,
    sizeBytes,
    contentHash,
    ranInWorker: false,
  };
}

export function resetBackupWorkerForTests(): void {
  disposeBackupWorker();
  backupWorkerUnavailable = false;
  lastUserActivityAt = 0;
  clearScheduledBackupInflight();
}
