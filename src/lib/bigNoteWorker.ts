/**
 * Big-note mode analysis & preview Worker (PART 2B).
 * Above BIG_NOTE_THRESHOLD_BYTES (64 KB), word counts, line counts, reading time,
 * preview snippet extraction, and serialization run inside a Web Worker so the
 * editor typing path never blocks on whole-note passes.
 * Falls back synchronously when `Worker` is unavailable (e.g. jsdom).
 */

export const BIG_NOTE_THRESHOLD_BYTES = 64 * 1024; // 64 KB
import { stripLinkMarkers } from './linkMarker';

export interface BigNoteAnalysis {
  byteLength: number;
  isBigNote: boolean;
  charCount: number;
  lineCount: number;
  wordCount: number;
  readingMinutes: number;
  preview: string;
}

export function estimateUtf8Bytes(text: string): number {
  if (!text) return 0;
  // Fast ASCII-friendly approximation avoids allocating TextEncoder buffers on every keystroke
  if (typeof TextEncoder !== 'undefined' && text.length < 4096) {
    return new TextEncoder().encode(text).byteLength;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

export function isBigNoteContent(text: string): boolean {
  if (!text) return false;
  // Fast lower-bound short circuit: UTF-8 length >= JS length for ASCII
  if (text.length >= BIG_NOTE_THRESHOLD_BYTES) return true;
  if (text.length < Math.floor(BIG_NOTE_THRESHOLD_BYTES / 4)) return false;
  return estimateUtf8Bytes(text) >= BIG_NOTE_THRESHOLD_BYTES;
}

export function analyzeNoteTextSync(text: string): BigNoteAnalysis {
  const cleanText = stripLinkMarkers(text);
  const byteLength = estimateUtf8Bytes(cleanText);
  const charCount = cleanText.length;
  let lineCount = charCount > 0 ? 1 : 0;
  let wordCount = 0;
  let inWord = false;

  for (let i = 0; i < charCount; i++) {
    const ch = cleanText.charCodeAt(i);
    if (ch === 10) lineCount += 1;
    const isSpace = ch === 32 || ch === 9 || ch === 10 || ch === 13;
    if (isSpace) {
      inWord = false;
    } else if (!inWord) {
      inWord = true;
      wordCount += 1;
    }
  }

  const readingMinutes = wordCount > 0 ? Math.max(1, Math.ceil(wordCount / 220)) : 0;
  const preview = cleanText
    .slice(0, 320)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);

  return {
    byteLength,
    isBigNote: byteLength >= BIG_NOTE_THRESHOLD_BYTES,
    charCount,
    lineCount,
    wordCount,
    readingMinutes,
    preview,
  };
}

const BIG_NOTE_WORKER_SOURCE = `
self.onmessage = function(ev) {
  var msg = ev.data || {};
  var id = msg.id;
  var rawText = typeof msg.text === 'string' ? msg.text : '';
  var text = rawText.indexOf('<!--jl:') !== -1 ? rawText.replace(/[ \\t]*<!--jl:lk_[a-z0-9]{10}-->/g, '') : rawText;
  if (msg.type === 'analyze') {
    var charCount = text.length;
    var byteLength = 0;
    var lineCount = charCount > 0 ? 1 : 0;
    var wordCount = 0;
    var inWord = false;
    for (var i = 0; i < charCount; i++) {
      var ch = text.charCodeAt(i);
      if (ch < 0x80) byteLength += 1;
      else if (ch < 0x800) byteLength += 2;
      else if (ch >= 0xd800 && ch <= 0xdbff) { byteLength += 4; i += 1; }
      else byteLength += 3;
      if (ch === 10) lineCount += 1;
      var isSpace = ch === 32 || ch === 9 || ch === 10 || ch === 13;
      if (isSpace) {
        inWord = false;
      } else if (!inWord) {
        inWord = true;
        wordCount += 1;
      }
    }
    var readingMinutes = wordCount > 0 ? Math.max(1, Math.ceil(wordCount / 220)) : 0;
    var preview = text.slice(0, 320).replace(/\\s+/g, ' ').trim().slice(0, 140);
    self.postMessage({
      id: id,
      ok: true,
      result: {
        byteLength: byteLength,
        isBigNote: byteLength >= ${BIG_NOTE_THRESHOLD_BYTES},
        charCount: charCount,
        lineCount: lineCount,
        wordCount: wordCount,
        readingMinutes: readingMinutes,
        preview: preview
      }
    });
  } else if (msg.type === 'serialize') {
    var payload = JSON.stringify(msg.value);
    self.postMessage({ id: id, ok: true, result: payload });
  }
};
`;

let sharedWorker: Worker | null = null;
let sharedWorkerUrl: string | null = null;
let nextReqId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();

function getBigNoteWorker(): Worker | null {
  if (sharedWorker) return sharedWorker;
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }
  try {
    const blob = new Blob([BIG_NOTE_WORKER_SOURCE], { type: 'application/javascript' });
    sharedWorkerUrl = URL.createObjectURL(blob);
    sharedWorker = new Worker(sharedWorkerUrl);
    sharedWorker.onmessage = (ev: MessageEvent<{ id: number; ok: boolean; result: unknown }>) => {
      const data = ev.data;
      const entry = pending.get(data.id);
      if (!entry) return;
      pending.delete(data.id);
      entry.resolve(data.result);
    };
    sharedWorker.onerror = () => {
      disposeBigNoteWorker();
    };
    return sharedWorker;
  } catch {
    return null;
  }
}

export function disposeBigNoteWorker(): void {
  if (sharedWorker) {
    try {
      sharedWorker.terminate();
    } catch {
      // Ignore terminate errors
    }
    sharedWorker = null;
  }
  if (sharedWorkerUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(sharedWorkerUrl);
    } catch {
      // Ignore revoke errors
    }
    sharedWorkerUrl = null;
  }
  for (const [, p] of pending) {
    p.reject(new Error('Big-note worker disposed'));
  }
  pending.clear();
}

export async function analyzeNoteTextAsync(text: string): Promise<BigNoteAnalysis> {
  if (!isBigNoteContent(text)) {
    return analyzeNoteTextSync(text);
  }
  const worker = getBigNoteWorker();
  if (!worker) {
    return analyzeNoteTextSync(text);
  }
  const id = nextReqId++;
  return new Promise<BigNoteAnalysis>((resolve) => {
    pending.set(id, {
      resolve: (val) => resolve(val as BigNoteAnalysis),
      reject: () => resolve(analyzeNoteTextSync(text)),
    });
    worker.postMessage({ id, type: 'analyze', text });
  });
}

export async function serializeBigPayloadAsync(value: unknown): Promise<string> {
  const worker = getBigNoteWorker();
  if (!worker) {
    return JSON.stringify(value);
  }
  const id = nextReqId++;
  return new Promise<string>((resolve) => {
    pending.set(id, {
      resolve: (val) => resolve(val as string),
      reject: () => resolve(JSON.stringify(value)),
    });
    worker.postMessage({ id, type: 'serialize', value });
  });
}
