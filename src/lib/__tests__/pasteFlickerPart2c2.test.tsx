// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import {
  BlockEditor,
  type BlockEditorHandle,
} from '../../components/BlockEditor';
import { NoteEditor } from '../../components/NoteEditor';
import { QuickLogSheet } from '../../components/QuickLogSheet';
import {
  clearIssueEvents,
  getIssueEvents,
  resetAppLogForTests,
} from '../appLog';
import { buildIssueReport } from '../issueReport';
import {
  clearPerfDiagnostics,
  formatPerfDiagnosticsReport,
  getPasteStabilityMetrics,
  recordLayoutShift,
  setPerfEnabled,
} from '../perf';
import { createInitialWorkspaceData } from '../storage';

function buildPasteEvent(plain: string, html = ''): Event {
  const evt = new Event('paste', { bubbles: true, cancelable: true }) as Event & {
    clipboardData: {
      getData: (type: string) => string;
      types: string[];
      items: never[];
      files: never[];
    };
  };
  evt.clipboardData = {
    getData: (type: string) => {
      if (type === 'text/plain') return plain;
      if (type === 'text/html') return html;
      return '';
    },
    types: html ? ['text/plain', 'text/html'] : ['text/plain'],
    items: [],
    files: [],
  };
  return evt;
}

function buildMixedMarkdownPayload(minBytes: number): string {
  const lines: string[] = [];
  let len = 0;
  let idx = 1;
  while (len < minBytes) {
    const chunk =
      idx % 5 === 1
        ? `## Section heading ${idx}`
        : idx % 5 === 2
          ? `- [ ] Checklist task ${idx} with structured details`
          : idx % 5 === 3
            ? `- Bullet item ${idx} carrying project notes`
            : idx % 5 === 4
              ? `1. Ordered step ${idx} for verification`
              : `Paragraph line ${idx} describing configuration state`;
    lines.push(chunk);
    len += chunk.length + 1;
    idx += 1;
  }
  return lines.join('\n');
}

