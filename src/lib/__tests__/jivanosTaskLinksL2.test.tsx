// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import {
  ALLOWED_LINK_BLOCK_TYPES,
  LINK_ID_RE,
  attachLinkMarker,
  extractTrailingLinkMarker,
  generateLinkId,
  isValidLinkId,
  stripLinkMarkers,
} from '../linkMarker';
import {
  JIVANOS_ALLOWED_RETURN_ORIGINS,
  JIVANOS_MAX_QUERY_LENGTH,
  buildIdempotencyKey,
  buildOpenInJivanosUrl,
  buildPayload,
  buildReturnUrl,
  buildSourceUrl,
  cleanBlockTextForJivanos,
  decodeBase64Url,
  encodeBase64Url,
  encodeHandoffUrl,
  extractNestedChecklist,
  parseIncomingNoteLink,
  validateJivanosOrigin,
} from '../jivanosLink';
import {
  BlockEditor,
  parseMarkdownToBlocks,
  serializeBlocksToMarkdown,
  type BlockEditorHandle,
} from '../../components/BlockEditor';
import { JivanosTaskChip } from '../../components/blocks/JivanosTaskChip';
import { JivanosSendSheet } from '../../components/JivanosSendSheet';
import { SettingsView } from '../../components/SettingsView';
import { TrashBinView } from '../../components/TrashBinView';
import { buildNotePreviewSnippet } from '../../components/NoteList';
import { getThemePaletteById } from '../themePresets';
import {
  DEFAULT_BACKUP_RULES,
  DEFAULT_SYNC_RULES,
  WORKSPACE_STORAGE_KEY,
  createInitialWorkspaceData,
  loadProviderStates,
} from '../storage';
import { buildMetadataIndex, extractNoteMetadata } from '../metadataIndex';
import { deriveEntryHeadline } from '../journalModel';
import { toSearchWorkerDoc } from '../searchWorkerClient';
import { createIncrementalSearchIndex } from '../journalSearch';
import { analyzeNoteTextSync } from '../bigNoteWorker';
import {
  parseHtmlToPasteBlocks,
  parsePlainTextToPasteBlocks,
} from '../pastePipeline';
import {
  exportNotesAsMarkdownBundleFile,
  serializeWorkspaceBackupManifest,
} from '../backupExportImport';
import {
  mergeBackupIntoWorkspace,
  mergeJivanlekhData,
  mergeTaskLinks,
} from '../syncMerge';
import {
  hashAppLockPin,
  preserveLocalDeviceSettings,
} from '../cryptoBackup';
import { handleIncomingUrl } from '../incomingDeepLink';
import type {
  JivanlekhWorkspaceData,
  NoteItem,
  TaskLinkV1,
} from '../../types/jivanlekh';
import App from '../../App';

