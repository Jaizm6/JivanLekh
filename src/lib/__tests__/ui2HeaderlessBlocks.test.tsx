// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasBlock } from '../../components/blocks/CanvasBlock';
import { ExcalidrawCanvas } from '../../components/blocks/excaliself/ExcalidrawCanvas';
import { createDefaultExcaliScene } from '../../components/blocks/excaliself/types';
import { SketchpadBlock, type SketchStroke } from '../../components/blocks/SketchpadBlock';
import { ChartBlock } from '../../components/blocks/ChartBlock';
import { MindMapBlock } from '../../components/blocks/MindMapBlock';
import { NetworkTopologyBlock } from '../../components/blocks/NetworkTopologyBlock';
import { MermaidDiagramBlock } from '../../components/blocks/RichEmbedBlocks';
import {
  computePreviewBoxFit,
  isDefaultDrawTitle,
  PREVIEW_MAX_HEIGHT_PX,
  PREVIEW_MIN_HEIGHT_PX,
} from '../../components/blocks/InlineBlockChrome';

function StatefulStr({
  initial,
  render,
}: {
  initial: string;
  render: (val: string, setVal: (next: string) => void) => React.ReactNode;
}) {
  const [val, setVal] = useState(initial);
  return <>{render(val, setVal)}</>;
}

