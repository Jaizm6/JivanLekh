import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  Check,
  Copy,
  Pencil,
  Sigma,
  Sparkles,
} from 'lucide-react';

export function InlineMathIcon({
  className = 'w-3.5 h-3.5',
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M2.25 10.25L4.1 14L6.7 4.25H15.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9.6 8.3L13.7 13.7M13.7 8.3L9.6 13.7"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface LatexRenderResult {
  html: string;
  error: string | null;
}

const katexRenderCache = new Map<string, LatexRenderResult>();

export function renderLatexHtml(
  tex: string,
  displayMode: boolean
): LatexRenderResult {
  const clean = (tex || '').trim();
  if (!clean) return { html: '', error: null };

  const key = `${displayMode ? 'D' : 'I'}:${clean}`;
  const cached = katexRenderCache.get(key);
  if (cached) return cached;

  let result: LatexRenderResult;
  try {
    const html = katex.renderToString(clean, {
      displayMode,
      throwOnError: true,
      strict: false,
      trust: false,
      output: 'html',
    });
    result = { html, error: null };
  } catch (err) {
    const rawMsg =
      err instanceof Error ? err.message : 'Invalid LaTeX syntax';
    const cleanMsg = rawMsg
      .replace(/^KaTeX parse error:\s*/i, '')
      .slice(0, 140);
    // Still render safe error-highlighted output when possible
    let fallbackHtml = '';
    try {
      fallbackHtml = katex.renderToString(clean, {
        displayMode,
        throwOnError: false,
        errorColor: '#e11d48',
        strict: false,
        trust: false,
        output: 'html',
      });
    } catch {
      fallbackHtml = '';
    }
    result = { html: fallbackHtml, error: cleanMsg };
  }

  if (katexRenderCache.size >= 300) {
    const firstKey = katexRenderCache.keys().next().value;
    if (firstKey !== undefined) katexRenderCache.delete(firstKey);
  }
  katexRenderCache.set(key, result);
  return result;
}

/**
 * Distinguishes inline `$...$` LaTeX formulas from currency spans like "$50 and $100".
 */
export function looksLikeInlineMath(expr: string): boolean {
  const trimmed = (expr || '').trim();
  if (!trimmed || trimmed.includes('\n')) return false;
  if (/^\s|\s$/.test(expr)) return false;

  // Pure number like $50$ or $12.99$ -> likely currency
  if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) return false;

  // Starts with currency number + words and contains no math syntax -> currency range
  if (
    /^\d+(?:[.,]\d+)?\s+[a-zA-Z]/.test(trimmed) &&
    !/[\\^_{}=+\-*/<>|()]/.test(trimmed)
  ) {
    return false;
  }

  // Must contain at least one letter, command, or math symbol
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
      {
        label: '∑',
        snippet: '\\sum_{i=1}^{n} ',
        title: 'Summation',
      },
      {
        label: '∫',
        snippet: '\\int_{a}^{b} \\,dx',
        cursorBack: 5,
        title: 'Definite Integral',
      },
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
      {
        label: 'lim',
        snippet: '\\lim_{x \\to \\infty} ',
        title: 'Limit',
      },
      {
        label: 'd/dx',
        snippet: '\\frac{d}{dx}',
        title: 'Derivative',
      },
      { label: '∂', snippet: '\\partial ', title: 'Partial derivative' },
      { label: '∇', snippet: '\\nabla ', title: 'Nabla / Gradient' },
      { label: '≤', snippet: '\\leq ', title: 'Less or equal' },
      { label: '≥', snippet: '\\geq ', title: 'Greater or equal' },
      { label: '≠', snippet: '\\neq ', title: 'Not equal' },
      { label: '≈', snippet: '\\approx ', title: 'Approximately equal' },
      { label: '→', snippet: '\\to ', title: 'Arrow' },
      { label: '⇒', snippet: '\\Rightarrow ', title: 'Implies' },
      { label: '∈', snippet: '\\in ', title: 'Element of' },
      { label: '∀', snippet: '\\forall ', title: 'For all' },
    ],
  },
  {
    id: 'greek',
    label: 'Greek',
    chips: [
      { label: 'α', snippet: '\\alpha ' },
      { label: 'β', snippet: '\\beta ' },
      { label: 'γ', snippet: '\\gamma ' },
      { label: 'δ', snippet: '\\delta ' },
      { label: 'Δ', snippet: '\\Delta ' },
      { label: 'θ', snippet: '\\theta ' },
      { label: 'λ', snippet: '\\lambda ' },
      { label: 'μ', snippet: '\\mu ' },
      { label: 'π', snippet: '\\pi ' },
      { label: 'σ', snippet: '\\sigma ' },
      { label: 'φ', snippet: '\\phi ' },
      { label: 'ω', snippet: '\\omega ' },
      { label: 'Ω', snippet: '\\Omega ' },
    ],
  },
  {
    id: 'structures',
    label: 'Templates',
    chips: [
      {
        label: 'Quadratic',
        snippet: '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
      },
      {
        label: '2×2 Matrix',
        snippet: '\\begin{pmatrix}\n  a & b \\\\\n  c & d\n\\end{pmatrix}',
      },
      {
        label: 'Cases',
        snippet:
          'f(x) = \\begin{cases}\n  x^2 & x \\ge 0 \\\\\n  -x & x < 0\n\\end{cases}',
      },
      {
        label: 'Aligned',
        snippet: '\\begin{aligned}\n  y &= mx + c \\\\\n  &= 2x + 1\n\\end{aligned}',
      },
      {
        label: 'Binomial',
        snippet: '\\binom{n}{k} = \\frac{n!}{k!(n-k)!}',
      },
      {
        label: 'Euler',
        snippet: 'e^{i\\pi} + 1 = 0',
      },
    ],
  },
];

