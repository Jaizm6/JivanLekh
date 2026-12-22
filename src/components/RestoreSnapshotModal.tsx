import React, { useMemo, useState } from 'react';
import { Download, Lock, RotateCcw, Upload, X } from 'lucide-react';
import type {
  BackupDestinationId,
  BackupSnapshotRecord,
  JivanlekhWorkspaceData,
} from '../types/jivanlekh';
import {
  BackupImportError,
  downloadSnapshotAsFile,
  extractWorkspaceFromSafetySnapshot,
  extractWorkspaceFromSnapshot,
  getProviderName,
  inspectWorkspaceBackupFile,
  isSecondaryBackupOnlyProvider,
  listBackupSnapshotsForDestination,
  listSafetySnapshots,
  MAX_SAFETY_SNAPSHOTS,
  type SafetySnapshotRecord,
  type WorkspaceBackupPreview,
} from '../lib/providerCatalog';
import { computeWorkspaceCounts } from '../lib/backupExportImport';
import { SwipeableSheet } from './ui/SwipeableSheet';
import { normalizeBackupPassword } from '../lib/cryptoBackup';
import { buildSafeFileAccept } from '../lib/notesImporter';
import { formatDateTime } from '../lib/dateFormat';
import {
  WorkspaceBackupPreviewCard,
  type PendingEncryptedBackupFile,
} from './WorkspaceBackupPreviewCard';

interface Props {
  destinationId: BackupDestinationId | null;
  defaultDecryptPassword?: string;
  onClose: () => void;
  onRestoreWorkspace: (
    restored: JivanlekhWorkspaceData,
    sourceLabel: string,
    mode?: 'merge' | 'replace'
  ) => Promise<{ safetySnapshotFilename?: string; safetyWarning?: string }> | void;
  onPullFromCloudProvider?: (destinationId: BackupDestinationId) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function RestoreSnapshotModal({
  destinationId,
  defaultDecryptPassword = '',
  onClose,
  onRestoreWorkspace,
  onPullFromCloudProvider,
}: Props) {
  const [decryptPassword, setDecryptPassword] = useState(defaultDecryptPassword);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingPreview, setPendingPreview] =
    useState<WorkspaceBackupPreview | null>(null);
  const [pendingPreviewSource, setPendingPreviewSource] = useState<string>('');
  const [pendingEncrypted, setPendingEncrypted] =
    useState<PendingEncryptedBackupFile | null>(null);

  const safeAccept = useMemo(
    () => buildSafeFileAccept('.json,application/json,text/plain'),
    []
  );

  if (!destinationId) return null;

  const snapshots: BackupSnapshotRecord[] =
    listBackupSnapshotsForDestination(destinationId);
  const safetySnapshots: SafetySnapshotRecord[] = listSafetySnapshots().slice(
    0,
    MAX_SAFETY_SNAPSHOTS
  );
  const destName = getProviderName(destinationId);

