// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attachCachedAttachmentPayloadsSync,
  getAttachmentData,
  getCachedAttachmentData,
  hydrateWorkspaceAttachments,
  offloadLargeAttachmentsForStorage,
  putAttachmentData,
  resetAttachmentStoreForTests,
} from '../attachmentStore';
import {
  parseImportedWorkspaceBackup,
  prepareWorkspaceForBackupOrExport,
  serializeWorkspaceBackupManifest,
} from '../backupExportImport';
import { createInitialWorkspaceData } from '../storage';
import {
  CANVAS_STICKERS,
  drawStickerElement,
  findStickerSpec,
} from '../../components/blocks/excaliself/stickerPack';
import {
  drawTableElement,
  getFontCss,
  measureMultilineText,
  resolveElementImageSrc,
  wrapTextLines,
} from '../../components/blocks/excaliself/renderers';
import {
  createDefaultExcaliScene,
  resolveSceneLayers,
  sanitizeExcaliScene,
  type ExcaliElement,
  type ExcaliScene,
} from '../../components/blocks/excaliself/types';
import { DEFAULT_TABLE_ROWS, evaluateSheetFormula } from '../../components/blocks/tableSheetEngine';
import { ExcalidrawCanvas } from '../../components/blocks/excaliself/ExcalidrawCanvas';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeEmptyScene(): ExcaliScene {
  return {
    ...createDefaultExcaliScene(),
    elements: [],
  };
}

function StatefulCanvasHarness({
  initialScene,
  readOnly = false,
  defaultFullscreen = true,
  onSceneUpdate,
  onSaveAttachment,
}: {
  initialScene: ExcaliScene;
  readOnly?: boolean;
  defaultFullscreen?: boolean;
  onSceneUpdate?: (next: ExcaliScene) => void;
  onSaveAttachment?: (att: {
    id: string;
    filename: string;
    mimeType: string;
    size: number;
    dataUrl: string;
  }) => void;
}) {
  const [scene, setScene] = useState<ExcaliScene>(initialScene);
  return (
    <ExcalidrawCanvas
      scene={scene}
      defaultFullscreen={defaultFullscreen}
      readOnly={readOnly}
      onSaveAttachment={onSaveAttachment}
      onChangeScene={(next) => {
        setScene(next);
        onSceneUpdate?.(next);
      }}
    />
  );
}

function makePointerEvt(
  type: string,
  opts: {
    clientX: number;
    clientY: number;
    pointerId?: number;
    pointerType?: string;
    pressure?: number;
  }
): Event {
  if (typeof PointerEvent !== 'undefined') {
    return new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: opts.pointerId ?? 1,
      pointerType: opts.pointerType ?? 'pen',
      clientX: opts.clientX,
      clientY: opts.clientY,
      pressure: opts.pressure ?? 0.5,
    });
  }
  const ev = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: opts.clientX,
    clientY: opts.clientY,
  });
  Object.defineProperty(ev, 'pointerId', { value: opts.pointerId ?? 1 });
  Object.defineProperty(ev, 'pointerType', { value: opts.pointerType ?? 'pen' });
  Object.defineProperty(ev, 'pressure', { value: opts.pressure ?? 0.5 });
  return ev;
}