function parseBlockDirective(raw: string): {
  align: 'center' | 'left';
  tex: string;
} {
  const m = /^%\s*align:(left|center)\r?\n([\s\S]*)$/i.exec(raw || '');
  if (m) {
    return {
      align: m[1].toLowerCase() === 'left' ? 'left' : 'center',
      tex: m[2],
    };
  }
  return { align: 'center', tex: raw || '' };
}

function serializeBlockDirective(align: 'center' | 'left', tex: string): string {
  return align === 'left' ? `% align:left\n${tex}` : tex;
}

interface LatexBlockProps {
  value: string;
  readOnly?: boolean;
  compact?: boolean;
  textareaRef?: (el: HTMLTextAreaElement | null) => void;
  onFocus?: () => void;
  onChangeValue: (nextVal: string) => void;
  onExitBelow?: () => void;
}

export const LatexBlock = React.memo(function LatexBlock({
  value,
  readOnly = false,
  compact = false,
  textareaRef,
  onFocus,
  onChangeValue,
  onExitBelow,
}: LatexBlockProps) {
  const { align, tex } = useMemo(() => parseBlockDirective(value), [value]);
  const [isEditing, setIsEditing] = useState<boolean>(
    () => !readOnly && !tex.trim()
  );
  const [activeGroupId, setActiveGroupId] = useState<string>('common');
  const [copied, setCopied] = useState<boolean>(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const localTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const rendered = useMemo(() => renderLatexHtml(tex, true), [tex]);

  useEffect(() => {
    if (!isEditing) return;
    const onOutside = (e: PointerEvent) => {
      if (
        rootRef.current &&
        e.target instanceof Node &&
        !rootRef.current.contains(e.target)
      ) {
        setIsEditing(false);
      }
    };
    window.addEventListener('pointerdown', onOutside);
    return () => window.removeEventListener('pointerdown', onOutside);
  }, [isEditing]);

  const openEditor = () => {
    if (readOnly) return;
    setIsEditing(true);
    onFocus?.();
    window.requestAnimationFrame(() => {
      const ta = localTextareaRef.current;
      if (ta) {
        ta.focus();
        const len = ta.value.length;
        ta.setSelectionRange(len, len);
      }
    });
  };

  const insertSnippet = (chip: LatexChip) => {
    if (readOnly) return;
    const ta = localTextareaRef.current;
    if (!ta) {
      onChangeValue(serializeBlockDirective(align, `${tex}${chip.snippet}`));
      return;
    }
    const start = ta.selectionStart ?? tex.length;
    const end = ta.selectionEnd ?? tex.length;
    const nextTex =
      tex.slice(0, start) + chip.snippet + tex.slice(end);
    onChangeValue(serializeBlockDirective(align, nextTex));
    const targetPos =
      start + chip.snippet.length - (chip.cursorBack ?? 0);
    window.requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(targetPos, targetPos);
    });
  };

  const handleCopyTex = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(tex);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore
    }
  };

  const activeGroup =
    LATEX_QUICK_GROUPS.find((g) => g.id === activeGroupId) ??
    LATEX_QUICK_GROUPS[0];

  const lineCount = Math.max(2, Math.min(8, tex.split('\n').length));

  return (
    <div
      ref={rootRef}
      className={`jl-latex-block jl-box-compact group/math relative border transition-colors ${
        isEditing
          ? 'border-sky-400/70 dark:border-sky-600/70 bg-white dark:bg-slate-900 shadow-sm'
          : 'jl-box-surface hover:bg-slate-100/70 dark:hover:bg-slate-900/80'
      }`}
    >
      {/* Subtle Hover / Focus Floating Action Strip */}
      {!readOnly && (
        <div
          style={{
            backgroundColor: 'var(--jl-box-control-bg)',
            borderColor: 'var(--jl-box-control-border)',
          }}
          className={`jl-print-hide absolute top-1 right-1 z-10 inline-flex items-center gap-0.5 rounded-md border px-0.5 py-0.5 shadow-2xs transition-opacity ${
            isEditing
              ? 'opacity-100'
              : 'opacity-80 sm:opacity-0 group-hover/math:opacity-100 focus-within:opacity-100'
          }`}
        >
          <button
            type="button"
            title={
              align === 'center'
                ? 'Align equation left'
                : 'Center equation'
            }
            onClick={(e) => {
              e.stopPropagation();
              onChangeValue(
                serializeBlockDirective(
                  align === 'center' ? 'left' : 'center',
                  tex
                )
              );
            }}
            className="w-6 h-6 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center"
          >
            {align === 'center' ? (
              <AlignCenter className="w-3 h-3" />
            ) : (
              <AlignLeft className="w-3 h-3" />
            )}
          </button>
          <button
            type="button"
            title="Copy LaTeX source"
            onClick={(e) => void handleCopyTex(e)}
            className="w-6 h-6 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center"
          >
            {copied ? (
              <Check className="w-3 h-3 text-emerald-600" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
          </button>
          <button
            type="button"
            title={isEditing ? 'Done editing' : 'Edit LaTeX'}
            onClick={(e) => {
              e.stopPropagation();
              if (isEditing) setIsEditing(false);
              else openEditor();
            }}
            className={`h-6 px-1.5 rounded text-[11px] font-medium inline-flex items-center gap-1 ${
              isEditing
                ? 'bg-sky-600 text-white hover:bg-sky-700'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {isEditing ? (
              <>
                <Check className="w-3 h-3" />
                <span>Done</span>
              </>
            ) : (
              <>
                <Pencil className="w-3 h-3" />
                <span>Edit</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Publication-Grade Rendered Equation Display Surface */}
      <div
        role={!readOnly ? 'button' : undefined}
        tabIndex={!readOnly ? 0 : undefined}
        onClick={() => {
          if (!readOnly && !isEditing) openEditor();
        }}
        onKeyDown={(e) => {
          if (!readOnly && !isEditing && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            openEditor();
          }
        }}
        className={`w-full overflow-x-auto ${
          !readOnly ? 'jl-math-surface-editable' : 'jl-math-surface-readonly'
        } ${align === 'left' ? 'text-left' : 'text-center'} ${
          !readOnly && !isEditing ? 'cursor-pointer' : ''
        }`}
      >
        {tex.trim() ? (
          rendered.html ? (
            <div
              className={`text-slate-900 dark:text-slate-100 ${
                compact ? 'text-[15px]' : 'text-[17px] sm:text-[18px]'
              }`}
              dangerouslySetInnerHTML={{ __html: rendered.html }}
            />
          ) : (
            <code className="font-mono text-xs text-rose-600 dark:text-rose-400">
              {tex}
            </code>
          )
        ) : (
          <div className="inline-flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500 py-0.5">
            <Sigma className="w-3.5 h-3.5 text-sky-500/80" />
            <span className="italic">
              {readOnly ? 'Empty equation' : 'New equation — click to type LaTeX…'}
            </span>
          </div>
        )}
      </div>

      {/* Interactive Split Source & Symbol Drawer (Open while editing) */}
      {!readOnly && isEditing && (
        <div className="jl-print-hide border-t border-slate-200 dark:border-slate-800 bg-slate-50/85 dark:bg-slate-950/90 rounded-b-[inherit] overflow-hidden">
          {/* Quick Symbols & Templates Bar */}
          <div className="jl-box-header-compact border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-slate-200/75 dark:bg-slate-800 shrink-0">
              {LATEX_QUICK_GROUPS.map((grp) => (
                <button
                  key={grp.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setActiveGroupId(grp.id)}
                  className={`h-5 px-1.5 rounded text-[10px] font-semibold whitespace-nowrap transition-colors ${
                    activeGroupId === grp.id
                      ? 'bg-white dark:bg-slate-950 text-sky-700 dark:text-sky-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {grp.label}
                </button>
              ))}
            </div>
            <span className="h-3.5 w-px bg-slate-200 dark:bg-slate-700 shrink-0" />
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {activeGroup.chips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  title={chip.title || chip.snippet}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertSnippet(chip)}
                  className="h-5.5 px-1.5 rounded border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 transition-colors"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Monospace LaTeX Editor */}
          <textarea
            ref={(el) => {
              localTextareaRef.current = el;
              textareaRef?.(el);
            }}
            rows={lineCount}
            value={tex}
            spellCheck={false}
            onFocus={() => onFocus?.()}
            onChange={(e) =>
              onChangeValue(serializeBlockDirective(align, e.target.value))
            }
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                setIsEditing(false);
                onExitBelow?.();
                return;
              }
              if (e.shiftKey && e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                setIsEditing(false);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setIsEditing(false);
                return;
              }
              if (e.key === 'Tab') {
                e.preventDefault();
                const ta = e.currentTarget;
                const start = ta.selectionStart ?? 0;
                const end = ta.selectionEnd ?? 0;
                const nextTex = tex.slice(0, start) + '  ' + tex.slice(end);
                onChangeValue(serializeBlockDirective(align, nextTex));
                window.requestAnimationFrame(() => {
                  ta.setSelectionRange(start + 2, start + 2);
                });
              }
            }}
            placeholder="Type LaTeX, e.g. \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
            className="w-full jl-box-pad bg-transparent outline-none font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 resize-y placeholder:text-slate-400"
          />

          {/* Live Error Hint & Shortcut Footer */}
          <div className="jl-box-header-compact border-t border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-2 text-[10.5px]">
            {rendered.error ? (
              <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium truncate">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span className="truncate">{rendered.error}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-slate-400 dark:text-slate-500">
                <Sparkles className="w-3 h-3 text-sky-500" />
                <span>Live LaTeX · Shift+Enter done · Ctrl+Enter next block</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="h-5.5 px-2 rounded bg-sky-600 hover:bg-sky-700 text-white text-[10.5px] font-semibold shrink-0"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
