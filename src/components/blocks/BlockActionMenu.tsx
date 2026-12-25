import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Link2,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Unlink,
} from 'lucide-react';
import type { EditorColorId } from '../../lib/editorColors';

export interface BlockTurnIntoOption {
  type: string;
  label: string;
  color: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}

interface ColorEntry {
  id: EditorColorId;
  label: string;
  textHex: string;
  bgHex: string;
  borderHex: string;
}

const BLOCK_COLOR_ORDER: ColorEntry[] = [
  { id: 'gray', label: 'Gray', textHex: '#64748b', bgHex: '#f1f5f9', borderHex: '#cbd5e1' },
  { id: 'brown', label: 'Brown', textHex: '#976d57', bgHex: '#f4eeeb', borderHex: '#dcc8be' },
  { id: 'orange', label: 'Orange', textHex: '#d96b16', bgHex: '#ffedd5', borderHex: '#fdba74' },
  { id: 'yellow', label: 'Yellow', textHex: '#b77907', bgHex: '#fef9c3', borderHex: '#fde047' },
  { id: 'green', label: 'Green', textHex: '#15803d', bgHex: '#dcfce7', borderHex: '#86efac' },
  { id: 'blue', label: 'Blue', textHex: '#2563eb', bgHex: '#dbeafe', borderHex: '#93c5fd' },
  { id: 'purple', label: 'Purple', textHex: '#7c3aed', bgHex: '#ede9fe', borderHex: '#c4b5fd' },
  { id: 'pink', label: 'Pink', textHex: '#db2777', bgHex: '#fce7f3', borderHex: '#f9a8d4' },
  { id: 'red', label: 'Red', textHex: '#d92d20', bgHex: '#fee2e2', borderHex: '#fca5a5' },
];

export interface BlockActionMenuProps {
  anchorEl: HTMLElement | null;
  anchorPoint?: { x: number; y: number } | null;
  blockTypeLabel: string;
  currentBlockType: string;
  currentColor: EditorColorId | null;
  currentBg: EditorColorId | null;
  selectedCount: number;
  wordCount: number;
  charCount: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  turnIntoOptions: BlockTurnIntoOption[];
  linkCopied?: boolean;
  canSendToJivanos?: boolean;
  hasTaskLink?: boolean;
  onSendToJivanos?: () => void;
  onOpenInJivanos?: () => void;
  onRemoveTaskLink?: () => void;
  onTurnInto: (nextType: string) => void;
  onSetBlockColor: (color: EditorColorId | null, mode: 'text' | 'bg' | 'default') => void;
  onCopyLinkToBlock: () => void;
  onDuplicate: () => void;
  onAddBelow: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}

interface FloatingCoords {
  mainLeft: number;
  mainTop: number;
  subLeft: number;
  subTop: number;
  ready: boolean;
}

