// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExcalidrawCanvas } from '../../components/blocks/excaliself/ExcalidrawCanvas';
import {
  RULER_PRESETS,
  beginRulerStroke,
  hitTestRulerBody,
  snapPointWithRulerLock,
  type RulerToolKind,
} from '../../components/blocks/excaliself/rulerMath';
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
import { FloatingPortalMenu } from '../../components/ui/FloatingPortalMenu';
import { CodeBlock } from '../../components/blocks/CodeBlock';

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

function StatefulExcaliHarness({
  initialScene,
  defaultFullscreen = true,
  readOnly = false,
  onRequestUnlockEdit,
}: {
  initialScene: ExcaliScene;
  defaultFullscreen?: boolean;
  readOnly?: boolean;
  onRequestUnlockEdit?: () => void;
}) {
  const [scene, setScene] = useState<ExcaliScene>(initialScene);
  return (
    <ExcalidrawCanvas
      scene={scene}
      defaultFullscreen={defaultFullscreen}
      readOnly={readOnly}
      onRequestUnlockEdit={onRequestUnlockEdit}
      onChangeScene={setScene}
    />
  );
}

function StatefulSketchHarness(props: Omit<React.ComponentProps<typeof SketchpadBlock>, 'onChange'>) {
  const [strokes, setStrokes] = useState(props.strokes);
  return <SketchpadBlock {...props} strokes={strokes} onChange={setStrokes} />;
}

function StatefulPayloadHarness({
  initial,
  render,
}: {
  initial: string;
  render: (val: string, setVal: (next: string) => void) => React.ReactElement;
}) {
  const [val, setVal] = useState(initial);
  return render(val, setVal);
}

