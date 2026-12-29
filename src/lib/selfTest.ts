import type { JivanlekhWorkspaceData, NoteItem } from '../types/jivanlekh';
import { appLog, detectAppPlatform, type AppLogEntry } from './appLog';
import {
  createSyncKeyCheck,
  decryptBackupPayload,
  encryptBackupPayload,
  verifySyncKeyCheck,
} from './cryptoBackup';
import {
  getOrCreateSessionMasterKey,
  sealNoteForStorage,
  unsealNoteFromStorage,
} from './cryptoXChaCha';
import { getSnapshotStore, type SnapshotStore } from './snapshotStore';
import { getActiveStorageEngine, measureLocalStorageUsage } from './storage';
import { writeLocalStorageVerified } from './storageErrors';
import { createWorkspaceAutosaveController } from './workspaceAutosave';
import { formatDateTime } from './dateFormat';

export const SELF_TEST_STORAGE_KEY = 'jivanlekh_selftest_tmp_v1';
export const SELF_TEST_IDB_NAME = 'jivanlekh_selftest_db_v1';
export const SELF_TEST_IDB_STORE = 'selftest_kv';
export const SELF_TEST_META_KEY = 'jivanlekh_selftest_meta_v1';
export const SELF_TEST_WEEKLY_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
export const DEFAULT_LARGE_NOTE_MAX_MS = 2_000;

export type SelfTestCheckId =
  | 'storage_rw_verify'
  | 'indexeddb_crud'
  | 'crypto_roundtrip'
  | 'master_key_persistence'
  | 'snapshot_readback'
  | 'sync_lock_free'
  | 'autosave_flush'
  | 'large_note_save_timing'
  | 'quota_estimate';

export interface SelfTestCheckResult {
  id: SelfTestCheckId;
  name: string;
  ok: boolean;
  durationMs: number;
  detail: string;
}

export interface SelfTestReport {
  ranAt: number;
  passed: boolean;
  passedCount: number;
  totalCount: number;
  durationMs: number;
  checks: SelfTestCheckResult[];
}

export interface SelfTestOverrides {
  isSyncLockFree?: () => boolean;
  snapshotStore?: SnapshotStore;
  largeNoteMaxMs?: number;
  forceFailCheckId?: SelfTestCheckId;
  storageQuotaPercentLimit?: number;
}

interface SelfTestMeta {
  lastRunAt: number;
  lastVersion: string;
  lastPassed: boolean;
  failedIds: string[];
}

let lastReport: SelfTestReport | null = null;

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

async function runCheck(
  id: SelfTestCheckId,
  name: string,
  fn: () => Promise<string> | string,
  forceFailCheckId?: SelfTestCheckId
): Promise<SelfTestCheckResult> {
  const start = nowMs();
  try {
    if (forceFailCheckId === id) {
      throw new Error('Simulated diagnostic failure');
    }
    const detail = await fn();
    return {
      id,
      name,
      ok: true,
      durationMs: Math.round((nowMs() - start) * 100) / 100,
      detail,
    };
  } catch (err) {
    return {
      id,
      name,
      ok: false,
      durationMs: Math.round((nowMs() - start) * 100) / 100,
      detail: err instanceof Error ? err.message : 'Check failed',
    };
  }
}

async function checkIndexedDbCrud(): Promise<string> {
  if (typeof indexedDB === 'undefined') {
    throw new Error('IndexedDB is unavailable');
  }
  const probeKey = 'selftest_probe';
  const probeVal = `probe_${Date.now()}`;
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(SELF_TEST_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const nextDb = req.result;
      if (!nextDb.objectStoreNames.contains(SELF_TEST_IDB_STORE)) {
        nextDb.createObjectStore(SELF_TEST_IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SELF_TEST_IDB_STORE, 'readwrite');
      tx.objectStore(SELF_TEST_IDB_STORE).put(probeVal, probeKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB put failed'));
    });
    const readBack = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(SELF_TEST_IDB_STORE, 'readonly');
      const req = tx.objectStore(SELF_TEST_IDB_STORE).get(probeKey);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB get failed'));
    });
    if (readBack !== probeVal) {
      throw new Error('IndexedDB read-back mismatch');
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SELF_TEST_IDB_STORE, 'readwrite');
      tx.objectStore(SELF_TEST_IDB_STORE).delete(probeKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB delete failed'));
    });
    return 'open/put/get/delete verified';
  } finally {
    try {
      db.close();
    } catch {
      // Ignore close error
    }
  }
}

