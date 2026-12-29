// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { DiagnosticsPanel } from '../../components/DiagnosticsPanel';
import { SpeedTestPanel } from '../../components/SpeedTestPanel';
import {
  clearIssueEvents,
  getIssueEvents,
  recordBreadcrumb,
  resetAppLogForTests,
} from '../appLog';
import { buildIssueReport } from '../issueReport';
import {
  classifySpeedStatus,
  formatSpeedTestSection,
  setLastSpeedTestReport,
  SPEED_TEST_BUSY_TEXT,
  SPEED_TEST_WARNING_TEXT,
  type SpeedTestReport,
} from '../speedTestTypes';
import {
  buildMixedPasteFixture,
  runDeviceSpeedTest,
  SpeedTestCancelledError,
} from '../speedTestRunner';

function snapshotLocalStorage(): Record<string, string | null> {
  const snap: Record<string, string | null> = {};
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const k = window.localStorage.key(i);
    if (k !== null) {
      snap[k] = window.localStorage.getItem(k);
    }
  }
  return snap;
}

describe('PART 1C — Device speed test (isolated scratch workspace)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    window.localStorage.clear();
    await clearIssueEvents();
    resetAppLogForTests();
    setLastSpeedTestReport(null);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    document.querySelectorAll('[data-speed-test-scratch="true"]').forEach((n) => n.remove());
    setLastSpeedTestReport(null);
    vi.restoreAllMocks();
  });

  it('classifies status colors strictly (<100ms green, 100-300ms amber, >300ms red)', () => {
    expect(classifySpeedStatus(0)).toBe('green');
    expect(classifySpeedStatus(99.9)).toBe('green');
    expect(classifySpeedStatus(100)).toBe('amber');
    expect(classifySpeedStatus(300)).toBe('amber');
    expect(classifySpeedStatus(300.1)).toBe('red');
    expect(classifySpeedStatus(950)).toBe('red');
  });

  it('builds mixed paste fixtures with checklists, bullets, numbered lists, headings, code, and links', () => {
    const fixture20k = buildMixedPasteFixture(20 * 1024);
    expect(fixture20k.length).toBeGreaterThanOrEqual(20 * 1024);
    expect(fixture20k).toContain('- [ ] Checklist item');
    expect(fixture20k).toContain('- Bullet point');
    expect(fixture20k).toContain('1. Numbered step');
    expect(fixture20k).toContain('## Section heading');
    expect(fixture20k).toContain('```js');
    expect(fixture20k).toContain('](https://example.com/');
  });

  it('formats the Copy report Speed test section with DD-MM-YYYY HH:MM, hardware info, and numbers only (no note text)', () => {
    const secretNoteTitle = 'TOP_SECRET_USER_NOTE_XYZ_999';
    const ranAt = new Date(2026, 11, 25, 14, 7, 0).getTime();
    const report: SpeedTestReport = {
      ranAt,
      cpuCores: 4,
      deviceMemoryGb: 8,
      perfLite: true,
      totalDurationMs: 18200,
      scenarios: [
        {
          id: 'paste_20kb',
          label: 'Paste 20 KB mixed fixture',
          status: 'green',
          cold: {
            paintMs: 42.3,
            longTaskCount: 0,
            longTaskMaxMs: 0,
            longTaskTotalMs: 0,
            inputDelayMs: 4.1,
            heapUsedBytes: 42 * 1024 * 1024,
          },
          warm: {
            paintMs: 28.4,
            longTaskCount: 0,
            longTaskMaxMs: 0,
            longTaskTotalMs: 0,
            inputDelayMs: 2.5,
            heapUsedBytes: 44 * 1024 * 1024,
          },
        },
        {
          id: 'list_5000',
          label: 'Note list 5,000 (scroll, search, sort, view)',
          status: 'amber',
          cold: {
            paintMs: 155.2,
            longTaskCount: 2,
            longTaskMaxMs: 120.5,
            longTaskTotalMs: 180.4,
            inputDelayMs: 12.2,
            heapUsedBytes: 68 * 1024 * 1024,
          },
          warm: {
            paintMs: 88.6,
            longTaskCount: 1,
            longTaskMaxMs: 65.1,
            longTaskTotalMs: 65.1,
            inputDelayMs: 6.0,
            heapUsedBytes: 70 * 1024 * 1024,
          },
        },
      ],
    };

    const section = formatSpeedTestSection(report);
    expect(section).toContain('== Speed test ==');
    expect(section).toContain('date: 25-12-2026 14:07');
    expect(section).toContain('cpu_cores: 4');
    expect(section).toContain('device_memory_gb: 8');
    expect(section).toContain('perf_lite: on');
    expect(section).toContain(
      '- paste_20kb: cold_paint=42.3ms warm_paint=28.4ms long_tasks=0/0 longest=0/0ms total=0/0ms input_delay=2.5ms heap_mb=44.0'
    );
    expect(section).toContain(
      '- list_5000: cold_paint=155.2ms warm_paint=88.6ms long_tasks=2/1 longest=120.5/65.1ms total=180.4/65.1ms input_delay=6ms heap_mb=70.0'
    );

    const fullReport = buildIssueReport({
      range: '5m',
      speedTest: report,
      env: {
        appVersion: '3.4.12',
        now: ranAt + 1000,
        notesCount: 3,
        journalCount: 1,
        perfLite: true,
      },
    });
    expect(fullReport).toContain('== Speed test ==');
    expect(fullReport).toContain('date: 25-12-2026 14:07');
    expect(fullReport).not.toContain(secretNoteTitle);
    expect(fullReport).not.toContain('Checklist item');
    expect(fullReport).not.toContain('Synthetic note body');
  });

  it('never touches localStorage or real issue events and cleans up scratch DOM after a run', async () => {
    window.localStorage.setItem('jivanlekh_workspace_v1', '{"sentinel":"real-user-data"}');
    window.localStorage.setItem('jivanlekh_custom_flag', 'keep-me');
    const storageBefore = snapshotLocalStorage();
    recordBreadcrumb('before-speed-test', 'test');
    const eventsBefore = getIssueEvents().length;

    const report = await runDeviceSpeedTest({
      perfLite: false,
      syntheticListCount: 40,
      syntheticJournalCount: 40,
    });

    expect(report.scenarios.map((s) => s.id)).toEqual([
      'paste_20kb',
      'paste_100kb',
      'edit_60kb',
      'typing_debounced_60kb',
      'list_5000',
      'journal_5000',
      'backup_serialize',
      'autosave_1mb',
    ]);
    expect(snapshotLocalStorage()).toEqual(storageBefore);
    expect(getIssueEvents().length).toBe(eventsBefore);
    expect(document.querySelectorAll('[data-speed-test-scratch="true"]').length).toBe(0);

    // Issue recording must be restored after completion
    recordBreadcrumb('after-speed-test', 'test');
    expect(getIssueEvents().length).toBe(eventsBefore + 1);
  }, 20_000);

  it('cleans up scratch DOM and restores issue recording after cancel', async () => {
    const controller = new AbortController();
    const eventsBefore = getIssueEvents().length;

    await expect(
      runDeviceSpeedTest({
        signal: controller.signal,
        syntheticListCount: 20,
        syntheticJournalCount: 20,
        onBeforeScenario: (id) => {
          if (id === 'paste_100kb') {
            controller.abort();
          }
        },
      })
    ).rejects.toBeInstanceOf(SpeedTestCancelledError);

    expect(document.querySelectorAll('[data-speed-test-scratch="true"]').length).toBe(0);
    recordBreadcrumb('after-cancel', 'test');
    expect(getIssueEvents().length).toBe(eventsBefore + 1);
  });

  it('cleans up scratch DOM and restores issue recording after an error', async () => {
    const eventsBefore = getIssueEvents().length;

    await expect(
      runDeviceSpeedTest({
        syntheticListCount: 20,
        syntheticJournalCount: 20,
        onBeforeScenario: (id) => {
          if (id === 'edit_60kb') {
            throw new Error('simulated boom');
          }
        },
      })
    ).rejects.toThrow('simulated boom');

    expect(document.querySelectorAll('[data-speed-test-scratch="true"]').length).toBe(0);
    recordBreadcrumb('after-error', 'test');
    expect(getIssueEvents().length).toBe(eventsBefore + 1);
  });

  it('shows the exact warning before starting and blocks execution while sync or backup is running', async () => {
    const onReportChange = vi.fn();
    const onCloseConfirm = vi.fn();

    await act(async () => {
      root.render(
        <SpeedTestPanel
          perfLite={false}
          isSyncLockFree={() => false}
          report={null}
          onReportChange={onReportChange}
          showConfirm={true}
          onCloseConfirm={onCloseConfirm}
        />
      );
    });

    expect(container.textContent).toContain(SPEED_TEST_WARNING_TEXT);
    const startBtn = container.querySelector<HTMLButtonElement>('[data-testid="speed-test-start-btn"]')!;
    await act(async () => {
      startBtn.click();
    });
    expect(container.querySelector('[data-testid="speed-test-status"]')?.textContent).toContain(
      SPEED_TEST_BUSY_TEXT
    );
    expect(onReportChange).not.toHaveBeenCalled();

    // Backup-in-flight check
    window.localStorage.setItem('jl_scheduled_backup_inflight_v1', '{"startedAt":1}');
    await act(async () => {
      root.render(
        <SpeedTestPanel
          perfLite={false}
          isSyncLockFree={() => true}
          report={null}
          onReportChange={onReportChange}
          showConfirm={true}
          onCloseConfirm={onCloseConfirm}
        />
      );
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="speed-test-start-btn"]')!.click();
    });
    expect(container.querySelector('[data-testid="speed-test-status"]')?.textContent).toContain(
      SPEED_TEST_BUSY_TEXT
    );
    expect(onReportChange).not.toHaveBeenCalled();
  });

  it('renders Run speed test button inside DiagnosticsPanel without auto-running', async () => {
    await act(async () => {
      root.render(
        <DiagnosticsPanel
          isSyncLockFree={() => true}
          issueEnv={{ notesCount: 5, journalCount: 2, perfLite: false }}
        />
      );
    });

    const btn = container.querySelector<HTMLButtonElement>(
      '[data-testid="diagnostics-run-speed-test-btn"]'
    );
    expect(btn).not.toBeNull();
    expect(btn?.textContent).toContain('Run speed test');
    // Must not show results or auto-run before user clicks
    expect(container.querySelector('[data-testid="speed-test-results"]')).toBeNull();
    expect(container.querySelector('[data-testid="speed-test-warning"]')).toBeNull();
  });
});
