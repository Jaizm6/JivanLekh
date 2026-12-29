import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, MoreHorizontal, X } from 'lucide-react';

export interface RulerQuickMenuProps {
  angle: number;
  measuringAngle: boolean;
  hideDigits: boolean;
  unit: 'cm' | 'in';
  hidden: boolean;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onSetAngle: (deg: number) => void;
  onToggleMeasureAngle: () => void;
  onToggleHideRuler: () => void;
  onToggleHideDigits: () => void;
  onToggleUnit: () => void;
  onTurnOff: () => void;
}

/**
 * Compact dark floating Ruler menu & Set Angle modal inspired by mobile drafting apps.
 * Stays cleanly positioned without blocking strokes or removing existing ruler controls.
 */
export function RulerQuickMenu({
  angle,
  measuringAngle,
  hideDigits,
  unit,
  hidden,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onSetAngle,
  onToggleMeasureAngle,
  onToggleHideRuler,
  onToggleHideDigits,
  onToggleUnit,
  onTurnOff,
}: RulerQuickMenuProps) {
  const [angleModalOpen, setAngleModalOpen] = useState(false);
  const [angleInput, setAngleInput] = useState(String(angle));

  useEffect(() => {
    if (angleModalOpen) {
      setAngleInput(String(Math.round(((angle % 360) + 360) % 360)));
    }
  }, [angleModalOpen, angle]);

  const handleConfirmAngle = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(angleInput);
    if (Number.isFinite(parsed)) {
      const normalized = ((Math.round(parsed) % 360) + 360) % 360;
      onSetAngle(normalized);
    }
    setAngleModalOpen(false);
    onCloseMenu();
  };

  return (
    <>
      {/* Compact Center Pill Trigger when Ruler is visible OR quick Show pill when hidden */}
      <div
        data-excalidraw="true"
        data-no-drawer-swipe="true"
        className="absolute right-2 sm:right-3 bottom-20 sm:bottom-24 z-20 flex items-center gap-1"
      >
        {hidden ? (
          <button
            type="button"
            data-testid="ruler-show-btn"
            onClick={onToggleHideRuler}
            className="min-h-[44px] px-3 rounded-full bg-slate-900 text-slate-100 border border-slate-700 shadow-xl inline-flex items-center gap-1.5 text-xs font-semibold hover:bg-slate-800 transition-colors"
            title="Show ruler"
          >
            <Eye className="w-3.5 h-3.5 text-amber-400" />
            <span>Show Ruler</span>
          </button>
        ) : (
          <div className="inline-flex items-center rounded-full bg-slate-900/95 text-slate-100 border border-slate-700 shadow-xl overflow-hidden">
            <button
              type="button"
              data-testid="ruler-angle-dial-btn"
              onClick={onToggleMeasureAngle}
              className={`min-h-[44px] min-w-[48px] px-2.5 text-xs font-mono font-bold tabular-nums inline-flex items-center justify-center transition-colors ${
                measuringAngle ? 'bg-indigo-600 text-white' : 'hover:bg-slate-800 text-amber-300'
              }`}
              title={measuringAngle ? 'Stop measuring angle' : 'Tap to measure angle'}
            >
              {Math.round(angle)}°
            </button>
            <span className="w-px h-5 bg-slate-700 shrink-0" />
            <button
              type="button"
              data-testid="ruler-quick-menu-btn"
              aria-label="Ruler options menu"
              aria-expanded={menuOpen}
              onClick={onToggleMenu}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-slate-800 transition-colors"
              title="Ruler options"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Compact Dark Ruler Options Popover */}
      {menuOpen && !hidden && (
        <div
          data-excalidraw="true"
          data-no-drawer-swipe="true"
          data-testid="ruler-quick-menu"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute right-2 sm:right-3 bottom-34 sm:bottom-36 z-30 w-52 rounded-2xl bg-slate-900 text-slate-100 border border-slate-700 shadow-2xl overflow-hidden py-1"
        >
          <button
            type="button"
            data-testid="ruler-menu-set-angle"
            onClick={() => {
              onCloseMenu();
              setAngleModalOpen(true);
            }}
            className="w-full min-h-[44px] px-4 text-left text-sm font-medium hover:bg-slate-800 flex items-center justify-between transition-colors"
          >
            <span>Set Angle</span>
            <span className="text-xs font-mono tabular-nums text-slate-400">{Math.round(angle)}°</span>
          </button>
          <button
            type="button"
            data-testid="ruler-menu-measure-angle"
            onClick={() => {
              onToggleMeasureAngle();
              onCloseMenu();
            }}
            className="w-full min-h-[44px] px-4 text-left text-sm font-medium hover:bg-slate-800 flex items-center justify-between transition-colors"
          >
            <span>{measuringAngle ? 'Stop Measuring' : 'Measure Angle'}</span>
            {measuringAngle && <span className="w-2 h-2 rounded-full bg-indigo-400" />}
          </button>
          <button
            type="button"
            data-testid="ruler-menu-hide"
            onClick={() => {
              onToggleHideRuler();
              onCloseMenu();
            }}
            className="w-full min-h-[44px] px-4 text-left text-sm font-medium hover:bg-slate-800 flex items-center justify-between transition-colors"
          >
            <span>Hide Ruler</span>
            <EyeOff className="w-3.5 h-3.5 text-slate-400" />
          </button>
          <div className="my-1 border-t border-slate-800" />
          <button
            type="button"
            data-testid="ruler-menu-toggle-digits"
            onClick={() => {
              onToggleHideDigits();
              onCloseMenu();
            }}
            className="w-full min-h-[44px] px-4 text-left text-sm font-medium hover:bg-slate-800 transition-colors"
          >
            {hideDigits ? 'Show Digits' : 'Hide Digits'}
          </button>
          <button
            type="button"
            data-testid="ruler-menu-toggle-unit"
            onClick={() => {
              onToggleUnit();
              onCloseMenu();
            }}
            className="w-full min-h-[44px] px-4 text-left text-sm font-medium hover:bg-slate-800 transition-colors"
          >
            {unit === 'cm' ? 'Use Inches' : 'Use Centimeters'}
          </button>
          <div className="my-1 border-t border-slate-800" />
          <button
            type="button"
            data-testid="ruler-menu-turn-off"
            onClick={() => {
              onTurnOff();
              onCloseMenu();
            }}
            className="w-full min-h-[44px] px-4 text-left text-sm font-medium text-rose-400 hover:bg-slate-800 transition-colors"
          >
            Turn Off Ruler
          </button>
        </div>
      )}

      {/* Set Ruler Angle Modal */}
      {angleModalOpen && (
        <div
          data-excalidraw="true"
          data-no-drawer-swipe="true"
          className="absolute inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) setAngleModalOpen(false);
          }}
        >
          <form
            data-testid="ruler-angle-modal"
            noValidate
            onSubmit={handleConfirmAngle}
            className="w-full max-w-[300px] rounded-2xl bg-slate-900 text-slate-100 border border-slate-700 shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Set Ruler Angle</h3>
              <button
                type="button"
                aria-label="Close angle dialog"
                onClick={() => setAngleModalOpen(false)}
                className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="jl-ruler-angle-input" className="text-xs text-slate-400">
                Enter angle (0°–359°)
              </label>
              <input
                id="jl-ruler-angle-input"
                data-testid="ruler-angle-input"
                type="number"
                inputMode="numeric"
                min={0}
                max={359}
                autoFocus
                value={angleInput}
                onChange={(e) => setAngleInput(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 border border-slate-600 focus:border-indigo-500 px-3 text-sm font-mono tabular-nums text-white outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAngleModalOpen(false)}
                className="min-h-[44px] rounded-full bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="ruler-angle-confirm"
                className="min-h-[44px] rounded-full bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors"
              >
                Confirm
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
