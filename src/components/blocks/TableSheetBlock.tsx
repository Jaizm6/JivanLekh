import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { FloatingPortalMenu } from '../ui/FloatingPortalMenu';

import {
  CELL_BG_CLASS_MAP,
  CELL_BG_PALETTE,
  CELL_TEXT_CLASS_MAP,
  CELL_TEXT_PALETTE,
  DEFAULT_TABLE_ROWS,
  EMPTY_ALIGN_ARRAY,
  EMPTY_NUM_ARRAY,
  EMPTY_RECORD_BOOL,
  EMPTY_RECORD_STR,
  EMPTY_STRING_ARRAY,
  EMPTY_SUMMARY_ARRAY,
  EXCEL_FUNCTION_CATALOG,
  FORMULA_REF_RING_CLASSES,
  colIndexToLetter,
  evaluateSheetFormula,
  extractFormulaRefs,
  formatComputedNumber,
  letterToColIndex,
  parseNumericCell,
  rewriteFormulaRefs,
  rewriteRowsFormulas,
  type ExcelFunctionDef,
  type FormulaRefHighlight,
  type TableColAlign,
  type TableSheetMeta,
  type TableSummaryFn,
} from './tableSheetEngine';

export {
  CELL_BG_PALETTE,
  CELL_TEXT_PALETTE,
  EXCEL_FUNCTION_CATALOG,
  extractFormulaRefs,
};
export type {
  ExcelFunctionDef,
  FormulaRefHighlight,
  TableColAlign,
  TableSheetMeta,
  TableSummaryFn,
};

interface TableSheetBlockProps {
  rows: string[][];
  meta?: TableSheetMeta;
  readOnly?: boolean;
  onChange: (nextRows: string[][], nextMeta: TableSheetMeta) => void;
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
      className="w-full p-2.5 space-y-2"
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
    <div className="w-full p-2.5 space-y-2.5">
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
    <div className="w-full p-2 text-xs space-y-1.5">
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
              el.style.height = `${Math.max(24, el.scrollHeight)}px`;
              onCellTextChange(rIdx, cIdx, el.value);
            }}
            onKeyDown={(e) => onCellKeyDown(e, rIdx, cIdx, rawValue)}
            className={`w-full min-w-[84px] jl-box-cell-pad bg-transparent border-none outline-none resize-none overflow-hidden leading-snug ${alignClass} ${weightClass} ${colorClass} placeholder:text-slate-400/70`}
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
            className={`w-full min-w-[84px] min-h-[24px] jl-box-cell-pad leading-snug whitespace-pre-wrap break-words ${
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
          className={`w-7 px-1 py-[var(--jl-box-cell-pad-y)] border-r border-slate-200 dark:border-slate-700 text-center font-mono text-[10px] font-bold select-none ${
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

  const colorBtnRef = useRef<HTMLButtonElement | null>(null);
  const gridBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreMinBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (
        (e.target as HTMLElement | null)?.closest(
          '[data-custom-color-popover="true"], [data-floating-portal="true"]'
        )
      ) {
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
    return (
      <FloatingPortalMenu
        open={optionsMenuOpen}
        onClose={handleCloseOptionsMenu}
        anchorRef={meta.toolbarMinimized ? moreMinBtnRef : moreBtnRef}
        width={308}
        mobileSheet
        title="Table & Sheet Options"
        testId="table-more-menu"
      >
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
      </FloatingPortalMenu>
    );
  };

  return (
    <div
      ref={rootRef}
      data-no-drawer-swipe="true"
      className="jl-box-compact select-none group/table relative"
    >
      {/* Contextual Minimizable Top Toolbar + 3-Dot Menu */}
      {!readOnly &&
        (meta.toolbarMinimized ? (
          <div className="jl-print-hide mb-1 flex items-center justify-between gap-1.5 jl-box-header-compact rounded-[var(--jl-box-radius)] border border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/75">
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
                    ref={moreMinBtnRef}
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
          <div className="jl-print-hide mb-1 flex items-center justify-between gap-1 flex-wrap jl-box-header-compact rounded-[var(--jl-box-radius)] border border-slate-200/90 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 shadow-2xs">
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
                        ref={colorBtnRef}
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

                    <FloatingPortalMenu
                      open={colorMenuOpen}
                      onClose={() => setColorMenuOpen(false)}
                      anchorRef={colorBtnRef}
                      width={220}
                      mobileSheet
                      title="Cell / Row / Column Color"
                      testId="table-color-menu"
                    >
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
                    </FloatingPortalMenu>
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
                    ref={gridBtnRef}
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

                <FloatingPortalMenu
                  open={gridPickerOpen}
                  onClose={() => setGridPickerOpen(false)}
                  anchorRef={gridBtnRef}
                  width={264}
                  mobileSheet
                  title="Resize Table Grid"
                  testId="table-grid-menu"
                >
                  <SheetGridSizePicker
                    rowCount={rowCount}
                    colCount={colCount}
                    onResizeGrid={resizeTableGrid}
                  />
                </FloatingPortalMenu>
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
                    ref={moreBtnRef}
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
                      className={`jl-box-cell-pad border-r last:border-r-0 border-slate-200 dark:border-slate-700 text-center select-none ${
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
                    <td className="w-7 px-1 py-[var(--jl-box-cell-pad-y)] border-r border-emerald-200/70 dark:border-emerald-900/60 text-center font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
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
                        className="jl-box-cell-pad border-r last:border-r-0 border-emerald-200/70 dark:border-emerald-900/60"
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
