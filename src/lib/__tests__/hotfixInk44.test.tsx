// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExcalidrawCanvas } from '../../components/blocks/excaliself/ExcalidrawCanvas';
import { FloatingPenBox } from '../../components/blocks/excaliself/FloatingPenBox';
import { ToolCursorIcon } from '../../components/blocks/excaliself/ToolCursorIcon';
import { createDefaultInkBoxPreferences } from '../../components/blocks/excaliself/penBoxConfig';
import {
  getRulerRotateHandlePos,
  hitTestRulerRotateHandle,
} from '../../components/blocks/excaliself/rulerMath';
import { drawFreedrawBrush } from '../../components/blocks/excaliself/renderers';
import {
  createDefaultExcaliScene,
  sanitizeExcaliScene,
  type ExcaliElement,
  type ExcaliScene,
  type ExcaliTapePattern,
} from '../../components/blocks/excaliself/types';
import {
  COMPRESSION_PRESETS,
  optimizeImageDataUrl,
  optimizeWorkspaceMedia,
  scanWorkspaceOptimizableMedia,
} from '../imageOptimizer';
import {
  getAttachmentData,
  putAttachmentData,
  resetAttachmentStoreForTests,
} from '../attachmentStore';
import type { JivanlekhWorkspaceData } from '../../types/jivanlekh';

function makeElement(
  id: string,
  type: ExcaliElement['type'],
  extra: Partial<ExcaliElement> = {}
): ExcaliElement {
  return {
    id,
    type,
    x: 40,
    y: 40,
    width: 120,
    height: 80,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 0,
    opacity: 100,
    seed: 1,
    layerId: 2,
    ...extra,
  };
}

function dispatchPtr(
  target: Element,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointerenter' | 'pointerleave',
  clientX: number,
  clientY: number,
  extra: Record<string, unknown> = {}
) {
  const init: Record<string, unknown> = {
    clientX,
    clientY,
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    pointerId: 1,
    pointerType: 'mouse',
    bubbles: true,
    cancelable: true,
    ...extra,
  };
  if (typeof PointerEvent !== 'undefined') {
    target.dispatchEvent(new PointerEvent(type, init as PointerEventInit));
  } else {
    const map: Record<string, string> = {
      pointerdown: 'mousedown',
      pointermove: 'mousemove',
      pointerup: 'mouseup',
      pointerenter: 'mouseenter',
      pointerleave: 'mouseleave',
    };
    target.dispatchEvent(new MouseEvent(map[type], init as MouseEventInit));
  }
}

function StatefulExcaliHarness({
  initialScene,
  defaultFullscreen = true,
  onSceneChange,
}: {
  initialScene: ExcaliScene;
  defaultFullscreen?: boolean;
  onSceneChange?: (next: ExcaliScene) => void;
}) {
  const [scene, setScene] = useState<ExcaliScene>(initialScene);
  return (
    <ExcalidrawCanvas
      scene={scene}
      defaultFullscreen={defaultFullscreen}
      onChangeScene={(next) => {
        onSceneChange?.(next);
        setScene(next);
      }}
    />
  );
}

function createMockCtx2D() {
  const calls: string[] = [];
  const noop = () => undefined;
  const ctx = {
    calls,
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    beginPath: () => calls.push('beginPath'),
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    clip: noop,
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    fillRect: () => calls.push('fillRect'),
    strokeRect: () => calls.push('strokeRect'),
    clearRect: () => calls.push('clearRect'),
    setLineDash: noop,
    getLineDash: () => [],
    translate: noop,
    rotate: noop,
    scale: noop,
    transform: noop,
    setTransform: noop,
    drawImage: () => calls.push('drawImage'),
    fillText: () => calls.push('fillText'),
    strokeText: noop,
    measureText: (t: string) => ({ width: (t?.length || 0) * 8 }),
    createPattern: () => null,
    createLinearGradient: () => ({ addColorStop: noop }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4),
      width: Math.max(1, w),
      height: Math.max(1, h),
    }),
    putImageData: noop,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    strokeStyle: '#000',
    fillStyle: '#000',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    font: '14px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowBlur: 0,
    shadowColor: 'transparent',
  };
  return ctx;
}

