import {
  detectCurrencySymbol,
  parseExpenseAmount,
  type ExpenseChecklistRow,
} from './expenseParser';
import { parseSafeEditorColorId } from './editorColors';
import {
  parseCssColorToEditorColorId,
  parseSafeFontSize,
  sanitizeHref,
} from './inlineRichText';
import { stripLinkMarkers } from './linkMarker';

export const ASYNC_PASTE_THRESHOLD_BYTES = 20 * 1024;
export const PASTE_PARSE_SLICE_MAX_LINES = 180;
export const PASTE_PARSE_SLICE_BUDGET_MS = 2.5; // ~15ms at 6x slow-CPU factor
export const PASTE_INSERT_SYNC_CHUNK_SIZE = 24;
export const PASTE_INSERT_IDLE_CHUNK_SIZE = 48;
export const PASTE_INSERT_CHUNK_BUDGET_MS = 2.5;
export const PASTE_MAX_INDENT = 8;

export type PasteBlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'bullet'
  | 'numbered'
  | 'todo'
  | 'expense'
  | 'quote'
  | 'callout'
  | 'code'
  | 'math'
  | 'table'
  | 'divider';

export interface PasteBlock {
  type: PasteBlockType;
  text: string;
  checked?: boolean;
  indent?: number;
  rows?: string[][];
  language?: string;
  listStart?: number;
  listStyle?: 'disc' | 'circle' | 'square' | 'decimal' | 'lower-alpha' | 'upper-alpha';
  calloutKind?: 'info' | 'tip' | 'warn';
  expenseCurrency?: string;
  expenseRows?: ExpenseChecklistRow[];
}

export interface PasteLineCounts {
  total: number;
  blank: number;
  checkbox: number;
  bullet: number;
  numbered: number;
  heading: number;
  codeFence: number;
  quote: number;
  table: number;
  divider: number;
  paragraph: number;
}

export interface PasteParseStats {
  formats: string[];
  sizeBytes: number;
  lineCounts: PasteLineCounts;
  checkboxLinesFound: number;
  checklistItemsCreated: number;
  expenseItemsCreated: number;
  blocksCreated: number;
  parseMs: number;
  maxChunkMs: number;
  chunks: number;
}

export interface PasteParseResult {
  blocks: PasteBlock[];
  stats: PasteParseStats;
  source: 'plain' | 'html' | 'empty';
}

export interface ClipboardPastePayload {
  plain?: string;
  html?: string;
  preferHtml?: boolean;
}

export interface ClassifiedLine {
  kind:
    | 'blank'
    | 'divider'
    | 'heading'
    | 'todo'
    | 'bullet'
    | 'numbered'
    | 'quote'
    | 'callout'
    | 'codeFence'
    | 'mathFence'
    | 'tableRow'
    | 'paragraph';
  text: string;
  indent: number;
  checked?: boolean;
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  bulletStyle?: 'disc' | 'circle' | 'square';
  numberedStyle?: 'decimal' | 'lower-alpha' | 'upper-alpha';
  listStart?: number;
  calloutKind?: 'info' | 'tip' | 'warn';
  codeFenceChars?: string;
  codeLang?: string;
  isExpense?: boolean;
  expenseCurrency?: string;
}

const UNCHECKED_GLYPH_CHARS = '☐⬜▢◻';
const CHECKED_GLYPH_CHARS = '☑☒✓✔✅⬛◼';
const ALL_CHECK_GLYPHS = `${UNCHECKED_GLYPH_CHARS}${CHECKED_GLYPH_CHARS}`;
const BULLET_CHARS = '-*+•◦▪';

// Explicit currency marker regex — avoids turning "Check port 8080" into an expense row.
const EXPLICIT_CURRENCY_RE =
  /(?:^|[\s(\-])(?:C\$|A\$|AED|₹|\$|€|£|¥|Rs\.?|INR|USD|EUR|GBP|JPY|CAD|AUD)(?=\s*[\d.])|[\d.]+\s*(?:AED|INR|USD|EUR|GBP|JPY|CAD|AUD|Rs\.?|₹|\$|€|£|¥)(?:[\s),.]|$)/i;

