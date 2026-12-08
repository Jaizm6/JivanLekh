import {
  type MindMapBoundary,
  type MindMapBranchSide,
  type MindMapEdgeStyle,
  type MindMapLayoutMode,
  type MindMapNode,
  type MindMapRelationship,
  type MindMapSheet,
  type MindMapSubtreeFlow,
  type MindMapSummary,
  THEME_PRESETS,
} from './types';

export interface PositionedNode {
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
  isSummary?: boolean;
  isFloating?: boolean;
}

export interface LayoutEdge {
  id: string;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  color: string;
  depth: number;
  orientation: 'horizontal' | 'vertical' | 'diagonal' | 'brace';
  fromNodeId: string;
  toNodeId: string;
}

export interface ComputedBoundary {
  boundary: MindMapBoundary;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ComputedSummaryBracket {
  summary: MindMapSummary;
  bracketPath: string;
  labelX: number;
  labelY: number;
  side: 'left' | 'right';
}

export interface ComputedTimelineSpine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  ticks: { x: number; y: number; color: string; label?: string }[];
}

export interface ComputedLayout {
  nodes: PositionedNode[];
  edges: LayoutEdge[];
  boundaries: ComputedBoundary[];
  summaries: ComputedSummaryBracket[];
  timelineSpine?: ComputedTimelineSpine;
  fishboneSpine?: { x1: number; y1: number; x2: number; y2: number };
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
}

export interface TaskRollup {
  done: number;
  total: number;
}

export function countHiddenDescendants(n: MindMapNode): number {
  if (!n.children.length) return 0;
  return n.children.reduce(
    (sum, ch) => sum + 1 + countHiddenDescendants(ch),
    0
  );
}

export function computeHierarchicalNumbers(root: MindMapNode): Map<string, string> {
  const map = new Map<string, string>();
  const walk = (node: MindMapNode, prefix: string) => {
    node.children.forEach((ch, idx) => {
      const num = prefix ? `${prefix}.${idx + 1}` : `${idx + 1}`;
      map.set(ch.id, num);
      walk(ch, num);
    });
  };
  walk(root, '');
  return map;
}

export function computeTaskRollups(root: MindMapNode): Map<string, TaskRollup> {
  const map = new Map<string, TaskRollup>();
  const walk = (n: MindMapNode): TaskRollup => {
    let done = n.isTask && n.done ? 1 : 0;
    let total = n.isTask ? 1 : 0;
    for (const ch of n.children) {
      const sub = walk(ch);
      done += sub.done;
      total += sub.total;
    }
    const res = { done, total };
    map.set(n.id, res);
    return res;
  };
  walk(root);
  return map;
}

export function measureNodeBox(
  node: MindMapNode,
  depth: number,
  options?: { autoNumbering?: boolean; numberStr?: string; hasProgressRing?: boolean }
): { w: number; h: number } {
  const isRoot = depth === 0;
  const rawText = (node.text || '').trim() || 'Idea';
  const numPrefix =
    options?.autoNumbering && options?.numberStr ? `${options.numberStr}. ` : '';
  const text = `${numPrefix}${rawText}`;
  const charW = isRoot ? 7.6 : 6.9;
  const maxTextW = isRoot ? 210 : 196;
  const minW = isRoot ? 136 : depth === 1 ? 108 : 94;

  const extraLeft =
    (node.isTask ? 20 : 0) +
    (node.icon && node.icon !== 'none' ? 18 : 0) +
    (node.markers?.length ? Math.min(3, node.markers.length) * 16 : 0) +
    (node.priority ? 24 : 0);
  const extraRight =
    (node.children.length > 0 ? 24 : 0) +
    (node.subtreeLayout ? 14 : 0) +
    (options?.hasProgressRing ? 22 : 0) +
    (node.linkUrl || node.linkNoteId ? 18 : 0) +
    (node.voiceNote ? 18 : 0);

  const linesRaw = text.split('\n');
  let maxLinePx = 0;
  let totalWrappedLines = 0;
  for (const ln of linesRaw) {
    const estPx = Math.max(24, ln.length * charW);
    maxLinePx = Math.max(maxLinePx, Math.min(maxTextW, estPx));
    totalWrappedLines += Math.max(1, Math.ceil(estPx / maxTextW));
  }

  let contentW = Math.min(286, Math.max(minW, maxLinePx + 30 + extraLeft + extraRight));
  if (node.imageDataUrl) {
    contentW = Math.max(contentW, 152);
  }
  const lineH = isRoot ? 19 : 17;
  const textBlockH = totalWrappedLines * lineH;
  const noteH = node.note && node.note.trim() ? 16 : 0;
  const labelsH = node.labels && node.labels.length > 0 ? 18 : 0;
  const dueH = node.dueDate && !labelsH ? 15 : 0;
  const imgH = node.imageDataUrl ? 64 : 0;
  const mathH = node.mathFormula?.trim() ? 24 : 0;
  const voiceH = node.voiceNote ? 22 : 0;
  const padV = isRoot ? 18 : 14;
  const shapePad =
    node.shape === 'diamond' ? 16 : node.shape === 'cloud' || node.shape === 'hexagon' ? 8 : 0;

  const h = Math.max(
    isRoot ? 42 : 34,
    textBlockH + padV + noteH + labelsH + dueH + imgH + mathH + voiceH + shapePad
  );

  return { w: Math.round(contentW + (node.shape === 'hexagon' ? 14 : 0)), h: Math.round(h) };
}

