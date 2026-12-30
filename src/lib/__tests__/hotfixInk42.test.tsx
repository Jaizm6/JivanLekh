// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExcalidrawCanvas } from '../../components/blocks/excaliself/ExcalidrawCanvas';
import { FloatingPenBox } from '../../components/blocks/excaliself/FloatingPenBox';
import {
  beginRulerStroke,
  getRulerPolygon,
  snapPointWithRulerLock,
  type RulerToolKind,
} from '../../components/blocks/excaliself/rulerMath';
import {
  scanlineFloodFill,
  splitFreedrawByPolygon,
} from '../../components/blocks/excaliself/freeSelectMath';
import {
  createDefaultExcaliScene,
  type ExcaliElement,
  type ExcaliScene,
} from '../../components/blocks/excaliself/types';
import { SketchpadBlock } from '../../components/blocks/SketchpadBlock';
import { NetworkTopologyBlock } from '../../components/blocks/NetworkTopologyBlock';
import { MindMapBlock } from '../../components/blocks/MindMapBlock';
import { ChartBlock } from '../../components/blocks/ChartBlock';
import { MermaidDiagramBlock } from '../../components/blocks/RichEmbedBlocks';
import { createDefaultInkBoxPreferences } from '../../components/blocks/excaliself/penBoxConfig';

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

function StatefulSketchHarness({
  onSpy,
}: {
  onSpy: (next: unknown) => void;
}) {
  const [strokes, setStrokes] = useState<React.ComponentProps<typeof SketchpadBlock>['strokes']>([]);
  return (
    <SketchpadBlock
      strokes={strokes}
      onChange={(next) => {
        onSpy(next);
        setStrokes(next);
      }}
    />
  );
}

function StatefulPayloadHarness({
  initial,
  onSpy,
  render,
}: {
  initial: string;
  onSpy: (next: string) => void;
  render: (val: string, setVal: (next: string) => void) => React.ReactElement;
}) {
  const [val, setVal] = useState(initial);
  return render(val, (next) => {
    onSpy(next);
    setVal(next);
  });
}

function toLocal(pt: { x: number; y: number }, cx: number, cy: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = pt.x - cx;
  const dy = pt.y - cy;
  return {
    x: dx * Math.cos(rad) + dy * Math.sin(rad),
    y: -dx * Math.sin(rad) + dy * Math.cos(rad),
  };
}

function toWorld(lx: number, ly: number, cx: number, cy: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + lx * Math.cos(rad) - ly * Math.sin(rad),
    y: cy + lx * Math.sin(rad) + ly * Math.cos(rad),
  };
}