const CHECKLIST_MD_RE = new RegExp(
  `^(?:(?:[${BULLET_CHARS}]|\\d+[.)]|[a-zA-Z][.)])\\s+)?\\[( |x|X)\\](?:\\s+(.*)|$)`
);
const CHECKLIST_PAREN_RE = new RegExp(
  `^(?:(?:[${BULLET_CHARS}]|\\d+[.)]|[a-zA-Z][.)])\\s+)?\\(( |x|X)?\\)(?:\\s+(.*)|$)`
);
const CHECKLIST_GLYPH_RE = new RegExp(
  `^(?:(?:[${BULLET_CHARS}]|\\d+[.)]|[a-zA-Z][.)])\\s+)?([${ALL_CHECK_GLYPHS}])\\uFE0F?(?:\\s+(.*)|$)`
);
const BULLET_RE = /^([-*+•◦▪])\s+(.*)$/;
const NUMBERED_DEC_RE = /^(\d+)[.)]\s+(.*)$/;
const NUMBERED_ALPHA_RE = /^([a-zA-Z])[.)]\s+(.*)$/;
const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const CALLOUT_RE = /^>\s*\[!(INFO|TIP|WARN)\]\s*(.*)$/i;
const QUOTE_RE = /^>\s?(.*)$/;
const DIVIDER_RE = /^(?:[-*_]\s*){3,}$/;
const FENCE_RE = /^(`{3,}|~{3,})(.*)$/;

let nextRowSeq = 1;
function makeExpenseRowId(): string {
  nextRowSeq += 1;
  return `exp-${Date.now().toString(36)}-${nextRowSeq.toString(36)}`;
}

export function computeIndentLevel(rawLine: string): number {
  let spaces = 0;
  for (let i = 0; i < rawLine.length; i += 1) {
    const ch = rawLine.charCodeAt(i);
    if (ch === 9 /* \t */) {
      spaces += 2;
    } else if (ch === 32 /* ' ' */) {
      spaces += 1;
    } else {
      break;
    }
  }
  return Math.min(PASTE_MAX_INDENT, Math.floor(spaces / 2));
}

export function detectExpenseChecklistLine(
  text: string
): { isExpense: boolean; currency: string } {
  if (!text || !EXPLICIT_CURRENCY_RE.test(text)) {
    return { isExpense: false, currency: '₹' };
  }
  const amount = parseExpenseAmount(text);
  if (amount === null) {
    return { isExpense: false, currency: '₹' };
  }
  return { isExpense: true, currency: detectCurrencySymbol(text, '₹') };
}

export function isTableSeparatorLine(line: string): boolean {
  const t = line.trim();
  if (!t.includes('-') || !t.includes('|')) return false;
  const stripped = t.replace(/^\|/, '').replace(/\|$/, '');
  const cols = stripped.split('|').map((c) => c.trim());
  return cols.length >= 1 && cols.every((c) => /^:?-{2,}:?$/.test(c));
}

export function splitPipeTableRow(line: string): string[] {
  const trimmed = line.trim();
  const stripped = trimmed.replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (ch === '\\' && i + 1 < stripped.length && stripped[i + 1] === '|') {
      cur += '|';
      i += 1;
      continue;
    }
    if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

/**
 * Pure single-line classifier. Checklist markers ALWAYS win over bullet or number prefixes.
 * Never depends on the previous line.
 */
export function classifyPlainLine(rawLine: string): ClassifiedLine {
  const normalized = rawLine.replace(/\uFE0F/g, '').replace(/\u00A0/g, ' ');
  const indent = computeIndentLevel(normalized);
  const trimmedStart = normalized.replace(/^[ \t]+/, '');
  const trimmed = trimmedStart.trimEnd();

  if (!trimmed) {
    return { kind: 'blank', text: '', indent: 0 };
  }

  // Code fence
  const fenceMatch = FENCE_RE.exec(trimmed);
  if (
    fenceMatch &&
    !(fenceMatch[1][0] === '`' && fenceMatch[2].includes('`'))
  ) {
    return {
      kind: 'codeFence',
      text: trimmed,
      indent: 0,
      codeFenceChars: fenceMatch[1],
      codeLang: fenceMatch[2].trim(),
    };
  }

  // Math fence
  if (trimmed.startsWith('$$')) {
    return { kind: 'mathFence', text: trimmed, indent: 0 };
  }

  // Divider (check before bullet so `---` / `***` never become bullets)
  if (DIVIDER_RE.test(trimmed)) {
    return { kind: 'divider', text: '', indent: 0 };
  }

  // Headings
  const headingMatch = HEADING_RE.exec(trimmedStart);
  if (headingMatch) {
    return {
      kind: 'heading',
      text: headingMatch[2],
      indent: 0,
      headingLevel: headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6,
    };
  }

  // 1) Checklist markers ALWAYS win over bullets and numbers.
  const mdTodo = CHECKLIST_MD_RE.exec(trimmedStart);
  if (mdTodo) {
    const text = mdTodo[2] ?? '';
    const expense = detectExpenseChecklistLine(text);
    return {
      kind: 'todo',
      checked: mdTodo[1].toLowerCase() === 'x',
      text,
      indent,
      ...(expense.isExpense
        ? { isExpense: true, expenseCurrency: expense.currency }
        : {}),
    };
  }

  const glyphTodo = CHECKLIST_GLYPH_RE.exec(trimmedStart);
  if (glyphTodo) {
    const glyph = glyphTodo[1];
    const checked = CHECKED_GLYPH_CHARS.includes(glyph);
    const text = glyphTodo[2] ?? '';
    const expense = detectExpenseChecklistLine(text);
    return {
      kind: 'todo',
      checked,
      text,
      indent,
      ...(expense.isExpense
        ? { isExpense: true, expenseCurrency: expense.currency }
        : {}),
    };
  }

  const parenTodo = CHECKLIST_PAREN_RE.exec(trimmedStart);
  if (parenTodo) {
    const mark = (parenTodo[1] ?? '').toLowerCase();
    const text = parenTodo[2] ?? '';
    const expense = detectExpenseChecklistLine(text);
    return {
      kind: 'todo',
      checked: mark === 'x',
      text,
      indent,
      ...(expense.isExpense
        ? { isExpense: true, expenseCurrency: expense.currency }
        : {}),
    };
  }

  // Callout / Quote
  const calloutMatch = CALLOUT_RE.exec(trimmedStart);
  if (calloutMatch) {
    return {
      kind: 'callout',
      calloutKind: calloutMatch[1].toLowerCase() as 'info' | 'tip' | 'warn',
      text: calloutMatch[2] ?? '',
      indent: 0,
    };
  }
  const quoteMatch = QUOTE_RE.exec(trimmedStart);
  if (quoteMatch) {
    return { kind: 'quote', text: quoteMatch[1] ?? '', indent: 0 };
  }

  // Plain bullets
  const bulletMatch = BULLET_RE.exec(trimmedStart);
  if (bulletMatch) {
    const marker = bulletMatch[1];
    const bulletStyle: 'disc' | 'circle' | 'square' =
      marker === '◦' ? 'circle' : marker === '▪' ? 'square' : 'disc';
    return {
      kind: 'bullet',
      text: bulletMatch[2],
      indent,
      bulletStyle,
    };
  }

  // Numbered lists (decimal & single-letter alpha)
  const decMatch = NUMBERED_DEC_RE.exec(trimmedStart);
  if (decMatch) {
    const parsedNum = Number(decMatch[1]);
    return {
      kind: 'numbered',
      text: decMatch[2],
      indent,
      numberedStyle: 'decimal',
      listStart: Number.isFinite(parsedNum) && parsedNum > 0 ? parsedNum : 1,
    };
  }

  const alphaMatch = NUMBERED_ALPHA_RE.exec(trimmedStart);
  if (alphaMatch) {
    const letter = alphaMatch[1];
    const isUpper = letter >= 'A' && letter <= 'Z';
    const startIdx = letter.toLowerCase().charCodeAt(0) - 96; // a=1, b=2...
    return {
      kind: 'numbered',
      text: alphaMatch[2],
      indent,
      numberedStyle: isUpper ? 'upper-alpha' : 'lower-alpha',
      listStart: startIdx >= 1 ? startIdx : 1,
    };
  }

  // Table row candidate
  if (/^\|.*\|$/.test(trimmed)) {
    return { kind: 'tableRow', text: trimmed, indent: 0 };
  }

  return { kind: 'paragraph', text: rawLine, indent: 0 };
}

function emptyLineCounts(): PasteLineCounts {
  return {
    total: 0,
    blank: 0,
    checkbox: 0,
    bullet: 0,
    numbered: 0,
    heading: 0,
    codeFence: 0,
    quote: 0,
    table: 0,
    divider: 0,
    paragraph: 0,
  };
}

const DETECT_SAMPLE_CHARS = 20 * 1024;

export function looksLikeStructuredText(text: string): boolean {
  const sample = (text || '').slice(0, DETECT_SAMPLE_CHARS).replace(/\r\n/g, '\n');
  if (!sample.trim()) return false;
  return (
    /(^|\n)\s*#{1,6}\s+\S/.test(sample) ||
    /(^|\n)\s*(`{3,}|~{3,})/.test(sample) ||
    /(^|\n)\s*\|.+\|\s*\n\s*\|?\s*:?-{2,}:?\s*\|/.test(sample) ||
    /(^|\n)\s*(?:[-*+•◦▪]|\d+[.)]|[a-zA-Z][.)])?\s*(?:\[[ xX]\]|\((?: |x|X)?\)|[☐☑☒✓✔✅⬜⬛▢◻◼])\uFE0F?(?:\s|$)/.test(
      sample
    ) ||
    /(^|\n)\s*[-*+•◦▪]\s+\S/.test(sample) ||
    /(^|\n)\s*(?:\d+|[a-zA-Z])[.)]\s+\S/.test(sample) ||
    /(^|\n)\s*>\s+\S/.test(sample) ||
    /(^|\n)\s*(?:---|___|\*\*\*)\s*(\n|$)/.test(sample) ||
    /(^|\n)\s*:::(?:toggle|expense|sketch|voice|video|mindmap|network|chart|toc|bookmark|embed|mermaid|pdf|include|tabs|canvas|columns)\b/i.test(
      sample
    )
  );
}

