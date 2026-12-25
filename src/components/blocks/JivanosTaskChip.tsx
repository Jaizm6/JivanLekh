import React, { memo } from 'react';
import { Calendar, CheckSquare } from 'lucide-react';
import type { TaskLinkV1 } from '../../types/jivanlekh';
import { formatDate } from '../../lib/dateFormat';

export interface JivanosTaskChipProps {
  linkId: string;
  taskLink: TaskLinkV1;
  onActivate: (anchorEl: HTMLElement) => void;
}

/**
 * Isolated memoized chip rendered next to a block linked to JivanOS.
 * Displays ONLY static JivanLekh snapshot info ("In JivanOS" · "Sent" · formatted DD-MM-YYYY),
 * never live task status ("Active", "Done", "Overdue").
 */
export const JivanosTaskChip = memo(function JivanosTaskChip({
  linkId,
  taskLink,
  onActivate,
}: JivanosTaskChipProps) {
  const Icon = taskLink.kind === 'event' ? Calendar : CheckSquare;
  const dueLabel = taskLink.dueDate ? formatDate(taskLink.dueDate) : null;

  return (
    <button
      type="button"
      data-jivanos-chip={linkId}
      contentEditable={false}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        onActivate(e.currentTarget);
      }}
      title={`In JivanOS · Sent${dueLabel ? ` · ${dueLabel}` : ''}`}
      className="inline-flex items-center gap-1 ml-1.5 px-2 py-0.5 min-h-[24px] rounded-md border border-sky-200 dark:border-sky-800/80 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-[11px] font-medium leading-none align-middle hover:bg-sky-100 dark:hover:bg-sky-900/50 focus:outline-none focus:ring-2 focus:ring-sky-500/60 transition-colors select-none"
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>In JivanOS</span>
      <span className="opacity-65">·</span>
      <span>Sent</span>
      {dueLabel && dueLabel !== '—' && (
        <>
          <span className="opacity-65">·</span>
          <span className="tabular-nums">{dueLabel}</span>
        </>
      )}
    </button>
  );
});
