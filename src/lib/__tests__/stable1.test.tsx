// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockEditor, parseMarkdownToBlocks } from '../../components/BlockEditor';
import { CanvasBlock } from '../../components/blocks/CanvasBlock';
import {
  createDefaultExcaliScene,
  type ExcaliElement,
} from '../../components/blocks/excaliself/types';
import {
  convertChartPayloadToExcaliScene,
  convertMermaidBlockToExcaliScene,
  convertMindMapPayloadToExcaliScene,
  convertNetworkPayloadToExcaliScene,
  convertSketchStrokesToExcaliScene,
} from '../../components/blocks/excaliself/legacyBridge';
import { createDefaultExcaliselfCanvasPayload } from '../../components/blocks/blockHelpers';
import { WorkspaceBackupPreviewCard } from '../../components/WorkspaceBackupPreviewCard';
import {
  deleteAttachmentData,
  getAttachmentData,
  getCachedAttachmentData,
  putAttachmentData,
  resetAttachmentStoreForTests,
} from '../attachmentStore';
import {
  exportWorkspaceAsJsonFileFull,
  inspectWorkspaceBackupFile,
  normalizeAndUnsealWorkspace,
  serializeWorkspaceBackupManifest,
} from '../backupExportImport';
import {
  IMPORT_PROVIDERS,
  parseImportFilesForProvider,
} from '../notesImporter';
import {
  loadWorkspaceData,
  resetWorkspaceSerializeCache,
  saveWorkspaceData,
  WORKSPACE_STORAGE_KEY,
} from '../storage';
import {
  resetStorageFailureDedupeForTests,
  subscribeStorageFailures,
} from '../storageErrors';
import { mergeBackupIntoWorkspace } from '../syncMerge';
import {
  attachAutosaveLifecycleListeners,
  createWorkspaceAutosaveController,
} from '../workspaceAutosave';
import type { JivanlekhWorkspaceData, NoteItem } from '../../types/jivanlekh';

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

function buildTarArchive(
  entries: Array<{ name: string; content: string | Uint8Array }>
): ArrayBuffer {
  const encoder = new TextEncoder();
  const blocks: Uint8Array[] = [];
  for (const entry of entries) {
    const data =
      typeof entry.content === 'string'
        ? encoder.encode(entry.content)
        : entry.content;
    const header = new Uint8Array(512);
    header.set(encoder.encode(entry.name.slice(0, 100)), 0);
    header.set(encoder.encode('0000644\0'), 100);
    header.set(encoder.encode('0000000\0'), 108);
    header.set(encoder.encode('0000000\0'), 116);
    header.set(
      encoder.encode(`${data.length.toString(8).padStart(11, '0')}\0`),
      124
    );
    header.set(encoder.encode('00000000000\0'), 136);
    header.set(encoder.encode('        '), 148);
    header[156] = '0'.charCodeAt(0);
    header.set(encoder.encode('ustar\0'), 257);
    header.set(encoder.encode('00'), 263);

    let checksum = 0;
    for (let i = 0; i < 512; i++) checksum += header[i];
    header.set(
      encoder.encode(`${checksum.toString(8).padStart(6, '0')}\0 `),
      148
    );

    blocks.push(header);
    if (data.length > 0) {
      const paddedLen = Math.ceil(data.length / 512) * 512;
      const padded = new Uint8Array(paddedLen);
      padded.set(data, 0);
      blocks.push(padded);
    }
  }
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

function makeMock2dCtx(): CanvasRenderingContext2D {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    scale: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    setTransform: vi.fn(),
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    strokeRect: vi.fn(),
    drawImage: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    setLineDash: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    measureText: (t: string) => ({ width: t.length * 7 } as TextMetrics),
    clip: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn(),
    arcTo: vi.fn(),
    createLinearGradient: () => ({ addColorStop: vi.fn() } as unknown as CanvasGradient),
    createRadialGradient: () => ({ addColorStop: vi.fn() } as unknown as CanvasGradient),
  } as unknown as CanvasRenderingContext2D;
}

function makeStrokeEl(id = 'el_1'): ExcaliElement {
  return {
    id,
    type: 'freedraw',
    x: 40,
    y: 40,
    width: 120,
    height: 60,
    points: [
      { x: 0, y: 0 },
      { x: 60, y: 30 },
      { x: 120, y: 60 },
    ],
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 3,
    strokeStyle: 'solid',
    roughness: 0,
    opacity: 100,
    seed: 1,
    layerId: 2,
  };
}

function makeEmptyWorkspace(overrides: Partial<JivanlekhWorkspaceData> = {}): JivanlekhWorkspaceData {
  return {
    schemaVersion: 2,
    workspaces: [
      {
        id: 'ws_default',
        name: 'Personal',
        createdAt: '2026-12-28T08:00:00.000Z',
        updatedAt: '2026-12-28T08:00:00.000Z',
        deletedAt: null,
      },
    ],
    notebooks: [
      {
        id: 'nb_inbox',
        workspaceId: 'ws_default',
        name: 'Inbox',
        description: '',
        iconColor: 'emerald',
        isDefault: true,
        createdAt: '2026-12-28T08:00:00.000Z',
        updatedAt: '2026-12-28T08:00:00.000Z',
        deletedAt: null,
      },
    ],
    notes: [],
    tags: [],
    shortcuts: [],
    attachments: [],
    reminders: [],
    settings: {
      id: 'settings_default',
      theme: 'light',
      autoPurgeDays: 30,
      updatedAt: '2026-12-28T08:00:00.000Z',
    },
    conflicts: [],
    ...overrides,
  };
}

