/**
 * Ops Log export helpers (RFC 4180 CSV + plain text + Worker runner with progress).
 * Strictly imported inside lazy-loaded JournalView / OpsExportModal so it never
 * enters the main bundle.
 */

import type { NoteItem } from '../types/jivanlekh';
import { formatDate } from './dateFormat';
import { resolveNoteDateKey, resolveNoteTimeHHmm } from './journalModel';

export type OpsExportFormat = 'csv' | 'text';

export interface OpsExportRow {
  id: string;
  dateKey: string; // YYYY-MM-DD for sorting
  date: string; // DD-MM-YYYY display
  time: string; // HH:mm
  device: string;
  ticket: string;
  status: string;
  text: string;
}

export interface OpsExportFilterResult {
  rows: OpsExportRow[];
  excludedVaultedCount: number;
}

export const OPS_CSV_HEADER = 'date,time,device,ticket,status,text';
const WORKER_THRESHOLD = 100;

/** RFC 4180 CSV escaping for commas, quotes, and newlines. */
export function csvEscapeField(value: string): string {
  const s = value ?? '';
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatOpsRowToCsvLine(row: OpsExportRow): string {
  return [
    csvEscapeField(row.date),
    csvEscapeField(row.time),
    csvEscapeField(row.device),
    csvEscapeField(row.ticket),
    csvEscapeField(row.status),
    csvEscapeField(row.text),
  ].join(',');
}

export function formatOpsEntriesToCsv(rows: readonly OpsExportRow[]): string {
  const lines = new Array<string>(rows.length + 1);
  lines[0] = OPS_CSV_HEADER;
  for (let i = 0; i < rows.length; i++) {
    lines[i + 1] = formatOpsRowToCsvLine(rows[i]);
  }
  return lines.join('\n');
}

export function formatOpsRowToPlainText(row: OpsExportRow): string {
  const parts = [`${row.date} ${row.time}`];
  if (row.status) parts.push(`[${row.status}]`);
  if (row.device) parts.push(row.device);
  if (row.ticket) parts.push(`(${row.ticket})`);
  return `${parts.join(' ')} — ${row.text}`;
}

export function formatOpsEntriesToPlainText(rows: readonly OpsExportRow[]): string {
  return rows.map(formatOpsRowToPlainText).join('\n');
}

/**
 * Selects ops entries in the given DD-MM-YYYY date range (internal YYYY-MM-DD keys).
 * Vaulted entries are ALWAYS excluded unless `includeVaultedConfirmed` is explicitly true
 * AND the entry is not unreadable/encrypted without unlocked plaintext.
 */
export function filterOpsExportRows(
  notes: readonly NoteItem[],
  opts: {
    fromDateKey?: string | null;
    toDateKey?: string | null;
    includeVaultedConfirmed?: boolean;
  }
): OpsExportFilterResult {
  const fromKey = opts.fromDateKey && /^\d{4}-\d{2}-\d{2}$/.test(opts.fromDateKey)
    ? opts.fromDateKey
    : null;
  const toKey = opts.toDateKey && /^\d{4}-\d{2}-\d{2}$/.test(opts.toDateKey)
    ? opts.toDateKey
    : null;
  const includeVaulted = Boolean(opts.includeVaultedConfirmed);

  const rows: OpsExportRow[] = [];
  let excludedVaultedCount = 0;

  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    if (n.deletedAt || n.kind !== 'journal' || n.entryType !== 'ops') continue;
    const dateKey = resolveNoteDateKey(n);
    if (fromKey && dateKey < fromKey) continue;
    if (toKey && dateKey > toKey) continue;

    if (n.locked || n.unreadable) {
      if (!includeVaulted || n.unreadable) {
        excludedVaultedCount += 1;
        continue;
      }
    }

    rows.push({
      id: n.id,
      dateKey,
      date: formatDate(dateKey),
      time: resolveNoteTimeHHmm(n),
      device: (n.opsDevice || '').trim(),
      ticket: (n.opsTicket || '').trim(),
      status: (n.opsStatus || 'Info').trim(),
      text: n.content || n.title || '',
    });
  }

  // Chronological ascending for logs/reports, ties broken by time
  rows.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey < b.dateKey ? -1 : 1;
    if (a.time !== b.time) return a.time < b.time ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });

  return { rows, excludedVaultedCount };
}

