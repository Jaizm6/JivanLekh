// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  beginRulerStroke,
  snapPointWithRulerLock,
} from '../../components/blocks/excaliself/rulerMath';

type RulerConfig = Parameters<typeof beginRulerStroke>[1];
import {
  buildFreeSelectHoleElement,
  extractPixelCutoutFromImageData,
} from '../../components/blocks/excaliself/freeSelectMath';
import {
  createDefaultExcaliScene,
  sanitizeExcaliScene,
} from '../../components/blocks/excaliself/types';
import {
  computeResizedDimensions,
  estimateDataUrlBytes,
  MAX_IMAGE_LONG_EDGE_PX,
  optimizeWorkspaceMedia,
  scanWorkspaceOptimizableMedia,
  simplifyStrokePointsRDP,
} from '../imageOptimizer';
import {
  getAttachmentData,
  putAttachmentData,
  resetAttachmentStoreForTests,
} from '../attachmentStore';
import { CanvasBlock } from '../../components/blocks/CanvasBlock';
import type { JivanlekhWorkspaceData } from '../../types/jivanlekh';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeWorkspace(overrides: Partial<JivanlekhWorkspaceData> = {}): JivanlekhWorkspaceData {
  return {
    version: 2,
    notes: [],
    notebooks: [],
    tags: [],
    templates: [],
    reminders: [],
    attachments: [],
    settings: {
      theme: 'light',
      editorMode: 'blocks',
      fontSize: 16,
      fontFamily: 'sans',
      lineHeight: 1.6,
      spellcheck: true,
      autoSave: true,
      showWordCount: true,
      compactMode: false,
      defaultNotebookId: 'nb_1',
    },
    ...overrides,
  } as JivanlekhWorkspaceData;
}

describe('HOTFIX INK-4.3 — Ruler feel', () => {
  it('removes the "Snapped to" drawing toast completely from ExcalidrawCanvas', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/components/blocks/excaliself/ExcalidrawCanvas.tsx'),
      'utf8'
    );
    expect(src).not.toContain('Snapped to ${recognized.label}');
    expect(src).not.toContain('Undo keeps stroke');
  });

  it('renders a clamped visible tip marker above the ruler overlay and hides native cursor', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/components/blocks/excaliself/ExcalidrawCanvas.tsx'),
      'utf8'
    );
    expect(src).toContain('data-testid="ruler-clamped-tip"');
    const rulerIdx = src.indexOf('<RulerOverlaySvg');
    const tipIdx = src.indexOf('data-testid="ruler-clamped-tip"');
    expect(rulerIdx).toBeGreaterThan(-1);
    expect(tipIdx).toBeGreaterThan(rulerIdx);
    expect(src).toContain('data-testid="tool-cursor-icon"');
    expect(src).toContain("'cursor-none'");
  });

  it('keeps the clamped tip strictly on the starting side across all sides and angles', () => {
    const angles = [0, 30, 45, 90, 135];
    for (const angle of angles) {
      const cfg: RulerConfig = {
        mode: 'straight',
        cx: 400,
        cy: 300,
        angle,
        radius: 130,
        round: false,
        padding: 12,
      };
      const rad = (angle * Math.PI) / 180;
      const nx = -Math.sin(rad);
      const ny = Math.cos(rad);
      const halfThick = 18;

      // Start on positive normal side (bottom in 0 deg)
      const startPos = { x: cfg.cx + nx * 120, y: cfg.cy + ny * 120 };
      const begunPos = beginRulerStroke(startPos, cfg);
      const tryCrossNeg = snapPointWithRulerLock(
        { x: cfg.cx - nx * 150, y: cfg.cy - ny * 150 },
        cfg,
        begunPos.lock
      );
      const signedPos = (tryCrossNeg.x - cfg.cx) * nx + (tryCrossNeg.y - cfg.cy) * ny;
      expect(signedPos).toBeGreaterThanOrEqual(halfThick + (cfg.padding ?? 0) - 1);

      // Start on negative normal side (top in 0 deg)
      const startNeg = { x: cfg.cx - nx * 120, y: cfg.cy - ny * 120 };
      const begunNeg = beginRulerStroke(startNeg, cfg);
      const tryCrossPos = snapPointWithRulerLock(
        { x: cfg.cx + nx * 150, y: cfg.cy + ny * 150 },
        cfg,
        begunNeg.lock
      );
      const signedNeg = (tryCrossPos.x - cfg.cx) * nx + (tryCrossPos.y - cfg.cy) * ny;
      expect(signedNeg).toBeLessThanOrEqual(-(halfThick + (cfg.padding ?? 0) - 1));
    }
  });
});