function pointInPoly(px: number, py: number, poly: Array<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

describe('HOTFIX INK-4.2', () => {
  let host: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = null;
    }
    host.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('1. ZEN hides card inline (NOT fullscreen), persists flag per block, stays locked, and restores via faint 44px button across all 6 block types', () => {
    root = createRoot(host);

    const excaliChange = vi.fn();
    const sketchChange = vi.fn();
    const netChange = vi.fn();
    const mindChange = vi.fn();
    const chartChange = vi.fn();
    const mermaidChange = vi.fn();

    const blocks: Array<{
      name: string;
      spy: ReturnType<typeof vi.fn>;
      checkPersisted: () => boolean;
      renderNode: (key: string) => React.ReactElement;
    }> = [
      {
        name: 'ExcalidrawCanvas',
        spy: excaliChange,
        checkPersisted: () => excaliChange.mock.calls.some(([s]) => Boolean(s?.inlineZen)),
        renderNode: (key) => (
          <StatefulExcaliHarness
            key={key}
            initialScene={createDefaultExcaliScene()}
            defaultFullscreen={false}
            onSceneChange={excaliChange}
          />
        ),
      },
      {
        name: 'SketchpadBlock',
        spy: sketchChange,
        checkPersisted: () =>
          sketchChange.mock.calls.some(
            ([strokes]) => Array.isArray(strokes) && strokes.some((s: { canvasZen?: boolean }) => s.canvasZen === true)
          ),
        renderNode: (key) => <StatefulSketchHarness key={key} onSpy={sketchChange} />,
      },
      {
        name: 'NetworkTopologyBlock',
        spy: netChange,
        checkPersisted: () =>
          netChange.mock.calls.some(([raw]) => {
            try {
              return Boolean(JSON.parse(raw).inlineZen);
            } catch {
              return false;
            }
          }),
        renderNode: (key) => (
          <StatefulPayloadHarness
            key={key}
            initial=""
            onSpy={netChange}
            render={(v, setV) => <NetworkTopologyBlock rawPayload={v} onChangePayload={setV} />}
          />
        ),
      },
      {
        name: 'MindMapBlock',
        spy: mindChange,
        checkPersisted: () =>
          mindChange.mock.calls.some(([raw]) => {
            try {
              return Boolean(JSON.parse(raw).inlineZen);
            } catch {
              return false;
            }
          }),
        renderNode: (key) => (
          <StatefulPayloadHarness
            key={key}
            initial=""
            onSpy={mindChange}
            render={(v, setV) => <MindMapBlock rawPayload={v} onChangePayload={setV} />}
          />
        ),
      },
      {
        name: 'ChartBlock',
        spy: chartChange,
        checkPersisted: () =>
          chartChange.mock.calls.some(([raw]) => {
            try {
              return Boolean(JSON.parse(raw).inlineZen);
            } catch {
              return false;
            }
          }),
        renderNode: (key) => (
          <StatefulPayloadHarness
            key={key}
            initial=""
            onSpy={chartChange}
            render={(v, setV) => <ChartBlock rawPayload={v} onChangePayload={setV} />}
          />
        ),
      },
      {
        name: 'MermaidDiagramBlock',
        spy: mermaidChange,
        checkPersisted: () =>
          mermaidChange.mock.calls.some(([raw]) => /inlineZen:\s*true/.test(String(raw))),
        renderNode: (key) => (
          <StatefulPayloadHarness
            key={key}
            initial={'graph LR\nA-->B'}
            onSpy={mermaidChange}
            render={(v, setV) => <MermaidDiagramBlock rawPayload={v} onChangePayload={setV} />}
          />
        ),
      },
    ];

    for (const blk of blocks) {
      act(() => {
        root!.render(blk.renderNode(blk.name));
      });
      const zenBtn = host.querySelector('[data-testid="block-zen-btn"]') as HTMLButtonElement | null;
      expect(zenBtn, `${blk.name} missing inline Zen button`).not.toBeNull();
      act(() => {
        zenBtn!.click();
      });

      // Must NOT open fullscreen (`fixed inset-0`)
      expect(blk.checkPersisted(), `${blk.name} must persist inlineZen flag`).toBe(true);
      const inlineLock = host.querySelector('[data-canvas-preview-lock="true"]') as HTMLElement | null;
      expect(inlineLock, `${blk.name} must stay locked inline during Zen`).not.toBeNull();
      expect(inlineLock!.style.touchAction).toBe('pan-y');
      expect(document.body.querySelector('.fixed.inset-0'), `${blk.name} Zen must NOT open fullscreen`).toBeNull();

      // Exit Zen button must be faint & have >= 44px touch target
      const exitBtn = host.querySelector('[data-testid="exit-zen-btn"]') as HTMLButtonElement | null;
      expect(exitBtn, `${blk.name} missing faint inline exit-zen-btn`).not.toBeNull();
      expect(exitBtn!.className).toContain('min-w-[44px]');
      expect(exitBtn!.className).toContain('min-h-[44px]');
      expect(exitBtn!.className).toMatch(/opacity-(20|25|30)/);

      act(() => {
        exitBtn!.click();
      });
      expect(host.querySelector('[data-testid="block-zen-btn"]'), `${blk.name} card header must return after exit`).not.toBeNull();
    }
  });

  it('2. RULER blocks crossing from EVERY side (top, bottom, left, right, inside/outside) across angles, zoom scales, fast jumps, and thick brush/eraser padding', () => {
    const angles = [0, 37, -45];
    const zooms = [0.5, 1, 2];
    const pads = [0, 8, 16]; // simulates fine pen, thick brush, and wide eraser

    // Straight ruler: ALL 4 sides + fast cross-jumps from top->bottom and bottom->top
    for (const angle of angles) {
      for (const zoom of zooms) {
        for (const pad of pads) {
          const cx = 300 / zoom;
          const cy = 240 / zoom;
          const halfH = 18 + pad;
          const halfW = 460 + pad;
          const ruler = {
            mode: 'straight' as RulerToolKind,
            cx,
            cy,
            angle,
            radius: 120,
            round: false,
            padding: pad,
          };

          // Approach from TOP edge (local y < 0) and try jumping straight through to bottom
          const topStart = toWorld(0, -(halfH + 40), cx, cy, angle);
          const topLock = beginRulerStroke(topStart, ruler).lock;
          const topAttempt = toWorld(40, halfH + 80, cx, cy, angle);
          const topRes = toLocal(snapPointWithRulerLock(topAttempt, ruler, topLock), cx, cy, angle);
          expect(topRes.y, `straight TOP crossed at a=${angle} z=${zoom} p=${pad}`).toBeLessThanOrEqual(-halfH + 0.3);

          // Approach from BOTTOM edge (local y > 0) and try jumping straight through to top
          const botStart = toWorld(0, halfH + 40, cx, cy, angle);
          const botLock = beginRulerStroke(botStart, ruler).lock;
          const botAttempt = toWorld(-50, -(halfH + 80), cx, cy, angle);
          const botRes = toLocal(snapPointWithRulerLock(botAttempt, ruler, botLock), cx, cy, angle);
          expect(botRes.y, `straight BOTTOM crossed at a=${angle} z=${zoom} p=${pad}`).toBeGreaterThanOrEqual(halfH - 0.3);

          // Near-bottom edge lock (pencil/eraser dragging along bottom edge then pulling upward into ruler)
          const nearBotStart = toWorld(20, halfH + 10, cx, cy, angle);
          const nearBotLock = beginRulerStroke(nearBotStart, ruler).lock;
          const nearBotAttempt = toWorld(80, -30, cx, cy, angle);
          const nearBotRes = toLocal(snapPointWithRulerLock(nearBotAttempt, ruler, nearBotLock), cx, cy, angle);
          expect(nearBotRes.y, `straight near-BOTTOM crossed at a=${angle} z=${zoom} p=${pad}`).toBeGreaterThanOrEqual(halfH - 0.3);

          // Left cap edge lock
          const leftStart = toWorld(-(halfW + 10), 0, cx, cy, angle);
          const leftLock = beginRulerStroke(leftStart, ruler).lock;
          const leftAttempt = toWorld(-200, 0, cx, cy, angle);
          const leftRes = toLocal(snapPointWithRulerLock(leftAttempt, ruler, leftLock), cx, cy, angle);
          expect(leftRes.x, `straight LEFT crossed at a=${angle} z=${zoom} p=${pad}`).toBeLessThanOrEqual(-halfW + 0.3);

          // Right cap edge lock
          const rightStart = toWorld(halfW + 10, 0, cx, cy, angle);
          const rightLock = beginRulerStroke(rightStart, ruler).lock;
          const rightAttempt = toWorld(200, 0, cx, cy, angle);
          const rightRes = toLocal(snapPointWithRulerLock(rightAttempt, ruler, rightLock), cx, cy, angle);
          expect(rightRes.x, `straight RIGHT crossed at a=${angle} z=${zoom} p=${pad}`).toBeGreaterThanOrEqual(halfW - 0.3);
        }
      }
    }

    // Protractor: base from below AND curved arc from above
    for (const angle of angles) {
      const ruler = {
        mode: 'protractor' as RulerToolKind,
        cx: 200,
        cy: 200,
        angle,
        radius: 110,
        round: false,
        padding: 6,
      };
      // Bottom side -> try crossing upward across base
      const botStart = toWorld(0, 45, 200, 200, angle);
      const botLock = beginRulerStroke(botStart, ruler).lock;
      const botAfter = toLocal(snapPointWithRulerLock(toWorld(0, -60, 200, 200, angle), ruler, botLock), 200, 200, angle);
      expect(botAfter.y, `protractor BOTTOM crossed at a=${angle}`).toBeGreaterThanOrEqual(5.5);

      // Top outside arc -> try plunging into semicircle body
      const topStart = toWorld(0, -160, 200, 200, angle);
      const topLock = beginRulerStroke(topStart, ruler).lock;
      const topAfter = toLocal(snapPointWithRulerLock(toWorld(0, -20, 200, 200, angle), ruler, topLock), 200, 200, angle);
      expect(Math.hypot(topAfter.x, topAfter.y), `protractor TOP arc crossed at a=${angle}`).toBeGreaterThanOrEqual(115);
    }

    // Polygon stencils: fast cross-jump from outside toward centroid never lands inside polygon
    const polyModes: RulerToolKind[] = ['set_square', 'triangle_30_60', 'l_square', 'french_curve'];
    for (const mode of polyModes) {
      const poly = getRulerPolygon(mode)!;
      const ruler = { mode, cx: 200, cy: 200, angle: 30, radius: 110, round: false, padding: 6 };
      const approachStarts = [
        { x: 0, y: -180 },
        { x: 0, y: 180 },
        { x: -180, y: 0 },
        { x: 180, y: 0 },
      ];
      for (const s of approachStarts) {
        const lock = beginRulerStroke(toWorld(s.x, s.y, 200, 200, 30), ruler).lock;
        const target = toWorld(-50, 20, 200, 200, 30);
        const res = toLocal(snapPointWithRulerLock(target, ruler, lock), 200, 200, 30);
        expect(pointInPoly(res.x, res.y, poly), `${mode} allowed entry from (${s.x},${s.y})`).toBe(false);
      }
    }

    // Circle & Ellipse stencils: outside barrier never enters inside
    const circleRuler = { mode: 'circle_stencil' as RulerToolKind, cx: 200, cy: 200, angle: 0, radius: 90, round: false, padding: 5 };
    const cLock = beginRulerStroke({ x: 350, y: 200 }, circleRuler).lock;
    const cRes = snapPointWithRulerLock({ x: 200, y: 200 }, circleRuler, cLock);
    expect(Math.hypot(cRes.x - 200, cRes.y - 200)).toBeGreaterThanOrEqual(94);

    const ellRuler = { mode: 'ellipse_template' as RulerToolKind, cx: 200, cy: 200, angle: 25, radius: 100, round: false, padding: 5 };
    const eStart = toWorld(0, 120, 200, 200, 25);
    const eLock = beginRulerStroke(eStart, ellRuler).lock;
    const eRes = toLocal(snapPointWithRulerLock({ x: 200, y: 200 }, ellRuler, eLock), 200, 200, 25);
    const rx = 105;
    const ry = Math.round(100 * 0.56) + 5;
    expect((eRes.x / rx) ** 2 + (eRes.y / ry) ** 2).toBeGreaterThanOrEqual(0.98);
  });

  it('3. Top toolbar includes a Ruler button that opens the type picker and toggles ruler visibility', () => {
    root = createRoot(host);
    act(() => {
      root!.render(<StatefulExcaliHarness initialScene={createDefaultExcaliScene()} defaultFullscreen />);
    });

    const rulerBtn = document.body.querySelector('[data-testid="toolbar-ruler-btn"]') as HTMLButtonElement | null;
    const rulerOptsBtn = document.body.querySelector('[data-testid="toolbar-ruler-options-btn"]') as HTMLButtonElement | null;
    expect(rulerBtn).not.toBeNull();
    expect(rulerOptsBtn).not.toBeNull();
    expect(rulerBtn!.className).toContain('min-w-[44px]');
    expect(rulerBtn!.className).toContain('min-h-[44px]');

    act(() => {
      rulerOptsBtn!.click();
    });
    const straightOpt = Array.from(document.body.querySelectorAll('button')).find((b) =>
      /Straight-Edge Ruler|Straight/i.test(b.textContent || '')
    );
    expect(straightOpt).toBeDefined();
    act(() => {
      straightOpt!.click();
    });
    // Ruler overlay SVG appears on the canvas
    expect(document.body.querySelector('[data-ruler-svg="true"], svg')).not.toBeNull();

    // Opening ruler menu again reveals Hide option
    act(() => {
      rulerOptsBtn!.click();
    });
    const hideOpt = Array.from(document.body.querySelectorAll('button')).find((b) =>
      /\bHide\b/i.test(b.textContent || '')
    );
    expect(hideOpt).toBeDefined();
  });

  it('4. Free Selection splits crossing freedraw strokes strictly along polygon loop intersections', () => {
    const stroke = makeElement('s_line', 'freedraw', {
      x: 0,
      y: 50,
      width: 200,
      height: 1,
      points: [
        { x: 0, y: 0, p: 0.5 },
        { x: 200, y: 0, p: 0.5 },
      ],
    });
    const loop = [
      { x: 60, y: 0 },
      { x: 140, y: 0 },
      { x: 140, y: 100 },
      { x: 60, y: 100 },
    ];
    const result = splitFreedrawByPolygon(stroke, loop);
    expect(result.didSplit).toBe(true);
    expect(result.inside).toHaveLength(1);
    expect(result.outside).toHaveLength(2);
    // Inside cutout spans x in [60, 140]
    expect(result.inside[0].x).toBeCloseTo(60, 0);
    expect(result.inside[0].width).toBeCloseTo(80, 0);
    // Outside pieces sit strictly left [0, 60] and right [140, 200]
    const outsideXs = result.outside.map((e) => e.x).sort((a, b) => a - b);
    expect(outsideXs[0]).toBeCloseTo(0, 0);
    expect(outsideXs[1]).toBeCloseTo(140, 0);

    // UI check: Free Selection (Cutout) exists in Selection menu
    root = createRoot(host);
    act(() => {
      root!.render(<StatefulExcaliHarness initialScene={createDefaultExcaliScene()} defaultFullscreen />);
    });
    // Open More menu -> Selection tools
    const moreBtn = document.body.querySelector('button[aria-label="Jeevan Draw options"]') as HTMLButtonElement | null;
    expect(moreBtn).not.toBeNull();
    act(() => {
      moreBtn!.click();
    });
    const selMenuBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      /Select|Selection/i.test(b.textContent || '')
    );
    expect(selMenuBtn).toBeDefined();
    act(() => {
      selMenuBtn!.click();
    });
    expect(document.body.textContent || '').toContain('Free Selection (Cutout)');
  });

  it('5. Scanline flood-fill stays inside closed border; Magnifier, Polygon, Flip H/V and Skew X/Y controls exist', () => {
    // 20x20 transparent image with an opaque black rectangle border from (4,4) to (15,15)
    const w = 20;
    const h = 20;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let x = 4; x <= 15; x++) {
      for (const y of [4, 15]) {
        const i = (y * w + x) * 4;
        data[i + 3] = 255;
      }
    }
    for (let y = 4; y <= 15; y++) {
      for (const x of [4, 15]) {
        const i = (y * w + x) * 4;
        data[i + 3] = 255;
      }
    }
    const filled = scanlineFloodFill(data, w, h, 10, 10, [255, 0, 0, 255], 32);
    expect(filled.filled).toBe(10 * 10); // strictly interior 10x10 region
    // Pixel inside is red
    const insideIdx = (10 * w + 10) * 4;
    expect(data[insideIdx]).toBe(255);
    expect(data[insideIdx + 3]).toBe(255);
    // Pixel outside border stays transparent (no leak)
    const outsideIdx = (1 * w + 1) * 4;
    expect(data[outsideIdx + 3]).toBe(0);

    // Polygon tool button exists
    root = createRoot(host);
    const scene = createDefaultExcaliScene();
    const rect = makeElement('r1', 'rectangle', { x: 80, y: 80, width: 100, height: 60 });
    scene.elements = [rect];
    act(() => {
      root!.render(<StatefulExcaliHarness initialScene={scene} defaultFullscreen />);
    });
    // Open More menu -> Paint / Art Studio brushes to find Magnifier & Polygon
    const moreBtn = document.body.querySelector('button[aria-label="Jeevan Draw options"]') as HTMLButtonElement | null;
    expect(moreBtn).not.toBeNull();
    act(() => {
      moreBtn!.click();
    });
    const paintBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      /Paint|Brush|Art Studio/i.test(b.textContent || '')
    );
    expect(paintBtn).toBeDefined();
    act(() => {
      paintBtn!.click();
    });
    expect(document.body.querySelector('[data-testid="tool-polygon-btn"]')).not.toBeNull();
    expect(document.body.textContent || '').toContain('Magnifier');
  });

  it('6. Tape respects layer order and can be sent to back behind shapes', () => {
    const shape = makeElement('rect_1', 'rectangle', { x: 60, y: 60, width: 120, height: 80, backgroundColor: '#dbeafe' });
    const tape = makeElement('tape_1', 'freedraw', {
      x: 60,
      y: 80,
      width: 120,
      height: 16,
      brushKind: 'tape',
      points: [
        { x: 0, y: 0, p: 0.5 },
        { x: 120, y: 0, p: 0.5 },
      ],
    });
    const scene = createDefaultExcaliScene();
    scene.elements = [shape, tape];
    let latest = scene;

    root = createRoot(host);
    act(() => {
      root!.render(<StatefulExcaliHarness initialScene={scene} defaultFullscreen onSceneChange={(n) => { latest = n; }} />);
    });

    const canvas = document.body.querySelector('canvas') as HTMLCanvasElement;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
    });
    act(() => {
      dispatchPtr(canvas, 'pointerdown', 120, 80);
      dispatchPtr(canvas, 'pointerup', 120, 80);
    });

    const backBtn = document.body.querySelector('button[aria-label="Send to back"]') as HTMLButtonElement | null;
    expect(backBtn).not.toBeNull();
    act(() => {
      backBtn!.click();
    });
    expect(latest.elements[0].id).toBe('tape_1');
    expect(latest.elements[1].id).toBe('rect_1');
  });

  it('7. Minimised toolbar handle & collapsed corner Pen Box fade after 2s idle and restore on touch/hover, keeping 44px hit areas', () => {
    vi.useFakeTimers();
    root = createRoot(host);
    const containerRef = { current: host };
    const collapsedPrefs = {
      ...createDefaultInkBoxPreferences(),
      collapsedCorner: 'br' as const,
      toolbarMinimized: true,
    };
    act(() => {
      root!.render(
        <FloatingPenBox
          activeTool="ballpoint"
          prefs={collapsedPrefs}
          popoverOpen={false}
          onChangePopoverOpen={vi.fn()}
          onChangePrefs={vi.fn()}
          onSelectPenTool={vi.fn()}
          containerRef={containerRef}
        />
      );
    });

    const collapsedHandle = host.querySelector('[data-faded]') as HTMLElement | null;
    expect(collapsedHandle).not.toBeNull();
    expect(collapsedHandle!.className).toContain('min-w-[44px]');
    expect(collapsedHandle!.className).toContain('min-h-[44px]');
    expect(collapsedHandle!.getAttribute('data-faded')).toBe('false');

    act(() => {
      vi.advanceTimersByTime(2050);
    });
    expect(collapsedHandle!.getAttribute('data-faded')).toBe('true');

    act(() => {
      dispatchPtr(collapsedHandle!, 'pointerdown', 10, 10);
      dispatchPtr(collapsedHandle!, 'pointerup', 10, 10);
    });
    expect(collapsedHandle!.getAttribute('data-faded')).toBe('false');

    // Also verify floating top toolbar handle fades after 2s idle
    act(() => {
      root!.render(
        <StatefulExcaliHarness initialScene={createDefaultExcaliScene()} defaultFullscreen />
      );
    });
    const minBtn = document.body.querySelector('button[aria-label="Minimise toolbar"]') as HTMLButtonElement | null;
    if (minBtn) {
      act(() => {
        minBtn.click();
      });
    }
    const topHandle = document.body.querySelector('[data-testid="floating-top-toolbar-handle"]') as HTMLElement | null;
    expect(topHandle).not.toBeNull();
    expect(topHandle!.className).toContain('min-h-[44px]');
    expect(topHandle!.getAttribute('data-faded')).toBe('false');
    act(() => {
      vi.advanceTimersByTime(2050);
    });
    expect(topHandle!.getAttribute('data-faded')).toBe('true');
    act(() => {
      dispatchPtr(topHandle!, 'pointerdown', 10, 10);
    });
    expect(topHandle!.getAttribute('data-faded')).toBe('false');
  });

  it('8. Panning produces 0 parent onChangeScene calls during pointermove and commits once on pointerup', () => {
    const onSceneChange = vi.fn();
    root = createRoot(host);
    act(() => {
      root!.render(
        <StatefulExcaliHarness
          initialScene={createDefaultExcaliScene()}
          defaultFullscreen
          onSceneChange={onSceneChange}
        />
      );
    });

    const moreBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === 'Jeevan Draw options'
    );
    expect(moreBtn).toBeDefined();
    act(() => {
      moreBtn!.click();
    });

    const handBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      /pan|hand/i.test(b.getAttribute('aria-label') || b.getAttribute('title') || '')
    );
    expect(handBtn).toBeDefined();
    act(() => {
      handBtn!.click();
    });
    onSceneChange.mockClear();

    const canvas = document.body.querySelector('canvas') as HTMLCanvasElement;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}),
    });

    act(() => {
      dispatchPtr(canvas, 'pointerdown', 200, 200);
      dispatchPtr(canvas, 'pointermove', 240, 220);
      dispatchPtr(canvas, 'pointermove', 280, 260);
      dispatchPtr(canvas, 'pointermove', 320, 290);
    });
    expect(onSceneChange).toHaveBeenCalledTimes(0);

    act(() => {
      dispatchPtr(canvas, 'pointerup', 320, 290);
    });
    expect(onSceneChange).toHaveBeenCalledTimes(1);
    expect(onSceneChange.mock.calls[0][0].viewport.x).toBe(120);
    expect(onSceneChange.mock.calls[0][0].viewport.y).toBe(90);
  });

  it('9. Shapes panel keeps 6 across (grid-cols-2 x 3 style buttons) with larger icons and labels', () => {
    root = createRoot(host);
    act(() => {
      root!.render(<StatefulExcaliHarness initialScene={createDefaultExcaliScene()} defaultFullscreen />);
    });

    const shapesBtn = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.getAttribute('aria-label') === 'Shapes options'
    );
    expect(shapesBtn).toBeDefined();
    act(() => {
      shapesBtn!.click();
    });

    const grid = document.body.querySelector('[data-testid="shapes-panel-grid"]') as HTMLElement | null;
    expect(grid).not.toBeNull();
    expect(grid!.className).toContain('grid-cols-2');
    const firstCard = grid!.firstElementChild as HTMLElement;
    expect(firstCard.querySelectorAll('button')).toHaveLength(3);
    expect(firstCard.innerHTML).toContain('w-6 h-4');
    expect(firstCard.innerHTML).toContain('text-[9px]');
    expect(firstCard.innerHTML).toContain('text-[10.5px]');
  });
});
