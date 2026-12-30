import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import {
  computeImportedNoteHash,
  parseImportFilesForProvider,
  previewImportedNotesRepair,
  sanitizeImportedMarkdown,
} from '../notesImporter';
import { NotesImporterPanel } from '../../components/NotesImporterPanel';
import type { NoteItem } from '../../types/jivanlekh';

function makeFile(content: string | Uint8Array, name: string, type = 'application/octet-stream'): File {
  const bytes =
    typeof content === 'string'
      ? new TextEncoder().encode(content)
      : new Uint8Array(content);
  const file = new File([bytes], name, { type });
  if (typeof file.text !== 'function') {
    Object.defineProperty(file, 'text', {
      value: async () => new TextDecoder().decode(bytes),
    });
  }
  if (typeof file.arrayBuffer !== 'function') {
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    });
  }
  return file;
}

function writeTarString(buf: Uint8Array, offset: number, length: number, value: string): void {
  const encoded = new TextEncoder().encode(value);
  for (let i = 0; i < length && i < encoded.length; i++) {
    buf[offset + i] = encoded[i];
  }
}

function buildTarArchive(entries: Array<{ name: string; content: string | Uint8Array }>): Uint8Array {
  const enc = new TextEncoder();
  const blocks: Uint8Array[] = [];
  for (const entry of entries) {
    const data = typeof entry.content === 'string' ? enc.encode(entry.content) : entry.content;
    const header = new Uint8Array(512);
    writeTarString(header, 0, 100, entry.name);
    writeTarString(header, 100, 8, '0000644\0');
    writeTarString(header, 108, 8, '0000000\0');
    writeTarString(header, 116, 8, '0000000\0');
    writeTarString(header, 124, 12, `${data.byteLength.toString(8).padStart(11, '0')}\0`);
    writeTarString(header, 136, 12, `${Math.floor(Date.now() / 1000).toString(8).padStart(11, '0')}\0`);
    header.fill(0x20, 148, 156);
    header[156] = '0'.charCodeAt(0);
    writeTarString(header, 257, 6, 'ustar\0');
    writeTarString(header, 263, 2, '00');
    let checksum = 0;
    for (let i = 0; i < 512; i++) checksum += header[i];
    writeTarString(header, 148, 8, `${checksum.toString(8).padStart(6, '0')}\0 `);
    blocks.push(header);
    if (data.byteLength > 0) {
      const pad = (512 - (data.byteLength % 512)) % 512;
      const body = new Uint8Array(data.byteLength + pad);
      body.set(data, 0);
      blocks.push(body);
    }
  }
  blocks.push(new Uint8Array(1024));
  const totalLen = blocks.reduce((acc, b) => acc + b.byteLength, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const b of blocks) {
    out.set(b, pos);
    pos += b.byteLength;
  }
  return out;
}