export function hasStructuredBlockSyntaxInLines(lines: string[]): boolean {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    const c = classifyPlainLine(line);
    if (c.kind !== 'paragraph' && c.kind !== 'blank') {
      if (c.kind === 'tableRow') {
        if (isTableSeparatorLine(line)) return true;
        if (i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
          return true;
        }
      } else {
        return true;
      }
    }
    if (/^\s*:::(?:toggle|expense|sketch|voice|video|mindmap|network|chart|toc|bookmark|embed|mermaid|pdf|include|tabs|canvas|columns)\b/i.test(line)) {
      return true;
    }
  }
  return false;
}

export function htmlHasRichStructure(html: string): boolean {
  const sample = (html || '').slice(0, DETECT_SAMPLE_CHARS);
  return (
    /<(?:h[1-6]|ul|ol|li|table|thead|tbody|tr|th|td|pre|blockquote|hr|code-block|ms-code-block|en-todo)\b/i.test(
      sample
    ) ||
    /type=["']checkbox["']|role=["']checkbox["']|data-type=["']taskItem["']/i.test(
      sample
    )
  );
}

interface PlainParserState {
  lines: string[];
  i: number;
  blocks: PasteBlock[];
  lineCounts: PasteLineCounts;
  checkboxLinesFound: number;
  checklistItemsCreated: number;
  expenseItemsCreated: number;
  pendingExpenseRows: ExpenseChecklistRow[] | null;
  pendingExpenseCurrency: string;
}

function createPlainState(text: string): PlainParserState {
  const normalized = (text || '').replace(/\r\n?/g, '\n');
  const lines = normalized ? normalized.split('\n') : [];
  return {
    lines,
    i: 0,
    blocks: [],
    lineCounts: { ...emptyLineCounts(), total: lines.length },
    checkboxLinesFound: 0,
    checklistItemsCreated: 0,
    expenseItemsCreated: 0,
    pendingExpenseRows: null,
    pendingExpenseCurrency: '₹',
  };
}

function flushPendingExpense(state: PlainParserState): void {
  if (!state.pendingExpenseRows || state.pendingExpenseRows.length === 0) return;
  state.blocks.push({
    type: 'expense',
    text: '',
    expenseCurrency: state.pendingExpenseCurrency,
    expenseRows: state.pendingExpenseRows,
  });
  state.pendingExpenseRows = null;
}

