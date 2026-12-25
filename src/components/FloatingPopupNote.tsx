import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  BookOpen,
  Copy,
  Check,
  ExternalLink,
  Link2,
  Minimize2,
  Maximize2,
  Quote,
  Search,
  StickyNote,
  X,
} from 'lucide-react';
import { formatDate } from '../lib/dateFormat';
import type { NoteItem } from '../types/jivanlekh';
import { stripInlineFormatting } from '../lib/inlineRichText';
import { stripLinkMarkers } from '../lib/linkMarker';
import {
  clearStorageFailure,
  reportStorageFailure,
  type StorageWriteResult,
  writeLocalStorageVerified,
} from '../lib/storageErrors';

export type ShareCardThemeId = 'warm_paper' | 'midnight_ink' | 'emerald_studio';

export function exportNoteAsShareCardPng(options: {
  title: string;
  plainContent: string;
  tags: string[];
  notebookName: string;
  updatedAt: string;
  wordCount: number;
  theme?: ShareCardThemeId;
}): void {
  const {
    title,
    plainContent,
    tags,
    notebookName,
    updatedAt,
    wordCount,
    theme = 'warm_paper',
  } = options;

  const palettes: Record<
    ShareCardThemeId,
    {
      bg: string;
      cardBg: string;
      border: string;
      accent: string;
      titleFg: string;
      bodyFg: string;
      mutedFg: string;
    }
  > = {
    warm_paper: {
      bg: '#f4efe6',
      cardBg: '#fcfaf5',
      border: '#e5dccd',
      accent: '#b45309',
      titleFg: '#1c1917',
      bodyFg: '#44403c',
      mutedFg: '#78716c',
    },
    midnight_ink: {
      bg: '#090d16',
      cardBg: '#111827',
      border: '#1f2937',
      accent: '#10b981',
      titleFg: '#f9fafb',
      bodyFg: '#d1d5db',
      mutedFg: '#9ca3af',
    },
    emerald_studio: {
      bg: '#ecfdf5',
      cardBg: '#ffffff',
      border: '#a7f3d0',
      accent: '#059669',
      titleFg: '#064e3b',
      bodyFg: '#1f2937',
      mutedFg: '#6b7280',
    },
  };

  const p = palettes[theme];
  const scale = 2;
  const width = 760;
  const padOut = 36;
  const padIn = 40;
  const contentWidth = width - (padOut + padIn) * 2;

  const cleanLines = stripLinkMarkers(plainContent)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l, idx, arr) => l.length > 0 || (idx > 0 && arr[idx - 1].length > 0))
    .slice(0, 26);

  // Measure wrapped body lines using offscreen context
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return;

  mCtx.font = '400 17px "DM Sans", system-ui, -apple-system, sans-serif';
  const wrappedBody: string[] = [];

  for (const rawLine of cleanLines) {
    if (!rawLine) {
      wrappedBody.push('');
      continue;
    }
    const words = rawLine.split(/\s+/);
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (mCtx.measureText(test).width > contentWidth && current) {
        wrappedBody.push(current);
        current = w;
        if (wrappedBody.length >= 22) break;
      } else {
        current = test;
      }
    }
    if (current && wrappedBody.length < 22) {
      wrappedBody.push(current);
    }
    if (wrappedBody.length >= 22) {
      wrappedBody[wrappedBody.length - 1] += ' …';
      break;
    }
  }

  if (wrappedBody.length === 0) {
    wrappedBody.push('(Empty note)');
  }

  const lineHeight = 28;
  const bodyHeight = Math.max(120, wrappedBody.length * lineHeight);
  const height = padOut * 2 + padIn * 2 + 128 + bodyHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  // Outer background
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, width, height);

  // Card rounded rect
  const cardX = padOut;
  const cardY = padOut;
  const cardW = width - padOut * 2;
  const cardH = height - padOut * 2;
  const radius = 24;

  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, radius);
  ctx.fillStyle = p.cardBg;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = p.border;
  ctx.stroke();

  // Top accent bar
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.roundRect(cardX + padIn, cardY + padIn - 4, 38, 4, 2);
  ctx.fill();

  // Meta kicker (Notebook · Date)
  ctx.font = '600 12px "DM Sans", system-ui, sans-serif';
  ctx.fillStyle = p.mutedFg;
  const dateLabel = formatDate(updatedAt);
  const tagText = tags.length > 0 ? ` · ${tags.map((t) => `#${t}`).join(' ')}` : '';
  ctx.fillText(
    `${notebookName} · ${dateLabel}${tagText}`.slice(0, 82),
    cardX + padIn,
    cardY + padIn + 20
  );

  // Note Title
  ctx.font = '700 26px "Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
  ctx.fillStyle = p.titleFg;
  const safeTitle = (title || 'Untitled Note').slice(0, 56);
  ctx.fillText(safeTitle, cardX + padIn, cardY + padIn + 56);

  // Body lines
  ctx.font = '400 17px "DM Sans", system-ui, -apple-system, sans-serif';
  ctx.fillStyle = p.bodyFg;
  let y = cardY + padIn + 98;
  for (const line of wrappedBody) {
    if (line) {
      ctx.fillText(line, cardX + padIn, y);
    }
    y += lineHeight;
  }

  // Subtle footer divider & signature
  const footerY = cardY + cardH - 26;
  ctx.font = '500 11.5px "DM Sans", system-ui, sans-serif';
  ctx.fillStyle = p.mutedFg;
  ctx.fillText(
    `${wordCount} ${wordCount === 1 ? 'word' : 'words'} · JivanLekh`,
    cardX + padIn,
    footerY
  );

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'note')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}-card.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 'image/png');
}

