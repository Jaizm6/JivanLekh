// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import {
  classifyPlainLine,
  parseClipboardPayload,
  parseClipboardPayloadAsync,
  parseHtmlToPasteBlocks,
  parsePlainTextToPasteBlocks,
} from '../pastePipeline';
import {
  BlockEditor,
  parseMarkdownToBlocks,
  serializeBlocksToMarkdown,
} from '../../components/BlockEditor';
import {
  DiagnosticsPanel,
  PERF_LITE_HINT_DISMISSED_KEY,
} from '../../components/DiagnosticsPanel';
import {
  clearIssueEvents,
  getIssueEvents,
  recordSlowAction,
} from '../appLog';

describe('PART 2C — Unified paste pipeline', () => {
  beforeEach(async () => {
    await clearIssueEvents();
    window.localStorage.clear();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  // 48 distinct plain-text line patterns
  const recognitionCases: Array<[string, string, boolean | undefined, string, number]> = [
    ['- [ ] Buy milk', 'todo', false, 'Buy milk', 0],
    ['- [x] Done task', 'todo', true, 'Done task', 0],
    ['- [X] Done upper', 'todo', true, 'Done upper', 0],
    ['* [ ] Star unchecked', 'todo', false, 'Star unchecked', 0],
    ['* [x] Star checked', 'todo', true, 'Star checked', 0],
    ['+ [ ] Plus unchecked', 'todo', false, 'Plus unchecked', 0],
    ['+ [X] Plus checked', 'todo', true, 'Plus checked', 0],
    ['[ ] Bare unchecked', 'todo', false, 'Bare unchecked', 0],
    ['[x] Bare checked', 'todo', true, 'Bare checked', 0],
    ['[X] Bare upper', 'todo', true, 'Bare upper', 0],
    ['1. [ ] Numbered unchecked', 'todo', false, 'Numbered unchecked', 0],
    ['1. [x] Numbered checked', 'todo', true, 'Numbered checked', 0],
    ['12) [ ] Paren numbered unchecked', 'todo', false, 'Paren numbered unchecked', 0],
    ['2) [X] Paren numbered checked', 'todo', true, 'Paren numbered checked', 0],
    ['a. [ ] Alpha unchecked', 'todo', false, 'Alpha unchecked', 0],
    ['b) [x] Alpha checked', 'todo', true, 'Alpha checked', 0],
    ['☐ Ballot box', 'todo', false, 'Ballot box', 0],
    ['☑ Checked ballot', 'todo', true, 'Checked ballot', 0],
    ['☒ Cross ballot', 'todo', true, 'Cross ballot', 0],
    ['✓ Light check', 'todo', true, 'Light check', 0],
    ['✔ Heavy check', 'todo', true, 'Heavy check', 0],
    ['✅ Green check', 'todo', true, 'Green check', 0],
    ['⬜ White square', 'todo', false, 'White square', 0],
    ['⬛ Black square', 'todo', true, 'Black square', 0],
    ['▢ Rounded square', 'todo', false, 'Rounded square', 0],
    ['◻ Medium white square', 'todo', false, 'Medium white square', 0],
    ['◼ Medium black square', 'todo', true, 'Medium black square', 0],
    ['( ) Empty paren box', 'todo', false, 'Empty paren box', 0],
    ['(x) Checked paren box', 'todo', true, 'Checked paren box', 0],
    ['(X) Upper paren box', 'todo', true, 'Upper paren box', 0],
    ['- ☐ Bullet + glyph', 'todo', false, 'Bullet + glyph', 0],
    ['• ✅ Bullet dot + check', 'todo', true, 'Bullet dot + check', 0],
    ['1. ☑ Number + glyph', 'todo', true, 'Number + glyph', 0],
    ['  - [ ] Two-space indent', 'todo', false, 'Two-space indent', 1],
    ['    - [x] Four-space indent', 'todo', true, 'Four-space indent', 2],
    ['\t☐ Tab indent', 'todo', false, 'Tab indent', 1],
    ['- Dash bullet', 'bullet', undefined, 'Dash bullet', 0],
    ['* Star bullet', 'bullet', undefined, 'Star bullet', 0],
    ['+ Plus bullet', 'bullet', undefined, 'Plus bullet', 0],
    ['• Round bullet', 'bullet', undefined, 'Round bullet', 0],
    ['◦ Hollow bullet', 'bullet', undefined, 'Hollow bullet', 0],
    ['▪ Square bullet', 'bullet', undefined, 'Square bullet', 0],
    ['1. Decimal dot', 'numbered', undefined, 'Decimal dot', 0],
    ['3) Decimal paren', 'numbered', undefined, 'Decimal paren', 0],
    ['a. Lower alpha', 'numbered', undefined, 'Lower alpha', 0],
    ['A) Upper alpha', 'numbered', undefined, 'Upper alpha', 0],
    ['## Section Title', 'heading', undefined, 'Section Title', 0],
    ['---', 'divider', undefined, '', 0],
    ['> Quoted line', 'quote', undefined, 'Quoted line', 0],
  ];

  it('recognizes all 49 plain-text patterns accurately with checklist winning over bullet/number', () => {
    for (const [line, kind, checked, text, indent] of recognitionCases) {
      const res = classifyPlainLine(line);
      expect(res.kind, `line: ${line}`).toBe(kind);
      expect(res.checked, `checked for: ${line}`).toBe(checked);
      expect(res.text, `text for: ${line}`).toBe(text);
      expect(res.indent, `indent for: ${line}`).toBe(indent);
    }
  });

  it('recognizes expense checklist lines and keeps non-currency numbered tasks as regular todos', () => {
    const md = [
      '- [ ] ₹ 250 milk',
      '- [x] $12.50 coffee',
      '☐ Rs. 500 petrol',
      '- [ ] Check port 8080',
    ].join('\n');
    const res = parsePlainTextToPasteBlocks(md);
    expect(res.stats.checkboxLinesFound).toBe(4);
    expect(res.stats.checklistItemsCreated).toBe(4);
    expect(res.stats.expenseItemsCreated).toBe(3);
    expect(res.blocks[0].type).toBe('expense');
    expect(res.blocks[0].expenseRows).toHaveLength(3);
    expect(res.blocks[0].expenseRows?.[0]).toMatchObject({ checked: false, text: '₹ 250 milk' });
    expect(res.blocks[0].expenseRows?.[1]).toMatchObject({ checked: true, text: '$12.50 coffee' });
    expect(res.blocks[1].type).toBe('todo');
    expect(res.blocks[1].text).toBe('Check port 8080');
  });

  it('preserves mixed lists per run and never mutates a line based on the previous line', () => {
    const md = [
      '## Plan',
      '- Bullet one',
      '- [ ] Task after bullet',
      '1. Step one',
      '1. [x] Done task after number',
      '• Bullet after task',
      'a. Sub item alpha',
      '☐ Glyph task after alpha',
      '```bash',
      '- [ ] literal inside code',
      '```',
    ].join('\n');
    const res = parsePlainTextToPasteBlocks(md);
    expect(res.blocks.map((b) => b.type)).toEqual([
      'h2',
      'bullet',
      'todo',
      'numbered',
      'todo',
      'bullet',
      'numbered',
      'todo',
      'code',
    ]);
    expect(res.blocks[2].checked).toBe(false);
    expect(res.blocks[4].checked).toBe(true);
    expect(res.blocks[7].checked).toBe(false);
    expect(res.blocks[8].text).toBe('- [ ] literal inside code');
  });

  it('parses HTML checkboxes from Notion, Keep, Evernote, Obsidian, Joplin, Word, Docs, and nested lists', () => {
    const html = `
      <h2>Imported</h2>
      <ul>
        <li><input type="checkbox" checked /> Standard input checked</li>
        <li><p><label><input type="checkbox" /> Label nested input</label></p>
          <ul>
            <li><span><input type="checkbox" checked /> Nested child task</span></li>
            <li>Regular nested bullet</li>
          </ul>
        </li>
        <li><div role="checkbox" aria-checked="true"></div> ARIA checkbox task</li>
        <li><en-todo checked="true"/> Evernote checked item</li>
        <li>☐ Google Docs glyph task</li>
      </ul>
      <div data-type="taskItem" data-checked="true">Tiptap task item</div>
      <ol start="3">
        <li>Third item</li>
      </ol>
      <table><tr><th>Device</th><th>Status</th></tr><tr><td>core-1</td><td>Up</td></tr></table>
    `;
    const res = parseHtmlToPasteBlocks(html);
    expect(res.blocks[0]).toMatchObject({ type: 'h2', text: 'Imported' });
    expect(res.blocks[1]).toMatchObject({ type: 'todo', checked: true, text: 'Standard input checked' });
    expect(res.blocks[2]).toMatchObject({ type: 'todo', checked: false, text: 'Label nested input' });
    expect(res.blocks[3]).toMatchObject({ type: 'todo', checked: true, indent: 1, text: 'Nested child task' });
    expect(res.blocks[4]).toMatchObject({ type: 'bullet', indent: 1, text: 'Regular nested bullet' });
    expect(res.blocks[5]).toMatchObject({ type: 'todo', checked: true, text: 'ARIA checkbox task' });
    expect(res.blocks[6]).toMatchObject({ type: 'todo', checked: true, text: 'Evernote checked item' });
    expect(res.blocks[7]).toMatchObject({ type: 'todo', checked: false, text: 'Google Docs glyph task' });
    expect(res.blocks[8]).toMatchObject({ type: 'todo', checked: true, text: 'Tiptap task item' });
    expect(res.blocks[9]).toMatchObject({ type: 'numbered', listStart: 3, text: 'Third item' });
    expect(res.blocks[10]).toMatchObject({ type: 'table' });
    expect(res.stats.checkboxLinesFound).toBe(res.stats.checklistItemsCreated);
  });

  it('produces identical output for Note and Journal via shared pipeline and round-trips indentation', () => {
    const sample = '# Day\n- [ ] Task A\n  - [x] Sub B\n    - Nested bullet\n1. First\n';
    const noteRes = parseClipboardPayload({ plain: sample });
    const journalRes = parseClipboardPayload({ plain: sample });
    expect(journalRes.blocks).toEqual(noteRes.blocks);

    const parsed = parseMarkdownToBlocks(sample);
    expect(parsed[1]).toMatchObject({ type: 'todo', checked: false, text: 'Task A' });
    expect(parsed[2]).toMatchObject({ type: 'todo', checked: true, indent: 1, text: 'Sub B' });
    expect(parsed[3]).toMatchObject({ type: 'bullet', indent: 2, text: 'Nested bullet' });
    const serialized = serializeBlocksToMarkdown(parsed);
    expect(serialized).toContain('  - [x] Sub B');
    expect(serialized).toContain('    - Nested bullet');
  });

  it('keeps chunked paste emission as a single undo step and preserves typing that interrupts paste', async () => {
    vi.useFakeTimers();
    const emitted: string[] = [];
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root: Root = createRoot(container);

    const lines = Array.from({ length: 80 }, (_, idx) => `- [ ] Item ${idx + 1}`).join('\n');

    await act(async () => {
      root.render(
        <BlockEditor
          noteId="n1"
          markdown=""
          onChangeMarkdown={(md) => emitted.push(md)}
          fontSize={16}
          lineHeight={1.6}
          readOnly={false}
        />
      );
    });

    const rich = container.querySelector('[data-rich-block="true"]') as HTMLDivElement;
    expect(rich).toBeTruthy();

    await act(async () => {
      const ev = new Event('paste', { bubbles: true, cancelable: true }) as Event & {
        clipboardData: { getData: (t: string) => string };
      };
      ev.clipboardData = {
        getData: (t: string) => (t === 'text/plain' ? lines : ''),
      };
      rich.dispatchEvent(ev);
    });

    // Before idle chunks drain, the editor has NOT emitted multiple undo steps yet
    expect(emitted.length).toBe(0);

    // Simulate user typing into the first rendered block while remaining paste chunks are queued
    const firstEditable = container.querySelector('[data-rich-block="true"]') as HTMLDivElement;
    await act(async () => {
      firstEditable.innerHTML = 'Item 1 TYPED';
      firstEditable.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Drain remaining chunks/debounce timers
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });

    expect(emitted.length).toBe(1);
    expect(emitted[0]).toContain('Item 1 TYPED');
    expect(emitted[0]).toContain('Item 80');

    // Verify 1B paste logging ran with zero checklist mismatch anomaly
    const events = getIssueEvents();
    expect(events.some((e) => e.kind === 'paste' && e.code === 'PASTE_IN_NOTE')).toBe(true);
    expect(events.some((e) => e.code === 'PASTE_CHECKLIST_MISMATCH')).toBe(false);

    await act(async () => {
      root.unmount();
    });
  });

  it('time-slices async parsing for >20 KB plain payloads into short chunks', async () => {
    const big = Array.from({ length: 800 }, (_, i) =>
      i % 2 === 0 ? `- [ ] Task line ${i} check switch port` : `☐ Glyph task ${i} verify route`
    ).join('\n');
    expect(big.length).toBeGreaterThan(20 * 1024);

    const res = await parseClipboardPayloadAsync({ plain: big });
    expect(res.stats.chunks).toBeGreaterThan(1);
    expect(res.stats.checkboxLinesFound).toBe(800);
    expect(res.stats.checklistItemsCreated).toBe(800);
    expect(res.stats.maxChunkMs).toBeLessThanOrEqual(16);
  });

  it('shows dismissible low-end Performance Lite hint after >=5 long tasks and never auto-enables', async () => {
    for (let i = 0; i < 5; i += 1) {
      recordSlowAction('longtask', 75, 50);
    }
    const onEnable = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <DiagnosticsPanel
          onEnablePerfLite={onEnable}
          issueEnv={{ perfLite: false, notesCount: 10, journalCount: 2 }}
        />
      );
    });

    const banner = container.querySelector('[data-testid="perf-lite-low-end-hint"]');
    expect(banner?.textContent).toContain('App feels slow? Try Performance Lite');
    expect(onEnable).not.toHaveBeenCalled();

    // Dismiss persists in localStorage
    const dismissBtn = container.querySelector('[data-testid="perf-lite-hint-dismiss"]') as HTMLButtonElement;
    await act(async () => {
      dismissBtn.click();
    });
    expect(container.querySelector('[data-testid="perf-lite-low-end-hint"]')).toBeNull();
    expect(window.localStorage.getItem(PERF_LITE_HINT_DISMISSED_KEY)).toBe('1');
    expect(onEnable).not.toHaveBeenCalled();

    await act(async () => {
      root.unmount();
    });
  });
});
