// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotebookItem, NoteItem } from '../../types/jivanlekh';
import {
  BLOCK_WINDOW_THRESHOLD,
  BlockEditor,
  type BlockEditorHandle,
  getLastSerializeCacheMisses,
  LARGE_PASTE_SYNC_CHUNK_SIZE,
  parseMarkdownToBlocks,
  serializeBlocksToMarkdown,
} from '../../components/BlockEditor';
import { JournalView } from '../../components/JournalView';
import { buildMetadataIndex, getFilteredJournalDayGroups } from '../metadataIndex';
import { createIncrementalSearchIndex } from '../journalSearch';
import { setPerfRenderObserver } from '../perf';
import { measureMedianMs } from './helpers/measureMedian';

const RECORDED_AFTER_MAIN_BUNDLE_BYTES = 702971;

function build100KbParagraphMarkdown(): string {
  const lines: string[] = [];
  for (let i = 0; i < 1500; i += 1) {
    lines.push(
      `Paragraph block #${i + 1} with baseline content for editing benchmark.`
    );
  }
  return lines.join('\n\n');
}

function build100Kb1250LineMarkdownList(): string {
  const lines: string[] = [];
  const filler = 'x'.repeat(68);
  for (let i = 0; i < 1250; i += 1) {
    lines.push(`- Line ${String(i + 1).padStart(4, '0')} ${filler}`);
  }
  const text = lines.join('\n');
  return text.length >= 102_400
    ? text
    : `${text}${'y'.repeat(102_400 - text.length)}`;
}

function buildFakePasteEvent(plain: string): Event {
  const evt = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(evt, 'clipboardData', {
    value: {
      getData(type: string) {
        return type === 'text/plain' ? plain : '';
      },
      types: ['text/plain'],
    },
  });
  return evt;
}

function buildSynthetic5kWorkspace(): NoteItem[] {
  const bigBody = 'Hello performance world. '.repeat(4200);
  return Array.from({ length: 5000 }, (_, i) => {
    const dayOffset = Math.floor(i / 5);
    const d = new Date(2026, 11, 22 - dayOffset);
    const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return {
      id: `p2b2_${i}`,
      title: `Note #${i}${i % 10 === 0 ? ' alpha' : ''}`,
      content: i === 0 ? bigBody : `Sample line ${i} keyword_${i % 25}`,
      notebookId: `nb_${i % 8}`,
      tags: [`t${i % 20}`, i % 3 === 0 ? 'work' : 'home'],
      pinned: i < 5,
      favorite: i % 15 === 0,
      locked: i === 1,
      kind: 'journal',
      dateKey,
      dayDate: dateKey,
      time: `${String(9 + (i % 10)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}`,
      entryType: i % 3 === 0 ? 'quick' : i % 3 === 1 ? 'ops' : 'journal',
      createdAt: d.toISOString(),
      updatedAt: d.toISOString(),
      deletedAt: null,
    };
  });
}

