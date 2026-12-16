import { describe, expect, it } from 'vitest';
import type { JivanlekhWorkspaceData } from '../../types/jivanlekh';
import {
  CURRENT_WORKSPACE_SCHEMA_VERSION,
  WORKSPACE_STORAGE_KEY,
  loadWorkspaceData,
  saveWorkspaceData,
} from '../storage';
import {
  getOrCreateSessionMasterKey,
  sealNoteForStorage,
  stripUnreadableNoteFields,
} from '../cryptoXChaCha';
import { writeLocalStorageVerified } from '../storageErrors';
import { computeWorkspaceHash } from '../providers';
import { extractNoteProgress } from '../expenseParser';
import { mergeJivanlekhData } from '../syncMerge';
import { serializeWorkspaceForSync } from '../cryptoBackup';
import { stripInlineFormatting } from '../inlineRichText';
import { buildSyntheticWorkspace } from './syntheticWorkspaceFixture';

/**
 * Exact copy of NoteList.tsx's buildNotePreviewSnippet for baseline measurement
 * without modifying production source files beforehand.
 */
function buildNotePreviewSnippetBaseline(content: string): string {
  if (!content) return '';
  const slice = content.length > 3200 ? content.slice(0, 3200) : content;
  const cleanedFences = slice.includes(':::')
    ? slice
        .replace(/:::sketch\b[\s\S]*?:::/gi, ' [Sketch] ')
        .replace(/:::voice\b[\s\S]*?:::/gi, ' [Voice Memo] ')
        .replace(/:::video\b[\s\S]*?:::/gi, ' [Video] ')
        .replace(/:::mindmap\b[\s\S]*?:::/gi, ' [Mind Map] ')
        .replace(/:::toc\b[\s\S]*?:::/gi, ' [TOC] ')
        .replace(/:::bookmark\b[\s\S]*?:::/gi, ' [Bookmark] ')
        .replace(/:::embed\b[\s\S]*?:::/gi, ' [Embed] ')
        .replace(/:::mermaid\b[\s\S]*?:::/gi, ' [Diagram] ')
        .replace(/:::pdf\b[\s\S]*?:::/gi, ' [PDF] ')
        .replace(/:::tabs\b[\s\S]*?:::/gi, ' [Tabs] ')
        .replace(/:::canvas\b[\s\S]*?:::/gi, ' [Canvas] ')
        .replace(/:::network\b[\s\S]*?:::/gi, ' [Network Lab] ')
    : slice;
  return stripInlineFormatting(cleanedFences)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/:::[\w-]+[^\n]*|:::|```[\w-]*|\$\$/g, ' ')
    .replace(/[#>*`[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function summarizeMs(samples: number[]): { medianMs: number; worstMs: number } {
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianMs =
    sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  const worstMs = sorted[sorted.length - 1] ?? 0;
  return {
    medianMs: Math.round(medianMs * 100) / 100,
    worstMs: Math.round(worstMs * 100) / 100,
  };
}

async function bench(
  runs: number,
  fn: (iter: number) => void | Promise<void>
): Promise<{ medianMs: number; worstMs: number }> {
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    await fn(i);
    samples.push(performance.now() - t0);
  }
  return summarizeMs(samples);
}

describe('Synthetic workspace performance benchmark (300 notes, 400KB + 1MB)', () => {
  it('measures median and worst ms over 20 runs for core paths', async () => {
    const RUNS = 20;
    const { workspace, note400KbId } = buildSyntheticWorkspace('local');
    const { workspace: remoteWorkspace } = buildSyntheticWorkspace('remote');

    expect(workspace.notes.length).toBe(300);

    // Ensure session master key exists and warm up once
    const masterKey = getOrCreateSessionMasterKey();
    const warmupSave = saveWorkspaceData(workspace);
    expect(warmupSave.ok).toBe(true);

    const results: Array<{ label: string; medianMs: number; worstMs: number }> = [];

    // 1. saveWorkspaceData (total, warm sealed cache — steady state)
    results.push({
      label: 'saveWorkspaceData (total, steady state)',
      ...(await bench(RUNS, () => {
        const res = saveWorkspaceData(workspace);
        expect(res.ok).toBe(true);
      })),
    });

    // 1a/b/c. Split saveWorkspaceData into seal, JSON.stringify, write+verify
    const sealSamples: number[] = [];
    const stringifySamples: number[] = [];
    const writeVerifySamples: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const tSeal0 = performance.now();
      const sealedPayload: JivanlekhWorkspaceData = {
        ...workspace,
        schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
        notes: workspace.notes.map((n) =>
          stripUnreadableNoteFields(sealNoteForStorage(n, masterKey))
        ),
      };
      const tSeal1 = performance.now();
      const serialized = JSON.stringify(sealedPayload);
      const tStr1 = performance.now();
      const writeRes = writeLocalStorageVerified(WORKSPACE_STORAGE_KEY, serialized);
      const tWrite1 = performance.now();
      expect(writeRes.ok).toBe(true);
      sealSamples.push(tSeal1 - tSeal0);
      stringifySamples.push(tStr1 - tSeal1);
      writeVerifySamples.push(tWrite1 - tStr1);
    }
    results.push({ label: '  └─ save split: seal (warm cache)', ...summarizeMs(sealSamples) });
    results.push({ label: '  └─ save split: JSON.stringify', ...summarizeMs(stringifySamples) });
    results.push({ label: '  └─ save split: write + verify', ...summarizeMs(writeVerifySamples) });

    // 2. loadWorkspaceData
    results.push({
      label: 'loadWorkspaceData',
      ...(await bench(RUNS, () => {
        const loaded = loadWorkspaceData();
        expect(loaded.ok).toBe(true);
        if (loaded.ok) {
          expect(loaded.data.notes.length).toBe(300);
        }
      })),
    });

    // 3. computeWorkspaceHash
    results.push({
      label: 'computeWorkspaceHash',
      ...(await bench(RUNS, async () => {
        const h = await computeWorkspaceHash(workspace);
        expect(h.length).toBe(64);
      })),
    });

    // 4. extractNoteProgress + preview snippet over all 300 notes
    results.push({
      label: 'extractNoteProgress (all 300 notes)',
      ...(await bench(RUNS, () => {
        let count = 0;
        for (const n of workspace.notes) {
          const p = extractNoteProgress(n.content);
          if (p.checklist || p.expense) count++;
        }
        expect(count).toBe(20);
      })),
    });

    results.push({
      label: 'buildNotePreviewSnippet (all 300 notes)',
      ...(await bench(RUNS, () => {
        let nonEmpty = 0;
        for (const n of workspace.notes) {
          if (buildNotePreviewSnippetBaseline(n.content).length > 0) nonEmpty++;
        }
        expect(nonEmpty).toBe(300);
      })),
    });

    // 5. mergeJivanlekhData (300 vs 300)
    results.push({
      label: 'mergeJivanlekhData (300 vs 300)',
      ...(await bench(RUNS, () => {
        const merged = mergeJivanlekhData(workspace, remoteWorkspace);
        expect(merged.notes.length).toBeGreaterThanOrEqual(300);
      })),
    });

    // 6. serializeWorkspaceForSync (unencrypted)
    results.push({
      label: 'serializeWorkspaceForSync (unencrypted)',
      ...(await bench(RUNS, async () => {
        const res = await serializeWorkspaceForSync(workspace, {
          encryptionEnabled: false,
        });
        expect(res.serialized.length).toBeGreaterThan(1_000_000);
      })),
    });

    // 7. Simulated cost of "one character typed in the 400 KB note" through the whole save path
    let typingWorkspace = workspace;
    results.push({
      label: '1 char typed in 400 KB note -> saveWorkspaceData',
      ...(await bench(RUNS, (iter) => {
        const nowIso = new Date(Date.parse('2026-02-01T00:00:00.000Z') + iter * 1000).toISOString();
        typingWorkspace = {
          ...typingWorkspace,
          notes: typingWorkspace.notes.map((n) =>
            n.id === note400KbId
              ? { ...n, content: n.content + 'a', updatedAt: nowIso }
              : n
          ),
        };
        const res = saveWorkspaceData(typingWorkspace);
        expect(res.ok).toBe(true);
      })),
    });

    const lines = [
      '\n=== PERF BENCHMARK RESULTS (20 runs) ===',
      '| Operation | Median (ms) | Worst (ms) |',
      '| --- | ---: | ---: |',
      ...results.map((r) => `| ${r.label} | ${r.medianMs.toFixed(2)} | ${r.worstMs.toFixed(2)} |`),
      '========================================\n',
    ];
    console.log(lines.join('\n'));
  }, 60_000);
});
