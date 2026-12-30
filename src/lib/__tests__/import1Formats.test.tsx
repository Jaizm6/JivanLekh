import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  computeImportedNoteHash,
  getBatchEditedNotesCount,
  getRecentImportBatches,
  parseImportFilesForProvider,
  partitionDuplicateNotes,
} from '../notesImporter';
import { dataUrlToBlob } from '../attachmentStore';
import { markdownInlineToSafeHtml } from '../inlineRichText';
import { prepareWorkspaceForBackupOrExport } from '../backupExportImport';
import type { JivanlekhWorkspaceData, NoteItem } from '../../types/jivanlekh';

const SAMPLE_PNG_BYTES = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196,
  137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0,
  5, 0, 1, 13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174,
  66, 96, 130,
]);

const SAMPLE_PDF_BYTES = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');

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

function buildTarArchive(
  entries: Array<{ name: string; content: string | Uint8Array; typeflag?: string }>
): Uint8Array {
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
    header[156] = (entry.typeflag || '0').charCodeAt(0);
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

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

describe('IMPORT-1 comprehensive format & safety verification', () => {
  it('Joplin (.jex): strict type_ separation, Hindi UTF-8, tables/code/todos, :/id links, encrypted/missing warnings, GNU LongLink', async () => {
    const nbParent = '11111111111111111111111111111111';
    const nbChild = '22222222222222222222222222222222';
    const tagId = '33333333333333333333333333333333';
    const noteId = '44444444444444444444444444444444';
    const encNoteId = '55555555555555555555555555555555';
    const linkId = '66666666666666666666666666666666';
    const imgResId = '77777777777777777777777777777777';
    const pdfResId = '88888888888888888888888888888888';
    const missResId = '99999999999999999999999999999999';
    const revId = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const settingId = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

    const longName = `notes/${'deep_joplin_note_name_segment_'.repeat(4)}${noteId}.md`;
    const noteContent = [
      'योजना 2026 - Project Plan',
      '',
      'नमस्ते दुनिया! यह हिंदी परीक्षण है।',
      '',
      '| Item | Qty |',
      '| --- | --- |',
      '| Pen | 2 |',
      '',
      '```ts',
      'const ok = true;',
      '```',
      '',
      `![diagram](:/${imgResId})`,
      `[spec](:/${pdfResId})`,
      `[lost](:/${missResId})`,
      '',
      `id: ${noteId}`,
      `parent_id: ${nbChild}`,
      'created_time: 2026-01-10T08:00:00.000Z',
      'updated_time: 2026-01-12T09:30:00.000Z',
      'is_todo: 1',
      'todo_completed: 1',
      'type_: 1',
    ].join('\n');

    const tar = buildTarArchive([
      { name: '././@LongLink', content: `${longName}\0`, typeflag: 'L' },
      { name: 'notes/truncated.md', content: noteContent },
      {
        name: `${encNoteId}.md`,
        content: `Secret Diary\nCIPHER_TEXT\n\nid: ${encNoteId}\nencryption_applied: 1\ntype_: 1\n`,
      },
      {
        name: `${nbParent}.md`,
        content: `Personal\n\nid: ${nbParent}\nparent_id: \ntype_: 2\n`,
      },
      {
        name: `${nbChild}.md`,
        content: `Projects\n\nid: ${nbChild}\nparent_id: ${nbParent}\ntype_: 2\n`,
      },
      {
        name: `${tagId}.md`,
        content: `hindi-plan\n\nid: ${tagId}\ntype_: 5\n`,
      },
      {
        name: `${linkId}.md`,
        content: `\nid: ${linkId}\nnote_id: ${noteId}\ntag_id: ${tagId}\ntype_: 6\n`,
      },
      {
        name: `${imgResId}.md`,
        content: `diagram.png\n\nid: ${imgResId}\nmime: image/png\nfile_extension: png\ntype_: 4\n`,
      },
      {
        name: `${pdfResId}.md`,
        content: `spec.pdf\n\nid: ${pdfResId}\nmime: application/pdf\nfile_extension: pdf\ntype_: 4\n`,
      },
      {
        name: `${revId}.md`,
        content: `Revision metadata\n\nid: ${revId}\ntype_: 13\n`,
      },
      {
        name: `${settingId}.md`,
        content: `Setting metadata\n\nid: ${settingId}\ntype_: 9\n`,
      },
      {
        name: `resources/${imgResId}.png`,
        content: SAMPLE_PNG_BYTES,
      },
      {
        name: `resources/${pdfResId}.pdf`,
        content: SAMPLE_PDF_BYTES,
      },
    ]);

    const res = await parseImportFilesForProvider('jex_archive', [
      makeFile(tar, 'joplin-sample.jex', 'application/x-tar'),
    ]);

    expect(res.notes).toHaveLength(1);
    const n = res.notes[0];
    expect(n.title).toBe('योजना 2026 - Project Plan');
    expect(n.notebookName).toBe('Personal / Projects');
    expect(n.tags).toEqual(['hindi-plan']);
    expect(n.createdAt).toBe('2026-01-10T08:00:00.000Z');
    expect(n.updatedAt).toBe('2026-01-12T09:30:00.000Z');
    expect(n.content).toContain('- [x] योजना 2026 - Project Plan');
    expect(n.content).toContain('नमस्ते दुनिया! यह हिंदी परीक्षण है।');
    expect(n.content).toContain('| Item | Qty |');
    expect(n.content).toContain('const ok = true;');
    expect(n.content).not.toContain(`id: ${noteId}`);
    expect(n.content).not.toContain('type_: 1');
    expect(n.content).not.toContain(`:/${imgResId}`);
    expect(n.content).toContain('(attachment:');
    expect(n.attachments).toHaveLength(2);
    expect(res.counts).toEqual({
      notes: 1,
      notebooks: 1,
      tags: 1,
      images: 1,
      files: 1,
      encryptedSkipped: 1,
      missingMedia: 1,
    });
    expect(res.warnings.some((w) => w.includes('Secret Diary') && w.includes('encrypted'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('योजना 2026 - Project Plan') && w.includes('missing resource'))).toBe(true);

    // Verify markdownInlineToSafeHtml emits clickable data-attachment-id
    const pdfAtt = n.attachments!.find((a) => !a.isImage)!;
    const html = markdownInlineToSafeHtml(`[spec](attachment:${pdfAtt.id})`);
    expect(html).toContain(`data-attachment-id="${pdfAtt.id}"`);
    expect(dataUrlToBlob(pdfAtt.dataUrl, pdfAtt.mimeType)?.size).toBe(SAMPLE_PDF_BYTES.byteLength);
  });

  it('Evernote (.enex): imports base64 resources, matches <en-media hash>, reports <en-crypt> by note title', async () => {
    const b64Png = bytesToBase64(SAMPLE_PNG_BYTES);
    const enex = `<?xml version="1.0" encoding="UTF-8"?>
      <en-export>
        <note>
          <title>Evernote Sample</title>
          <content><![CDATA[<en-note><p>Hello Evernote</p><en-crypt hint="pw">ABC</en-crypt></en-note>]]></content>
          <created>20260201T080000Z</created>
          <updated>20260202T090000Z</updated>
          <tag>Archive</tag>
          <resource>
            <data encoding="base64">${b64Png}</data>
            <mime>image/png</mime>
            <resource-attributes><file-name>snap.png</file-name></resource-attributes>
          </resource>
        </note>
      </en-export>`;
    const res = await parseImportFilesForProvider('enex_archive', [
      makeFile(enex, 'notes.enex', 'application/xml'),
    ]);
    expect(res.notes).toHaveLength(1);
    expect(res.notes[0].attachments).toHaveLength(1);
    expect(res.counts.images).toBe(1);
    expect(res.counts.encryptedSkipped).toBe(1);
    expect(res.warnings.some((w) => w.includes('Evernote Sample') && w.includes('encrypted'))).toBe(true);
  });

  it('Google Keep Takeout (.zip): attaches bundled media and reports missing refs by title', async () => {
    const zip = new JSZip();
    zip.file(
      'Keep/Trip.json',
      JSON.stringify({
        title: 'Goa Trip',
        textContent: 'Book tickets',
        color: 'BLUE',
        isPinned: true,
        labels: [{ name: 'Travel' }],
        attachments: [
          { filePath: 'beach.png', mimetype: 'image/png' },
          { filePath: 'missing.3gp', mimetype: 'audio/3gp' },
        ],
        createdTimestampUsec: 1736072430000000,
        userEditedTimestampUsec: 1736072530000000,
      })
    );
    zip.file('Keep/beach.png', SAMPLE_PNG_BYTES);
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const res = await parseImportFilesForProvider('takeout_archive', [
      makeFile(bytes, 'takeout.zip', 'application/zip'),
    ]);
    expect(res.notes).toHaveLength(1);
    expect(res.notes[0].attachments).toHaveLength(1);
    expect(res.notes[0].content).toContain('(attachment:');
    expect(res.counts.images).toBe(1);
    expect(res.counts.missingMedia).toBe(1);
    expect(res.warnings.some((w) => w.includes('Goa Trip') && w.includes('missing.3gp'))).toBe(true);
  });

  it('TextBundle (.textpack): reads info.json tags/dates and imports assets/', async () => {
    const zip = new JSZip();
    zip.file(
      'Bundle.textbundle/info.json',
      JSON.stringify({
        title: 'Field Notes',
        tags: ['science', { name: 'botany' }],
        created: '2026-03-01T10:00:00.000Z',
        updated: '2026-03-02T12:00:00.000Z',
      })
    );
    zip.file('Bundle.textbundle/text.markdown', 'Leaf sketch\n\n![leaf](assets/leaf.png)');
    zip.file('Bundle.textbundle/assets/leaf.png', SAMPLE_PNG_BYTES);
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const res = await parseImportFilesForProvider('textbundle', [
      makeFile(bytes, 'field.textpack', 'application/zip'),
    ]);
    expect(res.notes).toHaveLength(1);
    expect(res.notes[0].title).toBe('Field Notes');
    expect(res.notes[0].tags).toEqual(expect.arrayContaining(['science', 'botany']));
    expect(res.notes[0].createdAt).toBe('2026-03-01T10:00:00.000Z');
    expect(res.notes[0].attachments).toHaveLength(1);
    expect(res.notes[0].content).toContain('(attachment:');
    expect(res.counts.images).toBe(1);
  });

  it('Markdown/MDZip (.mdz) & Notion (.zip): imports bundled media, manifest dates, strips 32-hex IDs', async () => {
    const mdz = new JSZip();
    mdz.file(
      'manifest.json',
      JSON.stringify({
        title: 'Release Log',
        tags: ['release'],
        created: '2026-04-01T08:00:00.000Z',
        updated: '2026-04-03T08:00:00.000Z',
        entry: 'index.md',
      })
    );
    mdz.file('index.md', 'Changelog\n\n![shot](media/shot.png)');
    mdz.file('media/shot.png', SAMPLE_PNG_BYTES);
    const mdzBytes = await mdz.generateAsync({ type: 'uint8array' });
    const mdzRes = await parseImportFilesForProvider('mdzip', [
      makeFile(mdzBytes, 'release.mdz', 'application/zip'),
    ]);
    expect(mdzRes.notes).toHaveLength(1);
    expect(mdzRes.notes[0].createdAt).toBe('2026-04-01T08:00:00.000Z');
    expect(mdzRes.notes[0].attachments).toHaveLength(1);
    expect(mdzRes.counts.images).toBe(1);

    const notion = new JSZip();
    notion.file(
      'Docs 0123456789abcdef0123456789abcdef/Guide a1b2c3d4e5f60718293a4b5c6d7e8f90.md',
      '![pic](Guide%20a1b2c3d4e5f60718293a4b5c6d7e8f90/pic.png)'
    );
    notion.file(
      'Docs 0123456789abcdef0123456789abcdef/Guide a1b2c3d4e5f60718293a4b5c6d7e8f90/pic.png',
      SAMPLE_PNG_BYTES
    );
    const notionBytes = await notion.generateAsync({ type: 'uint8array' });
    const notionRes = await parseImportFilesForProvider('pages_archive', [
      makeFile(notionBytes, 'notion.zip', 'application/zip'),
    ]);
    expect(notionRes.notes).toHaveLength(1);
    expect(notionRes.notes[0].title).toBe('Guide');
    expect(notionRes.notes[0].notebookName).toBe('Docs');
    expect(notionRes.notes[0].attachments).toHaveLength(1);
    expect(notionRes.counts.images).toBe(1);
  });

  it('HTML (.zip): extracts meta dates/keywords, inline data:image, and archive relative image', async () => {
    const zip = new JSZip();
    const b64Png = bytesToBase64(SAMPLE_PNG_BYTES);
    zip.file(
      'Web/Article.html',
      `<html><head><title>Web Article</title>
       <meta name="keywords" content="web, reading" />
       <meta name="created" content="2026-05-01T10:00:00.000Z" />
       <meta name="updated" content="2026-05-02T10:00:00.000Z" />
       </head><body>
       <p>Intro</p>
       <img src="data:image/png;base64,${b64Png}" alt="inline" />
       <img src="hero.png" alt="hero" />
       </body></html>`
    );
    zip.file('Web/hero.png', SAMPLE_PNG_BYTES);
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    const res = await parseImportFilesForProvider('html', [
      makeFile(bytes, 'web.zip', 'application/zip'),
    ]);
    expect(res.notes).toHaveLength(1);
    expect(res.notes[0].tags).toEqual(expect.arrayContaining(['web', 'reading']));
    expect(res.notes[0].createdAt).toBe('2026-05-01T10:00:00.000Z');
    expect(res.notes[0].attachments).toHaveLength(2);
    expect(res.counts.images).toBe(2);
  });

  it('Safety: dedupe ignores rewritten attachment IDs, detects edited batch notes, backup includes attachments', () => {
    const incoming = [
      {
        title: 'Doc',
        content: 'See ![a](attachment:att_new_123)',
        notebookName: 'Work',
        tags: ['t1'],
        pinned: false,
        favorite: false,
        color: null,
        createdAt: '2026-05-01T00:00:00.000Z',
        updatedAt: '2026-05-01T00:00:00.000Z',
        deletedAt: null,
        sourceId: 'joplin:abc',
      },
      {
        title: 'Doc',
        content: 'See ![a](attachment:att_dup_456)',
        notebookName: 'Work',
        tags: ['t1'],
        pinned: false,
        favorite: false,
        color: null,
        createdAt: '2026-05-01T00:00:00.000Z',
        updatedAt: '2026-05-01T00:00:00.000Z',
        deletedAt: null,
        sourceId: 'joplin:abc',
      },
    ];
    const existing: NoteItem[] = [
      {
        id: 'n1',
        title: 'Doc',
        content: 'See ![a](attachment:att_old_999)',
        notebookId: 'nb1',
        tags: ['t1'],
        pinned: false,
        favorite: false,
        color: null,
        createdAt: '2026-05-01T00:00:00.000Z',
        updatedAt: '2026-05-01T00:00:00.000Z',
        deletedAt: null,
        importBatchId: 'batch_1',
        importedAt: '2026-05-02T00:00:00.000Z',
        importedSourceId: 'joplin:abc',
        importedContentHash: computeImportedNoteHash('Doc\u0000See ![a](attachment:att_old_999)'),
      },
    ];

    const part = partitionDuplicateNotes(incoming, existing);
    expect(part.duplicateCount).toBe(2);
    expect(part.uniqueNotes).toHaveLength(0);

    // Edit note & verify editedCount is detected
    const editedNotes = [{ ...existing[0], content: 'Edited after import!' }];
    expect(getBatchEditedNotesCount(editedNotes, 'batch_1')).toBe(1);
    const batches = getRecentImportBatches(editedNotes, new Date('2026-05-03T00:00:00.000Z').getTime());
    expect(batches[0].editedCount).toBe(1);

    // Backup export includes attachment payloads
    const dataUrl = `data:image/png;base64,${bytesToBase64(SAMPLE_PNG_BYTES)}`;
    const ws = {
      version: 1,
      notebooks: [],
      tags: [],
      notes: existing,
      attachments: [
        {
          id: 'att_old_999',
          noteId: 'n1',
          filename: 'photo.png',
          mimeType: 'image/png',
          size: SAMPLE_PNG_BYTES.byteLength,
          dataUrl,
          createdAt: '2026-05-01T00:00:00.000Z',
          updatedAt: '2026-05-01T00:00:00.000Z',
          deletedAt: null,
        },
      ],
      shortcuts: [],
      conflicts: [],
      settings: {} as JivanlekhWorkspaceData['settings'],
    };
    const exported = prepareWorkspaceForBackupOrExport(ws);
    expect(exported.attachments[0].dataUrl).toBe(dataUrl);
  });
});
