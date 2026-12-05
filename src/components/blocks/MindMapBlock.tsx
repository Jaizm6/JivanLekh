import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowLeftFromLine,
  ArrowRight,
  ArrowRightToLine,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  Flag,
  GitFork,
  HelpCircle,
  Lightbulb,
  ListTree,
  Lock,
  Maximize2,
  Minimize2,
  MoveHorizontal,
  Network,
  Plus,
  Redo2,
  RotateCcw,
  ScanSearch,
  Search,
  Square,
  Star,
  StickyNote,
  Trash2,
  Undo2,
  Unlock,
  Workflow,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export type MindMapLayoutMode = 'balanced' | 'right' | 'down' | 'outline';
export type MindMapBranchSide = 'left' | 'right' | 'down' | 'up';
export type MindMapSubtreeFlow = 'balanced' | 'right' | 'left' | 'down' | 'up';
export type MindMapNodeIcon =
  | 'none'
  | 'idea'
  | 'star'
  | 'flag'
  | 'question'
  | 'alert'
  | 'check';

export interface MindMapNode {
  id: string;
  text: string;
  color?: string;
  collapsed?: boolean;
  side?: MindMapBranchSide;
  subtreeLayout?: MindMapSubtreeFlow;
  note?: string;
  icon?: MindMapNodeIcon;
  isTask?: boolean;
  done?: boolean;
  layout?: MindMapLayoutMode;
  children: MindMapNode[];
}

const NODE_COLORS = [
  '#059669', // emerald
  '#2563eb', // blue
  '#d97706', // amber
  '#9333ea', // purple
  '#e11d48', // rose
  '#0d9488', // teal
  '#475569', // slate
] as const;

const NODE_ICON_OPTIONS: { id: MindMapNodeIcon; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'idea', label: 'Idea' },
  { id: 'star', label: 'Star' },
  { id: 'flag', label: 'Priority' },
  { id: 'question', label: 'Question' },
  { id: 'alert', label: 'Warning' },
  { id: 'check', label: 'Done' },
];

function makeMindMapId(prefix = 'mm'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createDefaultMindMapRoot(): MindMapNode {
  return {
    id: 'root',
    text: 'Central Idea',
    color: '#059669',
    layout: 'balanced',
    children: [
      {
        id: 'branch_1',
        text: 'Core Concept',
        color: '#2563eb',
        side: 'right',
        children: [
          {
            id: 'sub_1',
            text: 'Key detail',
            color: '#2563eb',
            children: [],
          },
        ],
      },
      {
        id: 'branch_2',
        text: 'Next Steps',
        color: '#d97706',
        side: 'right',
        children: [],
      },
      {
        id: 'branch_3',
        text: 'Questions & Risks',
        color: '#9333ea',
        side: 'left',
        children: [
          {
            id: 'sub_2',
            text: 'Open question',
            color: '#9333ea',
            icon: 'question',
            children: [],
          },
        ],
      },
    ],
  };
}

function sanitizeNode(raw: unknown): MindMapNode | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.text !== 'string') return null;
  const childrenRaw = Array.isArray(obj.children) ? obj.children : [];
  const children: MindMapNode[] = [];
  for (const ch of childrenRaw) {
    const clean = sanitizeNode(ch);
    if (clean) children.push(clean);
  }
  const node: MindMapNode = {
    id: obj.id,
    text: obj.text,
    color: typeof obj.color === 'string' ? obj.color : undefined,
    collapsed: Boolean(obj.collapsed),
    side:
      obj.side === 'left' ||
      obj.side === 'right' ||
      obj.side === 'down' ||
      obj.side === 'up'
        ? obj.side
        : undefined,
    subtreeLayout:
      obj.subtreeLayout === 'balanced' ||
      obj.subtreeLayout === 'right' ||
      obj.subtreeLayout === 'left' ||
      obj.subtreeLayout === 'down' ||
      obj.subtreeLayout === 'up'
        ? obj.subtreeLayout
        : undefined,
    note: typeof obj.note === 'string' ? obj.note : undefined,
    icon:
      typeof obj.icon === 'string'
        ? (obj.icon as MindMapNodeIcon)
        : undefined,
    isTask: Boolean(obj.isTask),
    done: Boolean(obj.done),
    layout:
      obj.layout === 'balanced' ||
      obj.layout === 'right' ||
      obj.layout === 'down' ||
      obj.layout === 'outline'
        ? obj.layout
        : undefined,
    children,
  };
  return node;
}

export function parseMindMapPayload(raw: string): MindMapNode {
  const trimmed = (raw || '').trim();
  if (!trimmed) return createDefaultMindMapRoot();
  try {
    const parsed = JSON.parse(trimmed);
    const clean = sanitizeNode(parsed);
    if (clean) return clean;
  } catch {
    // fallback to starter
  }
  return createDefaultMindMapRoot();
}

interface PositionedNode {
  node: MindMapNode;
  parentId: string | null;
  depth: number;
  side: 'left' | 'right' | 'center' | 'down' | 'up';
  x: number;
  y: number;
  w: number;
  h: number;
  hasChildren: boolean;
  hiddenCount: number;
  siblingIdx: number;
  siblingCount: number;
}

interface LayoutEdge {
  id: string;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  color: string;
  depth: number;
  orientation: 'horizontal' | 'vertical';
  fromNodeId: string;
  toNodeId: string;
}

interface ComputedLayout {
  nodes: PositionedNode[];
  edges: LayoutEdge[];
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
}

function countHiddenDescendants(n: MindMapNode): number {
  if (!n.children.length) return 0;
  return n.children.reduce(
    (sum, ch) => sum + 1 + countHiddenDescendants(ch),
    0
  );
}

function measureNodeBox(node: MindMapNode, depth: number): { w: number; h: number } {
  const isRoot = depth === 0;
  const text = (node.text || '').trim() || 'Idea';
  const charW = isRoot ? 7.6 : 6.9;
  const maxTextW = isRoot ? 196 : 180;
  const minW = isRoot ? 132 : depth === 1 ? 104 : 92;

  const extraLeft =
    (node.isTask ? 20 : 0) + (node.icon && node.icon !== 'none' ? 18 : 0);
  const extraRight =
    (node.children.length > 0 ? 24 : 0) + (node.subtreeLayout ? 14 : 0);

  const linesRaw = text.split('\n');
  let maxLinePx = 0;
  let totalWrappedLines = 0;
  for (const ln of linesRaw) {
    const estPx = Math.max(24, ln.length * charW);
    maxLinePx = Math.max(maxLinePx, Math.min(maxTextW, estPx));
    totalWrappedLines += Math.max(1, Math.ceil(estPx / maxTextW));
  }

  const contentW = Math.min(254, Math.max(minW, maxLinePx + 28 + extraLeft + extraRight));
  const lineH = isRoot ? 19 : 17;
  const textBlockH = totalWrappedLines * lineH;
  const noteH = node.note && node.note.trim() ? 16 : 0;
  const padV = isRoot ? 18 : 14;
  const h = Math.max(isRoot ? 42 : 34, textBlockH + padV + noteH);

  return { w: Math.round(contentW), h: Math.round(h) };
}

export function resolveBranchSide(
  child: MindMapNode,
  idx: number,
  mode: MindMapLayoutMode,
  parentSubtreeLayout?: MindMapSubtreeFlow,
  parentIncomingSide: 'center' | MindMapBranchSide = 'center'
): MindMapBranchSide {
  // 1. Explicit down/up on a child is ALWAYS honored so hybrid branches below/above never vanish
  if (child.side === 'down' || child.side === 'up') return child.side;

  // 2. If parent has an explicit subtreeLayout, honor it unless child overrides its own side
  if (parentSubtreeLayout) {
    if (
      child.side === 'left' ||
      child.side === 'right' ||
      child.side === 'down' ||
      child.side === 'up'
    ) {
      return child.side;
    }
    if (parentSubtreeLayout === 'balanced') {
      if (parentIncomingSide === 'left') return 'left';
      if (parentIncomingSide === 'right') return 'right';
      return idx % 2 === 0 ? 'right' : 'left';
    }
    return parentSubtreeLayout;
  }

  // 3. Global root mode when no per-node subtreeLayout is set
  if (parentIncomingSide === 'center') {
    if (mode === 'down') return 'down';
    if (mode === 'right') return 'right';
    if (child.side === 'left' || child.side === 'right') return child.side;
    return idx % 2 === 0 ? 'right' : 'left';
  }

  // 4. Non-root node: honor explicit child.side if set, else continue in parent's incoming direction
  if (
    child.side === 'left' ||
    child.side === 'right' ||
    child.side === 'down' ||
    child.side === 'up'
  ) {
    return child.side;
  }
  return parentIncomingSide;
}

