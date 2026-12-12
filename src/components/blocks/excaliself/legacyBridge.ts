import type { SketchStroke } from '../SketchpadBlock';
import { parseChartPayload } from '../ChartBlock';
import { parseMindMapDocument, type MindMapNode } from '../mindmap/types';
import { parseNetworkPayload } from '../network/templates';
import {
  type ExcaliBlendMode,
  type ExcaliBrushKind,
  type ExcaliElement,
  type ExcaliNetworkDeviceKind,
  type ExcaliScene,
  convertMermaidToExcaliElements,
  createDefaultExcaliScene,
  createNetworkDeviceElement,
  makeExcaliId,
  makeSeed,
} from './types';

const BRUSH_TOOL_SET = new Set<string>([
  'pen',
  'calligraphy',
  'airbrush',
  'charcoal',
  'watercolor',
  'oil_paint',
  'pixel_brush',
  'smudge_blend',
  'ink_splatter',
  'highlighter',
  'stipple',
  'tape',
]);

function normalizeBrush(tool?: string): ExcaliBrushKind {
  if (tool && BRUSH_TOOL_SET.has(tool)) return tool as ExcaliBrushKind;
  return 'pen';
}

function normalizeBlend(b?: string): ExcaliBlendMode {
  if (b === 'multiply' || b === 'screen' || b === 'overlay') return b;
  return 'normal';
}

function normalizeLayer(l?: number): 1 | 2 | 3 | 4 {
  if (l === 1 || l === 2 || l === 3 || l === 4) return l;
  return 2;
}

/**
 * Losslessly convert legacy :::sketch blocks (Art Studio SketchStroke[]) into unified Jeevan Draw scene.
 */
export function convertSketchStrokesToExcaliScene(
  strokes: SketchStroke[],
  title = 'Jeevan Draw · Sketch & Paint'
): ExcaliScene {
  let viewBackgroundColor = 'auto';
  let viewBgImage: string | undefined;
  let viewBgOpacity = 0.4;
  const elements: ExcaliElement[] = [];

  for (const s of strokes || []) {
    if (!s) continue;
    if (s.isBgCarrier) {
      if (s.canvasBgColor) viewBackgroundColor = s.canvasBgColor;
      if (s.bgImage) viewBgImage = s.bgImage;
      if (typeof s.bgOpacity === 'number') viewBgOpacity = s.bgOpacity;
      continue;
    }

    const pts = Array.isArray(s.points) ? s.points : [];
    if (pts.length === 0) continue;

    const strokeColor = s.color || '#1e1e1e';
    const strokeWidth = Math.max(1, Math.min(28, Number(s.width) || 3));
    const opacity =
      typeof s.opacity === 'number'
        ? Math.max(10, Math.min(100, Math.round(s.opacity <= 1 ? s.opacity * 100 : s.opacity)))
        : 100;
    const strokeStyle =
      s.dash === 'dashed' || s.dash === 'dotted' ? s.dash : 'solid';
    const layerId = normalizeLayer(s.layerId);
    const blendMode = normalizeBlend(s.blendMode);
    const tool = s.tool || 'pen';

    if (tool === 'text') {
      const p0 = pts[0];
      const txt = s.text || 'Text';
      const fs = Math.max(14, strokeWidth * 5);
      elements.push({
        id: makeExcaliId(),
        type: 'text',
        x: p0.x,
        y: p0.y,
        width: Math.max(110, txt.length * fs * 0.58 + 20),
        height: Math.max(34, fs * 1.4),
        strokeColor,
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 0,
        opacity,
        roundness: 'round',
        seed: makeSeed(),
        text: txt,
        fontSize: fs,
        fontFamily: 'sans',
        textAlign: 'left',
        layerId,
        blendMode,
      });
      continue;
    }

    if (
      tool === 'line' ||
      tool === 'curve' ||
      tool === 'arrow' ||
      tool === 'double_arrow'
    ) {
      const pStart = pts[0];
      const pEnd = pts[pts.length - 1];
      const relPts = pts.map((p) => ({ x: p.x - pStart.x, y: p.y - pStart.y }));
      elements.push({
        id: makeExcaliId(),
        type: tool === 'double_arrow' ? 'arrow' : (tool as ExcaliElement['type']),
        x: pStart.x,
        y: pStart.y,
        width: pEnd.x - pStart.x,
        height: pEnd.y - pStart.y,
        strokeColor,
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth,
        strokeStyle,
        roughness: 0,
        opacity,
        roundness: 'round',
        seed: makeSeed(),
        points: relPts.length >= 2 ? relPts : [{ x: 0, y: 0 }, { x: pEnd.x - pStart.x, y: pEnd.y - pStart.y }],
        curved: tool === 'curve',
        startArrowhead: tool === 'double_arrow' ? 'arrow' : 'none',
        endArrowhead: tool === 'arrow' || tool === 'double_arrow' ? 'arrow' : 'none',
        layerId,
        blendMode,
      });
      continue;
    }

    if (
      tool === 'rect' ||
      tool === 'rounded_rect' ||
      tool === 'ellipse' ||
      tool === 'triangle' ||
      tool === 'right_triangle' ||
      tool === 'diamond' ||
      tool === 'hexagon' ||
      tool === 'star' ||
      tool === 'callout_bubble'
    ) {
      const p0 = pts[0];
      const p1 = pts[pts.length - 1];
      const minX = Math.min(p0.x, p1.x);
      const minY = Math.min(p0.y, p1.y);
      const w = Math.max(12, Math.abs(p1.x - p0.x));
      const h = Math.max(12, Math.abs(p1.y - p0.y));
      const elType: ExcaliElement['type'] =
        tool === 'rect' || tool === 'rounded_rect'
          ? 'rectangle'
          : (tool as ExcaliElement['type']);

      elements.push({
        id: makeExcaliId(),
        type: elType,
        x: minX,
        y: minY,
        width: w,
        height: h,
        strokeColor,
        backgroundColor: s.filled ? s.fillColor || strokeColor : 'transparent',
        fillStyle: 'solid',
        strokeWidth,
        strokeStyle,
        roughness: 0,
        opacity,
        roundness: tool === 'rect' ? 'sharp' : 'round',
        seed: makeSeed(),
        text: s.text,
        layerId,
        blendMode,
      });
      continue;
    }

    // Freedraw / Paint / Krita brush stroke
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const relPts = pts.map((p) => ({ x: p.x - minX, y: p.y - minY }));
    elements.push({
      id: makeExcaliId(),
      type: 'freedraw',
      x: minX,
      y: minY,
      width: Math.max(8, maxX - minX),
      height: Math.max(8, maxY - minY),
      strokeColor,
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth,
      strokeStyle,
      roughness: 0,
      opacity,
      roundness: 'round',
      seed: makeSeed(),
      points: relPts,
      brushKind: normalizeBrush(tool),
      layerId,
      blendMode,
    });
  }

  return {
    title,
    viewport: { x: 0, y: 0, zoom: 1 },
    showGrid: false,
    snapToGrid: false,
    viewBackgroundColor,
    paperPattern: 'plain',
    symmetryMode: 'off',
    activeLayer: 2,
    hiddenLayers: [],
    viewBgImage,
    viewBgOpacity,
    elements,
  };
}

