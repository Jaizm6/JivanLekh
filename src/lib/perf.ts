import { formatDateTime } from './dateFormat';

export const PERF_STORAGE_KEY = 'jl_perf';

export interface PerfTimingEntry {
  id: number;
  label: string;
  durationMs: number;
  at: number;
  detail?: string;
}

export interface PerfLongTaskEntry {
  id: number;
  name: string;
  startTime: number;
  durationMs: number;
  at: number;
}

export interface PerfLabelSummary {
  label: string;
  count: number;
  medianMs: number;
  worstMs: number;
  lastMs: number;
}

export interface PerfDiagnosticsSnapshot {
  enabled: boolean;
  longTaskSupported: boolean;
  totalRecordedTimings: number;
  slowestTimings: PerfTimingEntry[];
  byLabel: PerfLabelSummary[];
  longTasks: PerfLongTaskEntry[];
}

const MAX_TIMING_ENTRIES = 250;
const MAX_LONGTASK_ENTRIES = 100;

let nextEntryId = 1;
const recentTimings: PerfTimingEntry[] = [];
const longTasks: PerfLongTaskEntry[] = [];
let longTaskObserver: PerformanceObserver | null = null;
let layoutShiftObserver: PerformanceObserver | null = null;
let layoutShiftScore = 0;
let editorContentUpdates = 0;
let editorRootRenders = 0;
const listeners = new Set<() => void>();
let perfRenderObserver: ((component: string, id?: string) => void) | null = null;

export interface PasteStabilityMetrics {
  layoutShiftScore: number;
  editorContentUpdates: number;
  editorRootRenders: number;
}

export function getPasteStabilityMetrics(): PasteStabilityMetrics {
  return {
    layoutShiftScore: Math.round(layoutShiftScore * 10000) / 10000,
    editorContentUpdates,
    editorRootRenders,
  };
}

export function resetPasteStabilityMetrics(): void {
  layoutShiftScore = 0;
  editorContentUpdates = 0;
  editorRootRenders = 0;
}

export function recordEditorContentUpdate(): void {
  editorContentUpdates += 1;
}

export function recordEditorRootRender(): void {
  editorRootRenders += 1;
}

export function recordLayoutShift(value: number): void {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    layoutShiftScore += value;
  }
}

export function setPerfRenderObserver(
  fn: ((component: string, id?: string) => void) | null
): void {
  perfRenderObserver = fn;
}

export function notifyPerfRender(component: string, id?: string): void {
  if (perfRenderObserver) {
    perfRenderObserver(component, id);
  }
}

