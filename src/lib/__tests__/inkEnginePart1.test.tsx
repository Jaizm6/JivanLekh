import { describe, expect, it, vi } from 'vitest';
import {
  MAX_INK_MM,
  MIN_INK_MM,
  MM_TO_CSS_PX,
  PAGE_SIZE_PX,
  buildInkStrokeOutline,
  canvasPxToMm,
  clampCanvasDpr,
  clampInkMm,
  computeMinimapGeometry,
  computePinchTransform,
  drawExtendedPaperTemplate,
  drawPagedPaperFrame,
  hasRealPressureData,
  isExtendedPaperTemplate,
  isInkOutlineBrush,
  mmToCanvasPx,
  sanitizeExcaliPoint,
  shouldRejectPalmTouch,
  traceInkOutlineOnCanvas,
} from '../../components/blocks/excaliself/inkEngine';
import {
  sanitizeExcaliScene,
  type ExcaliElement,
  type ExcaliScene,
} from '../../components/blocks/excaliself/types';
import { drawPaperPattern } from '../../components/blocks/excaliself/renderers';
import {
  attachDrawerBackButtonListener,
  isDrawerGestureExcludedTarget,
} from '../../hooks/useDrawerSwipe';
import { parseCanvasPayload } from '../../components/blocks/CanvasBlock';

function makeMockCtx() {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    strokeRect: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    arc: vi.fn(),
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetY: 0,
  } as unknown as CanvasRenderingContext2D;
}

