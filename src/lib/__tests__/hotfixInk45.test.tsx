// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExcalidrawCanvas } from '../../components/blocks/excaliself/ExcalidrawCanvas';
import * as inkEngine from '../../components/blocks/excaliself/inkEngine';
import { scanlineFloodFill } from '../../components/blocks/excaliself/freeSelectMath';
import {
  createDefaultExcaliScene,
  type ExcaliElement,
  type ExcaliScene,
} from '../../components/blocks/excaliself/types';
import { NoteEditor } from '../../components/NoteEditor';
import { computeNoteSizeBreakdown, formatNoteBytes } from '../noteSize';
import type { AttachmentMeta, NoteItem, NotebookItem } from '../../types/jivanlekh';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOTEBOOK: NotebookItem = {
  id: 'nb_ink45',
  name: 'INK 4.5',
  description: 'Test notebook',
  iconId: 'book',
  iconColor: '#4f46e5',
  createdAt: '2026-12-29T00:00:00.000Z',
  updatedAt: '2026-12-29T00:00:00.000Z',
};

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

function makeHeavyStrokeScene(count = 1200): ExcaliScene {
  const base = createDefaultExcaliScene('excaliself');
  const els: ExcaliElement[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % 40;
    const row = Math.floor(i / 40);
    const x = 40 + col * 22;
    const y = 40 + row * 18;
    const pts = [];
    for (let k = 0; k < 10; k++) {
      pts.push({ x: k * 2.5, y: Math.sin(k * 0.6) * 6, p: 0.55 });
    }
    els.push({
      id: `st_${i}`,
      type: 'freedraw',
      x,
      y,
      width: 24,
      height: 12,
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      seed: i + 1,
      points: pts,
      brushKind: 'fountain_pen',
      layerId: 2,
    });
  }
  return { ...base, elements: els };
}

function makeMockCanvasEnv(
  width: number,
  height: number,
  dpr: number
): {
  stats: {
    getRectCalls: number;
    clearCalls: Array<{ testId: string | null; w: number; h: number }>;
    drawImageCalls: number;
  };
  restore: () => void;
} {
  const origDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
  const origClientW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  const origClientH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  const origGetCtx = HTMLCanvasElement.prototype.getContext;
  const origGetRect = Element.prototype.getBoundingClientRect;
  const origRaf = window.requestAnimationFrame;
  const origCancelRaf = window.cancelAnimationFrame;

  const stats = {
    getRectCalls: 0,
    clearCalls: [] as Array<{ testId: string | null; w: number; h: number }>,
    drawImageCalls: 0,
  };

  Object.defineProperty(window, 'devicePixelRatio', {
    configurable: true,
    value: dpr,
  });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => width,
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => height,
  });

  window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    return window.setTimeout(() => cb(performance.now()), 0) as unknown as number;
  }) as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = ((id: number) => {
    window.clearTimeout(id);
  }) as typeof window.cancelAnimationFrame;

  Element.prototype.getBoundingClientRect = function () {
    stats.getRectCalls += 1;
    return {
      left: 0,
      top: 0,
      right: width,
      bottom: height,
      width,
      height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;
  };

  const fakeGrad = { addColorStop: () => {} };
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string) {
    if (kind !== '2d') return null;
    const cvs = this;
    return {
      canvas: cvs,
      clearRect: (_x: number, _y: number, w: number, h: number) => {
        stats.clearCalls.push({ testId: cvs.getAttribute('data-testid'), w, h });
      },
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      bezierCurveTo: () => {},
      arc: () => {},
      ellipse: () => {},
      rect: () => {},
      roundRect: () => {},
      fill: () => {},
      stroke: () => {},
      clip: () => {},
      save: () => {},
      restore: () => {},
      translate: () => {},
      scale: () => {},
      rotate: () => {},
      setTransform: () => {},
      resetTransform: () => {},
      setLineDash: () => {},
      drawImage: () => {
        stats.drawImageCalls += 1;
      },
      createLinearGradient: () => fakeGrad,
      createRadialGradient: () => fakeGrad,
      createPattern: () => null,
      fillText: () => {},
      strokeText: () => {},
      measureText: (t: string) => ({ width: t.length * 7 }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        width: w,
        height: h,
        data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
      }),
      putImageData: () => {},
      toDataURL: () => 'data:image/png;base64,AA==',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      shadowBlur: 0,
      shadowColor: 'transparent',
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      font: '14px sans-serif',
      textAlign: 'left',
      textBaseline: 'top',
    } as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement['getContext'];

  return {
    stats,
    restore: () => {
      if (origDpr) {
        Object.defineProperty(window, 'devicePixelRatio', origDpr);
      }
      if (origClientW) {
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', origClientW);
      }
      if (origClientH) {
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', origClientH);
      }
      HTMLCanvasElement.prototype.getContext = origGetCtx;
      Element.prototype.getBoundingClientRect = origGetRect;
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancelRaf;
    },
  };
}