export function BlockActionMenu({
  anchorEl,
  anchorPoint = null,
  blockTypeLabel,
  currentBlockType,
  currentColor,
  currentBg,
  selectedCount,
  wordCount,
  charCount,
  canMoveUp,
  canMoveDown,
  turnIntoOptions,
  linkCopied = false,
  canSendToJivanos = false,
  hasTaskLink = false,
  onSendToJivanos,
  onOpenInJivanos,
  onRemoveTaskLink,
  onTurnInto,
  onSetBlockColor,
  onCopyLinkToBlock,
  onDuplicate,
  onAddBelow,
  onMoveUp,
  onMoveDown,
  onDelete,
}: BlockActionMenuProps) {
  const [actionQuery, setActionQuery] = useState('');
  const [activeSubmenu, setActiveSubmenu] = useState<'turnInto' | 'color' | null>(null);
  const [colorQuery, setColorQuery] = useState('');
  const [turnQuery, setTurnQuery] = useState('');

  const mainRef = useRef<HTMLDivElement | null>(null);
  const submenuRef = useRef<HTMLDivElement | null>(null);
  const turnBtnRef = useRef<HTMLButtonElement | null>(null);
  const colorBtnRef = useRef<HTMLButtonElement | null>(null);

  const [coords, setCoords] = useState<FloatingCoords>({
    mainLeft: -9999,
    mainTop: -9999,
    subLeft: -9999,
    subTop: -9999,
    ready: false,
  });

  const q = actionQuery.trim().toLowerCase();

  const visibleMainActions = useMemo(() => {
    const items = [
      ...(canSendToJivanos
        ? [
            {
              id: 'sendJivanos',
              label: hasTaskLink ? 'Resend / update in JivanOS' : 'Send to JivanOS',
              keywords: 'send jivanos task event reminder calendar link',
            },
          ]
        : []),
      ...(canSendToJivanos && hasTaskLink && onOpenInJivanos
        ? [
            {
              id: 'openJivanos',
              label: 'Open in JivanOS',
              keywords: 'open jivanos task event',
            },
          ]
        : []),
      ...(canSendToJivanos && hasTaskLink && onRemoveTaskLink
        ? [
            {
              id: 'removeTaskLink',
              label: 'Remove JivanOS link',
              keywords: 'remove unlink jivanos task',
            },
          ]
        : []),
      { id: 'turnInto', label: 'Turn into', keywords: 'turn into convert change type' },
      { id: 'color', label: 'Color', keywords: 'color colour background highlight text' },
      { id: 'copyLink', label: 'Copy link to block', keywords: 'copy link anchor url block' },
      { id: 'duplicate', label: 'Duplicate', keywords: 'duplicate copy clone' },
      { id: 'addBelow', label: 'Add block below', keywords: 'add insert new block below' },
      { id: 'moveUp', label: 'Move up', keywords: 'move up reorder' },
      { id: 'moveDown', label: 'Move down', keywords: 'move down reorder' },
      { id: 'delete', label: 'Delete', keywords: 'delete remove trash' },
    ];
    if (!q) return new Set(items.map((i) => i.id));
    return new Set(
      items
        .filter((i) => i.label.toLowerCase().includes(q) || i.keywords.includes(q))
        .map((i) => i.id)
    );
  }, [q, canSendToJivanos, hasTaskLink, onOpenInJivanos, onRemoveTaskLink]);

  const filteredTurnInto = useMemo(() => {
    const tq = turnQuery.trim().toLowerCase();
    if (!tq) return turnIntoOptions;
    return turnIntoOptions.filter((opt) => opt.label.toLowerCase().includes(tq));
  }, [turnQuery, turnIntoOptions]);

  const filteredColors = useMemo(() => {
    const cq = colorQuery.trim().toLowerCase();
    const textColors = BLOCK_COLOR_ORDER.filter(
      (c) => !cq || c.label.toLowerCase().includes(cq)
    );
    const bgColors = BLOCK_COLOR_ORDER.filter(
      (c) => !cq || `${c.label.toLowerCase()} background`.includes(cq)
    );
    const showDefault = !cq || 'default'.includes(cq);
    return { showDefault, textColors, bgColors };
  }, [colorQuery]);

  const updatePosition = useCallback(() => {
    const mainEl = mainRef.current;
    if (!mainEl) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 8;
    const gap = 4;

    let aLeft = pad;
    let aTop = pad;
    let aBottom = pad;

    if (anchorPoint) {
      aLeft = anchorPoint.x;
      aTop = anchorPoint.y;
      aBottom = anchorPoint.y;
    } else if (anchorEl && anchorEl.isConnected) {
      const rect = anchorEl.getBoundingClientRect();
      aLeft = rect.left;
      aTop = rect.top;
      aBottom = rect.bottom;
    }

    const mainW = mainEl.offsetWidth || 186;
    const mainH = mainEl.offsetHeight || 240;

    // Respect the editor scroll container's top boundary so the menu never flips into the top sticky toolbar
    const scrollPane =
      anchorEl?.closest('.overflow-y-auto') as HTMLElement | null;
    const scrollTopBound = scrollPane
      ? Math.max(pad, scrollPane.getBoundingClientRect().top + 6)
      : pad;

    // Smart vertical flip: open below when room exists, otherwise flip above trigger within visible bounds
    const spaceBelow = vh - aBottom - pad;
    const spaceAbove = aTop - scrollTopBound;

    let mainTop: number;
    if (spaceBelow >= mainH + gap || spaceBelow >= spaceAbove) {
      mainTop = Math.min(aBottom + gap, Math.max(scrollTopBound, vh - mainH - pad));
    } else {
      mainTop = Math.max(scrollTopBound, aTop - mainH - gap);
    }

    const mainLeft = Math.min(Math.max(pad, aLeft), Math.max(pad, vw - mainW - pad));

    let subLeft = mainLeft + mainW + gap;
    let subTop = mainTop;

    const subEl = submenuRef.current;
    if (activeSubmenu && subEl) {
      const subW = subEl.offsetWidth || 176;
      const subH = subEl.offsetHeight || 240;

      if (mainLeft + mainW + gap + subW > vw - pad) {
        subLeft = Math.max(pad, mainLeft - subW - gap);
      }

      const triggerEl =
        activeSubmenu === 'turnInto' ? turnBtnRef.current : colorBtnRef.current;
      const desiredSubTop = triggerEl
        ? triggerEl.getBoundingClientRect().top - 4
        : mainTop;
      subTop = Math.min(
        Math.max(scrollTopBound, desiredSubTop),
        Math.max(scrollTopBound, vh - subH - pad)
      );
    }

    setCoords((prev) =>
      prev.ready &&
      prev.mainLeft === mainLeft &&
      prev.mainTop === mainTop &&
      prev.subLeft === subLeft &&
      prev.subTop === subTop
        ? prev
        : { mainLeft, mainTop, subLeft, subTop, ready: true }
    );
  }, [anchorEl, anchorPoint, activeSubmenu]);

  useLayoutEffect(() => {
    updatePosition();
  }, [updatePosition, actionQuery, turnQuery, colorQuery]);

  useEffect(() => {
    const onViewportChange = () => updatePosition();
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [updatePosition]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-block-menu-root="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="select-none"
    >
      {/* Ultra-Compact Primary Block Action Menu */}
      <div
        ref={mainRef}
        style={{
          position: 'fixed',
          left: coords.mainLeft,
          top: coords.mainTop,
          zIndex: 9999,
          opacity: coords.ready ? 1 : 0,
        }}
        className="w-[186px] max-h-[calc(100vh-16px)] flex flex-col rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden text-slate-800 dark:text-slate-100"
      >
        {/* Compact Search actions input */}
        <div className="p-1 border-b border-slate-100 dark:border-zinc-800 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-3 h-3 text-slate-400 absolute left-2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={actionQuery}
              onChange={(e) => setActionQuery(e.target.value)}
              placeholder="Search actions..."
              className="w-full h-6 pl-6 pr-1.5 rounded-md border border-slate-200/90 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-[11px] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
          </div>
        </div>

        {/* Uppercase block type label */}
        <div className="px-2 pt-1 pb-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500 shrink-0">
          {selectedCount > 1 ? `${selectedCount} blocks selected` : blockTypeLabel}
        </div>

        <div className="px-1 pb-1 overflow-y-auto flex-1 min-h-0">
          {visibleMainActions.has('turnInto') && (
            <button
              ref={turnBtnRef}
              type="button"
              onMouseEnter={() => setActiveSubmenu('turnInto')}
              onClick={() =>
                setActiveSubmenu((cur) => (cur === 'turnInto' ? null : 'turnInto'))
              }
              className={`w-full px-1.5 py-[3px] rounded-md text-[11.5px] leading-snug flex items-center justify-between gap-1.5 transition-colors ${
                activeSubmenu === 'turnInto'
                  ? 'bg-slate-100 dark:bg-zinc-800 text-slate-900 dark:text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Turn into</span>
              </span>
              <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
            </button>
          )}

          {visibleMainActions.has('color') && (
            <button
              ref={colorBtnRef}
              type="button"
              onMouseEnter={() => setActiveSubmenu('color')}
              onClick={() =>
                setActiveSubmenu((cur) => (cur === 'color' ? null : 'color'))
              }
              className={`w-full px-1.5 py-[3px] rounded-md text-[11.5px] leading-snug flex items-center justify-between gap-1.5 transition-colors ${
                activeSubmenu === 'color'
                  ? 'bg-slate-100 dark:bg-zinc-800 text-slate-900 dark:text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Palette className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Color</span>
              </span>
              <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
            </button>
          )}

          {visibleMainActions.has('sendJivanos') && onSendToJivanos && (
            <button
              type="button"
              onMouseEnter={() => setActiveSubmenu(null)}
              onClick={onSendToJivanos}
              className="w-full px-1.5 py-[3px] rounded-md text-[11.5px] leading-snug flex items-center justify-between gap-1 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Send className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {hasTaskLink ? 'Resend / update in JivanOS' : 'Send to JivanOS'}
                </span>
              </span>
            </button>
          )}

          {visibleMainActions.has('openJivanos') && onOpenInJivanos && (
            <button
              type="button"
              onMouseEnter={() => setActiveSubmenu(null)}
              onClick={onOpenInJivanos}
              className="w-full px-1.5 py-[3px] rounded-md text-[11.5px] leading-snug flex items-center justify-between gap-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <ExternalLink className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                <span className="truncate">Open in JivanOS</span>
              </span>
            </button>
          )}

          {visibleMainActions.has('removeTaskLink') && onRemoveTaskLink && (
            <button
              type="button"
              onMouseEnter={() => setActiveSubmenu(null)}
              onClick={onRemoveTaskLink}
              className="w-full px-1.5 py-[3px] rounded-md text-[11.5px] leading-snug flex items-center justify-between gap-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/35 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Unlink className="w-3 h-3 shrink-0" />
                <span className="truncate">Remove JivanOS link</span>
              </span>
            </button>
          )}

          {visibleMainActions.has('copyLink') && (
            <button
              type="button"
              onMouseEnter={() => setActiveSubmenu(null)}
              onClick={onCopyLinkToBlock}
              className="w-full px-1.5 py-[3px] rounded-md text-[11.5px] leading-snug flex items-center justify-between gap-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <Link2 className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                <span className="truncate">
                  {linkCopied ? 'Link copied!' : 'Copy link to block'}
                </span>
              </span>
              <span className="text-[9.5px] text-slate-400 font-normal shrink-0">
                Alt+⇧+L
              </span>
            </button>
          )}

          {visibleMainActions.has('duplicate') && (
            <button
              type="button"
              onMouseEnter={() => setActiveSubmenu(null)}
              onClick={onDuplicate}
              className="w-full px-1.5 py-[3px] rounded-md text-[11.5px] leading-snug flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <Copy className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Duplicate</span>
              </span>
              <span className="text-[9.5px] text-slate-400 font-normal shrink-0">
                Ctrl+D
              </span>
            </button>
          )}

          {visibleMainActions.has('addBelow') && (
            <button
              type="button"
              onMouseEnter={() => setActiveSubmenu(null)}
              onClick={onAddBelow}
              className="w-full px-1.5 py-[3px] rounded-md text-[11.5px] leading-snug flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <Plus className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Add block below</span>
              </span>
            </button>
          )}

          {visibleMainActions.has('moveUp') && (
            <button
              type="button"
              disabled={!canMoveUp}
              onMouseEnter={() => setActiveSubmenu(null)}
              onClick={onMoveUp}
              className="w-full px-1.5 py-[3px] rounded-md text-[11.5px] leading-snug flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-35"
            >
              <span className="inline-flex items-center gap-1.5">
                <ArrowUp className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Move up</span>
              </span>
            </button>
          )}

          {visibleMainActions.has('moveDown') && (
            <button
              type="button"
              disabled={!canMoveDown}
              onMouseEnter={() => setActiveSubmenu(null)}
              onClick={onMoveDown}
              className="w-full px-1.5 py-[3px] rounded-md text-[11.5px] leading-snug flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-35"
            >
              <span className="inline-flex items-center gap-1.5">
                <ArrowDown className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Move down</span>
              </span>
            </button>
          )}

          {visibleMainActions.has('delete') && (
            <button
              type="button"
              onMouseEnter={() => setActiveSubmenu(null)}
              onClick={onDelete}
              className="w-full px-1.5 py-[3px] rounded-md text-[11.5px] leading-snug flex items-center justify-between gap-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/35 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <Trash2 className="w-3 h-3 shrink-0" />
                <span>Delete</span>
              </span>
              <span className="text-[9.5px] text-slate-400 font-normal shrink-0">
                Del
              </span>
            </button>
          )}
        </div>

        {/* Word & Character Count Footer */}
        <div className="px-2 py-1 border-t border-slate-100 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900/95 text-[10px] leading-tight text-slate-400 dark:text-zinc-500 tabular-nums shrink-0">
          {wordCount} {wordCount === 1 ? 'word' : 'words'}, {charCount}{' '}
          {charCount === 1 ? 'char' : 'chars'}
        </div>
      </div>

      {/* Side Submenu: Turn into */}
      {activeSubmenu === 'turnInto' && (
        <div
          ref={submenuRef}
          style={{
            position: 'fixed',
            left: coords.subLeft,
            top: coords.subTop,
            zIndex: 10000,
            opacity: coords.ready ? 1 : 0,
          }}
          className="w-[172px] max-h-[calc(100vh-16px)] flex flex-col rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden"
        >
          <div className="p-1 border-b border-slate-100 dark:border-zinc-800 shrink-0">
            <div className="relative flex items-center">
              <Search className="w-3 h-3 text-slate-400 absolute left-2 pointer-events-none" />
              <input
                type="text"
                value={turnQuery}
                onChange={(e) => setTurnQuery(e.target.value)}
                placeholder="Turn into..."
                className="w-full h-6 pl-6 pr-1.5 rounded-md border border-slate-200/90 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-[11px] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
            </div>
          </div>
          <div className="p-1 max-h-[260px] overflow-y-auto">
            {filteredTurnInto.map((opt) => {
              const Icon = opt.icon;
              const active = selectedCount <= 1 && currentBlockType === opt.type;
              return (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => onTurnInto(opt.type)}
                  className={`w-full px-1.5 py-[3px] rounded-md text-[11px] leading-snug flex items-center justify-between gap-1.5 transition-colors ${
                    active
                      ? 'bg-emerald-50 dark:bg-emerald-950/45 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Icon
                      className="w-3 h-3 shrink-0"
                      style={{ color: opt.color }}
                    />
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {active && <Check className="w-3 h-3 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Side Submenu: Block Color Picker (Default + 9 Text + 9 Background) */}
      {activeSubmenu === 'color' && (
        <div
          ref={submenuRef}
          style={{
            position: 'fixed',
            left: coords.subLeft,
            top: coords.subTop,
            zIndex: 10000,
            opacity: coords.ready ? 1 : 0,
          }}
          className="w-[178px] max-h-[calc(100vh-16px)] flex flex-col rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden"
        >
          <div className="p-1 border-b border-slate-100 dark:border-zinc-800 shrink-0">
            <div className="relative flex items-center">
              <Search className="w-3 h-3 text-slate-400 absolute left-2 pointer-events-none" />
              <input
                type="text"
                value={colorQuery}
                onChange={(e) => setColorQuery(e.target.value)}
                placeholder="Color..."
                className="w-full h-6 pl-6 pr-1.5 rounded-md border border-slate-200/90 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-[11px] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="p-1 max-h-[280px] overflow-y-auto">
            {filteredColors.showDefault && (
              <button
                type="button"
                onClick={() => onSetBlockColor(null, 'default')}
                className="w-full px-1.5 py-[3px] rounded-md text-[11px] leading-snug flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-4 flex items-center justify-center text-[11px] text-slate-400">
                    ∅
                  </span>
                  <span>Default</span>
                </span>
                {currentColor === null && currentBg === null && (
                  <Check className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                )}
              </button>
            )}

            {filteredColors.textColors.map((c) => {
              const isActive = currentColor === c.id;
              return (
                <button
                  key={`text-${c.id}`}
                  type="button"
                  onClick={() => onSetBlockColor(c.id, 'text')}
                  className="w-full px-1.5 py-[3px] rounded-md text-[11px] leading-snug flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-4 h-4 flex items-center justify-center text-[11px] font-bold"
                      style={{ color: c.textHex }}
                    >
                      A
                    </span>
                    <span>{c.label}</span>
                  </span>
                  {isActive && (
                    <Check className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                  )}
                </button>
              );
            })}

            {filteredColors.bgColors.map((c) => {
              const isActive = currentBg === c.id;
              return (
                <button
                  key={`bg-${c.id}`}
                  type="button"
                  onClick={() => onSetBlockColor(c.id, 'bg')}
                  className="w-full px-1.5 py-[3px] rounded-md text-[11px] leading-snug flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-4 h-4 rounded border shrink-0"
                      style={{
                        backgroundColor: c.bgHex,
                        borderColor: c.borderHex,
                      }}
                    />
                    <span>{c.label} background</span>
                  </span>
                  {isActive && (
                    <Check className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
