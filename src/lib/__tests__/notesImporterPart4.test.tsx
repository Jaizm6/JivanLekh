// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import JSZip from 'jszip';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NoteItem } from '../../types/jivanlekh';
import { NotesImporterPanel } from '../../components/NotesImporterPanel';
import {
  IMPORT_BATCH_UNDO_WINDOW_MS,
  IMPORT_PROVIDERS,
  chunkedImportRunner,
  computeImportedNoteHash,
  estimateImportQuotaImpact,
  extractInlineHashtags,
  getRecentImportBatches,
  htmlToJivanlekhMarkdown,
  parseImportFilesForProvider,
  partitionDuplicateNotes,
  sanitizeImportedHtml,
  sanitizeImportedMarkdown,
  stripNotionIdSuffix,
  type ParsedImportedNote,
} from '../notesImporter';

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function makeFile(
  content: string | Uint8Array | ArrayBuffer,
  name: string,
  type = 'text/plain'
): File {
  const bytes =
    typeof content === 'string'
      ? new TextEncoder().encode(content)
      : content instanceof Uint8Array
        ? content
        : new Uint8Array(content);
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  const f = new File([buf], name, { type });
  if (typeof f.text !== 'function') {
    Object.defineProperty(f, 'text', {
      value: async () => new TextDecoder('utf-8').decode(bytes),
    });
  }
  if (typeof f.arrayBuffer !== 'function') {
    Object.defineProperty(f, 'arrayBuffer', {
      value: async () =>
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    });
  }
  return f;
}

/** Builds a valid POSIX ustar TAR archive in memory for JEX tests. */
function buildTarArchive(entries: Array<{ name: string; content: string | Uint8Array }>): ArrayBuffer {
  const encoder = new TextEncoder();
  const blocks: Uint8Array[] = [];

  for (const entry of entries) {
    const data =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const header = new Uint8Array(512);
    header.set(encoder.encode(entry.name.slice(0, 100)), 0);
    header.set(encoder.encode('0000644\0'), 100);
    header.set(encoder.encode('0000000\0'), 108);
    header.set(encoder.encode('0000000\0'), 116);
    header.set(encoder.encode(`${data.length.toString(8).padStart(11, '0')}\0`), 124);
    header.set(encoder.encode('00000000000\0'), 136);
    header.set(encoder.encode('        '), 148);
    header[156] = '0'.charCodeAt(0);
    header.set(encoder.encode('ustar\0'), 257);
    header.set(encoder.encode('00'), 263);

    let checksum = 0;
    for (let i = 0; i < 512; i++) checksum += header[i];
    header.set(encoder.encode(`${checksum.toString(8).padStart(6, '0')}\0 `), 148);

    blocks.push(header);
    if (data.length > 0) {
      const paddedLen = Math.ceil(data.length / 512) * 512;
      const padded = new Uint8Array(paddedLen);
      padded.set(data, 0);
      blocks.push(padded);
    }
  }

  // Two empty 512-byte blocks terminate a POSIX tar
  blocks.push(new Uint8Array(1024));
  const totalLen = blocks.reduce((acc, b) => acc + b.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const b of blocks) {
    out.set(b, offset);
    offset += b.length;
  }
  return out.buffer;
}

async function gzipText(text: string): Promise<Uint8Array> {
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  const writePromise = writer
    .write(new TextEncoder().encode(text))
    .then(() => writer.close());
  const reader = cs.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.length;
    }
  }
  await writePromise;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function makeExistingNote(overrides: Partial<NoteItem>): NoteItem {
  return {
    id: overrides.id ?? 'note_existing_1',
    title: overrides.title ?? 'Existing Note',
    content: overrides.content ?? 'Hello world',
    notebookId: overrides.notebookId ?? 'nb_default',
    tags: overrides.tags ?? [],
    pinned: overrides.pinned ?? false,
    createdAt: overrides.createdAt ?? '2026-01-10T12:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-01-10T12:00:00.000Z',
    deletedAt: overrides.deletedAt ?? null,
    importBatchId: overrides.importBatchId ?? null,
    importedAt: overrides.importedAt ?? null,
  };
}