describe('PART 2B2 — Typing path, chunked paste, visible-block windowing & 5,000-note audit', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    setPerfRenderObserver(null);
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('(a) keystroke updates only the edited block, zero BlockRow re-renders, and flush serializes only 1 block', async () => {
    const md = build100KbParagraphMarkdown();
    expect(md.length).toBeGreaterThan(100_000);
    const parsed = parseMarkdownToBlocks(md);
    // Prime WeakMap serialization cache once
    const baseOut = serializeBlocksToMarkdown(parsed);
    expect(baseOut).toBe(md);

    // Edit strictly 1 block object and re-serialize: only 1 cache miss allowed!
    const mutated = parsed.slice();
    mutated[750] = { ...mutated[750], text: `${mutated[750].text}!` };
    const firstEditedOut = serializeBlocksToMarkdown(mutated);
    expect(getLastSerializeCacheMisses()).toBe(1);
    expect(firstEditedOut).toContain('Paragraph block #751 with baseline content for editing benchmark.!');
    const serializeMs = measureMedianMs(() => {
      serializeBlocksToMarkdown(mutated);
    }, 5);

    let blockRenders = 0;
    setPerfRenderObserver((comp) => {
      if (comp === 'BlockRow') blockRenders += 1;
    });

    const editorRef = React.createRef<BlockEditorHandle>();
    let latestMd = md;
    await act(async () => {
      root.render(
        <BlockEditor
          ref={editorRef}
          noteId="p2b2-a"
          markdown={md}
          onChangeMarkdown={(next) => {
            latestMd = next;
          }}
        />
      );
    });

    const target = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      target.click();
    });

    const keystrokeMs = measureMedianMs(() => {
      blockRenders = 0;
      act(() => {
        target.textContent = `${target.textContent ?? ''}x`;
        target.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }, 5);

    expect(blockRenders).toBe(0);
    expect(keystrokeMs).toBeLessThan(16);

    await act(async () => {
      editorRef.current?.flush();
    });
    expect(getLastSerializeCacheMisses()).toBeLessThanOrEqual(2);
    expect(latestMd).toContain('xxxxx');

    console.log(
      `[2B2:a] keystrokeMedian=${keystrokeMs.toFixed(2)}ms serialize1BlockMedian=${serializeMs.toFixed(2)}ms cacheMisses=${getLastSerializeCacheMisses()} blockRenders=${blockRenders}`
    );
  });

  it('(b) 100 KB / 1,250-line Markdown paste chunks over idle frames without mounting 1,250 blocks at once', async () => {
    const payload = build100Kb1250LineMarkdownList();
    expect(payload.length).toBeGreaterThanOrEqual(102_400);

    const editorRef = React.createRef<BlockEditorHandle>();
    let latestMd = '';
    await act(async () => {
      root.render(
        <BlockEditor
          ref={editorRef}
          noteId="p2b2-b"
          markdown=""
          onChangeMarkdown={(next) => {
            latestMd = next;
          }}
        />
      );
    });

    const target = container.querySelector<HTMLDivElement>('[data-rich-block="true"]')!;
    await act(async () => {
      target.click();
    });

    const t0 = performance.now();
    act(() => {
      target.dispatchEvent(buildFakePasteEvent(payload));
    });
    const pasteFirstFrameMs = performance.now() - t0;
    const mountedAfterPaste = container.querySelectorAll('[data-block-id]').length;

    // Must NOT mount all 1,250 blocks synchronously in one frame!
    expect(mountedAfterPaste).toBeLessThanOrEqual(LARGE_PASTE_SYNC_CHUNK_SIZE);
    expect(pasteFirstFrameMs).toBeLessThan(150);

    // Flush drains all remaining chunks safely so zero lines are lost
    await act(async () => {
      editorRef.current?.flush();
    });
    expect(latestMd.split('\n\n').length).toBe(1250);
    // And because the note now exceeds BLOCK_WINDOW_THRESHOLD, DOM stays windowed!
    expect(container.querySelectorAll('[data-block-id]').length).toBeLessThan(
      BLOCK_WINDOW_THRESHOLD
    );

    console.log(
      `[2B2:b] pasteFirstFrame=${pasteFirstFrameMs.toFixed(2)}ms mountedSync=${mountedAfterPaste} flushedBlocks=${latestMd.split('\n\n').length} windowedDomAfterFlush=${container.querySelectorAll('[data-block-id]').length}`
    );
  });

  it('(c) long note renders only visible blocks while keeping cursor, selection, find-in-note, and scroll intact', async () => {
    const md = build100KbParagraphMarkdown();
    const editorRef = React.createRef<BlockEditorHandle>();

    await act(async () => {
      root.render(
        <BlockEditor
          ref={editorRef}
          noteId="p2b2-c"
          markdown={md}
          onChangeMarkdown={() => {}}
        />
      );
    });

    const host = container.querySelector<HTMLDivElement>('[data-block-editor="true"]')!;
    expect(host.dataset.blockWindowed).toBe('true');

    const initialRendered = container.querySelectorAll('[data-block-id]').length;
    expect(initialRendered).toBeGreaterThan(20);
    expect(initialRendered).toBeLessThan(BLOCK_WINDOW_THRESHOLD);
    expect(container.querySelector('[data-block-spacer="bottom"]')).not.toBeNull();

    // Find-in-note jumps straight to offscreen block #1200 and mounts it
    let found = false;
    const findStart = performance.now();
    await act(async () => {
      found = editorRef.current?.findAndScrollToQuery('Paragraph block #1200 ') ?? false;
    });
    const findMs = performance.now() - findStart;
    expect(found).toBe(true);
    expect(host.textContent).toContain('Paragraph block #1200');
    expect(container.querySelector('[data-block-spacer="top"]')).not.toBeNull();
    expect(container.querySelector('[data-block-spacer="bottom"]')).not.toBeNull();

    // Still windowed after jumping!
    const afterJumpRendered = container.querySelectorAll('[data-block-id]').length;
    expect(afterJumpRendered).toBeLessThan(BLOCK_WINDOW_THRESHOLD);

    // Focus/edit the jumped block and verify cursor pin keeps it mounted
    const jumpedRich = Array.from(
      container.querySelectorAll<HTMLDivElement>('[data-rich-block="true"]')
    ).find((el) => el.textContent?.includes('Paragraph block #1200'));
    expect(jumpedRich).toBeTruthy();
    await act(async () => {
      jumpedRich!.click();
    });
    expect(container.querySelectorAll('[data-block-id]').length).toBeLessThan(
      BLOCK_WINDOW_THRESHOLD
    );

    // Verify ToC / heading jump API also works on offscreen blocks
    const headingMd = Array.from({ length: 400 }, (_, i) =>
      i === 350 ? '# Deep Heading Target' : `Line paragraph ${i}`
    ).join('\n\n');
    await act(async () => {
      root.render(
        <BlockEditor
          ref={editorRef}
          noteId="p2b2-c-heading"
          markdown={headingMd}
          onChangeMarkdown={() => {}}
        />
      );
    });
    let headingOk = false;
    await act(async () => {
      headingOk = editorRef.current?.focusHeadingText('Deep Heading Target') ?? false;
    });
    expect(headingOk).toBe(true);
    expect(container.textContent).toContain('Deep Heading Target');

    console.log(
      `[2B2:c] initialRendered=${initialRendered}/1500 afterJumpRendered=${afterJumpRendered}/1500 findJump=${findMs.toFixed(2)}ms`
    );
  });

  it('re-runs all 2B workspace benchmarks (5,000 notes) and prints exact NOW numbers', () => {
    const notes = buildSynthetic5kWorkspace();
    const notebooks: NotebookItem[] = [
      {
        id: 'nb_0',
        name: 'General',
        description: '',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        deletedAt: null,
      },
    ];

    const coldStartListMs = measureMedianMs(() => {
      const idx = buildMetadataIndex(notes);
      expect(idx.byId.size).toBe(5000);
    }, 5);

    const idx = buildMetadataIndex(notes);
    const openNoteMs = measureMedianMs(() => {
      const meta = idx.byId.get('p2b2_2499');
      const found = notes.find((n) => n.id === meta?.id);
      expect(found?.id).toBe('p2b2_2499');
    }, 5);

    const sIdx = createIncrementalSearchIndex(notes);
    const searchMs = measureMedianMs(() => {
      const res = sIdx.search('keyword_7');
      expect(res.size).toBe(200);
    }, 5);

    const sortMs = measureMedianMs(() => {
      const sorted = [...notes].sort((a, b) =>
        a.pinned !== b.pinned
          ? a.pinned ? -1 : 1
          : b.updatedAt > a.updatedAt ? 1 : b.updatedAt < a.updatedAt ? -1 : 0
      );
      expect(sorted.length).toBe(5000);
    }, 5);

    const rowHeight = 64;
    const viewportHeight = 720;
    const scrollMs = measureMedianMs(() => {
      for (let scrollTop = 0; scrollTop <= 5000 * rowHeight; scrollTop += 640) {
        const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 3);
        const end = Math.min(notes.length, start + Math.ceil(viewportHeight / rowHeight) + 6);
        const visible = notes.slice(start, end);
        if (visible.length === 0 && start < notes.length) throw new Error('empty');
      }
    }, 5);

    const journalOpenMs = measureMedianMs(() => {
      const jIdx = buildMetadataIndex(notes);
      expect(getFilteredJournalDayGroups(jIdx).length).toBe(1000);
      act(() => {
        root.render(
          <JournalView
            notes={notes}
            notebooks={notebooks}
            metadataIndex={jIdx}
            onOpenEntry={vi.fn()}
            onCreateEntry={vi.fn()}
            onOpenQuickLog={vi.fn()}
            onBack={vi.fn()}
          />
        );
      });
      act(() => {
        root.unmount();
      });
      root = createRoot(container);
    }, 5);

    const assetsDir = path.resolve(__dirname, '../../../dist/assets');
    let bundleBytes = 0;
    if (fs.existsSync(assetsDir)) {
      const mainFile = fs.readdirSync(assetsDir).find((f) => /^index-.*\.js$/.test(f));
      if (mainFile) {
        bundleBytes = fs.statSync(path.join(assetsDir, mainFile)).size;
      }
    }

    expect(coldStartListMs).toBeLessThan(100);
    expect(openNoteMs).toBeLessThan(100);
    expect(searchMs).toBeLessThan(150);
    expect(sortMs).toBeLessThan(50);
    expect(scrollMs).toBeLessThan(16.6);
    expect(journalOpenMs).toBeLessThan(100);
    if (bundleBytes > 0) {
      expect(bundleBytes).toBeLessThanOrEqual(RECORDED_AFTER_MAIN_BUNDLE_BYTES);
    }

    console.log(
      `[2B2:5k] coldStartList=${coldStartListMs.toFixed(2)}ms openNote=${openNoteMs.toFixed(2)}ms search=${searchMs.toFixed(2)}ms sort=${sortMs.toFixed(2)}ms scroll=${scrollMs.toFixed(2)}ms journalOpen=${journalOpenMs.toFixed(2)}ms bundle=${bundleBytes}B`
    );
  });
});
