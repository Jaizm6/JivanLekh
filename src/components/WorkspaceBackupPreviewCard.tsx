import React, { useState } from 'react';
import {
  AlertTriangle,
  FileJson,
  GitMerge,
  Loader2,
  Lock,
  RefreshCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  formatBackupPreviewCounts,
  type WorkspaceBackupPreview,
} from '../lib/backupExportImport';
import { normalizeBackupPassword } from '../lib/cryptoBackup';
import { formatDateTime } from '../lib/dateFormat';

export interface PendingEncryptedBackupFile {
  filename: string;
  rawText: string;
  error?: string | null;
}

interface Props {
  preview: WorkspaceBackupPreview | null;
  pendingEncrypted?: PendingEncryptedBackupFile | null;
  newerLocalNotesCount?: number;
  busy?: boolean;
  onUnlockEncrypted?: (password: string) => Promise<void>;
  onConfirm: (mode: 'merge' | 'replace') => Promise<void> | void;
  onCancel: () => void;
}

export function WorkspaceBackupPreviewCard({
  preview,
  pendingEncrypted = null,
  newerLocalNotesCount = 0,
  busy = false,
  onUnlockEncrypted,
  onConfirm,
  onCancel,
}: Props) {
  const [passwordDraft, setPasswordDraft] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [confirmingMode, setConfirmingMode] = useState<
    'merge' | 'replace' | null
  >(null);
  const [armedReplaceOverwrite, setArmedReplaceOverwrite] = useState(false);

  if (!preview && !pendingEncrypted) return null;

  if (pendingEncrypted && !preview) {
    const handleUnlockSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!onUnlockEncrypted) return;
      setUnlocking(true);
      try {
        await onUnlockEncrypted(passwordDraft);
      } finally {
        setUnlocking(false);
      }
    };

    return (
      <div className="rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Encrypted JivanLekh Backup
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
              {pendingEncrypted.filename}
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleUnlockSubmit(e)} className="space-y-2.5">
          <input
            type="password"
            value={passwordDraft}
            onChange={(e) => setPasswordDraft(e.target.value)}
            placeholder="Enter backup password to preview contents…"
            autoFocus
            className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
          />

          {pendingEncrypted.error && (
            <div
              role="alert"
              className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{pendingEncrypted.error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={unlocking}
              onClick={onCancel}
              className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={unlocking || !normalizeBackupPassword(passwordDraft)}
              className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {unlocking ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Lock className="w-3.5 h-3.5" />
              )}
              Unlock &amp; Preview
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (!preview) return null;

  const summaryLine = formatBackupPreviewCounts(preview.counts);
  const isWorking = busy || confirmingMode !== null;

  const handleAction = async (mode: 'merge' | 'replace') => {
    if (mode === 'replace' && newerLocalNotesCount > 0 && !armedReplaceOverwrite) {
      setArmedReplaceOverwrite(true);
      return;
    }
    setArmedReplaceOverwrite(false);
    setConfirmingMode(mode);
    try {
      await onConfirm(mode);
    } finally {
      setConfirmingMode(null);
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800/80 bg-white dark:bg-slate-900 p-4 space-y-3.5 shadow-xs">
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <FileJson className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Backup Preview Ready
            </h3>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {preview.filename}
              {preview.createdAt
                ? ` · ${formatDateTime(preview.createdAt)}`
                : ''}
            </p>
          </div>
        </div>
        <span className="text-[10.5px] font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
          {preview.format}
        </span>
      </div>

      {/* Exact human-readable preview counts */}
      <div className="p-3 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
          This backup contains
        </p>
        <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
          {summaryLine}
        </p>
      </div>

      {newerLocalNotesCount > 0 && (
        <div
          role="alert"
          data-testid="backup-newer-notes-warning"
          className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/70 flex items-start gap-2 text-[11.5px] text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            {newerLocalNotesCount} note(s) on this device are newer than this backup. Merge keeps
            your newer notes; Replace everything will overwrite them.
          </span>
        </div>
      )}

      {/* Automatic safety snapshot notice */}
      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 flex items-start gap-2 text-[11.5px] text-slate-600 dark:text-slate-300">
        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <span>
          A safety snapshot of your current data will be saved automatically
          first (restorable under Sync &amp; Backup → Local Device Backups).
        </span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 pt-0.5">
        <button
          type="button"
          disabled={isWorking}
          onClick={() => {
            setArmedReplaceOverwrite(false);
            onCancel();
          }}
          className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={isWorking}
          onClick={() => void handleAction('merge')}
          className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-2xs disabled:opacity-50"
        >
          {confirmingMode === 'merge' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <GitMerge className="w-3.5 h-3.5" />
          )}
          Merge with current notes
        </button>
        <button
          type="button"
          disabled={isWorking}
          data-testid="backup-replace-btn"
          onClick={() => void handleAction('replace')}
          className="h-9 px-3.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {confirmingMode === 'replace' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCcw className="w-3.5 h-3.5" />
          )}
          {armedReplaceOverwrite
            ? `Confirm overwrite (${newerLocalNotesCount} newer)`
            : 'Replace everything'}
        </button>
      </div>
    </div>
  );
}
