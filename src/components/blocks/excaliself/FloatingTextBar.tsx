import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Copy,
  Italic,
  Lock,
  Minus,
  MoreHorizontal,
  PaintBucket,
  Plus,
  Scissors,
  Sticker,
  Trash2,
  Underline,
  Unlock,
} from 'lucide-react';
import type { ExcaliElement, ExcaliFontFamily } from './types';
import { CustomColorCodeButton } from '../../ui/CustomColorCodeButton';

const TEXT_COLORS = [
  '#1e1e1e',
  '#ffffff',
  '#ef4444',
  '#f97316',
  '#facc15',
  '#10b981',
  '#0ea5e9',
  '#6366f1',
  '#a855f7',
  '#ec4899',
];

const FILL_SWATCHES = [
  'transparent',
  '#fef9c3',
  '#fed7aa',
  '#bbf7d0',
  '#bae6fd',
  '#ddd6fe',
  '#fbcfe8',
  '#1e293b',
];

export interface FloatingTextBarProps {
  element: ExcaliElement;
  isEditing: boolean;
  onUpdate: (patch: Partial<ExcaliElement>) => void;
  onDuplicate: () => void;
  onCut: () => void;
  onToggleLock: () => void;
  onDelete: () => void;
  onSaveAsSticker: () => void;
  onDoneEditing?: () => void;
}

/**
 * Compact dark floating bar above a selected text element (plus keyboard strip when editing).
 */
