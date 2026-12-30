import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  formatExpenseAmount,
  parseExpenseAmount,
  summarizeExpenseRows,
  type ExpenseChecklistRow,
} from '../../lib/expenseParser';
import { spawnCompletionBurst } from '../../utils/motion';

interface Props {
  currency: string;
  rows: ExpenseChecklistRow[];
  readOnly?: boolean;
  onChange: (nextCurrency: string, nextRows: ExpenseChecklistRow[]) => void;
}

const CURRENCIES = ['₹', '$', '€', '£', '¥', 'AED'];

export function ExpenseChecklistBlock({
  currency,
  rows,
  readOnly,
  onChange,
}: Props) {
  const safeRows =
    rows.length > 0
      ? rows
      : [{ id: 'exp_init', text: `${currency}0`, checked: false }];
  const summary = summarizeExpenseRows(safeRows, currency);
  const progressPct =
    summary.total > 0
      ? Math.min(100, Math.round((summary.settled / summary.total) * 100))
      : summary.totalCount > 0
        ? Math.round((summary.checkedCount / summary.totalCount) * 100)
        : 0;

  const updateRow = (id: string, patch: Partial<ExpenseChecklistRow>) => {
    onChange(
      currency,
      safeRows.map((r) => (r.id === id ? { ...r, ...patch } : r))
    );
  };

  const addRowAfter = (idx: number) => {
    const nextRow: ExpenseChecklistRow = {
      id: `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      text: `Item - ${currency}`,
      checked: false,
    };
    const next = [...safeRows];
    next.splice(idx + 1, 0, nextRow);
    onChange(currency, next);
  };

  const removeRow = (id: string) => {
    if (safeRows.length <= 1) {
      onChange(currency, [{ id: safeRows[0].id, text: '', checked: false }]);
      return;
    }
    onChange(
      currency,
      safeRows.filter((r) => r.id !== id)
    );
  };

  return (
    <div className="jl-box-compact border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 overflow-hidden">
      {/* Header with branded JivanLekh Expense icon + live totals */}
      <div className="jl-box-header-compact border-b border-blue-200/70 dark:border-blue-900/50 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M21 11v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2"
              stroke="#2563eb"
            />
            <path d="M13 6.5H8l2.5 2.5L8 11.5h5" stroke="#dc2626" />
            <path d="m6.5 15 3.5 3.5 13.5-13" stroke="#2563eb" />
          </svg>
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
            Expense Checklist
          </span>
          <select
            disabled={readOnly}
            aria-label="Expense currency"
            value={currency}
            onChange={(e) => onChange(e.target.value, safeRows)}
            className="h-6 px-1.5 rounded-md border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 text-[11px] tabular-nums flex-wrap">
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
            Settled: {formatExpenseAmount(summary.settled, summary.currency)}
          </span>
          <span className="text-rose-600 dark:text-rose-400 font-semibold">
            Pending: {formatExpenseAmount(summary.pending, summary.currency)}
          </span>
          <span className="font-bold text-slate-800 dark:text-slate-100">
            Total: {formatExpenseAmount(summary.total, summary.currency)}
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1 w-full bg-blue-200/70 dark:bg-blue-950/60 overflow-hidden">
        <div
          className="h-full bg-blue-600 dark:bg-blue-500 jl-progress-fill"
          style={{
            transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100))})`,
            transformOrigin: 'left center',
          }}
        />
      </div>

      {/* Expense Rows */}
      <div className="divide-y divide-blue-200/50 dark:divide-blue-900/40">
        {safeRows.map((row, idx) => {
          const parsedAmt = parseExpenseAmount(row.text);
          return (
            <div
              key={row.id}
              className="jl-box-cell-pad flex items-center gap-2 group/exprow"
            >
              <input
                type="checkbox"
                disabled={readOnly}
                checked={row.checked}
                onChange={(e) => {
                  const nextChecked = e.target.checked;
                  if (nextChecked) spawnCompletionBurst(e.currentTarget);
                  updateRow(row.id, { checked: nextChecked });
                }}
                className="jl-touch-hit h-4 w-4 accent-blue-600 shrink-0"
              />
              <input
                type="text"
                readOnly={readOnly}
                value={row.text}
                onChange={(e) => updateRow(row.id, { text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !readOnly) {
                    e.preventDefault();
                    addRowAfter(idx);
                  } else if (
                    e.key === 'Backspace' &&
                    row.text === '' &&
                    !readOnly &&
                    safeRows.length > 1
                  ) {
                    e.preventDefault();
                    removeRow(row.id);
                  }
                }}
                placeholder={`Groceries - ${currency}450 or 50*2`}
                className={`flex-1 min-w-0 bg-transparent border-none outline-none text-xs sm:text-sm ${
                  row.checked
                    ? 'line-through text-slate-400 dark:text-slate-500'
                    : 'text-slate-800 dark:text-slate-200'
                }`}
              />
              {parsedAmt !== null && (
                <span
                  className={`text-[11px] font-semibold tabular-nums shrink-0 ${
                    row.checked
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {formatExpenseAmount(parsedAmt, summary.currency)}
                </span>
              )}
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => removeRow(row.id)}
                  aria-label="Remove expense item"
                  className="jl-print-hide jl-touch-hit opacity-60 sm:opacity-0 group-hover/exprow:opacity-100 p-1 rounded text-slate-400 hover:text-rose-500 transition-opacity shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {!readOnly && (
        <div className="jl-print-hide jl-box-header-compact border-t border-blue-200/60 dark:border-blue-900/40 flex items-center justify-between">
          <button
            type="button"
            onClick={() => addRowAfter(safeRows.length - 1)}
            className="jl-touch-hit text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            <Plus className="w-3 h-3" />
            Add expense item ({currency})
          </button>
          <span className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.checkedCount}/{summary.totalCount} settled ({progressPct}%)
          </span>
        </div>
      )}
    </div>
  );
}
