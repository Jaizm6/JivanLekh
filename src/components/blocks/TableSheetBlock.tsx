import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { formatDate, formatDateTime } from '../../lib/dateFormat';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowDownAZ,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpZA,
  Bold,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Columns3,
  Copy,
  Download,
  Grid3X3,
  Maximize2,
  Minimize2,
  MoreVertical,
  PaintBucket,
  Plus,
  Rows3,
  Sigma,
  Sparkles,
  Table2,
  Trash2,
} from 'lucide-react';
import { TooltipHint } from '../TooltipHint';
import { markdownInlineToSafeHtml } from '../../lib/inlineRichText';
import { CustomColorCodeButton } from '../ui/CustomColorCodeButton';

export type TableColAlign = 'left' | 'center' | 'right';
export type TableSummaryFn = 'none' | 'sum' | 'avg' | 'count' | 'min' | 'max';

export interface TableSheetMeta {
  colAligns?: TableColAlign[];
  colWidths?: number[];
  hasHeaderRow?: boolean;
  hasHeaderCol?: boolean;
  striped?: boolean;
  sheetMode?: boolean;
  toolbarMinimized?: boolean;
  summaryRow?: TableSummaryFn[];
  cellBg?: Record<string, string>;
  cellColor?: Record<string, string>;
  cellBold?: Record<string, boolean>;
}

interface TableSheetBlockProps {
  rows: string[][];
  meta?: TableSheetMeta;
  readOnly?: boolean;
  onChange: (nextRows: string[][], nextMeta: TableSheetMeta) => void;
}

export const CELL_BG_PALETTE: {
  id: string;
  label: string;
  swatchClass: string;
  cellClass: string;
}[] = [
  {
    id: 'default',
    label: 'Default',
    swatchClass: 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600',
    cellClass: '',
  },
  {
    id: 'gray',
    label: 'Gray',
    swatchClass: 'bg-slate-200 dark:bg-slate-700',
    cellClass: 'bg-slate-100/90 dark:bg-slate-800/80',
  },
  {
    id: 'red',
    label: 'Rose',
    swatchClass: 'bg-rose-300 dark:bg-rose-700',
    cellClass: 'bg-rose-50/90 dark:bg-rose-950/45',
  },
  {
    id: 'orange',
    label: 'Amber',
    swatchClass: 'bg-amber-300 dark:bg-amber-700',
    cellClass: 'bg-amber-50/90 dark:bg-amber-950/45',
  },
  {
    id: 'yellow',
    label: 'Yellow',
    swatchClass: 'bg-yellow-300 dark:bg-yellow-600',
    cellClass: 'bg-yellow-50/90 dark:bg-yellow-950/40',
  },
  {
    id: 'green',
    label: 'Emerald',
    swatchClass: 'bg-emerald-300 dark:bg-emerald-700',
    cellClass: 'bg-emerald-50/90 dark:bg-emerald-950/45',
  },
  {
    id: 'teal',
    label: 'Teal',
    swatchClass: 'bg-teal-300 dark:bg-teal-700',
    cellClass: 'bg-teal-50/90 dark:bg-teal-950/45',
  },
  {
    id: 'blue',
    label: 'Sky',
    swatchClass: 'bg-sky-300 dark:bg-sky-700',
    cellClass: 'bg-sky-50/90 dark:bg-sky-950/45',
  },
  {
    id: 'purple',
    label: 'Violet',
    swatchClass: 'bg-violet-300 dark:bg-violet-700',
    cellClass: 'bg-violet-50/90 dark:bg-violet-950/45',
  },
  {
    id: 'pink',
    label: 'Pink',
    swatchClass: 'bg-pink-300 dark:bg-pink-700',
    cellClass: 'bg-pink-50/90 dark:bg-pink-950/45',
  },
];

export const CELL_TEXT_PALETTE: {
  id: string;
  label: string;
  swatchClass: string;
  textClass: string;
}[] = [
  {
    id: 'default',
    label: 'Default',
    swatchClass: 'bg-slate-800 dark:bg-slate-200',
    textClass: '',
  },
  {
    id: 'gray',
    label: 'Muted',
    swatchClass: 'bg-slate-500',
    textClass: 'text-slate-500 dark:text-slate-400',
  },
  {
    id: 'red',
    label: 'Red',
    swatchClass: 'bg-rose-600',
    textClass: 'text-rose-600 dark:text-rose-400',
  },
  {
    id: 'orange',
    label: 'Orange',
    swatchClass: 'bg-amber-600',
    textClass: 'text-amber-700 dark:text-amber-300',
  },
  {
    id: 'green',
    label: 'Green',
    swatchClass: 'bg-emerald-600',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  {
    id: 'blue',
    label: 'Blue',
    swatchClass: 'bg-sky-600',
    textClass: 'text-sky-700 dark:text-sky-300',
  },
  {
    id: 'purple',
    label: 'Purple',
    swatchClass: 'bg-violet-600',
    textClass: 'text-violet-700 dark:text-violet-300',
  },
];

const CELL_BG_CLASS_MAP: Record<string, string> = Object.fromEntries(
  CELL_BG_PALETTE.map((item) => [item.id, item.cellClass])
);

const CELL_TEXT_CLASS_MAP: Record<string, string> = Object.fromEntries(
  CELL_TEXT_PALETTE.map((item) => [item.id, item.textClass])
);

const FORMULA_REF_RING_CLASSES = [
  'ring-2 ring-inset ring-sky-500/80 bg-sky-50/35 dark:bg-sky-950/25',
  'ring-2 ring-inset ring-amber-500/80 bg-amber-50/35 dark:bg-amber-950/25',
  'ring-2 ring-inset ring-violet-500/80 bg-violet-50/35 dark:bg-violet-950/25',
  'ring-2 ring-inset ring-rose-500/80 bg-rose-50/35 dark:bg-rose-950/25',
] as const;

const DEFAULT_TABLE_ROWS: string[][] = [
  ['Column 1', 'Column 2', 'Column 3'],
  ['', '', ''],
];

const EMPTY_STRING_ARRAY: string[] = [];
const EMPTY_ALIGN_ARRAY: TableColAlign[] = [];
const EMPTY_NUM_ARRAY: number[] = [];
const EMPTY_SUMMARY_ARRAY: TableSummaryFn[] = [];
const EMPTY_RECORD_STR: Record<string, string> = {};
const EMPTY_RECORD_BOOL: Record<string, boolean> = {};

function colIndexToLetter(index: number): string {
  let n = index + 1;
  let str = '';
  while (n > 0) {
    n -= 1;
    str = String.fromCharCode(65 + (n % 26)) + str;
    n = Math.floor(n / 26);
  }
  return str;
}

function letterToColIndex(letters: string): number {
  let col = 0;
  const up = letters.toUpperCase();
  for (let i = 0; i < up.length; i++) {
    col = col * 26 + (up.charCodeAt(i) - 64);
  }
  return col - 1;
}

function parseNumericCell(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[₹$€£¥,\s]/g, '')
    .replace(/%$/, '')
    .trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function formatComputedNumber(num: number): string {
  if (!Number.isFinite(num)) return 'ERR';
  return Number.isInteger(num)
    ? num.toLocaleString()
    : Number(num.toFixed(2)).toLocaleString();
}

export interface ExcelFunctionDef {
  name: string;
  signature: string;
  desc: string;
  insert: string;
}

export const EXCEL_FUNCTION_CATALOG: ExcelFunctionDef[] = [
  { name: 'SUM', signature: 'SUM(num1, num2, ...)', desc: 'Add cells, ranges, or expressions', insert: 'SUM(' },
  { name: 'AVERAGE', signature: 'AVERAGE(val1, val2, ...)', desc: 'Arithmetic mean (alias AVG)', insert: 'AVERAGE(' },
  { name: 'COUNT', signature: 'COUNT(range)', desc: 'Count numeric cells', insert: 'COUNT(' },
  { name: 'COUNTA', signature: 'COUNTA(range)', desc: 'Count non-empty cells', insert: 'COUNTA(' },
  { name: 'MIN', signature: 'MIN(range)', desc: 'Smallest numeric value', insert: 'MIN(' },
  { name: 'MAX', signature: 'MAX(range)', desc: 'Largest numeric value', insert: 'MAX(' },
  { name: 'MEDIAN', signature: 'MEDIAN(range)', desc: 'Middle numeric value', insert: 'MEDIAN(' },
  { name: 'PRODUCT', signature: 'PRODUCT(range)', desc: 'Multiply values together', insert: 'PRODUCT(' },
  { name: 'IF', signature: 'IF(cond, true_val, false_val)', desc: 'Conditional branch', insert: 'IF(' },
  { name: 'SUMIF', signature: 'SUMIF(range, criteria, [sum_range])', desc: 'Sum matching condition', insert: 'SUMIF(' },
  { name: 'COUNTIF', signature: 'COUNTIF(range, criteria)', desc: 'Count matching condition', insert: 'COUNTIF(' },
  { name: 'ROUND', signature: 'ROUND(number, digits)', desc: 'Round to N decimal places', insert: 'ROUND(' },
  { name: 'ABS', signature: 'ABS(number)', desc: 'Absolute value', insert: 'ABS(' },
  { name: 'SQRT', signature: 'SQRT(number)', desc: 'Square root', insert: 'SQRT(' },
  { name: 'POWER', signature: 'POWER(base, exp)', desc: 'Exponentiation (or ^)', insert: 'POWER(' },
  { name: 'MOD', signature: 'MOD(num, divisor)', desc: 'Division remainder', insert: 'MOD(' },
  { name: 'IFERROR', signature: 'IFERROR(value, fallback)', desc: 'Catch #ERR / #DIV/0!', insert: 'IFERROR(' },
  { name: 'CONCAT', signature: 'CONCAT(a, b, ...)', desc: 'Join text values', insert: 'CONCAT(' },
  { name: 'LEN', signature: 'LEN(text)', desc: 'Text character length', insert: 'LEN(' },
  { name: 'TODAY', signature: 'TODAY()', desc: 'Current date', insert: 'TODAY()' },
];

export interface FormulaRefHighlight {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  colorIdx: number;
  token: string;
}

export function extractFormulaRefs(
  formula: string,
  rowCount: number,
  colCount: number
): FormulaRefHighlight[] {
  if (!formula.trim().startsWith('=')) return [];
  const results: FormulaRefHighlight[] = [];
  // Strip quoted strings so identifiers inside quotes aren't highlighted
  const cleaned = formula.replace(/"[^"]*"/g, (m) => ' '.repeat(m.length));
  const rx = /\$?([A-Za-z]{1,3})\$?(\d+)(?:\s*:\s*\$?([A-Za-z]{1,3})\$?(\d+))?/g;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = rx.exec(cleaned)) !== null) {
    const c1 = letterToColIndex(match[1]);
    const r1 = parseInt(match[2], 10) - 1;
    const c2 = match[3] ? letterToColIndex(match[3]) : c1;
    const r2 = match[4] ? parseInt(match[4], 10) - 1 : r1;
    if (
      r1 >= 0 &&
      c1 >= 0 &&
      r1 < rowCount &&
      c1 < colCount &&
      r2 >= 0 &&
      c2 >= 0
    ) {
      results.push({
        r1: Math.min(r1, r2),
        c1: Math.min(c1, c2),
        r2: Math.min(rowCount - 1, Math.max(r1, r2)),
        c2: Math.min(colCount - 1, Math.max(c1, c2)),
        colorIdx: idx % 4,
        token: match[0],
      });
      idx++;
    }
  }
  return results;
}

type FormulaShiftTransform =
  | { kind: 'insertRow'; idx: number }
  | { kind: 'deleteRow'; idx: number }
  | { kind: 'moveRow'; from: number; to: number }
  | { kind: 'duplicateRow'; idx: number; isClonedRow?: boolean }
  | { kind: 'insertCol'; idx: number }
  | { kind: 'deleteCol'; idx: number }
  | { kind: 'moveCol'; from: number; to: number }
  | { kind: 'clampBounds'; maxRows: number; maxCols: number }
  | { kind: 'permuteRows'; rowMap: Map<number, number> };

function shiftSingleCoord(
  r: number,
  c: number,
  tx: FormulaShiftTransform
): { r: number; c: number } | null {
  switch (tx.kind) {
    case 'insertRow':
      return { r: r >= tx.idx ? r + 1 : r, c };
    case 'deleteRow':
      return r === tx.idx ? null : { r: r > tx.idx ? r - 1 : r, c };
    case 'moveRow':
      return {
        r: r === tx.from ? tx.to : r === tx.to ? tx.from : r,
        c,
      };
    case 'duplicateRow':
      return {
        r: tx.isClonedRow
          ? r >= tx.idx
            ? r + 1
            : r
          : r > tx.idx
            ? r + 1
            : r,
        c,
      };
    case 'insertCol':
      return { r, c: c >= tx.idx ? c + 1 : c };
    case 'deleteCol':
      return c === tx.idx ? null : { r, c: c > tx.idx ? c - 1 : c };
    case 'moveCol':
      return {
        r,
        c: c === tx.from ? tx.to : c === tx.to ? tx.from : c,
      };
    case 'clampBounds':
      return r >= tx.maxRows || c >= tx.maxCols ? null : { r, c };
    case 'permuteRows':
      return { r: tx.rowMap.get(r) ?? r, c };
  }
}

function shiftRangeCoords(
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  tx: FormulaShiftTransform
): { r1: number; c1: number; r2: number; c2: number } | null {
  const loR = Math.min(r1, r2);
  const hiR = Math.max(r1, r2);
  const loC = Math.min(c1, c2);
  const hiC = Math.max(c1, c2);

  let nLoR = loR;
  let nHiR = hiR;
  let nLoC = loC;
  let nHiC = hiC;

  switch (tx.kind) {
    case 'insertRow': {
      if (tx.idx <= loR) {
        nLoR = loR + 1;
        nHiR = hiR + 1;
      } else if (tx.idx <= hiR) {
        nHiR = hiR + 1;
      }
      break;
    }
    case 'deleteRow': {
      if (tx.idx < loR) {
        nLoR = loR - 1;
        nHiR = hiR - 1;
      } else if (tx.idx <= hiR) {
        if (loR === hiR) return null;
        nHiR = hiR - 1;
      }
      break;
    }
    case 'moveRow': {
      const fromIn = tx.from >= loR && tx.from <= hiR;
      const toIn = tx.to >= loR && tx.to <= hiR;
      if (fromIn === toIn) {
        // Both inside or both outside: bounds stay intact
      } else if (loR === hiR) {
        const nr = loR === tx.from ? tx.to : tx.to === loR ? tx.from : loR;
        nLoR = nr;
        nHiR = nr;
      } else {
        const m1 = loR === tx.from ? tx.to : loR === tx.to ? tx.from : loR;
        const m2 = hiR === tx.from ? tx.to : hiR === tx.to ? tx.from : hiR;
        nLoR = Math.min(m1, m2);
        nHiR = Math.max(m1, m2);
      }
      break;
    }
    case 'duplicateRow': {
      const insIdx = tx.isClonedRow ? tx.idx : tx.idx + 1;
      if (insIdx <= loR) {
        nLoR = loR + 1;
        nHiR = hiR + 1;
      } else if (insIdx <= hiR) {
        nHiR = hiR + 1;
      }
      break;
    }
    case 'insertCol': {
      if (tx.idx <= loC) {
        nLoC = loC + 1;
        nHiC = hiC + 1;
      } else if (tx.idx <= hiC) {
        nHiC = hiC + 1;
      }
      break;
    }
    case 'deleteCol': {
      if (tx.idx < loC) {
        nLoC = loC - 1;
        nHiC = hiC - 1;
      } else if (tx.idx <= hiC) {
        if (loC === hiC) return null;
        nHiC = hiC - 1;
      }
      break;
    }
    case 'moveCol': {
      const fromIn = tx.from >= loC && tx.from <= hiC;
      const toIn = tx.to >= loC && tx.to <= hiC;
      if (fromIn === toIn) {
        // Both inside or both outside: bounds stay intact
      } else if (loC === hiC) {
        const nc = loC === tx.from ? tx.to : tx.to === loC ? tx.from : loC;
        nLoC = nc;
        nHiC = nc;
      } else {
        const m1 = loC === tx.from ? tx.to : loC === tx.to ? tx.from : loC;
        const m2 = hiC === tx.from ? tx.to : hiC === tx.to ? tx.from : hiC;
        nLoC = Math.min(m1, m2);
        nHiC = Math.max(m1, m2);
      }
      break;
    }
    case 'clampBounds': {
      if (loR >= tx.maxRows || loC >= tx.maxCols) return null;
      nHiR = Math.min(hiR, tx.maxRows - 1);
      nHiC = Math.min(hiC, tx.maxCols - 1);
      break;
    }
    case 'permuteRows': {
      if (loR === hiR) {
        const nr = tx.rowMap.get(loR) ?? loR;
        nLoR = nr;
        nHiR = nr;
      }
      // Multi-row ranges retain their span across sorted block
      break;
    }
  }

  return r1 <= r2
    ? {
        r1: nLoR,
        r2: nHiR,
        c1: c1 <= c2 ? nLoC : nHiC,
        c2: c1 <= c2 ? nHiC : nLoC,
      }
    : {
        r1: nHiR,
        r2: nLoR,
        c1: c1 <= c2 ? nLoC : nHiC,
        c2: c1 <= c2 ? nHiC : nLoC,
      };
}