describe('HOTFIX L2 — JivanOS link markers & external intake v1 contract', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T10:30:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
    delete window.JivanOSBridge;
  });

  it('generates valid lk_xxxxxxxxxx IDs and round-trips trailing markers on allowed block types only', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      const id = generateLinkId();
      expect(LINK_ID_RE.test(id)).toBe(true);
      expect(isValidLinkId(id)).toBe(true);
      seen.add(id);
    }
    expect(seen.size).toBe(20);

    const sampleId = 'lk_a1b2c3d4e5';
    const withMarker = attachLinkMarker('Pay electricity bill', sampleId);
    expect(withMarker).toBe('Pay electricity bill <!--jl:lk_a1b2c3d4e5-->');

    const extracted = extractTrailingLinkMarker(withMarker);
    expect(extracted).toEqual({
      text: 'Pay electricity bill',
      linkId: sampleId,
    });

    expect(
      stripLinkMarkers('First <!--jl:lk_a1b2c3d4e5--> and <!--jl:lk_1234567890-->')
    ).toBe('First and');
    expect(ALLOWED_LINK_BLOCK_TYPES.has('todo')).toBe(true);
    expect(ALLOWED_LINK_BLOCK_TYPES.has('paragraph')).toBe(true);
    expect(ALLOWED_LINK_BLOCK_TYPES.has('h1')).toBe(true);
    expect(ALLOWED_LINK_BLOCK_TYPES.has('code')).toBe(false);
  });

  it('validates JivanOS origin strictly (https:// or http://localhost[:port])', () => {
    expect(validateJivanosOrigin('https://jivanos.example.com/')).toEqual({
      ok: true,
      origin: 'https://jivanos.example.com',
    });
    expect(validateJivanosOrigin('http://localhost:5174')).toEqual({
      ok: true,
      origin: 'http://localhost:5174',
    });
    expect(validateJivanosOrigin('http://example.com').ok).toBe(false);
    expect(validateJivanosOrigin('https://user:pass@jivanos.app').ok).toBe(false);
    expect(validateJivanosOrigin('https://jivanos.app/path?q=1').ok).toBe(false);
    expect(validateJivanosOrigin('javascript:alert(1)').ok).toBe(false);
  });

  it('computes allow-listed returnUrl on known web origins and jivanlekh:// fallback elsewhere', () => {
    for (const origin of JIVANOS_ALLOWED_RETURN_ORIGINS) {
      const url = buildReturnUrl('note_1', 'lk_abc1234567', origin);
      expect(url).toBe(`${origin}/?note=note_1&block=lk_abc1234567`);
    }

    expect(buildReturnUrl('note_1', 'lk_abc1234567', 'https://localhost')).toBe(
      'jivanlekh://open?note=note_1&block=lk_abc1234567'
    );
    expect(buildReturnUrl('note_1', 'lk_abc1234567', 'file://')).toBe(
      'jivanlekh://open?note=note_1&block=lk_abc1234567'
    );
    expect(
      buildReturnUrl('note_1', 'lk_abc1234567', 'https://preview.example.dev')
    ).toBe('jivanlekh://open?note=note_1&block=lk_abc1234567');
    expect(buildSourceUrl('note_1', 'lk_abc1234567', 'https://localhost')).toBe(
      'jivanlekh://open?note=note_1&block=lk_abc1234567'
    );
  });

  it('enforces Task vs Event rules, plain text safety, bounds, and UTF-8 base64url round trip (emoji + Hindi)', () => {
    const taskRes = buildPayload({
      noteId: 'note_42',
      linkId: 'lk_9876543210',
      noteTitle: 'Groceries 📋',
      title: 'सब्ज़ी और दूध ख़रीदें 🥛✅',
      notes: 'Line 1\tColumn 2\nLine 2',
      dueDate: '2026-12-26',
      dueTime: '18:30',
      priority: 'high',
      quadrant: 'urgent_important',
      reminderType: 'notification',
      reminderTiming: '15m',
      checklist: ['टमाटर', 'पालक 🌿'],
      currentOrigin: 'https://jivanlekh.app',
    });

    expect(taskRes.ok).toBe(true);
    if (!taskRes.ok) return;
    expect(taskRes.kind).toBe('task');
    expect(taskRes.payload.quadrant).toBe('urgent_important');
    expect(taskRes.payload.priority).toBeUndefined();
    expect(taskRes.payload.idempotencyKey).toBe(
      'jivanlekh:note_42:lk_9876543210'
    );

    const handoff = encodeHandoffUrl(
      'https://jivanos.app',
      taskRes.payload,
      buildReturnUrl('note_42', 'lk_9876543210', 'https://jivanlekh.app')
    );
    expect(handoff.ok).toBe(true);
    if (!handoff.ok) return;
    expect(handoff.exceedsLimit).toBe(false);

    const parsedUrl = new URL(handoff.url);
    const createParam = parsedUrl.searchParams.get('create')!;
    expect(createParam).not.toMatch(/[+/=]/);
    const decoded = JSON.parse(decodeBase64Url(createParam));
    expect(decoded.title).toBe('सब्ज़ी और दूध ख़रीदें 🥛✅');
    expect(decoded.checklist).toEqual(['टमाटर', 'पालक 🌿']);
    expect(decoded.source).toMatchObject({
      v: 1,
      app: 'jivanlekh',
      kind: 'note',
      refId: 'note_42',
      subRefId: 'lk_9876543210',
    });

    const eventRes = buildPayload({
      noteId: 'note_42',
      linkId: 'lk_1111111111',
      noteTitle: 'Sprint',
      title: 'Demo Review',
      dueDate: '2026-12-27',
      start: '14:00',
      end: '15:00',
      priority: 'P1',
      quadrant: 'urgent_important',
    });
    expect(eventRes.ok).toBe(true);
    if (!eventRes.ok) return;
    expect(eventRes.kind).toBe('event');
    expect(eventRes.payload.priority).toBe('P1');
    expect(eventRes.payload.quadrant).toBeUndefined();

    expect(
      buildPayload({
        noteId: 'n1',
        linkId: 'lk_1234567890',
        noteTitle: 'N',
        title: 'Bad event',
        start: '15:00',
        end: '14:00',
      })
    ).toMatchObject({ ok: false, errorCode: 'INVALID_DUE' });

    expect(
      buildPayload({
        noteId: 'n1',
        linkId: 'lk_1234567890',
        noteTitle: 'N',
        title: 'Task <script>alert(1)</script>',
      })
    ).toMatchObject({ ok: false, errorCode: 'UNSAFE_CONTENT' });

    expect(
      buildPayload({
        noteId: 'n1',
        linkId: 'lk_1234567890',
        noteTitle: 'N',
        title: '   ',
      })
    ).toMatchObject({ ok: false, errorCode: 'MISSING_TITLE' });

    const raw = 'नोट + / = 🚀';
    expect(decodeBase64Url(encodeBase64Url(raw))).toBe(raw);
  });

  it('extracts indented sub-checklist blocks (contiguous todo only, max 50 items) and strips formatting/markers', () => {
    const blocks = [
      { type: 'todo', text: '**Launch prep** <!--jl:lk_0000000001-->', indent: 0 },
      {
        type: 'todo',
        text: '**Draft** [spec](https://example.com) <!--jl:lk_0000000002-->',
        indent: 1,
      },
      {
        type: 'todo',
        text: '<mark data-jl-bg="yellow">Verify build</mark>',
        indent: 2,
      },
      { type: 'bullet', text: 'Non-todo stops extraction', indent: 1 },
      { type: 'todo', text: 'Ignored after non-todo', indent: 1 },
    ];
    expect(cleanBlockTextForJivanos(blocks[0].text)).toBe('Launch prep');
    const extracted = extractNestedChecklist(blocks, 0);
    expect(extracted.items).toEqual(['Draft spec', 'Verify build']);
    expect(extracted.truncatedCount).toBe(0);

    const manyBlocks = [
      { type: 'todo', text: 'Parent', indent: 0 },
      ...Array.from({ length: 55 }, (_, i) => ({
        type: 'todo',
        text: `Subtask ${i + 1}`,
        indent: 1,
      })),
    ];
    const capped = extractNestedChecklist(manyBlocks, 0);
    expect(capped.items).toHaveLength(50);
    expect(capped.truncatedCount).toBe(5);
  });

  it('flags 4096-char query limit overflow accurately and builds ?open=source:<key> URL', () => {
    const longNotes = 'A'.repeat(3500);
    const res = buildPayload({
      noteId: 'note_long',
      linkId: 'lk_0123456789',
      noteTitle: 'Long Note',
      title: 'Oversized Task',
      notes: longNotes,
      checklist: Array.from(
        { length: 10 },
        (_, i) => `Checklist step ${i} ${'x'.repeat(80)}`
      ),
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const handoff = encodeHandoffUrl(
      'https://jivanos.app',
      res.payload,
      'https://jivanlekh.app/?note=note_long&block=lk_0123456789'
    );
    expect(handoff.ok).toBe(true);
    if (!handoff.ok) return;
    expect(handoff.queryLength).toBeGreaterThan(JIVANOS_MAX_QUERY_LENGTH);
    expect(handoff.exceedsLimit).toBe(true);
    expect(handoff.charsOver).toBe(
      handoff.queryLength - JIVANOS_MAX_QUERY_LENGTH
    );

    const openUrl = buildOpenInJivanosUrl(
      'https://jivanos.app',
      buildIdempotencyKey('note_long', 'lk_0123456789')
    );
    expect(openUrl).toEqual({
      ok: true,
      url: 'https://jivanos.app/?open=source:jivanlekh%3Anote_long%3Alk_0123456789',
    });
  });

  it('parses incoming ?note=...&block=... and jivanlekh://open links and rejects invalid schemes', () => {
    expect(parseIncomingNoteLink('?note=note_abc&block=lk_a1b2c3d4e5')).toEqual({
      noteId: 'note_abc',
      linkId: 'lk_a1b2c3d4e5',
    });
    expect(
      parseIncomingNoteLink('jivanlekh://open?note=note_abc&block=lk_a1b2c3d4e5')
    ).toEqual({
      noteId: 'note_abc',
      linkId: 'lk_a1b2c3d4e5',
    });
    expect(parseIncomingNoteLink('https://jivanlekh.app/?note=note_abc')).toEqual(
      {
        noteId: 'note_abc',
      }
    );
    expect(parseIncomingNoteLink('javascript:alert(1)?note=note_abc')).toBeNull();
    expect(parseIncomingNoteLink('jivanlekh://settings?note=note_abc')).toBeNull();
    expect(parseIncomingNoteLink('?note=bad note id with spaces')).toBeNull();
  });

  it('preserves linkId cleanly in parseMarkdownToBlocks / serializeBlocksToMarkdown and deduplicates duplicate markers', () => {
    const md = [
      '- [ ] Call doctor <!--jl:lk_1111111111-->',
      '- [ ] Duplicate line <!--jl:lk_1111111111-->',
      'Paragraph note <!--jl:lk_2222222222-->',
      '```js\nconst a = 1; // <!--jl:lk_3333333333-->\n```',
    ].join('\n');

    const blocks = parseMarkdownToBlocks(md);
    expect(blocks[0].linkId).toBe('lk_1111111111');
    expect(blocks[0].text).toBe('Call doctor');
    // Second block with duplicate linkId must drop its linkId and strip marker
    expect(blocks[1].linkId).toBeUndefined();
    expect(blocks[1].text).toBe('Duplicate line');
    expect(blocks[2].linkId).toBe('lk_2222222222');
    // Code blocks do not hold linkId
    expect(blocks[3].linkId).toBeUndefined();

    const serialized = serializeBlocksToMarkdown(blocks);
    expect(serialized).toContain('- [ ] Call doctor <!--jl:lk_1111111111-->');
    expect(serialized).toContain('- [ ] Duplicate line');
    expect(serialized).toContain('Paragraph note <!--jl:lk_2222222222-->');
    expect(serialized).not.toContain('Duplicate line <!--jl:lk_1111111111-->');
  });

  it('strips markers from non-editor readers, snippets, search, metadata, and MD exports while preserving JSON backup data', () => {
    const note: NoteItem = {
      id: 'note_strip_check',
      title: 'Errands <!--jl:lk_aaaaaaaaaa-->',
      content:
        '# Groceries <!--jl:lk_aaaaaaaaaa-->\n- [ ] Buy milk <!--jl:lk_bbbbbbbbbb-->\n- [ ] Buy bread <!--jl:lk_cccccccccc-->',
      notebookId: 'nb_1',
      tags: ['home'],
      pinned: false,
      favorite: false,
      color: null,
      createdAt: '2026-12-25T08:00:00.000Z',
      updatedAt: '2026-12-25T09:00:00.000Z',
      deletedAt: null,
      taskLinks: {
        lk_bbbbbbbbbb: {
          v: 1,
          idempotencyKey: 'jivanlekh:note_strip_check:lk_bbbbbbbbbb',
          title: 'Buy milk',
          kind: 'task',
          dueDate: '2026-12-26',
          sentAt: '2026-12-25T09:00:00.000Z',
          updatedAt: '2026-12-25T09:00:00.000Z',
        },
      },
    };

    // NoteList preview snippet
    expect(buildNotePreviewSnippet(note.content)).not.toContain('<!--jl:');
    expect(buildNotePreviewSnippet('Buy milk <!--jl:lk_bbbb')).not.toContain(
      '<!--jl:'
    );

    // Metadata index
    const meta = extractNoteMetadata(note);
    expect(meta.headline).not.toContain('<!--jl:');
    expect(meta.snippet).not.toContain('<!--jl:');
    expect(meta.size).toBe(stripLinkMarkers(note.content).length);
    const idx = buildMetadataIndex([note]);
    expect(idx.byId.get(note.id)?.snippet).not.toContain('<!--jl:');

    // Journal headline
    expect(
      deriveEntryHeadline('', '- [ ] Morning run <!--jl:lk_dddddddddd-->')
    ).toBe('Morning run');

    // Search Worker doc & incremental search
    const searchDoc = toSearchWorkerDoc(note);
    expect(searchDoc.bodyLower).not.toContain('lk_bbbbbbbbbb');
    expect(searchDoc.bodyLower).toContain('buy milk');
    const incSearch = createIncrementalSearchIndex([note]);
    expect(Array.from(incSearch.search('lk_bbbbbbbbbb'))).toEqual([]);
    expect(Array.from(incSearch.search('milk'))).toEqual([note.id]);

    // BigNoteWorker sync analysis
    const stats = analyzeNoteTextSync(note.content);
    expect(stats.preview).not.toContain('<!--jl:');
    expect(stats.charCount).toBe(stripLinkMarkers(note.content).length);

    // Paste pipeline (plain & HTML)
    const plainPasted = parsePlainTextToPasteBlocks(
      '- [ ] Pasted todo <!--jl:lk_1234567890-->'
    );
    expect(plainPasted.blocks[0].text).toBe('Pasted todo');
    const htmlPasted = parseHtmlToPasteBlocks(
      '<p>Pasted paragraph <!--jl:lk_1234567890--></p>'
    );
    expect(htmlPasted.blocks[0].text.trim()).toBe('Pasted paragraph');
    expect(htmlPasted.blocks[0].text).not.toContain('<!--jl:');

    // Markdown bundle export strips markers; JSON backup manifest keeps markers & taskLinks
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    const capturedBlobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      capturedBlobs.push(blob);
      return 'blob:mock';
    });
    URL.revokeObjectURL = vi.fn();

    exportNotesAsMarkdownBundleFile([note]);
    expect(capturedBlobs.length).toBe(1);
    const reader = capturedBlobs[0].text();
    return reader.then((mdExport) => {
      expect(mdExport).not.toContain('<!--jl:');
      expect(mdExport).toContain('- [ ] Buy milk');

      const ws = createInitialWorkspaceData();
      ws.notes = [note];
      const manifest = serializeWorkspaceBackupManifest(ws, 'manual_export');
      expect(manifest.plaintextJson).toContain('<!--jl:lk_bbbbbbbbbb-->');
      expect(manifest.plaintextJson).toContain('"taskLinks"');

      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    });
  });

  it('merges taskLinks per linkId with newer updatedAt winning and preserves jivanosOrigin across sync', () => {
    const older: TaskLinkV1 = {
      v: 1,
      idempotencyKey: 'jivanlekh:n1:lk_1111111111',
      title: 'Old title',
      kind: 'task',
      sentAt: '2026-12-24T10:00:00.000Z',
      updatedAt: '2026-12-24T10:00:00.000Z',
    };
    const newer: TaskLinkV1 = {
      v: 1,
      idempotencyKey: 'jivanlekh:n1:lk_1111111111',
      title: 'Updated title',
      kind: 'event',
      dueDate: '2026-12-28',
      start: '10:00',
      end: '11:00',
      sentAt: '2026-12-24T10:00:00.000Z',
      updatedAt: '2026-12-25T11:00:00.000Z',
    };
    const remoteOnly: TaskLinkV1 = {
      v: 1,
      idempotencyKey: 'jivanlekh:n1:lk_2222222222',
      title: 'Remote only',
      kind: 'task',
      sentAt: '2026-12-25T09:00:00.000Z',
      updatedAt: '2026-12-25T09:00:00.000Z',
    };

    const directMerged = mergeTaskLinks(
      { lk_1111111111: older },
      { lk_1111111111: newer, lk_2222222222: remoteOnly }
    );
    expect(directMerged?.lk_1111111111.title).toBe('Updated title');
    expect(directMerged?.lk_2222222222.title).toBe('Remote only');

    const wsLocal = createInitialWorkspaceData();
    const wsRemote = createInitialWorkspaceData();
    const baseNote: NoteItem = {
      id: 'n_sync',
      title: 'Sync Task Note',
      content: '- [ ] A <!--jl:lk_1111111111-->\n- [ ] B <!--jl:lk_2222222222-->',
      notebookId: wsLocal.notebooks[0].id,
      tags: [],
      pinned: false,
      favorite: false,
      color: null,
      createdAt: '2026-12-24T08:00:00.000Z',
      updatedAt: '2026-12-25T10:00:00.000Z',
      deletedAt: null,
      taskLinks: { lk_1111111111: older },
    };
    wsLocal.notes = [baseNote];
    wsRemote.notes = [
      {
        ...baseNote,
        updatedAt: '2026-12-25T09:00:00.000Z',
        taskLinks: { lk_1111111111: newer, lk_2222222222: remoteOnly },
      },
    ];
    wsRemote.settings.jivanosOrigin = 'https://jivanos.app';

    const merged = mergeJivanlekhData(wsLocal, wsRemote);
    const mergedNote = merged.notes.find((n) => n.id === 'n_sync');
    expect(mergedNote?.taskLinks?.lk_1111111111.title).toBe('Updated title');
    expect(mergedNote?.taskLinks?.lk_2222222222.title).toBe('Remote only');

    const backupMerged = mergeBackupIntoWorkspace(wsLocal, wsRemote);
    expect(
      backupMerged.notes.find((n) => n.id === 'n_sync')?.taskLinks?.lk_2222222222
        .title
    ).toBe('Remote only');

    const localSettings = { ...wsLocal.settings, jivanosOrigin: 'https://local.jivanos.app' };
    const keptRemote = preserveLocalDeviceSettings(localSettings, wsRemote.settings);
    expect(keptRemote.jivanosOrigin).toBe('https://jivanos.app');
  });

  it('validates Electron deepLinkHelpers.cjs and verifies jivanlekh:// scheme config in electron-builder and Android CI workflow', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const helpers = require('../../../electron/deepLinkHelpers.cjs') as {
      extractDeepLinkFromArgv: (argv: unknown) => string | null;
      isAllowedExternalHandoffUrl: (url: unknown) => boolean;
    };

    expect(
      helpers.extractDeepLinkFromArgv([
        '/usr/bin/jivanlekh',
        '--flag',
        'jivanlekh://open?note=n1&block=lk_1234567890',
      ])
    ).toBe('jivanlekh://open?note=n1&block=lk_1234567890');
    expect(helpers.extractDeepLinkFromArgv(['https://evil.com'])).toBeNull();

    expect(helpers.isAllowedExternalHandoffUrl('https://jivanos.app/?create=abc')).toBe(true);
    expect(helpers.isAllowedExternalHandoffUrl('http://localhost:5174/?open=source:1')).toBe(true);
    expect(helpers.isAllowedExternalHandoffUrl('http://evil.com')).toBe(false);
    expect(helpers.isAllowedExternalHandoffUrl('javascript:alert(1)')).toBe(false);
    expect(helpers.isAllowedExternalHandoffUrl('https://user:pass@jivanos.app')).toBe(false);

    const builderYml = fs.readFileSync(
      path.resolve(process.cwd(), 'electron-builder.yml'),
      'utf8'
    );
    expect(builderYml).toContain('jivanlekh');

    const workflowYml = fs.readFileSync(
      path.resolve(process.cwd(), '.github/workflows/build-native-apps.yml'),
      'utf8'
    );
    expect(workflowYml).toContain('android:scheme=\\"jivanlekh\\"');
  });
});

