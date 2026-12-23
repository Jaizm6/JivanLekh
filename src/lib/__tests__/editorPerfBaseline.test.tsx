// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BlockEditor } from '../../components/BlockEditor';
import { setPerfRenderObserver } from '../perf';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function build1500BlockMarkdown(): string {
  const lines: string[] = [];
  for (let i = 0; i < 1500; i++) {
    lines.push(`Paragraph block #${i + 1} with baseline content for editing benchmark.`);
  }
  return lines.join('\n\n');
}

function build100Kb1250LinePlainText(): string {
  const lines: string[] = [];
  const filler = 'x'.repeat(68);
  for (let i = 0; i < 1250; i++) {
    lines.push(`Line ${String(i + 1).padStart(4, '0')} ${filler}`);
  }
  const text = lines.join('\n');
  // Ensure >= 100 KB (102,400 chars)
  return text.length >= 102_400 ? text : text + 'y'.repeat(102_400 - text.length);
}

function makeFakePasteEvent(plain: string, html = ''): Event {
  const evt = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(evt, 'clipboardData', {
    value: {
      getData(type: string) {
        if (type === 'text/plain') return plain;
        if (type === 'text/html') return html;
        return '';
      },
      types: html ? ['text/plain', 'text/html'] : ['text/plain'],
    },
  });
  return evt;
}

describe('Step P2 Baseline Benchmark (BlockEditor)', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(async () => {
    setPerfRenderObserver(null);
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container.remove();
  });

  it('measures block re-renders and ms per input event on 1,500 blocks, plus 100 KB / 1,250-line paste', async () => {
    const initialMd = build1500BlockMarkdown();
    let latestMd = initialMd;
    const editorRef = React.createRef<{ flush: () => void }>();

    function Harness() {
      const [md, setMd] = React.useState(initialMd);
      return (
        <BlockEditor
          ref={editorRef as React.RefObject<never>}
          noteId="bench-note-1500"
          markdown={md}
          onChangeMarkdown={(next) => {
            latestMd = next;
            setMd(next);
          }}
        />
      );
    }

    let renderCount = 0;
    setPerfRenderObserver(() => {
      renderCount += 1;
    });

    await act(async () => {
      root = createRoot(container);
      root.render(<Harness />);
    });

    const richBlocks = container.querySelectorAll<HTMLDivElement>('[data-rich-block="true"]');
    expect(richBlocks.length).toBeGreaterThan(20);
    expect(richBlocks.length).toBeLessThanOrEqual(1500);

    // Activate target block cleanly before measuring typing
    const targetEl = richBlocks[Math.min(20, richBlocks.length - 1)];
    await act(async () => {
      targetEl.click();
    });

    // Place selection caret inside targetEl
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(targetEl);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    // Measure 5 single-character input events
    const inputTimesMs: number[] = [];
    const inputRenderCounts: number[] = [];

    for (let k = 0; k < 5; k++) {
      renderCount = 0;
      const t0 = performance.now();
      await act(async () => {
        targetEl.textContent = `${targetEl.textContent ?? ''}a`;
        targetEl.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const t1 = performance.now();
      inputTimesMs.push(t1 - t0);
      inputRenderCounts.push(renderCount);
    }

    const sortedInputMs = [...inputTimesMs].sort((a, b) => a - b);
    const medianInputMs = sortedInputMs[Math.floor(sortedInputMs.length / 2)];
    const rendersPerKeystroke = inputRenderCounts[0];

    await act(async () => {
      editorRef.current?.flush();
    });

    expect(latestMd).toContain('editing benchmark.aaaaa');

    // Now measure pasting 100 KB plain text with 1,250 lines into a fresh BlockEditor
    await act(async () => {
      root!.unmount();
    });
    root = null;

    const pastePayload = build100Kb1250LinePlainText();
    expect(pastePayload.length).toBeGreaterThanOrEqual(100 * 1024);
    expect(pastePayload.split('\n').length).toBe(1250);

    function PasteHarness() {
      const [md, setMd] = React.useState('');
      return (
        <BlockEditor
          noteId="bench-note-paste"
          markdown={md}
          onChangeMarkdown={(next) => {
            setMd(next);
          }}
        />
      );
    }

    await act(async () => {
      root = createRoot(container);
      root.render(<PasteHarness />);
    });

    const pasteTarget = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      pasteTarget.click();
    });
    const pasteSel = window.getSelection();
    if (pasteSel) {
      const r = document.createRange();
      r.selectNodeContents(pasteTarget);
      r.collapse(true);
      pasteSel.removeAllRanges();
      pasteSel.addRange(r);
    }

    const p0 = performance.now();
    await act(async () => {
      pasteTarget.dispatchEvent(makeFakePasteEvent(pastePayload));
    });
    const p1 = performance.now();
    const pasteMs = p1 - p0;
    const pasteBlockCount = container.querySelectorAll('[data-block-id]').length;

    console.log(
      [
        '=== STEP P2 EDITOR BASELINE RESULTS ===',
        `Renders per keystroke (1,500 blocks): ${rendersPerKeystroke}`,
        `Input event median ms (5 keystrokes): ${medianInputMs.toFixed(2)} ms (all: ${inputTimesMs.map((v) => v.toFixed(2)).join(', ')})`,
        `100 KB / 1,250-line paste block count: ${pasteBlockCount}`,
        `100 KB / 1,250-line paste ms: ${pasteMs.toFixed(2)} ms`,
        '=======================================',
      ].join('\n')
    );

    expect(pasteBlockCount).toBeGreaterThanOrEqual(1);
  }, 60_000);
});
