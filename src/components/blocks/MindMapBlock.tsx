import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { isImageCachedSync, markImageCached } from '../../utils/motion';
import { DateInputDDMMYYYY } from '../ui/DateInputDDMMYYYY';
import { CanvasPreviewLock } from './CanvasPreviewLock';
import {
  computePreviewBoxFit,
  InlineFloatingControls,
  InlineFloatingTitle,
  PREVIEW_TOP_RESERVE_PX,
} from './InlineBlockChrome';
import { FloatingPortalMenu } from '../ui/FloatingPortalMenu';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowLeftFromLine,
  ArrowRight,
  ArrowRightToLine,
  ArrowUp,
  BookOpen,
  Boxes,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Flag,
  FolderTree,
  GitBranch,
  GitFork,
  Hash,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Lightbulb,
  Link2,
  ListTree,
  Lock,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Network,
  Palette,
  Pencil,
  Plus,
  Presentation,
  Redo2,
  RotateCcw,
  ScanSearch,
  Search,
  Sigma,
  Sparkles,
  Square,
  Star,
  StickyNote,
  Table2,
  Tag,
  Trash2,
  Undo2,
  Unlock,
  Waypoints,
  Workflow,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CustomColorCodeButton } from '../ui/CustomColorCodeButton';
import {
  type MindMapBoundary,
  type MindMapBranchSide,
  type MindMapDocument,
  type MindMapEdgeStyle,
  type MindMapLayoutMode,
  type MindMapNode,
  type MindMapNodeIcon,
  type MindMapNodeShape,
  type MindMapRelationship,
  type MindMapSheet,
  type MindMapSubtreeFlow,
  type MindMapThemePreset,
  NODE_COLORS,
  NODE_ICON_OPTIONS,
  NODE_SHAPE_OPTIONS,
  STICKER_MARKERS,
  THEME_PRESETS,
  createDefaultMindMapRoot,
  createDefaultSheet,
  makeMindMapId,
  parseMindMapDocument,
  parseMindMapPayload,
  serializeMindMapDocument,
} from './mindmap/types';
import {
  type ComputedLayout,
  type PositionedNode,
  buildEdgeSvgPath,
  buildRelationshipPath,
  computeHierarchicalNumbers,
  computeMindMapLayout,
  computeTaskRollups,
  countHiddenDescendants,
  resolveBranchSide,
} from './mindmap/layouts';
import {
  MIND_MAP_TEMPLATES,
  convertMarkdownToMindMapTree,
  convertMindMapSheetToMarkdown,
} from './mindmap/templates';
import {
  buildMindMapSvgString,
  downloadPngFromSvg,
  downloadSvgFile,
  printSvgAsPdf,
  serializeTreeToMarkdown,
} from './mindmap/exportUtils';
import {
  KatexNodeFormula,
  MindMapMatrixView,
  MindMapMiniMap,
  MindMapPitchOverlay,
  NodeVoicePlayer,
  NodeVoiceRecorderControl,
  TaskProgressRing,
} from './mindmap/MindMapExtras';

export {
  type MindMapBranchSide,
  type MindMapLayoutMode,
  type MindMapNode,
  type MindMapNodeIcon,
  type MindMapSubtreeFlow,
  createDefaultMindMapRoot,
  parseMindMapPayload,
  resolveBranchSide,
};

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

