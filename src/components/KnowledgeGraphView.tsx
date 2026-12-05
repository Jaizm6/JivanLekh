import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Filter,
  Link2,
  Maximize2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { NotebookItem, NoteItem, TagItem } from '../types/jivanlekh';

interface Props {
  notes: NoteItem[];
  notebooks: NotebookItem[];
  tags?: TagItem[];
  selectedNoteId: string | null;
  onOpenNote: (noteId: string) => void;
  onLinkNotes?: (sourceNoteId: string, targetNoteId: string) => void;
  onBack?: () => void;
}

interface GraphNode {
  id: string;
  title: string;
  snippet: string;
  notebookId: string | null;
  notebookName: string;
  tags: string[];
  color: string;
  x: number;
  y: number;
  degree: number;
  isCloned: boolean;
}

type ConnectionKind = 'link' | 'shared_tag' | 'same_notebook';

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: ConnectionKind;
  reasonLabel: string;
  shortBadge: string;
}

const NODE_PALETTE: Record<string, string> = {
  red: '#e11d48',
  orange: '#ea580c',
  yellow: '#ca8a04',
  green: '#059669',
  blue: '#0284c7',
  purple: '#7c3aed',
  gray: '#475569',
};

const NOTEBOOK_FALLBACK_COLORS = [
  '#059669',
  '#0284c7',
  '#7c3aed',
  '#ea580c',
  '#e11d48',
  '#0d9488',
  '#4f46e5',
];

function stripMarkdownPreview(raw: string): string {
  return raw
    .replace(/:::sketch[\s\S]*?:::/g, '[Sketch]')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);
}

