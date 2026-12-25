import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Terminal, X, Zap } from 'lucide-react';
import type { JournalEntryType } from '../types/jivanlekh';
import { formatDate, formatTime } from '../lib/dateFormat';
import { computeLocalDateKey } from '../lib/journalModel';

export interface QuickLogSubmitPayload {
  text: string;
  tags: string[];
  entryType: JournalEntryType;
}

export interface QuickLogSheetProps {
  open: boolean;
  onClose: () => void;
  onSave: (payload: QuickLogSubmitPayload) => { ok: boolean; savedAt?: Date; error?: string };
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

/**
 * Tiny bottom sheet for instant Quick Log entry creation.
 * Creates a journal note in O(1) (< 50 ms) without mounting the full editor,
 * clears the text field, and stays ready for the next rapid entry.
 */
export function QuickLogSheet({ open, onClose, onSave }: QuickLogSheetProps) {
  const [text, setText] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [entryType, setEntryType] = useState<JournalEntryType>('quick');
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sessionCount, setSessionCount] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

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
    const cleaned = text.trim();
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
    setSessionCount((c) => c + 1);
    setSavedFeedback(`Saved ${formatTime(savedAt)}`);
    // Keep sheet open and focused for rapid sequential logging
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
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
              onChange={(e) => {
                setText(e.target.value);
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
