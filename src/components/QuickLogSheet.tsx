import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, CheckSquare, FileText, PenTool, Terminal, X, Zap } from 'lucide-react';
import type { JournalEntryType } from '../types/jivanlekh';
import { formatDate, formatTime } from '../lib/dateFormat';
import { computeLocalDateKey } from '../lib/journalModel';
import { beginPerfContext, recordPasteEvent } from '../lib/appLog';
import {
  countTextLines,
  detectInputJump,
  estimateUtf8Bytes,
  extractBeforeInputPayload,
  shouldInterceptBeforeInput,
} from '../lib/pasteIntercept';

export interface QuickLogSubmitPayload {
  text: string;
  tags: string[];
  entryType: JournalEntryType;
}

export type QuickAddTarget = 'note' | 'checklist' | 'drawing';

export interface QuickLogSheetProps {
  open: boolean;
  onClose: () => void;
  onSave: (payload: QuickLogSubmitPayload) => { ok: boolean; savedAt?: Date; error?: string };
  onSaveAs?: (
    target: QuickAddTarget,
    payload: { text: string; tags: string[] }
  ) => { ok: boolean; error?: string };
}

const ENTRY_TYPE_OPTIONS: ReadonlyArray<{
  id: JournalEntryType;
  label: string;
  icon: typeof Zap;
}> = [
  { id: 'quick', label: 'Quick', icon: Zap },
  { id: 'ops', label: 'Ops', icon: Terminal },
  { id: 'journal', label: 'Journal', icon: BookOpen },
];

const QUICK_LOG_ASYNC_THRESHOLD_BYTES = 20 * 1024;

/**
 * Tiny bottom sheet for instant Quick Log entry creation.
 * Creates a journal note in O(1) (< 50 ms) without mounting the full editor,
 * clears the text field, and stays ready for the next rapid entry.
 */