/**
 * Convert legacy :::mindmap block payload into editable Jeevan Draw scene.
 */
export function convertMindMapPayloadToExcaliScene(rawPayload: string): ExcaliScene {
  try {
    const doc = parseMindMapDocument(rawPayload);
    const sheet =
      doc.sheets.find((s) => s.id === doc.activeSheetId) ?? doc.sheets[0];
    if (!sheet?.root) {
      return createDefaultExcaliScene('Jeevan Draw · Mind Map', 'mindmap');
    }

    const elements: ExcaliElement[] = [];
    const nodeBoxMap = new Map<string, ExcaliElement>();

    const layoutTree = (
      node: MindMapNode,
      depth: number,
      startY: number,
      parentElId?: string,
      inheritColor?: string
    ): number => {
      const palette = ['#4f46e5', '#059669', '#f08c00', '#0284c7', '#e11d48', '#7c3aed'];
      const stroke = node.color || inheritColor || palette[depth % palette.length];
      const bg =
        depth === 0
          ? '#e0e7ff'
          : depth === 1
            ? '#ecfdf5'
            : '#f8fafc';
      const w = Math.max(138, Math.min(220, (node.text?.length || 6) * 8 + 44));
      const h = depth === 0 ? 60 : 48;
      const x = 60 + depth * 230;

      const children = node.children || [];
      let myY = startY;
      let cursorY = startY;
      const myElId = makeExcaliId();

      if (children.length > 0 && !node.collapsed) {
        const childPositions: number[] = [];
        for (let ci = 0; ci < children.length; ci++) {
          const chColor = depth === 0 ? palette[(ci + 1) % palette.length] : stroke;
          const nextCursor = layoutTree(children[ci], depth + 1, cursorY, myElId, chColor);
          childPositions.push((cursorY + nextCursor - 66) / 2);
          cursorY = nextCursor;
        }
        myY = Math.round(
          (childPositions[0] + childPositions[childPositions.length - 1]) / 2
        );
      } else {
        cursorY = startY + 66;
      }

      const el: ExcaliElement = {
        id: myElId,
        type: 'mindmap_node',
        mindmapRole: depth === 0 ? 'root' : depth === 1 ? 'branch' : 'leaf',
        parentId: parentElId,
        x,
        y: myY,
        width: w,
        height: h,
        strokeColor: stroke,
        backgroundColor: bg,
        fillStyle: 'solid',
        strokeWidth: depth === 0 ? 2.5 : 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: node.text || 'Topic',
        fontSize: depth === 0 ? 17 : 15,
        fontFamily: 'hand',
        textAlign: 'center',
      };
      elements.push(el);
      nodeBoxMap.set(myElId, el);

      if (parentElId) {
        const parentBox = nodeBoxMap.get(parentElId);
        if (parentBox) {
          elements.push({
            id: makeExcaliId(),
            type: 'arrow',
            x: parentBox.x + parentBox.width,
            y: parentBox.y + parentBox.height / 2,
            width: el.x - (parentBox.x + parentBox.width),
            height: el.y + el.height / 2 - (parentBox.y + parentBox.height / 2),
            strokeColor: stroke,
            backgroundColor: 'transparent',
            fillStyle: 'solid',
            strokeWidth: 2,
            strokeStyle: 'solid',
            roughness: 1,
            opacity: 100,
            seed: makeSeed(),
            points: [
              { x: 0, y: 0 },
              {
                x: el.x - (parentBox.x + parentBox.width),
                y: el.y + el.height / 2 - (parentBox.y + parentBox.height / 2),
              },
            ],
            curved: true,
            startArrowhead: 'none',
            endArrowhead: 'dot',
            startBindingId: parentBox.id,
            endBindingId: el.id,
          });
        }
      }

      return cursorY;
    };

    layoutTree(sheet.root, 0, 50);

    // Second pass: ensure all bound arrow endpoints match final parent Y after children centered
    const elMap = new Map(elements.map((e) => [e.id, e]));
    const synced = elements.map((el) => {
      if (el.type !== 'arrow' || !el.startBindingId || !el.endBindingId) return el;
      const a = elMap.get(el.startBindingId);
      const b = elMap.get(el.endBindingId);
      if (!a || !b) return el;
      const x1 = a.x + a.width;
      const y1 = a.y + a.height / 2;
      const x2 = b.x;
      const y2 = b.y + b.height / 2;
      return {
        ...el,
        x: x1,
        y: y1,
        width: x2 - x1,
        height: y2 - y1,
        points: [
          { x: 0, y: 0 },
          { x: x2 - x1, y: y2 - y1 },
        ],
      };
    });

    return {
      title: sheet.name ? `Jeevan Draw · ${sheet.name}` : 'Jeevan Draw · Mind Map',
      viewport: { x: 0, y: 0, zoom: 0.9 },
      showGrid: true,
      snapToGrid: false,
      viewBackgroundColor: 'auto',
      paperPattern: 'dots',
      symmetryMode: 'off',
      activeLayer: 2,
      hiddenLayers: [],
      elements: synced,
    };
  } catch {
    return createDefaultExcaliScene('Jeevan Draw · Mind Map', 'mindmap');
  }
}

