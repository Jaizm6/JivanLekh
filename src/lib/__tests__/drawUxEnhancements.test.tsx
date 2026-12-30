// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeExcaliScene, type ExcaliElement } from '../../components/blocks/excaliself/types';
import {
  createDefaultInkBoxPreferences,
  sanitizeInkBoxPreferences,
} from '../../components/blocks/excaliself/penBoxConfig';
import { PenBoxToolSvg } from '../../components/blocks/excaliself/PenBoxIcons';
import { RulerQuickMenu } from '../../components/blocks/excaliself/RulerQuickMenu';
import { FloatingTextBar } from '../../components/blocks/excaliself/FloatingTextBar';
import { drawFreedrawBrush, get3DShapeSvgData } from '../../components/blocks/excaliself/renderers';
import { ExcalidrawCanvas } from '../../components/blocks/excaliself/ExcalidrawCanvas';
import { FloatingPenBox } from '../../components/blocks/excaliself/FloatingPenBox';
import { RulerOverlaySvg } from '../../components/blocks/excaliself/RulerOverlaySvg';
import {
  getRulerResizeHandleLocalPos,
  hitTestRulerResizeHandle,
} from '../../components/blocks/excaliself/rulerMath';
import { computeSlashMenuPlacement } from '../mobileKeyboard';

