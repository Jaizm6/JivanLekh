import { formatDate, formatDateTime } from '../../lib/dateFormat';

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

export const CELL_BG_PALETTE: {
  id: string;
  label: string;
  swatchClass: string;
  cellClass: string;
  lightHex: string;
  darkHex: string;
}[] = [
  {
    id: 'default',
    label: 'Default',
    swatchClass: 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600',
    cellClass: '',
    lightHex: 'transparent',
    darkHex: 'transparent',
  },
  {
    id: 'gray',
    label: 'Gray',
    swatchClass: 'bg-slate-200 dark:bg-slate-700',
    cellClass: 'bg-slate-100/90 dark:bg-slate-800/80',
    lightHex: '#f1f5f9',
    darkHex: '#1e293b',
  },
  {
    id: 'red',
    label: 'Rose',
    swatchClass: 'bg-rose-300 dark:bg-rose-700',
    cellClass: 'bg-rose-50/90 dark:bg-rose-950/45',
    lightHex: '#fff1f2',
    darkHex: '#4c0519',
  },
  {
    id: 'orange',
    label: 'Amber',
    swatchClass: 'bg-amber-300 dark:bg-amber-700',
    cellClass: 'bg-amber-50/90 dark:bg-amber-950/45',
    lightHex: '#fffbeb',
    darkHex: '#451a03',
  },
  {
    id: 'yellow',
    label: 'Yellow',
    swatchClass: 'bg-yellow-300 dark:bg-yellow-600',
    cellClass: 'bg-yellow-50/90 dark:bg-yellow-950/40',
    lightHex: '#fefce8',
    darkHex: '#422006',
  },
  {
    id: 'green',
    label: 'Emerald',
    swatchClass: 'bg-emerald-300 dark:bg-emerald-700',
    cellClass: 'bg-emerald-50/90 dark:bg-emerald-950/45',
    lightHex: '#ecfdf5',
    darkHex: '#022c22',
  },
  {
    id: 'teal',
    label: 'Teal',
    swatchClass: 'bg-teal-300 dark:bg-teal-700',
    cellClass: 'bg-teal-50/90 dark:bg-teal-950/45',
    lightHex: '#f0fdfa',
    darkHex: '#042f2e',
  },
  {
    id: 'blue',
    label: 'Sky',
    swatchClass: 'bg-sky-300 dark:bg-sky-700',
    cellClass: 'bg-sky-50/90 dark:bg-sky-950/45',
    lightHex: '#f0f9ff',
    darkHex: '#082f49',
  },
  {
    id: 'purple',
    label: 'Violet',
    swatchClass: 'bg-violet-300 dark:bg-violet-700',
    cellClass: 'bg-violet-50/90 dark:bg-violet-950/45',
    lightHex: '#f5f3ff',
    darkHex: '#2e1065',
  },
  {
    id: 'pink',
    label: 'Pink',
    swatchClass: 'bg-pink-300 dark:bg-pink-700',
    cellClass: 'bg-pink-50/90 dark:bg-pink-950/45',
    lightHex: '#fdf2f8',
    darkHex: '#500724',
  },
];

export const CELL_TEXT_PALETTE: {
  id: string;
  label: string;
  swatchClass: string;
  textClass: string;
  lightHex: string;
  darkHex: string;
}[] = [
  {
    id: 'default',
    label: 'Default',
    swatchClass: 'bg-slate-800 dark:bg-slate-200',
    textClass: '',
    lightHex: '',
    darkHex: '',
  },
  {
    id: 'gray',
    label: 'Muted',
    swatchClass: 'bg-slate-500',
    textClass: 'text-slate-500 dark:text-slate-400',
    lightHex: '#64748b',
    darkHex: '#94a3b8',
  },
  {
    id: 'red',
    label: 'Red',
    swatchClass: 'bg-rose-600',
    textClass: 'text-rose-600 dark:text-rose-400',
    lightHex: '#e11d48',
    darkHex: '#fb7185',
  },
  {
    id: 'orange',
    label: 'Orange',
    swatchClass: 'bg-amber-600',
    textClass: 'text-amber-700 dark:text-amber-300',
    lightHex: '#b45309',
    darkHex: '#fcd34d',
  },
  {
    id: 'green',
    label: 'Green',
    swatchClass: 'bg-emerald-600',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    lightHex: '#047857',
    darkHex: '#6ee7b7',
  },
  {
    id: 'blue',
    label: 'Blue',
    swatchClass: 'bg-sky-600',
    textClass: 'text-sky-700 dark:text-sky-300',
    lightHex: '#0369a1',
    darkHex: '#7dd3fc',
  },
  {
    id: 'purple',
    label: 'Purple',
    swatchClass: 'bg-violet-600',
    textClass: 'text-violet-700 dark:text-violet-300',
    lightHex: '#6d28d9',
    darkHex: '#c4b5fd',
  },
];

export const CELL_BG_CLASS_MAP: Record<string, string> = Object.fromEntries(
  CELL_BG_PALETTE.map((item) => [item.id, item.cellClass])
);

export const CELL_TEXT_CLASS_MAP: Record<string, string> = Object.fromEntries(
  CELL_TEXT_PALETTE.map((item) => [item.id, item.textClass])
);

export function resolveTableCellBgHex(id: string | undefined, isDark: boolean): string | null {
  if (!id || id === 'default') return null;
  const hit = CELL_BG_PALETTE.find((p) => p.id === id);
  if (!hit) return null;
  return isDark ? hit.darkHex : hit.lightHex;
}

export function resolveTableCellTextHex(id: string | undefined, isDark: boolean): string | null {
  if (!id || id === 'default') return null;
  const hit = CELL_TEXT_PALETTE.find((p) => p.id === id);
  if (!hit) return null;
  return (isDark ? hit.darkHex : hit.lightHex) || null;
}