function rewriteFormulaRefs(
  formula: string,
  tx: FormulaShiftTransform
): string {
  if (!formula || !formula.trimStart().startsWith('=')) return formula;
  let out = '';
  let i = 0;
  const len = formula.length;

  while (i < len) {
    const ch = formula[i];
    // Preserve string literals verbatim
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < len && formula[j] !== quote) {
        if (formula[j] === '\\' && j + 1 < len) j += 2;
        else j++;
      }
      if (j < len) j++;
      out += formula.slice(i, j);
      i = j;
      continue;
    }

    const prevCh = i > 0 ? formula[i - 1] : '';
    const isBoundaryBefore = !prevCh || !/[A-Za-z0-9_.]/.test(prevCh);

    if (isBoundaryBefore && (ch === '$' || /[A-Za-z]/.test(ch))) {
      const rest = formula.slice(i);
      // 1) Try range token: A1:B5
      const rangeMatch =
        /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)(\s*:\s*)(\$?)([A-Za-z]{1,3})(\$?)(\d+)/.exec(
          rest
        );
      if (rangeMatch) {
        const after = formula.slice(i + rangeMatch[0].length);
        const afterCh = after[0] || '';
        const looksLikeCallOrIdent =
          /[A-Za-z0-9_]/.test(afterCh) || /^\s*\(/.test(after);
        const c1 = letterToColIndex(rangeMatch[2]);
        const r1 = parseInt(rangeMatch[4], 10) - 1;
        const c2 = letterToColIndex(rangeMatch[7]);
        const r2 = parseInt(rangeMatch[9], 10) - 1;
        if (
          !looksLikeCallOrIdent &&
          c1 >= 0 &&
          c1 < 702 &&
          r1 >= 0 &&
          c2 >= 0 &&
          c2 < 702 &&
          r2 >= 0
        ) {
          const mapped = shiftRangeCoords(r1, c1, r2, c2, tx);
          if (!mapped) {
            out += '#REF!';
          } else {
            out += `${rangeMatch[1]}${colIndexToLetter(mapped.c1)}${rangeMatch[3]}${
              mapped.r1 + 1
            }${rangeMatch[5]}${rangeMatch[6]}${colIndexToLetter(mapped.c2)}${
              rangeMatch[8]
            }${mapped.r2 + 1}`;
          }
          i += rangeMatch[0].length;
          continue;
        }
      }

      // 2) Try single cell token: C2 / $C$2
      const cellMatch = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)/.exec(rest);
      if (cellMatch) {
        const after = formula.slice(i + cellMatch[0].length);
        const afterCh = after[0] || '';
        const looksLikeCallOrIdent =
          /[A-Za-z0-9_:]/.test(afterCh) || /^\s*\(/.test(after);
        const c = letterToColIndex(cellMatch[2]);
        const r = parseInt(cellMatch[4], 10) - 1;
        if (!looksLikeCallOrIdent && c >= 0 && c < 702 && r >= 0) {
          const mapped = shiftSingleCoord(r, c, tx);
          if (!mapped) {
            out += '#REF!';
          } else {
            out += `${cellMatch[1]}${colIndexToLetter(mapped.c)}${cellMatch[3]}${
              mapped.r + 1
            }`;
          }
          i += cellMatch[0].length;
          continue;
        }
      }
    }

    out += ch;
    i++;
  }

  return out;
}

function rewriteRowsFormulas(
  rows: string[][],
  tx: FormulaShiftTransform
): string[][] {
  let changed = false;
  const next = rows.map((row) => {
    let rowChanged = false;
    const mappedRow = row.map((cell) => {
      if (!cell || !cell.trimStart().startsWith('=')) return cell;
      const updated = rewriteFormulaRefs(cell, tx);
      if (updated !== cell) rowChanged = true;
      return updated;
    });
    if (rowChanged) changed = true;
    return rowChanged ? mappedRow : row;
  });
  return changed ? next : rows;
}

type ExcelScalar = number | string | boolean | null;
type ExcelArgVal =
  | { kind: 'scalar'; val: ExcelScalar }
  | { kind: 'range'; cells: { r: number; c: number; val: ExcelScalar }[] };

class FormulaEvalError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

function toExcelNumber(val: ExcelScalar): number {
  if (val === null || val === '') return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'boolean') return val ? 1 : 0;
  const parsed = parseNumericCell(val);
  if (parsed !== null) return parsed;
  throw new FormulaEvalError('#VALUE!');
}

function toExcelBool(val: ExcelScalar): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (val === null || val === '') return false;
  const up = val.trim().toUpperCase();
  if (up === 'TRUE') return true;
  if (up === 'FALSE') return false;
  const n = parseNumericCell(val);
  if (n !== null) return n !== 0;
  return Boolean(val);
}

function toExcelString(val: ExcelScalar): string {
  if (val === null) return '';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') return String(val);
  return val;
}

function matchesExcelCriteria(cellVal: ExcelScalar, criteriaRaw: ExcelScalar): boolean {
  const crit = toExcelString(criteriaRaw).trim();
  const cmpMatch = /^(<=|>=|<>|!=|<|>|=)(.*)$/.exec(crit);
  if (cmpMatch) {
    const op = cmpMatch[1];
    const rhsStr = cmpMatch[2].trim();
    const rhsNum = parseNumericCell(rhsStr);
    const lhsNum =
      typeof cellVal === 'number'
        ? cellVal
        : typeof cellVal === 'string'
          ? parseNumericCell(cellVal)
          : null;
    if (rhsNum !== null && lhsNum !== null) {
      if (op === '<') return lhsNum < rhsNum;
      if (op === '<=') return lhsNum <= rhsNum;
      if (op === '>') return lhsNum > rhsNum;
      if (op === '>=') return lhsNum >= rhsNum;
      if (op === '<>' || op === '!=') return lhsNum !== rhsNum;
      if (op === '=') return lhsNum === rhsNum;
    }
    const lhsS = toExcelString(cellVal).toLowerCase();
    const rhsS = rhsStr.toLowerCase();
    if (op === '<>' || op === '!=') return lhsS !== rhsS;
    if (op === '=') return lhsS === rhsS;
    if (op === '<') return lhsS < rhsS;
    if (op === '<=') return lhsS <= rhsS;
    if (op === '>') return lhsS > rhsS;
    if (op === '>=') return lhsS >= rhsS;
  }
  const critNum = typeof criteriaRaw === 'number' ? criteriaRaw : parseNumericCell(crit);
  const cellNum =
    typeof cellVal === 'number'
      ? cellVal
      : typeof cellVal === 'string'
        ? parseNumericCell(cellVal)
        : null;
  if (critNum !== null && cellNum !== null) return critNum === cellNum;
  return toExcelString(cellVal).trim().toLowerCase() === crit.toLowerCase();
}