  const handleRestoreSnapshot = async (snapshot: BackupSnapshotRecord) => {
    setError(null);
    setPendingPreview(null);
    setPendingEncrypted(null);
    setBusyId(snapshot.id);
    try {
      const isSafetyCopy = snapshot.id.startsWith('safety_');
      const workspace = isSafetyCopy
        ? await extractWorkspaceFromSafetySnapshot(
            snapshot,
            snapshot.encrypted && normalizeBackupPassword(decryptPassword)
              ? decryptPassword
              : undefined
          )
        : await extractWorkspaceFromSnapshot(
            snapshot,
            snapshot.encrypted && normalizeBackupPassword(decryptPassword)
              ? decryptPassword
              : undefined
          );
      setPendingPreview({
        workspace,
        counts: computeWorkspaceCounts(workspace),
        format: 'jivanlekh-backup-v2',
        version: 2,
        createdAt: snapshot.createdAt,
        filename: snapshot.filename,
        encrypted: snapshot.encrypted,
      });
      setPendingPreviewSource(`${destName} (${snapshot.filename})`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to restore snapshot.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const inspectFilePayload = async (
    text: string,
    filename: string,
    password?: string
  ) => {
    try {
      const preview = await inspectWorkspaceBackupFile(text, filename, password);
      setPendingPreview(preview);
      setPendingPreviewSource(`Imported file (${filename})`);
      setPendingEncrypted(null);
      setError(null);
    } catch (err) {
      if (err instanceof BackupImportError) {
        if (err.code === 'PASSWORD_REQUIRED') {
          setPendingEncrypted({ filename, rawText: text, error: null });
          setPendingPreview(null);
          setError(null);
          return;
        }
        if (err.code === 'WRONG_PASSWORD') {
          setPendingEncrypted({ filename, rawText: text, error: err.message });
          setPendingPreview(null);
          setError(null);
          return;
        }
        setError(err.message);
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Unable to import backup file.'
      );
    }
  };

  const handleImportJsonFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    setError(null);
    setPendingPreview(null);
    setPendingEncrypted(null);
    setBusyId('file_import');
    try {
      const text = await file.text();
      await inspectFilePayload(
        text,
        file.name,
        normalizeBackupPassword(decryptPassword) ? decryptPassword : undefined
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to read backup file.'
      );
    } finally {
      inputEl.value = '';
      setBusyId(null);
    }
  };

  const handleConfirmRestoreMode = async (mode: 'merge' | 'replace') => {
    if (!pendingPreview) return;
    setError(null);
    setBusyId('confirm_restore');
    try {
      await onRestoreWorkspace(
        pendingPreview.workspace,
        pendingPreviewSource || pendingPreview.filename,
        mode
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to apply restored backup.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCloudRestore = async () => {
    if (!onPullFromCloudProvider) return;
    setError(null);
    setBusyId('cloud_live');
    try {
      await onPullFromCloudProvider(destinationId);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to pull from cloud.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadSnapshot = async (snapshot: BackupSnapshotRecord) => {
    setError(null);
    try {
      await downloadSnapshotAsFile(snapshot);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to download snapshot content.'
      );
    }
  };

  return (
    <SwipeableSheet
      open={true}
      onClose={onClose}
      sheetClassName="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[90vh] flex flex-col"
    >
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Restore · {destName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Restore Modal"
            className="w-7.5 h-7.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {destinationId !== 'local_device' &&
            !isSecondaryBackupOnlyProvider(destinationId) &&
            onPullFromCloudProvider && (
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Live Cloud Sync State
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pull and silently LWW-merge the latest notes from {destName}.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === 'cloud_live'}
                  onClick={() => void handleCloudRestore()}
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {busyId === 'cloud_live' ? 'Pulling…' : 'Restore Cloud'}
                </button>
              </div>
            )}

          {/* Import .json backup file from device */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Import Local Backup (.json)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Supports plaintext (jivanlekh-backup-v2) and encrypted snapshots.
              </p>
            </div>
            <label className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="w-3.5 h-3.5" />
              {busyId === 'file_import' ? 'Reading…' : 'Import JSON'}
              <input
                type="file"
                accept={safeAccept}
                className="sr-only"
                onChange={(e) => void handleImportJsonFile(e)}
              />
            </label>
          </div>

          <div className="space-y-1">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <Lock className="w-3.5 h-3.5 text-emerald-600" />
              Decryption Password (if encrypted)
            </label>
            <input
              type="password"
              value={decryptPassword}
              onChange={(e) => setDecryptPassword(e.target.value)}
              placeholder="Enter password for encrypted snapshots or imports"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-lg px-3 py-2"
            >
              {error}
            </p>
          )}

          {(pendingPreview || pendingEncrypted) && (
            <WorkspaceBackupPreviewCard
              preview={pendingPreview}
              pendingEncrypted={pendingEncrypted}
              busy={busyId === 'confirm_restore'}
              onUnlockEncrypted={async (pw) => {
                if (!pendingEncrypted) return;
                await inspectFilePayload(
                  pendingEncrypted.rawText,
                  pendingEncrypted.filename,
                  pw
                );
              }}
              onConfirm={handleConfirmRestoreMode}
              onCancel={() => {
                setPendingPreview(null);
                setPendingEncrypted(null);
              }}
            />
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Rotating Snapshots (Last 5)
              </h4>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {snapshots.length} / 5 stored
              </span>
            </div>

            {snapshots.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No snapshots taken for {destName} yet. Use Backup to create one.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
                          {snap.filename}
                        </span>
                        {snap.encrypted && (
                          <Lock className="w-3 h-3 text-emerald-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {formatDateTime(snap.createdAt)} ·{' '}
                        {snap.itemCount} items · {formatBytes(snap.sizeBytes)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleDownloadSnapshot(snap)}
                        className="h-7.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        JSON
                      </button>
                      <button
                        type="button"
                        disabled={busyId === snap.id}
                        onClick={() => void handleRestoreSnapshot(snap)}
                        className="h-7.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
                      >
                        {busyId === snap.id ? 'Loading…' : 'Restore'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Safety copies (made before imports)
              </h4>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {safetySnapshots.length} / {MAX_SAFETY_SNAPSHOTS} stored
              </span>
            </div>

            {safetySnapshots.length === 0 ? (
              <div className="p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No safety copies yet. A safety copy is saved automatically before every import or replace.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {safetySnapshots.map((snap) => {
                  const noteCountLabel =
                    typeof snap.noteCount === 'number'
                      ? `${snap.noteCount} ${snap.noteCount === 1 ? 'note' : 'notes'}`
                      : `${snap.itemCount} items`;
                  return (
                    <div
                      key={snap.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatDateTime(snap.createdAt)}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {noteCountLabel}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={busyId === snap.id}
                        onClick={() => void handleRestoreSnapshot(snap)}
                        className="h-7.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60 shrink-0"
                      >
                        {busyId === snap.id ? 'Loading…' : 'Restore'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
    </SwipeableSheet>
  );
}
