import React from 'react';
import type { SketchStroke } from './SketchpadBlock';
import { createDefaultNetworkPayload } from './network/templates';
import {
  createDefaultExcaliScene,
  type UnifiedStudioStarter,
} from './excaliself/types';

export { createDefaultNetworkPayload };

export function InlineMathIcon({
  className = 'w-3.5 h-3.5',
}: {
  className?: string;
}) {
  return React.createElement(
    'svg',
    {
      viewBox: '0 0 18 18',
      fill: 'none',
      'aria-hidden': 'true',
      className,
    },
    React.createElement('path', {
      d: 'M2.25 10.25L4.1 14L6.7 4.25H15.5',
      stroke: 'currentColor',
      strokeWidth: '1.7',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    }),
    React.createElement('path', {
      d: 'M9.6 8.3L13.7 13.7M13.7 8.3L9.6 13.7',
      stroke: 'currentColor',
      strokeWidth: '1.65',
      strokeLinecap: 'round',
    })
  );
}

export type BlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'toggle_h1'
  | 'toggle_h2'
  | 'toggle_h3'
  | 'todo'
  | 'expense'
  | 'bullet'
  | 'numbered'
  | 'toggle'
  | 'callout'
  | 'quote'
  | 'code'
  | 'math'
  | 'sketch'
  | 'voice'
  | 'video'
  | 'columns'
  | 'divider'
  | 'table'
  | 'mindmap'
  | 'chart'
  | 'toc'
  | 'bookmark'
  | 'embed'
  | 'mermaid'
  | 'pdf'
  | 'include'
  | 'tabs'
  | 'canvas'
  | 'network';

export type NumberedListStyle =
  | 'decimal'
  | 'upper-alpha'
  | 'lower-alpha'
  | 'upper-roman'
  | 'lower-roman'
  | 'lower-greek';

export type BulletListStyle =
  | 'disc'
  | 'circle'
  | 'square'
  | 'diamond'
  | 'arrow'
  | 'dash';

export type ListStyleOption = NumberedListStyle | BulletListStyle;

export const NUMBERED_LIST_STYLES: {
  id: NumberedListStyle;
  label: string;
  samples: [string, string, string];
}[] = [
  { id: 'decimal', label: 'Numbers (1, 2, 3)', samples: ['1.', '2.', '3.'] },
  { id: 'upper-alpha', label: 'Uppercase Letters (A, B, C)', samples: ['A.', 'B.', 'C.'] },
  { id: 'lower-alpha', label: 'Lowercase Letters (a, b, c)', samples: ['a.', 'b.', 'c.'] },
  { id: 'upper-roman', label: 'Uppercase Roman (I, II, III)', samples: ['I.', 'II.', 'III.'] },
  { id: 'lower-roman', label: 'Lowercase Roman (i, ii, iii)', samples: ['i.', 'ii.', 'iii.'] },
  { id: 'lower-greek', label: 'Lowercase Greek (α, β, γ)', samples: ['α.', 'β.', 'γ.'] },
];

export const BULLET_LIST_STYLES: {
  id: BulletListStyle;
  label: string;
  symbol: string;
}[] = [
  { id: 'disc', label: 'Solid Disc', symbol: '•' },
  { id: 'circle', label: 'Hollow Circle', symbol: '◦' },
  { id: 'square', label: 'Solid Square', symbol: '▪' },
  { id: 'diamond', label: 'Diamond Pointer', symbol: '◆' },
  { id: 'arrow', label: 'Triangle Arrow', symbol: '▸' },
  { id: 'dash', label: 'En Dash', symbol: '–' },
];

export const HEADING_LEVEL_COLORS: Record<number, string> = {
  1: '#dc2626',
  2: '#ea580c',
  3: '#d97706',
  4: '#059669',
  5: '#2563eb',
  6: '#7c3aed',
};

