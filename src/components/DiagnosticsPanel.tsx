import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Flag,
  Gauge,
  Play,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { APP_VERSION } from '../lib/appConfig';
import {
  formatDateTime,
  formatFilenameDateStamp,
} from '../lib/dateFormat';
import {
  clearAppLogs,
  clearIssueEvents,
  detectAppPlatform,
  exportAppLogsJson,
  getAppLogStats,
  getIssueEvents,
  getIssueRingStats,
  getLogEntries,
  getLogModules,
  loadAppLogsFromDb,
  loadIssueEventsFromDb,
  subscribeAppLogs,
  type AppLogEntry,
  type LogLevel,
} from '../lib/appLog';
import {
  exitSafeMode,
  isSafeModeActive,
  subscribeSafeMode,
} from '../lib/selfHeal';
import {
  formatGeminiDiagnosticReport,
  getLastSelfTestReport,
  recordSelfTestReport,
  runSelfTest,
  type SelfTestReport,
} from '../lib/selfTest';
import type { IssueReportRange } from '../lib/issueReport';
import {
  getLastSpeedTestReport,
  type SpeedTestReport,
} from '../lib/speedTestTypes';

export const PERF_LITE_HINT_DISMISSED_KEY = 'jl_perf_lite_hint_dismissed';
export const LONG_TASK_HINT_THRESHOLD = 5;

export function countSessionLongTasks(): number {
  let count = 0;
  for (const ev of getIssueEvents()) {
    if (
      ev.kind === 'slow' &&
      (ev.code === 'SLOW_LONGTASK' || (typeof ev.ms === 'number' && ev.ms > 50))
    ) {
      count += 1;
    }
  }
  return count;
}

const MarkMomentModal = lazy(() =>
  import('./MarkMomentModal').then((m) => ({ default: m.MarkMomentModal }))
);

const SpeedTestPanel = lazy(() =>
  import('./SpeedTestPanel').then((m) => ({ default: m.SpeedTestPanel }))
);

const LEVEL_OPTIONS: Array<LogLevel | 'all'> = [
  'all',
  'debug',
  'info',
  'warn',
  'error',
];