function makeStubCanvasCtx(): CanvasRenderingContext2D {
  const noop = () => {};
  return {
    save: noop,
    restore: noop,
    scale: noop,
    translate: noop,
    rotate: noop,
    setTransform: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    rect: noop,
    roundRect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    fillText: noop,
    setLineDash: noop,
    drawImage: noop,
    measureText: (t: string) => ({ width: t.length * 8 } as TextMetrics),
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '14px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
}

describe('INK-4 — Text, Images, Tables, Stickers & Dynamic Layers', () => {
  let host: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    window.localStorage.clear();
    resetAttachmentStoreForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    host.remove();
    vi.restoreAllMocks();
  });

  it('supports bilingual Hindi/Devanagari & English text wrapping, fonts, rotation, formatting and undo/redo', async () => {
    for (const family of ['hand', 'sans', 'mono'] as const) {
      const css = getFontCss(family, 18);
      expect(css).toContain('Noto Sans Devanagari');
      expect(css).toContain('Mangal');
    }

    const stubCtx = makeStubCanvasCtx();
    const lines = wrapTextLines(
      'आज का अध्ययन नोट्स\nHello World Physics Notes',
      16,
      'hand',
      160,
      stubCtx
    );
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines[0]).toContain('आज');

    const measured = measureMultilineText(
      'नमस्ते दुनिया — Study Notes 2026',
      20,
      'sans',
      120,
      240
    );
    expect(measured.width).toBeGreaterThanOrEqual(120);
    expect(measured.height).toBeGreaterThan(28);

    const textEl: ExcaliElement = {
      id: 'txt_hi_1',
      type: 'text',
      x: 80,
      y: 90,
      width: 180,
      height: 52,
      angle: 0.25,
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      seed: 12,
      text: 'जीवन लेख',
      fontSize: 18,
      fontFamily: 'hand',
      textAlign: 'left',
      layerId: 2,
    };

    let latestScene: ExcaliScene = { ...makeEmptyScene(), elements: [textEl] };
    await act(async () => {
      root = createRoot(host);
      root.render(
        <StatefulCanvasHarness
          initialScene={latestScene}
          onSceneUpdate={(next) => {
            latestScene = next;
          }}
        />
      );
    });

    const canvas = document.body.querySelector('[data-excalidraw="true"] canvas') as HTMLCanvasElement;
    expect(canvas).toBeTruthy();

    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    await act(async () => {
      canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 120, clientY: 110 }));
    });

    const textarea = document.body.querySelector('textarea') as HTMLTextAreaElement | null;
    expect(textarea).toBeTruthy();
    expect(textarea!.value).toBe('जीवन लेख');
    expect(textarea!.style.transform).toContain('0.25rad');

    // Floating format bar controls: font family, A+, alignment
    const sansBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'sans'
    );
    const incBtn = document.body.querySelector('button[aria-label="Increase text size"]') as HTMLButtonElement | null;
    const alignBtn = document.body.querySelector('button[aria-label="Cycle text alignment"]') as HTMLButtonElement | null;
    expect(sansBtn).toBeTruthy();
    expect(incBtn).toBeTruthy();
    expect(alignBtn).toBeTruthy();

    await act(async () => {
      sansBtn!.click();
      incBtn!.click();
      alignBtn!.click();
    });

    expect(latestScene.elements[0].fontFamily).toBe('sans');
    expect(latestScene.elements[0].fontSize).toBe(20);
    expect(latestScene.elements[0].textAlign).toBe('center');

    // Edit bilingual text & commit via blur
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value'
      )!.set!;
      setter.call(textarea, 'अध्याय १\nEnglish Notes');
      textarea!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      textarea!.blur();
    });

    expect(latestScene.elements[0].text).toBe('अध्याय १\nEnglish Notes');
    expect(latestScene.elements[0].height).toBeGreaterThanOrEqual(52);

    // Undo restores previous value cleanly
    const undoBtn = document.body.querySelector('button[aria-label="Undo"]') as HTMLButtonElement;
    expect(undoBtn).toBeTruthy();
    await act(async () => {
      undoBtn.click();
    });
    expect(latestScene.elements[0].text).toBe('जीवन लेख');
  });

  it('offloads large attachments from localStorage JSON, hydrates for backup export/restore, preserves legacy inline images, and crops images non-destructively', async () => {
    const bigPayload = `data:image/png;base64,${'A'.repeat(24000)}`;
    const ws = createInitialWorkspaceData();
    ws.attachments = [
      {
        id: 'att_canvas_big',
        noteId: ws.notes[0].id,
        filename: 'scan.png',
        mimeType: 'image/png',
        size: bigPayload.length,
        createdAt: '27-12-2026',
        updatedAt: '27-12-2026',
        dataUrl: bigPayload,
      },
    ];

    const offloaded = offloadLargeAttachmentsForStorage(ws);
    expect(offloaded.attachments?.[0].dataUrl).toBeUndefined();
    expect(offloaded.attachments?.[0].id).toBe('att_canvas_big');
    expect(getCachedAttachmentData('att_canvas_big')).toBe(bigPayload);
    expect(await getAttachmentData('att_canvas_big')).toBe(bigPayload);

    // Backup export hydrates cached / IndexedDB payload cleanly and round-trips via backup parser
    const prepped = prepareWorkspaceForBackupOrExport(offloaded);
    expect(prepped.attachments?.[0].dataUrl).toBe(bigPayload);

    const { plaintextJson: backupJson } = serializeWorkspaceBackupManifest(offloaded);
    expect(backupJson).toContain(bigPayload.slice(0, 40));

    resetAttachmentStoreForTests();
    expect(getCachedAttachmentData('att_canvas_big')).toBeUndefined();

    const parsed = await parseImportedWorkspaceBackup(backupJson);
    await hydrateWorkspaceAttachments(parsed);
    expect(getCachedAttachmentData('att_canvas_big')).toBe(bigPayload);

    // Legacy inline imageDataUrl stays self-contained & resolves alongside offloaded attachmentId
    const legacyImgEl: ExcaliElement = {
      id: 'img_legacy',
      type: 'image',
      x: 20,
      y: 20,
      width: 140,
      height: 100,
      imageDataUrl: 'data:image/png;base64,INLINE_OK',
      strokeColor: 'transparent',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 1,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      seed: 1,
    };
    const syncedImgEl: ExcaliElement = {
      id: 'img_synced',
      type: 'image',
      x: 200,
      y: 20,
      width: 200,
      height: 140,
      attachmentId: 'att_canvas_big',
      strokeColor: 'transparent',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 1,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      seed: 2,
      layerId: 2,
    };
    expect(resolveElementImageSrc(legacyImgEl)).toBe('data:image/png;base64,INLINE_OK');
    expect(resolveElementImageSrc(syncedImgEl)).toBe(bigPayload);

    // Sanitizer clamps & preserves non-destructive crop + verifies attachCachedAttachmentPayloadsSync
    const sanitized = sanitizeExcaliScene({
      ...makeEmptyScene(),
      elements: [
        {
          ...syncedImgEl,
          crop: { x: 0.1, y: 0.2, w: 0.65, h: 0.55 },
        },
      ],
    });
    expect(sanitized.elements[0].crop).toEqual({ x: 0.1, y: 0.2, w: 0.65, h: 0.55 });

    await putAttachmentData('att_sync_check', bigPayload);
    const reattached = attachCachedAttachmentPayloadsSync({
      ...ws,
      attachments: [
        {
          id: 'att_sync_check',
          noteId: ws.notes[0].id,
          filename: 'p.png',
          mimeType: 'image/png',
          size: bigPayload.length,
          createdAt: '27-12-2026',
          updatedAt: '27-12-2026',
        },
      ],
    });
    expect(reattached.attachments?.[0].dataUrl).toBe(bigPayload);

    // UI: gallery + camera capture inputs exist & interactive crop bar applies crop cleanly with Undo
    let latestScene: ExcaliScene = { ...makeEmptyScene(), elements: [syncedImgEl] };
    await act(async () => {
      root = createRoot(host);
      root.render(
        <StatefulCanvasHarness
          initialScene={latestScene}
          onSceneUpdate={(next) => {
            latestScene = next;
          }}
        />
      );
    });

    const camInput = document.body.querySelector('input[capture="environment"]') as HTMLInputElement;
    expect(camInput).toBeTruthy();
    expect(camInput.getAttribute('accept')).toBe('image/*');

    const canvas = document.body.querySelector('[data-excalidraw="true"] canvas') as HTMLCanvasElement;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Click center of syncedImgEl (300, 90) to select it
    await act(async () => {
      canvas.dispatchEvent(makePointerEvt('pointerdown', { clientX: 300, clientY: 90 }));
      canvas.dispatchEvent(makePointerEvt('pointerup', { clientX: 300, clientY: 90 }));
    });

    const cropBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Crop'
    );
    expect(cropBtn).toBeTruthy();
    await act(async () => {
      cropBtn!.click();
    });

    expect(document.body.textContent).toContain('Apply Crop');
    // Drag NW crop corner inward from (200, 20) to (240, 48) -> dx=+0.2, dy=+0.2
    await act(async () => {
      canvas.dispatchEvent(makePointerEvt('pointerdown', { clientX: 200, clientY: 20 }));
      canvas.dispatchEvent(makePointerEvt('pointermove', { clientX: 240, clientY: 48 }));
      canvas.dispatchEvent(makePointerEvt('pointerup', { clientX: 240, clientY: 48 }));
    });

    const applyCropBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Apply Crop'
    );
    expect(applyCropBtn).toBeTruthy();
    await act(async () => {
      applyCropBtn!.click();
    });

    expect(latestScene.elements[0].crop).toBeDefined();
    expect(latestScene.elements[0].crop!.x).toBeCloseTo(0.2, 2);
    expect(latestScene.elements[0].crop!.y).toBeCloseTo(0.2, 2);

    const undoBtn = document.body.querySelector('button[aria-label="Undo"]') as HTMLButtonElement;
    await act(async () => {
      undoBtn.click();
    });
    expect(latestScene.elements[0].crop).toBeUndefined();
  });

  it('reuses tableSheetEngine on canvas tables and opens lazy TableSheetBlock modal with Undo/Redo', async () => {
    const sampleRows = [
      ['Item', 'Qty', 'Total'],
      ['Pen', '2', '40'],
      ['Sum', '1', '=SUM(B2:B2)+C2'],
    ];
    expect(evaluateSheetFormula('=SUM(B2:B2)+C2', sampleRows, 2, 2)).toBe('42');

    // Canvas 2D table renderer uses shared formula/summary calculation safely
    const ctx = makeStubCanvasCtx();
    const tableEl: ExcaliElement = {
      id: 'tbl_1',
      type: 'table',
      x: 40,
      y: 40,
      width: 340,
      height: 190,
      strokeColor: '#4f46e5',
      backgroundColor: '#ffffff',
      fillStyle: 'solid',
      strokeWidth: 1.6,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      seed: 9,
      tableRows: sampleRows,
      tableMeta: { hasHeaderRow: true, summaryRow: ['count', 'sum', 'sum'] },
      layerId: 2,
    };
    drawTableElement(ctx, tableEl, { minX: 40, minY: 40, maxX: 380, maxY: 230, w: 340, h: 190 }, false);

    let latestScene = makeEmptyScene();
    await act(async () => {
      root = createRoot(host);
      root.render(
        <StatefulCanvasHarness
          initialScene={latestScene}
          onSceneUpdate={(next) => {
            latestScene = next;
          }}
        />
      );
    });

    // Open Insert (+) -> Table Sheet
    const insertBtn = document.body.querySelector('button[aria-label="Insert items"]') as HTMLButtonElement;
    expect(insertBtn).toBeTruthy();
    await act(async () => {
      insertBtn.click();
    });

    const tableBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Table Sheet')
    );
    expect(tableBtn).toBeTruthy();
    await act(async () => {
      tableBtn!.click();
    });

    // Inserted element with DEFAULT_TABLE_ROWS + opened modal dialog
    expect(latestScene.elements.length).toBe(1);
    expect(latestScene.elements[0].type).toBe('table');
    expect(latestScene.elements[0].tableRows).toEqual(DEFAULT_TABLE_ROWS);

    // Wait for lazy TableSheetBlock suspense resolution
    await act(async () => {
      await new Promise((r) => setTimeout(r, 120));
    });
    const dialog = document.body.querySelector('[role="dialog"][aria-label="Edit Canvas Table"]');
    expect(dialog).toBeTruthy();
    expect(dialog!.textContent).toContain('Canvas Table Sheet');

    // Close modal via Done, then Undo removes table and Redo brings it back
    const doneBtn = Array.from(dialog!.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Done'
    );
    expect(doneBtn).toBeTruthy();
    await act(async () => {
      doneBtn!.click();
    });
    expect(document.body.querySelector('[role="dialog"][aria-label="Edit Canvas Table"]')).toBeNull();

    const undoBtn = document.body.querySelector('button[aria-label="Undo"]') as HTMLButtonElement;
    const redoBtn = document.body.querySelector('button[aria-label="Redo"]') as HTMLButtonElement;
    await act(async () => {
      undoBtn.click();
    });
    expect(latestScene.elements.length).toBe(0);
    await act(async () => {
      redoBtn.click();
    });
    expect(latestScene.elements.length).toBe(1);
    expect(latestScene.elements[0].type).toBe('table');
  });

  it('inserts original bilingual vector stickers and renders them crisply', async () => {
    expect(CANVAS_STICKERS.length).toBeGreaterThanOrEqual(16);
    const hiSticker = CANVAS_STICKERS.find((s) => s.id === 'imp_hi');
    expect(hiSticker).toBeTruthy();
    expect(findStickerSpec(hiSticker!.id).shortText).toBe('ज़रूरी • IMP');

    const ctx = makeStubCanvasCtx();
    drawStickerElement(
      ctx,
      {
        id: 'st_test',
        type: 'sticker',
        stickerId: 'important',
        x: 10,
        y: 10,
        width: 108,
        height: 96,
        strokeColor: '#ca8a04',
        backgroundColor: '#fef9c3',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 4,
      },
      { minX: 10, minY: 10, maxX: 118, maxY: 106, w: 108, h: 96 }
    );

    let latestScene = makeEmptyScene();
    await act(async () => {
      root = createRoot(host);
      root.render(
        <StatefulCanvasHarness
          initialScene={latestScene}
          onSceneUpdate={(next) => {
            latestScene = next;
          }}
        />
      );
    });

    const insertBtn = document.body.querySelector('button[aria-label="Insert items"]') as HTMLButtonElement;
    await act(async () => {
      insertBtn.click();
    });
    const stickersMenuBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Stickers')
    );
    expect(stickersMenuBtn).toBeTruthy();
    await act(async () => {
      stickersMenuBtn!.click();
    });

    const pickBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('ज़रूरी • IMP')
    );
    expect(pickBtn).toBeTruthy();
    await act(async () => {
      pickBtn!.click();
    });

    expect(latestScene.elements.length).toBe(1);
    expect(latestScene.elements[0].type).toBe('sticker');
    expect(latestScene.elements[0].stickerId).toBe('imp_hi');
  });

  it('supports dynamic layers (add, rename, reorder, hide, lock, delete) with Undo/Redo and lock protection, preserving legacy scenes', async () => {
    // Legacy scene without scene.layers resolves to default 4 layers & honors hiddenLayers
    const legacy = sanitizeExcaliScene({
      ...makeEmptyScene(),
      hiddenLayers: [1],
      elements: [],
    });
    const resolvedLegacy = resolveSceneLayers(legacy);
    expect(resolvedLegacy).toHaveLength(4);
    expect(resolvedLegacy.find((l) => l.id === 1)?.hidden).toBe(true);

    let latestScene: ExcaliScene = {
      ...makeEmptyScene(),
      elements: [
        {
          id: 'stroke_layer2',
          type: 'freedraw',
          x: 60,
          y: 60,
          width: 120,
          height: 30,
          points: [
            { x: 0, y: 0, p: 0.5 },
            { x: 120, y: 30, p: 0.5 },
          ],
          strokeColor: '#1e1e1e',
          backgroundColor: 'transparent',
          fillStyle: 'solid',
          strokeWidth: 2,
          strokeStyle: 'solid',
          roughness: 0,
          opacity: 100,
          seed: 5,
          layerId: 2,
        },
      ],
    };

    await act(async () => {
      root = createRoot(host);
      root.render(
        <StatefulCanvasHarness
          initialScene={latestScene}
          onSceneUpdate={(next) => {
            latestScene = next;
          }}
        />
      );
    });

    const layersBtn = document.body.querySelector('button[aria-label="Layers"]') as HTMLButtonElement;
    expect(layersBtn).toBeTruthy();
    await act(async () => {
      layersBtn.click();
    });

    // 1. Add Layer
    const addLayerBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add Layer')
    );
    expect(addLayerBtn).toBeTruthy();
    await act(async () => {
      addLayerBtn!.click();
    });
    expect(resolveSceneLayers(latestScene)).toHaveLength(5);

    const addedLayer = resolveSceneLayers(latestScene)[4];

    // 2. Rename newly added layer
    const renameBtn = document.body.querySelector(
      `button[aria-label="Rename ${addedLayer.name}"]`
    ) as HTMLButtonElement;
    expect(renameBtn).toBeTruthy();
    await act(async () => {
      renameBtn.click();
    });
    const renameInput = Array.from(document.body.querySelectorAll('input[type="text"]')).find(
      (i) => (i as HTMLInputElement).value === addedLayer.name
    ) as HTMLInputElement;
    expect(renameInput).toBeTruthy();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(renameInput, 'Hindi Notes');
      renameInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const saveRenameBtn = document.body.querySelector('button[aria-label="Save layer name"]') as HTMLButtonElement;
    await act(async () => {
      saveRenameBtn.click();
    });
    expect(resolveSceneLayers(latestScene).some((l) => l.name === 'Hindi Notes')).toBe(true);

    // 3. Reorder layer down
    const downBtn = document.body.querySelector(
      'button[aria-label="Move Hindi Notes down"]'
    ) as HTMLButtonElement;
    expect(downBtn).toBeTruthy();
    await act(async () => {
      downBtn.click();
    });
    expect(resolveSceneLayers(latestScene)[3].name).toBe('Hindi Notes');

    // 4. Hide & Lock Main Drawing (layerId: 2)
    const hideBtn = document.body.querySelector(
      'button[aria-label="Hide Main Drawing"]'
    ) as HTMLButtonElement;
    const lockBtn = document.body.querySelector(
      'button[aria-label="Lock Main Drawing"]'
    ) as HTMLButtonElement;
    await act(async () => {
      hideBtn.click();
      lockBtn.click();
    });
    const layer2 = resolveSceneLayers(latestScene).find((l) => l.id === 2)!;
    expect(layer2.hidden).toBe(true);
    expect(layer2.locked).toBe(true);

    // Attempt to draw on locked active layer fails gracefully without mutating elements
    const countBeforeLockedDraw = latestScene.elements.length;
    const canvas = document.body.querySelector('[data-excalidraw="true"] canvas') as HTMLCanvasElement;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    // Switch activeLayer to locked Main Drawing first
    const layer2RowBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Main Drawing')
    );
    expect(layer2RowBtn).toBeTruthy();
    await act(async () => {
      layer2RowBtn!.click();
    });
    await act(async () => {
      canvas.dispatchEvent(makePointerEvt('pointerdown', { clientX: 250, clientY: 250 }));
      canvas.dispatchEvent(makePointerEvt('pointermove', { clientX: 300, clientY: 270 }));
      canvas.dispatchEvent(makePointerEvt('pointerup', { clientX: 300, clientY: 270 }));
    });
    expect(latestScene.elements.length).toBe(countBeforeLockedDraw);

    // 5. Delete "Hindi Notes" layer, then Undo restores it!
    await act(async () => {
      layersBtn.click();
    });
    const deleteLayerBtn = document.body.querySelector(
      'button[aria-label="Delete Hindi Notes"]'
    ) as HTMLButtonElement;
    expect(deleteLayerBtn).toBeTruthy();
    await act(async () => {
      deleteLayerBtn.click();
    });
    expect(resolveSceneLayers(latestScene)).toHaveLength(4);
    expect(resolveSceneLayers(latestScene).some((l) => l.name === 'Hindi Notes')).toBe(false);

    const undoBtn = document.body.querySelector('button[aria-label="Undo"]') as HTMLButtonElement;
    await act(async () => {
      undoBtn.click();
    });
    expect(resolveSceneLayers(latestScene)).toHaveLength(5);
    expect(resolveSceneLayers(latestScene).some((l) => l.name === 'Hindi Notes')).toBe(true);
  });

  it('preserves INK-2.1 and INK-3 controls (minimise toolbar, locked preview, eraser clear page)', async () => {
    // 1. Inline note mode remains strictly locked behind CanvasPreviewLock
    await act(async () => {
      root = createRoot(host);
      root.render(
        <StatefulCanvasHarness initialScene={makeEmptyScene()} defaultFullscreen={false} readOnly />
      );
    });
    expect(document.body.querySelector('[data-canvas-preview-lock="true"]')).toBeTruthy();

    await act(async () => {
      root!.unmount();
      root = null;
    });

    // 2. Fullscreen preserves minimise button & eraser whole-page clear
    await act(async () => {
      root = createRoot(host);
      root.render(<StatefulCanvasHarness initialScene={makeEmptyScene()} defaultFullscreen />);
    });
    const minBtn = document.body.querySelector('button[aria-label="Minimise toolbar"]');
    expect(minBtn).toBeTruthy();
    const moreBtn = document.body.querySelector('button[aria-label="Jeevan Draw options"]') as HTMLButtonElement;
    expect(moreBtn).toBeTruthy();
    await act(async () => {
      moreBtn.click();
    });
    const eraserOpt = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Eraser & Clear Page')
    );
    expect(eraserOpt).toBeTruthy();
    await act(async () => {
      eraserOpt!.click();
    });
    expect(document.body.textContent).toContain('Rub-out Eraser');
    expect(document.body.textContent).toContain('Clear Whole Page');
  });
});
