import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FolderOpen,
  Info,
  Loader2,
  Tag,
  Upload,
} from 'lucide-react';
import type { NotebookItem } from '../types/jivanlekh';
import {
  IMPORT_PROVIDERS,
  type ImportProviderId,
  type NotesImportParseResult,
  type ParsedImportedNote,
  parseImportFilesForProvider,
} from '../lib/notesImporter';

interface Props {
  notebooks: NotebookItem[];
  onImportParsedNotes: (
    notes: ParsedImportedNote[],
    options: {
      targetNotebookId: string | null;
      autoCreateNotebooks: boolean;
      preserveTags: boolean;
    }
  ) => void;
}

export function NotesImporterPanel({ notebooks, onImportParsedNotes }: Props) {
  const [selectedProviderId, setSelectedProviderId] = useState<
    ImportProviderId | ''
  >('');
  const [autoCreateNotebooks, setAutoCreateNotebooks] = useState(true);
  const [targetNotebookId, setTargetNotebookId] = useState<string>('');
  const [preserveTags, setPreserveTags] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseResult, setParseResult] =
    useState<NotesImportParseResult | null>(null);
  const [importDoneSummary, setImportDoneSummary] = useState<string | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const selectedProvider = useMemo(
    () => IMPORT_PROVIDERS.find((p) => p.id === selectedProviderId) ?? null,
    [selectedProviderId]
  );

  const activeNotebooks = useMemo(
    () => notebooks.filter((nb) => !nb.deletedAt),
    [notebooks]
  );

  const runParseFiles = async (files: FileList | File[]) => {
    if (!selectedProviderId || !files || files.length === 0) return;
    setParsing(true);
    setImportDoneSummary(null);
    try {
      const res = await parseImportFilesForProvider(selectedProviderId, files);
      setParseResult(res);
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmImport = () => {
    if (!parseResult || parseResult.notes.length === 0) return;
    onImportParsedNotes(parseResult.notes, {
      targetNotebookId: autoCreateNotebooks ? null : targetNotebookId || null,
      autoCreateNotebooks,
      preserveTags,
    });
    const nbCount = autoCreateNotebooks ? parseResult.notebooks.length : 0;
    const tagCount = preserveTags ? parseResult.tags.length : 0;
    setImportDoneSummary(
      `Imported ${parseResult.notes.length} note(s)${
        nbCount > 0 ? `, ${nbCount} notebook(s)` : ''
      }${tagCount > 0 ? `, and ${tagCount} tag(s)` : ''} from ${parseResult.provider.name}.`
    );
    setParseResult(null);
  };

  return (
    <div className="space-y-4">
      {/* Main Header Card */}
      <div className="rounded-[22px] bg-white dark:bg-slate-900 jl-surface border border-slate-200/85 dark:border-slate-800 jl-border p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Import to JivanLekh
          </p>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100 leading-snug">
                Select a notes app to import from
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                100% local &amp; private — exports are parsed directly inside your browser.
              </p>
            </div>

            <select
              aria-label="Select a notes app to import from"
              value={selectedProviderId}
              onChange={(e) => {
                setSelectedProviderId(e.target.value as ImportProviderId | '');
                setParseResult(null);
                setImportDoneSummary(null);
              }}
              className="h-9 sm:w-64 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 shrink-0"
            >
              <option value="">Select notes app</option>
              {IMPORT_PROVIDERS.map((prov) => (
                <option key={prov.id} value={prov.id}>
                  {prov.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!selectedProvider && !importDoneSummary && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {IMPORT_PROVIDERS.map((prov) => (
              <button
                key={prov.id}
                type="button"
                onClick={() => {
                  setSelectedProviderId(prov.id);
                  setParseResult(null);
                  setImportDoneSummary(null);
                }}
                className="px-2.5 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:border-emerald-400 dark:hover:border-emerald-700 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 text-left transition"
              >
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {prov.name}
                </div>
                <div className="text-[10.5px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                  {prov.extensionsLabel}
                </div>
              </button>
            ))}
          </div>
        )}

        {importDoneSummary && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-200 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{importDoneSummary}</span>
          </div>
        )}

        {selectedProvider && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
            {/* Export Instructions */}
            <div className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/75 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  How to export from {selectedProvider.name}
                </span>
                <span className="text-[10.5px] font-mono px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                  {selectedProvider.extensionsLabel}
                </span>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedProvider.instructions.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>

            {/* Import Options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex items-center justify-between gap-2 cursor-pointer">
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

              <label className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex items-center justify-between gap-2 cursor-pointer">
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
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="">
                    Default Notebook (
                    {activeNotebooks.find((nb) => nb.isDefault)?.name ?? 'General'}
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

            {/* Drag & Drop File Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files?.length) {
                  void runParseFiles(e.dataTransfer.files);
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
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Upload className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {parsing
                    ? `Reading ${selectedProvider.name} export…`
                    : `Drop your ${selectedProvider.name} files or archive here`}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Accepted formats: {selectedProvider.extensionsLabel}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Select Files
                </button>
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => folderInputRef.current?.click()}
                  className="h-8 px-3.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Select Folder
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept={selectedProvider.accept}
                multiple
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void runParseFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              <input
                ref={folderInputRef}
                type="file"
                multiple
                {...({
                  webkitdirectory: '',
                  directory: '',
                } as React.InputHTMLAttributes<HTMLInputElement>)}
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void runParseFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
            </div>

            {/* Parse Results Preview & Final Import CTA */}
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
                  <div className="flex items-center gap-2 text-[11px] font-semibold tabular-nums">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                      {parseResult.notes.length} note(s)
                    </span>
                    {autoCreateNotebooks && parseResult.notebooks.length > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300">
                        {parseResult.notebooks.length} notebook(s)
                      </span>
                    )}
                    {preserveTags && parseResult.tags.length > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
                        {parseResult.tags.length} tag(s)
                      </span>
                    )}
                  </div>
                </div>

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
                        className="text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{w}</span>
                      </p>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setParseResult(null)}
                    className="h-8 px-3 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={parseResult.notes.length === 0}
                    onClick={handleConfirmImport}
                    className="h-8 px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 shadow-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Import {parseResult.notes.length} Note
                    {parseResult.notes.length === 1 ? '' : 's'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