function stepPlainParser(state: PlainParserState): void {
  const { lines } = state;
  const line = lines[state.i];
  const classified = classifyPlainLine(line);

  // Flush grouped expense rows if the next line isn't another expense checklist row
  if (!(classified.kind === 'todo' && classified.isExpense)) {
    flushPendingExpense(state);
  }

  if (classified.kind === 'blank') {
    state.lineCounts.blank += 1;
    state.i += 1;
    return;
  }

  // Code block fence ``` or ~~~
  if (classified.kind === 'codeFence' && classified.codeFenceChars) {
    state.lineCounts.codeFence += 1;
    const fenceChar = classified.codeFenceChars[0];
    const fenceLen = classified.codeFenceChars.length;
    const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
    const codeLines: string[] = [];
    state.i += 1;
    while (state.i < lines.length && !closeRe.test(lines[state.i].trim())) {
      codeLines.push(lines[state.i]);
      state.i += 1;
    }
    state.blocks.push({
      type: 'code',
      language: classified.codeLang || 'auto',
      text: codeLines.join('\n'),
    });
    state.i += 1;
    return;
  }

  // Math block $$ ... $$
  if (classified.kind === 'mathFence') {
    const trimmed = classified.text;
    const rest = trimmed.slice(2).trim();
    if (rest.endsWith('$$') && rest.length > 2) {
      state.blocks.push({ type: 'math', text: rest.slice(0, -2).trim() });
      state.i += 1;
      return;
    }
    const mathLines: string[] = rest ? [rest] : [];
    state.i += 1;
    while (state.i < lines.length && !/^\$\$/.test(lines[state.i].trim())) {
      mathLines.push(lines[state.i]);
      state.i += 1;
    }
    state.blocks.push({ type: 'math', text: mathLines.join('\n').trim() });
    state.i += 1;
    return;
  }

  // Pipe tables
  const hasFollowingSep =
    state.i + 1 < lines.length &&
    line.includes('|') &&
    isTableSeparatorLine(lines[state.i + 1]);
  if (hasFollowingSep || classified.kind === 'tableRow') {
    if (hasFollowingSep) {
      const header = splitPipeTableRow(line);
      const sep = splitPipeTableRow(lines[state.i + 1]);
      const expectedCols = Math.max(header.length, sep.length, 1);
      const rows: string[][] = [header];
      state.i += 2;
      while (state.i < lines.length) {
        const rowLine = lines[state.i].trim();
        if (!rowLine || !rowLine.startsWith('|')) break;
        rows.push(splitPipeTableRow(lines[state.i]));
        state.i += 1;
      }
      const maxCols = Math.max(expectedCols, ...rows.map((r) => r.length));
      state.lineCounts.table += rows.length;
      state.blocks.push({
        type: 'table',
        text: '',
        rows: rows.map((r) =>
          r.length < maxCols ? [...r, ...Array(maxCols - r.length).fill('')] : r.slice(0, maxCols)
        ),
      });
      return;
    }
    const tableLines: string[] = [];
    while (state.i < lines.length && /^\s*\|.*\|\s*$/.test(lines[state.i])) {
      tableLines.push(lines[state.i]);
      state.i += 1;
    }
    const parsedRows = tableLines
      .filter((tl) => !isTableSeparatorLine(tl))
      .map(splitPipeTableRow);
    if (parsedRows.length > 0) {
      const maxCols = Math.max(...parsedRows.map((r) => r.length), 1);
      state.lineCounts.table += parsedRows.length;
      state.blocks.push({
        type: 'table',
        text: '',
        rows: parsedRows.map((r) =>
          r.length < maxCols ? [...r, ...Array(maxCols - r.length).fill('')] : r
        ),
      });
      return;
    }
  }

  if (classified.kind === 'divider') {
    state.lineCounts.divider += 1;
    state.blocks.push({ type: 'divider', text: '' });
    state.i += 1;
    return;
  }

  if (classified.kind === 'heading' && classified.headingLevel) {
    state.lineCounts.heading += 1;
    state.blocks.push({
      type: `h${classified.headingLevel}` as PasteBlockType,
      text: classified.text,
    });
    state.i += 1;
    return;
  }

  if (classified.kind === 'todo') {
    state.lineCounts.checkbox += 1;
    state.checkboxLinesFound += 1;
    if (classified.isExpense) {
      const currency = classified.expenseCurrency || '₹';
      if (!state.pendingExpenseRows) {
        state.pendingExpenseRows = [];
        state.pendingExpenseCurrency = currency;
      }
      state.pendingExpenseRows.push({
        id: makeExpenseRowId(),
        text: classified.text,
        checked: Boolean(classified.checked),
      });
      state.expenseItemsCreated += 1;
      state.checklistItemsCreated += 1;
    } else {
      state.blocks.push({
        type: 'todo',
        checked: Boolean(classified.checked),
        text: classified.text,
        ...(classified.indent > 0 ? { indent: classified.indent } : {}),
      });
      state.checklistItemsCreated += 1;
    }
    state.i += 1;
    return;
  }

  if (classified.kind === 'bullet') {
    state.lineCounts.bullet += 1;
    state.blocks.push({
      type: 'bullet',
      text: classified.text,
      ...(classified.indent > 0 ? { indent: classified.indent } : {}),
      ...(classified.bulletStyle && classified.bulletStyle !== 'disc'
        ? { listStyle: classified.bulletStyle }
        : {}),
    });
    state.i += 1;
    return;
  }

  if (classified.kind === 'numbered') {
    state.lineCounts.numbered += 1;
    const prev = state.blocks[state.blocks.length - 1];
    const isNewRun =
      !prev ||
      prev.type !== 'numbered' ||
      (prev.indent ?? 0) !== classified.indent ||
      (prev.listStyle ?? 'decimal') !== (classified.numberedStyle ?? 'decimal');
    state.blocks.push({
      type: 'numbered',
      text: classified.text,
      ...(classified.indent > 0 ? { indent: classified.indent } : {}),
      ...(classified.numberedStyle && classified.numberedStyle !== 'decimal'
        ? { listStyle: classified.numberedStyle }
        : {}),
      ...(isNewRun && classified.listStart && classified.listStart > 1
        ? { listStart: classified.listStart }
        : {}),
    });
    state.i += 1;
    return;
  }

  if (classified.kind === 'callout' && classified.calloutKind) {
    state.lineCounts.quote += 1;
    state.blocks.push({
      type: 'callout',
      calloutKind: classified.calloutKind,
      text: classified.text,
    });
    state.i += 1;
    return;
  }

  if (classified.kind === 'quote') {
    state.lineCounts.quote += 1;
    state.blocks.push({
      type: 'quote',
      text: classified.text,
    });
    state.i += 1;
    return;
  }

  state.lineCounts.paragraph += 1;
  state.blocks.push({
    type: 'paragraph',
    text: classified.text,
  });
  state.i += 1;
}

function stripLinkMarkersFromPasteBlocks(blocks: PasteBlock[]): void {
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.text && b.text.includes('<!--jl:')) {
      b.text = stripLinkMarkers(b.text);
    }
    if (b.expenseRows) {
      for (let r = 0; r < b.expenseRows.length; r++) {
        if (b.expenseRows[r].text && b.expenseRows[r].text.includes('<!--jl:')) {
          b.expenseRows[r] = { ...b.expenseRows[r], text: stripLinkMarkers(b.expenseRows[r].text) };
        }
      }
    }
    if (b.rows) {
      b.rows = b.rows.map((row) =>
        row.map((cell) => (cell && cell.includes('<!--jl:') ? stripLinkMarkers(cell) : cell))
      );
    }
  }
}

function finalizePlainResult(
  state: PlainParserState,
  formats: string[],
  sizeBytes: number,
  parseMs: number,
  maxChunkMs: number,
  chunks: number
): PasteParseResult {
  flushPendingExpense(state);
  stripLinkMarkersFromPasteBlocks(state.blocks);
  return {
    blocks: state.blocks,
    source: state.blocks.length > 0 ? 'plain' : 'empty',
    stats: {
      formats,
      sizeBytes,
      lineCounts: state.lineCounts,
      checkboxLinesFound: state.checkboxLinesFound,
      checklistItemsCreated: state.checklistItemsCreated,
      expenseItemsCreated: state.expenseItemsCreated,
      blocksCreated: state.blocks.length,
      parseMs: Math.round(parseMs * 100) / 100,
      maxChunkMs: Math.round(maxChunkMs * 100) / 100,
      chunks,
    },
  };
}

export function parsePlainTextToPasteBlocks(
  text: string,
  formats: string[] = ['text/plain'],
  sizeBytes?: number
): PasteParseResult {
  const t0 = performance.now();
  const state = createPlainState(text);
  while (state.i < state.lines.length) {
    stepPlainParser(state);
  }
  const parseMs = performance.now() - t0;
  return finalizePlainResult(
    state,
    formats,
    sizeBytes ?? (text || '').length,
    parseMs,
    parseMs,
    1
  );
}