describe('UI-2 — Headerless Drawing & Diagram Blocks', () => {
  let host: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    host.remove();
  });

  it('1. recognizes both "Sketch & Paint" and "Paint & Sketch" and all built-in defaults in isDefaultDrawTitle', () => {
    expect(isDefaultDrawTitle('')).toBe(true);
    expect(isDefaultDrawTitle('Jeevan Draw')).toBe(true);
    expect(isDefaultDrawTitle('Jeevan Draw · Sketch & Paint')).toBe(true);
    expect(isDefaultDrawTitle('Jeevan Draw · Paint & Sketch')).toBe(true);
    expect(isDefaultDrawTitle('Jeevan Draw · Mind Map')).toBe(true);
    expect(isDefaultDrawTitle('Visual Studio')).toBe(true);
    expect(isDefaultDrawTitle('Quarterly Architecture')).toBe(false);
    expect(isDefaultDrawTitle('Physics Notes')).toBe(false);
  });

  it('2. removes inline header rows and floats icon-only 44px controls (no "Zen" text) on all 6 blocks', () => {
    const drawScene = createDefaultExcaliScene();
    drawScene.title = 'Jeevan Draw · Sketch & Paint';

    const blocks = [
      {
        name: 'ExcalidrawCanvas',
        node: <ExcalidrawCanvas scene={drawScene} readOnly onChangeScene={vi.fn()} />,
      },
      {
        name: 'SketchpadBlock',
        node: <SketchpadBlock strokes={[]} readOnly onChange={vi.fn()} />,
      },
      {
        name: 'ChartBlock',
        node: <ChartBlock rawPayload="" readOnly onChangePayload={vi.fn()} />,
      },
      {
        name: 'MindMapBlock',
        node: <MindMapBlock rawPayload="" readOnly onChangePayload={vi.fn()} />,
      },
      {
        name: 'NetworkTopologyBlock',
        node: <NetworkTopologyBlock rawPayload="" readOnly onChangePayload={vi.fn()} />,
      },
      {
        name: 'MermaidDiagramBlock',
        node: <MermaidDiagramBlock rawPayload={'graph LR\nA-->B'} readOnly onChangePayload={vi.fn()} />,
      },
    ];

    for (const blk of blocks) {
      act(() => {
        root!.render(blk.node);
      });

      // No inline header row with border-b
      expect(
        host.querySelector('.jl-box-header-compact'),
        `${blk.name} must not render an inline header row`
      ).toBeNull();

      // Default name must never be shown inline
      expect(
        host.querySelector('[data-testid="inline-block-title"]'),
        `${blk.name} must not show a default title badge`
      ).toBeNull();
      expect(host.textContent || '').not.toContain('Jeevan Draw · Sketch & Paint');
      expect(host.textContent || '').not.toContain('Jeevan Draw · Paint & Sketch');

      // Floating corner controls with no "Zen" text and >= 44px touch targets
      const controls = host.querySelector('[data-testid="inline-floating-controls"]') as HTMLElement;
      expect(controls, `${blk.name} missing floating controls`).not.toBeNull();
      expect(controls.className).toContain('jl-inline-block-controls');
      expect(controls.className).toContain('jl-print-hide');
      expect(controls.className).toContain('absolute');
      expect(controls.className).toContain('top-0');
      expect(controls.className).toContain('right-0');

      const zenBtn = controls.querySelector('[data-testid="block-zen-btn"]') as HTMLButtonElement;
      const editBtn = controls.querySelector('[data-testid="block-edit-fullscreen-btn"]') as HTMLButtonElement;
      expect(zenBtn).not.toBeNull();
      expect(editBtn).not.toBeNull();
      expect((zenBtn.textContent || '').trim()).toBe('');
      expect(zenBtn.className).toContain('min-w-[44px]');
      expect(zenBtn.className).toContain('min-h-[44px]');
      expect(editBtn.className).toContain('min-w-[44px]');
      expect(editBtn.className).toContain('min-h-[44px]');

      // Note-mode lock & pan-y scrolling stay intact
      const lock = host.querySelector('[data-canvas-preview-lock="true"]') as HTMLElement;
      expect(lock, `${blk.name} must keep CanvasPreviewLock`).not.toBeNull();
      expect(lock.style.touchAction).toBe('pan-y');
    }
  });

  it('3. CanvasBlock fast preview hides "Jeevan Draw · Sketch & Paint" and shows only user-typed titles', () => {
    const baseScene = createDefaultExcaliScene();
    baseScene.elements = [
      {
        id: 'el1',
        type: 'rectangle',
        x: 10,
        y: 10,
        width: 100,
        height: 60,
        strokeColor: '#000',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 1,
      },
    ];
    baseScene.previewDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const defaultPayload = JSON.stringify({
      visualMode: 'excaliself',
      title: 'Jeevan Draw · Sketch & Paint',
      excaliScene: { ...baseScene, title: 'Jeevan Draw · Sketch & Paint' },
    });

    act(() => {
      root!.render(<CanvasBlock rawPayload={defaultPayload} readOnly onChangePayload={vi.fn()} />);
    });
    expect(host.querySelector('[data-testid="canvas-fast-preview"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="inline-block-title"]')).toBeNull();
    expect(host.textContent || '').not.toContain('Jeevan Draw');
    expect(host.querySelector('[data-testid="block-zen-btn"]')?.textContent?.trim()).toBe('');

    const customPayload = JSON.stringify({
      visualMode: 'excaliself',
      title: 'My Circuit Plan',
      excaliScene: { ...baseScene, title: 'My Circuit Plan' },
    });
    act(() => {
      root!.render(<CanvasBlock key="custom" rawPayload={customPayload} readOnly onChangePayload={vi.fn()} />);
    });
    expect(host.querySelector('[data-testid="inline-block-title"]')?.textContent).toBe('My Circuit Plan');
  });

  it('4. shows user-typed custom title as floating corner badge and preserves inline Zen restore', () => {
    act(() => {
      root!.render(
        <StatefulStr
          initial={'%% title: Login Flow\ngraph LR\nA-->B'}
          render={(val, setVal) => <MermaidDiagramBlock rawPayload={val} onChangePayload={setVal} />}
        />
      );
    });
    expect(host.querySelector('[data-testid="inline-block-title"]')?.textContent).toBe('Login Flow');

    act(() => {
      (host.querySelector('[data-testid="block-zen-btn"]') as HTMLButtonElement).click();
    });
    expect(host.querySelector('[data-testid="inline-floating-controls"]')).toBeNull();
    expect(host.querySelector('[data-testid="inline-block-title"]')).toBeNull();
    const exitZen = host.querySelector('[data-testid="exit-zen-btn"]') as HTMLButtonElement;
    expect(exitZen).not.toBeNull();

    act(() => {
      exitZen.click();
    });
    expect(host.querySelector('[data-testid="inline-floating-controls"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="inline-block-title"]')?.textContent).toBe('Login Flow');
  });

  it('5. computePreviewBoxFit crops empty space tightly within [minHeight, maxHeight] without changing source data', () => {
    // Small stroke far off at (800, 900)
    const small = computePreviewBoxFit(
      { minX: 800, minY: 900, maxX: 900, maxY: 920 },
      640,
      { pad: 14, topReserve: 34 }
    );
    expect(small.heightPx).toBeGreaterThanOrEqual(PREVIEW_MIN_HEIGHT_PX);
    expect(small.heightPx).toBeLessThanOrEqual(160);
    expect(small.viewBox.startsWith('786 ')).toBe(true);

    // Tall drawing clamped to max height
    const tall = computePreviewBoxFit(
      { minX: 0, minY: 0, maxX: 200, maxY: 1600 },
      640,
      { pad: 16, topReserve: 34 }
    );
    expect(tall.heightPx).toBe(PREVIEW_MAX_HEIGHT_PX);

    // Empty board stays compact
    const empty = computePreviewBoxFit(null, 640);
    expect(empty.heightPx).toBe(120);

    // Verify SketchpadBlock applies cropped viewBox without mutating saved strokes
    const strokes: SketchStroke[] = [
      {
        tool: 'pen',
        color: '#111827',
        width: 3,
        points: [
          { x: 420, y: 210 },
          { x: 520, y: 240 },
        ],
      },
    ];
    const snapshot = JSON.stringify(strokes);
    act(() => {
      root!.render(<SketchpadBlock strokes={strokes} readOnly onChange={vi.fn()} />);
    });
    const svg = host.querySelector('svg[role="img"]') as SVGSVGElement;
    expect(svg).not.toBeNull();
    const vb = svg.getAttribute('viewBox') || '';
    expect(vb).not.toBe('0 0 1000 500');
    const h = parseInt(svg.style.height, 10);
    expect(h).toBeGreaterThanOrEqual(PREVIEW_MIN_HEIGHT_PX);
    expect(h).toBeLessThanOrEqual(PREVIEW_MAX_HEIGHT_PX);
    expect(JSON.stringify(strokes)).toBe(snapshot);
  });

  it('6. defines hover/focus desktop visibility, faded phone visibility, and reduced-motion rules in src/index.css', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    expect(css).toContain('.jl-inline-block-controls');
    expect(css).toContain('@media (hover: hover) and (pointer: fine)');
    expect(css).toContain('.jl-inline-block:hover .jl-inline-block-controls');
    expect(css).toContain('.jl-inline-block:focus-within .jl-inline-block-controls');
    expect(css).toContain('.jl-inline-block-title');
    expect(css).toContain('opacity: 0.55;');
  });
});