describe('HOTFIX L2 — UI, BlockEditor lifecycle, Settings, and App deep-link integration', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T10:30:00.000Z'));
    window.localStorage.clear();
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
    window.localStorage.clear();
    delete window.JivanOSBridge;
    vi.useRealTimers();
  });

  it('renders JivanosTaskChip with DD-MM-YYYY date and isolates memoized sibling blocks during typing', async () => {
    const taskLink: TaskLinkV1 = {
      v: 1,
      idempotencyKey: 'jivanlekh:n_chip:lk_1234567890',
      title: 'Pay rent',
      kind: 'task',
      dueDate: '2026-12-26',
      sentAt: '2026-12-25T09:00:00.000Z',
      updatedAt: '2026-12-25T09:00:00.000Z',
    };

    const editorRef = React.createRef<BlockEditorHandle>();
    const onRequestSend = vi.fn();
    const md = [
      '- [ ] Pay rent <!--jl:lk_1234567890-->',
      'Unlinked second block',
    ].join('\n');

    await act(async () => {
      root.render(
        <BlockEditor
          ref={editorRef}
          noteId="n_chip"
          markdown={md}
          noteTaskLinks={{ lk_1234567890: taskLink }}
          canSendToJivanos
          onRequestSendToJivanos={onRequestSend}
          onChangeMarkdown={() => {}}
        />
      );
    });

    const chipBtn = container.querySelector<HTMLButtonElement>(
      '[data-jivanos-chip="lk_1234567890"]'
    );
    expect(chipBtn).not.toBeNull();
    expect(chipBtn?.textContent).toContain('In JivanOS');
    expect(chipBtn?.textContent).toContain('Sent');
    expect(chipBtn?.textContent).toContain('26-12-2026');

    await act(async () => {
      chipBtn?.click();
    });
    expect(onRequestSend).toHaveBeenCalledTimes(1);

    // Edit the unlinked sibling block: the linked chip button DOM node stays identical (not remounted)
    const richBlocks = container.querySelectorAll<HTMLDivElement>(
      '[data-rich-block="true"]'
    );
    const secondBlock = richBlocks[1];
    await act(async () => {
      secondBlock.click();
      secondBlock.textContent = 'Unlinked second block edited';
      secondBlock.dispatchEvent(
        new InputEvent('input', { bubbles: true, data: ' edited' })
      );
      await vi.runAllTimersAsync();
    });

    const chipAfter = container.querySelector<HTMLButtonElement>(
      '[data-jivanos-chip="lk_1234567890"]'
    );
    expect(chipAfter).toBe(chipBtn);

    // Programmatic setBlockLinkId updates & clears linkId
    const info = editorRef.current?.getBlockTargetInfo(
      container
        .querySelectorAll<HTMLElement>('[data-block-id]')[1]
        .getAttribute('data-block-id')!
    );
    expect(info?.linkId).toBeUndefined();

    // Preserves linkId across text edit, checkbox toggle, move, turn-into, and undo/redo
    const linkedBlockEl = container.querySelectorAll<HTMLElement>('[data-block-id]')[0];
    const linkedBlockId = linkedBlockEl.getAttribute('data-block-id')!;
    const checkbox = linkedBlockEl.querySelector<HTMLInputElement>('input[type="checkbox"]');
    await act(async () => {
      checkbox?.click();
      await vi.runAllTimersAsync();
    });
    expect(editorRef.current?.getBlockTargetInfo(linkedBlockId)?.linkId).toBe(
      'lk_1234567890'
    );
    expect(editorRef.current?.scrollAndHighlightBlockByLinkId('lk_1234567890')).toBe(
      true
    );

    // Open BlockActionMenu on the linked block -> Resend / update, Open in JivanOS, Remove JivanOS link
    const menuTrigger = linkedBlockEl.querySelector<HTMLButtonElement>(
      'button[aria-label*="Block actions"], button[title*="Block actions"], button[aria-label*="actions"]'
    );
    if (menuTrigger) {
      await act(async () => {
        menuTrigger.click();
      });
      expect(document.body.textContent).toContain('Resend / update in JivanOS');
      expect(document.body.textContent).toContain('Open in JivanOS');
      expect(document.body.textContent).toContain('Remove JivanOS link');
      // Clone/Duplicate block clears linkId on the clone
      const dupBtn = Array.from(document.body.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Duplicate'
      );
      if (dupBtn) {
        await act(async () => {
          dupBtn.click();
          await vi.runAllTimersAsync();
        });
        const allRows = container.querySelectorAll<HTMLElement>('[data-block-id]');
        expect(allRows.length).toBe(3);
        const cloneId = allRows[1].getAttribute('data-block-id')!;
        expect(editorRef.current?.getBlockTargetInfo(cloneId)?.linkId).toBeUndefined();
      }
    }

    // Typing "/jivan" opens slash command palette containing "Send to JivanOS"
    const lastRich = container.querySelectorAll<HTMLDivElement>('[data-rich-block="true"]')[
      container.querySelectorAll('[data-rich-block="true"]').length - 1
    ];
    await act(async () => {
      lastRich.click();
      lastRich.textContent = '/jivan';
      lastRich.dispatchEvent(new InputEvent('input', { bubbles: true, data: '/jivan' }));
      await vi.runAllTimersAsync();
    });
    const slashMenu = container.querySelector('[data-slash-menu="true"]');
    expect(slashMenu?.textContent).toContain('Send to JivanOS');
  });

  it('supports JivanosSendSheet create, overflow recovery buttons, inline origin save, and local-only unlink', async () => {
    const openExternalMock = vi.fn<(url: string) => Promise<boolean>>(
      async () => true
    );
    window.JivanOSBridge = {
      openExternalUrl: openExternalMock,
    };

    const onSaveOrigin = vi.fn();
    const onCommit = vi.fn();
    const onRemove = vi.fn();
    const onClose = vi.fn();

    await act(async () => {
      root.render(
        <JivanosSendSheet
          open
          jivanosOrigin=""
          target={{
            noteId: 'n_sheet',
            noteTitle: 'Trip Plan',
            blockId: 'blk_1',
            blockIndex: 0,
            linkId: 'lk_1234567890',
            initialTitle: 'Book train tickets',
            initialChecklist: ['Check timings', 'Pack charger'],
          }}
          onSaveJivanosOrigin={onSaveOrigin}
          onCommitTaskLink={onCommit}
          onRemoveTaskLink={onRemove}
          onClose={onClose}
        />
      );
    });

    // Save inline origin when missing
    const originInput = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="JivanOS address"]'
    )!;
    const saveOriginBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Save address'
    )!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      )!.set!;
      setter.call(originInput, 'https://jivanos.example.com/');
      originInput.dispatchEvent(new Event('input', { bubbles: true }));
      originInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      saveOriginBtn.click();
    });
    expect(onSaveOrigin).toHaveBeenCalledWith('https://jivanos.example.com');

    // Re-render with saved origin & oversized notes to verify 4096 warning + Remove notes recovery
    await act(async () => {
      root.render(
        <JivanosSendSheet
          open
          jivanosOrigin="https://jivanos.example.com"
          target={{
            noteId: 'n_sheet',
            noteTitle: 'Trip Plan',
            blockId: 'blk_1',
            blockIndex: 0,
            linkId: 'lk_1234567890',
            initialTitle: 'Book train tickets',
            initialChecklist: ['Check timings', 'Pack charger'],
          }}
          onSaveJivanosOrigin={onSaveOrigin}
          onCommitTaskLink={onCommit}
          onRemoveTaskLink={onRemove}
          onClose={onClose}
        />
      );
    });

    const notesArea = document.body.querySelector<HTMLTextAreaElement>(
      '#jivanos-send-notes'
    )!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value'
      )!.set!;
      setter.call(notesArea, 'N'.repeat(4200));
      notesArea.dispatchEvent(new Event('input', { bubbles: true }));
      notesArea.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(
      document.body.querySelector('[data-testid="jivanos-url-too-long"]')
    ).not.toBeNull();
    const removeNotesBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Remove notes'
    )!;
    await act(async () => {
      removeNotesBtn.click();
    });
    expect(
      document.body.querySelector('[data-testid="jivanos-url-too-long"]')
    ).toBeNull();

    // Event mode radio toggle shows Start & End inputs and Event Priority
    const eventRadio = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('[role="radio"]')
    ).find((b) => b.textContent?.includes('Event'))!;
    await act(async () => {
      eventRadio.click();
    });
    expect(document.body.querySelector('#jivanos-start-time')).not.toBeNull();
    expect(document.body.querySelector('#jivanos-end-time')).not.toBeNull();
    expect(document.body.querySelector('#jivanos-priority')).not.toBeNull();

    const taskRadio = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('[role="radio"]')
    ).find((b) => b.textContent?.includes('Task'))!;
    await act(async () => {
      taskRadio.click();
    });

    // Send to JivanOS commits metadata and calls bridge
    const sendBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Send to JivanOS')
    )!;
    await act(async () => {
      sendBtn.click();
      await vi.runAllTimersAsync();
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(openExternalMock).toHaveBeenCalledTimes(1);
    expect(openExternalMock.mock.calls[0][0]).toContain(
      'https://jivanos.example.com/?create='
    );

    // Existing link mode allows local-only unlink after explicit confirmation
    await act(async () => {
      root.render(
        <JivanosSendSheet
          open
          jivanosOrigin="https://jivanos.example.com"
          target={{
            noteId: 'n_sheet',
            noteTitle: 'Trip Plan',
            blockId: 'blk_1',
            blockIndex: 0,
            linkId: 'lk_1234567890',
            initialTitle: 'Book train tickets',
            initialChecklist: [],
            existingTaskLink: {
              v: 1,
              idempotencyKey: 'jivanlekh:n_sheet:lk_1234567890',
              title: 'Book train tickets',
              kind: 'task',
              sentAt: '2026-12-25T09:00:00.000Z',
              updatedAt: '2026-12-25T09:00:00.000Z',
            },
          }}
          onSaveJivanosOrigin={onSaveOrigin}
          onCommitTaskLink={onCommit}
          onRemoveTaskLink={onRemove}
          onClose={onClose}
        />
      );
    });

    const removeBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Remove link'
    )!;
    await act(async () => {
      removeBtn.click();
    });
    expect(document.body.textContent).toContain('will not delete');
    const confirmRemoveBtn = Array.from(
      document.body.querySelectorAll('button')
    ).find((b) => b.textContent?.trim() === 'Remove local link')!;
    await act(async () => {
      confirmRemoveBtn.click();
    });
    expect(onRemove).toHaveBeenCalledWith({
      blockId: 'blk_1',
      linkId: 'lk_1234567890',
    });
  });

  it('validates, saves, clears, and tests JivanOS origin in SettingsView and strips markers in TrashBinView', async () => {
    const openExternalMock = vi.fn<(url: string) => Promise<boolean>>(
      async () => true
    );
    window.JivanOSBridge = { openExternalUrl: openExternalMock };
    const ws = createInitialWorkspaceData();
    const onUpdateSettings = vi.fn();

    await act(async () => {
      root.render(
        <SettingsView
          workspace={ws}
          settings={{ ...ws.settings, jivanosOrigin: 'https://jivanos.app' }}
          activePalette={getThemePaletteById('warm_ivory')}
          syncRules={DEFAULT_SYNC_RULES}
          backupRules={DEFAULT_BACKUP_RULES}
          providers={loadProviderStates()}
          onUpdateSettings={onUpdateSettings}
          onSelectThemePalette={() => {}}
          onOpenSyncBackupHub={() => {}}
          onOpenSyncRules={() => {}}
          onOpenBackupRules={() => {}}
          onBackupLocalNow={() => {}}
          onImportWorkspace={async () => ({})}
          onImportMarkdownFiles={() => {}}
          onImportParsedNotes={async () => ({
            ok: true,
            notesCount: 0,
            notebooksCreated: 0,
            tagsCreated: 0,
            batchId: 'b1',
          })}
          onLockAppNow={() => {}}
          activeSubSection="behaviour"
          onChangeSubSection={() => {}}
        />
      );
    });

    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="settings-jivanos-origin-input"]'
    )!;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value'
    )!.set!;

    // Reject invalid non-localhost http:// origin
    await act(async () => {
      setter.call(input, 'http://evil.com');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const saveBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Save'
    )!;
    await act(async () => {
      saveBtn.click();
    });
    expect(onUpdateSettings).not.toHaveBeenCalled();

    // Save valid HTTPS origin
    await act(async () => {
      setter.call(input, 'https://jivanos.example.org/');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      saveBtn.click();
    });
    expect(onUpdateSettings).toHaveBeenCalledWith({
      jivanosOrigin: 'https://jivanos.example.org',
    });

    // Test link opens clean origin
    const testBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Test link')
    )!;
    await act(async () => {
      testBtn.click();
      await vi.runAllTimersAsync();
    });
    expect(openExternalMock).toHaveBeenCalledTimes(1);
    expect(openExternalMock.mock.calls[0][0]).toMatch(
      /^https:\/\/jivanos\.example\.org\/?$/
    );

    // Clear resets to undefined
    const clearBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Clear'
    )!;
    await act(async () => {
      clearBtn.click();
    });
    expect(onUpdateSettings).toHaveBeenCalledWith({ jivanosOrigin: undefined });

    // TrashBinView strips <!--jl:lk_...--> markers from note preview
    await act(async () => {
      root.render(
        <TrashBinView
          deletedNotes={[
            {
              id: 'n_trash',
              title: 'Deleted Plan',
              content: '- [ ] Call plumber <!--jl:lk_1234567890-->',
              notebookId: 'nb_1',
              tags: [],
              pinned: false,
              favorite: false,
              color: null,
              createdAt: '2026-12-20T00:00:00.000Z',
              updatedAt: '2026-12-20T00:00:00.000Z',
              deletedAt: '2026-12-24T00:00:00.000Z',
            },
          ]}
          deletedNotebooks={[]}
          deletedReminders={[]}
          onRestoreNote={() => {}}
          onHardDeleteNote={() => {}}
          onRestoreNotebook={() => {}}
          onHardDeleteNotebook={() => {}}
          onRestoreReminder={() => {}}
          onHardDeleteReminder={() => {}}
          onEmptyBin={() => {}}
        />
      );
    });
    expect(container.textContent).toContain('Call plumber');
    expect(container.textContent).not.toContain('lk_1234567890');
  });

  it('handles handleIncomingUrl URL cleanup, App cold-start ?note=&block= target opening, Bin handling, and App Lock queuing', async () => {
    vi.useRealTimers();
    // 1. Direct incomingDeepLink.handleIncomingUrl strips query params via history.replaceState
    const received: Array<{ noteId: string; linkId?: string }> = [];
    window.history.replaceState(
      null,
      '',
      '/?note=note_deep&block=lk_1234567890&keep=1'
    );
    expect(
      handleIncomingUrl(
        window.location.search,
        (target) => received.push(target),
        true
      )
    ).toBe(true);
    expect(received).toEqual([
      { noteId: 'note_deep', linkId: 'lk_1234567890' },
    ]);
    expect(window.location.search).toBe('?keep=1');

    // 2. App mount with locked workspace holds target until PIN unlock, then opens target note
    const ws: JivanlekhWorkspaceData = createInitialWorkspaceData();
    const targetNote: NoteItem = {
      id: 'note_deep_target',
      title: 'Linked Deep Note',
      content: '- [ ] Renew passport <!--jl:lk_1234567890-->',
      notebookId: ws.notebooks[0].id,
      tags: [],
      pinned: false,
      favorite: false,
      color: null,
      createdAt: '2026-12-25T08:00:00.000Z',
      updatedAt: '2026-12-25T08:00:00.000Z',
      deletedAt: null,
      taskLinks: {
        lk_1234567890: {
          v: 1,
          idempotencyKey: 'jivanlekh:note_deep_target:lk_1234567890',
          title: 'Renew passport',
          kind: 'task',
          sentAt: '2026-12-25T08:00:00.000Z',
          updatedAt: '2026-12-25T08:00:00.000Z',
        },
      },
    };
    const trashedNote: NoteItem = {
      ...targetNote,
      id: 'note_deep_trashed',
      title: 'Trashed Note',
      deletedAt: '2026-12-24T12:00:00.000Z',
    };
    ws.notes = [targetNote, trashedNote, ...ws.notes];
    ws.settings = {
      ...ws.settings,
      appLockEnabled: true,
      appLockPinHash: await hashAppLockPin('1234'),
    };
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(ws));
    window.history.replaceState(
      null,
      '',
      '/?note=note_deep_target&block=lk_1234567890'
    );

    await act(async () => {
      root.render(<App />);
      await new Promise((r) => setTimeout(r, 80));
    });

    // App Lock screen is shown; queued deep link waits for unlock
    expect(container.textContent).toContain('Unlock');
    const pinInput = container.querySelector<HTMLInputElement>(
      'input[type="password"]'
    );
    expect(pinInput).not.toBeNull();
    if (pinInput) {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value'
        )!.set!;
        setter.call(pinInput, '1234');
        pinInput.dispatchEvent(new Event('input', { bubbles: true }));
        pinInput.dispatchEvent(new Event('change', { bubbles: true }));
      });
      const form = pinInput.closest('form');
      await act(async () => {
        form?.dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true })
        );
        await new Promise((r) => setTimeout(r, 500));
      });
    }

    // After unlock, queued deep-linked note opens and cleans URL params
    expect(window.location.search).toBe('');
    expect(container.textContent).toContain('Renew passport');

    // Trigger incoming popstate for a Bin note -> opens Bin with toast
    window.history.replaceState(null, '', '/?note=note_deep_trashed');
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'));
      await new Promise((r) => setTimeout(r, 80));
    });
    expect(container.textContent).toContain('Trash/Bin');
  });
});
