import React, { useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { renderLatexHtml } from './LatexBlock';
import { InlineMathIcon, LATEX_QUICK_GROUPS } from './blockHelpers';

interface Props {
  tex: string;
  hasSpan: boolean;
  top: number;
  left: number;
  onChangeTex: (nextTex: string) => void;
  onCommit: () => void;
  onClose: () => void;
  onRemoveToPlain: () => void;
  onRemoveCompletely: () => void;
}

export function InlineMathPopover({
  tex,
  hasSpan,
  top,
  left,
  onChangeTex,
  onCommit,
  onClose,
  onRemoveToPlain,
  onRemoveCompletely,
}: Props) {
  const [inlineMathGroupIdx, setInlineMathGroupIdx] = useState(0);
  const [inlineMathCopied, setInlineMathCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const preview = renderLatexHtml(tex, false);
  const activeInlineGroup =
    LATEX_QUICK_GROUPS[inlineMathGroupIdx] ?? LATEX_QUICK_GROUPS[0];

  return (
    <div
      data-inline-math-popover="true"
      style={{
        top: `${Math.max(56, Math.min(window.innerHeight - 256, top))}px`,
        left: `${Math.max(12, Math.min(window.innerWidth - 360, left))}px`,
      }}
      className="fixed z-50 w-[348px] max-w-[calc(100vw-24px)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2.5 space-y-2 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-violet-600 dark:text-violet-400">
          <InlineMathIcon className="w-3.5 h-3.5" />
          Inline Equation ($…$)
        </span>
        <div className="inline-flex items-center gap-1">
          {tex.trim() && (
            <button
              type="button"
              title="Copy LaTeX"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                void navigator.clipboard.writeText(tex);
                setInlineMathCopied(true);
                window.setTimeout(() => setInlineMathCopied(false), 1100);
              }}
              className="h-5.5 px-1.5 rounded text-[10.5px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
            >
              {inlineMathCopied ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              <span>{inlineMathCopied ? 'Copied' : 'Copy'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-5 h-5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="min-h-[38px] px-2.5 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 flex items-center justify-center overflow-x-auto">
        {tex.trim() ? (
          preview.html ? (
            <span
              className="text-sm text-slate-900 dark:text-slate-100"
              dangerouslySetInnerHTML={{ __html: preview.html }}
            />
          ) : (
            <code className="text-xs text-rose-500">{tex}</code>
          )
        ) : (
          <span className="text-[11px] text-slate-400 italic">
            Preview renders as you type…
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {LATEX_QUICK_GROUPS.map((grp, idx) => (
            <button
              key={grp.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setInlineMathGroupIdx(idx)}
              className={`h-5 px-2 rounded text-[10.5px] font-semibold whitespace-nowrap transition-colors ${
                idx === inlineMathGroupIdx
                  ? 'bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {grp.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {activeInlineGroup.chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              title={chip.title || chip.snippet}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const inp = inputRef.current;
                const s = inp?.selectionStart ?? tex.length;
                const en = inp?.selectionEnd ?? tex.length;
                const inlineSnippet = chip.snippet.replace(/\s*\n\s*/g, ' ');
                const nextTex = tex.slice(0, s) + inlineSnippet + tex.slice(en);
                onChangeTex(nextTex);
                const pos = s + inlineSnippet.length - (chip.cursorBack ?? 0);
                window.requestAnimationFrame(() => {
                  inp?.focus();
                  inp?.setSelectionRange(pos, pos);
                });
              }}
              className="h-5.5 px-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-violet-400 hover:bg-violet-50 dark:hover:bg-violet-950/50 text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <input
          ref={inputRef}
          type="text"
          autoFocus
          spellCheck={false}
          value={tex}
          onChange={(e) => onChangeTex(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onCommit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            }
          }}
          placeholder="e.g. x^2 + y^2 = r^2"
          className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-violet-500"
        />
        <button
          type="button"
          onClick={onCommit}
          className="h-8 px-3 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold shrink-0"
        >
          Done
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 text-[10.5px]">
        {preview.error ? (
          <span className="text-rose-500 truncate">{preview.error}</span>
        ) : (
          <span className="text-slate-400">Type $…$ inline anytime</span>
        )}
        {hasSpan && (
          <div className="inline-flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onRemoveToPlain}
              className="px-1.5 py-0.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Plain text
            </button>
            <button
              type="button"
              onClick={onRemoveCompletely}
              className="px-1.5 py-0.5 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              Remove
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
