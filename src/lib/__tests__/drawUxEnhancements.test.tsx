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
import { get3DShapeSvgData } from '../../components/blocks/excaliself/renderers';
import { ExcalidrawCanvas } from '../../components/blocks/excaliself/ExcalidrawCanvas';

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
});