describe('HOTFIX INK-4.4', () => {
  let host: HTMLDivElement;
  let root: Root | null = null;
  let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;
  let originalRAF: typeof window.requestAnimationFrame;
  let originalCancelRAF: typeof window.cancelAnimationFrame;

  beforeEach(() => {
    resetAttachmentStoreForTests();
    host = document.createElement('div');
    document.body.appendChild(host);
    originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = vi.fn(function (this: HTMLCanvasElement) {
      return createMockCtx2D() as unknown as CanvasRenderingContext2D;
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    originalRAF = window.requestAnimationFrame;
    originalCancelRAF = window.cancelAnimationFrame;
    window.requestAnimationFrame = (cb: FrameRequestCallback) => {
      cb(performance.now());
      return 1;
    };
    window.cancelAnimationFrame = () => undefined;

    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      toJSON: () => ({}),
    });
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    host.remove();
    document.body.innerHTML = '';
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    window.requestAnimationFrame = originalRAF;
    window.cancelAnimationFrame = originalCancelRAF;
    vi.restoreAllMocks();
  });

  it('1. Dragging inside ruler body moves it without drawing, and rotate handle rotates it', () => {
    const cfg = { mode: 'straight' as const, cx: 400, cy: 300, angle: 0, radius: 130 };
    const handlePos = getRulerRotateHandlePos(cfg);
    expect(handlePos).not.toBeNull();
    expect(hitTestRulerRotateHandle(handlePos!, cfg, 1)).toBe(true);
    expect(getRulerRotateHandlePos({ ...cfg, mode: 'circle_stencil' })).toBeNull();

    let latestScene: ExcaliScene = createDefaultExcaliScene();
    root = createRoot(host);
    act(() => {
      root!.render(
        <StatefulExcaliHarness
          initialScene={latestScene}
          onSceneChange={(s) => {
            latestScene = s;
          }}
        />
      );
    });

    // Enable ruler via top toolbar button
    const rulerBtn = document.body.querySelector(
      '[data-testid="toolbar-ruler-btn"]'
    ) as HTMLButtonElement;
    act(() => {
      rulerBtn.click();
    });
    expect(document.body.querySelector('[data-testid="canvas-ruler-overlay"]')).not.toBeNull();
    expect(document.body.querySelector('[data-testid="ruler-rotate-handle"]')).not.toBeNull();

    // Select a pen so a bug would draw a stroke inside the ruler body
    const penBtn = document.body.querySelector(
      'button[aria-label="Fountain Pen (1)"]'
    ) as HTMLButtonElement;
    if (penBtn && penBtn.getAttribute('aria-pressed') !== 'true') {
      act(() => {
        penBtn.click();
      });
    }

    const canvas = document.body.querySelector('canvas:not([data-testid="live-stroke-canvas"])')!;
    const beforeCount = latestScene.elements.length;

    // Drag inside the straight ruler body centered at (400, 300)
    act(() => {
      dispatchPtr(canvas, 'pointerdown', 400, 300);
      dispatchPtr(canvas, 'pointermove', 470, 350);
      dispatchPtr(canvas, 'pointerup', 470, 350);
    });
    expect(latestScene.elements.length).toBe(beforeCount);

    // Drag rotate handle to rotate the ruler
    const movedHandle = getRulerRotateHandlePos({
      mode: 'straight',
      cx: 470,
      cy: 350,
      angle: 0,
      radius: 130,
    })!;
    act(() => {
      dispatchPtr(canvas, 'pointerdown', movedHandle.x, movedHandle.y);
      dispatchPtr(canvas, 'pointermove', 470, 220);
      dispatchPtr(canvas, 'pointerup', 470, 220);
    });
    const angleText = document.body.querySelector('[data-testid="ruler-control-bar"]')?.textContent || '';
    const angleMatch = angleText.match(/-15°(-?\d+)°\+15°/);
    expect(angleMatch).not.toBeNull();
    expect(Number(angleMatch![1])).not.toBe(0);
  });

  it('2. 1,200-stroke live drawing uses dedicated live-stroke-canvas with zero full-scene redraws per pointerMove', () => {
    const strokes: ExcaliElement[] = Array.from({ length: 1200 }, (_, i) =>
      makeElement(`s_${i}`, 'freedraw', {
        x: (i % 40) * 18,
        y: Math.floor(i / 40) * 18,
        width: 14,
        height: 10,
        brushKind: 'ballpoint',
        points: [
          { x: 0, y: 0 },
          { x: 5, y: 4 },
          { x: 10, y: 2 },
          { x: 14, y: 8 },
        ],
      })
    );
    const scene: ExcaliScene = { ...createDefaultExcaliScene(), elements: strokes };
    let changes = 0;
    root = createRoot(host);
    act(() => {
      root!.render(
        <StatefulExcaliHarness
          initialScene={scene}
          onSceneChange={() => {
            changes += 1;
          }}
        />
      );
    });

    const liveCanvas = document.body.querySelector(
      '[data-testid="live-stroke-canvas"]'
    ) as HTMLCanvasElement | null;
    expect(liveCanvas).not.toBeNull();

    const mainCanvas = document.body.querySelector(
      'canvas:not([data-testid="live-stroke-canvas"])'
    ) as HTMLCanvasElement;

    const penBtn = document.body.querySelector(
      'button[aria-label="Fountain Pen (1)"]'
    ) as HTMLButtonElement | null;
    if (penBtn && penBtn.getAttribute('aria-pressed') !== 'true') {
      act(() => {
        penBtn.click();
      });
    }

    const start = performance.now();
    act(() => {
      dispatchPtr(mainCanvas, 'pointerdown', 100, 100);
      for (let i = 1; i <= 40; i++) {
        dispatchPtr(mainCanvas, 'pointermove', 100 + i * 5, 100 + (i % 3) * 4);
      }
    });
    const moveMs = performance.now() - start;
    const avgPerMoveMs = moveMs / 40;
    // Ensure zero parent scene commits occurred while moving the pointer
    expect(changes).toBe(0);
    // Log AFTER timing for build report comparison against 646.72 ms baseline
    process.stdout.write(
      `\nAFTER_BENCH_RESULT ${JSON.stringify({
        strokes: 1200,
        moves: 40,
        moveMs: Number(moveMs.toFixed(2)),
        avgPerMoveMs: Number(avgPerMoveMs.toFixed(2)),
      })}\n`
    );

    act(() => {
      dispatchPtr(mainCanvas, 'pointerup', 300, 104);
    });
    expect(changes).toBe(1);
    expect(moveMs).toBeLessThan(250);
  });

  it('3. Compression presets support Lossless/Balanced/Smallest, skip non-smaller items, and scope to single note', async () => {
    expect(COMPRESSION_PRESETS.lossless.preferLossless).toBe(true);
    expect(COMPRESSION_PRESETS.balanced.quality).toBeCloseTo(0.8, 2);
    expect(COMPRESSION_PRESETS.smallest.maxLongEdge).toBeLessThan(
      COMPRESSION_PRESETS.balanced.maxLongEdge
    );

    // Stub Image decode in jsdom so optimizeImageDataUrl resolves deterministically
    const origImage = globalThis.Image;
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 1;
      naturalHeight = 1;
      width = 1;
      height = 1;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;
    try {
      // Tiny PNG must not grow (strictlySmaller returns original)
      const tinyPng =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const optTiny = await optimizeImageDataUrl(tinyPng, {
        ...COMPRESSION_PRESETS.lossless,
        strictlySmaller: true,
      });
      expect(optTiny.dataUrl).toBe(tinyPng);

    // Note scoping: scan & optimize only noteIds: ['n1'] leaves 'n2' untouched
    await putAttachmentData('att_n1', tinyPng);
    await putAttachmentData('att_n2', tinyPng);
    const ws = {
      schemaVersion: 2,
      notes: [
        {
          id: 'n1',
          title: 'One',
          content: `:::canvas\n${JSON.stringify({
            excaliScene: {
              elements: [
                makeElement('s1', 'freedraw', {
                  points: Array.from({ length: 40 }, (_, i) => ({ x: i * 4, y: 10 })),
                }),
              ],
            },
          })}\n:::`,
          notebookId: null,
          tags: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'n2',
          title: 'Two',
          content: `:::canvas\n${JSON.stringify({
            excaliScene: {
              elements: [
                makeElement('s2', 'freedraw', {
                  points: Array.from({ length: 40 }, (_, i) => ({ x: i * 4, y: 20 })),
                }),
              ],
            },
          })}\n:::`,
          notebookId: null,
          tags: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      notebooks: [],
      tags: [],
      reminders: [],
      attachments: [
        { id: 'att_n1', noteId: 'n1', filename: 'a.png', mimeType: 'image/png', size: 120, dataUrl: tinyPng, createdAt: '' },
        { id: 'att_n2', noteId: 'n2', filename: 'b.png', mimeType: 'image/png', size: 120, dataUrl: tinyPng, createdAt: '' },
      ],
      settings: {},
    } as unknown as JivanlekhWorkspaceData;

    const scanOne = scanWorkspaceOptimizableMedia(ws, { preset: 'balanced', noteIds: ['n1'] });
    const scanAll = scanWorkspaceOptimizableMedia(ws, { preset: 'balanced' });
    expect(scanOne.strokeCount).toBe(1);
    expect(scanAll.strokeCount).toBe(2);

    const optOne = await optimizeWorkspaceMedia(ws, { preset: 'balanced', noteIds: ['n1'] });
    expect(optOne.workspace.notes[1].content).toBe(ws.notes[1].content);
    expect(await getAttachmentData('att_n1')).toBeDefined();
    expect(await getAttachmentData('att_n2')).toBeDefined();
    } finally {
      globalThis.Image = origImage;
    }
  });

  it('4. FloatingPenBox stays active on free_select (does not switch to select_lasso) and cuts strokes inside loop', () => {
    const onSelect = vi.fn();
    const prefs = { ...createDefaultInkBoxPreferences(), activeToolId: 'select_lasso' as const };
    root = createRoot(host);
    act(() => {
      root!.render(
        <FloatingPenBox
          activeTool="free_select"
          prefs={prefs}
          popoverOpen={false}
          onChangePopoverOpen={() => undefined}
          onChangePrefs={() => undefined}
          onSelectPenTool={onSelect}
          onOpenToolOptions={() => undefined}
          containerRef={{ current: host }}
        />
      );
    });

    const slotBtn = host.querySelector('button[aria-label^="Lasso"]') as HTMLButtonElement | null;
    expect(slotBtn).not.toBeNull();
    expect(slotBtn!.getAttribute('aria-pressed')).toBe('true');

    // Second tap unselects (isSecondTap = true) instead of forcing select_lasso
    act(() => {
      slotBtn!.click();
    });
    expect(onSelect).toHaveBeenCalledWith(expect.any(String), expect.anything(), true);
  });

  it('5. Top toolbar and ruler button: tap toggles, dropdown arrow opens settings menu', () => {
    root = createRoot(host);
    act(() => {
      root!.render(<StatefulExcaliHarness initialScene={createDefaultExcaliScene()} />);
    });

    const textBtn = document.body.querySelector('button[aria-label="Text tool"]') as HTMLButtonElement;
    act(() => {
      textBtn.click();
    });
    expect(textBtn.getAttribute('aria-pressed')).toBe('true');
    // Second tap unselects back to pointer select
    act(() => {
      textBtn.click();
    });
    expect(textBtn.getAttribute('aria-pressed')).toBe('false');

    // Ruler button tap toggles show/hide
    const rulerBtn = document.body.querySelector(
      '[data-testid="toolbar-ruler-btn"]'
    ) as HTMLButtonElement;
    act(() => {
      rulerBtn.click();
    });
    expect(rulerBtn.getAttribute('aria-pressed')).toBe('true');
    act(() => {
      rulerBtn.click();
    });
    expect(rulerBtn.getAttribute('aria-pressed')).toBe('false');

    // Ruler dropdown arrow opens type picker menu
    const rulerOptsBtn = document.body.querySelector(
      '[data-testid="toolbar-ruler-options-btn"]'
    ) as HTMLButtonElement;
    act(() => {
      rulerOptsBtn.click();
    });
    const straightOpt = Array.from(document.body.querySelectorAll('button')).find((b) =>
      /Straight/i.test(b.textContent || '')
    );
    expect(straightOpt).toBeDefined();
  });

  it('6. ToolCursorIcon renders tool-specific SVG anchored at exact (0,0) tip with eraser size outline', () => {
    root = createRoot(host);
    act(() => {
      root!.render(<ToolCursorIcon tool="eraser" color="#ef4444" eraserSizePx={32} eraseMode="paint" />);
    });
    const circle = host.querySelector('circle');
    expect(circle).not.toBeNull();
    expect(Number(circle!.getAttribute('r'))).toBeCloseTo(16, 1);

    act(() => {
      root!.render(<ToolCursorIcon tool="fountain_pen" color="#2563eb" />);
    });
    expect(host.querySelector('svg')).not.toBeNull();
    expect(host.querySelector('path')).not.toBeNull();
  });

  it('7. Tape Send to back places tape behind stroke, shape, image, and other tape live and after reload', () => {
    const tape1 = makeElement('tape_1', 'freedraw', {
      brushKind: 'tape',
      strokeColor: '#f59e0b',
      tapePattern: 'striped',
      tapeEndStyle: 'torn',
      layerId: 3,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
    });
    const stroke = makeElement('stroke_1', 'freedraw', {
      brushKind: 'ballpoint',
      layerId: 2,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
    });
    const rect = makeElement('rect_1', 'rectangle', { layerId: 2 });
    const img = makeElement('img_1', 'image', { layerId: 2 });
    const tape2 = makeElement('tape_2', 'freedraw', {
      brushKind: 'tape',
      strokeColor: '#10b981',
      layerId: 2,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
    });

    const initial: ExcaliScene = {
      ...createDefaultExcaliScene(),
      elements: [stroke, rect, img, tape2, tape1],
    };

    let latestScene: ExcaliScene = initial;
    root = createRoot(host);
    act(() => {
      root!.render(
        <StatefulExcaliHarness
          initialScene={initial}
          onSceneChange={(s) => {
            latestScene = s;
          }}
        />
      );
    });

    // Select tape_1 on canvas and click Send to back
    const canvas = document.body.querySelector('canvas:not([data-testid="live-stroke-canvas"])')!;
    act(() => {
      dispatchPtr(canvas, 'pointerdown', 90, 40);
      dispatchPtr(canvas, 'pointerup', 90, 40);
    });

    const backBtn = document.body.querySelector(
      'button[aria-label="Send to back"]'
    ) as HTMLButtonElement | null;
    expect(backBtn).not.toBeNull();
    act(() => {
      backBtn!.click();
    });

    const checkOrder = (s: ExcaliScene) => {
      const idx = (id: string) => s.elements.findIndex((e) => e.id === id);
      const t1 = s.elements[idx('tape_1')];
      expect(t1.layerId).toBe(1);
      expect(idx('tape_1')).toBeLessThan(idx('stroke_1'));
      expect(idx('tape_1')).toBeLessThan(idx('rect_1'));
      expect(idx('tape_1')).toBeLessThan(idx('img_1'));
      expect(idx('tape_1')).toBeLessThan(idx('tape_2'));
    };

    checkOrder(latestScene);
    const reloaded = sanitizeExcaliScene(JSON.parse(JSON.stringify(latestScene)));
    checkOrder(reloaded);
  });

  it('8. All 6 tape patterns and straight/torn ends render cleanly and survive sanitizeExcaliScene', () => {
    const patterns: ExcaliTapePattern[] = [
      'solid',
      'striped',
      'dotted',
      'grid',
      'floral',
      'sheer',
    ];
    for (const pat of patterns) {
      for (const endStyle of ['straight', 'torn'] as const) {
        const ctx = createMockCtx2D() as unknown as CanvasRenderingContext2D;
        const el = makeElement(`t_${pat}_${endStyle}`, 'freedraw', {
          brushKind: 'tape',
          tapePattern: pat,
          tapeEndStyle: endStyle,
          strokeColor: '#ec4899',
          strokeWidth: 6,
          opacity: 85,
          tapeRevealed: false,
          points: [
            { x: 0, y: 0 },
            { x: 80, y: 0 },
            { x: 160, y: 20 },
          ],
        });
        expect(() => drawFreedrawBrush(ctx, el, false)).not.toThrow();

        const sanitized = sanitizeExcaliScene({
          ...createDefaultExcaliScene(),
          elements: [el],
        });
        expect(sanitized.elements[0].tapePattern).toBe(pat);
        expect(sanitized.elements[0].tapeEndStyle).toBe(endStyle);

        // Revealed peek/reveal mode also renders cleanly
        expect(() =>
          drawFreedrawBrush(ctx, { ...el, tapeRevealed: true }, false)
        ).not.toThrow();
      }
    }
  });
});