/**
 * Convert legacy :::chart block payload into editable Jeevan Draw scene.
 */
export function convertChartPayloadToExcaliScene(rawPayload: string): ExcaliScene {
  try {
    const parsed = parseChartPayload(rawPayload);
    const kind = (['bar', 'pie', 'donut', 'line', 'area', 'radar'].includes(parsed.kind)
      ? parsed.kind
      : 'bar') as ExcaliElement['chartKind'];
    const chartEl: ExcaliElement = {
      id: makeExcaliId(),
      type: 'chart',
      chartKind: kind,
      chartData: (parsed.data || []).map((d) => ({
        label: d.label,
        value: d.value,
        color: d.color,
      })),
      x: 70,
      y: 55,
      width: 440,
      height: 270,
      strokeColor: '#334155',
      backgroundColor: '#ffffff',
      fillStyle: 'solid',
      strokeWidth: 1.5,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      roundness: 'round',
      seed: makeSeed(),
      text: parsed.title || 'Live Chart',
      fontSize: 14,
      fontFamily: 'sans',
      textAlign: 'left',
    };
    return {
      title: parsed.title ? `Jeevan Draw · ${parsed.title}` : 'Jeevan Draw · Charts',
      viewport: { x: 0, y: 0, zoom: 1 },
      showGrid: true,
      snapToGrid: false,
      viewBackgroundColor: 'auto',
      paperPattern: 'dots',
      symmetryMode: 'off',
      activeLayer: 2,
      hiddenLayers: [],
      elements: [chartEl],
    };
  } catch {
    return createDefaultExcaliScene('Jeevan Draw · Charts', 'chart');
  }
}

