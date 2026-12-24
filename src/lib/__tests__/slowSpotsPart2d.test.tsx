import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginPerfContext,
  clearPerfContext,
  getActivePerfContext,
  getIssueEvents,
  getLogEntries,
  installGlobalAppLogHooks,
  logAppReload,
  logAppStart,
  resetAppLogForTests,
} from '../appLog';
import {
  BACKUP_USER_IDLE_MS,
  SCHEDULED_BACKUP_INFLIGHT_KEY,
  checkAndLogAbandonedScheduledBackup,
  clearScheduledBackupInflight,
  isUserIdleForBackup,
  markScheduledBackupStarted,
  markUserActive,
  prepareBackupPayloadOffThread,
  resetBackupWorkerForTests,
} from '../backupWorkerClient';
import { serializeWorkspaceBackupManifest } from '../backupExportImport';
import { startTabGuard, isSecondaryTab, setSecondaryTabForTests } from '../tabGuard';
import { createWorkspaceAutosaveController } from '../workspaceAutosave';
import { parseClipboardPayloadAsync } from '../pastePipeline';
import type { JivanlekhWorkspaceData, NoteItem } from '../../types/jivanlekh';

function buildMixedMarkdown(targetBytes: number): string {
  const chunk = [
    '## Core Network Rollout Checklist',
    '- [ ] Verify SW-CORE-01 firmware image checksum',
    '- [x] Capture running-config backup before window',
    '- Bullet item with **bold** and ==highlight== and `show ip route`',
    '1. First numbered step with [runbook](https://example.com/net)',
    '2. Second numbered step referencing note://n_2',
    '```bash',
    'interface GigabitEthernet0/1',
    ' description Uplink-A',
    '```',
    '',
  ].join('\n');
  let out = '';
  while (out.length < targetBytes) {
    out += `${chunk}\n`;
  }
  return out.slice(0, targetBytes);
}

