// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockEditor } from '../../components/BlockEditor';
import { QuickLogSheet } from '../../components/QuickLogSheet';
import {
  PASTE_INTERCEPT_MIN_BYTES,
  PASTE_INTERCEPT_MIN_LINES,
  countTextLines,
  detectInputJump,
  estimateUtf8Bytes,
  shouldInterceptBeforeInput,
} from '../pasteIntercept';
import {
  beginPerfContext,
  clearIssueEvents,
  clearPerfContext,
  getActivePerfContext,
  getIssueEvents,
} from '../appLog';
import { buildIssueReport } from '../issueReport';

function buildStructured100KbPayload(): string {
  const lines: string[] = ['# Project Checklist'];
  let total = lines[0].length + 1;
  let i = 1;
  while (total < 100 * 1024) {
    const line =
      i % 4 === 0
        ? `- [ ] Task ${i}: verify switch port ${i} config and update documentation notes`
        : i % 4 === 1
          ? `- Bullet item ${i}: check VLAN trunk routing table and gateway metrics`
          : `Paragraph line ${i}: detailed operational observation recorded from Android device.`;
    lines.push(line);
    total += line.length + 1;
    i += 1;
  }
  return lines.join('\n');
}

function makeBeforeInputEvent(opts: {
  inputType: string;
  data?: string;
  plain?: string;
  html?: string;
  cancelable?: boolean;
  isComposing?: boolean;
}): Event {
  const ev = new Event('beforeinput', {
    bubbles: true,
    cancelable: opts.cancelable ?? true,
  }) as Event & {
    inputType: string;
    data: string | null;
    isComposing: boolean;
    dataTransfer: { getData: (t: string) => string } | null;
  };
  ev.inputType = opts.inputType;
  ev.data = opts.data ?? null;
  ev.isComposing = opts.isComposing ?? false;
  if (opts.plain !== undefined || opts.html !== undefined) {
    ev.dataTransfer = {
      getData: (t: string) => {
        if (t === 'text/plain') return opts.plain ?? '';
        if (t === 'text/html') return opts.html ?? '';
        return '';
      },
    };
  } else {
    ev.dataTransfer = null;
  }
  return ev;
}

describe('STEP 0 — pasteIntercept pure helpers', () => {
  it('intercepts paste/drop input types regardless of length', () => {
    for (const inputType of [
      'insertFromPaste',
      'insertFromPasteAsQuotation',
      'insertFromDrop',
    ]) {
      const dec = shouldInterceptBeforeInput({
        inputType,
        plain: 'hi',
        isComposing: false,
      });
      expect(dec.intercept).toBe(true);
      expect(dec.source).toBe(`beforeinput:${inputType}`);
      expect(dec.reason).toBe('paste-or-drop');
    }
  });

  it('intercepts insertText / insertReplacementText / insertCompositionText above 2 KB or 20 lines only when not composing', () => {
    const smallText = 'Normal typing line';
    const over2Kb = 'a'.repeat(PASTE_INTERCEPT_MIN_BYTES + 10);
    const over20Lines = Array.from({ length: PASTE_INTERCEPT_MIN_LINES + 2 }, (_, i) => `L${i}`).join('\n');

    for (const inputType of ['insertReplacementText', 'insertText', 'insertCompositionText']) {
      expect(
        shouldInterceptBeforeInput({ inputType, plain: smallText, isComposing: false }).intercept
      ).toBe(false);
      expect(
        shouldInterceptBeforeInput({ inputType, plain: over2Kb, isComposing: false }).intercept
      ).toBe(true);
      expect(
        shouldInterceptBeforeInput({ inputType, plain: over20Lines, isComposing: false }).intercept
      ).toBe(true);
      // Active IME composition must never be cancelled
      expect(
        shouldInterceptBeforeInput({ inputType, plain: over2Kb, isComposing: true }).intercept
      ).toBe(false);
      expect(
        shouldInterceptBeforeInput({ inputType, plain: over20Lines, isComposing: true }).intercept
      ).toBe(false);
    }
  });

  it('counts UTF-8 bytes and lines accurately including Devanagari text', () => {
    const hindi = 'नमस्ते '.repeat(120); // ~2.2 KB UTF-8 while < 900 chars
    expect(hindi.length).toBeLessThan(PASTE_INTERCEPT_MIN_BYTES);
    expect(estimateUtf8Bytes(hindi)).toBeGreaterThan(PASTE_INTERCEPT_MIN_BYTES);
    expect(
      shouldInterceptBeforeInput({ inputType: 'insertText', plain: hindi, isComposing: false })
        .intercept
    ).toBe(true);
    expect(countTextLines('a\r\nb\nc\rd')).toBe(4);
    expect(countTextLines('')).toBe(0);
  });

  it('detects uncancelable input jumps anywhere in existing text', () => {
    const big = Array.from({ length: 25 }, (_, i) => `Line ${i}`).join('\n');
    const jump = detectInputJump({
      prevText: 'Before  After',
      nextText: `Before ${big} After`,
      inputType: 'insertText',
      isComposing: false,
    });
    expect(jump.detected).toBe(true);
    expect(jump.insertedText).toBe(big);
    expect(jump.source).toBe('input:insertText');
    expect(jump.lineCount).toBe(25);

    const normalChar = detectInputJump({
      prevText: 'Hello',
      nextText: 'Hello!',
      inputType: 'insertText',
      isComposing: false,
    });
    expect(normalChar.detected).toBe(false);

    const composing = detectInputJump({
      prevText: 'Hello ',
      nextText: `Hello ${big}`,
      inputType: 'insertCompositionText',
      isComposing: true,
    });
    expect(composing.detected).toBe(false);
  });
});