function notifyListeners(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function isPerfEnabled(): boolean {
  try {
    return (
      typeof localStorage !== 'undefined' &&
      localStorage.getItem(PERF_STORAGE_KEY) === '1'
    );
  } catch {
    return false;
  }
}

export function isLongTaskObserverSupported(): boolean {
  try {
    if (typeof PerformanceObserver === 'undefined') return false;
    const supported = PerformanceObserver.supportedEntryTypes;
    if (Array.isArray(supported)) {
      return supported.includes('longtask');
    }
    return true;
  } catch {
    return false;
  }
}

function stopLongTaskObserver(): void {
  if (longTaskObserver) {
    try {
      longTaskObserver.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    longTaskObserver = null;
  }
  if (layoutShiftObserver) {
    try {
      layoutShiftObserver.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    layoutShiftObserver = null;
  }
}

function startLongTaskObserver(): void {
  if (!longTaskObserver && isLongTaskObserverSupported()) {
    try {
      const observer = new PerformanceObserver((list) => {
        if (!isPerfEnabled()) return;
        const entries = list.getEntries();
        if (entries.length === 0) return;
        const now = Date.now();
        for (const entry of entries) {
          longTasks.push({
            id: nextEntryId++,
            name: entry.name || 'longtask',
            startTime: Math.round(entry.startTime * 100) / 100,
            durationMs: Math.round(entry.duration * 100) / 100,
            at: now,
          });
        }
        if (longTasks.length > MAX_LONGTASK_ENTRIES) {
          longTasks.splice(0, longTasks.length - MAX_LONGTASK_ENTRIES);
        }
        notifyListeners();
      });
      observer.observe({ entryTypes: ['longtask'] });
      longTaskObserver = observer;
    } catch {
      longTaskObserver = null;
    }
  }
  if (!layoutShiftObserver && typeof PerformanceObserver !== 'undefined') {
    try {
      const sup = PerformanceObserver.supportedEntryTypes;
      if (!Array.isArray(sup) || sup.includes('layout-shift')) {
        const obs = new PerformanceObserver((list) => {
          for (const e of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
            if (!e.hadRecentInput && typeof e.value === 'number' && e.value > 0) {
              layoutShiftScore += e.value;
            }
          }
        });
        obs.observe({ type: 'layout-shift', buffered: true });
        layoutShiftObserver = obs;
      }
    } catch {
      layoutShiftObserver = null;
    }
  }
}

export function setPerfEnabled(enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      if (enabled) {
        localStorage.setItem(PERF_STORAGE_KEY, '1');
      } else {
        localStorage.removeItem(PERF_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage errors
  }
  if (enabled) {
    startLongTaskObserver();
  } else {
    stopLongTaskObserver();
  }
  notifyListeners();
}

export function recordPerfTiming(
  label: string,
  durationMs: number,
  detail?: string
): void {
  if (!isPerfEnabled()) return;
  const rounded = Math.round(durationMs * 100) / 100;
  recentTimings.push({
    id: nextEntryId++,
    label,
    durationMs: rounded,
    at: Date.now(),
    ...(detail ? { detail } : {}),
  });
  if (recentTimings.length > MAX_TIMING_ENTRIES) {
    recentTimings.splice(0, recentTimings.length - MAX_TIMING_ENTRIES);
  }
  notifyListeners();
}

export function measure<T>(label: string, fn: () => T): T {
  if (!isPerfEnabled()) {
    return fn();
  }
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    return fn();
  } finally {
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    recordPerfTiming(label, t1 - t0);
  }
}

export async function measureAsync<T>(
  label: string,
  fn: () => Promise<T>
): Promise<T> {
  if (!isPerfEnabled()) {
    return fn();
  }
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    return await fn();
  } finally {
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    recordPerfTiming(label, t1 - t0);
  }
}

export function clearPerfDiagnostics(): void {
  recentTimings.length = 0;
  longTasks.length = 0;
  resetPasteStabilityMetrics();
  notifyListeners();
}

export function subscribePerfDiagnostics(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPerfDiagnosticsSnapshot(): PerfDiagnosticsSnapshot {
  const enabled = isPerfEnabled();
  if (enabled && !longTaskObserver) {
    startLongTaskObserver();
  }

  const slowestTimings = [...recentTimings]
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, 30);

  const grouped = new Map<string, number[]>();
  for (const entry of recentTimings) {
    let arr = grouped.get(entry.label);
    if (!arr) {
      arr = [];
      grouped.set(entry.label, arr);
    }
    arr.push(entry.durationMs);
  }

  const byLabel: PerfLabelSummary[] = [];
  for (const [label, values] of grouped.entries()) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 0
        ? (sorted[mid - 1] + sorted[mid]) / 2
        : sorted[mid];
    byLabel.push({
      label,
      count: values.length,
      medianMs: Math.round(median * 100) / 100,
      worstMs: sorted[sorted.length - 1] ?? 0,
      lastMs: values[values.length - 1] ?? 0,
    });
  }
  byLabel.sort((a, b) => b.worstMs - a.worstMs);

  return {
    enabled,
    longTaskSupported: isLongTaskObserverSupported(),
    totalRecordedTimings: recentTimings.length,
    slowestTimings,
    byLabel,
    longTasks: [...longTasks].sort((a, b) => b.durationMs - a.durationMs).slice(0, 30),
  };
}

export function formatPerfDiagnosticsReport(): string {
  const snap = getPerfDiagnosticsSnapshot();
  const ua =
    typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
  const lines: string[] = [
    `JivanLekh Performance Diagnostics`,
    `Captured: ${new Date().toISOString()}`,
    `Enabled: ${snap.enabled ? 'yes' : 'no'}`,
    `Agent: ${ua}`,
    '',
    '== Summary by operation (ms) ==',
  ];

  if (snap.byLabel.length === 0) {
    lines.push('(no timings recorded yet)');
  } else {
    for (const row of snap.byLabel) {
      lines.push(
        `${row.label}: count=${row.count}, median=${row.medianMs.toFixed(2)}ms, worst=${row.worstMs.toFixed(2)}ms, last=${row.lastMs.toFixed(2)}ms`
      );
    }
  }

  lines.push('', '== Slowest recent timings (ms) ==');
  if (snap.slowestTimings.length === 0) {
    lines.push('(none)');
  } else {
    for (const t of snap.slowestTimings.slice(0, 20)) {
      const detail = t.detail ? ` [${t.detail}]` : '';
      lines.push(
        `${t.durationMs.toFixed(2)}ms  ${t.label}${detail}  (${formatDateTime(t.at, { seconds: true })})`
      );
    }
  }

  lines.push('', '== Long tasks (>50ms, PerformanceObserver) ==');
  if (!snap.longTaskSupported) {
    lines.push('(longtask PerformanceObserver not supported in this browser)');
  } else if (snap.longTasks.length === 0) {
    lines.push('(none recorded)');
  } else {
    for (const lt of snap.longTasks.slice(0, 20)) {
      lines.push(
        `${lt.durationMs.toFixed(2)}ms  ${lt.name} @ +${lt.startTime.toFixed(0)}ms  (${formatDateTime(lt.at, { seconds: true })})`
      );
    }
  }

  const stability = getPasteStabilityMetrics();
  lines.push(
    '',
    '== Editor stability ==',
    `layout_shift=${stability.layoutShiftScore} content_updates=${stability.editorContentUpdates} editor_root_renders=${stability.editorRootRenders}`
  );

  return lines.join('\n');
}

// Start observing immediately if user enabled localStorage.jl_perf === '1'
if (isPerfEnabled()) {
  startLongTaskObserver();
}
