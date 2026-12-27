import { useEffect, useRef, useState } from 'react';
import { Gauge, Play, Square, AlertTriangle } from 'lucide-react';
import { formatDateTime } from '../lib/dateFormat';
import {
  setLastSpeedTestReport,
  SPEED_TEST_BUSY_TEXT,
  SPEED_TEST_WARNING_TEXT,
  type SpeedTestReport,
  type SpeedTestStatus,
} from '../lib/speedTestTypes';
import {
  isScheduledBackupInFlight,
  runDeviceSpeedTest,
  SpeedTestCancelledError,
  type SpeedTestProgress,
} from '../lib/speedTestRunner';

const STATUS_DOT_CLASS: Record<SpeedTestStatus, string> = {
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  red: 'bg-rose-500',
};

const STATUS_TEXT_CLASS: Record<SpeedTestStatus, string> = {
  green: 'text-emerald-700 dark:text-emerald-300',
  amber: 'text-amber-700 dark:text-amber-300',
  red: 'text-rose-700 dark:text-rose-300',
};

function formatMs(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return `${Math.round(val)} ms`;
}

export interface SpeedTestPanelProps {
  perfLite: boolean;
  isSyncLockFree?: () => boolean;
  report: SpeedTestReport | null;
  onReportChange: (report: SpeedTestReport | null) => void;
  onCloseConfirm: () => void;
  showConfirm: boolean;
}

export function SpeedTestPanel({
  perfLite,
  isSyncLockFree,
  report,
  onReportChange,
  onCloseConfirm,
  showConfirm,
}: SpeedTestPanelProps) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<SpeedTestProgress | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const isBusy = () => {
    const syncBusy = isSyncLockFree ? !isSyncLockFree() : false;
    const backupBusy = isScheduledBackupInFlight();
    return syncBusy || backupBusy;
  };

  const handleStart = async () => {
    if (running) return;
    if (isBusy()) {
      setMessage(SPEED_TEST_BUSY_TEXT);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setProgress(null);
    setMessage(null);

    try {
      const nextReport = await runDeviceSpeedTest({
        signal: controller.signal,
        perfLite,
        onProgress: (p) => setProgress(p),
      });
      setLastSpeedTestReport(nextReport);
      onReportChange(nextReport);
      onCloseConfirm();
      setMessage(
        `Speed test finished in ${(nextReport.totalDurationMs / 1000).toFixed(1)} s. Included in Copy report.`
      );
    } catch (err) {
      if (err instanceof SpeedTestCancelledError || controller.signal.aborted) {
        setMessage('Speed test cancelled. Scratch data cleaned up.');
      } else {
        setMessage(
          err instanceof Error
            ? `Speed test stopped: ${err.message}`
            : 'Speed test failed. Scratch data cleaned up.'
        );
      }
    } finally {
      abortRef.current = null;
      setRunning(false);
      setProgress(null);
    }
  };

  const handleCancel = () => {
    if (running) {
      abortRef.current?.abort();
    } else {
      setMessage(null);
      onCloseConfirm();
    }
  };

  return (
    <div className="space-y-3" data-testid="speed-test-panel">
      {(showConfirm || running) && (
        <div
          role="status"
          data-testid="speed-test-warning"
          className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2.5"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-900 dark:text-amber-100 leading-relaxed">
              {SPEED_TEST_WARNING_TEXT}
            </p>
          </div>

          {running && progress && (
            <p
              data-testid="speed-test-progress"
              className="text-[11px] font-mono text-amber-800 dark:text-amber-200 tabular-nums"
            >
              {progress.index}/{progress.total} · {progress.label} ({progress.phase}) ·{' '}
              {(progress.elapsedMs / 1000).toFixed(1)} s
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!running && (
              <button
                type="button"
                data-testid="speed-test-start-btn"
                onClick={() => void handleStart()}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Play className="w-3.5 h-3.5 shrink-0" />
                Start speed test
              </button>
            )}
            <button
              type="button"
              data-testid="speed-test-cancel-btn"
              onClick={handleCancel}
              className="min-h-[44px] px-4 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-100 text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <Square className="w-3.5 h-3.5 shrink-0" />
              Cancel
            </button>
          </div>
        </div>
      )}

      {message && (
        <p
          role="status"
          data-testid="speed-test-status"
          className="text-xs text-slate-600 dark:text-slate-300"
        >
          {message}
        </p>
      )}

      {report && report.scenarios.length > 0 && (
        <div
          data-testid="speed-test-results"
          className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto"
        >
          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-sans font-semibold text-slate-800 dark:text-slate-200">
              <Gauge className="w-3.5 h-3.5 shrink-0" />
              {formatDateTime(report.ranAt, { timeFormat: '24h', seconds: false })}
            </span>
            <span className="tabular-nums">
              {report.cpuCores ?? '?'} cores · {report.deviceMemoryGb ?? '?'} GB · Lite:{' '}
              {report.perfLite ? 'on' : 'off'}
            </span>
          </div>
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 px-3 font-semibold">Scenario</th>
                <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">Cold paint</th>
                <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">Warm paint</th>
                <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">Long tasks</th>
                <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">Longest</th>
                <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
              {report.scenarios.map((row) => (
                <tr key={row.id} data-testid={`speed-test-row-${row.id}`}>
                  <td className="py-2 px-3 font-sans font-medium text-slate-900 dark:text-slate-100">
                    <span className="inline-flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT_CLASS[row.status]}`}
                      />
                      <span>{row.label}</span>
                    </span>
                  </td>
                  <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {formatMs(row.cold.paintMs)}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {formatMs(row.warm.paintMs)}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {row.cold.longTaskCount}/{row.warm.longTaskCount}
                  </td>
                  <td
                    className={`py-2 px-2 text-right font-semibold whitespace-nowrap ${STATUS_TEXT_CLASS[row.status]}`}
                  >
                    {formatMs(row.cold.longTaskMaxMs)}/{formatMs(row.warm.longTaskMaxMs)}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {formatMs(row.cold.longTaskTotalMs)}/{formatMs(row.warm.longTaskTotalMs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
