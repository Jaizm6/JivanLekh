export type MindMapLayoutMode =
  | 'balanced'
  | 'right'
  | 'down'
  | 'outline'
  | 'timeline'
  | 'fishbone'
  | 'matrix'
  | 'brace';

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

export type MindMapNodeShape =
  | 'auto'
  | 'rounded'
  | 'pill'
  | 'cloud'
  | 'diamond'
  | 'hexagon'
  | 'underline';

export type MindMapEdgeStyle =
  | 'curved'
  | 'straight'
  | 'elbow'
  | 'tapered'
  | 'sketch';

export type MindMapThemePreset =
  | 'default'
  | 'rainbow'
  | 'pastel'
  | 'dark-neon'
  | 'paper';

export interface MindMapCallout {
  text: string;
  color?: string;
}

export interface MindMapVoiceNote {
  audioDataUrl: string;
  durationSec: number;
}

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
  shape?: MindMapNodeShape;
  priority?: 1 | 2 | 3;
  dueDate?: string;
  labels?: string[];
  markers?: string[];
  callout?: MindMapCallout;
  linkUrl?: string;
  linkNoteId?: string;
  imageDataUrl?: string;
  mathFormula?: string;
  voiceNote?: MindMapVoiceNote;
  floatingX?: number;
  floatingY?: number;
  children: MindMapNode[];
}

export interface MindMapRelationship {
  id: string;
  fromId: string;
  toId: string;
  label?: string;
  color?: string;
  style?: 'dashed' | 'solid' | 'dotted';
}

export interface MindMapBoundary {
  id: string;
  nodeId: string;
  label?: string;
  color?: string;
  variant?: 'rounded' | 'cloud';
}

export interface MindMapSummary {
  id: string;
  parentId: string;
  startIdx: number;
  endIdx: number;
  text: string;
  color?: string;
}

export interface MindMapSheet {
  id: string;
  name: string;
  root: MindMapNode;
  themePreset?: MindMapThemePreset;
  edgeStyle?: MindMapEdgeStyle;
  autoNumbering?: boolean;
  showMiniMap?: boolean;
  relationships: MindMapRelationship[];
  boundaries: MindMapBoundary[];
  summaries: MindMapSummary[];
  floatingTopics: MindMapNode[];
}

export interface MindMapDocument {
  version: 2;
  activeSheetId: string;
  title?: string;
  inlineZen?: boolean;
  sheets: MindMapSheet[];
}

export const NODE_COLORS = [
  '#059669', // emerald
  '#2563eb', // blue
  '#d97706', // amber
  '#9333ea', // purple
  '#e11d48', // rose
  '#0d9488', // teal
  '#475569', // slate
] as const;

export const THEME_PRESETS: {
  id: MindMapThemePreset;
  label: string;
  sub: string;
  rootBg: string;
  palette: string[];
  canvasBgLight: string;
  canvasBgDark: string;
}[] = [
  {
    id: 'default',
    label: 'Jivan Classic',
    sub: 'Clean emerald & crisp ink',
    rootBg: '#059669',
    palette: ['#059669', '#2563eb', '#d97706', '#9333ea', '#e11d48', '#0d9488'],
    canvasBgLight: '#ffffff',
    canvasBgDark: '#020617',
  },
  {
    id: 'rainbow',
    label: 'Rainbow Spectrum',
    sub: 'Vivid high-contrast branches',
    rootBg: '#0f172a',
    palette: ['#ef4444', '#f97316', '#eab308', '#10b981', '#06b6d4', '#6366f1', '#ec4899'],
    canvasBgLight: '#fcfcfd',
    canvasBgDark: '#090d16',
  },
  {
    id: 'pastel',
    label: 'Warm Pastel',
    sub: 'Soft study-friendly tones',
    rootBg: '#ea580c',
    palette: ['#fb923c', '#38bdf8', '#34d399', '#a78bfa', '#f472b6', '#facc15'],
    canvasBgLight: '#fffaf5',
    canvasBgDark: '#111827',
  },
  {
    id: 'dark-neon',
    label: 'Cyber Electric',
    sub: 'High-clarity technical glow',
    rootBg: '#0284c7',
    palette: ['#06b6d4', '#10b981', '#8b5cf6', '#f43f5e', '#f59e0b', '#3b82f6'],
    canvasBgLight: '#f8fafc',
    canvasBgDark: '#030712',
  },
  {
    id: 'paper',
    label: 'Minimal Paper',
    sub: 'Focused monochrome & slate',
    rootBg: '#1e293b',
    palette: ['#334155', '#475569', '#64748b', '#0f172a', '#1e293b', '#3f3f46'],
    canvasBgLight: '#fafaf9',
    canvasBgDark: '#0c0a09',
  },
];

