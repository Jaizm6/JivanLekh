// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getRecognizedShapeLabel,
  recognizeDrawnShape,
} from '../../components/blocks/excaliself/shapeRecognition';
import {
  RULER_PRESETS,
  snapPointToRuler,
} from '../../components/blocks/excaliself/rulerMath';
import {
  drawFreedrawBrush,
  get3DShapeSvgData,
  getGraphAxesSvgPaths,
  getWavyLineSvgPath,
} from '../../components/blocks/excaliself/renderers';
import {
  createDefaultExcaliScene,
  exportToOfficialExcalidrawJson,
  EXCALI_COMBINED_COLORS,
  sanitizeExcaliScene,
  type ExcaliElement,
  type ExcaliScene,
} from '../../components/blocks/excaliself/types';
import { ExcalidrawCanvas } from '../../components/blocks/excaliself/ExcalidrawCanvas';
import { SketchpadBlock } from '../../components/blocks/SketchpadBlock';

const SHAPE_TEMPLATE = {
  id: 'rec_test_1',
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'solid' as const,
  strokeWidth: 3,
  strokeStyle: 'solid' as const,
  roughness: 0 as const,
  opacity: 100,
  roundness: 'round' as const,
  seed: 101,
  layerId: 2 as const,
  blendMode: 'normal' as const,
};

function makeEmptyScene(): ExcaliScene {
  return {
    ...createDefaultExcaliScene(),
    elements: [],
  };
}