function evaluateSheetFormulaInternal(
  rawFormula: string,
  rows: string[][],
  currentR: number,
  currentC: number,
  visited: Set<string>
): ExcelScalar {
  const trimmed = rawFormula.trim();
  if (!trimmed.startsWith('=')) {
    const num = parseNumericCell(rawFormula);
    return num !== null ? num : rawFormula === '' ? null : rawFormula;
  }
  const key = `${currentR},${currentC}`;
  if (visited.has(key)) throw new FormulaEvalError('#LOOP');
  const nextVisited = new Set(visited);
  nextVisited.add(key);

  const expr = trimmed.slice(1).trim();
  if (!expr) return '';

  const numRows = rows.length;
  const numCols = rows[0]?.length || 1;

  const getCellScalar = (r: number, c: number): ExcelScalar => {
    if (r < 0 || r >= numRows || c < 0 || c >= numCols) {
      throw new FormulaEvalError('#REF!');
    }
    const raw = rows[r]?.[c] ?? '';
    if (raw.trim().startsWith('=')) {
      return evaluateSheetFormulaInternal(raw, rows, r, c, nextVisited);
    }
    if (raw.trim() === '') return null;
    const up = raw.trim().toUpperCase();
    if (up === 'TRUE') return true;
    if (up === 'FALSE') return false;
    const num = parseNumericCell(raw);
    return num !== null ? num : raw;
  };

  interface Token {
    type: 'num' | 'str' | 'ident' | 'op' | 'punct' | 'err';
    value: string;
  }

  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let str = '';
      i++;
      while (i < expr.length && expr[i] !== quote) {
        if (expr[i] === '\\' && i + 1 < expr.length) {
          str += expr[i + 1];
          i += 2;
        } else {
          str += expr[i];
          i++;
        }
      }
      if (i < expr.length) i++;
      tokens.push({ type: 'str', value: str });
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && i + 1 < expr.length && /\d/.test(expr[i + 1]))) {
      let numStr = '';
      while (i < expr.length && /[\d.]/.test(expr[i])) {
        numStr += expr[i++];
      }
      tokens.push({ type: 'num', value: numStr });
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let idStr = '';
      while (i < expr.length && /[A-Za-z0-9_$]/.test(expr[i])) {
        idStr += expr[i++];
      }
      tokens.push({ type: 'ident', value: idStr });
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (['<=', '>=', '<>', '!=', '=='].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if ('+-*/^&=<>%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if ('(),:;'.includes(ch)) {
      tokens.push({ type: 'punct', value: ch });
      i++;
      continue;
    }
    if (ch === '#') {
      const errMatch = /^#(?:REF!|DIV\/0!|VALUE!|NAME\?|N\/A|NUM!|LOOP|ERR)/i.exec(
        expr.slice(i)
      );
      if (errMatch) {
        tokens.push({ type: 'err', value: errMatch[0].toUpperCase() });
        i += errMatch[0].length;
        continue;
      }
      throw new FormulaEvalError('#ERR');
    }
    throw new FormulaEvalError('#ERR');
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseCellIdent = (ident: string): { r: number; c: number } | null => {
    const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(ident);
    if (!m) return null;
    const c = letterToColIndex(m[1]);
    const r = parseInt(m[2], 10) - 1;
    if (r < 0 || c < 0) return null;
    return { r, c };
  };

  const extractNumsFromArgs = (args: ExcelArgVal[]): number[] => {
    const nums: number[] = [];
    for (const a of args) {
      if (a.kind === 'range') {
        for (const cell of a.cells) {
          if (typeof cell.val === 'number') nums.push(cell.val);
          else if (typeof cell.val === 'string') {
            const p = parseNumericCell(cell.val);
            if (p !== null) nums.push(p);
          }
        }
      } else {
        if (typeof a.val === 'number') nums.push(a.val);
        else if (typeof a.val === 'boolean') nums.push(a.val ? 1 : 0);
        else if (typeof a.val === 'string') {
          const p = parseNumericCell(a.val);
          if (p !== null) nums.push(p);
        }
      }
    }
    return nums;
  };

  const extractRangeCells = (arg: ExcelArgVal | undefined) => {
    if (!arg) return [];
    if (arg.kind === 'range') return arg.cells;
    return [{ r: currentR, c: currentC, val: arg.val }];
  };

  const asScalar = (a: ExcelArgVal | undefined): ExcelScalar => {
    if (!a) return null;
    if (a.kind === 'scalar') return a.val;
    return a.cells[0]?.val ?? null;
  };

  const buildDirectionRange = (dir: string): ExcelArgVal => {
    const cells: { r: number; c: number; val: ExcelScalar }[] = [];
    if (dir === 'ABOVE') {
      for (let r = 0; r < currentR; r++) {
        cells.push({ r, c: currentC, val: getCellScalar(r, currentC) });
      }
    } else if (dir === 'BELOW') {
      for (let r = currentR + 1; r < numRows; r++) {
        cells.push({ r, c: currentC, val: getCellScalar(r, currentC) });
      }
    } else if (dir === 'LEFT') {
      for (let c = 0; c < currentC; c++) {
        cells.push({ r: currentR, c, val: getCellScalar(currentR, c) });
      }
    } else if (dir === 'RIGHT') {
      for (let c = currentC + 1; c < numCols; c++) {
        cells.push({ r: currentR, c, val: getCellScalar(currentR, c) });
      }
    }
    return { kind: 'range', cells };
  };

  const callFunction = (nameRaw: string, args: ExcelArgVal[]): ExcelScalar => {
    const fn = nameRaw.toUpperCase();
    switch (fn) {
      case 'SUM': {
        const nums = extractNumsFromArgs(args);
        return nums.reduce((a, b) => a + b, 0);
      }
      case 'AVG':
      case 'AVERAGE': {
        const nums = extractNumsFromArgs(args);
        if (nums.length === 0) throw new FormulaEvalError('#DIV/0!');
        return nums.reduce((a, b) => a + b, 0) / nums.length;
      }
      case 'MIN': {
        const nums = extractNumsFromArgs(args);
        return nums.length === 0 ? 0 : Math.min(...nums);
      }
      case 'MAX': {
        const nums = extractNumsFromArgs(args);
        return nums.length === 0 ? 0 : Math.max(...nums);
      }
      case 'MEDIAN': {
        const nums = extractNumsFromArgs(args).sort((a, b) => a - b);
        if (nums.length === 0) return 0;
        const mid = Math.floor(nums.length / 2);
        return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
      }
      case 'PRODUCT': {
        const nums = extractNumsFromArgs(args);
        return nums.length === 0 ? 0 : nums.reduce((a, b) => a * b, 1);
      }
      case 'SUMPRODUCT': {
        if (args.length === 0) return 0;
        const lists = args.map((a) => extractNumsFromArgs([a]));
        const len = Math.min(...lists.map((l) => l.length));
        let total = 0;
        for (let k = 0; k < len; k++) {
          let prod = 1;
          for (const l of lists) prod *= l[k];
          total += prod;
        }
        return total;
      }
      case 'COUNT': {
        return extractNumsFromArgs(args).length;
      }
      case 'COUNTA': {
        let count = 0;
        for (const a of args) {
          for (const c of extractRangeCells(a)) {
            if (c.val !== null && String(c.val).trim() !== '') count++;
          }
        }
        return count;
      }
      case 'COUNTBLANK': {
        let count = 0;
        for (const a of args) {
          for (const c of extractRangeCells(a)) {
            if (c.val === null || String(c.val).trim() === '') count++;
          }
        }
        return count;
      }
      case 'COUNTIF': {
        const cells = extractRangeCells(args[0]);
        const crit = asScalar(args[1]);
        return cells.filter((c) => matchesExcelCriteria(c.val, crit)).length;
      }
      case 'SUMIF': {
        const cells = extractRangeCells(args[0]);
        const crit = asScalar(args[1]);
        const sumCells = args[2] ? extractRangeCells(args[2]) : cells;
        let total = 0;
        for (let idx = 0; idx < cells.length; idx++) {
          if (matchesExcelCriteria(cells[idx].val, crit)) {
            const sv = sumCells[idx]?.val ?? null;
            if (typeof sv === 'number') total += sv;
            else if (typeof sv === 'string') total += parseNumericCell(sv) ?? 0;
          }
        }
        return total;
      }
      case 'AVERAGEIF': {
        const cells = extractRangeCells(args[0]);
        const crit = asScalar(args[1]);
        const sumCells = args[2] ? extractRangeCells(args[2]) : cells;
        let total = 0;
        let matched = 0;
        for (let idx = 0; idx < cells.length; idx++) {
          if (matchesExcelCriteria(cells[idx].val, crit)) {
            const sv = sumCells[idx]?.val ?? null;
            const n =
              typeof sv === 'number'
                ? sv
                : typeof sv === 'string'
                  ? parseNumericCell(sv)
                  : null;
            if (n !== null) {
              total += n;
              matched++;
            }
          }
        }
        if (matched === 0) throw new FormulaEvalError('#DIV/0!');
        return total / matched;
      }
      case 'IF': {
        const cond = toExcelBool(asScalar(args[0]));
        return cond
          ? asScalar(args[1]) ?? true
          : args[2] !== undefined
            ? asScalar(args[2])
            : false;
      }
      case 'IFS': {
        for (let idx = 0; idx + 1 < args.length; idx += 2) {
          if (toExcelBool(asScalar(args[idx]))) {
            return asScalar(args[idx + 1]);
          }
        }
        throw new FormulaEvalError('#N/A');
      }
      case 'AND': {
        if (args.length === 0) return false;
        for (const a of args) {
          for (const c of extractRangeCells(a)) {
            if (!toExcelBool(c.val)) return false;
          }
        }
        return true;
      }
      case 'OR': {
        for (const a of args) {
          for (const c of extractRangeCells(a)) {
            if (toExcelBool(c.val)) return true;
          }
        }
        return false;
      }
      case 'NOT':
        return !toExcelBool(asScalar(args[0]));
      case 'ABS':
        return Math.abs(toExcelNumber(asScalar(args[0])));
      case 'SQRT': {
        const n = toExcelNumber(asScalar(args[0]));
        if (n < 0) throw new FormulaEvalError('#NUM!');
        return Math.sqrt(n);
      }
      case 'POWER':
      case 'POW':
        return Math.pow(
          toExcelNumber(asScalar(args[0])),
          toExcelNumber(asScalar(args[1]))
        );
      case 'MOD': {
        const d = toExcelNumber(asScalar(args[1]));
        if (d === 0) throw new FormulaEvalError('#DIV/0!');
        return toExcelNumber(asScalar(args[0])) % d;
      }
      case 'INT':
        return Math.floor(toExcelNumber(asScalar(args[0])));
      case 'ROUND': {
        const n = toExcelNumber(asScalar(args[0]));
        const digits = args[1] !== undefined ? toExcelNumber(asScalar(args[1])) : 0;
        const factor = Math.pow(10, digits);
        return Math.round(n * factor) / factor;
      }
      case 'ROUNDUP': {
        const n = toExcelNumber(asScalar(args[0]));
        const digits = args[1] !== undefined ? toExcelNumber(asScalar(args[1])) : 0;
        const factor = Math.pow(10, digits);
        return (n >= 0 ? Math.ceil(n * factor) : Math.floor(n * factor)) / factor;
      }
      case 'ROUNDDOWN': {
        const n = toExcelNumber(asScalar(args[0]));
        const digits = args[1] !== undefined ? toExcelNumber(asScalar(args[1])) : 0;
        const factor = Math.pow(10, digits);
        return Math.trunc(n * factor) / factor;
      }
      case 'CEILING': {
        const n = toExcelNumber(asScalar(args[0]));
        const sig = args[1] !== undefined ? toExcelNumber(asScalar(args[1])) : 1;
        if (sig === 0) return 0;
        return Math.ceil(n / sig) * sig;
      }
      case 'FLOOR': {
        const n = toExcelNumber(asScalar(args[0]));
        const sig = args[1] !== undefined ? toExcelNumber(asScalar(args[1])) : 1;
        if (sig === 0) return 0;
        return Math.floor(n / sig) * sig;
      }
      case 'SIGN':
        return Math.sign(toExcelNumber(asScalar(args[0])));
      case 'PI':
        return Math.PI;
      case 'LN': {
        const n = toExcelNumber(asScalar(args[0]));
        if (n <= 0) throw new FormulaEvalError('#NUM!');
        return Math.log(n);
      }
      case 'LOG': {
        const n = toExcelNumber(asScalar(args[0]));
        const base = args[1] !== undefined ? toExcelNumber(asScalar(args[1])) : 10;
        if (n <= 0 || base <= 0 || base === 1) throw new FormulaEvalError('#NUM!');
        return Math.log(n) / Math.log(base);
      }
      case 'EXP':
        return Math.exp(toExcelNumber(asScalar(args[0])));
      case 'LEN':
        return toExcelString(asScalar(args[0])).length;
      case 'UPPER':
        return toExcelString(asScalar(args[0])).toUpperCase();
      case 'LOWER':
        return toExcelString(asScalar(args[0])).toLowerCase();
      case 'TRIM':
        return toExcelString(asScalar(args[0])).trim().replace(/\s+/g, ' ');
      case 'CONCAT':
      case 'CONCATENATE':
        return args
          .flatMap((a) => extractRangeCells(a).map((c) => toExcelString(c.val)))
          .join('');
      case 'LEFT': {
        const s = toExcelString(asScalar(args[0]));
        const n = args[1] !== undefined ? Math.max(0, toExcelNumber(asScalar(args[1]))) : 1;
        return s.slice(0, n);
      }
      case 'RIGHT': {
        const s = toExcelString(asScalar(args[0]));
        const n = args[1] !== undefined ? Math.max(0, toExcelNumber(asScalar(args[1]))) : 1;
        return n === 0 ? '' : s.slice(-n);
      }
      case 'MID': {
        const s = toExcelString(asScalar(args[0]));
        const start = Math.max(1, toExcelNumber(asScalar(args[1])));
        const count = Math.max(0, toExcelNumber(asScalar(args[2])));
        return s.slice(start - 1, start - 1 + count);
      }
      case 'TODAY':
        return formatDate(new Date());
      case 'NOW':
        return formatDateTime(new Date());
      case 'ROW':
        return currentR + 1;
      case 'COLUMN':
        return currentC + 1;
      case 'ISNUMBER': {
        const v = asScalar(args[0]);
        return typeof v === 'number' || (typeof v === 'string' && parseNumericCell(v) !== null);
      }
      case 'ISBLANK': {
        const v = asScalar(args[0]);
        return v === null || String(v).trim() === '';
      }
      default:
        throw new FormulaEvalError(`#NAME?`);
    }
  };

  const parsePrimaryArg = (): ExcelArgVal => {
    const tok = peek();
    if (!tok) throw new FormulaEvalError('#ERR');

    if (tok.type === 'err') {
      consume();
      throw new FormulaEvalError(tok.value);
    }
    if (tok.type === 'num') {
      consume();
      return { kind: 'scalar', val: Number(tok.value) };
    }
    if (tok.type === 'str') {
      consume();
      return { kind: 'scalar', val: tok.value };
    }
    if (tok.type === 'punct' && tok.value === '(') {
      consume();
      const inner = parseCompare();
      if (peek()?.type === 'punct' && peek()?.value === ')') consume();
      else throw new FormulaEvalError('#ERR');
      return { kind: 'scalar', val: inner };
    }
    if (tok.type === 'ident') {
      consume();
      const nextTok = peek();

      // Special IFERROR(expr, fallback) lazy evaluation
      if (
        tok.value.toUpperCase() === 'IFERROR' &&
        nextTok?.type === 'punct' &&
        nextTok.value === '('
      ) {
        consume();
        let primaryVal: ExcelScalar = null;
        let errored = false;
        let depth = 1;
        const startIdx = pos;
        // Try parsing first arg safely; if it throws, skip to comma & evaluate fallback
        try {
          primaryVal = asScalar(parseArgExpr());
        } catch {
          errored = true;
          pos = startIdx;
          depth = 1;
          while (pos < tokens.length && depth > 0) {
            const t = tokens[pos];
            if (t.type === 'punct' && t.value === '(') depth++;
            else if (t.type === 'punct' && t.value === ')') depth--;
            else if (depth === 1 && t.type === 'punct' && (t.value === ',' || t.value === ';')) break;
            pos++;
          }
        }
        let fallbackVal: ExcelScalar = '';
        if (peek()?.type === 'punct' && (peek()?.value === ',' || peek()?.value === ';')) {
          consume();
          fallbackVal = asScalar(parseArgExpr());
        }
        if (peek()?.type === 'punct' && peek()?.value === ')') consume();
        return { kind: 'scalar', val: errored ? fallbackVal : primaryVal };
      }

      // Function call: IDENT(...)
      if (nextTok?.type === 'punct' && nextTok.value === '(') {
        consume();
        const args: ExcelArgVal[] = [];
        if (!(peek()?.type === 'punct' && peek()?.value === ')')) {
          while (pos < tokens.length) {
            args.push(parseArgExpr());
            const sep = peek();
            if (sep?.type === 'punct' && (sep.value === ',' || sep.value === ';')) {
              consume();
            } else {
              break;
            }
          }
        }
        if (peek()?.type === 'punct' && peek()?.value === ')') consume();
        else throw new FormulaEvalError('#ERR');
        return { kind: 'scalar', val: callFunction(tok.value, args) };
      }

      const up = tok.value.toUpperCase();
      if (up === 'TRUE') return { kind: 'scalar', val: true };
      if (up === 'FALSE') return { kind: 'scalar', val: false };
      if (up === 'ABOVE' || up === 'BELOW' || up === 'LEFT' || up === 'RIGHT') {
        return buildDirectionRange(up);
      }

      const startRef = parseCellIdent(tok.value);
      if (!startRef) throw new FormulaEvalError('#NAME?');

      // Range A1:B5
      if (peek()?.type === 'punct' && peek()?.value === ':') {
        consume();
        const endTok = consume();
        if (!endTok || endTok.type !== 'ident') throw new FormulaEvalError('#REF!');
        const endRef = parseCellIdent(endTok.value);
        if (!endRef) throw new FormulaEvalError('#REF!');
        const rMin = Math.max(0, Math.min(startRef.r, endRef.r));
        const rMax = Math.min(numRows - 1, Math.max(startRef.r, endRef.r));
        const cMin = Math.max(0, Math.min(startRef.c, endRef.c));
        const cMax = Math.min(numCols - 1, Math.max(startRef.c, endRef.c));
        const cells: { r: number; c: number; val: ExcelScalar }[] = [];
        for (let rr = rMin; rr <= rMax; rr++) {
          for (let cc = cMin; cc <= cMax; cc++) {
            cells.push({ r: rr, c: cc, val: getCellScalar(rr, cc) });
          }
        }
        return { kind: 'range', cells };
      }

      return { kind: 'scalar', val: getCellScalar(startRef.r, startRef.c) };
    }

    throw new FormulaEvalError('#ERR');
  };

  const parsePostfix = (): ExcelArgVal => {
    let left = parsePrimaryArg();
    while (peek()?.type === 'op' && peek()?.value === '%') {
      consume();
      left = { kind: 'scalar', val: toExcelNumber(asScalar(left)) / 100 };
    }
    return left;
  };

  const parseUnary = (): ExcelArgVal => {
    const tok = peek();
    if (tok?.type === 'op' && (tok.value === '-' || tok.value === '+')) {
      consume();
      const inner = toExcelNumber(asScalar(parseUnary()));
      return { kind: 'scalar', val: tok.value === '-' ? -inner : inner };
    }
    return parsePostfix();
  };

  const parsePower = (): ExcelArgVal => {
    let left = parseUnary();
    while (peek()?.type === 'op' && peek()?.value === '^') {
      consume();
      const right = parsePower();
      left = {
        kind: 'scalar',
        val: Math.pow(toExcelNumber(asScalar(left)), toExcelNumber(asScalar(right))),
      };
    }
    return left;
  };

  const parseMulDiv = (): ExcelArgVal => {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek()?.value === '*' || peek()?.value === '/')) {
      const op = consume().value;
      const right = parsePower();
      const ln = toExcelNumber(asScalar(left));
      const rn = toExcelNumber(asScalar(right));
      if (op === '/' && rn === 0) throw new FormulaEvalError('#DIV/0!');
      left = { kind: 'scalar', val: op === '*' ? ln * rn : ln / rn };
    }
    return left;
  };

  const parseAddSub = (): ExcelArgVal => {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek()?.value === '+' || peek()?.value === '-')) {
      const op = consume().value;
      const right = parseMulDiv();
      const ln = toExcelNumber(asScalar(left));
      const rn = toExcelNumber(asScalar(right));
      left = { kind: 'scalar', val: op === '+' ? ln + rn : ln - rn };
    }
    return left;
  };

  const parseConcat = (): ExcelArgVal => {
    let left = parseAddSub();
    while (peek()?.type === 'op' && peek()?.value === '&') {
      consume();
      const right = parseAddSub();
      left = {
        kind: 'scalar',
        val: `${toExcelString(asScalar(left))}${toExcelString(asScalar(right))}`,
      };
    }
    return left;
  };

  const parseCompareArg = (): ExcelArgVal => {
    let left = parseConcat();
    while (
      peek()?.type === 'op' &&
      ['=', '==', '<>', '!=', '<', '>', '<=', '>='].includes(peek()!.value)
    ) {
      const op = consume().value;
      const right = parseConcat();
      const lv = asScalar(left);
      const rv = asScalar(right);
      const ln = typeof lv === 'number' ? lv : parseNumericCell(toExcelString(lv));
      const rn = typeof rv === 'number' ? rv : parseNumericCell(toExcelString(rv));
      let res = false;
      if (ln !== null && rn !== null) {
        if (op === '=' || op === '==') res = ln === rn;
        else if (op === '<>' || op === '!=') res = ln !== rn;
        else if (op === '<') res = ln < rn;
        else if (op === '<=') res = ln <= rn;
        else if (op === '>') res = ln > rn;
        else if (op === '>=') res = ln >= rn;
      } else {
        const ls = toExcelString(lv).toLowerCase();
        const rs = toExcelString(rv).toLowerCase();
        if (op === '=' || op === '==') res = ls === rs;
        else if (op === '<>' || op === '!=') res = ls !== rs;
        else if (op === '<') res = ls < rs;
        else if (op === '<=') res = ls <= rs;
        else if (op === '>') res = ls > rs;
        else if (op === '>=') res = ls >= rs;
      }
      left = { kind: 'scalar', val: res };
    }
    return left;
  };

  const parseCompare = (): ExcelScalar => asScalar(parseCompareArg());
  const parseArgExpr = (): ExcelArgVal => parseCompareArg();

  const finalArg = parseArgExpr();
  if (pos < tokens.length) throw new FormulaEvalError('#ERR');
  return asScalar(finalArg);
}

/**
 * Evaluates full Excel-compatible formulas:
 * - =SUM(5+4), =SUM(B2:B5, 10), =AVERAGE(ABOVE), =COUNT(C2:C6), =MIN/MAX/MEDIAN/PRODUCT
 * - =IF(A2>10, "High", "Low"), =SUMIF(A2:A5, ">10", B2:B5), =COUNTIF(...), =ROUND(A2*1.18, 2)
 * - =A2+B2, =B2*C2, =(A2+B2)/2, =A2&" "&B2
 */
function evaluateSheetFormula(
  rawFormula: string,
  rows: string[][],
  currentR: number,
  currentC: number
): string | null {
  if (!rawFormula.trim().startsWith('=')) return null;
  const expr = rawFormula.trim().slice(1).trim();
  if (!expr) return '';
  try {
    const val = evaluateSheetFormulaInternal(
      rawFormula,
      rows,
      currentR,
      currentC,
      new Set<string>()
    );
    if (val === null) return '';
    if (typeof val === 'number') {
      return Number.isFinite(val) ? formatComputedNumber(val) : '#ERR';
    }
    if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
    return val;
  } catch (err) {
    if (err instanceof FormulaEvalError) return err.code;
    return '#ERR';
  }
}

interface FocusMetaRequest {
  r: number;
  c: number;
  selectAll?: boolean;
  caretPos?: number;
}

interface SheetGridSizePickerProps {
  rowCount: number;
  colCount: number;
  onResizeGrid: (r: number, c: number) => void;
}

const SHEET_GRID_NUMS = Array.from({ length: 20 }, (_, i) => i + 1);

const SheetGridSizePicker = React.memo(function SheetGridSizePicker({
  rowCount,
  colCount,
  onResizeGrid,
}: SheetGridSizePickerProps) {
  const [hoverGrid, setHoverGrid] = useState<{ r: number; c: number }>(() => ({
    r: Math.min(20, rowCount),
    c: Math.min(20, colCount),
  }));

  useEffect(() => {
    setHoverGrid({
      r: Math.min(20, rowCount),
      c: Math.min(20, colCount),
    });
  }, [rowCount, colCount]);

  return (
    <div
      onMouseLeave={() =>
        setHoverGrid({
          r: Math.min(20, rowCount),
          c: Math.min(20, colCount),
        })
      }
      className="absolute right-0 top-full mt-1.5 w-max max-w-[calc(100vw-24px)] p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl space-y-2 z-50"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
          Grid Size
        </span>
        <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
          <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
            Now {rowCount}×{colCount}
          </span>
          <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-800/70 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {hoverGrid.r} × {hoverGrid.c}
          </span>
        </div>
      </div>

      <div
        className="grid gap-[2px] p-1.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800"
        style={{
          gridTemplateColumns: 'repeat(20, 10px)',
        }}
      >
        {SHEET_GRID_NUMS.map((r) =>
          SHEET_GRID_NUMS.map((c) => {
            const active = r <= hoverGrid.r && c <= hoverGrid.c;
            const isCorner = r === hoverGrid.r && c === hoverGrid.c;
            const isCurrentFootprint =
              !active && r <= rowCount && c <= colCount;
            return (
              <button
                key={`${r}-${c}`}
                type="button"
                aria-label={`Resize table to ${r} rows by ${c} columns`}
                onMouseEnter={() => setHoverGrid({ r, c })}
                onFocus={() => setHoverGrid({ r, c })}
                onClick={() => onResizeGrid(r, c)}
                className={`w-[10px] h-[10px] rounded-[2px] border transition-colors ${
                  isCorner
                    ? 'bg-emerald-600 border-emerald-700 dark:bg-emerald-400 dark:border-emerald-300 scale-110 z-10'
                    : active
                      ? 'bg-emerald-500/85 border-emerald-600/80 dark:bg-emerald-500/80 dark:border-emerald-400/70'
                      : isCurrentFootprint
                        ? 'bg-rose-100 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700/80'
                        : 'bg-white dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                }`}
              />
            );
          })
        )}
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5 text-[10.5px]">
        <div className="flex items-center gap-1">
          <input
            type="number"
            min={1}
            max={20}
            aria-label="Rows"
            value={hoverGrid.r}
            onChange={(e) => {
              const val = Math.max(
                1,
                Math.min(20, Number(e.target.value) || 1)
              );
              setHoverGrid((g) => ({ ...g, r: val }));
            }}
            className="w-11 h-6 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-center text-[11px] font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-emerald-500 tabular-nums"
          />
          <span className="text-slate-400 font-semibold">×</span>
          <input
            type="number"
            min={1}
            max={20}
            aria-label="Columns"
            value={hoverGrid.c}
            onChange={(e) => {
              const val = Math.max(
                1,
                Math.min(20, Number(e.target.value) || 1)
              );
              setHoverGrid((g) => ({ ...g, c: val }));
            }}
            className="w-11 h-6 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-center text-[11px] font-semibold text-slate-700 dark:text-slate-200 outline-none focus:border-emerald-500 tabular-nums"
          />
        </div>
        <button
          type="button"
          onClick={() => onResizeGrid(hoverGrid.r, hoverGrid.c)}
          className="h-6 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap shrink-0 transition-colors"
        >
          Apply
        </button>
      </div>
    </div>
  );
});

