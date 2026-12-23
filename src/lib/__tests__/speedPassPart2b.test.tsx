// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoteItem } from '../../types/jivanlekh';
import { stripInlineFormatting } from '../stripInlineFormatting';
import {
  createEditorHistoryStore,
  recordHistoryEdit,
  redoHistoryStep,
  undoHistoryStep,
} from '../editorHistory';
import {
  buildMetadataIndex,
  buildMetadataIndexInBatches,
  METADATA_INDEX_BATCH_SIZE,
} from '../metadataIndex';
import {
  BIG_NOTE_THRESHOLD_BYTES,
  analyzeNoteTextAsync,
  analyzeNoteTextSync,
  isBigNoteContent,
} from '../bigNoteWorker';
import { createSearchWorkerClient } from '../searchWorkerClient';
import {
  decryptAesGcmOffThread,
  encryptAesGcmOffThread,
} from '../cryptoWorkerClient';
import {
  getSharedTickerCounts,
  subscribeSharedTicker,
} from '../sharedTicker';
import {
  resetIdlePrefetchCacheForTests,
  scheduleIdlePrefetch,
} from '../idlePrefetch';
import { clearImageCacheForTests, isImageCachedSync, markImageCached } from '../../utils/motion';
import { ClockCard } from '../../components/clock/ClockCard';

function makeNote(overrides: Partial<NoteItem>): NoteItem {
  const now = '2026-12-22T10:00:00.000Z';
  return {
    id: overrides.id ?? `n_${Math.random().toString(36).slice(2, 8)}`,
    title: overrides.title ?? 'Title',
    content: overrides.content ?? '',
    notebookId: overrides.notebookId ?? null,
    tags: overrides.tags ?? [],
    pinned: overrides.pinned ?? false,
    favorite: overrides.favorite ?? false,
    locked: overrides.locked ?? false,
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    deletedAt: overrides.deletedAt ?? null,
    ...overrides,
  };
}