function StatefulExcaliHarness({
  initialScene,
  onSceneUpdate,
}: {
  initialScene: ExcaliScene;
  onSceneUpdate?: (next: ExcaliScene) => void;
}) {
  const [scene, setScene] = useState<ExcaliScene>(initialScene);
  return (
    <ExcalidrawCanvas
      scene={scene}
      defaultFullscreen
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

describe('INK-3 — Eraser, Lasso, Shapes, Ruler & Undo/Redo', () => {
  let host: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    window.localStorage.clear();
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

  it('recognizes straight lines, arrows, rectangles, ellipses, and triangles and ignores tiny dots', () => {
    expect(recognizeDrawnShape([{ x: 0, y: 0 }, { x: 4, y: 4 }], SHAPE_TEMPLATE)).toBeNull();

    const linePts = Array.from({ length: 12 }, (_, i) => ({ x: 10 + i * 14, y: 40 }));
    const recLine = recognizeDrawnShape(linePts, SHAPE_TEMPLATE);
    expect(recLine?.kind).toBe('line');
    expect(getRecognizedShapeLabel(recLine!.kind)).toBe('Line');

    const arrowPts = [
      ...Array.from({ length: 10 }, (_, i) => ({ x: 20 + i * 18, y: 100 })),
      { x: 162, y: 84 },
    ];
    expect(recognizeDrawnShape(arrowPts, SHAPE_TEMPLATE)?.kind).toBe('arrow');

    const rectPts = [
      { x: 40, y: 40 }, { x: 90, y: 40 }, { x: 140, y: 40 }, { x: 190, y: 40 },
      { x: 190, y: 80 }, { x: 190, y: 120 }, { x: 190, y: 160 },
      { x: 140, y: 160 }, { x: 90, y: 160 }, { x: 40, y: 160 },
      { x: 40, y: 120 }, { x: 40, y: 80 }, { x: 42, y: 42 },
    ];
    expect(recognizeDrawnShape(rectPts, SHAPE_TEMPLATE)?.kind).toBe('rectangle');

    const ellipsePts = Array.from({ length: 36 }, (_, i) => {
      const a = (i / 35) * Math.PI * 2;
      return { x: 150 + Math.cos(a) * 65, y: 150 + Math.sin(a) * 45 };
    });
    expect(recognizeDrawnShape(ellipsePts, SHAPE_TEMPLATE)?.kind).toBe('ellipse');

    const triPts = [
      { x: 100, y: 30 }, { x: 125, y: 75 }, { x: 150, y: 120 }, { x: 175, y: 165 },
      { x: 125, y: 165 }, { x: 75, y: 165 }, { x: 25, y: 165 },
      { x: 50, y: 120 }, { x: 75, y: 75 }, { x: 99, y: 32 },
    ];
    expect(recognizeDrawnShape(triPts, SHAPE_TEMPLATE)?.kind).toBe('triangle');
  });

  it('snaps coordinates cleanly across all 5 shared ruler modes and passes through when off', () => {
    expect(RULER_PRESETS.filter((p) => p.id !== 'off')).toHaveLength(5);

    const offPt = snapPointToRuler({ x: 123, y: 77 }, {
      mode: 'off',
      cx: 100,
      cy: 100,
      angle: 0,
      radius: 100,
    });
    expect(offPt).toEqual({ x: 123, y: 77 });

    // Straight ruler edge lies ±18px perpendicular to centerline at angle=0
    const straightPt = snapPointToRuler({ x: 145, y: 112 }, {
      mode: 'straight',
      cx: 100,
      cy: 100,
      angle: 0,
      radius: 120,
      round: true,
    });
    expect(straightPt).toEqual({ x: 145, y: 118 });

    const circlePt = snapPointToRuler({ x: 205, y: 100 }, {
      mode: 'circle_stencil',
      cx: 100,
      cy: 100,
      angle: 0,
      radius: 120,
      round: true,
    });
    expect(circlePt).toEqual({ x: 220, y: 100 });

    const protractorPt = snapPointToRuler({ x: 100, y: 190 }, {
      mode: 'protractor',
      cx: 100,
      cy: 100,
      angle: 0,
      radius: 110,
      round: true,
    });
    expect(Math.hypot(protractorPt.x - 100, protractorPt.y - 100)).toBeCloseTo(110, 0);

    // Set square vertical left leg is at x = cx - 90 = 10
    const setSquarePt = snapPointToRuler({ x: 16, y: 102 }, {
      mode: 'set_square',
      cx: 100,
      cy: 100,
      angle: 0,
      radius: 100,
      round: true,
    });
    expect(setSquarePt).toEqual({ x: 10, y: 102 });

    // Parallel grid lines every 24px relative to cy = 100 -> cy + 24 = 124
    const parallelPt = snapPointToRuler({ x: 132, y: 129 }, {
      mode: 'parallel_grid',
      cx: 100,
      cy: 100,
      angle: 0,
      radius: 100,
      round: true,
    });
    expect(parallelPt).toEqual({ x: 132, y: 124 });
  });

  it('round-trips wavy_line, graph_axes, 3D shapes and rotation angles, and renders pressure-sensitive rub-out eraser widths', () => {
    const base = makeEmptyScene();
    const shapes: ExcaliElement[] = (
      ['wavy_line', 'graph_axes', 'cube_3d', 'sphere_3d', 'cone_3d', 'pyramid_3d'] as const
    ).map((t, i) => ({
      id: `shape_${t}`,
      type: t,
      x: 20 + i * 90,
      y: 40,
      width: 80,
      height: 70,
      angle: 0.52,
      strokeColor: '#1e1e1e',
      backgroundColor: '#e0e7ff',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      seed: i + 1,
      ...(t === 'wavy_line' ? { points: [{ x: 0, y: 0 }, { x: 80, y: 10 }] } : {}),
    }));

    const sanitized = sanitizeExcaliScene({ ...base, elements: shapes });
    expect(sanitized.elements.map((e) => e.type)).toEqual([
      'wavy_line',
      'graph_axes',
      'cube_3d',
      'sphere_3d',
      'cone_3d',
      'pyramid_3d',
    ]);
    expect(sanitized.elements[0].angle).toBeCloseTo(0.52, 2);

    const exported = JSON.parse(exportToOfficialExcalidrawJson(sanitized));
    expect(exported.elements).toHaveLength(6);

    expect(getWavyLineSvgPath([0, 0], [90, 0])).toContain('M 0.0 0.0');
    const axes = getGraphAxesSvgPaths({ minX: 10, minY: 10, maxX: 130, maxY: 110, w: 120, h: 100 });
    expect(axes.mainPath).toContain('M ');
    expect(axes.arrowHeadsPath).toContain('M ');
    expect(axes.ticksPath).toContain('M ');

    const bounds3d = { minX: 0, minY: 0, maxX: 100, maxY: 90, w: 100, h: 90 };
    for (const kind of ['cube_3d', 'sphere_3d', 'cone_3d', 'pyramid_3d'] as const) {
      const svg = get3DShapeSvgData(kind, bounds3d);
      expect(svg.solidPaths.length + svg.dashedPaths.length).toBeGreaterThanOrEqual(2);
      expect(svg.fillPath.length).toBeGreaterThan(10);
    }

    // Pressure-sensitive rub-out eraser varies ctx.lineWidth along segments when .p is present
    const widths: number[] = [];
    const ctx = {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(() => widths.push(ctx.lineWidth)),
      globalAlpha: 1,
      lineWidth: 20,
      lineCap: 'butt',
      lineJoin: 'miter',
      strokeStyle: '#000',
      fillStyle: '#000',
      globalCompositeOperation: 'source-over',
    } as unknown as CanvasRenderingContext2D;

    drawFreedrawBrush(
      ctx,
      {
        id: 'erase_p',
        type: 'freedraw',
        brushKind: 'eraser_paint',
        x: 0,
        y: 0,
        width: 80,
        height: 10,
        strokeColor: '#000',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 24,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 1,
        points: [
          { x: 0, y: 0, p: 0.1 },
          { x: 40, y: 0, p: 0.9 },
        ],
      },
      false
    );
    expect(widths.length).toBeGreaterThanOrEqual(1);
    expect(widths[0]).not.toBe(24);
  });

  it('draw-and-hold shape recognition snaps a freehand stroke and supports 2-step Undo back to the raw stroke', () => {
    vi.useFakeTimers();
    let latestScene = makeEmptyScene();
    root = createRoot(host);
    act(() => {
      root!.render(
        <StatefulExcaliHarness
          initialScene={latestScene}
          onSceneUpdate={(next) => {
            latestScene = next;
          }}
        />
      );
    });

    const canvas = document.body.querySelector('canvas') as HTMLCanvasElement;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 600,
      right: 400,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);

    // Select Fountain Pen
    act(() => {
      (document.body.querySelector('button[aria-label="Fountain Pen (1)"]') as HTMLButtonElement).click();
    });

    // Draw a straight line and hold at the end for 560ms
    act(() => {
      canvas.dispatchEvent(makePointerEvt('pointerdown', { clientX: 40, clientY: 160, pressure: 0.5 }));
      for (let i = 1; i <= 8; i++) {
        canvas.dispatchEvent(
          makePointerEvt('pointermove', { clientX: 40 + i * 24, clientY: 160, pressure: 0.5 })
        );
      }
      vi.advanceTimersByTime(560);
      canvas.dispatchEvent(makePointerEvt('pointerup', { clientX: 232, clientY: 160, pressure: 0.5 }));
    });

    expect(latestScene.elements).toHaveLength(1);
    expect(latestScene.elements[0].type).toBe('line');

    // 1st Undo restores the original raw freehand stroke
    const undoBtn = document.body.querySelector('button[aria-label="Undo"]') as HTMLButtonElement;
    expect(undoBtn.disabled).toBe(false);
    act(() => {
      undoBtn.click();
    });
    expect(latestScene.elements).toHaveLength(1);
    expect(latestScene.elements[0].type).toBe('freedraw');

    // 2nd Undo removes it cleanly
    act(() => {
      undoBtn.click();
    });
    expect(latestScene.elements).toHaveLength(0);

    // Redo restores raw freehand, 2nd Redo restores snapped line
    const redoBtn = document.body.querySelector('button[aria-label="Redo"]') as HTMLButtonElement;
    act(() => {
      redoBtn.click();
    });
    expect(latestScene.elements[0].type).toBe('freedraw');
    act(() => {
      redoBtn.click();
    });
    expect(latestScene.elements[0].type).toBe('line');
  });

  it('supports Lasso / Selection rotate, copy, paste, duplicate, recolour, delete, and Undo/Redo', () => {
    const initial = makeEmptyScene();
    initial.elements = [
      {
        id: 'ink_1',
        type: 'freedraw',
        brushKind: 'fountain_pen',
        x: 60,
        y: 80,
        width: 90,
        height: 40,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 3,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 42,
        points: [
          { x: 0, y: 0, p: 0.5 },
          { x: 45, y: 20, p: 0.8 },
          { x: 90, y: 40, p: 0.5 },
        ],
      },
    ];

    let latestScene = initial;
    root = createRoot(host);
    act(() => {
      root!.render(
        <StatefulExcaliHarness
          initialScene={initial}
          onSceneUpdate={(next) => {
            latestScene = next;
          }}
        />
      );
    });

    // Open Selection Modes via More menu and click Select All
    act(() => {
      (document.body.querySelector('button[aria-label="Jeevan Draw options"]') as HTMLButtonElement).click();
    });
    const selMenuBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Selection Modes')
    ) as HTMLButtonElement;
    act(() => {
      selMenuBtn.click();
    });
    const selAllBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Select All'
    ) as HTMLButtonElement;
    act(() => {
      selAllBtn.click();
    });

    // Bottom contextual action pill should be visible cleanly above Pen Box (bottom-[4.85rem])
    const rotateBtn = document.body.querySelector(
      'button[aria-label="Rotate selected +15 degrees"]'
    ) as HTMLButtonElement;
    expect(rotateBtn).not.toBeNull();
    expect(rotateBtn.parentElement?.className).toContain('bottom-[4.85rem]');

    // Rotate +15°
    act(() => {
      rotateBtn.click();
    });
    expect(latestScene.elements[0].angle).toBeCloseTo(Math.PI / 12, 3);

    // Recolour via Color button + palette swatch
    act(() => {
      (document.body.querySelector('button[aria-label="Recolour selected"]') as HTMLButtonElement).click();
    });
    const pickedColor =
      EXCALI_COMBINED_COLORS.find((hex) => hex !== 'transparent' && hex !== '#1e1e1e') || '#ef4444';
    const swatchBtn = document.body.querySelector(`button[title="${pickedColor}"]`) as HTMLButtonElement;
    expect(swatchBtn).not.toBeNull();
    act(() => {
      swatchBtn.click();
    });
    expect(latestScene.elements[0].strokeColor).toBe(pickedColor);

    // Copy + Paste adds 2nd element
    act(() => {
      (document.body.querySelector('button[aria-label="Copy selected"]') as HTMLButtonElement).click();
    });
    const pasteBtn = document.body.querySelector('button[aria-label="Paste clipboard"]') as HTMLButtonElement;
    expect(pasteBtn).not.toBeNull();
    act(() => {
      pasteBtn.click();
    });
    expect(latestScene.elements).toHaveLength(2);

    // Duplicate creates 3rd element
    act(() => {
      (document.body.querySelector('button[aria-label="Duplicate selected"]') as HTMLButtonElement).click();
    });
    expect(latestScene.elements).toHaveLength(3);

    // Delete removes the selected duplicate, Undo restores it
    act(() => {
      (document.body.querySelector('button[aria-label="Delete Selected"]') as HTMLButtonElement).click();
    });
    expect(latestScene.elements).toHaveLength(2);
    act(() => {
      (document.body.querySelector('button[aria-label="Undo"]') as HTMLButtonElement).click();
    });
    expect(latestScene.elements).toHaveLength(3);
  });

  it('erases both new pressure strokes and old legacy strokes with optional pressure sensitivity', () => {
    const initial = makeEmptyScene();
    initial.elements = [
      // Legacy .p-less stroke
      {
        id: 'legacy_stroke',
        type: 'freedraw',
        x: 50,
        y: 80,
        width: 80,
        height: 0,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        fillStyle: 'hachure',
        strokeWidth: 4,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 1,
        points: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 80, y: 0 }],
      },
      // New pressure stroke
      {
        id: 'pressure_stroke',
        type: 'freedraw',
        brushKind: 'fountain_pen',
        x: 50,
        y: 160,
        width: 80,
        height: 0,
        strokeColor: '#2563eb',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 4,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 2,
        points: [{ x: 0, y: 0, p: 0.7 }, { x: 40, y: 0, p: 0.9 }, { x: 80, y: 0, p: 0.6 }],
      },
    ];

    let latestScene = initial;
    root = createRoot(host);
    act(() => {
      root!.render(
        <StatefulExcaliHarness
          initialScene={initial}
          onSceneUpdate={(next) => {
            latestScene = next;
          }}
        />
      );
    });

    const canvas = document.body.querySelector('canvas') as HTMLCanvasElement;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 400,
      height: 600,
      right: 400,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);

    // Select Eraser -> open options -> verify ON/OFF toggle works (default ON)
    act(() => {
      (document.body.querySelector('button[aria-label="Eraser (8)"]') as HTMLButtonElement).click();
    });
    act(() => {
      (document.body.querySelector('button[aria-label="Eraser options"]') as HTMLButtonElement).click();
    });

    const pressToggle = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Pen Pressure Sensitivity')
    ) as HTMLButtonElement;
    expect(pressToggle).not.toBeNull();
    expect(pressToggle.textContent).toContain('ON');
    act(() => {
      pressToggle.click();
    });
    expect(pressToggle.textContent).toContain('OFF');
    act(() => {
      pressToggle.click();
    });
    expect(pressToggle.textContent).toContain('ON');

    // Rub-out paint erase with pen pressure records pressure-enabled eraser_paint stroke
    act(() => {
      (document.body.querySelector('button[data-eraser-mode="paint"]') as HTMLButtonElement).click();
    });
    act(() => {
      canvas.dispatchEvent(makePointerEvt('pointerdown', { clientX: 70, clientY: 80, pressure: 0.85 }));
      canvas.dispatchEvent(makePointerEvt('pointermove', { clientX: 110, clientY: 80, pressure: 0.9 }));
      canvas.dispatchEvent(makePointerEvt('pointerup', { clientX: 110, clientY: 80, pressure: 0.9 }));
    });
    const eraseMask = latestScene.elements.find((e) => e.brushKind === 'eraser_paint');
    expect(eraseMask).toBeDefined();
    expect(eraseMask!.points!.some((pt) => typeof pt.p === 'number')).toBe(true);

    // Switch to Whole Stroke / Object mode and erase both old & new strokes, then Undo
    act(() => {
      (document.body.querySelector('button[aria-label="Eraser options"]') as HTMLButtonElement).click();
    });
    act(() => {
      (document.body.querySelector('button[data-eraser-mode="object"]') as HTMLButtonElement).click();
    });
    act(() => {
      canvas.dispatchEvent(makePointerEvt('pointerdown', { clientX: 90, clientY: 80, pressure: 0.8 }));
      canvas.dispatchEvent(makePointerEvt('pointerup', { clientX: 90, clientY: 80, pressure: 0.8 }));
    });
    act(() => {
      canvas.dispatchEvent(makePointerEvt('pointerdown', { clientX: 90, clientY: 160, pressure: 0.8 }));
      canvas.dispatchEvent(makePointerEvt('pointerup', { clientX: 90, clientY: 160, pressure: 0.8 }));
    });
    expect(latestScene.elements.some((e) => e.id === 'legacy_stroke')).toBe(false);
    expect(latestScene.elements.some((e) => e.id === 'pressure_stroke')).toBe(false);

    // Undo restores pressure_stroke
    act(() => {
      (document.body.querySelector('button[aria-label="Undo"]') as HTMLButtonElement).click();
    });
    expect(latestScene.elements.some((e) => e.id === 'pressure_stroke')).toBe(true);
  });

  it('mounts the shared 5-mode ruler in ExcalidrawCanvas and SketchpadBlock without regressions to INK-2.1', () => {
    const initial = makeEmptyScene();
    root = createRoot(host);
    act(() => {
      root!.render(<StatefulExcaliHarness initialScene={initial} />);
    });

    // INK-2.1 toolbar & minimise intact
    expect(document.body.querySelector('[data-testid="floating-top-toolbar"]')).not.toBeNull();
    expect(document.body.querySelector('button[aria-label="Minimise toolbar"]')).not.toBeNull();

    // Open Shapes menu: verify wavy_line, graph_axes, 3D shapes, Hold Snap & Ruler toggle exist
    act(() => {
      (document.body.querySelector('button[aria-label="Shapes and curves"]') as HTMLButtonElement).click();
    });
    expect(document.body.textContent).toContain('Wavy Line');
    expect(document.body.textContent).toContain('Graph Axes');
    expect(document.body.textContent).toContain('3D Cube');
    expect(document.body.textContent).toContain('3D Sphere');
    expect(document.body.textContent).toContain('3D Cone');
    expect(document.body.textContent).toContain('3D Pyramid');

    const rulerBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Ruler'
    ) as HTMLButtonElement;
    expect(rulerBtn).not.toBeNull();
    act(() => {
      rulerBtn.click();
    });

    const bar = document.body.querySelector('[data-testid="ruler-control-bar"]') as HTMLElement;
    expect(bar).not.toBeNull();
    expect(document.body.querySelector('[data-testid="canvas-ruler-overlay"]')).not.toBeNull();

    // Rotate +15°
    const plus15 = Array.from(bar.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('+15°')
    ) as HTMLButtonElement;
    act(() => {
      plus15.click();
    });
    expect(bar.textContent).toContain('15°');

    // SketchpadBlock inline preview stays locked via CanvasPreviewLock
    act(() => {
      root!.render(<SketchpadBlock strokes={[]} onChange={vi.fn()} />);
    });
    expect(host.querySelector('[data-canvas-preview-lock="true"]')).not.toBeNull();
  });
});