interface SheetColorMenuPopoverProps {
  colorScope: 'cell' | 'row' | 'col';
  currentBgId: string;
  currentTextId: string;
  onChangeScope: (scope: 'cell' | 'row' | 'col') => void;
  onApplyBg: (colorId: string) => void;
  onApplyText: (colorId: string) => void;
}

const SheetColorMenuPopover = React.memo(function SheetColorMenuPopover({
  colorScope,
  currentBgId,
  currentTextId,
  onChangeScope,
  onApplyBg,
  onApplyText,
}: SheetColorMenuPopoverProps) {
  return (
    <div className="absolute left-0 sm:right-0 sm:left-auto top-full mt-1 w-52 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-2.5 space-y-2.5 z-50">
      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold">
        {(
          [
            { id: 'cell', label: 'Cell' },
            { id: 'row', label: 'Row' },
            { id: 'col', label: 'Column' },
          ] as const
        ).map((sc) => (
          <button
            key={sc.id}
            type="button"
            onClick={() => onChangeScope(sc.id)}
            className={`py-1 rounded-md transition-colors ${
              colorScope === sc.id
                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {sc.label}
          </button>
        ))}
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Background Shading
          </span>
          <CustomColorCodeButton
            size="xs"
            shape="circle"
            value={currentBgId.startsWith('#') ? currentBgId : '#fef3c7'}
            label="Custom cell background hex"
            onChange={(hex) => onApplyBg(hex)}
          />
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {CELL_BG_PALETTE.map((sw) => (
            <button
              key={sw.id}
              type="button"
              title={sw.label}
              onClick={() => onApplyBg(sw.id)}
              className={`h-6 rounded-md ${sw.swatchClass} hover:scale-105 transition-transform flex items-center justify-center`}
            >
              {currentBgId === sw.id && (
                <Check className="w-3 h-3 text-slate-800 dark:text-white" />
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Text Color
          </span>
          <CustomColorCodeButton
            size="xs"
            shape="circle"
            value={currentTextId.startsWith('#') ? currentTextId : '#0f172a'}
            label="Custom cell text color hex"
            onChange={(hex) => onApplyText(hex)}
          />
        </div>
        <div className="flex items-center justify-between gap-1">
          {CELL_TEXT_PALETTE.map((tc) => (
            <button
              key={tc.id}
              type="button"
              title={tc.label}
              onClick={() => onApplyText(tc.id)}
              className={`w-5.5 h-5.5 rounded-full ${tc.swatchClass} hover:scale-110 transition-transform flex items-center justify-center`}
            >
              {currentTextId === tc.id && (
                <Check className="w-3 h-3 text-white" />
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});

interface SheetMoreOptionsPopoverProps {
  activeCell: { r: number; c: number } | null;
  rowCount: number;
  colCount: number;
  hasHeaderRow: boolean;
  hasHeaderCol: boolean;
  striped: boolean;
  sheetMode: boolean;
  hasAnySummary: boolean;
  toolbarMinimized: boolean;
  hasCustomColWidths: boolean;
  onInsertRowAt: (idx: number) => void;
  onInsertColAt: (idx: number) => void;
  onMoveRow: (r: number, dir: -1 | 1) => void;
  onMoveCol: (c: number, dir: -1 | 1) => void;
  onSortCol: (c: number, dir: 'asc' | 'desc') => void;
  onDuplicateRowAt: (r: number) => void;
  onDeleteRowAt: (r: number) => void;
  onDeleteColAt: (c: number) => void;
  onInsertSumAt: (r: number, c: number) => void;
  onToggleMetaBool: (key: 'hasHeaderRow' | 'hasHeaderCol' | 'striped' | 'sheetMode' | 'toolbarMinimized') => void;
  onToggleSummary: () => void;
  onEqualizeColWidths: () => void;
  onCopyAs: (fmt: 'markdown' | 'csv') => void;
  onDownloadCsv: () => void;
  onClose: () => void;
}

const SheetMoreOptionsPopover = React.memo(function SheetMoreOptionsPopover({
  activeCell,
  rowCount,
  colCount,
  hasHeaderRow,
  hasHeaderCol,
  striped,
  sheetMode,
  hasAnySummary,
  toolbarMinimized,
  hasCustomColWidths,
  onInsertRowAt,
  onInsertColAt,
  onMoveRow,
  onMoveCol,
  onSortCol,
  onDuplicateRowAt,
  onDeleteRowAt,
  onDeleteColAt,
  onInsertSumAt,
  onToggleMetaBool,
  onToggleSummary,
  onEqualizeColWidths,
  onCopyAs,
  onDownloadCsv,
  onClose,
}: SheetMoreOptionsPopoverProps) {
  return (
    <div className="absolute right-0 top-full mt-1 w-72 sm:w-80 max-w-[calc(100vw-24px)] max-h-[65vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2 z-50 text-xs space-y-1.5">
      <div className="px-1 pt-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
        Rows & Columns
      </div>
      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={() => {
            onInsertRowAt(activeCell ? activeCell.r : 0);
            onClose();
          }}
          className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
        >
          <Plus className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="truncate font-medium">Row Above</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onInsertRowAt(activeCell ? activeCell.r + 1 : rowCount);
            onClose();
          }}
          className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
        >
          <ArrowDown className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="truncate font-medium">Row Below</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onInsertColAt(activeCell ? activeCell.c : 0);
            onClose();
          }}
          className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          <span className="truncate font-medium">Col Left</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onInsertColAt(activeCell ? activeCell.c + 1 : colCount);
            onClose();
          }}
          className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
        >
          <ArrowRight className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          <span className="truncate font-medium">Col Right</span>
        </button>

        {activeCell && (
          <>
            <button
              type="button"
              disabled={activeCell.r <= 0}
              onClick={() => onMoveRow(activeCell.r, -1)}
              className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <ArrowUp className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate font-medium">Move Row ↑</span>
            </button>
            <button
              type="button"
              disabled={activeCell.r >= rowCount - 1}
              onClick={() => onMoveRow(activeCell.r, 1)}
              className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <ArrowDown className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate font-medium">Move Row ↓</span>
            </button>
            <button
              type="button"
              disabled={activeCell.c <= 0}
              onClick={() => onMoveCol(activeCell.c, -1)}
              className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate font-medium">Move Col ←</span>
            </button>
            <button
              type="button"
              disabled={activeCell.c >= colCount - 1}
              onClick={() => onMoveCol(activeCell.c, 1)}
              className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate font-medium">Move Col →</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSortCol(activeCell.c, 'asc');
                onClose();
              }}
              className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
            >
              <ArrowDownAZ className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="truncate font-medium">Sort A → Z</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSortCol(activeCell.c, 'desc');
                onClose();
              }}
              className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
            >
              <ArrowUpZA className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="truncate font-medium">Sort Z → A</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDuplicateRowAt(activeCell.r);
                onClose();
              }}
              className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
            >
              <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="truncate font-medium">Duplicate Row</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteRowAt(activeCell.r);
                onClose();
              }}
              className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate font-medium">Delete Row</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteColAt(activeCell.c);
                onClose();
              }}
              className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <Columns3 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate font-medium">Delete Col</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onInsertSumAt(activeCell.r, activeCell.c);
                onClose();
              }}
              className="px-2 py-1.5 rounded-lg text-left flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/35 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60"
            >
              <Sigma className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate font-semibold">Insert =SUM(</span>
            </button>
          </>
        )}
      </div>

      <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
        <div className="px-1 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-400">
          Sheet & Style
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => onToggleMetaBool('hasHeaderRow')}
            className="px-2 py-1.5 rounded-lg text-left flex items-center justify-between text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
          >
            <span className="truncate font-medium">Header Row</span>
            {hasHeaderRow && <Check className="w-3 h-3 text-emerald-600 shrink-0" />}
          </button>
          <button
            type="button"
            onClick={() => onToggleMetaBool('hasHeaderCol')}
            className="px-2 py-1.5 rounded-lg text-left flex items-center justify-between text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
          >
            <span className="truncate font-medium">Header Col</span>
            {hasHeaderCol && <Check className="w-3 h-3 text-emerald-600 shrink-0" />}
          </button>
          <button
            type="button"
            onClick={() => onToggleMetaBool('striped')}
            className="px-2 py-1.5 rounded-lg text-left flex items-center justify-between text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
          >
            <span className="truncate font-medium">Striped Rows</span>
            {striped && <Check className="w-3 h-3 text-emerald-600 shrink-0" />}
          </button>
          <button
            type="button"
            onClick={() => onToggleMetaBool('sheetMode')}
            className="px-2 py-1.5 rounded-lg text-left flex items-center justify-between text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
          >
            <span className="truncate font-medium">A1 Sheet Mode</span>
            {sheetMode && <Check className="w-3 h-3 text-emerald-600 shrink-0" />}
          </button>
          <button
            type="button"
            onClick={onToggleSummary}
            className="px-2 py-1.5 rounded-lg text-left flex items-center justify-between text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
          >
            <span className="truncate font-medium">Σ Summary</span>
            {hasAnySummary && <Check className="w-3 h-3 text-emerald-600 shrink-0" />}
          </button>
          <button
            type="button"
            onClick={() => {
              onToggleMetaBool('toolbarMinimized');
              onClose();
            }}
            className="px-2 py-1.5 rounded-lg text-left flex items-center justify-between text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
          >
            <span className="truncate font-medium">
              {toolbarMinimized ? 'Expand Bar' : 'Minimize Bar'}
            </span>
            {toolbarMinimized ? (
              <Maximize2 className="w-3 h-3 text-slate-400 shrink-0" />
            ) : (
              <Minimize2 className="w-3 h-3 text-slate-400 shrink-0" />
            )}
          </button>
        </div>
        {hasCustomColWidths && (
          <button
            type="button"
            onClick={() => {
              onEqualizeColWidths();
              onClose();
            }}
            className="mt-1 w-full px-2 py-1.5 rounded-lg text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800"
          >
            Equalize Column Widths
          </button>
        )}
      </div>

      <div className="pt-1 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => {
            onCopyAs('markdown');
            onClose();
          }}
          className="px-2 py-1.5 rounded-lg text-center flex items-center justify-center gap-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
        >
          <Copy className="w-3 h-3 text-slate-400" />
          <span>.MD</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onCopyAs('csv');
            onClose();
          }}
          className="px-2 py-1.5 rounded-lg text-center flex items-center justify-center gap-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
        >
          <Rows3 className="w-3 h-3 text-slate-400" />
          <span>CSV</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onDownloadCsv();
            onClose();
          }}
          className="px-2 py-1.5 rounded-lg text-center flex items-center justify-center gap-1 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 font-semibold"
        >
          <Download className="w-3 h-3" />
          <span>Export</span>
        </button>
      </div>
    </div>
  );
});

interface SheetCellProps {
  rIdx: number;
  cIdx: number;
  rawValue: string;
  evaluatedFormula: string | null;
  readOnly: boolean;
  isFocused: boolean;
  isHeaderRow: boolean;
  isHeaderCol: boolean;
  colAlign: TableColAlign;
  bgClass: string;
  bgHex?: string;
  textClass: string;
  textHex?: string;
  isCellBold: boolean;
  colWidth: number | undefined;
  isInPickPreview: boolean;
  refColorIdx: number;
  cellRefs: React.MutableRefObject<Map<string, HTMLTextAreaElement>>;
  pendingFocusRef: React.MutableRefObject<FocusMetaRequest | null>;
  onCellPointerDownCapture: (
    e: React.PointerEvent<HTMLElement>,
    r: number,
    c: number
  ) => void;
  onActivateCell: (r: number, c: number) => void;
  onCellTextChange: (r: number, c: number, value: string) => void;
  onCellPaste: (
    e: React.ClipboardEvent<HTMLTextAreaElement>,
    r: number,
    c: number
  ) => void;
  onCellKeyDown: (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    r: number,
    c: number,
    rawCell: string
  ) => void;
  onStartColumnResize?: (e: React.PointerEvent<HTMLDivElement>, c: number) => void;
}

const SheetCell = React.memo(function SheetCell({
  rIdx,
  cIdx,
  rawValue,
  evaluatedFormula,
  readOnly,
  isFocused,
  isHeaderRow,
  isHeaderCol,
  colAlign,
  bgClass,
  bgHex,
  textClass,
  textHex,
  isCellBold,
  colWidth,
  isInPickPreview,
  refColorIdx,
  cellRefs,
  pendingFocusRef,
  onCellPointerDownCapture,
  onActivateCell,
  onCellTextChange,
  onCellPaste,
  onCellKeyDown,
  onStartColumnResize,
}: SheetCellProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isFormula = evaluatedFormula !== null || rawValue.trimStart().startsWith('=');
  const displayValue = !isFocused && evaluatedFormula !== null ? evaluatedFormula : rawValue;
  const placeholder = isHeaderRow ? `Column ${cIdx + 1}` : '';

  useLayoutEffect(() => {
    const key = `${rIdx},${cIdx}`;
    const el = textareaRef.current;
    if (!isFocused || readOnly || !el) {
      cellRefs.current.delete(key);
      return;
    }
    cellRefs.current.set(key, el);
    el.style.height = 'auto';
    el.style.height = `${Math.max(30, el.scrollHeight)}px`;

    const req = pendingFocusRef.current;
    if (req && req.r === rIdx && req.c === cIdx) {
      pendingFocusRef.current = null;
      el.focus();
      try {
        if (req.selectAll) {
          el.select();
        } else if (typeof req.caretPos === 'number') {
          el.setSelectionRange(req.caretPos, req.caretPos);
        }
      } catch {
        // ignore selection errors
      }
    } else if (document.activeElement !== el) {
      el.focus();
      try {
        const len = el.value.length;
        el.setSelectionRange(len, len);
      } catch {
        // ignore selection errors
      }
    }

    return () => {
      cellRefs.current.delete(key);
    };
  }, [isFocused, readOnly, rIdx, cIdx, cellRefs, pendingFocusRef]);

  const alignClass =
    colAlign === 'center'
      ? 'text-center'
      : colAlign === 'right'
        ? 'text-right'
        : 'text-left';
  const weightClass = isCellBold ? 'font-bold' : 'font-normal';
  const colorClass = textClass || 'text-slate-800 dark:text-slate-100';

  return (
    <td
      data-sheet-cell-r={rIdx}
      data-sheet-cell-c={cIdx}
      onPointerDownCapture={(e) => onCellPointerDownCapture(e, rIdx, cIdx)}
      style={
        colWidth || bgHex || textHex
          ? {
              ...(colWidth ? { width: `${colWidth}px`, minWidth: `${colWidth}px` } : {}),
              ...(bgHex ? { backgroundColor: bgHex } : {}),
              ...(textHex ? { color: textHex } : {}),
            }
          : undefined
      }
      className={`relative border-r last:border-r-0 border-slate-200/85 dark:border-slate-800 p-0 align-top ${
        isHeaderCol
          ? 'bg-slate-100/65 dark:bg-slate-800/55 font-semibold'
          : ''
      } ${bgClass} ${
        isFocused
          ? 'ring-2 ring-inset ring-emerald-500/90 bg-emerald-50/20 dark:bg-emerald-950/20 z-10'
          : isInPickPreview
            ? 'ring-2 ring-inset ring-sky-500 bg-sky-100/45 dark:bg-sky-900/35 z-10'
            : refColorIdx >= 0
              ? `${FORMULA_REF_RING_CLASSES[refColorIdx]} z-10`
              : ''
      }`}
    >
      <div className="relative flex items-start">
        {isFocused && !readOnly ? (
          <textarea
            ref={textareaRef}
            rows={1}
            value={rawValue}
            placeholder={placeholder}
            onPointerDown={(e) => onCellPointerDownCapture(e, rIdx, cIdx)}
            onPaste={(e) => onCellPaste(e, rIdx, cIdx)}
            onChange={(e) => {
              const el = e.currentTarget;
              el.style.height = 'auto';
              el.style.height = `${Math.max(30, el.scrollHeight)}px`;
              onCellTextChange(rIdx, cIdx, el.value);
            }}
            onKeyDown={(e) => onCellKeyDown(e, rIdx, cIdx, rawValue)}
            className={`w-full min-w-[105px] px-2.5 py-1.5 bg-transparent border-none outline-none resize-none overflow-hidden leading-snug ${alignClass} ${weightClass} ${colorClass} placeholder:text-slate-400/70`}
          />
        ) : (
          <div
            data-rich-block={!isFormula && displayValue ? 'true' : undefined}
            role={readOnly ? undefined : 'textbox'}
            tabIndex={readOnly ? undefined : 0}
            onClick={
              readOnly
                ? undefined
                : (e) => {
                    if ((e.target as HTMLElement | null)?.closest('a')) return;
                    onActivateCell(rIdx, cIdx);
                  }
            }
            onFocus={
              readOnly
                ? undefined
                : () => onActivateCell(rIdx, cIdx)
            }
            className={`w-full min-w-[105px] min-h-[30px] px-2.5 py-1.5 leading-snug whitespace-pre-wrap break-words ${
              readOnly ? 'select-text' : 'cursor-text'
            } ${alignClass} ${weightClass} ${colorClass}`}
          >
            {displayValue ? (
              isFormula ? (
                displayValue
              ) : (
                <span
                  dangerouslySetInnerHTML={{
                    __html: markdownInlineToSafeHtml(displayValue),
                  }}
                />
              )
            ) : placeholder ? (
              <span className="text-slate-400/70 select-none">{placeholder}</span>
            ) : (
              <span className="opacity-0 select-none">&#8203;</span>
            )}
          </div>
        )}

        {isFormula && !isFocused && (
          <span
            title={`Formula: ${rawValue}`}
            className="absolute top-1 right-1 px-1 py-0.2 rounded bg-emerald-100/90 dark:bg-emerald-950/80 text-[8.5px] font-mono font-bold text-emerald-700 dark:text-emerald-300 pointer-events-none"
          >
            fx
          </span>
        )}
      </div>

      {!readOnly && rIdx === 0 && onStartColumnResize && (
        <div
          onPointerDown={(e) => onStartColumnResize(e, cIdx)}
          title="Drag to resize column"
          className="absolute top-0 -right-1 w-2 h-full cursor-col-resize hover:bg-emerald-500/40 active:bg-emerald-500/70 z-20"
        />
      )}
    </td>
  );
});

interface SheetRowProps {
  rIdx: number;
  row: string[];
  readOnly: boolean;
  showSheetCoords: boolean;
  isHeaderRow: boolean;
  isStripedRow: boolean;
  hasHeaderCol: boolean;
  focusedColIdx: number;
  pickPreviewC1: number;
  pickPreviewC2: number;
  colAligns: TableColAlign[];
  colWidths: number[];
  cellBg: Record<string, string>;
  cellColor: Record<string, string>;
  cellBold: Record<string, boolean>;
  evaluatedFormulaMap: Map<string, string> | null;
  formulaRefHighlights: FormulaRefHighlight[];
  cellRefs: React.MutableRefObject<Map<string, HTMLTextAreaElement>>;
  pendingFocusRef: React.MutableRefObject<FocusMetaRequest | null>;
  onCellPointerDownCapture: (
    e: React.PointerEvent<HTMLElement>,
    r: number,
    c: number
  ) => void;
  onActivateCell: (r: number, c: number) => void;
  onCellTextChange: (r: number, c: number, value: string) => void;
  onCellPaste: (
    e: React.ClipboardEvent<HTMLTextAreaElement>,
    r: number,
    c: number
  ) => void;
  onCellKeyDown: (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    r: number,
    c: number,
    rawCell: string
  ) => void;
  onStartColumnResize: (e: React.PointerEvent<HTMLDivElement>, c: number) => void;
}

const SheetRow = React.memo(function SheetRow({
  rIdx,
  row,
  readOnly,
  showSheetCoords,
  isHeaderRow,
  isStripedRow,
  hasHeaderCol,
  focusedColIdx,
  pickPreviewC1,
  pickPreviewC2,
  colAligns,
  colWidths,
  cellBg,
  cellColor,
  cellBold,
  evaluatedFormulaMap,
  formulaRefHighlights,
  cellRefs,
  pendingFocusRef,
  onCellPointerDownCapture,
  onActivateCell,
  onCellTextChange,
  onCellPaste,
  onCellKeyDown,
  onStartColumnResize,
}: SheetRowProps) {
  return (
    <tr
      className={
        isHeaderRow
          ? 'bg-slate-100/85 dark:bg-slate-800/85 font-semibold border-b-2 border-slate-200 dark:border-slate-700'
          : isStripedRow
            ? 'bg-slate-50/65 dark:bg-slate-800/35 border-t border-slate-200/80 dark:border-slate-800'
            : rIdx > 0
              ? 'border-t border-slate-200/80 dark:border-slate-800'
              : ''
      }
    >
      {showSheetCoords && (
        <td
          className={`w-8 px-1.5 py-1.5 border-r border-slate-200 dark:border-slate-700 text-center font-mono text-[10px] font-bold select-none ${
            focusedColIdx >= 0
              ? 'bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
              : 'bg-slate-100/70 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500'
          }`}
        >
          {rIdx + 1}
        </td>
      )}

      {row.map((cell, cIdx) => {
        const key = `${rIdx},${cIdx}`;
        const isFocused = focusedColIdx === cIdx;
        const isHeaderCol = Boolean(hasHeaderCol && cIdx === 0 && !isHeaderRow);
        const colAlign = colAligns[cIdx] ?? 'left';
        const bgId = cellBg[key];
        const bgClass = bgId && !bgId.startsWith('#') ? CELL_BG_CLASS_MAP[bgId] ?? '' : '';
        const bgHex = bgId && bgId.startsWith('#') ? bgId : undefined;
        const textId = cellColor[key];
        const textClass = textId && !textId.startsWith('#') ? CELL_TEXT_CLASS_MAP[textId] ?? '' : '';
        const textHex = textId && textId.startsWith('#') ? textId : undefined;
        const isCellBold = Boolean(cellBold[key] || isHeaderRow || isHeaderCol);
        const evaluatedFormula =
          !isFocused && evaluatedFormulaMap ? evaluatedFormulaMap.get(key) ?? null : null;
        const isInPickPreview =
          pickPreviewC1 >= 0 && cIdx >= pickPreviewC1 && cIdx <= pickPreviewC2;
        let refColorIdx = -1;
        if (formulaRefHighlights.length > 0) {
          for (let i = 0; i < formulaRefHighlights.length; i++) {
            const refItem = formulaRefHighlights[i];
            if (
              rIdx >= refItem.r1 &&
              rIdx <= refItem.r2 &&
              cIdx >= refItem.c1 &&
              cIdx <= refItem.c2
            ) {
              refColorIdx = refItem.colorIdx;
              break;
            }
          }
        }

        return (
          <SheetCell
            key={cIdx}
            rIdx={rIdx}
            cIdx={cIdx}
            rawValue={cell}
            evaluatedFormula={evaluatedFormula}
            readOnly={readOnly}
            isFocused={isFocused}
            isHeaderRow={isHeaderRow}
            isHeaderCol={isHeaderCol}
            colAlign={colAlign}
            bgClass={bgClass}
            bgHex={bgHex}
            textClass={textClass}
            textHex={textHex}
            isCellBold={isCellBold}
            colWidth={colWidths[cIdx]}
            isInPickPreview={isInPickPreview}
            refColorIdx={refColorIdx}
            cellRefs={cellRefs}
            pendingFocusRef={pendingFocusRef}
            onCellPointerDownCapture={onCellPointerDownCapture}
            onActivateCell={onActivateCell}
            onCellTextChange={onCellTextChange}
            onCellPaste={onCellPaste}
            onCellKeyDown={onCellKeyDown}
            onStartColumnResize={rIdx === 0 ? onStartColumnResize : undefined}
          />
        );
      })}
    </tr>
  );
});

const EMPTY_FORMULA_REFS: FormulaRefHighlight[] = [];

function TableSheetBlockInner({
  rows: propRows,
  meta: propMeta,
  readOnly = false,
  onChange,
}: TableSheetBlockProps) {
  const normalizedRows = useMemo(() => {
    const base =
      propRows && propRows.length > 0 ? propRows : DEFAULT_TABLE_ROWS;
    let maxCols = 1;
    let needsPad = false;
    for (let i = 0; i < base.length; i++) {
      if (base[i].length > maxCols) maxCols = base[i].length;
    }
    for (let i = 0; i < base.length; i++) {
      if (base[i].length < maxCols) {
        needsPad = true;
        break;
      }
    }
    if (!needsPad) return base;
    return base.map((r) =>
      r.length < maxCols ? [...r, ...Array(maxCols - r.length).fill('')] : r
    );
  }, [propRows]);

  const rowCount = normalizedRows.length;
  const colCount = normalizedRows[0]?.length || 1;

  const meta: TableSheetMeta = useMemo(
    () => ({
      hasHeaderRow: propMeta?.hasHeaderRow ?? true,
      hasHeaderCol: propMeta?.hasHeaderCol ?? false,
      striped: propMeta?.striped ?? false,
      sheetMode: propMeta?.sheetMode ?? false,
      toolbarMinimized: propMeta?.toolbarMinimized ?? false,
      colAligns: propMeta?.colAligns ?? EMPTY_ALIGN_ARRAY,
      colWidths: propMeta?.colWidths ?? EMPTY_NUM_ARRAY,
      summaryRow: propMeta?.summaryRow ?? EMPTY_SUMMARY_ARRAY,
      cellBg: propMeta?.cellBg ?? EMPTY_RECORD_STR,
      cellColor: propMeta?.cellColor ?? EMPTY_RECORD_STR,
      cellBold: propMeta?.cellBold ?? EMPTY_RECORD_BOOL,
    }),
    [propMeta]
  );

  const [activeCell, setActiveCell] = useState<{ r: number; c: number } | null>(
    null
  );
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [colorScope, setColorScope] = useState<'cell' | 'row' | 'col'>('cell');
  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
  const [gridPickerOpen, setGridPickerOpen] = useState(false);
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null);
  const [liveColWidths, setLiveColWidths] = useState<number[] | null>(null);
  const [formulaPickPreview, setFormulaPickPreview] = useState<{
    r1: number;
    c1: number;
    r2: number;
    c2: number;
  } | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const cellRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const pendingFocusRef = useRef<FocusMetaRequest | null>(null);
  const fxInputRef = useRef<HTMLInputElement | null>(null);
  const lastFormulaTargetRef = useRef<'cell' | 'fx'>('cell');
  const formulaPickSpanRef = useRef<{ start: number; end: number } | null>(null);

  const latestRowsRef = useRef<string[][]>(normalizedRows);
  latestRowsRef.current = normalizedRows;
  const latestMetaRef = useRef<TableSheetMeta>(meta);
  latestMetaRef.current = meta;
  const latestOnChangeRef = useRef(onChange);
  latestOnChangeRef.current = onChange;
  const latestActiveCellRef = useRef(activeCell);
  latestActiveCellRef.current = activeCell;
  const latestReadOnlyRef = useRef(readOnly);
  latestReadOnlyRef.current = readOnly;
  const liveColWidthsRef = useRef<number[] | null>(null);
  liveColWidthsRef.current = liveColWidths;

  const resizingRef = useRef<{
    colIdx: number;
    startX: number;
    startWidth: number;
  } | null>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest('[data-custom-color-popover="true"]')) {
        return;
      }
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setActiveCell(null);
        setColorMenuOpen(false);
        setOptionsMenuOpen(false);
        setGridPickerOpen(false);
        formulaPickSpanRef.current = null;
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const evaluatedFormulaMap = useMemo(() => {
    let hasFormula = false;
    for (let r = 0; r < normalizedRows.length; r++) {
      const row = normalizedRows[r];
      for (let c = 0; c < row.length; c++) {
        if (row[c].trimStart().startsWith('=')) {
          hasFormula = true;
          break;
        }
      }
      if (hasFormula) break;
    }
    if (!hasFormula) return null;
    const map = new Map<string, string>();
    for (let r = 0; r < normalizedRows.length; r++) {
      const row = normalizedRows[r];
      for (let c = 0; c < row.length; c++) {
        if (row[c].trimStart().startsWith('=')) {
          const res = evaluateSheetFormula(row[c], normalizedRows, r, c);
          if (res !== null) map.set(`${r},${c}`, res);
        }
      }
    }
    return map;
  }, [normalizedRows]);

  const commit = useCallback(
    (nextRows: string[][], nextMetaPatch?: Partial<TableSheetMeta>) => {
      latestOnChangeRef.current(nextRows, {
        ...latestMetaRef.current,
        ...(nextMetaPatch || {}),
      });
    },
    []
  );

  const focusCell = useCallback(
    (r: number, c: number, selectAll = false, caretPos?: number) => {
      const curRows = latestRowsRef.current;
      const maxR = Math.max(0, curRows.length - 1);
      const maxC = Math.max(0, (curRows[0]?.length || 1) - 1);
      const clampedR = Math.max(0, Math.min(maxR, r));
      const clampedC = Math.max(0, Math.min(maxC, c));
      formulaPickSpanRef.current = null;
      lastFormulaTargetRef.current = 'cell';
      pendingFocusRef.current = {
        r: clampedR,
        c: clampedC,
        selectAll,
        caretPos,
      };
      setActiveCell({ r: clampedR, c: clampedC });
      const existing = cellRefs.current.get(`${clampedR},${clampedC}`);
      if (existing) {
        window.requestAnimationFrame(() => {
          existing.focus();
          try {
            if (selectAll) existing.select();
            else if (typeof caretPos === 'number') {
              existing.setSelectionRange(caretPos, caretPos);
            }
          } catch {
            // ignore
          }
        });
      }
    },
    []
  );

  const activateCellImmediate = useCallback((r: number, c: number) => {
    lastFormulaTargetRef.current = 'cell';
    formulaPickSpanRef.current = null;
    setActiveCell((prev) => (prev && prev.r === r && prev.c === c ? prev : { r, c }));
  }, []);

  const updateCellText = useCallback(
    (rIdx: number, cIdx: number, value: string) => {
      const curRows = latestRowsRef.current;
      const nextRows = curRows.map((row, ri) =>
        ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? value : cell)) : row
      );
      commit(nextRows);
    },
    [commit]
  );

  const handleCellTextChange = useCallback(
    (rIdx: number, cIdx: number, value: string) => {
      formulaPickSpanRef.current = null;
      updateCellText(rIdx, cIdx, value);
    },
    [updateCellText]
  );

  const insertRowAt = useCallback(
    (targetIndex: number) => {
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      const rLen = curRows.length;
      const cLen = curRows[0]?.length || 1;
      const idx = Math.max(0, Math.min(rLen, targetIndex));
      const newRow = Array(cLen).fill('');
      const nextRows = rewriteRowsFormulas(
        [...curRows.slice(0, idx), newRow, ...curRows.slice(idx)],
        { kind: 'insertRow', idx }
      );

      const shiftRecord = <T,>(rec: Record<string, T> = {}) => {
        if (Object.keys(rec).length === 0) return rec;
        const out: Record<string, T> = {};
        for (const [k, v] of Object.entries(rec)) {
          const [rs, cs] = k.split(',');
          const r = Number(rs);
          const c = Number(cs);
          if (Number.isFinite(r) && Number.isFinite(c)) {
            out[`${r >= idx ? r + 1 : r},${c}`] = v;
          }
        }
        return out;
      };

      commit(nextRows, {
        cellBg: shiftRecord(curMeta.cellBg),
        cellColor: shiftRecord(curMeta.cellColor),
        cellBold: shiftRecord(curMeta.cellBold),
      });
      focusCell(idx, latestActiveCellRef.current?.c ?? 0);
    },
    [commit, focusCell]
  );

  const duplicateRowAt = useCallback(
    (rIdx: number) => {
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      if (rIdx < 0 || rIdx >= curRows.length) return;
      const copy = curRows[rIdx].map((cell) =>
        rewriteFormulaRefs(cell, {
          kind: 'duplicateRow',
          idx: rIdx,
          isClonedRow: true,
        })
      );
      const baseShifted = rewriteRowsFormulas(curRows, {
        kind: 'duplicateRow',
        idx: rIdx,
        isClonedRow: false,
      });
      const nextRows = [
        ...baseShifted.slice(0, rIdx + 1),
        copy,
        ...baseShifted.slice(rIdx + 1),
      ];

      const dupRowRecord = <T,>(rec: Record<string, T> = {}) => {
        if (Object.keys(rec).length === 0) return rec;
        const out: Record<string, T> = {};
        for (const [k, v] of Object.entries(rec)) {
          const [rs, cs] = k.split(',');
          const r = Number(rs);
          const c = Number(cs);
          if (!Number.isFinite(r) || !Number.isFinite(c)) continue;
          if (r === rIdx) {
            out[`${r},${c}`] = v;
            out[`${r + 1},${c}`] = v;
          } else {
            out[`${r > rIdx ? r + 1 : r},${c}`] = v;
          }
        }
        return out;
      };

      commit(nextRows, {
        cellBg: dupRowRecord(curMeta.cellBg),
        cellColor: dupRowRecord(curMeta.cellColor),
        cellBold: dupRowRecord(curMeta.cellBold),
      });
      focusCell(rIdx + 1, latestActiveCellRef.current?.c ?? 0);
    },
    [commit, focusCell]
  );

  const moveRow = useCallback(
    (rIdx: number, dir: -1 | 1) => {
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      const target = rIdx + dir;
      if (target < 0 || target >= curRows.length) return;
      const spliced = [...curRows];
      const [moved] = spliced.splice(rIdx, 1);
      spliced.splice(target, 0, moved);
      const nextRows = rewriteRowsFormulas(spliced, {
        kind: 'moveRow',
        from: rIdx,
        to: target,
      });

      const swapRowKeys = <T,>(rec: Record<string, T> = {}) => {
        if (Object.keys(rec).length === 0) return rec;
        const out: Record<string, T> = {};
        for (const [k, v] of Object.entries(rec)) {
          const [rs, cs] = k.split(',');
          const r = Number(rs);
          const c = Number(cs);
          if (r === rIdx) out[`${target},${c}`] = v;
          else if (r === target) out[`${rIdx},${c}`] = v;
          else out[k] = v;
        }
        return out;
      };

      commit(nextRows, {
        cellBg: swapRowKeys(curMeta.cellBg),
        cellColor: swapRowKeys(curMeta.cellColor),
        cellBold: swapRowKeys(curMeta.cellBold),
      });
      setActiveCell({ r: target, c: latestActiveCellRef.current?.c ?? 0 });
    },
    [commit]
  );

  const deleteRowAt = useCallback(
    (rIdx: number) => {
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      const cLen = curRows[0]?.length || 1;
      if (curRows.length <= 1) {
        commit([Array(cLen).fill('')], {
          cellBg: {},
          cellColor: {},
          cellBold: {},
        });
        return;
      }
      const nextRows = rewriteRowsFormulas(
        curRows.filter((_, idx) => idx !== rIdx),
        { kind: 'deleteRow', idx: rIdx }
      );
      const pruneRecord = <T,>(rec: Record<string, T> = {}) => {
        if (Object.keys(rec).length === 0) return rec;
        const out: Record<string, T> = {};
        for (const [k, v] of Object.entries(rec)) {
          const [rs, cs] = k.split(',');
          const r = Number(rs);
          const c = Number(cs);
          if (r === rIdx) continue;
          out[`${r > rIdx ? r - 1 : r},${c}`] = v;
        }
        return out;
      };
      commit(nextRows, {
        cellBg: pruneRecord(curMeta.cellBg),
        cellColor: pruneRecord(curMeta.cellColor),
        cellBold: pruneRecord(curMeta.cellBold),
      });
      setActiveCell({
        r: Math.max(0, Math.min(nextRows.length - 1, rIdx)),
        c: latestActiveCellRef.current?.c ?? 0,
      });
    },
    [commit]
  );

  const insertColAt = useCallback(
    (targetIndex: number) => {
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      const cLen = curRows[0]?.length || 1;
      const idx = Math.max(0, Math.min(cLen, targetIndex));
      const nextRows = rewriteRowsFormulas(
        curRows.map((row, rIdx) => {
          const defaultCell =
            rIdx === 0 && curMeta.hasHeaderRow ? `Column ${idx + 1}` : '';
          return [...row.slice(0, idx), defaultCell, ...row.slice(idx)];
        }),
        { kind: 'insertCol', idx }
      );
      const nextAligns = [...(curMeta.colAligns || [])];
      while (nextAligns.length < cLen) nextAligns.push('left');
      nextAligns.splice(idx, 0, 'left');

      const nextWidths = [...(curMeta.colWidths || [])];
      if (nextWidths.length > 0) {
        nextWidths.splice(idx, 0, 140);
      }

      const nextSummary = [...(curMeta.summaryRow || [])];
      if (nextSummary.length > 0) {
        while (nextSummary.length < cLen) nextSummary.push('none');
        nextSummary.splice(idx, 0, 'sum');
      }

      const shiftColRecord = <T,>(rec: Record<string, T> = {}) => {
        if (Object.keys(rec).length === 0) return rec;
        const out: Record<string, T> = {};
        for (const [k, v] of Object.entries(rec)) {
          const [rs, cs] = k.split(',');
          const r = Number(rs);
          const c = Number(cs);
          if (Number.isFinite(r) && Number.isFinite(c)) {
            out[`${r},${c >= idx ? c + 1 : c}`] = v;
          }
        }
        return out;
      };

      commit(nextRows, {
        colAligns: nextAligns,
        colWidths: nextWidths,
        summaryRow: nextSummary,
        cellBg: shiftColRecord(curMeta.cellBg),
        cellColor: shiftColRecord(curMeta.cellColor),
        cellBold: shiftColRecord(curMeta.cellBold),
      });
      focusCell(latestActiveCellRef.current?.r ?? 0, idx);
    },
    [commit, focusCell]
  );

  const moveCol = useCallback(
    (cIdx: number, dir: -1 | 1) => {
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      const cLen = curRows[0]?.length || 1;
      const target = cIdx + dir;
      if (target < 0 || target >= cLen) return;
      const nextRows = rewriteRowsFormulas(
        curRows.map((row) => {
          const copy = [...row];
          const [moved] = copy.splice(cIdx, 1);
          copy.splice(target, 0, moved);
          return copy;
        }),
        { kind: 'moveCol', from: cIdx, to: target }
      );
      const nextAligns = Array.from(
        { length: cLen },
        (_, i) => curMeta.colAligns?.[i] ?? 'left'
      );
      const [movedAlign] = nextAligns.splice(cIdx, 1);
      nextAligns.splice(target, 0, movedAlign);

      let nextWidths = curMeta.colWidths;
      if (curMeta.colWidths && curMeta.colWidths.length > 0) {
        const wCopy = Array.from(
          { length: cLen },
          (_, i) => curMeta.colWidths?.[i] ?? 0
        );
        const [mw] = wCopy.splice(cIdx, 1);
        wCopy.splice(target, 0, mw);
        nextWidths = wCopy;
      }

      let nextSummary = curMeta.summaryRow;
      if (curMeta.summaryRow && curMeta.summaryRow.length > 0) {
        const sCopy: TableSummaryFn[] = Array.from(
          { length: cLen },
          (_, i) => curMeta.summaryRow?.[i] ?? (i === 0 ? 'count' : 'sum')
        );
        const [ms] = sCopy.splice(cIdx, 1);
        sCopy.splice(target, 0, ms);
        nextSummary = sCopy;
      }

      const swapColKeys = <T,>(rec: Record<string, T> = {}) => {
        if (Object.keys(rec).length === 0) return rec;
        const out: Record<string, T> = {};
        for (const [k, v] of Object.entries(rec)) {
          const [rs, cs] = k.split(',');
          const r = Number(rs);
          const c = Number(cs);
          if (c === cIdx) out[`${r},${target}`] = v;
          else if (c === target) out[`${r},${cIdx}`] = v;
          else out[k] = v;
        }
        return out;
      };

      commit(nextRows, {
        colAligns: nextAligns,
        colWidths: nextWidths,
        summaryRow: nextSummary,
        cellBg: swapColKeys(curMeta.cellBg),
        cellColor: swapColKeys(curMeta.cellColor),
        cellBold: swapColKeys(curMeta.cellBold),
      });
      setActiveCell({ r: latestActiveCellRef.current?.r ?? 0, c: target });
    },
    [commit]
  );

  const deleteColAt = useCallback(
    (cIdx: number) => {
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      const cLen = curRows[0]?.length || 1;
      if (cLen <= 1) {
        commit(
          curRows.map(() => ['']),
          { cellBg: {}, cellColor: {}, cellBold: {} }
        );
        return;
      }
      const nextRows = rewriteRowsFormulas(
        curRows.map((row) => row.filter((_, idx) => idx !== cIdx)),
        { kind: 'deleteCol', idx: cIdx }
      );
      const nextAligns = (curMeta.colAligns || []).filter((_, idx) => idx !== cIdx);
      const nextWidths = (curMeta.colWidths || []).filter((_, idx) => idx !== cIdx);
      const nextSummary = (curMeta.summaryRow || []).filter((_, idx) => idx !== cIdx);
      const pruneColRecord = <T,>(rec: Record<string, T> = {}) => {
        if (Object.keys(rec).length === 0) return rec;
        const out: Record<string, T> = {};
        for (const [k, v] of Object.entries(rec)) {
          const [rs, cs] = k.split(',');
          const r = Number(rs);
          const c = Number(cs);
          if (c === cIdx) continue;
          out[`${r},${c > cIdx ? c - 1 : c}`] = v;
        }
        return out;
      };
      commit(nextRows, {
        colAligns: nextAligns,
        colWidths: nextWidths,
        summaryRow: nextSummary,
        cellBg: pruneColRecord(curMeta.cellBg),
        cellColor: pruneColRecord(curMeta.cellColor),
        cellBold: pruneColRecord(curMeta.cellBold),
      });
      setActiveCell({
        r: latestActiveCellRef.current?.r ?? 0,
        c: Math.max(0, Math.min(cLen - 2, cIdx)),
      });
    },
    [commit]
  );

  const sortColumn = useCallback(
    (cIdx: number, direction: 'asc' | 'desc') => {
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      if (curRows.length <= 1) return;
      const startRow = curMeta.hasHeaderRow ? 1 : 0;
      const headerSlice = curRows.slice(0, startRow);
      const bodyIndexed = curRows
        .slice(startRow)
        .map((row, offset) => ({ row, oldR: startRow + offset }));
      if (bodyIndexed.length <= 1) return;

      bodyIndexed.sort((a, b) => {
        const va = (a.row[cIdx] ?? '').trim();
        const vb = (b.row[cIdx] ?? '').trim();
        const na = parseNumericCell(va);
        const nb = parseNumericCell(vb);
        if (na !== null && nb !== null) {
          return direction === 'asc' ? na - nb : nb - na;
        }
        return direction === 'asc'
          ? va.localeCompare(vb, undefined, { numeric: true, sensitivity: 'base' })
          : vb.localeCompare(va, undefined, { numeric: true, sensitivity: 'base' });
      });

      const rowMap = new Map<number, number>();
      bodyIndexed.forEach((item, idx) => {
        rowMap.set(item.oldR, startRow + idx);
      });

      const nextRows = rewriteRowsFormulas(
        [...headerSlice, ...bodyIndexed.map((item) => item.row)],
        { kind: 'permuteRows', rowMap }
      );

      const permuteRowKeys = <T,>(rec: Record<string, T> = {}) => {
        if (Object.keys(rec).length === 0) return rec;
        const out: Record<string, T> = {};
        for (const [k, v] of Object.entries(rec)) {
          const [rs, cs] = k.split(',');
          const r = Number(rs);
          const c = Number(cs);
          if (Number.isFinite(r) && Number.isFinite(c)) {
            out[`${rowMap.get(r) ?? r},${c}`] = v;
          }
        }
        return out;
      };

      commit(nextRows, {
        cellBg: permuteRowKeys(curMeta.cellBg),
        cellColor: permuteRowKeys(curMeta.cellColor),
        cellBold: permuteRowKeys(curMeta.cellBold),
      });
    },
    [commit]
  );

  const setColumnAlign = useCallback(
    (cIdx: number, align: TableColAlign) => {
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      const cLen = curRows[0]?.length || 1;
      const nextAligns = Array.from(
        { length: cLen },
        (_, i) => curMeta.colAligns?.[i] ?? 'left'
      );
      nextAligns[cIdx] = align;
      commit(curRows, { colAligns: nextAligns });
    },
    [commit]
  );

  const applyBgColor = useCallback(
    (colorId: string) => {
      const ac = latestActiveCellRef.current;
      if (!ac) return;
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      const rLen = curRows.length;
      const cLen = curRows[0]?.length || 1;
      const nextBg = { ...(curMeta.cellBg || {}) };
      if (colorScope === 'cell') {
        const key = `${ac.r},${ac.c}`;
        if (colorId === 'default') delete nextBg[key];
        else nextBg[key] = colorId;
      } else if (colorScope === 'row') {
        for (let c = 0; c < cLen; c++) {
          const key = `${ac.r},${c}`;
          if (colorId === 'default') delete nextBg[key];
          else nextBg[key] = colorId;
        }
      } else if (colorScope === 'col') {
        for (let r = 0; r < rLen; r++) {
          const key = `${r},${ac.c}`;
          if (colorId === 'default') delete nextBg[key];
          else nextBg[key] = colorId;
        }
      }
      commit(curRows, { cellBg: nextBg });
    },
    [colorScope, commit]
  );

  const applyTextColor = useCallback(
    (colorId: string) => {
      const ac = latestActiveCellRef.current;
      if (!ac) return;
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      const rLen = curRows.length;
      const cLen = curRows[0]?.length || 1;
      const nextColor = { ...(curMeta.cellColor || {}) };
      if (colorScope === 'cell') {
        const key = `${ac.r},${ac.c}`;
        if (colorId === 'default') delete nextColor[key];
        else nextColor[key] = colorId;
      } else if (colorScope === 'row') {
        for (let c = 0; c < cLen; c++) {
          const key = `${ac.r},${c}`;
          if (colorId === 'default') delete nextColor[key];
          else nextColor[key] = colorId;
        }
      } else {
        for (let r = 0; r < rLen; r++) {
          const key = `${r},${ac.c}`;
          if (colorId === 'default') delete nextColor[key];
          else nextColor[key] = colorId;
        }
      }
      commit(curRows, { cellColor: nextColor });
    },
    [colorScope, commit]
  );

  const toggleActiveCellBold = useCallback(() => {
    const ac = latestActiveCellRef.current;
    if (!ac) return;
    const curRows = latestRowsRef.current;
    const curMeta = latestMetaRef.current;
    const key = `${ac.r},${ac.c}`;
    const nextBold = { ...(curMeta.cellBold || {}) };
    if (nextBold[key]) delete nextBold[key];
    else nextBold[key] = true;
    commit(curRows, { cellBold: nextBold });
  }, [commit]);

  const resizeTableGrid = useCallback(
    (targetRows: number, targetCols: number) => {
      const curRows = latestRowsRef.current;
      const curMeta = latestMetaRef.current;
      const rLen = curRows.length;
      const cLen = curRows[0]?.length || 1;
      const rCount = Math.max(1, targetRows);
      const cCount = Math.max(1, targetCols);
      const rawResized: string[][] = Array.from({ length: rCount }, (_, rIdx) =>
        Array.from({ length: cCount }, (__, cIdx) => {
          if (rIdx < rLen && cIdx < cLen) {
            return curRows[rIdx][cIdx];
          }
          return rIdx === 0 && curMeta.hasHeaderRow ? `Column ${cIdx + 1}` : '';
        })
      );
      const shrunk = rCount < rLen || cCount < cLen;
      const nextRows = shrunk
        ? rewriteRowsFormulas(rawResized, {
            kind: 'clampBounds',
            maxRows: rCount,
            maxCols: cCount,
          })
        : rawResized;
      const clampRecord = <T,>(rec: Record<string, T> = {}) => {
        if (!shrunk || Object.keys(rec).length === 0) return rec;
        const out: Record<string, T> = {};
        for (const [k, v] of Object.entries(rec)) {
          const [rs, cs] = k.split(',');
          const r = Number(rs);
          const c = Number(cs);
          if (r < rCount && c < cCount) out[k] = v;
        }
        return out;
      };
      commit(nextRows, shrunk ? {
        colAligns: (curMeta.colAligns || []).slice(0, cCount),
        colWidths: (curMeta.colWidths || []).slice(0, cCount),
        summaryRow: (curMeta.summaryRow || []).slice(0, cCount),
        cellBg: clampRecord(curMeta.cellBg),
        cellColor: clampRecord(curMeta.cellColor),
        cellBold: clampRecord(curMeta.cellBold),
      } : undefined);
      setGridPickerOpen(false);
    },
    [commit]
  );

  const handleCellPaste = useCallback(
    (
      e: React.ClipboardEvent<HTMLTextAreaElement>,
      startR: number,
      startC: number
    ) => {
      const rawText = e.clipboardData.getData('text/plain');
      if (!rawText) return;
      const hasTabs = rawText.includes('\t');
      const lines = rawText.replace(/\r\n/g, '\n').split('\n');
      const isMarkdownTable =
        lines.length >= 2 && lines.every((l) => !l.trim() || l.trim().includes('|'));

      if (!hasTabs && !isMarkdownTable && lines.length <= 1) {
        return;
      }

      let grid: string[][] = [];
      if (hasTabs) {
        grid = lines
          .filter((l, idx) => !(idx === lines.length - 1 && l === ''))
          .map((l) => l.split('\t'));
      } else if (isMarkdownTable) {
        grid = lines
          .filter((l) => l.trim() && !/^\s*\|?\s*[-:|\s]+\|?\s*$/.test(l))
          .map((l) =>
            l
              .trim()
              .replace(/^\|/, '')
              .replace(/\|$/, '')
              .split('|')
              .map((c) => c.trim())
          );
      } else {
        return;
      }

      if (grid.length === 0 || (grid.length === 1 && grid[0].length <= 1)) {
        return;
      }

      e.preventDefault();
      const curRows = latestRowsRef.current;
      const rLen = curRows.length;
      const cLen = curRows[0]?.length || 1;
      const neededRows = Math.max(rLen, startR + grid.length);
      const maxPastedCols = Math.max(...grid.map((r) => r.length));
      const neededCols = Math.max(cLen, startC + maxPastedCols);

      const nextRows = Array.from({ length: neededRows }, (_, rIdx) =>
        Array.from({ length: neededCols }, (__, cIdx) => {
          const pr = rIdx - startR;
          const pc = cIdx - startC;
          if (
            pr >= 0 &&
            pr < grid.length &&
            pc >= 0 &&
            pc < (grid[pr]?.length ?? 0)
          ) {
            return grid[pr][pc];
          }
          return curRows[rIdx]?.[cIdx] ?? '';
        })
      );
      commit(nextRows);
    },
    [commit]
  );

  const startColumnResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, colIdx: number) => {
      e.preventDefault();
      e.stopPropagation();
      const curMeta = latestMetaRef.current;
      const cLen = latestRowsRef.current[0]?.length || 1;
      const thEl = e.currentTarget.parentElement;
      const currentWidth =
        curMeta.colWidths?.[colIdx] || thEl?.getBoundingClientRect().width || 140;
      resizingRef.current = {
        colIdx,
        startX: e.clientX,
        startWidth: currentWidth,
      };

      const onPointerMove = (ev: PointerEvent) => {
        const r = resizingRef.current;
        if (!r) return;
        const nextW = Math.max(
          76,
          Math.min(540, Math.round(r.startWidth + (ev.clientX - r.startX)))
        );
        const baseWidths = liveColWidthsRef.current ?? curMeta.colWidths ?? [];
        const nextWidths = Array.from(
          { length: cLen },
          (_, idx) => baseWidths[idx] ?? 0
        );
        nextWidths[r.colIdx] = nextW;
        setLiveColWidths(nextWidths);
      };

      const onPointerUp = () => {
        const finalWidths = liveColWidthsRef.current;
        resizingRef.current = null;
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        if (finalWidths) {
          setLiveColWidths(null);
          commit(latestRowsRef.current, { colWidths: finalWidths });
        }
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    },
    [commit]
  );

  const hasAnySummary = Boolean(
    meta.summaryRow && meta.summaryRow.some((fn) => fn && fn !== 'none')
  );

  const columnSummaries = useMemo(() => {
    if (!hasAnySummary) return EMPTY_STRING_ARRAY;
    const startR = meta.hasHeaderRow ? 1 : 0;
    return Array.from({ length: colCount }, (_, cIdx) => {
      const fn: TableSummaryFn =
        meta.summaryRow?.[cIdx] ?? (cIdx === 0 ? 'count' : 'sum');
      if (fn === 'none') return '';
      const nums: number[] = [];
      let nonEmptyCount = 0;
      for (let r = startR; r < rowCount; r++) {
        const raw = (normalizedRows[r]?.[cIdx] ?? '').trim();
        if (raw) nonEmptyCount++;
        const evalVal = evaluatedFormulaMap?.get(`${r},${cIdx}`);
        const val =
          raw.startsWith('=') && evalVal !== undefined
            ? parseNumericCell(evalVal)
            : parseNumericCell(raw);
        if (val !== null) nums.push(val);
      }
      if (fn === 'count') return `# ${nonEmptyCount}`;
      if (nums.length === 0) return '—';
      if (fn === 'sum') {
        return `Σ ${formatComputedNumber(nums.reduce((a, b) => a + b, 0))}`;
      }
      if (fn === 'avg') {
        return `x̄ ${formatComputedNumber(nums.reduce((a, b) => a + b, 0) / nums.length)}`;
      }
      if (fn === 'min') {
        return `Min ${formatComputedNumber(Math.min(...nums))}`;
      }
      if (fn === 'max') {
        return `Max ${formatComputedNumber(Math.max(...nums))}`;
      }
      return '';
    });
  }, [hasAnySummary, colCount, meta.summaryRow, meta.hasHeaderRow, rowCount, normalizedRows, evaluatedFormulaMap]);

  const copyTableAs = useCallback(async (format: 'markdown' | 'csv') => {
    const curRows = latestRowsRef.current;
    const curMeta = latestMetaRef.current;
    const cLen = curRows[0]?.length || 1;
    let text = '';
    if (format === 'csv') {
      text = curRows
        .map((row) =>
          row
            .map((cell) => `"${(cell ?? '').replace(/"/g, '""')}"`)
            .join(',')
        )
        .join('\n');
    } else {
      const header = `| ${curRows[0].join(' | ')} |`;
      const sep = `| ${Array.from({ length: cLen }, (_, i) => {
        const al = curMeta.colAligns?.[i] ?? 'left';
        return al === 'center' ? ':---:' : al === 'right' ? '---:' : ':---';
      }).join(' | ')} |`;
      const body = curRows.slice(1).map((r) => `| ${r.join(' | ')} |`);
      text = [header, sep, ...body].join('\n');
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFeedback(format === 'csv' ? 'CSV copied' : 'Markdown copied');
      window.setTimeout(() => setCopiedFeedback(null), 1600);
    } catch {
      // ignore clipboard error
    }
  }, []);

  const downloadCsv = useCallback(() => {
    const curRows = latestRowsRef.current;
    const csv = curRows
      .map((row) =>
        row
          .map((cell) => `"${(cell ?? '').replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jivanlekh-sheet-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const activeColAlign: TableColAlign = activeCell
    ? meta.colAligns?.[activeCell.c] ?? 'left'
    : 'left';

  const activeCellValue = activeCell
    ? normalizedRows[activeCell.r]?.[activeCell.c] ?? ''
    : '';

  const isEditingFormula = Boolean(
    !readOnly && activeCell && activeCellValue.trim().startsWith('=')
  );
  const showSheetCoords = Boolean(meta.sheetMode || isEditingFormula);

  const formulaRefHighlights = useMemo(
    () =>
      isEditingFormula
        ? extractFormulaRefs(activeCellValue, rowCount, colCount)
        : EMPTY_FORMULA_REFS,
    [isEditingFormula, activeCellValue, rowCount, colCount]
  );

  const getActiveFormulaInputEl = useCallback(():
    | HTMLInputElement
    | HTMLTextAreaElement
    | null => {
    const ac = latestActiveCellRef.current;
    if (!ac) return null;
    if (lastFormulaTargetRef.current === 'fx' && fxInputRef.current) {
      return fxInputRef.current;
    }
    return (
      cellRefs.current.get(`${ac.r},${ac.c}`) ?? fxInputRef.current
    );
  }, []);

  const isFormulaPointModeReady = useCallback((): boolean => {
    const ac = latestActiveCellRef.current;
    if (latestReadOnlyRef.current || !ac) return false;
    const raw = latestRowsRef.current[ac.r]?.[ac.c] ?? '';
    if (!raw.trim().startsWith('=')) return false;

    const inputEl = getActiveFormulaInputEl();
    const caret = inputEl?.selectionStart ?? raw.length;
    if (
      formulaPickSpanRef.current &&
      caret >= formulaPickSpanRef.current.start &&
      caret <= formulaPickSpanRef.current.end
    ) {
      return true;
    }
    const before = raw.slice(0, caret).trimEnd();
    if (!before) return false;
    const lastCh = before[before.length - 1];
    return /[=(,;:+*/^&<>!-]/.test(lastCh);
  }, [getActiveFormulaInputEl]);

  const formatCellOrRangeRef = (
    r1: number,
    c1: number,
    r2: number,
    c2: number
  ): string => {
    const minR = Math.min(r1, r2);
    const maxR = Math.max(r1, r2);
    const minC = Math.min(c1, c2);
    const maxC = Math.max(c1, c2);
    const startRef = `${colIndexToLetter(minC)}${minR + 1}`;
    if (minR === maxR && minC === maxC) return startRef;
    return `${startRef}:${colIndexToLetter(maxC)}${maxR + 1}`;
  };

  const insertOrReplaceFormulaRefToken = useCallback(
    (refToken: string) => {
      const ac = latestActiveCellRef.current;
      if (!ac) return;
      const curVal = latestRowsRef.current[ac.r]?.[ac.c] ?? '';
      const inputEl = getActiveFormulaInputEl();
      let span = formulaPickSpanRef.current;
      if (!span) {
        const start = inputEl?.selectionStart ?? curVal.length;
        const end = inputEl?.selectionEnd ?? start;
        span = { start, end };
      }
      const nextVal =
        curVal.slice(0, span.start) + refToken + curVal.slice(span.end);
      const nextEnd = span.start + refToken.length;
      formulaPickSpanRef.current = { start: span.start, end: nextEnd };
      updateCellText(ac.r, ac.c, nextVal);
      window.requestAnimationFrame(() => {
        const target = getActiveFormulaInputEl();
        if (target) {
          target.focus();
          try {
            target.setSelectionRange(nextEnd, nextEnd);
          } catch {
            // ignore
          }
        }
      });
    },
    [getActiveFormulaInputEl, updateCellText]
  );

  const handleCellPointerDownCapture = useCallback(
    (e: React.PointerEvent<HTMLElement>, startR: number, startC: number) => {
      const ac = latestActiveCellRef.current;
      if (!ac) return;
      if (startR === ac.r && startC === ac.c) return;
      if (!isFormulaPointModeReady()) return;

      e.preventDefault();
      e.stopPropagation();

      const anchor = { r: startR, c: startC };
      setFormulaPickPreview({ r1: startR, c1: startC, r2: startR, c2: startC });
      insertOrReplaceFormulaRefToken(
        formatCellOrRangeRef(startR, startC, startR, startC)
      );

      const onPointerMove = (ev: PointerEvent) => {
        const el = document
          .elementFromPoint(ev.clientX, ev.clientY)
          ?.closest<HTMLElement>('[data-sheet-cell-r]');
        if (!el) return;
        const hr = Number(el.dataset.sheetCellR);
        const hc = Number(el.dataset.sheetCellC);
        if (!Number.isFinite(hr) || !Number.isFinite(hc)) return;
        if (hr === ac.r && hc === ac.c) return;
        setFormulaPickPreview({
          r1: Math.min(anchor.r, hr),
          c1: Math.min(anchor.c, hc),
          r2: Math.max(anchor.r, hr),
          c2: Math.max(anchor.c, hc),
        });
        insertOrReplaceFormulaRefToken(
          formatCellOrRangeRef(anchor.r, anchor.c, hr, hc)
        );
      };

      const onPointerUp = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        setFormulaPickPreview(null);
        window.requestAnimationFrame(() => {
          const target = getActiveFormulaInputEl();
          const pos = formulaPickSpanRef.current?.end;
          if (target && typeof pos === 'number') {
            target.focus();
            try {
              target.setSelectionRange(pos, pos);
            } catch {
              // ignore
            }
          }
        });
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    },
    [getActiveFormulaInputEl, insertOrReplaceFormulaRefToken, isFormulaPointModeReady]
  );

  const finalizeFormulaParenthesesIfNeeded = useCallback(
    (rIdx: number, cIdx: number, val: string) => {
      if (!val.trim().startsWith('=')) return;
      let openCount = 0;
      let inQuote = false;
      for (let k = 0; k < val.length; k++) {
        const ch = val[k];
        if (ch === '"') inQuote = !inQuote;
        else if (!inQuote) {
          if (ch === '(') openCount++;
          else if (ch === ')' && openCount > 0) openCount--;
        }
      }
      if (openCount > 0) {
        updateCellText(rIdx, cIdx, val + ')'.repeat(openCount));
      }
    },
    [updateCellText]
  );

  const handleCellKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLTextAreaElement>,
      rIdx: number,
      cIdx: number,
      cell: string
    ) => {
      const curRows = latestRowsRef.current;
      const rLen = curRows.length;
      const cLen = curRows[0]?.length || 1;
      const ro = latestReadOnlyRef.current;
      const editingFormulaNow = !ro && cell.trim().startsWith('=');

      if (e.key === 'Tab') {
        e.preventDefault();
        finalizeFormulaParenthesesIfNeeded(rIdx, cIdx, cell);
        if (e.shiftKey) {
          if (cIdx > 0) focusCell(rIdx, cIdx - 1);
          else if (rIdx > 0) focusCell(rIdx - 1, cLen - 1);
        } else {
          if (cIdx < cLen - 1) {
            focusCell(rIdx, cIdx + 1);
          } else if (rIdx < rLen - 1) {
            focusCell(rIdx + 1, 0);
          } else if (!ro) {
            insertRowAt(rLen);
          }
        }
      } else if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        finalizeFormulaParenthesesIfNeeded(rIdx, cIdx, cell);
        if (rIdx < rLen - 1) {
          focusCell(rIdx + 1, cIdx);
        } else if (!ro) {
          insertRowAt(rLen);
          focusCell(rLen, cIdx);
        }
      } else if (
        e.key === 'ArrowUp' &&
        rIdx > 0 &&
        !cell.includes('\n') &&
        !editingFormulaNow
      ) {
        e.preventDefault();
        focusCell(rIdx - 1, cIdx);
      } else if (
        e.key === 'ArrowDown' &&
        rIdx < rLen - 1 &&
        !cell.includes('\n') &&
        !editingFormulaNow
      ) {
        e.preventDefault();
        focusCell(rIdx + 1, cIdx);
      }
    },
    [finalizeFormulaParenthesesIfNeeded, focusCell, insertRowAt]
  );

  const formulaPrefixMatch = isEditingFormula
    ? /(?:^|[=(,;:+*/^&<>!-\s])([A-Za-z]+)$/.exec(activeCellValue)
    : null;
  const typedFnPrefix = formulaPrefixMatch?.[1]?.toUpperCase() ?? '';
  const matchingFunctions = useMemo(() => {
    if (!isEditingFormula) return [];
    if (activeCellValue.trim() === '=') {
      return EXCEL_FUNCTION_CATALOG.slice(0, 7);
    }
    if (typedFnPrefix && !/^[A-Z]{1,3}\d+$/i.test(typedFnPrefix)) {
      return EXCEL_FUNCTION_CATALOG.filter((f) =>
        f.name.startsWith(typedFnPrefix)
      ).slice(0, 6);
    }
    return [];
  }, [isEditingFormula, activeCellValue, typedFnPrefix]);

  const applyFormulaFunctionTemplate = (insertStr: string) => {
    if (!activeCell) return;
    formulaPickSpanRef.current = null;
    const cur = activeCellValue;
    let nextVal = cur;
    if (cur.trim() === '=') {
      nextVal = `=${insertStr}`;
    } else if (formulaPrefixMatch && typedFnPrefix) {
      const prefixStart = cur.length - typedFnPrefix.length;
      nextVal = cur.slice(0, prefixStart) + insertStr;
    } else {
      nextVal = cur + insertStr;
    }
    updateCellText(activeCell.r, activeCell.c, nextVal);
    window.requestAnimationFrame(() => {
      const target = getActiveFormulaInputEl();
      if (target) {
        target.focus();
        try {
          target.setSelectionRange(nextVal.length, nextVal.length);
        } catch {
          // ignore
        }
      }
    });
  };

  const handleInsertSumAt = useCallback(
    (r: number, c: number) => {
      updateCellText(r, c, '=SUM(');
      focusCell(r, c, false, 5);
    },
    [focusCell, updateCellText]
  );

  const handleToggleMetaBool = useCallback(
    (
      key:
        | 'hasHeaderRow'
        | 'hasHeaderCol'
        | 'striped'
        | 'sheetMode'
        | 'toolbarMinimized'
    ) => {
      const curMeta = latestMetaRef.current;
      commit(latestRowsRef.current, { [key]: !curMeta[key] });
    },
    [commit]
  );

  const handleToggleSummary = useCallback(() => {
    const curRows = latestRowsRef.current;
    const curMeta = latestMetaRef.current;
    const cLen = curRows[0]?.length || 1;
    const currentlyHas = Boolean(
      curMeta.summaryRow && curMeta.summaryRow.some((fn) => fn && fn !== 'none')
    );
    const nextSummary: TableSummaryFn[] = currentlyHas
      ? []
      : Array.from({ length: cLen }, (_, i) => (i === 0 ? 'count' : 'sum'));
    commit(curRows, { summaryRow: nextSummary });
  }, [commit]);

  const handleEqualizeColWidths = useCallback(() => {
    commit(latestRowsRef.current, { colWidths: [] });
  }, [commit]);

  const handleCloseOptionsMenu = useCallback(() => {
    setOptionsMenuOpen(false);
  }, []);

  const effectiveColWidths = liveColWidths ?? meta.colWidths ?? EMPTY_NUM_ARRAY;
  const colAligns = meta.colAligns ?? EMPTY_ALIGN_ARRAY;
  const cellBg = meta.cellBg ?? EMPTY_RECORD_STR;
  const cellColor = meta.cellColor ?? EMPTY_RECORD_STR;
  const cellBold = meta.cellBold ?? EMPTY_RECORD_BOOL;

  const activeFormulaPreviewVal = useMemo(() => {
    if (!isEditingFormula || !activeCell) return '0';
    return (
      evaluateSheetFormula(
        activeCellValue,
        normalizedRows,
        activeCell.r,
        activeCell.c
      ) ?? '0'
    );
  }, [isEditingFormula, activeCell, activeCellValue, normalizedRows]);

  const renderMoreOptions = () => {
    if (!optionsMenuOpen) return null;
    return (
      <SheetMoreOptionsPopover
        activeCell={activeCell}
        rowCount={rowCount}
        colCount={colCount}
        hasHeaderRow={Boolean(meta.hasHeaderRow)}
        hasHeaderCol={Boolean(meta.hasHeaderCol)}
        striped={Boolean(meta.striped)}
        sheetMode={Boolean(meta.sheetMode)}
        hasAnySummary={hasAnySummary}
        toolbarMinimized={Boolean(meta.toolbarMinimized)}
        hasCustomColWidths={(meta.colWidths?.length ?? 0) > 0}
        onInsertRowAt={insertRowAt}
        onInsertColAt={insertColAt}
        onMoveRow={moveRow}
        onMoveCol={moveCol}
        onSortCol={sortColumn}
        onDuplicateRowAt={duplicateRowAt}
        onDeleteRowAt={deleteRowAt}
        onDeleteColAt={deleteColAt}
        onInsertSumAt={handleInsertSumAt}
        onToggleMetaBool={handleToggleMetaBool}
        onToggleSummary={handleToggleSummary}
        onEqualizeColWidths={handleEqualizeColWidths}
        onCopyAs={copyTableAs}
        onDownloadCsv={downloadCsv}
        onClose={handleCloseOptionsMenu}
      />
    );
  };

  return (
    <div
      ref={rootRef}
      data-no-drawer-swipe="true"
      className="my-2 select-none group/table relative"
    >
      {/* Contextual Minimizable Top Toolbar + 3-Dot Menu */}
      {!readOnly &&
        (meta.toolbarMinimized ? (
          <div className="mb-1 flex items-center justify-between gap-2 px-2 py-0.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/75">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="h-5 px-1.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 shrink-0">
                <Table2 className="w-2.5 h-2.5" />
                {activeCell
                  ? `${colIndexToLetter(activeCell.c)}${activeCell.r + 1}`
                  : `${rowCount}×${colCount}`}
              </span>
              {activeCell && activeCellValue.trim().startsWith('=') && (
                <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 truncate">
                  {activeCellValue}
                </span>
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <TooltipHint label="Expand Table Toolbar" side="top">
                <button
                  type="button"
                  onClick={() =>
                    commit(normalizedRows, { toolbarMinimized: false })
                  }
                  aria-label="Expand Table Toolbar"
                  className="h-5.5 px-1.5 rounded-md hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-semibold inline-flex items-center gap-1 transition-colors"
                >
                  <ChevronDown className="w-3 h-3" />
                  <span>Tools</span>
                </button>
              </TooltipHint>

              <div className="relative">
                <TooltipHint label="More Table & Sheet Options" side="top">
                  <button
                    type="button"
                    aria-label="More table options"
                    onClick={() => {
                      setOptionsMenuOpen((v) => !v);
                      setColorMenuOpen(false);
                      setGridPickerOpen(false);
                    }}
                    className={`w-6 h-5.5 rounded-md flex items-center justify-center transition-colors ${
                      optionsMenuOpen
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </TooltipHint>
                {renderMoreOptions()}
              </div>
            </div>
          </div>
        ) : (
          <div className="mb-1.5 flex items-center justify-between gap-1 flex-wrap px-2 py-1 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 shadow-2xs">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="h-6 px-1.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 text-[10.5px] font-mono font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                <Table2 className="w-3 h-3" />
                {activeCell
                  ? `${colIndexToLetter(activeCell.c)}${activeCell.r + 1}`
                  : `${rowCount}×${colCount}`}
              </span>

              <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

              <TooltipHint label="Add Row Below" side="top">
                <button
                  type="button"
                  onClick={() =>
                    insertRowAt(activeCell ? activeCell.r + 1 : rowCount)
                  }
                  className="h-6 px-1.5 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10.5px] font-semibold inline-flex items-center gap-0.5"
                >
                  <Plus className="w-2.5 h-2.5 text-emerald-600" />
                  <span>Row</span>
                </button>
              </TooltipHint>

              <TooltipHint label="Add Column Right" side="top">
                <button
                  type="button"
                  onClick={() =>
                    insertColAt(activeCell ? activeCell.c + 1 : colCount)
                  }
                  className="h-6 px-1.5 rounded-md hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10.5px] font-semibold inline-flex items-center gap-0.5"
                >
                  <Plus className="w-2.5 h-2.5 text-sky-600" />
                  <span>Col</span>
                </button>
              </TooltipHint>

              {activeCell && (
                <>
                  <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

                  <TooltipHint label="Align Left" side="top">
                    <button
                      type="button"
                      onClick={() => setColumnAlign(activeCell.c, 'left')}
                      className={`w-6 h-6 rounded-md flex items-center justify-center ${
                        activeColAlign === 'left'
                          ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <AlignLeft className="w-3 h-3" />
                    </button>
                  </TooltipHint>

                  <TooltipHint label="Align Center" side="top">
                    <button
                      type="button"
                      onClick={() => setColumnAlign(activeCell.c, 'center')}
                      className={`w-6 h-6 rounded-md flex items-center justify-center ${
                        activeColAlign === 'center'
                          ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <AlignCenter className="w-3 h-3" />
                    </button>
                  </TooltipHint>

                  <TooltipHint label="Align Right" side="top">
                    <button
                      type="button"
                      onClick={() => setColumnAlign(activeCell.c, 'right')}
                      className={`w-6 h-6 rounded-md flex items-center justify-center ${
                        activeColAlign === 'right'
                          ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <AlignRight className="w-3 h-3" />
                    </button>
                  </TooltipHint>

                  <TooltipHint label="Bold Cell Text" side="top">
                    <button
                      type="button"
                      onClick={toggleActiveCellBold}
                      className={`w-6 h-6 rounded-md flex items-center justify-center ${
                        cellBold[`${activeCell.r},${activeCell.c}`]
                          ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Bold className="w-3 h-3" />
                    </button>
                  </TooltipHint>

                  <div className="relative">
                    <TooltipHint label="Cell / Row / Column Color" side="top">
                      <button
                        type="button"
                        onClick={() => {
                          setColorMenuOpen((v) => !v);
                          setOptionsMenuOpen(false);
                          setGridPickerOpen(false);
                        }}
                        className={`h-6 px-1.5 rounded-md inline-flex items-center gap-1 text-[10.5px] font-semibold ${
                          colorMenuOpen
                            ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                      >
                        <PaintBucket className="w-3 h-3 text-amber-500" />
                      </button>
                    </TooltipHint>

                    {colorMenuOpen && (
                      <SheetColorMenuPopover
                        colorScope={colorScope}
                        currentBgId={
                          cellBg[`${activeCell.r},${activeCell.c}`] || 'default'
                        }
                        currentTextId={
                          cellColor[`${activeCell.r},${activeCell.c}`] || 'default'
                        }
                        onChangeScope={setColorScope}
                        onApplyBg={applyBgColor}
                        onApplyText={applyTextColor}
                      />
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-1">
              <TooltipHint
                label="Toggle Sheet Grid & Formulas (A1, B2)"
                side="top"
              >
                <button
                  type="button"
                  onClick={() =>
                    commit(normalizedRows, { sheetMode: !meta.sheetMode })
                  }
                  className={`h-6 px-1.5 rounded-md inline-flex items-center gap-1 text-[10.5px] font-semibold transition-colors ${
                    meta.sheetMode
                      ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <Calculator className="w-3 h-3" />
                  <span className="hidden sm:inline">Sheet</span>
                </button>
              </TooltipHint>

              <div className="relative">
                <TooltipHint label="Resize Grid (Rows × Columns)" side="top">
                  <button
                    type="button"
                    onClick={() => {
                      setGridPickerOpen((v) => !v);
                      setColorMenuOpen(false);
                      setOptionsMenuOpen(false);
                    }}
                    className={`h-6 px-1.5 rounded-md inline-flex items-center gap-1 text-[10.5px] font-semibold ${
                      gridPickerOpen
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Grid3X3 className="w-3 h-3" />
                  </button>
                </TooltipHint>

                {gridPickerOpen && (
                  <SheetGridSizePicker
                    rowCount={rowCount}
                    colCount={colCount}
                    onResizeGrid={resizeTableGrid}
                  />
                )}
              </div>

              <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

              <TooltipHint label="Minimize Table Toolbar" side="top">
                <button
                  type="button"
                  aria-label="Minimize Table Toolbar"
                  onClick={() => {
                    setOptionsMenuOpen(false);
                    setColorMenuOpen(false);
                    setGridPickerOpen(false);
                    commit(normalizedRows, { toolbarMinimized: true });
                  }}
                  className="w-6 h-6 rounded-md hover:bg-slate-200/80 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 flex items-center justify-center transition-colors"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
              </TooltipHint>

              <div className="relative">
                <TooltipHint label="More Table & Sheet Options" side="top">
                  <button
                    type="button"
                    aria-label="More table options"
                    onClick={() => {
                      setOptionsMenuOpen((v) => !v);
                      setColorMenuOpen(false);
                      setGridPickerOpen(false);
                    }}
                    className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                      optionsMenuOpen
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-800'
                    }`}
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </TooltipHint>
                {renderMoreOptions()}
              </div>
            </div>
          </div>
        ))}

      {/* Excel Formula Bar + Point-and-Select Helper & Function Autocomplete */}
      {!readOnly && activeCell && showSheetCoords && (
        <div className="mb-1.5 space-y-1">
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg border border-emerald-200/80 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/30 text-xs">
            <span className="font-mono font-bold text-[11px] text-emerald-700 dark:text-emerald-300 shrink-0">
              fx ({colIndexToLetter(activeCell.c)}
              {activeCell.r + 1})
            </span>
            <input
              ref={fxInputRef}
              type="text"
              value={activeCellValue}
              onFocus={() => {
                lastFormulaTargetRef.current = 'fx';
              }}
              onChange={(e) => {
                formulaPickSpanRef.current = null;
                updateCellText(activeCell.r, activeCell.c, e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  finalizeFormulaParenthesesIfNeeded(
                    activeCell.r,
                    activeCell.c,
                    activeCellValue
                  );
                  if (activeCell.r < rowCount - 1) {
                    focusCell(activeCell.r + 1, activeCell.c);
                  }
                }
              }}
              placeholder="Value or Excel formula e.g. =SUM(C2:C3), =AVERAGE(ABOVE), =IF(C2>5,&quot;Yes&quot;,&quot;No&quot;)"
              className="flex-1 min-w-0 bg-transparent border-none outline-none font-mono text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
            />
            {isEditingFormula ? (
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/70 text-[10.5px] font-mono font-bold text-emerald-800 dark:text-emerald-200 shrink-0">
                = {activeFormulaPreviewVal}
              </span>
            ) : (
              <button
                type="button"
                title="Start SUM formula and click/drag cells"
                onClick={() => {
                  lastFormulaTargetRef.current = 'fx';
                  formulaPickSpanRef.current = null;
                  updateCellText(activeCell.r, activeCell.c, '=SUM(');
                  window.requestAnimationFrame(() => fxInputRef.current?.focus());
                }}
                className="px-1.5 py-0.5 rounded bg-emerald-100/80 dark:bg-emerald-900/60 hover:bg-emerald-200/80 dark:hover:bg-emerald-800/70 text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-300 shrink-0"
              >
                =SUM(
              </button>
            )}
          </div>

          {isEditingFormula && (
            <div className="flex items-center justify-between gap-1.5 flex-wrap px-1">
              {matchingFunctions.length > 0 ? (
                <div className="flex items-center gap-1 flex-wrap">
                  {matchingFunctions.map((fn) => (
                    <button
                      key={fn.name}
                      type="button"
                      title={`${fn.signature} — ${fn.desc}`}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => applyFormulaFunctionTemplate(fn.insert)}
                      className="h-5 px-1.5 rounded border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-300 transition-colors"
                    >
                      {fn.name}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                  Tip: Click or drag cells to insert references · Press Enter to calculate
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {copiedFeedback && (
        <div className="mb-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
          <Sparkles className="w-3 h-3" />
          <span>{copiedFeedback}</span>
        </div>
      )}

      {/* Main Scrollable Table Container + Right Edge Quick Add Column Bar */}
      <div className="flex items-stretch">
        <div className="flex-1 min-w-0 overflow-x-auto rounded-xl border border-slate-200/95 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
          <table className="w-full border-collapse text-xs">
            {showSheetCoords && (
              <thead>
                <tr className="bg-slate-100/90 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400">
                  <th className="w-8 px-1.5 py-1 border-r border-slate-200 dark:border-slate-700 text-center select-none">
                    #
                  </th>
                  {Array.from({ length: colCount }, (_, cIdx) => (
                    <th
                      key={cIdx}
                      style={
                        effectiveColWidths[cIdx]
                          ? {
                              width: `${effectiveColWidths[cIdx]}px`,
                              minWidth: `${effectiveColWidths[cIdx]}px`,
                            }
                          : undefined
                      }
                      className={`px-2 py-1 border-r last:border-r-0 border-slate-200 dark:border-slate-700 text-center select-none ${
                        activeCell?.c === cIdx
                          ? 'bg-emerald-100/80 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                          : ''
                      }`}
                    >
                      {colIndexToLetter(cIdx)}
                    </th>
                  ))}
                </tr>
              </thead>
            )}

            <tbody>
              {normalizedRows.map((row, rIdx) => {
                const isHeaderRow = Boolean(meta.hasHeaderRow && rIdx === 0);
                const isStripedRow = Boolean(
                  meta.striped && !isHeaderRow && rIdx % 2 === 1
                );
                const focusedColIdx =
                  activeCell && activeCell.r === rIdx ? activeCell.c : -1;
                const inPickRow =
                  formulaPickPreview &&
                  rIdx >= formulaPickPreview.r1 &&
                  rIdx <= formulaPickPreview.r2;

                return (
                  <SheetRow
                    key={rIdx}
                    rIdx={rIdx}
                    row={row}
                    readOnly={readOnly}
                    showSheetCoords={showSheetCoords}
                    isHeaderRow={isHeaderRow}
                    isStripedRow={isStripedRow}
                    hasHeaderCol={Boolean(meta.hasHeaderCol)}
                    focusedColIdx={focusedColIdx}
                    pickPreviewC1={inPickRow && formulaPickPreview ? formulaPickPreview.c1 : -1}
                    pickPreviewC2={inPickRow && formulaPickPreview ? formulaPickPreview.c2 : -1}
                    colAligns={colAligns}
                    colWidths={effectiveColWidths}
                    cellBg={cellBg}
                    cellColor={cellColor}
                    cellBold={cellBold}
                    evaluatedFormulaMap={evaluatedFormulaMap}
                    formulaRefHighlights={formulaRefHighlights}
                    cellRefs={cellRefs}
                    pendingFocusRef={pendingFocusRef}
                    onCellPointerDownCapture={handleCellPointerDownCapture}
                    onActivateCell={activateCellImmediate}
                    onCellTextChange={handleCellTextChange}
                    onCellPaste={handleCellPaste}
                    onCellKeyDown={handleCellKeyDown}
                    onStartColumnResize={startColumnResize}
                  />
                );
              })}
            </tbody>

            {hasAnySummary && (
              <tfoot>
                <tr className="bg-emerald-50/60 dark:bg-emerald-950/30 border-t-2 border-emerald-200/80 dark:border-emerald-900/70">
                  {showSheetCoords && (
                    <td className="w-8 px-1 py-1.5 border-r border-emerald-200/70 dark:border-emerald-900/60 text-center font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      Σ
                    </td>
                  )}
                  {Array.from({ length: colCount }, (_, cIdx) => {
                    const currentFn: TableSummaryFn =
                      meta.summaryRow?.[cIdx] ?? (cIdx === 0 ? 'count' : 'sum');
                    const colAlign = colAligns[cIdx] ?? 'left';
                    return (
                      <td
                        key={cIdx}
                        className="px-2 py-1 border-r last:border-r-0 border-emerald-200/70 dark:border-emerald-900/60"
                      >
                        <div className="flex items-center justify-between gap-1">
                          {!readOnly ? (
                            <select
                              value={currentFn}
                              onChange={(e) => {
                                const nextSummary = Array.from(
                                  { length: colCount },
                                  (__, i) =>
                                    meta.summaryRow?.[i] ??
                                    (i === 0 ? 'count' : 'sum')
                                );
                                nextSummary[cIdx] = e.target
                                  .value as TableSummaryFn;
                                commit(normalizedRows, {
                                  summaryRow: nextSummary,
                                });
                              }}
                              className="bg-transparent text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 outline-none cursor-pointer"
                            >
                              <option value="none">None</option>
                              <option value="sum">Sum</option>
                              <option value="avg">Avg</option>
                              <option value="count">Count</option>
                              <option value="min">Min</option>
                              <option value="max">Max</option>
                            </select>
                          ) : null}
                          <span
                            className={`flex-1 font-mono text-[11px] font-bold text-emerald-800 dark:text-emerald-200 tabular-nums ${
                              colAlign === 'center'
                                ? 'text-center'
                                : colAlign === 'right'
                                  ? 'text-right'
                                  : 'text-right'
                            }`}
                          >
                            {columnSummaries[cIdx] ?? ''}
                          </span>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {!readOnly && (
          <TooltipHint label="Add Column" side="top">
            <button
              type="button"
              onClick={() => insertColAt(colCount)}
              aria-label="Add column"
              className="ml-1 w-6 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-600 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/40 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 flex items-center justify-center transition-colors shrink-0 opacity-75 group-hover/table:opacity-100"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </TooltipHint>
        )}
      </div>

      {!readOnly && (
        <div className="mt-1 flex items-center gap-1">
          <button
            type="button"
            onClick={() => insertRowAt(rowCount)}
            className="flex-1 h-6 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-600 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/40 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 text-[10.5px] font-semibold flex items-center justify-center gap-1 transition-colors opacity-80 group-hover/table:opacity-100"
          >
            <Plus className="w-3 h-3" />
            <span>Add Row</span>
          </button>

          <TooltipHint label="Toggle Σ Summary Row" side="top">
            <button
              type="button"
              onClick={handleToggleSummary}
              className={`h-6 px-2 rounded-lg border text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                hasAnySummary
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'border-dashed border-slate-200 dark:border-slate-800 text-slate-400 hover:text-emerald-600 hover:border-emerald-400'
              }`}
            >
              <Sigma className="w-3 h-3" />
              <span>Σ</span>
            </button>
          </TooltipHint>
        </div>
      )}
    </div>
  );
}

export const TableSheetBlock = React.memo(
  TableSheetBlockInner,
  (prev, next) =>
    prev.rows === next.rows &&
    prev.meta === next.meta &&
    prev.readOnly === next.readOnly
);
