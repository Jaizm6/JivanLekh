// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APP_LOG_DB_NAME,
  APP_LOG_MAX_BYTES,
  APP_LOG_MAX_ENTRIES,
  appLog,
  clearAppLogs,
  clearLogRedactionValues,
  exportAppLogsJson,
  flushAppLog,
  getAppLogStats,
  getLogEntries,
  installGlobalAppLogHooks,
  loadAppLogsFromDb,
  redactLogText,
  registerLogRedactionValues,
  resetAppLogForTests,
} from '../appLog';
import {
  AUTOSAVE_BACKOFF_MS,
  SW_HEAL_RELOAD_SESSION_KEY,
  getAutosaveBackoffDelayMs,
  handleAutosaveFailureWithBackoff,
  isHeavyBlockDisabledInSafeMode,
  isSafeModeActive,
  recordAutosaveSuccess,
  recordStartupCrash,
  registerSelfHealHandlers,
  resetSelfHealForTests,
  scheduleAutosaveRetryTimer,
  setSelfHealClockForTests,
  triggerSelfHeal,
  exitSafeMode,
} from '../selfHeal';
import {
  SELF_TEST_WEEKLY_INTERVAL_MS,
  formatGeminiDiagnosticReport,
  recordSelfTestReport,
  runSelfTest,
  shouldRunAutoSelfTest,
} from '../selfTest';
import { BlockErrorBoundary } from '../../components/ErrorBoundary';
import { DiagnosticsPanel } from '../../components/DiagnosticsPanel';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe('Part 1 — appLog redaction and ring buffer', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await resetAppLogForTests();
    await clearAppLogs();
  });

  afterEach(async () => {
    clearLogRedactionValues();
    await resetAppLogForTests();
  });

  it('redacts sensitive fixture strings, tokens, emails, URL queries, hashtags, filenames, and paths', () => {
    const fixture = {
      title: 'MyPrivateJournalTitle',
      content: 'SuperSecretNoteBodyText',
      tag: '#secretProjectTag',
      passphrase: 'correct-horse-battery-staple',
      bearer: 'Bearer abcdef1234567890_secretTokenValue',
      jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
      googleToken: 'ya29.a0AfH6SMB1234567890abcdefghijklmnop',
      apiKey: 'AIzaSyD-1234567890abcdefghijkLMN',
      filename: 'my-backup.json',
      path: '/Users/alice/doc.pdf',
      urlQuery: 'token=xyz987&foo=bar',
      email: 'alice.secret@example.com',
    };

    registerLogRedactionValues([fixture.title, fixture.content]);

    const rawMessage = [
      `title="${fixture.title}"`,
      `content="${fixture.content}"`,
      `tag=${fixture.tag}`,
      `passphrase=${fixture.passphrase}`,
      fixture.bearer,
      fixture.jwt,
      fixture.googleToken,
      fixture.apiKey,
      `file ${fixture.filename}`,
      fixture.path,
      `https://example.com/sync?${fixture.urlQuery}`,
      fixture.email,
    ].join(' | ');

    const entry = appLog.error('sync', 'REDACTION_TEST', rawMessage, {
      durationMs: 42.5,
      noteCount: 7,
      title: fixture.title,
      passphrase: fixture.passphrase,
      nested: { secret: fixture.content },
    });

    const report = formatGeminiDiagnosticReport({
      appVersion: '3.4.11',
      platform: 'test-jsdom',
      selfTest: null,
      logs: getLogEntries(),
    });

    const serializedEntry = JSON.stringify(entry);
    const forbidden = [
      fixture.title,
      fixture.content,
      fixture.tag,
      fixture.passphrase,
      'abcdef1234567890_secretTokenValue',
      fixture.jwt,
      fixture.googleToken,
      fixture.apiKey,
      fixture.filename,
      fixture.path,
      'token=xyz987',
      'foo=bar',
      fixture.email,
    ];

    for (const secret of forbidden) {
      expect(serializedEntry).not.toContain(secret);
      expect(report).not.toContain(secret);
    }

    // Numeric fields are preserved; non-numeric fields are stripped
    expect(entry.fields).toEqual({ durationMs: 42.5, noteCount: 7 });
    expect(redactLogText('https://api.example.com/a?key=secret123')).not.toContain(
      'secret123'
    );
  });

  it('persists batched entries to separate IndexedDB, reloads cleanly, and clears', async () => {
    expect(APP_LOG_DB_NAME).toBe('jivanlekh_applog_db_v1');
    appLog.info('app', 'BOOT_OK', 'App started', { noteCount: 12 });
    appLog.warn('autosave', 'RETRY', 'Retrying write', { attempt: 1 });
    await flushAppLog();

    await resetAppLogForTests();
    expect(getLogEntries()).toHaveLength(0);

    const reloaded = await loadAppLogsFromDb();
    expect(reloaded.length).toBeGreaterThanOrEqual(2);
    expect(reloaded.some((e) => e.code === 'BOOT_OK')).toBe(true);
    expect(reloaded.some((e) => e.code === 'RETRY')).toBe(true);

    const exported = JSON.parse(exportAppLogsJson()) as {
      format: string;
      entryCount: number;
    };
    expect(exported.format).toBe('jivanlekh-applog-v1');
    expect(exported.entryCount).toBe(reloaded.length);

    await clearAppLogs();
    await resetAppLogForTests();
    expect(await loadAppLogsFromDb()).toHaveLength(0);
  });

  it('enforces 5,000-entry ring buffer cap by dropping oldest entries', () => {
    for (let i = 0; i < APP_LOG_MAX_ENTRIES + 40; i++) {
      appLog.debug('ring', 'ITEM', `msg ${i}`, { idx: i });
    }
    const stats = getAppLogStats();
    expect(stats.count).toBe(APP_LOG_MAX_ENTRIES);
    const entries = getLogEntries();
    expect(entries[0]?.fields?.idx).toBe(40);
    expect(entries[entries.length - 1]?.fields?.idx).toBe(
      APP_LOG_MAX_ENTRIES + 39
    );
  });

  it('enforces 3 MB ring buffer cap by dropping oldest entries', () => {
    const chunk = 'x'.repeat(240);
    const bigFields: Record<string, number> = {};
    for (let k = 0; k < 16; k++) {
      bigFields[`metric_${k}`] = 1234567890 + k;
    }
    for (let i = 0; i < APP_LOG_MAX_ENTRIES; i++) {
      appLog.debug('ring', 'BYTES', chunk, bigFields);
    }
    const stats = getAppLogStats();
    expect(stats.bytes).toBeLessThanOrEqual(APP_LOG_MAX_BYTES);
    expect(stats.count).toBeLessThan(APP_LOG_MAX_ENTRIES);
  });

  it('captures window.onerror and unhandledrejection hooks', () => {
    const cleanup = installGlobalAppLogHooks();
    try {
      window.onerror?.(
        'Boom user@example.com',
        'app.js',
        12,
        4,
        new Error('Boom user@example.com')
      );
      const evt = new Event('unhandledrejection') as PromiseRejectionEvent;
      Object.defineProperty(evt, 'reason', {
        value: new Error('Async failure passphrase=hunter2'),
      });
      window.dispatchEvent(evt);

      const entries = getLogEntries({ level: 'error' });
      expect(entries.some((e) => e.code === 'UNCAUGHT_ERROR')).toBe(true);
      expect(entries.some((e) => e.code === 'UNHANDLED_REJECTION')).toBe(true);
      expect(JSON.stringify(entries)).not.toContain('user@example.com');
      expect(JSON.stringify(entries)).not.toContain('hunter2');
    } finally {
      cleanup();
    }
  });
});

