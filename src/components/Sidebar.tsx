import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Hash,
  Home,
  Lock,
  Moon,
  MoreHorizontal,
  Palette,
  PanelLeftClose,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Settings,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { ThemePalette } from '../lib/themePresets';
import { stripInlineFormatting } from '../lib/inlineRichText';
import type {
  ActiveNavSection,
  NotebookItem,
  NoteColorId,
  NoteItem,
  TagItem,
  WorkspaceSpaceItem,
} from '../types/jivanlekh';
import { JivanlekhLogo } from './JivanlekhLogo';

export const NOTE_COLORS: { id: NoteColorId; label: string; dotClass: string }[] = [
  { id: 'red', label: 'Red', dotClass: 'bg-rose-500' },
  { id: 'orange', label: 'Orange', dotClass: 'bg-amber-500' },
  { id: 'yellow', label: 'Yellow', dotClass: 'bg-yellow-400' },
  { id: 'green', label: 'Green', dotClass: 'bg-emerald-500' },
  { id: 'blue', label: 'Blue', dotClass: 'bg-sky-500' },
  { id: 'purple', label: 'Purple', dotClass: 'bg-violet-500' },
  { id: 'gray', label: 'Gray', dotClass: 'bg-slate-400' },
];

interface Props {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  activeSection: ActiveNavSection;
  selectedNotebookId: string | null;
  selectedTagName: string | null;
  selectedColor: NoteColorId | null;
  allNotesCount: number;
  favoritesCount: number;
  remindersCount: number;
  binCount: number;
  notebooks: NotebookItem[];
  notebookCounts: Record<string, number>;
  tags: TagItem[];
  pinnedNotes: NoteItem[];
  activeSyncLabel: string;
  theme: 'light' | 'dark';
  activePalette: ThemePalette;
  readOnlyByDefault: boolean;
  onSelectAllNotes: () => void;
  onSelectFavorites: () => void;
  onSelectReminders: () => void;
  onSelectNotebook: (id: string) => void;
  onSelectTag: (name: string) => void;
  onSelectColor: (color: NoteColorId) => void;
  onOpenPinnedNote: (noteId: string) => void;
  onSelectBin: () => void;
  onSelectSyncBackup: () => void;
  onSelectSettings: () => void;
  onCreateNotebook: (name: string) => void;
  onSoftDeleteNotebook: (id: string) => void;
  onToggleTheme: () => void;
  onOpenThemePicker: () => void;
  onToggleReadOnlyByDefault: () => void;
  workspaces: WorkspaceSpaceItem[];
  activeWorkspaceId: string;
  workspaceNoteCounts: Record<string, number>;
  onSelectWorkspace: (id: string) => void;
  onCreateWorkspace: (name: string) => void;
  onRenameWorkspace: (id: string, name: string) => void;
  onRequestDeleteWorkspace: (ws: WorkspaceSpaceItem) => void;
}

