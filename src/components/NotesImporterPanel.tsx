import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FolderOpen,
  History,
  Info,
  Loader2,
  RotateCcw,
  Tag,
  Upload,
} from 'lucide-react';
import type {
  AttachmentMeta,
  JivanlekhWorkspaceData,
  NotebookItem,
  NoteItem,
  TagItem,
} from '../types/jivanlekh';
import { TagAutocompleteInput } from './ui/TagAutocompleteInput';
import { formatDateTime } from '../lib/dateFormat';
import {
  buildSafeFileAccept,
  estimateImportQuotaImpact,
  getRecentImportBatches,
  hasLossReportItems,
  IMPORT_PROVIDERS,
  isAndroidEnvironment,
  partitionDuplicateNotes,
  previewImportedNotesRepair,
  type ImportProviderId,
  type ImportQuotaImpact,
  type ImportRepairPreview,
  type NotesImportParseResult,
  type ParsedImportedNote,
  type ParsedNotesImportOptions,
  type ParsedNotesImportResult,
  type RepairImportedNotesResult,
  type UndoImportBatchResult,
  parseImportFilesForProvider,
} from '../lib/notesImporter';
import {
  BackupImportError,
  detectJivanlekhBackupPayload,
  formatBackupPreviewCounts,
  inspectWorkspaceBackupFile,
  type WorkspaceBackupPreview,
} from '../lib/backupExportImport';
import {
  WorkspaceBackupPreviewCard,
  type PendingEncryptedBackupFile,
} from './WorkspaceBackupPreviewCard';

export interface WorkspaceImportOutcome {
  safetySnapshotFilename?: string;
  safetyWarning?: string;
}

interface Props {
  notes?: NoteItem[];
  notebooks: NotebookItem[];
  tags?: TagItem[];
  attachments?: AttachmentMeta[];
  onImportWorkspace: (
    data: JivanlekhWorkspaceData,
    label: string,
    mode: 'merge' | 'replace'
  ) => Promise<WorkspaceImportOutcome>;
  onImportParsedNotes: (
    notes: ParsedImportedNote[],
    options: ParsedNotesImportOptions
  ) => Promise<ParsedNotesImportResult>;
  onUndoImportBatch?: (batchId: string) => Promise<UndoImportBatchResult>;
  onRepairImportedNotes?: (
    repairs: Array<{ noteId: string; after: string }>
  ) => Promise<RepairImportedNotesResult>;
}

