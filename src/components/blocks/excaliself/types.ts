import type { TableSheetMeta } from '../tableSheetEngine';
import { getCachedAttachmentData } from '../../../lib/attachmentStore';

export type ExcaliTool =
  | 'hand'
  | 'select'
  | 'select_lasso'
  | 'free_select'
  | 'select_wand'
  | 'magnifier'
  | 'polygon'
  | 'rectangle'
  | 'rounded_rect'
  | 'diamond'
  | 'ellipse'
  | 'triangle'
  | 'right_triangle'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'star'
  | 'cross_plus'
  | 'parallelogram'
  | 'cylinder'
  | 'cloud'
  | 'document_box'
  | 'callout_bubble'
  | 'curve'
  | 's_curve'
  | 'step_line'
  | 'wavy_line'
  | 'arrow'
  | 'double_arrow'
  | 'line'
  | 'graph_axes'
  | 'cube_3d'
  | 'sphere_3d'
  | 'cone_3d'
  | 'pyramid_3d'
  | 'hemisphere_top'
  | 'hemisphere_bottom'
  | 'stacked_ovals'
  | 'net_cable'
  | 'freedraw'
  | 'pen_fine'
  | 'fountain_pen'
  | 'ballpoint'
  | 'brush_pen'
  | 'pencil_hb'
  | 'pencil_2b'
  | 'pencil_6b'
  | 'calligraphy'
  | 'marker'
  | 'dry_brush'
  | 'airbrush'
  | 'spray_can'
  | 'spatter_brush'
  | 'charcoal'
  | 'watercolor'
  | 'oil_paint'
  | 'palette_knife'
  | 'crayon'
  | 'neon_glow'
  | 'pixel_brush'
  | 'smudge_blend'
  | 'ink_splatter'
  | 'highlighter'
  | 'stipple'
  | 'tape'
  | 'text'
  | 'frame'
  | 'image'
  | 'sticky'
  | 'card'
  | 'mindmap_node'
  | 'bucket'
  | 'eyedropper'
  | 'eraser'
  | 'laser';

export type ExcaliElementType =
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'triangle'
  | 'right_triangle'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'star'
  | 'cross_plus'
  | 'parallelogram'
  | 'cylinder'
  | 'cloud'
  | 'document_box'
  | 'callout_bubble'
  | 'curve'
  | 's_curve'
  | 'step_line'
  | 'wavy_line'
  | 'arrow'
  | 'line'
  | 'graph_axes'
  | 'cube_3d'
  | 'sphere_3d'
  | 'cone_3d'
  | 'pyramid_3d'
  | 'hemisphere_top'
  | 'hemisphere_bottom'
  | 'stacked_ovals'
  | 'freedraw'
  | 'text'
  | 'frame'
  | 'image'
  | 'table'
  | 'sticker'
  | 'sticky'
  | 'card'
  | 'note_card'
  | 'mindmap_node'
  | 'chart'
  | 'network_node';

export type ExcaliLayerId = number | string;

export interface ExcaliLayerMeta {
  id: ExcaliLayerId;
  name: string;
  hidden?: boolean;
  locked?: boolean;
  color?: string;
}

export type ExcaliTapePattern =
  | 'solid'
  | 'checkered'
  | 'striped'
  | 'dotted'
  | 'grid'
  | 'chevron'
  | 'ribbon'
  | 'floral'
  | 'sheer';
export type ExcaliTapeEndStyle = 'straight' | 'torn';
export type ExcaliTapeDrawMode = 'rectangle' | 'line' | 'free';

export interface ExcaliImageCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const DEFAULT_EXCALI_LAYERS: ExcaliLayerMeta[] = [
  { id: 1, name: 'Background / Sketch' },
  { id: 2, name: 'Main Drawing' },
  { id: 3, name: 'Ink & Details' },
  { id: 4, name: 'Highlights & Notes' },
];

export type ExcaliBrushKind =
  | 'pen'
  | 'pen_fine'
  | 'fountain_pen'
  | 'ballpoint'
  | 'brush_pen'
  | 'pencil_hb'
  | 'pencil_2b'
  | 'pencil_6b'
  | 'calligraphy'
  | 'marker'
  | 'dry_brush'
  | 'airbrush'
  | 'spray_can'
  | 'spatter_brush'
  | 'charcoal'
  | 'watercolor'
  | 'oil_paint'
  | 'palette_knife'
  | 'crayon'
  | 'neon_glow'
  | 'pixel_brush'
  | 'smudge_blend'
  | 'ink_splatter'
  | 'highlighter'
  | 'stipple'
  | 'tape'
  | 'eraser_paint';

export type ExcaliSymmetryMode =
  | 'off'
  | 'horizontal'
  | 'vertical'
  | 'quad'
  | 'mandala6'
  | 'mandala8'
  | 'mandala12';

export type ExcaliBlendMode = 'normal' | 'multiply' | 'screen' | 'overlay';

export type ExcaliPaperKind =
  | 'plain'
  | 'dots'
  | 'grid'
  | 'ruled'
  | 'isometric'
  | 'cornell'
  | 'perspective'
  | 'planner_daily'
  | 'planner_weekly'
  | 'meeting'
  | 'music';

export type ExcaliPageMode = 'infinite' | 'paged';
export type ExcaliPageSize = 'a4' | 'a5' | 'letter' | 'square';
export type ExcaliInputMode = 'auto' | 'stylus' | 'touch';

export interface ExcaliPageMeta {
  id: string;
  label?: string;
  paperPattern?: ExcaliPaperKind;
  pageSize?: ExcaliPageSize;
  backgroundColor?: string;
}

export type ExcaliStabilizerLevel = 'off' | 'basic' | 'weighted';

export type ExcaliChartKind = 'bar' | 'pie' | 'donut' | 'line' | 'area' | 'radar';

export interface ExcaliChartDatum {
  label: string;
  value: number;
  color: string;
}

export type ExcaliNetworkDeviceKind =
  | 'ngfw'
  | 'firewall'
  | 'router'
  | 'core_switch'
  | 'switch'
  | 'ap'
  | 'server'
  | 'pc'
  | 'phone'
  | 'cloud'
  | 'vpn';

export type ExcaliCableKind =
  | 'copper'
  | 'crossover'
  | 'fiber'
  | 'wan'
  | 'console'
  | 'wireless'
  | 'vpn';

export type UnifiedStudioStarter =
  | 'blank'
  | 'paint'
  | 'mindmap'
  | 'chart'
  | 'flowchart'
  | 'network';

export type ExcaliFillStyle = 'hachure' | 'cross-hatch' | 'solid';
export type ExcaliStrokeStyle = 'solid' | 'dashed' | 'dotted';
export type ExcaliFontFamily = 'hand' | 'sans' | 'mono';
export type ExcaliArrowhead = 'none' | 'arrow' | 'triangle' | 'dot' | 'bar';

export interface ExcaliPoint {
  x: number;
  y: number;
  /** Optional normalized pointer pressure in [0, 1] (INK-1). */
  p?: number;
  /** Optional relative stroke timestamp in ms (INK-1). */
  t?: number;
}

export interface ExcaliElement {
  id: string;
  type: ExcaliElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  strokeColor: string;
  backgroundColor: string;
  fillStyle: ExcaliFillStyle;
  strokeWidth: number;
  strokeStyle: ExcaliStrokeStyle;
  roughness: 0 | 1 | 2;
  opacity: number;
  roundness?: 'sharp' | 'round';
  seed: number;
  text?: string;
  cardBody?: string;
  fontSize?: number;
  fontFamily?: ExcaliFontFamily;
  textAlign?: 'left' | 'center' | 'right';
  points?: ExcaliPoint[]; // Relative to (x, y) for arrow / line / curve / s_curve / step_line / freedraw
  startArrowhead?: ExcaliArrowhead;
  endArrowhead?: ExcaliArrowhead;
  curved?: boolean;
  startBindingId?: string;
  endBindingId?: string;
  imageDataUrl?: string;
  attachmentId?: string;
  attachmentMimeType?: string;
  crop?: ExcaliImageCrop;
  tableRows?: string[][];
  tableMeta?: TableSheetMeta;
  stickerId?: string;
  locked?: boolean;
  groupId?: string;
  // Paint & Krita brushes, Layers, Blend Modes & Study Masking Tape
  brushKind?: ExcaliBrushKind;
  layerId?: ExcaliLayerId;
  blendMode?: ExcaliBlendMode;
  tapeRevealed?: boolean;
  tapePattern?: ExcaliTapePattern;
  tapeEndStyle?: ExcaliTapeEndStyle;
  // Embedded Live Workspace Note Card
  noteId?: string;
  noteSnippet?: string;
  // Mind Map node metadata
  mindmapRole?: 'root' | 'branch' | 'leaf';
  parentId?: string;
  // Live Chart Widget metadata
  chartKind?: ExcaliChartKind;
  chartData?: ExcaliChartDatum[];
  // Network & Cisco Packet Tracer Lab metadata
  deviceKind?: ExcaliNetworkDeviceKind;
  ipAddress?: string;
  vlanTag?: string;
  netGateway?: string;
  netPorts?: string;
  cableKind?: ExcaliCableKind;
  linkStatus?: 'up' | 'down';
  linkSpeed?: string;
  fromPort?: string;
  toPort?: string;
  // INK-1 additive metadata (strictly optional so legacy notes load identically)
  pageId?: string;
  audioId?: string;
  audioOffsetMs?: number;
  ocrText?: string;
  // INK-4.2 additive MS Paint transforms
  skewX?: number;
  skewY?: number;
  flipX?: boolean;
  flipY?: boolean;
  // INK-4.3 MS Paint pixel free-select hole mask (world/local polygon) & floating cutout outline
  cutMaskPoly?: ExcaliPoint[];
  isCutout?: boolean;
  cutoutPoly?: ExcaliPoint[];
  // Draw UX enhancements (strictly optional additive fields)
  tapeDrawMode?: ExcaliTapeDrawMode;
  tapeTransparent?: boolean;
  textBold?: boolean;
  textItalic?: boolean;
  textUnderline?: boolean;
  lineHeight?: number;
  isRainbow?: boolean;
  highlighterTip?: 'flat' | 'round';
  laserColor?: string;
}