describe('IMPORT-2 — HTML inside Markdown, Joplin :/id note links, and Repair imported notes', () => {
  let host: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = null;
    }
    if (host) {
      host.remove();
      host = null;
    }
  });

  it('1. Converts messy Joplin HTML table wrapper, lists, headings, images, strips style/class/data-*/js*/script, preserves code blocks, and cleans stray escapes', () => {
    const messy = [
      '1\\. First numbered item',
      '2\\) Second paren item',
      '',
      '<div class="joplin-table-wrapper" style="overflow-x:auto" data-joplin="1" jsaction="click:evil">',
      '  <script>alert("xss")</script>',
      '  <table class="table" style="border-collapse:collapse" data-rows="3">',
      '    <thead>',
      '      <tr><th style="width:40%"><strong>Header A</strong></th><th>Header B</th><th>Header C</th></tr>',
      '    </thead>',
      '    <tbody>',
      '      <tr>',
      '        <td rowspan="2" data-cell="1"><b>Merged</b><br/>Line 2</td>',
      '        <td><i>Italic</i> &amp; <a href="https://example.com" class="ext" data-track="1">Link</a></td>',
      '        <td><code>x|y</code></td>',
      '      </tr>',
      '      <tr>',
      '        <td colspan="2" style="color:red">Span Two Cols</td>',
      '      </tr>',
      '    </tbody>',
      '  </table>',
      '</div>',
      '',
      '<h2 class="sec" data-id="h2">HTML Section</h2>',
      '<ul class="list"><li style="margin:0">Item <b>One</b></li><li>Item <i>Two</i></li></ul>',
      '<img src="https://example.com/pic.png" alt="Diagram" class="pic" style="max-width:100%" data-x="1" jsname="img" onerror="steal()" />',
      '',
      '```html',
      '<div class="keep-in-code" data-raw="1" style="color:blue">1\\. Keep literal HTML</div>',
      '```',
      '',
      'Inline code stays untouched: `<span class="keep">1\\.</span>`.',
    ].join('\n');

    const out = sanitizeImportedMarkdown(messy);

    // Stray escapes fixed outside code
    expect(out).toContain('1. First numbered item');
    expect(out).toContain('2) Second paren item');
    expect(out).not.toContain('1\\. First');

    // Messy wrapper & attributes & script gone
    expect(out).not.toContain('joplin-table-wrapper');
    expect(out).not.toContain('<table');
    expect(out).not.toContain('<script');
    expect(out).not.toContain('alert(');
    expect(out).not.toContain('jsaction=');
    expect(out).not.toContain('jsname=');
    expect(out).not.toContain('onerror=');
    expect(out).not.toContain('data-joplin=');
    expect(out).not.toContain('data-track=');
    expect(out).not.toContain('overflow-x:auto');
    expect(out).not.toContain('border-collapse');

    // Converted GFM table with bold, italic, line break, link, escaped pipe, and aligned merged cells
    expect(out).toContain('| **Header A** | Header B | Header C |');
    expect(out).toContain('| --- | --- | --- |');
    expect(out).toContain('| **Merged**<br>Line 2 | *Italic* & [Link](https://example.com) | `x\\|y` |');
    expect(out).toContain('|  | Span Two Cols |  |');

    // Headings, lists, images converted cleanly
    expect(out).toContain('## HTML Section');
    expect(out).toContain('- Item **One**');
    expect(out).toContain('- Item *Two*');
    expect(out).toContain('![Diagram](https://example.com/pic.png)');

    // Code blocks & inline code untouched
    expect(out).toContain('<div class="keep-in-code" data-raw="1" style="color:blue">1\\. Keep literal HTML</div>');
    expect(out).toContain('`<span class="keep">1\\.</span>`');
  });

  it('2. Joplin .jex resolves :/id note links (type_ 1) to working note:// links with backlinks and reports only truly missing IDs', async () => {
    const idA = '11111111111111111111111111111111';
    const idB = '22222222222222222222222222222222';
    const idMissing = 'deadbeefdeadbeefdeadbeefdeadbeef';

    const tar = buildTarArchive([
      {
        name: `${idA}.md`,
        content: [
          'Index Note',
          '',
          `1\\. Check [Project Plan](:/${idB})`,
          `Anchor link: [Timeline](:/${idB}#timeline)`,
          `<div class="joplin-table-wrapper"><table><tr><th>Ref</th><th>Status</th></tr><tr><td><a href=":/${idB}">HTML Note Link</a></td><td>OK</td></tr></table></div>`,
          `Broken link: [Ghost](:/${idMissing})`,
          '',
          `id: ${idA}`,
          'type_: 1',
        ].join('\n'),
      },
      {
        name: `${idB}.md`,
        content: [
          'Project Plan',
          '',
          'Details live here.',
          '',
          `id: ${idB}`,
          'type_: 1',
        ].join('\n'),
      },
    ]);

    const res = await parseImportFilesForProvider('jex_archive', [
      makeFile(tar, 'linked.jex', 'application/x-tar'),
    ]);

    expect(res.notes).toHaveLength(2);
    const noteA = res.notes.find((n) => n.title === 'Index Note')!;
    const noteB = res.notes.find((n) => n.title === 'Project Plan')!;
    expect(noteB.plannedId).toBeDefined();
    expect(noteA.content).toContain(`1. Check [Project Plan](note://${noteB.plannedId})`);
    expect(noteA.content).toContain(`[Timeline](note://${noteB.plannedId}#timeline)`);
    expect(noteA.content).toContain(`| [HTML Note Link](note://${noteB.plannedId}) | OK |`);
    expect(noteA.content).not.toContain('joplin-table-wrapper');
    expect(noteA.content).toContain('[Missing resource: Ghost]');

    // Backlink regex check (same pattern as NoteEditor backlinkNotes)
    expect(noteA.content.includes(`note://${noteB.plannedId}`)).toBe(true);

    // Only the truly missing ID is reported — NOT note B
    expect(res.counts.missingMedia).toBe(1);
    expect(res.warnings.some((w) => w.includes('Ghost'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('Project Plan'))).toBe(false);
  });

  it('3. Applies the same HTML-in-Markdown cleanup & stray escape removal to other importers (Markdown, Notion, Keep)', async () => {
    const mdRes = await parseImportFilesForProvider('markdown', [
      makeFile(
        '# Other\n\n1\\. Step\n\n<div class="wrap" style="color:red"><table><tr><th>K</th><th>V</th></tr><tr><td>A</td><td>B</td></tr></table></div>',
        'other.md',
        'text/markdown'
      ),
    ]);
    expect(mdRes.notes[0].content).toContain('1. Step');
    expect(mdRes.notes[0].content).toContain('| K | V |');
    expect(mdRes.notes[0].content).not.toContain('<table');

    const notionZip = new JSZip();
    notionZip.file(
      'Work 0123456789abcdef0123456789abcdef/Page a1b2c3d4e5f60718293a4b5c6d7e8f90.md',
      '2\\. Item\n\n<p class="x" data-y="2"><b>Hello</b></p>'
    );
    const notionRes = await parseImportFilesForProvider('pages_archive', [
      makeFile(await notionZip.generateAsync({ type: 'uint8array' }), 'notion.zip', 'application/zip'),
    ]);
    expect(notionRes.notes[0].content).toContain('2. Item');
    expect(notionRes.notes[0].content).toContain('**Hello**');
    expect(notionRes.notes[0].content).not.toContain('data-y=');

    const keepRes = await parseImportFilesForProvider('takeout_archive', [
      makeFile(
        JSON.stringify({
          title: 'Keep HTML',
          textContent: '1\\. Buy <b class="bold">milk</b>',
          createdTimestampUsec: 1736072430000000,
          userEditedTimestampUsec: 1736072430000000,
        }),
        'Keep.json',
        'application/json'
      ),
    ]);
    expect(keepRes.notes[0].content).toBe('1. Buy **milk**');
  });

  it('4. Repair imported notes previews HTML/escape/link fixes, skips edited notes, and invokes backup-first repair handler', async () => {
    const rawMessy = '1\\. See [Target](:/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb)\n\n<div class="joplin-table-wrapper"><table><tr><th>A</th></tr><tr><td>B</td></tr></table></div>';
    const editedInitial = '1\\. Original before edit';

    const existingNotes: NoteItem[] = [
      {
        id: 'n_messy',
        title: 'Messy Imported',
        content: rawMessy,
        notebookId: null,
        tags: [],
        pinned: false,
        favorite: false,
        color: null,
        createdAt: '2026-05-01T00:00:00.000Z',
        updatedAt: '2026-05-01T00:00:00.000Z',
        deletedAt: null,
        importBatchId: 'batch_old',
        importedAt: '2026-05-01T00:00:00.000Z',
        importedSourceId: 'joplin:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        importedContentHash: computeImportedNoteHash(`Messy Imported\u0000${rawMessy}`),
      },
      {
        id: 'n_target',
        title: 'Target',
        content: 'Target body',
        notebookId: null,
        tags: [],
        pinned: false,
        favorite: false,
        color: null,
        createdAt: '2026-05-01T00:00:00.000Z',
        updatedAt: '2026-05-01T00:00:00.000Z',
        deletedAt: null,
        importBatchId: 'batch_old',
        importedAt: '2026-05-01T00:00:00.000Z',
        importedSourceId: 'joplin:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        importedContentHash: computeImportedNoteHash('Target\u0000Target body'),
      },
      {
        id: 'n_edited',
        title: 'Edited By User',
        content: '1\\. User edited this <div class="keep">note</div>',
        notebookId: null,
        tags: [],
        pinned: false,
        favorite: false,
        color: null,
        createdAt: '2026-05-01T00:00:00.000Z',
        updatedAt: '2026-05-02T00:00:00.000Z',
        deletedAt: null,
        importBatchId: 'batch_old',
        importedAt: '2026-05-01T00:00:00.000Z',
        importedContentHash: computeImportedNoteHash(`Edited By User\u0000${editedInitial}`),
      },
    ];

    const preview = previewImportedNotesRepair(existingNotes);
    expect(preview.totalImportedChecked).toBe(3);
    expect(preview.skippedEditedCount).toBe(1);
    expect(preview.skippedEditedTitles).toEqual(['Edited By User']);
    expect(preview.itemsToRepair).toHaveLength(1);
    const fix = preview.itemsToRepair[0];
    expect(fix.noteId).toBe('n_messy');
    expect(fix.noteLinksFixed).toBe(1);
    expect(fix.htmlBlocksFixed).toBeGreaterThanOrEqual(1);
    expect(fix.escapesFixed).toBeGreaterThanOrEqual(1);
    expect(fix.after).toContain('1. See [Target](note://n_target)');
    expect(fix.after).toContain('| A |\n| --- |\n| B |');
    expect(fix.after).not.toContain('joplin-table-wrapper');

    // UI flow inside NotesImporterPanel
    const onRepairImportedNotes = vi.fn(async () => ({
      ok: true,
      repairedCount: 1,
      safetySnapshotFilename: 'snap.json',
    }));

    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(
        <NotesImporterPanel
          notes={existingNotes}
          notebooks={[]}
          onImportWorkspace={vi.fn(async () => ({}))}
          onImportParsedNotes={vi.fn(async () => ({ ok: true, notesCount: 0, notebooksCreated: 0, tagsCreated: 0 }))}
          onRepairImportedNotes={onRepairImportedNotes}
        />
      );
    });

    const previewBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      /Preview repairs/i.test(b.textContent || '')
    ) as HTMLButtonElement;
    expect(previewBtn).toBeDefined();
    await act(async () => {
      previewBtn.click();
    });
    expect(host.textContent).toContain('1 to repair');
    expect(host.textContent).toContain('1 edited (skipped)');
    expect(host.textContent).toContain('Edited By User');

    const applyBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      /Back up & Repair 1 Note/i.test(b.textContent || '')
    ) as HTMLButtonElement;
    expect(applyBtn).toBeDefined();
    await act(async () => {
      applyBtn.click();
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(onRepairImportedNotes).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('Repaired 1 imported note(s)');
  });
});