export function FloatingTextBar({
  element,
  isEditing,
  onUpdate,
  onDuplicate,
  onCut,
  onToggleLock,
  onDelete,
  onSaveAsSticker,
  onDoneEditing,
}: FloatingTextBarProps) {
  const [subMenu, setSubMenu] = useState<'none' | 'style' | 'color' | 'fill' | 'more'>('none');

  const fontSize = Math.round(element.fontSize || 18);
  const lineHeight = Number((element.lineHeight || 1.38).toFixed(1));
  const align = element.textAlign || 'left';
  const fontFamily: ExcaliFontFamily = element.fontFamily || 'hand';

  const toggleSub = (next: 'style' | 'color' | 'fill' | 'more') => {
    setSubMenu((cur) => (cur === next ? 'none' : next));
  };

  return (
    <div
      data-excalidraw="true"
      data-no-drawer-swipe="true"
      data-testid="floating-text-bar"
      onPointerDown={(e) => e.stopPropagation()}
      className={`absolute left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 max-w-[calc(100%-0.75rem)] ${
        isEditing ? 'bottom-3' : 'top-14 sm:top-16'
      }`}
    >
      {/* Sub-popover */}
      {subMenu === 'style' && (
        <div
          data-testid="text-style-popover"
          className="w-64 rounded-2xl bg-slate-900 text-slate-100 border border-slate-700 shadow-2xl p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between text-xs font-bold">
            <span>Text Style</span>
            <span className="text-[10px] font-normal text-slate-400 capitalize">{fontFamily}</span>
          </div>

          <div className="grid grid-cols-3 gap-1 bg-slate-800 p-1 rounded-xl">
            {(
              [
                { id: 'hand', label: 'Hand' },
                { id: 'sans', label: 'Sans' },
                { id: 'mono', label: 'Mono' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onUpdate({ fontFamily: f.id })}
                className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                  fontFamily === f.id ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-300">Font Size</span>
            <div className="inline-flex items-center gap-1 bg-slate-800 rounded-xl p-0.5">
              <button
                type="button"
                aria-label="Decrease font size"
                onClick={() => onUpdate({ fontSize: Math.max(10, fontSize - 2) })}
                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center hover:bg-slate-700"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-8 text-center text-xs font-mono tabular-nums font-bold">
                {fontSize}
              </span>
              <button
                type="button"
                aria-label="Increase font size"
                onClick={() => onUpdate({ fontSize: Math.min(96, fontSize + 2) })}
                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center hover:bg-slate-700"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-300">Line Spacing</span>
            <div className="inline-flex items-center gap-1 bg-slate-800 rounded-xl p-0.5">
              <button
                type="button"
                aria-label="Decrease line spacing"
                onClick={() =>
                  onUpdate({ lineHeight: Math.max(0.9, Number((lineHeight - 0.1).toFixed(1))) })
                }
                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center hover:bg-slate-700"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-9 text-center text-xs font-mono tabular-nums font-bold">
                {lineHeight.toFixed(1)}x
              </span>
              <button
                type="button"
                aria-label="Increase line spacing"
                onClick={() =>
                  onUpdate({ lineHeight: Math.min(2.6, Number((lineHeight + 0.1).toFixed(1))) })
                }
                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center hover:bg-slate-700"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-6 gap-1 pt-0.5">
            <button
              type="button"
              aria-label="Bold"
              aria-pressed={Boolean(element.textBold)}
              onClick={() => onUpdate({ textBold: !element.textBold })}
              className={`min-h-[36px] rounded-lg flex items-center justify-center ${
                element.textBold ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Italic"
              aria-pressed={Boolean(element.textItalic)}
              onClick={() => onUpdate({ textItalic: !element.textItalic })}
              className={`min-h-[36px] rounded-lg flex items-center justify-center ${
                element.textItalic ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Underline"
              aria-pressed={Boolean(element.textUnderline)}
              onClick={() => onUpdate({ textUnderline: !element.textUnderline })}
              className={`min-h-[36px] rounded-lg flex items-center justify-center ${
                element.textUnderline ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Align left"
              aria-pressed={align === 'left'}
              onClick={() => onUpdate({ textAlign: 'left' })}
              className={`min-h-[36px] rounded-lg flex items-center justify-center ${
                align === 'left' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Align center"
              aria-pressed={align === 'center'}
              onClick={() => onUpdate({ textAlign: 'center' })}
              className={`min-h-[36px] rounded-lg flex items-center justify-center ${
                align === 'center' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Align right"
              aria-pressed={align === 'right'}
              onClick={() => onUpdate({ textAlign: 'right' })}
              className={`min-h-[36px] rounded-lg flex items-center justify-center ${
                align === 'right' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {subMenu === 'color' && (
        <div className="w-60 rounded-2xl bg-slate-900 text-slate-100 border border-slate-700 shadow-2xl p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Text Color</span>
            <CustomColorCodeButton
              size="sm"
              value={element.strokeColor}
              label="Text color"
              onChange={(hex) => onUpdate({ strokeColor: hex })}
            />
          </div>
          <div className="grid grid-cols-5 gap-1">
            {TEXT_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Text color ${hex}`}
                onClick={() => onUpdate({ strokeColor: hex })}
                className={`min-w-[36px] min-h-[36px] rounded-lg border flex items-center justify-center ${
                  element.strokeColor.toLowerCase() === hex.toLowerCase()
                    ? 'border-indigo-400 ring-1 ring-indigo-400'
                    : 'border-slate-700'
                }`}
              >
                <span
                  className="w-5 h-5 rounded-full border border-slate-500"
                  style={{ backgroundColor: hex }}
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {subMenu === 'fill' && (
        <div className="w-60 rounded-2xl bg-slate-900 text-slate-100 border border-slate-700 shadow-2xl p-2.5 space-y-2">
          <span className="text-xs font-bold block">Fill Color</span>
          <div className="grid grid-cols-4 gap-1.5">
            {FILL_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Fill color ${hex}`}
                onClick={() => onUpdate({ backgroundColor: hex })}
                className={`min-h-[36px] rounded-lg border flex items-center justify-center ${
                  element.backgroundColor === hex ? 'border-indigo-400 ring-1 ring-indigo-400' : 'border-slate-700'
                }`}
              >
                {hex === 'transparent' ? (
                  <span className="text-[10px] font-bold text-slate-400">None</span>
                ) : (
                  <span className="w-5 h-5 rounded-md border border-slate-500" style={{ backgroundColor: hex }} />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {subMenu === 'more' && (
        <div className="rounded-2xl bg-slate-900 text-slate-100 border border-slate-700 shadow-2xl p-1 min-w-[168px]">
          <button
            type="button"
            data-testid="text-save-sticker"
            onClick={() => {
              onSaveAsSticker();
              setSubMenu('none');
            }}
            className="w-full min-h-[44px] px-3 rounded-xl hover:bg-slate-800 flex items-center gap-2 text-xs font-semibold"
          >
            <Sticker className="w-4 h-4 text-amber-400" />
            <span>Save as Sticker</span>
          </button>
        </div>
      )}

      {/* Main Compact Action Pill */}
      <div className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-slate-900 text-slate-100 border border-slate-700 shadow-2xl overflow-x-auto no-scrollbar max-w-full">
        <button
          type="button"
          data-testid="text-bar-style-btn"
          aria-label="Text style"
          onClick={() => toggleSub('style')}
          className={`min-w-[40px] min-h-[38px] rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
            subMenu === 'style' ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800'
          }`}
        >
          Aa
        </button>
        <button
          type="button"
          aria-label="Text color"
          onClick={() => toggleSub('color')}
          className={`min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center shrink-0 ${
            subMenu === 'color' ? 'bg-slate-700' : 'hover:bg-slate-800'
          }`}
        >
          <span
            className="w-4 h-4 rounded-full border border-slate-400"
            style={{ backgroundColor: element.strokeColor }}
          />
        </button>
        <button
          type="button"
          aria-label="Text fill color"
          onClick={() => toggleSub('fill')}
          className={`min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center shrink-0 ${
            subMenu === 'fill' ? 'bg-slate-700' : 'hover:bg-slate-800'
          }`}
        >
          <PaintBucket className="w-3.5 h-3.5" />
        </button>

        {isEditing ? (
          <>
            <span className="w-px h-5 bg-slate-700 mx-0.5 shrink-0" />
            <button
              type="button"
              aria-label="Toggle bold"
              aria-pressed={Boolean(element.textBold)}
              onClick={() => onUpdate({ textBold: !element.textBold })}
              className={`min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center shrink-0 ${
                element.textBold ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800'
              }`}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Toggle italic"
              aria-pressed={Boolean(element.textItalic)}
              onClick={() => onUpdate({ textItalic: !element.textItalic })}
              className={`min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center shrink-0 ${
                element.textItalic ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800'
              }`}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Toggle underline"
              aria-pressed={Boolean(element.textUnderline)}
              onClick={() => onUpdate({ textUnderline: !element.textUnderline })}
              className={`min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center shrink-0 ${
                element.textUnderline ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800'
              }`}
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            {onDoneEditing && (
              <button
                type="button"
                onClick={onDoneEditing}
                className="min-h-[38px] px-3 rounded-full bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shrink-0 ml-0.5"
              >
                Done
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              aria-label="Duplicate text"
              onClick={onDuplicate}
              className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center hover:bg-slate-800 shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Cut text"
              onClick={onCut}
              className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center hover:bg-slate-800 shrink-0"
            >
              <Scissors className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label={element.locked ? 'Unlock text' : 'Lock text'}
              onClick={onToggleLock}
              className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center hover:bg-slate-800 shrink-0"
            >
              {element.locked ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Unlock className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              aria-label="Delete text"
              onClick={onDelete}
              className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center hover:bg-rose-950 text-rose-400 shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="text-bar-more-btn"
              aria-label="More text actions"
              onClick={() => toggleSub('more')}
              className={`min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center shrink-0 ${
                subMenu === 'more' ? 'bg-slate-700' : 'hover:bg-slate-800'
              }`}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
