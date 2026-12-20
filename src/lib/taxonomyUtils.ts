import type { NotebookItem, NoteItem, TagItem } from '../types/jivanlekh';

const DEFAULT_WORKSPACE_ID = 'ws_default';

/**
 * Formats a Date as YYYY-MM-DD in the user's local timezone.
 */
export function formatLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Converts an ISO timestamp or date string into a YYYY-MM-DD key in the user's
 * local timezone. Preserves date-only YYYY-MM-DD values (such as `note.dayDate`).
 */
export function toLocalIsoDateKey(
  value: string | Date | null | undefined
): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : formatLocalIsoDate(value);
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return formatLocalIsoDate(parsed);
}

/**
 * Formats a short readable date in the user's local locale (e.g. "12 Dec").
 */
export function formatShortLocalDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });
}

export function normalizeTagName(raw: string): string {
  return raw.trim().replace(/^#+/, '');
}

export function normalizeTagKey(raw: string): string {
  return normalizeTagName(raw).toLowerCase();
}

/**
 * Counts active (non-trashed) notes per lowercase tag key, deduplicating
 * case variants within the same note.
 */
export function computeCaseInsensitiveTagCounts(
  notes: NoteItem[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const note of notes) {
    if (note.deletedAt) continue;
    const seenInNote = new Set<string>();
    for (const rawTag of note.tags || []) {
      const key = normalizeTagKey(rawTag);
      if (!key || seenInNote.has(key)) continue;
      seenInNote.add(key);
      counts[key] = (counts[key] ?? 0) + 1;
    }
  }
  return counts;
}

/**
 * Looks up a tag's note count case-insensitively regardless of whether the map
 * was populated with lowercase keys or mixed-case keys.
 */
export function getTagCountCaseInsensitive(
  counts: Record<string, number> | Map<string, number>,
  tagName: string
): number {
  const key = normalizeTagKey(tagName);
  if (!key) return 0;
  if (counts instanceof Map) {
    if (counts.has(key)) return counts.get(key) ?? 0;
    let total = 0;
    for (const [k, v] of counts.entries()) {
      if (normalizeTagKey(k) === key) {
        total += v;
      }
    }
    return total;
  }
  if (Object.prototype.hasOwnProperty.call(counts, key)) {
    return counts[key] ?? 0;
  }
  let total = 0;
  for (const [k, v] of Object.entries(counts)) {
    if (normalizeTagKey(k) === key) {
      total += v;
    }
  }
  return total;
}

/**
 * Finds an existing active tag matching `candidateName` case-insensitively.
 */
export function findDuplicateTagByCase(
  tags: TagItem[],
  candidateName: string,
  excludeTagId?: string
): TagItem | undefined {
  const key = normalizeTagKey(candidateName);
  if (!key) return undefined;
  return tags.find(
    (t) =>
      !t.deletedAt &&
      t.id !== excludeTagId &&
      normalizeTagKey(t.name) === key
  );
}

/**
 * Computes the latest active-note `updatedAt` timestamp (ms) per lowercase tag key.
 */
export function computeTagRecentUseMap(
  notes: NoteItem[]
): Record<string, number> {
  const recentMap: Record<string, number> = {};
  for (const note of notes) {
    if (note.deletedAt) continue;
    const ts = Date.parse(note.updatedAt || note.createdAt || '') || 0;
    for (const rawTag of note.tags || []) {
      const key = normalizeTagKey(rawTag);
      if (!key) continue;
      if (ts > (recentMap[key] ?? 0)) {
        recentMap[key] = ts;
      }
    }
  }
  return recentMap;
}

export interface DuplicateTagGroup {
  key: string;
  canonical: TagItem;
  duplicates: TagItem[];
}

/**
 * Finds groups of active tags whose normalized lowercase names collide.
 */
export function findCaseDuplicateTagGroups(
  tags: TagItem[]
): DuplicateTagGroup[] {
  const byKey = new Map<string, TagItem[]>();
  for (const t of tags) {
    if (t.deletedAt) continue;
    const key = normalizeTagKey(t.name);
    if (!key) continue;
    const arr = byKey.get(key) ?? [];
    arr.push(t);
    byKey.set(key, arr);
  }

  const groups: DuplicateTagGroup[] = [];
  for (const [key, list] of byKey.entries()) {
    if (list.length <= 1) continue;
    const sorted = [...list].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      return (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0);
    });
    groups.push({
      key,
      canonical: sorted[0],
      duplicates: sorted.slice(1),
    });
  }
  return groups;
}