describe('Part 1 — selfHeal registry, backoff, and Safe mode', () => {
  let fakeNow = 1_700_000_000_000;

  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    await resetAppLogForTests();
    resetSelfHealForTests();
    fakeNow = 1_700_000_000_000;
    setSelfHealClockForTests(() => fakeNow);
  });

  afterEach(() => {
    vi.useRealTimers();
    resetSelfHealForTests();
  });

  it('executes every built-in healer, enforces cooldown and max attempts, and logs outcomes', async () => {
    const releaseSyncLock = vi.fn(() => true);
    const clearSnapshotStoreLock = vi.fn(() => true);
    const retrySnapshotStore = vi.fn(() => true);
    const resetScheduledBackupFlag = vi.fn(() => true);
    const reloadAppOnce = vi.fn();
    const clearDerivedCaches = vi.fn(() => true);
    const rebuildDerivedCaches = vi.fn(() => true);

    registerSelfHealHandlers({
      releaseSyncLock,
      clearSnapshotStoreLock,
      retrySnapshotStore,
      resetScheduledBackupFlag,
      reloadAppOnce,
      clearDerivedCaches,
      rebuildDerivedCaches,
    });

    // 1. sync_lock_stuck (max 5, cooldown 60s)
    const sync1 = await triggerSelfHeal('sync_lock_stuck');
    expect(sync1.executed && sync1.succeeded).toBe(true);
    expect(releaseSyncLock).toHaveBeenCalledTimes(1);
    const syncCooldown = await triggerSelfHeal('sync_lock_stuck');
    expect(syncCooldown.reason).toBe('cooldown');
    expect(releaseSyncLock).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 4; i++) {
      fakeNow += 61_000;
      const r = await triggerSelfHeal('sync_lock_stuck');
      expect(r.executed).toBe(true);
    }
    fakeNow += 61_000;
    const syncMax = await triggerSelfHeal('sync_lock_stuck');
    expect(syncMax.reason).toBe('max_attempts');

    // 2. snapshot_store_unavailable (max 1)
    const snap1 = await triggerSelfHeal('snapshot_store_unavailable');
    expect(snap1.succeeded).toBe(true);
    expect(clearSnapshotStoreLock).toHaveBeenCalledTimes(1);
    expect(retrySnapshotStore).toHaveBeenCalledTimes(1);
    fakeNow += 60_000;
    const snap2 = await triggerSelfHeal('snapshot_store_unavailable');
    expect(snap2.reason).toBe('max_attempts');

    // 3. scheduled_backup_stuck (max 3)
    const sched1 = await triggerSelfHeal('scheduled_backup_stuck');
    expect(sched1.succeeded).toBe(true);
    expect(resetScheduledBackupFlag).toHaveBeenCalledTimes(1);
    const schedCd = await triggerSelfHeal('scheduled_backup_stuck');
    expect(schedCd.reason).toBe('cooldown');

    // 4. stale_sw_or_asset (max 1, reloads once)
    const sw1 = await triggerSelfHeal('stale_sw_or_asset');
    expect(sw1.succeeded).toBe(true);
    expect(reloadAppOnce).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(SW_HEAL_RELOAD_SESSION_KEY)).toBe('1');
    const sw2 = await triggerSelfHeal('stale_sw_or_asset');
    expect(sw2.reason).toBe('max_attempts');

    // 5. block_render_crash
    const block1 = await triggerSelfHeal('block_render_crash');
    expect(block1.succeeded).toBe(true);

    // 6. corrupted_derived_caches (max 3, cooldown 10s)
    const cache1 = await triggerSelfHeal('corrupted_derived_caches');
    expect(cache1.succeeded).toBe(true);
    expect(clearDerivedCaches).toHaveBeenCalledTimes(1);
    expect(rebuildDerivedCaches).toHaveBeenCalledTimes(1);
    const cacheCd = await triggerSelfHeal('corrupted_derived_caches');
    expect(cacheCd.reason).toBe('cooldown');

    // 7. startup_crash_safe_mode (max 1)
    const sm1 = await triggerSelfHeal('startup_crash_safe_mode');
    expect(sm1.succeeded).toBe(true);
    expect(isSafeModeActive()).toBe(true);
    const sm2 = await triggerSelfHeal('startup_crash_safe_mode');
    expect(sm2.reason).toBe('max_attempts');

    const healLogs = getLogEntries({ module: 'selfHeal' });
    expect(healLogs.some((e) => e.code === 'HEALER_SUCCEEDED')).toBe(true);
    expect(healLogs.some((e) => e.code === 'HEALER_COOLDOWN')).toBe(true);
    expect(healLogs.some((e) => e.code === 'HEALER_MAX_ATTEMPTS')).toBe(true);
  });

  it('retries failed autosave with 2s / 10s / 60s backoff, then shows banner, and resets on success', async () => {
    expect(AUTOSAVE_BACKOFF_MS).toEqual([2_000, 10_000, 60_000]);
    expect(getAutosaveBackoffDelayMs(0)).toBe(2_000);
    expect(getAutosaveBackoffDelayMs(1)).toBe(10_000);
    expect(getAutosaveBackoffDelayMs(2)).toBe(60_000);

    const retryAutosave = vi.fn(() => false);
    const showBanner = vi.fn();
    registerSelfHealHandlers({
      retryAutosave,
      showAutosaveFailureBanner: showBanner,
    });

    const d1 = scheduleAutosaveRetryTimer(retryAutosave);
    expect(d1).toBe(2_000);
    fakeNow += 2_000;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(retryAutosave).toHaveBeenCalledTimes(1);
    expect(showBanner).not.toHaveBeenCalled();

    const d2 = scheduleAutosaveRetryTimer(retryAutosave);
    expect(d2).toBe(10_000);
    fakeNow += 10_000;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(retryAutosave).toHaveBeenCalledTimes(2);
    expect(showBanner).not.toHaveBeenCalled();

    const d3 = scheduleAutosaveRetryTimer(retryAutosave);
    expect(d3).toBe(60_000);
    fakeNow += 60_000;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(retryAutosave).toHaveBeenCalledTimes(3);
    expect(showBanner).toHaveBeenCalledTimes(1);

    // Further failure hits max attempts and keeps banner shown
    const afterMax = await handleAutosaveFailureWithBackoff();
    expect(afterMax.reason).toBe('max_attempts');
    expect(showBanner).toHaveBeenCalledTimes(2);

    recordAutosaveSuccess();
    expect(scheduleAutosaveRetryTimer(retryAutosave)).toBe(2_000);
  });

  it('triggers Safe mode after 3 crashes within 5 minutes, pauses heavy blocks, and exits cleanly', () => {
    // Old crash outside 5-minute window does not count
    recordStartupCrash(fakeNow - 10 * 60 * 1000);
    expect(isSafeModeActive()).toBe(false);

    recordStartupCrash(fakeNow);
    expect(isSafeModeActive()).toBe(false);
    recordStartupCrash(fakeNow + 30_000);
    expect(isSafeModeActive()).toBe(false);
    const third = recordStartupCrash(fakeNow + 60_000);
    expect(third.safeMode).toBe(true);
    expect(isSafeModeActive()).toBe(true);
    expect(isHeavyBlockDisabledInSafeMode('sketch')).toBe(true);
    expect(isHeavyBlockDisabledInSafeMode('mindmap')).toBe(true);
    expect(isHeavyBlockDisabledInSafeMode('paragraph')).toBe(false);

    exitSafeMode();
    expect(isSafeModeActive()).toBe(false);
    expect(isHeavyBlockDisabledInSafeMode('sketch')).toBe(false);
  });
});

