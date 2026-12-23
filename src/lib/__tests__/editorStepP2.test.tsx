// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BlockEditor,
  type BlockEditorHandle,
  parseMarkdownToBlocks,
  serializeBlocksToMarkdown,
} from '../../components/BlockEditor';
import { NoteEditor } from '../../components/NoteEditor';
import {
  HISTORY_MAX_BYTES,
  HISTORY_TYPING_IDLE_MS,
  createEditorHistoryStore,
  estimateStringBytes,
  getHistoryAvailability,
  recordHistoryEdit,
  redoHistoryStep,
  undoHistoryStep,
} from '../editorHistory';
import { setPerfRenderObserver } from '../perf';
import { createWorkspaceAutosaveController } from '../workspaceAutosave';
import type { JivanlekhWorkspaceData, NoteItem } from '../../types/jivanlekh';

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// Ensure jsdom has matchMedia / scroll helpers needed by NoteEditor
if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: query.includes('min-width: 768px'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

if (typeof HTMLElement !== 'undefined') {
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
  if (!HTMLElement.prototype.scrollBy) {
    HTMLElement.prototype.scrollBy = () => {};
  }
  if (!HTMLElement.prototype.scrollTo) {
    HTMLElement.prototype.scrollTo = () => {};
  }
}

function build1500BlockMarkdown(): string {
  const lines: string[] = [];
  for (let i = 0; i < 1500; i++) {
    lines.push(
      `Paragraph block #${i + 1} with baseline content for editing benchmark.`
    );
  }
  return lines.join('\n\n');
}

function build100Kb1250LineMarkdownBlocks(): string {
  const lines: string[] = [];
  const filler = 'x'.repeat(68);
  for (let i = 0; i < 1250; i++) {
    lines.push(`- Line ${String(i + 1).padStart(4, '0')} ${filler}`);
  }
  const text = lines.join('\n');
  return text.length >= 102_400 ? text : `${text}${'y'.repeat(102_400 - text.length)}`;
}

function buildPlainLinesText(lineCount: number, withCodeHints = false): string {
  const lines: string[] = [];
  for (let i = 0; i < lineCount; i++) {
    if (withCodeHints && i === 0) {
      lines.push('export function computeTotal(items: number[]) {');
    } else if (withCodeHints && i === lineCount - 1) {
      lines.push('  return items.length; }');
    } else {
      lines.push(
        `  const item_${String(i + 1).padStart(4, '0')} = "${'a'.repeat(56)}";`
      );
    }
  }
  return lines.join('\n');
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

function makeSampleNote(overrides: Partial<NoteItem> = {}): NoteItem {
  return {
    id: overrides.id ?? 'note_1',
    title: overrides.title ?? 'Test Note',
    content: overrides.content ?? 'Initial paragraph',
    notebookId: overrides.notebookId ?? null,
    tags: overrides.tags ?? [],
    pinned: overrides.pinned ?? false,
    favorite: overrides.favorite ?? false,
    color: overrides.color ?? 'gray',
    createdAt: overrides.createdAt ?? '2026-01-01T00:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

describe('Step P2 Editor Optimizations & Correctness', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(async () => {
    vi.useRealTimers();
    setPerfRenderObserver(null);
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container.remove();
  });

  it('AFTER benchmark: typing 1 char in 1,500-block note re-renders <= 3 blocks, 1,250-line paste commits once, and >300-line plain paste creates 1 code block with convert toast & single undo', async () => {
    const initialMd = build1500BlockMarkdown();
    const editorRef = React.createRef<BlockEditorHandle>();
    let latestMd = initialMd;

    function TypingHarness() {
      const [md, setMd] = React.useState(initialMd);
      return (
        <BlockEditor
          ref={editorRef}
          noteId="p2-after-1500"
          markdown={md}
          onChangeMarkdown={(next) => {
            latestMd = next;
            setMd(next);
          }}
        />
      );
    }

    let renderCount = 0;
    const renderedIds: string[] = [];
    setPerfRenderObserver((component, id) => {
      if (component === 'BlockRow') {
        renderCount += 1;
        renderedIds.push(id ?? '');
      }
    });

    await act(async () => {
      root = createRoot(container);
      root.render(<TypingHarness />);
    });

    const richBlocks = container.querySelectorAll<HTMLDivElement>(
      '[data-rich-block="true"]'
    );
    expect(richBlocks.length).toBeGreaterThan(20);
    expect(richBlocks.length).toBeLessThan(120);

    const targetEl = richBlocks[Math.min(15, richBlocks.length - 1)];
    await act(async () => {
      targetEl.click();
    });
    const sel = window.getSelection();
    if (sel) {
      const r = document.createRange();
      r.selectNodeContents(targetEl);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }

    const inputTimesMs: number[] = [];
    const inputRenderCounts: number[] = [];
    for (let k = 0; k < 5; k++) {
      renderCount = 0;
      renderedIds.length = 0;
      const t0 = performance.now();
      await act(async () => {
        targetEl.textContent = `${targetEl.textContent ?? ''}a`;
        targetEl.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const t1 = performance.now();
      inputTimesMs.push(t1 - t0);
      inputRenderCounts.push(renderCount);
      expect(renderCount).toBeLessThanOrEqual(3);
    }

    await act(async () => {
      editorRef.current?.flush();
    });
    expect(latestMd).toContain('editing benchmark.aaaaa');

    const sortedMs = [...inputTimesMs].sort((a, b) => a - b);
    const medianInputMs = sortedMs[Math.floor(sortedMs.length / 2)];
    const maxRendersPerKeystroke = Math.max(...inputRenderCounts);

    // 2) 100 KB / 1,250-line Markdown list paste (single commit)
    await act(async () => {
      root!.unmount();
    });
    root = null;

    const md1250Payload = build100Kb1250LineMarkdownBlocks();
    expect(md1250Payload.length).toBeGreaterThanOrEqual(100 * 1024);

    const mdPasteRef = React.createRef<BlockEditorHandle>();
    let mdPasteLatest = '';
    function MdPasteHarness() {
      const [md, setMd] = React.useState('');
      return (
        <BlockEditor
          ref={mdPasteRef}
          noteId="p2-after-md-paste"
          markdown={md}
          onChangeMarkdown={(next) => {
            mdPasteLatest = next;
            setMd(next);
          }}
        />
      );
    }

    await act(async () => {
      root = createRoot(container);
      root.render(<MdPasteHarness />);
    });

    const mdTarget = container.querySelector<HTMLDivElement>(
      '[data-rich-block="true"]'
    )!;
    await act(async () => {
      mdTarget.click();
    });
    const paste1250Start = performance.now();
    act(() => {
      mdTarget.dispatchEvent(makeFakePasteEvent(md1250Payload));
    });
    const paste1250Ms = performance.now() - paste1250Start;
    const paste1250BlockCount = container.querySelectorAll('[data-block-id]').length;
    expect(paste1250BlockCount).toBeLessThanOrEqual(24);
    await act(async () => {
      mdPasteRef.current?.flush();
    });
    expect(mdPasteLatest.split('\n\n').length).toBe(1250);

    // 3) >300-line plain-text paste (e.g. 350 lines without Markdown syntax) -> 1 code block + toast + convert + single undo via NoteEditor
    await act(async () => {
      root!.unmount();
    });
    root = null;

    const plain350Payload = buildPlainLinesText(350, true);
    let neLatestContent = '';
    function NoteEditorPasteHarness() {
      const [note, setNote] = React.useState<NoteItem>(() =>
        makeSampleNote({ id: 'paste_note', content: '' })
      );
      return (
        <NoteEditor
          note={note}
          allNotes={[note]}
          notebooks={[]}
          attachments={[]}
          focusMode={false}
          readOnlyByDefault={false}
          onToggleFocusMode={() => {}}
          onBackMobile={() => {}}
          onUpdateNote={(_id, patch) => {
            if (typeof patch.content === 'string') {
              neLatestContent = patch.content;
            }
            setNote((prev) => ({
              ...prev,
              ...patch,
              updatedAt: new Date().toISOString(),
            }));
          }}
          onUpdateSettings={() => {}}
          onSoftDeleteNote={() => {}}
          onAddAttachmentMeta={() => {}}
          onRemoveAttachmentMeta={() => {}}
        />
      );
    }

    await act(async () => {
      root = createRoot(container);
      root.render(<NoteEditorPasteHarness />);
    });
    // Wait for lazy-loaded BlockEditor inside Suspense
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    const neTarget = container.querySelector<HTMLDivElement>(
      '[data-rich-block="true"]'
    )!;
    await act(async () => {
      neTarget.click();
    });

    const codePasteStart = performance.now();
    await act(async () => {
      neTarget.dispatchEvent(makeFakePasteEvent(plain350Payload));
    });
    const codePasteMs = performance.now() - codePasteStart;

    const blocksAfterPlainPaste = container.querySelectorAll('[data-block-id]').length;
    expect(blocksAfterPlainPaste).toBe(1);
    const toastEl = container.querySelector<HTMLDivElement>(
      '[data-code-paste-toast="true"]'
    );
    expect(toastEl).not.toBeNull();
    expect(toastEl!.textContent).toContain('Pasted as code block');
    expect(toastEl!.textContent).toContain('Convert to paragraphs');
    const convertBtn = toastEl!.querySelector<HTMLButtonElement>('button')!;
    expect(convertBtn).not.toBeNull();

    // Click "Convert to paragraphs" (chunked first frame, then drain idle chunks)
    act(() => {
      convertBtn.click();
    });
    const blocksAfterConvertFirstFrame = container.querySelectorAll('[data-block-id]').length;
    expect(blocksAfterConvertFirstFrame).toBeLessThanOrEqual(24);
    // Let idle chunk timers drain all 350 lines
    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });
    expect(neLatestContent.split('\n\n').length).toBe(350);
    expect(container.querySelectorAll('[data-block-id]').length).toBeLessThan(120);

    // Single undo restores pre-paste state
    const undoBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Undo"]'
    )!;
    expect(undoBtn.disabled).toBe(false);
    await act(async () => {
      undoBtn.click();
    });
    expect(container.querySelectorAll('[data-block-id]').length).toBe(1);
    expect(
      container.querySelector<HTMLDivElement>('[data-rich-block="true"]')?.textContent
    ).toBe('');

    console.log(
      [
        '=== STEP P2 EDITOR AFTER RESULTS ===',
        `Renders per keystroke (1,500 blocks): ${maxRendersPerKeystroke} (samples: ${inputRenderCounts.join(', ')})`,
        `Input event median ms (5 keystrokes): ${medianInputMs.toFixed(2)} ms (all: ${inputTimesMs.map((v) => v.toFixed(2)).join(', ')})`,
        `100 KB / 1,250-line Markdown paste block count: ${paste1250BlockCount}`,
        `100 KB / 1,250-line Markdown paste ms: ${paste1250Ms.toFixed(2)} ms`,
        `350-line plain-text paste to 1 code block count: ${blocksAfterPlainPaste}`,
        `350-line plain-text paste to 1 code block ms: ${codePasteMs.toFixed(2)} ms`,
        '======================================',
      ].join('\n')
    );
  }, 60_000);

  it('typing while parent re-renders preserves typed text and caret position (no clobber)', async () => {
    vi.useFakeTimers();
    const emitted: string[] = [];

    function ReRenderHarness() {
      const [md, setMd] = React.useState('Hello world');
      const [tick, setTick] = React.useState(0);
      return (
        <div data-tick={tick}>
          <button
            type="button"
            data-trigger-rerender="true"
            onClick={() => setTick((t) => t + 1)}
          />
          <BlockEditor
            noteId="no-clobber-note"
            markdown={md}
            onChangeMarkdown={(next) => {
              emitted.push(next);
              setMd(next);
            }}
          />
        </div>
      );
    }

    await act(async () => {
      root = createRoot(container);
      root.render(<ReRenderHarness />);
    });

    const el = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      el.focus();
      el.click();
    });

    // Place caret at offset 5 ("Hello| world")
    const textNode = el.firstChild!;
    const sel = window.getSelection()!;
    const r = document.createRange();
    r.setStart(textNode, 5);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);

    // Type "!" at offset 5 -> "Hello! world" with caret at offset 6
    await act(async () => {
      textNode.textContent = 'Hello! world';
      const r2 = document.createRange();
      r2.setStart(textNode, 6);
      r2.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r2);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Advance past 250ms debounce so parent emits "Hello! world"
    await act(async () => {
      vi.advanceTimersByTime(260);
    });
    expect(emitted).toEqual(['Hello! world']);

    // Immediately type "?" -> pending "Hello!? world", caret at 7, while parent re-renders
    await act(async () => {
      textNode.textContent = 'Hello!? world';
      const r3 = document.createRange();
      r3.setStart(textNode, 7);
      r3.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r3);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      container.querySelector<HTMLButtonElement>('[data-trigger-rerender="true"]')!.click();
    });

    expect(el.textContent).toBe('Hello!? world');
    expect(sel.anchorNode).toBe(textNode);
    expect(sel.anchorOffset).toBe(7);

    // Advance timer to emit final pending text
    await act(async () => {
      vi.advanceTimersByTime(260);
    });
    expect(emitted[emitted.length - 1]).toBe('Hello!? world');
  });

  it('debounces to 250ms idle / 1000ms maxWait and flushes on blur, unmount, note switch, and pagehide (fast typing + immediate note switch loses 0 chars)', async () => {
    vi.useFakeTimers();
    const emitted: Array<{ id: string; md: string }> = [];
    const editorRef = React.createRef<BlockEditorHandle>();

    function SwitchHarness({ noteId, md }: { noteId: string; md: string }) {
      return (
        <BlockEditor
          ref={editorRef}
          noteId={noteId}
          markdown={md}
          onChangeMarkdown={(next, meta) => {
            emitted.push({ id: meta?.targetNoteId ?? noteId, md: next });
          }}
        />
      );
    }

    await act(async () => {
      root = createRoot(container);
      root.render(<SwitchHarness noteId="note-A" md="Start A" />);
    });

    const el = () => container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      el().focus();
      el().click();
    });

    // 1) Typing does not emit synchronously before 250ms
    await act(async () => {
      el().textContent = 'Start A + blur';
      el().dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(emitted.length).toBe(0);

    // Blur flushes immediately (React 19 delegates onBlur via focusout)
    await act(async () => {
      el().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(emitted).toEqual([{ id: 'note-A', md: 'Start A + blur' }]);

    // 2) pagehide flushes immediately
    await act(async () => {
      el().textContent = 'Start A + pagehide';
      el().dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(emitted.length).toBe(1);
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(emitted[1]).toEqual({ id: 'note-A', md: 'Start A + pagehide' });

    // 3) Fast typing + immediate note switch loses 0 chars and attributes edit to prev note
    await act(async () => {
      el().textContent = 'Start A + fast switch!';
      el().dispatchEvent(new Event('input', { bubbles: true }));
      root!.render(<SwitchHarness noteId="note-B" md="Note B body" />);
    });
    expect(emitted[2]).toEqual({ id: 'note-A', md: 'Start A + fast switch!' });
    expect(el().textContent).toBe('Note B body');

    // 4) Unmount flushes pending edits for Note B
    await act(async () => {
      el().focus();
      el().click();
      el().textContent = 'Note B + unmount';
      el().dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(emitted.length).toBe(3);
    await act(async () => {
      root!.unmount();
    });
    root = null;
    expect(emitted[3]).toEqual({ id: 'note-B', md: 'Note B + unmount' });
  });

  it('continuous typing over 1,200ms emits <= 4 times/sec via 1000ms maxWait and updates parent updatedAt', async () => {
    vi.useFakeTimers();
    const updateCalls: Array<{ id: string; content?: string; updatedAt: string }> = [];
    const baseNote = makeSampleNote({ id: 'rate_note', content: '' });

    function RateHarness() {
      const [note, setNote] = React.useState(baseNote);
      return (
        <NoteEditor
          note={note}
          allNotes={[note]}
          notebooks={[]}
          attachments={[]}
          focusMode={false}
          readOnlyByDefault={false}
          onToggleFocusMode={() => {}}
          onBackMobile={() => {}}
          onUpdateNote={(id, patch) => {
            const updatedAt = new Date().toISOString();
            updateCalls.push({ id, content: patch.content, updatedAt });
            setNote((prev) => ({ ...prev, ...patch, updatedAt }));
          }}
          onUpdateSettings={() => {}}
          onSoftDeleteNote={() => {}}
          onAddAttachmentMeta={() => {}}
          onRemoveAttachmentMeta={() => {}}
        />
      );
    }

    await act(async () => {
      root = createRoot(container);
      root.render(<RateHarness />);
      await vi.advanceTimersByTimeAsync(50);
    });

    const el = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      el.focus();
      el.click();
    });

    // Type 30 chars over 1,500ms (1 char every 50ms)
    for (let i = 1; i <= 30; i++) {
      await act(async () => {
        el.textContent = 'x'.repeat(i);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        await vi.advanceTimersByTimeAsync(50);
      });
    }
    // Wait for trailing 250ms idle flush
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    // Over 1.8s total, maxWait(1000ms) + trailing(250ms) = 2 calls (~1.1/s, well under ~4/s)
    expect(updateCalls.length).toBeLessThanOrEqual(4);
    expect(updateCalls[updateCalls.length - 1].content).toBe('x'.repeat(30));
    expect(updateCalls[updateCalls.length - 1].updatedAt).not.toBe(
      baseNote.updatedAt
    );
  });

  it('IME composition skips emission during composition and emits once on compositionend', async () => {
    vi.useFakeTimers();
    const emitted: string[] = [];

    await act(async () => {
      root = createRoot(container);
      root.render(
        <BlockEditor
          noteId="ime-note"
          markdown=""
          onChangeMarkdown={(md) => emitted.push(md)}
        />
      );
    });

    const el = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      el.focus();
      el.click();
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      el.textContent = 'に';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await vi.advanceTimersByTimeAsync(1200);
      el.textContent = 'にほん';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(emitted.length).toBe(0);

    await act(async () => {
      el.textContent = '日本';
      el.dispatchEvent(
        new CompositionEvent('compositionend', { bubbles: true, data: '日本' })
      );
    });

    expect(emitted).toEqual(['日本']);
  });

  it('round-trips a corpus containing every block type byte-identically', () => {
    const corpus = [
      'Plain paragraph with **bold**, *italic*, ==highlight==, and `code`.',
      '<!-- block-style:color=blue;bg=yellow -->\nStyled paragraph',
      '# Heading One',
      '## Heading Two',
      '### Heading Three',
      '#### Heading Four',
      '##### Heading Five',
      '###### Heading Six',
      ':::toggle-h1 Toggle H1 Title\nInside H1 toggle\n:::',
      ':::toggle-h2 Toggle H2 Title\nInside H2 toggle\n:::',
      ':::toggle-h3 Toggle H3 Title\nInside H3 toggle\n:::',
      '- [ ] Open todo item',
      '- [x] Completed todo item',
      ':::expense ₹\n- [ ] Groceries - ₹450\n- [x] Tea - ₹50\n:::',
      '<!-- list-style:square -->\n- Square bullet item',
      '<!-- list-style:lower-alpha -->\n1. First alpha item',
      '2. Second alpha item',
      '> Simple blockquote line',
      '> [!WARN] Important callout text',
      ':::toggle Collapsible Section\nToggle body line\n:::',
      '```typescript\nconst x: number = 42;\n```',
      '$$\n\\sum_{i=1}^n i = \\frac{n(n+1)}{2}\n$$',
      ':::sketch\n[{"color":"#111111","width":2,"points":[{"x":1,"y":2},{"x":10,"y":12}],"tool":"pen"}]\n:::',
      ':::voice\n{"label":"Voice Note","durationSec":5}\n:::',
      ':::video\n{"url":"https://example.com/video.mp4"}\n:::',
      ':::mindmap\n{"id":"root","text":"Topic","color":"#059669","children":[]}\n:::',
      ':::chart\n{"type":"bar","title":"Sales","labels":["Q1"],"values":[10]}\n:::',
      ':::toc\n:::',
      ':::bookmark\n{"url":"https://example.com","title":"Example","description":"Desc"}\n:::',
      ':::embed\nhttps://codepen.io/demo/pen/123\n:::',
      ':::mermaid\ngraph LR\n  A[Start] --> B[End]\n:::',
      ':::pdf\n{"title":"Spec.pdf","url":"https://example.com/spec.pdf"}\n:::',
      ':::include\n{"noteId":"other","heading":"","showHeader":true}\n:::',
      ':::tabs\n{"tabs":[{"id":"t1","label":"Tab 1","content":"Hello"}]}\n:::',
      ':::canvas\n{"elements":[],"strokes":[]}\n:::',
      ':::network\n{"nodes":[],"links":[]}\n:::',
      ':::columns 2\nLeft column\n|||\nRight column\n:::',
      '| Name | Value |\n| --- | --- |\n| Alpha | 100 |\n| Beta | 200 |',
      '---',
    ].join('\n\n');

    const blocks = parseMarkdownToBlocks(corpus);
    const roundTripped = serializeBlocksToMarkdown(blocks);
    expect(roundTripped).toBe(corpus);
  });

  it('ref-based undo & redo: typing 100 chars creates <= 2 undo steps, 800ms gap splits steps, memory cap holds (~8 MB & >100 KB), and undo/redo restore exact Markdown', async () => {
    vi.useFakeTimers();
    let latestContent = 'Start';
    const baseNote = makeSampleNote({ id: 'undo_note', content: 'Start' });

    function UndoHarness() {
      const [note, setNote] = React.useState(baseNote);
      return (
        <NoteEditor
          note={note}
          allNotes={[note]}
          notebooks={[]}
          attachments={[]}
          focusMode={false}
          readOnlyByDefault={false}
          onToggleFocusMode={() => {}}
          onBackMobile={() => {}}
          onUpdateNote={(_id, patch) => {
            if (typeof patch.content === 'string') {
              latestContent = patch.content;
            }
            setNote((prev) => ({
              ...prev,
              ...patch,
              updatedAt: new Date().toISOString(),
            }));
          }}
          onUpdateSettings={() => {}}
          onSoftDeleteNote={() => {}}
          onAddAttachmentMeta={() => {}}
          onRemoveAttachmentMeta={() => {}}
        />
      );
    }

    await act(async () => {
      root = createRoot(container);
      root.render(<UndoHarness />);
      await vi.advanceTimersByTimeAsync(50);
    });

    const el = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      el.focus();
      el.click();
    });

    // Type 100 chars rapidly (< 800ms between chars)
    let cur = 'Start';
    for (let i = 0; i < 100; i++) {
      cur += 'x';
      await act(async () => {
        el.textContent = cur;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        await vi.advanceTimersByTimeAsync(12);
      });
    }
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(latestContent).toBe(`Start${'x'.repeat(100)}`);

    // Structural formatting edit creates a separate undo step
    const boldBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Bold (Ctrl+B)"]'
    );
    if (boldBtn) {
      // Select "Start" to format cleanly
      const sel = window.getSelection()!;
      const r = document.createRange();
      r.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(r);
      await act(async () => {
        boldBtn.click();
      });
    }

    // Undo once should revert formatting back to typed 100 chars (or revert typing if boldBtn not matched),
    // and undoing again restores 'Start' in <= 2 total typing+format undo clicks!
    const undoBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Undo"]'
    )!;
    const redoBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Redo"]'
    )!;

    let undoClicks = 0;
    while (!undoBtn.disabled && undoClicks < 5) {
      await act(async () => {
        undoBtn.click();
      });
      undoClicks += 1;
    }
    // At most 2 steps (1 coalesced typing step + 1 optional formatting step)
    expect(undoClicks).toBeLessThanOrEqual(2);
    expect(latestContent).toBe('Start');
    expect(container.querySelector<HTMLDivElement>('[data-rich-block="true"]')?.textContent).toBe('Start');

    // Redo restores all the way back to the 100 typed chars
    while (!redoBtn.disabled) {
      await act(async () => {
        redoBtn.click();
      });
    }
    expect(latestContent).toContain('x'.repeat(100));

    // Direct unit check on editorHistory: 100 chars creates 1 step, >=800ms gap splits, >100KB & ~8MB caps hold
    const store = createEditorHistoryStore();
    let prev = 'base';
    let ts = 1000;
    for (let i = 1; i <= 100; i++) {
      const next = `${prev}a`;
      recordHistoryEdit(store, 'n1', prev, next, {
        lastInputAt: ts,
        hadIdleGap800: false,
      });
      prev = next;
      ts += 20;
    }
    expect(getHistoryAvailability(store, 'n1').pastCount).toBe(1);

    // Pause >= 800ms creates 2nd step
    recordHistoryEdit(store, 'n1', prev, `${prev}b`, {
      lastInputAt: ts + HISTORY_TYPING_IDLE_MS,
      hadIdleGap800: true,
    });
    expect(getHistoryAvailability(store, 'n1').pastCount).toBe(2);

    const undone = undoHistoryStep(store, 'n1', `${prev}b`);
    expect(undone).toBe(prev);
    expect(redoHistoryStep(store, 'n1', undone!)).toBe(`${prev}b`);

    // Large note (>100 KB) caps at 12 steps and global ~8 MB cap drops oldest steps
    const bigStore = createEditorHistoryStore();
    const big150Kb = 'Z'.repeat(80 * 1024); // 160 KB UTF-16 bytes (>100 KB threshold)
    for (let s = 0; s < 20; s++) {
      recordHistoryEdit(bigStore, 'big1', `${s}${big150Kb}`, `${s + 1}${big150Kb}`, {
        structural: true,
      });
    }
    expect(getHistoryAvailability(bigStore, 'big1').pastCount).toBeLessThanOrEqual(12);

    const chunk600Kb = 'Q'.repeat(350 * 1024); // ~700 KB UTF-16 bytes each
    for (let n = 0; n < 20; n++) {
      recordHistoryEdit(bigStore, `huge_${n}`, `${n}${chunk600Kb}`, `${n + 1}${chunk600Kb}`, {
        structural: true,
      });
    }
    expect(bigStore.totalBytes).toBeLessThanOrEqual(HISTORY_MAX_BYTES + estimateStringBytes(chunk600Kb));
  });

  it('Raw Markdown mode: 150ms debounce, 800ms history coalescing, and immediate flush on blur, unmount, and note switch', async () => {
    vi.useFakeTimers();
    const emitted: Array<{ id: string; content: string }> = [];

    function RawHarness({ note }: { note: NoteItem }) {
      return (
        <NoteEditor
          note={note}
          allNotes={[note]}
          notebooks={[]}
          attachments={[]}
          focusMode={false}
          readOnlyByDefault={false}
          defaultEditorMode="markdown"
          onToggleFocusMode={() => {}}
          onBackMobile={() => {}}
          onUpdateNote={(id, patch) => {
            if (typeof patch.content === 'string') {
              emitted.push({ id, content: patch.content });
            }
          }}
          onUpdateSettings={() => {}}
          onSoftDeleteNote={() => {}}
          onAddAttachmentMeta={() => {}}
          onRemoveAttachmentMeta={() => {}}
        />
      );
    }

    const note1 = makeSampleNote({ id: 'raw_1', content: 'Init' });
    const note2 = makeSampleNote({ id: 'raw_2', content: 'Second' });

    await act(async () => {
      root = createRoot(container);
      root.render(<RawHarness note={note1} />);
    });

    const getTextarea = () =>
      container.querySelector<HTMLTextAreaElement>(
        'textarea[data-markdown-textarea="true"]'
      )!;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value'
    )!.set!;

    const typeRaw = async (val: string) => {
      await act(async () => {
        const ta = getTextarea();
        setter.call(ta, val);
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      });
    };

    // Rapid typing doesn't emit before 150ms
    await typeRaw('Init1');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    await typeRaw('Init12');
    expect(emitted.length).toBe(0);

    // Emits once after 150ms idle
    await act(async () => {
      await vi.advanceTimersByTimeAsync(160);
    });
    expect(emitted).toEqual([{ id: 'raw_1', content: 'Init12' }]);

    // Continue within 800ms -> coalesces into single undo step
    await typeRaw('Init123');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(160);
    });
    expect(emitted).toEqual([
      { id: 'raw_1', content: 'Init12' },
      { id: 'raw_1', content: 'Init123' },
    ]);

    // Pause >= 800ms -> new undo step
    await act(async () => {
      await vi.advanceTimersByTimeAsync(850);
    });
    await typeRaw('Init1234');
    // Blur flushes immediately without waiting 150ms (React delegates onBlur via focusout)
    await act(async () => {
      getTextarea().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(emitted[emitted.length - 1]).toEqual({
      id: 'raw_1',
      content: 'Init1234',
    });

    // Undo once goes back to 'Init123', twice goes back to 'Init'
    const undoBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Undo"]'
    )!;
    await act(async () => {
      undoBtn.click();
    });
    expect(getTextarea().value).toBe('Init123');
    await act(async () => {
      undoBtn.click();
    });
    expect(getTextarea().value).toBe('Init');

    // Type and immediately switch note -> flushes raw_1 before showing raw_2
    await typeRaw('Init+switch');
    await act(async () => {
      root!.render(<RawHarness note={note2} />);
    });
    expect(emitted[emitted.length - 1]).toEqual({
      id: 'raw_1',
      content: 'Init+switch',
    });
    expect(getTextarea().value).toBe('Second');

    // Type in raw_2 and unmount -> flushes raw_2
    await typeRaw('Second+unmount');
    await act(async () => {
      root!.unmount();
    });
    root = null;
    expect(emitted[emitted.length - 1]).toEqual({
      id: 'raw_2',
      content: 'Second+unmount',
    });
  });

  it('autosave controller beforeFlush flushes uncommitted NoteEditor edits synchronously before saving workspace', async () => {
    vi.useFakeTimers();
    let registeredFlush: (() => void) | null = null;
    const savedBodies: string[] = [];

    const initialWs: JivanlekhWorkspaceData = {
      notes: [makeSampleNote({ id: 'ws_n1', content: 'Saved base' })],
      notebooks: [],
      tags: [],
      shortcuts: [],
      attachments: [],
      conflicts: [],
      settings: {} as JivanlekhWorkspaceData['settings'],
    };

    let wsRef = initialWs;
    const controller = createWorkspaceAutosaveController({
      beforeFlush: () => registeredFlush?.(),
      saveFn: (data) => {
        savedBodies.push(data.notes[0].content);
        return { ok: true, bytesWritten: 128 };
      },
    });

    function AutosaveHarness() {
      const [ws, setWs] = React.useState(initialWs);
      return (
        <NoteEditor
          note={ws.notes[0]}
          allNotes={ws.notes}
          notebooks={[]}
          attachments={[]}
          focusMode={false}
          readOnlyByDefault={false}
          onToggleFocusMode={() => {}}
          onBackMobile={() => {}}
          onRegisterFlush={(fn) => {
            registeredFlush = fn;
          }}
          onUpdateNote={(id, patch) => {
            wsRef = {
              ...wsRef,
              notes: wsRef.notes.map((n) =>
                n.id === id
                  ? { ...n, ...patch, updatedAt: new Date().toISOString() }
                  : n
              ),
            };
            controller.schedule(wsRef);
            setWs(wsRef);
          }}
          onUpdateSettings={() => {}}
          onSoftDeleteNote={() => {}}
          onAddAttachmentMeta={() => {}}
          onRemoveAttachmentMeta={() => {}}
        />
      );
    }

    await act(async () => {
      root = createRoot(container);
      root.render(<AutosaveHarness />);
      await vi.advanceTimersByTimeAsync(50);
    });

    const el = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      el.focus();
      el.click();
      el.textContent = 'Saved base + unsaved flush';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(savedBodies).toEqual([]);

    await act(async () => {
      controller.flush();
    });
    expect(savedBodies).toEqual(['Saved base + unsaved flush']);
  });
});