export function Sidebar({
  isOpen,
  onOpen,
  onClose,
  activeSection,
  selectedNotebookId,
  selectedTagName,
  selectedColor,
  allNotesCount,
  favoritesCount,
  remindersCount,
  binCount,
  notebooks,
  notebookCounts,
  tags,
  pinnedNotes,
  activeSyncLabel,
  theme,
  activePalette,
  readOnlyByDefault,
  onSelectAllNotes,
  onSelectFavorites,
  onSelectReminders,
  onSelectNotebook,
  onSelectTag,
  onSelectColor,
  onOpenPinnedNote,
  onSelectBin,
  onSelectSyncBackup,
  onSelectSettings,
  onCreateNotebook,
  onSoftDeleteNotebook,
  onToggleTheme,
  onOpenThemePicker,
  onToggleReadOnlyByDefault,
  workspaces,
  activeWorkspaceId,
  workspaceNoteCounts,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onRequestDeleteWorkspace,
}: Props) {
  const [addingNotebook, setAddingNotebook] = useState(false);
  const [notebookDraft, setNotebookDraft] = useState('');
  const [stackIndex, setStackIndex] = useState(0);
  const stackTouchStartYRef = useRef<number | null>(null);
  const [wsDropdownOpen, setWsDropdownOpen] = useState(false);
  const [wsMenuOpenId, setWsMenuOpenId] = useState<string | null>(null);
  const [renamingWsId, setRenamingWsId] = useState<string | null>(null);
  const [renameWsDraft, setRenameWsDraft] = useState('');
  const [addingWorkspace, setAddingWorkspace] = useState(false);
  const [newWorkspaceDraft, setNewWorkspaceDraft] = useState('');
  const wsSwitcherRef = useRef<HTMLDivElement | null>(null);

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  useEffect(() => {
    if (!isOpen) {
      setWsDropdownOpen(false);
      setWsMenuOpenId(null);
      setRenamingWsId(null);
      setAddingWorkspace(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!wsDropdownOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        wsSwitcherRef.current &&
        !wsSwitcherRef.current.contains(e.target as Node)
      ) {
        setWsDropdownOpen(false);
        setWsMenuOpenId(null);
        setRenamingWsId(null);
        setAddingWorkspace(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [wsDropdownOpen]);

  useEffect(() => {
    if (stackIndex >= pinnedNotes.length) {
      setStackIndex(0);
    }
  }, [pinnedNotes.length, stackIndex]);

  const cycleStackNext = useCallback(
    (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      if (pinnedNotes.length <= 1) return;
      setStackIndex((prev) => (prev + 1) % pinnedNotes.length);
    },
    [pinnedNotes.length]
  );

  const cycleStackPrev = useCallback(
    (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      if (pinnedNotes.length <= 1) return;
      setStackIndex(
        (prev) => (prev - 1 + pinnedNotes.length) % pinnedNotes.length
      );
    },
    [pinnedNotes.length]
  );

  const safeStackIndex =
    pinnedNotes.length > 0 ? stackIndex % pinnedNotes.length : 0;
  const currentPinnedNote = pinnedNotes[safeStackIndex] ?? null;

  const pinnedSnippet = currentPinnedNote
    ? currentPinnedNote.locked
      ? 'Locked in Vault · Tap to unlock'
      : stripInlineFormatting(currentPinnedNote.content)
          .replace(/^#+\s*/gm, '')
          .replace(/\s+/g, ' ')
          .trim() || 'Empty note · Tap to open'
    : '';

  const handleAddNotebook = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = notebookDraft.trim();
    if (!cleaned) return;
    onCreateNotebook(cleaned);
    setNotebookDraft('');
    setAddingNotebook(false);
  };

  const navigateAndClose = (action: () => void) => {
    action();
    onClose();
  };

  return (
    <>
      {/* JivanOS Dedicated Left-Edge Swipe & Click Sensor Strip */}
      <div
        data-drawer-edge-sensor="true"
        aria-hidden="true"
        onClick={() => {
          if (!isOpen) onOpen();
        }}
        title="Swipe right or click to open Left Panel (Ctrl+B)"
        className={`fixed top-12 bottom-0 left-0 z-[35] w-3.5 sm:w-4 touch-pan-y select-none ${
          isOpen ? 'pointer-events-none' : 'pointer-events-auto cursor-pointer'
        }`}
      />

      {/* Always-Mounted GPU Scrim Backdrop (opacity synced during live swipe drag) */}
      <div
        data-drawer-backdrop="true"
        data-open={isOpen ? 'true' : 'false'}
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-[70] bg-slate-950/45"
      />

      {/* Always-Mounted JivanOS M3 Expressive Slide-Over Left Navigation Panel */}
      <aside
        data-drawer-sidebar="true"
        data-open={isOpen ? 'true' : 'false'}
        aria-hidden={!isOpen}
        className="fixed inset-y-0 left-0 z-[80] w-[288px] sm:w-[304px] bg-[#edf2fa] dark:bg-[#090b10] jl-surface-secondary border-r border-slate-200/90 dark:border-zinc-800/90 jl-border flex flex-col select-none touch-pan-y overscroll-contain shadow-2xl"
      >
        <div className="flex flex-col h-full min-h-0 p-2.5 sm:p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] gap-2 overflow-hidden">
          {/* 1. JIVANOS TOP HEADER CARD: Brand Emblem + Reminders Bell + PanelLeftClose */}
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-[22px] bg-white dark:bg-zinc-900/95 jl-surface border border-slate-200/80 dark:border-zinc-800/80 jl-border shadow-2xs shrink-0">
            <button
              type="button"
              id="btn-sidebar-profile"
              onClick={() => navigateAndClose(onSelectSyncBackup)}
              title="Sync & Account Overview"
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left group rounded-xl p-0.5 hover:opacity-95 transition"
            >
              <JivanlekhLogo variant="tile" className="w-9 h-9" />
              <div className="min-w-0 flex-1">
                <div className="font-display font-extrabold text-[15px] tracking-tight text-slate-900 dark:text-zinc-100 leading-tight truncate">
                  Jivan<span className="text-[#f27f29]">Lekh</span>
                </div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 truncate">
                  {activeSyncLabel === 'Off' ? 'Local Vault' : `Sync · ${activeSyncLabel}`}
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                id="btn-sidebar-reminders"
                onClick={() => navigateAndClose(onSelectReminders)}
                title={
                  remindersCount > 0
                    ? `Reminders (${remindersCount} pending)`
                    : 'Reminders'
                }
                aria-label="Open Reminders"
                className={`relative w-9 h-9 rounded-2xl flex items-center justify-center transition active:scale-95 shrink-0 ${
                  activeSection === 'reminders'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : remindersCount > 0
                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 ring-1 ring-amber-300/70 dark:ring-amber-800/70'
                    : 'bg-[#eef2fb] dark:bg-zinc-800/90 hover:bg-emerald-100/70 dark:hover:bg-zinc-700/80 text-slate-700 dark:text-zinc-300'
                }`}
              >
                <Bell className="w-4 h-4" />
                {remindersCount > 0 && activeSection !== 'reminders' && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9.5px] font-bold flex items-center justify-center tabular-nums leading-none">
                    {remindersCount > 99 ? '99+' : remindersCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                id="btn-close-sidebar"
                onClick={onClose}
                title="Close Panel (Ctrl+B or Swipe Left)"
                aria-label="Close Left Panel"
                className="w-9 h-9 rounded-2xl bg-[#eef2fb] dark:bg-zinc-800/90 hover:bg-emerald-100/70 dark:hover:bg-zinc-700/80 text-slate-700 dark:text-zinc-300 flex items-center justify-center transition active:scale-95 shrink-0"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* WORKSPACES SWITCHER (Screenshot-matched Dropdown with 3-dot Rename & Delete) */}
          <div
            ref={wsSwitcherRef}
            data-no-drawer-swipe="true"
            className="relative shrink-0"
          >
            <button
              type="button"
              id="btn-workspace-switcher"
              onClick={() => {
                setWsDropdownOpen((v) => !v);
                setWsMenuOpenId(null);
                setRenamingWsId(null);
              }}
              aria-expanded={wsDropdownOpen}
              className="w-full px-3 py-2 rounded-[18px] bg-white dark:bg-zinc-900/95 jl-surface hover:bg-slate-50 dark:hover:bg-zinc-800 border border-slate-200/80 dark:border-zinc-800/80 jl-border shadow-2xs flex items-center justify-between gap-2 transition"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Home className="w-4 h-4 text-slate-600 dark:text-zinc-300 shrink-0" />
                <span className="text-[13px] font-semibold text-slate-900 dark:text-zinc-100 truncate">
                  {activeWorkspace?.name ?? 'Personal'}
                </span>
              </span>
              <span className="w-6 h-6 rounded-lg border border-slate-200/90 dark:border-zinc-700/80 bg-slate-50/80 dark:bg-zinc-800/90 flex items-center justify-center text-slate-500 dark:text-zinc-400 shrink-0">
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    wsDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>

            {wsDropdownOpen && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-[95] rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/95 dark:border-zinc-700/90 shadow-2xl p-2 space-y-1.5">
                <div className="px-2 pt-1 pb-0.5 flex items-center justify-between">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                    WORKSPACES
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400 dark:text-zinc-500 tabular-nums">
                    {workspaces.length}
                  </span>
                </div>

                <div className="space-y-1 max-h-60 overflow-y-auto pr-0.5">
                  {workspaces.map((ws) => {
                    const isActive = ws.id === activeWorkspace?.id;
                    const isMenuOpen = wsMenuOpenId === ws.id;
                    const isRenaming = renamingWsId === ws.id;
                    const noteCount = workspaceNoteCounts[ws.id] ?? 0;

                    if (isRenaming) {
                      return (
                        <form
                          key={ws.id}
                          onSubmit={(e) => {
                            e.preventDefault();
                            const trimmed = renameWsDraft.trim();
                            if (trimmed) {
                              onRenameWorkspace(ws.id, trimmed);
                            }
                            setRenamingWsId(null);
                            setWsMenuOpenId(null);
                          }}
                          className="flex items-center gap-1 px-1.5 py-1 rounded-xl bg-slate-50 dark:bg-zinc-800/90 border border-sky-300 dark:border-sky-700"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameWsDraft}
                            onChange={(e) => setRenameWsDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                setRenamingWsId(null);
                              }
                            }}
                            placeholder="Workspace name…"
                            className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-medium text-slate-900 dark:text-zinc-100 outline-none"
                          />
                          <button
                            type="submit"
                            aria-label="Save workspace name"
                            className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 hover:bg-emerald-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingWsId(null)}
                            aria-label="Cancel rename"
                            className="w-7 h-7 rounded-lg bg-slate-200/80 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300 flex items-center justify-center shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      );
                    }

                    return (
                      <div key={ws.id} className="relative">
                        <div
                          className={`flex items-center justify-between gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-xl transition-colors ${
                            isActive
                              ? 'bg-sky-50 dark:bg-sky-950/55 text-sky-600 dark:text-sky-300'
                              : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100/80 dark:hover:bg-zinc-800/80'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectWorkspace(ws.id);
                              setWsDropdownOpen(false);
                              setWsMenuOpenId(null);
                            }}
                            className="flex-1 min-w-0 flex items-center gap-2 text-left py-0.5"
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isActive
                                  ? 'bg-sky-500 dark:bg-sky-400'
                                  : 'bg-slate-300 dark:bg-zinc-600'
                              }`}
                            />
                            <span className="text-[12.5px] font-semibold truncate">
                              {ws.name}
                            </span>
                            <span
                              className={`text-[10.5px] tabular-nums shrink-0 ${
                                isActive
                                  ? 'text-sky-500/80 dark:text-sky-300/80'
                                  : 'text-slate-400 dark:text-zinc-500'
                              }`}
                            >
                              {noteCount}
                            </span>
                          </button>

                          <button
                            type="button"
                            aria-label={`Workspace options for ${ws.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setWsMenuOpenId((prev) =>
                                prev === ws.id ? null : ws.id
                              );
                            }}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center transition shrink-0 ${
                              isMenuOpen
                                ? 'bg-slate-200/80 dark:bg-zinc-700 text-slate-900 dark:text-white'
                                : 'text-slate-500 dark:text-zinc-400 hover:bg-slate-200/60 dark:hover:bg-zinc-700/70'
                            }`}
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </div>

                        {/* 3-dot Popover Actions: Rename & Delete */}
                        {isMenuOpen && (
                          <div className="mt-1 ml-4 mr-1 mb-1 p-1 rounded-xl bg-slate-50 dark:bg-zinc-800 border border-slate-200/90 dark:border-zinc-700 flex items-center gap-1 shadow-sm">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingWsId(ws.id);
                                setRenameWsDraft(ws.name);
                                setWsMenuOpenId(null);
                              }}
                              className="flex-1 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold text-slate-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-zinc-700 inline-flex items-center justify-center gap-1.5 transition"
                            >
                              <Pencil className="w-3 h-3" />
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setWsMenuOpenId(null);
                                setWsDropdownOpen(false);
                                onRequestDeleteWorkspace(ws);
                              }}
                              className="flex-1 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 inline-flex items-center justify-center gap-1.5 transition"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Add New Workspace */}
                <div className="pt-1 border-t border-slate-100 dark:border-zinc-800">
                  {addingWorkspace ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const cleaned = newWorkspaceDraft.trim();
                        if (!cleaned) return;
                        onCreateWorkspace(cleaned);
                        setNewWorkspaceDraft('');
                        setAddingWorkspace(false);
                        setWsDropdownOpen(false);
                      }}
                      className="flex items-center gap-1.5 pt-0.5"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={newWorkspaceDraft}
                        onChange={(e) => setNewWorkspaceDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setAddingWorkspace(false);
                            setNewWorkspaceDraft('');
                          }
                        }}
                        placeholder="Workspace name…"
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs text-slate-900 dark:text-zinc-100 outline-none"
                      />
                      <button
                        type="submit"
                        className="h-8 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
                      >
                        Add
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingWorkspace(true)}
                      className="w-full px-2.5 py-1.5 rounded-xl text-left text-[12px] font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50/75 dark:hover:bg-emerald-950/40 inline-flex items-center gap-1.5 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New workspace
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 2. SCROLLABLE MATERIAL 3 EXPRESSIVE BODY */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar space-y-2 pr-0.5">
            {/* M3 EXPRESSIVE 2-IN-A-ROW SPLIT-PILL NAVIGATION GRID */}
            <div className="space-y-1.5">
              {/* Row 1: All Notes | Favorites */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => navigateAndClose(onSelectAllNotes)}
                  className={`flex items-center justify-between gap-1.5 px-2.5 py-2.5 min-h-[46px] rounded-l-[20px] rounded-r-[10px] text-[12.5px] transition-all duration-150 active:scale-[0.97] border whitespace-nowrap ${
                    activeSection === 'all_notes'
                      ? 'bg-emerald-600 text-white border-emerald-600 font-bold shadow-xs'
                      : 'bg-white dark:bg-zinc-900/95 jl-surface hover:bg-emerald-50/70 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-100 border-slate-200/80 dark:border-zinc-800/80 jl-border font-semibold'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                        activeSection === 'all_notes'
                          ? 'bg-white/20 text-white'
                          : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                    </span>
                    <span className="truncate">Notes</span>
                  </span>
                  <span
                    className={`text-[11px] font-bold tabular-nums shrink-0 ${
                      activeSection === 'all_notes'
                        ? 'text-white/90'
                        : 'text-slate-400 dark:text-zinc-500'
                    }`}
                  >
                    {allNotesCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateAndClose(onSelectFavorites)}
                  className={`flex items-center justify-between gap-1.5 px-2.5 py-2.5 min-h-[46px] rounded-r-[20px] rounded-l-[10px] text-[12.5px] transition-all duration-150 active:scale-[0.97] border whitespace-nowrap ${
                    activeSection === 'favorites'
                      ? 'bg-emerald-600 text-white border-emerald-600 font-bold shadow-xs'
                      : 'bg-white dark:bg-zinc-900/95 jl-surface hover:bg-amber-50/70 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-100 border-slate-200/80 dark:border-zinc-800/80 jl-border font-semibold'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                        activeSection === 'favorites'
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5" />
                    </span>
                    <span className="truncate">Favorites</span>
                  </span>
                  <span
                    className={`text-[11px] font-bold tabular-nums shrink-0 ${
                      activeSection === 'favorites'
                        ? 'text-white/90'
                        : 'text-slate-400 dark:text-zinc-500'
                    }`}
                  >
                    {favoritesCount}
                  </span>
                </button>
              </div>

              {/* Row 2: Sync & Backup | Themes */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => navigateAndClose(onSelectSyncBackup)}
                  className={`flex items-center gap-2 px-2.5 py-2.5 min-h-[46px] rounded-l-[20px] rounded-r-[10px] text-[12.5px] transition-all duration-150 active:scale-[0.97] border whitespace-nowrap ${
                    activeSection === 'sync_backup'
                      ? 'bg-emerald-600 text-white border-emerald-600 font-bold shadow-xs'
                      : 'bg-white dark:bg-zinc-900/95 jl-surface hover:bg-sky-50/70 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-100 border-slate-200/80 dark:border-zinc-800/80 jl-border font-semibold'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                      activeSection === 'sync_backup'
                        ? 'bg-white/20 text-white'
                        : 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </span>
                  <span className="truncate">Sync</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateAndClose(onOpenThemePicker)}
                  title={`Theme palette: ${activePalette.name}`}
                  className="flex items-center justify-between gap-1.5 px-2.5 py-2.5 min-h-[46px] rounded-r-[20px] rounded-l-[10px] text-[12.5px] font-semibold transition-all duration-150 active:scale-[0.97] border bg-white dark:bg-zinc-900/95 jl-surface hover:bg-violet-50/70 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-100 border-slate-200/80 dark:border-zinc-800/80 jl-border whitespace-nowrap"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400">
                      <Palette className="w-3.5 h-3.5" />
                    </span>
                    <span className="truncate">Themes</span>
                  </span>
                  <span
                    className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: activePalette.accent }}
                  />
                </button>
              </div>
            </div>

            {/* Read-Only Default Lock Expressive Card */}
            <button
              type="button"
              onClick={onToggleReadOnlyByDefault}
              className="w-full px-3 py-2.5 rounded-[18px] bg-white dark:bg-zinc-900/95 jl-surface hover:bg-slate-50 dark:hover:bg-zinc-800 border border-slate-200/80 dark:border-zinc-800/80 jl-border shadow-2xs flex items-center justify-between gap-2 transition active:scale-[0.98]"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                    readOnlyByDefault
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                      : 'bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100 truncate">
                  Default Note Lock
                </span>
              </span>
              <span
                className={`text-[11px] font-bold shrink-0 ${
                  readOnlyByDefault
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-400 dark:text-zinc-500'
                }`}
              >
                {readOnlyByDefault ? 'ON' : 'OFF'}
              </span>
            </button>

            {/* JivanOS-Style Stackable Pinned Notes Card (Swipe Up/Down or Cycle Arrows) */}
            {currentPinnedNote && (
              <div
                data-no-drawer-swipe="true"
                onTouchStart={(e) => {
                  if (e.touches.length === 1) {
                    stackTouchStartYRef.current = e.touches[0].clientY;
                  }
                }}
                onTouchEnd={(e) => {
                  if (
                    stackTouchStartYRef.current === null ||
                    e.changedTouches.length === 0
                  ) {
                    return;
                  }
                  const dy =
                    e.changedTouches[0].clientY - stackTouchStartYRef.current;
                  stackTouchStartYRef.current = null;
                  if (Math.abs(dy) >= 18) {
                    if (dy < 0) cycleStackNext();
                    else cycleStackPrev();
                  }
                }}
                onClick={() =>
                  navigateAndClose(() => onOpenPinnedNote(currentPinnedNote.id))
                }
                title={
                  pinnedNotes.length > 1
                    ? 'Swipe up/down or tap arrows to cycle pinned notes'
                    : 'Open pinned note'
                }
                className={`relative group cursor-pointer select-none pt-0.5 ${
                  pinnedNotes.length > 2
                    ? 'pb-2'
                    : pinnedNotes.length > 1
                      ? 'pb-1.5'
                      : 'pb-0.5'
                }`}
              >
                {/* Stacked Deck Layer Illusion Behind Card when multiple pinned notes exist */}
                {pinnedNotes.length > 2 && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-4 bottom-0 h-3 rounded-b-[16px] bg-white/60 dark:bg-zinc-800/60 jl-surface border border-slate-200/65 dark:border-zinc-700/65 jl-border z-0 transition-transform"
                  />
                )}
                {pinnedNotes.length > 1 && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-2 bottom-0.5 h-3 rounded-b-[18px] bg-white/85 dark:bg-zinc-800/85 jl-surface border border-slate-200/85 dark:border-zinc-700/80 jl-border z-0 transition-transform"
                  />
                )}

                <div className="relative z-10 px-3 py-2.5 rounded-[18px] bg-white dark:bg-zinc-900/95 jl-surface border border-slate-200/90 dark:border-zinc-800/90 jl-border shadow-2xs flex items-center justify-between gap-2 transition hover:border-emerald-300 dark:hover:border-emerald-800">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Pin className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 truncate">
                        Pinned Notes ({pinnedNotes.length})
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 dark:text-zinc-100 truncate mt-0.5">
                      {currentPinnedNote.title || 'Untitled Note'}
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-zinc-400 truncate">
                      {pinnedSnippet}
                    </div>
                  </div>

                  {/* Stack Counter & Vertical Swipe / Cycle Buttons */}
                  {pinnedNotes.length > 1 && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex flex-col items-center justify-center gap-0.5 pl-2 border-l border-slate-200/80 dark:border-zinc-800 shrink-0"
                    >
                      <button
                        type="button"
                        onClick={cycleStackPrev}
                        aria-label="Previous pinned note"
                        title="Previous pinned note"
                        className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 transition cursor-pointer"
                      >
                        <ChevronUp className="w-3 h-3" />
                      </button>
                      <span className="text-[9.5px] font-mono font-black tabular-nums leading-none text-slate-600 dark:text-zinc-300">
                        {safeStackIndex + 1}/{pinnedNotes.length}
                      </span>
                      <button
                        type="button"
                        onClick={cycleStackNext}
                        aria-label="Next pinned note"
                        title="Next pinned note"
                        className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 transition cursor-pointer"
                      >
                        <ChevronDown className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Notebooks Card */}
            <div className="p-2.5 rounded-[20px] bg-white dark:bg-zinc-900/95 jl-surface border border-slate-200/80 dark:border-zinc-800/80 jl-border shadow-2xs space-y-1.5">
              <div className="px-1.5 flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                  Notebooks
                </span>
                <button
                  type="button"
                  aria-label="New Notebook"
                  onClick={() => setAddingNotebook((v) => !v)}
                  className="w-6 h-6 rounded-lg bg-[#eef2fb] dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-emerald-100/70 dark:hover:bg-zinc-700 flex items-center justify-center transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {addingNotebook && (
                <form onSubmit={handleAddNotebook} className="px-0.5 pb-1 flex gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={notebookDraft}
                    onChange={(e) => setNotebookDraft(e.target.value)}
                    placeholder="Notebook title…"
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs text-slate-900 dark:text-zinc-100"
                  />
                  <button
                    type="submit"
                    className="h-8 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
                  >
                    Add
                  </button>
                </form>
              )}

              <div className="space-y-0.5">
                {notebooks.map((nb) => {
                  const selected =
                    activeSection === 'notebook' && selectedNotebookId === nb.id;
                  return (
                    <div
                      key={nb.id}
                      className={`group flex items-center justify-between rounded-xl pr-1 transition-colors ${
                        selected
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold'
                          : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100/90 dark:hover:bg-zinc-800/80'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => navigateAndClose(() => onSelectNotebook(nb.id))}
                        className="flex-1 min-w-0 px-2 py-1.5 text-left text-xs font-medium flex items-center justify-between gap-2"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <BookOpen className="w-3.5 h-3.5 shrink-0 opacity-80" />
                          <span className="truncate">{nb.name}</span>
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums shrink-0">
                          {notebookCounts[nb.id] ?? 0}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${nb.name} to Bin`}
                        onClick={() => onSoftDeleteNotebook(nb.id)}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-lg text-slate-400 hover:text-rose-600 transition-opacity"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
                {notebooks.length === 0 && (
                  <p className="px-2 py-1 text-[11px] text-slate-400 dark:text-zinc-500">
                    Tap + to create a notebook
                  </p>
                )}
              </div>
            </div>

            {/* Colors & Tags Card */}
            <div className="p-2.5 rounded-[20px] bg-white dark:bg-zinc-900/95 jl-surface border border-slate-200/80 dark:border-zinc-800/80 jl-border shadow-2xs space-y-2.5">
              <div className="space-y-1.5">
                <div className="px-1.5">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                    Colors
                  </span>
                </div>
                <div className="px-1.5 flex items-center gap-2 flex-wrap">
                  {NOTE_COLORS.map((c) => {
                    const selected =
                      activeSection === 'color' && selectedColor === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        title={c.label}
                        aria-label={`Filter by ${c.label}`}
                        onClick={() => navigateAndClose(() => onSelectColor(c.id))}
                        className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform ${
                          selected
                            ? 'ring-2 ring-offset-2 ring-emerald-500 dark:ring-offset-zinc-900 scale-110'
                            : 'hover:scale-110'
                        }`}
                      >
                        <span className={`w-4 h-4 rounded-full ${c.dotClass}`} />
                      </button>
                    );
                  })}
                </div>
              </div>

              {tags.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-zinc-800/80 space-y-1">
                  <div className="px-1.5">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                      Tags
                    </span>
                  </div>
                  <div className="space-y-0.5">
                    {tags.map((tag) => {
                      const selected =
                        activeSection === 'tag' && selectedTagName === tag.name;
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() => navigateAndClose(() => onSelectTag(tag.name))}
                          className={`w-full px-2 py-1.5 rounded-xl text-left text-xs font-medium flex items-center gap-2 transition-colors ${
                            selected
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold'
                              : 'text-slate-700 dark:text-zinc-200 hover:bg-slate-100/90 dark:hover:bg-zinc-800/80'
                          }`}
                        >
                          <Hash className="w-3.5 h-3.5 shrink-0 opacity-70" />
                          <span className="truncate">{tag.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. JIVANOS PINNED BOTTOM CONTROLS: Theme Toggle | Settings | Tiny Bin */}
          <div className="pt-1.5 border-t border-slate-200/80 dark:border-zinc-800/80 jl-border shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                id="btn-sidebar-theme-toggle"
                onClick={onToggleTheme}
                title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
                className="flex-1 min-w-0 py-2.5 px-2.5 min-h-[44px] rounded-l-[18px] rounded-r-[10px] flex items-center justify-center gap-1.5 text-xs font-bold transition-all duration-150 active:scale-[0.97] border bg-white dark:bg-zinc-900/95 jl-surface hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-200 border-slate-200/80 dark:border-zinc-800/80 jl-border shadow-2xs whitespace-nowrap"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>Light</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Dark</span>
                  </>
                )}
              </button>

              <button
                type="button"
                id="btn-sidebar-settings"
                onClick={() => navigateAndClose(onSelectSettings)}
                title="Open Settings"
                className={`flex-1 min-w-0 py-2.5 px-2.5 min-h-[44px] rounded-[10px] flex items-center justify-center gap-1.5 text-xs font-bold transition-all duration-150 active:scale-[0.97] border whitespace-nowrap ${
                  activeSection === 'settings'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-white dark:bg-zinc-900/95 jl-surface hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-800 dark:text-zinc-200 border-slate-200/80 dark:border-zinc-800/80 jl-border shadow-2xs'
                }`}
              >
                <Settings
                  className={`w-4 h-4 shrink-0 ${
                    activeSection === 'settings'
                      ? 'text-white'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                />
                <span>Settings</span>
              </button>

              <button
                type="button"
                id="btn-sidebar-bin"
                onClick={() => navigateAndClose(onSelectBin)}
                title={
                  binCount > 0
                    ? `Bin (${binCount} deleted item${binCount === 1 ? '' : 's'} · kept 30 days)`
                    : 'Bin (30-day deleted items)'
                }
                aria-label="Open Bin"
                className={`relative w-11 min-h-[44px] shrink-0 rounded-r-[18px] rounded-l-[10px] flex items-center justify-center transition-all duration-150 active:scale-[0.97] border shadow-2xs ${
                  activeSection === 'bin'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white dark:bg-zinc-900/95 jl-surface hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-600 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400 border-slate-200/80 dark:border-zinc-800/80 jl-border'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                {binCount > 0 && activeSection !== 'bin' && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9.5px] font-bold flex items-center justify-center tabular-nums leading-none">
                    {binCount > 99 ? '99+' : binCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