export interface ExcaliScene {
  title: string;
  viewport: { x: number; y: number; zoom: number };
  showGrid: boolean;
  snapToGrid: boolean;
  viewBackgroundColor: string;
  paperPattern?: ExcaliPaperKind;
  symmetryMode?: ExcaliSymmetryMode;
  activeLayer?: ExcaliLayerId;
  hiddenLayers?: ExcaliLayerId[];
  layers?: ExcaliLayerMeta[];
  viewBgImage?: string;
  viewBgAttachmentId?: string;
  viewBgOpacity?: number;
  // INK-1 additive scene fields
  pageMode?: ExcaliPageMode;
  pageSize?: ExcaliPageSize;
  pages?: ExcaliPageMeta[];
  activePageId?: string;
  minimapOpen?: boolean;
  inputMode?: ExcaliInputMode;
  // INK-4.2 per-block inline cardless Zen mode
  inlineZen?: boolean;
  // INK-4.3 cached inline preview (prefer attachment ID so note JSON stays tiny)
  previewAttachmentId?: string;
  previewDataUrl?: string;
  previewUpdatedAt?: number;
  elements: ExcaliElement[];
}

export interface ExcaliBoardWorkspaceRef {
  noteId: string;
  noteTitle: string;
  boardTitle: string;
  kind: 'excaliself' | 'spatial';
  elementCount: number;
  searchableText: string;
}

export const EXCALI_STROKE_COLORS = [
  '#1e1e1e',
  '#475569',
  '#ffffff',
  '#e03131',
  '#e11d48',
  '#f08c00',
  '#eab308',
  '#2f9e44',
  '#0d9488',
  '#0c8599',
  '#1971c2',
  '#4f46e5',
  '#6741d9',
  '#be4bdb',
  '#9c36b5',
  '#8b5a2b',
];

export const EXCALI_BG_COLORS = [
  'transparent',
  '#ffffff',
  '#f1f3f5',
  '#ffc9c9',
  '#ffd8a8',
  '#ffec99',
  '#d8f5a2',
  '#b2f2bb',
  '#99e9f2',
  '#a5d8ff',
  '#bac8ff',
  '#d0bfff',
  '#eebefa',
  '#fcc2d7',
  '#1e293b',
  '#14532d',
];

export const EXCALI_COMBINED_COLORS = [
  'transparent',
  '#1e1e1e',
  '#475569',
  '#f1f3f5',
  '#ffffff',
  '#e03131',
  '#ffc9c9',
  '#e11d48',
  '#fcc2d7',
  '#f08c00',
  '#ffd8a8',
  '#eab308',
  '#ffec99',
  '#2f9e44',
  '#d8f5a2',
  '#b2f2bb',
  '#0d9488',
  '#0c8599',
  '#99e9f2',
  '#1971c2',
  '#a5d8ff',
  '#4f46e5',
  '#bac8ff',
  '#6741d9',
  '#d0bfff',
  '#be4bdb',
  '#eebefa',
  '#9c36b5',
  '#8b5a2b',
  '#1e293b',
  '#14532d',
];

export const EXCALI_CANVAS_BGS = [
  { id: 'auto', label: 'Theme Default', value: 'auto' },
  { id: 'paper', label: 'Warm Paper', value: '#fdfcf8' },
  { id: 'white', label: 'Pure White', value: '#ffffff' },
  { id: 'cream', label: 'Ivory Cream', value: '#fef9c3' },
  { id: 'slate', label: 'Cool Slate', value: '#f8fafc' },
  { id: 'mint', label: 'Soft Mint', value: '#ecfdf5' },
  { id: 'sky', label: 'Blueprint Sky', value: '#eff6ff' },
  { id: 'blush', label: 'Rose Chalk', value: '#fff1f2' },
  { id: 'greenboard', label: 'Chalkboard Green', value: '#15803d' },
  { id: 'night', label: 'Dark Board', value: '#12151c' },
];

export const NETWORK_DEVICE_META: Record<
  ExcaliNetworkDeviceKind,
  {
    label: string;
    short: string;
    stroke: string;
    bg: string;
    defaultIp: string;
    defaultPorts: string;
  }
> = {
  ngfw: {
    label: 'NGFW Firewall',
    short: 'NGFW',
    stroke: '#dc2626',
    bg: '#fee2e2',
    defaultIp: '10.0.0.1/24',
    defaultPorts: 'WAN1 · LAN · DMZ',
  },
  firewall: {
    label: 'Cisco ASA FW',
    short: 'ASA',
    stroke: '#ea580c',
    bg: '#ffedd5',
    defaultIp: '172.16.0.1/24',
    defaultPorts: 'Gi0/0 · Gi0/1',
  },
  router: {
    label: 'ISR Router',
    short: 'RTR',
    stroke: '#2563eb',
    bg: '#dbeafe',
    defaultIp: '192.168.1.1/24',
    defaultPorts: 'Gi0/0/0 · S0/1/0',
  },
  core_switch: {
    label: 'L3 Core Switch',
    short: 'L3-SW',
    stroke: '#0284c7',
    bg: '#e0f2fe',
    defaultIp: '10.10.0.1/24',
    defaultPorts: 'Te1/0/1 · Te1/0/2',
  },
  switch: {
    label: 'Access Switch',
    short: 'SW',
    stroke: '#0d9488',
    bg: '#ccfbf1',
    defaultIp: '10.10.0.2/24',
    defaultPorts: 'Gi0/1–24 · Fa0/1',
  },
  ap: {
    label: 'Wi-Fi 6E AP',
    short: 'AP',
    stroke: '#7c3aed',
    bg: '#ede9fe',
    defaultIp: '10.10.20.5/24',
    defaultPorts: 'Dot11 · Eth0 PoE',
  },
  server: {
    label: 'Server / VM',
    short: 'SRV',
    stroke: '#059669',
    bg: '#d1fae5',
    defaultIp: '10.10.10.20/24',
    defaultPorts: 'eth0 · ens192',
  },
  pc: {
    label: 'PC Workstation',
    short: 'PC',
    stroke: '#334155',
    bg: '#f1f5f9',
    defaultIp: '10.10.20.42/24',
    defaultPorts: 'Fa0 DHCP',
  },
  phone: {
    label: 'IP Phone / VoIP',
    short: 'VOIP',
    stroke: '#0f766e',
    bg: '#ccfbf1',
    defaultIp: '10.10.30.15/24',
    defaultPorts: 'SW-Port · PC-Pass',
  },
  cloud: {
    label: 'ISP / WAN',
    short: 'WAN',
    stroke: '#475569',
    bg: '#e2e8f0',
    defaultIp: '203.0.113.1/30',
    defaultPorts: 'BGP AS65001',
  },
  vpn: {
    label: 'VPN Gateway',
    short: 'VPN',
    stroke: '#9333ea',
    bg: '#f3e8ff',
    defaultIp: '172.16.10.1/24',
    defaultPorts: 'tun0 IPsec/IKEv2',
  },
};

export const NETWORK_CABLE_META: Record<
  ExcaliCableKind,
  {
    label: string;
    short: string;
    color: string;
    strokeStyle: ExcaliStrokeStyle;
    speed: string;
    fromPort: string;
    toPort: string;
  }
> = {
  copper: {
    label: 'Copper Straight',
    short: 'Eth',
    color: '#16a34a',
    strokeStyle: 'solid',
    speed: '1G',
    fromPort: 'Gi0/1',
    toPort: 'Fa0/1',
  },
  crossover: {
    label: 'Copper Crossover',
    short: 'X-Over',
    color: '#22c55e',
    strokeStyle: 'dashed',
    speed: '1G',
    fromPort: 'Gi0/1',
    toPort: 'Gi0/2',
  },
  fiber: {
    label: 'Fiber Optic',
    short: 'SFP+',
    color: '#f59e0b',
    strokeStyle: 'solid',
    speed: '10G SFP+',
    fromPort: 'Te1/0/1',
    toPort: 'Te1/0/2',
  },
  wan: {
    label: 'Serial / WAN',
    short: 'WAN',
    color: '#dc2626',
    strokeStyle: 'solid',
    speed: 'WAN T1/1G',
    fromPort: 'S0/0/0',
    toPort: 'WAN1',
  },
  console: {
    label: 'Console (9600)',
    short: 'Con',
    color: '#0284c7',
    strokeStyle: 'solid',
    speed: 'RS-232',
    fromPort: 'RS232',
    toPort: 'Con0',
  },
  wireless: {
    label: 'Wireless Wi-Fi',
    short: 'Wi-Fi',
    color: '#8b5cf6',
    strokeStyle: 'dotted',
    speed: 'Wi-Fi 6E',
    fromPort: 'Dot11',
    toPort: 'Wlan0',
  },
  vpn: {
    label: 'IPsec VPN Tunnel',
    short: 'IPsec',
    color: '#0ea5e9',
    strokeStyle: 'dashed',
    speed: 'AES-256',
    fromPort: 'tun0',
    toPort: 'tun0',
  },
};

export const DEFAULT_CHART_DATA: ExcaliChartDatum[] = [
  { label: 'Design', value: 42, color: '#4f46e5' },
  { label: 'Build', value: 68, color: '#059669' },
  { label: 'Tests', value: 34, color: '#f59e0b' },
  { label: 'Launch', value: 52, color: '#e11d48' },
];