export const STICKER_MARKERS: { emoji: string; label: string; category: string }[] = [
  { emoji: '🎯', label: 'Goal', category: 'Focus' },
  { emoji: '🚀', label: 'Launch', category: 'Focus' },
  { emoji: '💡', label: 'Insight', category: 'Focus' },
  { emoji: '🔥', label: 'Hot', category: 'Status' },
  { emoji: '✅', label: 'Approved', category: 'Status' },
  { emoji: '⏳', label: 'Waiting', category: 'Status' },
  { emoji: '⚠️', label: 'Risk', category: 'Status' },
  { emoji: '🔒', label: 'Security', category: 'Tech' },
  { emoji: '🛡️', label: 'Firewall', category: 'Tech' },
  { emoji: '🌐', label: 'Network', category: 'Tech' },
  { emoji: '📅', label: 'Schedule', category: 'Plan' },
  { emoji: '💰', label: 'Budget', category: 'Plan' },
  { emoji: '⭐', label: 'Important', category: 'Plan' },
  { emoji: '❤️', label: 'Favorite', category: 'Plan' },
];

export const NODE_ICON_OPTIONS: { id: MindMapNodeIcon; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'idea', label: 'Idea' },
  { id: 'star', label: 'Star' },
  { id: 'flag', label: 'Priority' },
  { id: 'question', label: 'Question' },
  { id: 'alert', label: 'Warning' },
  { id: 'check', label: 'Done' },
];

export const NODE_SHAPE_OPTIONS: { id: MindMapNodeShape; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'rounded', label: 'Rounded Box' },
  { id: 'pill', label: 'Pill Capsule' },
  { id: 'cloud', label: 'Cloud' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'hexagon', label: 'Hexagon' },
  { id: 'underline', label: 'Underline' },
];

export const VALID_LAYOUT_MODES = new Set<MindMapLayoutMode>([
  'balanced',
  'right',
  'down',
  'outline',
  'timeline',
  'fishbone',
  'matrix',
  'brace',
]);