describe('HOTFIX INK-4.3 — Image & stroke optimization', () => {
  beforeEach(() => {
    resetAttachmentStoreForTests();
  });

  it('resizes down to max 2048px preserving aspect ratio and never upscales', () => {
    const big = computeResizedDimensions(4032, 3024, MAX_IMAGE_LONG_EDGE_PX);
    expect(big.resized).toBe(true);
    expect(big.width).toBe(2048);
    expect(big.height).toBe(1536);

    const tall = computeResizedDimensions(1500, 3000, MAX_IMAGE_LONG_EDGE_PX);
    expect(tall.resized).toBe(true);
    expect(tall.height).toBe(2048);
    expect(tall.width).toBe(1024);

    const small = computeResizedDimensions(800, 600, MAX_IMAGE_LONG_EDGE_PX);
    expect(small.resized).toBe(false);
    expect(small.width).toBe(800);
    expect(small.height).toBe(600);
  });

  it('estimates base64 data URL byte size accurately', () => {
    const raw = 'A'.repeat(1200);
    const dataUrl = `data:image/png;base64,${btoa(raw)}`;
    expect(estimateDataUrlBytes(dataUrl)).toBe(1200);
  });

  it('simplifies dense strokes via RDP while preserving endpoints and pressure spikes', () => {
    const pts = Array.from({ length: 1200 }, (_, i) => ({
      x: i * 0.4,
      y: Math.sin(i * 0.04) * 35 + Math.cos(i * 0.01) * 5,
      p: i === 600 ? 1 : 0.45,
      t: i * 4,
    }));
    const simplified = simplifyStrokePointsRDP(pts, 0.8);
    expect(simplified.length).toBeLessThan(pts.length * 0.25);
    expect(simplified[0]).toEqual(pts[0]);
    expect(simplified[simplified.length - 1]).toEqual(pts[pts.length - 1]);
    expect(simplified.some((p) => p.p === 1)).toBe(true);
  });

  it('scans and safely optimises inline canvas images & strokes without leaving large base64 in note data', async () => {
    const bigPng = `data:image/png;base64,${'QUFB'.repeat(9000)}`; // ~27 KB decoded
    const smallerWebp = `data:image/webp;base64,${'QkJC'.repeat(2000)}`; // ~6 KB decoded
    const densePts = Array.from({ length: 400 }, (_, i) => ({
      x: i * 0.5,
      y: Math.sin(i * 0.05) * 20,
      p: 0.5,
    }));
    const scene = createDefaultExcaliScene();
    scene.elements = [
      {
        id: 'el_img_1',
        type: 'image',
        x: 0,
        y: 0,
        width: 200,
        height: 150,
        strokeColor: 'transparent',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 1,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 1,
        imageDataUrl: bigPng,
      },
      {
        id: 'el_stroke_1',
        type: 'freedraw',
        x: 0,
        y: 0,
        width: 200,
        height: 40,
        strokeColor: '#000',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 2,
        points: densePts,
      },
    ];
    const ws = makeWorkspace({
      notes: [
        {
          id: 'n_opt_1',
          title: 'Heavy note',
          content: `Hello\n:::canvas\n${JSON.stringify({ title: 'Jeevan Draw', visualMode: 'excaliself', excaliScene: scene })}\n:::`,
          notebookId: 'nb_1',
          tags: [],
          createdAt: '2026-12-28T00:00:00.000Z',
          updatedAt: '2026-12-28T00:00:00.000Z',
        } as unknown as JivanlekhWorkspaceData['notes'][number],
      ],
    });

    const scan = scanWorkspaceOptimizableMedia(ws);
    expect(scan.inlineImageCount).toBe(1);
    expect(scan.removableStrokePoints).toBeGreaterThan(200);
    expect(scan.beforeBytes).toBeGreaterThan(scan.estimatedAfterBytes);

    const optRes = await optimizeWorkspaceMedia(ws, {
      optimizeImageFn: vi.fn(async () => ({
        dataUrl: smallerWebp,
        mimeType: 'image/webp',
        width: 200,
        height: 150,
        originalBytes: estimateDataUrlBytes(bigPng),
        optimizedBytes: estimateDataUrlBytes(smallerWebp),
        wasResized: true,
        usedFallback: false,
      })),
    });

    expect(optRes.optimizedImages).toBe(1);
    expect(optRes.offloadedInlineImages).toBe(1);
    expect(optRes.simplifiedPoints).toBeGreaterThan(200);
    expect(optRes.afterBytes).toBeLessThan(optRes.beforeBytes);

    const nextContent = optRes.workspace.notes[0].content;
    expect(nextContent).not.toContain(bigPng);
    expect(nextContent).toContain('"attachmentId"');
    expect(optRes.workspace.attachments?.length).toBe(1);
    const savedId = optRes.workspace.attachments![0].id;
    expect(await getAttachmentData(savedId)).toBe(smallerWebp);
  });

  it('keeps the original attachment untouched if optimization fails', async () => {
    const origUrl = `data:image/png;base64,${'QUFB'.repeat(5000)}`;
    await putAttachmentData('att_orig', origUrl);
    const ws = makeWorkspace({
      attachments: [
        {
          id: 'att_orig',
          noteId: 'n_1',
          filename: 'photo.png',
          mimeType: 'image/png',
          size: estimateDataUrlBytes(origUrl),
          createdAt: '2026-12-28T00:00:00.000Z',
          updatedAt: '2026-12-28T00:00:00.000Z',
        },
      ],
    });

    const res = await optimizeWorkspaceMedia(ws, {
      optimizeImageFn: vi.fn(async () => {
        throw new Error('encode failed');
      }),
    });

    expect(res.optimizedImages).toBe(0);
    expect(res.skippedItems).toBe(1);
    expect(res.workspace.attachments![0].id).toBe('att_orig');
    expect(await getAttachmentData('att_orig')).toBe(origUrl);
  });
});

