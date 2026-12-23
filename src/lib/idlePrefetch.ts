/**
 * Idle prefetch scheduler (PART 2B).
 * Preloads lazy route chunks and the next likely note body during browser idle
 * slices, automatically skipping work when the tab is hidden or cancelled.
 */

type IdleHandle = number;

interface IdleWindow {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => IdleHandle;
  cancelIdleCallback?: (handle: IdleHandle) => void;
}

export interface PrefetchTask {
  id: string;
  run: () => void | Promise<unknown>;
}

const completedTaskIds = new Set<string>();
const MAX_COMPLETED_IDS = 100;

function markCompleted(id: string): void {
  if (completedTaskIds.size >= MAX_COMPLETED_IDS) {
    const oldest = completedTaskIds.values().next().value;
    if (oldest !== undefined) completedTaskIds.delete(oldest);
  }
  completedTaskIds.add(id);
}

/**
 * Schedules tasks one at a time on idle frames. Returns a cancel function.
 */
export function scheduleIdlePrefetch(
  tasks: readonly PrefetchTask[],
  opts?: { initialDelayMs?: number; timeoutMs?: number }
): () => void {
  if (typeof window === 'undefined' || tasks.length === 0) {
    return () => {};
  }

  let cancelled = false;
  let idx = 0;
  let delayTimer: ReturnType<typeof setTimeout> | null = null;
  let idleHandle: IdleHandle | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const iw = window as unknown as IdleWindow;

  const clearHandles = () => {
    if (delayTimer !== null) {
      clearTimeout(delayTimer);
      delayTimer = null;
    }
    if (idleHandle !== null && typeof iw.cancelIdleCallback === 'function') {
      iw.cancelIdleCallback(idleHandle);
      idleHandle = null;
    }
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  };

  const runNext = () => {
    if (cancelled) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }
    while (idx < tasks.length && completedTaskIds.has(tasks[idx].id)) {
      idx += 1;
    }
    if (idx >= tasks.length) return;
    const task = tasks[idx++];
    markCompleted(task.id);
    try {
      const maybePromise = task.run();
      if (maybePromise && typeof (maybePromise as Promise<unknown>).catch === 'function') {
        void (maybePromise as Promise<unknown>).catch(() => {
          // Non-fatal speculative prefetch failure
        });
      }
    } catch {
      // Non-fatal speculative prefetch failure
    }
    if (idx < tasks.length && !cancelled) {
      queueNext();
    }
  };

  const queueNext = () => {
    if (cancelled) return;
    if (typeof iw.requestIdleCallback === 'function') {
      idleHandle = iw.requestIdleCallback(
        () => {
          idleHandle = null;
          runNext();
        },
        { timeout: opts?.timeoutMs ?? 2000 }
      );
    } else {
      fallbackTimer = setTimeout(() => {
        fallbackTimer = null;
        runNext();
      }, 120);
    }
  };

  const startMs = opts?.initialDelayMs ?? 1500;
  delayTimer = setTimeout(() => {
    delayTimer = null;
    queueNext();
  }, startMs);

  return () => {
    cancelled = true;
    clearHandles();
  };
}

export function resetIdlePrefetchCacheForTests(): void {
  completedTaskIds.clear();
}
