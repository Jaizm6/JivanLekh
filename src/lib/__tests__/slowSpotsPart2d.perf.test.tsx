import { describe, expect, it } from 'vitest';
import {
  parseMarkdownToBlocks,
  serializeBlocksToMarkdown,
  type EditorBlock,
} from '../../components/BlockEditor';
import { parseClipboardPayloadAsync } from '../pastePipeline';
import { serializeWorkspaceBackupManifest } from '../backupExportImport';
import { prepareBackupPayloadOffThread } from '../backupWorkerClient';
import { getCachedMetadataIndex } from '../metadataIndex';
import { createIncrementalSearchIndex } from '../journalSearch';
import type { JivanlekhWorkspaceData, NoteItem } from '../../types/jivanlekh';

/**
 * Serial timing suite for PART 2D (no Chromium/Playwright binary available in
 * this container, so we enforce strict 1/6 slow-CPU dev-machine limits:
 *   - target: <= 8.3 ms per UI-thread task (<= 50 ms at 6x throttle)
 *   - hard limit: <= 16.6 ms per UI-thread task (<= 100 ms at 6x throttle)
 * Protocol: 1 warm-up + median of 5 runs.
 */
const DEV_TARGET_MS = 8.3;
const DEV_HARD_LIMIT_MS = 16.6;

function medianOf5(fn: () => void): number {
  fn(); // warm-up
  const samples: number[] = [];
  for (let i = 0; i < 5; i += 1) {
    const t0 = performance.now();
    fn();
    samples.push(performance.now() - t0);
  }
  samples.sort((a, b) => a - b);
  return samples[2];
}

function buildMixedNote(targetBytes: number): string {
  const chunk = [
    '## Rollout Section',
    '- [ ] Check SW-CORE-01 uplink status',
    '- [x] Save pre-change config',
    '- Bullet item with **bold** and ==highlight== and `show bgp summary`',
    '1. First step with [docs](https://example.com)',
    '2. Second step',
    '```bash',
    'interface Et1',
    ' description Spine',
    '```',
    '',
  ].join('\n');
  let out = '';
  while (out.length < targetBytes) out += `${chunk}\n`;
  return out.slice(0, targetBytes);
}