describe('INK-1 — Canvas and ink engine', () => {
  it('loads legacy scenes without INK-1 fields identically and preserves old {x,y} strokes', () => {
    const legacyRaw = {
      title: 'Old Sketch',
      viewport: { x: 12, y: -8, zoom: 1.25 },
      showGrid: true,
      snapToGrid: false,
      viewBackgroundColor: 'auto',
      paperPattern: 'dots',
      elements: [
        {
          id: 'old_stroke_1',
          type: 'freedraw',
          x: 40,
          y: 50,
          width: 120,
          height: 30,
          strokeColor: '#1e1e1e',
          backgroundColor: 'transparent',
          fillStyle: 'hachure',
          strokeWidth: 2,
          strokeStyle: 'solid',
          roughness: 1,
          opacity: 100,
          seed: 42,
          brushKind: 'fountain_pen',
          points: [
            { x: 0, y: 0 },
            { x: 20, y: 8 },
            { x: 55, y: 12 },
          ],
        },
      ],
    };

    const scene = sanitizeExcaliScene(legacyRaw);
    expect(scene.title).toBe('Old Sketch');
    expect(scene.pageMode).toBeUndefined();
    expect(scene.pages).toBeUndefined();
    expect(scene.elements).toHaveLength(1);
    expect(scene.elements[0].points).toEqual([
      { x: 0, y: 0 },
      { x: 20, y: 8 },
      { x: 55, y: 12 },
    ]);
    expect(hasRealPressureData(scene.elements[0].points!)).toBe(false);

    // Outline still renders smoothly via simulated velocity
    const outline = buildInkStrokeOutline(scene.elements[0].points!, 2, 'fountain_pen');
    expect(outline.length).toBeGreaterThan(4);
  });

  it('round-trips additive INK-1 scene, page, pressure, timestamp, audio and OCR fields', () => {
    const input: ExcaliScene = {
      title: 'Study Board',
      viewport: { x: 0, y: 0, zoom: 1 },
      showGrid: true,
      snapToGrid: false,
      viewBackgroundColor: 'auto',
      paperPattern: 'planner_daily',
      pageMode: 'paged',
      pageSize: 'a4',
      activePageId: 'page_2',
      minimapOpen: true,
      inputMode: 'stylus',
      pages: [
        { id: 'page_1', label: 'Page 1', paperPattern: 'dots', pageSize: 'a4' },
        { id: 'page_2', label: 'Page 2', paperPattern: 'meeting', pageSize: 'letter' },
      ],
      elements: [
        {
          id: 'el_pen',
          type: 'freedraw',
          x: 10,
          y: 20,
          width: 40,
          height: 15,
          strokeColor: '#1e1e1e',
          backgroundColor: 'transparent',
          fillStyle: 'hachure',
          strokeWidth: 3,
          strokeStyle: 'solid',
          roughness: 0,
          opacity: 100,
          seed: 9,
          brushKind: 'fountain_pen',
          pageId: 'page_2',
          audioId: 'aud_1',
          audioOffsetMs: 4250,
          ocrText: 'hello world',
          points: [
            { x: 0, y: 0, p: 0.25, t: 0 },
            { x: 18, y: 5, p: 0.85, t: 16 },
            { x: 40, y: 12, p: 0.4, t: 32 },
          ],
        },
      ],
    };

    const sanitized = sanitizeExcaliScene(JSON.parse(JSON.stringify(input)));
    expect(sanitized.paperPattern).toBe('planner_daily');
    expect(sanitized.pageMode).toBe('paged');
    expect(sanitized.pageSize).toBe('a4');
    expect(sanitized.activePageId).toBe('page_2');
    expect(sanitized.minimapOpen).toBe(true);
    expect(sanitized.inputMode).toBe('stylus');
    expect(sanitized.pages).toHaveLength(2);
    expect(sanitized.elements[0].pageId).toBe('page_2');
    expect(sanitized.elements[0].audioId).toBe('aud_1');
    expect(sanitized.elements[0].audioOffsetMs).toBe(4250);
    expect(sanitized.elements[0].ocrText).toBe('hello world');
    expect(sanitized.elements[0].points![1]).toEqual({ x: 18, y: 5, p: 0.85, t: 16 });
  });

  it('parses minimal New Ink / Draw Note canvas payload cleanly', () => {
    const raw = JSON.stringify({
      title: 'Jeevan Draw',
      visualMode: 'excaliself',
      excaliScene: {
        title: 'Jeevan Draw',
        viewport: { x: 0, y: 0, zoom: 1 },
        showGrid: true,
        snapToGrid: false,
        viewBackgroundColor: 'auto',
        paperPattern: 'dots',
        elements: [],
      },
      viewport: { x: 0, y: 0, zoom: 1 },
      showGrid: true,
      snapToGrid: false,
      items: [],
      edges: [],
    });
    const parsed = parseCanvasPayload(raw);
    expect(parsed.visualMode).toBe('excaliself');
    expect(parsed.excaliScene?.elements).toEqual([]);
    expect(parsed.excaliScene?.paperPattern).toBe('dots');
  });

  it('calibrates physical ink width between 0.2mm and 3.0mm', () => {
    expect(clampInkMm(0.05)).toBe(MIN_INK_MM);
    expect(clampInkMm(9.5)).toBe(MAX_INK_MM);
    expect(clampInkMm(0.6)).toBe(0.6);
    expect(mmToCanvasPx(1)).toBeCloseTo(MM_TO_CSS_PX, 3);
    expect(canvasPxToMm(mmToCanvasPx(1.8))).toBeCloseTo(1.8, 2);
  });

  it('sanitizes points and clamps pressure and timestamps', () => {
    expect(sanitizeExcaliPoint({ x: 12.3456, y: 7.891, p: 1.8, t: -5 })).toEqual({
      x: 12.3,
      y: 7.9,
      p: 1,
    });
    expect(sanitizeExcaliPoint({ x: 0, y: 0, p: -0.2, t: 14.7 })).toEqual({
      x: 0,
      y: 0,
      p: 0,
      t: 15,
    });
  });

  it('builds pressure-sensitive smooth ink outlines and traces them cleanly', () => {
    const lowPress = [
      { x: 0, y: 0, p: 0.1 },
      { x: 40, y: 0, p: 0.1 },
      { x: 80, y: 0, p: 0.1 },
    ];
    const highPress = [
      { x: 0, y: 0, p: 0.95 },
      { x: 40, y: 0, p: 0.95 },
      { x: 80, y: 0, p: 0.95 },
    ];
    expect(hasRealPressureData(lowPress)).toBe(true);
    const outLow = buildInkStrokeOutline(lowPress, 4, 'fountain_pen');
    const outHigh = buildInkStrokeOutline(highPress, 4, 'fountain_pen');
    const spanY = (pts: number[][]) => {
      const ys = pts.map((p) => p[1]);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(spanY(outHigh)).toBeGreaterThan(spanY(outLow));

    const ctx = makeMockCtx();
    traceInkOutlineOnCanvas(ctx, outHigh, 10, 20);
    expect(ctx.beginPath).toHaveBeenCalled();
    expect(ctx.quadraticCurveTo).toHaveBeenCalled();
    expect(ctx.closePath).toHaveBeenCalled();

    expect(isInkOutlineBrush('fountain_pen')).toBe(true);
    expect(isInkOutlineBrush('ballpoint')).toBe(true);
    expect(isInkOutlineBrush('watercolor')).toBe(false);
    expect(isInkOutlineBrush('eraser_paint')).toBe(false);
  });

  it('enforces palm rejection rules for auto, stylus, and touch input modes', () => {
    expect(shouldRejectPalmTouch('touch', 'stylus', false)).toBe(true);
    expect(shouldRejectPalmTouch('pen', 'stylus', true)).toBe(false);
    expect(shouldRejectPalmTouch('touch', 'auto', true)).toBe(true);
    expect(shouldRejectPalmTouch('touch', 'auto', false)).toBe(false);
    expect(shouldRejectPalmTouch('touch', 'touch', true)).toBe(false);
    expect(shouldRejectPalmTouch('mouse', 'stylus', false)).toBe(false);
  });

  it('caps DPR in Performance Lite mode', () => {
    expect(clampCanvasDpr(3, false)).toBe(2);
    expect(clampCanvasDpr(3, true)).toBe(1.5);
    expect(clampCanvasDpr(1, true)).toBe(1);
  });

  it('computes two-finger pinch-zoom and midpoint pan accurately', () => {
    const start = { midX: 200, midY: 150, dist: 100, vpX: 0, vpY: 0, zoom: 1 };
    const zoomedIn = computePinchTransform(start, 200, 150, 200);
    expect(zoomedIn.zoom).toBe(2);
    expect(zoomedIn.x).toBe(-200);
    expect(zoomedIn.y).toBe(-150);

    const clamped = computePinchTransform(start, 200, 150, 5000);
    expect(clamped.zoom).toBe(3);
  });

  it('renders extended templates (daily, weekly, meeting, music) and paged paper frames', () => {
    const templates = ['planner_daily', 'planner_weekly', 'meeting', 'music'] as const;
    for (const tpl of templates) {
      expect(isExtendedPaperTemplate(tpl)).toBe(true);
      const ctx = makeMockCtx();
      drawExtendedPaperTemplate(ctx, tpl, 800, 600, 0, 0, 1, false);
      expect(ctx.save).toHaveBeenCalled();
      expect(ctx.stroke).toHaveBeenCalled();
      expect(ctx.restore).toHaveBeenCalled();

      const ctx2 = makeMockCtx();
      drawPaperPattern(ctx2, tpl, 800, 600, 0, 0, 1, true);
      expect(ctx2.stroke).toHaveBeenCalled();
    }

    const frameCtx = makeMockCtx();
    drawPagedPaperFrame(frameCtx, 'a4', false);
    expect(frameCtx.fillRect).toHaveBeenCalledWith(0, 0, PAGE_SIZE_PX.a4.w, PAGE_SIZE_PX.a4.h);
  });

  it('computes minimap geometry containing both elements and viewport', () => {
    const els: ExcaliElement[] = [
      {
        id: 'e1',
        type: 'rectangle',
        x: 900,
        y: 600,
        width: 200,
        height: 100,
        strokeColor: '#000',
        backgroundColor: 'transparent',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: 1,
      },
    ];
    const geo = computeMinimapGeometry(els, { x: 0, y: 0, zoom: 1 }, 600, 400, 128, 88);
    expect(geo.worldW).toBeGreaterThan(1000);
    expect(geo.viewRect.w).toBeGreaterThan(0);
    expect(geo.viewRect.h).toBeGreaterThan(0);
  });

  it('excludes canvas from drawer swipe and handles Android Back via Capacitor listener', () => {
    const wrap = document.createElement('div');
    wrap.setAttribute('data-excalidraw', 'true');
    const cvs = document.createElement('canvas');
    wrap.appendChild(cvs);
    document.body.appendChild(wrap);
    expect(isDrawerGestureExcludedTarget(cvs, false)).toBe(true);
    wrap.remove();

    const captured: { cb: (() => void) | null } = { cb: null };
    const remove = vi.fn();
    const isActiveRef = { current: true };
    const onBack = vi.fn();
    const cleanup = attachDrawerBackButtonListener(isActiveRef, onBack, {
      addListener: (_evt, cb) => {
        captured.cb = cb;
        return { remove };
      },
    });
    expect(captured.cb).not.toBeNull();
    captured.cb?.();
    expect(onBack).toHaveBeenCalledTimes(1);
    cleanup();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