/**
 * Convert legacy :::network block payload into editable Jeevan Draw scene.
 */
export function convertNetworkPayloadToExcaliScene(rawPayload: string): ExcaliScene {
  try {
    const parsed = parseNetworkPayload(rawPayload);
    const idMap = new Map<string, string>();
    const elements: ExcaliElement[] = [];

    const mapKind = (t: string): ExcaliNetworkDeviceKind => {
      if (t === 'firewall') return 'ngfw';
      if (t === 'core_switch') return 'switch';
      if (t === 'phone') return 'pc';
      if (['ngfw', 'router', 'switch', 'ap', 'server', 'pc', 'cloud', 'vpn'].includes(t)) {
        return t as ExcaliNetworkDeviceKind;
      }
      return 'router';
    };

    const devMap = new Map<string, ExcaliElement>();
    for (const d of parsed.devices || []) {
      const el = createNetworkDeviceElement(
        mapKind(d.type),
        Number(d.x) || 80,
        Number(d.y) || 80,
        d.name,
        d.mgmtIp || d.interfaces?.[0]?.ip,
        d.zone || (d.vlans?.[0] ? `VLAN ${d.vlans[0].vlanId}` : '')
      );
      idMap.set(d.id, el.id);
      devMap.set(el.id, el);
      elements.push(el);
    }

    for (const lnk of parsed.links || []) {
      const aId = idMap.get(lnk.fromDeviceId);
      const bId = idMap.get(lnk.toDeviceId);
      if (!aId || !bId) continue;
      const a = devMap.get(aId);
      const b = devMap.get(bId);
      if (!a || !b) continue;
      const x1 = a.x + a.width / 2;
      const y1 = a.y + a.height / 2;
      const x2 = b.x + b.width / 2;
      const y2 = b.y + b.height / 2;
      elements.push({
        id: makeExcaliId(),
        type: 'arrow',
        x: x1,
        y: y1,
        width: x2 - x1,
        height: y2 - y1,
        strokeColor: lnk.cableType === 'fiber' ? '#f59e0b' : lnk.cableType === 'wireless' ? '#0d9488' : '#2563eb',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeStyle: lnk.cableType === 'wireless' || lnk.cableType === 'vpn' ? 'dashed' : 'solid',
        roughness: 0,
        opacity: 100,
        seed: makeSeed(),
        points: [
          { x: 0, y: 0 },
          { x: x2 - x1, y: y2 - y1 },
        ],
        text: lnk.label || lnk.speed || '',
        fontSize: 11,
        fontFamily: 'mono',
        startArrowhead: 'none',
        endArrowhead: 'arrow',
        startBindingId: a.id,
        endBindingId: b.id,
      });
    }

    return {
      title: parsed.title ? `Jeevan Draw · ${parsed.title}` : 'Jeevan Draw · Network Lab',
      viewport: { x: 0, y: 0, zoom: 0.85 },
      showGrid: true,
      snapToGrid: false,
      viewBackgroundColor: 'auto',
      paperPattern: 'dots',
      symmetryMode: 'off',
      activeLayer: 2,
      hiddenLayers: [],
      elements,
    };
  } catch {
    return createDefaultExcaliScene('Jeevan Draw · Network Lab', 'network');
  }
}

/**
 * Convert legacy :::mermaid block source into editable Jeevan Draw scene.
 */
export function convertMermaidBlockToExcaliScene(rawSource: string): ExcaliScene {
  return {
    title: 'Jeevan Draw · Flowchart',
    viewport: { x: 0, y: 0, zoom: 0.95 },
    showGrid: true,
    snapToGrid: false,
    viewBackgroundColor: 'auto',
    paperPattern: 'dots',
    symmetryMode: 'off',
    activeLayer: 2,
    hiddenLayers: [],
    elements: convertMermaidToExcaliElements(
      rawSource || 'graph LR\n  A[Start] --> B{Decision}\n  B -->|Yes| C[Done]'
    ),
  };
}