function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function NotesImporterPanel({
  notes = [],
  notebooks,
  tags = [],
  attachments = [],
  onImportWorkspace,
  onImportParsedNotes,
  onUndoImportBatch,
  onRepairImportedNotes,
}: Props) {
  const [selectedProviderId, setSelectedProviderId] = useState<
    ImportProviderId | ''
  >('');
  const [autoCreateNotebooks, setAutoCreateNotebooks] = useState(true);
  const [targetNotebookId, setTargetNotebookId] = useState<string>('');
  const [preserveTags, setPreserveTags] = useState(true);
  const [extraTags, setExtraTags] = useState<string[]>([]);
  const [importDuplicates, setImportDuplicates] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{
    processed: number;
    total: number;
  } | null>(null);
  const [undoingBatchId, setUndoingBatchId] = useState<string | null>(null);
  const [confirmUndoBatchId, setConfirmUndoBatchId] = useState<string | null>(null);
  const [repairPreview, setRepairPreview] = useState<ImportRepairPreview | null>(null);
  const [repairRunning, setRepairRunning] = useState(false);
  const [parseResult, setParseResult] =
    useState<NotesImportParseResult | null>(null);
  const [quotaImpact, setQuotaImpact] = useState<ImportQuotaImpact | null>(null);
  const [backupPreview, setBackupPreview] =
    useState<WorkspaceBackupPreview | null>(null);
  const [pendingEncrypted, setPendingEncrypted] =
    useState<PendingEncryptedBackupFile | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importDoneSummary, setImportDoneSummary] = useState<string | null>(
    null
  );
  const [lastImportedBatchId, setLastImportedBatchId] = useState<string | null>(
    null
  );

  const cancelImportRef = useRef(false);
  const fileInputId = useId();
  const folderInputId = useId();
  const isAndroid = useMemo(() => isAndroidEnvironment(), []);

  const selectedProvider = useMemo(
    () => IMPORT_PROVIDERS.find((p) => p.id === selectedProviderId) ?? null,
    [selectedProviderId]
  );

  const activeNotebooks = useMemo(
    () => notebooks.filter((nb) => !nb.deletedAt),
    [notebooks]
  );

  const duplicatePartition = useMemo(() => {
    if (!parseResult) return null;
    return partitionDuplicateNotes(parseResult.notes, notes);
  }, [parseResult, notes]);

  const notesToImport = useMemo(() => {
    if (!parseResult) return [];
    if (importDuplicates || !duplicatePartition) return parseResult.notes;
    return duplicatePartition.uniqueNotes;
  }, [parseResult, importDuplicates, duplicatePartition]);

  const previewCounts = useMemo(() => {
    const nbSet = new Set<string>();
    const tagSet = new Set<string>();
    const seenAttIds = new Set<string>();
    let images = 0;
    let files = 0;
    for (const n of notesToImport) {
      if (autoCreateNotebooks && n.notebookName) {
        nbSet.add(n.notebookName.trim().toLowerCase());
      }
      if (preserveTags) {
        for (const t of n.tags) {
          const clean = t.trim().toLowerCase();
          if (clean) tagSet.add(clean);
        }
      }
      for (const att of n.attachments ?? []) {
        if (seenAttIds.has(att.id)) continue;
        seenAttIds.add(att.id);
        if (att.isImage) images += 1;
        else files += 1;
      }
    }
    return {
      notes: notesToImport.length,
      notebooks: nbSet.size,
      tags: tagSet.size,
      images,
      files,
    };
  }, [notesToImport, autoCreateNotebooks, preserveTags]);

  const hasImportedNotes = useMemo(
    () => notes.some((n) => !n.deletedAt && Boolean(n.importBatchId)),
    [notes]
  );

  const recentBatches = useMemo(
    () =>
      getRecentImportBatches(notes, Date.now(), {
        notebooks,
        tags,
        attachments,
      }),
    [notes, notebooks, tags, attachments]
  );

  useEffect(() => {
    let cancelled = false;
    if (!parseResult || notesToImport.length === 0) {
      setQuotaImpact(null);
      return;
    }
    void estimateImportQuotaImpact(notesToImport).then((impact) => {
      if (!cancelled) setQuotaImpact(impact);
    });
    return () => {
      cancelled = true;
    };
  }, [parseResult, notesToImport]);

  const resetMessages = () => {
    setParseResult(null);
    setQuotaImpact(null);
    setBackupPreview(null);
    setPendingEncrypted(null);
    setImportError(null);
    setImportDoneSummary(null);
    setLastImportedBatchId(null);
    setImportDuplicates(false);
    setImportProgress(null);
  };

  const inspectSingleBackupFile = async (
    fileText: string,
    filename: string,
    password?: string
  ): Promise<void> => {
    try {
      const preview = await inspectWorkspaceBackupFile(
        fileText,
        filename,
        password
      );
      setBackupPreview(preview);
      setPendingEncrypted(null);
      setImportError(null);
    } catch (err) {
      if (err instanceof BackupImportError) {
        if (err.code === 'PASSWORD_REQUIRED') {
          setPendingEncrypted({
            filename,
            rawText: fileText,
            error: null,
          });
          setBackupPreview(null);
          setImportError(null);
          return;
        }
        if (err.code === 'WRONG_PASSWORD') {
          setPendingEncrypted({
            filename,
            rawText: fileText,
            error: err.message,
          });
          setBackupPreview(null);
          setImportError(null);
          return;
        }
        setImportError(err.message);
        return;
      }
      setImportError(
        err instanceof Error
          ? err.message
          : 'Could not read the selected backup file.'
      );
    }
  };

  const runParseFiles = async (files: File[]) => {
    if (!selectedProviderId) {
      setImportError('Please select a source format first.');
      return;
    }
    if (!files || files.length === 0) {
      setImportError('No file was selected. Please try choosing a file again.');
      return;
    }

    setParsing(true);
    setImportError(null);
    setImportDoneSummary(null);
    setLastImportedBatchId(null);
    setParseResult(null);
    setQuotaImpact(null);
    setBackupPreview(null);
    setPendingEncrypted(null);
    setImportDuplicates(false);

    try {
      if (selectedProviderId === 'jivanlekh_backup') {
        const primaryFile = files[0];
        let text: string;
        try {
          text = await primaryFile.text();
        } catch (readErr) {
          setImportError(
            `Could not read "${primaryFile.name}": ${
              readErr instanceof Error ? readErr.message : 'file read failed'
            }`
          );
          return;
        }
        await inspectSingleBackupFile(text, primaryFile.name);
        return;
      }

      if (files.length === 1) {
        const file = files[0];
        const lowerName = file.name.toLowerCase();
        const looksLikeJsonFile =
          lowerName.endsWith('.json') ||
          lowerName.endsWith('.jlbackup') ||
          file.type === 'application/json' ||
          file.type === 'text/plain' ||
          !lowerName.includes('.');

        if (
          looksLikeJsonFile &&
          !lowerName.endsWith('.zip') &&
          !lowerName.endsWith('.mdz')
        ) {
          try {
            const text = await file.text();
            const detected = detectJivanlekhBackupPayload(text);
            if (detected.isJivanlekhBackup) {
              await inspectSingleBackupFile(text, file.name);
              return;
            }
          } catch {
            // Fall through to standard provider parser which will surface errors
          }
        }
      }

      const res = await parseImportFilesForProvider(selectedProviderId, files);
      if (res.notes.length === 0) {
        const reason =
          res.warnings.length > 0
            ? res.warnings.join(' ')
            : `Wrong format: no readable notes were found in the selected file(s) for ${res.provider.name}.`;
        setImportError(reason);
        setParseResult(null);
        return;
      }
      setParseResult(res);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Failed to read or parse the selected file(s).'
      );
      setParseResult(null);
    } finally {
      setParsing(false);
    }
  };

  const handleFileInputChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const inputEl = e.currentTarget;
    const pickedFiles = inputEl.files ? Array.from(inputEl.files) : [];
    if (pickedFiles.length === 0) {
      return;
    }
    try {
      await runParseFiles(pickedFiles);
    } finally {
      inputEl.value = '';
    }
  };

  const handleConfirmBackupImport = async (mode: 'merge' | 'replace') => {
    if (!backupPreview) return;
    setImportError(null);
    try {
      const outcome = await onImportWorkspace(
        backupPreview.workspace,
        backupPreview.filename,
        mode
      );
      const countText = formatBackupPreviewCounts(backupPreview.counts);
      const modeVerb =
        mode === 'replace'
          ? 'Replaced workspace with'
          : 'Merged backup into current notes:';
      const safetyNote = outcome?.safetyWarning
        ? ` Warning: ${outcome.safetyWarning}`
        : outcome?.safetySnapshotFilename
          ? ` Safety snapshot saved (${outcome.safetySnapshotFilename}).`
          : '';
      setImportDoneSummary(
        `${modeVerb} ${countText} from ${backupPreview.filename}.${safetyNote}`
      );
      setLastImportedBatchId(null);
      setBackupPreview(null);
      setPendingEncrypted(null);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Failed to import backup.'
      );
    }
  };

  const handleConfirmImport = async () => {
    if (!parseResult || notesToImport.length === 0) return;
    if (quotaImpact?.exceedsRemaining) {
      setImportError(
        `Import refused: incoming data (${formatBytesCompact(
          quotaImpact.incomingBytes
        )}) exceeds remaining device storage (${formatBytesCompact(
          quotaImpact.remainingBytes ?? 0
        )}). Free space before importing.`
      );
      return;
    }

    setImportError(null);
    setImportDoneSummary(null);
    setLastImportedBatchId(null);
    setImporting(true);
    cancelImportRef.current = false;
    setImportProgress({ processed: 0, total: notesToImport.length });

    try {
      const result = await onImportParsedNotes(notesToImport, {
        targetNotebookId: autoCreateNotebooks ? null : targetNotebookId || null,
        autoCreateNotebooks,
        preserveTags,
        extraTags: extraTags.length > 0 ? extraTags : undefined,
        onProgress: (processed, total) => {
          setImportProgress({ processed, total });
        },
        isCancelled: () => cancelImportRef.current,
      });

      if (result.cancelled) {
        setImportError('Import cancelled. No notes were added.');
        return;
      }

      if (!result.ok) {
        setImportError(
          result.error || 'Import failed: changes could not be verified on disk.'
        );
        return;
      }

      const skippedDupCount =
        !importDuplicates && duplicatePartition
          ? duplicatePartition.duplicateCount
          : 0;
      const safetyNote = result.safetyWarning
        ? ` Warning: ${result.safetyWarning}`
        : result.safetySnapshotFilename
          ? ` Safety snapshot saved.`
          : '';
      const skippedNote =
        skippedDupCount > 0 ? ` (${skippedDupCount} duplicates skipped)` : '';

      const summaryParts = [
        `${result.notesCount} note(s)`,
        result.notebooksCreated > 0 ? `${result.notebooksCreated} notebook(s)` : '',
        result.tagsCreated > 0 ? `${result.tagsCreated} tag(s)` : '',
        (result.imagesCount ?? 0) > 0 ? `${result.imagesCount} image(s)` : '',
        (result.filesCount ?? 0) > 0 ? `${result.filesCount} file(s)` : '',
      ].filter(Boolean);

      setImportDoneSummary(
        `Imported ${summaryParts.join(', ')} from ${parseResult.provider.name}${skippedNote}.${safetyNote}`
      );
      setLastImportedBatchId(result.batchId ?? null);
      setParseResult(null);
      setExtraTags([]);
      setQuotaImpact(null);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Failed to import notes.'
      );
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const handleUndoBatch = async (batchId: string, skipConfirm = false) => {
    if (!onUndoImportBatch) return;
    const batchInfo = recentBatches.find((b) => b.batchId === batchId);
    if (!skipConfirm && batchInfo && batchInfo.editedCount > 0) {
      setConfirmUndoBatchId(batchId);
      return;
    }
    setConfirmUndoBatchId(null);
    setUndoingBatchId(batchId);
    setImportError(null);
    try {
      const res = await onUndoImportBatch(batchId);
      if (!res.ok) {
        setImportError(res.error || 'Could not undo this import batch.');
        return;
      }
      if (lastImportedBatchId === batchId) {
        setLastImportedBatchId(null);
      }
      const undoParts = [
        `${res.undoneCount} note(s)`,
        (res.attachmentsRemoved ?? 0) > 0 ? `${res.attachmentsRemoved} attachment(s)` : '',
        (res.notebooksRemoved ?? 0) > 0 ? `${res.notebooksRemoved} notebook(s)` : '',
        (res.tagsRemoved ?? 0) > 0 ? `${res.tagsRemoved} tag(s)` : '',
      ].filter(Boolean);
      setImportDoneSummary(
        `Undid import: moved ${undoParts.join(', ')} to Trash.`
      );
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Could not undo this import batch.'
      );
    } finally {
      setUndoingBatchId(null);
    }
  };

  const safeAccept = selectedProvider
    ? buildSafeFileAccept(selectedProvider.accept)
    : buildSafeFileAccept();

  const progressPct = importProgress && importProgress.total > 0
    ? Math.min(100, Math.round((importProgress.processed / importProgress.total) * 100))
    : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Import to JivanLekh
          </p>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100 leading-snug">
                Select a backup or notes app to import from
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Processed locally on your device — imported files are read directly in your browser and never uploaded by the importer.
              </p>
            </div>

            <select
              aria-label="Select a notes app to import from"
              value={selectedProviderId}
              onChange={(e) => {
                setSelectedProviderId(e.target.value as ImportProviderId | '');
                resetMessages();
              }}
              className="min-h-[44px] sm:w-64 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 shrink-0"
            >
              <option value="">Select source format</option>
              {IMPORT_PROVIDERS.map((prov) => (
                <option key={prov.id} value={prov.id}>
                  {prov.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!selectedProvider && !importDoneSummary && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 gap-2">
            {IMPORT_PROVIDERS.map((prov) => (
              <button
                key={prov.id}
                type="button"
                onClick={() => {
                  setSelectedProviderId(prov.id);
                  resetMessages();
                }}
                className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-left transition-colors ${
                  prov.id === 'jivanlekh_backup'
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 hover:border-emerald-500'
                    : prov.experimental
                      ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 hover:border-amber-400'
                      : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-emerald-400 dark:hover:border-emerald-700 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20'
                }`}
              >
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 leading-snug">
                  {prov.name}
                </div>
                <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {prov.extensionsLabel}
                </div>
              </button>
            ))}
          </div>
        )}

        {importDoneSummary && (
          <div
            role="status"
            className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-200 font-medium"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span className="break-words">{importDoneSummary}</span>
            </div>
            {lastImportedBatchId && onUndoImportBatch && (
              <button
                type="button"
                disabled={undoingBatchId === lastImportedBatchId}
                onClick={() => void handleUndoBatch(lastImportedBatchId)}
                className="min-h-[44px] px-3.5 rounded-full border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {undoingBatchId === lastImportedBatchId
                  ? 'Undoing…'
                  : 'Undo this import'}
              </button>
            )}
          </div>
        )}

        {importError && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200 font-medium"
          >
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <p className="font-semibold">Import notice</p>
              <p className="break-words font-normal">{importError}</p>
            </div>
          </div>
        )}

        {selectedProvider && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <div className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/75 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  How to import · {selectedProvider.name}
                </span>
                <span className="text-[10.5px] font-mono px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                  {selectedProvider.extensionsLabel}
                </span>
              </div>
              {selectedProvider.experimental && (
                <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Experimental importer — encrypted backups cannot be decrypted locally.
                </p>
              )}
              <ol className="list-decimal list-inside space-y-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedProvider.instructions.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>

            {selectedProvider.id !== 'jivanlekh_backup' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="min-h-[44px] p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex items-center justify-between gap-2 cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Auto-create Notebooks
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Map source folders/notebooks automatically
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoCreateNotebooks}
                      onChange={(e) => setAutoCreateNotebooks(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded shrink-0"
                    />
                  </label>

                  <label className="min-h-[44px] p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex items-center justify-between gap-2 cursor-pointer">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Preserve Tags &amp; Labels
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Import frontmatter, Keep labels &amp; #tags
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={preserveTags}
                      onChange={(e) => setPreserveTags(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded shrink-0"
                    />
                  </label>
                </div>

                {!autoCreateNotebooks && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Target Notebook
                    </span>
                    <select
                      value={targetNotebookId}
                      onChange={(e) => setTargetNotebookId(e.target.value)}
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <option value="">
                        Default Notebook (
                        {activeNotebooks.find((nb) => nb.isDefault)?.name ??
                          'General'}
                        )
                      </option>
                      {activeNotebooks.map((nb) => (
                        <option key={nb.id} value={nb.id}>
                          {nb.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files
                  ? Array.from(e.dataTransfer.files)
                  : [];
                if (dropped.length > 0) {
                  void runParseFiles(dropped);
                }
              }}
              className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors space-y-3 ${
                isDragging
                  ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-slate-300/90 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 hover:border-emerald-400/80'
              }`}
            >
              <div className="w-10 h-10 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                {parsing ? (
                  <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Upload className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {parsing
                    ? `Reading ${selectedProvider.name}…`
                    : `Choose or drop your ${selectedProvider.name} file(s)`}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Accepted formats: {selectedProvider.extensionsLabel}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <label
                  htmlFor={fileInputId}
                  className={`min-h-[44px] px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer select-none ${
                    parsing || importing ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Select Files
                </label>
                {selectedProvider.id !== 'jivanlekh_backup' && !isAndroid && (
                  <label
                    htmlFor={folderInputId}
                    className={`min-h-[44px] px-4 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer select-none ${
                      parsing || importing ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Select Folder
                  </label>
                )}
              </div>

              {isAndroid && selectedProvider.id !== 'jivanlekh_backup' && (
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  On Android, use Select Files to pick individual notes or a .zip archive.
                </p>
              )}

              <input
                id={fileInputId}
                type="file"
                accept={safeAccept}
                multiple={selectedProvider.id !== 'jivanlekh_backup'}
                disabled={parsing || importing}
                className="sr-only"
                onChange={(e) => void handleFileInputChange(e)}
              />
              {selectedProvider.id !== 'jivanlekh_backup' && !isAndroid && (
                <input
                  id={folderInputId}
                  type="file"
                  multiple
                  disabled={parsing || importing}
                  {...({
                    webkitdirectory: '',
                    directory: '',
                  } as React.InputHTMLAttributes<HTMLInputElement>)}
                  className="sr-only"
                  onChange={(e) => void handleFileInputChange(e)}
                />
              )}
            </div>

            {(backupPreview || pendingEncrypted) && (
              <WorkspaceBackupPreviewCard
                preview={backupPreview}
                pendingEncrypted={pendingEncrypted}
                onUnlockEncrypted={async (pw) => {
                  if (!pendingEncrypted) return;
                  await inspectSingleBackupFile(
                    pendingEncrypted.rawText,
                    pendingEncrypted.filename,
                    pw
                  );
                }}
                onConfirm={handleConfirmBackupImport}
                onCancel={() => {
                  setBackupPreview(null);
                  setPendingEncrypted(null);
                }}
              />
            )}

            {parseResult && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Ready to import from {parseResult.provider.name}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Scanned {parseResult.filesProcessed} file(s) locally
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tabular-nums">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                      {previewCounts.notes} note(s)
                    </span>
                    {autoCreateNotebooks && previewCounts.notebooks > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300">
                        {previewCounts.notebooks} notebook(s)
                      </span>
                    )}
                    {preserveTags && previewCounts.tags > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
                        {previewCounts.tags} tag(s)
                      </span>
                    )}
                    {previewCounts.images > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300">
                        {previewCounts.images} image(s)
                      </span>
                    )}
                    {previewCounts.files > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {previewCounts.files} file(s)
                      </span>
                    )}
                  </div>
                </div>

                {/* Duplicate Detection Banner */}
                {duplicatePartition && duplicatePartition.duplicateCount > 0 && (
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span className="text-xs text-slate-700 dark:text-slate-200 font-medium">
                      {importDuplicates
                        ? `Including ${duplicatePartition.duplicateCount} duplicate(s)`
                        : `${duplicatePartition.duplicateCount} duplicates skipped`}
                    </span>
                    <label className="min-h-[44px] inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={importDuplicates}
                        onChange={(e) => setImportDuplicates(e.target.checked)}
                        className="w-4 h-4 accent-emerald-600 rounded"
                      />
                      Import anyway
                    </label>
                  </div>
                )}

                {/* Storage Quota Warning (>70% remaining) */}
                {quotaImpact?.exceedsWarningThreshold && (
                  <div
                    role="alert"
                    className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                      quotaImpact.exceedsRemaining
                        ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200'
                        : 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-semibold">
                        {quotaImpact.exceedsRemaining
                          ? 'Insufficient storage space for this import'
                          : 'This import uses over 70% of remaining storage'}
                      </p>
                      <p className="text-[11px] font-normal">
                        Estimated size: {formatBytesCompact(quotaImpact.incomingBytes)}
                        {quotaImpact.remainingBytes !== null
                          ? ` of ${formatBytesCompact(quotaImpact.remainingBytes)} remaining.`
                          : '.'}
                      </p>
                    </div>
                  </div>
                )}

                {/* Honest Loss Report */}
                {hasLossReportItems(parseResult.lossReport) && (
                  <div className="p-3 rounded-xl bg-amber-50/85 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 space-y-2">
                    <p className="text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Items that will not be imported
                    </p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-amber-800 dark:text-amber-300 tabular-nums">
                      {parseResult.lossReport.images > 0 && (
                        <span>{parseResult.lossReport.images} image(s)</span>
                      )}
                      {parseResult.lossReport.attachments > 0 && (
                        <span>{parseResult.lossReport.attachments} attachment/resource(s)</span>
                      )}
                      {parseResult.lossReport.drawings > 0 && (
                        <span>{parseResult.lossReport.drawings} drawing(s)</span>
                      )}
                      {parseResult.lossReport.unsupportedFiles > 0 && (
                        <span>{parseResult.lossReport.unsupportedFiles} unsupported file(s)</span>
                      )}
                    </div>
                    {parseResult.lossReport.perFile.length > 0 && (
                      <ul className="space-y-1 text-[11px] text-amber-800/90 dark:text-amber-300/90 max-h-28 overflow-y-auto">
                        {parseResult.lossReport.perFile.map((entry) => (
                          <li key={entry.fileName} className="truncate">
                            <span className="font-semibold">{entry.fileName}:</span>{' '}
                            {[
                              entry.images ? `${entry.images} img` : '',
                              entry.attachments ? `${entry.attachments} attachment` : '',
                              entry.drawings ? `${entry.drawings} drawing` : '',
                              entry.unsupportedFiles ? `${entry.unsupportedFiles} unsupported` : '',
                            ]
                              .filter(Boolean)
                              .join(', ')}
                            {entry.notes.length > 0 ? ` (${entry.notes.join('; ')})` : ''}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {parseResult.notes.length > 0 && (
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-100 dark:border-slate-800">
                    {parseResult.notes.slice(0, 25).map((n, idx) => (
                      <div
                        key={idx}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {n.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 text-[10.5px] text-slate-400">
                          {n.notebookName && autoCreateNotebooks && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 max-w-28 truncate">
                              {n.notebookName}
                            </span>
                          )}
                          {preserveTags && n.tags.length > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-slate-500">
                              <Tag className="w-2.5 h-2.5" />
                              {n.tags.length}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                    {parseResult.notes.length > 25 && (
                      <div className="px-3 py-1.5 text-[11px] text-slate-400 text-center">
                        +{parseResult.notes.length - 25} more note(s)
                      </div>
                    )}
                  </div>
                )}

                {parseResult.warnings.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 space-y-1">
                    {parseResult.warnings.map((w, idx) => (
                      <p
                        key={idx}
                        className="text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span className="break-words">{w}</span>
                      </p>
                    ))}
                  </div>
                )}

                {importing && importProgress && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>Importing notes…</span>
                      <span>
                        {importProgress.processed} / {importProgress.total} ({progressPct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-transform origin-left motion-reduce:transition-none"
                        style={{ transform: `scaleX(${progressPct / 100})` }}
                      />
                    </div>
                  </div>
                )}

                {/* Optional extra tags applied to all imported notes */}
                <div className="p-2.5 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] space-y-2">
                  <div className="text-[11px] font-semibold text-[var(--jl-on-surface)]">
                    Add tags to imported notes (optional)
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {extraTags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--jl-primary)]"
                      >
                        <span>#{t}</span>
                        <button
                          type="button"
                          aria-label={`Remove import tag ${t}`}
                          onClick={() =>
                            setExtraTags((prev) => prev.filter((x) => x !== t))
                          }
                          className="text-[var(--jl-muted)] hover:text-[var(--jl-danger)]"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    <TagAutocompleteInput
                      existingTags={tags}
                      notes={notes}
                      excludeTags={extraTags}
                      placeholder="+ tag"
                      ariaLabel="Add extra tag to imported notes"
                      onSelectTag={(selectedName) => {
                        const clean = selectedName.trim().replace(/^#+/, '');
                        if (!clean) return;
                        const k = clean.toLowerCase();
                        setExtraTags((prev) =>
                          prev.some((x) => x.toLowerCase() === k)
                            ? prev
                            : [...prev, clean]
                        );
                      }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (importing) {
                        cancelImportRef.current = true;
                      } else {
                        setParseResult(null);
                        setExtraTags([]);
                        setQuotaImpact(null);
                      }
                    }}
                    className="min-h-[44px] px-4 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={
                      importing ||
                      notesToImport.length === 0 ||
                      Boolean(quotaImpact?.exceedsRemaining)
                    }
                    onClick={() => void handleConfirmImport()}
                    className="min-h-[44px] px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 shadow-xs"
                  >
                    {importing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    {importing
                      ? 'Importing…'
                      : `Import ${notesToImport.length} Note${notesToImport.length === 1 ? '' : 's'}`}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Recent Imports (7-day Undo Window) */}
      {recentBatches.length > 0 && onUndoImportBatch && (
        <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Recent imports (undo available for 7 days)
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-100 dark:border-slate-800">
            {recentBatches.map((batch) => (
              <div key={batch.batchId} className="px-3 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {batch.noteCount} note{batch.noteCount === 1 ? '' : 's'} imported
                      {batch.attachmentCount > 0
                        ? ` · ${batch.attachmentCount} file${batch.attachmentCount === 1 ? '' : 's'}`
                        : ''}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {formatDateTime(batch.importedAt)}
                      {batch.editedCount > 0
                        ? ` · ${batch.editedCount} edited since import`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={undoingBatchId === batch.batchId}
                    onClick={() => void handleUndoBatch(batch.batchId)}
                    className="min-h-[44px] px-3.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-700 dark:hover:text-rose-300 hover:border-rose-300 dark:hover:border-rose-800 disabled:opacity-50 shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {undoingBatchId === batch.batchId ? 'Undoing…' : 'Undo this import'}
                  </button>
                </div>
                {confirmUndoBatchId === batch.batchId && (
                  <div
                    role="alert"
                    className="p-2.5 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/35 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-amber-900 dark:text-amber-200"
                  >
                    <span>
                      {batch.editedCount} note{batch.editedCount === 1 ? ' was' : 's were'} edited since this import. Undoing moves all items created by this batch to Trash.
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmUndoBatchId(null)}
                        className="min-h-[36px] px-3 rounded-full border border-amber-300 dark:border-amber-700 text-xs font-semibold"
                      >
                        Keep batch
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleUndoBatch(batch.batchId, true)}
                        className="min-h-[36px] px-3 rounded-full bg-rose-600 text-white text-xs font-semibold"
                      >
                        Undo anyway
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Repair Already-Imported Notes (HTML cleanup, stray escapes, Joplin :/id note links) */}
      {hasImportedNotes && onRepairImportedNotes && (
        <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Repair imported notes
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Converts raw HTML tables/blocks, removes stray escapes (like 1\.), and restores Joplin note links while skipping notes you edited. Backs up first.
              </p>
            </div>
            <button
              type="button"
              disabled={repairRunning}
              onClick={() => {
                setImportError(null);
                setRepairPreview(previewImportedNotesRepair(notes));
              }}
              className="min-h-[44px] px-4 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 hover:border-emerald-400 shrink-0 disabled:opacity-50"
            >
              Preview repairs
            </button>
          </div>

          {repairPreview && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-semibold tabular-nums">
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                  {repairPreview.itemsToRepair.length} to repair
                </span>
                <span className="px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                  {repairPreview.totalImportedChecked} checked
                </span>
                {repairPreview.skippedEditedCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300">
                    {repairPreview.skippedEditedCount} edited (skipped)
                  </span>
                )}
              </div>

              {repairPreview.skippedEditedCount > 0 && (
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  Skipped edited notes: {repairPreview.skippedEditedTitles.slice(0, 8).join(', ')}
                  {repairPreview.skippedEditedTitles.length > 8
                    ? ` +${repairPreview.skippedEditedTitles.length - 8} more`
                    : ''}
                </p>
              )}

              {repairPreview.itemsToRepair.length === 0 ? (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  All unedited imported notes are already clean — nothing to repair.
                </p>
              ) : (
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-700 rounded-lg border border-slate-200/70 dark:border-slate-700 bg-white dark:bg-slate-900">
                  {repairPreview.itemsToRepair.map((item) => (
                    <div key={item.noteId} className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                        {item.title}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                        {[
                          item.htmlBlocksFixed ? `${item.htmlBlocksFixed} HTML` : '',
                          item.escapesFixed ? `${item.escapesFixed} escape${item.escapesFixed === 1 ? '' : 's'}` : '',
                          item.noteLinksFixed ? `${item.noteLinksFixed} link${item.noteLinksFixed === 1 ? '' : 's'}` : '',
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={repairRunning}
                  onClick={() => setRepairPreview(null)}
                  className="min-h-[38px] px-3.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Close
                </button>
                {repairPreview.itemsToRepair.length > 0 && (
                  <button
                    type="button"
                    disabled={repairRunning}
                    onClick={() => {
                      void (async () => {
                        setRepairRunning(true);
                        setImportError(null);
                        try {
                          const res = await onRepairImportedNotes(
                            repairPreview.itemsToRepair.map((item) => ({
                              noteId: item.noteId,
                              after: item.after,
                            }))
                          );
                          if (!res.ok) {
                            setImportError(res.error || 'Could not repair imported notes.');
                            return;
                          }
                          const snapNote = res.safetyWarning
                            ? ` Warning: ${res.safetyWarning}`
                            : res.safetySnapshotFilename
                              ? ' Safety snapshot saved.'
                              : '';
                          setImportDoneSummary(
                            `Repaired ${res.repairedCount} imported note(s).${snapNote}`
                          );
                          setRepairPreview(null);
                        } catch (err) {
                          setImportError(
                            err instanceof Error ? err.message : 'Could not repair imported notes.'
                          );
                        } finally {
                          setRepairRunning(false);
                        }
                      })();
                    }}
                    className="min-h-[38px] px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {repairRunning
                      ? 'Backing up & repairing…'
                      : `Back up & Repair ${repairPreview.itemsToRepair.length} Note${repairPreview.itemsToRepair.length === 1 ? '' : 's'}`}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
