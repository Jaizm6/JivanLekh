import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import type { NoteItem } from '../types/jivanlekh';
import { formatDate } from '../lib/dateFormat';
import { computeLocalDateKey } from '../lib/journalModel';
import {
  filterOpsExportRows,
  runOpsExportWithProgress,
  type OpsExportFormat,
} from '../lib/opsExport';
import { DateInputDDMMYYYY } from './ui/DateInputDDMMYYYY';

export interface OpsExportModalProps {
  open: boolean;
  notes: readonly NoteItem[];
  initialFromDateKey?: string;
  initialToDateKey?: string;
  onClose: () => void;
}

/**
 * Lazy-loaded Ops Log Export dialog (CSV + plain text).
 * Runs formatting in a Web Worker for large ranges (>= 100 rows) with progress.
 * Vaulted entries are strictly excluded unless explicitly confirmed by the user.
 */
export function OpsExportModal({
  open,
  notes,
  initialFromDateKey = '',
  initialToDateKey = '',
  onClose,
}: OpsExportModalProps) {
  const [fromDateKey, setFromDateKey] = useState(initialFromDateKey);
  const [toDateKey, setToDateKey] = useState(initialToDateKey);
  const [format, setFormat] = useState<OpsExportFormat>('csv');
  const [includeVaultedConfirmed, setIncludeVaultedConfirmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [output, setOutput] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFromDateKey(initialFromDateKey);
    setToDateKey(initialToDateKey);
    setIncludeVaultedConfirmed(false);
    setOutput(null);
    setProgress(0);
    setStatusMessage(null);
    setCopied(false);
  }, [open, initialFromDateKey, initialToDateKey]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const preview = useMemo(
    () =>
      filterOpsExportRows(notes, {
        fromDateKey: fromDateKey || null,
        toDateKey: toDateKey || null,
        includeVaultedConfirmed,
      }),
    [notes, fromDateKey, toDateKey, includeVaultedConfirmed]
  );

  const defaultExcluded = useMemo(
    () =>
      filterOpsExportRows(notes, {
        fromDateKey: fromDateKey || null,
        toDateKey: toDateKey || null,
        includeVaultedConfirmed: false,
      }).excludedVaultedCount,
    [notes, fromDateKey, toDateKey]
  );

  if (!open) return null;

  const generateOutput = async (): Promise<string> => {
    setRunning(true);
    setProgress(0);
    setStatusMessage(null);
    try {
      const result = await runOpsExportWithProgress(preview.rows, format, (pct) => {
        setProgress(pct);
      });
      setOutput(result);
      setProgress(100);
      setStatusMessage(
        `Prepared ${preview.rows.length} ${preview.rows.length === 1 ? 'entry' : 'entries'}.`
      );
      return result;
    } catch {
      setStatusMessage('Export failed. Please try again.');
      throw new Error('ops export failed');
    } finally {
      setRunning(false);
    }
  };

  const handleCopy = async () => {
    const text = output ?? (await generateOutput());
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
    setCopied(true);
    setStatusMessage('Copied to clipboard.');
    setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    const text = output ?? (await generateOutput());
    const todayStr = formatDate(computeLocalDateKey(new Date()));
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `JivanLekh Ops Log ${todayStr}`,
          text,
        });
        setStatusMessage('Shared ops log.');
        return;
      } catch {
        // User cancelled or share unsupported — fall back to clipboard copy
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setStatusMessage('Share unavailable — copied to clipboard.');
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = async () => {
    const text = output ?? (await generateOutput());
    const todayStr = formatDate(computeLocalDateKey(new Date()));
    const ext = format === 'csv' ? 'csv' : 'txt';
    const mime =
      format === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8';
    const filename = `JivanLekh-ops-${todayStr}.${ext}`;
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatusMessage(`Downloaded ${filename}`);
  };

  return (
    <div
      data-testid="ops-export-overlay"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-2 sm:p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Export Ops Log"
        data-testid="ops-export-modal"
        className="w-full max-w-lg rounded-[20px] border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[var(--jl-on-surface)] shadow-xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-[var(--jl-heading)]">
              Export Ops Log
            </h2>
            <p className="text-[11px] text-[var(--jl-muted)] tabular-nums">
              {preview.rows.length} {preview.rows.length === 1 ? 'entry' : 'entries'} selected
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ops Export"
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center text-[var(--jl-muted)] hover:bg-[var(--jl-surface-container)] hover:text-[var(--jl-heading)] focus-visible:outline-2 focus-visible:outline-[var(--jl-primary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--jl-muted)]">
            <span>From (DD-MM-YYYY)</span>
            <DateInputDDMMYYYY
              value={fromDateKey}
              onChange={(val) => {
                setFromDateKey(val);
                setOutput(null);
              }}
              ariaLabel="Export from date (DD-MM-YYYY)"
              testId="ops-export-from"
              compact
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-medium text-[var(--jl-muted)]">
            <span>To (DD-MM-YYYY)</span>
            <DateInputDDMMYYYY
              value={toDateKey}
              onChange={(val) => {
                setToDateKey(val);
                setOutput(null);
              }}
              ariaLabel="Export to date (DD-MM-YYYY)"
              testId="ops-export-to"
              compact
            />
          </label>
        </div>

        <div className="flex items-center gap-2" role="radiogroup" aria-label="Export format">
          {(['csv', 'text'] as const).map((fmt) => {
            const active = format === fmt;
            return (
              <button
                key={fmt}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`ops-export-format-${fmt}`}
                onClick={() => {
                  setFormat(fmt);
                  setOutput(null);
                }}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[var(--jl-primary)] text-[var(--jl-on-primary)] border-[var(--jl-primary)]'
                    : 'bg-[var(--jl-surface-container)] text-[var(--jl-on-surface)] border-[var(--jl-outline-variant)]'
                }`}
              >
                {fmt === 'csv' ? 'CSV (RFC 4180)' : 'Plain text'}
              </button>
            );
          })}
        </div>

        {defaultExcluded > 0 && (
          <div
            data-testid="ops-export-vaulted-notice"
            className="rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] px-3 py-2 space-y-1.5"
          >
            <p className="text-[11px] font-medium text-[var(--jl-heading)] tabular-nums">
              {includeVaultedConfirmed
                ? `${defaultExcluded} unlocked vaulted ${defaultExcluded === 1 ? 'entry' : 'entries'} included.`
                : `${defaultExcluded} vaulted ${defaultExcluded === 1 ? 'entry' : 'entries'} excluded by default.`}
            </p>
            <label className="flex items-center gap-2 min-h-[36px] text-[11px] text-[var(--jl-on-surface)] cursor-pointer">
              <input
                type="checkbox"
                data-testid="ops-export-include-vaulted"
                checked={includeVaultedConfirmed}
                onChange={(e) => {
                  setIncludeVaultedConfirmed(e.target.checked);
                  setOutput(null);
                }}
                className="w-4 h-4 accent-[var(--jl-primary)]"
              />
              <span>Include unlocked vaulted entries in this export</span>
            </label>
          </div>
        )}

        {(running || progress > 0) && (
          <div className="space-y-1" aria-live="polite">
            <div className="h-1.5 w-full rounded-full bg-[var(--jl-surface-container)] overflow-hidden">
              <div
                data-testid="ops-export-progress-bar"
                className="h-full w-full bg-[var(--jl-primary)] origin-left transition-transform duration-150"
                style={{ transform: `scaleX(${Math.max(0, Math.min(100, progress)) / 100})` }}
              />
            </div>
            <p className="text-[11px] text-[var(--jl-muted)] tabular-nums">
              {running ? `Exporting… ${progress}%` : `Ready (${progress}%)`}
            </p>
          </div>
        )}

        {statusMessage && (
          <p role="status" className="text-[11px] font-medium text-[var(--jl-success)]">
            {statusMessage}
          </p>
        )}

        <div className="flex items-center flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={running}
            data-testid="ops-export-copy"
            onClick={handleCopy}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--jl-primary)] text-[var(--jl-on-primary)] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            disabled={running}
            data-testid="ops-export-share"
            onClick={handleShare}
            className="min-h-[44px] px-3.5 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-xs font-semibold text-[var(--jl-heading)] inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Share2 className="w-4 h-4" />
            <span>Share</span>
          </button>
          <button
            type="button"
            disabled={running}
            data-testid="ops-export-download"
            onClick={handleDownload}
            className="min-h-[44px] px-3.5 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-xs font-semibold text-[var(--jl-heading)] inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>Download .{format === 'csv' ? 'csv' : 'txt'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
