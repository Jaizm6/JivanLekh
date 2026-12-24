import {
  parseClipboardPayloadAsync,
  type ClipboardPastePayload,
  type PasteParseResult,
} from './pastePipeline';

interface WorkerParseRequest {
  type: 'parse';
  id: number;
  payload: ClipboardPastePayload;
}

interface WorkerCancelRequest {
  type: 'cancel';
  id: number;
}

type WorkerInboundMessage = WorkerParseRequest | WorkerCancelRequest;

export type PasteWorkerOutboundMessage =
  | { type: 'progress'; id: number; fraction: number }
  | { type: 'done'; id: number; result: PasteParseResult }
  | { type: 'cancelled'; id: number }
  | { type: 'error'; id: number; message: string };

const activeSignals = new Map<number, { cancelled: boolean }>();

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<WorkerInboundMessage>) => void) | null;
  postMessage: (msg: PasteWorkerOutboundMessage) => void;
};

ctx.onmessage = (ev: MessageEvent<WorkerInboundMessage>) => {
  const data = ev.data;
  if (!data) return;

  if (data.type === 'cancel') {
    const sig = activeSignals.get(data.id);
    if (sig) {
      sig.cancelled = true;
      activeSignals.delete(data.id);
    }
    return;
  }

  if (data.type === 'parse') {
    const signal = { cancelled: false };
    activeSignals.set(data.id, signal);
    let lastSentPct = -1;

    void parseClipboardPayloadAsync(data.payload, {
      signal,
      onProgress: (fraction) => {
        if (signal.cancelled) return;
        const pct = Math.round(fraction * 100);
        if (pct !== lastSentPct) {
          lastSentPct = pct;
          ctx.postMessage({ type: 'progress', id: data.id, fraction });
        }
      },
    })
      .then((result) => {
        activeSignals.delete(data.id);
        if (signal.cancelled) {
          ctx.postMessage({ type: 'cancelled', id: data.id });
          return;
        }
        ctx.postMessage({ type: 'done', id: data.id, result });
      })
      .catch((err) => {
        activeSignals.delete(data.id);
        ctx.postMessage({
          type: 'error',
          id: data.id,
          message: err instanceof Error ? err.message : 'Paste worker parse failed',
        });
      });
  }
};