describe('Part 1 — BlockErrorBoundary preserves raw text', () => {
  it('renders rawText placeholder and logs BLOCK_RENDER_CRASH when a child throws', async () => {
    await resetAppLogForTests();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const raw = ':::sketch\n{"nodes":[{"id":"preserve-me"}]}\n:::';
    const CrashChild = () => {
      throw new Error('Render boom');
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root: Root = createRoot(container);
    try {
      await act(async () => {
        root.render(
          <BlockErrorBoundary label="Jeevan Draw" rawText={raw}>
            <CrashChild />
          </BlockErrorBoundary>
        );
      });
      expect(container.textContent).toContain('Could not render Jeevan Draw');
      expect(container.textContent).toContain('preserve-me');
      expect(
        getLogEntries({ module: 'block' }).some(
          (e) => e.code === 'BLOCK_RENDER_CRASH'
        )
      ).toBe(true);
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      consoleSpy.mockRestore();
    }
  });
});

describe('Part 1 — selfTest and DiagnosticsPanel', () => {
  beforeEach(async () => {
    localStorage.clear();
    await resetAppLogForTests();
    resetSelfHealForTests();
  });

  it('passes all 9 checks in jsdom + fake-indexeddb and catches deliberate failures', async () => {
    const passReport = await runSelfTest({ isSyncLockFree: () => true });
    expect(passReport.passed).toBe(true);
    expect(passReport.passedCount).toBe(9);
    expect(passReport.totalCount).toBe(9);

    const failReport = await runSelfTest({
      forceFailCheckId: 'snapshot_readback',
    });
    expect(failReport.passed).toBe(false);
    expect(
      failReport.checks.find((c) => c.id === 'snapshot_readback')?.ok
    ).toBe(false);

    const stuckReport = await runSelfTest({ isSyncLockFree: () => false });
    expect(stuckReport.passed).toBe(false);
    expect(stuckReport.checks.find((c) => c.id === 'sync_lock_free')?.ok).toBe(
      false
    );

    const geminiText = formatGeminiDiagnosticReport({
      appVersion: '3.4.11',
      platform: 'web-test',
      selfTest: failReport,
      logs: getLogEntries(),
    });
    expect(geminiText).toContain(
      'diagnose and fix this issue in my JivanLekh app'
    );
    expect(geminiText).toContain('3.4.11');
    expect(geminiText).toContain('web-test');
    expect(geminiText).toContain('[FAIL] snapshot_readback');
  }, 20_000);

  it('schedules auto self-test on first run, version change, and weekly interval', () => {
    const t0 = 1_700_000_000_000;
    expect(shouldRunAutoSelfTest('3.4.11', t0)).toEqual({
      shouldRun: true,
      reason: 'never_run',
    });

    recordSelfTestReport(
      {
        ranAt: t0,
        passed: true,
        passedCount: 9,
        totalCount: 9,
        durationMs: 120,
        checks: [],
      },
      '3.4.11'
    );

    expect(shouldRunAutoSelfTest('3.4.11', t0 + 1000)).toEqual({
      shouldRun: false,
      reason: null,
    });
    expect(shouldRunAutoSelfTest('3.4.12', t0 + 1000)).toEqual({
      shouldRun: true,
      reason: 'version_change',
    });
    expect(
      shouldRunAutoSelfTest('3.4.11', t0 + SELF_TEST_WEEKLY_INTERVAL_MS + 1)
    ).toEqual({
      shouldRun: true,
      reason: 'weekly',
    });
  });

  it('renders DiagnosticsPanel, filters logs, and displays Safe mode exit button', async () => {
    appLog.info('sync', 'SYNC_OK', 'Synced cleanly');
    appLog.error('storage', 'STORAGE_FAILURE', 'Disk full');

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root: Root = createRoot(container);
    try {
      await act(async () => {
        root.render(<DiagnosticsPanel isSyncLockFree={() => true} />);
      });
      expect(container.textContent).toContain('Nothing is ever sent automatically.');
      expect(container.textContent).toContain('Copy report for Gemini');
      expect(container.textContent).toContain('SYNC_OK');
      expect(container.textContent).toContain('STORAGE_FAILURE');

      const levelSelect = container.querySelector(
        'select[aria-label="Filter logs by level"]'
      ) as HTMLSelectElement;
      await act(async () => {
        levelSelect.value = 'error';
        levelSelect.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(container.textContent).toContain('STORAGE_FAILURE');
      expect(container.textContent).not.toContain('SYNC_OK');
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });
});
