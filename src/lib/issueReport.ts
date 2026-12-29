import {
  detectAppPlatform,
  getIssueEvents,
  getLatestMarkedMoment,
  getRecentLayoutShiftScore,
  redactLogText,
  type IssueEvent,
} from './appLog';
import { getPasteStabilityMetrics } from './perf';
import { formatDateTime, formatTime } from './dateFormat';
import {
  formatSpeedTestSection,
  getLastSpeedTestReport,
  type SpeedTestReport,
} from './speedTestTypes';

export type IssueReportRange = '5m' | 'last30' | 'all';

export const ISSUE_REPORT_HEADER_LINE = 'JivanLekh problem report, paste into chat';
export const DEFAULT_ISSUE_REPORT_MAX_BYTES = 6 * 1024; // ~6 KB cap for default 5m report

export interface IssueReportEnvInput {
  appVersion: string;
  buildId?: string;
  perfLite?: boolean;
  notesCount?: number;
  journalCount?: number;
  syncState?: string;
  backupState?: string;
  storageUsedBytes?: number;
  storageQuotaBytes?: number;
  now?: number;
}

export interface BuildIssueReportOptions {
  range?: IssueReportRange;
  env: IssueReportEnvInput;
  events?: IssueEvent[];
  markedMoment?: IssueEvent | null;
  speedTest?: SpeedTestReport | null;
  maxBytes?: number;
}