let container: HTMLDivElement | null = null;
afterEach(() => {
  if (container) {
    container.remove();
    container = null;
  }
  vi.restoreAllMocks();
});

describe('Part 4 — Importer correctness and honest reporting', () => {
  it('1. JSON/backup path isolates per-note failures and names invalid JSON accurately', async () => {
    const validNote = {
      id: 'n1',
      title: 'Good Note',
      content: 'Safe body text',
      tags: ['work'],
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    };
    const badEncryptedNote = {
      id: 'n2',
      title: 'Locked Note',
      content: '',
      encryptedPayload: {
        alg: 'XCHACHA20-POLY1305',
        kdf: 'HKDF-SHA256',
        salt: 'AAAA',
        iv: 'BBBB',
        ciphertext: 'CCCC',
      },
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    };
    const invalidEntry = null;

    const mixedFile = makeFile(
      JSON.stringify({ notes: [validNote, badEncryptedNote, invalidEntry] }),
      'mixed.json',
      'application/json'
    );
    const mixedRes = await parseImportFilesForProvider('json_notes', [mixedFile]);

    expect(mixedRes.notes).toHaveLength(1);
    expect(mixedRes.notes[0].title).toBe('Good Note');
    expect(mixedRes.skippedNotesCount).toBe(2);
    expect(mixedRes.warnings.some((w) => /1 note skipped: undecryptable encrypted note/i.test(w))).toBe(true);
    expect(mixedRes.warnings.some((w) => /1 note skipped: invalid note entry/i.test(w))).toBe(true);
    expect(mixedRes.warnings.some((w) => /invalid json/i.test(w))).toBe(false);

    const brokenJson = makeFile('{ not json', 'broken.json', 'application/json');
    const brokenRes = await parseImportFilesForProvider('json_notes', [brokenJson]);
    expect(brokenRes.notes).toHaveLength(0);
    expect(brokenRes.warnings.some((w) => /Invalid JSON in broken\.json/i.test(w))).toBe(true);
  });

  it('2. Ink/SVG only runs for ink_notes, decompresses gzipped .xopp, and never invents a stroke', async () => {
    const svgWithPath = '<svg><path d="M 10 20 L 80 90 L 140 120" /></svg>';
    const emptySvg = '<svg><rect width="100" height="100" /></svg>';
    const xoppXml =
      '<?xml version="1.0"?><xournal><page><layer><stroke tool="pen" color="#112233">10 20 30 40 50 60</stroke></layer></page></xournal>';
    const emptyXoppXml = '<?xml version="1.0"?><xournal><page><layer></layer></page></xournal>';

    // Outside ink_notes, .svg is NOT converted into a sketch note
    const wrongProviderRes = await parseImportFilesForProvider('markdown', [
      makeFile(svgWithPath, 'drawing.svg', 'image/svg+xml'),
    ]);
    expect(wrongProviderRes.notes).toHaveLength(0);
    expect(wrongProviderRes.lossReport.drawings).toBe(1);

    // Gzipped .xopp decompresses and extracts real strokes
    const gzBytes = await gzipText(xoppXml);
    const xoppRes = await parseImportFilesForProvider('ink_notes', [
      makeFile(gzBytes, 'lecture.xopp', 'application/octet-stream'),
    ]);
    expect(xoppRes.notes).toHaveLength(1);
    expect(xoppRes.notes[0].content).toContain(':::sketch');
    expect(xoppRes.notes[0].content).toContain('#112233');

    // Empty .svg & empty gzipped .xopp are skipped with a warning (no fake stroke invented)
    const emptyGz = await gzipText(emptyXoppXml);
    const emptyRes = await parseImportFilesForProvider('ink_notes', [
      makeFile(emptySvg, 'blank.svg', 'image/svg+xml'),
      makeFile(emptyGz, 'blank.xopp', 'application/octet-stream'),
    ]);
    expect(emptyRes.notes).toHaveLength(0);
    expect(emptyRes.warnings.filter((w) => /no vector strokes found/i.test(w))).toHaveLength(2);
    expect(emptyRes.lossReport.drawings).toBe(2);
  });

  it('3. extractInlineHashtags ignores code fences, inline code, URLs, headings, and hex colors', () => {
    const md = [
      '# Heading #notheading',
      '## Another Title',
      'Real tag #project-alpha and #Notes_2026',
      'Colors: #fff, #a1b2c3, #deadbeef, #1234',
      'Inline code `#inlinecode` and link [docs](https://example.com/#section-anchor)',
      'Bare URL: https://example.org/page#frag and www.test.com/#bar',
      '```js',
      'const c = "#ff00aa"; // #insidefence',
      '```',
      '~~~',
      '#insidetilde',
      '~~~',
    ].join('\n');

    const tags = extractInlineHashtags(md);
    expect(tags).toEqual(expect.arrayContaining(['project-alpha', 'notes_2026']));
    expect(tags).not.toContain('notheading');
    expect(tags).not.toContain('fff');
    expect(tags).not.toContain('a1b2c3');
    expect(tags).not.toContain('deadbeef');
    expect(tags).not.toContain('inlinecode');
    expect(tags).not.toContain('section-anchor');
    expect(tags).not.toContain('frag');
    expect(tags).not.toContain('bar');
    expect(tags).not.toContain('insidefence');
    expect(tags).not.toContain('insidetilde');
  });

  it('4. htmlToJivanlekhMarkdown preserves nested lists, blockquote paragraphs, and inline formatting in tables/lists', () => {
    const html = `
      <html>
        <head><title>Rich Note</title></head>
        <body>
          <ul>
            <li>Parent <strong>bold</strong>
              <ul>
                <li>Child <em>italic</em></li>
                <li>Grand wrapper
                  <ol>
                    <li>Deep <code>code</code></li>
                  </ol>
                </li>
              </ul>
            </li>
          </ul>
          <blockquote>
            <p>First quote paragraph.</p>
            <p>Second quote paragraph.</p>
          </blockquote>
          <table>
            <tr><th><strong>Col A</strong></th><th>Link</th></tr>
            <tr><td><em>Val</em> with <code>x|y</code></td><td><a href="https://example.com">Docs</a></td></tr>
          </table>
        </body>
      </html>
    `;
    const { titleFromDoc, markdown } = htmlToJivanlekhMarkdown(html);
    expect(titleFromDoc).toBe('Rich Note');
    expect(markdown).toContain('- Parent **bold**');
    expect(markdown).toContain('  - Child *italic*');
    expect(markdown).toContain('    1. Deep `code`');
    expect(markdown).toContain('> First quote paragraph.\n>\n> Second quote paragraph.');
    expect(markdown).toContain('| **Col A** | Link |');
    expect(markdown).toContain('| *Val* with `x\\|y` | [Docs](https://example.com) |');
  });

  it('5. Honest preview counts ENEX <resource>, Keep images, non-text ZIP files, and Joplin resources', async () => {
    const enex = `<?xml version="1.0" encoding="UTF-8"?>
      <en-export>
        <note>
          <title>Travel</title>
          <content><![CDATA[<en-note><en-todo checked="true"/>Book flight<img src="https://example.com/map.png"/></en-note>]]></content>
          <created>20260105T102030Z</created>
          <updated>20260106T102030Z</updated>
          <tag>Trip</tag>
          <resource><data encoding="base64">AAAA</data></resource>
          <resource><data encoding="base64">BBBB</data></resource>
        </note>
      </en-export>`;
    const enexRes = await parseImportFilesForProvider('enex_archive', [
      makeFile(enex, 'trips.enex', 'application/xml'),
    ]);
    expect(enexRes.notes).toHaveLength(1);
    expect(enexRes.notes[0].content).toContain('[x] Book flight');
    expect(enexRes.notes[0].tags).toContain('trip');
    expect(enexRes.counts.files).toBe(2);
    expect(enexRes.notes[0].attachments).toHaveLength(2);
    expect(enexRes.lossReport.images).toBe(1);

    const keepJson = {
      title: 'Receipt',
      textContent: 'Bought groceries',
      color: 'YELLOW',
      isPinned: true,
      isTrashed: false,
      labels: [{ name: 'Home' }],
      attachments: [
        { filePath: 'pic.jpg', mimetype: 'image/jpeg' },
        { filePath: 'voice.3gp', mimetype: 'audio/3gp' },
      ],
      createdTimestampUsec: 1736072430000000,
      userEditedTimestampUsec: 1736072530000000,
    };
    const keepRes = await parseImportFilesForProvider('takeout_archive', [
      makeFile(JSON.stringify(keepJson), 'Receipt.json', 'application/json'),
    ]);
    expect(keepRes.notes).toHaveLength(1);
    expect(keepRes.notes[0].pinned).toBe(true);
    expect(keepRes.notes[0].color).toBe('yellow');
    expect(keepRes.notes[0].tags).toContain('home');
    expect(keepRes.lossReport.images).toBe(1);
    expect(keepRes.lossReport.attachments).toBe(1);

    const zip = new JSZip();
    zip.file('Notes/hello.md', '# Hello\n\nBody');
    zip.file('Notes/photo.png', new Uint8Array([1, 2, 3, 4]));
    zip.file('Notes/manual.pdf', new Uint8Array([5, 6, 7, 8]));
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    const zipRes = await parseImportFilesForProvider('markdown', [
      makeFile(zipBytes, 'export.zip', 'application/zip'),
    ]);
    expect(zipRes.notes).toHaveLength(1);
    expect(zipRes.lossReport.images).toBe(1);
    expect(zipRes.lossReport.attachments).toBe(1);
  });

  it('6. JEX tar keeps "Parent / Child" hierarchy & counts resources; Notion strips 32-hex IDs and skips CSV', async () => {
    const tarBuf = buildTarArchive([
      {
        name: 'parent_folder.md',
        content: 'Parent\n\nid: 11111111111111111111111111111111\ntype_: 2\nparent_id: \n',
      },
      {
        name: 'child_folder.md',
        content:
          'Child\n\nid: 22222222222222222222222222222222\ntype_: 2\nparent_id: 11111111111111111111111111111111\n',
      },
      {
        name: 'tag_item.md',
        content: 'Urgent\n\nid: 33333333333333333333333333333333\ntype_: 5\n',
      },
      {
        name: 'note_item.md',
        content:
          'Ship release\nRemember tests\n\nid: 44444444444444444444444444444444\ntype_: 1\nparent_id: 22222222222222222222222222222222\nis_todo: 1\ntodo_completed: 0\nuser_created_time: 2026-02-01T10:00:00.000Z\nuser_updated_time: 2026-02-01T11:00:00.000Z\n',
      },
      {
        name: 'notetag_item.md',
        content:
          '\n\nid: 55555555555555555555555555555555\ntype_: 6\nnote_id: 44444444444444444444444444444444\ntag_id: 33333333333333333333333333333333\n',
      },
      {
        name: 'res_meta.md',
        content: 'diagram.png\n\nid: 66666666666666666666666666666666\ntype_: 4\n',
      },
      {
        name: 'resources/66666666666666666666666666666666.png',
        content: new Uint8Array([137, 80, 78, 71]),
      },
    ]);

    const jexRes = await parseImportFilesForProvider('jex_archive', [
      makeFile(tarBuf, 'backup.jex', 'application/x-tar'),
    ]);
    expect(jexRes.notes).toHaveLength(1);
    expect(jexRes.notes[0].notebookName).toBe('Parent / Child');
    expect(jexRes.notes[0].tags).toContain('urgent');
    expect(jexRes.notes[0].content).toContain('- [ ] Ship release');
    expect(jexRes.lossReport.attachments).toBe(0);
    expect(jexRes.lossReport.images).toBe(1);

    // Notion 32-hex cleanup and CSV skipping
    expect(
      stripNotionIdSuffix('Roadmap 0123456789abcdef0123456789abcdef')
    ).toBe('Roadmap');
    const notionZip = new JSZip();
    notionZip.file(
      'Engineering a1b2c3d4e5f60718293a4b5c6d7e8f90/Sprint Plan 0123456789abcdef0123456789abcdef.md',
      'Body content here'
    );
    notionZip.file(
      'Tasks 0123456789abcdef0123456789abcdef.csv',
      'Name,Status\nFix bug,Done'
    );
    const notionBytes = await notionZip.generateAsync({ type: 'uint8array' });
    const notionRes = await parseImportFilesForProvider('pages_archive', [
      makeFile(notionBytes, 'notion-export.zip', 'application/zip'),
    ]);
    expect(notionRes.notes).toHaveLength(1);
    expect(notionRes.notes[0].title).toBe('Sprint Plan');
    expect(notionRes.notes[0].notebookName).toBe('Engineering');
    expect(notionRes.warnings.some((w) => /Skipped Notion CSV/i.test(w))).toBe(true);
    expect(notionRes.lossReport.unsupportedFiles).toBe(1);
  });

  it('7. Formats: Markdown frontmatter + fences and Simplenote JSON parse cleanly', async () => {
    const md = `---\ntitle: Field Notes\ntags:\n  - science\n  - lab\nnotebook: Research\ncreated: 2026-01-12T08:00:00.000Z\n---\nBody with #realtag and #aabbcc\n\n\`\`\`python\n# not a tag\nprint(1)\n\`\`\``;
    const mdRes = await parseImportFilesForProvider('markdown', [
      makeFile(md, 'field.md', 'text/markdown'),
    ]);
    expect(mdRes.notes).toHaveLength(1);
    expect(mdRes.notes[0].title).toBe('Field Notes');
    expect(mdRes.notes[0].notebookName).toBe('Research');
    expect(mdRes.notes[0].tags).toEqual(expect.arrayContaining(['science', 'lab', 'realtag']));
    expect(mdRes.notes[0].tags).not.toContain('aabbcc');

    const simplenote = {
      activeNotes: [
        {
          content: 'Active Title\nFirst line',
          tags: ['alpha'],
          pinned: true,
          creationDate: '2026-01-01T00:00:00.000Z',
          lastModified: '2026-01-02T00:00:00.000Z',
        },
      ],
      trashedNotes: [
        {
          content: 'Old Note\nRemoved',
          tags: [],
          pinned: false,
          creationDate: '2025-12-01T00:00:00.000Z',
          lastModified: '2025-12-02T00:00:00.000Z',
        },
      ],
    };
    const snRes = await parseImportFilesForProvider('json_notes', [
      makeFile(JSON.stringify(simplenote), 'notes.json', 'application/json'),
    ]);
    expect(snRes.notes).toHaveLength(2);
    expect(snRes.notes[0].pinned).toBe(true);
    expect(snRes.notes[1].deletedAt).not.toBeNull();
  });

  it('8. Duplicate partitioning matches (title, createdAt, content hash)', () => {
    const existing = [
      makeExistingNote({
        id: 'e1',
        title: 'Duplicate Note',
        createdAt: '2026-01-10T12:00:00.000Z',
        content: 'Same body',
      }),
    ];
    const incoming: ParsedImportedNote[] = [
      {
        title: 'Duplicate Note',
        content: 'Same body',
        notebookName: null,
        tags: [],
        pinned: false,
        favorite: false,
        color: null,
        createdAt: '2026-01-10T12:00:00.000Z',
        updatedAt: '2026-01-10T12:00:00.000Z',
        deletedAt: null,
      },
      {
        title: 'Duplicate Note',
        content: 'Different body',
        notebookName: null,
        tags: [],
        pinned: false,
        favorite: false,
        color: null,
        createdAt: '2026-01-10T12:00:00.000Z',
        updatedAt: '2026-01-10T12:00:00.000Z',
        deletedAt: null,
      },
    ];

    expect(computeImportedNoteHash('a\r\nb')).toBe(computeImportedNoteHash('a\nb'));
    const part = partitionDuplicateNotes(incoming, existing);
    expect(part.duplicateCount).toBe(1);
    expect(part.uniqueNotes).toHaveLength(1);
    expect(part.uniqueNotes[0].content).toBe('Different body');
  });

  it('9. Recent import batches filter to last 7 days, quota warns >70%, and chunked runner yields every 50 notes & cancels', async () => {
    const now = Date.parse('2026-06-15T12:00:00.000Z');
    const recentIso = new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString();
    const oldIso = new Date(now - IMPORT_BATCH_UNDO_WINDOW_MS - 60_000).toISOString();
    const notes: NoteItem[] = [
      makeExistingNote({ id: 'a1', importBatchId: 'batch_recent', importedAt: recentIso }),
      makeExistingNote({ id: 'a2', importBatchId: 'batch_recent', importedAt: recentIso }),
      makeExistingNote({ id: 'a3', importBatchId: 'batch_recent', importedAt: recentIso, deletedAt: recentIso }),
      makeExistingNote({ id: 'b1', importBatchId: 'batch_old', importedAt: oldIso }),
    ];
    const batches = getRecentImportBatches(notes, now);
    expect(batches).toHaveLength(1);
    expect(batches[0].batchId).toBe('batch_recent');
    expect(batches[0].noteCount).toBe(2);

    const bigNote: ParsedImportedNote = {
      title: 'Big',
      content: 'x'.repeat(800),
      notebookName: null,
      tags: [],
      pinned: false,
      favorite: false,
      color: null,
      createdAt: recentIso,
      updatedAt: recentIso,
      deletedAt: null,
    };
    const impact = await estimateImportQuotaImpact([bigNote], { quota: 1000, usage: 0 });
    expect(impact.exceedsWarningThreshold).toBe(true);

    // Chunked runner: 120 items -> 3 chunks (50, 50, 20), plus cancel after first chunk
    const allItems = Array.from({ length: 120 }, (_, i) => i);
    const chunkSizes: number[] = [];
    const full = await chunkedImportRunner(
      allItems,
      (chunk) => chunkSizes.push(chunk.length),
      { yieldFn: async () => undefined }
    );
    expect(full.cancelled).toBe(false);
    expect(full.processed).toBe(120);
    expect(chunkSizes).toEqual([50, 50, 20]);

    let cancelled = false;
    const partial = await chunkedImportRunner(
      allItems,
      () => {
        cancelled = true;
      },
      { isCancelled: () => cancelled, yieldFn: async () => undefined }
    );
    expect(partial.cancelled).toBe(true);
    expect(partial.processed).toBe(50);
  });

  it('10. Sanitization strips <script>, on*= attributes, and javascript: URLs in HTML and Markdown', async () => {
    const evilHtml = `
      <div>
        <script>alert('xss')</script>
        <p onclick="evil()">Safe <a href="javascript:alert(1)">click me</a></p>
        <img src="x" onerror="steal()" alt="pic" />
      </div>
    `;
    const cleanedHtml = sanitizeImportedHtml(evilHtml);
    expect(cleanedHtml.toLowerCase()).not.toContain('<script');
    expect(cleanedHtml.toLowerCase()).not.toContain('onclick=');
    expect(cleanedHtml.toLowerCase()).not.toContain('onerror=');
    expect(cleanedHtml.toLowerCase()).not.toContain('javascript:');

    const { markdown } = htmlToJivanlekhMarkdown(evilHtml);
    expect(markdown.toLowerCase()).not.toContain('alert(');
    expect(markdown.toLowerCase()).not.toContain('onclick');
    expect(markdown.toLowerCase()).not.toContain('onerror');
    expect(markdown.toLowerCase()).not.toContain('javascript:');
    expect(markdown).toContain('Safe');
    expect(markdown).toContain('click me');

    const evilMd = 'Hello <script>bad()</script> <b onmouseover="x()">ok</b> [bad](javascript:alert(2))';
    const cleanedMd = sanitizeImportedMarkdown(evilMd);
    expect(cleanedMd.toLowerCase()).not.toContain('<script');
    expect(cleanedMd.toLowerCase()).not.toContain('onmouseover');
    expect(cleanedMd.toLowerCase()).not.toContain('javascript:');
    expect(cleanedMd).toContain('ok');
  });

  it('11. Notesnook provider is labeled experimental and reports honest failure on encrypted payloads', async () => {
    const nn = IMPORT_PROVIDERS.find((p) => p.id === 'encrypted_backup');
    expect(nn).toBeDefined();
    expect(nn?.name.toLowerCase()).toContain('experimental');
    expect(nn?.experimental).toBe(true);

    const encryptedPayload = JSON.stringify({
      type: 'notesnook',
      cipher: 'deadbeef',
      iv: 'cafebabe',
      salt: '1234',
    });
    const res = await parseImportFilesForProvider('encrypted_backup', [
      makeFile(encryptedPayload, 'vault.nnbackup', 'application/json'),
    ]);
    expect(res.notes).toHaveLength(0);
    expect(res.warnings.some((w) => /experimental/i.test(w) && /encrypted/i.test(w))).toBe(true);
  });

  it('12. NotesImporterPanel shows loss report, duplicates skipped, Undo import button, and never shows success on save failure', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const existingNote = makeExistingNote({
      id: 'dup1',
      title: 'Existing',
      content: 'Same content',
      createdAt: '2026-01-10T12:00:00.000Z',
    });

    const onImportParsedNotes = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        notesCount: 0,
        notebooksCreated: 0,
        tagsCreated: 0,
        error: 'Storage quota exceeded during save.',
      })
      .mockResolvedValueOnce({
        ok: true,
        batchId: 'impbatch_ui_1',
        notesCount: 1,
        notebooksCreated: 0,
        tagsCreated: 0,
      });

    const onUndoImportBatch = vi.fn().mockResolvedValue({
      ok: true,
      undoneCount: 1,
    });

    await act(async () => {
      root.render(
        <NotesImporterPanel
          notes={[existingNote]}
          notebooks={[]}
          onImportWorkspace={vi.fn()}
          onImportParsedNotes={onImportParsedNotes}
          onUndoImportBatch={onUndoImportBatch}
        />
      );
    });

    // Select JSON Notes provider
    const select = container.querySelector('select') as HTMLSelectElement;
    await act(async () => {
      select.value = 'json_notes';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // Upload a JSON file with 1 duplicate + 1 new note
    const jsonFile = makeFile(
      JSON.stringify({
        notes: [
          {
            title: 'Existing',
            content: 'Same content',
            createdAt: '2026-01-10T12:00:00.000Z',
          },
          {
            title: 'Fresh Note',
            content: 'New content',
            createdAt: '2026-01-11T12:00:00.000Z',
          },
        ],
      }),
      'batch.json',
      'application/json'
    );

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(fileInput, 'files', {
      configurable: true,
      value: [jsonFile],
    });
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.textContent).toContain('1 duplicates skipped');
    expect(container.textContent).toContain('Import anyway');

    // First import attempt fails save -> NO success banner shown
    const importBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /Import 1 Note/i.test(b.textContent || '')
    ) as HTMLButtonElement;
    await act(async () => {
      importBtn.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(container.textContent).toContain('Storage quota exceeded during save.');
    expect(container.textContent).not.toContain('Imported 1 note(s)');

    // Second import attempt succeeds -> shows Undo import button and calls handler
    await act(async () => {
      importBtn.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(container.textContent).toContain('Imported 1 note(s)');
    const undoBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /Undo this import/i.test(b.textContent || '')
    ) as HTMLButtonElement;
    expect(undoBtn).toBeDefined();

    await act(async () => {
      undoBtn.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(onUndoImportBatch).toHaveBeenCalledWith('impbatch_ui_1');
    expect(container.textContent).toContain('moved 1 note(s) to Trash');
  });
});