export function makeMindMapId(prefix = 'mm'): string {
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

export function createDefaultSheet(name = 'Sheet 1', root?: MindMapNode): MindMapSheet {
  return {
    id: makeMindMapId('sh'),
    name,
    root: root ?? createDefaultMindMapRoot(),
    themePreset: 'default',
    edgeStyle: 'curved',
    autoNumbering: false,
    showMiniMap: true,
    relationships: [],
    boundaries: [],
    summaries: [],
    floatingTopics: [],
  };
}

export function sanitizeNode(raw: unknown): MindMapNode | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.text !== 'string') return null;
  const childrenRaw = Array.isArray(obj.children) ? obj.children : [];
  const children: MindMapNode[] = [];
  for (const ch of childrenRaw) {
    const clean = sanitizeNode(ch);
    if (clean) children.push(clean);
  }
  const layoutVal =
    typeof obj.layout === 'string' && VALID_LAYOUT_MODES.has(obj.layout as MindMapLayoutMode)
      ? (obj.layout as MindMapLayoutMode)
      : undefined;

  const shapeVal: MindMapNodeShape | undefined =
    obj.shape === 'auto' ||
    obj.shape === 'rounded' ||
    obj.shape === 'pill' ||
    obj.shape === 'cloud' ||
    obj.shape === 'diamond' ||
    obj.shape === 'hexagon' ||
    obj.shape === 'underline'
      ? obj.shape
      : undefined;

  const calloutRaw = obj.callout as Record<string, unknown> | undefined;
  const callout: MindMapCallout | undefined =
    calloutRaw && typeof calloutRaw === 'object' && typeof calloutRaw.text === 'string'
      ? {
          text: calloutRaw.text,
          color: typeof calloutRaw.color === 'string' ? calloutRaw.color : undefined,
        }
      : undefined;

  const voiceRaw = obj.voiceNote as Record<string, unknown> | undefined;
  const voiceNote: MindMapVoiceNote | undefined =
    voiceRaw &&
    typeof voiceRaw === 'object' &&
    typeof voiceRaw.audioDataUrl === 'string' &&
    voiceRaw.audioDataUrl.startsWith('data:audio/')
      ? {
          audioDataUrl: voiceRaw.audioDataUrl,
          durationSec:
            typeof voiceRaw.durationSec === 'number' && Number.isFinite(voiceRaw.durationSec)
              ? voiceRaw.durationSec
              : 0,
        }
      : undefined;

  const priorityVal =
    obj.priority === 1 || obj.priority === 2 || obj.priority === 3
      ? obj.priority
      : undefined;

  const labels = Array.isArray(obj.labels)
    ? obj.labels.filter((l): l is string => typeof l === 'string' && l.trim().length > 0).slice(0, 8)
    : undefined;

  const markers = Array.isArray(obj.markers)
    ? obj.markers.filter((m): m is string => typeof m === 'string' && m.trim().length > 0).slice(0, 6)
    : undefined;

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
    icon: typeof obj.icon === 'string' ? (obj.icon as MindMapNodeIcon) : undefined,
    isTask: Boolean(obj.isTask),
    done: Boolean(obj.done),
    layout: layoutVal,
    shape: shapeVal,
    priority: priorityVal,
    dueDate: typeof obj.dueDate === 'string' ? obj.dueDate : undefined,
    ...(labels && labels.length > 0 ? { labels } : {}),
    ...(markers && markers.length > 0 ? { markers } : {}),
    ...(callout ? { callout } : {}),
    linkUrl: typeof obj.linkUrl === 'string' ? obj.linkUrl : undefined,
    linkNoteId: typeof obj.linkNoteId === 'string' ? obj.linkNoteId : undefined,
    imageDataUrl:
      typeof obj.imageDataUrl === 'string' && obj.imageDataUrl.startsWith('data:image/')
        ? obj.imageDataUrl
        : undefined,
    mathFormula: typeof obj.mathFormula === 'string' ? obj.mathFormula : undefined,
    ...(voiceNote ? { voiceNote } : {}),
    floatingX:
      typeof obj.floatingX === 'number' && Number.isFinite(obj.floatingX)
        ? obj.floatingX
        : undefined,
    floatingY:
      typeof obj.floatingY === 'number' && Number.isFinite(obj.floatingY)
        ? obj.floatingY
        : undefined,
    children,
  };
  return node;
}

