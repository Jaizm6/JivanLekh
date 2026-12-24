// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import {
  BlockEditor,
  type BlockEditorHandle,
} from '../../components/BlockEditor';
import { clearIssueEvents, getIssueEvents, resetAppLogForTests } from '../appLog';
import {
  clearPerfDiagnostics,
  getPasteStabilityMetrics,
  setPerfEnabled,
} from '../perf';

function build100KbMixedMarkdown(): string {
  const lines: string[] = [];
  let bytes = 0;
  let i = 1;
  while (bytes < 102_400) {
    const line =
      i % 6 === 1
        ? `## Heading block ${i}`
        : i % 6 === 2
          ? `- [ ] Mixed checklist task ${i} verify link integrity`
          : i % 6 === 3
            ? `- Bullet point ${i} with steady telemetry note`
            : i % 6 === 4
              ? `1. Sequential step ${i} for network deployment`
              : i % 6 === 5
                ? `> Blockquote reminder ${i} for operators`
                : `Paragraph note ${i} documenting failover topology`;
    lines.push(line);
    bytes += line.length + 1;
    i += 1;
  }
  return lines.join('\n');
}

function buildPasteEvent(plain: string): Event {
  const evt = new Event('paste', { bubbles: true, cancelable: true }) as Event & {
    clipboardData: {
      getData: (type: string) => string;
      types: string[];
      items: never[];
      files: never[];
    };
  };
  evt.clipboardData = {
    getData: (type: string) => (type === 'text/plain' ? plain : ''),
    types: ['text/plain'],
    items: [],
    files: [],
  };
  return evt;
}

describe('PART 2C2 — Perf proxy: 100 KB mixed paste stability & flicker budget', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    await clearIssueEvents();
    resetAppLogForTests();
    clearPerfDiagnostics();
    setPerfEnabled(true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    document.body.innerHTML = '';
    setPerfEnabled(false);
    vi.useRealTimers();
  });

  it('commits a 100 KB mixed paste in <= 1 commit, <= 2 visible content updates, < 0.02 CLS, zero blank frames, and within 2D frame limits', async () => {
    const payload = build100KbMixedMarkdown();
    expect(payload.length).toBeGreaterThanOrEqual(102_400);

    const commits: string[] = [];
    const editorRef = React.createRef<BlockEditorHandle>();

    await act(async () => {
      root.render(
        <BlockEditor
          ref={editorRef}
          noteId="p2c2-perf-100kb"
          markdown=""
          onChangeMarkdown={(md) => commits.push(md)}
        />
      );
    });

    const host = container.querySelector<HTMLDivElement>('[data-block-editor="true"]')!;
    const target = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      target.click();
    });

    let blankFramesObserved = 0;
    const mo = new MutationObserver(() => {
      if (container.querySelectorAll('[data-block-id]').length === 0) {
        blankFramesObserved += 1;
      }
    });
    mo.observe(host, { childList: true, subtree: true });

    const beforeMetrics = getPasteStabilityMetrics();
    const t0 = performance.now();
    await act(async () => {
      target.dispatchEvent(buildPasteEvent(payload));
    });
    const immediateDispatchMs = performance.now() - t0;

    // Wait for Worker/async staging + debounced commit
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1800));
    });
    mo.disconnect();

    const afterMetrics = getPasteStabilityMetrics();
    const contentUpdates =
      afterMetrics.editorContentUpdates - beforeMetrics.editorContentUpdates;
    const rootRenders =
      afterMetrics.editorRootRenders - beforeMetrics.editorRootRenders;
    const layoutShift = afterMetrics.layoutShiftScore - beforeMetrics.layoutShiftScore;
    const pasteEvents = getIssueEvents().filter((e) => e.kind === 'paste');
    const latestPaste = pasteEvents[pasteEvents.length - 1]?.paste;

    expect(blankFramesObserved).toBe(0);
    expect(commits.length).toBeLessThanOrEqual(1);
    expect(commits[0]?.length).toBeGreaterThan(80_000);
    expect(contentUpdates).toBeLessThanOrEqual(2);
    expect(layoutShift).toBeLessThan(0.02);
    expect(immediateDispatchMs).toBeLessThan(16.6);
    expect(latestPaste?.commits).toBe(1);

    console.log(
      `[2C2:perf] payload=${payload.length}B dispatchMs=${immediateDispatchMs.toFixed(2)} parseMs=${latestPaste?.parseMs ?? 0} commits=${commits.length} updates=${contentUpdates} rootRenders=${rootRenders} cls=${layoutShift} blankFrames=${blankFramesObserved}`
    );
  });
});