export function CodeBlockIcon({
  className = 'w-3.5 h-3.5',
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return React.createElement(
    'svg',
    {
      viewBox: '0 0 24 24',
      fill: 'none',
      'aria-hidden': 'true',
      className,
      style,
    },
    React.createElement('path', {
      d: 'M5.6 2.8L1.8 6.6L5.6 10.4M10.2 2.8L14.0 6.6L10.2 10.4',
      stroke: 'currentColor',
      strokeWidth: '2.35',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    }),
    React.createElement('path', {
      d: 'M15.6 3.2H19.2A2.6 2.6 0 0 1 21.8 5.8V19.2A2.6 2.6 0 0 1 19.2 21.8H5.8A2.6 2.6 0 0 1 3.2 19.2V13.5',
      stroke: 'currentColor',
      strokeWidth: '2.35',
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    })
  );
}

export function normalizeCodeLanguage(raw?: string): string {
  const token = (raw || '').trim().toLowerCase();
  if (!token) return 'auto';
  const map: Record<string, string> = {
    auto: 'auto',
    text: 'plaintext',
    txt: 'plaintext',
    plain: 'plaintext',
    plaintext: 'plaintext',
    js: 'javascript',
    jsx: 'javascript',
    mjs: 'javascript',
    javascript: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    typescript: 'typescript',
    py: 'python',
    python: 'python',
    htm: 'html',
    html: 'html',
    css: 'css',
    scss: 'css',
    sass: 'css',
    less: 'css',
    json: 'json',
    jsonc: 'json',
    sh: 'bash',
    shell: 'bash',
    zsh: 'bash',
    terminal: 'bash',
    bash: 'bash',
    sql: 'sql',
    postgres: 'sql',
    mysql: 'sql',
    sqlite: 'sql',
    java: 'java',
    c: 'c',
    cpp: 'cpp',
    cc: 'cpp',
    cxx: 'cpp',
    h: 'cpp',
    hpp: 'cpp',
    cs: 'csharp',
    dotnet: 'csharp',
    csharp: 'csharp',
    go: 'go',
    golang: 'go',
    rust: 'rust',
    rs: 'rust',
    php: 'php',
    ruby: 'ruby',
    rb: 'ruby',
    swift: 'swift',
    kotlin: 'kotlin',
    kt: 'kotlin',
    dart: 'dart',
    yaml: 'yaml',
    yml: 'yaml',
    markdown: 'markdown',
    md: 'markdown',
    xml: 'xml',
    svg: 'xml',
    diff: 'diff',
    patch: 'diff',
  };
  return map[token] ?? 'auto';
}

const CODE_DETECT_SAMPLE_CHARS = 16 * 1024;

export function detectCodeLanguage(code: string): string {
  const trimmed = (code || '').trim();
  if (!trimmed) return 'plaintext';
  const sample =
    trimmed.length > CODE_DETECT_SAMPLE_CHARS
      ? trimmed.slice(0, CODE_DETECT_SAMPLE_CHARS)
      : trimmed;
  const tail =
    trimmed.length > 512 ? trimmed.slice(trimmed.length - 512) : trimmed;
  const firstCh = trimmed[0];
  const lastCh = trimmed[trimmed.length - 1];
  if (
    ((firstCh === '{' && lastCh === '}') || (firstCh === '[' && lastCh === ']')) &&
    /"[^"]+"\s*:/.test(sample)
  ) {
    return 'json';
  }
  if (/^\s*<!doctype\s+html|<html\b|<div\b|<span\b|<section\b/i.test(sample)) {
    return 'html';
  }
  if (
    /^\s*<\?xml\b|<svg\b/i.test(sample) ||
    (/^\s*<[A-Za-z][\w:-]*(?:\s[^>]*)?>/.test(sample) &&
      /<\/[A-Za-z][\w:-]*>\s*$/.test(tail))
  ) {
    return 'xml';
  }
  if (
    /\b(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|CREATE\s+TABLE|DELETE\s+FROM)\b/i.test(
      sample
    )
  ) {
    return 'sql';
  }
  if (
    /^#!\/bin\/(ba)?sh|\b(sudo|apt-get|npm|yarn|pnpm|docker|kubectl|git|curl|grep|chmod|echo)\s+/.test(
      sample
    )
  ) {
    return 'bash';
  }
  if (
    /\b(def\s+\w+\s*\(|import\s+\w+\s+as\s+|from\s+\w+\s+import\b|elif\b|print\s*\()/.test(
      sample
    )
  ) {
    return 'python';
  }
  if (
    /\b(interface\s+\w+|type\s+\w+\s*=|:\s*(string|number|boolean|void|unknown)\b|<[A-Z]\w*>)/.test(
      sample
    )
  ) {
    return 'typescript';
  }
  if (
    /\b(const|let|var|function|async|await|export\s+default|console\.log|=>)\b/.test(
      sample
    )
  ) {
    return 'javascript';
  }
  if (/\b(fn\s+\w+|let\s+mut\b|impl\s+\w+|pub\s+fn\b|println!\s*\()/.test(sample)) {
    return 'rust';
  }
  if (/\b(package\s+main|func\s+\w+|fmt\.Print|go\s+func)\b/.test(sample)) {
    return 'go';
  }
  if (/#include\s*<|std::|printf\s*\(/.test(sample)) {
    return 'cpp';
  }
  if (/\b(public\s+class|System\.out\.println|private\s+final)\b/.test(sample)) {
    return 'java';
  }
  if (/[.#]?[\w-]+\s*\{[^}]*:[^;]+;/.test(sample)) {
    return 'css';
  }
  if (/^[\w-]+:\s+\S+/m.test(sample) && !/[{};]/.test(sample)) {
    return 'yaml';
  }
  return 'plaintext';
}

export function createDefaultChartPayload() {
  return {
    title: 'Quarterly Performance Breakdown',
    kind: 'bar' as const,
    variant: 'vertical' as const,
    unit: '',
    series1Label: 'Actual',
    series2Label: 'Target',
    showDualSeries: false,
    showValues: true,
    showLegend: true,
    data: [
      { id: 'c1', label: 'Product', value: 42, value2: 38, color: '#059669' },
      { id: 'c2', label: 'Research', value: 28, value2: 25, color: '#0284c7' },
      { id: 'c3', label: 'Growth', value: 18, value2: 22, color: '#f27f29' },
      { id: 'c4', label: 'Operations', value: 12, value2: 15, color: '#7c3aed' },
    ],
  };
}

export function createDefaultMindMapRoot() {
  return {
    id: 'root',
    text: 'Central Idea',
    color: '#059669',
    layout: 'balanced' as const,
    children: [
      {
        id: 'branch_1',
        text: 'Core Concept',
        color: '#2563eb',
        side: 'right' as const,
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
        side: 'right' as const,
        children: [],
      },
      {
        id: 'branch_3',
        text: 'Questions & Risks',
        color: '#9333ea',
        side: 'left' as const,
        children: [
          {
            id: 'sub_2',
            text: 'Open question',
            color: '#9333ea',
            icon: 'question' as const,
            children: [],
          },
        ],
      },
    ],
  };
}

const VALID_SKETCH_TOOLS = new Set([
  'pen',
  'calligraphy',
  'airbrush',
  'charcoal',
  'watercolor',
  'oil_paint',
  'pixel_brush',
  'smudge_blend',
  'ink_splatter',
  'highlighter',
  'stipple',
  'tape',
  'line',
  'curve',
  'arrow',
  'double_arrow',
  'rect',
  'rounded_rect',
  'ellipse',
  'triangle',
  'right_triangle',
  'diamond',
  'hexagon',
  'star',
  'callout_bubble',
  'text',
]);

export function sanitizeSketchStrokes(raw: unknown): SketchStroke[] {
  if (!Array.isArray(raw)) return [];
  const safe: SketchStroke[] = [];
  for (const item of raw) {
    if (safe.length >= 600) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawBgImage =
      typeof rec.bgImage === 'string' && rec.bgImage.trim()
        ? rec.bgImage.trim()
        : undefined;
    const rawBgOpacity = Number(rec.bgOpacity);
    const bgOpacity = Number.isFinite(rawBgOpacity)
      ? Math.max(0.15, Math.min(1, rawBgOpacity))
      : undefined;
    const rawCanvasBgColor =
      typeof rec.canvasBgColor === 'string' && rec.canvasBgColor.trim()
        ? rec.canvasBgColor.trim()
        : undefined;
    const isBgCarrier = Boolean(rec.isBgCarrier);
    const cleanPoints: { x: number; y: number }[] = [];
    if (Array.isArray(rec.points)) {
      for (const pt of rec.points) {
        if (cleanPoints.length >= 800) break;
        let x = Number.NaN;
        let y = Number.NaN;
        if (Array.isArray(pt) && pt.length >= 2) {
          x = Number(pt[0]);
          y = Number(pt[1]);
        } else if (pt && typeof pt === 'object') {
          const pObj = pt as Record<string, unknown>;
          x = Number(pObj.x);
          y = Number(pObj.y);
        }
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        cleanPoints.push({
          x: Math.round(Math.max(-2500, Math.min(4500, x))),
          y: Math.round(Math.max(-2500, Math.min(4500, y))),
        });
      }
    }
    const tool =
      typeof rec.tool === 'string' && VALID_SKETCH_TOOLS.has(rec.tool)
        ? (rec.tool as SketchStroke['tool'])
        : 'pen';
    const text = typeof rec.text === 'string' ? rec.text.slice(0, 500) : undefined;
    if (
      cleanPoints.length === 0 &&
      !rawBgImage &&
      !rawCanvasBgColor &&
      !(tool === 'text' && text)
    ) {
      continue;
    }
    const widthNum = Number(rec.width);
    const rawOpacity = Number(rec.opacity);
    const opacity = Number.isFinite(rawOpacity)
      ? Math.max(0.05, Math.min(1, rawOpacity))
      : undefined;
    const rawLayer = Number(rec.layerId);
    const layerId = Number.isFinite(rawLayer)
      ? Math.max(1, Math.min(8, Math.round(rawLayer)))
      : undefined;
    const fillColor =
      typeof rec.fillColor === 'string' && rec.fillColor.trim()
        ? rec.fillColor.trim()
        : undefined;
    const blendMode =
      rec.blendMode === 'multiply' ||
      rec.blendMode === 'screen' ||
      rec.blendMode === 'overlay'
        ? rec.blendMode
        : undefined;
    const stroke: SketchStroke = {
      color: typeof rec.color === 'string' ? rec.color : '#1f2937',
      width: Number.isFinite(widthNum) ? Math.max(1, Math.min(64, widthNum)) : 3,
      points: cleanPoints,
      tool,
      ...(rec.dash === 'dashed' || rec.dash === 'dotted' ? { dash: rec.dash } : {}),
      ...(rec.filled ? { filled: true } : {}),
      ...(rec.solidFill ? { solidFill: true } : {}),
      ...(fillColor ? { fillColor } : {}),
      ...(opacity !== undefined ? { opacity } : {}),
      ...(layerId !== undefined ? { layerId } : {}),
      ...(blendMode ? { blendMode } : {}),
      ...(text ? { text } : {}),
      ...(rawBgImage ? { bgImage: rawBgImage } : {}),
      ...(bgOpacity !== undefined ? { bgOpacity } : {}),
      ...(rawCanvasBgColor ? { canvasBgColor: rawCanvasBgColor } : {}),
      ...(isBgCarrier ? { isBgCarrier: true } : {}),
    };
    safe.push(stroke);
  }
  return safe;
}

export function looksLikeInlineMath(expr: string): boolean {
  const trimmed = (expr || '').trim();
  if (!trimmed || trimmed.includes('\n')) return false;
  if (/^\s|\s$/.test(expr)) return false;
  if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) return false;
  if (
    /^\d+(?:[.,]\d+)?\s+[a-zA-Z]/.test(trimmed) &&
    !/[\\^_{}=+\-*/<>|()]/.test(trimmed)
  ) {
    return false;
  }
  return /[a-zA-Z\\^_{}=+\-*/<>|∑∫√π]/.test(trimmed);
}

export interface LatexChip {
  label: string;
  snippet: string;
  cursorBack?: number;
  title?: string;
}

export const LATEX_QUICK_GROUPS: {
  id: string;
  label: string;
  chips: LatexChip[];
}[] = [
  {
    id: 'common',
    label: 'Common',
    chips: [
      { label: 'a/b', snippet: '\\frac{}{}', cursorBack: 3, title: 'Fraction' },
      { label: '√x', snippet: '\\sqrt{}', cursorBack: 1, title: 'Square root' },
      { label: 'xⁿ', snippet: '^{}', cursorBack: 1, title: 'Superscript / Power' },
      { label: 'xᵢ', snippet: '_{}', cursorBack: 1, title: 'Subscript' },
      { label: '∑', snippet: '\\sum_{i=1}^{n} ', title: 'Summation' },
      { label: '∫', snippet: '\\int_{a}^{b} \\,dx', cursorBack: 5, title: 'Definite Integral' },
      { label: '±', snippet: '\\pm ', title: 'Plus-minus' },
      { label: '×', snippet: '\\times ', title: 'Multiply' },
      { label: '·', snippet: '\\cdot ', title: 'Dot product' },
      { label: '∞', snippet: '\\infty', title: 'Infinity' },
    ],
  },
  {
    id: 'calculus',
    label: 'Calculus & Logic',
    chips: [
      { label: 'lim', snippet: '\\lim_{x \\to \\infty} ', title: 'Limit' },
      { label: 'd/dx', snippet: '\\frac{d}{dx}', title: 'Derivative' },
      { label: '∂', snippet: '\\partial ', title: 'Partial derivative' },
      { label: '∇', snippet: '\\nabla ', title: 'Nabla / Gradient' },
      { label: '≤', snippet: '\\leq ', title: 'Less or equal' },
      { label: '≥', snippet: '\\geq ', title: 'Greater or equal' },
      { label: '≠', snippet: '\\neq ', title: 'Not equal' },
      { label: '≈', snippet: '\\approx ', title: 'Approximately equal' },
      { label: '→', snippet: '\\to ', title: 'Arrow' },
      { label: '⇒', snippet: '\\Rightarrow ', title: 'Implies' },
      { label: '∈', snippet: '\\in ', title: 'Element of' },
    ],
  },
  {
    id: 'greek',
    label: 'Greek',
    chips: [
      { label: 'α', snippet: '\\alpha', title: 'Alpha' },
      { label: 'β', snippet: '\\beta', title: 'Beta' },
      { label: 'γ', snippet: '\\gamma', title: 'Gamma' },
      { label: 'δ', snippet: '\\delta', title: 'Delta' },
      { label: 'θ', snippet: '\\theta', title: 'Theta' },
      { label: 'λ', snippet: '\\lambda', title: 'Lambda' },
      { label: 'μ', snippet: '\\mu', title: 'Mu' },
      { label: 'π', snippet: '\\pi', title: 'Pi' },
      { label: 'σ', snippet: '\\sigma', title: 'Sigma' },
      { label: 'ω', snippet: '\\omega', title: 'Omega' },
      { label: 'Δ', snippet: '\\Delta', title: 'Capital Delta' },
    ],
  },
];

export function createDefaultTabsPayload() {
  return {
    activeIndex: 0,
    tabs: [
      {
        id: `tab_${Date.now()}_1`,
        title: 'Tab 1',
        content: 'Write content for Tab 1 here…\n- [ ] Action item',
      },
      {
        id: `tab_${Date.now()}_2`,
        title: 'Tab 2',
        content: 'Notes, references, or snippets for Tab 2…',
      },
    ],
  };
}

export function createDefaultCanvasPayload() {
  return {
    title: 'Spatial Canvas Board',
    viewport: { x: 0, y: 0, zoom: 1 },
    showGrid: true,
    snapToGrid: true,
    items: [
      {
        id: 'cv_1',
        kind: 'sticky' as const,
        x: 80,
        y: 70,
        w: 220,
        h: 130,
        color: 'amber',
        title: 'Main Topic',
        body: 'Drag cards anywhere on the infinite board, or embed live notes from your workspace.',
      },
      {
        id: 'cv_2',
        kind: 'shape' as const,
        shape: 'rounded' as const,
        x: 380,
        y: 85,
        w: 210,
        h: 100,
        color: 'emerald',
        title: 'Next Milestone',
        body: 'Click Connect to draw sticky arrows between cards.',
      },
    ],
    edges: [
      {
        id: 'ce_1',
        fromId: 'cv_1',
        toId: 'cv_2',
        label: 'leads to',
        color: '#059669',
      },
    ],
  };
}

export function createDefaultExcaliselfCanvasPayload(
  starter: UnifiedStudioStarter = 'blank'
) {
  const excaliScene = createDefaultExcaliScene(undefined, starter);
  return {
    ...createDefaultCanvasPayload(),
    title: excaliScene.title || 'Jeevan Draw',
    visualMode: 'excaliself' as const,
    excaliScene,
  };
}
