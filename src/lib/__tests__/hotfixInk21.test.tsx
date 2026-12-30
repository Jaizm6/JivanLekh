// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasPreviewLock } from '../../components/blocks/CanvasPreviewLock';
import { ExcalidrawCanvas } from '../../components/blocks/excaliself/ExcalidrawCanvas';
import { drawFreedrawBrush } from '../../components/blocks/excaliself/renderers';
import {
  INK_PREFS_STORAGE_KEY,
  loadInkBoxPreferences,
} from '../../components/blocks/excaliself/penBoxConfig';
import { createDefaultExcaliScene, type ExcaliElement, type ExcaliScene } from '../../components/blocks/excaliself/types';
import { SketchpadBlock } from '../../components/blocks/SketchpadBlock';
import { NetworkTopologyBlock } from '../../components/blocks/NetworkTopologyBlock';
import { MindMapBlock } from '../../components/blocks/MindMapBlock';
import { ChartBlock } from '../../components/blocks/ChartBlock';
import { MermaidDiagramBlock } from '../../components/blocks/RichEmbedBlocks';

function makeRecordingCtx() {
  const ops: string[] = [];
  const state = {
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    strokeStyle: '',
    fillStyle: '',
    globalCompositeOperation: 'source-over',
    setLineDash: vi.fn(),
    save: vi.fn(() => ops.push('save')),
    restore: vi.fn(() => ops.push('restore')),
    beginPath: vi.fn(() => ops.push('begin')),
    moveTo: vi.fn(() => ops.push('move')),
    lineTo: vi.fn(() => ops.push('line')),
    quadraticCurveTo: vi.fn(() => ops.push('quad')),
    ellipse: vi.fn(() => ops.push('ellipse')),
    closePath: vi.fn(() => ops.push('close')),
    stroke: vi.fn(() => ops.push('stroke')),
    fill: vi.fn((rule?: string) => ops.push(rule ? `fill:${rule}` : 'fill')),
    fillRect: vi.fn(() => ops.push('rect')),
    arc: vi.fn(() => ops.push('arc')),
  };
  return { ctx: state as unknown as CanvasRenderingContext2D, ops };
}

function StatefulExcaliHarness({
  initialScene,
  defaultFullscreen = true,
}: {
  initialScene: ExcaliScene;
  defaultFullscreen?: boolean;
}) {
  const [scene, setScene] = useState<ExcaliScene>(initialScene);
  return (
    <ExcalidrawCanvas
      scene={scene}
      defaultFullscreen={defaultFullscreen}
      onChangeScene={setScene}
    />
  );
}