export function resolveBranchSide(
  child: MindMapNode,
  idx: number,
  mode: MindMapLayoutMode,
  parentSubtreeLayout?: MindMapSubtreeFlow,
  parentIncomingSide: 'center' | MindMapBranchSide = 'center'
): MindMapBranchSide {
  if (child.side === 'down' || child.side === 'up') return child.side;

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

  if (parentIncomingSide === 'center') {
    if (mode === 'down') return 'down';
    if (mode === 'right' || mode === 'brace') return 'right';
    if (child.side === 'left' || child.side === 'right') return child.side;
    return idx % 2 === 0 ? 'right' : 'left';
  }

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

export function getEffectiveNodeColor(
  node: MindMapNode,
  depth: number,
  branchIdx: number,
  sheet: MindMapSheet
): string {
  if (node.color) return node.color;
  const theme =
    THEME_PRESETS.find((t) => t.id === (sheet.themePreset || 'default')) ??
    THEME_PRESETS[0];
  if (depth === 0) return theme.rootBg;
  return theme.palette[branchIdx % theme.palette.length];
}

export function computeMindMapLayout(
  root: MindMapNode,
  mode: MindMapLayoutMode,
  sheet?: Pick<
    MindMapSheet,
    'themePreset' | 'autoNumbering' | 'boundaries' | 'summaries' | 'floatingTopics'
  >
): ComputedLayout {
  if (mode === 'outline' || mode === 'matrix') {
    return {
      nodes: [],
      edges: [],
      boundaries: [],
      summaries: [],
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
    };
  }

  const numbersMap = sheet?.autoNumbering
    ? computeHierarchicalNumbers(root)
    : new Map<string, string>();
  const taskRollups = computeTaskRollups(root);

  const sizeCache = new Map<string, { w: number; h: number }>();
  const getSize = (n: MindMapNode, depth: number) => {
    const key = `${n.id}:${depth}`;
    let cached = sizeCache.get(key);
    if (!cached) {
      const rollup = taskRollups.get(n.id);
      const hasProgressRing = Boolean(
        n.children.length > 0 && rollup && rollup.total > 0
      );
      cached = measureNodeBox(n, depth, {
        autoNumbering: sheet?.autoNumbering,
        numberStr: numbersMap.get(n.id),
        hasProgressRing,
      });
      sizeCache.set(key, cached);
    }
    return cached;
  };

  let nodes: PositionedNode[] = [];
  let edges: LayoutEdge[] = [];
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  let timelineSpine: ComputedTimelineSpine | undefined;
  let fishboneSpine: { x1: number; y1: number; x2: number; y2: number } | undefined;

  if (mode === 'timeline') {
    // Chronological horizontal timeline spine with alternating top/bottom milestone subtrees
    const rootBox = getSize(root, 0);
    const rootY = -rootBox.h / 2 - 95;
    nodes.push({
      node: root,
      parentId: null,
      depth: 0,
      side: 'center',
      x: -rootBox.w / 2,
      y: rootY,
      w: rootBox.w,
      h: rootBox.h,
      hasChildren: root.children.length > 0,
      hiddenCount: root.collapsed ? countHiddenDescendants(root) : 0,
      siblingIdx: 0,
      siblingCount: 1,
    });
    minX = -rootBox.w / 2;
    maxX = rootBox.w / 2;
    minY = rootY;
    maxY = rootY + rootBox.h;

    if (!root.collapsed && root.children.length > 0) {
      const spineY = 0;
      const colGap = 56;
      const ticks: ComputedTimelineSpine['ticks'] = [];

      const childSizes = root.children.map((c) => getSize(c, 1));
      const totalWidth =
        childSizes.reduce((acc, s) => acc + Math.max(s.w, 150), 0) +
        Math.max(0, root.children.length - 1) * colGap;

      let cursorX = -totalWidth / 2;

      root.children.forEach((milestone, idx) => {
        const mBox = childSizes[idx];
        const colW = Math.max(mBox.w, 150);
        const cx = cursorX + colW / 2;
        const isAbove = idx % 2 === 0;
        const color = milestone.color || '#059669';

        ticks.push({
          x: cx,
          y: spineY,
          color,
          label: milestone.dueDate,
        });

        // Milestone node positioned above or below spine
        const mY = isAbove ? spineY - 46 - mBox.h : spineY + 46;
        const mX = cx - mBox.w / 2;

        nodes.push({
          node: milestone,
          parentId: root.id,
          depth: 1,
          side: isAbove ? 'up' : 'down',
          x: mX,
          y: mY,
          w: mBox.w,
          h: mBox.h,
          hasChildren: milestone.children.length > 0,
          hiddenCount: milestone.collapsed ? countHiddenDescendants(milestone) : 0,
          siblingIdx: idx,
          siblingCount: root.children.length,
        });

        edges.push({
          id: `${root.id}->${milestone.id}`,
          sx: cx,
          sy: spineY,
          tx: cx,
          ty: isAbove ? mY + mBox.h : mY,
          color,
          depth: 0,
          orientation: 'vertical',
          fromNodeId: root.id,
          toNodeId: milestone.id,
        });

        minX = Math.min(minX, mX);
        maxX = Math.max(maxX, mX + mBox.w);
        minY = Math.min(minY, mY);
        maxY = Math.max(maxY, mY + mBox.h);

        // Render milestone's nested children stacked further out vertically
        if (!milestone.collapsed && milestone.children.length > 0) {
          let stackY = isAbove ? mY - 22 : mY + mBox.h + 22;
          const placeChildren = (parent: MindMapNode, depth: number, anchorX: number, anchorY: number) => {
            parent.children.forEach((sub, sIdx) => {
              const sBox = getSize(sub, depth);
              const sx = anchorX - sBox.w / 2 + (depth > 2 ? 12 : 0);
              const sy = isAbove ? stackY - sBox.h : stackY;
              nodes.push({
                node: sub,
                parentId: parent.id,
                depth,
                side: isAbove ? 'up' : 'down',
                x: sx,
                y: sy,
                w: sBox.w,
                h: sBox.h,
                hasChildren: sub.children.length > 0,
                hiddenCount: sub.collapsed ? countHiddenDescendants(sub) : 0,
                siblingIdx: sIdx,
                siblingCount: parent.children.length,
              });
              edges.push({
                id: `${parent.id}->${sub.id}`,
                sx: anchorX,
                sy: isAbove ? anchorY : anchorY,
                tx: sx + sBox.w / 2,
                ty: isAbove ? sy + sBox.h : sy,
                color: sub.color || color,
                depth,
                orientation: 'vertical',
                fromNodeId: parent.id,
                toNodeId: sub.id,
              });
              minX = Math.min(minX, sx);
              maxX = Math.max(maxX, sx + sBox.w);
              minY = Math.min(minY, sy);
              maxY = Math.max(maxY, sy + sBox.h);
              stackY = isAbove ? sy - 14 : sy + sBox.h + 14;
              if (!sub.collapsed && sub.children.length > 0) {
                placeChildren(sub, depth + 1, sx + sBox.w / 2, isAbove ? sy : sy + sBox.h);
              }
            });
          };
          placeChildren(milestone, 2, cx, isAbove ? mY : mY + mBox.h);
        }

        cursorX += colW + colGap;
      });

      const spineStart = (ticks[0]?.x ?? -120) - 70;
      const spineEnd = (ticks[ticks.length - 1]?.x ?? 120) + 70;
      timelineSpine = {
        x1: spineStart,
        y1: spineY,
        x2: spineEnd,
        y2: spineY,
        ticks,
      };
      minX = Math.min(minX, spineStart - 20);
      maxX = Math.max(maxX, spineEnd + 20);
    }
  } else if (mode === 'fishbone') {
    // Ishikawa diagram: Root head on right, horizontal spine, alternating upper/lower diagonal ribs
    const rootBox = getSize(root, 0);
    const spineY = 0;
    const colCount = Math.max(1, Math.ceil(root.children.length / 2));
    const ribSpacing = 220;
    const headX = Math.max(180, (colCount * ribSpacing) / 2 + 80);
    const tailX = -Math.max(200, headX - 40);

    const rootX = headX;
    const rootY = spineY - rootBox.h / 2;
    nodes.push({
      node: root,
      parentId: null,
      depth: 0,
      side: 'center',
      x: rootX,
      y: rootY,
      w: rootBox.w,
      h: rootBox.h,
      hasChildren: root.children.length > 0,
      hiddenCount: root.collapsed ? countHiddenDescendants(root) : 0,
      siblingIdx: 0,
      siblingCount: 1,
    });
    fishboneSpine = { x1: tailX, y1: spineY, x2: rootX, y2: spineY };
    minX = tailX - 20;
    maxX = rootX + rootBox.w;
    minY = rootY;
    maxY = rootY + rootBox.h;

    if (!root.collapsed && root.children.length > 0) {
      root.children.forEach((bone, idx) => {
        const isTop = idx % 2 === 0;
        const pairIdx = Math.floor(idx / 2);
        const anchorSpineX = headX - 90 - pairIdx * ribSpacing - (isTop ? 0 : 75);
        const boneBox = getSize(bone, 1);
        const color = bone.color || '#059669';
        const boneDistY = 170 + (bone.children.length > 2 ? (bone.children.length - 2) * 28 : 0);
        const bx = anchorSpineX - 85 - boneBox.w / 2;
        const by = isTop ? spineY - boneDistY - boneBox.h : spineY + boneDistY;

        nodes.push({
          node: bone,
          parentId: root.id,
          depth: 1,
          side: isTop ? 'up' : 'down',
          x: bx,
          y: by,
          w: boneBox.w,
          h: boneBox.h,
          hasChildren: bone.children.length > 0,
          hiddenCount: bone.collapsed ? countHiddenDescendants(bone) : 0,
          siblingIdx: idx,
          siblingCount: root.children.length,
        });

        const boneAttachX = bx + boneBox.w / 2;
        const boneAttachY = isTop ? by + boneBox.h : by;
        edges.push({
          id: `${root.id}->${bone.id}`,
          sx: anchorSpineX,
          sy: spineY,
          tx: boneAttachX,
          ty: boneAttachY,
          color,
          depth: 0,
          orientation: 'diagonal',
          fromNodeId: root.id,
          toNodeId: bone.id,
        });

        minX = Math.min(minX, bx);
        maxX = Math.max(maxX, bx + boneBox.w);
        minY = Math.min(minY, by);
        maxY = Math.max(maxY, by + boneBox.h);

        // Place sub-causes horizontally off the diagonal rib
        if (!bone.collapsed && bone.children.length > 0) {
          bone.children.forEach((sub, sIdx) => {
            const sBox = getSize(sub, 2);
            const t = (sIdx + 1) / (bone.children.length + 1);
            const ribX = anchorSpineX + (boneAttachX - anchorSpineX) * t;
            const ribY = spineY + (boneAttachY - spineY) * t;
            const sx = ribX - 30 - sBox.w;
            const sy = ribY - sBox.h / 2;

            nodes.push({
              node: sub,
              parentId: bone.id,
              depth: 2,
              side: 'left',
              x: sx,
              y: sy,
              w: sBox.w,
              h: sBox.h,
              hasChildren: sub.children.length > 0,
              hiddenCount: sub.collapsed ? countHiddenDescendants(sub) : 0,
              siblingIdx: sIdx,
              siblingCount: bone.children.length,
            });
            edges.push({
              id: `${bone.id}->${sub.id}`,
              sx: ribX,
              sy: ribY,
              tx: sx + sBox.w,
              ty: sy + sBox.h / 2,
              color: sub.color || color,
              depth: 1,
              orientation: 'horizontal',
              fromNodeId: bone.id,
              toNodeId: sub.id,
            });
            minX = Math.min(minX, sx);
            maxX = Math.max(maxX, sx + sBox.w);
            minY = Math.min(minY, sy);
            maxY = Math.max(maxY, sy + sBox.h);
          });
        }
      });
    }
  } else {
    // Classic Radial / Right Tree / Org Chart Down / Brace Map (with hybrid per-node subtree support!)
    const gapY = 16;
    const levelGapX = mode === 'brace' ? 68 : 54;
    const gapX = 22;
    const levelGapY = 52;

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

      const subNodes: PositionedNode[] = [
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
      const subEdges: LayoutEdge[] = [];

      let lMinX = -box.w / 2;
      let lMaxX = box.w / 2;
      let lMinY = -box.h / 2;
      let lMaxY = box.h / 2;

      if (n.collapsed || !hasChildren) {
        return {
          boxW: box.w,
          boxH: box.h,
          nodes: subNodes,
          edges: subEdges,
          minX: lMinX,
          maxX: lMaxX,
          minY: lMinY,
          maxY: lMaxY,
        };
      }

      const rightBucket: { child: MindMapNode; origIdx: number }[] = [];
      const leftBucket: { child: MindMapNode; origIdx: number }[] = [];
      const downBucket: { child: MindMapNode; origIdx: number }[] = [];
      const upBucket: { child: MindMapNode; origIdx: number }[] = [];

      n.children.forEach((ch, idx) => {
        const dir =
          mode === 'brace'
            ? 'right'
            : resolveBranchSide(ch, idx, mode, n.subtreeLayout, incomingSide);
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
          subNodes.push({
            ...pn,
            x: Math.round(pn.x + offsetX),
            y: Math.round(pn.y + offsetY),
          });
        }
        for (const e of sub.edges) {
          subEdges.push({
            ...e,
            sx: Math.round(e.sx + offsetX),
            sy: Math.round(e.sy + offsetY),
            tx: Math.round(e.tx + offsetX),
            ty: Math.round(e.ty + offsetY),
          });
        }
        lMinX = Math.min(lMinX, sub.minX + offsetX);
        lMaxX = Math.max(lMaxX, sub.maxX + offsetX);
        lMinY = Math.min(lMinY, sub.minY + offsetY);
        lMaxY = Math.max(lMaxY, sub.maxY + offsetY);
      };

      const rightSubs = rightBucket.map((item, i) => ({
        child: item.child,
        sub: buildLocalSubtree(item.child, n.id, depth + 1, 'right', i, rightBucket.length),
      }));
      const leftSubs = leftBucket.map((item, i) => ({
        child: item.child,
        sub: buildLocalSubtree(item.child, n.id, depth + 1, 'left', i, leftBucket.length),
      }));
      const downSubs = downBucket.map((item, i) => ({
        child: item.child,
        sub: buildLocalSubtree(item.child, n.id, depth + 1, 'down', i, downBucket.length),
      }));
      const upSubs = upBucket.map((item, i) => ({
        child: item.child,
        sub: buildLocalSubtree(item.child, n.id, depth + 1, 'up', i, upBucket.length),
      }));

      let rightGroupMinX = Infinity;
      let rightGroupMinY = Infinity;
      let rightGroupMaxY = -Infinity;

      if (rightSubs.length > 0) {
        const totalH = rightSubs.reduce(
          (acc, it, i) => acc + (it.sub.maxY - it.sub.minY) + (i > 0 ? gapY : 0),
          0
        );
        let cursorY = -totalH / 2;
        for (const it of rightSubs) {
          const subH = it.sub.maxY - it.sub.minY;
          const cy = cursorY - it.sub.minY;
          const cx = box.w / 2 + levelGapX + Math.max(it.sub.boxW / 2, -it.sub.minX);
          subEdges.push({
            id: `${n.id}->${it.child.id}`,
            sx: box.w / 2,
            sy: 0,
            tx: cx - it.sub.boxW / 2,
            ty: cy,
            color: it.child.color || n.color || '#059669',
            depth,
            orientation: mode === 'brace' ? 'brace' : 'horizontal',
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
          (acc, it, i) => acc + (it.sub.maxY - it.sub.minY) + (i > 0 ? gapY : 0),
          0
        );
        let cursorY = -totalH / 2;
        for (const it of leftSubs) {
          const subH = it.sub.maxY - it.sub.minY;
          const cy = cursorY - it.sub.minY;
          const cx = -box.w / 2 - levelGapX - Math.max(it.sub.boxW / 2, it.sub.maxX);
          subEdges.push({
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
            (acc, it, i) => acc + (it.sub.maxX - it.sub.minX) + (i > 0 ? gapX : 0),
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
          subEdges.push({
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
            (acc, it, i) => acc + (it.sub.maxX - it.sub.minX) + (i > 0 ? gapX : 0),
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
          subEdges.push({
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
        nodes: subNodes,
        edges: subEdges,
        minX: lMinX,
        maxX: lMaxX,
        minY: lMinY,
        maxY: lMaxY,
      };
    };

    const rootRes = buildLocalSubtree(root, null, 0, 'center', 0, 1);
    nodes = rootRes.nodes;
    edges = rootRes.edges;
    minX = rootRes.minX;
    maxX = rootRes.maxX;
    minY = rootRes.minY;
    maxY = rootRes.maxY;
  }

  // Add floating topics positioned freely on sheet canvas
  if (sheet?.floatingTopics && sheet.floatingTopics.length > 0) {
    sheet.floatingTopics.forEach((ft, idx) => {
      const fBox = measureNodeBox(ft, 1);
      const fx = ft.floatingX ?? maxX + 90;
      const fy = ft.floatingY ?? -80 + idx * 70;
      nodes.push({
        node: ft,
        parentId: null,
        depth: 1,
        side: 'right',
        x: fx,
        y: fy,
        w: fBox.w,
        h: fBox.h,
        hasChildren: ft.children.length > 0,
        hiddenCount: 0,
        siblingIdx: idx,
        siblingCount: sheet.floatingTopics.length,
        isFloating: true,
      });
      minX = Math.min(minX, fx);
      maxX = Math.max(maxX, fx + fBox.w);
      minY = Math.min(minY, fy);
      maxY = Math.max(maxY, fy + fBox.h);
    });
  }

  // Compute boundaries wrapping visible subtrees
  const boundaries: ComputedBoundary[] = [];
  if (sheet?.boundaries && sheet.boundaries.length > 0) {
    const collectSubIds = (targetId: string): Set<string> => {
      const ids = new Set<string>();
      const walkSub = (n: MindMapNode, inside: boolean) => {
        const hit = inside || n.id === targetId;
        if (hit) ids.add(n.id);
        if (!n.collapsed) {
          n.children.forEach((ch) => walkSub(ch, hit));
        }
      };
      walkSub(root, false);
      return ids;
    };

    for (const bnd of sheet.boundaries) {
      const subIds = collectSubIds(bnd.nodeId);
      const matched = nodes.filter((pn) => subIds.has(pn.node.id));
      if (matched.length === 0) continue;
      const padX = 16;
      const padTop = bnd.label ? 28 : 14;
      const padBottom = 14;
      const bMinX = Math.min(...matched.map((p) => p.x)) - padX;
      const bMinY = Math.min(...matched.map((p) => p.y)) - padTop;
      const bMaxX = Math.max(...matched.map((p) => p.x + p.w)) + padX;
      const bMaxY = Math.max(...matched.map((p) => p.y + p.h)) + padBottom;
      boundaries.push({
        boundary: bnd,
        x: Math.round(bMinX),
        y: Math.round(bMinY),
        w: Math.round(bMaxX - bMinX),
        h: Math.round(bMaxY - bMinY),
      });
      minX = Math.min(minX, bMinX);
      minY = Math.min(minY, bMinY);
      maxX = Math.max(maxX, bMaxX);
      maxY = Math.max(maxY, bMaxY);
    }
  }

  // Compute Summary brackets on consecutive sibling ranges
  const summaries: ComputedSummaryBracket[] = [];
  if (sheet?.summaries && sheet.summaries.length > 0) {
    const findById = (n: MindMapNode, id: string): MindMapNode | null => {
      if (n.id === id) return n;
      for (const ch of n.children) {
        const hit = findById(ch, id);
        if (hit) return hit;
      }
      return null;
    };

    for (const sum of sheet.summaries) {
      const parent = findById(root, sum.parentId);
      if (!parent || parent.collapsed || parent.children.length === 0) continue;
      const start = Math.max(0, Math.min(sum.startIdx, parent.children.length - 1));
      const end = Math.max(start, Math.min(sum.endIdx, parent.children.length - 1));
      const sliceIds = new Set(parent.children.slice(start, end + 1).map((c) => c.id));
      const matched = nodes.filter((pn) => sliceIds.has(pn.node.id));
      if (matched.length === 0) continue;
      const isLeft = matched.every((p) => p.side === 'left');
      const topY = Math.min(...matched.map((p) => p.y));
      const botY = Math.max(...matched.map((p) => p.y + p.h));
      const midY = (topY + botY) / 2;
      if (isLeft) {
        const edgeX = Math.min(...matched.map((p) => p.x)) - 10;
        const tipX = edgeX - 18;
        const q = (edgeX + tipX) / 2;
        const path = `M ${edgeX} ${topY} Q ${q} ${topY} ${q} ${(topY + midY) / 2} Q ${q} ${midY} ${tipX} ${midY} Q ${q} ${midY} ${q} ${(midY + botY) / 2} Q ${q} ${botY} ${edgeX} ${botY}`;
        summaries.push({
          summary: sum,
          bracketPath: path,
          labelX: tipX - 8,
          labelY: midY,
          side: 'left',
        });
        minX = Math.min(minX, tipX - 120);
      } else {
        const edgeX = Math.max(...matched.map((p) => p.x + p.w)) + 10;
        const tipX = edgeX + 18;
        const q = (edgeX + tipX) / 2;
        const path = `M ${edgeX} ${topY} Q ${q} ${topY} ${q} ${(topY + midY) / 2} Q ${q} ${midY} ${tipX} ${midY} Q ${q} ${midY} ${q} ${(midY + botY) / 2} Q ${q} ${botY} ${edgeX} ${botY}`;
        summaries.push({
          summary: sum,
          bracketPath: path,
          labelX: tipX + 8,
          labelY: midY,
          side: 'right',
        });
        maxX = Math.max(maxX, tipX + 120);
      }
    }
  }

  return {
    nodes,
    edges,
    boundaries,
    summaries,
    timelineSpine,
    fishboneSpine,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(120, maxX - minX),
      height: Math.max(60, maxY - minY),
    },
  };
}

export function buildEdgeSvgPath(
  e: LayoutEdge,
  style: MindMapEdgeStyle = 'curved'
): { d: string; filled?: boolean } {
  if (e.orientation === 'brace') {
    const midX = e.sx + (e.tx - e.sx) * 0.45;
    const midY = (e.sy + e.ty) / 2;
    return {
      d: `M ${e.sx} ${e.sy} Q ${midX} ${e.sy} ${midX} ${midY} Q ${midX} ${e.ty} ${e.tx} ${e.ty}`,
    };
  }
  if (style === 'straight' || e.orientation === 'diagonal') {
    return { d: `M ${e.sx} ${e.sy} L ${e.tx} ${e.ty}` };
  }
  if (style === 'elbow') {
    if (e.orientation === 'vertical') {
      const my = e.sy + (e.ty - e.sy) * 0.5;
      return { d: `M ${e.sx} ${e.sy} L ${e.sx} ${my} L ${e.tx} ${my} L ${e.tx} ${e.ty}` };
    }
    const mx = e.sx + (e.tx - e.sx) * 0.5;
    return { d: `M ${e.sx} ${e.sy} L ${mx} ${e.sy} L ${mx} ${e.ty} L ${e.tx} ${e.ty}` };
  }
  if (style === 'sketch') {
    const mx = (e.sx + e.tx) / 2;
    const my = (e.sy + e.ty) / 2;
    const seed = (e.fromNodeId.charCodeAt(0) + e.toNodeId.charCodeAt(0)) % 9;
    const jitter = (seed - 4) * 2.2;
    if (e.orientation === 'vertical') {
      return {
        d: `M ${e.sx} ${e.sy} Q ${e.sx + jitter} ${my - 8}, ${mx + jitter * 0.6} ${my} T ${e.tx} ${e.ty}`,
      };
    }
    return {
      d: `M ${e.sx} ${e.sy} Q ${mx - 8} ${e.sy + jitter}, ${mx} ${my + jitter * 0.5} T ${e.tx} ${e.ty}`,
    };
  }
  if (style === 'tapered' && e.depth === 0) {
    // Organic thick-to-thin Xmind tapered branch ribbon
    const wStart = 4.2;
    const wEnd = 1.0;
    if (e.orientation === 'vertical') {
      const my = e.sy + (e.ty - e.sy) * 0.52;
      return {
        filled: true,
        d: `M ${e.sx - wStart} ${e.sy} C ${e.sx - wStart} ${my}, ${e.tx - wEnd} ${my}, ${e.tx - wEnd} ${e.ty} L ${e.tx + wEnd} ${e.ty} C ${e.tx + wEnd} ${my}, ${e.sx + wStart} ${my}, ${e.sx + wStart} ${e.sy} Z`,
      };
    }
    const mx = e.sx + (e.tx - e.sx) * 0.52;
    return {
      filled: true,
      d: `M ${e.sx} ${e.sy - wStart} C ${mx} ${e.sy - wStart}, ${mx} ${e.ty - wEnd}, ${e.tx} ${e.ty - wEnd} L ${e.tx} ${e.ty + wEnd} C ${mx} ${e.ty + wEnd}, ${mx} ${e.sy + wStart}, ${e.sx} ${e.sy + wStart} Z`,
    };
  }
  if (e.orientation === 'vertical') {
    const my = e.sy + (e.ty - e.sy) * 0.52;
    return { d: `M ${e.sx} ${e.sy} C ${e.sx} ${my}, ${e.tx} ${my}, ${e.tx} ${e.ty}` };
  }
  const mx = e.sx + (e.tx - e.sx) * 0.52;
  return { d: `M ${e.sx} ${e.sy} C ${mx} ${e.sy}, ${mx} ${e.ty}, ${e.tx} ${e.ty}` };
}

export function buildRelationshipPath(
  from: PositionedNode,
  to: PositionedNode
): { d: string; mx: number; my: number } {
  const x1 = from.x + from.w / 2;
  const y1 = from.y + from.h / 2;
  const x2 = to.x + to.w / 2;
  const y2 = to.y + to.h / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.max(40, Math.hypot(dx, dy));
  const nx = -dy / dist;
  const ny = dx / dist;
  const bow = Math.min(90, dist * 0.28);
  const cx = (x1 + x2) / 2 + nx * bow;
  const cy = (y1 + y2) / 2 + ny * bow;
  // Midpoint on quadratic Bezier at t=0.5
  const mx = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
  const my = 0.25 * y1 + 0.5 * cy + 0.25 * y2;
  return {
    d: `M ${Math.round(x1)} ${Math.round(y1)} Q ${Math.round(cx)} ${Math.round(cy)}, ${Math.round(x2)} ${Math.round(y2)}`,
    mx: Math.round(mx),
    my: Math.round(my),
  };
}
