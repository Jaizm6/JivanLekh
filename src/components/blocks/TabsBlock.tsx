import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import { createDefaultTabsPayload } from './blockHelpers';

export interface NoteTabItem {
  id: string;
  title: string;
  content: string;
}

export interface TabsBlockPayload {
  activeIndex: number;
  tabs: NoteTabItem[];
}

export function parseTabsPayload(raw: string): TabsBlockPayload {
  const fallback = createDefaultTabsPayload();
  const trimmed = (raw || '').trim();
  if (!trimmed) return fallback;
  try {
    const parsed = JSON.parse(trimmed) as Partial<TabsBlockPayload>;
    const tabs = Array.isArray(parsed.tabs)
      ? parsed.tabs
          .filter((t): t is NoteTabItem => Boolean(t && typeof t === 'object'))
          .map((t, idx) => ({
            id: typeof t.id === 'string' && t.id ? t.id : `tab_${idx}`,
            title: typeof t.title === 'string' ? t.title : `Tab ${idx + 1}`,
            content: typeof t.content === 'string' ? t.content : '',
          }))
      : [];
    if (tabs.length === 0) return fallback;
    const activeIndex = Math.max(
      0,
      Math.min(
        tabs.length - 1,
        Number.isFinite(Number(parsed.activeIndex)) ? Number(parsed.activeIndex) : 0
      )
    );
    return { activeIndex, tabs };
  } catch {
    return fallback;
  }
}

interface Props {
  rawPayload: string;
  readOnly?: boolean;
  onChangePayload: (nextJson: string) => void;
}