describe('STEP 0 — BlockEditor intercepts non-paste insertions', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    clearIssueEvents();
    clearPerfContext();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    clearPerfContext();
    vi.useRealTimers();
  });

  async function flushAllTimers() {
    for (let i = 0; i < 40; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
    }
  }

  async function mountEditor(initialMarkdown = '') {
    const emitted: string[] = [];
    await act(async () => {
      root.render(
        <BlockEditor
          noteId="step0-test-note"
          markdown={initialMarkdown}
          onChangeMarkdown={(md) => emitted.push(md)}
        />
      );
    });
    const editable = container.querySelector('[data-rich-block="true"]') as HTMLDivElement;
    expect(editable).not.toBeNull();
    // Click to enter edit mode on first block
    await act(async () => {
      editable.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      editable.focus();
    });
    return { editable, emitted };
  }

  it('produces the exact same output, 1 undo step, source log, and action=paste for all 6 beforeinput types with 100 KB', async () => {
    const payload = buildStructured100KbPayload();
    expect(estimateUtf8Bytes(payload)).toBeGreaterThanOrEqual(100 * 1024);

    // Baseline via standard paste event
    const baseline = await mountEditor('');
    await act(async () => {
      const pasteEv = new Event('paste', { bubbles: true, cancelable: true }) as Event & {
        clipboardData: { getData: (t: string) => string };
      };
      pasteEv.clipboardData = {
        getData: (t: string) => (t === 'text/plain' ? payload : ''),
      };
      baseline.editable.dispatchEvent(pasteEv);
    });
    await flushAllTimers();
    expect(baseline.emitted.length).toBe(1);
    const baselineOutput = baseline.emitted[0];
    const baselineEvents = getIssueEvents().filter((e) => e.kind === 'paste');
    expect(baselineEvents.length).toBeGreaterThan(0);
    expect(baselineEvents[baselineEvents.length - 1].paste?.source).toBe('paste');

    const inputTypes = [
      'insertFromPaste',
      'insertFromPasteAsQuotation',
      'insertFromDrop',
      'insertReplacementText',
      'insertText',
      'insertCompositionText',
    ];

    for (const inputType of inputTypes) {
      clearIssueEvents();
      clearPerfContext();
      await act(async () => {
        root.unmount();
      });
      root = createRoot(container);

      const { editable, emitted } = await mountEditor('');
      let prevented = false;
      await act(async () => {
        const useDataTransfer =
          inputType === 'insertFromPaste' ||
          inputType === 'insertFromPasteAsQuotation' ||
          inputType === 'insertFromDrop';
        const ev = makeBeforeInputEvent({
          inputType,
          data: useDataTransfer ? undefined : payload,
          plain: useDataTransfer ? payload : undefined,
          cancelable: true,
          isComposing: false,
        });
        editable.dispatchEvent(ev);
        prevented = ev.defaultPrevented;
      });

      expect(prevented, `${inputType} should cancel default`).toBe(true);
      expect(getActivePerfContext().action, `${inputType} should tag action=paste`).toBe('paste');

      await flushAllTimers();

      expect(emitted.length, `${inputType} should emit one undo step`).toBe(1);
      expect(emitted[0], `${inputType} output should match paste event`).toBe(baselineOutput);

      const pasteEvents = getIssueEvents().filter((e) => e.kind === 'paste');
      expect(pasteEvents.length, `${inputType} should log paste event`).toBeGreaterThan(0);
      const lastPaste = pasteEvents[pasteEvents.length - 1];
      expect(lastPaste.paste?.source).toBe(`beforeinput:${inputType}`);
      expect(lastPaste.paste?.sizeKb).toBeGreaterThan(95);
      expect(lastPaste.paste?.lineCounts.total).toBeGreaterThan(20);

      const report = buildIssueReport({
        range: '5m',
        env: { appVersion: '3.4.13', now: Date.now(), notesCount: 1, journalCount: 0 },
      });
      expect(report).toContain(`src=beforeinput:${inputType}`);
    }
  });

  it('catches keyboard-strip style multi-line insertText with no paste event', async () => {
    const stripText = Array.from({ length: 28 }, (_, i) => `- [ ] Strip item ${i}`).join('\n');
    const { editable, emitted } = await mountEditor('');

    let prevented = false;
    await act(async () => {
      const ev = makeBeforeInputEvent({
        inputType: 'insertText',
        data: stripText,
        cancelable: true,
      });
      editable.dispatchEvent(ev);
      prevented = ev.defaultPrevented;
    });

    expect(prevented).toBe(true);
    expect(getActivePerfContext().action).toBe('paste');
    await flushAllTimers();
    expect(emitted.length).toBe(1);
    expect(emitted[0]).toContain('- [ ] Strip item 0');
    expect(emitted[0]).toContain('- [ ] Strip item 27');
    const pasteEv = getIssueEvents().find((e) => e.kind === 'paste');
    expect(pasteEv?.paste?.source).toBe('beforeinput:insertText');
  });

  it('falls back cleanly when beforeinput is uncancelable and routes the input jump as one undo step', async () => {
    const payload = buildStructured100KbPayload();
    const { editable, emitted } = await mountEditor('Intro ');

    await act(async () => {
      const bi = makeBeforeInputEvent({
        inputType: 'insertText',
        data: payload,
        cancelable: false,
      });
      editable.dispatchEvent(bi);
      expect(bi.defaultPrevented).toBe(false);

      // Browser inserted raw text into DOM before input fires
      editable.textContent = `Intro ${payload}`;
      const inp = new Event('input', { bubbles: true }) as Event & { inputType?: string };
      inp.inputType = 'insertText';
      editable.dispatchEvent(inp);
    });

    expect(getActivePerfContext().action).toBe('paste');
    await flushAllTimers();

    expect(emitted.length).toBe(1);
    expect(emitted[0]).toContain('Intro');
    expect(emitted[0]).toContain('# Project Checklist');
    expect(emitted[0]).toContain('Task 4:');
    const pasteEv = getIssueEvents().find((e) => e.kind === 'paste');
    expect(pasteEv?.paste?.source).toBe('input:insertText');
    expect(pasteEv?.paste?.sizeKb).toBeGreaterThan(95);
  });

  it('leaves normal typing and active IME composition completely unaffected', async () => {
    const { editable, emitted } = await mountEditor('');

    // Normal single-character typing
    let preventedTyping = false;
    await act(async () => {
      const bi = makeBeforeInputEvent({
        inputType: 'insertText',
        data: 'a',
        cancelable: true,
      });
      editable.dispatchEvent(bi);
      preventedTyping = bi.defaultPrevented;
      editable.textContent = 'a';
      editable.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(preventedTyping).toBe(false);

    // Active IME composition (Hindi word)
    let preventedIme = false;
    await act(async () => {
      editable.dispatchEvent(new Event('compositionstart', { bubbles: true }));
      const bi = makeBeforeInputEvent({
        inputType: 'insertCompositionText',
        data: 'नमस्ते',
        cancelable: true,
        isComposing: true,
      });
      editable.dispatchEvent(bi);
      preventedIme = bi.defaultPrevented;
      editable.textContent = 'a नमस्ते';
      editable.dispatchEvent(new Event('compositionend', { bubbles: true }));
    });
    expect(preventedIme).toBe(false);

    await flushAllTimers();
    expect(emitted.some((m) => m.includes('नमस्ते'))).toBe(true);
    expect(getIssueEvents().filter((e) => e.kind === 'paste')).toHaveLength(0);
    // Calling beginPerfContext('typing') after no active paste still tags typing
    beginPerfContext('typing', 'render', 500);
    expect(getActivePerfContext().action).toBe('typing');
  });
});