function makeSyntheticNote(id: string, body: string): NoteItem {
  const ts = new Date().toISOString();
  return {
    id,
    title: 'SelfTest Probe',
    content: body,
    notebookId: null,
    tags: [],
    pinned: false,
    favorite: false,
    color: 'gray',
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
}

function makeSyntheticWorkspace(note: NoteItem): JivanlekhWorkspaceData {
  return {
    schemaVersion: 2,
    notes: [note],
    notebooks: [],
    tags: [],
    shortcuts: [],
    attachments: [],
    conflicts: [],
    settings: {
      id: 'workspace_settings',
      theme: 'light',
      autoPurgeDays: 30,
      updatedAt: note.updatedAt,
    },
  };
}

export async function runSelfTest(
  overrides: SelfTestOverrides = {}
): Promise<SelfTestReport> {
  const totalStart = nowMs();
  const forceFail = overrides.forceFailCheckId;
  const checks: SelfTestCheckResult[] = [];

  // 1. Storage write/read/verify
  checks.push(
    await runCheck(
      'storage_rw_verify',
      'Local storage write, read & verify',
      () => {
        const probe = `jl_probe_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const writeRes = writeLocalStorageVerified(SELF_TEST_STORAGE_KEY, probe);
        if (!writeRes.ok) {
          throw new Error(writeRes.error || 'Storage write failed');
        }
        const readBack = localStorage.getItem(SELF_TEST_STORAGE_KEY);
        localStorage.removeItem(SELF_TEST_STORAGE_KEY);
        if (readBack !== probe) {
          throw new Error('Storage read-back mismatch');
        }
        return `Verified ${writeRes.bytesWritten} bytes`;
      },
      forceFail
    )
  );

  // 2. IndexedDB open/put/get/delete
  checks.push(
    await runCheck(
      'indexeddb_crud',
      'IndexedDB open, put, get & delete',
      checkIndexedDbCrud,
      forceFail
    )
  );

  // 3. Crypto round trip (note seal, vault lock, sync key check)
  checks.push(
    await runCheck(
      'crypto_roundtrip',
      'Crypto round trip (note seal, vault lock, sync key check)',
      async () => {
        const masterKey = getOrCreateSessionMasterKey();
        const synthetic = makeSyntheticNote('__selftest_note__', 'Synthetic probe text');
        const sealed = sealNoteForStorage(synthetic, masterKey);
        const unsealed = unsealNoteFromStorage(sealed, masterKey);
        if (unsealed.content !== synthetic.content) {
          throw new Error('Note seal round-trip mismatch');
        }

        const testPass = 'selftest-ephemeral-probe-value';
        const envelope = await encryptBackupPayload('{"probe":1}', testPass);
        const decrypted = await decryptBackupPayload(envelope, testPass);
        if (decrypted !== '{"probe":1}') {
          throw new Error('Vault lock round-trip mismatch');
        }

        const aesKey = await crypto.subtle.generateKey(
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
        const keyCheck = await createSyncKeyCheck(aesKey);
        const valid = await verifySyncKeyCheck(aesKey, keyCheck);
        if (!valid) {
          throw new Error('Sync key check verification failed');
        }
        return 'Note seal, vault lock & sync key check verified';
      },
      forceFail
    )
  );

  // 4. Master-key persistence
  checks.push(
    await runCheck(
      'master_key_persistence',
      'Master key persistence',
      () => {
        const key = getOrCreateSessionMasterKey();
        if (!(key instanceof Uint8Array) || key.byteLength !== 32) {
          throw new Error('Master key length invalid');
        }
        const stored = localStorage.getItem('jivanlekh_device_mwk_v2');
        if (!stored) {
          throw new Error('Master key missing from persistent storage');
        }
        return '32-byte key persisted and readable';
      },
      forceFail
    )
  );

  // 5. Snapshot read-back
  checks.push(
    await runCheck(
      'snapshot_readback',
      'Snapshot store read-back',
      async () => {
        const store = overrides.snapshotStore ?? getSnapshotStore();
        const probeId = `__selftest_snap_${Date.now()}`;
        const probePayload = { payloadJson: '{"selftest":true}' };
        await store.put(probeId, probePayload);
        try {
          const readBack = await store.get(probeId);
          if (!readBack || readBack.payloadJson !== probePayload.payloadJson) {
            throw new Error('Snapshot store read-back mismatch');
          }
        } finally {
          await store.delete(probeId);
        }
        return 'Snapshot put/get/delete verified';
      },
      forceFail
    )
  );

  // 6. Sync lock free
  checks.push(
    await runCheck(
      'sync_lock_free',
      'Sync lock free',
      () => {
        const free = overrides.isSyncLockFree ? overrides.isSyncLockFree() : true;
        if (!free) {
          throw new Error('Sync lock appears stuck');
        }
        return 'Sync lock is free';
      },
      forceFail
    )
  );

  // 7. Autosave flush
  checks.push(
    await runCheck(
      'autosave_flush',
      'Autosave schedule & flush',
      () => {
        let flushedCount = 0;
        const syntheticNote = makeSyntheticNote('__selftest_autosave__', 'Autosave probe');
        const ws = makeSyntheticWorkspace(syntheticNote);
        const controller = createWorkspaceAutosaveController({
          debounceMs: 60_000,
          maxWaitMs: 60_000,
          saveFn: (data) => {
            flushedCount = data.notes.length;
            return { ok: true, bytesWritten: 64 };
          },
        });
        controller.schedule(ws);
        const res = controller.flush();
        if (!res?.ok || flushedCount !== 1 || controller.hasPending()) {
          throw new Error('Autosave flush did not persist pending state');
        }
        return 'Flush persisted pending state cleanly';
      },
      forceFail
    )
  );

  // 8. Large-note save timing (synthetic 100 KB note, never touches user workspace)
  checks.push(
    await runCheck(
      'large_note_save_timing',
      'Large-note seal & serialize timing (100 KB)',
      () => {
        const maxMs = overrides.largeNoteMaxMs ?? DEFAULT_LARGE_NOTE_MAX_MS;
        const bigBody = 'A'.repeat(100 * 1024);
        const note = makeSyntheticNote('__selftest_large__', bigBody);
        const t0 = nowMs();
        const masterKey = getOrCreateSessionMasterKey();
        const sealed = sealNoteForStorage(note, masterKey);
        const json = JSON.stringify(sealed);
        const elapsed = nowMs() - t0;
        if (!json.length) {
          throw new Error('Large-note serialization produced empty payload');
        }
        if (elapsed > maxMs) {
          throw new Error(
            `Large-note save took ${Math.round(elapsed)}ms (limit ${maxMs}ms)`
          );
        }
        return `${Math.round(elapsed * 10) / 10}ms (${json.length} bytes)`;
      },
      forceFail
    )
  );

  // 9. Quota estimate
  checks.push(
    await runCheck(
      'quota_estimate',
      'Storage quota estimate',
      async () => {
        const activeEngine = getActiveStorageEngine();
        const localUsage = measureLocalStorageUsage();
        const limitPct = overrides.storageQuotaPercentLimit ?? 98;
        let idbDetail = '';
        let idbPct: number | null = null;
        if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
          try {
            const est = await navigator.storage.estimate();
            if (typeof est.quota === 'number' && est.quota > 0 && typeof est.usage === 'number') {
              idbPct = Math.round((est.usage / est.quota) * 100);
              idbDetail = `, IndexedDB ${idbPct}%`;
            }
          } catch {
            // Ignore restricted StorageManager estimate
          }
        }
        if (activeEngine === 'indexeddb' && idbPct !== null) {
          if (idbPct >= limitPct) {
            throw new Error(`IndexedDB storage nearly full (${idbPct}%)`);
          }
        } else if (localUsage.percentUsed >= limitPct) {
          throw new Error(`Local storage nearly full (${localUsage.percentUsed}%)`);
        }
        return `Engine: ${activeEngine === 'indexeddb' ? 'IndexedDB' : 'localStorage'}, localStorage ${localUsage.percentUsed}%${idbDetail}`;
      },
      forceFail
    )
  );

  const passedCount = checks.filter((c) => c.ok).length;
  const report: SelfTestReport = {
    ranAt: Date.now(),
    passed: passedCount === checks.length,
    passedCount,
    totalCount: checks.length,
    durationMs: Math.round((nowMs() - totalStart) * 100) / 100,
    checks,
  };
  lastReport = report;

  appLog[report.passed ? 'info' : 'warn'](
    'selfTest',
    report.passed ? 'SELFTEST_PASS' : 'SELFTEST_FAIL',
    `Self-test completed: ${passedCount}/${checks.length} passed`,
    {
      passedCount,
      totalCount: checks.length,
      durationMs: Math.round(report.durationMs),
    }
  );
  return report;
}

export function getLastSelfTestReport(): SelfTestReport | null {
  return lastReport;
}

function readSelfTestMeta(): SelfTestMeta | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SELF_TEST_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SelfTestMeta>;
    if (typeof parsed.lastRunAt !== 'number' || typeof parsed.lastVersion !== 'string') {
      return null;
    }
    return {
      lastRunAt: parsed.lastRunAt,
      lastVersion: parsed.lastVersion,
      lastPassed: Boolean(parsed.lastPassed),
      failedIds: Array.isArray(parsed.failedIds) ? parsed.failedIds : [],
    };
  } catch {
    return null;
  }
}

export function recordSelfTestReport(
  report: SelfTestReport,
  currentVersion: string
): void {
  lastReport = report;
  const meta: SelfTestMeta = {
    lastRunAt: report.ranAt,
    lastVersion: currentVersion,
    lastPassed: report.passed,
    failedIds: report.checks.filter((c) => !c.ok).map((c) => c.id),
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SELF_TEST_META_KEY, JSON.stringify(meta));
    }
  } catch (err) {
    appLog.warn(
      'selfTest',
      'SELFTEST_META_SAVE_FAIL',
      err instanceof Error ? err.message : 'Unable to save self-test metadata'
    );
  }
}

export function shouldRunAutoSelfTest(
  currentVersion: string,
  now = Date.now()
): { shouldRun: boolean; reason: 'version_change' | 'weekly' | 'never_run' | null } {
  const meta = readSelfTestMeta();
  if (!meta) {
    return { shouldRun: true, reason: 'never_run' };
  }
  if (meta.lastVersion !== currentVersion) {
    return { shouldRun: true, reason: 'version_change' };
  }
  if (now - meta.lastRunAt >= SELF_TEST_WEEKLY_INTERVAL_MS) {
    return { shouldRun: true, reason: 'weekly' };
  }
  return { shouldRun: false, reason: null };
}

export function formatGeminiDiagnosticReport(params: {
  appVersion: string;
  platform?: string;
  selfTest: SelfTestReport | null;
  logs: AppLogEntry[];
}): string {
  const platform = params.platform ?? detectAppPlatform();
  const recentLogs = params.logs.slice(-200);
  const lines: string[] = [
    'Please diagnose and fix this issue in my JivanLekh app.',
    '',
    '== Environment ==',
    `Version: ${params.appVersion}`,
    `Platform: ${platform}`,
    `Captured: ${formatDateTime(new Date(), { seconds: true })}`,
    '',
    '== Self-Test Result ==',
  ];

  if (!params.selfTest) {
    lines.push('(Self-test has not been run yet)');
  } else {
    lines.push(
      `Status: ${params.selfTest.passed ? 'PASS' : 'FAIL'} (${params.selfTest.passedCount}/${params.selfTest.totalCount}, ${Math.round(params.selfTest.durationMs)}ms)`
    );
    for (const check of params.selfTest.checks) {
      lines.push(
        `- [${check.ok ? 'PASS' : 'FAIL'}] ${check.id}: ${check.detail} (${Math.round(check.durationMs)}ms)`
      );
    }
  }

  lines.push('', `== Recent Redacted Logs (${recentLogs.length}) ==`);
  if (recentLogs.length === 0) {
    lines.push('(No log entries recorded)');
  } else {
    for (const entry of recentLogs) {
      const ts = formatDateTime(entry.time, { seconds: true });
      const metrics = entry.fields
        ? ` ${JSON.stringify(entry.fields)}`
        : '';
      lines.push(
        `${ts} [${entry.level.toUpperCase()}] [${entry.module}] ${entry.code}: ${entry.message}${metrics}`
      );
    }
  }

  return lines.join('\n');
}