// ---------------------------------------------------------------------------
// HTML clipboard parser (handles Evernote, Google Keep, Notion, Obsidian,
// Joplin, Word, Google Docs, and standard HTML checkboxes/nested lists)
// ---------------------------------------------------------------------------

const IGNORED_HTML_TAGS = new Set([
  'script',
  'style',
  'meta',
  'link',
  'button',
  'svg',
  'noscript',
  'template',
  'select',
  'textarea',
  'nav',
]);

function parseSafeHtmlRoot(html: string): HTMLElement | null {
  if (!html) return null;
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<en-todo\b([^>]*?)\/>/gi, '<en-todo$1></en-todo>');
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(cleaned, 'text/html');
    return doc.body;
  }
  if (typeof document !== 'undefined') {
    const tpl = document.createElement('template');
    tpl.innerHTML = cleaned;
    const div = document.createElement('div');
    div.appendChild(tpl.content.cloneNode(true));
    return div;
  }
  return null;
}

function isCheckboxInput(el: Element): el is HTMLInputElement {
  return (
    el.tagName.toLowerCase() === 'input' &&
    (el.getAttribute('type') || '').toLowerCase() === 'checkbox'
  );
}

function isAriaCheckbox(el: Element): boolean {
  return (el.getAttribute('role') || '').toLowerCase() === 'checkbox';
}

function isEvernoteTodo(el: Element): boolean {
  return el.tagName.toLowerCase() === 'en-todo';
}

function readCheckboxChecked(el: Element): boolean {
  if (isCheckboxInput(el)) {
    return el.checked || el.hasAttribute('checked');
  }
  if (isAriaCheckbox(el)) {
    return (el.getAttribute('aria-checked') || '').toLowerCase() === 'true';
  }
  if (isEvernoteTodo(el)) {
    return (el.getAttribute('checked') || '').toLowerCase() === 'true';
  }
  const dataChecked = (el.getAttribute('data-checked') || '').toLowerCase();
  if (dataChecked === 'true' || dataChecked === '1') return true;
  return false;
}

function findLeadingCheckboxControl(container: Element): Element | null {
  if (
    container.getAttribute('data-type') === 'taskItem' ||
    container.classList?.contains('task-list-item')
  ) {
    const nested = container.querySelector(
      'input[type="checkbox"], [role="checkbox"], en-todo'
    );
    if (nested) return nested;
    if (container.hasAttribute('data-checked')) return container;
  }

  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === 3 /* TEXT_NODE */) {
      if ((child.textContent || '').replace(/[\u200B\u00A0\s]/g, '').length > 0) {
        return null;
      }
      continue;
    }
    if (child.nodeType !== 1 /* ELEMENT_NODE */) continue;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (tag === 'ul' || tag === 'ol' || tag === 'pre' || tag === 'table') {
      return null;
    }
    if (isCheckboxInput(el) || isAriaCheckbox(el) || isEvernoteTodo(el)) {
      return el;
    }
    if (tag === 'p' || tag === 'div' || tag === 'label' || tag === 'span') {
      const inner = findLeadingCheckboxControl(el);
      if (inner) return inner;
      if ((el.textContent || '').replace(/[\u200B\u00A0\s]/g, '').length > 0) {
        return null;
      }
    } else {
      return null;
    }
  }
  return null;
}

function serializeHtmlInlineNode(node: Node, skipEl: Element | null): string {
  if (node === skipEl) return '';
  if (node.nodeType === 3 /* TEXT_NODE */) {
    return (node.textContent || '').replace(/\u200B/g, '');
  }
  if (node.nodeType !== 1 /* ELEMENT_NODE */) return '';
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (IGNORED_HTML_TAGS.has(tag)) return '';
  if (isCheckboxInput(el) || isEvernoteTodo(el)) return '';
  if (isAriaCheckbox(el) && !(el.textContent || '').trim()) return '';
  if (tag === 'br') return '\n';

  if (tag === 'span' && el.hasAttribute('data-inline-math')) {
    const tex = (el.getAttribute('data-inline-math') || '').trim();
    return tex ? `$${tex}$` : '';
  }
  if (el.classList?.contains('katex')) {
    const ann = el.querySelector('annotation[encoding="application/x-tex"]');
    const tex = (ann?.textContent || '').trim();
    if (tex) return `$${tex}$`;
  }

  let inner = Array.from(el.childNodes)
    .map((c) => serializeHtmlInlineNode(c, skipEl))
    .join('');
  if (!inner) return '';

  if (tag === 'strong' || tag === 'b') inner = `**${inner}**`;
  else if (tag === 'em' || tag === 'i') inner = `*${inner}*`;
  else if (tag === 'u') inner = `<u>${inner}</u>`;
  else if (tag === 's' || tag === 'strike' || tag === 'del') inner = `~~${inner}~~`;
  else if (tag === 'sup') inner = `<sup>${inner}</sup>`;
  else if (tag === 'sub') inner = `<sub>${inner}</sub>`;
  else if (tag === 'code') {
    if (inner.includes('\n') || inner.includes('`')) return inner;
    inner = `\`${inner}\``;
  } else if (tag === 'a') {
    const safeHref = sanitizeHref(el.getAttribute('href') || '');
    inner = safeHref ? `[${inner}](${safeHref})` : inner;
  } else {
    const fw = el.style?.fontWeight;
    if (fw && (fw === 'bold' || fw === 'bolder' || Number(fw) >= 600)) {
      inner = `**${inner}**`;
    }
    if (el.style?.fontStyle === 'italic') inner = `*${inner}*`;
    const td = `${el.style?.textDecoration || ''} ${el.style?.textDecorationLine || ''}`;
    if (td.includes('underline')) inner = `<u>${inner}</u>`;
    if (td.includes('line-through')) inner = `~~${inner}~~`;
  }

  const explicitBg = parseSafeEditorColorId(el.getAttribute('data-jl-bg'));
  const styleBg = parseCssColorToEditorColorId(el.style?.backgroundColor, 'bg');
  const resolvedBg = tag === 'mark' ? explicitBg ?? styleBg ?? 'yellow' : explicitBg ?? styleBg;
  if (resolvedBg) {
    inner =
      resolvedBg === 'yellow'
        ? `==${inner}==`
        : `<mark data-jl-bg="${resolvedBg}">${inner}</mark>`;
  }

  const explicitColor = parseSafeEditorColorId(el.getAttribute('data-jl-color'));
  const styleColor = parseCssColorToEditorColorId(el.style?.color, 'text');
  const resolvedColor = explicitColor ?? styleColor;
  const explicitFs = parseSafeFontSize(
    el.getAttribute('data-jl-fs') ? `${el.getAttribute('data-jl-fs')}px` : null
  );
  const styleFs = parseSafeFontSize(el.style?.fontSize);
  const resolvedFs = explicitFs ?? styleFs;

  if (resolvedColor !== null && resolvedFs !== null) {
    inner = `<span data-jl-color="${resolvedColor}" style="font-size:${resolvedFs}px">${inner}</span>`;
  } else if (resolvedColor !== null) {
    inner = `<span data-jl-color="${resolvedColor}">${inner}</span>`;
  } else if (resolvedFs !== null) {
    inner = `<span style="font-size:${resolvedFs}px">${inner}</span>`;
  }

  return inner;
}