describe('PART 2B — Typing path, big-note mode, metadata batching, workers, timers & bundle guard', () => {
  beforeEach(() => {
    vi.useRealTimers();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    clearImageCacheForTests();
    resetIdlePrefetchCacheForTests();
  });

  it('stripInlineFormatting strips markdown/HTML/math without loading heavy editor modules', () => {
    expect(stripInlineFormatting('Plain text')).toBe('Plain text');
    expect(stripInlineFormatting('**bold** and [site](https://example.com) and $x^2$')).toBe(
      'bold and site and x^2'
    );
    expect(stripInlineFormatting('<u>hi</u>\u200B `code` ~~old~~ ==mark==')).toBe(
      'hi code old mark'
    );
    expect(stripInlineFormatting('Cost is $50 or $60')).toBe('Cost is $50 or $60');
  });

  it('stores compact diff patches in editorHistory instead of full 100 KB snapshots', () => {
    const store = createEditorHistoryStore();
    const base = 'Paragraph content line. '.repeat(4500); // ~108 KB
    const edited = base.slice(0, 50000) + 'X' + base.slice(50000);

    recordHistoryEdit(store, 'big1', base, edited, { structural: true });
    // Single-char edit patch must be vastly smaller than a 108 KB body snapshot
    expect(store.byNoteId.big1.totalBytes).toBeLessThan(200);

    const undone = undoHistoryStep(store, 'big1', edited);
    expect(undone).toBe(base);
    const redone = redoHistoryStep(store, 'big1', base);
    expect(redone).toBe(edited);
  });

  it('extends existing metadataIndex with snippet/size/starred and batches/pauses cleanly', async () => {
    let vaultedReads = 0;
    const vaulted = makeNote({
      id: 'vaulted_1',
      title: 'Private',
      locked: true,
      favorite: true,
    });
    Object.defineProperty(vaulted, 'content', {
      get() {
        vaultedReads += 1;
        return 'TOP_SECRET_VALUE';
      },
      enumerable: true,
    });

    const notes: NoteItem[] = [
      vaulted,
      ...Array.from({ length: 18 }, (_, i) =>
        makeNote({
          id: `b_${i}`,
          title: `Note ${i}`,
          content: `Hello snippet ${i} body text`,
          favorite: i % 2 === 0,
        })
      ),
    ];

    const syncIdx = buildMetadataIndex(notes);
    expect(vaultedReads).toBe(0);
    expect(syncIdx.byId.get('vaulted_1')?.snippet).toBe('');
    expect(syncIdx.byId.get('vaulted_1')?.size).toBe(0);
    expect(syncIdx.byId.get('vaulted_1')?.starred).toBe(true);
    expect(syncIdx.byId.get('b_0')?.snippet).toContain('Hello snippet 0');
    expect(syncIdx.byId.get('b_0')?.size).toBeGreaterThan(0);

    // Pause once then resume to completion in 6-note batches
    let pauseChecks = 0;
    const progress: number[] = [];
    const batchIdx = await buildMetadataIndexInBatches(notes, {
      batchSize: METADATA_INDEX_BATCH_SIZE,
      shouldPause: () => {
        pauseChecks += 1;
        return pauseChecks === 2;
      },
      yieldFn: () => Promise.resolve(),
      onProgress: (done) => progress.push(done),
    });

    expect(batchIdx).not.toBeNull();
    expect(vaultedReads).toBe(0);
    expect(batchIdx!.byId.size).toBe(notes.length);
    expect(progress[0]).toBe(METADATA_INDEX_BATCH_SIZE);

    // Abort cancels cleanly
    const ac = new AbortController();
    ac.abort();
    const aborted = await buildMetadataIndexInBatches(notes, { signal: ac.signal });
    expect(aborted).toBeNull();
  });

  it('activates big-note analysis mode above 64 KB with parity between sync and async paths', async () => {
    const small = 'short note';
    const big = 'alpha beta gamma delta\n'.repeat(3200); // > 64 KB
    expect(isBigNoteContent(small)).toBe(false);
    expect(isBigNoteContent(big)).toBe(true);
    expect(BIG_NOTE_THRESHOLD_BYTES).toBe(64 * 1024);

    const syncRes = analyzeNoteTextSync(big);
    const asyncRes = await analyzeNoteTextAsync(big);
    expect(asyncRes).toEqual(syncRes);
    expect(asyncRes.isBigNote).toBe(true);
    expect(asyncRes.wordCount).toBe(12800);
    expect(asyncRes.lineCount).toBe(3201);
  });

  it('searchWorkerClient syncs only changed/removed diffs and never indexes vaulted bodies', async () => {
    const client = createSearchWorkerClient();
    const n1 = makeNote({ id: 's1', title: 'Alpha', content: 'unique_token_alpha' });
    const n2 = makeNote({ id: 's2', title: 'Beta', content: 'other' });
    const v1 = makeNote({ id: 'v1', title: 'Vault', locked: true });
    Object.defineProperty(v1, 'content', {
      get() {
        return 'SECRET_VAULT_TOKEN';
      },
      enumerable: true,
    });

    expect(client.syncDiff([n1, n2, v1])).toEqual({ upserted: 3, removed: 0 });
    // Unchanged array produces zero diffs
    expect(client.syncDiff([n1, n2, v1])).toEqual({ upserted: 0, removed: 0 });
    // Updating 1 note + removing 1 note sends only that diff
    const n2Updated = makeNote({
      id: 's2',
      title: 'Beta updated',
      content: 'new_token_beta',
      updatedAt: '2026-12-22T12:00:00.000Z',
    });
    expect(client.syncDiff([n2Updated, v1])).toEqual({ upserted: 1, removed: 1 });

    expect(Array.from(await client.search('new_token_beta'))).toEqual(['s2']);
    expect((await client.search('unique_token_alpha')).size).toBe(0);
    expect((await client.search('SECRET_VAULT_TOKEN')).size).toBe(0);
    client.dispose();
  });

  it('encrypts and decrypts large payloads cleanly via cryptoWorkerClient', async () => {
    if (typeof crypto === 'undefined' || !crypto.subtle) return;
    const key = crypto.getRandomValues(new Uint8Array(32));
    const plain = new TextEncoder().encode('Hello large payload! '.repeat(2000)); // > 32 KB
    const enc = await encryptAesGcmOffThread(key, plain);
    const dec = await decryptAesGcmOffThread(key, enc.iv, enc.ciphertext);
    expect(new TextDecoder().decode(dec)).toBe(new TextDecoder().decode(plain));
  });

  it('caps decodedImageSrcCache at 300 entries to prevent unbounded growth', () => {
    for (let i = 0; i < 350; i++) {
      markImageCached(`https://example.invalid/img_${i}.png`);
    }
    expect(isImageCachedSync('https://example.invalid/img_0.png')).toBe(false);
    expect(isImageCachedSync('https://example.invalid/img_349.png')).toBe(true);
  });

  it('shares a single ticker, pauses when hidden, and cleans up ClockCard cleanly', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 22, 12, 0, 0, 0));
    const origVis = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    const setVis = (val: 'visible' | 'hidden') => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => val,
      });
      document.dispatchEvent(new Event('visibilitychange'));
    };

    try {
      setVis('visible');
      const a = vi.fn();
      const b = vi.fn();
      const unsubA = subscribeSharedTicker('second', a);
      const unsubB = subscribeSharedTicker('second', b);
      expect(getSharedTickerCounts().secondListeners).toBe(2);
      expect(getSharedTickerCounts().secondActive).toBe(true);

      vi.advanceTimersByTime(1100);
      expect(a).toHaveBeenCalledTimes(1);
      expect(b).toHaveBeenCalledTimes(1);

      setVis('hidden');
      expect(getSharedTickerCounts().secondActive).toBe(false);
      vi.advanceTimersByTime(5000);
      expect(a).toHaveBeenCalledTimes(1);

      unsubA();
      unsubB();
      expect(getSharedTickerCounts().secondListeners).toBe(0);

      // ClockCard with showSeconds={false} subscribes to minute cadence only
      const host = document.createElement('div');
      document.body.appendChild(host);
      const root: Root = createRoot(host);
      setVis('visible');
      act(() => {
        root.render(<ClockCard showSeconds={false} />);
      });
      expect(getSharedTickerCounts().minuteListeners).toBe(1);
      expect(getSharedTickerCounts().secondListeners).toBe(0);
      act(() => {
        root.unmount();
      });
      host.remove();
      expect(getSharedTickerCounts().minuteListeners).toBe(0);
    } finally {
      if (origVis) Object.defineProperty(document, 'visibilityState', origVis);
      vi.useRealTimers();
    }
  });

  it('schedules and cancels idle prefetch tasks safely', () => {
    vi.useFakeTimers();
    const ran: string[] = [];
    const cancel = scheduleIdlePrefetch(
      [{ id: 'test:1', run: () => { ran.push('one'); } }],
      { initialDelayMs: 100 }
    );
    cancel();
    vi.advanceTimersByTime(5000);
    expect(ran).toEqual([]);
    vi.useRealTimers();
  });

  it('enforces bundle guard: heavy/lazy modules stay strictly outside the main index chunk', () => {
    const assetsDir = path.resolve(__dirname, '../../../dist/assets');
    if (!fs.existsSync(assetsDir)) return;
    const files = fs.readdirSync(assetsDir);
    const mainFile = files.find((f) => /^index-.*\.js$/.test(f));
    expect(mainFile).toBeTruthy();
    const src = fs.readFileSync(path.join(assetsDir, mainFile!), 'utf8');

    // No heavy module code banners inside index-*.js
    const forbiddenBanners = [
      'src/components/blocks/excaliself/',
      'src/components/blocks/SketchpadBlock',
      'src/components/blocks/MindMapBlock',
      'src/components/blocks/SimpleFlowchartBuilder',
      'src/components/blocks/NetworkTopologyBlock',
      'src/components/DiagnosticsPanel',
      'src/components/JournalView',
      'src/components/SettingsView',
      'src/components/SyncBackupPanel',
      'src/components/NotesImporterPanel',
      'src/lib/inlineRichText.ts',
      'src/lib/notesImporter.ts',
      'src/lib/selfTest.ts',
    ];
    for (const marker of forbiddenBanners) {
      expect(src).not.toContain(`// ${marker}`);
    }
    expect(src).not.toContain('createMindMapStarterElements');
    // Main bundle byte ceiling recorded after PART 2B optimization (down from 741,859 bytes)
    expect(fs.statSync(path.join(assetsDir, mainFile!)).size).toBeLessThanOrEqual(702971);
  });
});
