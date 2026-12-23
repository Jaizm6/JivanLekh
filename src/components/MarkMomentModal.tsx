import { useState } from 'react';
import { Flag, X } from 'lucide-react';
import { recordMarkedMoment } from '../lib/appLog';

export interface MarkMomentModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (summary: string) => void;
}

export function MarkMomentModal({ open, onClose, onSaved }: MarkMomentModalProps) {
  const [note, setNote] = useState('');

  if (!open) return null;

  const handleSave = () => {
    const trimmed = note.trim();
    recordMarkedMoment(trimmed || 'Something looked wrong');
    setNote('');
    onSaved?.('Marked this moment with the last 60 seconds of activity.');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mark-moment-title"
      data-testid="mark-moment-modal"
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/50"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-card)] text-[var(--jl-on-surface)] p-4 space-y-3 shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Flag className="w-4 h-4 text-[var(--jl-primary)] shrink-0" />
            <h2
              id="mark-moment-title"
              className="text-sm font-semibold text-[var(--jl-heading)] truncate"
            >
              Mark this moment
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -mr-2 -my-2 rounded-xl flex items-center justify-center text-[var(--jl-muted)] hover:text-[var(--jl-heading)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[var(--jl-heading)]">
            What looked wrong?
          </span>
          <input
            type="text"
            value={note}
            maxLength={140}
            autoFocus
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSave();
              if (e.key === 'Escape') onClose();
            }}
            placeholder="e.g. checklist conversion skipped lines"
            className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface)] text-xs text-[var(--jl-on-surface)] focus-visible:outline-2 focus-visible:outline-[var(--jl-primary)]"
          />
        </label>

        <p className="text-[11px] text-[var(--jl-muted)] leading-snug">
          Do not type private info. Saves the last 60 seconds of redacted app events.
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-[var(--jl-outline-variant)] text-xs font-semibold text-[var(--jl-on-surface)]"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="mark-moment-save-btn"
            onClick={handleSave}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--jl-primary)] text-[var(--jl-on-primary)] text-xs font-semibold"
          >
            Save mark
          </button>
        </div>
      </div>
    </div>
  );
}
