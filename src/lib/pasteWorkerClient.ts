import {
  parseClipboardPayloadAsync,
  type ClipboardPastePayload,
  type PasteParseResult,
} from './pastePipeline';
import type { PasteWorkerOutboundMessage } from './pasteWorker';

export interface WorkerPasteOptions {
  signal: { cancelled: boolean };
  onProgress?: (fraction: number) => void;
}

interface PendingJob {
  resolve: (res: PasteParseResult | null) => void;
  signal: { cancelled: boolean };
  onProgress?: (fraction: number) => void;
}

let sharedWorker: Worker | null = null;
let workerFailed = false;
let nextJobId = 1;
const pendingJobs = new Map<number, PendingJob>();

function ensureWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (sharedWorker) return sharedWorker;
  try {
    const worker = new Worker(new URL('./pasteWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (ev: MessageEvent<PasteWorkerOutboundMessage>) => {
      const msg = ev.data;
      if (!msg) return;
      const job = pendingJobs.get(msg.id);
      if (!job) return;
      if (msg.type === 'progress') {
        if (!job.signal.cancelled) {
          job.onProgress?.(msg.fraction);
        }
        return;
      }
      pendingJobs.delete(msg.id);
      if (job.signal.cancelled || msg.type === 'cancelled') {
        job.resolve(null);
        return;
      }
      if (msg.type === 'done') {
        job.resolve(msg.result);
        return;
      }
      // Worker parse error fallback on main thread async parser
      void parseClipboardPayloadAsync(
        {},
        { signal: job.signal, onProgress: job.onProgress }
      ).then(() => job.resolve(null));
    };
    worker.onerror = () => {
      workerFailed = true;
      if (sharedWorker === worker) {
        sharedWorker = null;
      }
      worker.terminate();
      const jobs = Array.from(pendingJobs.values());
      pendingJobs.clear();
      for (const job of jobs) {
        job.resolve(null);
      }
    };
    sharedWorker = worker;
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

export function cancelWorkerPaste(): void {
  if (!sharedWorker) return;
  for (const [id, job] of pendingJobs.entries()) {
    job.signal.cancelled = true;
    try {
      sharedWorker.postMessage({ type: 'cancel', id });
    } catch {
      // Ignore postMessage failure during cancellation
    }
    pendingJobs.delete(id);
    job.resolve(null);
  }
}

/**
 * Stages a clipboard paste payload in memory off the UI thread when Web Workers are
 * available, falling back to idle-sliced async parsing in test/SSR environments.
 * Never mutates the DOM during staging; resolves to null if cancelled via `signal`.
 */
export async function stageClipboardPasteInWorker(
  payload: ClipboardPastePayload,
  opts: WorkerPasteOptions
): Promise<PasteParseResult | null> {
  if (opts.signal.cancelled) return null;

  const worker = ensureWorker();
  if (worker) {
    const id = nextJobId++;
    const workerRes = await new Promise<PasteParseResult | null>((resolve) => {
      pendingJobs.set(id, {
        resolve,
        signal: opts.signal,
        onProgress: opts.onProgress,
      });
      try {
        worker.postMessage({ type: 'parse', id, payload });
      } catch {
        pendingJobs.delete(id);
        workerFailed = true;
        resolve(null);
      }
    });
    if (opts.signal.cancelled) return null;
    if (workerRes) return workerRes;
  }

  // Fallback for jsdom / restricted Worker environments
  const res = await parseClipboardPayloadAsync(payload, opts);
  if (opts.signal.cancelled) return null;
  return res;
}
