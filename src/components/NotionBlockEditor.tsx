import React, {
  Fragment,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Columns2,
  Copy,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  Info,
  Lightbulb,
  List,
  ListOrdered,
  Mic,
  Minus,
  Pencil,
  Plus,
  Quote,
  Sigma,
  SquareCode,
  Table2,
  Trash2,
  Type,
} from 'lucide-react';
import {
  CodeBlock,
  normalizeCodeLanguage,
} from './blocks/CodeBlock';
import {
  ExpenseChecklistBlock,
} from './blocks/ExpenseChecklistBlock';
import {
  SketchpadBlock,
  type SketchStroke,
} from './blocks/SketchpadBlock';
import { VoiceMemoBlock } from './blocks/VoiceMemoBlock';
import type { ExpenseChecklistRow } from '../lib/expenseParser';
import {
  computeSlashMenuPlacement,
  useKeyboardViewport,
} from '../lib/mobileKeyboard';
import {
  type InlineMarkKind,
  applyFontSizeAtSelection,
  applyInlineMarkAtSelection,
  domElementToStoredInlineText,
  markdownInlineToSafeHtml,
  readSelectionFontSize,
  stripInlineFormatting,
} from '../lib/inlineRichText';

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
  | 'columns'
  | 'divider'
  | 'table';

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

const GREEK_LOWER = [
  'α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'ι', 'κ', 'λ', 'μ',
  'ν', 'ξ', 'ο', 'π', 'ρ', 'σ', 'τ', 'υ', 'φ', 'χ', 'ψ', 'ω',
];

function toAlpha(n: number, upper: boolean): string {
  let num = Math.max(1, n);
  let out = '';
  while (num > 0) {
    num -= 1;
    out = String.fromCharCode((upper ? 65 : 97) + (num % 26)) + out;
    num = Math.floor(num / 26);
  }
  return out;
}

function toRoman(n: number, upper: boolean): string {
  let num = Math.max(1, Math.min(3999, n));
  const table: [number, string][] = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let out = '';
  for (const [val, sym] of table) {
    while (num >= val) {
      out += sym;
      num -= val;
    }
  }
  return upper ? out : out.toLowerCase();
}

export function formatNumberedMarker(
  n: number,
  style: NumberedListStyle = 'decimal'
): string {
  switch (style) {
    case 'upper-alpha':
      return `${toAlpha(n, true)}.`;
    case 'lower-alpha':
      return `${toAlpha(n, false)}.`;
    case 'upper-roman':
      return `${toRoman(n, true)}.`;
    case 'lower-roman':
      return `${toRoman(n, false)}.`;
    case 'lower-greek':
      return `${n >= 1 && n <= GREEK_LOWER.length ? GREEK_LOWER[n - 1] : n}.`;
    case 'decimal':
    default:
      return `${n}.`;
  }
}

export function formatBulletMarker(style: BulletListStyle = 'disc'): string {
  const found = BULLET_LIST_STYLES.find((s) => s.id === style);
  return found ? found.symbol : '•';
}

const VALID_NUMBERED_STYLES = new Set<string>(
  NUMBERED_LIST_STYLES.map((s) => s.id)
);
const VALID_BULLET_STYLES = new Set<string>(
  BULLET_LIST_STYLES.map((s) => s.id)
);

export interface EditorBlock {
  id: string;
  type: BlockType;
  text: string;
  checked?: boolean;
  open?: boolean;
  childrenText?: string;
  calloutKind?: 'info' | 'tip' | 'warn';
  language?: string;
  rows?: string[][];
  listStyle?: ListStyleOption;
  // JivanLekh-Next custom block fields
  expenseCurrency?: string;
  expenseRows?: ExpenseChecklistRow[];
  strokes?: SketchStroke[];
  audioDataUrl?: string;
  audioDurationSec?: number;
  columnCount?: 2 | 3 | 4 | 5;
  columnTexts?: string[];
}

export const HEADING_LEVEL_COLORS: Record<number, string> = {
  1: '#dc2626',
  2: '#ea580c',
  3: '#d97706',
  4: '#059669',
  5: '#2563eb',
  6: '#7c3aed',
};