function getBreadcrumbPath(
  root: MindMapNode,
  targetId: string
): MindMapNode[] {
  if (root.id === targetId) return [root];
  for (const ch of root.children) {
    const sub = getBreadcrumbPath(ch, targetId);
    if (sub.length > 0) return [root, ...sub];
  }
  return [];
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

function renderNodeGlyph(icon: MindMapNodeIcon | undefined, color: string) {
  switch (icon) {
    case 'idea':
      return <Lightbulb className="w-3.5 h-3.5 shrink-0" style={{ color }} />;
    case 'star':
      return <Star className="w-3.5 h-3.5 shrink-0 fill-current" style={{ color }} />;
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

export interface MindMapLinkableNote {
  id: string;
  title: string;
}

interface MindMapBlockProps {
  rawPayload: string;
  readOnly?: boolean;
  onRequestUnlockEdit?: () => void;
  noteMarkdown?: string;
  noteTitle?: string;
  availableNotes?: MindMapLinkableNote[];
  onOpenNote?: (noteId: string) => void;
  onConvertToNoteBlocks?: (markdown: string) => void;
  onChangePayload: (nextJson: string) => void;
}

export const MindMapBlock = React.memo(function MindMapBlock({
  rawPayload,
  readOnly = false,
  onRequestUnlockEdit,
  noteMarkdown,
  noteTitle,
  availableNotes = [],
  onOpenNote,
  onConvertToNoteBlocks,
  onChangePayload,
}: MindMapBlockProps) {
  const parsedDoc = useMemo(
    () => parseMindMapDocument(rawPayload),
    [rawPayload]
  );

  const [doc, setDoc] = useState<MindMapDocument>(parsedDoc);
  const docRef = useRef<MindMapDocument>(doc);
  docRef.current = doc;
  const lastRawRef = useRef<string>(rawPayload);

  useEffect(() => {
    if (rawPayload !== lastRawRef.current) {
      lastRawRef.current = rawPayload;
      setDoc(parsedDoc);
    }
  }, [rawPayload, parsedDoc]);

  const onChangePayloadRef = useRef(onChangePayload);
  onChangePayloadRef.current = onChangePayload;

  const activeSheet: MindMapSheet = useMemo(
    () => doc.sheets.find((s) => s.id === doc.activeSheetId) ?? doc.sheets[0],
    [doc]
  );
  const fullRoot = activeSheet.root;

  // Drill-down root ID (lets user focus on any branch cleanly)
  const [drillRootId, setDrillRootId] = useState<string | null>(null);
  const breadcrumbTrail = useMemo(() => {
    if (!drillRootId || drillRootId === fullRoot.id) return [];
    const trail = getBreadcrumbPath(fullRoot, drillRootId);
    return trail.length > 0 ? trail : [];
  }, [fullRoot, drillRootId]);

  const displayedRoot: MindMapNode = useMemo(() => {
    if (!drillRootId || breadcrumbTrail.length === 0) return fullRoot;
    return breadcrumbTrail[breadcrumbTrail.length - 1];
  }, [fullRoot, drillRootId, breadcrumbTrail]);

  const [selectedId, setSelectedId] = useState<string>(fullRoot.id);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [richDrawerOpen, setRichDrawerOpen] = useState<boolean>(false);
  const [richTab, setRichTab] = useState<'note' | 'link' | 'style' | 'media' | 'annotations'>('note');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [localUnlock, setLocalUnlock] = useState<boolean>(false);
  const [pitchModeOpen, setPitchModeOpen] = useState<boolean>(false);
  const [canvasLocked, setCanvasLocked] = useState<boolean>(false);
  const effectiveReadOnly = Boolean(readOnly && !localUnlock);
  const isCanvasLocked = Boolean(effectiveReadOnly || canvasLocked || zenMode);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  // Popover toggles & portal refs
  const [templatesMenuOpen, setTemplatesMenuOpen] = useState<boolean>(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState<boolean>(false);
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const templatesBtnRef = useRef<HTMLButtonElement | null>(null);
  const themeBtnRef = useRef<HTMLButtonElement | null>(null);
  const exportBtnRef = useRef<HTMLButtonElement | null>(null);

  const customTitle = (doc.title || '').trim();

  const openFullscreenEdit = () => {
    setZenMode(false);
    setLocalUnlock(true);
    if (readOnly) onRequestUnlockEdit?.();
    setIsFullscreen(true);
  };

  const openFullscreenZen = () => {
    setZenMode(true);
    setTemplatesMenuOpen(false);
    setThemeMenuOpen(false);
    setExportMenuOpen(false);
    setBranchAddMenu(null);
    setEditingId(null);
    setRichDrawerOpen(false);
    setRelatingFromId(null);
    setSearchOpen(false);
    setIsFullscreen(true);
  };

  const exitFullscreen = () => {
    setZenMode(false);
    setTemplatesMenuOpen(false);
    setThemeMenuOpen(false);
    setExportMenuOpen(false);
    setBranchAddMenu(null);
    setEditingId(null);
    setRichDrawerOpen(false);
    setRelatingFromId(null);
    setIsFullscreen(false);
  };
  const [relatingFromId, setRelatingFromId] = useState<string | null>(null);
  const [editingRelId, setEditingRelId] = useState<string | null>(null);
  const [editingBoundaryId, setEditingBoundaryId] = useState<string | null>(null);
  const [editingSummaryId, setEditingSummaryId] = useState<string | null>(null);
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [labelInput, setLabelInput] = useState<string>('');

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

  const [historyPast, setHistoryPast] = useState<MindMapDocument[]>([]);
  const [historyFuture, setHistoryFuture] = useState<MindMapDocument[]>([]);

  const [dragState, setDragState] = useState<{
    nodeId: string;
    label: string;
    color: string;
    clientX: number;
    clientY: number;
    dropTargetId: string | null;
    dropSide: MindMapBranchSide | null;
    isFloating?: boolean;
  } | null>(null);

  const [branchAddMenu, setBranchAddMenu] = useState<{
    nodeId: string;
    side: MindMapBranchSide;
    anchorX: number;
    anchorY: number;
  } | null>(null);
  const [starterTreeMode, setStarterTreeMode] = useState<boolean>(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportDims, setViewportDims] = useState<{ w: number; h: number }>({ w: 720, h: 420 });
  const inputRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const outlineInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const hasAutoFittedRef = useRef<boolean>(false);
  const lastLayoutModeRef = useRef<MindMapLayoutMode>(fullRoot.layout || 'balanced');
  const textCommitUndoArmedRef = useRef<string | null>(null);

  const layoutMode: MindMapLayoutMode = displayedRoot.layout || fullRoot.layout || 'balanced';
  const activeTheme = useMemo(
    () =>
      THEME_PRESETS.find((t) => t.id === (activeSheet.themePreset || 'default')) ??
      THEME_PRESETS[0],
    [activeSheet.themePreset]
  );

  const showToast = useCallback((msg: string) => {
    setCopiedMsg(msg);
    window.setTimeout(() => setCopiedMsg((prev) => (prev === msg ? null : prev)), 1800);
  }, []);

  const commitDoc = useCallback((nextDoc: MindMapDocument, pushUndo = true) => {
    if (pushUndo) {
      setHistoryPast((prev) => [...prev.slice(-29), docRef.current]);
      setHistoryFuture([]);
    }
    docRef.current = nextDoc;
    setDoc(nextDoc);
    const serialized = serializeMindMapDocument(nextDoc);
    lastRawRef.current = serialized;
    onChangePayloadRef.current(serialized);
  }, []);

  const updateActiveSheet = useCallback(
    (updater: (sheet: MindMapSheet) => MindMapSheet, pushUndo = true) => {
      const cur = docRef.current;
      const nextSheets = cur.sheets.map((s) =>
        s.id === cur.activeSheetId ? updater(s) : s
      );
      commitDoc({ ...cur, sheets: nextSheets }, pushUndo);
    },
    [commitDoc]
  );

  const commitTree = useCallback(
    (nextRoot: MindMapNode, pushUndo = true) => {
      updateActiveSheet((sh) => ({ ...sh, root: nextRoot }), pushUndo);
    },
    [updateActiveSheet]
  );

  const updateNodeById = useCallback(
    (
      node: MindMapNode,
      targetId: string,
      updater: (n: MindMapNode) => MindMapNode
    ): MindMapNode => {
      if (node.id === targetId) return updater(node);
      return {
        ...node,
        children: node.children.map((ch) => updateNodeById(ch, targetId, updater)),
      };
    },
    []
  );

  const updateAnyNodeById = useCallback(
    (targetId: string, updater: (n: MindMapNode) => MindMapNode, pushUndo = true) => {
      updateActiveSheet((sh) => {
        const isFloating = sh.floatingTopics.some((f) => f.id === targetId);
        if (isFloating) {
          return {
            ...sh,
            floatingTopics: sh.floatingTopics.map((f) =>
              f.id === targetId ? updater(f) : f
            ),
          };
        }
        return {
          ...sh,
          root: updateNodeById(sh.root, targetId, updater),
        };
      }, pushUndo);
    },
    [updateActiveSheet, updateNodeById]
  );

  const layout = useMemo(
    () => computeMindMapLayout(displayedRoot, layoutMode, activeSheet),
    [displayedRoot, layoutMode, activeSheet]
  );

  const hierarchicalNumbers = useMemo(
    () =>
      activeSheet.autoNumbering
        ? computeHierarchicalNumbers(displayedRoot)
        : new Map<string, string>(),
    [displayedRoot, activeSheet.autoNumbering]
  );

  const taskRollups = useMemo(
    () => computeTaskRollups(displayedRoot),
    [displayedRoot]
  );

  const fitView = useCallback(
    (targetLayout: ComputedLayout = layout) => {
      const vp = viewportRef.current;
      if (!vp || targetLayout.nodes.length === 0) return;
      const vpW = vp.clientWidth || 720;
      const vpH = vp.clientHeight || 400;
      setViewportDims({ w: vpW, h: vpH });
      const pad = 54;
      const b = targetLayout.bounds;
      const availW = Math.max(120, vpW - pad * 2);
      const availH = Math.max(120, vpH - pad * 2);
      const scaleX = availW / Math.max(1, b.width);
      const scaleY = availH / Math.max(1, b.height);
      const nextZoom = Math.max(0.42, Math.min(1.05, Math.min(scaleX, scaleY)));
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
    if (layoutMode === 'outline' || layoutMode === 'matrix') return;
    if (!hasAutoFittedRef.current) {
      hasAutoFittedRef.current = true;
      fitView(layout);
    }
  }, [layout, layoutMode, fitView]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        const nextW = Math.round(rect.width);
        const nextH = Math.round(rect.height);
        setViewportDims((prev) =>
          prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }
        );
      }
    });
    ro.observe(vp);
    return () => ro.disconnect();
  }, [layoutMode]);

  useEffect(() => {
    if (
      layoutMode !== 'outline' &&
      layoutMode !== 'matrix' &&
      lastLayoutModeRef.current !== layoutMode
    ) {
      lastLayoutModeRef.current = layoutMode;
      window.requestAnimationFrame(() => fitView(layout));
    } else {
      lastLayoutModeRef.current = layoutMode;
    }
  }, [layoutMode, layout, fitView]);

  useEffect(() => {
    if (isFullscreen && layoutMode !== 'outline' && layoutMode !== 'matrix') {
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
      setHistoryFuture((f) => [docRef.current, ...f.slice(0, 29)]);
      commitDoc(last, false);
      return prev.slice(0, -1);
    });
  }, [readOnly, commitDoc]);

  const handleRedo = useCallback(() => {
    if (readOnly) return;
    setBranchAddMenu(null);
    setHistoryFuture((prev) => {
      if (prev.length === 0) return prev;
      const [next, ...rest] = prev;
      setHistoryPast((p) => [...p.slice(-29), docRef.current]);
      commitDoc(next, false);
      return rest;
    });
  }, [readOnly, commitDoc]);

  const addChildNode = useCallback(
    (
      parentId: string,
      explicitSide?: MindMapBranchSide,
      explicitSubtreeLayout?: MindMapSubtreeFlow,
      withStarterChildren = false
    ) => {
      if (readOnly) return;
      const sheet = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId) ?? docRef.current.sheets[0];
      let cur = sheet.root;
      const palette =
        THEME_PRESETS.find((t) => t.id === (sheet.themePreset || 'default'))?.palette ??
        NODE_COLORS;

      if (
        explicitSide &&
        cur.layout &&
        cur.layout !== 'balanced' &&
        cur.layout !== 'outline' &&
        cur.layout !== 'timeline' &&
        cur.layout !== 'fishbone' &&
        cur.layout !== 'brace' &&
        cur.layout !== 'matrix'
      ) {
        const prevMode = cur.layout;
        cur = {
          ...cur,
          layout: 'balanced',
          children: cur.children.map((ch, idx) => ({
            ...ch,
            side:
              ch.side ??
              resolveBranchSide(ch, idx, prevMode, cur.subtreeLayout, 'center'),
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
                resolveBranchSide(c, i, 'balanced', n.subtreeLayout, 'center') === 'right'
            ).length;
            const leftCount = n.children.filter(
              (c, i) =>
                resolveBranchSide(c, i, 'balanced', n.subtreeLayout, 'center') === 'left'
            ).length;
            nextSide = rightCount <= leftCount ? 'right' : 'left';
          }
        }

        const nextColor = isRootParent
          ? palette[(n.children.length + 1) % palette.length]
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
          if (childFlow === 'balanced') return idx % 2 === 0 ? 'right' : 'left';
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
      const sheet = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId) ?? docRef.current.sheets[0];
      const cur = sheet.root;
      if (targetId === cur.id) {
        addChildNode(cur.id);
        return;
      }
      const palette =
        THEME_PRESETS.find((t) => t.id === (sheet.themePreset || 'default'))?.palette ??
        NODE_COLORS;
      const newId = makeMindMapId('mm');
      const insertRec = (node: MindMapNode): MindMapNode => {
        const idx = node.children.findIndex((c) => c.id === targetId);
        if (idx !== -1) {
          const refChild = node.children[idx];
          const isRootParent = node.id === cur.id;
          const refSide =
            refChild.side ??
            (isRootParent
              ? resolveBranchSide(refChild, idx, layoutMode, node.subtreeLayout, 'center')
              : node.subtreeLayout && node.subtreeLayout !== 'balanced'
                ? node.subtreeLayout
                : undefined);
          const color = isRootParent
            ? palette[(node.children.length + 1) % palette.length]
            : refChild?.color || node.color || '#059669';
          const nextChildren = [...node.children];
          const insertIdx = position === 'before' ? idx : idx + 1;
          nextChildren.splice(insertIdx, 0, {
            id: newId,
            text: 'New topic',
            color,
            ...(refSide ? { side: refSide } : {}),
            ...(refChild.subtreeLayout ? { subtreeLayout: refChild.subtreeLayout } : {}),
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
      const sheet = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId) ?? docRef.current.sheets[0];
      // Check floating topic first
      if (sheet.floatingTopics.some((ft) => ft.id === targetId)) {
        updateActiveSheet((sh) => ({
          ...sh,
          floatingTopics: sh.floatingTopics.filter((ft) => ft.id !== targetId),
          relationships: sh.relationships.filter(
            (r) => r.fromId !== targetId && r.toId !== targetId
          ),
        }), true);
        setEditingId(null);
        setSelectedId(sheet.root.id);
        return;
      }

      const cur = sheet.root;
      if (targetId === cur.id) return;
      const info = findNodeAndParent(cur, targetId);
      const nextFocusId =
        info?.parent && info.parent.children.length > 1
          ? info.parent.children[info.index > 0 ? info.index - 1 : 1]?.id ??
            info.parent.id
          : info?.parent?.id ?? cur.id;

      const removeRec = (node: MindMapNode): MindMapNode => ({
        ...node,
        children: node.children.filter((c) => c.id !== targetId).map(removeRec),
      });
      setBranchAddMenu(null);
      updateActiveSheet((sh) => ({
        ...sh,
        root: removeRec(sh.root),
        boundaries: sh.boundaries.filter((b) => b.nodeId !== targetId),
        summaries: sh.summaries.filter((s) => s.parentId !== targetId),
        relationships: sh.relationships.filter(
          (r) => r.fromId !== targetId && r.toId !== targetId
        ),
      }), true);
      if (drillRootId === targetId) setDrillRootId(null);
      setEditingId(null);
      setSelectedId(nextFocusId);
    },
    [readOnly, updateActiveSheet, drillRootId]
  );

  const duplicateBranch = useCallback(
    (targetId: string) => {
      if (readOnly) return;
      const cur = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId)?.root;
      if (!cur || targetId === cur.id) return;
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
      const cur = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId)?.root;
      if (!cur || targetId === cur.id) return;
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
      const cur = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId)?.root;
      if (!cur || targetId === cur.id) return;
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
      const cur = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId)?.root;
      if (!cur) return;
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
              ? resolveBranchSide(node.children[pIdx], pIdx, layoutMode, node.subtreeLayout, 'center')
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
    (sourceId: string, targetParentId: string, explicitSide?: MindMapBranchSide | null) => {
      if (readOnly) return;
      const sheet = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId);
      if (!sheet) return;
      const cur = sheet.root;
      if (sourceId === cur.id || sourceId === targetParentId) return;

      // Support attaching a floating topic into the tree cleanly!
      const floatingItem = sheet.floatingTopics.find((f) => f.id === sourceId);
      if (floatingItem) {
        const cleanNode: MindMapNode = {
          ...floatingItem,
          floatingX: undefined,
          floatingY: undefined,
          side: explicitSide ?? 'right',
        };
        updateActiveSheet((sh) => ({
          ...sh,
          floatingTopics: sh.floatingTopics.filter((f) => f.id !== sourceId),
          root: updateNodeById(sh.root, targetParentId, (p) => ({
            ...p,
            collapsed: false,
            children: [...p.children, cleanNode],
          })),
        }), true);
        setSelectedId(sourceId);
        return;
      }

      const sourceInfo = findNodeAndParent(cur, sourceId);
      if (!sourceInfo || isDescendantOf(sourceInfo.node, targetParentId)) return;

      const movedNode: MindMapNode = {
        ...sourceInfo.node,
        side: explicitSide ?? sourceInfo.node.side,
      };

      const removeSource = (node: MindMapNode): MindMapNode => ({
        ...node,
        children: node.children.filter((c) => c.id !== sourceId).map(removeSource),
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
    [readOnly, updateActiveSheet, updateNodeById, commitTree]
  );

  const setBranchSide = useCallback(
    (targetId: string, nextSide: MindMapBranchSide) => {
      if (readOnly) return;
      const sheet = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId);
      if (!sheet) return;
      let cur = sheet.root;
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
              resolveBranchSide(ch, idx, prevMode, cur.subtreeLayout, 'center'),
          })),
        };
      }
      const next = updateNodeById(cur, targetId, (n) => ({ ...n, side: nextSide }));
      commitTree(next, true);
    },
    [readOnly, updateNodeById, commitTree]
  );

  const setNodeSubtreeLayout = useCallback(
    (targetId: string, flow: MindMapSubtreeFlow) => {
      if (readOnly) return;
      const sheet = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId);
      if (!sheet) return;
      let cur = sheet.root;
      if (cur.layout && cur.layout !== 'balanced' && cur.layout !== 'outline') {
        const prevMode = cur.layout;
        cur = {
          ...cur,
          layout: 'balanced',
          children: cur.children.map((ch, idx) => ({
            ...ch,
            side:
              ch.side ??
              resolveBranchSide(ch, idx, prevMode, cur.subtreeLayout, 'center'),
          })),
        };
      }

      const applyFlowRec = (n: MindMapNode): MindMapNode => {
        const nextSideForChild = (idx: number): MindMapBranchSide => {
          if (flow === 'balanced') return idx % 2 === 0 ? 'right' : 'left';
          return flow;
        };
        return {
          ...n,
          subtreeLayout: flow,
          children: n.children.map((ch, i) => ({
            ...applyFlowRec(ch),
            side: nextSideForChild(i),
          })),
        };
      };

      const next = updateNodeById(cur, targetId, (n) => applyFlowRec(n));
      commitTree(next, true);
      showToast(
        `Branch flow: ${
          flow === 'down'
            ? 'Org Down'
            : flow === 'right'
              ? 'Tree Right'
              : flow === 'left'
                ? 'Tree Left'
                : flow === 'up'
                  ? 'Org Up'
                  : 'Split'
        }`
      );
    },
    [readOnly, updateNodeById, commitTree, showToast]
  );

  const toggleCollapseAll = useCallback(
    (collapse: boolean) => {
      const cur = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId)?.root;
      if (!cur) return;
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
      updateAnyNodeById(targetId, (n) => ({ ...n, color }), true);
    },
    [readOnly, updateAnyNodeById]
  );

  const toggleNodeTask = useCallback(
    (targetId: string) => {
      if (readOnly) return;
      updateAnyNodeById(
        targetId,
        (n) => ({
          ...n,
          isTask: !n.isTask,
          done: !n.isTask ? Boolean(n.done) : false,
        }),
        true
      );
    },
    [readOnly, updateAnyNodeById]
  );

  const toggleNodeDone = useCallback(
    (targetId: string) => {
      if (readOnly) return;
      updateAnyNodeById(
        targetId,
        (n) => ({
          ...n,
          isTask: true,
          done: !n.done,
        }),
        true
      );
    },
    [readOnly, updateAnyNodeById]
  );

  const setNodeIcon = useCallback(
    (targetId: string, icon: MindMapNodeIcon) => {
      if (readOnly) return;
      updateAnyNodeById(targetId, (n) => ({ ...n, icon }), true);
    },
    [readOnly, updateAnyNodeById]
  );

  const toggleCollapse = useCallback(
    (targetId: string) => {
      updateAnyNodeById(targetId, (n) => ({ ...n, collapsed: !n.collapsed }), false);
    },
    [updateAnyNodeById]
  );

  const setLayoutMode = useCallback(
    (mode: MindMapLayoutMode) => {
      const cur = docRef.current.sheets.find((s) => s.id === docRef.current.activeSheetId)?.root;
      if (!cur) return;
      setBranchAddMenu(null);
      if (
        mode === 'outline' ||
        mode === 'matrix' ||
        mode === 'timeline' ||
        mode === 'fishbone' ||
        mode === 'brace'
      ) {
        commitTree({ ...cur, layout: mode }, true);
        return;
      }
      if (
        !effectiveReadOnly &&
        selectedId &&
        selectedId !== cur.id &&
        cur.layout !== 'outline' &&
        cur.layout !== 'matrix' &&
        (mode === 'down' || mode === 'right' || mode === 'balanced') &&
        (cur.layout === 'balanced' || !cur.layout)
      ) {
        setNodeSubtreeLayout(selectedId, mode);
        return;
      }
      commitTree({ ...cur, layout: mode }, true);
    },
    [commitTree, effectiveReadOnly, selectedId, setNodeSubtreeLayout]
  );

  const applyThemePreset = useCallback(
    (presetId: MindMapThemePreset) => {
      const preset = THEME_PRESETS.find((t) => t.id === presetId) ?? THEME_PRESETS[0];
      updateActiveSheet((sh) => {
        const recolorTree = (n: MindMapNode, depth: number, branchIdx: number): MindMapNode => {
          const nextCol =
            depth === 0
              ? preset.rootBg
              : depth === 1
                ? preset.palette[branchIdx % preset.palette.length]
                : preset.palette[branchIdx % preset.palette.length];
          return {
            ...n,
            color: nextCol,
            children: n.children.map((ch, idx) =>
              recolorTree(ch, depth + 1, depth === 0 ? idx : branchIdx)
            ),
          };
        };
        return {
          ...sh,
          themePreset: presetId,
          root: recolorTree(sh.root, 0, 0),
        };
      }, true);
      showToast(`Theme: ${preset.label}`);
    },
    [updateActiveSheet, showToast]
  );

  const addFloatingTopic = useCallback(() => {
    if (readOnly) return;
    const fId = makeMindMapId('ft');
    const b = layout.bounds;
    const count = activeSheet.floatingTopics.length;
    const fx = Math.round((Number.isFinite(b.maxX) ? b.maxX : 120) + 70);
    const fy = Math.round(-60 + count * 68);
    updateActiveSheet((sh) => ({
      ...sh,
      floatingTopics: [
        ...sh.floatingTopics,
        {
          id: fId,
          text: 'Floating Note',
          color: '#0284c7',
          floatingX: fx,
          floatingY: fy,
          children: [],
        },
      ],
    }), true);
    focusNodeEditor(fId, true);
  }, [readOnly, layout.bounds, activeSheet.floatingTopics.length, updateActiveSheet, focusNodeEditor]);

  const toggleBoundaryOnNode = useCallback(
    (nodeId: string) => {
      if (readOnly) return;
      updateActiveSheet((sh) => {
        const exists = sh.boundaries.find((b) => b.nodeId === nodeId);
        if (exists) {
          setEditingBoundaryId(null);
          return {
            ...sh,
            boundaries: sh.boundaries.filter((b) => b.nodeId !== nodeId),
          };
        }
        const bId = makeMindMapId('bnd');
        setEditingBoundaryId(bId);
        return {
          ...sh,
          boundaries: [
            ...sh.boundaries,
            {
              id: bId,
              nodeId,
              label: 'Group',
              color: '#0284c7',
              variant: 'rounded',
            },
          ],
        };
      }, true);
    },
    [readOnly, updateActiveSheet]
  );

  const addSummaryForNode = useCallback(
    (nodeId: string) => {
      if (readOnly) return;
      const cur = activeSheet.root;
      const target = findNodeAndParent(cur, nodeId);
      if (!target) return;

      // If node has children, summarize all its children; else summarize sibling pair starting here
      if (target.node.children.length > 0) {
        const sId = makeMindMapId('sum');
        updateActiveSheet((sh) => ({
          ...sh,
          summaries: [
            ...sh.summaries,
            {
              id: sId,
              parentId: target.node.id,
              startIdx: 0,
              endIdx: target.node.children.length - 1,
              text: 'Key Takeaway',
              color: '#7c3aed',
            },
          ],
        }), true);
        setEditingSummaryId(sId);
        return;
      }

      if (target.parent && target.index >= 0) {
        const sId = makeMindMapId('sum');
        const endIdx = Math.min(target.parent.children.length - 1, target.index + 1);
        updateActiveSheet((sh) => ({
          ...sh,
          summaries: [
            ...sh.summaries,
            {
              id: sId,
              parentId: target.parent!.id,
              startIdx: target.index,
              endIdx,
              text: 'Summary',
              color: '#7c3aed',
            },
          ],
        }), true);
        setEditingSummaryId(sId);
      } else {
        showToast('Select a branch with children or siblings for Summary');
      }
    },
    [readOnly, activeSheet.root, updateActiveSheet, showToast]
  );

  const openBranchAddPicker = useCallback(
    (nodeId: string, side: MindMapBranchSide, triggerEl?: HTMLElement | null) => {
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
        const rawX = side === 'left' ? pn.x : side === 'right' ? pn.x + pn.w : pn.x + pn.w / 2;
        const rawY = side === 'up' ? pn.y : side === 'down' ? pn.y + pn.h : pn.y + pn.h / 2;
        setBranchAddMenu({
          nodeId,
          side,
          anchorX: Math.round(panRef.current.x + rawX * zoomRef.current),
          anchorY: Math.round(panRef.current.y + rawY * zoomRef.current),
        });
      }
    },
    [layout.nodes]
  );

  // Sheet Tabs CRUD
  const switchSheet = (sheetId: string) => {
    setDrillRootId(null);
    setBranchAddMenu(null);
    const target = doc.sheets.find((s) => s.id === sheetId);
    if (!target) return;
    setSelectedId(target.root.id);
    commitDoc({ ...doc, activeSheetId: sheetId }, false);
    hasAutoFittedRef.current = false;
  };

  const addNewSheet = () => {
    if (readOnly) return;
    const nextNum = doc.sheets.length + 1;
    const fresh = createDefaultSheet(`Sheet ${nextNum}`);
    commitDoc(
      {
        ...doc,
        activeSheetId: fresh.id,
        sheets: [...doc.sheets, fresh],
      },
      true
    );
    setDrillRootId(null);
    setSelectedId(fresh.root.id);
    hasAutoFittedRef.current = false;
  };

  const deleteSheet = (sheetId: string) => {
    if (readOnly || doc.sheets.length <= 1) return;
    const nextSheets = doc.sheets.filter((s) => s.id !== sheetId);
    const nextActive =
      doc.activeSheetId === sheetId ? nextSheets[0].id : doc.activeSheetId;
    commitDoc(
      {
        ...doc,
        activeSheetId: nextActive,
        sheets: nextSheets,
      },
      true
    );
    setDrillRootId(null);
    hasAutoFittedRef.current = false;
  };

  // Exports
  const handleCopyMarkdown = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(serializeTreeToMarkdown(displayedRoot));
      showToast('Outline copied');
    } catch {
      // ignore
    }
  }, [displayedRoot, showToast]);

  const handleExportSvg = useCallback(() => {
    const svg = buildMindMapSvgString(activeSheet, displayedRoot, layoutMode, layout);
    downloadSvgFile(svg, activeSheet.name.toLowerCase().replace(/\s+/g, '-') || 'mindmap');
    setExportMenuOpen(false);
    showToast('SVG downloaded');
  }, [activeSheet, displayedRoot, layoutMode, layout, showToast]);

  const handleExportPng = useCallback(async () => {
    const svg = buildMindMapSvgString(activeSheet, displayedRoot, layoutMode, layout);
    const ok = await downloadPngFromSvg(
      svg,
      activeSheet.name.toLowerCase().replace(/\s+/g, '-') || 'mindmap'
    );
    setExportMenuOpen(false);
    showToast(ok ? 'PNG downloaded' : 'PNG export failed');
  }, [activeSheet, displayedRoot, layoutMode, layout, showToast]);

  const handleExportPdf = useCallback(() => {
    const svg = buildMindMapSvgString(activeSheet, displayedRoot, layoutMode, layout);
    printSvgAsPdf(svg, `${displayedRoot.text || activeSheet.name} — Mind Map`);
    setExportMenuOpen(false);
  }, [activeSheet, displayedRoot, layoutMode, layout]);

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
    walk(displayedRoot);
    return {
      nodes: nodes + activeSheet.floatingTopics.length,
      branches: displayedRoot.children.length,
      tasks,
      done,
    };
  }, [displayedRoot, activeSheet.floatingTopics.length]);

  const selectedInfo = useMemo(
    () => findNodeAndParent(displayedRoot, selectedId),
    [displayedRoot, selectedId]
  );
  const selectedFloating = useMemo(
    () => activeSheet.floatingTopics.find((f) => f.id === selectedId) ?? null,
    [activeSheet.floatingTopics, selectedId]
  );
  const selectedNode: MindMapNode = selectedFloating ?? selectedInfo?.node ?? displayedRoot;
  const selectedIsRoot = !selectedFloating && selectedNode.id === displayedRoot.id;
  const selectedPositioned = useMemo(
    () => layout.nodes.find((n) => n.node.id === selectedNode.id),
    [layout.nodes, selectedNode.id]
  );
  const canIndent = !selectedIsRoot && !selectedFloating && (selectedInfo?.index ?? 0) > 0;
  const canOutdent =
    !selectedIsRoot &&
    !selectedFloating &&
    Boolean(selectedInfo?.parent && selectedInfo.parent.id !== displayedRoot.id);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const matchingIds = useMemo(() => {
    if (!normalizedSearch) return new Set<string>();
    const hits = new Set<string>();
    const walk = (n: MindMapNode) => {
      if (
        n.text.toLowerCase().includes(normalizedSearch) ||
        (n.note && n.note.toLowerCase().includes(normalizedSearch)) ||
        (n.labels && n.labels.some((l) => l.toLowerCase().includes(normalizedSearch)))
      ) {
        hits.add(n.id);
      }
      n.children.forEach(walk);
    };
    walk(displayedRoot);
    activeSheet.floatingTopics.forEach((ft) => {
      if (ft.text.toLowerCase().includes(normalizedSearch)) hits.add(ft.id);
    });
    return hits;
  }, [displayedRoot, activeSheet.floatingTopics, normalizedSearch]);

  useEffect(() => {
    if (!normalizedSearch || matchingIds.size === 0 || layoutMode === 'outline' || layoutMode === 'matrix') return;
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

  // Keyboard shortcuts
  const handleCanvasKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (editingId) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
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
        if (relatingFromId) {
          setRelatingFromId(null);
          return;
        }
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

      if (!effectiveReadOnly && e.key === 'Tab') {
        e.preventDefault();
        if (!selectedFloating) addChildNode(selectedId);
        return;
      }
      if (!effectiveReadOnly && e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        focusNodeEditor(selectedId, false);
        return;
      }
      if (!effectiveReadOnly && e.key === 'F2') {
        e.preventDefault();
        focusNodeEditor(selectedId, true);
        return;
      }
      if (!effectiveReadOnly && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        deleteNodeById(selectedId);
        return;
      }
      if (!effectiveReadOnly && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        moveSibling(selectedId, e.key === 'ArrowUp' ? -1 : 1);
        return;
      }

      if (
        layoutMode !== 'outline' &&
        layoutMode !== 'matrix' &&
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
      effectiveReadOnly,
      relatingFromId,
      branchAddMenu,
      isFullscreen,
      selectedId,
      selectedFloating,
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

  // Viewport pan & touch handlers
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('[data-mm-add-menu]')) return;
    if ((e.target as HTMLElement | null)?.closest('button, textarea, input, select, a')) return;
    if ((e.target as HTMLElement | null)?.closest('[data-mm-node-id]')) return;
    setBranchAddMenu(null);
    setTemplatesMenuOpen(false);
    setThemeMenuOpen(false);
    setExportMenuOpen(false);
    setEditingId(null);
    if (isCanvasLocked) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const startPanX = panRef.current.x;
    const startPanY = panRef.current.y;
    const pointerId = e.pointerId;
    const targetEl = e.currentTarget;
    try {
      targetEl.setPointerCapture(pointerId);
    } catch {
      // ignore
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

  const handleViewportTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isCanvasLocked) return;
    if ((e.target as HTMLElement | null)?.closest('[data-mm-add-menu]')) return;
    if ((e.target as HTMLElement | null)?.closest('button, textarea, input, select, a')) return;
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
    if (isCanvasLocked) return;
    const tp = touchPanRef.current;
    if (!tp || dragState) return;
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
      const nextZoom = Math.max(0.4, Math.min(1.8, Number((tp.startZoom * scale).toFixed(2))));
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
    if (Math.abs(relY) > Math.abs(relX) * 1.15) return relY > 0 ? 'down' : 'up';
    return relX < 0 ? 'left' : 'right';
  };

  const handleNodePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    pn: PositionedNode
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button, textarea, input, select, a')) return;
    e.stopPropagation();

    // If Relationship connection mode is active, connect from relatingFromId -> pn.node.id!
    if (relatingFromId) {
      if (relatingFromId !== pn.node.id) {
        const relId = makeMindMapId('rel');
        updateActiveSheet((sh) => ({
          ...sh,
          relationships: [
            ...sh.relationships,
            {
              id: relId,
              fromId: relatingFromId,
              toId: pn.node.id,
              label: 'Relates to',
              color: '#f59e0b',
              style: 'dashed',
            },
          ],
        }), true);
        setEditingRelId(relId);
        showToast('Relationship created');
      }
      setRelatingFromId(null);
      return;
    }

    // When canvas is locked and not actively editing nodes, allow native vertical page scroll
    if (isCanvasLocked && effectiveReadOnly) {
      setSelectedId(pn.node.id);
      setBranchAddMenu(null);
      return;
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const startPanX = panRef.current.x;
    const startPanY = panRef.current.y;
    const startFloatX = pn.node.floatingX ?? pn.x;
    const startFloatY = pn.node.floatingY ?? pn.y;
    const isRoot = pn.depth === 0 && !pn.isFloating;
    const shouldPanOnDrag =
      !isCanvasLocked &&
      (effectiveReadOnly || isRoot || (e.pointerType === 'touch' && !pn.isFloating));
    const blockDragOnLocked =
      isCanvasLocked && (isRoot || (e.pointerType === 'touch' && !pn.isFloating));
    let moved = false;
    let draggingNode = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const dist = Math.hypot(dx, dy);

      if (blockDragOnLocked) {
        if (dist > 4) moved = true;
        return;
      }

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

      if (pn.isFloating && dist > 4) {
        moved = true;
        const nx = Math.round(startFloatX + dx / Math.max(0.2, zoomRef.current));
        const ny = Math.round(startFloatY + dy / Math.max(0.2, zoomRef.current));
        updateActiveSheet(
          (sh) => ({
            ...sh,
            floatingTopics: sh.floatingTopics.map((f) =>
              f.id === pn.node.id ? { ...f, floatingX: nx, floatingY: ny } : f
            ),
          }),
          false
        );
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
          if (hitEl) dropSide = detectDropSideOnElement(hitEl, ev.clientX, ev.clientY);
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
          const side = hitEl ? detectDropSideOnElement(hitEl, ev.clientX, ev.clientY) : null;
          reparentNode(pn.node.id, hitId, side);
        }
        setDragState(null);
      } else if (!moved) {
        setSelectedId(pn.node.id);
        setBranchAddMenu(null);
        if (!effectiveReadOnly) {
          focusNodeEditor(
            pn.node.id,
            ['New branch', 'New topic', 'Sub-topic', 'Sub-topic 1', 'Sub-topic 2', 'Floating Note'].includes(
              pn.node.text
            )
          );
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isCanvasLocked) return;
    if (layoutMode === 'outline' || layoutMode === 'matrix') return;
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
    const numStr = activeSheet.autoNumbering ? hierarchicalNumbers.get(node.id) : undefined;
    const rollup = taskRollups.get(node.id);

    return (
      <div key={node.id} className={`relative flex flex-col ${isRoot ? '' : 'pl-6 pt-1.5'}`}>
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
              isRoot ? 'font-semibold text-[13px]' : 'bg-white dark:bg-slate-900 text-xs font-medium'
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
            <span style={{ backgroundColor: accent }} className="w-2 h-2 rounded-full shrink-0" />
            {numStr && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500">{numStr}.</span>
            )}
            {node.markers?.map((m, mi) => (
              <span key={mi} className="text-xs leading-none">{m}</span>
            ))}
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
                updateAnyNodeById(node.id, (n) => ({ ...n, text: e.target.value }), shouldPush);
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
                } else if ((e.key === 'Backspace' || e.key === 'Delete') && !node.text && !isRoot) {
                  e.preventDefault();
                  deleteNodeById(node.id);
                }
              }}
              placeholder="Idea…"
              style={{ width: `${Math.max(8, Math.min(34, (node.text || '').length + 2))}ch` }}
              className={`bg-transparent border-none outline-none text-slate-800 dark:text-slate-100 min-w-[70px] max-w-[300px] ${
                node.isTask && node.done ? 'line-through opacity-60' : ''
              }`}
            />
            {hasChildren && rollup && rollup.total > 0 && (
              <TaskProgressRing done={rollup.done} total={rollup.total} color={accent} />
            )}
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
          <div className="pl-3 pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{node.note}</div>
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
    const isActiveMenu = branchAddMenu?.nodeId === nodeId && branchAddMenu?.side === side;
    return (
      <button
        type="button"
        title={title}
        aria-label={title}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          if (isActiveMenu) setBranchAddMenu(null);
          else openBranchAddPicker(nodeId, side, e.currentTarget);
        }}
        className={`absolute ${posClass} w-5 h-5 rounded-full border shadow-xs flex items-center justify-center m3-spring z-20 ${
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

  const nodePosLookup = useMemo(() => {
    const map = new Map<string, PositionedNode>();
    layout.nodes.forEach((pn) => map.set(pn.node.id, pn));
    return map;
  }, [layout.nodes]);

  const activeRel: MindMapRelationship | null = useMemo(
    () => activeSheet.relationships.find((r) => r.id === editingRelId) ?? null,
    [activeSheet.relationships, editingRelId]
  );
  const activeBoundary: MindMapBoundary | null = useMemo(
    () => activeSheet.boundaries.find((b) => b.id === editingBoundaryId) ?? null,
    [activeSheet.boundaries, editingBoundaryId]
  );
  const activeSummary = useMemo(
    () => activeSheet.summaries.find((s) => s.id === editingSummaryId) ?? null,
    [activeSheet.summaries, editingSummaryId]
  );

  // Read-only tight inline preview fit around computed mind map bounds
  const inlinePreviewFit = useMemo(
    () =>
      computePreviewBoxFit(
        layout.nodes.length > 0
          ? {
              minX: layout.bounds.minX,
              minY: layout.bounds.minY,
              maxX: layout.bounds.maxX,
              maxY: layout.bounds.maxY,
            }
          : null,
        viewportDims.w || 640,
        {
          pad: 20,
          topReserve: doc.inlineZen ? 0 : PREVIEW_TOP_RESERVE_PX,
          minHeight: 112,
          maxHeight: 360,
          emptyHeight: 120,
          minScale: 0.35,
          maxScale: 1.05,
        }
      ),
    [layout.nodes.length, layout.bounds, viewportDims.w, doc.inlineZen]
  );

  const canvasShell = (
    <div
      tabIndex={0}
      onKeyDown={handleCanvasKeyDown}
      data-no-drawer-swipe="true"
      data-mindmap-root="true"
      className={`${
        isFullscreen
          ? 'fixed inset-0 sm:inset-3 z-[120] h-[100dvh] sm:h-auto rounded-none sm:rounded-xl shadow-2xl flex flex-col border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950'
          : doc.inlineZen
            ? 'jl-inline-block my-[var(--jl-box-gap-y)] relative flex flex-col border-0 bg-transparent shadow-none p-0'
            : 'jl-inline-block jl-box-compact relative flex flex-col border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950'
      } overflow-hidden outline-none`}
    >
      {/* Floating Exit Zen Button */}
      {isFullscreen && zenMode && (
        <button
          type="button"
          data-testid="exit-zen-btn"
          onClick={exitFullscreen}
          className="fixed top-3 right-3 z-[150] min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-lg text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Minimize2 className="w-4 h-4" />
          <span>Exit Zen</span>
        </button>
      )}

      {/* Inline Headerless Floating Corner Title & Controls */}
      {!isFullscreen && !doc.inlineZen && customTitle && (
        <InlineFloatingTitle title={customTitle} />
      )}
      {!isFullscreen && !doc.inlineZen && (
        <InlineFloatingControls
          accent="emerald"
          onZen={() => commitDoc({ ...doc, inlineZen: true }, false)}
          onEditFullscreen={openFullscreenEdit}
          editTitle="Edit mind map in full screen"
        />
      )}

      {/* Fullscreen Top Toolbar (inline header removed in UI-2) */}
      {!zenMode && isFullscreen && (
      <div className="px-2.5 sm:px-3 py-1.5 sm:py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/75 flex items-center justify-between gap-2 flex-wrap shrink-0">
        {/* Left: Minimal icon inline (+ optional custom title), editable title + stats in fullscreen */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <GitFork className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          {isFullscreen ? (
            <>
              {effectiveReadOnly ? (
                customTitle ? (
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {customTitle}
                  </span>
                ) : null
              ) : (
                <input
                  type="text"
                  data-testid="block-title-input"
                  value={doc.title || ''}
                  onChange={(e) => commitDoc({ ...doc, title: e.target.value }, false)}
                  placeholder="Mind map title…"
                  className="bg-transparent outline-none text-xs font-semibold text-slate-900 dark:text-slate-100 w-36 sm:w-52 truncate border-b border-transparent focus:border-slate-300 dark:focus:border-slate-600"
                />
              )}
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">·</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap hidden sm:inline">
                {stats.nodes} nodes
                {stats.tasks > 0 ? ` · ${stats.done}/${stats.tasks} tasks` : ''}
              </span>
              {copiedMsg && (
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                  · {copiedMsg}
                </span>
              )}
            </>
          ) : customTitle ? (
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate min-w-0 flex-1">
              {customTitle}
            </span>
          ) : null}
        </div>

        {/* Center / Right Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap relative">
          {!isFullscreen ? (
            <>
              <button
                type="button"
                data-testid="block-zen-btn"
                onClick={() => commitDoc({ ...doc, inlineZen: true }, false)}
                title="Zen view (hide card frame inline)"
                aria-label="Zen view"
                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors"
              >
                <Eye className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="block-edit-fullscreen-btn"
                onClick={openFullscreenEdit}
                title="Edit mind map in full screen"
                aria-label="Edit in full screen"
                className="min-w-[44px] min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <>
              {/* Structure Switcher */}
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                {(
                  [
                    { id: 'balanced', label: 'Radial', icon: Network },
                    { id: 'right', label: 'Tree', icon: Workflow },
                    { id: 'down', label: 'Org', icon: GitFork },
                    { id: 'timeline', label: 'Timeline', icon: Calendar },
                    { id: 'fishbone', label: 'Fishbone', icon: GitBranch },
                    { id: 'brace', label: 'Brace', icon: Compass },
                    { id: 'matrix', label: 'Matrix', icon: Table2 },
                    { id: 'outline', label: 'Outline', icon: ListTree },
                  ] as const
                ).map((opt) => {
                  const IconComp = opt.icon;
                  const active = layoutMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.label}
                      onClick={() => setLayoutMode(opt.id)}
                      className={`h-6 px-1.5 sm:px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <IconComp className="w-3 h-3" />
                      <span className="hidden lg:inline">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Pitch Presentation Mode */}
              <button
                type="button"
                title="Start fullscreen Pitch presentation slideshow"
                onClick={() => setPitchModeOpen(true)}
                className="h-7 px-2 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
              >
                <Presentation className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Present</span>
              </button>

              {/* Templates Picker */}
              {!effectiveReadOnly && (
                <>
                  <button
                    ref={templatesBtnRef}
                    type="button"
                    title="Load starter Xmind template"
                    onClick={() => {
                      setTemplatesMenuOpen((v) => !v);
                      setThemeMenuOpen(false);
                      setExportMenuOpen(false);
                    }}
                    className={`h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                      templatesMenuOpen
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                    }`}
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">Templates</span>
                  </button>
                  <FloatingPortalMenu
                    open={templatesMenuOpen}
                    onClose={() => setTemplatesMenuOpen(false)}
                    anchorRef={templatesBtnRef}
                    align="right"
                    width={288}
                    mobileSheet
                    title="Mind Map Templates"
                    className="p-2 flex flex-col gap-1"
                  >
                    {noteMarkdown && noteMarkdown.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          const rootNode = convertMarkdownToMindMapTree(
                            noteMarkdown,
                            noteTitle || 'Current Note'
                          );
                          updateActiveSheet(
                            (sh) => ({
                              ...sh,
                              root: rootNode,
                              floatingTopics: [],
                              relationships: [],
                              boundaries: [],
                              summaries: [],
                            }),
                            true
                          );
                          setDrillRootId(null);
                          setSelectedId(rootNode.id);
                          setTemplatesMenuOpen(false);
                          hasAutoFittedRef.current = false;
                          showToast('Imported headings & lists from current note');
                        }}
                        className="text-left px-2.5 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50 transition-colors mb-1"
                      >
                        <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
                          <span>Import Current Note Structure</span>
                          <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                            Note → Map
                          </span>
                        </div>
                        <div className="text-[10.5px] text-emerald-700/80 dark:text-emerald-300/80">
                          Convert note headings, bullets & checklists into branches
                        </div>
                      </button>
                    )}
                    {MIND_MAP_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          const sh = tpl.createSheet();
                          updateActiveSheet(() => ({ ...sh, id: activeSheet.id }), true);
                          setDrillRootId(null);
                          setSelectedId(sh.root.id);
                          setTemplatesMenuOpen(false);
                          hasAutoFittedRef.current = false;
                          showToast(`Loaded: ${tpl.name}`);
                        }}
                        className="text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-between">
                          <span>{tpl.name}</span>
                          <span className="text-[10px] font-normal text-slate-400">{tpl.category}</span>
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {tpl.description}
                        </div>
                      </button>
                    ))}
                  </FloatingPortalMenu>
                </>
              )}

              {/* Theme / Edge Style / Auto-Numbering / Mini-Map Menu */}
              <button
                ref={themeBtnRef}
                type="button"
                title="Themes, edge style, auto-numbering & mini-map"
                onClick={() => {
                  setThemeMenuOpen((v) => !v);
                  setTemplatesMenuOpen(false);
                  setExportMenuOpen(false);
                }}
                className={`h-7 px-2 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                  themeMenuOpen
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Style</span>
              </button>
              <FloatingPortalMenu
                open={themeMenuOpen}
                onClose={() => setThemeMenuOpen(false)}
                anchorRef={themeBtnRef}
                align="right"
                width={288}
                mobileSheet
                title="Map Theme & Style"
                className="p-3 flex flex-col gap-3"
              >
                {!effectiveReadOnly && (
                  <>
                    <div>
                      <div className="text-[10.5px] font-semibold text-slate-500 mb-1">
                        Color Theme
                      </div>
                      <div className="grid grid-cols-1 gap-1">
                        {THEME_PRESETS.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => applyThemePreset(t.id)}
                            className={`px-2 py-1.5 rounded-lg border text-left flex items-center justify-between ${
                              (activeSheet.themePreset || 'default') === t.id
                                ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40'
                                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div>
                              <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                                {t.label}
                              </div>
                              <div className="text-[10px] text-slate-500">{t.sub}</div>
                            </div>
                            <div className="flex items-center gap-0.5">
                              {t.palette.slice(0, 4).map((hex, hi) => (
                                <span
                                  key={hi}
                                  style={{ backgroundColor: hex }}
                                  className="w-2.5 h-2.5 rounded-full"
                                />
                              ))}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10.5px] font-semibold text-slate-500 mb-1">
                        Branch Line Style
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'curved', label: 'Curved' },
                            { id: 'tapered', label: 'Tapered' },
                            { id: 'elbow', label: 'Elbow' },
                            { id: 'straight', label: 'Straight' },
                            { id: 'sketch', label: 'Hand-Drawn' },
                          ] as { id: MindMapEdgeStyle; label: string }[]
                        ).map((es) => (
                          <button
                            key={es.id}
                            type="button"
                            onClick={() =>
                              updateActiveSheet((sh) => ({ ...sh, edgeStyle: es.id }), true)
                            }
                            className={`h-6 px-1.5 rounded border text-[10.5px] font-medium ${
                              (activeSheet.edgeStyle || 'curved') === es.id
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {es.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                <div className="flex flex-col gap-1.5 pt-1 border-t border-slate-200 dark:border-slate-800">
                  <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                    <span>Auto Branch Numbering (1.1, 1.2)</span>
                    <input
                      type="checkbox"
                      disabled={effectiveReadOnly}
                      checked={Boolean(activeSheet.autoNumbering)}
                      onChange={(e) =>
                        updateActiveSheet(
                          (sh) => ({ ...sh, autoNumbering: e.target.checked }),
                          true
                        )
                      }
                      className="accent-emerald-600"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                    <span>Show Corner Mini-Map Radar</span>
                    <input
                      type="checkbox"
                      checked={activeSheet.showMiniMap !== false}
                      onChange={(e) =>
                        updateActiveSheet(
                          (sh) => ({ ...sh, showMiniMap: e.target.checked }),
                          false
                        )
                      }
                      className="accent-emerald-600"
                    />
                  </label>
                </div>
              </FloatingPortalMenu>

              {/* Search Toggle */}
              <button
                type="button"
                title="Search nodes, notes & labels"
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

              {/* Undo / Redo */}
              {!effectiveReadOnly && (
                <div className="inline-flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-800 pl-1">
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
              {layoutMode !== 'outline' && layoutMode !== 'matrix' && (
                <div className="inline-flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-800 pl-1">
                  <button
                    type="button"
                    title="Zoom out"
                    onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
                    className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Reset zoom to 100%"
                    onClick={() => setZoom(1)}
                    className="h-7 px-1 rounded-lg text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    title="Zoom in"
                    onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
                    className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Fit entire mind map"
                    onClick={() => fitView(layout)}
                    className="h-7 px-1.5 rounded-lg text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <ScanSearch className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Export / Convert / Zen / Lock / Done */}
              <div className="inline-flex items-center gap-1 border-l border-slate-200 dark:border-slate-800 pl-1 relative">
                <button
                  ref={exportBtnRef}
                  type="button"
                  title="Export PNG, PDF, SVG, Markdown or Convert to Note"
                  onClick={() => {
                    setExportMenuOpen((v) => !v);
                    setTemplatesMenuOpen(false);
                    setThemeMenuOpen(false);
                  }}
                  className="h-7 px-2 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Export</span>
                </button>
                <FloatingPortalMenu
                  open={exportMenuOpen}
                  onClose={() => setExportMenuOpen(false)}
                  anchorRef={exportBtnRef}
                  align="right"
                  width={236}
                  mobileSheet
                  title="Export Mind Map"
                  className="p-1.5 flex flex-col gap-0.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={handleExportPng}
                    className="px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 min-h-[44px]"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Download PNG Image (2x)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 min-h-[44px]"
                  >
                    <FileText className="w-3.5 h-3.5 text-rose-600" />
                    <span>Print / Save as PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSvg}
                    className="px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 min-h-[44px]"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-600" />
                    <span>Download SVG Vector</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleCopyMarkdown();
                      setExportMenuOpen(false);
                    }}
                    className="px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-slate-700 dark:text-slate-200 min-h-[44px]"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                    <span>Copy Markdown Outline</span>
                  </button>
                  {onConvertToNoteBlocks && (
                    <button
                      type="button"
                      onClick={() => {
                        onConvertToNoteBlocks(convertMindMapSheetToMarkdown(activeSheet));
                        setExportMenuOpen(false);
                        showToast('Inserted note outline below');
                      }}
                      className="mt-1 pt-1.5 border-t border-slate-100 dark:border-slate-800 px-2.5 py-2 rounded-lg text-left hover:bg-emerald-50 dark:hover:bg-emerald-950/50 flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium min-h-[44px]"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Convert Map → Note Blocks</span>
                    </button>
                  )}
                </FloatingPortalMenu>

                <button
                  type="button"
                  onClick={openFullscreenZen}
                  title="Zen view (read-only)"
                  aria-label="Zen view"
                  className="w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>

                {!effectiveReadOnly && (
                  <button
                    type="button"
                    title="Reset active sheet"
                    onClick={() => {
                      setBranchAddMenu(null);
                      const fresh = createDefaultSheet(activeSheet.name);
                      updateActiveSheet(() => ({ ...fresh, id: activeSheet.id }), true);
                      setDrillRootId(null);
                      setSelectedId(fresh.root.id);
                      setEditingId(null);
                      window.requestAnimationFrame(() =>
                        fitView(
                          computeMindMapLayout(
                            fresh.root,
                            layoutMode === 'outline' || layoutMode === 'matrix' ? 'balanced' : layoutMode,
                            fresh
                          )
                        )
                      );
                    }}
                    className="w-7 h-7 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}

                {!effectiveReadOnly && (
                  <button
                    type="button"
                    title={
                      canvasLocked
                        ? 'Canvas pan locked — tap to unlock panning & zooming'
                        : 'Lock canvas position to prevent accidental panning'
                    }
                    aria-label={canvasLocked ? 'Unlock canvas panning' : 'Lock canvas panning'}
                    onClick={() => setCanvasLocked((v) => !v)}
                    className={`h-7 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors ${
                      canvasLocked
                        ? 'border-amber-400/70 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {canvasLocked ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">{canvasLocked ? 'Locked' : 'Lock'}</span>
                  </button>
                )}

                {effectiveReadOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setLocalUnlock(true);
                      onRequestUnlockEdit?.();
                    }}
                    className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                  >
                    <Unlock className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                )}

                <button
                  type="button"
                  title="Exit Full Screen (Esc)"
                  onClick={exitFullscreen}
                  className="h-7 px-2.5 rounded-lg border border-emerald-500/50 bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="sm:hidden">Done</span>
                  <span className="hidden sm:inline">Done / Exit Full Screen</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      )}

      {/* Drill-Down Focus Breadcrumb Bar */}
      {isFullscreen && !zenMode && breadcrumbTrail.length > 1 && (
        <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-amber-50/60 dark:bg-amber-950/30 flex items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold text-amber-700 dark:text-amber-300">Drill Down:</span>
            {breadcrumbTrail.map((crumb, idx) => (
              <React.Fragment key={crumb.id}>
                {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-400" />}
                <button
                  type="button"
                  onClick={() => {
                    if (crumb.id === fullRoot.id) setDrillRootId(null);
                    else setDrillRootId(crumb.id);
                    setSelectedId(crumb.id);
                    hasAutoFittedRef.current = false;
                  }}
                  className={`px-1.5 py-0.5 rounded hover:bg-amber-200/50 dark:hover:bg-amber-900/50 ${
                    idx === breadcrumbTrail.length - 1
                      ? 'font-bold text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {crumb.text || 'Idea'}
                </button>
              </React.Fragment>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setDrillRootId(null);
              hasAutoFittedRef.current = false;
            }}
            className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-[11px] font-semibold text-amber-800 dark:text-amber-200"
          >
            Exit Focus
          </button>
        </div>
      )}

      {/* Relating Mode Banner */}
      {isFullscreen && !zenMode && relatingFromId && (
        <div className="px-3 py-1.5 border-b border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200 shrink-0">
          <span className="font-medium">
            Click any destination node to draw a cross-topic Relationship arrow…
          </span>
          <button
            type="button"
            onClick={() => setRelatingFromId(null)}
            className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-amber-300 text-[11px] font-semibold"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Search Strip */}
      {isFullscreen && !zenMode && searchOpen && (
        <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center gap-2 shrink-0">
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search node text, subtitle notes, or #labels…"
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

      {/* Main Viewport */}
      {layoutMode === 'outline' ? (
        <div className={`overflow-auto p-4 ${isFullscreen ? 'flex-1' : 'min-h-[300px] max-h-[480px]'}`}>
          {renderOutlineBranch(displayedRoot, 0, true, 0)}
        </div>
      ) : layoutMode === 'matrix' ? (
        <MindMapMatrixView
          root={displayedRoot}
          selectedId={selectedId}
          readOnly={effectiveReadOnly}
          onSelect={(id) => setSelectedId(id)}
          onUpdateText={(id, text) => updateAnyNodeById(id, (n) => ({ ...n, text }), false)}
          onToggleDone={(id) => toggleNodeDone(id)}
          onAddChild={(parentId) => addChildNode(parentId)}
        />
      ) : (
        <CanvasPreviewLock
          locked={!isFullscreen}
          label="Mind map preview"
          onOpenFullscreen={() => {
            if (readOnly) {
              setLocalUnlock(true);
              onRequestUnlockEdit?.();
            }
            setIsFullscreen(true);
          }}
          className="w-full"
        >
        <div
          ref={viewportRef}
          data-no-drawer-swipe={!isFullscreen || isCanvasLocked ? undefined : 'true'}
          onPointerDown={isFullscreen ? handleViewportPointerDown : undefined}
          onTouchStart={isFullscreen ? handleViewportTouchStart : undefined}
          onTouchMove={isFullscreen ? handleViewportTouchMove : undefined}
          onTouchEnd={isFullscreen ? handleViewportTouchEnd : undefined}
          onTouchCancel={isFullscreen ? handleViewportTouchEnd : undefined}
          onWheel={isFullscreen ? handleWheel : undefined}
          style={{
            touchAction: !isFullscreen || isCanvasLocked ? 'pan-y' : 'none',
            height: !isFullscreen ? `${inlinePreviewFit.heightPx}px` : undefined,
            WebkitUserSelect: 'none',
            backgroundImage:
              'radial-gradient(circle, rgba(148, 163, 184, 0.35) 1px, transparent 1px)',
            backgroundSize: `${Math.max(12, Math.round(20 * (isFullscreen ? zoom : inlinePreviewFit.scale)))}px ${Math.max(12, Math.round(20 * (isFullscreen ? zoom : inlinePreviewFit.scale)))}px`,
            backgroundPosition: `${isFullscreen ? pan.x : inlinePreviewFit.offsetX}px ${isFullscreen ? pan.y : inlinePreviewFit.offsetY}px`,
          }}
          className={`relative overflow-hidden select-none ${
            !isFullscreen || isCanvasLocked ? 'touch-pan-y cursor-default' : 'touch-none'
          } ${
            !isFullscreen || isCanvasLocked
              ? ''
              : relatingFromId
                ? 'cursor-crosshair'
                : isPanning
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
          } ${isFullscreen ? 'flex-1' : 'w-full'}`}
        >
          {/* Transformed 1:1 Stage */}
          <div
            style={{
              transform: isFullscreen
                ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
                : `translate3d(${inlinePreviewFit.offsetX}px, ${inlinePreviewFit.offsetY}px, 0) scale(${inlinePreviewFit.scale})`,
              transformOrigin: '0 0',
            }}
            className="absolute inset-0 will-change-transform"
          >
            {/* Boundaries Layer */}
            {layout.boundaries.map((cb) => {
              const col = cb.boundary.color || '#0284c7';
              const isSelectedBnd = editingBoundaryId === cb.boundary.id;
              return (
                <div
                  key={cb.boundary.id}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => !effectiveReadOnly && setEditingBoundaryId(cb.boundary.id)}
                  style={{
                    left: `${cb.x}px`,
                    top: `${cb.y}px`,
                    width: `${cb.w}px`,
                    height: `${cb.h}px`,
                    borderColor: col,
                    backgroundColor: `${col}12`,
                    borderRadius: cb.boundary.variant === 'cloud' ? '28px' : '14px',
                  }}
                  className={`absolute border-2 border-dashed transition-opacity ${
                    isSelectedBnd ? 'ring-2 ring-offset-1 ring-sky-400' : ''
                  }`}
                >
                  {cb.boundary.label && (
                    <span
                      style={{ backgroundColor: col }}
                      className="inline-block px-2 py-0.5 text-[10.5px] font-bold text-white rounded-br-lg rounded-tl-md"
                    >
                      {cb.boundary.label}
                    </span>
                  )}
                </div>
              );
            })}

            {/* SVG Edges, Timeline/Fishbone Spines, Summaries & Relationships Layer */}
            <svg
              overflow="visible"
              className="absolute top-0 left-0 w-px h-px overflow-visible pointer-events-none"
            >
              <defs>
                <marker
                  id="mm-rel-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="currentColor" />
                </marker>
              </defs>

              {/* Timeline Spine */}
              {layout.timelineSpine && (
                <g>
                  <line
                    x1={layout.timelineSpine.x1}
                    y1={layout.timelineSpine.y1}
                    x2={layout.timelineSpine.x2}
                    y2={layout.timelineSpine.y2}
                    stroke="#059669"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                  {layout.timelineSpine.ticks.map((tk, ti) => (
                    <g key={ti}>
                      <circle cx={tk.x} cy={tk.y} r="6" fill="#ffffff" stroke={tk.color} strokeWidth="3" />
                      {tk.label && (
                        <text
                          x={tk.x}
                          y={tk.y + 18}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="600"
                          fill={tk.color}
                        >
                          {tk.label}
                        </text>
                      )}
                    </g>
                  ))}
                </g>
              )}

              {/* Fishbone Backbone */}
              {layout.fishboneSpine && (
                <line
                  x1={layout.fishboneSpine.x1}
                  y1={layout.fishboneSpine.y1}
                  x2={layout.fishboneSpine.x2}
                  y2={layout.fishboneSpine.y2}
                  stroke="#64748b"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              )}

              {/* Branch Edges */}
              {layout.edges.map((e) => {
                const isSelectedBranch = e.toNodeId === selectedId || e.fromNodeId === selectedId;
                const edgePath = buildEdgeSvgPath(e, activeSheet.edgeStyle || 'curved');
                if (edgePath.filled) {
                  return (
                    <path
                      key={e.id}
                      d={edgePath.d}
                      fill={e.color}
                      fillOpacity={isSelectedBranch ? 0.92 : 0.7}
                    />
                  );
                }
                return (
                  <path
                    key={e.id}
                    d={edgePath.d}
                    fill="none"
                    stroke={e.color}
                    strokeWidth={
                      isSelectedBranch ? (e.depth === 0 ? 3 : 2.25) : e.depth === 0 ? 2.4 : 1.75
                    }
                    strokeOpacity={isSelectedBranch ? 0.95 : 0.68}
                    strokeLinecap="round"
                  />
                );
              })}

              {/* Summary Curly Brackets */}
              {layout.summaries.map((s) => (
                <path
                  key={s.summary.id}
                  d={s.bracketPath}
                  fill="none"
                  stroke={s.summary.color || '#7c3aed'}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              ))}

              {/* Cross-Topic Relationships */}
              {activeSheet.relationships.map((rel) => {
                const from = nodePosLookup.get(rel.fromId);
                const to = nodePosLookup.get(rel.toId);
                if (!from || !to) return null;
                const rPath = buildRelationshipPath(from, to);
                const col = rel.color || '#f59e0b';
                return (
                  <g key={rel.id} style={{ color: col }}>
                    <path
                      d={rPath.d}
                      fill="none"
                      stroke={col}
                      strokeWidth={editingRelId === rel.id ? 2.8 : 2}
                      strokeDasharray={
                        rel.style === 'solid'
                          ? undefined
                          : rel.style === 'dotted'
                            ? '3 5'
                            : '6 4'
                      }
                      markerEnd="url(#mm-rel-arrow)"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Summary Label Nodes (clickable) */}
            {layout.summaries.map((s) => (
              <button
                key={s.summary.id}
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => !effectiveReadOnly && setEditingSummaryId(s.summary.id)}
                style={{
                  left: `${s.labelX}px`,
                  top: `${s.labelY}px`,
                  transform: s.side === 'left' ? 'translate(-100%, -50%)' : 'translate(0, -50%)',
                  borderColor: s.summary.color || '#7c3aed',
                  color: s.summary.color || '#7c3aed',
                }}
                className="absolute z-10 px-2.5 py-1 rounded-lg border bg-white dark:bg-slate-900 shadow-xs text-[11px] font-semibold whitespace-nowrap"
              >
                {s.summary.text || 'Summary'}
              </button>
            ))}

            {/* Relationship Clickable Labels */}
            {activeSheet.relationships.map((rel) => {
              const from = nodePosLookup.get(rel.fromId);
              const to = nodePosLookup.get(rel.toId);
              if (!from || !to) return null;
              const rPath = buildRelationshipPath(from, to);
              const col = rel.color || '#f59e0b';
              return (
                <button
                  key={`${rel.id}-lbl`}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => !effectiveReadOnly && setEditingRelId(rel.id)}
                  style={{
                    left: `${rPath.mx}px`,
                    top: `${rPath.my}px`,
                    transform: 'translate(-50%, -50%)',
                    borderColor: col,
                    color: col,
                  }}
                  className="absolute z-20 px-2 py-0.5 rounded-md border bg-white/95 dark:bg-slate-900/95 shadow-xs text-[10.5px] font-semibold whitespace-nowrap hover:scale-105 transition-transform"
                >
                  {rel.label || 'Relates'}
                </button>
              );
            })}

            {/* Positioned Tree Nodes + Floating Topics */}
            {layout.nodes.map((pn) => {
              const isRoot = pn.depth === 0 && !pn.isFloating;
              const isSelected = selectedId === pn.node.id;
              const isEditing = !readOnly && editingId === pn.node.id;
              const accent = pn.node.color || activeTheme.rootBg || '#059669';
              const isMatch = matchingIds.has(pn.node.id);
              const isDropTarget = dragState?.dropTargetId === pn.node.id;
              const isBeingDragged = dragState?.nodeId === pn.node.id;
              const numStr =
                activeSheet.autoNumbering && !pn.isFloating
                  ? hierarchicalNumbers.get(pn.node.id)
                  : undefined;
              const rollup = !pn.isFloating ? taskRollups.get(pn.node.id) : undefined;
              const showRing = Boolean(pn.hasChildren && rollup && rollup.total > 0);

              const incomingBlockedEdge: MindMapBranchSide | null = isRoot || pn.isFloating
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
              const nodeShape = pn.node.shape || 'auto';
              const shapeClass =
                nodeShape === 'pill'
                  ? 'rounded-full px-4'
                  : nodeShape === 'cloud'
                    ? 'rounded-[24px] px-4'
                    : nodeShape === 'underline'
                      ? 'rounded-none border-t-0 border-l-0 border-r-0 border-b-2 bg-transparent! shadow-none!'
                      : 'rounded-xl px-3';

              const linkedNoteObj = pn.node.linkNoteId
                ? availableNotes.find((an) => an.id === pn.node.linkNoteId)
                : null;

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
                          : `${accent}70`,
                    clipPath:
                      nodeShape === 'hexagon'
                        ? 'polygon(8% 0%, 92% 0%, 100% 50%, 92% 100%, 8% 100%, 0% 50%)'
                        : undefined,
                  }}
                  className={`group/mm absolute ${shapeClass} border py-1.5 flex flex-col justify-center transition-shadow ${
                    isRoot
                      ? 'text-white shadow-sm font-semibold text-[13px]'
                      : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs text-xs font-medium cursor-pointer'
                  } ${pn.isFloating ? 'border-dashed border-2' : ''} ${
                    isSelected
                      ? 'ring-2 ring-offset-2 ring-emerald-500/45 dark:ring-offset-slate-950 z-10'
                      : 'hover:shadow-sm'
                  } ${
                    isMatch ? 'ring-2 ring-amber-400 bg-amber-50 dark:bg-amber-950/60' : ''
                  } ${
                    isDropTarget ? 'ring-2 ring-emerald-500 scale-[1.03] z-20' : ''
                  } ${isBeingDragged ? 'opacity-45' : ''}`}
                >
                  {/* Callout Bubble attached above node */}
                  {pn.node.callout?.text?.trim() && (
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      style={{
                        borderColor: pn.node.callout.color || '#f59e0b',
                        backgroundColor: '#fffbeb',
                      }}
                      className="absolute -top-9 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-lg border text-[10px] font-semibold text-amber-900 shadow-xs whitespace-nowrap z-20 pointer-events-none"
                    >
                      {pn.node.callout.text}
                    </div>
                  )}

                  {/* Floating Badge */}
                  {pn.isFloating && (
                    <span className="absolute -top-2.5 left-2 px-1 rounded bg-sky-600 text-white text-[9px] font-semibold">
                      Floating
                    </span>
                  )}

                  {/* 4-Way Directional Quick-Add Handles */}
                  {!effectiveReadOnly && !pn.isFloating && (
                    <>
                      {incomingBlockedEdge !== 'left' &&
                        renderQuickAddHandle('Add Left', '-left-3.5 top-1/2 -translate-y-1/2', pn.node.id, 'left', showHandlesAlways)}
                      {incomingBlockedEdge !== 'right' &&
                        renderQuickAddHandle('Add Right', '-right-3.5 top-1/2 -translate-y-1/2', pn.node.id, 'right', showHandlesAlways)}
                      {incomingBlockedEdge !== 'down' &&
                        renderQuickAddHandle('Add Below', 'left-1/2 -translate-x-1/2 -bottom-3.5', pn.node.id, 'down', showHandlesAlways)}
                      {incomingBlockedEdge !== 'up' &&
                        renderQuickAddHandle('Add Above', 'left-1/2 -translate-x-1/2 -top-3.5', pn.node.id, 'up', showHandlesAlways)}
                    </>
                  )}

                  {isDropTarget && dragState?.dropSide && (
                    <span className="absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold whitespace-nowrap shadow-xs pointer-events-none capitalize">
                      Attach {dragState.dropSide}
                    </span>
                  )}

                  {/* Node Header Row */}
                  <div className="flex items-center gap-1 min-w-0">
                    {pn.node.isTask && (
                      <button
                        type="button"
                        disabled={effectiveReadOnly}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleNodeDone(pn.node.id);
                        }}
                        className={`shrink-0 ${
                          isRoot ? 'text-white/90 hover:text-white' : 'text-slate-400 hover:text-emerald-600'
                        }`}
                      >
                        {pn.node.done ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                      </button>
                    )}

                    {pn.node.priority && (
                      <span
                        className={`px-1 rounded text-[9px] font-bold shrink-0 ${
                          pn.node.priority === 1
                            ? 'bg-rose-500 text-white'
                            : pn.node.priority === 2
                              ? 'bg-amber-500 text-white'
                              : 'bg-sky-500 text-white'
                        }`}
                      >
                        P{pn.node.priority}
                      </span>
                    )}

                    {pn.node.markers?.map((m, mi) => (
                      <span key={mi} className="text-xs leading-none shrink-0">{m}</span>
                    ))}

                    {renderNodeGlyph(pn.node.icon, isRoot ? '#ffffff' : accent)}

                    {numStr && (
                      <span
                        className={`text-[10.5px] font-mono tabular-nums shrink-0 ${
                          isRoot ? 'text-white/80' : 'text-slate-400'
                        }`}
                      >
                        {numStr}.
                      </span>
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
                        onBlur={() => setEditingId((cur) => (cur === pn.node.id ? null : cur))}
                        onChange={(e) => {
                          const shouldPush = textCommitUndoArmedRef.current === pn.node.id;
                          textCommitUndoArmedRef.current = null;
                          updateAnyNodeById(
                            pn.node.id,
                            (n) => ({ ...n, text: e.target.value }),
                            shouldPush
                          );
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Tab' && !e.shiftKey && !pn.isFloating) {
                            e.preventDefault();
                            addChildNode(pn.node.id);
                          } else if (e.key === 'Tab' && e.shiftKey && !isRoot && !pn.isFloating) {
                            e.preventDefault();
                            outdentNode(pn.node.id);
                          } else if (e.key === 'Enter' && !e.altKey && !pn.isFloating) {
                            e.preventDefault();
                            addSiblingNode(pn.node.id, e.shiftKey ? 'before' : 'after');
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingId(null);
                          } else if ((e.key === 'Backspace' || e.key === 'Delete') && !pn.node.text && !isRoot) {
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
                          pn.node.isTask && pn.node.done ? 'line-through opacity-60' : ''
                        }`}
                      >
                        {pn.node.text || 'Untitled'}
                      </span>
                    )}

                    {/* Progress Ring on parent nodes with subtasks */}
                    {showRing && rollup && (
                      <TaskProgressRing
                        done={rollup.done}
                        total={rollup.total}
                        color={accent}
                        inverted={isRoot}
                      />
                    )}

                    {/* Link Click Button */}
                    {(pn.node.linkUrl || linkedNoteObj) && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (linkedNoteObj && onOpenNote) {
                            onOpenNote(linkedNoteObj.id);
                          } else if (pn.node.linkUrl) {
                            const safeUrl = /^https?:\/\//i.test(pn.node.linkUrl)
                              ? pn.node.linkUrl
                              : `https://${pn.node.linkUrl}`;
                            const a = document.createElement('a');
                            a.href = safeUrl;
                            a.target = '_blank';
                            a.rel = 'noopener noreferrer';
                            a.click();
                          }
                        }}
                        title={linkedNoteObj ? `Open note: ${linkedNoteObj.title}` : `Open link: ${pn.node.linkUrl}`}
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                          isRoot
                            ? 'bg-white/20 text-white hover:bg-white/30'
                            : 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 hover:bg-sky-100'
                        }`}
                      >
                        <ExternalLink className="w-2.5 h-2.5" />
                      </button>
                    )}

                    {/* Collapse / Expand Node Chip */}
                    {pn.hasChildren && !pn.isFloating && (
                      <button
                        type="button"
                        title={pn.node.collapsed ? `Expand ${pn.hiddenCount} hidden nodes` : 'Collapse branch'}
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
                        {pn.node.collapsed ? <span>+{pn.hiddenCount}</span> : <ChevronDown className="w-2.5 h-2.5" />}
                      </button>
                    )}
                  </div>

                  {/* Attached Image Preview */}
                  {pn.node.imageDataUrl && (
                    <img
                      src={pn.node.imageDataUrl}
                      alt={pn.node.text || 'Node image'}
                      loading="lazy"
                      decoding={isImageCachedSync(pn.node.imageDataUrl) ? 'sync' : 'async'}
                      onLoad={() => markImageCached(pn.node.imageDataUrl)}
                      className="mt-1 max-h-14 rounded-md object-contain mx-auto border border-black/10"
                    />
                  )}

                  {/* KaTeX Math Formula */}
                  {pn.node.mathFormula?.trim() && (
                    <KatexNodeFormula formula={pn.node.mathFormula} inverted={isRoot} />
                  )}

                  {/* Node Voice Memo Player */}
                  {pn.node.voiceNote && (
                    <NodeVoicePlayer voiceNote={pn.node.voiceNote} inverted={isRoot} />
                  )}

                  {/* Labels & Due Date Metadata (clean unboxed typography) */}
                  {((pn.node.labels && pn.node.labels.length > 0) || pn.node.dueDate) && (
                    <div
                      className={`mt-0.5 flex items-center justify-center gap-1.5 flex-wrap text-[9.5px] ${
                        isRoot ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {pn.node.labels?.map((lbl, li) => (
                        <span key={li} className="font-semibold">#{lbl}</span>
                      ))}
                      {pn.node.dueDate && (
                        <span className="tabular-nums">{pn.node.dueDate}</span>
                      )}
                    </div>
                  )}

                  {/* Optional Quiet Subtitle Note */}
                  {pn.node.note?.trim() && (
                    <div
                      className={`mt-0.5 text-[10px] leading-tight text-center truncate ${
                        isRoot ? 'text-white/80' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {pn.node.note}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Corner Mini-Map Radar */}
          {activeSheet.showMiniMap !== false && (
            <MindMapMiniMap
              layout={layout}
              pan={pan}
              zoom={zoom}
              viewportW={viewportDims.w}
              viewportH={viewportDims.h}
              selectedId={selectedId}
              onJumpTo={(worldX, worldY) => {
                setPan({
                  x: Math.round(viewportDims.w / 2 - worldX * zoom),
                  y: Math.round(viewportDims.h / 2 - worldY * zoom),
                });
              }}
            />
          )}

          {/* Unscaled Branch Style & Direction Picker Popover */}
          {!effectiveReadOnly &&
            branchAddMenu &&
            (() => {
              const vpW = viewportRef.current?.clientWidth || 360;
              const vpH = viewportRef.current?.clientHeight || 390;
              const menuW = Math.min(288, vpW - 16);
              const menuH = 258;
              const targetNode = findNodeAndParent(displayedRoot, branchAddMenu.nodeId)?.node ?? displayedRoot;
              const isTargetRoot = targetNode.id === displayedRoot.id;
              const sideLabel =
                branchAddMenu.side === 'down'
                  ? 'Below'
                  : branchAddMenu.side === 'up'
                    ? 'Above'
                    : branchAddMenu.side === 'left'
                      ? 'Left'
                      : 'Right';
              const rawLeft = branchAddMenu.anchorX - menuW / 2;
              const clampedLeft = Math.max(8, Math.min(vpW - menuW - 8, rawLeft));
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
                { flow: 'down', title: 'Org Down ↓', sub: 'Top-down branches', recommended: branchAddMenu.side === 'down' },
                { flow: 'right', title: 'Tree Right →', sub: 'Left-to-right tree', recommended: branchAddMenu.side === 'right' },
                { flow: 'left', title: 'Tree Left ←', sub: 'Right-to-left tree', recommended: branchAddMenu.side === 'left' },
                { flow: 'up', title: 'Org Up ↑', sub: 'Bottom-up branches', recommended: branchAddMenu.side === 'up' },
                { flow: 'balanced', title: 'Split Both ↔', sub: 'Left & right split' },
              ];

              return (
                <div
                  data-mm-add-menu="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  style={{ left: `${clampedLeft}px`, top: `${clampedTop}px`, width: `${menuW}px` }}
                  className="absolute z-40 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2.5 flex flex-col gap-2"
                >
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
                            starterTreeMode ? 'bg-emerald-600 text-white shadow-2xs' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          +Subtree
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBranchAddMenu(null)}
                        className="w-5 h-5 rounded-md text-slate-400 hover:text-slate-700 flex items-center justify-center"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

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
                        onClick={() => setBranchAddMenu((prev) => (prev ? { ...prev, side: d.id } : null))}
                        className={`h-6 rounded-lg text-[10.5px] font-semibold transition-colors ${
                          branchAddMenu.side === d.id
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {styleOptions.map((opt) => (
                      <button
                        key={opt.flow}
                        type="button"
                        onClick={() =>
                          addChildNode(branchAddMenu.nodeId, branchAddMenu.side, opt.flow, starterTreeMode)
                        }
                        className={`group/opt p-1.5 rounded-xl border text-left flex items-center gap-2 m3-spring ${
                          opt.recommended
                            ? 'border-emerald-500/60 bg-emerald-50/50 dark:bg-emerald-950/30'
                            : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-800/50 hover:border-emerald-400'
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

                  {!isTargetRoot && (
                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() =>
                          addSiblingNode(
                            branchAddMenu.nodeId,
                            branchAddMenu.side === 'up' || branchAddMenu.side === 'left' ? 'before' : 'after'
                          )
                        }
                        className="w-full h-6 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 text-[10.5px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Sibling on Same Level</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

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
        </div>
        </CanvasPreviewLock>
      )}
      {!isFullscreen && doc.inlineZen && (
        <button
          type="button"
          data-testid="exit-zen-btn"
          onClick={(e) => {
            e.stopPropagation();
            commitDoc({ ...doc, inlineZen: false }, false);
          }}
          aria-label="Show block card"
          title="Exit Zen view"
          className="absolute top-0 right-0 z-20 min-w-[44px] min-h-[44px] flex items-start justify-end p-1.5 bg-transparent opacity-25 hover:opacity-100 focus-visible:opacity-100 transition-opacity"
        >
          <span className="w-6 h-6 rounded-full bg-slate-900/70 dark:bg-slate-100/80 text-white dark:text-slate-900 flex items-center justify-center shadow-sm">
            <EyeOff className="w-3 h-3" />
          </span>
        </button>
      )}

      {/* Selected Relationship / Boundary / Summary Inline Editors */}
      {isFullscreen && !zenMode && !effectiveReadOnly && activeRel && (
        <div className="px-3 py-1.5 border-t border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 flex items-center gap-2 flex-wrap text-xs shrink-0">
          <span className="font-semibold text-amber-800 dark:text-amber-200">Relationship:</span>
          <input
            type="text"
            value={activeRel.label || ''}
            onChange={(e) =>
              updateActiveSheet(
                (sh) => ({
                  ...sh,
                  relationships: sh.relationships.map((r) =>
                    r.id === activeRel.id ? { ...r, label: e.target.value } : r
                  ),
                }),
                false
              )
            }
            placeholder="Arrow label…"
            className="h-6 px-2 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs outline-none"
          />
          <select
            value={activeRel.style || 'dashed'}
            onChange={(e) =>
              updateActiveSheet(
                (sh) => ({
                  ...sh,
                  relationships: sh.relationships.map((r) =>
                    r.id === activeRel.id
                      ? { ...r, style: e.target.value as 'dashed' | 'solid' | 'dotted' }
                      : r
                  ),
                }),
                true
              )
            }
            className="h-6 px-1.5 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="dashed">Dashed</option>
            <option value="solid">Solid</option>
            <option value="dotted">Dotted</option>
          </select>
          <button
            type="button"
            onClick={() => {
              updateActiveSheet(
                (sh) => ({
                  ...sh,
                  relationships: sh.relationships.filter((r) => r.id !== activeRel.id),
                }),
                true
              );
              setEditingRelId(null);
            }}
            className="h-6 px-2 rounded bg-rose-50 text-rose-600 font-medium inline-flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
            <span>Delete Arrow</span>
          </button>
          <button
            type="button"
            onClick={() => setEditingRelId(null)}
            className="ml-auto h-6 px-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          >
            Done
          </button>
        </div>
      )}

      {isFullscreen && !zenMode && !effectiveReadOnly && activeBoundary && (
        <div className="px-3 py-1.5 border-t border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 flex items-center gap-2 flex-wrap text-xs shrink-0">
          <span className="font-semibold text-sky-800 dark:text-sky-200">Boundary:</span>
          <input
            type="text"
            value={activeBoundary.label || ''}
            onChange={(e) =>
              updateActiveSheet(
                (sh) => ({
                  ...sh,
                  boundaries: sh.boundaries.map((b) =>
                    b.id === activeBoundary.id ? { ...b, label: e.target.value } : b
                  ),
                }),
                false
              )
            }
            placeholder="Boundary group title…"
            className="h-6 px-2 rounded border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 text-xs outline-none"
          />
          <select
            value={activeBoundary.variant || 'rounded'}
            onChange={(e) =>
              updateActiveSheet(
                (sh) => ({
                  ...sh,
                  boundaries: sh.boundaries.map((b) =>
                    b.id === activeBoundary.id
                      ? { ...b, variant: e.target.value as 'rounded' | 'cloud' }
                      : b
                  ),
                }),
                true
              )
            }
            className="h-6 px-1.5 rounded border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="rounded">Rounded Box</option>
            <option value="cloud">Cloud Box</option>
          </select>
          <button
            type="button"
            onClick={() => {
              updateActiveSheet(
                (sh) => ({
                  ...sh,
                  boundaries: sh.boundaries.filter((b) => b.id !== activeBoundary.id),
                }),
                true
              );
              setEditingBoundaryId(null);
            }}
            className="h-6 px-2 rounded bg-rose-50 text-rose-600 font-medium inline-flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
            <span>Remove Boundary</span>
          </button>
          <button
            type="button"
            onClick={() => setEditingBoundaryId(null)}
            className="ml-auto h-6 px-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          >
            Done
          </button>
        </div>
      )}

      {isFullscreen && !zenMode && !effectiveReadOnly && activeSummary && (
        <div className="px-3 py-1.5 border-t border-violet-200 dark:border-violet-800 bg-violet-50/70 dark:bg-violet-950/40 flex items-center gap-2 flex-wrap text-xs shrink-0">
          <span className="font-semibold text-violet-800 dark:text-violet-200">Summary Bracket:</span>
          <input
            type="text"
            value={activeSummary.text}
            onChange={(e) =>
              updateActiveSheet(
                (sh) => ({
                  ...sh,
                  summaries: sh.summaries.map((s) =>
                    s.id === activeSummary.id ? { ...s, text: e.target.value } : s
                  ),
                }),
                false
              )
            }
            placeholder="Summary label…"
            className="h-6 px-2 rounded border border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 text-xs outline-none"
          />
          <button
            type="button"
            onClick={() => {
              updateActiveSheet(
                (sh) => ({
                  ...sh,
                  summaries: sh.summaries.filter((s) => s.id !== activeSummary.id),
                }),
                true
              );
              setEditingSummaryId(null);
            }}
            className="h-6 px-2 rounded bg-rose-50 text-rose-600 font-medium inline-flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
            <span>Remove Summary</span>
          </button>
          <button
            type="button"
            onClick={() => setEditingSummaryId(null)}
            className="ml-auto h-6 px-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          >
            Done
          </button>
        </div>
      )}

      {/* Contextual Selected Node Inspector Strip (when fullscreen & unlocked) */}
      {isFullscreen && !zenMode && !effectiveReadOnly && (
        <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/75 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {!selectedFloating && (
              <div className="inline-flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={(e) => openBranchAddPicker(selectedNode.id, 'left', e.currentTarget)}
                  className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ArrowLeft className="w-3 h-3 text-purple-600" />
                  <span>+ Left</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => openBranchAddPicker(selectedNode.id, 'right', e.currentTarget)}
                  className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ArrowRight className="w-3 h-3 text-emerald-600" />
                  <span>+ Right</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => openBranchAddPicker(selectedNode.id, 'down', e.currentTarget)}
                  className="h-6 px-2 rounded-md border border-emerald-300 dark:border-emerald-700 bg-emerald-50/60 dark:bg-emerald-950/40 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ArrowDown className="w-3 h-3 text-emerald-600" />
                  <span>+ Below</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => openBranchAddPicker(selectedNode.id, 'up', e.currentTarget)}
                  className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ArrowUp className="w-3 h-3 text-amber-600" />
                  <span>+ Above</span>
                </button>
                {!selectedIsRoot && (
                  <button
                    type="button"
                    onClick={() => addSiblingNode(selectedNode.id, 'after')}
                    className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 text-[11px] font-medium text-sky-700 dark:text-sky-300 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3 text-sky-600" />
                    <span>Sibling</span>
                  </button>
                )}
              </div>
            )}

            {/* Xmind Element Actions: Relate, Boundary, Summary, Floating, Drill Focus */}
            <div className="inline-flex items-center gap-1 border-l border-slate-200 dark:border-slate-800 pl-1.5 flex-wrap">
              <button
                type="button"
                title="Draw curved relationship arrow from selected node to another node"
                onClick={() => setRelatingFromId(relatingFromId ? null : selectedNode.id)}
                className={`h-6 px-1.5 rounded text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap ${
                  relatingFromId
                    ? 'bg-amber-500 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Waypoints className="w-3 h-3" />
                <span>Relate</span>
              </button>

              {!selectedFloating && (
                <>
                  <button
                    type="button"
                    title="Wrap selected branch in a Boundary box"
                    onClick={() => toggleBoundaryOnNode(selectedNode.id)}
                    className={`h-6 px-1.5 rounded text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap ${
                      activeSheet.boundaries.some((b) => b.nodeId === selectedNode.id)
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Boxes className="w-3 h-3" />
                    <span>Boundary</span>
                  </button>

                  <button
                    type="button"
                    title="Add curly Summary bracket for selected node/children"
                    onClick={() => addSummaryForNode(selectedNode.id)}
                    className="h-6 px-1.5 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Layers className="w-3 h-3" />
                    <span>Summary</span>
                  </button>
                </>
              )}

              <button
                type="button"
                title="Add an independent Floating Topic anywhere on canvas"
                onClick={addFloatingTopic}
                className="h-6 px-1.5 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3 h-3 text-sky-600" />
                <span>Floating</span>
              </button>

              {!selectedIsRoot && !selectedFloating && (
                <button
                  type="button"
                  title="Drill down & focus solely on this branch"
                  onClick={() => {
                    setDrillRootId(selectedNode.id);
                    hasAutoFittedRef.current = false;
                  }}
                  className="h-6 px-1.5 rounded text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <FolderTree className="w-3 h-3" />
                  <span>Focus</span>
                </button>
              )}
            </div>

            {/* Per-Node Branch Flow & Side */}
            {!selectedFloating && (
              <div className="inline-flex items-center gap-1 border-l border-slate-200 dark:border-slate-800 pl-1.5">
                <select
                  aria-label="Selected branch children flow"
                  value={selectedNode.subtreeLayout || ''}
                  onChange={(e) => {
                    const val = e.target.value as MindMapSubtreeFlow | '';
                    if (val) setNodeSubtreeLayout(selectedNode.id, val);
                  }}
                  className="h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-medium text-slate-700 dark:text-slate-200 outline-none"
                >
                  <option value="" disabled>Flow…</option>
                  <option value="down">Flow: Org ↓</option>
                  <option value="right">Flow: Tree →</option>
                  <option value="left">Flow: Tree ←</option>
                  <option value="up">Flow: Org ↑</option>
                  <option value="balanced">Flow: Split ↔</option>
                </select>
                {!selectedIsRoot && (
                  <select
                    aria-label="Move branch side"
                    value={
                      selectedNode.side ||
                      (selectedPositioned?.side && selectedPositioned.side !== 'center'
                        ? selectedPositioned.side
                        : 'right')
                    }
                    onChange={(e) => setBranchSide(selectedNode.id, e.target.value as MindMapBranchSide)}
                    className="h-6 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-medium text-slate-700 dark:text-slate-200 outline-none"
                  >
                    <option value="left">← Left</option>
                    <option value="right">Right →</option>
                    <option value="down">↓ Below</option>
                    <option value="up">↑ Above</option>
                  </select>
                )}
              </div>
            )}

            {/* Reorder / Indent / Outdent */}
            {!selectedIsRoot && !selectedFloating && (
              <div className="inline-flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-800 pl-1.5">
                <button
                  type="button"
                  title="Move sibling earlier"
                  onClick={() => moveSibling(selectedNode.id, -1)}
                  className="w-6 h-6 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Move sibling later"
                  onClick={() => moveSibling(selectedNode.id, 1)}
                  className="w-6 h-6 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                {canIndent && (
                  <button
                    type="button"
                    title="Indent"
                    onClick={() => indentNode(selectedNode.id)}
                    className="w-6 h-6 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center"
                  >
                    <ArrowRightToLine className="w-3 h-3" />
                  </button>
                )}
                {canOutdent && (
                  <button
                    type="button"
                    title="Promote up"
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
                    title="Branch color"
                    onClick={() => setNodeColor(selectedNode.id, c)}
                    style={{ backgroundColor: c }}
                    className={`w-3.5 h-3.5 rounded-full transition-transform ${
                      active ? 'scale-125 ring-2 ring-offset-1 ring-slate-400' : 'hover:scale-110'
                    }`}
                  />
                );
              })}
              <CustomColorCodeButton
                size="xs"
                shape="circle"
                value={selectedNode.color || '#059669'}
                label="Custom branch color code"
                onChange={(hex) => setNodeColor(selectedNode.id, hex)}
              />
            </div>

            {/* Quick Task + Rich Node Properties Drawer Toggle */}
            <div className="inline-flex items-center gap-1 border-l border-slate-200 dark:border-slate-800 pl-1.5">
              <button
                type="button"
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
                onClick={() => setRichDrawerOpen((v) => !v)}
                className={`h-6 px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                  richDrawerOpen
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Properties</span>
              </button>
            </div>
          </div>

          {/* Right Side: Attach Floating / Duplicate / Delete */}
          {!selectedIsRoot && (
            <div className="flex items-center gap-1 shrink-0">
              {selectedFloating && (
                <button
                  type="button"
                  onClick={() => reparentNode(selectedFloating.id, fullRoot.id, 'right')}
                  className="h-6 px-2 rounded text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Attach to Map</span>
                </button>
              )}
              {!selectedFloating && (
                <button
                  type="button"
                  title="Duplicate subtree"
                  onClick={() => duplicateBranch(selectedNode.id)}
                  className="h-6 px-2 rounded text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  <span className="hidden sm:inline">Duplicate</span>
                </button>
              )}
              <button
                type="button"
                title="Delete selected node"
                onClick={() => deleteNodeById(selectedNode.id)}
                className="h-6 px-2 rounded text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Rich Node Properties Drawer (Note, Links, Tags/Stickers, Shapes, Image/Math/Voice, Callout) */}
      {isFullscreen && !zenMode && !effectiveReadOnly && richDrawerOpen && (
        <div className="px-3 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-col gap-2 shrink-0 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { id: 'note', label: 'Note & Callout', icon: StickyNote },
                  { id: 'link', label: 'Link & Due/Prio', icon: Link2 },
                  { id: 'style', label: 'Shape, Labels & Stickers', icon: Tag },
                  { id: 'media', label: 'Image, Math & Voice', icon: Sigma },
                ] as const
              ).map((tab) => {
                const TIcon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRichTab(tab.id)}
                    className={`h-6 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap ${
                      richTab === tab.id
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <TIcon className="w-3 h-3" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setRichDrawerOpen(false)}
              className="h-6 px-2 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              Close
            </button>
          </div>

          {richTab === 'note' && (
            <div className="grid sm:grid-cols-2 gap-2">
              <div className="flex items-center gap-2 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1">
                <StickyNote className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <input
                  type="text"
                  value={selectedNode.note || ''}
                  onChange={(e) =>
                    updateAnyNodeById(selectedNode.id, (n) => ({ ...n, note: e.target.value }), false)
                  }
                  placeholder={`Subtitle note for "${selectedNode.text || 'node'}"…`}
                  className="flex-1 bg-transparent outline-none text-xs text-slate-800 dark:text-slate-100"
                />
              </div>
              <div className="flex items-center gap-2 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1">
                <MessageSquarePlus className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <input
                  type="text"
                  value={selectedNode.callout?.text || ''}
                  onChange={(e) => {
                    const txt = e.target.value;
                    updateAnyNodeById(
                      selectedNode.id,
                      (n) => ({
                        ...n,
                        callout: txt.trim() ? { text: txt, color: '#f59e0b' } : undefined,
                      }),
                      false
                    );
                  }}
                  placeholder="Callout speech bubble above node…"
                  className="flex-1 bg-transparent outline-none text-xs text-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
          )}

          {richTab === 'link' && (
            <div className="grid sm:grid-cols-4 gap-2">
              <div className="flex items-center gap-1.5 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1">
                <Link2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <input
                  type="url"
                  value={selectedNode.linkUrl || ''}
                  onChange={(e) =>
                    updateAnyNodeById(
                      selectedNode.id,
                      (n) => ({ ...n, linkUrl: e.target.value || undefined }),
                      false
                    )
                  }
                  placeholder="https://external-url…"
                  className="flex-1 bg-transparent outline-none text-xs text-slate-800 dark:text-slate-100 min-w-0"
                />
              </div>

              <select
                aria-label="Link to JivanLekh note"
                value={selectedNode.linkNoteId || ''}
                onChange={(e) =>
                  updateAnyNodeById(
                    selectedNode.id,
                    (n) => ({ ...n, linkNoteId: e.target.value || undefined }),
                    true
                  )
                }
                className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="">Link JivanLekh Note…</option>
                {availableNotes.map((note) => (
                  <option key={note.id} value={note.id}>
                    {note.title || 'Untitled Note'}
                  </option>
                ))}
              </select>

              <select
                aria-label="Priority"
                value={selectedNode.priority || ''}
                onChange={(e) => {
                  const val = e.target.value ? (Number(e.target.value) as 1 | 2 | 3) : undefined;
                  updateAnyNodeById(selectedNode.id, (n) => ({ ...n, priority: val }), true);
                }}
                className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="">Priority: None</option>
                <option value="1">P1 · Urgent</option>
                <option value="2">P2 · High</option>
                <option value="3">P3 · Normal</option>
              </select>

              <DateInputDDMMYYYY
                compact
                ariaLabel="Due date (DD-MM-YYYY)"
                testId="mindmap-due-date-input"
                value={selectedNode.dueDate || ''}
                onChange={(isoDate) =>
                  updateAnyNodeById(
                    selectedNode.id,
                    (n) => ({ ...n, dueDate: isoDate || undefined }),
                    true
                  )
                }
                className="w-[126px]"
              />
            </div>
          )}

          {richTab === 'style' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  aria-label="Node shape"
                  value={selectedNode.shape || 'auto'}
                  onChange={(e) =>
                    updateAnyNodeById(
                      selectedNode.id,
                      (n) => ({ ...n, shape: e.target.value as MindMapNodeShape }),
                      true
                    )
                  }
                  className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                >
                  {NODE_SHAPE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      Shape: {opt.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Node icon"
                  value={selectedNode.icon || 'none'}
                  onChange={(e) => setNodeIcon(selectedNode.id, e.target.value as MindMapNodeIcon)}
                  className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                >
                  {NODE_ICON_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.id === 'none' ? 'Glyph: None' : opt.label}
                    </option>
                  ))}
                </select>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const clean = labelInput.trim().replace(/^#/, '');
                    if (!clean) return;
                    updateAnyNodeById(
                      selectedNode.id,
                      (n) => ({
                        ...n,
                        labels: Array.from(new Set([...(n.labels ?? []), clean])).slice(0, 6),
                      }),
                      true
                    );
                    setLabelInput('');
                  }}
                  className="flex items-center gap-1"
                >
                  <Hash className="w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder="Add tag label…"
                    className="h-7 w-28 px-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-transparent text-xs outline-none"
                  />
                  <button
                    type="submit"
                    className="h-7 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold"
                  >
                    Add
                  </button>
                </form>

                {selectedNode.labels?.map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    title="Click to remove label"
                    onClick={() =>
                      updateAnyNodeById(
                        selectedNode.id,
                        (n) => ({ ...n, labels: (n.labels ?? []).filter((l) => l !== lbl) }),
                        true
                      )
                    }
                    className="h-6 px-2 rounded bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <span>#{lbl}</span>
                    <X className="w-2.5 h-2.5" />
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[11px] text-slate-500 mr-1">Stickers:</span>
                {STICKER_MARKERS.map((st) => {
                  const active = selectedNode.markers?.includes(st.emoji);
                  return (
                    <button
                      key={st.emoji}
                      type="button"
                      title={st.label}
                      onClick={() =>
                        updateAnyNodeById(
                          selectedNode.id,
                          (n) => {
                            const cur = n.markers ?? [];
                            const next = cur.includes(st.emoji)
                              ? cur.filter((m) => m !== st.emoji)
                              : [...cur, st.emoji].slice(0, 5);
                            return { ...n, markers: next };
                          },
                          true
                        )
                      }
                      className={`w-6 h-6 rounded-md text-xs flex items-center justify-center transition-transform ${
                        active
                          ? 'bg-emerald-100 dark:bg-emerald-900/60 ring-1 ring-emerald-500 scale-110'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {st.emoji}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {richTab === 'media' && (
            <div className="grid sm:grid-cols-3 gap-2 items-center">
              <div className="flex items-center gap-1.5 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1">
                <Sigma className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <input
                  type="text"
                  value={selectedNode.mathFormula || ''}
                  onChange={(e) =>
                    updateAnyNodeById(
                      selectedNode.id,
                      (n) => ({ ...n, mathFormula: e.target.value }),
                      false
                    )
                  }
                  placeholder="LaTeX e.g. E = mc^2"
                  className="flex-1 bg-transparent outline-none text-xs font-mono min-w-0"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1 text-[11px] font-medium">
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{selectedNode.imageDataUrl ? 'Change Image' : 'Attach Image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          updateAnyNodeById(
                            selectedNode.id,
                            (n) => ({ ...n, imageDataUrl: reader.result as string }),
                            true
                          );
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                {selectedNode.imageDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateAnyNodeById(
                        selectedNode.id,
                        (n) => ({ ...n, imageDataUrl: undefined }),
                        true
                      )
                    }
                    className="h-7 px-2 rounded-lg text-rose-600 hover:bg-rose-50 text-[11px]"
                  >
                    Remove Img
                  </button>
                )}
              </div>

              <NodeVoiceRecorderControl
                value={selectedNode.voiceNote}
                onSave={(voice) =>
                  updateAnyNodeById(selectedNode.id, (n) => ({ ...n, voiceNote: voice }), true)
                }
                onClear={() =>
                  updateAnyNodeById(selectedNode.id, (n) => ({ ...n, voiceNote: undefined }), true)
                }
              />
            </div>
          )}
        </div>
      )}

      {/* Multi-Sheet Tabs Strip (Bottom — fullscreen non-zen only) */}
      {isFullscreen && !zenMode && (
      <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 flex items-center justify-between gap-2 overflow-x-auto shrink-0">
        <div className="flex items-center gap-1">
          {doc.sheets.map((sh) => {
            const isActive = sh.id === doc.activeSheetId;
            const isRenaming = renamingSheetId === sh.id;
            return (
              <div
                key={sh.id}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'bg-white dark:bg-slate-950 text-emerald-700 dark:text-emerald-300 border border-slate-200 dark:border-slate-700 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer'
                }`}
              >
                {isRenaming && !effectiveReadOnly ? (
                  <input
                    type="text"
                    autoFocus
                    value={sh.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      commitDoc(
                        {
                          ...doc,
                          sheets: doc.sheets.map((s) =>
                            s.id === sh.id ? { ...s, name: val } : s
                          ),
                        },
                        false
                      );
                    }}
                    onBlur={() => setRenamingSheetId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Escape') setRenamingSheetId(null);
                    }}
                    className="w-20 bg-transparent outline-none text-[11px]"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => switchSheet(sh.id)}
                    onDoubleClick={() => !effectiveReadOnly && setRenamingSheetId(sh.id)}
                    className="whitespace-nowrap"
                  >
                    {sh.name}
                  </button>
                )}
                {!effectiveReadOnly && doc.sheets.length > 1 && isActive && (
                  <button
                    type="button"
                    title="Delete sheet"
                    onClick={() => deleteSheet(sh.id)}
                    className="text-slate-400 hover:text-rose-500 ml-0.5"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            );
          })}
          {!effectiveReadOnly && (
            <button
              type="button"
              onClick={addNewSheet}
              title="Add new mind map sheet"
              className="h-6 px-2 rounded-md text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center gap-0.5 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>Sheet</span>
            </button>
          )}
        </div>

        <span className="text-[10px] text-slate-400 hidden md:inline whitespace-nowrap">
          Double-click sheet to rename · Ctrl+Wheel to zoom
        </span>
      </div>
      )}

      {/* Pitch Presentation Overlay */}
      {pitchModeOpen && (
        <MindMapPitchOverlay
          root={displayedRoot}
          startNodeId={selectedNode.id}
          onClose={() => setPitchModeOpen(false)}
        />
      )}
    </div>
  );

  if (isFullscreen) {
    const fullscreenOverlay = (
      <>
        <div
          data-no-drawer-swipe="true"
          className="fixed inset-0 z-[115] bg-slate-950/55"
          onClick={() => setIsFullscreen(false)}
        />
        {canvasShell}
      </>
    );

    return (
      <>
        {typeof document !== 'undefined'
          ? createPortal(fullscreenOverlay, document.body)
          : fullscreenOverlay}
        <div className="my-1.5 h-24 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/40 flex items-center justify-center text-xs text-slate-500">
          Mind Map open in fullscreen view…
        </div>
      </>
    );
  }

  return canvasShell;
});