export function makeExcaliId(): string {
  return `ex_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function makeSeed(): number {
  return Math.floor(Math.random() * 1_000_000) + 1;
}

export function createMindMapStarterElements(originX = 60, originY = 120): ExcaliElement[] {
  const rootId = makeExcaliId();
  const b1Id = makeExcaliId();
  const b2Id = makeExcaliId();
  const b3Id = makeExcaliId();
  const leafId = makeExcaliId();

  const root: ExcaliElement = {
    id: rootId,
    type: 'mindmap_node',
    mindmapRole: 'root',
    x: originX,
    y: originY + 55,
    width: 175,
    height: 62,
    strokeColor: '#4f46e5',
    backgroundColor: '#e0e7ff',
    fillStyle: 'solid',
    strokeWidth: 2.5,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    roundness: 'round',
    seed: makeSeed(),
    text: 'Central Topic',
    fontSize: 17,
    fontFamily: 'hand',
    textAlign: 'center',
  };

  const branches: Array<{
    id: string;
    y: number;
    label: string;
    stroke: string;
    bg: string;
  }> = [
    { id: b1Id, y: originY - 35, label: 'Key Ideas', stroke: '#059669', bg: '#d1fae5' },
    { id: b2Id, y: originY + 58, label: 'Action Steps', stroke: '#f08c00', bg: '#ffec99' },
    { id: b3Id, y: originY + 150, label: 'Resources', stroke: '#e03131', bg: '#ffe3e3' },
  ];

  const els: ExcaliElement[] = [root];

  for (const b of branches) {
    els.push({
      id: b.id,
      type: 'mindmap_node',
      mindmapRole: 'branch',
      parentId: rootId,
      x: originX + 255,
      y: b.y,
      width: 155,
      height: 52,
      strokeColor: b.stroke,
      backgroundColor: b.bg,
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      roundness: 'round',
      seed: makeSeed(),
      text: b.label,
      fontSize: 15,
      fontFamily: 'hand',
      textAlign: 'center',
    });
    els.push({
      id: makeExcaliId(),
      type: 'arrow',
      x: root.x + root.width,
      y: root.y + root.height / 2,
      width: 80,
      height: b.y + 26 - (root.y + root.height / 2),
      strokeColor: b.stroke,
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      seed: makeSeed(),
      points: [
        { x: 0, y: 0 },
        { x: 80, y: b.y + 26 - (root.y + root.height / 2) },
      ],
      curved: true,
      startArrowhead: 'none',
      endArrowhead: 'dot',
      startBindingId: rootId,
      endBindingId: b.id,
    });
  }

  els.push({
    id: leafId,
    type: 'mindmap_node',
    mindmapRole: 'leaf',
    parentId: b1Id,
    x: originX + 475,
    y: originY - 35,
    width: 145,
    height: 48,
    strokeColor: '#059669',
    backgroundColor: '#ecfdf5',
    fillStyle: 'solid',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    roundness: 'round',
    seed: makeSeed(),
    text: 'Sub-topic',
    fontSize: 14,
    fontFamily: 'hand',
    textAlign: 'center',
  });
  els.push({
    id: makeExcaliId(),
    type: 'arrow',
    x: originX + 410,
    y: originY - 9,
    width: 65,
    height: 0,
    strokeColor: '#059669',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1.8,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    seed: makeSeed(),
    points: [
      { x: 0, y: 0 },
      { x: 65, y: 0 },
    ],
    curved: true,
    startArrowhead: 'none',
    endArrowhead: 'none',
    startBindingId: b1Id,
    endBindingId: leafId,
  });

  return els;
}

export function createChartStarterElement(
  kind: ExcaliChartKind = 'bar',
  originX = 80,
  originY = 55
): ExcaliElement {
  return {
    id: makeExcaliId(),
    type: 'chart',
    chartKind: kind,
    chartData: DEFAULT_CHART_DATA.map((d) => ({ ...d })),
    x: originX,
    y: originY,
    width: 390,
    height: 255,
    strokeColor: '#334155',
    backgroundColor: '#ffffff',
    fillStyle: 'solid',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    roughness: 0,
    opacity: 100,
    roundness: 'round',
    seed: makeSeed(),
    text: 'Quarterly Metrics',
    fontSize: 14,
    fontFamily: 'sans',
    textAlign: 'left',
  };
}

export function createNetworkDeviceElement(
  deviceKind: ExcaliNetworkDeviceKind,
  x: number,
  y: number,
  customLabel?: string,
  ipAddress?: string,
  vlanTag?: string,
  netGateway?: string,
  netPorts?: string
): ExcaliElement {
  const meta = NETWORK_DEVICE_META[deviceKind];
  return {
    id: makeExcaliId(),
    type: 'network_node',
    deviceKind,
    ipAddress: ipAddress ?? meta.defaultIp,
    vlanTag: vlanTag ?? (deviceKind === 'ngfw' || deviceKind === 'firewall' ? 'ACL: Strict' : deviceKind === 'switch' || deviceKind === 'core_switch' ? 'VLAN 10/20' : ''),
    netGateway: netGateway ?? (deviceKind === 'cloud' ? 'BGP Peer' : '10.10.0.1'),
    netPorts: netPorts ?? meta.defaultPorts,
    x,
    y,
    width: 158,
    height: 76,
    strokeColor: meta.stroke,
    backgroundColor: meta.bg,
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 0,
    opacity: 100,
    roundness: 'round',
    seed: makeSeed(),
    text: customLabel ?? meta.label,
    fontSize: 13,
    fontFamily: 'sans',
    textAlign: 'center',
  };
}

export function createNetworkLabStarterElements(originX = 45, originY = 55): ExcaliElement[] {
  const wan = createNetworkDeviceElement('cloud', originX, originY + 85, 'ISP / WAN', '203.0.113.1/30', 'BGP AS65001');
  const fw = createNetworkDeviceElement('ngfw', originX + 205, originY + 85, 'Edge NGFW', '10.0.0.1/24', 'DMZ + NAT');
  const sw = createNetworkDeviceElement('core_switch', originX + 410, originY + 85, 'Core Switch', '10.10.0.2/24', 'VLAN 10/20');
  const srv = createNetworkDeviceElement('server', originX + 615, originY + 10, 'App Server', '10.10.10.20/24', 'VLAN 10');
  const ap = createNetworkDeviceElement('ap', originX + 615, originY + 155, 'Office Wi-Fi', '10.10.20.5/24', 'VLAN 20');

  const link = (
    a: ExcaliElement,
    b: ExcaliElement,
    label: string,
    cableKind: ExcaliCableKind,
    fromPort: string,
    toPort: string
  ): ExcaliElement => {
    const cm = NETWORK_CABLE_META[cableKind];
    return {
      id: makeExcaliId(),
      type: 'arrow',
      x: a.x + a.width,
      y: a.y + a.height / 2,
      width: b.x - (a.x + a.width),
      height: b.y + b.height / 2 - (a.y + a.height / 2),
      strokeColor: cm.color,
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: cm.strokeStyle,
      roughness: 0,
      opacity: 100,
      seed: makeSeed(),
      points: [
        { x: 0, y: 0 },
        { x: b.x - (a.x + a.width), y: b.y + b.height / 2 - (a.y + a.height / 2) },
      ],
      text: label,
      fontSize: 11,
      fontFamily: 'mono',
      startArrowhead: 'none',
      endArrowhead: 'none',
      startBindingId: a.id,
      endBindingId: b.id,
      cableKind,
      linkStatus: 'up',
      linkSpeed: cm.speed,
      fromPort,
      toPort,
    };
  };

  return [
    wan,
    fw,
    sw,
    srv,
    ap,
    link(wan, fw, 'WAN 1G', 'wan', 'S0/0', 'WAN1'),
    link(fw, sw, '10G Trunk', 'fiber', 'LAN', 'Te1/0/1'),
    link(sw, srv, 'VLAN 10', 'copper', 'Gi0/1', 'eth0'),
    link(sw, ap, 'PoE+ 1G', 'copper', 'Gi0/2', 'Eth0'),
  ];
}

export function createDefaultExcaliScene(
  title = 'Jeevan Draw',
  starter: UnifiedStudioStarter = 'blank'
): ExcaliScene {
  if (starter === 'mindmap') {
    return {
      title: title === 'Jeevan Draw' ? 'Jeevan Draw · Mind Map' : title,
      viewport: { x: 0, y: 0, zoom: 0.9 },
      showGrid: true,
      snapToGrid: false,
      viewBackgroundColor: 'auto',
      paperPattern: 'dots',
      symmetryMode: 'off',
      activeLayer: 2,
      hiddenLayers: [],
      elements: createMindMapStarterElements(),
    };
  }
  if (starter === 'chart') {
    return {
      title: title === 'Jeevan Draw' ? 'Jeevan Draw · Charts' : title,
      viewport: { x: 0, y: 0, zoom: 1 },
      showGrid: true,
      snapToGrid: false,
      viewBackgroundColor: 'auto',
      paperPattern: 'dots',
      symmetryMode: 'off',
      activeLayer: 2,
      hiddenLayers: [],
      elements: [createChartStarterElement('bar')],
    };
  }
  if (starter === 'network') {
    return {
      title: title === 'Jeevan Draw' ? 'Jeevan Draw · Network Lab' : title,
      viewport: { x: 0, y: 0, zoom: 0.85 },
      showGrid: true,
      snapToGrid: false,
      viewBackgroundColor: 'auto',
      paperPattern: 'dots',
      symmetryMode: 'off',
      activeLayer: 2,
      hiddenLayers: [],
      elements: createNetworkLabStarterElements(),
    };
  }
  if (starter === 'flowchart') {
    return {
      title: title === 'Jeevan Draw' ? 'Jeevan Draw · Flowchart' : title,
      viewport: { x: 0, y: 0, zoom: 0.95 },
      showGrid: true,
      snapToGrid: false,
      viewBackgroundColor: 'auto',
      paperPattern: 'dots',
      symmetryMode: 'off',
      activeLayer: 2,
      hiddenLayers: [],
      elements: convertMermaidToExcaliElements(
        'graph LR\n  Start((Start)) --> Check{Review?}\n  Check -->|Approve| Ship[Ship Live]\n  Check -->|Revise| Edit[Refine Draft]'
      ),
    };
  }
  if (starter === 'paint') {
    return {
      title: title === 'Jeevan Draw' ? 'Jeevan Draw · Paint & Sketch' : title,
      viewport: { x: 0, y: 0, zoom: 1 },
      showGrid: false,
      snapToGrid: false,
      viewBackgroundColor: 'auto',
      paperPattern: 'plain',
      symmetryMode: 'off',
      activeLayer: 2,
      hiddenLayers: [],
      elements: [],
    };
  }

  // Default balanced starter showing interactive shapes & arrows
  return {
    title,
    viewport: { x: 0, y: 0, zoom: 1 },
    showGrid: true,
    snapToGrid: false,
    viewBackgroundColor: 'auto',
    paperPattern: 'dots',
    symmetryMode: 'off',
    activeLayer: 2,
    hiddenLayers: [],
    elements: [
      {
        id: 'ex_demo_1',
        type: 'rectangle',
        x: 60,
        y: 80,
        width: 165,
        height: 78,
        strokeColor: '#1971c2',
        backgroundColor: '#a5d8ff',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: 'round',
        seed: 10421,
        text: 'Idea / Sketch',
        fontSize: 17,
        fontFamily: 'hand',
        textAlign: 'center',
      },
      {
        id: 'ex_demo_2',
        type: 'diamond',
        x: 295,
        y: 66,
        width: 138,
        height: 106,
        strokeColor: '#f08c00',
        backgroundColor: '#ffec99',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: 'sharp',
        seed: 20489,
        text: 'Refine?',
        fontSize: 16,
        fontFamily: 'hand',
        textAlign: 'center',
      },
      {
        id: 'ex_demo_3',
        type: 'ellipse',
        x: 500,
        y: 80,
        width: 155,
        height: 78,
        strokeColor: '#2f9e44',
        backgroundColor: '#b2f2bb',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: 'round',
        seed: 30912,
        text: 'Ship It!',
        fontSize: 17,
        fontFamily: 'hand',
        textAlign: 'center',
      },
      {
        id: 'ex_demo_a1',
        type: 'arrow',
        x: 225,
        y: 119,
        width: 70,
        height: 0,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: 40111,
        points: [
          { x: 0, y: 0 },
          { x: 70, y: 0 },
        ],
        startArrowhead: 'none',
        endArrowhead: 'arrow',
        startBindingId: 'ex_demo_1',
        endBindingId: 'ex_demo_2',
      },
      {
        id: 'ex_demo_a2',
        type: 'arrow',
        x: 433,
        y: 119,
        width: 67,
        height: 0,
        strokeColor: '#2f9e44',
        backgroundColor: 'transparent',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: 50222,
        points: [
          { x: 0, y: 0 },
          { x: 67, y: 0 },
        ],
        text: 'Yes',
        fontSize: 14,
        fontFamily: 'hand',
        startArrowhead: 'none',
        endArrowhead: 'arrow',
        startBindingId: 'ex_demo_2',
        endBindingId: 'ex_demo_3',
      },
    ],
  };
}

export function sanitizeExcaliScene(raw: unknown, fallbackTitle = 'Jeevan Draw'): ExcaliScene {
  const fallback = createDefaultExcaliScene(fallbackTitle);
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<ExcaliScene>;
  const validTypes = new Set<ExcaliElementType>([
    'rectangle',
    'diamond',
    'ellipse',
    'triangle',
    'right_triangle',
    'pentagon',
    'hexagon',
    'octagon',
    'star',
    'cross_plus',
    'parallelogram',
    'cylinder',
    'cloud',
    'document_box',
    'callout_bubble',
    'curve',
    's_curve',
    'step_line',
    'wavy_line',
    'arrow',
    'line',
    'graph_axes',
    'cube_3d',
    'sphere_3d',
    'cone_3d',
    'pyramid_3d',
    'hemisphere_top',
    'hemisphere_bottom',
    'stacked_ovals',
    'freedraw',
    'text',
    'frame',
    'image',
    'table',
    'sticker',
    'sticky',
    'card',
    'note_card',
    'mindmap_node',
    'chart',
    'network_node',
  ]);
  const validBrushes = new Set<ExcaliBrushKind>([
    'pen',
    'pen_fine',
    'fountain_pen',
    'ballpoint',
    'brush_pen',
    'pencil_hb',
    'pencil_2b',
    'pencil_6b',
    'calligraphy',
    'marker',
    'dry_brush',
    'airbrush',
    'spray_can',
    'spatter_brush',
    'charcoal',
    'watercolor',
    'oil_paint',
    'palette_knife',
    'crayon',
    'neon_glow',
    'pixel_brush',
    'smudge_blend',
    'ink_splatter',
    'highlighter',
    'stipple',
    'tape',
    'eraser_paint',
  ]);
  const validChartKinds = new Set<ExcaliChartKind>([
    'bar',
    'pie',
    'donut',
    'line',
    'area',
    'radar',
  ]);
  const validDevices = new Set<ExcaliNetworkDeviceKind>([
    'ngfw',
    'firewall',
    'router',
    'core_switch',
    'switch',
    'ap',
    'server',
    'pc',
    'phone',
    'cloud',
    'vpn',
  ]);
  const validCables = new Set<ExcaliCableKind>([
    'copper',
    'crossover',
    'fiber',
    'wan',
    'console',
    'wireless',
    'vpn',
  ]);
  const validSymmetry = new Set<ExcaliSymmetryMode>([
    'off',
    'horizontal',
    'vertical',
    'quad',
    'mandala6',
    'mandala8',
    'mandala12',
  ]);
  const validPapers = new Set<ExcaliPaperKind>([
    'plain',
    'dots',
    'grid',
    'ruled',
    'isometric',
    'cornell',
    'perspective',
    'planner_daily',
    'planner_weekly',
    'meeting',
    'music',
  ]);
  const validPageSizes = new Set<ExcaliPageSize>(['a4', 'a5', 'letter', 'square']);
  const validInputModes = new Set<ExcaliInputMode>(['auto', 'stylus', 'touch']);

  const elements: ExcaliElement[] = Array.isArray(obj.elements)
    ? obj.elements
        .filter((el): el is ExcaliElement => Boolean(el && typeof el === 'object'))
        .map((el, idx) => ({
          id: typeof el.id === 'string' && el.id ? el.id : `ex_${idx}`,
          type: validTypes.has(el.type) ? el.type : 'rectangle',
          x: Number.isFinite(Number(el.x)) ? Number(el.x) : 80 + idx * 30,
          y: Number.isFinite(Number(el.y)) ? Number(el.y) : 80 + idx * 24,
          width: Number.isFinite(Number(el.width)) ? Number(el.width) : 140,
          height: Number.isFinite(Number(el.height)) ? Number(el.height) : 70,
          angle: Number.isFinite(Number(el.angle)) ? Number(el.angle) : 0,
          strokeColor: typeof el.strokeColor === 'string' ? el.strokeColor : '#1e1e1e',
          backgroundColor:
            typeof el.backgroundColor === 'string' ? el.backgroundColor : 'transparent',
          fillStyle:
            el.fillStyle === 'solid' || el.fillStyle === 'cross-hatch'
              ? el.fillStyle
              : 'hachure',
          strokeWidth: Math.max(0.5, Math.min(64, Number(el.strokeWidth) || 2)),
          strokeStyle:
            el.strokeStyle === 'dashed' || el.strokeStyle === 'dotted'
              ? el.strokeStyle
              : 'solid',
          roughness: el.roughness === 0 || el.roughness === 2 ? el.roughness : 1,
          opacity: Math.max(10, Math.min(100, Number(el.opacity) || 100)),
          roundness: el.roundness === 'sharp' ? 'sharp' : 'round',
          seed: Number.isFinite(Number(el.seed)) ? Number(el.seed) : idx + 101,
          text: typeof el.text === 'string' ? el.text : undefined,
          cardBody: typeof el.cardBody === 'string' ? el.cardBody : undefined,
          fontSize: Number.isFinite(Number(el.fontSize)) ? Number(el.fontSize) : 16,
          fontFamily:
            el.fontFamily === 'sans' || el.fontFamily === 'mono' ? el.fontFamily : 'hand',
          textAlign:
            el.textAlign === 'left' || el.textAlign === 'right' ? el.textAlign : 'center',
          points: Array.isArray(el.points)
            ? el.points
                .filter((p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
                .map((p) => {
                  const pt: ExcaliPoint = { x: Number(p.x), y: Number(p.y) };
                  if (Number.isFinite(Number(p.p))) {
                    pt.p = Math.max(0, Math.min(1, Number(p.p)));
                  }
                  if (Number.isFinite(Number(p.t)) && Number(p.t) >= 0) {
                    pt.t = Number(p.t);
                  }
                  return pt;
                })
            : undefined,
          startArrowhead: el.startArrowhead ?? 'none',
          endArrowhead: el.endArrowhead ?? (el.type === 'arrow' ? 'arrow' : 'none'),
          curved: Boolean(el.curved),
          startBindingId: typeof el.startBindingId === 'string' ? el.startBindingId : undefined,
          endBindingId: typeof el.endBindingId === 'string' ? el.endBindingId : undefined,
          imageDataUrl: typeof el.imageDataUrl === 'string' ? el.imageDataUrl : undefined,
          ...(typeof el.attachmentId === 'string' && el.attachmentId
            ? { attachmentId: el.attachmentId }
            : {}),
          ...(typeof el.attachmentMimeType === 'string' && el.attachmentMimeType
            ? { attachmentMimeType: el.attachmentMimeType }
            : {}),
          ...(el.crop &&
          typeof el.crop === 'object' &&
          Number.isFinite(Number(el.crop.x)) &&
          Number.isFinite(Number(el.crop.y)) &&
          Number.isFinite(Number(el.crop.w)) &&
          Number.isFinite(Number(el.crop.h))
            ? {
                crop: {
                  x: Math.max(0, Math.min(0.95, Number(el.crop.x))),
                  y: Math.max(0, Math.min(0.95, Number(el.crop.y))),
                  w: Math.max(0.05, Math.min(1, Number(el.crop.w))),
                  h: Math.max(0.05, Math.min(1, Number(el.crop.h))),
                },
              }
            : {}),
          ...(Array.isArray(el.tableRows)
            ? {
                tableRows: el.tableRows
                  .filter((r): r is string[] => Array.isArray(r))
                  .map((r) => r.map((c) => (c == null ? '' : String(c)))),
              }
            : {}),
          ...(el.tableMeta && typeof el.tableMeta === 'object'
            ? { tableMeta: el.tableMeta }
            : {}),
          ...(typeof el.stickerId === 'string' && el.stickerId
            ? { stickerId: el.stickerId }
            : {}),
          locked: Boolean(el.locked),
          groupId: typeof el.groupId === 'string' ? el.groupId : undefined,
          brushKind: el.brushKind && validBrushes.has(el.brushKind) ? el.brushKind : undefined,
          layerId:
            typeof el.layerId === 'number' && Number.isInteger(el.layerId)
              ? el.layerId
              : typeof el.layerId === 'string' && el.layerId
                ? el.layerId
                : 2,
          blendMode:
            el.blendMode === 'multiply' ||
            el.blendMode === 'screen' ||
            el.blendMode === 'overlay'
              ? el.blendMode
              : 'normal',
          tapeRevealed: Boolean(el.tapeRevealed),
          ...(el.tapePattern === 'solid' ||
          el.tapePattern === 'checkered' ||
          el.tapePattern === 'striped' ||
          el.tapePattern === 'dotted' ||
          el.tapePattern === 'grid' ||
          el.tapePattern === 'chevron' ||
          el.tapePattern === 'ribbon' ||
          el.tapePattern === 'floral' ||
          el.tapePattern === 'sheer'
            ? { tapePattern: el.tapePattern }
            : {}),
          ...(el.tapeEndStyle === 'straight' || el.tapeEndStyle === 'torn'
            ? { tapeEndStyle: el.tapeEndStyle }
            : {}),
          ...(el.tapeDrawMode === 'rectangle' ||
          el.tapeDrawMode === 'line' ||
          el.tapeDrawMode === 'free'
            ? { tapeDrawMode: el.tapeDrawMode }
            : {}),
          ...(el.tapeTransparent ? { tapeTransparent: true } : {}),
          ...(el.textBold ? { textBold: true } : {}),
          ...(el.textItalic ? { textItalic: true } : {}),
          ...(el.textUnderline ? { textUnderline: true } : {}),
          ...(Number.isFinite(Number(el.lineHeight)) && Number(el.lineHeight) >= 0.8
            ? { lineHeight: Math.max(0.8, Math.min(3, Number(el.lineHeight))) }
            : {}),
          ...(el.isRainbow ? { isRainbow: true } : {}),
          ...(el.highlighterTip === 'flat' || el.highlighterTip === 'round'
            ? { highlighterTip: el.highlighterTip }
            : {}),
          noteId: typeof el.noteId === 'string' ? el.noteId : undefined,
          noteSnippet: typeof el.noteSnippet === 'string' ? el.noteSnippet : undefined,
          mindmapRole:
            el.mindmapRole === 'root' || el.mindmapRole === 'branch' || el.mindmapRole === 'leaf'
              ? el.mindmapRole
              : undefined,
          parentId: typeof el.parentId === 'string' ? el.parentId : undefined,
          chartKind: el.chartKind && validChartKinds.has(el.chartKind) ? el.chartKind : undefined,
          chartData: Array.isArray(el.chartData)
            ? el.chartData
                .filter((d) => d && typeof d === 'object')
                .map((d, di) => ({
                  label: typeof d.label === 'string' ? d.label : `Item ${di + 1}`,
                  value: Number.isFinite(Number(d.value)) ? Number(d.value) : 10,
                  color:
                    typeof d.color === 'string'
                      ? d.color
                      : DEFAULT_CHART_DATA[di % DEFAULT_CHART_DATA.length].color,
                }))
            : undefined,
          deviceKind:
            el.deviceKind && validDevices.has(el.deviceKind) ? el.deviceKind : undefined,
          ipAddress: typeof el.ipAddress === 'string' ? el.ipAddress : undefined,
          vlanTag: typeof el.vlanTag === 'string' ? el.vlanTag : undefined,
          netGateway: typeof el.netGateway === 'string' ? el.netGateway : undefined,
          netPorts: typeof el.netPorts === 'string' ? el.netPorts : undefined,
          cableKind:
            el.cableKind && validCables.has(el.cableKind) ? el.cableKind : undefined,
          linkStatus: el.linkStatus === 'down' ? 'down' : el.cableKind ? 'up' : undefined,
          linkSpeed: typeof el.linkSpeed === 'string' ? el.linkSpeed : undefined,
          fromPort: typeof el.fromPort === 'string' ? el.fromPort : undefined,
          toPort: typeof el.toPort === 'string' ? el.toPort : undefined,
          ...(typeof el.pageId === 'string' && el.pageId ? { pageId: el.pageId } : {}),
          ...(typeof el.audioId === 'string' && el.audioId ? { audioId: el.audioId } : {}),
          ...(Number.isFinite(Number(el.audioOffsetMs)) && Number(el.audioOffsetMs) >= 0
            ? { audioOffsetMs: Number(el.audioOffsetMs) }
            : {}),
          ...(typeof el.ocrText === 'string' ? { ocrText: el.ocrText } : {}),
          ...(Number.isFinite(Number(el.skewX)) && Number(el.skewX) !== 0
            ? { skewX: Math.max(-0.9, Math.min(0.9, Number(el.skewX))) }
            : {}),
          ...(Number.isFinite(Number(el.skewY)) && Number(el.skewY) !== 0
            ? { skewY: Math.max(-0.9, Math.min(0.9, Number(el.skewY))) }
            : {}),
          ...(el.flipX ? { flipX: true } : {}),
          ...(el.flipY ? { flipY: true } : {}),
          ...(Array.isArray(el.cutMaskPoly) && el.cutMaskPoly.length >= 3
            ? {
                cutMaskPoly: el.cutMaskPoly
                  .filter((p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
                  .map((p) => ({ x: Number(p.x), y: Number(p.y) })),
              }
            : {}),
          ...(el.isCutout ? { isCutout: true } : {}),
          ...(Array.isArray(el.cutoutPoly) && el.cutoutPoly.length >= 3
            ? {
                cutoutPoly: el.cutoutPoly
                  .filter((p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
                  .map((p) => ({ x: Number(p.x), y: Number(p.y) })),
              }
            : {}),
        }))
    : fallback.elements;

  const vp = obj.viewport ?? { x: 0, y: 0, zoom: 1 };
  const rawTitle = typeof obj.title === 'string' ? obj.title : '';
  const cleanTitle =
    rawTitle && rawTitle !== 'Visual Studio' && rawTitle !== 'ExcaliSelf Whiteboard'
      ? rawTitle
      : fallbackTitle;

  const sanitizedPages: ExcaliPageMeta[] | undefined = Array.isArray(obj.pages)
    ? obj.pages
        .filter((pg): pg is ExcaliPageMeta => Boolean(pg && typeof pg === 'object' && typeof pg.id === 'string' && pg.id))
        .map((pg, idx) => ({
          id: pg.id,
          label: typeof pg.label === 'string' && pg.label ? pg.label : `Page ${idx + 1}`,
          paperPattern:
            pg.paperPattern && validPapers.has(pg.paperPattern) ? pg.paperPattern : undefined,
          pageSize:
            pg.pageSize && validPageSizes.has(pg.pageSize) ? pg.pageSize : undefined,
          backgroundColor:
            typeof pg.backgroundColor === 'string' ? pg.backgroundColor : undefined,
        }))
    : undefined;

  const sanitizedLayers: ExcaliLayerMeta[] | undefined = Array.isArray(obj.layers)
    ? obj.layers
        .filter(
          (l): l is ExcaliLayerMeta =>
            Boolean(l && typeof l === 'object' && (typeof l.id === 'number' || (typeof l.id === 'string' && l.id)))
        )
        .map((l, idx) => ({
          id: l.id,
          name: typeof l.name === 'string' && l.name.trim() ? l.name : `Layer ${idx + 1}`,
          ...(l.hidden ? { hidden: true } : {}),
          ...(l.locked ? { locked: true } : {}),
          ...(typeof l.color === 'string' ? { color: l.color } : {}),
        }))
    : undefined;

  const hiddenLayersList: ExcaliLayerId[] = Array.isArray(obj.hiddenLayers)
    ? obj.hiddenLayers.filter(
        (n): n is ExcaliLayerId =>
          (typeof n === 'number' && Number.isInteger(n)) || (typeof n === 'string' && Boolean(n))
      )
    : [];

  return {
    title: cleanTitle,
    viewport: {
      x: Number.isFinite(Number(vp.x)) ? Number(vp.x) : 0,
      y: Number.isFinite(Number(vp.y)) ? Number(vp.y) : 0,
      zoom: Math.max(0.25, Math.min(3, Number(vp.zoom) || 1)),
    },
    showGrid: obj.showGrid !== false,
    snapToGrid: Boolean(obj.snapToGrid),
    viewBackgroundColor:
      typeof obj.viewBackgroundColor === 'string' ? obj.viewBackgroundColor : 'auto',
    paperPattern:
      obj.paperPattern && validPapers.has(obj.paperPattern)
        ? obj.paperPattern
        : obj.showGrid === false
          ? 'plain'
          : 'dots',
    symmetryMode:
      obj.symmetryMode && validSymmetry.has(obj.symmetryMode) ? obj.symmetryMode : 'off',
    activeLayer:
      (typeof obj.activeLayer === 'number' && Number.isInteger(obj.activeLayer)) ||
      (typeof obj.activeLayer === 'string' && obj.activeLayer)
        ? obj.activeLayer
        : 2,
    hiddenLayers: hiddenLayersList,
    ...(sanitizedLayers && sanitizedLayers.length > 0 ? { layers: sanitizedLayers } : {}),
    viewBgImage: typeof obj.viewBgImage === 'string' ? obj.viewBgImage : undefined,
    ...(typeof obj.viewBgAttachmentId === 'string' && obj.viewBgAttachmentId
      ? { viewBgAttachmentId: obj.viewBgAttachmentId }
      : {}),
    viewBgOpacity: Number.isFinite(Number(obj.viewBgOpacity))
      ? Math.max(0.05, Math.min(1, Number(obj.viewBgOpacity)))
      : 0.4,
    ...(obj.pageMode === 'paged' || obj.pageMode === 'infinite' ? { pageMode: obj.pageMode } : {}),
    ...(obj.pageSize && validPageSizes.has(obj.pageSize) ? { pageSize: obj.pageSize } : {}),
    ...(sanitizedPages && sanitizedPages.length > 0 ? { pages: sanitizedPages } : {}),
    ...(typeof obj.activePageId === 'string' && obj.activePageId
      ? { activePageId: obj.activePageId }
      : {}),
    ...(typeof obj.minimapOpen === 'boolean' ? { minimapOpen: obj.minimapOpen } : {}),
    ...(obj.inputMode && validInputModes.has(obj.inputMode) ? { inputMode: obj.inputMode } : {}),
    ...(typeof obj.inlineZen === 'boolean' ? { inlineZen: obj.inlineZen } : {}),
    ...(typeof obj.previewAttachmentId === 'string' && obj.previewAttachmentId
      ? { previewAttachmentId: obj.previewAttachmentId }
      : {}),
    ...(typeof obj.previewDataUrl === 'string' && obj.previewDataUrl.startsWith('data:image/')
      ? { previewDataUrl: obj.previewDataUrl }
      : {}),
    ...(Number.isFinite(Number(obj.previewUpdatedAt))
      ? { previewUpdatedAt: Number(obj.previewUpdatedAt) }
      : {}),
    elements,
  };
}

export function hasVisibleExcaliContent(scene: ExcaliScene): boolean {
  if (scene.viewBgImage || scene.viewBgAttachmentId) return true;
  const hiddenSet = new Set<ExcaliLayerId>(scene.hiddenLayers ?? []);
  if (scene.layers) {
    for (const l of scene.layers) {
      if (l.hidden) hiddenSet.add(l.id);
    }
  }
  const pageMode = scene.pageMode ?? 'infinite';
  const pages =
    scene.pages && scene.pages.length > 0
      ? scene.pages
      : [{ id: 'page_1', label: 'Page 1' }];
  const firstPageId = pages[0].id;
  const activePageId =
    scene.activePageId && pages.some((pg) => pg.id === scene.activePageId)
      ? scene.activePageId
      : firstPageId;
  return scene.elements.some((el) => {
    if (hiddenSet.has(el.layerId ?? 2)) return false;
    if (pageMode === 'paged') {
      const onPage = !el.pageId ? activePageId === firstPageId : el.pageId === activePageId;
      if (!onPage) return false;
    }
    return el.brushKind !== 'eraser_paint';
  });
}

/**
 * Resolve dynamic layer stack (bottom -> top) while preserving legacy L1-L4 scenes and hiddenLayers.
 */
export function resolveSceneLayers(scene: Pick<ExcaliScene, 'layers' | 'hiddenLayers' | 'elements'>): ExcaliLayerMeta[] {
  const hiddenSet = new Set<ExcaliLayerId>(scene.hiddenLayers ?? []);
  const base: ExcaliLayerMeta[] =
    scene.layers && scene.layers.length > 0
      ? scene.layers.map((l) => ({
          ...l,
          hidden: l.hidden !== undefined ? Boolean(l.hidden) : hiddenSet.has(l.id),
          locked: Boolean(l.locked),
        }))
      : DEFAULT_EXCALI_LAYERS.map((l) => ({
          ...l,
          hidden: hiddenSet.has(l.id),
          locked: false,
        }));

  const seen = new Set<ExcaliLayerId>(base.map((l) => l.id));
  for (const el of scene.elements || []) {
    const lid = el.layerId ?? 2;
    if (!seen.has(lid)) {
      seen.add(lid);
      base.push({
        id: lid,
        name: typeof lid === 'number' ? `Layer ${lid}` : `Layer`,
        hidden: hiddenSet.has(lid),
        locked: false,
      });
    }
  }
  return base;
}

/**
 * Convert standard .excalidraw JSON (from excalidraw.com / excaliself.com) into JivanLekh ExcaliScene.
 */
export function importOfficialExcalidrawJson(rawJson: string): ExcaliScene | null {
  try {
    const parsed = JSON.parse(rawJson) as {
      type?: string;
      elements?: Array<Record<string, unknown>>;
      appState?: Record<string, unknown>;
      files?: Record<string, { dataURL?: string }>;
    };
    if (!parsed || !Array.isArray(parsed.elements)) return null;

    const rawElements = parsed.elements.filter((el) => !el.isDeleted);
    const boundTextByContainer = new Map<string, string>();
    for (const el of rawElements) {
      if (el.type === 'text' && typeof el.containerId === 'string' && el.containerId) {
        boundTextByContainer.set(el.containerId, String(el.text || ''));
      }
    }

    const mapped: ExcaliElement[] = [];
    for (let i = 0; i < rawElements.length; i++) {
      const el = rawElements[i];
      if (el.type === 'text' && typeof el.containerId === 'string' && el.containerId) {
        continue;
      }
      const rawType = String(el.type || 'rectangle');
      const type: ExcaliElementType = (
        ['rectangle', 'diamond', 'ellipse', 'arrow', 'line', 'freedraw', 'text', 'frame', 'image'].includes(
          rawType
        )
          ? rawType
          : 'rectangle'
      ) as ExcaliElementType;

      const pts = Array.isArray(el.points)
        ? (el.points as Array<unknown>)
            .map((p) => {
              if (Array.isArray(p) && p.length >= 2) {
                return { x: Number(p[0]) || 0, y: Number(p[1]) || 0 };
              }
              if (p && typeof p === 'object') {
                const po = p as { x?: unknown; y?: unknown };
                return { x: Number(po.x) || 0, y: Number(po.y) || 0 };
              }
              return null;
            })
            .filter((p): p is ExcaliPoint => p !== null)
        : undefined;

      const id = typeof el.id === 'string' && el.id ? el.id : makeExcaliId();
      const fileId = typeof el.fileId === 'string' ? el.fileId : undefined;
      const imageDataUrl =
        typeof el.imageDataUrl === 'string'
          ? el.imageDataUrl
          : fileId && parsed.files?.[fileId]?.dataURL
            ? parsed.files[fileId].dataURL
            : undefined;

      const fontFamilyNum = el.fontFamily;
      const fontFamily: ExcaliFontFamily =
        fontFamilyNum === 2 || fontFamilyNum === 'sans'
          ? 'sans'
          : fontFamilyNum === 3 || fontFamilyNum === 'mono'
            ? 'mono'
            : 'hand';

      mapped.push({
        id,
        type,
        x: Number(el.x) || 0,
        y: Number(el.y) || 0,
        width: Number(el.width) || (type === 'text' ? 140 : 120),
        height: Number(el.height) || (type === 'text' ? 32 : 70),
        angle: Number(el.angle) || 0,
        strokeColor: typeof el.strokeColor === 'string' ? el.strokeColor : '#1e1e1e',
        backgroundColor:
          typeof el.backgroundColor === 'string' ? el.backgroundColor : 'transparent',
        fillStyle:
          el.fillStyle === 'solid' || el.fillStyle === 'cross-hatch'
            ? el.fillStyle
            : 'hachure',
        strokeWidth: Math.max(1, Math.min(64, Number(el.strokeWidth) || 2)),
        strokeStyle:
          el.strokeStyle === 'dashed' || el.strokeStyle === 'dotted'
            ? el.strokeStyle
            : 'solid',
        roughness: el.roughness === 0 || el.roughness === 2 ? el.roughness : 1,
        opacity: Math.max(10, Math.min(100, Number(el.opacity) || 100)),
        roundness: el.roundness ? 'round' : 'sharp',
        seed: Number(el.seed) || makeSeed(),
        text:
          typeof el.text === 'string'
            ? el.text
            : typeof el.name === 'string'
              ? el.name
              : boundTextByContainer.get(id),
        fontSize: Number(el.fontSize) || 16,
        fontFamily,
        textAlign:
          el.textAlign === 'left' || el.textAlign === 'right' ? el.textAlign : 'center',
        points: pts,
        startArrowhead: (el.startArrowhead as ExcaliArrowhead) || 'none',
        endArrowhead:
          (el.endArrowhead as ExcaliArrowhead) || (type === 'arrow' ? 'arrow' : 'none'),
        imageDataUrl,
        locked: Boolean(el.locked),
      });
    }

    return sanitizeExcaliScene({
      title:
        typeof parsed.appState?.name === 'string' && parsed.appState.name
          ? parsed.appState.name
          : 'Imported Excalidraw Board',
      viewport: { x: 0, y: 0, zoom: 1 },
      showGrid: true,
      snapToGrid: false,
      viewBackgroundColor:
        typeof parsed.appState?.viewBackgroundColor === 'string'
          ? parsed.appState.viewBackgroundColor
          : 'auto',
      elements: mapped,
    });
  } catch {
    return null;
  }
}

/**
 * Export JivanLekh ExcaliScene to official .excalidraw JSON format (openable in excalidraw.com & excaliself.com).
 */
export function exportToOfficialExcalidrawJson(scene: ExcaliScene): string {
  const files: Record<string, { id: string; dataURL: string; mimeType: string; created: number }> =
    {};
  const outElements: Array<Record<string, unknown>> = [];

  for (const el of scene.elements) {
    let fileId: string | null = null;
    const imgSrc =
      el.imageDataUrl || (el.attachmentId ? getCachedAttachmentData(el.attachmentId) : undefined);
    if (el.type === 'image' && imgSrc) {
      fileId = `file_${el.id}`;
      files[fileId] = {
        id: fileId,
        dataURL: imgSrc,
        mimeType: el.attachmentMimeType || 'image/png',
        created: Date.now(),
      };
    }

    const stdType =
      el.type === 'sticky' ||
      el.type === 'card' ||
      el.type === 'note_card' ||
      el.type === 'mindmap_node' ||
      el.type === 'chart' ||
      el.type === 'network_node' ||
      el.type === 'table' ||
      el.type === 'sticker' ||
      el.type === 'triangle' ||
      el.type === 'right_triangle' ||
      el.type === 'pentagon' ||
      el.type === 'hexagon' ||
      el.type === 'octagon' ||
      el.type === 'star' ||
      el.type === 'cross_plus' ||
      el.type === 'parallelogram' ||
      el.type === 'cylinder' ||
      el.type === 'cloud' ||
      el.type === 'document_box' ||
      el.type === 'callout_bubble' ||
      el.type === 'graph_axes' ||
      el.type === 'cube_3d' ||
      el.type === 'sphere_3d' ||
      el.type === 'cone_3d' ||
      el.type === 'pyramid_3d' ||
      el.type === 'hemisphere_top' ||
      el.type === 'hemisphere_bottom' ||
      el.type === 'stacked_ovals'
        ? 'rectangle'
        : el.type === 'curve' || el.type === 's_curve' || el.type === 'step_line' || el.type === 'wavy_line'
          ? 'line'
          : el.type;

    const labelText =
      el.type === 'network_node'
        ? [el.text, el.ipAddress, el.vlanTag].filter(Boolean).join('\n')
        : el.type === 'card'
          ? [el.text, el.cardBody].filter(Boolean).join('\n')
          : el.type === 'chart'
            ? `${el.text || 'Chart'}\n${(el.chartData || []).map((d) => `${d.label}: ${d.value}`).join(' · ')}`
            : el.type === 'table'
              ? (el.tableRows || []).map((r) => r.join(' | ')).join('\n')
              : el.text;

    const base: Record<string, unknown> = {
      id: el.id,
      type: stdType,
      x: el.x,
      y: el.y,
      width: el.width,
      height: el.height,
      angle: el.angle || 0,
      strokeColor: el.strokeColor,
      backgroundColor: el.backgroundColor,
      fillStyle: el.fillStyle,
      strokeWidth: el.strokeWidth,
      strokeStyle: el.strokeStyle,
      roughness: el.roughness,
      opacity: el.opacity,
      groupIds: el.groupId ? [el.groupId] : [],
      roundness: el.roundness === 'round' ? { type: 3 } : null,
      seed: el.seed,
      version: 1,
      versionNonce: el.seed,
      isDeleted: false,
      boundElements: null,
      updated: Date.now(),
      link: null,
      locked: Boolean(el.locked),
    };

    if (
      el.type === 'arrow' ||
      el.type === 'line' ||
      el.type === 'curve' ||
      el.type === 's_curve' ||
      el.type === 'step_line' ||
      el.type === 'wavy_line' ||
      el.type === 'freedraw'
    ) {
      base.points = (el.points || [{ x: 0, y: 0 }, { x: el.width, y: el.height }]).map((p) => [
        p.x,
        p.y,
      ]);
      if (
        el.type === 'arrow' ||
        el.type === 'line' ||
        el.type === 'curve' ||
        el.type === 's_curve' ||
        el.type === 'step_line' ||
        el.type === 'wavy_line'
      ) {
        base.startArrowhead = el.startArrowhead === 'none' ? null : el.startArrowhead || null;
        base.endArrowhead =
          el.endArrowhead === 'none'
            ? null
            : el.endArrowhead || (el.type === 'arrow' ? 'arrow' : null);
      }
    }

    if (el.type === 'text') {
      base.text = el.text || '';
      base.originalText = el.text || '';
      base.fontSize = el.fontSize || 16;
      base.fontFamily = el.fontFamily === 'sans' ? 2 : el.fontFamily === 'mono' ? 3 : 1;
      base.textAlign = el.textAlign || 'center';
      base.verticalAlign = 'middle';
    } else if (el.type === 'frame') {
      base.name = el.text || 'Frame';
    } else if (el.type === 'image' && fileId) {
      base.fileId = fileId;
      base.status = 'saved';
    } else if (labelText) {
      const textId = `${el.id}_txt`;
      base.boundElements = [{ id: textId, type: 'text' }];
      outElements.push(base);
      outElements.push({
        id: textId,
        type: 'text',
        x: el.x + 12,
        y: el.y + el.height / 2 - 10,
        width: Math.max(40, el.width - 24),
        height: 24,
        angle: 0,
        strokeColor: el.strokeColor,
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 1,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: el.opacity,
        seed: el.seed + 1,
        version: 1,
        isDeleted: false,
        text: labelText,
        originalText: labelText,
        fontSize: el.fontSize || 16,
        fontFamily: el.fontFamily === 'sans' ? 2 : el.fontFamily === 'mono' ? 3 : 1,
        textAlign: el.textAlign || 'center',
        verticalAlign: 'middle',
        containerId: el.id,
      });
      continue;
    }

    outElements.push(base);
  }

  return JSON.stringify(
    {
      type: 'excalidraw',
      version: 2,
      source: 'https://jivanlekh.app',
      elements: outElements,
      appState: {
        name: scene.title,
        gridSize: scene.showGrid ? 20 : null,
        viewBackgroundColor:
          scene.viewBackgroundColor === 'auto' ? '#ffffff' : scene.viewBackgroundColor,
      },
      files,
    },
    null,
    2
  );
}

/**
 * Convert lightweight Mermaid DSL (flowchart / state / sequence) into editable ExcaliSelf shapes & arrows.
 */
export function convertMermaidToExcaliElements(source: string): ExcaliElement[] {
  const lines = (source || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'));

  const isTopDown = /graph\s+(TD|TB)|flowchart\s+(TD|TB)|stateDiagram/i.test(lines[0] || '');
  const nodes = new Map<string, { id: string; label: string; shape: 'rectangle' | 'diamond' | 'ellipse' }>();
  const edges: { from: string; to: string; label?: string; dashed?: boolean }[] = [];

  const registerNode = (token: string): string => {
    const clean = token.trim();
    const m = /^([A-Za-z0-9_]+)\s*(?:\(\((.+?)\)\)|\(\[(.+?)\]\)|\[(.+?)\]|\((.+?)\)|\{(.+?)\})?$/.exec(
      clean
    );
    if (!m) {
      const id = clean.replace(/[^A-Za-z0-9_]/g, '_') || `n_${nodes.size}`;
      if (!nodes.has(id)) nodes.set(id, { id, label: clean, shape: 'rectangle' });
      return id;
    }
    const id = m[1];
    const label = (m[2] || m[3] || m[4] || m[5] || m[6] || id).trim();
    const shape: 'rectangle' | 'diamond' | 'ellipse' = m[2]
      ? 'ellipse'
      : m[6]
        ? 'diamond'
        : 'rectangle';
    if (!nodes.has(id)) {
      nodes.set(id, { id, label, shape });
    } else if (m[2] || m[3] || m[4] || m[5] || m[6]) {
      nodes.set(id, { id, label, shape });
    }
    return id;
  };

  for (const line of lines.slice(1)) {
    const edgeMatch =
      /^(.+?)\s*(-->|-\.->|==>|->>|-->>|---)\s*(?:\|([^|]+)\|)?\s*(.+?)(?::\s*(.+))?$/.exec(line);
    if (edgeMatch) {
      const from = registerNode(edgeMatch[1]);
      const to = registerNode(edgeMatch[4]);
      const label = (edgeMatch[3] || edgeMatch[5] || '').trim() || undefined;
      edges.push({ from, to, label, dashed: edgeMatch[2].includes('.') });
    }
  }

  const nodeArr = Array.from(nodes.values());
  if (nodeArr.length === 0) return createDefaultExcaliScene().elements;

  const layerMap = new Map<string, number>();
  nodeArr.forEach((n) => layerMap.set(n.id, 0));
  for (let pass = 0; pass < nodeArr.length; pass++) {
    for (const e of edges) {
      const lf = layerMap.get(e.from) ?? 0;
      const lt = layerMap.get(e.to) ?? 0;
      if (lt <= lf && e.from !== e.to) {
        layerMap.set(e.to, Math.min(nodeArr.length, lf + 1));
      }
    }
  }

  const groups = new Map<number, typeof nodeArr>();
  for (const n of nodeArr) {
    const l = layerMap.get(n.id) ?? 0;
    const arr = groups.get(l) || [];
    arr.push(n);
    groups.set(l, arr);
  }

  const palette = [
    { stroke: '#1971c2', bg: '#a5d8ff' },
    { stroke: '#2f9e44', bg: '#b2f2bb' },
    { stroke: '#f08c00', bg: '#ffec99' },
    { stroke: '#6741d9', bg: '#d0bfff' },
    { stroke: '#0c8599', bg: '#99e9f2' },
  ];

  const elements: ExcaliElement[] = [];
  const boxMap = new Map<string, ExcaliElement>();

  Array.from(groups.entries())
    .sort((a, b) => a[0] - b[0])
    .forEach(([layerIdx, list]) => {
      list.forEach((n, rowIdx) => {
        const w = n.shape === 'diamond' ? 148 : Math.max(148, Math.min(220, n.label.length * 9 + 46));
        const h = n.shape === 'diamond' ? 98 : 68;
        const x = isTopDown ? 80 + rowIdx * 230 : 60 + layerIdx * 245;
        const y = isTopDown ? 60 + layerIdx * 155 : 70 + rowIdx * 125;
        const c = palette[(layerIdx + rowIdx) % palette.length];
        const el: ExcaliElement = {
          id: makeExcaliId(),
          type: n.shape,
          x,
          y,
          width: w,
          height: h,
          strokeColor: c.stroke,
          backgroundColor: c.bg,
          fillStyle: 'hachure',
          strokeWidth: 2,
          strokeStyle: 'solid',
          roughness: 1,
          opacity: 100,
          roundness: n.shape === 'diamond' ? 'sharp' : 'round',
          seed: makeSeed(),
          text: n.label,
          fontSize: 16,
          fontFamily: 'hand',
          textAlign: 'center',
        };
        elements.push(el);
        boxMap.set(n.id, el);
      });
    });

  for (const e of edges) {
    const a = boxMap.get(e.from);
    const b = boxMap.get(e.to);
    if (!a || !b) continue;
    const x1 = isTopDown ? a.x + a.width / 2 : a.x + a.width;
    const y1 = isTopDown ? a.y + a.height : a.y + a.height / 2;
    const x2 = isTopDown ? b.x + b.width / 2 : b.x;
    const y2 = isTopDown ? b.y : b.y + b.height / 2;
    elements.push({
      id: makeExcaliId(),
      type: 'arrow',
      x: x1,
      y: y1,
      width: x2 - x1,
      height: y2 - y1,
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      fillStyle: 'hachure',
      strokeWidth: 2,
      strokeStyle: e.dashed ? 'dashed' : 'solid',
      roughness: 1,
      opacity: 100,
      seed: makeSeed(),
      points: [
        { x: 0, y: 0 },
        { x: x2 - x1, y: y2 - y1 },
      ],
      text: e.label,
      fontSize: 14,
      fontFamily: 'hand',
      startArrowhead: 'none',
      endArrowhead: 'arrow',
      startBindingId: a.id,
      endBindingId: b.id,
    });
  }

  return elements;
}

export interface ExcaliTemplatePreset {
  id: string;
  label: string;
  description: string;
  build: () => ExcaliElement[];
}

export const EXCALI_TEMPLATES: ExcaliTemplatePreset[] = [
  {
    id: 'mindmap',
    label: 'Mind Map Tree',
    description: 'Central topic + 3 colored branches & sub-topic',
    build: () => createMindMapStarterElements(),
  },
  {
    id: 'flowchart',
    label: 'Decision Flowchart',
    description: 'Start → Check → Branch Approve / Revise',
    build: () =>
      convertMermaidToExcaliElements(
        `graph LR\n  Start((Start)) --> Check{Valid?}\n  Check -->|Yes| Deploy[Deploy Live]\n  Check -->|No| Fix[Fix Issues]`
      ),
  },
  {
    id: 'chart',
    label: 'Live Bar Chart',
    description: 'Editable chart widget (Bar, Pie, Donut, Line, Area, Radar)',
    build: () => [createChartStarterElement('bar')],
  },
  {
    id: 'network',
    label: 'Network & Firewall Lab',
    description: 'WAN → NGFW Firewall → Core Switch → Server & Wi-Fi',
    build: () => createNetworkLabStarterElements(),
  },
  {
    id: 'architecture',
    label: 'System Architecture',
    description: 'Client → API Gateway → Services → Database',
    build: () => [
      {
        id: makeExcaliId(),
        type: 'frame',
        x: 40,
        y: 35,
        width: 640,
        height: 295,
        strokeColor: '#868e96',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 1.5,
        strokeStyle: 'dashed',
        roughness: 0,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: 'Cloud Architecture',
        fontSize: 14,
        fontFamily: 'sans',
        textAlign: 'left',
      },
      {
        id: makeExcaliId(),
        type: 'rectangle',
        x: 68,
        y: 140,
        width: 130,
        height: 74,
        strokeColor: '#1971c2',
        backgroundColor: '#a5d8ff',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: 'Web & Mobile\nClients',
        fontSize: 15,
        fontFamily: 'hand',
        textAlign: 'center',
      },
      {
        id: makeExcaliId(),
        type: 'diamond',
        x: 260,
        y: 125,
        width: 136,
        height: 104,
        strokeColor: '#f08c00',
        backgroundColor: '#ffec99',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: 'sharp',
        seed: makeSeed(),
        text: 'API Gateway\n+ Auth',
        fontSize: 14,
        fontFamily: 'hand',
        textAlign: 'center',
      },
      {
        id: makeExcaliId(),
        type: 'rectangle',
        x: 465,
        y: 75,
        width: 145,
        height: 68,
        strokeColor: '#2f9e44',
        backgroundColor: '#b2f2bb',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: 'App Server',
        fontSize: 15,
        fontFamily: 'hand',
        textAlign: 'center',
      },
      {
        id: makeExcaliId(),
        type: 'ellipse',
        x: 465,
        y: 220,
        width: 145,
        height: 74,
        strokeColor: '#6741d9',
        backgroundColor: '#d0bfff',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: 'PostgreSQL\nVault',
        fontSize: 15,
        fontFamily: 'hand',
        textAlign: 'center',
      },
      {
        id: makeExcaliId(),
        type: 'arrow',
        x: 198,
        y: 177,
        width: 62,
        height: 0,
        strokeColor: '#1e1e1e',
        backgroundColor: 'transparent',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: makeSeed(),
        points: [
          { x: 0, y: 0 },
          { x: 62, y: 0 },
        ],
        text: 'HTTPS',
        fontSize: 12,
        fontFamily: 'mono',
        endArrowhead: 'arrow',
      },
      {
        id: makeExcaliId(),
        type: 'arrow',
        x: 396,
        y: 162,
        width: 69,
        height: -50,
        strokeColor: '#2f9e44',
        backgroundColor: 'transparent',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: makeSeed(),
        points: [
          { x: 0, y: 0 },
          { x: 69, y: -50 },
        ],
        endArrowhead: 'arrow',
      },
      {
        id: makeExcaliId(),
        type: 'arrow',
        x: 537,
        y: 143,
        width: 0,
        height: 77,
        strokeColor: '#6741d9',
        backgroundColor: 'transparent',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeStyle: 'solid',
        roughness: 1,
        opacity: 100,
        seed: makeSeed(),
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 77 },
        ],
        text: 'SQL',
        fontSize: 12,
        fontFamily: 'mono',
        endArrowhead: 'arrow',
      },
    ],
  },
  {
    id: 'brainstorm',
    label: 'Sticky Brainstorm',
    description: '3 sticky notes inside a sprint frame',
    build: () => [
      {
        id: makeExcaliId(),
        type: 'frame',
        x: 45,
        y: 35,
        width: 600,
        height: 250,
        strokeColor: '#868e96',
        backgroundColor: 'transparent',
        fillStyle: 'solid',
        strokeWidth: 1.5,
        strokeStyle: 'dashed',
        roughness: 0,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: 'Sprint Ideas',
        fontSize: 14,
        fontFamily: 'sans',
        textAlign: 'left',
      },
      {
        id: makeExcaliId(),
        type: 'sticky',
        x: 70,
        y: 75,
        width: 165,
        height: 120,
        strokeColor: '#d97706',
        backgroundColor: '#fef3c7',
        fillStyle: 'solid',
        strokeWidth: 1.5,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: 'What worked\nwell?',
        fontSize: 16,
        fontFamily: 'hand',
        textAlign: 'center',
      },
      {
        id: makeExcaliId(),
        type: 'sticky',
        x: 260,
        y: 75,
        width: 165,
        height: 120,
        strokeColor: '#e11d48',
        backgroundColor: '#ffe4e6',
        fillStyle: 'solid',
        strokeWidth: 1.5,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: 'Pain points\nto fix',
        fontSize: 16,
        fontFamily: 'hand',
        textAlign: 'center',
      },
      {
        id: makeExcaliId(),
        type: 'sticky',
        x: 450,
        y: 75,
        width: 165,
        height: 120,
        strokeColor: '#059669',
        backgroundColor: '#d1fae5',
        fillStyle: 'solid',
        strokeWidth: 1.5,
        strokeStyle: 'solid',
        roughness: 0,
        opacity: 100,
        roundness: 'round',
        seed: makeSeed(),
        text: 'Next actions',
        fontSize: 16,
        fontFamily: 'hand',
        textAlign: 'center',
      },
    ],
  },
];

/**
 * Scan all workspace notes to list every Visual Studio board and its searchable drawing text.
 */
export function extractWorkspaceBoards(
  notes: Array<{ id: string; title: string; body?: string; content?: string }>
): ExcaliBoardWorkspaceRef[] {
  const results: ExcaliBoardWorkspaceRef[] = [];
  const blockRx = /:::canvas\s*\n([\s\S]*?)\n:::/g;

  for (const n of notes) {
    const src = n.body || n.content || '';
    if (!src.includes(':::canvas')) continue;
    let m: RegExpExecArray | null;
    blockRx.lastIndex = 0;
    while ((m = blockRx.exec(src)) !== null) {
      try {
        const parsed = JSON.parse(m[1].trim()) as {
          title?: string;
          visualMode?: 'spatial' | 'excaliself';
          items?: Array<{ title?: string; body?: string }>;
          excaliScene?: Partial<ExcaliScene>;
        };
        const isExcali = parsed.visualMode === 'excaliself';
        const exEls = Array.isArray(parsed.excaliScene?.elements)
          ? parsed.excaliScene!.elements!
          : [];
        const spItems = Array.isArray(parsed.items) ? parsed.items : [];
        const textParts: string[] = [
          n.title || 'Untitled Note',
          parsed.title || '',
          parsed.excaliScene?.title || '',
          ...exEls.map((e) => `${e.text || ''} ${e.ipAddress || ''} ${e.vlanTag || ''}`),
          ...spItems.map((it) => `${it.title || ''} ${it.body || ''}`),
        ].filter(Boolean);

        results.push({
          noteId: n.id,
          noteTitle: n.title || 'Untitled Note',
          boardTitle:
            (isExcali ? parsed.excaliScene?.title : parsed.title) ||
            parsed.title ||
            'Jeevan Draw',
          kind: isExcali ? 'excaliself' : 'spatial',
          elementCount: isExcali ? exEls.length : spItems.length,
          searchableText: textParts.join(' ').toLowerCase(),
        });
      } catch {
        // Ignore malformed blocks
      }
    }
  }
  return results;
}