export function TabsBlock({
  rawPayload,
  readOnly = false,
  onChangePayload,
}: Props) {
  const data = useMemo(() => parseTabsPayload(rawPayload), [rawPayload]);
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [copied, setCopied] = useState(false);

  const activeTab = data.tabs[data.activeIndex] ?? data.tabs[0];

  const commitPayload = (next: TabsBlockPayload) => {
    onChangePayload(JSON.stringify(next));
  };

  const handleSelectTab = (idx: number) => {
    setEditingTabId(null);
    commitPayload({ ...data, activeIndex: idx });
  };

  const handleAddTab = () => {
    if (readOnly) return;
    const nextNum = data.tabs.length + 1;
    const newTab: NoteTabItem = {
      id: `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      title: `Tab ${nextNum}`,
      content: '',
    };
    commitPayload({
      activeIndex: data.tabs.length,
      tabs: [...data.tabs, newTab],
    });
  };

  const handleDeleteTab = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (readOnly || data.tabs.length <= 1) return;
    const nextTabs = data.tabs.filter((_, i) => i !== idx);
    const nextIdx = Math.max(0, Math.min(nextTabs.length - 1, data.activeIndex >= idx ? data.activeIndex - 1 : data.activeIndex));
    commitPayload({ activeIndex: nextIdx, tabs: nextTabs });
  };

  const handleMoveTab = (idx: number, dir: -1 | 1) => {
    if (readOnly) return;
    const target = idx + dir;
    if (target < 0 || target >= data.tabs.length) return;
    const copy = [...data.tabs];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    commitPayload({ activeIndex: target, tabs: copy });
  };

  const handleStartRename = (tab: NoteTabItem) => {
    if (readOnly) return;
    setEditingTabId(tab.id);
    setTitleDraft(tab.title);
  };

  const handleSaveRename = (tabId: string) => {
    const nextTitle = titleDraft.trim() || 'Untitled Tab';
    commitPayload({
      ...data,
      tabs: data.tabs.map((t) =>
        t.id === tabId ? { ...t, title: nextTitle } : t
      ),
    });
    setEditingTabId(null);
  };

  const handleToggleChecklistLine = (lineIdx: number) => {
    if (readOnly || !activeTab) return;
    const lines = activeTab.content.split('\n');
    const line = lines[lineIdx] ?? '';
    if (/^\s*-\s*\[ \]\s*/.test(line)) {
      lines[lineIdx] = line.replace(/-\s*\[ \]/, '- [x]');
    } else if (/^\s*-\s*\[[xX]\]\s*/.test(line)) {
      lines[lineIdx] = line.replace(/-\s*\[[xX]\]/, '- [ ]');
    } else {
      return;
    }
    commitPayload({
      ...data,
      tabs: data.tabs.map((t) =>
        t.id === activeTab.id ? { ...t, content: lines.join('\n') } : t
      ),
    });
  };

  const handleCopyContent = async () => {
    if (!activeTab) return;
    try {
      await navigator.clipboard.writeText(activeTab.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="my-1.5 rounded-2xl border border-slate-300/90 dark:border-slate-700/90 bg-slate-100/75 dark:bg-slate-900/90 overflow-hidden shadow-2xs">
      {/* Tab Strip Header */}
      <div className="px-2 pt-2 flex items-end justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-950/60">
        <div className="flex items-end gap-1 overflow-x-auto no-scrollbar min-w-0 flex-1">
          {data.tabs.map((tab, idx) => {
            const isActive = idx === data.activeIndex;
            const isRenaming = editingTabId === tab.id;
            return (
              <div
                key={tab.id}
                onClick={() => handleSelectTab(idx)}
                onDoubleClick={() => handleStartRename(tab)}
                className={`group relative h-8 px-3 rounded-t-xl border border-b-0 text-xs inline-flex items-center gap-1.5 cursor-pointer select-none shrink-0 transition-colors ${
                  isActive
                    ? 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-sky-700 dark:text-sky-300 font-semibold shadow-2xs -mb-px pb-px z-10'
                    : 'bg-slate-200/60 dark:bg-slate-900/70 border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800/70'
                }`}
              >
                {isRenaming ? (
                  <input
                    type="text"
                    autoFocus
                    value={titleDraft}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onBlur={() => handleSaveRename(tab.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveRename(tab.id);
                      if (e.key === 'Escape') setEditingTabId(null);
                    }}
                    className="w-24 h-5 px-1 rounded bg-sky-50 dark:bg-slate-950 border border-sky-400 text-xs text-slate-900 dark:text-slate-100 outline-none"
                  />
                ) : (
                  <span className="truncate max-w-36">{tab.title}</span>
                )}

                {isActive && !readOnly && !isRenaming && (
                  <button
                    type="button"
                    aria-label="Rename tab"
                    title="Rename tab (or double-click)"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartRename(tab);
                    }}
                    className="w-4 h-4 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-sky-600 flex items-center justify-center"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                  </button>
                )}

                {!readOnly && data.tabs.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Close ${tab.title}`}
                    onClick={(e) => handleDeleteTab(idx, e)}
                    className={`w-4 h-4 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-400 hover:text-rose-600 flex items-center justify-center ${
                      isActive ? 'opacity-90' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            );
          })}

          {!readOnly && (
            <button
              type="button"
              onClick={handleAddTab}
              title="Add new tab"
              aria-label="Add new tab"
              className="h-7 px-2 mb-0.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 inline-flex items-center gap-1 text-[11px] font-semibold shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Add Tab</span>
            </button>
          )}
        </div>

        {/* Compact tab utilities */}
        <div className="flex items-center gap-1 pb-1 shrink-0">
          {!readOnly && data.tabs.length > 1 && (
            <>
              <button
                type="button"
                disabled={data.activeIndex === 0}
                onClick={() => handleMoveTab(data.activeIndex, -1)}
                title="Move tab left"
                className="w-6 h-6 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30 flex items-center justify-center"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={data.activeIndex === data.tabs.length - 1}
                onClick={() => handleMoveTab(data.activeIndex, 1)}
                title="Move tab right"
                className="w-6 h-6 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 disabled:opacity-30 flex items-center justify-center"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setPreviewMode((p) => !p)}
            title={previewMode ? 'Edit tab text' : 'Preview checklist & links'}
            className={`h-6 px-2 rounded text-[11px] font-semibold inline-flex items-center gap-1 ${
              previewMode
                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500'
            }`}
          >
            {previewMode ? <Pencil className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            <span className="hidden sm:inline">{previewMode ? 'Edit' : 'View'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyContent()}
            title="Copy active tab content"
            className="w-6 h-6 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Active Tab Body */}
      <div className="bg-white dark:bg-slate-800/90 p-3">
        {previewMode || readOnly ? (
          <div className="min-h-24 text-xs sm:text-sm text-slate-800 dark:text-slate-100 space-y-1 leading-relaxed whitespace-pre-wrap">
            {(activeTab?.content || '').trim() ? (
              activeTab.content.split('\n').map((line, i) => {
                const unchecked = /^\s*-\s*\[ \]\s*(.*)$/.exec(line);
                const checked = /^\s*-\s*\[[xX]\]\s*(.*)$/.exec(line);
                if (unchecked || checked) {
                  const isDone = Boolean(checked);
                  const text = (checked ? checked[1] : unchecked?.[1]) ?? '';
                  return (
                    <label
                      key={i}
                      onClick={() => handleToggleChecklistLine(i)}
                      className="flex items-start gap-2 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={isDone}
                        readOnly
                        className="mt-1 accent-emerald-600"
                      />
                      <span
                        className={
                          isDone
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : ''
                        }
                      >
                        {text}
                      </span>
                    </label>
                  );
                }
                return <div key={i}>{line || '\u00A0'}</div>;
              })
            ) : (
              <p className="text-slate-400 italic">Empty tab</p>
            )}
          </div>
        ) : (
          <textarea
            value={activeTab?.content ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              commitPayload({
                ...data,
                tabs: data.tabs.map((t) =>
                  t.id === activeTab.id ? { ...t, content: val } : t
                ),
              });
            }}
            rows={5}
            placeholder={`Write notes inside "${activeTab?.title ?? 'Tab'}"… (supports "- [ ] task" checklists)`}
            className="w-full min-h-24 bg-transparent border-none outline-none resize-y text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 leading-relaxed"
          />
        )}
      </div>
    </div>
  );
}
