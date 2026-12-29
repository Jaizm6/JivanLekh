/**
 * Shared paste-interception helpers for Android keyboards, clipboard strips,
 * long-press Paste, drag-and-drop, and voice input that arrive as
 * `beforeinput` / `input` events instead of `paste`.
 *
 * Pure and dependency-free so every editor surface (Notes, Journal, Quick Log)
 * can import it on the hot path with zero bundle bloat.
 */

export const PASTE_INTERCEPT_MIN_BYTES = 2048;
export const PASTE_INTERCEPT_MIN_LINES = 20;

export const PASTE_OR_DROP_INPUT_TYPES: ReadonlySet<string> = new Set([
  'insertFromPaste',
  'insertFromPasteAsQuotation',
  'insertFromDrop',
]);

export const CANDIDATE_TEXT_INPUT_TYPES: ReadonlySet<string> = new Set([
  'insertFromPaste',
  'insertFromPasteAsQuotation',
  'insertFromDrop',
  'insertReplacementText',
  'insertText',
  'insertCompositionText',
]);

export interface PasteInterceptPayload {
  plain: string;
  html: string;
}

export interface BeforeInputDecision {
  intercept: boolean;
  source: string;
  sizeBytes: number;
  lineCount: number;
  reason: 'paste-or-drop' | 'size' | 'lines' | 'composing' | 'normal';
}

export interface InputJumpResult {
  detected: boolean;
  insertedText: string;
  startOffset: number;
  endOffset: number;
  source: string;
  sizeBytes: number;
  lineCount: number;
}

export function isPasteOrDropInputType(inputType: string | undefined | null): boolean {
  return Boolean(inputType && PASTE_OR_DROP_INPUT_TYPES.has(inputType));
}

export function isCandidateTextInputType(inputType: string | undefined | null): boolean {
  return Boolean(inputType && CANDIDATE_TEXT_INPUT_TYPES.has(inputType));
}

/** Fast UTF-8 byte length without allocating a TextEncoder on short typing. */
export function estimateUtf8Bytes(text: string): number {
  const len = text.length;
  if (len === 0) return 0;
  let bytes = 0;
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      // Surrogate pair (4 UTF-8 bytes)
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/** Fast single-pass line counter handling LF, CRLF, and CR. */
export function countTextLines(text: string): number {
  const len = text.length;
  if (len === 0) return 0;
  let lines = 1;
  for (let i = 0; i < len; i++) {
    const ch = text.charCodeAt(i);
    if (ch === 10) {
      lines += 1;
    } else if (ch === 13) {
      lines += 1;
      if (i + 1 < len && text.charCodeAt(i + 1) === 10) {
        i += 1;
      }
    }
  }
  return lines;
}

export function extractBeforeInputPayload(nativeEvent: {
  data?: string | null;
  dataTransfer?: { getData?: (type: string) => string } | null;
}): PasteInterceptPayload {
  let html = '';
  let plain = '';
  const dt = nativeEvent.dataTransfer;
  if (dt && typeof dt.getData === 'function') {
    try {
      html = dt.getData('text/html') || '';
    } catch {
      html = '';
    }
    try {
      plain = dt.getData('text/plain') || '';
    } catch {
      plain = '';
    }
  }
  if (!plain && typeof nativeEvent.data === 'string' && nativeEvent.data.length > 0) {
    plain = nativeEvent.data;
  }
  return { plain, html };
}

export function shouldInterceptBeforeInput(params: {
  inputType: string | undefined | null;
  plain: string;
  html?: string;
  isComposing: boolean;
}): BeforeInputDecision {
  const inputType = params.inputType || '';
  const plain = params.plain || '';
  const html = params.html || '';
  const source = inputType ? `beforeinput:${inputType}` : 'beforeinput:unknown';
  const sizeBytes = estimateUtf8Bytes(plain) + estimateUtf8Bytes(html);
  const lineCount = countTextLines(plain || html);

  if (!isCandidateTextInputType(inputType)) {
    return { intercept: false, source, sizeBytes, lineCount, reason: 'normal' };
  }

  if (isPasteOrDropInputType(inputType)) {
    return {
      intercept: sizeBytes > 0,
      source,
      sizeBytes,
      lineCount,
      reason: 'paste-or-drop',
    };
  }

  // Never cancel an active IME composition for non-paste/drop input types.
  if (params.isComposing) {
    return { intercept: false, source, sizeBytes, lineCount, reason: 'composing' };
  }

  if (sizeBytes > PASTE_INTERCEPT_MIN_BYTES) {
    return { intercept: true, source, sizeBytes, lineCount, reason: 'size' };
  }

  if (lineCount > PASTE_INTERCEPT_MIN_LINES) {
    return { intercept: true, source, sizeBytes, lineCount, reason: 'lines' };
  }

  return { intercept: false, source, sizeBytes, lineCount, reason: 'normal' };
}

export function formatInputFallbackSource(inputType: string | undefined | null): string {
  if (inputType && isCandidateTextInputType(inputType)) {
    return `input:${inputType}`;
  }
  return 'input:fallback';
}

/**
 * Detects an uncancelable browser-inserted paste/drop jump on `input` (or
 * after composition ends) using common prefix/suffix scanning so the exact
 * inserted substring is recovered regardless of caret position.
 */
export function detectInputJump(params: {
  prevText: string;
  nextText: string;
  inputType?: string | null;
  isComposing?: boolean;
}): InputJumpResult {
  const prevText = params.prevText || '';
  const nextText = params.nextText || '';
  const source = formatInputFallbackSource(params.inputType);
  const emptyResult: InputJumpResult = {
    detected: false,
    insertedText: '',
    startOffset: 0,
    endOffset: 0,
    source,
    sizeBytes: 0,
    lineCount: 0,
  };

  if (params.isComposing) return emptyResult;

  const isPasteType = isPasteOrDropInputType(params.inputType);
  const lenDiff = nextText.length - prevText.length;

  // Fast skip for normal single-character or small edits.
  if (
    !isPasteType &&
    lenDiff <= 64 &&
    nextText.length <= PASTE_INTERCEPT_MIN_BYTES / 3 &&
    countTextLines(nextText) - countTextLines(prevText) <= PASTE_INTERCEPT_MIN_LINES
  ) {
    return emptyResult;
  }

  if (nextText === prevText) return emptyResult;

  // Find longest common prefix.
  const minLen = Math.min(prevText.length, nextText.length);
  let start = 0;
  while (start < minLen && prevText.charCodeAt(start) === nextText.charCodeAt(start)) {
    start += 1;
  }

  // Find longest common suffix without overlapping the prefix.
  let prevEnd = prevText.length;
  let nextEnd = nextText.length;
  while (
    prevEnd > start &&
    nextEnd > start &&
    prevText.charCodeAt(prevEnd - 1) === nextText.charCodeAt(nextEnd - 1)
  ) {
    prevEnd -= 1;
    nextEnd -= 1;
  }

  const insertedText = nextText.slice(start, nextEnd);
  if (!insertedText) return emptyResult;

  const sizeBytes = estimateUtf8Bytes(insertedText);
  const lineCount = countTextLines(insertedText);

  if (
    isPasteType ||
    sizeBytes > PASTE_INTERCEPT_MIN_BYTES ||
    lineCount > PASTE_INTERCEPT_MIN_LINES
  ) {
    return {
      detected: true,
      insertedText,
      startOffset: start,
      endOffset: nextEnd,
      source,
      sizeBytes,
      lineCount,
    };
  }

  return emptyResult;
}