function sanitizeSheet(raw: unknown, fallbackIndex = 0): MindMapSheet | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const root = sanitizeNode(obj.root);
  if (!root) return null;

  const relationships: MindMapRelationship[] = Array.isArray(obj.relationships)
    ? obj.relationships
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .filter((r) => typeof r.id === 'string' && typeof r.fromId === 'string' && typeof r.toId === 'string')
        .map((r) => ({
          id: r.id as string,
          fromId: r.fromId as string,
          toId: r.toId as string,
          label: typeof r.label === 'string' ? r.label : '',
          color: typeof r.color === 'string' ? r.color : '#f59e0b',
          style:
            r.style === 'solid' || r.style === 'dotted' || r.style === 'dashed'
              ? r.style
              : 'dashed',
        }))
    : [];

  const boundaries: MindMapBoundary[] = Array.isArray(obj.boundaries)
    ? obj.boundaries
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
        .filter((b) => typeof b.id === 'string' && typeof b.nodeId === 'string')
        .map((b) => ({
          id: b.id as string,
          nodeId: b.nodeId as string,
          label: typeof b.label === 'string' ? b.label : '',
          color: typeof b.color === 'string' ? b.color : '#0284c7',
          variant: b.variant === 'cloud' ? 'cloud' : 'rounded',
        }))
    : [];

  const summaries: MindMapSummary[] = Array.isArray(obj.summaries)
    ? obj.summaries
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .filter(
          (s) =>
            typeof s.id === 'string' &&
            typeof s.parentId === 'string' &&
            typeof s.startIdx === 'number' &&
            typeof s.endIdx === 'number'
        )
        .map((s) => ({
          id: s.id as string,
          parentId: s.parentId as string,
          startIdx: Math.max(0, Math.floor(s.startIdx as number)),
          endIdx: Math.max(0, Math.floor(s.endIdx as number)),
          text: typeof s.text === 'string' ? s.text : 'Summary',
          color: typeof s.color === 'string' ? s.color : '#7c3aed',
        }))
    : [];

  const floatingTopics: MindMapNode[] = Array.isArray(obj.floatingTopics)
    ? obj.floatingTopics
        .map((ft) => sanitizeNode(ft))
        .filter((ft): ft is MindMapNode => Boolean(ft))
    : [];

  return {
    id: typeof obj.id === 'string' ? obj.id : makeMindMapId('sh'),
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : `Sheet ${fallbackIndex + 1}`,
    root,
    themePreset:
      obj.themePreset === 'rainbow' ||
      obj.themePreset === 'pastel' ||
      obj.themePreset === 'dark-neon' ||
      obj.themePreset === 'paper' ||
      obj.themePreset === 'default'
        ? obj.themePreset
        : 'default',
    edgeStyle:
      obj.edgeStyle === 'straight' ||
      obj.edgeStyle === 'elbow' ||
      obj.edgeStyle === 'tapered' ||
      obj.edgeStyle === 'sketch' ||
      obj.edgeStyle === 'curved'
        ? obj.edgeStyle
        : 'curved',
    autoNumbering: Boolean(obj.autoNumbering),
    showMiniMap: obj.showMiniMap !== false,
    relationships,
    boundaries,
    summaries,
    floatingTopics,
  };
}

export function parseMindMapDocument(raw: string): MindMapDocument {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    const defSheet = createDefaultSheet('Sheet 1');
    return { version: 2, activeSheetId: defSheet.id, sheets: [defSheet] };
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.sheets)) {
      const sheets = parsed.sheets
        .map((s, idx) => sanitizeSheet(s, idx))
        .filter((s): s is MindMapSheet => Boolean(s));
      if (sheets.length > 0) {
        const activeId =
          typeof parsed.activeSheetId === 'string' &&
          sheets.some((s) => s.id === parsed.activeSheetId)
            ? parsed.activeSheetId
            : sheets[0].id;
        return {
          version: 2,
          activeSheetId: activeId,
          ...(typeof parsed.title === 'string' && parsed.title.trim()
            ? { title: parsed.title }
            : {}),
          ...(parsed.inlineZen === true ? { inlineZen: true } : {}),
          sheets,
        };
      }
    }
    // Backward-compatible legacy single-root payload
    const legacyRoot = sanitizeNode(parsed);
    if (legacyRoot) {
      const sheet: MindMapSheet = {
        id: 'sheet_1',
        name: 'Sheet 1',
        root: legacyRoot,
        themePreset: 'default',
        edgeStyle: 'curved',
        autoNumbering: false,
        showMiniMap: true,
        relationships: [],
        boundaries: [],
        summaries: [],
        floatingTopics: [],
      };
      return {
        version: 2,
        activeSheetId: sheet.id,
        sheets: [sheet],
      };
    }
  } catch {
    // fallback
  }
  const fallbackSheet = createDefaultSheet('Sheet 1');
  return {
    version: 2,
    activeSheetId: fallbackSheet.id,
    sheets: [fallbackSheet],
  };
}

export function parseMindMapPayload(raw: string): MindMapNode {
  const doc = parseMindMapDocument(raw);
  return doc.sheets.find((s) => s.id === doc.activeSheetId)?.root ?? doc.sheets[0].root;
}

export function serializeMindMapDocument(doc: MindMapDocument): string {
  // Keep compact JSON when possible; serialize v2 multi-sheet doc when using v2 features or always cleanly
  return JSON.stringify(doc);
}
