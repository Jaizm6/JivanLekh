import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckSquare,
  ExternalLink,
  ListChecks,
  Send,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { SwipeableSheet } from './ui/SwipeableSheet';
import { DateInputDDMMYYYY } from './ui/DateInputDDMMYYYY';
import type { TaskLinkV1 } from '../types/jivanlekh';
import {
  JIVANOS_MAX_CHECKLIST_ITEM_LENGTH,
  JIVANOS_MAX_CHECKLIST_ITEMS,
  JIVANOS_MAX_NOTES_LENGTH,
  JIVANOS_MAX_QUERY_LENGTH,
  JIVANOS_MAX_TITLE_LENGTH,
  buildIdempotencyKey,
  buildOpenInJivanosUrl,
  buildPayload,
  buildReturnUrl,
  cleanBlockTextForJivanos,
  encodeHandoffUrl,
  openExternalHandoffUrl,
  validateJivanosOrigin,
  type JivanosPriority,
  type JivanosQuadrant,
  type JivanosReminderTiming,
  type JivanosReminderType,
} from '../lib/jivanosLink';
import { computeLocalDateKey } from '../lib/journalModel';
import { formatDate } from '../lib/dateFormat';

export interface JivanosSendSheetTarget {
  noteId: string;
  noteTitle: string;
  blockId: string;
  blockIndex: number;
  linkId: string;
  initialTitle: string;
  initialChecklist: string[];
  existingTaskLink?: TaskLinkV1;
}

export interface JivanosSendSheetProps {
  open: boolean;
  target: JivanosSendSheetTarget | null;
  jivanosOrigin?: string;
  onSaveJivanosOrigin: (origin: string) => void;
  onCommitTaskLink: (params: {
    blockId: string;
    linkId: string;
    taskLink: TaskLinkV1;
  }) => void;
  onRemoveTaskLink: (params: { blockId: string; linkId: string }) => void;
  onClose: () => void;
  onToast?: (msg: string) => void;
}

const PRIORITY_OPTIONS: Array<{ value: JivanosPriority; label: string }> = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
  { value: 'P1', label: 'P1' },
  { value: 'P2', label: 'P2' },
  { value: 'P3', label: 'P3' },
  { value: 'P4', label: 'P4' },
];

const QUADRANT_OPTIONS: Array<{ value: JivanosQuadrant; label: string }> = [
  { value: 'neither', label: 'Default (No quadrant)' },
  { value: 'urgent_important', label: 'Urgent & Important' },
  { value: 'not_urgent_important', label: 'Not Urgent & Important' },
  { value: 'urgent_not_important', label: 'Urgent & Not Important' },
  { value: 'not_urgent_not_important', label: 'Not Urgent & Not Important' },
];

const REMINDER_TIMING_OPTIONS: Array<{ value: JivanosReminderTiming; label: string }> = [
  { value: 'on_time', label: 'At time' },
  { value: '5m', label: '5 min before' },
  { value: '10m', label: '10 min before' },
  { value: '15m', label: '15 min before' },
  { value: '30m', label: '30 min before' },
  { value: '1h', label: '1 hour before' },
  { value: '1d', label: '1 day before' },
];