interface SlashCommandItem {
  type: BlockType;
  label: string;
  description: string;
  keywords: string[];
  section: string;
  color: string;
  isToggle?: boolean;
  isExpense?: boolean;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    type: 'h1',
    label: 'Heading 1',
    description: 'Section heading · H1',
    keywords: ['h1', 'heading 1', 'title'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[1],
    icon: Heading1,
  },
  {
    type: 'h2',
    label: 'Heading 2',
    description: 'Section heading · H2',
    keywords: ['h2', 'heading 2', 'subtitle'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[2],
    icon: Heading2,
  },
  {
    type: 'h3',
    label: 'Heading 3',
    description: 'Section heading · H3',
    keywords: ['h3', 'heading 3'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[3],
    icon: Heading3,
  },
  {
    type: 'h4',
    label: 'Heading 4',
    description: 'Section heading · H4',
    keywords: ['h4', 'heading 4'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[4],
    icon: Heading4,
  },
  {
    type: 'h5',
    label: 'Heading 5',
    description: 'Section heading · H5',
    keywords: ['h5', 'heading 5'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[5],
    icon: Heading5,
  },
  {
    type: 'h6',
    label: 'Heading 6',
    description: 'Section heading · H6',
    keywords: ['h6', 'heading 6'],
    section: 'Headings',
    color: HEADING_LEVEL_COLORS[6],
    icon: Heading6,
  },
  {
    type: 'toggle_h1',
    label: 'Toggle Heading 1',
    description: 'Collapsible heading · H1',
    keywords: ['toggle h1', 'toggle1', 'collapsible 1'],
    section: 'Toggle Headings',
    color: HEADING_LEVEL_COLORS[1],
    isToggle: true,
    icon: Heading1,
  },
  {
    type: 'toggle_h2',
    label: 'Toggle Heading 2',
    description: 'Collapsible heading · H2',
    keywords: ['toggle h2', 'toggle2', 'collapsible 2'],
    section: 'Toggle Headings',
    color: HEADING_LEVEL_COLORS[2],
    isToggle: true,
    icon: Heading2,
  },
  {
    type: 'toggle_h3',
    label: 'Toggle Heading 3',
    description: 'Collapsible heading · H3',
    keywords: ['toggle h3', 'toggle3', 'collapsible 3'],
    section: 'Toggle Headings',
    color: HEADING_LEVEL_COLORS[3],
    isToggle: true,
    icon: Heading3,
  },
  {
    type: 'paragraph',
    label: 'Paragraph',
    description: 'Plain text paragraph',
    keywords: ['text', 'p', 'normal', 'paragraph'],
    section: 'Text & Lists',
    color: '#64748b',
    icon: Type,
  },
  {
    type: 'expense',
    label: 'Expense Checklist',
    description: 'Tasks & expenses with live settled totals',
    keywords: ['expense', 'expenses', 'bill', 'cost', 'budget', 'tasklist', 'rupee'],
    section: 'Text & Lists',
    color: '#2563eb',
    isExpense: true,
    icon: CheckSquare,
  },
  {
    type: 'todo',
    label: 'Checklist',
    description: 'Simple checkbox to-do item',
    keywords: ['check', 'checklist', 'todo', 'to-do'],
    section: 'Text & Lists',
    color: '#059669',
    icon: CheckSquare,
  },
  {
    type: 'bullet',
    label: 'Bulleted list',
    description: 'Simple unordered list item',
    keywords: ['bullet', 'ul', 'list'],
    section: 'Text & Lists',
    color: '#059669',
    icon: List,
  },
  {
    type: 'numbered',
    label: 'Numbered list',
    description: 'Ordered sequential list',
    keywords: ['number', 'ol', 'ordered', 'list'],
    section: 'Text & Lists',
    color: '#059669',
    icon: ListOrdered,
  },
  {
    type: 'toggle',
    label: 'Toggle list',
    description: 'Collapsible section for details',
    keywords: ['toggle', 'collapse', 'accordion', 'details'],
    section: 'Text & Lists',
    color: '#0284c7',
    icon: ChevronRight,
  },
  {
    type: 'sketch',
    label: 'Sketch',
    description: 'Draw with a vector sketchpad',
    keywords: ['sketch', 'draw', 'canvas', 'doodle', 'pencil'],
    section: 'Media & Math',
    color: '#9333ea',
    icon: Pencil,
  },
  {
    type: 'voice',
    label: 'Voice memo',
    description: 'Record audio with waveform in this note',
    keywords: ['audio', 'voice', 'memo', 'recording', 'mic'],
    section: 'Media & Math',
    color: '#e11d48',
    icon: Mic,
  },
  {
    type: 'math',
    label: 'Math equation',
    description: 'LaTeX block equation with live preview',
    keywords: ['math', 'equation', 'latex', 'formula', 'sigma'],
    section: 'Media & Math',
    color: '#0284c7',
    icon: Sigma,
  },
  {
    type: 'code',
    label: 'Code block',
    description: 'Syntax-highlighted code (``` or Ctrl+Alt+Shift+C)',
    keywords: ['code', 'snippet', 'pre', 'syntax', 'upnote'],
    section: 'Media & Math',
    color: '#0f766e',
    icon: SquareCode,
  },
  {
    type: 'columns',
    label: 'Multi-column layout',
    description: '2 to 5 side-by-side editable columns',
    keywords: ['columns', 'column', '2col', '3col', 'layout', 'grid'],
    section: 'Layout',
    color: '#4f46e5',
    icon: Columns2,
  },
  {
    type: 'table',
    label: 'Table',
    description: 'Inline editable rows and columns',
    keywords: ['table', 'grid', 'matrix', 'database'],
    section: 'Layout',
    color: '#0d9488',
    icon: Table2,
  },
  {
    type: 'callout',
    label: 'Callout',
    description: 'Highlight key tips or notes',
    keywords: ['callout', 'note', 'tip', 'box', 'info'],
    section: 'Layout',
    color: '#d97706',
    icon: Lightbulb,
  },
  {
    type: 'quote',
    label: 'Quote',
    description: 'Capture a quotation or excerpt',
    keywords: ['quote', 'blockquote'],
    section: 'Layout',
    color: '#64748b',
    icon: Quote,
  },
  {
    type: 'divider',
    label: 'Divider',
    description: 'Visual hairline separator',
    keywords: ['divider', 'hr', 'line', 'separator'],
    section: 'Layout',
    color: '#94a3b8',
    icon: Minus,
  },
];

function makeId(): string {
  return `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function formatLatexPreview(raw: string): string {
  return (raw || '')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1) / ($2)')
    .replace(/\\sqrt\{([^}]+)\}/g, '√($1)')
    .replace(/\\sum/g, '∑')
    .replace(/\\int/g, '∫')
    .replace(/\\infty/g, '∞')
    .replace(/\\pi/g, 'π')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\delta/g, 'δ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\pm/g, '±')
    .replace(/\\times/g, '×')
    .replace(/\\cdot/g, '·')
    .replace(/\\leq/g, '≤')
    .replace(/\\geq/g, '≥')
    .replace(/\\neq/g, '≠')
    .replace(/\\approx/g, '≈')
    .replace(/\\rightarrow/g, '→')
    .replace(/\^2\b/g, '²')
    .replace(/\^3\b/g, '³');
}

export function parseMarkdownToBlocks(markdown: string): EditorBlock[] {
  const lines = (markdown || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: EditorBlock[] = [];
  let i = 0;
  let pendingBulletStyle: BulletListStyle | undefined;
  let pendingNumberedStyle: NumberedListStyle | undefined;

  while (i < lines.length) {
    const line = lines[i];

    // Hidden list style comment metadata <!-- list-style:... -->
    const listStyleMatch = /^<!--\s*list-style:([a-z-]+)\s*-->$/i.exec(
      line.trim()
    );
    if (listStyleMatch) {
      const styleToken = listStyleMatch[1].toLowerCase();
      if (VALID_BULLET_STYLES.has(styleToken)) {
        pendingBulletStyle = styleToken as BulletListStyle;
      } else if (VALID_NUMBERED_STYLES.has(styleToken)) {
        pendingNumberedStyle = styleToken as NumberedListStyle;
      }
      i++;
      continue;
    }

    // Reset active list style runs on non-matching lines
    const isBulletLine =
      /^\s*-\s+/.test(line) && !/^\s*-\s+\[( |x|X)\]\s*/.test(line);
    const isNumberedLine = /^\s*\d+\.\s+/.test(line);
    if (!isBulletLine) pendingBulletStyle = undefined;
    if (!isNumberedLine) pendingNumberedStyle = undefined;

    // Code block ```lang
    if (/^```/.test(line.trim())) {
      const rawLang = line.trim().slice(3).trim();
      const lang = rawLang ? normalizeCodeLanguage(rawLang) : 'auto';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push({
        id: makeId(),
        type: 'code',
        language: lang,
        text: codeLines.join('\n'),
      });
      i++;
      continue;
    }

    // Math block $$ ... $$
    if (/^\$\$/.test(line.trim())) {
      const rest = line.trim().slice(2).trim();
      if (rest.endsWith('$$') && rest.length > 2) {
        blocks.push({
          id: makeId(),
          type: 'math',
          text: rest.slice(0, -2).trim(),
        });
        i++;
        continue;
      }
      const mathLines: string[] = rest ? [rest] : [];
      i++;
      while (i < lines.length && !/^\$\$/.test(lines[i].trim())) {
        mathLines.push(lines[i]);
        i++;
      }
      blocks.push({
        id: makeId(),
        type: 'math',
        text: mathLines.join('\n').trim(),
      });
      i++;
      continue;
    }

    // Expense Checklist block :::expense ₹ ... :::
    if (/^:::expense\b/i.test(line.trim())) {
      const currency =
        line.trim().replace(/^:::expense\s*/i, '').trim() || '₹';
      const expenseRows: ExpenseChecklistRow[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        const m = /^\s*-\s+\[( |x|X)\]\s*(.*)$/.exec(lines[i]);
        if (m) {
          expenseRows.push({
            id: makeId(),
            checked: m[1].toLowerCase() === 'x',
            text: m[2] || '',
          });
        } else if (lines[i].trim()) {
          expenseRows.push({
            id: makeId(),
            checked: false,
            text: lines[i].trim(),
          });
        }
        i++;
      }
      blocks.push({
        id: makeId(),
        type: 'expense',
        text: '',
        expenseCurrency: currency,
        expenseRows:
          expenseRows.length > 0
            ? expenseRows
            : [{ id: makeId(), text: `Item - ${currency}`, checked: false }],
      });
      i++;
      continue;
    }

    // Vector Sketchpad block :::sketch ... :::
    if (/^:::sketch\b/i.test(line.trim())) {
      const rawJson: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        rawJson.push(lines[i]);
        i++;
      }
      let strokes: SketchStroke[] = [];
      try {
        const parsed = JSON.parse(rawJson.join('\n').trim() || '[]');
        if (Array.isArray(parsed)) strokes = parsed;
      } catch {
        strokes = [];
      }
      blocks.push({
        id: makeId(),
        type: 'sketch',
        text: '',
        strokes,
      });
      i++;
      continue;
    }

    // Voice Memo block :::voice ... :::
    if (/^:::voice\b/i.test(line.trim())) {
      const rawJson: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        rawJson.push(lines[i]);
        i++;
      }
      let meta: { label?: string; audioDataUrl?: string; durationSec?: number } = {};
      try {
        meta = JSON.parse(rawJson.join('\n').trim() || '{}');
      } catch {
        meta = {};
      }
      blocks.push({
        id: makeId(),
        type: 'voice',
        text: meta.label || 'Voice Memo',
        audioDataUrl: meta.audioDataUrl,
        audioDurationSec: meta.durationSec,
      });
      i++;
      continue;
    }

    // Multi-column block :::columns N ... :::
    const colMatch = /^:::columns\s*(\d)?\s*$/i.exec(line.trim());
    if (colMatch) {
      const rawCount = Number(colMatch[1] || 2);
      const count = ([2, 3, 4, 5].includes(rawCount) ? rawCount : 2) as
        | 2
        | 3
        | 4
        | 5;
      const bodyLines: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        bodyLines.push(lines[i]);
        i++;
      }
      const parts = bodyLines.join('\n').split(/\n\|\|\|\n/);
      const columnTexts = Array.from({ length: count }, (_, idx) =>
        (parts[idx] ?? '').trim()
      );
      blocks.push({
        id: makeId(),
        type: 'columns',
        text: '',
        columnCount: count,
        columnTexts,
      });
      i++;
      continue;
    }

    // Toggle Heading :::toggle-h1|h2|h3 Title ... :::
    const thMatch = /^:::toggle-h([123])\s*(.*)$/i.exec(line.trim());
    if (thMatch) {
      const lvl = thMatch[1] as '1' | '2' | '3';
      const title = thMatch[2] || '';
      const inner: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        inner.push(lines[i]);
        i++;
      }
      blocks.push({
        id: makeId(),
        type: `toggle_h${lvl}` as BlockType,
        text: title,
        open: true,
        childrenText: inner.join('\n'),
      });
      i++;
      continue;
    }

    // Toggle block :::toggle Title ... :::
    if (/^:::toggle\s*/.test(line.trim())) {
      const title = line.trim().replace(/^:::toggle\s*/, '');
      const inner: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== ':::') {
        inner.push(lines[i]);
        i++;
      }
      blocks.push({
        id: makeId(),
        type: 'toggle',
        text: title,
        open: true,
        childrenText: inner.join('\n'),
      });
      i++;
      continue;
    }

    // Callout block > [!INFO|TIP|WARN] Text
    const calloutMatch = /^>\s*\[!(INFO|TIP|WARN)\]\s*(.*)$/i.exec(line);
    if (calloutMatch) {
      const kind = calloutMatch[1].toLowerCase() as 'info' | 'tip' | 'warn';
      blocks.push({
        id: makeId(),
        type: 'callout',
        calloutKind: kind,
        text: calloutMatch[2] || '',
      });
      i++;
      continue;
    }

    // Table block | a | b |
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const tableLines: string[] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        tableLines.push(lines[i]);
        i++;
      }
      const parsedRows = tableLines
        .filter((tl) => !/^\s*\|\s*[-:|\s]+\|\s*$/.test(tl))
        .map((tl) =>
          tl
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((cell) => cell.trim())
        );
      if (parsedRows.length > 0) {
        blocks.push({
          id: makeId(),
          type: 'table',
          text: '',
          rows: parsedRows,
        });
        continue;
      }
    }

    if (/^---\s*$/.test(line.trim())) {
      blocks.push({ id: makeId(), type: 'divider', text: '' });
      i++;
      continue;
    }

    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
    if (headingMatch) {
      const lvl = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      blocks.push({
        id: makeId(),
        type: `h${lvl}` as BlockType,
        text: headingMatch[2],
      });
      i++;
      continue;
    }

    const todoMatch = /^\s*-\s+\[( |x|X)\]\s*(.*)$/.exec(line);
    if (todoMatch) {
      blocks.push({
        id: makeId(),
        type: 'todo',
        checked: todoMatch[1].toLowerCase() === 'x',
        text: todoMatch[2],
      });
      i++;
      continue;
    }

    if (/^\s*-\s+/.test(line)) {
      blocks.push({
        id: makeId(),
        type: 'bullet',
        text: line.replace(/^\s*-\s+/, ''),
        ...(pendingBulletStyle ? { listStyle: pendingBulletStyle } : {}),
      });
      i++;
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      blocks.push({
        id: makeId(),
        type: 'numbered',
        text: line.replace(/^\s*\d+\.\s+/, ''),
        ...(pendingNumberedStyle ? { listStyle: pendingNumberedStyle } : {}),
      });
      i++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      blocks.push({
        id: makeId(),
        type: 'quote',
        text: line.replace(/^\s*>\s?/, ''),
      });
      i++;
      continue;
    }

    if (line.trim() === '' && blocks.length > 0) {
      i++;
      continue;
    }

    blocks.push({ id: makeId(), type: 'paragraph', text: line });
    i++;
  }

  if (blocks.length === 0) {
    blocks.push({ id: makeId(), type: 'paragraph', text: '' });
  }
  return blocks;
}

export function serializeBlocksToMarkdown(blocks: EditorBlock[]): string {
  let numCounter = 0;
  let prevNumStyle: NumberedListStyle | null = null;
  let prevBulletStyle: BulletListStyle | null = null;
  return blocks
    .map((b) => {
      if (b.type !== 'numbered') {
        numCounter = 0;
        prevNumStyle = null;
      }
      if (b.type !== 'bullet') {
        prevBulletStyle = null;
      }
      switch (b.type) {
        case 'h1':
          return `# ${b.text}`;
        case 'h2':
          return `## ${b.text}`;
        case 'h3':
          return `### ${b.text}`;
        case 'h4':
          return `#### ${b.text}`;
        case 'h5':
          return `##### ${b.text}`;
        case 'h6':
          return `###### ${b.text}`;
        case 'toggle_h1':
          return `:::toggle-h1 ${b.text}\n${b.childrenText || ''}\n:::`;
        case 'toggle_h2':
          return `:::toggle-h2 ${b.text}\n${b.childrenText || ''}\n:::`;
        case 'toggle_h3':
          return `:::toggle-h3 ${b.text}\n${b.childrenText || ''}\n:::`;
        case 'todo':
          return `- [${b.checked ? 'x' : ' '}] ${b.text}`;
        case 'expense': {
          const cur = b.expenseCurrency || '₹';
          const lines = (b.expenseRows || []).map(
            (r) => `- [${r.checked ? 'x' : ' '}] ${r.text}`
          );
          return `:::expense ${cur}\n${lines.join('\n')}\n:::`;
        }
        case 'bullet': {
          const style: BulletListStyle =
            b.listStyle && VALID_BULLET_STYLES.has(b.listStyle)
              ? (b.listStyle as BulletListStyle)
              : 'disc';
          const needsHeader =
            style !== prevBulletStyle &&
            (style !== 'disc' || prevBulletStyle !== null);
          prevBulletStyle = style;
          return needsHeader
            ? `<!-- list-style:${style} -->\n- ${b.text}`
            : `- ${b.text}`;
        }
        case 'numbered': {
          const style: NumberedListStyle =
            b.listStyle && VALID_NUMBERED_STYLES.has(b.listStyle)
              ? (b.listStyle as NumberedListStyle)
              : 'decimal';
          const styleChanged = style !== prevNumStyle;
          if (styleChanged) numCounter = 0;
          numCounter += 1;
          const needsHeader =
            styleChanged && (style !== 'decimal' || prevNumStyle !== null);
          prevNumStyle = style;
          return needsHeader
            ? `<!-- list-style:${style} -->\n${numCounter}. ${b.text}`
            : `${numCounter}. ${b.text}`;
        }
        case 'quote':
          return `> ${b.text}`;
        case 'callout':
          return `> [!${(b.calloutKind || 'tip').toUpperCase()}] ${b.text}`;
        case 'toggle':
          return `:::toggle ${b.text}\n${b.childrenText || ''}\n:::`;
        case 'code': {
          const langTag =
            b.language && b.language !== 'auto' ? b.language : '';
          return `\`\`\`${langTag}\n${b.text}\n\`\`\``;
        }
        case 'math':
          return `$$\n${b.text}\n$$`;
        case 'sketch':
          return `:::sketch\n${JSON.stringify(b.strokes || [])}\n:::`;
        case 'voice':
          return `:::voice\n${JSON.stringify({
            label: b.text || 'Voice Memo',
            audioDataUrl: b.audioDataUrl,
            durationSec: b.audioDurationSec || 0,
          })}\n:::`;
        case 'columns': {
          const count = b.columnCount || 2;
          const cols = Array.from(
            { length: count },
            (_, idx) => b.columnTexts?.[idx] ?? ''
          );
          return `:::columns ${count}\n${cols.join('\n|||\n')}\n:::`;
        }
        case 'divider':
          return `---`;
        case 'table': {
          const rows =
            b.rows && b.rows.length > 0
              ? b.rows
              : [
                  ['Column 1', 'Column 2'],
                  ['', ''],
                ];
          const colCount = Math.max(1, rows[0].length);
          const header = `| ${rows[0].join(' | ')} |`;
          const sep = `| ${Array(colCount).fill('---').join(' | ')} |`;
          const body = rows.slice(1).map((r) => `| ${r.join(' | ')} |`);
          return [header, sep, ...body].join('\n');
        }
        default:
          return b.text;
      }
    })
    .join('\n\n');
}

interface RichTextBlockProps {
  value: string;
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  blockRef?: (el: HTMLDivElement | null) => void;
  onFocus?: () => void;
  onChangeValue: (val: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onSelectionActivity?: (el: HTMLDivElement) => void;
}

function RichTextBlock({
  value,
  readOnly = false,
  placeholder = '',
  className,
  style,
  blockRef,
  onFocus,
  onChangeValue,
  onKeyDown,
  onSelectionActivity,
}: RichTextBlockProps) {
  const localRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string | null>(null);

  useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    if (lastEmittedRef.current !== value) {
      el.innerHTML = markdownInlineToSafeHtml(value);
      lastEmittedRef.current = value;
    }
  });

  const isEmpty = stripInlineFormatting(value).trim().length === 0;

  return (
    <div
      ref={(el) => {
        localRef.current = el;
        blockRef?.(el);
      }}
      data-rich-block="true"
      data-empty={isEmpty ? 'true' : 'false'}
      data-placeholder={placeholder}
      contentEditable={!readOnly}
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-readonly={readOnly}
      style={style}
      onFocus={(e) => {
        onFocus?.();
        onSelectionActivity?.(e.currentTarget);
      }}
      onInput={(e) => {
        if (readOnly) return;
        const el = e.currentTarget;

        // UpNote-style live `inline code` conversion when closing single backtick is typed
        const sel = window.getSelection();
        if (
          sel &&
          sel.isCollapsed &&
          sel.anchorNode &&
          sel.anchorNode.nodeType === Node.TEXT_NODE &&
          !sel.anchorNode.parentElement?.closest('code')
        ) {
          const textNode = sel.anchorNode as Text;
          const offset = sel.anchorOffset;
          const beforeCaret = textNode.data.slice(0, offset);
          const match = /(^|[^`])`([^`\n]+)`$/.exec(beforeCaret);
          if (match) {
            const fullMatchLen = match[0].length - match[1].length;
            const codeStart = offset - fullMatchLen;
            const codeText = match[2];
            const prefixText = textNode.data.slice(0, codeStart);
            const suffixText = textNode.data.slice(offset);

            const codeEl = document.createElement('code');
            codeEl.textContent = codeText;
            const afterTextNode = document.createTextNode(
              suffixText || '\u200B'
            );
            const parent = textNode.parentNode;
            if (parent) {
              if (prefixText) {
                parent.insertBefore(
                  document.createTextNode(prefixText),
                  textNode
                );
              }
              parent.insertBefore(codeEl, textNode);
              parent.insertBefore(afterTextNode, textNode);
              parent.removeChild(textNode);

              const r = document.createRange();
              r.setStart(afterTextNode, suffixText ? 0 : 1);
              r.collapse(true);
              sel.removeAllRanges();
              sel.addRange(r);
            }
          }
        }

        const nextVal = domElementToStoredInlineText(el).replace(/\u200B/g, '');
        lastEmittedRef.current = nextVal;
        onChangeValue(nextVal);
        onSelectionActivity?.(el);
      }}
      onKeyUp={(e) => onSelectionActivity?.(e.currentTarget)}
      onMouseUp={(e) => onSelectionActivity?.(e.currentTarget)}
      onKeyDown={(e) => {
        if (!readOnly && (e.ctrlKey || e.metaKey)) {
          const k = e.key.toLowerCase();
          // UpNote shortcut: Ctrl/Cmd + Shift + C toggles Inline Code
          if (e.shiftKey && !e.altKey && k === 'c') {
            e.preventDefault();
            const el = e.currentTarget;
            if (applyInlineMarkAtSelection(el, 'code')) {
              const nextVal = domElementToStoredInlineText(el);
              lastEmittedRef.current = nextVal;
              onChangeValue(nextVal);
              onSelectionActivity?.(el);
            }
            return;
          }
          if (!e.shiftKey && !e.altKey && (k === 'b' || k === 'i' || k === 'u')) {
            e.preventDefault();
            const kind: InlineMarkKind =
              k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'underline';
            const el = e.currentTarget;
            if (applyInlineMarkAtSelection(el, kind)) {
              const nextVal = domElementToStoredInlineText(el);
              lastEmittedRef.current = nextVal;
              onChangeValue(nextVal);
              onSelectionActivity?.(el);
            }
            return;
          }
        }
        onKeyDown?.(e);
      }}
      onPaste={(e) => {
        if (readOnly) return;
        e.preventDefault();
        const plain = e.clipboardData.getData('text/plain');
        if (!plain) return;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const textNode = document.createTextNode(plain);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        const el = e.currentTarget;
        const nextVal = domElementToStoredInlineText(el);
        lastEmittedRef.current = nextVal;
        onChangeValue(nextVal);
        onSelectionActivity?.(el);
      }}
      className={`outline-none ${className ?? ''}`}
    />
  );
}

export interface NotionBlockEditorHandle {
  applyFontSize: (sizePx: number) => boolean;
  applyInlineMark: (kind: InlineMarkKind) => boolean;
  focusHeadingText: (plainText: string) => boolean;
}

interface Props {
  noteId: string;
  markdown: string;
  readOnly?: boolean;
  fontSize?: number;
  lineHeight?: number;
  textAlign?: 'left' | 'center' | 'right';
  onChangeMarkdown: (nextMarkdown: string) => void;
  insertBlockRequest?: {
    type: BlockType;
    listStyle?: ListStyleOption;
    nonce: number;
  } | null;
  onActiveFontSizeChange?: (sizePx: number) => void;
}

export const NotionBlockEditor = forwardRef<NotionBlockEditorHandle, Props>(
  function NotionBlockEditor(
    {
      noteId,
      markdown,
      readOnly = false,
      fontSize = 15,
      lineHeight = 1.6,
      textAlign = 'left',
      onChangeMarkdown,
      insertBlockRequest,
      onActiveFontSizeChange,
    },
    ref
  ) {
  const [blocks, setBlocks] = useState<EditorBlock[]>(() =>
    parseMarkdownToBlocks(markdown)
  );
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [slashMenu, setSlashMenu] = useState<{
    blockId: string;
    query: string;
    activeIndex: number;
    openedByButton?: boolean;
    placement?: 'up' | 'down';
    maxHeight?: number;
  } | null>(null);
  const kbViewport = useKeyboardViewport();
  const [blockMenuId, setBlockMenuId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropInsertSlot, setDropInsertSlot] = useState<number | null>(null);

  const lastSerializedRef = useRef<string>(markdown);
  const lastNoteIdRef = useRef<string>(noteId);
  const inputRefs = useRef<
    Record<string, HTMLDivElement | HTMLTextAreaElement | HTMLInputElement | null>
  >({});
  const blockRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const activeRichElRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const pendingFontSizeRef = useRef<number | null>(null);
  const blocksRef = useRef<EditorBlock[]>(blocks);
  blocksRef.current = blocks;
  const suppressNextGripClickRef = useRef<string | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);

  const captureSelectionFromEl = (el: HTMLDivElement) => {
    activeRichElRef.current = el;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const r = sel.getRangeAt(0);
      if (el.contains(r.commonAncestorContainer)) {
        savedRangeRef.current = r.cloneRange();
        const detected = readSelectionFontSize(el, fontSize);
        onActiveFontSizeChange?.(detected);
      }
    }
  };

  useEffect(() => {
    const onSelChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const r = sel.getRangeAt(0);
      const node = r.commonAncestorContainer;
      const host = (
        node.nodeType === Node.ELEMENT_NODE
          ? (node as HTMLElement)
          : node.parentElement
      )?.closest<HTMLDivElement>('[data-rich-block="true"]');
      if (host) {
        activeRichElRef.current = host;
        savedRangeRef.current = r.cloneRange();
        const detected = readSelectionFontSize(host, fontSize);
        onActiveFontSizeChange?.(detected);
      }
    };
    document.addEventListener('selectionchange', onSelChange);
    return () => document.removeEventListener('selectionchange', onSelChange);
  }, [fontSize, onActiveFontSizeChange]);

  useImperativeHandle(
    ref,
    () => ({
      applyFontSize(sizePx: number): boolean {
        if (readOnly) return false;
        let targetEl = activeRichElRef.current;
        if (!targetEl || !document.contains(targetEl)) {
          // Try currently focused block or first rich block
          const candidate = focusedBlockId
            ? inputRefs.current[focusedBlockId]
            : Object.values(inputRefs.current).find(
                (el) => el instanceof HTMLDivElement && el.dataset.richBlock === 'true'
              );
          if (candidate instanceof HTMLDivElement && candidate.dataset.richBlock === 'true') {
            targetEl = candidate;
          }
        }

        if (!targetEl || !document.contains(targetEl)) {
          pendingFontSizeRef.current = sizePx;
          onActiveFontSizeChange?.(sizePx);
          return false;
        }

        const applied = applyFontSizeAtSelection(
          targetEl,
          sizePx,
          savedRangeRef.current
        );
        if (applied) {
          activeRichElRef.current = targetEl;
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            savedRangeRef.current = sel.getRangeAt(0).cloneRange();
          }
          // Dispatch input so RichTextBlock serializes & persists the updated inline span
          targetEl.dispatchEvent(new Event('input', { bubbles: true }));
          onActiveFontSizeChange?.(sizePx);
        }
        return applied;
      },

      applyInlineMark(kind: InlineMarkKind): boolean {
        if (readOnly) return false;
        const targetEl = activeRichElRef.current;
        if (!targetEl || !document.contains(targetEl)) return false;
        const applied = applyInlineMarkAtSelection(
          targetEl,
          kind,
          savedRangeRef.current
        );
        if (applied) {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            savedRangeRef.current = sel.getRangeAt(0).cloneRange();
          }
          targetEl.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return applied;
      },

      focusHeadingText(plainText: string): boolean {
        const needle = plainText.trim();
        for (const el of Object.values(inputRefs.current)) {
          if (!el) continue;
          const content =
            el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
              ? el.value.trim()
              : (el.textContent || '').replace(/\u200B/g, '').trim();
          if (content === needle) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.focus();
            return true;
          }
        }
        return false;
      },
    }),
    [readOnly, focusedBlockId, onActiveFontSizeChange]
  );

  useEffect(() => {
    if (
      noteId !== lastNoteIdRef.current ||
      markdown !== lastSerializedRef.current
    ) {
      lastNoteIdRef.current = noteId;
      lastSerializedRef.current = markdown;
      setBlocks(parseMarkdownToBlocks(markdown));
      setSlashMenu(null);
      setBlockMenuId(null);
    }
  }, [noteId, markdown]);

  const commitBlocks = (next: EditorBlock[]) => {
    if (readOnly) return;
    const safeNext =
      next.length > 0
        ? next
        : [{ id: makeId(), type: 'paragraph' as BlockType, text: '' }];
    setBlocks(safeNext);
    const md = serializeBlocksToMarkdown(safeNext);
    lastSerializedRef.current = md;
    onChangeMarkdown(md);
  };

  const focusBlock = (id: string) => {
    window.requestAnimationFrame(() => {
      const el = inputRefs.current[id];
      if (!el) return;
      el.focus();
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
        const len = el.value.length;
        el.setSelectionRange(len, len);
      } else {
        const sel = window.getSelection();
        if (sel) {
          const r = document.createRange();
          r.selectNodeContents(el);
          r.collapse(false);
          sel.removeAllRanges();
          sel.addRange(r);
          activeRichElRef.current = el;
          savedRangeRef.current = r.cloneRange();
        }
      }
    });
  };