/**
 * Merges every case-insensitive duplicate tag group into its canonical tag,
 * updating note tags (deduped case-insensitively) and soft-deleting duplicate tag entries.
 */
export function mergeDuplicateTagsInState(
  tags: TagItem[],
  notes: NoteItem[],
  nowIso: string = new Date().toISOString()
): {
  tags: TagItem[];
  notes: NoteItem[];
  mergedCount: number;
  renamedKeys: Map<string, string>;
} {
  const groups = findCaseDuplicateTagGroups(tags);
  if (groups.length === 0) {
    return { tags, notes, mergedCount: 0, renamedKeys: new Map() };
  }

  const canonicalByKey = new Map<string, TagItem>();
  const duplicateIds = new Set<string>();
  const renamedKeys = new Map<string, string>();
  let mergedCount = 0;

  for (const g of groups) {
    canonicalByKey.set(g.key, g.canonical);
    renamedKeys.set(g.key, g.canonical.name);
    for (const dup of g.duplicates) {
      duplicateIds.add(dup.id);
      mergedCount += 1;
    }
  }

  const nextTags = tags.map((t) => {
    if (duplicateIds.has(t.id)) {
      return { ...t, deletedAt: nowIso, updatedAt: nowIso };
    }
    const group = groups.find((g) => g.canonical.id === t.id);
    if (group) {
      return { ...t, updatedAt: nowIso };
    }
    return t;
  });

  const nextNotes = notes.map((note) => {
    let changed = false;
    const seen = new Set<string>();
    const dedupedTags: string[] = [];

    for (const raw of note.tags || []) {
      const key = normalizeTagKey(raw);
      if (!key) continue;
      const canonical = canonicalByKey.get(key);
      const nextVal = canonical ? canonical.name : raw;
      if (nextVal !== raw) changed = true;
      if (seen.has(key)) {
        changed = true;
        continue;
      }
      seen.add(key);
      dedupedTags.push(nextVal);
    }

    if (!changed) return note;
    return { ...note, tags: dedupedTags, updatedAt: nowIso };
  });

  return { tags: nextTags, notes: nextNotes, mergedCount, renamedKeys };
}

/**
 * Soft-deletes unused active tags (count === 0), optionally scoped to specific tag IDs.
 */
export function softDeleteUnusedTagsInState(
  tags: TagItem[],
  notes: NoteItem[],
  targetIds?: string[],
  nowIso: string = new Date().toISOString()
): { tags: TagItem[]; deletedIds: string[] } {
  const counts = computeCaseInsensitiveTagCounts(notes);
  const idFilter = targetIds ? new Set(targetIds) : null;
  const deletedIds: string[] = [];

  const nextTags = tags.map((t) => {
    if (t.deletedAt) return t;
    if (idFilter && !idFilter.has(t.id)) return t;
    if (getTagCountCaseInsensitive(counts, t.name) > 0) return t;
    deletedIds.push(t.id);
    return { ...t, deletedAt: nowIso, updatedAt: nowIso };
  });

  return { tags: nextTags, deletedIds };
}

export interface NotebookStatsEntry {
  total: number;
  pinned: number;
  lastUpdatedAt: string | null;
}

/**
 * Computes active-note counts, pinned counts, and latest update timestamp per notebook,
 * strictly excluding trashed notes (`deletedAt`).
 */