export const FORMULA_REF_RING_CLASSES = [
  'ring-2 ring-inset ring-sky-500/80 bg-sky-50/35 dark:bg-sky-950/25',
  'ring-2 ring-inset ring-amber-500/80 bg-amber-50/35 dark:bg-amber-950/25',
  'ring-2 ring-inset ring-violet-500/80 bg-violet-50/35 dark:bg-violet-950/25',
  'ring-2 ring-inset ring-rose-500/80 bg-rose-50/35 dark:bg-rose-950/25',
] as const;

export const DEFAULT_TABLE_ROWS: string[][] = [
  ['Item', 'Qty', 'Total'],
  ['Notebook', '2', '240'],
  ['Stylus Nib', '3', '150'],
  ['Sum', '', '=SUM(C2:C3)'],
];

export const EMPTY_STRING_ARRAY: string[] = [];
export const EMPTY_ALIGN_ARRAY: TableColAlign[] = [];
export const EMPTY_NUM_ARRAY: number[] = [];
export const EMPTY_SUMMARY_ARRAY: TableSummaryFn[] = [];
export const EMPTY_RECORD_STR: Record<string, string> = {};
export const EMPTY_RECORD_BOOL: Record<string, boolean> = {};

export function colIndexToLetter(index: number): string {
  let n = index + 1;
  let str = '';
  while (n > 0) {
    n -= 1;
    str = String.fromCharCode(65 + (n % 26)) + str;
    n = Math.floor(n / 26);
  }
  return str;
}

export function letterToColIndex(letters: string): number {
  let col = 0;
  const up = letters.toUpperCase();
  for (let i = 0; i < up.length; i++) {
    col = col * 26 + (up.charCodeAt(i) - 64);
  }
  return col - 1;
}

export function parseNumericCell(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/[₹$€£¥,\s]/g, '')
    .replace(/%$/, '')
    .trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function formatComputedNumber(num: number): string {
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

export type FormulaShiftTransform =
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
      if (fromIn !== toIn) {
        if (loR === hiR) {
          const nr = loR === tx.from ? tx.to : tx.to === loR ? tx.from : loR;
          nLoR = nr;
          nHiR = nr;
        } else {
          const m1 = loR === tx.from ? tx.to : loR === tx.to ? tx.from : loR;
          const m2 = hiR === tx.from ? tx.to : hiR === tx.to ? tx.from : hiR;
          nLoR = Math.min(m1, m2);
          nHiR = Math.max(m1, m2);
        }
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
      if (fromIn !== toIn) {
        if (loC === hiC) {
          const nc = loC === tx.from ? tx.to : tx.to === loC ? tx.from : loC;
          nLoC = nc;
          nHiC = nc;
        } else {
          const m1 = loC === tx.from ? tx.to : loC === tx.to ? tx.from : loC;
          const m2 = hiC === tx.from ? tx.to : hiC === tx.to ? tx.from : hiC;
          nLoC = Math.min(m1, m2);
          nHiC = Math.max(m1, m2);
        }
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

export function rewriteFormulaRefs(
  formula: string,
  tx: FormulaShiftTransform
): string {
  if (!formula || !formula.trimStart().startsWith('=')) return formula;
  let out = '';
  let i = 0;
  const len = formula.length;

  while (i < len) {
    const ch = formula[i];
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

export function rewriteRowsFormulas(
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
 * Evaluates full Excel-compatible formulas shared by TableSheetBlock & Jeevan Draw canvas tables.
 */
export function evaluateSheetFormula(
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

export function normalizeTableRows(rawRows: unknown): string[][] {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return DEFAULT_TABLE_ROWS.map((r) => [...r]);
  }
  const cleanRows = rawRows.filter((r): r is unknown[] => Array.isArray(r));
  if (cleanRows.length === 0) {
    return DEFAULT_TABLE_ROWS.map((r) => [...r]);
  }
  const maxCols = Math.max(
    1,
    ...cleanRows.map((r) => r.length)
  );
  return cleanRows.map((r) =>
    Array.from({ length: maxCols }, (_, ci) => (r[ci] === undefined || r[ci] === null ? '' : String(r[ci])))
  );
}

export function computeTableDisplayRows(
  rawRows: string[][],
  meta?: TableSheetMeta
): {
  rows: string[][];
  displayRows: string[][];
  summaryValues: string[];
} {
  const rows = normalizeTableRows(rawRows);
  const displayRows = rows.map((row, rIdx) =>
    row.map((cell, cIdx) => {
      if (cell.trim().startsWith('=')) {
        return evaluateSheetFormula(cell, rows, rIdx, cIdx) ?? '';
      }
      return cell;
    })
  );

  const hasAnySummary = Boolean(
    meta?.summaryRow && meta.summaryRow.some((fn) => fn && fn !== 'none')
  );
  if (!hasAnySummary) {
    return { rows, displayRows, summaryValues: [] };
  }
  const colCount = rows[0]?.length || 1;
  const startR = meta?.hasHeaderRow ? 1 : 0;
  const summaryValues = Array.from({ length: colCount }, (_, cIdx) => {
    const fn: TableSummaryFn =
      meta?.summaryRow?.[cIdx] ?? (cIdx === 0 ? 'count' : 'sum');
    if (fn === 'none') return '';
    const nums: number[] = [];
    let nonEmptyCount = 0;
    for (let r = startR; r < rows.length; r++) {
      const raw = (rows[r]?.[cIdx] ?? '').trim();
      if (raw) nonEmptyCount++;
      const disp = displayRows[r]?.[cIdx] ?? raw;
      const val = parseNumericCell(disp);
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

  return { rows, displayRows, summaryValues };
}