const SCRATCHPAD_STORAGE_KEY = 'jivanlekh_popup_scratchpad_v1';

export function persistScratchpadText(val: string): StorageWriteResult {
  const res = writeLocalStorageVerified(SCRATCHPAD_STORAGE_KEY, val);
  if (!res.ok) {
    reportStorageFailure(
      'Popup scratchpad',
      res.error || 'Failed to save popup scratchpad.',
      { quotaExceeded: res.quotaExceeded }
    );
  } else {
    clearStorageFailure('Popup scratchpad');
  }
  return res;
}

interface FloatingPopupNoteProps {
  currentNoteId: string;
  allNotes: NoteItem[];
  readOnly?: boolean;
  onInsertIntoCurrentNote: (markdownSnippet: string) => void;
  onOpenNote: (noteId: string) => void;
  onClose: () => void;
}

export function FloatingPopupNote({
  currentNoteId,
  allNotes,
  readOnly = false,
  onInsertIntoCurrentNote,
  onOpenNote,
  onClose,
}: FloatingPopupNoteProps) {
  const [minimized, setMinimized] = useState(false);
  const [tab, setTab] = useState<'scratch' | 'reference'>('scratch');
  const [scratchText, setScratchText] = useState<string>(() => {
    try {
      return localStorage.getItem(SCRATCHPAD_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [refQuery, setRefQuery] = useState('');
  const [selectedRefNoteId, setSelectedRefNoteId] = useState<string | null>(() => {
    const firstOther = allNotes.find((n) => !n.deletedAt && n.id !== currentNoteId);
    return firstOther?.id ?? null;
  });
  const [copiedDone, setCopiedDone] = useState(false);

  const otherNotes = useMemo(() => {
    const q = refQuery.trim().toLowerCase();
    return allNotes
      .filter((n) => !n.deletedAt && n.id !== currentNoteId && !n.locked)
      .filter((n) => {
        if (!q) return true;
        return (
          (n.title || 'Untitled').toLowerCase().includes(q) ||
          stripLinkMarkers(stripInlineFormatting(n.content || '')).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 30);
  }, [allNotes, currentNoteId, refQuery]);

  const activeRefNote = useMemo(
    () =>
      otherNotes.find((n) => n.id === selectedRefNoteId) ?? otherNotes[0] ?? null,
    [otherNotes, selectedRefNoteId]
  );

  const activeRefPlain = useMemo(() => {
    if (!activeRefNote) return '';
    return stripLinkMarkers(
      stripInlineFormatting(
        (activeRefNote.content || '')
          .replace(/:::sketch\b[\s\S]*?:::/gi, '[Vector Sketch]')
          .replace(/:::voice\b[\s\S]*?:::/gi, '[Voice Memo]')
          .replace(/:::video\b[\s\S]*?:::/gi, '[Embedded Video]')
      )
    )
      .replace(/<!--[\s\S]*?-->/g, '')
      .trim();
  }, [activeRefNote]);

  const handleScratchChange = (val: string) => {
    setScratchText(val);
    persistScratchpadText(val);
  };

  if (minimized) {
    return (
      <div
        data-no-drawer-swipe="true"
        className="fixed bottom-[calc(2.75rem+var(--jl-safe-bottom))] right-[calc(1rem+var(--jl-safe-right))] z-40 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl px-3 py-2 flex items-center gap-2.5"
      >
        <StickyNote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
          Popup Note
        </span>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          title="Expand Popup Note"
          className="w-6 h-6 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Close Popup Note"
          className="w-6 h-6 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      data-no-drawer-swipe="true"
      className="fixed bottom-[calc(2.75rem+var(--jl-safe-bottom))] right-[calc(0.75rem+var(--jl-safe-right))] sm:right-[calc(1.25rem+var(--jl-safe-right))] z-40 w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
    >
      {/* Compact Header */}
      <div className="px-3 py-2 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-slate-950/60">
        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab('scratch')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
              tab === 'scratch'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Scratchpad
          </button>
          <button
            type="button"
            onClick={() => setTab('reference')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
              tab === 'reference'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Reference Note
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            title="Minimize Popup Note"
            className="w-6.5 h-6.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Popup Note"
            className="w-6.5 h-6.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {tab === 'scratch' ? (
        <div className="p-3 space-y-2.5">
          <textarea
            value={scratchText}
            onChange={(e) => handleScratchChange(e.target.value)}
            placeholder="Quick popup scratchpad — jot rough ideas, numbers, or snippets while working on your note…"
            className="w-full h-36 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 text-xs text-slate-800 dark:text-slate-200 resize-none focus:outline-none focus:ring-1 focus:ring-emerald-500 leading-relaxed"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={!scratchText.trim()}
              onClick={() => handleScratchChange('')}
              className="text-[11px] font-medium text-slate-400 hover:text-rose-500 disabled:opacity-40"
            >
              Clear
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!scratchText.trim()}
                onClick={() => {
                  void navigator.clipboard?.writeText(scratchText);
                  setCopiedDone(true);
                  window.setTimeout(() => setCopiedDone(false), 1200);
                }}
                className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 disabled:opacity-40"
              >
                {copiedDone ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copy
                  </>
                )}
              </button>
              {!readOnly && (
                <button
                  type="button"
                  disabled={!scratchText.trim()}
                  onClick={() => {
                    onInsertIntoCurrentNote(scratchText.trim());
                  }}
                  className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <ArrowDownLeft className="w-3 h-3" />
                  Insert in Note
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="p-3 space-y-2">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={refQuery}
                onChange={(e) => setRefQuery(e.target.value)}
                placeholder="Search reference note…"
                className="w-full h-7 pl-7 pr-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-800 dark:text-slate-200"
              />
            </div>
            <select
              aria-label="Choose reference note"
              value={activeRefNote?.id ?? ''}
              onChange={(e) => setSelectedRefNoteId(e.target.value)}
              className="h-7 max-w-36 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate"
            >
              {otherNotes.length === 0 ? (
                <option value="">No matching notes</option>
              ) : (
                otherNotes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title || 'Untitled Note'}
                  </option>
                ))
              )}
            </select>
          </div>

          {activeRefNote ? (
            <>
              <div className="h-32 overflow-y-auto p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                <div className="font-bold text-slate-900 dark:text-slate-100 mb-1 flex items-center gap-1.5">
                  <BookOpen className="w-3 h-3 text-emerald-600 shrink-0" />
                  <span className="truncate">
                    {activeRefNote.title || 'Untitled Note'}
                  </span>
                </div>
                {activeRefPlain || '(Empty note)'}
              </div>

              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenNote(activeRefNote.id)}
                  className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ExternalLink className="w-3 h-3" />
                  Jump to Note
                </button>

                {!readOnly && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Insert bidirectional link to this reference note"
                      onClick={() => {
                        const title = activeRefNote.title || 'Untitled Note';
                        onInsertIntoCurrentNote(`[${title}](note://${activeRefNote.id})`);
                      }}
                      className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Link2 className="w-3 h-3 text-sky-600" />
                      Cite Link
                    </button>
                    <button
                      type="button"
                      title="Source Capture: Quote excerpt with automatic hyperlink back to source note"
                      onClick={() => {
                        const title = activeRefNote.title || 'Untitled Note';
                        const excerpt = (activeRefPlain || title)
                          .split('\n')
                          .map((l) => l.trim())
                          .filter(Boolean)
                          .slice(0, 2)
                          .join(' ')
                          .slice(0, 180);
                        onInsertIntoCurrentNote(
                          `> ${excerpt} — [${title}](note://${activeRefNote.id})`
                        );
                      }}
                      className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Quote className="w-3 h-3" />
                      Capture Quote
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="h-32 flex items-center justify-center text-xs text-slate-400">
              No other unlocked notes available to reference.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