export function computeNotebookStats(
  notes: NoteItem[]
): Map<string, NotebookStatsEntry> {
  const map = new Map<string, NotebookStatsEntry>();
  const bump = (nbId: string, n: NoteItem) => {
    const cur = map.get(nbId) ?? { total: 0, pinned: 0, lastUpdatedAt: null };
    cur.total += 1;
    if (n.pinned) cur.pinned += 1;
    if (
      n.updatedAt &&
      (!cur.lastUpdatedAt ||
        Date.parse(n.updatedAt) > Date.parse(cur.lastUpdatedAt))
    ) {
      cur.lastUpdatedAt = n.updatedAt;
    }
    map.set(nbId, cur);
  };

  for (const n of notes) {
    if (n.deletedAt) continue;
    const seenNbIds = new Set<string>();
    if (n.notebookId) {
      seenNbIds.add(n.notebookId);
      bump(n.notebookId, n);
    }
    for (const clonedId of n.clonedNotebookIds || []) {
      if (clonedId && !seenNbIds.has(clonedId)) {
        seenNbIds.add(clonedId);
        bump(clonedId, n);
      }
    }
  }
  return map;
}

/**
 * Soft-deletes a non-default notebook and moves all notes assigned to it into the
 * workspace's default notebook (also pruning any `clonedNotebookIds` pointing to it).
 */
export function softDeleteNotebookInState(
  notebooks: NotebookItem[],
  notes: NoteItem[],
  id: string,
  nowIso: string = new Date().toISOString()
): {
  notebooks: NotebookItem[];
  notes: NoteItem[];
  fallbackDefaultId: string | null;
  deleted: boolean;
} {
  const targetNb = notebooks.find((nb) => nb.id === id);
  if (!targetNb || targetNb.isDefault || targetNb.deletedAt) {
    return { notebooks, notes, fallbackDefaultId: null, deleted: false };
  }

  const targetWsId = targetNb.workspaceId || DEFAULT_WORKSPACE_ID;
  const fallbackDefaultId =
    notebooks.find(
      (nb) =>
        !nb.deletedAt &&
        nb.id !== id &&
        (nb.workspaceId || DEFAULT_WORKSPACE_ID) === targetWsId &&
        nb.isDefault
    )?.id ??
    notebooks.find(
      (nb) =>
        !nb.deletedAt &&
        nb.id !== id &&
        (nb.workspaceId || DEFAULT_WORKSPACE_ID) === targetWsId
    )?.id ??
    null;

  const nextNotebooks = notebooks.map((nb) =>
    nb.id === id ? { ...nb, deletedAt: nowIso, updatedAt: nowIso } : nb
  );

  const nextNotes = notes.map((n) => {
    const isPrimaryMatch = n.notebookId === id;
    const hasClonedRef = Boolean(n.clonedNotebookIds?.includes(id));
    if (!isPrimaryMatch && !hasClonedRef) return n;

    const nextNotebookId = isPrimaryMatch ? fallbackDefaultId : n.notebookId;
    const nextCloned = n.clonedNotebookIds
      ? n.clonedNotebookIds.filter(
          (cid) => cid !== id && cid !== nextNotebookId
        )
      : n.clonedNotebookIds;

    return {
      ...n,
      notebookId: nextNotebookId,
      ...(nextCloned !== undefined ? { clonedNotebookIds: nextCloned } : {}),
      updatedAt: nowIso,
    };
  });

  return {
    notebooks: nextNotebooks,
    notes: nextNotes,
    fallbackDefaultId,
    deleted: true,
  };
}

/**
 * Separates pinned and regular notes and produces `[...pinned, ...regular]`
 * without assuming the input array is already partitioned.
 */
export function partitionPinnedAndRegularNotes(notes: NoteItem[]): {
  pinnedNotes: NoteItem[];
  regularNotes: NoteItem[];
  orderedNotes: NoteItem[];
  groupIndexMap: Map<string, number>;
} {
  const pinnedNotes: NoteItem[] = [];
  const regularNotes: NoteItem[] = [];
  const groupIndexMap = new Map<string, number>();

  for (const n of notes) {
    if (n.pinned) {
      groupIndexMap.set(n.id, pinnedNotes.length);
      pinnedNotes.push(n);
    } else {
      groupIndexMap.set(n.id, regularNotes.length);
      regularNotes.push(n);
    }
  }

  return {
    pinnedNotes,
    regularNotes,
    orderedNotes: [...pinnedNotes, ...regularNotes],
    groupIndexMap,
  };
}