/**
 * Formats ops rows using a dedicated Blob Web Worker for large ranges (>= 100 rows),
 * reporting progress 0..100. Falls back to chunked async execution when Worker is unavailable.
 */
export async function runOpsExportWithProgress(
  rows: readonly OpsExportRow[],
  format: OpsExportFormat,
  onProgress?: (percent: number) => void
): Promise<string> {
  if (rows.length === 0) {
    onProgress?.(100);
    return format === 'csv' ? OPS_CSV_HEADER : '';
  }

  const canUseWorker =
    rows.length >= WORKER_THRESHOLD &&
    typeof Worker !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function';

  if (canUseWorker) {
    const workerCode = `
      function esc(v) {
        var s = v == null ? '' : String(v);
        if (/[",\\r\\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
        return s;
      }
      self.onmessage = function(e) {
        var rows = e.data.rows;
        var format = e.data.format;
        var n = rows.length;
        var out = format === 'csv' ? ['date,time,device,ticket,status,text'] : [];
        var step = Math.max(25, Math.floor(n / 10));
        for (var i = 0; i < n; i++) {
          var r = rows[i];
          if (format === 'csv') {
            out.push(esc(r.date) + ',' + esc(r.time) + ',' + esc(r.device) + ',' + esc(r.ticket) + ',' + esc(r.status) + ',' + esc(r.text));
          } else {
            var p = [r.date + ' ' + r.time];
            if (r.status) p.push('[' + r.status + ']');
            if (r.device) p.push(r.device);
            if (r.ticket) p.push('(' + r.ticket + ')');
            out.push(p.join(' ') + ' — ' + r.text);
          }
          if (i % step === 0 || i === n - 1) {
            self.postMessage({ type: 'progress', percent: Math.round(((i + 1) / n) * 100) });
          }
        }
        self.postMessage({ type: 'done', result: out.join('\\n') });
      };
    `;
    let url: string | null = null;
    let worker: Worker | null = null;
    try {
      url = URL.createObjectURL(new Blob([workerCode], { type: 'application/javascript' }));
      worker = new Worker(url);
      return await new Promise<string>((resolve, reject) => {
        worker!.onmessage = (ev: MessageEvent<{ type: string; percent?: number; result?: string }>) => {
          if (ev.data.type === 'progress' && typeof ev.data.percent === 'number') {
            onProgress?.(ev.data.percent);
          } else if (ev.data.type === 'done') {
            resolve(ev.data.result ?? '');
          }
        };
        worker!.onerror = (err) => reject(err);
        worker!.postMessage({ rows, format });
      });
    } catch {
      // Fall through to chunked async fallback if worker construction is blocked by CSP
    } finally {
      worker?.terminate();
      if (url) URL.revokeObjectURL(url);
    }
  }

  // Chunked async fallback (keeps UI responsive and reports progress)
  const chunkSize = Math.max(50, Math.ceil(rows.length / 8));
  const out: string[] = format === 'csv' ? [OPS_CSV_HEADER] : [];
  for (let i = 0; i < rows.length; i += chunkSize) {
    const end = Math.min(rows.length, i + chunkSize);
    for (let j = i; j < end; j++) {
      out.push(
        format === 'csv'
          ? formatOpsRowToCsvLine(rows[j])
          : formatOpsRowToPlainText(rows[j])
      );
    }
    onProgress?.(Math.round((end / rows.length) * 100));
    if (end < rows.length) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return out.join('\n');
}