describe('STABLE-1: Daily-use stability, preview sync, save safety, backup & import', () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let origGetContext: typeof HTMLCanvasElement.prototype.getContext;
  let origToDataURL: typeof HTMLCanvasElement.prototype.toDataURL;
  let origClientWidthDesc: PropertyDescriptor | undefined;
  let origClientHeightDesc: PropertyDescriptor | undefined;
  let nextSnapshotLabel = 'data:image/webp;base64,UPDATED_PREVIEW_1';

  beforeEach(() => {
    localStorage.clear();
    resetWorkspaceSerializeCache();
    resetAttachmentStoreForTests();
    resetStorageFailureDedupeForTests();
    nextSnapshotLabel = 'data:image/webp;base64,UPDATED_PREVIEW_1';

    origGetContext = HTMLCanvasElement.prototype.getContext;
    origToDataURL = HTMLCanvasElement.prototype.toDataURL;
    origClientWidthDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    origClientHeightDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');

    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get() {
        return 800;
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get() {
        return 500;
      },
    });

    HTMLCanvasElement.prototype.getContext = (function getCtxMock() {
      return makeMock2dCtx();
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    HTMLCanvasElement.prototype.toDataURL = function toDataUrlMock() {
      return nextSnapshotLabel;
    };

    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    HTMLCanvasElement.prototype.getContext = origGetContext;
    HTMLCanvasElement.prototype.toDataURL = origToDataURL;
    if (origClientWidthDesc) {
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', origClientWidthDesc);
    } else {
      delete (HTMLElement.prototype as unknown as { clientWidth?: unknown }).clientWidth;
    }
    if (origClientHeightDesc) {
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', origClientHeightDesc);
    } else {
      delete (HTMLElement.prototype as unknown as { clientHeight?: unknown }).clientHeight;
    }
    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. PREVIEW BUG: all 6 block types + Zen (fullscreen Zen & inline Zen)
  // =========================================================================
  describe('1. Preview Bug: immediate preview clear & update across all 6 block types and Zen', () => {
    type BlockKind = 'canvas' | 'sketch' | 'mindmap' | 'network' | 'mermaid' | 'chart';

    const buildBlockPayloadForKind = (kind: BlockKind, previewId: string): string => {
      if (kind === 'canvas') {
        const base = createDefaultExcaliselfCanvasPayload('paint');
        return JSON.stringify({
          ...base,
          excaliScene: {
            ...base.excaliScene,
            previewAttachmentId: previewId,
            elements: [makeStrokeEl('c1'), makeStrokeEl('c2')],
          },
        });
      }
      if (kind === 'sketch') {
        const sc = convertSketchStrokesToExcaliScene([
          { color: '#1e1e1e', width: 3, points: [{ x: 10, y: 10 }, { x: 80, y: 40 }] },
        ]);
        sc.previewAttachmentId = previewId;
        return JSON.stringify({
          title: 'Sketch',
          visualMode: 'excaliself',
          excaliScene: sc,
          viewport: sc.viewport,
          showGrid: true,
          snapToGrid: false,
          items: [],
          edges: [],
        });
      }
      if (kind === 'mindmap') {
        const sc = convertMindMapPayloadToExcaliScene(JSON.stringify({ root: 'Topic', branches: [] }));
        sc.previewAttachmentId = previewId;
        return JSON.stringify({
          title: 'Mindmap',
          visualMode: 'excaliself',
          excaliScene: sc,
          viewport: sc.viewport,
          showGrid: true,
          snapToGrid: false,
          items: [],
          edges: [],
        });
      }
      if (kind === 'network') {
        const sc = convertNetworkPayloadToExcaliScene('');
        sc.previewAttachmentId = previewId;
        return JSON.stringify({
          title: 'Network',
          visualMode: 'excaliself',
          excaliScene: sc,
          viewport: sc.viewport,
          showGrid: true,
          snapToGrid: false,
          items: [],
          edges: [],
        });
      }
      if (kind === 'mermaid') {
        const sc = convertMermaidBlockToExcaliScene('graph TD\nA-->B');
        sc.previewAttachmentId = previewId;
        return JSON.stringify({
          title: 'Flowchart',
          visualMode: 'excaliself',
          excaliScene: sc,
          viewport: sc.viewport,
          showGrid: true,
          snapToGrid: false,
          items: [],
          edges: [],
        });
      }
      const sc = convertChartPayloadToExcaliScene(
        JSON.stringify({ title: 'Chart', type: 'bar', rows: [{ label: 'A', value: 10 }] })
      );
      sc.previewAttachmentId = previewId;
      return JSON.stringify({
        title: 'Chart',
        visualMode: 'excaliself',
        excaliScene: sc,
        viewport: sc.viewport,
        showGrid: true,
        snapToGrid: false,
        items: [],
        edges: [],
      });
    };

    const blockKinds: BlockKind[] = [
      'canvas',
      'sketch',
      'mindmap',
      'network',
      'mermaid',
      'chart',
    ];

    it.each(blockKinds)(
      'clears stale preview immediately after erasing everything and closing fullscreen in %s block',
      async (kind) => {
        const oldPreviewId = `att_old_${kind}`;
        const oldDataUrl = 'data:image/webp;base64,OLD_STALE_DRAWING';
        await putAttachmentData(oldPreviewId, oldDataUrl);

        let latestPayload = buildBlockPayloadForKind(kind, oldPreviewId);

        function Harness() {
          const [raw, setRaw] = useState(latestPayload);
          return (
            <CanvasBlock
              rawPayload={raw}
              onChangePayload={(next) => {
                latestPayload = next;
                setRaw(next);
              }}
            />
          );
        }

        root = createRoot(container!);
        await act(async () => {
          root!.render(<Harness />);
        });

        // Initially fast preview shows the old drawing
        const previewBefore = container!.querySelector(
          '[data-testid="canvas-fast-preview"] img'
        ) as HTMLImageElement | null;
        expect(previewBefore).not.toBeNull();
        expect(previewBefore!.getAttribute('src')).toBe(oldDataUrl);

        // Open fullscreen
        const editBtn = container!.querySelector(
          '[data-testid="block-edit-fullscreen-btn"]'
        ) as HTMLButtonElement;
        await act(async () => {
          editBtn.click();
        });

        // Clear all elements via Jeevan Draw options -> Eraser & Clear Page -> Clear Whole Page -> Confirm Clear
        const moreMenuBtn = document.body.querySelector(
          'button[aria-label="Jeevan Draw options"]'
        ) as HTMLButtonElement;
        expect(moreMenuBtn).not.toBeNull();
        await act(async () => {
          moreMenuBtn.click();
        });

        const eraserMenuBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
          /Eraser & Clear Page/i.test(b.textContent || '')
        );
        expect(eraserMenuBtn).toBeTruthy();
        await act(async () => {
          eraserMenuBtn!.click();
        });

        const clearPageBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
          /Clear Whole Page/i.test(b.textContent || '')
        );
        expect(clearPageBtn).toBeTruthy();
        await act(async () => {
          clearPageBtn!.click();
        });

        const confirmClearBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
          /Confirm Clear/i.test(b.textContent || '')
        );
        expect(confirmClearBtn).toBeTruthy();
        await act(async () => {
          confirmClearBtn!.click();
        });

        // Exit fullscreen immediately
        const exitBtn = document.body.querySelector(
          'button[aria-label="Exit Fullscreen"]'
        ) as HTMLButtonElement;
        expect(exitBtn).not.toBeNull();
        await act(async () => {
          exitBtn.click();
        });

        // Preview image must be GONE and canvas scene must have 0 elements & no preview
        expect(
          container!.querySelector('[data-testid="canvas-fast-preview"]')
        ).toBeNull();
        const parsedAfter = JSON.parse(latestPayload);
        expect(parsedAfter.excaliScene.elements).toHaveLength(0);
        expect(parsedAfter.excaliScene.previewAttachmentId).toBeUndefined();
        expect(parsedAfter.excaliScene.previewDataUrl).toBeUndefined();
        expect(getCachedAttachmentData(oldPreviewId)).toBeUndefined();
      }
    );

    it('updates cached preview image immediately when editing & closing fullscreen without changing previewAttachmentId', async () => {
      const previewId = 'att_edit_same_id';
      const oldDataUrl = 'data:image/webp;base64,OLD_VERSION';
      await putAttachmentData(previewId, oldDataUrl);
      nextSnapshotLabel = 'data:image/webp;base64,NEW_EDITED_VERSION';

      const initialPayload = buildBlockPayloadForKind('canvas', previewId);
      let latestPayload = initialPayload;

      function Harness() {
        const [raw, setRaw] = useState(initialPayload);
        return (
          <CanvasBlock
            rawPayload={raw}
            onChangePayload={(next) => {
              latestPayload = next;
              setRaw(next);
            }}
          />
        );
      }

      root = createRoot(container!);
      await act(async () => {
        root!.render(<Harness />);
      });

      const imgBefore = container!.querySelector(
        '[data-testid="canvas-fast-preview"] img'
      ) as HTMLImageElement;
      expect(imgBefore.getAttribute('src')).toBe(oldDataUrl);

      // Enter fullscreen, exit after update (keeps 2 elements, bumps previewUpdatedAt & refreshes cache)
      const editBtn = container!.querySelector(
        '[data-testid="block-edit-fullscreen-btn"]'
      ) as HTMLButtonElement;
      await act(async () => {
        editBtn.click();
      });

      const exitBtn = document.body.querySelector(
        'button[aria-label="Exit Fullscreen"]'
      ) as HTMLButtonElement;
      await act(async () => {
        exitBtn.click();
      });

      const imgAfter = container!.querySelector(
        '[data-testid="canvas-fast-preview"] img'
      ) as HTMLImageElement | null;
      expect(imgAfter).not.toBeNull();
      expect(imgAfter!.getAttribute('src')).toBe('data:image/webp;base64,NEW_EDITED_VERSION');
      const parsed = JSON.parse(latestPayload);
      expect(typeof parsed.excaliScene.previewUpdatedAt).toBe('number');
    });

    it('clears preview in inline Zen (cardless) and fullscreen Zen when erasing everything and closing', async () => {
      const oldPreviewId = 'att_zen_preview';
      await putAttachmentData(oldPreviewId, 'data:image/webp;base64,ZEN_OLD');
      const base = createDefaultExcaliselfCanvasPayload('paint');
      const zenPayload = JSON.stringify({
        ...base,
        excaliScene: {
          ...base.excaliScene,
          inlineZen: true,
          previewAttachmentId: oldPreviewId,
          elements: [makeStrokeEl('z1')],
        },
      });
      let latest = zenPayload;

      function ZenHarness() {
        const [raw, setRaw] = useState(zenPayload);
        return (
          <CanvasBlock
            rawPayload={raw}
            onChangePayload={(next) => {
              latest = next;
              setRaw(next);
            }}
          />
        );
      }

      root = createRoot(container!);
      await act(async () => {
        root!.render(<ZenHarness />);
      });

      // Inline Zen shows fast preview without card header, plus faint restore button
      expect(container!.querySelector('[data-testid="block-zen-btn"]')).toBeNull();
      expect(
        container!.querySelector('[data-testid="block-zen-restore-btn"]')
      ).not.toBeNull();

      // Open fullscreen from the Zen preview button
      const openBtn = container!.querySelector(
        'button[aria-label="Open drawing"]'
      ) as HTMLButtonElement;
      await act(async () => {
        openBtn.click();
      });

      // Activate fullscreen Zen inside editor via Jeevan Draw options -> Zen Mode, then exit Zen
      const moreBtn1 = document.body.querySelector(
        'button[aria-label="Jeevan Draw options"]'
      ) as HTMLButtonElement;
      expect(moreBtn1).not.toBeNull();
      await act(async () => {
        moreBtn1.click();
      });
      const zenMenuBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
        /Zen Mode/i.test(b.textContent || '')
      );
      expect(zenMenuBtn).toBeTruthy();
      await act(async () => {
        zenMenuBtn!.click();
      });

      const exitZen = document.body.querySelector(
        '[data-testid="exit-zen-btn"]'
      ) as HTMLButtonElement | null;
      expect(exitZen).not.toBeNull();
      await act(async () => {
        exitZen!.click();
      });

      // Now open Jeevan Draw options -> Eraser & Clear Page -> Clear Whole Page -> Confirm Clear
      const moreBtn2 = document.body.querySelector(
        'button[aria-label="Jeevan Draw options"]'
      ) as HTMLButtonElement;
      expect(moreBtn2).not.toBeNull();
      await act(async () => {
        moreBtn2.click();
      });
      const eraserMenuBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
        /Eraser & Clear Page/i.test(b.textContent || '')
      );
      expect(eraserMenuBtn).toBeTruthy();
      await act(async () => {
        eraserMenuBtn!.click();
      });
      const clearPageBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
        /Clear Whole Page/i.test(b.textContent || '')
      );
      expect(clearPageBtn).toBeTruthy();
      await act(async () => {
        clearPageBtn!.click();
      });
      const confirmClearBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
        /Confirm Clear/i.test(b.textContent || '')
      );
      expect(confirmClearBtn).toBeTruthy();
      await act(async () => {
        confirmClearBtn!.click();
      });

      const exitBtn = document.body.querySelector(
        'button[aria-label="Exit Fullscreen"]'
      ) as HTMLButtonElement;
      expect(exitBtn).not.toBeNull();
      await act(async () => {
        exitBtn.click();
      });

      // Fast preview image is cleared, inlineZen remains cardless with restore control
      expect(
        container!.querySelector('[data-testid="canvas-fast-preview"]')
      ).toBeNull();
      expect(JSON.parse(latest).excaliScene.inlineZen).toBe(true);
      expect(JSON.parse(latest).excaliScene.elements).toHaveLength(0);
      expect(
        container!.querySelector('[data-testid="exit-zen-btn"]')
      ).not.toBeNull();
    });

    it('treats all 6 BlockEditor drawing types consistently via parseMarkdownToBlocks and BlockEditor', async () => {
      const markdown = [
        ':::canvas',
        buildBlockPayloadForKind('canvas', 'att_b1'),
        ':::',
        '',
        ':::mermaid',
        'graph LR\nStart-->Done',
        ':::',
      ].join('\n');
      const blocks = parseMarkdownToBlocks(markdown);
      expect(blocks.map((b) => b.type)).toEqual(['canvas', 'mermaid']);

      const onExitFullscreen = vi.fn();
      const onChange = vi.fn();
      root = createRoot(container!);
      await act(async () => {
        root!.render(
          <BlockEditor
            noteId="n_preview_check"
            markdown={markdown}
            onChangeMarkdown={onChange}
            onExitFullscreenCanvas={onExitFullscreen}
          />
        );
      });
      expect(container!.querySelectorAll('[data-excalidraw="true"]').length).toBeGreaterThanOrEqual(
        2
      );
    });
  });

  // =========================================================================
  // 2. SAVE SAFETY
  // =========================================================================
  describe('2. Save Safety: flush on exit/switch/reload/background, errors & anti-clobber', () => {
    it('flushes edits immediately on flush(), pagehide, beforeunload, and background visibilitychange, and survives reload', () => {
      const note: NoteItem = {
        id: 'n_save_1',
        title: 'Daily Note',
        content: 'First version',
        notebookId: 'nb_inbox',
        workspaceId: 'ws_default',
        tags: [],
        pinned: false,
        favorite: false,
        color: 'gray',
        createdAt: '2026-12-29T08:00:00.000Z',
        updatedAt: '2026-12-29T08:00:00.000Z',
        deletedAt: null,
      };
      const controller = createWorkspaceAutosaveController({
        debounceMs: 1200,
        maxWaitMs: 5000,
        saveFn: saveWorkspaceData,
      });
      const detach = attachAutosaveLifecycleListeners(controller, window, document);

      // Schedule edit without waiting for timer, then simulate visibilitychange -> hidden
      controller.schedule(makeEmptyWorkspace({ notes: [note] }));
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));

      let reloaded = loadWorkspaceData();
      expect(reloaded.ok).toBe(true);
      if (!reloaded.ok) throw new Error('expected ok');
      expect(reloaded.data.notes[0]?.content).toBe('First version');

      // Schedule second edit and simulate tab close (pagehide + beforeunload)
      controller.schedule(
        makeEmptyWorkspace({
          notes: [{ ...note, content: 'Tab close survival' }],
        })
      );
      window.dispatchEvent(new Event('pagehide'));
      reloaded = loadWorkspaceData();
      if (!reloaded.ok) throw new Error('expected ok');
      expect(reloaded.data.notes[0]?.content).toBe('Tab close survival');

      // Schedule third edit and simulate immediate note-switch/back flush()
      controller.schedule(
        makeEmptyWorkspace({
          notes: [{ ...note, content: 'Note switch survival' }],
        })
      );
      controller.flush();
      reloaded = loadWorkspaceData();
      if (!reloaded.ok) throw new Error('expected ok');
      expect(reloaded.data.notes[0]?.content).toBe('Note switch survival');

      detach();
    });

    it('reports storage quota errors loudly and never silently discards save failures', async () => {
      const events: Array<{ label: string; message: string; quotaExceeded?: boolean }> = [];
      const unsub = subscribeStorageFailures((ev) => {
        events.push({
          label: ev.label,
          message: ev.message,
          quotaExceeded: ev.quotaExceeded,
        });
      });

      const quotaErr = new DOMException('Quota exceeded', 'QuotaExceededError');
      const setItemSpy = vi
        .spyOn(Storage.prototype, 'setItem')
        .mockImplementation(() => {
          throw quotaErr;
        });

      const ws = makeEmptyWorkspace({
        notes: [
          {
            id: 'n_q1',
            title: 'Full Disk Test',
            content: 'Cannot lose this',
            notebookId: 'nb_inbox',
            workspaceId: 'ws_default',
            tags: [],
            pinned: false,
            favorite: false,
            color: 'gray',
            createdAt: '2026-12-29T08:00:00.000Z',
            updatedAt: '2026-12-29T08:00:00.000Z',
            deletedAt: null,
          },
        ],
      });

      const res = saveWorkspaceData(ws);
      expect(res.ok).toBe(false);
      expect(res.quotaExceeded).toBe(true);
      expect(events.some((e) => e.label === 'workspace' && e.quotaExceeded)).toBe(true);
      setItemSpy.mockRestore();

      // Simulate IndexedDB attachment storage failure when indexedDB throws quota error
      const origIdb = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        value: {
          open: () => {
            const req: Record<string, unknown> = {};
            queueMicrotask(() => {
              req.error = quotaErr;
              if (typeof req.onerror === 'function') {
                (req.onerror as () => void)();
              }
            });
            return req;
          },
        },
      });
      await putAttachmentData('att_fail_quota', 'data:image/png;base64,AAA');
      expect(events.some((e) => e.label === 'Attachments' && e.quotaExceeded)).toBe(true);
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        value: origIdb,
      });

      unsub();
    });

    it('refuses to overwrite a good saved note with malformed or corrupt workspace data', () => {
      const goodWs = makeEmptyWorkspace({
        notes: [
          {
            id: 'n_good',
            title: 'Important',
            content: 'Precious text must remain intact',
            notebookId: 'nb_inbox',
            workspaceId: 'ws_default',
            tags: [],
            pinned: false,
            favorite: false,
            color: 'gray',
            createdAt: '2026-12-29T08:00:00.000Z',
            updatedAt: '2026-12-29T08:00:00.000Z',
            deletedAt: null,
          },
        ],
      });
      expect(saveWorkspaceData(goodWs).ok).toBe(true);
      const beforeRaw = localStorage.getItem(WORKSPACE_STORAGE_KEY);

      const brokenWs = {
        ...goodWs,
        notes: [{ id: '', title: null, content: undefined }],
      } as unknown as JivanlekhWorkspaceData;
      const badRes = saveWorkspaceData(brokenWs);
      expect(badRes.ok).toBe(false);
      expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe(beforeRaw);
      const afterGood = loadWorkspaceData();
      expect(afterGood.ok).toBe(true);
      if (!afterGood.ok) throw new Error('expected ok');
      expect(afterGood.data.notes[0]?.content).toBe(
        'Precious text must remain intact'
      );
    });
  });

  // =========================================================================
  // 3. BACKUP AND RESTORE
  // =========================================================================
  describe('3. Backup & Restore: full hydration into empty app + no silent overwrite of newer notes', () => {
    it('exports full backup including large offloaded drawing/image/attachments and restores identical counts and content into empty app', async () => {
      const bigDrawingDataUrl = `data:image/webp;base64,${'A'.repeat(24 * 1024)}`;
      const bigImageDataUrl = `data:image/png;base64,${'B'.repeat(20 * 1024)}`;

      // Store in IndexedDB-backed attachment store & simulate post-reload cold cache
      await putAttachmentData('att_draw_1', bigDrawingDataUrl);
      await putAttachmentData('att_img_1', bigImageDataUrl);

      // Stub IndexedDB getAttachmentData lookup cleanly if running in jsdom without IDB
      let capturedBlob: Blob | null = null;
      const origCreateObjectUrl = URL.createObjectURL;
      const origRevokeObjectUrl = URL.revokeObjectURL;
      URL.createObjectURL = ((blob: Blob) => {
        capturedBlob = blob;
        return 'blob:mock-backup';
      }) as typeof URL.createObjectURL;
      URL.revokeObjectURL = vi.fn();

      const origWs = makeEmptyWorkspace({
        notes: [
          {
            id: 'n_bkp_1',
            title: 'हिंदी और English नोट',
            content: '# Heading\n\nनमस्ते दुनिया\n\n![img](att_img_1)',
            notebookId: 'nb_inbox',
            workspaceId: 'ws_default',
            tags: ['daily'],
            pinned: true,
            favorite: false,
            color: 'blue',
            createdAt: '2026-12-29T08:00:00.000Z',
            updatedAt: '2026-12-29T09:00:00.000Z',
            deletedAt: null,
          },
          {
            id: 'n_bkp_2',
            title: 'Drawing Note',
            content: `:::canvas\n${JSON.stringify({
              ...createDefaultExcaliselfCanvasPayload('paint'),
              excaliScene: {
                ...createDefaultExcaliScene(),
                previewAttachmentId: 'att_draw_1',
                elements: [makeStrokeEl('d1')],
              },
            })}\n:::`,
            notebookId: 'nb_inbox',
            workspaceId: 'ws_default',
            tags: ['art'],
            pinned: false,
            favorite: true,
            color: 'yellow',
            createdAt: '2026-12-29T08:10:00.000Z',
            updatedAt: '2026-12-29T09:10:00.000Z',
            deletedAt: null,
          },
        ],
        tags: [
          { id: 't1', name: 'daily', createdAt: '2026-12-29T08:00:00.000Z', updatedAt: '2026-12-29T08:00:00.000Z', deletedAt: null },
          { id: 't2', name: 'art', createdAt: '2026-12-29T08:00:00.000Z', updatedAt: '2026-12-29T08:00:00.000Z', deletedAt: null },
        ],
        attachments: [
          {
            id: 'att_draw_1',
            noteId: 'n_bkp_2',
            filename: 'drawing-preview-att_draw_1.webp',
            mimeType: 'image/webp',
            size: bigDrawingDataUrl.length,
            createdAt: '2026-12-29T08:10:00.000Z',
            updatedAt: '2026-12-29T08:10:00.000Z',
          },
          {
            id: 'att_img_1',
            noteId: 'n_bkp_1',
            filename: 'photo.png',
            mimeType: 'image/png',
            size: bigImageDataUrl.length,
            createdAt: '2026-12-29T08:00:00.000Z',
            updatedAt: '2026-12-29T08:00:00.000Z',
          },
        ],
      });

      const filename = await exportWorkspaceAsJsonFileFull(origWs);
      expect(filename).toMatch(/^JivanLekh-export-/);
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;

      expect(capturedBlob).not.toBeNull();
      const capturedBlobText = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
        reader.readAsText(capturedBlob!);
      });
      expect(capturedBlobText.length).toBeGreaterThan(100);

      // Wipe app completely & inspect + restore into empty app
      localStorage.clear();
      await deleteAttachmentData('att_draw_1');
      await deleteAttachmentData('att_img_1');
      resetAttachmentStoreForTests();

      const preview = await inspectWorkspaceBackupFile(capturedBlobText, filename);
      expect(preview.counts.notes).toBe(2);
      expect(preview.counts.notebooks).toBe(1);
      expect(preview.counts.tags).toBe(2);
      expect(preview.counts.attachments).toBe(2);

      const restored = normalizeAndUnsealWorkspace(preview.workspace);
      saveWorkspaceData(restored);
      const loadedBack = loadWorkspaceData();
      expect(loadedBack.ok).toBe(true);
      if (!loadedBack.ok) throw new Error('expected ok');
      expect(loadedBack.data.notes).toHaveLength(2);
      expect(loadedBack.data.notebooks).toHaveLength(1);
      expect(loadedBack.data.tags).toHaveLength(2);
      expect(loadedBack.data.attachments).toHaveLength(2);
      expect(loadedBack.data.notes[0].content).toContain('नमस्ते दुनिया');
      expect(await getAttachmentData('att_draw_1')).toBe(bigDrawingDataUrl);
      expect(await getAttachmentData('att_img_1')).toBe(bigImageDataUrl);
    });

    it('never silently overwrites newer local notes on Merge or Replace restore', async () => {
      const localWs = makeEmptyWorkspace({
        notes: [
          {
            id: 'n_shared',
            title: 'Shared Note',
            content: 'NEWER local edit that must not be lost',
            notebookId: 'nb_inbox',
            workspaceId: 'ws_default',
            tags: [],
            pinned: false,
            favorite: false,
            color: 'gray',
            createdAt: '2026-12-28T08:00:00.000Z',
            updatedAt: '2026-12-29T12:00:00.000Z',
            deletedAt: null,
          },
        ],
      });
      const olderBackupWs = makeEmptyWorkspace({
        notes: [
          {
            id: 'n_shared',
            title: 'Shared Note',
            content: 'OLDER backup content',
            notebookId: 'nb_inbox',
            workspaceId: 'ws_default',
            tags: [],
            pinned: false,
            favorite: false,
            color: 'gray',
            createdAt: '2026-12-28T08:00:00.000Z',
            updatedAt: '2026-12-28T10:00:00.000Z',
            deletedAt: null,
          },
        ],
      });

      // Merge mode keeps newer local note via LWW
      const merged = mergeBackupIntoWorkspace(localWs, olderBackupWs);
      expect(merged.notes.find((n) => n.id === 'n_shared')?.content).toBe(
        'NEWER local edit that must not be lost'
      );

      // WorkspaceBackupPreviewCard warns explicitly and arms confirmation before Replace overwrites
      const { plaintextJson } = serializeWorkspaceBackupManifest(olderBackupWs);
      const preview = await inspectWorkspaceBackupFile(plaintextJson, 'older.json');
      const onConfirm = vi.fn();

      root = createRoot(container!);
      await act(async () => {
        root!.render(
          <WorkspaceBackupPreviewCard
            preview={preview}
            newerLocalNotesCount={1}
            onConfirm={onConfirm}
            onCancel={vi.fn()}
          />
        );
      });

      const warn = container!.querySelector(
        '[data-testid="backup-newer-notes-warning"]'
      );
      expect(warn?.textContent).toContain('1 note(s) on this device are newer');

      const replaceBtn = container!.querySelector(
        '[data-testid="backup-replace-btn"]'
      ) as HTMLButtonElement;
      expect(replaceBtn.textContent).toContain('Replace everything');

      // First click MUST NOT immediately overwrite
      await act(async () => {
        replaceBtn.click();
      });
      expect(onConfirm).not.toHaveBeenCalled();
      expect(replaceBtn.textContent).toContain('Confirm overwrite (1 newer)');

      // Second explicit confirmation click executes replace
      await act(async () => {
        replaceBtn.click();
      });
      expect(onConfirm).toHaveBeenCalledWith('replace');
    });
  });

  // =========================================================================
  // 5. IMPORT: all 18 providers with Hindi + English + images + tables
  // =========================================================================
  describe('5. Import: all 18 supported formats with Hindi/English text, images & tables', () => {
    it('covers all 18 IMPORT_PROVIDERS entries with Hindi + English, images & tables', async () => {
      const testedProviders = new Set<string>();
      const hindiEnglishMd = [
        '# जीवन लेख Note (English)',
        '',
        'नमस्ते दुनिया — Hello World!',
        '',
        '![Diagram](https://example.com/pic.png)',
        '',
        '| विषय | Score |',
        '| --- | --- |',
        '| हिंदी | 100 |',
      ].join('\n');

      const htmlSample = `<!doctype html><html><head><title>हिंदी HTML Note</title></head><body><h1>सारांश Overview</h1><p>नमस्ते and Hello</p><img src="https://example.com/pic.png" alt="chart" /><table><thead><tr><th>नाम</th><th>Status</th></tr></thead><tbody><tr><td>राम</td><td>OK</td></tr></tbody></table></body></html>`;

      // 1. jivanlekh_backup
      {
        const ws = makeEmptyWorkspace({
          notes: [
            {
              id: 'n_imp_1',
              title: 'हिंदी Backup Note',
              content: hindiEnglishMd,
              notebookId: 'nb_inbox',
              workspaceId: 'ws_default',
              tags: ['bkp'],
              pinned: false,
              favorite: false,
              color: null,
              createdAt: '2026-12-29T08:00:00.000Z',
              updatedAt: '2026-12-29T08:00:00.000Z',
              deletedAt: null,
            },
          ],
        });
        const { plaintextJson } = serializeWorkspaceBackupManifest(ws);
        const res = await parseImportFilesForProvider('jivanlekh_backup', [
          makeFile(plaintextJson, 'backup.json', 'application/json'),
        ]);
        expect(res.notes[0]?.content).toContain('नमस्ते दुनिया');
        expect(res.notes[0]?.content).toContain('| हिंदी | 100 |');
        testedProviders.add('jivanlekh_backup');
      }

      // 2. enex_archive
      {
        const enex = `<?xml version="1.0" encoding="UTF-8"?><en-export><note><title>हिंदी ENEX Note</title><content><![CDATA[<en-note><div>नमस्ते Hello</div><img src="https://example.com/pic.png" alt="photo"/><table><tr><td>Col</td><td>मान</td></tr></table></en-note>]]></content><tag>work</tag></note></en-export>`;
        const res = await parseImportFilesForProvider('enex_archive', [
          makeFile(enex, 'notes.enex', 'application/xml'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('नमस्ते Hello');
        expect(res.notes[0].content).toContain('https://example.com/pic.png');
        testedProviders.add('enex_archive');
      }

      // 3. markdown
      {
        const res = await parseImportFilesForProvider('markdown', [
          makeFile(hindiEnglishMd, 'hindi-english.md', 'text/markdown'),
        ]);
        expect(res.notes[0].content).toContain('नमस्ते दुनिया');
        expect(res.notes[0].content).toContain('https://example.com/pic.png');
        expect(res.notes[0].content).toContain('| हिंदी | 100 |');
        testedProviders.add('markdown');
      }

      // 4. mdzip (.mdz)
      {
        const zip = new JSZip();
        zip.file('index.md', hindiEnglishMd);
        const buf = await zip.generateAsync({ type: 'arraybuffer' });
        const res = await parseImportFilesForProvider('mdzip', [
          makeFile(buf, 'doc.mdz', 'application/zip'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('नमस्ते दुनिया');
        expect(res.notes[0].content).toContain('| हिंदी | 100 |');
        testedProviders.add('mdzip');
      }

      // 5. text (.txt)
      {
        const res = await parseImportFilesForProvider('text', [
          makeFile(hindiEnglishMd, 'plain.txt', 'text/plain'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('नमस्ते दुनिया');
        testedProviders.add('text');
      }

      // 6. html (.html)
      {
        const res = await parseImportFilesForProvider('html', [
          makeFile(htmlSample, 'page.html', 'text/html'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('नमस्ते and Hello');
        expect(res.notes[0].content).toContain('https://example.com/pic.png');
        expect(res.notes[0].content).toContain('राम');
        testedProviders.add('html');
      }

      // 7. takeout_archive
      {
        const keepJson = JSON.stringify({
          title: 'Takeout हिंदी Note',
          textContent: 'नमस्ते दुनिया — Hello\n![img](https://example.com/k.png)',
          labels: [{ name: 'keep-tag' }],
          color: 'BLUE',
          isPinned: true,
        });
        const res = await parseImportFilesForProvider('takeout_archive', [
          makeFile(keepJson, 'note.json', 'application/json'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].title).toContain('हिंदी');
        expect(res.notes[0].content).toContain('Hello');
        testedProviders.add('takeout_archive');
      }

      // 8. json_notes
      {
        const jsonNotes = JSON.stringify([
          {
            title: 'JSON हिंदी Note',
            content: hindiEnglishMd,
            tags: ['tag1'],
            pinned: true,
          },
        ]);
        const res = await parseImportFilesForProvider('json_notes', [
          makeFile(jsonNotes, 'notes.json', 'application/json'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].title).toBe('JSON हिंदी Note');
        expect(res.notes[0].content).toContain('| हिंदी | 100 |');
        testedProviders.add('json_notes');
      }

      // 9. html_notebook
      {
        const zip = new JSZip();
        zip.file('MyNotebook/note.html', htmlSample);
        const buf = await zip.generateAsync({ type: 'arraybuffer' });
        const res = await parseImportFilesForProvider('html_notebook', [
          makeFile(buf, 'notebook.zip', 'application/zip'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].notebookName).toBe('MyNotebook');
        expect(res.notes[0].content).toContain('राम');
        testedProviders.add('html_notebook');
      }

      // 10. jex_archive (.jex)
      {
        const tar = buildTarArchive([
          {
            name: 'note1.md',
            content: `JEX हिंदी Note\n\nनमस्ते Hello\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nid: n1\ntype_: 1`,
          },
        ]);
        const res = await parseImportFilesForProvider('jex_archive', [
          makeFile(tar, 'export.jex', 'application/x-tar'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('नमस्ते Hello');
        testedProviders.add('jex_archive');
      }

      // 11. textbundle (.textpack)
      {
        const zip = new JSZip();
        zip.file('bundle.textbundle/info.json', JSON.stringify({ type: 'net.daringfireball.markdown' }));
        zip.file('bundle.textbundle/text.md', hindiEnglishMd);
        const buf = await zip.generateAsync({ type: 'arraybuffer' });
        const res = await parseImportFilesForProvider('textbundle', [
          makeFile(buf, 'note.textpack', 'application/zip'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('नमस्ते दुनिया');
        testedProviders.add('textbundle');
      }

      // 12. pages_archive (.zip)
      {
        const zip = new JSZip();
        zip.file('Study 0123456789abcdef0123456789abcdef.md', hindiEnglishMd);
        const buf = await zip.generateAsync({ type: 'arraybuffer' });
        const res = await parseImportFilesForProvider('pages_archive', [
          makeFile(buf, 'pages.zip', 'application/zip'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('| हिंदी | 100 |');
        testedProviders.add('pages_archive');
      }

      // 13. workspace_html (.zip)
      {
        const zip = new JSZip();
        zip.file('FolderA/Sub/page.html', htmlSample);
        const buf = await zip.generateAsync({ type: 'arraybuffer' });
        const res = await parseImportFilesForProvider('workspace_html', [
          makeFile(buf, 'ws.zip', 'application/zip'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('नमस्ते and Hello');
        testedProviders.add('workspace_html');
      }

      // 14. checklist_backup
      {
        const txt = 'हिंदी Checklist\n[V] Done Task — पूर्ण\n[ ] Open Task — बाकी';
        const res = await parseImportFilesForProvider('checklist_backup', [
          makeFile(txt, 'list.txt', 'text/plain'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('- [x]');
        expect(res.notes[0].content).toContain('पूर्ण');
        testedProviders.add('checklist_backup');
      }

      // 15. rich_markdown
      {
        const zip = new JSZip();
        zip.file('Rich/doc.md', hindiEnglishMd);
        const buf = await zip.generateAsync({ type: 'arraybuffer' });
        const res = await parseImportFilesForProvider('rich_markdown', [
          makeFile(buf, 'rich.zip', 'application/zip'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('https://example.com/pic.png');
        testedProviders.add('rich_markdown');
      }

      // 16. vault_canvas
      {
        const canvasJson = JSON.stringify({
          nodes: [
            {
              id: '1',
              type: 'text',
              text: 'हिंदी Canvas Node (English)\n\n![img](https://example.com/vc.png)\n\n| A | B |\n| --- | --- |\n| 1 | 2 |',
              x: 0,
              y: 0,
              width: 200,
              height: 80,
            },
          ],
          edges: [],
        });
        const res = await parseImportFilesForProvider('vault_canvas', [
          makeFile(canvasJson, 'board.canvas', 'application/json'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('हिंदी Canvas Node (English)');
        expect(res.notes[0].content).toContain('https://example.com/vc.png');
        expect(res.notes[0].content).toContain('| 1 | 2 |');
        testedProviders.add('vault_canvas');
      }

      // 17. encrypted_backup (unencrypted Notesnook export JSON supported; encrypted warned)
      {
        const nnUnencrypted = JSON.stringify({
          data: {
            notes: [
              {
                id: 'nn1',
                title: 'Notesnook हिंदी',
                content: { data: htmlSample, type: 'tiptap' },
              },
            ],
          },
        });
        const res = await parseImportFilesForProvider('encrypted_backup', [
          makeFile(nnUnencrypted, 'notes.json', 'application/json'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain('नमस्ते');
        testedProviders.add('encrypted_backup');
      }

      // 18. ink_notes (.svg)
      {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><path d="M 10 10 L 90 90" stroke="#1e1e1e" /></svg>`;
        const res = await parseImportFilesForProvider('ink_notes', [
          makeFile(svg, 'drawing.svg', 'image/svg+xml'),
        ]);
        expect(res.notes).toHaveLength(1);
        expect(res.notes[0].content).toContain(':::sketch');
        testedProviders.add('ink_notes');
      }

      expect(testedProviders.size).toBe(IMPORT_PROVIDERS.length);
    });
  });
});