const LEVEL_BADGE_CLASSES: Record<LogLevel, string> = {
  debug: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  info: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  warn: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  error: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(ms: number): string {
  return formatDateTime(ms, { seconds: true });
}

export interface DiagnosticsPanelProps {
  isSyncLockFree?: () => boolean;
  onSelfTestCompleted?: (report: SelfTestReport) => void;
  onEnablePerfLite?: () => void;
  issueEnv?: {
    notesCount?: number;
    journalCount?: number;
    perfLite?: boolean;
    syncState?: string;
    backupState?: string;
  };
}

export function DiagnosticsPanel({
  isSyncLockFree,
  onSelfTestCompleted,
  onEnablePerfLite,
  issueEnv,
}: DiagnosticsPanelProps) {
  const [levelFilter, setLevelFilter] = useState<LogLevel | 'all'>('all');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [entries, setEntries] = useState<AppLogEntry[]>(() =>
    getLogEntries({ limit: 200 })
  );
  const [modules, setModules] = useState<string[]>(() => getLogModules());
  const [stats, setStats] = useState(() => getAppLogStats());
  const [issueStats, setIssueStats] = useState(() => getIssueRingStats());
  const [reportRange, setReportRange] = useState<IssueReportRange>('5m');
  const [copiedIssueReport, setCopiedIssueReport] = useState(false);
  const [markModalOpen, setMarkModalOpen] = useState(false);
  const [speedTestOpen, setSpeedTestOpen] = useState(false);
  const [speedTestConfirm, setSpeedTestConfirm] = useState(false);
  const [speedTestReport, setSpeedTestReport] = useState<SpeedTestReport | null>(
    () => getLastSpeedTestReport()
  );
  const [selfTestReport, setSelfTestReport] = useState<SelfTestReport | null>(
    () => getLastSelfTestReport()
  );
  const [runningSelfTest, setRunningSelfTest] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [safeMode, setSafeMode] = useState<boolean>(() => isSafeModeActive());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [longTaskCount, setLongTaskCount] = useState<number>(() => countSessionLongTasks());
  const [perfHintDismissed, setPerfHintDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(PERF_LITE_HINT_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  const platform = useMemo(() => detectAppPlatform(), []);

  useEffect(() => {
    const syncLogs = () => {
      setEntries(
        getLogEntries({
          level: levelFilter,
          module: moduleFilter,
          limit: 200,
        })
      );
      setModules(getLogModules());
      setStats(getAppLogStats());
      setIssueStats(getIssueRingStats());
      setLongTaskCount(countSessionLongTasks());
    };
    void loadAppLogsFromDb().then(syncLogs);
    void loadIssueEventsFromDb().then(() => {
      setIssueStats(getIssueRingStats());
      setLongTaskCount(countSessionLongTasks());
    });
    syncLogs();
    return subscribeAppLogs(syncLogs);
  }, [levelFilter, moduleFilter]);

  useEffect(() => {
    setSafeMode(isSafeModeActive());
    return subscribeSafeMode((active) => setSafeMode(active));
  }, []);

  const handleRunSelfTest = async () => {
    if (runningSelfTest) return;
    setRunningSelfTest(true);
    setStatusMessage(null);
    try {
      const report = await runSelfTest({ isSyncLockFree });
      recordSelfTestReport(report, APP_VERSION);
      setSelfTestReport(report);
      onSelfTestCompleted?.(report);
      setStatusMessage(
        report.passed
          ? `Self-test passed (${report.passedCount}/${report.totalCount}).`
          : `Self-test found ${report.totalCount - report.passedCount} issue(s).`
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to complete self-test.'
      );
    } finally {
      setRunningSelfTest(false);
    }
  };

  const handleCopyReport = async () => {
    const reportText = formatGeminiDiagnosticReport({
      appVersion: APP_VERSION,
      platform,
      selfTest: selfTestReport,
      logs: getLogEntries({ limit: 200 }),
    });
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reportText);
        setCopiedReport(true);
        setStatusMessage('Redacted diagnostic report copied.');
        window.setTimeout(() => setCopiedReport(false), 1800);
      } else {
        setStatusMessage('Clipboard unavailable. Use Export log file instead.');
      }
    } catch {
      setStatusMessage('Could not copy report. Use Export log file instead.');
    }
  };

  const handleExportLogs = () => {
    try {
      const json = exportAppLogsJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jivanlekh-logs-v${APP_VERSION}-${formatFilenameDateStamp()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusMessage('Log file exported.');
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to export log file.'
      );
    }
  };

  const handleCopyIssueReport = async () => {
    try {
      const { buildIssueReport, collectRuntimeStorageInfo } = await import(
        '../lib/issueReport'
      );
      const storageInfo = await collectRuntimeStorageInfo();
      const reportText = buildIssueReport({
        range: reportRange,
        speedTest: speedTestReport ?? getLastSpeedTestReport(),
        env: {
          appVersion: APP_VERSION,
          perfLite: issueEnv?.perfLite ?? false,
          notesCount: issueEnv?.notesCount ?? 0,
          journalCount: issueEnv?.journalCount ?? 0,
          syncState: issueEnv?.syncState ?? 'none',
          backupState: issueEnv?.backupState ?? 'none',
          storageUsedBytes: storageInfo.storageUsedBytes,
          storageQuotaBytes: storageInfo.storageQuotaBytes,
        },
      });
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(reportText);
        setCopiedIssueReport(true);
        setStatusMessage(`Compact report copied (${formatBytes(new TextEncoder().encode(reportText).length)}).`);
        window.setTimeout(() => setCopiedIssueReport(false), 1800);
      } else {
        setStatusMessage('Clipboard unavailable. Use Export log file instead.');
      }
    } catch {
      setStatusMessage('Could not copy report.');
    }
  };

  const handleClearLogs = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      await Promise.all([clearAppLogs(), clearIssueEvents()]);
      setEntries([]);
      setModules([]);
      setStats(getAppLogStats());
      setIssueStats(getIssueRingStats());
      setStatusMessage('Logs cleared.');
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to clear logs.'
      );
    } finally {
      setClearing(false);
    }
  };

  const showLowEndHint =
    !perfHintDismissed &&
    !(issueEnv?.perfLite ?? false) &&
    longTaskCount >= LONG_TASK_HINT_THRESHOLD;

  return (
    <div className="space-y-4 w-full min-w-0">
      {showLowEndHint && (
        <div
          role="status"
          data-testid="perf-lite-low-end-hint"
          className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex items-center justify-between gap-3 flex-wrap"
        >
          <p className="text-xs font-semibold text-amber-900 dark:text-amber-100">
            App feels slow? Try Performance Lite
          </p>
          <div className="flex items-center gap-2">
            {onEnablePerfLite && (
              <button
                type="button"
                data-testid="perf-lite-hint-enable"
                onClick={() => {
                  onEnablePerfLite();
                  setPerfHintDismissed(true);
                  try {
                    window.localStorage.setItem(PERF_LITE_HINT_DISMISSED_KEY, '1');
                  } catch {
                    // ignore
                  }
                }}
                className="min-h-[36px] px-3 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700"
              >
                Turn on
              </button>
            )}
            <button
              type="button"
              data-testid="perf-lite-hint-dismiss"
              onClick={() => {
                setPerfHintDismissed(true);
                try {
                  window.localStorage.setItem(PERF_LITE_HINT_DISMISSED_KEY, '1');
                } catch {
                  // ignore
                }
              }}
              className="min-h-[36px] px-2.5 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-100 text-xs font-semibold"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Copyable issue report (PART 1B / 1B2 Quick Copy) */}
      <div
        data-testid="diagnostics-issue-report-card"
        className="rounded-[22px] border border-slate-200/85 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">
            Problem report
          </p>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {issueStats.count}/{issueStats.maxEvents} events
          </span>
        </div>

        <p
          data-testid="diagnostics-how-to-use"
          className="text-[12px] text-slate-600 dark:text-slate-400 leading-relaxed"
        >
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            How to use:
          </span>{' '}
          Do the thing that looks wrong, tap Mark this moment, then Copy report.
        </p>

        <button
          type="button"
          data-testid="diagnostics-copy-report-btn"
          onClick={() => void handleCopyIssueReport()}
          className="w-full min-h-[52px] px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
        >
          {copiedIssueReport ? (
            <>
              <Check className="w-4 h-4 shrink-0" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 shrink-0" />
              Copy report
            </>
          )}
        </button>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="diagnostics-mark-moment-btn"
            onClick={() => setMarkModalOpen(true)}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2"
          >
            <Flag className="w-4 h-4 shrink-0" />
            Mark this moment
          </button>
          <button
            type="button"
            data-testid="diagnostics-quick-clear-btn"
            onClick={() => void handleClearLogs()}
            disabled={clearing}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-2"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            Clear log
          </button>
        </div>

        <div
          role="radiogroup"
          aria-label="Report range"
          className="grid grid-cols-3 gap-1.5"
        >
          {(
            [
              { id: '5m', label: 'Last 5 min' },
              { id: 'last30', label: 'Last 30' },
              { id: 'all', label: 'Everything' },
            ] as const
          ).map((opt) => {
            const active = reportRange === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setReportRange(opt.id)}
                className={`min-h-[40px] px-2 rounded-xl text-[11px] font-semibold border transition-colors ${
                  active
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-[22px] border border-slate-200/85 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
        <p className="text-[13px] font-medium text-slate-900 dark:text-slate-100">
          On-device diagnostics
        </p>
        <p className="text-[12px] text-slate-600 dark:text-slate-400 leading-relaxed">
          Logs redact note titles, content, tags, keys, passphrases, tokens, emails, filenames, and URL queries.{' '}
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            Nothing is ever sent automatically.
          </span>
        </p>
        <div className="flex flex-wrap gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 pt-1">
          <span>v{APP_VERSION}</span>
          <span>·</span>
          <span>{platform}</span>
          <span>·</span>
          <span>
            {stats.count}/{stats.maxEntries} entries ({formatBytes(stats.bytes)} / {formatBytes(stats.maxBytes)})
          </span>
        </div>
      </div>

      {safeMode && (
        <div className="rounded-[22px] border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-[13px] font-semibold text-amber-900 dark:text-amber-200">
                Safe mode is active
              </p>
              <p className="text-[12px] text-amber-800 dark:text-amber-300">
                Heavy blocks are paused and the editor is read-only to protect your notes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => exitSafeMode()}
            className="min-h-[44px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shrink-0 transition-opacity active:opacity-85 motion-reduce:transition-none"
          >
            Exit safe mode
          </button>
        </div>
      )}

      {/* Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => void handleRunSelfTest()}
          disabled={runningSelfTest}
          className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-opacity active:opacity-90 motion-reduce:transition-none"
        >
          <Play className="w-4 h-4 shrink-0" />
          {runningSelfTest ? 'Running self-test…' : 'Run self-test'}
        </button>

        <button
          type="button"
          onClick={() => void handleCopyReport()}
          className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-opacity active:opacity-85 motion-reduce:transition-none"
        >
          {copiedReport ? (
            <>
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              Copied report
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 shrink-0" />
              Copy report for Gemini
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleExportLogs}
          className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-opacity active:opacity-85 motion-reduce:transition-none"
        >
          <Download className="w-4 h-4 shrink-0" />
          Export log file
        </button>

        <button
          type="button"
          onClick={() => void handleClearLogs()}
          disabled={clearing}
          className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-opacity active:opacity-85 motion-reduce:transition-none"
        >
          <Trash2 className="w-4 h-4 shrink-0" />
          {clearing ? 'Clearing…' : 'Clear logs'}
        </button>
      </div>

      {statusMessage && (
        <p
          role="status"
          className="px-3 text-xs text-slate-600 dark:text-slate-300"
        >
          {statusMessage}
        </p>
      )}

      {/* Device speed test (PART 1C — lazy-loaded, isolated scratch data) */}
      <div
        data-testid="diagnostics-speed-test-card"
        className="rounded-[22px] border border-slate-200/85 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">
              Device speed test
            </p>
            <p className="text-[12px] text-slate-600 dark:text-slate-400">
              Measures real browser speed on isolated scratch data. Your notes are not touched.
            </p>
          </div>
          <button
            type="button"
            data-testid="diagnostics-run-speed-test-btn"
            onClick={() => {
              setSpeedTestOpen(true);
              setSpeedTestConfirm(true);
            }}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0"
          >
            <Gauge className="w-4 h-4 shrink-0" />
            Run speed test
          </button>
        </div>

        {(speedTestOpen || (speedTestReport && speedTestReport.scenarios.length > 0)) && (
          <Suspense
            fallback={
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Loading speed test…
              </p>
            }
          >
            <SpeedTestPanel
              perfLite={issueEnv?.perfLite ?? false}
              isSyncLockFree={isSyncLockFree}
              report={speedTestReport}
              onReportChange={setSpeedTestReport}
              showConfirm={speedTestConfirm}
              onCloseConfirm={() => setSpeedTestConfirm(false)}
            />
          </Suspense>
        )}
      </div>

      {/* Self-test results */}
      <div className="space-y-1.5">
        <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Self-test results
        </p>
        <div className="rounded-[22px] border border-slate-200/85 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80">
          {!selfTestReport ? (
            <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
              No self-test has been run in this session yet. Tap “Run self-test” to verify storage, IndexedDB, crypto, snapshots, and autosave.
            </div>
          ) : (
            <>
              <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {selfTestReport.passed ? 'All checks passed' : 'Issues detected'} ({selfTestReport.passedCount}/{selfTestReport.totalCount})
                </span>
                <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {Math.round(selfTestReport.durationMs)} ms
                </span>
              </div>
              {selfTestReport.checks.map((check) => (
                <div
                  key={check.id}
                  className="px-4 py-3 flex items-start gap-2.5 text-xs"
                >
                  {check.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {check.name}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {Math.round(check.durationMs)} ms
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                      {check.detail}
                    </p>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Logs viewer */}
      <div className="space-y-1.5">
        <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Logs viewer (latest 200)
        </p>
        <div className="rounded-[22px] border border-slate-200/85 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-3 border-b border-slate-100 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Minimum level
              <select
                value={levelFilter}
                onChange={(e) =>
                  setLevelFilter(e.target.value as LogLevel | 'all')
                }
                aria-label="Filter logs by level"
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                {LEVEL_OPTIONS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl === 'all' ? 'All levels' : lvl.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Module
              <select
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
                aria-label="Filter logs by module"
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">All modules</option>
                {modules.map((mod) => (
                  <option key={mod} value={mod}>
                    {mod}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {entries.length === 0 ? (
            <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
              No log entries match the current filter.
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
              {[...entries].reverse().map((entry) => (
                <div key={entry.id} className="px-3.5 py-2.5 text-xs space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold uppercase ${LEVEL_BADGE_CLASSES[entry.level]}`}
                    >
                      {entry.level}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      [{entry.module}]
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-slate-800 dark:text-slate-200">
                      {entry.code}
                    </span>
                    <span className="ml-auto font-mono text-[10px] text-slate-400 tabular-nums">
                      {formatTime(entry.time)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-700 dark:text-slate-300 break-words">
                    {entry.message}
                  </p>
                  {entry.fields && (
                    <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 break-words">
                      {JSON.stringify(entry.fields)}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Speed pass budgets (PART 2B) */}
      <div className="space-y-1.5" data-testid="diagnostics-speed-budgets">
        <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Speed pass budgets (PART 2B)
        </p>
        <div className="rounded-[22px] border border-slate-200/85 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
          {[
            { metric: 'Keystroke render (100 KB note)', before: '2.66 ms', after: '< 16 ms', budget: '< 16 ms' },
            { metric: 'Note open (5,000 notes)', before: '17.61 ms index', after: '< 100 ms', budget: '< 100 ms' },
            { metric: 'Search (5,000 notes)', before: '0.71 ms sync', after: '< 150 ms Worker', budget: '< 150 ms' },
            { metric: 'Sort (5,000 notes)', before: '0.27 ms', after: '< 50 ms', budget: '< 50 ms' },
            { metric: 'Journal open (5,000 entries)', before: '0.88 ms groups', after: '< 100 ms', budget: '< 100 ms' },
            { metric: 'Main bundle (index-*.js)', before: '724.5 KB', after: '686.5 KB', budget: '<= 686.5 KB' },
          ].map((row) => (
            <div key={row.metric} className="px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                  {row.metric}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  Before: {row.before} · Budget: {row.budget}
                </p>
              </div>
              <span className="shrink-0 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {row.after}
              </span>
            </div>
          ))}
        </div>
      </div>

      {markModalOpen && (
        <Suspense fallback={null}>
          <MarkMomentModal
            open={markModalOpen}
            onClose={() => setMarkModalOpen(false)}
            onSaved={(msg) => {
              setIssueStats(getIssueRingStats());
              setStatusMessage(msg);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