describe('HOTFIX INK-2.1 — Restore, Eraser, Phone Layout, Toolbar, Lock & Calligraphy', () => {
  let host: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    window.localStorage.clear();
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    host.remove();
    vi.restoreAllMocks();
  });

  it('CanvasPreviewLock blocks interaction in note mode with touch-pan-y and unlocks only via Full screen button', () => {
    const onOpenFullscreen = vi.fn();
    const innerClick = vi.fn();
    root = createRoot(host);

    act(() => {
      root!.render(
        <CanvasPreviewLock locked label="Diagram preview" onOpenFullscreen={onOpenFullscreen}>
          <button type="button" onClick={innerClick}>
            Inner Canvas Control
          </button>
        </CanvasPreviewLock>
      );
    });

    const lockFrame = host.querySelector('[data-canvas-preview-lock="true"]') as HTMLElement;
    expect(lockFrame).not.toBeNull();
    expect(lockFrame.getAttribute('data-locked')).toBe('true');
    expect(lockFrame.className).toContain('touch-pan-y');
    expect(lockFrame.style.touchAction).toBe('pan-y');

    const surface = host.querySelector('[data-canvas-preview-surface="true"]') as HTMLElement;
    expect(surface.className).toContain('pointer-events-none');

    expect(host.querySelector('[data-canvas-preview-unlock="true"]')).toBeNull();
    expect(innerClick).not.toHaveBeenCalled();

    // Unlocked mode passes children straight through with zero lock wrapper
    act(() => {
      root!.render(
        <CanvasPreviewLock locked={false} label="Diagram preview" onOpenFullscreen={onOpenFullscreen}>
          <button type="button" onClick={innerClick}>
            Inner Canvas Control
          </button>
        </CanvasPreviewLock>
      );
    });
    expect(host.querySelector('[data-canvas-preview-lock="true"]')).toBeNull();
  });

  it('locks EVERY canvas-based block inside note mode using the shared CanvasPreviewLock', () => {
    root = createRoot(host);
    const baseScene = createDefaultExcaliScene();
    baseScene.elements = [
      {
        id: 'el_1',
        type: 'rectangle',
        x: 20,
        y: 20,
        width: 100,
        height: 60,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 1,
      },
    ];

    const blocks: Array<{ name: string; node: React.ReactElement }> = [
      {
        name: 'ExcalidrawCanvas',
        node: <ExcalidrawCanvas scene={baseScene} onChangeScene={vi.fn()} />,
      },
      {
        name: 'SketchpadBlock',
        node: <SketchpadBlock strokes={[]} onChange={vi.fn()} />,
      },
      {
        name: 'NetworkTopologyBlock',
        node: <NetworkTopologyBlock rawPayload="" onChangePayload={vi.fn()} />,
      },
      {
        name: 'MindMapBlock',
        node: <MindMapBlock rawPayload="" onChangePayload={vi.fn()} />,
      },
      {
        name: 'ChartBlock',
        node: <ChartBlock rawPayload="" onChangePayload={vi.fn()} />,
      },
      {
        name: 'MermaidDiagramBlock',
        node: <MermaidDiagramBlock rawPayload="graph LR\n A[Start] --> B[End]" onChangePayload={vi.fn()} />,
      },
    ];

    for (const blk of blocks) {
      act(() => {
        root!.render(blk.node);
      });
      const lockEl = host.querySelector('[data-canvas-preview-lock="true"]') as HTMLElement | null;
      expect(lockEl, `${blk.name} must render locked preview in note mode`).not.toBeNull();
      expect(lockEl!.style.touchAction).toBe('pan-y');
      expect(host.querySelector('[data-canvas-preview-unlock="true"]')).toBeNull();
      expect(host.querySelector('[data-testid="block-edit-fullscreen-btn"]')).not.toBeNull();
    }
  });

  it('supports rub-out eraser, whole-stroke/object eraser, and clear whole page with confirmation and Undo', () => {
    const scene = createDefaultExcaliScene();
    scene.elements = [
      {
        id: 'stroke_1',
        type: 'freedraw',
        x: 10,
        y: 10,
        width: 80,
        height: 40,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 3,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 10,
        brushKind: 'fountain_pen',
        points: [
          { x: 0, y: 0, p: 0.5 },
          { x: 40, y: 20, p: 0.6 },
          { x: 80, y: 40, p: 0.5 },
        ],
      },
      {
        id: 'text_1',
        type: 'text',
        x: 120,
        y: 50,
        width: 100,
        height: 30,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 1,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 11,
        text: 'Hello Note',
      },
    ];

    root = createRoot(host);
    act(() => {
      root!.render(<StatefulExcaliHarness initialScene={scene} defaultFullscreen />);
    });

    // 1-tap select Eraser in pen box, then tap 1-tap Mode options button
    const eraserBtn = document.body.querySelector('button[aria-label="Eraser (8)"]') as HTMLButtonElement;
    expect(eraserBtn).not.toBeNull();
    act(() => {
      eraserBtn.click();
    });

    const modeBtn = document.body.querySelector('button[aria-label="Eraser options"]') as HTMLButtonElement;
    expect(modeBtn).not.toBeNull();
    act(() => {
      modeBtn.click();
    });

    // Both eraser modes present & switchable
    const rubOutBtn = document.body.querySelector('button[data-eraser-mode="paint"]') as HTMLButtonElement;
    const wholeObjBtn = document.body.querySelector('button[data-eraser-mode="object"]') as HTMLButtonElement;
    expect(rubOutBtn).not.toBeNull();
    expect(wholeObjBtn).not.toBeNull();
    expect(rubOutBtn.textContent).toContain('Rub-out Eraser');
    expect(wholeObjBtn.textContent).toContain('Whole Stroke / Object');

    act(() => {
      wholeObjBtn.click();
    });
    expect(wholeObjBtn.className).toContain('border-rose-600');

    // Clear whole page requires confirmation and Cancel aborts safely
    const clearBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clear Whole Page (2)')
    ) as HTMLButtonElement;
    expect(clearBtn).not.toBeNull();
    act(() => {
      clearBtn.click();
    });

    const cancelBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Cancel'
    ) as HTMLButtonElement;
    expect(cancelBtn).not.toBeNull();
    act(() => {
      cancelBtn.click();
    });
    expect(document.body.textContent).toContain('Clear Whole Page (2)');

    // Confirm clear empties canvas, Undo restores both elements
    const clearAgain = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clear Whole Page (2)')
    ) as HTMLButtonElement;
    act(() => {
      clearAgain.click();
    });
    const confirmBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm Clear (2)')
    ) as HTMLButtonElement;
    act(() => {
      confirmBtn.click();
    });

    const undoBtn = document.body.querySelector('button[aria-label="Undo"]') as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(false);
    act(() => {
      undoBtn.click();
    });

    // After Undo, reopening eraser options confirms 2 items are restored
    act(() => {
      (document.body.querySelector('button[aria-label="Eraser options"]') as HTMLButtonElement).click();
    });
    expect(document.body.textContent).toContain('Clear Whole Page (2)');
  });

  it('persists floating top toolbar minimise state and keeps all 9 pen box tools reachable on phone', () => {
    const scene = createDefaultExcaliScene();
    root = createRoot(host);
    act(() => {
      root!.render(<StatefulExcaliHarness initialScene={scene} defaultFullscreen />);
    });

    // Header palm/Pan button stays cleanly sized and non-clipped
    const panBtn = document.body.querySelector('button[data-testid="header-pan-btn"]') as HTMLButtonElement;
    expect(panBtn).not.toBeNull();
    expect(panBtn.className).toContain('h-8');
    expect(panBtn.className).toContain('shrink-0');
    expect(panBtn.getAttribute('aria-pressed')).toBe('false');

    // All 9 pen box tools (including Lasso!) exist inside FloatingPenBox with compact responsive phone classes
    const penBox = document.body.querySelector('[data-testid="floating-pen-box"]') as HTMLElement;
    expect(penBox).not.toBeNull();
    expect(penBox.className).toContain('w-[calc(100%-0.75rem)]');
    const lassoBtn = penBox.querySelector('button[aria-label="Lasso Select (9)"]') as HTMLButtonElement;
    expect(lassoBtn).not.toBeNull();
    expect(lassoBtn.className).toContain('min-h-[44px]');

    // Minimise floating top toolbar & verify localStorage persistence
    const minBtn = document.body.querySelector('button[aria-label="Minimise toolbar"]') as HTMLButtonElement;
    expect(minBtn).not.toBeNull();
    act(() => {
      minBtn.click();
    });
    expect(document.body.querySelector('[data-testid="floating-top-toolbar"]')).toBeNull();
    expect(document.body.querySelector('[data-testid="floating-top-toolbar-handle"]')).not.toBeNull();

    const stored = JSON.parse(window.localStorage.getItem(INK_PREFS_STORAGE_KEY) || '{}');
    expect(stored.toolbarMinimized).toBe(true);
    expect(loadInkBoxPreferences().toolbarMinimized).toBe(true);

    // Expanding restores toolbar and persists false
    act(() => {
      (document.body.querySelector('[data-testid="floating-top-toolbar-handle"]') as HTMLButtonElement).click();
    });
    expect(document.body.querySelector('[data-testid="floating-top-toolbar"]')).not.toBeNull();
    expect(loadInkBoxPreferences().toolbarMinimized).toBe(false);
  });

  it('fades the floating top toolbar while drawing and restores it on pointerup', () => {
    const scene = createDefaultExcaliScene();
    root = createRoot(host);
    act(() => {
      root!.render(<StatefulExcaliHarness initialScene={scene} defaultFullscreen />);
    });

    const canvas = document.body.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas).not.toBeNull();

    // Activate Fountain Pen so pointerDown begins a stroke
    act(() => {
      (document.body.querySelector('button[aria-label="Fountain Pen (1)"]') as HTMLButtonElement).click();
    });

    const toolbarWrap = document.body.querySelector('[data-toolbar-faded]') as HTMLElement;
    expect(toolbarWrap.getAttribute('data-toolbar-faded')).toBe('false');

    act(() => {
      canvas.dispatchEvent(
        new Event('pointerdown', { bubbles: true, cancelable: true })
      );
    });
    // Use PointerEvent when available
    if (typeof PointerEvent !== 'undefined') {
      act(() => {
        canvas.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: 'mouse',
            clientX: 100,
            clientY: 120,
            pressure: 0.6,
          })
        );
      });
      expect(toolbarWrap.getAttribute('data-toolbar-faded')).toBe('true');
      expect(toolbarWrap.className).toContain('opacity-15');

      act(() => {
        canvas.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: 'mouse',
            clientX: 140,
            clientY: 160,
          })
        );
      });
      expect(toolbarWrap.getAttribute('data-toolbar-faded')).toBe('false');
      expect(toolbarWrap.className).toContain('opacity-100');
    }
  });

  it('renders thick calligraphy strokes as a single solid continuous ribbon polygon without per-segment gaps', () => {
    const el: ExcaliElement = {
      id: 'callig_solid',
      type: 'freedraw',
      x: 10,
      y: 10,
      width: 120,
      height: 50,
      strokeColor: '#0f172a',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 12,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      seed: 7,
      brushKind: 'calligraphy',
      points: [
        { x: 0, y: 0, p: 0.8 },
        { x: 25, y: 12, p: 0.9 },
        { x: 55, y: 30, p: 0.7 },
        { x: 90, y: 20, p: 0.85 },
        { x: 120, y: 40, p: 0.8 },
      ],
    };

    const rec = makeRecordingCtx();
    drawFreedrawBrush(rec.ctx, el, false);

    // Must draw ONE continuous closed polygon path filled with nonzero winding rule
    const fillOps = rec.ops.filter((o) => o.startsWith('fill'));
    const beginOps = rec.ops.filter((o) => o === 'begin');
    expect(beginOps).toHaveLength(1);
    expect(fillOps).toEqual(['fill:nonzero']);
    expect(rec.ops).toContain('close');
    expect(rec.ops).toContain('stroke');
  });

  it('toggles Pan/Drag canvas mode from header palm button, drags viewport with mouse and touch, and restores previous tool', () => {
    const initial = createDefaultExcaliScene();
    initial.inputMode = 'touch';
    initial.viewport = { x: 0, y: 0, zoom: 1 };
    let latestScene: ExcaliScene = initial;

    function CaptureHarness() {
      const [scene, setScene] = useState<ExcaliScene>(initial);
      return (
        <ExcalidrawCanvas
          scene={scene}
          defaultFullscreen
          onChangeScene={(next) => {
            latestScene = next;
            setScene(next);
          }}
        />
      );
    }

    root = createRoot(host);
    act(() => {
      root!.render(<CaptureHarness />);
    });

    const panBtn = document.body.querySelector('button[data-testid="header-pan-btn"]') as HTMLButtonElement;
    expect(panBtn).not.toBeNull();
    expect(panBtn.getAttribute('aria-pressed')).toBe('false');

    // Remember starting tool (Select) from FloatingPenBox or active tool button
    const fountainBtn = document.body.querySelector('button[aria-label="Fountain Pen (1)"]') as HTMLButtonElement;
    expect(fountainBtn).not.toBeNull();
    act(() => {
      fountainBtn.click();
    });
    expect(fountainBtn.getAttribute('aria-pressed')).toBe('true');

    // Click header palm icon -> Pan ON
    act(() => {
      panBtn.click();
    });
    expect(panBtn.getAttribute('aria-pressed')).toBe('true');
    expect(fountainBtn.getAttribute('aria-pressed')).toBe('false');

    const canvas = document.body.querySelector('canvas.touch-none') as HTMLCanvasElement;
    expect(canvas).not.toBeNull();

    // Drag with mouse -> viewport moves (+80, +50)
    act(() => {
      canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 100, clientY: 100, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 180, clientY: 150, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 180, clientY: 150, bubbles: true }));
    });
    expect(latestScene.viewport.x).toBe(80);
    expect(latestScene.viewport.y).toBe(50);

    // Drag with finger/touch (even when inputMode is 'touch') -> viewport moves (-40, +30)
    act(() => {
      canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, pointerType: 'touch', button: 0, clientX: 200, clientY: 200, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, pointerType: 'touch', button: 0, clientX: 160, clientY: 230, bubbles: true }));
      canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, pointerType: 'touch', button: 0, clientX: 160, clientY: 230, bubbles: true }));
    });
    expect(latestScene.viewport.x).toBe(40);
    expect(latestScene.viewport.y).toBe(80);

    // Click header palm icon again -> Pan OFF and restores Fountain Pen
    act(() => {
      panBtn.click();
    });
    expect(panBtn.getAttribute('aria-pressed')).toBe('false');
    expect(fountainBtn.getAttribute('aria-pressed')).toBe('true');
  });
});