  const createBlockOfType = (
    type: BlockType,
    text = '',
    listStyle?: ListStyleOption
  ): EditorBlock => {
    if (type === 'table') {
      return {
        id: makeId(),
        type: 'table',
        text: '',
        rows: [
          ['Column 1', 'Column 2', 'Column 3'],
          ['', '', ''],
        ],
      };
    }
    if (type === 'expense') {
      return {
        id: makeId(),
        type: 'expense',
        text: '',
        expenseCurrency: '₹',
        expenseRows: [
          { id: makeId(), text: text || 'Groceries - ₹450', checked: false },
          { id: makeId(), text: 'Utilities - ₹1200', checked: false },
        ],
      };
    }
    if (type === 'sketch') {
      return { id: makeId(), type: 'sketch', text: '', strokes: [] };
    }
    if (type === 'voice') {
      return { id: makeId(), type: 'voice', text: 'Voice Memo' };
    }
    if (type === 'columns') {
      return {
        id: makeId(),
        type: 'columns',
        text: '',
        columnCount: 2,
        columnTexts: [text || '', ''],
      };
    }
    if (type === 'math') {
      return {
        id: makeId(),
        type: 'math',
        text: text || 'E = mc^2',
      };
    }
    if (type === 'callout') {
      return { id: makeId(), type: 'callout', calloutKind: 'tip', text };
    }
    if (
      type === 'toggle' ||
      type === 'toggle_h1' ||
      type === 'toggle_h2' ||
      type === 'toggle_h3'
    ) {
      return { id: makeId(), type, open: true, text, childrenText: '' };
    }
    if (type === 'code') {
      return { id: makeId(), type: 'code', language: 'auto', text };
    }
    if (type === 'todo') {
      return { id: makeId(), type: 'todo', checked: false, text };
    }
    if (type === 'bullet' || type === 'numbered') {
      return { id: makeId(), type, text, ...(listStyle ? { listStyle } : {}) };
    }
    return { id: makeId(), type, text };
  };