export function detectPasteLineCounts(plainText: string): Record<string, number> {
  const counts: Record<string, number> = {
    total: 0,
    checkbox: 0,
    bullet: 0,
    numbered: 0,
    heading: 0,
    table: 0,
    code: 0,
  };
  if (!plainText) return counts;
  const lines = plainText.replace(/\r\n?/g, '\n').split('\n');
  counts.total = lines.length;
  let inFence = false;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trimStart();
    if (/^(?:```|~~~)/.test(trimmed)) {
      inFence = !inFence;
      counts.code += 1;
      continue;
    }
    if (inFence) {
      counts.code += 1;
      continue;
    }
    if (/^[-*+]\s+\[(?: |x|X)\]\s+/.test(trimmed) || /^[\u2610\u2611\u2612]\s*/.test(trimmed)) {
      counts.checkbox += 1;
    } else if (/^[-*+]\s+/.test(trimmed)) {
      counts.bullet += 1;
    } else if (/^\d+[.)]\s+/.test(trimmed)) {
      counts.numbered += 1;
    } else if (/^#{1,6}\s+/.test(trimmed)) {
      counts.heading += 1;
    } else if (trimmed.startsWith('|') && trimmed.includes('|', 1)) {
      counts.table += 1;
    }
  }
  return counts;
}

function formatBytesCompact(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return 'unknown';
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function detectBrowserCompact(): string {
  if (typeof navigator === 'undefined') return 'node';
  const ua = navigator.userAgent || '';
  if (/Edg\//.test(ua)) return 'Edge';
  if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) return 'Chrome';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) return 'Safari';
  return ua.slice(0, 32) || 'unknown';
}

function sanitizeSafeToken(raw: string | undefined, fallback: string, maxLen = 48): string {
  if (!raw) return fallback;
  const scrubbed = redactLogText(raw)
    .replace(/[^A-Za-z0-9_.:/\- ]/g, '')
    .trim()
    .slice(0, maxLen);
  return scrubbed || fallback;
}

function formatShortEventLine(ev: IssueEvent): string {
  const timeStr = formatTime(ev.ts, { seconds: true });
  const msPart = ev.ms !== undefined ? ` ${ev.ms}ms` : '';
  const budgetPart = ev.budgetMs !== undefined ? `/${ev.budgetMs}ms` : '';
  const msgSafe = redactLogText(ev.msg).slice(0, 100);
  if (ev.kind === 'paste' && ev.paste) {
    const lc = ev.paste.lineCounts;
    const kinds = Object.entries(lc)
      .filter(([k, v]) => k !== 'total' && v > 0)
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
    const p = ev.paste;
    const extra = [
      p.source ? `src=${sanitizeSafeToken(p.source, 'paste', 48)}` : '',
      p.commits !== undefined ? `commits=${p.commits}` : '',
      p.contentUpdates !== undefined ? `updates=${p.contentUpdates}` : '',
      p.rootRenders !== undefined ? `renders=${p.rootRenders}` : '',
      p.layoutShift !== undefined ? `cls=${p.layoutShift}` : '',
      p.cancelled ? '[cancelled]' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return `${timeStr} [paste] ${p.sizeKb}KB (${p.formats.join('+') || 'none'}) lines=${lc.total ?? 0}${kinds ? `[${kinds}]` : ''} blocks=${p.blocksCreated} parse=${p.parseMs}ms render=${p.renderMs}ms${extra ? ` ${extra}` : ''}`;
  }
  const ctxPart = ev.ctx?.page ? ` (${sanitizeSafeToken(ev.ctx.page, '', 24)})` : '';
  return `${timeStr} [${ev.kind}] ${ev.code}${msPart}${budgetPart}${ctxPart}: ${msgSafe}`;
}

export async function collectRuntimeStorageInfo(): Promise<{
  storageUsedBytes?: number;
  storageQuotaBytes?: number;
}> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      return {
        storageUsedBytes:
          typeof est.usage === 'number' && Number.isFinite(est.usage)
            ? est.usage
            : undefined,
        storageQuotaBytes:
          typeof est.quota === 'number' && Number.isFinite(est.quota)
            ? est.quota
            : undefined,
      };
    }
  } catch {
    // Ignore restricted StorageManager
  }
  return {};
}

export function buildIssueReport(opts: BuildIssueReportOptions): string {
  const range: IssueReportRange = opts.range ?? '5m';
  const now = opts.env.now ?? Date.now();
  const maxBytes = opts.maxBytes ?? (range === '5m' ? DEFAULT_ISSUE_REPORT_MAX_BYTES : 24 * 1024);

  const sourceEvents = opts.events ?? getIssueEvents();
  const filteredEvents =
    range === '5m'
      ? sourceEvents.filter((e) => e.ts >= now - 5 * 60_000)
      : range === 'last30'
        ? sourceEvents.slice(-30)
        : sourceEvents.slice(-500);

  const nav = typeof navigator !== 'undefined' ? (navigator as unknown as {
    deviceMemory?: number;
    hardwareConcurrency?: number;
    language?: string;
  }) : {};
  const screenSize =
    typeof window !== 'undefined' && window.screen
      ? `${window.screen.width}x${window.screen.height}`
      : 'unknown';

  const headerLines = [
    ISSUE_REPORT_HEADER_LINE,
    `app: JivanLekh`,
    `version: ${sanitizeSafeToken(opts.env.appVersion, '0.0.0', 24)}`,
    `build: ${sanitizeSafeToken(opts.env.buildId ?? opts.env.appVersion, 'local', 32)}`,
    `date: ${formatDateTime(now, { seconds: false })}`,
    `range: ${range === '5m' ? 'last 5 minutes' : range === 'last30' ? 'last 30 events' : 'everything'}`,
    `platform: ${detectAppPlatform()}`,
    `browser: ${detectBrowserCompact()}`,
    `screen: ${screenSize}`,
    ...(typeof nav.deviceMemory === 'number' ? [`memory_gb: ${nav.deviceMemory}`] : []),
    ...(typeof nav.hardwareConcurrency === 'number' ? [`cores: ${nav.hardwareConcurrency}`] : []),
    `perf_lite: ${opts.env.perfLite ? 'on' : 'off'}`,
    `lang: ${sanitizeSafeToken(nav.language, 'unknown', 16)}`,
    `storage: ${formatBytesCompact(opts.env.storageUsedBytes)} / ${formatBytesCompact(opts.env.storageQuotaBytes)}`,
    `counts: notes=${opts.env.notesCount ?? 0} journal=${opts.env.journalCount ?? 0}`,
    `sync: ${sanitizeSafeToken(opts.env.syncState, 'none', 48)}`,
    `backup: ${sanitizeSafeToken(opts.env.backupState, 'none', 48)}`,
    (() => {
      const stability = getPasteStabilityMetrics();
      const cls = Math.max(stability.layoutShiftScore, getRecentLayoutShiftScore());
      return `editor_stability: layout_shift=${cls} content_updates=${stability.editorContentUpdates} root_renders=${stability.editorRootRenders}`;
    })(),
  ];

  // Marked moment goes FIRST right after header when present
  const marked = opts.markedMoment === undefined ? getLatestMarkedMoment() : opts.markedMoment;
  const markedSection: string[] = [];
  if (marked) {
    markedSection.push(
      '',
      '== Marked moment ==',
      `${formatDateTime(marked.ts, { seconds: true })}: ${redactLogText(marked.msg).slice(0, 120)}`
    );
    const attached = (marked.attached ?? []).slice(-12);
    if (attached.length > 0) {
      markedSection.push(`attached_events_60s: ${attached.length}`);
      for (const a of attached) {
        markedSection.push(`  - ${formatShortEventLine(a)}`);
      }
    }
  }

  // Group Auto-detected issues (errors, warnings, anomalies)
  const issueMap = new Map<
    string,
    { code: string; kind: string; count: number; latestMsg: string; latestTs: number }
  >();
  for (const ev of filteredEvents) {
    if (ev.kind !== 'error' && ev.kind !== 'warn' && ev.kind !== 'anomaly') continue;
    const key = `${ev.kind}:${ev.code}`;
    const existing = issueMap.get(key);
    if (!existing) {
      issueMap.set(key, {
        code: ev.code,
        kind: ev.kind,
        count: 1,
        latestMsg: redactLogText(ev.msg).slice(0, 100),
        latestTs: ev.ts,
      });
    } else {
      existing.count += 1;
      if (ev.ts >= existing.latestTs) {
        existing.latestMsg = redactLogText(ev.msg).slice(0, 100);
        existing.latestTs = ev.ts;
      }
    }
  }
  const issuesSection: string[] = ['', '== Auto-detected issues =='];
  if (issueMap.size === 0) {
    issuesSection.push('none');
  } else {
    const sorted = Array.from(issueMap.values()).sort((a, b) => b.count - a.count);
    for (const item of sorted.slice(0, 12)) {
      issuesSection.push(
        `- [${item.kind}] ${item.code} (x${item.count}): ${item.latestMsg}`
      );
    }
  }

  // Top 10 slow actions
  const slowEvents = filteredEvents
    .filter((e) => e.kind === 'slow' && typeof e.ms === 'number')
    .sort((a, b) => (b.ms ?? 0) - (a.ms ?? 0))
    .slice(0, 10);
  const slowSection: string[] = ['', '== Slow actions (top 10) =='];
  if (slowEvents.length === 0) {
    slowSection.push('none');
  } else {
    for (const ev of slowEvents) {
      slowSection.push(
        `- ${ev.code}: ${ev.ms}ms${ev.budgetMs !== undefined ? ` (budget ${ev.budgetMs}ms)` : ''}`
      );
    }
  }

  // Optional Speed test section (PART 1C) — numeric metrics only, never note text
  const speedTest =
    opts.speedTest === undefined ? getLastSpeedTestReport() : opts.speedTest;
  const speedTestSection: string[] =
    speedTest && speedTest.scenarios.length > 0
      ? ['', formatSpeedTestSection(speedTest)]
      : [];

  // Timeline (last 60 events in range)
  const timelineCandidates = filteredEvents.slice(-60);
  const timelineHeader = ['', `== Timeline (last ${timelineCandidates.length}) ==`];
  const timelineLines = timelineCandidates.map(formatShortEventLine);

  const encoder = new TextEncoder();
  let finalTimeline = [...timelineLines];
  const assemble = () =>
    [
      ...headerLines,
      ...markedSection,
      ...issuesSection,
      ...slowSection,
      ...speedTestSection,
      ...(finalTimeline.length > 0 ? [...timelineHeader, ...finalTimeline] : [...timelineHeader, 'none']),
    ].join('\n');

  let report = assemble();
  // Trim oldest timeline lines cleanly to stay <= maxBytes while keeping key sections intact
  while (encoder.encode(report).length > maxBytes && finalTimeline.length > 0) {
    finalTimeline.shift();
    report = assemble();
  }
  if (encoder.encode(report).length > maxBytes) {
    // Safety fallback hard trim on UTF-8 byte boundary via char slice
    while (report.length > 0 && encoder.encode(report).length > maxBytes) {
      report = report.slice(0, Math.max(0, report.length - 64));
    }
  }
  return report;
}
