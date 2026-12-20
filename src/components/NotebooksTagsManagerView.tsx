import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from './ui/PageHeader';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  GitMerge,
  ImagePlus,
  LayoutGrid,
  List as ListIcon,
  MoreVertical,
  Palette,
  Pencil,
  Pin,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { NotebookItem, NoteItem, TagItem } from '../types/jivanlekh';
import {
  getTagColorPreset,
  resolveTagColorPreset,
  TAG_COLOR_PRESETS,
  TAG_ICON_CATALOG,
  TagIconBadge,
} from '../lib/notebookIcons';
import {
  compressCustomBookCover,
  estimateDataUrlSizeKb,
  isCustomCoverDataUrl,
  NOTEBOOK_COVER_CATALOG,
  NOTEBOOK_COVER_CATEGORIES,
  NotebookCoverArt,
  resolveNotebookCover,
  type NotebookCoverCategory,
} from '../lib/notebookCovers';
import { CustomColorCodeButton } from './ui/CustomColorCodeButton';
import {
  computeCaseInsensitiveTagCounts,
  computeNotebookStats,
  computeTagRecentUseMap,
  findCaseDuplicateTagGroups,
  findDuplicateTagByCase,
  getTagCountCaseInsensitive,
  normalizeTagKey,
  normalizeTagName,
  type DuplicateTagGroup,
} from '../lib/taxonomyUtils';

function formatDayMonthShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const month = d.toLocaleDateString(undefined, { month: 'short' });
  return `${d.getDate()} ${month}`;
}

interface Props {
  initialTab: 'notebooks' | 'tags';
  notebooks: NotebookItem[];
  notes: NoteItem[];
  tags: TagItem[];
  notebookViewMode?: 'covers' | 'icons';
  onChangeNotebookViewMode?: (mode: 'covers' | 'icons') => void;
  onSwitchTab: (tab: 'notebooks' | 'tags') => void;
  onOpenNotebook: (id: string) => void;
  onCreateNotebook: (
    name: string,
    options?: {
      description?: string;
      iconId?: string;
      iconColor?: string;
      coverId?: string | null;
    }
  ) => void;
  onUpdateNotebook: (
    id: string,
    patch: {
      name?: string;
      description?: string;
      iconId?: string;
      iconColor?: string;
      coverId?: string | null;
    }
  ) => void;
  onSoftDeleteNotebook: (id: string) => void;
  onOpenTag: (tagName: string) => void;
  onCreateTag: (
    name: string,
    options?: { color?: string; iconId?: string }
  ) => void;
  onUpdateTag: (
    id: string,
    patch: { name?: string; color?: string; iconId?: string; pinned?: boolean }
  ) => void;
  onMergeTags: (sourceId: string, targetTagName: string) => void;
  onDeleteTag: (id: string) => void;
  onMergeDuplicateTags?: () => void;
  onDeleteUnusedTags?: (tagIds?: string[]) => void;
  initialNotebookLayout?: 'grid' | 'list';
  onBack: () => void;
}

type SortMode = 'count' | 'name' | 'recent';

interface NotebookCoverPickerBodyProps {
  selectedCoverId?: string | null;
  onSelectCover: (coverId: string) => void;
}