  const lastNonceRef = useRef<number>(0);
  useEffect(() => {
    if (
      readOnly ||
      !insertBlockRequest ||
      insertBlockRequest.nonce === lastNonceRef.current
    ) {
      return;
    }
    lastNonceRef.current = insertBlockRequest.nonce;
    const reqType = insertBlockRequest.type;
    const reqStyle = insertBlockRequest.listStyle;
    const targetIdx = focusedBlockId
      ? blocks.findIndex((b) => b.id === focusedBlockId)
      : blocks.length - 1;
    const focusedBlock = targetIdx >= 0 ? blocks[targetIdx] : null;

    // For bullet/numbered list commands, intelligently update the focused list run or empty line in place
    if ((reqType === 'bullet' || reqType === 'numbered') && focusedBlock) {
      if (focusedBlock.type === 'bullet' || focusedBlock.type === 'numbered') {
        const runType = focusedBlock.type;
        let startIdx = targetIdx;
        let endIdx = targetIdx;
        while (startIdx > 0 && blocks[startIdx - 1].type === runType) {
          startIdx -= 1;
        }
        while (
          endIdx < blocks.length - 1 &&
          blocks[endIdx + 1].type === runType
        ) {
          endIdx += 1;
        }
        const next = blocks.map((b, idx) =>
          idx >= startIdx && idx <= endIdx
            ? { ...b, type: reqType, listStyle: reqStyle }
            : b
        );
        commitBlocks(next);
        focusBlock(focusedBlock.id);
        return;
      }
      if (
        focusedBlock.type === 'paragraph' &&
        stripInlineFormatting(focusedBlock.text).trim() === ''
      ) {
        const next = blocks.map((b, idx) =>
          idx === targetIdx
            ? { ...b, type: reqType, listStyle: reqStyle }
            : b
        );
        commitBlocks(next);
        focusBlock(focusedBlock.id);
        return;
      }
    }

    const newBlk = createBlockOfType(reqType, '', reqStyle);
    const insertAt = targetIdx >= 0 ? targetIdx + 1 : blocks.length;
    const next = [...blocks];
    next.splice(insertAt, 0, newBlk);
    commitBlocks(next);
    focusBlock(newBlk.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insertBlockRequest]);

  useEffect(() => {
    if (!blockMenuId && !slashMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBlockMenuId(null);
        setSlashMenu(null);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (blockMenuId && !target?.closest('[data-block-menu-root="true"]')) {
        setBlockMenuId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [blockMenuId, slashMenu]);

  const updateBlock = (id: string, patch: Partial<EditorBlock>) => {
    commitBlocks(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const convertBlockType = (
    id: string,
    nextType: BlockType,
    stripSlash = false
  ) => {
    const next = blocks.map((b) => {
      if (b.id !== id) return b;
      const cleanedText = stripSlash
        ? b.text
            .replace(/[\/\\][^\s<]*(<\/span>)?$/i, '$1')
            .replace(/<span style="font-size:\d+px"><\/span>$/i, '')
            .trimEnd()
        : b.text;
      const base = createBlockOfType(nextType, cleanedText);
      return { ...base, id: b.id };
    });
    commitBlocks(next);
    setSlashMenu(null);
    setBlockMenuId(null);
    if (
      ![
        'divider',
        'table',
        'expense',
        'sketch',
        'voice',
        'columns',
      ].includes(nextType)
    ) {
      focusBlock(id);
    }
  };

  const insertBlockAfter = (
    index: number,
    type: BlockType = 'paragraph',
    openSlash = false,
    listStyle?: ListStyleOption
  ) => {
    if (readOnly) return;
    // Always start with a clean empty block — never pre-fill a literal '/' or '\' character
    const fresh = createBlockOfType(type, '', listStyle);
    const next = [...blocks];
    next.splice(index + 1, 0, fresh);
    commitBlocks(next);
    focusBlock(fresh.id);
    if (openSlash) {
      const rowEl = blockRowRefs.current[fresh.id];
      const r = rowEl?.getBoundingClientRect();
      const { placement, maxHeight } = computeSlashMenuPlacement({
        rowTop: r ? r.top : 200,
        rowBottom: r ? r.bottom : 240,
        blockIndex: index + 1,
      });
      setSlashMenu({
        blockId: fresh.id,
        query: '',
        activeIndex: 0,
        openedByButton: true,
        placement,
        maxHeight,
      });
    }
  };

  useEffect(() => {
    if (!slashMenu || !kbViewport.isKeyboardOpen) return;
    const rowEl = blockRowRefs.current[slashMenu.blockId];
    if (!rowEl) return;
    const r = rowEl.getBoundingClientRect();
    const kbBottom = kbViewport.viewportTop + kbViewport.viewportHeight;
    if (r.bottom > kbBottom - 16) {
      rowEl.scrollIntoView?.({ block: 'center', behavior: 'auto' });
    }
    const rAfter = rowEl.getBoundingClientRect();
    const blockIdx = blocks.findIndex((b) => b.id === slashMenu.blockId);
    const { placement, maxHeight } = computeSlashMenuPlacement({
      rowTop: rAfter.top,
      rowBottom: rAfter.bottom,
      blockIndex: blockIdx,
    });
    setSlashMenu((cur) => {
      if (!cur || cur.blockId !== slashMenu.blockId) return cur;
      if (cur.placement === placement && cur.maxHeight === maxHeight) return cur;
      return { ...cur, placement, maxHeight };
    });
  }, [
    slashMenu?.blockId,
    kbViewport.isKeyboardOpen,
    kbViewport.viewportHeight,
    kbViewport.viewportTop,
    blocks,
  ]);

  const duplicateBlock = (index: number) => {
    const src = blocks[index];
    if (!src || readOnly) return;
    const copy: EditorBlock = {
      ...src,
      id: makeId(),
      rows: src.rows ? src.rows.map((r) => [...r]) : undefined,
      expenseRows: src.expenseRows
        ? src.expenseRows.map((r) => ({ ...r, id: makeId() }))
        : undefined,
      strokes: src.strokes ? src.strokes.map((s) => ({ ...s })) : undefined,
      columnTexts: src.columnTexts ? [...src.columnTexts] : undefined,
    };
    const next = [...blocks];
    next.splice(index + 1, 0, copy);
    commitBlocks(next);
    setBlockMenuId(null);
    focusBlock(copy.id);
  };

  const deleteBlock = (index: number) => {
    if (readOnly) return;
    if (blocks.length === 1) {
      commitBlocks([{ id: blocks[0].id, type: 'paragraph', text: '' }]);
      setBlockMenuId(null);
      return;
    }
    const prevId = blocks[Math.max(0, index - 1)]?.id;
    const next = blocks.filter((_, idx) => idx !== index);
    commitBlocks(next);
    setBlockMenuId(null);
    if (prevId) focusBlock(prevId);
  };

  const moveBlock = (fromIdx: number, toIdx: number) => {
    const curBlocks = blocksRef.current;
    if (readOnly || toIdx < 0 || toIdx >= curBlocks.length || fromIdx === toIdx)
      return;
    const next = [...curBlocks];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    commitBlocks(next);
    setBlockMenuId(null);
  };
  const moveBlockRef = useRef(moveBlock);
  moveBlockRef.current = moveBlock;

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
    };
  }, []);

  const handleGripPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    blockId: string
  ) => {
    if (readOnly) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    cleanupDragRef.current?.();

    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    let armed = false;
    let currentInsertSlot: number | null = null;
    const prevUserSelect = document.body.style.userSelect;

    const computeInsertSlot = (clientY: number): number => {
      const curBlocks = blocksRef.current;
      for (let i = 0; i < curBlocks.length; i += 1) {
        const el = blockRowRefs.current[curBlocks[i].id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const midY = (rect.top + rect.bottom) / 2;
        if (clientY < midY) return i;
      }
      return curBlocks.length;
    };

    const holdTimer = window.setTimeout(() => {
      armed = true;
      suppressNextGripClickRef.current = blockId;
      setBlockMenuId(null);
      setDraggedId(blockId);
      const fromIdx = blocksRef.current.findIndex((b) => b.id === blockId);
      currentInsertSlot = fromIdx >= 0 ? fromIdx : 0;
      setDropInsertSlot(currentInsertSlot);
      document.body.style.userSelect = 'none';
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(12);
        } catch {
          // Ignore vibrate errors on restricted browsers
        }
      }
    }, 200);

    const onPointerMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (!armed) {
        if (
          Math.abs(ev.clientX - startX) > 8 ||
          Math.abs(ev.clientY - startY) > 8
        ) {
          cleanup();
        }
        return;
      }
      if (ev.cancelable) ev.preventDefault();
      const slot = computeInsertSlot(ev.clientY);
      currentInsertSlot = slot;
      setDropInsertSlot(slot);
    };

    const onPointerEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (armed && currentInsertSlot !== null) {
        const curBlocks = blocksRef.current;
        const fromIdx = curBlocks.findIndex((b) => b.id === blockId);
        if (fromIdx >= 0) {
          const finalToIdx =
            currentInsertSlot > fromIdx
              ? currentInsertSlot - 1
              : currentInsertSlot;
          if (finalToIdx !== fromIdx) {
            moveBlockRef.current(fromIdx, finalToIdx);
          }
        }
        window.setTimeout(() => {
          if (suppressNextGripClickRef.current === blockId) {
            suppressNextGripClickRef.current = null;
          }
        }, 80);
      }
      cleanup();
    };

