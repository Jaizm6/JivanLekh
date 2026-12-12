import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileText,
  Home,
  Moon,
  MoreHorizontal,
  Network,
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
import { resolveNotebookColorPreset } from '../lib/notebookIcons';
import { NotebookCoverArt } from '../lib/notebookCovers';
import { stripInlineFormatting } from '../lib/inlineRichText';
import type {
  ActiveNavSection,
  NotebookItem,
  NoteColorId,
  NoteItem,
  TagItem,
  WorkspaceSpaceItem,
} from '../types/jivanlekh';
import { JivanlekhLogo, useAppLogo } from './JivanlekhLogo';
import { M3Shape } from './M3Shape';

export const NOTE_COLORS: {
  id: NoteColorId;
  label: string;
  dotClass: string;
  fillClass: string;
  textClass: string;
}[] = [
  { id: 'red', label: 'Red', dotClass: 'bg-rose-500', fillClass: 'text-rose-500', textClass: 'text-white' },
  { id: 'orange', label: 'Orange', dotClass: 'bg-orange-500', fillClass: 'text-orange-500', textClass: 'text-white' },
  { id: 'yellow', label: 'Yellow', dotClass: 'bg-yellow-400', fillClass: 'text-yellow-400', textClass: 'text-amber-950' },
  { id: 'green', label: 'Green', dotClass: 'bg-emerald-500', fillClass: 'text-emerald-500', textClass: 'text-white' },
  { id: 'blue', label: 'Blue', dotClass: 'bg-sky-500', fillClass: 'text-sky-500', textClass: 'text-white' },
  { id: 'purple', label: 'Purple', dotClass: 'bg-violet-500', fillClass: 'text-violet-500', textClass: 'text-white' },
  { id: 'gray', label: 'Gray', dotClass: 'bg-slate-400', fillClass: 'text-slate-400', textClass: 'text-white' },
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
  notebooks: NotebookItem[];
  notebookCounts: Record<string, number>;
  notebookViewMode?: 'covers' | 'icons';
  tags: TagItem[];
  tagCounts: Record<string, number>;
  colorCounts: Partial<Record<NoteColorId, number>>;
  pinnedNotes: NoteItem[];
  favoriteNotes?: NoteItem[];
  activeSyncLabel: string;
  theme: 'light' | 'dark';
  onSelectAllNotes: () => void;
  onSelectFavorites: () => void;
  onSelectReminders: () => void;
  onSelectDayNotes?: () => void;
  onSelectKnowledgeGraph?: () => void;
  onSelectNotebook: (id: string) => void;
  onSelectTag: (name: string) => void;
  onSelectColor: (color: NoteColorId) => void;
  onOpenPinnedNote: (noteId: string) => void;
  onSelectBin: () => void;
  onSelectSyncBackup: () => void;
  onSelectSettings: () => void;
  onOpenNotebooksManager: () => void;
  onOpenTagsManager: () => void;
  onToggleTheme: () => void;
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
  notebooks,
  notebookCounts,
  notebookViewMode = 'covers',
  tags,
  tagCounts,
  colorCounts,
  pinnedNotes,
  favoriteNotes = [],
  activeSyncLabel,
  theme,
  onSelectAllNotes,
  onSelectFavorites,
  onSelectReminders,
  onSelectDayNotes,
  onSelectKnowledgeGraph,
  onSelectNotebook,
  onSelectTag,
  onSelectColor,
  onOpenPinnedNote,
  onSelectBin,
  onSelectSyncBackup,
  onSelectSettings,
  onOpenNotebooksManager,
  onOpenTagsManager,
  onToggleTheme,
  workspaces,
  activeWorkspaceId,
  workspaceNoteCounts,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onRequestDeleteWorkspace,
}: Props) {
  const activeLogo = useAppLogo();
  const [stackIndex, setStackIndex] = useState(0);
  const [stackPulse, setStackPulse] = useState(false);
  const stackPulseTimerRef = useRef<number | null>(null);
  const stackTouchStartYRef = useRef<number | null>(null);
  const [favStackIndex, setFavStackIndex] = useState(0);
  const [favStackPulse, setFavStackPulse] = useState(false);
  const favStackPulseTimerRef = useRef<number | null>(null);
  const favStackTouchStartYRef = useRef<number | null>(null);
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
    if (stackIndex > 0 && stackIndex >= pinnedNotes.length) {
      setStackIndex(0);
    }
  }, [pinnedNotes.length, stackIndex]);

  useEffect(() => {
    if (favStackIndex > 0 && favStackIndex >= favoriteNotes.length) {
      setFavStackIndex(0);
    }
  }, [favoriteNotes.length, favStackIndex]);

  useEffect(() => {
    return () => {
      if (stackPulseTimerRef.current !== null) {
        window.clearTimeout(stackPulseTimerRef.current);
      }
      if (favStackPulseTimerRef.current !== null) {
        window.clearTimeout(favStackPulseTimerRef.current);
      }
    };
  }, []);

  const triggerPinnedStackHaptic = useCallback((durationMs = 10) => {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate(durationMs);
      } catch {
        // Ignore vibrate errors on restricted browsers
      }
    }
    setStackPulse(true);
    if (stackPulseTimerRef.current !== null) {
      window.clearTimeout(stackPulseTimerRef.current);
    }
    stackPulseTimerRef.current = window.setTimeout(() => {
      setStackPulse(false);
      stackPulseTimerRef.current = null;
    }, 115);
  }, []);

  const triggerFavStackHaptic = useCallback((durationMs = 10) => {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate(durationMs);
      } catch {
        // Ignore vibrate errors on restricted browsers
      }
    }
    setFavStackPulse(true);
    if (favStackPulseTimerRef.current !== null) {
      window.clearTimeout(favStackPulseTimerRef.current);
    }
    favStackPulseTimerRef.current = window.setTimeout(() => {
      setFavStackPulse(false);
      favStackPulseTimerRef.current = null;
    }, 115);
  }, []);

  const cycleStackNext = useCallback(
    (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      if (pinnedNotes.length <= 1) return;
      triggerPinnedStackHaptic(10);
      setStackIndex((prev) => (prev + 1) % pinnedNotes.length);
    },
    [pinnedNotes.length, triggerPinnedStackHaptic]
  );

  const cycleStackPrev = useCallback(
    (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      if (pinnedNotes.length <= 1) return;
      triggerPinnedStackHaptic(10);
      setStackIndex(
        (prev) => (prev - 1 + pinnedNotes.length) % pinnedNotes.length
      );
    },
    [pinnedNotes.length, triggerPinnedStackHaptic]
  );

  const cycleFavStackNext = useCallback(
    (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      if (favoriteNotes.length <= 1) return;
      triggerFavStackHaptic(10);
      setFavStackIndex((prev) => (prev + 1) % favoriteNotes.length);
    },
    [favoriteNotes.length, triggerFavStackHaptic]
  );

  const cycleFavStackPrev = useCallback(
    (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      if (favoriteNotes.length <= 1) return;
      triggerFavStackHaptic(10);
      setFavStackIndex(
        (prev) => (prev - 1 + favoriteNotes.length) % favoriteNotes.length
      );
    },
    [favoriteNotes.length, triggerFavStackHaptic]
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

  const safeFavStackIndex =
    favoriteNotes.length > 0 ? favStackIndex % favoriteNotes.length : 0;
  const currentFavoriteNote = favoriteNotes[safeFavStackIndex] ?? null;

  const favoriteSnippet = currentFavoriteNote
    ? currentFavoriteNote.locked
      ? 'Locked in Vault · Tap to unlock'
      : stripInlineFormatting(currentFavoriteNote.content)
          .replace(/^#+\s*/gm, '')
          .replace(/\s+/g, ' ')
          .trim() || 'Empty note · Tap to open'
    : '';

  const navigateAndClose = (action: () => void) => {
    action();
    onClose();
  };

  return (
    <>
      {/* JivanOS Dedicated Left-Edge Swipe Sensor Strip (desktop hover/drag only; mobile uses pure edge swipe so block '+' buttons are never hijacked) */}
      <div
        data-drawer-edge-sensor="true"
        aria-hidden="true"
        title="Swipe right to open Left Panel (Ctrl+B)"
        className={`hidden sm:block fixed top-12 bottom-0 left-0 z-[35] w-2.5 touch-pan-y select-none ${
          isOpen ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
      />

      {/* Always-Mounted GPU Scrim Backdrop (opacity synced during live swipe drag) */}
      <div
        data-drawer-backdrop="true"
        data-open={isOpen ? 'true' : 'false'}
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-[70] bg-slate-950/38 backdrop-blur-[2px]"
      />

      {/* Always-Mounted JivanOS M3 Expressive Slide-Over Left Navigation Panel */}
      <aside
        data-drawer-sidebar="true"
        data-open={isOpen ? 'true' : 'false'}
        aria-hidden={!isOpen}
        className="fixed inset-y-0 left-0 z-[80] w-[292px] sm:w-[308px] rounded-r-[28px] bg-[#edf2fa] dark:bg-[#090b10] jl-surface-secondary border-r border-slate-200/90 dark:border-zinc-800/90 jl-border flex flex-col select-none touch-pan-y overscroll-contain shadow-[10px_0_34px_-10px_rgba(15,23,42,0.22)] overflow-hidden"
      >
        <div className="flex flex-col h-full min-h-0 p-2.5 sm:p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] gap-2 overflow-hidden">
          {/* 1. M3 EXPRESSIVE TOP HEADER CARD: Current Brand Emblem + Pill Reminders & Close */}
          <div className="flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-[24px] bg-white/95 dark:bg-zinc-900/95 jl-surface border border-slate-200/80 dark:border-zinc-800/85 jl-border shadow-xs shrink-0">
            <button
              type="button"
              id="btn-sidebar-profile"
              onClick={() => navigateAndClose(onSelectSyncBackup)}
              title="Sync & Account Overview"
              className="flex items-center gap-2 min-w-0 flex-1 text-left group rounded-xl p-0.5 hover:opacity-95 transition"
            >
              <JivanlekhLogo variant="tile" className="w-10 h-10" />
              <div className="min-w-0 flex-1">
                <div className="font-display font-extrabold text-[21px] tracking-tight text-slate-900 dark:text-zinc-100 leading-tight truncate">
                  Jivan
                  <span style={{ color: activeLogo.accent }}>Lekh</span>
                </div>
                {activeSyncLabel !== 'Off' && (
                  <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 truncate">
                    Sync · {activeSyncLabel}
                  </div>
                )}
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
                className={`relative w-9 h-9 rounded-full flex items-center justify-center m3-spring active:scale-90 shrink-0 ${
                  activeSection === 'reminders'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : remindersCount > 0
                    ? 'bg-amber-100/90 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 ring-1 ring-amber-300/80 dark:ring-amber-800/70'
                    : 'bg-[#eef2fb] dark:bg-zinc-800/90 hover:bg-emerald-100/80 dark:hover:bg-zinc-700/80 text-slate-700 dark:text-zinc-300'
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
                className="w-9 h-9 rounded-full bg-[#eef2fb] dark:bg-zinc-800/90 hover:bg-emerald-100/80 dark:hover:bg-zinc-700/80 text-slate-700 dark:text-zinc-300 flex items-center justify-center m3-spring active:scale-90 shrink-0"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* WORKSPACES SWITCHER (M3 Expressive Stadium Pill) */}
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
              className="w-full px-2.5 py-1.5 rounded-full bg-white/95 dark:bg-zinc-900/95 jl-surface hover:bg-emerald-50/50 dark:hover:bg-zinc-800 border border-slate-200/85 dark:border-zinc-800/85 jl-border shadow-2xs flex items-center justify-between gap-2 m3-spring active:scale-[0.985]"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-full bg-emerald-100/85 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <Home className="w-3.5 h-3.5" />
                </span>
                <span className="text-[13px] font-bold text-slate-900 dark:text-zinc-100 truncate">
                  {activeWorkspace?.name ?? 'Personal'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-800 text-[10px] font-bold text-slate-500 dark:text-zinc-400 tabular-nums shrink-0">
                  {allNotesCount}
                </span>
              </span>
              <span className="w-6 h-6 rounded-full bg-slate-100/90 dark:bg-zinc-800/90 flex items-center justify-center text-slate-500 dark:text-zinc-400 shrink-0">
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

          {/* 2. FIXED PINNED NOTES & FAVORITES CARDS (Always visible in fixed position; shows "Nil" when empty) */}
          <div className="shrink-0 space-y-1.5">
            {/* JivanOS-Style Stackable Pinned Notes Card */}
            <div
              data-no-drawer-swipe="true"
              onTouchStart={(e) => {
                if (pinnedNotes.length > 1 && e.touches.length === 1) {
                  stackTouchStartYRef.current = e.touches[0].clientY;
                }
              }}
              onTouchEnd={(e) => {
                if (
                  pinnedNotes.length <= 1 ||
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
              onClick={() => {
                if (!currentPinnedNote) return;
                triggerPinnedStackHaptic(8);
                navigateAndClose(() => onOpenPinnedNote(currentPinnedNote.id));
              }}
              title={
                pinnedNotes.length > 1
                  ? 'Swipe up/down or tap arrows to cycle pinned notes'
                  : currentPinnedNote
                    ? 'Open pinned note'
                    : 'No pinned notes'
              }
              className={`relative group select-none pt-0.5 ${
                currentPinnedNote ? 'cursor-pointer' : 'cursor-default'
              } ${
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
                  className={`absolute inset-x-4 bottom-0 h-3.5 rounded-b-[16px] bg-emerald-100/70 dark:bg-emerald-950/45 border border-emerald-200/70 dark:border-emerald-800/50 z-0 transition-transform duration-200 ease-out ${
                    stackPulse ? 'translate-y-1 scale-[0.96]' : ''
                  }`}
                />
              )}
              {pinnedNotes.length > 1 && (
                <div
                  aria-hidden="true"
                  className={`absolute inset-x-2 bottom-0.5 h-3.5 rounded-b-[18px] bg-emerald-50/90 dark:bg-emerald-950/65 border border-emerald-200/80 dark:border-emerald-800/65 z-0 transition-transform duration-200 ease-out ${
                    stackPulse ? 'translate-y-1 scale-[0.975]' : ''
                  }`}
                />
              )}

              <div
                className={`relative z-10 px-3 py-2 rounded-[24px] bg-gradient-to-br from-emerald-50/90 via-white to-white dark:from-emerald-950/45 dark:via-zinc-900/95 dark:to-zinc-900/95 border border-emerald-200/75 dark:border-emerald-900/60 shadow-2xs flex items-center justify-between gap-2.5 m3-spring ${
                  currentPinnedNote
                    ? 'hover:border-emerald-400/80 dark:hover:border-emerald-700 hover:-translate-y-[1px] hover:shadow-xs active:scale-[0.975]'
                    : ''
                } ${stackPulse ? '-translate-y-0.5 scale-[0.985]' : ''}`}
              >
                <M3Shape
                  shape="cookie"
                  className="w-8.5 h-8.5 shrink-0 m3-shape-interactive"
                  fillClassName="text-emerald-200/80 dark:text-emerald-900/90"
                >
                  <Pin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                </M3Shape>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 truncate">
                      Pinned Notes ({pinnedNotes.length})
                    </span>
                  </div>
                  {currentPinnedNote ? (
                    <>
                      <div className="text-xs font-bold text-slate-900 dark:text-zinc-100 truncate mt-0.5">
                        {currentPinnedNote.title || 'Untitled Note'}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-zinc-400 truncate">
                        {pinnedSnippet}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xs font-bold text-slate-400 dark:text-zinc-500 truncate mt-0.5">
                        Nil
                      </div>
                      <div className="text-[10.5px] text-slate-400/80 dark:text-zinc-500/80 truncate">
                        No pinned notes yet
                      </div>
                    </>
                  )}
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
                      className="p-0.5 rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 m3-spring cursor-pointer"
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
                      className="p-0.5 rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 m3-spring cursor-pointer"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* JivanOS-Style Stackable Favorites Card */}
            <div
              data-no-drawer-swipe="true"
              onTouchStart={(e) => {
                if (favoriteNotes.length > 1 && e.touches.length === 1) {
                  favStackTouchStartYRef.current = e.touches[0].clientY;
                }
              }}
              onTouchEnd={(e) => {
                if (
                  favoriteNotes.length <= 1 ||
                  favStackTouchStartYRef.current === null ||
                  e.changedTouches.length === 0
                ) {
                  return;
                }
                const dy =
                  e.changedTouches[0].clientY - favStackTouchStartYRef.current;
                favStackTouchStartYRef.current = null;
                if (Math.abs(dy) >= 18) {
                  if (dy < 0) cycleFavStackNext();
                  else cycleFavStackPrev();
                }
              }}
              onClick={() => {
                if (!currentFavoriteNote) return;
                triggerFavStackHaptic(8);
                navigateAndClose(() => onOpenPinnedNote(currentFavoriteNote.id));
              }}
              title={
                favoriteNotes.length > 1
                  ? 'Swipe up/down or tap arrows to cycle favorite notes'
                  : currentFavoriteNote
                    ? 'Open favorite note'
                    : 'No favorite notes'
              }
              className={`relative group select-none pt-0.5 ${
                currentFavoriteNote ? 'cursor-pointer' : 'cursor-default'
              } ${
                favoriteNotes.length > 2
                  ? 'pb-2'
                  : favoriteNotes.length > 1
                    ? 'pb-1.5'
                    : 'pb-0.5'
              }`}
            >
              {/* Stacked Deck Layer Illusion Behind Card when multiple favorite notes exist */}
              {favoriteNotes.length > 2 && (
                <div
                  aria-hidden="true"
                  className={`absolute inset-x-4 bottom-0 h-3.5 rounded-b-[16px] bg-amber-100/70 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/50 z-0 transition-transform duration-200 ease-out ${
                    favStackPulse ? 'translate-y-1 scale-[0.96]' : ''
                  }`}
                />
              )}
              {favoriteNotes.length > 1 && (
                <div
                  aria-hidden="true"
                  className={`absolute inset-x-2 bottom-0.5 h-3.5 rounded-b-[18px] bg-amber-50/90 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/65 z-0 transition-transform duration-200 ease-out ${
                    favStackPulse ? 'translate-y-1 scale-[0.975]' : ''
                  }`}
                />
              )}

              <div
                className={`relative z-10 px-3 py-2 rounded-[24px] bg-gradient-to-br from-amber-50/90 via-white to-white dark:from-amber-950/40 dark:via-zinc-900/95 dark:to-zinc-900/95 border border-amber-200/75 dark:border-amber-900/55 shadow-2xs flex items-center justify-between gap-2.5 m3-spring ${
                  currentFavoriteNote
                    ? 'hover:border-amber-400/80 dark:hover:border-amber-700 hover:-translate-y-[1px] hover:shadow-xs active:scale-[0.975]'
                    : ''
                } ${favStackPulse ? '-translate-y-0.5 scale-[0.985]' : ''}`}
              >
                <M3Shape
                  shape="flower"
                  className="w-8.5 h-8.5 shrink-0 m3-shape-interactive"
                  fillClassName="text-amber-200/80 dark:text-amber-900/90"
                >
                  <Star className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 fill-amber-500" />
                </M3Shape>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400 truncate">
                      Favorites ({favoriteNotes.length})
                    </span>
                  </div>
                  {currentFavoriteNote ? (
                    <>
                      <div className="text-xs font-bold text-slate-900 dark:text-zinc-100 truncate mt-0.5">
                        {currentFavoriteNote.title || 'Untitled Note'}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-zinc-400 truncate">
                        {favoriteSnippet}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xs font-bold text-slate-400 dark:text-zinc-500 truncate mt-0.5">
                        Nil
                      </div>
                      <div className="text-[10.5px] text-slate-400/80 dark:text-zinc-500/80 truncate">
                        No favorite notes yet
                      </div>
                    </>
                  )}
                </div>

                {/* Stack Counter & Vertical Swipe / Cycle Buttons */}
                {favoriteNotes.length > 1 && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex flex-col items-center justify-center gap-0.5 pl-2 border-l border-slate-200/80 dark:border-zinc-800 shrink-0"
                  >
                    <button
                      type="button"
                      onClick={cycleFavStackPrev}
                      aria-label="Previous favorite note"
                      title="Previous favorite note"
                      className="p-0.5 rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 m3-spring cursor-pointer"
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                    <span className="text-[9.5px] font-mono font-black tabular-nums leading-none text-slate-600 dark:text-zinc-300">
                      {safeFavStackIndex + 1}/{favoriteNotes.length}
                    </span>
                    <button
                      type="button"
                      onClick={cycleFavStackNext}
                      aria-label="Next favorite note"
                      title="Next favorite note"
                      className="p-0.5 rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 m3-spring cursor-pointer"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 3. SCROLLABLE MATERIAL 3 EXPRESSIVE BODY */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar space-y-2 pr-0.5">

            {/* Quick Views: Day Notes (Daily Journal) & Knowledge Graph — M3 Expressive Tonal Bento Tiles */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onSelectDayNotes && navigateAndClose(onSelectDayNotes)
                }
                title="Automated Calendar Day Notes (Year → Month → Day Journal)"
                className={`group px-2.5 py-2.5 rounded-[24px] border text-left flex items-center gap-2 m3-spring active:scale-[0.96] shadow-2xs ${
                  activeSection === 'day_notes'
                    ? 'bg-emerald-600 text-white border-emerald-600 rounded-full shadow-xs'
                    : 'bg-emerald-50/80 dark:bg-emerald-950/35 hover:bg-emerald-100/85 dark:hover:bg-emerald-950/55 text-slate-800 dark:text-zinc-100 border-emerald-200/75 dark:border-emerald-900/60'
                }`}
              >
                <M3Shape
                  shape="arch"
                  className="w-8 h-8 shrink-0 m3-shape-interactive"
                  fillClassName={
                    activeSection === 'day_notes'
                      ? 'text-white/25'
                      : 'text-emerald-200/90 dark:text-emerald-900/90'
                  }
                >
                  <Calendar
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activeSection === 'day_notes'
                        ? 'text-white'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  />
                </M3Shape>
                <div className="min-w-0">
                  <div className="text-[11.5px] font-extrabold truncate leading-tight">
                    Day Notes
                  </div>
                  <div
                    className={`text-[9.5px] font-medium truncate ${
                      activeSection === 'day_notes'
                        ? 'text-emerald-100'
                        : 'text-emerald-700/75 dark:text-emerald-300/70'
                    }`}
                  >
                    Daily Journal
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  onSelectKnowledgeGraph &&
                  navigateAndClose(onSelectKnowledgeGraph)
                }
                title="Interactive Knowledge Graph & Link / Relation Map"
                className={`group px-2.5 py-2.5 rounded-[24px] border text-left flex items-center gap-2 m3-spring active:scale-[0.96] shadow-2xs ${
                  activeSection === 'knowledge_graph'
                    ? 'bg-indigo-600 text-white border-indigo-600 rounded-full shadow-xs'
                    : 'bg-indigo-50/80 dark:bg-indigo-950/35 hover:bg-indigo-100/85 dark:hover:bg-indigo-950/55 text-slate-800 dark:text-zinc-100 border-indigo-200/75 dark:border-indigo-900/60'
                }`}
              >
                <M3Shape
                  shape="clover"
                  className="w-8 h-8 shrink-0 m3-shape-interactive"
                  fillClassName={
                    activeSection === 'knowledge_graph'
                      ? 'text-white/25'
                      : 'text-indigo-200/90 dark:text-indigo-900/90'
                  }
                >
                  <Network
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activeSection === 'knowledge_graph'
                        ? 'text-white'
                        : 'text-indigo-700 dark:text-indigo-300'
                    }`}
                  />
                </M3Shape>
                <div className="min-w-0">
                  <div className="text-[11.5px] font-extrabold truncate leading-tight">
                    Graph Map
                  </div>
                  <div
                    className={`text-[9.5px] font-medium truncate ${
                      activeSection === 'knowledge_graph'
                        ? 'text-indigo-100'
                        : 'text-indigo-700/75 dark:text-indigo-300/70'
                    }`}
                  >
                    Links & Tags
                  </div>
                </div>
              </button>
            </div>

            {/* Notebooks Card */}
            <div className="p-2.5 rounded-[24px] bg-white dark:bg-zinc-900/95 jl-surface border border-slate-200/80 dark:border-zinc-800/80 jl-border shadow-2xs space-y-1.5">
              <div className="px-1 flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => navigateAndClose(onOpenNotebooksManager)}
                  title="Open Notebooks Manager"
                  className={`group inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-lg text-[11px] font-bold transition ${
                    activeSection === 'notebooks_manager'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100/80 dark:hover:bg-zinc-800/80'
                  }`}
                >
                  <BookOpen
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activeSection === 'notebooks_manager'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-zinc-500 group-hover:text-emerald-600 dark:group-hover:text-emerald-400'
                    }`}
                  />
                  <span>Notebooks</span>
                  <ChevronRight className="w-3 h-3 opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                </button>
                <span className="w-6 text-center text-[11px] font-bold text-slate-400 dark:text-zinc-500 tabular-nums shrink-0">
                  {notebooks.length}
                </span>
              </div>

              <div className="space-y-0.5 max-h-[112px] overflow-y-auto overscroll-contain pr-0.5">
                {notebooks.map((nb) => {
                  const selected =
                    activeSection === 'notebook' && selectedNotebookId === nb.id;
                  const nbColor = resolveNotebookColorPreset(nb);
                  const count = notebookCounts[nb.id] ?? 0;
                  return (
                    <button
                      key={nb.id}
                      type="button"
                      onClick={() => navigateAndClose(() => onSelectNotebook(nb.id))}
                      style={
                        selected
                          ? {
                              backgroundColor: `${nbColor.hex}1f`,
                              boxShadow: `inset 0 0 0 1px ${nbColor.hex}45`,
                            }
                          : undefined
                      }
                      className={`group/nb w-full h-9 pl-2 pr-1.5 rounded-xl text-left text-xs flex items-center justify-between gap-2 m3-spring active:scale-[0.985] ${
                        selected
                          ? 'font-bold'
                          : 'font-medium hover:bg-slate-100/90 dark:hover:bg-zinc-800/80 hover:translate-x-[1px]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <NotebookCoverArt
                          notebook={nb}
                          size="xs"
                          className="shrink-0"
                        />
                        <span
                          className="truncate font-semibold"
                          style={{ color: nbColor.hex }}
                        >
                          {nb.name}
                        </span>
                      </span>
                      <span
                        className="min-w-[20px] h-5 px-1.5 rounded-md text-[10.5px] font-bold tabular-nums inline-flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: `${nbColor.hex}18`,
                          color: nbColor.hex,
                        }}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
                {notebooks.length === 0 && (
                  <p className="px-2 py-1 text-[11px] text-slate-400 dark:text-zinc-500">
                    Tap Notebooks to create one
                  </p>
                )}
              </div>
            </div>

            {/* Colors Card */}
            <div className="p-2.5 rounded-[24px] bg-white dark:bg-zinc-900/95 jl-surface border border-slate-200/80 dark:border-zinc-800/80 jl-border shadow-2xs">
              <div className="space-y-1.5">
                <div className="px-1.5">
                  <span className="text-[11px] font-bold text-slate-500 dark:text-zinc-400">
                    Colors
                  </span>
                </div>
                <div className="px-1 flex items-center justify-between gap-1">
                  {NOTE_COLORS.map((c) => {
                    const selected =
                      activeSection === 'color' && selectedColor === c.id;
                    const count = colorCounts[c.id] ?? 0;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        title={`${c.label} (${count} ${count === 1 ? 'note' : 'notes'})`}
                        aria-label={`Filter by ${c.label} (${count} notes)`}
                        onClick={() => navigateAndClose(() => onSelectColor(c.id))}
                        className="flex items-center justify-center transition-transform duration-150 hover:scale-110 active:scale-95"
                      >
                        {selected ? (
                          <M3Shape
                            shape="flower"
                            className="w-[30px] h-[30px]"
                            fillClassName={c.fillClass}
                          >
                            <span
                              className={`text-[10.5px] font-extrabold leading-none tabular-nums ${c.textClass}`}
                            >
                              {count > 99 ? '99' : count}
                            </span>
                          </M3Shape>
                        ) : (
                          <span
                            className={`w-[26px] h-[26px] rounded-full ${c.dotClass} ${c.textClass} flex items-center justify-center shadow-2xs`}
                          >
                            <span
                              className={`text-[10.5px] font-bold leading-none tabular-nums ${
                                count > 0 ? 'opacity-100' : 'opacity-70'
                              }`}
                            >
                              {count > 99 ? '99' : count}
                            </span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* 3. M3 EXPRESSIVE CONNECTED BOTTOM CAPSULE DOCK: Sync (Cookie) | Theme (Soft Burst) | Settings (Flower) | Bin (Gem) */}
          <div className="pt-1 shrink-0">
            <div className="p-1.5 rounded-full bg-white/90 dark:bg-zinc-900/95 jl-surface border border-slate-200/85 dark:border-zinc-800/90 jl-border shadow-sm flex items-center gap-1">
              <button
                type="button"
                id="btn-sidebar-sync"
                onClick={() => navigateAndClose(onSelectSyncBackup)}
                title={
                  activeSyncLabel !== 'Off'
                    ? `Sync & Backup (${activeSyncLabel})`
                    : 'Sync & Backup'
                }
                aria-label="Sync & Backup"
                className="group w-10 h-10 shrink-0 rounded-full flex items-center justify-center m3-spring hover:scale-105 active:scale-[0.92]"
              >
                <M3Shape
                  shape="cookie"
                  className="w-9.5 h-9.5 m3-shape-interactive"
                  fillClassName={
                    activeSection === 'sync_backup'
                      ? 'text-emerald-600'
                      : 'text-sky-200/90 dark:text-sky-900/90 group-hover:text-sky-300/90 dark:group-hover:text-sky-800/90'
                  }
                >
                  <RefreshCw
                    className={`w-4 h-4 ${
                      activeSection === 'sync_backup'
                        ? 'text-white'
                        : 'text-sky-600 dark:text-sky-400'
                    }`}
                  />
                </M3Shape>
              </button>

              <button
                type="button"
                id="btn-sidebar-theme-toggle"
                onClick={onToggleTheme}
                title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
                aria-label={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
                className="group w-10 h-10 shrink-0 rounded-full flex items-center justify-center m3-spring hover:scale-105 active:scale-[0.92]"
              >
                <M3Shape
                  shape="soft-burst"
                  className="w-9.5 h-9.5 m3-shape-interactive"
                  fillClassName={
                    theme === 'dark'
                      ? 'text-amber-500/25 dark:text-amber-900/80 group-hover:text-amber-500/35'
                      : 'text-slate-200/95 group-hover:text-amber-200/85'
                  }
                >
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4 text-amber-500" />
                  ) : (
                    <Moon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  )}
                </M3Shape>
              </button>

              <button
                type="button"
                id="btn-sidebar-settings"
                onClick={() => navigateAndClose(onSelectSettings)}
                title="Open Settings"
                className={`group flex-1 min-w-0 h-10 pl-1.5 pr-3 rounded-full flex items-center justify-center gap-1.5 text-xs font-bold m3-spring active:scale-[0.95] whitespace-nowrap ${
                  activeSection === 'settings'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-emerald-50/85 dark:bg-emerald-950/40 hover:bg-emerald-100/90 dark:hover:bg-emerald-950/65 text-emerald-800 dark:text-emerald-200 border border-emerald-200/60 dark:border-emerald-900/50'
                }`}
              >
                <M3Shape
                  shape="flower"
                  className="w-7.5 h-7.5 shrink-0 m3-shape-interactive"
                  fillClassName={
                    activeSection === 'settings'
                      ? 'text-white/25'
                      : 'text-emerald-200/95 dark:text-emerald-900/90'
                  }
                >
                  <Settings
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activeSection === 'settings'
                        ? 'text-white'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  />
                </M3Shape>
                <span>Settings</span>
              </button>

              <button
                type="button"
                id="btn-sidebar-bin"
                onClick={() => navigateAndClose(onSelectBin)}
                title="Bin (30-day deleted items)"
                aria-label="Open Bin"
                className="group relative w-10 h-10 shrink-0 rounded-full flex items-center justify-center m3-spring hover:scale-105 active:scale-[0.92]"
              >
                <M3Shape
                  shape="gem"
                  className="w-9.5 h-9.5 m3-shape-interactive"
                  fillClassName={
                    activeSection === 'bin'
                      ? 'text-rose-600'
                      : 'text-rose-200/90 dark:text-rose-900/85 group-hover:text-rose-300/85 dark:group-hover:text-rose-800/90'
                  }
                >
                  <Trash2
                    className={`w-4 h-4 ${
                      activeSection === 'bin'
                        ? 'text-white'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  />
                </M3Shape>
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
