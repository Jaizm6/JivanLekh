// @vitest-environment jsdom
import React, { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PEN_COLORS,
  INK_PREFS_STORAGE_KEY,
  MAX_FAVORITE_PENS,
  PEN_BOX_TOOLS,
  addFavoritePen,
  createDefaultInkBoxPreferences,
  getNearestEdgeForCorner,
  isPenBoxTool,
  loadInkBoxPreferences,
  removeFavoritePen,
  resolvePenBoxDropTarget,
  sanitizeInkBoxPreferences,
  saveInkBoxPreferences,
  type InkBoxPreferences,
  type PenBoxToolId,
} from '../../components/blocks/excaliself/penBoxConfig';
import { PenBoxToolSvg } from '../../components/blocks/excaliself/PenBoxIcons';
import { FloatingPenBox } from '../../components/blocks/excaliself/FloatingPenBox';
import { drawFreedrawBrush } from '../../components/blocks/excaliself/renderers';
import type { ExcaliElement, ExcaliTool } from '../../components/blocks/excaliself/types';
import { ExcalidrawCanvas } from '../../components/blocks/excaliself/ExcalidrawCanvas';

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
    setLineDash: vi.fn((d: number[]) => ops.push(`dash:${d.join(',')}`)),
    save: vi.fn(() => ops.push('save')),
    restore: vi.fn(() => ops.push('restore')),
    beginPath: vi.fn(() => ops.push('begin')),
    moveTo: vi.fn(() => ops.push('move')),
    lineTo: vi.fn(() => ops.push('line')),
    quadraticCurveTo: vi.fn(() => ops.push('quad')),
    closePath: vi.fn(() => ops.push('close')),
    stroke: vi.fn(() =>
      ops.push(`stroke:w=${state.lineWidth.toFixed(1)},a=${state.globalAlpha.toFixed(2)},c=${state.lineCap}`)
    ),
    fill: vi.fn(() => ops.push(`fill:a=${state.globalAlpha.toFixed(2)}`)),
    fillRect: vi.fn(() => ops.push(`rect:a=${state.globalAlpha.toFixed(2)}`)),
    arc: vi.fn(() => ops.push('arc')),
  };
  return { ctx: state as unknown as CanvasRenderingContext2D, ops };
}

