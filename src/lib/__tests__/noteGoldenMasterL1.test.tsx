// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import {
  BlockEditor,
  parseMarkdownToBlocks,
  serializeBlocksToMarkdown,
  type BlockEditorHandle,
} from '../../components/BlockEditor';
import {
  createInitialWorkspaceData,
  loadWorkspaceData,
  saveWorkspaceData,
} from '../storage';
import { buildNotePreviewSnippet } from '../../components/NoteList';
import { buildMetadataIndex, extractNoteMetadata } from '../metadataIndex';
import { toSearchWorkerDoc } from '../searchWorkerClient';
import { mergeJivanlekhData } from '../syncMerge';
import type { NoteItem } from '../../types/jivanlekh';

describe('HOTFIX L1 — Golden-master tests for existing note lifecycle and BlockEditor rendering', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T10:30:00.000Z'));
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
    vi.useRealTimers();
  });

  it('preserves workspace note create, edit, move between notebooks, soft-delete, and restore round trip', async () => {
    const initial = createInitialWorkspaceData();
    const createdNote: NoteItem = {
      id: 'note_golden_l1',
      title: 'Project Tasks',
      content: '## Backlog\n- [ ] Draft architecture spec\n- [x] Verify baseline',
      notebookId: initial.notebooks[0].id,
      tags: ['sync'],
      pinned: false,
      favorite: false,
      color: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      deletedAt: null,
    };

    const withCreated = {
      ...initial,
      notes: [createdNote, ...initial.notes],
    };
    await saveWorkspaceData(withCreated);

    // Edit note title & content + move to Engineering notebook
    const editedAt = new Date(Date.now() + 60_000).toISOString();
    const movedAndEdited = {
      ...withCreated,
      notes: withCreated.notes.map((n) =>
        n.id === createdNote.id
          ? {
              ...n,
              title: 'Project Tasks Updated',
              notebookId: 'nb_architecture',
              content: `${n.content}\n- [ ] Ship integration after N+18`,
              updatedAt: editedAt,
            }
          : n
      ),
    };
    await saveWorkspaceData(movedAndEdited);

    const afterEditRes = await loadWorkspaceData();
    expect(afterEditRes.ok).toBe(true);
    if (!afterEditRes.ok) return;
    const loadedEdited = afterEditRes.data.notes.find((n) => n.id === createdNote.id);
    expect(loadedEdited).toMatchObject({
      id: 'note_golden_l1',
      title: 'Project Tasks Updated',
      notebookId: 'nb_architecture',
      deletedAt: null,
    });
    expect(loadedEdited?.content).toContain('- [ ] Ship integration after N+18');

    // Soft-delete (30-day Bin tombstone) preserves note id and allows restore
    const deletedAt = new Date(Date.now() + 120_000).toISOString();
    const withTrash = {
      ...afterEditRes.data,
      notes: afterEditRes.data.notes.map((n) =>
        n.id === createdNote.id ? { ...n, deletedAt, updatedAt: deletedAt } : n
      ),
    };
    await saveWorkspaceData(withTrash);
    const afterTrashRes = await loadWorkspaceData();
    expect(afterTrashRes.ok).toBe(true);
    if (!afterTrashRes.ok) return;
    expect(afterTrashRes.data.notes.find((n) => n.id === createdNote.id)?.deletedAt).toBe(
      deletedAt
    );

    const restored = {
      ...afterTrashRes.data,
      notes: afterTrashRes.data.notes.map((n) =>
        n.id === createdNote.id ? { ...n, deletedAt: null, updatedAt: deletedAt } : n
      ),
    };
    await saveWorkspaceData(restored);
    const afterRestoreRes = await loadWorkspaceData();
    expect(afterRestoreRes.ok).toBe(true);
    if (!afterRestoreRes.ok) return;
    expect(afterRestoreRes.data.notes.find((n) => n.id === createdNote.id)?.deletedAt).toBeNull();
  });

  it('parses, renders, edits, reorders, and serializes Markdown blocks and checklists consistently', async () => {
    const sourceMd = [
      '# Milestone',
      '- [ ] Open checklist item',
      '- [x] Completed checklist item',
      'Paragraph summary line',
    ].join('\n');

    const parsed = parseMarkdownToBlocks(sourceMd);
    expect(parsed.map((b) => b.type)).toEqual(['h1', 'todo', 'todo', 'paragraph']);
    expect(parsed[1].checked).toBe(false);
    expect(parsed[2].checked).toBe(true);

    // Reordering blocks preserves content cleanly through serializeBlocksToMarkdown
    const reordered = [parsed[0], parsed[2], parsed[1], parsed[3]];
    expect(serializeBlocksToMarkdown(reordered)).toBe(
      '# Milestone\n\n- [x] Completed checklist item\n\n- [ ] Open checklist item\n\nParagraph summary line'
    );

    const emissions: string[] = [];
    const editorRef = React.createRef<BlockEditorHandle>();

    await act(async () => {
      root.render(
        <BlockEditor
          ref={editorRef}
          noteId="note_golden_render"
          markdown={sourceMd}
          onChangeMarkdown={(nextMd) => emissions.push(nextMd)}
        />
      );
    });

    const renderedRows = container.querySelectorAll('[data-block-id]');
    expect(renderedRows.length).toBe(4);
    expect(container.textContent).toContain('Milestone');
    expect(container.textContent).toContain('Open checklist item');
    expect(container.textContent).toContain('Completed checklist item');

    // Editing via restoreMarkdown updates rendered output cleanly
    await act(async () => {
      editorRef.current?.restoreMarkdown('# Milestone\n\n- [ ] Open checklist item\n\nEdited summary');
      await vi.runAllTimersAsync();
    });

    expect(container.querySelectorAll('[data-block-id]').length).toBe(3);
    expect(container.textContent).toContain('Edited summary');

    // User input emits updated Markdown through onChangeMarkdown
    const richBlocks = container.querySelectorAll<HTMLDivElement>('[data-rich-block="true"]');
    const lastRich = richBlocks[richBlocks.length - 1];
    await act(async () => {
      lastRich.click();
      lastRich.textContent = 'Typed golden line';
      lastRich.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'Typed golden line' }));
      await vi.runAllTimersAsync();
    });
    expect(emissions[emissions.length - 1]).toContain('Typed golden line');
  });

  it('keeps previews, metadata index, search payloads, and sync merge unchanged for notes without markers', () => {
    const plainNote: NoteItem = {
      id: 'note_plain_golden',
      title: 'Weekly Review',
      content: '# Priorities\n- [ ] Pay utility bill\n- Finalize budget sheet',
      notebookId: 'nb_1',
      tags: ['finance', 'weekly'],
      pinned: true,
      favorite: false,
      color: null,
      createdAt: '2026-12-24T09:00:00.000Z',
      updatedAt: '2026-12-24T10:00:00.000Z',
      deletedAt: null,
    };

    expect(buildNotePreviewSnippet(plainNote.content)).toBe(
      'Priorities - Pay utility bill - Finalize budget sheet'
    );

    const meta = extractNoteMetadata(plainNote);
    expect(meta.headline).toBe('Weekly Review');
    expect(meta.snippet).toBe('# Priorities - [ ] Pay utility bill - Finalize budget sheet');
    expect(meta.size).toBe(plainNote.content.length);

    const idx = buildMetadataIndex([plainNote]);
    expect(idx.byId.get(plainNote.id)?.headline).toBe('Weekly Review');

    const searchDoc = toSearchWorkerDoc(plainNote);
    expect(searchDoc.titleLower).toBe('weekly review');
    expect(searchDoc.bodyLower).toContain('pay utility bill');

    const wsLocal = createInitialWorkspaceData();
    wsLocal.notes = [plainNote];
    const wsRemote = createInitialWorkspaceData();
    wsRemote.notes = [
      {
        ...plainNote,
        content: '# Priorities\n- [x] Pay utility bill\n- Finalize budget sheet',
        updatedAt: '2026-12-24T10:25:00.000Z',
      },
    ];

    const merged = mergeJivanlekhData(wsLocal, wsRemote);
    const mergedPlain = merged.notes.find((n) => n.id === plainNote.id);
    expect(mergedPlain?.content).toContain('- [x] Pay utility bill');
    expect(mergedPlain?.taskLinks).toBeUndefined();
  });
});