export function QuickLogSheet({ open, onClose, onSave, onSaveAs }: QuickLogSheetProps) {
  const [text, setText] = useState('');
  const [multilinePaste, setMultilinePaste] = useState<{
    text: string;
    sizeKb: number;
    lineCount: number;
  } | null>(null);
  const [tagsRaw, setTagsRaw] = useState('');
  const [entryType, setEntryType] = useState<JournalEntryType>('quick');
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sessionCount, setSessionCount] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const textRef = useRef('');
  const isComposingRef = useRef(false);
  const compStartTextRef = useRef('');
  const lastBeforeInputRef = useRef<{
    inputType: string;
    source: string;
    cancelled: boolean;
    preText: string;
    ts: number;
  } | null>(null);
  const routePasteRef = useRef<(plain: string, html: string, source: string, start?: number, end?: number) => void>(() => {});
  textRef.current = text;

  routePasteRef.current = (
    plain: string,
    html: string,
    source: string,
    start?: number,
    end?: number
  ) => {
    const raw = plain || '';
    if (!raw && !html) return;
    beginPerfContext('paste', 'parse', 3000);
    const normalized = raw.replace(/\r\n?/g, '\n');
    const isLargeOrMultiline =
      normalized.includes('\n') || estimateUtf8Bytes(normalized) > 2048;

    const applyText = (inserted: string) => {
      const normalizedIns = inserted.replace(/\r\n?/g, '\n');
      const sizeBytes = estimateUtf8Bytes(normalizedIns) + estimateUtf8Bytes(html);
      const lineCount = countTextLines(normalizedIns);
      if (normalizedIns.includes('\n') || sizeBytes > 2048) {
        const sizeKb = Math.round((sizeBytes / 1024) * 100) / 100;
        setMultilinePaste({ text: normalizedIns, sizeKb, lineCount });
        setText(normalizedIns.split('\n')[0]?.slice(0, 120) || '');
      } else {
        const cur = textRef.current;
        const s = typeof start === 'number' ? start : cur.length;
        const e = typeof end === 'number' ? end : s;
        setMultilinePaste(null);
        setText(cur.slice(0, s) + normalizedIns + cur.slice(e));
      }
      if (errorMsg) setErrorMsg(null);
    };

    if (isLargeOrMultiline || html) {
      const sizeBytes = estimateUtf8Bytes(normalized) + estimateUtf8Bytes(html);
      const lineCount = countTextLines(normalized || html);
      applyText(normalized || '');
      if (sizeBytes > QUICK_LOG_ASYNC_THRESHOLD_BYTES && normalized && !html) {
        void import('../lib/pasteWorkerClient')
          .then((mod) =>
            mod.stageClipboardPasteInWorker(
              { plain: normalized, html: '' },
              { signal: { cancelled: false } }
            )
          )
          .then((res) => {
            if (!res) return;
            recordPasteEvent({
              formats: res.stats.formats,
              sizeBytes: res.stats.sizeBytes || sizeBytes,
              lineCounts: { ...res.stats.lineCounts },
              blocksCreated: res.stats.blocksCreated,
              parseMs: res.stats.parseMs,
              source,
            });
          })
          .catch(() => {
            recordPasteEvent({
              formats: ['text/plain'],
              sizeBytes,
              lineCounts: { total: lineCount },
              blocksCreated: Math.max(1, lineCount),
              parseMs: 0,
              source,
            });
          });
      } else {
        void import('../lib/pastePipeline')
          .then((mod) => {
            const res = mod.parseClipboardPayload({ plain: normalized, html });
            if (!normalized && res.blocks.length > 0) {
              applyText(res.blocks.map((b) => b.text).join('\n'));
            }
            recordPasteEvent({
              formats: res.stats.formats,
              sizeBytes: res.stats.sizeBytes || sizeBytes,
              lineCounts: { ...res.stats.lineCounts },
              blocksCreated: res.stats.blocksCreated,
              parseMs: res.stats.parseMs,
              source,
            });
          })
          .catch(() => {
            recordPasteEvent({
              formats: html ? ['text/plain', 'text/html'] : ['text/plain'],
              sizeBytes,
              lineCounts: { total: lineCount },
              blocksCreated: Math.max(1, lineCount),
              parseMs: 0,
              source,
            });
          });
      }
      return;
    }

    applyText(normalized);
    recordPasteEvent({
      formats: ['text/plain'],
      sizeBytes: estimateUtf8Bytes(normalized),
      lineCounts: { total: countTextLines(normalized) || 1 },
      blocksCreated: 1,
      parseMs: 0,
      source,
    });
  };

  useEffect(() => {
    if (!open) {
      setErrorMsg(null);
      return;
    }
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = inputRef.current;
    if (!el) return;
    const onNativeBeforeInput = (ev: Event) => {
      const inputEv = ev as InputEvent;
      const inputType = typeof inputEv.inputType === 'string' ? inputEv.inputType : '';
      const isComposing = Boolean(isComposingRef.current || inputEv.isComposing);
      const payload = extractBeforeInputPayload(inputEv);
      const decision = shouldInterceptBeforeInput({
        inputType,
        plain: payload.plain,
        html: payload.html,
        isComposing,
      });
      lastBeforeInputRef.current = {
        inputType,
        source: decision.source,
        cancelled: false,
        preText: textRef.current,
        ts: Date.now(),
      };
      if (!decision.intercept) return;
      if (ev.cancelable) {
        ev.preventDefault();
        lastBeforeInputRef.current.cancelled = true;
        const start = el.selectionStart ?? textRef.current.length;
        const end = el.selectionEnd ?? start;
        routePasteRef.current(payload.plain, payload.html, decision.source, start, end);
      }
    };
    el.addEventListener('beforeinput', onNativeBeforeInput);
    return () => {
      el.removeEventListener('beforeinput', onNativeBeforeInput);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const parseTags = (raw: string): string[] =>
    Array.from(
      new Set(
        raw
          .split(/[,\s]+/)
          .map((t) => t.trim().replace(/^#+/, ''))
          .filter(Boolean)
      )
    );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = (multilinePaste ? multilinePaste.text : text).trim();
    if (!cleaned) {
      setErrorMsg('Enter a short line before saving.');
      inputRef.current?.focus();
      return;
    }
    setErrorMsg(null);
    const result = onSave({
      text: cleaned,
      tags: parseTags(tagsRaw),
      entryType,
    });
    if (!result.ok) {
      setErrorMsg(result.error || 'Could not save quick log.');
      return;
    }
    const savedAt = result.savedAt ?? new Date();
    setText('');
    setMultilinePaste(null);
    setSessionCount((c) => c + 1);
    setSavedFeedback(`Saved ${formatTime(savedAt)}`);
    // Keep sheet open and focused for rapid sequential logging
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleSaveAsTarget = (target: QuickAddTarget) => {
    if (!onSaveAs) return;
    const cleaned = (multilinePaste ? multilinePaste.text : text).trim();
    if (!cleaned) {
      setErrorMsg('Enter text first, then pick where to save it.');
      inputRef.current?.focus();
      return;
    }
    setErrorMsg(null);
    const res = onSaveAs(target, { text: cleaned, tags: parseTags(tagsRaw) });
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not create item.');
      return;
    }
    setText('');
    setMultilinePaste(null);
    onClose();
  };

  const todayDisplay = formatDate(computeLocalDateKey(new Date()));

  return (
    <div
      data-testid="quick-log-overlay"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-2 sm:p-4 pt-[max(0.5rem,var(--jl-safe-top))] pb-[max(0.5rem,var(--jl-safe-bottom))] pl-[max(0.5rem,var(--jl-safe-left))] pr-[max(0.5rem,var(--jl-safe-right))]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick Log"
        data-testid="quick-log-sheet"
        className="w-full max-w-lg rounded-[20px] border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[var(--jl-on-surface)] shadow-xl p-3.5 sm:p-4 transition-transform duration-200 ease-out"
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-[var(--jl-heading)] leading-tight flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-[var(--jl-primary)] shrink-0" aria-hidden="true" />
              <span>Quick Log</span>
            </h2>
            <p className="text-[11px] text-[var(--jl-muted)] tabular-nums">
              {todayDisplay}
              {sessionCount > 0 ? ` · ${sessionCount} logged` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Quick Log"
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center text-[var(--jl-muted)] hover:bg-[var(--jl-surface-container)] hover:text-[var(--jl-heading)] focus-visible:outline-2 focus-visible:outline-[var(--jl-primary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Entry type">
            {ENTRY_TYPE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = entryType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setEntryType(opt.id)}
                  className={`min-h-[36px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors focus-visible:outline-2 focus-visible:outline-[var(--jl-primary)] ${
                    active
                      ? 'bg-[var(--jl-primary)] text-[var(--jl-on-primary)] border-[var(--jl-primary)]'
                      : 'bg-[var(--jl-surface-container)] text-[var(--jl-on-surface)] border-[var(--jl-outline-variant)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-stretch gap-2">
            <input
              ref={inputRef}
              type="text"
              data-testid="quick-log-input"
              aria-label="Quick log entry"
              value={text}
              onCompositionStart={() => {
                isComposingRef.current = true;
                compStartTextRef.current = textRef.current;
              }}
              onCompositionEnd={(e) => {
                isComposingRef.current = false;
                const nextVal = e.currentTarget.value;
                const jump = detectInputJump({
                  prevText: compStartTextRef.current,
                  nextText: nextVal,
                  inputType: 'insertCompositionText',
                  isComposing: false,
                });
                if (jump.detected) {
                  setText(compStartTextRef.current);
                  routePasteRef.current(jump.insertedText, '', jump.source, jump.startOffset, jump.endOffset);
                }
              }}
              onPaste={(e) => {
                const plain = e.clipboardData?.getData('text/plain') || '';
                const html = e.clipboardData?.getData('text/html') || '';
                if (!plain && !html) return;
                e.preventDefault();
                const start = e.currentTarget.selectionStart ?? textRef.current.length;
                const end = e.currentTarget.selectionEnd ?? start;
                routePasteRef.current(plain, html, 'paste', start, end);
              }}
              onChange={(e) => {
                const nextVal = e.target.value;
                const nativeEv = e.nativeEvent as Event & {
                  inputType?: string;
                  isComposing?: boolean;
                };
                const pendingBefore = lastBeforeInputRef.current;
                const freshBefore =
                  pendingBefore && Date.now() - pendingBefore.ts < 1500 ? pendingBefore : null;
                lastBeforeInputRef.current = null;
                const effectiveInputType =
                  (typeof nativeEv.inputType === 'string' && nativeEv.inputType) ||
                  freshBefore?.inputType ||
                  undefined;
                const isComposing = Boolean(isComposingRef.current || nativeEv.isComposing);
                const prevText = freshBefore ? freshBefore.preText : textRef.current;
                if (!freshBefore?.cancelled) {
                  const jump = detectInputJump({
                    prevText,
                    nextText: nextVal,
                    inputType: effectiveInputType,
                    isComposing,
                  });
                  if (jump.detected) {
                    setText(prevText);
                    routePasteRef.current(
                      jump.insertedText,
                      '',
                      jump.source,
                      jump.startOffset,
                      jump.endOffset
                    );
                    return;
                  }
                }
                if (multilinePaste) setMultilinePaste(null);
                setText(nextVal);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Write a quick note for right now…"
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface)] text-[14px] text-[var(--jl-heading)] placeholder:text-[var(--jl-muted)] focus:outline-2 focus:outline-[var(--jl-primary)]"
            />
            <button
              type="submit"
              data-testid="quick-log-save"
              className="min-h-[44px] min-w-[76px] px-4 rounded-xl bg-[var(--jl-primary)] text-[var(--jl-on-primary)] text-sm font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jl-primary)] shrink-0"
            >
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Save</span>
            </button>
          </div>

          {multilinePaste && (
            <div
              data-testid="quick-log-paste-summary"
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-[11px] text-[var(--jl-on-surface)]"
            >
              <span className="truncate">
                Pasted {multilinePaste.sizeKb} KB · {multilinePaste.lineCount} lines ready to save
              </span>
              <button
                type="button"
                onClick={() => {
                  setMultilinePaste(null);
                  setText('');
                }}
                className="text-[var(--jl-muted)] hover:text-[var(--jl-heading)] font-semibold shrink-0"
              >
                Clear
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="text"
              data-testid="quick-log-tags"
              aria-label="Optional tags"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="Optional tags (comma or space separated)"
              className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface)] text-xs text-[var(--jl-on-surface)] placeholder:text-[var(--jl-muted)] focus:outline-2 focus:outline-[var(--jl-primary)]"
            />
          </div>

          {onSaveAs && (
            <div
              data-testid="quick-add-save-as"
              className="pt-2 border-t border-[var(--jl-outline-variant)] flex items-center gap-1.5 flex-wrap"
            >
              <span className="text-[11px] font-semibold text-[var(--jl-muted)] mr-0.5 shrink-0">
                Save as
              </span>
              {(
                [
                  { id: 'note', label: 'Note', icon: FileText },
                  { id: 'checklist', label: 'Checklist', icon: CheckSquare },
                  { id: 'drawing', label: 'Drawing', icon: PenTool },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`quick-add-${item.id}`}
                    onClick={() => handleSaveAsTarget(item.id)}
                    className="min-h-[44px] flex-1 min-w-[82px] px-2.5 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] hover:bg-[var(--jl-primary-container)] hover:border-[var(--jl-primary)] text-[var(--jl-heading)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--jl-primary)]"
                  >
                    <Icon className="w-3.5 h-3.5 text-[var(--jl-primary)] shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="min-h-[18px] flex items-center justify-between text-[11px]">
            {errorMsg ? (
              <span role="alert" className="text-[var(--jl-danger)] font-medium">
                {errorMsg}
              </span>
            ) : savedFeedback ? (
              <span
                role="status"
                data-testid="quick-log-feedback"
                className="text-[var(--jl-success)] font-semibold"
              >
                {savedFeedback} · ready for next line
              </span>
            ) : (
              <span className="text-[var(--jl-muted)]">
                Enter to save · stays open for next line
              </span>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
