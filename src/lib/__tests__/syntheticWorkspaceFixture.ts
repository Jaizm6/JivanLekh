import type { JivanlekhWorkspaceData, NoteItem } from '../../types/jivanlekh';
import {
  CURRENT_WORKSPACE_SCHEMA_VERSION,
  createInitialWorkspaceData,
} from '../storage';

function makePlainTextOfSize(targetBytes: number, seed: string): string {
  const line = `Paragraph ${seed}: The quick brown fox jumps over the lazy dog while keeping local-first notes fast and responsive on phones and laptops.\n`;
  const repeats = Math.ceil(targetBytes / line.length);
  return line.repeat(repeats).slice(0, targetBytes);
}

function make50KbSketchOrMindmapBlock(kind: 'sketch' | 'mindmap', idx: number): string {
  if (kind === 'sketch') {
    const strokes: Array<{ color: string; width: number; points: Array<[number, number]> }> = [];
    let approx = 2;
    let s = 0;
    while (approx < 50 * 1024) {
      const pts: Array<[number, number]> = [];
      for (let p = 0; p < 30; p++) {
        pts.push([((s * 17 + p * 3) % 800) + idx, ((s * 11 + p * 5) % 600) + idx]);
      }
      const stroke = { color: '#2563eb', width: 2, points: pts };
      strokes.push(stroke);
      approx += JSON.stringify(stroke).length + 1;
      s++;
    }
    return `Sketch overview ${idx}\n\n:::sketch\n${JSON.stringify(strokes)}\n:::`;
  }

  const children: Array<{ id: string; text: string; notes: string; children: unknown[] }> = [];
  let approx = 60;
  let c = 0;
  while (approx < 50 * 1024) {
    const node = {
      id: `node_${idx}_${c}`,
      text: `Branch topic ${c} with structured planning details`,
      notes: `Detailed engineering context for branch ${c} covering offline storage, sync merge, and UI responsiveness.`,
      children: [],
    };
    children.push(node);
    approx += JSON.stringify(node).length + 1;
    c++;
  }
  const root = { id: `root_${idx}`, text: `Mind Map ${idx}`, children };
  return `Mind map architecture ${idx}\n\n:::mindmap\n${JSON.stringify(root)}\n:::`;
}

function makeChecklistOrExpenseContent(idx: number): string {
  if (idx % 2 === 0) {
    const items = Array.from({ length: 18 }, (_, j) =>
      `- [${j % 3 === 0 ? 'x' : ' '}] Action item #${j + 1} for project ${idx}`
    ).join('\n');
    return `# Sprint Checklist ${idx}\n\n${items}`;
  }
  const rows = Array.from({ length: 15 }, (_, j) =>
    `- [${j % 2 === 0 ? 'x' : ' '}] Vendor payment #${j + 1} - ₹${(j + 1) * 450}`
  ).join('\n');
  return `# Monthly Expenses ${idx}\n\n:::expense ₹\n${rows}\n:::`;
}

export function buildSyntheticWorkspace(variant: 'local' | 'remote' = 'local'): {
  workspace: JivanlekhWorkspaceData;
  note400KbId: string;
  note1MbId: string;
} {
  const base = createInitialWorkspaceData();
  const baseTime = Date.parse('2026-01-15T08:00:00.000Z');
  const notes: NoteItem[] = [];
  const note400KbId = 'bench_note_400kb';
  const note1MbId = 'bench_note_1mb';

  const ts = (i: number) =>
    new Date(baseTime + i * 60_000 + (variant === 'remote' && i % 5 === 0 ? 30_000 : 0)).toISOString();

  notes.push({
    id: note400KbId,
    title: 'Large 400 KB Plain Text Note',
    content: makePlainTextOfSize(400 * 1024, `400k_${variant}`),
    notebookId: base.notebooks[0]?.id ?? null,
    tags: ['large', 'journal'],
    pinned: true,
    createdAt: ts(1),
    updatedAt: ts(1),
    deletedAt: null,
  });

  notes.push({
    id: note1MbId,
    title: 'Huge 1 MB Plain Text Note',
    content: makePlainTextOfSize(1024 * 1024, `1mb_${variant}`),
    notebookId: base.notebooks[0]?.id ?? null,
    tags: ['archive'],
    pinned: false,
    createdAt: ts(2),
    updatedAt: ts(2),
    deletedAt: null,
  });

  for (let i = 0; i < 5; i++) {
    const kind = i % 2 === 0 ? 'sketch' : 'mindmap';
    notes.push({
      id: `bench_visual_${i}`,
      title: `Visual ${kind} note ${i + 1}`,
      content: make50KbSketchOrMindmapBlock(kind, i),
      notebookId: base.notebooks[i % Math.max(1, base.notebooks.length)]?.id ?? null,
      tags: [kind],
      pinned: i === 0,
      createdAt: ts(10 + i),
      updatedAt: ts(10 + i),
      deletedAt: null,
    });
  }

  for (let i = 0; i < 20; i++) {
    notes.push({
      id: `bench_progress_${i}`,
      title: i % 2 === 0 ? `Checklist Note ${i + 1}` : `Expense Sheet ${i + 1}`,
      content: makeChecklistOrExpenseContent(i),
      notebookId: base.notebooks[i % Math.max(1, base.notebooks.length)]?.id ?? null,
      tags: [i % 2 === 0 ? 'tasks' : 'finance'],
      pinned: i < 2,
      createdAt: ts(30 + i),
      updatedAt: ts(30 + i),
      deletedAt: null,
    });
  }

  for (let i = 0; i < 273; i++) {
    const body =
      variant === 'remote' && i % 5 === 0
        ? `# Regular Note ${i + 1} (remote edit)\n\nUpdated meeting summary and follow-up details for iteration ${i}. `.repeat(8)
        : `# Regular Note ${i + 1}\n\nStandard daily note covering ideas, links, and project updates for item ${i}. `.repeat(8);
    notes.push({
      id: `bench_regular_${i}`,
      title: `Regular Note ${i + 1}`,
      content: body,
      notebookId: base.notebooks[i % Math.max(1, base.notebooks.length)]?.id ?? null,
      tags: i % 4 === 0 ? ['work'] : ['personal'],
      pinned: false,
      createdAt: ts(100 + i),
      updatedAt: ts(100 + i),
      deletedAt: null,
    });
  }

  return {
    workspace: {
      ...base,
      schemaVersion: CURRENT_WORKSPACE_SCHEMA_VERSION,
      notes,
    },
    note400KbId,
    note1MbId,
  };
}