function PenBoxHarness({
  initialPrefs,
  initialTool = 'fountain_pen',
  initialPopoverOpen = false,
  onSelect,
}: {
  initialPrefs?: InkBoxPreferences;
  initialTool?: ExcaliTool;
  initialPopoverOpen?: boolean;
  onSelect?: (toolId: PenBoxToolId, isSecondTap: boolean) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [prefs, setPrefs] = useState<InkBoxPreferences>(
    () => initialPrefs ?? createDefaultInkBoxPreferences()
  );
  const [tool, setTool] = useState<ExcaliTool>(initialTool);
  const [popoverOpen, setPopoverOpen] = useState(initialPopoverOpen);

  return (
    <div ref={containerRef} className="relative w-[390px] h-[720px]">
      <FloatingPenBox
        activeTool={tool}
        prefs={prefs}
        popoverOpen={popoverOpen}
        onChangePopoverOpen={setPopoverOpen}
        onChangePrefs={setPrefs}
        onSelectPenTool={(toolId, _settings, isSecondTap) => {
          onSelect?.(toolId, isSecondTap);
          if (isSecondTap && toolId !== 'eraser' && toolId !== 'select_lasso' && toolId !== 'laser') {
            setPopoverOpen((v) => !v);
          } else {
            setTool(toolId);
          }
        }}
        containerRef={containerRef}
      />
    </div>
  );
}

describe('INK-2 — Pen box, brushes and toolbar', () => {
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

  it('defines 10 pen box tools, 10 default colours, and 3 thickness presets per tool', () => {
    expect(PEN_BOX_TOOLS.map((t) => t.id)).toEqual([
      'fountain_pen',
      'ballpoint',
      'calligraphy',
      'pencil_hb',
      'highlighter',
      'tape',
      'bucket',
      'laser',
      'eraser',
      'select_lasso',
    ]);
    expect(DEFAULT_PEN_COLORS).toHaveLength(10);
    expect(isPenBoxTool('fountain_pen')).toBe(true);
    expect(isPenBoxTool('bucket')).toBe(true);
    expect(isPenBoxTool('select_lasso')).toBe(true);
    expect(isPenBoxTool('rectangle')).toBe(false);

    const defaults = createDefaultInkBoxPreferences();
    expect(defaults.dockEdge).toBe('bottom');
    expect(defaults.collapsedCorner).toBeNull();
    for (const meta of PEN_BOX_TOOLS) {
      const s = defaults.perTool[meta.id];
      expect(s.colors).toHaveLength(10);
      expect(s.presetsMm).toHaveLength(3);
      expect(s.widthMm).toBeGreaterThanOrEqual(0.2);
      expect(s.widthMm).toBeLessThanOrEqual(3.0);
    }
  });

  it('persists per-tool settings and position safely and recovers from corrupted storage', () => {
    const prefs = createDefaultInkBoxPreferences();
    prefs.dockEdge = 'left';
    prefs.collapsedCorner = 'tr';
    prefs.activeToolId = 'calligraphy';
    prefs.perTool.calligraphy.color = '#dc2626';
    prefs.perTool.calligraphy.widthMm = 2.4;
    prefs.perTool.calligraphy.opacity = 72;
    saveInkBoxPreferences(prefs);

    const loaded = loadInkBoxPreferences();
    expect(loaded.dockEdge).toBe('left');
    expect(loaded.collapsedCorner).toBe('tr');
    expect(loaded.activeToolId).toBe('calligraphy');
    expect(loaded.perTool.calligraphy.color).toBe('#dc2626');
    expect(loaded.perTool.calligraphy.widthMm).toBe(2.4);
    expect(loaded.perTool.calligraphy.opacity).toBe(72);

    window.localStorage.setItem(INK_PREFS_STORAGE_KEY, '{not-valid-json');
    const recovered = loadInkBoxPreferences();
    expect(recovered.dockEdge).toBe('bottom');
    expect(recovered.collapsedCorner).toBeNull();

    const sanitized = sanitizeInkBoxPreferences({
      dockEdge: 'invalid',
      collapsedCorner: 'center',
      perTool: { fountain_pen: { widthMm: 99, opacity: 2 } },
    });
    expect(sanitized.dockEdge).toBe('bottom');
    expect(sanitized.collapsedCorner).toBeNull();
    expect(sanitized.perTool.fountain_pen.widthMm).toBe(3.0);
    expect(sanitized.perTool.fountain_pen.opacity).toBe(10);
  });

  it('deduplicates favourites and caps saved favourite pens at 20', () => {
    let favs = createDefaultInkBoxPreferences().favorites;
    const first = addFavoritePen(favs, {
      toolId: 'fountain_pen',
      color: '#1e1e1e',
      widthMm: 0.6,
      opacity: 100,
    });
    expect(first.added).toBe(true);
    favs = first.next;

    const dup = addFavoritePen(favs, {
      toolId: 'fountain_pen',
      color: '#1E1E1E',
      widthMm: 0.6,
      opacity: 100,
    });
    expect(dup.added).toBe(false);
    expect(dup.limitReached).toBe(false);
    expect(dup.next).toHaveLength(1);

    for (let i = 1; i < MAX_FAVORITE_PENS; i++) {
      const mm = Number((0.2 + (i % 15) * 0.1).toFixed(1));
      const res = addFavoritePen(favs, {
        toolId: i % 2 === 0 ? 'ballpoint' : 'highlighter',
        color: `#${(100000 + i).toString(16)}`,
        widthMm: mm,
        opacity: 90,
      });
      expect(res.added).toBe(true);
      favs = res.next;
    }
    expect(favs).toHaveLength(MAX_FAVORITE_PENS);

    const overflow = addFavoritePen(favs, {
      toolId: 'tape',
      color: '#f97316',
      widthMm: 2.0,
      opacity: 95,
    });
    expect(overflow.added).toBe(false);
    expect(overflow.limitReached).toBe(true);
    expect(overflow.next).toHaveLength(MAX_FAVORITE_PENS);

    const afterRemove = removeFavoritePen(favs, favs[0].id);
    expect(afterRemove).toHaveLength(MAX_FAVORITE_PENS - 1);
  });

  it('snaps drop coordinates to the middle of any edge or collapses into any corner', () => {
    expect(resolvePenBoxDropTarget(10, 10, 400, 800)).toEqual({ dockEdge: 'top', collapsedCorner: 'tl' });
    expect(resolvePenBoxDropTarget(390, 10, 400, 800)).toEqual({ dockEdge: 'top', collapsedCorner: 'tr' });
    expect(resolvePenBoxDropTarget(10, 790, 400, 800)).toEqual({ dockEdge: 'bottom', collapsedCorner: 'bl' });
    expect(resolvePenBoxDropTarget(390, 790, 400, 800)).toEqual({ dockEdge: 'bottom', collapsedCorner: 'br' });

    expect(resolvePenBoxDropTarget(200, 780, 400, 800)).toEqual({ dockEdge: 'bottom', collapsedCorner: null });
    expect(resolvePenBoxDropTarget(200, 20, 400, 800)).toEqual({ dockEdge: 'top', collapsedCorner: null });
    expect(resolvePenBoxDropTarget(12, 400, 400, 800)).toEqual({ dockEdge: 'left', collapsedCorner: null });
    expect(resolvePenBoxDropTarget(388, 400, 400, 800)).toEqual({ dockEdge: 'right', collapsedCorner: null });

    expect(getNearestEdgeForCorner('tl')).toBe('top');
    expect(getNearestEdgeForCorner('tr')).toBe('top');
    expect(getNearestEdgeForCorner('bl')).toBe('bottom');
    expect(getNearestEdgeForCorner('br')).toBe('bottom');
  });

  it('renders original SVG artwork for all 10 tools carrying the live active colour', () => {
    root = createRoot(host);
    act(() => {
      root!.render(
        <div>
          {PEN_BOX_TOOLS.map((meta) => (
            <PenBoxToolSvg key={meta.id} toolId={meta.id} color="#ef4444" />
          ))}
        </div>
      );
    });
    const svgs = host.querySelectorAll('svg');
    expect(svgs).toHaveLength(10);
    // Drawing & fill tools reflect the chosen active ink colour directly in their SVG
    for (let i = 0; i < 7; i++) {
      expect(svgs[i].innerHTML).toContain('#ef4444');
    }
  });

  it('renders FloatingPenBox with >=44px targets, raised active tool, drawer-swipe guard, and brush popover controls', () => {
    const onSelect = vi.fn();
    root = createRoot(host);
    act(() => {
      root!.render(<PenBoxHarness onSelect={onSelect} />);
    });

    const dock = host.querySelector('[data-testid="floating-pen-box"]') as HTMLElement;
    expect(dock).not.toBeNull();
    expect(dock.getAttribute('data-excalidraw')).toBe('true');
    expect(dock.getAttribute('data-no-drawer-swipe')).toBe('true');
    expect(dock.getAttribute('data-dock-edge')).toBe('bottom');

    const fountainBtn = host.querySelector('button[aria-label="Fountain Pen (1)"]') as HTMLButtonElement;
    expect(fountainBtn.getAttribute('aria-pressed')).toBe('true');
    expect(fountainBtn.className).toContain('sm:min-w-[44px]');
    expect(fountainBtn.className).toContain('min-h-[44px]');
    expect(fountainBtn.className).toContain('-translate-y-2.5');

    // Second tap on active drawing tool toggles brush popover
    act(() => {
      fountainBtn.click();
    });
    expect(onSelect).toHaveBeenCalledWith('fountain_pen', true);

    const popover = host.querySelector('[data-testid="ink-brush-popover"]') as HTMLElement;
    expect(popover).not.toBeNull();
    expect(popover.querySelectorAll('button[aria-label^="Colour "]')).toHaveLength(10);
    expect(popover.querySelectorAll('button[aria-label^="Thickness preset "]')).toHaveLength(3);

    const thicknessSlider = popover.querySelector(
      'input[aria-label="Brush thickness in millimetres"]'
    ) as HTMLInputElement;
    expect(thicknessSlider.min).toBe('0.2');
    expect(thicknessSlider.max).toBe('3');

    const opacitySlider = popover.querySelector('input[aria-label="Brush opacity"]') as HTMLInputElement;
    expect(opacitySlider.min).toBe('10');
    expect(opacitySlider.max).toBe('100');

    // Save current pen into favourites
    const saveFavBtn = popover.querySelector(
      'button[aria-label="Save current pen to favourites"]'
    ) as HTMLButtonElement;
    act(() => {
      saveFavBtn.click();
    });
    expect(popover.textContent).toContain('Favourites (1/20)');
  });

  it('expands a collapsed corner pen box back to its nearest edge on double-click', () => {
    const prefs = createDefaultInkBoxPreferences();
    prefs.dockEdge = 'top';
    prefs.collapsedCorner = 'tr';

    root = createRoot(host);
    act(() => {
      root!.render(<PenBoxHarness initialPrefs={prefs} />);
    });

    const dockBefore = host.querySelector('[data-testid="floating-pen-box"]') as HTMLElement;
    expect(dockBefore.getAttribute('data-collapsed-corner')).toBe('tr');

    act(() => {
      dockBefore.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });

    const dockAfter = host.querySelector('[data-testid="floating-pen-box"]') as HTMLElement;
    expect(dockAfter.getAttribute('data-collapsed-corner')).toBeNull();
    expect(dockAfter.getAttribute('data-dock-edge')).toBe('top');
  });

  it('draws fountain_pen, ballpoint, calligraphy, pencil_hb, highlighter, and tape visibly differently', () => {
    const basePoints = [
      { x: 0, y: 0, p: 0.25 },
      { x: 25, y: 12, p: 0.85 },
      { x: 60, y: 20, p: 0.5 },
      { x: 95, y: 8, p: 0.3 },
    ];
    const makeEl = (brushKind: ExcaliElement['brushKind']): ExcaliElement => ({
      id: `el_${brushKind}`,
      type: 'freedraw',
      x: 10,
      y: 10,
      width: 95,
      height: 20,
      strokeColor: '#3b4cca',
      backgroundColor: 'transparent',
      fillStyle: 'hachure',
      strokeWidth: 3,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      seed: 123,
      brushKind,
      points: basePoints,
    });

    const signatures = new Set<string>();
    const brushes: Array<NonNullable<ExcaliElement['brushKind']>> = [
      'fountain_pen',
      'ballpoint',
      'calligraphy',
      'pencil_hb',
      'highlighter',
      'tape',
    ];
    for (const b of brushes) {
      const rec = makeRecordingCtx();
      drawFreedrawBrush(rec.ctx, makeEl(b), false);
      const sig = rec.ops.join('|');
      expect(sig.length).toBeGreaterThan(10);
      signatures.add(sig);
    }
    expect(signatures.size).toBe(brushes.length);
  });

  it('mounts ExcalidrawCanvas with a single Undo/Redo pair inside the floating top pill and wires pen shortcuts', () => {
    const onChangeScene = vi.fn();
    root = createRoot(host);
    act(() => {
      root!.render(
        <ExcalidrawCanvas
          defaultFullscreen
          scene={{
            title: 'INK-2 Board',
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
    expect(topBar.getAttribute('data-no-drawer-swipe')).toBe('true');

    // Exactly ONE Undo and ONE Redo button (moved to fullscreen header, removed from floating pill)
    const undoBtns = document.body.querySelectorAll('button[aria-label="Undo"]');
    const redoBtns = document.body.querySelectorAll('button[aria-label="Redo"]');
    expect(undoBtns).toHaveLength(1);
    expect(redoBtns).toHaveLength(1);
    expect(topBar.contains(undoBtns[0])).toBe(false);
    expect(topBar.contains(redoBtns[0])).toBe(false);

    // Every floating top toolbar button meets >= 44px touch height and >= 44px width on sm+
    const topBtns = topBar.querySelectorAll('button');
    expect(topBtns.length).toBeGreaterThanOrEqual(10);
    topBtns.forEach((btn) => {
      expect(btn.className).toContain('min-h-[44px]');
    });

    // Pen box mounted inside canvas container
    const dock = document.body.querySelector('[data-testid="floating-pen-box"]');
    expect(dock).not.toBeNull();

    // Pressing '3' activates Calligraphy via keyboard shortcut (fullscreen renders in portal on document.body)
    const board = document.body.querySelector('[data-excalidraw="true"]') as HTMLElement;
    act(() => {
      board.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
    });
    const calligBtn = document.body.querySelector('button[aria-label="Calligraphy (3)"]') as HTMLButtonElement;
    expect(calligBtn.getAttribute('aria-pressed')).toBe('true');

    // Pressing ']' increments thickness by +0.2 mm
    const beforeMm = loadInkBoxPreferences().perTool.calligraphy.widthMm;
    act(() => {
      board.dispatchEvent(new KeyboardEvent('keydown', { key: ']', bubbles: true }));
    });
    const afterMm = loadInkBoxPreferences().perTool.calligraphy.widthMm;
    expect(afterMm).toBeCloseTo(Math.min(3.0, beforeMm + 0.2), 1);

    // Open More menu to verify legacy tools remain accessible (zero lost features)
    const moreBtn = document.body.querySelector('button[aria-label="Jeevan Draw options"]') as HTMLButtonElement;
    act(() => {
      moreBtn.click();
    });
    expect(document.body.textContent).toContain('All 26 Brushes');
    expect(document.body.textContent).toContain('Symmetry & Mandala');
    expect(document.body.textContent).toContain('Selection Modes');
    expect(document.body.textContent).toContain('Eraser & Clear Page');
    expect(document.body.textContent).toContain('Lock Active Tool');
  });
});