describe('HOTFIX INK-4.3 — MS Paint pixel Free Selection & schema persistence', () => {
  it('cuts exact pixels inside the polygon loop and leaves transparent empty space behind', () => {
    const width = 10;
    const height = 10;
    const buf = new Uint8ClampedArray(width * height * 4);
    // Fill entire 10x10 canvas with opaque blue
    for (let i = 0; i < width * height; i++) {
      buf[i * 4] = 10;
      buf[i * 4 + 1] = 20;
      buf[i * 4 + 2] = 250;
      buf[i * 4 + 3] = 255;
    }

    const poly = [
      { x: 2, y: 2 },
      { x: 7, y: 2 },
      { x: 7, y: 7 },
      { x: 2, y: 7 },
    ];
    const extracted = extractPixelCutoutFromImageData(buf, width, height, poly);
    expect(extracted).not.toBeNull();
    expect(extracted!.nonEmptyPixels).toBeGreaterThan(0);

    // Interior pixel (4, 4) cleared to transparent in source buffer
    const insideIdx = (4 * width + 4) * 4;
    expect(buf[insideIdx + 3]).toBe(0);

    // Exterior pixel (0, 0) untouched in source buffer
    const outsideIdx = 0;
    expect(buf[outsideIdx + 3]).toBe(255);
    expect(buf[outsideIdx + 2]).toBe(250);

    // Cutout contains the exact opaque blue pixel copied from (4, 4)
    const localX = 4 - extracted!.cropX;
    const localY = 4 - extracted!.cropY;
    const ci = (localY * extracted!.cropW + localX) * 4;
    expect(extracted!.cutoutData[ci + 3]).toBe(255);
    expect(extracted!.cutoutData[ci + 2]).toBe(250);
  });

  it('preserves cutMaskPoly, isCutout, cutoutPoly, and preview metadata through sanitizeExcaliScene', () => {
    const hole = buildFreeSelectHoleElement(
      [
        { x: 10, y: 10 },
        { x: 50, y: 10 },
        { x: 30, y: 50 },
      ],
      2
    );
    const scene = createDefaultExcaliScene();
    scene.previewAttachmentId = 'att_prev_1';
    scene.viewBgAttachmentId = 'att_bg_1';
    scene.elements = [
      hole,
      {
        id: 'cut_1',
        type: 'image',
        x: 10,
        y: 10,
        width: 40,
        height: 40,
        strokeColor: 'transparent',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 0,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        seed: 9,
        imageDataUrl: 'data:image/png;base64,INLINE_OK',
        isCutout: true,
        cutoutPoly: [
          { x: 0, y: 0 },
          { x: 40, y: 0 },
          { x: 20, y: 40 },
        ],
      },
    ];

    const sanitized = sanitizeExcaliScene(scene);
    expect(sanitized.previewAttachmentId).toBe('att_prev_1');
    expect(sanitized.viewBgAttachmentId).toBe('att_bg_1');
    expect(sanitized.elements[0].cutMaskPoly?.length).toBe(3);
    expect(sanitized.elements[1].isCutout).toBe(true);
    expect(sanitized.elements[1].cutoutPoly?.length).toBe(3);
    expect(sanitized.elements[1].imageDataUrl).toBe('data:image/png;base64,INLINE_OK');
  });
});

describe('HOTFIX INK-4.3 — Fast inline cached drawing preview', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetAttachmentStoreForTests();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('renders lazy-loaded cached preview image inline instead of mounting full canvas', () => {
    const scene = createDefaultExcaliScene();
    scene.title = 'Quick Diagram';
    scene.previewDataUrl = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const rawPayload = JSON.stringify({
      title: 'Quick Diagram',
      visualMode: 'excaliself',
      excaliScene: scene,
    });

    act(() => {
      root.render(
        <CanvasBlock
          rawPayload={rawPayload}
          onChangePayload={() => {}}
          readOnly
        />
      );
    });

    const preview = host.querySelector('[data-testid="canvas-fast-preview"]');
    expect(preview).not.toBeNull();
    const img = preview!.querySelector('img');
    expect(img).not.toBeNull();
    expect(img!.getAttribute('loading')).toBe('lazy');
    expect(img!.getAttribute('decoding')).toBe('async');
    expect(host.querySelector('canvas')).toBeNull();
    expect(host.querySelector('[data-testid="block-zen-btn"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="block-edit-fullscreen-btn"]')).not.toBeNull();
  });
});