describe('Draw UX enhancements (compact dock, tape/3D shapes, ruler menu, text bar)', () => {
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

  it('sanitizes new 3D shapes, 9 tape patterns, tape draw modes, and text formatting fields', () => {
    const base = {
      x: 10,
      y: 20,
      width: 120,
      height: 80,
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      fillStyle: 'solid' as const,
      strokeWidth: 2,
      strokeStyle: 'solid' as const,
      roughness: 0 as const,
      opacity: 100,
      seed: 1,
    };

    const scene = sanitizeExcaliScene({
      title: 'UX Test',
      viewport: { x: 0, y: 0, zoom: 1 },
      showGrid: true,
      snapToGrid: false,
      viewBackgroundColor: 'auto',
      paperPattern: 'dots',
      elements: [
        { ...base, id: 'h1', type: 'hemisphere_top' },
        { ...base, id: 'h2', type: 'hemisphere_bottom' },
        { ...base, id: 's1', type: 'stacked_ovals' },
        {
          ...base,
          id: 't1',
          type: 'freedraw',
          brushKind: 'tape',
          tapePattern: 'checkered',
          tapeDrawMode: 'rectangle',
          tapeTransparent: true,
          points: [
            { x: 0, y: 0 },
            { x: 80, y: 24 },
          ],
        },
        {
          ...base,
          id: 'tx1',
          type: 'text',
          text: 'नमस्ते Hello',
          textBold: true,
          textItalic: true,
          textUnderline: true,
          lineHeight: 1.8,
        },
      ],
    });

    expect(scene.elements.map((e) => e.id)).toEqual(['h1', 'h2', 's1', 't1', 'tx1']);
    expect(scene.elements[0].type).toBe('hemisphere_top');
    expect(scene.elements[1].type).toBe('hemisphere_bottom');
    expect(scene.elements[2].type).toBe('stacked_ovals');
    expect(scene.elements[3].tapePattern).toBe('checkered');
    expect(scene.elements[3].tapeDrawMode).toBe('rectangle');
    expect(scene.elements[3].tapeTransparent).toBe(true);
    expect(scene.elements[4].textBold).toBe(true);
    expect(scene.elements[4].textItalic).toBe(true);
    expect(scene.elements[4].textUnderline).toBe(true);
    expect(scene.elements[4].lineHeight).toBeCloseTo(1.8, 1);

    for (const kind of ['hemisphere_top', 'hemisphere_bottom', 'stacked_ovals'] as const) {
      const data = get3DShapeSvgData(kind, { minX: 0, minY: 0, maxX: 120, maxY: 90, w: 120, h: 90 });
      expect(data.solidPaths.length).toBeGreaterThan(0);
      expect(data.dashedPaths.length).toBeGreaterThan(0);
    }
  });

  it('supports laser color/thickness, tape defaults, and new per-tool settings in penBoxConfig', () => {
    const defaults = createDefaultInkBoxPreferences();
    expect(defaults.perTool.laser.color).toBe('#ef4444');
    expect(defaults.perTool.laser.presetsMm).toEqual([0.8, 1.2, 1.6]);
    expect(defaults.perTool.tape.tapeDrawMode).toBe('rectangle');
    expect(defaults.perTool.tape.tapePattern).toBe('striped');
    expect(defaults.perTool.tape.tapeTransparent).toBe(false);

    const sanitized = sanitizeInkBoxPreferences({
      perTool: {
        pencil_hb: { pencilMode: 'rainbow', autoShape: true },
        highlighter: { highlighterTip: 'round', highlighterStraight: true },
        tape: { tapeDrawMode: 'line', tapePattern: 'ribbon', tapeTransparent: true },
      },
    });
    expect(sanitized.perTool.pencil_hb.pencilMode).toBe('rainbow');
    expect(sanitized.perTool.pencil_hb.autoShape).toBe(true);
    expect(sanitized.perTool.highlighter.highlighterTip).toBe('round');
    expect(sanitized.perTool.highlighter.highlighterStraight).toBe(true);
    expect(sanitized.perTool.tape.tapeDrawMode).toBe('line');
    expect(sanitized.perTool.tape.tapePattern).toBe('ribbon');
    expect(sanitized.perTool.tape.tapeTransparent).toBe(true);
  });

  it('renders live SVG previews for tape patterns, rainbow pencil, and round highlighter', () => {
    root = createRoot(host);
    act(() => {
      root!.render(
        <div>
          <PenBoxToolSvg toolId="tape" color="#60a5fa" tapePattern="checkered" />
          <PenBoxToolSvg toolId="pencil_hb" color="#1e1e1e" pencilMode="rainbow" />
          <PenBoxToolSvg toolId="highlighter" color="#facc15" highlighterTip="round" />
          <PenBoxToolSvg toolId="laser" color="#22c55e" />
        </div>
      );
    });
    const svgs = host.querySelectorAll('svg');
    expect(svgs).toHaveLength(4);
    expect(svgs[0].innerHTML).toContain('#60a5fa');
    expect(svgs[1].innerHTML).toContain('linearGradient');
    expect(svgs[2].innerHTML).toContain('#facc15');
    expect(svgs[3].innerHTML).toContain('#22c55e');
  });

  it('handles RulerQuickMenu angle dial, Set Angle modal, Hide/Show, Hide Digits, and Unit toggle', () => {
    const onSetAngle = vi.fn();
    const onToggleMeasureAngle = vi.fn();
    const onToggleHideRuler = vi.fn();
    const onToggleHideDigits = vi.fn();
    const onToggleUnit = vi.fn();
    const onTurnOff = vi.fn();
    const onCloseMenu = vi.fn();

    root = createRoot(host);
    act(() => {
      root!.render(
        <RulerQuickMenu
          angle={35}
          measuringAngle={false}
          hideDigits={false}
          unit="cm"
          hidden={false}
          menuOpen
          onToggleMenu={vi.fn()}
          onCloseMenu={onCloseMenu}
          onSetAngle={onSetAngle}
          onToggleMeasureAngle={onToggleMeasureAngle}
          onToggleHideRuler={onToggleHideRuler}
          onToggleHideDigits={onToggleHideDigits}
          onToggleUnit={onToggleUnit}
          onTurnOff={onTurnOff}
        />
      );
    });

    const dial = host.querySelector('[data-testid="ruler-angle-dial-btn"]') as HTMLButtonElement;
    expect(dial.textContent).toContain('35°');
    act(() => dial.click());
    expect(onToggleMeasureAngle).toHaveBeenCalledTimes(1);

    act(() => (host.querySelector('[data-testid="ruler-menu-toggle-digits"]') as HTMLButtonElement).click());
    expect(onToggleHideDigits).toHaveBeenCalledTimes(1);

    act(() => (host.querySelector('[data-testid="ruler-menu-toggle-unit"]') as HTMLButtonElement).click());
    expect(onToggleUnit).toHaveBeenCalledTimes(1);

    act(() => (host.querySelector('[data-testid="ruler-menu-hide"]') as HTMLButtonElement).click());
    expect(onToggleHideRuler).toHaveBeenCalledTimes(1);

    act(() => (host.querySelector('[data-testid="ruler-menu-set-angle"]') as HTMLButtonElement).click());
    const input = host.querySelector('[data-testid="ruler-angle-input"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input, '405');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => (host.querySelector('[data-testid="ruler-angle-confirm"]') as HTMLButtonElement).click());
    expect(onSetAngle).toHaveBeenCalledWith(45);
  });

  it('wires FloatingTextBar style popover, B/I/U, line spacing, fill, and Save as Sticker', () => {
    const textEl: ExcaliElement = {
      id: 'txt_1',
      type: 'text',
      x: 50,
      y: 60,
      width: 160,
      height: 36,
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      seed: 1,
      text: 'Test Note',
      fontSize: 18,
      fontFamily: 'hand',
      textAlign: 'left',
      lineHeight: 1.4,
    };
    const onUpdate = vi.fn();
    const onSaveAsSticker = vi.fn();

    root = createRoot(host);
    act(() => {
      root!.render(
        <FloatingTextBar
          element={textEl}
          isEditing={false}
          onUpdate={onUpdate}
          onDuplicate={vi.fn()}
          onCut={vi.fn()}
          onToggleLock={vi.fn()}
          onDelete={vi.fn()}
          onSaveAsSticker={onSaveAsSticker}
        />
      );
    });

    act(() => (host.querySelector('[data-testid="text-bar-style-btn"]') as HTMLButtonElement).click());
    expect(host.querySelector('[data-testid="text-style-popover"]')).not.toBeNull();

    act(() => (host.querySelector('button[aria-label="Bold"]') as HTMLButtonElement).click());
    expect(onUpdate).toHaveBeenCalledWith({ textBold: true });

    act(() => (host.querySelector('button[aria-label="Increase line spacing"]') as HTMLButtonElement).click());
    expect(onUpdate).toHaveBeenCalledWith({ lineHeight: 1.5 });

    act(() => (host.querySelector('button[aria-label="Text fill color"]') as HTMLButtonElement).click());
    act(() => (host.querySelector('button[aria-label="Fill color #fef9c3"]') as HTMLButtonElement).click());
    expect(onUpdate).toHaveBeenCalledWith({ backgroundColor: '#fef9c3' });

    act(() => (host.querySelector('[data-testid="text-bar-more-btn"]') as HTMLButtonElement).click());
    act(() => (host.querySelector('[data-testid="text-save-sticker"]') as HTMLButtonElement).click());
    expect(onSaveAsSticker).toHaveBeenCalledTimes(1);
  });

  it('does NOT insert a text box when double-clicking empty canvas in ExcalidrawCanvas', () => {
    const onChangeScene = vi.fn();
    root = createRoot(host);
    act(() => {
      root!.render(
        <ExcalidrawCanvas
          defaultFullscreen
          scene={{
            title: 'No DblClick Text',
            viewport: { x: 0, y: 0, zoom: 1 },
            showGrid: true,
            snapToGrid: false,
            viewBackgroundColor: 'auto',
            paperPattern: 'dots',
            elements: [],
          }}
          onChangeScene={onChangeScene}
        />
      );
    });

    const canvas = document.body.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas).not.toBeNull();
    act(() => {
      canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 200, clientY: 200 }));
    });
    expect(onChangeScene).not.toHaveBeenCalled();
    expect(document.body.querySelector('textarea')).toBeNull();
  });

  it('renders FloatingPenBox as a compact capsule with live tape preview matching mode and pattern', () => {
    const prefs = createDefaultInkBoxPreferences();
    prefs.activeToolId = 'tape';
    prefs.perTool.tape.tapePattern = 'striped';
    prefs.perTool.tape.tapeDrawMode = 'line';
    root = createRoot(host);
    act(() => {
      root!.render(
        <FloatingPenBox
          prefs={prefs}
          activeTool="tape"
          popoverOpen
          onChangePopoverOpen={vi.fn()}
          onChangePrefs={vi.fn()}
          onSelectPenTool={vi.fn()}
          containerRef={{ current: host }}
        />
      );
    });
    const dock = host.querySelector('[data-testid="floating-pen-box"]') as HTMLElement;
    expect(dock).not.toBeNull();
    expect(dock.className).toContain('rounded-[22px]');
    expect(dock.className).toContain('h-[46px]');
    const preview = host.querySelector('[data-testid="tape-live-preview"]') as HTMLElement;
    expect(preview).not.toBeNull();
    expect(preview.getAttribute('data-tape-mode')).toBe('line');
    expect(preview.getAttribute('data-tape-pattern')).toBe('striped');
    expect(preview.querySelector('pattern#jl-live-tape-pat-striped')).not.toBeNull();
  });

  it('draws tape with linear width scaling, rectangle revealed dashed outline, hollow ribbon, and pressure pencil', () => {
    const makeMockCtx = () => {
      const ctx = {
        save: vi.fn(),
        restore: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        quadraticCurveTo: vi.fn(),
        roundRect: vi.fn(),
        stroke: vi.fn(),
        fill: vi.fn(),
        fillRect: vi.fn(),
        setLineDash: vi.fn(),
        drawImage: vi.fn(),
        createPattern: vi.fn(() => ({ __pattern: true })),
        globalAlpha: 1,
        lineWidth: 1,
        lineCap: 'round',
        lineJoin: 'round',
        strokeStyle: '',
        fillStyle: '',
        globalCompositeOperation: 'source-over',
      };
      return ctx as unknown as CanvasRenderingContext2D;
    };

    const thinLineCtx = makeMockCtx();
    const baseTape: ExcaliElement = {
      id: 't_1',
      type: 'freedraw',
      x: 10,
      y: 20,
      width: 100,
      height: 10,
      strokeColor: '#60a5fa',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 3.7,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      seed: 1,
      brushKind: 'tape',
      tapePattern: 'striped',
      tapeDrawMode: 'line',
      points: [{ x: 0, y: 0 }, { x: 100, y: 0 }],
    };
    drawFreedrawBrush(thinLineCtx, baseTape, false);
    const thinWidth = (thinLineCtx as unknown as { lineWidth: number }).lineWidth;

    const thickLineCtx = makeMockCtx();
    drawFreedrawBrush(thickLineCtx, { ...baseTape, strokeWidth: 11 }, false);
    const thickWidth = (thickLineCtx as unknown as { lineWidth: number }).lineWidth;
    expect(thickWidth).toBeGreaterThan(thinWidth * 2);

    const revRectCtx = makeMockCtx();
    drawFreedrawBrush(
      revRectCtx,
      { ...baseTape, tapeDrawMode: 'rectangle', width: 120, height: 48, tapeRevealed: true },
      false
    );
    expect(revRectCtx.roundRect).toHaveBeenCalled();
    expect(revRectCtx.setLineDash).toHaveBeenCalledWith([6, 6]);

    const ribbonRectCtx = makeMockCtx();
    drawFreedrawBrush(
      ribbonRectCtx,
      { ...baseTape, tapeDrawMode: 'rectangle', tapePattern: 'ribbon', width: 120, height: 48 },
      false
    );
    expect(ribbonRectCtx.fill).not.toHaveBeenCalled();
    expect(ribbonRectCtx.stroke).toHaveBeenCalled();

    const pencilCtx = makeMockCtx();
    drawFreedrawBrush(
      pencilCtx,
      {
        ...baseTape,
        brushKind: 'pencil_hb',
        points: [
          { x: 0, y: 0, p: 0.2 },
          { x: 40, y: 12, p: 0.85 },
          { x: 80, y: 4, p: 0.4 },
        ],
      },
      false
    );
    expect(pencilCtx.stroke).toHaveBeenCalledTimes(2);
    expect(pencilCtx.fillRect).toHaveBeenCalled();
  });

  it('highlights straight ruler badge on snapped angles and repositions slash menu only when keyboard is open', () => {
    root = createRoot(host);
    act(() => {
      root!.render(
        <svg>
          <RulerOverlaySvg mode="straight" cx={200} cy={200} angle={45} radius={100} />
        </svg>
      );
    });
    const badge45 = host.querySelector('circle') as SVGCircleElement;
    expect(badge45.getAttribute('fill')).toContain('217, 119, 6');

    act(() => {
      root!.render(
        <svg>
          <RulerOverlaySvg mode="straight" cx={200} cy={200} angle={17} radius={100} />
        </svg>
      );
    });
    const badge17 = host.querySelector('circle') as SVGCircleElement;
    expect(badge17.getAttribute('fill')).toContain('255,255,255');

    const origInnerH = window.innerHeight;
    const origVV = window.visualViewport;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { height: 420, offsetTop: 0 },
    });
    const kbOpen = computeSlashMenuPlacement({
      rowTop: 340,
      rowBottom: 380,
      blockIndex: 0,
    });
    expect(kbOpen.placement).toBe('up');
    expect(kbOpen.maxHeight).toBeLessThanOrEqual(276);

    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: { height: 800, offsetTop: 0 },
    });
    const kbClosed = computeSlashMenuPlacement({
      rowTop: 340,
      rowBottom: 380,
      blockIndex: 0,
    });
    expect(kbClosed.placement).toBe('down');

    Object.defineProperty(window, 'innerHeight', { configurable: true, value: origInnerH });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: origVV });
  });

  it('aligns straight ruler height to math edge, exposes resize handles on scalable rulers, and guards eraser long-press double-fire', () => {
    expect(getRulerResizeHandleLocalPos('circle_stencil', 160)).toEqual({ x: 160, y: 0 });
    expect(getRulerResizeHandleLocalPos('ellipse_template', 100)).toEqual({ x: 0, y: 56 });
    expect(getRulerResizeHandleLocalPos('protractor', 120)).toEqual({ x: 0, y: -120 });
    expect(
      hitTestRulerResizeHandle(
        { x: 360, y: 200 },
        { mode: 'circle_stencil', cx: 200, cy: 200, angle: 0, radius: 160 },
        1
      )
    ).toBe(true);

    root = createRoot(host);
    act(() => {
      root!.render(
        <svg>
          <RulerOverlaySvg mode="straight" cx={200} cy={200} angle={0} radius={160} />
        </svg>
      );
    });
    const straightRect = host.querySelector('rect') as SVGRectElement;
    expect(straightRect.getAttribute('y')).toBe('-18');
    expect(straightRect.getAttribute('height')).toBe('36');

    act(() => {
      root!.render(
        <svg>
          <RulerOverlaySvg mode="circle_stencil" cx={200} cy={200} angle={0} radius={160} />
        </svg>
      );
    });
    expect(host.querySelector('[data-testid="ruler-resize-handle"]')).not.toBeNull();

    vi.useFakeTimers();
    const onOpenToolOptions = vi.fn();
    const prefs = createDefaultInkBoxPreferences();
    act(() => {
      root!.render(
        <FloatingPenBox
          prefs={prefs}
          activeTool="eraser"
          popoverOpen={false}
          onChangePopoverOpen={vi.fn()}
          onChangePrefs={vi.fn()}
          onSelectPenTool={vi.fn()}
          onOpenToolOptions={onOpenToolOptions}
          containerRef={{ current: host }}
        />
      );
    });
    const eraserBtn = host.querySelector('[data-testid="pen-box-tool-eraser"]') as HTMLButtonElement;
    act(() => {
      eraserBtn.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      vi.advanceTimersByTime(450);
      eraserBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    expect(onOpenToolOptions).toHaveBeenCalledTimes(1);
    expect(onOpenToolOptions).toHaveBeenCalledWith('eraser', true);
    vi.useRealTimers();
  });

  it('keeps floating-top-toolbar vertically locked, moves Undo/Redo to header, swaps duplicate Hand icon, and highlights only Bucket', () => {
    const onChangeScene = vi.fn();
    root = createRoot(host);
    act(() => {
      root!.render(
        <ExcalidrawCanvas
          defaultFullscreen
          scene={{
            title: 'Toolbar Fixes',
            viewport: { x: 0, y: 0, zoom: 1 },
            showGrid: true,
            snapToGrid: false,
            viewBackgroundColor: 'auto',
            paperPattern: 'dots',
            elements: [],
          }}
          onChangeScene={onChangeScene}
        />
      );
    });

    const topBar = document.body.querySelector('[data-testid="floating-top-toolbar"]') as HTMLElement;
    expect(topBar).not.toBeNull();
    expect(topBar.className).toContain('h-[44px]');
    expect(topBar.className).toContain('overflow-hidden');

    const innerScroller = topBar.firstElementChild as HTMLElement;
    expect(innerScroller.className).toContain('overflow-y-hidden');
    expect(innerScroller.className).toContain('touch-pan-x');
    topBar.querySelectorAll('button').forEach((btn) => {
      expect(btn.className).not.toContain('-my-1');
    });

    // Undo/Redo sit in the fullscreen header, outside floating-top-toolbar
    const undoBtn = document.body.querySelector('button[aria-label="Undo"]') as HTMLButtonElement;
    const redoBtn = document.body.querySelector('button[aria-label="Redo"]') as HTMLButtonElement;
    expect(undoBtn).not.toBeNull();
    expect(redoBtn).not.toBeNull();
    expect(topBar.contains(undoBtn)).toBe(false);
    expect(topBar.contains(redoBtn)).toBe(false);

    // Selecting Fill Bucket must highlight ONLY Bucket (not Brush or Color Tools)
    const bucketBtn = document.body.querySelector('[data-testid="toolbar-bucket-btn"]') as HTMLButtonElement;
    const brushBtn = topBar.querySelector('button[aria-label="Brush settings"]') as HTMLButtonElement;
    const colorToolsBtn = topBar.querySelector('button[aria-label="Color Tools"]') as HTMLButtonElement;
    act(() => {
      bucketBtn.click();
    });
    expect(bucketBtn.getAttribute('aria-pressed')).toBe('true');
    expect(brushBtn.getAttribute('aria-pressed')).toBe('false');
    expect(colorToolsBtn.getAttribute('aria-pressed')).toBe('false');

    // Opening Bucket options shows the unified Color & Fill Bucket panel
    const bucketOptsBtn = document.body.querySelector('[data-testid="toolbar-bucket-options-btn"]') as HTMLButtonElement;
    act(() => {
      bucketOptsBtn.click();
    });
    expect(document.body.textContent).toContain('Color & Fill Bucket');
    expect(document.body.querySelector('button[aria-label="Color #e03131"]')).not.toBeNull();

    // Pan tool remains accessible via More menu
    const moreBtn = document.body.querySelector('button[aria-label="Jeevan Draw options"]') as HTMLButtonElement;
    act(() => {
      moreBtn.click();
    });
    expect(document.body.textContent).toContain('Pan Canvas (H / Space)');
  });

  it('aligns chevron and dotted freedraw tape patterns along the stroke tangent using offscreen canvas rotation', () => {
    const offCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      rect: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      closePath: vi.fn(),
      globalAlpha: 1,
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      strokeStyle: '',
      fillStyle: '',
      globalCompositeOperation: 'source-over',
    };
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string, options?: ElementCreationOptions) => {
      const el = origCreateElement(tag, options);
      if (tag.toLowerCase() === 'canvas') {
        vi.spyOn(el as HTMLCanvasElement, 'getContext').mockReturnValue(offCtx as unknown as CanvasRenderingContext2D);
      }
      return el;
    });

    const mainCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      drawImage: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      setLineDash: vi.fn(),
      globalAlpha: 1,
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      strokeStyle: '',
      fillStyle: '',
      globalCompositeOperation: 'source-over',
    } as unknown as CanvasRenderingContext2D;

    const baseTape: ExcaliElement = {
      id: 't_spine',
      type: 'freedraw',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      strokeColor: '#3b82f6',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 8,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      seed: 1,
      brushKind: 'tape',
      tapePattern: 'chevron',
      tapeDrawMode: 'line',
      points: [
        { x: 0, y: 0 },
        { x: 40, y: 40 },
        { x: 80, y: 90 },
      ],
    };

    drawFreedrawBrush(mainCtx, baseTape, false);
    expect(offCtx.rotate).toHaveBeenCalled();
    expect(mainCtx.drawImage).toHaveBeenCalled();

    offCtx.arc.mockClear();
    drawFreedrawBrush(mainCtx, { ...baseTape, tapePattern: 'dotted' }, false);
    expect(offCtx.arc).toHaveBeenCalled();
  });
});