function extractCodeLanguage(preEl: HTMLElement): string | undefined {
  const codeEl = preEl.querySelector('code');
  const cls = `${preEl.className || ''} ${codeEl?.className || ''}`;
  const m = /(?:language-|lang-)([a-zA-Z0-9_+#.-]+)/i.exec(cls);
  return m ? m[1].toLowerCase() : undefined;
}

function extractCodeText(el: HTMLElement): string {
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('button, svg, [aria-hidden="true"]').forEach((n) => n.remove());
  clone.querySelectorAll('br').forEach((br) => {
    br.replaceWith(br.ownerDocument.createTextNode('\n'));
  });
  return (clone.textContent || '')
    .replace(/\u200B/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/^\n+|\n+$/g, '');
}

const KNOWN_BLOCK_TAGS = new Set([
  'pre', 'table', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'blockquote', 'hr', 'p', 'div', 'li', 'section', 'article',
  'figure', 'aside', 'details', 'code-block', 'ms-code-block',
]);

export function parseHtmlToPasteBlocks(
  html: string,
  formats: string[] = ['text/html'],
  sizeBytes?: number
): PasteParseResult {
  const t0 = performance.now();
  const root = parseSafeHtmlRoot(html);
  const blocks: PasteBlock[] = [];
  const lineCounts = emptyLineCounts();
  let checkboxLinesFound = 0;
  let checklistItemsCreated = 0;
  let expenseItemsCreated = 0;
  let pendingExpenseRows: ExpenseChecklistRow[] | null = null;
  let pendingExpenseCurrency = '₹';

  const flushExpense = () => {
    if (!pendingExpenseRows || pendingExpenseRows.length === 0) return;
    blocks.push({
      type: 'expense',
      text: '',
      expenseCurrency: pendingExpenseCurrency,
      expenseRows: pendingExpenseRows,
    });
    pendingExpenseRows = null;
  };

  const pushTodoItem = (text: string, checked: boolean, indent: number) => {
    checkboxLinesFound += 1;
    lineCounts.checkbox += 1;
    const expense = detectExpenseChecklistLine(text);
    if (expense.isExpense) {
      if (!pendingExpenseRows) {
        pendingExpenseRows = [];
        pendingExpenseCurrency = expense.currency;
      }
      pendingExpenseRows.push({
        id: makeExpenseRowId(),
        text,
        checked,
      });
      expenseItemsCreated += 1;
      checklistItemsCreated += 1;
    } else {
      flushExpense();
      blocks.push({
        type: 'todo',
        checked,
        text,
        ...(indent > 0 ? { indent: Math.min(PASTE_MAX_INDENT, indent) } : {}),
      });
      checklistItemsCreated += 1;
    }
  };

  const pushClassifiedTextLine = (lineText: string, extraIndent = 0) => {
    const cls = classifyPlainLine(lineText);
    if (cls.kind === 'blank') return;
    if (cls.kind === 'todo') {
      pushTodoItem(cls.text, Boolean(cls.checked), Math.min(PASTE_MAX_INDENT, cls.indent + extraIndent));
      return;
    }
    flushExpense();
    if (cls.kind === 'bullet') {
      lineCounts.bullet += 1;
      blocks.push({
        type: 'bullet',
        text: cls.text,
        ...(cls.indent + extraIndent > 0
          ? { indent: Math.min(PASTE_MAX_INDENT, cls.indent + extraIndent) }
          : {}),
        ...(cls.bulletStyle && cls.bulletStyle !== 'disc' ? { listStyle: cls.bulletStyle } : {}),
      });
      return;
    }
    if (cls.kind === 'numbered') {
      lineCounts.numbered += 1;
      const prev = blocks[blocks.length - 1];
      const nextIndent = Math.min(PASTE_MAX_INDENT, cls.indent + extraIndent);
      const isNewRun = !prev || prev.type !== 'numbered' || (prev.indent ?? 0) !== nextIndent;
      blocks.push({
        type: 'numbered',
        text: cls.text,
        ...(nextIndent > 0 ? { indent: nextIndent } : {}),
        ...(cls.numberedStyle && cls.numberedStyle !== 'decimal'
          ? { listStyle: cls.numberedStyle }
          : {}),
        ...(isNewRun && cls.listStart && cls.listStart > 1 ? { listStart: cls.listStart } : {}),
      });
      return;
    }
    if (cls.kind === 'heading' && cls.headingLevel) {
      lineCounts.heading += 1;
      blocks.push({ type: `h${cls.headingLevel}` as PasteBlockType, text: cls.text });
      return;
    }
    if (cls.kind === 'divider') {
      lineCounts.divider += 1;
      blocks.push({ type: 'divider', text: '' });
      return;
    }
    if (cls.kind === 'quote') {
      lineCounts.quote += 1;
      blocks.push({ type: 'quote', text: cls.text });
      return;
    }
    lineCounts.paragraph += 1;
    blocks.push({ type: 'paragraph', text: lineText });
  };

  let inlineBuffer = '';
  const flushInline = () => {
    const cleaned = inlineBuffer.replace(/^\n+|\n+$/g, '');
    inlineBuffer = '';
    if (!cleaned.trim()) return;
    for (const line of cleaned.split('\n')) {
      if (line.trim()) {
        pushClassifiedTextLine(line, 0);
      }
    }
  };

  const extractList = (listEl: HTMLElement, isOrdered: boolean, depth: number) => {
    const clampedDepth = Math.min(PASTE_MAX_INDENT, depth);
    const startAttr = isOrdered ? Number(listEl.getAttribute('start') || '1') : 1;
    let firstOrderedPending = isOrdered && Number.isFinite(startAttr) && startAttr > 1;
    const isTaskList =
      listEl.getAttribute('data-type') === 'taskList' ||
      listEl.classList?.contains('task-list');

    for (const li of Array.from(listEl.children)) {
      if (li.tagName.toLowerCase() !== 'li') continue;
      const checkboxEl = findLeadingCheckboxControl(li);
      const inlineNodes: Node[] = [];
      const nestedBlocks: HTMLElement[] = [];

      for (const child of Array.from(li.childNodes)) {
        if (child === checkboxEl) continue;
        if (child.nodeType === 1 /* ELEMENT_NODE */) {
          const cEl = child as HTMLElement;
          const cTag = cEl.tagName.toLowerCase();
          if (
            cTag === 'ul' ||
            cTag === 'ol' ||
            cTag === 'pre' ||
            cTag === 'table' ||
            cTag === 'blockquote' ||
            cTag === 'code-block' ||
            cTag === 'ms-code-block'
          ) {
            nestedBlocks.push(cEl);
            continue;
          }
          if (
            cEl.querySelector?.('ul, ol, pre, table, blockquote, code-block, ms-code-block')
          ) {
            nestedBlocks.push(cEl);
            continue;
          }
          if (cTag === 'p' || cTag === 'div' || cTag === 'label') {
            for (const n of Array.from(cEl.childNodes)) {
              if (n !== checkboxEl) inlineNodes.push(n);
            }
            continue;
          }
        }
        inlineNodes.push(child);
      }

      const rawText = inlineNodes
        .map((n) => serializeHtmlInlineNode(n, checkboxEl))
        .join('')
        .replace(/^\n+|\n+$/g, '')
        .replace(/\u00A0/g, ' ')
        .trim();

      if (checkboxEl) {
        const checked = readCheckboxChecked(checkboxEl);
        pushTodoItem(rawText, checked, clampedDepth);
      } else if (rawText) {
        // Also detect checkbox glyphs / [ ] / ( ) inside <li> (Google Keep, Docs, Word, Obsidian)
        const cls = classifyPlainLine(rawText);
        if (cls.kind === 'todo') {
          pushTodoItem(
            cls.text,
            Boolean(cls.checked),
            Math.min(PASTE_MAX_INDENT, clampedDepth + cls.indent)
          );
        } else if (isTaskList && li.hasAttribute('data-checked')) {
          pushTodoItem(rawText, readCheckboxChecked(li), clampedDepth);
        } else {
          flushExpense();
          if (isOrdered) {
            lineCounts.numbered += 1;
            const listStart = firstOrderedPending ? startAttr : undefined;
            firstOrderedPending = false;
            blocks.push({
              type: 'numbered',
              text: rawText,
              ...(clampedDepth > 0 ? { indent: clampedDepth } : {}),
              ...(listStart ? { listStart } : {}),
            });
          } else {
            lineCounts.bullet += 1;
            blocks.push({
              type: 'bullet',
              text: rawText,
              ...(clampedDepth > 0 ? { indent: clampedDepth } : {}),
            });
          }
        }
      }

      for (const nested of nestedBlocks) {
        const nTag = nested.tagName.toLowerCase();
        if (nTag === 'ul' || nTag === 'ol') {
          extractList(nested, nTag === 'ol', clampedDepth + 1);
        } else {
          walkNode(nested, clampedDepth + 1);
        }
      }
    }
  };

  const hasBlockDescendant = (el: HTMLElement): boolean => {
    return Array.from(el.querySelectorAll('*')).some((d) =>
      KNOWN_BLOCK_TAGS.has(d.tagName.toLowerCase())
    );
  };

  const walkNode = (parent: Node, depth = 0) => {
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === 3 /* TEXT_NODE */) {
        const txt = (child.textContent || '').replace(/\u200B/g, '');
        if (txt.trim() || inlineBuffer) inlineBuffer += txt;
        continue;
      }
      if (child.nodeType !== 1 /* ELEMENT_NODE */) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (IGNORED_HTML_TAGS.has(tag)) continue;

      // Evernote / standalone checkbox line inside <div> or <p>
      if (tag === 'en-todo') {
        flushInline();
        const checked = readCheckboxChecked(el);
        // Gather sibling inline nodes on the same line until next <br> or block element
        pushTodoItem('', checked, depth);
        continue;
      }

      if (
        (tag === 'code-block' || tag === 'ms-code-block' || tag === 'figure' || el.classList?.contains('code-block')) &&
        el.querySelector('pre')
      ) {
        flushInline();
        flushExpense();
        const preEl = el.querySelector('pre') as HTMLElement;
        const lang = extractCodeLanguage(preEl);
        lineCounts.codeFence += 1;
        blocks.push({
          type: 'code',
          text: extractCodeText(preEl),
          ...(lang ? { language: lang } : {}),
        });
        continue;
      }

      if (tag === 'pre') {
        flushInline();
        flushExpense();
        const lang = extractCodeLanguage(el);
        lineCounts.codeFence += 1;
        blocks.push({
          type: 'code',
          text: extractCodeText(el),
          ...(lang ? { language: lang } : {}),
        });
        continue;
      }

      if (tag === 'hr') {
        flushInline();
        flushExpense();
        lineCounts.divider += 1;
        blocks.push({ type: 'divider', text: '' });
        continue;
      }

      if (/^h[1-6]$/.test(tag)) {
        flushInline();
        flushExpense();
        const text = Array.from(el.childNodes)
          .map((c) => serializeHtmlInlineNode(c, null))
          .join('')
          .replace(/\n+/g, ' ')
          .trim();
        if (text) {
          lineCounts.heading += 1;
          blocks.push({ type: tag as PasteBlockType, text });
        }
        continue;
      }

      if (tag === 'ul' || tag === 'ol') {
        flushInline();
        extractList(el, tag === 'ol', depth);
        continue;
      }

      if (tag === 'table') {
        flushInline();
        flushExpense();
        const rows: string[][] = [];
        for (const tr of Array.from(el.querySelectorAll('tr'))) {
          const cells = Array.from(tr.querySelectorAll('th, td')).map((cell) =>
            Array.from(cell.childNodes)
              .map((c) => serializeHtmlInlineNode(c, null))
              .join('')
              .trim()
          );
          if (cells.length > 0) rows.push(cells);
        }
        if (rows.length > 0) {
          const maxCols = Math.max(...rows.map((r) => r.length), 1);
          lineCounts.table += rows.length;
          blocks.push({
            type: 'table',
            text: '',
            rows: rows.map((r) =>
              r.length < maxCols ? [...r, ...Array(maxCols - r.length).fill('')] : r
            ),
          });
        }
        continue;
      }

      if (tag === 'blockquote') {
        flushInline();
        flushExpense();
        const text = Array.from(el.childNodes)
          .map((c) => serializeHtmlInlineNode(c, null))
          .join('')
          .trim();
        if (text) {
          lineCounts.quote += 1;
          blocks.push({ type: 'quote', text });
        }
        continue;
      }

      if (tag === 'p' || tag === 'div' || tag === 'li' || tag === 'section' || tag === 'article' || tag === 'aside' || tag === 'details') {
        const leadingCtrl = findLeadingCheckboxControl(el);
        if (leadingCtrl && !hasBlockDescendant(el)) {
          flushInline();
          const checked = readCheckboxChecked(leadingCtrl);
          const text = Array.from(el.childNodes)
            .map((c) => serializeHtmlInlineNode(c, leadingCtrl))
            .join('')
            .replace(/^\n+|\n+$/g, '')
            .replace(/\u00A0/g, ' ')
            .trim();
          pushTodoItem(text, checked, depth);
          continue;
        }
        if (hasBlockDescendant(el)) {
          flushInline();
          walkNode(el, depth);
          flushInline();
          continue;
        }
        flushInline();
        const rawText = Array.from(el.childNodes)
          .map((c) => serializeHtmlInlineNode(c, null))
          .join('')
          .replace(/^\n+|\n+$/g, '');
        if (rawText.trim()) {
          for (const line of rawText.split('\n')) {
            if (line.trim()) pushClassifiedTextLine(line, depth);
          }
        }
        continue;
      }

      // Inline fallback
      inlineBuffer += serializeHtmlInlineNode(el, null);
    }
  };

  if (root) {
    walkNode(root, 0);
  }
  flushInline();
  flushExpense();
  stripLinkMarkersFromPasteBlocks(blocks);

  const parseMs = performance.now() - t0;
  lineCounts.total = blocks.length;
  return {
    blocks,
    source: blocks.length > 0 ? 'html' : 'empty',
    stats: {
      formats,
      sizeBytes: sizeBytes ?? (html || '').length,
      lineCounts,
      checkboxLinesFound,
      checklistItemsCreated,
      expenseItemsCreated,
      blocksCreated: blocks.length,
      parseMs: Math.round(parseMs * 100) / 100,
      maxChunkMs: Math.round(parseMs * 100) / 100,
      chunks: 1,
    },
  };
}

