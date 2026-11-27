import React from 'react';
import { Check, Moon, Palette, Sun, X } from 'lucide-react';
import {
  BUILT_IN_DARK_THEMES,
  BUILT_IN_LIGHT_THEMES,
  type ThemePalette,
} from '../lib/themePresets';

interface Props {
  open: boolean;
  activeThemeId: string;
  onSelectTheme: (palette: ThemePalette) => void;
  onClose: () => void;
}

function PaletteCard({
  palette,
  active,
  onSelect,
}: {
  palette: ThemePalette;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`text-left rounded-xl p-3 border transition-all flex flex-col gap-2.5 ${
        active
          ? 'ring-2 ring-emerald-500 border-emerald-500 shadow-sm'
          : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
      }`}
      style={{
        backgroundColor: palette.background,
        color: palette.paragraph,
      }}
    >
      {/* Expressive mini UI swatch preview */}
      <div
        className="w-full h-14 rounded-lg border p-2 flex flex-col justify-between overflow-hidden"
        style={{
          backgroundColor: palette.secondaryBackground,
          borderColor: palette.border,
        }}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span
            className="h-2 w-12 rounded-full"
            style={{ backgroundColor: palette.heading }}
          />
          <span
            className="h-3.5 w-3.5 rounded-full shrink-0 flex items-center justify-center"
            style={{
              backgroundColor: palette.accent,
              color: palette.accentForeground,
            }}
          >
            {active && <Check className="w-2.5 h-2.5" />}
          </span>
        </div>
        <div className="space-y-1">
          <div
            className="h-1.5 w-4/5 rounded-full opacity-60"
            style={{ backgroundColor: palette.secondaryParagraph }}
          />
          <div className="flex items-center gap-1">
            <span
              className="h-2.5 w-7 rounded"
              style={{ backgroundColor: palette.selectedBackground }}
            />
            <span
              className="h-2.5 w-10 rounded"
              style={{ backgroundColor: palette.accent, opacity: 0.85 }}
            />
          </div>
        </div>
      </div>

      {/* Swatch dots + label */}
      <div className="space-y-0.5 min-w-0">
        <div className="flex items-center justify-between gap-1.5">
          <span
            className="text-xs font-bold truncate"
            style={{ color: palette.heading }}
          >
            {palette.name}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {[palette.background, palette.secondaryBackground, palette.accent].map(
              (c, i) => (
                <span
                  key={i}
                  className="w-2.5 h-2.5 rounded-full border border-black/15"
                  style={{ backgroundColor: c }}
                />
              )
            )}
          </div>
        </div>
        <p
          className="text-[10.5px] leading-snug line-clamp-2"
          style={{ color: palette.secondaryParagraph }}
        >
          {palette.description}
        </p>
      </div>
    </button>
  );
}

export function ThemePickerModal({
  open,
  activeThemeId,
  onSelectTheme,
  onClose,
}: Props) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-2xl max-h-[88dvh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Palette className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Built-in Theme Palettes
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Single persisted theme synced locally · Warm Sepia & 9 curated presets
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close theme picker"
            className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Light Palettes */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Sun className="w-3.5 h-3.5" />
              Light Palettes
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {BUILT_IN_LIGHT_THEMES.map((palette) => (
                <PaletteCard
                  key={palette.id}
                  palette={palette}
                  active={activeThemeId === palette.id}
                  onSelect={() => onSelectTheme(palette)}
                />
              ))}
            </div>
          </section>

          {/* Dark Palettes */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Moon className="w-3.5 h-3.5" />
              Dark Palettes
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {BUILT_IN_DARK_THEMES.map((palette) => (
                <PaletteCard
                  key={palette.id}
                  palette={palette}
                  active={activeThemeId === palette.id}
                  onSelect={() => onSelectTheme(palette)}
                />
              ))}
            </div>
          </section>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