export const JivanosSendSheet: React.FC<JivanosSendSheetProps> = ({
  open,
  target,
  jivanosOrigin,
  onSaveJivanosOrigin,
  onCommitTaskLink,
  onRemoveTaskLink,
  onClose,
  onToast,
}) => {
  const existing = target?.existingTaskLink;
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [mode, setMode] = useState<'task' | 'event'>('task');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [isAllDay, setIsAllDay] = useState(false);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [priority, setPriority] = useState<JivanosPriority>('medium');
  const [quadrant, setQuadrant] = useState<JivanosQuadrant>('neither');
  const [reminderType, setReminderType] = useState<JivanosReminderType>('none');
  const [reminderTiming, setReminderTiming] = useState<JivanosReminderTiming>('15m');
  const [checklist, setChecklist] = useState<string[]>([]);
  const [originDraft, setOriginDraft] = useState('');
  const [originError, setOriginError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !target) return;
    const prev = target.existingTaskLink;
    const cleanInitTitle = cleanBlockTextForJivanos(target.initialTitle, false).slice(
      0,
      JIVANOS_MAX_TITLE_LENGTH
    );
    setTitle(cleanInitTitle || prev?.title || '');
    setNotes('');
    setMode(prev?.kind === 'event' ? 'event' : 'task');
    setDueDate(prev?.dueDate || computeLocalDateKey(new Date()));
    setDueTime(prev?.dueTime || '');
    setIsAllDay(false);
    setStartTime(prev?.start || '09:00');
    setEndTime(prev?.end || '10:00');
    setPriority('medium');
    setQuadrant('neither');
    setReminderType('none');
    setReminderTiming('15m');
    setChecklist(target.initialChecklist.slice(0, JIVANOS_MAX_CHECKLIST_ITEMS));
    setOriginDraft(jivanosOrigin || '');
    setOriginError(null);
    setConfirmRemove(false);
    setSubmitError(null);
  }, [open, target, jivanosOrigin]);

  const validatedOrigin = useMemo(
    () => validateJivanosOrigin(jivanosOrigin),
    [jivanosOrigin]
  );

  const buildPreview = useMemo(() => {
    if (!target) return null;
    const payloadRes = buildPayload({
      noteId: target.noteId,
      linkId: target.linkId,
      noteTitle: target.noteTitle || 'Untitled Note',
      title,
      notes,
      dueDate: dueDate || undefined,
      dueTime: mode === 'task' && !isAllDay && dueTime ? dueTime : undefined,
      start: mode === 'event' ? startTime : undefined,
      end: mode === 'event' ? endTime : undefined,
      isAllDay: mode === 'task' && isAllDay ? true : undefined,
      priority: mode === 'event' ? priority : undefined,
      quadrant: mode === 'task' && quadrant !== 'neither' ? quadrant : undefined,
      reminderType: reminderType !== 'none' ? reminderType : undefined,
      reminderTiming: reminderType !== 'none' ? reminderTiming : undefined,
      checklist,
      idempotencyKey:
        target.existingTaskLink?.idempotencyKey ??
        buildIdempotencyKey(target.noteId, target.linkId),
    });
    if (!payloadRes.ok) {
      return { ok: false as const, error: payloadRes.message };
    }
    if (!validatedOrigin.ok) {
      return { ok: false as const, error: null, payloadRes };
    }
    const returnUrl = buildReturnUrl(target.noteId, target.linkId);
    const handoff = encodeHandoffUrl(validatedOrigin.origin, payloadRes.payload, returnUrl);
    if (!handoff.ok) {
      return { ok: false as const, error: handoff.message };
    }
    return {
      ok: true as const,
      payloadRes,
      handoff,
    };
  }, [
    target,
    title,
    notes,
    mode,
    dueDate,
    dueTime,
    isAllDay,
    startTime,
    endTime,
    priority,
    quadrant,
    reminderType,
    reminderTiming,
    checklist,
    validatedOrigin,
  ]);

  if (!open || !target) return null;

  const queryExceeds = Boolean(buildPreview?.ok && buildPreview.handoff.exceedsLimit);
  const charsOver = buildPreview?.ok ? buildPreview.handoff.charsOver : 0;

  const handleSaveOriginInline = () => {
    const check = validateJivanosOrigin(originDraft);
    if (!check.ok) {
      setOriginError(check.message);
      return;
    }
    setOriginError(null);
    onSaveJivanosOrigin(check.origin);
    onToast?.('Saved JivanOS address');
  };

  const handleTrimChecklistToFit = () => {
    if (!target || !validatedOrigin.ok) return;
    const returnUrl = buildReturnUrl(target.noteId, target.linkId);
    let trimmed = [...checklist];
    while (trimmed.length > 0) {
      trimmed = trimmed.slice(0, trimmed.length - 1);
      const res = buildPayload({
        noteId: target.noteId,
        linkId: target.linkId,
        noteTitle: target.noteTitle || 'Untitled Note',
        title,
        notes,
        dueDate: dueDate || undefined,
        dueTime: mode === 'task' && !isAllDay && dueTime ? dueTime : undefined,
        start: mode === 'event' ? startTime : undefined,
        end: mode === 'event' ? endTime : undefined,
        isAllDay: mode === 'task' && isAllDay ? true : undefined,
        priority: mode === 'event' ? priority : undefined,
        quadrant: mode === 'task' && quadrant !== 'neither' ? quadrant : undefined,
        reminderType: reminderType !== 'none' ? reminderType : undefined,
        reminderTiming: reminderType !== 'none' ? reminderTiming : undefined,
        checklist: trimmed,
        idempotencyKey:
          target.existingTaskLink?.idempotencyKey ??
          buildIdempotencyKey(target.noteId, target.linkId),
      });
      if (!res.ok) break;
      const encoded = encodeHandoffUrl(validatedOrigin.origin, res.payload, returnUrl);
      if (encoded.ok && !encoded.exceedsLimit) {
        setChecklist(trimmed);
        return;
      }
    }
    setChecklist([]);
  };

  const handleSend = async () => {
    setSubmitError(null);
    if (!validatedOrigin.ok) {
      setSubmitError(validatedOrigin.message);
      return;
    }
    if (!buildPreview || !buildPreview.ok) {
      setSubmitError(buildPreview?.error || 'Check required fields.');
      return;
    }
    if (buildPreview.handoff.exceedsLimit) {
      setSubmitError(
        `Handoff link is ${buildPreview.handoff.charsOver} characters over the ${JIVANOS_MAX_QUERY_LENGTH}-character limit.`
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const { payload, kind } = buildPreview.payloadRes;
    const nextTaskLink: TaskLinkV1 = {
      v: 1,
      idempotencyKey: payload.idempotencyKey,
      title: payload.title,
      kind,
      ...(payload.due?.date ? { dueDate: payload.due.date } : {}),
      ...(payload.due?.time ? { dueTime: payload.due.time } : {}),
      ...(payload.due?.start ? { start: payload.due.start } : {}),
      ...(payload.due?.end ? { end: payload.due.end } : {}),
      sentAt: target.existingTaskLink?.sentAt || nowIso,
      updatedAt: nowIso,
    };

    // Commit marker + metadata locally BEFORE opening JivanOS so returning always finds the block
    onCommitTaskLink({
      blockId: target.blockId,
      linkId: target.linkId,
      taskLink: nextTaskLink,
    });

    await openExternalHandoffUrl(buildPreview.handoff.url);
    onClose();
  };

  const handleOpenInJivanos = async () => {
    if (!validatedOrigin.ok || !existing) return;
    const res = buildOpenInJivanosUrl(validatedOrigin.origin, existing.idempotencyKey);
    if (!res.ok) {
      setSubmitError(res.message);
      return;
    }
    await openExternalHandoffUrl(res.url);
    onClose();
  };

  const handleConfirmRemove = () => {
    onRemoveTaskLink({ blockId: target.blockId, linkId: target.linkId });
    onToast?.('Link removed from this note');
    onClose();
  };

  return (
    <SwipeableSheet
      open={open}
      onClose={onClose}
      ariaLabel={existing ? 'Update JivanOS Link' : 'Send to JivanOS'}
      zIndexClass="z-[70]"
      sheetClassName="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-900 dark:text-slate-100 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight truncate">
            {existing ? 'Update in JivanOS' : 'Send to JivanOS'}
          </h2>
          {existing && (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Sent {formatDate(existing.sentAt)}
              {existing.dueDate ? ` · Due ${formatDate(existing.dueDate)}` : ''}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="min-h-[44px] min-w-[44px] rounded-xl inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
        {/* Inline JivanOS origin configuration when missing or invalid */}
        {!validatedOrigin.ok && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 p-3 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <Settings className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Set your JivanOS address first</p>
                <p className="opacity-85 mt-0.5">
                  Enter your JivanOS URL (<code className="text-[11px]">https://...</code> or{' '}
                  <code className="text-[11px]">http://localhost:5174</code>). Saved in Settings.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={originDraft}
                onChange={(e) => {
                  setOriginDraft(e.target.value);
                  setOriginError(null);
                }}
                placeholder="https://jivanos.app"
                aria-label="JivanOS address"
                className="flex-1 min-h-[44px] px-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-zinc-900 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="button"
                onClick={handleSaveOriginInline}
                className="min-h-[44px] px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium hover:opacity-90 transition-opacity shrink-0"
              >
                Save address
              </button>
            </div>
            {originError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{originError}</p>
            )}
          </div>
        )}

        {/* Existing-link quick actions */}
        {existing && validatedOrigin.ok && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleOpenInJivanos}
              className="min-h-[44px] flex-1 px-3 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/35 text-sky-700 dark:text-sky-300 text-sm font-medium inline-flex items-center justify-center gap-2 hover:bg-sky-100 dark:hover:bg-sky-900/45 transition-colors"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>Open in JivanOS</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmRemove((v) => !v)}
              className="min-h-[44px] px-3 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/25 text-rose-600 dark:text-rose-400 text-sm font-medium inline-flex items-center justify-center gap-1.5 hover:bg-rose-100/80 dark:hover:bg-rose-950/45 transition-colors"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>Remove link</span>
            </button>
          </div>
        )}

        {/* Explicit local-only unlink warning */}
        {confirmRemove && (
          <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/35 p-3 space-y-2.5">
            <p className="text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
              Removing the link only clears the chip and hidden marker from this note. It will{' '}
              <strong>not</strong> delete the task or event in JivanOS.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setConfirmRemove(false)}
                className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-zinc-700 text-xs font-medium"
              >
                Keep link
              </button>
              <button
                type="button"
                onClick={handleConfirmRemove}
                className="min-h-[44px] px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors"
              >
                Remove local link
              </button>
            </div>
          </div>
        )}

        {/* Task vs Event Switch */}
        <div
          role="radiogroup"
          aria-label="Item type"
          className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-zinc-800"
        >
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'task'}
            onClick={() => setMode('task')}
            className={`min-h-[44px] rounded-lg text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors ${
              mode === 'task'
                ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-zinc-400'
            }`}
          >
            <CheckSquare className="w-4 h-4" />
            <span>Task</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'event'}
            onClick={() => setMode('event')}
            className={`min-h-[44px] rounded-lg text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors ${
              mode === 'event'
                ? 'bg-white dark:bg-zinc-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-zinc-400'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Event</span>
          </button>
        </div>

        {/* Title */}
        <div>
          <label
            htmlFor="jivanos-send-title"
            className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1"
          >
            Title <span className="text-rose-500">*</span>
          </label>
          <input
            id="jivanos-send-title"
            type="text"
            maxLength={JIVANOS_MAX_TITLE_LENGTH}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task or event title"
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        {/* Date & Time / Event Range */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1">
              Date (DD-MM-YYYY)
            </label>
            <DateInputDDMMYYYY
              value={dueDate}
              onChange={setDueDate}
              ariaLabel="Due date"
              testId="jivanos-due-date"
              className="w-full"
            />
          </div>

          {mode === 'task' ? (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="jivanos-due-time"
                  className="text-xs font-medium text-slate-600 dark:text-zinc-400"
                >
                  Time (optional)
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAllDay}
                    onChange={(e) => setIsAllDay(e.target.checked)}
                    className="rounded border-slate-300 dark:border-zinc-600"
                  />
                  <span>All day</span>
                </label>
              </div>
              <input
                id="jivanos-due-time"
                type="time"
                disabled={isAllDay}
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="jivanos-start-time"
                  className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1"
                >
                  Start
                </label>
                <input
                  id="jivanos-start-time"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label
                  htmlFor="jivanos-end-time"
                  className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1"
                >
                  End
                </label>
                <input
                  id="jivanos-end-time"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* Task Quadrant OR Event Priority */}
        {mode === 'task' ? (
          <div>
            <label
              htmlFor="jivanos-quadrant"
              className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1"
            >
              Eisenhower Quadrant
            </label>
            <select
              id="jivanos-quadrant"
              value={quadrant}
              onChange={(e) => setQuadrant(e.target.value as JivanosQuadrant)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {QUADRANT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div>
            <label
              htmlFor="jivanos-priority"
              className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1"
            >
              Event Priority
            </label>
            <select
              id="jivanos-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as JivanosPriority)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {PRIORITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Reminder */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="jivanos-reminder-type"
              className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1"
            >
              Reminder
            </label>
            <select
              id="jivanos-reminder-type"
              value={reminderType}
              onChange={(e) => setReminderType(e.target.value as JivanosReminderType)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="none">None</option>
              <option value="notification">Notification</option>
              <option value="alarm">Alarm</option>
            </select>
          </div>
          {reminderType !== 'none' && (
            <div>
              <label
                htmlFor="jivanos-reminder-timing"
                className="block text-xs font-medium text-slate-600 dark:text-zinc-400 mb-1"
              >
                Timing
              </label>
              <select
                id="jivanos-reminder-timing"
                value={reminderTiming}
                onChange={(e) => setReminderTiming(e.target.value as JivanosReminderTiming)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {REMINDER_TIMING_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Notes */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="jivanos-send-notes"
              className="text-xs font-medium text-slate-600 dark:text-zinc-400"
            >
              Notes (optional)
            </label>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {notes.length}/{JIVANOS_MAX_NOTES_LENGTH}
            </span>
          </div>
          <textarea
            id="jivanos-send-notes"
            rows={2}
            maxLength={JIVANOS_MAX_NOTES_LENGTH}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Extra plain-text context for JivanOS..."
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        {/* Checklist preview from indented sub-todos */}
        {checklist.length > 0 && (
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <ListChecks className="w-3.5 h-3.5" />
                <span>Sub-checklist ({checklist.length}/{JIVANOS_MAX_CHECKLIST_ITEMS})</span>
              </span>
              <button
                type="button"
                onClick={() => setChecklist([])}
                className="text-xs text-slate-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 min-h-[32px] px-2"
              >
                Clear all
              </button>
            </div>
            <ul className="space-y-1.5 max-h-36 overflow-y-auto">
              {checklist.map((item, idx) => (
                <li key={`${idx}-${item.slice(0, 12)}`} className="flex items-center gap-2 text-xs">
                  <input
                    type="text"
                    maxLength={JIVANOS_MAX_CHECKLIST_ITEM_LENGTH}
                    value={item}
                    onChange={(e) => {
                      const next = [...checklist];
                      next[idx] = e.target.value;
                      setChecklist(next);
                    }}
                    className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                  />
                  <button
                    type="button"
                    aria-label={`Remove checklist item ${idx + 1}`}
                    onClick={() => setChecklist((cur) => cur.filter((_, i) => i !== idx))}
                    className="min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/35"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Query 4096-character limit warning + trim buttons */}
        {queryExceeds && (
          <div
            data-testid="jivanos-url-too-long"
            className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2"
          >
            <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                Handoff URL is <strong>{charsOver}</strong> characters over the{' '}
                {JIVANOS_MAX_QUERY_LENGTH}-character limit. Trim content before sending:
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {notes.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setNotes('')}
                  className="min-h-[44px] px-3 rounded-lg bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-700 text-xs font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40"
                >
                  Remove notes
                </button>
              )}
              {checklist.length > 0 && (
                <button
                  type="button"
                  onClick={handleTrimChecklistToFit}
                  className="min-h-[44px] px-3 rounded-lg bg-white dark:bg-zinc-900 border border-amber-300 dark:border-amber-700 text-xs font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40"
                >
                  Trim checklist
                </button>
              )}
            </div>
          </div>
        )}

        {submitError && (
          <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{submitError}</p>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 flex items-center justify-end gap-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-zinc-700 text-sm font-medium hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleSend}
          disabled={!validatedOrigin.ok || !buildPreview?.ok || queryExceeds}
          className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-45 disabled:pointer-events-none text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
        >
          <Send className="w-4 h-4 shrink-0" />
          <span>{existing ? 'Resend / update' : 'Send to JivanOS'}</span>
        </button>
      </div>
    </SwipeableSheet>
  );
};
