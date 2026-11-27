import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FolderInput,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { WorkspaceSpaceItem } from '../types/jivanlekh';
import { DEFAULT_WORKSPACE_ID } from '../lib/storage';

interface Props {
  open: boolean;
  targetWorkspace: WorkspaceSpaceItem | null;
  allWorkspaces: WorkspaceSpaceItem[];
  workspaceNoteCounts: Record<string, number>;
  workspaceNotebookCounts: Record<string, number>;
  onClose: () => void;
  onCreateWorkspace: (name: string) => WorkspaceSpaceItem | null;
  onMoveWorkspaceItems: (fromWorkspaceId: string, toWorkspaceId: string) => void;
  onConfirmDeleteWorkspace: (workspaceId: string) => void;
}

export function DeleteWorkspaceModal({
  open,
  targetWorkspace,
  allWorkspaces,
  workspaceNoteCounts,
  workspaceNotebookCounts,
  onClose,
  onCreateWorkspace,
  onMoveWorkspaceItems,
  onConfirmDeleteWorkspace,
}: Props) {
  const otherWorkspaces = useMemo(
    () =>
      targetWorkspace
        ? allWorkspaces.filter((w) => w.id !== targetWorkspace.id)
        : [],
    [allWorkspaces, targetWorkspace]
  );

  // Suggest the best destination workspace (prefer Personal, then most populated)
  const suggestedWorkspace = useMemo(() => {
    if (otherWorkspaces.length === 0) return null;
    const personal = otherWorkspaces.find((w) => w.id === DEFAULT_WORKSPACE_ID);
    if (personal) return personal;
    return [...otherWorkspaces].sort(
      (a, b) =>
        (workspaceNoteCounts[b.id] ?? 0) - (workspaceNoteCounts[a.id] ?? 0)
    )[0];
  }, [otherWorkspaces, workspaceNoteCounts]);

  const [selectedDestId, setSelectedDestId] = useState<string>('');
  const [movedToName, setMovedToName] = useState<string | null>(null);
  const [newSpaceDraft, setNewSpaceDraft] = useState('');
  const [creatingNew, setCreatingNew] = useState(false);

  useEffect(() => {
    if (!open || !targetWorkspace) return;
    setMovedToName(null);
    setCreatingNew(false);
    setNewSpaceDraft('');
    setSelectedDestId(suggestedWorkspace?.id ?? '');
  }, [open, targetWorkspace?.id, suggestedWorkspace?.id]);

  if (!open || !targetWorkspace) return null;

  const notesCount = workspaceNoteCounts[targetWorkspace.id] ?? 0;
  const notebooksCount = workspaceNotebookCounts[targetWorkspace.id] ?? 0;
  const hasItems = notesCount > 0 || notebooksCount > 0;
  const canDeleteNow = !hasItems && otherWorkspaces.length > 0;

  const selectedDest =
    otherWorkspaces.find((w) => w.id === selectedDestId) ?? suggestedWorkspace;

  const handleCreateDestination = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newSpaceDraft.trim();
    if (!cleaned) return;
    const created = onCreateWorkspace(cleaned);
    if (created) {
      setSelectedDestId(created.id);
      setCreatingNew(false);
      setNewSpaceDraft('');
    }
  };

  const handleMoveAll = () => {
    if (!selectedDest) return;
    onMoveWorkspaceItems(targetWorkspace.id, selectedDest.id);
    setMovedToName(selectedDest.name);
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-workspace-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h2
                id="delete-workspace-title"
                className="text-sm font-bold text-slate-900 dark:text-zinc-100 truncate"
              >
                Delete &ldquo;{targetWorkspace.name}&rdquo;?
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                {otherWorkspaces.length === 0
                  ? 'Last workspace safeguard'
                  : hasItems
                    ? 'Step 1 of 2 · Move notes before deleting'
                    : 'Final confirmation required'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Case 1: User only has 1 workspace */}
          {otherWorkspaces.length === 0 ? (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                <strong>At least one workspace is required.</strong> Create a new workspace first if you want to move your notes and delete &ldquo;{targetWorkspace.name}&rdquo;.
              </div>

              <form onSubmit={handleCreateDestination} className="flex gap-2">
                <input
                  type="text"
                  value={newSpaceDraft}
                  onChange={(e) => setNewSpaceDraft(e.target.value)}
                  placeholder="New workspace name (e.g. Work)…"
                  className="flex-1 h-9 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs text-slate-900 dark:text-zinc-100"
                />
                <button
                  type="submit"
                  className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create
                </button>
              </form>
            </div>
          ) : hasItems ? (
            /* Case 2: Workspace still has notes/notebooks — MUST move first */
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200 leading-relaxed flex items-start gap-2.5">
                <FolderInput className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  This workspace contains{' '}
                  <strong className="tabular-nums">
                    {notesCount} note{notesCount === 1 ? '' : 's'}
                  </strong>
                  {notebooksCount > 0 && (
                    <>
                      {' '}
                      and{' '}
                      <strong className="tabular-nums">
                        {notebooksCount} notebook{notebooksCount === 1 ? '' : 's'}
                      </strong>
                    </>
                  )}
                  . Choose where to move them before deleting.
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-emerald-500" />
                    Suggested destination
                  </span>
                  <button
                    type="button"
                    onClick={() => setCreatingNew((v) => !v)}
                    className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" />
                    New workspace
                  </button>
                </div>

                {creatingNew && (
                  <form onSubmit={handleCreateDestination} className="flex gap-2 pb-1">
                    <input
                      type="text"
                      autoFocus
                      value={newSpaceDraft}
                      onChange={(e) => setNewSpaceDraft(e.target.value)}
                      placeholder="Workspace name…"
                      className="flex-1 h-8.5 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs text-slate-900 dark:text-zinc-100"
                    />
                    <button
                      type="submit"
                      className="h-8.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      Create
                    </button>
                  </form>
                )}

                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {otherWorkspaces.map((ws) => {
                    const isSelected = selectedDest?.id === ws.id;
                    const isSuggested = suggestedWorkspace?.id === ws.id;
                    const count = workspaceNoteCounts[ws.id] ?? 0;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        onClick={() => setSelectedDestId(ws.id)}
                        className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-50/75 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100'
                            : 'border-slate-200 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800/70 text-slate-800 dark:text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                              isSelected
                                ? 'bg-emerald-600 ring-2 ring-emerald-500/25'
                                : 'bg-slate-300 dark:bg-zinc-600'
                            }`}
                          />
                          <span className="text-xs font-semibold truncate">
                            {ws.name}
                          </span>
                          {isSuggested && (
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                              Suggested
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums shrink-0">
                          {count} note{count === 1 ? '' : 's'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* Case 3: Workspace has 0 notes left — Re-ask final confirmation */
            <div className="space-y-3">
              {movedToName && (
                <div className="p-3 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    All notes and notebooks safely moved to{' '}
                    <strong>{movedToName}</strong>.
                  </span>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-rose-50/75 dark:bg-rose-950/35 border border-rose-200/80 dark:border-rose-900/70 text-xs text-slate-800 dark:text-zinc-200 leading-relaxed">
                Are you sure you want to delete workspace{' '}
                <strong>&ldquo;{targetWorkspace.name}&rdquo;</strong>? This
                action removes the empty workspace.
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-50/80 dark:bg-zinc-950/60 border-t border-slate-200/80 dark:border-zinc-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-700 transition"
          >
            Cancel
          </button>

          {otherWorkspaces.length > 0 && hasItems && selectedDest && (
            <button
              type="button"
              onClick={handleMoveAll}
              className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition shadow-2xs"
            >
              <span>Move {notesCount > 0 ? `${notesCount} ` : ''}Notes</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}

          {canDeleteNow && (
            <button
              type="button"
              onClick={() => {
                onConfirmDeleteWorkspace(targetWorkspace.id);
                onClose();
              }}
              className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition shadow-2xs"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Yes, Delete Workspace
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