describe('PART 2C2 — Paste without flicker & single-step commit', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    vi.useFakeTimers();
    await clearIssueEvents();
    resetAppLogForTests();
    window.localStorage.clear();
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

  it('commits a 45 KB mixed paste in ONE step, keeps editor container & existing block keys intact, and keeps contentUpdates <= 2', async () => {
    const payload = buildMixedMarkdownPayload(45 * 1024);
    const commits: string[] = [];
    const editorRef = React.createRef<BlockEditorHandle>();

    await act(async () => {
      root.render(
        <BlockEditor
          ref={editorRef}
          noteId="p2c2-single"
          markdown="Existing lead block"
          onChangeMarkdown={(md) => commits.push(md)}
        />
      );
    });

    const hostBefore = container.querySelector<HTMLDivElement>('[data-block-editor="true"]')!;
    const firstRowBefore = container.querySelector<HTMLElement>('[data-block-id]')!;
    const firstIdBefore = firstRowBefore.dataset.blockId!;

    const target = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      target.click();
    });

    const stabilityBefore = getPasteStabilityMetrics();
    await act(async () => {
      target.dispatchEvent(buildPasteEvent(payload));
    });

    // Zero premature commits while staging
    expect(commits).toHaveLength(0);
    // Editor has never gone blank
    expect(container.querySelectorAll('[data-block-id]').length).toBeGreaterThanOrEqual(1);

    // Flush timers so staging and debounced emission complete
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    const stabilityAfter = getPasteStabilityMetrics();
    const contentUpdates =
      stabilityAfter.editorContentUpdates - stabilityBefore.editorContentUpdates;
    expect(contentUpdates).toBeLessThanOrEqual(2);
    expect(commits).toHaveLength(1);
    expect(commits[0]).toContain('Existing lead block');
    expect(commits[0]).toContain('## Section heading 1');

    // Editor host DOM node and existing block ID never remounted
    expect(container.querySelector('[data-block-editor="true"]')).toBe(hostBefore);
    expect(
      container.querySelector(`[data-block-id="${firstIdBefore}"]`)
    ).toBe(firstRowBefore);
  });

  it('pauses secondary activity during async staging and preserves existing scrollTop', async () => {
    const payload = buildMixedMarkdownPayload(32 * 1024);
    const bulkStates: boolean[] = [];
    const scrollBox = document.createElement('div');
    scrollBox.style.overflowY = 'auto';
    scrollBox.style.height = '320px';
    container.appendChild(scrollBox);
    const innerRoot = createRoot(scrollBox);

    try {
      await act(async () => {
        innerRoot.render(
          <BlockEditor
            noteId="p2c2-scroll"
            markdown={'Line A\n\nLine B\n\nLine C'}
            onChangeMarkdown={() => {}}
            onBulkActivityChange={(active) => bulkStates.push(active)}
          />
        );
      });

      scrollBox.scrollTop = 140;
      const target = scrollBox.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
      await act(async () => {
        target.click();
      });

      await act(async () => {
        target.dispatchEvent(buildPasteEvent(payload));
      });

      // Bulk activity paused right on staging start, scrollTop untouched during staging
      expect(bulkStates[0]).toBe(true);
      expect(scrollBox.scrollTop).toBe(140);

      await act(async () => {
        await vi.runAllTimersAsync();
      });

      expect(bulkStates[bulkStates.length - 1]).toBe(false);
      expect(scrollBox.scrollTop).toBe(140);
    } finally {
      act(() => {
        innerRoot.unmount();
      });
    }
  });

  it('keeps user typing made during async staging cleanly at the target block', async () => {
    const payload = buildMixedMarkdownPayload(36 * 1024);
    const commits: string[] = [];

    await act(async () => {
      root.render(
        <BlockEditor
          noteId="p2c2-typing"
          markdown=""
          onChangeMarkdown={(md) => commits.push(md)}
        />
      );
    });

    const target = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      target.click();
    });

    // Start async paste
    await act(async () => {
      target.dispatchEvent(buildPasteEvent(payload));
    });

    // Type while staging is running in background
    await act(async () => {
      target.textContent = 'Typed while pasting';
      target.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'Typed while pasting' }));
    });

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(commits.length).toBeGreaterThanOrEqual(1);
    const latest = commits[commits.length - 1];
    expect(latest).toContain('Typed while pasting');
    expect(latest).toContain('Checklist task 2');
  });

  it('cancels staged paste cleanly on Escape without modifying the document', async () => {
    const payload = buildMixedMarkdownPayload(40 * 1024);
    const commits: string[] = [];

    await act(async () => {
      root.render(
        <BlockEditor
          noteId="p2c2-esc"
          markdown="Original content stays intact"
          onChangeMarkdown={(md) => commits.push(md)}
        />
      );
    });

    const target = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      target.click();
    });

    await act(async () => {
      target.dispatchEvent(buildPasteEvent(payload));
    });

    // Press Escape to cancel staging
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
      await vi.runAllTimersAsync();
    });

    expect(commits).toHaveLength(0);
    expect(container.textContent).toContain('Original content stays intact');
    expect(container.textContent).not.toContain('Section heading 1');
    const pasteEv = getIssueEvents().find((e) => e.kind === 'paste');
    expect(pasteEv?.paste?.cancelled).toBe(true);
  });

  it('shows calm top progress bar only when paste takes >= 300ms and holds >= 400ms', async () => {
    // 1. Short paste (< 300ms) -> indicator never flashes
    const shortPayload = buildMixedMarkdownPayload(24 * 1024);
    await act(async () => {
      root.render(
        <BlockEditor
          noteId="p2c2-ind-short"
          markdown="Start"
          onChangeMarkdown={() => {}}
        />
      );
    });

    const target1 = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      target1.click();
    });

    await act(async () => {
      target1.dispatchEvent(buildPasteEvent(shortPayload));
      await vi.advanceTimersByTimeAsync(120);
    });

    expect(container.querySelector('[data-testid="paste-progress-hint"]')).toBeNull();

    // 2. Long (> 300ms) -> indicator shows calmly and stays visible >= 400ms once shown
    // Mock Worker so staging remains pending past 320ms
    const origWorker = globalThis.Worker;
    let fakePort: { onmessage: ((ev: MessageEvent) => void) | null } | null = null;
    class SlowMockWorker {
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onerror: ((ev: ErrorEvent) => void) | null = null;
      constructor() {
        fakePort = this;
      }
      postMessage() {}
      terminate() {}
    }
    (globalThis as unknown as { Worker: typeof Worker }).Worker =
      SlowMockWorker as unknown as typeof Worker;

    try {
      const longPayload = buildMixedMarkdownPayload(28 * 1024);
      await act(async () => {
        root.render(
          <BlockEditor
            noteId="p2c2-ind-long"
            markdown="Start"
            onChangeMarkdown={() => {}}
          />
        );
      });

      const target2 = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
      await act(async () => {
        target2.click();
      });

      await act(async () => {
        target2.dispatchEvent(buildPasteEvent(longPayload));
        await vi.advanceTimersByTimeAsync(150);
      });
      // Still hidden at 150ms
      expect(container.querySelector('[data-testid="paste-progress-hint"]')).toBeNull();

      // Advance past 300ms delay threshold
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      const hint = container.querySelector('[data-testid="paste-progress-hint"]');
      expect(hint).not.toBeNull();
      expect(hint?.className).toContain('jl-paste-progress-track');

      // Worker finishes at 360ms, indicator MUST hold at least 400ms total display time
      await act(async () => {
        fakePort?.onmessage?.({
          data: {
            type: 'done',
            id: 1,
            result: {
              blocks: [{ type: 'paragraph', text: 'Worker line 1' }],
              stats: {
                formats: ['text/plain'],
                sizeBytes: longPayload.length,
                totalLines: 1,
                checkboxLinesFound: 0,
                checklistItemsCreated: 0,
                expenseItemsCreated: 0,
                bulletLinesFound: 0,
                numberedLinesFound: 0,
                headingLinesFound: 0,
                tableRowsFound: 0,
                codeLinesFound: 0,
                parseMs: 4,
              },
            },
          },
        } as MessageEvent);
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(container.querySelector('[data-testid="paste-progress-hint"]')).not.toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      expect(container.querySelector('[data-testid="paste-progress-hint"]')).toBeNull();
    } finally {
      (globalThis as unknown as { Worker: typeof Worker }).Worker = origWorker;
    }
  });

  it('keeps undo, redo, bulk convert, and multi-block delete as single calm commits with transition guard', async () => {
    const commits: string[] = [];
    const editorRef = React.createRef<BlockEditorHandle>();
    const bulkMd = ['One', 'Two', 'Three', 'Four', 'Five'].join('\n\n');

    await act(async () => {
      root.render(
        <BlockEditor
          ref={editorRef}
          noteId="p2c2-bulk"
          markdown={bulkMd}
          onChangeMarkdown={(md) => commits.push(md)}
        />
      );
    });

    const host = container.querySelector<HTMLDivElement>('[data-block-editor="true"]')!;
    const stabilityBefore = getPasteStabilityMetrics();

    // Multi-block bulk restore (simulating Undo/Redo step) activates calm mutation guard
    await act(async () => {
      editorRef.current?.restoreMarkdown('One\n\nRestored Two\n\nRestored Three');
    });
    expect(host.dataset.editorPasting).toBe('true');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });
    expect(host.dataset.editorPasting).toBeUndefined();

    // Select all & bulk convert via importMarkdown in one commit
    await act(async () => {
      editorRef.current?.importMarkdown?.('Single imported A\n\nSingle imported B');
      await vi.runAllTimersAsync();
    });
    const stabilityAfter = getPasteStabilityMetrics();
    expect(stabilityAfter.editorContentUpdates - stabilityBefore.editorContentUpdates).toBe(2);
    expect(commits[commits.length - 1]).toContain('Single imported B');
  });

  it('gives Journal entries (NoteEditor kind=journal) and QuickLogSheet single-step paste parity', async () => {
    const workspace = createInitialWorkspaceData();
    const journalNote = {
      ...workspace.notes[0],
      id: 'journal-p2c2',
      kind: 'journal' as const,
      dateKey: '2026-12-24',
      entryType: 'journal' as const,
      title: '24-12-2026',
      content: '',
      updatedAt: new Date().toISOString(),
    };
    const bulkTransitions: boolean[] = [];
    const updates: Array<{ content?: string }> = [];

    await act(async () => {
      root.render(
        <NoteEditor
          note={journalNote}
          allNotes={[journalNote]}
          notebooks={workspace.notebooks}
          tags={workspace.tags}
          attachments={[]}
          focusMode={false}
          readOnlyByDefault={false}
          onToggleFocusMode={() => {}}
          onBackMobile={() => {}}
          onUpdateNote={(_id, patch) => updates.push(patch)}
          onBulkActivityChange={(active) => bulkTransitions.push(active)}
          onUpdateSettings={() => {}}
          onSoftDeleteNote={() => {}}
          onAddAttachmentMeta={() => {}}
          onRemoveAttachmentMeta={() => {}}
        />
      );
    });

    await act(async () => {
      await vi.runAllTimersAsync();
    });

    const richBlock = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    expect(richBlock).not.toBeNull();

    const mixedJournalPaste = [
      '- [ ] Journal check one',
      '- [x] Journal check done',
      '1. Journal step',
    ].join('\n');

    await act(async () => {
      richBlock.click();
      richBlock.dispatchEvent(buildPasteEvent(mixedJournalPaste));
      await vi.runAllTimersAsync();
    });

    const contentUpdates = updates.filter((u) => typeof u.content === 'string');
    expect(contentUpdates).toHaveLength(1);
    expect(contentUpdates[0].content).toContain('- [ ] Journal check one');
    expect(contentUpdates[0].content).toContain('- [x] Journal check done');
    expect(bulkTransitions.some((b) => b)).toBe(false); // fast <20KB paste requires no background pause

    // QuickLogSheet saves single-line paste cleanly
    const savedLogs: string[] = [];
    const qlContainer = document.createElement('div');
    document.body.appendChild(qlContainer);
    const qlRoot = createRoot(qlContainer);
    try {
      await act(async () => {
        qlRoot.render(
          <QuickLogSheet
            open={true}
            onClose={() => {}}
            onSave={(payload) => {
              savedLogs.push(payload.text);
              return { ok: true };
            }}
          />
        );
      });
      const input = qlContainer.querySelector<HTMLInputElement>('[data-testid="quick-log-input"]')!;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value'
        )?.set;
        setter?.call(input, 'Deployed router config cleanly');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        qlContainer.querySelector<HTMLButtonElement>('[data-testid="quick-log-save"]')?.click();
      });
      expect(savedLogs).toEqual(['Deployed router config cleanly']);
    } finally {
      act(() => {
        qlRoot.unmount();
      });
      qlContainer.remove();
    }
  });

  it('includes editor_stability (layout_shift, content_updates, root_renders) and paste commit stats in diagnostics & problem reports', async () => {
    const payload = buildMixedMarkdownPayload(8 * 1024);
    await act(async () => {
      root.render(
        <BlockEditor
          noteId="p2c2-report"
          markdown=""
          onChangeMarkdown={() => {}}
        />
      );
    });

    const target = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      target.click();
      target.dispatchEvent(buildPasteEvent(payload));
      await vi.runAllTimersAsync();
    });

    recordLayoutShift(0.005);

    const perfReport = formatPerfDiagnosticsReport();
    expect(perfReport).toContain('== Editor stability ==');
    expect(perfReport).toContain('layout_shift=0.005');
    expect(perfReport).toContain('content_updates=');
    expect(perfReport).toContain('editor_root_renders=');

    const issueReport = buildIssueReport({
      range: '5m',
      env: {
        appVersion: '0.1.0',
        notesCount: 12,
        journalCount: 4,
      },
    });
    expect(issueReport).toContain('editor_stability: layout_shift=0.005');
    expect(issueReport).toContain('paste ');
    expect(issueReport).toContain('commits=1');
    expect(issueReport).toContain('updates=');
  });
});
