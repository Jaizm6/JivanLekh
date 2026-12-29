import { formatDateTime } from './dateFormat';

export type SpeedTestStatus = 'green' | 'amber' | 'red';

export interface SpeedTestRunMetrics {
  paintMs: number;
  longTaskCount: number;
  longTaskMaxMs: number;
  longTaskTotalMs: number;
  inputDelayMs: number | null;
  heapUsedBytes: number | null;
}

export type SpeedTestScenarioId =
  | 'paste_20kb'
  | 'paste_100kb'
  | 'edit_60kb'
  | 'typing_debounced_60kb'
  | 'list_5000'
  | 'journal_5000'
  | 'backup_serialize'
  | 'autosave_1mb';

export interface SpeedTestScenarioResult {
  id: SpeedTestScenarioId;
  label: string;
  cold: SpeedTestRunMetrics;
  warm: SpeedTestRunMetrics;
  status: SpeedTestStatus;
}

export interface SpeedTestReport {
  ranAt: number;
  cpuCores: number | null;
  deviceMemoryGb: number | null;
  perfLite: boolean;
  scenarios: SpeedTestScenarioResult[];
  totalDurationMs: number;
  cancelled?: boolean;
  error?: string;
}

export const SPEED_TEST_WARNING_TEXT =
  'Takes about 20 seconds. The app may feel slow meanwhile. Your notes are not touched.';

export const SPEED_TEST_BUSY_TEXT =
  'A sync or backup is currently running. Wait for it to finish before running the speed test.';

export const SPEED_TEST_SCENARIO_LABELS: Record<SpeedTestScenarioId, string> = {
  paste_20kb: 'Paste 20 KB mixed fixture',
  paste_100kb: 'Paste 100 KB mixed fixture',
  edit_60kb: 'Edit 60 KB note (type, Enter, toggle, delete)',
  typing_debounced_60kb: 'Typing pause work (60 KB note)',
  list_5000: 'Note list 5,000 (scroll, search, sort, view)',
  journal_5000: 'Journal 5,000 (open & scroll)',
  backup_serialize: 'Scheduled backup serialization',
  autosave_1mb: 'Autosave 13 notes (~1 MB incremental)',
};

let lastSpeedTestReport: SpeedTestReport | null = null;

/** Keeps the latest speed test report in memory only (never written to storage). */
export function getLastSpeedTestReport(): SpeedTestReport | null {
  return lastSpeedTestReport;
}

export function setLastSpeedTestReport(report: SpeedTestReport | null): void {
  lastSpeedTestReport = report;
}

/** Green < 100 ms longest task, amber 100-300 ms, red > 300 ms. */
export function classifySpeedStatus(longestTaskMs: number): SpeedTestStatus {
  const safe = Number.isFinite(longestTaskMs) && longestTaskMs >= 0 ? longestTaskMs : 0;
  if (safe < 100) return 'green';
  if (safe <= 300) return 'amber';
  return 'red';
}

/** Phone typing/autosave thresholds: green < 50 ms, amber 50-100 ms, red > 100 ms. */
export function classifyPhoneSpeedStatus(longestTaskMs: number): SpeedTestStatus {
  const safe = Number.isFinite(longestTaskMs) && longestTaskMs >= 0 ? longestTaskMs : 0;
  if (safe < 50) return 'green';
  if (safe <= 100) return 'amber';
  return 'red';
}

function roundMs(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '0';
  return String(Math.round(value * 10) / 10);
}

function safeInt(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '0';
  return String(Math.round(value));
}

function formatHeapMb(bytes: number | null | undefined): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return null;
  return (bytes / (1024 * 1024)).toFixed(1);
}

/**
 * Formats the "Speed test" section for Copy report.
 * Strictly numeric metrics + static scenario IDs; never includes note text.
 */
export function formatSpeedTestSection(report: SpeedTestReport): string {
  const lines: string[] = [
    '== Speed test ==',
    `date: ${formatDateTime(report.ranAt, { timeFormat: '24h', seconds: false })}`,
    `cpu_cores: ${report.cpuCores !== null && Number.isFinite(report.cpuCores) ? report.cpuCores : 'unknown'}`,
    `device_memory_gb: ${report.deviceMemoryGb !== null && Number.isFinite(report.deviceMemoryGb) ? report.deviceMemoryGb : 'unknown'}`,
    `perf_lite: ${report.perfLite ? 'on' : 'off'}`,
  ];

  for (const s of report.scenarios) {
    const safeId = s.id.replace(/[^a-z0-9_]/gi, '');
    const extras: string[] = [];
    const delayVal = s.warm.inputDelayMs ?? s.cold.inputDelayMs;
    if (delayVal !== null && Number.isFinite(delayVal)) {
      extras.push(`input_delay=${roundMs(delayVal)}ms`);
    }
    const heapMb = formatHeapMb(s.warm.heapUsedBytes ?? s.cold.heapUsedBytes);
    if (heapMb !== null) {
      extras.push(`heap_mb=${heapMb}`);
    }
    lines.push(
      `- ${safeId}: cold_paint=${roundMs(s.cold.paintMs)}ms warm_paint=${roundMs(s.warm.paintMs)}ms long_tasks=${safeInt(s.cold.longTaskCount)}/${safeInt(s.warm.longTaskCount)} longest=${roundMs(s.cold.longTaskMaxMs)}/${roundMs(s.warm.longTaskMaxMs)}ms total=${roundMs(s.cold.longTaskTotalMs)}/${roundMs(s.warm.longTaskTotalMs)}ms${extras.length > 0 ? ` ${extras.join(' ')}` : ''}`
    );
  }

  return lines.join('\n');
}