describe('STEP 0 — QuickLogSheet intercepts non-paste insertions', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    clearIssueEvents();
    clearPerfContext();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    clearPerfContext();
    vi.useRealTimers();
  });

  it('intercepts beforeinput insertFromPaste with multi-line text, logs source, and saves full content', async () => {
    const saved: string[] = [];
    await act(async () => {
      root.render(
        <QuickLogSheet
          open
          onClose={() => {}}
          onSave={(payload) => {
            saved.push(payload.text);
            return { ok: true, savedAt: new Date() };
          }}
        />
      );
    });

    const input = container.querySelector('[data-testid="quick-log-input"]') as HTMLInputElement;
    const bigMultiLine = Array.from({ length: 30 }, (_, i) => `Quick line ${i + 1}`).join('\n');
    let prevented = false;
    await act(async () => {
      const ev = makeBeforeInputEvent({
        inputType: 'insertFromPaste',
        plain: bigMultiLine,
        cancelable: true,
      });
      input.dispatchEvent(ev);
      prevented = ev.defaultPrevented;
    });

    expect(prevented).toBe(true);
    expect(getActivePerfContext().action).toBe('paste');

    await act(async () => {
      await Promise.resolve();
      vi.advanceTimersByTime(100);
    });

    expect(container.querySelector('[data-testid="quick-log-paste-summary"]')).not.toBeNull();

    const saveBtn = container.querySelector('[data-testid="quick-log-save"]') as HTMLButtonElement;
    await act(async () => {
      saveBtn.click();
    });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toBe(bigMultiLine);

    const pasteEv = getIssueEvents().find((e) => e.kind === 'paste');
    expect(pasteEv?.paste?.source).toBe('beforeinput:insertFromPaste');
    expect(pasteEv?.paste?.lineCounts.total).toBe(30);
  });
});