    const cleanup = () => {
      window.clearTimeout(holdTimer);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      document.body.style.userSelect = prevUserSelect;
      setDraggedId(null);
      setDropInsertSlot(null);
      cleanupDragRef.current = null;
    };

    cleanupDragRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
  };

  const filteredSlashCommands = useMemo(() => {
    if (!slashMenu) return [];
    const q = slashMenu.query.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        cmd.keywords.some((k) => k.includes(q))
    );
  }, [slashMenu]);

  const handleTextChange = (block: EditorBlock, value: string) => {
    if (readOnly) return;
    const plain = stripInlineFormatting(value);
    if (block.type === 'paragraph') {
      if (plain === '# ') return updateBlock(block.id, { type: 'h1', text: '' });
      if (plain === '## ') return updateBlock(block.id, { type: 'h2', text: '' });
      if (plain === '### ') return updateBlock(block.id, { type: 'h3', text: '' });
      if (plain === '#### ') return updateBlock(block.id, { type: 'h4', text: '' });
      if (plain === '##### ') return updateBlock(block.id, { type: 'h5', text: '' });
      if (plain === '###### ') return updateBlock(block.id, { type: 'h6', text: '' });
      if (plain === '- ' || plain === '* ')
        return updateBlock(block.id, { type: 'bullet', text: '' });
      if (plain === '1. ')
        return updateBlock(block.id, { type: 'numbered', text: '' });
      if (plain === '[] ' || plain === '- [ ] ')
        return updateBlock(block.id, { type: 'todo', checked: false, text: '' });
      if (plain === '> ')
        return updateBlock(block.id, { type: 'quote', text: '' });
      if (plain === '---') {
        const idx = blocks.findIndex((b) => b.id === block.id);
        const next = blocks.map((b) =>
          b.id === block.id
            ? { ...b, type: 'divider' as BlockType, text: '' }
            : b
        );
        const after = createBlockOfType('paragraph', '');
        next.splice(idx + 1, 0, after);
        commitBlocks(next);
        focusBlock(after.id);
        return;
      }
      const fenceMatch = /^```([a-z0-9#+-]*)\s$/i.exec(plain);
      if (plain === '```' || fenceMatch) {
        const lang = fenceMatch?.[1]
          ? normalizeCodeLanguage(fenceMatch[1])
          : 'auto';
        return updateBlock(block.id, {
          type: 'code',
          language: lang,
          text: '',
        });
      }
      if (plain === '$$')
        return updateBlock(block.id, { type: 'math', text: '' });
    }

    updateBlock(block.id, { text: value });

    const slashMatch = /(?:^|\s)[\/\\]([a-z0-9_-]*)$/i.exec(plain);
    if (slashMatch && block.type !== 'code' && block.type !== 'math') {
      const rowEl = blockRowRefs.current[block.id];
      const r = rowEl?.getBoundingClientRect();
      const { placement, maxHeight } = computeSlashMenuPlacement({
        rowTop: r ? r.top : 200,
        rowBottom: r ? r.bottom : 240,
        blockIndex: blocks.findIndex((b) => b.id === block.id),
      });
      setSlashMenu({
        blockId: block.id,
        query: slashMatch[1] || '',
        activeIndex: 0,
        openedByButton: false,
        placement,
        maxHeight,
      });
    } else if (slashMenu?.blockId === block.id) {
      // If user clicked '+' to open menu and starts typing regular text, close menu cleanly
      setSlashMenu(null);
    }
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement | HTMLTextAreaElement | HTMLInputElement>,
    block: EditorBlock,
    index: number
  ) => {
    if (readOnly) return;

    // UpNote shortcut: Ctrl/Cmd + Alt + Shift + C inserts/converts to Code Block
    if (
      (e.ctrlKey || e.metaKey) &&
      e.altKey &&
      e.shiftKey &&
      e.key.toLowerCase() === 'c'
    ) {
      e.preventDefault();
      if (block.type === 'paragraph') {
        updateBlock(block.id, {
          type: 'code',
          language: 'auto',
          text: stripInlineFormatting(block.text),
        });
        focusBlock(block.id);
      } else {
        insertBlockAfter(index, 'code', false);
      }
      return;
    }

    if (slashMenu && slashMenu.blockId === block.id) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashMenu((s) =>
          s
            ? {
                ...s,
                activeIndex:
                  filteredSlashCommands.length > 0
                    ? (s.activeIndex + 1) % filteredSlashCommands.length
                    : 0,
              }
            : null
        );
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashMenu((s) =>
          s
            ? {
                ...s,
                activeIndex:
                  filteredSlashCommands.length > 0
                    ? (s.activeIndex - 1 + filteredSlashCommands.length) %
                      filteredSlashCommands.length
                    : 0,
              }
            : null
        );
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = filteredSlashCommands[slashMenu.activeIndex];
        if (chosen) {
          convertBlockType(block.id, chosen.type, true);
        } else {
          setSlashMenu(null);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashMenu(null);
        return;
      }
    }

    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      block.type !== 'code' &&
      block.type !== 'math'
    ) {
      e.preventDefault();
      const plainText = stripInlineFormatting(block.text);
      if (
        (block.type === 'bullet' ||
          block.type === 'numbered' ||
          block.type === 'todo') &&
        plainText.trim() === ''
      ) {
        updateBlock(block.id, { type: 'paragraph', checked: false });
        return;
      }
      const nextType: BlockType =
        block.type === 'bullet' ||
        block.type === 'numbered' ||
        block.type === 'todo'
          ? block.type
          : 'paragraph';
      insertBlockAfter(
        index,
        nextType,
        false,
        nextType === 'bullet' || nextType === 'numbered'
          ? block.listStyle
          : undefined
      );
      return;
    }

    const plainText = stripInlineFormatting(block.text);
    if (e.key === 'Backspace' && plainText === '' && blocks.length > 1) {
      if (block.type !== 'paragraph') {
        e.preventDefault();
        updateBlock(block.id, { type: 'paragraph', checked: false });
        return;
      }
      e.preventDefault();
      deleteBlock(index);
    }
  };

  let runNumber = 0;
  let lastRunNumStyle: NumberedListStyle | null = null;

  return (
    <div
      style={
        kbViewport.isKeyboardOpen
          ? { paddingBottom: `${kbViewport.keyboardInset + 64}px` }
          : undefined
      }
      className="flex-1 space-y-1.5 pb-16"
    >
      {blocks.map((block, index) => {
        if (block.type === 'numbered') {
          const curNumStyle: NumberedListStyle =
            block.listStyle && VALID_NUMBERED_STYLES.has(block.listStyle)
              ? (block.listStyle as NumberedListStyle)
              : 'decimal';
          if (lastRunNumStyle !== curNumStyle) {
            runNumber = 1;
            lastRunNumStyle = curNumStyle;
          } else {
            runNumber += 1;
          }
        } else {
          runNumber = 0;
          lastRunNumStyle = null;
        }
        const displayNumber = runNumber;

        const isSlashHere = !readOnly && slashMenu?.blockId === block.id;
        const isMenuOpen = !readOnly && blockMenuId === block.id;
        const isToggleHeading =
          block.type === 'toggle_h1' ||
          block.type === 'toggle_h2' ||
          block.type === 'toggle_h3';
        const toggleHeadingLevel =
          block.type === 'toggle_h1'
            ? 1
            : block.type === 'toggle_h2'
              ? 2
              : block.type === 'toggle_h3'
                ? 3
                : null;

        const isTextualBlock =
          block.type === 'paragraph' ||
          block.type === 'h1' ||
          block.type === 'h2' ||
          block.type === 'h3' ||
          block.type === 'h4' ||
          block.type === 'h5' ||
          block.type === 'h6' ||
          block.type === 'bullet' ||
          block.type === 'numbered' ||
          block.type === 'todo' ||
          block.type === 'quote' ||
          block.type === 'toggle' ||
          isToggleHeading;
        const isEmptyBlock =
          isTextualBlock &&
          stripInlineFormatting(block.text).trim() === '' &&
          (block.childrenText ?? '').trim() === '';

        const draggedFromIdx = draggedId
          ? blocks.findIndex((b) => b.id === draggedId)
          : -1;
        const showTopDropLine =
          draggedId !== null &&
          dropInsertSlot === index &&
          draggedFromIdx !== index &&
          draggedFromIdx !== index - 1;
        const showBottomDropLine =
          draggedId !== null &&
          index === blocks.length - 1 &&
          dropInsertSlot === blocks.length &&
          draggedFromIdx !== blocks.length - 1;

        return (
          <div
            key={block.id}
            ref={(el) => {
              blockRowRefs.current[block.id] = el;
            }}
            data-block-id={block.id}
            className={`group relative flex items-start gap-1 rounded-lg transition-[opacity,background-color,box-shadow] ${
              draggedId === block.id
                ? 'opacity-65 bg-emerald-50/75 dark:bg-emerald-950/35 ring-1 ring-emerald-400/80 shadow-sm'
                : ''
            }`}
          >
            {showTopDropLine && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-1 left-5 right-0 h-0.5 rounded-full bg-emerald-500 z-30 shadow-2xs"
              />
            )}
            {showBottomDropLine && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-1 left-5 right-0 h-0.5 rounded-full bg-emerald-500 z-30 shadow-2xs"
              />
            )}

            {/* Compact Single-Slot Block Gutter: [+] on empty lines, [⋮⋮] once written */}
            {!readOnly && (
              <div
                className={`w-5 pt-1 flex items-center justify-center shrink-0 select-none transition-opacity ${
                  isEmptyBlock || isMenuOpen || isSlashHere || draggedId === block.id
                    ? 'opacity-75 group-hover:opacity-100 group-focus-within:opacity-100'
                    : 'opacity-55 sm:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                }`}
              >
                {isEmptyBlock ? (
                  <button
                    type="button"
                    title="Insert block on this line (/)"
                    aria-label="Insert block on empty line"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (isSlashHere) {
                        setSlashMenu(null);
                      } else {
                        focusBlock(block.id);
                        setSlashMenu({
                          blockId: block.id,
                          query: '',
                          activeIndex: 0,
                          openedByButton: true,
                        });
                      }
                    }}
                    className={`w-5 h-5 rounded flex items-center justify-center transition-colors ${
                      isSlashHere
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <div className="relative" data-block-menu-root="true">
                    <button
                      type="button"
                      title="Tap for block menu · Press & hold to drag"
                      aria-label="Open block menu or press and hold to drag"
                      onPointerDown={(e) => handleGripPointerDown(e, block.id)}
                      onContextMenu={(e) => e.preventDefault()}
                      onClick={() => {
                        if (suppressNextGripClickRef.current === block.id) {
                          suppressNextGripClickRef.current = null;
                          return;
                        }
                        setBlockMenuId((cur) =>
                          cur === block.id ? null : block.id
                        );
                      }}
                      className={`w-5 h-5 rounded flex items-center justify-center touch-none select-none transition-colors ${
                        draggedId === block.id
                          ? 'bg-emerald-600 text-white cursor-grabbing scale-105'
                          : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-grab active:cursor-grabbing'
                      }`}
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </button>

                    {isMenuOpen && (
                      <div className="absolute left-0 top-6 w-60 max-h-80 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 z-40">
                        <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Turn Into
                        </div>
                        <div className="grid grid-cols-2 gap-0.5 px-1.5 pb-1.5">
                          {SLASH_COMMANDS.filter((c) => c.type !== 'divider').map(
                            (cmd) => {
                              const Icon = cmd.icon;
                              return (
                                <button
                                  key={cmd.type}
                                  type="button"
                                  onClick={() =>
                                    convertBlockType(block.id, cmd.type, false)
                                  }
                                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 text-left transition-colors ${
                                    block.type === cmd.type
                                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <Icon
                                    className="w-3 h-3 shrink-0"
                                    style={{ color: cmd.color }}
                                  />
                                  <span className="truncate">{cmd.label}</span>
                                </button>
                              );
                            }
                          )}
                        </div>

                        <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                        <button
                          type="button"
                          onClick={() => {
                            setBlockMenuId(null);
                            insertBlockAfter(index, 'paragraph', true);
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add block below
                        </button>
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => moveBlock(index, index - 1)}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 disabled:opacity-40"
                        >
                          <ArrowUp className="w-3.5 h-3.5" /> Move up
                        </button>
                        <button
                          type="button"
                          disabled={index === blocks.length - 1}
                          onClick={() => moveBlock(index, index + 1)}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 disabled:opacity-40"
                        >
                          <ArrowDown className="w-3.5 h-3.5" /> Move down
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateBlock(index)}
                          className="w-full px-3 py-1.5 text-left text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                        >
                          <Copy className="w-3.5 h-3.5" /> Duplicate block
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteBlock(index)}
                          className="w-full px-3 py-1.5 text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete block
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Block Content Body */}
            <div className="flex-1 min-w-0 relative">
              {block.type === 'divider' ? (
                <div className="py-3">
                  <hr className="border-slate-200 dark:border-slate-800" />
                </div>
              ) : block.type === 'expense' ? (
                <ExpenseChecklistBlock
                  currency={block.expenseCurrency || '₹'}
                  rows={block.expenseRows || []}
                  readOnly={readOnly}
                  onChange={(nextCurrency, nextRows) =>
                    updateBlock(block.id, {
                      expenseCurrency: nextCurrency,
                      expenseRows: nextRows,
                    })
                  }
                />
              ) : block.type === 'sketch' ? (
                <SketchpadBlock
                  strokes={block.strokes || []}
                  readOnly={readOnly}
                  onChange={(nextStrokes) =>
                    updateBlock(block.id, { strokes: nextStrokes })
                  }
                />
              ) : block.type === 'voice' ? (
                <VoiceMemoBlock
                  label={block.text || 'Voice Memo'}
                  audioDataUrl={block.audioDataUrl}
                  durationSec={block.audioDurationSec}
                  readOnly={readOnly}
                  onSaveAudio={({ label, audioDataUrl, durationSec }) =>
                    updateBlock(block.id, {
                      text: label,
                      audioDataUrl,
                      audioDurationSec: durationSec,
                    })
                  }
                />
              ) : block.type === 'columns' ? (
                <div className="my-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1">
                      <Columns2 className="w-3.5 h-3.5" />
                      {block.columnCount || 2}-Column Layout
                    </span>
                    {!readOnly && (
                      <div className="flex items-center gap-1">
                        {([2, 3, 4, 5] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => {
                              const prev = block.columnTexts || [];
                              const nextCols = Array.from(
                                { length: cnt },
                                (_, idx) => prev[idx] ?? ''
                              );
                              updateBlock(block.id, {
                                columnCount: cnt,
                                columnTexts: nextCols,
                              });
                            }}
                            className={`h-5.5 px-1.5 rounded text-[10.5px] font-semibold tabular-nums ${
                              (block.columnCount || 2) === cnt
                                ? 'bg-indigo-600 text-white'
                                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div
                    className="grid gap-2.5"
                    style={{
                      gridTemplateColumns: `repeat(${block.columnCount || 2}, minmax(0, 1fr))`,
                    }}
                  >
                    {Array.from({ length: block.columnCount || 2 }).map(
                      (_, colIdx) => (
                        <textarea
                          key={colIdx}
                          readOnly={readOnly}
                          rows={3}
                          value={block.columnTexts?.[colIdx] ?? ''}
                          onChange={(e) => {
                            const nextCols = Array.from(
                              { length: block.columnCount || 2 },
                              (__, i) =>
                                i === colIdx
                                  ? e.target.value
                                  : block.columnTexts?.[i] ?? ''
                            );
                            updateBlock(block.id, { columnTexts: nextCols });
                          }}
                          placeholder={`Column ${colIdx + 1}…`}
                          style={{ fontSize: `${fontSize}px`, lineHeight, textAlign }}
                          className="w-full min-w-0 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 resize-y outline-none"
                        />
                      )
                    )}
                  </div>
                </div>
              ) : block.type === 'math' ? (
                <div className="my-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950 overflow-hidden">
                  <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 inline-flex items-center gap-1">
                      <Sigma className="w-3.5 h-3.5" />
                      LaTeX Equation
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      $$ … $$
                    </span>
                  </div>
                  <div className="px-4 py-3 text-center text-base sm:text-lg font-serif tracking-wide text-slate-900 dark:text-slate-100 bg-white/70 dark:bg-slate-900/50">
                    {formatLatexPreview(block.text) || 'E = mc²'}
                  </div>
                  {!readOnly && (
                    <textarea
                      ref={(el) => {
                        inputRefs.current[block.id] = el;
                      }}
                      rows={2}
                      value={block.text}
                      onFocus={() => setFocusedBlockId(block.id)}
                      onChange={(e) =>
                        updateBlock(block.id, { text: e.target.value })
                      }
                      placeholder="e.g. \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
                      className="w-full px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-transparent outline-none font-mono text-xs text-slate-700 dark:text-slate-300 resize-y"
                    />
                  )}
                </div>
              ) : block.type === 'code' ? (
                <CodeBlock
                  code={block.text}
                  language={block.language || 'auto'}
                  readOnly={readOnly}
                  fontSize={fontSize}
                  lineHeight={lineHeight}
                  textareaRef={(el) => {
                    inputRefs.current[block.id] = el;
                  }}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onChangeCode={(nextCode) =>
                    updateBlock(block.id, { text: nextCode })
                  }
                  onChangeLanguage={(nextLang) =>
                    updateBlock(block.id, { language: nextLang })
                  }
                  onExitBelow={() => insertBlockAfter(index, 'paragraph', false)}
                />
              ) : block.type === 'callout' ? (
                <div className="my-1 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/60 flex items-start gap-2.5">
                  <button
                    type="button"
                    disabled={readOnly}
                    title="Cycle callout icon (Tip / Info / Warning)"
                    onClick={() => {
                      const nextKind =
                        block.calloutKind === 'tip'
                          ? 'info'
                          : block.calloutKind === 'info'
                            ? 'warn'
                            : 'tip';
                      updateBlock(block.id, { calloutKind: nextKind });
                    }}
                    className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  >
                    {block.calloutKind === 'warn' ? (
                      <AlertCircle className="w-4 h-4 text-amber-500" />
                    ) : block.calloutKind === 'info' ? (
                      <Info className="w-4 h-4 text-sky-500" />
                    ) : (
                      <Lightbulb className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    )}
                  </button>
                  <RichTextBlock
                    readOnly={readOnly}
                    blockRef={(el) => {
                      inputRefs.current[block.id] = el;
                    }}
                    value={block.text}
                    onFocus={() => {
                      setFocusedBlockId(block.id);
                      const el = inputRefs.current[block.id];
                      if (
                        el instanceof HTMLDivElement &&
                        pendingFontSizeRef.current !== null
                      ) {
                        const pending = pendingFontSizeRef.current;
                        pendingFontSizeRef.current = null;
                        applyFontSizeAtSelection(el, pending);
                      }
                    }}
                    onSelectionActivity={captureSelectionFromEl}
                    onChangeValue={(val) => handleTextChange(block, val)}
                    onKeyDown={(e) => handleKeyDown(e, block, index)}
                    placeholder="Callout text… type / for commands"
                    style={{ fontSize: `${fontSize}px`, lineHeight, textAlign }}
                    className="flex-1 bg-transparent border-none text-slate-800 dark:text-slate-200"
                  />
                </div>
              ) : block.type === 'toggle' || isToggleHeading ? (
                <div className="my-1 rounded-lg border border-slate-200/80 dark:border-slate-800 px-2.5 py-2 space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setBlocks((prev) =>
                          prev.map((b) =>
                            b.id === block.id ? { ...b, open: !b.open } : b
                          )
                        )
                      }
                      aria-label="Toggle section"
                      className="w-5 h-5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
                      style={{
                        color: toggleHeadingLevel
                          ? HEADING_LEVEL_COLORS[toggleHeadingLevel]
                          : undefined,
                      }}
                    >
                      {block.open ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <RichTextBlock
                      readOnly={readOnly}
                      blockRef={(el) => {
                        inputRefs.current[block.id] = el;
                      }}
                      value={block.text}
                      onFocus={() => setFocusedBlockId(block.id)}
                      onSelectionActivity={captureSelectionFromEl}
                      onChangeValue={(val) => handleTextChange(block, val)}
                      onKeyDown={(e) => handleKeyDown(e, block, index)}
                      placeholder={
                        toggleHeadingLevel
                          ? `Toggle Heading ${toggleHeadingLevel}…`
                          : 'Toggle heading…'
                      }
                      style={{
                        fontSize:
                          block.type === 'toggle_h1'
                            ? `${Math.round(fontSize * 1.5)}px`
                            : block.type === 'toggle_h2'
                              ? `${Math.round(fontSize * 1.3)}px`
                              : block.type === 'toggle_h3'
                                ? `${Math.round(fontSize * 1.15)}px`
                                : `${fontSize}px`,
                        textAlign,
                      }}
                      className={`flex-1 bg-transparent border-none ${
                        block.type === 'toggle_h1'
                          ? 'font-display font-bold text-slate-900 dark:text-slate-100'
                          : block.type === 'toggle_h2'
                            ? 'font-display font-bold text-slate-900 dark:text-slate-100'
                            : block.type === 'toggle_h3'
                              ? 'font-display font-semibold text-slate-900 dark:text-slate-100'
                              : 'font-semibold text-slate-900 dark:text-slate-100'
                      }`}
                    />
                  </div>
                  {block.open && (
                    <RichTextBlock
                      readOnly={readOnly}
                      value={block.childrenText || ''}
                      onSelectionActivity={captureSelectionFromEl}
                      onChangeValue={(val) =>
                        updateBlock(block.id, { childrenText: val })
                      }
                      placeholder="Collapsible details…"
                      style={{ fontSize: `${fontSize}px`, lineHeight, textAlign }}
                      className="w-full pl-6.5 bg-transparent border-none text-slate-700 dark:text-slate-300"
                    />
                  )}
                </div>
              ) : block.type === 'table' ? (
                <div className="my-1.5 space-y-1.5">
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full border-collapse text-xs">
                      <tbody>
                        {(
                          block.rows || [
                            ['Column 1', 'Column 2'],
                            ['', ''],
                          ]
                        ).map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={
                              rIdx === 0
                                ? 'bg-slate-50 dark:bg-slate-800/70 font-semibold'
                                : 'border-t border-slate-200 dark:border-slate-800'
                            }
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="border-r last:border-r-0 border-slate-200 dark:border-slate-800 p-0"
                              >
                                <input
                                  type="text"
                                  readOnly={readOnly}
                                  value={cell}
                                  onChange={(e) => {
                                    const nextRows = (block.rows || []).map(
                                      (r, ri) =>
                                        ri === rIdx
                                          ? r.map((c, ci) =>
                                              ci === cIdx ? e.target.value : c
                                            )
                                          : r
                                    );
                                    updateBlock(block.id, { rows: nextRows });
                                  }}
                                  className="w-full min-w-24 px-2.5 py-1.5 bg-transparent border-none outline-none text-slate-800 dark:text-slate-200"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!readOnly && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          const rows = block.rows || [['Column 1', 'Column 2']];
                          const cols = rows[0]?.length || 2;
                          updateBlock(block.id, {
                            rows: [...rows, Array(cols).fill('')],
                          });
                        }}
                        className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                      >
                        + Row
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const rows = block.rows || [['Column 1', 'Column 2']];
                          updateBlock(block.id, {
                            rows: rows.map((r, ri) => [
                              ...r,
                              ri === 0 ? `Col ${r.length + 1}` : '',
                            ]),
                          });
                        }}
                        className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                      >
                        + Column
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  {block.type === 'todo' && (
                    <input
                      type="checkbox"
                      disabled={readOnly}
                      checked={Boolean(block.checked)}
                      onChange={(e) =>
                        updateBlock(block.id, { checked: e.target.checked })
                      }
                      className="mt-1.5 h-4 w-4 accent-emerald-600 shrink-0"
                    />
                  )}
                  {block.type === 'bullet' && (
                    <span className="mt-1.5 w-4 text-center text-slate-500 dark:text-slate-400 select-none shrink-0 leading-none">
                      {formatBulletMarker(
                        (block.listStyle && VALID_BULLET_STYLES.has(block.listStyle)
                          ? block.listStyle
                          : 'disc') as BulletListStyle
                      )}
                    </span>
                  )}
                  {block.type === 'numbered' && (
                    <span className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums min-w-5 text-right select-none shrink-0">
                      {formatNumberedMarker(
                        displayNumber,
                        (block.listStyle &&
                        VALID_NUMBERED_STYLES.has(block.listStyle)
                          ? block.listStyle
                          : 'decimal') as NumberedListStyle
                      )}
                    </span>
                  )}

                  <RichTextBlock
                    readOnly={readOnly}
                    blockRef={(el) => {
                      inputRefs.current[block.id] = el;
                    }}
                    value={block.text}
                    onFocus={() => {
                      setFocusedBlockId(block.id);
                      const el = inputRefs.current[block.id];
                      if (
                        el instanceof HTMLDivElement &&
                        pendingFontSizeRef.current !== null
                      ) {
                        const pending = pendingFontSizeRef.current;
                        pendingFontSizeRef.current = null;
                        applyFontSizeAtSelection(el, pending);
                      }
                    }}
                    onSelectionActivity={captureSelectionFromEl}
                    onChangeValue={(val) => handleTextChange(block, val)}
                    onKeyDown={(e) => handleKeyDown(e, block, index)}
                    placeholder={
                      readOnly
                        ? ''
                        : index === 0 && blocks.length === 1
                          ? "Type '/' for JivanLekh & Notion slash commands, or start writing…"
                          : block.type.startsWith('h')
                            ? `Heading ${block.type.slice(1)}`
                            : block.type === 'todo'
                              ? 'To-do item…'
                              : block.type === 'quote'
                                ? 'Quote…'
                                : "Type '/' for commands"
                    }
                    style={{
                      fontSize:
                        block.type === 'h1'
                          ? `${Math.round(fontSize * 1.65)}px`
                          : block.type === 'h2'
                            ? `${Math.round(fontSize * 1.38)}px`
                            : block.type === 'h3'
                              ? `${Math.round(fontSize * 1.2)}px`
                              : block.type === 'h4'
                                ? `${Math.round(fontSize * 1.08)}px`
                                : block.type === 'h5'
                                  ? `${Math.round(fontSize * 0.96)}px`
                                  : block.type === 'h6'
                                    ? `${Math.max(11, Math.round(fontSize * 0.85))}px`
                                    : `${fontSize}px`,
                      lineHeight: block.type.startsWith('h') ? 1.3 : lineHeight,
                      textAlign,
                    }}
                    className={`w-full bg-transparent border-none py-0.5 ${
                      block.type === 'h1'
                        ? 'font-display font-bold text-slate-900 dark:text-slate-100 pt-2'
                        : block.type === 'h2'
                          ? 'font-display font-bold text-slate-900 dark:text-slate-100 pt-1.5'
                          : block.type === 'h3'
                            ? 'font-display font-semibold text-slate-900 dark:text-slate-100 pt-1'
                            : block.type === 'h4'
                              ? 'font-display font-semibold text-slate-800 dark:text-slate-200 pt-0.5'
                              : block.type === 'h5'
                                ? 'font-display font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300'
                                : block.type === 'h6'
                                  ? 'font-display font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400'
                                  : block.type === 'quote'
                                    ? 'px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 italic text-slate-600 dark:text-slate-300'
                                    : block.type === 'todo' && block.checked
                                      ? 'line-through text-slate-400 dark:text-slate-500'
                                      : 'text-slate-800 dark:text-slate-200'
                    }`}
                  />
                </div>
              )}

              {/* Floating Sectioned "/" Slash Command Palette (JivanLekh-Next style) */}
              {isSlashHere && (
                <div
                  data-slash-menu="true"
                  style={
                    slashMenu?.maxHeight
                      ? { maxHeight: `${slashMenu.maxHeight}px` }
                      : undefined
                  }
                  className={`absolute left-0 ${
                    slashMenu?.placement === 'up'
                      ? 'bottom-full mb-1'
                      : 'top-full mt-1'
                  } w-68 max-w-[85vw] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl py-1.5 z-50 max-h-80 overflow-y-auto`}
                >
                  <div className="px-3 py-1 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Insert Block
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      /{slashMenu.query}
                    </span>
                  </div>
                  {filteredSlashCommands.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-slate-500">
                      No matching block for “/{slashMenu.query}”
                    </p>
                  ) : (
                    filteredSlashCommands.map((cmd, cmdIdx) => {
                      const Icon = cmd.icon;
                      const active = cmdIdx === slashMenu.activeIndex;
                      const showSection =
                        cmd.section !==
                        filteredSlashCommands[cmdIdx - 1]?.section;
                      return (
                        <Fragment key={cmd.type}>
                          {showSection && (
                            <div className="px-3 pt-2 pb-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
                              {cmd.section}
                            </div>
                          )}
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              convertBlockType(block.id, cmd.type, true);
                            }}
                            className={`w-full px-3 py-1.5 text-left flex items-center gap-2.5 transition-colors ${
                              active
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center shrink-0">
                              {cmd.isExpense ? (
                                <svg
                                  width="15"
                                  height="15"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  strokeWidth="1.9"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <path
                                    d="M21 11v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2"
                                    stroke="#2563eb"
                                  />
                                  <path
                                    d="M13 6.5H8l2.5 2.5L8 11.5h5"
                                    stroke="#dc2626"
                                  />
                                  <path
                                    d="m6.5 15 3.5 3.5 13.5-13"
                                    stroke="#2563eb"
                                  />
                                </svg>
                              ) : cmd.isToggle ? (
                                <span
                                  className="inline-flex items-center"
                                  style={{ color: cmd.color }}
                                >
                                  <ChevronRight className="w-2.5 h-2.5 -mr-0.5" />
                                  <Icon className="w-3 h-3" />
                                </span>
                              ) : (
                                <Icon
                                  className="w-3.5 h-3.5"
                                  style={{ color: cmd.color }}
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">
                                {cmd.label}
                              </p>
                              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight">
                                {cmd.description}
                              </p>
                            </div>
                          </button>
                        </Fragment>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {/* Quick click-to-append clean empty block at bottom */}
      {!readOnly && (
        <button
          type="button"
          onClick={() => insertBlockAfter(blocks.length - 1, 'paragraph', false)}
          className="mt-2 px-0.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 inline-flex items-center gap-1.5 transition-colors"
        >
          <span className="w-5 flex items-center justify-center shrink-0">
            <Plus className="w-3.5 h-3.5" />
          </span>
          <span>Add block or type “/” (Expense, Sketch, Voice, Columns, Math…)</span>
        </button>
      )}
    </div>
  );
});