function makeWorkspace18With60KbNote(): JivanlekhWorkspaceData {
  const notes: NoteItem[] = Array.from({ length: 18 }, (_, i) => ({
    id: `n_${i + 1}`,
    title: i === 0 ? 'Big Runbook' : `Note ${i + 1}`,
    content: i === 0 ? buildMixedMarkdown(60 * 1024) : buildMixedMarkdown(4200),
    tags: ['ops', 'network'],
    notebookId: 'nb_1',
    workspaceId: 'ws_1',
    kind: i % 3 === 0 ? 'journal' : 'note',
    pinned: i === 0,
    favorite: false,
    locked: false,
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-23T08:00:00.000Z',
  }));
  return {
    schemaVersion: 2,
    workspaces: [{ id: 'ws_1', name: 'Main', createdAt: '2026-12-01T00:00:00.000Z' }],
    notebooks: [
      {
        id: 'nb_1',
        name: 'Ops',
        workspaceId: 'ws_1',
        color: 'emerald',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    notes,
    tags: [],
    attachments: [],
    shortcuts: [],
    conflicts: [],
    settings: {},
  } as unknown as JivanlekhWorkspaceData;
}

describe('PART 2D — Slow spots, backup worker, double-start, tab guard & log context', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetAppLogForTests();
    resetBackupWorkerForTests();
    setSecondaryTabForTests(false);
    vi.useRealTimers();
  });

  afterEach(() => {
    setSecondaryTabForTests(false);
    resetBackupWorkerForTests();
    clearPerfContext();
    vi.restoreAllMocks();
  });

  it('parses a ~30 KB mixed clipboard payload asynchronously with checklist-wins classification', async () => {
    const paste30k = buildMixedMarkdown(30 * 1024);
    const res = await parseClipboardPayloadAsync({ plain: paste30k });
    expect(res.blocks.length).toBeGreaterThan(200);
    expect(res.stats.checklistItemsCreated).toBeGreaterThan(20);
    expect(res.stats.chunks).toBeGreaterThan(1);
    expect(res.stats.maxChunkMs).toBeLessThan(100);
  });

  it('dispatches scheduled backup preparation to a Worker off the UI thread with compact JSON', async () => {
    const ws = makeWorkspace18With60KbNote();
    const { plaintextJson: prettyJson } = serializeWorkspaceBackupManifest(
      ws,
      'local_device',
      new Date('2026-12-23T09:00:00.000Z'),
      false
    );
    const { plaintextJson: compactJson } = serializeWorkspaceBackupManifest(
      ws,
      'local_device',
      new Date('2026-12-23T09:00:00.000Z'),
      true
    );
    expect(compactJson.length).toBeLessThan(prettyJson.length);

    let receivedCompact: boolean | undefined;
    const mockWorker = {
      onmessage: null as ((ev: MessageEvent) => void) | null,
      onerror: null as ((ev: ErrorEvent) => void) | null,
      postMessage(req: { id: number; compact?: boolean }) {
        receivedCompact = req.compact;
        queueMicrotask(() => {
          mockWorker.onmessage?.({
            data: {
              id: req.id,
              ok: true,
              itemCount: 19,
              uploadText: compactJson,
              plaintextJson: compactJson,
              sizeBytes: compactJson.length,
              contentHash: 'abc123',
            },
          } as MessageEvent);
        });
      },
      terminate() {},
    };

    const prepared = await prepareBackupPayloadOffThread({
      workspace: ws,
      destinationId: 'local_device',
      filename: 'backup.json',
      now: new Date('2026-12-23T09:00:00.000Z'),
      shouldEncrypt: false,
      compact: true,
      workerFactory: () => mockWorker as unknown as Worker,
    });

    expect(receivedCompact).toBe(true);
    expect(prepared.ranInWorker).toBe(true);
    expect(prepared.itemCount).toBe(19);
    expect(prepared.sizeBytes).toBe(compactJson.length);
  });

  it('tracks user-idle gating before launching scheduled backups', () => {
    const base = 1_000_000;
    expect(isUserIdleForBackup(BACKUP_USER_IDLE_MS, base)).toBe(true);
    markUserActive(base);
    expect(isUserIdleForBackup(BACKUP_USER_IDLE_MS, base + 500)).toBe(false);
    expect(isUserIdleForBackup(BACKUP_USER_IDLE_MS, base + BACKUP_USER_IDLE_MS)).toBe(
      true
    );
  });

  it('logs BACKUP_SCHEDULED_ABANDONED on next start when an in-flight marker remains', () => {
    const startedAt = Date.now() - 45_000;
    markScheduledBackupStarted(['local_device', 'gdrive'], startedAt);
    expect(localStorage.getItem(SCHEDULED_BACKUP_INFLIGHT_KEY)).toBeTruthy();

    const found = checkAndLogAbandonedScheduledBackup();
    expect(found).toBe(true);
    expect(localStorage.getItem(SCHEDULED_BACKUP_INFLIGHT_KEY)).toBeNull();

    const logs = getLogEntries({ module: 'backup' });
    expect(logs.some((e) => e.code === 'BACKUP_SCHEDULED_ABANDONED')).toBe(true);

    clearScheduledBackupInflight();
    expect(checkAndLogAbandonedScheduledBackup()).toBe(false);
  });

  it('deduplicates APP_START within a session and records reload reason across restarts', async () => {
    logAppReload('stale_sw_or_asset');
    const logsAfterReload = getLogEntries({ module: 'app' });
    expect(logsAfterReload.some((e) => e.code === 'APP_RELOAD')).toBe(true);

    await logAppStart('2.4.0');
    await logAppStart('2.4.0');

    const starts = getLogEntries({ module: 'app' }).filter(
      (e) => e.code === 'APP_START'
    );
    expect(starts).toHaveLength(1);
    expect(starts[0].message).toContain('after reload: stale_sw_or_asset');
  });

  it('detects a second tab via BroadcastChannel and suppresses autosave writes', () => {
    const listeners = new Map<string, Array<(ev: MessageEvent) => void>>();
    class FakeBroadcastChannel {
      name: string;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      constructor(name: string) {
        this.name = name;
        const arr = listeners.get(name) ?? [];
        arr.push((ev) => this.onmessage?.(ev));
        listeners.set(name, arr);
      }
      postMessage(data: unknown) {
        const arr = listeners.get(this.name) ?? [];
        for (const fn of arr) fn({ data } as MessageEvent);
      }
      close() {}
    }

    const origBC = globalThis.BroadcastChannel;
    (globalThis as unknown as { BroadcastChannel: typeof FakeBroadcastChannel }).BroadcastChannel =
      FakeBroadcastChannel;
    try {
      const first = startTabGuard();
      expect(first.isSecondary()).toBe(false);

      const events: boolean[] = [];
      const second = startTabGuard((sec) => events.push(sec));
      expect(isSecondaryTab()).toBe(true);
      expect(events).toContain(true);

      const saveFn = vi.fn(() => ({
        ok: true,
        bytesWritten: 100,
        quotaExceeded: false,
      }));
      const autosave = createWorkspaceAutosaveController({ saveFn });
      autosave.schedule(makeWorkspace18With60KbNote());
      expect(autosave.flush()).toBeNull();
      expect(saveFn).not.toHaveBeenCalled();

      second.dispose();
      first.dispose();
    } finally {
      (globalThis as unknown as { BroadcastChannel: typeof origBC }).BroadcastChannel =
        origBC;
    }
  });

  it('enriches >50ms long tasks with active action and blocking category without note text', () => {
    type FakeList = { getEntries: () => Array<{ duration: number; startTime: number }> };
    let observerCb: ((list: FakeList) => void) | null = null;
    class FakePO {
      static supportedEntryTypes = ['longtask'];
      constructor(cb: (list: FakeList) => void) {
        observerCb = cb;
      }
      observe() {}
      disconnect() {}
    }
    const origPO = globalThis.PerformanceObserver;
    (globalThis as unknown as { PerformanceObserver: typeof FakePO }).PerformanceObserver =
      FakePO;

    const cleanup = installGlobalAppLogHooks();
    try {
      beginPerfContext('paste', 'parse', 2000);
      expect(getActivePerfContext()).toEqual({ action: 'paste', category: 'parse' });

      const trigger = observerCb as ((list: FakeList) => void) | null;
      if (trigger) {
        trigger({ getEntries: () => [{ duration: 72, startTime: 1200 }] });
      }

      const slow = getIssueEvents().filter((e) => e.kind === 'slow');
      expect(slow.length).toBeGreaterThanOrEqual(1);
      expect(slow[slow.length - 1].code).toContain('PASTE');
      expect(slow[slow.length - 1].msg).toContain('paste [parse]');

      const perfLogs = getLogEntries({ module: 'perf' });
      const longTask = perfLogs.find((e) => e.code === 'LONG_TASK');
      expect(longTask).toBeDefined();
      expect(longTask?.message).toContain('action=paste');
      expect(longTask?.message).toContain('category=parse');
    } finally {
      cleanup();
      (globalThis as unknown as { PerformanceObserver: typeof origPO }).PerformanceObserver =
        origPO;
    }
  });
});