export function KnowledgeGraphView({
  notes,
  notebooks,
  tags = [],
  selectedNoteId,
  onOpenNote,
  onLinkNotes,
}: Props) {
  const [searchQuery, setSearchQuery] = useState('');
  const [notebookFilter, setNotebookFilter] = useState<string>('all');
  const [showLinkEdges, setShowLinkEdges] = useState(true);
  const [showTagEdges, setShowTagEdges] = useState(true);
  const [showNotebookEdges, setShowNotebookEdges] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(
    selectedNoteId
  );
  const [layoutSeed, setLayoutSeed] = useState(0);
  const [manualOffsets, setManualOffsets] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [linkTargetId, setLinkTargetId] = useState<string>('');

  const draggingNodeRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const panningRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const notebookMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const nb of notebooks) {
      if (!nb.deletedAt) m.set(nb.id, nb.name);
    }
    return m;
  }, [notebooks]);

  const tagMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of tags) {
      if (!t.deletedAt) m.set(t.id, t.name);
    }
    return m;
  }, [tags]);

  const notebookColorById = useMemo(() => {
    const m = new Map<string, string>();
    notebooks.forEach((nb, idx) => {
      m.set(
        nb.id,
        NOTEBOOK_FALLBACK_COLORS[idx % NOTEBOOK_FALLBACK_COLORS.length]
      );
    });
    return m;
  }, [notebooks]);

  const { nodes, edges } = useMemo(() => {
    const filtered = notes.filter((n) => {
      if (n.deletedAt) return false;
      if (notebookFilter !== 'all') {
        const inPrimary = n.notebookId === notebookFilter;
        const inClone = (n.clonedNotebookIds || []).includes(notebookFilter);
        if (!inPrimary && !inClone) return false;
      }
      return true;
    });

    const idSet = new Set(filtered.map((n) => n.id));
    const titleToId = new Map<string, string>();
    for (const n of filtered) {
      const cleanTitle = n.title.trim().toLowerCase();
      if (cleanTitle.length >= 3) {
        titleToId.set(cleanTitle, n.id);
      }
    }

    const rawEdges: GraphEdge[] = [];
    const pairKeySet = new Set<string>();
    const degreeMap = new Map<string, number>();

    const addEdge = (
      source: string,
      target: string,
      kind: ConnectionKind,
      reasonLabel: string,
      shortBadge: string
    ) => {
      if (source === target || !idSet.has(source) || !idSet.has(target)) return;
      const orderedPair =
        source < target ? `${source}::${target}` : `${target}::${source}`;
      // Keep the strongest connection between any pair of notes so lines never overlap
      if (pairKeySet.has(orderedPair)) return;
      pairKeySet.add(orderedPair);

      rawEdges.push({
        id: `${orderedPair}::${kind}`,
        source,
        target,
        kind,
        reasonLabel,
        shortBadge,
      });
      degreeMap.set(source, (degreeMap.get(source) ?? 0) + 1);
      degreeMap.set(target, (degreeMap.get(target) ?? 0) + 1);
    };

    // 1. Direct Note Links (note://id, [[Note Title]], ~relation attribute, or title mention)
    if (showLinkEdges) {
      for (const n of filtered) {
        const content = n.content || '';
        const contentLower = content.toLowerCase();

        // Explicit note:// links
        const linkRx = /note:\/\/([a-zA-Z0-9_-]+)/g;
        let m: RegExpExecArray | null;
        while ((m = linkRx.exec(content)) !== null) {
          addEdge(n.id, m[1], 'link', 'Linked directly in note', 'Linked');
        }

        // Wiki-style [[Note Title]] links
        const wikiRx = /\[\[([^\]]+)\]\]/g;
        let wm: RegExpExecArray | null;
        while ((wm = wikiRx.exec(content)) !== null) {
          const targetId = titleToId.get(wm[1].trim().toLowerCase());
          if (targetId) {
            addEdge(n.id, targetId, 'link', `Mentions "${wm[1].trim()}"`, 'Linked');
          }
        }

        // Typed relation attributes
        for (const attr of n.attributes || []) {
          if (attr.kind === 'relation' && attr.value.trim()) {
            const val = attr.value.trim();
            const targetId = idSet.has(val)
              ? val
              : titleToId.get(val.toLowerCase());
            if (targetId) {
              addEdge(
                n.id,
                targetId,
                'link',
                `Related (${attr.key || 'Link'})`,
                attr.key || 'Linked'
              );
            }
          }
        }

        // Natural title reference (if a note mentions another note's title of >= 5 chars)
        for (const [otherTitleLower, otherId] of titleToId.entries()) {
          if (
            otherId !== n.id &&
            otherTitleLower.length >= 5 &&
            contentLower.includes(otherTitleLower)
          ) {
            addEdge(n.id, otherId, 'link', 'Mentions note title', 'Mention');
          }
        }
      }
    }

    // 2. Shared #Tags
    if (showTagEdges) {
      const tagBuckets = new Map<string, string[]>();
      for (const n of filtered) {
        for (const rawTag of n.tags) {
          const tagName = (tagMap.get(rawTag) || rawTag).replace(/^#+/, '');
          if (!tagName) continue;
          const arr = tagBuckets.get(tagName) ?? [];
          arr.push(n.id);
          tagBuckets.set(tagName, arr);
        }
      }
      for (const [tagName, ids] of tagBuckets.entries()) {
        if (ids.length > 1 && ids.length <= 12) {
          for (let i = 0; i < ids.length; i++) {
            for (let j = i + 1; j < ids.length; j++) {
              addEdge(
                ids[i],
                ids[j],
                'shared_tag',
                `Both tagged #${tagName}`,
                `#${tagName}`
              );
            }
          }
        }
      }
    }

    // 3. Same Notebook grouping (connects notes in the same notebook into a clean chain/hub)
    if (showNotebookEdges) {
      const nbBuckets = new Map<string, NoteItem[]>();
      for (const n of filtered) {
        const nbId = n.notebookId || 'general';
        const list = nbBuckets.get(nbId) ?? [];
        list.push(n);
        nbBuckets.set(nbId, list);
      }
      for (const [nbId, list] of nbBuckets.entries()) {
        if (list.length > 1) {
          const nbName = notebookMap.get(nbId) || 'General';
          // Connect each note in the notebook to the first note (hub) and neighbor so it forms a clean cluster without spiderweb clutter
          for (let i = 1; i < list.length; i++) {
            addEdge(
              list[0].id,
              list[i].id,
              'same_notebook',
              `Both in "${nbName}" notebook`,
              nbName
            );
          }
        }
      }
    }

    // Compute clean, well-spaced layout across 960 x 540 canvas
    const cx = 480;
    const cy = 270;
    const N = filtered.length;

    // Sort by notebookId and degree so related notes start near each other
    const ordered = [...filtered].sort((a, b) => {
      const nbA = a.notebookId || '';
      const nbB = b.notebookId || '';
      if (nbA !== nbB) return nbA.localeCompare(nbB);
      return (degreeMap.get(b.id) ?? 0) - (degreeMap.get(a.id) ?? 0);
    });

    const pos = ordered.map((n, idx) => {
      if (N === 1) {
        return { id: n.id, x: cx, y: cy, vx: 0, vy: 0 };
      }
      const angle =
        (idx / N) * Math.PI * 2 - Math.PI / 2 + layoutSeed * 0.65;
      // Generous radius so 4-15 notes fill the canvas nicely
      const baseRadius = N <= 4 ? 155 : N <= 8 ? 195 : Math.min(235, 130 + Math.sqrt(N) * 28);
      const ringOffset = N > 5 && idx % 2 === 1 ? 0.78 : 1.05;
      return {
        id: n.id,
        x: cx + Math.cos(angle) * baseRadius * 1.25 * ringOffset,
        y: cy + Math.sin(angle) * baseRadius * 0.88 * ringOffset,
        vx: 0,
        vy: 0,
      };
    });

    const idxById = new Map<string, number>();
    pos.forEach((p, idx) => idxById.set(p.id, idx));

    const iterations = 75;
    for (let iter = 0; iter < iterations; iter++) {
      // Strong repulsion so node labels never collide
      for (let i = 0; i < pos.length; i++) {
        for (let j = i + 1; j < pos.length; j++) {
          const dx = pos[j].x - pos[i].x;
          const dy = pos[j].y - pos[i].y;
          const distSq = Math.max(400, dx * dx + dy * dy);
          const force = 19500 / distSq;
          const dist = Math.sqrt(distSq);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          pos[i].vx -= fx * 1.15;
          pos[i].vy -= fy * 0.95;
          pos[j].vx += fx * 1.15;
          pos[j].vy += fy * 0.95;
        }
      }

      // Spring attraction along active edges
      for (const e of rawEdges) {
        const si = idxById.get(e.source);
        const ti = idxById.get(e.target);
        if (si === undefined || ti === undefined) continue;
        const dx = pos[ti].x - pos[si].x;
        const dy = pos[ti].y - pos[si].y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const idealDist =
          e.kind === 'link'
            ? 175
            : e.kind === 'shared_tag'
              ? 195
              : 215;
        const strength = e.kind === 'same_notebook' ? 0.022 : 0.038;
        const force = (dist - idealDist) * strength;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        pos[si].vx += fx;
        pos[si].vy += fy;
        pos[ti].vx -= fx;
        pos[ti].vy -= fy;
      }

      // Gentle centering gravity
      for (const p of pos) {
        p.vx += (cx - p.x) * 0.009;
        p.vy += (cy - p.y) * 0.011;
        p.x = Math.max(105, Math.min(855, p.x + p.vx * 0.42));
        p.y = Math.max(70, Math.min(470, p.y + p.vy * 0.42));
        p.vx *= 0.55;
        p.vy *= 0.55;
      }
    }

    // Re-center bounding box around (cx, cy) so the graph is always balanced
    if (pos.length > 1) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of pos) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const shiftX = cx - (minX + maxX) / 2;
      const shiftY = cy - (minY + maxY) / 2;
      for (const p of pos) {
        p.x = Math.max(95, Math.min(865, p.x + shiftX));
        p.y = Math.max(65, Math.min(475, p.y + shiftY));
      }
    }

    const posById = new Map(pos.map((p) => [p.id, p]));

    const finalNodes: GraphNode[] = filtered.map((n) => {
      const p = posById.get(n.id) ?? { x: cx, y: cy };
      const offset = manualOffsets[n.id];
      const resolvedTags = (n.tags || [])
        .map((t) => (tagMap.get(t) || t).replace(/^#+/, ''))
        .filter(Boolean);
      const fallbackColor =
        (n.notebookId && notebookColorById.get(n.notebookId)) || '#059669';
      return {
        id: n.id,
        title: n.title.trim() || 'Untitled Note',
        snippet: stripMarkdownPreview(n.content || ''),
        notebookId: n.notebookId,
        notebookName:
          (n.notebookId && notebookMap.get(n.notebookId)) || 'General',
        tags: resolvedTags,
        color: (n.color && NODE_PALETTE[n.color]) || fallbackColor,
        x: offset ? offset.x : p.x,
        y: offset ? offset.y : p.y,
        degree: degreeMap.get(n.id) ?? 0,
        isCloned: Boolean(n.clonedNotebookIds && n.clonedNotebookIds.length > 0),
      };
    });

    return { nodes: finalNodes, edges: rawEdges };
  }, [
    notes,
    notebookFilter,
    showLinkEdges,
    showTagEdges,
    showNotebookEdges,
    layoutSeed,
    manualOffsets,
    notebookMap,
    tagMap,
    notebookColorById,
  ]);

  const nodeMap = useMemo(() => {
    const m = new Map<string, GraphNode>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  const activeInspectNode = useMemo(
    () =>
      (focusedNodeId && nodeMap.get(focusedNodeId)) ||
      (hoveredNodeId && nodeMap.get(hoveredNodeId)) ||
      nodes[0] ||
      null,
    [focusedNodeId, hoveredNodeId, nodeMap, nodes]
  );

  const activeConnections = useMemo(() => {
    if (!activeInspectNode) return [];
    return edges
      .filter(
        (e) =>
          e.source === activeInspectNode.id || e.target === activeInspectNode.id
      )
      .map((e) => {
        const otherId =
          e.source === activeInspectNode.id ? e.target : e.source;
        const other = nodeMap.get(otherId);
        return other ? { edge: e, other } : null;
      })
      .filter(
        (item): item is { edge: GraphEdge; other: GraphNode } => item !== null
      );
  }, [activeInspectNode, edges, nodeMap]);

  const neighborIdSet = useMemo(() => {
    const s = new Set<string>();
    if (!activeInspectNode) return s;
    s.add(activeInspectNode.id);
    for (const item of activeConnections) {
      s.add(item.other.id);
    }
    return s;
  }, [activeInspectNode, activeConnections]);

  const qLower = searchQuery.trim().toLowerCase();

  const connectCandidateNotes = useMemo(() => {
    if (!activeInspectNode) return [];
    const alreadyConnected = new Set(
      activeConnections
        .filter((c) => c.edge.kind === 'link')
        .map((c) => c.other.id)
    );
    return nodes.filter(
      (n) => n.id !== activeInspectNode.id && !alreadyConnected.has(n.id)
    );
  }, [activeInspectNode, activeConnections, nodes]);

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-slate-50 dark:bg-slate-950 overflow-hidden">
      {/* Single Clean Filter & Controls Bar (No duplicate Back button or title) */}
      <div className="px-3.5 py-2 bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Left: Search & Notebook Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find note in map…"
              className="h-8 w-44 sm:w-52 pl-8 pr-7 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none focus:border-emerald-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="w-4 h-4 rounded-full text-slate-400 hover:text-slate-600 absolute right-2 top-1/2 -translate-y-1/2 flex items-center justify-center"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="inline-flex items-center gap-1">
            <Filter className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
            <select
              value={notebookFilter}
              onChange={(e) => setNotebookFilter(e.target.value)}
              className="h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Notebooks ({notes.length})</option>
              {notebooks.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.name}
                </option>
              ))}
            </select>
          </div>

          {/* Layman-simple connection type toggles */}
          <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800/90 p-0.5 rounded-xl border border-slate-200/70 dark:border-slate-700/70">
            <button
              type="button"
              onClick={() => setShowLinkEdges((v) => !v)}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition ${
                showLinkEdges
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
              title="Show notes linked together"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>Linked Notes</span>
            </button>
            <button
              type="button"
              onClick={() => setShowTagEdges((v) => !v)}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition ${
                showTagEdges
                  ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
              title="Show notes that share the same #tag"
            >
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>Shared Tag</span>
            </button>
            <button
              type="button"
              onClick={() => setShowNotebookEdges((v) => !v)}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition ${
                showNotebookEdges
                  ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
              title="Group notes that belong to the same notebook"
            >
              <span className="w-2 h-2 rounded-full bg-indigo-500" />
              <span>Same Notebook</span>
            </button>
          </div>
        </div>

        {/* Right: Stats + Zoom & Reset */}
        <div className="flex items-center gap-2">
          <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
            <span>{nodes.length} notes</span>
            <span>·</span>
            <span>{edges.length} connections</span>
          </span>

          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.55, z - 0.15))}
              title="Zoom out"
              className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, z + 0.15))}
              title="Zoom in"
              className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              title="Center map"
              className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setManualOffsets({});
                setPan({ x: 0, y: 0 });
                setLayoutSeed((s) => s + 1);
              }}
              title="Rearrange notes"
              className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Interactive Map Canvas + Right Note Inspector (Side-by-side on md+) */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* Interactive SVG Canvas */}
        <div className="flex-1 relative min-h-[300px] bg-slate-50/90 dark:bg-slate-950 overflow-hidden">
          {/* Subtle dot-grid background for visual depth */}
          <div
            className="absolute inset-0 opacity-40 dark:opacity-20 pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(circle, #94a3b8 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          />

          <svg
            viewBox="0 0 960 540"
            className="relative z-10 w-full h-full cursor-grab active:cursor-grabbing select-none"
            onPointerDown={(e) => {
              if ((e.target as Element).closest('[data-graph-node="true"]')) {
                return;
              }
              panningRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: pan.x,
                origY: pan.y,
              };
            }}
            onPointerMove={(e) => {
              if (draggingNodeRef.current) {
                const d = draggingNodeRef.current;
                const dx = (e.clientX - d.startX) / zoom;
                const dy = (e.clientY - d.startY) / zoom;
                if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
                  d.moved = true;
                }
                setManualOffsets((prev) => ({
                  ...prev,
                  [d.id]: {
                    x: Math.max(50, Math.min(910, d.origX + dx)),
                    y: Math.max(40, Math.min(500, d.origY + dy)),
                  },
                }));
              } else if (panningRef.current) {
                const p = panningRef.current;
                setPan({
                  x: p.origX + (e.clientX - p.startX),
                  y: p.origY + (e.clientY - p.startY),
                });
              }
            }}
            onPointerUp={() => {
              draggingNodeRef.current = null;
              panningRef.current = null;
            }}
          >
            <g
              transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}
              style={{ transformOrigin: '480px 270px' }}
            >
              {/* Curved Connection Lines */}
              {edges.map((edge) => {
                const src = nodeMap.get(edge.source);
                const dst = nodeMap.get(edge.target);
                if (!src || !dst) return null;

                const isHighlighted =
                  activeInspectNode?.id === src.id ||
                  activeInspectNode?.id === dst.id;

                const strokeColor =
                  edge.kind === 'link'
                    ? '#059669'
                    : edge.kind === 'shared_tag'
                      ? '#d97706'
                      : '#6366f1';

                // Gentle quadratic curve so multiple connections look organic
                const midX = (src.x + dst.x) / 2;
                const midY = (src.y + dst.y) / 2;
                const dx = dst.x - src.x;
                const dy = dst.y - src.y;
                const norm = Math.max(1, Math.hypot(dx, dy));
                const curveOffset = edge.kind === 'same_notebook' ? 14 : 22;
                const ctrlX = midX - (dy / norm) * curveOffset;
                const ctrlY = midY + (dx / norm) * curveOffset;
                const labelX = 0.25 * src.x + 0.5 * ctrlX + 0.25 * dst.x;
                const labelY = 0.25 * src.y + 0.5 * ctrlY + 0.25 * dst.y;

                return (
                  <g key={edge.id}>
                    <path
                      d={`M ${src.x} ${src.y} Q ${ctrlX} ${ctrlY} ${dst.x} ${dst.y}`}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isHighlighted ? 2.5 : 1.5}
                      strokeDasharray={
                        edge.kind === 'shared_tag'
                          ? '6 4'
                          : edge.kind === 'same_notebook'
                            ? '2.5 4.5'
                            : undefined
                      }
                      strokeOpacity={isHighlighted ? 0.92 : 0.45}
                    />
                    {(isHighlighted || edges.length <= 12) && (
                      <g transform={`translate(${labelX}, ${labelY})`}>
                        <rect
                          x={-30}
                          y={-9}
                          width={60}
                          height={17}
                          rx={8}
                          className="fill-white/95 dark:fill-slate-900/95 stroke-slate-200 dark:stroke-slate-700"
                          strokeWidth={1}
                        />
                        <text
                          y={2.5}
                          textAnchor="middle"
                          className="fill-slate-600 dark:fill-slate-300 text-[9.5px] font-semibold pointer-events-none"
                        >
                          {edge.shortBadge.slice(0, 11)}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Note Nodes with Pill Cards */}
              {nodes.map((node) => {
                const isSearchMatch =
                  !qLower ||
                  node.title.toLowerCase().includes(qLower) ||
                  node.notebookName.toLowerCase().includes(qLower) ||
                  node.tags.some((t) => t.toLowerCase().includes(qLower));

                const isFocused = activeInspectNode?.id === node.id;
                const isNeighbor = neighborIdSet.has(node.id);
                const r = isFocused ? 18 : Math.min(18, 13 + node.degree * 1.2);
                const shortTitle =
                  node.title.length > 22
                    ? `${node.title.slice(0, 21)}…`
                    : node.title;
                const pillWidth = Math.max(76, Math.min(168, shortTitle.length * 6.8 + 20));

                return (
                  <g
                    key={node.id}
                    data-graph-node="true"
                    transform={`translate(${node.x}, ${node.y})`}
                    opacity={!isSearchMatch ? 0.2 : isFocused || isNeighbor ? 1 : 0.78}
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setFocusedNodeId(node.id);
                      draggingNodeRef.current = {
                        id: node.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: node.x,
                        origY: node.y,
                        moved: false,
                      };
                    }}
                    onDoubleClick={() => onOpenNote(node.id)}
                    className="cursor-pointer"
                  >
                    {/* Soft active halo */}
                    {isFocused && (
                      <circle
                        r={r + 8}
                        fill={node.color}
                        fillOpacity="0.18"
                        stroke={node.color}
                        strokeWidth="2"
                        strokeOpacity="0.65"
                      />
                    )}

                    {/* Main Node Circle */}
                    <circle
                      r={r}
                      fill={node.color}
                      stroke="#ffffff"
                      strokeWidth="2.5"
                    />

                    {/* Initial letter inside node */}
                    <text
                      y={4}
                      textAnchor="middle"
                      className="fill-white text-[11px] font-bold pointer-events-none"
                    >
                      {node.title.charAt(0).toUpperCase()}
                    </text>

                    {/* Connection count badge on top-right if connected */}
                    {node.degree > 0 && (
                      <g transform={`translate(${r - 3}, ${-r + 3})`}>
                        <circle
                          r={7.5}
                          className="fill-slate-900 dark:fill-white stroke-white dark:stroke-slate-900"
                          strokeWidth="1.5"
                        />
                        <text
                          y={3}
                          textAnchor="middle"
                          className="fill-white dark:fill-slate-900 text-[8.5px] font-bold pointer-events-none"
                        >
                          {node.degree}
                        </text>
                      </g>
                    )}

                    {/* High-contrast Title Pill below node */}
                    <g transform={`translate(0, ${r + 14})`}>
                      <rect
                        x={-pillWidth / 2}
                        y={-11}
                        width={pillWidth}
                        height={21}
                        rx={10.5}
                        className={
                          isFocused
                            ? 'fill-slate-900 dark:fill-white stroke-emerald-500'
                            : 'fill-white/95 dark:fill-slate-900/95 stroke-slate-200/90 dark:stroke-slate-700'
                        }
                        strokeWidth={isFocused ? 1.5 : 1}
                      />
                      <text
                        y={3}
                        textAnchor="middle"
                        className={
                          isFocused
                            ? 'fill-white dark:fill-slate-900 text-[10.5px] font-bold pointer-events-none'
                            : 'fill-slate-800 dark:fill-slate-100 text-[10.5px] font-semibold pointer-events-none'
                        }
                      >
                        {shortTitle}
                      </text>
                    </g>
                  </g>
                );
              })}
            </g>
          </svg>

          {/* Simple Layman Legend Pill at Bottom-Left */}
          <div className="absolute left-3 bottom-3 z-20 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border border-slate-200/85 dark:border-slate-800 shadow-2xs flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3.5 h-0.5 bg-emerald-600 inline-block rounded-full" />
              <span>Linked Notes</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3.5 h-0.5 border-t-2 border-dashed border-amber-500 inline-block" />
              <span>Shared #Tag</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3.5 h-0.5 border-t-2 border-dotted border-indigo-500 inline-block" />
              <span>Same Notebook</span>
            </span>
            <span className="hidden sm:inline text-slate-400">
              · Click a note to inspect · Double-click to open
            </span>
          </div>
        </div>

        {/* Right Side Panel: Selected Note Details & Easy Connection Builder */}
        <div className="w-full md:w-80 lg:w-84 shrink-0 border-t md:border-t-0 md:border-l border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 overflow-y-auto max-h-[42vh] md:max-h-none space-y-4">
          {activeInspectNode ? (
            <>
              {/* Selected Note Summary Card */}
              <div className="p-3 rounded-2xl border border-slate-200/85 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      <Sparkles className="w-3 h-3" />
                      Selected Note
                    </span>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug mt-0.5 break-words">
                      {activeInspectNode.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenNote(activeInspectNode.id)}
                    className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 shadow-2xs active:scale-95 transition"
                  >
                    <span>Open Note</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>

                {activeInspectNode.snippet && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {activeInspectNode.snippet}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    <BookOpen className="w-3 h-3 text-indigo-500" />
                    {activeInspectNode.notebookName}
                  </span>
                  {activeInspectNode.tags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/60 text-[11px] font-medium text-amber-800 dark:text-amber-300"
                    >
                      <Tag className="w-2.5 h-2.5" />#{t}
                    </span>
                  ))}
                </div>
              </div>

              {/* 1-Click Connect Note Tool for Layman Users */}
              {onLinkNotes && connectCandidateNotes.length > 0 && (
                <div className="p-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Link2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Connect with another note</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={linkTargetId}
                      onChange={(e) => setLinkTargetId(e.target.value)}
                      className="flex-1 min-w-0 h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
                    >
                      <option value="">Choose a note to link…</option>
                      {connectCandidateNotes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.title} ({n.notebookName})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!linkTargetId}
                      onClick={() => {
                        if (!linkTargetId) return;
                        onLinkNotes(activeInspectNode.id, linkTargetId);
                        setLinkTargetId('');
                      }}
                      className="h-8 px-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1 shrink-0 disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Link</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Connected Notes List (with plain-English reason) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Connected Notes ({activeConnections.length})
                  </span>
                </div>

                {activeConnections.length === 0 ? (
                  <div className="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    No connections yet. Add a shared <strong>#tag</strong>, place notes in the same <strong>Notebook</strong>, or link a note above.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {activeConnections.map(({ edge, other }) => (
                      <div
                        key={edge.id}
                        className="p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-700 bg-white dark:bg-slate-900/90 flex items-center justify-between gap-2 transition"
                      >
                        <button
                          type="button"
                          onClick={() => setFocusedNodeId(other.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {other.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {edge.reasonLabel}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenNote(other.id)}
                          title="Open this note"
                          className="h-7 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 shrink-0"
                        >
                          Open
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="p-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 text-center">
              Click any note circle in the map to inspect its connections.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