describe('HOTFIX INK-4.5 Verification', () => {
  let host: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    localStorage.clear();
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    host.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('1. Slow Drawing on PC Only (1080p & 4K vs Phone)', () => {
    it('bounds desktop backing DPR cleanly while preserving compact phone DPR and caches stroke outlines', () => {
      // Compact phone remains full 2.0x DPR (no phone change / degradation)
      expect(inkEngine.computeEffectiveCanvasDpr(390, 844, 2, false)).toBe(2);
      expect(inkEngine.computeEffectiveCanvasDpr(412, 915, 2.5, false)).toBe(2);

      // 1920x1080 DPR 2 drops backing area from 8.29 MPx down to <= 4.20 MPx
      const dpr1080 = inkEngine.computeEffectiveCanvasDpr(1920, 1080, 2, false);
      expect(dpr1080).toBeLessThan(1.5);
      expect(dpr1080).toBeGreaterThanOrEqual(1);
      expect(1920 * dpr1080 * (1080 * dpr1080)).toBeLessThanOrEqual(4_250_000);

      // 4K 3840x2160 DPR 2 drops backing area from 33.18 MPx down to 8.29 MPx (1.0x)
      const dpr4k = inkEngine.computeEffectiveCanvasDpr(3840, 2160, 2, false);
      expect(dpr4k).toBe(1);

      // WeakMap outline cache returns exact cached reference on repeated draws
      const pts = Array.from({ length: 24 }, (_, idx) => ({
        x: idx * 4,
        y: Math.sin(idx * 0.4) * 8,
        p: 0.6,
      }));
      const firstOutline = inkEngine.buildInkStrokeOutline(pts, 2, 'fountain_pen');
      const secondOutline = inkEngine.buildInkStrokeOutline(pts, 2, 'fountain_pen');
      expect(secondOutline).toBe(firstOutline);
    });

    it('eliminates per-move getBoundingClientRect, full-screen clears & full 1,200-stroke rebuilds at 1080p and 4K while keeping phone crisp', () => {
      const configs = [
        { name: 'phone_390x844', width: 390, height: 844, dpr: 2, isDesktop: false },
        { name: 'pc_1920x1080', width: 1920, height: 1080, dpr: 2, isDesktop: true },
        { name: 'pc_3840x2160_4k', width: 3840, height: 2160, dpr: 2, isDesktop: true },
      ] as const;

      for (const cfg of configs) {
        const env = makeMockCanvasEnv(cfg.width, cfg.height, cfg.dpr);
        try {
          let latestScene = makeHeavyStrokeScene(1200);
          root = createRoot(host);
          const rerender = () => {
            root!.render(
              <ExcalidrawCanvas
                scene={latestScene}
                defaultFullscreen
                onChangeScene={(next) => {
                  latestScene = next;
                  rerender();
                }}
              />
            );
          };
          act(() => {
            rerender();
          });

          const mainCanvas = document.body.querySelector(
            '[data-excalidraw="true"] canvas'
          ) as HTMLCanvasElement;
          expect(mainCanvas).not.toBeNull();
          if (cfg.isDesktop) {
            expect(mainCanvas.width).toBeLessThan(cfg.width * cfg.dpr);
          } else {
            expect(mainCanvas.width).toBe(cfg.width * cfg.dpr);
          }

          // Select Fountain Pen before drawing
          const fountainBtn = document.body.querySelector(
            'button[aria-label="Fountain Pen (1)"]'
          ) as HTMLButtonElement | null;
          expect(fountainBtn).not.toBeNull();
          act(() => {
            fountainBtn!.click();
          });

          env.stats.getRectCalls = 0;
          env.stats.clearCalls = [];
          const outlineSpy = vi.spyOn(inkEngine, 'buildInkStrokeOutline');

          // 60 high-frequency pointer hover moves -> zero getBoundingClientRect calls
          act(() => {
            for (let i = 0; i < 60; i++) {
              dispatchPtr(mainCanvas, 'pointermove', 200 + i * 3, 200 + (i % 10) * 3, {
                pointerType: cfg.isDesktop ? 'mouse' : 'touch',
              });
            }
          });
          expect(env.stats.getRectCalls).toBe(0);

          // Draw stroke #1201
          act(() => {
            dispatchPtr(mainCanvas, 'pointerdown', 300, 300, {
              pointerType: cfg.isDesktop ? 'mouse' : 'pen',
              pressure: 0.6,
            });
          });
          // At most 2 layout rect reads on pointerDown, then strictly 0 during active moves
          expect(env.stats.getRectCalls).toBeLessThanOrEqual(2);

          env.stats.getRectCalls = 0;
          env.stats.clearCalls = [];
          act(() => {
            for (let i = 1; i <= 25; i++) {
              dispatchPtr(mainCanvas, 'pointermove', 300 + i * 6, 300 + Math.sin(i * 0.4) * 14, {
                pointerType: cfg.isDesktop ? 'mouse' : 'pen',
                pressure: 0.6,
              });
            }
          });
          expect(env.stats.getRectCalls).toBe(0);
          // Live stroke overlay uses dirty-rect clearing instead of full-canvas clearRect
          const liveClearCalls = env.stats.clearCalls.filter(
            (c) => c.testId === 'live-stroke-canvas'
          );
          if (liveClearCalls.length > 0) {
            const fullPixels = mainCanvas.width * mainCanvas.height;
            const maxCleared = Math.max(...liveClearCalls.map((c) => c.w * c.h));
            expect(maxCleared).toBeLessThan(fullPixels);
          }

          act(() => {
            dispatchPtr(mainCanvas, 'pointerup', 460, 310, {
              pointerType: cfg.isDesktop ? 'mouse' : 'pen',
            });
          });
          expect(latestScene.elements.length).toBe(1201);

          // Incremental tail append when committing stroke #1202 should compute only the new stroke outline
          outlineSpy.mockClear();
          act(() => {
            dispatchPtr(mainCanvas, 'pointerdown', 500, 340, {
              pointerType: cfg.isDesktop ? 'mouse' : 'pen',
              pressure: 0.6,
            });
            dispatchPtr(mainCanvas, 'pointermove', 525, 350, {
              pointerType: cfg.isDesktop ? 'mouse' : 'pen',
              pressure: 0.6,
            });
            dispatchPtr(mainCanvas, 'pointerup', 550, 360, {
              pointerType: cfg.isDesktop ? 'mouse' : 'pen',
            });
          });
          expect(latestScene.elements.length).toBe(1202);
          // Only new element rendered incrementally instead of all 1,202 strokes
          expect(outlineSpy.mock.calls.length).toBeLessThan(100);
          outlineSpy.mockRestore();
        } finally {
          act(() => {
            root?.unmount();
          });
          root = null;
          env.restore();
        }
      }
    });
  });

  describe('2. Note Size & Post-Compression Delta', () => {
    it('computes accurate total size and text / images / drawings breakdown with attachments', () => {
      const drawingJson = JSON.stringify({ excaliScene: { elements: [{ id: '1', x: 0, y: 0 }] } });
      const inlineImg = 'data:image/png;base64,' + 'A'.repeat(2048);
      const content = [
        'Hello world from Jeevan Note',
        '```',
        'const x = 1;',
        '```',
        `:::canvas\n${drawingJson}\n:::`,
        `![photo](${inlineImg})`,
      ].join('\n');

      const attachments: AttachmentMeta[] = [
        {
          id: 'att_1',
          noteId: 'n1',
          filename: 'scan.webp',
          mimeType: 'image/webp',
          size: 4096,
          createdAt: '2026-12-29T00:00:00.000Z',
          updatedAt: '2026-12-29T00:00:00.000Z',
        },
        {
          id: 'att_del',
          noteId: 'n1',
          filename: 'old.png',
          mimeType: 'image/png',
          size: 99999,
          createdAt: '2026-12-29T00:00:00.000Z',
          updatedAt: '2026-12-29T00:01:00.000Z',
          deletedAt: '2026-12-29T00:01:00.000Z',
        },
      ];

      const bd = computeNoteSizeBreakdown({ title: 'Test Title', content, attachments });
      expect(bd.textBytes).toBeGreaterThan(20);
      expect(bd.drawingBytes).toBeGreaterThan(drawingJson.length);
      expect(bd.imageBytes).toBe(inlineImg.length + 4096);
      expect(bd.totalBytes).toBe(bd.textBytes + bd.imageBytes + bd.drawingBytes);
      expect(formatNoteBytes(56 * 1024)).toBe('56 KB');
      expect(formatNoteBytes(512)).toBe('512 B');
    });

    it('renders note total size and breakdown inside three-dot info, updates after compress, and toasts before -> after, saved X', async () => {
      const drawingPayload = JSON.stringify({
        version: 1,
        mode: 'excaliself',
        excaliScene: {
          version: 1,
          elements: [
            {
              id: 's1',
              type: 'freedraw',
              x: 0,
              y: 0,
              width: 100,
              height: 40,
              points: Array.from({ length: 120 }, (_, i) => ({ x: i, y: Math.sin(i) * 4 })),
            },
          ],
        },
      });

      let noteState: NoteItem = {
        id: 'note_size_1',
        title: 'Field Notes',
        content: `Some text words here.\n\n:::canvas\n${drawingPayload}\n:::`,
        notebookId: NOTEBOOK.id,
        tags: [],
        pinned: false,
        createdAt: '2026-12-29T00:00:00.000Z',
        updatedAt: '2026-12-29T00:00:00.000Z',
      };

      const noteAttachments: AttachmentMeta[] = [
        {
          id: 'att_img_1',
          noteId: 'note_size_1',
          filename: 'photo.png',
          mimeType: 'image/png',
          size: 40 * 1024,
          createdAt: '2026-12-29T00:00:00.000Z',
          updatedAt: '2026-12-29T00:00:00.000Z',
        },
      ];

      const renderEditor = () => {
        root!.render(
          <NoteEditor
            note={noteState}
            allNotes={[noteState]}
            notebooks={[NOTEBOOK]}
            tags={[]}
            attachments={noteAttachments}
            focusMode={false}
            readOnlyByDefault={false}
            onToggleFocusMode={() => {}}
            onBackMobile={() => {}}
            onUpdateNote={(_id, patch) => {
              noteState = { ...noteState, ...patch };
            }}
            onUpdateSettings={() => {}}
            onSoftDeleteNote={() => {}}
            onAddAttachmentMeta={() => {}}
            onRemoveAttachmentMeta={() => {}}
            onScanNoteCompression={async () => ({
              beforeBytes: 56 * 1024,
              estimatedAfterBytes: 18 * 1024,
              imageCount: 1,
              inlineImageCount: 0,
              removableStrokePoints: 80,
            })}
            onCompressNote={async () => {
              noteAttachments[0] = { ...noteAttachments[0], size: 12 * 1024 };
              noteState = {
                ...noteState,
                content: 'Some text words here.',
              };
              act(() => {
                renderEditor();
              });
              return {
                beforeBytes: 56 * 1024,
                afterBytes: 12 * 1024,
                optimizedImages: 1,
                offloadedInlineImages: 0,
                simplifiedPoints: 80,
                skippedItems: 0,
              };
            }}
          />
        );
      };

      root = createRoot(host);
      act(() => {
        renderEditor();
      });

      const moreBtn = host.querySelector('button[aria-label="More note options"]') as HTMLButtonElement;
      expect(moreBtn).not.toBeNull();
      act(() => {
        moreBtn.click();
      });

      const totalEl = document.body.querySelector('[data-testid="note-info-total-size"]');
      const breakdownEl = document.body.querySelector('[data-testid="note-info-size-breakdown"]');
      expect(totalEl).not.toBeNull();
      expect(breakdownEl).not.toBeNull();
      const beforeText = totalEl!.textContent || '';
      expect(beforeText).toContain('KB');
      expect(breakdownEl!.textContent).toMatch(/text .* \/ images .* \/ drawings /);

      // Run note compression from three-dot menu
      const compressTrigger = document.body.querySelector(
        '[data-testid="menu-compress-note-btn"]'
      ) as HTMLButtonElement;
      expect(compressTrigger).not.toBeNull();
      await act(async () => {
        compressTrigger.click();
        await Promise.resolve();
      });

      const confirmBtn = document.body.querySelector(
        '[data-testid="note-compress-confirm-btn"]'
      ) as HTMLButtonElement;
      expect(confirmBtn).not.toBeNull();
      await act(async () => {
        confirmBtn.click();
        await Promise.resolve();
      });

      // Toast shows exact "before → after, saved X"
      expect(document.body.textContent).toContain('56 KB → 12 KB, saved 44 KB');

      // Reopen three-dot menu to verify live updated size
      act(() => {
        moreBtn.click();
      });
      const updatedTotalEl = document.body.querySelector('[data-testid="note-info-total-size"]');
      expect(updatedTotalEl?.textContent).not.toBe(beforeText);
    });
  });

  describe('3. Fill Bucket in Pen Box & Top Toolbar (Closed Shape + Closed Loop without Leaking + Undo)', () => {
    it('shows Fill Bucket in FloatingPenBox and top toolbar, supports tap toggle, colour popover, shape fill + Undo', () => {
      const env = makeMockCanvasEnv(800, 600, 1);
      try {
        let scene = createDefaultExcaliScene('excaliself');
        scene = {
          ...scene,
          elements: [
            {
              id: 'rect_1',
              type: 'rectangle',
              x: 120,
              y: 120,
              width: 140,
              height: 100,
              strokeColor: '#1e1e1e',
              backgroundColor: 'transparent',
              fillStyle: 'hachure',
              strokeWidth: 2,
              strokeStyle: 'solid',
              roughness: 0,
              opacity: 100,
              seed: 1,
              layerId: 2,
            },
          ],
        };

        root = createRoot(host);
        const rerender = () => {
          root!.render(
            <ExcalidrawCanvas
              scene={scene}
              defaultFullscreen
              onChangeScene={(next) => {
                scene = next;
                rerender();
              }}
            />
          );
        };
        act(() => {
          rerender();
        });

        // Both Pen Box AND Top Toolbar show bucket button
        const penBoxBucket = document.body.querySelector(
          '[data-testid="pen-box-tool-bucket"]'
        ) as HTMLButtonElement;
        const toolbarBucket = document.body.querySelector(
          '[data-testid="toolbar-bucket-btn"]'
        ) as HTMLButtonElement;
        const toolbarBucketOpts = document.body.querySelector(
          '[data-testid="toolbar-bucket-options-btn"]'
        ) as HTMLButtonElement;
        expect(penBoxBucket).not.toBeNull();
        expect(toolbarBucket).not.toBeNull();
        expect(toolbarBucketOpts).not.toBeNull();

        // Tap selects bucket, second tap unselects back to select
        act(() => {
          toolbarBucket.click();
        });
        expect(toolbarBucket.getAttribute('aria-pressed')).toBe('true');
        act(() => {
          toolbarBucket.click();
        });
        expect(toolbarBucket.getAttribute('aria-pressed')).toBe('false');

        // Arrow / options button selects bucket and opens colour popover
        act(() => {
          toolbarBucketOpts.click();
        });
        expect(toolbarBucket.getAttribute('aria-pressed')).toBe('true');
        expect(document.body.textContent).toContain('Fill Bucket');

        // Choose a vivid fill colour from popover or pen box swatches
        const swatchBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
          (b.getAttribute('aria-label') || '').includes('Color #ef4444')
        ) as HTMLButtonElement | undefined;
        if (swatchBtn) {
          act(() => {
            swatchBtn.click();
          });
        }

        // Tap inside the closed rectangle fills it with chosen colour
        const mainCanvas = document.body.querySelector(
          '[data-excalidraw="true"] canvas'
        ) as HTMLCanvasElement;
        act(() => {
          dispatchPtr(mainCanvas, 'pointerdown', 180, 160);
          dispatchPtr(mainCanvas, 'pointerup', 180, 160);
        });

        expect(scene.elements[0].backgroundColor).not.toBe('transparent');
        expect(scene.elements[0].fillStyle).toBe('solid');

        // Undo restores original transparent fill
        const undoBtn = document.body.querySelector('button[aria-label="Undo"]') as HTMLButtonElement;
        expect(undoBtn).not.toBeNull();
        act(() => {
          undoBtn.click();
        });
        expect(scene.elements[0].backgroundColor).toBe('transparent');
      } finally {
        env.restore();
      }
    });

    it('scanlineFloodFill stops at anti-aliased stroke edges on hand-drawn contours without leaking, and UI fills closed loop safely with undo', () => {
      // 1. Direct anti-aliased contour test: a 32x32 diamond whose diagonal edges have soft alpha 48..255
      const W = 32;
      const H = 32;
      const data = new Uint8ClampedArray(W * H * 4);
      const cx = 16;
      const cy = 16;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const d = Math.abs(x - cx) + Math.abs(y - cy);
          if (d >= 7 && d <= 9) {
            const i = (y * W + x) * 4;
            data[i] = 30;
            data[i + 1] = 30;
            data[i + 2] = 30;
            data[i + 3] = d === 8 ? 255 : 48;
          }
        }
      }
      const res = scanlineFloodFill(data, W, H, cx, cy, [239, 68, 68, 255], 40);
      expect(res.filled).toBeGreaterThan(20);
      // Must stay strictly inside the diamond perimeter (never leak to corners (0,0) or (31,31))
      expect(res.minX).toBeGreaterThanOrEqual(8);
      expect(res.maxX).toBeLessThanOrEqual(24);
      expect(res.minY).toBeGreaterThanOrEqual(8);
      expect(res.maxY).toBeLessThanOrEqual(24);
      expect(data[3]).toBe(0);

      // 2. Closed hand-drawn loop tap via actual UI canvas with Undo
      const env = makeMockCanvasEnv(600, 500, 1);
      try {
        let scene = createDefaultExcaliScene('excaliself');
        const pts = [];
        for (let a = 0; a <= 16; a++) {
          const th = (a / 16) * Math.PI * 2;
          pts.push({ x: 80 + Math.cos(th) * 70, y: 80 + Math.sin(th) * 70 });
        }
        scene = {
          ...scene,
          elements: [
            {
              id: 'loop_1',
              type: 'freedraw',
              x: 100,
              y: 100,
              width: 160,
              height: 160,
              strokeColor: '#1e1e1e',
              backgroundColor: 'transparent',
              fillStyle: 'solid',
              strokeWidth: 4,
              strokeStyle: 'solid',
              roughness: 0,
              opacity: 100,
              seed: 7,
              points: pts,
              brushKind: 'pen',
              layerId: 2,
            },
          ],
        };

        root = createRoot(host);
        const rerender = () => {
          root!.render(
            <ExcalidrawCanvas
              scene={scene}
              defaultFullscreen
              onChangeScene={(next) => {
                scene = next;
                rerender();
              }}
            />
          );
        };
        act(() => {
          rerender();
        });

        const toolbarBucket = document.body.querySelector(
          '[data-testid="toolbar-bucket-btn"]'
        ) as HTMLButtonElement;
        act(() => {
          toolbarBucket.click();
        });

        const mainCanvas = document.body.querySelector(
          '[data-excalidraw="true"] canvas'
        ) as HTMLCanvasElement;
        act(() => {
          dispatchPtr(mainCanvas, 'pointerdown', 180, 180);
          dispatchPtr(mainCanvas, 'pointerup', 180, 180);
        });

        // Must NOT leak onto whole board background; creates bounded fill behind the loop stroke
        expect(scene.viewBackgroundColor).toBe('auto');
        expect(scene.elements.length).toBe(2);

        const undoBtn = document.body.querySelector('button[aria-label="Undo"]') as HTMLButtonElement;
        act(() => {
          undoBtn.click();
        });
        expect(scene.elements.length).toBe(1);
      } finally {
        env.restore();
      }
    });
  });
});