function buildFixture18Notes60Kb(): JivanlekhWorkspaceData {
  const bigBody = buildMixedNote(60 * 1024);
  const notes: NoteItem[] = Array.from({ length: 18 }, (_, i) => ({
    id: `n_${i + 1}`,
    title: i === 0 ? 'Big Runbook' : `Note ${i + 1}`,
    content: i === 0 ? bigBody : buildMixedNote(4000),
    tags: ['ops', 'net'],
    notebookId: 'nb_1',
    workspaceId: 'ws_1',
    kind: i % 3 === 0 ? 'journal' : 'note',
    pinned: i === 0,
    favorite: false,
    locked: false,
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-23T08:00:00.000Z',
  }));
  return {
    schemaVersion: 2,
    workspaces: [{ id: 'ws_1', name: 'Main', createdAt: '2026-12-01T00:00:00.000Z' }],
    notebooks: [
      {
        id: 'nb_1',
        name: 'Ops',
        workspaceId: 'ws_1',
        color: 'emerald',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    notes,
    tags: [],
    attachments: [],
    shortcuts: [],
    conflicts: [],
    settings: {},
  } as unknown as JivanlekhWorkspaceData;
}

describe('PART 2D — Serial timing suite (1/6 slow-CPU budgets)', () => {
  it('keeps single-block edit serialize on a 60 KB note within <= 8.3 ms (<= 50 ms @ 6x)', () => {
    const ws = buildFixture18Notes60Kb();
    const baseBlocks = parseMarkdownToBlocks(ws.notes[0].content);
    serializeBlocksToMarkdown(baseBlocks); // populate per-block WeakMap cache

    const editMed = medianOf5(() => {
      const next: EditorBlock[] = baseBlocks.slice();
      const targetIdx = Math.floor(next.length / 2);
      next[targetIdx] = { ...next[targetIdx], text: `${next[targetIdx].text}a` };
      serializeBlocksToMarkdown(next);
    });
    expect(editMed).toBeLessThanOrEqual(DEV_TARGET_MS);
  });

  it('keeps checklist toggle and Enter block insert within <= 8.3 ms (<= 50 ms @ 6x)', () => {
    const ws = buildFixture18Notes60Kb();
    const baseBlocks = parseMarkdownToBlocks(ws.notes[0].content);
    const todoIdx = baseBlocks.findIndex((b) => b.type === 'todo');
    serializeBlocksToMarkdown(baseBlocks);

    const toggleMed = medianOf5(() => {
      const next = baseBlocks.slice();
      next[todoIdx] = { ...next[todoIdx], checked: !next[todoIdx].checked };
      serializeBlocksToMarkdown(next);
    });
    const enterMed = medianOf5(() => {
      const next = baseBlocks.slice();
      next.splice(todoIdx + 1, 0, {
        id: `b_ins_${Math.random()}`,
        type: 'todo',
        text: '',
        checked: false,
      });
      serializeBlocksToMarkdown(next);
    });
    expect(toggleMed).toBeLessThanOrEqual(DEV_TARGET_MS);
    expect(enterMed).toBeLessThanOrEqual(DEV_TARGET_MS);
  });

  it('keeps 30 KB async paste parse slices within <= 16.6 ms hard limit (<= 100 ms @ 6x)', async () => {
    const paste30k = buildMixedNote(30 * 1024);
    await parseClipboardPayloadAsync({ plain: paste30k }); // warm-up
    const slices: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const res = await parseClipboardPayloadAsync({ plain: paste30k });
      slices.push(res.stats.maxChunkMs);
    }
    slices.sort((a, b) => a - b);
    expect(slices[2]).toBeLessThanOrEqual(DEV_HARD_LIMIT_MS);
  });

  it('keeps metadata index + search upsert within <= 8.3 ms (<= 50 ms @ 6x)', () => {
    const ws = buildFixture18Notes60Kb();
    const idx = createIncrementalSearchIndex(ws.notes);
    const med = medianOf5(() => {
      const mutated = ws.notes.map((n, i) =>
        i === 0 ? { ...n, content: `${n.content}x` } : n
      );
      getCachedMetadataIndex(mutated);
      idx.upsert(mutated[0]);
    });
    expect(med).toBeLessThanOrEqual(DEV_TARGET_MS);
  });

  it('keeps scheduled backup UI-thread handoff within <= 8.3 ms when offloaded to Worker', async () => {
    const ws = buildFixture18Notes60Kb();
    const mockWorker = {
      onmessage: null as ((ev: MessageEvent) => void) | null,
      onerror: null as ((ev: ErrorEvent) => void) | null,
      postMessage(req: { id: number }) {
        queueMicrotask(() => {
          mockWorker.onmessage?.({
            data: {
              id: req.id,
              ok: true,
              itemCount: 19,
              uploadText: '{}',
              sizeBytes: 2,
              contentHash: 'h',
            },
          } as MessageEvent);
        });
      },
      terminate() {},
    };

    // Warm up
    await prepareBackupPayloadOffThread({
      workspace: ws,
      destinationId: 'local_device',
      filename: 'b.json',
      now: new Date(),
      shouldEncrypt: true,
      password: 'Pass!',
      compact: true,
      workerFactory: () => mockWorker as unknown as Worker,
    });

    const samples: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const t0 = performance.now();
      await prepareBackupPayloadOffThread({
        workspace: ws,
        destinationId: 'local_device',
        filename: 'b.json',
        now: new Date(),
        shouldEncrypt: true,
        password: 'Pass!',
        compact: true,
        workerFactory: () => mockWorker as unknown as Worker,
      });
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    expect(samples[2]).toBeLessThanOrEqual(DEV_TARGET_MS);

    // Compact JSON is smaller than pretty-printed JSON
    const pretty = serializeWorkspaceBackupManifest(ws, 'local_device', new Date(), false);
    const compact = serializeWorkspaceBackupManifest(ws, 'local_device', new Date(), true);
    expect(compact.plaintextJson.length).toBeLessThan(pretty.plaintextJson.length);
  });
});