export function parseClipboardPayload(
  payload: ClipboardPastePayload
): PasteParseResult {
  const plain = payload.plain || '';
  const html = payload.html || '';
  const formats: string[] = [];
  if (plain) formats.push('text/plain');
  if (html) formats.push('text/html');
  const sizeBytes = plain.length + html.length;

  const hasRichHtml = Boolean(html) && htmlHasRichStructure(html);
  const hasMdPlain = Boolean(plain) && looksLikeStructuredText(plain);

  if (html && (payload.preferHtml || (hasRichHtml && !hasMdPlain) || hasRichHtml)) {
    const htmlRes = parseHtmlToPasteBlocks(html, formats, sizeBytes);
    if (htmlRes.blocks.length > 0) {
      return htmlRes;
    }
  }
  if (plain) {
    return parsePlainTextToPasteBlocks(plain, formats, sizeBytes);
  }
  if (html) {
    return parseHtmlToPasteBlocks(html, formats, sizeBytes);
  }
  return {
    blocks: [],
    source: 'empty',
    stats: {
      formats: [],
      sizeBytes: 0,
      lineCounts: emptyLineCounts(),
      checkboxLinesFound: 0,
      checklistItemsCreated: 0,
      expenseItemsCreated: 0,
      blocksCreated: 0,
      parseMs: 0,
      maxChunkMs: 0,
      chunks: 0,
    },
  };
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      const done = () => resolve();
      const tid = window.setTimeout(done, 8);
      window.requestAnimationFrame(() => {
        window.clearTimeout(tid);
        done();
      });
      return;
    }
    setTimeout(resolve, 0);
  });
}