function NotebookCoverPickerBody({
  selectedCoverId,
  onSelectCover,
}: NotebookCoverPickerBodyProps) {
  const [category, setCategory] = useState<'All' | NotebookCoverCategory>('All');
  const [uploadingCustom, setUploadingCustom] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isCustomSelected = isCustomCoverDataUrl(selectedCoverId);
  const customSizeKb = isCustomSelected
    ? estimateDataUrlSizeKb(selectedCoverId)
    : null;

  const filteredCovers = useMemo(() => {
    if (category === 'All') return NOTEBOOK_COVER_CATALOG;
    return NOTEBOOK_COVER_CATALOG.filter((c) => c.category === category);
  }, [category]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setUploadingCustom(true);
    try {
      const { dataUrl } = await compressCustomBookCover(file);
      onSelectCover(dataUrl);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to process image.'
      );
    } finally {
      setUploadingCustom(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Custom Photo Upload Strip */}
      <div className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 bg-slate-50/80 dark:bg-zinc-800/50">
        <div className="flex items-center gap-2.5 min-w-0">
          {isCustomSelected ? (
            <NotebookCoverArt
              coverId={selectedCoverId}
              size="xs"
              className="shadow-2xs ring-2 ring-emerald-500"
            />
          ) : (
            <span className="w-7 h-7 rounded-lg bg-emerald-100/90 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <ImagePlus className="w-3.5 h-3.5" />
            </span>
          )}
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-800 dark:text-zinc-100 truncate">
              {isCustomSelected ? 'Custom Cover Active' : 'Custom Book Cover'}
            </div>
            <div className="text-[10.5px] text-slate-500 dark:text-zinc-400 truncate">
              {uploadError ? (
                <span className="text-rose-600 dark:text-rose-400 font-medium">
                  {uploadError}
                </span>
              ) : isCustomSelected && customSizeKb ? (
                `Compressed to ~${customSizeKb} KB`
              ) : (
                'Auto-cropped & compressed (~15 KB)'
              )}
            </div>
          </div>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          disabled={uploadingCustom}
          onClick={() => fileInputRef.current?.click()}
          className="h-7.5 px-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 hover:border-emerald-400 dark:hover:border-emerald-600 text-[11.5px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5 shadow-2xs active:scale-95 transition shrink-0 disabled:opacity-50"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span>
            {uploadingCustom
              ? 'Compressing…'
              : isCustomSelected
                ? 'Replace'
                : 'Upload'}
          </span>
        </button>
      </div>

      {/* Category Filter Bar */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/95 dark:bg-zinc-800/90 overflow-x-auto no-scrollbar">
        {NOTEBOOK_COVER_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11.5px] transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 font-semibold shadow-2xs border border-slate-200/70 dark:border-zinc-700'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 font-medium'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Distinct Cover Grid */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
        {filteredCovers.map((spec) => {
          const isSelected = selectedCoverId === spec.id;
          return (
            <button
              key={spec.id}
              type="button"
              onClick={() => onSelectCover(spec.id)}
              title={spec.label}
              aria-label={`Select cover ${spec.label}`}
              aria-pressed={isSelected}
              className={`group flex flex-col items-center gap-1.5 rounded-xl p-1.5 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                isSelected
                  ? 'bg-emerald-50/90 dark:bg-emerald-950/50 ring-2 ring-emerald-600 dark:ring-emerald-500'
                  : 'hover:bg-slate-100/80 dark:hover:bg-zinc-800/70'
              }`}
            >
              <div className="relative w-full">
                <NotebookCoverArt
                  coverId={spec.id}
                  size="card"
                  className="shadow-xs group-hover:scale-[1.02] transition-transform"
                />
                {isSelected && (
                  <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-emerald-600 text-white shadow-sm flex items-center justify-center">
                    <Check className="w-3 h-3 stroke-[2.8]" />
                  </span>
                )}
              </div>
              <span
                className={`text-[10.5px] leading-tight truncate w-full ${
                  isSelected
                    ? 'font-bold text-emerald-700 dark:text-emerald-300'
                    : 'font-medium text-slate-600 dark:text-zinc-400'
                }`}
              >
                {spec.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface NotebookCoverPickerModalProps {
  notebook: NotebookItem;
  onSave: (coverId: string) => void;
  onCancel: () => void;
}

function NotebookCoverPickerModal({
  notebook,
  onSave,
  onCancel,
}: NotebookCoverPickerModalProps) {
  const [draftCoverId, setDraftCoverId] = useState(
    resolveNotebookCover(notebook).id
  );

  const isCustomDraft = isCustomCoverDataUrl(draftCoverId);
  const activeCoverSpec =
    NOTEBOOK_COVER_CATALOG.find((c) => c.id === draftCoverId) ??
    resolveNotebookCover(notebook);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-3 sm:p-6"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Change cover for ${notebook.name}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-3xl border border-slate-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 jl-surface shadow-2xl overflow-hidden m3-page-enter"
      >
        {/* Sticky Preview Header + Save/Cancel */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <NotebookCoverArt
              coverId={draftCoverId}
              size="md"
              className="shadow-sm"
            />
            <div className="min-w-0">
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-zinc-100 truncate">
                Choose Cover · {notebook.name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                {isCustomDraft
                  ? `Custom Photo · ~${estimateDataUrlSizeKb(draftCoverId)} KB`
                  : `${activeCoverSpec.category} · ${activeCoverSpec.label}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[44px] px-3.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onSave(draftCoverId)}
              className="min-h-[44px] px-4 rounded-xl jl-primary-btn text-xs font-bold shadow-sm active:scale-[0.98] transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
            >
              Save Cover
            </button>
          </div>
        </div>

        {/* Scrollable Cover Gallery */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
          <NotebookCoverPickerBody
            selectedCoverId={draftCoverId}
            onSelectCover={(coverId) => setDraftCoverId(coverId)}
          />
        </div>
      </div>
    </div>
  );
}

export function NotebooksTagsManagerView({
  initialTab,
  notebooks,
  notes,
  tags,
  notebookViewMode = 'covers',
  onChangeNotebookViewMode,
  onSwitchTab,
  onOpenNotebook,
  onCreateNotebook,
  onUpdateNotebook,
  onSoftDeleteNotebook,
  onOpenTag,
  onCreateTag,
  onUpdateTag,
  onMergeTags,
  onDeleteTag,
  onMergeDuplicateTags,
  onDeleteUnusedTags,
  initialNotebookLayout = 'grid',
  onBack: _onBack,
}: Props) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortMode>('count');
  const [notebookLayout, setNotebookLayout] = useState<'grid' | 'list'>(
    initialNotebookLayout
  );
  const [showUnusedOnly, setShowUnusedOnly] = useState(false);

  // Create Notebook state
  const [creatingNotebook, setCreatingNotebook] = useState(false);
  const [newNbName, setNewNbName] = useState('');
  const [newNbDesc, setNewNbDesc] = useState('');
  const [newNbCoverId, setNewNbCoverId] = useState('scene-alpine-peaks');

  // Edit / Cover picker modal state for Notebooks
  const [editingNbId, setEditingNbId] = useState<string | null>(null);
  const [editNbName, setEditNbName] = useState('');
  const [editNbDesc, setEditNbDesc] = useState('');
  const [coverPickerNbId, setCoverPickerNbId] = useState<string | null>(null);

  // Create Tag state
  const [creatingTag, setCreatingTag] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState('teal');
  const [newTagIconId, setNewTagIconId] = useState('hash');
  const [tagCreateError, setTagCreateError] = useState<string | null>(null);

  // Edit / Style / Merge / Action Menu / Confirm state for Tags & Notebooks
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [editTagName, setEditTagName] = useState('');
  const [tagRenameError, setTagRenameError] = useState<string | null>(null);
  const [stylePickerTagId, setStylePickerTagId] = useState<string | null>(null);
  const [mergeTagId, setMergeTagId] = useState<string | null>(null);
  const [mergeTargetName, setMergeTargetName] = useState('');
  const [openMenu, setOpenMenu] = useState<{
    key: string;
    left: number;
    top?: number;
    bottom?: number;
  } | null>(null);
  const openMenuKey = openMenu?.key ?? null;
  const actionMenuRef = useRef<HTMLDivElement | null>(null);

  const toggleAnchoredMenu = (
    key: string,
    triggerEl: HTMLElement,
    estimatedHeight = 165
  ) => {
    if (openMenu?.key === key) {
      setOpenMenu(null);
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const menuWidth = 178;
    const pad = 10;
    const left = Math.max(
      pad,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - pad)
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    setOpenMenu({
      key,
      left,
      ...(openUpward
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
    });
  };

  type ConfirmAction =
    | { kind: 'delete-tag'; tag: TagItem; noteCount: number }
    | {
        kind: 'merge-tag';
        sourceTag: TagItem;
        targetTagName: string;
        noteCount: number;
      }
    | { kind: 'merge-duplicate-tags'; groups: DuplicateTagGroup[] }
    | { kind: 'delete-unused-tags'; tagsToDelete: TagItem[] }
    | { kind: 'delete-notebook'; notebook: NotebookItem; noteCount: number };

  const [pendingConfirm, setPendingConfirm] = useState<ConfirmAction | null>(
    null
  );

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        actionMenuRef.current &&
        !actionMenuRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    const handleDismiss = () => setOpenMenu(null);
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
    };
  }, [openMenu]);

  useEffect(() => {
    if (!pendingConfirm) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingConfirm(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingConfirm]);

  const activeNotebooks = useMemo(
    () => notebooks.filter((nb) => !nb.deletedAt),
    [notebooks]
  );
  const activeTags = useMemo(() => tags.filter((t) => !t.deletedAt), [tags]);

  // Stats maps (always exclude trashed notes; tags are case-insensitive)
  const notebookStats = useMemo(() => computeNotebookStats(notes), [notes]);
  const tagCounts = useMemo(
    () => computeCaseInsensitiveTagCounts(notes),
    [notes]
  );
  const recentUseMap = useMemo(() => computeTagRecentUseMap(notes), [notes]);
  const duplicateTagGroups = useMemo(
    () => findCaseDuplicateTagGroups(activeTags),
    [activeTags]
  );
  const unusedTags = useMemo(
    () =>
      activeTags.filter(
        (t) => getTagCountCaseInsensitive(tagCounts, t.name) === 0
      ),
    [activeTags, tagCounts]
  );

  const filteredNotebooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = activeNotebooks.filter(
      (nb) =>
        !q ||
        nb.name.toLowerCase().includes(q) ||
        (nb.description || '').toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'recent') {
        const statsA = notebookStats.get(a.id);
        const statsB = notebookStats.get(b.id);
        const tsA = Math.max(
          Date.parse(statsA?.lastUpdatedAt || '') || 0,
          Date.parse(a.updatedAt) || 0
        );
        const tsB = Math.max(
          Date.parse(statsB?.lastUpdatedAt || '') || 0,
          Date.parse(b.updatedAt) || 0
        );
        if (tsB !== tsA) return tsB - tsA;
        return a.name.localeCompare(b.name);
      }
      const ca = notebookStats.get(a.id)?.total ?? 0;
      const cb = notebookStats.get(b.id)?.total ?? 0;
      if (cb !== ca) return cb - ca;
      return a.name.localeCompare(b.name);
    });
  }, [activeNotebooks, query, sortBy, notebookStats]);

  const filteredTags = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = activeTags.filter((t) => {
      if (q && !t.name.toLowerCase().includes(q)) return false;
      if (showUnusedOnly && getTagCountCaseInsensitive(tagCounts, t.name) !== 0) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'recent') {
        const useA = recentUseMap[normalizeTagKey(a.name)] ?? 0;
        const useB = recentUseMap[normalizeTagKey(b.name)] ?? 0;
        if (useB !== useA) return useB - useA;
        const metaA = Date.parse(a.updatedAt || a.createdAt) || 0;
        const metaB = Date.parse(b.updatedAt || b.createdAt) || 0;
        if (metaB !== metaA) return metaB - metaA;
        return a.name.localeCompare(b.name);
      }
      const ca = getTagCountCaseInsensitive(tagCounts, a.name);
      const cb = getTagCountCaseInsensitive(tagCounts, b.name);
      if (cb !== ca) return cb - ca;
      return a.name.localeCompare(b.name);
    });
  }, [activeTags, query, sortBy, tagCounts, recentUseMap, showUnusedOnly]);

  const handleSubmitNewNotebook = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newNbName.trim();
    if (!cleaned) return;
    onCreateNotebook(cleaned, {
      description: newNbDesc.trim(),
      coverId: newNbCoverId,
    });
    setNewNbName('');
    setNewNbDesc('');
    setNewNbCoverId('scene-alpine-peaks');
    setCreatingNotebook(false);
  };

  const handleSubmitNewTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeTagName(newTagName);
    if (!cleaned) return;
    const existing = findDuplicateTagByCase(activeTags, cleaned);
    if (existing) {
      setTagCreateError(
        `Tag "${existing.name}" already exists (tags are case-insensitive).`
      );
      return;
    }
    setTagCreateError(null);
    onCreateTag(cleaned, { color: newTagColor, iconId: newTagIconId });
    setNewTagName('');
    setCreatingTag(false);
  };

  return (
    <div
      data-stitch-zone="craft"
      className="flex-1 h-full overflow-y-auto jl-panel-bg"
    >
      <div className="max-w-6xl mx-auto px-3 sm:px-5 py-3 sm:py-4 space-y-3">
        {/* Eyebrow + Large Title Page Header */}
        <PageHeader
          eyebrow={initialTab === 'notebooks' ? 'Library' : 'Taxonomy'}
          title={initialTab === 'notebooks' ? 'Notebooks' : 'Tags'}
          subtitle={
            initialTab === 'notebooks'
              ? `${activeNotebooks.length} ${activeNotebooks.length === 1 ? 'notebook' : 'notebooks'} organized locally.`
              : `${activeTags.length} ${activeTags.length === 1 ? 'tag' : 'tags'} across your notes.`
          }
          actions={
            <button
              type="button"
              onClick={() => {
                if (initialTab === 'notebooks') {
                  setCreatingNotebook((v) => !v);
                } else {
                  setTagCreateError(null);
                  setCreatingTag((v) => !v);
                }
              }}
              className="min-h-[44px] px-4 rounded-xl jl-primary-btn text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{initialTab === 'notebooks' ? 'New Notebook' : 'New Tag'}</span>
            </button>
          }
        />

        {/* Compact 2-Row Manager Controls (Notebooks & Tags) */}
        <div className="rounded-2xl border jl-panel-card jl-stitch-box p-2 sm:p-2.5 shadow-2xs space-y-2">
          {/* Row 1: Mode Switcher + Layout Toggle / Primary Add Action */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="inline-flex p-0.5 rounded-xl bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)]">
                <button
                  type="button"
                  onClick={() => {
                    onSwitchTab('notebooks');
                    setQuery('');
                  }}
                  className={`min-h-[44px] px-3 rounded-lg text-[12px] font-bold inline-flex items-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] ${
                    initialTab === 'notebooks'
                      ? 'bg-[var(--jl-surface-card)] text-[var(--jl-primary)] shadow-2xs'
                      : 'text-[var(--jl-muted)] hover:text-[var(--jl-on-surface)]'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>Notebooks</span>
                  <span className="px-1.5 py-0.5 rounded bg-[var(--jl-surface-container-high)] text-[10px] tabular-nums">
                    {activeNotebooks.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSwitchTab('tags');
                    setQuery('');
                  }}
                  className={`min-h-[44px] px-3 rounded-lg text-[12px] font-bold inline-flex items-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] ${
                    initialTab === 'tags'
                      ? 'bg-[var(--jl-surface-card)] text-[var(--jl-primary)] shadow-2xs'
                      : 'text-[var(--jl-muted)] hover:text-[var(--jl-on-surface)]'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5 shrink-0" />
                  <span>Tags</span>
                  <span className="px-1.5 py-0.5 rounded bg-[var(--jl-surface-container-high)] text-[10px] tabular-nums">
                    {activeTags.length}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {initialTab === 'notebooks' && (
                <div
                  role="group"
                  aria-label="Notebook view layout"
                  className="inline-flex p-0.5 rounded-xl bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)]"
                >
                  <button
                    type="button"
                    aria-label="Grid view"
                    aria-pressed={notebookLayout === 'grid'}
                    onClick={() => setNotebookLayout('grid')}
                    className={`min-h-[44px] min-w-[44px] px-2.5 rounded-lg inline-flex items-center justify-center gap-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] ${
                      notebookLayout === 'grid'
                        ? 'bg-[var(--jl-surface-card)] text-[var(--jl-primary)] shadow-2xs'
                        : 'text-[var(--jl-muted)] hover:text-[var(--jl-on-surface)]'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Grid</span>
                  </button>
                  <button
                    type="button"
                    aria-label="List view"
                    aria-pressed={notebookLayout === 'list'}
                    onClick={() => setNotebookLayout('list')}
                    className={`min-h-[44px] min-w-[44px] px-2.5 rounded-lg inline-flex items-center justify-center gap-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] ${
                      notebookLayout === 'list'
                        ? 'bg-[var(--jl-surface-card)] text-[var(--jl-primary)] shadow-2xs'
                        : 'text-[var(--jl-muted)] hover:text-[var(--jl-on-surface)]'
                    }`}
                  >
                    <ListIcon className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">List</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  if (initialTab === 'notebooks') {
                    setCreatingNotebook((v) => !v);
                  } else {
                    setTagCreateError(null);
                    setCreatingTag((v) => !v);
                  }
                }}
                className="min-h-[44px] px-3 rounded-xl jl-primary-btn text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs active:scale-95 transition shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">New</span>
                <span className="hidden sm:inline">
                  {initialTab === 'notebooks' ? 'New Notebook' : 'New Tag'}
                </span>
              </button>
            </div>
          </div>

          {/* Row 2: Search + Sort */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-[var(--jl-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={
                  initialTab === 'notebooks'
                    ? 'Search notebooks'
                    : 'Search tags'
                }
                placeholder={
                  initialTab === 'notebooks'
                    ? 'Search notebooks…'
                    : 'Search tags…'
                }
                className="w-full min-h-[44px] pl-9 pr-11 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-xs text-[var(--jl-on-surface)] placeholder:text-[var(--jl-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--jl-primary)]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear filter"
                  className="min-w-[44px] min-h-[44px] rounded-full hover:bg-[var(--jl-surface-container-high)] text-[var(--jl-muted)] flex items-center justify-center absolute right-0 top-1/2 -translate-y-1/2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Sort items"
              className="inline-flex items-center p-0.5 rounded-xl bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)] shrink-0"
            >
              {(
                [
                  { id: 'count', shortLabel: 'Most', fullLabel: 'Most notes' },
                  { id: 'name', shortLabel: 'A–Z', fullLabel: 'A–Z' },
                  {
                    id: 'recent',
                    shortLabel: 'Recent use',
                    fullLabel: 'Recent use',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={sortBy === opt.id}
                  onClick={() => setSortBy(opt.id)}
                  className={`min-h-[44px] px-2.5 sm:px-3 rounded-lg text-[11.5px] font-semibold transition whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] ${
                    sortBy === opt.id
                      ? 'bg-[var(--jl-surface-card)] text-[var(--jl-primary)] shadow-2xs'
                      : 'text-[var(--jl-muted)] hover:text-[var(--jl-on-surface)]'
                  }`}
                >
                  <span className="sm:hidden">{opt.shortLabel}</span>
                  <span className="hidden sm:inline">{opt.fullLabel}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* NOTEBOOKS MANAGER TAB */}
        {initialTab === 'notebooks' && (
          <div className="space-y-3">
            {creatingNotebook && (
              <form
                onSubmit={handleSubmitNewNotebook}
                className="rounded-2xl border border-emerald-300/80 dark:border-emerald-800/80 bg-white dark:bg-zinc-900 p-4 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <NotebookCoverArt
                      coverId={newNbCoverId}
                      size="sm"
                      className="shadow-xs"
                    />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                      Create New Notebook
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCreatingNotebook(false)}
                    className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-400 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    autoFocus
                    value={newNbName}
                    onChange={(e) => setNewNbName(e.target.value)}
                    placeholder="Notebook name (e.g. Daily Journal, Work Projects)"
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs font-medium text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <input
                    type="text"
                    value={newNbDesc}
                    onChange={(e) => setNewNbDesc(e.target.value)}
                    placeholder="Short description (optional)"
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-xs text-slate-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="pt-2 border-t border-slate-200/80 dark:border-zinc-800">
                  <NotebookCoverPickerBody
                    selectedCoverId={newNbCoverId}
                    onSelectCover={(coverId) => setNewNbCoverId(coverId)}
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCreatingNotebook(false)}
                    className="h-8.5 px-3 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newNbName.trim()}
                    className="h-8.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-bold shadow-2xs"
                  >
                    Create Notebook
                  </button>
                </div>
              </form>
            )}

            {notebookLayout === 'grid' ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                {filteredNotebooks.map((nb) => {
                  const stats = notebookStats.get(nb.id) ?? {
                    total: 0,
                    pinned: 0,
                    lastUpdatedAt: null,
                  };
                  const menuNode = (
                    <div
                      ref={
                        openMenuKey === `nb:${nb.id}` ? actionMenuRef : undefined
                      }
                      className="relative"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleAnchoredMenu(
                            `nb:${nb.id}`,
                            e.currentTarget,
                            185
                          );
                        }}
                        aria-label={`More actions for ${nb.name}`}
                        aria-expanded={openMenuKey === `nb:${nb.id}`}
                        title="Notebook actions"
                        className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-[var(--jl-surface-card)] border border-[var(--jl-outline-variant)] text-[var(--jl-on-surface)] hover:text-[var(--jl-primary)] shadow-xs flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {openMenu?.key === `nb:${nb.id}` && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            left: `${openMenu.left}px`,
                            ...(typeof openMenu.top === 'number'
                              ? { top: `${openMenu.top}px` }
                              : { bottom: `${openMenu.bottom}px` }),
                          }}
                          className="fixed w-[184px] p-1.5 rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] shadow-xl z-[80]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setCoverPickerNbId(nb.id);
                              setOpenMenu(null);
                            }}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                          >
                            <Palette className="w-3.5 h-3.5 text-[var(--jl-muted)] shrink-0" />
                            <span>Change cover</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingNbId(nb.id);
                              setEditNbName(nb.name);
                              setEditNbDesc(nb.description || '');
                              setOpenMenu(null);
                            }}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                          >
                            <Pencil className="w-3.5 h-3.5 text-[var(--jl-muted)] shrink-0" />
                            <span>Rename &amp; edit</span>
                          </button>

                          {!nb.isDefault && (
                            <>
                              <div className="my-1 border-t border-[var(--jl-outline-variant)]" />
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenu(null);
                                  setPendingConfirm({
                                    kind: 'delete-notebook',
                                    notebook: nb,
                                    noteCount: stats.total,
                                  });
                                }}
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--jl-danger)] hover:bg-[var(--jl-surface-container)] flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-danger)]"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Move to Bin</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );

                  return (
                    <div
                      key={nb.id}
                      className="group rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] jl-stitch-box p-2 shadow-2xs transition flex flex-col gap-2"
                    >
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => onOpenNotebook(nb.id)}
                          aria-label={`Open notebook ${nb.name}`}
                          className="block w-full text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] transition-transform duration-150 group-hover:-translate-y-0.5"
                        >
                          <NotebookCoverArt
                            notebook={nb}
                            size="card"
                            className="shadow-xs jl-stitch-thumb"
                          />
                        </button>

                        <div className="absolute top-1 right-1 flex items-center">
                          {menuNode}
                        </div>
                      </div>

                      <div className="px-0.5 space-y-0.5 min-w-0">
                        <div className="flex items-center justify-between gap-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenNotebook(nb.id)}
                            className="min-h-[44px] text-left text-[12.5px] font-bold text-[var(--jl-heading)] hover:text-[var(--jl-primary)] truncate transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] rounded-md"
                          >
                            {nb.name}
                          </button>
                          {nb.isDefault && (
                            <span className="text-[10px] font-semibold text-[var(--jl-primary)] shrink-0">
                              Default
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-[var(--jl-muted)] tabular-nums truncate">
                          <span>
                            {stats.total}{' '}
                            {stats.total === 1 ? 'note' : 'notes'}
                          </span>
                          {stats.pinned > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{stats.pinned} pinned</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredNotebooks.map((nb) => {
                  const stats = notebookStats.get(nb.id) ?? {
                    total: 0,
                    pinned: 0,
                    lastUpdatedAt: null,
                  };
                  const updatedLabel = formatDayMonthShort(
                    stats.lastUpdatedAt ?? nb.updatedAt
                  );

                  return (
                    <div
                      key={nb.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Open notebook ${nb.name}`}
                      onClick={() => onOpenNotebook(nb.id)}
                      onKeyDown={(e) => {
                        if (
                          (e.key === 'Enter' || e.key === ' ') &&
                          !(e.target as HTMLElement | null)?.closest('button')
                        ) {
                          e.preventDefault();
                          onOpenNotebook(nb.id);
                        }
                      }}
                      className="group rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] jl-stitch-box px-3 py-2.5 shadow-2xs flex items-center justify-between gap-3 cursor-pointer hover:border-[var(--jl-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {/* Stitched Cover Thumbnail with Note-Count Badge */}
                        <div className="relative shrink-0 jl-stitch-thumb rounded-xl">
                          <NotebookCoverArt
                            notebook={nb}
                            size="sm"
                            className="shadow-xs"
                          />
                          <span
                            aria-label={`${stats.total} notes`}
                            className="absolute -bottom-1 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--jl-primary)] text-[var(--jl-on-primary)] text-[10px] font-extrabold tabular-nums inline-flex items-center justify-center shadow-xs"
                          >
                            {stats.total}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-sm font-bold text-[var(--jl-heading)] truncate">
                              {nb.name}
                            </span>
                            {nb.isDefault && (
                              <span className="text-[10.5px] font-semibold text-[var(--jl-primary)] shrink-0">
                                Default
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--jl-muted)] tabular-nums truncate">
                            Updated {updatedLabel} · {stats.pinned} pinned
                          </p>
                        </div>
                      </div>

                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1.5 shrink-0"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenNotebook(nb.id)}
                          aria-label={`Open notebook ${nb.name}`}
                          title={`Open ${nb.name}`}
                          className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full jl-tonal-chip flex items-center justify-center transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                        >
                          <ArrowUpRight className="w-4 h-4" />
                        </button>

                        <div
                          ref={
                            openMenuKey === `nb:${nb.id}`
                              ? actionMenuRef
                              : undefined
                          }
                          className="relative"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleAnchoredMenu(
                                `nb:${nb.id}`,
                                e.currentTarget,
                                185
                              );
                            }}
                            aria-label={`More actions for ${nb.name}`}
                            aria-expanded={openMenuKey === `nb:${nb.id}`}
                            title="Notebook actions"
                            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-[var(--jl-on-surface)] hover:text-[var(--jl-primary)] flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {openMenu?.key === `nb:${nb.id}` && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                left: `${openMenu.left}px`,
                                ...(typeof openMenu.top === 'number'
                                  ? { top: `${openMenu.top}px` }
                                  : { bottom: `${openMenu.bottom}px` }),
                              }}
                              className="fixed w-[184px] p-1.5 rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] shadow-xl z-[80]"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setCoverPickerNbId(nb.id);
                                  setOpenMenu(null);
                                }}
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                              >
                                <Palette className="w-3.5 h-3.5 text-[var(--jl-muted)] shrink-0" />
                                <span>Change cover</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setEditingNbId(nb.id);
                                  setEditNbName(nb.name);
                                  setEditNbDesc(nb.description || '');
                                  setOpenMenu(null);
                                }}
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[var(--jl-muted)] shrink-0" />
                                <span>Rename &amp; edit</span>
                              </button>

                              {!nb.isDefault && (
                                <>
                                  <div className="my-1 border-t border-[var(--jl-outline-variant)]" />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenu(null);
                                      setPendingConfirm({
                                        kind: 'delete-notebook',
                                        notebook: nb,
                                        noteCount: stats.total,
                                      });
                                    }}
                                    className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--jl-danger)] hover:bg-[var(--jl-surface-container)] flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-danger)]"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>Move to Bin</span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Cover Customizer Modal — leaves the shelf intact */}
            {coverPickerNbId &&
              (() => {
                const targetNb = activeNotebooks.find(
                  (n) => n.id === coverPickerNbId
                );
                if (!targetNb) return null;
                return (
                  <NotebookCoverPickerModal
                    notebook={targetNb}
                    onSave={(coverId) => {
                      onUpdateNotebook(targetNb.id, { coverId });
                      setCoverPickerNbId(null);
                    }}
                    onCancel={() => setCoverPickerNbId(null)}
                  />
                );
              })()}

            {/* Rename & Edit Notebook Modal */}
            {editingNbId &&
              (() => {
                const targetNb = activeNotebooks.find(
                  (n) => n.id === editingNbId
                );
                if (!targetNb) return null;
                return (
                  <div
                    className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
                    onClick={() => setEditingNbId(null)}
                  >
                    <form
                      onClick={(e) => e.stopPropagation()}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = editNbName.trim();
                        if (!trimmed) return;
                        onUpdateNotebook(targetNb.id, {
                          name: trimmed,
                          description: editNbDesc.trim(),
                        });
                        setEditingNbId(null);
                      }}
                      className="w-full max-w-md rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] p-5 shadow-2xl space-y-4 m3-page-enter"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <NotebookCoverArt
                            notebook={targetNb}
                            size="sm"
                            className="shadow-xs"
                          />
                          <h3 className="text-sm font-bold text-[var(--jl-heading)] truncate">
                            Edit Notebook
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingNbId(null)}
                          aria-label="Close edit notebook modal"
                          className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl hover:bg-[var(--jl-surface-container)] text-[var(--jl-muted)] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="space-y-2.5">
                        <input
                          type="text"
                          autoFocus
                          value={editNbName}
                          onChange={(e) => setEditNbName(e.target.value)}
                          placeholder="Notebook name"
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-xs font-semibold text-[var(--jl-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--jl-primary)]"
                        />
                        <input
                          type="text"
                          value={editNbDesc}
                          onChange={(e) => setEditNbDesc(e.target.value)}
                          placeholder="Description (optional)"
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-xs text-[var(--jl-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--jl-primary)]"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingNbId(null)}
                          className="min-h-[44px] px-3.5 rounded-xl border border-[var(--jl-outline-variant)] text-xs font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={!editNbName.trim()}
                          className="min-h-[44px] px-4 rounded-xl jl-primary-btn disabled:opacity-45 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                        >
                          Save Changes
                        </button>
                      </div>
                    </form>
                  </div>
                );
              })()}

            {filteredNotebooks.length === 0 && (
              <div className="rounded-2xl border border-dashed border-[var(--jl-outline)] p-8 text-center space-y-2 bg-[var(--jl-surface-card)] jl-stitch-box">
                <p className="text-sm font-semibold text-[var(--jl-on-surface)]">
                  {query
                    ? `No notebooks match "${query}"`
                    : 'No notebooks yet'}
                </p>
                <button
                  type="button"
                  onClick={() => setCreatingNotebook(true)}
                  className="min-h-[44px] px-3 text-xs font-bold text-[var(--jl-primary)] hover:underline"
                >
                  + Create your first notebook
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAGS MANAGER TAB */}
        {initialTab === 'tags' && (
          <div className="space-y-3">
            {/* Tag Filter & Maintenance Toolbar: Unused tags filter, Bulk Delete Unused, Merge Case Duplicates */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={showUnusedOnly}
                  onClick={() => setShowUnusedOnly((v) => !v)}
                  className={`min-h-[44px] px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] ${
                    showUnusedOnly
                      ? 'jl-primary-btn border-transparent'
                      : 'border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]'
                  }`}
                >
                  <span>Unused tags</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--jl-surface-container)] text-[var(--jl-on-surface)] text-[10.5px] font-bold tabular-nums">
                    {unusedTags.length}
                  </span>
                </button>

                {unusedTags.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingConfirm({
                        kind: 'delete-unused-tags',
                        tagsToDelete: unusedTags,
                      })
                    }
                    className="min-h-[44px] px-3.5 rounded-full border border-[var(--jl-danger)]/40 bg-[var(--jl-surface-card)] text-[var(--jl-danger)] hover:bg-[var(--jl-surface-container)] text-xs font-semibold inline-flex items-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-danger)]"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Delete unused ({unusedTags.length})</span>
                  </button>
                )}
              </div>

              {duplicateTagGroups.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingConfirm({
                      kind: 'merge-duplicate-tags',
                      groups: duplicateTagGroups,
                    })
                  }
                  className="min-h-[44px] px-3.5 rounded-full border border-[var(--jl-warning)]/50 bg-[var(--jl-surface-card)] text-[var(--jl-heading)] hover:bg-[var(--jl-surface-container)] text-xs font-bold inline-flex items-center gap-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                >
                  <GitMerge className="w-3.5 h-3.5 shrink-0 text-[var(--jl-warning)]" />
                  <span>
                    Merge duplicates ({duplicateTagGroups.length})
                  </span>
                </button>
              )}
            </div>

            {creatingTag && (
              <form
                onSubmit={handleSubmitNewTag}
                className="rounded-2xl border border-[var(--jl-primary)]/50 bg-[var(--jl-surface-card)] jl-stitch-box p-4 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TagIconBadge
                      iconId={newTagIconId}
                      colorId={newTagColor}
                      size="md"
                    />
                    <h3 className="text-sm font-bold text-[var(--jl-heading)]">
                      Create New Tag
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Close create tag form"
                    onClick={() => {
                      setCreatingTag(false);
                      setTagCreateError(null);
                    }}
                    className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl hover:bg-[var(--jl-surface-container)] text-[var(--jl-muted)] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={newTagName}
                    onChange={(e) => {
                      setNewTagName(e.target.value);
                      if (tagCreateError) setTagCreateError(null);
                    }}
                    placeholder="Tag name (e.g. finance, travel, priority)"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-xs font-medium text-[var(--jl-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--jl-primary)]"
                  />
                  {tagCreateError && (
                    <p
                      role="alert"
                      className="text-xs font-semibold text-[var(--jl-danger)] px-1"
                    >
                      {tagCreateError}
                    </p>
                  )}
                </div>

                {/* Tag Color & Icon Selectors */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {TAG_COLOR_PRESETS.map((c) => {
                      const active = newTagColor === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-label={`Tag color ${c.label}`}
                          title={c.label}
                          onClick={() => setNewTagColor(c.id)}
                          className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]`}
                        >
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center ${
                              active
                                ? 'ring-2 ring-offset-2 ring-[var(--jl-heading)] scale-110'
                                : ''
                            }`}
                            style={{ backgroundColor: c.hex }}
                          >
                            {active && (
                              <Check className="w-3 h-3 text-white stroke-[3]" />
                            )}
                          </span>
                        </button>
                      );
                    })}
                    <CustomColorCodeButton
                      size="sm"
                      shape="circle"
                      value={getTagColorPreset(newTagColor).hex}
                      label="Custom tag color code"
                      onChange={(hex) => setNewTagColor(hex)}
                    />
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    {TAG_ICON_CATALOG.map((spec) => {
                      const Icon = spec.icon;
                      const active = newTagIconId === spec.id;
                      const preset = getTagColorPreset(newTagColor);
                      return (
                        <button
                          key={spec.id}
                          type="button"
                          aria-label={`Tag icon ${spec.label}`}
                          title={spec.label}
                          onClick={() => setNewTagIconId(spec.id)}
                          className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] ${
                            active
                              ? 'scale-105'
                              : 'hover:bg-[var(--jl-surface-container)] hover:scale-105'
                          }`}
                          style={{
                            backgroundColor: active ? `${preset.hex}1c` : undefined,
                            color: preset.hex,
                          }}
                        >
                          <Icon className="w-4 h-4 stroke-[2.1]" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingTag(false);
                      setTagCreateError(null);
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl border border-[var(--jl-outline-variant)] text-xs font-semibold text-[var(--jl-on-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!normalizeTagName(newTagName)}
                    className="min-h-[44px] px-4 rounded-xl jl-primary-btn disabled:opacity-45 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                  >
                    Create Tag
                  </button>
                </div>
              </form>
            )}

            {/* Pill Chips Strip with Counts */}
            {filteredTags.length > 0 && (
              <div
                aria-label="Tag quick pills"
                className="flex flex-wrap items-center gap-2"
              >
                {filteredTags.map((tag) => {
                  const count = getTagCountCaseInsensitive(tagCounts, tag.name);
                  const colorSpec = resolveTagColorPreset(tag);
                  return (
                    <button
                      key={`pill-${tag.id}`}
                      type="button"
                      onClick={() => onOpenTag(tag.name)}
                      aria-label={`Filter by tag ${tag.name} (${count} ${count === 1 ? 'note' : 'notes'})`}
                      className="min-h-[44px] px-3.5 py-1.5 rounded-full border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] jl-stitch-chip inline-flex items-center gap-2 hover:border-[var(--jl-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                    >
                      <TagIconBadge
                        iconId={tag.iconId}
                        colorId={tag.color}
                        name={tag.name}
                        size="xs"
                      />
                      <span
                        className="text-xs font-bold"
                        style={{ color: colorSpec.hex }}
                      >
                        #{tag.name}
                      </span>
                      <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-[var(--jl-surface-container)] text-[11px] font-bold text-[var(--jl-on-surface)] tabular-nums inline-flex items-center justify-center">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredTags.map((tag) => {
                const count = getTagCountCaseInsensitive(tagCounts, tag.name);
                const lastNoteUseMs = recentUseMap[normalizeTagKey(tag.name)] ?? 0;
                const lastDisplayIso =
                  lastNoteUseMs > 0
                    ? new Date(lastNoteUseMs).toISOString()
                    : tag.updatedAt;
                const isEditing = editingTagId === tag.id;
                const isStyling = stylePickerTagId === tag.id;
                const isMerging = mergeTagId === tag.id;
                const mergeCandidates = activeTags.filter(
                  (t) => t.id !== tag.id
                );
                const colorSpec = resolveTagColorPreset(tag);

                return (
                  <div
                    key={tag.id}
                    className={`rounded-2xl border bg-[var(--jl-surface-card)] jl-stitch-box p-3.5 shadow-2xs transition space-y-2.5 ${
                      isStyling || isMerging || isEditing
                        ? 'border-[var(--jl-primary)]'
                        : 'border-[var(--jl-outline-variant)] hover:border-[var(--jl-outline)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() =>
                            setStylePickerTagId((cur) =>
                              cur === tag.id ? null : tag.id
                            )
                          }
                          aria-label={`Customize color and icon for ${tag.name}`}
                          title="Customize tag color & icon"
                          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                        >
                          <TagIconBadge
                            iconId={tag.iconId}
                            colorId={tag.color}
                            name={tag.name}
                            size="md"
                          />
                        </button>

                        {isEditing ? (
                          <div className="flex-1 min-w-0 space-y-1">
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const cleaned = normalizeTagName(editTagName);
                                if (!cleaned) return;
                                const clash = findDuplicateTagByCase(
                                  activeTags,
                                  cleaned,
                                  tag.id
                                );
                                if (clash) {
                                  setTagRenameError(
                                    `Tag "${clash.name}" already exists. Use Merge instead.`
                                  );
                                  return;
                                }
                                setTagRenameError(null);
                                onUpdateTag(tag.id, { name: cleaned });
                                setEditingTagId(null);
                              }}
                              className="flex items-center gap-1.5 flex-1 min-w-0"
                            >
                              <input
                                type="text"
                                autoFocus
                                aria-label="Edit tag name"
                                value={editTagName}
                                onChange={(e) => {
                                  setEditTagName(e.target.value);
                                  if (tagRenameError) setTagRenameError(null);
                                }}
                                className="flex-1 min-w-0 min-h-[44px] px-2.5 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-xs font-semibold text-[var(--jl-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--jl-primary)]"
                              />
                              <button
                                type="submit"
                                className="min-h-[44px] px-3 rounded-xl jl-primary-btn text-xs font-bold shrink-0"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                aria-label="Cancel tag rename"
                                onClick={() => {
                                  setEditingTagId(null);
                                  setTagRenameError(null);
                                }}
                                className="min-w-[44px] min-h-[44px] px-2 rounded-xl border border-[var(--jl-outline-variant)] text-xs text-[var(--jl-muted)] flex items-center justify-center shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </form>
                            {tagRenameError && (
                              <p
                                role="alert"
                                className="text-[11px] font-semibold text-[var(--jl-danger)]"
                              >
                                {tagRenameError}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenTag(tag.name)}
                                className="min-h-[44px] inline-flex items-center gap-1 min-w-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] rounded-lg"
                              >
                                <span
                                  className="text-sm font-bold truncate group-hover:underline"
                                  style={{ color: colorSpec.hex }}
                                >
                                  {tag.name}
                                </span>
                                <ArrowUpRight className="w-3.5 h-3.5 text-[var(--jl-muted)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                              </button>
                              {tag.pinned && (
                                <span className="px-1.5 py-0.5 rounded-md bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)] text-[10px] font-bold shrink-0">
                                  Pinned
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--jl-muted)] tabular-nums">
                              <span className="font-semibold text-[var(--jl-on-surface)]">
                                {count} {count === 1 ? 'note' : 'notes'}
                              </span>
                              {' · '}
                              Updated {formatDayMonthShort(lastDisplayIso)}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Tag Row Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenTag(tag.name)}
                          className="min-h-[44px] px-3 rounded-xl bg-[var(--jl-surface-container)] hover:bg-[var(--jl-surface-container-high)] text-[var(--jl-on-surface)] text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                        >
                          Notes
                        </button>

                        <div
                          ref={
                            openMenuKey === `tag:${tag.id}`
                              ? actionMenuRef
                              : undefined
                          }
                          className="relative"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleAnchoredMenu(
                                `tag:${tag.id}`,
                                e.currentTarget,
                                235
                              );
                            }}
                            aria-label={`More actions for ${tag.name}`}
                            aria-expanded={openMenuKey === `tag:${tag.id}`}
                            title="Tag actions"
                            className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] ${
                              openMenuKey === `tag:${tag.id}`
                                ? 'jl-tonal-chip'
                                : 'text-[var(--jl-muted)] hover:bg-[var(--jl-surface-container)] hover:text-[var(--jl-on-surface)]'
                            }`}
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {openMenu?.key === `tag:${tag.id}` && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                left: `${openMenu.left}px`,
                                ...(typeof openMenu.top === 'number'
                                  ? { top: `${openMenu.top}px` }
                                  : { bottom: `${openMenu.bottom}px` }),
                              }}
                              className="fixed w-[184px] p-1.5 rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] shadow-xl z-[80]"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateTag(tag.id, { pinned: !tag.pinned });
                                  setOpenMenu(null);
                                }}
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                              >
                                <Pin
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    tag.pinned
                                      ? 'text-[var(--jl-warning)]'
                                      : 'text-[var(--jl-muted)]'
                                  }`}
                                />
                                <span>
                                  {tag.pinned ? 'Unpin tag' : 'Pin to top'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setStylePickerTagId((cur) =>
                                    cur === tag.id ? null : tag.id
                                  );
                                  setOpenMenu(null);
                                }}
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                              >
                                <Palette className="w-3.5 h-3.5 text-[var(--jl-muted)] shrink-0" />
                                <span>Color &amp; icon</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setEditingTagId(tag.id);
                                  setEditTagName(tag.name);
                                  setTagRenameError(null);
                                  setOpenMenu(null);
                                }}
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[var(--jl-muted)] shrink-0" />
                                <span>Rename tag</span>
                              </button>

                              {mergeCandidates.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMergeTagId((cur) =>
                                      cur === tag.id ? null : tag.id
                                    );
                                    setMergeTargetName(
                                      mergeCandidates[0]?.name ?? ''
                                    );
                                    setOpenMenu(null);
                                  }}
                                  className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-medium text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                                >
                                  <GitMerge className="w-3.5 h-3.5 text-[var(--jl-muted)] shrink-0" />
                                  <span>Merge into...</span>
                                </button>
                              )}

                              <div className="my-1 border-t border-[var(--jl-outline-variant)]" />

                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenu(null);
                                  setPendingConfirm({
                                    kind: 'delete-tag',
                                    tag,
                                    noteCount: count,
                                  });
                                }}
                                className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold text-[var(--jl-danger)] hover:bg-[var(--jl-surface-container)] flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-danger)]"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Delete tag</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Inline Color & Icon Customizer for Tag */}
                    {isStyling && (
                      <div className="p-2.5 rounded-xl bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--jl-muted)]">
                            Tag Color &amp; Icon
                          </span>
                          <button
                            type="button"
                            aria-label="Close color picker"
                            onClick={() => setStylePickerTagId(null)}
                            className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-lg flex items-center justify-center text-[var(--jl-muted)] hover:text-[var(--jl-on-surface)]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1 flex-wrap">
                          {TAG_COLOR_PRESETS.map((c) => {
                            const active = colorSpec.id === c.id;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                aria-label={`Color ${c.label}`}
                                title={c.label}
                                onClick={() =>
                                  onUpdateTag(tag.id, { color: c.id })
                                }
                                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
                              >
                                <span
                                  className={`w-6 h-6 rounded-full flex items-center justify-center ${
                                    active
                                      ? 'ring-2 ring-offset-1 ring-[var(--jl-heading)] scale-110'
                                      : ''
                                  }`}
                                  style={{ backgroundColor: c.hex }}
                                >
                                  {active && (
                                    <Check className="w-3 h-3 text-white stroke-[3]" />
                                  )}
                                </span>
                              </button>
                            );
                          })}
                          <CustomColorCodeButton
                            size="sm"
                            shape="circle"
                            value={colorSpec.hex}
                            label="Custom tag color code"
                            onChange={(hex) => onUpdateTag(tag.id, { color: hex })}
                          />
                        </div>
                        <div className="flex items-center gap-1 flex-wrap">
                          {TAG_ICON_CATALOG.map((spec) => {
                            const Icon = spec.icon;
                            const active = (tag.iconId || 'hash') === spec.id;
                            return (
                              <button
                                key={spec.id}
                                type="button"
                                aria-label={`Icon ${spec.label}`}
                                title={spec.label}
                                onClick={() =>
                                  onUpdateTag(tag.id, { iconId: spec.id })
                                }
                                className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded-lg flex items-center justify-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)] ${
                                  active
                                    ? 'scale-105'
                                    : 'hover:bg-[var(--jl-surface-container-high)]'
                                }`}
                                style={{
                                  backgroundColor: active
                                    ? `${colorSpec.hex}1c`
                                    : undefined,
                                  color: colorSpec.hex,
                                }}
                              >
                                <Icon className="w-4 h-4 stroke-[2.1]" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Inline Merge Panel */}
                    {isMerging && mergeCandidates.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-[var(--jl-surface-container)] border border-[var(--jl-outline-variant)] flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold text-[var(--jl-on-surface)]">
                          Merge &ldquo;{tag.name}&rdquo; into:
                        </span>
                        <select
                          aria-label={`Target tag to merge ${tag.name} into`}
                          value={mergeTargetName}
                          onChange={(e) => setMergeTargetName(e.target.value)}
                          className="min-h-[44px] px-2.5 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-xs text-[var(--jl-on-surface)]"
                        >
                          {mergeCandidates.map((cand) => (
                            <option key={cand.id} value={cand.name}>
                              {cand.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            if (mergeTargetName) {
                              setPendingConfirm({
                                kind: 'merge-tag',
                                sourceTag: tag,
                                targetTagName: mergeTargetName,
                                noteCount: count,
                              });
                            }
                          }}
                          className="min-h-[44px] px-3 rounded-xl jl-primary-btn text-xs font-bold"
                        >
                          Merge
                        </button>
                        <button
                          type="button"
                          onClick={() => setMergeTagId(null)}
                          className="min-h-[44px] px-3 rounded-xl text-xs text-[var(--jl-muted)] hover:bg-[var(--jl-surface-container-high)]"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {filteredTags.length === 0 && (
              <div className="rounded-2xl border border-dashed border-[var(--jl-outline)] p-8 text-center space-y-2 bg-[var(--jl-surface-card)] jl-stitch-box">
                <p className="text-sm font-semibold text-[var(--jl-on-surface)]">
                  {query
                    ? `No tags match "${query}"`
                    : showUnusedOnly
                      ? 'No unused tags'
                      : 'No tags yet'}
                </p>
                {!showUnusedOnly && (
                  <button
                    type="button"
                    onClick={() => setCreatingTag(true)}
                    className="min-h-[44px] px-3 text-xs font-bold text-[var(--jl-primary)] hover:underline"
                  >
                    + Create your first tag
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Confirmation Modal for Delete / Merge Actions */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setPendingConfirm(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  pendingConfirm.kind === 'merge-tag' ||
                  pendingConfirm.kind === 'merge-duplicate-tags'
                    ? 'bg-[var(--jl-primary-container)] text-[var(--jl-on-primary-container)]'
                    : 'bg-rose-50 dark:bg-rose-950/60 text-[var(--jl-danger)]'
                }`}
              >
                {pendingConfirm.kind === 'merge-tag' ||
                pendingConfirm.kind === 'merge-duplicate-tags' ? (
                  <GitMerge className="w-4.5 h-4.5" />
                ) : (
                  <AlertTriangle className="w-4.5 h-4.5" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="text-sm font-bold text-[var(--jl-heading)]">
                  {pendingConfirm.kind === 'delete-tag' &&
                    `Delete "${pendingConfirm.tag.name}"?`}
                  {pendingConfirm.kind === 'merge-tag' &&
                    `Merge "${pendingConfirm.sourceTag.name}" into "${pendingConfirm.targetTagName}"?`}
                  {pendingConfirm.kind === 'merge-duplicate-tags' &&
                    'Merge case-duplicate tags?'}
                  {pendingConfirm.kind === 'delete-unused-tags' &&
                    `Delete ${pendingConfirm.tagsToDelete.length} unused ${
                      pendingConfirm.tagsToDelete.length === 1 ? 'tag' : 'tags'
                    }?`}
                  {pendingConfirm.kind === 'delete-notebook' &&
                    `Move "${pendingConfirm.notebook.name}" to Bin?`}
                </h3>
                <p className="text-xs text-[var(--jl-muted)] leading-relaxed">
                  {pendingConfirm.kind === 'delete-tag' &&
                    `This will remove "${pendingConfirm.tag.name}" from ${pendingConfirm.noteCount} ${
                      pendingConfirm.noteCount === 1 ? 'note' : 'notes'
                    } and delete the tag.`}
                  {pendingConfirm.kind === 'merge-tag' &&
                    `All ${pendingConfirm.noteCount} ${
                      pendingConfirm.noteCount === 1 ? 'note' : 'notes'
                    } tagged "${pendingConfirm.sourceTag.name}" will be updated to "${pendingConfirm.targetTagName}", and "${pendingConfirm.sourceTag.name}" will be removed.`}
                  {pendingConfirm.kind === 'merge-duplicate-tags' &&
                    `This will merge ${pendingConfirm.groups
                      .map(
                        (g) =>
                          `${g.duplicates.map((d) => `"${d.name}"`).join(', ')} → "${g.canonical.name}"`
                      )
                      .join('; ')} across your notes.`}
                  {pendingConfirm.kind === 'delete-unused-tags' &&
                    `These tags have 0 active notes and will be moved to Trash: ${pendingConfirm.tagsToDelete
                      .slice(0, 6)
                      .map((t) => `#${t.name}`)
                      .join(', ')}${
                      pendingConfirm.tagsToDelete.length > 6
                        ? ` (+${pendingConfirm.tagsToDelete.length - 6} more)`
                        : ''
                    }.`}
                  {pendingConfirm.kind === 'delete-notebook' &&
                    `This notebook (${pendingConfirm.noteCount} ${
                      pendingConfirm.noteCount === 1 ? 'note' : 'notes'
                    }) will be moved to the Bin. Its notes will be moved to your default notebook.`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="min-h-[44px] px-3.5 rounded-xl border border-[var(--jl-outline-variant)] text-xs font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jl-primary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingConfirm.kind === 'delete-tag') {
                    onDeleteTag(pendingConfirm.tag.id);
                  } else if (pendingConfirm.kind === 'merge-tag') {
                    onMergeTags(
                      pendingConfirm.sourceTag.id,
                      pendingConfirm.targetTagName
                    );
                    setMergeTagId(null);
                  } else if (pendingConfirm.kind === 'merge-duplicate-tags') {
                    if (onMergeDuplicateTags) {
                      onMergeDuplicateTags();
                    } else {
                      for (const g of pendingConfirm.groups) {
                        for (const dup of g.duplicates) {
                          onMergeTags(dup.id, g.canonical.name);
                        }
                      }
                    }
                  } else if (pendingConfirm.kind === 'delete-unused-tags') {
                    const ids = pendingConfirm.tagsToDelete.map((t) => t.id);
                    if (onDeleteUnusedTags) {
                      onDeleteUnusedTags(ids);
                    } else {
                      for (const id of ids) onDeleteTag(id);
                    }
                  } else if (pendingConfirm.kind === 'delete-notebook') {
                    onSoftDeleteNotebook(pendingConfirm.notebook.id);
                  }
                  setPendingConfirm(null);
                }}
                className={`min-h-[44px] px-4 rounded-xl text-white text-xs font-bold shadow-2xs focus-visible:outline-none focus-visible:ring-2 ${
                  pendingConfirm.kind === 'merge-tag' ||
                  pendingConfirm.kind === 'merge-duplicate-tags'
                    ? 'jl-primary-btn'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {pendingConfirm.kind === 'delete-tag' && 'Delete Tag'}
                {pendingConfirm.kind === 'merge-tag' && 'Confirm Merge'}
                {pendingConfirm.kind === 'merge-duplicate-tags' &&
                  'Confirm Merge'}
                {pendingConfirm.kind === 'delete-unused-tags' &&
                  'Delete Unused'}
                {pendingConfirm.kind === 'delete-notebook' && 'Move to Bin'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