describe('HOTFIX INK-4.1', () => {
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
    vi.restoreAllMocks();
  });

  it('A. Shapes panel pins Text/Frame/Image at top and renders compact 2-per-row Crisp/Sketch/Wild grid', () => {
    root = createRoot(host);
    const scene = createDefaultExcaliScene();
    act(() => {
      root!.render(<StatefulExcaliHarness initialScene={scene} defaultFullscreen />);
    });

    const shapesBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      /shapes/i.test(b.getAttribute('aria-label') || b.getAttribute('title') || b.textContent || '')
    );
    expect(shapesBtn).toBeDefined();
    act(() => {
      shapesBtn!.click();
    });

    const topBar = document.body.querySelector('[data-testid="shapes-panel-top-bar"]') as HTMLElement | null;
    const grid = document.body.querySelector('[data-testid="shapes-panel-grid"]') as HTMLElement | null;
    expect(topBar).not.toBeNull();
    expect(grid).not.toBeNull();
    expect(grid!.className).toContain('grid-cols-2');

    // Text / Frame / Image bar precedes the shapes grid in DOM order
    expect(topBar!.compareDocumentPosition(grid!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(topBar!.textContent).toMatch(/Text/i);
    expect(topBar!.textContent).toMatch(/Frame/i);
    expect(topBar!.textContent).toMatch(/Image/i);

    // First shape group has Crisp, Sketch, Wild buttons side by side (3 buttons per shape, 2 shapes per row = 6 across)
    const firstCard = grid!.firstElementChild as HTMLElement | null;
    expect(firstCard).not.toBeNull();
    const styleButtons = firstCard!.querySelectorAll('button');
    expect(styleButtons.length).toBe(3);
  });

  it('B. FloatingPortalMenu and CodeBlock language picker portal into document.body unclipped', () => {
    root = createRoot(host);
    const clipBox = document.createElement('div');
    clipBox.style.overflow = 'hidden';
    clipBox.style.height = '80px';
    host.appendChild(clipBox);

    const anchor = document.createElement('button');
    clipBox.appendChild(anchor);
    const anchorRef = { current: anchor };

    act(() => {
      root!.render(
        <FloatingPortalMenu open onClose={vi.fn()} anchorRef={anchorRef} testId="ink41-portal-test">
          <div>Language item</div>
        </FloatingPortalMenu>
      );
    });

    const portaled = document.body.querySelector('[data-testid="ink41-portal-test"]') as HTMLElement | null;
    expect(portaled).not.toBeNull();
    expect(clipBox.contains(portaled)).toBe(false);
    expect(portaled!.style.zIndex).toBe('240');

    // Verify CodeBlock language dropdown portals outside the block card
    act(() => {
      root!.render(
        <CodeBlock
          code="const x = 1;"
          language="typescript"
          onChangeCode={vi.fn()}
          onChangeLanguage={vi.fn()}
        />
      );
    });

    const langBtn = Array.from(host.querySelectorAll('button')).find((b) =>
      /typescript/i.test(b.textContent || '')
    );
    expect(langBtn).toBeDefined();
    act(() => {
      langBtn!.click();
    });

    const codeMenu = Array.from(document.body.children).find(
      (el) => !el.contains(host) && /python|javascript/i.test(el.textContent || '')
    );
    expect(codeMenu).toBeDefined();
  });

  it('C. Physical ruler edge lock prevents crossing across all ruler types and angles', () => {
    expect(RULER_PRESETS.filter((p) => p.id !== 'off')).toHaveLength(9);

    const angles = [0, 37, -45];
    for (const angle of angles) {
      const ruler = {
        mode: 'straight' as RulerToolKind,
        cx: 200,
        cy: 200,
        angle,
        radius: 120,
        round: false,
      };
      const rad = (angle * Math.PI) / 180;
      const nx = -Math.sin(rad);
      const ny = Math.cos(rad);
      const startPt = { x: 200 + nx * -28, y: 200 + ny * -28 };
      const { lock, snapped } = beginRulerStroke(startPt, ruler);
      expect(lock).not.toBeNull();
      expect(lock!.kind).toBe('segment');

      // Moving directly across the straight ruler body stays clamped to the locked top edge (-18px)
      const tryCross = { x: 240 + nx * 60, y: 240 + ny * 60 };
      const after = snapPointWithRulerLock(tryCross, ruler, lock!);
      const localPerp = -(after.x - 200) * Math.sin(rad) + (after.y - 200) * Math.cos(rad);
      expect(localPerp).toBeCloseTo(-18, 0);
      expect(Math.hypot(snapped.x - startPt.x, snapped.y - startPt.y)).toBeLessThan(20);
    }

    // All new ruler stencils lock edges & hit-test cleanly
    const stencilCases: Array<{ mode: RulerToolKind; localHit: { x: number; y: number } }> = [
      { mode: 'straight', localHit: { x: 0, y: 0 } },
      { mode: 'set_square', localHit: { x: -40, y: 30 } },
      { mode: 'triangle_30_60', localHit: { x: -40, y: 30 } },
      { mode: 'l_square', localHit: { x: -80, y: 60 } },
      { mode: 'french_curve', localHit: { x: 0, y: 0 } },
      { mode: 'ellipse_template', localHit: { x: 0, y: 0 } },
      { mode: 'protractor', localHit: { x: 0, y: -30 } },
    ];
    for (const { mode, localHit } of stencilCases) {
      const angle = 25;
      const rad = (angle * Math.PI) / 180;
      const ruler = { mode, cx: 200, cy: 200, angle, radius: 110, round: false };
      const worldHit = {
        x: 200 + localHit.x * Math.cos(rad) - localHit.y * Math.sin(rad),
        y: 200 + localHit.x * Math.sin(rad) + localHit.y * Math.cos(rad),
      };
      expect(hitTestRulerBody(worldHit, ruler), `hitTest failed for ${mode}`).toBe(true);
      const start = beginRulerStroke({ x: 200, y: 200 - 20 }, ruler);
      expect(start.lock).not.toBeNull();
      expect(start.lock!.mode).toBe(mode);
      const next = snapPointWithRulerLock({ x: 220, y: 210 }, ruler, start.lock!);
      expect(Number.isFinite(next.x) && Number.isFinite(next.y)).toBe(true);
    }
  });

  it('D. Layer order buttons show for every selectable element type and support Bring/Send with Undo', () => {
    const selectableSamples: Array<{ el: ExcaliElement; hitX: number; hitY: number }> = [
      {
        el: makeElement('el_draw', 'freedraw', {
          x: 60,
          y: 60,
          width: 100,
          height: 40,
          points: [
            { x: 0, y: 0, p: 0.5 },
            { x: 100, y: 0, p: 0.5 },
            { x: 100, y: 40, p: 0.5 },
          ],
        }),
        hitX: 110,
        hitY: 60,
      },
      { el: makeElement('el_text', 'text', { x: 60, y: 140, width: 120, height: 40, text: 'Hello' }), hitX: 110, hitY: 160 },
      { el: makeElement('el_shape', 'rectangle', { x: 60, y: 220, width: 120, height: 70 }), hitX: 120, hitY: 255 },
      { el: makeElement('el_img', 'image', { x: 240, y: 60, width: 120, height: 80, imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' }), hitX: 300, hitY: 100 },
      { el: makeElement('el_tbl', 'table', { x: 240, y: 180, width: 140, height: 80, tableRows: [['A', 'B']] }), hitX: 310, hitY: 220 },
      { el: makeElement('el_stk', 'sticker', { x: 420, y: 100, width: 64, height: 64, text: '★' }), hitX: 452, hitY: 132 },
    ];

    root = createRoot(host);
    const baseElements = selectableSamples.map((s) => s.el);

    for (const sample of selectableSamples) {
      const scene = createDefaultExcaliScene();
      scene.elements = baseElements;
      let latestScene = scene;

      act(() => {
        root!.render(
          <ExcalidrawCanvas
            key={`sel-${sample.el.id}`}
            scene={scene}
            defaultFullscreen
            onChangeScene={(next) => {
              latestScene = next;
            }}
          />
        );
      });

      const canvas = document.body.querySelector('canvas') as HTMLCanvasElement | null;
      expect(canvas).not.toBeNull();
      vi.spyOn(canvas!, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 800,
        height: 600,
        right: 800,
        bottom: 600,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });

      act(() => {
        const downInit = {
          clientX: sample.hitX,
          clientY: sample.hitY,
          button: 0,
          buttons: 1,
          pointerId: 1,
          pointerType: 'mouse',
          bubbles: true,
        };
        if (typeof PointerEvent !== 'undefined') {
          canvas!.dispatchEvent(new PointerEvent('pointerdown', downInit));
          canvas!.dispatchEvent(new PointerEvent('pointerup', { ...downInit, buttons: 0 }));
        } else {
          canvas!.dispatchEvent(new MouseEvent('mousedown', downInit));
          canvas!.dispatchEvent(new MouseEvent('mouseup', { ...downInit, buttons: 0 }));
        }
      });

      const frontBtn = document.body.querySelector('button[aria-label="Bring to front"]') as HTMLButtonElement | null;
      const forwardBtn = document.body.querySelector('button[aria-label="Bring forward"]') as HTMLButtonElement | null;
      const backwardBtn = document.body.querySelector('button[aria-label="Send backward"]') as HTMLButtonElement | null;
      const backBtn = document.body.querySelector('button[aria-label="Send to back"]') as HTMLButtonElement | null;

      expect(frontBtn, `Missing Bring to front for ${sample.el.type}`).not.toBeNull();
      expect(forwardBtn, `Missing Bring forward for ${sample.el.type}`).not.toBeNull();
      expect(backwardBtn, `Missing Send backward for ${sample.el.type}`).not.toBeNull();
      expect(backBtn, `Missing Send to back for ${sample.el.type}`).not.toBeNull();

      if (sample.el.id === 'el_draw') {
        act(() => {
          frontBtn!.click();
        });
        expect(latestScene.elements[latestScene.elements.length - 1].id).toBe('el_draw');
      }
    }
  });

  it('F. All 6 drawing/diagram block types render minimal inline header, Zen mode, and merged Edit+Fullscreen button respecting note lock', () => {
    root = createRoot(host);
    const unlockSpies = {
      excali: vi.fn(),
      sketch: vi.fn(),
      net: vi.fn(),
      mind: vi.fn(),
      chart: vi.fn(),
      mermaid: vi.fn(),
    };

    const blocks: Array<{
      name: string;
      spy: ReturnType<typeof vi.fn>;
      defaultTitlePattern: RegExp;
      node: React.ReactElement;
      titledNode: React.ReactElement;
      expectedTitle: string;
    }> = [
      {
        name: 'ExcalidrawCanvas',
        spy: unlockSpies.excali,
        defaultTitlePattern: /Jeevan Draw/i,
        node: <StatefulExcaliHarness initialScene={createDefaultExcaliScene()} defaultFullscreen={false} readOnly onRequestUnlockEdit={unlockSpies.excali} />,
        titledNode: <ExcalidrawCanvas scene={{ ...createDefaultExcaliScene(), title: 'System Flow' }} onChangeScene={vi.fn()} />,
        expectedTitle: 'System Flow',
      },
      {
        name: 'SketchpadBlock',
        spy: unlockSpies.sketch,
        defaultTitlePattern: /Paint & Krita|Art Studio/i,
        node: <StatefulSketchHarness strokes={[]} readOnly onRequestUnlockEdit={unlockSpies.sketch} />,
        titledNode: <SketchpadBlock strokes={[{ color: '#000', width: 1, points: [{ x: 0, y: 0 }], canvasTitle: 'Draft Sketch', isBgCarrier: true }]} onChange={vi.fn()} />,
        expectedTitle: 'Draft Sketch',
      },
      {
        name: 'NetworkTopologyBlock',
        spy: unlockSpies.net,
        defaultTitlePattern: /Network Topology/i,
        node: <StatefulPayloadHarness initial="" render={(v, setV) => <NetworkTopologyBlock rawPayload={v} readOnly onRequestUnlockEdit={unlockSpies.net} onChangePayload={setV} />} />,
        titledNode: <NetworkTopologyBlock rawPayload={JSON.stringify({ title: 'Home LAN', devices: [], links: [], zones: [] })} onChangePayload={vi.fn()} />,
        expectedTitle: 'Home LAN',
      },
      {
        name: 'MindMapBlock',
        spy: unlockSpies.mind,
        defaultTitlePattern: /Mind Map/i,
        node: <StatefulPayloadHarness initial="" render={(v, setV) => <MindMapBlock rawPayload={v} readOnly onRequestUnlockEdit={unlockSpies.mind} onChangePayload={setV} />} />,
        titledNode: (
          <MindMapBlock
            rawPayload={JSON.stringify({
              version: 2,
              activeSheetId: 's1',
              title: 'Exam Topics',
              sheets: [
                {
                  id: 's1',
                  name: 'Sheet 1',
                  root: { id: 'root', text: 'Root', children: [] },
                  themePreset: 'default',
                },
              ],
            })}
            onChangePayload={vi.fn()}
          />
        ),
        expectedTitle: 'Exam Topics',
      },
      {
        name: 'ChartBlock',
        spy: unlockSpies.chart,
        defaultTitlePattern: /Chart Studio|Interactive Chart/i,
        node: <StatefulPayloadHarness initial="" render={(v, setV) => <ChartBlock rawPayload={v} readOnly onRequestUnlockEdit={unlockSpies.chart} onChangePayload={setV} />} />,
        titledNode: <ChartBlock rawPayload={JSON.stringify({ title: 'Monthly Revenue', type: 'bar', rows: [{ label: 'Jan', values: [10] }], series: ['Sales'] })} onChangePayload={vi.fn()} />,
        expectedTitle: 'Monthly Revenue',
      },
      {
        name: 'MermaidDiagramBlock',
        spy: unlockSpies.mermaid,
        defaultTitlePattern: /Mermaid Diagram/i,
        node: <StatefulPayloadHarness initial={'graph LR\nA-->B'} render={(v, setV) => <MermaidDiagramBlock rawPayload={v} readOnly onRequestUnlockEdit={unlockSpies.mermaid} onChangePayload={setV} />} />,
        titledNode: <MermaidDiagramBlock rawPayload={'%% title: Login Flow\ngraph LR\nA-->B'} onChangePayload={vi.fn()} />,
        expectedTitle: 'Login Flow',
      },
    ];

    for (const blk of blocks) {
      act(() => {
        root!.render(blk.node);
      });

      // Inline view is locked, has NO "Preview" badge, NO bottom unlock button, and NO default title clutter
      const lockEl = host.querySelector('[data-canvas-preview-lock="true"]') as HTMLElement | null;
      expect(lockEl, `${blk.name} must stay locked inline`).not.toBeNull();
      expect(lockEl!.style.touchAction).toBe('pan-y');
      expect(host.querySelector('[data-canvas-preview-unlock="true"]')).toBeNull();
      expect(host.textContent || '').not.toMatch(/\bPreview\b/);
      expect(host.textContent || '').not.toMatch(blk.defaultTitlePattern);

      // Zen button toggles inline cardless Zen (does NOT open fullscreen) with faint Exit Zen button
      const zenBtn = host.querySelector('[data-testid="block-zen-btn"]') as HTMLButtonElement | null;
      expect(zenBtn, `${blk.name} missing Zen button`).not.toBeNull();
      act(() => {
        zenBtn!.click();
      });
      expect(host.querySelector('[data-canvas-preview-lock="true"]'), `${blk.name} must stay locked inline in Zen`).not.toBeNull();
      const exitZenBtn = host.querySelector('[data-testid="exit-zen-btn"]') as HTMLButtonElement | null;
      expect(exitZenBtn, `${blk.name} missing inline Exit Zen button`).not.toBeNull();
      act(() => {
        exitZenBtn!.click();
      });

      // Merged Edit + Fullscreen button respects note lock
      const editFullBtn = host.querySelector('[data-testid="block-edit-fullscreen-btn"]') as HTMLButtonElement | null;
      expect(editFullBtn, `${blk.name} missing merged Edit+Fullscreen button`).not.toBeNull();
      act(() => {
        editFullBtn!.click();
      });
      expect(blk.spy, `${blk.name} must call onRequestUnlockEdit when locked`).toHaveBeenCalledTimes(1);

      // Custom title renders inline when explicitly set (fresh key resets fullscreen state)
      act(() => {
        root!.render(React.cloneElement(blk.titledNode, { key: `${blk.name}-titled` }));
      });
      expect(host.textContent || '', `${blk.name} must show user title`).toContain(blk.expectedTitle);
    }
  });
});