export interface AsyncParseOptions {
  sliceBudgetMs?: number;
  maxLinesPerSlice?: number;
  onProgress?: (fraction: number, blocksSoFar: number) => void;
  signal?: { cancelled: boolean };
}

/**
 * Time-sliced clipboard parser. For payloads > 20 KB (or plain text > 180 lines),
 * parses in short slices (<= 2.5ms dev budget, <= 15ms at 6x slow-CPU) yielding between chunks
 * so typing, scrolling, and Escape stay responsive.
 */
export async function parseClipboardPayloadAsync(
  payload: ClipboardPastePayload,
  opts?: AsyncParseOptions
): Promise<PasteParseResult> {
  const plain = payload.plain || '';
  const html = payload.html || '';
  const formats: string[] = [];
  if (plain) formats.push('text/plain');
  if (html) formats.push('text/html');
  const sizeBytes = plain.length + html.length;
  const hasRichHtml = Boolean(html) && htmlHasRichStructure(html);

  // Small payloads or rich HTML parse synchronously in one shot
  if (hasRichHtml || !plain || sizeBytes <= ASYNC_PASTE_THRESHOLD_BYTES) {
    return parseClipboardPayload(payload);
  }

  const sliceBudgetMs = opts?.sliceBudgetMs ?? PASTE_PARSE_SLICE_BUDGET_MS;
  const maxLinesPerSlice = opts?.maxLinesPerSlice ?? PASTE_PARSE_SLICE_MAX_LINES;
  const state = createPlainState(plain);
  const overallStart = performance.now();
  let maxChunkMs = 0;
  let chunks = 0;

  while (state.i < state.lines.length) {
    if (opts?.signal?.cancelled) break;
    const chunkStart = performance.now();
    let linesInSlice = 0;
    while (state.i < state.lines.length && linesInSlice < maxLinesPerSlice) {
      stepPlainParser(state);
      linesInSlice += 1;
      if (linesInSlice >= 24 && performance.now() - chunkStart >= sliceBudgetMs) {
        break;
      }
    }
    const chunkMs = performance.now() - chunkStart;
    if (chunkMs > maxChunkMs) maxChunkMs = chunkMs;
    chunks += 1;
    opts?.onProgress?.(
      state.lines.length > 0 ? state.i / state.lines.length : 1,
      state.blocks.length
    );
    if (state.i < state.lines.length) {
      await yieldToEventLoop();
    }
  }

  const totalMs = performance.now() - overallStart;
  return finalizePlainResult(state, formats, sizeBytes, totalMs, maxChunkMs, chunks);
}