interface LocalSubtreeLayout {
  boxW: number;
  boxH: number;
  nodes: PositionedNode[];
  edges: LayoutEdge[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function computeMindMapLayout(
  root: MindMapNode,
  mode: MindMapLayoutMode
): ComputedLayout {
  if (mode === 'outline') {
    return {
      nodes: [],
      edges: [],
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
    };
  }

  const gapY = 16;
  const levelGapX = 52;
  const gapX = 22;
  const levelGapY = 52;

  const sizeCache = new Map<string, { w: number; h: number }>();
  const getSize = (n: MindMapNode, depth: number) => {
    const key = `${n.id}:${depth}`;
    let cached = sizeCache.get(key);
    if (!cached) {
      cached = measureNodeBox(n, depth);
      sizeCache.set(key, cached);
    }
    return cached;
  };

  const buildLocalSubtree = (
    n: MindMapNode,
    parentId: string | null,
    depth: number,
    incomingSide: 'center' | MindMapBranchSide,
    siblingIdx: number,
    siblingCount: number
  ): LocalSubtreeLayout => {
    const box = getSize(n, depth);
    const hasChildren = n.children.length > 0;
    const hiddenCount = n.collapsed ? countHiddenDescendants(n) : 0;

    const nodes: PositionedNode[] = [
      {
        node: n,
        parentId,
        depth,
        side: incomingSide,
        x: -box.w / 2,
        y: -box.h / 2,
        w: box.w,
        h: box.h,
        hasChildren,
        hiddenCount,
        siblingIdx,
        siblingCount,
      },
    ];
    const edges: LayoutEdge[] = [];

    let minX = -box.w / 2;
    let maxX = box.w / 2;
    let minY = -box.h / 2;
    let maxY = box.h / 2;

    if (n.collapsed || !hasChildren) {
      return {
        boxW: box.w,
        boxH: box.h,
        nodes,
        edges,
        minX,
        maxX,
        minY,
        maxY,
      };
    }

    const rightBucket: { child: MindMapNode; origIdx: number }[] = [];
    const leftBucket: { child: MindMapNode; origIdx: number }[] = [];
    const downBucket: { child: MindMapNode; origIdx: number }[] = [];
    const upBucket: { child: MindMapNode; origIdx: number }[] = [];

    n.children.forEach((ch, idx) => {
      const dir = resolveBranchSide(
        ch,
        idx,
        mode,
        n.subtreeLayout,
        incomingSide
      );
      if (dir === 'left') leftBucket.push({ child: ch, origIdx: idx });
      else if (dir === 'down') downBucket.push({ child: ch, origIdx: idx });
      else if (dir === 'up') upBucket.push({ child: ch, origIdx: idx });
      else rightBucket.push({ child: ch, origIdx: idx });
    });

    const appendChildSubtree = (
      sub: LocalSubtreeLayout,
      offsetX: number,
      offsetY: number
    ) => {
      for (const pn of sub.nodes) {
        nodes.push({
          ...pn,
          x: Math.round(pn.x + offsetX),
          y: Math.round(pn.y + offsetY),
        });
      }
      for (const e of sub.edges) {
        edges.push({
          ...e,
          sx: Math.round(e.sx + offsetX),
          sy: Math.round(e.sy + offsetY),
          tx: Math.round(e.tx + offsetX),
          ty: Math.round(e.ty + offsetY),
        });
      }
      minX = Math.min(minX, sub.minX + offsetX);
      maxX = Math.max(maxX, sub.maxX + offsetX);
      minY = Math.min(minY, sub.minY + offsetY);
      maxY = Math.max(maxY, sub.maxY + offsetY);
    };

    const rightSubs = rightBucket.map((item, i) => ({
      child: item.child,
      sub: buildLocalSubtree(
        item.child,
        n.id,
        depth + 1,
        'right',
        i,
        rightBucket.length
      ),
    }));

    const leftSubs = leftBucket.map((item, i) => ({
      child: item.child,
      sub: buildLocalSubtree(
        item.child,
        n.id,
        depth + 1,
        'left',
        i,
        leftBucket.length
      ),
    }));

    const downSubs = downBucket.map((item, i) => ({
      child: item.child,
      sub: buildLocalSubtree(
        item.child,
        n.id,
        depth + 1,
        'down',
        i,
        downBucket.length
      ),
    }));

    const upSubs = upBucket.map((item, i) => ({
      child: item.child,
      sub: buildLocalSubtree(
        item.child,
        n.id,
        depth + 1,
        'up',
        i,
        upBucket.length
      ),
    }));

    let rightGroupMinX = Infinity;
    let rightGroupMinY = Infinity;
    let rightGroupMaxY = -Infinity;

    if (rightSubs.length > 0) {
      const totalH = rightSubs.reduce(
        (acc, it, i) =>
          acc + (it.sub.maxY - it.sub.minY) + (i > 0 ? gapY : 0),
        0
      );
      let cursorY = -totalH / 2;
      for (const it of rightSubs) {
        const subH = it.sub.maxY - it.sub.minY;
        const cy = cursorY - it.sub.minY;
        const cx =
          box.w / 2 + levelGapX + Math.max(it.sub.boxW / 2, -it.sub.minX);
        edges.push({
          id: `${n.id}->${it.child.id}`,
          sx: box.w / 2,
          sy: 0,
          tx: cx - it.sub.boxW / 2,
          ty: cy,
          color: it.child.color || n.color || '#059669',
          depth,
          orientation: 'horizontal',
          fromNodeId: n.id,
          toNodeId: it.child.id,
        });
        appendChildSubtree(it.sub, cx, cy);
        rightGroupMinX = Math.min(rightGroupMinX, cx + it.sub.minX);
        rightGroupMinY = Math.min(rightGroupMinY, cy + it.sub.minY);
        rightGroupMaxY = Math.max(rightGroupMaxY, cy + it.sub.maxY);
        cursorY += subH + gapY;
      }
    }

    let leftGroupMaxX = -Infinity;
    let leftGroupMinY = Infinity;
    let leftGroupMaxY = -Infinity;

    if (leftSubs.length > 0) {
      const totalH = leftSubs.reduce(
        (acc, it, i) =>
          acc + (it.sub.maxY - it.sub.minY) + (i > 0 ? gapY : 0),
        0
      );
      let cursorY = -totalH / 2;
      for (const it of leftSubs) {
        const subH = it.sub.maxY - it.sub.minY;
        const cy = cursorY - it.sub.minY;
        const cx =
          -box.w / 2 - levelGapX - Math.max(it.sub.boxW / 2, it.sub.maxX);
        edges.push({
          id: `${n.id}->${it.child.id}`,
          sx: -box.w / 2,
          sy: 0,
          tx: cx + it.sub.boxW / 2,
          ty: cy,
          color: it.child.color || n.color || '#059669',
          depth,
          orientation: 'horizontal',
          fromNodeId: n.id,
          toNodeId: it.child.id,
        });
        appendChildSubtree(it.sub, cx, cy);
        leftGroupMaxX = Math.max(leftGroupMaxX, cx + it.sub.maxX);
        leftGroupMinY = Math.min(leftGroupMinY, cy + it.sub.minY);
        leftGroupMaxY = Math.max(leftGroupMaxY, cy + it.sub.maxY);
        cursorY += subH + gapY;
      }
    }

    if (downSubs.length > 0) {
      const cxs: number[] = [];
      if (downSubs.length === 1) {
        cxs.push(0);
      } else {
        const totalW = downSubs.reduce(
          (acc, it, i) =>
            acc + (it.sub.maxX - it.sub.minX) + (i > 0 ? gapX : 0),
          0
        );
        let cursorX = -totalW / 2;
        for (const it of downSubs) {
          const subW = it.sub.maxX - it.sub.minX;
          cxs.push(cursorX - it.sub.minX);
          cursorX += subW + gapX;
        }
        const centerShift = (cxs[0] + cxs[cxs.length - 1]) / 2;
        for (let i = 0; i < cxs.length; i++) cxs[i] -= centerShift;
      }

      let downMinX = Infinity;
      let downMaxX = -Infinity;
      downSubs.forEach((it, i) => {
        downMinX = Math.min(downMinX, cxs[i] + it.sub.minX);
        downMaxX = Math.max(downMaxX, cxs[i] + it.sub.maxX);
      });

      let baseTopY = box.h / 2 + levelGapY;
      if (rightSubs.length > 0 && downMaxX > rightGroupMinX - 18) {
        baseTopY = Math.max(baseTopY, rightGroupMaxY + 28);
      }
      if (leftSubs.length > 0 && downMinX < leftGroupMaxX + 18) {
        baseTopY = Math.max(baseTopY, leftGroupMaxY + 28);
      }

      downSubs.forEach((it, i) => {
        const cx = cxs[i];
        const cy = baseTopY + Math.max(it.sub.boxH / 2, -it.sub.minY);
        edges.push({
          id: `${n.id}->${it.child.id}`,
          sx: 0,
          sy: box.h / 2,
          tx: cx,
          ty: cy - it.sub.boxH / 2,
          color: it.child.color || n.color || '#059669',
          depth,
          orientation: 'vertical',
          fromNodeId: n.id,
          toNodeId: it.child.id,
        });
        appendChildSubtree(it.sub, cx, cy);
      });
    }

    if (upSubs.length > 0) {
      const cxs: number[] = [];
      if (upSubs.length === 1) {
        cxs.push(0);
      } else {
        const totalW = upSubs.reduce(
          (acc, it, i) =>
            acc + (it.sub.maxX - it.sub.minX) + (i > 0 ? gapX : 0),
          0
        );
        let cursorX = -totalW / 2;
        for (const it of upSubs) {
          const subW = it.sub.maxX - it.sub.minX;
          cxs.push(cursorX - it.sub.minX);
          cursorX += subW + gapX;
        }
        const centerShift = (cxs[0] + cxs[cxs.length - 1]) / 2;
        for (let i = 0; i < cxs.length; i++) cxs[i] -= centerShift;
      }

      let upMinX = Infinity;
      let upMaxX = -Infinity;
      upSubs.forEach((it, i) => {
        upMinX = Math.min(upMinX, cxs[i] + it.sub.minX);
        upMaxX = Math.max(upMaxX, cxs[i] + it.sub.maxX);
      });

      let baseBottomY = -box.h / 2 - levelGapY;
      if (rightSubs.length > 0 && upMaxX > rightGroupMinX - 18) {
        baseBottomY = Math.min(baseBottomY, rightGroupMinY - 28);
      }
      if (leftSubs.length > 0 && upMinX < leftGroupMaxX + 18) {
        baseBottomY = Math.min(baseBottomY, leftGroupMinY - 28);
      }

      upSubs.forEach((it, i) => {
        const cx = cxs[i];
        const cy = baseBottomY - Math.max(it.sub.boxH / 2, it.sub.maxY);
        edges.push({
          id: `${n.id}->${it.child.id}`,
          sx: 0,
          sy: -box.h / 2,
          tx: cx,
          ty: cy + it.sub.boxH / 2,
          color: it.child.color || n.color || '#059669',
          depth,
          orientation: 'vertical',
          fromNodeId: n.id,
          toNodeId: it.child.id,
        });
        appendChildSubtree(it.sub, cx, cy);
      });
    }

    return {
      boxW: box.w,
      boxH: box.h,
      nodes,
      edges,
      minX,
      maxX,
      minY,
      maxY,
    };
  };

  const rootRes = buildLocalSubtree(root, null, 0, 'center', 0, 1);

  return {
    nodes: rootRes.nodes,
    edges: rootRes.edges,
    bounds: {
      minX: rootRes.minX,
      minY: rootRes.minY,
      maxX: rootRes.maxX,
      maxY: rootRes.maxY,
      width: Math.max(120, rootRes.maxX - rootRes.minX),
      height: Math.max(60, rootRes.maxY - rootRes.minY),
    },
  };
}

function buildBezierPath(e: LayoutEdge): string {
  if (e.orientation === 'vertical') {
    const my = e.sy + (e.ty - e.sy) * 0.52;
    return `M ${e.sx} ${e.sy} C ${e.sx} ${my}, ${e.tx} ${my}, ${e.tx} ${e.ty}`;
  }
  const mx = e.sx + (e.tx - e.sx) * 0.52;
  return `M ${e.sx} ${e.sy} C ${mx} ${e.sy}, ${mx} ${e.ty}, ${e.tx} ${e.ty}`;
}

function findNodeAndParent(
  root: MindMapNode,
  targetId: string,
  parent: MindMapNode | null = null
): { node: MindMapNode; parent: MindMapNode | null; index: number } | null {
  if (root.id === targetId) return { node: root, parent, index: -1 };
  for (let i = 0; i < root.children.length; i++) {
    const ch = root.children[i];
    if (ch.id === targetId) return { node: ch, parent: root, index: i };
    const found = findNodeAndParent(ch, targetId, ch);
    if (found) return found;
  }
  return null;
}

function isDescendantOf(ancestor: MindMapNode, targetId: string): boolean {
  if (ancestor.id === targetId) return true;
  return ancestor.children.some((c) => isDescendantOf(c, targetId));
}

function cloneSubtreeFresh(node: MindMapNode): MindMapNode {
  return {
    ...node,
    id: makeMindMapId('mm'),
    children: node.children.map(cloneSubtreeFresh),
  };
}

function serializeTreeToMarkdown(node: MindMapNode, depth = 0): string {
  const indent = '  '.repeat(depth);
  const prefix = node.isTask ? (node.done ? '[x] ' : '[ ] ') : '';
  const noteSuffix = node.note?.trim() ? ` — ${node.note.trim()}` : '';
  const lines = [`${indent}- ${prefix}${node.text || 'Untitled'}${noteSuffix}`];
  for (const ch of node.children) {
    lines.push(serializeTreeToMarkdown(ch, depth + 1));
  }
  return lines.join('\n');
}

function renderNodeGlyph(icon: MindMapNodeIcon | undefined, color: string) {
  switch (icon) {
    case 'idea':
      return <Lightbulb className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
    case 'star':
      return (
        <Star
          className="w-3.5 h-3.5 shrink-0 fill-current"
          style={{ color }}
        />
      );
    case 'flag':
      return <Flag className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
    case 'question':
      return <HelpCircle className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
    case 'alert':
      return <AlertCircle className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
    case 'check':
      return <Check className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
    default:
      return null;
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface MindMapBlockProps {
  rawPayload: string;
  readOnly?: boolean;
  onChangePayload: (nextJson: string) => void;
}

export const MindMapBlock = React.memo(function MindMapBlock({
  rawPayload,
  readOnly = false,
  onChangePayload,
}: MindMapBlockProps) {
  const parsedRoot = useMemo(
    () => parseMindMapPayload(rawPayload),
    [rawPayload]
  );

  const [localRoot, setLocalRoot] = useState<MindMapNode>(parsedRoot);
  const localRootRef = useRef<MindMapNode>(localRoot);
  localRootRef.current = localRoot;
  const lastRawRef = useRef<string>(rawPayload);

  useEffect(() => {
    if (rawPayload !== lastRawRef.current) {
      lastRawRef.current = rawPayload;
      setLocalRoot(parsedRoot);
    }
  }, [rawPayload, parsedRoot]);

  const onChangePayloadRef = useRef(onChangePayload);
  onChangePayloadRef.current = onChangePayload;

  const [selectedId, setSelectedId] = useState<string>('root');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNoteOpen, setEditingNoteOpen] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isEditLocked, setIsEditLocked] = useState<boolean>(true);
  const effectiveReadOnly = readOnly || isEditLocked;
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const panRef = useRef(pan);
  panRef.current = pan;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const touchPanRef = useRef<{
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    pinchDist: number | null;
    startZoom: number;
  } | null>(null);

  const [historyPast, setHistoryPast] = useState<MindMapNode[]>([]);
  const [historyFuture, setHistoryFuture] = useState<MindMapNode[]>([]);

  const [dragState, setDragState] = useState<{
    nodeId: string;
    label: string;
    color: string;
    clientX: number;
    clientY: number;
    dropTargetId: string | null;
    dropSide: MindMapBranchSide | null;
  } | null>(null);

  const [branchAddMenu, setBranchAddMenu] = useState<{
    nodeId: string;
    side: MindMapBranchSide;
    anchorX: number;
    anchorY: number;
  } | null>(null);
  const [starterTreeMode, setStarterTreeMode] = useState<boolean>(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const inputRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const outlineInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const hasAutoFittedRef = useRef<boolean>(false);
  const lastLayoutModeRef = useRef<MindMapLayoutMode>(
    localRoot.layout || 'balanced'
  );

  const layoutMode: MindMapLayoutMode = localRoot.layout || 'balanced';

  const commitTree = useCallback(
    (nextRoot: MindMapNode, pushUndo = true) => {
      if (pushUndo) {
        setHistoryPast((prev) => [...prev.slice(-29), localRootRef.current]);
        setHistoryFuture([]);
      }
      localRootRef.current = nextRoot;
      setLocalRoot(nextRoot);
      const serialized = JSON.stringify(nextRoot);
      lastRawRef.current = serialized;
      onChangePayloadRef.current(serialized);
    },
    []
  );

  // Typing text pushes undo only when starting to edit a node, not on every character
  const textCommitUndoArmedRef = useRef<string | null>(null);

  const updateNodeById = useCallback(
    (
      node: MindMapNode,
      targetId: string,
      updater: (n: MindMapNode) => MindMapNode
    ): MindMapNode => {
      if (node.id === targetId) return updater(node);
      return {
        ...node,
        children: node.children.map((ch) =>
          updateNodeById(ch, targetId, updater)
        ),
      };
    },
    []
  );

  const layout = useMemo(
    () => computeMindMapLayout(localRoot, layoutMode),
    [localRoot, layoutMode]
  );

  const fitView = useCallback(
    (targetLayout: ComputedLayout = layout) => {
      const vp = viewportRef.current;
      if (!vp || targetLayout.nodes.length === 0) return;
      const vpW = vp.clientWidth || 720;
      const vpH = vp.clientHeight || 400;
      const pad = 54;
      const b = targetLayout.bounds;
      const availW = Math.max(120, vpW - pad * 2);
      const availH = Math.max(120, vpH - pad * 2);
      const scaleX = availW / Math.max(1, b.width);
      const scaleY = availH / Math.max(1, b.height);
      const nextZoom = Math.max(0.45, Math.min(1.05, Math.min(scaleX, scaleY)));
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      setZoom(Number(nextZoom.toFixed(2)));
      setPan({
        x: Math.round(vpW / 2 - cx * nextZoom),
        y: Math.round(vpH / 2 - cy * nextZoom),
      });
    },
    [layout]
  );

  useLayoutEffect(() => {
    if (layoutMode === 'outline') return;
    if (!hasAutoFittedRef.current) {
      hasAutoFittedRef.current = true;
      fitView(layout);
    }
  }, [layout, layoutMode, fitView]);

  useEffect(() => {
    if (
      layoutMode !== 'outline' &&
      lastLayoutModeRef.current !== layoutMode
    ) {
      lastLayoutModeRef.current = layoutMode;
      window.requestAnimationFrame(() => fitView(layout));
    } else {
      lastLayoutModeRef.current = layoutMode;
    }
  }, [layoutMode, layout, fitView]);

  useEffect(() => {
    if (isFullscreen && layoutMode !== 'outline') {
      const id = window.requestAnimationFrame(() => fitView(layout));
      return () => window.cancelAnimationFrame(id);
    }
  }, [isFullscreen]); // eslint-disable-line react-hooks/exhaustive-deps

  const focusNodeEditor = useCallback((nodeId: string, selectText = true) => {
    setSelectedId(nodeId);
    setEditingId(nodeId);
    window.requestAnimationFrame(() => {
      const ta = inputRefs.current.get(nodeId);
      if (ta) {
        ta.focus();
        if (selectText) ta.select();
        return;
      }
      const ol = outlineInputRefs.current.get(nodeId);
      if (ol) {
        ol.focus();
        if (selectText) ol.select();
      }
    });
  }, []);

  const handleUndo = useCallback(() => {
    if (readOnly) return;
    setBranchAddMenu(null);
    setHistoryPast((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setHistoryFuture((f) => [localRootRef.current, ...f.slice(0, 29)]);
      commitTree(last, false);
      return prev.slice(0, -1);
    });
  }, [readOnly, commitTree]);

  const handleRedo = useCallback(() => {
    if (readOnly) return;
    setBranchAddMenu(null);
    setHistoryFuture((prev) => {
      if (prev.length === 0) return prev;
      const [next, ...rest] = prev;
      setHistoryPast((p) => [...p.slice(-29), localRootRef.current]);
      commitTree(next, false);
      return rest;
    });
  }, [readOnly, commitTree]);

  const addChildNode = useCallback(
    (
      parentId: string,
      explicitSide?: MindMapBranchSide,
      explicitSubtreeLayout?: MindMapSubtreeFlow,
      withStarterChildren = false
    ) => {
      if (readOnly) return;
      let cur = localRootRef.current;

      // If user explicitly adds a directional branch while root was in global 'right' or 'down' mode,
      // stamp existing root children with their current visual sides and switch root to hybrid 'balanced'
      // so existing branches stay exactly where they are!
      if (
        explicitSide &&
        cur.layout &&
        cur.layout !== 'balanced' &&
        cur.layout !== 'outline'
      ) {
        const prevMode = cur.layout;
        cur = {
          ...cur,
          layout: 'balanced',
          children: cur.children.map((ch, idx) => ({
            ...ch,
            side:
              ch.side ??
              resolveBranchSide(
                ch,
                idx,
                prevMode,
                cur.subtreeLayout,
                'center'
              ),
          })),
        };
      }

      const newId = makeMindMapId('mm');
      const next = updateNodeById(cur, parentId, (n) => {
        const isRootParent = n.id === cur.id;
        let nextSide: MindMapBranchSide | undefined = explicitSide;
        if (!nextSide) {
          if (n.subtreeLayout && n.subtreeLayout !== 'balanced') {
            nextSide = n.subtreeLayout;
          } else if (isRootParent && (cur.layout || 'balanced') === 'balanced') {
            const rightCount = n.children.filter(
              (c, i) =>
                resolveBranchSide(c, i, 'balanced', n.subtreeLayout, 'center') ===
                'right'
            ).length;
            const leftCount = n.children.filter(
              (c, i) =>
                resolveBranchSide(c, i, 'balanced', n.subtreeLayout, 'center') ===
                'left'
            ).length;
            nextSide = rightCount <= leftCount ? 'right' : 'left';
          }
        }

        const nextColor = isRootParent
          ? NODE_COLORS[(n.children.length + 1) % NODE_COLORS.length]
          : n.color || '#059669';

        const childFlow: MindMapSubtreeFlow | undefined =
          explicitSubtreeLayout ??
          (nextSide === 'down'
            ? 'down'
            : nextSide === 'up'
              ? 'up'
              : nextSide === 'left'
                ? 'left'
                : nextSide === 'right'
                  ? 'right'
                  : undefined);

        const starterSubSide = (idx: number): MindMapBranchSide => {
          if (childFlow === 'balanced') {
            return idx % 2 === 0 ? 'right' : 'left';
          }
          if (childFlow) return childFlow;
          return nextSide || 'right';
        };

        const starterChildren: MindMapNode[] = withStarterChildren
          ? [
              {
                id: makeMindMapId('mm'),
                text: 'Sub-topic 1',
                color: nextColor,
                side: starterSubSide(0),
                children: [],
              },
              {
                id: makeMindMapId('mm'),
                text: 'Sub-topic 2',
                color: nextColor,
                side: starterSubSide(1),
                children: [],
              },
            ]
          : [];

        return {
          ...n,
          collapsed: false,
          children: [
            ...n.children,
            {
              id: newId,
              text: isRootParent ? 'New branch' : 'Sub-topic',
              color: nextColor,
              ...(nextSide ? { side: nextSide } : {}),
              ...(childFlow ? { subtreeLayout: childFlow } : {}),
              children: starterChildren,
            },
          ],
        };
      });
      setBranchAddMenu(null);
      commitTree(next, true);
      focusNodeEditor(newId, true);
    },
    [readOnly, updateNodeById, commitTree, focusNodeEditor]
  );

  const addSiblingNode = useCallback(
    (targetId: string, position: 'before' | 'after' = 'after') => {
      if (readOnly) return;
      const cur = localRootRef.current;
      if (targetId === cur.id) {
        addChildNode(cur.id);
        return;
      }
      const newId = makeMindMapId('mm');
      const insertRec = (node: MindMapNode): MindMapNode => {
        const idx = node.children.findIndex((c) => c.id === targetId);
        if (idx !== -1) {
          const refChild = node.children[idx];
          const isRootParent = node.id === cur.id;
          const refSide =
            refChild.side ??
            (isRootParent
              ? resolveBranchSide(
                  refChild,
                  idx,
                  layoutMode,
                  node.subtreeLayout,
                  'center'
                )
              : node.subtreeLayout && node.subtreeLayout !== 'balanced'
                ? node.subtreeLayout
                : undefined);
          const color = isRootParent
            ? NODE_COLORS[(node.children.length + 1) % NODE_COLORS.length]
            : refChild?.color || node.color || '#059669';
          const nextChildren = [...node.children];
          const insertIdx = position === 'before' ? idx : idx + 1;
          nextChildren.splice(insertIdx, 0, {
            id: newId,
            text: 'New topic',
            color,
            ...(refSide ? { side: refSide } : {}),
            ...(refChild.subtreeLayout
              ? { subtreeLayout: refChild.subtreeLayout }
              : {}),
            children: [],
          });
          return { ...node, children: nextChildren };
        }
        return { ...node, children: node.children.map(insertRec) };
      };
      setBranchAddMenu(null);
      commitTree(insertRec(cur), true);
      focusNodeEditor(newId, true);
    },
    [readOnly, layoutMode, addChildNode, commitTree, focusNodeEditor]
  );

  const deleteNodeById = useCallback(
    (targetId: string) => {
      if (readOnly) return;
      const cur = localRootRef.current;
      if (targetId === cur.id) return;
      const info = findNodeAndParent(cur, targetId);
      const nextFocusId =
        info?.parent && info.parent.children.length > 1
          ? info.parent.children[info.index > 0 ? info.index - 1 : 1]?.id ??
            info.parent.id
          : info?.parent?.id ?? cur.id;

      const removeRec = (node: MindMapNode): MindMapNode => ({
        ...node,
        children: node.children
          .filter((c) => c.id !== targetId)
          .map(removeRec),
      });
      setBranchAddMenu(null);
      commitTree(removeRec(cur), true);
      setEditingId(null);
      setSelectedId(nextFocusId);
    },
    [readOnly, commitTree]
  );

  const duplicateBranch = useCallback(
    (targetId: string) => {
      if (readOnly) return;
      const cur = localRootRef.current;
      if (targetId === cur.id) return;
      let clonedId = targetId;
      const dupRec = (node: MindMapNode): MindMapNode => {
        const idx = node.children.findIndex((c) => c.id === targetId);
        if (idx !== -1) {
          const clone = cloneSubtreeFresh(node.children[idx]);
          clonedId = clone.id;
          const nextChildren = [...node.children];
          nextChildren.splice(idx + 1, 0, clone);
          return { ...node, children: nextChildren };
        }
        return { ...node, children: node.children.map(dupRec) };
      };
      commitTree(dupRec(cur), true);
      setSelectedId(clonedId);
    },
    [readOnly, commitTree]
  );

  const moveSibling = useCallback(
    (targetId: string, dir: -1 | 1) => {
      if (readOnly) return;
      const cur = localRootRef.current;
      if (targetId === cur.id) return;
      const moveRec = (node: MindMapNode): MindMapNode => {
        const idx = node.children.findIndex((c) => c.id === targetId);
        if (idx !== -1) {
          const nextIdx = idx + dir;
          if (nextIdx < 0 || nextIdx >= node.children.length) return node;
          const copy = [...node.children];
          const [item] = copy.splice(idx, 1);
          copy.splice(nextIdx, 0, item);
          return { ...node, children: copy };
        }
        return { ...node, children: node.children.map(moveRec) };
      };
      commitTree(moveRec(cur), true);
    },
    [readOnly, commitTree]
  );

  const indentNode = useCallback(
    (targetId: string) => {
      if (readOnly) return;
      const cur = localRootRef.current;
      if (targetId === cur.id) return;
      const indentRec = (node: MindMapNode): MindMapNode => {
        const idx = node.children.findIndex((c) => c.id === targetId);
        if (idx > 0) {
          const copy = [...node.children];
          const [moved] = copy.splice(idx, 1);
          const prevSib = copy[idx - 1];
          const cleanedMoved = { ...moved, side: undefined };
          copy[idx - 1] = {
            ...prevSib,
            collapsed: false,
            children: [...prevSib.children, cleanedMoved],
          };
          return { ...node, children: copy };
        }
        return { ...node, children: node.children.map(indentRec) };
      };
      commitTree(indentRec(cur), true);
    },
    [readOnly, commitTree]
  );

  const outdentNode = useCallback(
    (targetId: string) => {
      if (readOnly) return;
      const cur = localRootRef.current;
      const info = findNodeAndParent(cur, targetId);
      if (!info || !info.parent || info.parent.id === cur.id) return;
      const grandInfo = findNodeAndParent(cur, info.parent.id);
      if (!grandInfo || !grandInfo.parent) return;

      const parentId = info.parent.id;
      const grandParentId = grandInfo.parent.id;
      let promotedNode: MindMapNode | null = null;

      const withoutTarget = (node: MindMapNode): MindMapNode => {
        if (node.id === parentId) {
          promotedNode = node.children.find((c) => c.id === targetId) ?? null;
          return {
            ...node,
            children: node.children.filter((c) => c.id !== targetId),
          };
        }
        return { ...node, children: node.children.map(withoutTarget) };
      };

      const step1 = withoutTarget(cur);
      if (!promotedNode) return;

      const insertUnderGrand = (node: MindMapNode): MindMapNode => {
        if (node.id === grandParentId) {
          const pIdx = node.children.findIndex((c) => c.id === parentId);
          if (pIdx !== -1) {
            const nextChildren = [...node.children];
            const isRootGrand = node.id === cur.id;
            const inheritedSide = isRootGrand
              ? resolveBranchSide(
                  node.children[pIdx],
                  pIdx,
                  layoutMode,
                  node.subtreeLayout,
                  'center'
                )
              : node.children[pIdx].side;
            nextChildren.splice(pIdx + 1, 0, {
              ...promotedNode!,
              ...(inheritedSide ? { side: inheritedSide } : { side: undefined }),
            });
            return { ...node, children: nextChildren };
          }
        }
        return { ...node, children: node.children.map(insertUnderGrand) };
      };

      commitTree(insertUnderGrand(step1), true);
    },
    [readOnly, layoutMode, commitTree]
  );

  const reparentNode = useCallback(
    (
      sourceId: string,
      targetParentId: string,
      explicitSide?: MindMapBranchSide | null
    ) => {
      if (readOnly) return;
      const cur = localRootRef.current;
      if (sourceId === cur.id || sourceId === targetParentId) return;
      const sourceInfo = findNodeAndParent(cur, sourceId);
      if (!sourceInfo || isDescendantOf(sourceInfo.node, targetParentId)) return;

      const movedNode: MindMapNode = {
        ...sourceInfo.node,
        side: explicitSide ?? sourceInfo.node.side,
      };

      const removeSource = (node: MindMapNode): MindMapNode => ({
        ...node,
        children: node.children
          .filter((c) => c.id !== sourceId)
          .map(removeSource),
      });

      const pruned = removeSource(cur);
      const next = updateNodeById(pruned, targetParentId, (p) => ({
        ...p,
        collapsed: false,
        children: [...p.children, movedNode],
      }));
      commitTree(next, true);
      setSelectedId(sourceId);
    },
    [readOnly, updateNodeById, commitTree]
  );

  const setBranchSide = useCallback(
    (targetId: string, nextSide: MindMapBranchSide) => {
      if (readOnly) return;
      let cur = localRootRef.current;
      if (targetId === cur.id) return;
      if (cur.layout && cur.layout !== 'balanced' && cur.layout !== 'outline') {
        const prevMode = cur.layout;
        cur = {
          ...cur,
          layout: 'balanced',
          children: cur.children.map((ch, idx) => ({
            ...ch,
            side:
              ch.side ??
              resolveBranchSide(
                ch,
                idx,
                prevMode,
                cur.subtreeLayout,
                'center'
              ),
          })),
        };
      }
      const next = updateNodeById(cur, targetId, (n) => ({
        ...n,
        side: nextSide,
      }));
      commitTree(next, true);
    },
    [readOnly, updateNodeById, commitTree]
  );

  const setNodeSubtreeLayout = useCallback(
    (targetId: string, flow: MindMapSubtreeFlow) => {
      if (readOnly) return;
      let cur = localRootRef.current;
      if (cur.layout && cur.layout !== 'balanced' && cur.layout !== 'outline') {
        const prevMode = cur.layout;
        cur = {
          ...cur,
          layout: 'balanced',
          children: cur.children.map((ch, idx) => ({
            ...ch,
            side:
              ch.side ??
              resolveBranchSide(
                ch,
                idx,
                prevMode,
                cur.subtreeLayout,
                'center'
              ),
          })),
        };
      }

      // Apply the new subtree flow to the target node and its descendants in that subtree
      const applyFlowRec = (n: MindMapNode, idxInParent: number): MindMapNode => {
        const nextSideForChild = (idx: number): MindMapBranchSide => {
          if (flow === 'balanced') {
            return idx % 2 === 0 ? 'right' : 'left';
          }
          return flow;
        };
        return {
          ...n,
          subtreeLayout: flow,
          children: n.children.map((ch, i) => ({
            ...applyFlowRec(ch, i),
            side: nextSideForChild(i),
          })),
        };
      };

      const next = updateNodeById(cur, targetId, (n) => applyFlowRec(n, 0));
      commitTree(next, true);
      setCopiedMsg(
        `Branch style: ${
          flow === 'down'
            ? 'Org Down ↓'
            : flow === 'right'
              ? 'Tree Right →'
              : flow === 'left'
                ? 'Tree Left ←'
                : flow === 'up'
                  ? 'Org Up ↑'
                  : 'Split ↔'
        }`
      );
      window.setTimeout(() => setCopiedMsg(null), 1600);
    },
    [readOnly, updateNodeById, commitTree]
  );

  const toggleCollapseAll = useCallback(
    (collapse: boolean) => {
      const cur = localRootRef.current;
      const rec = (n: MindMapNode, depth: number): MindMapNode => ({
        ...n,
        collapsed: depth > 0 && n.children.length > 0 ? collapse : false,
        children: n.children.map((c) => rec(c, depth + 1)),
      });
      commitTree(rec(cur, 0), true);
    },
    [commitTree]
  );

  const setNodeColor = useCallback(
    (targetId: string, color: string) => {
      if (readOnly) return;
      const cur = localRootRef.current;
      commitTree(
        updateNodeById(cur, targetId, (n) => ({ ...n, color })),
        true
      );
    },
    [readOnly, updateNodeById, commitTree]
  );

  const toggleNodeTask = useCallback(
    (targetId: string) => {
      if (readOnly) return;
      const cur = localRootRef.current;
      commitTree(
        updateNodeById(cur, targetId, (n) => ({
          ...n,
          isTask: !n.isTask,
          done: !n.isTask ? Boolean(n.done) : false,
        })),
        true
      );
    },
    [readOnly, updateNodeById, commitTree]
  );

  const toggleNodeDone = useCallback(
    (targetId: string) => {
      if (readOnly) return;
      const cur = localRootRef.current;
      commitTree(
        updateNodeById(cur, targetId, (n) => ({
          ...n,
          isTask: true,
          done: !n.done,
        })),
        true
      );
    },
    [readOnly, updateNodeById, commitTree]
  );

  const setNodeIcon = useCallback(
    (targetId: string, icon: MindMapNodeIcon) => {
      if (readOnly) return;
      const cur = localRootRef.current;
      commitTree(
        updateNodeById(cur, targetId, (n) => ({ ...n, icon })),
        true
      );
    },
    [readOnly, updateNodeById, commitTree]
  );

  const toggleCollapse = useCallback(
    (targetId: string) => {
      const cur = localRootRef.current;
      commitTree(
        updateNodeById(cur, targetId, (n) => ({
          ...n,
          collapsed: !n.collapsed,
        })),
        false
      );
    },
    [updateNodeById, commitTree]
  );

  const setLayoutMode = useCallback(
    (mode: MindMapLayoutMode) => {
      const cur = localRootRef.current;
      setBranchAddMenu(null);
      if (mode === 'outline') {
        commitTree({ ...cur, layout: 'outline' }, false);
        return;
      }
      // If unlocked and a specific non-root branch node is selected, apply the chosen layout
      // to THAT selected branch so the user can mix Tree, Org, and Radial in one mind map!
      if (!effectiveReadOnly && selectedId && selectedId !== cur.id && cur.layout !== 'outline') {
        setNodeSubtreeLayout(
          selectedId,
          mode === 'down' ? 'down' : mode === 'right' ? 'right' : 'balanced'
        );
        return;
      }
      commitTree({ ...cur, layout: mode }, false);
    },
    [commitTree, effectiveReadOnly, selectedId, setNodeSubtreeLayout]
  );

  const openBranchAddPicker = useCallback(
    (
      nodeId: string,
      side: MindMapBranchSide,
      triggerEl?: HTMLElement | null
    ) => {
      setSelectedId(nodeId);
      const vp = viewportRef.current;
      if (vp && triggerEl) {
        const vpRect = vp.getBoundingClientRect();
        const btnRect = triggerEl.getBoundingClientRect();
        setBranchAddMenu({
          nodeId,
          side,
          anchorX: Math.round(btnRect.left + btnRect.width / 2 - vpRect.left),
          anchorY: Math.round(btnRect.top + btnRect.height / 2 - vpRect.top),
        });
        return;
      }
      const pn = layout.nodes.find((item) => item.node.id === nodeId);
      if (pn) {
        const rawX =
          side === 'left'
            ? pn.x
            : side === 'right'
              ? pn.x + pn.w
              : pn.x + pn.w / 2;
        const rawY =
          side === 'up'
            ? pn.y
            : side === 'down'
              ? pn.y + pn.h
              : pn.y + pn.h / 2;
        setBranchAddMenu({
          nodeId,
          side,
          anchorX: Math.round(panRef.current.x + rawX * zoomRef.current),
          anchorY: Math.round(panRef.current.y + rawY * zoomRef.current),
        });
      } else {
        setBranchAddMenu({
          nodeId,
          side,
          anchorX: 160,
          anchorY: 140,
        });
      }
    },
    [layout.nodes]
  );

  const handleCopyMarkdown = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(serializeTreeToMarkdown(localRootRef.current));
      setCopiedMsg('Markdown copied');
      window.setTimeout(() => setCopiedMsg(null), 1600);
    } catch {
      // ignore
    }
  }, []);

  const handleExportSvg = useCallback(() => {
    const activeLayout =
      layoutMode === 'outline'
        ? computeMindMapLayout(localRootRef.current, 'balanced')
        : layout;
    const pad = 40;
    const b = activeLayout.bounds;
    const w = Math.max(300, Math.round(b.width + pad * 2));
    const h = Math.max(200, Math.round(b.height + pad * 2));
    const ox = -b.minX + pad;
    const oy = -b.minY + pad;

    const edgePaths = activeLayout.edges
      .map((e) => {
        const shifted: LayoutEdge = {
          ...e,
          sx: e.sx + ox,
          sy: e.sy + oy,
          tx: e.tx + ox,
          ty: e.ty + oy,
        };
        return `<path d="${buildBezierPath(shifted)}" fill="none" stroke="${escapeXml(
          e.color
        )}" stroke-opacity="0.7" stroke-width="${e.depth === 0 ? 2.5 : 1.75}" stroke-linecap="round" />`;
      })
      .join('\n  ');

    const nodeRects = activeLayout.nodes
      .map((pn) => {
        const rx = pn.x + ox;
        const ry = pn.y + oy;
        const accent = pn.node.color || '#059669';
        const fill = pn.depth === 0 ? accent : '#ffffff';
        const stroke = accent;
        const textFill = pn.depth === 0 ? '#ffffff' : '#0f172a';
        const label = escapeXml((pn.node.text || 'Idea').split('\n')[0]);
        return `<g>
    <rect x="${rx}" y="${ry}" width="${pn.w}" height="${pn.h}" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="${
          pn.depth === 0 ? 2 : 1.5
        }" />
    <text x="${rx + pn.w / 2}" y="${
          ry + pn.h / 2 + 4
        }" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="${
          pn.depth === 0 ? 13 : 12
        }" font-weight="${pn.depth === 0 ? 700 : 500}" fill="${textFill}">${label}</text>
  </g>`;
      })
      .join('\n  ');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="100%" height="100%" fill="#f8fafc" />
  ${edgePaths}
  ${nodeRects}
</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mindmap-${Date.now()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }, [layout, layoutMode]);

  const stats = useMemo(() => {
    let nodes = 0;
    let tasks = 0;
    let done = 0;
    const walk = (n: MindMapNode) => {
      nodes++;
      if (n.isTask) {
        tasks++;
        if (n.done) done++;
      }
      n.children.forEach(walk);
    };
    walk(localRoot);
    return {
      nodes,
      branches: localRoot.children.length,
      tasks,
      done,
    };
  }, [localRoot]);

  const selectedInfo = useMemo(
    () => findNodeAndParent(localRoot, selectedId),
    [localRoot, selectedId]
  );
  const selectedNode = selectedInfo?.node ?? localRoot;
  const selectedIsRoot = selectedNode.id === localRoot.id;
  const selectedPositioned = useMemo(
    () => layout.nodes.find((n) => n.node.id === selectedNode.id),
    [layout.nodes, selectedNode.id]
  );
  const canIndent =
    !selectedIsRoot && (selectedInfo?.index ?? 0) > 0;
  const canOutdent =
    !selectedIsRoot &&
    Boolean(selectedInfo?.parent && selectedInfo.parent.id !== localRoot.id);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const matchingIds = useMemo(() => {
    if (!normalizedSearch) return new Set<string>();
    const hits = new Set<string>();
    const walk = (n: MindMapNode) => {
      if (
        n.text.toLowerCase().includes(normalizedSearch) ||
        (n.note && n.note.toLowerCase().includes(normalizedSearch))
      ) {
        hits.add(n.id);
      }
      n.children.forEach(walk);
    };
    walk(localRoot);
    return hits;
  }, [localRoot, normalizedSearch]);

  // Center on first search match when query changes
  useEffect(() => {
    if (!normalizedSearch || matchingIds.size === 0 || layoutMode === 'outline') return;
    const firstId = Array.from(matchingIds)[0];
    const pn = layout.nodes.find((item) => item.node.id === firstId);
    const vp = viewportRef.current;
    if (pn && vp) {
      setSelectedId(firstId);
      setPan({
        x: Math.round(vp.clientWidth / 2 - (pn.x + pn.w / 2) * zoom),
        y: Math.round(vp.clientHeight / 2 - (pn.y + pn.h / 2) * zoom),
      });
    }
  }, [normalizedSearch]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard shortcuts when canvas is focused (not inside an input/textarea)
  const handleCanvasKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (editingId) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (e.key === 'Escape') {
        if (branchAddMenu) {
          e.preventDefault();
          setBranchAddMenu(null);
          return;
        }
        if (isFullscreen) {
          e.preventDefault();
          setIsFullscreen(false);
          return;
        }
      }

      if (!readOnly && e.key === 'Tab') {
        e.preventDefault();
        addChildNode(selectedId);
        return;
      }
      if (!readOnly && e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        focusNodeEditor(selectedId, false);
        return;
      }
      if (!readOnly && e.key === 'F2') {
        e.preventDefault();
        focusNodeEditor(selectedId, true);
        return;
      }
      if (!readOnly && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        deleteNodeById(selectedId);
        return;
      }
      if (!readOnly && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        moveSibling(selectedId, e.key === 'ArrowUp' ? -1 : 1);
        return;
      }

      // Spatial arrow key navigation between positioned nodes
      if (
        layoutMode !== 'outline' &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        const cur = layout.nodes.find((n) => n.node.id === selectedId);
        if (!cur) return;
        e.preventDefault();
        const curCx = cur.x + cur.w / 2;
        const curCy = cur.y + cur.h / 2;
        let bestId: string | null = null;
        let bestScore = Infinity;

        for (const cand of layout.nodes) {
          if (cand.node.id === selectedId) continue;
          const dx = cand.x + cand.w / 2 - curCx;
          const dy = cand.y + cand.h / 2 - curCy;
          let valid = false;
          let score = Infinity;
          if (e.key === 'ArrowRight' && dx > 12) {
            valid = true;
            score = dx + Math.abs(dy) * 2.2;
          } else if (e.key === 'ArrowLeft' && dx < -12) {
            valid = true;
            score = -dx + Math.abs(dy) * 2.2;
          } else if (e.key === 'ArrowDown' && dy > 10) {
            valid = true;
            score = dy + Math.abs(dx) * 2.2;
          } else if (e.key === 'ArrowUp' && dy < -10) {
            valid = true;
            score = -dy + Math.abs(dx) * 2.2;
          }
          if (valid && score < bestScore) {
            bestScore = score;
            bestId = cand.node.id;
          }
        }
        if (bestId) setSelectedId(bestId);
      }
    },
    [
      editingId,
      readOnly,
      branchAddMenu,
      isFullscreen,
      selectedId,
      layoutMode,
      layout.nodes,
      handleUndo,
      handleRedo,
      addChildNode,
      focusNodeEditor,
      deleteNodeById,
      moveSibling,
    ]
  );

  // Canvas Pan handler (supports mouse & touch pointer dragging anywhere on viewport)
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('[data-mm-add-menu]')) {
      return;
    }
    if ((e.target as HTMLElement | null)?.closest('button, textarea, input, select')) {
      return;
    }
    if ((e.target as HTMLElement | null)?.closest('[data-mm-node-id]')) {
      return;
    }
    setBranchAddMenu(null);
    setEditingId(null);
    setEditingNoteOpen(false);
    const startX = e.clientX;
    const startY = e.clientY;
    const startPanX = panRef.current.x;
    const startPanY = panRef.current.y;
    const pointerId = e.pointerId;
    const targetEl = e.currentTarget;
    try {
      targetEl.setPointerCapture(pointerId);
    } catch {
      // ignore if unsupported
    }
    setIsPanning(true);

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      setPan({
        x: Math.round(startPanX + (ev.clientX - startX)),
        y: Math.round(startPanY + (ev.clientY - startY)),
      });
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      setIsPanning(false);
      try {
        targetEl.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Explicit Touch Pan & Pinch-Zoom handler for smartphones so swiping anywhere pans smoothly
  const handleViewportTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement | null)?.closest('[data-mm-add-menu]')) {
      return;
    }
    if ((e.target as HTMLElement | null)?.closest('button, textarea, input, select')) {
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchPanRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
        pinchDist: null,
        startZoom: zoomRef.current,
      };
    } else if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchPanRef.current = {
        startX: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        startY: (e.touches[0].clientY + e.touches[1].clientY) / 2,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
        pinchDist: Math.max(20, Math.hypot(dx, dy)),
        startZoom: zoomRef.current,
      };
    }
  };

  const handleViewportTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const tp = touchPanRef.current;
    if (!tp) return;
    if (dragState) return;

    if (e.touches.length === 1 && tp.pinchDist === null) {
      const t = e.touches[0];
      const dx = t.clientX - tp.startX;
      const dy = t.clientY - tp.startY;
      if (Math.hypot(dx, dy) > 2) {
        setBranchAddMenu(null);
        setIsPanning(true);
        setPan({
          x: Math.round(tp.startPanX + dx),
          y: Math.round(tp.startPanY + dy),
        });
      }
    } else if (e.touches.length === 2 && tp.pinchDist) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.max(20, Math.hypot(dx, dy));
      const scale = dist / tp.pinchDist;
      const nextZoom = Math.max(
        0.4,
        Math.min(1.8, Number((tp.startZoom * scale).toFixed(2)))
      );
      setZoom(nextZoom);
    }
  };

  const handleViewportTouchEnd = () => {
    touchPanRef.current = null;
    setIsPanning(false);
  };

  const detectDropSideOnElement = (
    hitEl: HTMLElement,
    clientX: number,
    clientY: number
  ): MindMapBranchSide => {
    const rect = hitEl.getBoundingClientRect();
    const relX = (clientX - (rect.left + rect.width / 2)) / Math.max(1, rect.width / 2);
    const relY = (clientY - (rect.top + rect.height / 2)) / Math.max(1, rect.height / 2);
    if (Math.abs(relY) > Math.abs(relX) * 1.15) {
      return relY > 0 ? 'down' : 'up';
    }
    return relX < 0 ? 'left' : 'right';
  };

  // Node Pointer Down
  const handleNodePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    pn: PositionedNode
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button, textarea, input, select')) {
      return;
    }
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startPanX = panRef.current.x;
    const startPanY = panRef.current.y;
    const isRoot = pn.depth === 0;
    const shouldPanOnDrag =
      effectiveReadOnly || isRoot || e.pointerType === 'touch';
    let moved = false;
    let draggingNode = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const dist = Math.hypot(dx, dy);

      if (shouldPanOnDrag) {
        if (dist > 4) {
          moved = true;
          setBranchAddMenu(null);
          setIsPanning(true);
          setPan({
            x: Math.round(startPanX + dx),
            y: Math.round(startPanY + dy),
          });
        }
        return;
      }

      if (!draggingNode && dist > 6) {
        draggingNode = true;
        moved = true;
        setBranchAddMenu(null);
        setEditingId(null);
      }
      if (draggingNode) {
        const hitEl = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest<HTMLElement>('[data-mm-node-id]');
        const hitId = hitEl?.dataset.mmNodeId ?? null;
        let validDropId: string | null = null;
        let dropSide: MindMapBranchSide | null = null;

        if (hitId && hitId !== pn.node.id && !isDescendantOf(pn.node, hitId)) {
          validDropId = hitId;
          if (hitEl) {
            dropSide = detectDropSideOnElement(hitEl, ev.clientX, ev.clientY);
          }
        }
        setDragState({
          nodeId: pn.node.id,
          label: pn.node.text || 'Topic',
          color: pn.node.color || '#059669',
          clientX: ev.clientX,
          clientY: ev.clientY,
          dropTargetId: validDropId,
          dropSide,
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setIsPanning(false);

      if (draggingNode) {
        const hitEl = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest<HTMLElement>('[data-mm-node-id]');
        const hitId = hitEl?.dataset.mmNodeId ?? null;
        if (hitId && hitId !== pn.node.id && !isDescendantOf(pn.node, hitId)) {
          const side = hitEl
            ? detectDropSideOnElement(hitEl, ev.clientX, ev.clientY)
            : null;
          reparentNode(pn.node.id, hitId, side);
        }
        setDragState(null);
      } else if (!moved) {
        setSelectedId(pn.node.id);
        setBranchAddMenu(null);
        setEditingNoteOpen(false);
        if (!effectiveReadOnly) {
          focusNodeEditor(
            pn.node.id,
            pn.node.text === 'New branch' ||
              pn.node.text === 'New topic' ||
              pn.node.text === 'Sub-topic' ||
              pn.node.text === 'Sub-topic 1' ||
              pn.node.text === 'Sub-topic 2'
          );
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Wheel Zoom (Ctrl/Cmd + Wheel inside note, or regular wheel in fullscreen)
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (layoutMode === 'outline') return;
    if (!e.ctrlKey && !e.metaKey && !isFullscreen) return;
    e.preventDefault();
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const delta = e.deltaY < 0 ? 1.1 : 0.91;
    const nextZoom = Math.max(0.4, Math.min(1.8, Number((zoom * delta).toFixed(2))));
    const ratio = nextZoom / zoom;
    setPan({
      x: Math.round(mx - (mx - pan.x) * ratio),
      y: Math.round(my - (my - pan.y) * ratio),
    });
    setZoom(nextZoom);
  };

  const renderOutlineBranch = (
    node: MindMapNode,
    depth: number,
    isLast: boolean,
    idxInParent: number
  ) => {
    const isRoot = depth === 0;
    const isSelected = selectedId === node.id;
    const accent = node.color || '#059669';
    const hasChildren = node.children.length > 0;
    const isMatch = matchingIds.has(node.id);

    return (
      <div
        key={node.id}
        className={`relative flex flex-col ${isRoot ? '' : 'pl-6 pt-1.5'}`}
      >
        {!isRoot && (
          <>
            <span
              aria-hidden="true"
              style={{ borderColor: `${accent}55` }}
              className="absolute left-2 top-0 w-4 border-l-2 border-b-2 rounded-bl-lg h-5 pointer-events-none"
            />
            {!isLast && (
              <span
                aria-hidden="true"
                style={{ borderColor: `${accent}30` }}
                className="absolute left-2 top-4 bottom-0 border-l-2 pointer-events-none"
              />
            )}
          </>
        )}

        <div className="inline-flex items-center gap-1.5 group/ol flex-wrap">
          <div
            onClick={() => setSelectedId(node.id)}
            style={{
              borderColor: isSelected ? accent : `${accent}45`,
              backgroundColor: isRoot ? `${accent}14` : undefined,
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors ${
              isRoot
                ? 'font-semibold text-[13px]'
                : 'bg-white dark:bg-slate-900 text-xs font-medium'
            } ${isSelected ? 'ring-2 ring-emerald-500/35' : ''} ${
              isMatch ? 'ring-2 ring-amber-400 bg-amber-50/70 dark:bg-amber-950/40' : ''
            }`}
          >
            {node.isTask && (
              <button
                type="button"
                disabled={readOnly}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleNodeDone(node.id);
                }}
                className="text-slate-500 hover:text-emerald-600 shrink-0"
              >
                {node.done ? (
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Square className="w-3.5 h-3.5" />
                )}
              </button>
            )}
            <span
              style={{ backgroundColor: accent }}
              className="w-2 h-2 rounded-full shrink-0"
            />
            {renderNodeGlyph(node.icon, accent)}
            <input
              ref={(el) => {
                if (el) outlineInputRefs.current.set(node.id, el);
                else outlineInputRefs.current.delete(node.id);
              }}
              type="text"
              readOnly={readOnly}
              value={node.text}
              onFocus={() => {
                setSelectedId(node.id);
                textCommitUndoArmedRef.current = node.id;
              }}
              onChange={(e) => {
                const shouldPush = textCommitUndoArmedRef.current === node.id;
                textCommitUndoArmedRef.current = null;
                commitTree(
                  updateNodeById(localRootRef.current, node.id, (n) => ({
                    ...n,
                    text: e.target.value,
                  })),
                  shouldPush
                );
              }}
              onKeyDown={(e) => {
                if (readOnly) return;
                if (e.key === 'Tab' && !e.shiftKey) {
                  e.preventDefault();
                  addChildNode(node.id);
                } else if (e.key === 'Tab' && e.shiftKey && !isRoot) {
                  e.preventDefault();
                  outdentNode(node.id);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  addSiblingNode(node.id, e.shiftKey ? 'before' : 'after');
                } else if (
                  (e.key === 'Backspace' || e.key === 'Delete') &&
                  !node.text &&
                  !isRoot
                ) {
                  e.preventDefault();
                  deleteNodeById(node.id);
                }
              }}
              placeholder="Idea…"
              style={{
                width: `${Math.max(8, Math.min(34, (node.text || '').length + 2))}ch`,
              }}
              className={`bg-transparent border-none outline-none text-slate-800 dark:text-slate-100 min-w-[70px] max-w-[300px] ${
                node.isTask && node.done ? 'line-through opacity-60' : ''
              }`}
            />
            {hasChildren && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCollapse(node.id);
                }}
                className="h-4 px-1 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-0.5 tabular-nums"
              >
                {node.collapsed ? (
                  <>
                    <ChevronRight className="w-2.5 h-2.5" />
                    <span>{countHiddenDescendants(node)}</span>
                  </>
                ) : (
                  <ChevronDown className="w-2.5 h-2.5" />
                )}
              </button>
            )}
          </div>

          {!readOnly && (
            <div
              className={`inline-flex items-center gap-0.5 transition-opacity ${
                isSelected ? 'opacity-100' : 'opacity-0 group-hover/ol:opacity-100'
              }`}
            >
              <button
                type="button"
                onClick={() => addChildNode(node.id)}
                title="Add child (Tab)"
                className="h-6 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-0.5 whitespace-nowrap"
              >
                <Plus className="w-2.5 h-2.5" />
                <span>Child</span>
              </button>
              {!isRoot && (
                <>
                  <button
                    type="button"
                    onClick={() => addSiblingNode(node.id, 'after')}
                    title="Add sibling below (Enter)"
                    className="h-6 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-blue-50 text-[10px] font-medium text-blue-700 dark:text-blue-300 inline-flex items-center gap-0.5 whitespace-nowrap"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>Sibling</span>
                  </button>
                  {idxInParent > 0 && (
                    <button
                      type="button"
                      onClick={() => moveSibling(node.id, -1)}
                      title="Move up"
                      className="w-6 h-6 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteNodeById(node.id)}
                    title="Delete node"
                    className="w-6 h-6 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-400 hover:text-rose-600 flex items-center justify-center"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {node.note?.trim() && (
          <div className="pl-3 pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {node.note}
          </div>
        )}

        {hasChildren && !node.collapsed && (
          <div className="flex flex-col">
            {node.children.map((ch, idx) =>
              renderOutlineBranch(ch, depth + 1, idx === node.children.length - 1, idx)
            )}
          </div>
        )}
      </div>
    );
  };

  const renderQuickAddHandle = (
    title: string,
    posClass: string,
    nodeId: string,
    side: MindMapBranchSide,
    alwaysVisible = false
  ) => {
    const isActiveMenu =
      branchAddMenu?.nodeId === nodeId && branchAddMenu?.side === side;
    return (
      <button
        type="button"
        title={title}
        aria-label={title}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          if (isActiveMenu) {
            setBranchAddMenu(null);
          } else {
            openBranchAddPicker(nodeId, side, e.currentTarget);
          }
        }}
        className={`absolute ${posClass} w-5 h-5 rounded-full border shadow-xs flex items-center justify-center transition-all z-20 ${
          isActiveMenu
            ? 'bg-emerald-600 text-white border-emerald-600 scale-110 opacity-100 ring-2 ring-emerald-400/50'
            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 dark:hover:bg-emerald-500'
        } ${
          alwaysVisible || isActiveMenu
            ? 'opacity-90 group-hover/mm:opacity-100'
            : 'opacity-0 group-hover/mm:opacity-100'
        }`}
      >
        <Plus className="w-3 h-3 stroke-[2.5]" />
      </button>
    );
  };

  const renderMiniStructureIcon = (flow: MindMapSubtreeFlow) => {
    switch (flow) {
      case 'down':
        return (
          <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" fill="none">
            <rect x="9" y="1.5" width="10" height="5" rx="1.5" fill="currentColor" opacity="0.9" />
            <path d="M14 6.5V10.5M6 10.5H22M6 10.5V13M14 10.5V13M22 10.5V13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <rect x="2" y="13" width="7" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
            <rect x="10.5" y="13" width="7" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
            <rect x="19" y="13" width="7" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        );
      case 'right':
        return (
          <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" fill="none">
            <rect x="2" y="7" width="8" height="6" rx="1.5" fill="currentColor" opacity="0.9" />
            <path d="M10 10H14M14 4.5V15.5M14 4.5H17.5M14 10H17.5M14 15.5H17.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <rect x="17.5" y="2" width="8.5" height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
            <rect x="17.5" y="7.75" width="8.5" height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
            <rect x="17.5" y="13.5" width="8.5" height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        );
      case 'left':
        return (
          <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" fill="none">
            <rect x="18" y="7" width="8" height="6" rx="1.5" fill="currentColor" opacity="0.9" />
            <path d="M18 10H14M14 4.5V15.5M14 4.5H10.5M14 10H10.5M14 15.5H10.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <rect x="2" y="2" width="8.5" height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
            <rect x="2" y="7.75" width="8.5" height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
            <rect x="2" y="13.5" width="8.5" height="4.5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        );
      case 'up':
        return (
          <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" fill="none">
            <rect x="9" y="13.5" width="10" height="5" rx="1.5" fill="currentColor" opacity="0.9" />
            <path d="M14 13.5V9.5M6 9.5H22M6 9.5V7M14 9.5V7M22 9.5V7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <rect x="2" y="2" width="7" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
            <rect x="10.5" y="2" width="7" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
            <rect x="19" y="2" width="7" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        );
      case 'balanced':
      default:
        return (
          <svg viewBox="0 0 28 20" className="w-7 h-5 shrink-0" fill="none">
            <rect x="10" y="7" width="8" height="6" rx="1.5" fill="currentColor" opacity="0.9" />
            <path d="M10 10H7.5M7.5 5V15M7.5 5H6M7.5 15H6M18 10H20.5M20.5 5V15M20.5 5H22M20.5 15H22" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            <rect x="1" y="2.5" width="5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.2" />
            <rect x="1" y="13" width="5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.2" />
            <rect x="22" y="2.5" width="5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.2" />
            <rect x="22" y="13" width="5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        );
    }
  };

  const canvasShell = (
    <div
      tabIndex={0}
      onKeyDown={handleCanvasKeyDown}
      data-no-drawer-swipe="true"
      className={`${
        isFullscreen
          ? 'fixed inset-3 sm:inset-5 z-50 shadow-2xl flex flex-col'
          : 'my-1.5 relative flex flex-col'
      } rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden outline-none`}
    >
      {/* Crisp Single-Row Top Toolbar */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/75 flex items-center justify-between gap-2 flex-wrap shrink-0">
        {/* Left: Brand Title + Quiet Unboxed Typographic Metadata */}
        <div className="flex items-center gap-2 min-w-0">
          <GitFork className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            Mind Map
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            {stats.nodes} {stats.nodes === 1 ? 'node' : 'nodes'}
            {stats.branches > 0 ? ` · ${stats.branches} branches` : ''}
            {stats.tasks > 0 ? ` · ${stats.done}/${stats.tasks} done` : ''}
          </span>
          {copiedMsg && (
            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
              · {copiedMsg}
            </span>
          )}
        </div>

        {/* Center / Right Controls */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Segmented Layout Mode Selector */}
          <div
            role="tablist"
            aria-label="Mind map layout"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800"
          >
            {(
              [
                {
                  id: 'balanced',
                  label: 'Radial',
                  icon: Network,
                  tip:
                    !effectiveReadOnly && !selectedIsRoot
                      ? 'Set selected branch to Split Radial layout'
                      : 'Multi-directional Radial / Hybrid mind map',
                },
                {
                  id: 'right',
                  label: 'Tree',
                  icon: Workflow,
                  tip:
                    !effectiveReadOnly && !selectedIsRoot
                      ? 'Set selected branch to Right Tree layout'
                      : 'Left-to-right logic tree',
                },
                {
                  id: 'down',
                  label: 'Org',
                  icon: GitFork,
                  tip:
                    !effectiveReadOnly && !selectedIsRoot
                      ? 'Set selected branch to Top-Down Org layout'
                      : 'Top-down hierarchy',
                },
                {
                  id: 'outline',
                  label: 'Outline',
                  icon: ListTree,
                  tip: 'Structured outliner',
                },
              ] as const
            ).map((opt) => {
              const IconComp = opt.icon;
              const active =
                opt.id === 'outline'
                  ? layoutMode === 'outline'
                  : layoutMode !== 'outline' &&
                    (!selectedIsRoot && selectedNode.subtreeLayout
                      ? selectedNode.subtreeLayout === opt.id
                      : layoutMode === opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={opt.tip}
                  onClick={() => setLayoutMode(opt.id)}
                  className={`h-6 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <IconComp className="w-3 h-3" />
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search Toggle */}
          <button
            type="button"
            title="Search nodes"
            onClick={() => setSearchOpen((v) => !v)}
            className={`h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              searchOpen
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          {/* Expand / Collapse All */}
          <button
            type="button"
            title="Expand all branches"
            onClick={() => toggleCollapseAll(false)}
            className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
          >
            <ChevronsUpDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Collapse sub-branches"
            onClick={() => toggleCollapseAll(true)}
            className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
          >
            <ChevronsDownUp className="w-3.5 h-3.5" />
          </button>

          {/* Undo / Redo (when unlocked) */}
          {!effectiveReadOnly && (
            <div className="inline-flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-800 pl-1.5">
              <button
                type="button"
                disabled={historyPast.length === 0}
                title="Undo (Ctrl+Z)"
                onClick={handleUndo}
                className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 disabled:opacity-30 flex items-center justify-center shrink-0"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={historyFuture.length === 0}
                title="Redo (Ctrl+Y)"
                onClick={handleRedo}
                className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 disabled:opacity-30 flex items-center justify-center shrink-0"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Zoom & Fit Controls */}
          {layoutMode !== 'outline' && (
            <div className="inline-flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-800 pl-1.5">
              <button
                type="button"
                title="Zoom out"
                onClick={() =>
                  setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))
                }
                className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Reset zoom to 100%"
                onClick={() => setZoom(1)}
                className="h-7 px-1.5 rounded-lg text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                title="Zoom in"
                onClick={() =>
                  setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))
                }
                className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Fit entire mind map in view"
                onClick={() => fitView(layout)}
                className="h-7 px-2 rounded-lg text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Fit</span>
              </button>
            </div>
          )}

          {/* Export / Fullscreen / Edit-Lock Toggle */}
          <div className="inline-flex items-center gap-1 border-l border-slate-200 dark:border-slate-800 pl-1.5">
            <button
              type="button"
              title="Copy outline as Markdown"
              onClick={handleCopyMarkdown}
              className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Export SVG diagram"
              onClick={handleExportSvg}
              className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Expand fullscreen'}
              onClick={() => setIsFullscreen((v) => !v)}
              className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
            {!effectiveReadOnly && (
              <button
                type="button"
                title="Reset to starter mind map"
                onClick={() => {
                  setBranchAddMenu(null);
                  commitTree(createDefaultMindMapRoot(), true);
                  setSelectedId('root');
                  setEditingId(null);
                  window.requestAnimationFrame(() =>
                    fitView(
                      computeMindMapLayout(
                        createDefaultMindMapRoot(),
                        layoutMode === 'outline' ? 'balanced' : layoutMode
                      )
                    )
                  );
                }}
                className="w-7 h-7 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  setIsEditLocked((prev) => {
                    const next = !prev;
                    if (next) {
                      setBranchAddMenu(null);
                      setEditingId(null);
                      setEditingNoteOpen(false);
                    }
                    return next;
                  });
                }}
                title={
                  isEditLocked
                    ? 'Mind Map is edit-locked (swipe anywhere to pan) — tap to unlock node editing'
                    : 'Lock Mind Map editing controls'
                }
                className={`h-7 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors ${
                  isEditLocked
                    ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                    : 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {isEditLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span className="hidden sm:inline">Locked</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="hidden sm:inline">Unlocked</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Inline Search Strip (only when toggled open) */}
      {searchOpen && (
        <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center gap-2 shrink-0">
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Find node or note text…"
            className="flex-1 bg-transparent text-xs text-slate-800 dark:text-slate-100 outline-none placeholder:text-slate-400"
          />
          {normalizedSearch && (
            <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
              {matchingIds.size} {matchingIds.size === 1 ? 'match' : 'matches'}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSearchOpen(false);
            }}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Mind Map Viewport */}
      {layoutMode === 'outline' ? (
        <div
          className={`overflow-auto p-4 ${
            isFullscreen ? 'flex-1' : 'min-h-[300px] max-h-[480px]'
          }`}
        >
          {renderOutlineBranch(localRoot, 0, true, 0)}
        </div>
      ) : (
        <div
          ref={viewportRef}
          data-no-drawer-swipe="true"
          onPointerDown={handleViewportPointerDown}
          onTouchStart={handleViewportTouchStart}
          onTouchMove={handleViewportTouchMove}
          onTouchEnd={handleViewportTouchEnd}
          onTouchCancel={handleViewportTouchEnd}
          onWheel={handleWheel}
          style={{
            touchAction: 'none',
            WebkitUserSelect: 'none',
            backgroundImage:
              'radial-gradient(circle, rgba(148, 163, 184, 0.35) 1px, transparent 1px)',
            backgroundSize: `${Math.max(12, Math.round(20 * zoom))}px ${Math.max(
              12,
              Math.round(20 * zoom)
            )}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
          className={`relative overflow-hidden select-none touch-none ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          } ${isFullscreen ? 'flex-1' : 'h-[390px] sm:h-[430px]'}`}
        >
          {/* Transformed 1:1 SVG Edges + Interactive Nodes Stage */}
          <div
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
            className="absolute inset-0 will-change-transform"
          >
            {/* Bezier Connectors Layer */}
            <svg
              overflow="visible"
              className="absolute top-0 left-0 w-px h-px pointer-events-none overflow-visible"
            >
              {layout.edges.map((e) => {
                const isSelectedBranch =
                  e.toNodeId === selectedId || e.fromNodeId === selectedId;
                return (
                  <path
                    key={e.id}
                    d={buildBezierPath(e)}
                    fill="none"
                    stroke={e.color}
                    strokeWidth={
                      isSelectedBranch
                        ? e.depth === 0
                          ? 3
                          : 2.25
                        : e.depth === 0
                          ? 2.4
                          : 1.75
                    }
                    strokeOpacity={isSelectedBranch ? 0.95 : 0.65}
                    strokeLinecap="round"
                  />
                );
              })}
            </svg>

            {/* Positioned Nodes Layer */}
            {layout.nodes.map((pn) => {
              const isRoot = pn.depth === 0;
              const isSelected = selectedId === pn.node.id;
              const isEditing = !readOnly && editingId === pn.node.id;
              const accent = pn.node.color || '#059669';
              const isMatch = matchingIds.has(pn.node.id);
              const isDropTarget = dragState?.dropTargetId === pn.node.id;
              const isBeingDragged = dragState?.nodeId === pn.node.id;

              // Determine which single edge has the incoming wire from parent so we show
              // directional + handles on all open edges of the node!
              const incomingBlockedEdge: MindMapBranchSide | null = isRoot
                ? null
                : pn.side === 'right'
                  ? 'left'
                  : pn.side === 'left'
                    ? 'right'
                    : pn.side === 'down'
                      ? 'up'
                      : pn.side === 'up'
                        ? 'down'
                        : null;

              const showHandlesAlways = isRoot || isSelected;

              return (
                <div
                  key={pn.node.id}
                  data-mm-node-id={pn.node.id}
                  onPointerDown={(e) => handleNodePointerDown(e, pn)}
                  style={{
                    left: `${pn.x}px`,
                    top: `${pn.y}px`,
                    width: `${pn.w}px`,
                    minHeight: `${pn.h}px`,
                    backgroundColor: isRoot ? accent : undefined,
                    borderColor: isDropTarget
                      ? '#10b981'
                      : isSelected
                        ? accent
                        : isRoot
                          ? accent
                          : `${accent}66`,
                  }}
                  className={`group/mm absolute rounded-xl border px-3 py-1.5 flex flex-col justify-center transition-shadow ${
                    isRoot
                      ? 'text-white shadow-sm font-semibold text-[13px]'
                      : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs text-xs font-medium cursor-pointer'
                  } ${
                    isSelected
                      ? 'ring-2 ring-offset-2 ring-emerald-500/40 dark:ring-offset-slate-950 z-10'
                      : 'hover:shadow-sm'
                  } ${
                    isMatch
                      ? 'ring-2 ring-amber-400 bg-amber-50 dark:bg-amber-950/60'
                      : ''
                  } ${
                    isDropTarget
                      ? 'ring-2 ring-emerald-500 scale-[1.03] z-20'
                      : ''
                  } ${isBeingDragged ? 'opacity-45' : ''}`}
                >
                  {/* 4-Way Directional Quick-Add Handles (Left, Right, Below, Above) */}
                  {!effectiveReadOnly && (
                    <>
                      {incomingBlockedEdge !== 'left' &&
                        renderQuickAddHandle(
                          'Add branch on Left (choose Tree / Org style)',
                          '-left-3.5 top-1/2 -translate-y-1/2',
                          pn.node.id,
                          'left',
                          showHandlesAlways
                        )}
                      {incomingBlockedEdge !== 'right' &&
                        renderQuickAddHandle(
                          'Add branch on Right (choose Tree / Org style)',
                          '-right-3.5 top-1/2 -translate-y-1/2',
                          pn.node.id,
                          'right',
                          showHandlesAlways
                        )}
                      {incomingBlockedEdge !== 'down' &&
                        renderQuickAddHandle(
                          'Add branch Below (choose Org / Tree style)',
                          'left-1/2 -translate-x-1/2 -bottom-3.5',
                          pn.node.id,
                          'down',
                          showHandlesAlways
                        )}
                      {incomingBlockedEdge !== 'up' &&
                        renderQuickAddHandle(
                          'Add branch Above (choose Org / Tree style)',
                          'left-1/2 -translate-x-1/2 -top-3.5',
                          pn.node.id,
                          'up',
                          showHandlesAlways
                        )}
                    </>
                  )}

                  {/* Drop Target Hint */}
                  {isDropTarget && dragState?.dropSide && (
                    <span className="absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold whitespace-nowrap shadow-xs pointer-events-none capitalize">
                      Attach {dragState.dropSide === 'down' ? 'Below' : dragState.dropSide === 'up' ? 'Above' : dragState.dropSide}
                    </span>
                  )}

                  {/* Inner Node Row */}
                  <div className="flex items-center gap-1.5 min-w-0">
                    {pn.node.isTask && (
                      <button
                        type="button"
                        disabled={readOnly}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleNodeDone(pn.node.id);
                        }}
                        className={`shrink-0 ${
                          isRoot
                            ? 'text-white/90 hover:text-white'
                            : 'text-slate-400 hover:text-emerald-600'
                        }`}
                      >
                        {pn.node.done ? (
                          <CheckSquare className="w-3.5 h-3.5" />
                        ) : (
                          <Square className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}

                    {renderNodeGlyph(
                      pn.node.icon,
                      isRoot ? '#ffffff' : accent
                    )}

                    {isEditing ? (
                      <textarea
                        ref={(el) => {
                          if (el) inputRefs.current.set(pn.node.id, el);
                          else inputRefs.current.delete(pn.node.id);
                        }}
                        rows={Math.min(4, Math.max(1, (pn.node.text || '').split('\n').length))}
                        value={pn.node.text}
                        onPointerDown={(e) => e.stopPropagation()}
                        onFocus={() => {
                          textCommitUndoArmedRef.current = pn.node.id;
                        }}
                        onBlur={() => {
                          setEditingId((cur) =>
                            cur === pn.node.id ? null : cur
                          );
                        }}
                        onChange={(e) => {
                          const shouldPush =
                            textCommitUndoArmedRef.current === pn.node.id;
                          textCommitUndoArmedRef.current = null;
                          commitTree(
                            updateNodeById(
                              localRootRef.current,
                              pn.node.id,
                              (n) => ({ ...n, text: e.target.value })
                            ),
                            shouldPush
                          );
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Tab' && !e.shiftKey) {
                            e.preventDefault();
                            addChildNode(pn.node.id);
                          } else if (e.key === 'Tab' && e.shiftKey && !isRoot) {
                            e.preventDefault();
                            outdentNode(pn.node.id);
                          } else if (e.key === 'Enter' && !e.altKey) {
                            e.preventDefault();
                            addSiblingNode(
                              pn.node.id,
                              e.shiftKey ? 'before' : 'after'
                            );
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingId(null);
                          } else if (
                            (e.key === 'Backspace' || e.key === 'Delete') &&
                            !pn.node.text &&
                            !isRoot
                          ) {
                            e.preventDefault();
                            deleteNodeById(pn.node.id);
                          }
                        }}
                        placeholder="Idea…"
                        className={`w-full resize-none bg-transparent border-none outline-none leading-snug text-center ${
                          isRoot
                            ? 'text-white placeholder:text-white/60 text-[13px] font-semibold'
                            : 'text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs font-medium'
                        }`}
                      />
                    ) : (
                      <span
                        className={`flex-1 leading-snug break-words text-center ${
                          pn.node.isTask && pn.node.done
                            ? 'line-through opacity-60'
                            : ''
                        }`}
                      >
                        {pn.node.text || 'Untitled'}
                      </span>
                    )}

                    {/* Collapse / Expand Node Chip */}
                    {pn.hasChildren && (
                      <button
                        type="button"
                        title={
                          pn.node.collapsed
                            ? `Expand ${pn.hiddenCount} hidden nodes`
                            : 'Collapse branch'
                        }
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCollapse(pn.node.id);
                        }}
                        className={`h-4 px-1 rounded text-[10px] font-bold tabular-nums inline-flex items-center gap-0.5 shrink-0 transition-colors ${
                          isRoot
                            ? 'bg-white/20 hover:bg-white/30 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {pn.node.collapsed ? (
                          <span>+{pn.hiddenCount}</span>
                        ) : (
                          <ChevronDown className="w-2.5 h-2.5" />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Optional Quiet Node Subtitle / Note */}
                  {pn.node.note?.trim() && (
                    <div
                      className={`mt-0.5 text-[10px] leading-tight text-center truncate ${
                        isRoot
                          ? 'text-white/80'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {pn.node.note}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Unscaled Viewport-Clamped Branch Style & Direction Picker Popover */}
          {!effectiveReadOnly &&
            branchAddMenu &&
            (() => {
              const vpW = viewportRef.current?.clientWidth || 360;
              const vpH = viewportRef.current?.clientHeight || 390;
              const menuW = Math.min(288, vpW - 16);
              const menuH = 258;
              const targetNode =
                findNodeAndParent(localRoot, branchAddMenu.nodeId)?.node ??
                localRoot;
              const isTargetRoot = targetNode.id === localRoot.id;
              const sideLabel =
                branchAddMenu.side === 'down'
                  ? 'Below'
                  : branchAddMenu.side === 'up'
                    ? 'Above'
                    : branchAddMenu.side === 'left'
                      ? 'Left'
                      : 'Right';

              const rawLeft = branchAddMenu.anchorX - menuW / 2;
              const clampedLeft = Math.max(
                8,
                Math.min(vpW - menuW - 8, rawLeft)
              );
              const preferBelowY = branchAddMenu.anchorY + 14;
              const preferAboveY = branchAddMenu.anchorY - menuH - 14;
              const clampedTop =
                preferBelowY + menuH <= vpH - 8
                  ? Math.max(8, preferBelowY)
                  : preferAboveY >= 8
                    ? preferAboveY
                    : Math.max(8, Math.min(vpH - menuH - 8, preferBelowY));

              const styleOptions: {
                flow: MindMapSubtreeFlow;
                title: string;
                sub: string;
                recommended?: boolean;
              }[] = [
                {
                  flow: 'down',
                  title: 'Org Down ↓',
                  sub: 'Top-down branches',
                  recommended: branchAddMenu.side === 'down',
                },
                {
                  flow: 'right',
                  title: 'Tree Right →',
                  sub: 'Left-to-right tree',
                  recommended: branchAddMenu.side === 'right',
                },
                {
                  flow: 'left',
                  title: 'Tree Left ←',
                  sub: 'Right-to-left tree',
                  recommended: branchAddMenu.side === 'left',
                },
                {
                  flow: 'up',
                  title: 'Org Up ↑',
                  sub: 'Bottom-up branches',
                  recommended: branchAddMenu.side === 'up',
                },
                {
                  flow: 'balanced',
                  title: 'Split Both ↔',
                  sub: 'Left & right split',
                },
              ];

              return (
                <div
                  data-mm-add-menu="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  style={{
                    left: `${clampedLeft}px`,
                    top: `${clampedTop}px`,
                    width: `${menuW}px`,
                  }}
                  className="absolute z-40 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/98 dark:bg-slate-900/98 shadow-xl p-2.5 flex flex-col gap-2 backdrop-blur-xs"
                >
                  {/* Header + 1 Node vs Starter Tree toggle */}
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold whitespace-nowrap">
                        + Add {sideLabel}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                        {targetNode.text || 'Node'}
                      </span>
                    </div>

                    <div className="inline-flex items-center gap-1 shrink-0">
                      <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setStarterTreeMode(false)}
                          className={`px-1.5 py-0.5 rounded-md transition-colors ${
                            !starterTreeMode
                              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-2xs'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          1 Node
                        </button>
                        <button
                          type="button"
                          onClick={() => setStarterTreeMode(true)}
                          className={`px-1.5 py-0.5 rounded-md transition-colors ${
                            starterTreeMode
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          +Subtree
                        </button>
                      </div>
                      <button
                        type="button"
                        aria-label="Close branch menu"
                        onClick={() => setBranchAddMenu(null)}
                        className="w-5 h-5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Direction Switcher Pills inside Popup (Left / Right / Below / Above) */}
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { id: 'left', label: '← Left' },
                        { id: 'right', label: 'Right →' },
                        { id: 'down', label: '↓ Below' },
                        { id: 'up', label: '↑ Above' },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() =>
                          setBranchAddMenu((prev) =>
                            prev ? { ...prev, side: d.id } : null
                          )
                        }
                        className={`h-6 rounded-lg text-[10.5px] font-semibold transition-colors ${
                          branchAddMenu.side === d.id
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>

                  {/* Visual Branch Structure Grid */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {styleOptions.map((opt) => (
                      <button
                        key={opt.flow}
                        type="button"
                        onClick={() =>
                          addChildNode(
                            branchAddMenu.nodeId,
                            branchAddMenu.side,
                            opt.flow,
                            starterTreeMode
                          )
                        }
                        className={`group/opt p-1.5 rounded-xl border text-left flex items-center gap-2 transition-all active:scale-[0.98] ${
                          opt.recommended
                            ? 'border-emerald-500/60 bg-emerald-50/50 dark:bg-emerald-950/30 hover:bg-emerald-50 dark:hover:bg-emerald-950/60'
                            : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 hover:border-emerald-400 hover:bg-emerald-50/30 dark:hover:bg-slate-800'
                        } ${opt.flow === 'balanced' ? 'col-span-2' : ''}`}
                      >
                        <span className="text-emerald-600 dark:text-emerald-400 shrink-0">
                          {renderMiniStructureIcon(opt.flow)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                            {opt.title}
                          </div>
                          <div className="text-[9.5px] text-slate-500 dark:text-slate-400 truncate">
                            {opt.sub}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Optional Add Sibling Shortcut for Non-Root Nodes */}
                  {!isTargetRoot && (
                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          addSiblingNode(
                            branchAddMenu.nodeId,
                            branchAddMenu.side === 'up' ||
                              branchAddMenu.side === 'left'
                              ? 'before'
                              : 'after'
                          )
                        }
                        className="w-full h-6 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/50 text-[10.5px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center justify-center gap-1 transition-colors"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Sibling on Same Level Instead</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

          {/* Drag Ghost Follower */}
          {dragState && (
            <div
              style={{
                left: dragState.clientX + 12,
                top: dragState.clientY + 12,
                borderColor: dragState.color,
              }}
              className="fixed z-50 pointer-events-none px-2.5 py-1 rounded-lg border-2 bg-white/95 dark:bg-slate-900/95 shadow-lg text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              {dragState.label}
            </div>
          )}

          {/* Contextual Hint Overlay (Bottom Right, quiet) */}
          {!effectiveReadOnly && (
            <div className="hidden md:flex items-center gap-2 absolute bottom-2 right-2.5 text-[10px] text-slate-400 dark:text-slate-500 pointer-events-none">
              <span>Tap + on any side (Left, Right, Below, Above) to pick branch style</span>
              <span>·</span>
              <span>Drag node to move</span>
            </div>
          )}
        </div>
      )}

      {/* Contextual Selected Node Inspector Strip (shown only when unlocked) */}
      {!effectiveReadOnly && (
        <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/75 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* 4-Way Explicit Add Actions on Selected Node */}
            <div className="inline-flex items-center gap-1 flex-wrap">
              <button
                type="button"
                title="Add branch to the Left (choose style)"
                onClick={(e) =>
                  openBranchAddPicker(selectedNode.id, 'left', e.currentTarget)
                }
                className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <ArrowLeft className="w-3 h-3 text-purple-600" />
                <span>+ Left</span>
              </button>
              <button
                type="button"
                title="Add branch to the Right (choose style)"
                onClick={(e) =>
                  openBranchAddPicker(selectedNode.id, 'right', e.currentTarget)
                }
                className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <ArrowRight className="w-3 h-3 text-emerald-600" />
                <span>+ Right</span>
              </button>
              <button
                type="button"
                title="Add branch Below (Org / Tree style)"
                onClick={(e) =>
                  openBranchAddPicker(selectedNode.id, 'down', e.currentTarget)
                }
                className="h-6 px-2 rounded-md border border-emerald-300 dark:border-emerald-700 bg-emerald-50/60 dark:bg-emerald-950/40 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/70 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <ArrowDown className="w-3 h-3 text-emerald-600" />
                <span>+ Below</span>
              </button>
              <button
                type="button"
                title="Add branch Above (Org / Tree style)"
                onClick={(e) =>
                  openBranchAddPicker(selectedNode.id, 'up', e.currentTarget)
                }
                className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <ArrowUp className="w-3 h-3 text-amber-600" />
                <span>+ Above</span>
              </button>
              {!selectedIsRoot && (
                <button
                  type="button"
                  title="Add sibling on the same level (Enter)"
                  onClick={() => addSiblingNode(selectedNode.id, 'after')}
                  className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3 h-3 text-sky-600" />
                  <span>Sibling</span>
                </button>
              )}
            </div>

            {/* Per-Node Subtree Structure Selector & Branch Side Mover */}
            <div className="inline-flex items-center gap-1 border-l border-slate-200 dark:border-slate-800 pl-1.5">
              <select
                aria-label="Selected branch children structure"
                title="Choose how sub-branches of this selected node expand (without changing the rest of the map)"
                value={selectedNode.subtreeLayout || ''}
                onChange={(e) => {
                  const val = e.target.value as MindMapSubtreeFlow | '';
                  if (val) {
                    setNodeSubtreeLayout(selectedNode.id, val);
                  }
                }}
                className="h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-medium text-slate-700 dark:text-slate-200 outline-none"
              >
                <option value="" disabled>
                  Branch Flow…
                </option>
                <option value="down">Flow: Org Down ↓</option>
                <option value="right">Flow: Tree Right →</option>
                <option value="left">Flow: Tree Left ←</option>
                <option value="up">Flow: Org Up ↑</option>
                <option value="balanced">Flow: Split ↔</option>
              </select>

              {!selectedIsRoot && (
                <select
                  aria-label="Move branch to side of parent"
                  title="Move this branch to Left, Right, Below, or Above its parent"
                  value={
                    selectedNode.side ||
                    (selectedPositioned?.side &&
                    selectedPositioned.side !== 'center'
                      ? selectedPositioned.side
                      : 'right')
                  }
                  onChange={(e) =>
                    setBranchSide(
                      selectedNode.id,
                      e.target.value as MindMapBranchSide
                    )
                  }
                  className="h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-medium text-slate-700 dark:text-slate-200 outline-none"
                >
                  <option value="left">Side: ← Left</option>
                  <option value="right">Side: Right →</option>
                  <option value="down">Side: ↓ Below</option>
                  <option value="up">Side: ↑ Above</option>
                </select>
              )}
            </div>

            {/* Reorder / Indent / Outdent */}
            {!selectedIsRoot && (
              <div className="inline-flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-800 pl-1.5">
                <button
                  type="button"
                  title="Move sibling earlier (Alt+Up)"
                  onClick={() => moveSibling(selectedNode.id, -1)}
                  className="w-6 h-6 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Move sibling later (Alt+Down)"
                  onClick={() => moveSibling(selectedNode.id, 1)}
                  className="w-6 h-6 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                {canIndent && (
                  <button
                    type="button"
                    title="Indent under previous sibling"
                    onClick={() => indentNode(selectedNode.id)}
                    className="w-6 h-6 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                  >
                    <ArrowRightToLine className="w-3 h-3" />
                  </button>
                )}
                {canOutdent && (
                  <button
                    type="button"
                    title="Promote one level up (Shift+Tab)"
                    onClick={() => outdentNode(selectedNode.id)}
                    className="w-6 h-6 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                  >
                    <ArrowLeftFromLine className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            {/* Color Swatches */}
            <div className="inline-flex items-center gap-1 border-l border-slate-200 dark:border-slate-800 pl-1.5">
              {NODE_COLORS.map((c) => {
                const active = (selectedNode.color || '#059669') === c;
                return (
                  <button
                    key={c}
                    type="button"
                    title="Set branch color"
                    onClick={() => setNodeColor(selectedNode.id, c)}
                    style={{ backgroundColor: c }}
                    className={`w-3.5 h-3.5 rounded-full transition-transform ${
                      active
                        ? 'scale-125 ring-2 ring-offset-1 ring-slate-400 dark:ring-offset-slate-900'
                        : 'hover:scale-110'
                    }`}
                  />
                );
              })}
            </div>

            {/* Task Toggle, Icons & Note */}
            <div className="inline-flex items-center gap-1 border-l border-slate-200 dark:border-slate-800 pl-1.5">
              <button
                type="button"
                title="Toggle task checkbox on node"
                onClick={() => toggleNodeTask(selectedNode.id)}
                className={`h-6 px-1.5 rounded text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap ${
                  selectedNode.isTask
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <CheckSquare className="w-3 h-3" />
                <span>Task</span>
              </button>

              <button
                type="button"
                title="Add or edit node subtitle note"
                onClick={() => setEditingNoteOpen((v) => !v)}
                className={`h-6 px-1.5 rounded text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap ${
                  editingNoteOpen || selectedNode.note?.trim()
                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <StickyNote className="w-3 h-3" />
                <span>Note</span>
              </button>

              <select
                aria-label="Node icon"
                value={selectedNode.icon || 'none'}
                onChange={(e) =>
                  setNodeIcon(
                    selectedNode.id,
                    e.target.value as MindMapNodeIcon
                  )
                }
                className="h-6 px-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] text-slate-700 dark:text-slate-200 outline-none"
              >
                {NODE_ICON_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.id === 'none' ? 'Icon: None' : opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Right Side of Inspector: Duplicate & Delete */}
          {!selectedIsRoot && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                title="Duplicate subtree"
                onClick={() => duplicateBranch(selectedNode.id)}
                className="h-6 px-2 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Copy className="w-3 h-3" />
                <span className="hidden sm:inline">Duplicate</span>
              </button>
              <button
                type="button"
                title="Delete selected branch (Delete)"
                onClick={() => deleteNodeById(selectedNode.id)}
                className="h-6 px-2 rounded text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Optional Node Subtitle Note Editor Strip */}
      {!readOnly && editingNoteOpen && (
        <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center gap-2 shrink-0">
          <StickyNote className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <input
            type="text"
            autoFocus
            value={selectedNode.note || ''}
            onChange={(e) => {
              const val = e.target.value;
              commitTree(
                updateNodeById(localRootRef.current, selectedNode.id, (n) => ({
                  ...n,
                  note: val,
                })),
                false
              );
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                setEditingNoteOpen(false);
              }
            }}
            placeholder={`Add subtitle note for "${selectedNode.text || 'node'}"…`}
            className="flex-1 bg-transparent text-xs text-slate-800 dark:text-slate-100 outline-none placeholder:text-slate-400"
          />
          <button
            type="button"
            onClick={() => setEditingNoteOpen(false)}
            className="h-6 px-2 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );

  if (isFullscreen) {
    return (
      <>
        <div className="my-1.5 h-24 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/40 flex items-center justify-center text-xs text-slate-500">
          Mind Map open in fullscreen view…
        </div>
        <div
          className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-xs"
          onClick={() => setIsFullscreen(false)}
        />
        {canvasShell}
      </>
    );
  }

  return canvasShell;
});
